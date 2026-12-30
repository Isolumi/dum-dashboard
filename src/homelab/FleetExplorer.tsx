import { useState } from "react";
import {
  Server,
  Clock3,
  Search,
  Cpu,
  MemoryStick,
  HardDrive,
  Layers,
  ChevronDown,
  ChevronRight,
  Box,
  Boxes,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog";
import { useReadings } from "#/pc/useMachineRange";
import { unit } from "#/pc/HistoryChart";
import { getFleet, getFleetCount, type VM, type Fleet } from "./fleet.functions";
import { getMachineHistory, type MachineSeries } from "./homelab.functions";
import { Trace, stamp, type Samples } from "./Trace";

const Gi = 2 ** 30,
  primary = 100;
const gb = (n?: number | null) => unit(n == null ? null : n / Gi, " GiB");
const percent = (n?: number | null, d?: number | null) =>
  unit(d && n != null ? (100 * n) / d : null, "%");
const uptime = (n?: number | null) =>
  n ? Math.floor(n / 86400) + "d " + Math.floor((n % 86400) / 3600) + "h" : "—";
function name(v: VM) {
  return v.vmid === primary ? "dumachine" : v.vmid === 101 ? "Mininet" : v.name || "VM " + v.vmid;
}
export function machines(data: Fleet, query: string) {
  return data.vms
    .filter((v) =>
      [name(v), v.name, v.vmid].join(" ").toLowerCase().includes(query.trim().toLowerCase()),
    )
    .sort(
      (a, b) =>
        Number(b.vmid === primary) - Number(a.vmid === primary) ||
        Number(b.status === "running") - Number(a.status === "running") ||
        name(a).localeCompare(name(b)),
    );
}
function history(samples: Fleet["history"], key: 1 | 2): Samples {
  return samples.flatMap((p) => {
    const value = p[key];
    return value == null ? [] : [[p[0], value] as [number, number]];
  });
}
function Bar({ used, total }: { used?: number | null; total?: number | null }) {
  return (
    <div className="v-bar">
      <i
        style={{ width: total && used != null ? Math.min(100, (100 * used) / total) + "%" : "0%" }}
      />
    </div>
  );
}
type Navigation = { count: number | null; launch: () => void };
function Machine({
  v,
  open,
  toggle,
  lab,
  time,
  count,
  launch,
}: { v: VM; open: boolean; toggle: () => void; lab?: MachineSeries; time: number } & Navigation) {
  const main = v.vmid === primary,
    up = v.status === "running";
  const metrics = main && up ? lab : null;
  const guest = up ? v.guest : null;
  const current = metrics?.cpu.at(-1)?.value;
  const cpu = up ? (current != null ? unit(current, "%") : percent(v.cpu, 1)) : "—";
  const ram = metrics?.memory.at(-1)?.value,
    fs = metrics?.disk.at(-1)?.value;
  const used =
    ram != null && metrics?.ramGiB != null ? (ram / 100) * metrics.ramGiB * Gi : guest?.[0];
  const disk =
    fs != null && metrics?.diskGiB != null ? (fs / 100) * metrics.diskGiB * Gi : guest?.[2];
  const size = metrics?.diskGiB != null ? metrics.diskGiB * Gi : guest?.[3];
  const Icon = main ? Boxes : Box;
  const memory = up ? gb(used ?? v.memhost) : "—";
  const guestHistory = ram != null && metrics?.memory.length;
  return (
    <article className={"v-machine " + (open ? "v-open" : "")}>
      <button type="button" className="v-row" aria-expanded={open} onClick={toggle}>
        <span className="v-emblem">
          <Icon />
        </span>
        <span className="v-title">
          <b>{name(v)}</b>
          {main && <small>Main</small>}
          <span>
            {v.vmid} · {v.maxcpu ?? "—"} vCPU · {gb(v.maxmem)}
          </span>
        </span>
        <span className={"v-status " + (up ? "" : "v-down")}>
          <i />
          {up ? "Running" : v.status}
        </span>
        <span className="v-sum">
          <b>{cpu}</b>CPU
        </span>
        <span className="v-sum">
          <b>{memory}</b>
          {used != null ? "Guest RAM" : "Host RAM"}
        </span>
        <ChevronDown />
      </button>
      {open && (
        <section className="v-contents">
          <div className="v-charts">
            <div>
              <span>
                CPU <strong>{cpu}</strong>
              </span>
              <Trace
                blue
                capacity={25}
                points={
                  metrics?.cpu.length
                    ? metrics.cpu.map((p) => [Date.parse(p.timestamp), p.value])
                    : history(v.history, 1)
                }
                end={metrics?.end ?? time}
              />
            </div>
            <div>
              <span>
                {guestHistory ? "Guest RAM" : "Host RAM for VM"}
                <strong>{guestHistory ? unit(ram, "%") : up ? gb(v.memhost) : "—"}</strong>
              </span>
              <Trace
                capacity={guestHistory ? 100 : (v.maxmem ?? undefined)}
                points={
                  guestHistory
                    ? metrics.memory.map((p) => [Date.parse(p.timestamp), p.value])
                    : history(v.history, 2)
                }
                end={metrics?.end ?? time}
              />
            </div>
            <div>
              <span>
                {disk != null ? "Root filesystem" : "Virtual disk"}{" "}
                <strong>{disk != null && percent(disk, size)}</strong>
              </span>
              {disk != null ? (
                <>
                  <Bar used={disk} total={size} />
                  <small>
                    {gb(disk)} of {gb(size)}
                  </small>
                </>
              ) : (
                <small>{v.maxdisk ? gb(v.maxdisk) + " provisioned" : "Unavailable"}</small>
              )}
            </div>
          </div>
          <div className="v-meta">
            <span>
              {v.name} · {up ? "Up " + uptime(v.uptime) : v.status}
              {guest && " · Guest RAM " + gb(guest[0])}
            </span>
            {main && up && count != null && (
              <button type="button" className="v-pods" onClick={launch}>
                <Boxes />
                {count} pods
                <ChevronRight />
              </button>
            )}
          </div>
        </section>
      )}
    </article>
  );
}
function Host({ data, delayed, ...nav }: { data: Fleet; delayed: boolean } & Navigation) {
  const [current, set] = useState<number | null>(primary),
    [query, search] = useState("");
  const lab = useReadings(
    "vm100",
    60000,
    (signal) => getMachineHistory({ data: "1h", signal }),
    data.vms.some((v) => v.vmid === primary && v.status === "running"),
  );
  const { mem, capacity, temp, disk, diskTotal, vms, time } = data;
  const filtered = machines(data, query);
  return (
    <>
      <div className="v-scroll">
        <div className="v-hostgrid">
          <section>
            <div>
              <Cpu /> CPU <span>{unit(temp, "°C")}</span>
            </div>
            <b>{percent(data.cpu, 1)}</b>
            <small>{data.threads} threads</small>
            <Trace blue capacity={20} points={history(data.history, 1)} end={time} />
          </section>
          <section>
            <div>
              <MemoryStick /> Host RAM <span>{percent(mem, capacity)}</span>
            </div>
            <b>{unit(mem / Gi, "")}</b>
            <small> / {gb(capacity)}</small>
            <Trace points={history(data.history, 2)} end={time} capacity={capacity} />
          </section>
          <section>
            <div>
              <HardDrive />
              VM storage <span>{percent(disk, diskTotal)}</span>
            </div>
            <b>{disk == null ? "—" : unit(disk / Gi, "")}</b>
            <small> / {gb(diskTotal)}</small>
            <Bar used={disk} total={diskTotal} />
            <small>
              {diskTotal && disk != null
                ? gb(diskTotal - disk) + " free · local-lvm"
                : "Unavailable"}
            </small>
          </section>
        </div>
        <div className="v-line">
          <span>
            <Layers /> Virtual machines{" "}
            <small>
              {vms.filter((v) => v.status === "running").length} / {vms.length} running
            </small>
          </span>
          <label>
            <Search />
            <input
              placeholder="Find a VM"
              type="search"
              aria-label="Find a VM"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
        </div>
        {filtered.map((v) => (
          <Machine
            {...nav}
            key={v.vmid}
            v={v}
            time={time}
            lab={lab.data}
            open={current === v.vmid}
            toggle={() => set(current === v.vmid ? null : v.vmid)}
          />
        ))}
        {!filtered.length && <div className="v-missing">No matching VMs</div>}
        <div className="v-info">
          <span>
            <MemoryStick />
            {gb(vms.reduce((a, v) => a + (v.maxmem ?? 0), 0))} assigned to VMs
          </span>
          <span>{gb(capacity - mem)} available on host</span>
        </div>
      </div>
      <div className="v-bottom">
        <span>
          Up {uptime(data.uptime)} · Root {percent(data.root, data.rootTotal)}
        </span>
        <span className={delayed || lab.failed ? "text-health-warning" : ""}>
          {delayed ? "Host delayed" : lab.failed ? "Guest delayed" : "Updated"} · {stamp(time)}
        </span>
      </div>
    </>
  );
}
export function FleetExplorer(nav: Navigation) {
  const [open, show] = useState(false);
  const summary = useReadings("vm-count", 120000, (signal) => getFleetCount({ signal }), !open);
  const fleet = useReadings("host", 60000, (signal) => getFleet({ signal }), open);
  const data = fleet.data;
  const latest =
    data && (!summary.data || data.time >= summary.data.time)
      ? { count: data.vms.length, time: data.time }
      : summary.data;
  const delayed = !!latest && Date.now() - latest.time > 150000;
  return (
    <>
      <button
        type="button"
        className="ml-auto inline-flex items-center gap-1 text-primary hover:underline"
        onClick={() => show(true)}
      >
        <Server className="size-3" />
        dumlab{latest ? " · " + latest.count + " VMs" : ""}
        {(summary.failed || delayed) && <span className="text-health-warning"> · stale</span>}
        <ChevronRight className="size-3" />
      </button>
      <Dialog open={open} onOpenChange={show}>
        <DialogContent id="fleet" className="flex flex-col overflow-hidden">
          <div className="v-head">
            <span className="v-emblem">
              <Server />
            </span>
            <DialogTitle>dumlab</DialogTitle>
            <span className="v-soft">/ &nbsp;Proxmox</span>
            <span className="v-when">
              <Clock3 /> Last hour
            </span>
          </div>
          {data ? (
            <Host data={data} delayed={fleet.failed || Date.now() - data.time > 150000} {...nav} />
          ) : (
            <div className="v-missing">
              {fleet.failed ? "Host readings unavailable" : "Reading host metrics…"}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
