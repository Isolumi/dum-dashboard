import { useEffect, useRef } from "react";

export const retryVisibleEvent = "dumq:retry-visible";

type PollingRefreshOptions = {
  skipWhilePending?: boolean;
  streamHandlesResume?: boolean;
};

export function usePollingRefresh(
  callback: () => void | Promise<void>,
  intervalMs: number,
  { skipWhilePending = false, streamHandlesResume = false }: PollingRefreshOptions = {},
): void {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    let refreshPending = false;

    let timer: ReturnType<typeof setTimeout> | undefined;
    let next = Date.now() + intervalMs;
    const poll = () => {
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      next = Date.now() + intervalMs;
      timer = setTimeout(poll, intervalMs);
      if (skipWhilePending && refreshPending) return;

      const refresh = callbackRef.current();
      if (skipWhilePending) {
        refreshPending = true;
        void Promise.resolve(refresh).finally(() => {
          refreshPending = false;
        });
      }
    };

    const resume = () => {
      clearTimeout(timer);
      if (document.visibilityState === "hidden" || !navigator.onLine) return;
      // Preserve the next due time across short tab switches. When the stream
      // is available its handshake already catches up after a reconnect.
      if (streamHandlesResume) next = Date.now() + intervalMs;
      if (next <= Date.now()) poll();
      else timer = setTimeout(poll, next - Date.now());
    };
    const reconnect = () => {
      clearTimeout(timer);
      next = 0;
      poll();
    };
    resume();
    document.addEventListener("visibilitychange", resume);
    const online = streamHandlesResume ? resume : reconnect;
    window.addEventListener("online", online);
    window.addEventListener("offline", resume);
    window.addEventListener(retryVisibleEvent, reconnect);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", resume);
      window.removeEventListener(retryVisibleEvent, reconnect);
    };
  }, [intervalMs, skipWhilePending, streamHandlesResume]);
}
