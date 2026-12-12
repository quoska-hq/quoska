import { desktopRelease } from "@/config/server/desktop-releases";

export async function GET() {
  const release = await desktopRelease();
  const headers = { "Cache-Control": "no-store" };
  return release && Object.keys(release.update.platforms).length
    ? Response.json(release.update, { headers })
    : new Response(null, { status: 204, headers });
}
