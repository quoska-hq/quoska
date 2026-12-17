import { beforeEach, describe, expect, test, vi } from "vitest";
import type Stripe from "stripe";

const stripeMocks = vi.hoisted(() => ({
  createSession: vi.fn(),
  retrievePrice: vi.fn(),
  retrievePromotionCode: vi.fn(),
}));

vi.mock("@/lib/stripe", () => ({
  getStripe: () => ({
    prices: { retrieve: stripeMocks.retrievePrice },
    checkout: { sessions: { create: stripeMocks.createSession } },
    promotionCodes: { retrieve: stripeMocks.retrievePromotionCode },
  }),
}));

import { createCheckout } from "@/services/subscriptionService";

function promotionCode(timesRedeemed: number, amountOff = 1000): Stripe.PromotionCode {
  return {
    active: true,
    max_redemptions: 100,
    times_redeemed: timesRedeemed,
    restrictions: { first_time_transaction: true },
    coupon: {
      valid: true,
      amount_off: amountOff,
      currency: "eur",
      duration: "forever",
      max_redemptions: 100,
      times_redeemed: timesRedeemed,
    },
  } as unknown as Stripe.PromotionCode;
}

describe("Founder checkout", () => {
  beforeEach(() => {
    stripeMocks.createSession.mockReset();
    stripeMocks.retrievePrice.mockReset().mockResolvedValue({
      active: true, currency: "eur", billing_scheme: "per_unit", unit_amount: 3900,
      recurring: { interval: "month", interval_count: 1, usage_type: "licensed" },
    });
    stripeMocks.retrievePromotionCode.mockReset();
    stripeMocks.createSession.mockResolvedValue({ url: "https://checkout.stripe.test/session" });
  });

  test.each([99, 100])("applies the Team Plus discount only below 100 redemptions (%i)", async (used) => {
    stripeMocks.retrievePromotionCode.mockResolvedValue(promotionCode(used));
    await createCheckout("tenant-1", "Testbetrieb", "admin@example.test",
      "price_plus_39", "team_plus", "https://quoska.test", "promo_plus");
    expect(stripeMocks.retrievePrice).toHaveBeenCalledWith("price_plus_39");
    expect(stripeMocks.retrievePromotionCode).toHaveBeenCalledWith("promo_plus");
    const [session] = stripeMocks.createSession.mock.calls[0];
    expect(session.line_items).toEqual([{ price: "price_plus_39", quantity: 1 }]);
    expect(session.discounts).toEqual(used < 100 ? [{ promotion_code: "promo_plus" }] : undefined);
    expect(session.metadata).toMatchObject({ tier: "team_plus", founderOffer: String(used < 100) });
    expect(session.subscription_data.metadata).toEqual(session.metadata);
  });

  test("uses the existing customer without a repeat first-purchase discount", async () => {
    await createCheckout("tenant-1", "Testbetrieb", "admin@example.test",
      "price_plus_39", "team_plus", "https://quoska.test", "promo_plus", "cus_returning");
    expect(stripeMocks.retrievePromotionCode).not.toHaveBeenCalled();
    const [session] = stripeMocks.createSession.mock.calls[0];
    expect(session.customer).toBe("cus_returning");
    expect(session.customer_email).toBeUndefined();
    expect(session.customer_update).toEqual({ name: "auto" });
    expect(session.discounts).toBeUndefined();
  });

  test.each([{ unit_amount: 1900 }, { currency: "usd" }, { active: false },
    { recurring: { interval: "year", interval_count: 1, usage_type: "licensed" } }])(
    "blocks a misconfigured Team Plus checkout (%o)", async (override) => {
      const price = await stripeMocks.retrievePrice();
      stripeMocks.retrievePrice.mockResolvedValue({ ...price, ...override });
      const result = await createCheckout("tenant-1", "Testbetrieb", "admin@example.test",
        "price_wrong", "team_plus", "https://quoska.test");
      expect(result.error).toContain("Monatspreis");
      expect(stripeMocks.createSession).not.toHaveBeenCalled();
    },
  );

  test("applies the valid promotion and writes webhook metadata at both levels", async () => {
    stripeMocks.retrievePromotionCode.mockResolvedValue(promotionCode(12));

    const result = await createCheckout(
      "tenant-1",
      "Testbetrieb",
      "admin@example.test",
      "price_team_19",
      "team",
      "https://quoska.test",
      "promo_founder",
    );

    expect(result.data?.url).toBe("https://checkout.stripe.test/session");
    expect(stripeMocks.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: "price_team_19", quantity: 1 }],
        discounts: [{ promotion_code: "promo_founder" }],
        metadata: expect.objectContaining({
          tenantId: "tenant-1",
          priceId: "price_team_19",
          tier: "team",
          founderOffer: "true",
        }),
        subscription_data: {
          metadata: expect.objectContaining({
            tenantId: "tenant-1",
            priceId: "price_team_19",
            tier: "team",
            founderOffer: "true",
          }),
        },
      }),
    );
  });

  test("falls back to the €19 price when the promotion is exhausted", async () => {
    stripeMocks.retrievePromotionCode.mockResolvedValue(promotionCode(100));

    await createCheckout(
      "tenant-1",
      "Testbetrieb",
      "admin@example.test",
      "price_team_19",
      "team",
      "https://quoska.test",
      "promo_founder",
    );

    expect(stripeMocks.createSession).toHaveBeenCalledWith(
      expect.not.objectContaining({ discounts: expect.anything() }),
    );
    expect(stripeMocks.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: "price_team_19", quantity: 1 }],
        metadata: expect.objectContaining({ founderOffer: "false" }),
      }),
    );
  });

  test("applies the €30 Pro Founder discount", async () => {
    stripeMocks.retrievePromotionCode.mockResolvedValue(promotionCode(4, 3000));

    await createCheckout(
      "tenant-1",
      "Testbetrieb",
      "admin@example.test",
      "price_pro_129",
      "pro",
      "https://quoska.test",
      "promo_pro_founder",
    );

    expect(stripeMocks.createSession).toHaveBeenCalledWith(
      expect.objectContaining({
        line_items: [{ price: "price_pro_129", quantity: 1 }],
        discounts: [{ promotion_code: "promo_pro_founder" }],
        metadata: expect.objectContaining({ tier: "pro", founderOffer: "true" }),
      }),
    );
  });
});
