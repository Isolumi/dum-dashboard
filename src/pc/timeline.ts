import type { Snapshot, PcHistory } from "./contract";

export const windowMs = 300_000;
export const gapMs = 3500;

export function mergeReadings(previous: Snapshot["samples"], incoming: Snapshot["samples"]) {
  const byTime = new Map(previous.map((s) => [s.time, s]));
  for (const s of incoming) byTime.set(s.time, s);
  const rows = Array.from(byTime.values()).sort((a, b) => a.time - b.time);
  const end = rows.at(-1)?.time ?? 0;
  return rows.filter((s) => s.time >= end - windowMs).slice(-180);
}

export type Point = { time: number; value: number | null; end?: number; partial?: boolean };
export function graph(points: Point[], start: number, end: number, maxGap = gapMs) {
  const lines: string[] = [];
  const fills: string[] = [];
  let from = "",
    to = "",
    line = "";
  function finish() {
    if (!line) return;
    lines.push(line);
    fills.push(line + " L" + to + ",26 L" + from + ",26 Z");
    line = "";
  }
  for (const [i, p] of points.entries()) {
    const prev = points[i - 1];
    if (
      !prev ||
      p.time - (prev.end ?? prev.time) > maxGap ||
      p.value === null ||
      prev.partial ||
      p.partial
    )
      finish();
    if (p.value === null) continue;
    const x = (
      (((p.time + (p.end ?? p.time)) / 2 - start) * 100) /
      Math.max(1, end - start)
    ).toFixed(3);
    const y = (24 - Math.max(0, Math.min(100, p.value)) * 0.22).toFixed(2);
    to = x;
    if (!line) {
      from = x;
      // A round cap keeps a single, isolated reading visible.
      line = "M" + x + "," + y + "l0,0";
    } else line += "L" + x + "," + y;
  }
  finish();
  return { line: lines.join(" "), area: fills.join(" ") };
}

// Hit-test actual sample spans, not array offsets. A gap has no nearest value.
export function inspect(points: PcHistory["points"], at: number) {
  let index = -1;
  let distance = gapMs / 2;
  for (let i = 0; i < points.length; i++) {
    const [first, last] = points[i];
    const delta = Math.max(first - at, at - last, 0);
    if (delta <= distance) {
      index = i;
      distance = delta;
    }
  }
  return index;
}
