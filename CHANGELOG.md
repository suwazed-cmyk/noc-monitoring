# Changelog

## 3.3.2 — 2026-12-03
- gk-ui.css diperbarui (gaya menu samping aplikasi lain); tampilan NOC tidak berubah

## 3.3.1 — 2026-12-03
- Halaman masuk ditata sama dengan aplikasi lain: logo dan nama di dalam kartu, tanpa judul, kolom isian dan tombol lebih besar. Ikon mata untuk melihat sandi kini ada di dalam kolom Sandi

## 3.3.0 — 2026-12-03
- Dasbor hanya ringkasan: "Perlu diperhatikan" dan tabel "Pemakaian data WAN" dihapus dari Dasbor (sudah diwakili KPI "Alert aktif", kartu ringkasan Event log, dan halaman Trafik). KPI "Alert aktif" bisa diklik → Event log
- Event log: alert aktif bisa diklik → pop-up rincian dengan satu tombol tindakan (Uji SNMP, Berhenti pantau, Buka router)
- Kartu router selalu menampilkan statusnya (ONLINE / SNMP DIAM / OFFLINE); jumlah alert dan "WAN?" (WAN belum ditandai) tampil sebagai lencana tambahan
- Judul alert router yang masih terbuka ikut diperbarui bila penyebabnya berubah (mis. router kembali membalas ping tapi SNMP masih diam), tanpa notifikasi baru
- Saat tab dibuka lagi setelah lama di latar belakang, semua data dimuat bersamaan lalu Dasbor digambar sekali, bukan berubah beberapa kali berturut-turut

## 3.2.0 — 2026-12-03
- Perbaikan header: tombol muat ulang, tema, bahasa, dan akun kembali rata kanan setelah kotak cari dihapus
- Router offline dibedakan dari SNMP yang tidak menjawab (memakai hasil ping): "OFFLINE" bila ping dan SNMP sama-sama diam, "SNMP DIAM" bila router masih membalas ping; judul alert/notifikasi ikut membedakan (kind baru `snmp_down`)
- Alert interface kritis/WAN yang sudah tidak dipakai: tombol "Berhenti pantau" di pop-up "Perlu diperhatikan" melepas tanda Kritis/WAN; alert interface yang tidak lagi dipantau kini otomatis ditutup (sebelumnya tetap terbuka selamanya)
- Alert ping/loss router yang sedang offline tidak diulang di "Perlu diperhatikan"

## 3.1.0 — 2026-12-03
- "Perlu diperhatikan" lebih sederhana: tanpa tombol di setiap baris; baris cukup diklik (tanda ›) lalu pop-up menampilkan rincian dan satu tombol tindakan (Uji SNMP, Buka router, Buka event log, Ganti sandi)
- Router offline tidak lagi muncul dua kali (baris OFFLINE dan alert "tidak terjangkau" digabung)
- Kotak cari di header dihapus; tabel interface router kini punya kotak cari sendiri

## 3.0.0 — 2026-12-02
- Tampilan baru mengikuti sistem desain gk-ui (sama dengan panel Gerbangku/VPS Guard): menu di navbar atas, setiap menu halaman sendiri (`#/dasbor`, `#/router`, `#/trafik`, `#/event`, halaman Pengaturan), Dasbor berisi KPI, "Perlu diperhatikan", status router, dan ringkasan tiap halaman
- Pengaturan, tambah/edit router, dan edit interface kini berupa halaman (bukan pop-up); setiap tindakan yang mengubah sesuatu memakai pop-up konfirmasi lalu pop-up hasil
- Pilihan bahasa English / Bahasa Indonesia di header dan halaman login (bawaan English, diingat di browser); pesan dari server yang tampil di UI ikut diterjemahkan
- Pencarian sesuai halaman (pintasan `/`), tampilan desktop 1280 px yang otomatis diperkecil di layar sempit tanpa scroll ke samping

## 2.11.1 — 2026-12-01
- Walk pelengkap (status/kecepatan/error interface, CPU, storage, sensor, hotspot, metadata) yang timeout tidak lagi menggagalkan seluruh poll: dipakai hasil sebelumnya. Poll hanya gagal bila data sistem atau counter trafik tidak terbaca
- Log: WARNING "SNMP gagal" hanya untuk poll yang gagal penuh; percobaan ulang walk, walk adaptif, dan walk pelengkap yang timeout dicatat di level DEBUG

## 2.11.0 — 2026-12-01
- SNMP lewat tunnel lebih andal: GETBULK max-repetitions default 8 (sebelumnya 24) agar respons tidak melebihi MTU tunnel dan terfragmentasi; bisa diatur di Pengaturan › Polling & Data (`snmp_max_rep`, 1–24)
- Walk yang timeout diulang sekali dengan max-repetitions separuhnya sebelum polling dinyatakan gagal
- Default instalasi baru: timeout SNMP 4 dtk, retry 3. Nilai yang sudah tersimpan di config.json tidak diubah

## 2.10.3 — 2026-12-01
- Perbaikan: router yang hanya memakai hotspot tidak lagi tampil punya sesi PPPoE. Jumlah sesi aktif dari SNMP di RouterOS ikut memuat user hotspot, jadi kini dikurangi jumlah hotspot bila tidak ada interface PPPoE
- Aturan 2.10.2 yang membuat Hotspot jadi 0 bila jumlahnya sama dengan sesi aktif dihapus
- Hotspot dan PPPoE terisi pada polling berikutnya setelah NOC dimulai ulang (tidak menunggu 30 detik)

## 2.10.2 — 2026-12-01
- Hotspot: pencocokan sesi PPPoE kini memeriksa semua kolom tabel hotspot (tidak hanya kolom nama tebakan), tanpa membedakan huruf besar/kecil
- Bila sesi PPP tidak tampil sebagai interface, tabel yang jumlahnya sama persis dengan PPP aktif dianggap salinan PPP (Hotspot 0)
- Arahkan kursor ke kotak Hotspot di Ringkasan untuk melihat keterangan deteksinya

## 2.10.1 — 2026-12-01
- Perbaikan: jumlah Hotspot tidak lagi ikut menghitung sesi PPPoE (pada sebagian RouterOS tabel hotspot aktif memuat sesi PPP); router tanpa hotspot kini menampilkan 0

## 2.10.0 — 2026-12-01
- Halaman baru **Trafik semua router** (`#/trafik`): grafik trafik WAN gabungan, rentang mengikuti header, drag untuk zoom, ekspor CSV/PNG
- Tampilan *Per router* bertumpuk (download ke atas, upload ke bawah): 8 router terbesar berwarna, sisanya digabung "Lainnya"
- Ringkasan volume, trafik saat ini, puncak gabungan, dan tabel per router (bisa diurutkan, klik untuk membuka router)
- Hanya interface WAN yang dihitung; router yang WAN-nya belum ditandai diberi peringatan

## 2.9.0 — 2026-12-01
- Pemakaian data WAN di Ringkasan mengikuti rentang di header (15 menit s/d 30 hari), ditambah kolom puncak download/upload

## 2.8.0 — 2026-12-01
- Ringkasan: panel Pemakaian data WAN per router (hari ini / bulan ini): download, upload, total, dan porsi tiap router; klik baris untuk membuka router

## 2.7.2 — 2026-12-01
- Form router dua kolom: Nama community (pilihan Lainnya…) tampil di samping Community SNMP
- Isian wajib bertanda bintang merah (nama dan IP tidak bertanda bila diambil dari panel)

## 2.7.0 — 2026-12-01
- Router di panel tidak lagi masuk otomatis: pilih dari daftar "Sumber router" saat Tambah router; nama dan IP VPN terisi otomatis
- Router dari panel tetap mengikuti nama/IP di panel dan ikut terhapus bila dihapus di panel
- Kolom "IP VPS menurut router" dihapus: diambil dari panel atau dideteksi otomatis dari IP yang dipakai VPS ke router
- Contoh isian memakai data umum

## 2.6.0 — 2026-12-01
- Halaman Edit router didesain ulang: bagian Router, Perintah MikroTik, Pemantauan, Interface WAN, dan Catatan
- Community SNMP menyatu dengan isian router, dengan tombol Ubah; perintah MikroTik dibuat ulang otomatis sesuai pilihan
- Interval polling per router dihapus dari form (ikut interval global)
- Semua tab Pengaturan lebih rapi: kartu seragam, grid isian, tombol simpan di bilah bawah

## 2.5.0 — 2026-12-01
- Community SNMP dipilih dari daftar: public (bawaan MikroTik), monitoring (lebih aman, hanya IP VPS), atau nama sendiri
- Perintah MikroTik menyesuaikan pilihan: public cukup `/snmp set enabled=yes`; monitoring/nama sendiri memakai script yang membatasi ke IP VPS
- Community router dari panel bisa dipilih di NOC dan tidak ditimpa sinkron panel (nama dan IP tetap dikunci)

## 2.4.1 — 2026-12-01
- Router dari panel yang masih memakai community acak versi lama (noc-…) otomatis beralih ke community public

## 2.4.0 — 2026-12-01
- Cukup hidupkan SNMP di MikroTik (`/snmp set enabled=yes`): NOC otomatis memakai community bawaan public (hanya-baca) bila community yang diatur tidak menjawab
- Script SNMP menjadi pilihan "batasi SNMP hanya untuk VPS ini (lebih aman)"
- Router baru dari panel memakai community public secara bawaan; pop-up Uji SNMP menampilkan community yang dipakai

## 2.3.4 — 2026-12-01
- Tombol salin berfungsi juga lewat http (tanpa HTTPS) dan di dalam pop-up
- Notifikasi selalu tampil di atas pop-up dan dialog, tidak lagi tertutup
- Tidak ada lagi permintaan data router yang salah setelah router dihapus

## 2.3.3 — 2026-12-01
- Port SNMP router dari panel bisa diubah lagi (misalnya router memakai port selain 161); nama, IP, dan community tetap dikunci

## 2.3.1 — 2026-12-01
- Tombol + Tambah Router di Ringkasan membuka daftar router dulu, sehingga router yang sudah ada terlihat
- Router dari panel ditandai 🔒 dan nama, IP, serta community-nya dikunci; IP atau nama yang sama tidak bisa ditambahkan dua kali
- Router baru dalam mode panel otomatis memakai community dan IP VPS panel

## 2.3.0 — 2026-12-01
- Uji SNMP tampil sebagai pop-up: hasil jelas, penyebab paling mungkin bila gagal, tombol salin script dan uji lagi; tersedia juga di daftar router, kartu router offline, dan halaman router
- Ringkasan: kartu router satu baris penuh tanpa teks terpotong; judul dan pilihan dalam bahasa Indonesia
- Halaman router: status berwarna, Puncak RX/TX terbaca jelas; router yang belum pernah terhubung menampilkan langkah perbaikan, bukan kartu kosong
- Rapi-rapi: status router berbentuk lencana, Diagnostik tanpa kotak bertumpuk

## 2.2.0 — 2026-12-01
- Bisa dipasang sebagai aplikasi panel Gerbangku (`install.sh --addon`): login cukup di panel, hanya mendengar di 127.0.0.1
- Router dari panel ditambah otomatis (lewat IP VPN) dan ikut terhapus bila dihapus di panel
- Script SNMP MikroTik siap tempel di form router (community dan IP VPS terisi)
- Alamat halaman relatif, sehingga bisa dibuka di bawah path panel (misalnya `/noc/`)

## 2.1.1 — 2026-11-30
- Tampilan identik di semua perangkat: layout desktop (1280 px) dipakai juga di HP & tablet,
  browser memperkecilnya agar pas layar (bisa pinch-zoom). Mode kartu/tumpuk khusus HP dihapus.

Tambahan lokal di atas 2.1.1 (dipasang di VPS 2026-11-30, dicatat di sini agar repo jujur
terhadap kodenya):
- Interface: sembunyikan interface lewat dialog pensil (field `hidden` di iface_meta);
  filter panel Interface jadi segmented status + dropdown grup; grup "Tersembunyi" hanya
  muncul bila ada interface yang tersembunyi.
- Overview: kartu router gaya strip satu baris (rcard3) — header + 5 segmen kartu terpisah
  (Download/Upload WAN, PPPoE, Hotspot, donut ganda CPU/RAM), chart WAN kurva halus
  + moving-average.
- Grafik: gaya Batang (RX/TX berdampingan); simpanan gaya 'mirror' lama otomatis
  bermigrasi ke 'bar'.
- Urutan interface kustom via drag & drop, tersimpan di server (`ord` di iface_meta,
  endpoint POST /api/iface_order).
- Log server bersih: ConnectionReset/BrokenPipe dari klien yang memutus koneksi tidak lagi
  mencetak Traceback (web.py `handle_error`).

## 2.1.0 — 2026-11-30
Penataan ulang UI agar seimbang dan lebih minimalis.
- KPI dipecah: 4 kartu utama (Download, Upload, Peak, 95th) dengan tren mini + strip 6 metrik
  (CPU, Memori, Storage, Latency, PPPoE·Hotspot, Uptime) — grid selalu genap: 4/2 dan 6/3/2 kolom.
- Panel bawah jadi 3 kolom sama tinggi (Event Log, Latency, Kuota) dengan scroll internal.
- Legenda grafik trafik berupa tabel ringkas RX/TX × Rata-rata/Peak/95th/Volume.
- Overview: 4 KPI, kartu router mengisi lebar penuh, panel bawah 50:50.
- Gaya lebih ringan: bayangan tipis, tab bergaya segmented, status kosong "Semua normal".

## 2.0.0 — 2026-11-30
Perubahan besar dari versi 1 (monitor.py satu file, satu router).

- Arsitektur modular `nocmon/`, multi-router dengan satu thread poller per router, overview semua router.
- SNMP: GETBULK, scalar dalam satu paket, metrik CPU/RAM/disk/suhu/voltase/PPPoE/Hotspot,
  errors/discards/ifAlias/ifHighSpeed, fallback counter 32-bit, deteksi reboot & counter reset.
- Ping worker ICMP/TCP: RTT, jitter, packet loss ke router dan upstream.
- SQLite WAL + roll-up 1m/5m/1h + retensi otomatis + kuota harian/bulanan.
- Alert engine (Telegram, webhook) dengan debounce, cooldown, flapping; tabel `incidents`.
- UI baru Light/Dark, KPI, grafik Canvas (crosshair, zoom, mirror, 95th, CSV/PNG), tabel cerdas, mobile card view.
- Multi-user admin/viewer, CSRF, rate-limit login, ganti sandi, backup/restore, diagnostik.
- Migrasi otomatis config & riwayat versi 1.
