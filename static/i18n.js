// Bahasa tampilan NOC Monitor: English (bawaan) atau Bahasa Indonesia, disimpan di localStorage "noc.lang".
// Teks sumber di HTML/JS berbahasa Indonesia; dalam mode English setiap teks yang tampil (termasuk isi yang
// dibuat JS, pop-up, dan pesan dari server) diterjemahkan lewat kamus + pola di bawah ini.
(function () {
  var lang = 'en';
  try { lang = localStorage.getItem('noc.lang') || 'en'; } catch (e) { /* abaikan */ }
  if (lang !== 'id') lang = 'en';
  document.documentElement.lang = lang;

  var D = {
    // ---- kerangka, header, menu ----
    'Monitoring MikroTik': 'MikroTik monitoring', 'Ringkasan': 'Overview', 'Dasbor': 'Dashboard', 'Pemantauan': 'Monitoring',
    'Router': 'Routers', 'Trafik semua router': 'All-router traffic', 'Event log & alert': 'Event log & alerts', 'Pengaturan': 'Settings',
    'Alert & notifikasi': 'Alerts & notifications', 'Polling & data': 'Polling & data', 'Pengguna': 'Users', 'Backup & restore': 'Backup & restore',
    'Diagnostik': 'Diagnostics', 'Akun': 'Account', 'Tampilkan/sembunyikan menu': 'Show/hide menu', 'Cari menu atau router…': 'Search menus or routers…',
    'Cari': 'Search', 'Cari…': 'Search…', 'Muat ulang data': 'Reload data', 'Tema terang/gelap': 'Light/dark theme', 'Kembali ke panel': 'Back to panel',
    'Keluar': 'Sign out', 'Lokasi': 'Location', 'Data diperbarui berkala': 'Data refreshes periodically', 'Rentang waktu': 'Time range',
    'Memuat…': 'Loading…', 'Memuat data…': 'Loading data…', 'Anda masih memakai sandi awal.': 'You are still using the initial password.',
    'Ganti sandi sekarang': 'Change password now', 'Bahasa': 'Language',
    '15m': '15m', '1j': '1h', '6j': '6h', '24j': '24h', '7h': '7d', '30h': '30d',
    'Cari di Dasbor atau menu…': 'Search the dashboard or menus…', 'Cari router, IP, atau site…': 'Search routers, IPs, or sites…',
    'Cari interface atau alias…': 'Search interfaces or aliases…', 'Cari router…': 'Search routers…', 'Cari kejadian atau router…': 'Search events or routers…',
    'Cari pengaturan alert…': 'Search alert settings…', 'Cari pengaturan…': 'Search settings…', 'Cari pengguna…': 'Search users…',
    'Cari thread atau log…': 'Search threads or logs…', 'Cari isian…': 'Search fields…', 'Buka menu': 'Open menu', 'Tidak ditemukan': 'Nothing found',
    'Memuat ulang data…': 'Reloading data…',
    // ---- dasbor ----
    'Perlu diperhatikan': 'Needs attention', 'Diurutkan dari yang paling mendesak': 'Most urgent first', 'Status router': 'Router status',
    'Pemakaian data WAN': 'WAN data usage', 'Per router, dari yang terbesar': 'Per router, largest first', 'Rentang pemakaian': 'Usage range',
    'Dari setiap halaman': 'From every page', 'Router online': 'Routers online', 'Total download': 'Total download', 'Total upload': 'Total upload',
    'WAN semua router': 'WAN, all routers', 'Alert aktif': 'Active alerts', 'butuh perhatian': 'needs attention', 'tidak ada gangguan': 'no issues',
    'semua online': 'all online', 'tidak ada masalah mendesak': 'no urgent issues', 'Semua normal': 'All normal',
    'Semua router online dan tidak ada alert aktif.': 'All routers are online and there are no active alerts.',
    'OFFLINE': 'OFFLINE', 'SNMP DIAM': 'SNMP DOWN', 'SNMP': 'SNMP', 'Router membalas ping': 'Router answers ping', 'Tidak membalas ping maupun SNMP': 'No reply to ping or SNMP',
    'Router hidup; hanya SNMP yang tidak menjawab. Periksa di MikroTik: SNMP aktif, community sama, dan IP server diizinkan (firewall UDP 161).': 'The router is up; only SNMP is not responding. On the MikroTik, check that SNMP is enabled, the community matches, and the server IP is allowed (firewall UDP 161).',
    'Router mati atau jaringannya putus. Periksa listrik, koneksi internet, atau tunnel VPN router.': 'The router is down or its network is cut. Check power, the internet connection, or the router VPN tunnel.',
    'Ping untuk router ini tidak aktif, jadi belum bisa dibedakan apakah router mati atau hanya SNMP-nya yang tidak menjawab. Aktifkan ping di pengaturan router.': 'Ping is off for this router, so it cannot tell whether the router is down or only SNMP is not responding. Turn on ping in the router settings.', 'MENUNGGU': 'WAITING', 'PERIKSA': 'CHECK', 'KRITIS': 'CRITICAL', 'MAYOR': 'MAJOR', 'INFO': 'INFO', 'AMAN': 'OK',
    'AKTIF': 'ACTIVE', 'SELESAI': 'RESOLVED', 'ONLINE': 'ONLINE', 'Uji SNMP': 'Test SNMP', 'Buka router': 'Open router', 'lihat di Event log →': 'see Event log →', 'WAN?': 'WAN?',
    'Interface WAN belum ditandai: angka download/upload memakai tebakan otomatis': 'WAN interface not marked yet: download/upload figures use an automatic guess',
    'Periksa listrik, koneksi internet, atau tunnel VPN router. Bila ping untuk router ini tidak aktif, NOC belum bisa membedakan router mati dari SNMP yang tidak menjawab.': 'Check power, the internet connection, or the router VPN tunnel. If ping is off for this router, NOC cannot tell a dead router from SNMP that is not responding.',
    'Bila interface ini memang sudah tidak dipakai (misalnya WAN pindah ke port lain), klik Berhenti pantau: tanda Kritis/WAN dilepas dan alert ini ditutup. Jangan lupa tandai interface penggantinya sebagai WAN di halaman router.': 'If this interface is no longer used (for example, the WAN moved to another port), click Stop monitoring: the Critical/WAN mark is removed and this alert is closed. Remember to mark the replacement interface as WAN on the router page.',
    'Interface tidak dipantau lagi. Alert-nya tertutup pada polling berikutnya.': 'The interface is no longer monitored. Its alert closes on the next poll.', 'Buka event log': 'Open event log', 'Cari interface…': 'Search interfaces…', 'Cari interface': 'Search interfaces',
    'Periksa koneksi VPN ke router dan pengaturan SNMP-nya.': "Check the VPN connection to the router and its SNMP settings.", 'Buka': 'Open', 'Atur': 'Set up', 'Lihat →': 'View →',
    'SNMP tidak menjawab': 'SNMP not responding', 'belum pernah terhubung': 'never connected',
    'Angka download/upload, kuota, dan alert WAN memakai tebakan otomatis.': 'Download/upload figures, quota, and WAN alerts use an automatic guess.',
    'Masih memakai sandi awal': 'Still using the initial password', 'Ganti sandi admin agar panel aman.': 'Change the admin password to keep the panel secure.',
    'Ganti sandi': 'Change password', 'Online': 'Online', 'Interface up': 'Interfaces up', 'Sesi PPPoE · Hotspot': 'PPPoE · Hotspot sessions',
    'Download saat ini': 'Current download', 'Upload saat ini': 'Current upload', 'Terbaru': 'Latest', 'tidak ada': 'none', 'Upstream': 'Upstream',
    'Kanal notifikasi': 'Notification channels', 'belum aktif': 'not enabled', 'Ambang CPU · RAM': 'CPU · RAM threshold', 'Cooldown': 'Cooldown',
    'Interval polling': 'Polling interval', 'Interval ping': 'Ping interval', 'Zona waktu': 'Time zone', 'Masuk sebagai': 'Signed in as', 'Role': 'Role',
    'Versi': 'Version', 'Latency': 'Latency', 'Loss': 'Loss', 'IF': 'IF', 'Suhu': 'Temp', 'Uptime': 'Uptime', '↓ Download WAN': '↓ WAN download',
    '↑ Upload WAN': '↑ WAN upload', 'Puncak': 'Peak', 'Rata-rata': 'Average', 'PPPoE': 'PPPoE', 'Hotspot': 'Hotspot', 'Sesi aktif': 'Active sessions',
    'User online': 'Users online', 'Router dinonaktifkan': 'Router disabled', 'Menunggu polling pertama…': 'Waiting for the first poll…',
    'Router': 'Router', '↓ Download': '↓ Download', '↑ Upload': '↑ Upload', 'Total': 'Total', 'Puncak ↓ / ↑': 'Peak ↓ / ↑', 'Porsi': 'Share',
    'Semua router': 'All routers', 'Belum ada router.': 'No routers yet.', 'WAN belum diatur': 'WAN not set',
    // ---- daftar router ----
    'Host': 'Host', 'Status': 'Status', 'Download / Upload': 'Download / Upload', 'CPU · RAM': 'CPU · RAM', 'Latensi': 'Latency', 'Alert': 'Alerts',
    '+ Tambah Router': '+ Add router', 'Uji': 'Test', 'Edit': 'Edit', 'Hapus': 'Delete', 'online': 'online', 'offline': 'offline', 'nonaktif': 'disabled',
    'menunggu': 'waiting', 'panel': 'panel', 'Klik': 'Click', 'untuk mendaftarkan MikroTik pertama.': 'to register your first MikroTik.',
    'Minta admin menambahkan router.': 'Ask an admin to add a router.',
    'lalu pilih router dari panel: nama dan IP VPN terisi otomatis. Router bertanda': 'then pick a router from the panel: name and VPN IP are filled in automatically. Routers tagged',
    'mengikuti nama/IP di panel dan ikut terhapus bila dihapus di panel.': 'follow the name/IP in the panel and are removed when deleted in the panel.',
    'Diambil otomatis dari panel: nama dan IP dikunci': 'Taken from the panel: name and IP are locked',
    // ---- rincian router ----
    'Pilih router': 'Select router', 'Edit router': 'Edit router', 'Trafik': 'Traffic', 'Sistem': 'System', 'Sumber grafik': 'Chart source',
    'Gaya grafik': 'Chart style', 'Area': 'Area', 'Garis': 'Line', 'Batang': 'Bars', 'Download dan Upload sebagai batang berdampingan': 'Download and upload as side-by-side bars',
    'Garis 95th percentile': '95th percentile line', 'Tampilkan garis peak (maks) per bucket': 'Show peak (max) line per bucket', 'Reset zoom': 'Reset zoom',
    'Ekspor data grafik ke CSV': 'Export chart data to CSV', 'Simpan grafik sebagai PNG': 'Save chart as PNG', 'Interface': 'Interfaces', 'Semua': 'All',
    'Up': 'Up', 'Down': 'Down', 'Trafik aktif': 'Active traffic', 'Filter grup': 'Group filter', 'Urutkan': 'Sort', 'Trafik terbesar': 'Most traffic',
    'Utilisasi': 'Utilization', 'Nama': 'Name', 'ifIndex': 'ifIndex', 'Error/Drop': 'Errors/Drops', 'Kustom (seret)': 'Custom (drag)', 'Favorit': 'Favorite',
    'Grup': 'Group', 'Link': 'Link', 'Download': 'Download', 'Upload': 'Upload', 'Tren': 'Trend', 'Error / Drop': 'Errors / Drops', 'Event log': 'Event log',
    'Router ini': 'This router', 'Aktif': 'Active', 'Latensi & packet loss': 'Latency & packet loss', 'Dari VPS': 'From the VPS', 'Kuota': 'Quota',
    'Semua grup': 'All groups', '★ Favorit': '★ Favorites', 'Kritis/WAN': 'Critical/WAN', 'Tersembunyi': 'Hidden', 'Ethernet/SFP': 'Ethernet/SFP',
    'Bridge': 'Bridge', 'Tunnel/VPN': 'Tunnel/VPN', 'Wireless': 'Wireless', 'Lainnya': 'Other', 'Disabled': 'Disabled', 'Tandai favorit': 'Mark as favorite',
    'Seret untuk mengubah urutan': 'Drag to reorder', 'Atur alias, grup, WAN, kritis': 'Set alias, group, WAN, critical', 'Edit interface': 'Edit interface',
    'Salin': 'Copy', 'Salin IP': 'Copy IP', 'Salin IP router': 'Copy router IP', 'Salin nama interface': 'Copy interface name', 'link speed n/a': 'link speed n/a',
    'Tidak ada interface yang cocok dengan filter.': 'No interfaces match the filter.', 'Belum ada data interface.': 'No interface data yet.',
    'tampilkan semua': 'show all', 'Belum ada kejadian': 'No events yet', 'Tidak ada alert aktif': 'No active alerts', 'Riwayat insiden masih kosong': 'Incident history is empty',
    'Kejadian terakhir': 'Recent events', 'Hari ini': 'Today', 'Bulan ini': 'This month', 'Kuota bulan ini': 'Quota this month', 'Bulan': 'Month',
    'Belum ada data': 'No data yet', 'Tandai interface WAN untuk menghitung kuota.': 'Mark a WAN interface to calculate quota.',
    'Belum ada target ping. Atur di Pengaturan › Polling & Data.': 'No ping targets yet. Set them in Settings › Polling & data.',
    'RTT': 'RTT', 'Jitter': 'Jitter', 'CPU': 'CPU', 'Memori': 'Memory', 'Storage': 'Storage', 'PPPoE · Hotspot': 'PPPoE · Hotspot', 'sesi aktif': 'active sessions',
    'ping nonaktif': 'ping disabled', 'offline ': 'offline', 'Download (RX)': 'Download (RX)', 'Upload (TX)': 'Upload (TX)', 'Peak RX': 'Peak RX', 'Peak TX': 'Peak TX',
    'RTT rata-rata': 'Average RTT', 'RTT maks': 'Max RTT', 'Packet loss': 'Packet loss', 'PPPoE aktif': 'Active PPPoE', 'Hotspot aktif': 'Active hotspot',
    'Ketersediaan': 'Availability', 'CPU maks': 'Max CPU', 'RTT avg': 'RTT avg', 'RTT 95th': 'RTT 95th', 'Loss avg': 'Loss avg', 'Ambang': 'Threshold',
    'CPU avg': 'CPU avg', 'CPU peak': 'CPU peak', 'CPU · Memori · Suhu': 'CPU · Memory · Temperature', 'Sesi PPPoE & Hotspot': 'PPPoE & Hotspot sessions',
    'Ketersediaan & waktu polling': 'Availability & polling time', 'CPU, Memori, Storage & Suhu': 'CPU, Memory, Storage & Temperature',
    'Ketersediaan SNMP': 'SNMP availability', 'Latensi & Packet Loss': 'Latency & Packet Loss', 'Router ·': 'Router ·',
    'WAN · total': 'WAN · total', 'Puncak gabungan': 'Combined peak', 'Trafik saat ini': 'Current traffic', 'Volume': 'Volume', 'Peak': 'Peak', '95th': '95th',
    '95th percentile': '95th percentile', 'Router tidak terjangkau.': 'Router unreachable.', 'Router belum pernah terhubung.': 'Router has never connected.',
    'Pengaturan router': 'Router settings', 'Hidupkan SNMP di MikroTik:': 'Enable SNMP on the MikroTik:', '(community bawaan': '(the default community',
    'sudah cukup).': 'is enough).', 'Pastikan router terjangkau dari VPS (VPN tersambung, IP': 'Make sure the router is reachable from the VPS (VPN connected, IP',
    'benar).': 'correct).', '. Grafik dan interface muncul otomatis setelah polling pertama berhasil.': '. Charts and interfaces appear automatically after the first successful poll.',
    'Riwayat belum terkumpul untuk rentang ini — tunggu beberapa polling…': 'No history collected for this range yet — wait a few polls…',
    'Router offline — belum ada data.': 'Router offline — no data yet.', 'Belum ada data ping untuk rentang ini.': 'No ping data for this range yet.',
    'Belum ada data sistem untuk rentang ini.': 'No system data for this range yet.', 'Grafik belum siap': 'Chart not ready', 'PNG disimpan': 'PNG saved',
    'Urutan interface disimpan': 'Interface order saved', 'Ditandai favorit': 'Marked as favorite', 'Favorit dihapus': 'Favorite removed',
    'Interface WAN belum ditandai. Klik ✎ pada interface WAN di tabel lalu centang “Interface WAN”, atau pilih interface lain di atas.': 'No WAN interface marked. Click ✎ on the WAN interface in the table and tick “WAN interface”, or pick another interface above.',
    'Belum ada data harian': 'No daily data yet', 'Router WAN': 'Router WAN', 'Router · ': 'Router · ',
    // ---- interface (edit) ----
    'Alias / label kustom': 'Alias / custom label', 'Kuota bulanan (GB, 0 = tanpa batas)': 'Monthly quota (GB, 0 = unlimited)', 'Peran interface': 'Interface role',
    'Menentukan sumber angka, alert, dan urutan tampil': 'Determines figures, alerts, and display order', 'Interface WAN': 'WAN interface',
    'Sumber angka Download/Upload total, kuota, alert down & utilisasi': 'Source of total download/upload, quota, down & utilization alerts',
    'Interface kritis': 'Critical interface', 'Alert Down/Up & utilisasi': 'Down/Up & utilization alerts', 'Selalu di atas daftar': 'Always on top of the list',
    'Sembunyikan': 'Hide', 'Tidak tampil di daftar interface': 'Not shown in the interface list', 'Batal': 'Cancel', 'Simpan interface': 'Save interface',
    'Interface tidak ditemukan': 'Interface not found', 'Gagal memuat interface': 'Failed to load interface',
    // ---- trafik ----
    'Total': 'Total', 'Per router': 'Per router', 'Tiap router berwarna, bertumpuk': 'Each router colored, stacked', 'Tampilan grafik': 'Chart view',
    'Hanya interface WAN · klik judul kolom untuk mengurutkan': 'WAN interfaces only · click a column header to sort', 'Trafik WAN gabungan': 'Combined WAN traffic',
    'Trafik WAN per router': 'WAN traffic per router', 'Saat ini ↓ / ↑': 'Current ↓ / ↑', 'Rata-rata ↓ / ↑': 'Average ↓ / ↑',
    'Interface WAN dipilih otomatis (belum ditandai)': 'WAN interface picked automatically (not marked)', 'Belum ada router dengan interface WAN.': 'No routers with a WAN interface yet.',
    'karena interface WAN belum ditandai:': 'because no WAN interface is marked:', '. Buka router lalu tandai interface WAN (✎ → “Interface WAN”).': '. Open the router and mark its WAN interface (✎ → “WAN interface”).',
    // ---- event ----
    'Event log semua router': 'Event log, all routers', 'Filter router': 'Router filter', 'Ping dari VPS ke target upstream': 'Ping from the VPS to upstream targets',
    'Bersihkan yang selesai': 'Clear resolved',
    // ---- formulir router ----
    'Tambah router': 'Add router', 'Sumber router': 'Router source', 'Isi manual': 'Enter manually',
    'Pilih router dari panel: nama dan IP VPN terisi otomatis dan mengikuti panel.': 'Pick a router from the panel: name and VPN IP are filled in and follow the panel.',
    'Semua router di panel sudah ada di NOC. Router lain bisa diisi manual.': 'All panel routers are already in NOC. Other routers can be entered manually.',
    'Nama dan IP mengikuti panel. Community dan pemantauan bisa diubah di sini.': 'Name and IP follow the panel. Community and monitoring can be changed here.',
    'Isi data router, tempel perintah SNMP di MikroTik, lalu klik Uji SNMP.': 'Fill in the router details, paste the SNMP command on the MikroTik, then click Test SNMP.',
    'Nama router': 'Router name', 'Site / lokasi': 'Site / location', 'IP / host SNMP': 'SNMP IP / host', 'IP VPN router (WireGuard/L2TP/ZeroTier) atau IP publik': 'Router VPN IP (WireGuard/L2TP/ZeroTier) or public IP',
    'Port SNMP': 'SNMP port', 'Bawaan 161': 'Default 161', 'Community SNMP': 'SNMP community', 'Ubah': 'Change', 'public (bawaan MikroTik)': 'public (MikroTik default)',
    'monitoring (lebih aman)': 'monitoring (more secure)', 'Lainnya…': 'Other…', 'Nama community': 'Community name', 'cth. ROUTER-A': 'e.g. ROUTER-A',
    'cth. Kantor pusat': 'e.g. Head office', 'cth. 192.0.2.10': 'e.g. 192.0.2.10', 'cth. noc-isp': 'e.g. noc-isp', 'Perintah MikroTik': 'MikroTik command',
    'Tempel di Terminal MikroTik agar NOC bisa membaca SNMP': 'Paste into the MikroTik terminal so NOC can read SNMP',
    'Community bawaan MikroTik: hanya-baca, terbuka untuk semua IP. Cukup hidupkan SNMP.': 'MikroTik default community: read-only, open to all IPs. Just enable SNMP.',
    'Community': 'Community', 'hanya bisa dibaca dari IP VPS ini': 'can only be read from this VPS IP', ', otomatis)': ', automatic)', '. Aman ditempel ulang.': '. Safe to paste again.',
    'Pemantauan': 'Monitoring', 'Router dipantau dan masuk Dasbor': 'Router is monitored and shown on the dashboard', 'Ping dari VPS': 'Ping from the VPS',
    'Mengukur latensi dan packet loss ke router': 'Measures latency and packet loss to the router', 'Simpan riwayat interface dinamis': 'Store dynamic interface history',
    'Untuk <pppoe-…> dan <l2tp-…>. Boros disk bila sesi banyak': 'For <pppoe-…> and <l2tp-…>. Uses a lot of disk with many sessions',
    'Sumber angka Download/Upload, kuota, dan alert': 'Source of download/upload figures, quota, and alerts', 'Daftar interface belum tersedia.': 'Interface list not available yet.',
    'Belum ada daftar? Klik': 'No list yet? Click', '. Bila tidak dipilih, NOC menebak otomatis (nama berisi WAN/ISP/Starlink atau ether1).': '. If none is selected, NOC guesses automatically (name containing WAN/ISP/Starlink, or ether1).',
    'Catatan': 'Notes', 'Opsional': 'Optional', 'Simpan router': 'Save router', 'IP / host belum diisi': 'IP / host is empty',
    'Isi IP / host router dulu, lalu klik Uji SNMP.': 'Enter the router IP / host first, then click Test SNMP.', 'Community belum diisi': 'Community is empty',
    'Isi nama community SNMP.': 'Enter the SNMP community name.', 'Router sudah ada': 'Router already exists', 'Perintah SNMP disalin': 'SNMP command copied',
    'Gagal menyalin. Pilih teks lalu tekan Ctrl+C.': 'Copy failed. Select the text and press Ctrl+C.',
    // ---- uji SNMP ----
    'Menguji SNMP…': 'Testing SNMP…', 'SNMP terhubung': 'SNMP connected', 'SNMP gagal': 'SNMP failed', 'Identity': 'Identity', 'Perangkat': 'Device',
    'RouterOS': 'RouterOS', '(bawaan MikroTik)': '(MikroTik default)', 'Penyebab yang paling mungkin:': 'Most likely causes:', 'Salin script SNMP': 'Copy SNMP script',
    'Uji lagi': 'Test again', 'Tutup': 'Close', 'SNMP belum dihidupkan di router: tempel': 'SNMP is not enabled on the router: paste', 'di Terminal MikroTik.': 'into the MikroTik terminal.',
    'di router sudah diubah, dihapus, atau dibatasi ke IP lain. Tempel': 'on the router was changed, removed, or restricted to another IP. Paste the',
    'script SNMP': 'SNMP script', '(tombol di bawah) agar community dan IP VPS ini diizinkan.': '(button below) so this community and VPS IP are allowed.',
    'diblokir firewall router (chain input) atau router sedang offline / VPN putus.': 'is blocked by the router firewall (input chain), or the router is offline / VPN is down.',
    'IP / host router salah atau tidak bisa di-resolve. Periksa kolom IP / host SNMP.': 'Router IP / host is wrong or cannot be resolved. Check the SNMP IP / host field.',
    'Periksa IP, community, dan port SNMP router.': 'Check the router IP, community, and SNMP port.', 'Script SNMP disalin': 'SNMP script copied',
    'Gagal menyalin. Buka Edit router untuk menyalin manual.': 'Copy failed. Open Edit router to copy it manually.', 'tidak diketahui': 'unknown',
    // ---- pengaturan: alert ----
    'Telegram Bot': 'Telegram bot', 'Notifikasi real-time ke chat atau grup Telegram': 'Real-time notifications to a Telegram chat or group',
    'Aktifkan Telegram': 'Enable Telegram', 'Bot token': 'Bot token', 'Dari @BotFather': 'From @BotFather', 'Chat ID': 'Chat ID',
    'Pisahkan dengan koma untuk beberapa chat/grup': 'Separate multiple chats/groups with commas', 'Kirim test alert': 'Send test alert', 'Webhook': 'Webhook',
    'Discord, Slack, atau gateway WhatsApp': 'Discord, Slack, or a WhatsApp gateway', 'Aktifkan webhook': 'Enable webhook', 'URL webhook': 'Webhook URL',
    'Format payload': 'Payload format', 'JSON lengkap (generic / WA gateway)': 'Full JSON (generic / WA gateway)', 'Teks sederhana ({message,text})': 'Plain text ({message,text})',
    'Header tambahan (JSON, opsional)': 'Extra headers (JSON, optional)', 'Aturan alert': 'Alert rules', 'Semua insiden juga dicatat di Event log': 'All incidents are also recorded in the event log',
    'Router unreachable / SNMP timeout & recovery (dengan durasi downtime)': 'Router unreachable / SNMP timeout & recovery (with downtime duration)',
    'Interface WAN / kritis Down & Up': 'WAN / critical interface Down & Up', 'CPU load melebihi': 'CPU load above', 'RAM melebihi': 'RAM above',
    'Suhu board melebihi': 'Board temperature above', 'Utilisasi link WAN/kritis ≥': 'WAN/critical link utilization ≥', 'Packet loss ≥ (ping)': 'Packet loss ≥ (ping)',
    'Latensi ping melebihi (bagian aturan ping)': 'Ping latency above (part of the ping rule)', 'Anti-spam': 'Anti-spam',
    'Debounce, cooldown, dan deteksi flapping': 'Debounce, cooldown, and flapping detection', 'Debounce (polling berturut-turut)': 'Debounce (consecutive polls)',
    'Kondisi buruk harus terjadi N× berturut-turut': 'A bad condition must occur N× in a row', 'Recovery setelah (polling normal)': 'Recovery after (normal polls)',
    'Cooldown (detik)': 'Cooldown (seconds)', 'Jeda minimal notifikasi ulang': 'Minimum delay before re-notifying', 'Flapping: jumlah perubahan': 'Flapping: number of changes',
    'Flapping: jendela (detik)': 'Flapping: window (seconds)', 'Label pengirim': 'Sender label', 'Kirim notifikasi recovery': 'Send recovery notifications',
    'Pesan saat kondisi kembali normal': 'Message when the condition returns to normal', 'Simpan pengaturan alert': 'Save alert settings',
    'Simpan pengaturan alert?': 'Save alert settings?', 'Kanal notifikasi dan aturan alert baru langsung berlaku untuk semua router.': 'The new notification channels and alert rules apply to all routers immediately.',
    'Simpan': 'Save', 'Pengaturan alert tersimpan': 'Alert settings saved', 'Aturan dan kanal notifikasi baru sudah berlaku.': 'The new rules and notification channels are in effect.',
    'Pengaturan alert tidak tersimpan': 'Alert settings not saved', 'Perbaiki nilai yang salah lalu simpan lagi. Pengaturan lama tetap berlaku.': 'Fix the invalid values and save again. The previous settings remain in effect.',
    'Pengaturan di halaman ini': 'The settings on this page are', 'disimpan dulu': 'saved first', ', lalu satu pesan uji dikirim ke': ', then one test message is sent to',
    'Simpan & kirim': 'Save & send', 'Test alert terkirim': 'Test alert sent', 'Test alert gagal': 'Test alert failed',
    'Kanal belum diaktifkan atau belum diisi.': 'The channel is not enabled or not filled in.', 'Pengaturan sudah tersimpan; periksa token, chat ID, atau URL.': 'Settings were saved; check the token, chat ID, or URL.',
    'Header webhook harus JSON yang valid': 'Webhook headers must be valid JSON',
    // ---- pengaturan: polling ----
    'SNMP poller': 'SNMP poller', 'Satu thread per router, berjalan paralel': 'One thread per router, running in parallel', 'Interval polling global (dtk)': 'Global polling interval (s)',
    'Disarankan 3–5 dtk': '3–5 s recommended', 'Timeout SNMP (dtk)': 'SNMP timeout (s)', 'Retry SNMP': 'SNMP retries', 'GETBULK max-repetitions': 'GETBULK max-repetitions',
    'Bawaan 8. Kecilkan bila sering timeout lewat tunnel/VPN': 'Default 8. Lower it if tunnels/VPNs time out often', 'Zona waktu (kuota harian & grafik)': 'Time zone (daily quota & charts)',
    'Retensi data': 'Data retention', 'Downsampling otomatis: data lama diringkas per menit, 5 menit, lalu per jam': 'Automatic downsampling: older data is summarized per minute, 5 minutes, then hourly',
    'Raw (jam)': 'Raw (hours)', 'Resolusi polling asli': 'Original polling resolution', 'Roll-up 1 menit (hari)': '1-minute roll-up (days)', 'AVG + MAX': 'AVG + MAX',
    'Roll-up 5 menit (hari)': '5-minute roll-up (days)', 'Roll-up 1 jam (hari)': '1-hour roll-up (days)', 'Insiden selesai (hari)': 'Resolved incidents (days)',
    'Ping dari VPS ke router dan target upstream': 'Ping from the VPS to routers and upstream targets', 'Aktifkan ping worker': 'Enable ping worker',
    'Interval ping (dtk)': 'Ping interval (s)', 'Paket per siklus': 'Packets per cycle', 'Timeout per paket (dtk)': 'Timeout per packet (s)',
    'Target upstream (satu per baris:': 'Upstream targets (one per line:', ', TCP:': ', TCP:', 'IP router otomatis di-ping bila opsi “Ping dari VPS” aktif di pengaturan router.': 'Router IPs are pinged automatically when “Ping from the VPS” is enabled in the router settings.',
    'Web & sesi': 'Web & sessions', 'Port web': 'Web port', 'Perlu restart service': 'Requires a service restart', 'Durasi sesi login (jam)': 'Login session length (hours)',
    'Di belakang reverse proxy': 'Behind a reverse proxy', 'Percayai X-Forwarded-For untuk rate-limit login': 'Trust X-Forwarded-For for login rate limiting',
    'Cookie Secure': 'Secure cookie', 'Aktifkan hanya bila panel diakses via HTTPS': 'Enable only if the panel is accessed via HTTPS', 'Simpan pengaturan': 'Save settings',
    'Simpan pengaturan polling & data?': 'Save polling & data settings?', 'Poller, ping worker, dan retensi memakai nilai baru. Perubahan port web baru berlaku setelah service dimulai ulang.': 'The poller, ping worker, and retention use the new values. A web port change takes effect after the service restarts.',
    'Pengaturan tersimpan': 'Settings saved', 'Pengaturan baru sudah berlaku.': 'The new settings are in effect.', 'Pengaturan tidak tersimpan': 'Settings not saved',
    'Port web berubah. Mulai ulang service agar berlaku:': 'The web port changed. Restart the service for it to take effect:',
    'WIB (UTC+7)': 'WIB (UTC+7)', 'Saat ini:': 'Current:',
    // ---- pengaturan: pengguna ----
    'Daftar pengguna': 'User list', 'admin': 'admin', 'viewer': 'viewer', ': konfigurasi penuh ·': ': full configuration ·', ': hanya-baca untuk tim lapangan/NOC': ': read-only for field/NOC teams',
    'Username': 'Username', '(Anda)': '(you)', 'Tambah pengguna': 'Add user', 'Saat edit: kosongkan sandi bila tidak diubah': 'When editing: leave the password empty to keep it',
    'viewer (hanya-baca)': 'viewer (read-only)', 'admin (konfigurasi penuh)': 'admin (full configuration)', 'Sandi': 'Password', 'Minimal 8 karakter': 'At least 8 characters',
    'Kosongkan': 'Clear', 'Simpan pengguna': 'Save user', '+ Tambah pengguna': '+ Add user', 'Pengguna dihapus': 'User deleted', 'Pengguna tidak terhapus': 'User not deleted',
    'Pengguna tersimpan': 'User saved', 'Pengguna tidak tersimpan': 'User not saved', 'Periksa username dan sandi (minimal 8 karakter).': 'Check the username and password (at least 8 characters).',
    'Hapus pengguna': 'Delete user', 'dihapus dan semua sesi login-nya diputus.': 'is deleted and all of its login sessions are ended.',
    // ---- pengaturan: backup ----
    'Backup konfigurasi': 'Configuration backup', 'Router, alert, pengguna, dan label interface sebagai': 'Routers, alerts, users, and interface labels as',
    '. Riwayat trafik (history.db) tidak termasuk.': '. Traffic history (history.db) is not included.',
    'File backup berisi community SNMP, token Telegram, dan hash sandi. Simpan di tempat aman.': 'The backup file contains SNMP communities, the Telegram token, and password hashes. Keep it somewhere safe.',
    'Unduh backup config.json': 'Download config.json backup', 'Restore': 'Restore', 'Konfigurasi saat ini akan': 'The current configuration will be',
    'diganti': 'replaced', '. Bila backup tidak berisi pengguna, pengguna saat ini dipertahankan. Format config versi 1 juga diterima.': '. If the backup has no users, the current users are kept. Version 1 config format is also accepted.',
    'Restore konfigurasi': 'Restore configuration', 'File valid:': 'Valid file:', 'router,': 'routers,', 'pengguna.': 'users.', '✗ Bukan file JSON valid': '✗ Not a valid JSON file',
    'Restore konfigurasi?': 'Restore configuration?', 'Seluruh konfigurasi (router, alert, pengguna, label interface)': 'The entire configuration (routers, alerts, users, interface labels) is',
    'dengan isi file backup.': 'with the contents of the backup file.', 'Tindakan ini tidak bisa dibatalkan, kecuali dengan me-restore backup lain. Unduh backup saat ini dulu bila perlu.': 'This cannot be undone except by restoring another backup. Download the current backup first if needed.',
    'Konfigurasi dipulihkan': 'Configuration restored', 'Restore gagal': 'Restore failed',
    // ---- pengaturan: diagnostik ----
    'Status internal aplikasi, diperbarui otomatis tiap 5 detik': 'Internal application status, refreshed every 5 seconds', 'Versi aplikasi': 'App version',
    'Python': 'Python', 'SQLite': 'SQLite', 'Platform': 'Platform', 'Uptime proses': 'Process uptime', 'Memori (RSS)': 'Memory (RSS)', 'Thread aktif': 'Active threads',
    'Sesi login': 'Login sessions', 'Ukuran database': 'Database size', 'Mode ping': 'Ping mode', 'Notifikasi': 'Notifications', 'Lokasi DB': 'DB location',
    'Error notifikasi terakhir:': 'Last notification error:', 'Thread worker': 'Worker threads', 'Thread': 'Thread', 'Terakhir': 'Last', 'Run / Error': 'Runs / Errors',
    'Info': 'Info', 'error': 'error', 'macet?': 'stuck?', 'ok': 'ok', 'Isi database': 'Database contents', 'Log terakhir': 'Recent logs',
    'Warning & error': 'Warnings & errors', 'Tidak ada log.': 'No logs.',
    // ---- pengaturan: akun ----
    'Akun Anda': 'Your account', '· role': '· role', 'Akun viewer bersifat hanya-baca. Hubungi admin untuk mengubah konfigurasi.': 'Viewer accounts are read-only. Contact an admin to change the configuration.',
    'Anda masuk lewat panel. Sandi dan logout diatur di panel.': 'You signed in through the panel. Password and sign-out are managed in the panel.',
    'Keluar dari NOC lewat menu pengguna di kanan atas.': 'Sign out of NOC from the user menu at the top right.', 'Mengganti sandi memutus sesi login Anda di perangkat lain': 'Changing the password ends your login sessions on other devices',
    'Sandi lama': 'Current password', 'Sandi baru': 'New password', 'Ulangi sandi baru': 'Repeat new password', 'Sandi tidak sama': 'Passwords do not match',
    'Ulangi sandi baru persis sama dengan sandi baru.': 'The repeated password must exactly match the new password.', 'Ganti sandi?': 'Change password?',
    'Sesi login di perangkat lain akan diputus.': 'Login sessions on other devices will be ended.', 'Sandi diganti': 'Password changed',
    'Gunakan sandi baru saat masuk berikutnya.': 'Use the new password the next time you sign in.', 'Sandi tidak diganti': 'Password not changed',
    'Periksa sandi lama lalu coba lagi.': 'Check the current password and try again.',
    // ---- pop-up umum ----
    'Konfirmasi': 'Confirm', 'Ya': 'Yes', 'Oke': 'OK', 'Berhasil': 'Success', 'Gagal': 'Failed', 'Selesai.': 'Done.', 'Tidak ada yang diubah.': 'Nothing was changed.',
    'Perbaiki isian lalu simpan lagi.': 'Fix the fields and save again.', 'Hapus router': 'Delete router', 'berhenti dipantau dan hilang dari semua halaman.': 'stops being monitored and disappears from every page.',
    'Bila kotak di bawah tidak dicentang, riwayat trafiknya tetap tersimpan di database.': 'If the box below is not ticked, its traffic history stays in the database.',
    'Hapus juga seluruh riwayat trafik router ini dari database': 'Also delete all of this router’s traffic history from the database', 'Router dihapus': 'Router deleted',
    'Router tidak terhapus': 'Router not deleted', 'tidak lagi dipantau.': 'is no longer monitored.', 'Bersihkan event log?': 'Clear the event log?',
    'Hapus yang selesai': 'Delete resolved', 'Semua kejadian yang sudah': 'All events that are', 'selesai': 'resolved', 'dihapus dari event log (semua router).': 'are removed from the event log (all routers).',
    'Alert yang masih aktif tidak ikut terhapus. Tindakan ini tidak bisa dibatalkan.': 'Alerts that are still active are not deleted. This cannot be undone.',
    'Event log dibersihkan': 'Event log cleared', 'Gagal membersihkan': 'Clearing failed', 'Router ditambahkan': 'Router added', 'Router disimpan': 'Router saved',
    'Router tidak tersimpan': 'Router not saved', 'mulai dipantau. Polling pertama berjalan dalam beberapa detik.': 'is now monitored. The first poll runs within a few seconds.',
    'Pengaturan router': 'Router settings', 'diperbarui dan poller dimulai ulang untuk router ini.': 'are updated and the poller restarts for this router.',
    'sudah terdaftar.': 'is registered.', 'tersimpan.': 'saved.', 'Interface disimpan': 'Interface saved', 'Interface tidak tersimpan': 'Interface not saved',
    'Alias, grup, kuota, dan peran interface': 'The alias, group, quota, and role of interface', 'diperbarui.': 'are updated.', 'Angka WAN total ikut berubah.': 'The WAN total figures change too.',
    'sudah dihapus.': 'has been deleted.', 'Akun': 'Account', 'dibuat dengan role': 'is created with role', 'Role': 'Role', 'dan sandi': 'and password',
    'Sandi akun': 'The password of account', 'diganti.': 'is changed.',
    // ---- pesan server (galat API) ----
    'Tidak dapat terhubung ke server panel': 'Cannot connect to the server', 'Sesi berakhir': 'Session expired', 'CSRF token tidak valid — muat ulang halaman': 'Invalid CSRF token — reload the page',
    'Hanya admin yang boleh mengubah konfigurasi': 'Only admins may change the configuration', 'Hanya admin': 'Admins only', 'belum login': 'not signed in',
    'endpoint tidak ada': 'endpoint not found', 'Body harus JSON object': 'Body must be a JSON object', 'Body terlalu besar': 'Body too large',
    'File bukan backup NOC Monitor (tidak ada daftar routers)': 'Not a NOC Monitor backup file (no routers list)', 'IP/host router tidak valid': 'Invalid router IP/host',
    'IP/host tidak valid': 'Invalid IP/host', 'JSON tidak valid': 'Invalid JSON', 'Maksimal 50 pengguna': 'At most 50 users', 'Nama router wajib diisi': 'Router name is required',
    'Router ini diambil dari panel. Hapus router di panel, NOC ikut menghapusnya.': 'This router comes from the panel. Delete it in the panel and NOC removes it too.',
    'Router tidak ada di panel': 'Router not found in the panel', 'Sandi baru minimal 8 karakter': 'The new password must be at least 8 characters', 'Sandi lama salah': 'Current password is wrong',
    'Sandi minimal 8 karakter': 'Password must be at least 8 characters', 'Sandi wajib untuk pengguna baru': 'A password is required for new users',
    'Tidak bisa menghapus admin terakhir': 'Cannot delete the last admin', 'Tidak bisa menghapus akun sendiri': 'Cannot delete your own account',
    'Tidak bisa menurunkan admin terakhir': 'Cannot demote the last admin', 'Username 2–32 karakter: huruf, angka, titik, minus, underscore': 'Username 2–32 characters: letters, digits, dot, dash, underscore',
    'grup tidak dikenal': 'unknown group', 'pengguna tidak ada': 'user not found', 'router tidak ditemukan': 'router not found', 'router/interface tidak valid': 'invalid router/interface',
    'router/urutan tidak valid': 'invalid router/order', 'target wajib': 'target required', 'agent tidak mengembalikan data sistem': 'agent returned no system data',
    'tidak ada data interface': 'no interface data', 'paket terpotong': 'truncated packet', 'jawaban panel tidak berisi daftar router': 'panel response has no router list',
    'Interface kritis/WAN': 'Critical/WAN interface',
    'semua router': 'all routers', 'drag untuk zoom': 'drag to zoom', 'atas = download, bawah = upload': 'top = download, bottom = upload',
    ') berhenti dipantau dan hilang dari semua halaman.': ') stops being monitored and disappears from every page.',
    ') mulai dipantau. Polling pertama berjalan dalam beberapa detik.': ') is now monitored. The first poll runs within a few seconds.',
    'sumbu kanan = loss %': 'right axis = loss %', 'diperbarui. Angka WAN total ikut berubah.': 'are updated. The WAN total figures change too.', 'WAN otomatis': 'WAN auto-detected', 'mode batang': 'bar mode', 'semua router ': 'all routers',
  };

  // Pola untuk teks berisi angka/nama. Fungsi pengganti boleh memanggil t() untuk bagian dalam.
  var P = [
    [/^Diperbarui (.+)$/, 'Updated $1'],
    [/^([\d.]+) dtk lalu$/, '$1 s ago'],
    [/^(\d+) terbesar \+ lainnya$/, '$1 largest + others'],
    [/^Lainnya \((\d+)\)$/, 'Others ($1)'],
    [/^Interface WAN (.+) belum ditandai$/, 'WAN interface of $1 not marked'],
    [/^(.+) menunggu polling pertama$/, '$1 waiting for the first poll'],
    [/^(\d+) router offline$/, '$1 router(s) offline'],
    [/^(\d+) router tidak dihitung$/, '$1 router(s) not counted'],
    [/^([\d.,]+) baris$/, '$1 rows'],
    [/^(\d+) kejadian aktif$/, '$1 active event(s)'],
    [/^(\d+) kejadian$/, '$1 event(s)'],
    [/^(\d+) kejadian selesai dihapus\.$/, '$1 resolved event(s) deleted.'],
    [/^(\d+) kritis$/, '$1 critical'],
    [/^(\d+) perlu diperiksa$/, '$1 to check'],
    [/^(\d+) target$/, '$1 target(s)'],
    [/^(\d+) terdeteksi$/, '$1 detected'],
    [/^(\d+) dinamis$/, '$1 dynamic'],
    [/^(\d+) router dari file backup sudah aktif\.$/, '$1 router(s) from the backup file are now active.'],
    [/^Menampilkan (\d+) dari (\d+) interface$/, 'Showing $1 of $2 interfaces'],
    [/^(\d+) dari (\d+) cocok di halaman ini$/, '$1 of $2 match on this page'],
    [/^Per router, (.+) terakhir$/, function (m, a) { return 'Per router, last ' + a; }],
    [/^rata-rata (.+)$/, 'avg $1'],
    [/^berlangsung (.+)$/, 'ongoing $1'],
    [/^durasi (.+)$/, 'duration $1'],
    [/^resolusi (.+)$/, 'resolution $1'],
    [/^ambang (.+)$/, 'threshold $1'],
    [/^Ambang (\d.*)$/, 'Threshold $1'],
    [/^Ambang CPU\/RAM (.+)$/, 'CPU/RAM threshold $1'],
    [/^terakhir online (.+)$/, 'last online $1'],
    [/^terakhir (.+)$/, 'last $1'],
    [/^data terakhir (.+)$/, 'last data $1'],
    [/^Sumber: (.+)$/, function (m, a) { return 'Source: ' + t(a); }],
    [/^Volume (.+)$/, 'Volume $1'],
    [/^Buka router · (.+)$/, 'Open router · $1'],
    [/^Buka (.+)$/, 'Open $1'],
    [/^Edit (.+)$/, 'Edit $1'],
    [/^Hapus router (.+)\?$/, 'Delete router $1?'],
    [/^Hapus pengguna (.+)\?$/, 'Delete user $1?'],
    [/^Tambah router (.+)\?$/, 'Add router $1?'],
    [/^Tambah pengguna (.+)\?$/, 'Add user $1?'],
    [/^Simpan perubahan (.+)\?$/, 'Save changes to $1?'],
    [/^Simpan interface (.+)\?$/, 'Save interface $1?'],
    [/^Kirim test alert ke (.+)\?$/, function (m, a) { return 'Send a test alert to ' + t(a) + '?'; }],
    [/^Pesan uji terkirim ke (.+)\. Periksa (.+) Anda\.$/, function (m, a, b) { return 'Test message sent to ' + t(a) + '. Check your ' + (b === 'chat Telegram' ? 'Telegram chat' : 'destination channel') + '.'; }],
    [/^Akun (.+) tersimpan\.$/, 'Account $1 saved.'],
    [/^Akun (.+) sudah dihapus\.$/, 'Account $1 has been deleted.'],
    [/^Interface (.+) tersimpan\.$/, 'Interface $1 saved.'],
    [/^Router (.+) sudah terdaftar\.$/, 'Router $1 is registered.'],
    [/^Router (.+) tersimpan\.$/, 'Router $1 saved.'],
    [/^Router (.+) tidak lagi dipantau\.$/, 'Router $1 is no longer monitored.'],
    [/^(IP|Nama) (.+) sudah dipakai router (.+?)( \(dari panel\))?\.$/, function (m, k, v, r, p) { return (k === 'IP' ? 'IP ' : 'Name ') + v + ' is already used by router ' + r + (p ? ' (from the panel)' : '') + '.'; }],
    [/^ifIndex (.+) tidak ada di router ini\.$/, 'ifIndex $1 does not exist on this router.'],
    [/^CSV diekspor \((\d+) baris\)$/, 'CSV exported ($1 rows)'],
    [/^Disalin: (.+)$/, 'Copied: $1'],
    [/^Semua router \((\d+)\)$/, 'All routers ($1)'],
    [/^Otomatis \((.+)\)$/, function (m, a) { return 'Automatic (' + t(a) + ')'; }],
    [/^WAN total \((.+)\)$/, function (m, a) { return 'WAN total (' + t(a) + ')'; }],
    [/^WAN · total \((.+)\)$/, function (m, a) { return 'WAN · total (' + t(a) + ')'; }],
    [/^(\d+) WAN$/, '$1 WAN'],
    [/^Menghubungi router lewat UDP (\d+)…$/, 'Contacting the router over UDP $1…'],
    [/^UDP (\d+)$/, 'UDP $1'],
    [/^Saat ini: (.+)$/, 'Current: $1'],
    [/^kolom (.+)$/, 'column $1'],
    [/^(\d+) cocok PPPoE$/, '$1 match PPPoE'],
    [/^terkirim (\d+)$/, 'sent $1'],
    [/^gagal (\d+)$/, 'failed $1'],
    [/^antri (\d+)$/, 'queued $1'],
    [/^metode (.+)$/, 'method $1'],
    [/^Masuk sebagai$/, 'Signed in as'],
    [/^(.+) WAN · (.+)$/, null],
    [/^WAN (\d+) router$/, 'WAN $1 router(s)'],
    [/^sesi aktif$/, 'active sessions'],
    [/^(\d+) sesi$/, '$1 sessions'],
    [/^(\d+) user$/, '$1 users'],
    [/^loss (.+)$/, 'loss $1'],
    [/^Watermark roll-up: (.*)$/, 'Roll-up watermark: $1'],
    [/^(.+) (\d+) router$/, null],
    // galat server & SNMP
    [/^SNMP gagal: (.+)$/, function (m, a) { return 'SNMP failed: ' + t(a); }],
    [/^Kesalahan server: (.+)$/, 'Server error: $1'],
    [/^IP (.+) sudah dipakai router (.+)$/, 'IP $1 is already used by router $2'],
    [/^Nama (.+) sudah dipakai router lain$/, 'Name $1 is already used by another router'],
    [/^Router (.+) sudah ada di NOC$/, 'Router $1 is already in NOC'],
    [/^Panel tidak menjawab: (.+)$/, 'Panel not responding: $1'],
    [/^timeout \((.+)\)$/, 'timeout ($1)'],
    // judul & isi insiden (dibuat server dalam bahasa Indonesia)
    [/^Router (.+) tidak terjangkau \(SNMP timeout\)$/, 'Router $1 unreachable (SNMP timeout)'],
    [/^SNMP router (.+) tidak menjawab \(router masih membalas ping\)$/, 'SNMP on router $1 not responding (router still answers ping)'],
    [/^Router (.+) offline \(tidak membalas ping maupun SNMP\)$/, 'Router $1 offline (no reply to ping or SNMP)'],
    [/^SNMP (.+) tidak menjawab$/, 'SNMP on $1 not responding'],
    [/^(.+) offline$/, '$1 offline'],
    [/^Router membalas ping \((.+) ms\)$/, 'Router answers ping ($1 ms)'],
    [/^(\d+) router offline$/, '$1 router(s) offline'],
    [/^(\d+) SNMP diam$/, '$1 SNMP not responding'],
    [/^Router (.+) tidak terjangkau$/, 'Router $1 unreachable'],
    [/^Router (.+) kembali online$/, 'Router $1 back online'],
    [/^(CPU|RAM) (.+) tinggi \((.+)\)$/, '$1 $2 high ($3)'],
    [/^(CPU|RAM) (.+) normal \((.+)\)$/, '$1 $2 normal ($3)'],
    [/^Suhu (.+) tinggi \((.+)\)$/, 'Temperature $1 high ($2)'],
    [/^Suhu (.+) normal \((.+)\)$/, 'Temperature $1 normal ($2)'],
    [/^Interface (.+) DOWN di (.+)$/, 'Interface $1 DOWN on $2'],
    [/^Interface (.+) UP kembali di (.+)$/, 'Interface $1 back UP on $2'],
    [/^Utilisasi (.+) (\S+%) \(mendekati kapasitas\)$/, 'Utilization $1 $2 (near capacity)'],
    [/^Utilisasi (.+) normal \((.+)\)$/, 'Utilization $1 normal ($2)'],
    [/^Packet loss tinggi (.+) \((.+)\)$/, 'High packet loss $1 ($2)'],
    [/^Packet loss (.+) normal \((.+)\)$/, 'Packet loss $1 normal ($2)'],
    [/^Latency tinggi (.+) \((.+)\)$/, 'High latency $1 ($2)'],
    [/^Latency (.+) normal \((.+)\)$/, 'Latency $1 normal ($2)'],
    [/^Ambang (.+) selama (\d+) polling$/, 'Threshold $1 for $2 polls'],
    [/^Target (.+)$/, function (m, a) { return 'Target ' + t(a); }],
    [/^(.+) tidak terjangkau$/, '$1 unreachable'],
    // satuan waktu umum di akhir teks
    [/^(.*\d) dtk$/, '$1 s'],
    [/^(.*\d) mnt$/, '$1 min'],
    [/^(.*\d) jam$/, '$1 h'],
    [/^(.*\d) hari$/, '$1 days'],
  ];

  var cache = Object.create(null);
  function tr(k) {
    if (k in D) return D[k];
    if (k in cache) return cache[k];
    var r = null;
    for (var i = 0; i < P.length; i++) {
      var p = P[i];
      if (p[1] !== null && p[0].test(k)) { r = typeof p[1] === 'function' ? k.replace(p[0], p[1]) : k.replace(p[0], p[1]); break; }
    }
    if (r === null && k.indexOf(' · ') > 0) {
      // teks gabungan "a · b · c": terjemahkan per bagian
      var parts = k.split(' · '), ch = false;
      for (var j = 0; j < parts.length; j++) { var x = tr(parts[j]); if (x !== null) { parts[j] = x; ch = true; } }
      if (ch) r = parts.join(' · ');
    }
    if (r === null && /^[·↓↑•] /.test(k)) { var y = tr(k.slice(2)); if (y !== null) r = k.slice(0, 2) + y; }
    if (r === null && / ·$/.test(k)) { var z = tr(k.slice(0, -2)); if (z !== null) r = z + ' ·'; }
    if (r === null && /\?$/.test(k)) { var q = D[k.slice(0, -1)]; if (q) r = q + '?'; }
    if (Object.keys(cache).length > 5000) cache = Object.create(null);
    cache[k] = r;
    return r;
  }
  function t(s) {
    if (lang === 'id' || s == null) return s;
    s = String(s);
    var k = s.trim();
    if (!k || !/[A-Za-z]/.test(k)) return s;
    var r = tr(k);
    if (r === null || r === undefined) return s;
    return s.slice(0, s.indexOf(k)) + r + s.slice(s.indexOf(k) + k.length);
  }

  var SKIP = 'script,style,pre,code,.mono,.logs,.notr,input,textarea';
  var ATTRS = ['title', 'placeholder', 'aria-label'];
  function trText(n) {
    var p = n.parentElement;
    if (!p || p.closest(SKIP)) return;
    var v = n.nodeValue, r = t(v);
    if (r !== v) n.nodeValue = r;
  }
  function trAttrs(el) {
    if (el.closest && el.closest('.notr')) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i], v = el.getAttribute(a);
      if (v) { var r = t(v); if (r !== v) el.setAttribute(a, r); }
    }
  }
  function walk(root) {
    if (root.nodeType === 3) { trText(root); return; }
    if (root.nodeType !== 1) return;
    if (root.matches && root.matches(SKIP) && !/^(INPUT|TEXTAREA)$/.test(root.tagName)) return;
    trAttrs(root);
    var w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    var n;
    while ((n = w.nextNode())) { if (n.nodeType === 3) trText(n); else trAttrs(n); }
  }
  function start() {
    if (lang === 'id') return;
    walk(document.body);
    if (document.title) document.title = t(document.title);
    new MutationObserver(function (ms) {
      for (var i = 0; i < ms.length; i++) {
        var m = ms[i];
        if (m.type === 'childList') { for (var j = 0; j < m.addedNodes.length; j++) walk(m.addedNodes[j]); }
        else if (m.type === 'characterData') trText(m.target);
        else if (m.type === 'attributes') trAttrs(m.target);
      }
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  function setLang(l) {
    try { localStorage.setItem('noc.lang', l === 'id' ? 'id' : 'en'); } catch (e) { /* abaikan */ }
    location.reload();
  }
  function bindToggle() {
    var sel = document.getElementById('langSel');
    if (sel) { sel.value = lang; sel.addEventListener('change', function () { setLang(sel.value); }); }
    var segs = document.querySelectorAll('[data-lang]');
    for (var i = 0; i < segs.length; i++) {
      segs[i].classList.toggle('on', segs[i].getAttribute('data-lang') === lang);
      segs[i].addEventListener('click', function (e) { e.preventDefault(); var l = this.getAttribute('data-lang'); if (l !== lang) setLang(l); });
    }
  }
  window.NOCI18N = { lang: lang, t: t, set: setLang };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { bindToggle(); start(); });
  else { bindToggle(); start(); }
})();
