"""Fedora sampler. Run --publish as a user service, or once via SSH before power-off."""
import json
import os
import socket
import subprocess
import sys
import threading
import time
from collections import deque
from pathlib import Path


def cpu():
    ticks = list(map(int, Path("/proc/stat").read_text().splitlines()[0].split()[1:9]))
    return sum(ticks), ticks[3] + ticks[4]


def temperature():
    for name in Path("/sys/class/hwmon").glob("*/name"):
        try:
            if name.read_text().strip() == "k10temp":
                return round(int(name.with_name("temp1_input").read_text()) / 1000, 1)
        except (OSError, ValueError):
            continue


def allowed():
    # Inspect the exact sudo rule. Never run a power command in this program.
    try:
        return subprocess.run(["/usr/bin/sudo", "-n", "-l", "/usr/bin/systemctl", "poweroff"],
                              stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                              timeout=2).returncode == 0
    except (OSError, subprocess.SubprocessError):
        return False


def collect(previous, permitted):
    end, idle = cpu()
    stamp = time.time_ns() // 1_000_000
    mem = {line.split(":")[0]: int(line.split()[1]) for line in
           Path("/proc/meminfo").read_text().splitlines() if line.startswith(("MemTotal:", "MemAvailable:"))}
    sample = dict(time=stamp, cpu=round(100 * (1 - (idle-previous[1])/max(1, end-previous[0])), 1),
                  ram=round((mem["MemTotal"] - mem["MemAvailable"]) / 1048576, 1),
                  total=round(mem["MemTotal"] / 1048576, 1), temp=temperature(), allowed=permitted,
                  gpu=None, gpuTemp=None, watts=None, vram=None, capacity=None, busy=None)
    try:
        metrics = subprocess.check_output([
            "/usr/bin/nvidia-smi",
            "--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw",
            "--format=csv,noheader,nounits"], timeout=1, text=True, stderr=subprocess.DEVNULL)
        gpu, temp, used, total, watts = map(float, metrics.splitlines()[0].split(","))
        sample.update(gpu=gpu, gpuTemp=temp, vram=round(used / 1024, 1),
                      capacity=round(total / 1024, 1), watts=round(watts))
        jobs = subprocess.check_output(["/usr/bin/nvidia-smi", "--query-compute-apps=pid",
                                        "--format=csv,noheader,nounits"], timeout=1,
                                       stderr=subprocess.DEVNULL)
        sample["busy"] = bool(jobs.strip()) or gpu >= 50
    except (OSError, ValueError, IndexError, subprocess.SubprocessError):
        pass
    return sample, (end, idle)


def deliver(pending, ready, address, token):
    delay = 1
    while True:
        try:
            with socket.create_connection(address, timeout=5) as sock:
                while True:
                    with ready:
                        ready.wait_for(lambda: pending)
                        batch = list(pending)[:30]
                    message = json.dumps([token, batch], allow_nan=False).encode()
                    sock.sendall(message + b"\n")
                    if sock.recv(1) != b"K":
                        break
                    with ready:
                        # The bounded buffer may have rotated during transmission.
                        while pending and pending[0]["time"] <= batch[-1]["time"]:
                            pending.popleft()
                    delay = 1
        except OSError:
            pass
        time.sleep(delay)
        delay = min(30, delay * 2)


def publish():
    pending = deque(maxlen=450)
    ready = threading.Condition()
    address = (os.environ["RECEIVER"], 9741)
    sender = threading.Thread(target=deliver, daemon=True,
                              args=(pending, ready, address, os.environ.pop("METRICS_TOKEN")))
    sender.start()
    permitted = allowed()
    check = time.monotonic() + 60
    start = cpu()
    deadline = time.monotonic() + 0.2
    while sender.is_alive():
        time.sleep(max(0, deadline - time.monotonic()))
        sample, start = collect(start, permitted)
        with ready:
            pending.append(sample)
            ready.notify()
        if time.monotonic() >= check:
            permitted = allowed()
            check = time.monotonic() + 60
        deadline += 2
        if deadline < time.monotonic():
            deadline = time.monotonic() + 2
    raise RuntimeError("Metrics sender stopped")


if __name__ == "__main__":
    if sys.argv[1:] == ["--publish"]:
        publish()
    else:
        start = cpu()
        time.sleep(.2)
        print(json.dumps(collect(start, allowed())[0]))
