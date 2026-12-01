"""Worker latency & packet loss: ICMP (raw/datagram socket, fallback perintah `ping`) atau TCP connect."""
import collections
import os
import random
import re
import shutil
import socket
import struct
import subprocess
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from .util import beat, log

PING_LIVE = {}   # key -> state
SPARK_LEN = 40


def _checksum(b):
    if len(b) % 2:
        b += b"\0"
    s = sum(struct.unpack("!%dH" % (len(b) // 2), b))
    s = (s >> 16) + (s & 0xFFFF)
    s += s >> 16
    return (~s) & 0xFFFF


def _packet(ident, seq):
    payload = struct.pack("!d", time.time()) + b"NOCMON" * 4
    hdr = struct.pack("!BBHHH", 8, 0, 0, ident, seq)
    cs = _checksum(hdr + payload)
    return struct.pack("!BBHHH", 8, 0, cs, ident, seq) + payload


def detect_mode():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_RAW, socket.IPPROTO_ICMP)
        s.close()
        return "raw"
    except (PermissionError, OSError):
        pass
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM, socket.IPPROTO_ICMP)
        s.close()
        return "dgram"
    except (PermissionError, OSError):
        pass
    if shutil.which("ping"):
        return "exec"
    return "tcp-only"


def icmp_socket(host, count, timeout, mode, gap=0.2):
    addr = socket.gethostbyname(host)
    kind = socket.SOCK_RAW if mode == "raw" else socket.SOCK_DGRAM
    s = socket.socket(socket.AF_INET, kind, socket.IPPROTO_ICMP)
    ident = random.randint(1, 0xFFFF)
    rtts = []
    try:
        for seq in range(1, count + 1):
            t0 = time.time()
            s.sendto(_packet(ident, seq), (addr, 0))
            got = None
            deadline = t0 + timeout
            while True:
                left = deadline - time.time()
                if left <= 0:
                    break
                s.settimeout(left)
                try:
                    data, src = s.recvfrom(2048)
                except socket.timeout:
                    break
                if src[0] != addr:
                    continue
                if mode == "raw":
                    ihl = (data[0] & 0x0F) * 4
                    data = data[ihl:]
                if len(data) < 8:
                    continue
                typ, _code, _cs, rid, rseq = struct.unpack("!BBHHH", data[:8])
                if typ != 0 or rseq != seq:
                    continue
                if mode == "raw" and rid != ident:
                    continue
                got = (time.time() - t0) * 1000.0
                break
            rtts.append(got)
            rest = gap - (time.time() - t0)
            if seq < count and rest > 0:
                time.sleep(rest)
    finally:
        s.close()
    return rtts


_PING_RE = re.compile(r"icmp_seq=(\d+).*?time[=<]([\d.]+)")


def icmp_exec(host, count, timeout):
    cmd = ["ping", "-n", "-c", str(count), "-i", "0.2", "-W", str(max(1, int(round(timeout)))), host]
    try:
        p = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=count * (timeout + 0.5) + 3,
                           env=dict(os.environ, LC_ALL="C"))
        out = p.stdout.decode("utf-8", "replace")
    except subprocess.TimeoutExpired:
        return [None] * count
    got = {int(m.group(1)): float(m.group(2)) for m in _PING_RE.finditer(out)}
    return [got.get(i) for i in range(1, count + 1)]


def tcp_ping(host, port, count, timeout, gap=0.2):
    rtts = []
    for i in range(count):
        t0 = time.time()
        try:
            s = socket.create_connection((host, port), timeout=timeout)
            rtts.append((time.time() - t0) * 1000.0)
            s.close()
        except OSError:
            rtts.append(None)
        if i < count - 1:
            time.sleep(gap)
    return rtts


def summarize(rtts):
    ok = [r for r in rtts if r is not None]
    n = len(rtts) or 1
    res = {"sent": len(rtts), "recv": len(ok), "loss": round(100.0 * (n - len(ok)) / n, 1),
           "rtt": None, "min": None, "max": None, "jitter": None}
    if ok:
        res["rtt"] = round(sum(ok) / len(ok), 2)
        res["min"] = round(min(ok), 2)
        res["max"] = round(max(ok), 2)
        if len(ok) > 1:
            res["jitter"] = round(sum(abs(ok[i] - ok[i - 1]) for i in range(1, len(ok))) / (len(ok) - 1), 2)
        else:
            res["jitter"] = 0.0
    return res


class PingWorker(threading.Thread):
    def __init__(self, cfg, db, alerts):
        super().__init__(name="pinger", daemon=True)
        self.cfg, self.db, self.alerts = cfg, db, alerts
        self.mode = detect_mode()
        self.ex = ThreadPoolExecutor(max_workers=12, thread_name_prefix="ping")
        self.spark = {}
        log.info("ping worker mode: %s", self.mode)

    def targets(self, cfg):
        out = []
        for r in cfg["routers"]:
            if r["enabled"] and r["ping"] and r["host"]:
                out.append({"key": "r:" + r["id"], "name": r["name"], "host": r["host"], "rid": r["id"]})
        for t in cfg["ping"]["targets"]:
            out.append({"key": "t:" + t["host"], "name": t["name"], "host": t["host"], "rid": ""})
        return out

    def probe(self, t, count, timeout):
        host = t["host"]
        try:
            if host.startswith("tcp://"):
                h, p = host[6:].rsplit(":", 1)
                rtts = tcp_ping(h.strip("[]"), int(p), count, timeout)
                method = "tcp"
            elif self.mode in ("raw", "dgram"):
                rtts = icmp_socket(host, count, timeout, self.mode)
                method = "icmp"
            elif self.mode == "exec":
                rtts = icmp_exec(host, count, timeout)
                method = "icmp"
            else:
                rtts = tcp_ping(host, 80, count, timeout)
                method = "tcp"
            res = summarize(rtts)
            res["error"] = ""
        except Exception as e:
            res = summarize([None] * count)
            res["error"] = str(e)[:200]
            method = "?"
        res["method"] = method
        return res

    def run(self):
        while True:
            cfg = self.cfg.snapshot()
            pc = cfg["ping"]
            t0 = time.time()
            if not pc["enabled"]:
                PING_LIVE.clear()
                beat("pinger", mode=self.mode, enabled=False)
                time.sleep(10)
                continue
            try:
                tg = self.targets(cfg)
                futs = {t["key"]: (t, self.ex.submit(self.probe, t, pc["count"], pc["timeout"])) for t in tg}
                now = int(time.time())
                rows = []
                for key, (t, f) in futs.items():
                    r = f.result()
                    sp = self.spark.setdefault(key, collections.deque(maxlen=SPARK_LEN))
                    sp.append(r["rtt"])
                    PING_LIVE[key] = dict(t, ts=now, spark=list(sp), **r)
                    rows.append((now, key, r["rtt"], r["min"], r["max"], r["jitter"], r["loss"]))
                for k in [k for k in PING_LIVE if k not in futs]:
                    PING_LIVE.pop(k, None)
                    self.spark.pop(k, None)
                if rows:
                    self.db.write(lambda c: c.executemany(
                        "INSERT INTO ping_raw(ts,target,rtt,rtt_min,rtt_max,jitter,loss) VALUES(?,?,?,?,?,?,?)", rows))
                if self.alerts:
                    self._alerts(cfg)
                beat("pinger", mode=self.mode, targets=len(tg), enabled=True,
                     took_ms=int((time.time() - t0) * 1000))
            except Exception as e:
                log.exception("ping worker error")
                beat("pinger", ok=False, error=str(e), mode=self.mode)
            time.sleep(max(1.0, pc["interval"] - (time.time() - t0)))

    def _alerts(self, cfg):
        a = cfg["alerts"]
        from .poller import LIVE
        for key, s in list(PING_LIVE.items()):
            rid = s["rid"]
            label = s["name"] if not rid else "ping ke router %s" % s["name"]
            # jika router memang down via SNMP, alert router_down sudah mewakili
            router_down = bool(rid and LIVE.get(rid) and not LIVE[rid].get("ok"))
            loss_bad = None if router_down else s["loss"] >= a["loss_thr"]
            self.alerts.check("ping:%s:loss" % key, rid, "loss", loss_bad, s["name"],
                              "Packet loss tinggi %s (%.0f%%)" % (label, s["loss"]),
                              "Packet loss %s normal (%.0f%%)" % (label, s["loss"]),
                              "Target %s · ambang %d%%" % (s["host"], a["loss_thr"]), "warning",
                              enabled=a["rule_ping"])
            lat_bad = None if s["rtt"] is None else s["rtt"] > a["latency_thr"]
            self.alerts.check("ping:%s:lat" % key, rid, "latency", lat_bad, s["name"],
                              "Latency tinggi %s (%.0f ms)" % (label, s["rtt"] or 0),
                              "Latency %s normal (%.0f ms)" % (label, s["rtt"] or 0),
                              "Target %s · ambang %d ms" % (s["host"], a["latency_thr"]), "warning",
                              enabled=a["rule_ping"])
