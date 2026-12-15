-- Existing organisations keep their German defaults. Swiss cantons use ISO
-- subdivision codes in the existing region field, never German 'all' rows.
ALTER TABLE public.tenants
  ADD COLUMN country text NOT NULL DEFAULT 'DE' CHECK (country IN ('DE', 'CH')),
  ADD COLUMN swiss_rules jsonb NOT NULL DEFAULT '{}'::jsonb
    CHECK (jsonb_typeof(swiss_rules) = 'object'),
  ADD CONSTRAINT country_region_matches CHECK (
    (country = 'DE' AND coalesce(bundesland, '') NOT LIKE 'CH-%') OR
    (country = 'CH' AND bundesland IS NOT NULL AND
      bundesland ~ '^CH-(AG|AR|AI|BL|BS|BE|FR|GE|GL|GR|JU|LU|NE|NW|OW|SH|SZ|SO|SG|TI|TG|UR|VD|VS|ZG|ZH)$'
      AND NOT automatic_breaks_enabled)
  );

-- A Swiss company has one calendar. Enforce that invariant even on invite
-- retries, imports and direct inserts. German employee overrides stay intact.
CREATE FUNCTION public.check_employee_region() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE region text;
BEGIN
  SELECT bundesland INTO region FROM public.tenants WHERE id = NEW.tenant_id;
  IF region LIKE 'CH-%' THEN
    NEW.bundesland := region;
  ELSIF NEW.bundesland LIKE 'CH-%' THEN
    RAISE EXCEPTION 'Employee and employer countries differ';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER check_employee_region
  BEFORE INSERT OR UPDATE OF bundesland, tenant_id ON public.employees
  FOR EACH ROW EXECUTE FUNCTION public.check_employee_region();

CREATE FUNCTION public.apply_setup_region() RETURNS trigger
LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF OLD.setup_complete THEN
    RAISE EXCEPTION 'Changing countries or cantons requires migration of existing balances';
  END IF;
  UPDATE public.employees SET bundesland = NEW.bundesland WHERE tenant_id = NEW.id;
  RETURN NEW;
END $$;
CREATE TRIGGER apply_setup_region
  AFTER UPDATE OF country, bundesland ON public.tenants
  FOR EACH ROW WHEN ((NEW.country = 'CH' OR OLD.country = 'CH') AND
    (OLD.country IS DISTINCT FROM NEW.country OR OLD.bundesland IS DISTINCT FROM NEW.bundesland))
  EXECUTE FUNCTION public.apply_setup_region();

-- Half-day credits also affect leave requests and reported sick days.
ALTER TABLE public.leave_requests ALTER COLUMN work_days_count TYPE numeric(10,1);
ALTER TABLE public.sick_entries ALTER COLUMN work_days_count TYPE numeric(10,1);
