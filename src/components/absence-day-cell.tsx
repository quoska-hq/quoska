import { format } from "date-fns";
import { formatDateFullDE } from "@/config/client/date-utils";
import type { CalendarAbsence } from "@/types/absence";
import { cn } from "@/lib/utils";
import { displayName, description, peopleCount } from "@/components/absence-names";

interface AbsenceDayCellProps {
  day: { date: Date };
  modifiers: Record<string, boolean>;
  entries: CalendarAbsence[];
  onSelect: (date: string) => void;
  className?: string;
  cellProps: React.HTMLAttributes<HTMLDivElement>;
}

function previewNames(entries: CalendarAbsence[]) {
  const first = entries[0];
  const opposite = entries.find(entry => entry.type !== first.type && entry.employeeId !== first.employeeId);
  const second = opposite ?? entries.find(entry => entry.type !== first.type)
    ?? entries.find(entry => entry.employeeId !== first.employeeId) ?? entries[1];
  return second ? [first, second] : [first];
}

function nameParts(entry: CalendarAbsence) {
  const [first, ...rest] = displayName(entry).split(/\s+/);
  const last = rest.at(-1) ?? "";
  return { first, last, initials: first[0] + (last[0] ?? "") };
}

function PersonChip({ entry, entries }: { entry: CalendarAbsence; entries: CalendarAbsence[] }) {
  const { first, last, initials } = nameParts(entry);
  const similar = entries.filter(other => other.employeeId !== entry.employeeId)
    .map(nameParts).filter(name => name.initials === initials);
  const ambiguous = similar.some(name => name.first === first);
  const short = ambiguous ? `${first[0]}. ${last}` : last ? `${first} ${last[0]}.` : first;
  // Initials can coincide even when the visible names are different.
  const compact = similar.length ? (ambiguous && last ? last : first).slice(0, 3) : initials;
  return (
    <span className={cn("flex w-full items-center gap-0.5 rounded-sm px-0.5 text-[10px] font-medium leading-[18px] @[80px]:px-1 @[80px]:text-[11px]",
      entry.type === "sick" ? "bg-rose-100 text-rose-900" : "bg-emerald-50 text-emerald-900")}>
      <span className="truncate @[80px]:hidden">{compact}</span>
      <span className="hidden truncate @[80px]:block">{short}</span>
    </span>
  );
}

export function AbsenceDayCell({ day, modifiers, entries, onSelect, className, cellProps }: AbsenceDayCellProps) {
  const date = format(day.date, "yyyy-MM-dd");
  const outside = Boolean(modifiers.outside);
  const weekend = day.date.getDay() === 0 || day.date.getDay() === 6;
  const vacation = entries.some(entry => entry.type === "vacation");
  const sick = entries.some(entry => entry.type === "sick");
  const preview = outside || !entries.length ? [] : previewNames(entries);
  const count = peopleCount(entries);
  const more = count - peopleCount(preview);
  const label = preview.map(entry => displayName(entry) + " · " + description(entry)).join("\n");
  const heading = (
    <span className="flex w-full items-center justify-between text-xs font-medium tabular-nums">
      <span>{day.date.getDate()}</span>
      {modifiers.today && !outside && <span className="hidden text-[10px] font-semibold text-[#6658d3] @[100px]:block">Heute</span>}
      {more > 0 && !outside && <span className="text-[10px] font-bold text-indigo-800">+{more}</span>}
    </span>
  );
  return (
    <td {...cellProps} aria-label={formatDateFullDE(date)}
      className={cn(className, "@container border-r border-slate-900/10 last:border-r-0",
        outside && "opacity-35", weekend && !outside && "bg-slate-50",
        modifiers.today && !outside && "bg-[#f5f3ff] text-[#5548ba] shadow-[inset_0_2px_0_#6658d3]")}>
      {!preview.length ? (
        <div className="px-0.5 pt-1.5 @[80px]:px-2">{heading}</div>
      ) : (
        <button type="button" className="flex size-full min-w-0 cursor-pointer flex-col gap-0.5 px-0.5 pt-1.5 text-left hover:bg-indigo-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-indigo-600 @[80px]:px-2"
          title={label + (more ? `\n+${more} weitere · Alle anzeigen` : "")} aria-haspopup="dialog"
          aria-label={formatDateFullDE(date) + " · " + label + (more ? ` · ${more} weitere Personen. Alle anzeigen` : "")}
          onClick={() => onSelect(date)}>
          {heading}
          {preview.map((entry, index) => <PersonChip key={index} entry={entry} entries={entries} />)}
          <span className={cn("absolute inset-x-1 bottom-1 h-[3px] rounded-full @[80px]:inset-x-2 @[80px]:bottom-1.5",
            vacation && sick ? "bg-gradient-to-r from-emerald-400 to-rose-400" :
              vacation ? "bg-emerald-400" : "bg-rose-400")} />
        </button>
      )}
    </td>
  );
}
