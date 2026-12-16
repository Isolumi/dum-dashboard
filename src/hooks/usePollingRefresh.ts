import { useEffect, useRef } from "react";

export const retryVisibleEvent = "dumq:retry-visible";

type PollingRefreshOptions = {
  skipWhilePending?: boolean;
};

export function usePollingRefresh(
  callback: () => void | Promise<void>,
  intervalMs: number,
  { skipWhilePending = false }: PollingRefreshOptions = {},
): void {
  const callbackRef = useRef(callback);

  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    let refreshPending = false;

    let interval: ReturnType<typeof setInterval> | undefined;
    let lastRefresh = Date.now();
    const poll = () => {
      if (document.visibilityState === "hidden") return;
      if (skipWhilePending && refreshPending) return;

      lastRefresh = Date.now();
      const refresh = callbackRef.current();
      if (skipWhilePending) {
        refreshPending = true;
        void Promise.resolve(refresh).finally(() => {
          refreshPending = false;
        });
      }
    };

    const resume = () => {
      clearInterval(interval);
      if (document.visibilityState === "hidden") return;
      if (Date.now() - lastRefresh >= intervalMs) poll();
      interval = setInterval(poll, intervalMs);
    };
    const reconnect = () => {
      lastRefresh = 0;
      resume();
    };
    resume();
    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", reconnect);
    window.addEventListener(retryVisibleEvent, reconnect);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", reconnect);
      window.removeEventListener(retryVisibleEvent, reconnect);
    };
  }, [intervalMs, skipWhilePending]);
}
