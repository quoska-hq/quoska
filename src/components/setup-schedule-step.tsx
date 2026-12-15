"use client";

import { useState } from "react";
import { WorkScheduleEditor } from "@/components/work-schedule-editor";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { totalScheduleMinutes, type WorkSchedule } from "@/types/work-schedule";

interface SetupScheduleStepProps {
  forTeam?: boolean;
  swissLimit?: number;
  schedule: WorkSchedule;
  setSchedule: (schedule: WorkSchedule) => void;
  onSubmit: () => Promise<void>;
  onBack: () => void;
  loading: boolean;
  error: string | null;
}

export function SetupScheduleStep({
  forTeam = false,
  swissLimit,
  schedule,
  setSchedule,
  onSubmit,
  onBack,
  loading,
  error,
}: SetupScheduleStepProps) {
  const total = totalScheduleMinutes(schedule);
  const [editorValid, setEditorValid] = useState(true);
  const valid = editorValid && total > 0 && total <= 48 * 60;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">{forTeam ? "Arbeitswoche deines Teams" : "Deine Arbeitswoche"}</h2>
        {!forTeam && <p className="mt-1 text-sm text-muted-foreground">Daraus berechnet Quoska deine Sollzeit. Für neue Teammitglieder kannst du die Vorgabe später ändern.</p>}
        {forTeam && <p className="mt-1 text-sm text-muted-foreground">Diese Vorgabe gilt für neue Mitarbeitende. Einzelne Arbeitswochen kannst du später anpassen.</p>}
      </div>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
      {swissLimit && <p className="text-sm text-muted-foreground">
        Das vereinbarte Pensum ist die Sollzeit. Für die Überzeit gilt die gewählte Höchstarbeitszeit von {swissLimit} Stunden pro Woche.
      </p>}
      <WorkScheduleEditor swiss={!!swissLimit} value={schedule} onChange={setSchedule} onValidityChange={setEditorValid} />

      <div className="flex gap-2">
        <Button variant="outline" className="flex-1" onClick={onBack}>Zurück</Button>
        <Button className="flex-1" onClick={() => void onSubmit()} disabled={loading || !valid}>
          {loading ? "Wird gespeichert…" : "Weiter"}
        </Button>
      </div>
    </div>
  );
}
