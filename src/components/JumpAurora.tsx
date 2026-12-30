import { memo, useEffect, useId, useRef } from "react";

// One continuous path per strand, including the portion seen through the glass.
const strands = [
  [
    "M0 19 C85 35 137 1 229 12 S353 34 443 19 S599 4 740 22",
    "M0 15 C103 -2 121 30 218 23 S344 2 437 12 S576 35 740 14",
    "M0 22 C67 4 166 21 237 15 S330 3 442 22 S620 6 740 19",
  ],
  [
    "M0 20 C72 1 164 33 229 24 S336 1 429 15 S566 31 740 13",
    "M0 19 C100 37 145 3 238 12 S355 29 453 21 S610 3 740 24",
    "M0 14 C105 26 126 5 227 9 S313 31 425 17 S578 28 740 19",
  ],
  [
    "M0 16 C98 30 130 12 212 19 S375 23 451 11 S608 27 740 17",
    "M0 21 C65 10 168 27 228 17 S307 4 441 25 S615 6 740 21",
    "M0 17 C83 1 131 34 221 23 S321 9 446 18 S563 6 740 16",
  ],
];

// Deterministic positions keep the server render and hydration identical.
const stars = Array.from({ length: 40 }, (_, i) => ({
  x: 72 + Math.round(((13 * i + Math.sin(36 * i) * 4) % 104) * 100) / 100,
  y: Math.round((9 - (i % 3)) * Math.sin(i * 52.62) * 100) / 100,
  size: i % 6 === 0 ? 1.15 : 0.7,
}));

function Drift({
  attribute,
  values,
  delay,
  duration = 8,
}: {
  attribute: string;
  values: (string | number)[];
  delay: number;
  duration?: number;
}) {
  return (
    <animate
      attributeName={attribute}
      values={[...values, values[0]].join(";")}
      begin={`-${delay}s`}
      dur={`${duration}s`}
      calcMode="spline"
      keySplines={values.map(() => ".42 0 .58 1").join(";")}
      repeatCount="indefinite"
    />
  );
}

function Strands() {
  const gradient = useId();
  return (
    <svg className="jump-strands" viewBox="0 0 740 36" preserveAspectRatio="none" fill="none">
      <defs>
        <linearGradient id={gradient}>
          <stop stopColor="var(--primary)" stopOpacity="0" />
          <stop offset=".19" stopColor="var(--primary)" />
          <stop offset=".51" stopColor="rgb(var(--aurora-silk))" />
          <stop offset=".81" stopColor="rgb(var(--aurora-bloom))" />
          <stop offset="1" stopColor="var(--primary)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {strands.map((frames, i) => (
        <path
          key={frames[0]}
          d={frames[0]}
          stroke={`url(#${gradient})`}
          strokeWidth={1.2 - 0.16 * i}
          opacity={0.93 - i * 0.23}
        >
          <Drift attribute="d" values={frames} delay={i * 0.65} />
        </path>
      ))}
    </svg>
  );
}

export const JumpAurora = memo(function JumpAurora() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layers = ref.current?.querySelectorAll("svg");
    if (!layers?.[0]?.pauseAnimations) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => {
      layers.forEach((svg) => {
        if (document.hidden || reduced.matches) svg.pauseAnimations();
        else svg.unpauseAnimations();
      });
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
    <div ref={ref} className="jump-aurora" aria-hidden="true">
      <Strands />
      <svg className="jump-dust" viewBox="0 0 216 34" preserveAspectRatio="none">
        {stars.map(({ x, y, size }, i) => (
          <ellipse
            key={x}
            cx={x}
            cy={17 + y}
            rx={size * 0.6}
            ry={size}
            fill={i % 3 ? "rgb(var(--aurora-silk))" : "rgb(var(--aurora-thread))"}
          >
            <Drift attribute="cx" values={[x - 9, x + 7]} delay={i * 0.18} />
            <Drift
              attribute="cy"
              values={[17 + y, 17 - y / 3]}
              delay={i % 5}
              duration={i % 3 ? 8 : 4}
            />
            <Drift attribute="opacity" values={[0.05, 1]} delay={i * 0.31} duration={4} />
          </ellipse>
        ))}
      </svg>
    </div>
  );
});
