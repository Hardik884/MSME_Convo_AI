-- MSME Conversational AI – team sign-in and live sync.
-- Run in Supabase after all the earlier migration files: SQL Editor → paste this whole file → Run.
--
-- Closes the open access from the shared-workspace file: only signed-in team members can read or
-- change anything. Everyone in the team sees the same enterprises, chats and records. Existing
-- data stays and belongs to the team.

-- ---------------------------------------------------------------------------
-- Team members
-- ---------------------------------------------------------------------------
alter table public.members add column name text, add column email text;

-- The old code could be read without signing in, so make a new one.
update public.organisations set name = 'Our team', join_code = default
where id = '00000000-0000-0000-0000-000000000001';

create or replace function public.is_member(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where org_id = p_org and user_id = auth.uid());
$$;

create or replace function public.can_access_enterprise(p_enterprise uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from enterprises e where e.id = p_enterprise and is_member(e.org_id));
$$;

create or replace function public.can_access_document_path(p_name text) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare
  v_folder text := split_part(p_name, '/', 1);
begin
  if v_folder !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;
  return can_access_enterprise(v_folder::uuid) or is_member(v_folder::uuid);
end $$;

-- Adds a user to the team with this code. The first person to join is the owner.
create or replace function public.add_to_team(p_user uuid, p_code text, p_name text, p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select id into v_org from organisations where join_code = upper(trim(p_code)) for update;
  if v_org is null then return false; end if;
  insert into members (user_id, org_id, role, name, email)
  values (p_user, v_org,
    case when exists (select 1 from members where org_id = v_org) then 'member' else 'owner' end,
    coalesce(nullif(left(trim(p_name), 80), ''), split_part(p_email, '@', 1)), p_email)
  on conflict (user_id, org_id) do nothing;
  return true;
end $$;

-- Sign-up sends the name and team code. Without the right code the account sees nothing.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform add_to_team(new.id, new.raw_user_meta_data ->> 'team_code', new.raw_user_meta_data ->> 'name', new.email);
  return new;
end $$;

-- For someone who signed up with a wrong code: enter the right one later.
drop function public.join_organisation(text);
create function public.join_team(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  u auth.users;
begin
  select * into u from auth.users where id = auth.uid();
  if u.id is null then return false; end if;
  return add_to_team(u.id, p_code, u.raw_user_meta_data ->> 'name', u.email);
end $$;

-- The owner removes someone. The team code changes too, so they cannot simply join again.
create function public.remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from members where user_id = auth.uid() and role = 'owner';
  if v_org is null then raise exception 'Only the team owner can remove people.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot remove yourself.'; end if;
  delete from members where org_id = v_org and user_id = p_user;
  if found then
    update organisations set join_code = default where id = v_org;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Close access without sign-in
-- ---------------------------------------------------------------------------
create or replace function public.get_search_cache(p_query text, p_max_age_days int default 7)
returns jsonb language sql stable security definer set search_path = public as $$
  select results from search_cache
  where query = p_query and exists (select 1 from members where user_id = auth.uid())
    and created_at > now() - make_interval(days => p_max_age_days);
$$;

create or replace function public.put_search_cache(p_query text, p_results jsonb)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from members where user_id = auth.uid()) then raise exception 'Not a team member'; end if;
  insert into search_cache (query, results, created_at) values (p_query, p_results, now())
  on conflict (query) do update set results = excluded.results, created_at = now();
end $$;

revoke all on all tables in schema public from anon;
revoke insert, update, delete on public.members, public.organisations from authenticated;
revoke execute on function
  public.seed_demo_enterprises(),
  public.match_facts(uuid, vector, int),
  public.match_document_chunks(uuid, vector, int),
  public.match_library_chunks(uuid, vector, int),
  public.similar_outcomes(uuid, int),
  public.get_search_cache(text, int),
  public.put_search_cache(text, jsonb),
  public.is_member(uuid),
  public.can_access_enterprise(uuid),
  public.can_access_document_path(text),
  public.join_team(text),
  public.remove_member(uuid)
from public, anon;
revoke execute on function public.add_to_team(uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.join_team(text), public.remove_member(uuid) to authenticated;

drop policy if exists "documents: read" on storage.objects;
drop policy if exists "documents: upload" on storage.objects;
drop policy if exists "documents: delete" on storage.objects;
create policy "documents: read" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and public.can_access_document_path(name));
create policy "documents: upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'documents' and public.can_access_document_path(name));
create policy "documents: delete" on storage.objects
  for delete to authenticated
  using (bucket_id = 'documents' and public.can_access_document_path(name));

-- Deleting someone's account keeps the work they added.
do $$
declare t text;
begin
  foreach t in array array['enterprises','messages','documents','monthly_numbers','answer_feedback']
  loop
    execute format('alter table public.%I drop constraint %I', t, t || '_created_by_fkey');
    execute format('alter table public.%I add constraint %I foreign key (created_by)
      references auth.users(id) on delete set null', t, t || '_created_by_fkey');
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Live sync: every change sends a tiny note (which table, which row) to the team's private
-- channel "team:<organisation id>". Open screens then load what changed. No data is in the note.
-- ---------------------------------------------------------------------------
create function public.notify_team() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb;
  v_enterprise uuid;
  v_org uuid;
begin
  if tg_op = 'DELETE' then v_row := to_jsonb(old); else v_row := to_jsonb(new); end if;
  if tg_table_name = 'enterprises' then
    v_enterprise := (v_row ->> 'id')::uuid;
  elsif tg_table_name = 'solutions' then
    select enterprise_id into v_enterprise from problems where id = (v_row ->> 'problem_id')::uuid;
  else
    v_enterprise := (v_row ->> 'enterprise_id')::uuid;
  end if;
  v_org := (v_row ->> 'org_id')::uuid;
  if v_org is null then
    select org_id into v_org from enterprises where id = v_enterprise;
  end if;
  if v_org is not null then
    perform realtime.send(
      jsonb_build_object('table', tg_table_name, 'op', tg_op, 'id', v_row ->> 'id', 'enterprise_id', v_enterprise),
      'changed', 'team:' || v_org, true);
  end if;
  return null;
end $$;
revoke execute on function public.notify_team() from public, anon, authenticated;

do $$
declare t text;
begin
  foreach t in array array['enterprises','messages','facts','profile_proposals','problems','solutions',
    'outputs','outcomes','documents','monthly_numbers','answer_feedback','members']
  loop
    execute format('create trigger notify_team after insert or update or delete on public.%I
      for each row execute function public.notify_team()', t);
  end loop;
end $$;

create policy "team members listen to their team" on realtime.messages
  for select to authenticated
  using (extension = 'broadcast'
    and realtime.topic() in (select 'team:' || m.org_id from public.members m where m.user_id = auth.uid()));
