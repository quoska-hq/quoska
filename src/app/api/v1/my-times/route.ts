/**
 * GET /api/v1/my-times?startDate=YYYY-MM-DD&endDate=YYYY-MM-DD
 *
 * Employee self-service: time entries with overtime calculation
 * for a given date range. Holiday-aware target hours.
 */

import { getActiveBreak, getCompletedBreaksForEntries } from "@/repos/breakSessionRepo";
import { isShortInterruption } from "@/config/break-policy";
import { NextResponse } from "next/server";
import { createClient } from "@/config/supabase/server";
import { getNowIso, getTodayDate } from "@/config/server/timestamps";
import { getEmployeeFromAuth } from "@/services/timeEntryService";
import { getTimeEntriesByDateRange, getTimeEntriesThroughDate, getActiveEntry } from "@/repos/timeEntryRepo";
import { getEmployeeAbsenceDates } from "@/services/absenceService";
import { getWorkCalendar } from "@/services/workCalendar";
import type { WorkCalendar } from "@/services/swissCalendar";
import {
  addDays,
  getWeekMonday,
  getWeekSunday,
} from "@/services/holidayService";
import {
  employmentStartDate,
  calculateRunningOvertimeBalance,
  netMinutesForEntry,
  netMinutesForRunningEntry,
  formatOvertime,
} from "@/services/overtimeService";
import type { ApiResponse } from "@/types/api";
import type { BreakSession, TimeEntry } from "@/types/database";
import { weekQuerySchema } from "@/types/holiday";
import {
  calculateEmployeeScheduleTargetMinutesForRange,
  scheduledEmployeeMinutesForDate,
} from "@/services/workScheduleService";

export interface TimeEntryWithNet extends TimeEntry {
  netMinutes: number;
  shortInterruptions?: BreakSession[];
}

export interface WeekOvertimeSummary {
  weekStart: string;
  weekEnd: string;
  workedMinutes: number;
  targetMinutes: number;
  overtimeMinutes: number;
  overtimeDisplay: string;
}

export interface MyTimesResponse {
  entries: TimeEntryWithNet[];
  weeklySummaries: WeekOvertimeSummary[];
  cumulativeOvertimeMinutes: number;
  dailyTargets: Record<string, number>;
  initialOvertimeMinutes: number;
}

export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const authResult = await getEmployeeFromAuth(supabase);

    if (!authResult.data) {
      return NextResponse.json<ApiResponse<MyTimesResponse>>(
        { data: null, error: authResult.error },
        { status: 401 },
      );
    }

    const { tenantId, employeeId } = authResult.data;

    // Parse and validate query params
    const { searchParams } = new URL(request.url);
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");

    if (!startDate || !endDate) {
      return NextResponse.json<ApiResponse<MyTimesResponse>>(
        { data: null, error: "startDate und endDate sind erforderlich." },
        { status: 400 },
      );
    }

    const parsed = weekQuerySchema.safeParse({
      weekStart: startDate,
      weekEnd: endDate,
    });
    if (!parsed.success) {
      return NextResponse.json<ApiResponse<MyTimesResponse>>(
        { data: null, error: "Ungültiges Datumsformat." },
        { status: 400 },
      );
    }

    const nowIso = getNowIso();
    const todayDate = getTodayDate();

    // Get employee config
    const { data: employee } = await supabase
      .from("employees")
      .select("bundesland, target_hours_week, work_schedule, work_schedule_history, employment_start_date, initial_overtime_minutes, created_at")
      .eq("id", employeeId)
      .is("deleted_at", null)
      .single();

    const bundesland = employee?.bundesland ?? "berlin";
    const employeeStart = employee
      ? employmentStartDate(employee)
      : startDate;
    const hasBalancePeriod = employeeStart <= todayDate;

    // Fetch data in parallel
    const [entries, activeEntry, holidayMap, balanceEntries, balanceHolidayMap, absenceDates] = await Promise.all([
      getTimeEntriesByDateRange(supabase, tenantId, employeeId, startDate, endDate),
      getActiveEntry(supabase, tenantId, employeeId),
      getWorkCalendar(supabase, tenantId, bundesland, startDate, endDate),
      getTimeEntriesThroughDate(supabase, tenantId, employeeId, todayDate),
      hasBalancePeriod
        ? getWorkCalendar(supabase, tenantId, bundesland, employeeStart, todayDate)
        : Promise.resolve<WorkCalendar>(new Map()),
      getEmployeeAbsenceDates(supabase, tenantId, employeeId,
        startDate < employeeStart ? startDate : employeeStart, todayDate),
    ]);

    const pausedSince = holidayMap.rules && activeEntry?.status === "paused"
      ? (await getActiveBreak(supabase, tenantId, activeEntry.id))?.break_start : undefined;
    const workUntil = pausedSince ?? nowIso;
    const excludedDates = new Set([...holidayMap.keys(), ...absenceDates]);
    const balanceExcludedDates = new Set([...balanceHolidayMap.keys(), ...absenceDates]);

    const shortInterruptions = (await getCompletedBreaksForEntries(
      supabase, tenantId, entries.map((entry) => entry.id),
    )).filter(isShortInterruption);

    // Add net minutes to each entry
    const entriesWithNet: TimeEntryWithNet[] = entries.map((entry) => ({
      ...entry,
      shortInterruptions: shortInterruptions.filter((session) => session.time_entry_id === entry.id),
      netMinutes: entry.clock_out
        ? netMinutesForEntry(entry)
        : netMinutesForRunningEntry(entry, workUntil),
    }));

    // Group entries by week and calculate overtime per week
    const weekGroups = groupEntriesByWeek(entries, activeEntry, startDate, endDate);
    const weeklySummaries: WeekOvertimeSummary[] = [];

    for (const [weekMonday, weekEntries] of weekGroups) {
      const weekSunday = getWeekSunday(weekMonday);
      const targetStart = [weekMonday, startDate, employeeStart].sort().at(-1)!;
      const targetEnd = [weekSunday, endDate, todayDate].sort()[0]!;
      const targetMin = calculateEmployeeScheduleTargetMinutesForRange(
        targetStart,
        targetEnd,
        excludedDates,
        employee,
        holidayMap.halfDays,
      );

      let workedMinutes = weekEntries
        .filter((e) => e.status === "completed" && e.clock_out)
        .reduce((sum, e) => sum + netMinutesForEntry(e), 0);

      if (
        activeEntry &&
        getWeekMonday(activeEntry.date) === weekMonday
      ) {
        workedMinutes += netMinutesForRunningEntry(activeEntry, workUntil);
      }

      const overtime = workedMinutes - targetMin;

      weeklySummaries.push({
        weekStart: weekMonday,
        weekEnd: weekSunday,
        workedMinutes,
        targetMinutes: targetMin,
        overtimeMinutes: overtime,
        overtimeDisplay: formatOvertime(overtime),
      });
    }

    const balanceTargetMinutes = hasBalancePeriod
      ? calculateEmployeeScheduleTargetMinutesForRange(
          employeeStart,
          todayDate,
          balanceExcludedDates,
          employee,
          balanceHolidayMap.halfDays,
        )
      : 0;
    const cumulativeOvertimeMinutes = calculateRunningOvertimeBalance(
      balanceEntries,
      balanceTargetMinutes,
      employee?.initial_overtime_minutes ?? 0,
      workUntil,
    );

    const dailyTargets: Record<string, number> = {};
    for (let date = startDate; date <= endDate; date = addDays(date, 1)) {
      dailyTargets[date] = date < employeeStart || date > todayDate || excludedDates.has(date)
        ? 0
        : scheduledEmployeeMinutesForDate(employee, date, holidayMap.halfDays);
    }

    const response: MyTimesResponse = {
      entries: entriesWithNet,
      weeklySummaries,
      cumulativeOvertimeMinutes,
      dailyTargets,
      initialOvertimeMinutes: employee?.initial_overtime_minutes ?? 0,
    };

    return NextResponse.json<ApiResponse<MyTimesResponse>>(
      { data: response, error: null },
      { status: 200 },
    );
  } catch (error) {
    console.error("My times error:", error);
    return NextResponse.json<ApiResponse<MyTimesResponse>>(
      { data: null, error: "Ein unerwarteter Fehler ist aufgetreten." },
      { status: 500 },
    );
  }
}

/** Group entries by ISO week (Monday key). */
function groupEntriesByWeek(
  entries: TimeEntry[],
  activeEntry: TimeEntry | null,
  startDate: string,
  endDate: string,
): Map<string, TimeEntry[]> {
  const weekMap = new Map<string, TimeEntry[]>();

  for (
    let week = getWeekMonday(startDate);
    week <= endDate;
    week = addDays(week, 7)
  ) {
    weekMap.set(week, []);
  }

  for (const entry of entries) {
    const key = getWeekMonday(entry.date);
    if (!weekMap.has(key)) weekMap.set(key, []);
    weekMap.get(key)!.push(entry);
  }

  if (activeEntry && activeEntry.date >= startDate && activeEntry.date <= endDate) {
    const key = getWeekMonday(activeEntry.date);
    if (!weekMap.has(key)) weekMap.set(key, []);
  }

  return weekMap;
}
