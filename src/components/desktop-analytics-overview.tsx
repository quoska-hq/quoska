import { MonitorDown } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadSources, type DesktopCount, type DownloadSource } from "@/types/desktop-analytics";

const placements: Record<DownloadSource, string> = {
  setup: "Einrichtung",
  popup: "Einmaliger Hinweis",
  page: "Downloadseite",
  navigation: "Website-Menü",
  sidebar: "Seitenleiste",
};
const format = (value: number) => value.toLocaleString("de-DE");
const rate = (clicks: number, shown: number) =>
  shown ? (clicks / shown).toLocaleString("de-DE", { style: "percent", maximumFractionDigits: 1 }) : "–";

export function DesktopAnalyticsOverview({ rows, days }: { rows: DesktopCount[]; days: number }) {
  const count = (event: DesktopCount["event"], source?: DownloadSource) =>
    rows
      .filter((r) => r.event === event && (!source || r.source === source))
      .reduce((n, r) => n + r.count, 0);
  const sent = count("sent");
  const setupViews = count("shown", "setup");
  const setupClicks = count("click", "setup");
  return (
    <Card id="desktop" className="scroll-mt-20 bg-white" data-testid="desktop-analytics">
      <CardHeader className="flex items-center justify-between border-b">
        <div>
          <CardTitle>
            <h2>Quoska Desktop</h2>
          </CardTitle>
          <p className="mt-1 text-xs text-slate-500">Downloads und Nutzung · Letzte {days} Tage</p>
        </div>
        <MonitorDown className="size-5 text-[#6658d3]" aria-hidden />
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid gap-px border border-slate-200 bg-slate-200 sm:grid-cols-2 xl:grid-cols-4">
          {[
            [
              "Klickrate in der Einrichtung",
              rate(setupClicks, setupViews),
              `${format(setupClicks)} von ${format(setupViews)} Einblendungen`,
            ],
            ["Dateien ausgeliefert", format(sent), "Ohne automatische Updates"],
            ["App-Verbindungen", format(count("connected")), "Erfolgreiche Freigaben"],
            ["Einstempelungen", format(count("clock_in")), "Über die Desktop-App"],
          ].map(([label, value, note], i) => (
            <div className={i === 0 ? "bg-[#f1effe] p-4" : "bg-white p-4"} key={label}>
              <p className="text-xs font-medium text-slate-600">{label}</p>
              <p className="my-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
              <p className="text-xs text-slate-500">{note}</p>
            </div>
          ))}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full whitespace-nowrap text-right text-sm tabular-nums">
            <thead className="text-xs text-slate-500">
              <tr>
                {["Platzierung", "Angezeigt", "Klicks", "Ausgeliefert", "Übersprungen", "Geschlossen"].map(
                  (label) => (
                    <th
                      scope="col"
                      key={label}
                      className="px-3 py-2 font-medium first:pl-0 first:text-left last:pr-0"
                    >
                      {label}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {downloadSources.map((source) => (
                <tr key={source} className="border-t border-slate-900/10">
                  <th scope="row" className="py-2.5 pr-3 text-left font-medium">
                    {placements[source]}
                  </th>
                  <td className="px-3">
                    {["navigation", "sidebar"].includes(source) ? "–" : format(count("shown", source))}
                  </td>
                  <td className="px-3">{format(count("click", source))}</td>
                  <td className="px-3 font-semibold text-[#5145ad]">{format(count("sent", source))}</td>
                  <td className="px-3">{source === "setup" ? format(count("skip", source)) : "–"}</td>
                  <td>{source === "popup" ? format(count("dismiss", source)) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap gap-x-6 gap-y-2 border-t pt-4 text-sm">
          <span className="font-medium">Ausgeliefert für</span>
          {["Windows", "macOS", "Linux"].map((platform) => (
            <span key={platform} className="text-slate-600">
              {platform}{" "}
              <strong className="ml-1 text-slate-950">
                {format(
                  rows
                    .filter((row) => row.platform === platform && row.event === "sent")
                    .reduce((n, row) => n + row.count, 0),
                )}
              </strong>
            </span>
          ))}
        </div>
        <p className="text-xs leading-5 text-slate-500">
          Die Klickrate zählt den ersten Download-Klick je Einrichtung. „Ausgeliefert“ zählt vom Server
          vollständig gelesene Dateien, auch bei erneutem Download. Eine erfolgreiche Installation lässt sich
          daraus nicht ableiten. Verbindungen und Einstempelungen zählen als einzelne Aktionen ohne
          Personenbezug.
        </p>
      </CardContent>
    </Card>
  );
}
