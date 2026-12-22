-- MSME Conversational AI – anyone who creates an account is in the team straight away.
-- Run in Supabase after all the earlier migration files: SQL Editor → paste this whole file → Run.
--
-- Replaces the owner's approval. Anyone with the app's link can create an account and then read
-- and change everything, so share the link only with your team.

create or replace function public.ask_to_join(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  u auth.users;
  v_org uuid;
begin
  select * into u from auth.users where id = p_user;
  if u.id is null then return; end if;
  -- "for update": two people signing up at the same moment cannot both become the owner.
  select id into v_org from organisations where id = '00000000-0000-0000-0000-000000000001' for update;
  insert into members (user_id, org_id, role, name, email)
  values (u.id, v_org,
    case when exists (select 1 from members where org_id = v_org) then 'member' else 'owner' end,
    coalesce(nullif(left(trim(u.raw_user_meta_data ->> 'name'), 80), ''), split_part(u.email, '@', 1)), u.email)
  on conflict (user_id, org_id) do nothing;
end $$;

-- Anyone waiting, or removed earlier, is in now.
select public.ask_to_join(u.id) from auth.users u order by u.created_at;

drop function public.answer_join_request(uuid, boolean);
drop function public.remove_member(uuid);
drop table public.join_requests;
drop function public.is_owner(uuid);
