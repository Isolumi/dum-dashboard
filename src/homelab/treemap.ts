// Binary partition keeps the area of each tile proportional to its value.
// Group small values into a drillable tile to keep their labels readable.
export type Tile<T> = {
  items: T[];
  value: number;
  x: number;
  y: number;
  width: number;
  height: number;
};
export function layout<T>(rows: T[], value: (row: T) => number, width: number, height: number) {
  const items = rows.filter((r) => value(r) > 0).sort((a, b) => value(b) - value(a));
  if (!items.length) return [];
  const total = items.reduce((n, item) => n + value(item), 0);
  const small = width < 520;
  function build(limit: number) {
    const nodes = items.slice(0, limit).map((item) => ({ items: [item], value: value(item) }));
    const others = items.slice(limit);
    if (others.length)
      nodes.splice(small ? 0 : 2, 0, {
        items: others,
        value: others.reduce((n, item) => n + value(item), 0),
      });
    const tiles: Tile<T>[] = [];
    function cut(list: typeof nodes, x: number, y: number, w: number, h: number, sum: number) {
      if (list.length === 1) {
        tiles.push({ ...list[0], x, y, width: w, height: h });
        return;
      }
      let i = 1,
        part = list[0].value;
      while (
        i < list.length - 1 &&
        Math.abs(sum / 2 - part) > Math.abs(sum / 2 - part - list[i].value)
      )
        part += list[i++].value;
      const a = w >= h ? (w * part) / sum : w,
        b = w >= h ? h : (h * part) / sum;
      cut(list.slice(0, i), x, y, a, b, part);
      if (w >= h) cut(list.slice(i), x + a, y, w - a, h, sum - part);
      else cut(list.slice(i), x, y + b, w, h - b, sum - part);
    }
    cut(nodes, 0, 0, width, height, total);
    return tiles;
  }
  let count = Math.min(items.length, small ? 4 : 9);
  let result = build(count);
  while (count > 1 && result.some((t) => t.width < 86 || t.height < 63)) result = build(--count);
  return result;
}
