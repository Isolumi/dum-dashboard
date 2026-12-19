import { useEffect, useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  ShoppingBasket,
  ShoppingBag,
  Utensils,
  TrainFront,
  Repeat2,
  Ticket,
  Ellipsis,
  House,
  HeartPulse,
  Receipt,
  Plane,
  Laptop,
  GraduationCap,
  type LucideIcon,
} from "lucide-react";
import type { SpendingView } from "./-model";
import "./-spending.css";

const icons: Array<[RegExp, LucideIcon]> = [
  [/grocer|supermarket/i, ShoppingBasket],
  [/food|dining|restaurant|coffee|meal/i, Utensils],
  [/transport|car |transit|fuel/i, TrainFront],
  [/subscription|recurring/i, Repeat2],
  [/shop|clothes|retail/i, ShoppingBag],
  [/entertain|music|event/i, Ticket],
  [/home|rent|hous/i, House],
  [/health|medical|fitness/i, HeartPulse],
  [/travel|flight/i, Plane],
  [/software|tech|electronic/i, Laptop],
  [/education|school/i, GraduationCap],
  [/^other/i, Ellipsis],
];
export function IconBox({ cat, category }: { cat: number; category: string }) {
  const Icon = icons.find(([pattern]) => pattern.test(category))?.[1] ?? Receipt;
  return (
    <span className={"ibox c" + cat}>
      <Icon size={16} aria-hidden />
    </span>
  );
}

export function Compare({ m }: { m: SpendingView }) {
  const { prev } = m;
  const change = m.total - prev.total;
  const Icon = change < 0 ? ArrowDownRight : ArrowUpRight;
  const period = m.current
    ? prev.short + " 1" + (prev.days === 1 ? "" : "–" + prev.days)
    : prev.name;
  if (prev.total <= 0)
    return (
      <div className="compare">
        {m.money(prev.total)} in {period}
      </div>
    );
  return (
    <div className="compare">
      {change === 0 ? (
        "No change"
      ) : (
        <span className={change < 0 ? "down" : "up"}>
          <Icon size={15} aria-hidden />
          <span className="sr-only">{change < 0 ? "Down" : "Up"}</span>
          {Math.abs((100 * change) / prev.total).toFixed(1)}%
        </span>
      )}
      <span>vs {period}</span>
    </div>
  );
}
export function Chart({ m, small = false }: { m: SpendingView; small?: boolean }) {
  const [at, setAt] = useState<number | null>(null);
  const { prev, money } = m;
  const mobile = usePhone();
  const w = small ? 158 : mobile ? 290 : 560,
    h = small ? 64 : mobile ? 146 : 166;
  const baseline = small ? h - 2 : h - 24,
    left = small ? 2 : 41,
    right = w - (small ? 6 : 14);
  const days = small ? m.days : Math.max(m.days, prev.days);
  const prior = prev.totals;
  const max = Math.max(1, ...m.totals, ...(small ? [] : prior));
  const min = Math.min(0, ...m.totals, ...(small ? [] : prior));
  const unit = max - min > 90000 ? 10000 : max - min > 9000 ? 1000 : 100;
  const step = Math.ceil((max - min) / 3 / unit) * unit;
  const x = (i: number) => left + (right - left) * (days === 1 ? 0.5 : i / (days - 1));
  const y = (v: number) =>
    baseline - ((v - min) / (small ? max - min : step * 3)) * (baseline - 10);
  const path = (arr: number[]) => arr.map((v, i) => (i ? "L" : "M") + x(i) + "," + y(v)).join("");
  const id = small ? "smFill" : "lgFill";
  const active = Math.min(at ?? m.days - 1, days - 1);
  const stops = [
    ...new Set(Array.from({ length: 5 }, (_, i) => 1 + Math.floor(((days - 1) * i) / 4))),
  ];
  const otherIndex = Math.min(active, prev.days - 1);
  const currentIndex = Math.min(active, m.days - 1);
  const axis = new Intl.NumberFormat("en-CA", {
    style: "currency",
    currency: m.currency,
    notation: "compact",
    maximumFractionDigits: 1,
  });
  function point(e: React.PointerEvent<SVGSVGElement>) {
    if (small) return;
    const r = e.currentTarget.getBoundingClientRect();
    const fraction = (((e.clientX - r.left) / r.width) * w - left) / (right - left);
    setAt(Math.min(days - 1, Math.max(0, Math.round(fraction * (days - 1)))));
  }
  return (
    <div className={small ? "mini" : "chart"} onPointerLeave={() => setAt(null)}>
      <svg
        viewBox={"0 0 " + w + " " + h}
        width="100%"
        role="img"
        aria-label={"Cumulative spending through " + m.short + " " + m.days + ", " + money(m.total)}
        tabIndex={small ? undefined : 0}
        onKeyDown={(e) => {
          if (small) return;
          if (e.key === "Escape") setAt(null);
          if (["ArrowLeft", "ArrowRight"].includes(e.key)) {
            e.preventDefault();
            setAt(Math.max(0, Math.min(days - 1, active + (e.key === "ArrowLeft" ? -1 : 1))));
          }
        }}
        onBlur={() => setAt(null)}
        onPointerMove={point}
        onPointerDown={point}
      >
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--primary)" stopOpacity=".27" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity=".012" />
          </linearGradient>
        </defs>
        {!small &&
          [0, 1, 2, 3].map((n) => (
            <g key={n}>
              <path
                d={"M" + left + "," + y(min + step * n) + " H" + right}
                stroke="var(--border)"
                strokeWidth=".75"
                strokeDasharray={n ? "3 4" : undefined}
              />
              <text x={left - 9} y={y(min + step * n) + 3} textAnchor="end">
                {axis.format((min + step * n) / 100)}
              </text>
            </g>
          ))}
        {!small &&
          stops.map((d, i) => (
            <text
              key={d}
              x={x(d - 1)}
              y={h - 4}
              textAnchor={i === 0 ? "start" : i === stops.length - 1 ? "end" : "middle"}
            >
              {m.short} {d}
            </text>
          ))}
        <path
          d={path(m.totals) + " L" + x(m.days - 1) + "," + baseline + " H" + x(0) + " Z"}
          fill={"url(#" + id + ")"}
        />
        {!small && (
          <path
            d={path(prior)}
            stroke="var(--previous)"
            strokeWidth="1.55"
            strokeDasharray="4 5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          />
        )}
        <path
          d={path(m.totals)}
          stroke="var(--primary)"
          strokeWidth={small ? 2 : 2.6}
          strokeLinecap="round"
          strokeLinejoin="round"
          fill="none"
        />
        {at != null && (
          <path
            d={"M" + x(active) + " 4 V" + baseline}
            stroke="var(--muted-foreground)"
            strokeDasharray="3 3"
          />
        )}
        <circle
          cx={x(currentIndex)}
          cy={y(m.totals[currentIndex])}
          r={small ? 5 : 8}
          fill="var(--primary)"
          opacity=".18"
        />
        <circle
          cx={x(currentIndex)}
          cy={y(m.totals[currentIndex])}
          r={small ? 2.7 : 4}
          fill="var(--primary)"
          stroke="var(--card)"
          strokeWidth={small ? 0 : 1.3}
        />
      </svg>
      {at != null && (
        <div
          className="tip"
          aria-live="polite"
          style={{
            [active < days / 2 ? "left" : "right"]:
              (active < days / 2 ? x(active) / w : 1 - x(active) / w) * 100 + 2 + "%",
          }}
        >
          <b>Spent by date</b>
          <div>
            {m.short} {currentIndex + 1}
            <strong>{money(m.totals[currentIndex])}</strong>
          </div>
          <div>
            {prev.short} {Math.min(active + 1, prev.days)}
            <span>{money(prior[otherIndex])}</span>
          </div>
        </div>
      )}
    </div>
  );
}
function usePhone() {
  const [phone, set] = useState(false);
  useEffect(() => {
    const watch = () => set(innerWidth < 720);
    watch();
    addEventListener("resize", watch);
    return () => removeEventListener("resize", watch);
  }, []);
  return phone;
}
