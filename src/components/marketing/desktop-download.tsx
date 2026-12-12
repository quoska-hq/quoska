"use client";

import { useEffect, useState } from "react";
import { DesktopNotice } from "./desktop-notice";
import Link from "next/link";
import { ArrowDown, Download, X } from "lucide-react";
import type { DesktopCatalog, DesktopDownload } from "@/config/server/desktop-releases";

import {
  DownloadLink,
  invitationSeen,
  trackDesktop,
  useDesktopOffer,
  useOfferImpression,
} from "./desktop-offer";
const button =
  "inline-flex min-h-12 items-center justify-center gap-2 bg-[#5145ad] px-5 py-3 text-base font-semibold text-white hover:bg-slate-950";

export function DesktopAction({ catalog }: { catalog: DesktopCatalog }) {
  const offer = useDesktopOffer(true, catalog);
  const file = offer?.file;
  useOfferImpression("page", offer);
  return (
    <div className="mt-8">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-4">
        {file ? (
          <DownloadLink className={button} source="page" file={file}>
            <Download className="size-5" /> Für {offer.system} herunterladen
          </DownloadLink>
        ) : null}
        <a
          href="#versionen"
          className={
            file ? "inline-flex items-center gap-2 font-semibold text-[#5145ad] hover:underline" : button
          }
        >
          {file ? "Alle Downloads" : "Downloads ansehen"} <ArrowDown className="size-4" />
        </a>
      </div>
      {file && <DesktopNotice system={offer.system} />}
      {file && (
        <p className="mt-4 text-sm text-slate-600">
          Version {catalog.version} · {file.extension} ·{" "}
          {file.platform === "darwin-aarch64"
            ? "Apple Silicon"
            : file.platform === "darwin-x86_64"
              ? "Intel"
              : "x64"}{" "}
          · {size(file)}
        </p>
      )}
    </div>
  );
}

function size(file: DesktopDownload) {
  return (file.size / 1_000_000).toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " MB";
}

export function DesktopInvitation() {
  const available = useDesktopOffer();
  const [visible, setVisible] = useState(false);
  const offer = visible ? available : null;
  useOfferImpression("popup", offer);
  useEffect(() => {
    if (
      !available ||
      invitationSeen() ||
      !window.matchMedia("(min-width: 900px) and (pointer: fine)").matches
    )
      return;
    const timer = setTimeout(() => {
      if (
        document.hidden ||
        invitationSeen() ||
        document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]') ||
        document.activeElement?.matches("input,textarea,select")
      )
        return;
      setVisible(true);
    }, 2200);
    return () => clearTimeout(timer);
  }, [available]);
  useEffect(() => {
    if (!offer) return;
    const system = offer.system;
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setVisible(false);
        trackDesktop("popup", "dismiss", system);
      }
    }
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [offer]);
  if (!offer) return null;
  return (
    <aside
      role="dialog"
      aria-labelledby="desktop-title"
      className="fixed bottom-6 right-6 z-40 max-h-[85dvh] w-[356px] overflow-y-auto border border-slate-950/15 bg-[#fffefa] shadow-[0_16px_64px_-12px_rgba(32,26,74,.32)] max-md:hidden"
    >
      <div className="h-[106px] bg-[url('/desktop-landscape.svg')] bg-cover bg-center" />
      <button
        aria-label="Download-Hinweis schließen"
        className="absolute right-3 top-3 grid size-8 place-items-center rounded-full bg-white/90 text-slate-800 hover:bg-white"
        onClick={() => {
          setVisible(false);
          trackDesktop("popup", "dismiss", offer.system);
        }}
      >
        <X className="size-4" />
      </button>
      <div className="p-6 pt-5">
        <p className="text-[11px] font-semibold uppercase tracking-[.17em] text-[#5145ad]">Quoska Desktop</p>
        <h2
          id="desktop-title"
          className="mt-2 font-serif text-[1.8rem] leading-[1.08] tracking-[-.035em] text-slate-950"
        >
          Direkt am PC stempeln
        </h2>
        <p className="mb-5 mt-3 text-sm leading-6 text-slate-700">
          Öffne die Stempeluhr automatisch beim Anmelden. Pausen und Projektwechsel bleiben auch ohne Browser
          griffbereit.
        </p>
        {offer.file ? (
          <DownloadLink
            className={button + " w-full"}
            source="popup"
            file={offer.file}
            onDownload={() => setVisible(false)}
          >
            <Download className="size-4" /> Für {offer.system} herunterladen
          </DownloadLink>
        ) : (
          <Link className={button + " w-full"} href="/download#versionen">
            Mac-Version auswählen
          </Link>
        )}
        <DesktopNotice system={offer.system} />
        <Link
          href="/download"
          className="mt-4 block text-center text-sm font-medium text-[#5145ad] hover:underline"
        >
          Mehr über die Desktop-App
        </Link>
      </div>
    </aside>
  );
}
