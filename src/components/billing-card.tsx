/**
 * BillingCard — subscription status + tier upgrade actions.
 *
 * Renders ONLY when the deployment can process payments (at least one
 * STRIPE_*_PRICE_ID set + secret key), and only for admins. On the open-source
 * / self-host build (no keys) this renders nothing — the whole billing surface
 * is hidden.
 */

"use client";

import { useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiResponse } from "@/types/api";
import type { BillingStatus } from "@/app/api/v1/billing/status/route";
import { ENTERPRISE_CONTACT_URL } from "@/config/enterprise";
import { founderOfferForPlan, PLANS, type SelfServicePaidPlan } from "@/config/plans";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Sparkles, Check, X, AlertCircle } from "lucide-react";
import { BillingInterest } from "@/components/billing-interest";

export function BillingCard() {
  const queryClient = useQueryClient();
  const searchParams = useSearchParams();
  const router = useRouter();
  // Show a banner when returning from Stripe checkout (success or cancelled).
  // The query param is cleared after surfacing so it doesn't persist on refresh.
  const [bannerDismissed, setBannerDismissed] = useState(false);
  const status = searchParams.get("status");
  const showSuccessBanner = status === "success" && !bannerDismissed;
  const showCancelledBanner = status === "cancelled" && !bannerDismissed;

  const dismissBanner = () => {
    setBannerDismissed(true);
    const params = new URLSearchParams(searchParams.toString());
    params.delete("status");
    const qs = params.toString();
    router.replace(qs ? `/app/settings?${qs}` : "/app/settings", { scroll: false });
  };

  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<string | null>(null);

  const { data, isLoading } = useQuery<BillingStatus>({
    queryKey: ["billingStatus"],
    queryFn: async () => {
      const res = await fetch("/api/v1/billing/status");
      const json: ApiResponse<BillingStatus> = await res.json();
      return json.data!;
    },
  });

  // Hidden entirely when billing isn't publicly enabled (open-source build).
  if (!isLoading && !data?.canUpgrade) return null;

  const currentPlan = data?.plan ?? "free";

  const startCheckout = async (tier: SelfServicePaidPlan) => {
    setActionError(null);
    setPendingAction(`checkout-${tier}`);
    try {
      const res = await fetch("/api/v1/stripe/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tier }),
      });
      const json: ApiResponse<{ url: string }> = await res.json();
      if (json.data?.url) {
        window.location.assign(json.data.url);
        return;
      }
      setActionError(json.error ?? "Checkout konnte nicht gestartet werden.");
    } catch {
      setActionError("Verbindung fehlgeschlagen. Bitte versuche es erneut.");
    } finally {
      setPendingAction(null);
    }
  };

  const openPortal = async () => {
    setActionError(null);
    setPendingAction("portal");
    try {
      const res = await fetch("/api/v1/stripe/portal", { method: "POST" });
      const json: ApiResponse<{ url: string }> = await res.json();
      if (json.data?.url) {
        window.location.assign(json.data.url);
        return;
      }
      setActionError(json.error ?? "Abonnement-Verwaltung konnte nicht geöffnet werden.");
    } catch {
      setActionError("Verbindung fehlgeschlagen. Bitte versuche es erneut.");
    } finally {
      setPendingAction(null);
    }
  };

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["billingStatus"] });

  return (
    <Card id="abrechnung" className="scroll-mt-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Sparkles className="size-4 text-[#6658d3]" />
          Abrechnung
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {data?.canUpgrade && <BillingInterest cancelled={showCancelledBanner} />}
        {showSuccessBanner && (
          <div className="flex items-start gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
            <Check className="size-4 mt-0.5 shrink-0" />
            <span className="flex-1">Zurück vom Checkout. Sobald die Zahlungsbestätigung vorliegt, wird dein Tarif aktualisiert. Bei Verzögerung „Status aktualisieren“ klicken.</span>
            <button onClick={dismissBanner} aria-label="Schließen" className="shrink-0 text-emerald-600 hover:text-emerald-800">
              <X className="size-4" />
            </button>
          </div>
        )}
        {showCancelledBanner && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <AlertCircle className="size-4 mt-0.5 shrink-0" />
            <span className="flex-1">Checkout abgebrochen — es wurde nichts abgerechnet.</span>
            <button onClick={dismissBanner} aria-label="Schließen" className="shrink-0 text-amber-600 hover:text-amber-800">
              <X className="size-4" />
            </button>
          </div>
        )}
        {isLoading || !data ? (
          <Skeleton className="h-10 w-full rounded-md" />
        ) : (
          <>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Aktueller Tarif</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="text-lg font-semibold">{PLANS[currentPlan].label}</span>
                  {currentPlan !== "free" && (
                    <Badge className="border-0 bg-[#e3dfd5] text-[#5548ba]">
                      <Check className="size-3 mr-1" />
                      Aktiv
                    </Badge>
                  )}
                </div>
              </div>
              <div className="text-right text-sm text-muted-foreground">
                {data.employeeLimit !== null
                  ? `bis ${data.employeeLimit} Mitarbeitende`
                  : "Unbegrenzt"}
              </div>
            </div>

            <div className="grid gap-3 pt-2 sm:grid-cols-3">
              {data.availableTiers.map((tier) => {
                const cfg = PLANS[tier];
                const offer = founderOfferForPlan(tier);
                const promo = currentPlan === "free" && offer ? data.founderOffers[offer.plan] : null;
                const isCurrent = currentPlan === tier;
                const isPlus = tier === "team_plus";
                return (
                  <div
                    key={tier}
                    className={`flex flex-col gap-1 border p-4 ${
                      isCurrent ? "border-[#6658d3] bg-[#efede7]"
                        : isPlus ? "border-[#c5bef5] bg-[#f3f1ff]" : "border-border bg-white"
                    }`}
                  >
                    <p className="text-sm font-semibold">
                      {cfg.label}
                      {isCurrent && <span className="ml-2 text-xs text-[#5145ad]">Aktuell</span>}
                    </p>
                    <p className="text-xs text-muted-foreground">bis {cfg.employeeLimit} Mitarbeitende</p>
                    <p className="mt-2 text-sm">
                      {currentPlan !== "free" && <span className="mr-1 text-xs text-muted-foreground">Regulär</span>}
                      <span className="text-xl font-semibold">{offer && promo?.available ? offer.priceEur : cfg.priceEur} €</span>
                      <span className="text-xs text-muted-foreground"> / Monat</span>
                    </p>
                    <div className="mb-3 text-xs text-[#5145ad]">
                      {promo?.available ? (
                        <>
                          Founder-Preis statt <span className="line-through">{cfg.priceEur} €</span>
                          {promo.remaining !== null && <span className="block">Noch {promo.remaining} verfügbar</span>}
                        </>
                      ) : isCurrent ? "Dein Preis steht in der Abo-Verwaltung" : "Für das ganze Team"}
                    </div>
                    {currentPlan === "free" && (
                      <Button
                        size="sm"
                        variant={isPlus ? "default" : "outline"}
                        disabled={pendingAction !== null}
                        onClick={() => startCheckout(tier)}
                        className="mt-auto w-full"
                      >
                        {pendingAction === `checkout-${tier}` ? "Weiterleitung…" : `${cfg.label} wählen`}
                      </Button>
                    )}
                  </div>
                );
              })}
              <div className="flex flex-col gap-3 border border-border bg-white p-4 sm:col-span-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-semibold">Enterprise</p>
                  <p className="mt-1 text-xs text-muted-foreground">Auf Anfrage · Unbegrenzt viele Mitarbeitende</p>
                  <p className="mt-1 text-xs text-muted-foreground">Individuelle Funktionen, Integrationen und Automatisierungen</p>
                </div>
                <a href={ENTERPRISE_CONTACT_URL} className="inline-flex min-h-9 shrink-0 items-center justify-center border border-border px-3 text-sm font-semibold hover:bg-slate-950 hover:text-white">Enterprise anfragen</a>
              </div>
            </div>

            {actionError && (
              <div className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
                <AlertCircle className="size-4 mt-0.5 shrink-0" />
                <span className="flex-1">{actionError}</span>
                <button onClick={() => setActionError(null)} aria-label="Schließen" className="shrink-0">
                  <X className="size-4" />
                </button>
              </div>
            )}

            {currentPlan !== "free" && (
              <Button variant="outline" onClick={openPortal} disabled={pendingAction === "portal"} className="w-full">
                {pendingAction === "portal" ? "Lädt…" : "Abonnement verwalten"}
              </Button>
            )}

            <Button variant="ghost" size="sm" onClick={refresh} className="w-full">
              Status aktualisieren
            </Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
