"use client";

import { useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { ArrowRight, X, ListChecks, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { PlannedTeamSizeField } from "@/components/planned-team-size";
import { TEAM_SIZE_LABELS, type PlannedTeamSize, type StartGuideStatus } from "@/types/onboarding";
import { useSupabase } from "@/providers/supabase-provider";
import { useOwnTimeTracking } from "@/hooks/use-own-time-tracking";

export function StartGuide() {
  const cache = useQueryClient();
  const { user } = useSupabase();
  const tracking = useOwnTimeTracking();
  const queryKey = ["startGuide", user?.id];
  const [editingSize, setEditingSize] = useState(false);
  const [choice, setChoice] = useState<PlannedTeamSize | null>(null);
  const query = useQuery<StartGuideStatus>({ queryKey, enabled: Boolean(user), staleTime: 0, refetchOnMount: "always", queryFn: async () => {
    const response = await fetch("/api/v1/onboarding");
    if (!response.ok) throw new Error("Startliste konnte nicht geladen werden.");
    return (await response.json()).data;
  } });
  const mutation = useMutation({ mutationFn: async (input: { plannedTeamSize?: PlannedTeamSize | null; dismissed?: boolean }) => {
    const response = await fetch("/api/v1/onboarding", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result.data as StartGuideStatus;
  }, onSuccess: (data) => { cache.setQueryData(queryKey, data); setEditingSize(false); } });
  const data = query.data;
  if (!data) return query.isError ? <p className="text-sm text-slate-500">Die Starthilfe ist gerade nicht verfügbar. <button className="underline" onClick={() => void query.refetch()}>Erneut laden</button></p> : null;
  const error = mutation.isError && <p role="alert" className="text-sm text-red-700">{mutation.error.message}</p>;
  if (data.dismissed) return <div>{error}<Button variant="ghost" size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate({ dismissed: false })}><ListChecks className="size-4" />Starthilfe anzeigen</Button></div>;
  const managesOnly = tracking.data?.enabled === false;
  const step = guidance(data, managesOnly);
  return <section data-testid="start-guide" className="rounded-lg border border-[#6658d3]/20 bg-[#faf9fd] p-4 sm:p-6">
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-xs font-medium uppercase tracking-wider text-[#5145ad]">Dein Start mit Quoska</p>
        <h2 className="mt-1 text-lg font-semibold">{step.title}</h2>
        <p className="mt-1 text-sm text-slate-600">{step.description}</p>
      </div>
      <Button variant="ghost" size="icon-sm" aria-label="Startliste ausblenden" disabled={mutation.isPending} onClick={() => mutation.mutate({ dismissed: true })}><X className="size-4" /></Button>
    </div>
    <Link href={step.href} className={buttonVariants({className: "mt-4"})}>{step.action}<ArrowRight className="size-4" /></Link>
    {!managesOnly && !data.invited && <Link href="/app/employees" className="mt-3 block text-sm text-[#5548ba]">Du arbeitest im Team? Weitere Personen einladen</Link>}
    <Link href="/app/settings#zeitimport" className="mt-3 flex items-center gap-2 text-sm text-[#5548ba]"><Upload className="size-4 shrink-0" />{data.imported ? "Vorhandene Zeiten übernommen – weitere importieren" : "Bisherige Zeiten übernehmen (optional)"}</Link>
    <div className="mt-5 border-t border-[#6658d3]/10 pt-4">
      {editingSize ? <div className="space-y-3"><PlannedTeamSizeField value={choice} onChange={setChoice} disabled={mutation.isPending} /><div className="flex gap-2"><Button size="sm" disabled={mutation.isPending} onClick={() => mutation.mutate({ plannedTeamSize: choice })}>{mutation.isPending ? "Wird gespeichert…" : "Angabe speichern"}</Button><Button size="sm" variant="ghost" disabled={mutation.isPending} onClick={() => setEditingSize(false)}>Abbrechen</Button></div></div>
        : <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><p className="text-slate-600">{data.plannedTeamSize ? `Geplant: ${TEAM_SIZE_LABELS[data.plannedTeamSize]}` : "Wie groß soll dein Team in Quoska werden?"}</p><Button variant="outline" size="sm" onClick={() => { setChoice(data.plannedTeamSize); setEditingSize(true); }}>{data.plannedTeamSize ? "Angabe ändern" : "Freiwillig angeben"}</Button></div>}
    </div>
    {error}
  </section>;
}

function guidance(data: StartGuideStatus, managesOnly: boolean) {
  if (managesOnly) return data.invited
    ? { title: "Dein Team ist angelegt", description: "In der Teamübersicht siehst du, welche Einladungen noch offen sind.", href: "/app/employees", action: "Team ansehen" }
    : { title: "Deine Firma ist startklar", description: "Lade dein erstes Teammitglied ein. Jede Person bekommt einen eigenen Zugang.", href: "/app/employees", action: "Erste Person einladen" };
  const href = "/app/clock";
  if (data.ownEntry === "running") return { title: "Deine Stempeluhr läuft", description: "Du kannst den Browser schließen. Zum Pausieren und Ausstempeln öffnest du die Stempeluhr wieder.", href, action: "Zur laufenden Zeit" };
  if (data.ownEntry === "paused") return { title: "Du machst gerade Pause", description: "Wenn du weiterarbeitest, beende die Pause in der Stempeluhr.", href, action: "Zur Pause" };
  if (data.ownEntry === "completed") return { title: "Deine erste Arbeitszeit ist gespeichert", description: "Beim nächsten Arbeitsbeginn kannst du direkt wieder einstempeln.", href, action: "Zur Stempeluhr" };
  return { title: "Bereit für deine erste Arbeitszeit?", description: "Öffne die Stempeluhr und klicke zu Arbeitsbeginn auf „Einstempeln“.", href, action: "Zur Stempeluhr" };
}
