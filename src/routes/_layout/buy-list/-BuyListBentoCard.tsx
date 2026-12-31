import { ShoppingBag, ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import type { ToolEntry } from "#/tools/registry";
import { BuyList } from "./-BuyList";
import { useBuyListController } from "./-useBuyListController";

export function BuyListBentoCard({ tool: _tool, data: _data }: { tool: ToolEntry; data: unknown }) {
  const controller = useBuyListController();
  return (
    <section
      aria-label="Buy list"
      className="overview-buy-list rounded-lg border border-border bg-card p-4"
    >
      <Link
        to="/buy-list"
        className="mb-3 flex min-h-7 items-center gap-2 rounded-sm text-sm font-semibold text-foreground outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ShoppingBag aria-hidden className="size-4 text-primary" />
        Buy list
        <ChevronRight aria-hidden className="ml-auto size-4 text-muted-foreground" />
      </Link>
      <BuyList controller={controller} compact />
    </section>
  );
}
