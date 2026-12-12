BEGIN;
DO $$
DECLARE
  team uuid := gen_random_uuid();
  person uuid := gen_random_uuid();
  account uuid := gen_random_uuid();
  peer uuid := gen_random_uuid();
  first_day timestamptz := now() - interval '20 days';
  observed public.onboarding_outcomes%rowtype;
BEGIN
  ASSERT NOT has_table_privilege('authenticated','public.onboarding_outcomes','SELECT');
  ASSERT NOT has_table_privilege('anon','public.onboarding_starts','SELECT');
  ASSERT has_table_privilege('service_role','public.onboarding_outcomes','SELECT');
  INSERT INTO public.tenants(id,name,setup_complete) VALUES (team,'Onboarding test',false);
  INSERT INTO auth.users(id,email,email_confirmed_at)
    VALUES (account,account::text || '@example.test',now()),(peer,peer::text || '@example.test',now());
  INSERT INTO public.employees(id,tenant_id,user_id,first_name,last_name,email,role)
    VALUES(person,team,account,'Local','Test',account::text || '@example.test','admin');
  INSERT INTO public.employee_tracking_preferences(employee_id,enabled) VALUES(person,false);
  UPDATE public.tenants SET setup_complete=true WHERE id=team;
  UPDATE public.onboarding_starts SET started_at=first_day WHERE id=team;
  UPDATE public.employee_tracking_preferences SET enabled=true WHERE employee_id=person;
  UPDATE public.tenants SET setup_complete=false WHERE id=team;
  UPDATE public.tenants SET setup_complete=true WHERE id=team;
  SELECT * INTO STRICT observed FROM public.onboarding_outcomes WHERE id=team;
  ASSERT NOT observed.self_tracking AND observed.started_at=first_day;
  INSERT INTO public.employees(id,tenant_id,user_id,first_name,last_name,email,invited_at)
    VALUES(peer,team,peer,'Second','Test',peer::text || '@example.test',first_day+interval '1 hour');
  INSERT INTO public.time_entries(tenant_id,employee_id,date,clock_in,clock_out,status,entry_source,created_at)
    SELECT team,worker,stamp::date,stamp,stamp+interval '5 minutes','completed',source,stamp
    FROM (VALUES (peer,'clock',first_day), (person,'import',first_day),
          (person,'clock',first_day+interval '24 hours'), (person,'manual',first_day+interval '336 hours')) AS v(worker,source,stamp);
  INSERT INTO public.browser_extension_tokens(tenant_id,user_id,employee_id,extension_id,token_hash,created_at)
    VALUES(team,account,person,repeat('a',32),repeat('1',64),first_day),
          (team,account,person,'desktop',repeat('2',64),first_day+interval '168 hours');
  SELECT * INTO STRICT observed FROM public.onboarding_outcomes WHERE id=team;
  ASSERT observed.invited AND NOT observed.clocked AND NOT observed.connected AND NOT observed.returned;
  INSERT INTO public.time_entries(tenant_id,employee_id,date,clock_in,clock_out,status,entry_source,created_at)
    SELECT team,person,stamp::date,stamp,stamp+interval '5 minutes','completed','clock',stamp
    FROM (VALUES (first_day+interval '3 hours'),(first_day+interval '168 hours')) AS v(stamp);
  INSERT INTO public.browser_extension_tokens(tenant_id,user_id,employee_id,extension_id,token_hash,created_at)
    VALUES(team,account,person,'desktop',repeat('3',64),first_day);
  SELECT * INTO STRICT observed FROM public.onboarding_outcomes WHERE id=team;
  ASSERT observed.clocked AND observed.connected AND observed.returned;
END;
$$;
ROLLBACK;
