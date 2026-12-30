import { useMemo, useState } from "react";
import { Box, ChevronRight, Search } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog";
import { getPodUsage, type MachinePod } from "./homelab.functions";
import { useReadings } from "#/pc/useMachineRange";
import { unit } from "#/pc/HistoryChart";

const keyOf = (p: { namespace: string; name: string }) => p.namespace + "/" + p.name;
export function podState(pod: MachinePod) {
  if (pod.phase === "Succeeded") return "Completed";
  if (pod.phase === "Failed") return "Failed";
  if (pod.status === "critical") return "Critical";
  if (pod.phase === "Pending") return "Pending";
  if (pod.ready) return "Running";
  return pod.status === "unknown" ? "Unknown" : "Not ready";
}
const tone = (pod: MachinePod) =>
  podState(pod) === "Running"
    ? "running"
    : podState(pod) === "Completed"
      ? "completed"
      : pod.status === "critical"
        ? "critical"
        : "warning";
export function activePods(pods: MachinePod[]) {
  return pods
    .filter((p) => p.phase !== "Succeeded")
    .sort((a, b) => Number(a.ready) - Number(b.ready) || keyOf(a).localeCompare(keyOf(b)));
}
type SortKey = "name" | "cpu" | "memory" | "restartCount" | "state";
const columns = [
  ["name", "Pod"],
  ["state", "Status"],
  ["cpu", "CPU"],
  ["memory", "Memory"],
  ["restartCount", "Restarts"],
] as const;

function Inventory({ pods, focus }: { pods: MachinePod[]; focus?: string }) {
  const { data, failed } = useReadings("usage", 30000, (signal) => getPodUsage({ signal }));
  const [query, search] = useState("");
  const [namespace, filterNamespace] = useState("");
  const [status, filterStatus] = useState("");
  const [expanded, expand] = useState(focus);
  const [sort, order] = useState<{ key: SortKey; direction: number }>({
    key: "memory",
    direction: -1,
  });
  const rows = useMemo(() => {
    const usage = new Map(data?.map((item) => [keyOf(item), item]));
    return pods.map((p) => {
      const state = podState(p);
      const metric = state === "Completed" ? undefined : usage.get(keyOf(p));
      return { ...p, state, cpu: metric?.cpu ?? null, memory: metric?.memory ?? null };
    });
  }, [data, pods]);
  const shown = rows
    .filter(
      (p) =>
        (!status || p.state === status) &&
        (!namespace || p.namespace === namespace) &&
        keyOf(p).includes(query.trim().toLowerCase()),
    )
    .sort((a, b) => {
      if (keyOf(a) === focus || keyOf(b) === focus)
        return Number(keyOf(b) === focus) - Number(keyOf(a) === focus);
      const x = a[sort.key],
        y = b[sort.key];
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      return (
        (typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y))) * sort.direction || keyOf(a).localeCompare(keyOf(b))
      );
    });
  const namespaces = [...new Set(pods.map((p) => p.namespace))].sort();
  return (
    <>
      <DialogTitle className="px-5 pt-4">
        Pods <span className="ml-1 text-xs text-muted-foreground">dumachine</span>
      </DialogTitle>
      <div className="px-5 pt-1 pb-3 text-xs text-muted-foreground">
        {rows.filter((r) => r.state === "Running").length} running ·{" "}
        {rows.filter((r) => r.state === "Completed").length} completed · {namespaces.length}{" "}
        namespaces
      </div>
      <div className="pod-filters">
        <label>
          <Search className="size-4" />
          <input
            type="search"
            aria-label="Find a pod"
            placeholder="Find a pod…"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label="Namespace"
          value={namespace}
          onChange={(e) => filterNamespace(e.target.value)}
        >
          <option value="">All namespaces</option>
          {namespaces.map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
        <select aria-label="Status" value={status} onChange={(e) => filterStatus(e.target.value)}>
          <option value="">All statuses</option>
          {[...new Set(rows.map((p) => p.state))].sort().map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <div className="pod-row border-b py-2 text-xs text-muted-foreground">
        {columns.map(([key, title]) => (
          <button
            type="button"
            key={key}
            className={sort.key === key ? "text-primary" : ""}
            onClick={() =>
              order({
                key,
                direction:
                  key === sort.key ? -sort.direction : key === "name" || key === "state" ? 1 : -1,
              })
            }
          >
            {title}
            {key === sort.key ? (sort.direction === 1 ? " ↑" : " ↓") : ""}
          </button>
        ))}
      </div>
      <div className="min-h-0 overflow-auto overscroll-contain">
        {shown.map((p) => {
          const key = keyOf(p),
            open = expanded === key;
          return (
            <div key={key} className="border-b border-border/70">
              <button
                className="pod-row py-2.5 hover:bg-muted/50 aria-expanded:bg-muted/50"
                type="button"
                aria-expanded={open}
                onClick={() => expand(open ? undefined : key)}
              >
                <span className="min-w-0">
                  <span className="block truncate text-[13px]" title={p.name}>
                    {p.name.replace(/-[a-z0-9]{8,10}-[a-z0-9]{5}$/, "")}
                  </span>
                  <span className="block truncate text-[11px] text-muted-foreground">
                    {p.namespace}
                    <span className="sm:hidden"> · {p.state}</span>
                  </span>
                </span>
                <span>
                  <i className={"pod-dot " + tone(p)} />
                  {p.state}
                </span>
                <span>{unit(p.cpu, "m")}</span>
                <span>
                  {p.memory != null && p.memory >= 1024
                    ? unit(p.memory / 1024, " GiB")
                    : unit(p.memory, " MiB")}
                </span>
                <span>{p.restartCount}</span>
              </button>
              {open && (
                <div className="bg-muted/30 px-5 py-3 text-xs break-all">
                  <p>{key}</p>
                  <p className="mt-1 text-muted-foreground">
                    {p.state} · {p.restartCount} restarts
                  </p>
                </div>
              )}
            </div>
          );
        })}
        {!shown.length && (
          <p className="p-7 text-center text-sm text-muted-foreground">No matching pods</p>
        )}
      </div>
      <div className="flex justify-between gap-2 px-5 py-3 text-[11px] text-muted-foreground">
        <span>
          {shown.length} of {pods.length} pods
        </span>
        <span>{failed ? "Usage delayed" : "CPU in millicores · 5 min avg."}</span>
      </div>
    </>
  );
}

export function usePodMap(pods: MachinePod[] | null | undefined) {
  const [open, show] = useState(false);
  const [focus, focusOn] = useState<string>();
  const active = useMemo(() => activePods(pods ?? []), [pods]);
  const ready = active.filter((p) => podState(p) === "Running").length;
  const launch = (pod?: MachinePod) => {
    focusOn(pod ? keyOf(pod) : undefined);
    show(true);
  };
  if (!pods) return { trigger: null, map: null };
  const trigger = (
    <button
      className="machine-action inline-flex items-center gap-1"
      type="button"
      onClick={() => launch()}
      aria-label={"View all pods, " + active.length + " active"}
    >
      <Box className="size-3.5" />
      {active.length} pods
      <ChevronRight className="size-3" />
    </button>
  );
  const map = (
    <>
      <div className="mt-2 flex items-center gap-4 text-[11px] text-muted-foreground">
        <span>
          <i className="pod-dot running" />
          {ready} running
        </span>
        {ready < active.length && (
          <span className="text-health-warning">{active.length - ready} need attention</span>
        )}
      </div>
      <div
        className="pod-map"
        style={{
          gridTemplateColumns:
            "repeat(" +
            Math.max(1, Math.ceil(active.length / Math.max(1, Math.ceil(active.length / 24)))) +
            ", minmax(0,1fr))",
        }}
        aria-label="Active pods"
      >
        {active.map((p) => (
          <button
            type="button"
            key={keyOf(p)}
            className={tone(p)}
            title={keyOf(p) + " · " + podState(p)}
            aria-label={keyOf(p) + " · " + podState(p)}
            onClick={() => launch(p)}
          />
        ))}
      </div>
      <Dialog open={open} onOpenChange={show}>
        <DialogContent className="flex max-h-[min(85dvh,42rem)] max-w-2xl flex-col overflow-hidden tabular-nums">
          {open && <Inventory pods={pods} focus={focus} />}
        </DialogContent>
      </Dialog>
    </>
  );
  return { trigger, map };
}
