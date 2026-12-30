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
  const primary = ["todos", "monies", "jobs"];
  const agenda = ["calendar", "buy-list"];
  const side = tools
    .map((t) => t.id)
    .filter((id) => ![...primary, ...agenda, "cameras", "homelab"].includes(id));
  const renderCards = (ids: string[]) =>
    ids.map((id) => {
      const tool = tools.find((t) => t.id === id);
      return tool && <tool.BentoCard key={id} tool={tool} data={data[id]} />;
    });
  return (
    <main className="@container mx-auto w-full max-w-[106rem] p-3 sm:px-6 sm:py-5">
      <h1 className="sr-only">Overview</h1>
      <div className="overview-grid grid grid-cols-[minmax(0,1fr)] items-start gap-3.5 @[45rem]:grid-cols-2 @[67rem]:grid-cols-[minmax(0,1.08fr)_minmax(0,1fr)_minmax(0,0.93fr)]">
        <div className="contents min-w-0 grid-cols-1 items-start gap-3.5 @[45rem]:grid">
          {renderCards(primary)}
        </div>
        <div className="contents min-w-0 grid-cols-1 items-start gap-3.5 @[45rem]:grid">
          {renderCards(agenda)}
        </div>
        <div className="contents min-w-0 grid-cols-1 items-start gap-3.5 @[67rem]:grid">
          <PcCard>{renderCards(["homelab"])}</PcCard>
          {renderCards([...side, "cameras"])}
        </div>
      </div>
    </main>
  );
}
