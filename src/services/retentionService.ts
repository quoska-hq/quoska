/**
 * Retention Service — Time entry retention by country.
 *
 * Preserve German defaults and Swiss records under Art. 73 ArGV 1.
 * Audit records are preserved (retained for legal defense).
 *
 * This file is in the Services layer. It imports from Repos.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getExpiredEntries,
  softDeleteEntries,
} from "@/repos/exportRepo";

/** Retention period in days (2 years = 730 days). */
const RETENTION_PERIOD_DAYS = 730;

/**
 * Calculate the cutoff date for retention.
 * Entries with clock_in before this date should be soft-deleted.
 * @param nowIso - Current ISO timestamp (server-generated)
 */
export function calculateCutoffDate(nowIso: string, country = "DE"): string {
  if (country === "CH") {
    // Keep five full calendar years after the end of the record year.
    return String(Number(nowIso.slice(0, 4)) - 5) + "-01-01";
  }
  const ms = Date.parse(nowIso);
  const cutoffMs = ms - RETENTION_PERIOD_DAYS * 86_400_000;
  // Use epoch-based conversion to avoid new Date()
  return isoFromEpoch(cutoffMs);
}

/**
 * Run retention cleanup for a tenant.
 * Soft-deletes time entries beyond the applicable cutoff.
 * Returns the number of entries deleted.
 */
export async function runRetentionForTenant(
  supabase: SupabaseClient,
  tenantId: string,
  nowIso: string,
  country = "DE",
): Promise<number> {
  const cutoffDate = calculateCutoffDate(nowIso, country);
  // Midnight on 1 January in Zurich falls on the previous UTC date.
  const cutoff = country === "CH" ? cutoffDate + "T00:00:00+01:00" : cutoffDate;
  const expiredIds = await getExpiredEntries(supabase, tenantId, cutoff);

  if (expiredIds.length === 0) return 0;

  // Pass the nowIso timestamp for the soft-delete operation
  const deletedCount = await softDeleteEntries(supabase, expiredIds, nowIso);
  return deletedCount;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Convert epoch ms to YYYY-MM-DD without new Date(). */
function isoFromEpoch(ms: number): string {
  const daysSinceEpoch = Math.floor(ms / 86_400_000);
  return computeDate(daysSinceEpoch);
}

function computeDate(daysSinceEpoch: number): string {
  const dim = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const isLeap = (y: number) =>
    (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

  let remaining = daysSinceEpoch;
  let year = 1970;

  while (true) {
    const yearDays = isLeap(year) ? 366 : 365;
    if (remaining < yearDays) break;
    remaining -= yearDays;
    year++;
  }

  const months = [...dim];
  if (isLeap(year)) months[1] = 29;

  let month = 0;
  for (let m = 0; m < 12; m++) {
    if (remaining < months[m]) {
      month = m;
      break;
    }
    remaining -= months[m];
    if (m === 11) month = 11;
  }

  const day = remaining + 1;
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}
