-- Only the service role may restore access. Test with disposable memberships.
BEGIN;
DO $$
DECLARE
  team uuid := gen_random_uuid();
  other_team uuid := gen_random_uuid();
  actor uuid := gen_random_uuid();
  target uuid := gen_random_uuid();
  account uuid := gen_random_uuid();
  outsider uuid := gen_random_uuid();
  member uuid := gen_random_uuid();
  signature text := 'public.reactivate_employee(uuid,uuid,uuid,text,integer)';
BEGIN
  ASSERT NOT has_function_privilege('authenticated',signature,'EXECUTE');
  ASSERT NOT has_function_privilege('anon',signature,'EXECUTE');
  ASSERT has_function_privilege('service_role',signature,'EXECUTE');
  INSERT INTO public.tenants (id,name) VALUES (team,'Restore team'), (other_team,'Other team');
  INSERT INTO auth.users(id,email) VALUES (account, 'restore@example.test');
  INSERT INTO public.employees(id,tenant_id,user_id,first_name,last_name,email,role) VALUES
    (actor,team,gen_random_uuid(),'Admin','One','one@example.test','admin'),
    (member,team,gen_random_uuid(),'Member','Two','two@example.test','employee'),
    (target,team,account,'Managed','Person','restore@example.test','manager'),
    (outsider,other_team,gen_random_uuid(),'Unrelated','Admin','outside@example.test','admin');
  UPDATE public.employees SET deleted_at = now() WHERE id=target;
  UPDATE auth.users SET banned_until = now() + interval '1 day' WHERE id=account;
  ASSERT public.reactivate_employee(team,member,target,'free',3)='forbidden';
  ASSERT public.reactivate_employee(team,outsider,target,'free',3)='forbidden';
  ASSERT public.reactivate_employee(other_team,outsider,target,'free',3)='not_found';
  ASSERT public.reactivate_employee(team,actor,target,'free',3)='suspended';
  UPDATE auth.users SET banned_until = now() + interval '876000 hours' WHERE id=account;
  ASSERT public.reactivate_employee(team,actor,target,'team',10)='plan_changed';
  ASSERT public.reactivate_employee(team,actor,target,'free',2)='limit';
  UPDATE auth.users SET email='different@example.test' WHERE id=account;
  ASSERT public.reactivate_employee(team,actor,target,'free',3)='mismatch';
  ASSERT (SELECT banned_until > now() FROM auth.users WHERE id=account);
  UPDATE auth.users SET email='restore@example.test' WHERE id=account;
  ASSERT public.reactivate_employee(team,actor,target,'free',3)='restored';
  ASSERT public.reactivate_employee(team,actor,target,'free',3)='active';
  ASSERT (SELECT deleted_at IS NULL AND role='manager' FROM public.employees WHERE id=target);
  ASSERT (SELECT banned_until IS NULL AND raw_app_meta_data->>'employee_id'=target::text
    AND raw_app_meta_data->>'role'='manager' FROM auth.users WHERE id=account);
END;
$$;
ROLLBACK;
