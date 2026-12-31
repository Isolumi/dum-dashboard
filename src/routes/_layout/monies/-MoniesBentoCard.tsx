import { WalletCards, ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLastGood } from "#/hooks/useLastGood";
import { usePollingRefresh } from "#/hooks/usePollingRefresh";
import { externalCheckMs } from "#/lib/refreshPolicy";
import { savedBalance } from "./-responseSchemas";

import { Skeleton } from "#/components/ui/skeleton";
import { getMoniesExpenses, getMoniesSummary } from "#/routes/monies/monies.functions";
import type { ToolEntry } from "#/tools/registry";
import { OwedSummary } from "./-OwedSummary";
import type { MoniesExpense, MoniesSummary } from "./-monies.types";

const REFRESH_INTERVAL_MS = externalCheckMs;
const MAX_EXPENSES = 3;

const currencyFormatter = new Intl.NumberFormat("en-CA", {
  style: "currency",
  currency: "CAD",
});

type BentoStatus = "loading" | "ready" | "error";

function formatCurrency(value: string | null): string {
  return value === null ? "—" : currencyFormatter.format(Number(value));
}

export function MoniesBentoCard({ tool: _tool, data: _data }: { tool: ToolEntry; data: unknown }) {
  const [expenses, setExpenses] = useState<MoniesExpense[]>([]);
  const [summary, setSummary] = useState<MoniesSummary | null>(null);
  const [status, setStatus] = useState<BentoStatus>("loading");

  const sequence = useRef(0);
  const cache = useLastGood("Monies", "balance", savedBalance, (data) => {
    setExpenses(data.expenses);
    setSummary(data.summary);
    setStatus("ready");
  });
  const load = useCallback(async () => {
    const request = ++sequence.current;
    try {
      const [page, freshSummary] = await cache.read(
        Promise.all([
          getMoniesExpenses({ data: { page: 1, pageSize: MAX_EXPENSES } }),
          getMoniesSummary(),
        ]),
      );
      if (request !== sequence.current) return;
      const rows = page.items.slice(0, MAX_EXPENSES);
      cache.save({ expenses: rows, summary: freshSummary });
      setExpenses(rows);
      setSummary(freshSummary);
      setStatus("ready");
    } catch {
      if (request !== sequence.current) return;
      cache.fail();
      setStatus(cache.hasData() ? "ready" : "error");
    }
  }, [cache]);
  useEffect(() => {
    void load();
    return () => {
      sequence.current += 1;
    };
  }, [load]);
  usePollingRefresh(load, REFRESH_INTERVAL_MS, { skipWhilePending: true });

  return (
    <section
      aria-label="Monies"
      className="overview-monies rounded-lg border border-border bg-card"
    >
      <Link
        to="/monies"
        aria-label="Open Monies tool"
        className="block rounded-lg transition-colors duration-150 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
      >
        <div className="p-4">
          <div className="mb-1 flex items-center gap-2 text-sm font-semibold">
            <WalletCards className="size-4 text-primary" aria-hidden />
            Monies
            <span className="ml-auto text-xs font-normal text-muted-foreground">CAD</span>
            <ChevronRight aria-hidden className="size-4 text-muted-foreground" />
          </div>
          {status === "loading" ? (
            <div role="status" aria-label="Loading Monies entries" className="flex flex-col gap-2">
              <span className="sr-only">Loading Monies entries</span>
              {Array.from({ length: 1 }).map((_, index) => (
                <div key={index} className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <Skeleton className="h-4 min-w-0 motion-reduce:animate-none" />
                  <Skeleton className="h-4 w-20 motion-reduce:animate-none" />
                </div>
              ))}
            </div>
          ) : null}

          {status === "error" ? (
            <p className="text-xs text-muted-foreground">Could not load entries.</p>
          ) : null}

          {status === "ready" && summary ? <OwedSummary summary={summary} /> : null}
        </div>
      </Link>
      <details className="px-4 pb-3 -mt-1 text-xs text-muted-foreground">
        <summary className="cursor-pointer hover:text-primary">Recent entries</summary>
        {status === "ready" && expenses.length === 0 ? (
          <p className="text-xs text-muted-foreground">No active entries.</p>
        ) : null}

        {status === "ready" && expenses.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {expenses.map((expense) => (
              <li
                key={expense.id}
                className="flex min-w-0 flex-col gap-0.5 border-b border-border/40 py-1.5 last:border-0"
              >
                <p className="min-w-0 break-words text-sm leading-5 font-medium text-foreground">
                  {expense.item}
                </p>
                <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
                  {formatCurrency(expense.owedAmount)}
                </span>
                <span className="min-w-0 break-words text-xs text-muted-foreground">
                  {expense.debtor
                    ? `${expense.debtor.name} owes ${expense.payer.name}`
                    : "Direction unavailable"}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </details>
    </section>
  );
}
