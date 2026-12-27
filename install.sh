#!/usr/bin/env bash
# NOC Monitoring - pemasang satu perintah untuk Ubuntu/Debian (termasuk VPS baru).
#
#   sudo git clone https://github.com/suwazed-cmyk/noc-monitoring /opt/noc-monitoring
#   cd /opt/noc-monitoring
#   sudo bash install.sh                                   # akses lewat http://IP_VPS:2552
#   sudo bash install.sh --domain noc.domainanda.com       # domain + HTTPS
#   sudo bash install.sh --auto-update                     # + perbarui otomatis dari GitHub tiap malam
#
# Opsi: --domain NAMA  --port 2552  --user nocmon  --auto-update
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a
export NEEDRESTART_SUSPEND=1

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SERVICE=noc-monitoring
RUN_USER=nocmon
PORT=2552
PORT_SET=0
DOMAIN=""
AUTO_UPDATE=0
LOG_FILE="/tmp/noc-install.log"
PORT_FILE="/tmp/noc-selected-port.$$"
trap 'rm -f "$PORT_FILE" "/tmp/noc-step-note.$$"' EXIT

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

# ---------- tampilan warna & progress bar ----------
IS_TTY=0
[ -t 1 ] && IS_TTY=1
if [ "$IS_TTY" -eq 1 ]; then
  C_BLUE='\033[1;34m'; C_GREEN='\033[1;32m'; C_YELLOW='\033[1;33m'
  C_RED='\033[1;31m'; C_DIM='\033[2m'; C_BOLD='\033[1m'; C_RST='\033[0m'
else
  C_BLUE=''; C_GREEN=''; C_YELLOW=''; C_RED=''; C_DIM=''; C_BOLD=''; C_RST=''
fi

TOTAL_STEPS=10
[ "$AUTO_UPDATE" -eq 1 ] && TOTAL_STEPS=$((TOTAL_STEPS + 1))
[ -n "$DOMAIN" ] && TOTAL_STEPS=$((TOTAL_STEPS + 1))
CUR_STEP=0
INSTALL_START=$(date +%s)
STEP_NOTES=()

: > "$LOG_FILE"
chmod 600 "$LOG_FILE" 2>/dev/null || true

die() {
  printf '\n%b✖ GAGAL:%b %s\n' "$C_RED" "$C_RST" "$*" >&2
  if [ -s "$LOG_FILE" ]; then
    printf '\n%b--- 25 baris terakhir log (%s) ---%b\n' "$C_DIM" "$LOG_FILE" "$C_RST" >&2
    tail -n 25 "$LOG_FILE" >&2 || true
  fi
  exit 1
}

note() { STEP_NOTES+=("$*"); }

draw_bar() {
  local pct="$1" spin="$2" label="$3" elapsed="$4"
  local width=26 i cols max
  cols="$(stty size </dev/tty 2>/dev/null | cut -d' ' -f2)" || true
  [[ "$cols" =~ ^[0-9]+$ ]] && [ "$cols" -ge 40 ] || cols=80
  [ "$cols" -ge 75 ] || width=10
  max=$((cols - width - 28))
  [ "${#label}" -le "$max" ] || label="${label:0:$((max - 1))}…"   # jangan sampai turun baris: sisanya tidak bisa dihapus
  local filled=$((pct * width / 100))
  local empty=$((width - filled))
  local bar_f="" bar_e=""
  for ((i = 0; i < filled; i++)); do bar_f+="█"; done
  for ((i = 0; i < empty; i++)); do bar_e+="░"; done
  printf '\r\033[K%b[%s%s]%b %3d%% (%d/%d) %b%s%b %s %b[%02d:%02d]%b' \
    "$C_BLUE" "$bar_f" "$bar_e" "$C_RST" \
    "$pct" "$CUR_STEP" "$TOTAL_STEPS" \
    "$C_BLUE" "$spin" "$C_RST" \
    "$label" "$C_DIM" $((elapsed / 60)) $((elapsed % 60)) "$C_RST"
}

# Jalankan satu langkah sambil menampilkan progress bar + spinner, log masuk ke $LOG_FILE
run_step() {
  local label="$1"; shift
  CUR_STEP=$((CUR_STEP + 1))
  local pct_start=$(( (CUR_STEP - 1) * 100 / TOTAL_STEPS ))
  local pct_end=$(( CUR_STEP * 100 / TOTAL_STEPS ))
  local t0; t0=$(date +%s)
  printf '\n===== [%d/%d] %s =====\n' "$CUR_STEP" "$TOTAL_STEPS" "$label" >> "$LOG_FILE"

  local tmp_note="/tmp/noc-step-note.$$"
  : > "$tmp_note"

  if [ "$IS_TTY" -eq 1 ]; then
    (
      set -euo pipefail
      STEP_NOTE_FILE="$tmp_note" "$@"
    ) >> "$LOG_FILE" 2>&1 &
    local pid=$!
    local frames=('⠋' '⠙' '⠹' '⠸' '⠼' '⠴' '⠦' '⠧' '⠇' '⠏')
    local fi=0
    while kill -0 "$pid" 2>/dev/null; do
      local now; now=$(date +%s)
      local el=$((now - t0))
      # geser persentase pelan di dalam rentang langkah ini agar terasa hidup
      local span=$((pct_end - pct_start))
      local sub=$((span > 1 ? (el / 3) : 0))
      [ "$sub" -ge "$span" ] && sub=$((span - 1))
      local pct=$((pct_start + sub))
      draw_bar "$pct" "${frames[$fi]}" "$label" "$el"
      fi=$(( (fi + 1) % ${#frames[@]} ))
      sleep 0.12
    done
    local rc=0
    wait "$pid" || rc=$?
    local dt=$(( $(date +%s) - t0 ))
    if [ "$rc" -ne 0 ]; then
      printf '\r\033[K%b✖%b  [%2d/%d] %s %b(%d detik)%b\n' "$C_RED" "$C_RST" "$CUR_STEP" "$TOTAL_STEPS" "$label" "$C_DIM" "$dt" "$C_RST"
      rm -f "$tmp_note"
      die "Langkah '$label' berhenti dengan kode keluar $rc."
    fi
    local extra=""
    [ -s "$tmp_note" ] && extra=" — $(paste -sd'|' "$tmp_note" | sed 's/|/; /g')"
    printf '\r\033[K%b✔%b  [%2d/%d] %s%b%s (%d detik)%b\n' "$C_GREEN" "$C_RST" "$CUR_STEP" "$TOTAL_STEPS" "$label" "$C_DIM" "$extra" "$dt" "$C_RST"
    if [ "$CUR_STEP" -eq "$TOTAL_STEPS" ]; then
      draw_bar 100 "✔" "Instalasi selesai" $(( $(date +%s) - INSTALL_START ))
      printf '\n'
    fi
  else
    printf '[%2d/%d] (%3d%%) %s...\n' "$CUR_STEP" "$TOTAL_STEPS" "$pct_start" "$label"
    if ! STEP_NOTE_FILE="$tmp_note" "$@" >> "$LOG_FILE" 2>&1; then
      rm -f "$tmp_note"
      die "Langkah '$label' gagal."
    fi
    local dt=$(( $(date +%s) - t0 ))
    local extra=""
    [ -s "$tmp_note" ] && extra=" — $(paste -sd'|' "$tmp_note" | sed 's/|/; /g')"
    printf '  ✔ Selesai%s (%d detik)\n' "$extra" "$dt"
  fi
  rm -f "$tmp_note"
}

step_info() {
  [ -n "${STEP_NOTE_FILE:-}" ] && echo "$*" >> "$STEP_NOTE_FILE" || true
}

# Jalankan perintah sebagai $RUN_USER tanpa bergantung pada sudo (aman di Debian minimal)
run_as_user() {
  if command -v runuser >/dev/null 2>&1; then
    runuser -u "$RUN_USER" -- "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo -u "$RUN_USER" -H "$@"
  else
    local cmd=""
    printf -v cmd '%q ' "$@"
    su -s /bin/bash "$RUN_USER" -c "$cmd"
  fi
}

# ---------- validasi awal ----------
[ "$(id -u)" -eq 0 ] || die "Jalankan sebagai root / sudo: sudo bash install.sh"
[[ "$PORT" =~ ^[0-9]+$ ]] && [ "$PORT" -ge 1 ] && [ "$PORT" -le 65535 ] || die "Port tidak valid: $PORT"
command -v apt-get >/dev/null || die "Skrip ini untuk Ubuntu/Debian (apt)."
[ -f "$APP_DIR/package.json" ] || die "package.json tidak ditemukan di $APP_DIR."
[ -f "$APP_DIR/deploy/apt-lib.sh" ] || die "deploy/apt-lib.sh tidak ditemukan."

# shellcheck source=deploy/apt-lib.sh
source "$APP_DIR/deploy/apt-lib.sh"

OS_NAME="Linux"
[ -f /etc/os-release ] && OS_NAME="$(. /etc/os-release && echo "${PRETTY_NAME:-$ID}")"

printf '\n%b╔══════════════════════════════════════════════════════════╗%b\n' "$C_BLUE" "$C_RST"
printf '%b║%b  %bNOC Monitoring%b — Pemasang Otomatis Ubuntu / Debian      %b║%b\n' "$C_BLUE" "$C_RST" "$C_BOLD" "$C_RST" "$C_BLUE" "$C_RST"
printf '%b╚══════════════════════════════════════════════════════════╝%b\n' "$C_BLUE" "$C_RST"
printf '%bSistem:%b %s  %b•  Folder:%b %s\n\n' "$C_DIM" "$C_RST" "$OS_NAME" "$C_DIM" "$C_RST" "$APP_DIR"

# ---------- fungsi tiap langkah ----------
step_preflight() {
  # Pastikan tidak ada dpkg setengah terpasang (sering terjadi di VPS baru)
  dpkg --configure -a >/dev/null 2>&1 || true

  # VPS RAM kecil (< 1.5 GB) tanpa swap: buat swap 1 GB agar compile better-sqlite3 tidak kena OOM
  local mem_kb swap_kb
  mem_kb="$(awk '/^MemTotal:/ {print $2}' /proc/meminfo 2>/dev/null || echo 0)"
  swap_kb="$(awk '/^SwapTotal:/ {print $2}' /proc/meminfo 2>/dev/null || echo 0)"
  if [ "$mem_kb" -gt 0 ] && [ "$mem_kb" -lt 1572864 ] && [ "$swap_kb" -lt 262144 ]; then
    if [ ! -f /swapfile ]; then
      if (fallocate -l 1G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=1024 status=none) \
         && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile 2>/dev/null; then
        grep -q '^/swapfile ' /etc/fstab 2>/dev/null || echo '/swapfile none swap sw 0 0' >> /etc/fstab
        step_info "swap 1 GB dibuat (RAM VPS $((mem_kb / 1024)) MB)"
      else
        rm -f /swapfile 2>/dev/null || true
        step_info "RAM $((mem_kb / 1024)) MB (swap tidak didukung kontainer)"
      fi
    fi
  else
    step_info "RAM $((mem_kb / 1024)) MB"
  fi
}

step_apt_update() {
  apt_update
}

step_base_pkgs() {
  apt_install curl ca-certificates gnupg sudo python3 iputils-ping iproute2 git sqlite3
}

step_nodejs() {
  local major=0
  command -v node >/dev/null 2>&1 && major="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
  if [ "$major" -lt 20 ]; then
    curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
    apt_install nodejs
  fi
  step_info "$(node -v)"
}

step_user_dir() {
  id "$RUN_USER" >/dev/null 2>&1 || useradd --system --home-dir "$APP_DIR" --shell /usr/sbin/nologin "$RUN_USER"
  mkdir -p "$APP_DIR/data"
  git config --system --add safe.directory "$APP_DIR" 2>/dev/null || true
  chown -R "$RUN_USER":"$RUN_USER" "$APP_DIR"
  step_info "user $RUN_USER"
}

step_npm_install() {
  cd "$APP_DIR"
  npm_install_app run_as_user env HOME="$APP_DIR"
}

step_env_and_port() {
  cd "$APP_DIR"
  local new_env=0
  if [ ! -f .env ]; then
    cp .env.example .env
    local tz_sys
    tz_sys="$(timedatectl show -p Timezone --value 2>/dev/null || cat /etc/timezone 2>/dev/null || echo Asia/Makassar)"
    tz_sys="${tz_sys:-Asia/Makassar}"
    local enc_key
    enc_key="$(node -e 'console.log(require("crypto").randomBytes(32).toString("hex"))')"
    sed -i "s|^TZ=.*|TZ=${tz_sys}|; s|^HOST=.*|HOST=0.0.0.0|" .env
    if grep -q '^DATA_ENCRYPTION_KEY=' .env; then
      sed -i "s|^DATA_ENCRYPTION_KEY=.*|DATA_ENCRYPTION_KEY=${enc_key}|" .env
    else
      echo "DATA_ENCRYPTION_KEY=${enc_key}" >> .env
    fi
    chown "$RUN_USER":"$RUN_USER" .env
    chmod 600 .env
    new_env=1
  fi

  if [ -n "$DOMAIN" ]; then
    sed -i 's|^TRUST_PROXY=.*|TRUST_PROXY=1|' .env
    grep -q '^TRUST_PROXY=' .env || echo "TRUST_PROXY=1" >> .env
  fi

  local old_port
  old_port="$(grep -E '^PORT=' .env | cut -d= -f2 || true)"
  [ "$PORT_SET" -eq 1 ] || [ "$new_env" -eq 1 ] || PORT="${old_port:-$PORT}"

  # Lepas port milik layanan ini sendiri saat install ulang
  systemctl stop "$SERVICE" 2>/dev/null || true

  port_busy() {
    if command -v ss >/dev/null 2>&1; then ss -ltnH "( sport = :$1 )" 2>/dev/null | grep -q .
    else (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; fi
  }
  local want="$PORT"
  while port_busy "$PORT"; do
    PORT=$((PORT + 1))
    [ "$PORT" -le $((want + 100)) ] || return 1
  done
  sed -i "s|^PORT=.*|PORT=$PORT|" .env
  grep -q '^PORT=' .env || echo "PORT=$PORT" >> .env
  chown "$RUN_USER":"$RUN_USER" .env
  chmod 600 .env

  if [ -n "$old_port" ] && [ "$old_port" != "$PORT" ] && [ -f /etc/caddy/sites/noc-monitoring.caddy ]; then
    sed -i "s|reverse_proxy 127.0.0.1:$old_port|reverse_proxy 127.0.0.1:$PORT|" /etc/caddy/sites/noc-monitoring.caddy
    systemctl reload-or-restart caddy 2>/dev/null || true
  fi
  echo "$PORT" > "$PORT_FILE"
  if [ "$PORT" != "$want" ]; then
    step_info "port $want terpakai -> memakai port $PORT"
  else
    step_info "port $PORT"
  fi
}

step_systemd_service() {
  local node_bin
  node_bin="$(command -v node)"
  cat > "/etc/systemd/system/$SERVICE.service" <<UNIT
[Unit]
Description=NOC Monitoring (MikroTik & OLT via SNMP)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=$RUN_USER
WorkingDirectory=$APP_DIR
ExecStart=$node_bin src/server.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable "$SERVICE"
  systemctl restart "$SERVICE"

  local chosen_port
  chosen_port="$(cat "$PORT_FILE" 2>/dev/null || echo "$PORT")"
  local ok=0
  for _ in $(seq 1 20); do
    if systemctl is-active --quiet "$SERVICE" && curl -fsS --max-time 2 "http://127.0.0.1:${chosen_port}/api/setup" >/dev/null 2>&1; then
      ok=1; break
    fi
    sleep 1
  done
  if [ "$ok" -ne 1 ]; then
    journalctl -u "$SERVICE" -n 30 --no-pager || true
    return 1
  fi
  step_info "aktif di port $chosen_port"
}

step_auto_update() {
  cat > "/etc/systemd/system/$SERVICE-update.service" <<UNIT
[Unit]
Description=Perbarui NOC Monitoring dari GitHub
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/bin/bash $APP_DIR/deploy/update.sh --quiet
UNIT
  cat > "/etc/systemd/system/$SERVICE-update.timer" <<UNIT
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
  systemctl enable --now "$SERVICE-update.timer"
  step_info "tiap malam ±03:30"
}

step_caddy() {
  if bash "$APP_DIR/deploy/caddy-install.sh"; then
    local cv; cv="$(caddy version 2>/dev/null | awk '{print $1}' || true)"
    [ -n "$cv" ] && step_info "$cv" || true
  else
    step_info "lewati (bisa dipasang ulang dari Pengaturan > Panel)"
  fi
}

step_domain_helper() {
  cat > "/etc/systemd/system/$SERVICE-domain.service" <<UNIT
[Unit]
Description=NOC Monitoring - pasang domain & HTTPS atas permintaan dashboard

[Service]
Type=oneshot
ExecStart=/bin/bash $APP_DIR/deploy/domain-helper.sh
UNIT
  cat > "/etc/systemd/system/$SERVICE-domain.path" <<UNIT
[Unit]
Description=NOC Monitoring - pantau permintaan domain dari dashboard

[Path]
PathExists=$APP_DIR/data/domain-request.json
Unit=$SERVICE-domain.service

[Install]
WantedBy=multi-user.target
UNIT
  systemctl daemon-reload
  systemctl enable --now "$SERVICE-domain.path"
}

step_setup_domain() {
  local chosen_port
  chosen_port="$(cat "$PORT_FILE" 2>/dev/null || echo "$PORT")"
  bash "$APP_DIR/deploy/add-domain.sh" "$DOMAIN" --port "$chosen_port" --no-banner
  step_info "https://$DOMAIN"
}

# ---------- jalankan semua langkah ----------
run_step "Memeriksa sistem & ketersediaan swap"            step_preflight
run_step "Memperbarui indeks paket apt"                  step_apt_update
run_step "Memasang paket dasar sistem"                   step_base_pkgs
run_step "Memeriksa & memasang Node.js 20 LTS"           step_nodejs
run_step "Menyiapkan user layanan & direktori data"      step_user_dir
run_step "Memasang dependensi aplikasi (npm)"            step_npm_install
run_step "Menyiapkan konfigurasi .env & port"            step_env_and_port
[ -f "$PORT_FILE" ] && PORT="$(cat "$PORT_FILE")"
run_step "Menjalankan layanan systemd & uji kesehatan"   step_systemd_service
if [ "$AUTO_UPDATE" -eq 1 ]; then
  run_step "Mengaktifkan pembaruan otomatis harian"      step_auto_update
fi
run_step "Memasang Caddy (untuk domain & HTTPS)"         step_caddy
run_step "Memasang pembantu domain dari dashboard"       step_domain_helper
if [ -n "$DOMAIN" ]; then
  run_step "Memasang domain & sertifikat HTTPS"          step_setup_domain
fi

# ---------- ringkasan akhir ----------
IP="$(curl -fsS4 --max-time 5 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')"
WEB_URL="$(python3 -c 'import json,sys; d=json.load(open(sys.argv[1])); print(d.get("url","") if d.get("state")=="ok" else "")' "$APP_DIR/data/domain-status.json" 2>/dev/null || true)"

IP_URL=""
if ! grep -q '^HOST=127.0.0.1' "$APP_DIR/.env"; then
  if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
    ufw allow "$PORT"/tcp >/dev/null 2>&1 && printf '%bℹ Firewall (ufw): port %s/tcp dibuka%b\n' "$C_DIM" "$PORT" "$C_RST"
  fi
  IP_URL="http://${IP:-IP_VPS}:$PORT"
fi
if [ -n "$DOMAIN" ]; then URL="https://$DOMAIN"; else URL="${WEB_URL:-${IP_URL:-http://${IP:-IP_VPS}:$PORT}}"; fi

TOTAL_SEC=$(( $(date +%s) - INSTALL_START ))
printf '\n%b============================================================%b\n' "$C_GREEN" "$C_RST"
printf ' %b✔ NOC Monitoring terpasang dan berjalan!%b (%02d:%02d)\n\n' "$C_GREEN" "$C_RST" $((TOTAL_SEC / 60)) $((TOTAL_SEC % 60))
printf ' Buka:  %b%s%b\n' "$C_BOLD" "$URL" "$C_RST"
[ -z "$IP_URL" ] || [ "$IP_URL" = "$URL" ] || printf ' Cadangan bila domain bermasalah:  %s\n' "$IP_URL"
printf ' Langkah pertama: buat password dashboard di halaman "Setup awal".\n'
printf ' Lakukan SEKARANG, sebelum orang lain membuka alamat ini.\n\n'
printf ' Perintah berguna:\n'
printf '   sudo systemctl status %s              # status layanan\n' "$SERVICE"
printf '   sudo journalctl -u %s -f              # log realtime\n' "$SERVICE"
printf '   sudo bash deploy/add-domain.sh domain.anda        # pasang domain + HTTPS\n'
printf '   sudo bash deploy/update.sh                        # perbarui dari GitHub\n'
printf ' Log instalasi lengkap: %s\n' "$LOG_FILE"
printf '%b============================================================%b\n' "$C_GREEN" "$C_RST"
