"""Server HTTP + REST API (stdlib http.server): sesi, CSRF, role admin/viewer, static file dengan gzip & ETag."""
import gzip
import hashlib
import hmac
import json
import mimetypes
import os
import platform
import secrets
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

from . import auth, panel, queries
from .config import GROUPS, STATIC_DIR, normalize_router, valid_host
from .pinger import PING_LIVE
from .poller import LIVE
from .snmp import Snmp, SnmpError, SnmpTimeout
from .util import START_TS, VERSION, health_snapshot, log, recent_logs

MAX_BODY = 4 * 1024 * 1024
COOKIE = "mm_session"
LCOOKIE = "mm_lc"


class ApiError(Exception):
    def __init__(self, msg, code=400):
        super().__init__(msg)
        self.code = code


def _qs1(q, k, default=None):
    v = q.get(k)
    return v[0] if v else default


def _int(v, default):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return default


class Static:
    def __init__(self, root):
        self.root = root
        self.files = {}
        self.lock = threading.Lock()

    def get(self, name):
        name = name.lstrip("/")
        if "/" in name or name.startswith(".") or not name:
            return None
        path = os.path.join(self.root, name)
        try:
            st = os.stat(path)
        except OSError:
            return None
        with self.lock:
            c = self.files.get(name)
            if c and c["mtime"] == st.st_mtime:
                return c
            with open(path, "rb") as f:
                data = f.read()
            ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype in ("application/javascript", "image/svg+xml", "application/json"):
                ctype += "; charset=utf-8"
            c = {"data": data, "gz": gzip.compress(data, 6), "etag": '"%s"' % hashlib.md5(data).hexdigest()[:16],
                 "ctype": ctype, "mtime": st.st_mtime}
            self.files[name] = c
            return c


def make_handler(app):
    static = Static(STATIC_DIR)

    class H(BaseHTTPRequestHandler):
        server_version = "NOCMonitor/" + VERSION
        sys_version = ""
        protocol_version = "HTTP/1.1"
        timeout = 75  # tutup koneksi keep-alive yang menganggur

        def log_message(self, fmt, *a):
            pass

        # ---------------- util ----------------
        def ip(self):
            if app.cfg.snapshot()["trust_proxy"]:
                xf = self.headers.get("X-Forwarded-For", "")
                if xf:
                    return xf.split(",")[0].strip()
                xr = self.headers.get("X-Real-IP")
                if xr:
                    return xr.strip()
            return self.client_address[0]

        def cookie(self, name):
            for part in self.headers.get("Cookie", "").split(";"):
                part = part.strip()
                if part.startswith(name + "="):
                    return part[len(name) + 1:]
            return ""

        def sec_headers(self):
            self.send_header("X-Content-Type-Options", "nosniff")
            self.send_header("X-Frame-Options", "DENY")
            self.send_header("Referrer-Policy", "same-origin")
            self.send_header("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
            self.send_header("Content-Security-Policy",
                             "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; "
                             "script-src 'self'; connect-src 'self'; font-src 'self' data:; frame-ancestors 'none'; "
                             "base-uri 'self'; form-action 'self'")

        def send(self, code, body=b"", ctype="text/plain; charset=utf-8", headers=None, cache="no-store",
                 compress=True):
            if isinstance(body, str):
                body = body.encode("utf-8")
            gz = compress and len(body) > 1200 and "gzip" in self.headers.get("Accept-Encoding", "")
            if gz:
                body = gzip.compress(body, 5)
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(body)))
            if cache:
                self.send_header("Cache-Control", cache)
            if gz:
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            for k, v in (headers or []):
                self.send_header(k, v)
            self.sec_headers()
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def json(self, obj, code=200, headers=None):
            self.send(code, json.dumps(obj, ensure_ascii=False, separators=(",", ":"), default=str),
                      "application/json; charset=utf-8", headers)

        def redirect(self, loc, cookies=()):
            hs = [("Location", loc)] + [("Set-Cookie", c) for c in cookies]
            self.send(302, b"", headers=hs)

        def cookie_str(self, name, value, max_age, strict=False):
            c = "%s=%s; Path=/; HttpOnly; SameSite=%s; Max-Age=%d" % (name, value, "Strict" if strict else "Lax",
                                                                      max_age)
            if app.cfg.snapshot()["cookie_secure"]:
                c += "; Secure"
            return c

        def session(self):
            s = app.sessions.get(self.cookie(COOKIE), app.cfg.snapshot()["session_hours"])
            if s:
                return s
            u = panel.user_of(self.headers)  # mode aplikasi panel Gerbangku
            return panel.session_for(u) if u else None

        def body_json(self):
            n = _int(self.headers.get("Content-Length"), 0)
            if n > MAX_BODY:
                raise ApiError("Body terlalu besar", 413)
            raw = self.rfile.read(n) if n > 0 else b""
            if not raw:
                return {}
            try:
                d = json.loads(raw.decode("utf-8"))
            except Exception:
                raise ApiError("JSON tidak valid")
            if not isinstance(d, dict):
                raise ApiError("Body harus JSON object")
            return d

        # ---------------- routing ----------------
        def do_HEAD(self):
            self.do_GET()

        def do_GET(self):
            try:
                self._get()
            except ApiError as e:
                self.json({"error": str(e)}, e.code)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception as e:
                log.exception("GET %s gagal", self.path)
                self.json({"error": "Kesalahan server: %s" % e}, 500)

        def do_POST(self):
            try:
                self._post()
            except ApiError as e:
                self.json({"error": str(e)}, e.code)
            except (BrokenPipeError, ConnectionResetError):
                pass
            except Exception as e:
                log.exception("POST %s gagal", self.path)
                self.json({"error": "Kesalahan server: %s" % e}, 500)

        def _static(self, name, cache="public, max-age=300"):
            f = static.get(name)
            if not f:
                return self.send(404, "Not found")
            if self.headers.get("If-None-Match") == f["etag"]:
                self.send_response(304)
                self.send_header("ETag", f["etag"])
                self.send_header("Content-Length", "0")
                self.end_headers()
                return
            gz = "gzip" in self.headers.get("Accept-Encoding", "")
            body = f["gz"] if gz else f["data"]
            self.send_response(200)
            self.send_header("Content-Type", f["ctype"])
            self.send_header("Content-Length", str(len(body)))
            self.send_header("ETag", f["etag"])
            self.send_header("Cache-Control", cache)
            if gz:
                self.send_header("Content-Encoding", "gzip")
                self.send_header("Vary", "Accept-Encoding")
            self.sec_headers()
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)

        def _get(self):
            u = urlparse(self.path)
            path = u.path
            q = parse_qs(u.query)
            if path.startswith("/static/"):
                return self._static(path[len("/static/"):])
            if path in ("/favicon.ico", "/favicon.svg"):
                return self._static("favicon.svg", "public, max-age=86400")
            if path == "/manifest.webmanifest":
                return self._static("manifest.webmanifest")
            if path == "/healthz":
                return self.json({"ok": True, "version": VERSION, "uptime": int(time.time() - START_TS)})
            if path == "/login":
                if self.session():
                    return self.redirect("/")
                return self._login_page(_qs1(q, "err", ""), _qs1(q, "s", ""))
            s = self.session()
            if not s:
                if path.startswith("/api/"):
                    return self.json({"error": "belum login"}, 401)
                return self.redirect("/login")
            if path == "/":
                f = static.get("index.html")
                return self.send(200, f["data"], f["ctype"], cache="no-store")
            fn = GET_API.get(path)
            if not fn:
                return self.json({"error": "endpoint tidak ada"}, 404)
            role = fn[1]
            if role == "admin" and s["role"] != "admin":
                return self.json({"error": "Hanya admin"}, 403)
            return fn[0](self, s, q)

        def _post(self):
            u = urlparse(self.path)
            path = u.path
            if path == "/login":
                return self._login_post()
            s = self.session()
            if not s:
                return self.json({"error": "belum login"}, 401)
            tok = self.headers.get("X-CSRF-Token", "")
            if not tok or not hmac.compare_digest(tok, s["csrf"]):
                return self.json({"error": "CSRF token tidak valid — muat ulang halaman"}, 403)
            fn = POST_API.get(path)
            if not fn:
                return self.json({"error": "endpoint tidak ada"}, 404)
            if fn[1] == "admin" and s["role"] != "admin":
                return self.json({"error": "Hanya admin yang boleh mengubah konfigurasi"}, 403)
            return fn[0](self, s, self.body_json())

        # ---------------- login ----------------
        def _login_page(self, err, secs):
            f = static.get("login.html")
            tok = secrets.token_urlsafe(24)
            msg = ""
            if err == "1":
                msg = "Nama pengguna atau sandi salah."
            elif err == "blocked":
                msg = "Terlalu banyak percobaan gagal. Coba lagi dalam %s menit." % max(1, (_int(secs, 60) + 59) // 60)
            elif err == "csrf":
                msg = "Sesi formulir kedaluwarsa, silakan coba lagi."
            html = f["data"].decode("utf-8")
            html = html.replace("__CSRF__", tok).replace("__VERSION__", VERSION)
            html = html.replace("__ERR__", '<div class="err" role="alert">%s</div>' % msg if msg else "")
            self.send(200, html, "text/html; charset=utf-8",
                      headers=[("Set-Cookie", self.cookie_str(LCOOKIE, tok, 1800, strict=True))])

        def _login_post(self):
            n = _int(self.headers.get("Content-Length"), 0)
            if n > 8192:
                return self.send(413, "too large")
            form = parse_qs(self.rfile.read(n).decode("utf-8", "replace")) if n > 0 else {}
            ip = self.ip()
            ctok = self.cookie(LCOOKIE)
            ftok = _qs1(form, "csrf", "")
            if not ctok or not ftok or not hmac.compare_digest(ctok, ftok):
                return self.redirect("/login?err=csrf")
            left = app.limiter.check(ip)
            if left:
                return self.redirect("/login?err=blocked&s=%d" % left)
            user = (_qs1(form, "user", "") or "").strip()
            pw = _qs1(form, "pass", "") or ""
            u = next((x for x in app.cfg.snapshot()["users"] if x["username"].lower() == user.lower()), None)
            ok = auth.verify_pw(pw, u["pw"]) if u else auth.dummy_verify(pw)
            if not ok:
                app.limiter.fail(ip)
                log.warning("login gagal user=%r ip=%s", user[:32], ip)
                time.sleep(0.8)
                left = app.limiter.check(ip)
                return self.redirect("/login?err=blocked&s=%d" % left if left else "/login?err=1")
            app.limiter.success(ip)
            hours = app.cfg.snapshot()["session_hours"]
            tok = app.sessions.create(u["username"], u["role"], hours, ip)
            log.info("login %s (%s) dari %s", u["username"], u["role"], ip)
            return self.redirect("/", [self.cookie_str(COOKIE, tok, hours * 3600),
                                       self.cookie_str(LCOOKIE, "", 0, strict=True)])

    # ======================= API GET =======================
    def g_me(h, s, q):
        cfg = app.cfg.snapshot()
        h.json({"user": s["user"], "role": s["role"], "csrf": s["csrf"], "version": VERSION,
                "poll_interval": cfg["poll_interval"], "tz_offset_min": cfg["tz_offset_min"],
                "server_time": time.time(), "ping_interval": cfg["ping"]["interval"],
                "thresholds": {k: cfg["alerts"][k] for k in ("cpu_thr", "ram_thr", "util_thr", "loss_thr",
                                                             "latency_thr", "temp_thr")},
                "groups": list(GROUPS), "initial_password": bool(app.cfg.initial_password) and not s.get("panel"),
                "panel": bool(s.get("panel")), "panel_mode": bool(panel.link()), "panel_sync": app.panel_sync.last})

    def _router_pub(r, admin):
        d = {k: r[k] for k in ("id", "name", "site", "host", "snmp_port", "enabled", "poll_interval", "wan_ifs",
                               "store_dynamic", "ping", "notes", "managed", "snmp_src")}
        if admin:
            d["community"] = r["community"]
        return d

    def g_routers(h, s, q):
        h.json([_router_pub(r, s["role"] == "admin") for r in app.cfg.snapshot()["routers"]])

    def _open_counts():
        res = {}
        for rid, n in app.db.q("SELECT rid, COUNT(*) FROM incidents WHERE state='open' GROUP BY rid"):
            res[rid or ""] = n
        return res

    def _ping_of(key):
        p = PING_LIVE.get(key)
        if not p:
            return None
        return {k: p.get(k) for k in ("rtt", "min", "max", "jitter", "loss", "ts", "method", "spark", "error")}

    def g_overview(h, s, q):
        cfg = app.cfg.snapshot()
        oc = _open_counts()
        out = []
        tot_in = tot_out = 0.0
        online = offline = 0
        for r in cfg["routers"]:
            st = LIVE.get(r["id"]) or {}
            sysd = st.get("sys") or {}
            ifs = st.get("interfaces") or []
            ok = bool(st.get("ok"))
            if r["enabled"]:
                online += ok
                offline += (not ok)
            wan = st.get("wan") or {}
            if ok:
                tot_in += wan.get("rin") or 0
                tot_out += wan.get("rout") or 0
            wif = set(wan.get("ifs") or [])
            sp_in, sp_out = [], []
            for f in ifs:
                if f.get("idx") not in wif:
                    continue
                for dst, arr in ((sp_in, f.get("spark_in") or []), (sp_out, f.get("spark_out") or [])):
                    if len(arr) > len(dst):
                        dst[:] = [0.0] * (len(arr) - len(dst)) + dst
                    off = len(dst) - len(arr)
                    for i, v in enumerate(arr):
                        if v:
                            dst[off + i] += v
            mem = (100.0 * sysd["mem_used"] / sysd["mem_total"]) if sysd.get("mem_total") and sysd.get(
                "mem_used") is not None else None
            out.append({
                "id": r["id"], "name": r["name"], "site": r["site"], "host": r["host"], "enabled": r["enabled"],
                "ok": ok, "pending": r["enabled"] and not st, "error": st.get("error", ""),
                "last_ok": st.get("last_ok"), "last_poll": st.get("last_poll"), "poll_ms": st.get("poll_ms"),
                "sys": {"cpu": sysd.get("cpu"), "mem": mem, "uptime": sysd.get("uptime"), "temp": sysd.get("temp"),
                        "pppoe": sysd.get("pppoe"), "hotspot": sysd.get("hotspot"), "hotspot_note": sysd.get("hotspot_note"), "board": sysd.get("board"),
                        "version": sysd.get("version"), "volt": sysd.get("volt")},
                "wan": {"rin": wan.get("rin"), "rout": wan.get("rout"), "speed": wan.get("speed"),
                        "auto": wan.get("auto"), "n": len(wan.get("ifs") or []),
                        "spark_in": sp_in, "spark_out": sp_out},
                "ping": _ping_of("r:" + r["id"]), "open_incidents": oc.get(r["id"], 0),
                "ifs_up": sum(1 for f in ifs if f.get("up") and not f.get("dynamic")),
                "ifs_total": sum(1 for f in ifs if not f.get("dynamic")),
            })
        up = [dict(name=p["name"], host=p["host"], key=k, **(_ping_of(k) or {}))
              for k, p in PING_LIVE.items() if k.startswith("t:")]
        h.json({"routers": out, "upstream": up, "totals": {"rin": tot_in, "rout": tot_out, "online": online,
                                                           "offline": offline, "open": sum(oc.values())},
                "server_time": time.time()})

    def g_live(h, s, q):
        rid = _qs1(q, "rid", "")
        r = app.cfg.router(rid)
        if not r:
            raise ApiError("router tidak ditemukan", 404)
        st = LIVE.get(rid)
        if not st:
            return h.json({"id": rid, "name": r["name"], "host": r["host"], "ok": False, "pending": r["enabled"],
                           "error": "Router dinonaktifkan" if not r["enabled"] else "Menunggu polling pertama…",
                           "interfaces": _cached_ifs(rid), "sys": {}, "wan": {"ifs": r["wan_ifs"]},
                           "ping": _ping_of("r:" + rid), "server_time": time.time()})
        d = dict(st)
        # Timpa meta interface terbaru (alias/grup/sembunyi/dll.) ke salinan respons,
        # agar simpanan dialog langsung terlihat tanpa menunggu siklus polling berikutnya.
        meta = app.cfg.snapshot()["iface_meta"].get(rid, {})
        if meta and st.get("interfaces"):
            ifs = []
            for f in st["interfaces"]:
                m = meta.get(str(f.get("idx")))
                if m:
                    f = dict(f)
                    if "alias" in m:
                        f["alias"] = m["alias"]
                    if "group" in m:
                        f["group_set"] = m["group"]
                        if m["group"]:
                            f["group"] = m["group"]
                    for k in ("critical", "favorite", "hidden", "quota_gb", "ord"):
                        if k in m:
                            f[k] = m[k]
                ifs.append(f)
            d["interfaces"] = ifs
        d["ping"] = _ping_of("r:" + rid)
        d["server_time"] = time.time()
        d["site"] = r["site"]
        h.json(d)

    def _cached_ifs(rid):
        meta = app.cfg.snapshot()["iface_meta"].get(rid, {})
        out = []
        for idx, name, alias, typ, speed, _ls in app.db.q(
                "SELECT idx,name,alias,type,speed,last_seen FROM iface_cache WHERE rid=? ORDER BY CAST(idx AS INTEGER)",
                (rid,)):
            m = meta.get(idx, {})
            out.append({"idx": idx, "name": name, "alias": m.get("alias", ""), "snmp_alias": alias or "",
                        "type": typ, "group": m.get("group") or "other", "up": False, "admin": True, "speed": speed,
                        "rin": None, "rout": None, "util": None, "dynamic": False, "stale": True,
                        "critical": bool(m.get("critical")), "favorite": bool(m.get("favorite")), "hidden": bool(m.get("hidden"))})
        return out

    def _range(q):
        now = int(time.time())
        end = _int(_qs1(q, "end"), 0)
        start = _int(_qs1(q, "start"), 0)
        if start and end and end > start:
            start = max(start, now - 5 * 366 * 86400)
            end = min(end, now + 60)
            if end - start < 60:
                start = end - 60
            return start, end
        rng = max(60, min(5 * 366 * 86400, _int(_qs1(q, "range"), 3600)))
        return now - rng, now

    def _resolve_ifs(rid, spec):
        if spec in (None, "", "wan"):
            st = LIVE.get(rid)
            if st and st.get("wan", {}).get("ifs"):
                return list(st["wan"]["ifs"])
            r = app.cfg.router(rid)
            return list(r["wan_ifs"]) if r else []
        return [x for x in spec.split(",") if x.isdigit()]

    def g_history(h, s, q):
        rid = _qs1(q, "rid", "")
        if not app.cfg.router(rid):
            raise ApiError("router tidak ditemukan", 404)
        start, end = _range(q)
        idxs = _resolve_ifs(rid, _qs1(q, "ifs", "wan"))
        res = queries.traffic(app.db, app.cfg.snapshot(), rid, idxs, start, end)
        res["ifs"] = idxs
        h.json(res)

    def g_syshist(h, s, q):
        rid = _qs1(q, "rid", "")
        if not app.cfg.router(rid):
            raise ApiError("router tidak ditemukan", 404)
        start, end = _range(q)
        h.json(queries.system(app.db, app.cfg.snapshot(), rid, start, end))

    def g_pinghist(h, s, q):
        target = _qs1(q, "target", "")
        if not target:
            raise ApiError("target wajib")
        start, end = _range(q)
        h.json(queries.ping(app.db, app.cfg.snapshot(), target, start, end))

    def g_ping(h, s, q):
        rid = _qs1(q, "rid", "")
        res = []
        for k, p in sorted(PING_LIVE.items(), key=lambda kv: (kv[0][0] != "r", kv[1]["name"])):
            if rid and k.startswith("r:") and k != "r:" + rid:
                continue
            d = dict(p)
            d["key"] = k
            res.append(d)
        h.json({"targets": res, "mode": app.pinger.mode if app.pinger else None})

    def g_usage(h, s, q):
        rid = _qs1(q, "rid", "")
        if not app.cfg.router(rid):
            raise ApiError("router tidak ditemukan", 404)
        idxs = _resolve_ifs(rid, _qs1(q, "ifs", "wan"))
        res = queries.usage(app.db, app.cfg.snapshot(), rid, idxs)
        meta = app.cfg.snapshot()["iface_meta"].get(rid, {})
        res["quota_gb"] = sum(meta.get(i, {}).get("quota_gb", 0) or 0 for i in idxs)
        res["ifs"] = idxs
        h.json(res)

    _ovu = {}

    def g_ov_usage(h, s, q):
        # Pemakaian data WAN semua router untuk rentang di header (15 menit s/d 30 hari); di-cache singkat
        rng = max(300, min(_int(_qs1(q, "range", 3600), 3600), 31 * 86400))
        now = time.time()
        ttl = 15 if rng <= 6 * 3600 else 60
        c = _ovu.get(rng)
        if not c or now - c["t"] > ttl:
            cfg = app.cfg.snapshot()
            rows = []
            for r in cfg["routers"]:
                idxs = _resolve_ifs(r["id"], "wan")
                st = queries.traffic(app.db, cfg, r["id"], idxs, now - rng, now)["stats"] if idxs else {}
                rows.append({"id": r["id"], "name": r["name"], "site": r["site"], "wan": len(idxs),
                             "bin": st.get("bytes_in") or 0, "bout": st.get("bytes_out") or 0,
                             "peak_in": st.get("peak_in"), "peak_out": st.get("peak_out")})
            c = _ovu[rng] = {"t": now, "data": rows}
            for k in [k for k, v in _ovu.items() if now - v["t"] > 600]:
                _ovu.pop(k, None)
        h.json({"routers": c["data"], "range": rng, "at": int(c["t"])})

    _trf = {}

    def g_traffic_all(h, s, q):
        # Trafik WAN semua router: deret per router + total gabungan untuk satu rentang (bucket sama untuk semua)
        start, end = _range(q)
        now = time.time()
        live = not _qs1(q, "start")
        key = (int(end - start), int(start // 15)) if live else (start, end)
        c = _trf.get(key)
        if not c or now - c["t"] > (15 if end - start <= 6 * 3600 else 60):
            cfg = app.cfg.snapshot()
            routers, skipped, tot = [], [], {}
            step = None
            for r in cfg["routers"]:
                idxs = _resolve_ifs(r["id"], "wan")
                st_live = LIVE.get(r["id"]) or {}
                if not idxs:
                    skipped.append({"id": r["id"], "name": r["name"], "site": r["site"]})
                    continue
                res = queries.traffic(app.db, cfg, r["id"], idxs, start, end)
                step = res["step"]
                pts = [[p[0], p[1], p[2]] for p in res["points"]]
                for p in pts:
                    a = tot.setdefault(p[0], [None, None])
                    for i in (0, 1):
                        if p[i + 1] is not None:
                            a[i] = (a[i] or 0) + p[i + 1]
                st = res["stats"]
                w = st_live.get("wan") or {}
                routers.append({"id": r["id"], "name": r["name"], "site": r["site"], "wan": len(idxs),
                                "auto": bool(w.get("auto")), "ok": bool(st_live.get("ok")),
                                "rin": w.get("rin") if st_live.get("ok") else None,
                                "rout": w.get("rout") if st_live.get("ok") else None,
                                "bin": st.get("bytes_in") or 0, "bout": st.get("bytes_out") or 0,
                                "avg_in": st.get("avg_in"), "avg_out": st.get("avg_out"),
                                "peak_in": st.get("peak_in"), "peak_out": st.get("peak_out"), "points": pts})
            total = [[t, round(v[0], 1) if v[0] is not None else None, round(v[1], 1) if v[1] is not None else None]
                     for t, v in sorted(tot.items())]
            ins = [p[1] for p in total if p[1] is not None]
            outs = [p[2] for p in total if p[2] is not None]
            pk_in = max(total, key=lambda p: p[1] or 0) if ins else None
            pk_out = max(total, key=lambda p: p[2] or 0) if outs else None
            stats = {"bytes_in": sum(r["bin"] for r in routers), "bytes_out": sum(r["bout"] for r in routers),
                     "avg_in": sum(ins) / len(ins) if ins else None, "avg_out": sum(outs) / len(outs) if outs else None,
                     "peak_in": pk_in[1] if pk_in else None, "peak_in_t": pk_in[0] if pk_in else None,
                     "peak_out": pk_out[2] if pk_out else None, "peak_out_t": pk_out[0] if pk_out else None,
                     "p95_in": queries.percentile(ins, 95), "p95_out": queries.percentile(outs, 95),
                     "now_in": sum(r["rin"] or 0 for r in routers if r["ok"]),
                     "now_out": sum(r["rout"] or 0 for r in routers if r["ok"])}
            c = _trf[key] = {"t": now, "data": {"start": start, "end": end, "step": step or 60, "total": total,
                                                 "stats": stats, "routers": routers, "skipped": skipped}}
            for k in [k for k, v in _trf.items() if now - v["t"] > 600]:
                _trf.pop(k, None)
        d = dict(c["data"])
        d["at"] = int(c["t"])
        h.json(d)

    def g_incidents(h, s, q):
        rid = _qs1(q, "rid", "")
        state = _qs1(q, "state", "")
        limit = max(1, min(500, _int(_qs1(q, "limit"), 60)))
        sql = "SELECT id,rid,kind,severity,subject,title,message,ts,resolved_ts,state,notified,akey FROM incidents"
        cond, args = [], []
        if rid:
            cond.append("rid=?")
            args.append(rid)
        if state in ("open", "resolved"):
            cond.append("state=?")
            args.append(state)
        if cond:
            sql += " WHERE " + " AND ".join(cond)
        sql += " ORDER BY (state='open') DESC, ts DESC LIMIT ?"
        args.append(limit)
        names = {r["id"]: r["name"] for r in app.cfg.snapshot()["routers"]}
        rows = [{"id": a, "rid": b, "router": names.get(b, "Upstream" if not b else b), "kind": c, "severity": d,
                 "subject": e, "title": f, "message": g, "ts": t, "resolved_ts": rt, "state": stt, "notified": nt,
                 "idx": (ak.split(":")[2] if c == "iface_down" and ak and ak.count(":") == 3 else None)}
                for a, b, c, d, e, f, g, t, rt, stt, nt, ak in app.db.q(sql, args)]
        h.json({"items": rows, "open": sum(_open_counts().values())})

    def g_settings(h, s, q):
        cfg = app.cfg.snapshot()
        h.json({k: cfg[k] for k in ("web_port", "web_bind", "trust_proxy", "cookie_secure", "session_hours",
                                     "poll_interval", "snmp_timeout", "snmp_retries", "snmp_max_rep", "tz_offset_min", "retention",
                                     "ping", "alerts")})

    def g_users(h, s, q):
        h.json([{"username": u["username"], "role": u["role"]} for u in app.cfg.snapshot()["users"]])

    def g_backup(h, s, q):
        cfg = app.cfg.snapshot()
        body = json.dumps(cfg, indent=1, ensure_ascii=False)
        fn = "noc-monitor-backup-%s.json" % time.strftime("%Y%m%d-%H%M")
        h.send(200, body, "application/json; charset=utf-8",
               headers=[("Content-Disposition", 'attachment; filename="%s"' % fn)], compress=False)

    def _rss():
        try:
            with open("/proc/self/status") as f:
                for line in f:
                    if line.startswith("VmRSS:"):
                        return int(line.split()[1]) * 1024
        except Exception:
            return None

    def g_diag(h, s, q):
        cfg = app.cfg.snapshot()
        threads = health_snapshot()
        now = time.time()
        for t in threads:
            t["age"] = round(now - t["last"], 1) if t["last"] else None
        h.json({
            "version": VERSION, "python": sys.version.split()[0], "platform": platform.platform(),
            "sqlite": __import__("sqlite3").sqlite_version, "pid": os.getpid(),
            "uptime": int(now - START_TS), "rss": _rss(), "threads_total": threading.active_count(),
            "threads": sorted(threads, key=lambda x: x["name"]), "pollers": app.mgr.status(),
            "db": app.db.size_info(), "rows": app.db.counts(), "db_path": app.db.path,
            "sessions": app.sessions.count(), "notifier": dict(app.notifier.stats, queue=app.notifier.q.qsize()),
            "ping_mode": app.pinger.mode if app.pinger else None,
            "watermarks": {k: app.db.meta_get(k) for k in ("wm_if_m1", "wm_if_m5", "wm_if_h1", "wm_sys_m5",
                                                            "wm_ping_m5")},
            "routers": len(cfg["routers"]), "logs": recent_logs(int(_qs1(q, "logs", "150") or 150))[::-1],
            "server_time": now,
        })

    # ======================= API POST =======================
    def p_logout(h, s, d):
        app.sessions.drop(h.cookie(COOKIE))
        h.json({"ok": True}, headers=[("Set-Cookie", h.cookie_str(COOKIE, "", 0))])

    def p_router_save(h, s, d):
        r = dict(d.get("router") or d)
        rid = str(r.get("id") or "")
        pid = str(r.pop("from_panel", "") or "")
        r = {k: v for k, v in r.items() if k not in ("managed", "snmp_src")}
        ex0 = app.cfg.router(rid) if rid else None
        if pid and not rid:
            # Ditambahkan dari daftar router panel: nama, IP VPN, dan IP VPS diambil dari panel
            try:
                app.panel_sync.refresh()
            except Exception as e:
                raise ApiError("Panel tidak menjawab: %s" % e)
            x = app.panel_sync.items.get(pid)
            if not x:
                raise ApiError("Router tidak ada di panel")
            if app.cfg.router(pid):
                raise ApiError("Router %s sudah ada di NOC" % x.get("name"))
            r.update(app.panel_sync.fields(x))
            rid_new = pid
        else:
            rid_new = ""
            if ex0 and ex0.get("managed"):
                r.update({k: ex0[k] for k in ("name", "host", "snmp_src")})
        host = str(r.get("host", "")).strip()
        if not valid_host(host):
            raise ApiError("IP/host router tidak valid")
        if not str(r.get("name", "")).strip():
            raise ApiError("Nama router wajib diisi")
        if not r.get("managed") and not (ex0 and ex0.get("managed")):
            # IP VPS menurut router dideteksi otomatis (IP yang dipakai VPS menghubungi router)
            r["snmp_src"] = panel.source_ip(host, _int(r.get("snmp_port"), 161))
        port = _int(r.get("snmp_port"), 161)
        nm = str(r.get("name", "")).strip().lower()
        for ex in app.cfg.snapshot()["routers"]:
            if ex["id"] in (rid, rid_new):
                continue
            if ex["host"] == host and int(ex["snmp_port"]) == port:
                raise ApiError("IP %s sudah dipakai router %s%s" % (host, ex["name"], " (dari panel)" if ex.get("managed") else ""))
            if ex["name"].lower() == nm:
                raise ApiError("Nama %s sudah dipakai router lain" % ex["name"])

        def fn(c):
            for i, ex in enumerate(c["routers"]):
                if ex["id"] == rid:
                    c["routers"][i] = normalize_router(r, ex)
                    return c["routers"][i]["id"]
            if rid:
                raise ApiError("router tidak ditemukan", 404)
            nr = normalize_router(dict(r, id=rid_new))
            c["routers"].append(nr)
            return nr["id"]
        new_id = app.cfg.update(fn)
        log.info("router %s disimpan oleh %s", new_id, s["user"])
        h.json({"ok": True, "id": new_id})

    def g_panel_routers(h, s, q):
        if not panel.link():
            return h.json({"panel": False, "list": []})
        err = ""
        try:
            app.panel_sync.refresh()
        except Exception as e:
            err = str(e)[:200]
        h.json({"panel": True, "list": app.panel_sync.available(), "error": err})

    def g_srcip(h, s, q):
        host = str(_qs1(q, "host", "") or "").strip()
        if not valid_host(host):
            return h.json({"ip": ""})
        h.json({"ip": panel.source_ip(host, _int(_qs1(q, "port", 161), 161))})

    def p_router_delete(h, s, d):
        rid = str(d.get("id", ""))
        purge = bool(d.get("purge"))

        ex = app.cfg.router(rid)
        if ex and ex.get("managed"):
            raise ApiError("Router ini diambil dari panel. Hapus router di panel, NOC ikut menghapusnya.")

        def fn(c):
            n = len(c["routers"])
            c["routers"] = [r for r in c["routers"] if r["id"] != rid]
            if len(c["routers"]) == n:
                raise ApiError("router tidak ditemukan", 404)
            c["iface_meta"].pop(rid, None)
        app.cfg.update(fn)
        app.alerts.forget_router(rid)
        if purge:
            threading.Thread(target=app.db.purge_router, args=(rid,), daemon=True).start()
        log.info("router %s dihapus oleh %s (purge=%s)", rid, s["user"], purge)
        h.json({"ok": True})

    def p_router_test(h, s, d):
        host = str(d.get("host", "")).strip()
        if not valid_host(host):
            raise ApiError("IP/host tidak valid")
        port = max(1, min(65535, _int(d.get("snmp_port"), 161)))
        com = str(d.get("community") or "")
        if not com and d.get("id"):
            r = app.cfg.router(str(d["id"]))
            com = r["community"] if r else ""
        t0 = time.time()
        com = com or "public"
        used = com
        try:
            try:
                with Snmp(host, com, port, 2.5, 1) as sn:
                    v = sn.get_many(["1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.1.0", "1.3.6.1.2.1.1.3.0",
                                     "1.3.6.1.4.1.14988.1.1.4.4.0"])
            except SnmpTimeout:
                if com == "public":
                    raise
                used = "public"  # cadangan: community bawaan MikroTik
                with Snmp(host, used, port, 2.5, 0) as sn:
                    v = sn.get_many(["1.3.6.1.2.1.1.5.0", "1.3.6.1.2.1.1.1.0", "1.3.6.1.2.1.1.3.0",
                                     "1.3.6.1.4.1.14988.1.1.4.4.0"])
            with Snmp(host, used, port, 2.5, 1, app.cfg.snapshot()["snmp_max_rep"]) as sn:
                ifs = sn.walk("1.3.6.1.2.1.31.1.1.1.1", limit=2000)
            vals = list(v.values())
            h.json({"ok": True, "community": used, "fallback": used != com, "ms": int((time.time() - t0) * 1000), "name": vals[0], "descr": vals[1],
                    "uptime": (vals[2] or 0) // 100, "version": vals[3], "interfaces": len(ifs),
                    "ifs": [{"idx": k, "name": str(n)} for k, n in sorted(ifs.items(), key=lambda x: int(x[0]))
                            if not str(n).startswith("<")][:200]})
        except (SnmpError, OSError) as e:
            h.json({"ok": False, "error": str(e), "ms": int((time.time() - t0) * 1000)})

    def p_iface_meta(h, s, d):
        rid = str(d.get("rid", ""))
        idx = str(d.get("idx", ""))
        if not app.cfg.router(rid) or not idx.isdigit():
            raise ApiError("router/interface tidak valid")
        grp = str(d.get("group", "") or "")
        if grp and grp not in GROUPS:
            raise ApiError("grup tidak dikenal")

        def fn(c):
            m = c["iface_meta"].setdefault(rid, {}).setdefault(idx, {})
            for k in ("alias", "critical", "favorite", "hidden", "group", "quota_gb"):
                if k in d:
                    m[k] = d[k]
            if "wan" in d:
                for r in c["routers"]:
                    if r["id"] == rid:
                        w = set(r["wan_ifs"])
                        w.add(idx) if d["wan"] else w.discard(idx)
                        r["wan_ifs"] = sorted(w, key=int)
        app.cfg.update(fn)
        h.json({"ok": True})

    def p_iface_order(h, s, d):
        rid = str(d.get("rid", ""))
        order = d.get("order") or []
        if not app.cfg.router(rid) or not isinstance(order, list):
            raise ApiError("router/urutan tidak valid")
        order = [str(x) for x in order if str(x).isdigit()]

        def fn(c):
            meta = c["iface_meta"].setdefault(rid, {})
            for i, idx in enumerate(order):
                meta.setdefault(idx, {})["ord"] = (i + 1) * 10
        app.cfg.update(fn)
        h.json({"ok": True})

    def p_settings(h, s, d):
        def fn(c):
            for k in ("trust_proxy", "cookie_secure", "session_hours", "poll_interval", "snmp_timeout",
                      "snmp_retries", "snmp_max_rep", "tz_offset_min", "web_port", "web_bind"):
                if k in d:
                    c[k] = d[k]
            for k in ("retention", "ping", "alerts"):
                if isinstance(d.get(k), dict):
                    c[k].update(d[k])
        old_port = app.cfg.snapshot()["web_port"]
        app.cfg.update(fn)
        new = app.cfg.snapshot()
        h.json({"ok": True, "restart_needed": new["web_port"] != old_port})

    def p_alert_test(h, s, d):
        ch = d.get("channel", "all")
        a = app.cfg.snapshot()["alerts"]
        chans = ["telegram", "webhook"] if ch == "all" else [ch]
        if ch == "all":
            chans = [c for c in chans if a[c + "_enabled"]] or chans
        res = app.notifier.send(app.alerts.test_event(), channels=chans)
        h.json({"ok": all(r["ok"] for r in res.values()) if res else False, "results": res})

    def p_incidents_clear(h, s, d):
        n = app.db.exec("DELETE FROM incidents WHERE state='resolved'")
        h.json({"ok": True, "deleted": n})

    def p_user_save(h, s, d):
        name = str(d.get("username", "")).strip()
        role = "admin" if d.get("role") == "admin" else "viewer"
        pw = str(d.get("password") or "")
        if pw and len(pw) < 8:
            raise ApiError("Sandi minimal 8 karakter")
        state = {}

        def fn(c):
            u = next((x for x in c["users"] if x["username"].lower() == name.lower()), None)
            if u is None:
                if not pw:
                    raise ApiError("Sandi wajib untuk pengguna baru")
                if len(c["users"]) >= 50:
                    raise ApiError("Maksimal 50 pengguna")
                c["users"].append({"username": name, "role": role, "pw": auth.hash_pw(pw)})
                state["new"] = True
                return
            if u["role"] == "admin" and role != "admin" and sum(1 for x in c["users"] if x["role"] == "admin") <= 1:
                raise ApiError("Tidak bisa menurunkan admin terakhir")
            u["role"] = role
            if pw:
                u["pw"] = auth.hash_pw(pw)
                state["pw"] = u["username"]
        import re as _re
        if not _re.match(r"^[A-Za-z0-9_.\-]{2,32}$", name):
            raise ApiError("Username 2–32 karakter: huruf, angka, titik, minus, underscore")
        app.cfg.update(fn)
        app.sessions.set_role(name, role)
        if state.get("pw"):
            app.sessions.drop_user(state["pw"], keep_token=h.cookie(COOKIE) if state["pw"] == s["user"] else None)
        log.info("user %s disimpan (%s) oleh %s", name, role, s["user"])
        h.json({"ok": True})

    def p_user_delete(h, s, d):
        name = str(d.get("username", ""))
        if name.lower() == s["user"].lower():
            raise ApiError("Tidak bisa menghapus akun sendiri")

        def fn(c):
            u = next((x for x in c["users"] if x["username"].lower() == name.lower()), None)
            if not u:
                raise ApiError("pengguna tidak ada", 404)
            if u["role"] == "admin" and sum(1 for x in c["users"] if x["role"] == "admin") <= 1:
                raise ApiError("Tidak bisa menghapus admin terakhir")
            c["users"] = [x for x in c["users"] if x is not u]
        app.cfg.update(fn)
        app.sessions.drop_user(name)
        h.json({"ok": True})

    def p_password(h, s, d):
        old = str(d.get("old") or "")
        new = str(d.get("new") or "")
        if len(new) < 8:
            raise ApiError("Sandi baru minimal 8 karakter")
        u = next((x for x in app.cfg.snapshot()["users"] if x["username"] == s["user"]), None)
        if not u or not auth.verify_pw(old, u["pw"]):
            time.sleep(0.8)
            raise ApiError("Sandi lama salah", 403)

        def fn(c):
            for x in c["users"]:
                if x["username"] == s["user"]:
                    x["pw"] = auth.hash_pw(new)
        app.cfg.update(fn)
        app.sessions.drop_user(s["user"], keep_token=h.cookie(COOKIE))
        app.cfg.initial_password = None
        log.info("user %s mengganti sandi", s["user"])
        h.json({"ok": True})

    def p_restore(h, s, d):
        data = d.get("config") if isinstance(d.get("config"), dict) else d
        if not isinstance(data.get("routers"), list) and "host" not in data:
            raise ApiError("File bukan backup NOC Monitor (tidak ada daftar routers)")
        from .config import migrate_v1
        data, _m = migrate_v1(data)
        old_users = {u["username"] for u in app.cfg.snapshot()["users"]}
        app.cfg.replace(data, keep_users_if_empty=True)
        new_users = {u["username"] for u in app.cfg.snapshot()["users"]}
        if s["user"] not in new_users:
            pass  # sesi tetap berlaku sampai logout, user lama tidak lagi ada di config
        for gone in old_users - new_users:
            app.sessions.drop_user(gone)
        log.info("konfigurasi dipulihkan dari backup oleh %s", s["user"])
        h.json({"ok": True, "routers": len(app.cfg.snapshot()["routers"])})

    GET_API = {
        "/api/me": (g_me, None), "/api/routers": (g_routers, None), "/api/overview": (g_overview, None),
        "/api/live": (g_live, None), "/api/history": (g_history, None), "/api/syshist": (g_syshist, None),
        "/api/pinghist": (g_pinghist, None), "/api/ping": (g_ping, None), "/api/usage": (g_usage, None),
        "/api/incidents": (g_incidents, None), "/api/diag": (g_diag, None), "/api/overview/usage": (g_ov_usage, None),
        "/api/traffic/all": (g_traffic_all, None),
        "/api/settings": (g_settings, "admin"), "/api/users": (g_users, "admin"), "/api/backup": (g_backup, "admin"),
        "/api/panel/routers": (g_panel_routers, "admin"), "/api/srcip": (g_srcip, "admin"),
    }
    POST_API = {
        "/api/logout": (p_logout, None), "/api/account/password": (p_password, None),
        "/api/routers/save": (p_router_save, "admin"), "/api/routers/delete": (p_router_delete, "admin"),
        "/api/routers/test": (p_router_test, "admin"), "/api/iface_meta": (p_iface_meta, "admin"),
        "/api/iface_order": (p_iface_order, "admin"),
        "/api/settings": (p_settings, "admin"), "/api/alerts/test": (p_alert_test, "admin"),
        "/api/incidents/clear": (p_incidents_clear, "admin"), "/api/users/save": (p_user_save, "admin"),
        "/api/users/delete": (p_user_delete, "admin"), "/api/restore": (p_restore, "admin"),
    }
    return H


class Server(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True
    request_queue_size = 64

    def handle_error(self, request, client_address):
        # Klien memutus koneksi di tengah pengiriman (refresh, sinyal
        # seluler hilang, pemindai internet) adalah kejadian normal,
        # bukan kerusakan: abaikan tanpa mencetak traceback ke log.
        if isinstance(sys.exc_info()[1], (ConnectionResetError,
                                          ConnectionAbortedError,
                                          BrokenPipeError)):
            return
        super().handle_error(request, client_address)


def serve(app):
    cfg = app.cfg.snapshot()
    srv = Server((cfg["web_bind"], cfg["web_port"]), make_handler(app))
    srv.timeout = 30
    log.info("web UI di http://%s:%d", cfg["web_bind"], cfg["web_port"])
    srv.serve_forever()
