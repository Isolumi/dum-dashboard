"""Local socket only. Serial requests coalesce visible tabs and serialize power actions."""
import json
import os
import secrets
import socketserver
import subprocess
import time
from collections import deque
from pathlib import Path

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
    def __init__(self):
        self.samples = deque(maxlen=30)
        self.pending = None
        self.until = self.cached_until = 0
        self.tickets = {}

    def refresh(self):
        now = time.monotonic()
        self.cached_until = 0
        self.allowed = False
        self.state = "online" if online() else "offline"
        if self.pending and now < self.until:
            if (self.pending == "starting") == (self.state == "offline"):
                self.state = self.pending
            else:
                self.pending = None
        else:
            self.pending = None
        if self.state == "online":
            try:
                sample = json.loads(desktop("python3 -", SAMPLE))
            except subprocess.SubprocessError:
                self.state = "unknown"
            else:
                self.allowed = sample.pop("allowed")
                self.samples.append(dict(sample, time=int(time.time()*1000)))
        self.cached_until = now + 4

    def handle(self, request):
        now = time.monotonic()
        self.tickets = {k: v for k, v in self.tickets.items() if v[0] > now}
        if request == {"action": "status"}:
            if now >= self.cached_until:
                self.refresh()
            ticket = None
            if self.state == "offline" or self.allowed:
                ticket = secrets.token_urlsafe(24)
                self.tickets[ticket] = (now + 45, self.state)
            return dict(state=self.state, ticket=ticket, samples=list(self.samples))

        action = request.get("action")
        proof = self.tickets.pop(request.get("ticket"), None)
        if not proof or action not in ("wake", "shutdown"):
            return {"result": "expired"}
        self.refresh()
        expected = "offline" if action == "wake" else "online"
        if self.state != expected or proof[1] != expected:
            return {"result": "expired"}
        if action == "shutdown":
            if not self.allowed:
                return {"result": "denied"}
            if self.samples[-1]["busy"] is not False and request.get("ack") is not True:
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


controller = Controller()


class Handler(socketserver.StreamRequestHandler):
    def handle(self):
        self.connection.settimeout(3)
        try:
            response = controller.handle(json.loads(self.rfile.readline(512)))
        except Exception:
            response = {"result": "unavailable"}
        self.wfile.write(json.dumps(response).encode() + b"\n")


if __name__ == "__main__":
    Path(SOCKET).unlink(missing_ok=True)
    os.umask(0o117)
    with socketserver.UnixStreamServer(SOCKET, Handler) as server:
        server.serve_forever()
