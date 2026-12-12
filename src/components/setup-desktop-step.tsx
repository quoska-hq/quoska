"use client";

import { DesktopNotice } from "@/components/marketing/desktop-notice";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { SetupProgress } from "@/components/setup-progress";
import { Check, Download, MonitorCheck, PartyPopper } from "lucide-react";
import { useState } from "react";
import type { DesktopOffer } from "@/lib/desktop-download";
import { DownloadLink, trackDesktop, useOfferImpression } from "@/components/marketing/desktop-offer";

export function SetupCompletion({
  candidate,
  forTeam,
  onContinue, onInvite,
}: {
  candidate: DesktopOffer | null;
  forTeam: boolean;
  onContinue: () => void;
  onInvite: () => void;
}) {
  // Take the latest offer when saving finishes. Never move a button under the
  // cursor if a slow catalog request completes after this screen appeared.
  const [offer] = useState(candidate);
  if (!forTeam && offer) return <SetupDesktopStep offer={offer} onContinue={onContinue} />;
  return (
    <>
      <SetupProgress currentStep="done" />
      <div className="space-y-4 text-center">
        <PartyPopper className="mx-auto size-10 text-amber-500" />
        <h2 className="text-lg font-semibold">Alles eingerichtet!</h2>
        <p className="text-sm text-muted-foreground">
          {forTeam
            ? "Deine Firma ist startklar. Du kannst jetzt dein Team einladen und seine Zeiten im Blick behalten."
            : "Dein Profil, deine Arbeitswoche und deine Firma sind gespeichert."}
        </p>
        {forTeam && <Button className="w-full" onClick={onInvite}>Erste Person einladen</Button>}
        <Button className="w-full" variant={forTeam ? "ghost" : "default"} onClick={onContinue}>
          {forTeam ? "Zum Dashboard →" : "Zur Stempeluhr →"}
        </Button>
      </div>
    </>
  );
}

function SetupDesktopStep({ offer, onContinue }: { offer: DesktopOffer; onContinue: () => void }) {
  const [started, setStarted] = useState(false);
  useOfferImpression("setup", offer);
  const install =
    offer.system === "Windows"
      ? "Öffne die heruntergeladene EXE und folge dem Installationsassistenten."
      : offer.system === "Linux"
        ? "Speichere das AppImage an einem festen Ort. Markiere es als ausführbar und öffne es."
        : "Öffne die DMG-Datei und ziehe Quoska in den Ordner Programme.";
  return (
    <section aria-labelledby="desktop-setup" className="space-y-6">
      <div className="flex items-center justify-center gap-2 text-sm font-semibold text-emerald-800">
        <Check className="size-4" aria-hidden />
        <h1>Alles eingerichtet!</h1>
      </div>
      <div className="grid items-center gap-6 sm:grid-cols-[1fr_194px]">
        <div>
          <p className="mb-3 inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[.15em] text-[#5145ad]">
            <MonitorCheck className="size-4" aria-hidden /> Quoska Desktop
          </p>
          <h2
            id="desktop-setup"
            className="text-balance font-serif text-[2rem] leading-[1.08] tracking-[-.035em] text-slate-950"
          >
            {started ? "Verbinde die App mit deinem Konto" : "Deine Stempeluhr direkt am Rechner"}
          </h2>
          {started ? (
            <ol
              className="mt-4 list-decimal space-y-2 pl-4 text-sm leading-6 text-slate-700"
              aria-live="polite"
            >
              <li>{install}</li>
              <li>Klicke in der App auf „Mit Quoska verbinden“.</li>
              <li>Bestätige die Freigabe in diesem Browser.</li>
            </ol>
          ) : (
            <>
              <p className="mt-3 text-pretty text-sm leading-6 text-slate-700">
                Starte in den Arbeitstag, ohne erst den richtigen Tab zu suchen.
              </p>
              <ul className="mt-4 space-y-2.5 text-sm text-slate-800">
                {[
                  "Beim Anmelden automatisch öffnen",
                  "Mit einem Klick stempeln und pausieren",
                  "Nach einem Neustart weiterarbeiten",
                ].map((text) => (
                  <li key={text} className="flex gap-2">
                    <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-[#5145ad]" />
                    {text}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
        <div className="hidden justify-center border border-[#5145ad]/10 bg-gradient-to-br from-[#fff2d6] via-[#ede8ff] to-[#d6cff7] py-5 sm:flex">
          <Image
            unoptimized
            width={820}
            height={1220}
            src="/desktop-clock.png"
            alt="Vorschau der Quoska-Stempeluhr"
            className="h-auto w-[158px] rounded-lg border border-slate-950/10 shadow-lg"
          />
        </div>
      </div>
      <div className="text-center">
        {!started && !offer.file && (
          <p className="mb-2 text-sm text-slate-700">
            Wähle die Version für deinen Mac. Den Chip findest du im Apple-Menü unter „Über diesen Mac“.
          </p>
        )}
        {started && (
          <button
            type="button"
            className="min-h-12 w-full bg-[#5145ad] px-4 py-3 font-semibold text-white hover:bg-slate-950"
            onClick={onContinue}
          >
            Zur Stempeluhr →
          </button>
        )}
        <div className="flex flex-wrap justify-center gap-2">
          {offer.choices.map((file) => (
            <DownloadLink
              key={file.href}
              source="setup"
              file={file}
              repeat={started}
              onDownload={() => setStarted(true)}
              className={
                started
                  ? "mt-3 inline-flex items-center gap-2 px-2 py-1 text-sm font-medium text-[#5145ad] hover:underline"
                  : "inline-flex min-h-12 flex-1 items-center justify-center gap-2 bg-[#5145ad] px-3 py-3 font-semibold text-white hover:bg-slate-950"
              }
            >
              <Download aria-hidden className="size-4 shrink-0" />
              {started && offer.file
                ? "Erneut herunterladen"
                : offer.system === "macOS"
                  ? `Für ${file.platform === "darwin-aarch64" ? "Apple Silicon" : "Intel-Mac"} herunterladen`
                  : `Für ${offer.system} herunterladen`}
            </DownloadLink>
          ))}
        </div>
        <DesktopNotice system={offer.system} />
        {!started && (
          <>
            <p className="mt-2 text-xs text-slate-500">
              Im Quoska-Konto enthalten · Version {offer.version}
              {offer.file && " · " + offer.file.extension}
            </p>
            <button
              type="button"
              className="mt-3 min-h-10 px-4 text-sm font-medium text-slate-600 hover:text-[#5145ad] hover:underline"
              onClick={() => {
                trackDesktop("setup", "skip", offer.system);
                onContinue();
              }}
            >
              Im Browser zur Stempeluhr →
            </button>
          </>
        )}
      </div>
    </section>
  );
}
