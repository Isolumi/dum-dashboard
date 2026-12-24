import { useEffect, useEffectEvent, useState } from "react";
import { listCheckMs, type ListTopic } from "#/lib/refreshPolicy";
import { usePollingRefresh } from "./usePollingRefresh";

type Subscriber = {
  topic: ListTopic;
  connected: (live: boolean) => void;
  invalidate: () => void;
};

// One stream per visible tab, even on Overview with all three lists mounted.
const listeners = new Set<Subscriber>();
let source: EventSource | undefined;
let timer: ReturnType<typeof setTimeout> | undefined;
let live = false;
let reconcile = false;
let retryMs = 1_000;

function disconnect() {
  clearTimeout(timer);
  source?.close();
  source = undefined;
  live = false;
  for (const listener of listeners) listener.connected(false);
}

function reconnect() {
  disconnect();
  reconcile = true;
  timer = setTimeout(connect, retryMs);
  retryMs = Math.min(retryMs * 2, 30_000);
}

function connect() {
  if (
    !listeners.size ||
    !window.EventSource ||
    source ||
    document.visibilityState === "hidden" ||
    !navigator.onLine
  )
    return;
  try {
    const stream = new EventSource("/api/list-changes");
    source = stream;
    timer = setTimeout(reconnect, 10_000);
    stream.onerror = () => {
      if (source === stream) reconnect();
    };
    stream.onmessage = ({ data }) => {
      if (source !== stream) return;
      clearTimeout(timer);
      timer = setTimeout(reconnect, 50_000);
      if (data === "ready") {
        live = true;
        retryMs = 1_000;
        for (const listener of listeners) {
          listener.connected(true);
          if (reconcile) listener.invalidate();
        }
        reconcile = false;
      } else {
        for (const listener of listeners) {
          if (listener.topic === data) listener.invalidate();
        }
      }
    };
  } catch {
    reconnect();
  }
}

function resume() {
  disconnect();
  reconcile = true;
  connect();
}

function subscribe(listener: Subscriber) {
  listeners.add(listener);
  if (listeners.size === 1) {
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("offline", resume);
    connect();
  } else listener.connected(live);
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("offline", resume);
      disconnect();
      reconcile = false;
      retryMs = 1_000;
    }
  };
}

export function useListRefresh(
  topic: ListTopic,
  refresh: () => void | Promise<void>,
  fallbackMs: number,
  busy: () => boolean,
) {
  const [connected, setConnected] = useState(false);
  const isBusy = useEffectEvent(busy);
  const read = useEffectEvent(refresh);
  useEffect(() => {
    let pending: ReturnType<typeof setTimeout> | undefined;
    function flush() {
      pending = undefined;
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      // A change during a read, drag or optimistic write still needs one fresh
      // read once the controller can safely accept it.
      if (isBusy()) pending = setTimeout(flush, 200);
      else void read();
    }
    const unsubscribe = subscribe({
      topic,
      connected: setConnected,
      invalidate() {
        if (pending === undefined) pending = setTimeout(flush, 80);
      },
    });
    return () => {
      clearTimeout(pending);
      unsubscribe();
    };
  }, [topic]);

  usePollingRefresh(refresh, connected ? listCheckMs : fallbackMs, {
    skipWhilePending: true,
    streamHandlesResume: typeof window !== "undefined" && !!window.EventSource,
  });
}
