#!/usr/bin/python3 -I
"""Dumlab's outbound, one-minute snapshot. Runs locally on Proxmox 9."""
import json
import platform
import subprocess
import time
from pathlib import Path

# Read the same local RRDs as PVE's /rrddata in a single process. A missing
# archive (e.g. a newly provisioned VM) must not hide the inventory.
RRD = """
use PVE::RRD;
use JSON::PP;
my %data;
for my $name (@ARGV) {
    $data{$name} = eval { PVE::RRD::create_rrd_data($name, "hour", "AVERAGE") } || [];
}
print encode_json(\\%data);
"""


def read(*args, payload=None):
    return json.loads(subprocess.check_output(args, input=payload, timeout=12))


def optional(*args):
    try:
        return read(*args)
    except (OSError, ValueError, subprocess.SubprocessError):
        return {}


def temperature():
    for label in Path("/sys/class/hwmon").glob("hwmon*/temp*_label"):
        try:
            if label.read_text().strip() == "Package id 0":
                return float(label.with_name(label.name.replace("label", "input")).read_text()) / 1000
        except (OSError, ValueError):
            continue
    return None


def snapshot():
    node = platform.node().split(".")[0]
    resources = read("pvesh", "get", "/cluster/resources", "--output-format", "json")
    local = [r for r in resources if r.get("node") == node]
    host = next(r for r in local if r["type"] == "node")
    store = next((r for r in local if r.get("storage") == "local-lvm"), {})
    vms = [r for r in local if r["type"] == "qemu" and not r.get("template")]
    archives = [f"pve-node-9.0/{node}"] + [
        f'pve-vm-9.0/{v["vmid"]}' for v in vms if v["status"] == "running"
    ]
    history = optional("perl", "-e", RRD, *archives)

    def points(key):
        return [[r["time"] * 1000,
                 round(r["cpu"] * 100, 3) if r.get("cpu") is not None else None,
                 r.get("memused", r.get("memhost"))]
                for r in history.get(key, []) if r.get("time")][-61:]

    machines = []
    for v in vms:
        item = {k: v.get(k) for k in (
            "vmid", "name", "status", "maxcpu", "maxmem", "maxdisk", "memhost", "cpu", "uptime"
        )}
        item["history"] = points(f'pve-vm-9.0/{v["vmid"]}')
        if v["vmid"] == 101 and v["status"] == "running":
            sample = optional("ssh", "-F", "/etc/dumq-fleet/config", "mininet-metrics")
            if isinstance(sample, list) and len(sample) == 4 and all(
                type(x) is int and x >= 0 for x in sample
            ):
                item["guest"] = sample
        machines.append(item)
    return {
        "time": int(time.time() * 1000), "temp": temperature(), "history": points(archives[0]),
        "cpu": host["cpu"], "threads": host["maxcpu"], "uptime": host["uptime"],
        "mem": host["mem"], "capacity": host["maxmem"], "root": host["disk"],
        "rootTotal": host["maxdisk"], "disk": store.get("disk"), "diskTotal": store.get("maxdisk"),
        "vms": machines,
    }


if __name__ == "__main__":
    encoded = json.dumps(snapshot(), allow_nan=False, separators=(",", ":")).encode()
    if len(encoded) > 900000:
        raise ValueError("Snapshot exceeds guest transfer limit")
    result = read("qm", "guest", "exec", "100", "--pass-stdin", "1", "--timeout", "8",
                  "--", "/usr/local/libexec/dumq-receive", payload=encoded)
    if result.get("exitcode") != 0:
        raise RuntimeError("Guest did not accept snapshot")
