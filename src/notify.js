'use strict';
/**
 * Notifikasi Telegram: kirim ke chat pribadi, grup, atau topik tertentu di grup (forum).
 * Jenis kejadian yang dikirim bisa dipilih dari halaman Pengaturan.
 */
const settings = require('./settings');

const EVENTS = {
  router_down: { label: 'Router offline', group: 'Router', def: true },
  router_up: { label: 'Router online kembali', group: 'Router', def: true },
  wan_change: { label: 'WAN berpindah interface', group: 'Router', def: true },
  olt_down: { label: 'OLT offline', group: 'OLT', def: true },
  olt_up: { label: 'OLT online kembali', group: 'OLT', def: true },
  onu_mass: { label: 'Banyak ONU putus bersamaan', group: 'ONU', def: true },
  onu_down: { label: 'ONU putus (satu per satu)', group: 'ONU', def: false },
  onu_up: { label: 'ONU tersambung kembali', group: 'ONU', def: false },
  onu_weak: { label: 'Redaman ONU memburuk', group: 'ONU', def: true },
};

const DEFAULT = {
  enabled: false,
  token: '',
  chatId: '',
  threadId: '',
  massMin: 5,
  baseUrl: '',
  lang: 'id',
  events: Object.fromEntries(Object.entries(EVENTS).map(([k, v]) => [k, v.def])),
};

let cfg = load();
const status = { lastOk: null, lastError: null, lastErrorAt: null, sent: 0 };
const queue = [];
let sending = false;

function load() {
  const c = { ...DEFAULT, ...settings.getJson('notify', {}) };
  c.events = { ...DEFAULT.events, ...(c.events || {}) };
  return c;
}

/** konfigurasi untuk halaman Pengaturan (token disamarkan) */
function publicConfig() {
  const t = cfg.token || '';
  return {
    ...cfg,
    token: '',
    tokenSet: !!t,
    tokenHint: t ? `${t.slice(0, 6)}…${t.slice(-4)}` : '',
    eventList: EVENTS,
    status,
  };
}

function update(body) {
  const b = body || {};
  const next = { ...cfg };
  next.enabled = !!b.enabled;
  if (typeof b.token === 'string' && b.token.trim()) next.token = b.token.trim();
  if (b.clearToken) next.token = '';
  next.chatId = String(b.chatId ?? '').trim();
  next.threadId = String(b.threadId ?? '').trim();
  next.baseUrl = String(b.baseUrl ?? '').trim().replace(/\/+$/, '');
  const m = parseInt(b.massMin, 10);
  next.massMin = Number.isFinite(m) && m >= 2 && m <= 500 ? m : DEFAULT.massMin;
  next.lang = b.lang === 'en' ? 'en' : 'id';
  next.events = Object.fromEntries(Object.keys(EVENTS).map((k) => [k, !!b.events?.[k]]));
  if (next.token && !/^\d+:[\w-]{20,}$/.test(next.token)) return { error: 'Format token bot tidak valid (contoh: 123456789:AAE…)' };
  if (next.chatId && !/^-?\d+$/.test(next.chatId) && !/^@\w{4,}$/.test(next.chatId)) return { error: 'Chat ID harus angka (grup diawali -100…) atau @namakanal' };
  if (next.threadId && !/^\d+$/.test(next.threadId)) return { error: 'ID topik harus angka' };
  if (next.baseUrl && !/^https?:\/\/[^\s]+$/i.test(next.baseUrl)) return { error: 'Alamat dashboard harus diawali http:// atau https://' };
  if (next.enabled && (!next.token || !next.chatId)) return { error: 'Isi token bot dan chat ID sebelum mengaktifkan notifikasi' };
  cfg = next;
  settings.setJson('notify', cfg);
  return { ok: true };
}

// teks pesan Telegram (bahasa dipilih di Pengaturan > Notifikasi)
const MSG = {
  en: {
    'Router offline': 'Router offline', 'Router online kembali': 'Router back online', 'Offline selama': 'Offline for', 'WAN berpindah': 'WAN changed',
    'OLT offline': 'OLT offline', 'OLT online kembali': 'OLT back online', 'ONU putus bersamaan': 'ONUs down at once', 'Penyebab': 'Cause',
    'ONU putus': 'ONU down', 'ONU tersambung kembali': 'ONU reconnected', 'Redaman ONU memburuk': 'ONU signal degraded', 'tidak diketahui': 'unknown',
    'lainnya': 'other', 'dan': 'and', 'lainnya2': 'more', 'Buka di dashboard': 'Open in dashboard',
    'Tes notifikasi NOC Monitoring': 'NOC Monitoring test notification', 'Notifikasi akan dikirim ke chat': 'Notifications will be sent to this chat',
    ' / topik': ' / topic', ' ini.': '.',
    'dying gasp (listrik padam)': 'dying gasp (power loss)', 'LOS (kabel/optik putus)': 'LOS (fiber/cable cut)', 'reboot': 'reboot',
  },
};
const L = (s) => (cfg.lang === 'en' && MSG.en[s]) || s;

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function dur(sec) {
  if (sec === null || sec === undefined || !isFinite(sec)) return '';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  const p = (n) => String(n).padStart(2, '0');
  return `${d}d ${p(h)}:${p(m)}:${p(s)}`;
}
const time = () => new Date().toLocaleString(cfg.lang === 'en' ? 'en-GB' : 'id-ID', { hour12: false });
const link = (path) => (cfg.baseUrl ? `\n<a href="${esc(cfg.baseUrl + path)}">${L('Buka di dashboard')}</a>` : '');
const list = (onus, fn, max = 15) => {
  const rows = onus.slice(0, max).map(fn);
  if (onus.length > max) rows.push(cfg.lang === 'en' ? `… and ${onus.length - max} more` : `… dan ${onus.length - max} lainnya`);
  return rows.join('\n');
};
const CAUSE = { 'dying-gasp': 'dying gasp (listrik padam)', los: 'LOS (kabel/optik putus)', reboot: 'reboot' };

/** ubah kejadian menjadi pesan; null bila jenisnya tidak dipilih */
function format(e) {
  const on = (k) => cfg.events[k];
  switch (e.kind) {
    case 'router_down':
      return on('router_down') && `🔴 <b>${L('Router offline')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})\n${esc(e.error || '')}\n🕒 ${time()}${link(`/#/router/${e.id}`)}`;
    case 'router_up':
      return on('router_up') && `🟢 <b>${L('Router online kembali')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})${e.downFor ? `\n${L('Offline selama')} ${dur(e.downFor)}` : ''}\n🕒 ${time()}${link(`/#/router/${e.id}`)}`;
    case 'wan_change':
      return on('wan_change') && `🔄 <b>${L('WAN berpindah')}</b>\n<b>${esc(e.name)}</b>: ${esc(e.from)} → <b>${esc(e.to)}</b>\n🕒 ${time()}${link(`/#/router/${e.id}`)}`;
    case 'olt_down':
      return on('olt_down') && `🔴 <b>${L('OLT offline')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})\n${esc(e.error || '')}\n🕒 ${time()}${link(`/#/olt/${e.id}`)}`;
    case 'olt_up':
      return on('olt_up') && `🟢 <b>${L('OLT online kembali')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})${e.downFor ? `\n${L('Offline selama')} ${dur(e.downFor)}` : ''}\n🕒 ${time()}${link(`/#/olt/${e.id}`)}`;
    case 'onu_down': {
      const mass = e.onus.length >= cfg.massMin;
      if (mass && on('onu_mass')) {
        const causes = {};
        for (const o of e.onus) causes[o.cause || 'lainnya'] = (causes[o.cause || 'lainnya'] || 0) + 1;
        const ringkas = Object.entries(causes).map(([c, n]) => `${n}× ${L(CAUSE[c] || c)}`).join(', ');
        return `🚨 <b>${e.onus.length} ${L('ONU putus bersamaan')}</b>\nOLT <b>${esc(e.name)}</b>\n${L('Penyebab')}: ${esc(ringkas)}\n${list(e.onus, (o) => `• ${esc(o.name)}`)}\n🕒 ${time()}${link(`/#/olt/${e.id}/running`)}`;
      }
      if (!on('onu_down')) return null;
      return `🟠 <b>${L('ONU putus')}</b> · OLT ${esc(e.name)}\n${list(e.onus, (o) => `• <b>${esc(o.name)}</b>: ${esc(L(CAUSE[o.cause] || '') || o.cause || L('tidak diketahui'))}`)}\n🕒 ${time()}${link(`/#/olt/${e.id}/running`)}`;
    }
    case 'onu_up':
      return on('onu_up') && `🟢 <b>${L('ONU tersambung kembali')}</b> · OLT ${esc(e.name)}\n${list(e.onus, (o) => `• ${esc(o.name)}`)}\n🕒 ${time()}`;
    case 'onu_weak':
      return on('onu_weak') && `🟡 <b>${L('Redaman ONU memburuk')}</b> (≤ ${e.limit} dBm) · OLT ${esc(e.name)}\n${list(e.onus, (o) => `• <b>${esc(o.name)}</b>: ${o.rx.toFixed(2)} dBm`)}\n🕒 ${time()}${link(`/#/olt/${e.id}/optical`)}`;
    default:
      return null;
  }
}

async function sendRaw(text, c = cfg) {
  const body = { chat_id: c.chatId, text, parse_mode: 'HTML', disable_web_page_preview: true };
  if (c.threadId) body.message_thread_id = Number(c.threadId);
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 15000);
  try {
    const res = await fetch(`https://api.telegram.org/bot${c.token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      const err = new Error(data.description || `HTTP ${res.status}`);
      err.retryAfter = data.parameters?.retry_after;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

async function pump() {
  if (sending) return;
  sending = true;
  while (queue.length) {
    const text = queue[0];
    try {
      await sendRaw(text);
      queue.shift();
      status.lastOk = Date.now();
      status.sent++;
    } catch (e) {
      status.lastError = e.message;
      status.lastErrorAt = Date.now();
      console.error('[telegram]', e.message);
      if (e.retryAfter) await new Promise((r) => setTimeout(r, e.retryAfter * 1000));
      else queue.shift(); // kesalahan lain (token/chat salah): buang supaya antrean tidak macet
    }
    await new Promise((r) => setTimeout(r, 1100)); // batas Telegram ±1 pesan/detik per chat
  }
  sending = false;
}

function handle(e) {
  if (!cfg.enabled || !cfg.token || !cfg.chatId) return;
  const text = format(e);
  if (!text) return;
  if (queue.length > 50) queue.splice(0, queue.length - 50); // jangan menumpuk saat Telegram tak terjangkau
  queue.push(text);
  pump();
}

/** kirim pesan uji memakai isian form (sebelum disimpan) atau konfigurasi tersimpan */
async function test(body) {
  const c = { ...cfg };
  if (typeof body?.token === 'string' && body.token.trim()) c.token = body.token.trim();
  if (body?.chatId !== undefined) c.chatId = String(body.chatId).trim();
  if (body?.threadId !== undefined) c.threadId = String(body.threadId).trim();
  if (!c.token || !c.chatId) throw new Error('Isi token bot dan chat ID terlebih dahulu');
  const en = (body?.lang ?? cfg.lang) === 'en';
  const msg = en
    ? `✅ <b>NOC Monitoring test notification</b>\nNotifications will be sent to this chat${c.threadId ? ' / topic' : ''}.`
    : `✅ <b>Tes notifikasi NOC Monitoring</b>\nNotifikasi akan dikirim ke chat${c.threadId ? ' / topik' : ''} ini.`;
  await sendRaw(`${msg}\n🕒 ${new Date().toLocaleString(en ? 'en-GB' : 'id-ID', { hour12: false })}`, c);
}

/** sambungkan ke poller router & OLT */
function attach(...emitters) {
  for (const em of emitters) em.on('event', (e) => {
    try { handle(e); } catch (err) { console.error('[notify]', err.message); }
  });
}

function setBaseUrl(url) {
  cfg = { ...cfg, baseUrl: String(url).replace(/\/+$/, '') };
  settings.setJson('notify', cfg);
}

module.exports = { setBaseUrl, attach, publicConfig, update, test, format, EVENTS, _cfg: () => cfg };
