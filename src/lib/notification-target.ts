import { z } from "zod";
import type { Notification } from "@/types/database";

export function requestIdFromParam(value?: string | null) {
  return z.string().uuid().safeParse(value).data;
}

/** Never use a URL from a notification. Only known actions can navigate. */
export function notificationTarget(notification: Pick<Notification, "type" | "target_id">) {
  const id = requestIdFromParam(notification.target_id);
  if (!id) return null;

  switch (notification.type) {
    case "leave_request":
      return { label: "Urlaubsantrag öffnen", href: `/app/vacation?tab=review&requestId=${id}` };
    case "correction_request":
      return { label: "Anfrage prüfen", href: `/app/reports?tab=corrections&requestId=${id}` };
    case "break_reminder":
    case "forgot_clockout":
      return { label: "Stempeluhr öffnen", href: "/app/clock" };
    default:
      return null;
  }
}
