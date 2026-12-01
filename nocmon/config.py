"""Konfigurasi aplikasi (config.json): default, validasi, migrasi otomatis dari versi 1 (single host)."""
import copy
import json
import os
import re
import secrets
import shutil
import threading
import time

from . import auth
from .util import log

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CFG_PATH = os.environ.get("NOCMON_CONFIG", os.path.join(BASE, "config.json"))
DATA_DIR = os.path.dirname(os.path.abspath(CFG_PATH))
DB_PATH = os.environ.get("NOCMON_DB", os.path.join(DATA_DIR, "history.db"))
SESS_PATH = os.path.join(DATA_DIR, "sessions.json")
STATIC_DIR = os.path.join(BASE, "static")

GROUPS = ("wan", "ethernet", "vlan", "bridge", "pppoe", "tunnel", "wireless", "other")
WEBHOOK_FORMATS = ("discord", "slack", "json", "text")


def local_tz_min():
    return int(time.localtime().tm_gmtoff // 60)


ROUTER_DEFAULTS = {
    "id": "", "name": "", "site": "", "host": "", "community": "public", "snmp_port": 161,
    "enabled": True, "poll_interval": 0, "wan_ifs": [], "store_dynamic": False, "ping": True, "notes": "",
    "managed": "", "snmp_src": "",
}

DEFAULTS = {
    "schema": 2,
    "web_port": 2125, "web_bind": "0.0.0.0", "trust_proxy": False, "cookie_secure": False, "session_hours": 168,
    "poll_interval": 5, "snmp_timeout": 4.0, "snmp_retries": 3, "snmp_max_rep": 8,
    "tz_offset_min": None,
    "retention": {"raw_hours": 24, "m1_days": 7, "m5_days": 90, "h1_days": 365, "incidents_days": 180},
    "ping": {"enabled": True, "interval": 10, "count": 5, "timeout": 1.0,
             "targets": [{"name": "Cloudflare", "host": "1.1.1.1"}, {"name": "Google DNS", "host": "8.8.8.8"}]},
    "alerts": {
        "label": "NOC",
        "telegram_enabled": False, "telegram_token": "", "telegram_chat": "",
        "webhook_enabled": False, "webhook_url": "", "webhook_format": "discord", "webhook_headers": "",
        "debounce": 3, "recover_debounce": 2, "cooldown": 300, "flap_count": 4, "flap_window": 600,
        "notify_recovery": True,
        "rule_router_down": True,
        "rule_iface_down": True,
        "rule_cpu": True, "cpu_thr": 85,
        "rule_ram": True, "ram_thr": 85,
        "rule_temp": True, "temp_thr": 75,
        "rule_util": True, "util_thr": 90,
        "rule_ping": True, "loss_thr": 20, "latency_thr": 150,
    },
    "panel": {"community": ""},
    "routers": [],
    "iface_meta": {},
    "users": [],
}

_USER_RE = re.compile(r"^[A-Za-z0-9_.\-]{2,32}$")
_HOST_RE = re.compile(r"^[A-Za-z0-9.\-:\[\]]{1,253}$")


def _int(v, lo, hi, default):
    try:
        v = int(float(v))
    except (TypeError, ValueError):
        return default
    return max(lo, min(hi, v))


def _float(v, lo, hi, default):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return default
    if v != v:  # NaN
        return default
    return max(lo, min(hi, v))


def _bool(v):
    if isinstance(v, str):
        return v.strip().lower() in ("1", "true", "on", "yes", "ya")
    return bool(v)


def _str(v, maxlen=200):
    return str(v if v is not None else "").strip()[:maxlen]


def new_id():
    return secrets.token_hex(4)


def valid_host(h):
    return bool(h) and bool(_HOST_RE.match(h))


def valid_target(h):
    h = h.strip()
    if h.startswith("tcp://"):
        rest = h[6:]
        if ":" not in rest:
            return False
        host, port = rest.rsplit(":", 1)
        return valid_host(host) and port.isdigit() and 0 < int(port) < 65536
    return valid_host(h)


def _merge(dst, defaults):
    for k, v in defaults.items():
        if k not in dst or dst[k] is None and v is not None:
            dst[k] = copy.deepcopy(v)
        elif isinstance(v, dict) and isinstance(dst.get(k), dict) and k not in ("iface_meta",):
            _merge(dst[k], v)


def normalize_router(r, existing=None):
    out = copy.deepcopy(ROUTER_DEFAULTS)
    if existing:
        out.update(copy.deepcopy(existing))
    for k in ROUTER_DEFAULTS:
        if k in r:
            out[k] = r[k]
    out["id"] = re.sub(r"[^A-Za-z0-9_\-]", "", _str(out["id"], 32)) or new_id()
    out["host"] = _str(out["host"], 253)
    out["name"] = _str(out["name"], 60) or out["host"] or "Router"
    out["site"] = _str(out["site"], 60)
    out["community"] = _str(out["community"], 64) or "public"
    out["snmp_port"] = _int(out["snmp_port"], 1, 65535, 161)
    out["enabled"] = _bool(out["enabled"])
    pi = _int(out["poll_interval"], 0, 3600, 0)
    out["poll_interval"] = 0 if pi == 0 else max(2, pi)
    wl = out.get("wan_ifs") or []
    if isinstance(wl, str):
        wl = [x for x in wl.split(",")]
    out["wan_ifs"] = sorted({str(x).strip() for x in wl if str(x).strip().isdigit()}, key=int)
    out["store_dynamic"] = _bool(out["store_dynamic"])
    out["ping"] = _bool(out["ping"])
    out["notes"] = _str(out["notes"], 500)
    out["managed"] = _str(out["managed"], 20)
    out["snmp_src"] = _str(out["snmp_src"], 64)
    return out


def normalize(cfg):
    cfg = copy.deepcopy(cfg) if isinstance(cfg, dict) else {}
    _merge(cfg, DEFAULTS)
    out = {k: cfg[k] for k in DEFAULTS}  # buang kunci asing
    out["schema"] = 2
    out["web_port"] = _int(out["web_port"], 1, 65535, 2125)
    out["web_bind"] = _str(out["web_bind"], 64) or "0.0.0.0"
    out["trust_proxy"] = _bool(out["trust_proxy"])
    out["cookie_secure"] = _bool(out["cookie_secure"])
    out["session_hours"] = _int(out["session_hours"], 1, 24 * 90, 168)
    out["poll_interval"] = _int(out["poll_interval"], 2, 3600, 5)
    out["snmp_timeout"] = _float(out["snmp_timeout"], 0.5, 10, 4.0)
    out["snmp_retries"] = _int(out["snmp_retries"], 0, 5, 3)
    out["snmp_max_rep"] = _int(out["snmp_max_rep"], 1, 24, 8)
    tz = out.get("tz_offset_min")
    out["tz_offset_min"] = local_tz_min() if tz in (None, "") else _int(tz, -720, 840, local_tz_min())

    rt = out["retention"]
    out["retention"] = {
        "raw_hours": _int(rt.get("raw_hours"), 1, 168, 24),
        "m1_days": _int(rt.get("m1_days"), 1, 31, 7),
        "m5_days": _int(rt.get("m5_days"), 7, 400, 90),
        "h1_days": _int(rt.get("h1_days"), 30, 1830, 365),
        "incidents_days": _int(rt.get("incidents_days"), 7, 730, 180),
    }

    pg = out["ping"]
    targets = []
    seen = set()
    for t in pg.get("targets") or []:
        if isinstance(t, str):
            t = {"name": t, "host": t}
        host = _str(t.get("host"), 260)
        if not valid_target(host) or host in seen:
            continue
        seen.add(host)
        targets.append({"name": _str(t.get("name"), 40) or host, "host": host})
    out["ping"] = {
        "enabled": _bool(pg.get("enabled", True)),
        "interval": _int(pg.get("interval"), 5, 3600, 10),
        "count": _int(pg.get("count"), 1, 20, 5),
        "timeout": _float(pg.get("timeout"), 0.2, 5, 1.0),
        "targets": targets[:20],
    }

    al = out["alerts"]
    a = {}
    a["label"] = _str(al.get("label"), 40) or "NOC"
    for k in ("telegram_enabled", "webhook_enabled", "notify_recovery", "rule_router_down", "rule_iface_down",
              "rule_cpu", "rule_ram", "rule_temp", "rule_util", "rule_ping"):
        a[k] = _bool(al.get(k, DEFAULTS["alerts"][k]))
    a["telegram_token"] = _str(al.get("telegram_token"), 120)
    a["telegram_chat"] = _str(al.get("telegram_chat"), 300)
    a["webhook_url"] = _str(al.get("webhook_url"), 500)
    if a["webhook_url"] and not re.match(r"^https?://", a["webhook_url"]):
        a["webhook_url"] = ""
    fmt = _str(al.get("webhook_format"), 20)
    a["webhook_format"] = fmt if fmt in WEBHOOK_FORMATS else "discord"
    a["webhook_headers"] = _str(al.get("webhook_headers"), 2000)
    a["debounce"] = _int(al.get("debounce"), 1, 20, 3)
    a["recover_debounce"] = _int(al.get("recover_debounce"), 1, 20, 2)
    a["cooldown"] = _int(al.get("cooldown"), 0, 86400, 300)
    a["flap_count"] = _int(al.get("flap_count"), 2, 50, 4)
    a["flap_window"] = _int(al.get("flap_window"), 60, 86400, 600)
    a["cpu_thr"] = _int(al.get("cpu_thr"), 1, 100, 85)
    a["ram_thr"] = _int(al.get("ram_thr"), 1, 100, 85)
    a["temp_thr"] = _int(al.get("temp_thr"), 20, 150, 75)
    a["util_thr"] = _int(al.get("util_thr"), 1, 100, 90)
    a["loss_thr"] = _int(al.get("loss_thr"), 1, 100, 20)
    a["latency_thr"] = _int(al.get("latency_thr"), 1, 10000, 150)
    out["alerts"] = a

    pn = out["panel"] if isinstance(out["panel"], dict) else {}
    out["panel"] = {"community": re.sub(r"[^A-Za-z0-9_\-]", "", _str(pn.get("community"), 32))}

    routers, ids = [], set()
    for r in out["routers"] or []:
        if not isinstance(r, dict):
            continue
        nr = normalize_router(r)
        while nr["id"] in ids:
            nr["id"] = new_id()
        ids.add(nr["id"])
        routers.append(nr)
    out["routers"] = routers

    meta = {}
    for rid, m in (out["iface_meta"] or {}).items():
        if rid not in ids or not isinstance(m, dict):
            continue
        mm = {}
        for idx, v in m.items():
            if not str(idx).isdigit() or not isinstance(v, dict):
                continue
            e = {
                "alias": _str(v.get("alias"), 60),
                "critical": _bool(v.get("critical")),
                "favorite": _bool(v.get("favorite")),
                "hidden": _bool(v.get("hidden")),
                "group": _str(v.get("group"), 20) if _str(v.get("group"), 20) in GROUPS else "",
                "quota_gb": _float(v.get("quota_gb"), 0, 10 ** 7, 0),
            }
            if v.get("ord"):
                e["ord"] = _int(v.get("ord"), 0, 10 ** 6, 0)
            if any(e.values()):
                mm[str(idx)] = e
        if mm:
            meta[rid] = mm
    out["iface_meta"] = meta

    users, names = [], set()
    for u in out["users"] or []:
        if not isinstance(u, dict):
            continue
        name = _str(u.get("username"), 32)
        if not _USER_RE.match(name) or name.lower() in names or not str(u.get("pw", "")).startswith("pbkdf2_sha256$"):
            continue
        names.add(name.lower())
        users.append({"username": name, "role": "admin" if u.get("role") == "admin" else "viewer", "pw": u["pw"]})
    out["users"] = users
    return out


def migrate_v1(raw):
    """config.json versi 1: {"host", "community", "snmp_port", "wan_if", "web_user", "web_pass", ...}."""
    if not isinstance(raw, dict) or "routers" in raw:
        return raw, False
    if not any(k in raw for k in ("host", "web_user", "web_pass", "wan_if")):
        return raw, False
    new = {}
    for k in ("web_port", "poll_interval"):
        if k in raw:
            new[k] = raw[k]
    if raw.get("host"):
        new["routers"] = [{
            "id": "r1", "name": "MikroTik", "host": raw.get("host"), "community": raw.get("community", "public"),
            "snmp_port": raw.get("snmp_port", 161),
            "wan_ifs": [str(raw["wan_if"])] if str(raw.get("wan_if") or "").isdigit() else [],
        }]
    if raw.get("web_pass"):
        new["users"] = [{"username": raw.get("web_user") or "admin", "role": "admin",
                         "pw": auth.hash_pw(str(raw["web_pass"]))}]
    return new, True


class Config:
    def __init__(self, path=CFG_PATH):
        self.path = path
        self.lock = threading.RLock()
        self.rev = 0
        self._snap = None
        self.listeners = []
        self.initial_password = None
        self.migrated_v1 = False
        self.data = self._load()

    def _write(self, cfg):
        tmp = self.path + ".tmp"
        with open(tmp, "w") as f:
            json.dump(cfg, f, indent=1, ensure_ascii=False)
        os.replace(tmp, self.path)
        try:
            os.chmod(self.path, 0o600)
        except Exception:
            pass

    def _load(self):
        raw = {}
        if os.path.exists(self.path):
            try:
                with open(self.path) as f:
                    raw = json.load(f)
            except Exception as e:
                bad = "%s.corrupt-%d" % (self.path, int(time.time()))
                shutil.copy2(self.path, bad)
                log.error("config.json rusak (%s) — disalin ke %s dan dibuat ulang", e, bad)
                raw = {}
        raw, migrated = migrate_v1(raw)
        if migrated:
            bak = self.path + ".v1.bak"
            try:
                shutil.copy2(self.path, bak)
            except Exception:
                pass
            self.migrated_v1 = True
            log.info("config.json versi 1 dimigrasi ke format multi-router (cadangan: %s)", bak)
        cfg = normalize(raw)
        if not cfg["users"]:
            pw = auth.gen_password()
            cfg["users"] = [{"username": "admin", "role": "admin", "pw": auth.hash_pw(pw)}]
            self.initial_password = pw
            p = os.path.join(DATA_DIR, "INITIAL_PASSWORD.txt")
            try:
                with open(p, "w") as f:
                    f.write("Login awal panel NOC Monitor\nuser : admin\nsandi: %s\n\n"
                            "Segera ganti sandi lewat menu Pengaturan > Akun, lalu hapus file ini.\n" % pw)
                os.chmod(p, 0o600)
            except Exception:
                pass
        self._write(cfg)
        return cfg

    def snapshot(self):
        """Salinan read-only (jangan dimodifikasi pemanggil)."""
        with self.lock:
            if self._snap is None:
                self._snap = copy.deepcopy(self.data)
            return self._snap

    def update(self, fn):
        with self.lock:
            d = copy.deepcopy(self.data)
            res = fn(d)
            d = normalize(d)
            self._write(d)
            self.data = d
            self._snap = None
            self.rev += 1
        for cb in list(self.listeners):
            try:
                cb()
            except Exception:
                log.exception("listener config gagal")
        return res

    def replace(self, newcfg, keep_users_if_empty=True):
        def fn(d):
            n = normalize(newcfg)
            if keep_users_if_empty and not n["users"]:
                n["users"] = d["users"]
            d.clear()
            d.update(n)
        return self.update(fn)

    def router(self, rid):
        for r in self.snapshot()["routers"]:
            if r["id"] == rid:
                return r
        return None
