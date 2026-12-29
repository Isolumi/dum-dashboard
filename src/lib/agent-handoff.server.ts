import { randomUUID } from "node:crypto";

type Share = { type: "camera" | "codex"; expires: number; status: string; jpeg?: string };
const runtime = globalThis as typeof globalThis & { dumqHandoffs?: Map<string, Share> };
const requests = (runtime.dumqHandoffs ??= new Map<string, Share>());
export function requestHandoff(type: Share["type"]) {
  if (requests.size >= 16) return { status: "busy" };
  const id = randomUUID();
  const ttl = type === "camera" ? 120000 : 600000;
  const expires = Date.now() + ttl;
  requests.set(id, { type, expires, status: "waiting_for_owner" });
  setTimeout(() => requests.delete(id), ttl).unref();
  return {
    status: "waiting_for_owner",
    id,
    expires: new Date(expires).toISOString(),
    url: "https://doh.lumilumi.xyz/" + (type === "camera" ? "cameras" : "homelab") + "#agent-" + id,
  };
}

export function respond(id: string, type: Share["type"], status: string, jpeg?: string) {
  const item = requests.get(id);
  if (
    !item ||
    item.type !== type ||
    item.expires <= Date.now() ||
    item.status !== "waiting_for_owner"
  )
    return false;
  item.status = status;
  item.jpeg = jpeg;
  return true;
}

export function takeHandoff(id: string) {
  const item = requests.get(id);
  if (!item || item.expires <= Date.now()) return { status: "expired_or_used" };
  if (item.status !== "waiting_for_owner") requests.delete(id);
  return { type: item.type, status: item.status, ...(item.jpeg ? { jpeg: item.jpeg } : {}) };
}
