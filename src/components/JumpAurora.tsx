import { useEffect, useId, useRef } from "react";

const strands = [
  {
    from: "M0 30 C58 7 74 47 151 23 S239 49 309 26 Q342 15 400 27",
    to: "M0 31 C70 45 87 7 151 29 S255 9 309 27 Q358 40 400 23",
    duration: "7.8s",
    width: 1.3,
    opacity: 0.92,
  },
  {
    from: "M0 28 C55 46 98 9 170 29 S244 8 321 27 Q360 39 400 24",
    to: "M0 24 C46 8 118 47 170 26 S249 48 321 26 Q373 15 400 23",
    duration: "5.9s",
    width: 1.2,
    opacity: 0.6,
  },
  {
    from: "M0 27 C57 32 71 24 141 28 S259 27 356 23 Q377 21 400 29",
    to: "M0 26 C70 43 88 14 141 26 S262 19 356 26 Q377 32 400 25",
    duration: "4.3s",
    width: 1,
    opacity: 0.4,
  },
];

export function JumpAurora() {
  const gradient = useId();
  const ref = useRef<SVGSVGElement>(null);
  useEffect(() => {
    const svg = ref.current;
    if (!svg?.pauseAnimations) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      if (document.hidden || reduced.matches) svg.pauseAnimations();
      else svg.unpauseAnimations();
    };
    sync();
    reduced.addEventListener("change", sync);
    document.addEventListener("visibilitychange", sync);
    return () => {
      reduced.removeEventListener("change", sync);
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);

  return (
    <svg
      ref={ref}
      className="jump-aurora"
      aria-hidden="true"
      viewBox="0 0 400 50"
      preserveAspectRatio="none"
      fill="none"
    >
      <defs>
        <linearGradient id={gradient}>
          <stop stopColor="var(--primary)" stopOpacity="0" />
          <stop offset=".28" stopColor="var(--primary)" />
          <stop offset=".51" stopColor="rgb(var(--aurora-thread))" />
          <stop offset=".67" stopColor="rgb(var(--aurora-bloom))" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {strands.map(({ from, to, duration, width, opacity }) => (
        <path
          key={from}
          d={from}
          opacity={opacity}
          stroke={`url(#${gradient})`}
          strokeWidth={width}
        >
          <animate
            attributeName="d"
            values={`${from};${to};${from}`}
            dur={duration}
            calcMode="spline"
            keySplines=".42 0 .58 1;.42 0 .58 1"
            repeatCount="indefinite"
          />
        </path>
      ))}
    </svg>
  );
}
