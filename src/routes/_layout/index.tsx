import { createFileRoute } from "@tanstack/react-router";
import { tools } from "#/tools/registry";

const SIDE_TOOL_RANK: Record<string, number> = {
  spending: -1,
  monies: 0,
  jobs: 1,
  homelab: 2,
  cameras: Number.POSITIVE_INFINITY,
};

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
  const primaryTools = tools.filter(
    (tool) => tool.id === "todos" || tool.id === "calendar" || tool.id === "buy-list",
  );
  const sideTools = tools
    .filter((tool) => tool.id !== "todos" && tool.id !== "calendar" && tool.id !== "buy-list")
    .sort((left, right) => (SIDE_TOOL_RANK[left.id] ?? 2) - (SIDE_TOOL_RANK[right.id] ?? 2));
  const toolData = Route.useLoaderData();

  return (
    <main className="@container mx-auto w-full max-w-[88rem] p-3 sm:p-5 xl:p-7">
      <h1 className="sr-only">Overview</h1>
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 @[48rem]:grid-cols-[minmax(0,1.75fr)_minmax(18rem,1fr)] @[62rem]:gap-5">
        {primaryTools.length > 0 && (
          <div className="grid min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 @[62rem]:gap-5">
            {primaryTools.map((tool) => (
              <tool.BentoCard key={tool.id} tool={tool} data={toolData[tool.id]} />
            ))}
          </div>
        )}
        {sideTools.length > 0 && (
          <div className="contents min-w-0 grid-cols-[minmax(0,1fr)] items-start gap-4 @[48rem]:grid @[62rem]:gap-5">
            {sideTools.map((tool) => (
              <tool.BentoCard key={tool.id} tool={tool} data={toolData[tool.id]} />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
