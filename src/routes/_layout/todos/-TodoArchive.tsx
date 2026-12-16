import { FilterField } from "#/components/FilterField";
import { RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";
import { Alert, AlertDescription } from "#/components/ui/alert";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import type { TodoController } from "./-useTodoController";

export function TodoArchive({
  controller,
  onReturnFocus,
}: {
  controller: TodoController;
  onReturnFocus?: () => void;
}) {
  const [announcement, setAnnouncement] = useState("");
  const [query, setQuery] = useState("");
  const completed = controller.todos.filter((todo) => todo.status === "complete");
  const results = completed.filter((todo) =>
    todo.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  if (controller.status === "loading") return <Skeleton className="h-11 w-full" />;

  return (
    <section aria-label="Archived todos" className="flex flex-col gap-2">
      <span role="status" className="sr-only">
        {announcement}
      </span>
      {controller.status === "error" && controller.loadError && (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-3">
            {controller.loadError}
            <Button variant="outline" size="sm" onClick={() => void controller.retry()}>
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      )}
      {completed.length === 0 && controller.status === "ready" && (
        <p className="px-4 py-3 text-sm text-muted-foreground">No completed items</p>
      )}
      {completed.length > 0 && (
        <FilterField label="Search completed todos" value={query} onChange={setQuery} />
      )}
      {completed.length > 0 && !results.length && (
        <p className="py-4 text-center text-sm text-muted-foreground">No matching todos</p>
      )}
      <div role="list">
        {results.map((todo) => (
          <div key={todo.id} role="listitem" className="flex min-h-11 items-center gap-2 px-4 py-1">
            <span className="min-w-0 flex-1 break-words text-sm text-muted-foreground">
              {todo.name}
            </span>
            <Button
              variant="ghost"
              size="icon-sm"
              className="[@media(pointer:coarse)]:size-11"
              aria-label={`Restore "${todo.name}"`}
              title="Restore"
              data-todo-restore="true"
              disabled={controller.pendingIds.has(todo.id)}
              onClick={(event) => {
                if (document.activeElement === event.currentTarget) {
                  const section = event.currentTarget.closest(
                    'section[aria-label="Archived todos"]',
                  );
                  const controls = Array.from(
                    section?.querySelectorAll<HTMLButtonElement>(
                      '[data-todo-restore="true"]:not(:disabled)',
                    ) ?? [],
                  );
                  const index = controls.indexOf(event.currentTarget);
                  const next = controls[index + 1] ?? controls[index - 1];
                  if (next) next.focus({ preventScroll: true });
                  else onReturnFocus?.();
                }
                setAnnouncement(`Restoring ${todo.name}`);
                void controller.update({ id: todo.id, status: "not_started" });
              }}
            >
              <RotateCcw />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="[@media(pointer:coarse)]:size-11"
              aria-label={`Delete "${todo.name}"`}
              title="Delete"
              disabled={controller.pendingIds.has(todo.id)}
              onClick={() => void controller.remove(todo.id)}
            >
              <Trash2 />
            </Button>
          </div>
        ))}
      </div>
      {controller.mutationError && (
        <Alert variant="destructive">
          <AlertDescription>{controller.mutationError}</AlertDescription>
        </Alert>
      )}
    </section>
  );
}
