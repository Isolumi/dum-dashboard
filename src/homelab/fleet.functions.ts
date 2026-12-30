import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { noStore } from "#/lib/server-auth";

const n = z.number().finite().nonnegative();
const history = z.array(z.tuple([n, n.nullable(), n.nullable()])).max(61);
const vm = z.object({
  vmid: n.int(),
  name: z.string().max(255).nullable(),
  status: z.string().max(40),
  cpu: n.nullable(),
  maxcpu: n.nullable(),
  maxmem: n.nullable(),
  memhost: n.nullable(),
  maxdisk: n.nullable(),
  uptime: n.nullable(),
  history,
  guest: z.tuple([n, n, n, n]).optional(),
});
export const fleetSchema = z.object({
  time: n,
  temp: z.number().nullable(),
  history,
  cpu: n,
  threads: n,
  uptime: n,
  mem: n,
  capacity: n,
  root: n,
  rootTotal: n,
  disk: n.nullable(),
  diskTotal: n.nullable(),
  vms: z.array(vm).max(1024),
});
export type Fleet = z.infer<typeof fleetSchema>;
export type VM = z.infer<typeof vm>;

async function readFleet() {
  noStore();
  try {
    const { readFile } = await import("node:fs/promises");
    const raw = await readFile("/run/dumq-pc/fleet.json", "utf8");
    return fleetSchema.parse(JSON.parse(raw));
  } catch {
    throw new Error("Host snapshot unavailable");
  }
}
export const getFleet = createServerFn({ method: "GET" }).handler(async () => readFleet());
export const getFleetCount = createServerFn({ method: "GET" }).handler(async () => {
  const { time, vms } = await readFleet();
  return { time, count: vms.length };
});
