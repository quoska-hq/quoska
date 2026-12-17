/**
 * Plan configuration — the single source of truth for subscription tiers.
 *
 * Every part of the app (employee limits, billing UI, webhook price→tier
 * mapping, README claims) reads from here, so pricing changes touch one file.
 *
 * Tiers (Option C: tiered flatrate):
 *   free     €0   · bis 3   Mitarbeiter
 *   team     €19  · bis 10  Mitarbeiter (€9 Founder for first 100)
 *   team_plus €39 · bis 25 Mitarbeiter (€29 Founder for first 100)
 *   business €69  · bis 50  Mitarbeiter (€59 Founder for first 100)
 *   pro      €129 · unbegrenzt (€99 Founder for first 100)
 *
 * OPEN-SOURCE PATTERN: price IDs are env-driven so the public codebase ships
 * without hardcoded Stripe products. The hoster creates the prices in their own
 * Stripe dashboard and sets STRIPE_<TIER>_PRICE_ID. With none set, billing is
 * disabled and every tenant resolves to `free` (see lib/stripe.ts).
 */

import type { Plan } from "@/types/tenant";
import { serverEnv } from "@/config/env";

export interface PlanConfig {
  /** Display label (German). */
  label: string;
  /** Monthly price in whole euros, for display. null = free. */
  priceEur: number | null;
  /** Max active employees. null = unlimited. */
  employeeLimit: number | null;
}

export type PaidPlan = Exclude<Plan, "free">;

export interface FounderOfferConfig {
  label: "Founder";
  plan: PaidPlan;
  priceEur: number;
  standardPriceEur: number;
  discountEur: number;
  maxOrganizations: number;
}

/** Ordered low → high, used for upgrade flows. */
export const SELF_SERVICE_PAID_PLANS = ["team", "team_plus", "business"] as const;
export const SELF_SERVICE_PLANS = ["free", ...SELF_SERVICE_PAID_PLANS] as const;
const PAID_PLANS = [...SELF_SERVICE_PAID_PLANS, "pro"] as const;

export type SelfServicePaidPlan = (typeof SELF_SERVICE_PAID_PLANS)[number];

/** Includes legacy Pro subscriptions; not the public pricing list. */
export const PLAN_ORDER: Plan[] = ["free", ...PAID_PLANS];

export const PLANS: Record<Plan, PlanConfig> = {
  free: { label: "Free", priceEur: 0, employeeLimit: 3 },
  team: { label: "Team", priceEur: 19, employeeLimit: 10 },
  team_plus: { label: "Team Plus", priceEur: 39, employeeLimit: 25 },
  business: { label: "Business", priceEur: 69, employeeLimit: 50 },
  pro: { label: "Pro", priceEur: 129, employeeLimit: null },
};

/** Limited launch prices, each enforced by its capped Stripe promotion code. */
export const FOUNDER_OFFERS: Record<PaidPlan, FounderOfferConfig> = {
  team: {
    label: "Founder",
    plan: "team",
    priceEur: 9,
    standardPriceEur: 19,
    discountEur: 10,
    maxOrganizations: 100,
  },
  team_plus: {
    label: "Founder",
    plan: "team_plus",
    priceEur: 29,
    standardPriceEur: 39,
    discountEur: 10,
    maxOrganizations: 100,
  },
  business: {
    label: "Founder",
    plan: "business",
    priceEur: 59,
    standardPriceEur: 69,
    discountEur: 10,
    maxOrganizations: 100,
  },
  pro: {
    label: "Founder",
    plan: "pro",
    priceEur: 99,
    standardPriceEur: 129,
    discountEur: 30,
    maxOrganizations: 100,
  },
};

export function founderOfferForPlan(plan: Plan): FounderOfferConfig | null {
  return plan === "free" ? null : FOUNDER_OFFERS[plan];
}

export const PUBLIC_FOUNDER_OFFERS = SELF_SERVICE_PAID_PLANS.map((plan) => FOUNDER_OFFERS[plan]);

/** Backwards-compatible alias for code that only needs the Team offer. */
export const TEAM_FOUNDER_OFFER = FOUNDER_OFFERS.team;

/** Employee cap for a plan (null = unlimited). */
export function employeeLimitForPlan(plan: Plan | null): number | null {
  if (!plan) return PLANS.free.employeeLimit;
  return PLANS[plan].employeeLimit;
}

/**
 * Map a Stripe Price ID to a plan tier, using the env-configured price IDs.
 * Returns null if the price doesn't match any configured tier (e.g. billing
 * disabled, or an unknown/legacy price).
 */
export function planFromStripePriceId(priceId: string): Plan | null {
  if (!priceId) return null;
  for (const tier of PAID_PLANS) {
    if (priceId === priceIdForTier(tier) || legacyPriceIdsForPlan(tier).includes(priceId)) {
      return tier;
    }
  }
  return null;
}

export function priceIdForTier(tier: PaidPlan): string | undefined {
  return {
    team: serverEnv.STRIPE_TEAM_PRICE_ID,
    team_plus: serverEnv.STRIPE_TEAM_PLUS_PRICE_ID,
    business: serverEnv.STRIPE_BUSINESS_PRICE_ID,
    pro: serverEnv.STRIPE_PRO_PRICE_ID,
  }[tier];
}

export function configuredPriceIds(): string[] {
  return [...PAID_PLANS.map(priceIdForTier), ...PAID_PLANS.flatMap(legacyPriceIdsForPlan)]
    .filter((p): p is string => !!p);
}

function legacyPriceIdsForPlan(plan: PaidPlan): string[] {
  const configuredIds = {
    team: serverEnv.STRIPE_TEAM_LEGACY_PRICE_IDS,
    team_plus: serverEnv.STRIPE_TEAM_PLUS_LEGACY_PRICE_IDS,
    business: serverEnv.STRIPE_BUSINESS_LEGACY_PRICE_IDS,
    pro: serverEnv.STRIPE_PRO_LEGACY_PRICE_IDS,
  }[plan];

  return (configuredIds ?? "")
    .split(",")
    .map((priceId) => priceId.trim())
    .filter(Boolean);
}
