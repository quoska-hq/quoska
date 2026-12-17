/**
 * Unit tests for subscriptionService — plan resolution + webhook processing.
 *
 * These test the pure logic with a minimal in-memory Supabase stub and real
 * Stripe.Event objects constructed via Stripe.Event-like literals. The Stripe
 * SDK client is null here (no secret key in test env), which exercises the
 * "billing disabled" path for the resolver; webhook processing is tested with
 * hand-built events that don't touch the SDK.
 */

import { describe, test, expect, vi } from "vitest";
import type Stripe from "stripe";
import type { Plan } from "@/types/tenant";

// ---- Minimal in-memory Supabase stub -------------------------------------

interface TenantRow {
  id: string;
  plan: Plan;
  stripe_customer_id: string | null;
}

function makeSupabase(tenants: TenantRow[]) {
  const events = new Map<string, boolean>(); // stripe_event_id -> processed

  const table = (name: string) => {
    const queryBuilder = {
      // tenants / employees reads
      select: (cols: string) => ({
        eq: (col: string, val: string) => ({
          single: async () => {
            if (name === "tenants") {
              const t = tenants.find((x) => x.id === val);
              if (!t) return { data: null };
              const out: Record<string, unknown> = {};
              for (const c of cols.split(",").map((s) => s.trim())) out[c] = (t as unknown as Record<string, unknown>)[c];
              return { data: out };
            }
            if (name === "employees") return { data: { email: "owner@test" } };
            return { data: null };
          },
          maybeSingle: async () => {
            if (name === "tenants") {
              // find by stripe_customer_id (col === "stripe_customer_id")
              const t = tenants.find((x) => x.stripe_customer_id === val);
              if (!t) return { data: null };
              return { data: { id: t.id, plan: t.plan } };
            }
            return { data: null };
          },
        }),
      }),
      // writes
      update: (patch: Record<string, unknown>) => ({
        eq: (col: string, val: string) => {
          if (name === "tenants" && col === "id") {
            const t = tenants.find((x) => x.id === val);
            if (t) Object.assign(t, patch);
          }
          if (name === "subscription_events" && col === "stripe_event_id") {
            events.set(val, true);
          }
          return { maybeSingle: async () => ({ data: { id: val } }) };
        },
      }),
      insert: (row: Record<string, unknown>) => {
        const id = row.stripe_event_id as string;
        if (events.has(id)) {
          // simulate unique violation
          return {
            select: () => ({
              maybeSingle: async () => ({
                data: null,
                error: { code: "23505", message: "duplicate" },
              }),
            }),
          };
        }
        events.set(id, false);
        return {
          select: () => ({ maybeSingle: async () => ({ data: { id }, error: null }) }),
        };
      },
    };
    return queryBuilder;
  };

  return {
    from: (name: string) => table(name),
    _tenants: tenants,
    _events: events,
  };
}

// ---- Helpers to build Stripe events --------------------------------------

function checkoutEvent(opts: {
  id: string;
  tenantId: string;
  customerId: string;
  paid: boolean;
  priceId?: string;
}): Stripe.Event {
  return {
    id: opts.id,
    type: "checkout.session.completed",
    data: {
      object: {
        object: "checkout.session",
        client_reference_id: opts.tenantId,
        metadata: { priceId: opts.priceId },
        customer: opts.customerId,
        payment_status: opts.paid ? "paid" : "unpaid",
      } as unknown as Record<string, unknown>,
    },
  } as unknown as Stripe.Event;
}

function subscriptionEvent(opts: {
  id: string;
  type: Stripe.Event.Type;
  customerId: string;
  status: string;
  tenantId?: string;
  priceId?: string;
}): Stripe.Event {
  return {
    id: opts.id,
    type: opts.type,
    data: {
      object: {
        object: "subscription",
        customer: opts.customerId,
        status: opts.status,
        items: { data: [{ price: { id: opts.priceId } }] },
        metadata: opts.tenantId ? { tenantId: opts.tenantId } : {},
      } as unknown as Record<string, unknown>,
    },
  } as unknown as Stripe.Event;
}

// ---- Tests ---------------------------------------------------------------

import {
  founderOfferStatusFromPromotionCode,
  getActivePlan,
  processWebhookEvent,
} from "@/services/subscriptionService";

function founderPromotionCode(overrides: {
  active?: boolean;
  amountOff?: number;
  promotionRedemptions?: number;
  couponRedemptions?: number;
  maxRedemptions?: number | null;
  firstTimeTransaction?: boolean;
} = {}): Stripe.PromotionCode {
  const maxRedemptions = overrides.maxRedemptions === undefined ? 100 : overrides.maxRedemptions;
  return {
    active: overrides.active ?? true,
    max_redemptions: maxRedemptions,
    times_redeemed: overrides.promotionRedemptions ?? 0,
    restrictions: {
      first_time_transaction: overrides.firstTimeTransaction ?? true,
    },
    coupon: {
      valid: true,
      amount_off: overrides.amountOff ?? 1000,
      currency: "eur",
      duration: "forever",
      max_redemptions: maxRedemptions,
      times_redeemed: overrides.couponRedemptions ?? 0,
    },
  } as unknown as Stripe.PromotionCode;
}

describe("Founder offer validation", () => {
  test("reports the effective number of remaining redemptions", () => {
    expect(
      founderOfferStatusFromPromotionCode(
        founderPromotionCode({ promotionRedemptions: 23, couponRedemptions: 20 }),
      ),
    ).toEqual({ configured: true, available: true, remaining: 77 });
  });

  test("marks the offer unavailable when all 100 redemptions are used", () => {
    expect(
      founderOfferStatusFromPromotionCode(
        founderPromotionCode({ promotionRedemptions: 100 }),
      ),
    ).toEqual({ configured: true, available: false, remaining: 0 });
  });

  test("fails closed when the discount or restrictions do not match", () => {
    expect(
      founderOfferStatusFromPromotionCode(founderPromotionCode({ amountOff: 900 })),
    ).toEqual({ configured: true, available: false, remaining: null });
    expect(
      founderOfferStatusFromPromotionCode(
        founderPromotionCode({ firstTimeTransaction: false }),
      ),
    ).toEqual({ configured: true, available: false, remaining: null });
  });

  test("validates the tier-specific Pro discount", () => {
    expect(
      founderOfferStatusFromPromotionCode(
        founderPromotionCode({ amountOff: 3000 }),
        "pro",
      ),
    ).toEqual({ configured: true, available: true, remaining: 100 });
    expect(
      founderOfferStatusFromPromotionCode(founderPromotionCode(), "pro"),
    ).toEqual({ configured: true, available: false, remaining: null });
  });
});

describe("getActivePlan", () => {
  test("returns the tenant's stored plan with billingEnabled flag", async () => {
    const supabase = makeSupabase([{ id: "t1", plan: "free", stripe_customer_id: null }]);
    const res = await getActivePlan(supabase as never, "t1");
    expect(res.data?.plan).toBe("free");
    expect(typeof res.data?.billingEnabled).toBe("boolean");
  });

  test("falls back to free when tenant missing", async () => {
    const supabase = makeSupabase([]);
    const res = await getActivePlan(supabase as never, "missing");
    expect(res.data?.plan).toBe("free");
  });
});

describe("processWebhookEvent — idempotency", () => {
  test("first delivery processes; second delivery is ignored as duplicate", async () => {
    const supabase = makeSupabase([{ id: "t1", plan: "free", stripe_customer_id: null }]);
    const ev = checkoutEvent({ id: "evt_1", tenantId: "t1", customerId: "cus_1", paid: true });

    const first = await processWebhookEvent(supabase as never, ev);
    expect(first.data?.status).toBe("processed");
    expect(supabase._tenants[0].plan).toBe("free");

    const second = await processWebhookEvent(supabase as never, ev);
    expect(second.data?.status).toBe("ignored_duplicate");
    // plan unchanged by the duplicate
    expect(supabase._tenants[0].plan).toBe("free");
  });
});

describe("processWebhookEvent — checkout.session.completed", () => {
  test("maps Team Plus on payment and renewal and removes it on cancellation", async () => {
    const supabase = makeSupabase([{ id: "t1", plan: "free", stripe_customer_id: null }]);
    const customerId = "cus_plus";
    const priceId = "price_plus_39";
    vi.stubEnv("STRIPE_TEAM_PLUS_PRICE_ID", priceId);
    try {
      await processWebhookEvent(supabase as never, checkoutEvent({
        id: "evt_plus", tenantId: "t1", customerId, paid: true, priceId,
      }));
      expect(supabase._tenants[0]).toMatchObject({ plan: "team_plus", stripe_customer_id: customerId });
      await processWebhookEvent(supabase as never, subscriptionEvent({
        id: "evt_renew", type: "customer.subscription.updated", customerId, status: "active", priceId,
      }));
      expect(supabase._tenants[0].plan).toBe("team_plus");
      await processWebhookEvent(supabase as never, subscriptionEvent({
        id: "evt_end", type: "customer.subscription.deleted", customerId, status: "canceled", priceId,
      }));
      expect(supabase._tenants[0].plan).toBe("free");
    } finally {
      vi.unstubAllEnvs();
    }
  });

  test("paid checkout with an unknown price links customer but fails closed", async () => {
    const supabase = makeSupabase([{ id: "t1", plan: "free", stripe_customer_id: null }]);
    const ev = checkoutEvent({ id: "evt_co1", tenantId: "t1", customerId: "cus_X", paid: true });
    const res = await processWebhookEvent(supabase as never, ev);
    expect(res.data?.status).toBe("processed");
    expect(supabase._tenants[0].plan).toBe("free");
    expect(supabase._tenants[0].stripe_customer_id).toBe("cus_X");
  });

  test("unpaid checkout leaves plan as free", async () => {
    const supabase = makeSupabase([{ id: "t1", plan: "free", stripe_customer_id: null }]);
    const ev = checkoutEvent({ id: "evt_co2", tenantId: "t1", customerId: "cus_Y", paid: false });
    const res = await processWebhookEvent(supabase as never, ev);
    expect(res.data?.status).toBe("processed");
    expect(supabase._tenants[0].plan).toBe("free");
    expect(supabase._tenants[0].stripe_customer_id).toBe("cus_Y");
  });
});

describe("processWebhookEvent — subscription sync", () => {
  test("active subscription with an unknown price fails closed", async () => {
    const supabase = makeSupabase([{ id: "t1", plan: "free", stripe_customer_id: "cus_A" }]);
    const ev = subscriptionEvent({
      id: "evt_sub1",
      type: "customer.subscription.updated",
      customerId: "cus_A",
      status: "active",
    });
    const res = await processWebhookEvent(supabase as never, ev);
    expect(res.data?.status).toBe("processed");
    expect(supabase._tenants[0].plan).toBe("free");
  });

  test("canceled subscription → free", async () => {
    const supabase = makeSupabase([{ id: "t1", plan: "pro", stripe_customer_id: "cus_A" }]);
    const ev = subscriptionEvent({
      id: "evt_sub2",
      type: "customer.subscription.deleted",
      customerId: "cus_A",
      status: "canceled",
    });
    const res = await processWebhookEvent(supabase as never, ev);
    expect(res.data?.status).toBe("processed");
    expect(supabase._tenants[0].plan).toBe("free");
  });

  test("unknown event type is ignored without error", async () => {
    const supabase = makeSupabase([{ id: "t1", plan: "free", stripe_customer_id: null }]);
    const ev = {
      id: "evt_unk",
      type: "invoice.paid",
      data: { object: { object: "invoice" } },
    } as unknown as Stripe.Event;
    const res = await processWebhookEvent(supabase as never, ev);
    expect(res.data?.status).toBe("ignored_unknown");
    expect(res.data).not.toHaveProperty("tenantId");
  });
});
