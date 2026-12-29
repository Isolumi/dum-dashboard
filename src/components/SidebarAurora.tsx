import { useEffect, useRef } from "react";
import { createAuroraRenderer, HEIGHT, WIDTH, trailingBend } from "./aurora";

// Keep the canvas mounted across route changes, outside React's render loop.
export function SidebarAurora() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const nav = canvas?.closest("nav");
    if (!canvas || !nav || typeof ResizeObserver === "undefined") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const paint = createAuroraRenderer(ctx, getComputedStyle(canvas));
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    let frame = 0,
      last = 0,
      time = 0;
    let active: HTMLElement | null = null;
    let destination = 0;
    let travel: Animation | undefined;
    let shiftedAt = -Infinity,
      direction = 0;

    function tick(now: number) {
      // Full rate during the move, 30 fps for the slow idle drift.
      if (!last || now - last >= 32 || now - shiftedAt < 740) {
        if (last) time += Math.min(now - last, 64) / 1000;
        last = now;
        paint(time, trailingBend(now - shiftedAt, direction));
      }
      frame = requestAnimationFrame(tick);
    }
    function playback() {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      if (!active || !visible || document.hidden || reduced.matches) {
        travel?.cancel();
        shiftedAt = -Infinity;
        if (active && visible && !document.hidden) paint(time, 0);
        return;
      }
      frame = requestAnimationFrame(tick);
    }

    const place = () => {
      const link = nav.querySelector<HTMLElement>('a[aria-current="page"]');
      if (!link) {
        active = null;
        canvas.hidden = true;
        playback();
        return;
      }
      canvas.hidden = false;
      const box = canvas.parentElement!.getBoundingClientRect();
      const target = link.getBoundingClientRect();
      const y = target.top - box.top + (target.height - HEIGHT) / 2;
      const right = Math.max(
        ...Array.from(
          nav.querySelectorAll("a > span"),
          (label) => label.getBoundingClientRect().right,
        ),
      );
      const current = canvas.getBoundingClientRect();
      const fade = Math.max(0, right + 6 - current.left);
      canvas.style.maskImage =
        "linear-gradient(to right, transparent " + fade + "px, black " + (fade + 26) + "px)";
      if (link === active && y === destination) return;
      const from = current.top - box.top;
      travel?.cancel();
      destination = y;
      canvas.style.transform = "translateY(" + y + "px)";
      if (active && active !== link && visible && !document.hidden && !reduced.matches) {
        direction = Math.sign(from - y);
        shiftedAt = performance.now();
        travel = canvas.animate(
          [{ transform: "translateY(" + from + "px)" }, { transform: canvas.style.transform }],
          { duration: 390, easing: "cubic-bezier(.22,.78,.23,1)" },
        );
      }
      active = link;
      playback();
    };

    const changes = new MutationObserver(place);
    changes.observe(nav, { subtree: true, attributes: true, attributeFilter: ["aria-current"] });
    const resize = new ResizeObserver(place);
    resize.observe(nav);
    nav.querySelectorAll("a > span").forEach((label) => resize.observe(label));
    const viewport = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      playback();
    });
    viewport.observe(canvas);
    document.addEventListener("visibilitychange", playback);
    reduced.addEventListener("change", playback);
    place();
    return () => {
      cancelAnimationFrame(frame);
      travel?.cancel();
      changes.disconnect();
      resize.disconnect();
      viewport.disconnect();
      document.removeEventListener("visibilitychange", playback);
      reduced.removeEventListener("change", playback);
    };
  }, []);
  return (
    <div aria-hidden="true" className="pointer-events-none absolute -inset-3 -z-10 overflow-hidden">
      <canvas
        ref={ref}
        width={WIDTH * 2}
        height={HEIGHT * 2}
        className="absolute top-0 right-0 h-[82px] w-[min(74.25%,189px)] opacity-[0.84]"
      />
    </div>
  );
}
