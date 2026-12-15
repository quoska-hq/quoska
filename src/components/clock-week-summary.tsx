/**
 * WeekSummaryCard — shows this week's total worked minutes vs. target,
 * with an overtime/minus-hours indicator.
 */

"use client";

import type { WeekSummary } from "@/types/compliance";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { CalendarRange, TrendingUp } from "lucide-react";
import {
  formatDuration,
  formatDurationCompact,
} from "@/components/clock-format";

export function WeekSummaryCard({ weekSummary }: { weekSummary: WeekSummary }) {
  return (
    <Card size="sm" data-testid="clock-week-summary">
      <CardContent>
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-2">
            <CalendarRange className="size-3.5 text-muted-foreground" />
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Diese Woche bis heute
            </span>
          </div>
          <Badge variant="outline" className="text-[10px] rounded-full px-2">
            Soll: {formatDurationCompact(weekSummary.targetMinutes)}
          </Badge>
        </div>

        <div className="flex items-baseline gap-2 mb-3">
          <span className="text-2xl font-mono font-bold tracking-tight text-foreground tabular-nums">
            {formatDuration(weekSummary.totalMinutes)}
          </span>
        </div>

        <div className="h-2 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-1000 ease-out"
            style={{
              width: `${weekSummary.targetMinutes > 0
                ? Math.min((weekSummary.totalMinutes / weekSummary.targetMinutes) * 100, 100)
                : weekSummary.totalMinutes > 0 ? 100 : 0}%`,
              background: weekSummary.totalMinutes >= weekSummary.targetMinutes
                ? "#059669"
                : "#6658d3",
            }}
          />
        </div>

        {weekSummary.overtimeMinutes !== 0 && (
          <div className="flex items-center gap-1.5 mt-2">
            <TrendingUp className={`size-3 ${weekSummary.overtimeMinutes > 0 ? "text-emerald-500" : "text-muted-foreground"}`} />
            <p className={`text-xs font-medium ${
              weekSummary.overtimeMinutes > 0
                ? "text-emerald-600"
                : "text-muted-foreground"
            }`}>
              {weekSummary.overtimeMinutes > 0 ? "+" : ""}
              {formatDuration(Math.abs(weekSummary.overtimeMinutes))}{" "}
              {weekSummary.overtimeMinutes > 0 ? weekSummary.weeklyLimitMinutes === undefined ? "Überstunden" : "über Soll" : "Minusstunden"}
            </p>
          </div>
        )}
        {weekSummary.weeklyLimitMinutes !== undefined && (
          <p className="mt-2 text-xs text-muted-foreground">
            Höchstarbeitszeit {formatDuration(weekSummary.weeklyLimitMinutes)} · Überzeit{" "}
            {formatDuration(Math.max(0, weekSummary.totalMinutes - weekSummary.weeklyLimitMinutes))}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
