import { swissPublicHolidays } from "@/services/swissPublicHolidays";
import type { Canton, SwissRules } from "@/types/region";

// These local occasions are optional for private employers. Store the chosen
// dates explicitly, since the city may move the event in a particular year.
export const zurichOccasions: SwissRules["days"] = [
  { date: "2026-01-02", name: "Berchtoldstag", kind: "full" },
  { date: "2026-04-20", name: "Sechseläuten", kind: "half" },
  { date: "2026-09-14", name: "Knabenschiessen", kind: "half" },
  { date: "2026-12-24", name: "Heiligabend", kind: "half" },
  { date: "2027-01-02", name: "Berchtoldstag", kind: "full" },
  { date: "2027-04-19", name: "Sechseläuten", kind: "half" },
  { date: "2027-09-13", name: "Knabenschiessen", kind: "half" },
  { date: "2027-12-24", name: "Heiligabend", kind: "half" },
];

// Existing Map consumers skip only completely free days. Partial days are
// credited separately and never count as a second absence.
export interface WorkCalendar extends ReadonlyMap<string, string> {
  rules?: SwissRules;
  halfDays?: ReadonlyMap<string, string>;
  statutory?: ReadonlySet<string>;
}

export function swissCalendar(canton: Canton, rules: SwissRules, from: string, to: string) {
  const full = new Map<string, string>();
  const statutory = new Set<string>();
  const halfDays = new Map<string, string>();
  function add(date: string, name: string, half = false) {
    if (date < from || date > to) return;
    statutory.add(date);
    (half ? halfDays : full).set(date, name);
  }
  for (let year = Number(from.slice(0, 4)); year <= Number(to.slice(0, 4)); year++) {
    for (const { date, name, half } of swissPublicHolidays(year, canton, rules.area)) {
      add(date, name, half);
    }
  }
  for (const { date, name, kind } of rules.days) {
    if (date < from || date > to || statutory.has(date)) continue;
    if (kind === "statutory") add(date, name);
    else if (kind === "half") halfDays.set(date, name);
    else full.set(date, name);
  }
  return Object.assign(full, { halfDays, statutory, rules });
}
