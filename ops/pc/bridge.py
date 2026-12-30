"""Local Unix socket for dashboard reads and serialized power actions."""
import json
import os
import secrets
import socketserver
import subprocess
import time
import threading
import sys
from pathlib import Path

# The service runs in isolated mode. Import only from its root-owned installation.
sys.path.insert(0, str(Path(__file__).resolve().parent))
from metrics import History, listen, now_ms

PC = os.environ["PC"]
PI = os.environ["PI"]
SOCKET = "/var/lib/dumq-pc/shared/bridge.sock"
SAMPLE = Path(__file__).with_name("sample.py").read_text()
SSH = ["ssh", "-F", "/dev/null", "-oBatchMode=yes", "-oConnectTimeout=3",
       "-oStrictHostKeyChecking=yes", "-oUserKnownHostsFile=/etc/dumq-pc/known_hosts"]


def run(args, data=None):
    return subprocess.check_output(args, input=data, text=True, timeout=8).strip()


def desktop(command, data=None):
    return run([*SSH, "isolumi@" + PC, command], data)


def relay(action):
    return run([*SSH, "-oIdentitiesOnly=yes", "-i", "/etc/dumq-pc/wake",
                "isolumi@" + PI, action])


def online():
    peers = json.loads(run(["tailscale", "status", "--json"]))
    if peers["BackendState"] != "Running":
        raise RuntimeError("Disconnected")
    return next(p["Online"] for p in peers["Peer"].values() if PC in p["TailscaleIPs"])


class Controller:
    def __init__(self, history):
        self.history = history
        self.lock = threading.Lock()
        self.pending = None
        self.until = self.cached_until = 0
        self.state = "unknown"
        self.tickets = {}

    def refresh(self, verify=False):
        now = time.monotonic()
        self.cached_until = 0
        self.allowed = False
        rows = self.history.read()
        last = rows[-1] if rows else None
        fresh = last and -3000 <= now_ms() - last["time"] <= 8000
        if fresh and not verify:
            self.state = "online"
        else:
            self.state = "online" if online() else "offline"
        if self.pending and now < self.until:
            if ((self.pending == "starting" and not fresh) or
                    (self.pending == "stopping" and self.state == "online")):
                self.state = self.pending
            else:
                self.pending = None
        else:
            self.pending = None
        self.busy = None
        if self.state == "online":
            if verify:
                # Only a power action can initiate SSH. Don't trust a published
                # permission or a delayed GPU observation for a shutdown.
                try:
                    sample = json.loads(desktop("python3 -", SAMPLE))
                    self.allowed = sample["allowed"] is True
                    self.busy = sample["busy"]
                except (subprocess.SubprocessError, ValueError, KeyError):
                    self.state = "unknown"
            elif fresh:
                self.allowed = last["allowed"]
            else:
                self.state = "unknown"
        self.cached_until = now + 4 if not fresh else 0

    def handle(self, request):
        with self.lock:
            return self._handle(request)

    def _handle(self, request):
        now = time.monotonic()
        self.tickets = {k: v for k, v in self.tickets.items() if v[0] > now}
        if request == {"action": "status"}:
            if now >= self.cached_until or self.state == "unknown":
                self.refresh()
            ticket = None
            if self.state == "offline" or self.allowed:
                ticket = secrets.token_urlsafe(24)
                self.tickets[ticket] = (now + 45, self.state)
            return dict(state=self.state, ticket=ticket, samples=public(self.history.read()[-30:]))

        action = request.get("action")
        proof = self.tickets.pop(request.get("ticket"), None)
        if not proof or action not in ("wake", "shutdown"):
            return {"result": "expired"}
        self.refresh(verify=True)
        expected = "offline" if action == "wake" else "online"
        if self.state != expected or proof[1] != expected:
            return {"result": "expired"}
        if action == "shutdown":
            if not self.allowed:
                return {"result": "denied"}
            if self.busy is not False and request.get("ack") is not True:
                return {"result": "busy"}
        self.tickets.clear()
        self.pending = "starting" if action == "wake" else "stopping"
        self.until = time.monotonic() + 90
        self.cached_until = 0
        try:
            if action == "wake":
                relay("wake")
            else:
                desktop("sudo -n /usr/bin/systemctl poweroff")
        except subprocess.SubprocessError:
            # The connection can drop before shutdown returns. Never retry automatically.
            self.pending = None
            return {"result": "unconfirmed"}
        return {"result": self.pending}


def public(rows):
    return [{k: v for k, v in row.items() if k != "allowed"} for row in rows]


class Handler(socketserver.StreamRequestHandler):
    def send(self, data):
        self.wfile.write(json.dumps(data, separators=(",", ":")).encode() + b"\n")

    def watch(self):
        cursor = 0
        while True:
            status = controller.handle({"action": "status"})
            rows = history.read()
            if not cursor:
                # Include the last known sample even after a long shutdown.
                rows = [r for r in rows if r["time"] >= now_ms()-300000] or rows[-1:]
            status["samples"] = public([r for r in rows if r["time"] > cursor])
            self.send(status)
            if rows:
                cursor = rows[-1]["time"]
            with history.ready:
                history.ready.wait_for(lambda: history.recent and history.recent[-1]["time"] > cursor,
                                       timeout=5)

    def handle(self):
        self.connection.settimeout(3)
        try:
            request = json.loads(self.rfile.readline(512))
            if request == {"action": "watch"}:
                return self.watch()
            if request.get("action") == "history":
                return self.send(history.history(request["minutes"]))
            self.send(controller.handle(request))
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            return
        except Exception:
            self.send({"result": "unavailable"})


if __name__ == "__main__":
    os.umask(0o077)
    history = History("/var/lib/dumq-pc/history/metrics.sqlite")
    controller = Controller(history)
    listen(os.environ["RECEIVER"], PC, os.environ.pop("METRICS_TOKEN"), history)
    Path(SOCKET).unlink(missing_ok=True)
    os.umask(0o117)
    with socketserver.ThreadingUnixStreamServer(SOCKET, Handler) as server:
        server.daemon_threads = True
        server.serve_forever()
