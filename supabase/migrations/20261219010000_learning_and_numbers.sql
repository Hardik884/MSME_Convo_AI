-- MSME Conversational AI – more information for better advice:
-- registrations checklist, monthly numbers, feedback on AI answers, edited outputs,
-- and outcomes from similar enterprises.
-- Run in Supabase after the documents file: SQL Editor → paste this whole file → Run.

-- ---------------------------------------------------------------------------
-- Registrations and finance status (yes / no / applied / unknown – never ID numbers)
-- e.g. {"udyam": {"status": "yes"}, "gst": {"status": "no", "note": "turnover below limit"}}
-- ---------------------------------------------------------------------------
alter table public.enterprises add column registrations jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- Monthly numbers (one row per enterprise per month)
-- ---------------------------------------------------------------------------
create table public.monthly_numbers (
  id uuid primary key default gen_random_uuid(),
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  sales numeric,              -- ₹ received from sales
  material_cost numeric,      -- ₹ spent on raw material and packaging
  other_costs numeric,        -- ₹ rent, wages, electricity, transport…
  units_made numeric,
  units_sold numeric,
  loan_repayment numeric,     -- ₹ paid towards loans
  notes text,
  created_by uuid references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (enterprise_id, month)
);

-- ---------------------------------------------------------------------------
-- Feedback on AI answers and outputs (thumbs up / down with an optional note)
-- ---------------------------------------------------------------------------
create table public.answer_feedback (
  id uuid primary key default gen_random_uuid(),
  org_id uuid not null references public.organisations(id) on delete cascade,
  enterprise_id uuid not null references public.enterprises(id) on delete cascade,
  message_id uuid references public.messages(id) on delete cascade,
  output_id uuid references public.outputs(id) on delete cascade,
  rating smallint not null check (rating in (-1, 1)),
  comment text,
  created_by uuid not null references auth.users(id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (message_id is not null or output_id is not null)
);
create unique index on public.answer_feedback (created_by, message_id) where message_id is not null;
create unique index on public.answer_feedback (created_by, output_id) where output_id is not null;
create index on public.answer_feedback (org_id, created_at desc);

create trigger set_feedback_org before insert on public.answer_feedback
  for each row execute function public.set_document_org();

-- Outputs the user corrected are kept as good examples for next time.
alter table public.outputs add column edited boolean not null default false;

create trigger set_updated_at before update on public.monthly_numbers
  for each row execute function public.set_updated_at();
create trigger set_updated_at before update on public.answer_feedback
  for each row execute function public.set_updated_at();

alter table public.monthly_numbers enable row level security;
alter table public.answer_feedback enable row level security;

create policy "access via enterprise" on public.monthly_numbers
  for all using (public.can_access_enterprise(enterprise_id))
  with check (public.can_access_enterprise(enterprise_id));
create policy "team reads feedback" on public.answer_feedback
  for select using (public.is_member(org_id));
create policy "own feedback" on public.answer_feedback
  for all using (created_by = auth.uid() and public.can_access_enterprise(enterprise_id))
  with check (created_by = auth.uid() and public.can_access_enterprise(enterprise_id));

-- ---------------------------------------------------------------------------
-- What happened with similar enterprises in the same organisation:
-- same sector first, then same place, then what worked, newest first.
-- ---------------------------------------------------------------------------
create or replace function public.similar_outcomes(p_enterprise_id uuid, p_k int default 5)
returns table (enterprise_name text, sector text, location text, problem_title text,
  what_happened text, result text, learnings text, created_at timestamptz)
language sql stable set search_path = public as $$
  with me as (select org_id, sector, location from enterprises where id = p_enterprise_id)
  select e.name, e.sector, e.location, p.title, o.what_happened, o.result, o.learnings, o.created_at
  from outcomes o
  join enterprises e on e.id = o.enterprise_id
  left join problems p on p.id = o.problem_id
  cross join me
  where e.org_id = me.org_id
    and e.id <> p_enterprise_id
    and o.result <> 'unknown'
  order by
    (coalesce(lower(e.sector) = lower(me.sector), false))::int * 2
      + (coalesce(lower(e.location) = lower(me.location), false))::int
      + (o.result in ('worked', 'partly'))::int desc,
    o.created_at desc
  limit p_k;
$$;
