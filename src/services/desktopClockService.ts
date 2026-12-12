import { productDay, productWeek } from "@/config/server/product-analytics-time";
import type { BrowserExtensionAuthContext } from "@/services/browserExtensionAuthService";
import {
  calculateTodayWorkedSeconds,
  getBrowserExtensionStatus,
  performBrowserExtensionClockAction,
} from "@/services/browserExtensionClockService";
import { failure, success, type ApiResponse } from "@/types/api";
import type { DesktopAction, DesktopStatus } from "@/types/desktop";

type Context = BrowserExtensionAuthContext;

async function contact(context: Context, action?: DesktopAction) {
  const decision = action && "questionId" in action ? action : null;
  const { data, error } = await context.supabase.rpc("desktop_clock_contact", {
    p_token_id: context.tokenId,
    p_question_id: decision?.questionId ?? null,
    p_decision: decision?.action ?? null,
  });
  return { question: data as DesktopStatus["question"], error };
}

export async function desktopClock(
  context: Context,
  input: DesktopAction,
): Promise<ApiResponse<DesktopStatus>> {
  const { supabase, tenantId, employeeId } = context;
  // Check before all mutations, including a button pressed immediately after wake.
  let { question, error } = await contact(context, input);
  if (error)
    return failure(
      error.code === "P0002"
        ? "Diese Rückfrage ist nicht mehr aktuell. Bitte prüfe deine Stempeluhr."
        : "Verbindung zur Stempeluhr fehlgeschlagen.",
    );

  let status;
  if (!question && input.action !== "sync" && !("questionId" in input)) {
    if (input.action === "switch") {
      const result = await supabase.rpc("transition_clock_project", {
        p_tenant_id: tenantId,
        p_employee_id: employeeId,
        p_entry_id: input.entryId,
        p_project_id: input.projectId,
      });
      if (result.error)
        return failure(
          ["P0001", "P0002", "42501"].includes(result.error.code)
            ? result.error.message
            : "Projektwechsel fehlgeschlagen.",
        );
    } else {
      status = await performBrowserExtensionClockAction(
        supabase,
        context,
        input,
        "entryId" in input ? input.entryId : undefined,
      );
      if (!status.data) return failure(status.error ?? "Stempelung fehlgeschlagen.");
    }
    // Establish the first contact immediately after start/resume/project switch.
    ({ question, error } = await contact(context));
    if (error) return failure("Status unklar. Bitte aktualisiere die Stempeluhr.");
  }

  status ??= await getBrowserExtensionStatus(supabase, context);
  if (!status.data) return failure(status.error ?? "Status nicht verfügbar.");
  const day = productDay(status.data.serverNow);
  const previous = await supabase
    .from("time_entries")
    .select("*")
    .eq("tenant_id", tenantId)
    .eq("employee_id", employeeId)
    .is("deleted_at", null)
    .eq("status", "completed")
    .gte("date", productWeek(day))
    .lt("date", day);
  if (previous.error) return failure("Wochenzeit konnte nicht geladen werden.");
  const active = status.data.activeEntry;
  return success({
    ...status.data,
    question: active?.status === "running" && active.id === question?.entryId ? question : null,
    weekWorkedSeconds:
      status.data.todayWorkedSeconds +
      calculateTodayWorkedSeconds(previous.data, status.data.serverNow, null),
  });
}
