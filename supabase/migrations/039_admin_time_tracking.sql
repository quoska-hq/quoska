-- An explicit, personal admin choice. Existing accounts keep tracking until
-- they answer; no employment schedules or historical time records are changed.
CREATE TABLE public.employee_tracking_preferences (
  employee_id UUID PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL,
  decided_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE public.employee_tracking_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.employee_tracking_preferences FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.employee_tracking_preferences TO authenticated;
GRANT ALL ON public.employee_tracking_preferences TO service_role;
CREATE POLICY tracking_preferences_read_tenant ON public.employee_tracking_preferences
  FOR SELECT TO authenticated USING (EXISTS (
    SELECT 1 FROM public.employees target
    JOIN public.employees viewer ON viewer.tenant_id = target.tenant_id
    WHERE target.id = employee_id AND viewer.user_id = auth.uid() AND viewer.deleted_at IS NULL
  ));

CREATE FUNCTION public.set_my_time_tracking(p_enabled BOOLEAN)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_employee public.employees; v_choice public.employee_tracking_preferences;
BEGIN
  IF p_enabled IS NULL OR auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Invalid tracking choice' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO v_employee FROM public.employees
    WHERE user_id = auth.uid() AND deleted_at IS NULL FOR UPDATE;
  IF v_employee.id IS NULL OR v_employee.role <> 'admin' THEN
    RAISE EXCEPTION 'Only active admins can change their own tracking' USING ERRCODE = '42501';
  END IF;
  IF NOT p_enabled AND EXISTS (SELECT 1 FROM public.time_entries
    WHERE employee_id = v_employee.id AND deleted_at IS NULL AND status IN ('running','paused')) THEN
    RAISE EXCEPTION 'Finish the active entry first' USING ERRCODE = '23514';
  END IF;
  INSERT INTO public.employee_tracking_preferences(employee_id, enabled)
    VALUES(v_employee.id, p_enabled)
    ON CONFLICT(employee_id) DO UPDATE SET enabled = EXCLUDED.enabled, decided_at = now()
    RETURNING * INTO v_choice;
  RETURN jsonb_build_object('enabled',v_choice.enabled,'decidedAt',v_choice.decided_at);
END;
$$;
REVOKE ALL ON FUNCTION public.set_my_time_tracking(BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_time_tracking(BOOLEAN) TO authenticated;

-- Read only the confirmation bit, never Auth addresses or other account data.
CREATE FUNCTION public.get_tenant_tracking_states()
RETURNS TABLE(employee_id UUID, confirmed BOOLEAN)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_tenant UUID;
BEGIN
  SELECT tenant_id INTO v_tenant FROM public.employees
    WHERE user_id = auth.uid() AND deleted_at IS NULL AND role IN ('admin','manager');
  IF v_tenant IS NULL THEN RAISE EXCEPTION 'Not authorized' USING ERRCODE = '42501'; END IF;
  RETURN QUERY SELECT e.id, u.email_confirmed_at IS NOT NULL
    FROM public.employees e LEFT JOIN auth.users u ON u.id = e.user_id
    WHERE e.tenant_id = v_tenant AND e.deleted_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION public.get_tenant_tracking_states() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_tenant_tracking_states() TO authenticated;

-- Serialize a mode switch with new entries, including the extension, imports
-- and direct REST writes. Existing entries remain editable and auditable.
CREATE FUNCTION public.guard_administrative_time_entry()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE v_role TEXT;
BEGIN
  SELECT role INTO v_role FROM public.employees WHERE id = NEW.employee_id FOR UPDATE;
  IF v_role = 'admin' AND EXISTS (SELECT 1 FROM public.employee_tracking_preferences
    WHERE employee_id = NEW.employee_id AND NOT enabled) THEN
    RAISE EXCEPTION 'Enable personal time tracking first' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER guard_administrative_time_entry BEFORE INSERT ON public.time_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_administrative_time_entry();
REVOKE ALL ON FUNCTION public.guard_administrative_time_entry() FROM PUBLIC, anon, authenticated;
