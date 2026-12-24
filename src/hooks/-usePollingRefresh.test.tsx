/**
 * @vitest-environment jsdom
 */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { usePollingRefresh } from "./usePollingRefresh";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("usePollingRefresh", () => {
  it("refreshes on the configured interval", async () => {
    vi.useFakeTimers();
    const refresh = vi.fn();

    renderHook(() => usePollingRefresh(refresh, 3000));
    await vi.advanceTimersByTimeAsync(3000);

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("pauses hidden tabs, catches up once on return and retries after reconnecting", async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const refresh = vi.fn();
    const view = renderHook(() => usePollingRefresh(refresh, 3000));
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(refresh).not.toHaveBeenCalled();
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).toHaveBeenCalledTimes(1);
    window.dispatchEvent(new Event("online"));
    expect(refresh).toHaveBeenCalledTimes(2);
    view.unmount();
    window.dispatchEvent(new Event("online"));
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("keeps the original refresh deadline across a short tab switch", async () => {
    vi.useFakeTimers();
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const refresh = vi.fn();
    renderHook(() => usePollingRefresh(refresh, 60_000));
    await vi.advanceTimersByTimeAsync(50_000);
    visibility.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(9_000);
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(refresh).toHaveBeenCalledOnce();
  });

  it("can skip a refresh while the previous refresh is pending", async () => {
    vi.useFakeTimers();
    let resolveRefresh!: () => void;
    const pendingRefresh = new Promise<void>((resolve) => {
      resolveRefresh = resolve;
    });
    const refresh = vi.fn(() => pendingRefresh);

    renderHook(() => usePollingRefresh(refresh, 3000, { skipWhilePending: true }));
    await vi.advanceTimersByTimeAsync(9000);

    expect(refresh).toHaveBeenCalledTimes(1);

    resolveRefresh();
    await pendingRefresh;
    await vi.advanceTimersByTimeAsync(3000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });
});
