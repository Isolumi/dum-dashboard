import { createFileRoute } from "@tanstack/react-router";
import { createServerOnlyFn } from "@tanstack/react-start";
import { z } from "zod";

const status = z.union([
  z.object({
    state: z.literal("waiting"),
    code: z.string().regex(/^[A-Z0-9]{4,6}-?[A-Z0-9]{4,6}$/),
  }),
  z.object({
    state: z.enum(["starting", "connected", "expired", "wrong_account", "busy", "failed"]),
  }),
]);
export type ReconnectStatus = z.infer<typeof status>;

export const reconnect = createServerOnlyFn(async (request: Request): Promise<Response> => {
  const headers = { "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" };
  const session = request.headers.get("X-Reconnect-Session") ?? "";
  const action = request.headers.get("X-Reconnect-Action");
  if (
    request.method !== "POST" ||
    request.headers.get("origin") !== "https://doh.lumilumi.xyz" ||
    request.headers.get("sec-fetch-site") !== "same-origin" ||
    (action !== "start" && action !== "status") ||
    !/^[0-9a-f]{64}$/.test(session)
  ) {
    return new Response(null, { status: 403, headers });
  }

  try {
    const upstream = await fetch("http://codex-reconnect.uwumi.svc.cluster.local:8798/" + action, {
      method: "POST",
      redirect: "error",
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
      headers: { "X-Reconnect-Session": session },
    });
    if (upstream.ok) {
      const result = status.safeParse(await upstream.json());
      if (result.success) return Response.json(result.data, { headers });
    }
  } catch {
    // Never relay provider errors or credentials to the browser.
  }
  return new Response(null, { status: 503, headers });
});

export const Route = createFileRoute("/api/homelab/codex")({
  server: { handlers: { POST: ({ request }) => reconnect(request) } },
});
