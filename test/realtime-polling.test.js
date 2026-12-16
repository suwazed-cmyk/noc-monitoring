'use strict';
/**
 * Uji unit & simulasi untuk mekanisme polling mandiri, fast-probe,
 * jendela kumpul (300-500 ms), konsistensi total Dashboard, dan invarian flush DB.
 */
const assert = require('assert');
const fs = require('fs');
const path = require('path');

const { fastProbeOptions, SnapshotBatcher, computeFleetTotals } = require('../src/realtime-batcher');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function makeRouter(id, name, { status = 'up', rx = 30e6, tx = 5e6, pppoe = 100, hotspot = 20, cpu = 25, memUsed = 400, memTotal = 1000 } = {}) {
  return {
    id,
    name,
    status,
    uplink: rx === null ? null : { rx, tx },
    counts: { pppoe, hotspot },
    resource: { cpu, memUsed, memTotal },
  };
}

(async () => {
  /* ---- 1. Fast-probe untuk router down & pemulihan ke normal ---- */
  {
    const downOpt = fastProbeOptions('down', 4000, 2);
    assert.strictEqual(downOpt.isFastProbe, true);
    assert.strictEqual(downOpt.timeout, 2000, 'timeout fast-probe maksimal 2 detik');
    assert.strictEqual(downOpt.retries, 0, 'fast-probe tidak melakukan retry');
    assert.strictEqual(downOpt.pingCount, 1, 'ping fast-probe cukup 1x');

    // Jika timeout pengaturan sudah < 2000 ms, tidak diperpanjang
    const shortDown = fastProbeOptions('down', 1200, 2);
    assert.strictEqual(shortDown.timeout, 1200);
    assert.strictEqual(shortDown.retries, 0);

    // Begitu merespons kembali (status jadi 'up'), langsung kembali ke pengaturan normal
    const upOpt = fastProbeOptions('up', 4000, 2);
    assert.strictEqual(upOpt.isFastProbe, false);
    assert.strictEqual(upOpt.timeout, 4000);
    assert.strictEqual(upOpt.retries, 2);
    assert.strictEqual(upOpt.pingCount, 3);

    const unkOpt = fastProbeOptions('unknown', 3000, 1);
    assert.strictEqual(unkOpt.isFastProbe, false);
    assert.strictEqual(unkOpt.timeout, 3000);
    assert.strictEqual(unkOpt.retries, 1);
  }

  /* ---- 2. Simulasi 1 router mati (timeout) di antara 3 router sehat ---- */
  {
    const state = new Map([
      [1, { router: makeRouter(1, 'R1', { rx: 30e6 }), busy: false, polls: 0, skipped: 0, failures: 0, latency: 25 }],
      [2, { router: makeRouter(2, 'R2', { rx: 30e6 }), busy: false, polls: 0, skipped: 0, failures: 0, latency: 45 }],
      [3, { router: makeRouter(3, 'R3', { rx: 30e6 }), busy: false, polls: 0, skipped: 0, failures: 0, latency: 65 }],
      [4, { router: makeRouter(4, 'R4-Dead', { rx: 30e6 }), busy: false, polls: 0, skipped: 0, failures: 0, latency: 850, dead: true }],
    ]);

    const emissions = [];
    const t0 = Date.now();
    const batcher = new SnapshotBatcher({
      windowMs: 320,
      getSnapshot: () => [...state.values()].map((s) => ({ ...s.router, uplink: s.router.uplink ? { ...s.router.uplink } : null })),
      onEmit: (snap) => emissions.push({ at: Date.now() - t0, snap }),
    });

    async function pollOne(st, cycle) {
      if (st.busy) {
        st.skipped++;
        return;
      }
      st.busy = true;
      st.polls++;
      batcher.markStart(st.router.id);
      try {
        await sleep(st.latency);
        if (st.dead) {
          st.failures++;
          if (st.failures >= 2) st.router.status = 'down';
          // Nilai terakhir st.router.uplink sengaja dipertahankan!
        } else {
          st.failures = 0;
          st.router.status = 'up';
          st.router.uplink = { rx: (30 - cycle) * 1e6, tx: 5e6 };
        }
      } finally {
        st.busy = false;
        batcher.markDone(st.router.id);
      }
    }

    function tick(cycle) {
      for (const st of state.values()) {
        if (st.busy) {
          st.skipped++;
          continue;
        }
        pollOne(st, cycle);
      }
    }

    // Siklus 1 pada t = 0
    tick(1);
    // Tunggu jendela kumpul (320 ms) + margin -> 3 router sehat HARUS sudah terkirim tanpa menunggu R4 (850 ms)
    await sleep(460);
    assert.strictEqual(emissions.length, 1, 'Router sehat harus tetap mengirim 1 snapshot utuh tanpa tertahan R4');
    assert.ok(emissions[0].at < 750, `Pengiriman pertama terlalu lambat (${emissions[0].at} ms), seharusnya tidak menunggu R4`);
    assert.strictEqual(emissions[0].snap.length, 4, 'Setiap kiriman wajib berisi SEMUA router (termasuk R4)');
    assert.strictEqual(emissions[0].snap.find((x) => x.id === 1).uplink.rx, 29e6);
    assert.strictEqual(emissions[0].snap.find((x) => x.id === 4).uplink.rx, 30e6, 'R4 yang belum selesai memakai nilai terakhirnya');

    // Siklus 2 pada t ~ 460 ms saat R4 masih busy dari Siklus 1
    tick(2);
    await sleep(480); // t ~ 940 ms -> siklus 2 R1-R3 selesai, dan R4 siklus 1 juga baru selesai di ~850 ms
    assert.strictEqual(state.get(1).polls, 2, 'R1 sehat tidak boleh melewatkan siklus 2');
    assert.strictEqual(state.get(2).polls, 2, 'R2 sehat tidak boleh melewatkan siklus 2');
    assert.strictEqual(state.get(3).polls, 2, 'R3 sehat tidak boleh melewatkan siklus 2');
    assert.strictEqual(state.get(4).polls, 1, 'R4 yang masih busy pada siklus 2 wajib dilewati (tidak menumpuk)');
    assert.strictEqual(state.get(4).skipped, 1, 'Penjaga busy R4 harus mencatat 1 siklus dilewati');

    // Siklus 3: R4 gagal ke-2 -> status menjadi 'down' namun nilai terakhirnya tetap ada
    state.get(4).latency = 80;
    tick(3);
    await sleep(220);
    assert.strictEqual(state.get(4).router.status, 'down');
    assert.strictEqual(state.get(4).router.uplink.rx, 30e6, 'Router down tetap menyimpan nilai terakhirnya');
    assert.strictEqual(fastProbeOptions(state.get(4).router.status, 5000, 2).isFastProbe, true);

    batcher.stop();
  }

  /* ---- 3. Simulasi latensi berbeda (cepat vs lambat) -> Total Dashboard halus ---- */
  {
    // Kasus A: Semua router selesai di dalam jendela 350 ms -> early-flush 1 kiriman tunggal!
    const routersA = new Map([
      [1, makeRouter(1, 'Fast', { rx: 30e6, tx: 4e6, pppoe: 100, hotspot: 10 })],
      [2, makeRouter(2, 'Med', { rx: 30e6, tx: 4e6, pppoe: 100, hotspot: 10 })],
      [3, makeRouter(3, 'Slow', { rx: 30e6, tx: 4e6, pppoe: 100, hotspot: 10 })],
    ]);
    const snapsA = [];
    const batcherA = new SnapshotBatcher({
      windowMs: 350,
      getSnapshot: () => [...routersA.values()].map((r) => ({ ...r, uplink: { ...r.uplink }, counts: { ...r.counts } })),
      onEmit: (snap) => snapsA.push(snap),
    });

    const tA = Date.now();
    for (const id of [1, 2, 3]) batcherA.markStart(id);
    await Promise.all([
      sleep(20).then(() => { routersA.get(1).uplink.rx = 29e6; batcherA.markDone(1); }),
      sleep(80).then(() => { routersA.get(2).uplink.rx = 28e6; batcherA.markDone(2); }),
      sleep(150).then(() => { routersA.get(3).uplink.rx = 31e6; batcherA.markDone(3); }),
    ]);
    const elapsedA = Date.now() - tA;
    assert.strictEqual(snapsA.length, 1, 'Balasan dalam jendela 350 ms harus tergabung jadi 1 kiriman (early-flush)');
    assert.ok(elapsedA < 320, `Early-flush seharusnya langsung kirim sebelum jendela 350 ms habis (${elapsedA} ms)`);
    assert.strictEqual(computeFleetTotals(snapsA[0]).rx, 88e6, 'Total langsung berpindah halus 90 -> 88 Mbps dalam 1 langkah');
    batcherA.stop();

    // Kasus B: Satu router sangat lambat melewati jendela 320 ms (mis. 520 ms) -> tetap halus, tidak pernah drop ke 57 Mbps
    const routersB = new Map([
      [1, makeRouter(1, 'Fast1', { rx: 30e6 })],
      [2, makeRouter(2, 'Fast2', { rx: 30e6 })],
      [3, makeRouter(3, 'VerySlow', { rx: 30e6 })],
    ]);
    const totalsB = [];
    const batcherB = new SnapshotBatcher({
      windowMs: 320,
      getSnapshot: () => [...routersB.values()].map((r) => ({ ...r, uplink: { ...r.uplink }, counts: { ...r.counts } })),
      onEmit: (snap) => {
        assert.strictEqual(snap.length, 3, 'Snapshot harus selalu utuh semua router');
        totalsB.push(computeFleetTotals(snap).rx);
      },
    });

    for (const id of [1, 2, 3]) batcherB.markStart(id);
    await Promise.all([
      sleep(25).then(() => { routersB.get(1).uplink.rx = 29e6; batcherB.markDone(1); }),
      sleep(55).then(() => { routersB.get(2).uplink.rx = 28e6; batcherB.markDone(2); }),
      sleep(520).then(() => { routersB.get(3).uplink.rx = 31e6; batcherB.markDone(3); }),
    ]);
    // Harus 2 kiriman halus: [87 Mbps (29+28+30 last), 88 Mbps (29+28+31 new)] — tidak pernah turun ke 57 Mbps!
    assert.deepStrictEqual(totalsB, [87e6, 88e6], `Total harus berubah halus [87M, 88M], didapat: ${JSON.stringify(totalsB)}`);
    batcherB.stop();
  }

  /* ---- 4. Aturan konsisten router down di computeFleetTotals ---- */
  {
    const list = [
      makeRouter(1, 'R1', { status: 'up', rx: 40e6, tx: 8e6, pppoe: 120, hotspot: 30, cpu: 35, memUsed: 500, memTotal: 1000 }),
      makeRouter(2, 'R2', { status: 'up', rx: 20e6, tx: 4e6, pppoe: 80, hotspot: 10, cpu: 50, memUsed: 750, memTotal: 1000 }),
      makeRouter(3, 'R3-Down', { status: 'down', rx: 99e6, tx: 99e6, pppoe: 500, hotspot: 500, cpu: 99, memUsed: 990, memTotal: 1000 }),
    ];
    const t = computeFleetTotals(list);
    assert.strictEqual(t.total, 3);
    assert.strictEqual(t.online, 2);
    assert.strictEqual(t.offline, 1);
    assert.strictEqual(t.wanCount, 2);
    assert.strictEqual(t.rx, 60e6, 'Router down tidak dijumlahkan ke total aktif Trafik WAN');
    assert.strictEqual(t.tx, 12e6);
    assert.strictEqual(t.pppoe, 200, 'Router down tidak dijumlahkan ke total User aktif');
    assert.strictEqual(t.hotspot, 40);
    assert.strictEqual(t.users, 240);
    assert.strictEqual(t.maxCpu, 50, 'CPU tertinggi hanya dihitung dari router up');
    assert.strictEqual(t.maxMem, 75, 'RAM tertinggi hanya dihitung dari router up');
    // Router down tetap ada dalam snapshot dengan nilai terakhirnya
    assert.strictEqual(list[2].uplink.rx, 99e6);
    assert.strictEqual(list[2].counts.pppoe, 500);
  }

  /* ---- 5. Invarian penyimpanan sampel per menit (1 cap waktu sama antar-router, skema tetap) ---- */
  {
    const pollerSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'poller.js'), 'utf8');
    const flushMatch = pollerSrc.match(/flush\(\)\s*\{[\s\S]*?const ts = now\(\);[\s\S]*?db\.transaction\(\(\) => \{[\s\S]*?for \(const st of this\.states\.values\(\)\)/);
    assert.ok(flushMatch, 'flush() wajib memakai satu cap waktu ts = now() bersama untuk semua router dalam satu transaksi');
    assert.ok(!/Promise\.all\(\s*list\.map/.test(pollerSrc), 'tick() tidak boleh memakai Promise.all yang membuat router sehat menunggu router lambat');

    const dbSrc = fs.readFileSync(path.join(__dirname, '..', 'src', 'db.js'), 'utf8');
    for (const tbl of ['resource_samples', 'traffic_samples', 'wan_samples']) {
      assert.ok(dbSrc.includes(`CREATE TABLE IF NOT EXISTS ${tbl}`), `Skema tabel ${tbl} harus tetap utuh`);
    }
  }

  console.log('Semua uji polling mandiri, fast-probe & jendela kumpul lulus ✔');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
