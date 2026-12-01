"""Lapisan SQLite: WAL mode, skema multi-tier (raw → 1m → 5m → 1h), roll-up otomatis, retensi, kueri grafik."""
import os
import sqlite3
import threading
import time

from .util import log

SCHEMA = """
CREATE TABLE IF NOT EXISTS meta(k TEXT PRIMARY KEY, v TEXT);

CREATE TABLE IF NOT EXISTS if_raw(
  ts INTEGER NOT NULL, rid TEXT NOT NULL, idx TEXT NOT NULL,
  rin REAL, rout REAL, bin INTEGER, bout INTEGER, ein INTEGER, eout INTEGER, din INTEGER, dout INTEGER, up INTEGER);
CREATE INDEX IF NOT EXISTS if_raw_q ON if_raw(rid, idx, ts);
CREATE INDEX IF NOT EXISTS if_raw_ts ON if_raw(ts);

CREATE TABLE IF NOT EXISTS if_m1(rid TEXT, idx TEXT, ts INTEGER, ain REAL, aout REAL, xin REAL, xout REAL,
  bin INTEGER, bout INTEGER, ein INTEGER, eout INTEGER, din INTEGER, dout INTEGER, n INTEGER,
  PRIMARY KEY(rid, idx, ts)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS if_m1_ts ON if_m1(ts);
CREATE TABLE IF NOT EXISTS if_m5(rid TEXT, idx TEXT, ts INTEGER, ain REAL, aout REAL, xin REAL, xout REAL,
  bin INTEGER, bout INTEGER, ein INTEGER, eout INTEGER, din INTEGER, dout INTEGER, n INTEGER,
  PRIMARY KEY(rid, idx, ts)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS if_m5_ts ON if_m5(ts);
CREATE TABLE IF NOT EXISTS if_h1(rid TEXT, idx TEXT, ts INTEGER, ain REAL, aout REAL, xin REAL, xout REAL,
  bin INTEGER, bout INTEGER, ein INTEGER, eout INTEGER, din INTEGER, dout INTEGER, n INTEGER,
  PRIMARY KEY(rid, idx, ts)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS if_h1_ts ON if_h1(ts);

CREATE TABLE IF NOT EXISTS sys_raw(ts INTEGER NOT NULL, rid TEXT NOT NULL, ok INTEGER, poll_ms INTEGER,
  cpu REAL, mem_used INTEGER, mem_total INTEGER, disk_used INTEGER, disk_total INTEGER,
  temp REAL, cpu_temp REAL, volt REAL, pppoe INTEGER, hotspot INTEGER, uptime INTEGER);
CREATE INDEX IF NOT EXISTS sys_raw_q ON sys_raw(rid, ts);
CREATE INDEX IF NOT EXISTS sys_raw_ts ON sys_raw(ts);
CREATE TABLE IF NOT EXISTS sys_m5(rid TEXT, ts INTEGER, cpu REAL, cpu_max REAL, mem REAL, disk REAL, temp REAL,
  volt REAL, pppoe INTEGER, hotspot INTEGER, avail REAL, poll_ms REAL, n INTEGER,
  PRIMARY KEY(rid, ts)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS sys_m5_ts ON sys_m5(ts);

CREATE TABLE IF NOT EXISTS ping_raw(ts INTEGER NOT NULL, target TEXT NOT NULL, rtt REAL, rtt_min REAL,
  rtt_max REAL, jitter REAL, loss REAL);
CREATE INDEX IF NOT EXISTS ping_raw_q ON ping_raw(target, ts);
CREATE INDEX IF NOT EXISTS ping_raw_ts ON ping_raw(ts);
CREATE TABLE IF NOT EXISTS ping_m5(target TEXT, ts INTEGER, rtt REAL, rtt_max REAL, jitter REAL, loss REAL,
  n INTEGER, PRIMARY KEY(target, ts)) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS ping_m5_ts ON ping_m5(ts);

CREATE TABLE IF NOT EXISTS usage_daily(rid TEXT, idx TEXT, day TEXT, bin INTEGER, bout INTEGER,
  PRIMARY KEY(rid, idx, day)) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS incidents(id INTEGER PRIMARY KEY AUTOINCREMENT, akey TEXT, rid TEXT, kind TEXT,
  severity TEXT, subject TEXT, title TEXT, message TEXT, ts INTEGER, resolved_ts INTEGER, state TEXT,
  notified INTEGER DEFAULT 0);
CREATE INDEX IF NOT EXISTS incidents_ts ON incidents(ts);
CREATE INDEX IF NOT EXISTS incidents_state ON incidents(state);

CREATE TABLE IF NOT EXISTS iface_cache(rid TEXT, idx TEXT, name TEXT, alias TEXT, type INTEGER, speed INTEGER,
  last_seen INTEGER, PRIMARY KEY(rid, idx)) WITHOUT ROWID;
"""

IF_TIERS = (("if_m1", 60), ("if_m5", 300), ("if_h1", 3600))


class DB:
    def __init__(self, path):
        self.path = path
        self.local = threading.local()
        self.wlock = threading.Lock()
        c = self.conn()
        c.executescript(SCHEMA)
        c.commit()
        mode = c.execute("PRAGMA journal_mode").fetchone()[0]
        log.info("SQLite %s, journal_mode=%s, file=%s", sqlite3.sqlite_version, mode, path)

    def conn(self):
        c = getattr(self.local, "c", None)
        if c is None:
            c = sqlite3.connect(self.path, timeout=15, check_same_thread=False)
            c.execute("PRAGMA journal_mode=WAL")
            c.execute("PRAGMA synchronous=NORMAL")
            c.execute("PRAGMA temp_store=MEMORY")
            c.execute("PRAGMA busy_timeout=15000")
            c.execute("PRAGMA cache_size=-8000")
            c.execute("PRAGMA foreign_keys=OFF")
            self.local.c = c
        return c

    def q(self, sql, args=()):
        return self.conn().execute(sql, args).fetchall()

    def q1(self, sql, args=()):
        return self.conn().execute(sql, args).fetchone()

    def write(self, fn):
        """Semua tulis diserialisasi lewat satu lock → tidak pernah 'database is locked'."""
        with self.wlock:
            c = self.conn()
            try:
                res = fn(c)
                c.commit()
                return res
            except Exception:
                c.rollback()
                raise

    def exec(self, sql, args=()):
        return self.write(lambda c: c.execute(sql, args).rowcount)

    # ---------- meta ----------
    def meta_get(self, k, default=None):
        r = self.q1("SELECT v FROM meta WHERE k=?", (k,))
        return r[0] if r else default

    def meta_set_c(self, c, k, v):
        c.execute("INSERT INTO meta(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v", (k, str(v)))

    def size_info(self):
        out = {}
        for suf in ("", "-wal", "-shm"):
            p = self.path + suf
            out["db" + suf.replace("-", "_")] = os.path.getsize(p) if os.path.exists(p) else 0
        return out

    def counts(self):
        res = {}
        for t in ("if_raw", "if_m1", "if_m5", "if_h1", "sys_raw", "sys_m5", "ping_raw", "ping_m5",
                  "usage_daily", "incidents", "iface_cache"):
            try:
                res[t] = self.q1("SELECT COUNT(*) FROM %s" % t)[0]
            except Exception:
                res[t] = None
        return res

    # ---------- migrasi data versi 1 ----------
    def migrate_v1_samples(self, rid):
        has = self.q1("SELECT name FROM sqlite_master WHERE type='table' AND name='samples'")
        if not has or self.meta_get("v1_migrated"):
            return 0
        if not rid:
            return 0

        def fn(c):
            n = c.execute("""INSERT OR IGNORE INTO if_m1(rid,idx,ts,ain,aout,xin,xout,bin,bout,ein,eout,din,dout,n)
                SELECT ?, idx, (ts/60)*60 b, AVG(rate_in)*1e6, AVG(rate_out)*1e6, MAX(rate_in)*1e6, MAX(rate_out)*1e6,
                       NULL, NULL, NULL, NULL, NULL, NULL, COUNT(rate_in)
                FROM samples WHERE rate_in IS NOT NULL GROUP BY idx, b""", (rid,)).rowcount
            c.execute("""INSERT OR IGNORE INTO iface_cache(rid,idx,name,alias,type,speed,last_seen)
                SELECT ?, idx, MAX(name), '', 0, MAX(speed), MAX(ts) FROM samples GROUP BY idx""", (rid,))
            first = c.execute("SELECT MIN(ts) FROM if_m1").fetchone()[0]
            if first:
                self.meta_set_c(c, "wm_if_m5", (first // 300) * 300)
                self.meta_set_c(c, "wm_if_h1", (first // 3600) * 3600)
            c.execute("ALTER TABLE samples RENAME TO samples_v1")
            self.meta_set_c(c, "v1_migrated", int(time.time()))
            return n
        n = self.write(fn)
        log.info("riwayat versi 1 dimigrasi: %d baris 1-menit (tabel lama diganti nama samples_v1)", n)
        return n

    # ---------- roll-up ----------
    def rollup(self, tz_off_sec, now=None):
        now = int(now or time.time())
        done = {}
        cut1 = ((now - 20) // 60) * 60  # menit lengkap terakhir (beri jeda 20 dtk untuk polling yang lambat)
        wm1 = self.meta_get("wm_if_m1")
        if wm1 is None:
            r = self.q1("SELECT MIN(ts) FROM if_raw")
            wm1 = ((r[0] // 60) * 60) if r and r[0] else cut1
        wm1 = int(wm1)
        if cut1 > wm1:
            # proses per maksimal 6 jam agar transaksi tidak terlalu besar
            hi = min(cut1, wm1 + 6 * 3600)

            def f1(c):
                c.execute("""INSERT OR REPLACE INTO if_m1(rid,idx,ts,ain,aout,xin,xout,bin,bout,ein,eout,din,dout,n)
                    SELECT rid, idx, (ts/60)*60 b, AVG(rin), AVG(rout), MAX(rin), MAX(rout), SUM(bin), SUM(bout),
                           SUM(ein), SUM(eout), SUM(din), SUM(dout), COUNT(rin)
                    FROM if_raw WHERE ts>=? AND ts<? GROUP BY rid, idx, b""", (wm1, hi))
                c.execute("""INSERT INTO usage_daily(rid,idx,day,bin,bout)
                    SELECT rid, idx, date(ts+?, 'unixepoch') d, COALESCE(SUM(bin),0), COALESCE(SUM(bout),0)
                    FROM if_raw WHERE ts>=? AND ts<? AND (bin IS NOT NULL OR bout IS NOT NULL) GROUP BY rid, idx, d
                    ON CONFLICT(rid,idx,day) DO UPDATE SET bin=bin+excluded.bin, bout=bout+excluded.bout""",
                          (tz_off_sec, wm1, hi))
                self.meta_set_c(c, "wm_if_m1", hi)
            self.write(f1)
            done["m1"] = hi
            wm1 = hi

        # tier atas dari tier di bawahnya
        src_wm = wm1
        for (src, _sres), (dst, dres) in zip(IF_TIERS[:-1], IF_TIERS[1:]):
            cut = (src_wm // dres) * dres
            key = "wm_" + dst
            wm = self.meta_get(key)
            if wm is None:
                r = self.q1("SELECT MIN(ts) FROM %s" % src)
                wm = ((r[0] // dres) * dres) if r and r[0] else cut
            wm = int(wm)
            if cut > wm:
                def f2(c, src=src, dst=dst, dres=dres, wm=wm, cut=cut, key=key):
                    c.execute("""INSERT OR REPLACE INTO %s(rid,idx,ts,ain,aout,xin,xout,bin,bout,ein,eout,din,dout,n)
                        SELECT rid, idx, (ts/%d)*%d b,
                               SUM(ain*n)/NULLIF(SUM(CASE WHEN ain IS NULL THEN 0 ELSE n END),0),
                               SUM(aout*n)/NULLIF(SUM(CASE WHEN aout IS NULL THEN 0 ELSE n END),0),
                               MAX(xin), MAX(xout), SUM(bin), SUM(bout), SUM(ein), SUM(eout), SUM(din), SUM(dout), SUM(n)
                        FROM %s WHERE ts>=? AND ts<? GROUP BY rid, idx, b""" % (dst, dres, dres, src), (wm, cut))
                    self.meta_set_c(c, key, cut)
                self.write(f2)
                done[dst] = cut
            src_wm = cut if cut > wm else wm

        # sistem & ping → 5 menit
        cut5 = ((now - 20) // 300) * 300
        for key, src, sql in (
            ("wm_sys_m5", "sys_raw", """INSERT OR REPLACE INTO sys_m5(rid,ts,cpu,cpu_max,mem,disk,temp,volt,pppoe,hotspot,avail,poll_ms,n)
                SELECT rid, (ts/300)*300 b, AVG(cpu), MAX(cpu), AVG(100.0*mem_used/NULLIF(mem_total,0)),
                       AVG(100.0*disk_used/NULLIF(disk_total,0)), AVG(temp), AVG(volt), MAX(pppoe), MAX(hotspot),
                       100.0*SUM(ok)/COUNT(*), AVG(poll_ms), COUNT(*)
                FROM sys_raw WHERE ts>=? AND ts<? GROUP BY rid, b"""),
            ("wm_ping_m5", "ping_raw", """INSERT OR REPLACE INTO ping_m5(target,ts,rtt,rtt_max,jitter,loss,n)
                SELECT target, (ts/300)*300 b, AVG(rtt), MAX(rtt_max), AVG(jitter), AVG(loss), COUNT(*)
                FROM ping_raw WHERE ts>=? AND ts<? GROUP BY target, b"""),
        ):
            wm = self.meta_get(key)
            if wm is None:
                r = self.q1("SELECT MIN(ts) FROM %s" % src)
                wm = ((r[0] // 300) * 300) if r and r[0] else cut5
            wm = int(wm)
            if cut5 > wm:
                def f3(c, sql=sql, wm=wm, key=key):
                    c.execute(sql, (wm, cut5))
                    self.meta_set_c(c, key, cut5)
                self.write(f3)
                done[key] = cut5
        return done

    def retention(self, ret, now=None):
        now = int(now or time.time())
        plan = (
            ("if_raw", ret["raw_hours"] * 3600), ("sys_raw", ret["raw_hours"] * 3600),
            ("ping_raw", ret["raw_hours"] * 3600),
            ("if_m1", ret["m1_days"] * 86400), ("if_m5", ret["m5_days"] * 86400),
            ("sys_m5", ret["m5_days"] * 86400), ("ping_m5", ret["m5_days"] * 86400),
            ("if_h1", ret["h1_days"] * 86400),
        )
        total = 0
        for table, keep in plan:
            # raw tidak boleh dihapus sebelum di-roll-up
            limit = now - keep
            if table == "if_raw":
                wm = self.meta_get("wm_if_m1")
                if wm is not None:
                    limit = min(limit, int(wm))
            total += self.exec("DELETE FROM %s WHERE ts < ?" % table, (limit,))
        total += self.exec("DELETE FROM incidents WHERE state='resolved' AND ts < ?",
                           (now - ret["incidents_days"] * 86400,))
        keep_days = max(ret["h1_days"], 400)
        cutoff_day = time.strftime("%Y-%m-%d", time.gmtime(now - keep_days * 86400))
        total += self.exec("DELETE FROM usage_daily WHERE day < ?", (cutoff_day,))
        try:
            with self.wlock:
                self.conn().execute("PRAGMA wal_checkpoint(TRUNCATE)")
        except Exception as e:
            log.warning("wal_checkpoint gagal: %s", e)
        return total

    def purge_router(self, rid):
        def fn(c):
            for t in ("if_raw", "if_m1", "if_m5", "if_h1", "sys_raw", "sys_m5", "usage_daily", "iface_cache",
                      "incidents"):
                c.execute("DELETE FROM %s WHERE rid=?" % t, (rid,))
            c.execute("DELETE FROM ping_raw WHERE target=?", ("r:" + rid,))
            c.execute("DELETE FROM ping_m5 WHERE target=?", ("r:" + rid,))
        self.write(fn)
