#!/usr/bin/env bash
# Pasang Caddy (web server + HTTPS otomatis) dari repositori resmi Caddy.
# Dipanggil install.sh; Caddy baru dinyalakan saat domain diisi (seperti Gerbangku Lite).
set -euo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=deploy/apt-lib.sh
source "$APP_DIR/deploy/apt-lib.sh"
export DEBIAN_FRONTEND=noninteractive

if ! command -v caddy >/dev/null; then
  apt-get install -y -qq debian-keyring debian-archive-keyring apt-transport-https gnupg curl >/dev/null 2>&1 || true
  curl -fsSL 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --batch --yes --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -fsSL 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' >/etc/apt/sources.list.d/caddy-stable.list
  apt_update || { echo "apt-get update gagal"; exit 1; }
  apt-get install -y -qq caddy >/dev/null
  echo "Caddy $(caddy version | awk '{print $1}') terpasang"
fi

# Situs tiap aplikasi ditulis di /etc/caddy/sites/*.caddy; Caddyfile utama hanya meng-import-nya.
# Sama dengan Gerbangku Lite, sehingga keduanya bisa memakai satu Caddy di VPS yang sama.
CADDY_IMPORT='import /etc/caddy/sites/*.caddy'
CF=/etc/caddy/Caddyfile
mkdir -p /etc/caddy/sites
if ! grep -qsxF "$CADDY_IMPORT" "$CF"; then
  [ -f "$CF" ] && [ ! -e "$CF.asli" ] && cp "$CF" "$CF.asli"
  if grep -qs "Ditulis Gerbangku Lite" "$CF" && grep -qE '^[a-z0-9.-]+ \{' "$CF"; then
    # Gerbangku Lite versi lama menulis situsnya langsung di Caddyfile -> pindahkan
    cp "$CF" /etc/caddy/sites/gerbangku-lite.caddy
  fi
  if [ ! -s "$CF" ] || grep -qs "Gerbangku Lite" "$CF" || grep -qsE '^:80[[:space:]]*\{' "$CF"; then
    printf '%s\n%s\n' "# Situs tiap aplikasi ada di /etc/caddy/sites (Gerbangku Lite, NOC Monitoring, ...)" "$CADDY_IMPORT" >"$CF"
  else
    printf '\n%s\n' "$CADDY_IMPORT" >>"$CF"   # Caddyfile buatan sendiri: cukup tambah import
  fi
fi
# Situs lama tanpa kompresi: tambahkan "encode zstd gzip" (halaman jauh lebih ringan)
for f in /etc/caddy/sites/noc-monitoring.caddy /etc/caddy/sites/gerbangku-lite.caddy; do
  if [ -f "$f" ] && ! grep -q 'encode ' "$f"; then
    sed -i 's|^\([[:space:]]*\)reverse_proxy |\1encode zstd gzip\n\1reverse_proxy |' "$f"
    systemctl is-active --quiet caddy && systemctl reload caddy >/dev/null 2>&1 || true
  fi
done
# Tanpa situs sama sekali Caddy dimatikan agar port 80 tidak terbuka percuma
ls /etc/caddy/sites/*.caddy >/dev/null 2>&1 || systemctl disable --now caddy >/dev/null 2>&1 || true
