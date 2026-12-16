'use strict';
/**
 * Pengaturan yang bisa diubah dari halaman Pengaturan.
 * Nilai disimpan di tabel `settings` dan menimpa nilai dari .env.
 */
const crypto = require('crypto');
const fs = require('fs');
const db = require('./db');
const config = require('./config');

db.exec('CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)');

// key settings -> properti config, batas, satuan
const FIELDS = {
  pollInterval: { min: 5, max: 300, label: 'Interval polling trafik & resource', unit: 'detik' },
  countInterval: { min: 10, max: 900, label: 'Interval hitung user & deteksi interface/WAN', unit: 'detik' },
  storeInterval: { min: 30, max: 900, label: 'Interval simpan ke database', unit: 'detik' },
  retentionDays: { min: 1, max: 730, label: 'Lama simpan riwayat', unit: 'hari' },
  snmpTimeout: { min: 500, max: 15000, label: 'Timeout SNMP', unit: 'ms' },
  snmpRetries: { min: 0, max: 5, label: 'Percobaan ulang SNMP', unit: 'kali' },
  concurrency: { min: 1, max: 50, label: 'Router dipolling bersamaan', unit: 'router' },
  sessionHours: { min: 1, max: 720, label: 'Lama sesi login', unit: 'jam' },
  pingMethod: { min: 0, max: 1, label: 'Metode ping', unit: '', options: { 0: 'SNMP (tanpa ICMP)', 1: 'ICMP (ping biasa)' } },
  oltPollInterval: { min: 5, max: 300, label: 'Interval polling trafik OLT', unit: 'detik' },
  oltStatusInterval: { min: 15, max: 600, label: 'Interval status & redaman ONU', unit: 'detik' },
  onuRxWarn: { min: -40, max: 0, label: 'Redaman ONU waspada', unit: 'dBm' },
  onuRxBad: { min: -40, max: 0, label: 'Redaman ONU buruk', unit: 'dBm' },
  oltRxBad: { min: -40, max: 0, label: 'Rx di OLT buruk', unit: 'dBm' },
  onuTempHot: { min: 30, max: 100, label: 'Suhu ONU panas', unit: '°C' },
  pingWarn: { min: 5, max: 2000, label: 'Ping kuning mulai', unit: 'ms' },
  pingBad: { min: 10, max: 5000, label: 'Ping merah mulai', unit: 'ms' },
};
if (config.pingMethod === undefined) config.pingMethod = 1; // bawaan: ICMP (ping biasa)
for (const [k, v] of Object.entries({ oltPollInterval: 20, oltStatusInterval: 30, onuRxWarn: -25, onuRxBad: -27, oltRxBad: -30, onuTempHot: 70, pingWarn: 60, pingBad: 150 })) if (config[k] === undefined) config[k] = v;

// nilai dari .env dibatasi ke rentang yang sah (mis. POLL_INTERVAL=3 -> 5)
for (const [k, f] of Object.entries(FIELDS)) {
  if (typeof config[k] === 'number' && !f.options) config[k] = Math.min(f.max, Math.max(f.min, config[k]));
}

const defaultsFrom = () => Object.fromEntries(Object.keys(FIELDS).map((k) => [k, config[k]]));
const defaults = defaultsFrom();

const qGet = db.prepare('SELECT value FROM settings WHERE key = ?');
const qSet = db.prepare(
  'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
);

// terapkan nilai tersimpan ke config saat start
for (const k of Object.keys(FIELDS)) {
  const row = qGet.get(k);
  if (row) {
    const n = Number(row.value);
    if (Number.isFinite(n)) config[k] = n;
  }
}

function values() {
  return Object.fromEntries(Object.keys(FIELDS).map((k) => [k, config[k]]));
}

/** Validasi & simpan. Mengembalikan { changed: [keys] } atau { error } */
function update(input) {
  const changed = [];
  const next = {};
  for (const [k, f] of Object.entries(FIELDS)) {
    if (input[k] === undefined || input[k] === '' || input[k] === null) continue;
    const n = Number(input[k]);
    if (!Number.isInteger(n) || n < f.min || n > f.max) {
      return { error: `${f.label} harus angka bulat ${f.min}–${f.max} ${f.unit}` };
    }
    next[k] = n;
  }
  const merged = { ...values(), ...next };
  if (merged.countInterval < merged.pollInterval) {
    return { error: 'Interval hitung user tidak boleh lebih kecil dari interval polling' };
  }
  if (merged.onuRxBad >= merged.onuRxWarn) {
    return { error: 'Batas redaman buruk harus lebih rendah (lebih negatif) dari batas waspada' };
  }
  if (merged.pingBad <= merged.pingWarn) {
    return { error: 'Batas ping merah harus lebih besar dari batas kuning' };
  }
  if (merged.storeInterval < merged.pollInterval) {
    return { error: 'Interval simpan tidak boleh lebih kecil dari interval polling' };
  }
  db.transaction(() => {
    for (const [k, v] of Object.entries(next)) {
      if (config[k] !== v) changed.push(k);
      config[k] = v;
      qSet.run(k, String(v));
    }
  })();
  return { changed };
}

function resetDefaults() {
  db.prepare(`DELETE FROM settings WHERE key IN (${Object.keys(FIELDS).map(() => '?').join(',')})`).run(
    ...Object.keys(FIELDS)
  );
  Object.assign(config, defaults);
  return { changed: Object.keys(FIELDS) };
}

/* ---------- password dashboard (hash scrypt di DB, menimpa .env) ---------- */
function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(pw, salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(input) {
  const pw = String(input || '');
  const row = qGet.get('password_hash');
  if (row) {
    const [, salt, hash] = row.value.split('$');
    const a = crypto.scryptSync(pw, salt, 32);
    const b = Buffer.from(hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  if (!config.password) return false; // belum ada password sama sekali -> wajib setup dulu
  const a = crypto.createHash('sha256').update(pw).digest();
  const b = crypto.createHash('sha256').update(config.password).digest();
  return crypto.timingSafeEqual(a, b);
}

/** simpan/baca objek JSON di tabel settings (dipakai notifikasi) */
function getJson(key, def) {
  const row = qGet.get(key);
  if (!row) return def;
  try { return JSON.parse(row.value); } catch (_) { return def; }
}
function setJson(key, val) {
  qSet.run(key, JSON.stringify(val));
}

/* ---------- identitas / nama panel ---------- */
const DEFAULT_BRAND = { name: 'NOC Monitoring', sub: 'MikroTik · OLT' };
function getBrand() {
  const b = getJson('brand', null);
  if (!b || typeof b !== 'object') return { ...DEFAULT_BRAND };
  const name = String(b.name || '').trim() || DEFAULT_BRAND.name;
  const sub = b.sub === undefined || b.sub === null ? DEFAULT_BRAND.sub : String(b.sub).trim();
  return { name, sub };
}
function setBrand(input) {
  const name = String(input?.name || '').trim();
  const sub = String(input?.sub ?? '').trim();
  if (!name) return { error: 'Nama panel wajib diisi' };
  if (name.length > 48) return { error: 'Nama panel maksimal 48 karakter' };
  if (sub.length > 64) return { error: 'Subjudul maksimal 64 karakter' };
  const val = { name, sub };
  setJson('brand', val);
  return { brand: val };
}

/** true bila belum ada password (DB maupun .env): tampilkan setup wizard */
function needsSetup() {
  return !qGet.get('password_hash') && !config.password;
}

/** SESSION_SECRET kosong -> pakai rahasia acak yang disimpan di DB agar login tidak hilang saat restart */
function sessionSecret() {
  let row = qGet.get('session_secret');
  if (!row) {
    qSet.run('session_secret', crypto.randomBytes(32).toString('hex'));
    row = qGet.get('session_secret');
  }
  return row.value;
}

function setPassword(pw) {
  qSet.run('password_hash', hashPassword(pw));
  // ganti epoch sesi -> semua sesi lama keluar
  qSet.run('session_epoch', crypto.randomBytes(6).toString('hex'));
}

function sessionEpoch() {
  return qGet.get('session_epoch')?.value || '0';
}

function stats() {
  let dbSize = 0;
  for (const ext of ['', '-wal']) {
    try {
      dbSize += fs.statSync(config.dbPath + ext).size;
    } catch (_) {}
  }
  const c = (sql) => db.prepare(sql).get().c;
  return {
    dbPath: config.dbPath,
    dbSize,
    routers: c('SELECT COUNT(*) c FROM routers'),
    interfaces: c('SELECT COUNT(*) c FROM interfaces WHERE present = 1'),
    monitored: c('SELECT COUNT(*) c FROM interfaces WHERE present = 1 AND monitored = 1'),
    trafficSamples: c('SELECT COUNT(*) c FROM traffic_samples'),
    resourceSamples: c('SELECT COUNT(*) c FROM resource_samples'),
    oldest: db.prepare('SELECT MIN(ts) t FROM resource_samples').get().t,
    passwordFromDb: !!qGet.get('password_hash'),
  };
}

module.exports = {
  needsSetup,
  getJson,
  setJson,
  sessionSecret,
  getBrand,
  setBrand,
  FIELDS, defaults, values, update, resetDefaults, verifyPassword, setPassword, sessionEpoch, stats };
