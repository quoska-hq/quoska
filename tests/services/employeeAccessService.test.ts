import { beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getEmployeeById, getTenantPlan } from "@/repos/employeeRepo";
import { INVITE_COOLDOWN, reactivateEmployee, resendEmployeeInvite } from "@/services/employeeAccessService";

vi.mock("@/repos/employeeRepo", () => ({
  getEmployeeById: vi.fn(),
  getTenantPlan: vi.fn(),
}));
vi.mock("@/config/server/timestamps", () => ({ getNowIso: () => "2026-10-10T10:00:00Z" }));

const member = {
  id: "m", tenant_id: "t", email: "person@example.test", user_id: "u", invited_at: "2026-10-01T10:00:00Z",
};
const account = {
  id: member.user_id, email: member.email, invited_at: member.invited_at,
  app_metadata: { tenant_id: "t", employee_id: "m" },
};
const update = vi.fn().mockReturnThis();
const maybeSingle = vi.fn();
const invite = vi.fn();
const getUser = vi.fn();
const rpc = vi.fn();
const admin = {
  from: () => ({
    update, eq: vi.fn().mockReturnThis(), is: vi.fn().mockReturnThis(),
    select: vi.fn().mockReturnThis(), maybeSingle,
  }),
  auth: { admin: { inviteUserByEmail: invite, getUserById: getUser } },
  rpc,
} as unknown as SupabaseClient;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getEmployeeById).mockResolvedValue(member as Awaited<ReturnType<typeof getEmployeeById>>);
  getUser.mockResolvedValue({ data: { user: account } });
  invite.mockResolvedValue({ data: { user: account } });
  maybeSingle.mockResolvedValue({ data: { id: member.id } });
});

describe("employee access", () => {
  const send = () => resendEmployeeInvite(admin, "t", member.id);

  it("only sends to the stored address for the matching membership", async () => {
    expect((await send()).data).toEqual({ id: member.id });
    expect(getEmployeeById).toHaveBeenCalledWith(admin, "t", member.id);
    expect(invite).toHaveBeenCalledExactlyOnceWith(member.email, expect.objectContaining({
      redirectTo: expect.stringMatching(/\/auth\/set-password$/),
    }));
  });

  it.each([
    { email: "other@example.test" }, { id: "other" },
    { app_metadata: { tenant_id: "other", employee_id: "m" } },
    { app_metadata: { tenant_id: "t", employee_id: "other" } },
    { email_confirmed_at: member.invited_at },
    { invited_at: null }, { banned_until: "2027-01-01T00:00:00Z" },
    { confirmation_sent_at: "2026-10-10T09:59:30Z" },
  ])("rejects mismatched, accepted, suspended or recent accounts (%j)", async change => {
    getUser.mockResolvedValueOnce({ data: { user: { ...account, ...change } } });
    expect((await send()).error).toBeTruthy();
    expect(invite).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
  });

  it("blocks simultaneous requests when another admin won the reservation", async () => {
    maybeSingle.mockResolvedValueOnce({ data: null });
    expect((await send()).error).toBe(INVITE_COOLDOWN);
    expect(invite).not.toHaveBeenCalled();
  });

  it("restores the previous timestamp when the provider rejects the mail", async () => {
    invite.mockResolvedValueOnce({ error: { status: 429 } });
    expect((await send()).error).toBe(INVITE_COOLDOWN);
    expect(update).toHaveBeenLastCalledWith({ invited_at: member.invited_at });
  });

  it("checks plan limits on the server and never sends mail on reactivation", async () => {
    vi.mocked(getTenantPlan).mockResolvedValueOnce("free");
    rpc.mockResolvedValue({ data: "limit" });
    expect((await reactivateEmployee(admin, "t", "a", "m")).error).toContain("Mitarbeiterlimit");
    expect(rpc).toHaveBeenCalledWith("reactivate_employee", {
      p_tenant: "t", p_actor: "a", p_employee: "m", p_plan: "free", p_limit: 3,
    });
    expect(invite).not.toHaveBeenCalled();
  });
});
