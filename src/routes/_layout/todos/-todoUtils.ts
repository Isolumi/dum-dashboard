import { TZDateMini } from "@date-fns/tz";
import { format, parseISO } from "date-fns";
import { getPlanningDays, getTorontoDateKey } from "#/routes/todos/-todoDates";
export { getTorontoDateKey } from "#/routes/todos/-todoDates";
import type { Todo, TodoPriority } from "#/lib/database.types";
import {
  DEFAULT_TODO_DUE_TIME,
  getTodoDueDateCalendarKey,
  formatTodoDueDateLabel,
  formatTodoPastDateLabel,
  getTodoDueDateUrgency,
} from "./-todoDueDate";

export type TodoSection = "today" | "tomorrow" | TodoPriority;
export type TodoGroups = Record<TodoSection, Todo[]>;

export const TODO_SECTION_ORDER: TodoSection[] = ["today", "tomorrow", "high", "low"];
export const TODO_SECTION_LABELS: Record<TodoSection, string> = {
  today: "Today",
  tomorrow: "Tomorrow",
  high: "High",
  low: "Low",
};

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function deadlineDay(todo: Todo): string | null {
  if (!todo.due_date) return null;
  const timestamp = Date.parse(todo.due_date);
  if (Number.isNaN(timestamp)) return null;
  const hasTime = todo.due_date_has_time ?? !DATE_ONLY_PATTERN.test(todo.due_date);
  return hasTime
    ? getTorontoDateKey(new Date(timestamp))
    : getTodoDueDateCalendarKey(todo.due_date);
}

export function automaticDay(todo: Todo, days = getPlanningDays()) {
  const day = deadlineDay(todo);
  if (!day || todo.status === "complete") return null;
  return day === days.tomorrow ? "tomorrow" : day <= days.today ? "today" : null;
}

// Plans only affect placement. Describe the real deadline relative to the
// same Toronto calendar day used by the board, keeping the user's clock time.
export function describeTodoDeadline(
  todo: Todo,
  section: TodoSection | undefined,
  now: Date,
  compact: boolean,
) {
  const day = deadlineDay(todo);
  if (!day || !todo.due_date) return { label: undefined, urgency: "later" };
  const days = getPlanningDays(now);
  const today = parseISO(days.today);
  const timed = todo.due_date_has_time ?? !DATE_ONLY_PATTERN.test(todo.due_date);
  const time = timed ? format(parseISO(todo.due_date), "HH:mm") : "";
  const urgency =
    timed && Date.parse(todo.due_date) < now.getTime()
      ? "overdue"
      : getTodoDueDateUrgency(day, false, today);
  const matches = (section === "today" || section === "tomorrow") && day === days[section];
  if (urgency === "overdue") {
    const past = day === days.today ? "Overdue" : formatTodoPastDateLabel(day, false, today);
    return { label: time ? `${past} · ${time}` : past, urgency };
  }
  if (matches) return { label: time ? `Due ${time}` : "Due", urgency };
  const date = formatTodoDueDateLabel(day, false, today, compact);
  return { label: time ? `${date} · ${time}` : date, urgency };
}

export function dueDateSortValue(todo: Todo): number | null {
  if (!todo.due_date) return null;

  const timestamp = Date.parse(todo.due_date);
  if (Number.isNaN(timestamp)) return null;

  const hasTime = todo.due_date_has_time ?? !DATE_ONLY_PATTERN.test(todo.due_date);
  if (hasTime) return timestamp;

  // The stored date is a calendar key. Sorting it at UTC midnight would
  // place the task before every timed deadline on the same Toronto day.
  const [year, month, day] = getTodoDueDateCalendarKey(todo.due_date).split("-").map(Number);
  const [hours, minutes] = DEFAULT_TODO_DUE_TIME.split(":").map(Number);
  return new TZDateMini(year, month - 1, day, hours, minutes, "America/Toronto").getTime();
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
  const groups: TodoGroups = { today: [], tomorrow: [], high: [], low: [] };
  // Resolve Toronto time once per deadline, outside the sort comparator.
  const deadlines = new Map<Todo, number | null>();
  const days = getPlanningDays(now);
  for (const todo of todos) {
    if (todo.status === "complete") continue;
    // Manual plans override deadlines. Carry unfinished plans forward without
    // rewriting their original dates or changing their saved priority.
    const section = todo.today_date
      ? todo.today_date === days.tomorrow
        ? "tomorrow"
        : "today"
      : (automaticDay(todo, days) ?? todo.priority);
    groups[section].push(todo);
    deadlines.set(todo, dueDateSortValue(todo));
  }
  for (const key of TODO_SECTION_ORDER) {
    groups[key].sort((a, b) => {
      const aDueDate = deadlines.get(a) ?? null;
      const bDueDate = deadlines.get(b) ?? null;
      if (aDueDate !== bDueDate) {
        if (aDueDate === null) return 1;
        if (bDueDate === null) return -1;
        return aDueDate - bDueDate;
      }
      // Equal deadlines use the saved day order first. Automatic tasks
      // belong to priority lists and cannot participate in that order.
      if (
        (key === "today" || key === "tomorrow") &&
        Boolean(a.today_date) !== Boolean(b.today_date)
      ) {
        return a.today_date ? -1 : 1;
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
