import type { SetupCompanyInput, SetupProfileInput } from "@/types/setup";
import { clearSignupAttribution, loadSignupAttribution } from "@/lib/signup-attribution";
import {
  DEFAULT_WORK_SCHEDULE,
  normalizeWorkSchedule,
  type WorkSchedule,
} from "@/types/work-schedule";

export { loadSignupAttribution };

export interface OnboardingInvite {
  firstName: string;
  lastName: string;
  email: string;
  employmentStartDate: string;
  initialOvertimeHours: number;
}

export type OnboardingDraftStep =
  | "profile"
  | "company"
  | "schedule"
  | "invite"
  | "review";

export interface OnboardingDraft {
  version: 1;
  email: string;
  profile: SetupProfileInput;
  company: SetupCompanyInput;
  schedule: WorkSchedule;
  invites: OnboardingInvite[];
  step: OnboardingDraftStep;
  awaitingVerification: boolean;
}

const STORAGE_KEY = "quoska:onboarding-draft:v1";

export function createOnboardingDraft(email: string): OnboardingDraft {
  return {
    version: 1,
    email: email.trim().toLowerCase(),
    profile: {
      timeTrackingEnabled: true,
      firstName: "",
      lastName: "",
      employmentStartDate: "",
      initialOvertimeHours: 0,
    },
    company: { companyName: "", bundesland: "" },
    schedule: { ...DEFAULT_WORK_SCHEDULE },
    invites: [],
    step: "profile",
    awaitingVerification: false,
  };
}

export function loadOnboardingDraft(): OnboardingDraft | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingDraft>;
    if (parsed.version !== 1 || typeof parsed.email !== "string") return null;

    return {
      ...createOnboardingDraft(parsed.email),
      ...parsed,
      profile: {
        timeTrackingEnabled: typeof parsed.profile?.timeTrackingEnabled === "boolean" ? parsed.profile.timeTrackingEnabled : true,
        firstName: parsed.profile?.firstName ?? "",
        lastName: parsed.profile?.lastName ?? "",
        employmentStartDate: parsed.profile?.employmentStartDate ?? "",
        initialOvertimeHours: parsed.profile?.initialOvertimeHours ?? 0,
      },
      company: {
        companyName: parsed.company?.companyName ?? "",
        plannedTeamSize: parsed.company?.plannedTeamSize ?? null,
        country: parsed.company?.country ?? "DE",
        swissRules: parsed.company?.swissRules,
        bundesland: parsed.company?.bundesland ?? "",
      },
      schedule: normalizeWorkSchedule(parsed.schedule),
      invites: Array.isArray(parsed.invites)
        ? parsed.invites.map((invite) => ({
            ...invite,
            employmentStartDate: invite.employmentStartDate ?? "",
            initialOvertimeHours: invite.initialOvertimeHours ?? 0,
          }))
        : [],
    };
  } catch {
    return null;
  }
}

export function saveOnboardingDraft(draft: OnboardingDraft): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify(draft),
  );
}

export function clearOnboardingDraft(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(STORAGE_KEY);
  clearSignupAttribution();
}
