import { z } from "zod";
import {
  browserExtensionAuthorizationSchema,
  browserExtensionTokenExchangeSchema,
  type BrowserExtensionStatus,
} from "./browser-extension";

// Only the literal loopback IP and the fixed callback path are valid. Reject
// URL parser aliases, userinfo, encoded paths and privileged ports.
export function isDesktopRedirect(value: string) {
  const match = /^http:\/\/127\.0\.0\.1:([1-9]\d{3,4})\/connected$/.exec(value);
  return !!match && Number(match[1]) >= 1024 && Number(match[1]) <= 65535;
}

const redirectUri = z.string().refine(isDesktopRedirect);
export const desktopAuthorization = browserExtensionAuthorizationSchema.extend({ redirectUri });
export const desktopExchange = browserExtensionTokenExchangeSchema.extend({ redirectUri });

const entryId = z.string().uuid();
const projectId = z.string().uuid();
export const desktopAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("sync") }).strict(),
  z.object({ action: z.literal("clock-in"), projectId: projectId.nullish() }).strict(),
  z.object({ action: z.literal("switch"), entryId, projectId }).strict(),
  z.object({ action: z.enum(["pause", "resume", "clock-out"]), entryId }).strict(),
  z.object({ action: z.enum(["finish", "continue"]), questionId: z.string().uuid() }).strict(),
]);
export type DesktopAction = z.infer<typeof desktopAction>;
export interface DesktopStatus extends BrowserExtensionStatus {
  weekWorkedSeconds: number;
  question: { id: string; entryId: string; lastContact: string } | null;
}
