-- Snapshot the original choice once. Never infer historical onboarding dates
-- from mutable settings or from the date an account was created.
CREATE TABLE public.onboarding_starts (
  id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  started_at timestamptz NOT NULL DEFAULT now(),
  self_tracking boolean NOT NULL
);
ALTER TABLE public.onboarding_starts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.onboarding_starts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.onboarding_starts TO service_role;

CREATE FUNCTION public.remember_onboarding_start() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE founder uuid; tracking boolean;
BEGIN
  SELECT id INTO founder FROM public.employees
    WHERE tenant_id = NEW.id AND role = 'admin' AND invited_at IS NULL AND deleted_at IS NULL
    ORDER BY created_at, id LIMIT 1;
  IF founder IS NULL THEN RETURN NEW; END IF;
  IF to_regclass('public.employee_tracking_preferences') IS NOT NULL THEN
    SELECT enabled INTO tracking FROM public.employee_tracking_preferences WHERE employee_id = founder;
  END IF;
  INSERT INTO public.onboarding_starts(id, employee_id, self_tracking)
    VALUES (NEW.id, founder, coalesce(tracking, true)) ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.remember_onboarding_start() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER remember_onboarding_start AFTER UPDATE OF setup_complete ON public.tenants
  FOR EACH ROW WHEN (NEW.setup_complete AND OLD.setup_complete IS NOT TRUE)
  EXECUTE FUNCTION public.remember_onboarding_start();

-- Service-only, no employee identifiers, addresses, tokens or time values
-- other than setup completion leave the database for these metrics.
CREATE VIEW public.onboarding_outcomes WITH (security_invoker = true) AS
SELECT s.id, s.started_at, s.self_tracking,
  EXISTS (SELECT 1 FROM public.time_entries t
    WHERE t.tenant_id = s.id AND t.employee_id = s.employee_id AND t.deleted_at IS NULL
      AND t.entry_source = 'clock' AND t.created_at >= s.started_at
      AND t.created_at < s.started_at + interval '24 hours') AS clocked,
  EXISTS (SELECT 1 FROM public.employees e
    WHERE e.tenant_id = s.id AND e.id <> s.employee_id AND e.deleted_at IS NULL
      AND e.invited_at >= s.started_at AND e.invited_at < s.started_at + interval '24 hours') AS invited,
  EXISTS (SELECT 1 FROM public.browser_extension_tokens d
    WHERE d.tenant_id = s.id AND d.employee_id = s.employee_id AND d.extension_id = 'desktop'
      AND d.created_at >= s.started_at AND d.created_at < s.started_at + interval '168 hours') AS connected,
  EXISTS (SELECT 1 FROM public.time_entries t
    WHERE t.tenant_id = s.id AND t.employee_id = s.employee_id AND t.deleted_at IS NULL
      AND t.entry_source <> 'import' AND t.status = 'completed' AND t.clock_out IS NOT NULL
      AND t.created_at >= s.started_at AND t.created_at < s.started_at + interval '168 hours')
  AND EXISTS (SELECT 1 FROM public.time_entries t
    WHERE t.tenant_id = s.id AND t.employee_id = s.employee_id AND t.deleted_at IS NULL
      AND t.entry_source <> 'import' AND t.status = 'completed' AND t.clock_out IS NOT NULL
      AND t.created_at >= s.started_at + interval '168 hours'
      AND t.created_at < s.started_at + interval '336 hours') AS returned
FROM public.onboarding_starts s;
REVOKE ALL ON public.onboarding_outcomes FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.onboarding_outcomes TO service_role;
NOTIFY pgrst, 'reload schema';
