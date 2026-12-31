/**
 * @vitest-environment jsdom
 */
import { format } from "date-fns";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";

import type { Todo } from "#/lib/database.types";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-08-09T12:00:00.000Z"));
});

vi.mock("#/components/ui/popover", () => {
  const PopoverContext = React.createContext<{
    open: boolean;
    onOpenChange?: (open: boolean) => void;
  } | null>(null);

  return {
    Popover: ({
      open = false,
      onOpenChange,
      children,
    }: {
      open?: boolean;
      onOpenChange?: (open: boolean) => void;
      children: React.ReactNode;
    }) => (
      <PopoverContext.Provider value={{ open, onOpenChange }}>{children}</PopoverContext.Provider>
    ),
    PopoverTrigger: ({
      render: trigger,
      children,
    }: {
      render: React.ReactElement<{ onClick?: React.MouseEventHandler<HTMLElement> }>;
      children: React.ReactNode;
    }) => {
      const context = React.useContext(PopoverContext);
      return React.cloneElement(
        trigger,
        {
          onClick: (event: React.MouseEvent<HTMLElement>) => {
            trigger.props.onClick?.(event);
            if (!event.defaultPrevented) context?.onOpenChange?.(!context.open);
          },
        },
        children,
      );
    },
    PopoverContent: ({ children }: { children: React.ReactNode }) => {
      const context = React.useContext(PopoverContext);
      return context?.open ? <>{children}</> : null;
    },
    PopoverTitle: ({ children, ...props }: React.ComponentProps<"h2">) => (
      <h2 {...props}>{children}</h2>
    ),
  };
});

vi.mock("#/components/ui/calendar", () => ({
  Calendar: ({ onSelect }: { onSelect: (date: Date) => void }) => (
    <button type="button" onClick={() => onSelect(new Date("2026-12-25T12:00:00"))}>
      December 25, 2026
    </button>
  ),
}));

const { TodoRow } = await import("./-TodoRow");

const highTodo: Todo = {
  id: "todo-high",
  name: "Deploy app",
  priority: "high",
  status: "not_started",
  due_date: "2026-01-10",
  due_date_has_time: false,
  today_date: null,
  today_sort_order: null,
  sort_order: 0,
  created_at: "2026-01-01T00:00:00.000Z",
};

function renderTodoRow(props: Partial<React.ComponentProps<typeof TodoRow>> = {}) {
  const onUpdate = vi.fn();
  const onDelete = vi.fn();
  render(<TodoRow todo={highTodo} onUpdate={onUpdate} onDelete={onDelete} {...props} />);
  return { onUpdate, onDelete };
}

describe("TodoRow", () => {
  it.each([false, true])(
    "uses a relative past date for completed items without red text (compact=%s)",
    (compact) => {
      renderTodoRow({ compact, todo: { ...highTodo, due_date: "2026-08-08", status: "complete" } });
      const control = screen.getByRole("button", { name: /edit due date/i });
      expect(control.textContent).toBe("Yesterday");
      expect(control.parentElement?.className).toContain("text-muted-foreground");
      expect(control.parentElement?.className).not.toContain("text-todo-overdue");
    },
  );
  it("never invents a deadline for a carried plan", () => {
    vi.setSystemTime(new Date("2026-08-09T03:30:00.000Z"));
    renderTodoRow({ todo: { ...highTodo, due_date: null, today_date: "2026-08-07" } });
    expect(screen.getByRole("button", { name: /edit due date/i }).textContent).toBe("");
  });

  it.each(["today", "tomorrow"] as const)(
    "uses a short label only when the deadline matches %s",
    (section) => {
      const due_date = section === "today" ? "2026-08-09" : "2026-08-10";
      renderTodoRow({ section, todo: { ...highTodo, due_date } });
      const trigger = screen.getByRole("button", { name: /edit due date/i });
      expect(trigger.textContent).toBe("Due");
      expect(trigger.parentElement?.className).toContain(
        section === "today" ? "text-health-warning" : "text-muted-foreground",
      );
    },
  );
  it("keeps a different deadline explicit and saves a plan-only change without rewriting it", () => {
    const { onUpdate } = renderTodoRow({
      section: "today",
      compact: true,
      todo: {
        ...highTodo,
        today_date: "2026-08-09",
        due_date: "2026-08-14T15:30:24Z",
        due_date_has_time: true,
      },
    });
    const trigger = screen.getByRole("button", { name: /edit due date/i });
    expect(trigger.textContent).toContain("Due Fri");
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole("button", { name: "Tomorrow" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(onUpdate).toHaveBeenCalledExactlyOnceWith({ id: highTodo.id, plan: "tomorrow" });
  });
  it("does not change either field on cancel", () => {
    const { onUpdate } = renderTodoRow({ section: "today" });
    fireEvent.click(screen.getByRole("button", { name: /edit due date/i }));
    fireEvent.click(screen.getByRole("button", { name: "Today" }));
    fireEvent.click(screen.getByRole("button", { name: "Clear due date" }));
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onUpdate).not.toHaveBeenCalled();
  });
  it("updates a past deadline's age when the window regains focus", () => {
    vi.setSystemTime(new Date(2026, 7, 9, 12));
    renderTodoRow({ todo: { ...highTodo, due_date: "2026-08-08" } });
    expect(screen.getByRole("button", { name: /edit due date/i }).textContent).toBe("Yesterday");
    vi.setSystemTime(new Date(2026, 7, 10, 12));
    fireEvent(window, new Event("focus"));
    expect(screen.getByRole("button", { name: /edit due date/i }).textContent).toBe("2 days ago");
  });
  it.each([false, true])(
    "counts elapsed days across years for a date-only deadline (compact=%s)",
    (compact) => {
      renderTodoRow({ compact, todo: { ...highTodo, due_date: "2025-09-17" } });
      expect(screen.getByRole("button", { name: /edit due date/i }).textContent).toBe(
        "326 days ago",
      );
    },
  );

  it.each([false, true])(
    "keeps local time when showing elapsed days across years (compact=%s)",
    (compact) => {
      renderTodoRow({
        compact,
        todo: {
          ...highTodo,
          due_date: new Date(2025, 8, 17, 14, 5).toISOString(),
          due_date_has_time: true,
        },
      });
      expect(screen.getByRole("button", { name: /edit due date/i }).textContent).toBe(
        "326 days ago · 14:05",
      );
    },
  );
  it.each([false, true])(
    "combines an overdue date into one editable label (compact=%s)",
    (compact) => {
      renderTodoRow({
        compact,
        todo: { ...highTodo, due_date: "2026-08-08", today_date: "2026-08-08" },
      });
      const control = screen.getByRole("button", { name: /edit due date/i });
      expect(control.textContent).toBe("Yesterday");
      expect(screen.queryByText(/Overdue/)).toBeNull();
      fireEvent.click(control);
      expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    },
  );

  it.each([false, true])(
    "uses a new future deadline instead of the previous Today date (compact=%s)",
    (compact) => {
      renderTodoRow({
        compact,
        todo: { ...highTodo, due_date: "2026-08-10", today_date: "2026-08-08" },
      });
      expect(screen.getByRole("button", { name: /edit due date/i }).textContent).toBe(
        "Due tomorrow",
      );
      expect(screen.queryByText(/Overdue/)).toBeNull();
    },
  );

  it("keeps the date and 24-hour time when a timed deadline is overdue", () => {
    vi.setSystemTime(new Date(2026, 7, 9, 12));
    renderTodoRow({
      todo: {
        ...highTodo,
        due_date: new Date(2026, 7, 9, 9).toISOString(),
        due_date_has_time: true,
      },
    });
    expect(screen.getByRole("button", { name: /edit due date/i }).textContent).toBe(
      "Overdue · 09:00",
    );
  });

  it("preserves the year in a deadline outside the current year", () => {
    renderTodoRow({ todo: { ...highTodo, due_date: "2027-08-09" } });
    expect(screen.getByRole("button", { name: /edit due date/i }).textContent).toBe(
      "Due Aug 9, 2027",
    );
  });
  it("moves keyboard focus before completing and removing the current row", () => {
    const onUpdate = vi.fn();
    render(
      <section aria-label="Todo board" tabIndex={-1}>
        <TodoRow todo={{ ...highTodo, status: "started" }} onUpdate={onUpdate} onDelete={vi.fn()} />
        <TodoRow
          todo={{ ...highTodo, id: "next", name: "Next task" }}
          onUpdate={onUpdate}
          onDelete={vi.fn()}
        />
      </section>,
    );
    const complete = screen.getByRole("button", { name: /mark "deploy app" as complete/i });
    complete.focus();
    fireEvent.click(complete);
    expect(document.activeElement).toBe(
      screen.getByRole("button", { name: /mark "next task" as complete/i }),
    );
    expect(onUpdate).toHaveBeenCalledWith({ id: "todo-high", status: "complete" });
  });
  it.each([false, true])(
    "keeps the calendar available without a false overdue label (compact=%s)",
    (compact) => {
      renderTodoRow({ compact, todo: { ...highTodo, due_date: null, today_date: "2026-08-08" } });
      const dateControl = screen.getByRole("button", { name: /edit due date/i });
      expect(dateControl.textContent).toBe("");
      expect(dateControl.parentElement?.className).toContain("text-muted-foreground");
      expect(dateControl.querySelector("svg")).toBeTruthy();
      fireEvent.click(dateControl);
      expect(screen.getByRole("button", { name: "Done" })).toBeTruthy();
    },
  );
  it.each([false, true])("keeps tomorrow deadlines neutral (compact=%s)", (compact) => {
    renderTodoRow({ compact, todo: { ...highTodo, due_date: "2026-08-10" } });
    expect(screen.getByText("Due tomorrow")).toBeTruthy();
    const control = screen.getByRole("button", { name: /edit due date/i });
    expect(control.parentElement?.className).toContain("text-muted-foreground");
  });

  it.each(["2026-08-08", "2026-08-10"])("does not warn for completed items due %s", (due_date) => {
    renderTodoRow({ todo: { ...highTodo, due_date, status: "complete" } });
    const wrapper = screen.getByRole("button", { name: /edit due date/i }).parentElement;
    expect(wrapper?.className).toContain("text-muted-foreground");
    expect(wrapper?.className).not.toMatch(/text-todo-overdue|text-health-warning/);
  });

  it("switches from gray tomorrow to yellow today at midnight without a refresh", () => {
    vi.setSystemTime(new Date("2026-08-10T03:59:30Z"));
    renderTodoRow({ todo: { ...highTodo, due_date: "2026-08-10" } });
    expect(screen.getByText("Due tomorrow")).toBeTruthy();
    const control = screen.getByRole("button", { name: /edit due date/i });
    expect(control.parentElement?.className).toContain("text-muted-foreground");
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(screen.getByText("Due today")).toBeTruthy();
    expect(control.parentElement?.className).toContain("text-health-warning");
  });

  it("updates urgency after a timed deadline without a refresh", () => {
    vi.setSystemTime(new Date(2026, 7, 9, 12));
    renderTodoRow({
      todo: {
        ...highTodo,
        due_date: new Date(2026, 7, 9, 12, 0, 30).toISOString(),
        due_date_has_time: true,
      },
    });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(
      screen.getByRole("button", { name: /edit due date/i }).parentElement?.className,
    ).toContain("text-todo-overdue");
  });

  it("refreshes date labels when the window regains focus", () => {
    vi.setSystemTime(new Date(2026, 7, 9, 12));
    renderTodoRow({ todo: { ...highTodo, due_date: "2026-08-10" } });
    vi.setSystemTime(new Date(2026, 7, 10, 12));
    fireEvent(window, new Event("focus"));
    expect(screen.getByText("Due today")).toBeTruthy();
  });
  it.each(["not_started", "started"] as const)("completes a %s todo in one click", (status) => {
    const { onUpdate } = renderTodoRow({ todo: { ...highTodo, status } });

    fireEvent.click(screen.getByRole("button", { name: /mark "deploy app" as complete/i }));

    expect(onUpdate).toHaveBeenCalledExactlyOnceWith({ id: "todo-high", status: "complete" });
  });

  it("shows a legacy started todo as unfinished", () => {
    renderTodoRow({ todo: { ...highTodo, status: "started" } });
    const control = screen.getByRole("button", { name: /mark "deploy app" as complete/i });
    expect(control.querySelector("svg")?.classList.contains("lucide-circle")).toBe(true);
    expect(control.querySelector("svg")?.classList.contains("text-muted-foreground")).toBe(true);
  });

  it("sends the edited name when the row name is saved", () => {
    const { onUpdate } = renderTodoRow();

    fireEvent.click(screen.getByRole("button", { name: "Deploy app" }));
    const input = screen.getByRole("textbox", { name: /edit todo name/i });
    fireEvent.change(input, { target: { value: "Ship app" } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onUpdate).toHaveBeenCalledWith({ id: "todo-high", name: "Ship app" });
  });

  it("does not render priority controls", () => {
    renderTodoRow();

    expect(screen.queryAllByRole("button", { name: /^change/i })).toHaveLength(0);
  });

  it.each([
    ["full-page", false],
    ["compact", true],
  ])("shows a soft red overdue label in the %s row", (_layout, compact) => {
    renderTodoRow({
      compact,
      todo: {
        ...highTodo,
        due_date: "2026-08-08",
        today_date: "2026-08-08",
        today_sort_order: 0,
      },
    });

    const overdue = screen.getByText("Yesterday");
    expect(overdue.closest("button")?.parentElement?.className).toContain("text-todo-overdue");
    expect(overdue.className).not.toContain("text-muted-foreground");
  });

  it("sends the selected due date when its date control is used", () => {
    const { onUpdate } = renderTodoRow();

    expect(screen.queryByRole("button", { name: /december 25, 2026/i })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /edit due date for "deploy app"/i }));
    fireEvent.click(screen.getByRole("button", { name: /december 25, 2026/i }));
    fireEvent.click(screen.getByRole("button", { name: /^done$/i }));

    expect(onUpdate).toHaveBeenCalledWith({
      id: "todo-high",
      due_date: new Date(2026, 11, 25, 9, 0).toISOString(),
      due_date_has_time: true,
    });
  });

  it("shows timestamp due dates with a compact local time", () => {
    const dueDate = new Date(2026, 7, 9, 15, 30).toISOString();
    renderTodoRow({ todo: { ...highTodo, due_date: dueDate, due_date_has_time: true } });

    expect(
      screen.getByRole("button", { name: /edit due date for "deploy app"/i }).textContent,
    ).toContain(`Due today · ${format(new Date(dueDate), "HH:mm")}`);
  });

  it("keeps a migrated UTC-midnight due date on its original calendar day without a time", () => {
    renderTodoRow({
      todo: {
        ...highTodo,
        due_date: "2026-08-09T00:00:00.000Z",
        due_date_has_time: false,
      },
    });

    expect(
      screen.getByRole("button", { name: /edit due date for "deploy app"/i }).textContent,
    ).toBe("Due today");
  });

  it("clears both the due date and its time metadata", () => {
    const { onUpdate } = renderTodoRow({
      todo: {
        ...highTodo,
        due_date: new Date(2026, 7, 9, 15, 30).toISOString(),
        due_date_has_time: true,
      },
    });

    fireEvent.click(screen.getByRole("button", { name: /edit due date for "deploy app"/i }));
    fireEvent.click(screen.getByRole("button", { name: /clear due date/i }));
    fireEvent.click(screen.getByRole("button", { name: /^done$/i }));

    expect(onUpdate).toHaveBeenCalledWith({
      id: "todo-high",
      due_date: null,
      due_date_has_time: false,
    });
  });

  it("contains a selected compact date and time without overflowing its control", () => {
    const dueDate = new Date(2026, 7, 9, 15, 30).toISOString();
    renderTodoRow({
      compact: true,
      todo: { ...highTodo, due_date: dueDate, due_date_has_time: true },
    });

    const trigger = screen.getByRole("button", { name: /edit due date for "deploy app"/i });
    const value = trigger.querySelector("span");

    expect(trigger.parentElement?.className).toContain("todo-date");
    expect(trigger.className).toContain("overflow-hidden");
    expect(value?.className).toContain("min-w-0");
    expect(value?.className).toContain("whitespace-nowrap");
    expect(value?.className).not.toContain("truncate");
  });

  it("keeps overdue due dates visually distinct", () => {
    renderTodoRow({ todo: { ...highTodo, due_date: "2026-08-08" } });

    expect(
      screen.getByRole("button", { name: /edit due date for "deploy app"/i }).parentElement
        ?.className,
    ).toContain("text-todo-overdue");
  });

  it("sends the todo id when its delete control is clicked", () => {
    const { onDelete } = renderTodoRow();

    fireEvent.click(screen.getByRole("button", { name: /delete "deploy app"/i }));

    expect(onDelete).toHaveBeenCalledWith("todo-high");
  });

  it("keeps compact controls focusable and preserves the 44px row target", () => {
    renderTodoRow({ compact: true });

    const row = screen.getByRole("listitem");
    const dragControl = screen.getByRole("button", { name: /drag to move "deploy app"/i });

    expect(row.className).toContain("min-h-[44px]");
    expect(row.className).toContain("px-1");
    expect(row.className).toContain("motion-reduce:transition-none");
    expect(screen.getByRole("button", { name: "Deploy app" }).className).toContain("text-sm");
    expect(screen.getByRole("button", { name: /mark "deploy app" as complete/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /edit due date for "deploy app"/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /delete "deploy app"/i })).toBeTruthy();
    expect(dragControl).toBeTruthy();
    dragControl.focus();
    expect(document.activeElement).toBe(dragControl);
  });

  it("uses one aligned compact grid with a leading drag handle", () => {
    renderTodoRow({ compact: true });

    const row = screen.getByRole("listitem");
    const nameControl = screen.getByRole("button", { name: "Deploy app" });
    const statusControl = screen.getByRole("button", { name: /mark "deploy app" as complete/i });
    const dragControl = screen.getByRole("button", { name: /drag to move "deploy app"/i });

    expect(row.className).toContain("grid");
    expect(row.className).toContain("gap-0.5");
    expect(row.className).toContain("px-1");
    expect(dragControl.className).toContain("w-4");
    expect(dragControl.className).not.toContain("w-6");
    expect(dragControl.className).toContain("opacity-40");
    expect(dragControl.className).not.toContain("min-w-11");
    expect(nameControl.className).toContain("min-w-0");
    expect(nameControl.className).toContain("overflow-hidden");
    expect(row.firstElementChild).toBe(dragControl);
    expect(row.children[1]).toBe(statusControl);
    expect(screen.getAllByRole("button", { name: /drag to move "deploy app"/i })).toHaveLength(1);
    expect(
      dragControl.compareDocumentPosition(nameControl) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("clamps compact names to two lines and wraps the full-page name", () => {
    renderTodoRow({ compact: true });

    const compactName = screen.getByRole("button", { name: "Deploy app" }).querySelector("span");
    expect(compactName?.className).toContain("line-clamp-2");
    expect(compactName?.className).toContain("leading-5");
    expect(compactName?.className).not.toContain("truncate");

    cleanup();
    renderTodoRow();

    const fullName = screen.getByRole("button", { name: "Deploy app" }).querySelector("span");
    expect(fullName?.className).toContain("break-words");
    expect(fullName?.className).not.toContain("truncate");
    expect(fullName?.className).not.toContain("line-clamp-2");
  });

  it("keeps compact actions stable with calendar before trash", () => {
    renderTodoRow({ compact: true, todo: { ...highTodo, due_date: null } });

    const calendar = screen.getByRole("button", {
      name: /edit due date for "deploy app"/i,
    });
    const trash = screen.getByRole("button", { name: /delete "deploy app"/i });
    const calendarWrapper = calendar.parentElement;
    const actionRail = calendarWrapper?.parentElement;

    expect(calendar.compareDocumentPosition(trash) & Node.DOCUMENT_POSITION_FOLLOWING).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(actionRail?.className).toContain("gap-0.5");
    expect(calendarWrapper?.className).toContain("todo-date");
    expect(calendar.className).toContain("[@media(pointer:coarse)]:size-11");
    expect(trash.className).toContain("size-7");
    expect(trash.className).toContain("[@media(pointer:coarse)]:size-11");
    expect(trash.className).toContain("opacity-0");
    expect(trash.className).toContain("group-hover:opacity-100");
    expect(trash.className).toContain("group-focus-within:opacity-100");
  });

  it("keeps the full-page drag handle before the status control", () => {
    renderTodoRow();

    const row = screen.getByRole("listitem");
    const dragControl = screen.getByRole("button", { name: /drag to move "deploy app"/i });
    const statusControl = screen.getByRole("button", { name: /mark "deploy app" as complete/i });

    expect(row.className).toContain("flex gap-1 px-4");
    expect(dragControl.className).toContain("w-6");
    expect(row.firstElementChild).toBe(dragControl);
    expect(row.children[1]).toBe(statusControl);
  });

  it("identifies a pending compact todo and disables its actions until it is saved", () => {
    renderTodoRow({ compact: true, isPending: true });

    const nameControl = screen.getByRole("button", { name: /deploy app \(saving\)/i });
    expect(nameControl.contains(screen.getByText("Saving…"))).toBe(true);
    expect((nameControl as HTMLButtonElement).disabled).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: /mark "deploy app" as complete/i,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /edit due date for "deploy app"/i }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (
        screen.getByRole("button", {
          name: /delete "deploy app"/i,
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("makes drag and delete controls discoverable for coarse pointers", () => {
    renderTodoRow();

    expect(screen.getByRole("button", { name: /drag to move "deploy app"/i }).className).toContain(
      "[@media(pointer:coarse)]:opacity-100",
    );
    expect(screen.getByRole("button", { name: /delete "deploy app"/i }).className).toContain(
      "[@media(pointer:coarse)]:opacity-100",
    );
  });

  it("reveals the empty date icon when its focusable trigger receives focus", () => {
    renderTodoRow({ todo: { ...highTodo, due_date: null } });

    const dateTrigger = screen.getByRole("button", { name: /edit due date for "deploy app"/i });
    const emptyDateIcon = dateTrigger.querySelector("svg");
    dateTrigger.focus();

    expect(document.activeElement).toBe(dateTrigger);
    expect(emptyDateIcon?.className.baseVal).toContain("group-focus-visible/date:opacity-100");
  });

  it("keeps the empty date icon visible for coarse pointers", () => {
    renderTodoRow({ todo: { ...highTodo, due_date: null } });

    const dateTrigger = screen.getByRole("button", { name: /edit due date for "deploy app"/i });
    const emptyDateIcon = dateTrigger.querySelector("svg");

    expect(emptyDateIcon?.className.baseVal).toContain("[@media(pointer:coarse)]:opacity-100");
  });
});
