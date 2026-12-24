import { act, cleanup, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { DashboardFreshness, FreshnessIndicator } from "#/components/DashboardFreshness";
import { useLastGood } from "./useLastGood";

const rows = z.array(z.string());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("last good tab snapshot", () => {
  it("keeps confirmed results past 30 minutes without restoring a different view", () => {
    vi.useFakeTimers();
    const restore = vi.fn();
    const useRows = (view: string) => useLastGood("List", "list", rows, restore, view);
    const first = renderHook(() => useRows("active"));
    act(() => first.result.current.save([]));
    first.unmount();
    const second = renderHook(() => useRows("trash"));
    expect(restore).not.toHaveBeenCalled();
    second.unmount();
    const third = renderHook(() => useRows("active"));
    expect(restore).toHaveBeenCalledWith([]);
    third.unmount();
    vi.advanceTimersByTime(30 * 60_000 + 1);
    renderHook(() => useRows("active"));
    expect(restore).toHaveBeenCalledTimes(2);
  });

  it("ignores corrupt or disabled storage and keeps live data usable", () => {
    const restore = vi.fn();
    sessionStorage.setItem("dumq:v1:list", "{");
    const first = renderHook(() => useLastGood("List", "list", rows, restore));
    expect(restore).not.toHaveBeenCalled();
    first.unmount();
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("disabled");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    const { result } = renderHook(() => useLastGood("List", "list", rows, restore));
    act(() => result.current.save(["current"]));
    expect(result.current.hasData()).toBe(true);
  });

  it("reports failed and overdue sources independently, then clears on recovery", () => {
    vi.useFakeTimers();
    const { result } = renderHook(
      () => ({
        first: useLastGood("List", "list", rows, vi.fn()),
        second: useLastGood("Inbox", "inbox", rows, vi.fn()),
      }),
      {
        wrapper: ({ children }) => (
          <DashboardFreshness>
            {children}
            <FreshnessIndicator />
          </DashboardFreshness>
        ),
      },
    );
    act(() => {
      result.current.first.save([]);
      result.current.second.save(["row"]);
    });
    expect(screen.queryByRole("button")).toBeNull();
    act(() => result.current.first.fail());
    expect(screen.getByRole("button", { name: "Stale data for List" })).toBeTruthy();
    act(() => vi.advanceTimersByTime(30_000));
    expect(screen.getByRole("button", { name: "Stale data for List, Inbox" })).toBeTruthy();
    act(() => result.current.first.save([]));
    expect(screen.getByRole("button", { name: "Stale data for Inbox" })).toBeTruthy();
    act(() => result.current.second.save([]));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does not flag a healthy source before its next scheduled read and grace period", () => {
    vi.useFakeTimers();
    const { result } = renderHook(
      () => ({
        jobs: useLastGood("Jobs", "jobs", rows, vi.fn()),
        calendar: useLastGood("Calendar", "agenda", rows, vi.fn()),
      }),
      {
        wrapper: ({ children }) => (
          <DashboardFreshness>
            {children}
            <FreshnessIndicator />
          </DashboardFreshness>
        ),
      },
    );
    act(() => {
      result.current.jobs.save([]);
      result.current.calendar.save([]);
    });
    act(() => vi.advanceTimersByTime(89_999));
    expect(screen.queryByRole("button")).toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByRole("button", { name: "Stale data for Calendar" })).toBeTruthy();
    act(() => result.current.calendar.save([]));
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByRole("button", { name: "Stale data for Jobs" })).toBeTruthy();
  });

  it("keeps slow background polls silent and the failure label steady during a retry", async () => {
    vi.useFakeTimers();
    const { result } = renderHook(() => useLastGood("List", "quiet", rows, vi.fn()), {
      wrapper: ({ children }) => (
        <DashboardFreshness>
          {children}
          <FreshnessIndicator />
        </DashboardFreshness>
      ),
    });
    const refresh = () =>
      result.current
        .read(new Promise<string[]>((resolve) => setTimeout(() => resolve(["current"]), 2_000)))
        .then((data) => result.current.save(data));
    act(() => result.current.save(["saved"]));
    for (let i = 0; i < 3; i++) {
      const poll = refresh();
      act(() => vi.advanceTimersByTime(1_000));
      expect(screen.queryByRole("button")).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
        await poll;
      });
      expect(screen.queryByRole("button")).toBeNull();
    }
    act(() => result.current.fail());
    const warning = screen.getByTitle("Refresh failed");
    const retry = refresh();
    act(() => vi.advanceTimersByTime(1_000));
    expect(screen.getByTitle("Refresh failed")).toBe(warning);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
      await retry;
    });
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("keeps cached rows during a slow read, reports timeout and clears after retry", async () => {
    vi.useFakeTimers();
    const restore = vi.fn();
    const first = renderHook(() => useLastGood("List", "list", rows, restore));
    act(() => first.result.current.save(["confirmed"]));
    first.unmount();
    vi.advanceTimersByTime(60 * 60_000);
    const { result } = renderHook(() => useLastGood("List", "list", rows, restore), {
      wrapper: ({ children }) => (
        <DashboardFreshness>
          {children}
          <FreshnessIndicator />
        </DashboardFreshness>
      ),
    });
    expect(restore).toHaveBeenCalledWith(["confirmed"]);
    expect(screen.getByTitle("Stale")).toBeTruthy();
    const load = result.current
      .read(new Promise<string[]>(() => {}))
      .catch(() => result.current.fail());
    act(() => vi.advanceTimersByTime(500));
    expect(screen.getByTitle("Stale")).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(25000);
      await load;
    });
    expect(screen.getByTitle("Refresh failed")).toBeTruthy();
    expect(result.current.hasData()).toBe(true);
    act(() => result.current.save([]));
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does not let an unmounted reader overwrite a newer result", () => {
    const restore = vi.fn();
    const mount = () => renderHook(() => useLastGood("List", "list", rows, restore));
    const first = mount();
    first.unmount();
    const second = mount();
    act(() => second.result.current.save(["new"]));
    act(() => first.result.current.save(["old"]));
    second.unmount();
    mount();
    expect(restore).toHaveBeenCalledWith(["new"]);
  });
});
