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
    out[part.slice(0, j).trim()] = decodeURIComponent(part.slice(j + 1).trim());
  }
  return out;
}

function checkPassword(input) {
  return settings.verifyPassword(input);
}

// Batasi percobaan login: 10 gagal -> kunci 15 menit per IP
const attempts = new Map();
function loginAllowed(ip) {
  const a = attempts.get(ip);
  return !(a && a.lockedUntil > Date.now());
}
function loginFailed(ip) {
  const a = attempts.get(ip) || { count: 0, lockedUntil: 0 };
  a.count++;
  if (a.count >= 10) {
    a.lockedUntil = Date.now() + 15 * 60 * 1000;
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

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0`);
}

module.exports = {
  COOKIE,
  verifyToken,
  parseCookies,
  checkPassword,
  loginAllowed,
  loginFailed,
  loginOk,
  requireAuth,
  setSessionCookie,
  clearSessionCookie,
};
