'use strict';
/**
 * Fungsi pengambil data dari satu router. Semua fungsi menerima "client"
 * yang punya method get(oids), getChunked(oids), walk(base).
 */
const O = require('./oids');

const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'bigint' ? Number(v) : Number(v);
  return Number.isFinite(n) ? n : null;
};
const round = (v, d = 1) => (v === null ? null : Math.round(v * 10 ** d) / 10 ** d);

/* ---------------- Info perangkat ---------------- */
async function collectInfo(c) {
  const r = await c.get([O.sysDescr, O.sysName, O.mtxrLicVersion, O.mtxrSerialNumber, O.mtxrFirmwareVersion, O.mtxrBoardName]);
  const descr = String(r[O.sysDescr] || '').trim();
  // v6: "RouterOS RB951Ui-2HnD", v7: "RouterOS RB450Gx4 7.23.7 (long-term)"
  const model = descr.replace(/^RouterOS\s*/i, '').replace(/\s+\d+\.\d+.*$/, '').trim() || null;
  let ros = r[O.mtxrLicVersion] ? String(r[O.mtxrLicVersion]).trim() : null;
  if (!ros) {
    const m = descr.match(/\b(\d+\.\d+(?:\.\d+)?)\b/);
    ros = m ? m[1] : null;
  }
  return {
    sys_name: r[O.sysName] || null,
    model,
    board: r[O.mtxrBoardName] || model,
    ros_version: ros,
    firmware: r[O.mtxrFirmwareVersion] || null,
    serial: r[O.mtxrSerialNumber] || null,
  };
}

/* ---------------- CPU, RAM, disk, uptime ---------------- */
async function collectResource(c) {
  const [cpuRows, storRows, up] = await Promise.all([
    c.walk(O.hrProcessorLoad),
    c.walk(O.hrStorageEntry),
    c.get([O.hrSystemUptime, O.sysUpTime]),
  ]);

  const loads = cpuRows.map((x) => num(x.value)).filter((v) => v !== null);
  const cpu = loads.length ? round(loads.reduce((a, b) => a + b, 0) / loads.length) : null;

  // hrStorageEntry: index = "<kolom>.<idx>"
  const st = {};
  for (const row of storRows) {
    const [col, idx] = row.index.split('.');
    (st[idx] ||= {})[col] = row.value;
  }
  let mem = null;
  let disk = null;
  for (const [idx, s] of Object.entries(st)) {
    const type = String(s['2'] || '');
    const descr = String(s['3'] || '').toLowerCase();
    const unit = num(s['4']) || 1;
    const entry = { total: (num(s['5']) || 0) * unit, used: (num(s['6']) || 0) * unit };
    if (!mem && (type === O.hrStorageRam || idx === '65536' || descr.includes('memory'))) mem = entry;
    else if (!disk && (type === O.hrStorageFixedDisk || idx === '131072' || descr.includes('disk'))) disk = entry;
  }

  const ticks = num(up[O.hrSystemUptime]) ?? num(up[O.sysUpTime]);
  return {
    cpu,
    cpuCount: loads.length || null,
    memUsed: mem ? mem.used : null,
    memTotal: mem ? mem.total : null,
    diskUsed: disk ? disk.used : null,
    diskTotal: disk ? disk.total : null,
    uptime: ticks === null ? null : Math.floor(ticks / 100),
  };
}

/* ---------------- Suhu & voltase ---------------- */
async function collectHealth(c) {
  const out = { temperature: null, cpuTemperature: null, voltage: null };

  // RouterOS v7: gauge table
  let rows = [];
  try {
    rows = await c.walk(O.mtxrGaugeEntry);
  } catch (_) {
    rows = [];
  }
  if (rows.length) {
    const g = {};
    for (const row of rows) {
      const [col, idx] = row.index.split('.');
      (g[idx] ||= {})[col] = row.value;
    }
    for (const x of Object.values(g)) {
      const name = String(x['2'] || '').toLowerCase();
      const val = num(x['3']);
      const unit = num(x['4']); // 1=celsius 2=rpm 3=dV 4=dA 5=dW 6=status
      if (val === null) continue;
      if (unit === 1) {
        if (/cpu/.test(name)) {
          if (out.cpuTemperature === null) out.cpuTemperature = val;
        } else if (out.temperature === null && /temp/.test(name)) {
          out.temperature = val;
        }
      } else if (unit === 3 && out.voltage === null && /volt/.test(name)) {
        out.voltage = round(val / 10);
      }
    }
  }

  // RouterOS v6 (atau v7 tanpa gauge): skalar bersatuan 0,1
  if (out.temperature === null || out.cpuTemperature === null || out.voltage === null) {
    const r = await c.get([O.mtxrHlTemperature, O.mtxrHlProcessorTemperature, O.mtxrHlVoltage]);
    const t = num(r[O.mtxrHlTemperature]);
    const ct = num(r[O.mtxrHlProcessorTemperature]);
    const v = num(r[O.mtxrHlVoltage]);
    if (out.temperature === null && t) out.temperature = round(t / 10);
    if (out.cpuTemperature === null && ct) out.cpuTemperature = round(ct / 10);
    if (out.voltage === null && v) out.voltage = round(v / 10);
  }
  return out;
}

/* ---------------- Interface & PPPoE dari IF-MIB ---------------- */
/**
 * Mengembalikan interface statis (bukan dinamis "<...>") dan jumlah sesi PPPoE server
 * yang terlihat sebagai interface dinamis "<pppoe-username>" berstatus up.
 */
async function discoverInterfaces(c) {
  const [names, opers] = await Promise.all([c.walk(O.ifName, 50), c.walk(O.ifOperStatus, 50)]);
  const operBy = new Map(opers.map((o) => [o.index, num(o.value)]));
  const list = [];
  let pppoe = 0;
  for (const row of names) {
    const name = String(row.value);
    const oper = operBy.get(row.index);
    if (/^<pppoe-/i.test(name)) {
      if (oper === null || oper === undefined || oper === 1) pppoe++;
    } else if (!name.startsWith('<')) {
      list.push({ index: Number(row.index), name, oper: oper ?? null, type: null });
    }
  }
  if (list.length) {
    const t = await c.getChunked(list.map((x) => `${O.ifType}.${x.index}`));
    for (const x of list) x.type = num(t[`${O.ifType}.${x.index}`]);
  }
  return { interfaces: list, pppoeFromInterfaces: pppoe };
}

/* ---------------- Hotspot dari simple queue dinamis ---------------- */
async function countHotspotFromQueues(c) {
  const rows = await c.walk(O.mtxrQueueSimpleName, 50);
  return rows.filter((r) => /^<hotspot-/i.test(String(r.value))).length;
}

/** Hitung user aktif PPPoE & hotspot (hanya baca SNMP) */
async function collectCounts(c, pppoeFromInterfaces) {
  const res = { pppoe: pppoeFromInterfaces, pppoeSource: 'interface', hotspot: null, hotspotSource: null };
  try {
    res.hotspot = await countHotspotFromQueues(c);
    res.hotspotSource = 'queue';
  } catch (_) {}
  return res;
}

/* ---------------- Deteksi WAN (default route 0.0.0.0/0) ---------------- */
/**
 * Mengembalikan ifIndex interface yang dipakai default route aktif.
 * Dicoba berurutan: ipCidrRouteTable, inetCidrRouteTable, ipRouteTable.
 */
async function detectWan(c) {
  const uniq = (arr) => [...new Set(arr.map(num).filter((v) => v && v > 0))];

  // 1) IP-FORWARD-MIB ipCidrRouteTable (index = tujuan.mask.tos.gateway).
  //    RouterOS 7 memberi ifIndex 0 untuk route via gateway -> cari interface dari
  //    route "connected" yang subnetnya memuat alamat gateway.
  try {
    const rows = await c.walk(O.ipCidrRouteIfIndex);
    const toInt = (a) => ((a[0] << 24) >>> 0) + (a[1] << 16) + (a[2] << 8) + a[3];
    const routes = rows
      .map((r) => {
        const p = r.index.split('.').map(Number);
        if (p.length < 13) return null;
        return { dest: toInt(p.slice(0, 4)), mask: toInt(p.slice(4, 8)), hop: toInt(p.slice(9, 13)), ifIndex: num(r.value) || 0 };
      })
      .filter(Boolean);
    const found = [];
    for (const d of routes.filter((r) => r.dest === 0 && r.mask === 0)) {
      if (d.ifIndex > 0) {
        found.push(d.ifIndex);
        continue;
      }
      const conn = routes
        .filter((r) => r.ifIndex > 0 && r.mask !== 0 && ((d.hop & r.mask) >>> 0) === ((r.dest & r.mask) >>> 0))
        .sort((x, y) => y.mask - x.mask)[0];
      if (conn) found.push(conn.ifIndex);
    }
    const idx = uniq(found);
    if (idx.length) return { ifIndexes: idx, source: 'ipCidrRouteTable' };
  } catch (_) {}

  // 2) inetCidrRouteTable: ipv4(1) len(4) 0.0.0.0 prefix 0
  try {
    const base = `${O.inetCidrRouteIfIndex}.1.4.0.0.0.0.0`;
    const rows = await c.walk(base);
    const idx = uniq(rows.map((r) => r.value));
    if (idx.length) return { ifIndexes: idx, source: 'inetCidrRouteTable' };
  } catch (_) {}

  // 3) RFC1213 ipRouteTable
  try {
    const oid = `${O.ipRouteIfIndex}.0.0.0.0`;
    const r = await c.get([oid]);
    const idx = uniq([r[oid]]);
    if (idx.length) return { ifIndexes: idx, source: 'ipRouteTable' };
  } catch (_) {}

  // 4) Cadangan: interface yang punya IP publik / CGNAT (bukan IP privat)
  try {
    const rows = await c.walk(O.ipAdEntIfIndex);
    const isPrivate = (ip) => {
      const [a, b] = ip.split('.').map(Number);
      return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || a === 0;
    };
    const idx = uniq(rows.filter((r) => !isPrivate(r.index)).map((r) => r.value));
    if (idx.length) return { ifIndexes: idx, source: 'ipAddress' };
  } catch (_) {}

  return { ifIndexes: [], source: null };
}

/** Data mentah untuk diagnosa deteksi WAN */
async function debugWan(c) {
  const out = {};
  const bases = {
    ipCidrRouteIfIndex: O.ipCidrRouteIfIndex,
    inetCidrRouteIfIndex: O.inetCidrRouteIfIndex,
    ipRouteIfIndex: O.ipRouteIfIndex,
    ipAdEntIfIndex: O.ipAdEntIfIndex,
    ipForwardAll: '1.3.6.1.2.1.4.24',
  };
  for (const [k, b] of Object.entries(bases)) {
    try {
      const rows = await c.walk(b);
      out[k] = { count: rows.length, rows: rows.slice(0, 40).map((r) => [r.oid, String(r.value)]) };
    } catch (e) {
      out[k] = { error: e.message };
    }
  }
  return out;
}

/* ---------------- Counter trafik ---------------- */
async function collectTraffic(c, ifaces) {
  const oids = [];
  for (const f of ifaces) {
    oids.push(`${O.ifHCInOctets}.${f.if_index}`, `${O.ifHCOutOctets}.${f.if_index}`, `${O.ifOperStatus}.${f.if_index}`);
  }
  const r = await c.getChunked(oids, 30);
  return ifaces.map((f) => {
    const rx = r[`${O.ifHCInOctets}.${f.if_index}`];
    const tx = r[`${O.ifHCOutOctets}.${f.if_index}`];
    return {
      id: f.id,
      if_index: f.if_index,
      rx: typeof rx === 'bigint' ? rx : rx === null || rx === undefined ? null : BigInt(Math.trunc(Number(rx))),
      tx: typeof tx === 'bigint' ? tx : tx === null || tx === undefined ? null : BigInt(Math.trunc(Number(tx))),
      oper: num(r[`${O.ifOperStatus}.${f.if_index}`]),
    };
  });
}

module.exports = {
  collectInfo,
  collectResource,
  collectHealth,
  discoverInterfaces,
  collectCounts,
  detectWan,
  debugWan,
  collectTraffic,
};
