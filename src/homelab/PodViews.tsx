import { useEffect, useState } from "react";
import {
  Boxes,
  ChartNoAxesCombined,
  Workflow,
  Network,
  LockKeyhole,
  PanelTop,
  CircleDollarSign,
  AudioLines,
  Hexagon,
  Box,
  Cpu,
  MemoryStick,
  RotateCcw,
  ChevronRight,
  Check,
} from "lucide-react";
import { unit } from "#/pc/HistoryChart";
import type { MachinePod, PodUsage } from "./homelab.functions";
import { Trace, stamp } from "./Trace";
import { layout } from "./treemap";

export type Row = MachinePod & Partial<PodUsage[number]> & { state: string; tone: string };
export type Metric = "cpu" | "memory" | "restartCount";
export const keyOf = (p: { namespace: string; name: string }) => p.namespace + "/" + p.name;
export const labels = { cpu: "CPU", memory: "Memory", restartCount: "Restarts" };
const symbols: Record<string, typeof Boxes> = {
  uwumi: Boxes,
  monitoring: ChartNoAxesCombined,
  argocd: Workflow,
  "kube-system": Network,
  "cert-manager": LockKeyhole,
  "dum-dashboard": PanelTop,
  monies: CircleDollarSign,
  "yootoob-mp3": AudioLines,
  "infisical-operator-system": Hexagon,
};
const short = (s: string) =>
  s
    .replace(/-[a-z0-9]{8,10}-[a-z0-9]{5}$/, "")
    .replace("kube-prometheus-stack-", "")
    .replace(/^prometheus-prometheus-0$/, "prometheus");
function format(v: number | null | undefined, k: Metric) {
  if (v == null) return "—";
  if (k === "cpu") return v > 0 && v < 0.1 ? "<0.1m" : unit(v, "m");
  if (k === "memory") return v >= 1024 ? unit(v / 1024, " GiB") : unit(v, " MiB");
  return v + " restart" + (v === 1 ? "" : "s");
}
export function sum(rows: Row[], k: Metric) {
  const present = rows.flatMap((p) => (p[k] != null ? [p[k]] : []));
  return present.length ? present.reduce((a, b) => a + b, 0) : null;
}
export function Cell({ ratio, tone }: { ratio: number; tone?: string }) {
  return (
    <i className={"pv-cell " + (tone ?? "")} style={{ opacity: 0.26 + 0.74 * Math.sqrt(ratio) }} />
  );
}
type Props = { rows: Row[]; metric: Metric };
export function Groups({ rows, metric, open }: Props & { open: (name: string) => void }) {
  const groups = new Map<string, Row[]>();
  for (const p of rows) {
    const group = groups.get(p.namespace) ?? [];
    group.push(p);
    groups.set(p.namespace, group);
  }
  const top = Math.max(0.001, ...rows.map((p) => p[metric] ?? 0));
  return (
    <div className="pv-grid">
      {Array.from(groups)
        .sort((a, b) => (sum(b[1], metric) ?? -1) - (sum(a[1], metric) ?? -1))
        .map(([name, items]) => {
          const Icon = symbols[name] ?? Box;
          const problems = items.filter((p) => p.state !== "Running").length;
          return (
            <button
              type="button"
              className="pv-card"
              key={name}
              onClick={() => open(name)}
              title={name}
            >
              <span className="pv-title">
                <Icon />
                <b>{name.replace("-operator-system", "")}</b>
                <small>{items.length}</small>
              </span>
              <span className="pv-cells">
                {items.map((p) => (
                  <Cell key={keyOf(p)} tone={p.tone} ratio={(p[metric] ?? 0) / top} />
                ))}
              </span>
              <span className="pv-stat">
                {problems ? (
                  <span className="text-health-warning">{problems} need attention</span>
                ) : (
                  <span>
                    <MemoryStick />
                    {format(sum(items, "memory"), "memory")}
                  </span>
                )}
                <span>
                  {metric === "restartCount" ? (
                    <>
                      <RotateCcw />
                      {sum(items, metric)}
                    </>
                  ) : (
                    <>
                      <Cpu />
                      {format(sum(items, "cpu"), "cpu")}
                    </>
                  )}
                </span>
                <ChevronRight className="pv-go" />
              </span>
            </button>
          );
        })}
    </div>
  );
}
type ViewProps = Props & { inspect: (row: Row) => void };
export function Activity({ rows, metric, inspect }: ViewProps) {
  const k = metric === "memory" ? "memory" : "cpu",
    alt = metric === "restartCount" ? metric : k === "memory" ? "cpu" : "memory";
  const Icon = k === "cpu" ? Cpu : MemoryStick,
    Other = alt === "memory" ? MemoryStick : alt === "cpu" ? Cpu : RotateCcw;
  return (
    <div className="pv-grid">
      {rows.map((p) => (
        <button
          type="button"
          key={keyOf(p)}
          className="pv-card pv-activity"
          onClick={() => inspect(p)}
          title={keyOf(p)}
        >
          <span>
            <span className="pv-title">
              <b>{short(p.name)}</b>
              <i className={"pod-dot " + p.tone} />
            </span>
            <span className="pv-label">
              {p.namespace}
              {p.state !== "Running" ? " · " + p.state : ""}
            </span>
          </span>
          {p.state === "Completed" ? (
            <span className="pv-stat">
              <span>
                <Check />
                Completed
              </span>
              <span>{format(p.restartCount, "restartCount")}</span>
            </span>
          ) : (
            <>
              <Trace
                points={k === "cpu" ? p.cpuHistory : p.memoryHistory}
                end={p.end ?? 0}
                blue={k === "cpu"}
              />
              <span className="pv-stat">
                <span>
                  <Icon />
                  {format(p[k], k)}
                </span>
                <span>
                  <Other />
                  {format(p[alt], alt)}
                </span>
              </span>
            </>
          )}
        </button>
      ))}
    </div>
  );
}
export function PodDetailView({ row: p }: { row: Row }) {
  return (
    <div className="pv-detail">
      <h3>{short(p.name)}</h3>
      <small>{keyOf(p)}</small>
      <div className="pv-badges">
        <span>
          <i className={"pod-dot " + p.tone} />
          {p.state}
        </span>
        <span>{p.ready ? "Ready" : "Not ready"}</span>
        <span>{format(p.restartCount, "restartCount")}</span>
      </div>
      {p.state !== "Completed" &&
        (["cpu", "memory"] as const).map((k) => (
          <div className="pv-hist" key={k}>
            <div className="pv-stat">
              <span>
                {k === "cpu" ? <Cpu /> : <MemoryStick />}
                {labels[k]}
              </span>
              <span>{format(p[k], k)}</span>
            </div>
            <Trace
              points={k === "cpu" ? p.cpuHistory : p.memoryHistory}
              end={p.end ?? 0}
              blue={k === "cpu"}
              detail={k === "cpu" ? "m" : " MiB"}
            />
            {p.end && (
              <div className="pv-flow">
                <span>{stamp(p.end - 3600000)}</span>Last hour<span>{stamp(p.end)}</span>
              </div>
            )}
          </div>
        ))}
    </div>
  );
}
export function ResourceMap(props: ViewProps & { others: (rows: Row[]) => void }) {
  const { rows, metric, inspect, others } = props;
  const [width, setWidth] = useState(800);
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);
  const height = width < 520 ? 490 : 410;
  const tiles = layout(rows, (p) => p[metric] ?? 0, width, height);
  const missing = rows.filter((p) => !p[metric]);
  return (
    <>
      {tiles.length > 0 && (
        <div className="pv-mosaic" ref={setBox} style={{ height }}>
          {tiles.map(({ items, value, x, y, width: w, height: h }, i) => {
            const group = items.length > 1,
              p = items[0];
            const small = w < 140 || h < 89;
            return (
              <button
                key={keyOf(p)}
                type="button"
                className={"pv-block " + (small ? "mini" : w > 230 && h > 151 ? "big" : "")}
                style={{
                  left: x,
                  top: y,
                  width: w,
                  height: h,
                  background: group ? "var(--muted)" : "var(--color-tile-" + (i % 6) + ")",
                }}
                onClick={() => (group ? others(items) : inspect(p))}
                title={(group ? items.length + " pods" : keyOf(p)) + " · " + format(value, metric)}
              >
                <span className="pv-blockname">
                  <b>{group ? "Other pods" : short(p.name)}</b>
                  <small>{group ? items.length + " pods" : p.namespace}</small>
                </span>
                <em>{format(value, metric)}</em>
              </button>
            );
          })}
        </div>
      )}
      {missing.length > 0 && (
        <>
          <div className="pv-cap">Zero or unavailable · {labels[metric]}</div>
          <Activity {...props} rows={missing} />
        </>
      )}
    </>
  );
}
