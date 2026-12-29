/* NOC Monitoring - terjemahan tampilan (Indonesia <-> English)
 *
 * Teks aplikasi ditulis dalam bahasa Indonesia. Bila bahasa Inggris dipilih,
 * setiap teks yang tampil diterjemahkan lewat kamus di bawah (cocok persis)
 * dan beberapa pola (teks yang berisi angka/nama). Data dari perangkat
 * (nama interface, nama ONU, model, sebab offline asli OLT, pesan RouterOS)
 * TIDAK diterjemahkan karena tidak ada di kamus.
 */
(function () {
  'use strict';
  let lang = 'id';
  // bawaan bahasa Indonesia; bahasa Inggris hanya bila dipilih (disimpan di browser)
  try { lang = localStorage.getItem('msm-lang') || 'id'; } catch (_) {}
  if (lang !== 'en') lang = 'id';
  document.documentElement.lang = lang;

  const EN = {
    // ---- umum / navigasi ----
    'Dashboard': 'Dashboard', 'Router': 'Router', 'Pengaturan': 'Settings', 'Menu': 'Menu', 'Aksi': 'Actions',
    'Keluar': 'Sign out', 'Masuk': 'Sign in', 'Batal': 'Cancel', 'Simpan': 'Save', 'Hapus': 'Delete', 'Tambah': 'Add', 'Tutup': 'Close',
    'Memuat…': 'Loading…', 'Memuat OLT…': 'Loading OLT…', '← Kembali': '← Back', 'Semua': 'All', 'Kosongkan': 'Clear', 'Pilih semua': 'Select all',
    'Koneksi live ke server': 'Live connection to server', 'Ganti tema gelap/terang': 'Toggle dark/light theme',
    'Tampilkan/sembunyikan menu': 'Show/hide menu', 'Rentang waktu untuk semua grafik di halaman ini': 'Time range for all charts on this page',
    'Bahasa': 'Language', 'Akun': 'Account',
    'Lihat router': 'View routers', 'Lihat OLT': 'View OLTs', 'Tambah router': 'Add router', 'Tambah OLT': 'Add OLT',
    'Edit router': 'Edit router', 'Edit OLT': 'Edit OLT', 'Hapus router': 'Delete router', 'Hapus OLT': 'Delete OLT',
    'Atur interface': 'Configure interfaces', 'Tes koneksi': 'Test connection', 'Mengetes…': 'Testing…', '✔ Terhubung': '✔ Connected',
    'Semua online': 'All online', 'Halaman sebelumnya': 'Previous page', 'Pulihkan dari backup': 'Restore from backup', 'Pilih berkas…': 'Choose file…', 'Memeriksa backup': 'Checking backup', 'Memeriksa isi berkas…': 'Checking file contents…', 'Backup tidak bisa dipakai': 'Backup cannot be used', 'Pulihkan dari backup?': 'Restore from backup?', 'Berkas': 'File', 'Data terbaru': 'Newest data', 'Pulihkan sekarang': 'Restore now', 'Memulihkan…': 'Restoring…', 'Database diganti, aplikasi sedang dijalankan ulang.': 'Database replaced, the app is restarting.', 'Unggahan gagal': 'Upload failed', 'Koneksi terputus saat mengunggah.': 'Connection lost while uploading.', 'Berkas ini bukan database backup NOC Monitoring': 'This file is not a NOC Monitoring database backup', 'Berkas backup tidak ditemukan, unggah ulang': 'Backup file not found, upload again', 'Berkas terlalu besar': 'File too large', 'Tampilkan password': 'Show password', 'Sembunyikan password': 'Hide password', 'Halaman berikutnya': 'Next page', 'Semua router online': 'All routers online', 'Semua OLT online': 'All OLTs online', 'Semua WAN': 'All WAN', 'semua online': 'all online', 'Mati': 'Offline',
    'Update terakhir': 'Last update', 'Menunggu data…': 'Waiting for data…', 'Menunggu data router…': 'Waiting for router data…', 'Menunggu data OLT…': 'Waiting for OLT data…',
    'Router tidak ditemukan.': 'Router not found.', 'Sesi berakhir, silakan login ulang': 'Session expired, please sign in again',
    // ---- login & setup ----
    'Password': 'Password', 'Selamat datang': 'Welcome', 'Setup awal · buat password dashboard': 'Initial setup · create dashboard password',
    'Aplikasi baru dipasang dan belum punya password. Buat password untuk masuk ke dashboard. Password disimpan terenkripsi di database dan bisa diganti nanti di Pengaturan.':
      'The app was just installed and has no password yet. Create a password to sign in to the dashboard. It is stored encrypted in the database and can be changed later in Settings.',
    'Password baru': 'New password', 'Ulangi password': 'Repeat password', 'Minimal 8 karakter.': 'At least 8 characters.', 'Simpan & masuk': 'Save & sign in',
    // ---- kartu & ringkasan ----
    'ROUTER': 'ROUTER', 'OLT & ONU': 'OLT & ONU', 'Router online': 'Routers online', 'User aktif': 'Active users', 'Trafik WAN': 'WAN traffic',
    'CPU · RAM': 'CPU · RAM', 'CPU · Memori': 'CPU · Memory', 'ONU online': 'Online ONUs', 'ONU offline': 'Offline ONUs', 'Redaman buruk': 'Poor signal',
    'Trafik uplink': 'Uplink traffic', 'Rata-rata redaman': 'Average signal', 'Suhu OLT': 'OLT temperature', 'Suhu ONU tertinggi': 'Highest ONU temp',
    'Memori OLT': 'OLT memory', 'CPU OLT': 'OLT CPU', 'prosesor OLT': 'OLT processor', 'suhu perangkat OLT': 'OLT device temperature',
    'User PPPoE': 'PPPoE users', 'User Hotspot': 'Hotspot users', 'Pemakaian hari ini': 'Usage today', 'Uptime SLA': 'Uptime SLA',
    'sesi aktif': 'active sessions', 'perkiraan via queue': 'estimated via queue', 'perkiraan via queue hotspot': 'estimated via hotspot queue',
    'via interface PPPoE': 'via PPPoE interfaces', 'sejak 00:00': 'since 00:00', 'server → router': 'server → router', 'menghitung…': 'calculating…',
    'belum ada ONU': 'no ONUs yet', 'tidak ada': 'none', 'uplink belum terdeteksi': 'uplink not detected yet', 'WAN belum terdeteksi': 'WAN not detected yet',
    // ---- grafik ----
    'Network Traffic': 'Network Traffic', 'Statistik Trafik': 'Traffic Statistics', 'Gabungan WAN semua router': 'Combined WAN of all routers',
    'Total User Aktif': 'Total Active Users', 'PPPoE & hotspot semua router': 'PPPoE & hotspot on all routers', 'ONU Online': 'ONUs Online',
    'Gabungan semua OLT': 'All OLTs combined', 'Jumlah ONU online dari waktu ke waktu': 'Online ONUs over time', 'Sebaran Redaman': 'Signal Distribution',
    'Jumlah ONU per rentang Rx ONU (saat ini)': 'ONUs per ONU Rx range (now)', 'Online': 'Online', 'Redaman': 'Signal',
    'CPU & RAM': 'CPU & RAM', 'Penggunaan prosesor & memori (%)': 'Processor & memory usage (%)', 'CPU & Memori OLT': 'OLT CPU & Memory',
    'Penggunaan prosesor & memori OLT (%)': 'OLT processor & memory usage (%)', 'Prosesor, memori (%) & suhu OLT (°C)': 'OLT processor, memory (%) & temperature (°C)', 'Pemakaian Harian': 'Daily Usage', 'Total data WAN per hari': 'WAN data per day',
    'User Aktif': 'Active Users', 'Sesi PPPoE & hotspot': 'PPPoE & hotspot sessions', 'Ping': 'Ping', 'Trafik Uplink': 'Uplink Traffic',
    'Bandwidth interface': 'Interface bandwidth', 'Port uplink OLT': 'OLT uplink port',
    'Belum ada data pada rentang ini (data tersimpan tiap 1 menit)': 'No data in this range yet (data is stored every minute)',
    'Belum ada data pemakaian WAN': 'No WAN usage data yet',
    'Belum ada data redaman pada rentang ini (tersimpan tiap 5 menit, hanya saat ONU online)': 'No signal data in this range yet (stored every 5 minutes, only while the ONU is online)',
    'Belum ada data trafik pada rentang ini (tersimpan tiap 1 menit, hanya saat ONU online)': 'No traffic data in this range yet (stored every minute, only while the ONU is online)',
    'Download': 'Download', 'Upload': 'Upload', 'Total data': 'Total data', 'total data': 'total data', 'Komposisi data': 'Data split',
    'Puncak': 'Peak', 'Terendah': 'Lowest', 'Tertinggi': 'Highest', 'Rata-rata': 'Average', 'Sekarang': 'Now', 'Maks': 'Max', 'Min': 'Min', 'Loss': 'Loss',
    'CPU rata-rata': 'CPU avg', 'CPU maks': 'CPU max', 'RAM': 'RAM', 'Memori': 'Memory', 'Suhu maks': 'Max temp', 'Suhu rata-rata': 'Avg temp',
    'PPPoE': 'PPPoE', 'Hotspot': 'Hotspot', 'Total': 'Total', 'Latensi': 'Latency', 'Packet loss': 'Packet loss', 'Suhu': 'Temp.',
    'Hari ini ↓': 'Today ↓', 'Hari ini ↑': 'Today ↑', 'Rata-rata ↓': 'Average ↓', 'Rata-rata ↑': 'Average ↑', 'Baik': 'Good', 'Perlu cek': 'Check',
    'tidak ada data': 'no data', 'Realtime': 'Realtime',
    '1 jam': '1 hour', '6 jam': '6 hours', '12 jam': '12 hours', '24 jam': '24 hours', '7 hari': '7 days', '30 hari': '30 days', '1 tahun': '1 year',
    '1 tahun terakhir · per hari': 'last year · per day',
    // ---- daftar router / OLT ----
    'Daftar router': 'Routers', 'Klik router untuk melihat detail': 'Click a router to see details', 'Cari router…': 'Search routers…',
    'Daftar OLT': 'OLTs', 'Klik OLT untuk melihat ONU, redaman & trafik': 'Click an OLT to see ONUs, signal & traffic',
    'Ping · loss': 'Ping · loss', 'CPU': 'CPU', 'Uptime': 'Uptime', 'Offline': 'Offline', 'Timeout': 'Timeout', 'timeout': 'timeout',
    'ONU': 'ONU', 'Terburuk': 'Worst', 'OLT': 'OLT', 'No': 'No', 'Model': 'Model', 'Status': 'Status',
    'Belum ada router': 'No routers yet', 'Tambahkan router MikroTik pertama Anda untuk mulai memantau.': 'Add your first MikroTik router to start monitoring.',
    'Tidak ada router yang cocok.': 'No matching routers.', 'Belum ada OLT': 'No OLTs yet',
    'Tambahkan OLT C-Data Anda: cukup IP, port SNMP & community (read-only).': 'Add your C-Data OLT: just IP, SNMP port & community (read-only).',
    'Belum pernah online sejak ditambahkan': 'Never online since added', 'belum pernah': 'never', 'Terakhir terlihat': 'Last seen',
    // ---- detail router ----
    'MikroTik': 'MikroTik', 'Identity': 'Identity', 'Memory': 'Memory', 'Voltage': 'Voltage', 'Alamat SNMP router': 'Router SNMP address',
    'Interface': 'Interface', 'Tipe': 'Type', 'WAN': 'WAN', 'UPLINK': 'UPLINK', 'PON': 'PON',
    'Riwayat Kejadian': 'Event History', 'Router offline / online kembali & WAN berpindah': 'Router offline / back online & WAN changes',
    'Belum ada kejadian tercatat. Dicatat saat router offline, online kembali, atau WAN berpindah.': 'No events recorded yet. Recorded when a router goes offline, comes back online, or the WAN changes.',
    'Online kembali': 'Back online', 'WAN berpindah': 'WAN changed', 'Mendeteksi WAN dari default route…': 'Detecting WAN from the default route…',
    'Belum ada interface yang dipantau. Klik': 'No monitored interfaces yet. Click', 'untuk memilih.': 'to choose.',
    'Tidak ada interface dipantau': 'No monitored interfaces', 'Belum ada interface terdeteksi.': 'No interfaces detected yet.',
    // ---- detail OLT ----
    'Overview': 'Overview', 'Ringkasan': 'Overview', 'Info ONU': 'ONU Info', 'Running Info': 'Running Info', 'Status ONU': 'Running Info', 'Optical Info': 'Optical Info', 'Optik': 'Optical Info',
    'Alamat SNMP OLT': 'OLT SNMP address', 'Merek': 'Brand', 'Serial': 'Serial', 'Modul PON': 'PON module', 'Port belum terbaca': 'Ports not read yet',
    'Klik ONU untuk detail redaman, trafik & riwayat': 'Click an ONU for signal, traffic & history details',
    'Status, sebab & waktu offline terakhir, lama online': 'Status, last offline cause & time, online duration',
    'Jarak & nilai optik tiap ONU (dibaca tiap interval status)': 'Distance & optical values per ONU (read every status interval)',
    'Cari nama / SN / model…': 'Search name / SN / model…', 'Rx ONU': 'ONU Rx', 'Rx OLT': 'OLT Rx', 'Rx': 'Rx', 'Tx': 'Tx', 'Volt': 'Volt', 'Bias': 'Bias', 'Jarak': 'Distance',
    'Sebab terakhir': 'Last cause', 'Sebab offline': 'Offline cause', 'Waktu offline': 'Offline at', 'Waktu online': 'Online at', 'Lama online': 'Online for',
    'ONU putus & tersambung kembali': 'ONUs disconnected & reconnected', 'Tersambung kembali': 'Reconnected', 'Putus': 'Disconnected',
    'Belum ada kejadian tercatat. Kejadian dicatat saat ONU putus atau tersambung kembali.': 'No events recorded yet. Recorded when an ONU disconnects or reconnects.',
    'Belum ada data ONU.': 'No ONU data yet.', 'Tidak ada ONU yang cocok.': 'No matching ONUs.',
    'Dying gasp': 'Dying gasp', 'Dying gasp (listrik padam)': 'Dying gasp (power loss)', 'LOS (sinyal hilang)': 'LOS (signal lost)', 'Reboot': 'Reboot',
    // modal ONU
    'Rx di OLT': 'Rx at OLT', 'Tx ONU': 'ONU Tx', 'Tegangan': 'Voltage', 'Download saat ini': 'Current download', 'Upload saat ini': 'Current upload',
    'Online selama': 'Online for', 'Offline selama': 'Offline for', 'Versi HW / SW': 'HW / SW version', 'Sebab offline terakhir': 'Last offline cause',
    'Sejak': 'Since', 'Jarak terakhir': 'Last distance', 'Riwayat & pemakaian': 'History & usage', 'Kejadian': 'Events', 'Trafik': 'Traffic',
    '(tiap 5 menit)': '(every 5 minutes)', 'Belum ada kejadian untuk ONU ini.': 'No events for this ONU yet.',
    // ---- form router / OLT ----
    'IP router': 'Router IP',
    '203.0.113.10 atau 203.0.113.10:1161': '203.0.113.10 or 203.0.113.10:1161',
    'Port SNMP bawaan 161. Bila berbeda, tulis di belakang IP.': 'Default SNMP port is 161. If different, add it after the IP.',
    'Isi IP perangkat': 'Enter the device IP', 'Port tidak valid. Contoh penulisan: 203.0.113.10:1161': 'Invalid port. Example: 203.0.113.10:1161',
    'Nama (opsional)': 'Name (optional)', 'Aktifkan polling': 'Enable polling',
    'Kosongkan = otomatis dari identity router': 'Leave empty = taken from router identity', 'Kosongkan = otomatis dari nama/model OLT': 'Leave empty = taken from OLT name/model',
    'Pengaturan lanjutan (community / SNMP v3)': 'Advanced settings (community / SNMP v3)', 'Versi SNMP': 'SNMP version', 'Community': 'Community',
    'public (bawaan RouterOS)': 'public (RouterOS default)', 'Username (nama community v3)': 'Username (v3 community name)', 'Security level': 'Security level',
    'Auth protocol': 'Auth protocol', 'Auth password': 'Auth password', 'Privacy protocol': 'Privacy protocol', 'Privacy password': 'Privacy password',
    '(tidak diubah)': '(unchanged)', 'v2c (community)': 'v2c (community)', 'v3 (user + password)': 'v3 (user + password)',
    'IP OLT': 'OLT IP', 'Hapus router?': 'Delete router?', 'Hapus OLT?': 'Delete OLT?', 'beserta': 'along with', 'semua data riwayat': 'all history data',
    '(trafik, resource, user) akan dihapus permanen.': '(traffic, resources, users) will be permanently deleted.',
    '(ONU, redaman, trafik, kejadian) akan dihapus permanen.': '(ONUs, signal, traffic, events) will be permanently deleted.',
    // atur interface
    'Interface WAN': 'WAN interface', 'Interface dipantau': 'Monitored interfaces', 'Cari interface…': 'Search interfaces…',
    'Pilih interface yang ingin dipantau trafiknya. WAN selalu ikut dipantau.': 'Choose the interfaces whose traffic you want to monitor. The WAN is always monitored.',
    'Otomatis: bila WAN pindah (mis. ether2 → ether1), WAN ikut pindah dan langsung dipantau.': 'Automatic: if the WAN moves (e.g. ether2 → ether1), it follows and is monitored right away.',
    'WAN · otomatis dipantau': 'WAN · monitored automatically', 'Otomatis dari default route 0.0.0.0/0': 'Automatic from default route 0.0.0.0/0',
    // ---- pengaturan ----
    'Polling & koneksi': 'Polling & connection', 'Penyimpanan': 'Storage', 'Notifikasi': 'Notifications', 'Login & keamanan': 'Login & security',
    'Kembalikan bawaan': 'Restore defaults', 'Simpan pengaturan': 'Save settings',
    'Seberapa sering data router diambil, timeout SNMP & metode ping': 'How often router data is collected, SNMP timeout & ping method',
    'Interval polling OLT & batas warna redaman / suhu ONU': 'OLT polling interval & ONU signal / temperature color limits',
    'Lama riwayat disimpan & isi database': 'History retention & database contents', 'Lama sesi login & password dashboard': 'Login session length & dashboard password',
    'Kirim pemberitahuan ke Telegram (chat, grup, atau topik grup)': 'Send alerts to Telegram (chat, group, or group topic)',
    'Polling, koneksi SNMP, ping, penyimpanan data & login': 'Polling, SNMP connection, ping, data storage & login',
    'Polling SNMP': 'SNMP polling', 'Seberapa sering data diambil dari router. Berlaku langsung tanpa restart.': 'How often data is collected from routers. Applies immediately without restart.',
    'Interval polling trafik & resource': 'Traffic & resource polling interval',
    'Trafik interface, CPU, RAM, suhu, dll. Makin kecil makin "live", tapi beban router & jaringan naik.': 'Interface traffic, CPU, RAM, temperature, etc. Smaller is more "live", but increases router & network load.',
    'Interval hitung user & deteksi interface/WAN': 'User count & interface/WAN detection interval',
    'Hitung user PPPoE/hotspot, deteksi interface baru & WAN. Membaca seluruh daftar interface, jangan terlalu cepat di router dengan ribuan user.': 'Counts PPPoE/hotspot users, detects new interfaces & WAN. Reads the whole interface list; avoid going too fast on routers with thousands of users.',
    'Interval simpan ke database': 'Database save interval',
    'Rata-rata disimpan ke database tiap interval ini (resolusi grafik). 60 detik disarankan.': 'Averages are saved to the database every interval (chart resolution). 60 seconds recommended.',
    'Koneksi SNMP': 'SNMP connection', 'Naikkan timeout bila router lewat VPN/Starlink sering dianggap offline.': 'Raise the timeout if routers behind VPN/Starlink are often marked offline.',
    'Timeout SNMP': 'SNMP timeout', 'Waktu tunggu jawaban router per permintaan.': 'How long to wait for a router reply per request.',
    'Percobaan ulang SNMP': 'SNMP retries', 'Jumlah percobaan ulang bila tidak ada jawaban.': 'Number of retries when there is no reply.',
    'Router dipolling bersamaan': 'Routers polled at once', 'Jumlah minimal. Bila router lebih dari sekitar 30, otomatis dinaikkan supaya satu putaran selesai tepat waktu.': 'Minimum number. With more than about 30 routers it is raised automatically so each cycle finishes on time.',
    'Latensi & packet loss dari server ke tiap router.': 'Latency & packet loss from the server to each router.',
    'Ping kuning mulai': 'Ping warning from', 'Ping merah mulai': 'Ping critical from',
    'Latensi mulai nilai ini ditandai kuning (lambat).': 'Latency from this value is shown yellow (slow).',
    'Latensi mulai nilai ini ditandai merah. Packet loss atau timeout selalu merah.': 'Latency from this value is shown red. Packet loss or timeout is always red.',
    'Metode ping': 'Ping method', 'SNMP (tanpa ICMP)': 'SNMP (no ICMP)', 'ICMP (ping biasa)': 'ICMP (regular ping)',
    'SNMP: mengukur waktu balasan SNMP (UDP 161), tidak perlu membuka ICMP di firewall router; angkanya sedikit lebih tinggi (+1–2 ms) karena termasuk waktu proses SNMP. ICMP: ping biasa, perlu ICMP diizinkan dari IP server. Berlaku untuk router dengan "Cara ping: Otomatis"; router lewat port-forward (port SNMP selain 161) tetap memakai SNMP.':
      'SNMP: measures the SNMP reply time (UDP 161), no need to allow ICMP on the router firewall; slightly higher (+1–2 ms) because it includes SNMP processing. ICMP: regular ping, requires ICMP to be allowed from the server IP. Applies to routers with "Ping method: Automatic"; routers behind port forwarding (SNMP port other than 161) keep using SNMP.',
    'Polling OLT terpisah dari router. Batas warna redaman & suhu ONU di halaman OLT.': 'OLT polling is separate from routers. Color limits for ONU signal & temperature on the OLT page.',
    'Interval polling trafik OLT': 'OLT traffic polling interval',
    'Trafik port & trafik per ONU. Tidak perlu lebih cepat dari OLT memperbarui counternya (lihat keterangan di grafik Trafik uplink).': 'Port traffic & per-ONU traffic. No need to be faster than the OLT refreshes its counters (see the note on the Uplink traffic chart).',
    'Interval status & redaman ONU': 'ONU status & signal interval',
    'Status online/offline, redaman, suhu ONU. Makin kecil makin cepat ONU putus terdeteksi.': 'ONU online/offline status, signal, temperature. Smaller detects disconnected ONUs faster.',
    'Redaman ONU waspada': 'ONU signal warning', 'Rx ONU di bawah nilai ini ditandai kuning (waspada).': 'ONU Rx below this value is shown yellow (warning).',
    'Redaman ONU buruk': 'ONU signal poor', 'Rx ONU di bawah nilai ini ditandai merah (buruk) dan dihitung di "Redaman buruk".': 'ONU Rx below this value is shown red (poor) and counted in "Poor signal".',
    'Suhu ONU panas': 'ONU hot temperature', 'Suhu ONU di atas nilai ini ditandai merah.': 'ONU temperature above this value is shown red.',
    'Penyimpanan data': 'Data storage', 'Riwayat lebih lama dari batas ini dihapus otomatis tiap jam.': 'History older than this is deleted automatically every hour.',
    'Lama simpan riwayat': 'History retention',
    'Untuk grafik 1 jam – 30 hari (minimal 30 hari). Grafik 1 tahun memakai ringkasan harian yang disimpan 2 tahun.': 'For 1 hour – 30 day charts (at least 30 days). The 1 year chart uses daily summaries kept for 2 years.',
    'Ukuran database': 'Database size', 'Data tertua': 'Oldest data', 'Sampel trafik': 'Traffic samples', 'Sampel resource': 'Resource samples',
    'Backup database': 'Database backup', 'Unduh backup': 'Download backup',
    'Unduh salinan lengkap database (router, OLT, riwayat, pengaturan). Simpan di tempat aman: berisi community SNMP.': 'Download a full copy of the database (routers, OLTs, history, settings). Keep it safe: it contains SNMP communities.',
    'Login': 'Login', 'Lama sesi login': 'Login session length', 'Setelah waktu ini Anda perlu login ulang.': 'After this time you need to sign in again.',
    'Ganti password dashboard': 'Change dashboard password', 'Password untuk masuk ke dashboard ini.': 'Password to sign in to this dashboard.',
    'Password saat ini': 'Current password', 'Password baru (min. 8 karakter)': 'New password (min. 8 characters)', 'Simpan password': 'Save password',
    'Password tersimpan terenkripsi di database.': 'The password is stored encrypted in the database.',
    'Saat ini memakai DASHBOARD_PASSWORD dari file .env.': 'Currently using DASHBOARD_PASSWORD from the .env file.',
    'Mengganti password akan mengeluarkan sesi login di perangkat lain.': 'Changing the password signs out sessions on other devices.',
    'Saat ini memakai DASHBOARD_PASSWORD dari file .env. Mengganti password akan mengeluarkan sesi login di perangkat lain.': 'Currently using DASHBOARD_PASSWORD from the .env file. Changing the password signs out sessions on other devices.',
    'Password tersimpan terenkripsi di database. Mengganti password akan mengeluarkan sesi login di perangkat lain.': 'The password is stored encrypted in the database. Changing the password signs out sessions on other devices.',
    'detik': 'seconds', 'jam': 'hours', 'hari': 'days', 'kali': 'times', 'router': 'routers', 'ms': 'ms',
    // notifikasi
    'Telegram': 'Telegram', 'Pemberitahuan otomatis saat ada kejadian penting.': 'Automatic alerts when something important happens.',
    'Aktifkan notifikasi': 'Enable notifications', 'Matikan sementara tanpa menghapus pengaturan.': 'Temporarily turn off without deleting the settings.',
    'Token bot': 'Bot token', 'Chat ID (grup / pribadi)': 'Chat ID (group / private)', 'ID topik (opsional)': 'Topic ID (optional)',
    'kosongkan bila tanpa topik': 'leave empty if no topic', 'Alamat dashboard (opsional)': 'Dashboard URL (optional)',
    'Alamat dashboard dipakai untuk tautan "Buka di dashboard" di setiap pesan.': 'The dashboard URL is used for the "Open in dashboard" link in each message.',
    'Bahasa pesan': 'Message language',
    'Dianggap "banyak ONU putus" bila minimal': 'Count as "many ONUs down" from at least',
    'Bila sejumlah ONU putus dalam satu pembacaan status, dikirim': 'When this many ONUs go down in one status reading, send',
    'satu pesan ringkasan': 'one summary message',
    ', bukan satu pesan per ONU. Pada jumlah di bawahnya, ONU putus dikirim hanya bila "ONU putus (satu per satu)" dicentang.': ' instead of one message per ONU. Below that number, ONU outages are sent only if "ONU down (one by one)" is checked.',
    'Kirim tes': 'Send test', 'Cara menyiapkan': 'How to set up', 'Sekali saja, ±5 menit.': 'One time only, ±5 minutes.',
    'Router offline': 'Router offline', 'Router online kembali': 'Router back online', 'WAN berpindah interface': 'WAN changed interface',
    'OLT offline': 'OLT offline', 'OLT online kembali': 'OLT back online', 'Banyak ONU putus bersamaan': 'Many ONUs down at once',
    'ONU putus (satu per satu)': 'ONU down (one by one)', 'ONU tersambung kembali': 'ONU reconnected', 'Redaman ONU memburuk': 'ONU signal degraded',
    'Buat bot:': 'Create a bot:', 'di Telegram →': 'on Telegram →', '→ ikuti langkahnya. Salin': '→ follow the steps. Copy the', 'token': 'token',
    'yang diberikan.': 'it gives you.', 'Masukkan bot ke grup': 'Add the bot to the', 'tujuan. Bila grup memakai': 'target group. If the group uses',
    'Topik': 'Topics', ', bot cukup jadi anggota biasa (beri izin kirim pesan).': ', the bot only needs to be a regular member (allowed to send messages).',
    'Chat ID grup:': 'Group chat ID:', 'kirim pesan apa saja di grup, lalu buka': 'send any message in the group, then open',
    'di browser. Cari': 'in a browser. Look for', '. Angka itu (diawali': '. That number (starting with', ') adalah Chat ID. Untuk chat pribadi, kirim': ') is the Chat ID. For a private chat, send',
    'ke bot lalu cari id Anda dengan cara yang sama.': 'to the bot and find your id the same way.', 'ID topik': 'Topic ID',
    '(opsional): kirim pesan di dalam topik yang diinginkan, lalu di getUpdates cari': '(optional): send a message inside the desired topic, then in getUpdates look for',
    '. Atau klik kanan pesan di topik →': '. Or right-click a message in the topic →', ': tautan': ': the link', ', angka': ', the number',
    'adalah ID topik. Kosongkan untuk kirim ke topik umum / chat biasa.': 'is the topic ID. Leave empty to send to the general topic / a normal chat.',
    'Klik': 'Click', '. Bila pesan tes masuk, centang jenis notifikasi, aktifkan, lalu': '. If the test message arrives, tick the alert types, enable, then',
    'Notifikasi dikirim dari server ini, jadi server perlu bisa mengakses': 'Notifications are sent from this server, so it must be able to reach',
    // ---- toast & pesan server ----
    'Pengaturan disimpan & langsung berlaku': 'Settings saved & applied', 'Tidak ada perubahan': 'No changes', 'Pengaturan dikembalikan ke bawaan (.env)': 'Settings restored to defaults (.env)',
    'Password diganti': 'Password changed', 'Pengaturan interface disimpan': 'Interface settings saved', 'Pengaturan notifikasi disimpan': 'Notification settings saved',
    'Pesan tes terkirim. Cek Telegram Anda.': 'Test message sent. Check your Telegram.', 'Deteksi WAN otomatis dimatikan karena WAN dipilih manual': 'Automatic WAN detection turned off because the WAN was chosen manually',
    'Router disimpan': 'Router saved', 'OLT disimpan': 'OLT saved', 'Router ditambahkan': 'Router added', 'OLT ditambahkan': 'OLT added', 'Router dihapus': 'Router deleted', 'OLT dihapus': 'OLT deleted',
    'Password salah': 'Wrong password', 'Password saat ini salah': 'Current password is wrong', 'Password minimal 8 karakter': 'Password must be at least 8 characters',
    'Password baru minimal 8 karakter': 'New password must be at least 8 characters', 'Konfirmasi password tidak sama': 'Password confirmation does not match',
    'Password sudah dibuat. Silakan login.': 'A password already exists. Please sign in.', 'Password belum dibuat': 'No password created yet',
    'Terlalu banyak percobaan. Coba lagi 15 menit lagi.': 'Too many attempts. Try again in 15 minutes.', 'Belum login': 'Not signed in',
    'Batas ping merah harus lebih besar dari batas kuning': 'The red ping limit must be greater than the yellow limit',
    'Batas redaman buruk harus lebih rendah (lebih negatif) dari batas waspada': 'The poor signal limit must be lower (more negative) than the warning limit',
    'Interval hitung user tidak boleh lebih kecil dari interval polling': 'User count interval cannot be smaller than the polling interval',
    'Interval simpan tidak boleh lebih kecil dari interval polling': 'Save interval cannot be smaller than the polling interval',
    'Alamat dashboard harus diawali http:// atau https://': 'Dashboard URL must start with http:// or https://',
    'Chat ID harus angka (grup diawali -100…) atau @namakanal': 'Chat ID must be a number (groups start with -100…) or @channelname',
    'Format token bot tidak valid (contoh: 123456789:AAE…)': 'Invalid bot token format (example: 123456789:AAE…)', 'ID topik harus angka': 'Topic ID must be a number',
    'Isi token bot dan chat ID sebelum mengaktifkan notifikasi': 'Fill in the bot token and chat ID before enabling notifications',
    'Isi token bot dan chat ID terlebih dahulu': 'Fill in the bot token and chat ID first', 'Telegram tidak terjangkau (timeout)': 'Telegram unreachable (timeout)',
    'Interface WAN tidak valid': 'Invalid WAN interface', 'Interface tidak ditemukan': 'Interface not found', 'OLT tidak ditemukan': 'OLT not found', 'Router tidak ditemukan': 'Router not found',
    'Port tidak valid': 'Invalid port', 'Auth password minimal 8 karakter': 'Auth password must be at least 8 characters', 'Privacy password minimal 8 karakter': 'Privacy password must be at least 8 characters',
    'Username SNMPv3 wajib diisi': 'SNMPv3 username is required', 'host tidak valid': 'invalid host', 'perintah ping tidak ditemukan di server': 'ping command not found on the server',
    'Timeout: router tidak merespon SNMP': 'Timeout: router not responding to SNMP', 'Timeout: OLT tidak merespon SNMP': 'Timeout: OLT not responding to SNMP',
    'Timeout: cek IP, port, community & firewall': 'Timeout: check IP, port, community & firewall', 'Timeout: cek IP, port, community/kredensial & firewall': 'Timeout: check IP, port, community/credentials & firewall',
    'Alamat tidak bisa dijangkau dari server (cek VPN/routing).': 'Address not reachable from the server (check VPN/routing).',
    'OLT merespon, tetapi data sistem kosong': 'OLT responded, but system data is empty', 'Router merespon, tetapi data sistem kosong': 'Router responded, but system data is empty',
    'Perangkat merespon, tetapi data sistem kosong': 'Device responded, but system data is empty',

    // domain & HTTPS
    'Domain & HTTPS': 'Domain & HTTPS', 'Buka dashboard lewat domain sendiri dengan HTTPS': 'Open the dashboard on your own domain with HTTPS',
    'Buka dashboard lewat domain sendiri, bukan IP.': 'Open the dashboard on your own domain instead of an IP.',
    'Sebelum memasang': 'Before you start', 'Pemasangan berjalan otomatis di server, ±1–3 menit.': 'Setup runs automatically on the server, ±1–3 minutes.',
    'Status': 'Status', 'Belum dipasang': 'Not set up', 'Menunggu': 'Queued', 'Sedang memasang…': 'Setting up…', 'Aktif': 'Active', 'Sebagian': 'Partial', 'Gagal': 'Failed',
    'Nama domain': 'Domain name', "Email (untuk Let's Encrypt)": "Email (for Let's Encrypt)", 'Token API Cloudflare (opsional)': 'Cloudflare API token (optional)',
    'kosongkan bila port 80 terbuka': 'leave empty if port 80 is open', 'Log pemasangan': 'Setup log',
    'Pasang domain': 'Set up domain', 'Pasang ulang / ganti domain': 'Set up again / change domain', 'Pemasangan domain dimulai': 'Domain setup started',
    'Setelah berhasil, dashboard hanya bisa dibuka lewat': 'After it succeeds, the dashboard can only be opened at',
    '. Akses lewat IP:3000 ditutup demi keamanan.': '. Access via IP:3000 is closed for security.',
    'Menunggu pembantu domain…': 'Waiting for the domain helper…', 'Domain terpasang dengan HTTPS': 'Domain set up with HTTPS',
    'Domain terpasang, tetapi sertifikat HTTPS gagal dibuat': 'Domain set up, but the HTTPS certificate could not be created',
    'Pemasangan domain gagal (lihat log)': 'Domain setup failed (see log)', 'Server dimulai ulang…': 'Server restarting…',
    'Pembantu domain belum terpasang di server ini. Jalankan sekali di VPS:': 'The domain helper is not installed on this server yet. Run once on the VPS:',
    ', lalu muat ulang halaman ini.': ', then reload this page.', 'Nama domain tidak valid': 'Invalid domain name', 'Alamat email tidak valid': 'Invalid email address',
    'Format token API Cloudflare tidak valid': 'Invalid Cloudflare API token format', 'Pemasangan domain sedang berjalan': 'Domain setup is already running',
    'Nama domain tidak valid. Contoh: noc.domainanda.com': 'Invalid domain name. Example: noc.yourdomain.com',
    'Pembantu domain belum terpasang di server. Jalankan ulang: sudo bash install.sh': 'The domain helper is not installed on the server. Run again: sudo bash install.sh',
    'Alamat dashboard untuk tautan di pesan (opsional)': 'Dashboard URL for message links (optional)',
    'Di pengelola DNS domain (mis. Cloudflare), buat': 'In your domain DNS manager (e.g. Cloudflare), create an', 'record A': 'A record',
    ': nama mis.': ': name e.g.', 'IP VPS ini': 'this VPS IP', '. Di Cloudflare pilih': '. In Cloudflare choose', 'DNS only': 'DNS only', '(awan abu-abu).': '(grey cloud).',
    'Pastikan': 'Make sure', 'port 80 dan 443': 'ports 80 and 443', 'masuk ke VPS terbuka (firewall VPS & panel penyedia).': 'are open inbound on the VPS (VPS firewall & provider panel).',
    'Isi domain & email, klik': 'Fill in the domain & email, click', '. Server memasang nginx dan sertifikat HTTPS gratis Let\'s Encrypt (diperpanjang otomatis).': ". The server installs nginx and a free Let's Encrypt HTTPS certificate (renewed automatically).",
    'Setelah berhasil, dashboard dibuka lewat': 'After it succeeds, the dashboard is opened at', '. Akses lewat': '. Access via', 'ditutup.': 'is closed.',
    'Dipakai bila port 80 diblokir penyedia VPS, atau bila ingin memakai proxy Cloudflare (awan oranye). Sertifikat dibuat lewat DNS.': 'Used when the VPS provider blocks port 80, or to use the Cloudflare proxy (orange cloud). The certificate is issued via DNS.',
    'pilih zona domain Anda → buat, lalu salin tokennya.': 'choose your domain zone → create, then copy the token.',
    '→ pilih zona domain Anda → buat, lalu salin tokennya.': '→ choose your domain zone → create, then copy the token.', 'template': 'template',

    // ping per router
    'Pengaturan lanjutan (community / SNMP v3 / ping)': 'Advanced settings (community / SNMP v3 / ping)', 'Cara ping': 'Ping method',
    'Otomatis': 'Automatic', 'SNMP (lewat port SNMP)': 'SNMP (via the SNMP port)', 'Nonaktif': 'Off', 'Alamat ping (opsional)': 'Ping address (optional)',
    'kosongkan = alamat router': 'empty = router address',
    'Otomatis: router dengan port SNMP selain 161 (diteruskan lewat server VPN/NAT) di-ping lewat SNMP, karena ICMP ke alamat itu hanya sampai server VPN, bukan ke MikroTik. Isi': 'Automatic: routers with an SNMP port other than 161 (forwarded through a VPN/NAT server) are pinged via SNMP, because ICMP to that address only reaches the VPN server, not the MikroTik. Fill in',
    'Alamat ping': 'Ping address', 'bila MikroTik bisa di-ping langsung dari server di alamat lain (mis. IP VPN-nya).': 'if the MikroTik can be pinged directly from the server at another address (e.g. its VPN IP).',

    'Domain': 'Domain', 'Panel': 'Panel', 'Domain, sesi login & password dashboard': 'Domain, login session & dashboard password', 'Arahkan record A domain ke': 'Point the domain A record to', ', lalu isi di bawah. HTTPS dipasang otomatis oleh Caddy.': ', then enter it below. HTTPS is set up automatically.',
    'IP VPS ini': 'this VPS IP', 'Memasang…': 'Setting up…', 'Opsi lanjutan': 'Advanced options', 'Email (opsional)': 'Email (optional)',
    'untuk pemberitahuan sertifikat': 'for certificate notices', 'hanya bila port 80 diblokir': 'only if port 80 is blocked',
    'Fitur ini butuh pemasang terbaru di server. Jalankan sekali di VPS:': 'This feature needs the latest installer on the server. Run once on the VPS:',
    // ---- pencarian cepat, ekspor CSV & konfirmasi ----
    'Terputus…': 'Disconnected…', 'Koneksi terputus, menyambung ulang…': 'Disconnected, reconnecting…',
    'Cari cepat…': 'Quick search…', 'Pencarian cepat': 'Quick search', 'Pencarian cepat (Ctrl+K)': 'Quick search (Ctrl+K)',
    'Cari router, IP, OLT, atau nama/SN ONU…': 'Search routers, IPs, OLTs, or ONU name/SN…',
    '↑↓ pilih · Enter buka · Esc tutup': '↑↓ select · Enter open · Esc close',
    'Tidak ditemukan hasil yang cocok.': 'No matching results found.',
    'Ringkasan jaringan': 'Network overview', 'Daftar router MikroTik': 'MikroTik router list', 'Daftar OLT & ONU': 'OLT & ONU list',
    'Polling, notifikasi, backup, domain': 'Polling, notifications, backup, domain',
    'Ekspor CSV': 'Export CSV', 'Unduh daftar ONU sesuai filter sebagai CSV': 'Download filtered ONU list as CSV',
    'Tidak ada data ONU untuk diekspor': 'No ONU data to export',
    'Kembalikan pengaturan bawaan?': 'Restore default settings?',
    'Password dashboard, notifikasi Telegram, router, dan OLT tidak dihapus.': 'Dashboard password, Telegram notifications, routers, and OLTs are not deleted.',
    'Prosesor, memori (%) & suhu (°C)': 'Processor, memory (%) & temperature (°C)',
    'Sesi login': 'Login session', 'Durasi sesi login sebelum Anda diminta masuk ulang.': 'How long a login session stays active before signing in again.',
    'Simpan lama sesi': 'Save session length', 'Lama sesi login disimpan': 'Login session length saved',
    'Navigasi utama': 'Main navigation', 'Tutup menu': 'Close menu',
    'Cari OLT…': 'Search OLTs…', 'Tidak ada OLT yang cocok.': 'No matching OLTs.',
    'Pantau jaringan Anda secara realtime.': 'Monitor your network in real time.',
    'Satu dashboard terpadu untuk trafik, resource MikroTik, status & redaman optik ONU C-Data.': 'One unified dashboard for traffic, MikroTik resources, and C-Data ONU status & optical levels.',
    'Trafik & resource MikroTik (SNMP v2c / v3)': 'MikroTik traffic & resources (SNMP v2c / v3)',
    'Status, redaman optik & trafik ONU C-Data': 'C-Data ONU status, optical levels & traffic',
    'Notifikasi Telegram & riwayat hingga 1 tahun': 'Telegram alerts & up to 1-year history',
    'Siapkan panel monitoring Anda.': 'Set up your monitoring panel.',
    'Tiga langkah cepat untuk mulai memantau jaringan MikroTik dan OLT Anda secara realtime.': 'Three quick steps to start monitoring your MikroTik routers and OLTs in real time.',
    'Buat password admin': 'Create admin password', 'Terenkripsi scrypt di database lokal': 'Encrypted with scrypt in local database',
    'Tambah router & OLT': 'Add routers & OLTs', 'Cukup IP & SNMP read-only': 'Just IP & read-only SNMP',
    'Pantau realtime': 'Monitor live', 'Trafik, redaman ONU & notif Telegram': 'Traffic, ONU signal & Telegram alerts',
    'Masuk ke dashboard': 'Sign in to dashboard', 'Masukkan password dashboard untuk mengakses panel monitoring.': 'Enter the dashboard password to access the monitoring panel.',
    'Masukkan password…': 'Enter password…', 'Memproses…': 'Signing in…', 'Menyimpan…': 'Saving…',
    'Setup awal': 'Initial setup',
    'Identitas panel': 'Panel identity', 'Nama dan subjudul yang tampil di sidebar, halaman login, dan tab browser.': 'Name and subtitle shown in the sidebar, login page, and browser tab.',
    'Nama panel': 'Panel name', 'Subjudul (opsional)': 'Subtitle (optional)', 'Simpan nama panel': 'Save panel name', 'Nama panel disimpan': 'Panel name saved',
    'Password diganti. Sesi di perangkat lain telah dikeluarkan.': 'Password changed. Sessions on other devices have been signed out.',
    'Keluar dari dashboard?': 'Sign out of the dashboard?',
    'Anda perlu memasukkan password kembali untuk mengakses panel monitoring.': 'You will need to enter your password again to access the monitoring panel.',
    'Ganti password dashboard?': 'Change dashboard password?',
    'Password baru akan disimpan terenkripsi di database dan semua sesi login di perangkat lain akan otomatis keluar.': 'The new password will be stored encrypted in the database and all login sessions on other devices will be signed out.',
    'Ya, ganti password': 'Yes, change password',
    'Pasang domain & HTTPS?': 'Set up domain & HTTPS?',
    'Panel akan diarahkan ke': 'The panel will be served at',
    'melalui Caddy.': 'via Caddy.',
    'Pastikan record A domain sudah mengarah ke IP VPS ini (Cloudflare: DNS only).': 'Make sure the domain A record points to this VPS IP (Cloudflare: DNS only).',
    'Ya, pasang domain': 'Yes, set up domain',
    'Masukkan nama domain terlebih dahulu': 'Enter a domain name first',
    'Deteksi chat & topik': 'Auto-detect chat & topic',
    'Kirim 1 pesan ke bot (pribadi / grup / topik), lalu klik untuk isi otomatis.': 'Send 1 message to the bot (private / group / topic), then click to auto-fill.',
    'Belum ada pesan terbaru ke bot. Kirim /start (pribadi) atau pesan apa saja di grup/topik tujuan, lalu klik Deteksi lagi.': 'No recent messages found for this bot. Send /start (private) or any message in the target group/topic, then click Detect again.',
    'Pilih tujuan notifikasi:': 'Choose notification destination:',
    'Pribadi': 'Private', 'Grup': 'Group', 'Topik': 'Topic', 'Kanal': 'Channel',
    'Chat ID & ID topik terisi otomatis': 'Chat ID & topic ID filled automatically',
    'Chat ID terisi otomatis (tanpa topik)': 'Chat ID filled automatically (no topic)',
    'Chat ID & ID topik diambil dari tautan': 'Chat ID & topic ID extracted from link',
    'Chat ID diambil dari tautan': 'Chat ID extracted from link',
    'Isi token bot terlebih dahulu': 'Enter the bot token first',
    'Token bot ini sedang dipakai webhook aplikasi lain, sehingga deteksi otomatis tidak bisa dipakai. Isi Chat ID secara manual.': 'This bot token is currently used by another webhook, so auto-detect is unavailable. Enter the Chat ID manually.',
    'Nama panel wajib diisi': 'Panel name is required', 'Nama panel maksimal 48 karakter': 'Panel name must be at most 48 characters', 'Subjudul maksimal 64 karakter': 'Subtitle must be at most 64 characters',
    'Aplikasi baru dipasang dan belum punya password. Buat password untuk mengamankan dashboard Anda.': 'The app was just installed and has no password yet. Create one to secure your dashboard.',
    'Minimal 8 karakter': 'At least 8 characters', 'Ketik ulang password': 'Re-enter password', 'Konfirmasi password cocok': 'Passwords match',

    // ---- Dashboard: perlu perhatian & kejadian terbaru ----
    'Trafik jaringan': 'Network traffic', 'Trafik interface': 'Interface traffic', 'Total user aktif': 'Total active users', 'Statistik trafik': 'Traffic statistics',
    'Pemakaian harian': 'Daily usage', 'Riwayat kejadian': 'Event history', 'CPU & memori OLT': 'OLT CPU & memory', 'Sebaran redaman': 'Signal distribution',
    'Menunggu data realtime…': 'Waiting for realtime data…', 'belum pernah online': 'never online', 'Perlu perhatian': 'Needs attention', 'Kejadian terbaru': 'Latest events',
    'Semua perangkat normal': 'All devices are fine', 'Tidak ada router, OLT, atau ONU yang bermasalah.': 'No router, OLT, or ONU has a problem.',
    'Belum ada perangkat': 'No devices yet', 'Tambahkan router atau OLT untuk mulai memantau.': 'Add a router or OLT to start monitoring.',
    'Belum ada kejadian tercatat.': 'No events recorded yet.', 'belum ada router': 'no routers yet', 'sebab tidak diketahui': 'cause unknown',
    'Belum ada kejadian tercatat. Kejadian dicatat saat OLT atau ONU putus dan tersambung kembali.': 'No events recorded yet. Recorded when an OLT or ONU disconnects and reconnects.',
    // ---- koneksi putus & gagal muat ----
    'Koneksi ke server terputus.': 'Connection to the server is lost.', 'Coba sekarang': 'Try now', 'Terputus': 'Disconnected',
    'Data tidak bisa dimuat': 'Data could not be loaded', 'Coba lagi': 'Try again', 'Dashboard belum bisa dibuka': 'The dashboard cannot be opened yet',
    'Dicoba lagi otomatis tiap 5 detik.': 'Retrying automatically every 5 seconds.',
    'Server tidak menjawab. Periksa koneksi atau apakah aplikasi sedang berjalan.': 'The server is not responding. Check the connection or whether the app is running.',
    'Grafik gagal dimuat. Dicoba lagi otomatis.': 'The chart could not be loaded. Retrying automatically.', 'Mungkin sudah dihapus.': 'It may have been deleted.',
    'Isian belum disimpan. Klik Batal untuk membuangnya.': 'Your changes are not saved. Click Cancel to discard them.',
    // ---- daftar: urutan & label nilai ----
    'Urutkan': 'Sort by', 'Urutan bawaan': 'Default order', 'naik': 'ascending', 'turun': 'descending',
    'Rx ONU (dBm)': 'ONU Rx (dBm)', 'Tx ONU (dBm)': 'ONU Tx (dBm)', 'Rx OLT (dBm)': 'OLT Rx (dBm)', 'Suhu (°C)': 'Temp. (°C)', 'Jarak (m)': 'Distance (m)',
    'ONU tidak terpantau selama OLT offline': 'ONUs are not monitored while the OLT is offline', 'Tidak terpantau': 'Not monitored',
    // ---- halaman perangkat ----
    'Perangkat': 'Device', 'Nama perangkat': 'Device name', 'Lama offline': 'Offline for', 'Waspada': 'Warning', 'Buruk': 'Poor',
    '↓ Masuk (Rx)': '↓ In (Rx)', '↑ Keluar (Tx)': '↑ Out (Tx)', 'Masuk (Rx)': 'In (Rx)', 'Keluar (Tx)': 'Out (Tx)',
    'Hari ini': 'Today', 'Saat ini': 'Now', 'Rata-rata per hari': 'Average per day', 'Router offline.': 'Router offline.', 'OLT offline.': 'OLT offline.',
    'Angka yang redup adalah data terakhir sebelum offline.': 'Greyed-out values are the last data before it went offline.',
    'Angka di bawah adalah data terakhir sebelum offline.': 'The values below are the last data before it went offline.',
    'Polling dimatikan, jadi angka di halaman ini adalah data terakhir.': 'Polling is turned off, so the values on this page are the last data.',
    'Memuat daftar ONU…': 'Loading ONU list…',
    // ---- pengaturan ----
    'kosongkan = tetap': 'leave empty = unchanged',
    'Isi 30 atau lebih agar grafik 30 hari penuh. Grafik 1 tahun memakai ringkasan harian yang disimpan 2 tahun.': 'Enter 30 or more to fill the 30 day chart. The 1 year chart uses daily summaries kept for 2 years.',
    'RX Power ONU di bawah nilai ini ditandai kuning (waspada).': 'ONU RX Power below this value is shown yellow (warning).',
    'RX Power ONU di bawah nilai ini ditandai merah (buruk) dan dihitung di "Redaman buruk".': 'ONU RX Power below this value is shown red (poor) and counted in "Poor signal".',
    'Hapus riwayat lama?': 'Delete old history?', 'Riwayat': 'History from', 'sampai': 'to', 'Hapus & simpan': 'Delete & save',
    'Data yang dihapus tidak bisa dikembalikan. Unduh backup dulu bila masih diperlukan.': 'Deleted data cannot be recovered. Download a backup first if you still need it.',
    'Semua pengaturan polling, batas warna ping, batas redaman/suhu OLT, lama simpan riwayat, dan lama sesi akan dikembalikan ke nilai bawaan.':
      'All polling settings, ping color limits, OLT signal/temperature limits, history retention, and session length will be restored to their default values.',
    'Ganti seluruh isi database dengan berkas backup (.db). Database sekarang disimpan dulu sebagai': 'Replace the whole database with a backup file (.db). The current database is first saved as',
    'Seluruh isi database sekarang (router, OLT, riwayat, pengaturan)': 'The whole current database (routers, OLTs, history, settings) is',
    'diganti': 'replaced', 'dengan isi backup ini. Database sekarang disimpan sebagai': 'with the contents of this backup. The current database is saved as',
    'Aplikasi dijalankan ulang (±10 detik), lalu Anda perlu login lagi.': 'The app restarts (±10 seconds), then you need to sign in again.',
    'Aplikasi dijalankan ulang (±10 detik), lalu Anda perlu login lagi dengan': 'The app restarts (±10 seconds), then you need to sign in again with', 'password yang ada di backup': 'the password stored in the backup',
    'Aplikasi belum menyala lagi. Jalankan lagi di server (npm start), atau di VPS cek: sudo systemctl status noc-monitoring': 'The app has not started again yet. Start it on the server (npm start), or on a VPS check: sudo systemctl status noc-monitoring',
    // ---- Starlink ----
    'Pandangan bersih': 'Clear view', 'Ada halangan': 'Some obstruction', 'langit terhalang': 'of sky obstructed', 'Tidak dilewati satelit': 'Not used by satellites',
    'Daftar Starlink': 'Starlink list', 'Cari Starlink…': 'Search Starlink…', 'Belum ada Starlink': 'No Starlink yet', 'Tambahkan antena untuk mulai memantau.': 'Add a dish to start monitoring.', 'Tidak ada Starlink yang cocok.': 'No matching Starlink.',
    'Port bawaan 9200. Bila berbeda, tulis di belakang IP.': 'Default port is 9200. If different, write it after the IP.', '192.168.100.1 atau 10.10.10.2:9201': '192.168.100.1 or 10.10.10.2:9201',
    'termasuk angka awal': 'includes starting value',
    'Lihat Starlink': 'View Starlink',
    'Tambah Starlink': 'Add Starlink',
    'Edit Starlink': 'Edit Starlink',
    'Hapus Starlink': 'Delete Starlink',
    'Hapus Starlink?': 'Delete Starlink?',
    'Reboot antena': 'Reboot dish',
    'Reboot antena Starlink?': 'Reboot the Starlink dish?',
    'Reboot sekarang': 'Reboot now',
    'Internet semua pengguna di jaringan ini akan putus beberapa menit sampai antena tersambung lagi.': 'Internet for everyone on this network will drop for a few minutes until the dish reconnects.',
    'Semua data riwayatnya akan dihapus permanen.': 'All of its history will be permanently deleted.',
    'Antena menerima perintah reboot': 'The dish accepted the reboot command',
    'Perintah dikirim, tetapi antena belum mengonfirmasi. Pantau statusnya.': 'Command sent, but the dish has not confirmed it. Watch its status.',
    'Starlink dihapus': 'Starlink deleted',
    'Starlink disimpan': 'Starlink saved',
    'Starlink ditambahkan': 'Starlink added',
    'Starlink tidak ditemukan.': 'Starlink not found.',
    'Starlink tidak ditemukan': 'Starlink not found',
    'Baru saja di-reboot. Tunggu beberapa menit.': 'Just rebooted. Wait a few minutes.',
    'Antena tidak terhubung, perintah tidak dikirim': 'Dish not connected, command not sent',
    'Layanan nonaktif': 'Service disabled',
    'Layanan nonaktif.': 'Service disabled.',
    'Tidak stabil': 'Unstable',
    'Terputus dari satelit.': 'Disconnected from satellites.',
    'Antena': 'Dish',
    'Trafik terpakai': 'Traffic in use',
    'sedang terpakai': 'in use now',
    'bukan kecepatan maksimal': 'not the maximum speed',
    'Pemakaian siklus ini': 'Usage this cycle',
    'Siklus ini': 'This cycle',
    'Daya listrik': 'Power draw',
    'Daya': 'Power',
    'Halangan pandangan': 'Obstructions',
    'Terbuka': 'Clear',
    'Terhalang': 'Obstructed',
    'Belum terpetakan': 'Not mapped yet',
    'Sedang terhalang': 'Currently obstructed',
    'Saat ini tidak terhalang': 'Not obstructed right now',
    'saat ini': 'right now',
    'antena → jaringan Starlink': 'dish → Starlink network',
    'Menyala': 'Powered on',
    'Port LAN': 'LAN port',
    'Sinyal': 'Signal',
    'Lemah': 'Weak',
    'Normal': 'Normal',
    'Satelit GPS': 'GPS satellites',
    'Terkunci': 'Locked',
    'Belum terkunci': 'Not locked',
    'Dimatikan': 'Turned off',
    'Arah / elevasi': 'Azimuth / elevation',
    'Kemiringan': 'Tilt',
    'Belum ada data pemakaian': 'No usage data yet',
    'Realtime · 15 menit terakhir': 'Realtime · last 15 minutes',
    'Antena offline': 'Dish offline',
    'Antena online kembali': 'Dish back online',
    'Putus dari satelit': 'Lost satellite connection',
    'Reboot dari dashboard': 'Rebooted from dashboard',
    'belum dikonfirmasi antena': 'not confirmed by the dish',
    'Alamat antena': 'Dish address',
    'Tanggal mulai siklus': 'Cycle start day',
    'Pemakaian saat ini (GB)': 'Current usage (GB)',
    'opsional': 'optional',
    'Aktifkan pemantauan': 'Enable monitoring',
    'Packet loss tinggi': 'High packet loss',
    'Tidak ada perangkat yang bermasalah.': 'No devices have problems.',
    'Peta halangan antena': 'Dish obstruction map',
    'Salin tanggal siklus dan total pemakaian dari aplikasi Starlink. Selanjutnya dihitung otomatis dan mulai dari nol tiap siklus baru.': 'Copy the cycle day and total usage from the Starlink app. After that it is counted automatically and restarts from zero each cycle.',
    'Server ini di luar jaringan Starlink (VPS)': 'This server is outside the Starlink network (VPS)',
    'Isi alamat antena dengan IP tunnel MikroTik, lalu tempel ini di Terminal MikroTik. Ganti NAMA-TUNNEL dengan interface tunnel ke server.': 'Set the dish address to the MikroTik tunnel IP, then paste this into the MikroTik Terminal. Replace NAMA-TUNNEL with the tunnel interface to this server.',
    'Starlink offline / putus': 'Starlink offline / disconnected',
    'Starlink tersambung kembali': 'Starlink reconnected',
    'Peringatan antena Starlink': 'Starlink dish alerts',
    'Antena Starlink': 'Starlink dish',
    'Antena tidak menjawab': 'Dish is not responding',
    'Koneksi ke antena terputus': 'Connection to the dish was lost',
    'Alamat antena tidak ditemukan': 'Dish address not found',
    'Model antena ini tidak menyediakan peta halangan': 'This dish model does not provide an obstruction map',
    'Peta belum tersedia': 'Map not available yet',
    'Tanggal mulai siklus harus 1–31': 'Cycle start day must be 1–31',
    'Pemakaian harus angka dalam GB': 'Usage must be a number in GB',
    'Tidak diketahui': 'Unknown',
    'Antena sedang menyala': 'Dish is starting up',
    'Antena dilipat': 'Dish is stowed',
    'Mati karena kepanasan': 'Shut down due to overheating',
    'Tidak dapat jadwal satelit': 'No satellite schedule',
    'Tidak ada satelit': 'No satellites',
    'Tidak ada sinyal turun': 'No downlink signal',
    'Jaringan Starlink tidak membalas ping': 'Starlink network not answering pings',
    'Motor antena bergerak': 'Dish motors moving',
    'Tes kabel': 'Cable test',
    'Mode tidur': 'Sleep mode',
    'Mencari satelit': 'Searching for satellites',
    'Pemancar dimatikan': 'Transmitter off',
    'Tidak ada akun aktif': 'No active account',
    'Terlalu jauh dari alamat layanan': 'Too far from service address',
    'Berada di laut': 'In the ocean',
    'Negara diblokir': 'Blocked country',
    'Kuota habis': 'Data quota used up',
    'Sel dinonaktifkan': 'Cell disabled',
    'Roaming dibatasi': 'Roaming restricted',
    'Lokasi tidak diketahui': 'Unknown location',
    'Akun dinonaktifkan': 'Account disabled',
    'Versi tidak didukung': 'Unsupported version',
    'Bergerak terlalu cepat': 'Moving too fast',
    'Pembatasan jalur penerbangan': 'Aviation flyover limits',
    'Area diblokir': 'Blocked area',
    'Di luar wilayah layanan': 'Outside service region',
    'Sudah terbaru': 'Up to date',
    'Mengunduh': 'Downloading',
    'Memeriksa': 'Checking',
    'Memasang': 'Installing',
    'Menunggu restart': 'Waiting for restart',
    'Dinonaktifkan': 'Disabled',
    'Antena kepanasan, kecepatan diturunkan': 'Dish overheating, speed reduced',
    'Adaptor daya kepanasan': 'Power supply overheating',
    'Motor antena macet': 'Dish motor stuck',
    'Air terdeteksi di antena': 'Water detected in the dish',
    'Air terdeteksi di router Starlink': 'Water detected in the Starlink router',
    'Port LAN lambat, periksa kabel': 'Slow LAN port, check the cable',
    'Port LAN hanya 100 Mbps, periksa kabel': 'LAN port only 100 Mbps, check the cable',
    'Tiang antena tidak tegak': 'Dish mast is not vertical',
    'Lokasi tidak sesuai alamat layanan': 'Location does not match service address',
    'Sinyal lebih lemah dari perkiraan': 'Signal weaker than expected',
    'Arus motor rendah': 'Low motor current',
    'Update siap dipasang saat antena restart': 'Update will install when the dish restarts',
    'Pemanas salju aktif': 'Snow heater on',
    'Mode hemat daya aktif': 'Power saving on',
    'Kabel LAN tidak tersambung': 'LAN cable not connected',
    'Sinyal terus-menerus lemah': 'Signal persistently weak',
    'Antena sedang dilipat': 'Dish is being stowed',
    'Download dibatasi kebijakan paket': 'Download limited by plan policy',
    'Upload dibatasi kebijakan paket': 'Upload limited by plan policy',
    'Download dibatasi pengaturan sendiri': 'Download limited by your own setting',
    'Upload dibatasi pengaturan sendiri': 'Upload limited by your own setting',
    'Download kuota terlewati': 'Download over quota',
    'Upload kuota terlewati': 'Upload over quota',
    'Download dibatasi ke kecepatan rendah': 'Download limited to low speed',
    'Upload dibatasi ke kecepatan rendah': 'Upload limited to low speed',
  };

  const MON_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const UNIT = { detik: ['second', 'seconds'], menit: ['minute', 'minutes'], jam: ['hour', 'hours'], hari: ['day', 'days'] };
  const u = (n, w) => `${n} ${Number(n) === 1 ? UNIT[w][0] : UNIT[w][1]}`;

  // pola untuk teks yang berisi angka / nama (urutan penting)
  const many = (n, w) => `${n} ${w}${n === '1' ? '' : 's'}`;
  const RULES = [
    [/^(\S+) ONU tidak terpantau$/, (m, n) => `${many(n, 'ONU')} not monitored`],
    [/^(\S+) ONU offline$/, (m, n) => `${many(n, 'ONU')} offline`],
    [/^(\S+) ONU redaman buruk$/, (m, n) => `${many(n, 'ONU')} with poor signal`],
    [/^Angka di layar berhenti sejak (\S+)\. Menyambung ulang otomatis…$/, (m, t) => `Values on screen stopped updating at ${t}. Reconnecting automatically…`],
    [/^Server menjawab dengan kesalahan \(HTTP (\d+)\)$/, (m, n) => `The server returned an error (HTTP ${n})`],
    [/^Telegram tidak terjangkau \((.+)\)$/, (m, r) => `Telegram unreachable (${r})`],
    [/^menyala (.+)$/, (m, t) => `powered on ${t}`],
    [/^sejak (\d+ \S+) · termasuk angka awal$/, (m, t) => `since ${t} · includes starting value`],
    [/^sejak (\d+ \S+)$/, (m, t) => `since ${t}`],
    [/^tercatat (\d+ \S+)$/, (m, t) => `recorded from ${t}`],
    [/^(\S+) kali restart$/, (m, n) => `restarted ${n} times`],
    [/^([\d.,]+) detik$/, (m, n) => `${n} sec`],
    [/^Antena tidak terjangkau \((\w+)\)$/, (m, c) => `Dish unreachable (${c})`],
    [/^Antena menolak perintah reboot \(kode (\d+)\)$/, (m, c) => `The dish refused the reboot command (code ${c})`],
    [/^Starlink ini tidak dipantau\.$/, () => 'This Starlink is not monitored.'],
    [/^(Router|OLT|Starlink) offline sejak (.+)$/, (m, a, b) => `${a} offline since ${b}`],
    [/^(Router|OLT) ini tidak dipantau\.$/, (m, a) => `This ${a === 'OLT' ? 'OLT' : 'router'} is not monitored.`],
    [/^dari (\d+) hari data$/, (m, n) => `from ${n} day${n === '1' ? '' : 's'} of data`],
    [/^baru (\d+) jam data$/, (m, n) => `only ${n} h of data`],
    [/^\((\d+) (jam|hari)\) akan dihapus permanen\.$/, (m, n, w) => `(${u(n, w)}) will be permanently deleted.`],
    [/^Total (\d+) (jam|hari)$/, (m, n, w) => `Total ${u(n, w)}`],
    [/^tersimpan \((.+)\)$/, (m, r) => `saved (${r})`],
    [/^(\S+) pesan menunggu dikirim$/, (m, n) => `${many(n, 'message')} waiting to be sent`],
    [/^(\S+) pesan sejak server menyala$/, (m, n) => `${many(n, 'message')} since the server started`],
    [/^Terakhir terkirim (.+)$/, (m, r) => `Last sent ${r}`],
    [/^Pengiriman terakhir gagal: (.+)$/, (m, r) => `Last delivery failed: ${T(r)}`],
    [/^(\d{1,2}) (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des)\b(.*)$/, (m, d, mo, rest) => `${d} ${MON_EN[MON_ID.indexOf(mo)]}${rest}`],
    [/^(\d+) (detik|menit|jam|hari) terakhir$/, (m, n, w) => `last ${u(n, w)}`],
    [/^(\d+) (detik|menit|jam|hari) lalu$/, (m, n, w) => `${u(n, w)} ago`],
    [/^(\d+) (detik|menit|jam|hari)$/, (m, n, w) => u(n, w)],
    [/^(\d+) jam (.+)$/, (m, n, r) => `${n} h ${r}`],
    [/^Realtime · 30 menit terakhir$/, () => 'Realtime · last 30 minutes'],
    [/^(\d+) router dipantau$/, (m, n) => `${n} router${n === '1' ? '' : 's'} monitored`],
    [/^(\d+) router$/, (m, n) => `${n} router${n === '1' ? '' : 's'}`],
    [/^gabungan (\d+) (WAN|OLT)$/, (m, n, w) => `${n} ${w} combined`],
    [/^gabungan (\d+) ONU online$/, (m, n) => `${n} online ONUs combined`],
    [/^dari (\S+) ONU online$/, (m, n) => `from ${n} online ONUs`],
    [/^dari (\S+) ONU yang terbaca$/, (m, n) => `from ${n} ONUs with a reading`],
    [/^Mengunggah… (\d+)%$/, (m, n) => `Uploading… ${n}%`],
    [/^Halaman (\d+)$/, (m, n) => `Page ${n}`],
    [/^(\d+)–(\d+) dari (\d+)$/, (m, a, b, n) => `${a}–${b} of ${n}`],
    [/^Update terakhir (.+)$/, (m, t) => `Last update ${t}`],
    [/^terpakai (\S+)$/, (m, p) => `${p} used`],
    [/^kapasitas (.+)$/, (m, p) => `capacity ${p}`],
    [/^terburuk (.+)$/, (m, r) => `worst ${r}`],
    [/^tertinggi (.+)$/, (m, r) => `highest ${r}`],
    [/^suhu (.+)$/, (m, r) => `temp ${r}`],
    [/^total (.+)$/, (m, r) => `total ${r}`],
    [/^Total download (.+)$/, (m, r) => `Total download ${T(r)}`],
    [/^Total upload (.+)$/, (m, r) => `Total upload ${T(r)}`],
    [/^Rata-rata (.+)$/, (m, r) => `Average ${r}`],
    [/^sejak (.+)$/, (m, r) => `since ${r}`],
    [/^Sejak (.+)$/, (m, r) => `Since ${T(r)}`],
    [/^Offline sejak (.+)$/, (m, r) => `Offline since ${r}`],
    [/^Bawaan: (.+)$/, (m, r) => `Default: ${T(r)}`],
    [/^Bawaan (.+)$/, (m, r) => `Default ${r}`],
    [/^\+(\d+) waspada$/, (m, n) => `+${n} warning`],
    [/^(\d+) offline$/, (m, n) => `${n} offline`],
    [/^offline: (.+)$/, (m, r) => `offline: ${r}`],
    [/^(\d+) ONU putus bersamaan$/, (m, n) => `${n} ONUs down at once`],
    [/^Atur interface$/, () => 'Configure interfaces'],
    [/^counter OLT diperbarui ±(\d+) detik$/, (m, n) => `OLT counters refresh every ±${n} s`],
    [/^(\S+) atau (\S+)$/, (m, a, b) => `${a} or ${b}`],
    [/^WAN otomatis dari default route 0\.0\.0\.0\/0: (.+)$/, (m, r) => `WAN auto-detected from default route 0.0.0.0/0: ${r}`],
    [/^WAN manual: (.+)$/, (m, r) => `Manual WAN: ${r === 'belum dipilih' ? 'not selected' : r}`],
    [/^WAN: (.+) \(terakhir terdeteksi\)$/, (m, r) => `WAN: ${r} (last detected)`],
    [/^default route belum terbaca$/, () => 'default route not read yet'],
    [/^Otomatis dari default route 0\.0\.0\.0\/0 \(sekarang: (.+)\)$/, (m, r) => `Automatic from default route 0.0.0.0/0 (now: ${r})`],
    [/^Terakhir terlihat (.+)$/, (m, r) => `Last seen ${r}`],
    [/^(.+) harus angka bulat (.+)$/, (m, a, b) => `${T(a)} must be a whole number ${b}`],
    [/^Alamat "(.+)" tidak valid\. Contoh: (.+)$/, (m, a, b) => `Address "${a}" is invalid. Example: ${b}`],
    [/^Gagal mengirim: (.+)$/, (m, r) => `Failed to send: ${T(r)}`],
    [/^Alamat ping "(.+)" tidak valid$/, (m, r) => `Ping address "${r}" is invalid`],
    [/^Memasang domain (.+)…$/, (m, r) => `Setting up domain ${r}…`],
    [/^Domain aktif\. Membuka (.+)…$/, (m, r) => `Domain active. Opening ${r}…`],
    [/^(\d+) hasil$/, (m, n) => `${n} result${n === '1' ? '' : 's'}`],
    [/^(\S+) ONU diekspor ke CSV$/, (m, n) => `${n} ONUs exported to CSV`],
  ];

  const cache = new Map();
  function T1(s) {
    if (Object.prototype.hasOwnProperty.call(EN, s)) return EN[s];
    for (const [re, fn] of RULES) {
      const m = s.match(re);
      if (m) return fn(...m);
    }
    return null;
  }
  /** terjemahkan satu teks; null bila tidak dikenal (biarkan apa adanya) */
  function tr(s) {
    if (lang !== 'en' || !s) return null;
    const t = s.replace(/\s+/g, ' ').trim();
    if (!t || !/[a-z]/i.test(t)) return null;
    if (cache.has(t)) return cache.get(t);
    let out = Object.prototype.hasOwnProperty.call(EN, t) ? EN[t] : null;
    if (out === null && t.includes(' · ')) {
      // "ether2-lan · Realtime · 30 menit terakhir" -> terjemahkan per bagian
      const parts = t.split(' · ');
      const tp = parts.map((p) => T1(p));
      if (tp.some((x) => x !== null)) out = parts.map((p, i) => (tp[i] !== null ? tp[i] : p)).join(' · ');
    }
    if (out === null) out = T1(t);
    if (cache.size > 5000) cache.clear();
    cache.set(t, out);
    return out;
  }
  function T(s) {
    const r = tr(s);
    return r === null ? s : r;
  }

  // ---- terjemahkan DOM ----
  const ATTRS = ['placeholder', 'title', 'aria-label', 'data-l']; // data-l: label nilai di tampilan kartu (HP)
  function fixText(n) {
    const v = n.nodeValue;
    if (!v || !/[a-z]/i.test(v)) return;
    const r = tr(v);
    if (r === null) return;
    const lead = v.match(/^\s*/)[0], trail = v.match(/\s*$/)[0];
    const nv = lead + r + trail;
    if (nv !== v) n.nodeValue = nv;
  }
  function fixEl(el) {
    for (const a of ATTRS) {
      const v = el.getAttribute && el.getAttribute(a);
      if (v) { const r = tr(v); if (r !== null && r !== v) el.setAttribute(a, r); }
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return fixText(root);
    if (root.nodeType !== 1) return;
    if (root.closest && root.closest('script,style,svg,[data-notr]')) return;
    fixEl(root);
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
      acceptNode: (n) => (n.nodeType === 1 && (n.tagName === 'SCRIPT' || n.tagName === 'STYLE' || n.tagName === 'svg' || n.hasAttribute('data-notr')) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
    });
    let n;
    while ((n = w.nextNode())) (n.nodeType === 3 ? fixText(n) : fixEl(n));
  }
  let obs = null;
  function ensureObserver() {
    if (obs || !document.body) return;
    obs = new MutationObserver((muts) => {
      if (lang !== 'en') return;
      for (const m of muts) {
        if (m.type === 'characterData') fixText(m.target);
        else if (m.type === 'attributes') fixEl(m.target);
        else m.addedNodes.forEach(walk);
      }
    });
    obs.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function stopObserver() {
    if (obs) { obs.disconnect(); obs = null; }
  }
  function apply(root = document.body) {
    if (lang !== 'en' || !root) return;
    walk(root);
  }
  function start() {
    if (lang !== 'en') return;
    walk(document.body);
    ensureObserver();
  }
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);

  const listeners = [];
  const api = {
    lang,
    locale: lang === 'en' ? 'en-GB' : 'id-ID',
    months: lang === 'en' ? MON_EN : MON_ID,
    T,
    apply,
    onChange(fn) { if (typeof fn === 'function') listeners.push(fn); },
    set(l) {
      const next = l === 'en' ? 'en' : 'id';
      if (next === lang) return;
      lang = next;
      try { localStorage.setItem('msm-lang', lang); } catch (_) {}
      document.documentElement.lang = lang;
      cache.clear();
      api.lang = lang;
      api.locale = lang === 'en' ? 'en-GB' : 'id-ID';
      api.months = lang === 'en' ? MON_EN : MON_ID;
      if (lang === 'en') ensureObserver();
      else stopObserver();
      if (listeners.length) listeners.forEach((fn) => { try { fn(lang); } catch (_) {} });
      else location.reload();
    },
  };
  window.I18N = api;
})();
