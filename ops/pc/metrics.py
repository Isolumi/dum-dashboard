"""Private, append-only Tailscale telemetry. This listener has no command protocol."""
import json
import math
import secrets
import socket
import sqlite3
import threading
import time
from collections import deque
from contextlib import closing

DAY = 86400000
COLUMNS = "time,cpu,temp,gpu,gpuTemp,ram,total,vram,capacity,watts,busy,allowed"
FIELDS = COLUMNS.split(",")
RANGES = {60: 10000, 1440: 240000, 10080: 1680000}


def now_ms():
    return time.time_ns() // 1000000


def validate(row):
    if set(row) != set(FIELDS) or type(row["time"]) is not int:
        raise ValueError()
    if type(row["allowed"]) is not bool or (row["busy"] is not None and type(row["busy"]) is not bool):
        raise ValueError()
    for key in FIELDS[1:-2]:
        n = row[key]
        if n is None and key not in ("cpu", "ram", "total"):
            continue
        if type(n) not in (int, float) or not -100 <= n <= 100000 or not math.isfinite(n):
            raise ValueError()
        if key in ("cpu", "gpu") and not 0 <= n <= 100:
            raise ValueError()
    if not 0 <= row["ram"] <= row["total"] or row["total"] <= 0:
        raise ValueError()


class History:
    def __init__(self, path):
        self.path = path
        self.ready = threading.Condition()
        self.recent = deque(maxlen=180)
        self.last_cleanup = 0
        self.writer = None
        with closing(sqlite3.connect(path)) as db:
            db.execute("PRAGMA journal_mode=WAL")
            db.execute("CREATE TABLE IF NOT EXISTS readings (time INTEGER PRIMARY KEY, " +
                       COLUMNS.split(",", 1)[1] + ")")
            db.execute("DELETE FROM readings WHERE time < ?", (now_ms()-7*DAY,))
            db.commit()
            for values in reversed(db.execute("SELECT " + COLUMNS +
                                              " FROM readings ORDER BY time DESC LIMIT 180").fetchall()):
                row = dict(zip(FIELDS, values))
                if row["busy"] is not None:
                    row["busy"] = bool(row["busy"])
                row["allowed"] = bool(row["allowed"])
                self.recent.append(row)

    def save(self, batch, now):
        if type(batch) is not list or not 1 <= len(batch) <= 30:
            raise ValueError()
        rows = []
        latest = self.recent[-1]["time"] if self.recent else 0
        for row in batch:
            validate(row)
            # A reconnect may replay an acknowledged batch. Never stamp it with arrival time.
            if row["time"] - latest < 500 or not now-16*60000 <= row["time"] <= now+3000:
                continue
            rows.append(row)
            latest = row["time"]
        if not rows:
            return
        # Keep a single writer on the receive thread. Don't recreate and checkpoint
        # the SQLite WAL at every two-second tick.
        if self.writer is None:
            self.writer = sqlite3.connect(self.path)
        with self.writer as db:
            db.executemany("INSERT INTO readings VALUES (" + ",".join("?" for _ in FIELDS) + ")",
                           [[r[k] for k in FIELDS] for r in rows])
            if now - self.last_cleanup >= 3600000:
                db.execute("DELETE FROM readings WHERE time < ?", (now-7*DAY,))
                self.last_cleanup = now
        with self.ready:
            self.recent.extend(rows)
            self.ready.notify_all()

    def read(self):
        with self.ready:
            return list(self.recent)

    def history(self, minutes):
        width = RANGES[minutes]
        end = now_ms()
        start = end - minutes * 60000
        with closing(sqlite3.connect(self.path)) as db:
            points = db.execute("""
                SELECT MIN(time), MAX(time), COUNT(*), ROUND(AVG(cpu),1), ROUND(AVG(gpu),1),
                       ROUND(AVG(100.0*ram/total),1)
                FROM readings WHERE time BETWEEN ? AND ?
                GROUP BY (time-?)/? ORDER BY MIN(time)
            """, (start, end, start, width)).fetchall()
        return dict(start=start, end=end, bucket=width, points=points)


def receive(listener, pc, token, history):
    # One writer. The Tailscale source check is independent of the write-only credential.
    while True:
        conn, addr = listener.accept()
        with conn:
            if addr[0] != pc:
                continue
            conn.settimeout(10)
            try:
                with conn.makefile("rb") as stream:
                    while True:
                        line = stream.readline(16384)
                        if not line.endswith(b"\n"):
                            break
                        key, rows = json.loads(line)
                        if not isinstance(key, str) or not secrets.compare_digest(key, token):
                            break
                        history.save(rows, now_ms())
                        conn.sendall(b"K")
            except (OSError, ValueError, KeyError, TypeError, OverflowError, RecursionError):
                continue
            except sqlite3.Error:
                print("PC history write failed", flush=True)
                time.sleep(1)


def listen(host, pc, token, history):
    if len(token) < 40:
        raise ValueError("Missing metrics credential")
    listener = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    listener.setsockopt(socket.SOL_SOCKET, socket.SO_BINDTODEVICE, b"tailscale0")
    listener.bind((host, 9741))
    listener.listen(4)
    threading.Thread(target=receive, args=(listener, pc, token, history), daemon=True).start()
