import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SidebarAurora } from "./SidebarAurora";
import { trailingBend } from "./aurora";

const paint = vi.hoisted(() => vi.fn());
vi.mock("./aurora", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./aurora")>()),
  createAuroraRenderer: () => paint,
}));

const queued = new Map<number, FrameRequestCallback>();
let handle = 0;
let motion: EventTarget & { matches: boolean };
const animate = vi.fn(() => ({ cancel: vi.fn() }));

beforeEach(() => {
  motion = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal("matchMedia", () => motion);
  class Observer {
    observe() {}
    disconnect() {}
  }
  vi.stubGlobal("ResizeObserver", Observer);
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => {
    queued.set(++handle, cb);
    return handle;
  });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => queued.delete(id));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as CanvasRenderingContext2D,
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    function (this: HTMLElement) {
      return new DOMRect(0, Number(this.dataset.y ?? 0), 120, 40);
    },
  );
});
afterEach(() => {
  cleanup();
  queued.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function board(next = false) {
  return (
    <nav>
      <SidebarAurora />
      <a data-y="21" href="/" aria-current={next ? undefined : "page"}>
        <span>Overview</span>
      </a>
      <a data-y="91" href="/todos" aria-current={next ? "page" : undefined}>
        <span>Todos</span>
      </a>
    </nav>
  );
}

it("keeps one animation loop when the selected page changes and cancels it on unmount", async () => {
  const { container, rerender, unmount } = render(board());
  const canvas = container.querySelector("canvas")!;
  Object.defineProperty(canvas, "animate", { value: animate });
  expect(queued.size).toBe(1);
  rerender(board(true));
  await waitFor(() => expect(animate).toHaveBeenCalledOnce());
  expect(canvas.style.transform).toBe("translateY(70px)");
  expect(queued.size).toBe(1);
  unmount();
  expect(queued.size).toBe(0);
});

it("renders a stationary highlight for reduced motion and responds to preference changes", async () => {
  motion.matches = true;
  const { container, rerender } = render(board());
  expect(paint).toHaveBeenCalledWith(0, 0);
  expect(queued.size).toBe(0);
  rerender(board(true));
  await waitFor(() =>
    expect(container.querySelector("canvas")!.style.transform).toBe("translateY(70px)"),
  );
  expect(queued.size).toBe(0);
  motion.matches = false;
  motion.dispatchEvent(new Event("change"));
  expect(queued.size).toBe(1);
  motion.matches = true;
  motion.dispatchEvent(new Event("change"));
  expect(queued.size).toBe(0);
});

it("trails in the opposite direction on reverse navigation and settles", () => {
  expect(trailingBend(0, 1)).toBe(0);
  expect(trailingBend(180, 1)).toBeGreaterThan(0);
  expect(trailingBend(180, -1)).toBe(-trailingBend(180, 1));
  expect(trailingBend(740, 1)).toBe(0);
});
