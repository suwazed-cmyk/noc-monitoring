# shellcheck shell=bash
# Fungsi bersama: apt-get update yang tahan mirror bermasalah.
# Bila server paket bawaan VPS tidak bisa dijangkau (timeout / 403 karena HTTP diblokir),
# sumber paket Ubuntu diganti otomatis ke mirror HTTPS.
APT_MIRROR="${APT_MIRROR:-https://mirrors.edge.kernel.org/ubuntu}"

apt_update_once() {
  local log rc=0
  log="$(apt-get update 2>&1)" || rc=$?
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
  echo "Server paket Ubuntu bawaan VPS tidak bisa dijangkau. Mencoba mirror HTTPS…"
  apt_switch_mirror
  apt_update_once
}
