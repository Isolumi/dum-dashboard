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
          <header className="dashboard-header @container/topbar sticky top-0 z-20 shrink-0 overflow-clip">
            <div className="mx-auto grid h-[55px] max-w-[106rem] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 px-2 @min-[40rem]/topbar:grid-cols-[1fr_clamp(270px,28cqw,410px)_1fr] @min-[40rem]/topbar:px-6">
              <div className="flex items-center gap-2 @min-[40rem]/topbar:gap-4">
                <SidebarTrigger className="size-10 text-muted-foreground sm:-ml-1.5 sm:size-8" />
                <Link
                  to="/"
                  aria-label="DumQ"
                  className={`flex items-center gap-2 font-semibold tracking-tight ${overview && !navigation.open ? "" : "md:hidden"}`}
                >
                  <img
                    src="/favicon.ico"
                    alt=""
                    className="size-[22px] [image-rendering:pixelated]"
                  />
                  <span className="hidden @min-[22rem]/topbar:inline">DumQ</span>
                </Link>
                <PageLocation />
              </div>
              <QuickJump />
              <div className="flex items-center justify-end gap-1 @min-[40rem]/topbar:gap-3">
                <FreshnessIndicator />
                <NavbarClock />
              </div>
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
