"""Read-only sample. Sent on stdin over the existing Fedora Tailscale SSH session."""
import json
import subprocess
import time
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


start, idle = cpu()
mem = {line.split(":")[0]: int(line.split()[1]) for line in
       Path("/proc/meminfo").read_text().splitlines() if line.startswith(("MemTotal:", "MemAvailable:"))}
sample = dict(ram=round((mem["MemTotal"] - mem["MemAvailable"]) / 1048576, 1),
              total=round(mem["MemTotal"] / 1048576, 1), temp=temperature(),
              gpu=None, gpuTemp=None, watts=None, vram=None, capacity=None, busy=None)
try:
    metrics = subprocess.check_output([
        "/usr/bin/nvidia-smi",
        "--query-gpu=utilization.gpu,temperature.gpu,memory.used,memory.total,power.draw",
        "--format=csv,noheader,nounits"], timeout=2, text=True)
    gpu, temp, used, total, watts = map(float, metrics.splitlines()[0].split(","))
    sample.update(gpu=gpu, gpuTemp=temp, vram=round(used / 1024, 1),
                  capacity=round(total / 1024, 1), watts=round(watts))
    jobs = subprocess.check_output(["/usr/bin/nvidia-smi", "--query-compute-apps=pid",
                                    "--format=csv,noheader,nounits"], timeout=2)
    sample["busy"] = bool(jobs.strip()) or gpu >= 50
except (OSError, ValueError, IndexError, subprocess.SubprocessError):
    pass
time.sleep(.2)
end, final_idle = cpu()
sample["cpu"] = round(100 * (1 - (final_idle - idle) / max(1, end - start)), 1)
# Listing the exact rule does not execute it.
sample["allowed"] = subprocess.run(["/usr/bin/sudo", "-n", "-l", "/usr/bin/systemctl", "poweroff"],
                                   stdout=subprocess.DEVNULL, timeout=2).returncode == 0
print(json.dumps(sample))
