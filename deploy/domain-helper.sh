#!/usr/bin/env bash
# Dijalankan systemd (root) saat dashboard meminta pemasangan domain
# (Pengaturan > Domain & HTTPS menulis data/domain-request.json).
# Hasil & log ditulis ke data/domain-status.json untuk ditampilkan di web.
set -uo pipefail
APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REQ="$APP_DIR/data/domain-request.json"
STATUS="$APP_DIR/data/domain-status.json"
LOG="$APP_DIR/data/domain-setup.log"
RUN_USER="$(stat -c %U "$APP_DIR")"
CF_FILE=/etc/letsencrypt/cloudflare-noc.ini

[ -f "$REQ" ] || exit 0
field() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get(sys.argv[2]) or "")' "$REQ" "$1" 2>/dev/null; }
DOMAIN="$(field domain)"; EMAIL="$(field email)"; CF_TOKEN="$(field cfToken)"
rm -f "$REQ"

status() { # state message [url]
  python3 - "$STATUS" "$1" "$2" "${3:-}" "$DOMAIN" "$LOG" <<'PY'
import json, sys, time, os
path, state, msg, url, domain, log = sys.argv[1:7]
tail = ''
if os.path.exists(log):
    tail = ''.join(open(log, errors='replace').readlines()[-40:])
json.dump({'state': state, 'message': msg, 'url': url, 'domain': domain, 'at': int(time.time()), 'log': tail}, open(path, 'w'))
PY
  chown "$RUN_USER":"$RUN_USER" "$STATUS" 2>/dev/null || true
}

: > "$LOG"; chown "$RUN_USER":"$RUN_USER" "$LOG"
if ! [[ "$DOMAIN" =~ ^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$ ]]; then
  status error "Nama domain tidak valid"; exit 1
fi
if [ -n "$EMAIL" ] && ! [[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[a-zA-Z]{2,}$ ]]; then
  status error "Alamat email tidak valid"; exit 1
fi
ARGS=("$DOMAIN" "$EMAIL" --no-banner)
if [ -n "$CF_TOKEN" ]; then
  [[ "$CF_TOKEN" =~ ^[A-Za-z0-9_-]{20,}$ ]] || { status error "Format token API Cloudflare tidak valid"; exit 1; }
  install -d -m 700 /etc/letsencrypt
  umask 077; printf 'dns_cloudflare_api_token = %s\n' "$CF_TOKEN" > "$CF_FILE"; chmod 600 "$CF_FILE"
  ARGS+=(--cf-credentials "$CF_FILE")
fi

status running "Memasang domain $DOMAIN…"
# tulis status berkala selama berjalan agar log terlihat di web
( while sleep 3; do [ -f "$STATUS.done" ] && break; status running "Memasang domain $DOMAIN…"; done ) &
TICK=$!
bash "$APP_DIR/deploy/add-domain.sh" "${ARGS[@]}" >>"$LOG" 2>&1
RC=$?
touch "$STATUS.done"; kill $TICK 2>/dev/null; wait $TICK 2>/dev/null; rm -f "$STATUS.done"
URL="$(grep -o 'NOC_RESULT=.*' "$LOG" | tail -1 | cut -d= -f2-)"
case $RC in
  0) status ok "Domain terpasang dengan HTTPS" "$URL" ;;
  3) status partial "Domain terpasang, tetapi sertifikat HTTPS gagal dibuat" "$URL" ;;
  *) status error "Pemasangan domain gagal (lihat log)" ;;
esac
