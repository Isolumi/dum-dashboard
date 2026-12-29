import { Link, useMatchRoute } from "@tanstack/react-router";
import { LayoutGrid, type LucideIcon } from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarGroup,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "#/components/ui/sidebar";
import { SidebarAurora } from "./SidebarAurora";
import { tools } from "#/tools/registry";

function NavItem({
  label,
  route,
  icon: Icon,
  grouped = false,
}: {
  label: string;
  route: string;
  icon: LucideIcon;
  grouped?: boolean;
}) {
  const match = useMatchRoute();
  const { isMobile, setOpenMobile } = useSidebar();
  const active = Boolean(match({ to: route, fuzzy: grouped }));
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link to={route} activeOptions={{ exact: !grouped }} />}
        onClick={() => {
          if (isMobile) setOpenMobile(false);
        }}
        className="h-11 gap-3 px-3 text-muted-foreground hover:bg-transparent hover:text-foreground data-active:bg-transparent data-active:font-semibold data-active:text-foreground data-active:hover:bg-transparent data-active:hover:text-foreground group-data-[collapsible=icon]:data-active:text-primary group-data-[collapsible=icon]:data-active:bg-sidebar-primary md:h-9"
        isActive={active}
        tooltip={label}
      >
        <Icon aria-hidden />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function AppSidebar({ overview = false }: { overview?: boolean } = {}) {
  const { state, isMobile, openMobile } = useSidebar();
  const workspace = tools.filter((tool) => !tool.overviewOnly);
  const home = new Set(["cameras", "homelab"]);
  return (
    <Sidebar collapsible={overview ? "offcanvas" : "icon"}>
      <SidebarHeader className="h-[55px] justify-center border-b border-sidebar-border px-4 group-data-[collapsible=icon]:px-0">
        <div className="flex items-center gap-2.5 group-data-[collapsible=icon]:justify-center">
          <img src="/favicon.ico" alt="" className="size-6" />
          <span className="font-semibold tracking-tight text-foreground group-data-[collapsible=icon]:hidden">
            DumQ
          </span>
        </div>
      </SidebarHeader>
      <SidebarContent>
        <SidebarGroup className="p-3">
          <nav aria-label="Primary" className="relative isolate">
            {(isMobile ? openMobile : state === "expanded") && <SidebarAurora />}
            <SidebarMenu>
              <NavItem label="Overview" route="/" icon={LayoutGrid} />
            </SidebarMenu>
            {["Workspace", "Home"].map((label, index) => (
              <div
                key={label}
                className="mt-6 group-data-[collapsible=icon]:mt-3 group-data-[collapsible=icon]:border-t group-data-[collapsible=icon]:pt-3"
              >
                <p className="mb-2 px-3 text-xs font-medium text-muted-foreground group-data-[collapsible=icon]:hidden">
                  {label}
                </p>
                <SidebarMenu>
                  {workspace
                    .filter((t) => home.has(t.id) === Boolean(index))
                    .map((tool) => (
                      <NavItem key={tool.id} {...tool} grouped={!!tool.children?.length} />
                    ))}
                </SidebarMenu>
              </div>
            ))}
          </nav>
        </SidebarGroup>
      </SidebarContent>
      <SidebarRail />
    </Sidebar>
  );
}
