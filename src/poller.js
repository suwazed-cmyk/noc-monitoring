'use strict';
const EventEmitter = require('events');
const db = require('./db');
const config = require('./config');
const { SnmpClient, isTimeout } = require('./snmp');
const C = require('./collector');
const { ping, snmpPing } = require('./ping');
const { fastProbeOptions, pollLimit, limiter, SnapshotBatcher } = require('./realtime-batcher');
const summary = require('./summary');

const now = () => Math.floor(Date.now() / 1000);
const INFO_EVERY = 600; // detik, refresh info perangkat
const FAIL_LIMIT = 2; // gagal berturut-turut sebelum dianggap down
const RT_WINDOW = 1800; // detik data realtime yang disimpan di memori (30 menit)
const PING_WAIT = 2500; // ms menunggu hasil ping sebelum data router tetap dikirim (3 percobaan ping ke router yang lambat)
const PING_PER_SEC = 5; // perintah ping baru per detik; bila router banyak, tiap router di-ping bergantian antar-putaran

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
  // kejadian hidup/mati terakhir: penentu apakah gangguan ini sudah tercatat
  lastState: db.prepare("SELECT type, ts FROM router_events WHERE router_id = ? AND type IN ('up', 'down') ORDER BY ts DESC, id DESC LIMIT 1"),
  updSeen: db.prepare('UPDATE routers SET last_seen = ? WHERE id = ?'),
  insRes: db.prepare(`INSERT INTO resource_samples (router_id, ts, cpu, mem_used, mem_total, disk_used, disk_total,
    temperature, cpu_temperature, voltage, uptime, pppoe, hotspot, ping_ms, ping_loss)
    VALUES (@router_id, @ts, @cpu, @mem_used, @mem_total, @disk_used, @disk_total, @temperature, @cpu_temperature,
    @voltage, @uptime, @pppoe, @hotspot, @ping_ms, @ping_loss)`),
  insWan: db.prepare('INSERT INTO wan_samples (router_id, ts, rx_bps, tx_bps, step) VALUES (?, ?, ?, ?, ?)'),
  insTraffic: db.prepare('INSERT INTO traffic_samples (interface_id, ts, rx_bps, tx_bps, rx_max, tx_max) VALUES (?, ?, ?, ?, ?, ?)'),
  // ketersediaan 24 jam terakhir (up1/n1) dan sejak tengah malam (up0/n0)
  alive: db.prepare(`SELECT SUM(a) up1, COUNT(*) n1, SUM(CASE WHEN ts >= @mid THEN a END) up0, SUM(ts >= @mid) n0
    FROM (SELECT ts, ${summary.ALIVE} AS a FROM resource_samples WHERE router_id = @id AND ts >= @from)`),
  aliveDays: db.prepare(`SELECT SUM(up_samples) up, SUM(total_samples) n FROM daily_resource
    WHERE router_id = ? AND day >= ? AND day < ? AND total_samples IS NOT NULL`),
  wanSince: db.prepare(`SELECT SUM(rx_bps * COALESCE(step, @step)) / 8 rx, SUM(tx_bps * COALESCE(step, @step)) / 8 tx
    FROM wan_samples WHERE router_id = @id AND ts >= @mid`),
};

const AVG_FIELDS = ['cpu', 'memUsed', 'memTotal', 'diskUsed', 'diskTotal', 'temperature', 'cpuTemperature', 'voltage'];

function addAvg(agg, field, value) {
  if (value === null || value === undefined) return;
  const a = (agg.res[field] ||= { sum: 0, n: 0 });
  a.sum += value;
  a.n++;
}

function newAgg() {
  return { res: {}, last: {}, traffic: new Map(), ok: 0, fail: 0 };
}

const icmpSlot = limiter(24); // perintah ping bawaan sistem yang berjalan bersamaan
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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
    this.startedAt = now();
    this.cycle = { n: 0, t: null, any: false }; // putaran polling yang sedang berjalan
    this.fleetRt = []; // jumlah semua router per putaran (memori, 30 menit terakhir)
    this.pingEvery = 1;
    this.batcher = new SnapshotBatcher({
      windowMs: 400,
      getSnapshot: (ids) => ids.map((id) => this.publicState(id)).filter(Boolean),
      onEmit: (changed) => this.emit('changed', changed),
    });
  }

  start() {
    this.startedAt = now();
    for (const r of q.routers.all()) this.states.set(r.id, this._newState(r));
    this._startTimers();
    this.tick();
    setTimeout(() => this.cleanup(), 60 * 1000);
    setTimeout(() => this.rollup(true), 15 * 1000); // lanjutkan ringkasan dari data yang sudah ada
    this.computeStats();
  }

  _startTimers() {
    this.timers.forEach(clearInterval);
    this.timers = [
      setInterval(() => this.tick(), config.pollInterval * 1000),
      setInterval(() => this.flush(), config.storeInterval * 1000),
      setInterval(() => this.cleanup(), 3600 * 1000),
      setInterval(() => this.rollup(), 600 * 1000), // ringkasan diperbarui tiap 10 menit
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
        sla: null, // { d1, d30, cover } persen ketersediaan & detik yang terpantau
        today: null, // { rx, tx } byte WAN hari ini
      },
      agg: newAgg(),
      rt: [], // titik realtime per polling (memori, 30 menit terakhir)
      lastInfo: 0,
      lastDiscovery: 0,
      failures: 0,
      busy: false,
      queued: false, // sudah masuk antrean putaran ini, belum mulai dibaca
      pinging: false,
      pollMs: 0, // lama pembacaan SNMP terakhir, penentu urutan antrean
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
    summary.invalidate();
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
  _pingPlan(r) {
    return pingPlan(r, Number(config.pingMethod) === 1 ? 'icmp' : 'snmp');
  }

  /** Router di-ping tiap berapa putaran: 1 (setiap putaran), lebih jarang hanya bila perintah ping terlalu banyak */
  _pingEvery() {
    let n = 0;
    for (const st of this.states.values()) if (st.router.enabled && this._pingPlan(st.router).method === 'icmp') n++;
    return Math.max(1, Math.ceil(n / (PING_PER_SEC * config.pollInterval)));
  }

  async pingOne(st) {
    if (st.pinging) return; // ping sebelumnya belum selesai
    st.pinging = true;
    try {
      const { method, target } = this._pingPlan(st.router);
      if (method === 'icmp') await icmpSlot(() => this._ping(st, method, target));
      else await this._ping(st, method, target);
    } finally {
      st.pinging = false;
    }
  }

  async _ping(st, method, target) {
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

  /* ---------- polling mandiri per router (paralel, tidak saling menunggu) ---------- */
  tick() {
    const tickTs = now();
    this._closeCycle(tickTs);
    // router yang masih dibaca atau masih menunggu giliran dari putaran sebelumnya tidak diantrekan dua kali
    const ready = [...this.states.values()].filter((s) => s.router.enabled && !s.busy && !s.queued);
    if (!ready.length) return;
    // yang biasanya cepat didahulukan, yang lambat dan yang mati belakangan
    ready.sort((a, b) => (a.router.status === 'down') - (b.router.status === 'down') || a.pollMs - b.pollMs);
    this.pingEvery = this._pingEvery();
    ready.forEach((st) => {
      st.queued = true;
      st.pingTurn = (st.router.id + this.cycle.n) % this.pingEvery === 0;
      // Tandai seluruh router yang mulai di siklus ini sebagai in-flight agar jendela kumpul (400 ms)
      // langsung flush lebih awal bila semua router sehat selesai, tanpa tertahan oleh router lambat/mati.
      this.batcher.markStart(st.router.id);
    });
    // giliran dilepas begitu pembacaan SNMP selesai (`release`); menunggu hasil ping tidak menahan router lain
    runLimited(ready, pollLimit(this.states.size, config.concurrency), (st) => new Promise((release) => {
      st.queued = false;
      this.pollRouter(st, { batch: true, tickTs, ping: st.pingTurn, release })
        .catch((e) => console.error('[poll]', st.router.name, e))
        .finally(release);
    }));
  }

  async pollRouter(st, { batch = false, tickTs = null, ping: withPing = true, release = () => {} } = {}) {
    if (st.busy || this.states.get(st.router.id) !== st) {
      if (batch) this.batcher.markDone(st.router.id);
      return;
    }
    st.busy = true;
    const r = st.router;
    const started = Date.now();
    // jalankan ping paralel dengan SNMP agar seluruh metrik router terbarui serempak 1x per siklus
    const pingJob = withPing ? Promise.race([this.pingOne(st).catch(() => {}), sleep(PING_WAIT)]) : null;
    const snmpDone = () => {
      st.pollMs = Date.now() - started;
      release();
      return pingJob;
    };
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
        const traffic = await C.collectTraffic(c, mon);
        const ts = Date.now() / 1000; // saat balasan tiba: percobaan ulang di jalur yang lambat tidak ikut terhitung
        const seen = new Set();
        for (const x of traffic) {
          const key = `${x.id}:${x.if_index}`;
          seen.add(key);
          const prev = st.counters.get(key);
          const last = st.latest.traffic.get(x.id);
          const dt = prev ? ts - prev.t : 0;
          if (prev && last && dt <= 0.5) { // dibaca lagi terlalu cepat: laju terakhir dipertahankan
            last.oper = x.oper;
            continue;
          }
          let rxBps = null;
          let txBps = null;
          if (prev && x.rx !== null && x.tx !== null && prev.rx !== null && prev.tx !== null) {
            const dRx = x.rx - prev.rx;
            const dTx = x.tx - prev.tx;
            rxBps = dRx >= 0n ? (Number(dRx) * 8) / dt : null; // counter reset -> lewati
            txBps = dTx >= 0n ? (Number(dTx) * 8) / dt : null;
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

      await snmpDone();
      if (this.states.get(r.id) !== st) return;
      st.failures = 0;
      st.agg.ok++;
      this._pushRt(st, resource, health, tickTs);
      r.last_seen = now();
      r.last_error = null;
      if (r.status !== 'up') {
        const was = r.status;
        r.status = 'up';
        q.updStatus.run('up', null, r.id);
        q.updSeen.run(r.last_seen, r.id);
        const last = q.lastState.get(r.id);
        const open = last?.type === 'down' ? last : null; // gangguan yang belum ditutup
        if (was === 'down' || open) {
          q.insEvent.run(r.id, now(), 'up', null);
          this.emit('event', { kind: 'router_up', id: r.id, name: r.name, host: r.host, downFor: open ? now() - open.ts : null });
        }
      }
    } catch (err) {
      await snmpDone();
      if (this.states.get(r.id) !== st) return;
      st.failures++;
      st.agg.fail++;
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
        // gangguan yang sama tidak dicatat dua kali (mis. router diedit saat masih offline)
        if (q.lastState.get(r.id)?.type !== 'down') {
          q.insEvent.run(r.id, now(), 'down', msg);
          this.emit('event', { kind: 'router_down', id: r.id, name: r.name, host: r.host, error: msg });
        }
      }
    } finally {
      st.busy = false;
      st.updatedAt = Date.now();
      if (batch) {
        this.batcher.markDone(r.id);
      } else if (this.states.get(r.id) === st) {
        this.emit('changed', [this.publicState(r.id)]);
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
    const fresh = p && Date.now() - p.at < config.pollInterval * 1000 * (2 + this.pingEvery);
    st.rt.push({
      t,
      cpu: resource.cpu,
      mem_used: resource.memUsed,
      mem_total: resource.memTotal,
      temperature: health.temperature,
      cpu_temperature: health.cpuTemperature,
      pppoe: st.latest.counts.pppoe,
      hotspot: st.latest.counts.hotspot,
      ping_ms: fresh ? p.ms : null,
      ping_loss: fresh ? p.loss : null,
      wan_rx: wrx,
      wan_tx: wtx,
      ifs,
    });
    const cutoff = t - RT_WINDOW;
    while (st.rt.length && st.rt[0].t < cutoff) st.rt.shift();
    this.cycle.any = true;
  }

  /** Data realtime per router, dibulatkan ke interval polling */
  realtime(id) {
    const st = this.states.get(id);
    const iv = config.pollInterval;
    const map = new Map();
    for (const p of st?.rt || []) map.set(Math.floor(p.t / iv) * iv, { ...p, t: Math.floor(p.t / iv) * iv });
    return { bucket: iv, rows: [...map.values()] };
  }

  /** Awal putaran baru: catat total putaran yang baru selesai */
  _closeCycle(tickTs) {
    const iv = config.pollInterval;
    const c = this.cycle;
    if (c.t !== null) {
      const row = this._fleetPoint(c.t);
      if (row) this.fleetRt.push(row);
      while (this.fleetRt.length && this.fleetRt[0].t < tickTs - RT_WINDOW) this.fleetRt.shift();
    }
    this.cycle = { n: c.n + 1, t: Math.floor(tickTs / iv) * iv, any: false };
  }

  /**
   * Satu titik grafik gabungan = jumlah nilai terakhir semua router yang up, sama dengan angka di kartu Dashboard.
   * Router yang lambat atau terlewat satu putaran memakai nilai terakhirnya, jadi totalnya tidak turun palsu.
   * Router yang down tidak dihitung (konsisten dengan total aktif Dashboard).
   */
  _fleetPoint(t) {
    const ps = [];
    let waiting = false;
    for (const st of this.states.values()) {
      if (!st.router.enabled || st.router.status !== 'up') continue;
      const p = st.rt[st.rt.length - 1];
      if (!p || (p.wan_rx === null && st.ifaces.some((f) => f.is_uplink))) waiting = true; // laju baru ada setelah 2 kali baca
      if (p) ps.push(p);
    }
    // aplikasi baru dinyalakan dan sebagian router belum terbaca: jangan gambar total yang belum lengkap
    if (waiting && now() - this.startedAt < config.pollInterval * 4) return null;
    const isN = (v) => typeof v === 'number' && Number.isFinite(v);
    const pick = (fn) => ps.map(fn).filter(isN);
    const total = (a) => a.reduce((x, y) => x + y, 0);
    const sum = (fn) => { const a = pick(fn); return a.length ? total(a) : null; };
    const avg = (fn) => { const a = pick(fn); return a.length ? total(a) / a.length : null; };
    return {
      t,
      cpu: avg((p) => p.cpu),
      mem: avg((p) => (p.mem_total ? (p.mem_used / p.mem_total) * 100 : null)),
      temp: avg((p) => p.temperature ?? p.cpu_temperature),
      pppoe: sum((p) => p.pppoe),
      hotspot: sum((p) => p.hotspot),
      ping_ms: avg((p) => p.ping_ms),
      ping_loss: avg((p) => p.ping_loss),
      rx: sum((p) => p.wan_rx),
      tx: sum((p) => p.wan_tx),
    };
  }

  /** Data realtime gabungan semua router; `since` = hanya titik mulai waktu itu */
  fleetRealtime(since = 0) {
    const iv = config.pollInterval;
    const src = [...this.fleetRt];
    // putaran yang sedang berjalan ikut tampil begitu ada router yang melapor
    if (this.cycle.any) { const live = this._fleetPoint(this.cycle.t); if (live) src.push(live); }
    const rows = [];
    for (const p of src) {
      const t = Math.floor(p.t / iv) * iv;
      const last = rows[rows.length - 1];
      if (last?.t === t) { rows[rows.length - 1] = { ...p, t }; continue; }
      // satu dua putaran tanpa catatan (jitter pewaktu, interval baru diubah): sambung dengan nilai terakhir
      for (let g = (last?.t ?? t) + iv; g < t && t - last.t <= 60; g += iv) rows.push({ ...last, t: g });
      rows.push({ ...p, t });
    }
    return { bucket: iv, rows: since ? rows.filter((r) => r.t >= since) : rows };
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
        // router yang gagal dibaca tetap dicatat (nilai kosong) agar waktu matinya masuk hitungan SLA
        if (Object.keys(a.res).length > 0 || a.ok || a.fail) {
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
            // tanpa balasan SNMP sama sekali: jumlah user tidak diketahui, jangan pakai angka lama
            pppoe: a.ok ? a.last.pppoe ?? null : null,
            hotspot: a.ok ? a.last.hotspot ?? null : null,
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
   * 30 hari dihitung dari ringkasan harian, dan router dikerjakan satu per satu agar server tidak tertahan.
   */
  async computeStats() {
    if (this.counting || !db.open) return;
    this.counting = true;
    const nowS = now();
    const mid = summary.dayStart(nowS);
    const rest = db.breather();
    try {
      for (const st of [...this.states.values()]) {
        const id = st.router.id;
        const a = q.alive.get({ id, mid, from: nowS - summary.DAY });
        const d = q.aliveDays.get(id, mid - 29 * summary.DAY, mid);
        const up30 = (d.up || 0) + (a.up0 || 0);
        const n30 = (d.n || 0) + (a.n0 || 0);
        // cover: detik yang benar-benar terpantau dalam 30 hari (saat aplikasi mati tidak dihitung)
        st.latest.sla = a.n1 || n30
          ? { d1: a.n1 ? (a.up1 / a.n1) * 100 : null, d30: n30 ? (up30 / n30) * 100 : null, cover: n30 * config.storeInterval }
          : null;
        const t = q.wanSince.get({ id, mid, step: config.storeInterval });
        st.latest.today = t.rx === null && t.tx === null ? null : { rx: t.rx || 0, tx: t.tx || 0 };
        await rest();
        if (!db.open) return;
      }
    } catch (e) {
      console.error('[stats]', e.message);
    } finally {
      this.counting = false;
    }
  }

  /** Perbarui ringkasan harian & per 30 menit. full=true: saat aplikasi dinyalakan. */
  async rollup(full = false) {
    if ((await summary.update(full)) && full) this.computeStats();
  }

  async cleanup() {
    if (this.cleaning) return (this.cleanAgain = true);
    this.cleaning = true;
    try {
      const cutoff = now() - config.retentionDays * 86400;
      const a = await db.deleteOld('traffic_samples', cutoff);
      const b = await db.deleteOld('resource_samples', cutoff);
      const w = await db.deleteOld('wan_samples', cutoff);
      summary.dropBefore(cutoff);
      await db.deleteOld('router_events', now() - 365 * 86400, { byRowid: true });
      const dcut = now() - config.dailyRetentionDays * 86400;
      for (const t of ['daily_resource', 'daily_traffic', 'daily_wan']) await db.deleteOld(t, dcut, { column: 'day' });
      if (a + b + w > 0) {
        console.log(`[cleanup] hapus ${a} sampel trafik & ${b} sampel resource lama`);
        db.reclaimSpace();
      }
    } catch (e) {
      console.error('[cleanup]', e.message);
    } finally {
      this.cleaning = false;
      // batas simpan diubah lagi selagi pembersihan berjalan
      if (this.cleanAgain) { this.cleanAgain = false; this.cleanup(); }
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
