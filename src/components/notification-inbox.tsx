/**
 * NotificationInbox — Full notification list with read/mark-all actions.
 *
 * Shows all notifications: unread first, then read, sorted by date.
 * Supports polling, mark-read on click, and "Alle gelesen" bulk action.
 */

"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type { Notification } from "@/types/database";
import Link from "next/link";
import { notificationTarget } from "@/lib/notification-target";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import {
  ArrowRight,
  Bell,
  AlarmClock,
  AlertTriangle,
  CheckCircle,
  XCircle,
  Clock,
  Palmtree,
  type LucideIcon,
} from "lucide-react";

/** Local icon map overriding the emoji-based NOTIFICATION_ICON from types. */
const LUCIDE_ICON_MAP: Record<string, LucideIcon> = {
  forgot_clockout: AlarmClock,
  break_reminder: Clock,
  automatic_break_added: Clock,
  manual_time_added: CheckCircle,
  correction_request: AlertTriangle,
  correction_approved: CheckCircle,
  correction_rejected: XCircle,
  leave_request: Palmtree,
  leave_approved: CheckCircle,
  leave_rejected: XCircle,
};

function getNotificationIcon(type: string): LucideIcon {
  return LUCIDE_ICON_MAP[type] ?? Bell;
}

function getNotificationIconBg(type: string): string {
  if (type.endsWith("_approved")) return "bg-emerald-50 text-emerald-700";
  if (type.endsWith("_rejected")) return "bg-red-50 text-red-700";
  if (type.endsWith("_request")) return "bg-amber-50 text-amber-700";
  return "bg-[#efede7] text-[#6658d3]";
}

/** Format a relative time string like "vor 2 Stunden" */
// formatRelativeTime: Display-only relative time. Not a legal timestamp.
function formatRelativeTime(isoDate: string): string {
  // eslint-disable-next-line @quoska/legal/no-client-timestamps
  const diffMs = Date.now() - Date.parse(isoDate);
  const minutes = Math.floor(diffMs / 60_000);

  if (minutes < 1) return "Gerade eben";
  if (minutes < 60) return `vor ${minutes} Minute${minutes === 1 ? "" : "n"}`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `vor ${hours} Stunde${hours === 1 ? "" : "n"}`;

  const days = Math.floor(hours / 24); // eslint-disable-line @quoska/legal/enforce-max-working-hours
  return `vor ${days} Tag${days === 1 ? "" : "en"}`;
}

export function NotificationInbox() {
  const queryClient = useQueryClient();

  const { data: notifications, isLoading } = useQuery({
    queryKey: ["notifications"],
    queryFn: async () => {
      const res = await fetch("/api/v1/notifications");
      if (!res.ok) return [];
      const json = await res.json();
      return (json.data as Notification[]) ?? [];
    },
    refetchInterval: 30_000,
    refetchOnMount: "always",
  });

  const markReadMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/v1/notifications/${id}`, {
        method: "PATCH",
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["notificationUnreadCount"] });
    },
  });

  const markAllReadMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch("/api/v1/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "read_all" }),
      });
      return res.json();
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      queryClient.invalidateQueries({ queryKey: ["notificationUnreadCount"] });
    },
  });

  const unreadCount = notifications?.filter((n) => !n.read).length ?? 0;

  if (isLoading) {
    return (
      <div className="space-y-3">
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (!notifications || notifications.length === 0) {
    return (
      <div className="text-center py-16">
        <div className="mb-4 inline-flex size-14 items-center justify-center border border-slate-900/15 text-[#6658d3]">
          <Bell className="size-6" />
        </div>
        <p className="text-muted-foreground">
          Keine Benachrichtigungen
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {unreadCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-medium text-slate-700">
            <Badge variant="destructive" className="mr-2">
              {unreadCount}
            </Badge>
            {unreadCount === 1 ? "ungelesene Nachricht" : "ungelesene Nachrichten"}
          </p>
          <Button
            variant="link"
            size="sm"
            onClick={() => markAllReadMutation.mutate()}
            disabled={markAllReadMutation.isPending}
          >
            Alle gelesen
          </Button>
        </div>
      )}

      {/* Notification list */}
      <div className="border border-slate-900/15 bg-white">
        {notifications.map((notification, index) => {
          const IconComponent = getNotificationIcon(notification.type);
          const iconBg = getNotificationIconBg(notification.type);
          const isUnread = !notification.read;
          const target = notificationTarget(notification);
          const markRead = () => {
            if (isUnread) markReadMutation.mutate(notification.id);
          };

          return (
            <div key={notification.id}>
              {index > 0 && <Separator />}
              <div className={`flex items-center transition-colors hover:bg-muted/50 ${isUnread ? "bg-brand/[0.035]" : ""}`}>
                <button
                  type="button"
                  disabled={!isUnread}
                  onClick={markRead}
                  className="flex min-w-0 flex-1 items-start gap-2 px-3 py-4 text-left [overflow-wrap:anywhere] sm:gap-3 sm:px-4"
                >
                  <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center border border-current/15 ${iconBg}`}>
                    <IconComponent className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className={isUnread ? "text-sm font-semibold" : "text-sm font-medium"}>
                        {notification.title}
                      </span>
                      {isUnread && (
                        <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
                      )}
                    </span>
                    <span className="mt-0.5 block text-sm text-muted-foreground">
                      {notification.message}
                    </span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {formatRelativeTime(notification.created_at)}
                    </span>
                  </span>
                </button>
                {target && (
                  <Link
                    href={target.href}
                    prefetch={false}
                    onClick={markRead}
                    title={target.label}
                    aria-label={`${target.label} – ${notification.message}`}
                    className="mr-3 inline-flex size-11 shrink-0 items-center justify-center rounded-sm border border-brand/30 bg-white text-brand transition-colors hover:bg-brand hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:mr-4"
                  >
                    <ArrowRight className="size-5" aria-hidden="true" />
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
