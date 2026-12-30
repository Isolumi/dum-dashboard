import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Monitor, Power } from "lucide-react";
import { Button } from "#/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "#/components/ui/dialog";
import { usePcFeed } from "./usePcFeed";
import { windowMs } from "./timeline";
import { RangePicker, MachineCharts, unit, type Metric } from "./HistoryChart";
import { useMachineRange, useReadings } from "./useMachineRange";
import { controlPc, readHistory } from "./pc.functions";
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

const windows = { "1h": 60, "24h": 1440, "7d": 10080 } as const;
const empty: Snapshot["samples"] = [];
export function PcCard({ children }: { children?: ReactNode }) {
  const control = useMachineRange("lumilumi");
  const minutes = control.range === "5m" ? null : windows[control.range];
  const history = useReadings(
    control.range,
    minutes === 60 ? 30000 : 120000,
    (signal) => readHistory({ data: minutes!, signal }),
    minutes !== null,
  );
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
  const samples = pc?.samples ?? empty;
  const last = samples.at(-1);
  const past = history.data;
  const metrics = useMemo<Metric[]>(() => {
    const points = (field: 3 | 4 | 5, read: (s: Snapshot["samples"][number]) => number | null) =>
      minutes === null
        ? samples.map((s) => ({ time: s.time, value: read(s) }))
        : (past?.points ?? []).map((row) => ({
            time: row[0],
            end: row[1],
            count: row[2],
            value: row[field],
            partial: row[1] - row[0] > (row[2] - 1) * 2000 + 1500,
          }));
    const rows: Metric[] = [
      {
        label: "CPU",
        detail: unit(last?.temp, "°C"),
        value: unit(last?.cpu, "%"),
        points: points(3, (s) => s.cpu),
      },
      {
        label: "GPU",
        detail: unit(last?.gpuTemp, "°C"),
        value: unit(last?.gpu, "%"),
        points: points(4, (s) => s.gpu),
      },
      {
        label: "RAM",
        detail: unit(last ? Math.round((last.ram * 100) / last.total) : null, "%"),
        value: unit(last?.ram, " GiB"),
        points: points(5, (s) => (100 * s.ram) / s.total),
      },
    ];
    if (minutes === null && last) {
      const wattsMax = Math.max(1, ...samples.map((s) => s.watts ?? 0));
      rows.push(
        {
          label: "VRAM",
          value: "",
          detail: "",
          points: samples.map((s) => ({
            time: s.time,
            value: s.capacity && s.vram != null ? (s.vram * 100) / s.capacity : null,
          })),
        },
        {
          label: "GPU power",
          value: "",
          detail: "",
          points: samples.map((s) => ({
            time: s.time,
            value: s.watts != null ? (s.watts * 100) / wattsMax : null,
          })),
          format: (v) => unit((v * wattsMax) / 100, " W"),
        },
      );
    }
    return rows;
  }, [last, samples, past, minutes]);
  const end = last?.time ?? 0;
  const chartWindow =
    minutes === null
      ? { start: end - windowMs, end, step: 2000 }
      : past
        ? { start: past.start, end: past.end, step: 2000 }
        : undefined;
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
    <section aria-label="lumilumi" className="machine-card min-w-0 rounded-lg border bg-card">
      <div className="machine-heading">
        <Monitor aria-hidden className="size-4 text-primary" />
        <h2 className="text-sm font-semibold">lumilumi</h2>
        <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
          {state === "online" && <span className="size-1.5 rounded-full bg-primary" />}
          {!live && pc ? "Last known" : live === undefined ? "" : labels[state]}
        </span>
        <RangePicker control={control} />
        <Button
          size="sm"
          variant="outline"
          className="machine-action"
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
      {last || minutes !== null ? (
        <>
          <MachineCharts
            control={control}
            metrics={metrics}
            window={chartWindow}
            failed={history.failed}
            refresh={minutes === null ? undefined : history.refresh}
          >
            {last && (
              <>
                <span>GPU power · {unit(last.watts, " W")}</span>
                <span>
                  VRAM · {unit(last.vram, "")} / {unit(last.capacity, " GiB")}
                </span>
                <span>
                  RAM · {last.ram} / {last.total} GiB
                </span>
                <span>Last reading · {new Date(last.time).toLocaleString()}</span>
              </>
            )}
          </MachineCharts>
          {last && state !== "online" && (
            <p className="text-xs text-muted-foreground">
              Last reading · {new Date(last.time).toLocaleString()}
            </p>
          )}
        </>
      ) : (
        <p className="my-3 text-xs text-muted-foreground">
          {wake ? "Wake to see hardware readings." : "No readings yet."}
        </p>
      )}
      {children}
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
