"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { useSupabase } from "@/providers/supabase-provider";
import { DesktopInvitation } from "@/components/marketing/desktop-download";
import { useOwnTimeTracking } from "@/hooks/use-own-time-tracking";
import { Sidebar } from "@/components/sidebar";
import { BottomNav } from "@/components/bottom-nav";
import { AppHeader } from "@/components/app-header";
import { PresencePanel } from "@/components/presence-panel";
import { ClockTabTitle } from "@/components/clock-tab-title";
import { FeedbackInvitation } from "@/components/feedback-invitation";
import type { ReactNode } from "react";
import type { Role } from "@/types";

interface AppShellProps {
  role: Role;
  userName: string;
  isAnalyticsAdmin: boolean;
  children: ReactNode;
}

function DesktopPrompt() {
  const { data } = useOwnTimeTracking();
  return data?.enabled ? <DesktopInvitation /> : null;
}

export function AppShell({ role, userName, isAnalyticsAdmin, children }: AppShellProps) {
  const { supabase } = useSupabase();
  const [presenceOpen, setPresenceOpen] = useState(false);
  const pathname = usePathname();
  const firstRoute = useRef(true);

  // Close the presence panel automatically when navigating between pages.
  // Skip the initial mount so we don't setState on first render.
  useEffect(() => {
    if (firstRoute.current) {
      firstRoute.current = false;
      return;
    }
    setPresenceOpen(false);
  }, [pathname]);

  async function handleSignOut() {
    try {
      await supabase.auth.signOut();
    } catch {
      // signOut may fail — still clear cookie and redirect
    }
    // Explicitly clear Supabase auth cookies (belt-and-suspenders)
    document.cookie.split(';').forEach((c) => {
      const name = c.split('=')[0].trim();
      if (name.includes('auth-token')) {
        document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
      }
    });
    window.location.href = "/login";
  }

  return (
    <div className="min-h-dvh w-full min-w-0 overflow-x-clip bg-canvas">
      <Sidebar
        role={role}
        userName={userName}
        isAnalyticsAdmin={isAnalyticsAdmin}
        onSignOut={handleSignOut}
      />

      {/* Main content — offset for sidebar on desktop, padding for bottom nav on mobile */}
      <main className="min-w-0 pb-[calc(5rem+env(safe-area-inset-bottom))] md:pl-[260px] md:pb-0">
        <AppHeader
          presenceOpen={presenceOpen}
          onTogglePresence={() => setPresenceOpen((o) => !o)}
        />
        <div
          data-app-content
          className="mx-auto w-full min-w-0 max-w-6xl px-4 py-7 sm:px-6 sm:py-9 lg:px-10"
        >
          {children}
        </div>
      </main>

      <PresencePanel open={presenceOpen} onClose={() => setPresenceOpen(false)} />

      {/* Live clock timer in the browser tab title (display only) */}
      <ClockTabTitle />
      {(pathname === "/app/dashboard" || pathname === "/app/clock") && <DesktopPrompt />}
      <FeedbackInvitation />

      <BottomNav
        role={role}
        userName={userName}
        isAnalyticsAdmin={isAnalyticsAdmin}
        onSignOut={handleSignOut}
      />
    </div>
  );
}
