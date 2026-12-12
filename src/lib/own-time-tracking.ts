export async function saveOwnTimeTracking(enabled: boolean): Promise<void> {
  const response = await fetch("/api/v1/settings/my-time-tracking", {
    method: "PATCH", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ enabled }),
  });
  if (!response.ok) throw new Error((await response.json()).error ?? "Auswahl konnte nicht gespeichert werden.");
}

export async function updateOwnProfile(body: Record<string, unknown>): Promise<void> {
  const response = await fetch("/api/v1/employees/me", {
    method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok || result.error) throw new Error(result.error || "Profil konnte nicht gespeichert werden.");
  if (typeof body.timeTrackingEnabled === "boolean") await saveOwnTimeTracking(body.timeTrackingEnabled);
}
