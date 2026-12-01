"""Autentikasi: hash sandi PBKDF2, sesi (persisten ke sessions.json), CSRF, rate-limit login."""
import base64
import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from collections import deque

from .util import log

ITER = 160000


def _b64(b):
    return base64.b64encode(b).decode()


def hash_pw(pw):
    salt = os.urandom(16)
    dk = hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), salt, ITER)
    return "pbkdf2_sha256$%d$%s$%s" % (ITER, _b64(salt), _b64(dk))


def verify_pw(pw, stored):
    try:
        algo, it, salt, dk = stored.split("$")
        if algo != "pbkdf2_sha256":
            return False
        calc = hashlib.pbkdf2_hmac("sha256", pw.encode("utf-8"), base64.b64decode(salt), int(it))
        return hmac.compare_digest(calc, base64.b64decode(dk))
    except Exception:
        return False


_DUMMY = None


def dummy_verify(pw):
    """Dipakai saat username tidak ada, supaya waktu respons sama (anti user-enumeration)."""
    global _DUMMY
    if _DUMMY is None:
        _DUMMY = hash_pw(secrets.token_hex(8))
    verify_pw(pw, _DUMMY)
    return False


def gen_password(n=14):
    alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789"
    return "".join(secrets.choice(alphabet) for _ in range(n))


def _thash(token):
    return hashlib.sha256(token.encode()).hexdigest()


class Sessions:
    """Token sesi disimpan sebagai hash SHA-256 di sessions.json (chmod 600), jadi restart service tidak
    membuat wallboard NOC ter-logout, dan file bocor pun tidak bisa dipakai untuk login."""

    def __init__(self, path):
        self.path = path
        self.lock = threading.Lock()
        self.items = {}
        self._load()

    def _load(self):
        try:
            with open(self.path) as f:
                raw = json.load(f)
            now = time.time()
            self.items = {k: v for k, v in raw.items() if v.get("exp", 0) > now}
        except FileNotFoundError:
            self.items = {}
        except Exception as e:
            log.warning("sessions.json tidak terbaca (%s) — semua sesi direset", e)
            self.items = {}

    def _save(self):
        tmp = self.path + ".tmp"
        try:
            with open(tmp, "w") as f:
                json.dump(self.items, f)
            os.replace(tmp, self.path)
            os.chmod(self.path, 0o600)
        except Exception as e:
            log.warning("gagal menyimpan sesi: %s", e)

    def create(self, user, role, hours, ip=""):
        token = secrets.token_urlsafe(32)
        now = time.time()
        with self.lock:
            self.items[_thash(token)] = {"user": user, "role": role, "csrf": secrets.token_urlsafe(24),
                                         "exp": now + hours * 3600, "created": now, "ip": ip, "seen": now}
            self._save()
        return token

    def get(self, token, hours):
        if not token:
            return None
        h = _thash(token)
        now = time.time()
        with self.lock:
            s = self.items.get(h)
            if not s:
                return None
            if s["exp"] < now:
                self.items.pop(h, None)
                self._save()
                return None
            s["seen"] = now
            # perpanjang otomatis bila sisa umur < setengah (sliding session)
            if s["exp"] - now < hours * 1800:
                s["exp"] = now + hours * 3600
                self._save()
            return dict(s)

    def drop(self, token):
        with self.lock:
            if self.items.pop(_thash(token or ""), None) is not None:
                self._save()

    def drop_user(self, user, keep_token=None):
        keep = _thash(keep_token) if keep_token else None
        with self.lock:
            for k in [k for k, v in self.items.items() if v["user"] == user and k != keep]:
                self.items.pop(k, None)
            self._save()

    def set_role(self, user, role):
        with self.lock:
            for v in self.items.values():
                if v["user"] == user:
                    v["role"] = role
            self._save()

    def count(self):
        now = time.time()
        with self.lock:
            return sum(1 for v in self.items.values() if v["exp"] > now)


class LoginLimiter:
    """Maks 5 gagal / 10 menit per IP → diblok 15 menit."""

    def __init__(self, max_fail=5, window=600, block=900):
        self.max_fail, self.window, self.block = max_fail, window, block
        self.fails = {}
        self.blocked = {}
        self.lock = threading.Lock()

    def check(self, ip):
        now = time.time()
        with self.lock:
            until = self.blocked.get(ip, 0)
            if until > now:
                return int(until - now)
            self.blocked.pop(ip, None)
            return 0

    def fail(self, ip):
        now = time.time()
        with self.lock:
            dq = self.fails.setdefault(ip, deque())
            dq.append(now)
            while dq and dq[0] < now - self.window:
                dq.popleft()
            if len(dq) >= self.max_fail:
                self.blocked[ip] = now + self.block
                dq.clear()
                log.warning("login diblok sementara untuk IP %s (terlalu banyak percobaan gagal)", ip)
            if len(self.fails) > 5000:  # cegah memori membengkak
                self.fails = {k: v for k, v in self.fails.items() if v}

    def success(self, ip):
        with self.lock:
            self.fails.pop(ip, None)
