-- MSME Conversational AI – let the app's API roles use the tables and functions.
-- Run in Supabase after all the earlier migration files: SQL Editor → paste this whole file → Run.
--
-- Newer Supabase projects no longer give the web API roles (anon, authenticated) access to new
-- tables automatically. Row Level Security still decides which rows they can see and change.
-- search_cache gets no grant on purpose: it is only reached through its two functions.

grant usage on schema public to anon, authenticated;

grant select, insert, update, delete on
  public.organisations, public.members, public.enterprises, public.messages, public.facts,
  public.profile_proposals, public.problems, public.solutions, public.outputs, public.outcomes,
  public.documents, public.document_chunks, public.monthly_numbers, public.answer_feedback
to anon, authenticated;

grant execute on function
  public.seed_demo_enterprises(),
  public.match_facts(uuid, vector, int),
  public.match_document_chunks(uuid, vector, int),
  public.match_library_chunks(uuid, vector, int),
  public.similar_outcomes(uuid, int),
  public.get_search_cache(text, int),
  public.put_search_cache(text, jsonb),
  public.is_member(uuid),
  public.can_access_enterprise(uuid),
  public.can_access_document_path(text)
to anon, authenticated;

-- Internal functions that the web API should not call directly (triggers and the old
-- sign-in helpers). Triggers still run: Postgres does not check this when they fire.
revoke execute on function
  public.join_organisation(text),
  public.handle_new_user(),
  public.set_document_org(),
  public.set_chunk_scope()
from public, anon, authenticated;

-- Fixed search path for the two helpers that had none.
alter function public.set_updated_at() set search_path = public;
alter function public.is_member(uuid) set search_path = public;
