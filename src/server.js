'use strict';
const path = require('path');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const config = require('./config');

const db = require('./db');
const poller = require('./poller');
const olts = require('./olt');
const starlinks = require('./starlink');
const auth = require('./auth');
const settings = require('./settings');
const summary = require('./summary');
const C = require('./collector');
const { SnmpClient } = require('./snmp');
const notify = require('./notify');
const secret = require('./crypto');
const { isValidHost } = require('./ping');
const fs = require('fs');
const os = require('os');

// SESSION_SECRET kosong -> rahasia acak yang disimpan di data/session.key
if (config.sessionSecretGenerated) config.sessionSecret = settings.sessionSecret();
if (settings.needsSetup()) console.log('Belum ada password: buka dashboard di browser untuk membuat password (setup wizard).');

const app = express();
// hanya percaya X-Forwarded-* dari Caddy/nginx di server ini sendiri: yang membuka langsung lewat IP:port
// tidak bisa memalsukan alamatnya untuk melewati batas percobaan login
if (config.trustProxy) app.set('trust proxy', 'loopback');
app.disable('x-powered-by');
app.use(express.json({ limit: '100kb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
// Proteksi CSRF tambahan untuk request mutasi API yang mengirim header Origin
app.use('/api', (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return next();
  const origin = req.headers.origin;
  if (!origin) return next();
  try {
    const o = new URL(origin);
    const host = (req.get('host') || '').toLowerCase();
    if (host && o.host.toLowerCase() === host) return next();
  } catch (_) {}
  return res.status(403).json({ error: 'Origin tidak diizinkan' });
});
app.get('/manifest.json', (req, res) => {
  const b = settings.getBrand();
  res.type('application/manifest+json').json({
    name: b.name,
    short_name: b.name.length > 18 ? b.name.slice(0, 18).trim() : b.name,
    description: b.sub || 'Monitoring jaringan MikroTik & OLT GPON realtime via SNMP',
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'any',
    background_color: '#0f172a',
    theme_color: '#2563eb',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
      { src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
    ],
  });
});
app.use(express.static(path.join(__dirname, '..', 'public')));
const chartJsFile = path.join(path.dirname(require.resolve('chart.js')), 'chart.umd.min.js');
app.get('/vendor/chart.umd.min.js', (req, res) => res.sendFile(chartJsFile));

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((e) => {
    console.error(e);
    res.status(500).json({ error: e.message || 'Kesalahan server' });
  });

/* ---------------- Setup pertama (buat password) ---------------- */
app.get('/api/setup', (req, res) => res.json({ needed: settings.needsSetup(), brand: settings.getBrand() }));

app.post('/api/setup', (req, res) => {
  if (!settings.needsSetup()) return res.status(409).json({ error: 'Password sudah dibuat. Silakan login.' });
  const pw = String(req.body?.password || '');
  if (pw.length < 8) return res.status(400).json({ error: 'Password minimal 8 karakter' });
  if (pw !== String(req.body?.confirm || '')) return res.status(400).json({ error: 'Konfirmasi password tidak sama' });
  settings.setPassword(pw);
  auth.setSessionCookie(req, res);
  res.json({ ok: true });
});

/* ---------------- Auth ---------------- */
app.post('/api/login', (req, res) => {
  const ip = req.ip;
  if (settings.needsSetup()) return res.status(409).json({ error: 'Password belum dibuat', setup: true });
  if (!auth.loginAllowed(ip)) return res.status(429).json({ error: 'Terlalu banyak percobaan. Coba lagi 15 menit lagi.' });
  if (!auth.checkPassword(req.body?.password)) {
    auth.loginFailed(ip);
    return res.status(401).json({ error: 'Password salah' });
  }
  auth.loginOk(ip);
  auth.setSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/logout', (req, res) => {
  auth.clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.get('/api/me', auth.requireAuth, (req, res) =>
  res.json({ ok: true, pollInterval: config.pollInterval, storeInterval: config.storeInterval, pingWarn: config.pingWarn, pingBad: config.pingBad, brand: settings.getBrand() })
);

/* ---------------- Notifikasi Telegram ---------------- */
app.get('/api/notify', auth.requireAuth, (req, res) => res.json(notify.publicConfig()));
app.put('/api/notify', auth.requireAuth, (req, res) => {
  const r = notify.update(req.body);
  if (r.error) return res.status(400).json({ error: r.error });
  res.json(notify.publicConfig());
});
app.post('/api/notify/test', auth.requireAuth, wrap(async (req, res) => {
  try {
    await notify.test(req.body);
    res.json({ ok: true });
  } catch (e) {
    res.status(400).json({ error: `Gagal mengirim: ${e.name === 'AbortError' ? 'Telegram tidak terjangkau (timeout)' : e.message}` });
  }
}));
app.post('/api/notify/discover', auth.requireAuth, wrap(async (req, res) => {
  try {
    const r = await notify.discover(req.body);
    res.json(r);
  } catch (e) {
    res.status(400).json({ error: e.name === 'AbortError' ? 'Telegram tidak terjangkau (timeout)' : e.message });
  }
}));

/* ---------------- Domain & HTTPS (dipasang oleh deploy/domain-helper.sh sebagai root) ---------------- */
const DATA_DIR = path.join(__dirname, '..', 'data');
const DOMAIN_REQ = path.join(DATA_DIR, 'domain-request.json');
const DOMAIN_STATUS = path.join(DATA_DIR, 'domain-status.json');
const HELPER_UNIT = '/etc/systemd/system/noc-monitoring-domain.path';
const DOMAIN_RE = /^([a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$/;

function domainStatus() {
  let st = null;
  try { st = JSON.parse(fs.readFileSync(DOMAIN_STATUS, 'utf8')); } catch (_) {}
  return {
    helper: fs.existsSync(HELPER_UNIT),
    pending: fs.existsSync(DOMAIN_REQ),
    behindProxy: !!config.trustProxy,
    host: config.host,
    status: st,
  };
}
app.get('/api/domain', auth.requireAuth, (req, res) => {
  const d = domainStatus();
  res.json(d);
});
app.post('/api/domain', auth.requireAuth, wrap(async (req, res) => {
  const domain = String(req.body?.domain || '').trim().toLowerCase();
  if (!DOMAIN_RE.test(domain)) return res.status(400).json({ error: 'Nama domain tidak valid. Contoh: noc.domainanda.com' });
  // seperti Gerbangku Lite: domain harus sudah punya record A sebelum dipasang
  const ips = await require('dns').promises.resolve4(domain).catch(() => []);
  if (!ips.length) return res.status(400).json({ error: `Domain ${domain} belum mengarah ke IP mana pun. Buat record A ke IP VPS ini dulu (Cloudflare: DNS only).` });
  const d = domainStatus();
  if (!d.helper) return res.status(409).json({ error: 'Pembantu domain belum terpasang di server. Jalankan ulang: sudo bash install.sh' });
  if (d.pending || d.status?.state === 'running') return res.status(409).json({ error: 'Pemasangan domain sedang berjalan' });
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DOMAIN_REQ, JSON.stringify({ domain }), { mode: 0o600 });
  fs.writeFileSync(DOMAIN_STATUS, JSON.stringify({ state: 'queued', message: 'Menunggu pembantu domain…', domain, at: Math.floor(Date.now() / 1000), log: '' }));
  res.json(domainStatus());
}));

/* ---------------- Backup database ---------------- */
app.get('/api/backup', auth.requireAuth, wrap(async (req, res) => {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  const stamp = `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}-${p2(d.getHours())}${p2(d.getMinutes())}`;
  const tmp = path.join(os.tmpdir(), `noc-backup-${process.pid}-${Date.now()}.db`);
  await db.backup(tmp);
  res.download(tmp, `noc-monitoring-${stamp}.db`, () => fs.unlink(tmp, () => {}));
}));

/* ---------------- Pulihkan dari backup ----------------
   1) POST /api/restore/check  (badan = berkas .db mentah) -> berkas diperiksa & disimpan sementara
   2) POST /api/restore/apply  { id }  -> database sekarang disimpan sebagai monitor.db.sebelum-pulih,
      diganti berkas backup, lalu aplikasi dijalankan ulang (oleh systemd, atau oleh dirinya sendiri). */
const RESTORE_MAX = 4 * 1024 * 1024 * 1024; // 4 GB
const restoreTmp = (id) => path.join(path.dirname(config.dbPath), `.restore-${id}.db`);
function inspectBackup(file) {
  const fd = fs.openSync(file, 'r');
  const head = Buffer.alloc(16);
  fs.readSync(fd, head, 0, 16, 0);
  fs.closeSync(fd);
  if (head.toString('latin1') !== 'SQLite format 3\0') throw new Error('Berkas ini bukan database backup NOC Monitoring');
  const Database = require('better-sqlite3');
  const b = new Database(file, { readonly: true, fileMustExist: true });
  try {
    const ok = b.pragma('quick_check', { simple: true });
    if (ok !== 'ok') throw new Error('Berkas backup rusak (' + ok + ')');
    const tables = new Set(b.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    if (!tables.has('routers') || !tables.has('settings')) throw new Error('Berkas ini bukan database backup NOC Monitoring');
    const n = (t) => (tables.has(t) ? b.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get().n : 0);
    const mx = (t) => (tables.has(t) ? b.prepare(`SELECT MAX(ts) AS m FROM ${t}`).get().m || 0 : 0);
    return {
      routers: n('routers'), olts: n('olts'),
      newest: Math.max(mx('traffic_samples'), mx('resource_samples'), mx('olt_samples'), mx('router_events')) || null,
      hasPassword: !!b.prepare("SELECT value FROM settings WHERE key = 'password_hash'").get(),
    };
  } finally {
    b.close();
    for (const ext of ['-wal', '-shm']) fs.rmSync(file + ext, { force: true });
  }
}
app.post('/api/restore/check', auth.requireAuth, (req, res) => {
  if (!/^application\/octet-stream/.test(req.headers['content-type'] || '')) return res.status(415).json({ error: 'Kirim berkas backup (.db)' });
  // bersihkan berkas sementara lama (> 1 jam)
  const dir = path.dirname(config.dbPath);
  for (const f of fs.readdirSync(dir)) if (/^\.restore-[a-f0-9]+\.db$/.test(f)) {
    try { if (Date.now() - fs.statSync(path.join(dir, f)).mtimeMs > 3600e3) fs.unlinkSync(path.join(dir, f)); } catch (_) {}
  }
  const id = require('crypto').randomBytes(8).toString('hex');
  const tmp = restoreTmp(id);
  const out = fs.createWriteStream(tmp, { mode: 0o600 });
  let size = 0, failed = false;
  const fail = (code, msg) => { if (failed) return; failed = true; out.destroy(); fs.unlink(tmp, () => {}); res.status(code).json({ error: msg }); };
  req.on('data', (c) => { size += c.length; if (size > RESTORE_MAX) { req.destroy(); fail(413, 'Berkas terlalu besar'); } });
  req.on('error', () => fail(400, 'Unggahan terputus'));
  req.pipe(out);
  out.on('error', (e) => fail(500, 'Gagal menyimpan berkas: ' + e.message));
  out.on('finish', () => {
    if (failed) return;
    try {
      const info = inspectBackup(tmp);
      res.json({ id, size, ...info });
    } catch (e) { fail(400, e.message); }
  });
});
app.post('/api/restore/apply', auth.requireAuth, (req, res) => {
  const id = String(req.body?.id || '');
  if (!/^[a-f0-9]{16}$/.test(id) || !fs.existsSync(restoreTmp(id))) return res.status(400).json({ error: 'Berkas backup tidak ditemukan, unggah ulang' });
  let info;
  try { info = inspectBackup(restoreTmp(id)); } catch (e) { return res.status(400).json({ error: e.message }); }
  res.json({ ok: true, ...info });
  console.log('Memulihkan database dari backup… aplikasi akan dijalankan ulang.');
  setTimeout(() => {
    try { poller.stop({ flush: false }); } catch (_) {}
    try { olts.stop({ flush: false }); } catch (_) {}
    try { starlinks.stop(); } catch (_) {}
    try { notify.stop(); } catch (_) {}
    try { io.disconnectSockets(true); io.close(); } catch (_) {}
    try { server.close(); server.closeAllConnections?.(); } catch (_) {}
    try { db.close(); } catch (_) {}
    const cur = config.dbPath;
    try {
      for (const ext of ['-wal', '-shm']) fs.rmSync(cur + ext, { force: true });
      if (fs.existsSync(cur)) fs.renameSync(cur, cur + '.sebelum-pulih');
      fs.renameSync(restoreTmp(id), cur);
      for (const ext of ['-wal', '-shm']) fs.rmSync(restoreTmp(id) + ext, { force: true });
    } catch (e) {
      console.error('Gagal memulihkan:', e.message);
      if (!fs.existsSync(cur) && fs.existsSync(cur + '.sebelum-pulih')) fs.renameSync(cur + '.sebelum-pulih', cur);
    }
    setTimeout(relaunch, 500);
  }, 400);
});

/** Mulai ulang aplikasi: systemd (Restart=always) atau PM2 menyalakannya lagi; selain itu (dijalankan manual dengan npm start) nyalakan sendiri. */
function relaunch() {
  if (process.env.INVOCATION_ID || process.env.pm_id !== undefined) process.exit(0);
  const child = require('child_process').spawn(process.execPath, [...process.execArgv, ...process.argv.slice(1)], { stdio: 'inherit' });
  child.on('error', (e) => { console.error('Gagal menjalankan ulang:', e.message); process.exit(1); });
  child.on('exit', (code) => process.exit(code ?? 1));
  // proses ini tinggal menunggu. Ctrl+C sampai juga ke proses baru (satu terminal), perintah berhenti diteruskan
  process.removeAllListeners('SIGINT').on('SIGINT', () => {});
  process.removeAllListeners('SIGTERM').on('SIGTERM', () => child.kill('SIGTERM'));
}

/* ---------------- Pengaturan ---------------- */
app.get('/api/settings', auth.requireAuth, (req, res) =>
  res.json({ values: settings.values(), fields: settings.FIELDS, defaults: settings.defaults, stats: settings.stats(), brand: settings.getBrand() })
);

app.put('/api/settings', auth.requireAuth, (req, res) => {
  const r = req.body?.reset ? settings.resetDefaults() : settings.update(req.body || {});
  if (r.error) return res.status(400).json({ error: r.error });
  poller.applySettings(r.changed);
  olts.applySettings(r.changed);
  res.json({ ok: true, changed: r.changed, values: settings.values() });
});

app.put('/api/settings/brand', auth.requireAuth, (req, res) => {
  const r = settings.setBrand(req.body || {});
  if (r.error) return res.status(400).json({ error: r.error });
  res.json({ ok: true, brand: r.brand });
});

app.post('/api/settings/password', auth.requireAuth, (req, res) => {
  const { current, next } = req.body || {};
  if (!settings.verifyPassword(current)) return res.status(400).json({ error: 'Password saat ini salah' });
  if (!next || String(next).length < 8) return res.status(400).json({ error: 'Password baru minimal 8 karakter' });
  settings.setPassword(String(next));
  auth.setSessionCookie(req, res); // sesi ini tetap login, sesi lain keluar
  res.json({ ok: true });
  setTimeout(dropInvalidSockets, 1500); // beri waktu browser ini menyimpan cookie barunya
});

/* ---------------- Router ---------------- */
const SECRET_FIELDS = ['community', 'v3_auth_key', 'v3_priv_key'];

function routerConfig(row) {
  return {
    id: row.id,
    name: row.auto_name ? '' : row.name,
    host: row.host,
    port: row.port,
    snmp_version: row.snmp_version,
    v3_user: row.v3_user,
    v3_level: row.v3_level,
    v3_auth_proto: row.v3_auth_proto,
    v3_priv_proto: row.v3_priv_proto,
    enabled: !!row.enabled,
    ping_mode: row.ping_mode || 'auto',
    ping_host: row.ping_host || '',
    has_community: !!row.community,
    has_auth_key: !!row.v3_auth_key,
    has_priv_key: !!row.v3_priv_key,
  };
}

/** IPv4, IPv6 atau nama domain yang sah */
const validHost = isValidHost;

function encryptSecrets(data) {
  const out = { ...data };
  for (const f of SECRET_FIELDS) if (out[f]) out[f] = secret.encrypt(out[f]);
  return out;
}

/** Validasi + normalisasi body. existing = baris lama (untuk edit, secret kosong = tidak diubah) */
function parseRouterBody(b, existing) {
  const s = (v) => (v === undefined || v === null ? '' : String(v).trim());
  const out = {
    name: s(b.name),
    host: s(b.host),
    port: parseInt(b.port, 10) || 161,
    snmp_version: s(b.snmp_version) === '3' ? '3' : '2c',
    community: s(b.community),
    v3_user: s(b.v3_user) || null,
    v3_level: ['noAuthNoPriv', 'authNoPriv', 'authPriv'].includes(b.v3_level) ? b.v3_level : 'authPriv',
    v3_auth_proto: b.v3_auth_proto === 'md5' ? 'md5' : 'sha',
    v3_auth_key: s(b.v3_auth_key),
    v3_priv_proto: b.v3_priv_proto === 'des' ? 'des' : 'aes',
    v3_priv_key: s(b.v3_priv_key),
    enabled: b.enabled === false || b.enabled === 0 || b.enabled === '0' ? 0 : 1,
    auto_name: 0,
    ping_mode: ['auto', 'icmp', 'snmp', 'off'].includes(b.ping_mode) ? b.ping_mode : 'auto',
    ping_host: s(b.ping_host) || null,
  };
  // Nama boleh kosong: diisi otomatis dari identity router (/system identity)
  if (!out.name) {
    out.name = out.host;
    out.auto_name = 1;
  }
  if (existing) for (const f of SECRET_FIELDS) if (!out[f]) out[f] = secret.decrypt(existing[f] || '') || '';
  // Community default RouterOS = "public" (read-only)
  if (out.snmp_version === '2c' && !out.community) out.community = 'public';
  if (!validHost(out.host)) return { error: `Alamat "${out.host}" tidak valid. Contoh: 10.10.100.10 atau vpn.domain.com` };
  if (out.port < 1 || out.port > 65535) return { error: 'Port tidak valid' };
  if (out.ping_host && !validHost(out.ping_host)) return { error: `Alamat ping "${out.ping_host}" tidak valid` };
  if (out.snmp_version === '3') {
    if (!out.v3_user) return { error: 'Username SNMPv3 wajib diisi' };
    if (out.v3_level !== 'noAuthNoPriv' && out.v3_auth_key.length < 8) return { error: 'Auth password minimal 8 karakter' };
    if (out.v3_level === 'authPriv' && out.v3_priv_key.length < 8) return { error: 'Privacy password minimal 8 karakter' };
  }
  return { data: out };
}

const getRouterRow = (id) => db.prepare('SELECT * FROM routers WHERE id = ?').get(id);

app.get('/api/routers', auth.requireAuth, (req, res) => res.json(poller.list()));

app.get('/api/routers/:id', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = getRouterRow(id);
  if (!row) return res.status(404).json({ error: 'Router tidak ditemukan' });
  res.json({ state: poller.publicState(id), config: routerConfig(row) });
});

app.post('/api/routers', auth.requireAuth, (req, res) => {
  const p = parseRouterBody(req.body || {});
  if (p.error) return res.status(400).json({ error: p.error });
  const info = db
    .prepare(
      `INSERT INTO routers (name, host, port, snmp_version, community, v3_user, v3_level, v3_auth_proto, v3_auth_key,
       v3_priv_proto, v3_priv_key, enabled, auto_name, ping_mode, ping_host) VALUES (@name, @host, @port, @snmp_version, @community, @v3_user, @v3_level,
       @v3_auth_proto, @v3_auth_key, @v3_priv_proto, @v3_priv_key, @enabled, @auto_name, @ping_mode, @ping_host)`
    )
    .run(encryptSecrets(p.data));
  const id = Number(info.lastInsertRowid);
  poller.add(id);
  res.json({ ok: true, id });
});

app.put('/api/routers/:id', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = getRouterRow(id);
  if (!row) return res.status(404).json({ error: 'Router tidak ditemukan' });
  const p = parseRouterBody(req.body || {}, row);
  if (p.error) return res.status(400).json({ error: p.error });
  db.prepare(
    `UPDATE routers SET name=@name, host=@host, port=@port, snmp_version=@snmp_version, community=@community,
     v3_user=@v3_user, v3_level=@v3_level, v3_auth_proto=@v3_auth_proto, v3_auth_key=@v3_auth_key,
     v3_priv_proto=@v3_priv_proto, v3_priv_key=@v3_priv_key, enabled=@enabled, auto_name=@auto_name,
     ping_mode=@ping_mode, ping_host=@ping_host,
     status = CASE WHEN @enabled = 1 THEN 'unknown' ELSE 'disabled' END WHERE id=@id`
  ).run({ ...encryptSecrets(p.data), id });
  poller.reload(id);
  res.json({ ok: true });
});

app.delete('/api/routers/:id', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  poller.remove(id);
  // ON DELETE CASCADE: interface, sampel trafik & resource ikut terhapus
  const r = db.prepare('DELETE FROM routers WHERE id = ?').run(id);
  if (!r.changes) return res.status(404).json({ error: 'Router tidak ditemukan' });
  res.json({ ok: true });
});

app.post(
  '/api/routers/test',
  auth.requireAuth,
  wrap(async (req, res) => {
    const body = req.body || {};
    const existing = body.id ? getRouterRow(Number(body.id)) : null;
    const p = parseRouterBody(body, existing);
    if (p.error) return res.status(400).json({ error: p.error });
    const c = new SnmpClient(p.data);
    try {
      const info = await C.collectInfo(c);
      if (!info.sys_name && !info.model) throw new Error('Router merespon, tetapi data sistem kosong');
      const resource = await C.collectResource(c);
      const health = await C.collectHealth(c);
      const d = await C.discoverInterfaces(c);
      const counts = await C.collectCounts(c, d.pppoeFromInterfaces);
      res.json({ ok: true, info, resource, health, interfaces: d.interfaces.length, counts });
    } catch (e) {
      res.status(400).json({ error: /time/i.test(e.message) ? 'Timeout: cek IP, port, community/kredensial & firewall' : e.message });
    } finally {
      c.close();
    }
  })
);

/* ---------------- Interface ---------------- */
app.put('/api/interfaces/:id', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const f = db.prepare('SELECT * FROM interfaces WHERE id = ?').get(id);
  if (!f) return res.status(404).json({ error: 'Interface tidak ditemukan' });
  const b = req.body || {};
  const monitored = b.monitored === undefined ? f.monitored : b.monitored ? 1 : 0;
  let isUplink = b.is_uplink === undefined ? f.is_uplink : b.is_uplink ? 1 : 0;
  if (isUplink && !monitored) isUplink = 0;
  // Mengubah WAN secara manual -> mode WAN router jadi manual
  let switchedManual = false;
  if (b.is_uplink !== undefined) {
    const r = db.prepare('SELECT wan_mode FROM routers WHERE id = ?').get(f.router_id);
    if (r && r.wan_mode !== 'manual') {
      poller.setWanMode(f.router_id, 'manual');
      switchedManual = true;
    }
  }
  db.prepare('UPDATE interfaces SET monitored = ?, is_uplink = ?, auto_mon = 0 WHERE id = ?').run(monitored, isUplink, id);
  poller.refreshInterfaces(f.router_id);
  res.json({ ok: true, switchedManual });
});

app.put('/api/routers/:id/interfaces', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!getRouterRow(id)) return res.status(404).json({ error: 'Router tidak ditemukan' });
  const b = req.body || {};
  const monitored = Array.isArray(b.monitored) ? b.monitored.map(Number).filter(Number.isFinite) : [];
  const wan = b.wan === 'auto' || b.wan === undefined ? 'auto' : Number(b.wan);
  if (wan !== 'auto') {
    const f = db.prepare('SELECT id FROM interfaces WHERE id = ? AND router_id = ?').get(wan, id);
    if (!f) return res.status(400).json({ error: 'Interface WAN tidak valid' });
  }
  poller.setInterfaces(id, monitored, wan);
  res.json({ ok: true });
});

app.put('/api/routers/:id/wan-mode', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!getRouterRow(id)) return res.status(404).json({ error: 'Router tidak ditemukan' });
  const mode = req.body?.mode === 'manual' ? 'manual' : 'auto';
  poller.setWanMode(id, mode);
  res.json({ ok: true, mode });
});

/* ---------------- Riwayat ---------------- */
// Rentang grafik -> interval titik (detik), mengikuti standar MRTG/LibreNMS
const RANGES = {
  '1h': [3600, 60],
  '6h': [21600, 120],
  '12h': [43200, 300],
  '24h': [86400, 300],
  '7d': [604800, 1800],
  '30d': [2592000, 7200],
  '1y': [31536000, 86400],
};
const { tzOff } = summary;
function rangeParams(r) {
  const [span, step] = RANGES[r] || RANGES['24h'];
  const bucket = Math.max(config.storeInterval, step);
  return { since: Math.floor(Date.now() / 1000) - span, bucket };
}

app.get('/api/routers/:id/realtime', auth.requireAuth, (req, res) => res.json(poller.realtime(Number(req.params.id))));
app.get('/api/fleet/realtime', auth.requireAuth, (req, res) => res.json(poller.fleetRealtime(Number(req.query.since) || 0)));

app.get('/api/routers/:id/history', auth.requireAuth, (req, res) => {
  const { since, bucket } = rangeParams(req.query.range);
  if (req.query.range === '1y') {
    const rows = db
      .prepare(
        `SELECT day AS t, cpu, mem_used, mem_total, disk_used, disk_total, temperature, cpu_temperature, voltage,
          pppoe, hotspot, ping_ms, ping_loss FROM daily_resource WHERE router_id = ? AND day >= ? ORDER BY day`
      )
      .all(Number(req.params.id), since);
    return res.json({ bucket, since, offset: tzOff(), rows });
  }
  const rows = db
    .prepare(
      `SELECT CAST(ts / @b AS INTEGER) * @b AS t, AVG(cpu) cpu, AVG(mem_used) mem_used, MAX(mem_total) mem_total,
        AVG(disk_used) disk_used, MAX(disk_total) disk_total, AVG(temperature) temperature,
        AVG(cpu_temperature) cpu_temperature, AVG(voltage) voltage, MAX(pppoe) pppoe, MAX(hotspot) hotspot,
        AVG(ping_ms) ping_ms, AVG(ping_loss) ping_loss
       FROM resource_samples WHERE router_id = @id AND ts >= @since GROUP BY t ORDER BY t`
    )
    .all({ id: Number(req.params.id), since, b: bucket });
  res.json({ bucket, since, rows });
});

app.get('/api/fleet/history', auth.requireAuth, wrap(async (req, res) => {
  const { since, bucket } = rangeParams(req.query.range);
  if (req.query.range === '1y') {
    const resource = db
      .prepare(
        `SELECT day AS t, COUNT(*) routers, AVG(cpu) cpu,
          AVG(CASE WHEN mem_total > 0 THEN mem_used * 100.0 / mem_total END) mem,
          AVG(COALESCE(temperature, cpu_temperature)) temp, SUM(pppoe) pppoe, SUM(hotspot) hotspot,
          AVG(ping_ms) ping_ms, AVG(ping_loss) ping_loss
         FROM daily_resource WHERE day >= ? GROUP BY day ORDER BY day`
      )
      .all(since);
    const wan = db
      .prepare('SELECT day AS t, SUM(rx_bps) rx, SUM(tx_bps) tx FROM daily_wan WHERE day >= ? GROUP BY day ORDER BY day')
      .all(since);
    return res.json({ bucket, since, offset: tzOff(), resource, wan });
  }
  const span = (RANGES[req.query.range] || RANGES['24h'])[0];
  res.json(await summary.fleetHistory(span, bucket));
}));

app.get(
  '/api/routers/:id/debug-wan',
  auth.requireAuth,
  wrap(async (req, res) => {
    const row = getRouterRow(Number(req.params.id));
    if (!row) return res.status(404).json({ error: 'Router tidak ditemukan' });
    const c = new SnmpClient(row);
    try {
      res.json({ detect: await C.detectWan(c), raw: await C.debugWan(c) });
    } finally {
      c.close();
    }
  })
);

// pemakaian WAN per hari (byte), dihitung dari sampel WAN yang tersimpan
app.get('/api/routers/:id/daily', auth.requireAuth, (req, res) => {
  const days = Math.min(60, Math.max(1, Number(req.query.days) || 7));
  const off = tzOff();
  const nowS = Math.floor(Date.now() / 1000);
  const since = Math.floor((nowS + off) / 86400) * 86400 - off - (days - 1) * 86400;
  const step = config.storeInterval;
  const rows = db
    .prepare(
      `SELECT CAST((ts + @off) / 86400 AS INTEGER) * 86400 - @off AS t,
        SUM(rx_bps * COALESCE(step, @step)) / 8 rx, SUM(tx_bps * COALESCE(step, @step)) / 8 tx
       FROM wan_samples WHERE router_id = @id AND ts >= @since GROUP BY t ORDER BY t`
    )
    .all({ id: Number(req.params.id), off, since, step });
  res.json({ days, since, rows });
});

app.get('/api/interfaces/:id/history', auth.requireAuth, (req, res) => {
  const { since, bucket } = rangeParams(req.query.range);
  if (req.query.range === '1y') {
    const rows = db
      .prepare('SELECT day AS t, rx_bps rx, tx_bps tx, rx_max, tx_max FROM daily_traffic WHERE interface_id = ? AND day >= ? ORDER BY day')
      .all(Number(req.params.id), since);
    return res.json({ bucket, since, offset: tzOff(), rows });
  }
  const rows = db
    .prepare(
      `SELECT CAST(ts / @b AS INTEGER) * @b AS t, AVG(rx_bps) rx, AVG(tx_bps) tx, MAX(rx_max) rx_max, MAX(tx_max) tx_max
       FROM traffic_samples WHERE interface_id = @id AND ts >= @since GROUP BY t ORDER BY t`
    )
    .all({ id: Number(req.params.id), since, b: bucket });
  res.json({ bucket, since, rows });
});

// ?paged=1 -> { rows, total } untuk tampilan berhalaman; tanpa itu tetap array (kompatibel)
const pageArgs = (q, max) => ({ limit: Math.min(max, Math.max(1, Number(q.limit) || 30)), offset: Math.max(0, Math.floor(Number(q.offset) || 0)) });
app.get('/api/routers/:id/events', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { limit, offset } = pageArgs(req.query, 200);
  const rows = db.prepare('SELECT ts, type, detail FROM router_events WHERE router_id = ? ORDER BY ts DESC LIMIT ? OFFSET ?').all(id, limit, offset);
  if (!req.query.paged) return res.json(rows);
  res.json({ rows, total: db.prepare('SELECT COUNT(*) AS n FROM router_events WHERE router_id = ?').get(id).n });
});

// Kejadian terbaru dari semua router & OLT (Dashboard). ONU yang putus/tersambung dalam satu pembacaan
// digabung menjadi satu baris. Dibatasi ke kejadian terakhir agar tetap ringan di database besar.
app.get('/api/events', auth.requireAuth, (req, res) => {
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 8));
  const routers = db.prepare(`SELECT e.ts, e.type, e.detail, r.id, r.name FROM router_events e
    JOIN routers r ON r.id = e.router_id ORDER BY e.id DESC LIMIT ?`).all(limit);
  const olt = db.prepare(`SELECT e.ts, e.type, MIN(e.cause) AS detail, COUNT(*) AS n, MIN(e.idx) AS idx, MIN(e.name) AS onu, o.id, o.name
    FROM (SELECT * FROM olt_events ORDER BY id DESC LIMIT 2000) e JOIN olts o ON o.id = e.olt_id
    GROUP BY e.olt_id, e.ts, e.type ORDER BY e.ts DESC LIMIT ?`).all(limit);
  // putus sekejap (di bawah 10 detik) hanya tampil di halaman Starlink
  const star = db.prepare(`SELECT e.ts, e.type, e.detail, e.duration, s.id, s.name FROM starlink_events e JOIN starlinks s ON s.id = e.starlink_id
    WHERE e.type != 'outage' OR e.duration >= 10 ORDER BY e.ts DESC LIMIT ?`).all(limit);
  const rows = [
    ...star.map((e) => ({ kind: 'starlink', ...e })),
    ...routers.map((e) => ({ kind: 'router', ...e })),
    ...olt.map((e) => (e.idx === null ? { kind: 'olt', ts: e.ts, type: e.type === 'olt_up' ? 'up' : 'down', detail: e.detail, id: e.id, name: e.name } : { kind: 'onu', ...e })),
  ];
  rows.sort((a, b) => b.ts - a.ts);
  res.json(rows.slice(0, limit));
});

/* ---------------- OLT ---------------- */
const getOltRow = (id) => db.prepare('SELECT * FROM olts WHERE id = ?').get(id);

app.get('/api/olts', auth.requireAuth, (req, res) => res.json(olts.list()));

app.get('/api/olts/:id', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = getOltRow(id);
  if (!row) return res.status(404).json({ error: 'OLT tidak ditemukan' });
  res.json({ state: olts.publicState(id), config: routerConfig(row) });
});

app.post('/api/olts', auth.requireAuth, (req, res) => {
  const p = parseRouterBody(req.body || {});
  if (p.error) return res.status(400).json({ error: p.error });
  const info = db
    .prepare(
      `INSERT INTO olts (name, host, port, snmp_version, community, v3_user, v3_level, v3_auth_proto, v3_auth_key,
       v3_priv_proto, v3_priv_key, enabled, auto_name) VALUES (@name, @host, @port, @snmp_version, @community, @v3_user, @v3_level,
       @v3_auth_proto, @v3_auth_key, @v3_priv_proto, @v3_priv_key, @enabled, @auto_name)`
    )
    .run(encryptSecrets(p.data));
  const id = Number(info.lastInsertRowid);
  olts.add(id);
  res.json({ ok: true, id });
});

app.put('/api/olts/:id', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const row = getOltRow(id);
  if (!row) return res.status(404).json({ error: 'OLT tidak ditemukan' });
  const p = parseRouterBody(req.body || {}, row);
  if (p.error) return res.status(400).json({ error: p.error });
  db.prepare(
    `UPDATE olts SET name=@name, host=@host, port=@port, snmp_version=@snmp_version, community=@community,
     v3_user=@v3_user, v3_level=@v3_level, v3_auth_proto=@v3_auth_proto, v3_auth_key=@v3_auth_key,
     v3_priv_proto=@v3_priv_proto, v3_priv_key=@v3_priv_key, enabled=@enabled, auto_name=@auto_name,
     status = CASE WHEN @enabled = 1 THEN 'unknown' ELSE 'disabled' END WHERE id=@id`
  ).run({ ...encryptSecrets(p.data), id });
  olts.reload(id);
  res.json({ ok: true });
});

app.delete('/api/olts/:id', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  olts.remove(id);
  const r = db.prepare('DELETE FROM olts WHERE id = ?').run(id);
  if (!r.changes) return res.status(404).json({ error: 'OLT tidak ditemukan' });
  res.json({ ok: true });
});

app.post(
  '/api/olts/test',
  auth.requireAuth,
  wrap(async (req, res) => {
    const body = req.body || {};
    const existing = body.id ? getOltRow(Number(body.id)) : null;
    const p = parseRouterBody(body, existing);
    if (p.error) return res.status(400).json({ error: p.error });
    try {
      res.json({ ok: true, ...(await olts.testOlt(p.data)) });
    } catch (e) {
      res.status(400).json({ error: /time/i.test(e.message) ? 'Timeout: cek IP, port, community & firewall' : e.message });
    }
  })
);

app.get('/api/olts/:id/realtime', auth.requireAuth, (req, res) => res.json(olts.realtime(Number(req.params.id))));

app.get('/api/olts/:id/history', auth.requireAuth, (req, res) => {
  const { since, bucket } = rangeParams(req.query.range);
  const rows = db
    .prepare(
      `SELECT CAST(ts / @b AS INTEGER) * @b AS t, AVG(rx_bps) rx, AVG(tx_bps) tx, MAX(rx_bps) rx_max, MAX(tx_bps) tx_max,
        MIN(online) online, MAX(total) total, AVG(cpu) cpu, MAX(cpu) cpu_max, AVG(mem) mem, AVG(temp) temp
       FROM olt_samples WHERE olt_id = @id AND ts >= @since GROUP BY t ORDER BY t`
    )
    .all({ id: Number(req.params.id), since, b: bucket });
  res.json({ bucket, since, rows });
});

app.get('/api/olts/:id/onus/:idx/history', auth.requireAuth, (req, res) => {
  const { since, bucket } = rangeParams(req.query.range);
  const p = { id: Number(req.params.id), idx: Number(req.params.idx), since, b: Math.max(bucket, 300) };
  const optics = db
    .prepare(
      `SELECT CAST(ts / @b AS INTEGER) * @b AS t, AVG(rx) rx, AVG(olt_rx) olt_rx, AVG(temp) temp
       FROM olt_onu_samples WHERE olt_id = @id AND idx = @idx AND ts >= @since GROUP BY t ORDER BY t`
    )
    .all(p);
  const traffic = db
    .prepare(
      `SELECT CAST(ts / @b AS INTEGER) * @b AS t, AVG(rx_bps) rx, AVG(tx_bps) tx, MAX(rx_bps) rx_max, MAX(tx_bps) tx_max
       FROM olt_onu_traffic WHERE olt_id = @id AND idx = @idx AND ts >= @since GROUP BY t ORDER BY t`
    )
    .all({ ...p, b: bucket });
  res.json({ bucket, opticBucket: p.b, since, optics, traffic });
});

// gabungan semua OLT untuk Dashboard: jumlah ONU online & trafik uplink per waktu
app.get('/api/olt-fleet/history', auth.requireAuth, (req, res) => {
  const { since, bucket } = rangeParams(req.query.range);
  const rows = db
    .prepare(
      `SELECT t, SUM(onl) online, SUM(tot) total, SUM(rx) rx, SUM(tx) tx FROM (
         SELECT olt_id, CAST(ts / @b AS INTEGER) * @b AS t, MIN(online) onl, MAX(total) tot, AVG(rx_bps) rx, AVG(tx_bps) tx
         FROM olt_samples WHERE ts >= @since GROUP BY olt_id, t)
       GROUP BY t ORDER BY t`
    )
    .all({ since, b: bucket });
  res.json({ bucket, since, rows });
});

app.get('/api/olts/:id/events', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { limit, offset } = pageArgs({ limit: req.query.limit || 100, offset: req.query.offset }, 500);
  const byIdx = req.query.idx !== undefined;
  const where = byIdx ? 'olt_id = ? AND idx = ?' : 'olt_id = ?';
  const args = byIdx ? [id, Number(req.query.idx)] : [id];
  const rows = db.prepare(`SELECT * FROM olt_events WHERE ${where} ORDER BY ts DESC LIMIT ? OFFSET ?`).all(...args, limit, offset);
  if (!req.query.paged) return res.json(rows);
  res.json({ rows, total: db.prepare(`SELECT COUNT(*) AS n FROM olt_events WHERE ${where}`).get(...args).n });
});

/* ---------------- Starlink ---------------- */
const getStarRow = (id) => db.prepare('SELECT * FROM starlinks WHERE id = ?').get(id);
function parseStarBody(b) {
  const host = String(b?.host ?? '').trim();
  const port = b?.port === undefined || b.port === '' ? 9200 : Number(b.port);
  if (!validHost(host)) return { error: `Alamat "${host}" tidak valid. Contoh: 192.168.100.1` };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { error: 'Port tidak valid' };
  const day = b?.cycle_day === undefined || b.cycle_day === '' ? 1 : Number(b.cycle_day);
  if (!Number.isInteger(day) || day < 1 || day > 31) return { error: 'Tanggal mulai siklus harus 1–31' };
  // angka awal dari aplikasi Starlink (GB = 10^9 byte); kosong = tidak diubah
  const raw = String(b?.used_gb ?? '').trim();
  const gb = raw === '' ? null : Number(raw);
  if (gb !== null && !(gb >= 0 && gb <= 1e6)) return { error: 'Pemakaian harus angka dalam GB' };
  return { data: { name: String(b?.name ?? '').trim().slice(0, 80) || 'Starlink', host, port, enabled: b?.enabled === false ? 0 : 1 }, day, base: gb === null ? null : gb * 1e9 };
}

app.get('/api/starlinks', auth.requireAuth, (req, res) => res.json(starlinks.list()));
app.get('/api/starlinks/:id', auth.requireAuth, (req, res) => {
  const row = getStarRow(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Starlink tidak ditemukan' });
  res.json({ state: starlinks.publicState(row.id), config: { id: row.id, name: row.name, host: row.host, port: row.port, enabled: !!row.enabled, cycle_day: row.cycle_day } });
});
app.post('/api/starlinks', auth.requireAuth, (req, res) => {
  const p = parseStarBody(req.body);
  if (p.error) return res.status(400).json({ error: p.error });
  const id = Number(db.prepare('INSERT INTO starlinks (name, host, port, enabled) VALUES (@name, @host, @port, @enabled)').run(p.data).lastInsertRowid);
  starlinks.setCycle(id, p.day, p.base);
  starlinks.add(id);
  res.json({ ok: true, id });
});
app.put('/api/starlinks/:id', auth.requireAuth, (req, res) => {
  const row = getStarRow(Number(req.params.id));
  if (!row) return res.status(404).json({ error: 'Starlink tidak ditemukan' });
  const p = parseStarBody(req.body);
  if (p.error) return res.status(400).json({ error: p.error });
  db.prepare(`UPDATE starlinks SET name = @name, host = @host, port = @port, enabled = @enabled,
    status = CASE WHEN @enabled = 1 THEN 'unknown' ELSE 'disabled' END WHERE id = @id`).run({ ...p.data, id: row.id });
  if (p.base !== null || p.day !== row.cycle_day) starlinks.setCycle(row.id, p.day, p.base);
  starlinks.reload(row.id);
  res.json({ ok: true });
});
app.delete('/api/starlinks/:id', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!getStarRow(id)) return res.status(404).json({ error: 'Starlink tidak ditemukan' });
  starlinks.remove(id);
  db.prepare('DELETE FROM starlinks WHERE id = ?').run(id);
  res.json({ ok: true });
});
app.post('/api/starlinks/test', auth.requireAuth, wrap(async (req, res) => {
  const p = parseStarBody(req.body);
  if (p.error) return res.status(400).json({ error: p.error });
  try { res.json({ ok: true, live: await starlinks.test(p.data.host, p.data.port) }); } catch (e) { res.status(400).json({ error: e.message }); }
}));
app.post('/api/starlinks/:id/reboot', auth.requireAuth, wrap(async (req, res) => {
  try { res.json({ ok: true, ...(await starlinks.reboot(Number(req.params.id))) }); } catch (e) {
    if (!e.code || typeof e.code !== 'number') throw e;
    res.status(e.code).json({ error: e.message });
  }
}));
app.get('/api/starlinks/:id/realtime', auth.requireAuth, (req, res) => res.json(starlinks.realtime(Number(req.params.id))));
app.get('/api/starlinks/:id/map', auth.requireAuth, (req, res) => {
  const it = starlinks.items.get(Number(req.params.id));
  res.json({ map: it?.map || null, error: it?.mapError || null });
});
app.get('/api/starlinks/:id/history', auth.requireAuth, (req, res) => {
  const { since, bucket } = rangeParams(req.query.range);
  const rows = db.prepare(`SELECT CAST(ts / @b AS INTEGER) * @b AS t, AVG(rx_bps) rx, AVG(tx_bps) tx, MAX(rx_max) rx_max, MAX(tx_max) tx_max,
      AVG(ping_ms) ping_ms, AVG(ping_loss) ping_loss, AVG(power) power
     FROM starlink_samples WHERE starlink_id = @id AND ts >= @since GROUP BY t ORDER BY t`).all({ id: Number(req.params.id), since, b: bucket });
  res.json({ bucket, since, rows });
});
app.get('/api/starlinks/:id/daily', auth.requireAuth, (req, res) => {
  const days = Math.min(60, Math.max(1, Number(req.query.days) || 7));
  const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - (days - 1));
  const since = d.getTime() / 1000;
  res.json({ days, since, rows: db.prepare('SELECT day AS t, rx, tx FROM starlink_daily WHERE starlink_id = ? AND day >= ? ORDER BY day').all(Number(req.params.id), since) });
});
app.get('/api/starlinks/:id/events', auth.requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const { limit, offset } = pageArgs(req.query, 200);
  res.json({
    rows: db.prepare('SELECT ts, type, detail, duration FROM starlink_events WHERE starlink_id = ? ORDER BY ts DESC, id DESC LIMIT ? OFFSET ?').all(id, limit, offset),
    total: db.prepare('SELECT COUNT(*) AS n FROM starlink_events WHERE starlink_id = ?').get(id).n,
  });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint tidak ada' }));

/* ---------------- Socket.IO realtime ---------------- */
const server = http.createServer(app);
// data realtime berupa JSON yang berulang: dikompres menjadi sekitar seperdelapannya
const io = new Server(server, { serveClient: true, perMessageDeflate: { threshold: 1024 } });
io.use((socket, next) => {
  const token = auth.parseCookies(socket.handshake.headers.cookie)[auth.COOKIE];
  if (auth.verifyToken(token)) return next();
  next(new Error('unauthorized'));
});
io.on('connection', (socket) => {
  socket.join('auth');
  // halaman versi lama yang belum dimuat ulang tidak mengenal routers:changed
  if (!socket.handshake.auth?.changed) socket.join('utuh');
});
/** Putuskan halaman yang sesinya tidak berlaku lagi (password diganti di perangkat lain, atau masa login habis). */
function dropInvalidSockets() {
  for (const socket of io.sockets.sockets.values()) {
    const token = auth.parseCookies(socket.handshake.headers.cookie)[auth.COOKIE];
    if (!auth.verifyToken(token)) socket.disconnect(true);
  }
}
setInterval(dropInvalidSockets, 60 * 1000).unref();
// Hasil polling: hanya router yang baru selesai dibaca (routers:changed), dikumpulkan lewat jendela kumpul.
// Router ditambah, diubah, atau diatur ulang: daftar utuh (routers:batch).
poller.on('changed', (states) => {
  if (!states.length) return;
  io.to('auth').except('utuh').emit('routers:changed', states);
  if (io.sockets.adapter.rooms.get('utuh')?.size) io.to('utuh').emit('routers:batch', poller.list());
});
poller.on('batch', (states) => {
  if (Array.isArray(states) && states.length) io.to('auth').emit('routers:batch', states);
});
poller.on('removed', (id) => io.to('auth').emit('router:removed', id));
olts.on('update', (state) => {
  if (state) io.to('auth').emit('olt:update', state);
});
olts.on('batch', (states) => {
  if (states?.length) io.to('auth').emit('olts:batch', states);
});
olts.on('removed', (id) => io.to('auth').emit('olt:removed', id));
starlinks.on('update', (state) => io.to('auth').emit('starlink:update', state));
starlinks.on('removed', (id) => io.to('auth').emit('starlink:removed', id));

server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') {
    console.error(`GAGAL: port ${config.port} sudah dipakai program lain.`);
    console.error(`Ganti PORT di file .env (mis. PORT=${config.port + 1}) lalu restart, atau jalankan ulang: sudo bash install.sh (memilih port kosong otomatis).`);
  } else if (e.code === 'EACCES') {
    console.error(`GAGAL: tidak punya izin memakai port ${config.port}. Pakai port di atas 1024.`);
  } else console.error('GAGAL menjalankan server:', e.message);
  process.exit(1);
});

server.listen(config.port, config.host, () => {
  console.log(`NOC Monitoring berjalan di http://${config.host}:${config.port}`);
  notify.attach(poller, olts, starlinks);
  poller.start();
  olts.start();
  starlinks.start();
});

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log('Menyimpan data & berhenti...');
  try { poller.stop(); } catch (_) {}
  try { olts.stop(); } catch (_) {}
  try { starlinks.stop(); } catch (_) {}
  const finish = () => {
    try { db.close(); } catch (_) {}
    process.exit(0);
  };
  const force = setTimeout(finish, 3000);
  force.unref();
  try { io.close(); } catch (_) {}
  server.close(finish);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
