/** @vitest-environment jsdom */
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePodMap, activePods } from "./PodMap";
import type { MachinePod } from "./homelab.functions";
import { getPodUsage } from "./homelab.functions";
vi.mock("./homelab.functions", () => ({ getPodUsage: vi.fn(async () => []) }));
const pods: MachinePod[] = ["Succeeded", "Pending", "Running", "Failed", "Unknown", undefined].map(
  (phase, i) => ({
    namespace: "default",
    name: "item-" + i,
    phase,
    ready: phase === "Running",
    status: phase === "Failed" ? "critical" : "healthy",
    restartCount: 0,
  }),
);
function Card() {
  const { trigger, map } = usePodMap(pods);
  return (
    <div>
      {trigger}
      {map}
    </div>
  );
}
afterEach(cleanup);
it("only omits successful jobs from the map, retaining failed and unknown phases", () => {
  expect(
    activePods(pods)
      .map((p) => p.name)
      .sort(),
  ).toEqual(["item-1", "item-2", "item-3", "item-4", "item-5"]);
});
it("loads usage on demand and keeps completed jobs searchable in the full inventory", async () => {
  render(<Card />);
  expect(screen.queryByText(/completed/i)).toBeNull();
  expect(screen.getByRole("button", { name: /item-3 · Failed/ })).toBeTruthy();
  expect(getPodUsage).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /View all pods, 5 active/ }));
  const dialog = within(await screen.findByRole("dialog"));
  expect(getPodUsage).toHaveBeenCalledOnce();
  fireEvent.change(dialog.getByLabelText("Status"), { target: { value: "Completed" } });
  expect(dialog.getByText("item-0")).toBeTruthy();
  expect(dialog.getByText("1 of 6 pods")).toBeTruthy();
});
