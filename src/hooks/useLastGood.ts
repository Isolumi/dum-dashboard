import { useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { staleAfterMs } from "#/lib/refreshPolicy";
import type { ZodType } from "zod";
import { useDelayedSource } from "#/components/DashboardFreshness";

// Keep personal rows in this browser session, never on the SSR process or in
// persistent storage. An open DumQ tab can seed a new tab on the same origin.
const prefix = "dumq:v1:";
const channelName = "dumq:overview:v1";
const overview = new Set([
  "todos",
  "buy-list",
  "jobs",
  "balance",
  "agenda",
  "pc",
  "spending",
  "homelab-counts",
]);

export function forgetSnapshot(slot: string) {
  try {
    sessionStorage.removeItem(prefix + slot);
  } catch {
    // Storage may be disabled.
  }
}

function readStored(slot: string) {
  try {
    return sessionStorage.getItem(prefix + slot);
  } catch {
    return null;
  }
}

function writeStored(slot: string, raw: string) {
  try {
    sessionStorage.setItem(prefix + slot, raw);
  } catch {
    // Keep the last usable snapshot if the new value exceeds the storage quota.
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
  const [refreshing, setRefreshing] = useState(false);
  const reading = useRef(0);
  const cleared = useRef(0);
  useDelayedSource(name, updated, failed, refreshing, staleAfterMs(slot));

  useLayoutEffect(() => {
    active.current = true;
    currentVariant.current = variant;
    time.current = null;
    setUpdated(null);
    setFailed(false);
    setRefreshing(false);
    function accept(raw: string, local: boolean) {
      try {
        const entry = JSON.parse(raw);
        if (!Number.isFinite(entry.time) || entry.time < 0 || entry.time > Date.now())
          throw Error();
        if (entry.variant !== variant) return;
        const parsed = schema.safeParse(entry.value);
        if (!parsed.success) throw Error();
        if (time.current !== null) return;
        time.current = entry.time;
        setUpdated(entry.time);
        restoreRows(parsed.data);
        if (!local)
          writeStored(slot, JSON.stringify({ time: entry.time, variant, value: parsed.data }));
      } catch {
        if (local) forgetSnapshot(slot);
      }
    }
    const raw = readStored(slot);
    if (raw) accept(raw, true);
    let channel: BroadcastChannel | undefined;
    if (overview.has(slot) && typeof window.BroadcastChannel === "function") {
      try {
        channel = new window.BroadcastChannel(channelName + ":" + slot);
        const generation = cleared.current;
        channel.onmessage = ({ data }) => {
          if (!active.current) return;
          if (data === "read") {
            const saved = readStored(slot);
            if (saved) channel?.postMessage({ saved });
          } else if (
            typeof data?.saved === "string" &&
            time.current === null &&
            cleared.current === generation
          ) {
            accept(data.saved, false);
          }
        };
        if (time.current === null) channel.postMessage("read");
      } catch {
        channel?.close();
      }
    }
    return () => {
      active.current = false;
      reading.current++;
      channel?.close();
    };
  }, [slot, variant, schema]);

  return useMemo(() => {
    function persist(value: T) {
      if (!active.current || time.current === null) return;
      try {
        writeStored(
          slot,
          JSON.stringify({ time: time.current, variant: currentVariant.current, value }),
        );
      } catch {
        // A failed cache write never clears good data.
      }
    }
    return {
      hasData: () => time.current !== null,
      async read<R>(request: Promise<R>): Promise<R> {
        const id = ++reading.current;
        // Avoid flashing brief requests in the refresh details popover.
        const delay = setTimeout(() => {
          if (id === reading.current) setRefreshing(true);
        }, 400);
        let timer: ReturnType<typeof setTimeout> | undefined;
        const timeout = new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Dashboard refresh timed out")), 25_000);
        });
        try {
          return await Promise.race([request, timeout]);
        } finally {
          clearTimeout(delay);
          clearTimeout(timer);
          if (id === reading.current) setRefreshing(false);
        }
      },
      save(value: T, observedAt = Date.now()) {
        if (!active.current) return;
        time.current = observedAt;
        setUpdated(observedAt);
        setFailed(false);
        persist(value);
      },
      edit: persist,
      fail: () => setFailed(true),
      clear() {
        cleared.current++;
        time.current = null;
        setUpdated(null);
        setFailed(false);
        forgetSnapshot(slot);
      },
    };
  }, [slot]);
}
