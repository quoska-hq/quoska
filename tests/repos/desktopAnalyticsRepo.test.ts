import Database from "better-sqlite3";
import { describe, it, expect, vi, afterEach } from "vitest";
import { initializeSiteAnalyticsSchema } from "@/config/server/site-analytics-db";
import * as access from "@/config/server/site-analytics-access";
import * as repo from "@/repos/desktopAnalyticsRepo";
import { getSiteAnalyticsSummary, pruneSiteAnalytics } from "@/repos/siteAnalyticsRepo";
import { desktopWebMetric, countDesktopEvent } from "@/services/desktopAnalyticsService";
const metric = { source: "setup", platform: "Linux", event: "click" } as const;
describe("desktop statistics", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it("increments daily counters, reports only the selected period and prunes old days", () => {
    const db = new Database(":memory:");
    try {
      initializeSiteAnalyticsSchema(db);
      for (const day of ["2026-03-01", "2026-12-01", "2026-12-01", "2026-12-05"]) {
        repo.incrementDesktopMetric(metric, day, db);
      }
      repo.incrementDesktopMetric({ source: "app", platform: "all", event: "connected" }, "2026-12-04", db);
      const summary = getSiteAnalyticsSummary(
        7,
        "2026-12-01T00:00:00.000Z",
        "2026-12-07T21:59:59.999Z",
        "2026-12-07",
        db,
      );
      expect(summary.desktop).toEqual([
        { source: "app", platform: "all", event: "connected", count: 1 },
        { ...metric, count: 3 },
      ]);
      expect(pruneSiteAnalytics("2026-06-01T00:00:00.000Z", db)).toBe(1);
      expect(db.prepare("SELECT COUNT(*) AS rows FROM desktop_daily_counts").get()).toEqual({ rows: 3 });
    } finally {
      db.close();
    }
  });
  it("does not allow web events to submit personal fields or claim server-side success", () => {
    const input = { source: "setup", platform: "Linux", desktopEvent: "click" };
    expect(desktopWebMetric(input)).toEqual(metric);
    for (const desktopEvent of ["sent", "connected", "clock_in", "dismiss", "unknown"])
      expect(desktopWebMetric({ ...input, desktopEvent })).toBeNull();
    expect(desktopWebMetric({ ...input, source: "app" })).toBeNull();
    expect(desktopWebMetric({ ...input, userId: "x" })).toBeNull();
    expect(desktopWebMetric({ ...input, source: "popup", desktopEvent: "skip" })).toBeNull();
    expect(desktopWebMetric({ ...input, source: "sidebar", desktopEvent: "shown" })).toBeNull();
  });
  it("ignores opt-outs, cross-site traffic, crawlers, prefetch and disabled analytics", () => {
    const enabled = vi.spyOn(access, "isSiteAnalyticsEnabled").mockReturnValue(true);
    const increment = vi.spyOn(repo, "incrementDesktopMetric").mockImplementation(() => {});
    const headers = { "user-agent": "Mozilla/5.0" };
    for (const [key, value] of [
      ["user-agent", "Googlebot"],
      ["purpose", "prefetch"],
      ["sec-purpose", "prefetch"],
      ["dnt", "1"],
      ["sec-gpc", "1"],
      ["sec-fetch-site", "cross-site"],
    ]) {
      countDesktopEvent(new Headers({ ...headers, [key]: value }), metric);
    }
    expect(increment).not.toHaveBeenCalled();
    countDesktopEvent(new Headers(headers), metric);
    countDesktopEvent(new Headers(), { event: "clock_in", source: "app", platform: "all" });
    expect(increment).toHaveBeenCalledTimes(2);
    enabled.mockReturnValue(false);
    countDesktopEvent(new Headers(headers), metric);
    expect(increment).toHaveBeenCalledTimes(2);
  });
});
