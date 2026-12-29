import { randomUUID } from "node:crypto";

// Private to the single dashboard replica. A restart always invalidates pending actions.
type Pending = { expires: number; run: () => Promise<unknown>; ackRequired: boolean };
const pending = new Map<string, Pending>();
export function prepare(summary: unknown, run: Pending["run"], ackRequired = false, ttl = 300_000) {
  if (pending.size >= 64) return { status: "busy" };
  const id = randomUUID();
  const expires = Date.now() + ttl;
  pending.set(id, { expires, run, ackRequired });
  setTimeout(() => pending.delete(id), ttl).unref();
  return {
    status: "confirmation_required",
    id,
    summary,
    expires: new Date(expires).toISOString(),
    ackRequired,
  };
}

export async function finish(id: string, confirm: boolean, ack: boolean) {
  const entry = pending.get(id);
  if (!entry || entry.expires <= Date.now()) return { status: "expired_or_used" };
  if (confirm && entry.ackRequired && !ack) return { status: "ack_required" };
  // Consume before the first await so concurrent confirms cannot replay a write.
  pending.delete(id);
  return confirm ? entry.run() : { status: "cancelled" };
}
