/**
 * @vitest-environment jsdom
 */
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { getPc, controlPc } from "./pc.functions";
import { PcCard } from "./PcCard";
import { retryVisibleEvent } from "#/hooks/usePollingRefresh";
vi.mock("./pc.functions", () => ({ getPc: vi.fn(), controlPc: vi.fn() }));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  sessionStorage.clear();
});
it("drops power access immediately on disconnect and ignores in-flight readings until a fresh connection", async () => {
  const data = {
    state: "online" as const,
    ticket: "x".repeat(32),
    samples: [
      {
        time: Date.now(),
        busy: true,
        cpu: 18,
        temp: 41,
        gpu: 2,
        gpuTemp: 40,
        ram: 10,
        total: 60,
        vram: 2,
        watts: 25,
        capacity: 32,
      },
    ],
  };
  vi.mocked(getPc).mockResolvedValue(data);
  render(<PcCard />);
  await screen.findByText("Online");
  expect(sessionStorage.getItem("dumq:v1:pc")).not.toContain(data.ticket);
  const power = screen.getByRole("button", {
    name: "Power options for lumilumi",
  }) as HTMLButtonElement;
  expect(power.disabled).toBe(false);
  let finish!: (d: typeof data) => void;
  vi.mocked(getPc).mockReturnValueOnce(
    new Promise((r) => {
      finish = r;
    }),
  );
  fireEvent(window, new Event(retryVisibleEvent));
  fireEvent(window, new Event("offline"));
  await act(async () => finish(data));
  expect(screen.getByText("Last known")).toBeTruthy();
  expect(screen.getByText("18%")).toBeTruthy();
  expect(power.disabled).toBe(true);
  fireEvent(window, new Event("online"));
  await waitFor(() => expect(power.disabled).toBe(false));
  expect(controlPc).not.toHaveBeenCalled();
});

it("streams incremental updates, de-duplicates replays and falls back safely", async () => {
  class Stream {
    static current: Stream;
    close = vi.fn();
    onmessage?: (event: { data: string }) => void;
    onerror?: () => void;
    constructor() {
      Stream.current = this;
    }
  }
  vi.stubGlobal("EventSource", Stream);
  const frame = (time: number, cpu: number) => ({
    state: "online" as const,
    ticket: "k".repeat(32),
    samples: [
      {
        time,
        busy: false,
        cpu,
        temp: 51,
        gpu: 21,
        gpuTemp: 45,
        ram: 8,
        total: 60,
        vram: 3,
        watts: 70,
        capacity: 32,
      },
    ],
  });
  try {
    const now = Date.now();
    render(<PcCard />);
    const stream = Stream.current;
    function emit(time: number, cpu: number) {
      act(() => stream.onmessage?.({ data: JSON.stringify(frame(time, cpu)) }));
    }
    emit(now - 2000, 22);
    emit(now, 31);
    emit(now, 31);
    expect(screen.getByText("31%")).toBeTruthy();
    expect(getPc).not.toHaveBeenCalled();
    const cached = JSON.parse(sessionStorage.getItem("dumq:v1:pc")!);
    expect(cached.value.samples).toHaveLength(2);
    expect(cached.value.ticket).toBeUndefined();
    vi.mocked(getPc).mockResolvedValue(frame(now + 2000, 45));
    await act(async () => stream.onerror?.());
    expect(stream.close).toHaveBeenCalled();
    expect(getPc).toHaveBeenCalledOnce();
    emit(now + 4000, 90);
    expect(screen.getByText("45%")).toBeTruthy();
    expect(controlPc).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
