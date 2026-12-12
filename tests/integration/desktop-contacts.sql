BEGIN;
DO $$
DECLARE
  team uuid := gen_random_uuid();
  person uuid := gen_random_uuid();
  account uuid := gen_random_uuid();
  token uuid := gen_random_uuid();
  entry uuid := gen_random_uuid();
  previous uuid := gen_random_uuid();
  question jsonb;
  contact timestamptz := now() - interval '20 minutes';
BEGIN
  ASSERT NOT has_function_privilege('authenticated','public.desktop_clock_contact(uuid,uuid,text)','EXECUTE');
  ASSERT NOT has_table_privilege('anon','public.desktop_clock_contacts','SELECT');
  INSERT INTO public.tenants(id,name,automatic_breaks_enabled) VALUES (team,'Desktop test',true);
  INSERT INTO auth.users(id,email,email_confirmed_at) VALUES (account,account::text || '@example.test',now());
  INSERT INTO public.employees(id,tenant_id,user_id,first_name,last_name,email)
    VALUES(person,team,account,'Local','Test',account::text || '@example.test');
  INSERT INTO public.browser_extension_tokens(id,tenant_id,user_id,employee_id,extension_id,token_hash)
    VALUES(token,team,account,person,repeat('a',32),repeat('c',64));
  BEGIN
    PERFORM public.desktop_clock_contact(token);
    RAISE EXCEPTION 'Extension accepted as desktop';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  UPDATE public.browser_extension_tokens SET extension_id = 'desktop' WHERE id = token;
  ASSERT public.desktop_clock_contact(token) IS NULL;
  INSERT INTO public.time_entries(id,tenant_id,employee_id,date,clock_in,clock_out,status,clock_session_id,
    clock_session_started_at,break_minutes)
    VALUES(previous,team,person,current_date,now()-interval '8 hours',now()-interval '1 hour','completed',
      previous,now()-interval '8 hours',15);
  INSERT INTO public.time_entries(id,tenant_id,employee_id,date,clock_in,clock_session_id,clock_session_started_at)
    VALUES(entry,team,person,current_date,now()-interval '1 hour',previous,now()-interval '8 hours');
  ASSERT public.desktop_clock_contact(token) IS NULL;
  UPDATE public.desktop_clock_contacts SET last_contact = contact WHERE employee_id = person;
  question := public.desktop_clock_contact(token);
  ASSERT question->>'entryId' = entry::text;
  ASSERT question = public.desktop_clock_contact(token);
  ASSERT (SELECT clock_out IS NULL FROM public.time_entries WHERE id = entry);

  -- Another client paused before responding. Never close its entry.
  UPDATE public.time_entries SET status='paused' WHERE id=entry;
  BEGIN
    PERFORM public.desktop_clock_contact(token, (question->>'id')::uuid, 'finish');
    RAISE EXCEPTION 'Stale question accepted';
  EXCEPTION WHEN no_data_found THEN NULL; END;
  ASSERT (SELECT clock_out IS NULL FROM public.time_entries WHERE id = entry);
  UPDATE public.time_entries SET status='running' WHERE id=entry;
  -- Simulate a different row version (the test runs in one transaction).
  UPDATE public.desktop_clock_contacts SET entry_version=contact WHERE employee_id=person;
  ASSERT public.desktop_clock_contact(token) IS NULL;
  UPDATE public.desktop_clock_contacts SET last_contact=contact WHERE employee_id=person;
  question := public.desktop_clock_contact(token);
  PERFORM public.desktop_clock_contact(token, (question->>'id')::uuid,'finish');
  ASSERT (SELECT clock_out=contact AND status='completed' AND automatic_break_minutes=15
    FROM public.time_entries WHERE id=entry);
  ASSERT EXISTS (SELECT FROM public.time_entry_audit WHERE time_entry_id=entry
    AND field_name='clock_out' AND changed_by=person AND new_value::timestamptz=contact);
  ASSERT EXISTS (SELECT FROM public.notifications WHERE employee_id=person AND type='automatic_break_added');
  UPDATE public.browser_extension_tokens SET revoked_at=now() WHERE id=token;
  BEGIN
    PERFORM public.desktop_clock_contact(token);
    RAISE EXCEPTION 'Revoked token accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END;
$$;
ROLLBACK;
