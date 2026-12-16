import { useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ZodType } from "zod";
import { useDelayedSource } from "#/components/DashboardFreshness";

// Private, single-owner dashboard. Never share snapshots between SSR requests or
// persist to localStorage. A different view/page must not inherit these rows.
const prefix = "dumq:v1:";
const maxAge = 30 * 60_000;

export function forgetSnapshot(slot: string) {
  try {
    sessionStorage.removeItem(prefix + slot);
  } catch {
    // Storage may be disabled.
  }
}

export function useLastGood<T>(
  name: string,
  slot: string,
  schema: ZodType<T>,
  restore: (value: T) => void,
  variant = "",
) {
  const restoreRows = useEffectEvent(restore);
  const active = useRef(false);
  const currentVariant = useRef(variant);
  const time = useRef<number | null>(null);
  const [updated, setUpdated] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  useDelayedSource(name, updated, failed);

  useLayoutEffect(() => {
    active.current = true;
    currentVariant.current = variant;
    return () => {
      active.current = false;
    };
  }, [variant]);

  // Restore after hydration but before the next paint. A cold visit still uses
  // the server-rendered skeleton. No network request waits for this cache.
  useLayoutEffect(() => {
    time.current = null;
    setUpdated(null);
    setFailed(false);
    try {
      const raw = sessionStorage.getItem(prefix + slot);
      if (!raw) return;
      const entry = JSON.parse(raw);
      const age = Date.now() - entry.time;
      if (!Number.isFinite(entry.time) || age < 0 || age > maxAge) {
        forgetSnapshot(slot);
        return;
      }
      if (entry.variant !== variant) return;
      const parsed = schema.safeParse(entry.value);
      if (!parsed.success) {
        forgetSnapshot(slot);
        return;
      }
      time.current = entry.time;
      setUpdated(entry.time);
      restoreRows(parsed.data);
    } catch {
      forgetSnapshot(slot);
    }
  }, [slot, variant, schema]);

  return useMemo(() => {
    function persist(value: T) {
      if (!active.current || time.current === null) return;
      try {
        sessionStorage.setItem(
          prefix + slot,
          JSON.stringify({ time: time.current, variant: currentVariant.current, value }),
        );
      } catch {
        forgetSnapshot(slot);
      }
    }
    return {
      hasData: () => time.current !== null,
      save(value: T) {
        time.current = Date.now();
        setUpdated(time.current);
        setFailed(false);
        persist(value);
      },
      // A confirmed local edit does not establish freshness of the entire list.
      edit: persist,
      fail: () => setFailed(true),
      clear() {
        time.current = null;
        setUpdated(null);
        setFailed(false);
        forgetSnapshot(slot);
      },
    };
  }, [slot]);
}
