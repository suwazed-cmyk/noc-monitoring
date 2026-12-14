'use strict';
/**
 * Agen SNMP tiruan yang meniru MikroTik RouterOS (untuk uji tanpa router asli).
 * Jalankan: node test/fake-agent.js [port] [community]
 * Lalu tambahkan router host=127.0.0.1 port=16161 community=public di dashboard.
 */
const snmp = require('net-snmp');
const O = require('../src/oids');

const port = Number(process.argv[2] || 16161);
const community = process.argv[3] || 'public';
const T = snmp.ObjectType;
const RO = snmp.MaxAccess['read-only'];

const agent = snmp.createAgent({ port, address: '127.0.0.1', disableAuthorization: false }, (err) => {
  if (err) console.error(err);
});
agent.getAuthorizer().addCommunity(community);
const mib = agent.getMib();

function scalar(name, fullOid, type, value) {
  const oid = fullOid.replace(/\.0$/, '');
  mib.registerProvider({ name, type: snmp.MibProviderType.Scalar, oid, scalarType: type, maxAccess: RO });
  mib.setScalarValue(name, value);
}
function table(name, entryOid, columns, rows) {
  mib.registerProvider({
    name,
    type: snmp.MibProviderType.Table,
    oid: entryOid,
    maxAccess: snmp.MaxAccess['not-accessible'],
    tableColumns: columns.map((c) => ({ number: c.n, name: c.name, type: c.type, maxAccess: c.index ? snmp.MaxAccess['not-accessible'] : RO })),
    tableIndex: [{ columnName: columns.find((c) => c.index).name }],
  });
  for (const r of rows) mib.addTableRow(name, r);
}

const u64 = (n) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(n));
  return b;
};
const start = Date.now();
scalar('sysDescr', O.sysDescr, T.OctetString, 'RouterOS RB4011iGS+');
scalar('sysName', O.sysName, T.OctetString, 'Tiruan-Cabang');
scalar('sysUpTime', O.sysUpTime, T.TimeTicks, 100);
scalar('hrSystemUptime', O.hrSystemUptime, T.TimeTicks, 123456700);
scalar('mtxrLicVersion', O.mtxrLicVersion, T.OctetString, '7.16.2');
scalar('mtxrSerial', O.mtxrSerialNumber, T.OctetString, 'HEX0001');
scalar('mtxrFirmware', O.mtxrFirmwareVersion, T.OctetString, '7.16.2');
scalar('mtxrBoard', O.mtxrBoardName, T.OctetString, 'RB4011iGS+');

// hrProcessorTable entry 1.3.6.1.2.1.25.3.3.1 (kolom 2 = load)
const cpuRows = [1, 2, 3, 4].map((i) => [i, i * 5]);
table('hrProcessor', '1.3.6.1.2.1.25.3.3.1', [
  { n: 1, name: 'hrProcIdx', type: T.Integer, index: true },
  { n: 2, name: 'hrProcessorLoad', type: T.Integer },
], cpuRows);

table('hrStorage', O.hrStorageEntry, [
  { n: 1, name: 'hrStorageIndex', type: T.Integer, index: true },
  { n: 2, name: 'hrStorageType', type: T.OID },
  { n: 3, name: 'hrStorageDescr', type: T.OctetString },
  { n: 4, name: 'hrStorageAllocationUnits', type: T.Integer },
  { n: 5, name: 'hrStorageSize', type: T.Integer },
  { n: 6, name: 'hrStorageUsed', type: T.Integer },
], [
  [65536, O.hrStorageRam, 'main memory', 1024, 1048576, 262144],
  [131072, O.hrStorageFixedDisk, 'system disk', 1024, 524288, 131072],
]);

table('gauge', O.mtxrGaugeEntry, [
  { n: 1, name: 'gIdx', type: T.Integer, index: true },
  { n: 2, name: 'gName', type: T.OctetString },
  { n: 3, name: 'gValue', type: T.Integer },
  { n: 4, name: 'gUnit', type: T.Integer },
], [
  [13, 'voltage', 241, 3],
  [14, 'temperature', 39, 1],
  [17, 'cpu-temperature', 52, 1],
]);

const ifaces = [
  [1, 'ether1-wan', 6],
  [2, 'ether2-lan', 6],
  [3, 'bridge-hotspot', 209],
  [4, 'vlan100', 135],
];
for (let i = 0; i < 25; i++) ifaces.push([100 + i, `<pppoe-user${i}>`, 23]);

table('ifTable', '1.3.6.1.2.1.2.2.1', [
  { n: 1, name: 'ifIndex', type: T.Integer, index: true },
  { n: 3, name: 'ifType', type: T.Integer },
  { n: 8, name: 'ifOperStatus', type: T.Integer },
], ifaces.map(([i, , t]) => [i, t, 1]));

table('ifXTable', '1.3.6.1.2.1.31.1.1.1', [
  { n: 99, name: 'ifXIndex', type: T.Integer, index: true },
  { n: 1, name: 'ifName', type: T.OctetString },
  { n: 6, name: 'ifHCInOctets', type: T.Counter64 },
  { n: 10, name: 'ifHCOutOctets', type: T.Counter64 },
], ifaces.map(([i, n]) => [i, n, u64(0), u64(0)]));

const users = Array.from({ length: 12 }, (_, i) => [i + 1, `<hotspot-voucher${i}>`]);
table('queue', '1.3.6.1.4.1.14988.1.1.2.1.1', [
  { n: 1, name: 'qIdx', type: T.Integer, index: true },
  { n: 2, name: 'qName', type: T.OctetString },
], users);

// Default route 0.0.0.0/0 (ipRouteIfIndex.0.0.0.0). Awal: ether2 (index 2).
// Ganti WAN saat agen berjalan: echo 1 > /tmp/fake-wan  (1 = ether1, 2 = ether2)
scalar('ipRouteIfIndexDefault', '1.3.6.1.2.1.4.21.1.2.0.0.0.0', T.Integer, 2);
const fs = require('fs');
setInterval(() => {
  try {
    const v = parseInt(fs.readFileSync('/tmp/fake-wan', 'utf8'), 10);
    if (v) mib.setScalarValue('ipRouteIfIndexDefault', v);
  } catch (_) {}
}, 1000);

// Naikkan counter trafik & ubah CPU tiap detik
const rx = new Map(ifaces.map(([i]) => [i, 0]));
const tx = new Map(ifaces.map(([i]) => [i, 0]));
setInterval(() => {
  const t = (Date.now() - start) / 1000;
  for (const [i] of ifaces) {
    const base = i === 1 ? 40e6 : i === 2 ? 25e6 : 2e6;
    rx.set(i, rx.get(i) + Math.round((base * (1 + 0.4 * Math.sin(t / 15 + i))) / 8));
    tx.set(i, tx.get(i) + Math.round((base * 0.3 * (1 + 0.5 * Math.cos(t / 11 + i))) / 8));
    mib.setTableSingleCell('ifXTable', 6, [i], u64(rx.get(i)));
    mib.setTableSingleCell('ifXTable', 10, [i], u64(tx.get(i)));
  }
  for (const [i] of cpuRows) mib.setTableSingleCell('hrProcessor', 2, [i], Math.round(20 + 15 * Math.sin(t / 20 + i)));
  mib.setScalarValue('hrSystemUptime', 123456700 + Math.round(t * 100));
}, 1000);

console.log(`Agen SNMP tiruan MikroTik di udp/127.0.0.1:${port} community=${community}`);
