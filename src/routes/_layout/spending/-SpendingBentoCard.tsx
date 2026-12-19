import { Link } from "@tanstack/react-router";
import { ChartNoAxesCombined, ChevronRight } from "lucide-react";
import { Skeleton } from "#/components/ui/skeleton";
import { Chart, IconBox, Compare } from "./-visuals";
import { useSpending } from "./-useSpending";

export function SpendingBentoCard() {
  const { view: m, failed } = useSpending();
  return (
    <div className="spending-scope order-first min-w-0">
      <Link
        to="/spending"
        aria-label="Open Spending"
        className="panel bento focus-visible:ring-2 focus-visible:ring-ring"
      >
        <h2 className="boxtitle">
          <ChartNoAxesCombined size={16} aria-hidden />
          Spending<span>{m && m.short + " · " + m.currency}</span>
          <ChevronRight size={15} aria-hidden />
        </h2>
        {m ? (
          <>
            <div className="spark">
              <div>
                <div className="number">{m.money(m.total)}</div>
                <Compare m={m} />
              </div>
              <Chart m={m} small />
            </div>
            <div className="recent">
              {m.items.slice(0, 3).map((t) => (
                <div className="recentrow" key={t.id}>
                  <IconBox cat={t.cat} category={t.category} />
                  <div>{t.name}</div>
                  <strong>{m.money(t.cents)}</strong>
                </div>
              ))}
              {!m.items.length && (
                <p className="text-muted-foreground">No spending recorded this month</p>
              )}
              {m.excluded > 0 && (
                <p className="text-xs text-muted-foreground">
                  Some amounts lack a {m.currency} conversion.
                </p>
              )}
            </div>
          </>
        ) : failed ? (
          <p className="mt-4 text-muted-foreground">Spending unavailable. Open to retry.</p>
        ) : (
          <Skeleton className="mt-4 h-44" aria-label="Loading spending" />
        )}
      </Link>
    </div>
  );
}
