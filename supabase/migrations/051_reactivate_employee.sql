-- Restore the same membership, Auth access and claims in one transaction.
-- Only the admin API supplies the actor and the tier limit from config/plans.
CREATE OR REPLACE FUNCTION public.reactivate_employee(
  p_tenant uuid, p_actor uuid, p_employee uuid, p_plan text, p_limit integer
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  member public.employees;
  account auth.users;
  current_plan text;
BEGIN
  SELECT plan INTO current_plan FROM public.tenants WHERE id = p_tenant FOR UPDATE;
  IF NOT FOUND OR current_plan IS DISTINCT FROM p_plan THEN
    RETURN 'plan_changed';
  END IF;
  PERFORM 1 FROM public.employees WHERE id = p_actor AND tenant_id = p_tenant
    AND role = 'admin' AND deleted_at IS NULL FOR SHARE;
  IF NOT FOUND THEN RETURN 'forbidden'; END IF;

  SELECT * INTO member FROM public.employees
    WHERE id = p_employee AND tenant_id = p_tenant FOR UPDATE;
  IF NOT FOUND THEN RETURN 'not_found'; END IF;
  IF member.deleted_at IS NULL THEN RETURN 'active'; END IF;

  SELECT * INTO account FROM auth.users WHERE id = member.user_id FOR UPDATE;
  IF NOT FOUND OR account.deleted_at IS NOT NULL
    OR lower(account.email) IS DISTINCT FROM lower(member.email)
    OR account.raw_app_meta_data->>'tenant_id' IS DISTINCT FROM p_tenant::text
    OR account.raw_app_meta_data->>'employee_id' IS DISTINCT FROM p_employee::text THEN
    RETURN 'mismatch';
  END IF;
  -- Do not clear an independent Auth suspension. Quoska deactivates for 876000 hours.
  IF account.banned_until > now() AND
      abs(extract(epoch FROM (account.banned_until - member.deleted_at)) - 876000::bigint * 3600) > 300 THEN
    RETURN 'suspended';
  END IF;
  IF EXISTS (SELECT 1 FROM public.employees WHERE deleted_at IS NULL
      AND (user_id = member.user_id OR (tenant_id = p_tenant AND lower(email) = lower(member.email)))) THEN
    RETURN 'conflict';
  END IF;
  IF p_limit IS NOT NULL AND (SELECT count(*) FROM public.employees
      WHERE tenant_id = p_tenant AND deleted_at IS NULL) >= p_limit THEN
    RETURN 'limit';
  END IF;

  UPDATE public.employees SET deleted_at = NULL WHERE id = member.id;
  UPDATE auth.users SET banned_until = NULL WHERE id = member.user_id;
  PERFORM public.set_employee_claims(member.user_id);
  RETURN 'restored';
END;
$$;
REVOKE ALL ON FUNCTION public.reactivate_employee(uuid,uuid,uuid,text,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reactivate_employee(uuid,uuid,uuid,text,integer) TO service_role;
