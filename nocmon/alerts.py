"""Mesin alert: debounce, cooldown, deteksi flapping, log insiden SQLite, notifikasi Telegram & Webhook."""
import json
import queue
import threading
import time
import urllib.error
import urllib.request

from .util import beat, fmt_dur, log

SEV_ICON = {"critical": "🔴", "major": "🟠", "warning": "🟡", "info": "🔵", "ok": "🟢"}


def _ts(t, off_min):
    return time.strftime("%Y-%m-%d %H:%M:%S", time.gmtime(t + off_min * 60))


def _esc(s):
    return str(s).replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;")


class Notifier(threading.Thread):
    def __init__(self, cfg):
        super().__init__(name="notifier", daemon=True)
        self.cfg = cfg
        self.q = queue.Queue(maxsize=500)
        self.stats = {"sent": 0, "failed": 0, "last_ok": 0, "last_err": "", "last_err_ts": 0, "dropped": 0}

    def push(self, event):
        try:
            self.q.put_nowait(event)
        except queue.Full:
            self.stats["dropped"] += 1
            log.warning("antrian notifikasi penuh — event dibuang: %s", event.get("title"))

    def run(self):
        while True:
            try:
                ev = self.q.get(timeout=30)
            except queue.Empty:
                beat("notifier", queue=self.q.qsize())
                continue
            res = self.send(ev)
            ok = all(r["ok"] for r in res.values()) if res else True
            beat("notifier", ok=ok, error="; ".join("%s: %s" % (k, v["error"]) for k, v in res.items() if not v["ok"]),
                 queue=self.q.qsize())

    # ---------- kanal ----------
    def send(self, ev, channels=None):
        a = self.cfg.snapshot()["alerts"]
        out = {}
        want_tg = a["telegram_enabled"] if channels is None else ("telegram" in channels)
        want_wh = a["webhook_enabled"] if channels is None else ("webhook" in channels)
        if want_tg:
            out["telegram"] = self._retry(lambda: self._telegram(a, ev))
        if want_wh:
            out["webhook"] = self._retry(lambda: self._webhook(a, ev))
        for k, r in out.items():
            if r["ok"]:
                self.stats["sent"] += 1
                self.stats["last_ok"] = time.time()
            else:
                self.stats["failed"] += 1
                self.stats["last_err"] = "%s: %s" % (k, r["error"])
                self.stats["last_err_ts"] = time.time()
                log.warning("notifikasi %s gagal: %s", k, r["error"])
        return out

    def _retry(self, fn, tries=3):
        err = ""
        for i in range(tries):
            try:
                fn()
                return {"ok": True, "error": ""}
            except Exception as e:
                err = str(e)[:300]
                if "401" in err or "400" in err or "belum diisi" in err:
                    break
                time.sleep(1.5 * (i + 1))
        return {"ok": False, "error": err}

    def _post(self, url, body, headers=None):
        h = {"Content-Type": "application/json", "User-Agent": "NOC-Monitor/2"}
        h.update(headers or {})
        req = urllib.request.Request(url, data=json.dumps(body).encode(), headers=h, method="POST")
        try:
            with urllib.request.urlopen(req, timeout=12) as r:
                data = r.read(65536)
                return r.status, data
        except urllib.error.HTTPError as e:
            detail = e.read(300).decode("utf-8", "replace")
            raise RuntimeError("HTTP %d %s" % (e.code, detail))

    def _telegram(self, a, ev):
        if not a["telegram_token"] or not a["telegram_chat"]:
            raise RuntimeError("Bot token / chat ID belum diisi")
        url = "https://api.telegram.org/bot%s/sendMessage" % a["telegram_token"]
        for chat in [c.strip() for c in a["telegram_chat"].split(",") if c.strip()]:
            _st, data = self._post(url, {"chat_id": chat, "text": ev["html"], "parse_mode": "HTML",
                                         "disable_web_page_preview": True})
            try:
                j = json.loads(data.decode())
                if not j.get("ok"):
                    raise RuntimeError(j.get("description", "Telegram menolak"))
            except ValueError:
                pass

    def _webhook(self, a, ev):
        if not a["webhook_url"]:
            raise RuntimeError("URL webhook belum diisi")
        headers = {}
        if a["webhook_headers"].strip():
            try:
                headers = {str(k): str(v) for k, v in json.loads(a["webhook_headers"]).items()}
            except Exception:
                raise RuntimeError("Header webhook harus JSON object, cth {\"Authorization\":\"Bearer xxx\"}")
        fmt = a["webhook_format"]
        if fmt == "discord":
            body = {"content": ev["text"][:1990], "username": a["label"]}
        elif fmt == "slack":
            body = {"text": ev["text"]}
        elif fmt == "text":
            body = {"message": ev["text"], "text": ev["text"]}
        else:
            body = {k: ev.get(k) for k in ("title", "message", "severity", "state", "kind", "router", "router_id",
                                           "subject", "ts", "duration", "label")}
            body["text"] = ev["text"]
        self._post(a["webhook_url"], body, headers)


class AlertEngine:
    def __init__(self, cfg, db, notifier):
        self.cfg = cfg
        self.db = db
        self.notifier = notifier
        self.lock = threading.Lock()
        self.states = {}
        self._restore_open()

    def _restore_open(self):
        try:
            for iid, akey, ts in self.db.q("SELECT id, akey, ts FROM incidents WHERE state='open'"):
                self.states[akey] = self._new_state()
                self.states[akey].update({"active": True, "incident": iid, "since": ts, "first_bad": ts})
        except Exception:
            log.exception("gagal memuat insiden terbuka")

    @staticmethod
    def _new_state():
        return {"bad": 0, "good": 0, "active": False, "incident": None, "since": 0, "first_bad": 0,
                "last_sent": 0, "flips": [], "flapping": False, "flap_notified": 0}

    def _router_name(self, rid):
        r = self.cfg.router(rid) if rid else None
        return r["name"] if r else ("Upstream" if not rid else rid)

    def check(self, key, rid, kind, bad, subject, title_bad, title_ok, detail="", severity="warning",
              debounce=None, enabled=True):
        """Evaluasi satu kondisi. bad=None berarti 'tidak bisa dinilai' (dilewati)."""
        if bad is None:
            return
        a = self.cfg.snapshot()["alerts"]
        if not enabled:
            bad = False
        db_n = debounce or a["debounce"]
        now = time.time()
        with self.lock:
            st = self.states.get(key)
            if st is None:
                if not bad:
                    return  # tidak perlu menyimpan state untuk kondisi yang sehat
                st = self.states[key] = self._new_state()
            if bad:
                if st["bad"] == 0:
                    st["first_bad"] = now
                st["bad"] += 1
                st["good"] = 0
            else:
                st["good"] += 1
                st["bad"] = 0
            fire = (not st["active"]) and bad and st["bad"] >= db_n
            recover = st["active"] and (not bad) and st["good"] >= a["recover_debounce"]
            if not (fire or recover):
                if not st["active"] and not bad and st["good"] > 50 and not st["flips"]:
                    self.states.pop(key, None)
                # Router yang masih bermasalah: penyebabnya bisa berubah (mis. kini membalas ping tapi
                # SNMP diam) → judul/jenis insiden terbuka diperbarui tanpa notifikasi baru.
                if (st["active"] and bad and st.get("incident") and kind in ("router_down", "snmp_down")
                        and st.get("title") != title_bad):
                    st["title"] = title_bad
                    self.db.exec("UPDATE incidents SET title=?, kind=?, severity=? WHERE id=? AND state='open'",
                                 (title_bad, kind, severity, st["incident"]))
                return
            # flapping: terlalu sering berganti status dalam jendela waktu
            st["flips"] = [t for t in st["flips"] if t > now - a["flap_window"]] + [now]
            was_flapping = st["flapping"]
            st["flapping"] = len(st["flips"]) >= a["flap_count"]
            ev = None
            if fire:
                st["active"] = True
                st["since"] = st["first_bad"] or now
                iid = self.db.write(lambda c: c.execute(
                    """INSERT INTO incidents(akey,rid,kind,severity,subject,title,message,ts,state)
                       VALUES(?,?,?,?,?,?,?,?, 'open')""",
                    (key, rid, kind, severity, subject, title_bad, detail, int(st["since"]))).lastrowid)
                st["incident"] = iid
                st["title"] = title_bad
                ev = self._event("problem", rid, kind, severity, subject, title_bad, detail, st["since"], None)
            else:
                dur = now - (st["since"] or now)
                iid = st["incident"]
                if iid:
                    self.db.exec("UPDATE incidents SET state='resolved', resolved_ts=? WHERE id=?", (int(now), iid))
                st.update({"active": False, "incident": None})
                if a["notify_recovery"]:
                    ev = self._event("recovery", rid, kind, "ok", subject, title_ok, detail, st["since"], dur)
            if ev is None:
                return
            # anti-spam
            if st["flapping"]:
                if not was_flapping or now - st["flap_notified"] > a["flap_window"]:
                    st["flap_notified"] = now
                    ev = self._event("flapping", rid, kind, "major", subject,
                                     "FLAPPING: %s" % subject,
                                     "Status berganti %d× dalam %s — notifikasi ditahan sampai stabil."
                                     % (len(st["flips"]), fmt_dur(a["flap_window"])), now, None)
                else:
                    return
            elif ev["state"] == "problem" and now - st["last_sent"] < a["cooldown"]:
                log.info("alert %s dalam cooldown — hanya dicatat", key)
                return
            st["last_sent"] = now
            if iid:
                self.db.exec("UPDATE incidents SET notified=1 WHERE id=?", (iid,))
        self.notifier.push(ev)

    def _event(self, state, rid, kind, severity, subject, title, detail, since, dur):
        cfg = self.cfg.snapshot()
        off = cfg["tz_offset_min"]
        label = cfg["alerts"]["label"]
        router = self._router_name(rid) if state != "test" else "Panel NOC Monitor"
        icon = SEV_ICON.get(severity, "⚪") if state != "flapping" else "🔁"
        head = {"problem": "PROBLEM", "recovery": "RECOVERED", "flapping": "FLAPPING", "test": "TEST"}[state]
        when = _ts(time.time(), off)
        lines_t = ["%s [%s] %s — %s" % (icon, label, head, title), "Router: %s" % router]
        lines_h = ["%s <b>[%s] %s</b> — %s" % (icon, _esc(label), head, _esc(title)),
                   "Router: <b>%s</b>" % _esc(router)]
        if detail:
            lines_t.append(detail)
            lines_h.append(_esc(detail))
        if state == "recovery" and dur is not None:
            lines_t.append("Durasi gangguan: %s" % fmt_dur(dur))
            lines_h.append("Durasi gangguan: <b>%s</b>" % fmt_dur(dur))
            lines_t.append("Mulai: %s" % _ts(since, off))
            lines_h.append("Mulai: %s" % _ts(since, off))
        lines_t.append("Waktu: %s" % when)
        lines_h.append("Waktu: <code>%s</code>" % when)
        return {"state": state, "kind": kind, "severity": severity, "router": router, "router_id": rid,
                "subject": subject, "title": title, "message": detail, "ts": int(time.time()),
                "duration": int(dur) if dur is not None else None, "label": label,
                "text": "\n".join(lines_t), "html": "\n".join(lines_h)}

    def test_event(self):
        return self._event("test", "", "test", "info", "Test", "Uji notifikasi dari panel NOC Monitor",
                           "Jika pesan ini masuk, konfigurasi notifikasi sudah benar.", time.time(), None)

    def active_list(self):
        with self.lock:
            return {k: dict(v) for k, v in self.states.items() if v["active"]}

    def retire_ifaces(self, rid, watch):
        """Interface yang tidak lagi dipantau (tanda Kritis/WAN dilepas) → state dibuang dan insiden
        terbukanya ditutup tanpa notifikasi "pulih" (bukan pulih, hanya tidak dipantau lagi)."""
        pre = rid + ":if:"
        done = []
        with self.lock:
            for k in [k for k in self.states if k.startswith(pre)]:
                parts = k.split(":")
                if len(parts) == 4 and parts[3] in ("down", "util") and parts[2] not in watch:
                    st = self.states.pop(k)
                    if st.get("incident"):
                        done.append(st["incident"])
        now = int(time.time())
        for iid in done:
            self.db.exec("UPDATE incidents SET state='resolved', resolved_ts=? WHERE id=? AND state='open'", (now, iid))
        if done:
            log.info("%d alert interface %s ditutup: interface tidak dipantau lagi", len(done), rid)

    def forget_router(self, rid):
        """Router dihapus → tutup insiden terbuka miliknya."""
        with self.lock:
            for k in [k for k in self.states if k.startswith(rid + ":") or k.startswith("ping:r:" + rid + ":")]:
                self.states.pop(k, None)
        self.db.exec("UPDATE incidents SET state='resolved', resolved_ts=? WHERE rid=? AND state='open'",
                     (int(time.time()), rid))
