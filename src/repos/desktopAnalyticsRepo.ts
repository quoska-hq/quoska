import type Database from "better-sqlite3";
import { getSiteAnalyticsDb } from "@/config/server/site-analytics-db";
import type { DesktopCount, DesktopMetric } from "@/types/desktop-analytics";

// Aggregate on write. No identifier or per-person event history is needed.
export function incrementDesktopMetric(metric: DesktopMetric, day: string, db = getSiteAnalyticsDb()) {
  db.prepare(
    `INSERT INTO desktop_daily_counts (day, source, platform, event, count)
    VALUES (?, ?, ?, ?, 1)
    ON CONFLICT(day, source, platform, event) DO UPDATE SET count = count + 1`,
  ).run(day, metric.source, metric.platform, metric.event);
}

export function desktopCounts(from: string, to: string, db: Database.Database): DesktopCount[] {
  return db
    .prepare(
      `SELECT source, platform, event, SUM(count) AS count FROM desktop_daily_counts
    WHERE day BETWEEN ? AND ? GROUP BY source, platform, event ORDER BY source, platform, event`,
    )
    .all(from.slice(0, 10), to.slice(0, 10)) as DesktopCount[];
}
