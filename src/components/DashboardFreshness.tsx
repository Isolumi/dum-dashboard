import { retryVisibleEvent } from "#/hooks/usePollingRefresh";
import { ClockAlert, CloudOff, TriangleAlert } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "./ui/popover";

type Source = { time: number | null; state: "Stale" | "Refresh failed"; refreshing: boolean };
type Report = (name: string, source: Source | null) => void;
const ReportContext = createContext<Report | null>(null);
const Delays = createContext<Record<string, Source>>({});

export function DashboardFreshness({ children }: { children: ReactNode }) {
  const [delayed, setDelayed] = useState<Record<string, Source>>({});
  const report = useCallback<Report>((name, source) => {
    setDelayed((previous) => {
      if (!source && !previous[name]) return previous;
      const next = { ...previous };
      if (source) next[name] = source;
      else delete next[name];
      return next;
    });
  }, []);
  return (
    <ReportContext.Provider value={report}>
      <Delays.Provider value={delayed}>{children}</Delays.Provider>
    </ReportContext.Provider>
  );
}

export function useDelayedSource(
  name: string,
  time: number | null,
  failed: boolean,
  refreshing: boolean,
  staleAfter: number,
) {
  const report = useContext(ReportContext);
  useEffect(() => {
    if (!report) return;
    const remaining = time === null ? Infinity : time + staleAfter - Date.now();
    const show = (state: Source["state"]) => report(name, { time, state, refreshing });
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Only the open popover shows activity. Polling alone never raises a warning.
    if (failed) show("Refresh failed");
    else if (remaining <= 0) show("Stale");
    else if (time !== null) timer = setTimeout(() => show("Stale"), remaining);
    return () => {
      clearTimeout(timer);
      report(name, null);
    };
  }, [report, name, time, failed, refreshing, staleAfter]);
}

function savedAt(time: number | null) {
  if (time === null) return "No saved data";
  const date = new Date(time);
  return date.toDateString() === new Date().toDateString()
    ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })
    : date.toLocaleString([], {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
}

export function FreshnessIndicator() {
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  const sources = Object.entries(useContext(Delays));
  if (!sources.length && !offline) return null;
  const failed = sources.some(([, s]) => s.state === "Refresh failed");
  const busy = sources.length > 0 && sources.every(([, s]) => s.refreshing);
  const label = offline ? "Offline" : failed ? "Refresh failed" : "Stale";
  const Icon = offline ? CloudOff : failed ? TriangleAlert : ClockAlert;
  return (
    <Popover>
      <PopoverTrigger
        aria-label={
          sources.length ? `Stale data for ${sources.map(([name]) => name).join(", ")}` : "Offline"
        }
        title={label}
        className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-health-unknown hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Icon aria-hidden className="size-3.5" />
        <span className="hidden @min-[60rem]/topbar:inline" role="status">
          {label}
        </span>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 max-w-[calc(100vw-1rem)] p-3 text-xs">
        <PopoverTitle className="text-sm">{label}</PopoverTitle>
        {sources.length > 0 && <p className="text-muted-foreground">Last successful refresh</p>}
        {sources.map(([name, { time, state, refreshing }]) => (
          <div key={name} className="flex items-center justify-between gap-2">
            <div>
              {name}
              <div className="text-muted-foreground">
                {refreshing && !offline ? "Refreshing…" : state}
              </div>
            </div>
            <span className="tabular-nums text-muted-foreground">{savedAt(time)}</span>
          </div>
        ))}
        <p className="text-muted-foreground">
          {offline ? "Updates resume when you reconnect." : "Updates will retry automatically."}
        </p>
        <button
          type="button"
          className="min-h-9 rounded-md bg-accent font-medium hover:text-primary disabled:opacity-70"
          disabled={offline || busy}
          onClick={() => window.dispatchEvent(new Event(retryVisibleEvent))}
        >
          {busy && !offline ? "Refreshing…" : "Retry now"}
        </button>
      </PopoverContent>
    </Popover>
  );
}
