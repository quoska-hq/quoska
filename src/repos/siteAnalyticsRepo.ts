import { desktopCounts } from "./desktopAnalyticsRepo";
import type Database from "better-sqlite3";
import { getSiteAnalyticsDb } from "@/config/server/site-analytics-db";
import type {
  AnalyticsCount,
  AnalyticsDailyPoint,
  MarketingAnalyticsEvent,
  SiteAnalyticsPageview,
  SiteAnalyticsSummary,
} from "@/types/site-analytics";
import type { FreeToolAnalyticsEvent } from "@/types/free-tools";

type Sqlite = Database.Database;

interface TotalRow {
  pageviews: number;
  visitors: number;
  direct: number;
}

interface TodayRow {
  pageviews: number;
  visitors: number;
}

export function recordSitePageview(
  pageview: SiteAnalyticsPageview,
  db: Sqlite = getSiteAnalyticsDb(),
): boolean {
  const result = db.prepare(`
    INSERT OR IGNORE INTO site_pageviews (
      occurred_at, event_key, visitor_hash, path, referrer_host,
      country_code, region_code, device,
      utm_source, utm_medium, utm_campaign
    ) VALUES (
      @occurredAt, @eventKey, @visitorHash, @path, @referrerHost,
      @countryCode, @regionCode, @device,
      @utmSource, @utmMedium, @utmCampaign
    )
  `).run(pageview);
  return result.changes === 1;
}

export function recordMarketingEvent(
  event: MarketingAnalyticsEvent,
  db: Sqlite = getSiteAnalyticsDb(),
): boolean {
  const result = db.prepare(`
    INSERT OR IGNORE INTO marketing_events (
      occurred_at, event_key, visitor_hash, event, source_path, placement
    ) VALUES (
      @occurredAt, @eventKey, @visitorHash, @marketingEvent, @sourcePath, @placement
    )
  `).run(event);
  return result.changes === 1;
}

export function recordFreeToolEvent(
  event: FreeToolAnalyticsEvent,
  db: Sqlite = getSiteAnalyticsDb(),
): boolean {
  const result = db.prepare(`
    INSERT OR IGNORE INTO free_tool_events (
      occurred_at, event_key, visitor_hash, event, tool, format, placement
    ) VALUES (
      @occurredAt, @eventKey, @visitorHash, @event, @tool, @format, @placement
    )
  `).run(event);
  return result.changes === 1;
}

export function getSiteAnalyticsSummary(
  days: 7 | 30 | 90,
  fromIso: string,
  toIso: string,
  today: string,
  db: Sqlite = getSiteAnalyticsDb(),
): SiteAnalyticsSummary {
  const totals = db.prepare(`
    SELECT
      COUNT(*) AS pageviews,
      COUNT(DISTINCT visitor_hash) AS visitors,
      SUM(CASE WHEN referrer_host IS NULL AND utm_source IS NULL THEN 1 ELSE 0 END) AS direct
    FROM site_pageviews
    WHERE occurred_at >= ? AND occurred_at <= ?
  `).get(fromIso, toIso) as TotalRow;

  const todayTotals = db.prepare(`
    SELECT COUNT(*) AS pageviews, COUNT(DISTINCT visitor_hash) AS visitors
    FROM site_pageviews
    WHERE substr(occurred_at, 1, 10) = ?
  `).get(today) as TodayRow;

  const daily = db.prepare(`
    WITH RECURSIVE calendar(date) AS (
      VALUES(date(?))
      UNION ALL
      SELECT date(date, '+1 day') FROM calendar WHERE date < date(?)
    ), totals AS (
      SELECT
        substr(occurred_at, 1, 10) AS date,
        COUNT(*) AS pageviews,
        COUNT(DISTINCT visitor_hash) AS visitors
      FROM site_pageviews
      WHERE occurred_at >= ? AND occurred_at <= ?
      GROUP BY date
    )
    SELECT
      calendar.date,
      COALESCE(totals.pageviews, 0) AS pageviews,
      COALESCE(totals.visitors, 0) AS visitors
    FROM calendar
    LEFT JOIN totals ON totals.date = calendar.date
    ORDER BY calendar.date ASC
  `).all(fromIso, toIso, fromIso, toIso) as AnalyticsDailyPoint[];

  const pageviews = totals.pageviews ?? 0;
  const visitors = totals.visitors ?? 0;

  return {
    days,
    from: fromIso.slice(0, 10),
    to: toIso.slice(0, 10),
    pageviews,
    visitors,
    viewsPerVisitor: visitors > 0 ? pageviews / visitors : 0,
    directShare: pageviews > 0 ? ((totals.direct ?? 0) / pageviews) * 100 : 0,
    todayPageviews: todayTotals.pageviews ?? 0,
    todayVisitors: todayTotals.visitors ?? 0,
    daily,
    desktop: desktopCounts(fromIso, toIso, db),
    pages: topCounts(db, "path", fromIso, toIso),
    sources: sourceCounts(db, fromIso, toIso),
    regions: regionCounts(db, fromIso, toIso),
    devices: topCounts(db, "device", fromIso, toIso),
    campaigns: topCounts(db, "utm_campaign", fromIso, toIso, true),
    marketingConversions: marketingEventCounts(db, fromIso, toIso),
    toolActivity: toolEventCounts(db, fromIso, toIso, false),
    toolConversions: toolEventCounts(db, fromIso, toIso, true),
  };
}

export function pruneSiteAnalytics(
  cutoffIso: string,
  db: Sqlite = getSiteAnalyticsDb(),
): number {
  const pageviews = db.prepare("DELETE FROM site_pageviews WHERE occurred_at < ?")
    .run(cutoffIso).changes;
  const marketing = db.prepare("DELETE FROM marketing_events WHERE occurred_at < ?")
    .run(cutoffIso).changes;
  const toolEvents = db.prepare("DELETE FROM free_tool_events WHERE occurred_at < ?")
    .run(cutoffIso).changes;
  const actions = db.prepare("DELETE FROM product_action_counts WHERE day < ?").run(cutoffIso.slice(0, 10)).changes;
  const accounts = db.prepare("DELETE FROM product_account_activity WHERE last_active_at < ?").run(cutoffIso).changes;
  db.prepare("UPDATE product_account_activity SET last_action_at = NULL, last_action = NULL WHERE last_action_at < ?").run(cutoffIso);
  db.prepare("DELETE FROM product_snapshots WHERE day < ?").run(cutoffIso.slice(0, 10));
  const desktop = db.prepare("DELETE FROM desktop_daily_counts WHERE day < ?").run(cutoffIso.slice(0, 10)).changes;
  return pageviews + marketing + toolEvents + actions + accounts + desktop;
}

function marketingEventCounts(db: Sqlite, fromIso: string, toIso: string): AnalyticsCount[] {
  return db.prepare(`
    SELECT source_path || ' · ' || event || ' · ' || placement AS label, COUNT(*) AS count
    FROM marketing_events
    WHERE occurred_at >= ? AND occurred_at <= ?
    GROUP BY source_path, event, placement
    ORDER BY count DESC, label ASC
    LIMIT 16
  `).all(fromIso, toIso) as AnalyticsCount[];
}

function toolEventCounts(
  db: Sqlite,
  fromIso: string,
  toIso: string,
  conversionsOnly: boolean,
): AnalyticsCount[] {
  const filter = conversionsOnly
    ? "AND event IN ('free_tool_product_click', 'free_tool_signup_start')"
    : "";
  return db.prepare(`
    SELECT tool || ' · ' || event AS label, COUNT(*) AS count
    FROM free_tool_events
    WHERE occurred_at >= ? AND occurred_at <= ? ${filter}
    GROUP BY tool, event
    ORDER BY count DESC, label ASC
    LIMIT 12
  `).all(fromIso, toIso) as AnalyticsCount[];
}

function topCounts(
  db: Sqlite,
  column: "path" | "device" | "utm_campaign",
  fromIso: string,
  toIso: string,
  omitEmpty = false,
): AnalyticsCount[] {
  const emptyFilter = omitEmpty ? `AND ${column} IS NOT NULL AND ${column} != ''` : "";
  return db.prepare(`
    SELECT COALESCE(NULLIF(${column}, ''), 'Unbekannt') AS label, COUNT(*) AS count
    FROM site_pageviews
    WHERE occurred_at >= ? AND occurred_at <= ? ${emptyFilter}
    GROUP BY label
    ORDER BY count DESC, label ASC
    LIMIT 8
  `).all(fromIso, toIso) as AnalyticsCount[];
}

function sourceCounts(db: Sqlite, fromIso: string, toIso: string): AnalyticsCount[] {
  return db.prepare(`
    SELECT
      COALESCE(NULLIF(utm_source, ''), NULLIF(referrer_host, ''), 'Direkt') AS label,
      COUNT(*) AS count
    FROM site_pageviews
    WHERE occurred_at >= ? AND occurred_at <= ?
    GROUP BY label
    ORDER BY count DESC, label ASC
    LIMIT 8
  `).all(fromIso, toIso) as AnalyticsCount[];
}

function regionCounts(db: Sqlite, fromIso: string, toIso: string): AnalyticsCount[] {
  return db.prepare(`
    SELECT
      CASE
        WHEN country_code IS NULL THEN 'Unbekannt'
        WHEN region_code IS NULL OR region_code = '' THEN country_code
        ELSE country_code || '-' || region_code
      END AS label,
      COUNT(*) AS count
    FROM site_pageviews
    WHERE occurred_at >= ? AND occurred_at <= ?
    GROUP BY label
    ORDER BY count DESC, label ASC
    LIMIT 8
  `).all(fromIso, toIso) as AnalyticsCount[];
}
