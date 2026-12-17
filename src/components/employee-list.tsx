/**
 * EmployeeList — Client component showing active and deactivated employees.
 *
 * Uses React Query for data fetching and invalidation.
 */

"use client";

import { useState } from "react";
import { RotateCcw, CheckCircle2 } from "lucide-react";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEmployees } from "@/hooks/use-employees";
import type { Employee } from "@/types/database";
import { EmployeeAddDialog } from "@/components/employee-add-dialog";
import { EmployeeEditDialog } from "@/components/employee-edit-dialog";
import { Button } from "@/components/ui/button";
import { InvitationStatus } from "@/components/invitation-status";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { ROLE_LABELS } from "@/types/employee";
import { employeeScheduleForDate, formatWorkMinutes, totalScheduleMinutes } from "@/types/work-schedule";
import { formatDateFullDE, getLocalToday } from "@/config/client/date-utils";

export function EmployeeList({ isAdmin }: { isAdmin: boolean }) {
  const queryClient = useQueryClient();
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editEmployee, setEditEmployee] = useState<Employee | null>(null);
  const [showDeactivated, setShowDeactivated] = useState(false);
  const [deactivateError, setDeactivateError] = useState<string | null>(null);

  const { data: employeeData, isLoading, error: loadError, refetch } = useEmployees();

  const [restore, setRestore] = useState<Employee | null>(null);
  const access = useMutation({
    mutationFn: async ({ action, employee }: { action: "resend" | "reactivate"; employee: Employee }) => {
      const response = await fetch(`/api/v1/employees/${employee.id}/access`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Bitte prüfe den aktuellen Status.");
    },
    onSuccess: async (_, { action, employee }) => {
      await queryClient.invalidateQueries({ queryKey: ["employees"] });
      if (action === "reactivate") {
        setRestore(null);
        requestAnimationFrame(() => document.getElementById("member-" + employee.id)?.scrollIntoView({ block: "nearest" }));
      }
    },
    onError: () => { void refetch(); },
  });

  const deactivateMutation = useMutation({
    mutationFn: async (employeeId: string) => {
      const res = await fetch(`/api/v1/employees/${employeeId}`, {
        method: "PUT",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? "Fehler beim Deaktivieren");
      return json;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["employees"] });
      queryClient.invalidateQueries({ queryKey: ["projects"] });
      queryClient.invalidateQueries({ queryKey: ["projectAssignments"] });
      queryClient.invalidateQueries({ queryKey: ["projectTargets"] });
      queryClient.invalidateQueries({ queryKey: ["projectReport"] });
      queryClient.invalidateQueries({ queryKey: ["projectBalances"] });
    },
  });

  const handleDeactivate = (employee: Employee) => {
    access.reset();
    setDeactivateError(null);
    const name = `${employee.first_name} ${employee.last_name}`.trim();
    if (!confirm(`${name} wirklich deaktivieren?`)) return;
    deactivateMutation.mutate(employee.id, {
      onError: (err) => setDeactivateError(err.message),
    });
  };

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-16 w-full" />
      </div>
    );
  }

  if (!employeeData) {
    return (
      <Alert variant="destructive">
        <AlertDescription>
          {loadError?.message ?? "Mitarbeiter konnten nicht geladen werden."}
          <Button variant="outline" size="sm" onClick={() => refetch()}>Erneut laden</Button>
        </AlertDescription>
      </Alert>
    );
  }

  const active = employeeData.active;
  const deactivated = employeeData?.deactivated ?? [];
  const planStatus = employeeData?.planStatus;
  const atPlanLimit = planStatus && !planStatus.canAddMore;

  return (
    <div className="space-y-6">
      {deactivateError && (
        <Alert variant="destructive">
          <AlertDescription>{deactivateError}</AlertDescription>
        </Alert>
      )}

      {/* Header with add button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {active.length} aktive Mitarbeiter
        </p>
        {isAdmin && (
          atPlanLimit ? (
            <span className="text-sm text-muted-foreground">
              Max. {planStatus?.limit} Mitarbeiter in deinem Tarif.{" "}
              <a href="/app/settings#abrechnung" className="text-primary underline">
                Jetzt upgraden →
              </a>
            </span>
          ) : (
            <Button onClick={() => setShowAddDialog(true)}>
              Hinzufügen
            </Button>
          )
        )}
      </div>

      {/* Active employees */}
      {active.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center">
          <p className="text-sm text-muted-foreground">
            Noch keine Mitarbeiter hinzugefügt.
          </p>
        </div>
      ) : (
        <div className="rounded-lg border">
          {active.map((emp, index) => (
            <div key={emp.id} id={"member-" + emp.id}>
              {index > 0 && <Separator />}
              <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold [overflow-wrap:anywhere]">
                    {emp.first_name} {emp.last_name}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                    {emp.email} · {ROLE_LABELS[emp.role]}
                    {` · ${formatWorkMinutes(totalScheduleMinutes(employeeScheduleForDate(emp, employeeData.defaults.employmentStartDate)))}/Woche`}
                    {` · Eintritt ${formatDateFullDE(emp.employment_start_date ?? emp.created_at)}`}
                    {(emp.initial_overtime_minutes ?? 0) !== 0 &&
                      ` · Startsaldo ${formatOpeningBalance(emp.initial_overtime_minutes ?? 0)}`}
                  </p>
                  {employeeData.invitationStatus?.[emp.id] === true && (
                    <InvitationStatus
                      sentAt={employeeData.invitationSentAt?.[emp.id] ?? emp.invited_at}
                      isAdmin={isAdmin}
                      busy={access.isPending || deactivateMutation.isPending}
                      sending={access.isPending && access.variables.employee.id === emp.id}
                      resend={() => access.mutate({ employee: emp, action: "resend" })}
                    />
                  )}
                  {access.variables?.employee.id === emp.id && access.isSuccess && (
                    <p role="status" className="mt-2 flex items-center gap-1.5 text-xs font-medium text-emerald-800">
                      <CheckCircle2 className="size-4 shrink-0" />
                      {access.variables.action === "resend" ? "Einladung erneut gesendet. Der neue Link gilt 24 Stunden." : "Profil reaktiviert."}
                    </p>
                  )}
                  {access.variables?.employee.id === emp.id && access.error && (
                    <p role="alert" className="mt-2 text-sm text-red-700">{access.error.message}</p>
                  )}
                </div>
                {isAdmin && (
                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setEditEmployee(emp)}
                    >
                      Bearbeiten
                    </Button>
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={() => handleDeactivate(emp)}
                      disabled={deactivateMutation.isPending || access.isPending}
                    >
                      Deaktivieren
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Deactivated employees */}
      {deactivated.length > 0 && (
        <div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowDeactivated(!showDeactivated)}
            className="gap-2 px-0"
          >
            <span className={`transition-transform ${showDeactivated ? "rotate-90" : ""}`}>
              ▸
            </span>
            Deaktivierte Mitarbeiter ({deactivated.length})
          </Button>

          {showDeactivated && (
            <div className="mt-2 rounded-lg border bg-slate-50/50">
              {deactivated.map((emp, index) => (
                <div key={emp.id}>
                  {index > 0 && <Separator />}
                  <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                    <p className="text-sm font-medium [overflow-wrap:anywhere]">
                      {emp.first_name} {emp.last_name}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                      {emp.email} · {ROLE_LABELS[emp.role]}
                    </p>
                    </div>
                    {isAdmin && (
                      <Button variant="outline" size="sm" className="self-start sm:self-center"
                        disabled={access.isPending || deactivateMutation.isPending}
                        onClick={() => { access.reset(); setRestore(emp); }}>
                        <RotateCcw /> Reaktivieren
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {restore && (
        <Dialog open onOpenChange={open => { if (!open && !access.isPending) setRestore(null); }}>
          <DialogContent>
            <DialogTitle>Profil reaktivieren?</DialogTitle>
            <DialogDescription className="[overflow-wrap:anywhere]">
              {restore.first_name} {restore.last_name} ({restore.email}) erhält wieder Zugang
              als {ROLE_LABELS[restore.role]}. Zeiten und Einstellungen bleiben erhalten.
              Eine offene Einladung kannst du danach separat erneut senden.
            </DialogDescription>
            {atPlanLimit && <p role="alert">Das Mitarbeiterlimit deines Tarifs ist erreicht.</p>}
            {access.error && <p role="alert" className="text-red-700">{access.error.message}</p>}
            <DialogFooter>
              <Button variant="outline" disabled={access.isPending} onClick={() => setRestore(null)}>Abbrechen</Button>
              <Button disabled={access.isPending || !!atPlanLimit}
                onClick={() => access.mutate({ action: "reactivate", employee: restore })}>
                {access.isPending ? "Wird reaktiviert …" : "Reaktivieren"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}

      {/* Dialogs */}
      {showAddDialog && (
        <EmployeeAddDialog
          defaultBundesland={employeeData?.defaults.bundesland ?? null}
          defaultWorkSchedule={employeeData?.defaults.workSchedule ?? null}
          defaultEmploymentStartDate={employeeData?.defaults.employmentStartDate ?? ""}
          onClose={() => setShowAddDialog(false)}
          onSuccess={() => {
            setShowAddDialog(false);
            queryClient.invalidateQueries({ queryKey: ["employees"] });
          }}
        />
      )}

      {editEmployee && (
        <EmployeeEditDialog
          employee={editEmployee}
          today={employeeData?.defaults.employmentStartDate ?? getLocalToday()}
          onClose={() => setEditEmployee(null)}
          onSuccess={() => {
            setEditEmployee(null);
            queryClient.invalidateQueries({ queryKey: ["employees"] });
          }}
        />
      )}
    </div>
  );
}

function formatOpeningBalance(minutes: number): string {
  const value = minutes / 60;
  return `${value > 0 ? "+" : ""}${value.toLocaleString("de-DE")}h`;
}
