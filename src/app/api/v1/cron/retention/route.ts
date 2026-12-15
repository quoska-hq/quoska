/**
 * POST /api/v1/cron/retention
 *
 * Cron job: Soft-delete time entries beyond the applicable national retention period.
 * Audit records are preserved.
 *
 * Should be called daily. Protected by a CRON_SECRET.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/config/supabase/server";
import { runRetentionForTenant } from "@/services/retentionService";
import { getNowIso } from "@/config/server/timestamps";
import { isAuthorizedCronRequest } from "@/lib/cron-auth";
import { pruneExpiredSiteAnalytics } from "@/services/siteAnalyticsService";
import type { ApiResponse } from "@/types/api";

export async function POST(request: Request) {
  try {
    if (!isAuthorizedCronRequest(request)) {
      return NextResponse.json<ApiResponse<null>>(
        { data: null, error: "Nicht autorisiert." },
        { status: 401 },
      );
    }

    // Retention is a system-wide task and must not depend on a user cookie.
    const supabase = createAdminClient();
    const nowIso = getNowIso();

    // Get all tenants
    const { data: tenants } = await supabase
      .from("tenants")
      .select("id, country");

    let totalDeleted = 0;

    for (const tenant of tenants ?? []) {
      const deleted = await runRetentionForTenant(
        supabase,
        tenant.id,
        nowIso,
        tenant.country,
      );
      totalDeleted += deleted;
    }
    const analyticsDeleted = pruneExpiredSiteAnalytics(nowIso);

    return NextResponse.json<
      ApiResponse<{
        tenantsProcessed: number;
        totalDeleted: number;
        analyticsDeleted: number;
        cutoffDate: string;
      }>
    >(
      {
        data: {
          tenantsProcessed: tenants?.length ?? 0,
          totalDeleted,
          analyticsDeleted,
          cutoffDate: nowIso.slice(0, 10),
        },
        error: null,
      },
      { status: 200 },
    );
  } catch (error) {
    console.error("Retention cron error:", error);
    return NextResponse.json<ApiResponse<null>>(
      { data: null, error: "Ein unerwarteter Fehler ist aufgetreten." },
      { status: 500 },
    );
  }
}
