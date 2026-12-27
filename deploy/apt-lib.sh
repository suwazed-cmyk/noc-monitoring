# shellcheck shell=bash
# Fungsi bersama: apt-get yang tahan lock boot pertama & mirror bermasalah.
# Bila server paket bawaan VPS tidak bisa dijangkau (timeout / 403 karena HTTP diblokir),
# sumber paket Ubuntu diganti otomatis ke mirror HTTPS yang paling cepat dari VPS ini.
# Paksa mirror tertentu: sudo APT_MIRROR=https://contoh/ubuntu bash install.sh
APT_MIRROR="${APT_MIRROR:-}"
APT_MIRROR_CADANGAN="https://mirrors.edge.kernel.org/ubuntu"
APT_MIRRORS=(
  "$APT_MIRROR_CADANGAN"
  https://mirror.nevacloud.com/ubuntu
  https://mirror.biznetgio.com/ubuntu
  https://repo.ugm.ac.id/ubuntu
  https://mirror.sg.gs/ubuntu
  https://mirrors.tuna.tsinghua.edu.cn/ubuntu
)
export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a
export NEEDRESTART_SUSPEND=1

APT_OPTS=(
  -o DPkg::Lock::Timeout=120
  -o Acquire::Retries=3
  -o Acquire::http::Timeout=20
  -o Acquire::https::Timeout=20
  -o Dpkg::Options::=--force-confdef
  -o Dpkg::Options::=--force-confold
)

apt_wait_lock() {
  local tries=0
  while fuser /var/lib/dpkg/lock-frontend /var/lib/dpkg/lock /var/lib/apt/lists/lock >/dev/null 2>&1; do
    tries=$((tries + 1))
    [ "$tries" -le 60 ] || return 1
    sleep 2
  done
  return 0
}

apt_update_once() {
  local log rc=0
  apt_wait_lock || true
  log="$(apt-get "${APT_OPTS[@]}" update 2>&1)" || rc=$?
  if [ $rc -ne 0 ] || grep -qE '^(W|E): (Failed to fetch|Some index files failed)' <<<"$log"; then
    echo "$log" | grep -E '^(W|E):' | head -5
    return 1
  fi
}

# Ukur kecepatan tiap mirror (maks. 6 detik per server), isi APT_MIRROR dengan yang tercepat
apt_pick_mirror() {
  [ -z "$APT_MIRROR" ] || return 0
  local m r code speed best=0 codename arch
  codename="$(. /etc/os-release && echo "${VERSION_CODENAME:-}")"
  arch="$(dpkg --print-architecture)"
  if [ -n "$codename" ] && command -v curl >/dev/null 2>&1; then
    for m in "${APT_MIRRORS[@]}"; do
      r="$(curl -so /dev/null --connect-timeout 4 --max-time 6 -w '%{http_code} %{speed_download}' \
        "$m/dists/${codename}-updates/main/binary-${arch}/Packages.gz" 2>/dev/null)" || true
      read -r code speed <<<"$r" || true
      speed="${speed%%[.,]*}"
      echo "mirror $m: HTTP ${code:-000}, $(( ${speed:-0} / 1024 )) KB/s"
      if [ "${code:-000}" = 200 ] && [ "${speed:-0}" -gt "$best" ]; then best="$speed"; APT_MIRROR="$m"; fi
    done
  fi
  APT_MIRROR="${APT_MIRROR:-$APT_MIRROR_CADANGAN}"
}

apt_switch_mirror() {
  local f changed=0
  apt_pick_mirror
  # hanya berkas sumber bawaan Ubuntu; repo pihak ketiga (NodeSource, Caddy, dll.) dan ubuntu-ports tidak disentuh
  for f in /etc/apt/sources.list /etc/apt/sources.list.d/ubuntu.sources; do
    [ -f "$f" ] || continue
    if grep -qE 'https?://[A-Za-z0-9.-]+/ubuntu/?([[:space:]]|$)' "$f"; then
      cp -n "$f" "$f.sebelum-noc" 2>/dev/null || true
      sed -i -E "s#https?://[A-Za-z0-9.-]+/ubuntu/?([[:space:]]|\$)#${APT_MIRROR%/}/\\1#g" "$f"
      changed=1
    fi
  done
  [ $changed -eq 1 ] && echo "Sumber paket diganti ke $APT_MIRROR (salinan lama: *.sebelum-noc)"
  return 0
}

apt_update() {
  export DEBIAN_FRONTEND=noninteractive
  # pemasangan versi lama bisa meninggalkan mirror cadangan yang lambat: pilih ulang yang tercepat
  # (cukup diukur sekali per boot)
  if [ ! -e /run/noc-mirror-diukur ] && grep -qs "$APT_MIRROR_CADANGAN" /etc/apt/sources.list /etc/apt/sources.list.d/ubuntu.sources; then
    touch /run/noc-mirror-diukur 2>/dev/null || true
    apt_switch_mirror
  fi
  apt_update_once && return 0
  if [ -f /etc/os-release ] && grep -qi '^ID=ubuntu' /etc/os-release; then
    echo "Server paket Ubuntu bawaan VPS tidak bisa dijangkau. Mencoba mirror HTTPS…"
    apt_switch_mirror
    apt_update_once
  else
    return 1
  fi
}

apt_install() {
  export DEBIAN_FRONTEND=noninteractive
  apt_wait_lock || true
  apt-get "${APT_OPTS[@]}" install -y -qq "$@"
}

# Pasang dependensi npm dan pastikan better-sqlite3 bisa dimuat. Komponennya biasanya diunduh dalam bentuk jadi;
# kompiler (build-essential, paket besar) baru dipasang bila versi jadinya tidak tersedia.
#   npm_install_app <perintah untuk menjalankan sebagai user aplikasi...>
npm_install_app() {
  _npm_ci() {
    "$@" npm ci --omit=dev --no-audit --no-fund --loglevel=error \
      && "$@" node -e 'const D=require("better-sqlite3");const b=new D(":memory:");b.close();'
  }
  _npm_ci "$@" && return 0
  echo "Komponen database versi jadi tidak bisa dipakai. Memasang kompiler lalu mencoba lagi…"
  apt_update && apt_install build-essential python3 || return 1
  _npm_ci "$@"
}
