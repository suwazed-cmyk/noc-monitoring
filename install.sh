#!/usr/bin/env bash
# Instalasi / upgrade NOC Monitor MikroTik di Ubuntu/Debian (systemd).
# Aman untuk upgrade dari versi 1: config.json & history.db dipertahankan dan dimigrasi otomatis.
set -euo pipefail

APP_DIR="/opt/mikrotik-monitor"
SERVICE="mikrotik-monitor"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADDON=0
PAKSA=0
for a in "$@"; do
  case "$a" in
    --addon) ADDON=1 ;;
    --paksa-mandiri) PAKSA=1 ;;
  esac
done

if [[ $EUID -ne 0 ]]; then
  echo "Jalankan sebagai root: sudo bash install.sh" >&2
  exit 1
fi

if ! command -v python3 >/dev/null 2>&1; then
  echo "python3 belum terpasang → apt-get install -y python3" >&2
  apt-get update -y && apt-get install -y python3
fi
python3 - <<'EOF'
import sys
if sys.version_info < (3, 8):
    sys.exit("Butuh Python 3.8+, terpasang %s" % sys.version.split()[0])
EOF
echo "• Python $(python3 -c 'import sys;print(sys.version.split()[0])') OK"

if [[ $ADDON -eq 1 && ! -f "$SRC_DIR/data/panel-link.json" ]]; then
  echo "Mode add-on hanya bisa dipasang dari panel Gerbangku (menu Aplikasi → Pasang)." >&2
  echo "Untuk pemakaian mandiri jalankan: sudo bash install.sh" >&2
  exit 1
fi
if [[ $ADDON -eq 0 && $PAKSA -eq 0 && -f "$APP_DIR/panel-link.json" ]]; then
  echo "NOC Monitor di VPS ini dipasang sebagai aplikasi panel Gerbangku." >&2
  echo "Perbarui atau lepas lewat panel (menu Aplikasi). Paksa mandiri: sudo bash install.sh --paksa-mandiri" >&2
  exit 1
fi

mkdir -p "$APP_DIR"
if systemctl is-active --quiet "$SERVICE"; then
  echo "• Menghentikan service lama…"
  systemctl stop "$SERVICE"
fi
if [[ -f "$APP_DIR/config.json" ]]; then
  cp -a "$APP_DIR/config.json" "$APP_DIR/config.json.bak-$(date +%Y%m%d-%H%M%S)"
  echo "• Cadangan config.json dibuat"
fi

echo "• Menyalin aplikasi ke $APP_DIR"
rm -rf "$APP_DIR/nocmon" "$APP_DIR/static"
cp -a "$SRC_DIR/monitor.py" "$APP_DIR/"
cp -a "$SRC_DIR/nocmon" "$SRC_DIR/static" "$APP_DIR/"
[[ -d "$SRC_DIR/extras" ]] && cp -a "$SRC_DIR/extras" "$APP_DIR/"
cp -a "$SRC_DIR/README.md" "$SRC_DIR/CHANGELOG.md" "$APP_DIR/" 2>/dev/null || true
find "$APP_DIR" -name "__pycache__" -type d -prune -exec rm -rf {} +
chmod 755 "$APP_DIR/monitor.py"
chmod 700 "$APP_DIR"

if [[ $ADDON -eq 1 ]]; then
  # Mode aplikasi panel: hanya mendengar di 127.0.0.1, login & router dari panel
  install -m 600 "$SRC_DIR/data/panel-link.json" "$APP_DIR/panel-link.json"
  python3 - "$APP_DIR/config.json" <<'PY'
import json, os, socket, sys
p = sys.argv[1]
c = {}
if os.path.exists(p):
    try:
        c = json.load(open(p))
    except Exception:
        c = {}
def bebas(port):
    s = socket.socket()
    try:
        s.bind(("127.0.0.1", port)); return True
    except OSError:
        return False
    finally:
        s.close()
port = c.get("web_port") if c.get("web_bind") == "127.0.0.1" else None
if not port:
    port = next(x for x in range(2125, 2200) if bebas(x))
c.update(web_bind="127.0.0.1", web_port=port, trust_proxy=True)
tmp = p + ".tmp"
json.dump(c, open(tmp, "w"), indent=1)
os.chmod(tmp, 0o600)
os.replace(tmp, p)
print("• Mode aplikasi panel: port lokal %d" % port)
PY
elif [[ $PAKSA -eq 1 ]]; then
  rm -f "$APP_DIR/panel-link.json"
fi

cp -a "$SRC_DIR/mikrotik-monitor.service" "/etc/systemd/system/$SERVICE.service"
systemctl daemon-reload
systemctl enable "$SERVICE" >/dev/null
systemctl restart "$SERVICE"
sleep 3

if systemctl is-active --quiet "$SERVICE"; then
  PORT=$(python3 -c "import json;print(json.load(open('$APP_DIR/config.json')).get('web_port',2125))" 2>/dev/null || echo 2125)
  IP=$(hostname -I 2>/dev/null | awk '{print $1}')
  if [[ $ADDON -eq 1 ]]; then
    echo
    echo "✓ NOC Monitor terpasang sebagai aplikasi panel (127.0.0.1:${PORT})."
    echo "  Dibuka lewat panel; router diambil otomatis dari panel."
    exit 0
  fi
  echo
  echo "✓ NOC Monitor berjalan → http://${IP:-IP-VPS}:${PORT}"
  if [[ -f "$APP_DIR/INITIAL_PASSWORD.txt" ]]; then
    echo
    cat "$APP_DIR/INITIAL_PASSWORD.txt"
  fi
  if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
    echo "• UFW aktif — buka port panel bila perlu: ufw allow ${PORT}/tcp"
  fi
  echo "• Log: journalctl -u $SERVICE -f"
else
  echo "✗ Service gagal start. Cek: journalctl -u $SERVICE -n 50 --no-pager" >&2
  exit 1
fi
