import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { ArrowDownToLine, RefreshCw } from "lucide-react";

type Update = { version: string; ready: boolean };
const preference = "quoska:download-updates";

export function Updates({
  settings,
  blocked,
  show,
}: {
  settings: boolean;
  blocked: boolean;
  show: () => void;
}) {
  const [info, setInfo] = useState<{ version: string; enabled: boolean }>();
  const [auto, setAuto] = useState(() => localStorage.getItem(preference) !== "off");
  const [update, setUpdate] = useState<Update | null>();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const running = useRef(false);

  const check = useCallback(async (download: boolean) => {
    if (running.current) return;
    running.current = true;
    setError("");
    setBusy("Suche nach Updates …");
    try {
      setUpdate(await invoke<Update | null>("check_update", { download }));
    } catch (reason) {
      setError(String(reason));
    } finally {
      running.current = false;
      setBusy("");
    }
  }, []);

  useEffect(() => {
    let closed = false;
    const subscription = listen<string>("update-download", ({ payload }) =>
      setBusy(`Version ${payload} wird geladen …`),
    );
    void invoke<typeof info>("update_info")
      .then((value) => {
        if (!closed) setInfo(value);
      })
      .catch(() => setError("Versionsprüfung nicht verfügbar."));
    return () => {
      closed = true;
      void subscription.then((remove) => remove());
    };
  }, []);

  useEffect(() => {
    if (!info?.enabled) return;
    // Let the initial window and clock render before starting any download.
    const first = setTimeout(() => void check(auto), 500);
    const interval = setInterval(() => void check(auto), 12 * 60 * 60 * 1000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, [auto, check, info]);

  async function install() {
    if (running.current || blocked || !update?.ready) return;
    running.current = true;
    setBusy("Installation wird vorbereitet …");
    setError("");
    try {
      await invoke("install_update", { version: update.version });
    } catch (reason) {
      setBusy("");
      running.current = false;
      setError(String(reason));
    }
  }

  if (!settings)
    return update ? (
      <button className="update-note" onClick={show}>
        <ArrowDownToLine size={16} /> Update {update.version} {update.ready ? "bereit" : "verfügbar"}
      </button>
    ) : null;
  if (!info?.enabled)
    return (
      <p>{error || (info?.version && `Quoska ${info.version} · Updates über das Installationspaket`)}</p>
    );

  return (
    <div className="details updates">
      <div>
        <strong>Updates</strong>
        <span>Version {info.version}</span>
      </div>
      <label className="toggle">
        <input
          type="checkbox"
          checked={auto}
          disabled={!!busy}
          onChange={({ target }) => {
            localStorage.setItem(preference, target.checked ? "on" : "off");
            setAuto(target.checked);
          }}
        />
        Automatisch herunterladen
      </label>
      <p aria-live="polite">
        {error ||
          busy ||
          (update?.ready
            ? blocked
              ? "Update bereit. Bitte zuerst online gehen und ausstempeln."
              : `Version ${update.version} ist geprüft und bereit.`
            : update
              ? `Version ${update.version} ist verfügbar.`
              : update === null
                ? "Quoska ist auf dem neuesten Stand."
                : "Suche nach Updates …")}
      </p>
      {update?.ready && !error ? (
        <button className="primary" disabled={blocked || !!busy} onClick={install}>
          <RefreshCw size={15} /> Installieren und neu starten
        </button>
      ) : (
        <button disabled={!!busy} onClick={() => check(auto || !!update)}>
          {update ? "Update herunterladen" : "Nach Updates suchen"}
        </button>
      )}
    </div>
  );
}
