import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getPlanningDays } from "../../todos/-todoDates";
import type { Todo } from "#/lib/database.types";
import {
  describeTodoDeadline,
  dueDateSortValue,
  getTorontoDateKey,
  getTodosInSavedOrder,
  groupAndSortTodos,
  automaticDay,
  TODO_SECTION_ORDER,
} from "./-todoUtils";

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-07-01T12:00:00Z"));
});
afterEach(() => vi.useRealTimers());

describe("Toronto planning days", () => {
  const now = new Date("2026-09-17T16:00:00Z");

  it("splits overdue, tomorrow and later deadlines without duplicates or writes", () => {
    const overdue = makeTodo({
      id: "overdue",
      priority: "high",
      due_date: "2026-09-16T16:00:00Z",
      due_date_has_time: true,
    });
    const boundary = makeTodo({
      id: "boundary",
      due_date: "2026-09-19T03:59:59Z",
      due_date_has_time: true,
    });
    const later = makeTodo({
      id: "later",
      due_date: "2026-09-19T04:00:00Z",
      due_date_has_time: true,
    });
    const original = structuredClone([overdue, boundary, later]);
    const groups = groupAndSortTodos([overdue, boundary, later], now);
    expect(groups.today.map((todo) => todo.id)).toEqual(["overdue"]);
    expect(groups.tomorrow).toEqual([boundary]);
    expect(groups.high).toEqual([]);
    expect(groups.low).toEqual([later]);
    expect([overdue, boundary, later]).toEqual(original);
    expect(getTodosInSavedOrder([overdue, boundary, later], "today")).toEqual([]);
    expect(getTodosInSavedOrder([overdue, boundary, later], "high")).toEqual([overdue]);
  });

  it("returns to saved priority after moving the deadline, but preserves manual Today", () => {
    const automatic = makeTodo({
      priority: "high",
      due_date: "2026-09-18T16:00:00Z",
      due_date_has_time: true,
    });
    expect(groupAndSortTodos([automatic], now).tomorrow).toEqual([automatic]);
    const postponed = { ...automatic, due_date: "2026-09-30T16:00:00Z" };
    expect(groupAndSortTodos([postponed], now).high).toEqual([postponed]);
    const manual = { ...postponed, today_date: "2026-09-17" };
    expect(groupAndSortTodos([manual], now).today).toEqual([manual]);
  });

  it("keeps completed items archived and ignores absent or invalid deadlines", () => {
    expect(automaticDay(makeTodo(), getPlanningDays(now))).toBeNull();
    expect(automaticDay(makeTodo({ due_date: "invalid" }), getPlanningDays(now))).toBeNull();
    expect(
      groupAndSortTodos([makeTodo({ due_date: "2026-09-17", status: "complete" })], now).today,
    ).toEqual([]);
  });

  it("uses Toronto midnight for date-only deadlines, including precision metadata", () => {
    const boundary = new Date("2026-09-18T04:00:00Z");
    for (const due_date of ["2026-09-19", "2026-09-19T00:00:00Z"]) {
      const todo = makeTodo({ due_date, due_date_has_time: false });
      expect(automaticDay(todo, getPlanningDays(new Date(boundary.getTime() - 1)))).toBeNull();
      expect(automaticDay(todo, getPlanningDays(boundary))).toBe("tomorrow");
    }
  });

  it.each([
    ["2026-03-09", "2026-03-09T04:00:00Z"],
    ["2026-11-02", "2026-11-02T05:00:00Z"],
    ["2027-01-01", "2027-01-01T05:00:00Z"],
  ])("rolls plans and deadlines into Today at Toronto midnight on %s", (day, midnight) => {
    const planned = makeTodo({ today_date: day, due_date: "2029-01-01" });
    const due = makeTodo({ due_date: day });
    const carry = makeTodo({ today_date: "2025-04-02" });
    const archived = makeTodo({ today_date: day, status: "complete" });
    const rows = [planned, due, carry, archived];
    const before = groupAndSortTodos(rows, new Date(Date.parse(midnight) - 1));
    expect(before.tomorrow).toEqual([due, planned]);
    expect(before.today).toEqual([carry]);
    const after = groupAndSortTodos(rows, new Date(midnight));
    expect(after.tomorrow).toEqual([]);
    expect(after.today).toEqual([due, planned, carry]);
    expect(planned.due_date).toBe("2029-01-01");
  });
  it("keeps equal-deadline manual rows reorderable ahead of automatic rows", () => {
    const due_date = "2026-09-18";
    const automatic = makeTodo({ due_date, sort_order: 0 });
    const planned = makeTodo({ due_date, today_date: due_date, today_sort_order: 5 });
    expect(groupAndSortTodos([automatic, planned], now).tomorrow).toEqual([planned, automatic]);
  });
  it("gives a manual plan precedence over a conflicting deadline", () => {
    const later = makeTodo({ today_date: "2026-09-18", due_date: "2026-09-14" });
    const sooner = makeTodo({ today_date: "2026-09-17", due_date: "2026-09-18" });
    expect(groupAndSortTodos([later, sooner], now)).toEqual({
      tomorrow: [later],
      today: [sooner],
      high: [],
      low: [],
    });
  });
});

function makeTodo(overrides: Partial<Todo> = {}): Todo {
  return {
    id: crypto.randomUUID(),
    name: "Test todo",
    status: "not_started",
    priority: "low",
    due_date: null,
    due_date_has_time: false,
    today_date: null,
    today_sort_order: null,
    sort_order: 0,
    created_at: "2026-01-01T00:00:00Z",
    ...overrides,
  };
}

describe("groupAndSortTodos", () => {
  it("puts Today todos in one exclusive section and keeps their priority", () => {
    const grouped = groupAndSortTodos([
      makeTodo({
        id: "today-low",
        priority: "low",
        today_date: "2026-09-13",
        today_sort_order: 0,
      }),
      makeTodo({ id: "high-complete", priority: "high", status: "complete", sort_order: 0 }),
      makeTodo({ id: "high-active", priority: "high", status: "not_started", sort_order: 1 }),
      makeTodo({ id: "low-active", priority: "low", status: "started", sort_order: 0 }),
    ]);

    expect(TODO_SECTION_ORDER).toEqual(["today", "tomorrow", "high", "low"]);
    expect(Object.keys(grouped)).toEqual(["today", "tomorrow", "high", "low"]);
    expect(grouped.today.map((todo) => todo.id)).toEqual(["today-low"]);
    expect(grouped.today[0]?.priority).toBe("low");
    expect(grouped.high.map((todo) => todo.id)).toEqual(["high-active"]);
    expect(grouped.low.map((todo) => todo.id)).toEqual(["low-active"]);
  });

  it("sorts the Today section by its independent order", () => {
    const grouped = groupAndSortTodos([
      makeTodo({ id: "second", today_date: "2026-09-12", today_sort_order: 1 }),
      makeTodo({ id: "first", priority: "high", today_date: "2026-09-13", today_sort_order: 0 }),
    ]);

    expect(grouped.today.map((todo) => todo.id)).toEqual(["first", "second"]);
  });

  it("sorts earlier due dates before persisted manual order", () => {
    const grouped = groupAndSortTodos([
      makeTodo({
        id: "persisted-first",
        due_date: "2026-08-12T00:00:00.000Z",
        due_date_has_time: false,
        sort_order: 0,
      }),
      makeTodo({
        id: "due-earlier",
        due_date: "2026-08-11T00:00:00.000Z",
        due_date_has_time: false,
        sort_order: 1,
      }),
    ]);

    expect(grouped.low.map((todo) => todo.id)).toEqual(["due-earlier", "persisted-first"]);
  });

  it.each(["today", "high", "low"] as const)(
    "puts dated items before undated items in %s",
    (section) => {
      const sectionFields =
        section === "today" ? { today_date: "2026-09-16" } : { priority: section };
      const grouped = groupAndSortTodos([
        makeTodo({ ...sectionFields, id: "undated", sort_order: 0, today_sort_order: 0 }),
        makeTodo({
          ...sectionFields,
          id: "later",
          due_date: "2026-09-20",
          sort_order: 1,
          today_sort_order: 1,
        }),
        makeTodo({
          ...sectionFields,
          id: "earlier",
          due_date: "2026-09-17",
          sort_order: 2,
          today_sort_order: 2,
        }),
      ]);
      expect(grouped[section].map((todo) => todo.id)).toEqual(["earlier", "later", "undated"]);
    },
  );

  it.each(["today", "high", "low"] as const)(
    "keeps manual order for matching due dates and undated items in %s",
    (section) => {
      const sectionFields =
        section === "today" ? { today_date: "2026-09-16" } : { priority: section };
      const grouped = groupAndSortTodos([
        makeTodo({
          ...sectionFields,
          id: "dated-second",
          due_date: "2026-09-17",
          sort_order: 4,
          today_sort_order: 4,
        }),
        makeTodo({ ...sectionFields, id: "undated-second", sort_order: 3, today_sort_order: 3 }),
        makeTodo({
          ...sectionFields,
          id: "dated-first",
          due_date: "2026-09-17",
          sort_order: 2,
          today_sort_order: 2,
        }),
        makeTodo({ ...sectionFields, id: "undated-first", sort_order: 1, today_sort_order: 1 }),
      ]);
      expect(grouped[section].map((todo) => todo.id)).toEqual([
        "dated-first",
        "dated-second",
        "undated-first",
        "undated-second",
      ]);
    },
  );

  it("sorts a date-only deadline after the previous local evening", () => {
    const grouped = groupAndSortTodos([
      makeTodo({ id: "next-day", due_date: "2026-09-18", sort_order: 1 }),
      makeTodo({
        id: "local-evening",
        due_date: new Date(2026, 8, 17, 23, 30).toISOString(),
        due_date_has_time: true,
        sort_order: 1,
      }),
    ]);
    expect(grouped.low.map((todo) => todo.id)).toEqual(["local-evening", "next-day"]);
  });

  it("orders timed deadlines earliest first on the same day", () => {
    const grouped = groupAndSortTodos([
      makeTodo({
        id: "afternoon",
        due_date: new Date(2026, 8, 17, 15).toISOString(),
        due_date_has_time: true,
        sort_order: 0,
      }),
      makeTodo({
        id: "morning",
        due_date: new Date(2026, 8, 17, 9).toISOString(),
        due_date_has_time: true,
        sort_order: 1,
      }),
    ]);
    expect(grouped.low.map((todo) => todo.id)).toEqual(["morning", "afternoon"]);
  });

  it("sorts date-only deadlines after earlier timed deadlines that day", () => {
    const grouped = groupAndSortTodos([
      makeTodo({
        id: "afternoon",
        due_date: "2026-08-09T18:00:00.000Z",
        due_date_has_time: true,
      }),
      makeTodo({
        id: "end-of-day",
        due_date: "2026-08-09T00:00:00.000Z",
        due_date_has_time: false,
      }),
    ]);

    expect(grouped.low.map((todo) => todo.id)).toEqual(["afternoon", "end-of-day"]);
  });

  it.each([
    ["2026-03-08", "2026-03-09T03:59:00Z"],
    ["2026-11-01", "2026-11-02T04:59:00Z"],
  ])("sorts %s at 23:59 Toronto across daylight saving", (day, instant) => {
    const todo = makeTodo({ due_date: day, due_date_has_time: false });
    expect(dueDateSortValue(todo)).toBe(Date.parse(instant));
    const now = new Date(instant);
    expect(describeTodoDeadline(todo, "today", now, true)).toEqual({
      label: "Due",
      urgency: "today",
    });
    expect(describeTodoDeadline(todo, "today", new Date(+now + 60000), true).urgency).toBe(
      "overdue",
    );
  });

  it("infers a legacy timestamp without precision metadata as timed", () => {
    const legacyTimedTodo = makeTodo({
      id: "legacy-timed-later",
      due_date: "2026-08-09T23:30:00-04:00",
    });
    delete (legacyTimedTodo as Partial<Todo>).due_date_has_time;

    const grouped = groupAndSortTodos([
      legacyTimedTodo,
      makeTodo({
        id: "timed-earlier",
        due_date: "2026-08-10T01:00:00.000Z",
        due_date_has_time: true,
      }),
    ]);

    expect(grouped.low.map((todo) => todo.id)).toEqual(["timed-earlier", "legacy-timed-later"]);
  });

  it("sorts date-only metadata by the timestamp's UTC calendar date", () => {
    const grouped = groupAndSortTodos([
      makeTodo({
        id: "date-only-next-day",
        due_date: "2026-08-09T23:30:00-04:00",
        due_date_has_time: false,
      }),
      makeTodo({
        id: "timed-previous-day",
        due_date: "2026-08-09T12:00:00.000Z",
        due_date_has_time: true,
      }),
    ]);

    expect(grouped.low.map((todo) => todo.id)).toEqual([
      "timed-previous-day",
      "date-only-next-day",
    ]);
  });
});

describe("Today dates", () => {
  it.each(["today", "high", "low"] as const)(
    "archives completed items in %s without changing database membership",
    (section) => {
      const fields = section === "today" ? { today_date: "2026-09-17" } : { priority: section };
      const complete = makeTodo({ ...fields, status: "complete" });
      expect(groupAndSortTodos([complete])[section]).toEqual([]);
      expect(getTodosInSavedOrder([complete], section)).toEqual([complete]);
    },
  );
  it("uses the Toronto calendar date across UTC midnight", () => {
    expect(getTorontoDateKey(new Date("2026-09-14T02:30:00.000Z"))).toBe("2026-09-13");
  });

  it("carries a planned task forward without assigning a deadline", () => {
    const todo = makeTodo({ today_date: "2026-09-12", due_date: null });
    expect(groupAndSortTodos([todo], new Date("2026-09-13T16:00:00Z")).today).toEqual([todo]);
    expect(todo.due_date).toBeNull();
  });
});
