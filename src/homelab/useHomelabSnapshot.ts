import { retryVisibleEvent } from "#/hooks/usePollingRefresh";
import { createContext, useContext, useEffect, useRef, useState } from "react";

import type { Snapshot } from "@shared/homelab/contracts";

const REFRESH_INTERVAL_MS = 10_000;
const STALE_AFTER_MS = 30_000;
const REFRESH_ERROR = "Could not refresh homelab data";

// Per-layout memory only. Never persist infrastructure details or live logs.
export const HomelabCache = createContext<Map<string, Snapshot<unknown>> | null>(null);

export interface HomelabSnapshotOptions {
  view?: "machines" | "overview" | "cluster" | "services" | "deployments";
  refreshKey?: string;
}

export type HomelabSnapshotFetcher<T> = (signal: AbortSignal) => Promise<T>;

export interface HomelabSnapshotState<T> {
  snapshot: T;
  refreshing: boolean;
  error: string | null;
}

export function useHomelabSnapshot<T extends Snapshot<unknown>>(
  fetcher: HomelabSnapshotFetcher<T>,
  initialData: T,
  options?: HomelabSnapshotOptions,
): HomelabSnapshotState<T>;
export function useHomelabSnapshot<T extends Snapshot<unknown>>(
  fetcher: HomelabSnapshotFetcher<T>,
  initialData: T | null,
  options?: HomelabSnapshotOptions,
): HomelabSnapshotState<T | null>;
export function useHomelabSnapshot<T extends Snapshot<unknown>>(
  fetcher: HomelabSnapshotFetcher<T>,
  initialData: T | null,
  options: HomelabSnapshotOptions = {},
): HomelabSnapshotState<T | null> {
  const fetcherRef = useRef(fetcher);
  const mounted = useRef(false);
  const snapshots = useContext(HomelabCache);
  const key = options.view && [options.view, options.refreshKey].join(":");
  const [snapshot, setSnapshot] = useState<T | null>(() => {
    if (initialData || !key) return initialData;
    const saved = snapshots?.get(key) as T | undefined;
    if (!saved) return null;
    const age = Date.now() - Date.parse(saved.observedAt);
    return age > STALE_AFTER_MS ? { ...saved, stale: true, status: "unknown" } : saved;
  });
  const [refreshing, setRefreshing] = useState(initialData === null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetcherRef.current = fetcher;
  }, [fetcher]);

  useEffect(() => {
    let cancelled = false;
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    let pending = false;
    let lastRefresh = Date.now();
    let retained = snapshot?.data != null;
    if (key && initialData?.data && !mounted.current) snapshots?.set(key, initialData);

    const schedule = () => {
      if (document.visibilityState !== "hidden")
        timeoutId = setTimeout(() => void refresh(), REFRESH_INTERVAL_MS);
    };

    const refresh = async () => {
      if (cancelled || pending || document.visibilityState === "hidden") return;
      clearTimeout(timeoutId);
      pending = true;
      setRefreshing(true);
      try {
        const nextSnapshot = await fetcherRef.current(controller.signal);
        if (!cancelled) {
          if (nextSnapshot.data === null && retained) {
            setError(REFRESH_ERROR);
            return;
          }
          retained = nextSnapshot.data !== null;
          if (key && retained) snapshots?.set(key, nextSnapshot);
          setSnapshot(nextSnapshot);
          setError(null);
        }
      } catch {
        if (!cancelled) setError(REFRESH_ERROR);
      } finally {
        if (!cancelled) {
          pending = false;
          lastRefresh = Date.now();
          setRefreshing(false);
          schedule();
        }
      }
    };

    const resume = () => {
      clearTimeout(timeoutId);
      if (pending || document.visibilityState === "hidden") return;
      if (!retained || Date.now() - lastRefresh >= REFRESH_INTERVAL_MS) void refresh();
      else schedule();
    };
    const reconnect = () => void refresh();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", reconnect);
    window.addEventListener(retryVisibleEvent, reconnect);

    const firstRun = !mounted.current;
    mounted.current = true;
    if (firstRun && initialData) schedule();
    else void refresh();
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", reconnect);
      window.removeEventListener(retryVisibleEvent, reconnect);
      controller.abort();
      if (timeoutId) clearTimeout(timeoutId);
    };
  }, [options.refreshKey, key, snapshots]);

  useEffect(() => {
    if (!snapshot) return;
    const observedAt = Date.parse(snapshot.observedAt);
    if (!Number.isFinite(observedAt)) return;

    const markStale = () => {
      setSnapshot((current) => {
        if (!current) return current;
        if (current.observedAt !== snapshot.observedAt) return current;
        if (current.stale && current.status === "unknown") return current;
        return { ...current, stale: true, status: "unknown" };
      });
    };
    const staleAt = observedAt + STALE_AFTER_MS + 1;
    const delay = staleAt - Date.now();
    if (delay <= 0) {
      markStale();
      return;
    }

    const timeoutId = setTimeout(markStale, delay);
    return () => clearTimeout(timeoutId);
  }, [snapshot?.observedAt, snapshot?.stale, snapshot?.status]);

  return { snapshot, refreshing, error };
}
