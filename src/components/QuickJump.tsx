import { useNavigate, useRouterState } from "@tanstack/react-router";
import { ArrowRight, Check, LayoutGrid, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { JumpAurora } from "./JumpAurora";
import { tools } from "#/tools/registry";
import { Dialog, DialogContent, DialogTitle } from "./ui/dialog";

const destinations = [
  { label: "Overview", route: "/", icon: LayoutGrid },
  ...tools
    .filter((tool) => !tool.overviewOnly)
    .flatMap((tool) => [
      tool,
      ...(tool.children ?? [])
        .filter((child) => child.route !== tool.route)
        .map((child) => ({
          label: tool.label + " / " + child.label,
          route: child.route,
          icon: tool.icon,
        })),
    ]),
];

export function PageLocation() {
  const pathname = useRouterState({
    select: (state) => state.location.pathname.replace(/\/+$/, "") || "/",
  });
  const label = destinations.find((item) => item.route === pathname)?.label ?? "DumQ";
  useEffect(() => {
    document.title = label === "DumQ" ? label : label + " · DumQ";
  }, [label]);
  return (
    <span className="sr-only" title={label}>
      {label}
    </span>
  );
}

export function QuickJump() {
  const [isMac, setIsMac] = useState(false);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useId();
  const navigate = useNavigate();
  const path = useRouterState({
    select: (state) => state.location.pathname.replace(/\/+$/, "") || "/",
  });
  const words = query.toLowerCase().trim().split(/\s+/);
  const matches = destinations.filter((item) =>
    words.every((word) => item.label.toLowerCase().includes(word)),
  );

  function show() {
    setActive(0);
    setQuery("");
    setOpen(true);
  }
  useEffect(() => {
    setIsMac(/Mac/.test(navigator.platform));
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.altKey ||
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== "k"
      )
        return;
      if (document.querySelector('[role="dialog"],[aria-modal="true"]')) return;
      event.preventDefault();
      show();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  function jump(index: number) {
    const match = matches[index];
    if (!match) return;
    setOpen(false);
    void navigate({ to: match.route });
  }

  return (
    <>
      <div className="relative isolate min-w-0">
        <JumpAurora />
        <button
          ref={trigger}
          type="button"
          onClick={show}
          aria-label="Jump to a page"
          aria-keyshortcuts="Meta+K Control+K"
          aria-haspopup="dialog"
          className="jump-trigger flex h-[33px] w-full items-center justify-center gap-2 rounded-lg border px-2 text-xs whitespace-nowrap @min-[22rem]/topbar:justify-start @min-[40rem]/topbar:pl-3"
        >
          <Search className="size-4 shrink-0 text-sidebar-primary-foreground" aria-hidden />
          <span className="hidden @min-[22rem]/topbar:inline @min-[40rem]/topbar:hidden">
            Jump to
          </span>
          <span className="hidden @min-[40rem]/topbar:inline">Jump to a page…</span>
          <kbd className="ml-auto hidden rounded-[5px] border border-foreground/10 bg-foreground/5 px-1.5 font-sans text-[11px] @min-[40rem]/topbar:block">
            {isMac ? "⌘ " : "Ctrl "}K
          </kbd>
        </button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          initialFocus={input}
          finalFocus={trigger}
          className="max-w-lg"
          closeLabel="Close page search"
          closeButtonSize="touch"
        >
          <DialogTitle className="sr-only">Jump to a page</DialogTitle>
          <div className="flex items-center gap-3 border-b px-4 pr-14">
            <Search aria-hidden className="size-4 shrink-0 text-muted-foreground" />
            <input
              ref={input}
              role="combobox"
              aria-label="Find a page"
              aria-controls={list}
              aria-expanded="true"
              aria-autocomplete="list"
              aria-activedescendant={matches.length ? list + "-" + active : undefined}
              autoComplete="off"
              placeholder="Find a page…"
              value={query}
              className="h-14 min-w-0 flex-1 bg-transparent outline-none"
              onChange={(e) => {
                setQuery(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing || !matches.length) return;
                if (e.key === "Enter") {
                  e.preventDefault();
                  jump(active);
                }
                if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                  e.preventDefault();
                  const index =
                    (active + (e.key === "ArrowDown" ? 1 : -1) + matches.length) % matches.length;
                  setActive(index);
                  document
                    .getElementById(list + "-" + index)
                    ?.scrollIntoView?.({ block: "nearest" });
                }
              }}
            />
          </div>
          <div
            role="listbox"
            aria-label="Pages"
            id={list}
            className="max-h-[50dvh] overflow-y-auto p-2"
          >
            {matches.map(({ icon: Icon, label, route }, i) => (
              <div
                key={route}
                role="option"
                id={list + "-" + i}
                aria-selected={i === active}
                className="flex min-h-11 cursor-pointer items-center gap-3 rounded-md px-3 text-sm text-muted-foreground aria-selected:bg-accent aria-selected:text-foreground"
                onMouseMove={() => setActive(i)}
                onClick={() => jump(i)}
              >
                <Icon className="size-4" />
                {label}
                {path === route ? (
                  <Check aria-label="Current page" className="ml-auto size-4 text-primary" />
                ) : i === active ? (
                  <ArrowRight className="ml-auto size-4" />
                ) : null}
              </div>
            ))}
          </div>
          {!matches.length && (
            <p role="status" className="px-5 pb-6 text-sm text-muted-foreground">
              No matching pages. Try a shorter name.
            </p>
          )}
          <div className="hidden gap-5 border-t px-5 py-3 text-xs text-muted-foreground sm:flex">
            <span>↑ ↓ &nbsp; Navigate</span>
            <span>↵ &nbsp; Open</span>
            <span>Esc &nbsp; Close</span>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
