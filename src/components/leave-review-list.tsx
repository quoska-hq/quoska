/**
 * Leave Review List — Manager view of pending leave requests with approve/reject.
 */

"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { ApiResponse } from "@/types/api";
import { Button } from "@/components/ui/button";
import { ReviewCard, ReviewTargetMissing } from "@/components/review-card";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Check, X } from "lucide-react";

interface LeaveRequest {
  id: string;
  employee_id: string;
  employeeName?: string;
  type: string;
  start_date: string;
  end_date: string;
  work_days_count: number;
  reason: string | null;
  status: string;
}

interface LeaveReviewListProps {
  requestId?: string;
  requests?: LeaveRequest[];
  isLoading?: boolean;
}

export function LeaveReviewList({ requests, isLoading, requestId }: LeaveReviewListProps) {
  const queryClient = useQueryClient();

  // Fetch if no data passed in
  const { data: fetchedRequests, isLoading: fetching, isError, isFetchedAfterMount } = useQuery<LeaveRequest[]>({
    queryKey: ["pendingLeaveRequests"],
    refetchOnMount: requestId ? "always" : true,
    queryFn: async () => {
      const res = await fetch("/api/v1/leave-requests?status=pending");
      const json: ApiResponse<LeaveRequest[]> = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Anträge konnten nicht geladen werden.");
      return json.data ?? [];
    },
    enabled: !requests,
  });

  const items = requests ?? fetchedRequests ?? [];
  const loading = isLoading ?? fetching;

  const reviewMutation = useMutation({
    mutationFn: async ({ id, action, note }: { id: string; action: "approve" | "reject"; note?: string }) => {
      const res = await fetch(`/api/v1/leave-requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, review_note: note }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Fehler");
      return json;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["pendingLeaveRequests"] });
      queryClient.invalidateQueries({ queryKey: ["leaveRequests"] });
      queryClient.invalidateQueries({ queryKey: ["absenceCalendar"] });
    },
  });

  if (loading || (requestId && !requests && !isFetchedAfterMount)) return <Skeleton className="h-32 rounded-sm" />;

  if (isError && !requests) {
    return <p role="alert">Anträge konnten nicht geladen werden. Bitte lade die Seite erneut.</p>;
  }

  const missing = requestId && !items.some(item => item.id === requestId);
  if (items.length === 0) {
    if (missing) return <ReviewTargetMissing />;
    return (
      <Card>
        <CardContent className="py-6 text-center">
          <p className="text-sm text-muted-foreground">
            Keine ausstehenden Urlaubsanträge. Alles erledigt! ✅
          </p>
        </CardContent>
      </Card>
    );
  }

  const typeLabels: Record<string, string> = {
    urlaub: "Urlaub",
    sonderurlaub: "Sonderurlaub",
    unbezahlt: "Unbezahlter Urlaub",
  };

  return (
    <div className="space-y-2">
      {missing && <ReviewTargetMissing />}
      {reviewMutation.error && <p role="alert" className="text-sm text-red-700">{reviewMutation.error.message}</p>}
      {items.map((req) => (
        <ReviewCard key={req.id} selected={req.id === requestId}>
          <CardContent className="py-3 px-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex-1 min-w-0">
                <p className="mb-1 font-semibold text-slate-950 [overflow-wrap:anywhere]">
                  {req.employeeName || "Name nicht verfügbar"}
                </p>
                <p className="text-sm font-medium">
                  {typeLabels[req.type] ?? req.type} · {req.work_days_count} Tage
                </p>
                <p className="text-sm text-muted-foreground">
                  {fmtDate(req.start_date)} – {fmtDate(req.end_date)}
                </p>
                {req.reason && (
                  <p className="text-xs text-muted-foreground mt-1 [overflow-wrap:anywhere]">
                    {req.reason}
                  </p>
                )}
              </div>
              <div className="flex gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  className="border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                  onClick={() => reviewMutation.mutate({ id: req.id, action: "approve" })}
                  disabled={reviewMutation.isPending || !req.employeeName}
                  title="Genehmigen"
                >
                  <Check className="size-4" /> Genehmigen
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="text-slate-700 hover:bg-rose-50 hover:text-rose-800"
                  onClick={() => reviewMutation.mutate({ id: req.id, action: "reject" })}
                  disabled={reviewMutation.isPending || !req.employeeName}
                  title="Ablehnen"
                >
                  <X className="size-4" /> Ablehnen
                </Button>
              </div>
            </div>
          </CardContent>
        </ReviewCard>
      ))}
    </div>
  );
}

function fmtDate(iso: string): string {
  const [y, m, d] = iso.split("-");
  return `${d}.${m}.${y}`;
}
