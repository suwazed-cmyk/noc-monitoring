#!/usr/bin/env bash
# Buka / tutup akses dashboard lewat http://IP_VPS:PORT (cadangan bila domain bermasalah).
#
#   sudo bash deploy/akses-ip.sh buka
#   sudo bash deploy/akses-ip.sh tutup
#
# Akses lewat domain tidak terpengaruh. Lewat IP koneksinya tidak terenkripsi (http).
set -euo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE=noc-monitoring
ENV_FILE="$APP_DIR/.env"
SITE=/etc/caddy/sites/noc-monitoring.caddy
die() { echo "GAGAL: $*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Jalankan dengan sudo."
[ -f "$ENV_FILE" ] || die "$ENV_FILE tidak ada. Jalankan dulu: sudo bash install.sh"
case "${1:-}" in
  buka) HOST_BARU=0.0.0.0 ;;
  tutup)
    HOST_BARU=127.0.0.1
    [ -s "$SITE" ] || die "Domain belum dipasang. Bila akses IP ditutup, dashboard tidak bisa dibuka sama sekali." ;;
  *) die "Pakai: sudo bash deploy/akses-ip.sh buka   atau   sudo bash deploy/akses-ip.sh tutup" ;;
esac
PORT="$(grep -E '^PORT=' "$ENV_FILE" | cut -d= -f2 || true)"; PORT="${PORT:-2552}"

if grep -q '^HOST=' "$ENV_FILE"; then sed -i "s|^HOST=.*|HOST=$HOST_BARU|" "$ENV_FILE"; else echo "HOST=$HOST_BARU" >>"$ENV_FILE"; fi
if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  if [ "$HOST_BARU" = 0.0.0.0 ]; then ufw allow "$PORT"/tcp >/dev/null; else ufw delete allow "$PORT"/tcp >/dev/null 2>&1 || true; fi
fi
systemctl restart "$SERVICE"
sleep 2
systemctl is-active --quiet "$SERVICE" || die "Layanan gagal berjalan. Cek: sudo journalctl -u $SERVICE -n 30"

if [ "$HOST_BARU" = 0.0.0.0 ]; then
  IP="$(curl -fsS4 --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
  echo "Akses lewat IP dibuka: http://${IP:-IP_VPS}:$PORT"
  echo "Pakai hanya saat domain bermasalah, karena koneksinya tidak terenkripsi."
else
  echo "Akses lewat IP ditutup. Dashboard hanya bisa dibuka lewat domain."
fi
