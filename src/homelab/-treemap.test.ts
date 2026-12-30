import { expect, it } from "vitest";
import { layout } from "./treemap";

it.each([
  [816, 410],
  [308, 490],
])("partitions the full %d × %d map without overlap or hidden values", (w, h) => {
  const rows = Array.from({ length: 45 }, (_, i) => ({ id: i, usage: 100 / (i + 1) }));
  const tiles = layout(rows, (p) => p.usage, w, h);
  expect(tiles.length).toBeGreaterThan(3);
  expect(
    tiles
      .flatMap((t) => t.items)
      .map((p) => p.id)
      .sort((a, b) => a - b),
  ).toEqual(rows.map((p) => p.id));
  const total = rows.reduce((v, p) => v + p.usage, 0);
  for (const [i, t] of tiles.entries()) {
    expect((t.width * t.height) / (w * h)).toBeCloseTo(t.value / total, 7);
    for (const other of tiles.slice(i + 1)) {
      const overlapX = Math.min(t.x + t.width, other.x + other.width) - Math.max(t.x, other.x);
      const overlapY = Math.min(t.y + t.height, other.y + other.height) - Math.max(t.y, other.y);
      expect(Math.min(overlapX, overlapY)).toBeLessThan(1e-6);
    }
  }
});
it("leaves missing and zero samples out of the proportional area", () => {
  expect(layout([0, 0], (n) => n, 400, 200)).toEqual([]);
  expect(layout([0, 5], (n) => n, 400, 200)).toEqual([
    { items: [5], value: 5, x: 0, y: 0, width: 400, height: 200 },
  ]);
});
