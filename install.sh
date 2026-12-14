#!/usr/bin/env bash
# NOC Monitoring - pemasang satu perintah untuk Ubuntu/Debian.
#
#   sudo git clone https://github.com/suwazed-cmyk/noc-monitoring /opt/noc-monitoring
#   cd /opt/noc-monitoring
#   sudo bash install.sh                                   # akses lewat http://IP_VPS:3000
#   sudo bash install.sh --domain noc.domainanda.com   # domain + HTTPS
#   sudo bash install.sh --auto-update                    # + perbarui otomatis dari GitHub tiap malam
#
# Opsi: --domain NAMA  --port 3000  --user nocmon  --auto-update
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE=noc-monitoring
RUN_USER=nocmon
PORT=3000
PORT_SET=0
DOMAIN=""
AUTO_UPDATE=0

while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --email) shift 2 ;;  # tidak dipakai lagi (Caddy), tetap diterima
    --port) PORT="${2:-}"; PORT_SET=1; shift 2 ;;
    --user) RUN_USER="${2:-}"; shift 2 ;;
    --auto-update) AUTO_UPDATE=1; shift ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "Opsi tidak dikenal: $1"; exit 1 ;;
  esac
done

say() { printf '\n\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\n\033[1;31mGAGAL:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Jalankan dengan sudo: sudo bash install.sh"
[[ "$PORT" =~ ^[0-9]+$ ]] || die "Port tidak valid: $PORT"
command -v apt-get >/dev/null || die "Skrip ini untuk Ubuntu/Debian (apt)."

# shellcheck source=deploy/apt-lib.sh
source "$APP_DIR/deploy/apt-lib.sh"

say "Memasang paket dasar"
apt_update || die "apt-get update gagal. Cek koneksi internet VPS (lihat pesan di atas)."
apt-get install -y -qq curl ca-certificates build-essential python3 iputils-ping iproute2 git >/dev/null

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
NEW_ENV=0
if [ ! -f .env ]; then
  cp .env.example .env
  TZ_SYS="$(timedatectl show -p Timezone --value 2>/dev/null || echo Asia/Makassar)"
  sed -i "s|^TZ=.*|TZ=${TZ_SYS:-Asia/Makassar}|; s|^HOST=.*|HOST=0.0.0.0|" .env
  chown "$RUN_USER":"$RUN_USER" .env
  chmod 600 .env
  NEW_ENV=1
  echo ".env dibuat (zona waktu ${TZ_SYS:-Asia/Makassar})"
else
  echo ".env sudah ada, isinya dipertahankan"
fi
# domain: aplikasi hanya menerima koneksi dari Caddy. Tanpa --domain, HOST tidak diubah
# (domain yang dipasang lewat web tetap aman saat install.sh dijalankan ulang).
if [ -n "$DOMAIN" ]; then
  sed -i 's|^HOST=.*|HOST=127.0.0.1|; s|^TRUST_PROXY=.*|TRUST_PROXY=1|' .env
fi

say "Memeriksa port aplikasi"
OLD_PORT="$(grep -E '^PORT=' .env | cut -d= -f2)"
[ "$PORT_SET" -eq 1 ] || [ "$NEW_ENV" -eq 1 ] || PORT="${OLD_PORT:-$PORT}"
# lepas port milik layanan ini sendiri dulu (saat install.sh dijalankan ulang)
systemctl stop "$SERVICE" 2>/dev/null || true
port_busy() {
  if command -v ss >/dev/null; then ss -ltnH "( sport = :$1 )" 2>/dev/null | grep -q .
  else (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; fi
}
port_owner() { ss -ltnpH "( sport = :$1 )" 2>/dev/null | grep -o 'users:(("[^"]*"' | head -1 | cut -d'"' -f2; }
WANT="$PORT"
while port_busy "$PORT"; do
  PORT=$((PORT + 1))
  [ "$PORT" -le $((WANT + 100)) ] || die "Tidak ada port kosong antara $WANT dan $((WANT + 100))."
done
if [ "$PORT" != "$WANT" ]; then
  echo "Port $WANT sudah dipakai program lain ($(port_owner "$WANT" || echo '?')), memakai port $PORT."
else
  echo "Port $PORT kosong."
fi
sed -i "s|^PORT=.*|PORT=$PORT|" .env
grep -q '^PORT=' .env || echo "PORT=$PORT" >> .env
# domain yang sudah terpasang: arahkan Caddy ke port baru
if [ -n "$OLD_PORT" ] && [ "$OLD_PORT" != "$PORT" ] && [ -f /etc/caddy/sites/noc-monitoring.caddy ]; then
  sed -i "s|reverse_proxy 127.0.0.1:$OLD_PORT|reverse_proxy 127.0.0.1:$PORT|" /etc/caddy/sites/noc-monitoring.caddy
  systemctl reload-or-restart caddy 2>/dev/null && echo "Caddy diarahkan ke port $PORT"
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
systemctl enable "$SERVICE" >/dev/null
systemctl restart "$SERVICE"
sleep 2
systemctl is-active --quiet "$SERVICE" || { journalctl -u "$SERVICE" -n 30 --no-pager; die "Layanan gagal berjalan (lihat log di atas)."; }

if [ "$AUTO_UPDATE" -eq 1 ]; then
  say "Mengaktifkan pembaruan otomatis dari GitHub (tiap malam ±03:30)"
  cat > /etc/systemd/system/$SERVICE-update.service <<UNIT
[Unit]
Description=Perbarui NOC Monitoring dari GitHub
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/bin/bash $APP_DIR/deploy/update.sh --quiet
UNIT
  cat > /etc/systemd/system/$SERVICE-update.timer <<UNIT
[Unit]
Description=Pembaruan harian NOC Monitoring

[Timer]
OnCalendar=*-*-* 03:30
RandomizedDelaySec=20min
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now "$SERVICE-update.timer" >/dev/null
  echo "Aktif. Matikan dengan: sudo systemctl disable --now $SERVICE-update.timer"
fi

say "Memasang Caddy (untuk domain + HTTPS, dinyalakan saat domain diisi)"
bash "$APP_DIR/deploy/caddy-install.sh" || echo "PERINGATAN: Caddy gagal dipasang. Domain bisa dicoba lagi nanti dari Pengaturan > Panel."

say "Memasang pembantu domain (pasang domain & HTTPS dari halaman Pengaturan)"
cat > /etc/systemd/system/$SERVICE-domain.service <<UNIT
[Unit]
Description=NOC Monitoring - pasang domain & HTTPS atas permintaan dashboard

[Service]
Type=oneshot
ExecStart=/bin/bash $APP_DIR/deploy/domain-helper.sh
UNIT
cat > /etc/systemd/system/$SERVICE-domain.path <<UNIT
[Unit]
Description=NOC Monitoring - pantau permintaan domain dari dashboard

[Path]
PathExists=$APP_DIR/data/domain-request.json
Unit=$SERVICE-domain.service

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now "$SERVICE-domain.path" >/dev/null

IP="$(curl -fsS4 --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"

WEB_URL="$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d.get("url","") if d.get("state")=="ok" else "")' "$APP_DIR/data/domain-status.json" 2>/dev/null || true)"
if [ -n "$DOMAIN" ]; then
  bash "$APP_DIR/deploy/add-domain.sh" "$DOMAIN" --port "$PORT" --no-banner
  URL="https://$DOMAIN"
elif [ -n "$WEB_URL" ] && grep -q '^HOST=127.0.0.1' .env; then
  URL="$WEB_URL"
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
   sudo bash deploy/add-domain.sh noc.domainanda.com   # pasang domain nanti
   sudo bash deploy/update.sh            # perbarui dari GitHub
============================================================
DONE
