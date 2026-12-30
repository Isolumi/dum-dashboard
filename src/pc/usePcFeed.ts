import { useEffect, useState } from "react";
import { retryVisibleEvent } from "#/hooks/usePollingRefresh";
import { useLastGood } from "#/hooks/useLastGood";
import { getPc } from "./pc.functions";
import { streamStatus, windowSnapshot, type Snapshot, type Update } from "./contract";
import { mergeReadings } from "./timeline";

export function usePcFeed(sending: boolean, resetPower: () => void) {
  const [pc, setPc] = useState<Snapshot>();
  const [ticket, setTicket] = useState<string | null>(null);
  const [live, setLive] = useState<boolean>();
  useEffect(() => {
    if (!ticket) return;
    const timeout = setTimeout(() => {
      setTicket(null);
      setLive(false);
      resetPower();
    }, 40000);
    return () => clearTimeout(timeout);
  }, [ticket, resetPower]);
  const cache = useLastGood("lumilumi", "pc", windowSnapshot, setPc);
  useEffect(() => {
    if (sending) {
      setTicket(null);
      return;
    }
    let source: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let version = 0;
    let rows: Snapshot["samples"] = [];
    const stop = () => {
      version++;
      clearTimeout(timer);
      source?.close();
      source = undefined;
    };
    const disconnect = () => {
      stop();
      setLive(false);
      setTicket(null);
      resetPower();
    };
    function accept(update: Update) {
      rows = mergeReadings(rows, update.samples);
      if (update.state !== "online" || !update.ticket) resetPower();
      setTicket(update.ticket);
      setLive(true);
      if (rows.length) {
        const next = { state: update.state, samples: rows };
        setPc(next);
        cache.save(next);
      } else {
        setPc((previous) => ({ state: update.state, samples: previous?.samples ?? [] }));
      }
    }
    // Older browsers and failed streams can still read the bridge's recent samples.
    async function fallback() {
      stop();
      if (!navigator.onLine || document.hidden) return;
      const id = version;
      let delay = 10000;
      try {
        const data = await cache.read(getPc());
        if (id !== version || !navigator.onLine || document.hidden) return;
        accept(data);
        if (data.state === "offline") delay = 25000;
      } catch {
        if (id !== version) return;
        setLive(false);
        setTicket(null);
        resetPower();
        cache.fail();
      }
      if (id === version) timer = setTimeout(connect, delay);
    }
    function connect() {
      if (document.hidden || !navigator.onLine) return disconnect();
      stop();
      if (!window.EventSource) return void fallback();
      try {
        const stream = new EventSource("/api/pc-stream");
        source = stream;
        const failed = () => {
          if (source === stream) {
            disconnect();
            void fallback();
          }
        };
        timer = setTimeout(failed, 10000);
        stream.onerror = failed;
        stream.onmessage = (event) => {
          if (source !== stream) return;
          try {
            accept(streamStatus.parse(JSON.parse(event.data)));
            clearTimeout(timer);
            timer = setTimeout(failed, 16000);
          } catch {
            failed();
          }
        };
      } catch {
        void fallback();
      }
    }
    document.addEventListener("visibilitychange", connect);
    window.addEventListener("offline", disconnect);
    window.addEventListener("online", connect);
    window.addEventListener(retryVisibleEvent, connect);
    connect();
    return () => {
      stop();
      document.removeEventListener("visibilitychange", connect);
      window.removeEventListener("offline", disconnect);
      window.removeEventListener("online", connect);
      window.removeEventListener(retryVisibleEvent, connect);
    };
  }, [cache, sending, resetPower]);
  return { pc, setPc, live, ticket };
}
