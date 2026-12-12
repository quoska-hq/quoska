"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSupabase } from "@/providers/supabase-provider";
import type { OwnTimeTracking } from "@/types/time-tracking";

export function useOwnTimeTracking() {
  const cache = useQueryClient();
  const { user } = useSupabase();
  const queryKey = ["ownTimeTracking", user?.id];
  const query = useQuery<OwnTimeTracking>({ queryKey, enabled: Boolean(user), staleTime: 0, refetchOnMount: "always", queryFn: async () => {
    const response = await fetch("/api/v1/settings/my-time-tracking");
    const body = await response.json();
    if (!response.ok || !body.data) throw new Error(body.error ?? "Auswahl konnte nicht geladen werden.");
    return body.data;
  }});
  const mutation = useMutation({ mutationFn: async (enabled: boolean): Promise<OwnTimeTracking> => {
    const response = await fetch("/api/v1/settings/my-time-tracking", {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ enabled }),
    });
    const body = await response.json();
    if (!response.ok || !body.data) throw new Error(body.error ?? "Auswahl konnte nicht gespeichert werden.");
    return body.data;
  }, onSuccess: async (data) => {
    cache.setQueryData(queryKey, data);
    await Promise.all(["adminCockpit", "startGuide", "clockStatus", "weeklyReport", "presence"].map(key => cache.invalidateQueries({ queryKey: [key] })));
  }});
  return { ...query, save: mutation.mutate, saving: mutation.isPending, saveError: mutation.error };
}
