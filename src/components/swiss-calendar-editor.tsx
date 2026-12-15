"use client";

import { useState } from "react";
import { CalendarDays, ChevronDown, Plus, X } from "lucide-react";
import { GermanDateInput } from "@/components/german-date-input";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { formatDateFullDE, getLocalToday } from "@/config/client/date-utils";
import { swissCalendar, zurichOccasions } from "@/services/swissCalendar";
import { CANTONS, swissAreas, type Canton, type SwissRules } from "@/types/region";

type Day = SwissRules["days"][number];
interface Props {
  canton: Canton;
  value: SwissRules;
  onChange?: (rules: SwissRules) => void;
  onSave?: (rules: SwissRules) => void;
  saving?: boolean;
}

const kinds = { half: "Halber Tag", full: "Ganzer Tag", statutory: "Gesetzlicher Feiertag" };
const selectStyle = "h-9 max-w-full rounded-md border bg-background px-2 text-sm";
export function SwissCalendarEditor({ canton, value, onChange, onSave, saving }: Props) {
  const [draft, setDraft] = useState(value);
  const rules = onChange ? value : draft;
  const [year, setYear] = useState(() => Number(getLocalToday().slice(0, 4)));
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [kind, setKind] = useState<Day["kind"]>("full");
  const calendar = swissCalendar(canton, { ...rules, days: [] }, year + "-01-01", year + "-12-31");
  const areas = Object.entries(swissAreas).filter(([id]) => id.startsWith(canton + "-"));
  const dates = [...calendar, ...calendar.halfDays].sort(([a], [b]) => a.localeCompare(b));
  const selected = rules.days.filter((d) => d.date.startsWith(String(year))).sort((a,b) => a.date.localeCompare(b.date));
  const exists = (day: string) => rules.days.some((d) => d.date === day);
  const duplicate = date && (exists(date) || swissCalendar(canton, rules, date, date).statutory.has(date));
  function update(patch: Partial<SwissRules>) {
    (onChange ?? setDraft)({ ...rules, ...patch });
  }
  function changeDay(day: Day, remove = false) {
    const days = rules.days.filter((item) => item.date !== day.date);
    if (!remove) days.push(day);
    update({ days });
  }
  const dirty = JSON.stringify(draft) !== JSON.stringify(value);
  return (
    <fieldset disabled={saving} className="min-w-0 space-y-3 text-sm">
      <div className="rounded-lg border bg-muted/30 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-medium"><CalendarDays className="size-4 text-brand" />{CANTONS[canton]}</span>
          <div className="flex items-center gap-1">
            <Button type="button" size="sm" variant="ghost" aria-label="Vorjahr" disabled={year <= 1970} onClick={() => setYear(year - 1)}>‹</Button>
            <span className="tabular-nums">{year}</span>
            <Button type="button" size="sm" variant="ghost" aria-label="Folgejahr" disabled={year >= 9999} onClick={() => setYear(year + 1)}>›</Button>
          </div>
        </div>
        {areas.length > 0 && (
          <label className="my-2 block space-y-1">
            <span className="block font-medium">Arbeitsort im Kanton</span>
            <select className={selectStyle + " w-full"} value={rules.area ?? ""}
              onChange={(e) => update({ area: (e.target.value || undefined) as SwissRules["area"] })}>
              <option value="">Nur kantonsweite Feiertage</option>
              {areas.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        )}
        <details className="mt-1">
          <summary className="flex cursor-pointer items-center justify-between text-xs text-muted-foreground">
            {dates.length} gesetzliche Feiertage automatisch
            <ChevronDown className="size-4" />
          </summary>
          {dates.map(([day, label]) => <p key={day} className="mt-2 flex justify-between gap-2 text-xs"><span>{label}{calendar.halfDays.has(day) && " (halber Tag)"}</span>{formatDateFullDE(day)}</p>)}
        </details>
        {areas.length > 0 && !rules.area && <p className="mt-2 text-xs font-medium">Wähle für zusätzliche lokale Feiertage den Arbeitsort aus.</p>}
      </div>
      {canton === "CH-ZH" && zurichOccasions.some((day) => day.date.startsWith(String(year)) && !exists(day.date)) && (
        <div>
          <p className="font-medium">Zusätzliche freie Tage in Zürich</p>
          <p className="mb-2 text-xs text-muted-foreground">Nur auswählen, wenn bei euch vereinbart. Jeder Termin gilt für das angezeigte Jahr.</p>
          <div className="flex flex-wrap gap-1.5">
            {zurichOccasions.filter((day) => day.date.startsWith(String(year)) && !exists(day.date)).map((day) =>
              <Button key={day.date} variant="outline" type="button" size="sm" className="h-auto whitespace-normal py-1 text-xs"
                onClick={() => changeDay(day)}><Plus className="size-3"/>{day.name} · {formatDateFullDE(day.date)}</Button>)}
          </div>
        </div>
      )}
      {selected.map((day) => (
        <div className="flex flex-wrap items-center gap-2 border-b pb-2" key={day.date}>
          <div className="min-w-28 flex-1 break-words"><span className="block text-xs text-muted-foreground">{formatDateFullDE(day.date)}</span>{day.name}</div>
          {calendar.statutory.has(day.date) && <span className="text-xs">Der gesetzliche Feiertag hat Vorrang.</span>}
          <select disabled={calendar.statutory.has(day.date)} className={selectStyle} aria-label={day.name + " Umfang"} value={day.kind} onChange={(e) => changeDay({ ...day, kind: e.target.value as Day["kind"] })}>
            {Object.entries(kinds).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <Button type="button" size="icon" variant="ghost" aria-label={day.name + " entfernen"} onClick={() => changeDay(day, true)}><X className="size-4" /></Button>
        </div>
      ))}
      <details>
        <summary className="cursor-pointer font-medium text-brand">Eigenen freien Tag hinzufügen</summary>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <GermanDateInput aria-label="Datum des freien Tages" value={date} onChange={setDate} min="1970-01-01" />
          <Input aria-label="Bezeichnung" placeholder="Bezeichnung" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
          <select className={selectStyle} aria-label="Art des freien Tages" value={kind} onChange={(e) => setKind(e.target.value as Day["kind"])}>
            {Object.entries(kinds).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
          </select>
          <Button type="button" variant="outline" disabled={!date || !name.trim() || !!duplicate || date < "1970-01-01"} onClick={() => {
            changeDay({ date, name: name.trim(), kind });
            setYear(Number(date.slice(0,4)));
            setName(""); setDate("");
          }}>Hinzufügen</Button>
        </div>
        {duplicate && <p className="mt-1 text-xs text-destructive">Dieses Datum ist bereits hinterlegt.</p>}
      </details>
      <p className="text-xs leading-relaxed text-muted-foreground">Ein halber Tag reduziert das persönliche Tagessoll um 50 %. Die Einstellung gilt für das ganze Team. Nur gesetzliche Feiertage reduzieren auch die wöchentliche Höchstarbeitszeit.</p>
      <div className="space-y-2 border-t pt-3">
        <label className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-medium">Höchstarbeitszeit pro Woche</span>
          <select className={selectStyle} value={rules.weeklyLimit} onChange={(e) => update({ weeklyLimit: Number(e.target.value) as SwissRules["weeklyLimit"] })}>
            <option value="45">45 Stunden · z. B. Büro</option><option value="50">50 Stunden</option>
          </select>
        </label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-brand" checked={rules.flexitime} onChange={(e) => update({ flexitime: e.target.checked })} />Gleitzeit mit durchschnittlichem Tagessoll</label>
        <p className="text-xs leading-relaxed text-muted-foreground">Pausenhinweise bei mehr als 5½, 7 und 9 Stunden für 15, 30 und 60 Minuten. Quoska zieht keine Pausen automatisch ab.</p>
      </div>
      {onSave && <Button type="button" disabled={!dirty || saving} onClick={() => onSave(rules)}>{saving ? "Speichern…" : "Änderungen speichern"}</Button>}
    </fieldset>
  );
}
