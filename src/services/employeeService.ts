/**
 * Employee Service — Business logic for employee management.
 *
 * Handles:
 * - Invite new employee (plan limit, email uniqueness, auth user)
 * - Update employee (editable fields, JWT claims on role change)
 * - Deactivate employee (soft delete, auth user ban)
 * - List employees (active + deactivated)
 * - Plan limit status
 *
 * This file is in the Services layer. It imports from Repos and Types.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import type { Employee } from "@/types/database";
import { LAST_ADMIN_ERROR, WORK_SCHEDULE_BEFORE_EMPLOYMENT_ERROR, type EmployeeListResponse, type UpdateEmployeeInput } from "@/types/employee";
import type { ApiResponse } from "@/types/api";
import { success, failure } from "@/types/api";
import { employeeLimitForPlan } from "@/config/plans";
import {
  getEmployeesByTenant,
  getDeactivatedEmployees,
  getEmployeeById,
  getEmployeeByEmail,
  countActiveEmployees,
  getTenantPlan,
} from "@/repos/employeeRepo";
import { getNowIso, getTodayDate } from "@/config/server/timestamps";
import { workScheduleFromWeeklyHours, type WorkSchedule } from "@/types/work-schedule";

/**
 * Invite a new employee.
 * Checks plan limit, email uniqueness, creates auth user + employee record.
 */
export async function inviteEmployee(
  supabase: SupabaseClient,
  adminClient: SupabaseClient,
  tenantId: string,
  input: {
    firstName: string;
    lastName: string;
    email: string;
    role: string;
    targetHoursWeek?: number;
    workSchedule?: WorkSchedule;
    employmentStartDate?: string;
    initialOvertimeMinutes?: number;
    bundesland?: string | null;
  },
): Promise<ApiResponse<Employee>> {
  // 1. Check plan limit (per-tier cap; null = unlimited)
  const plan = await getTenantPlan(adminClient, tenantId);
  const limit = employeeLimitForPlan(plan);
  if (limit !== null) {
    const count = await countActiveEmployees(adminClient, tenantId);
    if (count >= limit) {
      return failure(
        `Maximal ${limit} Mitarbeiter in deinem Tarif. Jetzt upgraden.`,
      );
    }
  }

  // 2. Check email uniqueness within tenant
  const existing = await getEmployeeByEmail(adminClient, tenantId, input.email);
  if (existing) {
    return failure("Diese E-Mail existiert bereits in deinem Team");
  }

  // 3. Generate invitation token
  const invitationToken = crypto.randomUUID();

  // 4. Create Supabase Auth user via invite
  const { data: authData, error: authError } =
    await adminClient.auth.admin.inviteUserByEmail(input.email, {
      data: {
        tenant_id: tenantId,
        role: input.role,
      },
      redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/set-password`,
    });

  if (authError) {
    console.error("Auth invite failed:", authError);
    if (authError.message.toLowerCase().includes("already registered")) {
      return failure(
        "Diese E-Mail gehört bereits zu einem Quoska-Konto",
      );
    }
    return failure("Fehler beim Einladen des Mitarbeiters");
  }

  if (!authData.user?.id) {
    return failure("Fehler beim Anlegen des Mitarbeiterkontos");
  }

  // 5. Insert employee record
  const userId = authData.user.id;
  const { data: employee, error: empError } = await adminClient
    .from("employees")
    .insert({
      tenant_id: tenantId,
      user_id: userId,
      first_name: input.firstName,
      last_name: input.lastName,
      email: input.email,
      role: input.role,
      work_schedule: input.workSchedule ?? workScheduleFromWeeklyHours(input.targetHoursWeek ?? 40),
      employment_start_date: input.employmentStartDate ?? getTodayDate(),
      initial_overtime_minutes: input.initialOvertimeMinutes ?? 0,
      bundesland: input.bundesland ?? null,
      invitation_token: invitationToken,
      invited_at: getNowIso(),
    })
    .select("*")
    .single();

  if (empError || !employee) {
    console.error("Employee insert failed:", empError);
    return failure("Fehler beim Anlegen des Mitarbeiters");
  }

  // A re-invite can reuse an Auth user that was banned during deactivation.
  // Only unban after the new active employee row exists so a stale account
  // cannot regain access without an active tenant membership.
  const { error: unbanError } = await adminClient.auth.admin.updateUserById(
    userId,
    { ban_duration: "none" },
  );

  if (unbanError) {
    console.error("Auth user reactivation failed:", unbanError);
    await adminClient
      .from("employees")
      .update({ deleted_at: getNowIso() })
      .eq("id", employee.id)
      .eq("tenant_id", tenantId);
    return failure("Fehler beim Reaktivieren des Mitarbeiterkontos");
  }

  // 6. Set JWT claims (trigger handles this too, but call explicitly)
  if (userId) {
    await adminClient.rpc("set_employee_claims", {
      user_uuid: userId,
    });
  }

  return success(employee);
}

/**
 * Update an employee's editable fields.
 * Re-sets JWT claims if role changes.
 */
export async function updateEmployee(
  supabase: SupabaseClient,
  adminClient: SupabaseClient,
  tenantId: string,
  employeeId: string,
  updates: UpdateEmployeeInput,
): Promise<ApiResponse<Employee>> {
  // 1. Verify employee exists in tenant
  const existing = await getEmployeeById(adminClient, tenantId, employeeId);
  if (!existing) {
    return failure("Mitarbeiter nicht gefunden");
  }

  // 2. Update employee record
  const { work_schedule, work_schedule_effective_from, target_hours_week, ...profile } = updates;
  const schedule = work_schedule ?? (target_hours_week !== undefined ? workScheduleFromWeeklyHours(target_hours_week) : null);
  const { data: updated, error: updateError } = schedule || updates.leave_entitlement
    ? await adminClient.rpc("update_employee_work_schedule", {
        p_tenant_id: tenantId,
        p_employee_id: employeeId,
        p_schedule: schedule,
        p_effective_from: work_schedule_effective_from ?? null,
        p_profile: profile,
      })
    : await adminClient
        .from("employees")
        .update(profile)
        .eq("id", employeeId)
        .eq("tenant_id", tenantId)
        .select("*")
        .single();

  if (updateError || !updated) {
    if (updateError?.code === "P0001" && updateError.message === "last_active_admin") {
      return failure(LAST_ADMIN_ERROR);
    }
    if (updateError?.code === "22023" && updateError.message === "work_schedule_before_employment") {
      return failure(WORK_SCHEDULE_BEFORE_EMPLOYMENT_ERROR);
    }
    console.error("Employee update failed:", updateError);
    return failure("Fehler beim Aktualisieren des Mitarbeiters");
  }

  // 3. If role changed, re-set JWT claims
  if (updates.role && updates.role !== existing.role && existing.user_id) {
    await adminClient.rpc("set_employee_claims", {
      user_uuid: existing.user_id,
    });
  }

  return success(updated);
}

/**
 * Deactivate (soft-delete) an employee.
 * Bans the auth user to prevent login.
 */
export async function deactivateEmployee(
  supabase: SupabaseClient,
  adminClient: SupabaseClient,
  tenantId: string,
  employeeId: string,
  selfEmployeeId: string,
): Promise<ApiResponse<{ id: string }>> {
  // 1. Prevent self-deactivation
  if (employeeId === selfEmployeeId) {
    return failure("Du kannst dich nicht selbst deaktivieren");
  }

  // 2. Verify employee exists and is active
  const existing = await getEmployeeById(adminClient, tenantId, employeeId);
  if (!existing) {
    return failure("Mitarbeiter nicht gefunden");
  }

  if (existing.deleted_at) {
    return failure("Mitarbeiter ist bereits deaktiviert");
  }

  // 3. Soft-delete: set deleted_at
  const { error: deleteError } = await adminClient
    .from("employees")
    .update({ deleted_at: getNowIso() })
    .eq("id", employeeId)
    .eq("tenant_id", tenantId);

  if (deleteError) {
    if (deleteError.code === "P0001" && deleteError.message === "last_active_admin") {
      return failure(LAST_ADMIN_ERROR);
    }
    console.error("Employee deactivation failed:", deleteError);
    return failure("Fehler beim Deaktivieren des Mitarbeiters");
  }

  // 4. Disable Supabase Auth user
  if (existing.user_id) {
    await adminClient.auth.admin.updateUserById(existing.user_id, {
      ban_duration: "876000h",
    });
  }

  return success({ id: employeeId });
}

/**
 * List all employees for a tenant (active + deactivated).
 */
export async function listEmployees(
  adminClient: SupabaseClient,
  tenantId: string,
): Promise<
  ApiResponse<Pick<EmployeeListResponse, "active" | "deactivated" | "invitationStatus" | "invitationSentAt">>
> {
  const [active, deactivated] = await Promise.all([
    getEmployeesByTenant(adminClient, tenantId),
    getDeactivatedEmployees(adminClient, tenantId),
  ]);

  const invitationSentAt: Record<string, string> = {};
  const invitationStatus: EmployeeListResponse["invitationStatus"] = {};
  // The local invitation token is retained after acceptance. Auth confirmation
  // is authoritative, including for invitations accepted before this change.
  // Bound concurrent requests to avoid a burst for larger teams.
  for (let offset = 0; offset < active.length; offset += 5) {
    await Promise.all(active.slice(offset, offset + 5).map(async (employee) => {
      if (!employee.invitation_token && !employee.invited_at) {
        invitationStatus[employee.id] = false;
        return;
      }
      try {
        const { data, error } = await adminClient.auth.admin.getUserById(employee.user_id);
        invitationStatus[employee.id] = error || !data.user
          ? null
          : Boolean(data.user.invited_at && !data.user.email_confirmed_at);
        if (invitationStatus[employee.id] && data.user?.confirmation_sent_at) {
          invitationSentAt[employee.id] = data.user.confirmation_sent_at;
        }
      } catch {
        // Keep the list usable without claiming an unverified invite is pending.
        invitationStatus[employee.id] = null;
      }
    }));
  }

  return success({ active, deactivated, invitationStatus, invitationSentAt });
}

/**
 * Get plan limit status for the tenant.
 */
export async function getPlanLimitStatus(
  supabase: SupabaseClient,
  tenantId: string,
): Promise<
  ApiResponse<{
    plan: string | null;
    activeCount: number;
    limit: number | null;
    canAddMore: boolean;
  }>
> {
  const [plan, activeCount] = await Promise.all([
    getTenantPlan(supabase, tenantId),
    countActiveEmployees(supabase, tenantId),
  ]);

  const limit = employeeLimitForPlan(plan);
  const canAddMore = limit === null ? true : activeCount < limit;

  return success({ plan, activeCount, limit, canAddMore });
}
