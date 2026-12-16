'use strict';
/**
 * Ping ICMP dari server ke router memakai perintah `ping` bawaan sistem
 * (Windows & Linux, tanpa hak root). Hasil: rata-rata latensi (ms) & packet loss (%).
 */
const { execFile } = require('child_process');
const net = require('net');

const isWin = process.platform === 'win32';
const HOST_LABEL = /^[a-zA-Z0-9]([a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?$/;

/** Validasi IPv4, IPv6, atau hostname yang aman (tidak diawali '-' agar bebas flag injection) */
function isValidHost(host) {
  if (!host || typeof host !== 'string' || host.length > 253) return false;
  if (net.isIP(host)) return true;
  if (host.includes(':') || /^[\d.]+$/.test(host)) return false;
  return host.split('.').every((l) => HOST_LABEL.test(l));
}

function ping(host, count = 3, timeoutMs = 1000) {
  return new Promise((resolve) => {
    if (!isValidHost(host)) return resolve({ ms: null, loss: 100, sent: count, recv: 0, error: 'host tidak valid' });
    const args = isWin
      ? ['-n', String(count), '-w', String(timeoutMs), host]
      : ['-n', '-c', String(count), '-i', '0.2', '-W', String(Math.max(1, Math.ceil(timeoutMs / 1000))), '--', host];
    execFile('ping', args, { timeout: count * timeoutMs + 3000, windowsHide: true }, (err, stdout) => {
      const out = String(stdout || '');
      // Baris balasan selalu memuat "ttl=" (semua bahasa Windows & Linux)
      const times = [];
      for (const line of out.split(/\r?\n/)) {
        if (!/ttl[=\s]/i.test(line)) continue;
        const m = line.match(/[=<]\s*([\d]+(?:[.,]\d+)?)\s*ms/i);
        times.push(m ? parseFloat(m[1].replace(',', '.')) : 0.5);
      }
      const recv = Math.min(times.length, count);
      const loss = Math.round(((count - recv) / count) * 100);
      const ms = recv ? Math.round((times.reduce((a, b) => a + b, 0) / times.length) * 100) / 100 : null;
      if (!recv && err && err.code === 'ENOENT') {
        return resolve({ ms: null, loss: null, sent: count, recv: 0, error: 'perintah ping tidak ditemukan di server' });
      }
      resolve({ ms, loss, sent: count, recv });
    });
  });
}

/**
 * "Ping" lewat SNMP: ukur waktu balasan GET sysUpTime (UDP 161), tanpa ICMP.
 * Termasuk waktu proses agen SNMP router (biasanya < 2 ms).
 */
async function snmpPing(client, count = 3) {
  const times = [];
  for (let i = 0; i < count; i++) {
    const t0 = process.hrtime.bigint();
    try {
      const r = await client.get(['1.3.6.1.2.1.1.3.0']);
      if (r['1.3.6.1.2.1.1.3.0'] !== null && r['1.3.6.1.2.1.1.3.0'] !== undefined) {
        times.push(Number(process.hrtime.bigint() - t0) / 1e6);
      }
    } catch (_) {}
    if (i < count - 1) await new Promise((res) => setTimeout(res, 150));
  }
  const recv = times.length;
  return {
    ms: recv ? Math.round((times.reduce((a, b) => a + b, 0) / recv) * 100) / 100 : null,
    loss: Math.round(((count - recv) / count) * 100),
    sent: count,
    recv,
  };
}

module.exports = { ping, snmpPing, isValidHost };
