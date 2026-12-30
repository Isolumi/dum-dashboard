import { useCallback, useState } from "react";
import { History, Monitor, Power, ChevronRight } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Button } from "#/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog";
import { usePcFeed } from "./usePcFeed";
import { graph, windowMs } from "./timeline";
import { HistoryChart } from "./HistoryChart";
import { getClusterSnapshot } from "#/homelab/homelab.functions";
import { useHomelabSnapshot } from "#/homelab/useHomelabSnapshot";
import { controlPc } from "./pc.functions";
import type { Snapshot } from "./contract";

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
  samples,
  values,
  value,
  detail,
}: {
  label: string;
  samples: Snapshot["samples"];
  values: (number | null)[];
  value: string;
  detail: string;
}) {
  const end = samples.at(-1)?.time ?? 0;
  const { line, area } = graph(
    samples.map((s, i) => ({ time: s.time, value: values[i] })),
    end - windowMs,
    end,
  );
  return (
    <div className="grid grid-cols-[2rem_minmax(0,1fr)_4.5rem_3rem] items-center gap-2 text-[13px] tabular-nums">
      <span>{label}</span>
      <svg
        aria-hidden
        viewBox="0 0 100 26"
        preserveAspectRatio="none"
        className="h-7 w-full text-primary"
      >
        {area && (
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
            <path d={area} fill={`url(#pc-${label})`} />
          </>
        )}
        {line && (
          <path
            d={line}
            strokeLinecap="round"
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
  const [details, setDetails] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [ack, setAck] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const resetPower = useCallback(() => {
    setConfirm(false);
    setAck(false);
  }, []);
  const { pc, setPc, live, ticket } = usePcFeed(sending, resetPower);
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
    setSending(true);
    setConfirm(false);
    setMessage("");
    try {
      const { result } = await controlPc({ data: { ticket, action, ack: warning && ack } });
      if (result === "starting" || result === "stopping") setPc({ state: result, samples });
      else setMessage(failures[result]);
    } catch {
      setMessage(failures.unconfirmed);
    } finally {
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
            samples={samples}
            label="CPU"
            values={samples.map((s) => s.cpu)}
            value={unit(last.cpu, "%")}
            detail={unit(last.temp, "°C")}
          />
          <Metric
            samples={samples}
            label="GPU"
            values={samples.map((s) => s.gpu)}
            value={unit(last.gpu, "%")}
            detail={unit(last.gpuTemp, "°C")}
          />
          <Metric
            samples={samples}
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
            ? `${state === "online" ? "5 min" : "Last reading"} · ${new Date(last.time).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" })}`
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
          <HistoryChart samples={samples} />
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
