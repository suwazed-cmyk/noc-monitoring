'use strict';
/**
 * Monitoring OLT GPON (saat ini: C-Data, enterprise 17409) via SNMP read-only.
 * Data: info OLT, trafik port, modul PON, daftar ONU (status, redaman, suhu, trafik, sebab mati).
 */
const EventEmitter = require('events');
const db = require('./db');
const config = require('./config');
const { SnmpClient, isTimeout } = require('./snmp');

db.exec(`
CREATE TABLE IF NOT EXISTS olts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, host TEXT NOT NULL, port INTEGER NOT NULL DEFAULT 161,
  snmp_version TEXT NOT NULL DEFAULT '2c', community TEXT,
  v3_user TEXT, v3_level TEXT, v3_auth_proto TEXT, v3_auth_key TEXT, v3_priv_proto TEXT, v3_priv_key TEXT,
  enabled INTEGER NOT NULL DEFAULT 1, auto_name INTEGER NOT NULL DEFAULT 0,
  sys_name TEXT, vendor TEXT, model TEXT, firmware TEXT, serial TEXT,
  status TEXT NOT NULL DEFAULT 'unknown', last_seen INTEGER, last_error TEXT,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
CREATE TABLE IF NOT EXISTS olt_onus (
  olt_id INTEGER NOT NULL REFERENCES olts(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL, port TEXT, onu_no INTEGER, name TEXT, sn TEXT, vendor TEXT, model TEXT, hw TEXT, sw TEXT,
  status INTEGER, rx REAL, tx REAL, bias REAL, volt REAL, temp REAL, olt_rx REAL,
  online_secs INTEGER, last_down TEXT, last_cause TEXT, present INTEGER NOT NULL DEFAULT 1,
  first_seen INTEGER, updated_at INTEGER,
  PRIMARY KEY (olt_id, idx)
);
CREATE TABLE IF NOT EXISTS olt_samples (
  olt_id INTEGER NOT NULL REFERENCES olts(id) ON DELETE CASCADE,
  ts INTEGER NOT NULL, rx_bps REAL, tx_bps REAL, online INTEGER, total INTEGER
);
CREATE INDEX IF NOT EXISTS idx_olt_samples ON olt_samples(olt_id, ts);
CREATE TABLE IF NOT EXISTS olt_onu_samples (
  olt_id INTEGER NOT NULL REFERENCES olts(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL, ts INTEGER NOT NULL, rx REAL, olt_rx REAL, temp REAL
);
CREATE INDEX IF NOT EXISTS idx_onu_samples ON olt_onu_samples(olt_id, idx, ts);
CREATE TABLE IF NOT EXISTS olt_onu_traffic (
  olt_id INTEGER NOT NULL REFERENCES olts(id) ON DELETE CASCADE,
  idx INTEGER NOT NULL, ts INTEGER NOT NULL, rx_bps REAL, tx_bps REAL
);
CREATE INDEX IF NOT EXISTS idx_onu_traffic ON olt_onu_traffic(olt_id, idx, ts);
CREATE TABLE IF NOT EXISTS olt_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  olt_id INTEGER NOT NULL REFERENCES olts(id) ON DELETE CASCADE,
  idx INTEGER, ts INTEGER NOT NULL, type TEXT NOT NULL, cause TEXT, name TEXT
);
CREATE INDEX IF NOT EXISTS idx_olt_events ON olt_events(olt_id, ts);
`);
if (!db.prepare('PRAGMA table_info(olt_onus)').all().some((c) => c.name === 'distance')) db.exec('ALTER TABLE olt_onus ADD COLUMN distance INTEGER');
{
  // riwayat CPU / memori / suhu OLT
  const cols = db.prepare('PRAGMA table_info(olt_samples)').all().map((c) => c.name);
  for (const c of ['cpu', 'mem', 'temp']) if (!cols.includes(c)) db.exec(`ALTER TABLE olt_samples ADD COLUMN ${c} REAL`);
}

/* ---------------- OID ---------------- */
const STD = {
  sysObjectID: '1.3.6.1.2.1.1.2.0',
  sysName: '1.3.6.1.2.1.1.5.0',
  sysUpTime: '1.3.6.1.2.1.1.3.0',
  ifName: '1.3.6.1.2.1.31.1.1.1.1',
  ifOper: '1.3.6.1.2.1.2.2.1.8',
  ifHighSpeed: '1.3.6.1.2.1.31.1.1.1.15',
  ifHCIn: '1.3.6.1.2.1.31.1.1.1.6',
  ifHCOut: '1.3.6.1.2.1.31.1.1.1.10',
};
const E = '1.3.6.1.4.1.17409.';
const CDATA = {
  model: E + '2.3.1.2.1.1.2.1',
  firmware: E + '2.3.1.3.1.1.8.1.0',
  serial: E + '2.3.1.3.1.1.12.1.0',
  sfp: E + '2.3.3.5.1',
  onu: E + '2.8.4.1.1.', // .2 nama .3 SN .5 vendor .6 model .7 status .9 jarak (m) .12 lama online .14 hw .102 waktu mati .103 sebab
  onuSw: E + '2.8.4.2.1.2',
  optic: E + '2.8.4.4.1.', // .4 rx .5 tx .6 bias .7 tegangan .8 suhu (semua ÷100)
  oltRx: E + '2.3.3.6.1.2',
  trafDown: E + '2.8.10.6.1.5',
  trafUp: E + '2.8.10.6.1.6',
};

// C-Data firmware baru juga punya jalur vendor 34592: sumber daya OLT (read-only)
const CD2 = '1.3.6.1.4.1.34592.1.3.100.1.8.';
const RES = {
  cpu: CD2 + '1.0', // CPU %
  memTotal: CD2 + '2.0', // MB
  memFree: CD2 + '3.0', // MB
  temp: CD2 + '6.0', // °C
  memPct: CD2 + '21.0', // memory %
};
const RES_OIDS = Object.values(RES);
function readRes(g) {
  const n = (k) => { const v = toNum(g[RES[k]]); return v === null || v < 0 ? null : v; };
  const total = n('memTotal'), free = n('memFree');
  const used = total !== null && free !== null && free <= total ? total - free : null;
  let memPct = n('memPct');
  if (memPct === null && used !== null && total > 0) memPct = Math.round((used / total) * 100);
  const r = { cpu: n('cpu'), memTotal: total, memUsed: used, memPct, temp: n('temp') };
  return Object.values(r).some((v) => v !== null) ? r : null;
}

const now = () => Math.floor(Date.now() / 1000);
const IDENT_EVERY = 300; // identitas ONU, info OLT, port
const OPTIC_SAVE_EVERY = 300; // simpan redaman ke DB
const FAIL_LIMIT = 2;
const RT_WINDOW = 1800;
const COUNTER_STALE = 120; // detik counter boleh diam sebelum trafik dianggap 0

const firstIdx = (index) => Number(String(index).split('.')[0]);
const hundredth = (v, bad) => (typeof v === 'number' && !bad.includes(v) ? Math.round(v) / 100 : null);
const cleanStr = (v) => (v === null || v === undefined ? '' : String(v).replace(/\0/g, '').trim());
/** SN GPON: 4 byte vendor (ASCII) + 4 byte heksadesimal, mis. FHTT C13868F0 */
function decodeSn(v) {
  if (!Buffer.isBuffer(v)) return cleanStr(v);
  if (v.length === 8 && /^[A-Z]{4}$/.test(v.subarray(0, 4).toString('latin1'))) {
    return v.subarray(0, 4).toString('latin1') + v.subarray(4).toString('hex').toUpperCase();
  }
  const s = v.toString('latin1');
  return /^[\x20-\x7e]+$/.test(s) ? s.trim() : v.toString('hex').toUpperCase();
}
/** "gpon 0/0/1 onu 2 PELANGGAN-A" -> { port, no, desc } */
function parseOnuName(s) {
  const m = cleanStr(s).match(/^(\S+\s+[\d/]+)\s+onu\s+(\d+)\s*(.*)$/i);
  return m ? { port: m[1], no: Number(m[2]), desc: m[3].trim() } : { port: null, no: null, desc: cleanStr(s) };
}
const toNum = (v) => (typeof v === 'bigint' ? Number(v) : typeof v === 'number' ? v : null);

const q = {
  olts: db.prepare('SELECT * FROM olts ORDER BY name COLLATE NOCASE'),
  olt: db.prepare('SELECT * FROM olts WHERE id = ?'),
  onus: db.prepare('SELECT * FROM olt_onus WHERE olt_id = ? AND present = 1 ORDER BY port, onu_no, idx'),
  upsertIdent: db.prepare(`INSERT INTO olt_onus (olt_id, idx, port, onu_no, name, sn, vendor, model, hw, sw, present, first_seen, updated_at)
    VALUES (@olt_id, @idx, @port, @onu_no, @name, @sn, @vendor, @model, @hw, @sw, 1, @ts, @ts)
    ON CONFLICT(olt_id, idx) DO UPDATE SET port=excluded.port, onu_no=excluded.onu_no, name=excluded.name, sn=excluded.sn,
      vendor=excluded.vendor, model=excluded.model, hw=excluded.hw, sw=excluded.sw, present=1, updated_at=excluded.updated_at`),
  absentAll: db.prepare('UPDATE olt_onus SET present = 0 WHERE olt_id = ?'),
  updStatus: db.prepare(`UPDATE olt_onus SET status=@status, rx=@rx, tx=@tx, bias=@bias, volt=@volt, temp=@temp, olt_rx=@olt_rx,
    online_secs=@online_secs, distance=@distance, last_down=@last_down, last_cause=@last_cause, updated_at=@ts WHERE olt_id=@olt_id AND idx=@idx`),
  updInfo: db.prepare('UPDATE olts SET sys_name=@sys_name, vendor=@vendor, model=@model, firmware=@firmware, serial=@serial WHERE id=@id'),
  updName: db.prepare('UPDATE olts SET name = ? WHERE id = ? AND auto_name = 1'),
  updOltStatus: db.prepare('UPDATE olts SET status = ?, last_error = ? WHERE id = ?'),
  updSeen: db.prepare('UPDATE olts SET last_seen = ? WHERE id = ?'),
  insSample: db.prepare('INSERT INTO olt_samples (olt_id, ts, rx_bps, tx_bps, online, total, cpu, mem, temp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
  insOptic: db.prepare('INSERT INTO olt_onu_samples (olt_id, idx, ts, rx, olt_rx, temp) VALUES (?, ?, ?, ?, ?, ?)'),
  insTraffic: db.prepare('INSERT INTO olt_onu_traffic (olt_id, idx, ts, rx_bps, tx_bps) VALUES (?, ?, ?, ?, ?)'),
  // idx kosong = kejadian OLT itu sendiri (olt_down / olt_up)
  insEvent: db.prepare('INSERT INTO olt_events (olt_id, idx, ts, type, cause, name) VALUES (?, ?, ?, ?, ?, ?)'),
  // kejadian hidup/mati terakhir: penentu apakah gangguan ini sudah tercatat
  lastState: db.prepare("SELECT type, ts FROM olt_events WHERE olt_id = ? AND type IN ('olt_up', 'olt_down') ORDER BY ts DESC, id DESC LIMIT 1"),
};

async function walkMap(c, base, raw = false) {
  const m = new Map();
  for (const r of await c.walk(base, 25, raw)) m.set(firstIdx(r.index), r.value);
  return m;
}

/* ---------------- koleksi (dipakai juga untuk tes koneksi) ---------------- */
// nomor vendor (enterprise) dari sysObjectID -> merek
const VENDORS = { 17409: 'C-Data', 3902: 'ZTE', 2011: 'Huawei', 5875: 'FiberHome', 3320: 'BDCOM' };
function vendorFrom(oid) {
  const m = String(oid || '').replace(/^\./, '').match(/^1\.3\.6\.1\.4\.1\.(\d+)/);
  return m ? VENDORS[m[1]] || `Vendor ${m[1]}` : null;
}

async function collectInfo(c) {
  const g = await c.get([STD.sysObjectID, STD.sysName, STD.sysUpTime, CDATA.model, CDATA.firmware, CDATA.serial]);
  return {
    sys_name: cleanStr(g[STD.sysName]) || null,
    uptime: typeof g[STD.sysUpTime] === 'number' ? Math.floor(g[STD.sysUpTime] / 100) : null,
    vendor: vendorFrom(g[STD.sysObjectID]) || (g[CDATA.model] ? 'C-Data' : null),
    model: cleanStr(g[CDATA.model]) || null,
    firmware: cleanStr(g[CDATA.firmware]) || null,
    serial: cleanStr(g[CDATA.serial]) || null,
  };
}

async function collectPorts(c) {
  const [names, oper, speed] = await Promise.all([walkMap(c, STD.ifName), walkMap(c, STD.ifOper), walkMap(c, STD.ifHighSpeed)]);
  return [...names.entries()].map(([ifIndex, name]) => ({
    ifIndex,
    name: cleanStr(name),
    oper: oper.get(ifIndex) === 1 ? 'up' : 'down',
    speed: toNum(speed.get(ifIndex)),
    pon: /pon/i.test(String(name)),
  }));
}

async function collectIdentity(c) {
  const col = (n, raw) => walkMap(c, CDATA.onu + n, raw);
  const [names, sns, vendors, models, hws, sws] = await Promise.all([
    col(2), col(3, true), col(5, true), col(6), col(14), walkMap(c, CDATA.onuSw),
  ]);
  return [...names.entries()].map(([idx, nm]) => {
    const p = parseOnuName(nm);
    const vendor = decodeSn(vendors.get(idx));
    return {
      idx,
      port: p.port,
      onu_no: p.no,
      name: p.desc,
      sn: decodeSn(sns.get(idx)) || null,
      vendor: /^[A-Z]{4}$/.test(vendor) ? vendor : null,
      model: cleanStr(models.get(idx)) || null,
      hw: cleanStr(hws.get(idx)) || null,
      sw: (cleanStr(sws.get(idx)) || '').replace(/^Null$/i, '') || null,
    };
  });
}

async function collectStatus(c) {
  const col = (n) => walkMap(c, CDATA.onu + n);
  const opt = (n) => walkMap(c, CDATA.optic + n);
  const [status, dist, upSecs, lastDown, cause, rx, tx, bias, volt, temp, oltRx] = await Promise.all([
    col(7), col(9), col(12), col(102), col(103), opt(4), opt(5), opt(6), opt(7), opt(8), walkMap(c, CDATA.oltRx),
  ]);
  const out = new Map();
  for (const [idx, st] of status.entries()) {
    const online = st === 1;
    out.set(idx, {
      status: online ? 1 : 2,
      online_secs: online ? toNum(upSecs.get(idx)) : null,
      distance: online && toNum(dist.get(idx)) > 0 ? toNum(dist.get(idx)) : null,
      last_down: cleanStr(lastDown.get(idx)) || null,
      last_cause: ((c) => (c && c !== '--' ? c : null))(cleanStr(cause.get(idx))),
      rx: online ? hundredth(rx.get(idx), [-4000]) : null,
      tx: online ? hundredth(tx.get(idx), [-4000]) : null,
      bias: online ? hundredth(bias.get(idx), [0]) : null,
      volt: online ? hundredth(volt.get(idx), [0]) : null,
      temp: online ? hundredth(temp.get(idx), [-9900]) : null,
      olt_rx: online ? hundredth(oltRx.get(idx), [0]) : null,
    });
  }
  return out;
}

async function collectSfp(c) {
  const rows = await c.walk(CDATA.sfp);
  const by = {};
  for (const r of rows) {
    const [col, ...rest] = r.index.split('.');
    const key = rest.join('.');
    (by[key] ||= {})[col] = r.value;
  }
  return Object.values(by).map((v) => ({ sn: cleanStr(v[101]) || null, cls: cleanStr(v[102]) || null, raw: { 4: v[4], 5: v[5], 6: v[6], 7: v[7], 100: v[100] } }));
}

async function collectOnuCounters(c) {
  const [down, up] = await Promise.all([walkMap(c, CDATA.trafDown), walkMap(c, CDATA.trafUp)]);
  return { down, up };
}

/* ---------------- poller ---------------- */
class OltPoller extends EventEmitter {
  constructor() {
    super();
    this.states = new Map();
    this.timers = [];
    this.ticking = false;
  }

  start() {
    for (const r of q.olts.all()) this.states.set(r.id, this._newState(r));
    this._startTimers();
    this.tick().catch((e) => console.error('[olt]', e));
    setTimeout(() => this.cleanup(), 90 * 1000);
  }

  _startTimers() {
    this.timers.forEach(clearInterval);
    this.timers = [
      setInterval(() => this.tick().catch((e) => console.error('[olt]', e)), (config.oltPollInterval || 20) * 1000),
      setInterval(() => this.flush(), config.storeInterval * 1000),
      setInterval(() => this.cleanup(), 3600 * 1000),
    ];
  }

  applySettings(changed) {
    if (changed.some((k) => ['oltPollInterval', 'storeInterval'].includes(k))) this._startTimers();
    if (changed.some((k) => ['snmpTimeout', 'snmpRetries'].includes(k))) for (const st of this.states.values()) st.resetClient = true;
    if (changed.includes('retentionDays')) this.cleanup();
    if (changed.some((k) => k.startsWith('onu') || k.startsWith('olt'))) for (const id of this.states.keys()) this.emit('update', this.publicState(id));
  }

  stop({ flush = true } = {}) {
    this.timers.forEach(clearInterval);
    this.timers = [];
    if (flush) this.flush();
    for (const st of this.states.values()) st.client?.close();
  }

  _newState(row) {
    const onus = new Map(q.onus.all(row.id).map((o) => [o.idx, { ...o, down: null, up: null }]));
    return {
      olt: row,
      client: null,
      info: { sys_name: row.sys_name, vendor: row.vendor, model: row.model, firmware: row.firmware, serial: row.serial, uptime: null },
      ports: [],
      sfp: [],
      uplinkIf: null,
      onus,
      counters: new Map(),
      uplink: null,
      rt: [],
      agg: { up: { rx: 0, tx: 0, n: 0 }, onu: new Map(), res: { cpu: 0, nc: 0, mem: 0, nm: 0, temp: 0, nt: 0 } },
      lastIdent: 0,
      lastStatus: 0,
      lastOpticSave: 0,
      failures: 0,
      busy: false,
      updatedAt: null,
    };
  }

  add(id) {
    const row = q.olt.get(id);
    if (!row) return;
    this.states.set(id, this._newState(row));
    this._pollOne(this.states.get(id)).catch(() => {});
  }
  reload(id) {
    const st = this.states.get(id);
    st?.client?.close();
    this.add(id);
  }
  remove(id) {
    const st = this.states.get(id);
    st?.client?.close();
    this.states.delete(id);
    this.emit('removed', id);
  }

  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const list = [...this.states.values()].filter((s) => s.olt.enabled && !s.busy);
      let i = 0;
      const done = [];
      const lim = Math.max(1, Math.min(config.concurrency, list.length));
      await Promise.all(
        Array.from({ length: lim }, async () => {
          while (i < list.length) {
            const st = list[i++];
            try {
              await this._pollOne(st, { batch: true });
              if (this.states.get(st.olt.id) === st) {
                const pub = this.publicState(st.olt.id);
                if (pub) done.push(pub);
              }
            } catch (_) {}
          }
        })
      );
      if (done.length) this.emit('batch', done);
    } finally {
      this.ticking = false;
    }
  }

  /**
   * Hitung bps dari counter. OLT sering memperbarui counter hanya tiap belasan-puluhan detik,
   * jadi bila counter belum berubah: pakai laju terakhir dan JANGAN geser titik awal,
   * sehingga laju berikutnya dihitung atas seluruh rentang sejak counter terakhir berubah.
   * Baru dianggap 0 bila counter diam lebih dari COUNTER_STALE detik.
   */
  _rate(st, key, value, t) {
    if (value === null || value === undefined) return null;
    const v = typeof value === 'bigint' ? value : BigInt(Math.trunc(Number(value)));
    const prev = st.counters.get(key);
    if (!prev || v < prev.v) {
      st.counters.set(key, { v, t, rate: null, seen: t });
      return null;
    }
    if (v === prev.v) {
      if (t - prev.t < COUNTER_STALE) return prev.rate;
      st.counters.set(key, { v, t, rate: 0, seen: t });
      return 0;
    }
    const rate = (Number(v - prev.v) * 8) / (t - prev.t);
    // perkiraan interval refresh counter OLT (untuk info)
    const every = t - prev.t;
    st.refresh = st.refresh ? Math.round(st.refresh * 0.8 + every * 0.2) : Math.round(every);
    st.counters.set(key, { v, t, rate, seen: t });
    return rate;
  }

  async _pollOne(st, { batch = false } = {}) {
    if (st.busy) return;
    st.busy = true;
    try {
      if (st.olt.status === 'down') {
        // fast-probe: OLT yang sudah down dicek cepat (maks 2 detik, 0 retry) agar tidak menahan OLT lain
        const probe = new SnmpClient(st.olt, { timeout: Math.min(config.snmpTimeout, 2000), retries: 0 });
        try {
          await probe.get(['1.3.6.1.2.1.1.3.0']);
        } finally {
          probe.close();
        }
      }
      if (!st.client || st.resetClient) {
        st.client?.close();
        st.client = new SnmpClient(st.olt);
        st.resetClient = false;
      }
      const c = st.client;
      const ts = now();
      const tMs = Date.now() / 1000;

      if (ts - st.lastIdent >= IDENT_EVERY) {
        const info = await collectInfo(c);
        if (!info.sys_name && !info.model) throw new Error('OLT merespon, tetapi data sistem kosong');
        st.info = info;
        q.updInfo.run({ id: st.olt.id, ...info });
        if (st.olt.auto_name && (info.sys_name || info.model)) {
          const nm = info.sys_name && info.sys_name.toLowerCase() !== 'olt' ? info.sys_name : info.model || 'OLT';
          q.updName.run(nm, st.olt.id);
          st.olt.name = nm;
        }
        st.ports = await collectPorts(c);
        st.sfp = await collectSfp(c).catch(() => []);
        const ident = await collectIdentity(c);
        db.transaction(() => {
          q.absentAll.run(st.olt.id);
          for (const o of ident) q.upsertIdent.run({ olt_id: st.olt.id, ts, ...o });
        })();
        const keep = new Set(ident.map((o) => o.idx));
        for (const idx of [...st.onus.keys()]) if (!keep.has(idx)) st.onus.delete(idx);
        for (const o of ident) st.onus.set(o.idx, { ...(st.onus.get(o.idx) || { down: null, up: null }), ...o });
        st.lastIdent = ts;
      }
      {
        // uptime + CPU/memory/suhu OLT dalam satu permintaan
        const g = await c.get([STD.sysUpTime, ...(st.noRes ? [] : RES_OIDS)]);
        if (typeof g[STD.sysUpTime] === 'number') st.info.uptime = Math.floor(g[STD.sysUpTime] / 100);
        if (!st.noRes) {
          st.res = readRes(g);
          if (!st.res) st.noRes = true; // OLT tidak mendukung: berhenti menanyakan
          else {
            const r = st.agg.res;
            if (st.res.cpu !== null) { r.cpu += st.res.cpu; r.nc++; }
            if (st.res.memPct !== null) { r.mem += st.res.memPct; r.nm++; }
            if (st.res.temp !== null) { r.temp += st.res.temp; r.nt++; }
          }
        }
      }

      // trafik port
      if (st.ports.length) {
        const oids = st.ports.flatMap((p) => [`${STD.ifHCIn}.${p.ifIndex}`, `${STD.ifHCOut}.${p.ifIndex}`]);
        const g = await c.getChunked(oids);
        const toBig = (v) => (typeof v === 'bigint' ? v : BigInt(Math.trunc(Number(v) || 0)));
        for (const p of st.ports) {
          p.rx = this._rate(st, `if-in-${p.ifIndex}`, g[`${STD.ifHCIn}.${p.ifIndex}`], tMs);
          p.tx = this._rate(st, `if-out-${p.ifIndex}`, g[`${STD.ifHCOut}.${p.ifIndex}`], tMs);
          p.octets = toBig(g[`${STD.ifHCIn}.${p.ifIndex}`]) + toBig(g[`${STD.ifHCOut}.${p.ifIndex}`]);
        }
        // uplink: port non-PON yang up dengan trafik terbanyak
        const cand = st.ports
          .filter((p) => !p.pon && p.oper === 'up')
          .sort((a, b) => (b.octets > a.octets ? 1 : b.octets < a.octets ? -1 : 0))[0];
        st.uplinkIf = cand ? cand.ifIndex : null;
        const up = cand && { name: cand.name, rx: cand.rx, tx: cand.tx, speed: cand.speed };
        st.uplink = up && (up.rx !== null || up.tx !== null) ? up : up ? { ...up, rx: null, tx: null } : null;
        if (st.uplink && st.uplink.rx !== null) {
          st.agg.up.rx += st.uplink.rx;
          st.agg.up.tx += st.uplink.tx || 0;
          st.agg.up.n++;
          st.rt.push({ t: ts, rx: st.uplink.rx, tx: st.uplink.tx, cpu: st.res?.cpu ?? null, mem: st.res?.memPct ?? null, temp: st.res?.temp ?? null, online: [...st.onus.values()].filter((o) => o.status === 1).length, total: st.onus.size });
          while (st.rt.length && st.rt[0].t < ts - RT_WINDOW) st.rt.shift();
        }
      }

      // trafik per ONU
      const cnt = await collectOnuCounters(c);
      for (const [idx, o] of st.onus) {
        o.down = this._rate(st, `d-${idx}`, cnt.down.get(idx), tMs);
        o.up = this._rate(st, `u-${idx}`, cnt.up.get(idx), tMs);
        if (o.down !== null) {
          const a = st.agg.onu.get(idx) || { rx: 0, tx: 0, n: 0 };
          a.rx += o.down;
          a.tx += o.up || 0;
          a.n++;
          st.agg.onu.set(idx, a);
        }
      }

      // status & redaman
      if (ts - st.lastStatus >= (config.oltStatusInterval || 30)) {
        const stat = await collectStatus(c);
        const saveOptic = ts - st.lastOpticSave >= OPTIC_SAVE_EVERY;
        const wentDown = [], wentUp = [], wentWeak = [];
        const badRx = thresholds().onuRxBad;
        db.transaction(() => {
          for (const [idx, s] of stat) {
            const o = st.onus.get(idx);
            if (!o) continue;
            const label = o.name || `ONU ${o.onu_no ?? idx}`;
            if (o.status && o.status !== s.status) {
              q.insEvent.run(st.olt.id, idx, ts, s.status === 1 ? 'online' : 'offline', s.status === 1 ? null : s.last_cause, label);
              if (s.status === 1) wentUp.push({ name: label, port: o.port });
              else if (o.status === 1) wentDown.push({ name: label, port: o.port, cause: s.last_cause });
            }
            // redaman baru melewati batas buruk (hanya saat online)
            const weakNow = s.status === 1 && typeof s.rx === 'number' && s.rx <= badRx;
            if (weakNow && o._weak === false) wentWeak.push({ name: label, rx: s.rx });
            o._weak = s.status === 1 && typeof s.rx === 'number' ? weakNow : o._weak ?? (s.status === 1 ? false : undefined);
            Object.assign(o, s);
            o.last_up = s.status === 1 && isFinite(s.online_secs) && s.online_secs !== null ? ts - s.online_secs : null;
            q.updStatus.run({ olt_id: st.olt.id, idx, ts, ...s });
            if (saveOptic && s.status === 1) q.insOptic.run(st.olt.id, idx, ts, s.rx, s.olt_rx, s.temp);
          }
        })();
        if (saveOptic) st.lastOpticSave = ts;
        st.lastStatus = ts;
        const base = { id: st.olt.id, name: st.olt.name, host: st.olt.host };
        if (wentDown.length) this.emit('event', { kind: 'onu_down', ...base, onus: wentDown });
        if (wentUp.length) this.emit('event', { kind: 'onu_up', ...base, onus: wentUp });
        if (wentWeak.length) this.emit('event', { kind: 'onu_weak', ...base, onus: wentWeak, limit: badRx });
      }

      if (this.states.get(st.olt.id) !== st) return;
      st.failures = 0;
      st.updatedAt = ts;
      st.olt.last_seen = ts;
      st.olt.last_error = null;
      q.updSeen.run(ts, st.olt.id);
      if (st.olt.status !== 'up') {
        const was = st.olt.status;
        st.olt.status = 'up';
        q.updOltStatus.run('up', null, st.olt.id);
        const last = q.lastState.get(st.olt.id);
        const open = last?.type === 'olt_down' ? last : null; // gangguan yang belum ditutup
        if (was === 'down' || open) {
          q.insEvent.run(st.olt.id, null, ts, 'olt_up', null, st.olt.name);
          this.emit('event', { kind: 'olt_up', id: st.olt.id, name: st.olt.name, host: st.olt.host, downFor: open ? ts - open.ts : null });
        }
      }
    } catch (e) {
      if (this.states.get(st.olt.id) !== st) return;
      st.failures++;
      const msg = isTimeout(e) ? 'Timeout: OLT tidak merespon SNMP' : e.message;
      st.olt.last_error = msg;
      // reset sesi SNMP (misal engine v3 berubah / socket rusak)
      st.client?.close();
      st.client = null;
      if (st.failures >= FAIL_LIMIT && st.olt.status !== 'down') {
        st.olt.status = 'down';
        q.updOltStatus.run('down', msg, st.olt.id);
        st.uplink = null;
        // gangguan yang sama tidak dicatat dua kali (mis. OLT diedit saat masih offline)
        if (q.lastState.get(st.olt.id)?.type !== 'olt_down') {
          q.insEvent.run(st.olt.id, null, now(), 'olt_down', msg, st.olt.name);
          this.emit('event', { kind: 'olt_down', id: st.olt.id, name: st.olt.name, host: st.olt.host, error: msg });
        }
      }
    } finally {
      st.busy = false;
      if (!batch && this.states.get(st.olt.id) === st) this.emit('update', this.publicState(st.olt.id));
    }
  }

  flush() {
    const ts = now();
    try {
      db.transaction(() => {
        for (const st of this.states.values()) {
          const a = st.agg.up;
          const onus = [...st.onus.values()];
          const online = onus.filter((o) => o.status === 1).length;
          const r = st.agg.res;
          if (a.n || st.olt.status === 'up')
            q.insSample.run(st.olt.id, ts, a.n ? a.rx / a.n : null, a.n ? a.tx / a.n : null, online, onus.length,
              r.nc ? r.cpu / r.nc : null, r.nm ? r.mem / r.nm : null, r.nt ? r.temp / r.nt : null);
          for (const [idx, v] of st.agg.onu) if (v.n) q.insTraffic.run(st.olt.id, idx, ts, v.rx / v.n, v.tx / v.n);
          st.agg = { up: { rx: 0, tx: 0, n: 0 }, onu: new Map(), res: { cpu: 0, nc: 0, mem: 0, nm: 0, temp: 0, nt: 0 } };
        }
      })();
    } catch (e) {
      console.error('[olt flush]', e.message);
    }
  }

  async cleanup() {
    if (this.cleaning) return (this.cleanAgain = true);
    this.cleaning = true;
    try {
      const cut = now() - config.retentionDays * 86400;
      let deleted = 0;
      // tabel ini tidak punya indeks waktu, jadi dihapus menurut urutan tulisnya
      for (const t of ['olt_samples', 'olt_onu_samples', 'olt_onu_traffic']) deleted += await db.deleteOld(t, cut, { byRowid: true });
      deleted += await db.deleteOld('olt_events', now() - 365 * 86400, { byRowid: true });
      if (deleted > 0) db.reclaimSpace();
    } catch (e) {
      console.error('[olt cleanup]', e.message);
    } finally {
      this.cleaning = false;
      if (this.cleanAgain) { this.cleanAgain = false; this.cleanup(); }
    }
  }

  realtime(id) {
    return { bucket: config.oltPollInterval || 20, rows: this.states.get(id)?.rt || [] };
  }

  /** Ringkasan + (opsional) daftar ONU untuk klien */
  publicState(id, full = true) {
    const st = this.states.get(id);
    if (!st) return null;
    const thr = thresholds();
    const onus = [...st.onus.values()];
    const on = onus.filter((o) => o.status === 1);
    const off = onus.filter((o) => o.status && o.status !== 1);
    const weak = on.filter((o) => o.rx !== null && o.rx <= thr.onuRxBad);
    const warn = on.filter((o) => o.rx !== null && o.rx > thr.onuRxBad && o.rx <= thr.onuRxWarn);
    const worst = on.filter((o) => o.rx !== null).sort((a, b) => a.rx - b.rx)[0];
    const hottest = on.filter((o) => o.temp !== null).sort((a, b) => b.temp - a.temp)[0];
    const label = (o) => o.name || `ONU ${o.onu_no ?? o.idx}`;
    // yang paling baru putus disebut namanya di Dashboard ("Perlu perhatian")
    const offNames = [...off].sort((a, b) => String(b.last_down || '').localeCompare(String(a.last_down || ''))).slice(0, 3).map(label);
    const r = st.olt;
    return {
      id: r.id,
      name: r.name,
      host: r.host,
      port: r.port,
      enabled: !!r.enabled,
      status: r.enabled ? r.status : 'disabled',
      last_error: r.last_error,
      last_seen: r.last_seen,
      updated_at: st.updatedAt,
      info: st.info,
      res: st.res || null,
      counterRefresh: st.refresh ? Math.max(config.oltPollInterval || 20, st.refresh) : null,
      uplink: st.uplink,
      ports: st.ports.map((p) => ({ ifIndex: p.ifIndex, name: p.name, oper: p.oper, speed: p.speed, pon: p.pon, rx: p.rx ?? null, tx: p.tx ?? null, uplink: p.ifIndex === st.uplinkIf })),
      sfp: st.sfp.map((s) => ({ sn: s.sn, cls: s.cls })),
      thr,
      summary: {
        total: onus.length,
        online: on.length,
        offline: off.length,
        offNames,
        dyingGasp: off.filter((o) => /dying/i.test(o.last_cause || '')).length,
        los: off.filter((o) => /los/i.test(o.last_cause || '')).length,
        weak: weak.length,
        warn: warn.length,
        worst: worst ? { idx: worst.idx, name: label(worst), rx: worst.rx } : null,
        hottest: hottest ? { idx: hottest.idx, name: label(hottest), temp: hottest.temp } : null,
        down: on.reduce((a, o) => a + (o.down || 0), 0),
        up: on.reduce((a, o) => a + (o.up || 0), 0),
      },
      onus: full
        ? onus.map((o) => ({
            idx: o.idx, port: o.port, no: o.onu_no, name: o.name, sn: o.sn, vendor: o.vendor, model: o.model, hw: o.hw, sw: o.sw,
            status: o.status === 1 ? 'online' : o.status ? 'offline' : 'unknown',
            rx: o.rx ?? null, tx: o.tx ?? null, bias: o.bias ?? null, volt: o.volt ?? null, temp: o.temp ?? null, oltRx: o.olt_rx ?? null,
            uptime: o.online_secs ?? null, lastUp: o.last_up ?? null, distance: o.distance ?? null, lastDown: o.last_down, lastCause: o.last_cause, down: o.down ?? null, up: o.up ?? null,
          }))
        : undefined,
    };
  }

  list() {
    return [...this.states.keys()].map((id) => this.publicState(id, false));
  }
}

function thresholds() {
  return {
    onuRxWarn: config.onuRxWarn ?? -25,
    onuRxBad: config.onuRxBad ?? -27,
    onuTempHot: config.onuTempHot ?? 70,
  };
}

/** Tes koneksi dari form tambah OLT */
async function testOlt(row) {
  const c = new SnmpClient(row);
  try {
    const info = await collectInfo(c);
    if (!info.sys_name && !info.model) throw new Error('Perangkat merespon, tetapi data sistem kosong');
    if (!info.model) throw new Error(`${info.vendor ? `Merek terdeteksi: ${info.vendor}. ` : ''}Saat ini baru OLT C-Data yang didukung.`);
    const st = await collectStatus(c);
    const ports = await collectPorts(c);
    const online = [...st.values()].filter((s) => s.status === 1).length;
    return { info, onus: st.size, online, ports: ports.length };
  } finally {
    c.close();
  }
}

module.exports = new OltPoller();
module.exports.testOlt = testOlt;
module.exports.decodeSn = decodeSn;
module.exports.parseOnuName = parseOnuName;
