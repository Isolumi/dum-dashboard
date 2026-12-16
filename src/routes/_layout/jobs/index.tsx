import { useState } from "react";
import { FilterField } from "#/components/FilterField";
import { createFileRoute } from "@tanstack/react-router";

import { Alert, AlertDescription, AlertTitle } from "#/components/ui/alert";
import { Button } from "#/components/ui/button";
import { Skeleton } from "#/components/ui/skeleton";
import { JobRow } from "./-JobRow";
import { OpenAllJobsButton } from "./-OpenAllJobsButton";
import { DeleteAllJobsButton } from "./-DeleteAllJobsButton";
import { useJobsController } from "./-useJobsController";

export const Route = createFileRoute("/_layout/jobs/")({
  component: JobsPage,
});

function JobsLoading() {
  return (
    <div className="space-y-3" aria-label="Loading saved jobs" aria-live="polite">
      {Array.from({ length: 3 }).map((_, index) => (
        <Skeleton key={index} className="h-28 w-full rounded-xl motion-reduce:animate-none" />
      ))}
      <p className="sr-only">Loading saved jobs…</p>
    </div>
  );
}

export function JobsPage() {
  const controller = useJobsController();
  const [query, setQuery] = useState("");
  const [order, setOrder] = useState("recent");
  const terms = query.trim().toLowerCase().split(/\s+/);
  const visible = controller.jobs.filter((job) =>
    terms.every((term) => (job.company + " " + job.title).toLowerCase().includes(term)),
  );
  if (order === "company")
    visible.sort((a, b) => a.company.localeCompare(b.company) || a.title.localeCompare(b.title));
  if (order === "oldest") visible.reverse();
  const filtered = Boolean(query.trim());

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 p-4 sm:p-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">Jobs</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {controller.status === "ready"
              ? filtered
                ? visible.length + " of " + controller.jobs.length + " jobs"
                : controller.jobs.length + " saved"
              : "Saved job links."}
          </p>
        </div>
        <div className="flex items-center gap-0.5">
          <OpenAllJobsButton
            jobs={visible}
            disabled={
              !controller.verified ||
              controller.status !== "ready" ||
              controller.loadError !== null ||
              controller.clearing
            }
          />
          <DeleteAllJobsButton
            count={controller.jobs.length}
            onDelete={controller.clear}
            disabled={
              !controller.verified ||
              controller.status !== "ready" ||
              controller.loadError !== null ||
              controller.clearing ||
              filtered ||
              controller.pendingIds.size > 0
            }
          />
        </div>
      </div>

      {controller.mutationError ? (
        <Alert variant="destructive" aria-live="assertive">
          <AlertTitle>Delete failed</AlertTitle>
          <AlertDescription>{controller.mutationError}</AlertDescription>
        </Alert>
      ) : null}

      {controller.status === "loading" ? <JobsLoading /> : null}

      {controller.status === "error" ? (
        <Alert variant="destructive">
          <AlertTitle>Could not load saved jobs</AlertTitle>
          <AlertDescription>
            <p>{controller.loadError}</p>
            <Button
              type="button"
              variant="outline"
              className="mt-3 min-h-11"
              onClick={() => void controller.refresh()}
            >
              Try again
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {controller.status === "ready" && controller.jobs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-12 text-center">
          <p className="font-medium">No saved jobs</p>
          <p className="mt-1 text-sm text-muted-foreground">New saved jobs will appear here.</p>
        </div>
      ) : null}

      {controller.status === "ready" && controller.jobs.length > 0 ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <FilterField label="Search title or company" value={query} onChange={setQuery} />
            <select
              aria-label="Sort saved jobs"
              value={order}
              onChange={(e) => setOrder(e.target.value)}
              className="h-10 rounded-lg border border-input bg-card px-2 text-sm"
            >
              <option value="recent">Newest</option>
              <option value="oldest">Oldest</option>
              <option value="company">Company</option>
            </select>
          </div>
          {filtered && (
            <p role="status" className="-mt-3 text-xs text-muted-foreground">
              {visible.length
                ? "Open all uses matching jobs only. Clear search to enable Delete all."
                : "No matching jobs. Try another title or company."}
            </p>
          )}
          <ul className="space-y-3" aria-label="Saved jobs">
            {visible.map((job) => (
              <JobRow key={job.id} job={job} onDelete={controller.remove} />
            ))}
          </ul>
        </>
      ) : null}
    </main>
  );
}
