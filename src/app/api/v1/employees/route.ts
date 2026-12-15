import { setObservedTenant } from "@/config/server/product-observation-context";
import { observeProductAction } from "@/services/productObservationService";
/**
 * GET /api/v1/employees — List employees (active + deactivated)
 * POST /api/v1/employees — Invite a new employee
 *
 * Auth: admin or manager for GET, admin only for POST.
 */

import { resolveEmployeeRegion } from "@/services/workCalendar";
import { NextResponse } from "next/server";
import { createClient } from "@/config/supabase/server";
import { createAdminClient } from "@/config/supabase/server";
import { inviteEmployeeSchema, type EmployeeListResponse } from "@/types/employee";
import {
  listEmployees,
  inviteEmployee,
  getPlanLimitStatus,
} from "@/services/employeeService";
import { getEmployeeFromAuth } from "@/services/timeEntryService";
import type { ApiResponse } from "@/types/api";
import type { Employee } from "@/types/database";
import { getTodayDate } from "@/config/server/timestamps";

export async function GET() {
  try {
    const supabase = await createClient();
    const authResult = await getEmployeeFromAuth(supabase);

    if (!authResult.data) {
      return NextResponse.json<ApiResponse<EmployeeListResponse>>(
        { data: null, error: authResult.error },
        { status: 401 },
      );
    }

    const { tenantId, role } = authResult.data;
    setObservedTenant(tenantId);

    if (role !== "admin" && role !== "manager") {
      return NextResponse.json<ApiResponse<EmployeeListResponse>>(
        { data: null, error: "Keine Berechtigung" },
        { status: 403 },
      );
    }

    // Use admin client to bypass RLS — we already verified the caller's role above.
    // RLS on employees requires auth.jwt()->>'tenant_id', which may not be set
    // if JWT claims haven't propagated yet (e.g. fallback auth path).
    const adminClient = createAdminClient();

    const [result, planResult, tenantResult] = await Promise.all([
      listEmployees(adminClient, tenantId),
      getPlanLimitStatus(adminClient, tenantId),
      adminClient
        .from("tenants")
        .select("bundesland, default_work_schedule")
        .eq("id", tenantId)
        .single(),
    ]);

    if (!result.data) {
      return NextResponse.json<ApiResponse<EmployeeListResponse>>(
        { data: null, error: result.error },
        { status: 500 },
      );
    }

    return NextResponse.json<ApiResponse<EmployeeListResponse>>(
      {
        data: {
          active: result.data.active,
          deactivated: result.data.deactivated,
          invitationStatus: result.data.invitationStatus,
          planStatus: planResult.data ?? null,
          defaults: {
            bundesland: tenantResult.data?.bundesland ?? null,
            workSchedule: tenantResult.data?.default_work_schedule ?? null,
            employmentStartDate: getTodayDate(),
          },
        },
        error: null,
      },
    );
  } catch (error) {
    console.error("Employee list error:", error);
    return NextResponse.json<ApiResponse<EmployeeListResponse>>(
      { data: null, error: "Ein unerwarteter Fehler ist aufgetreten." },
      { status: 500 },
    );
  }
}

async function handlePost(request: Request) {
  try {
    const supabase = await createClient();
    const authResult = await getEmployeeFromAuth(supabase);

    if (!authResult.data) {
      return NextResponse.json<ApiResponse<Employee>>(
        { data: null, error: authResult.error },
        { status: 401 },
      );
    }

    const { tenantId, role } = authResult.data;
    setObservedTenant(tenantId, authResult.data.employeeId);

    if (role !== "admin") {
      return NextResponse.json<ApiResponse<Employee>>(
        { data: null, error: "Keine Berechtigung" },
        { status: 403 },
      );
    }

    const body: unknown = await request.json();
    const parsed = inviteEmployeeSchema.safeParse(body);

    if (!parsed.success) {
      const firstError = parsed.error.issues[0];
      return NextResponse.json<ApiResponse<Employee>>(
        { data: null, error: firstError?.message ?? "Ungültige Eingabe" },
        { status: 400 },
      );
    }

    const adminClient = createAdminClient();
    if (parsed.data.bundesland !== undefined) {
      const resolved = await resolveEmployeeRegion(adminClient, tenantId, parsed.data.bundesland);
      if (!resolved.valid) {
        return NextResponse.json({ data: null, error: "Die Region passt nicht zum Firmenkalender." }, { status: 400 });
      }
      parsed.data.bundesland = resolved.region;
    }
    const result = await inviteEmployee(supabase, adminClient, tenantId, {
      firstName: parsed.data.firstName,
      lastName: parsed.data.lastName,
      email: parsed.data.email,
      role: parsed.data.role,
      targetHoursWeek: parsed.data.targetHoursWeek,
      workSchedule: parsed.data.workSchedule,
      employmentStartDate: parsed.data.employmentStartDate,
      initialOvertimeMinutes: parsed.data.initialOvertimeMinutes,
      bundesland: parsed.data.bundesland,
    });

    if (!result.data) {
      const status =
        result.error?.includes("Maximal") ? 403 :
        result.error?.includes("existiert bereits") ? 409 : 500;
      return NextResponse.json(
        { data: null, error: result.error, ...(result.error?.includes("Maximal") ? { code: "plan_limit" } : {}) },
        { status },
      );
    }

    return NextResponse.json<ApiResponse<Employee>>(
      { data: result.data, error: null },
      { status: 201 },
    );
  } catch (error) {
    console.error("Employee invite error:", error);
    return NextResponse.json<ApiResponse<Employee>>(
      { data: null, error: "Ein unerwarteter Fehler ist aufgetreten." },
      { status: 500 },
    );
  }
}

export const POST = observeProductAction("invite", handlePost);
