"""Utilitas bersama: versi, logging (ring buffer untuk halaman Diagnostik), registry kesehatan thread."""
import collections
import logging
import sys
import threading
import time

VERSION = "2.10.3"
START_TS = time.time()

LOG_RING = collections.deque(maxlen=400)
_ring_lock = threading.Lock()


class RingHandler(logging.Handler):
    def emit(self, record):
        try:
            msg = record.getMessage()
            if record.exc_info:
                msg += " | " + logging.Formatter().formatException(record.exc_info).splitlines()[-1]
            with _ring_lock:
                LOG_RING.append({"ts": int(record.created), "level": record.levelname,
                                 "src": record.name, "msg": msg[:600]})
        except Exception:
            pass


def setup_logging(level=logging.INFO):
    root = logging.getLogger()
    root.setLevel(level)
    for h in list(root.handlers):
        root.removeHandler(h)
    sh = logging.StreamHandler(sys.stdout)
    sh.setFormatter(logging.Formatter("%(asctime)s %(levelname)-7s %(name)s: %(message)s", "%Y-%m-%d %H:%M:%S"))
    root.addHandler(sh)
    root.addHandler(RingHandler())


def recent_logs(limit=200):
    with _ring_lock:
        return list(LOG_RING)[-limit:]


log = logging.getLogger("nocmon")

# ---------------- Registry kesehatan thread ----------------
HEALTH = {}
_health_lock = threading.Lock()


def beat(name, ok=True, error=None, **info):
    now = time.time()
    with _health_lock:
        d = HEALTH.get(name)
        if d is None:
            d = HEALTH[name] = {"name": name, "runs": 0, "errors": 0, "started": now,
                                "last": 0, "last_ok": 0, "ok": True, "error": ""}
        d["runs"] += 1
        d["last"] = now
        d["ok"] = bool(ok)
        if ok:
            d["last_ok"] = now
            d["error"] = ""
        else:
            d["errors"] += 1
            d["error"] = str(error or "")[:300]
        d.update(info)


def health_drop(name):
    with _health_lock:
        HEALTH.pop(name, None)


def health_snapshot():
    with _health_lock:
        return [dict(v) for v in HEALTH.values()]


def fmt_dur(sec):
    sec = int(max(0, sec or 0))
    d, sec = divmod(sec, 86400)
    h, sec = divmod(sec, 3600)
    m, s = divmod(sec, 60)
    parts = []
    if d:
        parts.append("%d hari" % d)
    if h:
        parts.append("%d jam" % h)
    if m and not d:
        parts.append("%d mnt" % m)
    if not d and not h:
        parts.append("%d dtk" % s)
    return " ".join(parts) or "0 dtk"


def fmt_bps(v):
    if v is None:
        return "—"
    v = float(v)
    for unit, div in (("Gbps", 1e9), ("Mbps", 1e6), ("Kbps", 1e3)):
        if v >= div:
            return "%.2f %s" % (v / div, unit)
    return "%.0f bps" % v
