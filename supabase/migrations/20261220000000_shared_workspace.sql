-- MSME Conversational AI – one shared workspace, no sign-in.
-- Run in Supabase after all the earlier migration files: SQL Editor → paste this whole file → Run.
--
-- Everyone who opens the app shares the same enterprises, library and data. Anyone who has the
-- app's link (or the Supabase anon key, which is public in the web page) can read and change it.
-- The organisation tables stay, so sign-in can be added back later.

-- The single shared organisation.
insert into public.organisations (id, name)
values ('00000000-0000-0000-0000-000000000001', 'Shared workspace')
on conflict (id) do nothing;

alter table public.enterprises
  alter column org_id set default '00000000-0000-0000-0000-000000000001';

-- Access checks now always allow (no users). Existing policies keep working through these.
create or replace function public.is_member(p_org uuid) returns boolean
language sql stable as $$
  select p_org is not null;
$$;

create or replace function public.can_access_enterprise(p_enterprise uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enterprises where id = p_enterprise);
$$;

create or replace function public.can_access_document_path(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_folder text := split_part(p_name, '/', 1);
begin
  if v_folder !~ '^[0-9a-fA-F-]{36}$' then
    return false;
  end if;
  return exists (select 1 from enterprises where id = v_folder::uuid)
      or exists (select 1 from organisations where id = v_folder::uuid);
end $$;

-- Web search cache: no signed-in user is needed any more.
create or replace function public.get_search_cache(p_query text, p_max_age_days int default 7)
returns jsonb language sql stable security definer set search_path = public as $$
  select results from search_cache
  where query = p_query and created_at > now() - make_interval(days => p_max_age_days);
$$;

create or replace function public.put_search_cache(p_query text, p_results jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  insert into search_cache (query, results, created_at) values (p_query, p_results, now())
  on conflict (query) do update set results = excluded.results, created_at = now();
end $$;

-- Feedback: one shared rating per answer or document (there are no individual users).
alter table public.answer_feedback alter column created_by drop not null;
drop policy if exists "team reads feedback" on public.answer_feedback;
drop policy if exists "own feedback" on public.answer_feedback;
create policy "shared feedback" on public.answer_feedback
  for all using (public.can_access_enterprise(enterprise_id))
  with check (public.can_access_enterprise(enterprise_id));
drop index if exists public.answer_feedback_created_by_message_id_idx;
drop index if exists public.answer_feedback_created_by_output_id_idx;
create unique index if not exists answer_feedback_message_once on public.answer_feedback (message_id) where message_id is not null;
create unique index if not exists answer_feedback_output_once on public.answer_feedback (output_id) where output_id is not null;

-- Uploaded files: allow the app without sign-in.
drop policy if exists "documents: read" on storage.objects;
drop policy if exists "documents: upload" on storage.objects;
drop policy if exists "documents: delete" on storage.objects;
create policy "documents: read" on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'documents' and public.can_access_document_path(name));
create policy "documents: upload" on storage.objects
  for insert to anon, authenticated
  with check (bucket_id = 'documents' and public.can_access_document_path(name));
create policy "documents: delete" on storage.objects
  for delete to anon, authenticated
  using (bucket_id = 'documents' and public.can_access_document_path(name));
