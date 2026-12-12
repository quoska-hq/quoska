import { addExtensionCallbackParams } from "@/lib/browser-extension-auth";
import { desktopAuthorization } from "@/types/desktop";

export const metadata = { title: "Quoska Desktop verbinden", robots: { index: false, follow: false } };

export default async function ConnectDesktop({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const input = desktopAuthorization.safeParse({
    redirectUri: query.redirect_uri,
    state: query.state,
    codeChallenge: query.code_challenge,
  });
  if (!input.success) {
    return <p>Ungültige Anfrage. Starte die Verbindung erneut in Quoska Desktop.</p>;
  }
  const { redirectUri, state, codeChallenge } = input.data;
  const cancel = addExtensionCallbackParams(redirectUri, { state, error: "access_denied" });
  return (
    <section className="mx-auto max-w-lg border-t-2 border-slate-950 bg-white p-8 shadow-sm">
      <h1 className="font-serif text-3xl">Quoska Desktop verbinden?</h1>
      <p className="mt-4 leading-6">
        Die App darf deine Arbeitszeiten und Projekte anzeigen, stempeln, Pausen erfassen und Projekte
        wechseln. Bei laufender Uhr merkt sich Quoska den letzten Serverkontakt. Nach einer längeren
        Unterbrechung kannst du diesen Zeitpunkt als Arbeitsende bestätigen.
      </p>
      <p className="mt-3 text-sm text-slate-600">
        Bestätige nur, wenn du die Verbindung gerade auf diesem Computer gestartet hast. Du kannst sie in den
        Einstellungen widerrufen.
      </p>
      <form
        className="mt-6 flex items-center justify-between"
        method="post"
        action="/api/v1/browser-extension/authorize?client=desktop"
      >
        <input type="hidden" name="redirect_uri" value={redirectUri} />
        <input type="hidden" name="state" value={state} />
        <input type="hidden" name="code_challenge" value={codeChallenge} />
        <a href={cancel.toString()}>Abbrechen</a>
        <button className="bg-slate-950 px-5 py-3 font-semibold text-white hover:bg-[#6658d3]">
          Desktop verbinden
        </button>
      </form>
    </section>
  );
}
