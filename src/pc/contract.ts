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

export const windowSnapshot = pcSnapshot.extend({ samples: z.array(reading).max(180) });
export const streamStatus = windowSnapshot.extend({ ticket: ticket.nullable() });
export type Update = z.infer<typeof streamStatus>;
export const historyMinutes = z.union([z.literal(60), z.literal(1440), z.literal(10080)]);
export const pcHistory = z.object({
  start: z.number(),
  end: z.number(),
  bucket: z.number().positive(),
  // First and last actual observation, count, mean CPU, GPU and RAM percentages.
  points: z
    .array(
      z.tuple([z.number(), z.number(), z.number().positive(), z.number(), optional, z.number()]),
    )
    .max(361),
});
export type PcHistory = z.infer<typeof pcHistory>;
