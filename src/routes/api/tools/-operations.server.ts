import { z } from "zod";
import { bridge } from "#/pc/bridge.server";
import { status, outcome, pcSnapshot } from "#/pc/contract";
import * as lab from "#/homelab/homelab.functions";
import { proxyPodLogs } from "../homelab/logs.$namespace.$pod";
import { page, paging } from "./-lists.server";
import { prepare } from "./-pending.server";

const scope = z
  .object({
    view: z.enum([
      "overview",
      "services",
      "deployments",
      "nodes",
      "namespaces",
      "pods",
      "events",
      "workloads",
      "resources",
    ]),
    window: z.enum(["1h", "6h", "24h", "7d"]).default("1h"),
    ...paging,
    query: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

// Logs and health evidence are untrusted text. Drop entire sensitive lines.
export function sanitize(text: string) {
  if (
    /authorization|session|password|passwd|secret|private.key|api.?key|cookie|token|bearer|credential|oauth|[?&]code=|sk-proj-|gh[pousr]_|:\/\/[^\s/]+@|[a-zA-Z0-9_=-]{48,}/i.test(
      text,
    )
  )
    return "[redacted]";
  return text.slice(0, 650);
}
function safeEvidence(data: unknown): unknown {
  if (typeof data === "string") return sanitize(data);
  if (Array.isArray(data)) return data.map(safeEvidence);
  if (data && typeof data === "object")
    return Object.fromEntries(
      Object.entries(data)
        .filter(
          ([key]) =>
            !/(rawStatus|secret|token|password|credential|cookie|authorization|api.?key)/i.test(
              key,
            ),
        )
        .map(([key, v]) => [key, safeEvidence(v)]),
    );
  return data;
}
async function homelab(raw: unknown) {
  const input = scope.parse(raw);
  const { view } = input;
  const snapshot =
    view === "overview"
      ? await lab.loadHomelabOverview()
      : view === "services"
        ? await lab.loadServiceSnapshot()
        : view === "deployments"
          ? await lab.loadDeploymentSnapshot()
          : await lab.loadClusterSnapshotForWindow(input.window);
  const { data, status, observedAt, stale, sources, issues } = snapshot;
  const info = { view, status, observedAt, stale, sources, issues: issues.slice(0, 10) };
  if (!data) return safeEvidence({ ...info, data: null });
  const selected =
    view === "overview" ? data : Reflect.get(data, view === "deployments" ? "applications" : view);
  if (!Array.isArray(selected)) return safeEvidence({ ...info, data: selected });
  const rows = selected
    .map(safeEvidence)
    .filter(
      (row) =>
        !input.query || JSON.stringify(row).toLowerCase().includes(input.query.toLowerCase()),
    );
  return { ...(safeEvidence(info) as Record<string, unknown>), ...page(rows, input) };
}

async function logs(raw: unknown) {
  const { namespace, pod, container, since, limit } = lab.PodDetailInputSchema.extend({
    container: z.string().min(1).max(63),
    since: z.string().max(50).optional(),
    limit: z.number().int().min(1).max(100).default(30),
  }).parse(raw);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  const lines: string[] = [];
  let cursor: string | undefined;
  let budget = 128 * 1024;
  try {
    const query = new URLSearchParams({ container, ...(since ? { since } : {}) });
    const response = await proxyPodLogs(
      new Request("http://internal/?" + query, { signal: controller.signal }),
      namespace,
      pod,
    );
    if (!response.ok || !response.body) throw new Error("Log stream unavailable");
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    try {
      while (budget > 0 && lines.length < limit) {
        const { value, done } = await reader.read();
        if (done) break;
        budget -= value.length;
        buffer += decoder.decode(value, { stream: true });
        const records = buffer.split("\n");
        buffer = records.pop() ?? "";
        for (const record of records) {
          if (!record.startsWith("data:")) continue;
          const item = JSON.parse(record.slice(5));
          if (typeof item.message === "string") throw new Error("Log stream unavailable");
          if (typeof item.line !== "string") continue;
          lines.push(sanitize(item.line));
          cursor = typeof item.cursor === "string" ? item.cursor : undefined;
          if (lines.length === limit) break;
        }
      }
    } catch (error) {
      if (!controller.signal.aborted) throw error;
    } finally {
      void reader.cancel().catch(() => {});
    }
    return { lines, cursor, partial: true };
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export const operations = {
  homelab,
  async pod(raw: unknown) {
    return safeEvidence(await lab.loadPodDetail(lab.PodDetailInputSchema.parse(raw)));
  },
  logs,
  async pc(raw: unknown) {
    z.object({}).strict().parse(raw);
    return pcSnapshot.parse(await bridge({ action: "status" }));
  },
  async prepare_power(raw: unknown) {
    const { action } = z
      .object({ action: z.enum(["wake", "shutdown"]) })
      .strict()
      .parse(raw);
    const pc = status.parse(await bridge({ action: "status" }));
    const ticket = pc.ticket;
    if (!ticket || pc.state !== (action === "wake" ? "offline" : "online"))
      return { status: "unavailable", state: pc.state };
    const busy = pc.samples.at(-1)?.busy ?? null;
    const warning = action === "shutdown" && busy !== false;
    return prepare(
      {
        action,
        device: "lumilumi",
        state: pc.state,
        gpuBusy: busy,
        warning: warning
          ? "GPU activity is busy or unknown. Confirm possible interruption explicitly."
          : undefined,
      },
      async () => outcome.parse(await bridge({ action, ticket, ack: warning })),
      warning,
      40000,
    );
  },
};
