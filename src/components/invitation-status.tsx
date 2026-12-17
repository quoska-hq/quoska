"use client";

import { useEffect, useState } from "react";
import { MailPlus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTimeDE } from "@/config/client/date-utils";

export function InvitationStatus({ sentAt, isAdmin, busy, sending, resend }: {
  sentAt?: string | null;
  isAdmin: boolean;
  busy: boolean;
  sending: boolean;
  resend: () => void;
}) {
  const [now, setNow] = useState(0);
  const sent = sentAt ? Date.parse(sentAt) : 0;
  const expires = sent + 86_400_000;
  useEffect(() => {
    if (!sent) return;
    let timer: ReturnType<typeof setTimeout>;
    function tick() {
      // eslint-disable-next-line @quoska/legal/no-client-timestamps -- display only, Auth verifies expiry on the server
      const current = Date.now();
      setNow(current);
      if (current < expires) {
        timer = setTimeout(tick, current < sent + 60_000 ? 1000 : Math.min(expires - current, 60_000));
      }
    }
    tick();
    return () => clearTimeout(timer);
  }, [sent, expires]);
  const wait = now && sent ? Math.max(0, Math.ceil((sent + 60_000 - now) / 1000)) : 0;
  return (
    <div className="mt-2.5 space-y-2">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge variant="secondary" className="border-0 bg-amber-100 text-amber-900">Einladung ausstehend</Badge>
        {!!sent && !!now && <span className="text-xs text-slate-600">
          {now >= expires ? "Link abgelaufen" : "Gültig bis " + formatDateTimeDE(expires) + " Uhr"}
        </span>}
      </div>
      {isAdmin && (
        <Button size="sm" variant="outline" className="h-8 border-indigo-200 text-indigo-800"
          onClick={resend} disabled={busy || wait > 0}>
          <MailPlus />
          {sending ? "Wird gesendet …" : wait ? `Erneut senden in ${wait} s` : "Einladung erneut senden"}
        </Button>
      )}
    </div>
  );
}
