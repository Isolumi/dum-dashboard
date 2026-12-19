import { describe, expect, it } from "vitest";
import { monthOptions, snapshot, spendingView, type Snapshot } from "./-model";
const base: Snapshot = {
  month: "2027-01",
  today: "2027-01-03",
  firstMonth: "2026-11",
  days: 3,
  comparison: [398, 0, 1],
  currency: "CAD",
  excluded: 0,
  items: [],
};
const item = { name: "Store", day: 2, title: "", category: "Shopping", cents: 199 };
describe("Personal spending", () => {
  it("keeps calendar periods distinct across years and handles empty months", () => {
    expect(monthOptions(base)).toEqual(["2027-01", "2026-12", "2026-11"]);
    const view = spendingView(base);
    expect(view.prev.name).toBe("December");
    expect(view.totals).toEqual([0, 0, 0]);
    expect(view.prev.totals).toEqual([398, 398, 399]);
  });
  it("reconciles category amounts and cumulative cents, including the smaller groups", () => {
    const items = [
      item,
      ...Array.from({ length: 6 }, (_, i) => ({
        ...item,
        day: 1,
        cents: i + 1,
        category: "Type " + i,
      })),
      item,
    ];
    const view = spendingView({ ...base, items });
    expect(view.totals).toEqual([21, 419, 419]);
    expect(view.cats).toHaveLength(5);
    expect(view.cats[0].value).toBe(398);
    expect(view.cats[4].value).toBe(6);
    expect(view.cats.reduce((sum, c) => sum + c.value, 0)).toBe(view.total);
    expect(view.items.filter((row) => row.cat === 4).map((row) => row.category)).toEqual([
      "Type 0",
      "Type 1",
      "Type 2",
    ]);
  });
  it("rejects invalid snapshots and strips extra fields before caching", () => {
    expect(snapshot.safeParse({ ...base, month: "2027-13" }).success).toBe(false);
    expect(snapshot.safeParse({ ...base, items: [{ ...item, day: 4 }] }).success).toBe(false);
    expect(snapshot.safeParse({ ...base, items: [{ ...item, cents: 0.5 }] }).success).toBe(false);
    expect(snapshot.parse({ ...base, items: [{ ...item, note: "private" }] }).items).toEqual([
      item,
    ]);
  });
});
