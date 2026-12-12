import type { DesktopCatalog, DesktopDownload } from "@/config/server/desktop-releases";
import type { DesktopSystem } from "@/types/desktop-analytics";

export type DesktopOffer = {
  system: DesktopSystem;
  version: string;
  file?: DesktopDownload;
  choices: DesktopDownload[];
};
type Hints = { architecture?: string; bitness?: string; wow64?: boolean };

export function detectSystem(agent: string, touches: number): DesktopSystem | null {
  if (/android|iphone|ipad|ipod|mobile|cros|windows phone/i.test(agent)) return null;
  if (/Windows NT/i.test(agent)) return "Windows";
  if (/Macintosh/i.test(agent) && touches < 2) return "macOS";
  if (/Linux/i.test(agent)) return "Linux";
  return null;
}

export function desktopOffer(
  catalog: DesktopCatalog,
  agent: string,
  touches: number,
  hints: Hints = {},
): DesktopOffer | null {
  const system = detectSystem(agent, touches);
  if (!system) return null;
  const arm = hints.architecture === "arm" || /aarch64|arm(?:64|v\d)/i.test(agent);
  const x86 = hints.architecture === "x86";
  if ((hints.bitness === "32" && !hints.wow64) || /i[3-6]86|Win32; x86|ppc64|riscv|s390x/i.test(agent))
    return null;
  let choices: DesktopDownload[];
  if (system === "macOS") {
    // Safari can report Intel on Apple Silicon. Only select a specific chip
    // when the browser supplied architecture information.
    choices = catalog.downloads.filter((d) => d.extension === ".dmg" && d.platform.startsWith("darwin-"));
    if (arm || x86)
      choices = choices.filter((d) => d.platform === (arm ? "darwin-aarch64" : "darwin-x86_64"));
    if (!choices.length || (!arm && !x86 && choices.length < 2)) return null;
    return { system, version: catalog.version, choices, file: arm || x86 ? choices[0] : undefined };
  }
  if (arm || (hints.architecture && !x86)) return null;
  if (system === "Linux" && !/x86_64|amd64/i.test(agent) && !(x86 && hints.bitness === "64")) return null;
  if (
    system === "Windows" &&
    !/Win64|WOW64|x64/i.test(agent) &&
    !(x86 && hints.bitness === "64") &&
    !hints.wow64
  )
    return null;
  choices = catalog.downloads.filter((d) =>
    system === "Linux"
      ? d.platform === "linux-x86_64" && d.extension === ".AppImage"
      : d.platform === "windows-x86_64" && d.extension === ".exe",
  );
  return choices.length ? { system, version: catalog.version, choices, file: choices[0] } : null;
}

export function fileSystem(file: DesktopDownload): DesktopSystem {
  return file.platform.startsWith("darwin-")
    ? "macOS"
    : file.platform.startsWith("windows-")
      ? "Windows"
      : "Linux";
}
