import { createPortal } from "react-dom";
import { useCallback, useRef, useState } from "react";
import type { ReactElement } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import type {
  CollisionDetection,
  DragEndEvent,
  DragOverEvent,
  DragStartEvent,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { AlertCircle, Circle, GripVertical } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import type { Todo } from "#/lib/database.types";
import { cn } from "#/lib/utils";
import { TodoPickerLayout } from "./-TodoDueDatePicker";
import { AddTodoRow } from "./-AddTodoRow";
import { PrioritySection } from "./-PrioritySection";
import {
  createDropResolver,
  findTodoSection,
  getTargetSection,
  getTodoSectionTargetId,
} from "./-todoDrag";
import type { DropPosition, TodoGroups } from "./-todoDrag";
import { TODO_SECTION_LABELS, TODO_SECTION_ORDER, automaticDay } from "./-todoUtils";
import type { TodoController } from "./-useTodoController";

export interface TodoBoardProps {
  controller: TodoController;
  variant: "compact" | "full" | "overview";
}

function TodoBoardSkeleton({ compact }: { compact: boolean }) {
  return (
    <div className={cn("flex flex-col", compact ? "gap-1" : "gap-2")}>
      {Array.from({ length: compact ? 3 : 5 }).map((_, index) => (
        <div key={index} className={cn("flex items-center gap-2", compact ? "px-2" : "px-4")}>
          <Skeleton className="size-5 rounded-full" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-5 w-14 rounded-sm" />
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  );
}

function TodoDragPreview({ todo, compact }: { todo: Todo; compact: boolean }) {
  return (
    <div
      data-testid="todo-drag-overlay"
      aria-hidden="true"
      className={cn(
        "todo-floating pointer-events-none flex h-full w-fit max-w-[80%] items-center rounded-md bg-card pl-1 pr-3 text-foreground shadow-lg ring-1 ring-primary/40",
        compact ? "gap-2.5 text-sm" : "gap-2 text-base px-4",
      )}
    >
      <GripVertical className="size-4 shrink-0 text-muted-foreground" />
      <Circle className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 truncate">{todo.name}</span>
    </div>
  );
}

export function TodoBoard({ controller, variant }: TodoBoardProps): ReactElement {
  const compact = variant !== "full";
  const [activeId, setActiveId] = useState<string | null>(null);
  const [drop, setDrop] = useState<DropPosition | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);
  const initialGroupsRef = useRef<TodoGroups | null>(null);
  const resolveDrop = useRef<ReturnType<typeof createDropResolver> | null>(null);
  const pointerY = useRef<number | null>(null);
  const lastPosition = useRef<DropPosition | null>(null);
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 160, tolerance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );
  const displayedGroups = controller.grouped;
  const isPending = useCallback(
    (id: string) => controller.pendingIds.has(id),
    [controller.pendingIds],
  );
  const activeTodo = activeId
    ? (controller.todos.find((todo) => todo.id === activeId) ?? null)
    : null;
  // Backlog drops clear the plan. If a deadline still puts the task in a
  // day section, show where it will appear instead of a false insertion line.
  const fallbackDay =
    activeTodo && (drop?.section === "high" || drop?.section === "low")
      ? automaticDay(activeTodo)
      : null;
  const collisionDetectionStrategy: CollisionDetection = useCallback(
    (args) => {
      pointerY.current = args.pointerCoordinates?.y ?? null;
      const hits = args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);
      // Rows and trailing zones are more specific than their parent section.
      const row = hits.find(
        (hit) => !TODO_SECTION_ORDER.some((section) => hit.id === getTodoSectionTargetId(section)),
      );
      if (row) return [row];
      const id = getFirstCollision(hits, "id");
      if (id == null) return [];
      const section = getTargetSection(displayedGroups, String(id));
      if (!section || !displayedGroups[section].length) return [{ id }];
      const ids = new Set(displayedGroups[section].map((todo) => todo.id));
      const nearest = closestCenter({
        ...args,
        droppableContainers: args.droppableContainers.filter((c) => ids.has(String(c.id))),
      });
      return nearest.length ? [nearest[0]] : [{ id }];
    },
    [displayedGroups],
  );

  function getDrop({ over }: DragOverEvent | DragEndEvent) {
    if (!over || !resolveDrop.current) return null;
    const after =
      pointerY.current !== null && over.rect
        ? pointerY.current >= over.rect.top + over.rect.height / 2
        : null;
    return resolveDrop.current(String(over.id), after);
  }

  function finishDrag() {
    controller.setDragging(false);
    initialGroupsRef.current = null;
    resolveDrop.current = null;
    pointerY.current = null;
    lastPosition.current = null;
    setDrop(null);
    setActiveId(null);
  }

  function handleDragStart({ active }: DragStartEvent) {
    const id = String(active.id);
    if (!findTodoSection(controller.grouped, id)) return;
    initialGroupsRef.current = controller.grouped;
    resolveDrop.current = createDropResolver(controller.grouped, id);
    setActiveId(id);
    controller.setDragging(true);
  }

  function handleDragOver(event: DragOverEvent) {
    const next = getDrop(event);
    if (
      next?.section === lastPosition.current?.section &&
      next?.index === lastPosition.current?.index
    )
      return;
    lastPosition.current = next;
    setDrop(next);
  }

  function handleDragEnd(event: DragEndEvent) {
    const initial = initialGroupsRef.current;
    const id = String(event.active.id);
    const position = getDrop(event);
    if (initial && position) {
      const { section, index } = position;
      if (findTodoSection(initial, id) === section) {
        const ids = initial[section].map((t) => t.id).filter((key) => key !== id);
        ids.splice(index, 0, id);
        void controller.reorder(section, ids);
      } else {
        setMovingId(id);
        void controller.move(id, section, index).finally(() => setMovingId(null));
      }
    }
    finishDrag();
  }

  return (
    <section
      aria-label="Todo board"
      tabIndex={-1}
      className={cn(
        "@container/board flex flex-col gap-2",
        variant === "overview" && "max-h-[min(64svh,32rem)] overflow-y-auto gap-0 rounded-md",
        variant === "compact" && "max-h-[clamp(40rem,85svh,56rem)] overflow-y-auto",
      )}
    >
      <span role="status" className="sr-only">
        {controller.todos.some((todo) => todo.status === "complete")
          ? `${controller.todos.filter((todo) => todo.status === "complete").length} completed items in Archive`
          : ""}
      </span>
      {controller.status === "loading" ? (
        <TodoBoardSkeleton compact={compact} />
      ) : (
        <>
          {controller.status === "error" && controller.loadError && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertTitle>Error</AlertTitle>
              <AlertDescription className="flex items-center justify-between gap-3">
                <span>{controller.loadError}</span>
                <Button size="sm" variant="outline" onClick={() => void controller.retry()}>
                  Retry
                </Button>
              </AlertDescription>
            </Alert>
          )}
          <TodoPickerLayout>
            <DndContext
              sensors={sensors}
              collisionDetection={collisionDetectionStrategy}
              onDragMove={handleDragOver}
              onDragStart={handleDragStart}
              onDragOver={handleDragOver}
              onDragEnd={handleDragEnd}
              onDragCancel={finishDrag}
            >
              <div
                tabIndex={variant === "overview" ? 0 : undefined}
                role={variant === "overview" ? "group" : undefined}
                aria-label={variant === "overview" ? "Todo sections" : undefined}
                className={cn(
                  "flex flex-col",
                  variant === "overview"
                    ? "flex-auto overflow-y-auto scroll-py-2 rounded-md"
                    : compact
                      ? "gap-1"
                      : "gap-2",
                )}
              >
                {TODO_SECTION_ORDER.map((priority) => (
                  <PrioritySection
                    key={priority}
                    overview={variant === "overview"}
                    compact={compact}
                    priority={priority}
                    label={TODO_SECTION_LABELS[priority]}
                    todos={displayedGroups[priority]}
                    onCreate={controller.create}
                    onUpdate={controller.update}
                    onDelete={controller.remove}
                    isPending={isPending}
                    animateRemoval={!activeId && !movingId}
                    rowKeys={controller.rowKeys}
                    creatingIds={controller.creatingIds}
                    dropIndex={!fallbackDay && drop?.section === priority ? drop.index : undefined}
                    dropHint={
                      fallbackDay && drop?.section === priority
                        ? `Shows in ${TODO_SECTION_LABELS[fallbackDay]}`
                        : undefined
                    }
                    activeId={activeId}
                  />
                ))}
              </div>
              {typeof document !== "undefined" &&
                createPortal(
                  <DragOverlay dropAnimation={null}>
                    {activeTodo && <TodoDragPreview todo={activeTodo} compact={compact} />}
                  </DragOverlay>,
                  document.body,
                )}
            </DndContext>
            <div
              className={cn(
                "shrink-0 border-t pt-1",
                variant === "compact" && "sticky bottom-0 z-10 bg-card",
              )}
            >
              <AddTodoRow compact={compact} onCreate={controller.create} />
            </div>
          </TodoPickerLayout>
          {controller.mutationError && (
            <Alert variant="destructive">
              <AlertCircle />
              <AlertDescription>{controller.mutationError}</AlertDescription>
            </Alert>
          )}
        </>
      )}
    </section>
  );
}
