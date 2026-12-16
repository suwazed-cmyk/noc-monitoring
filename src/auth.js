'use strict';
const crypto = require('crypto');
const config = require('./config');
const settings = require('./settings');

const COOKIE = 'msm_session';

const sign = (data) => crypto.createHmac('sha256', config.sessionSecret).update(data).digest('base64url');

function createToken() {
  const exp = Date.now() + config.sessionHours * 3600 * 1000;
  const payload = `${exp}.${settings.sessionEpoch()}.${crypto.randomBytes(8).toString('hex')}`;
  return `${payload}.${sign(payload)}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return false;
  const i = token.lastIndexOf('.');
  if (i < 0) return false;
  const payload = token.slice(0, i);
  const sig = Buffer.from(token.slice(i + 1));
  const expect = Buffer.from(sign(payload));
  if (sig.length !== expect.length || !crypto.timingSafeEqual(sig, expect)) return false;
  const [exp, epoch] = payload.split('.');
  return Number(exp) > Date.now() && epoch === settings.sessionEpoch();
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const j = part.indexOf('=');
    if (j < 0) continue;
    const k = part.slice(0, j).trim();
    const raw = part.slice(j + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(raw);
    } catch (_) {
      out[k] = raw;
    }
  }
  return out;
}

function checkPassword(input) {
  return settings.verifyPassword(input);
}

// Batasi percobaan login: 10 gagal -> kunci 15 menit per IP (dengan pembersihan TTL & batas memori)
const LOCK_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS_MAP = 5000;
const attempts = new Map();

function pruneAttempts(nowMs = Date.now()) {
  for (const [ip, a] of attempts) {
    const expiredLock = a.lockedUntil && a.lockedUntil <= nowMs;
    const staleIdle = !a.lockedUntil && nowMs - (a.lastFail || 0) > LOCK_MS;
    if (expiredLock || staleIdle) attempts.delete(ip);
  }
  while (attempts.size > MAX_ATTEMPTS_MAP) {
    const oldest = attempts.keys().next().value;
    attempts.delete(oldest);
  }
}

function loginAllowed(ip) {
  const nowMs = Date.now();
  const a = attempts.get(ip);
  if (!a) return true;
  if (a.lockedUntil > nowMs) return false;
  if (a.lockedUntil && a.lockedUntil <= nowMs) attempts.delete(ip);
  return true;
}

function loginFailed(ip) {
  const nowMs = Date.now();
  if (attempts.size >= MAX_ATTEMPTS_MAP) pruneAttempts(nowMs);
  let a = attempts.get(ip);
  if (!a || (a.lastFail && nowMs - a.lastFail > LOCK_MS && a.lockedUntil <= nowMs)) {
    a = { count: 0, lockedUntil: 0, lastFail: nowMs };
  }
  a.count++;
  a.lastFail = nowMs;
  if (a.count >= 10) {
    a.lockedUntil = nowMs + LOCK_MS;
    a.count = 0;
  }
  attempts.set(ip, a);
}

function loginOk(ip) {
  attempts.delete(ip);
}

function requireAuth(req, res, next) {
  if (verifyToken(parseCookies(req.headers.cookie)[COOKIE])) return next();
  res.status(401).json({ error: 'Belum login' });
}

function setSessionCookie(req, res) {
  const secure = req.secure ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${createToken()}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${config.sessionHours * 3600}${secure}`
  );
}

function clearSessionCookie(req, res) {
  // Kompatibel bila dipanggil dengan 1 argumen (res) atau 2 argumen (req, res)
  if (!res) {
    res = req;
    req = null;
  }
  const secure = req && req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure}`);
}

module.exports = {
  COOKIE,
  verifyToken,
  parseCookies,
  checkPassword,
  loginAllowed,
  loginFailed,
  loginOk,
  pruneAttempts,
  _attempts: attempts,
  requireAuth,
  setSessionCookie,
  clearSessionCookie,
};
