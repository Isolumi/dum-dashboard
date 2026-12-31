import { memo, useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, Plus, X } from "lucide-react";

import { cn } from "#/lib/utils";
import { formatTodoDueDate } from "./-todoDueDate";
import { TODO_SECTION_LABELS, type TodoSection } from "./-todoUtils";
import type { TodoCreateFields, TodoPlan } from "./-useTodoController";
import { TodoDueDatePicker } from "./-TodoDueDatePicker";

export interface AddTodoRowProps {
  onCreate: (fields: TodoCreateFields) => void;
  compact?: boolean;
  section?: TodoSection;
  onClose?: () => void;
}

function AddTodoRowComponent({ onCreate, compact = false, section, onClose }: AddTodoRowProps) {
  const [isExpanded, setIsExpanded] = useState(Boolean(section));
  const initialPlan = section === "today" || section === "tomorrow" ? section : null;
  const [plan, setPlan] = useState<TodoPlan>(initialPlan);
  const [name, setName] = useState("");
  const [dueDate, setDueDate] = useState<string | null>(null);
  const [dueDateHasTime, setDueDateHasTime] = useState(false);

  const collapsedRowRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef(false);

  useEffect(() => {
    if (!isExpanded && restoreFocusRef.current) {
      restoreFocusRef.current = false;
      collapsedRowRef.current?.focus({ preventScroll: true });
    }
  }, [isExpanded]);

  const resetForm = useCallback(() => {
    restoreFocusRef.current = true;
    setName("");
    setDueDate(null);
    setDueDateHasTime(false);
    setPlan(initialPlan);
    setIsExpanded(false);
    onClose?.();
  }, [onClose, initialPlan]);

  const handleSubmit = useCallback(
    (again = false) => {
      if (name.trim().length === 0) return;
      onCreate({
        name: name.trim(),
        priority: section === "high" ? "high" : "low",
        ...(plan ? { plan } : {}),
        due_date: dueDate,
        due_date_has_time: dueDateHasTime,
      });
      if (again) {
        setPlan(initialPlan);
        setName("");
        setDueDate(null);
        setDueDateHasTime(false);
      } else resetForm();
    },
    [name, dueDate, section, plan, initialPlan, dueDateHasTime, onCreate, resetForm],
  );

  if (!isExpanded) {
    return (
      <div
        ref={collapsedRowRef}
        className={cn(
          "todo-add-trigger min-h-[44px] cursor-pointer items-center rounded-md transition-colors motion-reduce:transition-none hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-muted-foreground/40",
          compact ? "flex gap-2 px-2" : "flex gap-2 px-4",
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
        <Plus className={"size-4"} />
        <span className={cn("font-medium", compact ? "text-xs" : "text-sm")}>Add a todo...</span>
      </div>
    );
  }

  return (
    <form
      className="todo-composer min-w-0 flex-1 rounded-md bg-accent/30 ring-1 ring-inset ring-border/50 focus-within:ring-primary/45"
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
      <div className="flex min-w-0 items-center gap-0.5 pl-2 pr-1">
        <input
          autoComplete="off"
          aria-keyshortcuts="Enter Shift+Enter Escape"
          title="Enter to save · Shift+Enter to add another · Esc to cancel"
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
          className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground/80 [@media(pointer:coarse)]:text-base"
          aria-label={section ? `New todo in ${TODO_SECTION_LABELS[section]}` : "New todo name"}
        />

        <div className="todo-new-date min-w-0 shrink-0 text-primary" data-selected={!!dueDate}>
          <TodoDueDatePicker
            presentation="dialog"
            value={dueDate}
            hasTime={dueDateHasTime}
            plan={plan}
            onChange={(value, hasTime, nextPlan) => {
              if (nextPlan !== undefined) setPlan(nextPlan);
              setDueDate(value);
              setDueDateHasTime(hasTime);
            }}
            label="Choose date and time"
            compact={compact}
            showValue={!!dueDate || plan !== initialPlan}
            displayLabel={
              dueDate
                ? formatTodoDueDate(dueDate, dueDateHasTime)
                : plan !== initialPlan
                  ? plan
                    ? TODO_SECTION_LABELS[plan]
                    : "Auto"
                  : undefined
            }
          />
        </div>

        <button
          type="submit"
          aria-label="Add"
          title="Add · Enter"
          disabled={!name.trim()}
          className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground hover:bg-primary/85 disabled:bg-muted disabled:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring [@media(pointer:coarse)]:size-10"
        >
          <ArrowUp aria-hidden className="size-4" />
        </button>
        {!section && (
          <button
            type="button"
            aria-label="Cancel"
            title="Cancel · Esc"
            onClick={resetForm}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground [@media(pointer:coarse)]:size-10"
          >
            <X aria-hidden className="size-3.5" />
          </button>
        )}
      </div>
    </form>
  );
}

export const AddTodoRow = memo(AddTodoRowComponent);
