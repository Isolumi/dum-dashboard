import { useId, useState } from "react";
import { graph } from "#/pc/timeline";
import { unit } from "#/pc/HistoryChart";

export type Samples = [number, number][];
export function stamp(t: number) {
  return new Date(t).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
}
export function Trace({
  points = [],
  end,
  blue = false,
  capacity,
  detail,
}: {
  points?: Samples;
  end: number;
  blue?: boolean;
  capacity?: number;
  detail?: string;
}) {
  const id = useId(),
    [at, setAt] = useState<number>();
  const start = end - 3600000;
  if (!points.length) return <span className="trace-empty">No readings</span>;
  const values = points.map((p) => p[1]),
    peak = Math.max(...values),
    low = capacity ? 0 : Math.min(...values);
  const span = Math.max(capacity ?? 0, peak - low, peak * 0.05, 0.001);
  const path = graph(
    points.map(([time, v]) => ({ time, value: ((v - low) * 100) / span })),
    start,
    end,
    90000,
  );
  const sample = at == null ? null : points.find(([t]) => Math.abs(t - at) <= 30000);
  return (
    <div
      className={"usage-trace " + (blue ? "text-machine-lab" : "text-primary")}
      onPointerMove={
        detail
          ? (e) => {
              const box = e.currentTarget.getBoundingClientRect();
              setAt(start + ((e.clientX - box.left) * 3600000) / box.width);
            }
          : undefined
      }
      onPointerLeave={detail ? () => setAt(undefined) : undefined}
    >
      <svg aria-hidden viewBox="0 0 100 26" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id} x2="0" y2="1">
            <stop stopColor="currentColor" stopOpacity=".26" />
            <stop offset="1" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={path.area} fill={"url(#" + id + ")"} />
        <path
          d={path.line}
          fill="none"
          stroke="currentColor"
          strokeWidth="1.45"
          vectorEffect="non-scaling-stroke"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      {detail && at != null && (
        <span className="absolute top-0 left-1/2 -translate-x-1/2 rounded bg-popover px-2 text-xs text-foreground">
          {stamp(sample?.[0] ?? at)} · {sample ? unit(sample[1], detail) : "No reading"}
        </span>
      )}
    </div>
  );
}
