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
 * Jendela kumpul adaptif (bawaan 400 ms) untuk pengiriman snapshot utuh ke klien:
 * - Balasan router yang tiba berdekatan dalam satu jendela digabung menjadi 1 kiriman.
 * - Early-flush: bila seluruh router yang sedang aktif di-poll (`inFlight`) sudah selesai
 *   sebelum jendela habis, snapshot langsung dikirim tanpa menunggu sisa waktu.
 * - Setiap kiriman SELALU memanggil `getSnapshot()` yang berisi keadaan utuh SEMUA router
 *   (nilai terakhir yang diketahui untuk router yang belum melapor pada siklus ini).
 */
class SnapshotBatcher {
  constructor({ windowMs = 400, getSnapshot, onEmit } = {}) {
    this.windowMs = Math.max(50, Number(windowMs) || 400);
    this.getSnapshot = getSnapshot;
    this.onEmit = onEmit;
    this.inFlight = new Set();
    this.timer = null;
    this.dirty = false;
  }

  markStart(id) {
    this.inFlight.add(id);
  }

  markDone(id) {
    this.inFlight.delete(id);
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
    const snap = this.getSnapshot ? this.getSnapshot() : [];
    if (this.onEmit && snap && snap.length) this.onEmit(snap);
  }

  stop() {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
    this.inFlight.clear();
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

module.exports = { fastProbeOptions, SnapshotBatcher, computeFleetTotals };
