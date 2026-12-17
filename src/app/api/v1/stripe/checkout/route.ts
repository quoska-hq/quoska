/**
 * POST /api/v1/stripe/checkout
 *
 * Create a Stripe Checkout Session for upgrading the caller's tenant to a paid
 * tier. Body: { tier: "team" | "team_plus" | "business" }.
 * Auth: tenant admin only (the upgrade applies to their tenant).
 * Returns the hosted Checkout URL to redirect to.
 *
 * Inert when billing is disabled (no STRIPE_SECRET_KEY / price IDs).
 */

import { setObservedTenant } from "@/config/server/product-observation-context";
import { observeProductAction } from "@/services/productObservationService";
import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/config/supabase/server";
import { serverEnv } from "@/config/env";
import { isBillingEnabled } from "@/lib/stripe";
import { createCheckout } from "@/services/subscriptionService";
import { getEmployeeFromAuth } from "@/services/timeEntryService";
import { PLANS, priceIdForTier, SELF_SERVICE_PAID_PLANS } from "@/config/plans";
import type { ApiResponse } from "@/types/api";

async function handlePost(request: Request) {
  if (!isBillingEnabled()) {
    return NextResponse.json<ApiResponse<{ url: string }>>(
      { data: null, error: "Billing ist nicht aktiviert." },
      { status: 503 },
    );
  }

  try {
    // Parse + validate the requested tier.
    const body = (await request.json().catch(() => ({}))) as { tier?: string };
    const tier = SELF_SERVICE_PAID_PLANS.find((plan) => plan === body?.tier);
    if (!tier) {
      return NextResponse.json<ApiResponse<{ url: string }>>(
        { data: null, error: "Ungültiger Tarif." },
        { status: 400 },
      );
    }
    const priceId = priceIdForTier(tier);
    if (!priceId) {
      return NextResponse.json<ApiResponse<{ url: string }>>(
        { data: null, error: `Tarif „${PLANS[tier].label}“ ist nicht konfiguriert.` },
        { status: 400 },
      );
    }

    const supabase = await createClient();
    const authResult = await getEmployeeFromAuth(supabase);
    if (!authResult.data) {
      return NextResponse.json<ApiResponse<{ url: string }>>(
        { data: null, error: authResult.error },
        { status: 401 },
      );
    }

    setObservedTenant(authResult.data.tenantId, authResult.data.employeeId);
    if (authResult.data.role !== "admin") {
      return NextResponse.json<ApiResponse<{ url: string }>>(
        { data: null, error: "Nur Administratoren können Tarife buchen." },
        { status: 403 },
      );
    }

    const { tenantId } = authResult.data;

    const admin = createAdminClient();
    const { data: tenant } = await admin
      .from("tenants")
      .select("name, plan, stripe_customer_id")
      .eq("id", tenantId)
      .single();

    // A second Checkout would create a separate recurring subscription.
    if (!tenant || tenant.plan !== "free") {
      return NextResponse.json<ApiResponse<{ url: string }>>(
        { data: null, error: "Bitte prüfe deinen aktuellen Tarif in der Abo-Verwaltung." },
        { status: 409 },
      );
    }

    const { data: employee } = await admin
      .from("employees")
      .select("email")
      .eq("id", authResult.data.employeeId)
      .single();

    const result = await createCheckout(
      tenantId,
      tenant.name,
      employee?.email ?? "",
      priceId,
      tier,
      serverEnv.NEXT_PUBLIC_APP_URL,
      undefined,
      tenant.stripe_customer_id ?? undefined,
    );

    if (!result.data) {
      return NextResponse.json<ApiResponse<{ url: string }>>(
        { data: null, error: result.error },
        { status: 400 },
      );
    }

    return NextResponse.json<ApiResponse<{ url: string }>>(
      { data: result.data, error: null },
      { status: 200 },
    );
  } catch (error) {
    console.error("Checkout creation error:", error);
    return NextResponse.json<ApiResponse<{ url: string }>>(
      { data: null, error: "Ein unerwarteter Fehler ist aufgetreten." },
      { status: 500 },
    );
  }
}

export const POST = observeProductAction("checkout_start", handlePost);
