import { describe, expect, it } from "vitest";
import { notificationTarget } from "@/lib/notification-target";
import { listNotifications } from "@/services/notificationService";
import { createMockSupabase, createTableMock } from "../legal/helpers/supabase-mock";

const id = "9188d339-e6c9-4185-8be3-3fbad924f50d";
const other = "c57d42ed-1b4d-40ac-9a7f-d09d9d370d0c";

describe("notification targets", () => {
  it("only generates internal links for actionable types with a valid ID", () => {
    const link = (type: string, target_id: string | null = id) => notificationTarget({ type, target_id });
    expect(link("leave_request")?.href).toBe(`/app/vacation?tab=review&requestId=${id}`);
    expect(link("correction_request")?.href).toBe(`/app/reports?tab=corrections&requestId=${id}`);
    expect(link("forgot_clockout")?.href).toBe("/app/clock");
    expect(link("break_reminder")?.href).toBe("/app/clock");
    expect(link("leave_request", null)).toBeNull();
    expect(link("leave_request", "https://example.test/")).toBeNull();
    expect(link("leave_approved")).toBeNull();
    expect(link("manual_time_added")).toBeNull();
    expect(link("unknown")).toBeNull();
  });

  it("only returns targets for accessible, open records, independently of read status", async () => {
    const rows = [
      { type: "leave_request", target_id: id, read: true },
      { type: "leave_request", target_id: other },
      { type: "correction_request", target_id: other },
      { type: "forgot_clockout", target_id: id },
      { type: "break_reminder", target_id: other },
    ];
    const table = (data: unknown[]) => createTableMock({ selectResolver: async () => ({ data }) });
    const supabase = createMockSupabase({
      notifications: table(rows),
      leave_requests: table([{ id }]),
      correction_requests: table([]),
      time_entries: table([{ id: other }]),
    });
    const list = async (canReview: boolean) => (await listNotifications(
      supabase, "tenant", "employee", { canReview },
    )).data?.map(row => row.target_id);
    expect(await list(true)).toEqual([id, null, null, null, other]);
    expect(await list(false)).toEqual([null, null, null, null, other]);
  });
});
