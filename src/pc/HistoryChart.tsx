import { useId, useMemo, useState, type ReactNode } from "react";
import { Popover, PopoverTrigger, PopoverContent } from "#/components/ui/popover";
import { ChevronDown, RefreshCw } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog";
import { graph, gapMs, type Point } from "./timeline";
import { ranges, type RangeControl } from "./useMachineRange";

export function unit(n: number | null | undefined, suffix: string) {
  return n == null ? "—" : Math.round(n * 10) / 10 + suffix;
}
export function RangeMenu({ control }: { control: RangeControl }) {
  const [open, setOpen] = useState(false);
  const label = control.machine + " time range";
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger aria-label={label + ", " + control.range} className="machine-range-trigger">
        {control.range}
        <ChevronDown aria-hidden className="size-3" />
      </PopoverTrigger>
      <PopoverContent
        aria-label={label}
        align="end"
        className="w-fit p-1 motion-reduce:animate-none"
      >
        <RangePicker control={control} onSelect={() => setOpen(false)} />
      </PopoverContent>
    </Popover>
  );
}

export function RangePicker({
  control,
  onSelect,
}: {
  control: RangeControl;
  onSelect?: () => void;
}) {
  return (
    <div role="group" aria-label={control.machine + " time range"} className="machine-range">
      {ranges.map((range) => (
        <button
          type="button"
          key={range}
          aria-pressed={control.range === range}
          onClick={() => {
            control.select(range);
            onSelect?.();
          }}
        >
          {range}
        </button>
      ))}
    </div>
  );
}
type Reading = Point & { count?: number };
export type Metric = {
  label: string;
  value: string;
  detail: string;
  points: Reading[];
  bar?: number;
  format?: (v: number) => string;
};
type ChartWindow = { start: number; end: number; step: number };
type ChartProps = { metric: Metric; window: ChartWindow; large?: boolean };
function stamp(at: number, day = true) {
  return new Date(at).toLocaleString([], {
    ...(day ? { month: "short", day: "numeric" } : {}),
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
  });
}
export function readingAt(points: Reading[], at: number, step: number) {
  const limit = (step === 2000 ? gapMs : step) / 2;
  let nearest: Reading | undefined;
  let distance = limit;
  for (const p of points) {
    const delta = Math.max(p.time - at, at - (p.end ?? p.time), 0);
    if (delta <= distance) {
      distance = delta;
      nearest = p;
    }
  }
  return nearest;
}
function Chart({ metric, window: w, large }: ChartProps) {
  const { points, label } = metric;
  const [at, seek] = useState<number>();
  const id = useId();
  const { line, area } = useMemo(
    () => graph(points, w.start, w.end, w.step === 2000 ? gapMs : w.step * 1.5),
    [points, w.start, w.end, w.step],
  );
  const cursor = at === undefined ? undefined : Math.min(w.end, Math.max(w.start, at));
  const point = cursor === undefined ? points.at(-1) : readingAt(points, cursor, w.step);
  const percent = cursor === undefined ? 100 : (100 * (cursor - w.start)) / (w.end - w.start);
  const value =
    point?.value == null ? "No reading" : (metric.format?.(point.value) ?? unit(point.value, "%"));
  const sample = point?.time ?? cursor;
  const mean =
    point?.count && point.count > 1
      ? " – " + stamp(point.end!, false) + " · Mean of " + point.count + " samples"
      : "";
  const text =
    sample == null
      ? "No readings in this window"
      : stamp(sample, w.end - w.start >= 86400000) + mean + " · " + value;
  return (
    <span
      className={"machine-spark " + (large ? "enlarged" : "")}
      onPointerDown={(e) => {
        if (!large) return;
        const box = e.currentTarget.getBoundingClientRect();
        seek(w.start + ((e.clientX - box.left) / box.width) * (w.end - w.start));
      }}
      onPointerMove={(e) => {
        if (metric.bar != null && !large) return;
        if (e.pointerType === "touch" && !e.buttons) return;
        const box = e.currentTarget.getBoundingClientRect();
        seek(w.start + ((e.clientX - box.left) / box.width) * (w.end - w.start));
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== "touch" || !large) seek(undefined);
      }}
    >
      {metric.bar != null && !large ? (
        <span className="block h-1.5 overflow-hidden rounded-full bg-muted">
          <span
            className="block h-full rounded-full bg-current"
            style={{ width: Math.min(100, Math.max(0, metric.bar)) + "%" }}
          />
        </span>
      ) : (
        <svg aria-hidden className="size-full" viewBox="0 0 100 26" preserveAspectRatio="none">
          <defs>
            <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".23" />
              <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={area} fill={"url(#" + id + ")"} />
          <path
            d={line}
            stroke="currentColor"
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeWidth={large ? 1.65 : 1.25}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {cursor !== undefined && (
        <>
          <span
            className="absolute inset-y-0 w-px bg-foreground/40"
            style={{ left: percent + "%" }}
          />
          {!large && <span className="machine-tooltip">{text}</span>}
        </>
      )}
      {large && (
        <>
          <span className="absolute top-full left-0 mt-2 flex w-full justify-between text-[11px] text-muted-foreground">
            <span>{stamp(w.start, w.end - w.start >= 86400000)}</span>
            <span>{stamp(w.end, w.end - w.start >= 86400000)}</span>
          </span>
          <span className="absolute bottom-full left-0 mb-2 text-xs text-foreground">{text}</span>
          {points.length > 0 && (
            <input
              type="range"
              min={0}
              max={points.length - 1}
              value={Math.max(0, point ? points.indexOf(point) : points.length - 1)}
              aria-label={"Inspect " + label + " readings"}
              aria-valuetext={text}
              onChange={(e) => seek(points[Number(e.target.value)].time)}
              className="sr-only focus:not-sr-only focus:absolute focus:inset-x-0 focus:bottom-0 focus:w-full"
            />
          )}
        </>
      )}
    </span>
  );
}
export function MachineCharts({
  metrics,
  control,
  window,
  failed,
  refresh,
  children,
}: {
  metrics: Metric[];
  control: RangeControl;
  window?: ChartWindow;
  failed: boolean;
  refresh?: () => void;
  children?: ReactNode;
}) {
  const [selected, choose] = useState<string>();
  const metric = metrics.find((m) => m.label === selected) ?? metrics[0];
  return (
    <>
      {metrics.slice(0, 3).map((item) => (
        <button
          key={item.label}
          type="button"
          className="machine-row"
          aria-label={item.label + " history, " + control.machine}
          onClick={() => choose(item.label)}
        >
          <span>{item.label}</span>
          {window ? (
            <Chart key={control.range} metric={item} window={window} />
          ) : (
            <span className="h-px bg-border" />
          )}
          <span>{item.value}</span>
          <span>{item.detail}</span>
        </button>
      ))}
      {failed && (
        <button className="text-xs text-muted-foreground" onClick={refresh}>
          {window ? "History delayed" : "History unavailable"} · Retry
        </button>
      )}
      <Dialog
        open={selected !== undefined}
        onOpenChange={(open) => {
          if (!open) choose(undefined);
        }}
      >
        <DialogContent className="max-w-xl p-5">
          <DialogTitle>{control.machine} · History</DialogTitle>
          <div className="my-4 flex flex-wrap items-center gap-2">
            <RangePicker control={control} />
            {refresh && (
              <button aria-label="Refresh history" onClick={refresh}>
                <RefreshCw className="size-3.5" />
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1">
            {metrics.map((m) => (
              <button
                type="button"
                key={m.label}
                className="rounded-md px-2 py-1 text-xs text-muted-foreground aria-pressed:bg-accent aria-pressed:text-primary"
                aria-pressed={m === metric}
                onClick={() => choose(m.label)}
              >
                {m.label}
              </button>
            ))}
          </div>
          {window ? (
            <Chart key={control.range + metric.label} metric={metric} window={window} large />
          ) : (
            <p className="my-6 text-xs">{failed ? "History unavailable" : "Reading history…"}</p>
          )}
          {failed && window && (
            <p className="text-xs text-muted-foreground">History delayed · Last known readings</p>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1 border-t pt-3 text-xs text-muted-foreground">
            {children}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
