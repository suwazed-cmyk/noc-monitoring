"""Perakitan aplikasi: config → DB → alert → poller → pinger → maintenance → web."""
import signal
import sys
import threading

from . import auth, panel
from .alerts import AlertEngine, Notifier
from .config import DB_PATH, SESS_PATH, Config
from .db import DB
from .maintenance import Maintenance
from .pinger import PingWorker
from .poller import PollManager
from .util import VERSION, log, setup_logging
from . import web


class App:
    pass


def main():
    setup_logging()
    if sys.version_info < (3, 8):
        print("Butuh Python 3.8 atau lebih baru", file=sys.stderr)
        sys.exit(1)
    log.info("NOC Monitor %s (Python %s) mulai", VERSION, sys.version.split()[0])
    app = App()
    app.cfg = Config()
    if app.cfg.initial_password:
        log.warning("=" * 60)
        log.warning("LOGIN AWAL  user: admin  sandi: %s", app.cfg.initial_password)
        log.warning("(juga tersimpan di INITIAL_PASSWORD.txt — segera ganti sandi)")
        log.warning("=" * 60)
    app.db = DB(DB_PATH)
    cfg = app.cfg.snapshot()
    if cfg["routers"]:
        try:
            app.db.migrate_v1_samples(cfg["routers"][0]["id"])
        except Exception:
            log.exception("migrasi riwayat v1 gagal (diabaikan)")
    app.sessions = auth.Sessions(SESS_PATH)
    app.limiter = auth.LoginLimiter()
    app.notifier = Notifier(app.cfg)
    app.notifier.start()
    app.alerts = AlertEngine(app.cfg, app.db, app.notifier)
    app.mgr = PollManager(app.cfg, app.db, app.alerts)
    app.mgr.sync()
    app.pinger = PingWorker(app.cfg, app.db, app.alerts)
    app.pinger.start()
    app.maint = Maintenance(app.cfg, app.db)
    app.maint.start()
    app.panel_sync = panel.Sync(app)
    app.panel_sync.start()
    if panel.link():
        log.info("mode aplikasi panel Gerbangku: login & router dari panel")

    def _stop(signum, frame):
        log.info("sinyal %s diterima — berhenti", signum)
        sys.exit(0)

    signal.signal(signal.SIGTERM, _stop)
    log.info("%d router terdaftar", len(cfg["routers"]))
    try:
        web.serve(app)
    except KeyboardInterrupt:
        pass
    except OSError as e:
        log.error("gagal membuka port web: %s", e)
        sys.exit(2)


if __name__ == "__main__":
    main()
