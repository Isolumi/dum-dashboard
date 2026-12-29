import { useCallback, useEffect, useRef, useState } from "react";
import { History, Monitor, Power, ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "#/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog";
import { useLastGood } from "#/hooks/useLastGood";
import { usePollingRefresh } from "#/hooks/usePollingRefresh";
import { getClusterSnapshot } from "#/homelab/homelab.functions";
import { useHomelabSnapshot } from "#/homelab/useHomelabSnapshot";
import { getPc, controlPc } from "./pc.functions";
import { pcSnapshot, type Snapshot } from "./contract";

const labels = {
  online: "Online",
  offline: "Offline",
  starting: "Starting up",
  stopping: "Shutting down",
  unknown: "Unavailable",
};
const failures = {
  expired: "PC state changed. Check again.",
  busy: "GPU activity changed. Review before shutting down.",
  denied: "Shutdown permission unavailable.",
  unavailable: "PC control unavailable.",
  unconfirmed: "Couldn’t confirm the command. Check the PC before trying again.",
};

function Metric({
  label,
  values,
  value,
  detail,
}: {
  label: string;
  values: (number | null)[];
  value: string;
  detail: string;
}) {
  const points = values
    .map((v, i) =>
      v === null
        ? ""
        : (i === 0 || values[i - 1] === null ? "M" : "L") +
          (i * 100) / Math.max(1, values.length - 1) +
          "," +
          (24 - Math.max(0, Math.min(100, v)) * 0.22),
    )
    .join(" ");
  return (
    <div className="grid grid-cols-[2rem_minmax(0,1fr)_4.5rem_3rem] items-center gap-2 text-[13px] tabular-nums">
      <span>{label}</span>
      <svg
        aria-hidden
        viewBox="0 0 100 26"
        preserveAspectRatio="none"
        className="h-7 w-full text-primary"
      >
        {values.length > 1 && !values.includes(null) && (
          <>
            <defs>
              <linearGradient
                id={"pc-" + label}
                x1="0"
                x2="0"
                y1="0"
                y2="1"
                gradientUnits="objectBoundingBox"
              >
                <stop stopColor="currentColor" stopOpacity=".22" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={points + " L100,26 L0,26 Z"} fill={`url(#pc-${label})`} />
          </>
        )}
        {values.length > 1 && (
          <path
            d={points}
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      <span className="text-right">{value}</span>
      <span className="text-right text-xs text-muted-foreground">{detail}</span>
    </div>
  );
}

function MachineMetrics() {
  const { snapshot, error } = useHomelabSnapshot((signal) => getClusterSnapshot({ signal }), null, {
    view: "cluster",
  });
  const metrics = snapshot?.data?.resources.current;
  return (
    <Link to="/homelab/cluster" className="mt-3 block border-t pt-3 hover:text-primary">
      dumachine ↗
      <div className="mt-1 flex flex-wrap gap-3 text-muted-foreground">
        {metrics?.length
          ? metrics.map((m) => (
              <span key={m.resource}>
                {m.resource.toUpperCase()} {unit(m.usagePercent, "%")}
              </span>
            ))
          : "No readings"}
        {(error || snapshot?.stale) && " · Stale"}
      </div>
    </Link>
  );
}
function unit(n: number | null | undefined, suffix: string) {
  return n == null ? "—" : Math.round(n * 10) / 10 + suffix;
}

export function PcCard() {
  const [pc, setPc] = useState<Snapshot>();
  const [live, setLive] = useState<boolean>();
  const [ticket, setTicket] = useState<string | null>(null);
  const [details, setDetails] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [ack, setAck] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const seq = useRef(0);
  const cache = useLastGood("lumilumi", "pc", pcSnapshot, setPc);
  const disconnect = useCallback(() => {
    // Invalidate in-flight reads as well as the currently displayed power action.
    seq.current++;
    setTicket(null);
    setLive(false);
    setConfirm(false);
    setAck(false);
  }, []);
  const load = useCallback(async () => {
    if (!navigator.onLine) return disconnect();
    const id = ++seq.current;
    try {
      const { ticket, ...next } = await getPc();
      if (id !== seq.current) return;
      if (!navigator.onLine) return disconnect();
      if (next.state !== "online") setConfirm(false);
      setTicket(ticket);
      setLive(true);
      if (next.samples.length || next.state === "online") {
        setPc(next);
        cache.save(next);
      } else {
        setPc((previous) => ({ ...next, samples: previous?.samples ?? [] }));
      }
    } catch {
      if (id !== seq.current) return;
      disconnect();
      cache.fail();
    }
  }, [cache, disconnect]);
  useEffect(() => {
    window.addEventListener("offline", disconnect);
    void load();
    return () => {
      seq.current++;
      window.removeEventListener("offline", disconnect);
    };
  }, [load, disconnect]);
  useEffect(() => {
    if (!ticket) return;
    // Retire stale actions before the host ticket expires after a sleeping tab or stalled request.
    const timer = setTimeout(disconnect, 40000);
    return () => clearTimeout(timer);
  }, [ticket, disconnect]);
  usePollingRefresh(() => (sending ? undefined : load()), pc?.state === "offline" ? 25000 : 10000, {
    skipWhilePending: true,
  });
  const state = live && pc ? pc.state : "unknown";
  const samples = pc?.samples ?? [];
  const last = samples.at(-1);
  const warning = last?.busy !== false;
  const wake = state === "offline";
  async function send(action: "wake" | "shutdown") {
    if (
      !navigator.onLine ||
      !ticket ||
      sending ||
      (action === "shutdown" && (!confirm || state !== "online" || (warning && !ack)))
    )
      return;
    seq.current++;
    setSending(true);
    setConfirm(false);
    setMessage("");
    setTicket(null);
    try {
      const { result } = await controlPc({ data: { ticket, action, ack: warning && ack } });
      if (result === "starting" || result === "stopping") setPc({ state: result, samples });
      else setMessage(failures[result]);
    } catch {
      setMessage(failures.unconfirmed);
    } finally {
      await load();
      setSending(false);
    }
  }
  return (
    <section aria-label="lumilumi" className="min-w-0 rounded-lg border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        <Monitor aria-hidden className="size-4 text-primary" />
        <h2 className="text-sm font-semibold">lumilumi</h2>
        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {state === "online" && <span className="size-1.5 rounded-full bg-primary" />}
          {!live && pc ? "Last known" : live === undefined ? "" : labels[state]}
        </span>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={!ticket || sending}
          aria-label={wake ? "Wake lumilumi" : "Power options for lumilumi"}
          onClick={() => {
            if (wake) void send("wake");
            else {
              setAck(false);
              setConfirm(true);
            }
          }}
        >
          <Power aria-hidden />
          {wake ? "Wake" : "Power"}
        </Button>
      </div>
      <p className="mt-3 text-xs text-muted-foreground">Ryzen 9 9900X · RTX 5090</p>
      {message && (
        <p role="alert" className="mt-2 text-xs text-destructive">
          {message}
        </p>
      )}
      {state === "starting" && (
        <p role="status" className="mt-2 text-xs">
          Waiting for connection…
        </p>
      )}
      {last ? (
        <div className="my-2 grid gap-2">
          <Metric
            label="CPU"
            values={samples.map((s) => s.cpu)}
            value={unit(last.cpu, "%")}
            detail={unit(last.temp, "°C")}
          />
          <Metric
            label="GPU"
            values={samples.map((s) => s.gpu)}
            value={unit(last.gpu, "%")}
            detail={unit(last.gpuTemp, "°C")}
          />
          <Metric
            label="RAM"
            values={samples.map((s) => (s.ram / s.total) * 100)}
            value={unit(last.ram, " GiB")}
            detail={unit(Math.round((last.ram / last.total) * 100), "%")}
          />
        </div>
      ) : (
        <p className="my-4 text-xs text-muted-foreground">
          {wake ? "Wake to see hardware readings." : "No readings yet."}
        </p>
      )}
      <div className="mt-3 flex items-center justify-between gap-1 border-t pt-2 text-xs">
        <span className="flex items-center gap-1 text-muted-foreground">
          <History aria-hidden className="size-3.5" />
          {last
            ? `${state === "online" ? samples.length + " samples" : "Last reading"} · ${new Date(last.time).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}`
            : "Hardware"}
        </span>
        <button
          type="button"
          className="flex items-center gap-1 py-1 text-primary"
          aria-expanded={details}
          onClick={() => setDetails(!details)}
        >
          Details
          <ChevronRight aria-hidden className={details ? "size-4 rotate-90" : "size-4"} />
        </button>
      </div>
      {details && (
        <div className="mt-2 text-xs">
          {last && (
            <div className="grid gap-2 text-muted-foreground">
              <p>
                VRAM · {unit(last.vram, "")} / {unit(last.capacity, " GiB")}
              </p>
              <p>GPU power · {unit(last.watts, " W")}</p>
              <p>
                RAM · {last.ram} / {last.total} GiB
              </p>
            </div>
          )}
          <MachineMetrics />
        </div>
      )}
      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="max-w-sm">
          <DialogTitle>Shut down lumilumi?</DialogTitle>
          <p className="text-sm text-muted-foreground">
            Save your work first. Running programs will close and remote sessions will disconnect.
          </p>
          {warning && (
            <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={ack}
                onChange={(e) => setAck(e.target.checked)}
              />
              {last?.busy
                ? "GPU activity detected. Shut down even if this interrupts a job."
                : "GPU activity is unknown. Shut down anyway."}
            </label>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={state !== "online" || !ticket || sending || (warning && !ack)}
              onClick={() => void send("shutdown")}
            >
              Shut down
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </section>
  );
}
