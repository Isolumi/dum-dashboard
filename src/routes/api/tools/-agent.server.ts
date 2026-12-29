import { z } from "zod";
import { hasValidToolBearer, assertValidToolTokenConfig } from "#/lib/tool-api-auth";
import { requestHandoff, takeHandoff } from "#/lib/agent-handoff.server";
import { loadCalendarEvents } from "#/routes/_layout/calendar/-calendar.functions";
import { lists, uuid, paging, page, board } from "./-lists.server";
import { finish } from "./-pending.server";
import { finance } from "./-money.server";
import { operations } from "./-operations.server";

const actions = {
  ...lists,
  ...finance,
  ...operations,
  async overview(raw: unknown) {
    z.object({}).strict().parse(raw);
    const data = await board();
    const [jobs, buy] = await Promise.all([
      lists.list_jobs({ limit: 5 }),
      lists.buy_list({ limit: 5 }),
    ]);
    const head = (items: typeof data.today) => ({ total: items.length, items: items.slice(0, 5) });
    return {
      days: data.days,
      today: head(data.today),
      tomorrow: head(data.tomorrow),
      high: head(data.high),
      low: head(data.low),
      jobs,
      buy,
      pages: [
        "todos",
        "jobs",
        "buy-list",
        "monies",
        "spending",
        "calendar",
        "homelab",
        "cameras",
      ].map((path) => "https://doh.lumilumi.xyz/" + path),
    };
  },
  async calendar(raw: unknown) {
    const time = z.string().datetime({ offset: true });
    const input = z
      .object({ ...paging, from: time, to: time })
      .strict()
      .parse(raw);
    const length = Date.parse(input.to) - Date.parse(input.from);
    if (!(length > 0 && length <= 93 * 86400000)) return { status: "invalid_range" };
    const result = await loadCalendarEvents({
      time_min: new Date(input.from).toISOString(),
      time_max: new Date(input.to).toISOString(),
    });
    return {
      status: result.status,
      ...page(
        result.events.map(({ id, summary, start, end }) => ({ id, summary, start, end })),
        input,
      ),
      connect: "https://doh.lumilumi.xyz/calendar",
    };
  },
  async camera(raw: unknown) {
    const { snapshot } = z
      .object({ snapshot: z.boolean().default(false) })
      .strict()
      .parse(raw);
    return snapshot
      ? requestHandoff("camera")
      : { url: "https://doh.lumilumi.xyz/cameras", preview: "https://doh.lumilumi.xyz/" };
  },
  async reconnect_codex(raw: unknown) {
    z.object({}).strict().parse(raw);
    return requestHandoff("codex");
  },
  async handoff_result(raw: unknown) {
    return takeHandoff(z.object({ id: uuid }).strict().parse(raw).id);
  },
  async confirm_action(raw: unknown) {
    const { id, ack } = z
      .object({ id: uuid, ack: z.boolean().default(false) })
      .strict()
      .parse(raw);
    return finish(id, true, ack);
  },
  async cancel_action(raw: unknown) {
    return finish(z.object({ id: uuid }).strict().parse(raw).id, false, false);
  },
};
function json(body: unknown, status = 200) {
  const data = JSON.stringify(body);
  if (Buffer.byteLength(data) > 550000) return jsonError();
  return new Response(data, {
    status,
    headers: { "Cache-Control": "private, no-store", "Content-Type": "application/json" },
  });
}
function jsonError() {
  return Response.json(
    { error: "request_failed" },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

export async function handleAgent(request: Request, token: string): Promise<Response> {
  assertValidToolTokenConfig(token);
  if (!hasValidToolBearer(request, token)) return json({ error: "unauthorized" }, 401);
  if (
    request.method !== "POST" ||
    request.headers.has("origin") ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  )
    return json({ error: "invalid_request" }, 400);
  try {
    const reader = request.body?.getReader();
    if (!reader) return json({ error: "invalid_request" }, 400);
    const decoder = new TextDecoder();
    let body = "",
      size = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 16384) {
        void reader.cancel().catch(() => {});
        return json({ error: "too_large" }, 413);
      }
      body += decoder.decode(value, { stream: true });
    }
    body += decoder.decode();
    const { action, input } = z
      .object({ action: z.string(), input: z.record(z.unknown()) })
      .strict()
      .parse(JSON.parse(body));
    if (!Object.hasOwn(actions, action)) return json({ error: "unknown_action" }, 400);
    const result = await actions[action as keyof typeof actions](input);
    return json({ result });
  } catch (error) {
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return json({ error: "invalid_request" }, 400);
    return jsonError();
  }
}
