'use strict';
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const config = require('./config');

fs.mkdirSync(path.dirname(config.dbPath), { recursive: true });

const db = new Database(config.dbPath);
// auto_vacuum harus dipasang SEBELUM mode WAL: setelah berkas berisi, SQLite mengabaikannya
db.pragma('auto_vacuum = INCREMENTAL');
db.pragma('journal_mode = WAL');
db.pragma('synchronous = NORMAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');
ensureAutoVacuum();

/**
 * Database yang dibuat versi lama tidak punya auto_vacuum sehingga berkasnya tidak pernah mengecil.
 * Ubah sekali saja lewat VACUUM; dilewati bila ruang disk tidak cukup (dicoba lagi saat start berikutnya).
 */
function ensureAutoVacuum() {
  if (db.pragma('auto_vacuum', { simple: true }) === 2) return;
  try {
    const size = fs.statSync(config.dbPath).size;
    const disk = fs.statfsSync ? fs.statfsSync(path.dirname(config.dbPath)) : null;
    if (disk && disk.bavail * disk.bsize < size * 2.2) {
      console.warn('[db] Ruang disk kurang untuk merapikan database, dilewati dulu.');
      return;
    }
    const t = Date.now();
    if (size > 50e6) console.log(`[db] Merapikan database ${Math.round(size / 1e6)} MB, sekali saja. Mohon tunggu…`);
    db.pragma('auto_vacuum = INCREMENTAL');
    db.exec('VACUUM');
    db.pragma('wal_checkpoint(TRUNCATE)');
    console.log(`[db] Database dirapikan (${Math.round(size / 1e6)} MB, ${Date.now() - t} ms). Mulai sekarang berkasnya bisa mengecil.`);
  } catch (e) {
    console.error('[db] Gagal merapikan database:', e.message);
  }
}

db.exec(`
CREATE TABLE IF NOT EXISTS routers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL,
  host          TEXT    NOT NULL,
  port          INTEGER NOT NULL DEFAULT 161,
  snmp_version  TEXT    NOT NULL DEFAULT '2c',
  community     TEXT,
  v3_user       TEXT,
  v3_level      TEXT,
  v3_auth_proto TEXT,
  v3_auth_key   TEXT,
  v3_priv_proto TEXT,
  v3_priv_key   TEXT,
  enabled       INTEGER NOT NULL DEFAULT 1,
  sys_name      TEXT,
  model         TEXT,
  board         TEXT,
  ros_version   TEXT,
  firmware      TEXT,
  serial        TEXT,
  status        TEXT    NOT NULL DEFAULT 'unknown',
  last_seen     INTEGER,
  last_error    TEXT,
  created_at    INTEGER NOT NULL DEFAULT (strftime('%s','now'))
);

CREATE TABLE IF NOT EXISTS interfaces (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  router_id   INTEGER NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
  name        TEXT    NOT NULL,
  if_index    INTEGER,
  if_type     INTEGER,
  monitored   INTEGER NOT NULL DEFAULT 1,
  is_uplink   INTEGER NOT NULL DEFAULT 0,
  present     INTEGER NOT NULL DEFAULT 1,
  UNIQUE(router_id, name)
);

CREATE TABLE IF NOT EXISTS traffic_samples (
  interface_id INTEGER NOT NULL REFERENCES interfaces(id) ON DELETE CASCADE,
  ts           INTEGER NOT NULL,
  rx_bps       REAL,
  tx_bps       REAL,
  rx_max       REAL,
  tx_max       REAL
);
CREATE INDEX IF NOT EXISTS idx_traffic_if_ts ON traffic_samples(interface_id, ts);
CREATE INDEX IF NOT EXISTS idx_traffic_ts ON traffic_samples(ts);

CREATE TABLE IF NOT EXISTS resource_samples (
  router_id       INTEGER NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
  ts              INTEGER NOT NULL,
  cpu             REAL,
  mem_used        REAL,
  mem_total       REAL,
  disk_used       REAL,
  disk_total      REAL,
  temperature     REAL,
  cpu_temperature REAL,
  voltage         REAL,
  uptime          INTEGER,
  pppoe           INTEGER,
  hotspot         INTEGER
);
CREATE INDEX IF NOT EXISTS idx_resource_router_ts ON resource_samples(router_id, ts);
CREATE INDEX IF NOT EXISTS idx_resource_ts ON resource_samples(ts);
`);

// migrasi: nama otomatis dari identity router
const cols = db.prepare('PRAGMA table_info(routers)').all().map((c) => c.name);
if (!cols.includes('wan_mode')) db.exec("ALTER TABLE routers ADD COLUMN wan_mode TEXT NOT NULL DEFAULT 'auto'");
if (!cols.includes('auto_name')) db.exec('ALTER TABLE routers ADD COLUMN auto_name INTEGER NOT NULL DEFAULT 0');
// ping per router: 'auto' | 'icmp' | 'snmp' | 'off', dan alamat ping khusus (opsional)
if (!cols.includes('ping_mode')) db.exec("ALTER TABLE routers ADD COLUMN ping_mode TEXT NOT NULL DEFAULT 'auto'");
if (!cols.includes('ping_host')) db.exec('ALTER TABLE routers ADD COLUMN ping_host TEXT');

// migrasi: interface dipantau hanya yang dipilih (bawaan kosong) + WAN otomatis
const ifCols = db.prepare('PRAGMA table_info(interfaces)').all().map((c) => c.name);
if (!ifCols.includes('auto_mon')) {
  db.exec('ALTER TABLE interfaces ADD COLUMN auto_mon INTEGER NOT NULL DEFAULT 0');
  // sekali saja: interface selain WAN tidak lagi dipantau otomatis, pengguna memilih sendiri
  db.exec('UPDATE interfaces SET monitored = 0 WHERE is_uplink = 0');
}

// kolom ping (server -> router)
const resCols = db.prepare('PRAGMA table_info(resource_samples)').all().map((c) => c.name);
if (!resCols.includes('ping_ms')) db.exec('ALTER TABLE resource_samples ADD COLUMN ping_ms REAL');
if (!resCols.includes('ping_loss')) db.exec('ALTER TABLE resource_samples ADD COLUMN ping_loss REAL');

// riwayat trafik WAN per router (tetap benar walau WAN berpindah interface)
db.exec(`
CREATE TABLE IF NOT EXISTS wan_samples (
  router_id INTEGER NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
  ts        INTEGER NOT NULL,
  rx_bps    REAL,
  tx_bps    REAL,
  step      INTEGER
);
CREATE INDEX IF NOT EXISTS idx_wan_router_ts ON wan_samples(router_id, ts);
CREATE INDEX IF NOT EXISTS idx_wan_ts ON wan_samples(ts);
`);

// migrasi: simpan durasi interval sampel agar total pemakaian tetap akurat walau storeInterval diubah
const wanCols = db.prepare('PRAGMA table_info(wan_samples)').all().map((c) => c.name);
if (!wanCols.includes('step')) db.exec('ALTER TABLE wan_samples ADD COLUMN step INTEGER');

// ringkasan harian (untuk grafik 1 tahun & perhitungan SLA cepat), disimpan lebih lama dari data per menit
db.exec(`
CREATE TABLE IF NOT EXISTS daily_resource (
  router_id INTEGER NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  cpu REAL, mem_used REAL, mem_total REAL, disk_used REAL, disk_total REAL,
  temperature REAL, cpu_temperature REAL, voltage REAL,
  pppoe INTEGER, hotspot INTEGER, ping_ms REAL, ping_loss REAL,
  up_samples INTEGER, total_samples INTEGER,
  PRIMARY KEY (router_id, day)
);
CREATE TABLE IF NOT EXISTS daily_traffic (
  interface_id INTEGER NOT NULL REFERENCES interfaces(id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  rx_bps REAL, tx_bps REAL, rx_max REAL, tx_max REAL,
  PRIMARY KEY (interface_id, day)
);
CREATE TABLE IF NOT EXISTS daily_wan (
  router_id INTEGER NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
  day INTEGER NOT NULL,
  rx_bps REAL, tx_bps REAL,
  PRIMARY KEY (router_id, day)
);
`);

// ringkasan per 30 menit (untuk grafik 7 & 30 hari di Dashboard), disimpan selama data per menitnya
db.exec(`
CREATE TABLE IF NOT EXISTS half_resource (
  t INTEGER NOT NULL,
  router_id INTEGER NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
  n INTEGER NOT NULL,
  cpu REAL, mem REAL, temp REAL, pppoe INTEGER, hotspot INTEGER, ping_ms REAL, ping_loss REAL,
  PRIMARY KEY (t, router_id)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS half_wan (
  t INTEGER NOT NULL,
  router_id INTEGER NOT NULL REFERENCES routers(id) ON DELETE CASCADE,
  n INTEGER NOT NULL,
  rx_bps REAL, tx_bps REAL,
  PRIMARY KEY (t, router_id)
) WITHOUT ROWID;
`);

const drCols = db.prepare('PRAGMA table_info(daily_resource)').all().map((c) => c.name);
if (!drCols.includes('up_samples')) db.exec('ALTER TABLE daily_resource ADD COLUMN up_samples INTEGER');
if (!drCols.includes('total_samples')) db.exec('ALTER TABLE daily_resource ADD COLUMN total_samples INTEGER');

/* ---------- hapus data lama sedikit demi sedikit agar server tetap menjawab ---------- */
const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Untuk pekerjaan panjang yang dipecah kecil-kecil: panggil `await rest()` di tiap langkah. Bila sudah menahan
 * server `busy` milidetik, beri jeda dulu supaya polling dan halaman web tetap berjalan.
 */
function breather(busy = 12, idle = 1) {
  let t = performance.now();
  return async () => {
    if (performance.now() - t < busy) return;
    await pause(idle);
    t = performance.now();
  };
}

/**
 * Hapus baris yang `ts`-nya lebih lama dari cutoff, per potongan. Mengembalikan jumlah baris yang dihapus.
 * byRowid: untuk tabel besar tanpa indeks ts. Baris selalu ditulis urut waktu, jadi cukup cari baris
 * pertama yang masih disimpan, tanpa memindai seluruh tabel.
 */
async function deleteOld(table, cutoff, { byRowid = false, column = 'ts', chunk = 5000 } = {}) {
  if (!db.open) return 0;
  let limit = cutoff;
  if (byRowid) {
    const keep = db.prepare(`SELECT rowid AS id FROM ${table} WHERE ${column} >= ? ORDER BY rowid LIMIT 1`).get(cutoff);
    limit = keep ? keep.id : Number.MAX_SAFE_INTEGER;
  }
  const del = db.prepare(`DELETE FROM ${table} WHERE rowid IN (SELECT rowid FROM ${table} WHERE ${byRowid ? 'rowid' : column} < ? LIMIT ${chunk})`);
  let total = 0;
  while (db.open) {
    const n = del.run(limit).changes;
    total += n;
    if (n < chunk) break;
    await pause(4);
  }
  return total;
}

let reclaiming = null;
/** Kembalikan halaman kosong ke sistem berkas (±4 MB per langkah) sampai hampir habis. */
function reclaimSpace() {
  reclaiming ||= (async () => {
    try {
      while (db.open && db.pragma('freelist_count', { simple: true }) > 256) {
        const before = db.pragma('freelist_count', { simple: true });
        db.pragma('incremental_vacuum(1000)');
        if (db.pragma('freelist_count', { simple: true }) >= before) break; // auto_vacuum belum aktif
        await pause(8);
      }
      if (db.open) db.pragma('wal_checkpoint(PASSIVE)');
    } catch (e) {
      console.error('[db] reclaim:', e.message);
    } finally {
      reclaiming = null;
    }
  })();
  return reclaiming;
}

module.exports = db;
module.exports.deleteOld = deleteOld;
module.exports.reclaimSpace = reclaimSpace;
module.exports.breather = breather;
