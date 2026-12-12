"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { CircleHelp, Download } from "lucide-react";
import Link from "next/link";
import type { DesktopCatalog, DesktopDownload } from "@/config/server/desktop-releases";
import { desktopOffer, detectSystem, fileSystem, type DesktopOffer } from "@/lib/desktop-download";
import { isAnalyticsOptedOut } from "@/lib/analytics-preferences";
import type { DesktopWebEvent, DesktopSystem, DownloadSource } from "@/types/desktop-analytics";

const seen = "quoska:desktop-invitation:v1";
function markInvitationSeen() {
  try {
    localStorage.setItem(seen, "1");
  } catch {
    /* The invitation also stays hidden without storage. */
  }
}
export function invitationSeen() {
  try {
    return !!localStorage.getItem(seen);
  } catch {
    return true;
  }
}

// Share only concurrent requests. A new visit can pick up a new release.
let pending: Promise<DesktopCatalog | null> | null = null;
function loadCatalog() {
  pending ??= fetch("/api/desktop", { cache: "no-store", signal: AbortSignal.timeout(4500) })
    .then((res) => (res.ok ? (res.json() as Promise<DesktopCatalog | null>) : null))
    .finally(() => {
      pending = null;
    });
  return pending;
}
async function resolveOffer(provided?: DesktopCatalog) {
  const { userAgent, maxTouchPoints } = navigator;
  const system = detectSystem(userAgent, maxTouchPoints);
  if (!system) return null;
  const catalog = provided ?? (await loadCatalog());
  if (!catalog?.downloads.some((d) => fileSystem(d) === system)) return null;
  const hints = (
    navigator as Navigator & {
      userAgentData?: {
        getHighEntropyValues?: (
          keys: string[],
        ) => Promise<{ architecture?: string; bitness?: string; wow64?: boolean }>;
      };
    }
  ).userAgentData;
  // Resolve locally. No architecture, device model or raw user agent is sent to analytics.
  const cpu = await hints
    ?.getHighEntropyValues?.(["architecture", "bitness", "wow64"])
    .catch(() => undefined);
  return desktopOffer(catalog, userAgent, maxTouchPoints, cpu);
}
export function useDesktopOffer(enabled = true, catalog?: DesktopCatalog) {
  const [offer, setOffer] = useState<DesktopOffer | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void resolveOffer(catalog)
      .then((value) => {
        if (!cancelled) setOffer(value);
      })
      .catch(() => {
        /* Keep the browser path usable even when the catalog is unavailable. */
      });
    return () => {
      cancelled = true;
    };
  }, [enabled, catalog]);
  return enabled ? offer : null;
}

export function trackDesktop(source: DownloadSource, event: DesktopWebEvent, platform: DesktopSystem) {
  if (isAnalyticsOptedOut()) return;
  void fetch("/api/site-analytics/collect", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    keepalive: true,
    body: JSON.stringify({ desktopEvent: event, source, platform }),
  }).catch(() => {});
}

export function useOfferImpression(source: "page" | "setup" | "popup", offer?: DesktopOffer | null) {
  const recorded = useRef(false);
  useEffect(() => {
    if (offer && !recorded.current) {
      recorded.current = true;
      if (source !== "page") markInvitationSeen();
      trackDesktop(source, "shown", offer.system);
    }
  }, [offer, source]);
}

const subscribe = () => () => {};
export function DownloadLink({
  file,
  source,
  className,
  children,
  onDownload,
  title,
  repeat = false,
}: {
  file: DesktopDownload;
  source: DownloadSource;
  className: string;
  children: ReactNode;
  onDownload?: () => void;
  title?: string;
  repeat?: boolean;
}) {
  const optedOut = useSyncExternalStore(subscribe, isAnalyticsOptedOut, () => true);
  return (
    <a
      download
      href={optedOut ? file.href : file.href + "?source=" + source}
      className={className}
      title={title}
      onClick={() => {
        markInvitationSeen();
        if (!repeat) trackDesktop(source, "click", fileSystem(file));
        onDownload?.();
      }}
    >
      {children}
    </a>
  );
}

export function DesktopShortcut({ sidebar = false }: { sidebar?: boolean }) {
  const offer = useDesktopOffer();
  const base = sidebar
    ? "mb-1 flex min-h-10 rounded-sm bg-[#eae6fa] text-xs"
    : "ml-1 inline-flex border border-[#5145ad]/25 bg-[#ebe8fa] text-sm";
  const action = "flex flex-1 items-center gap-1.5 px-3 py-2 hover:bg-[#ded8f8]";
  const label = (
    <>
      <Download aria-hidden className="size-4 shrink-0" />
      {sidebar ? "Desktop-App herunterladen" : "Download"}
    </>
  );
  return (
    <div className={base + " font-semibold text-[#5145ad]"}>
      {offer?.file ? (
        <>
          <DownloadLink
            file={offer.file}
            source={sidebar ? "sidebar" : "navigation"}
            className={action}
            title={`Für ${offer.system} herunterladen`}
          >
            {label}
          </DownloadLink>
          <Link
            href="/download"
            aria-label="Über die Desktop-App und alle Downloads"
            title="Über die Desktop-App und alle Downloads"
            className="grid w-8 place-items-center border-l border-[#5145ad]/20 hover:bg-[#ded8f8]"
          >
            <CircleHelp className="size-4" />
          </Link>
        </>
      ) : (
        <Link className={action} href="/download">
          {label}
        </Link>
      )}
    </div>
  );
}
