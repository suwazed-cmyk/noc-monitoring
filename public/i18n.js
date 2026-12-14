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
  try { lang = localStorage.getItem('msm-lang') || ((navigator.language || '').toLowerCase().startsWith('id') ? 'id' : 'en'); } catch (_) {}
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
    'Semua online': 'All online', 'Semua WAN': 'All WAN', 'semua online': 'all online', 'Mati': 'Mati',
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
    'Penggunaan prosesor & memori OLT (%)': 'OLT processor & memory usage (%)', 'Pemakaian Harian': 'Daily Usage', 'Total data WAN per hari': 'WAN data per day',
    'User Aktif': 'Active Users', 'Sesi PPPoE & hotspot': 'PPPoE & hotspot sessions', 'Ping': 'Ping', 'Trafik Uplink': 'Uplink Traffic',
    'Bandwidth interface': 'Interface bandwidth', 'Port uplink OLT': 'OLT uplink port',
    'Belum ada data pada rentang ini (data tersimpan tiap 1 menit)': 'No data in this range yet (data is stored every minute)',
    'Belum ada data pemakaian WAN': 'No WAN usage data yet',
    'Belum ada data redaman pada rentang ini (tersimpan tiap 5 menit, hanya saat ONU online)': 'No signal data in this range yet (stored every 5 minutes, only while the ONU is online)',
    'Belum ada data trafik pada rentang ini (tersimpan tiap 1 menit, hanya saat ONU online)': 'No traffic data in this range yet (stored every minute, only while the ONU is online)',
    'Download': 'Download', 'Upload': 'Upload', 'Total data': 'Total data', 'total data': 'total data', 'Komposisi data': 'Data split',
    'Puncak': 'Peak', 'Terendah': 'Lowest', 'Tertinggi': 'Highest', 'Rata-rata': 'Average', 'Sekarang': 'Now', 'Maks': 'Max', 'Min': 'Min', 'Loss': 'Loss',
    'CPU rata-rata': 'CPU avg', 'CPU maks': 'CPU max', 'RAM': 'RAM', 'Memori': 'Memory', 'Suhu maks': 'Max temp', 'Suhu rata-rata': 'Avg temp',
    'PPPoE': 'PPPoE', 'Hotspot': 'Hotspot', 'Total': 'Total', 'Latensi': 'Latency', 'Packet loss': 'Packet loss', 'Suhu': 'Temperature',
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
    'Overview': 'Overview', 'Info ONU': 'ONU Info', 'Running Info': 'Running Info', 'Optical Info': 'Optical Info',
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
    'IP router': 'Router IP', 'Port SNMP': 'SNMP port', 'Nama (opsional)': 'Name (optional)', 'Aktifkan polling': 'Enable polling',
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
    'Polling & Koneksi': 'Polling & Connection', 'Penyimpanan': 'Storage', 'Notifikasi': 'Notifications', 'Login & Keamanan': 'Login & Security',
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
    'Router dipolling bersamaan': 'Routers polled at once', 'Jumlah router yang dipolling bersamaan.': 'Number of routers polled at the same time.',
    'Latensi & packet loss dari server ke tiap router.': 'Latency & packet loss from the server to each router.',
    'Ping kuning mulai': 'Ping yellow from', 'Ping merah mulai': 'Ping red from',
    'Latensi mulai nilai ini ditandai kuning (lambat).': 'Latency from this value is shown yellow (slow).',
    'Latensi mulai nilai ini ditandai merah. Packet loss atau timeout selalu merah.': 'Latency from this value is shown red. Packet loss or timeout is always red.',
    'Metode ping': 'Ping method', 'SNMP (tanpa ICMP)': 'SNMP (no ICMP)', 'ICMP (ping biasa)': 'ICMP (regular ping)',
    'SNMP: mengukur waktu balasan SNMP (UDP 161), tidak perlu membuka ICMP di firewall router; angkanya sedikit lebih tinggi (+1–2 ms) karena termasuk waktu proses SNMP. ICMP: ping biasa, perlu ICMP diizinkan dari IP server.':
      'SNMP: measures the SNMP reply time (UDP 161), no need to allow ICMP on the router firewall; slightly higher (+1–2 ms) because it includes SNMP processing. ICMP: regular ping, requires ICMP to be allowed from the server IP.',
    'Polling OLT terpisah dari router. Batas warna redaman & suhu ONU di halaman OLT.': 'OLT polling is separate from routers. Color limits for ONU signal & temperature on the OLT page.',
    'Interval polling trafik OLT': 'OLT traffic polling interval',
    'Trafik port & trafik per ONU. Tidak perlu lebih cepat dari OLT memperbarui counternya (lihat keterangan di grafik Trafik Uplink).': 'Port traffic & per-ONU traffic. No need to be faster than the OLT refreshes its counters (see the note on the Uplink Traffic chart).',
    'Interval status & redaman ONU': 'ONU status & signal interval',
    'Status online/offline, redaman, suhu ONU. Makin kecil makin cepat ONU putus terdeteksi.': 'ONU online/offline status, signal, temperature. Smaller detects disconnected ONUs faster.',
    'Redaman ONU waspada': 'ONU signal warning', 'Rx ONU di bawah nilai ini ditandai kuning (waspada).': 'ONU Rx below this value is shown yellow (warning).',
    'Redaman ONU buruk': 'ONU signal poor', 'Rx ONU di bawah nilai ini ditandai merah (buruk) dan dihitung di "Redaman buruk".': 'ONU Rx below this value is shown red (poor) and counted in "Poor signal".',
    'Rx di OLT buruk': 'Rx at OLT poor', 'Rx yang diterima OLT dari ONU di bawah nilai ini ditandai merah.': 'Rx received by the OLT from an ONU below this value is shown red.',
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
  };

  const MON_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const MON_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const UNIT = { detik: ['second', 'seconds'], menit: ['minute', 'minutes'], jam: ['hour', 'hours'], hari: ['day', 'days'] };
  const u = (n, w) => `${n} ${Number(n) === 1 ? UNIT[w][0] : UNIT[w][1]}`;

  // pola untuk teks yang berisi angka / nama (urutan penting)
  const RULES = [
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
  const ATTRS = ['placeholder', 'title', 'aria-label'];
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
  function start() {
    if (lang !== 'en') return;
    walk(document.body);
    new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'characterData') fixText(m.target);
        else if (m.type === 'attributes') fixEl(m.target);
        else m.addedNodes.forEach(walk);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start);

  window.I18N = {
    lang,
    locale: lang === 'en' ? 'en-GB' : 'id-ID',
    months: lang === 'en' ? MON_EN : MON_ID,
    T,
    set(l) {
      try { localStorage.setItem('msm-lang', l === 'en' ? 'en' : 'id'); } catch (_) {}
      location.reload();
    },
  };
})();
