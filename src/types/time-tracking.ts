import { swissRulesSchema, type SwissRules, type Country } from "./region";
import { z } from "zod";

export interface TimeTrackingSettings {
  country?: Country;
  region?: string;
  swissRules?: SwissRules;
  automaticBreaksEnabled: boolean;
  missingTimeApprovalRequired: boolean;
}

export const updateTimeTrackingSettingsSchema = z.object({
  swissRules: swissRulesSchema.optional(),
  automaticBreaksEnabled: z.boolean().optional(),
  missingTimeApprovalRequired: z.boolean().optional(),
}).strict().refine((settings) => Object.keys(settings).length > 0);

export interface OwnTimeTracking {
  enabled: boolean;
  canChoose: boolean;
  decidedAt: string | null;
  hasActiveEntry: boolean;
}
