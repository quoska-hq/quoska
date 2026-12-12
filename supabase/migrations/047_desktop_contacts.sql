-- Desktop devices share the existing revocable clock scopes, with a distinct
-- client type. A Chromium extension ID cannot equal 'desktop'.
ALTER TABLE public.browser_extension_tokens
  DROP CONSTRAINT browser_extension_tokens_extension_id_check,
  ADD CONSTRAINT browser_extension_tokens_extension_id_check
    CHECK (extension_id = 'desktop' OR extension_id ~ '^[a-p]{32}$');

-- Keep only the most recent contact across a person's desktops. No activity log.
CREATE TABLE public.desktop_clock_contacts (
  employee_id uuid PRIMARY KEY REFERENCES public.employees(id) ON DELETE CASCADE,
  entry_id uuid NOT NULL REFERENCES public.time_entries(id) ON DELETE CASCADE,
  entry_version timestamptz NOT NULL,
  last_contact timestamptz NOT NULL,
  question_id uuid
);
ALTER TABLE public.desktop_clock_contacts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.desktop_clock_contacts FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.desktop_clock_contacts TO service_role;

-- The only accepted input for a retrospective stop is the opaque, single-use
-- question ID. No wall clock, duration or employee ID comes from the desktop.
CREATE FUNCTION public.desktop_clock_contact(
  p_token_id uuid, p_question_id uuid DEFAULT NULL, p_decision text DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  v_token public.browser_extension_tokens%ROWTYPE;
  v_entry public.time_entries%ROWTYPE;
  v_contact public.desktop_clock_contacts%ROWTYPE;
  v_now timestamptz;
  v_same boolean;
  v_segment public.time_entries%ROWTYPE;
  v_gross integer;
  v_missing integer;
  v_added integer;
  v_total integer := 0;
BEGIN
  SELECT * INTO v_token FROM public.browser_extension_tokens
    WHERE id = p_token_id AND extension_id = 'desktop'
      AND scopes @> ARRAY['clock:read','clock:write']::text[]
      AND revoked_at IS NULL AND deleted_at IS NULL AND expires_at > now() FOR SHARE;
  IF NOT FOUND OR NOT EXISTS (SELECT FROM public.employees
    WHERE tenant_id = v_token.tenant_id AND id = v_token.employee_id
      AND user_id = v_token.user_id AND deleted_at IS NULL) THEN
    RAISE insufficient_privilege;
  END IF;

  SELECT * INTO v_entry FROM public.time_entries
    WHERE employee_id = v_token.employee_id AND tenant_id = v_token.tenant_id
      AND status = 'running' AND deleted_at IS NULL AND clock_out IS NULL FOR UPDATE;
  SELECT * INTO v_contact FROM public.desktop_clock_contacts
    WHERE employee_id = v_token.employee_id FOR UPDATE;
  v_now := clock_timestamp();
  v_same := coalesce(v_entry.id = v_contact.entry_id
    AND v_contact.entry_version = v_entry.updated_at AND v_contact.last_contact > v_entry.clock_in, false);

  IF p_decision IS NOT NULL OR p_question_id IS NOT NULL THEN
    IF NOT v_same OR p_question_id IS NULL OR v_contact.question_id IS DISTINCT FROM p_question_id
      OR p_decision IS NULL OR p_decision NOT IN ('finish','continue')
      OR EXISTS (SELECT FROM public.break_sessions WHERE time_entry_id = v_entry.id
        AND (break_end IS NULL OR break_end > v_contact.last_contact)) THEN
      RAISE EXCEPTION 'Stempelung hat sich geändert.' USING ERRCODE = 'P0002';
    END IF;
  ELSIF v_entry.id IS NULL THEN
    RETURN NULL;
  ELSIF v_same AND (v_contact.question_id IS NOT NULL
    OR v_now - v_contact.last_contact >= interval '15 minutes') THEN
    IF v_contact.question_id IS NULL THEN
      UPDATE public.desktop_clock_contacts SET question_id = gen_random_uuid()
        WHERE employee_id = v_token.employee_id RETURNING * INTO v_contact;
    END IF;
    RETURN jsonb_build_object('id', v_contact.question_id, 'entryId', v_entry.id,
      'lastContact', v_contact.last_contact);
  END IF;

  IF p_decision = 'finish' THEN
    UPDATE public.time_entries SET status = 'completed', clock_out = v_contact.last_contact
      WHERE id = v_entry.id;
    INSERT INTO public.time_entry_audit
      (time_entry_id, tenant_id, changed_by, action, field_name, new_value, reason)
    VALUES (v_entry.id, v_entry.tenant_id, v_entry.employee_id, 'update', 'clock_out',
      v_contact.last_contact::text, 'Quoska Desktop – letzte Verbindung als Arbeitsende bestätigt');

    -- Same allocation as transition_clock_project. Include prior segments and
    -- their actual pauses, and never consume a whole segment as a break.
    IF EXISTS (SELECT FROM public.tenants WHERE id = v_entry.tenant_id AND automatic_breaks_enabled) THEN
      PERFORM id FROM public.time_entries WHERE tenant_id = v_entry.tenant_id
        AND employee_id = v_entry.employee_id AND status = 'completed' AND deleted_at IS NULL
        AND (id = v_entry.id OR clock_session_id = v_entry.clock_session_id) ORDER BY id FOR UPDATE;
      SELECT round(sum(extract(epoch FROM (clock_out - clock_in))) / 60), -sum(break_minutes)
        INTO v_gross, v_missing FROM public.time_entries WHERE tenant_id = v_entry.tenant_id
          AND employee_id = v_entry.employee_id AND status = 'completed' AND deleted_at IS NULL
          AND (id = v_entry.id OR clock_session_id = v_entry.clock_session_id);
      v_missing := v_missing + CASE WHEN v_gross > 540 THEN 45 WHEN v_gross > 360 THEN 30 ELSE 0 END;
      FOR v_segment IN SELECT * FROM public.time_entries WHERE tenant_id = v_entry.tenant_id
        AND employee_id = v_entry.employee_id AND status = 'completed' AND deleted_at IS NULL
        AND (id = v_entry.id OR clock_session_id = v_entry.clock_session_id)
        ORDER BY clock_in DESC, id
      LOOP
        EXIT WHEN v_missing <= 0;
        v_added := least(v_missing, ceil(extract(epoch FROM (v_segment.clock_out - v_segment.clock_in))
          / 60)::integer - 1 - v_segment.break_minutes);
        CONTINUE WHEN v_added <= 0;
        UPDATE public.time_entries SET break_minutes = break_minutes + v_added,
          automatic_break_minutes = automatic_break_minutes + v_added WHERE id = v_segment.id;
        INSERT INTO public.time_entry_audit
          (time_entry_id, tenant_id, changed_by, action, field_name, old_value, new_value, reason)
        VALUES (v_segment.id, v_entry.tenant_id, v_entry.employee_id, 'update', 'break_minutes',
          v_segment.break_minutes::text, (v_segment.break_minutes + v_added)::text,
          format('Automatische Mindestpause ergänzt (%s Min)', v_added));
        v_total := v_total + v_added;
        v_missing := v_missing - v_added;
      END LOOP;
      IF v_total > 0 THEN
        INSERT INTO public.notifications (tenant_id, employee_id, type, title, message)
        VALUES (v_entry.tenant_id, v_entry.employee_id, 'automatic_break_added', 'Pause automatisch ergänzt',
          format('Quoska hat %s Minuten Pause ergänzt. Bitte prüfe deine Zeiten.', v_total));
      END IF;
    END IF;
    UPDATE public.desktop_clock_contacts SET question_id = NULL WHERE employee_id = v_token.employee_id;
  ELSE
    INSERT INTO public.desktop_clock_contacts (employee_id, entry_id, entry_version, last_contact)
    VALUES (v_entry.employee_id, v_entry.id, v_entry.updated_at, v_now)
    ON CONFLICT (employee_id) DO UPDATE SET entry_id = excluded.entry_id,
      entry_version = excluded.entry_version, last_contact = excluded.last_contact, question_id = NULL;
  END IF;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.desktop_clock_contact(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.desktop_clock_contact(uuid, uuid, text) TO service_role;
NOTIFY pgrst, 'reload schema';
