'use strict';
/* Uji keandalan: perapian database, hapus riwayat bertahap, kunci sesi, antrean Telegram,
   sampel saat perangkat mati, dan kejadian offline/online yang tidak dobel (memakai agen SNMP tiruan). */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noc-mon-uji-'));
process.env.DB_PATH = path.join(dir, 'uji.db');
process.env.SNMP_TIMEOUT = '500';
process.env.SNMP_RETRIES = '0';
delete process.env.SESSION_SECRET;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms, what) => {
  for (const t = Date.now(); Date.now() - t < ms; await wait(50)) if (await fn()) return;
  throw new Error(`Tidak tercapai dalam ${ms} ms: ${what}`);
};
const kids = [];
async function agent(...args) {
  const p = spawn(process.execPath, args, { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'inherit'] });
  kids.push(p);
  await new Promise((r) => p.stdout.once('data', r));
  await wait(400); // tulisan pertama keluar sebelum port UDP-nya dibuka
  return p;
}

(async () => {
  const Database = require('better-sqlite3');
  const nowS = Math.floor(Date.now() / 1000);

  /* ---- 1. database lama (tanpa auto_vacuum) dirapikan saat start ---- */
  {
    const old = new Database(process.env.DB_PATH);
    old.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL); INSERT INTO settings VALUES ('session_secret', 'rahasia-lama')");
    assert.strictEqual(old.pragma('auto_vacuum', { simple: true }), 0);
    old.close();
  }
  const db = require('../src/db');
  const config = require('../src/config');
  const settings = require('../src/settings');
  assert.strictEqual(db.pragma('auto_vacuum', { simple: true }), 2, 'auto_vacuum harus aktif setelah start');

  /* ---- 2. kunci sesi di berkas terpisah, tidak ikut backup ---- */
  assert.strictEqual(settings.getJson('session_secret', null), null, 'rahasia lama harus terhapus dari database');
  const key = settings.sessionSecret();
  assert.ok(key.length >= 32);
  assert.strictEqual(settings.sessionSecret(), key, 'kunci harus tetap sama setelah dibaca ulang');
  assert.strictEqual(fs.readFileSync(path.join(dir, 'session.key'), 'utf8'), key);
  await db.backup(path.join(dir, 'backup.db'));
  assert.ok(!fs.readFileSync(path.join(dir, 'backup.db')).includes(key), 'kunci sesi tidak boleh ada di backup');

  /* ---- 3. lama simpan: minimal 7 hari, nilai lama yang tidak diubah tetap boleh ---- */
  assert.ok(settings.update({ retentionDays: 1 }).error);
  config.retentionDays = 3;
  assert.deepStrictEqual(settings.update({ retentionDays: 3, pingWarn: 61 }).changed, ['pingWarn']);
  config.retentionDays = 30;

  /* ---- 4. riwayat lama dihapus bertahap dan berkas mengecil ---- */
  const poller = require('../src/poller');
  const olts = require('../src/olt');
  const addRouter = db.prepare("INSERT INTO routers (name, host, port, community, ping_mode) VALUES (?, '127.0.0.1', ?, 'public', 'off')");
  const rid = Number(addRouter.run('Uji', 16961).lastInsertRowid);
  const ins = db.prepare('INSERT INTO resource_samples (router_id, ts, cpu) VALUES (?, ?, 1)');
  db.transaction(() => { for (let i = 0; i < 60000; i++) ins.run(rid, nowS - 40 * 86400 + i); })();
  const pages = db.pragma('page_count', { simple: true });
  let blocked = 0, last = Date.now();
  const beat = setInterval(() => { blocked = Math.max(blocked, Date.now() - last); last = Date.now(); }, 5);
  await poller.cleanup();
  await db.reclaimSpace();
  clearInterval(beat);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM resource_samples').get().c, 0);
  assert.ok(db.pragma('page_count', { simple: true }) < pages / 2, 'berkas database harus mengecil');
  assert.ok(blocked < 1000, `server tertahan ${blocked} ms saat menghapus riwayat`);

  /* ---- 5. router mati: sampel tetap dicatat, kejadian tidak dobel, durasi benar ---- */
  const events = [];
  poller.on('event', (e) => events.push(e.kind));
  olts.on('event', (e) => events.push(e.kind));
  const types = () => db.prepare("SELECT type FROM router_events WHERE router_id = ? AND type != 'wan' ORDER BY id").all(rid).map((r) => r.type);
  poller.add(rid);
  const poll = async (id) => { const st = poller.states.get(id); await until(() => !st.busy, 9000, 'polling selesai'); await poller.pollRouter(st); };
  await poll(rid); await poll(rid);
  assert.strictEqual(poller.states.get(rid).router.status, 'down');
  poller.flush();
  assert.deepStrictEqual(db.prepare('SELECT cpu, uptime, pppoe FROM resource_samples WHERE router_id = ?').get(rid), { cpu: null, uptime: null, pppoe: null });
  assert.strictEqual(poller.states.get(rid).latest.sla.d30, 0, 'waktu mati harus masuk hitungan SLA walau ping dimatikan');
  assert.strictEqual(poller.states.get(rid).latest.sla.cover, config.storeInterval);
  db.prepare("UPDATE routers SET status = 'unknown' WHERE id = ?").run(rid); // seperti saat diedit
  poller.reload(rid);
  await poll(rid); await poll(rid);
  assert.deepStrictEqual(types(), ['down'], 'mengedit router yang mati tidak boleh membuat kejadian kedua');
  await agent('test/fake-agent.js', '16961', 'public');
  await poll(rid);
  assert.deepStrictEqual(types(), ['down', 'up']);
  assert.deepStrictEqual(events, ['router_down', 'router_up']);

  /* ---- 6. OLT: waktu terakhir terlihat selalu baru, mati & hidup tercatat ---- */
  config.snmpTimeout = 2500; // OLT tiruan bisa lambat menjawab bila komputer sedang sibuk
  const oltProc = await agent('test/fake-olt.js', 'test/sample-olt-walk.txt', '16962', 'public');
  const oid = Number(db.prepare("INSERT INTO olts (name, host, port, community) VALUES ('OLT Uji', '127.0.0.1', 16962, 'public')").run().lastInsertRowid);
  olts.add(oid);
  const st = olts.states.get(oid);
  await until(async () => { if (!st.busy && st.olt.status !== 'up') await olts._pollOne(st); return st.olt.status === 'up' && !st.busy; }, 20000, 'OLT online');
  assert.ok(nowS - olts.publicState(oid).last_seen < 30, 'last_seen OLT harus ikut diperbarui di memori');
  assert.ok(Array.isArray(olts.publicState(oid).summary.offNames));
  oltProc.kill();
  await olts._pollOne(st); await olts._pollOne(st);
  assert.strictEqual(st.olt.status, 'down');
  assert.deepStrictEqual(db.prepare('SELECT idx, type, name FROM olt_events WHERE olt_id = ?').all(oid), [{ idx: null, type: 'olt_down', name: 'OLT Uji' }]);
  assert.strictEqual(events.at(-1), 'olt_down');

  /* ---- 7. Telegram: internet putus -> pesan disimpan lalu terkirim berurutan ---- */
  const notify = require('../src/notify');
  const EventEmitter = require('events');
  const em = new EventEmitter();
  notify.attach(em);
  let net = 'putus';
  const sent = [];
  global.fetch = async (url, o) => {
    if (net === 'putus') throw new TypeError('fetch failed');
    if (net === 'salah') return new Response(JSON.stringify({ ok: false, description: 'chat not found' }), { status: 400 });
    sent.push(JSON.parse(o.body).text.match(/<b>(R\d)<\/b>/)[1]);
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
  const cfg = { enabled: true, token: `123456789:${'A'.repeat(35)}`, chatId: '-100123', events: { router_down: true } };
  assert.ok(notify.update(cfg).ok);
  const log = console.error;
  console.error = () => {};
  for (const name of ['R1', 'R2']) em.emit('event', { kind: 'router_down', name, host: '10.0.0.1', error: 'timeout' });
  await until(() => notify.publicConfig().status.lastError, 2000, 'percobaan pertama gagal');
  assert.strictEqual(notify.publicConfig().status.pending, 2);
  assert.strictEqual(settings.getJson(notify.QUEUE_KEY, []).length, 2, 'antrean harus tersimpan di database');
  net = 'ada';
  notify.update(cfg); // membangunkan antrean tanpa menunggu jeda
  await until(() => sent.length === 2, 5000, 'pesan terkirim setelah internet pulih');
  assert.deepStrictEqual(sent, ['R1', 'R2']);
  await until(() => notify.publicConfig().status.pending === 0, 2000, 'antrean kosong');
  net = 'salah';
  em.emit('event', { kind: 'router_down', name: 'R3', host: '10.0.0.1' });
  await until(() => notify.publicConfig().status.pending === 0, 3000, 'pesan yang pasti ditolak Telegram dibuang');
  net = 'putus';
  await wait(1200);
  em.emit('event', { kind: 'router_down', name: 'R4', host: '10.0.0.1' });
  assert.ok(notify.update({ ...cfg, enabled: false }).ok);
  assert.strictEqual(settings.getJson(notify.QUEUE_KEY, []).length, 0, 'mematikan notifikasi mengosongkan antrean');
  console.error = log;

  console.log('Semua uji keandalan lulus ✔');
  finish(0);
})().catch((e) => {
  console.error(e);
  finish(1);
});

function finish(code) {
  for (const p of kids) p.kill();
  try { require('../src/db').close(); } catch (_) {}
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(code);
}
