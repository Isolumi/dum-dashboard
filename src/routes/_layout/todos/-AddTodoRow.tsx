import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";

import { Button } from "#/components/ui/button";
import { Input } from "#/components/ui/input";
import { cn } from "#/lib/utils";
import { formatTodoDueDate } from "./-todoDueDate";
import { TODO_SECTION_LABELS, type TodoSection } from "./-todoUtils";
import type { TodoCreateFields } from "./-useTodoController";
import { TodoDueDatePicker } from "./-TodoDueDatePicker";

export interface AddTodoRowProps {
  onCreate: (fields: TodoCreateFields) => void;
  compact?: boolean;
  section?: TodoSection;
  onClose?: () => void;
}

function AddTodoRowComponent({ onCreate, compact = false, section, onClose }: AddTodoRowProps) {
  const [isExpanded, setIsExpanded] = useState(Boolean(section));
  const [name, setName] = useState("");
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [dueDateHasTime, setDueDateHasTime] = useState(false);

  const collapsedRowRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    if (!isExpanded && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      collapsedRowRef.current?.focus();
    }
  }, [isExpanded]);

  const resetForm = useCallback(() => {
    restoreFocusRef.current = true;
    setName("");
    setDueDate(null);
    setDueDateHasTime(false);
    setIsExpanded(false);
    onClose?.();
  }, [onClose]);

  const handleSubmit = useCallback(
    (again = false) => {
      if (name.trim().length === 0) return;
      onCreate({
        name: name.trim(),
        priority: section === "high" ? "high" : "low",
        ...(section === "today" || section === "tomorrow" ? { plan: section } : {}),
        due_date: dueDate,
        due_date_has_time: dueDateHasTime,
      });
      if (again) {
        setName("");
        setDueDate(null);
        setDueDateHasTime(false);
      } else resetForm();
    },
    [name, dueDate, section, dueDateHasTime, onCreate, resetForm],
  );

  if (!isExpanded) {
    return (
      <div
        ref={collapsedRowRef}
        className={cn(
          "min-h-[44px] cursor-pointer items-center rounded-md transition-colors motion-reduce:transition-none hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-muted-foreground/40",
          compact ? "grid grid-cols-[2.75rem_minmax(0,1fr)] gap-1 px-2" : "flex gap-2 px-4",
        )}
        onClick={() => {
          setIsExpanded(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setIsExpanded(true);
          } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            setName(e.key);
            setIsExpanded(true);
          }
        }}
        tabIndex={0}
        role="button"
        aria-label="Add a new todo"
      >
        <Plus className={cn("text-muted-foreground", compact && "justify-self-center")} />
        <span className={cn("font-medium text-primary", compact ? "text-xs" : "text-sm")}>
          Add a todo...
        </span>
      </div>
    );
  }

  return (
    <form
      className="rounded-md bg-accent/30 ring-1 ring-inset ring-border/50"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.defaultPrevented) return;
        event.preventDefault();
        resetForm();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        handleSubmit();
      }}
    >
      <div
        className={cn(
          "min-h-[44px] items-center",
          compact
            ? "grid grid-cols-[minmax(5rem,1fr)_auto_auto] gap-1 px-2 py-1 sm:py-0"
            : "flex gap-2 px-4",
        )}
      >
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing) return;
            if (e.key === "Enter") {
              e.preventDefault();
              handleSubmit(e.shiftKey);
            } else if (e.key === "Escape") {
              e.preventDefault();
              resetForm();
            }
          }}
          placeholder={section ? `Add to ${TODO_SECTION_LABELS[section]}…` : "Todo name..."}
          autoFocus
          className={cn(
            "h-9 flex-1 rounded-lg border border-input/40 bg-input/20 px-3 shadow-none transition-colors motion-reduce:transition-none placeholder:text-muted-foreground/60 focus-visible:border-muted-foreground/70 focus-visible:bg-input/30 focus-visible:ring-1 focus-visible:ring-muted-foreground/30",
            compact ? "text-sm" : "text-base",
          )}
          aria-label={section ? `New todo in ${TODO_SECTION_LABELS[section]}` : "New todo name"}
        />

        <div className="w-11 shrink-0">
          <TodoDueDatePicker
            presentation="dialog"
            value={dueDate}
            hasTime={dueDateHasTime}
            onChange={(value, hasTime) => {
              setDueDate(value);
              setDueDateHasTime(hasTime);
            }}
            label="Choose date and time"
            compact={compact}
            showValue={false}
          />
        </div>

        <Button type="submit" disabled={!name.trim()} size="sm" className="h-9 min-h-0 shrink-0">
          Add
        </Button>
      </div>
      <div className="flex items-center justify-between gap-2 px-3 pb-1.5 text-xs text-muted-foreground">
        {dueDate && (
          <span className="text-primary">{formatTodoDueDate(dueDate, dueDateHasTime)}</span>
        )}
        <span className="hidden @lg/board:inline">Shift + Enter to add another</span>
        <button
          type="button"
          onClick={resetForm}
          className="ml-auto min-h-7 rounded px-2 hover:bg-accent hover:text-foreground"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

export const AddTodoRow = memo(AddTodoRowComponent);
