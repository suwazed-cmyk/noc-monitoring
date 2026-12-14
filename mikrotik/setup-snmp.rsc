# =====================================================================
#  Setup SNMP MikroTik untuk "MikroTik SNMP Monitor" (HANYA BACA)
#  Berlaku untuk RouterOS v6 dan v7.
#  GANTI 203.0.113.50 dengan IP publik VPS Anda
#  (atau IP VPN VPS, misal 10.10.0.1, jika router terhubung lewat VPN).
# =====================================================================

# 1. Aktifkan SNMP
/snmp set enabled=yes

# 2. Community bawaan "public" sudah read-only (write-access=no).
#    Batasi supaya hanya VPS yang boleh membaca:
/snmp community set [find default=yes] read-access=yes write-access=no addresses=203.0.113.50/32

# 3. Firewall: izinkan UDP 161 hanya dari VPS
/ip firewall filter add chain=input protocol=udp dst-port=161 src-address=203.0.113.50 \
    action=accept comment="SNMP dari VPS monitor"
/ip firewall filter move [find comment="SNMP dari VPS monitor"] 0

# 4. Izinkan ping (ICMP) dari VPS untuk pengukuran latensi
/ip firewall filter add chain=input protocol=icmp src-address=203.0.113.50 \
    action=accept comment="Ping dari VPS monitor"
/ip firewall filter move [find comment="Ping dari VPS monitor"] 0

# Selesai. Di dashboard cukup isi IP router dan port 161.
#
# Hitungan user (tanpa script, tanpa write):
#   PPPoE  = interface dinamis <pppoe-...> yang up (akurat untuk PPPoE server)
#   Hotspot= simple queue dinamis <hotspot-...> (perkiraan; queue hanya ada jika
#            user/profil hotspot punya rate-limit), contoh:
#            /ip hotspot user profile set [find] rate-limit=10M/10M
#
# Opsional - community sendiri selain "public" (isi di "Pengaturan lanjutan"):
# /snmp community add name=nocmon-RAHASIA addresses=203.0.113.50/32 read-access=yes write-access=no
