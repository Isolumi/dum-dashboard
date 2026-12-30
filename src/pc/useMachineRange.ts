import { useEffect, useLayoutEffect, useState, useRef } from "react";
import { usePollingRefresh } from "#/hooks/usePollingRefresh";
export const ranges = ["5m", "1h", "24h", "7d"] as const;
export type Range = (typeof ranges)[number];
export type Machine = "lumilumi" | "dumachine";
export function useMachineRange(machine: Machine) {
  const key = "dumq:range:" + machine;
  const [range, setRange] = useState<Range>("5m");
  useLayoutEffect(() => {
    try {
      const value = localStorage.getItem(key);
      setRange(ranges.find((v) => v === value) ?? "5m");
    } catch {
      /* Defaults also work when storage is disabled. */
    }
  }, [key]);
  return {
    range,
    machine,
    select: (value: Range) => {
      setRange(value);
      try {
        localStorage.setItem(key, value);
      } catch {
        /* Keep the selection in memory. */
      }
    },
  };
}
export type RangeControl = ReturnType<typeof useMachineRange>;

// Keep the last successful response for each range. Cancel old requests during
// rapid switches and never plot a previous window under the newly selected label.
export function useReadings<T>(
  key: string,
  interval: number,
  fetcher: (signal: AbortSignal) => Promise<T>,
  enabled = true,
) {
  const [saved, save] = useState<Record<string, T>>({});
  const [failed, fail] = useState(false);
  const active = useRef<AbortController | null>(null);
  const latest = useRef(fetcher);
  useEffect(() => {
    latest.current = fetcher;
  });
  async function refresh() {
    if (!enabled || active.current || document.visibilityState === "hidden") return;
    const controller = new AbortController();
    active.current = controller;
    try {
      const data = await latest.current(controller.signal);
      if (!controller.signal.aborted) {
        save((values) => ({ ...values, [key]: data }));
        fail(false);
      }
    } catch {
      if (!controller.signal.aborted) fail(true);
    } finally {
      if (active.current === controller) active.current = null;
    }
  }
  useEffect(() => {
    fail(false);
    if (document.visibilityState === "hidden") {
      document.addEventListener("visibilitychange", refresh, { once: true });
    } else void refresh();
    return () => {
      document.removeEventListener("visibilitychange", refresh);
      active.current?.abort();
      active.current = null;
    };
  }, [key, enabled]);
  usePollingRefresh(refresh, interval, { skipWhilePending: true });
  return { data: saved[key] as T | undefined, failed, refresh };
}
