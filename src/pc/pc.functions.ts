import { createServerFn } from "@tanstack/react-start";
import { zodValidator } from "@tanstack/zod-adapter";
import { noStore, assertSameOrigin } from "#/lib/server-auth";
import { bridge } from "./bridge.server";
import { command, outcome, status, historyMinutes, pcHistory } from "./contract";

export const getPc = createServerFn({ method: "GET" }).handler(async () => {
  noStore();
  return status.parse(await bridge({ action: "status" }));
});
export const controlPc = createServerFn({ method: "POST" })
  .inputValidator(zodValidator(command))
  .handler(async ({ data }) => {
    assertSameOrigin();
    noStore();
    return outcome.parse(await bridge(data));
  });

export const readHistory = createServerFn({ method: "GET" })
  .inputValidator(zodValidator(historyMinutes))
  .handler(async ({ data }) => {
    noStore();
    return pcHistory.parse(await bridge({ action: "history", minutes: data }));
  });
