"use client";
import Link from "next/link";


import { useOwnTimeTracking } from "@/hooks/use-own-time-tracking";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";


function ChoiceButtons({ onSaved, stacked = false }: { onSaved?: () => void; stacked?: boolean }) {
  const preference = useOwnTimeTracking();
  return <div className="min-w-0 space-y-3">
    <div className={stacked ? "grid gap-2" : "grid gap-2 sm:grid-cols-2"}>
      <Button type="button" variant={preference.data?.enabled ? "default" : "outline"}
        className="h-auto min-h-11 min-w-0 whitespace-normal px-4 py-3 leading-snug [overflow-wrap:anywhere]"
        aria-pressed={preference.data?.enabled} disabled={preference.saving}
        onClick={() => preference.save(true, { onSuccess: onSaved })}>Ich erfasse meine Zeiten</Button>
      <Button type="button" variant={preference.data?.enabled === false ? "default" : "outline"}
        className="h-auto min-h-11 min-w-0 whitespace-normal px-4 py-3 leading-snug [overflow-wrap:anywhere]"
        aria-pressed={preference.data?.enabled === false} disabled={preference.saving || preference.data?.hasActiveEntry}
        onClick={() => preference.save(false, { onSuccess: onSaved })}>Ich verwalte nur das Team</Button>
    </div>
    {preference.data?.hasActiveEntry && <p className="text-sm text-muted-foreground">Beende oder korrigiere zuerst deine offene Stempelung. <Link href="/app/clock" className="underline" onClick={onSaved}>Zur Stempelung</Link></p>}
    {preference.saveError && <p role="alert" className="text-sm text-destructive">{preference.saveError.message}</p>}
    {preference.saving && <p role="status" className="text-sm text-muted-foreground">Wird gespeichert…</p>}
  </div>;
}

export function OwnTimeTrackingCard() {
  const preference = useOwnTimeTracking();
  if (preference.isPending) return null;
  if (preference.data && !preference.data.canChoose) return null;
  return <Card id="eigene-zeiterfassung" data-testid="own-time-tracking">
    <CardHeader><CardTitle>Deine eigene Zeiterfassung</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">Erfasst du selbst Arbeitszeiten oder verwaltest du nur dein Team? Du kannst deine Auswahl jederzeit hier ändern.</p>
      {preference.isError ? <p role="alert">Die Auswahl konnte nicht geladen werden. <button type="button" className="underline" onClick={() => void preference.refetch()}>Erneut versuchen</button></p> : <ChoiceButtons />}
      {preference.data?.enabled === false && <p role="status" className="text-sm">Du verwaltest nur das Team. Deine bisherigen Zeiten bleiben erhalten.</p>}
    </CardContent>
  </Card>;
}
