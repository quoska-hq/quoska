"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Card } from "@/components/ui/card";

export function ReviewCard({ selected, children }: { selected: boolean; children: ReactNode }) {
  const card = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!selected) return;
    const frame = requestAnimationFrame(() => {
      const element = card.current;
      if (!element) return;
      element.focus({ preventScroll: true });
      // Skip the global smooth scroll when navigating into a long queue.
      element.scrollIntoView({
        behavior: "instant",
        block: element.offsetHeight > window.innerHeight - 160 ? "start" : "center",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [selected]);

  return (
    <Card
      ref={card}
      tabIndex={selected ? -1 : undefined}
      aria-current={selected || undefined}
      className="shadow-none scroll-my-20 aria-current:border-brand aria-current:bg-[#f7f6ff] aria-current:ring-1 aria-current:ring-brand aria-current:outline-none"
    >
      {children}
    </Card>
  );
}

export function ReviewTargetMissing() {
  return (
    <p role="status" className="rounded-sm bg-muted px-4 py-3 text-sm">
      Die Anfrage aus der Benachrichtigung ist nicht mehr offen.
    </p>
  );
}
