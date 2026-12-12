import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/config/supabase/server";
import { serverEnv } from "@/config/env";

async function currentProfile() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { supabase, employee: null, status: 401 };
  const { data: employee, error } = await supabase.from("employees")
    .select("id, tenant_id, role, employee_tracking_preferences(enabled, decided_at)")
    .eq("user_id", user.id).is("deleted_at", null).single();
  if (error || !employee) return { supabase, employee: null, status: 403 };
  return { supabase, employee, status: 200 };
}

export async function GET() {
  try {
    const { supabase, employee, status } = await currentProfile();
    if (!employee) return NextResponse.json({ data: null, error: "Nicht angemeldet." }, { status });
    const { data: active, error } = await supabase.from("time_entries").select("id")
      .eq("tenant_id", employee.tenant_id).eq("employee_id", employee.id)
      .in("status", ["running", "paused"]).is("deleted_at", null).limit(1);
    if (error) throw error;
    const preference = employee.employee_tracking_preferences as unknown as { enabled: boolean; decided_at: string } | null;
    return NextResponse.json({ data: {
      enabled: employee.role !== "admin" || preference?.enabled !== false,
      canChoose: employee.role === "admin", decidedAt: preference?.decided_at ?? null,
      hasActiveEntry: (active?.length ?? 0) > 0,
    }, error: null }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ data: null, error: "Auswahl konnte nicht geladen werden." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return new NextResponse(null, { status: 403 });
  const origin = request.headers.get("origin");
  if (origin && origin !== new URL(serverEnv.NEXT_PUBLIC_APP_URL).origin) return new NextResponse(null, { status: 403 });
  try {
    const input = z.object({ enabled: z.boolean() }).strict().parse(await request.json());
    const { supabase, employee, status } = await currentProfile();
    if (!employee) return NextResponse.json({ data: null, error: "Nicht angemeldet." }, { status });
    if (employee.role !== "admin") return NextResponse.json({ data: null, error: "Diese Auswahl ist nur für Admins möglich." }, { status: 403 });
    const { error } = await supabase.rpc("set_my_time_tracking", { p_enabled: input.enabled });
    if (error) {
      if (error.code === "23514") return NextResponse.json({ data: null, error: "Bitte beende oder korrigiere zuerst deine offene Stempelung unter Stempeln." }, { status: 409 });
      if (error.code === "42501") return NextResponse.json({ data: null, error: "Diese Auswahl ist nur für Admins möglich." }, { status: 403 });
      throw error;
    }
    return GET();
  } catch (error) {
    const invalid = error instanceof z.ZodError || error instanceof SyntaxError;
    return NextResponse.json({ data: null, error: invalid ? "Ungültige Auswahl." : "Auswahl konnte nicht gespeichert werden." }, { status: invalid ? 400 : 500 });
  }
}
