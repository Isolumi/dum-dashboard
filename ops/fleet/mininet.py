#!/usr/bin/python3 -I
"""Forced command. Only emit RAM and filesystem counters in bytes."""
import json
import os

with open("/proc/meminfo") as source:
    mem = {s.split(":")[0]: int(s.split()[1]) * 1024 for s in source
           if s.startswith(("MemTotal:", "MemAvailable:"))}
fs = os.statvfs("/")
print(json.dumps([mem["MemTotal"] - mem["MemAvailable"], mem["MemTotal"],
                  (fs.f_blocks - fs.f_bfree) * fs.f_frsize, fs.f_blocks * fs.f_frsize]))
