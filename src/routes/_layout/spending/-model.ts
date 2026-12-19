import { z } from "zod";

export const monthKey = z.string().regex(/^(19|20)\d\d-(0[1-9]|1[0-2])$/);
const day = z.number().int().min(1).max(31);
export const snapshot = z
  .object({
    month: monthKey,
    firstMonth: monthKey,
    today: z.string().date(),
    currency: z.string().regex(/^[a-z]{3}$/i),
    days: day,
    comparison: z.array(z.number().int()).min(1).max(31),
    excluded: z.number().int().nonnegative(),
    items: z.array(
      z.object({
        name: z.string(),
        title: z.string(),
        day,
        category: z.string(),
        cents: z.number().int(),
      }),
    ),
  })
  .refine((s) => s.items.every((item) => item.day <= s.days));
export type Snapshot = z.infer<typeof snapshot>;

export function monthLabel(key: string) {
  const date = new Date(key + "-01T00:00:00Z");
  const name = date.toLocaleString("en-CA", { month: "long", timeZone: "UTC" });
  return { name, short: name.slice(0, 3), year: key.slice(0, 4) };
}
function previousMonth(key: string) {
  const date = new Date(key + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() - 1);
  return date.toISOString().slice(0, 7);
}
export function monthOptions(data: Snapshot) {
  const current = data.today.slice(0, 7);
  const first = data.firstMonth < data.month ? data.firstMonth : data.month;
  const keys = [];
  for (let key = current; key >= first; key = previousMonth(key)) keys.push(key);
  return keys;
}

function accumulate(daily: number[]) {
  let total = 0;
  return daily.map((amount) => (total += amount));
}

export function spendingView(data: Snapshot) {
  const { month, days, currency, comparison, excluded } = data;
  const formatter = new Intl.NumberFormat("en-CA", { style: "currency", currency });
  const daily: number[] = Array(days).fill(0);
  const categories = new Map<string, number>();
  for (const row of data.items) {
    daily[row.day - 1] += row.cents;
    categories.set(row.category, (categories.get(row.category) ?? 0) + row.cents);
  }
  const totals = accumulate(daily);
  const ranked = [...categories].sort((a, b) => b[1] - a[1]);
  const cats = ranked
    .slice(0, ranked.length > 5 ? 4 : 5)
    .map(([name, value], id) => ({ id, name, value, keys: [name] }));
  if (ranked.length > 5) {
    const rest = ranked.slice(4);
    cats.push({
      id: 4,
      name: "Other categories",
      keys: rest.map(([name]) => name),
      value: rest.reduce((sum, [, amount]) => sum + amount, 0),
    });
  }
  const items = data.items.map((item, id) => ({
    ...item,
    id,
    cat: cats.findIndex((c) => c.keys.includes(item.category)),
  }));
  const prior = accumulate(comparison);
  return {
    ...monthLabel(month),
    month,
    days,
    currency,
    excluded,
    totals,
    total: totals.at(-1)!,
    cats,
    items,
    current: month === data.today.slice(0, 7),
    prev: {
      ...monthLabel(previousMonth(month)),
      totals: prior,
      days: prior.length,
      total: prior.at(-1)!,
    },
    money: (cents: number) => formatter.format(cents / 100),
  };
}
export type SpendingView = ReturnType<typeof spendingView>;
