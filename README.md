# NOC Monitoring

Monitoring jaringan (router MikroTik + OLT C-Data) berbasis SNMP read-only.

Monitoring banyak router MikroTik (RouterOS **v6 & v7**) lewat **SNMP v2c / v3**:

- **Trafik interface** realtime (64-bit counter) + grafik riwayat, tandai interface uplink
- **Jumlah user PPPoE & hotspot aktif**
- **Resource**: CPU, RAM, disk, uptime, suhu board & CPU, voltase, model/board, versi RouterOS, firmware, serial
- Data disimpan ke **SQLite** (rata-rata per menit, otomatis dihapus setelah `RETENTION_DAYS`)
- Dashboard web: nilai terkini live (Socket.IO), grafik riwayat 1 jam · 6 jam · 12 jam · 24 jam · 7 hari · 30 hari (diperbarui tiap menit), mode gelap/terang, responsif (desktop, tablet & ponsel)
- **Notifikasi Telegram** ke chat pribadi, grup, atau **topik** tertentu di grup; jenis notifikasi bisa dipilih (router/OLT offline, WAN pindah, ONU putus massal, redaman memburuk, dll)
- Tampilan **dua bahasa** (Indonesia / English), dipilih per browser; data perangkat tidak diterjemahkan
- **Dashboard menunjuk masalah**: daftar "Perlu perhatian" (router/OLT offline, ONU offline, redaman buruk) dan "Kejadian terbaru" dari semua perangkat
- **Riwayat kejadian** router & OLT, **backup database** sekali klik, batas warna ping bisa diatur
- Login satu password (dibuat lewat **setup wizard** saat pertama dibuka), tambah/edit/hapus router dari dashboard (hapus router = semua datanya ikut terhapus)

Stack: Node.js ≥ 18, Express, Socket.IO, net-snmp, better-sqlite3, Chart.js.

Repo ini khusus untuk server **Linux** (Ubuntu/Debian).

---

## 1. Siapkan MikroTik (hanya baca)

Jalankan `mikrotik/setup-snmp.rsc` di tiap router. Ganti dulu `203.0.113.50` dengan IP VPS:

```
/snmp set enabled=yes
/snmp community set [find default=yes] read-access=yes write-access=no addresses=IP_VPS/32
/ip firewall filter add chain=input protocol=udp dst-port=161 src-address=IP_VPS action=accept comment="SNMP dari VPS monitor"
/ip firewall filter move [find comment="SNMP dari VPS monitor"] 0
```

Di dashboard cukup isi **IP router**. Bila port SNMP bukan 161, tulis di belakang IP, mis. `203.0.113.10:1161`. Nama router terisi otomatis dari identity router. Community default `public`. Community lain atau SNMP v3 bisa diatur di "Pengaturan lanjutan".

### Cara hitung user PPPoE & hotspot (SNMP read-only)

| Data | Sumber | Ketepatan |
|---|---|---|
| PPPoE | interface dinamis `<pppoe-...>` yang up | akurat untuk PPPoE server |
| Hotspot | simple queue dinamis `<hotspot-...>` | **perkiraan**: queue hanya muncul jika user/profil hotspot punya rate-limit |

Agar hitungan hotspot mendekati jumlah sebenarnya, isi `rate-limit` di user profile hotspot (mis. `/ip hotspot user profile set default rate-limit=10M/10M`). Dashboard menampilkan sumber hitungan ("via interface" atau "perkiraan via queue").

Cek dari VPS (opsional, `sudo apt install snmp`):

```bash
snmpwalk -v2c -c public IP_ROUTER 1.3.6.1.2.1.31.1.1.1.1        # nama interface
snmpwalk -v2c -c public IP_ROUTER 1.3.6.1.4.1.14988.1.1.2.1.1.2  # nama simple queue
```

### Ping

Aplikasi mengukur latensi & packet loss dari server ke tiap router (3 percobaan per interval polling). Metodenya dipilih di **Pengaturan > Ping**:

- **ICMP (bawaan)**: ping biasa. Izinkan ICMP dari IP server:

```
/ip firewall filter add chain=input protocol=icmp src-address=IP_VPS action=accept comment="Ping dari VPS monitor"
/ip firewall filter move [find comment="Ping dari VPS monitor"] 0
```

- **SNMP**: mengukur waktu balasan SNMP (UDP 161) tanpa perlu membuka ICMP di router (otomatis dipakai untuk router dengan port SNMP selain 161 pada mode Otomatis); angkanya sedikit lebih tinggi (+1–2 ms) karena termasuk waktu proses SNMP.

### Router lewat IP publik vs VPN

Aplikasi cukup tahu IP router yang bisa dijangkau dari VPS:
- **IP publik**: isi IP publik router. Firewall router hanya mengizinkan UDP 161 dari IP VPS.
- **VPN** (WireGuard/L2TP/OVPN ke VPS): isi IP router di sisi VPN (mis. `10.10.0.2`). `src-address` di firewall router = IP VPN milik VPS.

---

## 2. Install di VPS (Ubuntu/Debian)

### Wajib

Salin dan jalankan semuanya:

```bash
sudo apt install -y git
sudo git clone https://github.com/suwazed-cmyk/noc-monitoring /opt/noc-monitoring
cd /opt/noc-monitoring
sudo bash install.sh
```

Setelah selesai, **segera buka `http://IP_VPS:2552` dan buat password** di halaman *Setup awal* (lihat bagian 3). Bila port 2552 sudah dipakai program lain, alamat yang benar ditampilkan di akhir pemasangan.

Pemasangan selesai sampai di sini. Skrip sudah memasang Node.js 20 (bila belum ada), dependensi, file `.env`, dan layanan systemd `noc-monitoring` yang otomatis menyala saat VPS restart dan dinyalakan ulang bila crash.

### Opsional

Boleh dilewati, dan bisa dilakukan kapan saja setelah pemasangan wajib selesai. Pilih yang dibutuhkan saja.

#### Opsional: domain + HTTPS dari dashboard (paling mudah)

Setelah `install.sh`, domain bisa dipasang langsung dari dashboard: **Pengaturan → Panel → Domain** → isi nama domain → **Simpan**. Caranya sama seperti Gerbangku Lite: server menulis konfigurasi **Caddy** (`reverse_proxy` ke aplikasi), Caddy mengambil sertifikat Let's Encrypt sendiri dan memperpanjangnya otomatis, lalu dashboard pindah ke `https://domain`. Syarat: record A domain mengarah ke IP VPS ini (di Cloudflare pilih *DNS only* / awan abu-abu) dan port 80/443 terbuka.

#### Opsional: domain + HTTPS lewat terminal

Hasilnya sama dengan cara di atas, jadi cukup pilih salah satu.

Agar dashboard dibuka lewat domain (bukan IP):

1. Di pengelola DNS domain Anda, buat **record A**: `noc.domainanda.com` → IP VPS.
2. Di VPS:
   ```bash
   cd /opt/noc-monitoring
   sudo bash deploy/add-domain.sh noc.domainanda.com
   ```
   Skrip memakai Caddy: sertifikat HTTPS gratis (diperpanjang otomatis) dan http dialihkan ke https. Konfigurasi ada di `/etc/caddy/sites/noc-monitoring.caddy`, sehingga bisa berdampingan dengan Gerbangku Lite di Caddy yang sama.

Bisa dijalankan lagi untuk domain lain. Bila memakai Cloudflare, set SSL/TLS ke *Full*.

#### Opsional: tutup atau buka akses lewat IP

Setelah domain terpasang, `http://IP_VPS:2552` tetap bisa dibuka sebagai cadangan bila domain bermasalah. Koneksinya tidak terenkripsi, jadi sehari-hari pakai domain. Untuk mengubahnya:

```bash
cd /opt/noc-monitoring
sudo bash deploy/akses-ip.sh tutup   # hanya lewat domain
sudo bash deploy/akses-ip.sh buka    # domain dan IP
```

#### Opsional: pembaruan otomatis tiap malam

```bash
cd /opt/noc-monitoring
sudo bash install.sh --auto-update
```

Setiap malam (±03:30) mengecek GitHub; bila ada versi baru, database dibackup, aplikasi diperbarui dan di-restart. Bila versi baru gagal berjalan, otomatis kembali ke versi sebelumnya.

### Catatan pemasangan

- Menjalankan ulang `install.sh` aman: isi `.env`, data, dan domain yang sudah terpasang tetap dipertahankan.
- Bila port 2552 sudah dipakai program lain, skrip otomatis memakai port kosong berikutnya (2553, 2554, …) dan menuliskannya ke `.env`.
- Bila server paket Ubuntu bawaan VPS tidak bisa dijangkau (timeout / 403 karena HTTP diblokir), skrip mengukur beberapa mirror HTTPS lalu memakai yang tercepat (file lama disimpan sebagai `*.sebelum-noc`). Memaksa mirror tertentu: `sudo APT_MIRROR=https://alamat/ubuntu bash install.sh`.
- Kompiler tidak dipasang karena komponen database diunduh dalam bentuk jadi. Bila versi jadinya tidak tersedia untuk VPS Anda, skrip memasang `build-essential` sendiri lalu mencoba lagi.

### Perintah berguna

```bash
sudo systemctl status noc-monitoring     # status
sudo journalctl -u noc-monitoring -f     # log
sudo bash deploy/update.sh               # perbarui dari GitHub (database dibackup dulu)
```

Pemasangan manual (tanpa skrip): `npm ci --omit=dev`, salin `.env.example` ke `.env`, lalu `npm start`. Contoh unit systemd di `deploy/noc-monitoring.service`, contoh nginx (bila tidak memakai Caddy) di `deploy/nginx.conf.example`.

---

## 3. Pakai

1. Saat pertama dibuka, web menampilkan **Setup awal**: buat password dashboard (min. 8 karakter). Password disimpan terenkripsi (scrypt) di database; halaman setup otomatis tertutup setelah password dibuat. Segera lakukan langkah ini setelah instalasi, sebelum port dashboard dibuka ke internet.
2. **+ Tambah router**: isi IP (port selain 161 ditulis di belakangnya, mis. `203.0.113.10:1161`). Klik **Tes koneksi**, lalu **Tambah**.
3. Di halaman detail router, klik **Atur interface**:
   - Centang interface yang ingin dipantau. Bawaannya kosong, hanya WAN yang dipantau.
   - **Interface WAN**: pilih "Otomatis dari default route" (disarankan) atau pilih interface tertentu. WAN selalu ikut dipantau. Pada mode otomatis, bila WAN pindah (mis. Starlink dari ether2 ke ether1), WAN baru langsung dipantau. WAN lama berhenti dipantau, kecuali Anda mencentangnya sendiri.
   - Pilih rentang grafik: 1 jam, 6 jam, 12 jam, 24 jam, 7 hari, 30 hari (data tersimpan tiap 1 menit).

## 3b. OLT (C-Data)

Menu **OLT → + Tambah OLT**: isi IP OLT (port SNMP selain 161 ditulis di belakangnya; community bawaan `public`, bisa diubah di "Pengaturan lanjutan"). Klik **Tes koneksi** untuk melihat model, jumlah ONU & port, lalu **Tambah**. Semua akses tetap read-only.

Yang dipantau (daftar OID lengkap ada di `src/olt.js`):

- Info OLT: model, firmware, serial, uptime; status & trafik semua port (uplink dipilih otomatis = port non-PON yang up dengan trafik terbanyak); modul PON (kelas & serial).
- Per ONU: nama pelanggan, SN, model, versi; status online/offline + sebab terakhir mati (dying-gasp, LOS, reboot); Rx di ONU, Rx di OLT, Tx, suhu, tegangan, bias; trafik download/upload; lama online.
- Status & redaman dibaca tiap 30 detik, identitas ONU tiap 5 menit, trafik tiap interval polling.
- Disimpan: trafik uplink & jumlah ONU online (tiap interval simpan), trafik per ONU, redaman & suhu per ONU tiap 5 menit, dan **riwayat kejadian** ONU putus/tersambung.

Batas redaman (waspada −25 dBm, buruk −27 dBm) dan suhu ONU (70 °C) bisa diubah di **Pengaturan → OLT & ONU**. Redaman dinilai dari Rx di ONU saja; Rx di OLT hanya ditampilkan sebagai informasi.

Saat ini mendukung OLT **C-Data** (enterprise OID 17409, diuji dengan FD1601S-B1 firmware V3.2.26).

## 4. Pengaturan

Interval polling, timeout SNMP, lama simpan data, lama sesi login dan password dashboard bisa diubah dari menu **Pengaturan** di dashboard. Perubahan langsung berlaku tanpa restart dan disimpan di database, menimpa nilai di `.env`. Tombol "Kembalikan bawaan" memakai lagi nilai dari `.env`.

Nilai awal dari `.env`:

| Variabel | Default | Keterangan |
|---|---|---|
| `POLL_INTERVAL` | 10 | detik, ambil trafik + resource (realtime) |
| `COUNT_INTERVAL` | 30 | detik, hitung PPPoE/hotspot & deteksi interface baru |
| `STORE_INTERVAL` | 60 | detik, simpan rata-rata ke database |
| `RETENTION_DAYS` | 30 | hari, riwayat per menit (grafik 1 jam – 30 hari) |
| `DAILY_RETENTION_DAYS` | 730 | hari, ringkasan harian (grafik 1 tahun) |
| `TZ` | zona server | batas hari ringkasan harian, mis. `Asia/Makassar` (penting di VPS yang memakai UTC) |
| `SNMP_TIMEOUT` / `SNMP_RETRIES` | 3000 / 1 | ms / kali percobaan |
| `POLL_CONCURRENCY` | 10 | jumlah minimal router yang dipolling bersamaan; otomatis naik bila router lebih dari sekitar 30 |

Router dan OLT dianggap **Offline** setelah 2 kali polling gagal berturut-turut. Selama offline, angka terakhirnya tetap tampil tetapi diredupkan, dan waktu matinya masuk hitungan **Uptime SLA** (juga bila ping dimatikan).

**Banyak router:** tiap router dibaca sendiri-sendiri, jadi yang lambat atau mati tidak menahan yang lain. Router yang terlewat satu putaran tetap dihitung dengan nilai terakhirnya, di kartu maupun di grafik total. Browser hanya dikirimi router yang berubah, dan datanya dikompres. Bila lebih dari sekitar 50 router di-ping lewat ICMP (interval 10 detik), router di-ping bergantian antar-putaran supaya perintah ping tidak menumpuk. Grafik 7 dan 30 hari memakai ringkasan per 30 menit yang diperbarui sendiri.

**Lama simpan riwayat** minimal 7 hari. Menurunkannya meminta konfirmasi karena riwayat yang lebih lama dihapus permanen; setelah itu berkas database mengecil sendiri. Saat versi ini pertama dijalankan, database lama dirapikan sekali (sekitar 5 detik per 1 GB, butuh ruang kosong ±2× ukuran database).

**Ping** bawaan memakai ICMP. Per router bisa diatur di *Edit router → Pengaturan lanjutan*: Otomatis / ICMP / SNMP / Nonaktif, plus *Alamat ping* khusus. Pada mode Otomatis, router yang dipantau lewat port-forward (port SNMP selain 161, mis. lewat server VPN) di-ping lewat SNMP, karena ICMP ke alamat itu hanya mengukur sampai server VPN, bukan sampai MikroTik.

### Notifikasi Telegram

**Pengaturan → Notifikasi**: isi token bot (dari @BotFather), Chat ID (grup diawali `-100…`), dan **ID topik** bila grup memakai Topik. Klik **Kirim tes**, pilih jenis notifikasi, aktifkan, lalu **Simpan**. Panduan lengkap ada di halaman tersebut.

Bila internet server putus, pesan disimpan di database dan dikirim berurutan setelah tersambung lagi (paling lama 24 jam).

Bila banyak ONU putus dalam satu pembacaan (bawaan ≥ 5), dikirim **satu pesan ringkasan** beserta penyebabnya (dying gasp / LOS), bukan satu pesan per ONU.

### Backup

**Pengaturan → Penyimpanan → Unduh backup** mengunduh salinan database lengkap (router, OLT, riwayat, pengaturan, password dashboard). Berkas ini tidak berisi kunci sesi login (disimpan terpisah di `data/session.key`), tetapi tetap berisi community SNMP: simpan di tempat aman.

**Pengaturan → Penyimpanan → Pulihkan dari backup**: pilih berkas `.db`, server memeriksa isinya dan menampilkan jumlah router/OLT, lalu setelah dikonfirmasi database diganti dan aplikasi dijalankan ulang otomatis (oleh systemd). Database sebelumnya disimpan sebagai `data/monitor.db.sebelum-pulih`. Setelah pulih, login dengan password yang ada di backup.

Cara manual lewat terminal: hentikan layanan, ganti `data/monitor.db` dengan berkas backup (hapus `monitor.db-wal` dan `monitor.db-shm`), lalu jalankan lagi.

## 5. Uji tanpa router asli

```bash
npm install            # termasuk dev
npm test               # uji parser data RouterOS v6 & v7
node test/fake-agent.js 16161 public   # agen SNMP tiruan MikroTik
# lalu tambah router host 127.0.0.1 port 16161 community public di dashboard
node test/fake-olt.js                  # OLT tiruan (contoh walk anonim test/sample-olt-walk.txt)
# atau dari snmpwalk OLT Anda sendiri: node test/fake-olt.js docs/snmpwalk-olt.txt 16162
# lalu tambah OLT host 127.0.0.1 port 16162; tulis "5" ke /tmp/fake-olt-down untuk memutus ONU 5
```

## Catatan

- Data rahasia (community/password v3, token Telegram) disimpan di `data/monitor.db`. Jaga izin file & backup folder `data/`, atau isi `DATA_ENCRYPTION_KEY` di `.env` untuk mengenkripsi kolom rahasia (AES-256-GCM).
- Interface dinamis (`<pppoe-…>`, `<l2tp-…>`, dll.) tidak dimasukkan ke daftar interface agar database tidak membengkak.
- Suhu & voltase hanya muncul jika hardware mendukung (CHR/x86 biasanya kosong).
- OID yang dipakai ada di `src/oids.js`.

## Starlink

Menu **Starlink** memantau antena lewat API lokalnya (`192.168.100.1` port `9200`): status, ping, packet loss, trafik, daya, halangan, peringatan, riwayat putus, pemakaian per hari dan per siklus tagihan, serta tombol reboot. Opsional: tidak ada yang dibaca sebelum antena ditambahkan.

- Server di jaringan Starlink: isi `192.168.100.1`.
- Server di luar jaringan (VPS): isi IP tunnel MikroTik, lalu teruskan port-nya di MikroTik:

```
/ip firewall nat add chain=dstnat in-interface=NAMA-TUNNEL protocol=tcp dst-port=9200 action=dst-nat to-addresses=192.168.100.1 to-ports=9200 comment="Starlink API"
```

API antena tidak memakai password, jadi jangan membuka port 9200 ke internet. API ini tidak resmi didokumentasikan dan bisa berubah setelah pembaruan firmware.
