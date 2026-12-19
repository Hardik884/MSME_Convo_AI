-- MSME Conversational AI – documents the AI can read (PDFs, photos, Word, Excel, voice notes,
-- web pages), for one enterprise or for the whole team's library.
-- Run in Supabase after the earlier migration files: SQL Editor → paste this whole file → Run.

-- One uploaded file or web link. The original file stays in Storage; the text the AI read is
-- kept here. enterprise_id is empty for team library documents (shared by the organisation).
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  enterprise_id uuid references public.enterprises(id) on delete cascade,
  category text,          -- library only: scheme, playbook, suppliers, buyers, other
  name text not null,
  mime_type text not null,
  size_bytes bigint not null default 0,
  storage_path text,      -- uploaded files
  source_url text,        -- web links (website, Google Maps, Instagram, online shop)
  status text not null default 'processing' check (status in ('processing', 'ready', 'failed')),
  doc_type text,          -- e.g. invoice, bank statement, price list, photo, voice note
  summary text,
  content text,           -- the text the AI read from the file (capped)
  error text,
  chunk_count int not null default 0,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.documents (enterprise_id, created_at desc);
create index on public.documents (org_id, created_at desc) where enterprise_id is null;

-- Passages of a document with embeddings, so the AI can pull the relevant part into a briefing.
create table public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  enterprise_id uuid references public.enterprises(id) on delete cascade,
  idx int not null,
  content text not null,
  embedding vector(768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.document_chunks (document_id, idx);
create index on public.document_chunks (enterprise_id);
create index on public.document_chunks (org_id) where enterprise_id is null;

-- An enterprise document always belongs to the enterprise's organisation.
create or replace function public.set_document_org() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.enterprise_id is not null then
    select org_id into new.org_id from enterprises where id = new.enterprise_id;
  end if;
  return new;
end $$;
create trigger set_document_org before insert or update of enterprise_id on public.documents
  for each row execute function public.set_document_org();

-- Passages take their organisation and enterprise from their document.
create or replace function public.set_chunk_scope() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  select org_id, enterprise_id into new.org_id, new.enterprise_id from documents where id = new.document_id;
  return new;
end $$;
create trigger set_chunk_scope before insert on public.document_chunks
  for each row execute function public.set_chunk_scope();

-- Facts and profile proposals can come from a document instead of a chat message.
-- Deleting a document also deletes the facts it produced.
alter table public.facts
  add column source_document_id uuid references public.documents(id) on delete cascade;
alter table public.profile_proposals
  add column source_document_id uuid references public.documents(id) on delete cascade;

create trigger set_updated_at before update on public.documents
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.document_chunks
  for each row execute function public.set_updated_at();

alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;

-- Team members see their organisation's library and its enterprises' documents.
create policy "organisation documents" on public.documents
  for all using (public.is_member(org_id) and (enterprise_id is null or public.can_access_enterprise(enterprise_id)))
  with check (public.is_member(org_id) and (enterprise_id is null or public.can_access_enterprise(enterprise_id)));
create policy "organisation documents" on public.document_chunks
  for all using (public.is_member(org_id) and (enterprise_id is null or public.can_access_enterprise(enterprise_id)))
  with check (public.is_member(org_id) and (enterprise_id is null or public.can_access_enterprise(enterprise_id)));

-- Most relevant document passages for a query embedding.
create or replace function public.match_document_chunks(p_enterprise_id uuid,
  p_query_embedding vector(768), p_k int default 4)
returns table (id uuid, document_id uuid, document_name text, content text, similarity real)
language sql stable set search_path = public as $$
  select c.id, c.document_id, d.name, c.content,
         (1 - (c.embedding <=> p_query_embedding))::real as similarity
  from document_chunks c
  join documents d on d.id = c.document_id
  where c.enterprise_id = p_enterprise_id
    and c.embedding is not null
    and can_access_enterprise(p_enterprise_id)
  order by c.embedding <=> p_query_embedding
  limit p_k;
$$;

-- Most relevant passages from the team library.
create or replace function public.match_library_chunks(p_org_id uuid,
  p_query_embedding vector(768), p_k int default 3)
returns table (id uuid, document_id uuid, document_name text, category text, content text, similarity real)
language sql stable set search_path = public as $$
  select c.id, c.document_id, d.name, d.category, c.content,
         (1 - (c.embedding <=> p_query_embedding))::real as similarity
  from document_chunks c
  join documents d on d.id = c.document_id
  where c.org_id = p_org_id
    and c.enterprise_id is null
    and c.embedding is not null
    and is_member(p_org_id)
  order by c.embedding <=> p_query_embedding
  limit p_k;
$$;

-- ---------------------------------------------------------------------------
-- Storage: private bucket "documents". Enterprise files live at
-- <enterprise id>/<document id>/<file name>; library files at <organisation id>/<document id>/<file name>.
-- Only members of that organisation can read, add or delete them.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 15728640) -- 15 MB
on conflict (id) do nothing;

-- True when the first folder of a storage path is an enterprise or organisation the user can access.
create or replace function public.can_access_document_path(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_folder text := split_part(p_name, '/', 1);
begin
  if v_folder !~ '^[0-9a-fA-F-]{36}$' then
    return false;
  end if;
  return can_access_enterprise(v_folder::uuid) or is_member(v_folder::uuid);
end $$;

create policy "documents: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and public.can_access_document_path(name));
create policy "documents: upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and public.can_access_document_path(name));
create policy "documents: delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and public.can_access_document_path(name));
