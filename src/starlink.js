'use strict';
/**
 * Monitoring antena Starlink lewat API lokalnya (gRPC, bawaan 192.168.100.1:9200).
 * Data: status, ping, packet loss, trafik, daya, halangan, peringatan, dan riwayat putus. Satu-satunya perintah: reboot.
 */
const EventEmitter = require('events');
const db = require('./db');
const config = require('./config');
const { Dish, outageMs } = require('./dish');

db.exec(`
CREATE TABLE IF NOT EXISTS starlinks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL, host TEXT NOT NULL, port INTEGER NOT NULL DEFAULT 9200,
  enabled INTEGER NOT NULL DEFAULT 1,
  cycle_day INTEGER NOT NULL DEFAULT 1,
  cyc_start INTEGER, cyc_base REAL NOT NULL DEFAULT 0, cyc_rx REAL NOT NULL DEFAULT 0, cyc_tx REAL NOT NULL DEFAULT 0, cyc_since INTEGER,
  status TEXT NOT NULL DEFAULT 'unknown', last_seen INTEGER, last_error TEXT,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);
CREATE TABLE IF NOT EXISTS starlink_samples (
  starlink_id INTEGER NOT NULL REFERENCES starlinks(id) ON DELETE CASCADE,
  ts INTEGER NOT NULL, ping_ms REAL, ping_loss REAL, rx_bps REAL, tx_bps REAL, rx_max REAL, tx_max REAL, power REAL,
  PRIMARY KEY (starlink_id, ts)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS starlink_daily (
  starlink_id INTEGER NOT NULL REFERENCES starlinks(id) ON DELETE CASCADE,
  day INTEGER NOT NULL, rx REAL NOT NULL, tx REAL NOT NULL,
  PRIMARY KEY (starlink_id, day)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS starlink_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  starlink_id INTEGER NOT NULL REFERENCES starlinks(id) ON DELETE CASCADE,
  ts INTEGER NOT NULL, type TEXT NOT NULL, detail TEXT, duration REAL, ref TEXT
);
CREATE INDEX IF NOT EXISTS idx_starlink_events ON starlink_events(starlink_id, ts);
CREATE UNIQUE INDEX IF NOT EXISTS idx_starlink_events_ref ON starlink_events(starlink_id, ref) WHERE ref IS NOT NULL;
`);

const STATUS_MS = Number(process.env.STARLINK_STATUS_MS) || 5000;
const HISTORY_MS = Number(process.env.STARLINK_HISTORY_MS) || 15000;
const MAP_MS = 5 * 60000;
const FAIL_LIMIT = 3; // gagal berturut-turut sebelum dianggap offline…
const DOWN_AFTER = (Number(process.env.STARLINK_DOWN_MS) || 45000) / 1000; // …dan tidak ada jawaban apa pun selama ini
const OUTAGE_S = 30; // putus dari satelit selama ini baru diberitahukan
const REBOOT_WAIT = 5 * 60; // jeda antar reboot (detik)

const CAUSE = {
  0: 'Tidak diketahui', 1: 'Antena sedang menyala', 2: 'Antena dilipat', 3: 'Mati karena kepanasan', 4: 'Tidak dapat jadwal satelit',
  5: 'Tidak ada satelit', 6: 'Terhalang', 7: 'Tidak ada sinyal turun', 8: 'Jaringan Starlink tidak membalas ping', 9: 'Motor antena bergerak',
  10: 'Tes kabel', 11: 'Mode tidur', 13: 'Mencari satelit', 14: 'Pemancar dimatikan',
};
const DISABLED = {
  2: 'Tidak ada akun aktif', 3: 'Terlalu jauh dari alamat layanan', 4: 'Berada di laut', 6: 'Negara diblokir', 7: 'Kuota habis', 8: 'Sel dinonaktifkan',
  10: 'Roaming dibatasi', 11: 'Lokasi tidak diketahui', 12: 'Akun dinonaktifkan', 13: 'Versi tidak didukung', 14: 'Bergerak terlalu cepat',
  15: 'Pembatasan jalur penerbangan', 16: 'Area diblokir', 17: 'Di luar wilayah layanan',
};
const UPDATE = { 1: 'Sudah terbaru', 2: 'Mengunduh', 3: 'Memeriksa', 4: 'Memasang', 5: 'Memeriksa', 6: 'Menunggu restart', 7: 'Dinonaktifkan', 8: 'Gagal' };
const LIMIT = { 2: 'dibatasi kebijakan paket', 3: 'dibatasi pengaturan sendiri', 5: 'kuota terlewati', 6: 'dibatasi ke kecepatan rendah' };
// [teks, tingkat]: 2 = perlu tindakan (ikut dikirim ke Telegram), 1 = peringatan, 0 = keterangan
const ALERT = {
  thermal_shutdown: ['Mati karena kepanasan', 2],
  thermal_throttle: ['Antena kepanasan, kecepatan diturunkan', 2],
  power_supply_thermal_throttle: ['Adaptor daya kepanasan', 2],
  motors_stuck: ['Motor antena macet', 2],
  dish_water_detected: ['Air terdeteksi di antena', 2],
  router_water_detected: ['Air terdeteksi di router Starlink', 2],
  slow_ethernet_speeds: ['Port LAN lambat, periksa kabel', 2],
  slow_ethernet_speeds_100: ['Port LAN hanya 100 Mbps, periksa kabel', 2],
  mast_not_near_vertical: ['Tiang antena tidak tegak', 1],
  unexpected_location: ['Lokasi tidak sesuai alamat layanan', 1],
  lower_signal_than_predicted: ['Sinyal lebih lemah dari perkiraan', 1],
  low_motor_current: ['Arus motor rendah', 1],
  install_pending: ['Update siap dipasang saat antena restart', 0],
  is_heating: ['Pemanas salju aktif', 0],
  is_power_save_idle: ['Mode hemat daya aktif', 0],
};

const now = () => Math.floor(Date.now() / 1000);
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const max = (a) => (a.length ? Math.max(...a) : null);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const dayStart = (ts) => { const d = new Date(ts * 1000); d.setHours(0, 0, 0, 0); return d.getTime() / 1000; };
/** awal siklus tagihan yang memuat waktu ts; tanggal 29-31 dimajukan ke hari terakhir pada bulan yang lebih pendek */
function cycleStart(ts, day) {
  const d = new Date(ts * 1000);
  const at = (y, m) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate())).getTime() / 1000;
  const cur = at(d.getFullYear(), d.getMonth());
  return ts >= cur ? cur : at(d.getFullYear(), d.getMonth() - 1);
}

function errText(e) {
  const code = (/E(CONNREFUSED|HOSTUNREACH|NETUNREACH|TIMEDOUT|CONNRESET|NOTFOUND)/.exec(`${e.code || ''} ${e.message}`) || [])[0];
  return code === 'ENOTFOUND' ? 'Alamat antena tidak ditemukan' : code ? `Antena tidak terjangkau (${code})` : e.message;
}

/** ringkasan jawaban status antena untuk tampilan */
function digest(s) {
  const o = s.obstruction || {}, a = s.alignment || {}, i = s.device_info || {}, g = s.gps || {};
  const alerts = Object.keys(s.alerts || {}).filter((k) => s.alerts[k] && ALERT[k]).map((k) => ({ key: k, text: ALERT[k][0], level: ALERT[k][1] }));
  if (s.alerts?.no_ethernet_link && !s.eth_mbps) alerts.push({ key: 'no_ethernet_link', text: 'Kabel LAN tidak tersambung', level: 2 });
  if (s.snr_low) alerts.push({ key: 'snr_low', text: 'Sinyal terus-menerus lemah', level: 1 });
  if (LIMIT[s.dl_limit]) alerts.push({ key: 'dl_limit', text: `Download ${LIMIT[s.dl_limit]}`, level: 1 });
  if (LIMIT[s.ul_limit]) alerts.push({ key: 'ul_limit', text: `Upload ${LIMIT[s.ul_limit]}`, level: 1 });
  if (s.stow_requested) alerts.push({ key: 'stow', text: 'Antena sedang dilipat', level: 1 });
  alerts.sort((x, y) => y.level - x.level);
  const loss = Math.min(100, (num(s.pop_ping_drop_rate) || 0) * 100);
  const az = num(a.azimuth_deg) ?? num(s.azimuth_deg);
  const disabled = DISABLED[s.disablement] || null;
  return {
    link: disabled ? 'disabled' : s.outage ? 'outage' : 'ok',
    linkText: disabled || (s.outage ? CAUSE[s.outage.cause || 0] || `Kode ${s.outage.cause}` : null),
    ping: s.outage || loss >= 100 ? null : num(s.ping_ms),
    loss,
    rx: num(s.downlink_bps) || 0, tx: num(s.uplink_bps) || 0,
    uptime: s.device_state?.uptime_s ?? null,
    obstruction: { pct: (num(o.fraction_obstructed) || 0) * 100, now: !!o.currently_obstructed },
    alerts,
    info: {
      id: i.id || null, model: i.hardware_version || null, firmware: i.software_version || null, boots: i.bootcount ?? null,
      update: UPDATE[s.update_state] || null, eth: s.eth_mbps || null,
      signal: s.snr_low ? 'Lemah' : s.snr_ok ? 'Normal' : null,
      gps: g.inhibit ? 'off' : g.valid ? 'ok' : 'wait', gpsSats: g.sats || 0,
      azimuth: az === null ? null : (az + 360) % 360, elevation: num(a.elevation_deg) ?? num(s.elevation_deg), tilt: num(a.tilt_deg),
    },
  };
}

/** buffer melingkar antena -> deret urut waktu; sampel detik ke-i ada di posisi i % panjang */
function unroll(h) {
  const size = (h.drop || []).length;
  if (!size || !h.current) return null;
  const n = Math.min(size, h.current);
  const pick = (a) => { if (!a || a.length !== size) return null; const o = []; for (let i = h.current - n; i < h.current; i++) o.push(a[i % size]); return o; };
  const loss = pick(h.drop).map((v) => Math.min(100, Math.max(0, v * 100)));
  const ping = pick(h.ping);
  return { n, loss, ping: ping && ping.map((v, i) => (loss[i] >= 100 ? null : v)), rx: pick(h.down), tx: pick(h.up), power: pick(h.power_w) || pick(h.power_in) };
}

class StarlinkMonitor extends EventEmitter {
  constructor() {
    super();
    this.items = new Map();
    this.running = false;
    this.q = {
      all: db.prepare('SELECT * FROM starlinks ORDER BY id'),
      one: db.prepare('SELECT * FROM starlinks WHERE id = ?'),
      status: db.prepare('UPDATE starlinks SET status = ?, last_seen = COALESCE(?, last_seen), last_error = ? WHERE id = ?'),
      event: db.prepare('INSERT INTO starlink_events (starlink_id, ts, type, detail, duration, ref) VALUES (?, ?, ?, ?, ?, ?)'),
      outage: db.prepare(`INSERT INTO starlink_events (starlink_id, ts, type, detail, duration, ref) VALUES (?, ?, 'outage', ?, ?, ?)
        ON CONFLICT(starlink_id, ref) WHERE ref IS NOT NULL DO UPDATE SET detail = excluded.detail, duration = excluded.duration
        WHERE detail IS NOT excluded.detail OR duration IS NOT excluded.duration`),
      lastTs: db.prepare('SELECT MAX(ts) AS m FROM starlink_samples WHERE starlink_id = ?'),
      sample: db.prepare('INSERT OR IGNORE INTO starlink_samples (starlink_id, ts, ping_ms, ping_loss, rx_bps, tx_bps, rx_max, tx_max, power) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'),
      daily: db.prepare('INSERT INTO starlink_daily (starlink_id, day, rx, tx) VALUES (?, ?, ?, ?) ON CONFLICT(starlink_id, day) DO UPDATE SET rx = rx + excluded.rx, tx = tx + excluded.tx'),
      today: db.prepare('SELECT rx, tx FROM starlink_daily WHERE starlink_id = ? AND day = ?'),
      cycle: db.prepare('UPDATE starlinks SET cyc_start = ?, cyc_base = ?, cyc_rx = ?, cyc_tx = ?, cyc_since = ? WHERE id = ?'),
      lastReboot: db.prepare("SELECT MAX(ts) AS m FROM starlink_events WHERE starlink_id = ? AND type = 'reboot'"),
    };
  }

  start() {
    this.running = true;
    for (const row of this.q.all.all()) this.open(row);
    this.cleanTimers = [setTimeout(() => this.cleanup(), 120000), setInterval(() => this.cleanup(), 3600000)];
    for (const t of this.cleanTimers) t.unref();
  }
  stop() {
    this.running = false;
    for (const t of this.cleanTimers || []) clearInterval(t);
    for (const it of this.items.values()) this.close(it);
    this.items.clear();
  }

  open(row) {
    const addr = `${row.host.includes(':') ? `[${row.host}]` : row.host}:${row.port}`;
    // riwayat & peta (jawaban besar) memakai sambungan sendiri supaya tidak menghambat pembacaan status
    const it = { row, dish: new Dish(addr), bulk: new Dish(addr), okAt: Date.now() / 1000, statusAt: 0, fails: 0, live: null, recent: null, map: null, mapError: null, timers: {}, closed: false, status: row.enabled ? row.status : 'disabled', since: row.last_seen, updated: null, counter: null, end: 0, outageAt: null, outageSent: false, alertKeys: null, rebooting: false };
    if (row.enabled && it.status === 'disabled') it.status = 'unknown';
    this.items.set(row.id, it);
    if (!row.enabled || !this.running) return it;
    this.loop(it, 'status', STATUS_MS, () => this.pollStatus(it));
    this.loop(it, 'history', HISTORY_MS, () => this.pollHistory(it), 300);
    this.loop(it, 'map', MAP_MS, () => this.pollMap(it), 1500);
    return it;
  }
  close(it) {
    it.closed = true;
    for (const t of Object.values(it.timers)) clearTimeout(t);
    it.dish.drop();
    it.bulk.drop();
  }
  loop(it, key, ms, fn, first = 0) {
    const run = async () => {
      try { await fn(); } catch (e) { if (!it.closed && it.status === 'up' && key !== 'history') console.error(`[starlink] ${it.row.name}:`, e.message); }
      if (!it.closed) it.timers[key] = setTimeout(run, ms);
    };
    it.timers[key] = setTimeout(run, first);
  }
  add(id) { this.open(this.q.one.get(id)); this.push(id); }
  reload(id) {
    const old = this.items.get(id);
    if (old) this.close(old);
    this.add(id);
  }
  remove(id) {
    const it = this.items.get(id);
    if (it) this.close(it);
    this.items.delete(id);
    this.emit('removed', id);
  }
  push(id) { const s = this.publicState(id); if (s) this.emit('update', s); }

  async pollStatus(it) {
    let s;
    try { s = await it.dish.call('status'); } catch (e) {
      if (it.closed) return;
      it.fails++;
      const msg = errText(e);
      it.row.last_error = msg;
      if (it.fails >= FAIL_LIMIT && it.status !== 'down' && Date.now() / 1000 - it.okAt >= DOWN_AFTER) {
        const was = it.status;
        it.status = 'down';
        it.outageAt = null; it.outageSent = false; it.alertKeys = null;
        this.q.status.run('down', null, msg, it.row.id);
        if (was === 'up') {
          this.q.event.run(it.row.id, now(), 'down', msg, null, null);
          this.emit('event', { kind: 'starlink_down', id: it.row.id, name: it.row.name, host: it.row.host, error: msg });
        }
      }
      return this.push(it.row.id);
    }
    if (it.closed) return;
    const t = now();
    it.fails = 0; it.live = digest(s); it.statusAt = t;
    this.answered(it, t);
    this.checkLink(it, t);
    this.push(it.row.id);
  }

  /** antena menjawab permintaan apa pun (status atau riwayat): berarti terjangkau */
  answered(it, t) {
    const was = it.status, seen = it.row.last_seen;
    it.status = 'up'; it.updated = t; it.okAt = Date.now() / 1000;
    it.row.last_seen = t; it.row.last_error = null;
    // last_seen ditulis paling sering semenit sekali supaya disk tidak terus bekerja
    if (was !== 'up' || t - (it.savedAt || 0) >= 60) { this.q.status.run('up', t, null, it.row.id); it.savedAt = t; }
    if (was === 'down') {
      const downFor = seen ? t - seen : null;
      this.q.event.run(it.row.id, t, 'up', null, downFor, null);
      this.emit('event', { kind: 'starlink_up', id: it.row.id, name: it.row.name, host: it.row.host, downFor });
    }
  }

  /** antena terjangkau, tetapi tidak tersambung ke satelit / layanan dimatikan; plus peringatan baru */
  checkLink(it, t) {
    const L = it.live;
    if (L.link !== 'ok') {
      it.outageAt ||= t;
      it.outageText = L.linkText;
      if (!it.outageSent && t - it.outageAt >= OUTAGE_S) {
        it.outageSent = true;
        this.emit('event', { kind: 'starlink_outage', id: it.row.id, name: it.row.name, cause: L.linkText, at: it.outageAt });
      }
    } else if (it.outageAt) {
      if (it.outageSent) this.emit('event', { kind: 'starlink_ok', id: it.row.id, name: it.row.name, downFor: t - it.outageAt });
      it.outageAt = null; it.outageSent = false;
    }
    const keys = new Set(L.alerts.filter((a) => a.level === 2).map((a) => a.key));
    if (it.alertKeys) for (const a of L.alerts) if (a.level === 2 && !it.alertKeys.has(a.key)) this.emit('event', { kind: 'starlink_alert', id: it.row.id, name: it.row.name, text: a.text });
    it.alertKeys = keys;
  }

  async pollHistory(it) {
    const h = await it.bulk.call('history', 20000);
    if (it.closed) return;
    const u = unroll(h);
    if (!u) return;
    // Patokan waktu dijaga tetap selama penghitung antena berlanjut, supaya batas menit tidak bergeser.
    const ms = Date.now();
    let end = it.counter !== null && h.current >= it.counter ? it.end + (h.current - it.counter) * 1000 : ms;
    if (Math.abs(end - ms) > 3000) end = ms;
    it.counter = h.current; it.end = end;
    const start = Math.floor(end / 1000) - u.n;
    it.recent = { start, ...u };
    this.store(it, start, u);
    const t = now();
    this.answered(it, t);
    // status sedang lambat dijawab: angka saat ini diambil dari 5 detik terakhir riwayat
    if (it.live && t - it.statusAt > 15) {
      const last = (a) => (a ? mean(a.slice(-5).filter((v) => num(v) !== null)) : null);
      Object.assign(it.live, { rx: last(u.rx) ?? 0, tx: last(u.tx) ?? 0, ping: last(u.ping), loss: last(u.loss) ?? 0 });
      this.push(it.row.id);
    }
    for (const o of h.outages || []) if (o.start) {
      this.q.outage.run(it.row.id, Math.floor(outageMs(o.start) / 1000), CAUSE[o.cause || 0] || `Kode ${o.cause}`, Number(o.duration || 0n) / 1e9, String(o.start));
    }
  }

  /** simpan menit yang 60 detiknya lengkap di buffer */
  store(it, start, u) {
    const id = it.row.id;
    const last = this.q.lastTs.get(id).m || 0;
    const groups = new Map();
    for (let i = 0; i < u.n; i++) { const m = Math.floor((start + i) / 60) * 60; if (m > last) { if (!groups.has(m)) groups.set(m, []); groups.get(m).push(i); } }
    db.transaction(() => {
      for (const [m, idx] of groups) {
        if (idx.length < 60) continue;
        const at = (a) => (a ? idx.map((i) => a[i]).filter((v) => num(v) !== null) : []);
        const rx = at(u.rx), tx = at(u.tx);
        if (!this.q.sample.run(id, m, mean(at(u.ping)), mean(at(u.loss)), mean(rx), mean(tx), max(rx), max(tx), mean(at(u.power))).changes) continue;
        const brx = sum(rx) / 8, btx = sum(tx) / 8;
        this.q.daily.run(id, dayStart(m), brx, btx);
        this.count(it.row, m, brx, btx);
      }
    })();
  }
  /** pemakaian per siklus tagihan */
  count(r, ts, rx, tx) {
    const cs = cycleStart(ts, r.cycle_day);
    if (r.cyc_start === null || cs > r.cyc_start) Object.assign(r, { cyc_start: cs, cyc_base: 0, cyc_rx: 0, cyc_tx: 0, cyc_since: ts });
    else if (ts < (r.cyc_since || 0)) return; // sudah termasuk dalam angka awal yang diisi pengguna
    r.cyc_since ??= ts;
    r.cyc_rx += rx; r.cyc_tx += tx;
    this.q.cycle.run(r.cyc_start, r.cyc_base, r.cyc_rx, r.cyc_tx, r.cyc_since, r.id);
  }
  /** angka awal dari aplikasi Starlink (byte), berlaku untuk siklus yang sedang berjalan */
  setCycle(id, day, base) {
    const t = now();
    db.prepare('UPDATE starlinks SET cycle_day = ? WHERE id = ?').run(day, id);
    if (base !== null) this.q.cycle.run(cycleStart(t, day), base, 0, 0, t, id);
    else {
      // tanggal siklus diganti tanpa angka baru: hitung ulang dari catatan harian
      const cs = cycleStart(t, day);
      const s = db.prepare('SELECT SUM(rx) rx, SUM(tx) tx, MIN(day) d FROM starlink_daily WHERE starlink_id = ? AND day >= ?').get(id, cs);
      this.q.cycle.run(cs, 0, s.rx || 0, s.tx || 0, s.d || null, id);
    }
  }

  async pollMap(it) {
    try {
      const m = await it.bulk.call('map', 20000);
      if (!m.rows || !m.cols || (m.snr || []).length !== m.rows * m.cols) throw new Error('Peta belum tersedia');
      // 0 belum terpetakan, 1 terhalang, 2 terbuka
      // frame 2 = peta mengikuti arah antena, bukan arah mata angin
      it.map = { rows: m.rows, cols: m.cols, compass: m.frame !== 2, cells: m.snr.map((v) => (v < 0 ? '0' : v < 0.5 ? '1' : '2')).join('') };
      it.mapError = null;
    } catch (e) { it.mapError = e.grpc ? 'Model antena ini tidak menyediakan peta halangan' : errText(e); }
  }

  rebootWait(id) { const m = this.q.lastReboot.get(id).m; return m ? Math.max(0, m + REBOOT_WAIT - now()) : 0; }
  async reboot(id) {
    const it = this.items.get(id);
    if (!it) throw Object.assign(new Error('Starlink tidak ditemukan'), { code: 404 });
    if (it.rebooting || this.rebootWait(id)) throw Object.assign(new Error('Baru saja di-reboot. Tunggu beberapa menit.'), { code: 429 });
    if (it.status !== 'up') throw Object.assign(new Error('Antena tidak terhubung, perintah tidak dikirim'), { code: 503 });
    it.rebooting = true;
    try {
      let sure = true;
      try { await it.dish.call('reboot'); } catch (e) {
        if (e.grpc) throw Object.assign(new Error(`Antena menolak perintah reboot (kode ${e.grpc})`), { code: 502 });
        sure = false; // koneksi bisa putus sebelum antena sempat menjawab
      }
      this.q.event.run(id, now(), 'reboot', sure ? null : 'belum dikonfirmasi antena', null, null);
      this.push(id);
      return { sure };
    } finally { it.rebooting = false; }
  }

  publicState(id) {
    const it = this.items.get(id);
    if (!it) return null;
    const r = it.row, t = this.q.today.get(id, dayStart(now()));
    return {
      id, name: r.name, host: r.host, port: r.port, status: it.status, last_seen: r.last_seen, last_error: r.last_error, updated_at: it.updated,
      live: it.live, today: { rx: t?.rx || 0, tx: t?.tx || 0 },
      // siklus lama sudah lewat tetapi belum ada data baru: mulai lagi dari nol
      cycle: { day: r.cycle_day, start: cycleStart(now(), r.cycle_day), ...(r.cyc_start === cycleStart(now(), r.cycle_day) ? { base: r.cyc_base, rx: r.cyc_rx, tx: r.cyc_tx, since: r.cyc_since } : { base: 0, rx: 0, tx: 0, since: null }) },
      rebootWait: this.rebootWait(id),
    };
  }
  list() { return [...this.items.keys()].map((id) => this.publicState(id)); }

  /** 15 menit terakhir dari memori antena, dirata-ratakan per 5 detik */
  realtime(id) {
    const it = this.items.get(id), R = it?.recent, b = 5;
    if (!R || it.status !== 'up') return { bucket: b, rows: [] };
    const rows = [];
    for (let i = (b - (R.start % b)) % b; i + b <= R.n; i += b) {
      const at = (a) => (a ? mean(a.slice(i, i + b).filter((v) => num(v) !== null)) : null);
      rows.push({ t: R.start + i, rx: at(R.rx), tx: at(R.tx), ping_ms: at(R.ping), ping_loss: at(R.loss), power: at(R.power) });
    }
    return { bucket: b, rows };
  }

  async cleanup() {
    try {
      const cut = now() - config.retentionDays * 86400;
      if (!db.open) return;
      db.prepare('DELETE FROM starlink_samples WHERE ts < ?').run(cut);
      db.prepare('DELETE FROM starlink_events WHERE ts < ?').run(cut);
      db.prepare('DELETE FROM starlink_daily WHERE day < ?').run(now() - config.dailyRetentionDays * 86400);
    } catch (e) { console.error('[starlink cleanup]', e.message); }
  }

  /** coba sambung sekali tanpa menyimpan (tombol Tes koneksi) */
  async test(host, port) {
    const d = new Dish(`${host.includes(':') ? `[${host}]` : host}:${port}`);
    try { return digest(await d.call('status')); } catch (e) { throw new Error(errText(e)); } finally { d.drop(); }
  }
}

module.exports = new StarlinkMonitor();
module.exports._test = { cycleStart, unroll, digest };
