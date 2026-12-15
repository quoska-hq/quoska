/**
 * GET /api/v1/reports/export/csv?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 *
 * Manager CSV export of time entries for a date range.
 * Returns CSV file with German headers and formatting.
 */

import { markFirstReportExport } from "@/repos/onboardingRepo";
import { setObservedTenant } from "@/config/server/product-observation-context";
import { observeProductAction } from "@/services/productObservationService";
import { NextResponse } from "next/server";
import { createClient, createAdminClient } from "@/config/supabase/server";
import { getEmployeeFromAuth } from "@/services/timeEntryService";
import { getCompletedBreaksForEntries } from "@/repos/breakSessionRepo";
import { getReportEntries } from "@/repos/exportRepo";
import { entriesToExportRows, generateCSV, csvFilename } from "@/services/exportService";
import { exportQuerySchema } from "@/types/export";

async function handleGet(request: Request) {
  try {
    const supabase = await createClient();
    const authResult = await getEmployeeFromAuth(supabase);

    if (!authResult.data) {
      return NextResponse.json(
        { data: null, error: authResult.error },
        { status: 401 },
      );
    }

    const { tenantId, role } = authResult.data;
    setObservedTenant(tenantId, authResult.data.employeeId);

    if (role === "employee") {
      return NextResponse.json(
        { data: null, error: "Keine Berechtigung." },
        { status: 403 },
      );
    }

    // Parse query params
    const { searchParams } = new URL(request.url);
    const parsed = exportQuerySchema.safeParse({
      startDate: searchParams.get("startDate"),
      endDate: searchParams.get("endDate"),
      employeeId: searchParams.get("employeeId") ?? undefined,
      projectId: searchParams.get("projectId") ?? undefined,
    });

    if (!parsed.success) {
      return NextResponse.json(
        { data: null, error: "Ungültiger Zeitraum oder Filter für den Export." },
        { status: 400 },
      );
    }

    const { startDate, endDate, ...filters } = parsed.data;

    // Fetch entries
    const rawEntries = await getReportEntries(
      supabase,
      tenantId,
      startDate,
      endDate,
      filters,
    );

    const { data: company, error } = await supabase.from("tenants").select("country").eq("id", tenantId).single();
    if (error || !company) throw new Error("Firmenprofil fehlt.");
    const periods: import("@/types/database").BreakSession[] | undefined = company.country === "CH" ? [] : undefined;
    if (periods) {
      for (let i = 0; i < rawEntries.length; i += 100) {
        periods.push(...await getCompletedBreaksForEntries(
          supabase, tenantId, rawEntries.slice(i, i + 100).map((entry) => entry.id),
        ));
      }
    }
    const exportRows = entriesToExportRows(rawEntries, periods);
    const csv = generateCSV(exportRows, !!periods);
    const filename = csvFilename(startDate, endDate);

    if (exportRows.length > 0) {
      try { await markFirstReportExport(createAdminClient(), tenantId); }
      catch { console.warn("report_progress_unavailable"); }
    }
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (error) {
    console.error("CSV export error:", error);
    return NextResponse.json(
      { data: null, error: "Ein unerwarteter Fehler ist aufgetreten." },
      { status: 500 },
    );
  }
}

export const GET = observeProductAction("report_export", handleGet);
