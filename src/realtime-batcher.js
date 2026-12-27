'use strict';
/**
 * Utilitas polling mandiri & jendela kumpul (batching) snapshot realtime.
 *
 * Dipisahkan agar murni (tanpa ketergantungan SQLite) dan mudah diuji dengan
 * simulasi latensi berbeda maupun router timeout/down.
 */

/**
 * Menentukan parameter SNMP & ping untuk router:
 * - Saat status === 'down': fast-probe (timeout maks 2 detik, retries 0, ping 1x)
 *   agar router mati cepat selesai dan tidak menumpuk.
 * - Saat status !== 'down': memakai timeout & retries normal dari Pengaturan.
 */
function fastProbeOptions(status, snmpTimeout = 3000, snmpRetries = 1) {
  if (status === 'down') {
    return {
      timeout: Math.min(Number(snmpTimeout) || 3000, 2000),
      retries: 0,
      pingCount: 1,
      isFastProbe: true,
    };
  }
  return {
    timeout: Number(snmpTimeout) || 3000,
    retries: Number.isFinite(Number(snmpRetries)) ? Number(snmpRetries) : 1,
    pingCount: 3,
    isFastProbe: false,
  };
}

/**
 * Banyaknya router yang dibaca bersamaan: sesuai Pengaturan (`min`), dan otomatis naik menjadi 30% jumlah router
 * bila routernya banyak, supaya satu putaran selesai tepat waktu walau sebagian lambat atau mati.
 * Membaca router hampir seluruhnya menunggu balasan jaringan, jadi menambah jumlahnya murah.
 */
const pollLimit = (count, min = 10) => Math.max(min, Math.min(64, Math.ceil(count * 0.3)));

/** Paling banyak `max` pekerjaan berjalan bersamaan; sisanya menunggu giliran. */
function limiter(max) {
  let running = 0;
  const waiting = [];
  const next = () => {
    while (running < max && waiting.length) {
      running++;
      waiting.shift()();
    }
  };
  return async (fn) => {
    await new Promise((go) => { waiting.push(go); next(); });
    try {
      return await fn();
    } finally {
      running--;
      next();
    }
  };
}

/**
 * Jendela kumpul adaptif (bawaan 400 ms) untuk pengiriman data realtime ke klien:
 * - Balasan router yang tiba berdekatan dalam satu jendela digabung menjadi 1 kiriman.
 * - Early-flush: bila seluruh router yang sedang aktif di-poll (`inFlight`) sudah selesai
 *   sebelum jendela habis, data langsung dikirim tanpa menunggu sisa waktu.
 * - `getSnapshot(ids)` menerima id router yang selesai sejak kiriman terakhir. Klien menyimpan
 *   keadaan terakhir SEMUA router dan menerapkan satu kiriman sekaligus, jadi totalnya selalu utuh
 *   walau yang dikirim hanya router yang berubah.
 */
class SnapshotBatcher {
  constructor({ windowMs = 400, getSnapshot, onEmit } = {}) {
    this.windowMs = Math.max(50, Number(windowMs) || 400);
    this.getSnapshot = getSnapshot;
    this.onEmit = onEmit;
    this.inFlight = new Set();
    this.changed = new Set();
    this.timer = null;
    this.dirty = false;
  }

  markStart(id) {
    this.inFlight.add(id);
  }

  markDone(id) {
    this.inFlight.delete(id);
    this.changed.add(id);
    this.dirty = true;
    if (this.inFlight.size === 0) {
      this.flush();
      return;
    }
    if (!this.timer) {
      this.timer = setTimeout(() => this.flush(), this.windowMs);
    }
  }

  /** Hapus router dari antrean aktif (mis. saat router dihapus dari sistem) */
  drop(id) {
    this.inFlight.delete(id);
    if (this.dirty && this.inFlight.size === 0) this.flush();
  }

  flush() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    if (!this.dirty) return;
    this.dirty = false;
    const ids = [...this.changed];
    this.changed.clear();
    const snap = this.getSnapshot ? this.getSnapshot(ids) : [];
    if (this.onEmit && snap && snap.length) this.onEmit(snap);
  }

  stop() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.inFlight.clear();
    this.changed.clear();
    this.dirty = false;
  }
}

/**
 * Aturan konsisten agregasi total Dashboard dari keadaan terakhir semua router:
 * - Router berstatus `up` (termasuk bila baru gagal 1x sebelum FAIL_LIMIT = 2)
 *   selalu menyumbang nilai terakhirnya ke total User Aktif, Trafik WAN, dan CPU/RAM.
 * - Router berstatus `down` TETAP tampil di daftar & kartu dengan status `down` serta
 *   nilai terakhirnya untuk referensi, namun TIDAK dijumlahkan ke total aktif Dashboard
 *   (dihitung 0 dalam total) agar bandwidth/user aktif tetap akurat saat router mati.
 */
function computeFleetTotals(routers) {
  const all = Array.isArray(routers) ? routers : [];
  const up = all.filter((r) => r.status === 'up');
  const down = all.filter((r) => r.status === 'down');
  let rx = 0, tx = 0, hasWan = false, wanCount = 0;
  let pppoe = 0, hotspot = 0;
  let maxCpu = null, maxMem = null;
  for (const r of up) {
    if (r.uplink) {
      wanCount++;
      if (typeof r.uplink.rx === 'number' && Number.isFinite(r.uplink.rx)) { rx += r.uplink.rx; hasWan = true; }
      if (typeof r.uplink.tx === 'number' && Number.isFinite(r.uplink.tx)) { tx += r.uplink.tx; hasWan = true; }
    }
    if (typeof r.counts?.pppoe === 'number') pppoe += r.counts.pppoe;
    if (typeof r.counts?.hotspot === 'number') hotspot += r.counts.hotspot;
    if (typeof r.resource?.cpu === 'number' && (maxCpu === null || r.resource.cpu > maxCpu)) maxCpu = r.resource.cpu;
    if (r.resource?.memTotal > 0 && typeof r.resource?.memUsed === 'number') {
      const mp = (r.resource.memUsed / r.resource.memTotal) * 100;
      if (maxMem === null || mp > maxMem) maxMem = mp;
    }
  }
  return {
    total: all.length,
    online: up.length,
    offline: down.length,
    wanCount,
    rx: hasWan ? rx : null,
    tx: hasWan ? tx : null,
    pppoe,
    hotspot,
    users: pppoe + hotspot,
    maxCpu,
    maxMem,
  };
}

module.exports = { fastProbeOptions, pollLimit, limiter, SnapshotBatcher, computeFleetTotals };
