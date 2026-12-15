/**
 * GET /api/v1/reports/weekly?weekStart=YYYY-MM-DD
 *
 * Weekly report: per-employee, per-day breakdown with holiday awareness.
 * Manager/admin only.
 */

import { getPauseStarts } from "@/repos/breakSessionRepo";
import { swissWeek } from "@/services/swissWorkingTime";
import { NextResponse } from "next/server";
import { createClient } from "@/config/supabase/server";
import { getNowIso, getTodayDate } from "@/config/server/timestamps";
import { getEmployeeFromAuth } from "@/services/timeEntryService";
import { getApprovedLeavesForTenant } from "@/repos/leaveRepo";
import { getActiveSickForTenant } from "@/repos/sickEntryRepo";
import { absenceTypeOnDate } from "@/services/cockpitAbsenceService";
import { isCanton } from "@/types/region";
import { getEmployeesByTenant } from "@/repos/employeeRepo";
import { getWorkCalendar } from "@/services/workCalendar";
import type { WorkCalendar } from "@/services/swissCalendar";
import { addDays, isWeekend } from "@/services/holidayService";
import { netMinutesForEntry, netMinutesForRunningEntry } from "@/services/overtimeService";
import type { ApiResponse } from "@/types/api";
import type { TimeEntry } from "@/types/database";
import { z } from "zod";
import { scheduledEmployeeMinutesForDate } from "@/services/workScheduleService";
import { employeeScheduleForDate, scheduleHours } from "@/types/work-schedule";
import { employmentStartDate } from "@/services/overtimeService";

/** Per-day cell in the weekly report. */
export interface DayCell {
  date: string;
  dayName: string;
  isWeekend: boolean;
  isHoliday: boolean;
  isHalfDay?: boolean;
  holidayName: string | null;
  netMinutes: number | null; // null = no entry, -1 = holiday
}

/** Per-employee row in the weekly report. */
export interface EmployeeWeekRow {
  employeeId: string;
  firstName: string;
  lastName: string;
  bundesland: string | null;
  targetHoursWeek: number;
  days: DayCell[];
  totalNetMinutes: number;
  targetMinutes: number;
  overtimeMinutes: number;
  weeklyLimitMinutes?: number;
}

export interface WeeklyReportResponse {
  weekStart: string;
  weekEnd: string;
  employees: EmployeeWeekRow[];
}

const DAY_NAMES = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

/** Get day of week from YYYY-MM-DD without new Date(). */
function getDayOfWeek(dateStr: string): number {
  const ms = Date.parse(dateStr + "T12:00:00Z");
  if (isNaN(ms)) return 0;
  const daysSinceEpoch = Math.floor(ms / 86_400_000);
  return (daysSinceEpoch + 4) % 7;
}

const querySchema = z.object({
  weekStart: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const authResult = await getEmployeeFromAuth(supabase);

    if (!authResult.data) {
      return NextResponse.json<ApiResponse<WeeklyReportResponse>>(
        { data: null, error: authResult.error },
        { status: 401 },
      );
    }

    const { tenantId, role } = authResult.data;

    if (role === "employee") {
      return NextResponse.json<ApiResponse<WeeklyReportResponse>>(
        { data: null, error: "Keine Berechtigung." },
        { status: 403 },
      );
    }

    // Parse weekStart
    const { searchParams } = new URL(request.url);
    const weekStartParam = searchParams.get("weekStart");

    if (!weekStartParam) {
      return NextResponse.json<ApiResponse<WeeklyReportResponse>>(
        { data: null, error: "weekStart ist erforderlich." },
        { status: 400 },
      );
    }

    const parsed = querySchema.safeParse({ weekStart: weekStartParam });
    if (!parsed.success) {
      return NextResponse.json<ApiResponse<WeeklyReportResponse>>(
        { data: null, error: "Ungültiges Datumsformat." },
        { status: 400 },
      );
    }

    const weekStart = weekStartParam;
    const weekEnd = addDays(weekStart, 6);
    const nowIso = getNowIso();
    const todayDate = getTodayDate();

    // Fetch employees
    const employees = await getEmployeesByTenant(supabase, tenantId);

    // Fetch all time entries for the tenant in this week
    const { data: rawEntries } = await supabase
      .from("time_entries")
      .select("*")
      .eq("tenant_id", tenantId)
      .gte("date", weekStart)
      .lte("date", weekEnd)
      .is("deleted_at", null);

    const entries = (rawEntries ?? []) as TimeEntry[];

    // Build employee rows
    const employeeRows: EmployeeWeekRow[] = [];

    const swiss = employees.some((employee) => isCanton(employee.bundesland));
    const pauseStarts = swiss ? await getPauseStarts(supabase, tenantId,
      entries.filter((entry) => entry.status === "paused").map((entry) => entry.id),
    ) : undefined;
    const [leaves, sicknesses] = swiss
      ? await Promise.all([
        getApprovedLeavesForTenant(supabase, tenantId, weekStart, weekEnd),
        getActiveSickForTenant(supabase, tenantId, weekStart, weekEnd),
      ]) : [[], []];
    const calendars = new Map<string, WorkCalendar>();
    for (const emp of employees) {
      const employeeStart = employmentStartDate(emp);
      // Get holidays for employee's bundesland
      const empBundesland = emp.bundesland ?? "berlin";
      const holidayMap = calendars.get(empBundesland)
        ?? await getWorkCalendar(supabase, tenantId, empBundesland, weekStart, weekEnd);
      calendars.set(empBundesland, holidayMap);

      // Get entries for this employee
      const empEntries = entries.filter(
        (e) => e.employee_id === emp.id,
      );

      // Build day cells
      const days: DayCell[] = [];
      let totalNet = 0;
      let targetMinutes = 0;

      for (let i = 0; i < 7; i++) {
        const date = addDays(weekStart, i);
        const weekend = isWeekend(date);
        // Preserve the German report's weekend priority and weekday holiday marker.
        const holiday = holidayMap.has(date) && (!weekend || !!holidayMap.rules);
        const halfDay = holidayMap.halfDays?.get(date);
        const holidayName = holidayMap.get(date) ?? (halfDay ? halfDay + " (halber Tag)" : null);
        const dayOfWeek = getDayOfWeek(date);

        const absent = absenceTypeOnDate(emp.id, date, { leaves, sicknesses });
        if (!holidayMap.has(date) && !absent && date >= employeeStart && date <= todayDate) {
          targetMinutes += scheduledEmployeeMinutesForDate(emp, date, holidayMap.halfDays);
        }

        const dayEntries = holiday && !holidayMap.rules
          ? []
          : empEntries.filter((e) => e.date === date);

        // Calculate net minutes for the day
        let dayNet = 0;
        let hasEntries = false;

        for (const entry of dayEntries) {
          hasEntries = true;
          if (entry.clock_out) {
            dayNet += netMinutesForEntry(entry);
          } else if (entry.status === "running") {
            dayNet += netMinutesForRunningEntry(entry, nowIso);
          } else if (entry.status === "paused" && pauseStarts?.has(entry.id)) {
            dayNet += netMinutesForRunningEntry(entry, pauseStarts.get(entry.id)!);
          }
        }

        totalNet += dayNet;

        days.push({
          date,
          dayName: DAY_NAMES[dayOfWeek],
          isWeekend: weekend,
          isHoliday: holiday || !!halfDay,
          isHalfDay: halfDay ? true : undefined,
          holidayName: holiday || halfDay ? holidayName : null,
          netMinutes: hasEntries ? dayNet : holiday ? -1 : null,
        });
      }

      employeeRows.push({
        employeeId: emp.id,
        firstName: emp.first_name,
        lastName: emp.last_name,
        bundesland: emp.bundesland,
        targetHoursWeek: scheduleHours(employeeScheduleForDate(emp, weekStart)),
        days,
        totalNetMinutes: totalNet,
        targetMinutes,
        overtimeMinutes: totalNet - targetMinutes,
        weeklyLimitMinutes: holidayMap.rules
          ? swissWeek(emp, weekStart, holidayMap.rules, holidayMap.statutory, holidayMap.halfDays).limitMinutes : undefined,
      });
    }

    const response: WeeklyReportResponse = {
      weekStart,
      weekEnd,
      employees: employeeRows,
    };

    return NextResponse.json<ApiResponse<WeeklyReportResponse>>(
      { data: response, error: null },
      { status: 200 },
    );
  } catch (error) {
    console.error("Weekly report error:", error);
    return NextResponse.json<ApiResponse<WeeklyReportResponse>>(
      { data: null, error: "Ein unerwarteter Fehler ist aufgetreten." },
      { status: 500 },
    );
  }
}
