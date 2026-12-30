import { useEffect, useState } from "react";
import { z } from "zod";
import { useLastGood } from "#/hooks/useLastGood";
import { Link } from "@tanstack/react-router";
import { ArrowUpRight, Server } from "lucide-react";

import { RangeMenu, MachineCharts, unit, type Metric } from "#/pc/HistoryChart";
import { useMachineRange, useReadings } from "#/pc/useMachineRange";
import { usePodMap } from "#/homelab/PodMap";

import {
  getMachineOverview,
  getMachineHistory,
  type MachineSnapshot,
} from "#/homelab/homelab.functions";
import { useHomelabSnapshot } from "#/homelab/useHomelabSnapshot";
import type { ToolEntry } from "#/tools/registry";
import { formatSnapshotAge, getHealthStatusLabel } from "./-StatusBadge";

function isMachineSnapshot(value: unknown): value is MachineSnapshot {
  if (!value || typeof value !== "object") return false;

  const snapshot = value as Partial<MachineSnapshot>;
  return (
    typeof snapshot.observedAt === "string" &&
    typeof snapshot.stale === "boolean" &&
    (snapshot.status === "healthy" ||
      snapshot.status === "warning" ||
      snapshot.status === "critical" ||
      snapshot.status === "unknown") &&
    Array.isArray(snapshot.issues) &&
    Array.isArray(snapshot.sources) &&
    (snapshot.data === null ||
      (typeof snapshot.data === "object" &&
        typeof snapshot.data.cluster?.readyNodes === "number" &&
        typeof snapshot.data.cluster?.totalNodes === "number" &&
        typeof snapshot.data.workloads?.healthy === "number" &&
        typeof snapshot.data.workloads?.total === "number" &&
        Array.isArray(snapshot.data.activeIssues)))
  );
}

// Cache only the five counters visible on Overview. Never retain infrastructure
// names, issue descriptions, source details, health verdicts or logs here.
const count = z.number().int().nonnegative();
const countsSchema = z.object({
  observedAt: z.string().datetime({ offset: true }),
  ready: count,
  nodes: count,
  healthy: count,
  workloads: count,
  issues: count,
});
type Counts = z.infer<typeof countsSchema>;
function counters(snapshot: MachineSnapshot | null): Counts | null {
  if (!snapshot?.data) return null;
  const { cluster, workloads, activeIssues } = snapshot.data;
  return {
    observedAt: snapshot.observedAt,
    ready: cluster.readyNodes,
    nodes: cluster.totalNodes,
    healthy: workloads.healthy,
    workloads: workloads.total,
    issues: activeIssues.length,
  };
}

function LiveHomelabCard({ initialSnapshot }: { initialSnapshot: MachineSnapshot | null }) {
  const [saved, setSaved] = useState<Counts | null>(null);
  const cache = useLastGood("Homelab", "homelab-counts", countsSchema, setSaved);
  const { snapshot, refreshing, error } = useHomelabSnapshot(
    (signal) => cache.read(getMachineOverview({ signal })),
    initialSnapshot,
    { view: "machines" },
  );
  useEffect(() => {
    const values = counters(snapshot);
    if (values) cache.save(values, Date.parse(values.observedAt));
    if (error || (snapshot && !values)) cache.fail();
  }, [snapshot, cache, error]);
  const control = useMachineRange("dumachine");
  const history = useReadings(control.range, control.range === "5m" ? 30000 : 120000, (signal) =>
    getMachineHistory({ data: control.range, signal }),
  );
  const series = history.data;
  const inventory = usePodMap(snapshot?.data?.pods);
  const data = counters(snapshot) ?? saved;
  const stale = !!(error || snapshot?.stale || !snapshot?.data);
  const displayStatus = error || !snapshot?.data ? "unknown" : snapshot.status;
  const label = getHealthStatusLabel(displayStatus);
  const freshness = error
    ? "Refresh delayed"
    : !snapshot?.data
      ? "Refreshing"
      : snapshot.stale
        ? "Stale snapshot"
        : "Live";
  const metrics: Metric[] = (["cpu", "memory", "disk"] as const).map((resource, i) => {
    const source = series?.[resource] ?? [];
    const current =
      snapshot?.data?.current?.find((m) => m.resource === resource)?.usagePercent ??
      source.at(-1)?.value;
    const capacity = [series?.cores, series?.ramGiB, series?.diskGiB][i];
    const amount = capacity != null && current != null ? (capacity * current) / 100 : null;
    return {
      label: ["CPU", "RAM", "Disk"][i],
      points: source.map((p) => ({ time: Date.parse(p.timestamp), value: p.value })),
      bar: i === 2 ? current : undefined,
      value:
        amount == null
          ? unit(current, "%")
          : i === 0
            ? amount.toFixed(2) + " core"
            : unit(amount, " GiB"),
      detail: amount == null ? "" : unit(current, "%"),
    };
  });
  return (
    <div className="machine-lab">
      <div className="machine-heading">
        <Link
          to="/homelab"
          aria-label="Open Homelab overview"
          className="flex items-center gap-1.5 hover:text-primary"
        >
          <Server aria-hidden className="size-4 text-primary" />
          <h2 className="text-sm font-semibold">dumachine</h2>
        </Link>
        <span
          role="status"
          aria-label={"Status: " + label}
          className={
            "text-[11px] " +
            (displayStatus === "critical"
              ? "text-health-critical"
              : displayStatus === "warning"
                ? "text-health-warning"
                : "text-muted-foreground")
          }
        >
          <i className={"pod-dot " + (displayStatus === "healthy" ? "running" : displayStatus)} />
          {label}
        </span>
        <RangeMenu control={control} />
        {inventory.trigger}
      </div>
      {!data && inventory.map}
      {data ? (
        <>
          <MachineCharts
            metrics={metrics}
            control={control}
            window={series}
            failed={history.failed}
            refresh={history.refresh}
          >
            <span>CPU · {unit(series?.cores, " cores")}</span>
            <span>RAM · {unit(series?.ramGiB, " GiB")}</span>
            <span>Disk · {unit(series?.diskGiB, " GiB")}</span>
          </MachineCharts>
          {inventory.map}
          <Link to="/homelab" title={formatSnapshotAge(data.observedAt)} className="machine-health">
            <span>
              <b>
                {data.ready} / {data.nodes}
              </b>{" "}
              <span>nodes ready</span>
            </span>
            <span>
              <b>
                {data.healthy} / {data.workloads}
              </b>{" "}
              <span>workloads</span>
            </span>
            <span className={data.issues ? "text-health-warning" : ""}>
              <b>{data.issues}</b> <span>{data.issues === 1 ? "active issue" : "issues"}</span>
            </span>
            <ArrowUpRight aria-hidden className="size-3.5" />
          </Link>
          <div
            className={
              stale ? "mt-1 flex justify-between text-[11px] text-muted-foreground" : "sr-only"
            }
          >
            <span>{freshness}</span>
            <time dateTime={data.observedAt}>{formatSnapshotAge(data.observedAt)}</time>
          </div>
        </>
      ) : refreshing && !error ? (
        <div
          role="status"
          aria-label="Loading Homelab overview"
          className="py-4 text-xs text-muted-foreground"
        >
          Loading Homelab overview…
        </div>
      ) : (
        <div className="text-xs text-muted-foreground">Homelab snapshot unavailable</div>
      )}
    </div>
  );
}

export function HomelabBentoCard({ data }: { tool: ToolEntry; data: unknown }) {
  return <LiveHomelabCard initialSnapshot={isMachineSnapshot(data) ? data : null} />;
}
