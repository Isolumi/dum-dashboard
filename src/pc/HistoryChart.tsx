import { useEffect, useState, useMemo } from "react";
import { RefreshCw } from "lucide-react";
import { readHistory } from "./pc.functions";
import type { PcHistory, Snapshot } from "./contract";
import { graph, inspect, windowMs } from "./timeline";

const windows = [5, 60, 1440, 10080] as const;
const labels = ["5m", "1h", "24h", "7d"];
const colors = ["text-chart-1", "text-chart-2", "text-chart-3"];
const sensors = ["CPU", "GPU", "RAM"];
function stamp(t: number, long: boolean, seconds = false) {
  return new Date(t).toLocaleString([], {
    ...(long ? { month: "short", day: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
    ...(seconds ? { second: "2-digit" } : {}),
  });
}

export function HistoryChart({ samples }: { samples: Snapshot["samples"] }) {
  const [minutes, setMinutes] = useState<(typeof windows)[number]>(5);
  const [reload, setReload] = useState(0);
  const [saved, setSaved] = useState<Partial<Record<number, PcHistory>>>({});
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [cursor, seek] = useState<number>();
  useEffect(() => {
    setFailed(false);
    if (minutes === 5) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    void readHistory({ data: minutes, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setSaved((old) => ({ ...old, [minutes]: data }));
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [minutes, reload]);
  const past = saved[minutes];
  const data = useMemo<PcHistory | undefined>(() => {
    if (minutes !== 5) return past;
    const end = samples.at(-1)?.time ?? 0;
    return {
      start: end - windowMs,
      end,
      bucket: 2000,
      points: samples.map((s) => [s.time, s.time, 1, s.cpu, s.gpu, (100 * s.ram) / s.total]),
    };
  }, [past, minutes, samples]);
  const charts = useMemo(
    () =>
      data &&
      sensors.map(
        (_, i) =>
          graph(
            data.points.map((p) => ({
              time: p[0],
              end: p[1],
              value: p[i + 3],
              partial: p[1] - p[0] > (p[2] - 1) * 2000 + 1500,
            })),
            data.start,
            data.end,
          ).line,
      ),
    [data],
  );
  const points = data?.points ?? [];
  const hit = cursor === undefined ? points.length - 1 : inspect(points, cursor);
  const gap = hit === -1 && cursor !== undefined;
  const index = gap ? points.length - 1 : hit;
  const selected = points[index];
  const long = minutes >= 1440;
  return (
    <div className="mt-3 space-y-2 border-t pt-3">
      <div className="flex items-center gap-1">
        <span className="mr-auto font-medium">History</span>
        {windows.map((m, i) => (
          <button
            key={m}
            type="button"
            aria-pressed={minutes === m}
            className="rounded-md px-1.5 py-1 text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground"
            onClick={() => {
              seek(undefined);
              setMinutes(m);
            }}
          >
            {labels[i]}
          </button>
        ))}
        {minutes !== 5 && (
          <button
            type="button"
            aria-label="Refresh PC history"
            className="rounded-md p-1 hover:bg-accent"
            disabled={loading}
            onClick={() => {
              seek(undefined);
              setReload((n) => n + 1);
            }}
          >
            <RefreshCw className="size-3.5" />
          </button>
        )}
      </div>
      {failed && <p>Couldn’t refresh history. Try again.</p>}
      {data && selected ? (
        <>
          <div className="flex flex-wrap gap-x-3 text-[11px] tabular-nums">
            {sensors.map((label, i) => (
              <span key={label} className={colors[i]}>
                {label} {gap || selected[i + 3] == null ? "—" : selected[i + 3]?.toFixed(1) + "%"}
              </span>
            ))}
          </div>
          <div
            className="relative h-24 touch-pan-y rounded-md bg-muted/30"
            onPointerDown={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              seek(data.start + ((e.clientX - r.left) / r.width) * (data.end - data.start));
            }}
            onPointerMove={(e) => {
              if (e.pointerType === "touch" && !e.buttons) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const at =
                data.start + ((e.clientX - rect.left) / rect.width) * (data.end - data.start);
              seek(at);
            }}
            onPointerLeave={(e) => {
              if (e.pointerType !== "touch") seek(undefined);
            }}
          >
            <svg
              viewBox="0 0 100 26"
              preserveAspectRatio="none"
              className="h-full w-full"
              aria-hidden
            >
              <path
                d="M0 13 H100"
                stroke="currentColor"
                className="text-border"
                vectorEffect="non-scaling-stroke"
              />
              {charts?.map((d, i) => (
                <path
                  key={sensors[i]}
                  d={d}
                  stroke="currentColor"
                  className={colors[i]}
                  fill="none"
                  strokeLinecap="round"
                  strokeWidth="1.4"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            <div
              aria-hidden
              className="absolute inset-y-0 w-px bg-foreground/30"
              style={{
                left:
                  (100 * ((gap ? cursor : (selected[0] + selected[1]) / 2) - data.start)) /
                    (data.end - data.start) +
                  "%",
              }}
            />
            <input
              type="range"
              min={0}
              max={points.length - 1}
              value={index}
              aria-label="Inspect PC readings"
              aria-valuetext={stamp(selected[0], true, true)}
              onChange={(e) => seek(points[Number(e.target.value)][0])}
              onBlur={() => seek(undefined)}
              className="sr-only focus:not-sr-only focus:absolute focus:inset-x-0 focus:bottom-0 focus:w-full"
            />
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>{stamp(data.start, long)}</span>
            <span>{stamp(data.end, long)}</span>
          </div>
          <p className="text-[11px] tabular-nums text-muted-foreground">
            {gap ? stamp(cursor, long, true) + " · No reading" : stamp(selected[0], long, true)}
            {!gap && selected[2] > 1 && (
              <>
                {" "}
                – {stamp(selected[1], false, true)} · Mean of {selected[2]} samples
              </>
            )}
          </p>
        </>
      ) : (
        !failed && (
          <p className="text-muted-foreground">
            {!data ? "Reading history…" : "No readings in this window."}
          </p>
        )
      )}
    </div>
  );
}
