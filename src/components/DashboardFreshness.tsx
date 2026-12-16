import { retryVisibleEvent } from "#/hooks/usePollingRefresh";
import { ClockAlert } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "./ui/popover";

type Report = (name: string, time: number | null) => void;
const ReportContext = createContext<Report | null>(null);
const Delays = createContext<Record<string, number>>({});

export function DashboardFreshness({ children }: { children: ReactNode }) {
  const [delayed, setDelayed] = useState<Record<string, number>>({});
  const report = useCallback<Report>((name, time) => {
    setDelayed((previous) => {
      if ((previous[name] ?? null) === time) return previous;
      const next = { ...previous };
      if (time === null) delete next[name];
      else next[name] = time;
      return next;
    });
  }, []);
  return (
    <ReportContext.Provider value={report}>
      <Delays.Provider value={delayed}>{children}</Delays.Provider>
    </ReportContext.Provider>
  );
}

export function useDelayedSource(name: string, time: number | null, failed: boolean) {
  const report = useContext(ReportContext);
  useEffect(() => {
    if (!report || time === null) return;
    const remaining = time + 30_000 - Date.now();
    const mark = () => report(name, time);
    if (failed || remaining <= 0) mark();
    const timer = !failed && remaining > 0 ? setTimeout(mark, remaining) : undefined;
    return () => {
      clearTimeout(timer);
      report(name, null);
    };
  }, [report, name, time, failed]);
}

export function FreshnessIndicator() {
  const [retrying, setRetrying] = useState(false);
  useEffect(() => {
    if (!retrying) return;
    const timer = setTimeout(() => setRetrying(false), 1500);
    return () => clearTimeout(timer);
  }, [retrying]);
  const sources = Object.entries(useContext(Delays));
  if (!sources.length) return null;
  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Stale data for ${sources.map(([name]) => name).join(", ")}`}
        className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-xs text-health-unknown hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ClockAlert aria-hidden className="size-3.5" />
        Stale
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 p-3 text-xs">
        <PopoverTitle className="text-xs">Last successful refresh</PopoverTitle>
        {sources.map(([name, time]) => (
          <div key={name} className="flex justify-between gap-3">
            {name}
            <time
              dateTime={new Date(time).toISOString()}
              className="tabular-nums text-muted-foreground"
            >
              {new Date(time).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
                second: "2-digit",
              })}
            </time>
          </div>
        ))}
        <p className="text-muted-foreground">Updates will retry automatically.</p>
        <button
          type="button"
          className="min-h-9 rounded-md bg-accent font-medium hover:text-primary disabled:opacity-70"
          disabled={retrying}
          onClick={() => {
            setRetrying(true);
            window.dispatchEvent(new Event(retryVisibleEvent));
          }}
        >
          {retrying ? "Retry requested" : "Retry now"}
        </button>
      </PopoverContent>
    </Popover>
  );
}
