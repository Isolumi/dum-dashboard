import "./explorers.css";
import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Boxes,
  Box,
  ChevronRight,
  Search,
  ChevronDown,
  Layers,
  PanelsTopLeft,
  ChartSpline,
  List,
  Clock3,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog";
import { getPodUsage, type MachinePod } from "./homelab.functions";
import { useReadings } from "#/pc/useMachineRange";
import { unit } from "#/pc/HistoryChart";

import {
  Groups,
  Activity,
  ResourceMap,
  PodDetailView,
  sum,
  labels,
  keyOf,
  Cell,
  type Row,
  type Metric,
} from "./PodViews";
import { stamp } from "./Trace";
import { FleetExplorer } from "./FleetExplorer";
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
  const { data, failed } = useReadings("usage", 60000, (signal) => getPodUsage({ signal }));
  const [query, search] = useState(""),
    [namespace, filterNamespace] = useState(""),
    [status, filterStatus] = useState("Active");
  const [mode, setMode] = useState("Groups"),
    [metric, select] = useState<Metric>("memory");
  const [detail, setDetail] = useState(focus),
    [subset, setSubset] = useState<string[]>();
  const [sort, order] = useState<{ key: SortKey; direction: number }>({
    key: "memory",
    direction: -1,
  });
  const source = useRef<string | null>(null),
    scroll = useRef<HTMLDivElement>(null),
    last = useRef(0);
  const rows = useMemo(() => {
    const usage = new Map(data?.map((p) => [keyOf(p), p]));
    return pods.map(
      (p): Row => ({
        ...p,
        ...(p.phase === "Succeeded" ? {} : usage.get(keyOf(p))),
        state: podState(p),
        tone: tone(p),
      }),
    );
  }, [pods, data]);
  const completed = rows.filter((p) => p.state === "Completed").length;
  const issues = rows.some((p) => p.state !== "Running" && p.state !== "Completed");
  const namespaces = [...new Set(rows.map((p) => p.namespace))].sort();
  const focused = rows.find((p) => keyOf(p) === detail);
  const shown = rows
    .filter(
      (p) =>
        (status === "Active" ? p.state !== "Completed" : !status || status === p.state) &&
        (!namespace || p.namespace === namespace) &&
        keyOf(p).includes(query.toLowerCase().trim()) &&
        (!subset || subset.includes(keyOf(p))),
    )
    .sort((a, b) => {
      const { key, direction } = mode === "List" ? sort : { key: metric, direction: -1 };
      const x = a[key],
        y = b[key];
      if (x == null || y == null) return Number(x == null) - Number(y == null);
      return (
        (typeof x === "number" && typeof y === "number"
          ? x - y
          : String(x).localeCompare(String(y))) * direction || keyOf(a).localeCompare(keyOf(b))
      );
    });
  const jobs = status === "Completed";
  const inspect = (p: Row) => {
    last.current = scroll.current?.scrollTop ?? 0;
    setDetail(keyOf(p));
    if (scroll.current) scroll.current.scrollTop = 0;
  };
  function reset() {
    setDetail(undefined);
    setSubset(undefined);
    if (scroll.current) scroll.current.scrollTop = 0;
  }
  function view(next: string) {
    if (next === "Groups" && source.current != null) {
      filterNamespace(source.current);
      source.current = null;
    }
    setMode(next);
    reset();
  }
  function changeStatus(next: string) {
    filterStatus(next);
    reset();
  }
  const settings = { rows: shown, metric, inspect };
  const total = sum(shown, metric);
  const tabs = [
    ["Groups", Layers],
    ["Map", PanelsTopLeft],
    ["Activity", ChartSpline],
    ["List", List],
  ] as const;
  return (
    <>
      <div className="pv-header">
        <span className="pv-emblem">
          <Boxes />
        </span>
        <DialogTitle>Pods</DialogTitle>
        <span className="pv-host">dumachine</span>
        <div className="pv-status">
          <button
            type="button"
            aria-pressed={!jobs}
            className={!jobs ? "yes" : ""}
            onClick={() => changeStatus("Active")}
          >
            <i className="pv-led" />
            {issues ? "Active" : "Running"} <span>{rows.length - completed}</span>
          </button>
          <button
            type="button"
            aria-pressed={jobs}
            className={jobs ? "yes" : ""}
            onClick={() => changeStatus("Completed")}
          >
            <i className="pv-led completed" />
            Completed <span>{completed}</span>
          </button>
        </div>
      </div>
      <div className="pv-tools">
        <label className="pv-find">
          <Search />
          <input
            type="search"
            placeholder="Search pods…"
            aria-label="Find a pod"
            value={query}
            onChange={(e) => {
              search(e.target.value);
              reset();
            }}
          />
        </label>
        <label className="pv-choose">
          <select
            aria-label="Namespace"
            value={namespace}
            onChange={(e) => {
              source.current = null;
              filterNamespace(e.target.value);
              reset();
            }}
          >
            <option value="">All namespaces</option>
            {namespaces.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
          <ChevronDown />
        </label>
        {(issues || mode === "List" || (status !== "Active" && !jobs)) && (
          <label className="pv-choose">
            <select
              aria-label="Status"
              value={status}
              onChange={(e) => changeStatus(e.target.value)}
            >
              <option value="Active">Active</option>
              <option value="">All statuses</option>
              {[...new Set(rows.map((p) => p.state))].sort().map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
            <ChevronDown />
          </label>
        )}
        {!jobs && mode !== "List" && (
          <div className="pv-sort">
            {(["memory", "cpu", "restartCount"] as const).map((k) => (
              <button
                type="button"
                key={k}
                className={metric === k ? "yes" : ""}
                aria-pressed={metric === k}
                onClick={() => {
                  select(k);
                  reset();
                }}
              >
                {labels[k]}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="pv-strip">
        <div className="pv-cap">
          {focused || subset ? (
            <button
              type="button"
              className="pv-back"
              onClick={() => {
                if (focused) {
                  setDetail(undefined);
                  requestAnimationFrame(() => {
                    if (scroll.current) scroll.current.scrollTop = last.current;
                  });
                } else reset();
              }}
            >
              <ArrowLeft />
              Back to {focused && subset ? "other pods" : mode.toLowerCase()}
            </button>
          ) : (
            <div className="pv-tabs" role="group" aria-label="Pod view">
              {tabs.map(([name, Icon]) => {
                const selected = jobs && mode !== "List" ? "Activity" : mode;
                if (jobs && (name === "Groups" || name === "Map")) return null;
                return (
                  <button
                    key={name}
                    type="button"
                    aria-label={name}
                    aria-pressed={selected === name}
                    title={name}
                    onClick={() => view(name)}
                  >
                    <Icon />
                    {name !== "List" && name}
                  </button>
                );
              })}
            </div>
          )}
          {!focused && !jobs && (
            <span className="pv-hint">
              {subset || mode === "Activity" ? (
                <>
                  <Clock3 />
                  {metric === "memory" ? "Memory" : "CPU"} · Last hour
                </>
              ) : mode === "Groups" ? (
                <>
                  Low{" "}
                  {[0, 0.1, 0.3, 0.6, 1].map((n) => (
                    <Cell key={n} ratio={n} />
                  ))}{" "}
                  High {labels[metric]}
                </>
              ) : mode === "Map" ? (
                <>
                  {unit(total, metric === "cpu" ? "m" : metric === "memory" ? " MiB" : " restarts")}{" "}
                  total
                </>
              ) : null}
            </span>
          )}
        </div>
      </div>
      <div className="pv-body" ref={scroll}>
        {focused ? (
          <PodDetailView row={focused} />
        ) : !shown.length ? (
          <p className="p-7 text-center text-sm text-muted-foreground">No matching pods</p>
        ) : mode === "List" ? (
          <>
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
                        key === sort.key
                          ? -sort.direction
                          : key === "name" || key === "state"
                            ? 1
                            : -1,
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
                const key = keyOf(p);
                return (
                  <div key={key} className="border-b border-border/70">
                    <button
                      className="pod-row py-2.5 hover:bg-muted/50 aria-expanded:bg-muted/50"
                      type="button"
                      onClick={() => inspect(p)}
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
                  </div>
                );
              })}
            </div>
          </>
        ) : jobs || subset || mode === "Activity" ? (
          <Activity {...settings} />
        ) : mode === "Groups" ? (
          <Groups
            {...settings}
            open={(n) => {
              source.current = namespace;
              filterNamespace(n);
              view("Activity");
            }}
          />
        ) : (
          <ResourceMap
            {...settings}
            others={(items) => {
              setSubset(items.map(keyOf));
              if (scroll.current) scroll.current.scrollTop = 0;
            }}
          />
        )}
      </div>
      <div className="pv-bottom">
        <span>
          {shown.length} of {pods.length} pods
        </span>
        <span>
          {failed
            ? "Usage delayed"
            : data?.[0]?.end
              ? "As of " + stamp(data[0].end) + " · CPU in millicores"
              : "CPU in millicores · 5 min avg."}
        </span>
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
  const fleet = <FleetExplorer count={pods ? active.length : null} launch={() => launch()} />;
  if (!pods) return { trigger: null, map: <div className="flex">{fleet}</div> };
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
      <div className="mt-2 flex items-center gap-2 flex-wrap text-[11px] text-muted-foreground">
        <span>
          <i className="pod-dot running" />
          {ready} running
        </span>
        {ready < active.length && (
          <span className="text-health-warning">{active.length - ready} need attention</span>
        )}
        {fleet}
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
        <DialogContent id="podsView" className="flex flex-col overflow-hidden tabular-nums">
          {open && <Inventory pods={pods} focus={focus} />}
        </DialogContent>
      </Dialog>
    </>
  );
  return { trigger, map };
}
