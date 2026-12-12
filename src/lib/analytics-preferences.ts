/** Optional measurement must respect browser privacy signals before reading storage. */
export function isAnalyticsOptedOut(): boolean {
  if (typeof window === "undefined") return true;
  return navigator.doNotTrack === "1" || navigator.doNotTrack === "yes"
    || (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true;
}
