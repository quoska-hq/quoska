import { isLikelyBot } from "@/lib/analytics-bots";
import { z } from "zod";
import { isSiteAnalyticsEnabled } from "@/config/server/site-analytics-access";
import { getNowIso } from "@/config/server/timestamps";
import { incrementDesktopMetric } from "@/repos/desktopAnalyticsRepo";
import { downloadSources, type DesktopMetric } from "@/types/desktop-analytics";

const schema = z
  .object({
    desktopEvent: z.enum(["shown", "click", "skip", "dismiss"]),
    platform: z.enum(["Windows", "Linux", "macOS"]),
    source: z.enum(downloadSources),
  })
  .strict();

export function desktopWebMetric(input: unknown): DesktopMetric | null {
  const result = schema.safeParse(input);
  if (!result.success) return null;
  const { desktopEvent: event, platform, source } = result.data;
  if (event === "skip" && source !== "setup") return null;
  if (event === "dismiss" && source !== "popup") return null;
  if (event === "shown" && (source === "navigation" || source === "sidebar")) return null;
  return { event, platform, source };
}

export function countDesktopEvent(headers: Headers, metric: DesktopMetric) {
  try {
    if (
      !isSiteAnalyticsEnabled() ||
      headers.get("sec-gpc") === "1" ||
      /^(1|yes)$/i.test(headers.get("dnt") ?? "") ||
      headers.get("sec-fetch-site") === "cross-site"
    )
      return;
    if (
      metric.source !== "app" &&
      (/prefetch/i.test(headers.get("purpose") ?? headers.get("sec-purpose") ?? "") ||
        isLikelyBot(headers.get("user-agent") ?? ""))
    )
      return;
    incrementDesktopMetric(metric, getNowIso().slice(0, 10));
  } catch {
    // Statistics must never interrupt a download, login or time entry.
    console.warn("desktop_analytics_unavailable");
  }
}
