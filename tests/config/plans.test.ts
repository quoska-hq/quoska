import { afterEach, describe, expect, test, vi } from "vitest";
import {
  configuredPriceIds,
  FOUNDER_OFFERS,
  founderOfferForPlan,
  SELF_SERVICE_PLANS,
  planFromStripePriceId,
  PLANS,
} from "@/config/plans";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("plan pricing", () => {
  test("exposes the current list prices and Founder offer", () => {
    expect(PLANS.team_plus).toEqual({ label: "Team Plus", priceEur: 39, employeeLimit: 25 });
    expect(founderOfferForPlan("team_plus")).toMatchObject({
      priceEur: 29, standardPriceEur: 39, discountEur: 10, maxOrganizations: 100,
    });
    expect(PLANS.team.priceEur).toBe(19);
    expect(PLANS.business.priceEur).toBe(69);
    expect(PLANS.pro.priceEur).toBe(129);
    expect(FOUNDER_OFFERS.team).toMatchObject({
      priceEur: 9,
      standardPriceEur: 19,
      discountEur: 10,
      maxOrganizations: 100,
    });
    expect(FOUNDER_OFFERS.business).toMatchObject({
      priceEur: 59,
      standardPriceEur: 69,
      discountEur: 10,
      maxOrganizations: 100,
    });
    expect(FOUNDER_OFFERS.pro).toMatchObject({
      priceEur: 99,
      standardPriceEur: 129,
      discountEur: 30,
      maxOrganizations: 100,
    });
  });

  test.each([[10, "team"], [11, "team_plus"], [25, "team_plus"], [26, "business"]] as const)(
    "recommends the smallest plan for %i employees",
    (count, tier) => {
      expect(SELF_SERVICE_PLANS.find(key => PLANS[key].employeeLimit! >= count)).toBe(tier);
    },
  );

  test("keeps grandfathered prices mapped after the current prices change", () => {
    vi.stubEnv("STRIPE_TEAM_PRICE_ID", "price_team_19");
    vi.stubEnv("STRIPE_TEAM_PLUS_PRICE_ID", "price_plus_39");
    vi.stubEnv("STRIPE_TEAM_PLUS_LEGACY_PRICE_IDS", "price_plus_old");
    vi.stubEnv("STRIPE_BUSINESS_PRICE_ID", "price_business_69");
    vi.stubEnv("STRIPE_PRO_PRICE_ID", "price_pro_129");
    vi.stubEnv(
      "STRIPE_TEAM_LEGACY_PRICE_IDS",
      "price_team_founder_old, price_team_legacy_two",
    );
    vi.stubEnv("STRIPE_BUSINESS_LEGACY_PRICE_IDS", "price_business_founder_old");
    vi.stubEnv("STRIPE_PRO_LEGACY_PRICE_IDS", "price_pro_founder_old");

    expect(planFromStripePriceId("price_plus_39")).toBe("team_plus");
    expect(planFromStripePriceId("price_plus_old")).toBe("team_plus");
    expect(configuredPriceIds()).toContain("price_plus_39");
    expect(planFromStripePriceId("price_team_19")).toBe("team");
    expect(planFromStripePriceId("price_team_founder_old")).toBe("team");
    expect(planFromStripePriceId("price_team_legacy_two")).toBe("team");
    expect(planFromStripePriceId("price_business_founder_old")).toBe("business");
    expect(planFromStripePriceId("price_pro_founder_old")).toBe("pro");
    expect(configuredPriceIds()).toContain("price_team_founder_old");
    expect(configuredPriceIds()).toContain("price_business_founder_old");
    expect(configuredPriceIds()).toContain("price_pro_founder_old");
  });
});
