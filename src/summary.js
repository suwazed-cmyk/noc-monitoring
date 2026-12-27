'use strict';
/**
 * Ringkasan riwayat router, dihitung dari sampel per menit:
 * - per hari      : grafik 1 tahun & perhitungan SLA 30 hari
 * - per 30 menit  : grafik 7 & 30 hari di Dashboard (jumlah semua router)
 *
 * Dengan puluhan router, riwayat 30 hari berisi jutaan baris. Karena itu setiap pekerjaan di sini dipecah
 * kecil (per router per hari, atau per potongan waktu) dengan jeda, jadi polling & halaman web tidak tertahan.
 */
const db = require('./db');
const config = require('./config');

const HALF = 1800;
const DAY = 86400;
const now = () => Math.floor(Date.now() / 1000);
const tzOff = () => -new Date().getTimezoneOffset() * 60; // detik, zona waktu server
const dayStart = (t, off = tzOff()) => Math.floor((t + off) / DAY) * DAY - off;

// sampel dihitung "hidup" bila SNMP menjawab (uptime terisi) atau ping berhasil
const ALIVE = '(cpu IS NOT NULL OR uptime IS NOT NULL OR (ping_loss IS NOT NULL AND ping_loss < 100))';
const MEM = 'AVG(CASE WHEN mem_total > 0 THEN mem_used * 100.0 / mem_total END)';
const TEMP = 'AVG(COALESCE(temperature, cpu_temperature))';
const halfOf = `CAST(ts / ${HALF} AS INTEGER) * ${HALF}`;
// rata-rata berbobot jumlah sampel (n): setengah jam yang baru berisi 2 sampel tidak dihitung sama dengan yang penuh
const wavg = (c) => `SUM(${c} * n) / SUM(CASE WHEN ${c} IS NOT NULL THEN n END)`;

const q = {
  routers: db.prepare('SELECT id FROM routers'),
  dayRes: db.prepare(`INSERT OR REPLACE INTO daily_resource (router_id, day, cpu, mem_used, mem_total, disk_used, disk_total,
      temperature, cpu_temperature, voltage, pppoe, hotspot, ping_ms, ping_loss, up_samples, total_samples)
    SELECT router_id, @d, AVG(cpu), AVG(mem_used), MAX(mem_total), AVG(disk_used), MAX(disk_total),
      AVG(temperature), AVG(cpu_temperature), AVG(voltage), MAX(pppoe), MAX(hotspot), AVG(ping_ms), AVG(ping_loss),
      SUM(CASE WHEN ${ALIVE} THEN 1 ELSE 0 END), COUNT(*)
    FROM resource_samples WHERE router_id = @id AND ts >= @d AND ts < @d + ${DAY} GROUP BY router_id`),
  dayTraffic: db.prepare(`INSERT OR REPLACE INTO daily_traffic (interface_id, day, rx_bps, tx_bps, rx_max, tx_max)
    SELECT interface_id, @d, AVG(rx_bps), AVG(tx_bps), MAX(rx_max), MAX(tx_max)
    FROM traffic_samples WHERE interface_id IN (SELECT id FROM interfaces WHERE router_id = @id)
      AND ts >= @d AND ts < @d + ${DAY} GROUP BY interface_id`),
  dayWan: db.prepare(`INSERT OR REPLACE INTO daily_wan (router_id, day, rx_bps, tx_bps)
    SELECT router_id, @d, AVG(rx_bps), AVG(tx_bps)
    FROM wan_samples WHERE router_id = @id AND ts >= @d AND ts < @d + ${DAY} GROUP BY router_id`),
  halfRes: db.prepare(`INSERT OR REPLACE INTO half_resource (t, router_id, n, cpu, mem, temp, pppoe, hotspot, ping_ms, ping_loss)
    SELECT ${halfOf} AS h, router_id, COUNT(*), AVG(cpu), ${MEM}, ${TEMP}, MAX(pppoe), MAX(hotspot), AVG(ping_ms), AVG(ping_loss)
    FROM resource_samples WHERE router_id = @id AND ts >= @a AND ts < @z GROUP BY h`),
  halfWan: db.prepare(`INSERT OR REPLACE INTO half_wan (t, router_id, n, rx_bps, tx_bps)
    SELECT ${halfOf} AS h, router_id, COUNT(*), AVG(rx_bps), AVG(tx_bps)
    FROM wan_samples WHERE router_id = @id AND ts >= @a AND ts < @z GROUP BY h`),
  lastDay: db.prepare('SELECT MAX(day) d FROM daily_resource'),
  lastHalf: db.prepare('SELECT MAX(t) d FROM half_resource'),
};

/** Satu router, satu hari. Potongan 30 menit dibulatkan keluar agar tetap utuh di zona waktu mana pun. */
const summarizeDay = db.transaction((id, d, daily = true) => {
  if (daily) {
    const p = { id, d };
    q.dayRes.run(p);
    q.dayTraffic.run(p);
    q.dayWan.run(p);
  }
  const h = { id, a: Math.floor(d / HALF) * HALF, z: Math.ceil((d + DAY) / HALF) * HALF };
  q.halfRes.run(h);
  q.halfWan.run(h);
});

let running = false;
let closedDay = null; // hari terakhir yang hari sebelumnya sudah dihitung penuh
let ready = false; // ringkasan 30 menit sudah lengkap sejak aplikasi dinyalakan

/**
 * Perbarui ringkasan. `full` (saat aplikasi dinyalakan): lanjutkan dari ringkasan terakhir yang ada,
 * atau hitung seluruh riwayat bila belum pernah. Selain itu cukup hari ini, plus kemarin sekali setelah ganti hari.
 */
async function update(full = false) {
  if (running || !db.open) return false;
  running = true;
  try {
    const today = dayStart(now());
    // hari tertua sudah terpotong oleh batas simpan: tidak dipakai untuk ringkasan harian
    const cutDay = dayStart(now() - config.retentionDays * DAY);
    let from = closedDay === today ? today : today - DAY;
    if (full) {
      const done = [q.lastDay.get().d, q.lastHalf.get().d];
      from = done.includes(null) ? cutDay : Math.max(cutDay + DAY, dayStart(Math.min(...done)) - DAY);
    }
    const rest = db.breather(12, full ? 6 : 1);
    for (let d = from; d <= today; d += DAY) {
      for (const { id } of q.routers.all()) {
        summarizeDay(id, d, d > cutDay);
        await rest();
        if (!db.open) return false;
      }
    }
    closedDay = today;
    if (full) ready = true;
    return true;
  } catch (e) {
    console.error('[ringkasan]', e.message);
    return false;
  } finally {
    running = false;
  }
}

function dropBefore(cutoff) {
  db.prepare('DELETE FROM half_resource WHERE t < ?').run(cutoff);
  db.prepare('DELETE FROM half_wan WHERE t < ?').run(cutoff);
}

/* ---------- grafik gabungan semua router ---------- */
// tiap router dirata-rata dulu per titik, baru dijumlahkan
const sumRes = (inner) => `SELECT t, COUNT(*) routers, AVG(c) cpu, AVG(m) mem, AVG(tp) temp, SUM(p) pppoe, SUM(h) hotspot,
    AVG(pm) ping_ms, AVG(pl) ping_loss FROM (${inner}) GROUP BY t ORDER BY t`;
const sumWan = (inner) => `SELECT t, SUM(rx) rx, SUM(tx) tx FROM (${inner}) GROUP BY t ORDER BY t`;
const fleet = {
  // langsung dari sampel per menit, untuk satu potongan waktu
  res: db.prepare(sumRes(`SELECT router_id, CAST(ts / @b AS INTEGER) * @b AS t, AVG(cpu) c, ${MEM} m, ${TEMP} tp,
      MAX(pppoe) p, MAX(hotspot) h, AVG(ping_ms) pm, AVG(ping_loss) pl
    FROM resource_samples WHERE ts >= @a AND ts < @z GROUP BY router_id, t`)),
  wan: db.prepare(sumWan(`SELECT router_id, CAST(ts / @b AS INTEGER) * @b AS t, AVG(rx_bps) rx, AVG(tx_bps) tx
    FROM wan_samples WHERE ts >= @a AND ts < @z GROUP BY router_id, t`)),
  // dari ringkasan 30 menit; jam terakhir (mulai @cut) belum tentu teringkas, jadi dibaca dari sampel per menit
  halfRes: db.prepare(sumRes(`SELECT router_id, CAST(x / @b AS INTEGER) * @b AS t, ${wavg('cpu')} c, ${wavg('mem')} m,
      ${wavg('temp')} tp, MAX(pppoe) p, MAX(hotspot) h, ${wavg('ping_ms')} pm, ${wavg('ping_loss')} pl FROM (
        SELECT t AS x, router_id, n, cpu, mem, temp, pppoe, hotspot, ping_ms, ping_loss FROM half_resource WHERE t >= @a AND t < MIN(@z, @cut)
        UNION ALL
        SELECT ${halfOf} AS x, router_id, COUNT(*), AVG(cpu), ${MEM}, ${TEMP}, MAX(pppoe), MAX(hotspot), AVG(ping_ms), AVG(ping_loss)
        FROM resource_samples WHERE ts >= MAX(@a, @cut) AND ts < @z GROUP BY router_id, x)
      GROUP BY router_id, t`)),
  halfWan: db.prepare(sumWan(`SELECT router_id, CAST(x / @b AS INTEGER) * @b AS t, ${wavg('rx_bps')} rx, ${wavg('tx_bps')} tx FROM (
        SELECT t AS x, router_id, n, rx_bps, tx_bps FROM half_wan WHERE t >= @a AND t < MIN(@z, @cut)
        UNION ALL
        SELECT ${halfOf} AS x, router_id, COUNT(*), AVG(rx_bps), AVG(tx_bps) FROM wan_samples WHERE ts >= MAX(@a, @cut) AND ts < @z GROUP BY router_id, x)
      GROUP BY router_id, t`)),
};

async function compute(since, bucket) {
  const half = ready && bucket % HALF === 0;
  const [res, wan] = half ? [fleet.halfRes, fleet.halfWan] : [fleet.res, fleet.wan];
  // dibaca per potongan waktu yang selalu jatuh di batas titik grafik, supaya tiap titik dihitung utuh
  const step = Math.max(1, Math.round((half ? DAY : HALF) / bucket)) * bucket;
  const cut = Math.floor(now() / HALF) * HALF - HALF;
  const end = now() + 1;
  const rest = db.breather();
  const out = { resource: [], wan: [] };
  for (let a = half ? Math.ceil(since / HALF) * HALF : since; a < end; ) {
    const p = { a, z: Math.min(end, (Math.floor(a / step) + 1) * step), b: bucket, cut };
    for (const [key, sql] of [['resource', res], ['wan', wan]]) {
      if (!db.open) return out;
      out[key].push(...sql.all(p));
      await rest();
    }
    a = p.z;
  }
  return out;
}

const cache = new Map(); // bucket + rentang -> { at, job }
/** Riwayat gabungan semua router. Hasilnya dipakai bersama oleh semua halaman yang terbuka selama 50 detik. */
function fleetHistory(span, bucket) {
  const key = `${span}/${bucket}`;
  const c = cache.get(key);
  if (c && Date.now() - c.at < 50000) return c.job;
  const since = now() - span;
  const job = compute(since, bucket).then((r) => ({ bucket, since, ...r }));
  job.catch(() => cache.delete(key));
  cache.set(key, { at: Date.now(), job });
  return job;
}

module.exports = { ALIVE, DAY, tzOff, dayStart, update, dropBefore, fleetHistory, invalidate: () => cache.clear() };
