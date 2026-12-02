/* NOC Monitor — frontend (vanilla JS, tanpa library eksternal) */
'use strict';
(function () {
  // =====================================================================
  // Util dasar
  // =====================================================================
  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));
  const LS = {
    get(k, d) { try { const v = localStorage.getItem('noc.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem('noc.' + k, JSON.stringify(v)); } catch (e) { /* storage tidak tersedia */ } },
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const enc = encodeURIComponent;
  const isNum = v => typeof v === 'number' && isFinite(v);
  // Bahasa tampilan (static/i18n.js): i18() menerjemahkan teks yang tidak lewat DOM (kanvas, judul tab)
  const i18 = s => (window.NOCI18N ? window.NOCI18N.t(s) : s);
  const EN = !!(window.NOCI18N && window.NOCI18N.lang === 'en');

  const GROUP_LABEL = { wan: 'WAN', ethernet: 'Ethernet/SFP', vlan: 'VLAN', bridge: 'Bridge', pppoe: 'PPPoE', tunnel: 'Tunnel/VPN', wireless: 'Wireless', other: 'Lainnya' };
  const RANGE_LABEL = EN ? { 900: '15 minutes', 3600: '1 hour', 21600: '6 hours', 86400: '24 hours', 604800: '7 days', 2592000: '30 days' }
    : { 900: '15 menit', 3600: '1 jam', 21600: '6 jam', 86400: '24 jam', 604800: '7 hari', 2592000: '30 hari' };
  const ICON = {
    star: '<svg viewBox="0 0 24 24"><path d="m12 17.3 6.2 3.7-1.6-7 5.4-4.7-7.1-.6L12 2 9.1 8.7 2 9.3l5.4 4.7-1.6 7z"/></svg>',
    copy: '<svg viewBox="0 0 24 24"><path d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1Zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 16H8V7h11v14Z"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
    edit: '<svg viewBox="0 0 24 24"><path d="M3 17.2V21h3.8L17.8 10l-3.8-3.8L3 17.2ZM20.7 7a1 1 0 0 0 0-1.4l-2.3-2.3a1 1 0 0 0-1.4 0l-1.8 1.8 3.8 3.8L20.7 7Z"/></svg>',
    eye: '<svg viewBox="0 0 24 24"><path d="M12 4.5C7 4.5 2.7 7.6 1 12c1.7 4.4 6 7.5 11 7.5s9.3-3.1 11-7.5c-1.7-4.4-6-7.5-11-7.5Zm0 12.5a5 5 0 1 1 0-10 5 5 0 0 1 0 10Zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"/></svg>',
    eyeOff: '<svg viewBox="0 0 24 24"><path d="M12 7c2.76 0 5 2.24 5 5 0 .65-.13 1.26-.36 1.83l2.92 2.92A11.8 11.8 0 0 0 23 12c-1.73-4.39-6-7.5-11-7.5-1.4 0-2.74.25-3.98.7l2.16 2.16C10.74 7.13 11.35 7 12 7ZM2 4.27l2.28 2.28.46.46A11.8 11.8 0 0 0 1 12c1.73 4.39 6 7.5 11 7.5 1.55 0 3.03-.3 4.38-.84l.42.42L19.73 22 21 20.73 3.27 3 2 4.27ZM7.53 9.8l1.55 1.55c-.05.21-.08.43-.08.65a3 3 0 0 0 3 3c.22 0 .44-.03.65-.08l1.55 1.55c-.67.33-1.41.53-2.2.53a5 5 0 0 1-5-5c0-.79.2-1.53.53-2.2Zm4.31-.78 3.15 3.15.02-.16a3 3 0 0 0-3-3c-.05 0-.1 0-.17.02Z"/></svg>',
  };

  // ---------- format ----------
  function bpsParts(v) {
    if (!isNum(v)) return ['—', ''];
    const a = Math.abs(v);
    if (a >= 1e9) return [(v / 1e9).toFixed(a >= 1e11 ? 0 : 2), 'Gbps'];
    if (a >= 1e6) return [(v / 1e6).toFixed(a >= 1e8 ? 0 : a >= 1e7 ? 1 : 2), 'Mbps'];
    if (a >= 1e3) return [(v / 1e3).toFixed(a >= 1e5 ? 0 : 1), 'Kbps'];
    return [Math.round(v).toString(), 'bps'];
  }
  const fmtBps = v => { const p = bpsParts(v); return p[1] ? p[0] + ' ' + p[1] : p[0]; };
  const bpsHtml = (v, cls) => { const p = bpsParts(v); return '<span class="' + (cls || '') + '">' + p[0] + (p[1] ? '<small>' + p[1] + '</small>' : '') + '</span>'; };
  function shortBps(v) {
    if (!isNum(v)) return '';
    const a = Math.abs(v);
    if (a >= 1e9) return +(v / 1e9).toFixed(1) + 'G';
    if (a >= 1e6) return +(v / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M';
    if (a >= 1e3) return +(v / 1e3).toFixed(0) + 'K';
    return Math.round(v) + '';
  }
  function fmtBytes(n) {
    if (!isNum(n)) return '—';
    const u = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'];
    let i = 0;
    while (Math.abs(n) >= 1000 && i < u.length - 1) { n /= 1000; i++; }
    return n.toFixed(n >= 100 || i === 0 ? 0 : n >= 10 ? 1 : 2) + ' ' + u[i];
  }
  function fmtDur(sec) {
    if (!isNum(sec)) return '—';
    sec = Math.max(0, Math.floor(sec));
    const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60), s = sec % 60;
    const U = EN ? [' d ', ' h', ' h ', ' min', ' min ', ' s'] : [' hari ', ' jam', ' jam ', ' mnt', ' mnt ', ' dtk'];
    if (d) return d + U[0] + h + U[1];
    if (h) return h + U[2] + m + U[3];
    if (m) return m + U[4] + s + U[5];
    return s + U[5];
  }
  const fmtPct = (v, d) => isNum(v) ? v.toFixed(d == null ? 0 : d) + '%' : '—';
  const fmtMs = v => isNum(v) ? (v >= 100 ? v.toFixed(0) : v.toFixed(1)) + ' ms' : '—';
  const pad = n => String(n).padStart(2, '0');
  const DAYS = EN ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] : ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'];
  const MONTHS = EN ? ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] : ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  function fmtDT(ts, withSec) {
    const d = new Date(ts * 1000);
    return DAYS[d.getDay()] + ', ' + d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear() + ' ' +
      pad(d.getHours()) + ':' + pad(d.getMinutes()) + (withSec === false ? '' : ':' + pad(d.getSeconds()));
  }
  function fmtShortDT(ts) {
    const d = new Date(ts * 1000), now = new Date();
    const same = d.toDateString() === now.toDateString();
    return (same ? '' : d.getDate() + ' ' + MONTHS[d.getMonth()] + ' ') + pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  const nowSec = () => (Date.now() + S.skew) / 1000;
  // Jangkauan router: online | snmp (membalas ping, SNMP diam) | offline (ping & SNMP diam) | unknown (ping tidak aktif)
  function reachOf(r) {
    if (r.ok) return 'online';
    const p = r.ping, iv = (S.me && S.me.ping_interval) || 10;
    if (!p || !isNum(p.ts) || !isNum(p.loss) || nowSec() - p.ts > Math.max(90, iv * 4)) return 'unknown';
    return p.loss < 100 ? 'snmp' : 'offline';
  }
  function ago(ts) {
    if (!ts) return '—';
    const s = Math.max(0, nowSec() - ts);
    const U = EN ? [' s ago', ' min ago', ' h ago', ' days ago'] : [' dtk lalu', ' mnt lalu', ' jam lalu', ' hari lalu'];
    if (s < 60) return Math.floor(s) + U[0];
    if (s < 3600) return Math.floor(s / 60) + U[1];
    if (s < 86400) return Math.floor(s / 3600) + U[2];
    return Math.floor(s / 86400) + U[3];
  }
  // Hijau <60%, Kuning 60–85%, Merah >85%
  const lvl = p => !isNum(p) ? 'lvl-na' : p > 85 ? 'lvl-bad' : p >= 60 ? 'lvl-warn' : 'lvl-ok';
  const latLvl = ms => isNum(ms) ? lvl(ms / (S.th.latency_thr || 150) * 100) : 'lvl-na';
  const lossLvl = l => !isNum(l) ? 'lvl-na' : l >= (S.th.loss_thr || 20) ? 'lvl-bad' : l > 0 ? 'lvl-warn' : 'lvl-ok';
  const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  // =====================================================================
  // State
  // =====================================================================
  const S = {
    me: null, routers: [], rid: '',
    range: LS.get('range', 3600), zoom: null,
    tab: LS.get('tab', 'traffic'), src: 'wan', style: LS.get('style', 'area'),
    show95: LS.get('show95', true), showPeak: LS.get('showPeak', false),
    pingTarget: '', sysView: 'health',
    live: null, hist: null, extra: null, ping: null, ovw: null,
    f: Object.assign({ q: '', status: 'all', group: 'all', sort: 'traffic' }, LS.get('filters', {})),
    incState: LS.get('incState', 'open'), ovIncState: LS.get('ovIncState', 'open'),
    ifLimit: 150, skew: 0, th: {}, srcKey: '', chartSeq: 0, openAlerts: 0,
  };
  S.f.q = '';
  if (S.style === 'mirror') { S.style = 'bar'; LS.set('style', 'bar'); } // gaya mirror diganti batang
  const isAdmin = () => S.me && S.me.role === 'admin';

  // =====================================================================
  // API client
  // =====================================================================
  async function api(path, body) {
    const opt = { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: {} };
    if (body !== undefined) {
      opt.headers['Content-Type'] = 'application/json';
      opt.headers['X-CSRF-Token'] = S.me ? S.me.csrf : '';
      opt.headers['X-Lang'] = EN ? 'en' : 'id';
      opt.body = JSON.stringify(body);
    }
    let r;
    try { r = await fetch(path.replace(/^\//, ''), opt); } catch (e) { throw new Error('Tidak dapat terhubung ke server panel'); }
    if (r.status === 401) { location.href = S.me && S.me.panel ? './' : 'login'; throw new Error('Sesi berakhir'); }
    let j = null;
    try { j = await r.json(); } catch (e) { /* bukan json */ }
    if (!r.ok) throw new Error((j && j.error) || ('HTTP ' + r.status));
    if (j && j.server_time) S.skew = j.server_time * 1000 - Date.now();
    return j;
  }

  // =====================================================================
  // Toast, confirm, copy
  // =====================================================================
  // Notifikasi selalu di lapisan paling atas, juga di atas pop-up/dialog yang sedang terbuka
  function toastTop() {
    const box = $('#toasts');
    if (box.showPopover) {
      try { if (box.matches(':popover-open')) box.hidePopover(); box.showPopover(); } catch (e) { /* abaikan */ }
    } else {
      const dl = [...document.querySelectorAll('dialog[open]')].pop();
      (dl || document.body).appendChild(box);
    }
    return box;
  }
  function toast(msg, type, ms) {
    const el = document.createElement('div');
    el.className = 'toast ' + (type || 'info');
    el.setAttribute('role', type === 'err' ? 'alert' : 'status');
    el.textContent = msg;
    const box = toastTop();
    box.appendChild(el);
    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => { el.remove(); if (!box.children.length && box.hidePopover) { try { box.hidePopover(); } catch (e) { /* abaikan */ } } }, 220);
    }, ms || (type === 'err' ? 5500 : 3000));
  }
  // Pop-up konfirmasi: msg boleh HTML. Mengembalikan {ok, extra}.
  function confirmDlg(title, msg, yes, danger, extraLabel, noLabel) {
    return new Promise(res => {
      const d = $('#dlgConfirm');
      $('#cfNo').textContent = noLabel || 'Batal';
      $('#cfTitle').textContent = title;
      $('#cfMsg').innerHTML = /^\s*</.test(msg || '') ? msg : '<p>' + esc(msg || '') + '</p>';
      $('#cfYes').textContent = yes || 'Ya';
      $('#cfYes').className = 'btn ' + (danger ? 'danger' : 'primary');
      $('#cfExtraWrap').hidden = !extraLabel;
      $('#cfExtra').checked = false;
      $('#cfExtraLbl').textContent = extraLabel || '';
      d.returnValue = '';
      // Jawaban diambil dari tombol yang diklik (submit, sinkron); event close hanya cadangan (Esc).
      let done = false;
      const finish = ok => { if (done) return; done = true; res({ ok, extra: $('#cfExtra').checked }); };
      $('form', d).onsubmit = e => finish(!!(e.submitter && e.submitter.value === 'yes'));
      d.onclose = () => finish(d.returnValue === 'yes');
      d.showModal();
    });
  }
  // Pop-up hasil tindakan: kind = ok | err | run
  const RS_IC = {
    ok: '<svg viewBox="0 0 24 24"><path d="M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z"/></svg>',
    err: '<svg viewBox="0 0 24 24"><path d="M6.4 5 5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6Z"/></svg>',
    run: '<svg viewBox="0 0 24 24"><path d="M12 4V1L8 5l4 4V6a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8Z"/></svg>',
  };
  function resultDlg(kind, title, msg) {
    return new Promise(res => {
      const d = $('#dlgResult');
      if (d.open) d.close();
      $('#rsIc').className = 'gk-result-ic ' + kind;
      $('#rsIc').innerHTML = RS_IC[kind] || RS_IC.ok;
      $('#rsTitle').textContent = title;
      $('#rsMsg').innerHTML = /^\s*</.test(msg || '') ? msg : '<p>' + esc(msg || '') + '</p>';
      let done = false;
      const finish = () => { if (!done) { done = true; res(); } };
      $('form', d).onsubmit = finish;
      d.onclose = finish;
      d.showModal();
      $('#rsOk').focus();
    });
  }
  // Tindakan yang mengubah sesuatu: pop-up konfirmasi → jalankan → pop-up hasil (berhasil/gagal).
  // Mengembalikan hasil API (atau true) bila berhasil, null bila batal/gagal.
  async function act(o) {
    const c = await confirmDlg(o.title, o.msg, o.yes, o.danger, o.extra);
    if (!c.ok) return null;
    let r;
    try { r = await o.run(c.extra); }
    catch (e) {
      await resultDlg('err', o.fail || 'Gagal', '<p>' + esc(e.message) + '</p><p class="muted">' + (o.failNote || 'Tidak ada yang diubah.') + '</p>');
      return null;
    }
    const m = typeof o.okMsg === 'function' ? o.okMsg(r) : o.okMsg;
    await resultDlg(o.okKind || 'ok', o.ok || 'Berhasil', m || 'Selesai.');
    return r || true;
  }
  // Salin ke clipboard: API modern bila HTTPS, cadangan execCommand untuk http (dipasang di dalam dialog yang terbuka)
  async function copyRaw(t) {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(t); return true; }
    } catch (e) { /* lanjut ke cadangan */ }
    const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
    const ta = document.createElement('textarea');
    ta.value = t; ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;pointer-events:none';
    host.appendChild(ta);
    ta.focus(); ta.select(); ta.setSelectionRange(0, t.length);
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    ta.remove();
    return ok;
  }
  async function copyText(t, label) {
    const ok = await copyRaw(t);
    toast(ok ? (label || 'Disalin: ' + t) : 'Gagal menyalin. Pilih teks lalu tekan Ctrl+C.', ok ? 'ok' : 'err', ok ? 1800 : 4000);
  }
  const copyBtn = (t, title) => '<button class="copy" type="button" data-copy="' + esc(t) + '" title="' + esc(title || 'Salin') + '" aria-label="Salin">' + ICON.copy + '</button>';
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-copy]');
    if (b) { e.stopPropagation(); e.preventDefault(); copyText(b.getAttribute('data-copy'));
      if (!b.dataset.busy) { b.dataset.busy = '1'; const old = b.innerHTML; b.innerHTML = ICON.check; b.classList.add('copied');
        setTimeout(() => { b.innerHTML = old; b.classList.remove('copied'); delete b.dataset.busy; }, 1000); } }
    const c = e.target.closest('[data-close]');
    if (c) { const d = c.closest('dialog'); if (d) d.close(); }
  });

  // =====================================================================
  // Chart engine (Canvas): crosshair tooltip, drag-to-zoom, mirror, garis 95th, sumbu kanan
  // =====================================================================
  const X_STEPS = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800, 1209600, 2592000];
  function niceStep(x) {
    if (!(x > 0)) return 1;
    const p = Math.pow(10, Math.floor(Math.log10(x)));
    const f = x / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  }
  function fmtTick(t, step) {
    const d = new Date(t * 1000);
    if (step >= 86400 || (d.getHours() === 0 && d.getMinutes() === 0 && step >= 3600)) return d.getDate() + ' ' + MONTHS[d.getMonth()];
    return pad(d.getHours()) + ':' + pad(d.getMinutes());
  }
  function bsearch(pts, t) {
    let lo = 0, hi = pts.length - 1;
    if (hi < 0) return -1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (pts[mid][0] < t) lo = mid + 1; else hi = mid; }
    if (lo > 0 && Math.abs(pts[lo - 1][0] - t) <= Math.abs(pts[lo][0] - t)) return lo - 1;
    return lo;
  }

  class TChart {
    constructor(wrap, opt) {
      this.wrap = wrap; this.opt = opt || {};
      this.cv = $('canvas', wrap); this.tip = $('.tip', wrap); this.selEl = $('.selbox', wrap); this.emptyEl = $('.chart-empty', wrap);
      this.base = document.createElement('canvas');
      this.d = null; this.g = null; this.hx = null; this.drag = null; this.raf = 0;
      if (window.ResizeObserver) new ResizeObserver(() => this.render()).observe(wrap);
      else window.addEventListener('resize', () => this.render());
      const cv = this.cv;
      cv.addEventListener('pointerdown', e => {
        const x = this.lx(e);
        if (e.pointerType === 'mouse' && e.button === 0 && this.g) { this.drag = { x0: x, x1: x }; }
        this.hover(x);
      });
      cv.addEventListener('pointermove', e => {
        const x = this.lx(e);
        if (this.drag) { this.drag.x1 = x; this.showSel(); }
        this.hover(x);
      });
      window.addEventListener('pointerup', () => this.endDrag());
      cv.addEventListener('pointerleave', e => { if (!this.drag && e.pointerType === 'mouse') this.hover(null); });
      cv.addEventListener('pointercancel', () => { this.drag = null; this.selEl.hidden = true; this.hover(null); });
      cv.addEventListener('dblclick', () => this.opt.onReset && this.opt.onReset());
      document.addEventListener('pointerdown', e => { if (!wrap.contains(e.target)) this.hover(null); });
    }
    lx(e) { const r = this.cv.getBoundingClientRect(); return e.clientX - r.left; }
    showSel() {
      const g = this.g; if (!g || !this.drag) return;
      const a = Math.max(g.L, Math.min(this.drag.x0, this.drag.x1)), b = Math.min(g.L + g.W, Math.max(this.drag.x0, this.drag.x1));
      this.selEl.hidden = b - a < 3;
      this.selEl.style.left = a + 'px'; this.selEl.style.width = (b - a) + 'px';
    }
    endDrag() {
      const d = this.drag, g = this.g;
      this.drag = null; this.selEl.hidden = true;
      if (!d || !g) return;
      if (Math.abs(d.x1 - d.x0) > 8) {
        const a = Math.max(g.L, Math.min(d.x0, d.x1)), b = Math.min(g.L + g.W, Math.max(d.x0, d.x1));
        const t0 = g.t0 + (a - g.L) / g.kx, t1 = g.t0 + (b - g.L) / g.kx;
        if (t1 - t0 >= 60 && this.opt.onZoom) this.opt.onZoom(Math.floor(t0), Math.ceil(t1));
      }
    }
    hover(x) {
      this.hx = x;
      if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.paint(); });
    }
    set(d) { this.d = d; this.render(); }
    render() {
      const cv = this.cv, w = cv.clientWidth, h = cv.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      for (const c of [cv, this.base]) {
        if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
      }
      this.dpr = dpr; this.w = w; this.h = h;
      const g = this.base.getContext('2d');
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const d = this.d;
      const has = d && d.series.some(s => !s.hidden && s.pts.some(p => p[1] != null));
      this.emptyEl.hidden = !!has;
      if (!has) { this.emptyEl.textContent = (d && d.emptyText) || 'Memuat data…'; this.g = null; this.paint(); return; }
      const C = { grid: cssVar('--grid'), axis: cssVar('--axis'), muted: cssVar('--muted'), surface: cssVar('--surface') };
      const font = getComputedStyle(document.body).fontFamily;
      const hasR = d.series.some(s => s.axis === 'right' && !s.hidden && s.pts.length);
      const narrow = w < 520;
      const L = narrow ? 44 : 56, R = hasR ? (narrow ? 32 : 42) : 10, T = 10, B = 24;
      const W = Math.max(10, w - L - R), H = Math.max(10, h - T - B);
      let pmax = 0, nmax = 0;
      for (const s of d.series) {
        if (s.axis === 'right' || s.hidden) continue;
        for (const p of s.pts) { const v = p[1]; if (v == null) continue; if (s.neg) nmax = Math.max(nmax, v); else pmax = Math.max(pmax, v); }
      }
      for (const l of d.lines || []) { if (l.axis === 'right' || !isNum(l.v)) continue; if (l.neg) nmax = Math.max(nmax, l.v); else pmax = Math.max(pmax, l.v); }
      if (d.mirror) {
        if (!pmax && !nmax) pmax = nmax = 1;
        pmax = pmax || nmax * 0.25; nmax = nmax || pmax * 0.25;
      } else { nmax = 0; if (!pmax) pmax = d.yMin || 1; }
      let top, bot, step;
      if (d.yFixed) { top = d.yFixed; bot = 0; step = niceStep(top / 4); }
      else {
        step = niceStep((pmax + nmax) * 1.08 / (H < 200 ? 4 : 5));
        top = Math.ceil(pmax * 1.04 / step) * step; bot = d.mirror ? Math.ceil(nmax * 1.04 / step) * step : 0;
        if (top <= 0) top = step;
      }
      const ky = H / (top + bot), y0 = T + top * ky;
      const Y = v => y0 - v * ky;
      const t0 = d.t0, t1 = d.t1, kx = W / Math.max(1, t1 - t0);
      const X = t => L + (t - t0) * kx;
      g.font = '11px ' + font; g.lineWidth = 1;
      g.textAlign = 'right'; g.textBaseline = 'middle';
      for (let v = -bot; v <= top + step * 1e-6; v += step) {
        const yy = Math.round(Y(v)) + 0.5;
        g.strokeStyle = (Math.abs(v) < step * 1e-6 && d.mirror) ? C.axis : C.grid;
        g.beginPath(); g.moveTo(L, yy); g.lineTo(L + W, yy); g.stroke();
        g.fillStyle = C.muted; g.fillText(d.yfmt(Math.abs(v)), L - 6, yy);
      }
      const xstep = X_STEPS.find(s => (t1 - t0) / s <= W / (narrow ? 70 : 90)) || 2592000;
      const off = -new Date().getTimezoneOffset() * 60;
      g.textAlign = 'center'; g.textBaseline = 'top';
      for (let tt = Math.ceil((t0 + off) / xstep) * xstep - off; tt <= t1; tt += xstep) {
        const xx = Math.round(X(tt)) + 0.5;
        g.strokeStyle = C.grid; g.beginPath(); g.moveTo(xx, T); g.lineTo(xx, T + H); g.stroke();
        g.fillStyle = C.muted; g.fillText(fmtTick(tt, xstep), xx, T + H + 6);
      }
      let RY = null;
      if (hasR) {
        let rmax = d.rFixed || 0;
        if (!rmax) {
          for (const s of d.series) if (s.axis === 'right' && !s.hidden) for (const p of s.pts) if (p[1] != null) rmax = Math.max(rmax, p[1]);
          const rs = niceStep(rmax * 1.1 / 4 || 1); rmax = Math.ceil(rmax * 1.1 / rs) * rs || 1;
        }
        RY = v => T + H - v * (H / rmax);
        g.textAlign = 'left'; g.textBaseline = 'middle';
        for (let i = 0; i <= 4; i++) { const v = rmax * i / 4; g.fillStyle = C.muted; g.fillText((d.rfmt || String)(v), L + W + 6, RY(v)); }
      }
      g.strokeStyle = C.axis; g.beginPath(); g.moveTo(L, T + H + 0.5); g.lineTo(L + W, T + H + 0.5); g.stroke();
      g.save(); g.beginPath(); g.rect(L, T - 2, W, H + 4); g.clip();
      const gap = (d.step || 60) * 2.6;
      for (const s of d.series) {
        if (s.hidden || !s.pts.length) continue;
        const sign = s.neg ? -1 : 1;
        const yf = s.axis === 'right' ? (v => RY(v)) : (v => Y(sign * v));
        const baseY = s.axis === 'right' ? RY(0) : Y(0);
        if (s.band) {
          // area bertumpuk: p = [t, atas, nilai, bawah]; celah tipis warna permukaan antar lapisan
          const P = s.pts.filter(p => p[1] != null);
          if (P.length < 2) continue;
          g.beginPath(); g.moveTo(X(P[0][0]), yf(P[0][1]));
          for (const p of P) g.lineTo(X(p[0]), yf(p[1]));
          for (let i = P.length - 1; i >= 0; i--) g.lineTo(X(P[i][0]), yf(P[i][3] || 0));
          g.closePath(); g.fillStyle = s.color; g.globalAlpha = 0.82; g.fill(); g.globalAlpha = 1;
          g.beginPath(); P.forEach((p, i) => i ? g.lineTo(X(p[0]), yf(p[1])) : g.moveTo(X(p[0]), yf(p[1])));
          g.strokeStyle = C.surface; g.lineWidth = 1.5; g.lineJoin = 'round'; g.stroke();
          continue;
        }
        if (s.type === 'bar') {
          const slot = Math.max(1.5, (d.step || 60) * kx * 0.8);
          const bw = Math.max(1, slot * (s.barW || 1));
          g.fillStyle = s.color; g.globalAlpha = s.barAlpha != null ? s.barAlpha : 0.5;
          for (const p of s.pts) { if (!(p[1] > 0)) continue; const yy = yf(p[1]); g.fillRect(X(p[0]) + (s.barDx || 0) * slot - bw / 2, yy, bw, baseY - yy); }
          g.globalAlpha = 1; continue;
        }
        const segs = []; let cur = [], prevT = null;
        for (const p of s.pts) {
          if (p[1] == null) { if (cur.length) segs.push(cur); cur = []; prevT = null; continue; }
          if (prevT != null && p[0] - prevT > gap) { segs.push(cur); cur = []; }
          cur.push([X(p[0]), yf(p[1])]); prevT = p[0];
        }
        if (cur.length) segs.push(cur);
        for (const sg of segs) {
          if (s.fill) {
            g.beginPath(); g.moveTo(sg[0][0], baseY);
            for (const q of sg) g.lineTo(q[0], q[1]);
            g.lineTo(sg[sg.length - 1][0], baseY); g.closePath();
            const gr = g.createLinearGradient(0, s.neg ? T + H : T, 0, baseY);
            gr.addColorStop(0, s.fillColor || s.color); gr.addColorStop(1, 'rgba(0,0,0,0)');
            g.fillStyle = gr; g.fill();
          }
          g.beginPath();
          if (sg.length === 1) { g.arc(sg[0][0], sg[0][1], 1.6, 0, Math.PI * 2); g.fillStyle = s.color; g.fill(); continue; }
          sg.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1]));
          g.strokeStyle = s.color; g.lineWidth = s.width || 1.7; g.lineJoin = 'round'; g.lineCap = 'round';
          g.setLineDash(s.dash || []); g.globalAlpha = s.alpha || 1; g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        }
      }
      for (const l of d.lines || []) {
        if (!isNum(l.v)) continue;
        const yy = Math.round(l.axis === 'right' ? RY(l.v) : Y(l.neg ? -l.v : l.v)) + 0.5;
        g.strokeStyle = l.color; g.lineWidth = 1.3; g.setLineDash([6, 4]);
        g.beginPath(); g.moveTo(L, yy); g.lineTo(L + W, yy); g.stroke(); g.setLineDash([]);
        g.font = '600 11px ' + font; g.textAlign = 'right'; g.textBaseline = l.neg ? 'top' : 'bottom';
        const lbl = i18(l.label), tw = g.measureText(lbl).width;
        g.fillStyle = C.surface; g.globalAlpha = 0.85; g.fillRect(L + W - tw - 8, l.neg ? yy + 2 : yy - 16, tw + 6, 14); g.globalAlpha = 1;
        g.fillStyle = l.color; g.fillText(lbl, L + W - 5, yy + (l.neg ? 3 : -3));
      }
      g.restore();
      this.g = { L, T, W, H, X, Y, RY, kx, t0, t1 };
      this.paint();
    }
    nearest(px) {
      const g = this.g, d = this.d;
      if (!g || px == null || px < g.L - 4 || px > g.L + g.W + 4) return null;
      const t = g.t0 + (Math.max(g.L, Math.min(g.L + g.W, px)) - g.L) / g.kx;
      let ref = null;
      for (const s of d.series) if (!s.hidden && (!ref || s.pts.length > ref.pts.length)) ref = s;
      if (!ref || !ref.pts.length) return null;
      const i = bsearch(ref.pts, t);
      const T0 = ref.pts[i][0];
      if (Math.abs(T0 - t) > (d.step || 60) * 3) return null;
      const rows = [];
      for (const s of d.series) {
        if (s.hidden || s.noTip) continue;
        const j = bsearch(s.pts, T0);
        const p = j >= 0 ? s.pts[j] : null;
        const near = p && Math.abs(p[0] - T0) <= (d.step || 60) / 2;
        const v = near ? (s.band ? p[2] : p[1]) : null;
        let y = null;
        if (v != null && s.band) y = g.Y((s.neg ? -1 : 1) * p[1]);
        else if (v != null) y = s.axis === 'right' ? g.RY(v) : g.Y((s.neg ? -1 : 1) * v);
        rows.push({ s, v, y });
      }
      return { t: T0, rows };
    }
    paint() {
      const cv = this.cv, c = cv.getContext('2d');
      c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, cv.width, cv.height);
      if (this.base.width) c.drawImage(this.base, 0, 0);
      const hit = this.g ? this.nearest(this.hx) : null;
      if (!hit) { this.tip.hidden = true; return; }
      const g = this.g;
      c.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      const xx = Math.round(g.X(hit.t)) + 0.5;
      c.strokeStyle = cssVar('--axis'); c.lineWidth = 1; c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(xx, g.T); c.lineTo(xx, g.T + g.H); c.stroke(); c.setLineDash([]);
      const surf = cssVar('--surface');
      let html = '<div class="t">' + fmtDT(hit.t) + '</div>';
      for (const r of hit.rows) {
        if (r.y != null) { c.beginPath(); c.arc(xx, r.y, 3.6, 0, Math.PI * 2); c.fillStyle = surf; c.fill(); c.lineWidth = 2; c.strokeStyle = r.s.color; c.stroke(); }
        let cmp = '';
        if (isNum(r.s.p95) && r.s.p95 > 0 && isNum(r.v)) {
          const pc = r.v / r.s.p95 * 100;
          cmp = '<span class="cmp">' + (pc >= 100 ? '▲ ' : '') + pc.toFixed(0) + '% p95</span>';
        }
        html += '<div class="row"><span class="k"><i style="background:' + r.s.color + '"></i>' + esc(r.s.name) + '</span><span><b>' +
          (r.v == null ? '—' : esc((r.s.fmt || String)(r.v))) + '</b>' + cmp + '</span></div>';
      }
      if (this.d.tipExtra) html += this.d.tipExtra(hit.t) || '';
      const tip = this.tip;
      tip.innerHTML = html; tip.hidden = false;
      const tw = tip.offsetWidth, th = tip.offsetHeight;
      let left = xx + 14;
      if (left + tw > this.w - 4) left = xx - 14 - tw;
      if (left < 2) left = Math.max(2, Math.min(this.w - tw - 2, xx - tw / 2));
      let top = g.T + 4;
      const ys = hit.rows.filter(r => r.y != null).map(r => r.y);
      if (ys.length && this.w >= 520) top = Math.max(g.T, Math.min(g.T + g.H - th, Math.min.apply(null, ys) - th / 2));
      tip.style.left = left + 'px'; tip.style.top = top + 'px';
    }
    toPNG(title, sub) {
      if (!this.base.width) return;
      const dpr = this.dpr, head = 44;
      const c = document.createElement('canvas');
      c.width = this.base.width + 24 * dpr; c.height = this.base.height + (head + 12) * dpr;
      const x = c.getContext('2d');
      x.fillStyle = cssVar('--surface'); x.fillRect(0, 0, c.width, c.height);
      x.drawImage(this.base, 12 * dpr, head * dpr);
      x.setTransform(dpr, 0, 0, dpr, 0, 0);
      const font = getComputedStyle(document.body).fontFamily;
      x.fillStyle = cssVar('--text'); x.font = '700 14px ' + font; x.fillText(title, 14, 20);
      x.fillStyle = cssVar('--muted'); x.font = '12px ' + font; x.fillText(sub || '', 14, 37);
      return c;
    }
  }

  // =====================================================================
  // Sparkline SVG
  // =====================================================================
  function spark(a, b, w, h, rel) {
    w = w || 104; h = h || 26;
    const n = Math.max(a ? a.length : 0, b ? b.length : 0);
    if (n < 2) return '<svg class="spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '"></svg>';
    let mx = 1, mn = 0;
    const all = (a || []).concat(b || []);
    for (const v of all) if (v > mx) mx = v;
    if (rel && all.length) {
      // skala relatif (min–maks) agar tren kecil tetap terlihat di kartu KPI
      mn = Math.min.apply(null, all);
      const pad = (mx - mn) * 0.25 || mx * 0.05 || 1;
      mn = Math.max(0, mn - pad); mx = mx + pad;
    }
    const pt = (arr) => arr.map((v, i) => (i * (w - 2) / (n - 1) + 1).toFixed(1) + ',' + (h - 1 - ((v - mn) / (mx - mn)) * (h - 3)).toFixed(1)).join(' ');
    let out = '<svg class="spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none">';
    if (a && a.length > 1) {
      const p = pt(a);
      out += '<polygon class="a" points="1,' + (h - 1) + ' ' + p + ' ' + ((a.length - 1) * (w - 2) / (n - 1) + 1).toFixed(1) + ',' + (h - 1) + '"/>';
      out += '<polyline class="li" points="' + p + '"/>';
    }
    if (b && b.length > 1) out += '<polyline class="lo" points="' + pt(b) + '"/>';
    return out + '</svg>';
  }
  function sparkLine(arr, w, h, cls) {
    w = w || 120; h = h || 22;
    const v = (arr || []).map(x => isNum(x) ? x : null);
    const ok = v.filter(x => x != null);
    if (ok.length < 2) return '';
    const mx = Math.max.apply(null, ok) || 1, n = v.length;
    let d = '', pen = false;
    v.forEach((x, i) => {
      if (x == null) { pen = false; return; }
      const X = (i * (w - 2) / (n - 1) + 1).toFixed(1), Y = (h - 1 - x / mx * (h - 3)).toFixed(1);
      d += (pen ? 'L' : 'M') + X + ' ' + Y; pen = true;
    });
    return '<svg class="spark ' + (cls || '') + '" width="100%" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none"><path d="' + d +
      '" fill="none" stroke="var(--primary)" stroke-width="1.4" vector-effect="non-scaling-stroke"/></svg>';
  }

  // =====================================================================
  // Scheduler (job polling)
  // =====================================================================
  const jobs = {};
  function job(name, ms, fn) { jobs[name] = { ms, fn, next: 0, busy: false }; }
  function clearJobs() { for (const k of Object.keys(jobs)) if (k !== 'clock') delete jobs[k]; }
  function kick(name) { if (jobs[name]) { jobs[name].next = 0; tick(); } }
  async function tick() {
    const now = Date.now();
    for (const k of Object.keys(jobs)) {
      const j = jobs[k];
      if (!j || j.busy || now < j.next) continue;
      j.busy = true;
      try { await j.fn(); } catch (e) { if (k !== 'clock') console.warn(k, e); }
      finally {
        j.busy = false;
        const ms = typeof j.ms === 'function' ? j.ms() : j.ms;
        j.next = Date.now() + (document.hidden ? Math.max(ms, 30000) : ms);
      }
    }
  }
  setInterval(tick, 1000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) for (const k in jobs) jobs[k].next = 0; });

  // =====================================================================
  // Halaman: setiap menu sidebar = halaman sendiri (rute hash #/nama)
  // =====================================================================
  const PAGES = {
    dasbor: 'Dasbor', router: 'Router', trafik: 'Trafik semua router', event: 'Event log & alert',
    alert: 'Alert & notifikasi', polling: 'Polling & data', pengguna: 'Pengguna', backup: 'Backup & restore',
    diagnostik: 'Diagnostik', akun: 'Akun',
  };
  const ADMIN_PAGES = ['alert', 'polling', 'pengguna', 'backup', 'redit'];
  const SET_PAGES = ['alert', 'polling', 'pengguna', 'backup', 'diagnostik', 'akun'];
  S.page = 'dasbor';
  function rangeQS() {
    return S.zoom ? 'start=' + S.zoom[0] + '&end=' + S.zoom[1] : 'range=' + S.range;
  }
  function rangeText() {
    if (S.zoom) return fmtShortDT(S.zoom[0]) + ' – ' + fmtShortDT(S.zoom[1]);
    return RANGE_LABEL[S.range] || Math.round(S.range / 3600) + ' jam';
  }
  const isRouterView = () => S.page === 'rdetail';
  // Rute: #/dasbor · #/router · #/router/baru · #/router/<id> · #/router/<id>/edit · #/router/<id>/if/<idx> · #/trafik · #/event · halaman pengaturan
  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const p = h.split('/').map(x => decodeURIComponent(x));
    if (!p[0] || p[0] === 'overview') return { page: 'dasbor' };
    if (p[0] === 'r' && p[1]) return { page: 'rdetail', rid: p[1] };
    if (p[0] === 'router') {
      if (!p[1]) return { page: 'router' };
      if (p[1] === 'baru') return { page: 'redit', rid: '' };
      if (p[2] === 'edit') return { page: 'redit', rid: p[1] };
      if (p[2] === 'if' && p[3]) return { page: 'iface', rid: p[1], idx: p[3] };
      return { page: 'rdetail', rid: p[1] };
    }
    if (p[0] === 'pengaturan') return { page: isAdmin() ? 'alert' : 'akun' };
    if (PAGES[p[0]]) return { page: p[0] };
    return { page: 'dasbor' };
  }
  const routerName = rid => { const r = (S.routers || []).find(x => x.id === rid); return r ? r.name : rid; };
  function goRouter(rid) { location.hash = '#/router/' + enc(rid); }
  function fillRouterSel() {
    const sel = $('#routerSel');
    sel.innerHTML = S.routers.map(r => '<option value="' + esc(r.id) + '">' + esc(r.name) + (r.site ? ' · ' + esc(r.site) : '') + (r.enabled ? '' : ' (nonaktif)') + '</option>').join('');
    if (S.rid) sel.value = S.rid;
    const ev = $('#evRouter');
    ev.innerHTML = '<option value="">Semua router</option>' + S.routers.map(r => '<option value="' + esc(r.id) + '">' + esc(r.name) + '</option>').join('');
    ev.value = S.evRid || '';
  }
  async function loadRouters() {
    S.routers = await api('/api/routers');
    fillRouterSel();
  }
  $('#routerSel').addEventListener('change', e => goRouter(e.target.value));

  function setCrumb(title, mid) {
    $('#crumbPage').textContent = title;
    $('#crumbPage').title = title;
    const chev = '<svg class="gk-chev" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6-1.4-1.4 4.6-4.6-4.6-4.6L9 6Z"/></svg>';
    $('#crumbMid').innerHTML = (mid || []).map(m => chev + '<a class="gk-crumb-l" href="' + m[1] + '">' + esc(m[0]) + '</a>').join('');
    document.title = i18(title) + ' · NOC Monitor';
  }
  function crumbFor(r) {
    const name = r.rid ? routerName(r.rid) : '';
    if (r.page === 'rdetail') return [name, [['Router', '#/router']]];
    if (r.page === 'redit') return [r.rid ? 'Edit ' + name : 'Tambah router', [['Router', '#/router']].concat(r.rid ? [[name, '#/router/' + enc(r.rid)]] : [])];
    if (r.page === 'iface') return ['Interface', [['Router', '#/router'], [name, '#/router/' + enc(r.rid)]]];
    return [PAGES[r.page], null];
  }

  let routeKey = '';
  function route() {
    const r = parseHash();
    if (ADMIN_PAGES.includes(r.page) && !isAdmin()) { location.replace('#/dasbor'); return; }
    if ((r.page === 'rdetail' || r.page === 'iface' || (r.page === 'redit' && r.rid)) && !S.routers.some(x => x.id === r.rid)) {
      location.replace('#/router'); return;
    }
    const key = r.page + '|' + (r.rid || '') + '|' + (r.idx || '');
    if (key === routeKey) return;
    const prevRid = S.rid;
    routeKey = key;
    S.page = r.page;
    if (r.rid !== undefined && r.rid !== '') {
      if (r.rid !== prevRid) { S.zoom = null; S.src = 'wan'; S.live = null; S.hist = null; S.srcKey = ''; S.pingTarget = ''; S.ifLimit = 150; usageData = null; }
      S.rid = r.rid; LS.set('rid', r.rid);
      $('#routerSel').value = r.rid;
    }
    $$('.gk-page').forEach(m => { m.hidden = m.dataset.page !== r.page; });
    const nav = r.page === 'rdetail' || r.page === 'redit' || r.page === 'iface' ? 'router' : r.page;
    $$('#sideNav [data-page]').forEach(a => a.classList.toggle('on', a.dataset.page === nav || (a.id === 'btnSetMenu' && SET_PAGES.includes(nav))));
    setMenu.hidden = true;
    const c = crumbFor(r);
    setCrumb(c[0], c[1]);
    clearJobs();
    S.f.q = ''; $('#ifQ').value = '';
    window.scrollTo(0, 0);
    pageBar();
    ({
      dasbor: showDasbor, router: showRouterList, rdetail: showRouter, redit: () => showRouterEdit(r.rid),
      iface: () => showIface(r.rid, r.idx), trafik: showTraffic, event: showEvent,
      alert: () => showSet(pageAlerts), polling: () => showSet(pageData), pengguna: () => showSet(pageUsers),
      backup: () => showSet(pageBackup), diagnostik: showDiag, akun: () => showSet(pageAccount),
    })[r.page]();
  }
  window.addEventListener('hashchange', route);

  // ---------- baris judul: aksi utama hanya bila relevan; "Diperbarui" hanya di Dasbor ----------
  function pageBar() {
    const p = S.page, admin = isAdmin();
    let html = '';
    if (p === 'router' && admin) html = '<a class="btn primary" href="#/router/baru">+ Tambah Router</a>';
    else if (p === 'rdetail' && admin) html = '<a class="btn ghost" href="#/router/' + enc(S.rid) + '/edit">Edit router</a>';
    else if (p === 'event' && admin) html = '<button class="btn ghost" type="button" id="btnIncClear">Bersihkan yang selesai</button>';
    else if (p === 'pengguna') html = '<button class="btn primary" type="button" id="btnUserNew">+ Tambah pengguna</button>';
    if ($('#pageActions').innerHTML !== html) $('#pageActions').innerHTML = html;
    $('#liveBox').hidden = p !== 'dasbor';
    $('#ranges').hidden = !(p === 'rdetail' || p === 'trafik');
    markRange();
  }
  $$('#ranges button').forEach(b => b.addEventListener('click', () => {
    S.range = +b.dataset.r; S.zoom = null; LS.set('range', S.range); markRange();
    if (S.page === 'trafik') { markTrfCtl(); kick('trf'); } else if (S.page === 'rdetail') kick('chart');
  }));
  function markRange() {
    $$('#ranges button').forEach(b => b.classList.toggle('on', !S.zoom && +b.dataset.r === S.range));
    $('#btnZoomReset').hidden = !S.zoom;
  }
  function setLive(state, text) {
    $('#liveDot').className = 'pulse ' + (state || '');
    $('#liveTxt').textContent = text;
  }
  function updateLiveBadge() {
    const o = S.ovw;
    if (!o) return setLive('', 'Memuat…');
    const t = o.totals, all = t.online + t.offline;
    setLive(t.offline ? (t.online ? 'warn' : 'bad') : 'ok', 'Diperbarui ' + new Date(S.ovwAt || Date.now()).toLocaleTimeString('id-ID') + ' · ' + t.online + '/' + all + ' online');
  }

  // ---------- header: tema, sidebar, menu pengguna, muat ulang ----------
  $('#btnTheme').addEventListener('click', () => {
    const t = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', t);
    try { localStorage.setItem('noc.theme', t); } catch (e) { /* abaikan */ }
    if (chart) chart.render();
    if (S.page === 'trafik') { drawTraffic(); renderTrafficTable(); }
    else if (S.page === 'rdetail') { drawChart(); renderUsage(); }
  });
  const userMenu = $('#userMenu');
  // menu Pengaturan di navbar: daftar halaman pengaturan
  const setMenu = $('#setMenu');
  $('#btnSetMenu').addEventListener('click', e => { e.stopPropagation(); userMenu.hidden = true; setMenu.hidden = !setMenu.hidden; $('#btnSetMenu').setAttribute('aria-expanded', String(!setMenu.hidden)); });
  setMenu.addEventListener('click', () => { setMenu.hidden = true; });
  $('#btnUser').addEventListener('click', e => { e.stopPropagation(); setMenu.hidden = true; userMenu.hidden = !userMenu.hidden; $('#btnUser').setAttribute('aria-expanded', String(!userMenu.hidden)); });
  document.addEventListener('click', e => {
    if (!e.target.closest('#userBox')) userMenu.hidden = true;
    if (!e.target.closest('#setMenuBox')) setMenu.hidden = true;
  });
  userMenu.addEventListener('click', () => { userMenu.hidden = true; });
  $('#btnLogout').addEventListener('click', async e => {
    e.preventDefault();
    try { await api('/api/logout', {}); } catch (err) { /* abaikan */ }
    location.href = 'login';
  });
  $('#btnRefresh').addEventListener('click', () => {
    for (const k in jobs) jobs[k].next = 0;
    tick();
    if (SET_PAGES.includes(S.page) && S.page !== 'diagnostik') route.force();
    toast('Memuat ulang data…', 'info', 1500);
  });
  route.force = () => { routeKey = ''; route(); };

  // ---------- pencarian ----------
  // Kotak cari di header ditiadakan; tabel interface router punya kotak cari sendiri (#ifQ).
  const refilter = () => {};
  $('#ifQ').addEventListener('input', e => { S.f.q = e.target.value; S.ifLimit = 150; renderIfaces(); });
  job('clock', 1000, async () => { if (S.page === 'dasbor') updateLiveBadge(); });

  // =====================================================================
  // ROUTER VIEW
  // =====================================================================
  let chart = null;
  function ensureChart() {
    if (chart) return;
    chart = new TChart($('#chartWrap'), {
      onZoom: (a, b) => { S.zoom = [a, b]; markRange(); kick('chart'); },
      onReset: () => { if (S.zoom) { S.zoom = null; markRange(); kick('chart'); } },
    });
  }
  $('#btnZoomReset').addEventListener('click', () => { S.zoom = null; markRange(); kick('chart'); });

  function showRouter() {
    ensureChart();
    markRange(); markChartCtl();
    renderSkeleton();
    job('live', () => Math.max(2000, ((S.live && S.live.interval) || (S.me && S.me.poll_interval) || 5) * 1000), loadLive);
    job('chart', () => {
      if (S.zoom) return 3600000;
      return S.range <= 3600 ? Math.max(5000, ((S.live && S.live.interval) || 5) * 1000) : S.range <= 86400 ? 30000 : 120000;
    }, loadChart);
    job('inc', 15000, loadIncidents);
    job('ping', () => Math.max(5000, ((S.me && S.me.ping_interval) || 10) * 1000), loadPing);
    job('usage', 60000, loadUsage);
    tick();
  }

  function renderSkeleton() {
    const r = S.routers.find(x => x.id === S.rid);
    $('#rStatus').innerHTML = '<span class="skel skel-line" style="width:80px"></span>';
    $('#rMeta').innerHTML = r ? hostMeta(r.host, r.site) : '';
    $('#rSide').innerHTML = '';
    $('#errBanner').hidden = true;
    $('#kpis').innerHTML = Array.from({ length: 4 }, () => '<div class="kpi"><span class="skel skel-line" style="width:50%"></span><span class="skel skel-v"></span><span class="skel skel-line" style="width:70%"></span></div>').join('');
    $('#stats').innerHTML = Array.from({ length: 6 }, () => '<div class="stat"><span class="skel skel-line" style="width:55%"></span><span class="skel skel-v" style="width:60%"></span></div>').join('');
    $('#ifRows').innerHTML = Array.from({ length: 6 }, () => '<tr><td colspan="11"><span class="skel skel-line"></span></td></tr>').join('');
    $('#incList').innerHTML = '<span class="skel skel-line"></span>';
    $('#pingList').innerHTML = '<span class="skel skel-line"></span>';
    $('#usageBody').innerHTML = '<span class="skel skel-line"></span>';
    if (chart) chart.set(null);
  }
  const hostMeta = (host, site) => (site ? '<span>' + esc(site) + '</span><span class="sep">•</span>' : '') +
    '<span class="mono">' + esc(host) + '</span>' + copyBtn(host, 'Salin IP router');

  const metaOverlay = {}; // idx -> {t, b}: meta hasil simpan dialog, diterapkan ulang ke data live sampai server mengonfirmasi
  function applyMetaOverlay(st) {
    for (const f of (st.interfaces || [])) {
      const o = metaOverlay[f.idx];
      if (!o) continue;
      if (Date.now() - o.t > 20000) { delete metaOverlay[f.idx]; continue; }
      Object.assign(f, { alias: o.b.alias, group_set: o.b.group, critical: o.b.critical, favorite: o.b.favorite, hidden: o.b.hidden, quota_gb: o.b.quota_gb });
      if (o.b.group) f.group = o.b.group;
    }
  }
  async function loadLive() {
    const rid = S.rid;
    if (!rid || !isRouterView()) return;
    const st = await api('/api/live?rid=' + enc(rid));
    if (rid !== S.rid) return;
    const first = !S.live;
    applyMetaOverlay(st);
    S.live = st;
    renderHeader(st);
    renderKpis();
    renderIfaces();
    buildSrcSel();
    refilter();
    if (first) kick('chart');
  }

  function renderHeader(st) {
    const s = st.sys || {};
    const wait = !st.ok && st.pending && !st.last_ok;
    setCrumb(st.name, [['Router', '#/router']]);
    const rc = reachOf(st);
    $('#rStatus').innerHTML = '<span class="tag ' + (st.ok ? 'ok' : wait || rc === 'snmp' ? 'warn' : 'crit') + '">' + (st.ok ? 'ONLINE' : wait ? 'MENUNGGU' : rc === 'snmp' ? 'SNMP DIAM' : 'OFFLINE') + '</span>';
    const parts = [hostMeta(st.host, st.site)];
    if (s.board) parts.push('<span class="sep">•</span><span>' + esc(s.board) + '</span>');
    if (s.version) parts.push('<span class="sep">•</span><span>RouterOS ' + esc(s.version) + '</span>');
    if (s.name && s.name !== st.name) parts.push('<span class="sep">•</span><span>identity: ' + esc(s.name) + '</span>');
    if (st.ok) parts.push('<span class="sep">•</span><span>polling ' + st.poll_ms + ' ms · ' + ago(st.last_poll) + '</span>');
    $('#rMeta').innerHTML = parts.join('');
    const eb = $('#errBanner');
    if (!st.ok && st.error) {
      eb.hidden = false;
      eb.innerHTML = '<div class="errbox"><div class="msg"><b>' + (st.last_ok ? 'Router tidak terjangkau.' : 'Router belum pernah terhubung.') + '</b> ' + esc(st.error) + (st.last_ok ? ' · data terakhir ' + ago(st.last_ok) : '') + '</div>' +
        (isAdmin() ? '<button class="btn sm" id="ebTest">Uji SNMP</button><button class="btn sm" id="ebEdit">Pengaturan router</button>' : '') + '</div>' +
        (!st.last_ok ? '<ol class="eb-steps"><li>Hidupkan SNMP di MikroTik: <code class="mono">/snmp set enabled=yes</code> (community bawaan <b>public</b> sudah cukup).</li><li>Pastikan router terjangkau dari VPS (VPN tersambung, IP <span class="mono">' + esc(st.host) + '</span> benar).</li><li>Klik <b>Uji SNMP</b>. Grafik dan interface muncul otomatis setelah polling pertama berhasil.</li></ol>' : '');
      const r = (S.routers || []).find(x => x.id === S.rid);
      if ($('#ebTest')) $('#ebTest').onclick = () => snmpTest({ id: S.rid, host: st.host, snmp_port: r ? r.snmp_port : 161, name: st.name, community: r && r.community, snmp_src: r && r.snmp_src });
      if ($('#ebEdit')) $('#ebEdit').onclick = () => { location.hash = '#/router/' + enc(S.rid) + '/edit'; };
    } else eb.hidden = true;
    // Router yang belum pernah terhubung: sembunyikan kartu & grafik kosong
    const never = !st.ok && !st.last_ok && !st.pending;
    ['#kpis', '#stats', '#chartPanel', '#ifPanel', '#usagePanel'].forEach(q => { const el = $(q); if (el) el.hidden = never; });
  }

  function kpi(label, value, sub, cls, extra) {
    return '<div class="kpi ' + (cls || '') + '"><div class="l">' + label + '</div><div class="v">' + value + '</div>' + (extra || '') + '<div class="s">' + (sub || '&nbsp;') + '</div></div>';
  }
  function gaugeKpi(label, pct, sub) {
    return kpi(label, '<span class="' + lvl(pct) + '">' + fmtPct(pct) + '</span>', sub, '',
      '<div class="gauge"><i class="' + lvl(pct) + '" style="width:' + (isNum(pct) ? Math.min(100, pct) : 0) + '%"></i></div>');
  }
  function srcName() {
    if (S.src === 'wan') return 'WAN';
    const f = S.live && (S.live.interfaces || []).find(x => x.idx === S.src);
    return f ? (f.alias || f.name) : 'if' + S.src;
  }
  function wanLabel() {
    const st = S.live; if (!st || !st.wan) return 'WAN';
    const ifs = (st.wan.ifs || []).map(i => (st.interfaces || []).find(f => f.idx === i)).filter(Boolean);
    if (!ifs.length) return 'WAN belum diatur';
    return (ifs.length === 1 ? (ifs[0].alias || ifs[0].name) : ifs.length + ' WAN') + (st.wan.auto ? ' (auto)' : '');
  }
  // jumlah sparkline interface WAN → tren mini di kartu Download/Upload
  function wanSpark() {
    const st = S.live; if (!st || !st.wan) return [[], []];
    const ifs = (st.wan.ifs || []).map(i => (st.interfaces || []).find(f => f.idx === i)).filter(f => f && f.spark_in);
    if (!ifs.length) return [[], []];
    const n = Math.max.apply(null, ifs.map(f => f.spark_in.length));
    const sum = key => Array.from({ length: n }, (_, i) => ifs.reduce((a, f) => a + (f[key][i - (n - f[key].length)] || 0), 0));
    return [sum('spark_in'), sum('spark_out')];
  }
  function stat(label, value, sub, pct) {
    return '<div class="stat"><div class="l">' + label + '</div><div class="v">' + value + '</div>' +
      (pct !== undefined ? '<div class="gauge"><i class="' + lvl(pct) + '" style="width:' + (isNum(pct) ? Math.min(100, pct) : 0) + '%"></i></div>' : '') +
      '<div class="s">' + (sub || '&nbsp;') + '</div></div>';
  }
  function renderKpis() {
    const st = S.live; if (!st) return;
    const s = st.sys || {}, w = st.wan || {}, h = S.hist && S.hist.stats ? S.hist.stats : {};
    const wl = esc(wanLabel());
    const uIn = w.speed && isNum(w.rin) ? w.rin / (w.speed * 1e6) * 100 : null;
    const uOut = w.speed && isNum(w.rout) ? w.rout / (w.speed * 1e6) * 100 : null;
    const sp = wanSpark();
    const rl = esc(rangeText()) + (S.src !== 'wan' ? ' · ' + esc(srcName()) : '');
    // Baris 1 — 4 kartu utama (seimbang di semua ukuran layar: 4 / 2 kolom)
    $('#kpis').innerHTML = [
      kpi('Download', bpsHtml(w.rin, 'rx'),
        (w.speed ? '<b class="' + lvl(uIn) + '">' + fmtPct(uIn) + '</b> · ' : '') + wl, 'rx k-spark', '<div class="kspark">' + spark(sp[0], null, 160, 30, true) + '</div>'),
      kpi('Upload', bpsHtml(w.rout, 'tx'),
        (w.speed ? '<b class="' + lvl(uOut) + '">' + fmtPct(uOut) + '</b> · ' : '') + wl, 'tx k-spark', '<div class="kspark tx">' + spark(null, sp[1], 160, 30, true) + '</div>'),
      kpi('Puncak', '<span class="pk"><span class="rx">' + esc(fmtBps(h.peak_in)) + '<small>RX</small></span><span class="tx">' + esc(fmtBps(h.peak_out)) + '<small>TX</small></span></span>',
        rl + ' · RX / TX'),
      kpi('95th percentile', bpsHtml(h.p95), 'RX ' + esc(shortBps(h.p95_in) || '—') + ' · TX ' + esc(shortBps(h.p95_out) || '—') + ' · ' + rl),
    ].join('');
    // Baris 2 — 6 metrik ringkas dalam satu strip (6 / 3 / 2 kolom)
    const mp = s.mem_total ? s.mem_used / s.mem_total * 100 : null;
    const dp = s.disk_total ? s.disk_used / s.disk_total * 100 : null;
    const p = st.ping;
    const tempTxt = isNum(s.temp) ? s.temp.toFixed(0) + '°C' : '';
    $('#stats').innerHTML = [
      stat('CPU', '<span class="' + lvl(s.cpu) + '">' + fmtPct(s.cpu) + '</span>', [s.cores ? s.cores + ' core' : '', tempTxt].filter(Boolean).join(' · ') || '—', s.cpu),
      stat('Memori', '<span class="' + lvl(mp) + '">' + fmtPct(mp) + '</span>', s.mem_total ? fmtBytes(s.mem_used) + ' / ' + fmtBytes(s.mem_total) : '—', mp),
      stat('Storage', '<span class="' + lvl(dp) + '">' + fmtPct(dp) + '</span>', s.disk_total ? fmtBytes(s.disk_used) + ' / ' + fmtBytes(s.disk_total) : '—', dp),
      stat('Latency', p ? '<span class="' + latLvl(p.rtt) + '">' + fmtMs(p.rtt) + '</span>' : '—',
        p ? '<span class="' + lossLvl(p.loss) + '">loss ' + fmtPct(p.loss) + '</span> · jitter ' + fmtMs(p.jitter) : 'ping nonaktif'),
      stat('PPPoE · Hotspot', (isNum(s.pppoe) ? s.pppoe : '—') + '<small> / </small>' + (isNum(s.hotspot) ? s.hotspot : '—'),
        'sesi aktif' + (isNum(s.ppp) && s.ppp !== s.pppoe ? ' · PPP ' + s.ppp : '')),
      stat('Uptime', isNum(s.uptime) ? fmtDur(s.uptime) : '—', [isNum(s.volt) ? s.volt.toFixed(1) + ' V' : '', st.ok ? 'poll ' + st.poll_ms + ' ms' : 'offline'].filter(Boolean).join(' · ')),
    ].join('');
  }

  // ---------- grafik ----------
  function markChartCtl() {
    $$('#chartTabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === S.tab));
    $$('#styleSeg button').forEach(b => b.classList.toggle('on', b.dataset.s === S.style));
    $('#styleSeg').hidden = S.tab !== 'traffic';
    $('#tg95').classList.toggle('on', S.show95); $('#tgPeak').classList.toggle('on', S.showPeak);
    $('#tg95').hidden = S.tab === 'system';
    $('#tgPeak').hidden = S.tab !== 'traffic';
  }
  $$('#chartTabs button').forEach(b => b.addEventListener('click', () => { S.tab = b.dataset.tab; LS.set('tab', S.tab); S.srcKey = ''; markChartCtl(); buildSrcSel(); kick('chart'); }));
  $$('#styleSeg button').forEach(b => b.addEventListener('click', () => { S.style = b.dataset.s; LS.set('style', S.style); markChartCtl(); drawChart(); }));
  $('#tg95').addEventListener('click', () => { S.show95 = !S.show95; LS.set('show95', S.show95); markChartCtl(); drawChart(); });
  $('#tgPeak').addEventListener('click', () => { S.showPeak = !S.showPeak; LS.set('showPeak', S.showPeak); markChartCtl(); drawChart(); });
  $('#srcSel').addEventListener('change', e => {
    const v = e.target.value;
    if (S.tab === 'traffic') { S.src = v; kick('usage'); renderIfaces(); }
    else if (S.tab === 'latency') S.pingTarget = v;
    else S.sysView = v;
    kick('chart');
  });

  function buildSrcSel() {
    const sel = $('#srcSel');
    let opts, val;
    if (S.tab === 'traffic') {
      const ifs = (S.live && S.live.interfaces || []).filter(f => !f.dynamic || f.idx === S.src);
      ifs.sort((a, b) => (b.favorite - a.favorite) || (b.wan - a.wan) || a.name.localeCompare(b.name, 'id', { numeric: true }));
      opts = [['wan', 'WAN · total (' + wanLabel() + ')']].concat(ifs.map(f => [f.idx, (f.favorite ? '★ ' : '') + (f.alias ? f.alias + ' (' + f.name + ')' : f.name)]));
      val = S.src;
    } else if (S.tab === 'latency') {
      const t = (S.ping && S.ping.targets) || [];
      opts = t.map(x => [x.key, (x.key.startsWith('r:') ? 'Router · ' : 'Upstream · ') + x.name + ' (' + x.host + ')']);
      if (!opts.length) opts = [['r:' + S.rid, 'Router ini']];
      if (!S.pingTarget || !opts.some(o => o[0] === S.pingTarget)) S.pingTarget = opts[0][0];
      val = S.pingTarget;
    } else {
      opts = [['health', 'CPU · Memori · Suhu'], ['sessions', 'Sesi PPPoE & Hotspot'], ['avail', 'Ketersediaan & waktu polling']];
      val = S.sysView;
    }
    const key = S.tab + '|' + opts.map(o => o[0] + o[1]).join('|');
    if (key !== S.srcKey) {
      sel.innerHTML = opts.map(o => '<option value="' + esc(o[0]) + '">' + esc(o[1]) + '</option>').join('');
      S.srcKey = key;
    }
    if (!opts.some(o => o[0] === val)) { val = opts[0][0]; if (S.tab === 'traffic') S.src = val; }
    sel.value = val;
  }

  async function loadChart() {
    if (!isRouterView()) return;
    const rid = S.rid, seq = ++S.chartSeq, q = rangeQS();
    const tasks = [api('/api/history?rid=' + enc(rid) + '&ifs=' + enc(S.src) + '&' + q)];
    if (S.tab === 'latency') { if (!S.ping) await loadPing(); buildSrcSel(); tasks.push(api('/api/pinghist?target=' + enc(S.pingTarget) + '&' + q)); }
    if (S.tab === 'system') tasks.push(api('/api/syshist?rid=' + enc(rid) + '&' + q));
    const res = await Promise.all(tasks);
    if (seq !== S.chartSeq || rid !== S.rid) return;
    S.hist = res[0]; S.extra = res[1] || null;
    renderKpis();
    drawChart();
  }

  // legenda minimalis: deretan statistik sejajar, dipisah garis tipis
  function legend(items) {
    $('#chartLegend').className = 'chart-legend';
    $('#chartLegend').innerHTML = items.map(i => '<div class="lg"><div class="k"><i style="background:' + i.c + '"></i>' + esc(i.k) + '</div><div class="v">' + i.v + '</div></div>').join('');
  }
  // legenda trafik: tabel 2 baris (RX/TX) × 4 kolom (Avg, Peak, 95th, Volume)
  function legendTraffic(st, rx, tx) {
    const row = (name, c, a, p, q, v) => '<div class="lt-n"><i style="background:' + c + '"></i>' + name + '</div><div>' + a + '</div><div>' + p + '</div><div>' + q + '</div><div>' + v + '</div>';
    $('#chartLegend').className = 'chart-legend lt';
    $('#chartLegend').innerHTML = '<div class="lt-h"></div><div class="lt-h">Rata-rata</div><div class="lt-h">Peak</div><div class="lt-h">95th</div><div class="lt-h">Volume</div>' +
      row('Download', rx, fmtBps(st.avg_in), fmtBps(st.peak_in), fmtBps(st.p95_in), fmtBytes(st.bytes_in)) +
      row('Upload', tx, fmtBps(st.avg_out), fmtBps(st.peak_out), fmtBps(st.p95_out), fmtBytes(st.bytes_out));
  }
  function drawChart() {
    if (!chart) return;
    const rx = cssVar('--rx'), tx = cssVar('--tx'), p95c = cssVar('--p95'), bad = cssVar('--bad'), prim = cssVar('--primary');
    if (S.tab === 'traffic') {
      const h = S.hist; if (!h) return chart.set(null);
      const st = h.stats || {}, pts = h.points || [];
      const bar = S.style === 'bar', area = S.style === 'area';
      const series = [
        Object.assign({ name: 'Download (RX)', color: rx, fillColor: cssVar('--rx-fill'), fill: area, pts: pts.map(p => [p[0], p[1]]), fmt: fmtBps, p95: st.p95_in }, bar ? { type: 'bar', barDx: -0.25, barW: 0.5, barAlpha: 0.9 } : {}),
        Object.assign({ name: 'Upload (TX)', color: tx, fillColor: cssVar('--tx-fill'), fill: area, pts: pts.map(p => [p[0], p[2]]), fmt: fmtBps, p95: st.p95_out }, bar ? { type: 'bar', barDx: 0.25, barW: 0.5, barAlpha: 0.9 } : {}),
      ];
      if (S.showPeak) {
        series.push({ name: 'Peak RX', color: rx, dash: [2, 3], width: 1.1, alpha: 0.85, pts: pts.map(p => [p[0], p[3]]), fmt: fmtBps });
        series.push({ name: 'Peak TX', color: tx, dash: [2, 3], width: 1.1, alpha: 0.85, pts: pts.map(p => [p[0], p[4]]), fmt: fmtBps });
      }
      const lines = [];
      if (S.show95) {
        if (isNum(st.p95_in)) lines.push({ v: st.p95_in, color: p95c, label: '95th RX ' + fmtBps(st.p95_in) });
        if (isNum(st.p95_out)) lines.push({ v: st.p95_out, color: p95c, label: '95th TX ' + fmtBps(st.p95_out) });
      }
      const empty = !S.live || S.live.ok || pts.length ? (h.ifs && h.ifs.length ? 'Riwayat belum terkumpul untuk rentang ini — tunggu beberapa polling…' : 'Interface WAN belum ditandai. Klik ✎ pada interface WAN di tabel lalu centang “Interface WAN”, atau pilih interface lain di atas.') : 'Router offline — belum ada data.';
      chart.set({ t0: h.start, t1: h.end, step: h.step, series, yfmt: shortBps, lines, emptyText: empty });
      $('#chartTitle').textContent = 'Trafik · ' + (S.src === 'wan' ? 'WAN total (' + wanLabel() + ')' : srcName());
      $('#chartSub').textContent = rangeText() + ' · resolusi ' + fmtStep(h.step) + (bar ? ' · mode batang' : '') + ' · drag untuk zoom';
      legendTraffic(st, rx, tx);
    } else if (S.tab === 'latency') {
      const h = S.extra; if (!h) return chart.set(null);
      const pts = h.points || [], st = h.stats || {};
      const thr = S.th.latency_thr || 150;
      const series = [
        { name: 'RTT rata-rata', color: prim, fillColor: cssVar('--primary-100'), fill: true, pts: pts.map(p => [p[0], p[1]]), fmt: fmtMs, p95: st.rtt_p95 },
        { name: 'RTT maks', color: cssVar('--peak'), dash: [3, 3], width: 1.1, pts: pts.map(p => [p[0], p[2]]), fmt: fmtMs },
        { name: 'Jitter', color: '#8B5CF6', width: 1.3, pts: pts.map(p => [p[0], p[3]]), fmt: fmtMs },
        { name: 'Packet loss', color: bad, type: 'bar', axis: 'right', pts: pts.map(p => [p[0], p[4]]), fmt: v => fmtPct(v, 1) },
      ];
      const lines = [{ v: thr, color: bad, label: 'Ambang ' + thr + ' ms' }];
      if (S.show95 && isNum(st.rtt_p95)) lines.push({ v: st.rtt_p95, color: p95c, label: '95th ' + fmtMs(st.rtt_p95) });
      chart.set({ t0: h.start, t1: h.end, step: h.step, series, yfmt: v => Math.round(v) + '', rfmt: v => Math.round(v) + '%', rFixed: 100, lines, emptyText: 'Belum ada data ping untuk rentang ini.' });
      const tg = (S.ping && S.ping.targets || []).find(x => x.key === S.pingTarget);
      $('#chartTitle').textContent = 'Latensi & Packet Loss · ' + (tg ? tg.name + ' (' + tg.host + ')' : S.pingTarget);
      $('#chartSub').textContent = rangeText() + ' · resolusi ' + fmtStep(h.step) + ' · sumbu kanan = loss %';
      legend([
        { k: 'RTT avg', c: prim, v: fmtMs(st.rtt_avg) }, { k: 'RTT 95th', c: p95c, v: fmtMs(st.rtt_p95) },
        { k: 'Loss avg', c: bad, v: fmtPct(st.loss_avg, 2) }, { k: 'Ambang', c: bad, v: thr + ' ms' },
      ]);
    } else {
      const h = S.extra; if (!h) return chart.set(null);
      const pts = h.points || [];
      const col = i => pts.map(p => [p[0], p[i]]);
      let series, opt;
      if (S.sysView === 'sessions') {
        series = [
          { name: 'PPPoE aktif', color: prim, fill: true, fillColor: cssVar('--primary-100'), pts: col(5), fmt: v => Math.round(v) + ' sesi' },
          { name: 'Hotspot aktif', color: rx, width: 1.6, pts: col(6), fmt: v => Math.round(v) + ' user' },
        ];
        opt = { yfmt: v => Math.round(v) + '', yMin: 5 };
      } else if (S.sysView === 'avail') {
        series = [
          { name: 'Ketersediaan', color: cssVar('--ok'), fill: true, fillColor: cssVar('--ok-bg'), pts: col(7), fmt: v => fmtPct(v, 1) },
        ];
        opt = { yfmt: v => Math.round(v) + '%', yFixed: 100 };
      } else {
        series = [
          { name: 'CPU', color: prim, fill: true, fillColor: cssVar('--primary-100'), pts: col(1), fmt: v => fmtPct(v, 1) },
          { name: 'CPU maks', color: prim, dash: [2, 3], width: 1, alpha: 0.7, pts: col(2), fmt: v => fmtPct(v, 0) },
          { name: 'Memori', color: '#8B5CF6', width: 1.7, pts: col(3), fmt: v => fmtPct(v, 1) },
          { name: 'Storage', color: cssVar('--peak'), width: 1.2, dash: [5, 3], pts: col(9), fmt: v => fmtPct(v, 1) },
          { name: 'Suhu', color: '#F97316', width: 1.5, axis: 'right', pts: col(4), fmt: v => v.toFixed(1) + '°C' },
        ];
        opt = { yfmt: v => Math.round(v) + '%', yFixed: 100, rfmt: v => Math.round(v) + '°' };
      }
      const lines = S.sysView === 'health' ? [{ v: S.th.cpu_thr || 85, color: bad, label: 'Ambang CPU/RAM ' + (S.th.cpu_thr || 85) + '%' }] : [];
      chart.set(Object.assign({ t0: h.start, t1: h.end, step: h.step, series, lines, emptyText: 'Belum ada data sistem untuk rentang ini.' }, opt));
      $('#chartTitle').textContent = 'Sistem · ' + ({ health: 'CPU, Memori, Storage & Suhu', sessions: 'Sesi PPPoE & Hotspot', avail: 'Ketersediaan SNMP' })[S.sysView];
      $('#chartSub').textContent = rangeText() + ' · resolusi ' + fmtStep(h.step);
      const st = h.stats || {};
      legend([
        { k: 'Ketersediaan', c: cssVar('--ok'), v: fmtPct(st.avail, 2) }, { k: 'CPU avg', c: prim, v: fmtPct(st.cpu_avg, 1) },
        { k: 'CPU peak', c: prim, v: fmtPct(st.cpu_peak, 0) },
      ]);
    }
  }
  const fmtStep = s => s >= 86400 ? s / 86400 + (EN ? ' d' : ' hari') : s >= 3600 ? s / 3600 + (EN ? ' h' : ' jam') : s >= 60 ? s / 60 + (EN ? ' min' : ' mnt') : s + (EN ? ' s' : ' dtk');

  function download(name, blob) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const fileStamp = () => { const d = new Date(); return d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()); };
  const slug = s => String(s || '').replace(/[^\w.-]+/g, '_').slice(0, 40);
  $('#btnCsv').addEventListener('click', () => {
    const iso = t => { const d = new Date(t * 1000); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds()); };
    let rows, head;
    if (S.tab === 'traffic') {
      if (!S.hist) return;
      head = ['waktu', 'unix', 'rx_avg_bps', 'tx_avg_bps', 'rx_peak_bps', 'tx_peak_bps'];
      rows = S.hist.points.map(p => [iso(p[0]), p[0], p[1], p[2], p[3], p[4]]);
    } else if (S.tab === 'latency') {
      if (!S.extra) return;
      head = ['waktu', 'unix', 'rtt_ms', 'rtt_max_ms', 'jitter_ms', 'loss_pct'];
      rows = S.extra.points.map(p => [iso(p[0]), p[0], p[1], p[2], p[3], p[4]]);
    } else {
      if (!S.extra) return;
      head = ['waktu', 'unix'].concat(S.extra.fields.slice(1));
      rows = S.extra.points.map(p => [iso(p[0])].concat(p));
    }
    const csv = [head].concat(rows).map(r => r.map(v => v == null ? '' : String(v).includes(',') ? '"' + v + '"' : v).join(',')).join('\r\n');
    download('noc-' + slug(S.live ? S.live.name : S.rid) + '-' + S.tab + '-' + fileStamp() + '.csv', new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    toast('CSV diekspor (' + rows.length + ' baris)', 'ok');
  });
  $('#btnPng').addEventListener('click', () => {
    const c = chart && chart.toPNG(($('#chartTitle').textContent || '') + ' — ' + (S.live ? S.live.name : ''), $('#chartSub').textContent + ' · ' + fmtDT(nowSec()));
    if (!c) return toast('Grafik belum siap', 'warn');
    c.toBlob(b => { download('noc-' + slug(S.live ? S.live.name : S.rid) + '-' + S.tab + '-' + fileStamp() + '.png', b); toast('PNG disimpan', 'ok'); });
  });

  // ---------- tabel interface ----------
  function ifActive(f) { return (f.rin || 0) + (f.rout || 0) > 10000; }
  function ifFiltered() {
    const st = S.live; if (!st) return { all: [], rows: [] };
    const all = st.interfaces || [];
    const q = S.f.q.trim().toLowerCase();
    let rows = all.filter(f => {
      if (S.f.group === 'hidden') { if (!f.hidden) return false; }
      else if (f.hidden) return false;
      if (S.f.status === 'up' && !f.up) return false;
      if (S.f.status === 'down' && f.up) return false;
      if (S.f.status === 'active' && !ifActive(f)) return false;
      if (S.f.group === 'fav' && !f.favorite) return false;
      else if (S.f.group === 'crit' && !(f.critical || f.wan)) return false;
      else if (!['all', 'fav', 'crit', 'hidden'].includes(S.f.group) && f.group !== S.f.group) return false;
      if (q && !((f.name + ' ' + (f.alias || '') + ' ' + (f.snmp_alias || '') + ' ' + f.idx).toLowerCase().includes(q))) return false;
      return true;
    });
    const tr = f => (f.rin || 0) + (f.rout || 0);
    const er = f => (f.ein || 0) + (f.eout || 0) + (f.din || 0) + (f.dout || 0) + ((f.err_in || 0) + (f.err_out || 0) + (f.drop_in || 0) + (f.drop_out || 0)) / 1e9;
    const cmp = {
      traffic: (a, b) => tr(b) - tr(a),
      util: (a, b) => (b.util || 0) - (a.util || 0),
      name: (a, b) => (a.alias || a.name).localeCompare(b.alias || b.name, 'id', { numeric: true }),
      index: (a, b) => (+a.idx) - (+b.idx),
      errors: (a, b) => er(b) - er(a),
      custom: (a, b) => (((a.ord || 1e9)) - ((b.ord || 1e9))) || ((+a.idx) - (+b.idx)),
    }[S.f.sort] || ((a, b) => 0);
    if (S.f.sort === 'custom') rows.sort(cmp); // urutan kustom murni: tanpa pin favorit/WAN
    else rows.sort((a, b) => (b.favorite - a.favorite) || (b.wan - a.wan) || cmp(a, b));
    return { all, rows };
  }
  function renderChips(all) {
    const g = { fav: 0, crit: 0, hidden: 0 };
    for (const f of all) {
      g[f.group] = (g[f.group] || 0) + 1;
      if (f.favorite) g.fav++;
      if (f.critical || f.wan) g.crit++;
      if (f.hidden) g.hidden++;
    }
    document.querySelectorAll('#statusSeg [data-st]').forEach(b => b.classList.toggle('on', b.dataset.st === S.f.status));
    const groups = [['all', 'Semua grup'], ['fav', '★ Favorit'], ['crit', 'Kritis/WAN'], ['hidden', 'Tersembunyi']]
      .concat(Object.keys(GROUP_LABEL).map(k => [k, GROUP_LABEL[k]]));
    const sel = $('#groupSel');
    sel.innerHTML = groups.filter(([v]) => v === 'all' || v === 'fav' || v === 'crit' || g[v] || S.f.group === v)
      .map(([v, l]) => '<option value="' + v + '">' + l + '</option>').join('');
    sel.value = [...sel.options].some(o => o.value === S.f.group) ? S.f.group : 'all';
  }
  $('#statusSeg').addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (!b) return; S.f.status = b.dataset.st; saveFilters(); renderIfaces(); });
  $('#groupSel').addEventListener('change', e => { S.f.group = e.target.value; saveFilters(); renderIfaces(); });
  $('#ifSort').addEventListener('change', e => { S.f.sort = e.target.value; saveFilters(); renderIfaces(); });
  function saveFilters() { LS.set('filters', { status: S.f.status, group: S.f.group, sort: S.f.sort }); }

  function errCell(f) {
    const tot = (f.err_in || 0) + (f.err_out || 0), drp = (f.drop_in || 0) + (f.drop_out || 0);
    const dE = (f.ein || 0) + (f.eout || 0), dD = (f.din || 0) + (f.dout || 0);
    if (f.err_in == null && f.drop_in == null) return '<span class="errs">—</span>';
    return '<span class="errs">' + '<span' + (dE ? ' class="hot"' : '') + ' title="Error RX/TX: ' + (f.err_in || 0) + ' / ' + (f.err_out || 0) + '">E ' + tot.toLocaleString('id-ID') + (dE ? ' (+' + dE + ')' : '') + '</span> · ' +
      '<span' + (dD ? ' class="hot"' : '') + ' title="Discard RX/TX: ' + (f.drop_in || 0) + ' / ' + (f.drop_out || 0) + '">D ' + drp.toLocaleString('id-ID') + (dD ? ' (+' + dD + ')' : '') + '</span></span>';
  }
  function renderIfaces() {
    const st = S.live; if (!st) return;
    if (S.draggingIf) return; // jangan gambar ulang di tengah seretan — merusak drag yang sedang berjalan
    if (S.f.group === 'hidden' && !(st.interfaces || []).some(f => f.hidden)) { S.f.group = 'all'; saveFilters(); }
    const { all, rows } = ifFiltered();
    renderChips(all);
    $('#ifSort').value = S.f.sort;
    const nonDyn = all.filter(f => !f.dynamic);
    const vis = nonDyn.filter(f => !f.hidden);
    $('#ifCount').textContent = vis.filter(f => f.up).length + '/' + vis.length + ' up' + (all.length > nonDyn.length ? ' · ' + (all.length - nonDyn.length) + ' dinamis' : '');
    const admin = isAdmin();
    const shown = rows.slice(0, S.ifLimit);
    if (!shown.length) {
      $('#ifRows').innerHTML = '<tr><td colspan="11"><div class="empty">' + (all.length ? 'Tidak ada interface yang cocok dengan filter.' : 'Belum ada data interface.') + '</div></td></tr>';
    } else {
      $('#ifRows').innerHTML = shown.map(f => {
        const disp = f.alias || f.name;
        const second = [f.alias ? f.name : '', f.snmp_alias && f.snmp_alias !== f.alias ? f.snmp_alias : ''].filter(Boolean).join(' · ');
        const stCls = !f.admin ? 'off' : f.up ? '' : 'down';
        const stTxt = !f.admin ? 'Disabled' : f.up ? 'Up' : 'Down';
        const u = f.util;
        const tags = (f.wan ? '<span class="tag wan">WAN</span>' : '') + (f.critical ? '<span class="tag crit">KRITIS</span>' : '');
        const sel = (S.src === f.idx) ? ' sel' : '';
        const grip = (admin && S.f.sort === 'custom') ? '<span class="drag-h" title="Seret untuk mengubah urutan" role="button" aria-label="Seret untuk mengubah urutan"><svg viewBox="0 0 10 16" width="10" height="16" fill="currentColor" aria-hidden="true"><circle cx="2.5" cy="3" r="1.3"/><circle cx="7.5" cy="3" r="1.3"/><circle cx="2.5" cy="8" r="1.3"/><circle cx="7.5" cy="8" r="1.3"/><circle cx="2.5" cy="13" r="1.3"/><circle cx="7.5" cy="13" r="1.3"/></svg></span>' : '';
        return '<tr data-idx="' + esc(f.idx) + '" class="' + (f.up ? '' : 'is-down') + sel + '">' +
          '<td class="c-fav">' + grip + '<button class="star' + (f.favorite ? ' on' : '') + '" data-act="fav" title="' + (admin ? 'Tandai favorit' : 'Favorit') + '" aria-label="Favorit"' + (admin ? '' : ' disabled') + '>' + ICON.star + '</button></td>' +
          '<td class="c-name"><div class="ifname"><span class="n">' + esc(disp) + ' ' + tags + copyBtn(f.name, 'Salin nama interface') + '</span>' +
          '<span class="a">' + (second ? esc(second) : '<span class="muted">ifIndex ' + esc(f.idx) + '</span>') + '</span></div></td>' +
          '<td class="c-grp" data-l="Grup"><span class="tag">' + esc(GROUP_LABEL[f.group] || f.group) + '</span></td>' +
          '<td class="c-st" data-l="Status"><span class="st ' + stCls + '"><i></i>' + stTxt + '</span></td>' +
          '<td class="c-sp r num" data-l="Link">' + (f.speed ? (f.speed >= 1000 ? f.speed / 1000 + ' Gbps' : f.speed + ' Mbps') : '—') + '</td>' +
          '<td class="c-rx r" data-l="Download"><span class="rate rx">' + fmtBps(f.rin) + '</span></td>' +
          '<td class="c-tx r" data-l="Upload"><span class="rate tx">' + fmtBps(f.rout) + '</span></td>' +
          '<td class="c-util" data-l="Utilisasi">' + (isNum(u) ? '<div class="ubar"><div class="bar"><i class="' + lvl(u) + '" style="width:' + Math.min(100, Math.max(1, u)) + '%"></i></div><span class="p ' + lvl(u) + '">' + u.toFixed(u < 10 ? 1 : 0) + '%</span></div>' : '<span class="muted sm">' + (f.speed ? '—' : 'link speed n/a') + '</span>') + '</td>' +
          '<td class="c-spark" data-l="Tren">' + (f.spark_in ? spark(f.spark_in, f.spark_out) : '<span class="muted sm">—</span>') + '</td>' +
          '<td class="c-err r" data-l="Error / Drop">' + errCell(f) + '</td>' +
          '<td class="c-act">' + (admin ? '<button class="icon-btn row-act" data-act="edit" title="Atur alias, grup, WAN, kritis" aria-label="Edit interface">' + ICON.edit + '</button>' : '') + '</td></tr>';
      }).join('');
    }
    const more = $('#ifMore');
    if (rows.length > shown.length) {
      more.hidden = false;
      more.innerHTML = 'Menampilkan ' + shown.length + ' dari ' + rows.length + ' interface · <a href="#" id="ifMoreBtn">tampilkan semua</a>';
      $('#ifMoreBtn').onclick = e => { e.preventDefault(); S.ifLimit = 100000; renderIfaces(); };
    } else more.hidden = true;
  }
  // Seret & letakkan untuk urutan kustom (hanya aktif saat urutan = Kustom)
  const ifTbody = $('#ifRows');
  ifTbody.addEventListener('mousedown', e => {
    const h = e.target.closest('.drag-h'); if (!h) return;
    const tr = h.closest('tr[data-idx]'); if (tr) tr.draggable = true;
  });
  document.addEventListener('mouseup', () => { ifTbody.querySelectorAll('tr[draggable="true"]').forEach(t => { t.draggable = false; }); });
  ifTbody.addEventListener('dragstart', e => {
    const tr = e.target.closest('tr[data-idx]'); if (!tr || !tr.draggable) return;
    S.draggingIf = tr.dataset.idx;
    tr.classList.add('dragging');
    try { e.dataTransfer.setData('text/plain', tr.dataset.idx); e.dataTransfer.effectAllowed = 'move'; } catch (err) {}
  });
  ifTbody.addEventListener('dragover', e => {
    if (!S.draggingIf) return;
    const tr = e.target.closest('tr[data-idx]');
    if (!tr || tr.dataset.idx === S.draggingIf) return;
    e.preventDefault();
    const r = tr.getBoundingClientRect(), after = (e.clientY - r.top) > r.height / 2;
    ifTbody.querySelectorAll('tr.drop-above, tr.drop-below').forEach(t => { if (t !== tr) t.classList.remove('drop-above', 'drop-below'); });
    tr.classList.toggle('drop-below', after); tr.classList.toggle('drop-above', !after);
    tr.dataset.dropAfter = after ? '1' : '';
  });
  ifTbody.addEventListener('drop', async e => {
    if (!S.draggingIf) return;
    e.preventDefault();
    const tr = e.target.closest('tr[data-idx]');
    const dragIdx = S.draggingIf, after = tr && tr.dataset.dropAfter === '1';
    const targetIdx = tr ? tr.dataset.idx : null;
    S.draggingIf = null;
    ifTbody.querySelectorAll('tr.dragging, tr.drop-above, tr.drop-below').forEach(t => t.classList.remove('dragging', 'drop-above', 'drop-below'));
    if (!targetIdx || targetIdx === dragIdx || !isAdmin()) { renderIfaces(); return; }
    const cmpOrd = (a, b) => (((a.ord || 1e9)) - ((b.ord || 1e9))) || ((+a.idx) - (+b.idx));
    const list = (S.live.interfaces || []).slice().sort(cmpOrd);
    const from = list.findIndex(f => f.idx === dragIdx);
    if (from < 0) { renderIfaces(); return; }
    const [moved] = list.splice(from, 1);
    let to = list.findIndex(f => f.idx === targetIdx);
    if (to < 0) { renderIfaces(); return; }
    if (after) to += 1;
    list.splice(to, 0, moved);
    list.forEach((f, i) => { f.ord = (i + 1) * 10; });
    renderIfaces();
    try { await api('/api/iface_order', { rid: S.rid, order: list.map(f => f.idx) }); toast('Urutan interface disimpan', 'ok', 1500); }
    catch (err) { toast(err.message, 'err'); kick('live'); }
  });
  ifTbody.addEventListener('dragend', () => {
    S.draggingIf = null;
    ifTbody.querySelectorAll('tr.dragging, tr.drop-above, tr.drop-below').forEach(t => t.classList.remove('dragging', 'drop-above', 'drop-below'));
    renderIfaces();
  });
  $('#ifRows').addEventListener('click', async e => {
    const tr = e.target.closest('tr[data-idx]'); if (!tr) return;
    const idx = tr.dataset.idx;
    const f = (S.live.interfaces || []).find(x => x.idx === idx); if (!f) return;
    const act = e.target.closest('[data-act]');
    if (act) {
      e.stopPropagation();
      if (act.dataset.act === 'fav' && isAdmin()) {
        try { await api('/api/iface_meta', { rid: S.rid, idx, favorite: !f.favorite }); f.favorite = !f.favorite; renderIfaces(); toast(f.favorite ? 'Ditandai favorit' : 'Favorit dihapus', 'ok', 1500); }
        catch (err) { toast(err.message, 'err'); }
      } else if (act.dataset.act === 'edit') location.hash = '#/router/' + enc(S.rid) + '/if/' + enc(f.idx);
      return;
    }
    if (e.target.closest('[data-copy]')) return;
    if (S.tab !== 'traffic') { S.tab = 'traffic'; LS.set('tab', S.tab); markChartCtl(); }
    S.src = (S.src === idx) ? 'wan' : idx; S.srcKey = '';
    buildSrcSel(); renderIfaces(); kick('chart'); kick('usage');
    if (window.innerWidth < 768 || $('#chartPanel').getBoundingClientRect().top < 0) $('#chartPanel').scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  // ---------- insiden ----------
  function incHtml(items, showRouter) {
    if (!items.length) return '<div class="empty ok-state"><span class="okring">✓</span><b>' + (S.incState === 'open' ? 'Semua normal' : 'Belum ada kejadian') + '</b><span>' + (S.incState === 'open' ? 'Tidak ada alert aktif' : 'Riwayat insiden masih kosong') + '</span></div>';
    return items.map(i => {
      const open = i.state === 'open';
      const dur = (open ? nowSec() : i.resolved_ts) - i.ts;
      return '<div class="inc sev-' + esc(i.severity) + (open ? '' : ' resolved') + '"><div class="bar"></div><div><div class="tt">' + esc(i.title) + '</div>' +
        '<div class="mm">' + (showRouter ? '<span>' + esc(i.router) + '</span>' : '') + (i.message ? '<span>' + esc(i.message) + '</span>' : '') +
        '<span>' + (open ? 'berlangsung ' : 'durasi ') + fmtDur(dur) + '</span></div></div>' +
        '<div class="rt"><span class="pill ' + (open ? 'open' : 'res') + '">' + (open ? 'AKTIF' : 'SELESAI') + '</span><div style="margin-top:4px">' + fmtShortDT(i.ts) + '</div></div></div>';
    }).join('');
  }
  async function loadIncidents() {
    const rid = S.rid;
    const r = await api('/api/incidents?rid=' + enc(rid) + '&limit=60' + (S.incState === 'open' ? '&state=open' : ''));
    if (rid !== S.rid) return;
    $('#incList').innerHTML = incHtml(r.items, false);
    $$('#incSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === S.incState));
  }
  $('#incSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.incState = b.dataset.v; LS.set('incState', S.incState); kick('inc'); });

  // ---------- ping ----------
  function pingRows(list) {
    if (!list.length) return '<div class="empty">Belum ada target ping. Atur di Pengaturan › Polling &amp; Data.</div>';
    return list.map(p => '<div class="pg"><div class="nm">' + esc(p.name) + '<div class="h"><span class="mono">' + esc(p.host) + '</span>' + copyBtn(p.host, 'Salin IP') + (p.method ? ' · ' + esc(p.method) : '') + '</div></div>' +
      '<div class="m ' + latLvl(p.rtt) + '"><small>RTT</small>' + fmtMs(p.rtt) + '</div>' +
      '<div class="m jit"><small>Jitter</small>' + fmtMs(p.jitter) + '</div>' +
      '<div class="m ' + lossLvl(p.loss) + '"><small>Loss</small>' + fmtPct(p.loss, p.loss % 1 ? 1 : 0) + '</div>' +
      '<div class="spk">' + sparkLine(p.spark, 240, 22) + '</div></div>').join('');
  }
  async function loadPing() {
    const rid = S.rid;
    const r = await api('/api/ping?rid=' + enc(rid === 'overview' ? '' : rid));
    if (rid !== S.rid) return;
    S.ping = r;
    $('#pingList').innerHTML = pingRows(r.targets);
    $('#pingMode').textContent = 'Dari VPS' + (r.mode ? ' · metode ' + r.mode : '');
    if (S.tab === 'latency') buildSrcSel();
  }

  // ---------- kuota ----------
  let usageData = null;
  async function loadUsage() {
    const rid = S.rid, src = S.src;
    const r = await api('/api/usage?rid=' + enc(rid) + '&ifs=' + enc(src));
    if (rid !== S.rid || src !== S.src) return;
    usageData = r; renderUsage();
  }
  function renderUsage() {
    const r = usageData; if (!r) return;
    $('#usageSrc').textContent = 'Sumber: ' + srcName();
    if (!r.ifs || !r.ifs.length) { $('#usageBody').innerHTML = '<div class="empty">Tandai interface WAN untuk menghitung kuota.</div>'; return; }
    const t = r.today || { bin: 0, bout: 0 }, m = r.month || { bin: 0, bout: 0 };
    let quota = '';
    if (r.quota_gb > 0) {
      const used = (m.bin + m.bout) / 1e9, pct = used / r.quota_gb * 100;
      quota = '<div style="margin:2px 0 10px"><div class="sm" style="display:flex;justify-content:space-between"><span>Kuota bulan ini</span><b class="num ' + lvl(pct) + '">' + used.toFixed(1) + ' / ' + r.quota_gb + ' GB (' + pct.toFixed(0) + '%)</b></div><div class="gauge"><i class="' + lvl(pct) + '" style="width:' + Math.min(100, pct) + '%"></i></div></div>';
    }
    const months = r.monthly.slice(-6).reverse();
    $('#usageBody').innerHTML = '<div class="usage-top">' +
      '<div class="ubox"><div class="k">Hari ini</div><div class="v"><span class="rx" style="color:var(--rx)">↓ ' + fmtBytes(t.bin) + '</span><span style="color:var(--tx)">↑ ' + fmtBytes(t.bout) + '</span></div></div>' +
      '<div class="ubox"><div class="k">Bulan ini</div><div class="v"><span style="color:var(--rx)">↓ ' + fmtBytes(m.bin) + '</span><span style="color:var(--tx)">↑ ' + fmtBytes(m.bout) + '</span></div></div></div>' + quota +
      '<canvas class="ucanvas" id="ucv"></canvas>' +
      '<table class="utable"><thead><tr><th>Bulan</th><th>Download</th><th>Upload</th><th>Total</th></tr></thead><tbody>' +
      (months.length ? months.map(x => '<tr><td>' + x.month + '</td><td>' + fmtBytes(x.bin) + '</td><td>' + fmtBytes(x.bout) + '</td><td><b>' + fmtBytes(x.bin + x.bout) + '</b></td></tr>').join('') : '<tr><td colspan="4" class="muted">Belum ada data</td></tr>') +
      '</tbody></table>';
    drawUsageBars($('#ucv'), r.daily.slice(-30));
  }
  function drawUsageBars(cv, days) {
    const w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (!w) return;
    cv.width = w * dpr; cv.height = h * dpr;
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const font = getComputedStyle(document.body).fontFamily;
    g.font = '10px ' + font;
    if (!days.length) { g.fillStyle = cssVar('--muted'); g.fillText(i18('Belum ada data harian'), 6, 16); return; }
    const mx = Math.max.apply(null, days.map(d => Math.max(d.bin, d.bout))) || 1;
    const B = 16, T = 14, H = h - B - T, n = days.length, bw = Math.min(26, (w - 4) / Math.max(n, 7));
    g.fillStyle = cssVar('--muted'); g.textAlign = 'left'; g.fillText((EN ? 'Daily, 30 days · max ' : 'Harian 30 hari · maks ') + fmtBytes(mx), 2, 10);
    const rx = cssVar('--rx'), tx = cssVar('--tx');
    days.forEach((d, i) => {
      const x = 2 + i * bw, hb = d.bin / mx * H, ho = d.bout / mx * H, half = Math.max(1, bw / 2 - 1);
      g.fillStyle = rx; g.fillRect(x, T + H - hb, half, hb);
      g.fillStyle = tx; g.fillRect(x + half, T + H - ho, half, ho);
      if (n <= 31 && (i % Math.ceil(n / 8) === 0 || i === n - 1)) { g.fillStyle = cssVar('--muted'); g.textAlign = 'center'; g.fillText(d.day.slice(8) + '/' + d.day.slice(5, 7), x + bw / 2, h - 3); }
    });
  }
  // =====================================================================
  // OVERVIEW
  // =====================================================================
  async function loadOverview() {
    const o = await api('/api/overview');
    S.ovw = o; S.ovwAt = Date.now();
    if (S.page === 'dasbor') { renderOverview(); renderChecks(); renderSummary(); updateLiveBadge(); }
    else if (S.page === 'router') renderRouterList();
    else if (S.page === 'event') { $('#ovPing').innerHTML = pingRows(o.upstream || []); refilter(); }
  }
  function renderOverview() {
    const o = S.ovw, t = o.totals;
    const up = o.upstream || [];
    const avgRtt = up.filter(p => isNum(p.rtt));
    const ar = avgRtt.length ? avgRtt.reduce((a, p) => a + p.rtt, 0) / avgRtt.length : null;
    $('#ovKpis').innerHTML = [
      kpi('Router online', '<span class="' + (t.offline ? 'lvl-bad' : 'lvl-ok') + '">' + t.online + '</span><small>/' + (t.online + t.offline) + '</small>', t.offline ? offSub(o.routers) : 'semua online', t.offline ? 'bad' : 'ok'),
      kpi('Total download', bpsHtml(t.rin, 'rx'), 'WAN semua router', 'rx'),
      kpi('Total upload', bpsHtml(t.rout, 'tx'), 'WAN semua router', 'tx'),
      kpi('Alert aktif', '<span class="' + (t.open ? 'lvl-bad' : 'lvl-ok') + '">' + t.open + '</span>', t.open ? 'butuh perhatian' : 'tidak ada gangguan', t.open ? 'bad' : 'ok'),
    ].join('');
    if (!o.routers.length) {
      $('#ovGrid').innerHTML = '<div class="panel" style="grid-column:1/-1"><div class="empty"><b>Belum ada router.</b><br>' + (isAdmin() ? 'Klik <b>+ Tambah Router</b> untuk mendaftarkan MikroTik pertama (IP, community SNMP).' : 'Minta admin menambahkan router.') + '</div></div>';
    } else {
      $('#ovGrid').innerHTML = o.routers.map(r => {
        const s = r.sys || {}, w = r.wan || {}, p = r.ping;
        const rc = reachOf(r);
        const state = !r.enabled ? 'off' : r.ok ? 'ok' : r.pending || rc === 'snmp' ? 'warn' : 'bad';
        const stTxt = !r.enabled ? 'NONAKTIF' : r.ok ? 'ONLINE' : r.pending ? 'MENUNGGU' : rc === 'snmp' ? 'SNMP DIAM' : 'OFFLINE';
        const g = (lbl, v, cls) => '<div class="gl"><span>' + lbl + '</span><b class="' + (cls || '') + '">' + v + '</b></div>';
        const durS = v => { if (!isNum(v)) return '—'; const d = Math.floor(v / 86400), h = Math.floor(v % 86400 / 3600), m = Math.floor(v % 3600 / 60); return d ? d + (EN ? 'd ' : 'hr ') + h + (EN ? 'h' : 'j') : h ? h + (EN ? 'h ' : 'j ') + m + 'm' : m + 'm'; };
        const pk = a => (a && a.length) ? Math.max.apply(null, a) : null;
        const av = a => (a && a.length) ? a.reduce((x, y) => x + (y || 0), 0) / a.length : null;
        const area = (a, tx) => {
          const raw = (a || []).filter(x => isNum(x));
          const gid = tx ? 'ovGt' : 'ovGr', vname = tx ? '--tx' : '--rx';
          const head = '<svg class="achart ' + (tx ? 'tx' : 'rx') + '" viewBox="0 0 300 26"><defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(' + vname + ')" stop-opacity=".30"/><stop offset="1" style="stop-color:var(' + vname + ')" stop-opacity="0"/></linearGradient></defs>' +
            '<g class="gl3"><line x1="0" x2="300" y1="6.5" y2="6.5"/><line x1="0" x2="300" y1="13" y2="13"/><line x1="0" x2="300" y1="19.5" y2="19.5"/></g>';
          if (raw.length < 2) return head + '</svg>';
          // moving average jendela 4 untuk menghaluskan garis (data mentah tetap dipakai untuk skala & Puncak)
          const sm = raw.map((_, i) => { const s = Math.max(0, i - 3); const w = raw.slice(s, i + 1); return w.reduce((x, y) => x + y, 0) / w.length; });
          const ymax = (Math.max.apply(null, raw) || 1) * 1.15;
          const W = 300, H = 26;
          const pts = sm.map((x, i) => [i * W / (sm.length - 1), H - 1 - (x / ymax) * (H - 3)]);
          let d = 'M' + pts[0][0].toFixed(1) + ' ' + pts[0][1].toFixed(1);
          for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
            d += 'C' + (p1[0] + (p2[0] - p0[0]) / 6).toFixed(1) + ' ' + (p1[1] + (p2[1] - p0[1]) / 6).toFixed(1) + ' ' + (p2[0] - (p3[0] - p1[0]) / 6).toFixed(1) + ' ' + (p2[1] - (p3[1] - p1[1]) / 6).toFixed(1) + ' ' + p2[0].toFixed(1) + ' ' + p2[1].toFixed(1);
          }
          const last = pts[pts.length - 1];
          return head + '<path class="af" fill="url(#' + gid + ')" d="' + d + 'L300 30 L0 30 Z"/><path class="aglow" d="' + d + '"/><path class="al" d="' + d + '"/>' +
            '<circle class="dotp" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="3"/><circle class="dot" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.4"/></svg>';
        };
        const latCls = ms => !isNum(ms) ? '' : ms <= 50 ? 'lvl-ok' : ms <= 100 ? 'lvl-warn' : 'lvl-bad';
        const lossCls = l => !isNum(l) ? '' : l <= 0 ? 'lvl-ok' : l <= 5 ? 'lvl-warn' : 'lvl-bad';
        const useCls = v => !isNum(v) ? '' : v >= 90 ? 'lvl-bad' : v >= 70 ? 'lvl-warn' : '';
        const ringDash = (pct, C) => (isNum(pct) ? Math.min(100, Math.max(0, pct)) / 100 * C : 0).toFixed(1) + ' ' + C;
        const donut = '<svg class="dn" viewBox="0 0 52 52" width="44" height="44" aria-hidden="true"><defs><linearGradient id="ovCpu" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--cpu1)"/><stop offset="1" style="stop-color:var(--cpu2)"/></linearGradient><linearGradient id="ovRam" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:var(--ram1)"/><stop offset="1" style="stop-color:var(--ram2)"/></linearGradient></defs>' +
          '<circle class="dtrk" cx="26" cy="26" r="22"/><circle class="dval" cx="26" cy="26" r="22" stroke="url(#ovCpu)" stroke-dasharray="' + ringDash(s.cpu, 138.23) + '" transform="rotate(-90 26 26)"/>' +
          '<circle class="dtrk" cx="26" cy="26" r="13"/><circle class="dval" cx="26" cy="26" r="13" stroke="url(#ovRam)" stroke-dasharray="' + ringDash(s.mem, 81.68) + '" transform="rotate(-90 26 26)"/></svg>';
        return '<div class="rcard rcard3' + (state === 'bad' ? ' down' : '') + '" data-rid="' + esc(r.id) + '" tabindex="0" role="button" aria-label="Buka ' + esc(r.name) + '">' +
          '<div class="hd3"><div class="ric"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg></div>' +
          '<span class="nm">' + esc(r.name) + '</span>' +
          (r.open_incidents ? '<span class="pill open">' + r.open_incidents + ' ALERT</span>' : '<span class="pill ' + (state === 'bad' ? 'open' : 'res') + '"><span class="pulse ' + (state === 'off' ? '' : state) + '"></span>' + stTxt + '</span>') +
          '<span class="ip">' + (r.site ? esc(r.site) + ' · ' : '') + '<span class="mono">' + esc(r.host) + '</span>' + copyBtn(r.host, 'Salin IP') + '</span>' +
          '<div class="mini"><span>Latency <b class="' + (p ? latCls(p.rtt) : '') + '">' + (p ? fmtMs(p.rtt) : '—') + '</b></span>' +
          '<span>Loss <b class="' + (p ? lossCls(p.loss) : '') + '">' + (p ? fmtPct(p.loss) : '—') + '</b></span>' +
          '<span>IF <b>' + r.ifs_up + '/' + r.ifs_total + '</b></span>' +
          (isNum(s.temp) ? '<span>Suhu <b class="' + (s.temp >= 50 ? 'lvl-warn' : '') + '">' + s.temp.toFixed(0) + '°C</b></span>' : '') +
          '<span>Uptime <b>' + durS(s.uptime) + '</b></span></div></div>' +
          (r.ok ? '<div class="row3"><div class="cell tp rx"><div class="tp-h"><span class="k">↓ Download WAN</span></div><div class="v">' + fmtBps(w.rin) + '</div>' + area(w.spark_in) +
            '<div class="foot"><span>Puncak <b>' + fmtBps(pk(w.spark_in)) + '</b></span><span>Rata-rata <b>' + fmtBps(av(w.spark_in)) + '</b></span></div></div>' +
            '<div class="cell tp tx"><div class="tp-h"><span class="k">↑ Upload WAN</span></div><div class="v">' + fmtBps(w.rout) + '</div>' + area(w.spark_out, true) +
            '<div class="foot"><span>Puncak <b>' + fmtBps(pk(w.spark_out)) + '</b></span><span>Rata-rata <b>' + fmtBps(av(w.spark_out)) + '</b></span></div></div>' +
            '<div class="cell usr"><div class="k">PPPoE</div><div class="v pppoe">' + (isNum(s.pppoe) ? s.pppoe : '—') + '</div><div class="s">Sesi aktif</div></div>' +
            '<div class="cell usr" title="' + esc(s.hotspot_note || '') + '"><div class="k">Hotspot</div><div class="v hotspot">' + (isNum(s.hotspot) ? s.hotspot : '—') + '</div><div class="s">User online</div></div>' +
            '<div class="cell dnw">' + donut + '<div class="dt"><span class="cpu"><i></i>CPU <b class="' + useCls(s.cpu) + '">' + fmtPct(s.cpu) + '</b></span><span class="ram"><i></i>RAM <b class="' + useCls(s.mem) + '">' + fmtPct(s.mem) + '</b></span></div></div></div>'
            : '<div class="down-row"><div class="banner ' + (state === 'warn' || state === 'off' ? 'warn' : 'err') + '">' + esc(!r.enabled ? 'Router dinonaktifkan' : r.error || 'Menunggu polling pertama…') + (r.last_ok ? ' · terakhir online ' + ago(r.last_ok) : '') + '</div>' +
              (isAdmin() && state === 'bad' ? '<button class="btn sm" data-test="' + esc(r.id) + '">Uji SNMP</button>' : '') + '</div>') +
          '</div>';
      }).join('');
    }
    refilter();
  }
  $('#ovGrid').addEventListener('click', e => {
    if (e.target.closest('[data-copy]')) return;
    const tb = e.target.closest('[data-test]');
    if (tb) { const r = (S.routers || []).find(x => x.id === tb.dataset.test); if (r) snmpTest(r); return; } const c = e.target.closest('[data-rid]'); if (c) goRouter(c.dataset.rid); });
  $('#ovGrid').addEventListener('keydown', e => { if (e.key === 'Enter') { const c = e.target.closest('[data-rid]'); if (c) goRouter(c.dataset.rid); } });
  // Pemakaian data WAN per router untuk rentang di header, urut dari terbesar
  async function loadOvUsage() {
    const rng = S.ovRange;
    const r = await api('/api/overview/usage?range=' + rng);
    if (rng !== S.ovRange) return;
    S.ovUseData = r.routers || [];
    renderOvUsage(); renderSummary();
  }
  function renderOvUsage() {
    $('#ovUseRange').textContent = 'Per router, ' + (RANGE_LABEL[S.ovRange] || '') + ' terakhir';
    const rows = (S.ovUseData || []).map(x => ({ x, i: x.bin || 0, o: x.bout || 0 })).map(z => Object.assign(z, { t: z.i + z.o }));
    rows.sort((a, b) => b.t - a.t);
    const max = Math.max(1, ...rows.map(z => z.t));
    const sum = rows.reduce((a, z) => a + z.t, 0), si = rows.reduce((a, z) => a + z.i, 0), so = rows.reduce((a, z) => a + z.o, 0);
    if (!rows.length) { $('#ovUseBody').innerHTML = '<div class="empty">Belum ada router.</div>'; return; }
    $('#ovUseBody').innerHTML = '<div class="itable-wrap"><table class="itable use-t"><thead><tr><th>Router</th><th class="r num">↓ Download</th><th class="r num">↑ Upload</th><th class="r num">Total</th><th class="r num hide-sm">Puncak ↓ / ↑</th><th class="bar-c">Porsi</th></tr></thead><tbody>' +
      rows.map(z => '<tr data-rid="' + esc(z.x.id) + '" class="click"><td><b>' + esc(z.x.name) + '</b>' + (z.x.site ? ' <span class="muted sm">' + esc(z.x.site) + '</span>' : '') +
        (z.x.wan ? '' : ' <span class="muted sm">· WAN belum diatur</span>') + '</td>' +
        '<td class="r num rx">' + fmtBytes(z.i) + '</td><td class="r num tx">' + fmtBytes(z.o) + '</td><td class="r num"><b>' + fmtBytes(z.t) + '</b></td>' +
        '<td class="r num hide-sm muted">' + (isNum(z.x.peak_in) ? fmtBps(z.x.peak_in) + ' / ' + fmtBps(z.x.peak_out) : '—') + '</td>' +
        '<td class="bar-c"><div class="ubw"><div class="ubar"><i class="rx" style="width:' + (100 * z.i / max).toFixed(1) + '%"></i><i class="tx" style="width:' + (100 * z.o / max).toFixed(1) + '%"></i></div><span class="muted sm">' + (sum ? (100 * z.t / sum).toFixed(0) : 0) + '%</span></div></td></tr>').join('') +
      '</tbody><tfoot><tr><td>Semua router</td><td class="r num rx">' + fmtBytes(si) + '</td><td class="r num tx">' + fmtBytes(so) + '</td><td class="r num"><b>' + fmtBytes(sum) + '</b></td><td class="hide-sm"></td><td></td></tr></tfoot></table></div>';
    refilter();
  }
  $('#ovUseBody').addEventListener('click', e => { const tr = e.target.closest('tr[data-rid]'); if (tr) goRouter(tr.dataset.rid); });
  async function loadOvIncidents() {
    const rq = S.evRid ? '&rid=' + enc(S.evRid) : '';
    const r = await api('/api/incidents?limit=200' + rq + (S.ovIncState === 'open' ? '&state=open' : ''));
    if (S.page !== 'event') return;
    const keep = S.incState; S.incState = S.ovIncState;
    let html = incHtml(r.items, true);
    if (S.ovIncState === 'open' && !r.items.length) {
      try {
        const rec = await api('/api/incidents?limit=5' + rq);
        if (S.page !== 'event') return;
        if (rec.items && rec.items.length) html = '<div class="okline"><span class="okring sm">✓</span><div><b>Semua normal</b><span>Tidak ada alert aktif</span></div></div><div class="inc-sub">Kejadian terakhir</div>' + incHtml(rec.items, true);
      } catch (e) { /* abaikan: tetap tampilkan status normal */ }
    }
    $('#ovIncList').innerHTML = html;
    $('#evSum').textContent = r.items.length + (S.ovIncState === 'open' ? ' kejadian aktif' : ' kejadian') + ' · ' + (S.evRid ? routerName(S.evRid) : 'semua router');
    refilter();
    S.incState = keep;
    $$('#ovIncSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === S.ovIncState));
  }
  $('#ovIncSeg').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.ovIncState = b.dataset.v; LS.set('ovIncState', S.ovIncState); kick('ovinc'); });

  // =====================================================================
  // DASBOR · DAFTAR ROUTER · EVENT LOG
  // =====================================================================
  S.ovRange = LS.get('ovRange', 86400);
  S.evRid = '';
  function showDasbor() {
    if (!S.ovw) {
      $('#ovKpis').innerHTML = Array.from({ length: 4 }, () => '<div class="kpi"><span class="skel skel-line" style="width:60%"></span><span class="skel skel-v"></span></div>').join('');
      $('#ovGrid').innerHTML = Array.from({ length: 2 }, () => '<div class="rcard" style="height:120px"><span class="skel skel-block"></span></div>').join('');
    } else renderOverview();
    markOvRange();
    job('ovw', 5000, loadOverview);
    job('dinc', 15000, loadDashIncidents);
    job('ovuse', 30000, loadOvUsage);
    if (isAdmin()) job('dset', 120000, async () => { S.settings = await api('/api/settings'); renderSummary(); });
    tick();
  }
  function markOvRange() { $$('#ovRange button').forEach(b => b.classList.toggle('on', +b.dataset.r === S.ovRange)); }
  $('#ovRange').addEventListener('click', e => {
    const b = e.target.closest('button[data-r]'); if (!b) return;
    S.ovRange = +b.dataset.r; LS.set('ovRange', S.ovRange); markOvRange(); kick('ovuse');
  });
  async function loadDashIncidents() {
    const r = await api('/api/incidents?state=open&limit=20');
    S.dashInc = r.items || [];
    if (S.page === 'dasbor') { renderChecks(); renderSummary(); }
  }
  const SEV = { critical: ['crit', 'KRITIS'], major: ['crit', 'MAYOR'], warning: ['warn', 'PERIKSA'], info: ['info', 'INFO'] };
  // Daftar "Perlu diperhatikan": tiap baris cukup diklik → pop-up rincian dengan satu tombol tindakan.
  // "1 offline · 1 SNMP diam" — membedakan router mati dari SNMP yang tidak menjawab
  function offSub(rs) {
    const bad = rs.filter(r => r.enabled && !r.ok && !r.pending);
    const sn = bad.filter(r => reachOf(r) === 'snmp').length, off = bad.length - sn;
    return [off ? off + ' router offline' : '', sn ? sn + ' SNMP diam' : ''].filter(Boolean).join(' · ');
  }
  function renderChecks() {
    const o = S.ovw; if (!o) return;
    const items = [];
    const admin = isAdmin();
    const goRouter = id => () => { location.hash = '#/router/' + enc(id); };
    // Router yang offline sudah punya baris sendiri; alert "router tidak terjangkau"-nya tidak diulang.
    const down = {};
    for (const i of (S.dashInc || [])) if ((i.kind === 'router_down' || i.kind === 'snmp_down') && i.rid) down[i.rid] = i;
    const RKINDS = ['router_down', 'snmp_down', 'loss', 'latency'];
    for (const r of o.routers) {
      if (r.enabled && !r.ok && !r.pending) {
        const inc = down[r.id], rc = reachOf(r);
        const since = inc ? ' · berlangsung ' + fmtDur(nowSec() - inc.ts) : r.last_ok ? ' · terakhir online ' + ago(r.last_ok) : ' · belum pernah terhubung';
        const R = {
          snmp: { lv: 1, tag: ['warn', 'SNMP'], t: 'SNMP ' + r.name + ' tidak menjawab',
            d: 'Router membalas ping' + (r.ping && isNum(r.ping.rtt) ? ' (' + r.ping.rtt.toFixed(1) + ' ms)' : '') + ' · ' + (r.error || 'SNMP tidak menjawab') + since,
            hint: 'Router hidup; hanya SNMP yang tidak menjawab. Periksa di MikroTik: SNMP aktif, community sama, dan IP server diizinkan (firewall UDP 161).' },
          offline: { lv: 0, tag: ['crit', 'OFFLINE'], t: r.name + ' offline',
            d: 'Tidak membalas ping maupun SNMP' + since,
            hint: 'Router mati atau jaringannya putus. Periksa listrik, koneksi internet, atau tunnel VPN router.' },
          unknown: { lv: 0, tag: ['crit', 'OFFLINE'], t: r.name + ' tidak terjangkau',
            d: (r.error || 'SNMP tidak menjawab') + since,
            hint: 'Ping untuk router ini tidak aktif, jadi belum bisa dibedakan apakah router mati atau hanya SNMP-nya yang tidak menjawab. Aktifkan ping di pengaturan router.' },
        }[rc];
        items.push({ lv: R.lv, tag: R.tag, t: R.t, d: R.d, hint: R.hint,
          act: admin ? { label: 'Uji SNMP', run: () => { const x = (S.routers || []).find(y => y.id === r.id); if (x) snmpTest(x); } } : { label: 'Buka router', run: goRouter(r.id) } });
      } else if (r.enabled && r.pending) items.push({ lv: 3, tag: ['info', 'MENUNGGU'], t: r.name + ' menunggu polling pertama', d: r.host });
      else if (r.ok && !r.wan.n) items.push({ lv: 2, tag: ['warn', 'PERIKSA'], t: 'Interface WAN ' + r.name + ' belum ditandai', d: 'Angka download/upload, kuota, dan alert WAN memakai tebakan otomatis.', act: { label: 'Atur', run: goRouter(r.id) } });
    }
    for (const i of (S.dashInc || []).filter(i => !(RKINDS.includes(i.kind) && o.routers.some(r => r.id === i.rid && r.enabled && !r.ok && !r.pending))).slice(0, 8)) {
      const sv = SEV[i.severity] || SEV.warning;
      const x = { lv: sv[0] === 'crit' ? 1 : 2, tag: sv, t: i.title, d: [i.router, i.message, 'berlangsung ' + fmtDur(nowSec() - i.ts)].filter(Boolean).join(' · '),
        act: i.rid ? { label: 'Buka router', run: goRouter(i.rid) } : { label: 'Buka event log', run: () => { location.hash = '#/event'; } } };
      // Interface kritis/WAN mati: bila memang tidak dipakai lagi (mis. WAN pindah ke port lain), cukup berhenti dipantau
      if (i.kind === 'iface_down' && i.rid && i.idx && admin) {
        x.hint = 'Bila interface ini memang sudah tidak dipakai (misalnya WAN pindah ke port lain), klik Berhenti pantau: tanda Kritis/WAN dilepas dan alert ini ditutup. Jangan lupa tandai interface penggantinya sebagai WAN di halaman router.';
        x.act = { label: 'Berhenti pantau', run: () => stopWatchIface(i) };
      }
      items.push(x);
    }
    if (S.me.initial_password && admin) items.push({ lv: 2, tag: ['warn', 'PERIKSA'], t: 'Masih memakai sandi awal', d: 'Ganti sandi admin agar panel aman.', act: { label: 'Ganti sandi', run: () => { location.hash = '#/akun'; } } });
    items.sort((a, b) => a.lv - b.lv);
    S.chkItems = items;
    const crit = items.filter(x => x.tag[0] === 'crit').length, warn = items.filter(x => x.tag[0] === 'warn').length;
    $('#chkSum').textContent = crit + warn ? (crit ? crit + ' kritis · ' : '') + warn + ' perlu diperiksa' : 'tidak ada masalah mendesak';
    const chev = '<svg class="noc-chk-go" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    $('#checks').innerHTML = items.length ? items.map((x, i) => '<div class="noc-chk' + (x.act ? ' is-link" role="button" tabindex="0" data-i="' + i + '"' : '"') + '><span class="tag ' + x.tag[0] + '">' + x.tag[1] + '</span><div class="noc-chk-b"><b>' + esc(x.t) + '</b>' +
      (x.d ? '<div class="muted">' + esc(x.d) + '</div>' : '') + '</div>' + (x.act ? chev : '') + '</div>').join('')
      : '<div class="noc-chk"><span class="tag ok">AMAN</span><div class="noc-chk-b"><b>Semua normal</b><div class="muted">Semua router online dan tidak ada alert aktif.</div></div></div>';
  }
  async function stopWatchIface(i) {
    try {
      await api('/api/iface_meta', { rid: i.rid, idx: String(i.idx), critical: false, wan: false });
      await resultDlg('ok', 'Berhasil', 'Interface tidak dipantau lagi. Alert-nya tertutup pada polling berikutnya.');
      kick('ovw'); setTimeout(() => kick('dinc'), 6000);
    } catch (e) {
      await resultDlg('err', 'Gagal', '<p>' + esc(e.message) + '</p><p class="muted">Tidak ada yang diubah.</p>');
    }
  }
  async function openCheck(i) {
    const x = (S.chkItems || [])[i]; if (!x || !x.act) return;
    const msg = '<p><span class="tag ' + x.tag[0] + '">' + esc(x.tag[1]) + '</span></p>' + (x.d ? '<p>' + esc(x.d) + '</p>' : '') + (x.hint ? '<p class="muted">' + esc(x.hint) + '</p>' : '');
    const c = await confirmDlg(x.t, msg, x.act.label, false, '', 'Tutup');
    if (c.ok) x.act.run();
  }
  $('#checks').addEventListener('click', e => { const el = e.target.closest('[data-i]'); if (el) openCheck(+el.dataset.i); });
  $('#checks').addEventListener('keydown', e => {
    const el = e.target.closest('[data-i]');
    if (el && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); openCheck(+el.dataset.i); }
  });
  function renderSummary() {
    const o = S.ovw; if (!o) return;
    const t = o.totals;
    const card = (href, title, dot, rows) => '<a class="noc-sum panel" href="' + href + '"><div class="noc-sum-h"><span class="noc-dot ' + dot + '"></span><h2>' + title + '</h2><span class="noc-sum-go">Lihat →</span></div>' +
      '<div class="noc-sum-rows">' + rows.map(r => '<div><span class="muted">' + r[0] + '</span><b>' + r[1] + '</b></div>').join('') + '</div></a>';
    const sum = (k) => o.routers.reduce((a, r) => a + (isNum(r.sys[k]) ? r.sys[k] : 0), 0);
    const ifUp = o.routers.reduce((a, r) => a + r.ifs_up, 0), ifAll = o.routers.reduce((a, r) => a + r.ifs_total, 0);
    const use = S.ovUseData || [];
    const ui = use.reduce((a, x) => a + (x.bin || 0), 0), uo = use.reduce((a, x) => a + (x.bout || 0), 0);
    const inc = S.dashInc || [];
    const st = S.settings || {}, al = st.alerts || {};
    const ch = [al.telegram_enabled ? 'Telegram' : '', al.webhook_enabled ? 'Webhook' : ''].filter(Boolean).join(' + ');
    $('#summary').innerHTML =
      card('#/router', 'Router', t.offline ? 'bad' : 'ok', [
        ['Online', t.online + ' / ' + (t.online + t.offline)], ['Interface up', ifUp + ' / ' + ifAll],
        ['Sesi PPPoE · Hotspot', sum('pppoe') + ' · ' + sum('hotspot')]]) +
      card('#/trafik', 'Trafik semua router', 'ok', [
        ['Download saat ini', '<span class="mono">' + fmtBps(t.rin) + '</span>'], ['Upload saat ini', '<span class="mono">' + fmtBps(t.rout) + '</span>'],
        ['Volume ' + (RANGE_LABEL[S.ovRange] || ''), '<span class="mono">' + fmtBytes(ui + uo) + '</span>']]) +
      card('#/event', 'Event log &amp; alert', inc.length ? 'bad' : 'ok', [
        ['Alert aktif', inc.length ? '<span class="lvl-bad">' + inc.length + '</span>' : '0'],
        ['Terbaru', inc.length ? esc(inc[0].title).slice(0, 38) : 'tidak ada'],
        ['Upstream', (o.upstream || []).length + ' target']]) +
      (isAdmin() ? card('#/alert', 'Alert &amp; notifikasi', ch ? 'ok' : 'warn', [
        ['Kanal notifikasi', ch || '<span class="lvl-warn">belum aktif</span>'], ['Ambang CPU · RAM', (al.cpu_thr || S.th.cpu_thr || '—') + '% · ' + (al.ram_thr || S.th.ram_thr || '—') + '%'],
        ['Cooldown', isNum(al.cooldown) ? al.cooldown + ' dtk' : '—']]) : '') +
      card(isAdmin() ? '#/polling' : '#/diagnostik', isAdmin() ? 'Polling &amp; data' : 'Diagnostik', 'ok', [
        ['Interval polling', S.me.poll_interval + ' dtk'], ['Interval ping', S.me.ping_interval + ' dtk'], ['Zona waktu', 'UTC' + (S.me.tz_offset_min >= 0 ? '+' : '') + (S.me.tz_offset_min / 60)]]) +
      card('#/akun', 'Akun', S.me.initial_password ? 'warn' : 'ok', [
        ['Masuk sebagai', esc(S.me.user)], ['Role', esc(S.me.role)], ['Versi', 'v' + esc(S.me.version)]]);
    refilter();
  }

  // ---------- daftar router ----------
  function showRouterList() {
    const ps = S.me.panel_mode ? S.me.panel_sync || {} : null;
    const pn = $('#panelNote');
    pn.hidden = !(ps && isAdmin());
    if (ps) {
      pn.className = 'banner ' + (ps.ok === false ? 'warn' : 'info');
      pn.innerHTML = 'Klik <b>+ Tambah Router</b> lalu pilih router dari panel: nama dan IP VPN terisi otomatis. Router bertanda <b>panel</b> mengikuti nama/IP di panel dan ikut terhapus bila dihapus di panel.' + (ps.ok === false ? ' Sinkron terakhir gagal: ' + esc(ps.error || '') : '');
    }
    renderRouterList();
    job('ovw', 5000, loadOverview);
    job('rl', 30000, loadRouters);
    tick();
  }
  function renderRouterList() {
    if (S.page !== 'router') return;
    const ov = S.ovw ? Object.fromEntries(S.ovw.routers.map(r => [r.id, r])) : {};
    const admin = isAdmin();
    const list = S.routers || [];
    if (!list.length) {
      $('#rtRows').innerHTML = '<tr><td colspan="8"><div class="empty"><b>Belum ada router.</b><br>' + (admin ? 'Klik <b>+ Tambah Router</b> untuk mendaftarkan MikroTik pertama.' : 'Minta admin menambahkan router.') + '</div></td></tr>';
      return;
    }
    $('#rtRows').innerHTML = list.map(r => {
      const o = ov[r.id] || {};
      const s = o.sys || {}, w = o.wan || {}, p = o.ping;
      const stt = !r.enabled ? '<span class="st off"><i></i>nonaktif</span>' : o.ok ? '<span class="st"><i></i>online</span>' : o.pending ? '<span class="st warn"><i></i>menunggu</span>' : o.id ? '<span class="st bad"><i></i>offline</span>' : '—';
      return '<tr data-rid="' + esc(r.id) + '"><td><b>' + esc(r.name) + '</b>' + (r.managed ? ' <span class="tag" title="Diambil otomatis dari panel: nama dan IP dikunci">panel</span>' : '') + (r.site ? '<div class="muted sm">' + esc(r.site) + '</div>' : '') + '</td>' +
        '<td class="mono">' + esc(r.host) + ':' + r.snmp_port + '</td><td>' + stt + '</td>' +
        '<td class="r mono">' + (o.ok ? '<span class="lvl-ok" style="color:var(--rx)">' + fmtBps(w.rin) + '</span> / <span style="color:var(--tx)">' + fmtBps(w.rout) + '</span>' : '<span class="muted">—</span>') + '</td>' +
        '<td class="r mono">' + (o.ok ? fmtPct(s.cpu) + ' · ' + fmtPct(s.mem) : '—') + '</td>' +
        '<td class="r mono">' + (p ? '<span class="' + latLvl(p.rtt) + '">' + fmtMs(p.rtt) + '</span>' : '—') + '</td>' +
        '<td class="r">' + (o.open_incidents ? '<span class="tag crit">' + o.open_incidents + '</span>' : '<span class="muted">0</span>') + '</td>' +
        '<td class="r"><span class="act">' + (admin ? '<button class="btn sm ghost" data-tst="' + esc(r.id) + '">Uji</button><a class="btn sm" href="#/router/' + enc(r.id) + '/edit">Edit</a>' +
          (r.managed ? '' : '<button class="btn sm ghost" data-del="' + esc(r.id) + '" style="color:var(--bad)">Hapus</button>') : '<a class="btn sm" href="#/router/' + enc(r.id) + '">Buka</a>') + '</span></td></tr>';
    }).join('');
    refilter();
  }
  $('#rtRows').addEventListener('click', async e => {
    if (e.target.closest('a')) return;
    const t = e.target.closest('[data-tst]');
    if (t) { snmpTest((S.routers || []).find(r => r.id === t.dataset.tst)); return; }
    const d = e.target.closest('[data-del]');
    if (d) {
      const r = (S.routers || []).find(x => x.id === d.dataset.del); if (!r) return;
      const ok = await act({
        title: 'Hapus router ' + r.name + '?', danger: true, yes: 'Hapus router',
        msg: '<p><b>' + esc(r.name) + '</b> (<span class="mono">' + esc(r.host) + '</span>) berhenti dipantau dan hilang dari semua halaman.</p><p class="muted">Bila kotak di bawah tidak dicentang, riwayat trafiknya tetap tersimpan di database.</p>',
        extra: 'Hapus juga seluruh riwayat trafik router ini dari database',
        run: purge => api('/api/routers/delete', { id: r.id, purge }),
        ok: 'Router dihapus', okMsg: 'Router ' + r.name + ' tidak lagi dipantau.', fail: 'Router tidak terhapus',
      });
      if (ok) { await loadRouters(); renderRouterList(); kick('ovw'); }
      return;
    }
    const tr = e.target.closest('tr[data-rid]'); if (tr) goRouter(tr.dataset.rid);
  });

  // ---------- event log semua router ----------
  function showEvent() {
    $$('#ovIncSeg button').forEach(b => b.classList.toggle('on', b.dataset.v === S.ovIncState));
    job('ovinc', 15000, loadOvIncidents);
    job('ovw', 10000, loadOverview);
    tick();
  }
  $('#evRouter').addEventListener('change', e => { S.evRid = e.target.value; kick('ovinc'); });
  $('#pageActions').addEventListener('click', async e => {
    if (e.target.closest('#btnIncClear')) {
      const r = await act({
        title: 'Bersihkan event log?', danger: true, yes: 'Hapus yang selesai',
        msg: '<p>Semua kejadian yang sudah <b>selesai</b> dihapus dari event log (semua router).</p><p class="muted">Alert yang masih aktif tidak ikut terhapus. Tindakan ini tidak bisa dibatalkan.</p>',
        run: () => api('/api/incidents/clear', {}), ok: 'Event log dibersihkan', okMsg: r => r.deleted + ' kejadian selesai dihapus.', fail: 'Gagal membersihkan',
      });
      if (r) kick('ovinc');
    } else if (e.target.closest('#btnUserNew')) {
      const f = $('#uForm'); if (f) { f.reset(); f.username.readOnly = false; $('#uLegend').textContent = 'Tambah pengguna'; f.scrollIntoView({ behavior: 'smooth' }); setTimeout(() => f.username.focus(), 300); }
    }
  });
  // =====================================================================
  // TRAFIK SEMUA ROUTER (WAN)
  // =====================================================================
  const TRF_PAL = {
    light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
    dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
  };
  const TRF_TOP = 8;
  let trfChart = null;
  S.trfMode = LS.get('trfMode', 'total');
  S.trfSort = LS.get('trfSort', 'total');
  S.trf95 = LS.get('trf95', true) !== false;
  function ensureTrfChart() {
    if (trfChart) return;
    trfChart = new TChart($('#trfWrap'), {
      onZoom: (a, b) => { S.zoom = [a, b]; markRange(); kick('trf'); },
      onReset: () => { if (S.zoom) { S.zoom = null; markRange(); kick('trf'); } },
    });
  }
  function showTraffic() {
    ensureTrfChart();
    markRange(); markTrfCtl();
    if (!S.trf) {
      $('#trfKpis').innerHTML = Array.from({ length: 4 }, () => '<div class="kpi"><span class="skel skel-line" style="width:60%"></span><span class="skel skel-v"></span></div>').join('');
      $('#trfBody').innerHTML = '<span class="skel skel-line"></span>';
      trfChart.set(null);
    }
    job('trf', () => S.zoom ? 3600000 : S.range <= 3600 ? 15000 : S.range <= 86400 ? 30000 : 120000, loadTraffic);
    tick();
  }
  async function loadTraffic() {
    const q = rangeQS();
    const r = await api('/api/traffic/all?' + q);
    if (S.page !== 'trafik' || q !== rangeQS()) return;
    S.trf = r;
    renderTrafficKpis(); drawTraffic(); renderTrafficTable();
  }
  function markTrfCtl() {
    $$('#trfMode button').forEach(b => b.classList.toggle('on', b.dataset.m === S.trfMode));
    $('#trf95').classList.toggle('on', S.trf95);
    $('#trf95').hidden = S.trfMode !== 'total';
    $('#trfZoomReset').hidden = !S.zoom;
  }
  // router dengan warna sendiri: 8 terbesar (volume), warna mengikuti urutan router di konfigurasi agar stabil
  function trfTop() {
    const t = S.trf; if (!t) return { top: [], rest: [] };
    const vol = r => (r.bin || 0) + (r.bout || 0);
    const ranked = t.routers.slice().sort((a, b) => vol(b) - vol(a));
    const top = ranked.slice(0, TRF_TOP).filter(r => vol(r) > 0 || ranked.length <= TRF_TOP);
    const ids = new Set(top.map(r => r.id));
    const pal = TRF_PAL[document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light'];
    const order = t.routers.filter(r => ids.has(r.id));
    order.forEach((r, i) => { r._c = pal[i % pal.length]; });
    return { top: order, rest: t.routers.filter(r => !ids.has(r.id)) };
  }
  function renderTrafficKpis() {
    const t = S.trf, st = t.stats || {};
    const n = t.routers.length, all = n + t.skipped.length;
    const at = v => isNum(v) ? fmtShortDT(v) : '—';
    $('#trfMeta').textContent = 'WAN ' + n + ' router · ' + rangeText() + ' · resolusi ' + fmtStep(t.step);
    $('#trfKpis').innerHTML = [
      kpi('Total download', '<span class="num">' + fmtBytes(st.bytes_in) + '</span>', 'rata-rata ' + fmtBps(st.avg_in), 'rx'),
      kpi('Total upload', '<span class="num">' + fmtBytes(st.bytes_out) + '</span>', 'rata-rata ' + fmtBps(st.avg_out), 'tx'),
      kpi('Trafik saat ini', '<span class="num rx">↓ ' + fmtBps(st.now_in) + '</span>', '<span class="tx">↑ ' + fmtBps(st.now_out) + '</span>'),
      kpi('Puncak gabungan', '<span class="num">↓ ' + fmtBps(st.peak_in) + '</span>', at(st.peak_in_t) + ' · ↑ ' + fmtBps(st.peak_out)),
    ].join('');
    $('#trfNote').innerHTML = n < all ? '<b>' + (all - n) + ' router tidak dihitung</b> karena interface WAN belum ditandai: ' +
      t.skipped.map(r => '<a href="#" data-rid="' + esc(r.id) + '">' + esc(r.name) + '</a>').join(', ') + '. Buka router lalu tandai interface WAN (✎ → “Interface WAN”).' : '';
    $('#trfNote').hidden = n >= all;
  }
  function drawTraffic() {
    const t = S.trf; if (!t || !trfChart) return;
    const rx = cssVar('--rx'), tx = cssVar('--tx'), p95c = cssVar('--p95');
    const st = t.stats || {};
    const empty = t.routers.length ? 'Riwayat belum terkumpul untuk rentang ini — tunggu beberapa polling…' : 'Belum ada router dengan interface WAN.';
    let series = [], lines = [];
    if (S.trfMode === 'total') {
      series = [
        { name: 'Download (RX)', color: rx, fillColor: cssVar('--rx-fill'), fill: true, pts: t.total.map(p => [p[0], p[1]]), fmt: fmtBps, p95: st.p95_in },
        { name: 'Upload (TX)', color: tx, fillColor: cssVar('--tx-fill'), fill: true, pts: t.total.map(p => [p[0], p[2]]), fmt: fmtBps, p95: st.p95_out },
      ];
      if (S.trf95) {
        if (isNum(st.p95_in)) lines.push({ v: st.p95_in, color: p95c, label: '95th RX ' + fmtBps(st.p95_in) });
        if (isNum(st.p95_out)) lines.push({ v: st.p95_out, color: p95c, label: '95th TX ' + fmtBps(st.p95_out) });
      }
      $('#trfTitle').textContent = 'Trafik WAN gabungan';
      $('#trfSub').textContent = rangeText() + ' · drag untuk zoom';
      $('#trfLegend').className = 'chart-legend lt';
      const row = (name, c, a, p, q, v) => '<div class="lt-n"><i style="background:' + c + '"></i>' + name + '</div><div>' + a + '</div><div>' + p + '</div><div>' + q + '</div><div>' + v + '</div>';
      $('#trfLegend').innerHTML = '<div class="lt-h"></div><div class="lt-h">Rata-rata</div><div class="lt-h">Puncak</div><div class="lt-h">95th</div><div class="lt-h">Volume</div>' +
        row('Download', rx, fmtBps(st.avg_in), fmtBps(st.peak_in), fmtBps(st.p95_in), fmtBytes(st.bytes_in)) +
        row('Upload', tx, fmtBps(st.avg_out), fmtBps(st.peak_out), fmtBps(st.p95_out), fmtBytes(st.bytes_out));
    } else {
      // bertumpuk: download ke atas, upload ke bawah (cermin); lapisan terbesar di dasar
      const { top, rest } = trfTop();
      const groups = top.map(r => ({ name: r.name, color: r._c, list: [r] }));
      if (rest.length) groups.push({ name: 'Lainnya (' + rest.length + ')', color: cssVar('--muted'), list: rest });
      const vol = g => g.list.reduce((a, r) => a + (r.bin || 0) + (r.bout || 0), 0);
      const stackOrder = groups.slice().sort((a, b) => vol(b) - vol(a));
      const times = t.total.map(p => p[0]);
      const val = (g, i) => { const m = new Map(); for (const r of g.list) for (const p of r.points) { const c = m.get(p[0]) || [0, 0]; c[0] += p[1] || 0; c[1] += p[2] || 0; m.set(p[0], c); } return m; };
      const maps = stackOrder.map(g => val(g));
      const baseIn = times.map(() => 0), baseOut = times.map(() => 0);
      const sIn = [], sOut = [];
      stackOrder.forEach((g, k) => {
        const m = maps[k], pin = [], pout = [];
        times.forEach((tt, i) => {
          const c = m.get(tt) || [0, 0];
          pin.push([tt, baseIn[i] + c[0], c[0], baseIn[i]]); baseIn[i] += c[0];
          pout.push([tt, baseOut[i] + c[1], c[1], baseOut[i]]); baseOut[i] += c[1];
        });
        sIn.push({ name: '↓ ' + g.name, color: g.color, band: true, pts: pin, fmt: fmtBps });
        sOut.push({ name: '↑ ' + g.name, color: g.color, band: true, neg: true, pts: pout, fmt: fmtBps, noTip: true });
      });
      // tooltip: lapisan teratas di atas, tanpa deret upload agar ringkas
      series = sIn.slice().reverse().concat(sOut);
      $('#trfTitle').textContent = 'Trafik WAN per router';
      $('#trfSub').textContent = rangeText() + ' · atas = download, bawah = upload · ' + (rest.length ? TRF_TOP + ' terbesar + lainnya' : 'semua router');
      $('#trfLegend').className = 'chart-legend';
      $('#trfLegend').innerHTML = groups.map(g => '<div class="lg"><div class="k"><i style="background:' + g.color + '"></i>' + esc(g.name) + '</div><div class="v">' + fmtBytes(vol(g)) + '</div></div>').join('');
    }
    trfChart.set({ t0: t.start, t1: t.end, step: t.step, series, mirror: S.trfMode !== 'total', yfmt: shortBps, lines, emptyText: empty });
  }
  function renderTrafficTable() {
    const t = S.trf; if (!t) return;
    const { top } = trfTop();
    const col = new Map(top.map(r => [r.id, r._c]));
    const sum = t.routers.reduce((a, r) => a + r.bin + r.bout, 0);
    const key = {
      total: r => -(r.bin + r.bout), name: r => r.name.toLowerCase(), bin: r => -r.bin, bout: r => -r.bout,
      avg: r => -((r.avg_in || 0) + (r.avg_out || 0)), peak: r => -(r.peak_in || 0), now: r => -((r.rin || 0) + (r.rout || 0)),
    }[S.trfSort] || (r => 0);
    const rows = t.routers.slice().sort((a, b) => { const x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; });
    const max = Math.max(1, ...rows.map(r => r.bin + r.bout));
    const th = (k, label, cls) => '<th class="' + (cls || '') + ' sortable' + (S.trfSort === k ? ' on' : '') + '" data-sort="' + k + '">' + label + '</th>';
    if (!rows.length) { $('#trfBody').innerHTML = '<div class="empty">Belum ada router dengan interface WAN.</div>'; return; }
    $('#trfBody').innerHTML = '<div class="itable-wrap"><table class="itable use-t trf-t"><thead><tr>' +
      th('name', 'Router') + th('now', 'Saat ini ↓ / ↑', 'r num') + th('bin', '↓ Download', 'r num') + th('bout', '↑ Upload', 'r num') + th('total', 'Total', 'r num') +
      th('avg', 'Rata-rata ↓ / ↑', 'r num hide-sm') + th('peak', 'Puncak ↓ / ↑', 'r num hide-sm') + '<th class="bar-c">Porsi</th><th class="hide-sm">Tren</th></tr></thead><tbody>' +
      rows.map(r => {
        const c = col.get(r.id);
        const tr = r.points.map(p => (p[1] || 0) + (p[2] || 0));
        return '<tr data-rid="' + esc(r.id) + '" class="click"><td>' + (c ? '<i class="sw" style="background:' + c + '"></i>' : '<i class="sw none"></i>') +
          '<b>' + esc(r.name) + '</b>' + (r.site ? ' <span class="muted sm">' + esc(r.site) + '</span>' : '') +
          (r.auto ? ' <span class="muted sm" title="Interface WAN dipilih otomatis (belum ditandai)">· WAN otomatis</span>' : '') + '</td>' +
          '<td class="r num">' + (r.ok ? '<span class="rx">' + fmtBps(r.rin) + '</span> / <span class="tx">' + fmtBps(r.rout) + '</span>' : '<span class="muted">offline</span>') + '</td>' +
          '<td class="r num rx">' + fmtBytes(r.bin) + '</td><td class="r num tx">' + fmtBytes(r.bout) + '</td><td class="r num"><b>' + fmtBytes(r.bin + r.bout) + '</b></td>' +
          '<td class="r num hide-sm muted">' + fmtBps(r.avg_in) + ' / ' + fmtBps(r.avg_out) + '</td>' +
          '<td class="r num hide-sm muted">' + fmtBps(r.peak_in) + ' / ' + fmtBps(r.peak_out) + '</td>' +
          '<td class="bar-c"><div class="ubw"><div class="ubar"><i class="rx" style="width:' + (100 * r.bin / max).toFixed(1) + '%"></i><i class="tx" style="width:' + (100 * r.bout / max).toFixed(1) + '%"></i></div><span class="muted sm">' + (sum ? (100 * (r.bin + r.bout) / sum).toFixed(0) : 0) + '%</span></div></td>' +
          '<td class="hide-sm">' + sparkLine(tr.length > 120 ? tr.filter((_, i) => i % Math.ceil(tr.length / 120) === 0) : tr, 96, 22) + '</td></tr>';
      }).join('') +
      '</tbody><tfoot><tr><td>Semua router (' + rows.length + ')</td><td class="r num"><span class="rx">' + fmtBps(t.stats.now_in) + '</span> / <span class="tx">' + fmtBps(t.stats.now_out) + '</span></td>' +
      '<td class="r num rx">' + fmtBytes(t.stats.bytes_in) + '</td><td class="r num tx">' + fmtBytes(t.stats.bytes_out) + '</td><td class="r num"><b>' + fmtBytes(sum) + '</b></td><td class="hide-sm"></td><td class="hide-sm"></td><td></td><td class="hide-sm"></td></tr></tfoot></table></div>';
    refilter();
  }
  $('#trfBody').addEventListener('click', e => {
    const h = e.target.closest('th[data-sort]');
    if (h) { S.trfSort = h.dataset.sort; LS.set('trfSort', S.trfSort); renderTrafficTable(); return; }
    const tr = e.target.closest('tr[data-rid]'); if (tr) goRouter(tr.dataset.rid);
  });
  $('#trfNote').addEventListener('click', e => { const a = e.target.closest('a[data-rid]'); if (a) { e.preventDefault(); goRouter(a.dataset.rid); } });
  $('#trfMode').addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; S.trfMode = b.dataset.m; LS.set('trfMode', S.trfMode); markTrfCtl(); drawTraffic(); });
  $('#trf95').addEventListener('click', () => { S.trf95 = !S.trf95; LS.set('trf95', S.trf95); markTrfCtl(); drawTraffic(); });
  $('#trfZoomReset').addEventListener('click', () => { S.zoom = null; markRange(); markTrfCtl(); kick('trf'); });
  $('#trfPng').addEventListener('click', () => {
    const c = trfChart && trfChart.toPNG($('#trfTitle').textContent, $('#trfSub').textContent + ' · ' + fmtDT(nowSec()));
    if (!c) return toast('Grafik belum siap', 'warn');
    c.toBlob(b => { download('noc-trafik-semua-' + fileStamp() + '.png', b); toast('PNG disimpan', 'ok'); });
  });
  $('#trfCsv').addEventListener('click', () => {
    const t = S.trf; if (!t) return;
    const iso = x => { const d = new Date(x * 1000); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes()); };
    const maps = t.routers.map(r => new Map(r.points.map(p => [p[0], p])));
    const q = v => { v = String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
    const head = ['waktu', 'unix', 'total_rx_bps', 'total_tx_bps'].concat(...t.routers.map(r => [r.name + '_rx_bps', r.name + '_tx_bps']));
    const rows = t.total.map(p => [iso(p[0]), p[0], p[1], p[2]].concat(...maps.map(m => { const x = m.get(p[0]); return x ? [x[1], x[2]] : ['', '']; })));
    const csv = [head].concat(rows).map(r => r.map(v => v == null ? '' : q(v)).join(',')).join('\r\n');
    download('noc-trafik-semua-' + fileStamp() + '.csv', new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    toast('CSV diekspor (' + rows.length + ' baris)', 'ok');
  });

  // =====================================================================
  // FORMULIR: helper
  // =====================================================================
  const inp = (label, name, val, type, attrs, hint) => '<div><label>' + label + '</label><input name="' + name + '" type="' + (type || 'text') + '" value="' + esc(val == null ? '' : val) + '" autocomplete="off" spellcheck="false" ' + (attrs || '') + '>' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
  const tog = (name, on, title, sub) => '<label class="tog"><input type="checkbox" name="' + name + '"' + (on ? ' checked' : '') + '><span class="tg-txt"><b>' + title + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</span></label>';
  const sel = (label, name, val, opts, hint) => '<div><label>' + label + '</label><select name="' + name + '" autocomplete="off">' + opts.map(o => '<option value="' + esc(o[0]) + '"' + (String(o[0]) === String(val) ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('') + '</select>' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
  const numOf = (fm, n) => { const v = fm.elements[n].value; return v === '' ? null : Number(v); };
  const panel = (title, sub, body, right) => '<section class="panel"><div class="panel-head"><div><h2>' + title + '</h2>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' + (right || '') + '</div>' + body + '</section>';
  const setBar = (inner) => '<div class="noc-set-bar">' + inner + '</div>';
  // Halaman pengaturan: dirender sekali saat dibuka (dan saat tombol muat ulang)
  function showSet(fn) {
    const el = $('.gk-page[data-page="' + S.page + '"] .noc-set');
    el.innerHTML = '<section class="panel"><span class="skel skel-line"></span></section>';
    const page = S.page;
    fn(el).then(refilter).catch(e => { if (S.page === page) el.innerHTML = '<div class="banner err">' + esc(e.message) + '</div>'; });
  }

  // =====================================================================
  // ROUTER: tambah / edit (halaman)
  // =====================================================================
  async function showRouterEdit(rid) {
    const p = $('#reditBody');
    p.innerHTML = '<section class="panel"><span class="skel skel-line"></span></section>';
    let r = rid ? (S.routers || []).find(x => x.id === rid) : null;
    if (rid) { try { r = (await api('/api/routers')).find(x => x.id === rid) || r; } catch (e) { /* pakai cache */ } }
    if (S.page !== 'redit') return;
    await routerForm(p, r);
    refilter();
  }
  async function routerForm(p, r) {
    const isNew = !r;
    r = r || { name: '', site: '', host: '', community: 'public', snmp_src: '', snmp_port: 161, enabled: true, poll_interval: 0, wan_ifs: [], store_dynamic: false, ping: true, notes: '' };
    // Tambah router dalam mode panel: pilih dari daftar router panel (IP & nama terisi otomatis)
    let plist = [];
    if (isNew && S.me.panel_mode) { try { plist = ((await api('/api/panel/routers')).list || []).filter(x => !x.added); } catch (e) { /* abaikan */ } }
    let ifs = [];
    if (!isNew) {
      try { const lv = await api('/api/live?rid=' + enc(r.id)); ifs = (lv.interfaces || []).filter(f => !f.dynamic).map(f => ({ idx: f.idx, name: f.name })); } catch (e) { /* abaikan */ }
    }
    const lock = r.managed ? ' readonly class="locked" title="Dikunci: diatur panel"' : '';
    const fld = (label, inner, hint, cls, req) => '<div class="noc-fld' + (cls ? ' ' + cls : '') + '"><label>' + label + (req ? '<span class="req" data-req="' + req + '" aria-hidden="true">*</span>' : '') + '</label>' + inner + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
    const input = (name, val, attrs) => '<input name="' + name + '" value="' + esc(val == null ? '' : val) + '" autocomplete="off" spellcheck="false" ' + (attrs || '') + '>';
    p.innerHTML = '<form id="rForm" autocomplete="off">' +
      (isNew && S.me.panel_mode ? panel('Sumber router', plist.length ? 'Pilih router dari panel: nama dan IP VPN terisi otomatis dan mengikuti panel.' : 'Semua router di panel sudah ada di NOC. Router lain bisa diisi manual.',
        '<select id="srcPick" style="width:100%" autocomplete="off"><option value="">Isi manual</option>' + plist.map(x => '<option value="' + esc(x.pid) + '">' + esc(x.name) + ' · ' + esc(x.address) + (x.transport ? ' · ' + esc(x.transport.toUpperCase()) : '') + (x.online ? ' · online' : ' · offline') + '</option>').join('') + '</select>') : '') +
      panel('Router', r.managed ? 'Nama dan IP mengikuti panel. Community dan pemantauan bisa diubah di sini.' : 'Isi data router, tempel perintah SNMP di MikroTik, lalu klik Uji SNMP.',
        '<div class="noc-form-grid">' +
        fld('Nama router', input('name', r.name, 'required maxlength="60" placeholder="cth. ROUTER-A"' + lock), '', '', 'id') +
        fld('Site / lokasi', input('site', r.site, 'maxlength="60" placeholder="cth. Kantor pusat"')) +
        fld('IP / host SNMP', input('host', r.host, 'required placeholder="cth. 192.0.2.10"' + lock), 'IP VPN router (WireGuard/L2TP/ZeroTier) atau IP publik', '', 'id') +
        fld('Port SNMP', input('snmp_port', r.snmp_port, 'type="number" required min="1" max="65535"'), 'Bawaan 161', '', 'on') +
        fld('Community SNMP',
          '<div class="com-view" id="comView"' + (isNew ? ' hidden' : '') + '><span class="com-val mono" id="comVal"></span><button type="button" class="btn sm" id="comEdit">Ubah</button></div>' +
          '<div id="comEditBox"' + (isNew ? '' : ' hidden') + '><select id="comSel" autocomplete="off">' +
          '<option value="public">public (bawaan MikroTik)</option><option value="monitoring">monitoring (lebih aman)</option><option value="*">Lainnya…</option></select></div>', '', 'com-fld', 'on') +
        fld('Nama community', '<input name="community" id="comCustom" maxlength="64" autocomplete="off" spellcheck="false" placeholder="cth. noc-isp" value="' + esc(r.community || 'public') + '">', '', 'cust-fld', 'on') +
        '</div>') +
      panel('Perintah MikroTik', 'Tempel di Terminal MikroTik agar NOC bisa membaca SNMP', '<pre class="codebox mono" id="snmpScript"></pre><div class="hint" id="comHint"></div>', '<button type="button" class="btn sm" id="rCopy">Salin</button>') +
      panel('Pemantauan', '',
        tog('enabled', r.enabled, 'Aktif', 'Router dipantau dan masuk Dasbor') +
        tog('ping', r.ping, 'Ping dari VPS', 'Mengukur latensi dan packet loss ke router') +
        tog('store_dynamic', r.store_dynamic, 'Simpan riwayat interface dinamis', 'Untuk &lt;pppoe-…&gt; dan &lt;l2tp-…&gt;. Boros disk bila sesi banyak')) +
      panel('Interface WAN', 'Sumber angka Download/Upload, kuota, dan alert',
        '<div class="wanpick" id="wanPick">' + wanPickHtml(ifs, r.wan_ifs) + '</div>' +
        '<div class="hint">Belum ada daftar? Klik <b>Uji SNMP</b>. Bila tidak dipilih, NOC menebak otomatis (nama berisi WAN/ISP/Starlink atau ether1).</div>') +
      panel('Catatan', '', '<textarea name="notes" maxlength="500" rows="2" style="width:100%" placeholder="Opsional">' + esc(r.notes || '') + '</textarea>') +
      setBar('<button type="button" class="btn" id="rTest">Uji SNMP</button><span style="flex:1"></span><a class="btn ghost" href="' + (isNew ? '#/router' : '#/router/' + enc(r.id)) + '">Batal</a><button type="submit" class="btn primary">' + (isNew ? 'Tambah router' : 'Simpan router') + '</button>') +
      '</form>';
    const fm = $('#rForm', p);
    const csel = $('#comSel', p);
    const c0 = r.community || 'public';
    csel.value = c0 === 'public' || c0 === 'monitoring' ? c0 : '*';
    let src = r.snmp_src || '', srcT = 0;
    const upd = () => {
      const v = csel.value;
      if (v !== '*') fm.community.value = v;
      const com = fm.community.value.trim() || 'public';
      $('.cust-fld', p).hidden = v !== '*';
      $('#comVal', p).textContent = com + (com === 'public' ? ' · bawaan MikroTik' : com === 'monitoring' ? ' · lebih aman' : '');
      $('#comHint', p).innerHTML = com === 'public'
        ? 'Community bawaan MikroTik: hanya-baca, terbuka untuk semua IP. Cukup hidupkan SNMP.'
        : 'Community <b>' + esc(com) + '</b> hanya bisa dibaca dari IP VPS ini' + (src ? ' (<span class="mono">' + esc(src) + '</span>, otomatis)' : '') + '. Aman ditempel ulang.';
      $('#snmpScript', p).textContent = snmpScript(com, src);
    };
    // IP VPS menurut router: dari panel, atau dideteksi otomatis dari IP yang dipakai VPS ke router
    const detect = () => {
      if (r.managed || fm.dataset.pid) return;
      clearTimeout(srcT);
      srcT = setTimeout(async () => {
        const h = fm.host.value.trim();
        if (!h) { src = ''; return upd(); }
        try { src = (await api('/api/srcip?host=' + enc(h) + '&port=' + enc(fm.snmp_port.value || 161))).ip || ''; } catch (e) { src = ''; }
        upd();
      }, 350);
    };
    fm.host.addEventListener('input', detect);
    const reqMark = () => $$('[data-req=id]', p).forEach(x => { x.hidden = !!(r.managed || fm.dataset.pid); });
    const pick = $('#srcPick', p);
    if (pick) pick.onchange = () => {
      const x = plist.find(z => z.pid === pick.value);
      fm.dataset.pid = x ? x.pid : '';
      fm.name.value = x ? x.name : ''; fm.host.value = x ? x.address : '';
      [fm.name, fm.host].forEach(el => { el.readOnly = !!x; el.classList.toggle('locked', !!x); });
      if (x) { api('/api/srcip?host=' + enc(x.address)).then(j => { src = j.ip || ''; upd(); }).catch(() => {}); } else detect();
      upd(); reqMark();
    };
    $('#comEdit', p).onclick = () => { $('#comView', p).hidden = true; $('#comEditBox', p).hidden = false; csel.focus(); };
    csel.onchange = () => { if (csel.value === '*') { fm.community.value = ''; setTimeout(() => fm.community.focus(), 0); } upd(); };
    fm.community.oninput = upd; upd(); if (!src) detect();
    reqMark();
    $('#rCopy', p).onclick = async () => {
      const ok = await copyRaw($('#snmpScript', p).textContent);
      toast(ok ? 'Perintah SNMP disalin' : 'Gagal menyalin. Pilih teks lalu tekan Ctrl+C.', ok ? 'ok' : 'err');
    };
    $('#rTest', p).onclick = () => {
      if (!fm.host.value.trim()) { fm.host.focus(); return resultDlg('err', 'IP / host belum diisi', 'Isi IP / host router dulu, lalu klik Uji SNMP.'); }
      snmpTest({ id: r.id, name: fm.name.value.trim() || r.name, host: fm.host.value.trim(), community: fm.community.value.trim(), snmp_port: +fm.snmp_port.value || 161, snmp_src: src }, res => {
        if (!fm.name.value.trim()) fm.name.value = res.name || '';
        const cur = $$('#wanPick input:checked', p).map(x => x.value);
        $('#wanPick', p).innerHTML = wanPickHtml(res.ifs, cur.length ? cur : r.wan_ifs);
      });
    };
    fm.onsubmit = async ev => {
      ev.preventDefault();
      const body = {
        id: isNew ? '' : r.id, name: fm.name.value.trim(), site: fm.site.value.trim(), host: fm.host.value.trim(), community: fm.community.value.trim(),
        snmp_port: +fm.snmp_port.value || 161, poll_interval: r.poll_interval || 0, enabled: fm.enabled.checked, ping: fm.ping.checked,
        store_dynamic: fm.store_dynamic.checked, notes: fm.notes.value, wan_ifs: $$('#wanPick input:checked', p).map(x => x.value),
      };
      if (fm.dataset.pid) body.from_panel = fm.dataset.pid;
      if (!body.community) { fm.community.focus(); return resultDlg('err', 'Community belum diisi', 'Isi nama community SNMP.'); }
      const dup = (S.routers || []).find(x => x.id !== r.id && ((x.host === body.host && +x.snmp_port === +body.snmp_port) || x.name.toLowerCase() === body.name.toLowerCase()));
      if (dup) return resultDlg('err', 'Router sudah ada', (dup.host === body.host ? 'IP ' + body.host : 'Nama ' + body.name) + ' sudah dipakai router ' + dup.name + (dup.managed ? ' (dari panel)' : '') + '.');
      const res = await act({
        title: isNew ? 'Tambah router ' + (body.name || body.host) + '?' : 'Simpan perubahan ' + body.name + '?',
        msg: isNew ? '<p>Router <b>' + esc(body.name || body.host) + '</b> (<span class="mono">' + esc(body.host) + ':' + body.snmp_port + '</span>) mulai dipantau. Polling pertama berjalan dalam beberapa detik.</p>'
          : '<p>Pengaturan router <b>' + esc(body.name) + '</b> diperbarui dan poller dimulai ulang untuk router ini.</p>',
        yes: isNew ? 'Tambah router' : 'Simpan',
        run: () => api('/api/routers/save', { router: body }),
        ok: isNew ? 'Router ditambahkan' : 'Router disimpan', okMsg: 'Router ' + body.name + (isNew ? ' sudah terdaftar.' : ' tersimpan.'), fail: 'Router tidak tersimpan',
        failNote: 'Perbaiki isian lalu simpan lagi.',
      });
      if (!res) return;
      await loadRouters();
      goRouter(res.id || r.id);
    };
  }
  // Pop-up Uji SNMP: hasil jelas + penyebab paling mungkin bila gagal
  function snmpTest(r, onOk) {
    if (!r) return;
    const d = $('#dlgTest');
    const ic = $('#tsIc'), body = $('#tsBody'), cp = $('#tsCopy');
    const target = r.host + ':' + (r.snmp_port || 161);
    const run = async () => {
      ic.className = 'ts-ic run'; ic.textContent = '';
      $('#tsTitle').textContent = 'Menguji SNMP…';
      $('#tsSub').textContent = (r.name ? r.name + ' · ' : '') + target;
      body.innerHTML = '<p class="muted" style="margin:4px 0 0">Menghubungi router lewat UDP ' + (r.snmp_port || 161) + '…</p>';
      cp.hidden = true; $('#tsRetry').disabled = true;
      const body2 = { host: r.host, snmp_port: r.snmp_port || 161, id: r.id || '' };
      if (r.community) body2.community = r.community;
      const res = await api('/api/routers/test', body2).catch(err => ({ ok: false, error: err.message }));
      $('#tsRetry').disabled = false;
      if (res.ok) {
        ic.className = 'ts-ic ok'; ic.textContent = '✓';
        $('#tsTitle').textContent = 'SNMP terhubung';
        $('#tsSub').textContent = target + ' · ' + res.ms + ' ms';
        const row = (k, v) => v ? '<dt>' + k + '</dt><dd>' + v + '</dd>' : '';
        body.innerHTML = '<dl class="ts-kv">' + row('Identity', esc(res.name || '—')) + row('Community', esc(res.community || '') + (res.fallback ? ' <span class="muted">(bawaan MikroTik)</span>' : '')) + row('Perangkat', esc(res.descr || '')) + row('RouterOS', esc(res.version || '')) +
          row('Interface', res.interfaces + ' terdeteksi') + row('Uptime', fmtDur(res.uptime)) + '</dl>';
        if (onOk) onOk(res);
      } else {
        ic.className = 'ts-ic bad'; ic.textContent = '!';
        $('#tsTitle').textContent = 'SNMP gagal';
        $('#tsSub').textContent = target + (isNum(res.ms) ? ' · ' + res.ms + ' ms' : '');
        const e = String(res.error || 'tidak diketahui');
        const why = /timeout/i.test(e) ? [
          'SNMP belum dihidupkan di router: tempel <code>/snmp set enabled=yes</code> di Terminal MikroTik.',
          'Community <b>public</b> di router sudah diubah, dihapus, atau dibatasi ke IP lain. Tempel <b>script SNMP</b> (tombol di bawah) agar community dan IP VPS ini diizinkan.',
          'UDP ' + (r.snmp_port || 161) + ' diblokir firewall router (chain input) atau router sedang offline / VPN putus.',
        ] : /resolve|valid|host/i.test(e) ? ['IP / host router salah atau tidak bisa di-resolve. Periksa kolom IP / host SNMP.']
          : ['Periksa IP, community, dan port SNMP router.'];
        body.innerHTML = '<div class="ts-err">' + esc(e) + '</div><div class="muted sm" style="margin-bottom:6px">Penyebab yang paling mungkin:</div><ul class="ts-why">' + why.map(x => '<li>' + x + '</li>').join('') + '</ul>';
        cp.hidden = !isAdmin();
      }
    };
    cp.onclick = async () => {
      const t = snmpScript(r.community || 'public', r.snmp_src || '');
      const ok = await copyRaw(t);
      toast(ok ? 'Script SNMP disalin' : 'Gagal menyalin. Buka Edit router untuk menyalin manual.', ok ? 'ok' : 'err');
    };
    $('#tsRetry').onclick = run;
    if (!d.open) d.showModal();
    run();
  }
  function snmpScript(com, src) {
    if (!com || com === 'public') return '/snmp set enabled=yes';
    const q = v => '"' + String(v).replace(/["\\$]/g, '\\$&') + '"';
    const addr = src ? (src.includes('/') ? src : src + '/32') : '<IP-VPS>/32';
    const opt = 'addresses=' + addr + ' read-access=yes write-access=no';
    return ':if ([:len [/snmp community find name=' + q(com) + ']] = 0) do={/snmp community add name=' + q(com) + ' ' + opt + '} else={/snmp community set [find name=' + q(com) + '] ' + opt + '}\n/snmp set enabled=yes';
  }
  function wanPickHtml(ifs, selv) {
    selv = (selv || []).map(String);
    const known = new Set(ifs.map(f => f.idx));
    const extra = selv.filter(i => !known.has(i)).map(i => ({ idx: i, name: 'ifIndex ' + i }));
    const all = ifs.concat(extra);
    if (!all.length) return '<div class="muted sm" style="padding:4px 0">Daftar interface belum tersedia.</div>';
    return all.map(f => '<label class="wchip"><input type="checkbox" value="' + esc(f.idx) + '"' + (selv.includes(String(f.idx)) ? ' checked' : '') + '><span>' + esc(f.name) + '</span></label>').join('');
  }

  // =====================================================================
  // INTERFACE: edit (halaman)
  // =====================================================================
  async function showIface(rid, idx) {
    const fm = $('#ifaceForm');
    $('#ifaceCancel').href = '#/router/' + enc(rid);
    $('#ifaceTitle').textContent = 'Memuat…'; $('#ifaceSub').textContent = '';
    fm.hidden = true;
    let st = S.live && S.rid === rid ? S.live : null;
    try { st = await api('/api/live?rid=' + enc(rid)); } catch (e) { if (!st) return resultDlg('err', 'Gagal memuat interface', e.message); }
    if (S.page !== 'iface') return;
    const f = (st.interfaces || []).find(x => x.idx === idx);
    if (!f) { await resultDlg('err', 'Interface tidak ditemukan', 'ifIndex ' + idx + ' tidak ada di router ini.'); location.replace('#/router/' + enc(rid)); return; }
    fm.hidden = false;
    setCrumb(f.name, [['Router', '#/router'], [routerName(rid), '#/router/' + enc(rid)]]);
    $('#ifaceTitle').textContent = f.name;
    $('#ifaceSub').textContent = 'ifIndex ' + f.idx + (f.snmp_alias ? ' · comment: ' + f.snmp_alias : '') + (f.speed ? ' · ' + f.speed + ' Mbps' : '');
    fm.group.innerHTML = '<option value="">Otomatis (' + esc(GROUP_LABEL[f.group] || f.group) + ')</option>' + Object.keys(GROUP_LABEL).map(k => '<option value="' + k + '">' + GROUP_LABEL[k] + '</option>').join('');
    fm.alias.value = f.alias || '';
    fm.group.value = f.group_set || '';
    fm.quota_gb.value = f.quota_gb || 0;
    fm.wan.checked = !!(f.wan && !(st.wan && st.wan.auto));
    fm.critical.checked = !!f.critical;
    fm.favorite.checked = !!f.favorite;
    fm.hidden.checked = !!f.hidden;
    fm.onsubmit = async ev => {
      ev.preventDefault();
      const body = { rid, idx: f.idx, alias: fm.alias.value.trim(), group: fm.group.value, quota_gb: +fm.quota_gb.value || 0, wan: fm.wan.checked, critical: fm.critical.checked, favorite: fm.favorite.checked, hidden: fm.hidden.checked };
      const ok = await act({
        title: 'Simpan interface ' + f.name + '?', yes: 'Simpan',
        msg: '<p>Alias, grup, kuota, dan peran interface <b>' + esc(f.name) + '</b> diperbarui.' + (body.wan !== fm.wan.defaultChecked ? ' Angka WAN total ikut berubah.' : '') + '</p>',
        run: () => api('/api/iface_meta', body), ok: 'Interface disimpan', okMsg: 'Interface ' + f.name + ' tersimpan.', fail: 'Interface tidak tersimpan',
      });
      if (!ok) return;
      metaOverlay[f.idx] = { t: Date.now(), b: body };
      S.srcKey = '';
      location.hash = '#/router/' + enc(rid);
    };
  }

  // =====================================================================
  // PENGATURAN: Alert & notifikasi
  // =====================================================================
  async function pageAlerts(p) {
    const s = await api('/api/settings');
    const a = s.alerts;
    const chk1 = (lbl, key) => '<label class="chk"><input type="checkbox" name="' + key + '"' + (a[key] ? ' checked' : '') + '> ' + lbl + '</label>';
    const thr = (name, unit, min, max) => '<span class="thr"><input type="number" name="' + name + '" value="' + a[name] + '" min="' + min + '" max="' + max + '" autocomplete="off"><span class="muted sm">' + unit + '</span></span>';
    const rule = (lbl, key, t) => '<div class="rule">' + chk1(lbl, key) + '<div>' + (t || '') + '</div></div>';
    p.innerHTML = '<form id="aForm" autocomplete="off">' +
      panel('Telegram Bot', 'Notifikasi real-time ke chat atau grup Telegram',
        tog('telegram_enabled', a.telegram_enabled, 'Aktifkan Telegram', '') +
        '<div class="noc-form-grid" style="margin-top:8px">' +
        inp('Bot token', 'telegram_token', a.telegram_token, 'text', 'placeholder="123456:ABC-DEF…"', 'Dari @BotFather') +
        inp('Chat ID', 'telegram_chat', a.telegram_chat, 'text', 'placeholder="-100123456789"', 'Pisahkan dengan koma untuk beberapa chat/grup') + '</div>',
        '<button type="button" class="btn sm" data-test="telegram">Kirim test alert</button>') +
      panel('Webhook', 'Discord, Slack, atau gateway WhatsApp',
        tog('webhook_enabled', a.webhook_enabled, 'Aktifkan webhook', '') +
        '<div class="noc-form-grid" style="margin-top:8px">' +
        inp('URL webhook', 'webhook_url', a.webhook_url, 'url', 'placeholder="https://discord.com/api/webhooks/…"') +
        sel('Format payload', 'webhook_format', a.webhook_format, [['discord', 'Discord ({content})'], ['slack', 'Slack ({text})'], ['json', 'JSON lengkap (generic / WA gateway)'], ['text', 'Teks sederhana ({message,text})']]) +
        '<div class="noc-wide"><label>Header tambahan (JSON, opsional)</label><textarea name="webhook_headers" rows="2" placeholder=\'{"Authorization":"Bearer xxxx"}\'>' + esc(a.webhook_headers) + '</textarea></div></div>',
        '<button type="button" class="btn sm" data-test="webhook">Kirim test alert</button>') +
      panel('Aturan alert', 'Semua insiden juga dicatat di Event log',
        rule('Router unreachable / SNMP timeout &amp; recovery (dengan durasi downtime)', 'rule_router_down') +
        rule('Interface WAN / kritis Down &amp; Up', 'rule_iface_down') +
        rule('CPU load melebihi', 'rule_cpu', thr('cpu_thr', '%', 1, 100)) +
        rule('RAM melebihi', 'rule_ram', thr('ram_thr', '%', 1, 100)) +
        rule('Suhu board melebihi', 'rule_temp', thr('temp_thr', '°C', 20, 150)) +
        rule('Utilisasi link WAN/kritis ≥', 'rule_util', thr('util_thr', '%', 1, 100)) +
        rule('Packet loss ≥ (ping)', 'rule_ping', thr('loss_thr', '%', 1, 100)) +
        '<div class="rule"><span class="sm muted" style="padding-left:25px">Latensi ping melebihi (bagian aturan ping)</span><div>' + thr('latency_thr', 'ms', 1, 10000) + '</div></div>') +
      panel('Anti-spam', 'Debounce, cooldown, dan deteksi flapping',
        '<div class="noc-form-grid c3">' +
        inp('Debounce (polling berturut-turut)', 'debounce', a.debounce, 'number', 'min="1" max="20"', 'Kondisi buruk harus terjadi N× berturut-turut') +
        inp('Recovery setelah (polling normal)', 'recover_debounce', a.recover_debounce, 'number', 'min="1" max="20"') +
        inp('Cooldown (detik)', 'cooldown', a.cooldown, 'number', 'min="0" max="86400"', 'Jeda minimal notifikasi ulang') +
        inp('Flapping: jumlah perubahan', 'flap_count', a.flap_count, 'number', 'min="2" max="50"') +
        inp('Flapping: jendela (detik)', 'flap_window', a.flap_window, 'number', 'min="60" max="86400"') +
        inp('Label pengirim', 'label', a.label, 'text', 'maxlength="40"') + '</div>' +
        tog('notify_recovery', a.notify_recovery, 'Kirim notifikasi recovery', 'Pesan saat kondisi kembali normal')) +
      setBar('<span style="flex:1"></span><a class="btn ghost" href="#/dasbor">Batal</a><button type="submit" class="btn primary">Simpan pengaturan alert</button>') + '</form>';
    const fm = $('#aForm', p);
    const collect = () => {
      const o = {};
      for (const k of ['telegram_enabled', 'webhook_enabled', 'notify_recovery', 'rule_router_down', 'rule_iface_down', 'rule_cpu', 'rule_ram', 'rule_temp', 'rule_util', 'rule_ping']) o[k] = fm.elements[k].checked;
      for (const k of ['telegram_token', 'telegram_chat', 'webhook_url', 'webhook_format', 'webhook_headers', 'label']) o[k] = fm.elements[k].value.trim();
      for (const k of ['cpu_thr', 'ram_thr', 'temp_thr', 'util_thr', 'loss_thr', 'latency_thr', 'debounce', 'recover_debounce', 'cooldown', 'flap_count', 'flap_window']) o[k] = numOf(fm, k);
      if (o.webhook_headers) { try { JSON.parse(o.webhook_headers); } catch (e) { throw new Error('Header webhook harus JSON yang valid'); } }
      return o;
    };
    fm.onsubmit = async ev => {
      ev.preventDefault();
      const ok = await act({
        title: 'Simpan pengaturan alert?', yes: 'Simpan', msg: '<p>Kanal notifikasi dan aturan alert baru langsung berlaku untuk semua router.</p>',
        run: () => api('/api/settings', { alerts: collect() }), ok: 'Pengaturan alert tersimpan', okMsg: 'Aturan dan kanal notifikasi baru sudah berlaku.',
        fail: 'Pengaturan alert tidak tersimpan', failNote: 'Perbaiki nilai yang salah lalu simpan lagi. Pengaturan lama tetap berlaku.',
      });
      if (ok) { await refreshMe(); S.settings = null; }
    };
    $$('[data-test]', p).forEach(b => b.onclick = async () => {
      const ch = b.dataset.test, nm = ch === 'telegram' ? 'Telegram' : 'webhook';
      const c = await confirmDlg('Kirim test alert ke ' + nm + '?', '<p>Pengaturan di halaman ini <b>disimpan dulu</b>, lalu satu pesan uji dikirim ke ' + nm + '.</p>', 'Simpan & kirim', false);
      if (!c.ok) return;
      try {
        await api('/api/settings', { alerts: collect() });
        const r = await api('/api/alerts/test', { channel: ch });
        const x = r.results[ch];
        if (x && x.ok) await resultDlg('ok', 'Test alert terkirim', 'Pesan uji terkirim ke ' + nm + '. Periksa ' + (ch === 'telegram' ? 'chat Telegram' : 'kanal tujuan') + ' Anda.');
        else await resultDlg('err', 'Test alert gagal', '<p>' + esc(x ? x.error : 'Kanal belum diaktifkan atau belum diisi.') + '</p><p class="muted">Pengaturan sudah tersimpan; periksa token, chat ID, atau URL.</p>');
      } catch (e) { await resultDlg('err', 'Test alert gagal', e.message); }
    });
  }

  // =====================================================================
  // PENGATURAN: Polling & data
  // =====================================================================
  async function pageData(p) {
    const s = await api('/api/settings');
    const tzOpts = [[420, 'WIB (UTC+7)'], [480, 'WITA (UTC+8)'], [540, 'WIT (UTC+9)'], [0, 'UTC'], [s.tz_offset_min, 'Saat ini: UTC' + (s.tz_offset_min >= 0 ? '+' : '') + (s.tz_offset_min / 60)]]
      .filter((o, i, arr) => arr.findIndex(x => x[0] === o[0]) === i);
    const tg = s.ping.targets.map(t => t.name + ' | ' + t.host).join('\n');
    p.innerHTML = '<form id="dForm" autocomplete="off">' +
      panel('SNMP poller', 'Satu thread per router, berjalan paralel', '<div class="noc-form-grid c3">' +
        inp('Interval polling global (dtk)', 'poll_interval', s.poll_interval, 'number', 'min="2" max="3600"', 'Disarankan 3–5 dtk') +
        inp('Timeout SNMP (dtk)', 'snmp_timeout', s.snmp_timeout, 'number', 'min="0.5" max="10" step="0.5"') +
        inp('Retry SNMP', 'snmp_retries', s.snmp_retries, 'number', 'min="0" max="5"') +
        inp('GETBULK max-repetitions', 'snmp_max_rep', s.snmp_max_rep, 'number', 'min="1" max="24"', 'Bawaan 8. Kecilkan bila sering timeout lewat tunnel/VPN') +
        sel('Zona waktu (kuota harian & grafik)', 'tz_offset_min', s.tz_offset_min, tzOpts) + '</div>') +
      panel('Retensi data', 'Downsampling otomatis: data lama diringkas per menit, 5 menit, lalu per jam', '<div class="noc-form-grid c3">' +
        inp('Raw (jam)', 'raw_hours', s.retention.raw_hours, 'number', 'min="1" max="168"', 'Resolusi polling asli') +
        inp('Roll-up 1 menit (hari)', 'm1_days', s.retention.m1_days, 'number', 'min="1" max="31"', 'AVG + MAX') +
        inp('Roll-up 5 menit (hari)', 'm5_days', s.retention.m5_days, 'number', 'min="7" max="400"') +
        inp('Roll-up 1 jam (hari)', 'h1_days', s.retention.h1_days, 'number', 'min="30" max="1830"') +
        inp('Insiden selesai (hari)', 'incidents_days', s.retention.incidents_days, 'number', 'min="7" max="730"') + '</div>') +
      panel('Latensi &amp; packet loss', 'Ping dari VPS ke router dan target upstream',
        tog('ping_enabled', s.ping.enabled, 'Aktifkan ping worker', '') + '<div class="noc-form-grid c3" style="margin-top:8px">' +
        inp('Interval ping (dtk)', 'ping_interval', s.ping.interval, 'number', 'min="5" max="3600"') +
        inp('Paket per siklus', 'ping_count', s.ping.count, 'number', 'min="1" max="20"') +
        inp('Timeout per paket (dtk)', 'ping_timeout', s.ping.timeout, 'number', 'min="0.2" max="5" step="0.1"') +
        '<div class="noc-wide"><label>Target upstream (satu per baris: <span class="mono">Nama | host</span>, TCP: <span class="mono">tcp://host:port</span>)</label><textarea name="targets" rows="4">' + esc(tg) + '</textarea>' +
        '<div class="hint">IP router otomatis di-ping bila opsi “Ping dari VPS” aktif di pengaturan router.</div></div></div>') +
      panel('Web &amp; sesi', '', '<div class="noc-form-grid">' +
        inp('Port web', 'web_port', s.web_port, 'number', 'min="1" max="65535"', 'Perlu restart service') +
        inp('Durasi sesi login (jam)', 'session_hours', s.session_hours, 'number', 'min="1" max="2160"') + '</div>' +
        tog('trust_proxy', s.trust_proxy, 'Di belakang reverse proxy', 'Percayai X-Forwarded-For untuk rate-limit login') +
        tog('cookie_secure', s.cookie_secure, 'Cookie Secure', 'Aktifkan hanya bila panel diakses via HTTPS')) +
      setBar('<span style="flex:1"></span><a class="btn ghost" href="#/dasbor">Batal</a><button type="submit" class="btn primary">Simpan pengaturan</button>') + '</form>';
    const fm = $('#dForm', p);
    fm.onsubmit = async ev => {
      ev.preventDefault();
      const targets = fm.targets.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => {
        const parts = l.split('|').map(x => x.trim());
        return parts.length > 1 ? { name: parts[0], host: parts[1] } : { name: parts[0], host: parts[0] };
      });
      const body = {
        poll_interval: numOf(fm, 'poll_interval'), snmp_timeout: numOf(fm, 'snmp_timeout'), snmp_retries: numOf(fm, 'snmp_retries'), snmp_max_rep: numOf(fm, 'snmp_max_rep'),
        tz_offset_min: numOf(fm, 'tz_offset_min'), web_port: numOf(fm, 'web_port'), session_hours: numOf(fm, 'session_hours'),
        trust_proxy: fm.trust_proxy.checked, cookie_secure: fm.cookie_secure.checked,
        retention: { raw_hours: numOf(fm, 'raw_hours'), m1_days: numOf(fm, 'm1_days'), m5_days: numOf(fm, 'm5_days'), h1_days: numOf(fm, 'h1_days'), incidents_days: numOf(fm, 'incidents_days') },
        ping: { enabled: fm.ping_enabled.checked, interval: numOf(fm, 'ping_interval'), count: numOf(fm, 'ping_count'), timeout: numOf(fm, 'ping_timeout'), targets },
      };
      const ok = await act({
        title: 'Simpan pengaturan polling & data?', yes: 'Simpan', msg: '<p>Poller, ping worker, dan retensi memakai nilai baru. Perubahan port web baru berlaku setelah service dimulai ulang.</p>',
        run: () => api('/api/settings', body), ok: 'Pengaturan tersimpan',
        okMsg: r => r && r.restart_needed ? '<p>Port web berubah. Mulai ulang service agar berlaku:</p><pre class="logs" style="text-align:left">systemctl restart mikrotik-monitor</pre>' : 'Pengaturan baru sudah berlaku.',
        fail: 'Pengaturan tidak tersimpan', failNote: 'Perbaiki nilai yang salah lalu simpan lagi. Pengaturan lama tetap berlaku.',
      });
      if (ok) { await refreshMe(); route.force(); }
    };
  }

  // =====================================================================
  // PENGATURAN: Pengguna
  // =====================================================================
  async function pageUsers(p) {
    const users = await api('/api/users');
    p.innerHTML = panel('Daftar pengguna', '<b>admin</b>: konfigurasi penuh · <b>viewer</b>: hanya-baca untuk tim lapangan/NOC',
      '<div class="itable-wrap"><table class="itable"><thead><tr><th>Username</th><th>Role</th><th class="r"></th></tr></thead><tbody>' +
      users.map(u => '<tr><td><b>' + esc(u.username) + '</b>' + (u.username === S.me.user ? ' <span class="muted sm">(Anda)</span>' : '') + '</td><td><span class="tag ' + (u.role === 'admin' ? 'info' : '') + '">' + esc(u.role) + '</span></td>' +
        '<td class="r"><button class="btn sm" data-ue="' + esc(u.username) + '">Edit</button> ' + (u.username !== S.me.user ? '<button class="btn sm ghost" style="color:var(--bad)" data-ud="' + esc(u.username) + '">Hapus</button>' : '') + '</td></tr>').join('') +
      '</tbody></table></div>') +
      '<form id="uForm" autocomplete="off">' + '<section class="panel"><div class="panel-head"><div><h2 id="uLegend">Tambah pengguna</h2><p>Saat edit: kosongkan sandi bila tidak diubah</p></div></div><div class="noc-form-grid c3">' +
      inp('Username', 'username', '', 'text', 'required maxlength="32" pattern="[A-Za-z0-9_.\\-]{2,32}"') +
      sel('Role', 'role', 'viewer', [['viewer', 'viewer (hanya-baca)'], ['admin', 'admin (konfigurasi penuh)']]) +
      inp('Sandi', 'password', '', 'password', 'minlength="8" autocomplete="new-password"', 'Minimal 8 karakter') + '</div></section>' +
      setBar('<button type="button" class="btn ghost" id="uReset">Kosongkan</button><span style="flex:1"></span><button type="submit" class="btn primary">Simpan pengguna</button>') + '</form>';
    const fm = $('#uForm', p);
    const reset = () => { fm.reset(); fm.username.readOnly = false; $('#uLegend', p).textContent = 'Tambah pengguna'; };
    $('#uReset', p).onclick = reset;
    $$('[data-ue]', p).forEach(b => b.onclick = () => {
      const u = users.find(x => x.username === b.dataset.ue);
      fm.username.value = u.username; fm.username.readOnly = true; fm.role.value = u.role; fm.password.value = '';
      $('#uLegend', p).textContent = 'Edit ' + u.username; fm.scrollIntoView({ behavior: 'smooth' });
    });
    $$('[data-ud]', p).forEach(b => b.onclick = async () => {
      const ok = await act({
        title: 'Hapus pengguna ' + b.dataset.ud + '?', danger: true, yes: 'Hapus pengguna',
        msg: '<p>Akun <b>' + esc(b.dataset.ud) + '</b> dihapus dan semua sesi login-nya diputus.</p>',
        run: () => api('/api/users/delete', { username: b.dataset.ud }), ok: 'Pengguna dihapus', okMsg: 'Akun ' + b.dataset.ud + ' sudah dihapus.', fail: 'Pengguna tidak terhapus',
      });
      if (ok) route.force();
    });
    fm.onsubmit = async ev => {
      ev.preventDefault();
      const edit = fm.username.readOnly, name = fm.username.value.trim();
      const ok = await act({
        title: (edit ? 'Simpan perubahan ' : 'Tambah pengguna ') + name + '?', yes: 'Simpan',
        msg: '<p>' + (edit ? 'Role' + (fm.password.value ? ' dan sandi' : '') + ' akun <b>' + esc(name) + '</b> diperbarui.' : 'Akun <b>' + esc(name) + '</b> dibuat dengan role <b>' + esc(fm.role.value) + '</b>.') + '</p>',
        run: () => api('/api/users/save', { username: name, role: fm.role.value, password: fm.password.value }),
        ok: 'Pengguna tersimpan', okMsg: 'Akun ' + name + ' tersimpan.', fail: 'Pengguna tidak tersimpan', failNote: 'Periksa username dan sandi (minimal 8 karakter).',
      });
      if (ok) route.force();
    };
  }

  // =====================================================================
  // PENGATURAN: Backup & restore
  // =====================================================================
  async function pageBackup(p) {
    p.innerHTML = panel('Backup konfigurasi', 'Router, alert, pengguna, dan label interface sebagai <span class="mono">config.json</span>. Riwayat trafik (history.db) tidak termasuk.',
      '<div class="banner warn">File backup berisi community SNMP, token Telegram, dan hash sandi. Simpan di tempat aman.</div>' +
      '<a class="btn primary" href="api/backup" download>Unduh backup config.json</a>') +
      panel('Restore', 'Konfigurasi saat ini akan <b>diganti</b>. Bila backup tidak berisi pengguna, pengguna saat ini dipertahankan. Format config versi 1 juga diterima.',
        '<input type="file" id="rsFile" accept=".json,application/json"><div id="rsInfo" class="sm" style="margin:8px 0"></div>' +
        '<button class="btn danger" id="rsBtn" disabled>Restore konfigurasi</button>');
    let data = null;
    $('#rsFile', p).onchange = e => {
      const f = e.target.files[0]; data = null; $('#rsBtn', p).disabled = true;
      if (!f) return;
      const rd = new FileReader();
      rd.onload = () => {
        try {
          data = JSON.parse(rd.result);
          const n = Array.isArray(data.routers) ? data.routers.length : (data.host ? 1 : 0);
          $('#rsInfo', p).innerHTML = '<span class="lvl-ok">✓</span> File valid: <b>' + n + '</b> router, <b>' + ((data.users || []).length) + '</b> pengguna.';
          $('#rsBtn', p).disabled = false;
        } catch (err) { $('#rsInfo', p).innerHTML = '<span class="lvl-bad">✗ Bukan file JSON valid</span>'; }
      };
      rd.readAsText(f);
    };
    $('#rsBtn', p).onclick = async () => {
      if (!data) return;
      const ok = await act({
        title: 'Restore konfigurasi?', danger: true, yes: 'Restore',
        msg: '<p>Seluruh konfigurasi (router, alert, pengguna, label interface) <b>diganti</b> dengan isi file backup.</p><p class="muted">Tindakan ini tidak bisa dibatalkan, kecuali dengan me-restore backup lain. Unduh backup saat ini dulu bila perlu.</p>',
        run: () => api('/api/restore', { config: data }), ok: 'Konfigurasi dipulihkan', okMsg: r => r.routers + ' router dari file backup sudah aktif.', fail: 'Restore gagal',
      });
      if (ok) { await loadRouters(); await refreshMe(); }
    };
  }

  // =====================================================================
  // PENGATURAN: Diagnostik (diperbarui tiap 5 dtk selama halaman terbuka)
  // =====================================================================
  let diagMode = 'warn';
  function showDiag() {
    const p = $('#setDiag');
    p.innerHTML = '<section class="panel"><span class="skel skel-line"></span></section>';
    job('diag', 5000, () => renderDiag(p));
    tick();
  }
  async function renderDiag(p) {
    const d = await api('/api/diag');
    if (S.page !== 'diagnostik') return;
    const mb = b => isNum(b) ? (b / 1048576).toFixed(1) + ' MB' : '—';
    const kv = (k, v) => '<div><div class="k">' + k + '</div><div class="v">' + v + '</div></div>';
    const wm = Object.entries(d.watermarks).map(([k, v]) => k.replace('wm_', '') + ': ' + (v ? fmtShortDT(+v) : '—')).join(' · ');
    const L = d.logs.filter(l => diagMode === 'all' || l.level === 'WARNING' || l.level === 'ERROR' || l.level === 'CRITICAL');
    const scroll = $('#lgBox', p) ? $('#lgBox', p).scrollTop : 0;
    p.innerHTML = panel('Sistem', 'Status internal aplikasi, diperbarui otomatis tiap 5 detik',
      '<div class="noc-kv">' + kv('Versi aplikasi', esc(d.version)) + kv('Python', esc(d.python)) + kv('SQLite', esc(d.sqlite)) + kv('Platform', esc(d.platform)) +
      kv('Uptime proses', fmtDur(d.uptime)) + kv('Memori (RSS)', mb(d.rss)) + kv('Thread aktif', d.threads_total) + kv('Sesi login', d.sessions) +
      kv('Ukuran database', mb(d.db.db) + ' <span class="muted sm">+ WAL ' + mb(d.db.db_wal) + '</span>') + kv('Mode ping', esc(d.ping_mode || '—')) +
      kv('Notifikasi', 'terkirim ' + d.notifier.sent + ' · gagal ' + d.notifier.failed + ' · antri ' + d.notifier.queue) + kv('Lokasi DB', '<span class="mono sm">' + esc(d.db_path) + '</span>') + '</div>' +
      (d.notifier.last_err ? '<div class="banner err" style="margin:12px 0 0">Error notifikasi terakhir: ' + esc(d.notifier.last_err) + '</div>' : '')) +
      panel('Thread worker', '', '<div class="itable-wrap"><table class="itable"><thead><tr><th>Thread</th><th>Status</th><th class="r">Terakhir</th><th class="r">Run / Error</th><th>Info</th></tr></thead><tbody>' +
        d.threads.map(t => {
          const stale = t.age != null && t.age > Math.max(60, (t.interval || 10) * 4);
          const info = [t.router, isNum(t.poll_ms) ? t.poll_ms + ' ms' : '', t.mode, isNum(t.targets) ? t.targets + ' target' : '', isNum(t.took_ms) ? t.took_ms + ' ms' : '', isNum(t.queue) ? 'antri ' + t.queue : ''].filter(Boolean).join(' · ');
          return '<tr><td class="mono">' + esc(t.name) + '</td><td>' + (!t.ok ? '<span class="tag crit">error</span>' : stale ? '<span class="tag warn">macet?</span>' : '<span class="tag ok">ok</span>') + '</td>' +
            '<td class="r num">' + (t.age != null ? t.age + ' dtk lalu' : '—') + '</td><td class="r num">' + t.runs + ' / ' + t.errors + '</td><td class="sm">' + esc(info) + (t.error ? '<div class="lvl-bad">' + esc(t.error) + '</div>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>') +
      panel('Isi database', 'Watermark roll-up: ' + esc(wm), '<div class="noc-kv">' + Object.entries(d.rows).map(([k, v]) => kv(esc(k), isNum(v) ? v.toLocaleString('id-ID') + ' baris' : '—')).join('') + '</div>') +
      panel('Log terakhir', '', '<div class="logs" id="lgBox">' + (L.length ? L.map(l => '<div class="' + l.level + '">' + esc(new Date(l.ts * 1000).toLocaleString('id-ID')) + ' ' + l.level + ' ' + esc(l.src) + ': ' + esc(l.msg) + '</div>').join('') : '<div class="muted">Tidak ada log.</div>') + '</div>',
        '<div class="seg sm" id="lgSeg"><button data-l="warn"' + (diagMode === 'warn' ? ' class="on"' : '') + '>Warning &amp; error</button><button data-l="all"' + (diagMode === 'all' ? ' class="on"' : '') + '>Semua</button></div>');
    $('#lgBox', p).scrollTop = scroll;
    $$('#lgSeg button', p).forEach(b => b.onclick = () => { diagMode = b.dataset.l; renderDiag(p).catch(() => {}); });
    refilter();
  }

  // =====================================================================
  // PENGATURAN: Akun
  // =====================================================================
  async function pageAccount(p) {
    p.innerHTML = panel('Akun Anda', 'Masuk sebagai <b>' + esc(S.me.user) + '</b> · role <span class="tag ' + (isAdmin() ? 'info' : '') + '">' + esc(S.me.role) + '</span> · NOC Monitor v' + esc(S.me.version),
      (isAdmin() ? '' : '<div class="banner warn">Akun viewer bersifat hanya-baca. Hubungi admin untuk mengubah konfigurasi.</div>') +
      (S.me.panel ? '<div class="banner info" style="margin:0">Anda masuk lewat panel. Sandi dan logout diatur di panel.</div>' : '<p class="muted sm" style="margin:0">Keluar dari NOC lewat menu pengguna di kanan atas.</p>')) +
      (S.me.panel ? '' : '<form id="pwForm" autocomplete="off">' + panel('Ganti sandi', 'Mengganti sandi memutus sesi login Anda di perangkat lain', '<div class="noc-form-grid c3">' +
        inp('Sandi lama', 'old', '', 'password', 'required autocomplete="current-password"') +
        inp('Sandi baru', 'new', '', 'password', 'required minlength="8" autocomplete="new-password"') +
        inp('Ulangi sandi baru', 'new2', '', 'password', 'required minlength="8" autocomplete="new-password"') + '</div>') +
        setBar('<span style="flex:1"></span><button type="submit" class="btn primary">Ganti sandi</button>') + '</form>');
    if (S.me.panel) return;
    const fm = $('#pwForm', p);
    fm.onsubmit = async ev => {
      ev.preventDefault();
      if (fm.new.value !== fm.new2.value) return resultDlg('err', 'Sandi tidak sama', 'Ulangi sandi baru persis sama dengan sandi baru.');
      const ok = await act({
        title: 'Ganti sandi?', yes: 'Ganti sandi', msg: '<p>Sandi akun <b>' + esc(S.me.user) + '</b> diganti. Sesi login di perangkat lain akan diputus.</p>',
        run: () => api('/api/account/password', { old: fm.old.value, new: fm.new.value }), ok: 'Sandi diganti', okMsg: 'Gunakan sandi baru saat masuk berikutnya.',
        fail: 'Sandi tidak diganti', failNote: 'Periksa sandi lama lalu coba lagi.',
      });
      if (ok) { fm.reset(); await refreshMe(); }
    };
  }

  // =====================================================================
  // INIT
  // =====================================================================
  async function refreshMe() {
    S.me = await api('/api/me');
    S.th = S.me.thresholds || {};
    document.body.classList.toggle('is-viewer', !isAdmin());
    $$('.admin-only').forEach(el => { el.hidden = !isAdmin(); });
    $('#pwBanner').hidden = !(S.me.initial_password && isAdmin());
    $('#btnPanel').hidden = !S.me.panel;
    $('#btnLogout').hidden = !!S.me.panel;
    $('#userName').textContent = S.me.user ? S.me.user.charAt(0).toUpperCase() + S.me.user.slice(1) : 'Admin';
    $('#sideVer').textContent = 'NOC Monitor v' + S.me.version;
  }
  async function init() {
    try {
      await refreshMe();
      await loadRouters();
    } catch (e) {
      toast(e.message, 'err'); setTimeout(init, 5000); return;
    }
    const m = location.hash.match(/^#\/r\/([\w-]+)/);
    if (m) history.replaceState(null, '', '#/router/' + m[1]);
    else if (!/^#\/[a-z]/.test(location.hash) || location.hash === '#/overview') history.replaceState(null, '', !S.routers.length && isAdmin() ? '#/router/baru' : '#/dasbor');
    route();
  }
  window.addEventListener('resize', () => { if (isRouterView() && usageData) { clearTimeout(window.__ur); window.__ur = setTimeout(renderUsage, 200); } });
  init();
})();
