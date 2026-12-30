import { createConnection } from "node:net";
import { streamStatus } from "./contract";

export function pcStream(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if (
    (site && site !== "same-origin") ||
    (origin && (!URL.canParse(origin) || new URL(request.url).host !== new URL(origin).host))
  ) {
    return new Response(null, { status: 403 });
  }
  const encoder = new TextEncoder();
  let close: () => void;
  const body = new ReadableStream<Uint8Array>(
    {
      start(controller) {
        const socket = createConnection("/run/dumq-pc/bridge.sock");
        let pending = "";
        close = () => {
          request.signal.removeEventListener("abort", close);
          socket.destroy();
          try {
            controller.close();
          } catch {
            /* Already canceled. */
          }
        };
        socket.once("error", close);
        socket.once("end", close);
        if (request.signal.aborted) return close();
        request.signal.addEventListener("abort", close, { once: true });
        socket.setTimeout(18000, close);
        socket.once("connect", () => socket.write('{"action":"watch"}\n'));
        socket.setEncoding("utf8");
        socket.on("data", (chunk) => {
          pending += chunk;
          if (pending.length > 131072) return close();
          let end;
          while ((end = pending.indexOf("\n")) >= 0) {
            if ((controller.desiredSize ?? 0) <= 0) return close();
            try {
              const data = streamStatus.parse(JSON.parse(pending.slice(0, end)));
              controller.enqueue(encoder.encode("data: " + JSON.stringify(data) + "\n\n"));
            } catch {
              return close();
            }
            pending = pending.slice(end + 1);
          }
        });
      },
      cancel() {
        close();
      },
    },
    { highWaterMark: 8 },
  );
  return new Response(body, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
