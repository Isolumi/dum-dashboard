import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useListRefresh } from "./useListRefresh";

class Stream {
  static opened: Stream[] = [];
  onmessage?: (event: { data: string }) => void;
  onerror?: () => void;
  close = vi.fn();
  constructor(public url: string) {
    Stream.opened.push(this);
  }
  send(data: string) {
    act(() => this.onmessage?.({ data }));
  }
}
const advance = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};
const idle = () => false;
beforeEach(() => {
  vi.useFakeTimers();
  Stream.opened = [];
  vi.stubGlobal("EventSource", Stream);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("visible list updates", () => {
  it("shares one stream, coalesces changes per list and checks again after two minutes", async () => {
    const todos = vi.fn(),
      jobs = vi.fn(),
      buy = vi.fn();
    const view = renderHook(() => {
      useListRefresh("todos", todos, 3000, idle);
      useListRefresh("jobs", jobs, 10000, idle);
      useListRefresh("buy-list", buy, 10000, idle);
    });
    expect(Stream.opened).toHaveLength(1);
    const stream = Stream.opened[0];
    expect(stream.url).toBe("/api/list-changes");
    stream.send("ready");
    stream.send("unknown");
    stream.send("jobs");
    stream.send("jobs");
    for (let i = 0; i < 5; i++) {
      await advance(20_000);
      stream.send("ping");
    }
    expect(jobs).toHaveBeenCalledTimes(1);
    expect(buy).not.toHaveBeenCalled();
    expect(todos).not.toHaveBeenCalled();
    await advance(20_000);
    expect(jobs).toHaveBeenCalledTimes(2);
    expect(buy).toHaveBeenCalledTimes(1);
    expect(todos).toHaveBeenCalledTimes(1);
    view.unmount();
    expect(stream.close).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("waits for an edit or read to finish before applying a queued notification", async () => {
    const read = vi.fn();
    let busy = true;
    renderHook(() => useListRefresh("todos", read, 3000, () => busy));
    const stream = Stream.opened[0];
    stream.send("ready");
    stream.send("todos");
    await advance(1500);
    stream.send("todos");
    expect(read).not.toHaveBeenCalled();
    busy = false;
    await advance(250);
    expect(read).toHaveBeenCalledOnce();
  });

  it("falls back after a silent connection and reconciles missed changes once on reconnect", async () => {
    const read = vi.fn();
    renderHook(() => useListRefresh("todos", read, 3000, idle));
    const first = Stream.opened[0];
    first.send("ready");
    await advance(50_000);
    expect(first.close).toHaveBeenCalledOnce();
    await advance(3100);
    expect(read).toHaveBeenCalledOnce();
    first.send("todos");
    const second = Stream.opened[1];
    second.send("ready");
    second.send("todos");
    await advance(10_000);
    expect(read).toHaveBeenCalledTimes(2);
  });

  it("stops when hidden and catches up on return, even after a lost stream", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    const read = vi.fn();
    renderHook(() => useListRefresh("jobs", read, 10000, idle));
    const first = Stream.opened[0];
    first.send("ready");
    visibility.mockReturnValue("hidden");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(first.close).toHaveBeenCalledOnce();
    await advance(180_000);
    expect(read).not.toHaveBeenCalled();
    visibility.mockReturnValue("visible");
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    Stream.opened[1].send("ready");
    await advance(100);
    expect(read).toHaveBeenCalledOnce();
    act(() => {
      Stream.opened[1].onerror?.();
    });
    await advance(1000);
    Stream.opened[2].send("ready");
    await advance(100);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
