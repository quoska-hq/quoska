-- Keep the existing per-operation restrictions (including the clock-in
-- checks). This additional condition must hold for both old and new rows.
ALTER POLICY time_entries_tenant_read ON public.time_entries TO authenticated;

CREATE POLICY time_entries_active_member ON public.time_entries
  AS RESTRICTIVE FOR ALL TO authenticated
  USING (
    tenant_id = (SELECT public.get_jwt_claim('tenant_id')::uuid)
    AND (
      employee_id = (SELECT public.get_jwt_claim('employee_id')::uuid)
      OR (SELECT public.get_jwt_claim('role')) IN ('admin', 'manager')
    )
    AND EXISTS (
      SELECT 1 FROM public.employees AS member
      WHERE member.id = (SELECT public.get_jwt_claim('employee_id')::uuid)
        AND member.user_id = (SELECT auth.uid())
        AND member.tenant_id = (SELECT public.get_jwt_claim('tenant_id')::uuid)
        AND member.deleted_at IS NULL
        AND (member.id = time_entries.employee_id OR member.role IN ('admin', 'manager'))
    )
  );

-- These subqueries run under the caller's time_entries SELECT policies.
-- FOR ALL without a separate WITH CHECK applies USING to new rows too,
-- including an existing break moved to another entry.
ALTER POLICY break_sessions_tenant ON public.break_sessions
  TO authenticated
  USING (
    tenant_id = (SELECT public.get_jwt_claim('tenant_id')::uuid)
    AND EXISTS (
      SELECT 1 FROM public.time_entries AS entry
      WHERE entry.id = break_sessions.time_entry_id
        AND entry.tenant_id = break_sessions.tenant_id
    )
  );

-- Personal exports include changes the caller made while managing a team.
-- This exception grants no access to the underlying bookings or breaks.
ALTER POLICY audit_select ON public.time_entry_audit
  TO authenticated
  USING (
    tenant_id = (SELECT public.get_jwt_claim('tenant_id')::uuid)
    AND (
      EXISTS (
        SELECT 1 FROM public.time_entries AS entry
        WHERE entry.id = time_entry_audit.time_entry_id
          AND entry.tenant_id = time_entry_audit.tenant_id
      )
      OR changed_by = (
        SELECT member.id FROM public.employees AS member
        WHERE member.id = (SELECT public.get_jwt_claim('employee_id')::uuid)
          AND member.user_id = (SELECT auth.uid())
          AND member.tenant_id = (SELECT public.get_jwt_claim('tenant_id')::uuid)
          AND member.deleted_at IS NULL
      )
    )
  );

ALTER POLICY audit_insert ON public.time_entry_audit
  TO authenticated
  WITH CHECK (
    tenant_id = (SELECT public.get_jwt_claim('tenant_id')::uuid)
    AND changed_by = (SELECT public.get_jwt_claim('employee_id')::uuid)
    AND EXISTS (
      SELECT 1 FROM public.time_entries AS entry
      WHERE entry.id = time_entry_audit.time_entry_id
        AND entry.tenant_id = time_entry_audit.tenant_id
    )
  );
