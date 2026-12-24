import { describe, expect, it, vi } from "vitest";
import { listChanged, listStream } from "./listChanges.server";

const url = "https://dashboard.test/api/list-changes";
describe("list change stream", () => {
  it("rejects cross-site requests and opaque origins", () => {
    for (const origin of ["https://other.test", "null"]) {
      expect(listStream(new Request(url, { headers: { origin } })).status).toBe(403);
    }
  });
  it("delivers only list names, handles a startup race and releases timers on disconnect", async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    try {
      const response = listStream(new Request(url, { signal: controller.signal }));
      expect(response.headers.get("Content-Type")).toBe("text/event-stream");
      const reader = response.body!.getReader();
      const read = async () => new TextDecoder().decode((await reader.read()).value);
      expect(await read()).toBe("data: ready\n\n");
      listChanged("buy-list");
      expect(await read()).toBe("data: buy-list\n\n");
      const second = listStream(new Request(url)).body!.getReader();
      await second.read();
      expect(new TextDecoder().decode((await second.read()).value)).toBe("data: buy-list\n\n");
      await second.cancel();
      vi.advanceTimersByTime(20_000);
      expect(await read()).toBe("data: ping\n\n");
      controller.abort();
      expect((await reader.read()).done).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      controller.abort();
      vi.useRealTimers();
    }
  });
});
