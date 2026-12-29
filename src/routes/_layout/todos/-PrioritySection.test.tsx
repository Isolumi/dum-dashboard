/**
 * @vitest-environment jsdom
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { Todo } from "#/lib/database.types";

const dndTestState = vi.hoisted(() => ({
  useDroppable: vi.fn(() => ({ setNodeRef: () => undefined })),
}));

vi.mock("@dnd-kit/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@dnd-kit/core")>();
  return { ...actual, useDroppable: dndTestState.useDroppable };
});

afterEach(() => {
  cleanup();
  dndTestState.useDroppable.mockClear();
});

const { PrioritySection } = await import("./-PrioritySection");

const highTodo: Todo = {
  id: "todo-high",
  name: "Deploy app",
  priority: "high",
  status: "not_started",
  due_date: null,
  due_date_has_time: false,
  sort_order: 0,
  today_date: null,
  today_sort_order: null,
  created_at: "2026-01-01T00:00:00.000Z",
};

describe("PrioritySection", () => {
  it("removes drag previews without retaining a second copy", () => {
    const props = {
      priority: "high" as const,
      label: "High",
      onUpdate: vi.fn(),
      onDelete: vi.fn(),
      animateRemoval: false,
    };
    const { rerender } = render(<PrioritySection {...props} todos={[highTodo]} />);
    rerender(<PrioritySection {...props} todos={[]} />);
    expect(screen.queryByText("Deploy app")).toBeNull();
  });
  it("retains a removed row for its exit animation but prevents further interaction", async () => {
    const props = {
      priority: "high" as const,
      label: "High",
      onUpdate: vi.fn(),
      onDelete: vi.fn(),
    };
    const { rerender } = render(<PrioritySection {...props} todos={[highTodo]} />);
    rerender(<PrioritySection {...props} todos={[]} />);
    const row = screen.getByText("Deploy app");
    expect(row.closest("[inert]")).not.toBeNull();
    await waitFor(() => expect(screen.queryByText("Deploy app")).toBeNull());
    expect(screen.getByText("No items")).toBeTruthy();
  });
  it("propagates compact presentation to its todo controls without rendering an add row", () => {
    const { container } = render(
      <PrioritySection
        compact
        priority="high"
        label="High priority"
        todos={[highTodo]}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(container.firstElementChild?.className).toContain("gap-0.5");
    expect(screen.getByText("High priority").parentElement?.className).toContain("pl-5");
    const row = screen.getByRole("listitem");
    const dragHandle = screen.getByRole("button", { name: /drag to move "deploy app"/i });
    const statusControl = screen.getByRole("button", {
      name: /mark "deploy app" as complete/i,
    });

    expect(screen.queryAllByRole("button", { name: /^change/i })).toHaveLength(0);
    expect(row.firstElementChild).toBe(dragHandle);
    expect(row.children[1]).toBe(statusControl);
    expect(row.parentElement?.getAttribute("role")).toBeNull();
    expect(dragHandle.getAttribute("aria-roledescription")).toBe("sortable");
    expect(dragHandle.getAttribute("tabindex")).toBe("0");
    expect(dragHandle.className).toContain("touch-none");
    expect(screen.queryByRole("button", { name: /add a new todo/i })).toBeNull();
  });

  it("registers the priority container as a drop target", () => {
    render(
      <PrioritySection
        priority="high"
        label="High priority"
        todos={[highTodo]}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(dndTestState.useDroppable).toHaveBeenCalledWith({ id: "priority-high" });
  });

  it("registers a trailing drop target after a non-empty priority list", () => {
    render(
      <PrioritySection
        priority="high"
        label="High priority"
        todos={[highTodo]}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(dndTestState.useDroppable).toHaveBeenCalledWith({ id: "priority-high-end" });
  });

  it.each([
    ["today", "Today"],
    ["high", "High"],
  ] as const)(
    "leaves an empty %s preview closed while allowing inline creation",
    (priority, label) => {
      const props = {
        priority,
        label,
        onCreate: vi.fn(),
        onUpdate: vi.fn(),
        onDelete: vi.fn(),
        compact: true,
        preview: true,
      };
      const { rerender } = render(<PrioritySection {...props} todos={[]} />);
      const toggle = screen.getByRole("button", { name: label });
      expect(toggle.hasAttribute("disabled")).toBe(true);
      fireEvent.click(toggle);
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      expect(screen.queryByRole("list")).toBeNull();
      expect(screen.queryByText("No items")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Add todo to " + label }));
      expect(screen.getByRole("textbox", { name: "New todo in " + label })).toBeTruthy();
      fireEvent.click(screen.getByRole("button", { name: "Cancel adding to " + label }));
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
      rerender(<PrioritySection {...props} todos={[highTodo]} />);
      expect(toggle.hasAttribute("disabled")).toBe(false);
      expect(screen.getByText(highTodo.name)).toBeTruthy();
      rerender(<PrioritySection {...props} todos={[]} />);
      expect(screen.queryByText("No items")).toBeNull();
      expect(toggle.getAttribute("aria-expanded")).toBe("false");
    },
  );

  it("keeps an empty section visible and available as a drop target", () => {
    render(
      <PrioritySection
        compact
        priority="today"
        label="Today"
        todos={[]}
        onUpdate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );

    expect(screen.getByText("Today")).not.toBeNull();
    expect(screen.getByText("No items")).not.toBeNull();
    expect(dndTestState.useDroppable).toHaveBeenCalledWith({ id: "section-today" });
  });
});

it.each([
  ["today", 4],
  ["tomorrow", 2],
] as const)("previews %s and expands the full ordered list", (priority, count) => {
  const todos = Array.from({ length: 7 }, (_, index) => ({
    ...highTodo,
    name: "task " + index,
    id: String(index),
  }));
  render(
    <PrioritySection
      preview
      priority={priority}
      todos={todos}
      label={priority}
      onUpdate={vi.fn()}
      onDelete={vi.fn()}
    />,
  );
  expect(screen.getAllByRole("listitem")).toHaveLength(count);
  fireEvent.click(screen.getByText("Show " + (7 - count) + " more"));
  expect(screen.getAllByRole("listitem")).toHaveLength(7);
});
