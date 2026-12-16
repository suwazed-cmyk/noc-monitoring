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
id "$RUN_USER" >/dev/null 2>&1 || RUN_USER="nocmon"

[ -f "$REQ" ] && [ ! -L "$REQ" ] || exit 0
field() { python3 -c 'import json,sys; print(json.load(open(sys.argv[1])).get(sys.argv[2]) or "")' "$REQ" "$1" 2>/dev/null; }
DOMAIN="$(field domain)"
rm -f "$REQ"

status() { # state message [url]
  local tmp
  tmp="$(mktemp "$APP_DIR/data/.domain-status.XXXXXX")"
  python3 - "$tmp" "$1" "$2" "${3:-}" "$DOMAIN" "$LOG" <<'PY'
import json, sys, time, os
path, state, msg, url, domain, log = sys.argv[1:7]
tail = ''
if os.path.exists(log) and not os.path.islink(log):
    tail = ''.join(open(log, errors='replace').readlines()[-40:])
with open(path, 'w') as f:
    json.dump({'state': state, 'message': msg, 'url': url, 'domain': domain, 'at': int(time.time()), 'log': tail}, f)
PY
  chown "$RUN_USER":"$RUN_USER" "$tmp" 2>/dev/null || true
  chmod 644 "$tmp" 2>/dev/null || true
  [ -L "$STATUS" ] && rm -f "$STATUS"
  mv -f "$tmp" "$STATUS"
}

rm -f "$LOG"
install -o "$RUN_USER" -g "$RUN_USER" -m 644 /dev/null "$LOG"
if ! [[ "$DOMAIN" =~ ^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$ ]]; then
  status error "Nama domain tidak valid"; exit 1
fi
ARGS=("$DOMAIN" --no-banner)

status running "Memasang domain $DOMAIN…"
# tulis status berkala selama berjalan agar log terlihat di web
( while sleep 3; do [ -f "$STATUS.done" ] && break; status running "Memasang domain $DOMAIN…"; done ) &
TICK=$!
bash "$APP_DIR/deploy/add-domain.sh" "${ARGS[@]}" 2>&1 | sed -u 's/\x1b\[[0-9;]*m//g' >>"$LOG"
RC=${PIPESTATUS[0]}
touch "$STATUS.done"; kill $TICK 2>/dev/null; wait $TICK 2>/dev/null; rm -f "$STATUS.done"
URL="$(grep -o 'NOC_RESULT=.*' "$LOG" | tail -1 | cut -d= -f2-)"
case $RC in
  0) status ok "Domain terpasang dengan HTTPS" "$URL" ;;
  3) status partial "Domain terpasang, tetapi sertifikat HTTPS gagal dibuat" "$URL" ;;
  *) MSG="$(grep -h 'GAGAL:' "$LOG" | tail -1 | sed 's/^GAGAL: *//')"; status error "${MSG:-Pemasangan domain gagal (lihat log)}" ;;
esac
