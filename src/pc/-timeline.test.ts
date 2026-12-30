import { expect, it } from "vitest";
import { graph, inspect, mergeReadings } from "./timeline";
import { pcStream } from "./stream.server";

const sample = {
  cpu: 25,
  ram: 4,
  total: 8,
  gpu: null,
  temp: null,
  gpuTemp: null,
  vram: null,
  capacity: null,
  watts: null,
  busy: null,
};
it("merges replayed samples by capture time and bounds the live window", () => {
  const rows = mergeReadings(
    [1, 50000, 52000, 54000].map((time) => ({ ...sample, time })),
    [52000, 350000].map((time) => ({ ...sample, time })),
  );
  expect(rows.map((s) => s.time)).toEqual([50000, 52000, 54000, 350000]);
});
it("leaves breaks for a missing reading, a null sensor and a long gap", () => {
  const result = graph(
    [0, 2000, 6000, 8000, 10000, 19000].map((time) => ({ time, value: time === 8000 ? null : 50 })),
    0,
    20000,
  );
  expect(result.line.match(/M/g)).toHaveLength(4);
  expect(result.area.match(/Z/g)).toHaveLength(4);
  expect(result.line).toContain("L10.000,13.00");
  expect(result.line).toContain("M95.000,13.00");
});
it("inspects actual time ranges and leaves missing time blank", () => {
  const points: Parameters<typeof inspect>[0] = [
    [2000, 10000, 5, 15, null, 50],
    [30000, 38000, 5, 33, 22, 70],
  ];
  expect(inspect(points, 9500)).toBe(0);
  expect(inspect(points, 20000)).toBe(-1);
  expect(inspect(points, 34000)).toBe(1);
});
it("refuses a cross-site subscription before opening a socket", () => {
  for (const headers of [
    { origin: "https://other.test" },
    { "sec-fetch-site": "cross-site" },
  ] as HeadersInit[]) {
    expect(pcStream(new Request("https://test.test/api/pc-stream", { headers })).status).toBe(403);
  }
});
