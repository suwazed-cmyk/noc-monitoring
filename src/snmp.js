'use strict';
const snmp = require('net-snmp');
const config = require('./config');
const secret = require('./crypto');

/** Counter64 dari net-snmp berupa Buffer big-endian -> BigInt */
function toBigInt(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'bigint') return v;
  if (Buffer.isBuffer(v)) {
    let n = 0n;
    for (const b of v) n = (n << 8n) + BigInt(b);
    return n;
  }
  const n = Number(v);
  return Number.isFinite(n) ? BigInt(Math.trunc(n)) : null;
}

function normalize(vb) {
  switch (vb.type) {
    case snmp.ObjectType.OctetString:
      return Buffer.isBuffer(vb.value) ? vb.value.toString('utf8').replace(/\0+$/, '') : String(vb.value);
    case snmp.ObjectType.Counter64:
      return toBigInt(vb.value);
    default:
      return vb.value;
  }
}

function compareOid(a, b) {
  const x = a.split('.');
  const y = b.split('.');
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === undefined) return -1;
    if (y[i] === undefined) return 1;
    const d = Number(x[i]) - Number(y[i]);
    if (d) return d;
  }
  return 0;
}

function netError(err) {
  if (/ENOTFOUND|EAI_AGAIN/.test(err.message)) return new Error(`Alamat tidak ditemukan (${err.hostname || 'host'}). Cek penulisan IP/domain.`);
  if (/EHOSTUNREACH|ENETUNREACH/.test(err.message)) return new Error('Alamat tidak bisa dijangkau dari server (cek VPN/routing).');
  return err;
}

const isTimeout =(err) => err && (err instanceof snmp.RequestTimedOutError || /timed? ?out/i.test(err.message || ''));

class SnmpClient {
  /** @param {object} r baris router dari DB */
  constructor(r, override = {}) {
    const opts = {
      port: Number(r.port) || 161,
      timeout: config.snmpTimeout,
      retries: config.snmpRetries,
      idBitsSize: 32,
      ...override,
    };
    if (String(r.snmp_version) === '3') {
      const levels = {
        noAuthNoPriv: snmp.SecurityLevel.noAuthNoPriv,
        authNoPriv: snmp.SecurityLevel.authNoPriv,
        authPriv: snmp.SecurityLevel.authPriv,
      };
      const level = levels[r.v3_level] ?? snmp.SecurityLevel.authPriv;
      const user = { name: r.v3_user || '', level };
      if (level !== snmp.SecurityLevel.noAuthNoPriv) {
        user.authProtocol = r.v3_auth_proto === 'md5' ? snmp.AuthProtocols.md5 : snmp.AuthProtocols.sha;
        user.authKey = secret.decrypt(r.v3_auth_key || '') || '';
      }
      if (level === snmp.SecurityLevel.authPriv) {
        user.privProtocol = r.v3_priv_proto === 'des' ? snmp.PrivProtocols.des : snmp.PrivProtocols.aes;
        user.privKey = secret.decrypt(r.v3_priv_key || '') || '';
      }
      this.session = snmp.createV3Session(r.host, user, { ...opts, version: snmp.Version3 });
    } else {
      this.session = snmp.createSession(r.host, secret.decrypt(r.community || '') || 'public', { ...opts, version: snmp.Version2c });
    }
    this.session.on('error', () => {});
  }

  _get(oids) {
    return new Promise((resolve, reject) => {
      this.session.get(oids, (err, vbs) => {
        if (err) return reject(err);
        const out = {};
        for (const vb of vbs) out[vb.oid] = snmp.isVarbindError(vb) ? null : normalize(vb);
        resolve(out);
      });
    });
  }

  /** GET beberapa OID -> { oid: value|null }. OID yang tidak ada bernilai null. */
  async get(oids) {
    if (!oids.length) return {};
    try {
      return await this._get(oids);
    } catch (err) {
      // gagal jaringan (alamat salah / DNS) -> jangan dianggap "OID tidak ada"
      if (!(err instanceof snmp.RequestFailedError) && !isTimeout(err)) throw netError(err);
      if (isTimeout(err) || oids.length === 1) {
        if (oids.length === 1 && !isTimeout(err)) return { [oids[0]]: null };
        throw err;
      }
      // Sebagian agen menolak seluruh request bila satu OID tidak ada -> ambil satu per satu
      const out = {};
      for (const oid of oids) {
        try {
          Object.assign(out, await this._get([oid]));
        } catch (e) {
          if (isTimeout(e)) throw e;
          if (!(e instanceof snmp.RequestFailedError)) throw netError(e);
          out[oid] = null;
        }
      }
      return out;
    }
  }

  /** GET dalam potongan kecil agar paket tidak terlalu besar */
  async getChunked(oids, size = 30) {
    const out = {};
    for (let i = 0; i < oids.length; i += size) Object.assign(out, await this.get(oids.slice(i, i + size)));
    return out;
  }

  /** WALK subtree -> [{ oid, index, value }] dengan index = sisa OID setelah base */
  walk(base, maxRepetitions = 25, raw = false) {
    return new Promise((resolve, reject) => {
      const out = [];
      let last = null;
      let settled = false;
      const finish = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        err ? reject(err) : resolve(out);
      };
      // Pengaman: walk tidak boleh lebih dari 60 detik
      const guard = setTimeout(() => finish(new Error(`Walk ${base} terlalu lama`)), 60000);
      this.session.subtree(
        base,
        maxRepetitions,
        (vbs) => {
          for (const vb of vbs) {
            // Sebagian agen membalas noSuchObject dengan OID yang sama -> hentikan agar tidak loop
            if (snmp.isVarbindError(vb) || !vb.oid.startsWith(base + '.')) return true;
            if (last !== null && compareOid(vb.oid, last) <= 0) return true;
            last = vb.oid;
            out.push({ oid: vb.oid, index: vb.oid.slice(base.length + 1), value: raw && Buffer.isBuffer(vb.value) ? vb.value : normalize(vb) });
          }
          return false;
        },
        (err) => finish(err)
      );
    });
  }

  close() {
    try {
      this.session.close();
    } catch (_) {}
  }
}

module.exports = { SnmpClient, toBigInt, isTimeout };
