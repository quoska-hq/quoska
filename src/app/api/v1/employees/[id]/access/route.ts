import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient, createClient } from "@/config/supabase/server";
import { getEmployeeFromAuth } from "@/services/timeEntryService";
import { getEmployeeById } from "@/repos/employeeRepo";
import { INVITE_COOLDOWN, reactivateEmployee, resendEmployeeInvite } from "@/services/employeeAccessService";
import { failure } from "@/types/api";

const command = z.object({ action: z.enum(["resend", "reactivate"]) }).strict();

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await getEmployeeFromAuth(await createClient());
    if (!auth.data) return NextResponse.json(auth, { status: 401 });
    const { tenantId, employeeId, role } = auth.data;
    const forbidden = () => NextResponse.json(failure("Keine Berechtigung"), { status: 403 });
    if (role !== "admin") return forbidden();
    const { id } = await params;
    const input = command.safeParse(await request.json().catch(() => null));
    if (!input.success || !z.string().uuid().safeParse(id).success) {
      return NextResponse.json(failure("Ungültige Anfrage"), { status: 400 });
    }
    const admin = createAdminClient();
    const actor = await getEmployeeById(admin, tenantId, employeeId);
    if (!actor || actor.deleted_at || actor.role !== "admin") return forbidden();
    const result = input.data.action === "reactivate"
      ? await reactivateEmployee(admin, tenantId, employeeId, id)
      : await resendEmployeeInvite(admin, tenantId, id);
    return NextResponse.json(result, {
      status: result.data ? 200 : result.error === INVITE_COOLDOWN ? 429 : 409,
    });
  } catch {
    return NextResponse.json(failure("Aktion konnte nicht bestätigt werden. Bitte prüfe den aktuellen Status."), { status: 500 });
  }
}
