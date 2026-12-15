"use client";

import { updateOwnProfile } from "@/lib/own-time-tracking";

import { saveContactPreference } from "@/lib/contact-preferences";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/config/supabase/client";
import type { SetupCompanyInput, SetupProfileInput } from "@/types/setup";
import {
  DEFAULT_WORK_SCHEDULE,
  normalizeWorkSchedule,
  scheduleHours,
  type WorkSchedule,
} from "@/types/work-schedule";
import {
  clearOnboardingDraft,
  loadOnboardingDraft, loadSignupAttribution,
  saveOnboardingDraft,
  type OnboardingDraft,
  type OnboardingDraftStep,
  type OnboardingInvite,
} from "@/lib/onboarding-draft";
import { SetupProfileStep } from "@/components/setup-profile-step";
import { CompanyStep } from "@/components/setup-company-step";
import { SetupScheduleStep } from "@/components/setup-schedule-step";
import { InviteStep } from "@/components/setup-invite-step";
import { SetupReviewStep } from "@/components/setup-review-step";
import { SetupVerifyEmailStep } from "@/components/setup-verify-email-step";
import { SetupLoadingState } from "@/components/setup-loading-state";
import { trackMarketingSignupProgress } from "@/lib/marketing-analytics";
import { SetupCompletion } from "@/components/setup-desktop-step";
import { useDesktopOffer } from "@/components/marketing/desktop-offer";
import { SetupProgress } from "@/components/setup-progress";
import { Card, CardContent } from "@/components/ui/card";
import { getLocalToday } from "@/config/client/date-utils";

type SetupStep = OnboardingDraftStep | "verify" | "done";

export default function SetupPage() {
  const router = useRouter();
  const [step, setStep] = useState<SetupStep>("profile");
  const [editing, setEditing] = useState(false);
  const [ready, setReady] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [contactConsent, setContactConsent] = useState(false);
  const [email, setEmail] = useState("");
  const [profile, setProfile] = useState<SetupProfileInput>({
    firstName: "",
    lastName: "",
    employmentStartDate: getLocalToday(),
    initialOvertimeHours: 0,
  });
  const [company, setCompany] = useState<SetupCompanyInput>({ companyName: "", bundesland: "" });
  const [schedule, setSchedule] = useState<WorkSchedule>({ ...DEFAULT_WORK_SCHEDULE });
  const [invites, setInvites] = useState<OnboardingInvite[]>([]);

  // Prefetch during onboarding. Completing the company setup never depends on a download.
  const candidate = useDesktopOffer(ready && profile.timeTrackingEnabled !== false);

  useEffect(() => {
    async function loadSetup() {
      const draft = loadOnboardingDraft();
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();

      if (!user) {
        if (!draft) {
          router.replace("/register");
          return;
        }
        hydrateDraft(draft, false);
        setReady(true);
        return;
      }

      const response = await fetch("/api/v1/tenants/setup");
      const result = await response.json();
      if (response.ok && result.data?.setupComplete) {
        clearOnboardingDraft();
        router.push("/app/dashboard");
        return;
      }

      const matchingDraft = draft && draft.email === user.email?.toLowerCase()
        ? draft
        : null;
      if (matchingDraft) {
        hydrateDraft(matchingDraft, true);
      } else if (response.ok && result.data) {
        const loadedProfile = result.data.profile;
        setEmail(loadedProfile?.email ?? user.email ?? "");
        setProfile({
          firstName: loadedProfile?.firstName ?? "",
          lastName: loadedProfile?.lastName ?? "",
          employmentStartDate: loadedProfile?.employmentStartDate ?? getLocalToday(),
          initialOvertimeHours: Number(loadedProfile?.initialOvertimeHours ?? 0),
        });
        setCompany({
          companyName: result.data.company?.name ?? "",
          plannedTeamSize: result.data.company?.plannedTeamSize ?? null,
          country: result.data.company?.country ?? "DE",
          swissRules: result.data.company?.swissRules,
          bundesland: result.data.company?.bundesland ?? loadedProfile?.bundesland ?? "",
        });
        setSchedule(normalizeWorkSchedule(
          loadedProfile?.workSchedule ?? result.data.company?.defaultWorkSchedule,
          Number(loadedProfile?.targetHoursWeek ?? 40),
        ));
      } else if (response.status === 404) {
        // New email/OAuth account: the tenant is deliberately created only
        // after the verified onboarding draft is submitted.
        setEmail(user.email ?? "");
      } else {
        setError(result.error || "Einrichtung konnte nicht geladen werden.");
      }
      setReady(true);
    }

    function hydrateDraft(draft: OnboardingDraft, authenticated: boolean) {
      setEmail(draft.email);
      setProfile({
        ...draft.profile,
        employmentStartDate: draft.profile.employmentStartDate || getLocalToday(),
      });
      setCompany(draft.company);
      setSchedule(normalizeWorkSchedule(draft.schedule));
      setInvites(draft.invites);
      setStep(draft.awaitingVerification
        ? authenticated ? "review" : "verify"
        : draft.step);
    }

    void loadSetup().catch(() => setLoadFailed(true));
  }, [router]);

  function persistDraft(
    nextStep: OnboardingDraftStep,
    overrides: Partial<Pick<OnboardingDraft, "profile" | "company" | "schedule" | "invites" | "awaitingVerification">> = {},
  ) {
    saveOnboardingDraft({
      version: 1,
      email: email.trim().toLowerCase(),
      profile: overrides.profile ?? profile,
      company: overrides.company ?? company,
      schedule: overrides.schedule ?? schedule,
      invites: overrides.invites ?? invites,
      step: nextStep,
      awaitingVerification: overrides.awaitingVerification ?? false,
    });
  }

  function goTo(next: SetupStep) {
    setError(null);
    setStep(next);
    window.scrollTo(0, 0);
  }


  async function onSubmitProfile(data: SetupProfileInput) {
    setProfile(data);
    const next = editing ? "review" : "company";
    persistDraft(next, { profile: data });
    goTo(next);
  }

  async function onSubmitCompany(data: SetupCompanyInput) {
    setCompany(data);
    const next = editing ? "review" : "schedule";
    persistDraft(next, { company: data });
    goTo(next);
  }

  async function onSubmitSchedule() {
    if (invites.length && !editing) return goTo("invite");
    const { data: { user } } = await createClient().auth.getUser();
    const verify = !user || (process.env.NODE_ENV === "production" && !user.email_confirmed_at);
    persistDraft("review", { schedule, awaitingVerification: verify });
    goTo(verify ? "verify" : "review");
  }

  async function onContinueInvites() {
    const incomplete = invites.some(
      (invite) =>
        !invite.firstName.trim() ||
        !invite.lastName.trim() ||
        !invite.email.trim() ||
        !invite.employmentStartDate,
    );
    if (incomplete) {
      setError("Bitte fülle alle Felder der Einladung aus oder entferne die Zeile.");
      return;
    }
    persistDraft("review", { invites });
    goTo("review");
  }

  async function finishSetup() {
    setError(null);
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    const mayBypassVerificationLocally = process.env.NODE_ENV !== "production";

    if (!user || (!user.email_confirmed_at && !mayBypassVerificationLocally)) {
      persistDraft("review", { awaitingVerification: true });
      goTo("verify");
      return;
    }

    setLoading(true);
    try {
      // Idempotently provision the tenant now, not when the unverified auth
      // account is created. Existing setup accounts are returned unchanged.
      const registerResponse = await fetch("/api/v1/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          companyName: company.companyName,
          firstName: profile.firstName,
          lastName: profile.lastName,
          signupAttribution: loadSignupAttribution(),
        }),
      });
      const registerResult = await registerResponse.json();
      if (!registerResponse.ok || registerResult.error) {
        throw new Error(registerResult.error || "Firma konnte nicht angelegt werden.");
      }

      await supabase.auth.refreshSession();
      // Unchecked never enrolls or changes an existing preference.
      if (contactConsent) await saveContactPreference(true, "setup");
      await updateOwnProfile({ ...profile, workSchedule: schedule });


      const companyResponse = await fetch("/api/v1/tenants/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(company),
      });
      const companyResult = await companyResponse.json();
      if (!companyResponse.ok || companyResult.error) {
        throw new Error(companyResult.error || "Firmendaten konnten nicht gespeichert werden.");
      }

      for (const invite of invites) {
        const response = await fetch("/api/v1/employees", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firstName: invite.firstName.trim(),
            lastName: invite.lastName.trim(),
            email: invite.email.trim(),
            role: "employee",
            targetHoursWeek: scheduleHours(schedule),
            workSchedule: schedule,
            bundesland: company.bundesland,
            employmentStartDate: invite.employmentStartDate,
            initialOvertimeMinutes: Math.round(invite.initialOvertimeHours * 60),
          }),
        });
        const result = await response.json();
        if (!response.ok || result.error) throw new Error(result.error);
      }

      const response = await fetch("/api/v1/tenants/complete", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ setupComplete: true }),
      });
      const result = await response.json();
      if (!response.ok || result.error) {
        throw new Error(result.error || "Einrichtung konnte nicht abgeschlossen werden.");
      }
      trackMarketingSignupProgress("marketing_setup_completed");
      clearOnboardingDraft();
      goTo("done");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Verbindung fehlgeschlagen.");
    } finally {
      setLoading(false);
    }
  }

  if (!ready) return <SetupLoadingState failed={loadFailed} />;

  return (
    <div className="flex min-h-screen items-start justify-center bg-[#f5f3ee] px-4 pb-10 pt-[clamp(1rem,4vh,3rem)]">
      <Card className="w-full max-w-2xl border-t-2 border-t-slate-950 shadow-sm">
        <CardContent className="p-6 sm:p-8">
          {step === "done" ? (
            <SetupCompletion
              candidate={candidate}
              forTeam={profile.timeTrackingEnabled === false}
              onContinue={() => router.push(profile.timeTrackingEnabled === false ? "/app/dashboard" : "/app/clock")}
              onInvite={() => router.push("/app/employees")}
            />
          ) : (
            <SetupProgress currentStep={step} />
          )}
          {step === "profile" && (
            <SetupProfileStep initialData={profile} email={email} onSubmit={onSubmitProfile} loading={loading} error={error} />
          )}
          {step === "company" && (
            <CompanyStep initialData={company} onSubmit={onSubmitCompany} onBack={() => goTo(editing ? "review" : "profile")} loading={loading} error={error} />
          )}
          {step === "schedule" && (
            <SetupScheduleStep swissLimit={company.country === "CH" ? company.swissRules?.weeklyLimit ?? 45 : undefined} forTeam={profile.timeTrackingEnabled === false} schedule={schedule} setSchedule={setSchedule} onSubmit={onSubmitSchedule} onBack={() => goTo(editing ? "review" : "company")} loading={loading} error={error} />
          )}
          {step === "invite" && (
            <InviteStep invites={invites} setInvites={setInvites} onSubmit={onContinueInvites} onBack={() => goTo("schedule")} loading={loading} error={error} />
          )}
          {step === "review" && (
            <SetupReviewStep contactConsent={contactConsent} onContactConsentChange={setContactConsent} profile={profile} company={company} schedule={schedule} invites={invites} onEdit={(target) => { setEditing(true); goTo(target); }} onBack={() => { setEditing(false); goTo(invites.length ? "invite" : "schedule"); }} onConfirm={finishSetup} loading={loading} error={error} />
          )}
          {step === "verify" && (
            <SetupVerifyEmailStep
              email={email}
              onBack={() => {
                persistDraft("schedule", { awaitingVerification: false });
                goTo("schedule");
              }}
            />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
