import { useEffect } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ArrowUpRight, CircleCheck, X } from "lucide-react";
import { formatTimeLocal } from "../../src/config/client/date-utils";
import { Landscape } from "./Landscape";

declare global {
  interface Window {
    __QUOSKA_LOGIN__?: { automatic: boolean; since: string };
  }
}

function finish(open: boolean) {
  void invoke("finish_login", { open });
}

export function LoginNotice({ automatic, since }: NonNullable<Window["__QUOSKA_LOGIN__"]>) {
  useEffect(() => {
    const timer = setTimeout(() => finish(false), 8000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <div
      className="login-notice"
      onKeyDown={(event) => {
        if (event.key === "Escape") finish(false);
      }}
    >
      <Landscape />
      <button className="login-open" onClick={() => finish(true)}>
        <span className="brand">
          <img src="/quoska.png" alt="" />
          Quoska
        </span>
        <strong role="status">
          <CircleCheck size={19} fill="#059669" color="white" />
          {automatic ? "Automatisch eingestempelt" : "Arbeitszeit läuft bereits"}
        </strong>
        <span className="login-since">
          Seit {formatTimeLocal(since)} Uhr
          <span>
            Stempeluhr öffnen <ArrowUpRight size={14} />
          </span>
        </span>
      </button>
      <button className="icon" aria-label="Hinweis schließen" onClick={() => finish(false)}>
        <X size={17} />
      </button>
    </div>
  );
}
