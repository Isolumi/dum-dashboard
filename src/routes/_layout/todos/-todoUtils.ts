import { parseISO } from "date-fns";
import { getPlanningDays, getTorontoDateKey } from "#/routes/todos/-todoDates";
export { getTorontoDateKey } from "#/routes/todos/-todoDates";
import type { Todo, TodoPriority } from "#/lib/database.types";
import { getTodoDueDateCalendarKey } from "./-todoDueDate";

export type TodoSection = "tomorrow" | "today" | TodoPriority;
export type TodoGroups = Record<TodoSection, Todo[]>;

export const TODO_SECTION_ORDER: TodoSection[] = ["tomorrow", "today", "high", "low"];
export const TODO_SECTION_LABELS: Record<TodoSection, string> = {
  tomorrow: "Tomorrow",
  today: "Today",
  high: "High",
  low: "Low",
};

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function deadlineDay(todo: Todo): string | null {
  if (!todo.due_date || todo.status === "complete") return null;
  const timestamp = Date.parse(todo.due_date);
  if (Number.isNaN(timestamp)) return null;
  const hasTime = todo.due_date_has_time ?? !DATE_ONLY_PATTERN.test(todo.due_date);
  return hasTime
    ? getTorontoDateKey(new Date(timestamp))
    : getTodoDueDateCalendarKey(todo.due_date);
}

export function isTodoDueSoon(todo: Todo, now = new Date()): boolean {
  const day = deadlineDay(todo);
  return day !== null && day <= getPlanningDays(now).tomorrow;
}

export function dueDateSortValue(todo: Todo): number | null {
  if (!todo.due_date) return null;

  const timestamp = Date.parse(todo.due_date);
  if (Number.isNaN(timestamp)) return null;

  const hasTime = todo.due_date_has_time ?? !DATE_ONLY_PATTERN.test(todo.due_date);
  if (hasTime) return timestamp;

  const utcDate = getTodoDueDateCalendarKey(todo.due_date);
  return parseISO(utcDate).getTime();
}

export function isTodoTodayOverdue(todo: Todo, now = new Date()): boolean {
  return Boolean(
    todo.today_date && todo.status !== "complete" && todo.today_date < getTorontoDateKey(now),
  );
}

// Match the database's concurrency checks, not the date-sorted display order.
export function getTodosInSavedOrder(
  todos: Todo[],
  section: Exclude<TodoSection, "tomorrow">,
): Todo[] {
  return todos
    .filter((todo) =>
      section === "today"
        ? Boolean(todo.today_date)
        : !todo.today_date && todo.priority === section,
    )
    .sort((a, b) => {
      const aOrder =
        section === "today" ? (a.today_sort_order ?? Number.POSITIVE_INFINITY) : a.sort_order;
      const bOrder =
        section === "today" ? (b.today_sort_order ?? Number.POSITIVE_INFINITY) : b.sort_order;
      if (aOrder !== bOrder) return aOrder - bOrder;
      return a.id.localeCompare(b.id);
    });
}

export function groupAndSortTodos(todos: Todo[], now = new Date()): TodoGroups {
  const groups: TodoGroups = { tomorrow: [], today: [], high: [], low: [] };
  const { today, tomorrow } = getPlanningDays(now);
  for (const todo of todos) {
    if (todo.status === "complete") continue;
    // Manual plans override deadlines. Carry unfinished plans forward without
    // rewriting their original dates or changing their saved priority.
    const day = todo.today_date ?? deadlineDay(todo);
    const section =
      day === tomorrow
        ? "tomorrow"
        : todo.today_date || (day && day <= today)
          ? "today"
          : todo.priority;
    groups[section].push(todo);
  }
  for (const key of TODO_SECTION_ORDER) {
    groups[key].sort((a, b) => {
      const aDueDate = dueDateSortValue(a);
      const bDueDate = dueDateSortValue(b);
      if (aDueDate !== bDueDate) {
        if (aDueDate === null) return 1;
        if (bDueDate === null) return -1;
        return aDueDate - bDueDate;
      }
      const aOrder =
        key === "today" || key === "tomorrow" ? (a.today_sort_order ?? a.sort_order) : a.sort_order;
      const bOrder =
        key === "today" || key === "tomorrow" ? (b.today_sort_order ?? b.sort_order) : b.sort_order;
      const sortOrderDifference = aOrder - bOrder;
      if (sortOrderDifference !== 0) return sortOrderDifference;

      return 0;
    });
  }
  return groups;
}
