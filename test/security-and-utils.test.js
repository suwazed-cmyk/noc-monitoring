'use strict';
/* Uji unit untuk keamanan & utilitas (ping/validHost, crypto, auth cookie/rate-limit, OLT helpers). */
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { isValidHost, ping } = require('../src/ping');
const secret = require('../src/crypto');

(async () => {
  /* ---- 1. Validasi host & proteksi flag injection ---- */
  assert.strictEqual(isValidHost('10.10.0.1'), true);
  assert.strictEqual(isValidHost('203.0.113.50'), true);
  assert.strictEqual(isValidHost('2001:db8::1'), true);
  assert.strictEqual(isValidHost('::1'), true);
  assert.strictEqual(isValidHost('router-1.noc.example.com'), true);
  assert.strictEqual(isValidHost('localhost'), true);

  assert.strictEqual(isValidHost(''), false);
  assert.strictEqual(isValidHost('-f'), false, 'flag diawali tanda hubung harus ditolak');
  assert.strictEqual(isValidHost('-c 1 127.0.0.1'), false);
  assert.strictEqual(isValidHost('999.1.1.1'), false);
  assert.strictEqual(isValidHost(':'), false, 'colon tunggal bukan IPv6 sah');
  assert.strictEqual(isValidHost(':::'), false, 'tiga colon bukan IPv6 sah');
  assert.strictEqual(isValidHost('router..local'), false);
  assert.strictEqual(isValidHost('host;rm -rf /'), false);

  const badPing = await ping('-f');
  assert.strictEqual(badPing.error, 'host tidak valid');
  assert.strictEqual(badPing.recv, 0);

  /* ---- 2. Enkripsi opsional AES-256-GCM ---- */
  const origKey = process.env.DATA_ENCRYPTION_KEY;
  try {
    delete process.env.DATA_ENCRYPTION_KEY;
    assert.strictEqual(secret.isEnabled(), false);
    assert.strictEqual(secret.encrypt('public'), 'public');
    assert.strictEqual(secret.decrypt('public'), 'public');

    process.env.DATA_ENCRYPTION_KEY = 'rahasia-uji-unit-32-karakter-kuat';
    assert.strictEqual(secret.isEnabled(), true);
    const enc = secret.encrypt('komunitas-rahasia');
    assert.ok(enc.startsWith(secret.PREFIX));
    assert.notStrictEqual(enc, 'komunitas-rahasia');
    // idempoten bila dipanggil ulang pada nilai yang sudah terenkripsi
    assert.strictEqual(secret.encrypt(enc), enc);
    assert.strictEqual(secret.decrypt(enc), 'komunitas-rahasia');
    // data lama (plaintext) tetap terbaca mulus
    assert.strictEqual(secret.decrypt('public'), 'public');
  } finally {
    if (origKey === undefined) delete process.env.DATA_ENCRYPTION_KEY;
    else process.env.DATA_ENCRYPTION_KEY = origKey;
  }

  /* ---- 3. Uji modul berbasis SQLite (bila better-sqlite3 cocok dengan versi Node aktif) ---- */
  let hasSqlite = false;
  try {
    const D = require('better-sqlite3');
    const mem = new D(':memory:');
    mem.close();
    hasSqlite = true;
  } catch (_) {}

  if (hasSqlite) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'noc-mon-test-'));
    process.env.DB_PATH = path.join(tmpDir, 'test.db');
    try {
      const auth = require('../src/auth');
      const settings = require('../src/settings');
      const notify = require('../src/notify');
      const { decodeSn, parseOnuName } = require('../src/olt');

      // parseCookies tahan malformed percent-encoding
      const parsed = auth.parseCookies('bad=%E0%A4%A; msm_session=abc%20123; empty=');
      assert.strictEqual(parsed.bad, '%E0%A4%A');
      assert.strictEqual(parsed.msm_session, 'abc 123');
      assert.strictEqual(parsed.empty, '');

      // clearSessionCookie mendukung (req, res) dengan Secure dan (res) lama
      let header = '';
      const fakeRes = { setHeader: (k, v) => { if (k === 'Set-Cookie') header = v; } };
      auth.clearSessionCookie({ secure: true }, fakeRes);
      assert.ok(header.includes('; Secure'));
      auth.clearSessionCookie(fakeRes);
      assert.ok(!header.includes('; Secure'));

      // rate limiter & pruneAttempts
      const ip = '198.51.100.77';
      auth.loginOk(ip);
      for (let i = 0; i < 10; i++) auth.loginFailed(ip);
      assert.strictEqual(auth.loginAllowed(ip), false);
      auth.pruneAttempts(Date.now() + 20 * 60 * 1000);
      assert.strictEqual(auth._attempts.has(ip), false);
      assert.strictEqual(auth.loginAllowed(ip), true);

      // password hash & epoch
      settings.setPassword('password-uji-123');
      assert.strictEqual(settings.verifyPassword('password-uji-123'), true);
      assert.strictEqual(settings.verifyPassword('salah'), false);

      // OLT helpers
      assert.strictEqual(decodeSn(Buffer.from('46485454c13868f0', 'hex')), 'FHTTC13868F0');
      assert.deepStrictEqual(parseOnuName('gpon 0/0/1 onu 2 PELANGGAN-A'), { port: 'gpon 0/0/1', no: 2, desc: 'PELANGGAN-A' });

      // Telegram escaping HTML
      const msg = notify.format({ kind: 'router_down', name: '<b>R1</b>', host: '10.0.0.1', error: '<timeout>' });
      assert.ok(msg.includes('&lt;b&gt;R1&lt;/b&gt;'));
      assert.ok(msg.includes('&lt;timeout&gt;'));

      require('../src/db').close();
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }

  console.log(`Semua uji keamanan & utilitas lulus ✔${hasSqlite ? ' (termasuk DB)' : ' (tanpa DB/node_modules)'}`);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
