"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { formatDateFullDE } from "@/config/client/date-utils";
import { cn } from "@/lib/utils";
import type { CalendarAbsence } from "@/types/absence";

export function displayName(entry: CalendarAbsence) {
  return entry.employeeName || "Name nicht verfügbar";
}

export function description(entry: CalendarAbsence) {
  return entry.type === "vacation" ? "Urlaub" : "Krank";
}

export function peopleCount(entries: CalendarAbsence[]) {
  return new Set(entries.map(entry => entry.employeeId)).size;
}

function NameGroups({ entries }: { entries: CalendarAbsence[] }) {
  // A separate group for each type keeps even a single sick day visible in a large team.
  const groups = (["sick", "vacation"] as const)
    .map(type => ({ type, rows: entries.filter(entry => entry.type === type) }))
    .filter(group => group.rows.length);
  return (
    <div className={cn("grid items-start gap-5", groups.length === 2 && "sm:grid-cols-2")}>
      {groups.map(({ type, rows }) => (
        <div key={type} className="min-w-0">
          <h4 className={cn("mb-1 flex items-center justify-between rounded-sm px-2.5 py-1.5 text-xs font-semibold",
            type === "sick" ? "bg-rose-50 text-rose-900" : "bg-emerald-50 text-emerald-900")}>
            {type === "sick" ? "Krank" : "Urlaub"}
            <span>{peopleCount(rows)}</span>
          </h4>
          <ul className="divide-y divide-slate-100">
            {rows.map((entry, index) => (
              <li key={index} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 px-2.5 py-2 text-sm">
                <span className="min-w-0 font-medium [overflow-wrap:anywhere]">{displayName(entry)}</span>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function NameFilter({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Input type="search" autoComplete="off" aria-label="Nach Namen suchen" placeholder="Nach Namen suchen"
      value={value} onChange={event => onChange(event.target.value)} />
  );
}

function matchName(query: string) {
  const needle = query.trim().toLocaleLowerCase("de");
  return (entry: CalendarAbsence) => displayName(entry).toLocaleLowerCase("de").includes(needle);
}

export function AbsenceDayDialog({ date, entries, close }: {
  date: string;
  entries: CalendarAbsence[];
  close: () => void;
}) {
  const [query, setQuery] = useState("");
  const filtered = entries.filter(matchName(query));
  const people = peopleCount(entries);
  return (
    <Dialog open onOpenChange={open => { if (!open) close(); }}>
      <DialogContent initialFocus={false} className={cn("flex max-h-[88dvh] flex-col overflow-hidden",
        entries.some(e => e.type === "sick") && entries.some(e => e.type === "vacation")
          ? "sm:max-w-3xl" : "sm:max-w-lg")}>
        <div className="space-y-1 pr-7">
          <DialogTitle className="leading-snug">Abwesenheiten am {formatDateFullDE(date)}</DialogTitle>
          <DialogDescription>
            {people === 1 ? "Eine Person ist abwesend." : `${people} Personen sind abwesend.`}
          </DialogDescription>
        </div>
        {people > 8 && <NameFilter value={query} onChange={setQuery} />}
        <div key={query} className="min-h-0 overflow-y-auto overscroll-contain" tabIndex={0} aria-label="Alle Abwesenheiten">
          {filtered.length ? <NameGroups entries={filtered} /> : <p role="status">Kein passender Name.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function AbsenceMonthList({ byDate }: { byDate: Map<string, CalendarAbsence[]> }) {
  const [query, setQuery] = useState("");
  const match = matchName(query);
  const dates = [...byDate.keys()].filter(date => byDate.get(date)?.some(match)).sort();
  return (
    <div className="border-t px-4 py-4">
      <NameFilter value={query} onChange={setQuery} />
      {dates.length === 0 && (
        <p role="status" className="py-4 text-slate-600">{query.trim() ? "Kein passender Name." : "Keine Abwesenheiten in diesem Monat."}</p>
      )}
      <div className="divide-y">
        {dates.map(date => (
          <section key={date} aria-label={formatDateFullDE(date)} className="grid gap-3 py-5 lg:grid-cols-[7rem_1fr]">
            <h3 className="pt-1 text-sm font-semibold tabular-nums">{formatDateFullDE(date)}</h3>
            <NameGroups entries={byDate.get(date)!.filter(match)} />
          </section>
        ))}
      </div>
    </div>
  );
}
