import { DesktopNotice } from "@/components/marketing/desktop-notice";
import { DownloadLink } from "@/components/marketing/desktop-offer";
import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowDownToLine,
  Clock3,
  TerminalSquare,
  Laptop,
  Monitor,
  Power,
  RefreshCw,
  TimerReset,
} from "lucide-react";
import { MarketingNav } from "@/components/marketing/nav";
import { MarketingFooter } from "@/components/marketing/footer";
import { DesktopAction } from "@/components/marketing/desktop-download";
import { desktopRelease } from "@/config/server/desktop-releases";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Quoska Desktop herunterladen – Zeiterfassung am PC",
  description:
    "Deine Stempeluhr für den Desktop. Beim Anmelden öffnen, Arbeitszeit und Pausen erfassen und nach einem Neustart weiterarbeiten.",
  alternates: { canonical: "/download" },
};

const systems = [
  {
    title: "Windows",
    prefix: "windows",
    icon: Monitor,
    text: "Öffne die Setup-Datei und folge den Schritten im Installationsfenster.",
  },
  {
    title: "macOS",
    prefix: "darwin",
    icon: Laptop,
    text: "Öffne das Disk-Image und ziehe Quoska in den Ordner Programme.",
  },
  {
    title: "Linux",
    prefix: "linux",
    icon: TerminalSquare,
    text: "Speichere das AppImage an einem festen Ort und markiere es als ausführbar. DEB und RPM aktualisierst du separat.",
  },
] as const;

const features = [
  {
    icon: Power,
    title: "Bereit, wenn du es bist",
    text: "Wenn du dich am Computer anmeldest, öffnet sich Quoska auf Wunsch von selbst. Du entscheidest, wann du einstempelst.",
  },
  {
    icon: TimerReset,
    title: "Neustart ohne Zeitverlust",
    text: "Bei einem kurzen Neustart läuft die Uhr weiter. Ab 15 Minuten ohne Verbindung fragt Quoska nach. Du kannst den letzten Kontakt als Arbeitsende wählen oder die Zeit weiterzählen.",
  },
  {
    icon: RefreshCw,
    title: "Updates nach Feierabend",
    text: "Die App kann signierte Updates im Hintergrund laden. Nach dem Ausstempeln bestimmst du, wann sie installiert werden und die App neu startet.",
  },
];

const label = "text-xs font-semibold uppercase tracking-[.18em] text-[#5145ad]";
export default async function DownloadPage() {
  const { catalog } = (await desktopRelease()) ?? { catalog: { version: "", downloads: [] } };
  const local = process.env.QUOSKA_RELEASE_URL?.startsWith("http://127.0.0.1");
  return (
    <div className="min-h-full bg-[#f5f3ee] text-slate-950">
      <MarketingNav />
      <main>
        <section className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-12 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:gap-10 lg:py-16">
          <div className="max-w-2xl">
            <p className={label}>Quoska Desktop</p>
            <h1 className="mt-5 font-serif text-[clamp(2.8rem,5.25vw,4.85rem)] leading-[1.02] tracking-[-.045em]">
              Deine Stempeluhr.
              <br />
              <span className="text-[#5145ad]">Direkt am Rechner.</span>
            </h1>
            <p className="mt-6 max-w-[31rem] text-lg leading-8 text-slate-700">
              Einstempeln, eine Pause machen oder das Projekt wechseln. Quoska bleibt mit deinem Konto
              verbunden, auch wenn du den Browser schließt.
            </p>
            <DesktopAction catalog={catalog} />
            {local && (
              <p className="mt-3 text-xs leading-5 text-slate-600">
                Lokale Testversion · Benötigt den Quoska-Testserver auf diesem Rechner.
              </p>
            )}
          </div>
          <div
            className="relative isolate flex justify-center overflow-hidden border border-[#433676]/15 bg-[#e6e1fa] px-6 py-10"
            style={{
              backgroundImage: "radial-gradient(ellipse at 68% 28%, #fff8df 0%, #eee8ff 48%, #cdc6f1 100%)",
            }}
          >
            <div className="absolute inset-0 -z-10 opacity-60 [background-image:radial-gradient(#5145ad40_0.8px,transparent_1px)] [background-size:18px_18px]" />
            <Image
              src="/desktop-clock.png"
              width={820}
              height={1220}
              priority
              unoptimized
              className="h-auto w-full max-w-[325px] rounded-[18px] border border-slate-950/15 shadow-[0_24px_50px_-14px_rgba(47,32,105,.34)]"
              alt="Quoska Desktop mit laufender Stempeluhr, Tagesfortschritt und Projektwahl"
            />
          </div>
        </section>

        <section className="border-y border-slate-900/15 bg-[#fcfbf8]">
          <div className="mx-auto grid max-w-7xl gap-8 px-5 py-10 sm:px-6 md:grid-cols-3 md:gap-0 md:py-12">
            {features.map(({ icon: Icon, title, text }) => (
              <article
                key={title}
                className="border-slate-900/15 md:border-r md:px-8 md:first:pl-0 md:last:border-0 md:last:pr-0"
              >
                <Icon className="mb-5 size-6 text-[#5145ad]" aria-hidden />
                <h2 className="text-lg font-semibold tracking-[-.03em]">{title}</h2>
                <p className="mt-2 text-[.95rem] leading-7 text-slate-700">{text}</p>
              </article>
            ))}
          </div>
        </section>

        <section id="versionen" className="mx-auto max-w-7xl scroll-mt-14 px-5 py-16 sm:px-6 lg:py-20">
          <p className={label}>Alle Downloads {catalog.version && "· Version " + catalog.version}</p>
          <h2 className="mt-4 font-serif text-4xl tracking-[-.04em] sm:text-5xl">
            Wähle dein Betriebssystem
          </h2>
          <div className="mt-9 grid border-l border-t border-slate-900/15 md:grid-cols-3">
            {systems.map(({ prefix, icon: Icon, title, text }) => {
              const files = catalog.downloads.filter((d) => d.platform.startsWith(prefix));
              return (
                <article key={prefix} className="border-b border-r border-slate-900/15 p-6 lg:p-8">
                  <h3 className="flex items-center gap-3 text-xl font-semibold tracking-tight">
                    <Icon className="size-5 text-[#5145ad]" />
                    {title}
                  </h3>
                  <p className="mb-4 mt-4 text-sm leading-6 text-slate-700 md:min-h-24">
                    {files.length
                      ? text
                      : "Für dieses System ist noch kein geprüftes Installationspaket verfügbar. Du kannst Quoska im Browser nutzen."}
                  </p>
                  {files.length ? (
                    files.map((d) => (
                      <DownloadLink
                        key={d.href}
                        file={d}
                        source="page"
                        className="flex min-h-12 items-center justify-between gap-2 border-t border-slate-900/15 text-sm font-semibold text-[#5145ad] hover:text-slate-950"
                      >
                        <span className="inline-flex items-center gap-2">
                          <ArrowDownToLine className="size-4" />
                          {prefix === "darwin"
                            ? d.platform.endsWith("aarch64")
                              ? "Apple Silicon"
                              : "Intel"
                            : d.extension === ".AppImage"
                              ? "AppImage"
                              : d.extension.slice(1).toUpperCase()}{" "}
                          · {prefix === "darwin" ? "DMG" : "x64"}
                        </span>
                        <span className="text-xs font-normal text-slate-600">
                          {(d.size / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 })} MB
                        </span>
                      </DownloadLink>
                    ))
                  ) : (
                    <Link
                      className="inline-flex min-h-12 items-center gap-2 text-sm font-semibold text-[#5145ad] hover:underline"
                      href="/login"
                    >
                      Im Browser öffnen →
                    </Link>
                  )}
                  {files.length > 0 && <DesktopNotice system={title} />}
                </article>
              );
            })}
          </div>
          <p className="mt-8 flex max-w-3xl items-start gap-3 text-sm leading-6 text-slate-700">
            <Clock3 className="mt-0.5 size-5 shrink-0 text-[#5145ad]" />
            Nach der Installation klickst du in der App auf „Mit Quoska verbinden“ und bestätigst die Freigabe
            einmal im Browser. Deine Zeiten siehst du dann in der App und im Web.
          </p>
        </section>
      </main>
      <MarketingFooter />
    </div>
  );
}
