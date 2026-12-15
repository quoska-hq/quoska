"use client";

import { SwissCalendarEditor } from "@/components/swiss-calendar-editor";
import { isCanton } from "@/types/region";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Coffee, Info } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { TimeTrackingSettings } from "@/types/time-tracking";
export function TimeTrackingSettingsCard() {
  const queryClient = useQueryClient();
  const { data, error } = useQuery<TimeTrackingSettings>({
    queryKey: ["timeTrackingSettings"],
    queryFn: async () => {
      const response = await fetch("/api/v1/settings/time-tracking");
      const json = await response.json();
      if (!response.ok || !json.data) throw new Error(json.error ?? "Einstellung konnte nicht geladen werden");
      return json.data;
    },
  });

  const mutation = useMutation({
    mutationFn: async (settings: Partial<TimeTrackingSettings>) => {
      const response = await fetch("/api/v1/settings/time-tracking", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      const json = await response.json();
      if (!response.ok || !json.data) throw new Error(json.error ?? "Einstellung konnte nicht gespeichert werden");
      return json.data as TimeTrackingSettings;
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(["timeTrackingSettings"], updated);
      void queryClient.invalidateQueries();
    },
  });

  const enabled = data?.automaticBreaksEnabled ?? true;
  const approvalRequired = data?.missingTimeApprovalRequired ?? true;
  const disabled = !data || mutation.isPending;

  return (
    <>
      {data?.country === "CH" && data.swissRules && isCanton(data.region) ? (
        <Card>
          <CardHeader><CardTitle>Schweiz · Feiertage und Arbeitszeit</CardTitle></CardHeader>
          <CardContent>
            <SwissCalendarEditor key={JSON.stringify(data.swissRules)} canton={data.region}
              value={data.swissRules} onSave={(swissRules) => mutation.mutate({ swissRules })}
              saving={mutation.isPending} />
          </CardContent>
        </Card>
      ) : <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Coffee className="size-4 text-[#6658d3]" />
            Pausen
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-6">
            <div>
              <p className="text-sm font-medium">Gesetzliche Mindestpause automatisch ergänzen</p>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
                Beim Ausstempeln ergänzt Quoska fehlende Pausenminuten auf 30 Minuten
                bei mehr als 6 Stunden und 45 Minuten bei mehr als 9 Stunden. Die
                Einstellung gilt für das gesamte Team und kann jederzeit ausgeschaltet
                werden.
              </p>
            </div>
            <SettingSwitch label="Automatische Pausen" checked={enabled} disabled={disabled}
              onToggle={() => mutation.mutate({ automaticBreaksEnabled: !enabled })} />
          </div>

          <div className="flex gap-2 border-t border-slate-900/10 pt-4 text-xs leading-5 text-muted-foreground">
            <Info className="mt-0.5 size-3.5 shrink-0" />
            Automatisch ergänzte Minuten werden am Eintrag gekennzeichnet, im Verlauf
            protokolliert und der betroffenen Person per Benachrichtigung erklärt.
            Die tatsächliche Pause muss trotzdem genommen werden. Fehlt an fünf
            relevanten Tagen innerhalb einer Woche jede manuelle Pausenbuchung, erinnert
            das Cockpit an eine gemeinsame Prüfung.
          </div>
        </CardContent>
      </Card>}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <ClipboardCheck className="size-4 text-[#6658d3]" />
            Zeitnachträge
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start justify-between gap-6">
            <div>
              <p className="text-sm font-medium">Zeitnachträge von Mitarbeitenden genehmigen</p>
              <p className="mt-1 max-w-2xl text-sm leading-6 text-muted-foreground">
                Ist die Freigabe eingeschaltet, zählen Nachträge nach Genehmigung zum Arbeitszeitkonto.
                Ist sie ausgeschaltet, werden neue Nachträge direkt gebucht und mit Grund protokolliert.
                Offene Anfragen bleiben zur Prüfung verfügbar.
              </p>
            </div>
            <SettingSwitch label="Zeitnachträge von Mitarbeitenden genehmigen" checked={approvalRequired}
              disabled={disabled} onToggle={() => mutation.mutate({ missingTimeApprovalRequired: !approvalRequired })} />
          </div>
        </CardContent>
      </Card>
      {(mutation.error || error) && <p role="alert" className="text-sm text-destructive">{(mutation.error ?? error)?.message}</p>}
    </>
  );
}

function SettingSwitch({ label, checked, disabled, onToggle }: {
  label: string;
  checked: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`relative mt-0.5 h-6 w-11 shrink-0 rounded-full p-0 transition-colors disabled:opacity-50 ${checked ? "bg-[#6658d3]" : "bg-slate-300"}`}
    >
      <span data-slot="switch-thumb" aria-hidden="true"
        className={`pointer-events-none absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow-sm transition-transform ${checked ? "translate-x-5" : "translate-x-0"}`} />
    </button>
  );
}
