import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { noStore, getOwnerUser } from "#/lib/server-auth";
import { requireServerEnv } from "#/lib/runtime-env";
import { monthKey, snapshot } from "./-model";

export const getSpending = createServerFn({ method: "GET" })
  .inputValidator(z.object({ month: monthKey.optional() }).strict())
  .handler(({ data }) => loadSpending(data));

export async function loadSpending(data: { month?: string }) {
  noStore();
  getOwnerUser();
  const url = new URL("http://taxhacker.uwumi.svc.cluster.local:7331/api/spending");
  if (data.month) url.searchParams.set("month", data.month);
  const response = await fetch(url, {
    headers: { authorization: "Bearer " + requireServerEnv("DUMQ_SPENDING_TOKEN") },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error("Spending unavailable");
  const result = snapshot.safeParse(await response.json());
  if (!result.success || result.data.month !== (data.month ?? result.data.today.slice(0, 7)))
    throw new Error("Invalid spending snapshot");
  return result.data;
}
