export const downloadSources = ["setup", "popup", "page", "navigation", "sidebar"] as const;
export type DownloadSource = (typeof downloadSources)[number];
export type DesktopSystem = "Windows" | "Linux" | "macOS";
export type DesktopWebEvent = "shown" | "click" | "skip" | "dismiss";
export type DesktopMetric =
  | { source: DownloadSource; platform: DesktopSystem; event: DesktopWebEvent | "sent" }
  | { source: "app"; platform: "all"; event: "connected" | "clock_in" };

export type DesktopCount = DesktopMetric & { count: number };
