#!/usr/bin/env bash
# Pasang domain + HTTPS untuk NOC Monitoring memakai Caddy (seperti Gerbangku Lite).
# Caddy mengurus sertifikat Let's Encrypt sendiri (otomatis diperpanjang).
#
#   sudo bash deploy/add-domain.sh noc.domainanda.com
#
# Bisa juga dari web: Pengaturan > Panel > Domain (lewat deploy/domain-helper.sh).
# Syarat: record A domain mengarah ke IP VPS ini (Cloudflare: DNS only / awan abu-abu),
# port 80 dan/atau 443 terbuka.
#
# Konfigurasi NOC ditulis ke /etc/caddy/sites/noc-monitoring.caddy; Caddyfile utama hanya
# "import /etc/caddy/sites/*.caddy". Gerbangku Lite memakai cara yang sama, jadi keduanya
# bisa satu VPS dan satu Caddy (masing-masing dengan domainnya sendiri).
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE=noc-monitoring
DOMAIN="${1:-}"
shift || true
PORT=""
BANNER=1
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="${2:-}"; shift 2 ;;
    --no-banner) BANNER=0; shift ;;
    *) shift ;;
  esac
done

if [ -t 1 ]; then B='\033[1;34m'; R='\033[1;31m'; N='\033[0m'; else B=''; R=''; N=''; fi
say() { printf "\n${B}==>${N} %s\n" "$*"; }
die() { printf "\n${R}GAGAL:${N} %s\n" "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Jalankan dengan sudo."
DOMAIN="$(echo "$DOMAIN" | tr 'A-Z' 'a-z')"
[[ "$DOMAIN" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]] || die "Nama domain tidak valid: '$DOMAIN'. Contoh: sudo bash deploy/add-domain.sh noc.domainanda.com"
[ -z "$PORT" ] && PORT="$(grep -E '^PORT=' "$APP_DIR/.env" 2>/dev/null | cut -d= -f2)"
PORT="${PORT:-3000}"

say "Memeriksa DNS $DOMAIN"
MYIP="$(curl -fsS4 --max-time 5 https://api.ipify.org 2>/dev/null || true)"
DNSIP="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk '{print $1}' | sort -u | tr '\n' ' ' | sed 's/ $//')"
[ -n "$DNSIP" ] || die "$DOMAIN belum punya record DNS. Buat record A ke ${MYIP:-IP VPS ini} (Cloudflare: DNS only), tunggu 1-2 menit, lalu ulangi."
if [ -n "$MYIP" ] && ! grep -qw "$MYIP" <<<"$DNSIP"; then
  die "$DOMAIN mengarah ke $DNSIP, bukan ke VPS ini ($MYIP). Ubah record A di DNS ke $MYIP (Cloudflare: DNS only / awan abu-abu), tunggu 1-2 menit, lalu ulangi."
fi
echo "$DOMAIN -> $DNSIP (cocok)"

say "Menyiapkan Caddy"
bash "$APP_DIR/deploy/caddy-install.sh"

say "Konfigurasi Caddy untuk $DOMAIN"
mkdir -p /etc/caddy/sites
cat >/etc/caddy/sites/noc-monitoring.caddy <<CADDY
# Ditulis NOC Monitoring
$DOMAIN {
	encode zstd gzip
	reverse_proxy 127.0.0.1:$PORT
}
CADDY
CF=/etc/caddy/Caddyfile
caddy validate --config "$CF" --adapter caddyfile >/dev/null 2>&1 || { caddy validate --config "$CF" --adapter caddyfile 2>&1 | tail -5; die "Konfigurasi Caddy tidak valid."; }

# nginx dari percobaan versi lama memakai port 80/443 yang sama: lepaskan
if ls /etc/nginx/sites-enabled/noc-monitoring-* >/dev/null 2>&1; then
  rm -f /etc/nginx/sites-enabled/noc-monitoring-* /etc/nginx/sites-available/noc-monitoring-*
  echo "Konfigurasi nginx lama NOC Monitoring dihapus"
fi
if systemctl is-active --quiet nginx 2>/dev/null; then
  if ! ls /etc/nginx/sites-enabled/* >/dev/null 2>&1 || [ "$(ls /etc/nginx/sites-enabled/)" = "default" ]; then
    systemctl disable --now nginx >/dev/null 2>&1 && echo "nginx (tidak dipakai) dimatikan agar port 80/443 bebas untuk Caddy"
  else
    die "nginx sedang memakai port 80/443 untuk situs lain. Hentikan nginx atau pindahkan situs itu ke Caddy."
  fi
fi

say "Menyalakan Caddy"
systemctl enable caddy >/dev/null 2>&1 || true
# reload: situs aplikasi lain di Caddy yang sama (mis. Gerbangku Lite) tidak ikut terputus
systemctl reload-or-restart caddy
sleep 1
systemctl is-active --quiet caddy || { journalctl -u caddy -n 15 --no-pager; die "Caddy gagal berjalan (lihat log di atas)."; }

say "Aplikasi hanya menerima koneksi dari Caddy (HOST=127.0.0.1)"
if [ -f "$APP_DIR/.env" ]; then
  sed -i 's|^HOST=.*|HOST=127.0.0.1|; s|^TRUST_PROXY=.*|TRUST_PROXY=1|' "$APP_DIR/.env"
  grep -q '^TRUST_PROXY=' "$APP_DIR/.env" || echo "TRUST_PROXY=1" >>"$APP_DIR/.env"
fi
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null
  ufw delete allow "$PORT"/tcp >/dev/null 2>&1 || true
  echo "Firewall (ufw): 80 & 443 dibuka, port $PORT ditutup dari luar"
fi

say "Menunggu sertifikat HTTPS (biasanya < 1 menit)"
URL="http://$DOMAIN"
for _ in $(seq 1 45); do
  if curl -fsS -o /dev/null --max-time 5 --resolve "$DOMAIN:443:127.0.0.1" "https://$DOMAIN/" 2>/dev/null; then URL="https://$DOMAIN"; break; fi
  sleep 2
done
# restart aplikasi terakhir: halaman yang membuka lewat IP:port tetap bisa melihat proses sampai sini
systemctl restart "$SERVICE" 2>/dev/null || true

echo "NOC_RESULT=$URL"
if [ "${URL#https}" = "$URL" ]; then
  echo "Sertifikat HTTPS belum terbit. Cek: port 80/443 terbuka di firewall VPS & panel penyedia,"
  echo "dan record DNS tidak memakai proxy Cloudflare. Log: sudo journalctl -u caddy -n 50"
  exit 3
fi
if [ "$BANNER" -eq 1 ]; then
  cat <<DONE

============================================================
 Domain terpasang: $URL
 Sertifikat diperpanjang otomatis oleh Caddy.
============================================================
DONE
fi
