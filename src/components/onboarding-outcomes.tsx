import type { ProductOverview } from "@/types/product-analytics";

export function OnboardingOutcomes({ data }: { data: NonNullable<ProductOverview["onboarding"]> }) {
  const metrics = [
    ["Erstmals eingestempelt", "Binnen 24 Stunden", data.clocked],
    ["Desktop-App verbunden", "In der ersten Woche", data.connected],
    ["Erneut Zeit erfasst", "In Woche 1 und 2", data.returned],
    ["Erste Person eingeladen", "Nur Teamverwaltung · binnen 24 Stunden", data.invited],
  ] as const;
  return (
    <section className="min-w-0 border border-slate-900/15 bg-white p-4 sm:p-6" data-testid="onboarding-outcomes">
      <h2 className="text-lg font-semibold">Nach der Einrichtung</h2>
      <p className="mt-1 text-sm text-slate-600">
        {data.setups} abgeschlossene Einrichtungen in den letzten 30 Tagen seit Messbeginn
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {metrics.map(([label, hint, { count, eligible }]) => (
          <div className="border border-slate-200 p-4" key={label}>
            <h3 className="text-sm font-semibold">{label}</h3>
            <p className="mt-1 text-xs text-slate-600">{hint}</p>
            <p className="mt-4 font-mono text-2xl font-semibold">
              {eligible ? (count / eligible).toLocaleString("de-DE", { style: "percent", maximumFractionDigits: 1 }) : "–"}
            </p>
            <p className="mt-1 text-xs text-slate-600">{eligible ? count + " von " + eligible : "Noch keine vollständigen Zeiträume"}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-xs leading-relaxed text-slate-600">
        Pro Firma zählt das Gründungskonto einmal, sobald der jeweilige Zeitraum abgelaufen ist.
        Bei eigener Zeiterfassung zählen der erste Stempelstart, eine erfolgreiche Desktop-Verbindung
        und mindestens ein abgeschlossener Eintrag in jeder der ersten beiden Wochen. Importe bleiben außen vor.
        Für reine Teamverwaltung zählt die erste Einladung im Unternehmen.
      </p>
    </section>
  );
}
