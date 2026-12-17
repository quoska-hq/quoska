import type { SupabaseClient } from "@supabase/supabase-js";
import { employeeLimitForPlan } from "@/config/plans";
import { getNowIso } from "@/config/server/timestamps";
import { getEmployeeById, getTenantPlan } from "@/repos/employeeRepo";
import { failure, success } from "@/types/api";

export const INVITE_COOLDOWN = "Bitte warte eine Minute, bevor du die Einladung erneut sendest.";

export async function resendEmployeeInvite(
  admin: SupabaseClient, tenantId: string, employeeId: string,
) {
  const member = await getEmployeeById(admin, tenantId, employeeId);
  if (!member || member.deleted_at) return failure("Kein aktiver Mitarbeiter gefunden.");

  const { data: { user }, error } = await admin.auth.admin.getUserById(member.user_id);
  if (error || !user || user.id !== member.user_id ||
      user.email?.toLowerCase() !== member.email.toLowerCase() ||
      user.app_metadata.tenant_id !== tenantId || user.app_metadata.employee_id !== member.id) {
    return failure("Die Kontozuordnung konnte nicht bestätigt werden.");
  }
  if (!user.invited_at || user.email_confirmed_at) {
    return failure("Für dieses Konto ist keine Einladung offen.");
  }

  const now = getNowIso();
  if (user.banned_until && Date.parse(user.banned_until) > Date.parse(now)) {
    return failure("Dieses Konto ist gesperrt.");
  }
  const last = Math.max(Date.parse(member.invited_at ?? "") || 0, Date.parse(user.confirmation_sent_at ?? "") || 0);
  if (Date.parse(now) - last < 60_000) return failure(INVITE_COOLDOWN);

  // Compare-and-swap prevents concurrent double clicks across browser sessions.
  const row = () => admin.from("employees");
  const reservation = row().update({ invited_at: now }).eq("tenant_id", tenantId)
    .eq("id", member.id).eq("user_id", user.id).eq("email", member.email).is("deleted_at", null);
  const claimed = await (member.invited_at
    ? reservation.eq("invited_at", member.invited_at)
    : reservation.is("invited_at", null)).select("id").maybeSingle();
  if (claimed.error) return failure("Einladung konnte nicht vorbereitet werden.");
  if (!claimed.data) return failure(INVITE_COOLDOWN);

  const sent = await admin.auth.admin.inviteUserByEmail(member.email, {
    redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/set-password`,
  });
  if (sent.error || sent.data.user?.id !== member.user_id) {
    await row().update({ invited_at: member.invited_at }).eq("tenant_id", tenantId)
      .eq("id", member.id).eq("invited_at", now);
    return failure(sent.error?.status === 429 ? INVITE_COOLDOWN :
      "Einladung konnte nicht gesendet werden. Bitte prüfe den Status und versuche es später erneut.");
  }
  return success({ id: member.id });
}

const restoreErrors: Record<string, string> = {
  plan_changed: "Der Tarif hat sich geändert. Bitte lade die Seite erneut.",
  forbidden: "Keine Berechtigung",
  not_found: "Mitarbeiter nicht gefunden.",
  active: "Dieses Profil ist bereits aktiv.",
  suspended: "Dieses Konto ist gesperrt. Bitte kontaktiere den Support.",
  mismatch: "Die Kontozuordnung konnte nicht bestätigt werden.",
  conflict: "Für dieses Konto gibt es bereits ein aktives Profil.",
  limit: "Das Mitarbeiterlimit deines Tarifs ist erreicht.",
};

export async function reactivateEmployee(
  admin: SupabaseClient, tenantId: string, actorId: string, employeeId: string,
) {
  const plan = await getTenantPlan(admin, tenantId);
  if (!plan) return failure("Der Tarif konnte nicht geprüft werden.");
  const { data, error } = await admin.rpc("reactivate_employee", {
    p_tenant: tenantId, p_actor: actorId, p_employee: employeeId,
    p_plan: plan, p_limit: employeeLimitForPlan(plan),
  });
  if (error || data !== "restored") {
    return failure(restoreErrors[data] ?? "Das Konto konnte nicht reaktiviert werden.");
  }
  return success({ id: employeeId });
}
