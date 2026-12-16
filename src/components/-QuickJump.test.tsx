import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { QuickJump } from "./QuickJump";
const go = vi.hoisted(() => vi.fn());
vi.mock("@tanstack/react-router", () => ({ useNavigate: () => go, useRouterState: () => "/" }));
vi.mock("#/tools/registry", () => ({
  tools: [
    {
      id: "lab",
      icon: () => null,
      label: "Homelab",
      route: "/homelab",
      children: [
        { route: "/homelab", label: "Overview" },
        { route: "/homelab/cluster", label: "Cluster" },
      ],
    },
  ],
}));
afterEach(() => {
  cleanup();
  go.mockClear();
});
it("opens with a shortcut, filters deep links and supports keyboard selection", async () => {
  render(<QuickJump />);
  fireEvent.keyDown(window, { ctrlKey: true, key: "k" });
  const input = await screen.findByRole("combobox");
  fireEvent.change(input, { target: { value: "nothing" } });
  expect(screen.queryByRole("option")).toBeNull();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(go).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "lab" } });
  expect(screen.getAllByRole("option")).toHaveLength(2);
  fireEvent.keyDown(input, { key: "ArrowDown" });
  fireEvent.keyDown(input, { key: "Enter" });
  expect(go).toHaveBeenCalledWith({ to: "/homelab/cluster" });
  await waitFor(() => expect(screen.queryByRole("combobox")).toBeNull());
});
