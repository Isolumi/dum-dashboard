import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { reconnect } from "./codex";

const site = "https://doh.lumilumi.xyz";
const session = "a".repeat(64);
function request(headers: Record<string, string> = {}, method = "POST") {
  return new Request(site + "/api/homelab/codex", {
    method,
    headers: {
      Origin: site,
      "Sec-Fetch-Site": "same-origin",
      "X-Reconnect-Session": session,
      "X-Reconnect-Action": "start",
      Cookie: "private",
      ...headers,
    },
  });
}
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn());
});
afterEach(() => {
  vi.unstubAllGlobals();
});

it("rejects foreign origins, other actions, bad handles, and GET without contacting Uwumi", async () => {
  for (const input of [
    request({ Origin: "https://example.com" }),
    request({ "Sec-Fetch-Site": "cross-site" }),
    request({ "X-Reconnect-Session": "x" }),
    request({ "X-Reconnect-Action": "logout" }),
    request({}, "GET"),
  ]) {
    expect((await reconnect(input)).status).toBe(403);
  }
  expect(fetch).not.toHaveBeenCalled();
});

it("exposes only the short code and state and never forwards browser cookies", async () => {
  vi.mocked(fetch).mockResolvedValue(
    Response.json({ state: "waiting", code: "TEST-ONLY", unexpected: "private" }),
  );
  const response = await reconnect(request());
  expect(fetch).toHaveBeenCalledWith(
    "http://codex-reconnect.uwumi.svc.cluster.local:8798/start",
    expect.objectContaining({ headers: { "X-Reconnect-Session": session }, redirect: "error" }),
  );
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(await response.json()).toEqual({ state: "waiting", code: "TEST-ONLY" });
});

it("does not disclose a code after connection or leak upstream errors", async () => {
  vi.mocked(fetch)
    .mockResolvedValueOnce(Response.json({ state: "connected", code: "TEST-ONLY" }))
    .mockResolvedValueOnce(Response.json({ state: "waiting", code: "bad value" }))
    .mockRejectedValueOnce(new Error("private details"));
  const req = request({ "X-Reconnect-Action": "status" });
  expect(await (await reconnect(req)).json()).toEqual({ state: "connected" });
  expect(fetch).toHaveBeenCalledWith(
    "http://codex-reconnect.uwumi.svc.cluster.local:8798/status",
    expect.anything(),
  );
  for (let i = 0; i < 2; i++) {
    const response = await reconnect(req);
    expect(response.status).toBe(503);
    expect(await response.text()).toBe("");
  }
});
