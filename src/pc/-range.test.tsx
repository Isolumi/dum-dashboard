/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { RangeMenu, RangePicker, readingAt } from "./HistoryChart";
import { useMachineRange } from "./useMachineRange";
function Controls() {
  return (
    <>
      <RangePicker control={useMachineRange("lumilumi")} />
      <RangePicker control={useMachineRange("dumachine")} />
    </>
  );
}
afterEach(() => {
  cleanup();
  localStorage.clear();
});
it("defaults to five minutes and restores each machine independently", () => {
  localStorage.setItem("dumq:range:dumachine", "invalid");
  const view = render(<Controls />);
  const selected = (name: string) =>
    within(screen.getByRole("group", { name: name + " time range" })).getByRole("button", {
      pressed: true,
    }).textContent;
  expect(selected("dumachine")).toBe("5m");
  expect(selected("lumilumi")).toBe("5m");
  fireEvent.click(screen.getAllByText("1h")[0]);
  fireEvent.click(screen.getAllByText("7d")[1]);
  view.unmount();
  render(<Controls />);
  expect(selected("lumilumi")).toBe("1h");
  expect(selected("dumachine")).toBe("7d");
});
it("uses actual sample intervals, including gaps and bucket spans", () => {
  const points = [
    { time: 1000, value: 20, end: 9000 },
    { time: 32000, value: 30 },
  ];
  expect(readingAt(points, 7000, 2000)?.value).toBe(20);
  expect(readingAt(points, 18000, 2000)).toBeUndefined();
  expect(readingAt(points, 29000, 15000)?.value).toBe(30);
});

it("keeps the header compact, highlights the current choice and closes on selection", async () => {
  function Header() {
    return <RangeMenu control={useMachineRange("lumilumi")} />;
  }
  render(<Header />);
  const trigger = screen.getByRole("button", { name: "lumilumi time range, 5m" });
  expect(screen.queryByText("24h")).toBeNull();
  fireEvent.click(trigger);
  const menu = within(await screen.findByRole("dialog"));
  expect(menu.getByRole("button", { pressed: true }).textContent).toBe("5m");
  fireEvent.click(menu.getByRole("button", { name: "24h" }));
  expect(trigger.getAttribute("aria-expanded")).toBe("false");
  expect(trigger.textContent).toBe("24h");
});
