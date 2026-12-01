#!/usr/bin/env bash
# Instalasi / upgrade NOC Monitor MikroTik di Ubuntu/Debian (systemd).
# Aman untuk upgrade dari versi 1: config.json & history.db dipertahankan dan dimigrasi otomatis.
set -euo pipefail

APP_DIR="/opt/mikrotik-monitor"
SERVICE="mikrotik-monitor"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ $EUID -ne 0 ]]; then
  echo "Jalankan sebagai root: sudo bash install.sh" >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 belum terpasang → apt-get install -y python3" >&2
  apt-get update -y && apt-get install -y python3
fi
python3 - <<'EOF'
import sys
if sys.version_info < (3, 8):
    sys.exit("Butuh Python 3.8+, terpasang %s" % sys.version.split()[0])
EOF
echo "• Python $(python3 -c 'import sys;print(sys.version.split()[0])') OK"

mkdir -p "$APP_DIR"
if systemctl is-active --quiet "$SERVICE"; then
  echo "• Menghentikan service lama…"
  systemctl stop "$SERVICE"
fi
if [[ -f "$APP_DIR/config.json" ]]; then
  cp -a "$APP_DIR/config.json" "$APP_DIR/config.json.bak-$(date +%Y%m%d-%H%M%S)"
  echo "• Cadangan config.json dibuat"
fi

echo "• Menyalin aplikasi ke $APP_DIR"
rm -rf "$APP_DIR/nocmon" "$APP_DIR/static"
cp -a "$SRC_DIR/monitor.py" "$APP_DIR/"
cp -a "$SRC_DIR/nocmon" "$SRC_DIR/static" "$APP_DIR/"
[[ -d "$SRC_DIR/extras" ]] && cp -a "$SRC_DIR/extras" "$APP_DIR/"
cp -a "$SRC_DIR/README.md" "$SRC_DIR/CHANGELOG.md" "$APP_DIR/" 2>/dev/null || true
find "$APP_DIR" -name "__pycache__" -type d -prune -exec rm -rf {} +
chmod 755 "$APP_DIR/monitor.py"
chmod 700 "$APP_DIR"

cp -a "$SRC_DIR/mikrotik-monitor.service" "/etc/systemd/system/$SERVICE.service"
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null
systemctl restart "$SERVICE"
sleep 3

if systemctl is-active --quiet "$SERVICE"; then
  PORT=$(python3 -c "import json;print(json.load(open('$APP_DIR/config.json')).get('web_port',2125))" 2>/dev/null || echo 2125)
  IP=$(hostname -I 2>/dev/null | awk '{print $1}')
  echo
  echo "✓ NOC Monitor berjalan → http://${IP:-IP-VPS}:${PORT}"
  if [[ -f "$APP_DIR/INITIAL_PASSWORD.txt" ]]; then
    echo
    cat "$APP_DIR/INITIAL_PASSWORD.txt"
  fi
  if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
    echo "• UFW aktif — buka port panel bila perlu: ufw allow ${PORT}/tcp"
  fi
  echo "• Log: journalctl -u $SERVICE -f"
else
  echo "✗ Service gagal start. Cek: journalctl -u $SERVICE -n 50 --no-pager" >&2
  exit 1
fi
