"""Mode aplikasi panel Gerbangku: login dari panel dan sinkron daftar router.

Aktif hanya bila ada panel-link.json di folder data (ditulis panel saat aplikasi
dipasang dari menu Aplikasi). Tanpa file itu NOC Monitor berjalan mandiri seperti biasa.
"""
import hashlib
import hmac
import json
import os
import re
import threading
import time
import urllib.request

from .config import DATA_DIR
from .util import log

LINK_PATH = os.path.join(DATA_DIR, "panel-link.json")
MANAGED = "gerbangku"
SYNC_EVERY = 60
OLD_COM = re.compile(r"noc-[0-9a-f]{10}")  # community acak buatan versi 2.2–2.3

_cache = {"mtime": None, "link": None}
_lock = threading.Lock()


def link():
    """Isi panel-link.json ({url, key, ...}) atau None bila mode mandiri."""
    try:
        mt = os.path.getmtime(LINK_PATH)
    except OSError:
        return None
    with _lock:
        if _cache["mtime"] != mt:
            try:
                with open(LINK_PATH) as f:
                    d = json.load(f)
                _cache["link"] = d if isinstance(d, dict) and d.get("url") and d.get("key") else None
            except Exception:
                _cache["link"] = None
            _cache["mtime"] = mt
        return _cache["link"]


def _sig(key, msg):
    return hmac.new(str(key).encode(), msg.encode(), hashlib.sha256).hexdigest()


def user_of(headers):
    """Nama pengguna panel bila header login panel sah (HMAC, maksimal 60 detik)."""
    lk = link()
    if not lk:
        return None
    u = headers.get("X-Gerbangku-User", "")
    t = headers.get("X-Gerbangku-Time", "")
    s = headers.get("X-Gerbangku-Sig", "")
    if not u or not t or not s:
        return None
    try:
        if abs(time.time() - int(t)) > 60:
            return None
    except ValueError:
        return None
    return u if hmac.compare_digest(s, _sig(lk["key"], u + "\n" + t)) else None


def session_for(user):
    lk = link()
    return {"user": user, "role": "admin", "csrf": _sig(lk["key"], "csrf\n" + user), "panel": True}


def _fetch_routers(lk):
    url = str(lk["url"]).rstrip("/") + "/api/addon/routers"
    req = urllib.request.Request(url, headers={"X-Addon-Key": lk["key"], "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=10) as r:
        return json.loads(r.read().decode("utf-8"))


def _rid(panel_id):
    return "gk-" + re.sub(r"[^A-Za-z0-9_\-]", "", str(panel_id))[:28]


class Sync(threading.Thread):
    """Router di panel bisa dipilih saat Tambah router. Router yang sudah ditambahkan dari panel
    mengikuti nama/IP di panel, dan ikut terhapus bila dihapus di panel (VPN-nya juga hilang)."""

    def __init__(self, app):
        super().__init__(name="panel-sync", daemon=True)
        self.app = app
        self.last = {"ok": None, "at": 0, "count": 0, "error": ""}
        self.items = {}  # rid -> data router dari panel (sinkron terakhir)
        self._kick = threading.Event()
        self._lock = threading.Lock()

    def kick(self):
        self._kick.set()

    def run(self):
        while True:
            lk = link()
            if lk:
                try:
                    self.sync(lk)
                except Exception as e:
                    # Panel tidak menjawab: jangan hapus apa pun, coba lagi nanti
                    self.last.update(ok=False, at=int(time.time()), error=str(e)[:200])
                    log.warning("sinkron router panel gagal: %s", e)
            self._kick.wait(SYNC_EVERY)
            self._kick.clear()

    def refresh(self, max_age=20):
        """Ambil daftar router panel bila data terakhir lebih tua dari max_age detik."""
        lk = link()
        if not lk:
            return False
        if time.time() - self.last["at"] > max_age or not self.last["ok"]:
            self.sync(lk)
        return True

    @staticmethod
    def fields(x):
        return {"name": str(x.get("name") or "")[:60], "host": str(x["address"]),
                "snmp_src": str(x.get("vpsAddress") or ""), "managed": MANAGED}

    def sync(self, lk):
        with self._lock:
            self._sync(lk)

    def _sync(self, lk):
        data = _fetch_routers(lk)
        items = data.get("routers") if isinstance(data, dict) else None
        if not isinstance(items, list):
            raise ValueError("jawaban panel tidak berisi daftar router")
        want = {}
        for x in items:
            if not isinstance(x, dict) or not x.get("id") or not x.get("address"):
                continue
            want[_rid(x["id"])] = x
        self.items = want
        removed = []

        def fn(c):
            # Community acak buatan versi lama (noc-xxxxxxxxxx) diganti community bawaan MikroTik
            if not c["panel"]["community"] or OLD_COM.fullmatch(c["panel"]["community"]):
                c["panel"]["community"] = "public"
            keep = []
            for r in c["routers"]:
                if r.get("managed") == MANAGED and r["id"] not in want:
                    removed.append(r["id"])
                    c["iface_meta"].pop(r["id"], None)
                    continue
                if r.get("managed") == MANAGED:
                    if OLD_COM.fullmatch(r.get("community") or ""):
                        r["community"] = "public"
                    r.update(self.fields(want[r["id"]]))
                keep.append(r)
            c["routers"] = keep
            return True

        before = self.app.cfg.snapshot()
        changed = bool(not before["panel"]["community"] or OLD_COM.fullmatch(before["panel"]["community"]))
        for r in before["routers"]:
            if r.get("managed") != MANAGED:
                continue
            x = want.get(r["id"])
            if not x or OLD_COM.fullmatch(r.get("community") or "") or any(r.get(k) != v for k, v in self.fields(x).items()):
                changed = True
        if changed:
            self.app.cfg.update(fn)
            for rid in removed:
                self.app.alerts.forget_router(rid)
                threading.Thread(target=self.app.db.purge_router, args=(rid,), daemon=True).start()
            log.info("sinkron router panel: %d di panel, %d dihapus dari NOC", len(want), len(removed))
        self.last.update(ok=True, at=int(time.time()), count=len(want), error="")

    def available(self):
        """Router panel untuk pilihan Tambah router (yang sudah ada di NOC ditandai)."""
        have = {r["id"] for r in self.app.cfg.snapshot()["routers"]}
        out = []
        for rid, x in self.items.items():
            out.append({"pid": rid, "name": str(x.get("name") or ""), "address": str(x.get("address") or ""),
                        "transport": str(x.get("transport") or ""), "online": bool(x.get("online")),
                        "added": rid in have})
        return sorted(out, key=lambda z: z["name"].lower())


def source_ip(host, port=161):
    """IP VPS yang dipakai untuk menghubungi host (IP VPN VPS bila lewat VPN, selain itu IP keluar VPS)."""
    import socket
    try:
        fam = socket.getaddrinfo(host, port, socket.AF_INET, socket.SOCK_DGRAM)[0]
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect(fam[4])
            return s.getsockname()[0]
        finally:
            s.close()
    except Exception:
        return ""
