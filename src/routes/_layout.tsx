import { useState } from "react";
import type { Snapshot } from "@shared/homelab/contracts";
import { HomelabCache } from "#/homelab/useHomelabSnapshot";
import { DashboardFreshness, FreshnessIndicator } from "#/components/DashboardFreshness";
import { Outlet, createFileRoute } from "@tanstack/react-router";
import { NavbarClock } from "#/components/NavbarClock";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "#/components/ui/sidebar";
import { AppSidebar } from "#/components/AppSidebar";

export const Route = createFileRoute("/_layout")({
  component: LayoutComponent,
});

function LayoutComponent() {
  const [snapshots] = useState(() => new Map<string, Snapshot<unknown>>());
  return (
    <DashboardFreshness>
      <SidebarProvider>
        <AppSidebar />
        <SidebarInset>
          <header className="flex h-12 shrink-0 items-center border-b border-border px-4">
            <SidebarTrigger />
            <div className="ml-auto flex items-center gap-2 sm:gap-4">
              <FreshnessIndicator />
              <NavbarClock />
            </div>
          </header>
          <HomelabCache.Provider value={snapshots}>
            <Outlet />
          </HomelabCache.Provider>
        </SidebarInset>
      </SidebarProvider>
    </DashboardFreshness>
  );
}
