export type ListTopic = "todos" | "jobs" | "buy-list";

export const listCheckMs = 120_000;
export const externalCheckMs = 60_000;
export const refreshGraceMs = 30_000;

// A healthy card should never become stale between scheduled reads.
export function staleAfterMs(slot: string) {
  switch (slot) {
    case "todos":
    case "buy-list":
    case "jobs":
      return listCheckMs + refreshGraceMs;
    case "agenda":
    case "month":
    case "balance":
    case "entries":
    case "spending":
    case "spending-history":
      return externalCheckMs + refreshGraceMs;
    default:
      return refreshGraceMs;
  }
}
