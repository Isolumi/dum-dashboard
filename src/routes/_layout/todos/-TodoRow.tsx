import { Circle, CircleCheck, GripVertical, Trash2 } from "lucide-react";
import { parseISO } from "date-fns";
import { memo, useEffect, useRef, useState } from "react";
import type { DraggableAttributes, DraggableSyntheticListeners } from "@dnd-kit/core";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import type { Todo, TodoStatus } from "#/lib/database.types";
import { cn } from "#/lib/utils";

import { TodoDueDatePicker } from "./-TodoDueDatePicker";
import {
  formatTodoPastDateLabel,
  formatTodoDueDateLabel,
  getTodoDueDateUrgency,
} from "./-todoDueDate";
import { getTorontoDateKey, isTodoTodayOverdue } from "./-todoUtils";

export interface TodoRowProps {
  todo: Todo;
  onUpdate: (fields: {
    id: string;
    name?: string;
    priority?: "high" | "low";
    status?: "not_started" | "started" | "complete";
    due_date?: string | null;
    due_date_has_time?: boolean;
  }) => void;
  onDelete: (id: string) => void;
  dragListeners?: DraggableSyntheticListeners;
  dragAttributes?: DraggableAttributes;
  dragActivatorRef?: (element: HTMLElement | null) => void;
  compact?: boolean;
  isPending?: boolean;
  dragDisabled?: boolean;
}

const STATUS_CYCLE: Record<TodoStatus, TodoStatus> = {
  not_started: "complete",
  started: "complete",
  complete: "not_started",
};

const STATUS_ICONS: Record<TodoStatus, React.ReactNode> = {
  not_started: <Circle className="text-muted-foreground" />,
  started: <Circle className="text-muted-foreground" />,
  complete: <CircleCheck className="text-muted-foreground" />,
};

const STATUS_NEXT_LABEL: Record<TodoStatus, string> = {
  not_started: "complete",
  started: "complete",
  complete: "not started",
};

function TodoRowComponent({
  todo,
  onUpdate,
  onDelete,
  dragListeners,
  dragAttributes,
  dragActivatorRef,
  compact = false,
  isPending = false,
  dragDisabled = false,
}: TodoRowProps) {
  const [isEditingName, setIsEditingName] = useState(false);
  const [nameValue, setNameValue] = useState(todo.name);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const [now, setNow] = useState(() => new Date());
  const hasDate = Boolean(todo.due_date || todo.today_date);
  useEffect(() => {
    if (!hasDate) return;
    const refresh = () => setNow(new Date());
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refresh();
    };
    refresh();
    const timer = window.setInterval(refreshWhenVisible, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [hasDate]);
  const dateUrgency = getTodoDueDateUrgency(todo.due_date, todo.due_date_has_time, now);
  const urgency = todo.status === "complete" ? "later" : dateUrgency;
  const isTodayOverdue = !todo.due_date && isTodoTodayOverdue(todo, now);
  const dateLabel = todo.due_date
    ? dateUrgency === "overdue"
      ? formatTodoPastDateLabel(todo.due_date, todo.due_date_has_time, now)
      : formatTodoDueDateLabel(todo.due_date, todo.due_date_has_time, now).replace(
          /, (\d{2}:\d{2})$/,
          " · $1",
        )
    : todo.today_date && isTodayOverdue
      ? formatTodoPastDateLabel(todo.today_date, false, parseISO(getTorontoDateKey(now)))
      : undefined;
  const dueDateColour =
    urgency === "overdue" || isTodayOverdue
      ? "text-todo-overdue"
      : urgency === "soon"
        ? "text-health-warning"
        : "text-muted-foreground";

  function saveName() {
    const trimmed = nameValue.trim();
    if (trimmed && trimmed !== todo.name) {
      onUpdate({ id: todo.id, name: trimmed });
    } else {
      setNameValue(todo.name);
    }
    setIsEditingName(false);
  }

  function revertName() {
    setNameValue(todo.name);
    setIsEditingName(false);
  }

  function handleNameKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      saveName();
    } else if (e.key === "Escape") {
      revertName();
    }
  }

  function handleNameBlur(e: React.FocusEvent<HTMLInputElement>) {
    const relatedTarget = e.relatedTarget as HTMLElement | null;
    const row = e.currentTarget.closest("[role='listitem']");
    if (row && relatedTarget && row.contains(relatedTarget)) {
      return;
    }
    saveName();
  }

  return (
    <div
      role="listitem"
      data-dated={Boolean(dateLabel)}
      className={cn(
        "group min-h-[44px] items-center rounded-md transition-colors motion-reduce:transition-none hover:bg-accent",
        compact
          ? "grid grid-cols-[1rem_2.75rem_minmax(0,1fr)_auto] gap-0.5 px-1"
          : "flex gap-1 px-4",
        "todo-item",
        todo.status === "complete" && "opacity-60",
      )}
    >
      <button
        ref={dragActivatorRef}
        {...dragAttributes}
        {...dragListeners}
        disabled={dragDisabled || isPending}
        className={`h-11 ${compact ? "w-4" : "w-6"} min-w-0 shrink-0 touch-none cursor-grab rounded-md text-muted-foreground opacity-40 transition-opacity motion-reduce:transition-none group-hover:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing disabled:cursor-default`}
        aria-label={`Drag to move "${todo.name}"`}
      >
        <GripVertical className="size-4" />
      </button>

      {/* Status icon button */}
      <Button
        variant="ghost"
        size="icon"
        data-todo-status="true"
        onClick={(event) => {
          const nextStatus = STATUS_CYCLE[todo.status];
          if (nextStatus === "complete" && document.activeElement === event.currentTarget) {
            const board = event.currentTarget.closest<HTMLElement>(
              'section[aria-label="Todo board"]',
            );
            const controls = Array.from(
              board?.querySelectorAll<HTMLButtonElement>(
                '[data-todo-status="true"]:not(:disabled)',
              ) ?? [],
            );
            const index = controls.indexOf(event.currentTarget);
            (controls[index + 1] ?? controls[index - 1] ?? board)?.focus({ preventScroll: true });
          }
          onUpdate({ id: todo.id, status: nextStatus });
        }}
        disabled={isPending}
        aria-label={`Mark "${todo.name}" as ${STATUS_NEXT_LABEL[todo.status]}`}
        className="size-11 shrink-0"
      >
        {STATUS_ICONS[todo.status]}
      </Button>

      {/* Name field */}
      {isEditingName ? (
        <Input
          ref={nameInputRef}
          autoFocus
          value={nameValue}
          onChange={(e) => setNameValue(e.target.value)}
          onKeyDown={handleNameKeyDown}
          onBlur={handleNameBlur}
          disabled={isPending}
          aria-label="Edit todo name"
          className={cn(
            "min-h-11 flex-1 border-0 p-0 shadow-none focus-visible:ring-1 focus-visible:ring-ring/50",
            compact ? "min-w-0 text-sm" : "text-base",
          )}
        />
      ) : (
        <button
          type="button"
          className={`flex min-h-11 min-w-0 flex-1 cursor-pointer items-center overflow-hidden rounded-md text-left focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 ${compact ? "text-sm" : "text-base"} ${todo.status === "complete" ? "text-muted-foreground line-through" : ""}`}
          onClick={() => {
            setNameValue(todo.name);
            setIsEditingName(true);
          }}
          title={todo.name}
          disabled={isPending}
          aria-label={isPending ? `${todo.name} (saving)` : undefined}
        >
          <span
            className={cn(
              "min-w-0",
              compact ? "line-clamp-2 leading-5 break-words" : "break-words py-1",
            )}
          >
            {todo.name}
          </span>
          {isPending && (
            <span className="ml-2 shrink-0 text-xs text-muted-foreground">Saving…</span>
          )}
        </button>
      )}

      {compact ? (
        <div className="todo-compact-actions flex shrink-0 items-center gap-0.5">
          <div
            className={cn(
              "flex shrink-0 items-center justify-end gap-1 text-right",
              todo.due_date || isTodayOverdue ? "w-32" : "w-9 [@media(pointer:coarse)]:w-11",
              dueDateColour,
            )}
          >
            <TodoDueDatePicker
              displayLabel={dateLabel}
              value={todo.due_date}
              onChange={(due_date, due_date_has_time) =>
                onUpdate({ id: todo.id, due_date, due_date_has_time })
              }
              label={`Edit due date for "${todo.name}"`}
              compact
              hasTime={todo.due_date_has_time}
              now={now}
              disabled={isPending}
            />
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => onDelete(todo.id)}
            disabled={isPending}
            aria-label={`Delete "${todo.name}"`}
            className="todo-remove size-9 shrink-0 opacity-0 transition-opacity motion-reduce:transition-none hover:text-destructive group-hover:opacity-100 group-focus-within:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:size-11 [@media(pointer:coarse)]:opacity-100"
          >
            <Trash2 />
          </Button>
        </div>
      ) : (
        <>
          <div
            className={cn(
              "todo-full-date flex w-40 shrink-0 items-center justify-end gap-1 text-right",
              dueDateColour,
            )}
          >
            <TodoDueDatePicker
              displayLabel={dateLabel}
              value={todo.due_date}
              onChange={(due_date, due_date_has_time) =>
                onUpdate({ id: todo.id, due_date, due_date_has_time })
              }
              label={`Edit due date for "${todo.name}"`}
              hasTime={todo.due_date_has_time}
              now={now}
              disabled={isPending}
            />
          </div>

          <Button
            variant="ghost"
            size="icon"
            onClick={() => onDelete(todo.id)}
            disabled={isPending}
            aria-label={`Delete "${todo.name}"`}
            className="todo-remove size-11 shrink-0 opacity-0 transition-opacity motion-reduce:transition-none hover:text-destructive group-hover:opacity-100 focus-visible:opacity-100 [@media(pointer:coarse)]:opacity-100"
          >
            <Trash2 />
          </Button>
        </>
      )}
    </div>
  );
}

export const TodoRow = memo(TodoRowComponent);
