#!/usr/bin/env bash
# Perbarui NOC Monitoring dari GitHub lalu restart layanan.
#   sudo bash deploy/update.sh
set -euo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE=noc-monitoring
RUN_USER="$(stat -c %U "$APP_DIR")"
[ "$(id -u)" -eq 0 ] || { echo "Jalankan dengan sudo."; exit 1; }
cd "$APP_DIR"
echo "==> Backup database ke data/backup-sebelum-update.db"
[ -f data/monitor.db ] && sudo -u "$RUN_USER" cp data/monitor.db data/backup-sebelum-update.db || true
echo "==> Mengambil versi terbaru"
sudo -u "$RUN_USER" git -c safe.directory="$APP_DIR" pull --ff-only
sudo -u "$RUN_USER" -H npm ci --omit=dev --no-audit --no-fund --loglevel=error
systemctl restart "$SERVICE"
sleep 2
systemctl is-active --quiet "$SERVICE" && echo "==> Selesai, layanan berjalan." || { journalctl -u "$SERVICE" -n 30 --no-pager; exit 1; }
