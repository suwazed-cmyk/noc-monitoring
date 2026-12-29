'use strict';
/**
 * Notifikasi Telegram: kirim ke chat pribadi, grup, atau topik tertentu di grup (forum).
 * Jenis kejadian yang dikirim bisa dipilih dari halaman Pengaturan.
 */
const settings = require('./settings');
const secret = require('./crypto');

const EVENTS = {
  router_down: { label: 'Router offline', group: 'Router', def: true },
  router_up: { label: 'Router online kembali', group: 'Router', def: true },
  wan_change: { label: 'WAN berpindah interface', group: 'Router', def: true },
  olt_down: { label: 'OLT offline', group: 'OLT', def: true },
  olt_up: { label: 'OLT online kembali', group: 'OLT', def: true },
  starlink_down: { label: 'Starlink offline / putus', group: 'Starlink', def: true },
  starlink_up: { label: 'Starlink tersambung kembali', group: 'Starlink', def: true },
  starlink_alert: { label: 'Peringatan antena Starlink', group: 'Starlink', def: true },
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
  lang: 'id',
  events: Object.fromEntries(Object.entries(EVENTS).map(([k, v]) => [k, v.def])),
};

let cfg = load();
const status = { lastOk: null, lastError: null, lastErrorAt: null, sent: 0 };

// Antrean pesan disimpan di database: tidak hilang saat internet server putus atau aplikasi dimulai ulang.
const QUEUE_KEY = 'notify_queue';
const QUEUE_MAX = 100; // pesan tertua dibuang bila lebih
const QUEUE_AGE = 24 * 3600 * 1000; // pesan lebih tua dari sehari tidak berguna lagi
let queue = loadQueue();
let sending = false;
let wake = null; // memutus jeda tunggu (mis. setelah pengaturan diperbaiki)

function loadQueue() {
  const rows = settings.getJson(QUEUE_KEY, []);
  return Array.isArray(rows) ? rows.filter((m) => m && typeof m.text === 'string' && Date.now() - m.at < QUEUE_AGE) : [];
}
function saveQueue() {
  try { settings.setJson(QUEUE_KEY, queue); } catch (e) { console.error('[telegram] antrean:', e.message); }
}

function load() {
  const c = { ...DEFAULT, ...settings.getJson('notify', {}) };
  delete c.baseUrl; // tautan dashboard di pesan sudah tidak dipakai
  if (c.token) c.token = secret.decrypt(c.token);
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
    status: { ...status, pending: queue.length },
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
  const m = parseInt(b.massMin, 10);
  next.massMin = Number.isFinite(m) && m >= 2 && m <= 500 ? m : DEFAULT.massMin;
  next.lang = b.lang === 'en' ? 'en' : 'id';
  next.events = Object.fromEntries(Object.keys(EVENTS).map((k) => [k, !!b.events?.[k]]));
  if (next.token && !/^\d+:[\w-]{20,}$/.test(next.token)) return { error: 'Format token bot tidak valid (contoh: 123456789:AAE…)' };
  if (next.chatId && !/^-?\d+$/.test(next.chatId) && !/^@\w{4,}$/.test(next.chatId)) return { error: 'Chat ID harus angka (grup diawali -100…) atau @namakanal' };
  if (next.threadId && !/^\d+$/.test(next.threadId)) return { error: 'ID topik harus angka' };
  if (next.enabled && (!next.token || !next.chatId)) return { error: 'Isi token bot dan chat ID sebelum mengaktifkan notifikasi' };
  cfg = next;
  settings.setJson('notify', { ...cfg, token: cfg.token ? secret.encrypt(cfg.token) : '' });
  if (!ready() && queue.length) { queue = []; saveQueue(); } // dimatikan: jangan kirim pesan basi nanti
  wake?.();
  pump();
  return { ok: true };
}

const ready = () => !!(cfg.enabled && cfg.token && cfg.chatId);

// teks pesan Telegram (bahasa dipilih di Pengaturan > Notifikasi)
const MSG = {
  en: {
    'Router offline': 'Router offline', 'Router online kembali': 'Router back online', 'Offline selama': 'Offline for', 'WAN berpindah': 'WAN changed',
    'OLT offline': 'OLT offline', 'OLT online kembali': 'OLT back online', 'ONU putus bersamaan': 'ONUs down at once', 'Penyebab': 'Cause',
    'ONU putus': 'ONU down', 'ONU tersambung kembali': 'ONU reconnected', 'Redaman ONU memburuk': 'ONU signal degraded', 'tidak diketahui': 'unknown',
    'lainnya': 'other', 'dan': 'and', 'lainnya2': 'more',
    'Tes notifikasi NOC Monitoring': 'NOC Monitoring test notification', 'Notifikasi akan dikirim ke chat': 'Notifications will be sent to this chat',
    ' / topik': ' / topic', ' ini.': '.',
    'Starlink offline': 'Starlink offline', 'Starlink online kembali': 'Starlink back online', 'Starlink putus dari satelit': 'Starlink lost satellite connection',
    'Starlink tersambung kembali': 'Starlink reconnected', 'Peringatan antena Starlink': 'Starlink dish alert', 'Putus selama': 'Down for',
    'dying gasp (listrik padam)': 'dying gasp (power loss)', 'LOS (kabel/optik putus)': 'LOS (fiber/cable cut)', 'reboot': 'reboot',
  },
};
const L = (s) => (cfg.lang === 'en' && MSG.en[s]) || s;

const p2 = (n) => String(n).padStart(2, '0');
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
function dur(sec) {
  if (sec === null || sec === undefined || !isFinite(sec)) return '';
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60), s = Math.floor(sec % 60);
  return `${d ? `${d}d ` : ''}${p2(h)}:${p2(m)}:${p2(s)}`;
}
// sama dengan tampilan dashboard: "26/12/2026 17:07:56"
const time = (ts) => {
  const d = ts ? new Date(ts * 1000) : new Date();
  return `${p2(d.getDate())}/${p2(d.getMonth() + 1)}/${d.getFullYear()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;
};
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
      return on('router_down') && `🔴 <b>${L('Router offline')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})\n${esc(e.error || '')}\n🕒 ${time()}`;
    case 'router_up':
      return on('router_up') && `🟢 <b>${L('Router online kembali')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})${e.downFor ? `\n${L('Offline selama')} ${dur(e.downFor)}` : ''}\n🕒 ${time()}`;
    case 'wan_change':
      return on('wan_change') && `🔄 <b>${L('WAN berpindah')}</b>\n<b>${esc(e.name)}</b>: ${esc(e.from)} → <b>${esc(e.to)}</b>\n🕒 ${time()}`;
    case 'olt_down':
      return on('olt_down') && `🔴 <b>${L('OLT offline')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})\n${esc(e.error || '')}\n🕒 ${time()}`;
    case 'olt_up':
      return on('olt_up') && `🟢 <b>${L('OLT online kembali')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})${e.downFor ? `\n${L('Offline selama')} ${dur(e.downFor)}` : ''}\n🕒 ${time()}`;
    case 'starlink_down':
      return on('starlink_down') && `🔴 <b>${L('Starlink offline')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})\n${esc(e.error || '')}\n🕒 ${time()}`;
    case 'starlink_up':
      return on('starlink_up') && `🟢 <b>${L('Starlink online kembali')}</b>\n<b>${esc(e.name)}</b> (${esc(e.host)})${e.downFor ? `\n${L('Offline selama')} ${dur(e.downFor)}` : ''}\n🕒 ${time()}`;
    case 'starlink_outage':
      return on('starlink_down') && `🔴 <b>${L('Starlink putus dari satelit')}</b>\n<b>${esc(e.name)}</b>\n${L('Penyebab')}: ${esc(e.cause || L('tidak diketahui'))}\n🕒 ${time(e.at)}`;
    case 'starlink_ok':
      return on('starlink_up') && `🟢 <b>${L('Starlink tersambung kembali')}</b>\n<b>${esc(e.name)}</b>${e.downFor ? `\n${L('Putus selama')} ${dur(e.downFor)}` : ''}\n🕒 ${time()}`;
    case 'starlink_alert':
      return on('starlink_alert') && `🟡 <b>${L('Peringatan antena Starlink')}</b>\n<b>${esc(e.name)}</b>: ${esc(e.text)}\n🕒 ${time()}`;
    case 'onu_down': {
      const mass = e.onus.length >= cfg.massMin;
      if (mass && on('onu_mass')) {
        const causes = {};
        for (const o of e.onus) causes[o.cause || 'lainnya'] = (causes[o.cause || 'lainnya'] || 0) + 1;
        const ringkas = Object.entries(causes).map(([c, n]) => `${n}× ${L(CAUSE[c] || c)}`).join(', ');
        return `🚨 <b>${e.onus.length} ${L('ONU putus bersamaan')}</b>\nOLT <b>${esc(e.name)}</b>\n${L('Penyebab')}: ${esc(ringkas)}\n${list(e.onus, (o) => `• ${esc(o.name)}`)}\n🕒 ${time()}`;
      }
      if (!on('onu_down')) return null;
      return `🟠 <b>${L('ONU putus')}</b> · OLT ${esc(e.name)}\n${list(e.onus, (o) => `• <b>${esc(o.name)}</b>: ${esc(L(CAUSE[o.cause] || '') || o.cause || L('tidak diketahui'))}`)}\n🕒 ${time()}`;
    }
    case 'onu_up':
      return on('onu_up') && `🟢 <b>${L('ONU tersambung kembali')}</b> · OLT ${esc(e.name)}\n${list(e.onus, (o) => `• ${esc(o.name)}`)}\n🕒 ${time()}`;
    case 'onu_weak':
      return on('onu_weak') && `🟡 <b>${L('Redaman ONU memburuk')}</b> (≤ ${e.limit} dBm) · OLT ${esc(e.name)}\n${list(e.onus, (o) => `• <b>${esc(o.name)}</b>: ${o.rx.toFixed(2)} dBm`)}\n🕒 ${time()}`;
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
      // 4xx selain 429: token/chat/isi pesan salah, mengulang tidak ada gunanya
      err.permanent = res.status >= 400 && res.status < 500 && res.status !== 429;
      throw err;
    }
    return data;
  } finally {
    clearTimeout(t);
  }
}

const sleep = (ms) => new Promise((r) => {
  const t = setTimeout(done, ms);
  function done() { clearTimeout(t); wake = null; r(); }
  wake = done;
});

/** Kirim antrean satu per satu. Gangguan jaringan / server Telegram: coba lagi (5, 10, 20, 40, lalu tiap 60 detik). */
async function pump() {
  if (sending) return;
  sending = true;
  let fails = 0;
  try {
    while (queue.length && ready()) {
      const item = queue[0];
      const drop = () => {
        const i = queue.indexOf(item); // antrean bisa berubah selama pengiriman
        if (i >= 0) queue.splice(i, 1);
        saveQueue();
      };
      if (Date.now() - item.at >= QUEUE_AGE) { drop(); continue; }
      try {
        await sendRaw(item.text);
        drop();
        fails = 0;
        status.lastOk = Date.now();
        status.sent++;
        await sleep(1100); // batas Telegram ±1 pesan/detik per chat
      } catch (e) {
        status.lastError = e.name === 'AbortError' ? 'Telegram tidak terjangkau (timeout)' : e.permanent || e.retryAfter ? e.message : `Telegram tidak terjangkau (${e.message})`;
        status.lastErrorAt = Date.now();
        console.error('[telegram]', e.message);
        if (e.permanent) {
          drop(); // buang supaya antrean tidak macet
          await sleep(1100);
        } else {
          fails++;
          await sleep(1000 * (e.retryAfter || Math.min(60, 5 * 2 ** (fails - 1))));
        }
      }
    }
  } finally {
    sending = false;
  }
}

function handle(e) {
  if (!ready()) return;
  const text = format(e);
  if (!text) return;
  queue.push({ at: Date.now(), text });
  if (queue.length > QUEUE_MAX) queue.splice(0, queue.length - QUEUE_MAX);
  saveQueue();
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
  const brand = settings.getBrand().name;
  const msg = en
    ? `✅ <b>${esc(brand)} test notification</b>\nNotifications will be sent to this chat${c.threadId ? ' / topic' : ''}.`
    : `✅ <b>Tes notifikasi ${esc(brand)}</b>\nNotifikasi akan dikirim ke chat${c.threadId ? ' / topik' : ''} ini.`;
  await sendRaw(`${msg}\n🕒 ${time()}`, c);
}

/** deteksi otomatis chat pribadi, grup, dan topik dari pesan terbaru yang diterima bot (getUpdates) */
async function discover(body) {
  const token = (typeof body?.token === 'string' && body.token.trim()) || cfg.token || '';
  if (!token) throw new Error('Isi token bot terlebih dahulu');
  if (!/^\d+:[\w-]{20,}$/.test(token)) throw new Error('Format token bot tidak valid (contoh: 123456789:AAE…)');
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 12000);
  let data;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/getUpdates?limit=100`, { signal: ctl.signal });
    data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      const desc = String(data.description || `HTTP ${res.status}`);
      if (/webhook/i.test(desc)) {
        throw new Error('Token bot ini sedang dipakai webhook aplikasi lain, sehingga deteksi otomatis tidak bisa dipakai. Isi Chat ID secara manual.');
      }
      throw new Error(desc);
    }
  } finally {
    clearTimeout(t);
  }
  const found = new Map();
  for (const upd of data.result || []) {
    const msg = upd.message || upd.edited_message || upd.channel_post || upd.edited_channel_post || upd.my_chat_member;
    const chat = msg?.chat;
    if (!chat || chat.id === undefined) continue;
    const chatId = String(chat.id);
    const threadId = msg.is_topic_message && msg.message_thread_id ? String(msg.message_thread_id) : '';
    const key = `${chatId}:${threadId}`;
    const type = threadId ? 'topic' : chat.type === 'private' ? 'private' : chat.type === 'channel' ? 'channel' : 'group';
    const title =
      chat.type === 'private'
        ? [chat.first_name, chat.last_name].filter(Boolean).join(' ') || (chat.username ? `@${chat.username}` : chatId)
        : chat.title || chatId;
    const topicName =
      msg.reply_to_message?.forum_topic_created?.name ||
      msg.forum_topic_created?.name ||
      found.get(key)?.topicName ||
      '';
    const lastDate = Number(msg.date || 0);
    const prev = found.get(key);
    if (!prev || lastDate >= prev.lastDate) {
      found.set(key, { chatId, threadId, type, title, topicName, lastDate });
    } else if (topicName && !prev.topicName) {
      prev.topicName = topicName;
    }
  }
  const items = [...found.values()].sort((a, b) => b.lastDate - a.lastDate);
  return { items };
}

/** sambungkan ke poller router & OLT */
/** Berhenti mengirim tanpa menyentuh antrean yang tersimpan (dipakai saat database diganti) */
function stop() {
  queue = [];
  wake?.();
}

function attach(...emitters) {
  for (const em of emitters) em.on('event', (e) => {
    try { handle(e); } catch (err) { console.error('[notify]', err.message); }
  });
  if (queue.length) setTimeout(pump, 3000).unref(); // sisa pesan sebelum aplikasi berhenti
}

module.exports = { attach, stop, publicConfig, update, test, discover, format, EVENTS, QUEUE_KEY, _cfg: () => cfg };
