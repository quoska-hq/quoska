"use client";

import { useEffect, useState } from "react";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { de } from "date-fns/locale/de";
import { addMonths, format, startOfMonth, endOfMonth } from "date-fns";
import { ChevronLeft, ChevronRight, LoaderCircle, List, CalendarDays } from "lucide-react";
import { AbsenceDayDialog, AbsenceMonthList, displayName } from "@/components/absence-names";
import { AbsenceDayCell } from "@/components/absence-day-cell";
import type { CalendarAbsence as AbsenceEntry } from "@/types/absence";
import type { ApiResponse } from "@/types/api";
import { Calendar } from "@/components/ui/calendar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function getAbsenceCalendarQuery(month: Date) {
  const monthStart = format(startOfMonth(month), "yyyy-MM-dd");
  const monthEnd = format(endOfMonth(month), "yyyy-MM-dd");

  return {
    queryKey: ["absenceCalendar", monthStart, monthEnd] as const,
    queryFn: async (): Promise<AbsenceEntry[]> => {
      const res = await fetch(
        `/api/v1/absence-calendar?start_date=${monthStart}&end_date=${monthEnd}`,
      );
      const json: ApiResponse<AbsenceEntry[]> = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Kalender konnte nicht geladen werden");
      return json.data ?? [];
    },
  };
}

export function AbsenceCalendar() {
  // eslint-disable-next-line @quoska/legal/no-client-timestamps -- display-only date for calendar
  const [month, setMonth] = useState<Date>(new Date());
  const [list, setList] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const queryClient = useQueryClient();

  const monthLabel = format(month, "MMMM yyyy", { locale: de });

  const { data: absences, isLoading, isFetching, isError } = useQuery({
    ...getAbsenceCalendarQuery(month),
    placeholderData: keepPreviousData,
  });

  useEffect(() => {
    for (const offset of [-1, 1]) {
      void queryClient.prefetchQuery(
        getAbsenceCalendarQuery(addMonths(month, offset)),
      );
    }
  }, [month, queryClient]);

  const monthKey = format(month, "yyyy-MM");
  const byDate = new Map<string, AbsenceEntry[]>();
  for (const entry of absences ?? []) {
    if (entry.date.slice(0, 7) !== monthKey) continue;
    const rows = byDate.get(entry.date) ?? [];
    rows.push(entry);
    byDate.set(entry.date, rows);
  }
  for (const rows of byDate.values()) {
    rows.sort((a, b) => displayName(a).localeCompare(displayName(b), "de"));
  }
  const details = selected ? byDate.get(selected) : undefined;

  return (
    <Card className="py-0 overflow-hidden border-slate-900/15 bg-white shadow-none">
      <CardContent className="p-0">
        {isLoading ? (
          <div className="space-y-4 p-4 sm:p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-2">
                <Skeleton className="h-5 w-28" />
                <Skeleton className="h-4 w-52" />
              </div>
              <Skeleton className="h-9 w-20" />
            </div>
            <Skeleton className="h-80 w-full" />
          </div>
        ) : (
          <div>
            <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
              <div>
                <p className="text-sm font-semibold text-slate-900">
                  Teamkalender
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
                  {list ? "Alle Abwesenheiten des Monats nach Datum." : "Wähle einen Tag für die vollständigen Namen."}
                </p>
              </div>

              <div
                className="flex flex-wrap items-center gap-3 text-xs font-medium text-slate-600 sm:shrink-0"
                aria-label="Legende"
              >
                <div className="flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px] bg-emerald-400" />
                  <span>Urlaub</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px] bg-rose-400" />
                  <span>Krank</span>
                </div>
                <Button type="button" className="ml-auto" size="sm" variant="outline"
                  onClick={() => setList(current => !current)}>
                  {list ? <><CalendarDays /> Monatsraster</> : <><List /> Alle Namen</>}
                </Button>
              </div>
            </div>

            <div className="border-t border-slate-900/10">
              <div className="grid grid-cols-[2.25rem_1fr_2.25rem] items-center gap-2 bg-[#f8f7f3] px-3 py-2.5 sm:px-4">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9 border-slate-900/15 bg-white text-slate-700 shadow-none hover:border-slate-900/30 hover:bg-slate-900 hover:text-white"
                  aria-label="Vorheriger Monat"
                  onClick={() => setMonth((current) => addMonths(current, -1))}
                >
                  <ChevronLeft className="size-4" />
                </Button>

                <div className="flex items-center justify-center gap-2">
                  <p
                    className="text-center text-sm font-semibold capitalize tracking-[-0.01em] text-slate-900 sm:text-base"
                    role="status"
                    aria-live="polite"
                  >
                    {monthLabel}
                  </p>
                  {isFetching && !isLoading && (
                    <LoaderCircle
                      className="size-3.5 animate-spin text-slate-400"
                      aria-label="Kalenderdaten werden geladen"
                    />
                  )}
                </div>

                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-9 border-slate-900/15 bg-white text-slate-700 shadow-none hover:border-slate-900/30 hover:bg-slate-900 hover:text-white"
                  aria-label="Nächster Monat"
                  onClick={() => setMonth((current) => addMonths(current, 1))}
                >
                  <ChevronRight className="size-4" />
                </Button>
              </div>

              {isError && <p role="alert" className="p-3 text-red-700">Kalender konnte nicht geladen werden.</p>}
              {list ? (
                <AbsenceMonthList byDate={byDate} />
              ) : (
                <Calendar
                  aria-label="Abwesenheitskalender"
                  locale={de}
                  month={month}
                  onMonthChange={setMonth}
                  fixedWeeks
                  hideNavigation
                  className="w-full border-0 p-0 [--cell-radius:0]"
                  classNames={{
                    root: "w-full",
                    months: "gap-0",
                    month: "gap-0",
                    month_caption: "hidden",
                    month_grid: "w-full table-fixed border-collapse",
                    weekdays:
                      "flex w-full border-y border-slate-900/10 bg-white",
                    weekday:
                      "min-w-0 flex-1 px-1.5 py-2.5 text-left text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-slate-400 select-none sm:px-3 sm:text-[0.68rem]",
                    week: "flex w-full border-b border-slate-900/10 last:border-b-0",
                    day: "group/day relative aspect-auto min-w-0 flex-1 h-[4.5rem] p-0 text-left select-none sm:h-[5.25rem]",
                    today: "bg-transparent text-inherit",
                  }}
                  components={{
                    // Override Day (the <td> cell) instead of DayButton, because
                    // DayButton only renders in interactive mode (mode/onDayClick set).
                    Day: ({
                      day,
                      modifiers,
                      className: dayClassName,
                      ...tdProps
                    }) => (
                      <AbsenceDayCell
                        day={day}
                        modifiers={modifiers}
                        entries={byDate.get(format(day.date, "yyyy-MM-dd")) ?? []}
                        onSelect={setSelected}
                        className={dayClassName}
                        cellProps={tdProps}
                      />
                    ),
                  }}
                />
              )}
            </div>
          </div>
        )}
      </CardContent>
      {selected && details && (
        <AbsenceDayDialog date={selected} entries={details} close={() => setSelected(null)} />
      )}
    </Card>
  );
}
