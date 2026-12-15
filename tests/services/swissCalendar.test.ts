import { describe, expect, it } from "vitest";
import { CANTONS, defaultSwissRules, swissRulesSchema, type Canton, type SwissArea } from "@/types/region";
import { setupCompanySchema } from "@/types/setup";
import { swissCalendar } from "@/services/swissCalendar";
import { calculateEmployeeScheduleTargetMinutesForRange } from "@/services/workScheduleService";
import { DEFAULT_WORK_SCHEDULE } from "@/types/work-schedule";
import { swissBreakMinutes, swissCompliance, swissWeek } from "@/services/swissWorkingTime";
import { calculateCutoffDate } from "@/services/retentionService";
import { entriesToExportRows, generateCSV } from "@/services/exportService";
import type { TimeEntry } from "@/types/database";

const canton = "CH-ZH";
const rules = swissRulesSchema.parse({
  days: [
    { date: "2027-04-19", name: "Sechseläuten", kind: "half" },
    { date: "2027-04-20", name: "Firma", kind: "full" },
    { date: "2027-01-01", name: "Doppelt", kind: "half" },
  ],
});
const calendar = swissCalendar(canton, rules, "2027-01-01", "2027-12-31");

describe("country and calendar isolation", () => {
  it.each([
    [undefined, "berlin", true], ["DE", "bayern", true], ["DE", canton, false],
    ["CH", "berlin", false], ["CH", "CH-XX", false], ["CH", canton, true],
    ["CH", "CH-BE", true], ["AT", "berlin", false], [undefined, canton, false],
  ])("validates %s and %s", (country, bundesland, valid) => {
    expect(setupCompanySchema.safeParse({ companyName: "Test", country, bundesland }).success).toBe(valid);
  });
  it("rejects oversized calendars before reading individual days", () => {
    const days = new Array(501);
    Object.defineProperty(days, 0, { get() { throw new Error("Unexpected day access"); } });
    expect(swissRulesSchema.safeParse({ days }).success).toBe(false);
  });
  it("rejects duplicate or invalid dates", () => {
    expect(swissRulesSchema.safeParse({ days: [...rules.days, rules.days[0]] }).success).toBe(false);
    expect(swissRulesSchema.safeParse({ days: [{ ...rules.days[0], date: "2027-02-29" }] }).success).toBe(false);
  });
  it("matches the Zurich statutory calendar and keeps optional days separate", () => {
    expect([...calendar.statutory].sort()).toEqual([
      "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-01", "2027-05-06",
      "2027-05-17", "2027-08-01", "2027-12-25", "2027-12-26",
    ]);
    expect(calendar.has("2027-10-03")).toBe(false);
    expect(calendar.has("2027-01-02")).toBe(false);
    expect(calendar.halfDays.size).toBe(1);
    expect(calendar.get("2027-01-01")).toBe("Neujahr");
    expect(calendar.statutory.has("2027-04-20")).toBe(false);
    expect(swissCalendar(canton, defaultSwissRules, "2026-12-26", "2027-01-01").size).toBe(2);
  });
  it("isolates custom calendars and does not apply Zurich rules to other cantons", () => {
    const other = swissCalendar("CH-BE", defaultSwissRules, "2027-01-01", "2027-12-31");
    expect(other.get("2027-08-01")).toBe("Bundesfeiertag");
    expect(other.get("2027-01-02")).toBe("Berchtoldstag");
    expect(other.has("2027-05-01")).toBe(false);
    expect(other.halfDays.size).toBe(0);
    expect(swissCalendar(canton, defaultSwissRules, "2027-04-19", "2027-04-20").size).toBe(0);
  });
  it.each(Object.keys(CANTONS) as Canton[])("includes shared holidays in %s without German holidays", (code) => {
    const holidays = swissCalendar(code, defaultSwissRules, "2027-01-01", "2027-12-31");
    for (const date of ["2027-01-01", "2027-05-06", "2027-08-01", "2027-12-25"]) {
      expect(holidays.statutory.has(date)).toBe(true);
    }
    expect(holidays.statutory.size).toBeLessThanOrEqual(9);
    expect(holidays.has("2027-10-03")).toBe(false);
  });
  const forRegion = (region: Canton, area?: SwissArea) =>
    swissCalendar(region, { ...defaultSwissRules, area }, "2026-01-01", "2027-12-31");
  it("computes movable and conditional holidays across years", () => {
    expect(forRegion("CH-GL").get("2026-04-09")).toBe("Näfelser Fahrt");
    expect(forRegion("CH-GL").get("2027-04-01")).toBe("Näfelser Fahrt");
    expect(forRegion("CH-GE").get("2026-09-10")).toBe("Genfer Bettag");
    expect(forRegion("CH-VD").get("2026-09-21")).toBe("Bettagsmontag");
    expect(forRegion("CH-AR").has("2026-12-26")).toBe(false);
    expect(forRegion("CH-AI").has("2027-12-26")).toBe(true);
    expect(forRegion("CH-NE").has("2026-01-02")).toBe(false);
    expect(swissCalendar("CH-NE", defaultSwissRules, "2023-01-02", "2023-01-02").size).toBe(1);
    expect(forRegion("CH-TI").has("2026-04-03")).toBe(false);
  });
  it("limits local variants to the selected place of work", () => {
    expect(forRegion("CH-AG", "CH-AG-aarau").has("2027-01-02")).toBe(true);
    expect(forRegion("CH-AG", "CH-AG-baden").has("2027-01-02")).toBe(false);
    expect(forRegion("CH-NE", "CH-NE-landeron").get("2026-06-04")).toBe("Fronleichnam");
    expect(forRegion("CH-FR", "CH-FR-catholic").has("2027-11-01")).toBe(true);
    expect(forRegion("CH-FR", "CH-FR-reformed").has("2027-11-01")).toBe(false);
    expect(setupCompanySchema.safeParse({
      country: "CH", bundesland: "CH-ZH", companyName: "Team", swissRules: { area: "CH-AG-aarau" },
    }).success).toBe(false);
  });
  it("applies Solothurn's public half day once", () => {
    const so = forRegion("CH-SO", "CH-SO-bucheggberg");
    expect(so.halfDays.get("2026-05-01")).toBe("Tag der Arbeit");
    expect(so.has("2026-05-01")).toBe(false);
    expect(so.has("2026-08-15")).toBe(false);
    expect(forRegion("CH-SO", "CH-SO-other").has("2026-08-15")).toBe(true);
    expect(swissWeek(employee, "2026-04-27", rules, so.statutory, so.halfDays).limitMinutes).toBe(2430);
  });
  it("credits only planned minutes, once per date, including part time and leave", () => {
    const employee = { work_schedule: { ...DEFAULT_WORK_SCHEDULE, monday: 300, wednesday: 0 } };
    const target = (absence: string[]) => calculateEmployeeScheduleTargetMinutesForRange(
      "2027-04-19", "2027-04-21", new Set([...calendar.keys(), ...absence]), employee, calendar.halfDays,
    );
    expect(target([])).toBe(150);
    expect(target(["2027-04-19"])).toBe(0);
  });
  it("keeps the entire Swiss record year for at least five additional years", () => {
    expect(calculateCutoffDate("2031-12-31T23:59:59Z", "CH")).toBe("2026-01-01");
    expect(calculateCutoffDate("2032-01-01T00:00:00Z", "CH")).toBe("2027-01-01");
    expect(calculateCutoffDate("2032-01-01T00:00:00Z", "DE")).toBe("2030-01-01");
  });
});

const employee = { work_schedule: DEFAULT_WORK_SCHEDULE };
const active: TimeEntry = {
  id: "time", employee_id: "e", tenant_id: "t", date: "2027-04-19", status: "running",
  clock_in: "2027-04-19T07:00:00Z", clock_out: null, break_minutes: 0,
  notes: null, created_at: "", updated_at: "", deleted_at: null,
};
const week = swissWeek(employee, "2027-04-19", rules, calendar.statutory);
describe("Swiss clock and proof of breaks", () => {
  it.each([[330, 0], [331, 15], [420, 15], [421, 30], [540, 30], [541, 60]])(
    "applies strict thresholds to %i worked minutes", (minutes, required) => {
      expect(swissBreakMinutes(minutes)).toBe(required);
    },
  );
  it("adjusts only for statutory days falling on a scheduled workday", () => {
    expect(week.limitMinutes).toBe(2700);
    expect(swissWeek(employee, "2027-03-22", rules, calendar.statutory).limitMinutes).toBe(2160);
    expect(swissWeek(employee, "2027-04-26", rules, calendar.statutory).limitMinutes).toBe(2700);
    const uneven = { work_schedule: { ...DEFAULT_WORK_SCHEDULE, friday: 240 } };
    expect(swissWeek(uneven, "2027-03-22", rules, calendar.statutory).limitMinutes).toBe(2400);
  });
  it("counts the day across project changes and freezes work during an ongoing pause", () => {
    const before: TimeEntry = { ...active, id: "first", clock_in: "2027-04-19T05:00:00Z", clock_out: active.clock_in, status: "completed" };
    const status = swissCompliance({
      activeEntry: { ...active, status: "paused" }, pausedSince: "2027-04-19T11:00:00Z",
      weekEntries: [before], lastCompletedEntry: before, nowIso: "2027-04-19T11:40:00Z",
    }, week);
    expect(status.weekMinutes).toBe(360);
    expect(status.workMinutesToday).toBe(360);
    expect(status.warnings).toEqual([]);
  });
  it("flags a short overnight rest, a long span and a weekly excess separately", () => {
    const prior: TimeEntry = { ...active, id: "yesterday", date: "2027-04-18",
      clock_in: "2027-04-18T16:00:00Z", clock_out: "2027-04-18T21:00:00Z", status: "completed" };
    const status = swissCompliance({
      activeEntry: active, lastCompletedEntry: prior, weekEntries: [], nowIso: "2027-04-19T21:00:00Z",
    }, { ...week, limitMinutes: 800 });
    expect(status.warnings.map((w) => w.category)).toEqual(["break", "daily_limit", "rest_period", "weekly_limit"]);
  });
  it("uses the flexitime average and produces no German rule references", () => {
    const flex = swissWeek(employee, active.date, { ...rules, flexitime: true, weeklyLimit: 50 });
    expect(flex.limitMinutes).toBe(3000);
    const status = swissCompliance({
      activeEntry: active, weekEntries: [], lastCompletedEntry: null, nowIso: "2027-04-19T13:00:00Z",
    }, flex);
    expect(status.warnings[0].message).toContain("30 Minuten");
    expect(status.warnings[0].lawRef).toContain("ArG");
  });
  it("shows recorded break times and flags missing evidence without guessing", () => {
    const row = { ...active, employee_first_name: "Test", employee_last_name: "Team", break_minutes: 30,
      clock_out: "2027-04-19T15:00:00Z" };
    const periods = [{ id: "b", tenant_id: "t", time_entry_id: active.id, created_at: "", updated_at: "",
      break_start: "2027-04-19T10:00:00Z", break_end: "2027-04-19T10:30:00Z", duration_minutes: 30 }];
    expect(generateCSV(entriesToExportRows([row], periods), true)).toContain("12:00–12:30");
    expect(generateCSV(entriesToExportRows([row], []), true)).toContain("Pausenzeiten prüfen");
    expect(generateCSV(entriesToExportRows([row]))).not.toContain("Pausenzeiten");
  });
});
