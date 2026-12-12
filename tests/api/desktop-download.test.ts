import { describe, it, expect } from "vitest";
import { desktopOffer } from "@/lib/desktop-download";
import type { DesktopCatalog, DesktopDownload } from "@/config/server/desktop-releases";

function file(platform: DesktopDownload["platform"], extension: string): DesktopDownload {
  return { platform, extension, size: 100, href: "/api/desktop/download/" + platform + extension };
}
const win = file("windows-x86_64", ".exe");
const linux = file("linux-x86_64", ".AppImage");
const silicon = file("darwin-aarch64", ".dmg");
const intel = file("darwin-x86_64", ".dmg");
const catalog: DesktopCatalog = {
  version: "1.2.3",
  downloads: [win, file("linux-x86_64", ".deb"), linux, silicon, intel],
};
const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15";
const windows = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";
describe("OS-aware desktop downloads", () => {
  it("selects only the designated Windows or Linux package", () => {
    expect(desktopOffer(catalog, windows, 10)?.file).toBe(win);
    expect(
      desktopOffer(catalog, "Windows NT 10.0; WOW64", 0, { architecture: "x86", bitness: "32", wow64: true })
        ?.file,
    ).toBe(win);
    expect(desktopOffer(catalog, "X11; Linux x86_64", 0)?.file).toBe(linux);
    expect(desktopOffer(catalog, "X11; Linux", 0, { architecture: "x86", bitness: "64" })?.file).toBe(linux);
    expect(desktopOffer({ ...catalog, downloads: [win] }, "Linux x86_64", 0)).toBeNull();
  });
  it("only preselects a Mac disk image when the CPU is known", () => {
    expect(desktopOffer(catalog, mac, 0, { architecture: "arm" })?.file).toBe(silicon);
    expect(desktopOffer(catalog, mac, 0, { architecture: "x86" })?.file).toBe(intel);
    expect(desktopOffer(catalog, mac, 0)?.file).toBeUndefined();
    expect(desktopOffer(catalog, mac, 0)?.choices).toEqual([silicon, intel]);
    const single = { ...catalog, downloads: [intel] };
    expect(desktopOffer(single, mac, 0, { architecture: "arm" })).toBeNull();
    expect(desktopOffer(single, mac, 0)).toBeNull();
  });
  it.each([
    "Linux; Android 14; Mobile",
    "X11; CrOS x86_64",
    "iPhone",
    "Windows NT 10.0; ARM64",
    "Linux aarch64",
    "Linux i686",
    "Linux",
    "unknown",
  ])("does not push an unsuitable installer for %s", (agent) => {
    expect(desktopOffer(catalog, agent, 0)).toBeNull();
  });
  it("respects architecture hints and excludes iPads posing as Macs", () => {
    expect(desktopOffer(catalog, windows, 0, { architecture: "arm", bitness: "64" })).toBeNull();
    expect(desktopOffer(catalog, windows, 0, { architecture: "x86", bitness: "32" })).toBeNull();
    expect(desktopOffer(catalog, mac, 5)).toBeNull();
  });
});
