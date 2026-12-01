"""Thread pemeliharaan: roll-up 1m/5m/1h + kuota harian (tiap 30 dtk), retensi & checkpoint WAL (tiap jam)."""
import threading
import time

from .util import beat, log


class Maintenance(threading.Thread):
    def __init__(self, cfg, db):
        super().__init__(name="maintenance", daemon=True)
        self.cfg, self.db = cfg, db
        self.last_ret = 0
        self.last = {}

    def run(self):
        time.sleep(5)
        while True:
            t0 = time.time()
            try:
                cfg = self.cfg.snapshot()
                done = self.db.rollup(cfg["tz_offset_min"] * 60)
                if done:
                    self.last["rollup"] = done
                if time.time() - self.last_ret > 3600:
                    n = self.db.retention(cfg["retention"])
                    self.last_ret = time.time()
                    self.last["retention_deleted"] = n
                    if n:
                        log.info("retensi: %d baris lama dihapus", n)
                beat("maintenance", took_ms=int((time.time() - t0) * 1000), **{"info": self.last})
            except Exception as e:
                log.exception("maintenance error")
                beat("maintenance", ok=False, error=str(e))
            time.sleep(30)
