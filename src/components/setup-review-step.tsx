"use client";

import { formatDateFullDE } from "@/config/client/date-utils";
import { ContactConsentField } from "@/components/contact-consent-field";
import { TEAM_SIZE_LABELS } from "@/types/onboarding";
import type { SetupCompanyInput, SetupProfileInput } from "@/types/setup";
import { regionLabel } from "@/types/region";
import { formatWorkMinutes, totalScheduleMinutes, type WorkSchedule } from "@/types/work-schedule";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

interface InviteSummary {
  firstName: string;
  lastName: string;
  email: string;
  employmentStartDate: string;
  initialOvertimeHours: number;
}

interface SetupReviewStepProps {
  contactConsent: boolean;
  onContactConsentChange: (checked: boolean) => void;
  profile: SetupProfileInput;
  company: SetupCompanyInput;
  schedule: WorkSchedule;
  invites: InviteSummary[];
  onEdit: (step: "profile" | "company" | "schedule" | "invite") => void;
  onBack: () => void;
  onConfirm: () => Promise<void>;
  loading: boolean;
  error: string | null;
}

export function SetupReviewStep({
  contactConsent,
  onContactConsentChange,
  profile,
  company,
  schedule,
  invites,
  onBack, onEdit,
  onConfirm,
  loading,
  error,
}: SetupReviewStepProps) {
  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Alles richtig?</h2>
        <p className="mt-1 text-sm text-muted-foreground">Prüfe deine Angaben vor dem Abschluss.</p>
      </div>

      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <dl className="divide-y rounded-md border border-slate-200 text-sm">
        {(["profile", "company", "schedule", "invite"] as const).map((key, index) => {
          if (key === "invite" && !invites.length) return null;
          const name = ["Profil", "Firma", "Arbeitszeit", "Einladungen"][index];
          return <div key={key} className="grid grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-3">
            <dt className="text-xs font-medium text-slate-500">{name}</dt>
            <dd className="col-start-1 mt-1 min-w-0 break-words leading-6">
              {key === "profile" && <>
                <strong>{profile.firstName} {profile.lastName}</strong><br />
                {profile.timeTrackingEnabled === false ? <span>Nur das Team verwalten</span> : <>
                  Selbst erfassen ab <span>{formatDateFullDE(profile.employmentStartDate)}</span>
                  {profile.initialOvertimeHours !== 0 && <> · Startsaldo <span>{formatHours(profile.initialOvertimeHours)}</span></>}
                </>}
              </>}
              {key === "company" && <><strong>{company.companyName}</strong> · <span>{company.country === "CH" ? "Schweiz" : "Deutschland"}</span> · <span>{regionLabel(company.bundesland)}</span>{company.plannedTeamSize && " · " + TEAM_SIZE_LABELS[company.plannedTeamSize]}</>}
              {key === "schedule" && <><strong>{formatWorkMinutes(totalScheduleMinutes(schedule))}/Woche</strong> · {Object.values(schedule).filter(Boolean).length} Arbeitstage</>}
              {key === "invite" && invites.map((invite, i) => <p key={i}>{invite.firstName} {invite.lastName} · {invite.email}</p>)}
            </dd>
            <dd className="col-start-2 row-start-1 row-span-2">
              <button type="button" className="min-h-10 text-sm font-medium text-[#5145ad] hover:underline" disabled={loading} onClick={() => onEdit(key)} aria-label={name + " ändern"}>Ändern</button>
            </dd>
          </div>;
        })}
      </dl>
      {invites.length === 0 && <p className="text-sm text-slate-600">Du kannst dein Team direkt nach der Einrichtung einladen.</p>}

      <ContactConsentField checked={contactConsent} onChange={onContactConsentChange} disabled={loading} />

      <div className="flex gap-2">
        <Button variant="outline" disabled={loading} onClick={onBack}>Zurück</Button>
        <Button className="flex-1" onClick={() => void onConfirm()} disabled={loading}>
          {loading ? "Wird eingerichtet…" : "Einrichtung abschließen"}
        </Button>
      </div>
    </div>
  );
}

function formatHours(value: number): string {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toLocaleString("de-DE")} Std.`;
}
