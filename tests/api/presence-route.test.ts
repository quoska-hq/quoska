import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/v1/presence/route";

const mocks = vi.hoisted(() => ({
  createAdminClient: vi.fn(),
  getEmployeeFromAuth: vi.fn(),
  getTeamStatus: vi.fn(),
  getEmployeeById: vi.fn(),
}));

const sessionClient = { kind: "session" };
const adminClient = { kind: "admin" };
vi.mock("@/config/supabase/server", () => ({
  createClient: async () => sessionClient,
  createAdminClient: mocks.createAdminClient,
}));
vi.mock("@/config/server/timestamps", () => ({ getTodayDate: () => "2026-08-12" }));
vi.mock("@/services/timeEntryService", () => ({ getEmployeeFromAuth: mocks.getEmployeeFromAuth }));
vi.mock("@/repos/employeeRepo", () => ({ getEmployeeById: mocks.getEmployeeById }));
vi.mock("@/repos/dashboardRepo", () => ({ getTeamStatus: mocks.getTeamStatus }));

describe("GET /api/v1/presence", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.createAdminClient.mockReturnValue(adminClient);
  });

  it("denies anonymous requests before touching the admin client", async () => {
    mocks.getEmployeeFromAuth.mockResolvedValue({ data: null, error: "Nicht authentifiziert" });
    expect((await GET()).status).toBe(401);
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.getTeamStatus).not.toHaveBeenCalled();
  });

  it.each([
    null,
    { id: "anna", tenant_id: "tenant", deleted_at: "2026-08-01T12:00:00Z" },
    { id: "anna", tenant_id: "other", deleted_at: null },
    { id: "other", tenant_id: "tenant", deleted_at: null },
  ])("rejects a missing, inactive or mismatched membership (%j)", async (member) => {
    mocks.getEmployeeFromAuth.mockResolvedValue({
      data: { tenantId: "tenant", employeeId: "anna", role: "employee" }, error: null,
    });
    mocks.getEmployeeById.mockResolvedValue(member);
    expect((await GET()).status).toBe(403);
    expect(mocks.getEmployeeById).toHaveBeenCalledWith(sessionClient, "tenant", "anna");
    expect(mocks.createAdminClient).not.toHaveBeenCalled();
    expect(mocks.getTeamStatus).not.toHaveBeenCalled();
  });

  it("shows employees the team of their own tenant without private entry fields", async () => {
    mocks.getEmployeeFromAuth.mockResolvedValue({
      data: { tenantId: "tenant", employeeId: "anna", role: "employee" }, error: null,
    });
    mocks.getEmployeeById.mockResolvedValue({ id: "anna", tenant_id: "tenant", deleted_at: null });
    mocks.getTeamStatus.mockResolvedValue([{
      employee: { id: "ben", first_name: "Ben", last_name: "Test", role: "employee", email: "ben@example.test" },
      activeEntry: { status: "paused", clock_in: "2026-08-12T06:00:00Z", notes: "private", project_id: "project" },
      todayNetMinutes: 30,
    }]);

    const response = await GET();
    expect(response.status).toBe(200);
    expect(mocks.getTeamStatus).toHaveBeenCalledWith(adminClient, "tenant", "2026-08-12");
    expect(await response.json()).toEqual({
      data: { meId: "anna", members: [{
        employeeId: "ben", firstName: "Ben", lastName: "Test", role: "employee",
        status: "paused", since: "2026-08-12T06:00:00Z", todayNetMinutes: 30,
      }] },
      error: null,
    });
  });
});
