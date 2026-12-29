'use strict';
/* Uji Starlink: pembacaan antena, rekap per menit, siklus pemakaian, offline/online, putus satelit, dan reboot. */
const assert = require('assert');
const fs = require('fs'), os = require('os'), path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noc-star-'));
process.env.DB_PATH = path.join(dir, 'uji.db');
process.env.STARLINK_STATUS_MS = '100';
process.env.STARLINK_HISTORY_MS = '200';
process.env.STARLINK_DOWN_MS = '1500';
const { start } = require('./fake-starlink');
const db = require('../src/db');
const M = require('../src/starlink');
const notify = require('../src/notify');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, what, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms; await wait(30)) if (fn()) return; throw new Error('Tidak tercapai: ' + what); };
const day = (s) => { const d = new Date(s * 1000); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
const at = (s) => new Date(s).getTime() / 1000;

(async () => {
  const cs = M._test.cycleStart;
  assert.equal(day(cs(at('2026-12-29T12:00'), 5)), '2026-12-5');
  assert.equal(day(cs(at('2027-01-03T12:00'), 5)), '2026-12-5');
  assert.equal(day(cs(at('2027-03-01T12:00'), 31)), '2027-2-28');

  let f = await start();
  const ev = [];
  M.on('event', (e) => ev.push(e));
  M.start();
  const id = Number(db.prepare("INSERT INTO starlinks (name, host, port) VALUES ('Uji', '127.0.0.1', ?)").run(f.port).lastInsertRowid);
  M.setCycle(id, 1, null);
  M.add(id);
  await until(() => M.publicState(id).status === 'up' && M.realtime(id).rows.length, 'online');
  const s = M.publicState(id);
  assert.equal(s.live.ping, 25); assert.equal(s.live.info.azimuth, 255); assert.equal(s.live.info.eth, 1000);
  assert.deepEqual(s.live.alerts, [], 'peringatan kabel tidak muncul saat port tersambung');
  const n = () => db.prepare('SELECT COUNT(*) n, SUM(rx_bps * 60 / 8) b FROM starlink_samples').get();
  assert.ok(n().n >= 13 && n().n <= 15, 'menit lengkap tersimpan');
  assert.ok(M.realtime(id).rows.length > 170);
  await wait(500);
  // menit di awal buffer yang menjadi lengkap setelah pergantian menit tidak boleh dihitung dua kali
  const tot = () => { const c = M.publicState(id).cycle; return c.rx; };
  assert.ok(Math.abs(tot() - n().b) / n().b < 0.001 || new Date().getDate() === 1, 'pemakaian siklus = jumlah sampel');
  const out = db.prepare("SELECT * FROM starlink_events WHERE type = 'outage'").all();
  assert.equal(out.length, 1, 'putus tidak dobel'); assert.equal(out[0].duration, 12); assert.equal(out[0].detail, 'Terhalang');
  assert.ok(Math.abs(out[0].ts - (Date.now() / 1000 - 500)) < 10, 'waktu GPS dikonversi');
  // angka awal dari aplikasi Starlink: yang sudah tercatat tidak ditambahkan lagi
  M.setCycle(id, 5, 850e9); M.reload(id);
  await until(() => M.publicState(id).status === 'up', 'online lagi');
  await wait(300);
  let c = M.publicState(id).cycle;
  assert.equal(c.base, 850e9); assert.ok(c.rx < 1e9);
  // pergantian siklus mulai dari nol
  const row = M.items.get(id).row;
  M.count(row, cs(Date.now() / 1000, 5) + 40 * 86400, 10, 5);
  assert.deepEqual([row.cyc_base, row.cyc_rx, row.cyc_tx], [0, 10, 5]);

  // peringatan baru
  f.st.alert = true;
  await until(() => ev.some((e) => e.kind === 'starlink_alert'), 'peringatan');
  // putus dari satelit
  f.st.mode = 'outage';
  await until(() => M.publicState(id).live.link === 'outage', 'putus');
  M.items.get(id).outageAt -= 60;
  await until(() => ev.some((e) => e.kind === 'starlink_outage'), 'pemberitahuan putus');
  f.st.mode = 'ok';
  await until(() => ev.some((e) => e.kind === 'starlink_ok'), 'tersambung lagi');

  // reboot: ditolak antena, berhasil, lalu jeda
  f.st.mode = 'tolak';
  await assert.rejects(M.reboot(id), /menolak/); assert.equal(M.rebootWait(id), 0);
  f.st.mode = 'ok';
  assert.deepEqual(await M.reboot(id), { sure: true }); assert.equal(f.st.reboots, 1);
  await assert.rejects(M.reboot(id), /Baru saja/); assert.equal(f.st.reboots, 1);

  // sebagian permintaan tidak dijawab (sambungan jauh yang lambat): antena tetap dianggap online
  const it = M.items.get(id), asli = it.dish.call.bind(it.dish);
  it.dish.call = (k) => asli(k, 150);
  f.st.diam = [1004];
  await wait(2500);
  assert.equal(M.publicState(id).status, 'up', 'riwayat masih menjawab = online');
  assert.ok(it.fails >= 3);
  it.statusAt -= 20;
  await until(() => M.publicState(id).live.tx === 8e5, 'angka diambil dari riwayat');
  f.st.diam = [1007, 2008];
  await until(() => it.fails === 0, 'status dijawab lagi');
  await wait(1800);
  assert.equal(M.publicState(id).status, 'up', 'status masih menjawab = online');
  f.st.diam = null;

  // antena mati lalu hidup
  const port = f.port;
  await f.stop();
  await until(() => M.publicState(id).status === 'down', 'offline');
  assert.match(M.publicState(id).last_error, /tidak terjangkau|terputus|tidak menjawab/);
  f = await start(port);
  await until(() => M.publicState(id).status === 'up', 'pulih');
  assert.deepEqual(ev.map((e) => e.kind), ['starlink_alert', 'starlink_outage', 'starlink_ok', 'starlink_down', 'starlink_up']);
  for (const e of ev) assert.ok(notify.format(e), 'pesan ' + e.kind);

  M.remove(id); db.prepare('DELETE FROM starlinks WHERE id = ?').run(id);
  assert.equal(n().n, 0, 'hapus ikut menghapus riwayat');
  M.stop(); await f.stop(); db.close();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('Semua uji Starlink lulus ✔');
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
