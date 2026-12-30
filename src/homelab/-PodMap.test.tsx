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

it("drills into a namespace, switches metrics, returns from details and preserves the table", async () => {
  render(<Card />);
  fireEvent.click(screen.getByRole("button", { name: /View all pods/ }));
  const dialog = within(await screen.findByRole("dialog"));
  fireEvent.click(dialog.getByTitle("default"));
  expect((dialog.getByLabelText("Namespace") as HTMLSelectElement).value).toBe("default");
  fireEvent.click(dialog.getByRole("button", { name: "CPU" }));
  fireEvent.click(dialog.getByRole("button", { name: "Map" }));
  expect(dialog.getByRole("button", { name: "CPU" }).getAttribute("aria-pressed")).toBe("true");
  fireEvent.click(dialog.getByTitle("default/item-3"));
  expect(dialog.getByText("default/item-3")).toBeTruthy();
  fireEvent.click(dialog.getByRole("button", { name: /Back to map/ }));
  fireEvent.click(dialog.getByRole("button", { name: "Groups" }));
  expect((dialog.getByLabelText("Namespace") as HTMLSelectElement).value).toBe("");
  fireEvent.click(dialog.getByRole("button", { name: "List" }));
  expect(dialog.getByRole("button", { name: "Pod" })).toBeTruthy();
});

it("pins dumachine and discovers new and stopped VMs without changing the source order", async () => {
  const { machines } = await import("./FleetExplorer");
  const { fleetSchema } = await import("./fleet.functions");
  const snapshot = fleetSchema.parse({
    time: 1,
    temp: null,
    history: [],
    cpu: 0,
    threads: 8,
    uptime: 5,
    mem: 1,
    capacity: 2,
    root: 1,
    rootTotal: 2,
    disk: null,
    diskTotal: null,
    vms: [101, 105, 100, 102].map((vmid) => ({
      vmid,
      name: "new-" + vmid,
      status: vmid === 101 ? "stopped" : "running",
      cpu: null,
      maxcpu: 2,
      maxmem: 10,
      memhost: null,
      maxdisk: 0,
      uptime: null,
      history: [],
    })),
  });
  expect(machines(snapshot, "").map((v) => v.vmid)).toEqual([100, 102, 105, 101]);
  expect(machines(snapshot, "Mininet").map((v) => v.vmid)).toEqual([101]);
  expect(machines(snapshot, "new-105")).toHaveLength(1);
  expect(snapshot.vms[0].vmid).toBe(101);
});
