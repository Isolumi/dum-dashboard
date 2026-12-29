import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertSameOrigin, noStore } from "./server-auth";
import { respond } from "./agent-handoff.server";

export function handoffId() {
  return /^#agent-([a-f0-9-]{36})$/.exec(window.location.hash)?.[1];
}

export const answerAgent = createServerFn({ method: "POST" })
  .inputValidator(
    z.union([
      z
        .object({
          id: z.string().uuid(),
          type: z.literal("camera"),
          status: z.literal("shared"),
          jpeg: z
            .string()
            .max(400000)
            .regex(/^\/9j\/[0-9a-zA-Z+/]+=*$/),
        })
        .strict(),
      z
        .object({ id: z.string().uuid(), type: z.literal("camera"), status: z.literal("declined") })
        .strict(),
      z
        .object({
          id: z.string().uuid(),
          type: z.literal("codex"),
          status: z.enum(["connected", "failed", "expired", "wrong_account", "busy", "declined"]),
        })
        .strict(),
    ]),
  )
  .handler(async ({ data }) => {
    assertSameOrigin();
    noStore();
    return respond(data.id, data.type, data.status, "jpeg" in data ? data.jpeg : undefined);
  });
