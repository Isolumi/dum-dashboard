import type { ListTopic } from "./refreshPolicy";

// The dashboard runs one server process. Both the tool API and UI commit writes
// here. Share the hub across server bundles and never send row contents.
type Listener = (topic: ListTopic) => void;
type Hub = { listeners: Set<Listener>; latest: Map<ListTopic, number> };
const runtime = globalThis as typeof globalThis & { dumqListHub?: Hub };
const hub: Hub = (runtime.dumqListHub ??= { listeners: new Set(), latest: new Map() });

export function listChanged(topic: ListTopic) {
  hub.latest.set(topic, Date.now());
  for (const notify of hub.listeners) notify(topic);
}

export function listStream(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (
    (site && site !== "same-origin") ||
    (origin && (!URL.canParse(origin) || new URL(request.url).host !== new URL(origin).host))
  ) {
    return new Response(null, { status: 403 });
  }
  const encoder = new TextEncoder();
  let dispose: () => void;
  const stream = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        let closed = false;
        const send = (data: string) => {
          if (closed) return;
          // Disconnect slow readers rather than queueing indefinitely. Reopening
          // reconciles every subscribed list.
          if ((controller.desiredSize ?? 0) <= 0) return dispose();
          try {
            controller.enqueue(encoder.encode("data: " + data + "\n\n"));
          } catch {
            dispose();
          }
        };
        const heartbeat = setInterval(() => send("ping"), 20_000);
        dispose = () => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          hub.listeners.delete(send);
          request.signal.removeEventListener("abort", dispose);
          try {
            controller.close();
          } catch {
            /* Already cancelled. */
          }
        };
        if (request.signal.aborted) return dispose();
        request.signal.addEventListener("abort", dispose, { once: true });
        hub.listeners.add(send);
        send("ready");
        // Cover a write between starting initial reads and opening the stream.
        for (const [topic, at] of hub.latest) {
          if (Date.now() - at < 30_000) send(topic);
        }
      },
      cancel() {
        dispose();
      },
    },
    { highWaterMark: 32 },
  );
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
