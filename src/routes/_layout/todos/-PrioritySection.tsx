import { Plus, X } from "lucide-react";
import { memo, useMemo, useEffect, useRef, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable } from "@dnd-kit/sortable";
import {
  AnimatePresence,
  LazyMotion,
  domAnimation,
  m,
  usePresence,
  usePresenceData,
  useReducedMotion,
} from "motion/react";

import type { Todo } from "#/lib/database.types";
import { cn } from "#/lib/utils";
import type { TodoRowProps } from "./-TodoRow";
import { TodoRow } from "./-TodoRow";
import { getTodoSectionTargetId } from "./-todoDrag";
import type { TodoSection } from "./-todoUtils";
import { AddTodoRow, type AddTodoRowProps } from "./-AddTodoRow";

export interface PrioritySectionProps {
  priority: TodoSection;
  onCreate?: AddTodoRowProps["onCreate"];
  label: string;
  todos: Todo[];
  onUpdate: TodoRowProps["onUpdate"];
  onDelete: TodoRowProps["onDelete"];
  compact?: boolean;
  overview?: boolean;
  isPending?: (id: string) => boolean;
  animateRemoval?: boolean;
  creatingIds?: ReadonlySet<string>;
  rowKeys?: ReadonlyMap<string, string>;
  activeId?: string | null;
  dropIndex?: number;
  dropHint?: string;
}

const SECTION_LABEL_STYLES: Record<TodoSection, string> = {
  tomorrow: "text-foreground",
  today: "text-foreground",
  high: "text-muted-foreground",
  low: "text-muted-foreground",
};

type SectionTodoRowProps = TodoRowProps & {
  section: TodoSection;
  creating?: boolean;
  dropEdge?: "before" | "after";
};

// Only the overlay moves. Keep sortable registration for keyboard navigation.
const stationaryStrategy = () => null;

function RegisteredTodoRow({
  todo,
  onUpdate,
  onDelete,
  compact,
  isPending,
  dragDisabled,
  section,
}: SectionTodoRowProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useSortable({
    id: todo.id,
    animateLayoutChanges: () => false,
    transition: null,
    disabled: isPending ? true : { draggable: Boolean(dragDisabled), droppable: false },
    data: { section },
  });

  return (
    <div ref={setNodeRef} className={cn(isDragging && "opacity-25")}>
      <TodoRow
        todo={todo}
        section={section}
        onUpdate={onUpdate}
        onDelete={onDelete}
        dragListeners={isPending || dragDisabled ? undefined : listeners}
        dragAttributes={isPending || dragDisabled ? undefined : attributes}
        dragActivatorRef={setActivatorNodeRef}
        compact={compact}
        isPending={isPending}
        dragDisabled={dragDisabled}
      />
    </div>
  );
}

const AnimatedTodoRow = memo(function AnimatedTodoRow(props: SectionTodoRowProps) {
  // Only animate a newly submitted row. Keep its entrance running if the save
  // resolves mid-animation, even in a previously empty section.
  const [entering, setEntering] = useState(Boolean(props.creating));
  const [isPresent, safeToRemove] = usePresence();
  const animateRemoval = usePresenceData() !== false;
  const reducedMotion = useReducedMotion();
  const skipExit = !animateRemoval || reducedMotion;
  useEffect(() => {
    if (!isPresent && skipExit) safeToRemove?.();
  }, [isPresent, skipExit, safeToRemove]);
  if (!isPresent && skipExit) return null;

  return (
    <m.div
      initial={false}
      data-drop={props.dropEdge}
      data-entering={entering && isPresent && !reducedMotion ? "" : undefined}
      onAnimationEnd={
        entering
          ? (event) => {
              if (event.animationName === "todo-enter" && event.target === event.currentTarget)
                setEntering(false);
            }
          : undefined
      }
      exit={{ height: 0, opacity: 0 }}
      onAnimationComplete={() => {
        if (!isPresent) safeToRemove?.();
      }}
      transition={{ duration: 0.13, ease: "easeOut" }}
      inert={!isPresent}
      aria-hidden={!isPresent || undefined}
      className={cn("todo-slot relative", !isPresent && "pointer-events-none overflow-hidden")}
    >
      {/* Unregister the sortable immediately; the exit copy is visual only. */}
      {isPresent ? <RegisteredTodoRow {...props} /> : <TodoRow {...props} dragDisabled isPending />}
    </m.div>
  );
});

function PrioritySectionComponent({
  priority,
  label,
  onCreate,
  todos,
  onUpdate,
  onDelete,
  compact = false,
  overview = false,
  isPending,
  animateRemoval = true,
  rowKeys,
  creatingIds,
  dropIndex,
  dropHint,
  activeId,
}: PrioritySectionProps) {
  const [adding, setAdding] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const AddIcon = adding ? X : Plus;
  const reducedMotion = useReducedMotion();
  const todoIds = useMemo(() => todos.map((todo) => todo.id), [todos]);
  const targets = dropIndex === undefined ? [] : todoIds.filter((id) => id !== activeId);
  const before = dropIndex === undefined ? undefined : targets[dropIndex];
  const after = dropIndex === targets.length ? targets.at(-1) : undefined;
  const hasPendingTodo = todos.some((todo) => isPending?.(todo.id));
  const { setNodeRef: setDroppableNodeRef } = useDroppable({
    id: getTodoSectionTargetId(priority),
  });
  const { setNodeRef: setTrailingDropTargetRef } = useDroppable({
    id: getTodoSectionTargetId(priority, true),
  });

  return (
    <div
      ref={setDroppableNodeRef}
      data-drop={dropIndex === 0 && !targets.length ? "after" : undefined}
      className={cn(
        "todo-group relative flex flex-col",
        compact ? "gap-0" : "gap-1",
        overview && "border-b border-border/60 pb-1 last:border-none",
      )}
    >
      {/* Section header */}
      <div
        className={cn(
          "todo-heading flex items-center",
          adding && "is-adding",
          overview ? "gap-1 px-2 pt-1" : compact ? "gap-1 pr-2 pl-5 pt-1" : "gap-2 px-4 pt-2 pb-1",
        )}
      >
        <span
          className={cn(
            "font-semibold",
            compact ? "text-[13px]" : "text-sm",
            overview ? "text-foreground" : SECTION_LABEL_STYLES[priority],
          )}
        >
          {label}
        </span>
        {!adding && (
          <span className="ml-1 text-xs font-normal tabular-nums text-muted-foreground/80">
            {todos.length}
          </span>
        )}
        {dropHint && (
          <span role="status" className="ml-2 text-xs text-primary">
            {dropHint}
          </span>
        )}
        {adding && onCreate && (
          <AddTodoRow
            compact={compact}
            section={priority}
            onCreate={onCreate}
            onClose={() => {
              setAdding(false);
              trigger.current?.focus({ preventScroll: true });
            }}
          />
        )}

        {onCreate && (
          <button
            ref={trigger}
            type="button"
            aria-label={adding ? `Cancel adding to ${label}` : `Add todo to ${label}`}
            aria-expanded={adding}
            title={adding ? "Cancel" : `Add todo to ${label}`}
            onClick={() => setAdding(!adding)}
            className="todo-plus inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-primary focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent aria-expanded:text-primary [@media(pointer:coarse)]:size-10"
          >
            <AddIcon aria-hidden className="size-4" />
          </button>
        )}
      </div>
      {/* Todo rows */}
      {(!overview || todos.length > 0) && (
        <SortableContext items={todoIds} strategy={stationaryStrategy}>
          <LazyMotion features={domAnimation}>
            <div role="list" className={cn("relative", compact ? "min-h-8" : "min-h-11")}>
              {todos.length === 0 && !adding && (
                <m.p
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{
                    duration: reducedMotion ? 0 : 0.1,
                    delay: reducedMotion ? 0 : 0.18,
                  }}
                  className={cn(
                    "absolute inset-0 flex items-center text-sm text-muted-foreground",
                    compact ? "pl-11 text-xs" : "px-4",
                  )}
                >
                  No items
                </m.p>
              )}
              <AnimatePresence initial={false} custom={animateRemoval}>
                {todos.map((todo) => (
                  <AnimatedTodoRow
                    key={rowKeys?.get(todo.id) ?? todo.id}
                    creating={creatingIds?.has(todo.id)}
                    dropEdge={
                      todo.id === before ? "before" : todo.id === after ? "after" : undefined
                    }
                    todo={todo}
                    section={priority}
                    onUpdate={onUpdate}
                    onDelete={onDelete}
                    compact={compact}
                    isPending={isPending?.(todo.id)}
                    dragDisabled={hasPendingTodo}
                  />
                ))}
              </AnimatePresence>
            </div>
          </LazyMotion>
          {todos.length > 0 && (
            <div
              ref={setTrailingDropTargetRef}
              aria-hidden="true"
              className={cn(overview ? "absolute inset-x-0 bottom-0 h-1" : compact ? "h-2" : "h-3")}
            />
          )}
        </SortableContext>
      )}
    </div>
  );
}

export const PrioritySection = memo(PrioritySectionComponent);
