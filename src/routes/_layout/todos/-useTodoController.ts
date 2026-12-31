import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { z } from "zod";
import { useLastGood } from "#/hooks/useLastGood";
import { useListRefresh } from "#/hooks/useListRefresh";
import { getPlanningDays, nextTorontoMidnight } from "#/routes/todos/-todoDates";
import type { Todo, TodoPriority, TodoStatus } from "#/lib/database.types";
import {
  createTodo,
  deleteTodo,
  getTodos,
  moveTodo,
  planTodo,
  reorderTodos,
  updateTodo,
} from "#/routes/todos/todos.functions";
import {
  dueDateSortValue,
  getTorontoDateKey,
  getTodosInSavedOrder,
  groupAndSortTodos,
  type TodoGroups,
  type TodoSection,
} from "./-todoUtils";

const savedTodos = z.array(
  z.object({
    id: z.string(),
    name: z.string(),
    created_at: z.string(),
    status: z.enum(["not_started", "started", "complete"]),
    priority: z.enum(["high", "low"]),
    due_date: z.string().nullable(),
    due_date_has_time: z.boolean(),
    sort_order: z.number(),
    today_date: z.string().nullable(),
    today_sort_order: z.number().nullable(),
  }),
);

const POLL_INTERVAL_MS = 3_000;
const MUTATION_ERROR_DURATION_MS = 4_000;
const SAVE_ERROR = "Save failed — check your connection and try again.";
const REORDER_ERROR = "Reorder failed — check your connection and try again.";
const LOAD_ERROR = "Could not load todos. Refresh to try again.";

export type TodoPlan = "today" | "tomorrow" | null;

export type TodoUpdateFields = {
  plan?: TodoPlan;
  id: string;
  name?: string;
  priority?: TodoPriority;
  status?: TodoStatus;
  due_date?: string | null;
  due_date_has_time?: boolean;
};

type TodoUpdateState = Pick<
  Todo,
  | "name"
  | "priority"
  | "status"
  | "due_date"
  | "due_date_has_time"
  | "today_date"
  | "today_sort_order"
>;

function getTodoUpdateState(todo: Todo): TodoUpdateState {
  return {
    name: todo.name,
    priority: todo.priority,
    status: todo.status,
    due_date: todo.due_date,
    due_date_has_time: todo.due_date_has_time,
    today_date: todo.today_date,
    today_sort_order: todo.today_sort_order,
  };
}

export type TodoCreateFields = {
  name: string;
  priority: TodoPriority;
  plan?: "today" | "tomorrow";
  due_date: string | null;
  due_date_has_time: boolean;
};

export interface TodoController {
  todos: Todo[];
  grouped: TodoGroups;
  pendingIds: ReadonlySet<string>;
  creatingIds?: ReadonlySet<string>;
  rowKeys?: ReadonlyMap<string, string>;
  status: "loading" | "ready" | "error";
  loadError: string | null;
  mutationError: string | null;
  retry(): Promise<void>;
  create(fields: TodoCreateFields): Promise<void>;
  update(fields: TodoUpdateFields): Promise<void>;
  remove(id: string): Promise<void>;
  reorder(section: TodoSection, orderedIds: string[]): Promise<void>;
  move(id: string, targetSection: TodoSection, targetIndex: number): Promise<void>;
  setDragging(active: boolean): void;
}

export function useTodoController(initialTodos?: Todo[]): TodoController {
  const hasInitialTodos = initialTodos !== undefined;
  const [todos, setTodos] = useState<Todo[]>(() => initialTodos ?? []);
  const [now, setNow] = useState(() => new Date());
  const nowRef = useRef(now);
  const [status, setStatus] = useState<TodoController["status"]>(() =>
    hasInitialTodos ? "ready" : "loading",
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [creatingIds, setCreatingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [pendingPlan, setPendingPlan] = useState<{
    id: string;
    section: TodoSection;
    index: number;
  } | null>(null);
  // Keep the same React element when the server assigns its permanent id.
  const [rowKeys, setRowKeys] = useState<ReadonlyMap<string, string>>(() => new Map());
  const todosRef = useRef(initialTodos ?? []);
  const pendingIdsRef = useRef(new Set<string>());
  const updatingIdsRef = useRef(new Set<string>());
  const blockedIdsRef = useRef(new Set<string>());
  const mutationCountRef = useRef(0);
  const mutationRevisionRef = useRef(0);
  const loadRequestRef = useRef(0);
  const lastSettledRef = useRef(0);
  const updateQueuesRef = useRef(new Map<string, Promise<void>>());
  const updateVersionsRef = useRef(new Map<string, number>());
  const updateCommittedRef = useRef(new Map<string, TodoUpdateState>());
  const orderingQueueRef = useRef<Promise<void>>(Promise.resolve());
  const orderingQueueBusyRef = useRef(false);
  const shouldLoadInitiallyRef = useRef(!hasInitialTodos);
  const draggingRef = useRef(false);

  const replaceTodos = useCallback((replace: (current: Todo[]) => Todo[]) => {
    const next = replace(todosRef.current);
    todosRef.current = next;
    setTodos(next);
  }, []);

  const cache = useLastGood("Todos", "todos", savedTodos, (rows) => {
    if (hasInitialTodos) return;
    replaceTodos(() => rows);
    setStatus("ready");
  });

  const markPending = useCallback((id: string) => {
    pendingIdsRef.current.add(id);
    blockedIdsRef.current.add(id);
    setPendingIds(new Set([...pendingIdsRef.current, ...updatingIdsRef.current]));
  }, []);

  const clearPending = useCallback((id: string) => {
    pendingIdsRef.current.delete(id);
    blockedIdsRef.current.delete(id);
    setPendingIds(new Set([...pendingIdsRef.current, ...updatingIdsRef.current]));
  }, []);

  const markPendingIds = useCallback((ids: string[]) => {
    for (const id of ids) pendingIdsRef.current.add(id);
    setPendingIds(new Set([...pendingIdsRef.current, ...updatingIdsRef.current]));
  }, []);

  const clearPendingIds = useCallback((ids: string[]) => {
    for (const id of ids) pendingIdsRef.current.delete(id);
    setPendingIds(new Set([...pendingIdsRef.current, ...updatingIdsRef.current]));
  }, []);

  const markBlockedPendingIds = useCallback((ids: string[]) => {
    for (const id of ids) {
      pendingIdsRef.current.add(id);
      blockedIdsRef.current.add(id);
    }
    setPendingIds(new Set([...pendingIdsRef.current, ...updatingIdsRef.current]));
  }, []);

  const clearBlockedPendingIds = useCallback((ids: string[]) => {
    for (const id of ids) {
      pendingIdsRef.current.delete(id);
      blockedIdsRef.current.delete(id);
    }
    setPendingIds(new Set([...pendingIdsRef.current, ...updatingIdsRef.current]));
  }, []);

  const runOrderingMutation = useCallback((mutation: () => Promise<void>): Promise<void> => {
    const request = orderingQueueBusyRef.current
      ? orderingQueueRef.current.then(mutation)
      : mutation();
    orderingQueueBusyRef.current = true;

    const queueTail = request.then(
      () => undefined,
      () => undefined,
    );
    orderingQueueRef.current = queueTail;

    return request.finally(() => {
      if (orderingQueueRef.current === queueTail) orderingQueueBusyRef.current = false;
    });
  }, []);

  useEffect(() => {
    if (!mutationError) return;
    const timer = setTimeout(() => setMutationError(null), MUTATION_ERROR_DURATION_MS);
    return () => clearTimeout(timer);
  }, [mutationError]);

  const activeLoads = useRef(0);
  const loadTodos = useCallback(
    async ({ showLoading = true }: { showLoading?: boolean } = {}): Promise<void> => {
      activeLoads.current++;
      const requestId = ++loadRequestRef.current;
      const revisionAtRequestStart = mutationRevisionRef.current;
      const mutationActiveAtRequestStart = mutationCountRef.current > 0;
      if (showLoading && !cache.hasData()) setStatus("loading");

      try {
        const fresh = await cache.read(getTodos());
        if (requestId <= lastSettledRef.current) return;
        lastSettledRef.current = requestId;
        const mutationOverlappedRequest =
          mutationActiveAtRequestStart ||
          mutationCountRef.current > 0 ||
          mutationRevisionRef.current !== revisionAtRequestStart;
        // A refresh may have started just before the user grabbed a row.
        if (!mutationOverlappedRequest && !draggingRef.current) {
          replaceTodos(() => fresh);
          cache.save(fresh);
          setLoadError(null);
        }
        setStatus("ready");
      } catch {
        if (requestId <= lastSettledRef.current) return;
        lastSettledRef.current = requestId;
        cache.fail();
        setLoadError(LOAD_ERROR);
        setStatus((current) => (current === "ready" ? current : "error"));
      } finally {
        activeLoads.current--;
      }
    },
    [cache, replaceTodos],
  );

  useEffect(() => {
    if (!shouldLoadInitiallyRef.current) return;
    shouldLoadInitiallyRef.current = false;
    void loadTodos();
  }, [loadTodos]);

  const refreshClock = useCallback(() => {
    if (draggingRef.current) return;
    nowRef.current = new Date();
    setNow(nowRef.current);
  }, []);

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshClock();
    };
    // Local date boundaries must advance independently of network reads.
    let clock: ReturnType<typeof setTimeout>;
    const schedule = () => {
      const current = new Date();
      clock = setTimeout(
        () => {
          refreshWhenVisible();
          schedule();
        },
        nextTorontoMidnight(current) - current.getTime(),
      );
    };
    schedule();
    window.addEventListener("focus", refreshClock);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      clearTimeout(clock);
      window.removeEventListener("focus", refreshClock);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [refreshClock]);

  useListRefresh(
    "todos",
    () => {
      if (draggingRef.current) return;
      return loadTodos({ showLoading: false });
    },
    POLL_INTERVAL_MS,
    () => draggingRef.current || mutationCountRef.current > 0 || activeLoads.current > 0,
  );

  const setDragging = useCallback(
    (active: boolean) => {
      draggingRef.current = active;
      if (!active) refreshClock();
    },
    [refreshClock],
  );

  const beginMutation = useCallback(() => {
    mutationCountRef.current += 1;
    mutationRevisionRef.current += 1;
  }, []);

  const endMutation = useCallback(() => {
    mutationCountRef.current = Math.max(0, mutationCountRef.current - 1);
    if (!mutationCountRef.current) cache.edit(todosRef.current);
  }, [cache]);

  const create = useCallback(
    async (fields: TodoCreateFields): Promise<void> => {
      const name = fields.name.trim();
      if (name.length === 0) return;

      beginMutation();
      const priorityTodos = todosRef.current.filter((todo) => todo.priority === fields.priority);
      const order = Math.max(-1, ...priorityTodos.map((todo) => todo.sort_order)) + 1;
      const plannedOrder = fields.plan
        ? Math.max(-1, ...todosRef.current.map((todo) => todo.today_sort_order ?? -1)) + 1
        : null;
      const optimisticTodo: Todo = {
        id: crypto.randomUUID(),
        name,
        priority: fields.priority,
        status: "not_started",
        due_date: fields.due_date,
        due_date_has_time: fields.due_date_has_time,
        sort_order: order,
        today_date: fields.plan ? getPlanningDays()[fields.plan] : null,
        today_sort_order: plannedOrder,
        created_at: new Date().toISOString(),
      };
      replaceTodos((current) => [...current, optimisticTodo]);
      setCreatingIds((ids) => new Set(ids).add(optimisticTodo.id));
      markPending(optimisticTodo.id);

      try {
        const created = await createTodo({
          data: {
            name,
            priority: fields.priority,
            ...(fields.plan ? { plan: fields.plan } : {}),
            status: "not_started",
            due_date: fields.due_date,
            due_date_has_time: fields.due_date_has_time,
          },
        });
        setRowKeys((keys) => new Map(keys).set(created.id, optimisticTodo.id));
        replaceTodos((current) =>
          current.map((todo) => (todo.id === optimisticTodo.id ? created : todo)),
        );
      } catch {
        replaceTodos((current) => current.filter((todo) => todo.id !== optimisticTodo.id));
        setMutationError(SAVE_ERROR);
      } finally {
        setCreatingIds((ids) => {
          const remaining = new Set(ids);
          remaining.delete(optimisticTodo.id);
          return remaining;
        });
        clearPending(optimisticTodo.id);
        endMutation();
      }
    },
    [beginMutation, clearPending, endMutation, markPending, replaceTodos],
  );

  // A single conditional write keeps a combined plan/deadline edit atomic.
  // Omit the deadline entirely when the user only changed the planned day.
  const setPlan = useCallback(
    (id: string, plan: TodoPlan, deadline?: Pick<Todo, "due_date" | "due_date_has_time">) =>
      runOrderingMutation(async () => {
        if (blockedIdsRef.current.has(id) || updateQueuesRef.current.has(id)) return;
        const previous = todosRef.current.find((row) => row.id === id);
        if (!previous || previous.status === "complete") return;
        const order = plan
          ? Math.max(-1, ...todosRef.current.map((row) => row.today_sort_order ?? -1)) + 1
          : 0;
        const replace = (row: Todo) =>
          replaceTodos((rows) => rows.map((todo) => (todo.id === id ? row : todo)));
        markPending(id);
        beginMutation();
        replace({
          ...previous,
          ...deadline,
          today_date: plan ? getPlanningDays()[plan] : null,
          today_sort_order: plan ? order : null,
        });
        try {
          const saved = await planTodo({
            data: {
              id,
              plan,
              order,
              expected_date: previous.today_date,
              expected_priority: previous.priority,
              ...(deadline && { deadline }),
            },
          });
          replace(saved);
        } catch {
          replace(previous);
          setMutationError(SAVE_ERROR);
        } finally {
          clearPending(id);
          endMutation();
        }
      }),
    [beginMutation, clearPending, endMutation, markPending, replaceTodos, runOrderingMutation],
  );

  const update = useCallback(
    async ({ plan, ...fields }: TodoUpdateFields): Promise<void> => {
      if (plan !== undefined) {
        return setPlan(
          fields.id,
          plan,
          fields.due_date === undefined
            ? undefined
            : {
                due_date: fields.due_date,
                due_date_has_time: fields.due_date_has_time ?? false,
              },
        );
      }
      if (blockedIdsRef.current.has(fields.id)) return;
      const previous = todosRef.current.find((todo) => todo.id === fields.id);
      if (!updateQueuesRef.current.has(fields.id) && previous) {
        updateCommittedRef.current.set(fields.id, getTodoUpdateState(previous));
      }
      const version = (updateVersionsRef.current.get(fields.id) ?? 0) + 1;
      updateVersionsRef.current.set(fields.id, version);
      updatingIdsRef.current.add(fields.id);
      setPendingIds(new Set([...pendingIdsRef.current, ...updatingIdsRef.current]));
      beginMutation();
      replaceTodos((current) =>
        current.map((todo) => (todo.id === fields.id ? { ...todo, ...fields } : todo)),
      );

      const previousRequest = updateQueuesRef.current.get(fields.id) ?? Promise.resolve();
      const request = previousRequest.then(() => updateTodo({ data: fields }));
      const queueTail = request.then(
        () => undefined,
        () => undefined,
      );
      updateQueuesRef.current.set(fields.id, queueTail);

      try {
        const updated = await request;
        updateCommittedRef.current.set(fields.id, getTodoUpdateState(updated));
        if (updateVersionsRef.current.get(fields.id) === version) {
          replaceTodos((current) =>
            current.map((todo) =>
              todo.id === fields.id
                ? {
                    ...updated,
                    // A separate ordering write can finish before this response arrives.
                    sort_order:
                      todo.sort_order !== previous?.sort_order
                        ? todo.sort_order
                        : updated.sort_order,
                    today_sort_order:
                      todo.today_sort_order !== previous?.today_sort_order
                        ? todo.today_sort_order
                        : updated.today_sort_order,
                  }
                : todo,
            ),
          );
        }
      } catch {
        const committed = updateCommittedRef.current.get(fields.id);
        if (committed && updateVersionsRef.current.get(fields.id) === version) {
          replaceTodos((current) =>
            current.map((todo) => (todo.id === fields.id ? { ...todo, ...committed } : todo)),
          );
        }
        setMutationError(SAVE_ERROR);
      } finally {
        endMutation();
        if (updateQueuesRef.current.get(fields.id) === queueTail) {
          updateQueuesRef.current.delete(fields.id);
          updateVersionsRef.current.delete(fields.id);
          updateCommittedRef.current.delete(fields.id);
          updatingIdsRef.current.delete(fields.id);
          setPendingIds(new Set([...pendingIdsRef.current, ...updatingIdsRef.current]));
        }
      }
    },
    [beginMutation, endMutation, replaceTodos, setPlan],
  );

  const remove = useCallback(
    async (id: string): Promise<void> => {
      if (blockedIdsRef.current.has(id) || updateQueuesRef.current.has(id)) return;
      const previousIndex = todosRef.current.findIndex((todo) => todo.id === id);
      const previous = todosRef.current[previousIndex];
      beginMutation();
      replaceTodos((current) => current.filter((todo) => todo.id !== id));

      try {
        await deleteTodo({ data: { id } });
      } catch {
        if (previous) {
          replaceTodos((current) => {
            if (current.some((todo) => todo.id === id)) return current;
            const restored = [...current];
            restored.splice(Math.min(previousIndex, restored.length), 0, previous);
            return restored;
          });
        }
        setMutationError(SAVE_ERROR);
      } finally {
        endMutation();
      }
    },
    [beginMutation, endMutation, replaceTodos],
  );

  const reorder = useCallback(
    (displaySection: TodoSection, orderedIds: string[]): Promise<void> => {
      const section = displaySection === "tomorrow" ? "today" : displaySection;
      if (orderedIds.some((id) => blockedIdsRef.current.has(id))) return Promise.resolve();

      return runOrderingMutation(async () => {
        if (orderedIds.some((id) => blockedIdsRef.current.has(id))) return;

        const savedTodos = getTodosInSavedOrder(todosRef.current, section);
        const expectedIds = savedTodos.map((todo) => todo.id);
        const expectedIdSet = new Set(expectedIds);
        const visibleSavedIds = orderedIds.filter((id) => expectedIdSet.has(id));
        if (visibleSavedIds.length === 0) return;
        // Include saved members hidden in Archive or automatically displayed in Today.
        const allOrderedIds = [
          ...visibleSavedIds,
          ...savedTodos.filter((todo) => !visibleSavedIds.includes(todo.id)).map((todo) => todo.id),
        ];
        const orderedSortOrders = new Map(
          allOrderedIds.map((id, sortOrder) => [id, sortOrder] as const),
        );
        const previousSortOrders = new Map(
          savedTodos
            .filter((todo) => orderedSortOrders.has(todo.id))
            .map((todo) => [
              todo.id,
              section === "today" ? todo.today_sort_order : todo.sort_order,
            ]),
        );

        markPendingIds(allOrderedIds);
        beginMutation();
        replaceTodos((current) =>
          current.map((todo) => {
            const sortOrder = orderedSortOrders.get(todo.id);
            if (sortOrder === undefined) return todo;
            return section === "today"
              ? { ...todo, today_sort_order: sortOrder }
              : { ...todo, sort_order: sortOrder };
          }),
        );

        try {
          await reorderTodos({
            data: {
              section,
              expected_ids: expectedIds,
              ordered_ids: allOrderedIds,
            },
          });
        } catch {
          replaceTodos((current) =>
            current.map((todo) => {
              if (!previousSortOrders.has(todo.id)) return todo;
              return section === "today"
                ? { ...todo, today_sort_order: previousSortOrders.get(todo.id)! }
                : { ...todo, sort_order: previousSortOrders.get(todo.id)! };
            }),
          );
          setMutationError(REORDER_ERROR);
        } finally {
          clearPendingIds(allOrderedIds);
          endMutation();
        }
      });
    },
    [
      beginMutation,
      clearPendingIds,
      endMutation,
      markPendingIds,
      replaceTodos,
      runOrderingMutation,
    ],
  );

  const move = useCallback(
    (id: string, targetSection: TodoSection, targetIndex: number): Promise<void> => {
      if (blockedIdsRef.current.has(id)) return Promise.resolve();
      // Preserve the displayed time through drag completion and queued writes.
      const displayedAt = nowRef.current;

      return runOrderingMutation(async () => {
        if (blockedIdsRef.current.has(id)) return;

        const previousTodos = todosRef.current;
        const movedTodo = previousTodos.find((todo) => todo.id === id);
        if (!movedTodo || movedTodo.status === "complete") return;
        // An automatic day is still stored in the backlog. Avoid a same-section RPC.
        if (!movedTodo.today_date && targetSection === movedTodo.priority) return;

        const groupedTodos = groupAndSortTodos(previousTodos, displayedAt);
        const sourceSection = movedTodo.today_date ? "today" : movedTodo.priority;
        if (groupedTodos[targetSection].some((row) => row.id === id)) return;
        const savedTarget = targetSection === "tomorrow" ? "today" : targetSection;

        const sourceTodos = getTodosInSavedOrder(previousTodos, sourceSection).filter(
          (todo) => todo.id !== id,
        );
        const targetTodos = getTodosInSavedOrder(previousTodos, savedTarget).filter(
          (row) => row.id !== id,
        );
        const targetIds = new Set(targetTodos.map((todo) => todo.id));
        const displayedTarget = groupedTodos[targetSection];
        const normalizedTargetIndex = Math.max(0, Math.min(targetIndex, displayedTarget.length));
        const anchor = displayedTarget
          .slice(normalizedTargetIndex)
          .find((todo) => targetIds.has(todo.id));
        const previousEqual = displayedTarget
          .slice(0, normalizedTargetIndex)
          .reverse()
          .find(
            (todo) =>
              targetIds.has(todo.id) && dueDateSortValue(todo) === dueDateSortValue(movedTodo),
          );
        const nextEqual = displayedTarget
          .slice(normalizedTargetIndex)
          .find(
            (todo) =>
              targetIds.has(todo.id) && dueDateSortValue(todo) === dueDateSortValue(movedTodo),
          );
        const savedTargetIndex = previousEqual
          ? targetTodos.findIndex((todo) => todo.id === previousEqual.id) + 1
          : nextEqual
            ? targetTodos.findIndex((todo) => todo.id === nextEqual.id)
            : anchor
              ? targetTodos.findIndex((todo) => todo.id === anchor.id)
              : targetTodos.length;
        targetTodos.splice(savedTargetIndex, 0, movedTodo);

        if (targetSection === "tomorrow" || (targetSection === "today" && movedTodo.today_date)) {
          const order =
            Math.max(
              -1,
              ...targetTodos.filter((t) => t.id !== id).map((t) => t.today_sort_order ?? -1),
            ) + 1;
          const patch = {
            today_date: getPlanningDays(displayedAt)[targetSection],
            today_sort_order: order,
          };
          // Planning appends on the server. Keep the requested position visible
          // until its separate reorder has taken over or the plan fails.
          const plan = { id, section: targetSection, index: normalizedTargetIndex };
          const finishPlan = () => setPendingPlan((current) => (current === plan ? null : current));
          if (savedTargetIndex < targetTodos.length - 1) setPendingPlan(plan);
          markBlockedPendingIds([id]);
          beginMutation();
          replaceTodos((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
          let committed = false;
          try {
            const saved = await planTodo({
              data: {
                id,
                plan: targetSection,
                expected_date: movedTodo.today_date,
                expected_priority: movedTodo.priority,
                order,
              },
            });
            committed = true;
            replaceTodos((rows) => rows.map((row) => (row.id === id ? saved : row)));
          } catch {
            replaceTodos((rows) => rows.map((row) => (row.id === id ? movedTodo : row)));
            setMutationError(REORDER_ERROR);
          } finally {
            clearBlockedPendingIds([id]);
            endMutation();
          }
          // Schedule the reorder after this queued move. A reorder conflict
          // must not roll back a date that has already been saved.
          if (committed && savedTargetIndex < targetTodos.length - 1) {
            void reorder(
              targetSection,
              targetTodos.map((todo) => todo.id),
            ).finally(finishPlan);
          } else {
            finishPlan();
          }
          return;
        }
        const normalizeTodo = (
          todo: Todo,
          section: Exclude<TodoSection, "tomorrow">,
          order: number,
        ): Todo =>
          section === "today"
            ? {
                ...todo,
                today_date: todo.today_date ?? getTorontoDateKey(),
                today_sort_order: order,
              }
            : {
                ...todo,
                priority: section,
                sort_order: order,
                today_date: null,
                today_sort_order: null,
              };
        const normalizedSourceTodos = sourceTodos.map((todo, order) =>
          normalizeTodo(todo, sourceSection, order),
        );
        const normalizedTargetTodos = targetTodos.map((todo, order) =>
          normalizeTodo(todo, savedTarget, order),
        );
        const normalizedTodos = [...normalizedSourceTodos, ...normalizedTargetTodos];
        const normalizedById = new Map(normalizedTodos.map((todo) => [todo.id, todo] as const));
        const affectedIds = normalizedTodos.map((todo) => todo.id);
        if (affectedIds.some((affectedId) => blockedIdsRef.current.has(affectedId))) return;
        const previousPositions = new Map(
          affectedIds.map((affectedId) => {
            const todo = previousTodos.find((candidate) => candidate.id === affectedId)!;
            return [
              affectedId,
              {
                priority: todo.priority,
                sort_order: todo.sort_order,
                today_date: todo.today_date,
                today_sort_order: todo.today_sort_order,
              },
            ] as const;
          }),
        );

        markBlockedPendingIds(affectedIds);
        beginMutation();
        replaceTodos((current) => current.map((todo) => normalizedById.get(todo.id) ?? todo));

        try {
          await moveTodo({
            data: {
              id,
              target_section: targetSection,
              source_ids: normalizedSourceTodos.map((todo) => todo.id),
              target_ids: normalizedTargetTodos.map((todo) => todo.id),
            },
          });
        } catch {
          replaceTodos((current) =>
            current.map((todo) => {
              const previousPosition = previousPositions.get(todo.id);
              return previousPosition ? { ...todo, ...previousPosition } : todo;
            }),
          );
          setMutationError(REORDER_ERROR);
        } finally {
          clearBlockedPendingIds(affectedIds);
          endMutation();
        }
      });
    },
    [
      beginMutation,
      clearBlockedPendingIds,
      endMutation,
      markBlockedPendingIds,
      replaceTodos,
      reorder,
      runOrderingMutation,
    ],
  );

  const retry = useCallback(async (): Promise<void> => loadTodos(), [loadTodos]);
  const grouped = useMemo(() => {
    const groups = groupAndSortTodos(todos, now);
    if (pendingPlan) {
      const rows = groups[pendingPlan.section];
      const from = rows.findIndex((todo) => todo.id === pendingPlan.id);
      if (from >= 0) rows.splice(pendingPlan.index, 0, ...rows.splice(from, 1));
    }
    return groups;
  }, [todos, now, pendingPlan]);

  return {
    todos,
    grouped,
    rowKeys,
    creatingIds,
    pendingIds,
    status,
    loadError,
    mutationError,
    retry,
    create,
    update,
    remove,
    reorder,
    move,
    setDragging,
  };
}
