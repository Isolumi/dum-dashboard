import { useCallback, useEffect, useRef, useState } from "react";

import { z } from "zod";
import { useLastGood } from "#/hooks/useLastGood";
import { useListRefresh } from "#/hooks/useListRefresh";
import type { Job } from "#/lib/database.types";
import { deleteAllJobs, deleteJob, getJobs } from "#/routes/jobs/jobs.functions";

const savedJobs = z.array(
  z.object({
    id: z.string(),
    company: z.string(),
    title: z.string(),
    saved_at: z.string(),
    url: z.string(),
  }),
);
const POLL_INTERVAL_MS = 10_000;
const LOAD_ERROR = "Could not refresh saved jobs. Check your connection and try again.";
const DELETE_ERROR = "Could not delete saved job. Check your connection and try again.";

function sortJobs(jobs: Job[]): Job[] {
  return [...jobs].sort(
    (left, right) => right.saved_at.localeCompare(left.saved_at) || right.id.localeCompare(left.id),
  );
}

export interface JobsController {
  jobs: Job[];
  status: "loading" | "ready" | "error";
  loadError: string | null;
  mutationError: string | null;
  pendingIds: ReadonlySet<string>;
  clearing: boolean;
  verified: boolean;
  clear(): Promise<boolean>;
  refresh(): Promise<void>;
  remove(id: string): Promise<boolean>;
}

export function useJobsController(): JobsController {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [status, setStatus] = useState<JobsController["status"]>("loading");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(() => new Set());
  const [clearing, setClearing] = useState(false);
  const clearingRef = useRef(false);
  const jobsRef = useRef<Job[]>([]);
  const hasLoadedRef = useRef(false);
  const pendingIdsRef = useRef(new Set<string>());
  const refreshPendingRef = useRef<Promise<void> | null>(null);
  const requestSequenceRef = useRef(0);

  const replaceJobs = useCallback((next: Job[]) => {
    jobsRef.current = next;
    setJobs(next);
  }, []);

  const [verified, setVerified] = useState(false);
  const cache = useLastGood("Jobs", "jobs", savedJobs, (rows) => {
    replaceJobs(rows);
    hasLoadedRef.current = true;
    setStatus("ready");
  });

  const refresh = useCallback((): Promise<void> => {
    if (clearingRef.current) return Promise.resolve();
    if (refreshPendingRef.current) return refreshPendingRef.current;

    const requestSequence = ++requestSequenceRef.current;
    let request: Promise<void>;
    request = (async () => {
      try {
        const fresh = await cache.read(getJobs());
        if (requestSequence !== requestSequenceRef.current) return;

        const visibleJobs = sortJobs(fresh).filter((job) => !pendingIdsRef.current.has(job.id));
        hasLoadedRef.current = true;
        replaceJobs(visibleJobs);
        if (!pendingIdsRef.current.size) cache.save(visibleJobs);
        setVerified(true);
        setLoadError(null);
        setStatus("ready");
      } catch {
        if (requestSequence !== requestSequenceRef.current) return;
        cache.fail();
        setLoadError(LOAD_ERROR);
        setStatus(hasLoadedRef.current ? "ready" : "error");
      }
    })().finally(() => {
      if (refreshPendingRef.current === request) refreshPendingRef.current = null;
    });
    refreshPendingRef.current = request;
    return request;
  }, [cache, replaceJobs]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useListRefresh(
    "jobs",
    refresh,
    POLL_INTERVAL_MS,
    () => clearingRef.current || pendingIdsRef.current.size > 0 || !!refreshPendingRef.current,
  );

  const clear = useCallback(async (): Promise<boolean> => {
    if (clearingRef.current || pendingIdsRef.current.size > 0) return false;
    const previous = jobsRef.current;
    if (previous.length === 0) return true;
    clearingRef.current = true;
    setClearing(true);
    requestSequenceRef.current += 1;
    setMutationError(null);
    replaceJobs([]);
    try {
      await deleteAllJobs();
      cache.edit([]);
      return true;
    } catch {
      replaceJobs(previous);
      setMutationError(DELETE_ERROR);
      return false;
    } finally {
      requestSequenceRef.current += 1;
      clearingRef.current = false;
      setClearing(false);
    }
  }, [cache, replaceJobs]);

  const remove = useCallback(
    async (id: string): Promise<boolean> => {
      if (clearingRef.current || pendingIdsRef.current.has(id)) return false;
      const previous = jobsRef.current;
      const removedJob = previous.find((job) => job.id === id);
      if (!removedJob) return false;

      requestSequenceRef.current += 1;
      pendingIdsRef.current.add(id);
      setPendingIds(new Set(pendingIdsRef.current));
      setMutationError(null);
      const optimistic = previous.filter((job) => job.id !== id);
      replaceJobs(optimistic);

      try {
        await deleteJob({ data: { id } });
        // Reads started before the delete finished can contain the removed row.
        requestSequenceRef.current += 1;
        return true;
      } catch {
        if (jobsRef.current === optimistic) {
          replaceJobs(previous);
        } else if (!jobsRef.current.some((job) => job.id === id)) {
          replaceJobs(sortJobs([...jobsRef.current, removedJob]));
        }
        setMutationError(DELETE_ERROR);
        return false;
      } finally {
        pendingIdsRef.current.delete(id);
        if (!pendingIdsRef.current.size) cache.edit(jobsRef.current);
        setPendingIds(new Set(pendingIdsRef.current));
      }
    },
    [cache, replaceJobs],
  );

  return {
    clear,
    clearing,
    verified,
    jobs,
    loadError,
    mutationError,
    pendingIds,
    refresh,
    remove,
    status,
  };
}
