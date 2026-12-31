import { Link } from "@tanstack/react-router";
import { CheckSquare } from "lucide-react";
import type { Todo } from "#/lib/database.types";
import type { ToolEntry } from "#/tools/registry";
import { TodoBoard } from "./-TodoBoard";
import { useTodoController } from "./-useTodoController";

export function TodoBentoCard({ tool: _tool, data }: { tool: ToolEntry; data: unknown }) {
  const initialTodos = Array.isArray(data) ? (data as Todo[]) : undefined;
  const controller = useTodoController(initialTodos);

  return (
    <section aria-label="Todos" className="overview-todos rounded-lg border border-border bg-card">
      <Link
        to="/todos"
        className="flex items-center gap-2 px-4 pt-4 pb-1 text-sm font-semibold hover:text-primary"
      >
        <CheckSquare aria-hidden className="size-4 text-primary" /> Todos{" "}
        <span className="ml-auto text-xs font-normal text-muted-foreground">
          {controller.todos.filter((t) => t.status !== "complete").length} open
        </span>
      </Link>
      <div className="p-2">
        <TodoBoard controller={controller} variant="overview" />
      </div>
    </section>
  );
}
