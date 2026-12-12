import { countDesktopEvent } from "@/services/desktopAnalyticsService";
import { fileSystem } from "@/lib/desktop-download";
import { downloadSources } from "@/types/desktop-analytics";
import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { desktopRelease } from "@/config/server/desktop-releases";

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const release = await desktopRelease();
  const entry = release?.files.get(file);
  if (!entry) return new Response(null, { status: 404 });
  const stream = createReadStream(entry.path);
  // Only UI links carry a source. The updater, direct links and HEAD probes do not count.
  const requestedSource = new URL(request.url).searchParams.get("source");
  const source = downloadSources.find((value) => value === requestedSource);
  const item = release?.catalog.downloads.find((d) => d.href === "/api/desktop/download/" + file);
  if (request.method === "GET" && source && item) {
    stream.once("end", () => {
      if (!request.signal.aborted && stream.bytesRead === entry.size) {
        countDesktopEvent(request.headers, { event: "sent", source, platform: fileSystem(item) });
      }
    });
  }
  return new Response(Readable.toWeb(stream, { strategy: { highWaterMark: 1 } }) as ReadableStream, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(entry.size),
      "Content-Disposition": `attachment; filename="${file}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
