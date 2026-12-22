-- Employees reach only their own entries, breaks and audit trail. Admins and
-- managers keep access to the whole team, but never to another tenant.
BEGIN;
SET LOCAL plpgsql.check_asserts = on;
INSERT INTO public.tenants (id, name) VALUES
  ('f1000000-0000-4000-8000-000000000001', 'Access test'),
  ('f1000000-0000-4000-8000-000000000002', 'Other team');
INSERT INTO auth.users (id, email, email_confirmed_at) VALUES
  ('f2000000-0000-4000-8000-000000000001', 'access-manager@example.test', now()),
  ('f2000000-0000-4000-8000-000000000002', 'access-anna@example.test', now()),
  ('f2000000-0000-4000-8000-000000000003', 'access-ben@example.test', now()),
  ('f2000000-0000-4000-8000-000000000004', 'access-other@example.test', now());
INSERT INTO public.employees (id, tenant_id, user_id, first_name, last_name, email, role) VALUES
  ('f3000000-0000-4000-8000-000000000001', 'f1000000-0000-4000-8000-000000000001',
    'f2000000-0000-4000-8000-000000000001', 'Test', 'Manager', 'access-manager@example.test', 'manager'),
  ('f3000000-0000-4000-8000-000000000002', 'f1000000-0000-4000-8000-000000000001',
    'f2000000-0000-4000-8000-000000000002', 'Anna', 'Test', 'access-anna@example.test', 'employee'),
  ('f3000000-0000-4000-8000-000000000003', 'f1000000-0000-4000-8000-000000000001',
    'f2000000-0000-4000-8000-000000000003', 'Ben', 'Test', 'access-ben@example.test', 'employee'),
  ('f3000000-0000-4000-8000-000000000004', 'f1000000-0000-4000-8000-000000000002',
    'f2000000-0000-4000-8000-000000000004', 'Other', 'Manager', 'access-other@example.test', 'manager');
INSERT INTO public.time_entries (id, tenant_id, employee_id, date, clock_in, status)
SELECT ('f4000000-0000-4000-8000-00000000000' || n)::uuid, 'f1000000-0000-4000-8000-000000000001',
  ('f3000000-0000-4000-8000-00000000000' || n)::uuid,
  (now() AT TIME ZONE 'Europe/Berlin')::date, now(), 'running'
FROM generate_series(2, 3) AS n;
INSERT INTO public.break_sessions (id, tenant_id, time_entry_id)
SELECT ('f5000000-0000-4000-8000-00000000000' || n)::uuid, 'f1000000-0000-4000-8000-000000000001',
  ('f4000000-0000-4000-8000-00000000000' || n)::uuid FROM generate_series(2, 3) AS n;
INSERT INTO public.time_entry_audit (tenant_id, time_entry_id, changed_by, action, field_name)
SELECT 'f1000000-0000-4000-8000-000000000001', ('f4000000-0000-4000-8000-00000000000' || n)::uuid,
  ('f3000000-0000-4000-8000-00000000000' || n)::uuid, 'create', 'clock_in' FROM generate_series(2, 3) AS n;

-- Employee
SELECT set_config('request.jwt.claims', '{"sub":"f2000000-0000-4000-8000-000000000002","app_metadata":{"tenant_id":"f1000000-0000-4000-8000-000000000001","employee_id":"f3000000-0000-4000-8000-000000000002","role":"employee"}}', true);
SET LOCAL ROLE authenticated;
DO $$
DECLARE
  team uuid := 'f1000000-0000-4000-8000-000000000001';
  anna uuid := 'f3000000-0000-4000-8000-000000000002';
  ben uuid := 'f3000000-0000-4000-8000-000000000003';
  own_entry uuid := 'f4000000-0000-4000-8000-000000000002';
  ben_entry uuid := 'f4000000-0000-4000-8000-000000000003';
  affected integer;
BEGIN
  ASSERT (SELECT array_agg(id) FROM public.time_entries) = ARRAY[own_entry], 'entries of colleagues visible';
  ASSERT (SELECT array_agg(time_entry_id) FROM public.break_sessions) = ARRAY[own_entry], 'breaks of colleagues visible';
  ASSERT (SELECT array_agg(time_entry_id) FROM public.time_entry_audit) = ARRAY[own_entry], 'audit of colleagues visible';

  UPDATE public.break_sessions SET duration_minutes = 1 WHERE time_entry_id = ben_entry;
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 0, 'break of a colleague changed';
  DELETE FROM public.break_sessions WHERE time_entry_id = ben_entry;
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 0, 'break of a colleague deleted';
  BEGIN
    INSERT INTO public.break_sessions (tenant_id, time_entry_id) VALUES (team, ben_entry);
    RAISE EXCEPTION 'break for a colleague accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE public.break_sessions SET time_entry_id = ben_entry WHERE time_entry_id = own_entry;
    RAISE EXCEPTION 'break moved to a colleague';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.time_entry_audit (tenant_id, time_entry_id, changed_by, action, field_name)
      VALUES (team, ben_entry, anna, 'update', 'notes');
    RAISE EXCEPTION 'audit record on a foreign entry accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO public.time_entry_audit (tenant_id, time_entry_id, changed_by, action, field_name)
      VALUES (team, own_entry, ben, 'update', 'notes');
    RAISE EXCEPTION 'audit record in the name of a colleague accepted';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;

  -- The regular break and clock-out flow, including RETURNING, still works.
  UPDATE public.break_sessions SET break_end = now(), duration_minutes = 0 WHERE time_entry_id = own_entry;
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 1, 'own break not writable';
  INSERT INTO public.break_sessions (tenant_id, time_entry_id) VALUES (team, own_entry) RETURNING 1 INTO affected;
  INSERT INTO public.time_entry_audit (tenant_id, time_entry_id, changed_by, action, field_name)
    VALUES (team, own_entry, anna, 'pause', 'status') RETURNING 1 INTO affected;
  UPDATE public.time_entries SET notes = 'done' WHERE id = own_entry RETURNING 1 INTO affected;
  ASSERT affected = 1, 'own entry not writable';
END;
$$;

-- Manager of the same team
SELECT set_config('request.jwt.claims', '{"sub":"f2000000-0000-4000-8000-000000000001","app_metadata":{"tenant_id":"f1000000-0000-4000-8000-000000000001","employee_id":"f3000000-0000-4000-8000-000000000001","role":"manager"}}', true);
DO $$
DECLARE
  team uuid := 'f1000000-0000-4000-8000-000000000001';
  manager uuid := 'f3000000-0000-4000-8000-000000000001';
  ben_entry uuid := 'f4000000-0000-4000-8000-000000000003';
  affected integer;
BEGIN
  ASSERT (SELECT count(*) FROM public.time_entries) = 2, 'manager cannot read the team';
  ASSERT (SELECT count(DISTINCT time_entry_id) FROM public.break_sessions) = 2, 'manager cannot read breaks';
  ASSERT (SELECT count(DISTINCT time_entry_id) FROM public.time_entry_audit) = 2, 'manager cannot read the audit trail';
  UPDATE public.time_entries SET notes = 'checked' WHERE id = ben_entry;
  GET DIAGNOSTICS affected = ROW_COUNT;
  ASSERT affected = 1, 'manager cannot edit';
  INSERT INTO public.time_entry_audit (tenant_id, time_entry_id, changed_by, action, field_name, reason)
    VALUES (team, ben_entry, manager, 'update', 'notes', 'Checked');
END;
$$;

-- A demotion applies even while the old session still claims manager access.
RESET ROLE;
UPDATE public.employees SET role = 'employee' WHERE id = 'f3000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.time_entries) = 0;
  ASSERT (SELECT count(*) FROM public.break_sessions) = 0;
  ASSERT (SELECT count(*) FROM public.time_entry_audit) = 1;
  UPDATE public.time_entries SET notes = 'denied';
  ASSERT NOT FOUND;
END;
$$;

-- Manager who became an employee keeps only the records of their own changes.
SELECT set_config('request.jwt.claims', '{"sub":"f2000000-0000-4000-8000-000000000001","app_metadata":{"tenant_id":"f1000000-0000-4000-8000-000000000001","employee_id":"f3000000-0000-4000-8000-000000000001","role":"employee"}}', true);
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.time_entries) = 0;
  ASSERT (SELECT count(*) FROM public.time_entry_audit) = 1;
END;
$$;

-- Deactivation also disables the personal export exception immediately.
RESET ROLE;
UPDATE public.employees SET deleted_at = now() WHERE id = 'f3000000-0000-4000-8000-000000000001';
SET LOCAL ROLE authenticated;
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.time_entry_audit) = 0;
END;
$$;

-- Manager of another team
SELECT set_config('request.jwt.claims', '{"sub":"f2000000-0000-4000-8000-000000000004","app_metadata":{"tenant_id":"f1000000-0000-4000-8000-000000000002","employee_id":"f3000000-0000-4000-8000-000000000004","role":"manager"}}', true);
DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.time_entries) = 0;
  ASSERT (SELECT count(*) FROM public.break_sessions) = 0;
  ASSERT (SELECT count(*) FROM public.time_entry_audit) = 0;
END;
$$;

ROLLBACK;
