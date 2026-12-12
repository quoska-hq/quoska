import { describe, expect, it } from "vitest";
import { onboardingOutcomes } from "@/services/onboardingOutcomes";

const now = "2026-12-01T10:00:00Z";
const row = { id: "a", started_at: "2026-11-17T10:00:00Z", self_tracking: true,
  clocked: true, connected: true, invited: true, returned: true };

describe("onboarding outcomes", () => {
  it("uses separate mature cohorts, skips internal tenants and returns only totals", () => {
    expect(onboardingOutcomes([
      row,
      { ...row, id: "b", self_tracking: false },
      { ...row, id: "c", started_at: "2026-11-30T10:00:01Z" },
      { ...row, id: "d", started_at: "2026-11-24T10:00:00Z", connected: false },
      { ...row, id: "e", started_at: "2026-11-30T10:00:00Z", clocked: false },
      { ...row, id: "excluded" },
      { ...row, id: "old", started_at: "2026-11-01T10:00:00Z" },
    ], new Set(["a", "b", "c", "d", "e", "old"]), now)).toEqual({
      setups: 5, clocked: { count: 2, eligible: 3 }, invited: { count: 1, eligible: 1 },
      connected: { count: 1, eligible: 2 }, returned: { count: 1, eligible: 1 },
    });
  });
});
