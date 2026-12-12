import { lstat, readFile } from "node:fs/promises";
import { join } from "node:path";

// The request may only select an exact name from this allowlist. Neither the
// server path nor the origin used by the updater comes from an HTTP header.
const formats = {
  "windows-x86_64": [".exe"],
  "linux-x86_64": [".AppImage", ".deb", ".rpm"],
  "darwin-aarch64": [".app.tar.gz", ".dmg"],
  "darwin-x86_64": [".app.tar.gz", ".dmg"],
} as const;

export type DesktopDownload = {
  platform: keyof typeof formats;
  extension: string;
  href: string;
  size: number;
};
export type DesktopCatalog = { version: string; downloads: DesktopDownload[] };

export async function desktopRelease() {
  const root = process.env.QUOSKA_RELEASE_DIR;
  const origin = process.env.QUOSKA_RELEASE_URL;
  if (!root || !origin) return null;
  const url = new URL(origin);
  if (
    url.origin !== origin ||
    !(url.protocol === "https:" || (url.protocol === "http:" && url.hostname === "127.0.0.1"))
  )
    return null;
  const version = (await readFile(join(root, "current.txt"), "utf8").catch(() => "")).trim();
  if (!/^\d+\.\d+\.\d+$/.test(version)) return null;

  const downloads: DesktopDownload[] = [];
  const platforms: Record<string, { url: string; signature: string }> = {};
  const files = new Map<string, { path: string; size: number }>();
  for (const platform of Object.keys(formats) as (keyof typeof formats)[]) {
    for (const extension of formats[platform]) {
      const file = `Quoska-${version}-${platform}${extension}`;
      const path = join(root, version, file);
      const stat = await lstat(path).catch(() => null);
      if (!stat?.isFile() || !stat.size) continue;
      const href = "/api/desktop/download/" + file;
      if (extension === formats[platform][0]) {
        const signature = (await readFile(path + ".sig", "utf8").catch(() => "")).trim();
        if (
          !/^[\w+/]+=*$/.test(signature) ||
          !Buffer.from(signature, "base64")
            .toString()
            .split(/\s/)
            .includes("version:" + version)
        )
          continue;
        platforms[platform] = { url: origin + href, signature };
      }
      files.set(file, { path, size: stat.size });
      if (extension !== ".app.tar.gz") downloads.push({ platform, extension, href, size: stat.size });
    }
  }
  // Never publish a partial set on the hosted download page or updater.
  if (origin === "https://quoska.de" && files.size !== Object.values(formats).flat().length) return null;
  return { files, catalog: { version, downloads }, update: { version, platforms } };
}
