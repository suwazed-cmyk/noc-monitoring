#!/usr/bin/env bash
# Pasang domain + HTTPS (Let's Encrypt) di depan NOC Monitoring lewat nginx.
#
#   sudo bash deploy/add-domain.sh noc.domainanda.com anda@email.com
#   sudo bash deploy/add-domain.sh noc.domainanda.com anda@email.com --cf-credentials /etc/letsencrypt/cloudflare-noc.ini
#
# Bisa juga dari web: Pengaturan > Domain & HTTPS (lewat deploy/domain-helper.sh).
#
# Syarat: record DNS A domain tersebut mengarah ke IP VPS ini dan port 80 & 443 terbuka.
# Dengan --cf-credentials (token API Cloudflare), sertifikat dibuat lewat DNS sehingga
# tidak butuh port 80 dan tetap jalan walau proxy Cloudflare (awan oranye) aktif.
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE=noc-monitoring
DOMAIN="${1:-}"
EMAIL="${2:-}"
PORT=""
BANNER=1
CF_CRED=
shift $(( $# >= 2 ? 2 : $# )) || true
while [ $# -gt 0 ]; do
  case "$1" in
    --port) PORT="${2:-}"; shift 2 ;;
    --no-banner) BANNER=0; shift ;;
    --cf-credentials) CF_CRED="${2:-}"; shift 2 ;;
    *) shift ;;
  esac
done

say() { printf '\n\033[1;34m==>\033[0m %s\n' "$*"; }
die() { printf '\n\033[1;31mGAGAL:\033[0m %s\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "Jalankan dengan sudo."
[[ "$DOMAIN" =~ ^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$ ]] || die "Nama domain tidak valid: '$DOMAIN'. Contoh: sudo bash deploy/add-domain.sh noc.domainanda.com anda@email.com"
[ -z "$PORT" ] && PORT="$(grep -E '^PORT=' "$APP_DIR/.env" 2>/dev/null | cut -d= -f2)"
PORT="${PORT:-3000}"

say "Memeriksa DNS $DOMAIN"
MYIP="$(curl -fsS4 --max-time 5 https://api.ipify.org 2>/dev/null || true)"
DNSIP="$(getent ahostsv4 "$DOMAIN" 2>/dev/null | awk 'NR==1{print $1}')"
if [ -z "$DNSIP" ]; then
  die "$DOMAIN belum punya record DNS. Buat record A ke ${MYIP:-IP VPS ini} lalu ulangi (tunggu beberapa menit setelah dibuat)."
elif [ -n "$MYIP" ] && [ "$DNSIP" != "$MYIP" ] && [ -z "$CF_CRED" ]; then
  echo "PERINGATAN: $DOMAIN mengarah ke $DNSIP, sedangkan IP VPS ini $MYIP."
  echo "Bila memakai Cloudflare proxy (awan oranye), ini normal. Bila tidak, sertifikat HTTPS akan gagal."
fi

say "Memasang nginx & certbot"
# shellcheck source=deploy/apt-lib.sh
source "$APP_DIR/deploy/apt-lib.sh"
apt_update || die "apt-get update gagal. Cek koneksi internet VPS."
PKGS=(nginx certbot python3-certbot-nginx)
[ -n "$CF_CRED" ] && PKGS+=(python3-certbot-dns-cloudflare)
apt-get install -y -qq "${PKGS[@]}" >/dev/null

say "Konfigurasi nginx untuk $DOMAIN"
SITE=/etc/nginx/sites-available/noc-monitoring-$DOMAIN
cat > "$SITE" <<NGX
server {
    listen 80;
    listen [::]:80;
    server_name $DOMAIN;
    client_max_body_size 1m;

    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 300s;
    }
}
NGX
ln -sf "$SITE" /etc/nginx/sites-enabled/
nginx -t >/dev/null 2>&1 || { nginx -t; die "Konfigurasi nginx tidak valid."; }
systemctl reload nginx || systemctl restart nginx

say "Aplikasi hanya menerima koneksi dari nginx (HOST=127.0.0.1)"
if [ -f "$APP_DIR/.env" ]; then
  sed -i 's|^HOST=.*|HOST=127.0.0.1|; s|^TRUST_PROXY=.*|TRUST_PROXY=1|' "$APP_DIR/.env"
  systemctl restart "$SERVICE" 2>/dev/null || true
fi

if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then
  ufw allow 'Nginx Full' >/dev/null
  ufw delete allow "$PORT"/tcp >/dev/null 2>&1 || true
  echo "Firewall (ufw): 80/443 dibuka, port $PORT ditutup dari luar"
fi

say "Meminta sertifikat HTTPS (Let's Encrypt)"
if [ -n "$EMAIL" ]; then MAIL=(-m "$EMAIL"); else MAIL=(--register-unsafely-without-email); fi
if [ -n "$CF_CRED" ]; then
  [ -f "$CF_CRED" ] || die "File kredensial Cloudflare tidak ditemukan: $CF_CRED"
  CB=(certbot run -a dns-cloudflare --dns-cloudflare-credentials "$CF_CRED" --dns-cloudflare-propagation-seconds 30 -i nginx)
else
  CB=(certbot --nginx)
fi
if "${CB[@]}" -d "$DOMAIN" --redirect --non-interactive --agree-tos "${MAIL[@]}"; then
  URL="https://$DOMAIN"
else
  URL="http://$DOMAIN"
  echo "PERINGATAN: HTTPS belum berhasil. Dashboard tetap bisa dibuka lewat $URL."
  echo "Cek DNS & port 80, lalu ulangi: sudo certbot --nginx -d $DOMAIN --redirect"
fi

echo "NOC_RESULT=$URL"
if [ "$BANNER" -eq 1 ]; then
  cat <<DONE

============================================================
 Domain terpasang: $URL
 Isi juga "Alamat dashboard" di Pengaturan > Notifikasi
 agar tautan di pesan Telegram memakai domain ini.
 Sertifikat diperpanjang otomatis oleh certbot.
============================================================
DONE
fi
[ "${URL#https}" != "$URL" ] || exit 3
