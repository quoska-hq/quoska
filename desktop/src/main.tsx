import { useEffect, useState, useRef } from "react";
import { createRoot } from "react-dom/client";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowUpRight, ChevronLeft, LogOut, RefreshCw, Settings2, WifiOff } from "lucide-react";
import type { DesktopStatus } from "../../src/types/desktop";
import { Updates } from "./Updates";
import { Clock } from "./Clock";
import { Landscape } from "./Landscape";
import "./style.css";

interface View {
  status: DesktopStatus | null;
  origin: string | null;
  offline: boolean;
  autostart: boolean;
  error: string | null;
}

function App() {
  const [view, setView] = useState<View>();
  const currentQuestion = useRef<string | undefined>(undefined);
  const [settings, setSettings] = useState(false);
  const [server, setServer] = useState(import.meta.env.VITE_QUOSKA_URL || "http://localhost:3000");
  const [auto, setAuto] = useState(true);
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

  const message = error || view?.error;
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
              if (!connecting) void run("connect", { server, autostart: auto });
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
          <p>
            Beim Schließen des Fensters bleibt Quoska im Hintergrund aktiv. Im Menü am Quoska-Symbol kannst du
            die App beenden.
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

createRoot(document.getElementById("root")!).render(<App />);
