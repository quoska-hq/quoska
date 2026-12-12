import { desktopRelease } from "@/config/server/desktop-releases";

export async function GET() {
  const release = await desktopRelease();
  return Response.json(release?.catalog ?? null, { headers: { "Cache-Control": "no-store" } });
}
