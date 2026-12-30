"""Fedora sampler. Run --publish as a user service, or once via SSH before power-off."""
import ctypes as ct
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


# Keep this file self-contained: dumachine also sends it over SSH for the
# independent power-off check. Layouts below match the Linux nvml.h ABI.
class Utilization(ct.Structure):
    _fields_ = [("gpu", ct.c_uint), ("memory", ct.c_uint)]


class MemoryV2(ct.Structure):
    _fields_ = [("version", ct.c_uint), ("total", ct.c_ulonglong),
                ("reserved", ct.c_ulonglong), ("free", ct.c_ulonglong),
                ("used", ct.c_ulonglong)]


class FieldValue(ct.Structure):
    # The value union occupies eight bytes. Only read it for NVML_VALUE_TYPE_DOUBLE.
    _fields_ = [("field", ct.c_uint), ("scope", ct.c_uint), ("timestamp", ct.c_longlong),
                ("latency", ct.c_longlong), ("kind", ct.c_int), ("result", ct.c_int),
                ("value", ct.c_double)]


def gpu_busy(utilization, process_count):
    if process_count or (utilization is not None and utilization >= 50):
        return True
    if process_count == 0 and utilization is not None:
        return False
    return None


class Nvidia:
    def __init__(self):
        self.lib = None
        self.device = ct.c_void_p()

    def close(self):
        if self.lib is not None:
            self.lib.nvmlShutdown()
            self.lib = None

    def connect(self):
        lib = ct.CDLL("libnvidia-ml.so.1")
        # Only read functions are bound. Missing optional queries stay unknown.
        handle = ct.c_void_p
        uint = ct.c_uint
        ptr = ct.POINTER
        signatures = {
            "nvmlInit_v2": [],
            "nvmlShutdown": [],
            "nvmlDeviceGetHandleByIndex_v2": [uint, ptr(handle)],
            "nvmlDeviceGetUtilizationRates": [handle, ptr(Utilization)],
            "nvmlDeviceGetMemoryInfo_v2": [handle, ptr(MemoryV2)],
            "nvmlDeviceGetPowerUsage": [handle, ptr(uint)],
            "nvmlDeviceGetTemperature": [handle, ct.c_int, ptr(uint)],
            "nvmlDeviceGetFieldValues": [handle, ct.c_int, ptr(FieldValue)],
            "nvmlDeviceGetComputeRunningProcesses_v3": [handle, ptr(uint), ct.c_void_p],
        }
        for name, args in signatures.items():
            function = getattr(lib, name, None)
            if function is not None:
                function.argtypes = args
                function.restype = ct.c_int
        if lib.nvmlInit_v2() != 0:
            return False
        self.lib = lib
        if lib.nvmlDeviceGetHandleByIndex_v2(0, ct.byref(self.device)) != 0:
            self.close()
            return False
        return True

    def read(self):
        try:
            if self.lib is None and not self.connect():
                return {}
            return self.query()
        except (OSError, AttributeError, ct.ArgumentError):
            self.close()
            return {}

    def query(self):
        lost = False

        def call(name, *args):
            nonlocal lost
            fn = getattr(self.lib, name, None)
            if fn is None or lost:
                return None
            code = fn(self.device, *args)
            lost = code in (1, 15, 999)  # uninitialized, GPU lost, driver error
            return code

        result = {}
        rates = Utilization()
        if call("nvmlDeviceGetUtilizationRates", ct.byref(rates)) == 0 and rates.gpu <= 100:
            result["gpu"] = rates.gpu

        # A count-only query avoids copying process details. A non-empty result
        # normally returns NVML_ERROR_INSUFFICIENT_SIZE for the null buffer.
        count = ct.c_uint()
        code = call("nvmlDeviceGetComputeRunningProcesses_v3", ct.byref(count), None)
        processes = count.value if code == 0 or (code == 7 and count.value > 0) else None
        result["busy"] = gpu_busy(result.get("gpu"), processes)

        memory = MemoryV2(ct.sizeof(MemoryV2) | (2 << 24))
        if call("nvmlDeviceGetMemoryInfo_v2", ct.byref(memory)) == 0 and memory.total:
            result["vram"] = round(memory.used / 2**30, 1)
            result["capacity"] = round(memory.total / 2**30, 1)
        power = ct.c_uint()
        if call("nvmlDeviceGetPowerUsage", ct.byref(power)) == 0:
            result["watts"] = round(power.value / 1000)

        field = FieldValue(308)  # NVML_FI_DEV_GPU_TEMP, degrees Celsius
        if (call("nvmlDeviceGetFieldValues", 1, ct.byref(field)) == 0
                and field.result == 0 and field.kind == 0 and -100 <= field.value <= 200):
            result["gpuTemp"] = round(field.value, 2)
        else:
            temp = ct.c_uint()
            if call("nvmlDeviceGetTemperature", 0, ct.byref(temp)) == 0:
                result["gpuTemp"] = temp.value

        if lost:
            self.close()
            return {}
        return result


class GpuWorker:
    """A stalled driver must not stop CPU samples or return a previous busy flag."""
    def __init__(self, *, once=False):
        self.once = once
        self.request = threading.Event()
        self.done = threading.Event()
        self.done.set()
        threading.Thread(target=self.run, daemon=True).start()

    def run(self):
        gpu = Nvidia()
        while True:
            self.request.wait()
            self.request.clear()
            self.result = gpu.read()
            if self.once:
                gpu.close()
                self.done.set()
                return
            self.done.set()

    def read(self):
        if not self.done.is_set():
            return {}
        self.done.clear()
        self.request.set()
        return self.result if self.done.wait(1) else {}


def collect(previous, permitted, gpu):
    end, idle = cpu()
    stamp = time.time_ns() // 1_000_000
    mem = {line.split(":")[0]: int(line.split()[1]) for line in
           Path("/proc/meminfo").read_text().splitlines() if line.startswith(("MemTotal:", "MemAvailable:"))}
    sample = dict(time=stamp, cpu=round(100 * (1 - (idle-previous[1])/max(1, end-previous[0])), 1),
                  ram=round((mem["MemTotal"] - mem["MemAvailable"]) / 1048576, 1),
                  total=round(mem["MemTotal"] / 1048576, 1), temp=temperature(), allowed=permitted,
                  gpu=None, gpuTemp=None, watts=None, vram=None, capacity=None, busy=None)
    sample.update(gpu.read())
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
    gpu = GpuWorker()
    permitted = allowed()
    check = time.monotonic() + 60
    start = cpu()
    deadline = time.monotonic() + 0.2
    while sender.is_alive():
        time.sleep(max(0, deadline - time.monotonic()))
        sample, start = collect(start, permitted, gpu)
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
        # This check has its own timeout, well inside the bridge's SSH deadline.
        print(json.dumps(collect(start, allowed(), GpuWorker(once=True))[0]))
