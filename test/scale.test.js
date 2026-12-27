'use strict';
/* Uji banyak router: antrean polling, ping yang tidak menahan antrean, total grafik saat router terlewat,
   kiriman hanya router yang berubah, dan ringkasan riwayat yang hasilnya sama dengan hitungan langsung. */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noc-mon-skala-'));
process.env.DB_PATH = path.join(dir, 'uji.db');
process.env.SNMP_TIMEOUT = '700';
process.env.SNMP_RETRIES = '0';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
let agent = null;

(async () => {
  const { pollLimit, limiter, SnapshotBatcher } = require('../src/realtime-batcher');

  /* ---- 1. jumlah polling bersamaan & pembatas giliran ---- */
  assert.deepStrictEqual([1, 33, 40, 100, 1000].map((n) => pollLimit(n, 10)), [10, 10, 12, 30, 64]);
  assert.deepStrictEqual([pollLimit(5, 2), pollLimit(100, 50)], [2, 50], 'isian di Pengaturan tetap dihormati');
  {
    const slot = limiter(3);
    let run = 0, max = 0;
    const out = await Promise.all(Array.from({ length: 10 }, (_, i) => slot(async () => {
      max = Math.max(max, ++run);
      await wait(5);
      run--;
      if (i === 4) throw new Error('satu gagal');
      return i;
    }).catch(() => 'gagal')));
    assert.strictEqual(max, 3);
    assert.deepStrictEqual(out, [0, 1, 2, 3, 'gagal', 5, 6, 7, 8, 9], 'pekerjaan yang gagal tidak boleh memacetkan antrean');
  }

  /* ---- 2. jendela kumpul hanya meminta router yang selesai ---- */
  {
    const asked = [];
    const b = new SnapshotBatcher({ windowMs: 60, getSnapshot: (ids) => { asked.push(ids); return ids; }, onEmit: () => {} });
    [1, 2, 3].forEach((id) => b.markStart(id));
    b.markDone(2); b.markDone(1);
    await wait(90);
    b.markDone(3);
    assert.deepStrictEqual(asked, [[2, 1], [3]]);
    b.stop();
  }

  /* ---- 3. 40 router dengan ping 1,5 detik (seperti di Windows): satu putaran tidak boleh mengantre di belakang ping ---- */
  let pings = 0, pingRun = 0, pingMax = 0;
  require('../src/ping').ping = async () => {
    pings++;
    pingMax = Math.max(pingMax, ++pingRun);
    await wait(1500);
    pingRun--;
    return { ms: 5, loss: 0, sent: 3, recv: 3 };
  };
  const db = require('../src/db');
  const config = require('../src/config');
  config.pingMethod = 1; // ICMP
  const poller = require('../src/poller');
  agent = spawn(process.execPath, ['test/fake-agent.js', '16971', 'public'], { cwd: path.join(__dirname, '..'), stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => agent.stdout.once('data', r));
  await wait(400);
  const add = db.prepare("INSERT INTO routers (name, host, port, community, ping_mode) VALUES (?, '127.0.0.1', 16971, 'public', 'icmp')");
  for (let i = 1; i <= 40; i++) add.run(`R${i}`);
  for (const { id } of db.prepare('SELECT id FROM routers').all()) poller.states.set(id, poller._newState(db.prepare('SELECT * FROM routers WHERE id = ?').get(id)));
  const all = () => [...poller.states.values()];
  const idle = async () => { for (let i = 0; i < 400 && all().some((s) => s.busy || s.queued); i++) await wait(25); };
  const sent = [];
  poller.on('changed', (l) => sent.push(l.map((x) => x.id)));

  poller.tick();
  poller.tick(); // putaran berikutnya datang selagi antrean belum habis
  const t0 = Date.now();
  await idle();
  const lama = Date.now() - t0;
  assert.ok(all().every((s) => s.router.status === 'up'), 'semua router terbaca');
  assert.ok(lama < 6000, `satu putaran 40 router butuh ${lama} ms`);
  assert.strictEqual(sent.flat().length, 40, 'tiap router dikirim tepat sekali, tidak dipolling ganda');
  assert.ok(pingMax <= 24, 'perintah ping bersamaan dibatasi');
  assert.strictEqual(poller._pingEvery(), 1);
  const poll0 = config.pollInterval;
  config.pollInterval = 4;
  assert.strictEqual(poller._pingEvery(), 2, 'ping bergantian bila terlalu banyak per detik');
  config.pollInterval = poll0;

  /* ---- 4. grafik total: router yang terlewat memakai nilai terakhirnya, router mati tidak dihitung ---- */
  poller.startedAt = 0; // bukan lagi masa awal setelah dinyalakan
  const iv = config.pollInterval;
  const base = Math.floor(Date.now() / 1000 / iv) * iv - iv * 6;
  poller.fleetRt = [];
  for (const s of all()) s.rt = [];
  const point = (s, t, rx) => s.rt.push({ t, wan_rx: rx, wan_tx: rx / 10, pppoe: 10, hotspot: 1, cpu: 20, mem_used: 1, mem_total: 2, temperature: 40, ping_ms: 3, ping_loss: 0 });
  for (let k = 0; k < 4; k++) {
    poller.cycle = { n: k, t: base + k * iv, any: true };
    all().forEach((s, i) => { if (i || k !== 2) point(s, base + k * iv, 1e6); }); // router pertama terlewat di putaran ke-3
    if (k === 3) all()[1].router.status = 'down';
    poller._closeCycle(base + (k + 1) * iv);
  }
  const rt = poller.fleetRealtime();
  assert.deepStrictEqual(rt.rows.map((r) => [r.rx, r.pppoe]), [[40e6, 400], [40e6, 400], [40e6, 400], [39e6, 390]]);
  assert.strictEqual(poller.fleetRealtime(base + 2 * iv).rows.length, 2, 'since: hanya titik terbaru');
  poller.startedAt = Math.floor(Date.now() / 1000);
  all()[0].rt = [];
  assert.strictEqual(poller._fleetPoint(base), null, 'baru dinyalakan & belum semua terbaca: jangan gambar total yang belum lengkap');

  /* ---- 5. ringkasan riwayat sama dengan hitungan langsung dari sampel ---- */
  const summary = require('../src/summary');
  const nowS = Math.floor(Date.now() / 1000);
  const res = db.prepare('INSERT INTO resource_samples (router_id, ts, cpu, mem_used, mem_total, temperature, uptime, pppoe, hotspot, ping_ms, ping_loss) VALUES (?, ?, ?, 1, 4, 40, ?, ?, 2, ?, ?)');
  const wan = db.prepare('INSERT INTO wan_samples (router_id, ts, rx_bps, tx_bps, step) VALUES (?, ?, ?, ?, 60)');
  db.transaction(() => {
    db.exec('DELETE FROM resource_samples; DELETE FROM wan_samples');
    for (const id of [1, 2, 3]) {
      for (let ts = nowS - 9 * 86400; ts < nowS; ts += 60) {
        if (id === 3 && ts % 7200 < 2400) continue; // router yang sering putus
        const dead = id === 2 && Math.floor(ts / 3600) % 5 === 0;
        res.run(id, ts, dead ? null : (ts / 60 + id * 7) % 90, dead ? null : 5, dead ? null : (ts / 60) % 30 | 0, dead ? null : 3 + (ts % 7), dead ? 100 : 0);
        if (!dead) wan.run(id, ts, (ts % 977) * 1e4, (ts % 613) * 1e3);
      }
    }
  })();
  const direct = await summary.fleetHistory(7 * 86400, 1800);
  assert.ok(direct.wan.length >= 336);
  assert.strictEqual(await summary.update(true), true);
  summary.invalidate();
  const fast = await summary.fleetHistory(7 * 86400, 1800);
  const near = (a, b) => a === b || (a !== null && b !== null && Math.abs(a - b) <= Math.abs(a) * 1e-9 + 1e-9);
  for (const key of ['resource', 'wan']) {
    const by = new Map(direct[key].map((r) => [r.t, r]));
    assert.ok(fast[key].length >= 335);
    // titik pertama (terpotong awal rentang) dan terakhir (masih berjalan) boleh berbeda
    for (const r of fast[key].slice(1, -1)) for (const k of Object.keys(r)) assert.ok(near(by.get(r.t)[k], r[k]), `${key} ${r.t} ${k}: ${by.get(r.t)[k]} vs ${r[k]}`);
  }
  const day = summary.dayStart(nowS) - 3 * 86400;
  const a = db.prepare('SELECT cpu, up_samples u, total_samples n FROM daily_resource WHERE router_id = 2 AND day = ?').get(day);
  const b = db.prepare('SELECT AVG(cpu) cpu, SUM(uptime IS NOT NULL) u, COUNT(*) n FROM resource_samples WHERE router_id = 2 AND ts >= ? AND ts < ?').get(day, day + 86400);
  assert.ok(near(a.cpu, b.cpu) && a.u === b.u && a.n === b.n && b.u < b.n);
  // SLA router 2 mengikuti sampel yang tersimpan
  await poller.computeStats();
  const sla = poller.states.get(2).latest.sla;
  assert.ok(sla.d30 > 75 && sla.d30 < 85, `SLA ${sla.d30}`);
  assert.strictEqual(poller.states.get(1).latest.sla.d30, 100);
  db.prepare('DELETE FROM routers WHERE id = 1').run();
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM half_wan WHERE router_id = 1').get().c, 0, 'ringkasan ikut terhapus bersama routernya');
  summary.dropBefore(nowS + 1);
  assert.strictEqual(db.prepare('SELECT COUNT(*) c FROM half_resource').get().c, 0);

  console.log('Semua uji banyak router lulus ✔');
  finish(0);
})().catch((e) => { console.error(e); finish(1); });

function finish(code) {
  agent?.kill();
  try { require('../src/db').close(); } catch (_) {}
  fs.rmSync(dir, { recursive: true, force: true });
  process.exit(code);
}
