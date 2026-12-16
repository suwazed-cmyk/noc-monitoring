# shellcheck shell=bash
# Fungsi bersama: apt-get yang tahan lock boot pertama & mirror bermasalah.
# Bila server paket bawaan VPS tidak bisa dijangkau (timeout / 403 karena HTTP diblokir),
# sumber paket Ubuntu diganti otomatis ke mirror HTTPS.
APT_MIRROR="${APT_MIRROR:-https://mirrors.edge.kernel.org/ubuntu}"
export DEBIAN_FRONTEND=noninteractive
export NEEDRESTART_MODE=a
export NEEDRESTART_SUSPEND=1

APT_OPTS=(
  -o DPkg::Lock::Timeout=120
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

apt_switch_mirror() {
  local f changed=0
  for f in /etc/apt/sources.list /etc/apt/sources.list.d/*.sources /etc/apt/sources.list.d/*.list; do
    [ -f "$f" ] || continue
    if grep -qE 'https?://[A-Za-z0-9.-]+/ubuntu' "$f"; then
      cp -n "$f" "$f.sebelum-noc" 2>/dev/null || true
      sed -i -E "s#https?://[A-Za-z0-9.-]+/ubuntu/?#${APT_MIRROR}/#g; s#(${APT_MIRROR})/+#\\1/#g" "$f"
      changed=1
    fi
  done
  [ $changed -eq 1 ] && echo "Sumber paket diganti ke $APT_MIRROR (salinan lama: *.sebelum-noc)"
  return 0
}

apt_update() {
  export DEBIAN_FRONTEND=noninteractive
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
