import { createServerFn } from "@tanstack/react-start";
import { zodValidator } from "@tanstack/zod-adapter";
import { noStore, assertSameOrigin } from "#/lib/server-auth";
import { bridge } from "./bridge.server";
import { command, outcome, status } from "./contract";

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
