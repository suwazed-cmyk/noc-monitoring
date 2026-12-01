# NOC Monitor MikroTik — v2.9.0

Sistem monitoring jaringan kelas NOC/ISP untuk MikroTik RouterOS: **multi-router**, SNMP v2c,
latency & packet loss, alert Telegram/Webhook, database SQLite multi-tier, dan web UI responsif
(Light/Dark). **Hanya Python standard library** — tanpa `pip`, tanpa Node, tanpa database server.
RAM ±30–60 MB untuk beberapa router.

## Isi paket

```
mikrotik-monitor/
├── monitor.py                 # entry point (nama sama seperti v1 → service lama tetap jalan)
├── install.sh                 # instal / upgrade otomatis (systemd)
├── mikrotik-monitor.service   # unit systemd
├── nocmon/                    # backend
│   ├── app.py                 # perakitan aplikasi
│   ├── config.py              # config.json, validasi, migrasi v1 → v2
│   ├── auth.py                # PBKDF2, sesi, rate-limit login
│   ├── snmp.py                # klien SNMP v2c (GET/GETNEXT/GETBULK)
│   ├── poller.py              # poller per router (ThreadPoolExecutor paralel)
│   ├── pinger.py              # ICMP/TCP ping: RTT, jitter, packet loss
│   ├── alerts.py              # debounce, cooldown, flapping, Telegram, webhook
│   ├── db.py                  # SQLite WAL, roll-up raw→1m→5m→1h, retensi
│   ├── queries.py             # data grafik, 95th percentile, kuota
│   ├── maintenance.py         # thread roll-up & retensi
│   └── web.py                 # HTTP server + REST API, CSRF, role
├── static/                    # frontend (HTML/CSS/JS murni, tanpa CDN)
```

## Instalasi (Ubuntu/Debian VPS)

```bash
unzip mikrotik-monitor-v2.1.1.zip
cd mikrotik-monitor
sudo bash install.sh
```

Script menyalin aplikasi ke `/opt/mikrotik-monitor`, memasang service `mikrotik-monitor`,
lalu menampilkan URL panel. Pada instalasi baru, sandi admin acak ditampilkan di layar
dan disimpan di `/opt/mikrotik-monitor/INITIAL_PASSWORD.txt` — ganti lewat **Pengaturan › Akun**,
lalu hapus file itu.

### Upgrade dari v1 (monitor.py satu file)

Cukup jalankan `sudo bash install.sh` di atas instalasi lama. Otomatis:

- `config.json` v1 (`host`, `community`, `wan_if`, `web_user/web_pass`) → router pertama `r1`
  + user admin dengan sandi yang sama (cadangan: `config.json.v1.bak`).
- Riwayat `history.db` tabel `samples` dikonversi ke tier 1-menit/5-menit/1-jam, lalu tabel lama
  diganti nama `samples_v1`. Setelah yakin, boleh dihapus:
  `sqlite3 /opt/mikrotik-monitor/history.db "DROP TABLE samples_v1; VACUUM;"`

## Menyiapkan MikroTik

```
/snmp community add name=monitoring addresses=<IP-VPS>/32 read-access=yes write-access=no
/snmp set enabled=yes
```

Bila router di balik NAT/CGNAT, pakai tunnel (WireGuard atau ZeroTier) dan isi IP tunnel
sebagai host router.

## Sebagai aplikasi panel Gerbangku

Di [Gerbangku](https://github.com/suwazed-cmyk/gerbangku), NOC Monitor dipasang dari menu **Aplikasi**
(panel menjalankan `install.sh --addon`):

- dibuka lewat panel (`/noc/`), login cukup di panel;
- saat **Tambah router**, router di panel bisa dipilih dari daftar: nama dan IP VPN terisi otomatis,
  mengikuti perubahan di panel, dan ikut terhapus bila dihapus di panel (pantau lewat VPN, tanpa port forwarding);
- community SNMP dipilih per router di **Pengaturan › Router › Edit**: `public` (bawaan MikroTik, cukup `/snmp set enabled=yes`), `monitoring` (lebih aman, hanya bisa dibaca dari IP VPS), atau nama sendiri; perintah/script MikroTik menyesuaikan pilihan.

`install.sh` mandiri berhenti bila NOC sudah terpasang sebagai aplikasi panel, kecuali dijalankan
dengan `--paksa-mandiri`.

## Fitur

**Multi-router** — tambah/edit/hapus router dari Pengaturan › Router (dengan tombol *Uji SNMP*),
pindah router dari dropdown header, atau buka **All Routers Overview**. URL bisa di-bookmark:
`/#/r/<id>`, `/#/overview`, atau `/#/trafik` (cocok untuk layar wallboard).

**Trafik semua router** — halaman `/#/trafik` (dropdown header atau tombol *Grafik trafik* di
Ringkasan): grafik trafik WAN gabungan semua router (Total, atau *Per router* bertumpuk: 8 terbesar
+ Lainnya), volume, trafik saat ini, puncak gabungan, 95th, dan tabel per router yang bisa diurutkan.
Hanya interface WAN yang dihitung agar trafik tidak terhitung ganda; router tanpa WAN ditandai.

**Metrik SNMP** (semua walk paralel, GETBULK):
- Sistem: CPU (hrProcessorLoad), RAM & storage (hrStorage), suhu board/CPU & voltase
  (MIKROTIK-MIB gauge table RouterOS 7, fallback scalar RouterOS 6), uptime, versi, board.
- Sesi: PPPoE aktif (interface dinamis `<pppoe-…>`, fallback total PPP), Hotspot aktif.
- Interface: ifHC In/Out, errors, discards, ifAlias (comment), ifHighSpeed → utilisasi %.

**Latency & packet loss** — worker terpisah ping dari VPS ke tiap router + target upstream
(default 1.1.1.1 & 8.8.8.8; format `tcp://host:port` untuk TCP ping). Mencatat RTT, jitter, loss.

**Database** — SQLite WAL (`journal_mode=WAL`, `synchronous=NORMAL`, `temp_store=MEMORY`),
semua tulis diserialisasi lewat satu lock sehingga tidak pernah *database is locked*.
Roll-up otomatis: raw 24 jam → 1 menit (AVG+MAX) 7 hari → 5 menit 90 hari → 1 jam 365 hari
(bisa diatur). Kuota harian & bulanan per interface, plus batas kuota (GB) per interface.

**Alert** — Telegram Bot & webhook (Discord / Slack / JSON generic untuk gateway WhatsApp),
tombol *Test Alert*. Aturan: router unreachable + recovery (dengan durasi down), interface
WAN/kritis down/up, CPU/RAM/suhu di atas ambang N polling berturut-turut, utilisasi link, packet
loss & latency. Anti-spam: debounce, recovery debounce, cooldown, deteksi flapping.
Riwayat di tabel `incidents` + panel *Recent Alerts / Event Log*.

**UI** — KPI live (status, RX/TX WAN, peak, **95th percentile**, gauge CPU/RAM/storage, uptime,
PPPoE/Hotspot, latency, suhu), grafik Canvas tajam (HiDPI) dengan crosshair tooltip
(nilai vs p95), **drag-to-zoom** (klik ganda = reset), mode **Mirror/Butterfly**, garis 95th,
overlay peak, ekspor CSV & PNG. Tab Latensi & Sistem. Tabel interface dengan pencarian instan,
filter status & grup, sparkline, bar utilisasi berwarna (hijau <60%, kuning 60–85%, merah >85%),
error/drop, alias kustom, favorit, tanda kritis/WAN. Tampilan dikunci ke layout desktop 1280 px di semua
perangkat — di HP/tablet halaman otomatis diperkecil agar pas layar (pinch-zoom untuk memperbesar).

**Keamanan** — multi-user (admin / viewer hanya-baca), sandi PBKDF2-SHA256, token CSRF pada
semua POST, rate-limit login (5 gagal / 10 mnt → blok 15 mnt), cookie HttpOnly/SameSite,
CSP ketat, ganti sandi dari UI, backup & restore `config.json`, halaman Diagnostik
(thread poller, ukuran DB, versi Python, log error terakhir).

## Operasional

| Perintah | Fungsi |
|---|---|
| `systemctl status mikrotik-monitor` | status service |
| `journalctl -u mikrotik-monitor -f` | log live |
| `systemctl restart mikrotik-monitor` | restart (perlu setelah ganti port web) |
| `curl -s localhost:2125/healthz` | health check tanpa login |

File data di `/opt/mikrotik-monitor`: `config.json` (chmod 600), `history.db` (+`-wal`),
`sessions.json`. Backup cukup salin ketiganya (atau unduh config dari menu Backup).

**HTTPS**: pasang reverse proxy (Caddy/Nginx) di depan port 2125, lalu aktifkan
*Cookie Secure* dan *Di belakang reverse proxy* di Pengaturan › Polling & Data.

**Lupa sandi admin**: hentikan service, hapus array `users` di `config.json`
(atau isi `[]`), start ulang — user `admin` baru dengan sandi acak dibuat dan ditulis ke
`INITIAL_PASSWORD.txt`.

**Interface dinamis** (`<pppoe-…>`, `<l2tp-…>`) tampil live di tabel, tetapi riwayatnya tidak
disimpan secara default agar database tetap kecil. Aktifkan per router bila diperlukan.

## Lisensi

Source-available — gratis digunakan, termasuk untuk keperluan komersial
(misalnya memantau jaringan ISP atau perusahaan Anda sendiri), dan boleh
dimodifikasi untuk pemakaian sendiri. Yang dilarang: menjual, menyewakan,
atau membagikan kode sumber ini (asli maupun hasil modifikasi) dengan
memungut biaya, serta menawarkannya sebagai produk atau layanan berbayar
kepada pihak ketiga. Kredit hak cipta “© suwazed” pada tampilan web (kaki halaman dan halaman masuk) wajib dipertahankan dan tidak boleh diubah atau dihapus. Ketentuan lengkap ada di berkas `LICENSE`.
