import { countDesktopEvent } from "@/services/desktopAnalyticsService";
import { NextResponse } from "next/server";
import { authenticateBrowserExtension } from "@/services/browserExtensionAuthService";
import { desktopClock } from "@/services/desktopClockService";
import { desktopAction } from "@/types/desktop";
import { failure } from "@/types/api";

const headers = { "Cache-Control": "no-store" };

export async function POST(request: Request) {
  const auth = await authenticateBrowserExtension(request, "clock:write", true);
  if (!auth.data) {
    return NextResponse.json(failure(auth.error ?? "Nicht authentifiziert"), {
      headers,
      status: auth.error === "Nicht authentifiziert" ? 401 : 503,
    });
  }
  const input = desktopAction.safeParse(await request.json().catch(() => null));
  if (!input.success) return NextResponse.json(failure("Ungültige Aktion."), { headers, status: 400 });
  const result = await desktopClock(auth.data, input.data);
  if (input.data.action === "clock-in" && result.data?.activeEntry?.status === "running" && !result.data.question) {
    countDesktopEvent(request.headers, {source:"app", platform:"all", event:"clock_in"});
  }
  return NextResponse.json(result, { headers, status: result.data ? 200 : 409 });
}
