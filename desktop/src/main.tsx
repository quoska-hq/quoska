import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowUpRight, ChevronLeft, LogOut, RefreshCw, Settings2, WifiOff } from "lucide-react";
import type { DesktopStatus } from "../../src/types/desktop";
import { Updates } from "./Updates";
import { TrayHint, trayTip } from "./TrayHint";
import { Clock } from "./Clock";
import { Landscape } from "./Landscape";
import { LoginNotice } from "./LoginNotice";
import "./style.css";

interface View {
  status: DesktopStatus | null;
  origin: string | null;
  offline: boolean;
  autostart: boolean;
  windowsTray: boolean;
  autoClock: boolean | null;
  autoStartedEntry?: string;
  waitingForNetwork?: boolean;
  error: string | null;
}

const defaultServer = import.meta.env.VITE_QUOSKA_URL || "http://localhost:3000";

function App() {
  const [view, setView] = useState<View>();
  const currentQuestion = useRef<string | undefined>(undefined);
  const [settings, setSettings] = useState(false);
  const [server, setServer] = useState(defaultServer);
  const [auto, setAuto] = useState(true);
  const [autoClock, setAutoClock] = useState(true);
  const [busy, setBusy] = useState("initialize");
  const [error, setError] = useState("");
  const [remove, setRemove] = useState(false);
  const [notice, setNotice] = useState("");

  async function run(command: string, args?: Record<string, unknown>, success?: string) {
    setError("");
    setNotice("");
    setBusy(command);
    try {
      const next = await invoke<View | undefined>(command, args);
      if (next) setView(next);
      if (next?.origin) setServer(next.origin);
      if (success && next && !next.error && !next.offline && !next.status?.question) setNotice(success);
      if (command === "disconnect") {
        setAuto(next?.autostart ?? false);
        setServer(defaultServer);
        setAutoClock(true);
        setSettings(false);
        setRemove(false);
      }
    } catch (reason) {
      setError(String(reason));
    } finally {
      setBusy("");
    }
  }

  useEffect(() => {
    const subscription = listen<View>("clock", ({ payload }) => {
      const questionId = payload.status?.question?.id;
      if (!payload.origin || questionId !== currentQuestion.current) {
        setSettings(false);
        setRemove(false);
      }
      currentQuestion.current = questionId;
      setView(payload);
    });
    void subscription
      .then(() => run("initialize"))
      .catch((reason) => {
        setBusy("");
        setError(String(reason));
      });
    return () => {
      void subscription.then((clear) => clear());
    };
  }, []);
  const connected = !!view?.origin;
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timeout);
  }, [notice]);
  useEffect(() => {
    if (!connected || busy) return;
    function refresh() {
      void run("clock_action", { input: { action: "sync" } });
    }
    window.addEventListener("focus", refresh);
    window.addEventListener("online", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("online", refresh);
    };
  }, [connected, busy]);

  const message =
    error ||
    view?.error ||
    (view?.waitingForNetwork
      ? "Offline. Quoska wartet bis zu zwei Minuten, um automatisch einzustempeln."
      : null);
  const changeClock = (enabled: boolean) =>
    run(
      "set_auto_clock",
      { enabled },
      enabled
        ? "Ab dem nächsten App-Start stempelt Quoska automatisch ein."
        : "Du stempelst künftig selbst ein.",
    );
  const connecting = busy === "connect";
  return (
    <main>
      <header>
        <div className="brand">
          <img src="/quoska.png" alt="" />
          Quoska
        </div>
        {view && !connecting && (
          <button
            className="icon"
            aria-label={settings ? "Zurück" : "Einstellungen"}
            onClick={() => {
              setSettings(!settings);
              setRemove(false);
            }}
          >
            {settings ? <ChevronLeft size={20} /> : <Settings2 size={20} />}
          </button>
        )}
      </header>
      {(view?.offline || message) && (
        <div role="alert">
          {view?.offline && <WifiOff size={17} />}
          <span>
            {message ||
              "Verbindung unterbrochen. Der letzte Stand bleibt sichtbar. Bitte vor dem Stempeln aktualisieren."}
          </span>
          {(view?.offline || !view) && (
            <button
              className="icon"
              disabled={!!busy}
              aria-label="Erneut versuchen"
              onClick={() => (view ? run("clock_action", { input: { action: "sync" } }) : run("initialize"))}
            >
              <RefreshCw size={17} />
            </button>
          )}
        </div>
      )}
      {notice && <div role="status">{notice}</div>}
      <Updates
        settings={settings}
        blocked={
          !view ||
          !!busy ||
          (connected && (!view.status || view.offline || !!view.status.activeEntry || !!view.status.question))
        }
        show={() => setSettings(true)}
      />
      {connected &&
        !view.status?.question &&
        view.status &&
        !view.offline &&
        (view.autoClock === null && !settings ? (
          <section className="start-choice">
            <strong>Beim App-Start automatisch einstempeln?</strong>
            <p>Gilt ab dem nächsten Start auf diesem Computer. Du kannst das jederzeit ändern.</p>
            <div className="buttons">
              <button disabled={!!busy} onClick={() => changeClock(false)}>
                Nein, danke
              </button>
              <button disabled={!!busy} className="primary" onClick={() => changeClock(true)}>
                Aktivieren
              </button>
            </div>
          </section>
        ) : (
          view.windowsTray && !settings && <TrayHint />
        ))}
      {!view ? (
        <p>{busy ? "Quoska wird geöffnet …" : "Bitte versuche es erneut."}</p>
      ) : !connected && settings ? null : !connected ? (
        <section className="welcome">
          <Landscape />
          <h1>Deine Stempeluhr</h1>
          <p>Verbinde diesen Computer mit deinem Quoska-Konto. Die Freigabe erfolgt im Browser.</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!connecting) void run("connect", { server, autostart: auto, autoClock });
            }}
          >
            <label className="server">
              Quoska-Adresse
              <input
                type="url"
                required
                spellCheck="false"
                disabled={connecting}
                value={server}
                onChange={(event) => setServer(event.target.value)}
              />
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={auto}
                disabled={connecting}
                onChange={(event) => setAuto(event.target.checked)}
              />
              Beim Anmelden automatisch öffnen
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={autoClock}
                disabled={connecting}
                onChange={(event) => setAutoClock(event.target.checked)}
              />
              Beim Verbinden und beim App-Start einstempeln
            </label>
            {connecting ? (
              <>
                <p role="status">Bitte bestätige die Verbindung im Browser.</p>
                <button type="button" onClick={() => invoke("cancel")}>
                  Abbrechen
                </button>
              </>
            ) : (
              <button className="primary" type="submit">
                Mit Quoska verbinden <ArrowUpRight size={17} />
              </button>
            )}
          </form>
        </section>
      ) : settings ? (
        <section className="settings">
          <div className="details">
            <strong>{view.status?.employeeName}</strong>
            <p>{view.origin}</p>
          </div>
          <label className="toggle">
            <input
              type="checkbox"
              disabled={!!busy}
              checked={view.autostart}
              onChange={(event) => run("set_autostart", { enabled: event.target.checked })}
            />
            Beim Anmelden automatisch öffnen
          </label>
          <label className="toggle">
            <input
              type="checkbox"
              disabled={!!busy}
              checked={view.autoClock === true}
              onChange={(event) => changeClock(event.target.checked)}
            />
            Beim App-Start automatisch einstempeln
          </label>
          <p>
            Gilt auf diesem Computer. Laufende Zeiten und Pausen bleiben unverändert. Das erneute Öffnen des
            Fensters startet keine neue Zeit.
          </p>
          <h2>{view.windowsTray ? "Kleines Symbol neben der Uhr" : "Status am Quoska-Symbol"}</h2>
          {view.windowsTray && (
            <p>{trayTip} Ein Klick öffnet die Stempeluhr. Ein Rechtsklick öffnet das Menü.</p>
          )}
          <div className="legend">
            <span>
              <i className="tracking">▶</i>Arbeitszeit
            </span>
            <span>
              <i className="break">Ⅱ</i>Pause
            </span>
            <span>
              <i className="question">!</i>Rückfrage
            </span>
            <span>
              <i className="unknown">×</i>Offline
            </span>
          </div>
          <p>
            Ohne Markierung läuft keine Zeit oder die App ist nicht verbunden. Über das Quoska-Symbol kannst
            du die App beenden.
          </p>
          <h2>Nach einer Unterbrechung</h2>
          <p>
            Wenn die Uhr läuft, merkt sich Quoska jede Minute den letzten Kontakt. Ab 15 Minuten ohne
            Verbindung fragt die App nach deinem Arbeitsende. Kurze Neustarts ändern nichts.
          </p>
          {remove ? (
            <>
              <p>Der Zugriff auf diesem Gerät wird widerrufen. Eine laufende Buchung bleibt offen.</p>
              <div className="buttons">
                <button onClick={() => setRemove(false)}>Abbrechen</button>
                <button disabled={!!busy} onClick={() => run("disconnect")}>
                  Trennen
                </button>
              </div>
            </>
          ) : (
            <button disabled={!!busy} onClick={() => setRemove(true)}>
              <LogOut size={16} /> Gerät trennen
            </button>
          )}
        </section>
      ) : (
        view.status && (
          <Clock
            key={[
              view.status.activeEntry?.id,
              view.status.activeEntry?.status,
              view.status.question?.id,
            ].join("-")}
            status={view.status}
            automatic={!!view.autoStartedEntry && view.autoStartedEntry === view.status.activeEntry?.id}
            offline={view.offline}
            disabled={!!busy || view.offline}
            onAction={(input) =>
              run(
                "clock_action",
                { input },
                input.action === "finish"
                  ? "Arbeitsende zum letzten Kontakt gespeichert."
                  : input.action === "continue"
                    ? "Die Stempeluhr läuft weiter."
                    : undefined,
              )
            }
          />
        )
      )}
      {connected && !settings && (
        <footer>
          <span>{view.status?.employeeName}</span>
          <button onClick={() => run("open_web")}>
            Quoska im Web <ArrowUpRight size={14} />
          </button>
        </footer>
      )}
    </main>
  );
}

const login = window.__QUOSKA_LOGIN__;
createRoot(document.getElementById("root")!).render(login ? <LoginNotice {...login} /> : <App />);
