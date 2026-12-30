#!/usr/bin/python3 -I
"""Log just the latest telemetry sample in the confined guest agent's log directory."""
import json
import os
import sys

path = "/var/log/qemu-ga/dumq/latest.json"
raw = sys.stdin.buffer.read(900001)
if len(raw) > 900000 or not isinstance(json.loads(raw).get("vms"), list):
    sys.exit(1)
os.umask(0o027)
fd = os.open(path + ".new", os.O_WRONLY | os.O_NOFOLLOW | os.O_CREAT | os.O_TRUNC, 0o640)
with os.fdopen(fd, "wb") as f:
    f.write(raw)
os.replace(path + ".new", path)
