import { describe, expect, it } from "vitest";

import type { Todo } from "#/lib/database.types";
import { findTodoSection, createDropResolver } from "./-todoDrag";

function makeTodo(id: string, priority: "high" | "low", sort_order: number): Todo {
  return {
    id,
    name: id,
    priority,
    status: "not_started",
    due_date: null,
    due_date_has_time: false,
    today_date: null,
    today_sort_order: null,
    sort_order,
    created_at: "2026-08-10T00:00:00.000Z",
  };
}

describe("todo drop positions", () => {
  const first = makeTodo("first", "high", 0);
  const second = makeTodo("second", "high", 1);
  const low = makeTodo("low", "low", 0);
  const groups = { tomorrow: [], today: [], high: [first, second], low: [low] };

  it("resolves both planning targets without mutating the source", () => {
    const row = { ...first, due_date: "2027-01-05" };
    const initial = { ...groups, high: [row] };
    const drop = createDropResolver(initial, first.id);
    expect(drop("section-tomorrow", false)).toEqual({ section: "tomorrow", index: 0 });
    expect(drop("section-today-end", true)).toEqual({ section: "today", index: 0 });
    expect(findTodoSection(initial, first.id)).toBe("high");
    expect(initial.high[0]).toEqual({ ...first, due_date: "2027-01-05" });
  });
  it("uses the requested side of a row, including when crossing priorities", () => {
    const drop = createDropResolver(groups, first.id);
    expect(drop(low.id, false)).toEqual({ section: "low", index: 0 });
    expect(drop(low.id, true)).toEqual({ section: "low", index: 1 });
    expect(drop("priority-low-end", false)).toEqual({ section: "low", index: 1 });
    expect(drop(second.id, true)).toEqual({ section: "high", index: 1 });
    expect(drop(second.id, false)).toBeNull();
  });
  it("keeps dated tasks before undated ones and in deadline order", () => {
    const initial = {
      ...groups,
      high: [{ ...first, due_date: "2027-01-05" }, second],
      low: [{ ...low, due_date: "2027-01-06" }],
    };
    expect(createDropResolver(initial, first.id)(second.id, true)).toBeNull();
    expect(createDropResolver(initial, first.id)(low.id, true)).toEqual({
      section: "low",
      index: 0,
    });
    expect(createDropResolver(initial, second.id)(low.id, false)).toEqual({
      section: "low",
      index: 1,
    });
  });
  it.each(["today", "tomorrow"] as const)(
    "does not offer unsavable automatic reorders in %s",
    (section) => {
      const rows = [first, second].map((todo) => ({ ...todo, due_date: "2027-01-05" }));
      const initial = { ...groups, high: [], [section]: rows };
      const drop = createDropResolver(initial, first.id);
      expect(drop(second.id, true)).toBeNull();
      expect(drop(second.id, null)).toBeNull();
      expect(drop("section-" + section + "-end", true)).toBeNull();
      const other = section === "today" ? "tomorrow" : "today";
      expect(drop("section-" + other, false)).toEqual({ section: other, index: 0 });
      const planned = { ...rows[0], today_date: "2027-01-05", today_sort_order: 0 };
      expect(
        createDropResolver({ ...initial, [section]: [planned, rows[1]] }, first.id)(
          second.id,
          true,
        ),
      ).toBeNull();
    },
  );

  it("supports keyboard motion in both directions", () => {
    expect(createDropResolver(groups, first.id)(second.id, null)).toEqual({
      section: "high",
      index: 1,
    });
    expect(createDropResolver(groups, second.id)(first.id, null)).toEqual({
      section: "high",
      index: 0,
    });
  });
  it("ignores the original slot and stale IDs", () => {
    expect(createDropResolver(groups, first.id)(first.id, true)).toBeNull();
    expect(createDropResolver(groups, first.id)("missing", true)).toBeNull();
    expect(createDropResolver(groups, "missing")(low.id, false)).toBeNull();
  });
});
