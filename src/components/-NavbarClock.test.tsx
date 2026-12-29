/**
 * @vitest-environment jsdom
 */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { NavbarClock } from "./NavbarClock";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("NavbarClock", () => {
  it("renders the current date and time in the compact navbar format", () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T14:37:00") });

    const { container } = render(<NavbarClock />);

    expect(screen.getByText("Thu, Jan 1")).toBeTruthy();
    expect(screen.getByText("2:37 PM")).toBeTruthy();
    expect(
      container.querySelector('time[aria-label="Current date and time: Thu, Jan 1, 2:37 PM"]'),
    ).toBeTruthy();
  });

  it("keeps two minute digits for morning times", () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T09:05:00") });

    render(<NavbarClock />);

    expect(screen.getByText("9:05 AM")).toBeTruthy();
  });

  it("updates on minute boundaries instead of every second", () => {
    vi.useFakeTimers({ now: new Date("2026-01-01T14:37:42") });
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");

    render(<NavbarClock />);

    expect(setTimeoutSpy).toHaveBeenCalledWith(expect.any(Function), 18_000);
    expect(setIntervalSpy).not.toHaveBeenCalled();

    act(() => vi.advanceTimersByTime(17_999));
    expect(screen.getByText("2:37 PM")).toBeTruthy();

    act(() => vi.advanceTimersByTime(1));
    expect(screen.getByText("2:38 PM")).toBeTruthy();
    expect(setIntervalSpy).toHaveBeenCalledWith(expect.any(Function), 60_000);

    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByText("2:39 PM")).toBeTruthy();
  });
});
