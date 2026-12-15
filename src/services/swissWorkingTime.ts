import { addDays, getWeekMonday } from "@/services/holidayService";
import { scheduledEmployeeMinutesForDate } from "@/services/workScheduleService";
import type { EmployeeWorkSchedule } from "@/types/work-schedule";
import type { ComplianceStatus, ComplianceWarning } from "@/types/compliance";
import type { TimeEntry } from "@/types/database";
import type { SwissRules } from "@/types/region";

export interface SwissWeek {
  limitMinutes: number;
  averageDayMinutes: number | null;
  statutory: ReadonlySet<string>;
}

/** Art. 23 ArGV 1. Reduce by the scheduled share, including uneven part-time weeks. */
export function swissWeek(
  employee: EmployeeWorkSchedule | null, monday: string, rules: SwissRules,
  statutory: ReadonlySet<string> = new Set(),
  halfDays?: ReadonlyMap<string, string>,
): SwissWeek {
  let total = 0, days = 0, lost = 0;
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    const minutes = scheduledEmployeeMinutesForDate(employee, date);
    total += minutes;
    if (minutes > 0) days++;
    if (statutory.has(date)) lost += halfDays?.has(date) ? minutes / 2 : minutes;
  }
  return {
    limitMinutes: Math.round(rules.weeklyLimit * 60 * (total ? (total - lost) / total : 1)),
    averageDayMinutes: rules.flexitime && days ? total / days : null,
    statutory,
  };
}

/** Art. 15 ArG. Limits are strict and apply to working time, not gross attendance. */
export function swissBreakMinutes(minutes: number) {
  if (minutes > 540) return 60;
  if (minutes > 420) return 30;
  if (minutes > 330) return 15;
  return 0;
}

export interface SwissStatusInput {
  activeEntry: TimeEntry | null;
  weekEntries: TimeEntry[];
  lastCompletedEntry: TimeEntry | null;
  nowIso: string;
  pausedSince?: string;
}

export function swissCompliance(input: SwissStatusInput, week: SwissWeek): ComplianceStatus {
  const { activeEntry: active, lastCompletedEntry: previous, weekEntries, nowIso } = input;
  const warnings: ComplianceWarning[] = [];
  const minimumBreak = 15; // minutes after more than 5½ hours
  let workMinutesToday = 0, breakMinutesToday = 0, weekMinutes = 0;
  const elapsed = (start: string, end: string) => Math.max(0, Math.floor((Date.parse(end) - Date.parse(start)) / 60000));
  const finished = weekEntries.filter((entry) => !!entry.clock_out);
  let first = active?.clock_session_started_at ?? active?.clock_in;
  for (const entry of active ? [...finished, active] : finished) {
    const end = entry.clock_out ?? (entry.status === "paused" ? input.pausedSince : null) ?? nowIso;
    const net = Math.max(0, elapsed(entry.clock_in, end) - entry.break_minutes);
    weekMinutes += net;
    if (active && entry.date === active.date) {
      if (!first || Date.parse(entry.clock_in) < Date.parse(first)) first = entry.clock_in;
      workMinutesToday += net;
      breakMinutesToday += entry.break_minutes;
    }
  }

  if (active && first) {
    const required = swissBreakMinutes(week.averageDayMinutes ?? workMinutesToday);
    if (active.status !== "paused" && workMinutesToday > 330 && breakMinutesToday < Math.max(minimumBreak, required)) {
      warnings.push({ level: "warning", category: "break", lawRef: "Art. 15 ArG",
        message: `Bitte prüfe deine Pausen. Heute sind ${breakMinutesToday} von mindestens ${Math.max(minimumBreak, required)} Minuten erfasst.` });
    }
    if (elapsed(first, nowIso) >= 840) {
      warnings.push({ level: "warning", category: "daily_limit", lawRef: "Art. 10 ArG",
        message: "Das Zeitfenster von 14 Stunden inklusive Pausen ist erreicht." });
    }
    if (previous?.clock_out && previous.date !== active.date && elapsed(previous.clock_out, first) < 660) {
      warnings.push({ level: "warning", category: "rest_period", lawRef: "Art. 15a ArG",
        message: "Weniger als 11 Stunden Ruhezeit. Bitte prüfe die zulässigen Ausnahmen." });
    }
    if (week.statutory.has(active.date) || active.date === addDays(getWeekMonday(active.date), 6)) {
      warnings.push({ level: "info", category: "daily_limit", lawRef: "Art. 18–20a ArG",
        message: "Sonn- oder Feiertagsarbeit. Bitte Bewilligung, Ausnahmen und Ausgleich prüfen." });
    }
  }
  if (weekMinutes > week.limitMinutes) {
    warnings.push({ level: "warning", category: "weekly_limit", lawRef: "Art. 9 ArG / Art. 23 ArGV 1",
      message: `Wöchentliche Höchstarbeitszeit um ${weekMinutes - week.limitMinutes} Minuten überschritten. Bitte Überzeit prüfen.` });
  }
  return { warnings, workMinutesToday, breakMinutesToday, weekMinutes };
}
