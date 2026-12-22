import { describe, expect, it, vi } from "vitest";
import { notificationListSchema } from "@/types/notification";
import { POST } from "@/app/api/v1/tenants/setup/route";

vi.mock("@/config/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "test-user" } } }) },
  }),
  createAdminClient: vi.fn(),
}));

vi.mock("@/services/productObservationService", () => ({
  observeProductAction: (_action: string, handler: unknown) => handler,
}));

describe("request validation", () => {
  it("includes read notifications unless the unread filter is enabled", () => {
    expect(notificationListSchema.parse({})).toEqual({ limit: 50, unread_only: false });
    expect(notificationListSchema.parse({ unread_only: "false" }).unread_only).toBe(false);
    expect(notificationListSchema.parse({ unread_only: "true" }).unread_only).toBe(true);
    expect(notificationListSchema.safeParse({ unread_only: "invalid" }).success).toBe(false);
  });

  it("returns the German validation error for an empty company name", async () => {
    const response = await POST(new Request("http://localhost/api/v1/tenants/setup", {
      method: "POST",
      body: JSON.stringify({ companyName: "", bundesland: "BE", country: "DE" }),
    }));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ data: null, error: "Firmenname ist erforderlich" });
  });
});
