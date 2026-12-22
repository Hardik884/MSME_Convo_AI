-- MSME Conversational AI – a running summary of each enterprise's older chat messages.
-- Run in Supabase after all the earlier migration files: SQL Editor → paste this whole file → Run.
--
-- The AI reads the recent messages in full and this summary for everything before them, so
-- long conversations do not lose what was said at the start.

alter table public.enterprises
  add column chat_summary text,
  add column chat_summary_until timestamptz; -- the newest message the summary includes
