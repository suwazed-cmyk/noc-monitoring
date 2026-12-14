'use strict';
/* Uji collector dengan router SNMP tiruan (RouterOS v6 & v7). Jalankan: npm test */
const assert = require('assert');
const C = require('../src/collector');
const O = require('../src/oids');

class FakeClient {
  constructor(data) {
    this.data = data; // { oid: value }
    this.oids = Object.keys(data).sort(cmpOid);
  }
  async get(oids) {
    const out = {};
    for (const o of oids) out[o] = o in this.data ? this.data[o] : null;
    return out;
  }
  async getChunked(oids) {
    return this.get(oids);
  }
  async walk(base) {
    return this.oids
      .filter((o) => o.startsWith(base + '.'))
      .map((o) => ({ oid: o, index: o.slice(base.length + 1), value: this.data[o] }));
  }
}
function cmpOid(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] ?? -1) !== (y[i] ?? -1)) return (x[i] ?? -1) - (y[i] ?? -1);
  }
  return 0;
}

function baseRouter(extra) {
  const d = {
    [O.sysDescr]: 'RouterOS RB750Gr3',
    [O.sysName]: 'Cabang-A',
    [O.sysUpTime]: 360000,
    [O.hrSystemUptime]: 8640000, // 1 hari
    [O.mtxrSerialNumber]: 'ABC123',
    [O.mtxrFirmwareVersion]: '6.49.10',
    [O.mtxrBoardName]: 'hEX',
    [`${O.hrProcessorLoad}.1`]: 10,
    [`${O.hrProcessorLoad}.2`]: 30,
    [`${O.hrStorageEntry}.2.65536`]: O.hrStorageRam,
    [`${O.hrStorageEntry}.3.65536`]: 'main memory',
    [`${O.hrStorageEntry}.4.65536`]: 1024,
    [`${O.hrStorageEntry}.5.65536`]: 262144,
    [`${O.hrStorageEntry}.6.65536`]: 65536,
    [`${O.hrStorageEntry}.2.131072`]: O.hrStorageFixedDisk,
    [`${O.hrStorageEntry}.3.131072`]: 'system disk',
    [`${O.hrStorageEntry}.4.131072`]: 1024,
    [`${O.hrStorageEntry}.5.131072`]: 16384,
    [`${O.hrStorageEntry}.6.131072`]: 4096,
    // interface
    [`${O.ifName}.1`]: 'ether1-wan',
    [`${O.ifName}.2`]: 'ether2-lan',
    [`${O.ifName}.3`]: 'bridge-hotspot',
    [`${O.ifName}.20`]: '<pppoe-budi>',
    [`${O.ifName}.21`]: '<pppoe-ani>',
    [`${O.ifName}.22`]: '<pppoe-statis-off>',
    [`${O.ifName}.23`]: '<l2tp-vpn>',
    [`${O.ifOperStatus}.1`]: 1,
    [`${O.ifOperStatus}.2`]: 1,
    [`${O.ifOperStatus}.3`]: 1,
    [`${O.ifOperStatus}.20`]: 1,
    [`${O.ifOperStatus}.21`]: 1,
    [`${O.ifOperStatus}.22`]: 2,
    [`${O.ifOperStatus}.23`]: 1,
    [`${O.ifType}.1`]: 6,
    [`${O.ifType}.2`]: 6,
    [`${O.ifType}.3`]: 209,
    [`${O.ifHCInOctets}.1`]: 1000000n,
    [`${O.ifHCOutOctets}.1`]: 500000n,
    // queue hotspot
    [`${O.mtxrQueueSimpleName}.1`]: '<hotspot-user1>',
    [`${O.mtxrQueueSimpleName}.2`]: '<hotspot-user2>',
    [`${O.mtxrQueueSimpleName}.3`]: '<pppoe-budi>',
    [`${O.mtxrQueueSimpleName}.4`]: 'limit-kantor',
  };
  return Object.assign(d, extra);
}

(async () => {
  /* ---- RouterOS v6: health skalar, tanpa script ---- */
  const v6 = new FakeClient(
    baseRouter({
      [O.mtxrLicVersion]: '6.49.10',
      [O.mtxrHlTemperature]: 385,
      [O.mtxrHlProcessorTemperature]: 512,
      [O.mtxrHlVoltage]: 241,
    })
  );
  const info6 = await C.collectInfo(v6);
  assert.strictEqual(info6.ros_version, '6.49.10');
  assert.strictEqual(info6.model, 'RB750Gr3');
  assert.strictEqual(info6.board, 'hEX');

  const res6 = await C.collectResource(v6);
  assert.strictEqual(res6.cpu, 20);
  assert.strictEqual(res6.memTotal, 262144 * 1024);
  assert.strictEqual(res6.memUsed, 65536 * 1024);
  assert.strictEqual(res6.diskTotal, 16384 * 1024);
  assert.strictEqual(res6.uptime, 86400);

  const h6 = await C.collectHealth(v6);
  assert.deepStrictEqual(h6, { temperature: 38.5, cpuTemperature: 51.2, voltage: 24.1 });

  const d6 = await C.discoverInterfaces(v6);
  assert.deepStrictEqual(d6.interfaces.map((x) => x.name), ['ether1-wan', 'ether2-lan', 'bridge-hotspot']);
  assert.strictEqual(d6.interfaces[2].type, 209);
  assert.strictEqual(d6.pppoeFromInterfaces, 2, 'pppoe hanya yang up');

  const k6 = await C.collectCounts(v6, d6.pppoeFromInterfaces);
  assert.deepStrictEqual(k6, { pppoe: 2, pppoeSource: 'interface', hotspot: 2, hotspotSource: 'queue' });

  const tr = await C.collectTraffic(v6, [{ id: 7, if_index: 1 }]);
  assert.strictEqual(tr[0].rx, 1000000n);
  assert.strictEqual(tr[0].oper, 1);

  /* ---- RouterOS v7: gauge table + script ---- */
  const v7 = new FakeClient(
    baseRouter({
      [O.sysDescr]: 'RouterOS RB5009UG+S+',
      [O.mtxrLicVersion]: '7.16.2',
      [`${O.mtxrGaugeEntry}.2.13`]: 'voltage',
      [`${O.mtxrGaugeEntry}.3.13`]: 243,
      [`${O.mtxrGaugeEntry}.4.13`]: 3,
      [`${O.mtxrGaugeEntry}.2.14`]: 'temperature',
      [`${O.mtxrGaugeEntry}.3.14`]: 41,
      [`${O.mtxrGaugeEntry}.4.14`]: 1,
      [`${O.mtxrGaugeEntry}.2.17`]: 'cpu-temperature',
      [`${O.mtxrGaugeEntry}.3.17`]: 55,
      [`${O.mtxrGaugeEntry}.4.17`]: 1,
      [`${O.mtxrGaugeEntry}.2.7001`]: 'fan1-speed',
      [`${O.mtxrGaugeEntry}.3.7001`]: 4000,
      [`${O.mtxrGaugeEntry}.4.7001`]: 2,
    })
  );
  const h7 = await C.collectHealth(v7);
  assert.deepStrictEqual(h7, { temperature: 41, cpuTemperature: 55, voltage: 24.3 });
  const info7 = await C.collectInfo(v7);
  assert.strictEqual(info7.ros_version, '7.16.2');
  const d7 = await C.discoverInterfaces(v7);
  const k7 = await C.collectCounts(v7, d7.pppoeFromInterfaces);
  assert.deepStrictEqual(k7, { pppoe: 2, pppoeSource: 'interface', hotspot: 2, hotspotSource: 'queue' });

  /* ---- CHR / x86 tanpa sensor ---- */
  const chr = new FakeClient(baseRouter({ [O.sysDescr]: 'RouterOS CHR', [O.mtxrBoardName]: undefined }));
  delete chr.data[O.mtxrBoardName];
  const hc = await C.collectHealth(chr);
  assert.deepStrictEqual(hc, { temperature: null, cpuTemperature: null, voltage: null });
  const ic = await C.collectInfo(chr);
  assert.strictEqual(ic.board, 'CHR');

  /* ---- Deteksi WAN ---- */
  const w1 = new FakeClient(baseRouter({ [`${O.ipCidrRouteIfIndex}.0.0.0.0.0.0.0.0.0.100.64.0.1`]: 2, [`${O.ipCidrRouteIfIndex}.10.0.0.0.255.0.0.0.0.0.0.0.0`]: 5 }));
  assert.deepStrictEqual(await C.detectWan(w1), { ifIndexes: [2], source: 'ipCidrRouteTable' });
  // RouterOS 7: default route ifIndex 0, gateway 100.64.0.1 ada di subnet connected ether2 (idx 3)
  const w1b = new FakeClient(baseRouter({
    [`${O.ipCidrRouteIfIndex}.0.0.0.0.0.0.0.0.0.100.64.0.1`]: 0,
    [`${O.ipCidrRouteIfIndex}.100.64.0.0.255.192.0.0.0.0.0.0.0`]: 3,
    [`${O.ipCidrRouteIfIndex}.172.39.0.1.255.255.255.255.0.0.0.0.0`]: 18,
    [`${O.ipCidrRouteIfIndex}.10.10.10.0.255.255.254.0.0.0.0.0.0`]: 10,
    [`${O.ipAdEntIfIndex}.172.39.0.140`]: 18,
  }));
  assert.deepStrictEqual(await C.detectWan(w1b), { ifIndexes: [3], source: 'ipCidrRouteTable' });
  const w2 = new FakeClient(baseRouter({ [`${O.inetCidrRouteIfIndex}.1.4.0.0.0.0.0.2.0.0.1.4.192.168.1.1`]: 1 }));
  assert.deepStrictEqual(await C.detectWan(w2), { ifIndexes: [1], source: 'inetCidrRouteTable' });
  const w3 = new FakeClient(baseRouter({ [`${O.ipRouteIfIndex}.0.0.0.0`]: 1 }));
  assert.deepStrictEqual(await C.detectWan(w3), { ifIndexes: [1], source: 'ipRouteTable' });
  const w4 = new FakeClient(baseRouter({}));
  assert.deepStrictEqual(await C.detectWan(w4), { ifIndexes: [], source: null });

  console.log('Semua uji collector lulus ✔');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
