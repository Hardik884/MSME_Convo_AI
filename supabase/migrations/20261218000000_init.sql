-- MSME Conversational AI – initial schema
-- Run in Supabase: SQL Editor → paste this whole file → Run.

create extension if not exists vector;
create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- Organisations and members
-- ---------------------------------------------------------------------------
create table public.organisations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  join_code text not null unique default upper(substr(encode(gen_random_bytes(6), 'hex'), 1, 8)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.members (
  user_id uuid not null references auth.users(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, org_id)
);

-- True when the signed-in user belongs to the organisation.
create or replace function public.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where org_id = p_org and user_id = auth.uid());
$$;

-- Every new user gets their own organisation; they can join another with a code.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  insert into organisations (name)
  values (coalesce(split_part(new.email, '@', 1), 'My') || '''s organisation')
  returning id into v_org;
  insert into members (user_id, org_id, role) values (new.id, v_org, 'owner');
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Join a colleague's organisation using its join code (moves the user there).
create or replace function public.join_organisation(p_code text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select id into v_org from organisations where join_code = upper(trim(p_code));
  if v_org is null then
    raise exception 'Invalid join code';
  end if;
  delete from members where user_id = auth.uid();
  insert into members (user_id, org_id, role) values (auth.uid(), v_org, 'member');
  return v_org;
end $$;

-- ---------------------------------------------------------------------------
-- Enterprises and their data
-- ---------------------------------------------------------------------------
create table public.enterprises (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  name text not null,
  contact_person text,
  location text,
  sector text,
  description text,
  status text not null default 'active' check (status in ('active', 'paused', 'closed')),
  profile jsonb not null default '{}'::jsonb,
  last_activity_at timestamptz not null default now(),
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.enterprises (org_id, last_activity_at desc);

create table public.messages (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.messages (enterprise_id, created_at);

create table public.facts (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  section text not null check (section in ('business', 'value_creation', 'economics',
    'operations', 'aspirations', 'constraints_opportunities')),
  statement text not null,
  value text,
  unit text,
  source_message_id uuid references public.messages(id) on delete set null,
  confidence real not null default 0.7,
  embedding vector(768),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.facts (enterprise_id, created_at desc);

create table public.profile_proposals (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  section text not null,
  field text not null,
  old_value text,
  new_value text not null,
  reason text,
  source_message_id uuid references public.messages(id) on delete set null,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.profile_proposals (enterprise_id, status);

create table public.problems (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  title text not null,
  description text,
  evidence_fact_ids uuid[] not null default '{}',
  severity int not null default 3 check (severity between 1 and 5),
  priority int not null default 3 check (priority between 1 and 5),
  status text not null default 'open' check (status in ('suggested', 'open', 'investigating',
    'solving', 'resolved', 'dropped')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.problems (enterprise_id, status);

create table public.solutions (
  id uuid primary key default gen_random_uuid(),
  problem_id uuid not null references public.problems(id) on delete cascade,
  title text not null,
  description text,
  pros text,
  cons text,
  est_cost text,
  effort text,
  impact text,
  sources jsonb not null default '[]'::jsonb,
  status text not null default 'proposed' check (status in ('proposed', 'chosen', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.solutions (problem_id);

create table public.outputs (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  solution_id uuid references public.solutions(id) on delete set null,
  type text not null,
  title text not null,
  content text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.outputs (enterprise_id, created_at desc);

create table public.outcomes (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  problem_id uuid references public.problems(id) on delete set null,
  solution_id uuid references public.solutions(id) on delete set null,
  what_happened text not null,
  result text not null default 'unknown' check (result in ('worked', 'partly', 'failed', 'unknown')),
  learnings text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.outcomes (enterprise_id, created_at desc);

-- Cache of web search results (saves free-tier quota). Server-only.
create table public.search_cache (
  query text primary key,
  results jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- updated_at triggers
do $$
declare t text;
begin
  foreach t in array array['organisations','members','enterprises','messages','facts',
    'profile_proposals','problems','solutions','outputs','outcomes','search_cache']
  loop
    execute format('create trigger set_updated_at before update on public.%I
      for each row execute function public.set_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------
alter table public.organisations enable row level security;
alter table public.members enable row level security;
alter table public.enterprises enable row level security;
alter table public.messages enable row level security;
alter table public.facts enable row level security;
alter table public.profile_proposals enable row level security;
alter table public.problems enable row level security;
alter table public.solutions enable row level security;
alter table public.outputs enable row level security;
alter table public.outcomes enable row level security;
alter table public.search_cache enable row level security;
-- search_cache has no policies on purpose: only signed-in API routes reach it through
-- the functions below.

create policy "members read their organisation" on public.organisations
  for select using (public.is_member(id));
create policy "owners rename organisation" on public.organisations
  for update using (exists (select 1 from public.members m where m.org_id = organisations.id
    and m.user_id = auth.uid() and m.role in ('owner', 'admin')));

create policy "members see colleagues" on public.members
  for select using (public.is_member(org_id));

create policy "org members manage enterprises" on public.enterprises
  for all using (public.is_member(org_id)) with check (public.is_member(org_id));

-- True when the signed-in user can see this enterprise.
create or replace function public.can_access_enterprise(p_enterprise uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enterprises e where e.id = p_enterprise and is_member(e.org_id));
$$;

create policy "access via enterprise" on public.messages
  for all using (public.can_access_enterprise(enterprise_id))
  with check (public.can_access_enterprise(enterprise_id));
create policy "access via enterprise" on public.facts
  for all using (public.can_access_enterprise(enterprise_id))
  with check (public.can_access_enterprise(enterprise_id));
create policy "access via enterprise" on public.profile_proposals
  for all using (public.can_access_enterprise(enterprise_id))
  with check (public.can_access_enterprise(enterprise_id));
create policy "access via enterprise" on public.problems
  for all using (public.can_access_enterprise(enterprise_id))
  with check (public.can_access_enterprise(enterprise_id));
create policy "access via enterprise" on public.outputs
  for all using (public.can_access_enterprise(enterprise_id))
  with check (public.can_access_enterprise(enterprise_id));
create policy "access via enterprise" on public.outcomes
  for all using (public.can_access_enterprise(enterprise_id))
  with check (public.can_access_enterprise(enterprise_id));
create policy "access via problem" on public.solutions
  for all using (exists (select 1 from public.problems p where p.id = problem_id
    and public.can_access_enterprise(p.enterprise_id)))
  with check (exists (select 1 from public.problems p where p.id = problem_id
    and public.can_access_enterprise(p.enterprise_id)));

-- ---------------------------------------------------------------------------
-- Functions used by the app
-- ---------------------------------------------------------------------------

-- Most relevant facts for a query embedding (cosine similarity).
create or replace function public.match_facts(p_enterprise_id uuid, p_query_embedding vector(768),
  p_k int default 8)
returns table (id uuid, section text, statement text, value text, unit text,
  source_message_id uuid, similarity real)
language sql stable set search_path = public as $$
  select f.id, f.section, f.statement, f.value, f.unit, f.source_message_id,
         (1 - (f.embedding <=> p_query_embedding))::real as similarity
  from facts f
  where f.enterprise_id = p_enterprise_id
    and f.embedding is not null
    and can_access_enterprise(p_enterprise_id)
  order by f.embedding <=> p_query_embedding
  limit p_k;
$$;

create or replace function public.get_search_cache(p_query text, p_max_age_days int default 7)
returns jsonb language sql stable security definer set search_path = public as $$
  select results from search_cache
  where query = p_query and auth.uid() is not null
    and created_at > now() - make_interval(days => p_max_age_days);
$$;

create or replace function public.put_search_cache(p_query text, p_results jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into search_cache (query, results, created_at) values (p_query, p_results, now())
  on conflict (query) do update set results = excluded.results, created_at = now();
end $$;
