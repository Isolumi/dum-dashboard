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
