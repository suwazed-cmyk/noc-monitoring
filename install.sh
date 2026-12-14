#!/usr/bin/env bash
# NOC Monitoring - pemasang satu perintah untuk Ubuntu/Debian.
#
#   sudo git clone https://github.com/suwazed-cmyk/noc-monitoring /opt/noc-monitoring
#   cd /opt/noc-monitoring
#   sudo bash install.sh                                   # akses lewat http://IP_VPS:3000
#   sudo bash install.sh --domain noc.domainanda.com --email anda@email.com   # domain + HTTPS
#
# Opsi: --domain NAMA  --email EMAIL  --port 3000  --user nocmon
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE=noc-monitoring
RUN_USER=nocmon
PORT=3000
DOMAIN=""
EMAIL=""

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --email) EMAIL="${2:-}"; shift 2 ;;
    --port) PORT="${2:-}"; shift 2 ;;
    --user) RUN_USER="${2:-}"; shift 2 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "Opsi tidak dikenal: $1"; exit 1 ;;
  esac
done

say() { printf '\n\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\n\033[1;31mGAGAL:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Jalankan dengan sudo: sudo bash install.sh"
[[ "$PORT" =~ ^[0-9]+$ ]] || die "Port tidak valid: $PORT"
command -v apt-get >/dev/null || die "Skrip ini untuk Ubuntu/Debian (apt)."

say "Memasang paket dasar"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq curl ca-certificates build-essential python3 iputils-ping >/dev/null

NODE_MAJOR=0
command -v node >/dev/null && NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]')"
if [ "$NODE_MAJOR" -lt 18 ]; then
  say "Memasang Node.js 20 LTS"
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
echo "Node.js $(node -v)"

say "Menyiapkan user layanan '$RUN_USER'"
id "$RUN_USER" >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$RUN_USER"
mkdir -p "$APP_DIR/data"
chown -R "$RUN_USER":"$RUN_USER" "$APP_DIR"

say "Memasang dependensi aplikasi (npm)"
cd "$APP_DIR"
sudo -u "$RUN_USER" -H npm ci --omit=dev --no-audit --no-fund --loglevel=error

say "Menyiapkan file .env"
if [ ! -f .env ]; then
  cp .env.example .env
  TZ_SYS="$(timedatectl show -p Timezone --value 2>/dev/null || echo Asia/Makassar)"
  sed -i "s|^PORT=.*|PORT=$PORT|; s|^TZ=.*|TZ=${TZ_SYS:-Asia/Makassar}|" .env
  chown "$RUN_USER":"$RUN_USER" .env
  chmod 600 .env
  echo ".env dibuat (zona waktu ${TZ_SYS:-Asia/Makassar})"
else
  echo ".env sudah ada, tidak diubah"
fi
if [ -n "$DOMAIN" ]; then
  sed -i 's|^HOST=.*|HOST=127.0.0.1|; s|^TRUST_PROXY=.*|TRUST_PROXY=1|' .env
else
  sed -i 's|^HOST=.*|HOST=0.0.0.0|' .env
fi

say "Memasang layanan systemd '$SERVICE'"
cat > /etc/systemd/system/$SERVICE.service <<UNIT
[Unit]
Description=NOC Monitoring (MikroTik & OLT via SNMP)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$RUN_USER
WorkingDirectory=$APP_DIR
ExecStart=$(command -v node) src/server.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now "$SERVICE" >/dev/null
sleep 2
systemctl is-active --quiet "$SERVICE" || { journalctl -u "$SERVICE" -n 30 --no-pager; die "Layanan gagal berjalan (lihat log di atas)."; }

IP="$(curl -fsS4 --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"

if [ -n "$DOMAIN" ]; then
  bash "$APP_DIR/deploy/add-domain.sh" "$DOMAIN" "$EMAIL" --port "$PORT" --no-banner
  URL="https://$DOMAIN"
else
  if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
    ufw allow "$PORT"/tcp >/dev/null && echo "Firewall (ufw): port $PORT dibuka"
  fi
  URL="http://$IP:$PORT"
fi

cat <<DONE

============================================================
 NOC Monitoring terpasang dan berjalan.

 Buka:  $URL
 Langkah pertama: buat password dashboard di halaman "Setup awal".
 Lakukan SEKARANG, sebelum orang lain membuka alamat ini.

 Perintah berguna:
   sudo systemctl status $SERVICE        # status
   sudo journalctl -u $SERVICE -f        # log
   sudo bash deploy/add-domain.sh noc.domainanda.com email@anda   # pasang domain nanti
   sudo bash deploy/update.sh            # perbarui dari GitHub
============================================================
DONE
