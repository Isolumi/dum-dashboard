import { z } from "zod";
const optional = z.number().nullable();
const reading = z.object({
  time: z.number(),
  cpu: z.number(),
  temp: optional,
  gpu: optional,
  gpuTemp: optional,
  ram: z.number(),
  total: z.number().positive(),
  vram: optional,
  capacity: optional,
  watts: optional,
  busy: z.boolean().nullable(),
});
export const pcSnapshot = z.object({
  state: z.enum(["online", "offline", "starting", "stopping", "unknown"]),
  samples: z.array(reading).max(30),
});
export type Snapshot = z.infer<typeof pcSnapshot>;
const ticket = z.string().length(32);
export const status = pcSnapshot.extend({ ticket: ticket.nullable() });
export const command = z
  .object({ action: z.enum(["wake", "shutdown"]), ticket, ack: z.boolean() })
  .strict();
export const outcome = z.object({
  result: z.enum([
    "starting",
    "stopping",
    "expired",
    "denied",
    "busy",
    "unavailable",
    "unconfirmed",
  ]),
});
