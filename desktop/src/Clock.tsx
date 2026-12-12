import { useEffect, useState } from "react";
import { Check, ChevronDown, Coffee, Folder, Pause, Play, Square, TimerReset } from "lucide-react";
import { formatTimeLocal, formatDateTimeDE } from "../../src/config/client/date-utils";
import type { DesktopAction, DesktopStatus } from "../../src/types/desktop";
import { Landscape } from "./Landscape";

type Props = {
  status: DesktopStatus;
  automatic: boolean;
  disabled: boolean;
  offline: boolean;
  onAction: (action: DesktopAction) => void;
};

const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
const hours = (seconds: number) => pad(seconds / 3600) + ":" + pad((seconds / 60) % 60);

function useElapsed(serverNow: string, active: boolean) {
  const [tick, setTick] = useState({ serverNow, seconds: 0 });
  useEffect(() => {
    if (!active) return;
    const start = performance.now();
    const timer = setInterval(
      () => setTick({ serverNow, seconds: Math.floor((performance.now() - start) / 1000) }),
      1000,
    );
    return () => clearInterval(timer);
  }, [serverNow, active]);
  return tick.serverNow === serverNow ? tick.seconds : 0;
}

function Review({ status, disabled, onAction }: Props) {
  const question = status.question!;
  const finish = formatTimeLocal(question.lastContact);
  const minutes = Math.floor((Date.parse(status.serverNow) - Date.parse(question.lastContact)) / 60000);
  const duration =
    minutes < 60 ? minutes + " Minuten" : Math.floor(minutes / 60) + " Std. " + (minutes % 60) + " Min.";
  return (
    <section className="review">
      <div className="symbol">
        <TimerReset size={27} />
      </div>
      <h1>Hast du weitergearbeitet?</h1>
      <p>Die Stempeluhr läuft noch. Seit dem letzten Kontakt sind {duration} vergangen.</p>
      <div className="details">
        <div>
          Letzter Kontakt <strong>{formatDateTimeDE(question.lastContact)} Uhr</strong>
        </div>
        <div>
          Jetzt <strong>{formatDateTimeDE(status.serverNow)} Uhr</strong>
        </div>
      </div>
      <p>Wähle den letzten Kontakt als Arbeitsende oder zähle die gesamte Zeit weiter.</p>
      <button
        className="primary"
        disabled={disabled}
        onClick={() => onAction({ action: "finish", questionId: question.id })}
      >
        <Square size={15} fill="currentColor" /> Um {finish} Uhr beenden
      </button>
      <button disabled={disabled} onClick={() => onAction({ action: "continue", questionId: question.id })}>
        <Check size={18} /> Weiterlaufen lassen
      </button>
    </section>
  );
}

export function Clock(props: Props) {
  const { status, disabled, onAction } = props;
  const entry = status.activeEntry;
  const paused = entry?.status === "paused";
  const elapsed = useElapsed(status.serverNow, !!entry && !status.question && !props.offline);
  const worked = status.todayWorkedSeconds + (paused ? 0 : elapsed);
  const pausedFor = status.activeBreak
    ? Math.max(
        0,
        Math.floor((Date.parse(status.serverNow) - Date.parse(status.activeBreak.breakStart)) / 1000),
      ) + elapsed
    : 0;
  const target = status.todayTargetMinutes * 60;
  const [selection, setSelection] = useState(entry?.projectId ?? "");
  const [confirm, setConfirm] = useState(false);
  if (status.question) return <Review {...props} />;
  const switching = entry && selection && selection !== entry.projectId;
  const label = paused
    ? "Pause"
    : !entry
      ? "Ausgestempelt"
      : props.automatic
        ? "Automatisch eingestempelt"
        : "Eingestempelt";
  const action = () => {
    if (!entry) onAction({ action: "clock-in", projectId: selection || null });
    else if (switching) onAction({ action: "switch", projectId: selection, entryId: entry.id });
    else if (paused && pausedFor < 900 && !confirm) setConfirm(true);
    else onAction({ action: paused ? "resume" : "pause", entryId: entry.id });
  };
  return (
    <section className="work">
      <div className="face">
        <Landscape />
        <div className="readout">
          <div className={paused ? "paused state" : entry ? "running state" : "state"}>
            <i />
            {props.offline ? "Letzter Stand · " : ""}
            {label}
            {paused && (
              <span>
                · {hours(pausedFor)}:{pad(pausedFor % 60)}
              </span>
            )}
            {!paused && entry && <span>seit {formatTimeLocal(entry.clockIn)} Uhr</span>}
          </div>
          <div className="time">
            {hours(worked)}
            <span>:{pad(worked % 60)}</span>
          </div>
        </div>
      </div>
      <div className="summary">
        <div className="row">
          <strong>Heute</strong>
          <span>{target > 0 ? hours(worked) + " / " + hours(target) + " Std." : "Kein Tagesziel"}</span>
        </div>
        {target > 0 && <progress aria-label="Tagesziel" max={target} value={Math.min(worked, target)} />}
        <div className="row">
          <span>Diese Woche</span>
          <strong>{hours(status.weekWorkedSeconds + (paused ? 0 : elapsed))} Std.</strong>
        </div>
      </div>
      <div className="controls">
        {confirm && paused && pausedFor < 900 ? (
          <>
            <p>Unter 15 Minuten wird die Pause nicht abgezogen. Trotzdem weiterarbeiten?</p>
            <div className="buttons">
              <button disabled={disabled} onClick={() => setConfirm(false)}>
                Abbrechen
              </button>
              <button className="primary" disabled={disabled} onClick={action}>
                Fortsetzen
              </button>
            </div>
          </>
        ) : (
          <>
            {status.projects.length > 0 && (
              <label className="project">
                <Folder size={17} />
                <select
                  aria-label="Projekt"
                  value={selection}
                  disabled={disabled || paused}
                  onChange={(event) => setSelection(event.target.value)}
                >
                  <option value="" disabled={!!entry?.projectId}>
                    Ohne Projekt
                  </option>
                  {status.projects.map((p) => (
                    <option value={p.id} key={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <ChevronDown size={16} />
              </label>
            )}
            <div className="buttons">
              <button onClick={action} disabled={disabled} className="primary">
                {switching ? (
                  <>
                    <Check size={17} />
                    Projekt wechseln
                  </>
                ) : paused ? (
                  <>
                    <Play size={16} />
                    Weiterarbeiten
                  </>
                ) : entry ? (
                  <>
                    <Pause size={16} fill="currentColor" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play size={16} fill="currentColor" />
                    Einstempeln
                  </>
                )}
              </button>
              {switching ? (
                <button onClick={() => setSelection(entry.projectId ?? "")}>Abbrechen</button>
              ) : (
                entry &&
                !paused && (
                  <button
                    disabled={disabled}
                    onClick={() => onAction({ action: "clock-out", entryId: entry.id })}
                  >
                    <Square size={14} fill="currentColor" />
                    Ausstempeln
                  </button>
                )
              )}
            </div>
            {paused && (
              <div className="hint">
                <Coffee size={14} />
                Die Arbeitszeit ist angehalten.
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}
