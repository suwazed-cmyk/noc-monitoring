'use strict';
// OID standar + MIKROTIK-MIB (1.3.6.1.4.1.14988) yang dipakai aplikasi.
// Berlaku untuk RouterOS v6 dan v7 (dengan fallback di collector bila berbeda).
module.exports = {
  // SNMPv2-MIB
  sysDescr: '1.3.6.1.2.1.1.1.0',
  sysUpTime: '1.3.6.1.2.1.1.3.0',
  sysName: '1.3.6.1.2.1.1.5.0',

  // IF-MIB
  ifType: '1.3.6.1.2.1.2.2.1.3',
  ifOperStatus: '1.3.6.1.2.1.2.2.1.8',
  ifName: '1.3.6.1.2.1.31.1.1.1.1',
  ifHCInOctets: '1.3.6.1.2.1.31.1.1.1.6',
  ifHCOutOctets: '1.3.6.1.2.1.31.1.1.1.10',

  // IP-MIB / IP-FORWARD-MIB: tabel routing (deteksi WAN dari default route)
  ipRouteIfIndex: '1.3.6.1.2.1.4.21.1.2', // RFC1213, index = tujuan
  ipCidrRouteIfIndex: '1.3.6.1.2.1.4.24.4.1.5', // index = tujuan.mask.tos.nexthop
  inetCidrRouteIfIndex: '1.3.6.1.2.1.4.24.7.1.7', // index = tipe.len.tujuan.prefix....

  ipAdEntIfIndex: '1.3.6.1.2.1.4.20.1.2', // index = alamat IP interface

  // HOST-RESOURCES-MIB
  hrSystemUptime: '1.3.6.1.2.1.25.1.1.0',
  hrStorageEntry: '1.3.6.1.2.1.25.2.3.1', // .2 type .3 descr .4 unit .5 size .6 used
  hrStorageRam: '1.3.6.1.2.1.25.2.1.2',
  hrStorageFixedDisk: '1.3.6.1.2.1.25.2.1.4',
  hrProcessorLoad: '1.3.6.1.2.1.25.3.3.1.2',

  // MIKROTIK-MIB: health (RouterOS v6, satuan 0,1)
  mtxrHlVoltage: '1.3.6.1.4.1.14988.1.1.3.8.0',
  mtxrHlTemperature: '1.3.6.1.4.1.14988.1.1.3.10.0',
  mtxrHlProcessorTemperature: '1.3.6.1.4.1.14988.1.1.3.11.0',
  // MIKROTIK-MIB: gauge table (RouterOS v7) .2 name .3 value .4 unit
  mtxrGaugeEntry: '1.3.6.1.4.1.14988.1.1.3.100.1',

  // MIKROTIK-MIB: info
  mtxrLicVersion: '1.3.6.1.4.1.14988.1.1.4.4.0', // versi RouterOS
  mtxrSerialNumber: '1.3.6.1.4.1.14988.1.1.7.3.0',
  mtxrFirmwareVersion: '1.3.6.1.4.1.14988.1.1.7.4.0',
  mtxrBoardName: '1.3.6.1.4.1.14988.1.1.7.8.0',

  // MIKROTIK-MIB: queue simple (fallback hitung hotspot)
  mtxrQueueSimpleName: '1.3.6.1.4.1.14988.1.1.2.1.1.2',

};
