import { createFileRoute } from "@tanstack/react-router";
import { tools } from "#/tools/registry";

import { PcCard } from "#/pc/PcCard";

export const Route = createFileRoute("/_layout/")({
  loader: loadToolData,
  errorComponent: OverviewError,
  component: OverviewPage,
});

function loadToolData(): Record<string, unknown> {
  return {};
}

function OverviewError() {
  return (
    <main className="@container mx-auto w-full max-w-[88rem] p-3 sm:p-5 xl:p-7">
      <h1 className="sr-only">Overview</h1>
      <p className="text-sm text-destructive">Could not load overview. Refresh to try again.</p>
    </main>
  );
}

function OverviewPage() {
  const data = Route.useLoaderData();
  const schedule = ["calendar", "monies"];
  const lists = ["buy-list", "jobs"];
  const extras = tools
    .map((t) => t.id)
    .filter(
      (id) => ![...schedule, ...lists, "todos", "spending", "cameras", "homelab"].includes(id),
    );
  const renderCards = (ids: string[]) =>
    ids.map((id) => {
      const tool = tools.find((t) => t.id === id);
      return tool && <tool.BentoCard key={id} tool={tool} data={data[id]} />;
    });
  return (
    <main className="@container/overview mx-auto w-full max-w-[106rem] p-3 sm:px-6 sm:py-5">
      <h1 className="sr-only">Overview</h1>
      <div className="overview-grid">
        {renderCards(["todos"])}
        <div className="overview-schedule">{renderCards(schedule)}</div>
        <PcCard>{renderCards(["homelab"])}</PcCard>
        <div className="overview-lists">{renderCards(lists)}</div>
        {renderCards(["spending", ...extras, "cameras"])}
      </div>
    </main>
  );
}
