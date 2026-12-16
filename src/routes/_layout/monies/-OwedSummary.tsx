import type { MoniesSummary } from "./-monies.types";

function formatSummaryCad(value: string): string {
  const decimalIndex = value.length - 3;
  const dollars = value.slice(0, decimalIndex);
  const cents = value.slice(decimalIndex + 1);
  return `$${dollars.replace(/\B(?=(\d{3})+(?!\d))/g, ",")}.${cents}`;
}

export function OwedSummary({
  summary,
  className = "",
}: {
  summary: MoniesSummary;
  className?: string;
}) {
  const settled = summary.amount === "0.00";
  const description = settled
    ? "Settled up"
    : `${summary.debtor!.name} owes ${summary.creditor!.name}`;

  return (
    <div
      className={`flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 ${className}`}
    >
      <p className="min-w-0 break-words text-sm text-muted-foreground">{description}</p>
      <p className="min-w-0 break-all text-xl font-semibold tracking-tight tabular-nums">
        {formatSummaryCad(summary.amount)}
      </p>
    </div>
  );
}
