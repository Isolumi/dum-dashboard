import { TODO_SECTION_ORDER, dueDateSortValue } from "./-todoUtils";
import type { TodoGroups, TodoSection } from "./-todoUtils";

export type { TodoGroups } from "./-todoUtils";

const SECTION_TARGET_PATTERN = /^(?:section-(today|tomorrow)|priority-(high|low))(?:-end)?$/;

export function findTodoSection(groups: TodoGroups, id: string): TodoSection | null {
  if (groups.tomorrow.some((todo) => todo.id === id)) return "tomorrow";
  if (groups.today.some((todo) => todo.id === id)) return "today";
  if (groups.high.some((todo) => todo.id === id)) return "high";
  if (groups.low.some((todo) => todo.id === id)) return "low";
  return null;
}

export function getTargetSection(groups: TodoGroups, overId: string): TodoSection | null {
  const todoSection = findTodoSection(groups, overId);
  if (todoSection) return todoSection;

  const match = SECTION_TARGET_PATTERN.exec(overId);
  return match?.[1] === "today" || match?.[1] === "tomorrow"
    ? match[1]
    : match?.[2] === "high" || match?.[2] === "low"
      ? match[2]
      : null;
}

export function getTodoSectionTargetId(section: TodoSection, trailing = false): string {
  return `${section === "today" || section === "tomorrow" ? "section" : "priority"}-${section}${trailing ? "-end" : ""}`;
}

export interface DropPosition {
  section: TodoSection;
  index: number;
}

// Index the fixed layout once per drag. Pointer moves then need just a lookup
// and a midpoint comparison, even on boards with lots of dated tasks.
export function createDropResolver(groups: TodoGroups, id: string) {
  const source = findTodoSection(groups, id);
  if (!source) return () => null;
  const from = groups[source].findIndex((todo) => todo.id === id);
  const due = dueDateSortValue(groups[source][from]) ?? Infinity;
  const targets = new Map<
    string,
    { section: TodoSection; index: number; min: number; max: number }
  >();
  for (const section of TODO_SECTION_ORDER) {
    // Deadline-only rows have no saved day order. They can be planned by
    // dragging across sections, but cannot be reordered inside their day.
    const daySection = section === "today" || section === "tomorrow";
    if (source === section && daySection && !groups[source][from].today_date) continue;
    const rows = groups[section].filter((todo) => todo.id !== id);
    let min = 0,
      max = 0;
    for (const row of rows) {
      const deadline = dueDateSortValue(row) ?? Infinity;
      if (deadline < due) min++;
      if (deadline < due || (deadline === due && (!daySection || row.today_date))) max++;
    }
    rows.forEach((row, index) => targets.set(row.id, { section, index, min, max }));
    const end = { section, index: rows.length, min, max };
    targets.set(getTodoSectionTargetId(section), end);
    targets.set(getTodoSectionTargetId(section, true), end);
  }
  return (overId: string, after: boolean | null): DropPosition | null => {
    const target = targets.get(overId);
    if (!target) return null;
    const { section, min, max } = target;
    // Keyboard sorting advances one slot in the direction of travel.
    const placeAfter = after ?? (source === section && from <= target.index);
    const index = Math.max(min, Math.min(max, target.index + Number(placeAfter)));
    return source === section && from === index ? null : { section, index };
  };
}
