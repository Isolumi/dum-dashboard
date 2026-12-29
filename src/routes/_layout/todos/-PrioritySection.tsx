import { Plus, X, ChevronRight } from "lucide-react";
import { memo, useMemo, useEffect, useRef, useState } from "react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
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
  preview?: boolean;
  isPending?: (id: string) => boolean;
  isDragDisabled?: (id: string) => boolean;
  animateRemoval?: boolean;
}

const SECTION_LABEL_STYLES: Record<TodoSection, string> = {
  tomorrow: "text-foreground",
  today: "text-foreground",
  high: "text-muted-foreground",
  low: "text-muted-foreground",
};

type SectionTodoRowProps = TodoRowProps & { section: TodoSection };

function RegisteredTodoRow({
  todo,
  onUpdate,
  onDelete,
  compact,
  isPending,
  dragDisabled,
  section,
}: SectionTodoRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: todo.id,
    disabled: isPending ? true : { draggable: Boolean(dragDisabled), droppable: false },
    data: { section },
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div ref={setNodeRef} style={style} className={cn(isDragging && "relative z-10 opacity-0")}>
      <TodoRow
        todo={todo}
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

function AnimatedTodoRow(props: SectionTodoRowProps) {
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
      animate={{ height: "auto", opacity: 1 }}
      exit={{ height: 0, opacity: 0 }}
      onAnimationComplete={() => {
        if (!isPresent) safeToRemove?.();
      }}
      transition={{ duration: 0.18, ease: "easeOut" }}
      inert={!isPresent}
      aria-hidden={!isPresent || undefined}
      className={cn(!isPresent && "pointer-events-none overflow-hidden")}
    >
      {/* Unregister the sortable immediately; the exit copy is visual only. */}
      {isPresent ? <RegisteredTodoRow {...props} /> : <TodoRow {...props} dragDisabled isPending />}
    </m.div>
  );
}

function PrioritySectionComponent({
  priority,
  label,
  onCreate,
  todos,
  onUpdate,
  onDelete,
  compact = false,
  preview = false,
  isPending,
  isDragDisabled,
  animateRemoval = true,
}: PrioritySectionProps) {
  const [adding, setAdding] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const AddIcon = adding ? X : Plus;
  const reducedMotion = useReducedMotion();
  const [open, setOpen] = useState(!preview || priority === "today" || priority === "tomorrow");
  const emptyPreview = preview && todos.length === 0;
  const expanded = open && !emptyPreview;
  const [all, setAll] = useState(false);
  const limit = priority === "today" ? 4 : priority === "tomorrow" ? 2 : Infinity;
  const rows = useMemo(
    () => (!preview || all ? todos : todos.slice(0, limit)),
    [preview, all, todos, limit],
  );
  const todoIds = useMemo(() => rows.map((t) => t.id), [rows]);
  const hasPendingTodo = todos.some((todo) => isPending?.(todo.id));
  const pendingOutsidePreview =
    hasPendingTodo && (!open || todos.slice(rows.length).some((todo) => isPending?.(todo.id)));
  // Reveal optimistic additions and moves, including the board-wide add field.
  useEffect(() => {
    if (preview && pendingOutsidePreview) {
      setOpen(true);
      setAll(true);
    }
  }, [preview, pendingOutsidePreview]);
  const { setNodeRef: setDroppableNodeRef } = useDroppable({
    id: getTodoSectionTargetId(priority),
  });
  const { isOver: isTrailingDropTargetActive, setNodeRef: setTrailingDropTargetRef } = useDroppable(
    {
      id: getTodoSectionTargetId(priority, true),
    },
  );

  return (
    <div
      ref={setDroppableNodeRef}
      className={cn(
        "flex flex-col",
        compact ? "gap-0.5" : "gap-1",
        preview && "border-b border-border/60 pb-1 last:border-none",
      )}
    >
      {/* Section header */}
      <div
        className={cn(
          "flex items-center",
          preview ? "gap-1 px-2 pt-1" : compact ? "gap-1 pr-2 pl-5 pt-1" : "gap-2 px-4 pt-2 pb-1",
        )}
      >
        {preview ? (
          <button
            type="button"
            disabled={emptyPreview}
            aria-expanded={expanded}
            onClick={() => setOpen(!open)}
            className="flex items-center gap-1.5 text-[13px] font-semibold enabled:hover:text-primary"
          >
            <ChevronRight
              aria-hidden
              className={cn(
                "size-3 text-muted-foreground",
                emptyPreview && "invisible",
                expanded && "rotate-90",
              )}
            />
            {label}
          </button>
        ) : (
          <span
            className={cn(
              "font-semibold",
              compact ? "text-[13px]" : "text-sm",
              SECTION_LABEL_STYLES[priority],
            )}
          >
            {label}
          </span>
        )}
        <span className="ml-1 text-xs tabular-nums text-muted-foreground">({todos.length})</span>
        {onCreate && (
          <button
            ref={trigger}
            type="button"
            aria-label={adding ? `Cancel adding to ${label}` : `Add todo to ${label}`}
            aria-expanded={adding}
            title={adding ? "Cancel" : `Add todo to ${label}`}
            onClick={() => {
              if (!adding) {
                setOpen(true);
                setAll(true);
              }
              setAdding(!adding);
            }}
            className="inline-flex size-7 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-primary focus-visible:ring-2 focus-visible:ring-ring aria-expanded:bg-accent aria-expanded:text-primary [@media(pointer:coarse)]:size-10"
          >
            <AddIcon aria-hidden className="size-4" />
          </button>
        )}
      </div>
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

      {/* Todo rows */}
      {expanded && (
        <SortableContext items={todoIds} strategy={verticalListSortingStrategy}>
          <LazyMotion features={domAnimation}>
            <div
              role="list"
              className={cn("relative", !adding && (compact ? "min-h-8" : "min-h-11"))}
            >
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
                {rows.map((todo) => (
                  <AnimatedTodoRow
                    key={todo.id}
                    todo={todo}
                    section={priority}
                    onUpdate={onUpdate}
                    onDelete={onDelete}
                    compact={compact}
                    isPending={isPending?.(todo.id)}
                    dragDisabled={hasPendingTodo || isDragDisabled?.(todo.id)}
                  />
                ))}
              </AnimatePresence>
            </div>
          </LazyMotion>
          {todos.length > 0 && (
            <div
              ref={setTrailingDropTargetRef}
              aria-hidden="true"
              className={cn(
                "rounded-sm transition-colors",
                compact ? "h-2" : "h-3",
                isTrailingDropTargetActive && "bg-accent",
              )}
            />
          )}
          {preview && todos.length > limit && (
            <button
              type="button"
              onClick={() => setAll(!all)}
              className="mb-2 ml-12 self-start text-xs text-primary hover:underline"
            >
              {all ? "Show less" : `Show ${todos.length - limit} more`}
            </button>
          )}
        </SortableContext>
      )}
    </div>
  );
}

export const PrioritySection = memo(PrioritySectionComponent);
