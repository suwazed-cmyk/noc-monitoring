'use strict';
/* Antena Starlink tiruan (gRPC lewat HTTP/2, tanpa paket tambahan). mode: ok | outage | tolak */
const http2 = require('http2');
const vi = (n) => { n = BigInt(n); const o = []; while (n > 127n) { o.push(Number(n & 127n) | 128); n >>= 7n; } o.push(Number(n)); return Buffer.from(o); };
const len = (f, b) => Buffer.concat([vi(f * 8 + 2), vi(b.length), b]);
const str = (f, s) => len(f, Buffer.from(s));
const int = (f, n) => Buffer.concat([vi(f * 8), vi(n)]);
const flt = (f, x) => { const b = Buffer.alloc(4); b.writeFloatLE(x); return Buffer.concat([vi(f * 8 + 5), b]); };
const floats = (f, a) => { const b = Buffer.alloc(a.length * 4); a.forEach((x, i) => b.writeFloatLE(x, i * 4)); return len(f, b); };
const msg = (...p) => Buffer.concat(p);

function start(port = 0, st = { mode: 'ok', boot: Date.now() - 86400000, reboots: 0, alert: false }) {
  const N = 900, cur = () => Math.floor((Date.now() - st.boot) / 1000);
  const gps = (ms) => BigInt(Math.round(ms - (315964800 - 18) * 1000)) * 1000000n;
  const putus = Date.now() - 500000;
  const ans = {
    1004: () => len(2004, msg(len(1, msg(str(1, 'ut-uji-0001'), str(2, 'rev4_uji'), str(3, '2026.12.uji'), int(8, 50))), len(2, int(1, cur())),
      flt(1003, 0), len(1004, msg(flt(1, 0.0125), flt(4, 5000))), len(1005, msg(int(23, 1), ...(st.alert ? [int(18, 1)] : []))), flt(1007, 80e6), flt(1008, 4e6), flt(1009, 25),
      ...(st.mode === 'outage' ? [len(1014, msg(int(1, 6), int(2, gps(Date.now()))))] : []), len(1015, msg(int(1, 1), int(2, 19))), int(1016, 1000), int(1018, 1), int(1021, 1), int(1024, 1),
      len(1027, msg(flt(3, 10.9), flt(4, -105), flt(5, 79))))),
    1007: () => {
      const n = cur(), k = (fn) => { const a = new Array(N); for (let i = n - N; i < n; i++) a[i % N] = fn(i); return a; };
      return len(2006, msg(int(1, n), floats(1001, k((i) => (i % 300 < 3 ? 1 : 0))), floats(1002, k((i) => 25 + (i % 7))), floats(1003, k((i) => 8e6 * (8 + 2 * Math.sin(i / 60)))), floats(1004, k(() => 8e5)),
        len(1009, msg(int(1, 6), int(2, gps(putus)), int(3, 12000000000n))), floats(1010, k((i) => 40 + 8 * Math.sin(i / 90)))));
    },
    2008: () => {
      const a = [], n = 123;
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const d = Math.hypot(x - 57, y - 62), celah = y > 47 && y < 59;
        a.push(d > 43 + (x * 7 + y * 3) % 3 || celah ? -1 : st.halang && ((x < 34 && y > 66 && d > 26) || (x === 70 && y === 80)) ? 0 : 1);
      }
      return len(2008, msg(int(1, n), int(2, n), floats(3, a)));
    },
    1001: () => { if (st.mode === 'tolak') return null; st.reboots++; return len(1001, Buffer.alloc(0)); },
  };
  const srv = http2.createServer();
  const sess = new Set();
  srv.on('session', (s) => { sess.add(s); s.on('close', () => sess.delete(s)); s.on('error', () => {}); });
  srv.on('stream', (s) => {
    const p = [];
    s.on('error', () => {});
    s.on('data', (d) => p.push(d));
    s.on('end', () => {
      const b = Buffer.concat(p).subarray(5);
      const f = ((b[0] & 127) | (b[1] << 7)) >> 3;
      if (st.diam?.includes(f)) return; // tidak dijawab sama sekali
      const out = ans[f]?.();
      if (!out) { s.respond({ ':status': 200, 'content-type': 'application/grpc', 'grpc-status': '7' }, { endStream: true }); return; }
      const h = Buffer.alloc(5); h.writeUInt32BE(out.length, 1);
      s.respond({ ':status': 200, 'content-type': 'application/grpc' }, { waitForTrailers: true });
      s.on('wantTrailers', () => s.sendTrailers({ 'grpc-status': '0' }));
      s.end(Buffer.concat([h, out]));
    });
  });
  return new Promise((r) => srv.listen(port, '127.0.0.1', () => r({ port: srv.address().port, st, stop: () => new Promise((d) => { for (const s of sess) s.destroy(); srv.close(d); }) })));
}
module.exports = { start };
if (require.main === module) start(Number(process.argv[2]) || 9200).then((s) => console.log('antena tiruan di port', s.port));
