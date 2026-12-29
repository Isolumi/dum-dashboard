import { useState } from "react";
import type { Snapshot } from "@shared/homelab/contracts";
import { HomelabCache } from "#/homelab/useHomelabSnapshot";
import { DashboardFreshness, FreshnessIndicator } from "#/components/DashboardFreshness";
import { Link, useRouterState, Outlet, createFileRoute } from "@tanstack/react-router";
import { NavbarClock } from "#/components/NavbarClock";
import { SidebarInset, SidebarProvider, SidebarTrigger } from "#/components/ui/sidebar";
import { PageLocation, QuickJump } from "#/components/QuickJump";
import { AppSidebar } from "#/components/AppSidebar";

export const Route = createFileRoute("/_layout")({
  component: LayoutComponent,
});

function LayoutComponent() {
  const overview = useRouterState({ select: (s) => s.location.pathname === "/" });
  const [navigation, setNavigation] = useState({ overview, open: !overview });
  if (navigation.overview !== overview) setNavigation({ overview, open: !overview });
  const [snapshots] = useState(() => new Map<string, Snapshot<unknown>>());
  return (
    <DashboardFreshness>
      <SidebarProvider
        open={navigation.open}
        onOpenChange={(open) => setNavigation({ overview, open })}
      >
        <a
          className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-primary focus:p-3 focus:text-primary-foreground"
          href="#page-content"
        >
          Skip to content
        </a>
        <AppSidebar overview={overview} />
        <SidebarInset className="min-w-0">
          <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 border-b bg-background px-2 sm:gap-3 sm:px-5">
            <SidebarTrigger className="size-10 text-muted-foreground sm:size-8" />
            <Link
              to="/"
              className={`flex items-center gap-2.5 font-semibold tracking-tight ${overview && !navigation.open ? "" : "md:hidden"}`}
            >
              <img src="/favicon.ico" alt="" className="size-6" />
              DumQ
            </Link>
            <NavbarClock part="date" />
            <PageLocation />
            <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-4">
              <FreshnessIndicator />
              <QuickJump />
              <NavbarClock part="time" />
            </div>
          </header>
          <HomelabCache.Provider value={snapshots}>
            <div id="page-content" tabIndex={-1} className="min-w-0 outline-none">
              <Outlet />
            </div>
          </HomelabCache.Provider>
        </SidebarInset>
      </SidebarProvider>
    </DashboardFreshness>
  );
}
