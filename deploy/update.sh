#!/usr/bin/env bash
# Perbarui NOC Monitoring dari GitHub lalu restart layanan.
#   sudo bash deploy/update.sh            # manual
#   (dipakai juga oleh timer noc-monitoring-update bila --auto-update dipilih saat install)
set -euo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE=noc-monitoring
RUN_USER="$(stat -c %U "$APP_DIR")"
QUIET=0; [ "${1:-}" = "--quiet" ] && QUIET=1
[ "$(id -u)" -eq 0 ] || { echo "Jalankan dengan sudo."; exit 1; }
cd "$APP_DIR"
G() { sudo -u "$RUN_USER" git -c safe.directory="$APP_DIR" "$@"; }

G fetch --quiet origin
LOCAL="$(G rev-parse HEAD)"; REMOTE="$(G rev-parse '@{u}')"
if [ "$LOCAL" = "$REMOTE" ]; then
  [ $QUIET -eq 1 ] || echo "==> Sudah versi terbaru ($(G log -1 --format='%h %s'))."
  exit 0
fi

echo "==> Backup database ke data/backup-sebelum-update.db"
[ -f data/monitor.db ] && sudo -u "$RUN_USER" sqlite3 data/monitor.db ".backup data/backup-sebelum-update.db" 2>/dev/null \
  || { [ -f data/monitor.db ] && sudo -u "$RUN_USER" cp data/monitor.db data/backup-sebelum-update.db; } || true
echo "==> Memperbarui ke versi terbaru"
G pull --ff-only --quiet
sudo -u "$RUN_USER" -H npm ci --omit=dev --no-audit --no-fund --loglevel=error
systemctl restart "$SERVICE"
sleep 3
if systemctl is-active --quiet "$SERVICE"; then
  echo "==> Selesai: $(G log -1 --format='%h %s')"
else
  echo "==> Layanan gagal berjalan setelah update. Kembali ke versi sebelumnya."
  journalctl -u "$SERVICE" -n 20 --no-pager || true
  G reset --hard --quiet "$LOCAL"
  sudo -u "$RUN_USER" -H npm ci --omit=dev --no-audit --no-fund --loglevel=error
  systemctl restart "$SERVICE"
  exit 1
fi
