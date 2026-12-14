'use strict';
/**
 * Agen SNMP tiruan OLT dari file hasil snmpwalk (untuk uji tanpa OLT asli).
 * Jalankan: node test/fake-olt.js [file-walk] [port] [community]
 * Bawaan: docs/snmpwalk-olt.txt, port 16162, community public.
 *
 * Supaya ada trafik, counter ifHC & trafik ONU dinaikkan terus.
 * Untuk mensimulasikan ONU putus: tulis nomor ONU ke /tmp/fake-olt-down (mis. "5,9").
 */
const fs = require('fs');
const path = require('path');
const dgram = require('dgram');
const { Ber } = require('asn1-ber');

// walk OLT Anda sendiri (docs/snmpwalk-olt.txt, tidak ikut di repo) atau contoh anonim bawaan
const own = path.join(__dirname, '..', 'docs', 'snmpwalk-olt.txt');
const file = process.argv[2] || (fs.existsSync(own) ? own : path.join(__dirname, 'sample-olt-walk.txt'));
const port = Number(process.argv[3] || 16162);
const community = process.argv[4] || 'public';

const T = { int: 0x02, str: 0x04, oid: 0x06, ip: 0x40, c32: 0x41, g32: 0x42, tt: 0x43, c64: 0x46 };

/* ---------- baca file walk ---------- */
const data = new Map(); // oid -> { t, v }
const extra = path.join(path.dirname(file), 'snmpwalk-olt-34592.txt'); // CPU/memori/suhu OLT (jalur 34592)
const text = fs.readFileSync(file, 'latin1') + (file !== extra && fs.existsSync(extra) && file === own ? '\n' + fs.readFileSync(extra, 'latin1') : '');
for (const line of text.split(/\r?\n/)) {
  const m = line.match(/^\.?([\d.]+) = ([\w-]+): ?(.*)$/);
  if (!m) continue;
  const [, oid, type, raw] = m;
  let e;
  switch (type) {
    case 'STRING': e = { t: T.str, v: Buffer.from(raw.replace(/^"|"$/g, ''), 'latin1') }; break;
    case 'Hex-STRING': e = { t: T.str, v: Buffer.from(raw.replace(/\s+/g, ''), 'hex') }; break;
    case 'INTEGER': e = { t: T.int, v: BigInt(parseInt(raw, 10)) }; break;
    case 'Gauge32': e = { t: T.g32, v: BigInt(raw) }; break;
    case 'Counter32': e = { t: T.c32, v: BigInt(raw) }; break;
    case 'Counter64': e = { t: T.c64, v: BigInt(raw) }; break;
    case 'Timeticks': e = { t: T.tt, v: BigInt(raw.match(/\((\d+)\)/)[1]) }; break;
    case 'OID': e = { t: T.oid, v: raw.replace(/^\./, '') }; break;
    case 'IpAddress': e = { t: T.ip, v: Buffer.from(raw.split('.').map(Number)) }; break;
    default: continue;
  }
  data.set(oid, e);
}
const cmp = (a, b) => {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    if (x[i] !== y[i]) return x[i] - y[i];
  }
  return 0;
};
const sorted = [...data.keys()].sort(cmp);
console.log(`[fake-olt] ${sorted.length} OID dari ${path.basename(file)} · udp/${port}`);

/* ---------- nilai dinamis ---------- */
const t0 = Date.now();
const REFRESH = Number(process.env.OLT_REFRESH || 20); // detik, counter OLT diperbarui tiap N detik
const elapsed = () => (Date.now() - t0) / 1000;
const stepped = () => Math.floor(elapsed() / REFRESH) * REFRESH;
const ONU_BASE = '1.3.6.1.4.1.17409.2.8.10.6.1.';
function downSet() {
  try {
    return new Set(fs.readFileSync('/tmp/fake-olt-down', 'utf8').split(/[,\s]+/).filter(Boolean).map((n) => 4718592 + Number(n)));
  } catch (_) {
    return new Set();
  }
}
function value(oid) {
  const e = data.get(oid);
  if (!e) return null;
  const s = oid.startsWith('1.3.6.1.2.1.1.3') ? elapsed() : stepped();
  const wave = 0.7 + 0.3 * Math.sin(s / 40);
  const down = downSet();
  const idx = Number(oid.split('.').find((p) => /^4718\d{3}$/.test(p)));
  if (oid === '1.3.6.1.2.1.1.3.0') return { t: T.tt, v: e.v + BigInt(Math.floor(s * 100)) };
  // uplink ge 0/0/1: ~35 Mbps masuk, ~6 Mbps keluar
  if (oid === '1.3.6.1.2.1.31.1.1.1.6.524289') return { t: T.c64, v: e.v + BigInt(Math.floor(s * 4.4e6 * wave)) };
  if (oid === '1.3.6.1.2.1.31.1.1.1.10.524289') return { t: T.c64, v: e.v + BigInt(Math.floor(s * 0.75e6 * wave)) };
  if (oid === '1.3.6.1.2.1.31.1.1.1.6.1310721') return { t: T.c64, v: e.v + BigInt(Math.floor(s * 0.75e6 * wave)) };
  if (oid === '1.3.6.1.2.1.31.1.1.1.10.1310721') return { t: T.c64, v: e.v + BigInt(Math.floor(s * 4.4e6 * wave)) };
  if (oid.startsWith(ONU_BASE + '5.') || oid.startsWith(ONU_BASE + '6.')) {
    if (down.has(idx)) return e;
    const k = (idx % 7) + 1;
    const rate = oid.startsWith(ONU_BASE + '5.') ? 120000 * k : 20000 * k;
    return { t: T.c64, v: e.v + BigInt(Math.floor(s * rate * wave)) };
  }
  if (down.has(idx)) {
    if (oid.startsWith('1.3.6.1.4.1.17409.2.8.4.1.1.7.')) return { t: T.int, v: 2n };
    if (oid.startsWith('1.3.6.1.4.1.17409.2.8.4.1.1.103.')) return { t: T.str, v: Buffer.from('dying-gasp') };
    if (oid.startsWith('1.3.6.1.4.1.17409.2.8.4.1.1.102.')) return { t: T.str, v: Buffer.from('2026-12-14 16:50:00') };
    if (oid.startsWith('1.3.6.1.4.1.17409.2.8.4.4.1.4.')) return { t: T.int, v: -4000n };
    if (oid.startsWith('1.3.6.1.4.1.17409.2.3.3.6.1.2.')) return { t: T.int, v: 0n };
  }
  // redaman sedikit bergerak
  if (oid.startsWith('1.3.6.1.4.1.17409.2.8.4.4.1.4.') && e.v > -4000n) return { t: T.int, v: e.v + BigInt(Math.round(Math.sin(s / 30 + idx) * 15)) };
  return e;
}

/* ---------- encoder ---------- */
function intBytes(n, unsigned) {
  let hex = (n < 0n ? (1n << 64n) + n : n).toString(16);
  if (hex.length % 2) hex = '0' + hex;
  let b = Buffer.from(hex, 'hex');
  if (n < 0n) {
    while (b.length > 1 && b[0] === 0xff && b[1] & 0x80) b = b.subarray(1);
  } else if (b[0] & 0x80 || unsigned === false) {
    if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  }
  return b;
}
function writeValue(w, e) {
  if (!e) return w.writeBuffer(Buffer.alloc(0), 0x81); // noSuchInstance
  if (e.t === 'end') return w.writeBuffer(Buffer.alloc(0), 0x82); // endOfMibView
  if (e.t === T.str || e.t === T.ip) return w.writeBuffer(e.v, e.t);
  if (e.t === T.oid) return w.writeOID(e.v);
  return w.writeBuffer(intBytes(e.v), e.t);
}

function respond(msg, rinfo, sock) {
  const r = new Ber.Reader(msg);
  r.readSequence();
  const version = r.readInt();
  const comm = r.readString();
  if (comm !== community) return;
  const pdu = r.peek();
  r.readSequence(pdu);
  const reqId = r.readInt();
  const p1 = r.readInt();
  const p2 = r.readInt();
  r.readSequence();
  const oids = [];
  const end = r.offset + r.length;
  while (r.offset < end) {
    r.readSequence();
    oids.push(r.readOID());
    r.readByte();
    r.readByte();
  }
  const out = [];
  const next = (oid) => sorted.find((o) => cmp(o, oid) > 0);
  if (pdu === 0xa0) for (const o of oids) out.push([o, value(o)]);
  else if (pdu === 0xa1) for (const o of oids) { const n = next(o); out.push(n ? [n, value(n)] : [o, { t: 'end' }]); }
  else if (pdu === 0xa5) {
    const nonRep = p1;
    const maxRep = Math.min(p2 || 10, 40);
    oids.slice(0, nonRep).forEach((o) => { const n = next(o); out.push(n ? [n, value(n)] : [o, { t: 'end' }]); });
    for (const o of oids.slice(nonRep)) {
      let cur = o;
      for (let i = 0; i < maxRep; i++) {
        const n = next(cur);
        if (!n) { out.push([cur, { t: 'end' }]); break; }
        out.push([n, value(n)]);
        cur = n;
      }
    }
  } else return;
  const w = new Ber.Writer();
  w.startSequence();
  w.writeInt(version);
  w.writeString(comm);
  w.startSequence(0xa2);
  w.writeInt(reqId);
  w.writeInt(0);
  w.writeInt(0);
  w.startSequence();
  for (const [o, e] of out) {
    w.startSequence();
    w.writeOID(o);
    writeValue(w, e);
    w.endSequence();
  }
  w.endSequence();
  w.endSequence();
  w.endSequence();
  stat.req++; stat.inB += msg.length; stat.outB += w.buffer.length;
  sock.send(w.buffer, rinfo.port, rinfo.address);
}

const stat = { req: 0, inB: 0, outB: 0 };
if (process.env.OLT_STATS) setInterval(() => { console.log(`[fake-olt] 1 menit: ${stat.req} request, masuk ${stat.inB} B, keluar ${stat.outB} B`); stat.req = stat.inB = stat.outB = 0; }, 60000);
const sock = dgram.createSocket('udp4');
sock.on('message', (msg, rinfo) => {
  try {
    respond(msg, rinfo, sock);
  } catch (e) {
    console.error('[fake-olt]', e.message);
  }
});
sock.bind(port, '127.0.0.1');
