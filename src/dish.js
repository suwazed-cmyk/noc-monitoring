'use strict';
// Klien API lokal antena Starlink (gRPC lewat HTTP/2), tanpa paket tambahan.
// Permintaan baca: status, riwayat, peta halangan. Satu-satunya perintah: reboot.
const http2 = require('http2');

const METHOD = '/SpaceX.API.Device.Device/Handle';
const REQ = { status: 1004, history: 1007, map: 2008, reboot: 1001 };
const RES = { status: 2004, history: 2006, map: 2008, reboot: 1001 };

// ---------- skema: nomor field -> [nama, tipe] ----------
const OUTAGE = { 1: ['cause', 'int'], 2: ['start', 'big'], 3: ['duration', 'big'], 4: ['did_switch', 'bool'] };
const STATUS = {
  1: ['device_info', { 1: ['id', 'str'], 2: ['hardware_version', 'str'], 3: ['software_version', 'str'], 4: ['country_code', 'str'], 8: ['bootcount', 'int'] }],
  2: ['device_state', { 1: ['uptime_s', 'int'] }],
  1003: ['pop_ping_drop_rate', 'float'],
  1004: ['obstruction', {
    1: ['fraction_obstructed', 'float'], 4: ['valid_s', 'float'], 5: ['currently_obstructed', 'bool'], 9: ['time_obstructed', 'float'],
  }],
  1005: ['alerts', {
    1: ['motors_stuck', 'bool'], 2: ['thermal_shutdown', 'bool'], 3: ['thermal_throttle', 'bool'], 4: ['unexpected_location', 'bool'],
    5: ['mast_not_near_vertical', 'bool'], 6: ['slow_ethernet_speeds', 'bool'], 8: ['install_pending', 'bool'], 9: ['is_heating', 'bool'],
    10: ['power_supply_thermal_throttle', 'bool'], 11: ['is_power_save_idle', 'bool'], 16: ['low_motor_current', 'bool'],
    17: ['lower_signal_than_predicted', 'bool'], 18: ['slow_ethernet_speeds_100', 'bool'], 20: ['dish_water_detected', 'bool'],
    21: ['router_water_detected', 'bool'], 23: ['no_ethernet_link', 'bool'],
  }],
  1007: ['downlink_bps', 'float'],
  1008: ['uplink_bps', 'float'],
  1009: ['ping_ms', 'float'],
  1010: ['stow_requested', 'bool'],
  1011: ['azimuth_deg', 'float'],
  1012: ['elevation_deg', 'float'],
  1014: ['outage', OUTAGE],
  1015: ['gps', { 1: ['valid', 'bool'], 2: ['sats', 'int'], 4: ['inhibit', 'bool'] }],
  1016: ['eth_mbps', 'int'],
  1018: ['snr_ok', 'bool'],
  1021: ['update_state', 'int'],
  1022: ['snr_low', 'bool'],
  1024: ['disablement', 'int'],
  1027: ['alignment', { 3: ['tilt_deg', 'float'], 4: ['azimuth_deg', 'float'], 5: ['elevation_deg', 'float'], 8: ['want_azimuth_deg', 'float'], 9: ['want_elevation_deg', 'float'] }],
  1044: ['dl_limit', 'int'],
  1045: ['ul_limit', 'int'],
};
const HISTORY = {
  1: ['current', 'int'],
  1001: ['drop', 'floats'], 1002: ['ping', 'floats'], 1003: ['down', 'floats'], 1004: ['up', 'floats'],
  1009: ['outages', OUTAGE, true],
  1010: ['power_in', 'floats'], 1012: ['power_w', 'floats'],
};
const MAP = { 1: ['rows', 'int'], 2: ['cols', 'int'], 3: ['snr', 'floats'], 6: ['frame', 'int'] };
const SCHEMA = { status: STATUS, history: HISTORY, map: MAP, reboot: {} };

// ---------- protobuf ----------
function varint(buf, p) {
  let v = 0n, s = 0n;
  for (;;) {
    if (p >= buf.length || s > 63n) throw new Error('Data antena tidak lengkap');
    const b = buf[p++];
    v |= BigInt(b & 0x7f) << s;
    if (b < 0x80) return [v, p];
    s += 7n;
  }
}
function encVarint(n) {
  const out = [];
  while (n > 127) { out.push((n & 0x7f) | 0x80); n = Math.floor(n / 128); }
  out.push(n);
  return Buffer.from(out);
}
function decode(buf, schema) {
  const o = {};
  let p = 0;
  while (p < buf.length) {
    let key, v;
    [key, p] = varint(buf, p);
    const field = Number(key >> 3n), wire = Number(key & 7n);
    if (wire === 0) [v, p] = varint(buf, p);
    else if (wire === 1 || wire === 5) { const n = wire === 1 ? 8 : 4; v = buf.subarray(p, p + n); p += n; }
    else if (wire === 2) { let n; [n, p] = varint(buf, p); n = Number(n); v = buf.subarray(p, p + n); p += n; }
    else throw new Error('Format data antena tidak dikenal');
    if (p > buf.length) throw new Error('Data antena tidak lengkap');
    const def = schema[field];
    if (!def) continue;
    const [name, type, repeated] = def;
    if (typeof type === 'object') {
      if (wire !== 2) continue;
      const m = decode(v, type);
      if (repeated) (o[name] = o[name] || []).push(m); else o[name] = m;
    } else if (type === 'floats') {
      const a = (o[name] = o[name] || []);
      if (wire === 2 || wire === 5) for (let i = 0; i + 4 <= v.length; i += 4) a.push(v.readFloatLE(i));
    } else if (type === 'str') { if (wire === 2) o[name] = v.toString('utf8'); }
    else if (type === 'float') { if (wire === 5) o[name] = v.readFloatLE(0); }
    else if (wire === 0) o[name] = type === 'bool' ? v !== 0n : type === 'big' ? v : Number(v);
  }
  return o;
}

// ---------- gRPC ----------
class Dish {
  constructor(addr) { this.url = 'http://' + addr; this.session = null; }

  connect() {
    if (this.session && !this.session.closed && !this.session.destroyed) return this.session;
    const s = http2.connect(this.url);
    s.on('connect', () => { s.ready = true; try { s.socket.setKeepAlive(true, 15000); } catch { /* tidak wajib */ } });
    s.on('error', (e) => { s.cause = e; });
    s.on('close', () => { if (this.session === s) this.session = null; });
    this.session = s;
    return s;
  }
  drop() { if (this.session) { this.session.destroy(); this.session = null; } }

  call(kind, timeout = 12000) {
    // pesan Request: satu field sub-pesan kosong
    const msg = Buffer.concat([encVarint(REQ[kind] * 8 + 2), Buffer.from([0])]);
    const head = Buffer.alloc(5);
    head.writeUInt32BE(msg.length, 1);
    return new Promise((resolve, reject) => {
      let done = false, timer;
      const finish = (err, val) => {
        if (done) return;
        done = true; clearTimeout(timer);
        if (err) reject(err); else resolve(val);
      };
      const session = this.connect();
      const st = session.request({ ':method': 'POST', ':path': METHOD, 'content-type': 'application/grpc', te: 'trailers' });
      const parts = [];
      let meta = {}, ended = false, failed = null;
      timer = setTimeout(() => { finish(new Error(session.ready ? 'Antena tidak menjawab' : 'Antena tidak terjangkau (ETIMEDOUT)')); if (this.session === session) this.drop(); else session.destroy(); }, timeout);
      st.on('response', (h) => { meta = { ...meta, ...h }; });
      st.on('trailers', (h) => { meta = { ...meta, ...h }; });
      st.on('data', (d) => parts.push(d));
      st.on('end', () => { ended = true; });
      st.on('error', (e) => { failed = e; });
      // 'close' selalu terakhir, setelah data dan trailer lengkap
      st.on('close', () => {
        try {
          if (failed || !ended) return finish(session.cause || failed || new Error('Koneksi ke antena terputus'));
          const code = Number(meta['grpc-status'] || 0);
          if (code) {
            const e = new Error('Antena menolak permintaan (kode ' + code + ')');
            e.grpc = code;
            return finish(e);
          }
          const b = Buffer.concat(parts);
          if (b.length < 5 || b[0] !== 0) throw new Error('Jawaban antena kosong');
          const body = b.subarray(5, 5 + b.readUInt32BE(1));
          const r = decode(body, { [RES[kind]]: ['x', SCHEMA[kind]] });
          if (!r.x) throw new Error('Jawaban antena tidak berisi data ' + kind);
          finish(null, r.x);
        } catch (e) { finish(e); }
      });
      st.end(Buffer.concat([head, msg]));
    });
  }
}

// Waktu putus koneksi dikirim dalam waktu GPS (sejak 1980, tanpa detik kabisat).
// Kalau suatu firmware memakai waktu Unix, yang paling dekat ke sekarang yang dipakai.
const GPS_OFFSET_MS = (315964800 - 18) * 1000;
function outageMs(ns, now = Date.now()) {
  const ms = Number(ns / 1000000n);
  const gps = ms + GPS_OFFSET_MS;
  return Math.abs(gps - now) <= Math.abs(ms - now) ? gps : ms;
}

module.exports = { Dish, outageMs };
