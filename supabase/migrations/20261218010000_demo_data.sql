-- MSME Conversational AI – demo data (optional)
-- Run in Supabase after the first migration: SQL Editor → paste this whole file → Run.

-- ---------------------------------------------------------------------------
-- Demo data: three sample enterprises for the caller's organisation (or the shared workspace)
-- ---------------------------------------------------------------------------
create or replace function public.seed_demo_enterprises() returns int
language plpgsql security invoker set search_path = public as $$
declare
  v_org uuid;
  v_e uuid;
  v_m uuid;
  v_f uuid;
begin
  -- The signed-in user's organisation, or the shared workspace when the app runs without sign-in.
  select org_id into v_org from members where user_id = auth.uid() limit 1;
  if v_org is null then v_org := '00000000-0000-0000-0000-000000000001'; end if;

  -- 1. Sunita Herbal
  insert into enterprises (org_id, name, contact_person, location, sector, description, profile)
  values (v_org, 'Sunita Herbal (demo)', 'Sunita Patil', 'Nashik, Maharashtra', 'Herbal / cosmetics',
    'Sunita makes handmade herbal soaps and sells them at local markets and to two shops.',
    '{"business":{"fields":{"what_it_does":"Handmade herbal soaps (neem, aloe, turmeric)","team_size":"Sunita + 2 women from her SHG, part-time","years_operating":"3 years"}},
      "value_creation":{"fields":{"customers":"Local households, 2 general stores in Nashik","sales_channels":"Weekly market stall, 2 retail shops","pricing":"₹60 per 100 g bar"}},
      "economics":{"fields":{"major_costs":"Soap base ₹200/kg, essential oils, packaging","monthly_revenue":"About ₹18,000"}},
      "operations":{"fields":{"capacity":"About 300 bars a month","raw_materials":"Buys soap base 5 kg at a time from a Nashik trader"}},
      "aspirations":{"fields":{"goals":"Sell online and reach ₹50,000 a month"}},
      "constraints_opportunities":{"fields":{"key_constraints":"Thin margins, small purchase quantities"}}}'::jsonb)
  returning id into v_e;
  insert into messages (enterprise_id, role, content) values (v_e, 'user',
    'Spoke to Sunita today. She''s paying ₹200/kg for soap base and is struggling to maintain margins.')
  returning id into v_m;
  insert into messages (enterprise_id, role, content, metadata) values (v_e, 'assistant',
    'I''ve updated the enterprise record.' || chr(10) || chr(10) ||
    'Given her current production volume, sourcing costs could be worth investigating.' || chr(10) || chr(10) ||
    'Do we know her monthly consumption and how much she can afford to purchase at once?',
    '{"kind":"chat","suggestions":[{"label":"Investigate costs","prompt":"Help me investigate her raw material costs"},{"label":"Find suppliers","prompt":"Find cheaper soap base suppliers near Nashik"}]}'::jsonb);
  insert into facts (enterprise_id, section, statement, value, unit, source_message_id, confidence)
  values (v_e, 'economics', 'Pays ₹200 per kg for soap base', '200', '₹/kg', v_m, 0.95)
  returning id into v_f;
  insert into facts (enterprise_id, section, statement, source_message_id, confidence)
  values (v_e, 'constraints_opportunities', 'Struggling to maintain margins', v_m, 0.9);
  insert into problems (enterprise_id, title, description, evidence_fact_ids, severity, priority, status)
  values (v_e, 'High raw material cost for soap base',
    'Soap base at ₹200/kg bought in small lots squeezes margins. Bulk or group buying may lower the price.',
    array[v_f], 4, 5, 'open');

  -- 2. Handloom Unit
  insert into enterprises (org_id, name, contact_person, location, sector, description, profile)
  values (v_org, 'Handloom Unit (demo)', 'Ramesh Kumar', 'Chanderi, Madhya Pradesh', 'Handloom / textiles',
    'Family handloom unit with 4 looms weaving Chanderi sarees, selling mostly through a local trader.',
    '{"business":{"fields":{"what_it_does":"Weaves Chanderi cotton-silk sarees","team_size":"Family of 5, 4 looms"}},
      "value_creation":{"fields":{"sales_channels":"Sells most sarees to one local trader","pricing":"₹2,500–₹4,000 per saree to the trader"}},
      "operations":{"fields":{"capacity":"About 20 sarees a month","raw_materials":"Yarn bought on credit from the same trader"}},
      "constraints_opportunities":{"fields":{"key_constraints":"Depends on one trader for yarn and sales"}}}'::jsonb)
  returning id into v_e;
  insert into messages (enterprise_id, role, content) values (v_e, 'user',
    'Ramesh has 4 looms and makes about 20 sarees a month. He sells almost all of them to one trader who also gives him yarn on credit.');

  -- 3. Shakti Foods
  insert into enterprises (org_id, name, contact_person, location, sector, description, profile)
  values (v_org, 'Shakti Foods (demo)', 'Meena Devi (SHG leader)', 'Sitapur, Uttar Pradesh', 'Food processing',
    'Women''s self-help group making pickles and papad, selling at fairs and to a few kirana stores.',
    '{"business":{"fields":{"what_it_does":"Mango and lemon pickles, papad","team_size":"12 SHG members","legal_status":"SHG, not Udyam registered"}},
      "value_creation":{"fields":{"customers":"Fair visitors, 6 kirana stores","pricing":"Pickle ₹120 per 500 g jar"}},
      "aspirations":{"fields":{"goals":"Get FSSAI registration and supply to a supermarket in Lucknow"}}}'::jsonb)
  returning id into v_e;
  insert into messages (enterprise_id, role, content) values (v_e, 'user',
    'Meena''s SHG of 12 women makes pickles and papad. They want to sell to a supermarket in Lucknow but have no FSSAI registration yet.');

  return 3;
end $$;
