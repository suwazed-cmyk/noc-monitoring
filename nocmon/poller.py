"""Poller SNMP multi-router: satu thread per router, walk paralel via ThreadPoolExecutor."""
import collections
import threading
import time
from concurrent.futures import ThreadPoolExecutor

from .snmp import Snmp, SnmpError, SnmpTimeout
from .util import beat, fmt_bps, health_drop, log

O = {
    # system
    "sysDescr": "1.3.6.1.2.1.1.1.0", "sysUpTime": "1.3.6.1.2.1.1.3.0", "sysName": "1.3.6.1.2.1.1.5.0",
    "hrUptime": "1.3.6.1.2.1.25.1.1.0",
    "mtVolt": "1.3.6.1.4.1.14988.1.1.3.8.0", "mtTemp": "1.3.6.1.4.1.14988.1.1.3.10.0",
    "mtCpuTemp": "1.3.6.1.4.1.14988.1.1.3.11.0",
    "mtVersion": "1.3.6.1.4.1.14988.1.1.4.4.0", "mtBoard": "1.3.6.1.4.1.14988.1.1.7.8.0",
    "mtSerial": "1.3.6.1.4.1.14988.1.1.7.3.0",
    "pppActive": "1.3.6.1.4.1.9.9.150.1.1.1.0",  # CISCO-AAA-SESSION-MIB (didukung RouterOS)
    # tabel
    "hrCpu": "1.3.6.1.2.1.25.3.3.1.2",
    "hrStType": "1.3.6.1.2.1.25.2.3.1.2", "hrStDescr": "1.3.6.1.2.1.25.2.3.1.3",
    "hrStUnits": "1.3.6.1.2.1.25.2.3.1.4", "hrStSize": "1.3.6.1.2.1.25.2.3.1.5", "hrStUsed": "1.3.6.1.2.1.25.2.3.1.6",
    "mtGaugeName": "1.3.6.1.4.1.14988.1.1.3.100.1.2", "mtGaugeVal": "1.3.6.1.4.1.14988.1.1.3.100.1.3",
    "mtGaugeUnit": "1.3.6.1.4.1.14988.1.1.3.100.1.4",
    "mtHotspot": "1.3.6.1.4.1.14988.1.1.5.1.1",
    # interface
    "ifDescr": "1.3.6.1.2.1.2.2.1.2", "ifType": "1.3.6.1.2.1.2.2.1.3", "ifSpeed": "1.3.6.1.2.1.2.2.1.5",
    "ifAdmin": "1.3.6.1.2.1.2.2.1.7", "ifOper": "1.3.6.1.2.1.2.2.1.8",
    "ifInDisc": "1.3.6.1.2.1.2.2.1.13", "ifInErr": "1.3.6.1.2.1.2.2.1.14",
    "ifOutDisc": "1.3.6.1.2.1.2.2.1.19", "ifOutErr": "1.3.6.1.2.1.2.2.1.20",
    "in32": "1.3.6.1.2.1.2.2.1.10", "out32": "1.3.6.1.2.1.2.2.1.16",
    "ifName": "1.3.6.1.2.1.31.1.1.1.1", "hcIn": "1.3.6.1.2.1.31.1.1.1.6", "hcOut": "1.3.6.1.2.1.31.1.1.1.10",
    "ifHighSpeed": "1.3.6.1.2.1.31.1.1.1.15", "ifAlias": "1.3.6.1.2.1.31.1.1.1.18",
}
SCALARS = ["sysName", "sysDescr", "sysUpTime", "hrUptime", "mtVolt", "mtTemp", "mtCpuTemp", "mtVersion", "mtBoard",
           "pppActive"]
WAN_WORDS = ("wan", "isp", "internet", "starlink", "uplink", "indihome", "upstream")
TUNNEL_PREFIX = ("<l2tp", "<sstp", "<ovpn", "<pptp", "<gre", "l2tp", "sstp", "ovpn", "pptp", "wg", "wireguard",
                 "eoip", "gre", "ipip", "zerotier", "zt", "6to4", "vxlan")

LIVE = {}           # rid -> state dict (diganti utuh tiap polling, aman dibaca tanpa lock)
SPARK_LEN = 40


def auto_group(name, typ):
    n = (name or "").lower()
    if n.startswith("<pppoe") or n.startswith("pppoe") or typ == 23:
        return "pppoe"
    if any(n.startswith(p) for p in TUNNEL_PREFIX) or typ in (131, 150, 166):
        return "tunnel"
    if typ == 135 or "vlan" in n:
        return "vlan"
    if typ == 209 or n.startswith("bridge") or n.startswith("br-") or n.startswith("br_"):
        return "bridge"
    if typ == 71 or n.startswith("wlan") or n.startswith("wifi") or n.startswith("cap"):
        return "wireless"
    if typ in (6, 62, 69, 117) or n.startswith(("ether", "sfp", "combo", "qsfp", "eth")):
        return "ethernet"
    return "other"


def _delta(cur, old, bits):
    if cur is None or old is None:
        return None
    d = cur - old
    if d < 0:
        if bits == 32:
            d += 1 << 32
        else:
            return None  # counter 64-bit mundur = di-reset, bukan wrap
    return d



def ping_reach(rid, cfg):
    """Membedakan router mati dari SNMP yang tidak menjawab, memakai hasil ping terbaru:
    "snmp" = router membalas ping (hidup), "offline" = ping 100% hilang, "unknown" = ping tidak aktif/basi."""
    from .pinger import PING_LIVE
    p = PING_LIVE.get("r:" + rid)
    if not p or not p.get("ts") or p.get("loss") is None:
        return "unknown"
    if time.time() - p["ts"] > max(90, cfg["ping"]["interval"] * 4):
        return "unknown"
    return "snmp" if p["loss"] < 100 else "offline"


class Collector:
    META_EVERY = 60
    HOTSPOT_EVERY = 30

    def __init__(self, rid, host, community, port, timeout, retries, max_rep=8):
        self.rid = rid
        self.args = (host, community, port, timeout, retries)
        self.max_rep = max_rep
        self.base_com = community
        self.ex = ThreadPoolExecutor(max_workers=6, thread_name_prefix="snmp-%s" % rid)
        self.meta_ts = 0
        self.names, self.aliases, self.types, self.speed32 = {}, {}, {}, {}
        self.st_ram = self.st_disk = None
        self.st_units, self.st_size = {}, {}
        self.gauges = {}
        self.hs_col = None
        self.hs_ts = 0
        self.hs_count = None
        self.ppp_names = None  # nama user dari interface <pppoe-NAMA>; None = belum diketahui
        self.ppp_active = None
        self.hs_note = ""
        self.last_opt = {"hotspot": None}  # hasil walk pelengkap terakhir (cadangan saat timeout)
        self.mode64 = True
        self.meta_changed = False

    def close(self):
        self.ex.shutdown(wait=False)

    def snmp(self):
        h, c, p, t, r = self.args
        return Snmp(h, c, p, t, r, self.max_rep)

    def _walk(self, oid):
        with self.snmp() as s:
            return s.walk(oid)

    def _walk_t(self, oid):
        with self.snmp() as s:
            r = s.walk(oid)
        return r, time.time()

    def _opt(self, fut, default=None, key=None):
        # Walk pelengkap. Timeout di jalur lossy tidak menggagalkan seluruh poll bila hasil sebelumnya ada:
        # dipakai nilai terakhir (dicatat DEBUG). Tanpa hasil sebelumnya, timeout tetap diteruskan.
        try:
            res = fut.result()
        except SnmpTimeout as e:
            if key is not None and key in self.last_opt:
                log.debug("[%s] walk %s timeout, pakai hasil sebelumnya: %s", self.rid, key, e)
                return self.last_opt[key]
            raise
        except Exception as e:
            log.debug("[%s] walk opsional gagal (poll tetap jalan): %s", self.rid, e)
            return default
        if key is not None:
            self.last_opt[key] = res
        return res

    def _refresh_meta(self):
        f = {k: self.ex.submit(self._walk, O[k]) for k in
             ("ifName", "ifAlias", "ifType", "ifSpeed", "hrStType", "hrStDescr", "hrStUnits", "hrStSize",
              "mtGaugeName", "mtGaugeUnit")}
        names = self._opt(f["ifName"], {}, "ifName") or {}
        if not names:
            names = self._walk(O["ifDescr"])
        names = {k: str(v).strip() for k, v in names.items()}
        changed = names != self.names
        self.names = names
        self.aliases = {k: str(v).strip() for k, v in (self._opt(f["ifAlias"], {}, "ifAlias") or {}).items()}
        self.types = {k: int(v or 0) for k, v in (self._opt(f["ifType"], {}, "ifType") or {}).items()}
        self.speed32 = {k: int(v or 0) for k, v in (self._opt(f["ifSpeed"], {}, "ifSpeed") or {}).items()}
        stt = self._opt(f["hrStType"], {}, "hrStType") or {}
        std = self._opt(f["hrStDescr"], {}, "hrStDescr") or {}
        self.st_units = {k: int(v or 1) for k, v in (self._opt(f["hrStUnits"], {}, "hrStUnits") or {}).items()}
        self.st_size = {k: int(v or 0) for k, v in (self._opt(f["hrStSize"], {}, "hrStSize") or {}).items()}
        self.st_ram = self.st_disk = None
        for k in sorted(set(stt) | set(std), key=lambda x: int(x) if x.isdigit() else 0):
            t = str(stt.get(k, ""))
            d = str(std.get(k, "")).lower()
            if self.st_ram is None and (t.endswith(".25.2.1.2") or "memory" in d or d == "ram"):
                self.st_ram = k
            elif self.st_disk is None and (t.endswith(".25.2.1.4") or "disk" in d or "flash" in d):
                self.st_disk = k
        gn = self._opt(f["mtGaugeName"], {}, "mtGaugeName") or {}
        gu = self._opt(f["mtGaugeUnit"], {}, "mtGaugeUnit") or {}
        self.gauges = {k: (str(v), int(gu.get(k, 0) or 0)) for k, v in gn.items()}
        self.meta_ts = time.time()
        self.meta_changed = self.meta_changed or changed

    def _hotspot(self):
        # Tabel hotspot aktif MikroTik pada sebagian RouterOS ikut memuat sesi PPP (PPPoE), sehingga
        # jumlahnya sama dengan PPPoE walau hotspot tidak dipakai. Baris yang cocok dengan sesi
        # <pppoe-NAMA> tidak dihitung. Kolom pembanding dicari sekali dari seluruh tabel lalu diingat.
        names = self.ppp_names
        if names is None:
            return None  # tunggu daftar interface pertama agar tidak sempat tampil angka PPPoE
        base = O["mtHotspot"]
        if not self.hs_col:
            tab = self._walk(base) or {}
            cols = {}
            for k, v in tab.items():
                col, _, idx = k.partition(".")
                cols.setdefault(col, {})[idx] = v
            if not cols:
                self.hs_note = "tabel hotspot kosong"
                return 0
            best = max(cols, key=lambda c: (self._hits(cols[c].values(), names), len(cols[c]), -int(c) if c.isdigit() else 0))
            self.hs_col = best
            r = cols[best]
        else:
            r = self._walk(base + "." + self.hs_col) or {}
        hit = self._hits(r.values(), names)
        n = len(r) - hit
        self.hs_note = "kolom %s · %d baris · %d cocok PPPoE" % (self.hs_col, len(r), hit)
        return n

    @staticmethod
    def _hits(vals, names):
        if not names:
            return 0
        low = {x.lower() for x in names}
        c = 0
        for v in vals:
            v = v.decode("utf-8", "replace") if isinstance(v, bytes) else str(v)
            if v.lower() in low:
                c += 1
        return c

    def poll(self):
        t_start = time.time()
        # 1) scalar sistem — sekaligus cek router hidup (gagal cepat bila tidak terjangkau)
        try:
            with self.snmp() as s:
                sc = s.get_many([O[k] for k in SCALARS])
        except SnmpTimeout:
            # Cadangan: community bawaan MikroTik "public" (cukup /snmp set enabled=yes di router),
            # atau kembali ke community yang diatur bila sebelumnya memakai cadangan.
            h, c, p, t, r = self.args
            alt = "public" if c == self.base_com else self.base_com
            if alt == c:
                raise
            with Snmp(h, alt, p, t, 0, self.max_rep) as s:
                sc = s.get_many([O[k] for k in SCALARS])
            self.args = (h, alt, p, t, r)
            log.info("[%s] SNMP memakai community %s", self.rid, "bawaan (public)" if alt == "public" else "yang diatur")
        sv = {k: sc.get(O[k]) for k in SCALARS}
        if sv["sysName"] is None and sv["sysUpTime"] is None and sv["sysDescr"] is None:
            raise SnmpError("agent tidak mengembalikan data sistem")
        meta_due = (time.time() - self.meta_ts > self.META_EVERY) or not self.names
        f = {}
        hc_oid_in, hc_oid_out = (O["hcIn"], O["hcOut"]) if self.mode64 else (O["in32"], O["out32"])
        f["cin"] = self.ex.submit(self._walk_t, hc_oid_in)
        f["cout"] = self.ex.submit(self._walk_t, hc_oid_out)
        for k in ("ifOper", "ifAdmin", "ifHighSpeed", "ifInErr", "ifOutErr", "ifInDisc", "ifOutDisc", "hrCpu",
                  "hrStUsed", "mtGaugeVal"):
            f[k] = self.ex.submit(self._walk, O[k])
        hs_fut = None
        if time.time() - self.hs_ts > self.HOTSPOT_EVERY:
            hs_fut = self.ex.submit(self._hotspot)
        if meta_due:
            self._refresh_meta()
        cin, t_in = f["cin"].result()
        cout, t_out = f["cout"].result()
        if self.mode64 and not cin and not cout:
            # perangkat tanpa counter 64-bit → turun ke 32-bit
            self.mode64 = False
            cin, t_in = self._walk_t(O["in32"])
            cout, t_out = self._walk_t(O["out32"])
        oper = self._opt(f["ifOper"], {}, "ifOper") or {}
        admin = self._opt(f["ifAdmin"], {}, "ifAdmin") or {}
        hspeed = self._opt(f["ifHighSpeed"], {}, "ifHighSpeed") or {}
        ierr = self._opt(f["ifInErr"], {}, "ifInErr") or {}
        oerr = self._opt(f["ifOutErr"], {}, "ifOutErr") or {}
        idisc = self._opt(f["ifInDisc"], {}, "ifInDisc") or {}
        odisc = self._opt(f["ifOutDisc"], {}, "ifOutDisc") or {}
        cpu = self._opt(f["hrCpu"], {}, "hrCpu") or {}
        used = self._opt(f["hrStUsed"], {}, "hrStUsed") or {}
        gval = self._opt(f["mtGaugeVal"], {}, "mtGaugeVal") or {}
        if hs_fut is not None:
            self.hs_count = self._opt(hs_fut, self.hs_count, "hotspot")
            if self.hs_count is not None:
                self.hs_ts = time.time()  # None = daftar interface belum ada → coba lagi di polling berikut
        if not self.names and not cin:
            raise SnmpError("tidak ada data interface")
        idxs = set(self.names) | set(cin)
        if any(i not in self.names for i in cin):
            self.meta_ts = 0  # ada interface baru (mis. sesi PPPoE) → refresh nama di polling berikutnya

        ifs = []
        for idx in sorted(idxs, key=lambda x: int(x) if x.isdigit() else 0):
            name = self.names.get(idx) or ("if" + idx)
            hs = int(hspeed.get(idx, 0) or 0)
            if not hs:
                s32 = self.speed32.get(idx, 0)
                hs = int(s32 / 1e6) if s32 and s32 < 4294967295 else 0
            ifs.append({
                "idx": idx, "name": name, "snmp_alias": self.aliases.get(idx, ""), "type": self.types.get(idx, 0),
                "admin": str(admin.get(idx, 1)) == "1", "up": str(oper.get(idx, 1)) == "1", "speed": hs,
                "in": cin.get(idx), "out": cout.get(idx),
                "ierr": ierr.get(idx), "oerr": oerr.get(idx), "idisc": idisc.get(idx), "odisc": odisc.get(idx),
                "dynamic": name.startswith("<"),
            })

        # sistem
        cpu_vals = [int(v) for v in cpu.values() if isinstance(v, int)]
        sysd = {
            "name": sv["sysName"] or self.args[0], "descr": (sv["sysDescr"] or "").strip(),
            "uptime": (sv["hrUptime"] if isinstance(sv["hrUptime"], int) and sv["hrUptime"] else sv["sysUpTime"]),
            "version": sv["mtVersion"] or "", "board": sv["mtBoard"] or "",
            "cpu": round(sum(cpu_vals) / len(cpu_vals), 1) if cpu_vals else None,
            "cores": len(cpu_vals),
            "mem_used": None, "mem_total": None, "disk_used": None, "disk_total": None,
            "temp": None, "cpu_temp": None, "volt": None,
            "pppoe": None, "ppp": sv["pppActive"] if isinstance(sv["pppActive"], int) else None,
            "hotspot": self.hs_count, "hotspot_note": self.hs_note,
        }
        if sysd["uptime"] is not None:
            sysd["uptime"] = int(sysd["uptime"]) // 100
        for key, st in (("mem", self.st_ram), ("disk", self.st_disk)):
            if st is not None and st in self.st_size:
                u = self.st_units.get(st, 1)
                sysd[key + "_total"] = self.st_size[st] * u
                if st in used:
                    sysd[key + "_used"] = int(used[st]) * u
        # health: RouterOS 7 (gauge table) lalu fallback RouterOS 6 (scalar)
        if self.gauges and gval:
            temps = []
            for k, (gname, unit) in self.gauges.items():
                v = gval.get(k)
                if not isinstance(v, int):
                    continue
                gl = gname.lower()
                if unit == 1:
                    if "cpu" in gl:
                        sysd["cpu_temp"] = float(v)
                    else:
                        prio = 0 if gl.startswith("board") else 1 if gl == "temperature" else 2
                        temps.append((prio, float(v)))
                elif unit == 3 and "volt" in gl and sysd["volt"] is None:
                    sysd["volt"] = v / 10.0
            if temps:
                sysd["temp"] = sorted(temps)[0][1]
        if sysd["temp"] is None and isinstance(sv["mtTemp"], int) and sv["mtTemp"] > 0:
            sysd["temp"] = sv["mtTemp"] / 10.0
        if sysd["cpu_temp"] is None and isinstance(sv["mtCpuTemp"], int) and sv["mtCpuTemp"] > 0:
            sysd["cpu_temp"] = sv["mtCpuTemp"] / 10.0
        if sysd["volt"] is None and isinstance(sv["mtVolt"], int) and sv["mtVolt"] > 0:
            sysd["volt"] = sv["mtVolt"] / 10.0
        if sysd["temp"] is None and sysd["cpu_temp"] is not None:
            sysd["temp"] = sysd["cpu_temp"]
        pp = [i["name"] for i in ifs if i["name"].lower().startswith("<pppoe-")]
        n_pppoe = len(pp)
        self.ppp_names = {n[7:-1] if n.endswith(">") else n[7:] for n in pp}
        self.ppp_active = sysd["ppp"]
        # Tanpa interface <pppoe-…>, pakai jumlah sesi aktif (CISCO-AAA-SESSION-MIB). Di RouterOS angka itu
        # juga memuat user hotspot, jadi dikurangi jumlah hotspot agar router hotspot tidak tampil sebagai PPPoE.
        if n_pppoe:
            sysd["pppoe"] = n_pppoe
        elif isinstance(sysd["ppp"], int):
            sysd["pppoe"] = max(0, sysd["ppp"] - (self.hs_count or 0)) if self.hs_count is not None else None
        else:
            sysd["pppoe"] = None
        if not sysd["version"] and "RouterOS" in sysd["descr"]:
            sysd["version"] = sysd["descr"].replace("RouterOS", "").strip()
        return {"sys": sysd, "ifs": ifs, "ts": (t_in + t_out) / 2.0, "mode64": self.mode64,
                "poll_ms": int((time.time() - t_start) * 1000)}


class RouterPoller(threading.Thread):
    def __init__(self, mgr, rid):
        super().__init__(name="poll-" + rid, daemon=True)
        self.mgr = mgr
        self.rid = rid
        self.stop_ev = threading.Event()

    def stop(self):
        self.stop_ev.set()

    def run(self):
        rid = self.rid
        cfgo, db, alerts = self.mgr.cfg, self.mgr.db, self.mgr.alerts
        col = None
        params = None
        prev = None
        fails = 0
        spark = {}
        last_ok = 0
        last_sys = {}
        last_ifs = []
        hname = "poller:" + rid
        try:
            while not self.stop_ev.is_set():
                cfg = cfgo.snapshot()
                r = next((x for x in cfg["routers"] if x["id"] == rid), None)
                if not r or not r["enabled"] or not r["host"]:
                    break
                p = (r["host"], r["community"], r["snmp_port"], cfg["snmp_timeout"], cfg["snmp_retries"], cfg["snmp_max_rep"])
                if p != params:
                    if col:
                        col.close()
                    col = Collector(rid, *p)
                    params, prev = p, None
                interval = r["poll_interval"] or cfg["poll_interval"]
                t0 = time.time()
                try:
                    data = col.poll()
                    state = self._process(cfg, r, data, prev, spark)
                    state["last_ok"] = last_ok = int(time.time())
                    state["community_used"] = "public" if col.args[1] == "public" else "custom"
                    LIVE[rid] = state
                    prev = data
                    if fails and alerts:
                        log.info("[%s] router kembali terjangkau", r["name"])
                    fails = 0
                    last_sys, last_ifs = state["sys"], state["interfaces"]
                    self._store(db, cfg, r, data, state, col)
                    if alerts:
                        self._alerts(cfg, r, state, alerts)
                    beat(hname, router=r["name"], poll_ms=data["poll_ms"], interval=interval)
                except Exception as e:
                    if isinstance(e, RuntimeError) and "shutdown" in str(e):
                        break  # interpreter sedang berhenti
                    fails += 1
                    err = str(e) or e.__class__.__name__
                    if not isinstance(e, SnmpError):
                        log.exception("[%s] polling error", r["name"])
                    elif fails in (1, 10) or fails % 120 == 0:
                        # hanya poll yang gagal penuh; percobaan walk/retry di dalam poll dicatat DEBUG
                        log.warning("[%s] SNMP gagal (%dx): %s", r["name"], fails, err)
                    else:
                        log.debug("[%s] SNMP gagal (%dx): %s", r["name"], fails, err)
                    for f in last_ifs:
                        f.update({"rin": None, "rout": None, "util": None})
                    LIVE[rid] = {"id": rid, "name": r["name"], "host": r["host"], "ok": False,
                                 "error": "SNMP gagal: %s" % err, "fails": fails, "last_ok": last_ok,
                                 "last_poll": int(time.time()), "poll_ms": int((time.time() - t0) * 1000),
                                 "interval": interval, "sys": last_sys, "interfaces": last_ifs,
                                 "wan": {"rin": None, "rout": None, "ifs": [], "auto": False},
                                 "mode64": None}
                    try:
                        db.exec("INSERT INTO sys_raw(ts,rid,ok,poll_ms) VALUES(?,?,0,?)",
                                (int(time.time()), rid, int((time.time() - t0) * 1000)))
                    except Exception:
                        log.exception("gagal menulis sys_raw")
                    if alerts:
                        a = cfg["alerts"]
                        reach = ping_reach(rid, cfg)
                        if reach == "snmp":
                            kind, sev = "snmp_down", "major"
                            title = "SNMP router %s tidak menjawab (router masih membalas ping)" % r["name"]
                        elif reach == "offline":
                            kind, sev = "router_down", "critical"
                            title = "Router %s offline (tidak membalas ping maupun SNMP)" % r["name"]
                        else:
                            kind, sev = "router_down", "critical"
                            title = "Router %s tidak terjangkau (SNMP timeout)" % r["name"]
                        alerts.check(rid + ":down", rid, kind, True, r["name"], title,
                                     "Router %s kembali online" % r["name"], err, sev,
                                     enabled=a["rule_router_down"])
                    beat(hname, ok=False, error=err, router=r["name"], interval=interval)
                wait = interval - (time.time() - t0)
                self.stop_ev.wait(max(0.5, wait))
        finally:
            if col:
                col.close()
            LIVE.pop(rid, None)
            health_drop(hname)
            self.mgr.thread_done(rid, self)

    # ---------- hitung rate ----------
    def _process(self, cfg, r, data, prev, spark):
        rid = r["id"]
        meta = cfg["iface_meta"].get(rid, {})
        dt = data["ts"] - prev["ts"] if prev else 0.0
        reboot = bool(prev and data["sys"]["uptime"] is not None and prev["sys"]["uptime"] is not None
                      and data["sys"]["uptime"] < prev["sys"]["uptime"])
        bits = 64 if data["mode64"] else 32
        pmap = {f["idx"]: f for f in prev["ifs"]} if prev else {}
        wan_ifs = list(r["wan_ifs"])
        auto = False
        if not wan_ifs:
            cands = [f["idx"] for f in data["ifs"] if not f["dynamic"] and any(
                w in (f["name"] + " " + f["snmp_alias"]).lower() for w in WAN_WORDS)]
            if not cands:
                cands = [f["idx"] for f in data["ifs"] if f["name"].lower() == "ether1"]
            wan_ifs, auto = cands[:4], True
        wan_set = set(wan_ifs)
        out_ifs = []
        alive = set()
        for f in data["ifs"]:
            p = pmap.get(f["idx"])
            rin = rout = bin_ = bout = ein = eout = din = dout = None
            if p and dt >= 1 and not reboot:
                bin_ = _delta(f["in"], p["in"], bits)
                bout = _delta(f["out"], p["out"], bits)
                ein = _delta(f["ierr"], p["ierr"], 32)
                eout = _delta(f["oerr"], p["oerr"], 32)
                din = _delta(f["idisc"], p["idisc"], 32)
                dout = _delta(f["odisc"], p["odisc"], 32)
                lim = max(f["speed"] * 1e6 * 1.6, 1e9) if f["speed"] else 400e9
                if bin_ is not None:
                    rin = bin_ * 8 / dt
                    if rin > lim:
                        rin = bin_ = None
                if bout is not None:
                    rout = bout * 8 / dt
                    if rout > lim:
                        rout = bout = None
            m = meta.get(f["idx"], {})
            grp = m.get("group") or ("wan" if f["idx"] in wan_set else auto_group(f["name"], f["type"]))
            util = None
            if f["speed"] and (rin is not None or rout is not None):
                util = round(max(rin or 0, rout or 0) / (f["speed"] * 1e6) * 100, 1)
            item = {
                "idx": f["idx"], "name": f["name"], "alias": m.get("alias", ""), "snmp_alias": f["snmp_alias"],
                "type": f["type"], "group": grp, "group_set": m.get("group", ""), "admin": f["admin"], "up": f["up"], "speed": f["speed"],
                "rin": rin, "rout": rout, "util": util,
                "bin": bin_, "bout": bout, "ein": ein, "eout": eout, "din": din, "dout": dout,
                "err_in": f["ierr"], "err_out": f["oerr"], "drop_in": f["idisc"], "drop_out": f["odisc"],
                "bytes_in": f["in"], "bytes_out": f["out"], "dynamic": f["dynamic"],
                "critical": bool(m.get("critical")), "favorite": bool(m.get("favorite")), "hidden": bool(m.get("hidden")),
                "wan": f["idx"] in wan_set, "quota_gb": m.get("quota_gb", 0), "ord": m.get("ord"),
            }
            if not f["dynamic"]:
                alive.add(f["idx"])
                sp = spark.get(f["idx"])
                if sp is None:
                    sp = spark[f["idx"]] = collections.deque(maxlen=SPARK_LEN)
                if rin is not None or rout is not None:
                    sp.append((round(rin or 0), round(rout or 0)))
                item["spark_in"] = [x[0] for x in sp]
                item["spark_out"] = [x[1] for x in sp]
            out_ifs.append(item)
        for k in [k for k in spark if k not in alive]:
            spark.pop(k, None)
        wan_items = [i for i in out_ifs if i["idx"] in wan_set]
        have = [i for i in wan_items if i["rin"] is not None or i["rout"] is not None]
        wan = {
            "ifs": wan_ifs, "auto": auto,
            "rin": sum(i["rin"] or 0 for i in have) if have else None,
            "rout": sum(i["rout"] or 0 for i in have) if have else None,
            "speed": sum(i["speed"] for i in wan_items) or None,
        }
        return {"id": rid, "name": r["name"], "host": r["host"], "ok": True, "error": "", "fails": 0,
                "last_poll": int(time.time()), "poll_ms": data["poll_ms"],
                "interval": r["poll_interval"] or cfg["poll_interval"], "sys": data["sys"],
                "interfaces": out_ifs, "wan": wan, "mode64": data["mode64"], "ts": int(data["ts"])}

    # ---------- simpan ----------
    def _store(self, db, cfg, r, data, state, col):
        rid = r["id"]
        ts = int(data["ts"])
        rows = []
        for f in state["interfaces"]:
            if f["dynamic"] and not r["store_dynamic"]:
                continue
            if f["rin"] is None and f["rout"] is None:
                continue
            rows.append((ts, rid, f["idx"], f["rin"], f["rout"], f["bin"], f["bout"], f["ein"], f["eout"],
                         f["din"], f["dout"], 1 if f["up"] else 0))
        s = state["sys"]
        sysrow = (ts, rid, 1, data["poll_ms"], s["cpu"], s["mem_used"], s["mem_total"], s["disk_used"],
                  s["disk_total"], s["temp"], s["cpu_temp"], s["volt"], s["pppoe"], s["hotspot"], s["uptime"])
        cache = None
        if col.meta_changed:
            col.meta_changed = False
            cache = [(rid, f["idx"], f["name"], f["snmp_alias"], f["type"], f["speed"], ts)
                     for f in state["interfaces"] if not f["dynamic"]]

        def fn(c):
            if rows:
                c.executemany("INSERT INTO if_raw(ts,rid,idx,rin,rout,bin,bout,ein,eout,din,dout,up) "
                              "VALUES(?,?,?,?,?,?,?,?,?,?,?,?)", rows)
            c.execute("INSERT INTO sys_raw(ts,rid,ok,poll_ms,cpu,mem_used,mem_total,disk_used,disk_total,temp,"
                      "cpu_temp,volt,pppoe,hotspot,uptime) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)", sysrow)
            if cache:
                c.executemany("INSERT OR REPLACE INTO iface_cache(rid,idx,name,alias,type,speed,last_seen) "
                              "VALUES(?,?,?,?,?,?,?)", cache)
        db.write(fn)

    # ---------- alert ----------
    def _alerts(self, cfg, r, state, alerts):
        a = cfg["alerts"]
        rid, rn = r["id"], r["name"]
        alerts.check(rid + ":down", rid, "router_down", False, rn, "Router %s tidak terjangkau" % rn,
                     "Router %s kembali online" % rn, "", "critical", enabled=a["rule_router_down"])
        s = state["sys"]
        if s.get("cpu") is not None:
            alerts.check(rid + ":cpu", rid, "cpu", s["cpu"] > a["cpu_thr"], "CPU",
                         "CPU %s tinggi (%.0f%%)" % (rn, s["cpu"]), "CPU %s normal (%.0f%%)" % (rn, s["cpu"]),
                         "Ambang %d%% selama %d polling" % (a["cpu_thr"], a["debounce"]), "warning",
                         enabled=a["rule_cpu"])
        if s.get("mem_total"):
            pct = 100.0 * (s["mem_used"] or 0) / s["mem_total"]
            alerts.check(rid + ":ram", rid, "ram", pct > a["ram_thr"], "RAM",
                         "RAM %s tinggi (%.0f%%)" % (rn, pct), "RAM %s normal (%.0f%%)" % (rn, pct),
                         "Ambang %d%%" % a["ram_thr"], "warning", enabled=a["rule_ram"])
        if s.get("temp") is not None:
            alerts.check(rid + ":temp", rid, "temp", s["temp"] > a["temp_thr"], "Suhu",
                         "Suhu %s tinggi (%.0f°C)" % (rn, s["temp"]), "Suhu %s normal (%.0f°C)" % (rn, s["temp"]),
                         "Ambang %d°C" % a["temp_thr"], "warning", enabled=a["rule_temp"])
        watch = set(state["wan"]["ifs"] if not state["wan"]["auto"] else []) | {
            idx for idx, m in cfg["iface_meta"].get(rid, {}).items() if m.get("critical")}
        by_idx = {f["idx"]: f for f in state["interfaces"]}
        alerts.retire_ifaces(rid, watch)
        for idx in watch:
            f = by_idx.get(idx)
            nm = (f["alias"] or f["name"]) if f else "ifIndex %s" % idx
            if f is not None and not f["admin"]:
                bad = False  # dinonaktifkan sengaja oleh admin → bukan gangguan
            else:
                bad = f is None or not f["up"]
            sev = "critical" if (f and f["wan"]) else "major"
            alerts.check("%s:if:%s:down" % (rid, idx), rid, "iface_down", bad, nm,
                         "Interface %s DOWN di %s" % (nm, rn), "Interface %s UP kembali di %s" % (nm, rn),
                         "Interface kritis/WAN", sev, enabled=a["rule_iface_down"])
            if f and f["util"] is not None:
                alerts.check("%s:if:%s:util" % (rid, idx), rid, "util", f["util"] >= a["util_thr"], nm,
                             "Utilisasi %s %.0f%% (mendekati kapasitas)" % (nm, f["util"]),
                             "Utilisasi %s normal (%.0f%%)" % (nm, f["util"]),
                             "RX %s · TX %s · link %d Mbps" % (fmt_bps(f["rin"]), fmt_bps(f["rout"]), f["speed"]),
                             "warning", enabled=a["rule_util"])


class PollManager:
    def __init__(self, cfg, db, alerts):
        self.cfg, self.db, self.alerts = cfg, db, alerts
        self.threads = {}
        self.lock = threading.Lock()
        cfg.listeners.append(self.sync)

    def sync(self):
        want = {r["id"] for r in self.cfg.snapshot()["routers"] if r["enabled"] and r["host"]}
        with self.lock:
            for rid, t in list(self.threads.items()):
                if rid not in want:
                    t.stop()
            for rid in want:
                t = self.threads.get(rid)
                if t is None or not t.is_alive() or t.stop_ev.is_set():
                    if t is not None and t.is_alive():
                        continue  # sedang berhenti; akan dibuat ulang saat thread_done
                    nt = RouterPoller(self, rid)
                    self.threads[rid] = nt
                    nt.start()
        for rid in list(LIVE):
            if rid not in want and rid not in self.threads:
                LIVE.pop(rid, None)

    def thread_done(self, rid, t):
        restart = False
        with self.lock:
            if self.threads.get(rid) is t:
                self.threads.pop(rid, None)
                restart = True
        if restart:
            want = {r["id"] for r in self.cfg.snapshot()["routers"] if r["enabled"] and r["host"]}
            if rid in want:
                self.sync()

    def status(self):
        with self.lock:
            return {rid: t.is_alive() for rid, t in self.threads.items()}
