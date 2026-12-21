-- MSME Conversational AI – no team code: the owner approves new people.
-- Run in Supabase after all the earlier migration files: SQL Editor → paste this whole file → Run.
--
-- The first person to create an account is the owner. Everyone after that waits, and sees nothing,
-- until the owner approves them in Settings. Also removes the demo enterprises feature.

-- People waiting for the owner's approval.
create table public.join_requests (
  user_id uuid primary key references auth.users(id) on delete cascade,
  org_id uuid not null references public.organisations(id) on delete cascade,
  name text,
  email text,
  created_at timestamptz not null default now()
);
alter table public.join_requests enable row level security;

create function public.is_owner(p_org uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from members where org_id = p_org and user_id = auth.uid() and role = 'owner');
$$;

create policy "join requests: own or owner" on public.join_requests
  for select to authenticated
  using (user_id = auth.uid() or public.is_owner(org_id));
revoke all on public.join_requests from anon, authenticated;
grant select on public.join_requests to authenticated;

create trigger notify_team after insert or update or delete on public.join_requests
  for each row execute function public.notify_team();

-- Puts a new account in the waiting list. The very first one becomes the owner.
create function public.ask_to_join(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  u auth.users;
  v_org uuid;
  v_name text;
begin
  select * into u from auth.users where id = p_user;
  if u.id is null then return; end if;
  -- "for update": two people signing up at the same moment cannot both become the owner.
  select id into v_org from organisations where id = '00000000-0000-0000-0000-000000000001' for update;
  v_name := coalesce(nullif(left(trim(u.raw_user_meta_data ->> 'name'), 80), ''), split_part(u.email, '@', 1));
  if not exists (select 1 from members where org_id = v_org) then
    insert into members (user_id, org_id, role, name, email) values (u.id, v_org, 'owner', v_name, u.email);
  elsif not exists (select 1 from members where org_id = v_org and user_id = u.id) then
    insert into join_requests (user_id, org_id, name, email) values (u.id, v_org, v_name, u.email)
    on conflict (user_id) do nothing;
  end if;
end $$;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform ask_to_join(new.id);
  return new;
end $$;

-- For someone who was declined or removed by mistake.
create function public.request_to_join() returns void
language sql security definer set search_path = public as $$
  select ask_to_join(auth.uid());
$$;

create function public.answer_join_request(p_user uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  r join_requests;
begin
  select * into r from join_requests where user_id = p_user and is_owner(org_id) for update;
  if r.user_id is null then raise exception 'Only the team owner can approve people who are waiting.'; end if;
  if p_approve then
    insert into members (user_id, org_id, role, name, email) values (r.user_id, r.org_id, 'member', r.name, r.email)
    on conflict (user_id, org_id) do nothing;
  end if;
  delete from join_requests where user_id = r.user_id;
end $$;

create or replace function public.remove_member(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_org uuid;
begin
  select org_id into v_org from members where user_id = auth.uid() and role = 'owner';
  if v_org is null then raise exception 'Only the team owner can remove people.'; end if;
  if p_user = auth.uid() then raise exception 'You cannot remove yourself.'; end if;
  delete from members where org_id = v_org and user_id = p_user;
end $$;

revoke execute on function public.ask_to_join(uuid) from public, anon, authenticated;
revoke execute on function public.is_owner(uuid), public.request_to_join(), public.answer_join_request(uuid, boolean) from public, anon;
grant execute on function public.is_owner(uuid), public.request_to_join(), public.answer_join_request(uuid, boolean) to authenticated;

-- The team code is gone.
drop function public.join_team(text);
drop function public.add_to_team(uuid, text, text, text);
alter table public.organisations drop column join_code;

-- Accounts created before this update that never joined go to the waiting list.
select public.ask_to_join(u.id) from auth.users u order by u.created_at;

-- The demo enterprises button is gone.
drop function public.seed_demo_enterprises();
