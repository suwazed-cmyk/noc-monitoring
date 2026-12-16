'use strict';
const EventEmitter = require('events');
const db = require('./db');
const config = require('./config');
const { SnmpClient, isTimeout } = require('./snmp');
const C = require('./collector');
const { ping, snmpPing } = require('./ping');
const { fastProbeOptions, SnapshotBatcher } = require('./realtime-batcher');

const now = () => Math.floor(Date.now() / 1000);
const INFO_EVERY = 600; // detik, refresh info perangkat
const FAIL_LIMIT = 2; // gagal berturut-turut sebelum dianggap down
const RT_WINDOW = 1800; // detik data realtime yang disimpan di memori (30 menit)

db.exec(`CREATE TABLE IF NOT EXISTS router_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  router_id INTEGER NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
  ts INTEGER NOT NULL, type TEXT NOT NULL, detail TEXT
);
CREATE INDEX IF NOT EXISTS idx_router_events ON router_events(router_id, ts);`);

/**
 * Tentukan cara ping tiap router.
 * - ping_mode 'icmp' / 'snmp' / 'off': sesuai pilihan.
 * - 'auto': bila ada alamat ping khusus -> ICMP ke alamat itu. Bila port SNMP bukan 161
 *   (biasanya diteruskan/port-forward lewat server VPN/NAT) -> SNMP, karena ICMP ke alamat
 *   itu hanya mengukur sampai server VPN, bukan sampai MikroTik. Selain itu ikut pengaturan umum.
 */
function pingPlan(r, global) {
  const mode = r.ping_mode || 'auto';
  const target = r.ping_host || r.host;
  if (mode === 'off') return { method: 'off', target };
  if (mode === 'icmp' || mode === 'snmp') return { method: mode, target };
  if (r.ping_host) return { method: 'icmp', target };
  if (Number(r.port) !== 161) return { method: 'snmp', target };
  return { method: global, target };
}

const q = {
  routers: db.prepare('SELECT * FROM routers ORDER BY name COLLATE NOCASE'),
  router: db.prepare('SELECT * FROM routers WHERE id = ?'),
  ifaces: db.prepare('SELECT * FROM interfaces WHERE router_id = ? AND present = 1 ORDER BY if_index'),
  upsertIface: db.prepare(`
    INSERT INTO interfaces (router_id, name, if_index, if_type, present, monitored) VALUES (@router_id, @name, @if_index, @if_type, 1, 0)
    ON CONFLICT(router_id, name) DO UPDATE SET if_index = excluded.if_index, if_type = excluded.if_type, present = 1`),
  markAbsent: db.prepare('UPDATE interfaces SET present = 0 WHERE router_id = ?'),
  // WAN lama: lepas; bila dulu dipantau hanya karena WAN, berhenti dipantau
  unWan: db.prepare(`UPDATE interfaces SET is_uplink = 0,
    monitored = CASE WHEN auto_mon = 1 THEN 0 ELSE monitored END, auto_mon = 0 WHERE id = ?`),
  // WAN baru: otomatis dipantau
  setWan: db.prepare(`UPDATE interfaces SET is_uplink = 1,
    auto_mon = CASE WHEN monitored = 0 THEN 1 ELSE auto_mon END, monitored = 1 WHERE id = ?`),
  updWanMode: db.prepare('UPDATE routers SET wan_mode = ? WHERE id = ?'),
  updInfo: db.prepare(`UPDATE routers SET sys_name=@sys_name, model=@model, board=@board, ros_version=@ros_version,
    firmware=@firmware, serial=@serial WHERE id=@id`),
  updStatus: db.prepare('UPDATE routers SET status = ?, last_error = ? WHERE id = ?'),
  insEvent: db.prepare('INSERT INTO router_events (router_id, ts, type, detail) VALUES (?, ?, ?, ?)'),
  lastDown: db.prepare("SELECT ts FROM router_events WHERE router_id = ? AND type = 'down' ORDER BY ts DESC LIMIT 1"),
  updSeen: db.prepare('UPDATE routers SET last_seen = ? WHERE id = ?'),
  insRes: db.prepare(`INSERT INTO resource_samples (router_id, ts, cpu, mem_used, mem_total, disk_used, disk_total,
    temperature, cpu_temperature, voltage, uptime, pppoe, hotspot, ping_ms, ping_loss)
    VALUES (@router_id, @ts, @cpu, @mem_used, @mem_total, @disk_used, @disk_total, @temperature, @cpu_temperature,
    @voltage, @uptime, @pppoe, @hotspot, @ping_ms, @ping_loss)`),
  insWan: db.prepare('INSERT INTO wan_samples (router_id, ts, rx_bps, tx_bps, step) VALUES (?, ?, ?, ?, ?)'),
  insTraffic: db.prepare('INSERT INTO traffic_samples (interface_id, ts, rx_bps, tx_bps, rx_max, tx_max) VALUES (?, ?, ?, ?, ?, ?)'),
};

const AVG_FIELDS = ['cpu', 'memUsed', 'memTotal', 'diskUsed', 'diskTotal', 'temperature', 'cpuTemperature', 'voltage'];

function addAvg(agg, field, value) {
  if (value === null || value === undefined) return;
  const a = (agg.res[field] ||= { sum: 0, n: 0 });
  a.sum += value;
  a.n++;
}

function newAgg() {
  return { res: {}, last: {}, traffic: new Map() };
}

async function runLimited(items, limit, fn) {
  let i = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (i < items.length) {
      const it = items[i++];
      try {
        await fn(it);
      } catch (_) {}
    }
  });
  await Promise.all(workers);
}

class Poller extends EventEmitter {
  constructor() {
    super();
    this.states = new Map();
    this.timers = [];
    this.batcher = new SnapshotBatcher({
      windowMs: 400,
      getSnapshot: () => this.list(),
      onEmit: (snap) => this.emit('batch', snap),
    });
  }

  start() {
    for (const r of q.routers.all()) this.states.set(r.id, this._newState(r));
    this._startTimers();
    this.tick();
    setTimeout(() => this.cleanup(), 60 * 1000);
    setTimeout(() => this.rollup(true), 15 * 1000); // isi ringkasan harian dari data yang sudah ada
    this.computeStats();
  }

  _startTimers() {
    this.timers.forEach(clearInterval);
    this.timers = [
      setInterval(() => this.tick(), config.pollInterval * 1000),
      setInterval(() => this.flush(), config.storeInterval * 1000),
      setInterval(() => this.cleanup(), 3600 * 1000),
      setInterval(() => this.rollup(), 600 * 1000), // ringkasan harian tiap 10 menit
    ];
  }

  /** Dipanggil setelah pengaturan diubah dari halaman Pengaturan */
  applySettings(changed) {
    if (changed.some((k) => ['pollInterval', 'storeInterval'].includes(k))) this._startTimers();
    if (changed.some((k) => ['snmpTimeout', 'snmpRetries'].includes(k))) {
      for (const st of this.states.values()) st.resetClient = true; // dibuat ulang di polling berikutnya
    }
    if (changed.includes('retentionDays')) this.cleanup();
    console.log(`[settings] diubah: ${changed.join(', ') || '-'}`);
  }

  stop({ flush = true } = {}) {
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.batcher.stop();
    if (flush) this.flush();
    for (const st of this.states.values()) {
      st.client?.close();
      st.pingClient?.close();
    }
  }

  _newState(row) {
    return {
      router: row,
      client: null,
      ifaces: q.ifaces.all(row.id),
      counters: new Map(), // key `${id}:${if_index}` -> { rx, tx, t }
      latest: {
        resource: null,
        health: null,
        counts: { pppoe: null, hotspot: null, pppoeSource: null, hotspotSource: null },
        traffic: new Map(), // iface id -> { rx, tx, oper }
        wan: { source: null, detected: false },
        ping: null, // { ms, loss, at }
        sla: null, // { d1, d30 } persen ketersediaan
        today: null, // { rx, tx } byte WAN hari ini
      },
      agg: newAgg(),
      rt: [], // titik realtime per polling (memori, 30 menit terakhir)
      lastInfo: 0,
      lastDiscovery: 0,
      failures: 0,
      busy: false,
      updatedAt: null,
    };
  }

  /* ---------- manajemen router ---------- */
  add(id) {
    const row = q.router.get(id);
    if (!row) return;
    this.states.set(id, this._newState(row));
    this.emit('batch', this.list());
    if (row.enabled) this.pollRouter(this.states.get(id)).catch(() => {});
  }

  reload(id) {
    const old = this.states.get(id);
    old?.client?.close();
    old?.pingClient?.close();
    const row = q.router.get(id);
    if (!row) return;
    const st = this._newState(row);
    if (old) {
      st.latest = old.latest;
      st.agg = old.agg;
      st.rt = old.rt;
    }
    if (!row.enabled) {
      st.router.status = 'disabled';
      q.updStatus.run('disabled', null, id);
    }
    this.states.set(id, st);
    this.emit('batch', this.list());
    if (row.enabled) this.pollRouter(st).catch(() => {});
  }

  remove(id) {
    const st = this.states.get(id);
    st?.client?.close();
    st?.pingClient?.close();
    this.states.delete(id);
    this.batcher.drop(id);
    this.emit('removed', id);
  }

  refreshInterfaces(id) {
    const st = this.states.get(id);
    if (!st) return;
    st.ifaces = q.ifaces.all(id);
    this.emit('batch', this.list());
  }

  /* ---------- ping server -> router (dijalankan serempak bersama SNMP di pollRouter) ---------- */
  async pingOne(st) {
    const global = Number(config.pingMethod) === 1 ? 'icmp' : 'snmp';
    const { method, target } = pingPlan(st.router, global);
    if (method === 'off') { st.latest.ping = null; return; }
    const { pingCount } = fastProbeOptions(st.router.status, config.snmpTimeout, config.snmpRetries);
    let r;
    if (method === 'icmp') {
      r = await ping(target, pingCount, 1000);
    } else {
      // sesi SNMP khusus ping: timeout 1 detik, tanpa percobaan ulang
      if (!st.pingClient || st.resetPingClient) {
        st.pingClient?.close();
        st.pingClient = new SnmpClient(st.router, { timeout: 1000, retries: 0 });
        st.resetPingClient = false;
      }
      r = await snmpPing(st.pingClient, pingCount);
    }
    if (r.loss === null) return; // ping tidak tersedia di server
    st.latest.ping = { ms: r.ms, loss: r.loss, at: Date.now(), method, target: method === 'icmp' ? target : null };
    addAvg(st.agg, 'pingMs', r.ms);
    addAvg(st.agg, 'pingLoss', r.loss);
  }

  async pingTick() {
    if (this.pinging) return;
    this.pinging = true;
    try {
      const list = [...this.states.values()].filter((s) => s.router.enabled);
      await runLimited(list, 20, (st) => this.pingOne(st).catch(() => {}));
    } finally {
      this.pinging = false;
    }
  }

  /* ---------- polling mandiri per router (paralel, tidak saling menunggu) ---------- */
  tick() {
    const tickTs = now();
    const ready = [...this.states.values()].filter((s) => s.router.enabled && !s.busy);
    if (!ready.length) return;
    // Tandai seluruh router yang mulai di siklus ini sebagai in-flight agar jendela kumpul (400 ms)
    // langsung flush lebih awal bila semua router sehat selesai, tanpa tertahan oleh router lambat/mati.
    for (const st of ready) this.batcher.markStart(st.router.id);
    runLimited(ready, config.concurrency, (st) =>
      this.pollRouter(st, { batch: true, tickTs }).catch((e) => console.error('[poll]', st.router.name, e))
    );
  }

  async pollRouter(st, { batch = false, tickTs = null } = {}) {
    if (st.busy) {
      if (batch) this.batcher.markDone(st.router.id);
      return;
    }
    st.busy = true;
    const r = st.router;
    // jalankan ping paralel dengan SNMP agar seluruh metrik router terbarui serempak 1x per siklus
    const pingJob = this.pingOne(st).catch(() => {});
    try {
      const probeOpts = fastProbeOptions(r.status, config.snmpTimeout, config.snmpRetries);
      if (probeOpts.isFastProbe) {
        // fast-probe: router yang sudah down dicek cepat (maks 2 detik, 0 retry); begitu merespons, langsung lanjut memakai timeout/retries normal
        const probe = new SnmpClient(r, { timeout: probeOpts.timeout, retries: probeOpts.retries });
        try {
          await probe.get(['1.3.6.1.2.1.1.3.0']);
        } finally {
          probe.close();
        }
      }
      if (st.resetClient) {
        st.client?.close();
        st.client = null;
        st.resetClient = false;
      }
      if (!st.client) st.client = new SnmpClient(r);
      const c = st.client;
      const t = now();

      if (t - st.lastInfo >= INFO_EVERY) {
        const info = await C.collectInfo(c);
        q.updInfo.run({ ...info, id: r.id });
        Object.assign(r, info);
        if (r.auto_name && info.sys_name && r.name !== info.sys_name) {
          r.name = info.sys_name;
          db.prepare('UPDATE routers SET name = ? WHERE id = ?').run(r.name, r.id);
        }
        st.lastInfo = t;
      }

      if (t - st.lastDiscovery >= config.countInterval) {
        const d = await C.discoverInterfaces(c);
        this._syncInterfaces(st, d.interfaces);
        st.latest.counts = await C.collectCounts(c, d.pppoeFromInterfaces);
        if (r.wan_mode !== 'manual') await this._autoWan(st);
        st.agg.last.pppoe = st.latest.counts.pppoe;
        st.agg.last.hotspot = st.latest.counts.hotspot;
        st.lastDiscovery = t;
      }

      const [resource, health] = await Promise.all([C.collectResource(c), C.collectHealth(c)]);
      st.latest.resource = resource;
      st.latest.health = health;
      st.agg.last.uptime = resource.uptime;
      const values = { ...resource, ...health };
      for (const f of AVG_FIELDS) addAvg(st.agg, f, values[f]);

      const mon = st.ifaces.filter((f) => f.monitored && f.if_index !== null);
      if (mon.length) {
        const ts = Date.now() / 1000;
        const traffic = await C.collectTraffic(c, mon);
        const seen = new Set();
        for (const x of traffic) {
          const key = `${x.id}:${x.if_index}`;
          seen.add(key);
          const prev = st.counters.get(key);
          let rxBps = null;
          let txBps = null;
          if (prev && x.rx !== null && x.tx !== null && prev.rx !== null && prev.tx !== null) {
            const dt = ts - prev.t;
            if (dt > 0.5) {
              const dRx = x.rx - prev.rx;
              const dTx = x.tx - prev.tx;
              rxBps = dRx >= 0n ? (Number(dRx) * 8) / dt : null; // counter reset -> lewati
              txBps = dTx >= 0n ? (Number(dTx) * 8) / dt : null;
            }
          }
          st.counters.set(key, { rx: x.rx, tx: x.tx, t: ts });
          st.latest.traffic.set(x.id, { rx: rxBps, tx: txBps, oper: x.oper });
          if (rxBps !== null && txBps !== null) {
            const a = st.agg.traffic.get(x.id) || { rx: 0, tx: 0, n: 0, rxMax: 0, txMax: 0 };
            a.rx += rxBps;
            a.tx += txBps;
            a.n++;
            a.rxMax = Math.max(a.rxMax, rxBps);
            a.txMax = Math.max(a.txMax, txBps);
            st.agg.traffic.set(x.id, a);
          }
        }
        for (const k of st.counters.keys()) if (!seen.has(k)) st.counters.delete(k);
      }

      await pingJob;
      if (this.states.get(r.id) !== st) return;
      st.failures = 0;
      this._pushRt(st, resource, health, tickTs);
      r.last_seen = now();
      r.last_error = null;
      if (r.status !== 'up') {
        const was = r.status;
        r.status = 'up';
        q.updStatus.run('up', null, r.id);
        q.updSeen.run(r.last_seen, r.id);
        if (was === 'down') {
          const d = q.lastDown.get(r.id);
          const downFor = d ? now() - d.ts : null;
          q.insEvent.run(r.id, now(), 'up', null);
          this.emit('event', { kind: 'router_up', id: r.id, name: r.name, host: r.host, downFor });
        }
      }
    } catch (err) {
      await pingJob;
      if (this.states.get(r.id) !== st) return;
      st.failures++;
      const msg = isTimeout(err) ? 'Timeout: router tidak merespon SNMP' : err.message || String(err);
      r.last_error = msg;
      // reset sesi (misal kredensial v3/engine berubah)
      st.client?.close();
      st.client = null;
      if (st.failures >= FAIL_LIMIT && r.status !== 'down') {
        r.status = 'down';
        // Pertahankan st.latest (nilai terakhir tetap tampil dengan status down), hanya kosongkan counter delta agar tidak lonjak saat online kembali
        st.counters.clear();
        q.updStatus.run('down', msg, r.id);
        q.insEvent.run(r.id, now(), 'down', msg);
        this.emit('event', { kind: 'router_down', id: r.id, name: r.name, host: r.host, error: msg });
      }
    } finally {
      st.busy = false;
      st.updatedAt = Date.now();
      if (batch) {
        this.batcher.markDone(r.id);
      } else if (this.states.get(r.id) === st) {
        this.emit('batch', this.list());
      }
    }
  }

  _syncInterfaces(st, list) {
    const id = st.router.id;
    db.transaction(() => {
      q.markAbsent.run(id);
      for (const f of list) q.upsertIface.run({ router_id: id, name: f.name, if_index: f.index, if_type: f.type });
    })();
    st.ifaces = q.ifaces.all(id);
    const operByName = new Map(list.map((f) => [f.name, f.oper]));
    for (const f of st.ifaces) {
      const cur = st.latest.traffic.get(f.id);
      if (!f.monitored) st.latest.traffic.set(f.id, { rx: null, tx: null, oper: operByName.get(f.name) ?? null });
      else if (!cur) st.latest.traffic.set(f.id, { rx: null, tx: null, oper: operByName.get(f.name) ?? null });
    }
  }

  _pushRt(st, resource, health, tickTs = null) {
    const t = tickTs || now();
    const ifs = {};
    let wrx = null;
    let wtx = null;
    for (const f of st.ifaces) {
      const tr = st.latest.traffic.get(f.id);
      if (!f.monitored || !tr || tr.rx === null || tr.rx === undefined) continue;
      ifs[f.id] = [tr.rx, tr.tx];
      if (f.is_uplink) {
        wrx = (wrx || 0) + tr.rx;
        wtx = (wtx || 0) + (tr.tx || 0);
      }
    }
    const p = st.latest.ping;
    st.rt.push({
      t,
      cpu: resource.cpu,
      mem_used: resource.memUsed,
      mem_total: resource.memTotal,
      temperature: health.temperature,
      cpu_temperature: health.cpuTemperature,
      pppoe: st.latest.counts.pppoe,
      hotspot: st.latest.counts.hotspot,
      ping_ms: p && Date.now() - p.at < config.pollInterval * 3000 ? p.ms : null,
      ping_loss: p && Date.now() - p.at < config.pollInterval * 3000 ? p.loss : null,
      wan_rx: wrx,
      wan_tx: wtx,
      ifs,
    });
    const cutoff = t - RT_WINDOW;
    while (st.rt.length && st.rt[0].t < cutoff) st.rt.shift();
  }

  /** Data realtime per router, dibulatkan ke interval polling */
  realtime(id) {
    const st = this.states.get(id);
    const iv = config.pollInterval;
    const map = new Map();
    for (const p of st?.rt || []) map.set(Math.floor(p.t / iv) * iv, { ...p, t: Math.floor(p.t / iv) * iv });
    return { bucket: iv, rows: [...map.values()] };
  }

  /** Data realtime gabungan semua router */
  fleetRealtime() {
    const iv = config.pollInterval;
    const buckets = new Map(); // t -> router_id -> point
    for (const st of this.states.values()) {
      for (const p of st.rt) {
        const t = Math.floor(p.t / iv) * iv;
        if (!buckets.has(t)) buckets.set(t, new Map());
        buckets.get(t).set(st.router.id, p);
      }
    }
    // Untuk bucket terbaru yang masih menunggu router lambat, bawa nilai terakhir router 'up'
    // yang masih segar (<= 2x interval) agar grafik gabungan realtime tidak turun-naik di tengah siklus.
    // Router 'down' sengaja tidak dibawa (konsisten dengan total aktif Dashboard yang hanya menghitung router 'up').
    if (buckets.size) {
      let tMax = -Infinity;
      for (const t of buckets.keys()) if (t > tMax) tMax = t;
      const latestBucket = buckets.get(tMax);
      for (const st of this.states.values()) {
        if (!st.router.enabled || st.router.status !== 'up') continue;
        if (latestBucket.has(st.router.id) || !st.rt.length) continue;
        const last = st.rt[st.rt.length - 1];
        if (tMax - Math.floor(last.t / iv) * iv <= iv * 2) {
          latestBucket.set(st.router.id, last);
        }
      }
    }
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const isN = (v) => typeof v === 'number' && Number.isFinite(v);
    const rows = [...buckets.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([t, m]) => {
        const ps = [...m.values()];
        const pick = (fn) => ps.map(fn).filter(isN);
        const sum = (fn) => (pick(fn).length ? pick(fn).reduce((x, y) => x + y, 0) : null);
        return {
          t,
          cpu: avg(pick((p) => p.cpu)),
          mem: avg(pick((p) => (p.mem_total ? (p.mem_used / p.mem_total) * 100 : null))),
          temp: avg(pick((p) => p.temperature ?? p.cpu_temperature)),
          pppoe: sum((p) => p.pppoe),
          hotspot: sum((p) => p.hotspot),
          ping_ms: avg(pick((p) => p.ping_ms)),
          ping_loss: avg(pick((p) => p.ping_loss)),
          rx: sum((p) => p.wan_rx),
          tx: sum((p) => p.wan_tx),
        };
      });
    return { bucket: iv, rows };
  }

  /** Tandai interface default route (0.0.0.0/0) sebagai WAN/uplink */
  async _autoWan(st) {
    const r = st.router;
    let w;
    try {
      w = await C.detectWan(st.client);
    } catch (_) {
      return;
    }
    const ids = st.ifaces.filter((f) => w.ifIndexes.includes(f.if_index)).map((f) => f.id);
    st.latest.wan = { source: w.source, detected: ids.length > 0 };
    if (!ids.length) return; // tidak terdeteksi: pertahankan WAN terakhir
    const want = [...ids].sort().join(',');
    const cur = st.ifaces.filter((f) => f.is_uplink).map((f) => f.id).sort().join(',');
    const needMonitor = st.ifaces.some((f) => ids.includes(f.id) && !f.monitored);
    if (want === cur && !needMonitor) return;
    db.transaction(() => {
      for (const f of st.ifaces) if (f.is_uplink && !ids.includes(f.id)) q.unWan.run(f.id);
      for (const id of ids) q.setWan.run(id);
    })();
    const before = st.ifaces.filter((f) => f.is_uplink).map((f) => f.name).join(', ');
    st.ifaces = q.ifaces.all(r.id);
    const names = st.ifaces.filter((f) => f.is_uplink).map((f) => f.name).join(', ');
    console.log(`[wan] ${r.name}: WAN otomatis -> ${names} (${w.source})`);
    if (before && before !== names) {
      q.insEvent.run(r.id, now(), 'wan', `${before} → ${names}`);
      this.emit('event', { kind: 'wan_change', id: r.id, name: r.name, host: r.host, from: before, to: names });
    }
  }

  /** Pengaturan interface per router: daftar yang dipantau + WAN ('auto' atau id interface) */
  setInterfaces(id, monitoredIds, wan) {
    const st = this.states.get(id);
    const all = q.ifaces.all(id);
    const mon = new Set(monitoredIds.map(Number));
    const wanId = wan === 'auto' ? null : Number(wan);
    db.transaction(() => {
      for (const f of all) {
        const isWan = wanId !== null ? f.id === wanId : !!f.is_uplink;
        const m = mon.has(f.id) || isWan ? 1 : 0;
        // auto_mon: dipantau hanya karena WAN (tidak dicentang pengguna)
        const autoMon = isWan && !mon.has(f.id) ? 1 : 0;
        db.prepare('UPDATE interfaces SET monitored = ?, auto_mon = ?, is_uplink = ? WHERE id = ?').run(
          m, autoMon, isWan ? 1 : 0, f.id
        );
      }
      q.updWanMode.run(wanId === null ? 'auto' : 'manual', id);
    })();
    if (!st) return;
    st.router.wan_mode = wanId === null ? 'auto' : 'manual';
    st.ifaces = q.ifaces.all(id);
    if (wanId === null) {
      st.lastDiscovery = 0; // deteksi WAN ulang segera
      if (st.router.enabled && !st.busy) this.pollRouter(st).catch(() => {});
    }
    this.emit('batch', this.list());
  }

  setWanMode(id, mode) {
    const st = this.states.get(id);
    q.updWanMode.run(mode, id);
    if (!st) return;
    st.router.wan_mode = mode;
    if (mode === 'auto') {
      st.lastDiscovery = 0; // deteksi ulang di polling berikutnya
      if (st.router.enabled && !st.busy) this.pollRouter(st).catch(() => {});
    }
    this.emit('batch', this.list());
  }

  /* ---------- simpan ke DB ---------- */
  flush() {
    const ts = now();
    const tx = db.transaction(() => {
      for (const st of this.states.values()) {
        const a = st.agg;
        const avg = (f) => (a.res[f] && a.res[f].n ? a.res[f].sum / a.res[f].n : null);
        const hasRes = Object.keys(a.res).length > 0;
        if (hasRes) {
          q.insRes.run({
            router_id: st.router.id,
            ts,
            cpu: avg('cpu'),
            mem_used: avg('memUsed'),
            mem_total: avg('memTotal'),
            disk_used: avg('diskUsed'),
            disk_total: avg('diskTotal'),
            temperature: avg('temperature'),
            cpu_temperature: avg('cpuTemperature'),
            voltage: avg('voltage'),
            uptime: a.last.uptime ?? null,
            pppoe: a.last.pppoe ?? null,
            hotspot: a.last.hotspot ?? null,
            ping_ms: avg('pingMs'),
            ping_loss: avg('pingLoss'),
          });
          q.updSeen.run(st.router.last_seen, st.router.id);
        }
        for (const [ifId, t] of a.traffic) {
          if (t.n) q.insTraffic.run(ifId, ts, t.rx / t.n, t.tx / t.n, t.rxMax, t.txMax);
        }
        let wrx = 0;
        let wtx = 0;
        let hasWan = false;
        for (const f of st.ifaces) {
          const t = f.is_uplink ? a.traffic.get(f.id) : null;
          if (t && t.n) {
            wrx += t.rx / t.n;
            wtx += t.tx / t.n;
            hasWan = true;
          }
        }
        if (hasWan) q.insWan.run(st.router.id, ts, wrx, wtx, config.storeInterval);
        const keepLast = { pppoe: a.last.pppoe, hotspot: a.last.hotspot };
        st.agg = newAgg();
        st.agg.last = keepLast;
      }
    });
    try {
      tx();
    } catch (e) {
      console.error('[flush]', e.message);
    }
    this.computeStats();
  }

  /**
   * Ketersediaan (uptime SLA) & total data WAN hari ini, dari data yang tersimpan.
   * Sampel dihitung "up" bila SNMP menjawab atau ping berhasil; jam saat aplikasi mati tidak dihitung.
   * Menggunakan daily_resource untuk 30 hari agar tidak memindai jutaan baris setiap menit.
   */
  computeStats() {
    const nowS = now();
    const off = -new Date().getTimezoneOffset() * 60;
    const midnight = Math.floor((nowS + off) / 86400) * 86400 - off;
    const d30Day = midnight - 29 * 86400;
    try {
      const s24 = db.prepare(`SELECT router_id,
          SUM(CASE WHEN cpu IS NOT NULL OR (ping_loss IS NOT NULL AND ping_loss < 100) THEN 1 ELSE 0 END) up1,
          COUNT(*) n1
        FROM resource_samples WHERE ts >= ? GROUP BY router_id`).all(nowS - 86400);
      const sToday = db.prepare(`SELECT router_id,
          SUM(CASE WHEN cpu IS NOT NULL OR (ping_loss IS NOT NULL AND ping_loss < 100) THEN 1 ELSE 0 END) up0,
          COUNT(*) n0
        FROM resource_samples WHERE ts >= ? GROUP BY router_id`).all(midnight);
      const sDaily = db.prepare(`SELECT router_id,
          SUM(up_samples) upD, SUM(total_samples) nD
        FROM daily_resource WHERE day >= @d30 AND day < @mid AND total_samples IS NOT NULL GROUP BY router_id`)
        .all({ d30: d30Day, mid: midnight });

      const map24 = new Map(s24.map((x) => [x.router_id, x]));
      const mapToday = new Map(sToday.map((x) => [x.router_id, x]));
      const mapDaily = new Map(sDaily.map((x) => [x.router_id, x]));

      const step = config.storeInterval;
      const today = db.prepare(`SELECT router_id,
          SUM(rx_bps * COALESCE(step, @step)) / 8 rx, SUM(tx_bps * COALESCE(step, @step)) / 8 tx
        FROM wan_samples WHERE ts >= @mid GROUP BY router_id`).all({ mid: midnight, step });
      const mapWan = new Map(today.map((x) => [x.router_id, x]));

      for (const st of this.states.values()) {
        const rid = st.router.id;
        const a1 = map24.get(rid);
        const a0 = mapToday.get(rid);
        const aD = mapDaily.get(rid);
        const up30 = (aD?.upD || 0) + (a0?.up0 || 0);
        const n30 = (aD?.nD || 0) + (a0?.n0 || 0);
        const n1 = a1?.n1 || 0;
        st.latest.sla = n1 || n30
          ? { d1: n1 ? (a1.up1 / n1) * 100 : null, d30: n30 ? (up30 / n30) * 100 : null, days: null }
          : null;
        const t = mapWan.get(rid);
        st.latest.today = t ? { rx: t.rx || 0, tx: t.tx || 0 } : null;
      }
    } catch (e) {
      console.error('[stats]', e.message);
    }
  }

  /** Hitung ringkasan harian dari data per menit. full=true: semua hari yang datanya lengkap. */
  rollup(full = false) {
    const off = -new Date().getTimezoneOffset() * 60; // detik, zona waktu server
    const dayStart = (t) => Math.floor((t + off) / 86400) * 86400 - off;
    const nowS = now();
    const since = full
      ? dayStart(nowS - config.retentionDays * 86400) + 86400 // lewati hari tertua yang datanya sudah terpotong
      : dayStart(nowS) - 86400; // kemarin & hari ini
    const p = { off, since };
    const dayExpr = 'CAST((ts + @off) / 86400 AS INTEGER) * 86400 - @off';
    try {
      db.transaction(() => {
        db.prepare(`INSERT OR REPLACE INTO daily_resource (router_id, day, cpu, mem_used, mem_total, disk_used, disk_total,
            temperature, cpu_temperature, voltage, pppoe, hotspot, ping_ms, ping_loss, up_samples, total_samples)
          SELECT router_id, ${dayExpr} AS d, AVG(cpu), AVG(mem_used), MAX(mem_total), AVG(disk_used), MAX(disk_total),
            AVG(temperature), AVG(cpu_temperature), AVG(voltage), MAX(pppoe), MAX(hotspot), AVG(ping_ms), AVG(ping_loss),
            SUM(CASE WHEN cpu IS NOT NULL OR (ping_loss IS NOT NULL AND ping_loss < 100) THEN 1 ELSE 0 END), COUNT(*)
          FROM resource_samples WHERE ts >= @since GROUP BY router_id, d`).run(p);
        db.prepare(`INSERT OR REPLACE INTO daily_traffic (interface_id, day, rx_bps, tx_bps, rx_max, tx_max)
          SELECT interface_id, ${dayExpr} AS d, AVG(rx_bps), AVG(tx_bps), MAX(rx_max), MAX(tx_max)
          FROM traffic_samples WHERE ts >= @since GROUP BY interface_id, d`).run(p);
        db.prepare(`INSERT OR REPLACE INTO daily_wan (router_id, day, rx_bps, tx_bps)
          SELECT router_id, ${dayExpr} AS d, AVG(rx_bps), AVG(tx_bps)
          FROM wan_samples WHERE ts >= @since GROUP BY router_id, d`).run(p);
      })();
      if (full) this.computeStats();
    } catch (e) {
      console.error('[rollup]', e.message);
    }
  }

  cleanup() {
    const cutoff = now() - config.retentionDays * 86400;
    try {
      const a = db.prepare('DELETE FROM traffic_samples WHERE ts < ?').run(cutoff).changes;
      const b = db.prepare('DELETE FROM resource_samples WHERE ts < ?').run(cutoff).changes;
      const w = db.prepare('DELETE FROM wan_samples WHERE ts < ?').run(cutoff).changes;
      db.prepare('DELETE FROM router_events WHERE ts < ?').run(now() - 365 * 86400);
      const dcut = now() - config.dailyRetentionDays * 86400;
      for (const t of ['daily_resource', 'daily_traffic', 'daily_wan']) db.prepare(`DELETE FROM ${t} WHERE day < ?`).run(dcut);
      if (a + b + w > 0) {
        console.log(`[cleanup] hapus ${a} sampel trafik & ${b} sampel resource lama`);
        db.pragma('incremental_vacuum(1000)');
        db.pragma('wal_checkpoint(PASSIVE)');
      }
    } catch (e) {
      console.error('[cleanup]', e.message);
    }
  }

  /* ---------- data untuk dashboard ---------- */
  publicState(id) {
    const st = this.states.get(id);
    if (!st) return null;
    const r = st.router;
    const res = st.latest.resource || {};
    const h = st.latest.health || {};
    let upRx = null;
    let upTx = null;
    const interfaces = st.ifaces.map((f) => {
      const t = st.latest.traffic.get(f.id) || {};
      if (f.is_uplink && f.monitored && t.rx !== null && t.rx !== undefined) {
        upRx = (upRx || 0) + t.rx;
        upTx = (upTx || 0) + (t.tx || 0);
      }
      return {
        id: f.id,
        name: f.name,
        type: f.if_type,
        monitored: !!f.monitored,
        is_uplink: !!f.is_uplink,
        auto_mon: !!f.auto_mon,
        oper: t.oper ?? null,
        rx: t.rx ?? null,
        tx: t.tx ?? null,
      };
    });
    return {
      id: r.id,
      name: r.name,
      host: r.host,
      port: r.port,
      enabled: !!r.enabled,
      status: r.enabled ? r.status : 'disabled',
      last_seen: r.last_seen,
      last_error: r.last_error,
      info: {
        sys_name: r.sys_name,
        model: r.model,
        board: r.board,
        ros_version: r.ros_version,
        firmware: r.firmware,
        serial: r.serial,
      },
      resource: {
        cpu: res.cpu ?? null,
        cpuCount: res.cpuCount ?? null,
        memUsed: res.memUsed ?? null,
        memTotal: res.memTotal ?? null,
        diskUsed: res.diskUsed ?? null,
        diskTotal: res.diskTotal ?? null,
        uptime: res.uptime ?? null,
        temperature: h.temperature ?? null,
        cpuTemperature: h.cpuTemperature ?? null,
        voltage: h.voltage ?? null,
      },
      counts: st.latest.counts,
      ping: st.latest.ping,
      sla: st.latest.sla,
      today: st.latest.today,
      wan: {
        mode: r.wan_mode === 'manual' ? 'manual' : 'auto',
        source: st.latest.wan?.source || null,
        detected: !!st.latest.wan?.detected,
        names: st.ifaces.filter((f) => f.is_uplink).map((f) => f.name),
      },
      uplink: upRx === null ? null : { rx: upRx, tx: upTx },
      interfaces,
      updated_at: st.updatedAt,
    };
  }

  client(id) {
    const st = this.states.get(id);
    return st ? st.router : null;
  }

  list() {
    return [...this.states.keys()].map((id) => this.publicState(id)).sort((a, b) => a.name.localeCompare(b.name));
  }
}

module.exports = new Poller();
module.exports.Poller = Poller;
