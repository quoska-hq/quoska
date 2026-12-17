import { beforeEach, afterEach, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ record: vi.fn(), account: vi.fn(), checkout: vi.fn(), role: "admin", plan: "free", enabled: true }));
vi.mock("@/repos/productEventRepo", () => ({ recordProductAction: m.record }));
vi.mock("@/repos/productAccountActivityRepo", () => ({ recordAccountActivity: m.account }));
vi.mock("@/lib/stripe", () => ({ isBillingEnabled: () => m.enabled }));
vi.mock("@/services/subscriptionService", () => ({ createCheckout: m.checkout }));
vi.mock("@/services/timeEntryService", () => ({ getEmployeeFromAuth: async () => ({ data: { tenantId: "trusted", employeeId: "actor", role: m.role } }) }));
vi.mock("@/config/supabase/server", () => ({ createClient: async () => ({}), createAdminClient: () => ({
  from: () => ({ select: () => ({ eq: () => ({ single: async () => ({ data: { name: "Local company", plan: m.plan, email: "test@example.test" } }) }) }) }),
}) }));
import { POST } from "@/app/api/v1/stripe/checkout/route";
import { productTenantKey } from "@/config/server/product-analytics-key";
const request = () => new Request("http://localhost", { method: "POST", body: JSON.stringify({ tier: "team", tenantId: "forged" }) });
beforeEach(() => {
  vi.clearAllMocks(); m.role = "admin"; m.plan = "free"; m.enabled = true;
  vi.stubEnv("STRIPE_TEAM_PRICE_ID", "price_local");
  vi.stubEnv("ANALYTICS_HASH_SECRET", "s".repeat(32)); vi.stubEnv("ANALYTICS_ADMIN_EMAILS", "operator@example.test");
  m.checkout.mockResolvedValue({ data: { url: "https://checkout.example.test/session" }, error: null });
});
afterEach(() => vi.unstubAllEnvs());
it("uses the configured Team Plus price and rejects missing configuration", async () => {
  const plus = () => new Request("http://localhost", {
    method: "POST",
    body: JSON.stringify({ tier: "team_plus", priceId: "forged" }),
  });
  vi.stubEnv("STRIPE_TEAM_PLUS_PRICE_ID", "");
  expect((await POST(plus())).status).toBe(400);
  expect(m.checkout).not.toHaveBeenCalled();
  vi.stubEnv("STRIPE_TEAM_PLUS_PRICE_ID", "price_plus_39");
  expect((await POST(plus())).status).toBe(200);
  expect(m.checkout.mock.calls[0].slice(3, 5)).toEqual(["price_plus_39", "team_plus"]);
});
it("prevents a second subscription for an already paid team", async () => {
  m.plan = "team_plus";
  expect((await POST(request())).status).toBe(409);
  expect(m.checkout).not.toHaveBeenCalled();
});
it("rejects new Pro checkouts even when the legacy price is configured", async () => {
  vi.stubEnv("STRIPE_PRO_PRICE_ID", "price_legacy_pro");
  const response = await POST(new Request("http://localhost", {
    method: "POST",
    body: JSON.stringify({ tier: "pro" }),
  }));
  expect(response.status).toBe(400);
  expect(m.checkout).not.toHaveBeenCalled();
});
it("counts a server-created checkout for the trusted tenant without inferring payment", async () => {
  expect((await POST(request())).status).toBe(200);
  expect(m.checkout.mock.calls[0][0]).toBe("trusted");
  expect(m.record).toHaveBeenCalledWith(expect.objectContaining({ action: "checkout_start", outcome: "ok", tenantKey: productTenantKey("trusted") }));
  expect(m.record).toHaveBeenCalledTimes(1);
});
it("keeps payment-provider failures distinct from created sessions", async () => {
  m.checkout.mockRejectedValue(new Error("provider unavailable"));
  expect((await POST(request())).status).toBe(500);
  expect(m.record).toHaveBeenCalledWith(expect.objectContaining({ action: "checkout_start", outcome: "error" }));
});
it("does not create a checkout for an employee", async () => {
  m.role = "employee";
  expect((await POST(request())).status).toBe(403);
  expect(m.checkout).not.toHaveBeenCalled();
});
