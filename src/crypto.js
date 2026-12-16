'use strict';
/**
 * Enkripsi opsional untuk rahasia di SQLite (community SNMP, password v3, token Telegram).
 * Aktif hanya bila DATA_ENCRYPTION_KEY diisi di .env; data lama (plaintext) tetap terbaca mulus.
 */
const crypto = require('crypto');

const PREFIX = 'enc:v1:';
let warnedNoKey = false;

function getKey() {
  const raw = (process.env.DATA_ENCRYPTION_KEY || '').trim();
  if (!raw) return null;
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

function isEnabled() {
  return !!getKey();
}

function encrypt(value) {
  if (value === null || value === undefined || value === '') return value;
  const str = String(value);
  if (str.startsWith(PREFIX)) return str;
  const key = getKey();
  if (!key) return str;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([cipher.update(str, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${ct.toString('base64url')}`;
}

function decrypt(value) {
  if (typeof value !== 'string' || !value.startsWith(PREFIX)) return value;
  const key = getKey();
  if (!key) {
    if (!warnedNoKey) {
      warnedNoKey = true;
      console.error('[crypto] Data terenkripsi ditemukan, tetapi DATA_ENCRYPTION_KEY belum diatur di .env');
    }
    return '';
  }
  try {
    const [ivB64, tagB64, ctB64] = value.slice(PREFIX.length).split('.');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64url'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64url'));
    return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64url')), decipher.final()]).toString('utf8');
  } catch (e) {
    console.error('[crypto] Gagal mendekripsi data rahasia (cek DATA_ENCRYPTION_KEY):', e.message);
    return '';
  }
}

module.exports = { PREFIX, isEnabled, encrypt, decrypt };
