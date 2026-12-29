/* NOC Monitoring - dashboard */
let LOC = (window.I18N && window.I18N.locale) || 'id-ID';
const T = (s) => (window.I18N ? window.I18N.T(s) : s);
(() => {
  'use strict';

  /* ================= util ================= */
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const ls = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
  };
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

  /* ---------- halaman (pager) untuk daftar panjang ----------
     PG.slice(key, list, per) memotong daftar sesuai halaman aktif; PG.html(key, info) membuat tombol
     1 2 3 … ; PG.on(key, fn) mendaftarkan fungsi gambar ulang saat halaman diganti. */
  const PG = {
    page: {}, fn: {},
    on(key, fn) { this.fn[key] = fn; },
    reset(key) { this.page[key] = 1; },
    info(key, total, per) {
      const pages = Math.max(1, Math.ceil(total / per));
      const p = Math.min(Math.max(1, this.page[key] || 1), pages);
      this.page[key] = p;
      return { key, p, pages, total, per, from: total ? (p - 1) * per + 1 : 0, to: Math.min(total, p * per) };
    },
    slice(key, list, per) {
      const i = this.info(key, list.length, per);
      return Object.assign(i, { rows: list.slice(i.from ? i.from - 1 : 0, i.to) });
    },
    html(i) {
      if (!i || i.pages <= 1) return '';
      const nums = [];
      for (let n = 1; n <= i.pages; n++) {
        if (n === 1 || n === i.pages || Math.abs(n - i.p) <= 1) nums.push(n);
        else if (nums[nums.length - 1] !== '…') nums.push('…');
      }
      const b = (n, label, dis, aria) => `<button type="button" class="pg-b${n === i.p && !aria ? ' on' : ''}" data-pgk="${i.key}" data-pg="${n}" ${dis ? 'disabled' : ''} aria-label="${aria || `Halaman ${n}`}"${n === i.p && !aria ? ' aria-current="page"' : ''}>${label}</button>`;
      return `<div class="pager" data-notr-num><span class="pg-info">${i.from}–${i.to} dari ${i.total}</span><div class="pg-btns">
        ${b(i.p - 1, '‹', i.p <= 1, 'Halaman sebelumnya')}${nums.map((n) => (n === '…' ? '<span class="pg-gap">…</span>' : b(n, n))).join('')}${b(i.p + 1, '›', i.p >= i.pages, 'Halaman berikutnya')}</div></div>`;
    },
    // pasang pager tepat setelah elemen daftar (dibuat bila belum ada)
    put(el, i) {
      if (!el) return;
      let pg = el.nextElementSibling;
      if (!pg || !pg.classList.contains('pg-slot')) { pg = document.createElement('div'); pg.className = 'pg-slot'; el.after(pg); }
      const h = this.html(i);
      if (pg.dataset.h !== h) { pg.innerHTML = h; pg.dataset.h = h; }
    },
  };
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-pgk]');
    if (!b || b.disabled) return;
    e.preventDefault();
    PG.page[b.dataset.pgk] = Number(b.dataset.pg);
    PG.fn[b.dataset.pgk]?.();
  });

  /* ---------- angka & waktu: satu format di semua tempat ----------
     Desimal mengikuti bahasa tampilan (ID: 25,6 · EN: 25.6), jam selalu memakai titik dua. */
  const nfCache = {};
  const nf = (v, d = 0) =>
    (nfCache[`${LOC}|${d}`] ||= new Intl.NumberFormat(LOC, { minimumFractionDigits: d, maximumFractionDigits: d })).format(v);
  /** satu desimal hanya bila memang ada pecahannya */
  const dec1 = (v) => (Math.round(v * 10) % 10 ? 1 : 0);
  const p2 = (n) => String(n).padStart(2, '0');
  const hm = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const hms = (d) => `${hm(d)}:${p2(d.getSeconds())}`;

  const unitFmt = (base, units) => (v) => {
    if (!isNum(v)) return '–';
    let i = 0;
    while (v >= base - 0.5 && i < units.length - 1) { v /= base; i++; } // 999,9 Kbps ditulis 1,0 Mbps, bukan 1.000 Kbps
    return `${nf(v, v >= 99.95 || i === 0 ? 0 : 1)} ${units[i]}`;
  };
  const fmtBps = unitFmt(1000, ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps']);
  const fmtBytes = unitFmt(1024, ['B', 'KB', 'MB', 'GB', 'TB']);
  // semua durasi berjalan memakai format seperti MikroTik: "1d 11:13:20"
  function fmtUptime(s) {
    if (!isNum(s) || s < 0) return '–';
    const d = Math.floor(s / 86400);
    return `${d ? d + 'd ' : ''}${p2(Math.floor((s % 86400) / 3600))}:${p2(Math.floor((s % 3600) / 60))}:${p2(Math.floor(s % 60))}`;
  }
  const nowS = () => Math.floor(Date.now() / 1000);
  // perangkat offline: lama offline sejak terakhir terlihat, format sama
  const offFor = (lastSeen) =>
    isNum(lastSeen) && lastSeen > 0
      ? `<span class="t-bad" title="Terakhir terlihat ${fmtTime(lastSeen, true)}">${fmtUptime(Math.max(0, nowS() - lastSeen))}</span>`
      : '<span class="muted" title="Belum pernah online sejak ditambahkan">–</span>';
  // lama sejak waktu teks OLT "2026-12-13 13:05:00" (detik)
  const sinceText = (t) => {
    const ms = Date.parse(String(t || '').replace(' ', 'T'));
    return Number.isFinite(ms) ? Math.max(0, Math.floor((Date.now() - ms) / 1000)) : null;
  };
  const pct = (a, b) => (isNum(a) && isNum(b) && b > 0 ? (a / b) * 100 : null);
  const fmtPct = (v) => (isNum(v) ? `${nf(v, v < 10 ? dec1(v) : 0)}%` : '–');
  const fmtNum = (v) => (isNum(v) ? nf(v) : '–');
  const fmtTemp = (v) => (isNum(v) ? `${nf(v, dec1(v))}°C` : '–');
  const fmtVolt = (v) => (isNum(v) ? `${nf(v, 1)} V` : '–');
  const fmtMs = (v) => (isNum(v) ? `${nf(v, v < 10 ? 1 : 0)} ms` : '–');
  // label sumbu grafik: jam untuk <=24 jam, tanggal+jam untuk 7/30 hari
  function axisLabel(ts, range) {
    const d = new Date(ts * 1000);
    if (range === '1y') return `${d.getDate()} ${BLN[d.getMonth()]}`;
    if (range === '7d' || range === '30d') return `${d.getDate()}/${d.getMonth() + 1} ${hm(d)}`;
    return range === 'rt' ? hms(d) : hm(d);
  }
  function fmtTime(ts, withDate) {
    const d = new Date(ts * 1000);
    return withDate ? `${p2(d.getDate())} ${BLN[d.getMonth()]} ${hm(d)}` : hm(d);
  }
  /** hari ini: "16:08" · hari lain: "25 Des 16:08" */
  const fmtWhen = (ts) => fmtTime(ts, new Date(ts * 1000).toDateString() !== new Date().toDateString());
  const level = (p) => (!isNum(p) ? '' : p >= 90 ? 'bad' : p >= 75 ? 'warn' : '');
  const STATUS_TXT = { up: 'Online', down: 'Offline', unknown: 'Menunggu', disabled: 'Nonaktif' };
  const SRC_TXT = { interface: 'via interface PPPoE', queue: 'perkiraan via queue hotspot' };
  const IFTYPE = { 6: 'ethernet', 209: 'bridge', 135: 'vlan', 131: 'tunnel', 23: 'ppp', 71: 'wireless', 53: 'virtual', 24: 'loopback', 161: 'bonding' };

  function toast(msg, bad) {
    const el = document.createElement('div');
    el.className = bad ? 't-item bad' : 't-item ok';
    el.setAttribute('role', bad ? 'alert' : 'status');
    const ic = bad
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>';
    el.innerHTML = `<span class="t-ic">${ic}</span><span class="t-msg">${esc(T(String(msg ?? '')))}</span><button type="button" class="t-x" aria-label="Tutup">✕</button>`;
    let alive = true;
    const rm = () => {
      if (!alive) return;
      alive = false;
      el.classList.add('out');
      setTimeout(() => el.remove(), 180);
    };
    el.querySelector('.t-x').onclick = rm;
    const host = $('#toast');
    while (host.children.length >= 3) host.firstElementChild.remove();
    host.appendChild(el);
    setTimeout(rm, bad ? 5200 : 3800);
  }

  function confirmModal({ title, body, note, okText, danger, onConfirm }) {
    $('#modal-root').innerHTML = `
      <div class="modal-bg"><div class="modal" role="dialog" aria-modal="true" style="max-width:440px">
        <h2>${esc(T(title))}</h2>
        <div>${body}</div>
        ${note ? `<p class="small muted">${note}</p>` : ''}
        <div class="foot">
          <button type="button" class="btn" id="cm-no">${esc(T('Batal'))}</button>
          <button type="button" class="btn ${danger ? 'danger solid' : 'primary'}" id="cm-yes">${esc(T(okText))}</button>
        </div>
      </div></div>`;
    $('#cm-no').onclick = closeModal;
    $('#cm-yes').onclick = async () => {
      const b = $('#cm-yes');
      b.disabled = true;
      try {
        await onConfirm();
        closeModal();
      } catch (err) {
        toast(err.message, true);
        if (b.isConnected) b.disabled = false;
      }
    };
    $('#cm-yes').focus();
  }

  async function api(method, url, body) {
    let res;
    try {
      res = await fetch(url, {
        method,
        credentials: 'same-origin',
        headers: body ? { 'Content-Type': 'application/json' } : {},
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (_) {
      throw new Error('Server tidak menjawab. Periksa koneksi atau apakah aplikasi sedang berjalan.');
    }
    let data = null;
    try { data = await res.json(); } catch {}
    if (res.status === 401 && url !== '/api/login') {
      showLogin();
      throw Object.assign(new Error('Sesi berakhir, silakan login ulang'), { auth: true });
    }
    if (!res.ok) throw new Error(data?.error || `Server menjawab dengan kesalahan (HTTP ${res.status})`);
    return data;
  }

  /** kotak pesan gagal muat + tombol coba lagi */
  function errBox(msg, retry) {
    const el = document.createElement('div');
    el.className = 'card err-box';
    el.innerHTML = `<span class="eb-ic">${ICON.alert}</span><b>Data tidak bisa dimuat</b><p class="muted">${esc(T(String(msg || '')))}</p><button type="button" class="btn primary">Coba lagi</button>`;
    $('button', el).onclick = retry;
    return el;
  }

  /* ================= state ================= */
  // rentang waktu grafik diingat per halaman di browser ini
  const RANGES = [['rt', 'Realtime'], ['1h', '1 jam'], ['6h', '6 jam'], ['12h', '12 jam'], ['24h', '24 jam'], ['7d', '7 hari'], ['30d', '30 hari'], ['1y', '1 tahun']];
  const OLT_RANGES = [['rt', 'Realtime'], ['1h', '1 jam'], ['6h', '6 jam'], ['24h', '24 jam'], ['7d', '7 hari'], ['30d', '30 hari']];
  const savedRange = (() => { try { return JSON.parse(ls.get('msm-range')) || {}; } catch { return {}; } })();
  const ONU_RANGES = [['24h', '24 jam'], ['7d', '7 hari'], ['30d', '30 hari']];
  const rangeOf = (page, list, def = 'rt') => (list.some(([k]) => k === savedRange[page]) ? savedRange[page] : def);
  const keepRange = (page, v) => { savedRange[page] = v; ls.set('msm-range', JSON.stringify(savedRange)); return v; };

  const S = {
    routers: new Map(),
    olts: new Map(),
    starlinks: new Map(),
    star: { id: null, range: rangeOf('star', OLT_RANGES) },
    fleet: { range: rangeOf('fleet', RANGES), status: 'all' },
    olt: { id: null, range: rangeOf('olt', OLT_RANGES), filter: 'all', search: '', sort: null },
    socket: null,
    view: null,
    charts: {},
    detail: { id: null, range: rangeOf('detail', RANGES), ifaceId: null },
    brand: { name: 'NOC Monitoring', sub: 'MikroTik · OLT' },
    started: false,
  };
  let chartTimer = null;
  let domTimer = null;
  const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  /** Tutup modal apa pun, hancurkan instance Chart.js modal, dan kembalikan fokus keyboard */
  function closeModal() {
    for (const k of ['onuopt', 'onutr']) {
      S.charts[k]?.destroy();
      delete S.charts[k];
    }
    S.onuModal = null;
    S.modalForm = null;
    const root = $('#modal-root');
    if (root) root.innerHTML = '';
    if (S.lastFocus && S.lastFocus.isConnected) {
      try { S.lastFocus.focus(); } catch (_) {}
    }
    S.lastFocus = null;
  }
  const formData = (f) => JSON.stringify([...new FormData(f).entries()]);
  /** Ingat isi awal form di modal supaya isian yang sudah diubah tidak hilang karena salah klik */
  const guardForm = (f) => { S.modalForm = { el: f, first: formData(f) }; };
  /** Klik di luar modal atau tombol Esc: tutup, kecuali modal terkunci atau formnya sudah diisi */
  function dismissModal() {
    const bg = $('#modal-root .modal-bg');
    if (!bg || bg.dataset.lock) return;
    const g = S.modalForm;
    if (g?.el.isConnected && formData(g.el) !== g.first) {
      if (!$('.dirty-note', g.el)) $('.foot', g.el)?.insertAdjacentHTML('beforebegin', '<div class="dirty-note" role="status">Isian belum disimpan. Klik Batal untuk membuangnya.</div>');
      g.el.classList.remove('nudge');
      void g.el.offsetWidth;
      g.el.classList.add('nudge');
      return;
    }
    closeModal();
  }
  document.addEventListener('mousedown', (e) => { if (e.target.classList?.contains('modal-bg')) dismissModal(); });
  function setChartLoading(ids, on) {
    for (const id of ids) document.getElementById(id)?.closest('.chart-card')?.classList.toggle('loading', !!on);
  }
  /** Jadwalkan pembaruan grafik: untuk Realtime ikuti event socket kelompok (router/OLT) agar 100% serempak; rentang lain tiap 1 menit */
  function scheduleCharts(range, fn) {
    clearInterval(chartTimer);
    if (range === 'rt') return;
    chartTimer = setInterval(fn, 60000);
  }
  /** jalankan `fn` paling sering tiap `ms`: langsung pada panggilan pertama, lalu sekali lagi bila ada panggilan susulan */
  function throttle(fn, ms) {
    let last = 0, timer = null;
    const run = () => { last = Date.now(); timer = null; fn(); };
    return () => {
      if (timer) return;
      const wait = last + ms - Date.now();
      if (wait <= 0) run();
      else timer = setTimeout(run, wait);
    };
  }
  const lastHtml = new WeakMap();
  /** ganti isi elemen hanya bila berubah (mencegah kedip & menghemat kerja browser) */
  const setHtmlIfChanged = (el, html) => {
    if (!el || lastHtml.get(el) === html) return false;
    lastHtml.set(el, html);
    el.innerHTML = html;
    return true;
  };

  /* ================= tema ================= */
  function toggleTheme() {
    const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    ls.set('msm-theme', t);
    const tc = $('meta[name="theme-color"]');
    if (tc) tc.content = t === 'dark' ? '#0b1120' : '#f5f7fa';
    $('#theme-btn').innerHTML = t === 'light' ? ICON.sun : ICON.moon;
    if (S.view === 'detail') renderCharts();
    if (S.view === 'olt') renderOltCharts();
    if (S.view === 'fleet') renderFleetCharts();
    if (S.view === 'starlink') { renderStarCharts(); drawStarMap(); }
  }
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  /* ---------- tombol mata untuk semua isian password ---------- */
  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/></svg>';
  /* Isian otomatis browser & pengelola password hanya untuk halaman login / setup awal.
     Browser mengabaikan autocomplete="off" pada type=password, jadi di luar login kolom rahasia
     dijadikan teks yang disamarkan lewat CSS (.rahasia). */
  const LOGIN_FORMS = '#login-form, #setup-form';
  const BISA_SAMAR = !!window.CSS?.supports?.('-webkit-text-security', 'disc');
  function noAutofill(root) {
    root.querySelectorAll('form').forEach((f) => { if (!f.matches(LOGIN_FORMS)) f.setAttribute('autocomplete', 'off'); });
    root.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea').forEach((el) => {
      if (el.closest(LOGIN_FORMS)) return;
      const rahasia = el.type === 'password';
      if (rahasia && BISA_SAMAR) { el.type = 'text'; el.classList.add('rahasia'); }
      if (rahasia) { el.spellcheck = false; el.setAttribute('autocapitalize', 'off'); el.setAttribute('autocorrect', 'off'); }
      el.setAttribute('autocomplete', el.type === 'password' ? 'new-password' : 'off');
      for (const a of ['data-1p-ignore', 'data-lpignore', 'data-bwignore']) el.setAttribute(a, 'true');
      el.setAttribute('data-form-type', 'other');
    });
  }
  function addEyes(root) {
    for (const inp of root.querySelectorAll('input[type=password]:not([data-eye]), input.rahasia:not([data-eye])')) {
      inp.dataset.eye = '1';
      const w = document.createElement('span');
      w.className = 'pw-wrap';
      inp.before(w);
      w.append(inp);
      w.insertAdjacentHTML('beforeend', `<button type="button" class="pw-eye" tabindex="-1" aria-label="Tampilkan password" title="Tampilkan password">${EYE}</button>`);
    }
  }
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { noAutofill(n); addEyes(n); } }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.pw-eye');
    if (!b) return;
    e.preventDefault();
    const inp = b.parentElement.querySelector('input');
    const samar = inp.classList.contains('rahasia');
    const show = samar ? !inp.classList.contains('tampak') : inp.type === 'password';
    if (samar) inp.classList.toggle('tampak', show); else inp.type = show ? 'text' : 'password';
    b.innerHTML = show ? EYE_OFF : EYE;
    const t = window.I18N?.T ? window.I18N.T(show ? 'Sembunyikan password' : 'Tampilkan password') : '';
    b.setAttribute('aria-label', t); b.title = t;
  });

  function applyBrand(b) {
    if (!b || !b.name) return;
    S.brand = { name: b.name, sub: b.sub || '' };
    document.title = S.brand.name;
    const am = $('meta[name="apple-mobile-web-app-title"]');
    if (am) am.content = S.brand.name;
    $$('[data-brand-name]').forEach((el) => { el.textContent = S.brand.name; });
    $$('[data-brand-sub]').forEach((el) => {
      el.textContent = S.brand.sub;
      el.hidden = !S.brand.sub;
    });
  }

  /* ================= login & setup awal ================= */
  function authBrandPanel(isSetup) {
    const body = isSetup
      ? `<h2>Siapkan panel monitoring Anda.</h2>
         <p class="auth-desc">Tiga langkah cepat untuk mulai memantau jaringan MikroTik dan OLT Anda secara realtime.</p>
         <ol class="auth-steps">
           <li class="on"><span>1</span><div><b>Buat password admin</b><small>Terenkripsi scrypt di database lokal</small></div></li>
           <li><span>2</span><div><b>Tambah router &amp; OLT</b><small>Cukup IP &amp; SNMP read-only</small></div></li>
           <li><span>3</span><div><b>Pantau realtime</b><small>Trafik, redaman ONU &amp; notif Telegram</small></div></li>
         </ol>`
      : `<h2>Pantau jaringan Anda secara realtime.</h2>
         <p class="auth-desc">Satu dashboard terpadu untuk trafik, resource MikroTik, status &amp; redaman optik ONU C-Data.</p>
         <ul class="auth-feats">
           <li>${ICON.router}<span>Trafik &amp; resource MikroTik (SNMP v2c / v3)</span></li>
           <li>${ICON.olt}<span>Status, redaman optik &amp; trafik ONU C-Data</span></li>
           <li>${ICON.bell}<span>Notifikasi Telegram &amp; riwayat hingga 1 tahun</span></li>
         </ul>`;
    return `
      <div class="auth-side">
        <div class="auth-brand">${logo()}<div><b data-brand-name data-notr>${esc(S.brand.name)}</b><small data-brand-sub data-notr${S.brand.sub ? '' : ' hidden'}>${esc(S.brand.sub)}</small></div></div>
        <div class="auth-copy">${body}</div>
        <div class="auth-foot"><span class="auth-pill"><i></i>SNMP Read-Only · Live</span></div>
      </div>`;
  }

  async function showLogin(skipCheck) {
    S.socket?.disconnect();
    S.socket = null;
    S.started = false;
    destroyCharts();
    if (!skipCheck) {
      const st = await api('GET', '/api/setup').catch(() => null);
      if (st?.brand) applyBrand(st.brand);
      if (st?.needed) return showSetup();
    }
    $('#app').innerHTML = `
      <div class="login-wrap">
        <div class="auth-tools">${langSwitch()}</div>
        <div class="auth-card">
          ${authBrandPanel(false)}
          <form class="auth-main" id="login-form">
            <div class="auth-head">
              <h1>Masuk ke dashboard</h1>
              <p class="muted">Masukkan password dashboard untuk mengakses panel monitoring.</p>
            </div>
            <label class="field">Password
              <input type="password" name="password" placeholder="Masukkan password…" autocomplete="current-password" autofocus required>
            </label>
            <div class="err auth-err" id="login-err"></div>
            <button class="btn primary block auth-submit" type="submit" disabled>Masuk</button>
          </form>
        </div>
      </div>`;
    const lf = $('#login-form');
    window.I18N?.apply?.($('#app'));
    const sub = $('button[type=submit]', lf);
    lf.password.addEventListener('input', () => {
      sub.disabled = !lf.password.value;
      if ($('#login-err').textContent) $('#login-err').textContent = '';
    });
    lf.addEventListener('submit', async (e) => {
      e.preventDefault();
      sub.disabled = true;
      sub.textContent = T('Memproses…');
      try {
        await api('POST', '/api/login', { password: lf.password.value });
        startApp();
      } catch (err) {
        $('#login-err').textContent = err.message;
        sub.textContent = T('Masuk');
      } finally {
        sub.disabled = !lf.password.value;
      }
    });
  }

  const langSwitch = () => `<div class="login-lang"><span data-notr>${Object.entries(LANG_NAME).map(([k, [code, name]]) => `<a href="#" data-lang="${k}" class="${k === CUR_LANG ? 'on' : ''}" title="${name}" aria-label="${name}">${code}</a>`).join('<span>·</span>')}</span>
    <button type="button" class="login-theme" id="theme-btn" title="Ganti tema gelap/terang" aria-label="Ganti tema gelap/terang">${document.documentElement.dataset.theme === 'light' ? ICON.sun : ICON.moon}</button></div>`;
  document.addEventListener('click', (e) => { if (e.target.closest('.login-theme')) toggleTheme(); });
  document.addEventListener('click', (e) => {
    const a = e.target.closest('.login-lang [data-lang]');
    if (!a) return;
    e.preventDefault();
    if (a.dataset.lang !== CUR_LANG) window.I18N?.set(a.dataset.lang);
  });

  // setup pertama: belum ada password -> buat password admin dari web
  function showSetup() {
    $('#app').innerHTML = `
      <div class="login-wrap">
        <div class="auth-tools">${langSwitch()}</div>
        <div class="auth-card setup">
          ${authBrandPanel(true)}
          <form class="auth-main" id="setup-form">
            <div class="auth-head">
              <span class="badge wan auth-tag">Setup awal</span>
              <h1>Buat password admin</h1>
              <p class="muted">Aplikasi baru dipasang dan belum punya password. Buat password untuk mengamankan dashboard Anda.</p>
            </div>
            <label class="field">Password baru
              <input type="password" name="password" placeholder="Minimal 8 karakter" autocomplete="new-password" minlength="8" autofocus required>
            </label>
            <label class="field">Ulangi password
              <input type="password" name="confirm" placeholder="Ketik ulang password" autocomplete="new-password" minlength="8" required>
            </label>
            <div class="pw-rules" id="setup-rules">
              <span id="pr-len"><i></i>Minimal 8 karakter</span>
              <span id="pr-match"><i></i>Konfirmasi password cocok</span>
            </div>
            <div class="err auth-err" id="setup-err"></div>
            <button class="btn primary block auth-submit" type="submit" disabled>Simpan &amp; masuk</button>
          </form>
        </div>
      </div>`;
    const sf = $('#setup-form');
    window.I18N?.apply?.($('#app'));
    const sub = $('button[type=submit]', sf);
    const syncRules = () => {
      const p1 = sf.password.value;
      const p2 = sf.confirm.value;
      const okLen = p1.length >= 8;
      const okMatch = okLen && p2.length > 0 && p1 === p2;
      $('#pr-len').classList.toggle('ok', okLen);
      $('#pr-match').classList.toggle('ok', okMatch);
      sub.disabled = !(okLen && okMatch);
      if ($('#setup-err').textContent) $('#setup-err').textContent = '';
    };
    sf.password.addEventListener('input', syncRules);
    sf.confirm.addEventListener('input', syncRules);
    sf.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (sf.password.value !== sf.confirm.value) return ($('#setup-err').textContent = 'Konfirmasi password tidak sama');
      sub.disabled = true;
      sub.textContent = T('Menyimpan…');
      try {
        await api('POST', '/api/setup', { password: sf.password.value, confirm: sf.confirm.value });
        startApp();
      } catch (err) {
        $('#setup-err').textContent = err.message;
        sub.textContent = T('Simpan & masuk');
        if (/sudah dibuat/i.test(err.message)) setTimeout(showLogin, 1200);
      } finally {
        syncRules();
      }
    });
  }

  // batas warna ping (bisa diatur di Pengaturan)
  const PW = () => S.pingWarn || 60;
  const PB = () => S.pingBad || 150;

  // pilihan bahasa (diperbarui langsung tanpa reload halaman)
  let CUR_LANG = (window.I18N && window.I18N.lang) || 'id';
  const LANG_NAME = { id: ['ID', 'Bahasa Indonesia'], en: ['EN', 'English'] };
  const syncLangVars = () => {
    CUR_LANG = (window.I18N && window.I18N.lang) || 'id';
    LOC = (window.I18N && window.I18N.locale) || 'id-ID';
    BLN = (window.I18N && window.I18N.months) || ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  };

  // menu tarik-turun sederhana (bahasa, akun)
  function bindDD(id) {
    const dd = document.getElementById(id);
    if (!dd) return;
    const menu = $('.dd-menu', dd);
    const btn = $('.btn', dd);
    const setOpen = (o) => { menu.hidden = !o; btn.setAttribute('aria-expanded', String(o)); dd.classList.toggle('open', o); };
    btn.onclick = (e) => { e.stopPropagation(); const o = menu.hidden; $$('.top-dd .dd-menu').forEach((m) => { m.hidden = true; m.parentElement.classList.remove('open'); }); setOpen(o); };
    menu.addEventListener('click', () => setOpen(false));
    const onDocClick = (e) => {
      if (!dd.isConnected) return document.removeEventListener('click', onDocClick);
      if (!dd.contains(e.target)) setOpen(false);
    };
    document.addEventListener('click', onDocClick);
  }

  // custom dropdown modern untuk pilihan interface & rentang waktu (.range-pick)
  function closePickers(except) {
    $$('.pick-dd.open').forEach((d) => {
      if (d === except) return;
      d.classList.remove('open');
      const m = $('.pick-menu', d), b = $('.pick-btn', d);
      if (m) m.hidden = true;
      if (b) b.setAttribute('aria-expanded', 'false');
    });
  }
  document.addEventListener('click', (e) => { if (!e.target.closest('.pick-dd')) closePickers(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closePickers(); });

  function syncPicker(sel) {
    if (!sel) return;
    const dd = sel.closest('.pick-dd');
    if (!dd) return;
    const valEl = $('.pick-val', dd), menu = $('.pick-menu', dd);
    const opts = [...sel.options];
    const cur = opts[sel.selectedIndex] || opts[0];
    if (valEl) valEl.textContent = cur ? T(cur.textContent) : '–';
    if (menu) {
      menu.innerHTML = opts.map((o, i) => {
        const on = i === sel.selectedIndex;
        return `<button type="button" role="option" class="${on ? 'on' : ''}" aria-selected="${on}" data-idx="${i}"><span>${esc(T(o.textContent))}</span>${on ? ICON.check : ''}</button>`;
      }).join('');
    }
  }

  function initPickers(root) {
    $$('.range-pick', root || document).forEach((el) => {
      if (el.classList.contains('pick-dd')) { syncPicker($('select', el)); return; }
      const sel = $('select', el);
      const ic = $('svg', el);
      if (!sel) return;
      const dd = document.createElement('div');
      dd.className = `dd pick-dd ${el.className}`;
      if (el.title) dd.title = el.title;
      sel.hidden = true;
      dd.appendChild(sel);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pick-btn';
      btn.setAttribute('aria-haspopup', 'listbox');
      btn.setAttribute('aria-expanded', 'false');
      btn.innerHTML = `${ic ? ic.outerHTML : ''}<span class="pick-val"></span>${ICON.caret}`;
      const menu = document.createElement('div');
      menu.className = 'dd-menu pick-menu';
      menu.setAttribute('role', 'listbox');
      menu.hidden = true;
      dd.appendChild(btn);
      dd.appendChild(menu);
      el.replaceWith(dd);
      syncPicker(sel);
      btn.onclick = (e) => {
        e.stopPropagation();
        const open = menu.hidden;
        closePickers(open ? dd : null);
        dd.classList.toggle('open', open);
        menu.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
      };
      menu.onclick = (e) => {
        const b = e.target.closest('button[data-idx]');
        if (!b) return;
        e.stopPropagation();
        const idx = Number(b.dataset.idx);
        const changed = sel.selectedIndex !== idx;
        sel.selectedIndex = idx;
        closePickers();
        syncPicker(sel);
        if (changed) sel.dispatchEvent(new Event('change', { bubbles: true }));
      };
    });
  }

  const svg = (d) => `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  const ICON = {
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    logout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>'),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    check: svg('<path d="M20 6 9 17l-5-5"/>'),
    edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    trash: svg('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'),
    menu: svg('<path d="M4 6h16M4 12h16M4 18h16"/>'),
    router: svg('<rect x="2" y="14" width="20" height="7" rx="2"/><path d="M6 17.5h.01M10 17.5h.01M15 14v-4"/><path d="M17.8 7.2a4 4 0 0 0-5.6 0"/><path d="M20.6 4.4a8 8 0 0 0-11.2 0"/>'),
    users: svg('<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>'),
    wifi: svg('<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><path d="M12 19.5h.01"/>'),
    swap: svg('<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>'),
    pulse: svg('<path d="M3 12h4l3-8 4 16 3-8h4"/>'),
    cpu: svg('<rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3M15 2v3M9 19v3M15 19v3M2 9h3M2 15h3M19 9h3M19 15h3"/>'),
    mem: svg('<rect x="2" y="7" width="20" height="10" rx="2"/><path d="M6 7v10M10 7v10M14 7v10M18 7v10"/>'),
    user: svg('<circle cx="12" cy="8" r="4" fill="currentColor" stroke="none"/><path d="M4 21a8 8 0 0 1 16 0z" fill="currentColor" stroke="none"/>'),
    bell: svg('<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>'),
    disk: svg('<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/>'),
    temp: svg('<path d="M14 14.8V4a2 2 0 0 0-4 0v10.8a4 4 0 1 0 4 0z"/>'),
    down: svg('<path d="M12 4v16M5 13l7 7 7-7"/>'),
    updown: svg('<path d="M8 4v15M4 15l4 4 4-4M16 20V5M12 9l4-4 4 4"/>'),
    up: svg('<path d="M12 20V4M5 11l7-7 7 7"/>'),
    dots: svg('<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>'),
    caret: svg('<path d="m6 9 6 6 6-6"/>'),
    globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    olt: svg('<rect x="2" y="4" width="20" height="7" rx="1.5"/><rect x="2" y="13" width="20" height="7" rx="1.5"/><path d="M6 7.5h.01M6 16.5h.01M10 7.5h8M10 16.5h8"/>'),
    onu: svg('<rect x="3" y="9" width="18" height="10" rx="2"/><path d="M7 14h.01M11 14h.01M8 9l-2-5M16 9l2-5"/>'),
    dish: svg('<path d="M4 10a7.8 7.8 0 0 0 10 10z"/><path d="m9.5 14.5 3-3"/><circle cx="13.5" cy="10.5" r="1.3"/><path d="M14 5a5 5 0 0 1 5 5M14 2a8 8 0 0 1 8 8M7 19l-2 3h6"/>'),
    power: svg('<path d="M12 3v9"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/>'),
    signal: svg('<path d="M4 20v-3M9 20v-7M14 20v-11M19 20V5"/>'),
    alert: svg('<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>'),
    dash: svg('<path d="M3 13h8V3H3zM13 21h8V11h-8zM3 21h8v-6H3zM13 3v6h8V3z"/>'),
    search: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    download: svg('<path d="M12 3v12m0 0-4-4m4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/>'),
  };

  const logo = () =>
    `<span class="logo"><svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 13h4l2.5-6 4 11 2.6-7 1.4 2h1.5"/><circle cx="20.2" cy="13" r="1.6" fill="#fff" stroke="none"/></svg></span>`;

  /* ================= app shell ================= */
  function renderShell() {
    const wasNoside = $('#shell')?.classList.contains('noside');
    $('#app').innerHTML = `
      <div class="shell" id="shell">
        <aside class="side" id="side">
          <div class="side-brand"><a href="#/">${logo()}<span><b data-brand-name data-notr>${esc(S.brand.name)}</b><small data-brand-sub data-notr${S.brand.sub ? '' : ' hidden'}>${esc(S.brand.sub)}</small></span></a><button type="button" class="side-close" id="side-close" title="Tutup menu" aria-label="Tutup menu">✕</button></div>
          <nav class="side-nav" id="nav">
            <div class="side-label">Menu</div>
            <a href="#/" data-nav="fleet" title="Dashboard" aria-label="Dashboard">${ICON.dash}<span class="nl">Dashboard</span></a>
            <a href="#/routers" data-nav="router" data-router-status="all" title="Router" aria-label="Router">${ICON.router}<span class="nl">Router</span><span class="side-badge" id="side-count"></span></a>
            <a href="#/olts" data-nav="olt" title="OLT" aria-label="OLT">${ICON.olt}<span class="nl">OLT</span><span class="side-badge" id="side-olt"></span></a>
            <a href="#/starlinks" data-nav="starlink" title="Starlink" aria-label="Starlink">${ICON.dish}<span class="nl">Starlink</span><span class="side-badge" id="side-star"></span></a>
            <a href="#/settings" data-nav="settings" title="Pengaturan" aria-label="Pengaturan">${ICON.gear}<span class="nl">Pengaturan</span></a>
          </nav>
          <div class="side-foot"><span data-brand-name data-notr>${esc(S.brand.name)}</span><span>v1.0</span></div>
        </aside>
        <div class="side-shade" id="side-shade"></div>
        <div class="main">
          <header class="topbar">
            <button class="btn icon" id="side-btn" title="Tampilkan/sembunyikan menu" aria-label="Tampilkan/sembunyikan menu">${ICON.menu}</button>
            <div class="top-title" id="top-title"></div>
            <div class="spacer"></div>
            <button type="button" class="top-search" id="qj-btn" title="Pencarian cepat (Ctrl+K)" aria-label="Pencarian cepat">${ICON.search}<span>Cari cepat…</span><kbd data-notr>Ctrl+K</kbd></button>
            <span class="live" id="live" title="Koneksi live ke server"><i></i><span>Live</span></span>
            <div class="dd top-dd" id="lang-dd">
              <button class="btn top-pill" aria-haspopup="menu" aria-expanded="false" title="Bahasa" aria-label="Bahasa">${ICON.globe}<span>${LANG_NAME[CUR_LANG][0]}</span>${ICON.caret}</button>
              <div class="dd-menu" role="menu" hidden>${Object.entries(LANG_NAME).map(([k, [code, name]]) => `<button role="menuitem" data-lang="${k}" class="${k === CUR_LANG ? 'on' : ''}" data-notr><b>${code}</b>${name}</button>`).join('')}</div>
            </div>
            <button class="btn icon" id="theme-btn" title="Ganti tema gelap/terang" aria-label="Ganti tema gelap/terang"></button>
            <div class="dd top-dd" id="user-dd">
              <button class="btn top-pill user-pill" aria-haspopup="menu" aria-expanded="false"><span class="avatar">${ICON.user}</span><span data-notr>admin</span>${ICON.caret}</button>
              <div class="dd-menu" role="menu" hidden>
                <a role="menuitem" href="#/settings">${ICON.gear}Pengaturan</a>
                <button type="button" role="menuitem" class="mob-only" id="mob-lang-btn">${ICON.globe}<span>${CUR_LANG === 'en' ? 'Bahasa: Indonesia' : 'Language: English'}</span></button>
                <div class="dd-sep"></div>
                <button role="menuitem" id="logout-btn">${ICON.logout}Keluar</button>
              </div>
            </div>
          </header>
          <div class="conn-bar" id="conn-bar" role="status" hidden>${ICON.alert}<span><b>Koneksi ke server terputus.</b> <span id="conn-txt"></span></span><button type="button" class="btn sm" id="conn-retry">Coba sekarang</button></div>
          <main id="view"></main>
        </div>
      </div>`;
    const shell = $('#shell');
    const narrow = () => document.documentElement.classList.contains('laci'); // tablet & HP
    // layar sedang (laptop kecil): menu ikon saja supaya tabel muat, kecuali pengguna membukanya sendiri
    const mid = () => window.matchMedia('(max-width: 1240px)').matches;
    const side = ls.get('msm-side');
    if (wasNoside || (!narrow() && (side === '0' || (side === null && mid())))) shell.classList.add('noside');
    $('#side-btn').onclick = () => {
      if (narrow()) shell.classList.toggle('side-open');
      else {
        shell.classList.toggle('noside');
        ls.set('msm-side', shell.classList.contains('noside') ? '0' : '1');
      }
      setTimeout(() => Object.values(S.charts).forEach((c) => c?.resize()), 220);
    };
    $('#side-shade').onclick = () => shell.classList.remove('side-open');
    $('#side-close').onclick = () => shell.classList.remove('side-open');
    $('#qj-btn').onclick = () => openQuickJump();
    $('#conn-retry').onclick = () => { S.socket?.disconnect(); S.socket?.connect(); };
    $('#theme-btn').onclick = toggleTheme;
    bindDD('lang-dd');
    bindDD('user-dd');
    $$('#lang-dd [data-lang]').forEach((b) => (b.onclick = () => b.dataset.lang !== CUR_LANG && window.I18N?.set(b.dataset.lang)));
    $('#mob-lang-btn').onclick = () => window.I18N?.set(CUR_LANG === 'en' ? 'id' : 'en');
    $('#theme-btn').innerHTML = document.documentElement.dataset.theme === 'light' ? ICON.sun : ICON.moon;
    $('#logout-btn').onclick = () => {
      confirmModal({
        title: 'Keluar dari dashboard?',
        body: esc(T('Anda perlu memasukkan password kembali untuk mengakses panel monitoring.')),
        okText: 'Keluar',
        danger: true,
        onConfirm: async () => {
          await api('POST', '/api/logout').catch(() => {});
          showLogin();
        },
      });
    };
    if (S.socket) setLiveState(S.socket.connected);
    window.I18N?.apply?.($('#app'));
  }

  function applyMe(me) {
    S.pollInterval = me.pollInterval;
    S.pingWarn = me.pingWarn || 60;
    S.pingBad = me.pingBad || 150;
    if (me.brand) applyBrand(me.brand);
  }
  async function loadDevices() {
    const [routers, olts, stars] = await Promise.all([
      api('GET', '/api/routers'),
      // data OLT gagal dimuat: bagian router tetap bisa dipakai
      api('GET', '/api/olts').catch((e) => { if (e.auth) throw e; return [...S.olts.values()]; }),
      api('GET', '/api/starlinks').catch((e) => { if (e.auth) throw e; return [...S.starlinks.values()]; }),
    ]);
    // kiriman live yang tiba selagi daftar ini dimuat bisa lebih baru: jangan ditimpa
    const newer = (r) => { const c = S.routers.get(r.id); return c && (c.updated_at || 0) > (r.updated_at || 0) ? c : r; };
    S.routers = new Map(routers.map((r) => [r.id, newer(r)]));
    S.lastUpd = Math.max(S.lastUpd || 0, ...routers.map((r) => r.updated_at || 0), ...olts.map((o) => (o.updated_at || 0) * 1000)) || null;
    // daftar OLT dari API tidak memuat ONU: pertahankan data ONU yang sudah ada
    S.starlinks = new Map(stars.map((s) => [s.id, s]));
    S.olts = new Map(olts.map((o) => [o.id, { ...o, onus: S.olts.get(o.id)?.onus }]));
  }

  async function startApp(me) {
    try {
      applyMe(me || (await api('GET', '/api/me')));
      await loadDevices();
    } catch (e) {
      // sesi habis: halaman login tampil. Selain itu tampilkan pesan, jangan halaman kosong
      if (!e.auth) bootError(e, () => startApp());
      return;
    }
    clearTimeout(bootTimer);
    S.started = true;
    renderShell();
    connectSocket();
    route();
  }

  let bootTimer = null;
  /** Server belum bisa dihubungi saat halaman dibuka: jelaskan, beri tombol, dan coba lagi sendiri */
  function bootError(e, retry) {
    clearTimeout(bootTimer);
    const again = () => { clearTimeout(bootTimer); retry(); };
    if (!$('.boot-err')) {
      $('#app').innerHTML = `<div class="boot-err"><div class="card">
        ${logo()}<h1>Dashboard belum bisa dibuka</h1><p class="muted" id="boot-msg"></p>
        <button type="button" class="btn primary" id="boot-again">Coba lagi</button>
        <p class="muted small">Dicoba lagi otomatis tiap 5 detik.</p></div></div>`;
    }
    $('#boot-msg').textContent = T(e.message);
    $('#boot-again').onclick = again;
    bootTimer = setTimeout(again, 5000);
  }

  window.I18N?.onChange?.(() => {
    syncLangVars();
    const app = $('#app');
    if (app) {
      app.classList.remove('lang-anim');
      void app.offsetWidth;
      app.classList.add('lang-anim');
    }
    if (S.started) {
      renderShell();
      route();
    } else if ($('#setup-form')) {
      const p1 = $('#setup-form').password.value;
      const p2 = $('#setup-form').confirm.value;
      showSetup();
      const sf = $('#setup-form');
      if (sf) {
        sf.password.value = p1;
        sf.confirm.value = p2;
        sf.password.dispatchEvent(new Event('input'));
      }
    } else if ($('#login-form')) {
      const p = $('#login-form').password.value;
      showLogin(true);
      const lf = $('#login-form');
      if (lf && p) {
        lf.password.value = p;
        lf.password.dispatchEvent(new Event('input'));
      }
    }
  });

  function drawSideRouters() {
    const el = $('#side-count');
    if (!el) return;
    const all = [...S.routers.values()];
    const down = all.filter((r) => r.status === 'down').length;
    el.textContent = all.length ? (down ? `${down} offline` : all.length) : '';
    el.classList.toggle('bad', down > 0);
    const ob = $('#side-olt');
    if (ob) {
      const ol = [...S.olts.values()];
      const od = ol.filter((o) => o.status === 'down').length;
      ob.textContent = ol.length ? (od ? `${od} offline` : ol.length) : '';
      ob.classList.toggle('bad', od > 0);
    }
    const sb = $('#side-star');
    if (sb) {
      const sl = [...S.starlinks.values()], sd = sl.filter((s) => starState(s)[0] === 'down').length;
      sb.textContent = sl.length ? (sd ? `${sd} offline` : sl.length) : '';
      sb.classList.toggle('bad', sd > 0);
    }
  }

  let connTimer = null;
  function setLiveState(connected) {
    const el = $('#live');
    if (!el) return;
    el.classList.toggle('on', connected);
    el.classList.toggle('off', !connected);
    const sp = $('span', el);
    if (sp) sp.textContent = connected ? 'Live' : 'Terputus';
    el.title = connected ? T('Koneksi live ke server') : T('Koneksi terputus, menyambung ulang…');
    // pita peringatan: angka di layar tidak bergerak lagi. Muncul setelah 3 detik agar putus sekejap tidak mengganggu
    clearTimeout(connTimer);
    const bar = $('#conn-bar');
    if (connected) {
      S.lostAt = null;
      bar.hidden = true;
      return;
    }
    S.lostAt ||= Date.now();
    connTimer = setTimeout(() => {
      if (!S.lostAt || !bar.isConnected) return;
      $('#conn-txt').textContent = T(`Angka di layar berhenti sejak ${hms(new Date(S.lastUpd || S.lostAt))}. Menyambung ulang otomatis…`);
      bar.hidden = false;
    }, Math.max(0, S.lostAt + 3000 - Date.now()));
  }

  function connectSocket() {
    // changed: halaman ini menerima router yang berubah saja, bukan seluruh daftar setiap kali
    const sock = io({ withCredentials: true, auth: { changed: 1 } });
    S.socket = sock;
    let first = true;
    sock.on('connect', () => {
      setLiveState(true);
      // tersambung lagi setelah putus: ambil keadaan terbaru tanpa menunggu siklus berikutnya
      if (!first) loadDevices().then(() => { if (S.socket === sock) redrawLive(); }).catch(() => {});
      first = false;
    });
    sock.on('disconnect', (reason) => {
      if (S.socket !== sock) return;
      setLiveState(false);
      // diputus server (password diganti / masa login habis): sambung lagi memakai cookie terbaru;
      // bila sudah tidak berlaku, server menjawab "unauthorized" dan halaman login tampil
      if (reason === 'io server disconnect') setTimeout(() => { if (S.socket === sock) sock.connect(); }, 300);
    });
    sock.on('connect_error', (err) => {
      if (S.socket !== sock) return;
      setLiveState(false);
      if (err.message === 'unauthorized') showLogin();
    });
    const redrawLive = () => {
      drawSideRouters();
      if (S.view === 'fleet') updateDash();
      else if (S.view === 'routers') drawList();
      else if (S.view === 'olts') drawOltList();
      else if (S.view === 'starlinks') drawStarList();
      else if (S.view === 'starlink' && S.starlinks.get(S.star.id)) updateStar(S.starlinks.get(S.star.id));
      else if (S.view === 'detail' && S.routers.get(S.detail.id)) updateDetail(S.routers.get(S.detail.id));
    };
    // router selesai dibaca pada saat yang berbeda-beda: kartu digambar ulang paling sering tiap detik,
    // grafik di awal putaran lalu sekali lagi setelah router lainnya melapor
    const dashCards = throttle(() => { if (S.view === 'fleet') updateDash(); }, 1000);
    const dashChart = throttle(() => { if (S.view === 'fleet' && S.fleet.range === 'rt') renderFleetCharts(true, 'router'); }, 4000);
    const applyRouterBatch = (list, isFull = false) => {
      if (!Array.isArray(list) || !list.length) return;
      const before = new Map(S.routers);
      if (isFull) S.routers.clear();
      for (const d of list) S.routers.set(d.id, d);
      S.lastUpd = Date.now();
      drawSideRouters();
      if (S.view === 'fleet') {
        dashCards();
        dashChart();
      } else if (S.view === 'routers') {
        updateRows(list, before);
      } else if (S.view === 'detail') {
        const d = S.routers.get(S.detail.id);
        if (!d && isFull) { location.hash = '#/routers'; return; }
        if (d && list.includes(d)) {
          updateDetail(d);
          if (S.detail.range === 'rt' && d.updated_at !== before.get(d.id)?.updated_at) renderCharts(null, true);
        }
      }
    };
    const applyOltBatch = (list) => {
      if (!list?.length) return;
      for (const d of list) S.olts.set(d.id, d);
      S.lastUpd = Date.now();
      drawSideRouters();
      if (S.view === 'olts') drawOltList();
      else if (S.view === 'olt') {
        const d = list.find((x) => x.id === S.olt.id);
        if (d) {
          updateOlt(d);
          if (S.olt.range === 'rt') renderOltCharts(true);
        }
      } else if (S.view === 'fleet') {
        updateDash();
        if (S.fleet.range === 'rt') renderFleetCharts(true, 'olt');
      }
      if (S.onuModal && list.some((x) => x.id === S.onuModal.oltId)) drawOnuModal();
    };
    sock.on('routers:changed', (list) => applyRouterBatch(list));
    sock.on('routers:batch', (list) => applyRouterBatch(list, true));
    sock.on('olts:batch', applyOltBatch);
    sock.on('olt:update', (d) => applyOltBatch([d]));
    sock.on('olt:removed', (id) => {
      S.olts.delete(id);
      drawSideRouters();
      if (S.view === 'olts') drawOltList();
      else if (S.view === 'olt' && S.olt.id === id) location.hash = '#/olts';
    });
    sock.on('starlink:update', applyStar);
    sock.on('starlink:removed', (id) => {
      S.starlinks.delete(id);
      drawSideRouters();
      if (S.view === 'fleet') updateDash();
      else if (S.view === 'starlinks') drawStarList();
      else if (S.view === 'starlink' && S.star.id === id) location.hash = '#/starlinks';
    });
    sock.on('router:removed', (id) => {
      S.routers.delete(id);
      drawSideRouters();
      if (S.view === 'fleet') updateDash();
      else if (S.view === 'routers') drawList();
      else if (S.view === 'detail' && S.detail.id === id) location.hash = '#/routers';
    });
  }

  function route() {
    if (!S.started) return;
    clearInterval(chartTimer);
    clearTimeout(domTimer);
    closeModal();
    destroyCharts();
    const h = location.hash;
    const m = h.match(/^#\/router\/(\d+)/);
    let navKey = 'fleet';
    if (m) { navKey = 'router'; renderDetail(Number(m[1])); }
    else if (h.startsWith('#/routers')) { navKey = 'router'; renderRouters(); }
    else if (h.match(/^#\/olt\/(\d+)/)) { navKey = 'olt'; renderOltDetail(Number(h.match(/^#\/olt\/(\d+)/)[1])); }
    else if (h.startsWith('#/olts')) { navKey = 'olt'; renderOlts(); }
    else if (h.startsWith('#/starlink')) {
      navKey = 'starlink';
      const sm = h.match(/^#\/starlink\/(\d+)/);
      if (sm) renderStarlink(Number(sm[1])); else renderStarlinks();
    }
    else if (h.startsWith('#/settings')) { navKey = 'settings'; renderSettings(); }
    else renderDashboard();
    $$('#nav > a').forEach((a) => a.classList.toggle('on', a.dataset.nav === navKey));
    drawSideRouters();
    $('#shell')?.classList.remove('side-open');
    const titles = { fleet: 'Dashboard', settings: 'Pengaturan', router: 'Router', olt: 'OLT', starlink: 'Starlink' };
    const om = h.match(/^#\/olt\/(\d+)/);
    $('#top-title').innerHTML = m
      ? `<a href="#/routers" class="big">Router</a><span class="sep">/</span><b class="big">${esc(S.routers.get(Number(m[1]))?.name || 'Router')}</b>`
      : om
        ? `<a href="#/olts" class="big">OLT</a><span class="sep">/</span><b class="big" id="top-olt">${esc(S.olts.get(Number(om[1]))?.name || 'OLT')}</b>`
        : /^#\/starlink\/\d/.test(h)
          ? `<a href="#/starlinks" class="big">Starlink</a><span class="sep">/</span><b class="big">${esc(S.starlinks.get(Number(h.split('/')[2]))?.name || 'Starlink')}</b>`
          : `<h1 class="big">${titles[navKey]}</h1>`;
    window.I18N?.apply?.($('#app'));
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  /* ================= Dashboard ================= */
  /** kartu angka ringkas; tautan opsional (isi `link` = atribut <a>) */
  /** angka besar dengan satuan kecil: "-20,05 dBm" -> -20,05 <dBm> */
  const big = (s) => String(s).replace(/^(\S+) ([^\s<]+)$/, '$1<i class="un">$2</i>');
  const kpi = (cls, icon, label, value, sub, link) =>
    `<${link ? `a ${link}` : 'div'} class="kpi ${cls}"><span class="kpi-l"><span>${label}</span>${icon}</span><b>${value}</b><small>${sub || '&nbsp;'}</small></${link ? 'a' : 'div'}>`;
  const rangeSelect = (id, list, cur) =>
    `<label class="range-pick" title="Rentang waktu untuk semua grafik di halaman ini">${ICON.clock}<select id="${id}">${list.map(([k, l]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;

  function renderDashboard() {
    S.view = 'fleet';
    const F = S.fleet;
    $('#view').innerHTML = `
      <div class="page">
        <section class="dsec">
          <div class="section-head"><h2>${ICON.router}Router</h2><span class="dash-upd">${ICON.clock}<span id="f-sub">–</span></span><a class="btn sm" href="#/routers" data-router-status="all">Lihat router</a></div>
          <div class="kpis" id="f-sum"></div>
        </section>
        <section class="dsec" id="f-olt-sec" hidden>
          <div class="section-head"><h2>${ICON.olt}OLT & ONU</h2><a class="btn sm" href="#/olts">Lihat OLT</a></div>
          <div class="kpis" id="f-olt"></div>
        </section>
        <section class="dsec" id="f-star-sec" hidden>
          <div class="section-head"><h2>${ICON.dish}Starlink</h2><a class="btn sm" href="#/starlinks">Lihat Starlink</a></div>
          <div class="kpis" id="f-star"></div>
        </section>
        <div class="dash-grid" id="f-grid">
          <div class="card chart-card g-traffic">
            <div class="card-head"><h3>Trafik jaringan</h3>${rangeSelect('f-range', RANGES, F.range)}</div>
            <div class="chart-box"><canvas id="fc-wan"></canvas></div>
            <div class="chart-foot"><div class="pstat duo-stat" id="f-tstats"></div></div>
          </div>
          <div class="card list-card g-att" id="f-att"></div>
          <div class="chart-grid g-charts" id="f-cgrid">
            <div class="card chart-card"><div class="card-head"><h3>Total user aktif</h3></div><div class="chart-box"><canvas id="fc-users"></canvas></div><div class="chart-foot"><div class="pstat" id="fc-users-stat"></div></div></div>
            <div class="card chart-card" id="fc-onl-card" hidden><div class="card-head"><h3>ONU online</h3><span class="muted small" id="fc-onl-note"></span></div><div class="chart-box"><canvas id="fc-onl"></canvas></div><div class="chart-foot"><div class="pstat" id="fc-onl-stat"></div></div></div>
          </div>
          <div class="card list-card g-ev" id="f-ev" hidden><div class="card-head"><h3>Kejadian terbaru</h3></div><div class="evfeed" id="f-evlist"></div></div>
        </div>
      </div>`;
    initPickers($('#view'));
    $('#f-range').onchange = (e) => {
      F.range = keepRange('fleet', e.target.value);
      renderFleetCharts();
    };
    S.evSig = null;
    updateDash();
    renderFleetCharts();
  }

  /* ---------- Perlu perhatian: apa yang sedang bermasalah sekarang ----------
     Hanya perangkat mati dan sinyal ONU buruk (RX Power di ONU). */
  function attentionItems() {
    const out = [];
    const since = (x) => (x.last_seen ? offFor(x.last_seen) : 'belum pernah online');
    for (const o of S.olts.values()) {
      const sm = o.summary || {};
      if (o.status === 'down') {
        out.push({ rank: 0, cls: 'bad', icon: ICON.olt, name: o.name, href: `#/olt/${o.id}`, value: since(o),
          sub: `OLT offline${sm.total ? ` · ${fmtNum(sm.total)} ONU tidak terpantau` : ''}` });
      } else if (o.status === 'up') {
        const thr = o.thr || THR0;
        if (sm.offline) {
          const names = sm.offNames || [];
          const more = sm.offline - names.length;
          out.push({ rank: 2, cls: sm.los ? 'bad' : 'warn', icon: ICON.onu, name: `${fmtNum(sm.offline)} ONU offline`, href: `#/olt/${o.id}/running`, f: 'offline', id: o.id,
            sub: [S.olts.size > 1 || !names.length ? o.name : '', names.length ? `${names.join(', ')}${more > 0 ? ` +${more}` : ''}` : ''].filter(Boolean).map(esc).join(' · '),
            value: [sm.los ? `LOS ${sm.los}` : '', sm.dyingGasp ? `dying gasp ${sm.dyingGasp}` : ''].filter(Boolean).join(' · ') });
        }
        if (sm.weak) {
          out.push({ rank: 3, cls: 'warn', icon: ICON.signal, name: `${fmtNum(sm.weak)} ONU redaman buruk`, href: `#/olt/${o.id}/optical`, f: 'weak', id: o.id,
            sub: [S.olts.size > 1 || !sm.worst ? o.name : '', sm.worst ? sm.worst.name : ''].filter(Boolean).map(esc).join(' · '), value: sm.worst ? fmtDbm(sm.worst.rx) : `≤ ${thr.onuRxBad} dBm` });
        }
      }
    }
    for (const r of S.routers.values()) {
      if (r.status === 'down') out.push({ rank: 1, cls: 'bad', icon: ICON.router, name: r.name, href: `#/router/${r.id}`, value: since(r), sub: `Router offline${r.last_error ? ` · ${esc(shortErr(r.last_error))}` : ''}` });
    }
    for (const s of S.starlinks.values()) {
      const at = { icon: ICON.dish, name: s.name, href: `#/starlink/${s.id}` }, L = s.live;
      if (s.status === 'down') out.push({ ...at, rank: 0, cls: 'bad', value: since(s), sub: `Starlink offline${s.last_error ? ` · ${esc(shortErr(s.last_error))}` : ''}` });
      else if (s.status === 'up' && L) {
        if (L.link !== 'ok') out.push({ ...at, rank: 0, cls: 'bad', value: '', sub: esc(L.linkText || 'Terputus') });
        else if (L.loss >= 5) out.push({ ...at, rank: 2, cls: 'warn', value: fmtLoss(L.loss), sub: 'Packet loss tinggi' });
        for (const a of L.alerts) if (a.level === 2) out.push({ ...at, rank: 2, cls: 'warn', value: '', sub: esc(a.text) });
      }
    }
    return out.sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name));
  }

  function drawAttention() {
    const box = $('#f-att');
    if (!box) return;
    const list = attentionItems();
    const has = S.routers.size + S.olts.size + S.starlinks.size > 0;
    box.classList.toggle('calm', !list.length);
    setHtmlIfChanged(box, `<div class="card-head"><h3>Perlu perhatian</h3>${list.length ? `<span class="badge ${list.some((x) => x.cls === 'bad') ? 'down' : 'unknown'}">${list.length}</span>` : ''}</div>` + (list.length
      ? `<div class="alist">${list.map((x) => `<a class="aitem ${x.cls}" href="${x.href}"${x.f ? ` data-olt="${x.id}" data-f="${x.f}"` : ''}>
          <span class="ai-ic">${x.icon}</span><span class="ai-t"><b>${esc(x.name)}</b><small>${x.sub}</small></span><span class="ai-v">${x.value}</span></a>`).join('')}</div>`
      : `<div class="calm-box"><span class="calm-ic">${has ? ICON.check : ICON.plus}</span><b>${has ? 'Semua perangkat normal' : 'Belum ada perangkat'}</b>
          <p class="muted small">${has ? 'Tidak ada perangkat yang bermasalah.' : 'Tambahkan router atau OLT untuk mulai memantau.'}</p>
          ${has ? '' : '<div class="calm-act"><button type="button" class="btn sm primary" data-add="router">Tambah router</button><button type="button" class="btn sm" data-add="olt">Tambah OLT</button></div>'}</div>`));
  }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (b) openRouterForm(null, b.dataset.add);
  });

  /* ---------- Kejadian terbaru dari semua router & OLT ---------- */
  const EV_ROUTER = { down: ['Offline', 'down'], up: ['Online kembali', 'up'], wan: ['WAN berpindah', 'warn'] };
  function feedRow(e) {
    if (e.kind === 'starlink') {
      const [t, d] = EV_STAR[e.type] || [esc(e.type), 'warn'];
      return `<a class="fev" href="#/starlink/${e.id}"><span class="dot ${d}"></span><span class="ai-t"><b>${esc(e.name)}</b><small><span>${t}</span>${e.type === 'outage' ? ` · <span>${fmtSec(e.duration)}</span>` : ''}</small></span><time>${fmtWhen(e.ts)}</time></a>`;
    }
    const href = e.kind === 'router' ? `#/router/${e.id}` : e.kind === 'olt' ? `#/olt/${e.id}` : `#/olt/${e.id}/running`;
    let dot, title, text;
    if (e.kind === 'onu') {
      const on = e.type === 'online';
      dot = on ? 'up' : /dying/i.test(e.detail || '') ? 'warn' : 'down';
      title = e.n > 1 ? `${e.n} ONU` : esc(e.onu || `ONU ${e.idx}`);
      text = `${on ? 'Tersambung kembali' : 'Putus'} · ${esc(e.name)}`;
    } else {
      const [t, d] = EV_ROUTER[e.type] || [esc(e.type), 'warn'];
      dot = d;
      title = esc(e.name);
      text = `${e.kind === 'olt' ? 'OLT ' : 'Router '}${t.toLowerCase()}`;
      if (e.type === 'wan') text = `${t} · ${esc(e.detail || '')}`;
    }
    return `<a class="fev" href="${href}"><span class="dot ${dot}"></span><span class="ai-t"><b>${title}</b><small>${text}</small></span><time>${fmtWhen(e.ts)}</time></a>`;
  }
  async function loadFeed() {
    const box = $('#f-evlist');
    if (!box) return;
    let rows;
    try { rows = await api('GET', '/api/events?limit=12'); } catch (_) { return; } // server versi lama: kartu tetap tersembunyi
    if (S.view !== 'fleet' || !box.isConnected) return;
    $('#f-ev').hidden = false;
    $('#f-grid').classList.add('has-ev');
    setHtmlIfChanged(box, rows.map(feedRow).join('') || '<div class="empty-list muted">Belum ada kejadian tercatat.</div>');
  }

  /** kepala kartu daftar router / OLT: judul, tombol tambah, cari, urutkan (HP), dan saringan status */
  function listHead({ icon, title, add, id, list, cols, sort, ph }) {
    return `<div class="card-head list-head">
        <h2>${icon}${title}</h2>
        <button class="btn primary" id="${id}-add">${ICON.plus}<span>${add}</span></button>
        <div class="toolbar">
          <div class="seg" id="${id}-status">${[['all', 'Semua'], ['up', 'Online'], ['down', 'Offline']].map(([k, l]) => `<button type="button" data-s="${k}" class="${list.status === k ? 'on' : ''}">${l}</button>`).join('')}</div>
          <div class="find">
            <input type="search" class="search" id="${id}-q" placeholder="${ph}" aria-label="${ph}" value="${esc(list.filter)}">
            ${sortSelect(`${id}-sort`, cols, sort)}
          </div>
        </div>
      </div>`;
  }
  /* ---------- urutan kolom ----------
     Kolom: [kunci, judul, kelas, mulaiDariKecil]. Kepala tabel berisi tombol (bisa dipakai lewat keyboard).
     Di tampilan kartu (HP) kepala tabel tidak ada, jadi urutannya dipilih lewat kotak pilihan. */
  const colDir = (cols, k) => (cols.find((c) => c[0] === k)?.[3] ? 1 : -1);
  const nextSort = (cur, k, cols) => {
    const d = colDir(cols, k);
    return cur?.k !== k ? { k, dir: d } : cur.dir === d ? { k, dir: -d } : null;
  };
  const headHtml = (cols, sort) => cols.map(([k, l, cls]) => {
    const on = sort?.k === k;
    const [, name, unit] = l.match(/^(.*?)(?:\s*\((.+)\))?$/);
    return `<div class="${cls || ''}"><button type="button" data-s="${k}" class="th${on ? ' sorted' : ''}" aria-label="${T('Urutkan')}: ${T(name)}${on ? ` (${T(sort.dir === 1 ? 'naik' : 'turun')})` : ''}"><span>${name}${unit ? ` <span class="u">${unit}</span>` : ''}</span><i class="arr" aria-hidden="true">${on ? (sort.dir === 1 ? '↑' : '↓') : ''}</i></button></div>`;
  }).join('');
  function sortOptions(cols, sort) {
    const cur = sort ? `${sort.k}:${sort.dir}` : '';
    return `<option value="">Urutan bawaan</option>${cols.filter(([k]) => k !== 'no').map(([k, l]) => {
      const v = `${k}:${colDir(cols, k)}`;
      return `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}</option>`;
    }).join('')}`;
  }
  const sortSelect = (id, cols, sort) => `<select class="sort-sel" id="${id}" aria-label="Urutkan">${sortOptions(cols, sort)}</select>`;
  const parseSort = (v) => (v ? { k: v.split(':')[0], dir: Number(v.split(':')[1]) } : null);
  /** ganti isi daftar hanya bila berubah, tanpa menghilangkan fokus keyboard di barisnya */
  function setRows(box, html) {
    const act = document.activeElement;
    const key = box.contains(act) ? act.closest('[data-id],[data-idx]') : null;
    const sel = key && (key.dataset.idx !== undefined ? `[data-idx="${key.dataset.idx}"]` : `[data-id="${key.dataset.id}"]`);
    if (setHtmlIfChanged(box, html) && sel) $(sel, box)?.focus({ preventScroll: true });
  }

  function renderRouters() {
    S.view = 'routers';
    const F = S.fleet;
    F.filter ??= '';
    $('#view').innerHTML = `
      <div class="page">
        <div class="card list-card">
          ${listHead({ icon: ICON.router, title: 'Daftar router', add: 'Tambah router', id: 'f', list: F, cols: ROUTER_COLS, sort: S.routerSort, ph: 'Cari router…' })}
          <div class="rlist routers">
            <div class="rrow rhead" id="f-rhead"></div>
            <div class="rbody" id="f-list"></div>
          </div>
        </div>
      </div>`;
    $('#f-add').onclick = () => openRouterForm();
    bindList('f', F, ROUTER_COLS, 'routers', drawList, () => S.routerSort, (s) => (S.routerSort = s));
    drawList();
  }
  /** cari, saringan status, dan urutan untuk daftar router / OLT */
  function bindList(id, F, cols, pgKey, draw, getSort, setSort) {
    const redraw = () => { PG.reset(pgKey); draw(); };
    $$(`#${id}-status button`).forEach((b) => {
      b.onclick = () => {
        F.status = b.dataset.s;
        $$(`#${id}-status button`).forEach((x) => x.classList.toggle('on', x === b));
        redraw();
      };
    });
    $(`#${id}-q`).oninput = (e) => { F.filter = e.target.value; redraw(); };
    $(`#${id}-sort`).onchange = (e) => { setSort(parseSort(e.target.value)); redraw(); };
    $(`#${id}-rhead`).onclick = (e) => {
      const h = e.target.closest('[data-s]');
      if (!h) return;
      const k = h.dataset.s;
      setSort(nextSort(getSort(), k, cols));
      redraw();
      $(`#${id}-rhead [data-s="${k}"]`)?.focus({ preventScroll: true });
    };
  }

  function headerSub() {
    const sub = $('#f-sub');
    if (sub) sub.textContent = S.lastUpd ? `Update terakhir ${hms(new Date(S.lastUpd))}` : 'Menunggu data…';
  }

  // ringkasan gabungan semua OLT di Dashboard (download & upload selalu terpisah).
  // OLT yang mati tidak ikut dijumlahkan: ONU-nya ditulis "tidak terpantau", bukan dianggap aman.
  function drawOltSummary() {
    const sec = $('#f-olt-sec');
    if (!sec) return;
    const list = [...S.olts.values()].filter((o) => o.status !== 'disabled');
    sec.hidden = !list.length;
    const card = $('#fc-onl-card');
    if (card) card.hidden = !list.length;
    $('#f-cgrid')?.classList.toggle('solo', !list.length);
    if (!list.length) return;
    const up = list.filter((o) => o.status === 'up');
    const down = list.filter((o) => o.status === 'down');
    const sumS = (k, of = up) => of.reduce((a, o) => a + (o.summary?.[k] || 0), 0);
    const total = sumS('total'), online = sumS('online'), offline = sumS('offline'), blind = sumS('total', down);
    const thr = list[0].thr || THR0;
    const worstO = up.filter((o) => isNum(o.summary?.worst?.rx)).sort((a, b) => a.summary.worst.rx - b.summary.worst.rx)[0];
    const worst = worstO?.summary.worst;
    const hasUp = up.some((o) => isNum(o.uplink?.rx));
    const dl = hasUp ? up.reduce((a, o) => a + (o.uplink?.rx || 0), 0) : null;
    const ul = hasUp ? up.reduce((a, o) => a + (o.uplink?.tx || 0), 0) : null;
    const one = list.length === 1 ? list[0] : null;
    const go = (o, tab, filter, sort) => (o ? `href="#/olt/${o.id}${tab ? '/' + tab : ''}" data-olt="${o.id}" data-f="${filter || 'all'}" data-sort="${sort || ''}"` : 'href="#/olts"');
    const weak = sumS('weak');
    const live = up.length > 0;
    const blindTxt = `<span class="t-bad">${fmtNum(blind)} ONU tidak terpantau</span>`;
    const causes = [sumS('los') && `LOS ${sumS('los')}`, sumS('dyingGasp') && `dying gasp ${sumS('dyingGasp')}`].filter(Boolean).join(' · ');
    setHtmlIfChanged($('#f-olt'), [
      kpi(live ? '' : 'hot', ICON.onu, 'ONU online', live ? `${fmtNum(online)}<i class="of">/${fmtNum(total)}</i>` : '–',
        down.length ? `<span class="t-bad">${down.length} OLT offline</span>` : `${up.length} OLT online`, go(one, 'info', 'online')),
      kpi(down.length || sumS('los') ? 'hot' : offline ? 'warnc' : '', ICON.alert, 'ONU offline', live ? fmtNum(offline) : '–',
        blind ? blindTxt : offline ? causes || 'sebab tidak diketahui' : 'tidak ada', go(one, 'running', 'offline')),
      kpi(weak ? 'hot' : '', ICON.signal, 'Redaman buruk', live ? fmtNum(weak) : '–',
        worst ? `terburuk ${esc(worst.name)} <span class="${rxCls(worst.rx, thr) === 'ok' ? '' : `t-${rxCls(worst.rx, thr)}`}">${fmtDbm(worst.rx)}</span>` : `≤ ${thr.onuRxBad} dBm`, go(worstO || one, 'optical', weak ? 'weak' : 'all', 'rx')),
      kpi('', ICON.updown, 'Trafik uplink', duo(dl, ul), hasUp ? `gabungan ${up.length} OLT` : 'tidak ada data', go(one)),
    ].join(''));
  }

  // klik kartu/daftar di Dashboard: buka OLT dengan saringan & urutan yang sesuai
  document.addEventListener('click', (e) => {
    const c = e.target.closest('a[data-olt]');
    if (c) {
      const id = Number(c.dataset.olt);
      const k = c.dataset.sort;
      S.olt = { id, range: S.olt.range, filter: c.dataset.f || 'all', search: '', tab: 'overview', sort: k ? { k, dir: 1 } : null };
      PG.reset('onus'); PG.reset('oev');
    }
    const r = e.target.closest('a[data-router-status]');
    if (r) { S.fleet.status = r.dataset.routerStatus; S.fleet.filter = ''; PG.reset('routers'); }
  });

  /**
   * Hitung ringkasan total Dashboard dari keadaan terakhir SEMUA router.
   *
   * Kebijakan konsisten untuk router berstatus 'down':
   * - Router 'down' tetap tampil di daftar & detail dengan nilai terakhirnya dan status 'down'.
   * - Total aktif Dashboard (User aktif, Trafik WAN, CPU · RAM, Statistik Trafik) hanya menghitung
   *   router berstatus 'up' agar angka mencerminkan beban jaringan yang benar-benar aktif.
   * - Router yang baru gagal 1x (belum mencapai FAIL_LIMIT) tetap berstatus 'up' dengan nilai terakhirnya,
   *   sehingga total tidak melompat turun-naik sesaat akibat timeout tunggal.
   */
  function fleetTotals() {
    const all = [...S.routers.values()];
    const up = all.filter((r) => r.status === 'up');
    const down = all.filter((r) => r.status === 'down');
    const sum = (fn) => up.reduce((a, r) => a + (fn(r) || 0), 0);
    const hasWan = up.some((r) => r.uplink);
    return {
      all,
      up,
      down,
      pppoe: sum((r) => r.counts?.pppoe),
      hotspot: sum((r) => r.counts?.hotspot),
      wanCount: up.filter((r) => r.uplink).length,
      hasWan,
      rx: hasWan ? sum((r) => r.uplink?.rx) : null,
      tx: hasWan ? sum((r) => r.uplink?.tx) : null,
    };
  }

  function updateDash() {
    drawSummary();
    drawOltSummary();
    drawStarSummary();
    drawAttention();
    headerSub();
    // daftar kejadian dimuat ulang saat ada perangkat yang berubah keadaan (atau tiap menit)
    const sig = [...S.routers.values()].map((r) => r.status).join() + '|' + [...S.olts.values()].map((o) => `${o.status}:${o.summary?.online}`).join() + '|' + [...S.starlinks.values()].map((s) => `${s.status}:${s.live?.link}`).join();
    if (sig !== S.evSig || Date.now() - (S.evAt || 0) > 60000) {
      S.evSig = sig;
      S.evAt = Date.now();
      loadFeed();
    }
  }

  const reorderRows = throttle(() => { if (S.view === 'routers') drawList(); }, 5000);
  /** Perbarui baris yang sedang tampil saja. Daftar disusun ulang bila ada router baru, dihapus, atau berubah keadaan. */
  function updateRows(list, before) {
    if (S.routers.size !== before.size || list.some((d) => { const b = before.get(d.id); return !b || b.status !== d.status || b.name !== d.name; })) return drawList();
    let drawn = false;
    for (const d of list) {
      const el = $(`.rrow[data-id="${d.id}"]`);
      if (el && setHtmlIfChanged(el, rowInner(d))) drawn = true;
    }
    if (drawn) lastHtml.delete($('#f-list'));
    if (S.routerSort && S.routerSort.k !== 'name') reorderRows(); // diurutkan menurut angka live
  }

  const ROUTER_COLS = [
    ['name', 'Router', '', 1],
    ['ping', 'Ping', 'num', 1],
    ['cpu', 'CPU', 'bcell'],
    ['ram', 'RAM', 'bcell'],
    ['temp', 'Suhu', 'num'],
    ['pppoe', 'PPPoE', 'num'],
    ['hotspot', 'Hotspot', 'num'],
    ['rx', 'Download', 'num'],
    ['tx', 'Upload', 'num'],
    ['uptime', 'Uptime', 'num'],
  ];

  function sortedRouters() {
    const order = { down: 0, unknown: 1, up: 2, disabled: 3 };
    const f = (S.fleet.filter || '').trim().toLowerCase();
    const st = S.fleet.status || 'all';
    const list = [...S.routers.values()]
      .filter((r) => !f || `${r.name} ${r.host} ${r.info?.board || ''}`.toLowerCase().includes(f))
      .filter((r) => st === 'all' || (st === 'up' ? r.status === 'up' : r.status === 'down'));
    if (S.routerSort) {
      const { k, dir } = S.routerSort;
      const val = (r) => {
        if (k === 'name') return (r.name || '').toLowerCase();
        if (r.status !== 'up') return null;
        if (k === 'ping') return r.ping?.ms ?? null;
        if (k === 'cpu') return r.resource?.cpu ?? null;
        if (k === 'ram') return pct(r.resource?.memUsed, r.resource?.memTotal);
        if (k === 'temp') return tempOf(r) ?? null;
        if (k === 'pppoe') return r.counts?.pppoe ?? null;
        if (k === 'hotspot') return r.counts?.hotspot ?? null;
        if (k === 'rx') return r.uplink?.rx ?? null;
        if (k === 'tx') return r.uplink?.tx ?? null;
        if (k === 'uptime') return r.resource?.uptime ?? null;
        return null;
      };
      return list.sort((a, b) => {
        const A = val(a), B = val(b);
        const ea = A === null || A === undefined || A === '', eb = B === null || B === undefined || B === '';
        if (ea || eb) return ea && eb ? a.name.localeCompare(b.name) : ea ? 1 : -1;
        return (typeof A === 'string' ? A.localeCompare(B) : A - B) * dir;
      });
    }
    return list.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.name.localeCompare(b.name));
  }

  const pingCls = (p) => (p.ms === null || p.loss > 0 || p.ms >= PB() ? 'bad' : p.ms >= PW() ? 'warn' : 'ok');
  function fmtPing(p) {
    if (!p || (p.ms === null && !p.loss)) return '<span class="muted">–</span>';
    return `<span class="ping ${pingCls(p)}">${p.ms === null ? 'timeout' : fmtMs(p.ms)}</span>`;
  }

  const tempOf = (r) => (isNum(r.resource?.temperature) ? r.resource.temperature : r.resource?.cpuTemperature);

  // nilai download & upload dalam satu kartu (tetap dua angka, warna beda)
  function duo(d, u, fm = fmtBps) {
    const f = (v) => { if (!isNum(v)) return '–'; const t = fm(v).split(' '); return `${t[0]}<i>${t[1] || ''}</i>`; };
    return `<span class="duo"><span class="rx">↓ ${f(d)}</span><span class="tx">↑ ${f(u)}</span></span>`;
  }

  function drawSummary() {
    const el = $('#f-sum');
    if (!el) return;
    const { all, up, down, pppoe, hotspot: hs, wanCount, hasWan, rx, tx } = fleetTotals();
    const maxBy = (fn) => up.filter((r) => isNum(fn(r))).sort((a, b) => fn(b) - fn(a))[0];
    const one = all.length === 1 ? all[0] : null;
    const link = one ? `href="#/router/${one.id}"` : 'href="#/routers" data-router-status="all"';
    const names = down.map((r) => r.name);
    const mem = (r) => pct(r.resource?.memUsed, r.resource?.memTotal);
    const tc = maxBy((r) => r.resource?.cpu), tm = maxBy(mem), tt = maxBy(tempOf);
    const c = tc?.resource.cpu, rm = tm ? mem(tm) : null;
    const t = tt ? `suhu ${fmtTemp(tempOf(tt))}` : '';
    setHtmlIfChanged(el, [
      // ada yang mati: kartu langsung membuka daftar yang offline saja
      kpi(down.length ? 'hot' : '', ICON.router, 'Router online', `${up.length}<i class="of">/${all.length}</i>`,
        down.length ? `<span class="t-bad" title="${esc(names.join(', '))}">offline: ${esc(names.join(', '))}</span>` : all.length ? 'semua online' : 'belum ada router',
        down.length && !one ? 'href="#/routers" data-router-status="down"' : link),
      kpi('', ICON.users, 'User aktif', fmtNum(pppoe + hs), `PPPoE ${fmtNum(pppoe)} · Hotspot ${fmtNum(hs)}`, link),
      kpi('', ICON.updown, 'Trafik WAN', duo(hasWan ? rx : null, hasWan ? tx : null), hasWan ? `gabungan ${wanCount} WAN` : 'tidak ada data', link),
      kpi((isNum(c) && c >= 80) || (isNum(rm) && rm >= 90) ? 'hot' : (isNum(c) && c >= 60) || (isNum(rm) && rm >= 80) ? 'warnc' : '', ICON.cpu, 'CPU · RAM',
        `${fmtPct(c)}<i class="of dotsep">·</i>${fmtPct(rm)}`, up.length > 1 && tc ? `tertinggi ${esc(tc.name)}${t ? ' · ' + t : ''}` : t, link),
    ].join(''));
  }

  // pesan error singkat untuk tabel ("Timeout: router tidak merespon SNMP" -> "Timeout")
  function shortErr(e) {
    const t = String(e || '').split(/[:(]/)[0].trim();
    return t.length > 22 ? t.slice(0, 20) + '…' : t || 'Error';
  }

  const dash = '<span class="muted">–</span>';
  const cbar = (v) => (isNum(v) ? `<span class="cbar"><b>${fmtPct(v)}</b><i class="bar"><i class="${level(v)}" style="width:${Math.min(100, v)}%"></i></i></span>` : '<span class="cbar"><b class="muted">–</b></span>');
  /** sel nama perangkat di daftar: titik status, nama, alamat (atau sebab gagal) */
  const nameCell = (x, title) => `<div class="r-name" title="${esc(title)}"><span class="dot ${x.status}"></span>
        <span class="r-id"><b>${esc(x.name)}</b><span class="sub mono">${x.status === 'down' && x.last_error ? `<span class="t-bad" title="${esc(x.last_error)}">${esc(shortErr(x.last_error))}</span>` : esc(x.host)}</span></span>
        <span class="badge ${x.status} r-badge">${STATUS_TXT[x.status] || x.status}</span></div>`;

  function rowInner(r) {
    const res = r.resource || {};
    const info = [r.host, r.info?.board, r.info?.ros_version && `RouterOS ${r.info.ros_version}`].filter(Boolean).join(' · ');
    const wanName = r.wan?.names?.length ? r.wan.names.join(' + ') : '';
    const p = r.ping;
    // router yang mati tetap menampilkan nilai terakhirnya, tetapi diredupkan (kelas "old") supaya tidak terbaca live
    const old = r.status === 'up' ? '' : ' old';
    const loss = p && p.loss > 0 && p.ms !== null ? ` <small class="t-bad" title="Packet loss">${nf(p.loss)}%</small>` : '';
    return `${nameCell(r, info)}
      <div class="num" data-l="Ping">${fmtPing(p)}${loss}</div>
      <div class="bcell${old}" data-l="CPU">${cbar(res.cpu)}</div>
      <div class="bcell${old}" data-l="RAM">${cbar(pct(res.memUsed, res.memTotal))}</div>
      <div class="num${old}" data-l="Suhu">${fmtTemp(tempOf(r))}</div>
      <div class="num${old}" data-l="PPPoE">${fmtNum(r.counts?.pppoe)}</div>
      <div class="num${old}" data-l="Hotspot">${fmtNum(r.counts?.hotspot)}</div>
      <div class="num rx${old}" data-l="Download" title="${esc(wanName)}">${r.uplink ? fmtBps(r.uplink.rx) : dash}</div>
      <div class="num tx${old}" data-l="Upload" title="${esc(wanName)}">${r.uplink ? fmtBps(r.uplink.tx) : dash}</div>
      ${r.status === 'down' ? `<div class="num" data-l="Lama offline">${offFor(r.last_seen)}</div>` : `<div class="num" data-l="Uptime">${fmtUptime(res.uptime)}</div>`}`;
  }

  function drawList() {
    const box = $('#f-list');
    if (!box) return;
    setHtmlIfChanged($('#f-rhead'), headHtml(ROUTER_COLS, S.routerSort));
    const list = sortedRouters();
    if (!S.routers.size) {
      box.innerHTML = `<div class="empty-list"><h2>Belum ada router</h2><p class="muted">Tambahkan router MikroTik pertama Anda untuk mulai memantau.</p>
        <button class="btn primary" onclick="document.getElementById('f-add').click()">${ICON.plus}<span>Tambah router</span></button></div>`;
      lastHtml.delete(box);
      PG.put(box, null);
      return;
    }
    const pg = PG.slice('routers', list, 20);
    PG.on('routers', drawList);
    setRows(box, pg.rows.map((r) => `<a class="rrow ${r.status}" href="#/router/${r.id}" data-id="${r.id}">${rowInner(r)}</a>`).join('') ||
      `<div class="empty-list muted">Tidak ada router yang cocok.</div>`);
    PG.put(box, pg);
  }

  /** Data grafik realtime gabungan: pertama kali lengkap (30 menit), berikutnya hanya titik terbaru */
  async function fleetRealtime(live) {
    const old = live ? S.fleetRt : null;
    const from = old?.rows.length ? old.rows[old.rows.length - 1].t - old.bucket * 3 : 0;
    const d = await api('GET', `/api/fleet/realtime${from ? `?since=${from}` : ''}`);
    if (from && d.bucket === old.bucket) {
      const t0 = d.rows.length ? d.rows[0].t : Infinity;
      const oldest = (d.rows.length ? d.rows : old.rows).at(-1).t - 1800;
      d.rows = [...old.rows.filter((r) => r.t < t0 && r.t >= oldest), ...d.rows];
    }
    return (S.fleetRt = d);
  }

  async function renderFleetCharts(live, group = 'all') {
    const range = S.fleet.range;
    const doRouter = group === 'all' || group === 'router';
    const doOlt = group === 'all' || group === 'olt';
    if (!live) for (const k of ['fwan', 'fusers', 'fonl']) { S.charts[k]?.destroy(); delete S.charts[k]; }
    if (!live) {
      scheduleCharts(range, () => {
        if (S.view === 'fleet' && S.fleet.range === range) renderFleetCharts(true, 'all');
        else clearInterval(chartTimer);
      });
    }
    if (!live) setChartLoading(['fc-wan', 'fc-users', 'fc-onl'], true);
    const labelFn = (t) => axisLabel(t, range);
    if (doRouter) {
      let h;
      try {
        if (range === 'rt') {
          const rt = await fleetRealtime(live);
          h = { bucket: rt.bucket, since: null, resource: rt.rows, wan: rt.rows };
        } else {
          h = await api('GET', `/api/fleet/history?range=${range}`);
        }
      } catch (e) {
        if (!live) { setChartLoading(['fc-wan', 'fc-users', 'fc-onl'], false); chartFail(['fc-wan', 'fc-users', 'fc-onl']); }
        return;
      }
      if (!live) setChartLoading(['fc-wan', 'fc-users'], false);
      if (S.view !== 'fleet' || S.fleet.range !== range) { setChartLoading(['fc-onl'], false); return; }
      const w = fillTimeline({ bucket: h.bucket, since: h.since, offset: h.offset, rows: h.wan });
      const r = fillTimeline({ bucket: h.bucket, since: h.since, offset: h.offset, rows: h.resource });
      const wl = w.map((x) => labelFn(x.t));
      const rl = r.map((x) => labelFn(x.t));
      const none = S.routers.size ? {} : { emptyText: 'Belum ada router' };
      setChart('fwan', 'fc-wan', wl, trafficSets(w), fmtBps, { wide: true, ...none });
      trafficStrip('f-tstats', w, h.bucket, range);
      setChart('fusers', 'fc-users', rl, [ds('PPPoE', r.map((x) => x.pppoe), '--rx'), ds('Hotspot', r.map((x) => x.hotspot), '--c4')], (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–'), { y: { ticks: { precision: 0 } }, ...none });
      usersStat('fc-users-stat', r, fleetTotals().up.length > 0);
    }
    if (doOlt) {
      if (S.olts.size) {
        const hr = range === 'rt' ? '1h' : range === '1y' ? '30d' : range;
        const oh = await api('GET', `/api/olt-fleet/history?range=${hr}`).catch(() => null);
        if (!live) setChartLoading(['fc-onl'], false);
        if (!oh || S.view !== 'fleet' || S.fleet.range !== range) return;
        // riwayat jumlah ONU disimpan per menit selama 30 hari: rentang yang tidak tersedia ditulis apa adanya
        const note = $('#fc-onl-note');
        if (note) note.textContent = hr === range ? '' : RANGE_TXT[hr];
        const orows = fillTimeline(oh);
        const ol = orows.map((x) => axisLabel(x.t, hr));
        setChart('fonl', 'fc-onl', ol, [ds('Online', orows.map((x) => x.online), '--ok-dot'), ds('Total', orows.map((x) => x.total), '--muted')], (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–'), { y: { ticks: { precision: 0 } } });
        onlStat('fc-onl-stat', orows, [...S.olts.values()].some((o) => o.status === 'up'));
      } else if (!live) setChartLoading(['fc-onl'], false);
    }
  }

  /** sumbu data dengan angka bulat dalam satu satuan (0 · 100 · 200 · 300 GB), bukan 93,1 · 186 · 279 */
  function byteAxis(values) {
    const top = Math.max(0, ...values.filter(isNum));
    if (!top) return { ticks: { maxTicksLimit: 5 } };
    const names = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(names.length - 1, Math.floor(Math.log(top) / Math.log(1024)));
    const unit = 1024 ** i;
    const raw = top / unit / 4;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].find((m) => m * mag >= raw * 0.999) * mag;
    const dec = step >= 1 && step % 1 === 0 ? 0 : step * 10 % 1 === 0 ? 1 : 2;
    return { max: Math.ceil(top / unit / step) * step * unit, ticks: { stepSize: step * unit, callback: (v) => (v ? `${nf(v / unit, dec)} ${names[i]}` : '0') } };
  }

  // pemakaian WAN per hari: batang download & upload terpisah
  async function dailyChart(id, range) {
    const days = ['30d', '1y'].includes(range) ? 30 : 7;
    let d;
    try { d = await api('GET', `/api/routers/${id}/daily?days=${days}`); } catch (_) { return; }
    if (S.view !== 'detail' || S.detail.id !== id) return;
    const by = new Map(d.rows.map((r) => [r.t, r]));
    const rows = [];
    for (let i = 0; i < days; i++) { const t = d.since + i * 86400; rows.push(by.get(t) || { t, rx: null, tx: null }); }
    const lab = rows.map((r) => { const x = new Date(r.t * 1000); return `${x.getDate()}/${x.getMonth() + 1}`; });
    const bar = (label, key, cv) => { const c = cssVar(cv); return { type: 'bar', label: T(label), data: rows.map((r) => r[key]), backgroundColor: c + 'cc', borderRadius: 4, maxBarThickness: 18, yAxisID: 'y' }; };
    setChart('daily', 'c-daily', lab, [bar('Download', 'rx', '--rx'), bar('Upload', 'tx', '--tx')], fmtBytes, { y: byteAxis(rows.flatMap((r) => [r.rx, r.tx])), emptyText: 'Belum ada data pemakaian WAN' });
    const note = $('#c-daily-note');
    if (note) note.textContent = `${days} hari terakhir`;
    const last = rows[rows.length - 1];
    // rata-rata per hari: hari ini belum lengkap, jadi tidak ikut dihitung (kecuali baru ada hari ini)
    const full = rows.slice(0, -1).filter((r) => isNum(r.rx));
    const src = full.length ? full : [last];
    const avg = (k) => { const a = src.map((r) => r[k]).filter(isNum); return a.length ? a.reduce((x, y) => x + y, 0) / a.length : null; };
    statBox('c-daily-stat', rows.some((r) => isNum(r.rx)) ? [['Hari ini', duoRows(last.rx, last.tx, fmtBytes)], ['Rata-rata per hari', duoRows(avg('rx'), avg('tx'), fmtBytes)]] : []);
  }

  // CPU & RAM (%) + suhu (°C, sumbu kanan) dalam satu grafik
  function resTempChart(key, canvasId, labels, rows, memLabel = 'RAM') {
    const cpu = rows.map((x) => (isNum(x.cpu) ? x.cpu : null));
    const mem = rows.map((x) => (isNum(x.mem) ? x.mem : null));
    const temp = rows.map((x) => (isNum(x.temp) ? x.temp : isNum(x.cpuTemp) ? x.cpuTemp : null));
    const all = [...cpu, ...mem].filter(isNum);
    const top = all.length ? Math.max(...all) : 0;
    let max = Math.min(100, Math.max(20, Math.ceil((top * 1.15 + 2) / 10) * 10));
    const stp = max <= 20 ? 5 : max <= 60 ? 10 : 20;
    max = Math.min(100, Math.ceil(max / stp) * stp);
    const f = (v) => (isNum(v) ? `${Math.round(v)}%` : '–');
    const cds = ds('CPU', cpu, '--accent'); cds.unit = '%';
    const rds = ds(memLabel, mem, '--c3'); rds.unit = '%';
    const sets = [cds, rds];
    const hasTemp = temp.some(isNum);
    if (hasTemp) {
      const tds = ds('Suhu', temp, '--c4');
      tds.yAxisID = 'yt';
      tds.fill = false;
      tds.borderWidth = 1.8;
      tds.borderDash = [4, 3];
      tds.unit = '°C';
      sets.push(tds);
    }
    setChart(key, canvasId, labels, sets, (v) => (isNum(v) ? `${Math.round(v)}%` : '–'),
      { y: { min: 0, max, ticks: { stepSize: stp } }, ...(hasTemp ? { yt: tempAxis(temp).y } : {}) });
    const c = cpu.filter(isNum), m = mem.filter(isNum), t = temp.filter(isNum);
    const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    const cls = (v) => (v >= 90 ? 'bad' : v >= 75 ? 'warn' : '');
    const tc = (v) => (v >= 70 ? 'bad' : v >= 60 ? 'warn' : '');
    const ft = (v) => (isNum(v) ? `${Math.round(v)}°C` : '–');
    statBox(`${canvasId}-stat`, c.length || t.length ? [
      ['CPU rata-rata', c.length ? f(avg(c)) : '–'], ['CPU maks', c.length ? f(Math.max(...c)) : '–', c.length ? cls(Math.max(...c)) : ''],
      [memLabel, m.length ? f(m[m.length - 1]) : '–', m.length ? cls(m[m.length - 1]) : ''],
      ['Suhu maks', t.length ? ft(Math.max(...t)) : '–', t.length ? tc(Math.max(...t)) : ''],
    ] : []);
  }

  // ringkasan kepala kartu: [label, nilai, kelas]
  function statBox(id, items) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = items.map(([l, v, c]) => `<span class="${c || ''}"><small>${l}</small><b>${v}</b></span>`).join('');
  }
  function usersStat(id, rows, live = true) {
    const last = (k) => { for (let i = rows.length - 1; i >= 0; i--) if (isNum(rows[i][k])) return rows[i][k]; return null; };
    const tot = rows.map((x) => (isNum(x.pppoe) || isNum(x.hotspot) ? (x.pppoe || 0) + (x.hotspot || 0) : null)).filter(isNum);
    const f = (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–');
    const now = (v) => (live ? f(v) : '–');
    statBox(id, tot.length ? [['PPPoE', now(last('pppoe'))], ['Hotspot', now(last('hotspot'))], ['Total', now(isNum(last('pppoe')) || isNum(last('hotspot')) ? (last('pppoe') || 0) + (last('hotspot') || 0) : null)]] : []);
  }
  function pingChart(key, canvasId, labels, rows) {
    const ms = rows.map((x) => (isNum(x.ping_ms) ? x.ping_ms : null));
    const loss = rows.map((x) => (isNum(x.ping_loss) && x.ping_loss > 0 ? x.ping_loss : null));
    const accent = cssVar('--accent');
    const bad = cssVar('--bad-dot');
    const lat = ds('Latensi', ms, '--accent');
    const lossDs = {
      type: 'bar', label: T('Packet loss'), data: loss, yAxisID: 'y1', order: 2,
      backgroundColor: bad + '8c', borderWidth: 0, borderRadius: 2,
      barPercentage: 1, categoryPercentage: 1, maxBarThickness: 6,
    };
    lat.order = 1;
    setChart(key, canvasId, labels, [lat, lossDs], fmtMs, { y1: true });
    // rata-rata loss di bawah 1% wajar di link nirkabel/VPN; kuning mulai 1%, merah mulai 5%
    const v = ms.filter(isNum);
    const lv = rows.map((x) => x.ping_loss).filter(isNum);
    const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const loss1 = mean(lv);
    statBox(`${canvasId}-stat`, v.length || lv.length ? [
      ['Rata-rata', fmtMs(mean(v))], ['Maks', v.length ? fmtMs(Math.max(...v)) : '–'],
      ['Loss', isNum(loss1) ? `${nf(loss1, dec1(loss1) || (loss1 > 0 && loss1 < 0.1) ? 1 : 0)}%` : '–', !isNum(loss1) ? '' : loss1 >= 5 ? 'bad' : loss1 >= 1 ? 'warn' : 'ok'],
    ] : []);
  }


  /* ================= detail router ================= */
  async function renderDetail(id) {
    S.view = 'detail';
    if (S.detail.id !== id) { S.detail = { id, range: S.detail.range, ifaceId: null, ifacePicked: false }; PG.reset('rev'); PG.reset('ifaces'); }
    const r = S.routers.get(id);
    if (!r) {
      $('#view').innerHTML = `<div class="page"><div class="card err-box"><b>Router tidak ditemukan.</b><p class="muted">Mungkin sudah dihapus.</p><a class="btn primary" href="#/routers">Lihat router</a></div></div>`;
      return;
    }
    $('#view').innerHTML = `
      <div class="page" id="d-page">
        <div class="card rbar">
          <div class="rbar-ic" id="d-ic">${ICON.router}</div>
          <div class="rbar-t">
            <div class="rbar-name"><h1 id="d-name"></h1></div>
            <div class="rbar-ip" title="Alamat SNMP router">${ICON.globe}<span class="mono" id="d-host"></span><span class="rbar-st" id="d-badge"></span></div>
          </div>
          <div class="dd" id="d-act">
            <button class="btn act-btn" id="d-act-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Aksi">${ICON.dots}<span class="act-lbl">Aksi</span>${ICON.caret}</button>
            <div class="dd-menu" role="menu" hidden>
              <button role="menuitem" id="d-edit">${ICON.edit}Edit router</button>
              <button role="menuitem" id="d-ifs-menu">${ICON.gear}Atur interface</button>
              <div class="dd-sep"></div>
              <button role="menuitem" class="danger" id="d-del">${ICON.trash}Hapus router</button>
            </div>
          </div>
        </div>
        <div class="note-bar" id="d-note"></div>
        <div class="dgrid">
          <div class="kpis two" id="d-kpis"></div>
          <div class="card sys">
            <div class="card-head"><h2>Perangkat</h2><span class="muted small" id="d-model"></span></div>
            <div class="sbars old-able" id="d-bars"></div>
            <div class="srows" id="d-rows"></div>
          </div>
        </div>
        <div class="traffic-row">
          <div class="card chart-card tchart">
            <div class="card-head"><h2>Trafik interface</h2>
              <div class="head-tools"><label class="range-pick iface-pick" title="Interface">${ICON.router}<select id="d-iface"></select></label>
              ${rangeSelect('d-range', RANGES, S.detail.range)}</div></div>
            <div class="chart-box"><canvas id="c-traffic"></canvas></div>
          </div>
          <div class="card tstats" id="d-tstats"></div>
        </div>
        <div class="chart-grid fgrid">
          <div class="card chart-card"><div class="card-head"><h2>CPU & RAM</h2></div><div class="chart-box"><canvas id="c-res"></canvas></div><div class="chart-foot"><div class="pstat" id="c-res-stat"></div></div></div>
          <div class="card chart-card"><div class="card-head"><h2>Pemakaian harian</h2><span class="muted small" id="c-daily-note"></span></div><div class="chart-box"><canvas id="c-daily"></canvas></div><div class="chart-foot"><div class="pstat" id="c-daily-stat"></div></div></div>
          <div class="card chart-card"><div class="card-head"><h2>User aktif</h2></div><div class="chart-box"><canvas id="c-users"></canvas></div><div class="chart-foot"><div class="pstat" id="c-users-stat"></div></div></div>
          <div class="card chart-card"><div class="card-head"><h2>Ping</h2></div><div class="chart-box"><canvas id="c-ping"></canvas></div><div class="chart-foot"><div class="pstat" id="c-ping-stat"></div></div></div>
        </div>
        <div class="card">
          <div class="card-head if-head">
            <h2>Interface</h2>
            <button class="btn sm" id="d-if-set" title="Atur interface" aria-label="Atur interface">${ICON.gear}<span>Atur interface</span></button>
          </div>
          <div class="table-wrap"><table class="iftable">
            <thead><tr><th>Interface</th><th class="hide-sm">Tipe</th><th>Status</th><th class="num">↓ Masuk (Rx)</th><th class="num">↑ Keluar (Tx)</th></tr></thead>
            <tbody id="d-ifaces" class="old-able"></tbody>
          </table></div>
        </div>
        <div class="card list-card">
          <div class="card-head"><h2>Riwayat kejadian</h2></div>
          <div id="d-events" class="evlist"><div class="empty-list muted">Memuat…</div></div>
        </div>
      </div>`;
    $('#d-edit').onclick = async () => {
      try {
        const d = await api('GET', `/api/routers/${id}`);
        openRouterForm(d.config);
      } catch (e) { toast(e.message, true); }
    };
    $('#d-del').onclick = () => confirmDelete(S.routers.get(id));
    $('#d-ifs-menu').onclick = () => openInterfaceSettings(id);
    // menu Aksi
    const dd = $('#d-act');
    const menu = $('.dd-menu', dd);
    const btn = $('#d-act-btn');
    const setOpen = (o) => {
      menu.hidden = !o;
      dd.classList.toggle('open', o);
      btn.setAttribute('aria-expanded', String(o));
    };
    $('#d-act-btn').onclick = (e) => {
      e.stopPropagation();
      setOpen(menu.hidden);
    };
    menu.addEventListener('click', () => setOpen(false));
    const outside = (e) => {
      if (!dd.isConnected) return document.removeEventListener('click', outside);
      if (!dd.contains(e.target)) setOpen(false);
    };
    document.addEventListener('click', outside);
    initPickers($('#view'));
    $('#d-range').onchange = (e) => {
      S.detail.range = keepRange('detail', e.target.value);
      renderCharts();
    };
    $('#d-iface').onchange = (e) => {
      S.detail.ifaceId = Number(e.target.value);
      S.detail.ifacePicked = true;
      renderCharts('traffic');
    };
    $('#d-if-set').onclick = () => openInterfaceSettings(id);
    updateDetail(r, true);
    renderCharts();
  }

  /** pita keterangan saat perangkat tidak bisa dibaca: sejak kapan, sebabnya, dan arti angka yang redup */
  function offNote(x, what) {
    if (x.status === 'down') {
      return `${ICON.alert}<span><b>${what} offline${x.last_seen ? ` sejak ${fmtWhen(x.last_seen)}` : ''}.</b>${x.last_error ? ` <span>${esc(T(x.last_error).replace(/\.$/, ''))}.</span>` : ''}${x.last_seen ? ' <span>Angka yang redup adalah data terakhir sebelum offline.</span>' : ''}</span>`;
    }
    if (x.status === 'disabled') return `${ICON.alert}<span><b>${what} ini tidak dipantau.</b> <span>Polling dimatikan, jadi angka di halaman ini adalah data terakhir.</span></span>`;
    return '';
  }

  function detailHeader(r) {
    const i = r.info || {};
    const res = r.resource || {};
    $('#d-page').classList.toggle('dev-off', r.status !== 'up');
    $('#d-name').textContent = r.name;
    $('#d-ic').className = `rbar-ic ${r.status}`;
    const dSt = STATUS_TXT[r.status] || r.status;
    $('#d-badge').innerHTML = `<span class="st-pill ${r.status}" title="${dSt}" aria-label="${dSt}"><i class="st-dot"></i><span class="st-txt">${dSt}</span></span>`;
    $('#d-host').textContent = `${r.host}:${r.port}`;
    $('#d-model').textContent = [i.board || i.model, i.ros_version && `RouterOS ${i.ros_version}`].filter(Boolean).join(' · ') || 'Menunggu data router…';
    const memP = pct(res.memUsed, res.memTotal);
    const diskP = pct(res.diskUsed, res.diskTotal);
    const temp = tempOf(r);
    // kolom label, lintasan, dan angka sama lebar di ketiga baris supaya panjang batangnya bisa dibandingkan
    const sb = (l, p, size) =>
      `<div class="sbar"><span class="l">${l}</span><div class="bar"><i class="${level(p)}" style="width:${isNum(p) ? Math.min(100, p) : 0}%"></i></div><b>${fmtPct(p)}</b><small>${size}</small></div>`;
    const size = (u, t) => (isNum(u) && isNum(t) ? `${fmtBytes(u)} / ${fmtBytes(t)}` : '');
    setHtmlIfChanged($('#d-bars'), sb('CPU', res.cpu, isNum(res.cpuCount) && res.cpuCount > 1 ? `${res.cpuCount} core` : '') + sb('Memori', memP, size(res.memUsed, res.memTotal)) + sb('Penyimpanan', diskP, size(res.diskUsed, res.diskTotal)));
    const row = (l, v, old) => `<div class="srow${old ? ' old-able' : ''}"><span>${l}</span><b>${v}</b></div>`;
    const tCls = !isNum(temp) ? '' : temp >= 70 ? 't-bad' : temp >= 60 ? 't-warn' : '';
    const cpuT = isNum(res.temperature) && isNum(res.cpuTemperature) ? ` · CPU ${fmtTemp(res.cpuTemperature)}` : '';
    setHtmlIfChanged($('#d-rows'), row('Nama perangkat', esc(i.sys_name || '–'))
      + (r.status === 'down' ? row('Lama offline', offFor(r.last_seen)) : row('Uptime', fmtUptime(res.uptime), true))
      + row('Suhu', `<span class="${tCls}">${fmtTemp(temp)}</span>${cpuT}`, true) + row('Tegangan', fmtVolt(res.voltage), true)
      + row('Serial', esc(i.serial || '–')));
    setHtmlIfChanged($('#d-note'), offNote(r, 'Router'));
  }

  /** persen SLA dibulatkan ke bawah: 99,996% tidak boleh tampil sebagai 100% */
  const fmtSla = (v) => (isNum(v) ? `${v >= 100 ? '100' : nf(Math.floor(v * 100) / 100, 2)}%` : '–');
  /** SLA 30 hari beserta cakupan datanya, supaya "100%" dari beberapa jam data tidak menyesatkan */
  function slaCard(r) {
    const v = r.sla?.d30;
    const days = isNum(r.sla?.cover) ? r.sla.cover / 86400 : null; // null: server versi lama
    const span = days === null || days >= 29 ? '30 hari' : days >= 1 ? `dari ${Math.floor(days)} hari data` : `baru ${Math.max(1, Math.round(days * 24))} jam data`;
    const cls = !isNum(v) || (days !== null && days < 1) ? '' : v >= 99.5 ? '' : v >= 98 ? 'warnc' : 'hot';
    return kpi(cls, ICON.clock, 'Uptime SLA', fmtSla(v), r.sla ? `${span}${days === null || days >= 1 ? ` · 24 jam ${fmtSla(r.sla.d1)}` : ''}` : 'menghitung…');
  }

  function detailKpis(r) {
    const p = r.ping;
    const wan = r.wan?.names?.length ? esc(r.wan.names.join(' + ')) : 'WAN belum terdeteksi';
    const today = r.today ? r.today.rx + r.today.tx : null;
    const old = r.status === 'up' ? '' : 'old';
    const via = !p ? 'server → router' : p.method === 'icmp' ? `ICMP${p.target && p.target !== r.host ? ` ${esc(p.target)}` : ''}` : 'SNMP';
    setHtmlIfChanged($('#d-kpis'), [
      kpi(old, ICON.updown, 'Trafik WAN', duo(r.uplink?.rx, r.uplink?.tx), wan),
      kpi('', ICON.swap, 'Pemakaian hari ini', duo(r.today?.rx, r.today?.tx, fmtBytes), isNum(today) ? `total ${fmtBytes(today)}` : 'sejak 00:00'),
      kpi(old, ICON.users, 'User PPPoE', fmtNum(r.counts?.pppoe), 'sesi aktif'),
      kpi(old, ICON.wifi, 'User Hotspot', fmtNum(r.counts?.hotspot), r.counts?.hotspotSource === 'queue' ? 'perkiraan via queue' : 'sesi aktif'),
      kpi(!p ? '' : { bad: 'hot', warn: 'warnc' }[pingCls(p)] || '', ICON.pulse, 'Ping', p ? (p.ms === null ? 'timeout' : big(fmtMs(p.ms))) : '–',
        [p && isNum(p.loss) ? `<span class="${p.loss > 0 ? 't-bad' : ''}">loss ${nf(p.loss)}%</span>` : '', via].filter(Boolean).join(' · ')),
      slaCard(r),
    ].join(''));
  }

  function detailIfaces(r) {
    const list = r.interfaces
      .filter((f) => f.monitored)
      .sort((a, b) => b.is_uplink - a.is_uplink || a.name.localeCompare(b.name));
    const pg = PG.slice('ifaces', list, 15);
    PG.on('ifaces', () => { const rr = S.routers.get(S.detail.id); if (rr) detailIfaces(rr); });
    PG.put($('#d-ifaces')?.closest('.table-wrap'), pg);
    const rows = pg.rows
      .map(
        (f) => `<tr>
          <td><b>${esc(f.name)}</b>${f.is_uplink ? ' <span class="badge wan">WAN</span>' : ''}</td>
          <td class="muted hide-sm">${IFTYPE[f.type] || (f.type ?? '–')}</td>
          <td>${f.oper === 1 ? '<span class="badge up">up</span>' : f.oper === 2 ? '<span class="badge down">down</span>' : '<span class="badge">–</span>'}</td>
          <td class="num rx">${fmtBps(f.rx)}</td>
          <td class="num tx">${fmtBps(f.tx)}</td>
        </tr>`
      )
      .join('');
    setHtmlIfChanged($('#d-ifaces'), rows ||
      `<tr><td colspan="5" class="muted td-empty">Belum ada interface yang dipantau. Klik <b>Atur interface</b> untuk memilih.</td></tr>`);

    // isi pilihan interface untuk grafik
    const sel = $('#d-iface');
    const mon = r.interfaces.filter((f) => f.monitored);
    const wanIf = mon.find((f) => f.is_uplink);
    const prevIf = S.detail.ifaceId;
    if (!mon.find((f) => f.id === S.detail.ifaceId) || (!S.detail.ifacePicked && wanIf && wanIf.id !== S.detail.ifaceId)) {
      S.detail.ifaceId = (wanIf || mon[0])?.id ?? null;
    }
    if (prevIf !== null && prevIf !== S.detail.ifaceId && S.charts.traffic) renderCharts('traffic');

    const opts = mon.map((f) => `<option value="${f.id}" ${f.id === S.detail.ifaceId ? 'selected' : ''}>${esc(f.name)}${f.is_uplink ? ' (WAN)' : ''}</option>`).join('');
    if (sel.dataset.opts !== opts) {
      sel.innerHTML = opts || '<option>Tidak ada interface dipantau</option>';
      sel.dataset.opts = opts;
      syncPicker(sel);
    }
  }

  /** Samakan angka "saat ini" di kartu statistik dengan data live (sumber sama dengan kartu atas) */
  function setLiveTraffic(sel, rx, tx) {
    const el = $(sel);
    if (!el) return;
    const a = $('[data-cur="rx"]', el);
    const b = $('[data-cur="tx"]', el);
    if (a) a.textContent = fmtBps(rx);
    if (b) b.textContent = fmtBps(tx);
  }

  /** satu baris riwayat kejadian */
  const evLine = (dot, ts, title, text) =>
    `<div class="ev"><span class="dot ${dot}"></span><span class="ev-t">${fmtTime(ts, true)}</span><b>${title}</b><span class="ev-m">${text || ''}</span></div>`;
  /** "offline 00:12:33": jarak ke kejadian mati sebelumnya (daftar urut dari yang terbaru) */
  function downFor(rows, i, type) {
    const d = rows.slice(i + 1).find((e) => e.type === type && e.idx === rows[i].idx);
    return d ? `offline ${fmtUptime(rows[i].ts - d.ts)}` : '';
  }

  async function loadRouterEvents(id) {
    const box = $('#d-events');
    if (!box) return;
    S.detail.evAt = Date.now();
    PG.on('rev', () => loadRouterEvents(id));
    try {
      const per = 10, p = PG.page.rev || 1;
      const res = await api('GET', `/api/routers/${id}/events?limit=${per}&offset=${(p - 1) * per}&paged=1`);
      if (S.view !== 'detail' || S.detail.id !== id) return;
      const pg = PG.info('rev', res.total, per);
      if (pg.p !== p) return loadRouterEvents(id);
      const rows = res.rows;
      PG.put(box, pg);
      setHtmlIfChanged(box, rows.length
        ? rows.map((e, i) => {
          const [t, dot] = EV_ROUTER[e.type] || [esc(e.type), 'warn'];
          return evLine(dot, e.ts, t, e.type === 'up' ? downFor(rows, i, 'down') : esc(T(e.detail || '')));
        }).join('')
        : '<div class="empty-list muted">Belum ada kejadian tercatat. Dicatat saat router offline, online kembali, atau WAN berpindah.</div>');
    } catch (_) {}
  }

  function updateDetail(r, first) {
    if (first || Date.now() - (S.detail.evAt || 0) > 30000) loadRouterEvents(r.id);
    detailHeader(r);
    const curIf = r.interfaces.find((f) => f.id === S.detail.ifaceId);
    if (curIf) setLiveTraffic('#d-tstats', curIf.rx, curIf.tx);
    detailKpis(r);
    detailIfaces(r);
  }

  /* ================= pulihkan dari backup ================= */
  function restoreModal(html, lock) {
    // terkunci selama mengunggah / memulihkan: tidak tertutup oleh Esc atau klik di luar
    $('#modal-root').innerHTML = `<div class="modal-bg"${lock ? ' data-lock="1"' : ''}><div class="modal rs-modal" style="max-width:480px">${html}</div></div>`;
    const c = $('#rs-cancel');
    if (c) c.onclick = closeModal;
  }
  function restoreUpload(file) {
    restoreModal(`<h2>Memeriksa backup</h2>
      <div class="muted small">${esc(file.name)} · ${fmtBytes(file.size)}</div>
      <div class="rs-bar"><i id="rs-prog" style="width:0%"></i></div><div class="muted small" id="rs-st">Mengunggah… 0%</div>`, true);
    const x = new XMLHttpRequest();
    x.open('POST', '/api/restore/check');
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      const p = Math.round((e.loaded / e.total) * 100);
      const bar = $('#rs-prog'); if (bar) bar.style.width = p + '%';
      const st = $('#rs-st'); if (st) st.textContent = p < 100 ? `Mengunggah… ${p}%` : 'Memeriksa isi berkas…';
    };
    x.onload = () => {
      let d = null;
      try { d = JSON.parse(x.responseText); } catch {}
      if (x.status !== 200 || !d) return restoreModal(`<h2>Backup tidak bisa dipakai</h2><p class="t-bad">${esc(d?.error || `HTTP ${x.status}`)}</p>
        <div class="foot"><button type="button" class="btn" id="rs-cancel">Tutup</button></div>`);
      restoreModal(`<h2>Pulihkan dari backup?</h2>
        <div class="rs-kvs">
          <div><span>Berkas</span><b>${esc(file.name)}</b></div>
          <div><span>Router</span><b>${fmtNum(d.routers)}</b></div>
          <div><span>OLT</span><b>${fmtNum(d.olts)}</b></div>
          <div><span>Data terbaru</span><b>${d.newest ? fmtTime(d.newest, true) : '–'}</b></div>
        </div>
        <p class="small">Seluruh isi database sekarang (router, OLT, riwayat, pengaturan) <b>diganti</b> dengan isi backup ini. Database sekarang disimpan sebagai <span class="mono">monitor.db.sebelum-pulih</span>.</p>
        <p class="small muted">Aplikasi dijalankan ulang (±10 detik), lalu Anda perlu login lagi${d.hasPassword ? ' dengan <b>password yang ada di backup</b>' : ''}.</p>
        <div class="foot"><button type="button" class="btn" id="rs-cancel">Batal</button><button type="button" class="btn danger solid" id="rs-go">Pulihkan sekarang</button></div>`);
      $('#rs-go').onclick = async () => {
        $('#rs-go').disabled = true;
        try { await api('POST', '/api/restore/apply', { id: d.id }); } catch (err) { toast(err.message, true); $('#rs-go').disabled = false; return; }
        restoreModal(`<h2>Memulihkan…</h2><div class="muted small" id="rs-st">Database diganti, aplikasi sedang dijalankan ulang.</div><div class="rs-bar busy"><i></i></div>`, true);
        S.socket?.disconnect();
        const t0 = Date.now();
        await new Promise((r) => setTimeout(r, 2500));
        for (;;) {
          try { const r = await fetch('/api/setup', { cache: 'no-store' }); if (r.ok) break; } catch (_) {}
          if (Date.now() - t0 > 90000) { const st = $('#rs-st'); if (st) st.textContent = 'Aplikasi belum menyala lagi. Jalankan lagi di server (npm start), atau di VPS cek: sudo systemctl status noc-monitoring'; return; }
          await new Promise((r) => setTimeout(r, 1500));
        }
        location.hash = '#/'; location.reload();
      };
    };
    x.onerror = () => restoreModal(`<h2>Unggahan gagal</h2><p class="t-bad">Koneksi terputus saat mengunggah.</p><div class="foot"><button type="button" class="btn" id="rs-cancel">Tutup</button></div>`);
    x.send(file);
  }

  /* ================= grafik ================= */
  function destroyCharts() {
    for (const c of Object.values(S.charts)) c?.destroy();
    S.charts = {};
  }

  function chartOpts(yFmt, opts = {}) {
    const grid = cssVar('--line');
    const muted = cssVar('--muted');
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    return {
      responsive: true,
      maintainAspectRatio: false,
      animation: reduced ? false : { duration: 240, easing: 'easeOutCubic' },
      layout: { padding: { left: 4, right: 10 } },
      interaction: { mode: 'index', intersect: false },
      plugins: {
        legend: { position: 'top', align: 'end', labels: { color: muted, usePointStyle: true, pointStyle: 'circle', boxWidth: 7, boxHeight: 7, padding: 10, font: { size: 12 },
          generateLabels: (ch) => Chart.defaults.plugins.legend.labels.generateLabels(ch).map((l) => (l.lineWidth ? { ...l, fillStyle: l.strokeStyle, lineWidth: 0 } : l)) } },
        tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${c.dataset.yAxisID === 'y1' ? `${nf(c.parsed.y, dec1(c.parsed.y))}%` : c.dataset.unit ? `${nf(c.parsed.y, dec1(c.parsed.y))}${c.dataset.unit}` : yFmt(c.parsed.y)}` } },
      },
      scales: {
        ...(opts.y1
          ? { y1: { display: false, min: 0, max: 100 } }
          : {}),
        ...(opts.yt
          ? { yt: { position: 'right', grid: { display: false }, ...opts.yt, ticks: { color: muted, font: { size: 11 }, callback: (v) => `${v}°`, ...(opts.yt.ticks || {}) } } }
          : {}),
        x: { ticks: { color: muted, maxTicksLimit: window.innerWidth <= 640 ? (opts.wide ? 5 : 4) : (opts.wide ? 10 : 5), autoSkip: true, autoSkipPadding: 14, maxRotation: 0, font: { size: 11 } }, grid: { color: grid, display: false } },
        y: {
          beginAtZero: true,
          grid: { color: grid },
          ...opts.y,
          ticks: { color: muted, font: { size: 11 }, maxTicksLimit: 7, callback: (v) => (v === 0 ? '0' : yFmt(v).replace(/[.,]0{1,2}(?=\s|$)/, '')), ...(opts.y?.ticks || {}) },
        },
      },
    };
  }

  // Di interface WAN trafik masuk = download. Di LAN, VLAN, atau bridge arahnya terbalik bagi pelanggan,
  // jadi di sana dipakai istilah netral "Masuk (Rx)" & "Keluar (Tx)".
  const DIR_WAN = ['Download', 'Upload'];
  const DIR_LAN = ['Masuk (Rx)', 'Keluar (Tx)'];
  const trafficSets = (rows, dir = DIR_WAN) => [ds(dir[0], rows.map((x) => x.rx), '--rx'), ds(dir[1], rows.map((x) => x.tx), '--tx')];

  const RANGE_TXT = { rt: 'Realtime · 30 menit terakhir', '1h': '1 jam terakhir', '6h': '6 jam terakhir', '12h': '12 jam terakhir', '24h': '24 jam terakhir', '7d': '7 hari terakhir', '30d': '30 hari terakhir', '1y': '1 tahun terakhir · per hari' };

  /** rata-rata, puncak (+waktunya), terendah, dan total data dari titik grafik */
  function trafficSum(rows, bucket, range) {
    const of = (k) => {
      const v = rows.map((x) => x[k]).filter(isNum);
      if (!v.length) return null;
      let peak = null;
      for (const x of rows) {
        const m = isNum(x[k + '_max']) ? x[k + '_max'] : x[k];
        if (isNum(m) && (!peak || m > peak.v)) peak = { v: m, t: x.t };
      }
      const sum = v.reduce((a, b) => a + b, 0);
      return { avg: sum / v.length, min: Math.min(...v), peak: peak.v, at: range === '1y' ? fmtTime(peak.t, true).slice(0, 6) : fmtWhen(peak.t), total: (sum * (bucket || 60)) / 8 };
    };
    return { rx: of('rx'), tx: of('tx') };
  }
  /** dua angka (turun & naik) bertumpuk untuk kaki kartu grafik */
  const duoRows = (d, u, fm = fmtBps) => `<span class="duo2"><span class="rx">↓ ${fm(d)}</span><span class="tx">↑ ${fm(u)}</span></span>`;
  /** Dashboard: ringkasan trafik di bawah grafik */
  function trafficStrip(id, rows, bucket, range) {
    const { rx, tx } = trafficSum(rows, bucket, range);
    statBox(id, rx || tx ? [
      ['Rata-rata', duoRows(rx?.avg, tx?.avg)],
      ['Puncak', duoRows(rx?.peak, tx?.peak)],
      ['Total data', duoRows(rx?.total, tx?.total, fmtBytes)],
    ] : []);
  }
  /** Halaman router & OLT: tabel statistik di samping grafik */
  function trafficTable(sel, rows, bucket, range, cur, name, dir = DIR_WAN) {
    const el = $(sel);
    if (!el) return;
    const { rx, tx } = trafficSum(rows, bucket, range);
    const tr = (l, a, b) => `<tr><th>${l}</th><td>${a}</td><td>${b}</td></tr>`;
    const at = (s) => (s ? `${fmtBps(s.peak)}<small>${s.at}</small>` : '–');
    el.innerHTML = `
      <div class="card-head"><h2>Statistik trafik</h2><span class="muted small mono" data-notr>${esc(name)}</span></div>
      <table class="ttab">
        <thead><tr><td></td><td class="rx">↓ ${dir[0]}</td><td class="tx">↑ ${dir[1]}</td></tr></thead>
        <tbody>
          <tr class="now"><th>Saat ini</th><td data-cur="rx">${fmtBps(cur?.rx)}</td><td data-cur="tx">${fmtBps(cur?.tx)}</td></tr>
          ${tr('Rata-rata', fmtBps(rx?.avg), fmtBps(tx?.avg))}
          ${tr('Puncak', at(rx), at(tx))}
          ${tr('Terendah', fmtBps(rx?.min), fmtBps(tx?.min))}
          ${tr('Total data', fmtBytes(rx?.total), fmtBytes(tx?.total))}
        </tbody>
      </table>
      <p class="muted small tt-note">${RANGE_TXT[range]}</p>`;
  }

  function ds(label, data, colorVar) {
    label = T(label);
    const c = cssVar(colorVar);
    return {
      label, data, borderColor: c, backgroundColor: c + '16',
      yAxisID: 'y', fill: 'start', borderWidth: 2.2, tension: 0.25, cubicInterpolationMode: 'monotone', spanGaps: false,
      pointRadius: data.filter(isNum).length <= 2 ? 3 : 0,
      pointHoverRadius: 5, pointHoverBorderWidth: 2, pointHoverBackgroundColor: '#fff',
    };
  }


  /** grafik gagal dimuat: tulis di kotaknya, jangan dibiarkan kosong */
  function chartFail(ids) {
    for (const id of ids) {
      const c = document.getElementById(id);
      if (!c) continue;
      $('.empty', c.parentElement)?.remove();
      c.style.display = 'none';
      c.parentElement.insertAdjacentHTML('beforeend', '<div class="empty">Grafik gagal dimuat. Dicoba lagi otomatis.</div>');
    }
  }

  function setChart(key, canvasId, labels, datasets, yFmt, opts) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const box = canvas.parentElement;
    $('.empty', box)?.remove();
    canvas.style.display = '';
    const hasData = datasets.some((d) => d.data.some(isNum));
    if (!hasData) {
      const rt = (S.view === 'fleet' ? S.fleet : S.view === 'olt' ? S.olt : S.view === 'starlink' ? S.star : S.detail).range === 'rt';
      S.charts[key]?.destroy();
      delete S.charts[key];
      canvas.style.display = 'none';
      box.insertAdjacentHTML('beforeend', `<div class="empty">${opts?.emptyText || (rt ? 'Menunggu data realtime…' : 'Belum ada data pada rentang ini (data tersimpan tiap 1 menit)')}</div>`);
      return;
    }
    const ch = S.charts[key];
    if (ch) {
      ch.data.labels = labels;
      ch.data.datasets.forEach((d, i) => (d.data = datasets[i].data));
      // batas sumbu ikut data terbaru: tanpa ini lonjakan setelah grafik dibuka terpotong di tepi atas
      if (opts?.y || opts?.yt) ch.options.scales = chartOpts(yFmt, opts).scales;
      ch.update();
    } else {
      S.charts[key] = new Chart(canvas, { type: 'line', data: { labels, datasets }, options: chartOpts(yFmt, opts) });
    }
  }



  const histCache = { res: null, traffic: null };

  /** Sumbu suhu stabil: rentang minimal 10°C dan tick bilangan bulat, agar naik-turun 1-2° tidak terlihat tajam */
  function tempAxis(values) {
    const v = values.filter(isNum);
    if (!v.length) return { y: { beginAtZero: false } };
    const lo = Math.min(...v);
    const hi = Math.max(...v);
    const mid = (lo + hi) / 2;
    const half = Math.max(5, (hi - lo) / 2 + 2);
    const min = Math.max(0, Math.floor((mid - half) / 5) * 5);
    const max = Math.ceil((mid + half) / 5) * 5;
    return { y: { beginAtZero: false, min, max, ticks: { stepSize: 5, precision: 0 } } };
  }

  // Isi sumbu waktu penuh sesuai rentang (celah data tampil kosong)
  function fillTimeline(h) {
    if (!h) return [];
    const b = h.bucket;
    const off = h.offset || 0;
    const align = (t) => Math.floor((t + off) / b) * b - off;
    const by = new Map(h.rows.map((r) => [align(r.t), { ...r, t: align(r.t) }]));
    const out = [];
    const end = align(Math.floor(Date.now() / 1000));
    // mulai dari data pertama yang ada (bukan awal rentang) agar data baru tidak menumpuk di kanan
    const first = h.rows.length ? h.rows[0].t : end;
    const since = Math.max(h.since ?? first, first);
    for (let t = align(since); t <= end; t += b) out.push(by.get(t) || { t, _gap: 1 });
    // celah 1 bucket (jitter waktu simpan) disambung; celah panjang (router mati) tetap kosong
    for (let i = 1; i < out.length - 1; i++) {
      if (out[i]._gap && !out[i - 1]._gap && !out[i + 1]._gap) out[i] = { ...out[i - 1], t: out[i].t };
    }
    return out;
  }

  async function renderCharts(only, live) {
    const id = S.detail.id;
    const range = S.detail.range;
    if (!live) {
      if (only) {
        S.charts[only]?.destroy();
        delete S.charts[only];
      } else destroyCharts();
    }
    if (!live) {
      scheduleCharts(range, () => {
        if (S.view === 'detail' && S.detail.id === id && S.detail.range === range) renderCharts(null, true);
        else clearInterval(chartTimer);
      });
    }
    const labelFn = (t) => axisLabel(t, range);
    const loadIds = only === 'traffic' ? ['c-traffic'] : ['c-traffic', 'c-res', 'c-users', 'c-ping'];
    if (!live) setChartLoading(loadIds, true);
    try {
      if (range === 'rt') {
        const rt = await api('GET', `/api/routers/${id}/realtime`);
        const fid = S.detail.ifaceId;
        histCache.res = rt;
        histCache.traffic = {
          bucket: rt.bucket,
          rows: rt.rows.map((p) => ({ t: p.t, rx: p.ifs?.[fid]?.[0] ?? null, tx: p.ifs?.[fid]?.[1] ?? null })),
        };
      } else {
        if (only !== 'traffic' || !histCache.res || histCache.res.rows?.[0]?.ifs) {
          histCache.res = await api('GET', `/api/routers/${id}/history?range=${range}`);
        }
        histCache.traffic = S.detail.ifaceId
          ? await api('GET', `/api/interfaces/${S.detail.ifaceId}/history?range=${range}`)
          : null;
      }
    } catch (e) {
      if (!live) { toast(e.message, true); chartFail(loadIds); }
      return;
    } finally {
      if (!live) setChartLoading(loadIds, false);
    }
    if (S.view !== 'detail' || S.detail.id !== id || S.detail.range !== range) return;
    const resRows = fillTimeline(histCache.res).map((x) => ({
      t: x.t, cpu: x.cpu, mem: pct(x.mem_used, x.mem_total), pppoe: x.pppoe, hotspot: x.hotspot,
      temp: x.temperature, cpuTemp: x.cpu_temperature, ping_ms: x.ping_ms, ping_loss: x.ping_loss,
    }));
    const trRows = fillTimeline(histCache.traffic);

    const tl = trRows.map((x) => labelFn(x.t));
    const curIf = S.routers.get(id)?.interfaces.find((f) => f.id === S.detail.ifaceId);
    const dir = !curIf || curIf.is_uplink ? DIR_WAN : DIR_LAN;
    setChart('traffic', 'c-traffic', tl, trafficSets(trRows, dir), fmtBps, { wide: true });
    trafficTable('#d-tstats', trRows, histCache.traffic?.bucket || S.pollInterval, range, curIf, curIf?.name || '', dir);
    if (only === 'traffic') return;
    const rl = resRows.map((x) => labelFn(x.t));
    resTempChart('res', 'c-res', rl, resRows);
    setChart('users', 'c-users', rl, [ds('PPPoE', resRows.map((x) => x.pppoe), '--rx'), ds('Hotspot', resRows.map((x) => x.hotspot), '--c4')], (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–'), { y: { ticks: { precision: 0 } } });
    usersStat('c-users-stat', resRows, S.routers.get(id)?.status === 'up');
    pingChart('ping', 'c-ping', rl, resRows);
    dailyChart(id, range);
  }

  /* ================= pengaturan ================= */
  const SET_GROUPS = [
    {
      title: 'Polling SNMP',
      tab: 'poll',
      desc: 'Seberapa sering data diambil dari router. Berlaku langsung tanpa restart.',
      fields: [
        ['pollInterval', 'Trafik interface, CPU, RAM, suhu, dll. Makin kecil makin "live", tapi beban router & jaringan naik.'],
        ['countInterval', 'Hitung user PPPoE/hotspot, deteksi interface baru & WAN. Membaca seluruh daftar interface, jangan terlalu cepat di router dengan ribuan user.'],
        ['storeInterval', 'Rata-rata disimpan ke database tiap interval ini (resolusi grafik). 60 detik disarankan.'],
      ],
    },
    {
      title: 'Koneksi SNMP',
      tab: 'poll',
      desc: 'Naikkan timeout bila router lewat VPN/Starlink sering dianggap offline.',
      fields: [
        ['snmpTimeout', 'Waktu tunggu jawaban router per permintaan.'],
        ['snmpRetries', 'Jumlah percobaan ulang bila tidak ada jawaban.'],
        ['concurrency', 'Jumlah minimal. Bila router lebih dari sekitar 30, otomatis dinaikkan supaya satu putaran selesai tepat waktu.'],
      ],
    },
    {
      title: 'Ping',
      tab: 'poll',
      desc: 'Latensi & packet loss dari server ke tiap router.',
      fields: [
        ['pingWarn', 'Latensi mulai nilai ini ditandai kuning (lambat).'],
        ['pingBad', 'Latensi mulai nilai ini ditandai merah. Packet loss atau timeout selalu merah.'],
        ['pingMethod', 'SNMP: mengukur waktu balasan SNMP (UDP 161), tidak perlu membuka ICMP di firewall router; angkanya sedikit lebih tinggi (+1–2 ms) karena termasuk waktu proses SNMP. ICMP: ping biasa, perlu ICMP diizinkan dari IP server. Berlaku untuk router dengan "Cara ping: Otomatis"; router lewat port-forward (port SNMP selain 161) tetap memakai SNMP.'],
      ],
    },
    {
      title: 'OLT & ONU',
      tab: 'olt',
      desc: 'Polling OLT terpisah dari router. Batas warna redaman & suhu ONU di halaman OLT.',
      fields: [
        ['oltPollInterval', 'Trafik port & trafik per ONU. Tidak perlu lebih cepat dari OLT memperbarui counternya (lihat keterangan di grafik Trafik uplink).'],
        ['oltStatusInterval', 'Status online/offline, redaman, suhu ONU. Makin kecil makin cepat ONU putus terdeteksi.'],
        ['onuRxWarn', 'RX Power ONU di bawah nilai ini ditandai kuning (waspada).'],
        ['onuRxBad', 'RX Power ONU di bawah nilai ini ditandai merah (buruk) dan dihitung di "Redaman buruk".'],
        ['onuTempHot', 'Suhu ONU di atas nilai ini ditandai merah.'],
      ],
    },
    {
      title: 'Penyimpanan data',
      tab: 'data',
      desc: 'Riwayat lebih lama dari batas ini dihapus otomatis tiap jam.',
      fields: [['retentionDays', 'Isi 30 atau lebih agar grafik 30 hari penuh. Grafik 1 tahun memakai ringkasan harian yang disimpan 2 tahun.']],
      stats: true,
    },
    {
      title: 'Sesi login',
      tab: 'panel',
      desc: 'Durasi sesi login sebelum Anda diminta masuk ulang.',
      fields: [['sessionHours', 'Setelah waktu ini Anda perlu login ulang.']],
      selfSave: true,
    },
  ];

  const SET_TABS = [
    ['poll', 'Polling & koneksi', 'pulse', 'Seberapa sering data router diambil, timeout SNMP & metode ping'],
    ['olt', 'OLT & ONU', 'olt', 'Interval polling OLT & batas warna redaman / suhu ONU'],
    ['data', 'Penyimpanan', 'disk', 'Lama riwayat disimpan & isi database'],
    ['notif', 'Notifikasi', 'bell', 'Kirim pemberitahuan ke Telegram (chat, grup, atau topik grup)'],
    ['panel', 'Panel', 'globe', 'Domain, sesi login & password dashboard'],
  ];
  function setSetTab(t, first) {
    S.setTab = t;
    $$('#set-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    const secs = $$('#set-body section[data-tab]');
    secs.forEach((x) => (x.hidden = x.dataset.tab !== t));
    $('#set-body').classList.toggle('one', secs.filter((x) => !x.hidden).length < 2);
    $('#set-body').dataset.tab = t;
    $('#set-act').hidden = t === 'notif' || t === 'panel';
    if (!first) history.replaceState(null, '', `#/settings/${t}`);
  }

  async function renderSettings() {
    S.view = 'settings';
    $('#view').innerHTML = `<div class="page">
      <div class="card set-bar">
        <div class="tabs" id="set-tabs">${SET_TABS.map(([k, l, ic]) => `<button type="button" data-t="${k}">${ICON[ic]}<span>${l}</span></button>`).join('')}</div>
        <div class="rbar-act" id="set-act" hidden>
          <button type="button" class="btn" id="set-reset">Kembalikan bawaan</button>
          <button type="submit" class="btn primary" form="set-form">Simpan pengaturan</button>
        </div>
      </div>
      <div id="set-body" class="muted">Memuat…</div></div>`;
    let data;
    try {
      data = await api('GET', '/api/settings');
    } catch (e) {
      if (S.view === 'settings' && $('#set-body')) $('#set-body').replaceChildren(errBox(e.message, renderSettings));
      return;
    }
    if (S.view !== 'settings') return;
    const { values, fields, defaults, stats, brand } = data;
    if (brand) applyBrand(brand);
    const field = ([key, hint]) => {
      const f = fields[key];
      return `<div class="set-row">
        <div class="set-label"><label for="s-${key}">${esc(f.label)}</label><div class="hint">${esc(hint)}</div></div>
        <div class="set-input">${
          f.options
            ? `<select id="s-${key}" name="${key}">${Object.entries(f.options)
                .map(([v, l]) => `<option value="${v}" ${Number(values[key]) === Number(v) ? 'selected' : ''}>${esc(l)}</option>`)
                .join('')}</select>
               <div class="hint">Bawaan: ${esc(f.options[defaults[key]] || '')}</div>`
            : `<div class="unit-input"><input id="s-${key}" name="${key}" type="number" min="${Math.min(f.min, values[key])}" max="${f.max}" step="1" value="${values[key]}"><span>${esc(f.unit)}</span></div>
               <div class="hint">Bawaan ${defaults[key]} · ${f.min}–${f.max}</div>`
        }</div>
      </div>`;
    };
    const statsHtml = `<div class="stat-list">
      <div><span class="l">Ukuran database</span><b>${fmtBytes(stats.dbSize)}</b></div>
      <div><span class="l">Router</span><b>${fmtNum(stats.routers)}</b></div>
      <div><span class="l">Interface dipantau</span><b>${fmtNum(stats.monitored)} / ${fmtNum(stats.interfaces)}</b></div>
      <div><span class="l">Sampel trafik</span><b>${fmtNum(stats.trafficSamples)}</b></div>
      <div><span class="l">Sampel resource</span><b>${fmtNum(stats.resourceSamples)}</b></div>
      <div><span class="l">Data tertua</span><b>${stats.oldest ? fmtTime(stats.oldest, true) : '–'}</b></div>
    </div><div class="hint mono db-path" data-notr>${esc(stats.dbPath)}</div>
    <div class="backup-row"><div><b>Backup database</b><div class="hint">Unduh salinan lengkap database (router, OLT, riwayat, pengaturan). Simpan di tempat aman: berisi community SNMP.</div></div>
      <a class="btn" href="/api/backup" download>${ICON.disk}<span>Unduh backup</span></a></div>
    <div class="backup-row"><div><b>Pulihkan dari backup</b><div class="hint">Ganti seluruh isi database dengan berkas backup (.db). Database sekarang disimpan dulu sebagai <span class="mono">monitor.db.sebelum-pulih</span>.</div></div>
      <label class="btn" id="rs-pick">${ICON.disk}<span>Pilih berkas…</span><input type="file" id="rs-file" accept=".db,application/octet-stream" hidden></label></div>`;
    const brandHtml = `<div class="set-head"><h2>Identitas panel</h2><div class="muted small">Nama dan subjudul yang tampil di sidebar, halaman login, dan tab browser.</div></div>
    <form id="brand-form" class="pw-form" autocomplete="off">
      <div class="form-grid">
        <label class="field">Nama panel<input type="text" name="name" required maxlength="48" value="${esc(S.brand.name)}" placeholder="NOC Monitoring"></label>
        <label class="field">Subjudul (opsional)<input type="text" name="sub" maxlength="64" value="${esc(S.brand.sub)}" placeholder="MikroTik · OLT"></label>
      </div>
      <div class="pw-act"><button class="btn primary" type="submit">Simpan nama panel</button></div>
    </form>`;
    const pwHtml = `<div class="set-head"><h2>Ganti password dashboard</h2><div class="muted small">Password untuk masuk ke dashboard ini.</div></div>
    <form id="pw-form" class="pw-form" autocomplete="off">
      <div class="form-grid">
        <label class="field">Password saat ini<input type="password" name="current" required autocomplete="current-password"></label>
        <label class="field">Password baru (min. 8 karakter)<input type="password" name="next" required minlength="8" autocomplete="new-password"></label>
      </div>
      <div class="pw-act"><button class="btn primary" type="submit">Simpan password</button></div>
    </form>`;

    $('#set-body').innerHTML = `<form id="set-form" class="set-form">
      ${SET_GROUPS.map(
        (g) => `<section class="card set-card" data-tab="${g.tab}">
          <div class="set-head"><h2>${g.title}</h2>${g.desc ? `<div class="muted small">${g.desc}</div>` : ''}</div>
          ${g.fields.map(field).join('')}
          ${g.stats ? statsHtml : ''}
          ${g.selfSave ? '<div class="set-card-foot"><button type="button" class="btn primary" id="set-session-save">Simpan lama sesi</button></div>' : ''}
        </section>`
      ).join('')}
    </form>
    <section class="card set-card" data-tab="panel" id="brand-card">${brandHtml}</section>
    <section class="card set-card" data-tab="panel" id="pw-card">${pwHtml}</section>
    <section class="card set-card" data-tab="notif" id="notif-card"><div class="muted">Memuat…</div></section>
    <section class="card set-card" data-tab="notif" id="notif-help-card" data-notr>${NOTIF_HELP[CUR_LANG]}</section>
    <section class="card set-card" data-tab="panel" id="dom-card"><div class="muted">Memuat…</div></section>`;
    $('#set-body').className = 'set-grid';
    $('#set-act').hidden = false;
    loadNotify();
    loadDomain();
    $$('#set-tabs button').forEach((b) => (b.onclick = () => setSetTab(b.dataset.t)));
    let ht = location.hash.split('/')[2];
    if (ht === 'akun' || ht === 'domain') ht = 'panel';
    setSetTab(SET_TABS.some((t) => t[0] === ht) ? ht : S.setTab || 'poll', true);

    /** riwayat yang hilang bila lama simpan menjadi `days` hari; null bila tidak ada yang terhapus */
    const lost = (days) => {
      const cut = nowS() - days * 86400;
      const span = cut - stats.oldest;
      if (!isNum(stats.oldest) || days >= values.retentionDays || span < 3600) return null;
      return { from: fmtTime(stats.oldest, true), to: fmtTime(cut, true), len: span < 86400 ? `${Math.round(span / 3600)} jam` : `${Math.round(span / 86400)} hari` };
    };
    const lostHtml = (x) => `Riwayat <b>${x.from}</b> sampai <b>${x.to}</b> (${x.len}) akan dihapus permanen.`;
    $('#set-form').onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries([...new FormData(e.target).entries()].map(([k, v]) => [k, Number(v)]));
      const save = async () => {
        const r = await api('PUT', '/api/settings', body);
        S.pollInterval = r.values.pollInterval;
        S.pingWarn = r.values.pingWarn;
        S.pingBad = r.values.pingBad;
        Object.assign(values, r.values);
        toast(r.changed.length ? 'Pengaturan disimpan & langsung berlaku' : 'Tidak ada perubahan');
      };
      const f = fields.retentionDays;
      const gone = body.retentionDays >= f.min ? lost(body.retentionDays) : null;
      if (gone) {
        return confirmModal({
          title: 'Hapus riwayat lama?',
          body: lostHtml(gone),
          note: 'Data yang dihapus tidak bisa dikembalikan. Unduh backup dulu bila masih diperlukan.',
          okText: 'Hapus & simpan',
          danger: true,
          onConfirm: save,
        });
      }
      try { await save(); } catch (err) { toast(err.message, true); }
    };
    const ssBtn = $('#set-session-save');
    if (ssBtn) ssBtn.onclick = async () => {
      const inp = $('#s-sessionHours');
      if (!inp) return;
      ssBtn.disabled = true;
      try {
        const r = await api('PUT', '/api/settings', { sessionHours: Number(inp.value) });
        toast(r.changed.length ? 'Lama sesi login disimpan' : 'Tidak ada perubahan');
      } catch (err) { toast(err.message, true); } finally { ssBtn.disabled = false; }
    };
    $('#set-reset').onclick = () => {
      const gone = lost(defaults.retentionDays);
      confirmModal({
        title: 'Kembalikan pengaturan bawaan?',
        body: `<p>Semua pengaturan polling, batas warna ping, batas redaman/suhu OLT, lama simpan riwayat, dan lama sesi akan dikembalikan ke nilai bawaan.</p>${gone ? `<p class="t-bad">${lostHtml(gone)}</p>` : ''}`,
        note: 'Password dashboard, notifikasi Telegram, router, dan OLT tidak dihapus.',
        okText: 'Kembalikan bawaan',
        danger: true,
        onConfirm: async () => {
          await api('PUT', '/api/settings', { reset: true });
          toast('Pengaturan dikembalikan ke bawaan (.env)');
          setTimeout(renderSettings, 0);
        },
      });
    };
    const rsf = $('#rs-file');
    if (rsf) rsf.onchange = () => { const f = rsf.files[0]; rsf.value = ''; if (f) restoreUpload(f); };
    $('#brand-form').onsubmit = async (e) => {
      e.preventDefault();
      const b = $('#brand-form button[type=submit]');
      b.disabled = true;
      try {
        const r = await api('PUT', '/api/settings/brand', Object.fromEntries(new FormData(e.target)));
        applyBrand(r.brand);
        toast('Nama panel disimpan');
      } catch (err) { toast(err.message, true); } finally { b.disabled = false; }
    };
    $('#pw-form').onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      confirmModal({
        title: 'Ganti password dashboard?',
        body: esc(T('Password baru akan disimpan terenkripsi di database dan semua sesi login di perangkat lain akan otomatis keluar.')),
        okText: 'Ya, ganti password',
        onConfirm: async () => {
          await api('POST', '/api/settings/password', { current: f.current.value, next: f.next.value });
          f.reset();
          toast('Password diganti. Sesi di perangkat lain telah dikeluarkan.');
        },
      });
    };
  }

  /* ---------- Pengaturan: notifikasi Telegram ---------- */
  const NOTIF_HELP = {
    id: `<div class="set-head"><h2>Cara menyiapkan</h2></div>
    <ol class="howto">
      <li><b>Buat bot:</b> chat <span class="mono">@BotFather</span> di Telegram → <span class="mono">/newbot</span>, lalu salin <b>token</b> ke kolom Token bot.</li>
      <li><b>Kirim 1 pesan ke bot:</b> kirim <span class="mono">/start</span> di chat pribadi, atau masukkan bot ke grup/topik lalu kirim pesan apa saja di sana.</li>
      <li><b>Deteksi otomatis:</b> klik tombol <b>Deteksi chat &amp; topik</b> lalu pilih tujuan dari daftar. <b>Chat ID</b> (dan <b>ID topik</b> bila grup forum) langsung terisi.</li>
      <li><b>Atau isi manual:</b> untuk chat pribadi atau grup biasa, cukup isi <b>Chat ID</b> dan kosongkan <b>ID topik</b>. Tautan pesan <span class="mono">t.me/c/…</span> juga bisa ditempel ke kolom ID topik.</li>
      <li>Klik <b>Kirim tes</b>, centang jenis notifikasi, aktifkan, lalu <b>Simpan</b>.</li>
    </ol>
    <div class="hint">Notifikasi dikirim dari server ini, jadi server perlu bisa mengakses <span class="mono">api.telegram.org</span>. Bila internet server putus, pesan disimpan dan dikirim setelah tersambung lagi.</div>`,
    en: `<div class="set-head"><h2>How to set up</h2></div>
    <ol class="howto">
      <li><b>Create a bot:</b> chat with <span class="mono">@BotFather</span> on Telegram → <span class="mono">/newbot</span>, then copy the <b>token</b> into the Bot token field.</li>
      <li><b>Send the bot 1 message:</b> send <span class="mono">/start</span> in a private chat, or add the bot to a group/topic and send any message there.</li>
      <li><b>Auto-detect:</b> click <b>Auto-detect chat &amp; topic</b> and choose the destination from the list. The <b>Chat ID</b> (and <b>Topic ID</b> for forum groups) is filled in for you.</li>
      <li><b>Or fill it in yourself:</b> for a private chat or a normal group, enter the <b>Chat ID</b> and leave the <b>Topic ID</b> empty. You can also paste a <span class="mono">t.me/c/…</span> message link into the Topic ID field.</li>
      <li>Click <b>Send test</b>, tick the alert types, enable notifications, then <b>Save</b>.</li>
    </ol>
    <div class="hint">Notifications are sent from this server, so it must be able to reach <span class="mono">api.telegram.org</span>. If the server loses its internet connection, messages are kept and sent once it is back.</div>`,
  };

  /* ---------- Pengaturan: domain & HTTPS ---------- */
  const DOM_STATE = { queued: ['Menunggu', 'warn'], running: ['Sedang memasang…', 'warn'], ok: ['Aktif', 'ok'], partial: ['Sebagian', 'warn'], error: ['Gagal', 'bad'] };

  async function loadDomain(poll) {
    const box = $('#dom-card');
    if (!box) return clearTimeout(domTimer);
    let d;
    try { d = await api('GET', '/api/domain'); S.domFail = 0; } catch (e) {
      // server sedang restart (pindah ke domain) -> coba lagi
      if (poll && S.domTarget) {
        S.domFail = (S.domFail || 0) + 1;
        const m = $('#dom-st-msg');
        if (S.domFail >= 6) {
          // alamat IP:3000 sudah ditutup -> lanjutkan di domain baru
          const url = `https://${S.domTarget}/#/settings/panel`;
          if (m) m.innerHTML = `Alamat ini sudah ditutup. Melanjutkan di <a href="${esc(url)}">${esc(url)}</a> (atau <a href="http://${esc(S.domTarget)}/#/settings/panel">http://${esc(S.domTarget)}</a> bila HTTPS gagal).`;
          setTimeout(() => (location.href = url), 4000);
          return;
        }
        if (m) m.textContent = 'Server dimulai ulang…';
        domTimer = setTimeout(() => loadDomain(true), 3000);
      }
      return;
    }
    const st = d.status;
    const busy = d.pending || st?.state === 'queued' || st?.state === 'running';
    const active = st?.state === 'ok' && st.url;
    const [stTxt, stCls] = DOM_STATE[st?.state] || ['Belum dipasang', ''];
    const onDomain = active && location.hostname === st.domain;
    const form = $('#dom-form');
    const keep = form ? { domain: form.domain.value } : null;
    const showLog = st?.log && (busy || st.state === 'error' || st.state === 'partial');
    box.innerHTML = `<form id="dom-form" autocomplete="off">
      <div class="set-head"><h2>Domain</h2><div class="muted small">Arahkan record A domain ke <b data-notr>${/^[\d.]+$/.test(location.hostname) ? location.hostname : 'IP VPS ini'}</b>, lalu isi di bawah. HTTPS dipasang otomatis oleh Caddy.</div></div>
      ${!d.helper ? `<div class="dom-warn">Fitur ini butuh pemasang terbaru di server. Jalankan sekali di VPS: <span class="mono">cd /opt/noc-monitoring && sudo git pull && sudo bash install.sh</span></div>` : ''}
      <div class="dom-row">
        <input name="domain" placeholder="noc.domainanda.com" value="${esc(keep?.domain ?? st?.domain ?? '')}" ${busy ? 'disabled' : ''}>
        <button type="submit" class="btn primary" ${busy || !d.helper ? 'disabled' : ''}>${busy ? 'Memasang…' : 'Simpan'}</button>
      </div>
      ${st && st.state !== 'queued' || busy ? `<div class="dom-status ${stCls}"><div><b>${stTxt}</b>${st?.message ? `<span class="muted small" id="dom-st-msg">${esc(T(st.message))}</span>` : ''}</div>
        ${active ? `<a class="btn ${onDomain ? '' : 'primary'}" href="${esc(st.url)}" data-notr>${ICON.globe}<span>${esc(st.url)}</span></a>` : ''}</div>` : ''}
      ${showLog ? `<pre class="dom-pre" data-notr>${esc(st.log)}</pre>` : ''}
    </form>`;
    const pre = $('.dom-pre');
    if (pre) pre.scrollTop = pre.scrollHeight;
    $('#dom-form').onsubmit = (e) => {
      e.preventDefault();
      const f = e.target;
      const dom = f.domain.value.trim().toLowerCase();
      if (!dom) return toast('Masukkan nama domain terlebih dahulu', true);
      confirmModal({
        title: 'Pasang domain & HTTPS?',
        body: `${esc(T('Panel akan diarahkan ke'))} <b class="mono">https://${esc(dom)}</b> ${esc(T('melalui Caddy.'))}`,
        note: esc(T('Pastikan record A domain sudah mengarah ke IP VPS ini (Cloudflare: DNS only).')),
        okText: 'Ya, pasang domain',
        onConfirm: async () => {
          await api('POST', '/api/domain', { domain: dom });
          S.domTarget = dom;
          toast('Pemasangan domain dimulai');
          loadDomain(true);
        },
      });
    };
    clearTimeout(domTimer);
    if (busy) domTimer = setTimeout(() => loadDomain(true), 3000);
    else if (active && S.domTarget === st.domain && !onDomain) {
      // baru selesai: pindah ke domain
      S.domTarget = null;
      toast(`Domain aktif. Membuka ${st.url}…`);
      setTimeout(() => (location.href = `${st.url}/#/settings/panel`), 2500);
    }
  }

  async function loadNotify() {
    const box = $('#notif-card');
    if (!box) return;
    let c;
    try { c = await api('GET', '/api/notify'); } catch (e) { box.replaceChildren(errBox(e.message, loadNotify)); return; }
    const groups = {};
    for (const [k, v] of Object.entries(c.eventList)) (groups[v.group] ||= []).push([k, v]);
    const st = c.status || {};
    const stTxt = [
      st.pending ? `<span class="t-warn">${fmtNum(st.pending)} pesan menunggu dikirim</span>` : '',
      st.lastError && (!st.lastOk || st.lastErrorAt > st.lastOk)
        ? `<span class="t-bad">Pengiriman terakhir gagal: ${esc(T(st.lastError))}</span>`
        : st.lastOk ? `<span class="t-ok">Terakhir terkirim ${fmtTime(Math.floor(st.lastOk / 1000), true)}</span> · <span>${fmtNum(st.sent)} pesan sejak server menyala</span>` : '',
    ].filter(Boolean).join(' · ');
    box.innerHTML = `<form id="notif-form" autocomplete="off">
      <div class="set-head"><h2>Telegram</h2><div class="muted small">Pemberitahuan otomatis saat ada kejadian penting.</div></div>
      <label class="switch-row"><input type="checkbox" name="enabled" ${c.enabled ? 'checked' : ''}><span><b>Aktifkan notifikasi</b><small>Matikan sementara tanpa menghapus pengaturan.</small></span></label>
      <div class="form-grid">
        <label class="field">Token bot<input name="token" type="password" placeholder="${c.tokenSet ? `tersimpan (${esc(c.tokenHint)}) · kosongkan = tetap` : '123456789:AAE…'}" autocomplete="off"></label>
        <label class="field">Chat ID (grup / pribadi)<input name="chatId" value="${esc(c.chatId)}" placeholder="-1001234567890"></label>
        <label class="field">ID topik (opsional)<input name="threadId" value="${esc(c.threadId)}" placeholder="kosongkan bila tanpa topik" inputmode="numeric"></label>
        <label class="field">Bahasa pesan<select name="lang" data-notr><option value="id" ${c.lang !== 'en' ? 'selected' : ''}>Bahasa Indonesia</option><option value="en" ${c.lang === 'en' ? 'selected' : ''}>English</option></select></label>
      </div>
      <div class="notif-disc">
        <div class="notif-disc-bar">
          <button type="button" class="btn sm" id="notif-disc-btn">${ICON.search}<span>Deteksi chat &amp; topik</span></button>
          <span class="hint">Kirim 1 pesan ke bot (pribadi / grup / topik), lalu klik untuk isi otomatis.</span>
        </div>
        <div id="notif-found" class="notif-found" hidden></div>
      </div>
      <div class="ev-pick">${Object.entries(groups).map(([g, items]) => `<div class="ev-group"><div class="ev-gh">${esc(g)}</div>${items.map(([k, v]) => `<label class="chk"><input type="checkbox" name="ev_${k}" ${c.events[k] ? 'checked' : ''}><span>${esc(v.label)}</span></label>`).join('')}</div>`).join('')}</div>
      <label class="field inline">Dianggap "banyak ONU putus" bila minimal
        <span class="unit-input sm"><input name="massMin" type="number" min="2" max="500" value="${c.massMin}"><span>ONU</span></span></label>
      <div class="hint">Bila sejumlah ONU putus dalam satu pembacaan status, dikirim <b>satu pesan ringkasan</b>, bukan satu pesan per ONU. Pada jumlah di bawahnya, ONU putus dikirim hanya bila "ONU putus (satu per satu)" dicentang.</div>
      <div class="notif-act"><span class="small" id="notif-st">${stTxt}</span>
        <button type="button" class="btn" id="notif-test">${ICON.bell}<span>Kirim tes</span></button>
        <button type="submit" class="btn primary">Simpan</button></div>
    </form>`;
    const f = $('#notif-form');
    const body = () => ({
      enabled: f.enabled.checked, lang: f.lang.value, token: f.token.value, chatId: f.chatId.value, threadId: f.threadId.value, massMin: Number(f.massMin.value),
      events: Object.fromEntries(Object.keys(c.eventList).map((k) => [k, f[`ev_${k}`].checked])),
    });
    f.onsubmit = async (e) => {
      e.preventDefault();
      try { await api('PUT', '/api/notify', body()); toast('Pengaturan notifikasi disimpan'); loadNotify(); } catch (err) { toast(err.message, true); }
    };
    const parseTgLink = (raw) => {
      const m = String(raw || '').match(/t\.me\/c\/(\d+)\/(\d+)(?:\/(\d+))?/i);
      if (!m) return null;
      return { chatId: `-100${m[1]}`, threadId: m[3] ? m[2] : '' };
    };
    f.threadId.addEventListener('change', () => {
      const p = parseTgLink(f.threadId.value);
      if (!p) return;
      if (!f.chatId.value.trim()) f.chatId.value = p.chatId;
      f.threadId.value = p.threadId;
      toast(p.threadId ? 'Chat ID & ID topik diambil dari tautan' : 'Chat ID diambil dari tautan');
    });
    const TYPE_LBL = { private: 'Pribadi', group: 'Grup', topic: 'Topik', channel: 'Kanal' };
    $('#notif-disc-btn').onclick = async (e) => {
      const b = e.currentTarget;
      const boxF = $('#notif-found');
      b.disabled = true;
      try {
        const r = await api('POST', '/api/notify/discover', { token: f.token.value });
        const items = r.items || [];
        boxF.hidden = false;
        if (!items.length) {
          boxF.innerHTML = `<div class="notif-empty">${esc(T('Belum ada pesan terbaru ke bot. Kirim /start (pribadi) atau pesan apa saja di grup/topik tujuan, lalu klik Deteksi lagi.'))}</div>`;
          return;
        }
        boxF.innerHTML = `<div class="notif-found-h">${esc(T('Pilih tujuan notifikasi:'))}</div>` + items.map((it, i) => {
          const lbl = it.type === 'topic'
            ? `${esc(it.title)} → <b>${esc(it.topicName || `Topik #${it.threadId}`)}</b>`
            : `<b>${esc(it.title)}</b>`;
          const idTxt = it.threadId ? `${it.chatId} · #${it.threadId}` : it.chatId;
          const active = f.chatId.value.trim() === it.chatId && f.threadId.value.trim() === (it.threadId || '');
          return `<button type="button" class="notif-pick${active ? ' on' : ''}" data-i="${i}">
            <span class="np-tag ${it.type}">${esc(T(TYPE_LBL[it.type] || it.type))}</span>
            <span class="np-name">${lbl}</span>
            <span class="mono np-id">${esc(idTxt)}</span>
          </button>`;
        }).join('');
        $$('.notif-pick', boxF).forEach((btn) => {
          btn.onclick = () => {
            const it = items[Number(btn.dataset.i)];
            if (!it) return;
            f.chatId.value = it.chatId;
            f.threadId.value = it.threadId || '';
            $$('.notif-pick', boxF).forEach((x) => x.classList.toggle('on', x === btn));
            toast(it.threadId ? 'Chat ID & ID topik terisi otomatis' : 'Chat ID terisi otomatis (tanpa topik)');
          };
        });
      } catch (err) {
        toast(err.message, true);
      } finally {
        b.disabled = false;
      }
    };
    $('#notif-test').onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try { await api('POST', '/api/notify/test', body()); toast('Pesan tes terkirim. Cek Telegram Anda.'); } catch (err) { toast(err.message, true); } finally { b.disabled = false; }
    };
  }

  /* ================= OLT ================= */
  const fmtDbm = (v) => (isNum(v) ? `${nf(v, 2)} dBm` : '–');
  const rxCls = (v, thr) => (!isNum(v) ? '' : v <= thr.onuRxBad ? 'bad' : v <= thr.onuRxWarn ? 'warn' : 'ok');
  const tmpCls = (v, thr) => (!isNum(v) ? '' : v >= thr.onuTempHot ? 'bad' : v >= thr.onuTempHot - 10 ? 'warn' : '');
  const onuLabel = (o) => o.name || `ONU ${o.no ?? o.idx}`;
  const CAUSE_TXT = { 'dying-gasp': 'Dying gasp (listrik padam)', los: 'LOS (sinyal hilang)', reboot: 'Reboot' };
  const causeTxt = (c) => (c ? CAUSE_TXT[String(c).toLowerCase()] || c : '–');
  const THR0 = { onuRxWarn: -25, onuRxBad: -27, onuTempHot: 70 };

  /* ---------- daftar OLT ---------- */
  function renderOlts() {
    S.view = 'olts';
    S.oltList = S.oltList || { status: 'all', filter: '' };
    const F = S.oltList;
    $('#view').innerHTML = `
      <div class="page">
        <div class="card list-card">
          ${listHead({ icon: ICON.olt, title: 'Daftar OLT', add: 'Tambah OLT', id: 'ol', list: F, cols: OLT_COLS, sort: S.oltSort, ph: 'Cari OLT…' })}
          <div class="rlist olts">
            <div class="rrow rhead" id="ol-rhead"></div>
            <div class="rbody" id="ol-list"></div>
          </div>
        </div>
      </div>`;
    $('#ol-add').onclick = () => openRouterForm(null, 'olt');
    bindList('ol', F, OLT_COLS, 'olts', drawOltList, () => S.oltSort, (s) => (S.oltSort = s));
    drawOltList();
  }

  const OLT_COLS = [
    ['name', 'OLT', '', 1],
    ['online', 'ONU online', 'num'],
    ['offline', 'Offline', 'num'],
    ['weak', 'Redaman buruk', 'num'],
    ['worst', 'Terburuk', 'num opt', 1],
    ['cpu', 'CPU', 'bcell'],
    ['mem', 'Memori', 'bcell'],
    ['rx', 'Download', 'num'],
    ['tx', 'Upload', 'num'],
    ['uptime', 'Uptime', 'num'],
  ];

  function drawOltList() {
    const box = $('#ol-list');
    if (!box) return;
    setHtmlIfChanged($('#ol-rhead'), headHtml(OLT_COLS, S.oltSort));
    const all = [...S.olts.values()];
    const F = S.oltList || { status: 'all', filter: '' };
    const q = F.filter.trim().toLowerCase();
    let list = all
      .filter((o) => !q || `${o.name} ${o.host} ${o.info?.model || ''} ${o.info?.vendor || ''}`.toLowerCase().includes(q))
      .filter((o) => F.status === 'all' || (F.status === 'up' ? o.status === 'up' : o.status === 'down'));
    if (S.oltSort) {
      const { k, dir } = S.oltSort;
      const val = (o) => {
        if (k === 'name') return (o.name || '').toLowerCase();
        if (o.status !== 'up') return null;
        if (k === 'cpu') return o.res?.cpu ?? null;
        if (k === 'mem') return o.res?.memPct ?? null;
        if (k === 'online') return o.summary?.online ?? null;
        if (k === 'offline') return o.summary?.offline ?? null;
        if (k === 'weak') return o.summary?.weak ?? null;
        if (k === 'worst') return o.summary?.worst?.rx ?? null;
        if (k === 'rx') return o.uplink?.rx ?? null;
        if (k === 'tx') return o.uplink?.tx ?? null;
        if (k === 'uptime') return o.info?.uptime ?? null;
        return null;
      };
      list.sort((a, b) => {
        const A = val(a), B = val(b);
        const ea = A === null || A === undefined || A === '', eb = B === null || B === undefined || B === '';
        if (ea || eb) return ea && eb ? a.name.localeCompare(b.name) : ea ? 1 : -1;
        return (typeof A === 'string' ? A.localeCompare(B) : A - B) * dir;
      });
    } else {
      list.sort((a, b) => (a.status === 'down' ? -1 : 0) - (b.status === 'down' ? -1 : 0) || a.name.localeCompare(b.name));
    }
    if (!all.length) {
      box.innerHTML = `<div class="empty-list"><h2>Belum ada OLT</h2><p class="muted">Tambahkan OLT C-Data Anda: cukup IP, port SNMP & community (read-only).</p>
        <button class="btn primary" onclick="document.getElementById('ol-add').click()">${ICON.plus}<span>Tambah OLT</span></button></div>`;
      lastHtml.delete(box);
      PG.put(box, null);
      return;
    }
    const pg = PG.slice('olts', list, 20);
    PG.on('olts', drawOltList);
    PG.put(box, pg);
    setRows(box, pg.rows
      .map((o) => {
        const sm = o.summary || {};
        const thr = o.thr || THR0;
        const on = o.status === 'up';
        const info = [[o.info?.vendor, o.info?.model].filter(Boolean).join(' '), o.host, o.info?.firmware].filter(Boolean).join(' · ');
        // OLT mati: jumlah ONU terakhir tidak ditampilkan seolah masih terpantau
        const online = on ? `<b>${fmtNum(sm.online)}</b> / ${fmtNum(sm.total)}` : o.status === 'down' && sm.total ? `<span class="t-bad" title="ONU tidak terpantau selama OLT offline">– / ${fmtNum(sm.total)}</span>` : dash;
        return `<a class="rrow ${o.status}" href="#/olt/${o.id}" data-id="${o.id}">${nameCell(o, info)}
          <div class="num" data-l="ONU online">${online}</div>
          <div class="num" data-l="Offline">${on ? `<span class="${sm.offline ? 't-bad' : 'muted'}">${fmtNum(sm.offline)}</span>` : dash}</div>
          <div class="num" data-l="Redaman buruk">${on ? `<span class="${sm.weak ? 't-bad' : 'muted'}">${fmtNum(sm.weak)}</span>${sm.warn ? ` <small class="t-warn">+${sm.warn} waspada</small>` : ''}` : dash}</div>
          <div class="num opt" data-l="Terburuk">${on && sm.worst ? `<span class="t-${rxCls(sm.worst.rx, thr)}" title="${esc(sm.worst.name)}">${fmtDbm(sm.worst.rx)}</span>` : dash}</div>
          <div class="bcell" data-l="CPU">${cbar(on ? o.res?.cpu : null)}</div>
          <div class="bcell" data-l="Memori">${cbar(on ? o.res?.memPct : null)}</div>
          <div class="num rx" data-l="Download">${on && o.uplink ? fmtBps(o.uplink.rx) : dash}</div>
          <div class="num tx" data-l="Upload">${on && o.uplink ? fmtBps(o.uplink.tx) : dash}</div>
          ${o.status === 'down' ? `<div class="num" data-l="Lama offline">${offFor(o.last_seen)}</div>` : `<div class="num" data-l="Uptime">${on ? fmtUptime(o.info?.uptime) : dash}</div>`}
        </a>`;
      })
      .join('') || '<div class="empty-list muted">Tidak ada OLT yang cocok.</div>');
  }

  /* ---------- detail OLT ---------- */
  async function renderOltDetail(id) {
    S.view = 'olt';
    if (S.olt.id !== id) { S.olt = { id, range: S.olt.range, filter: 'all', search: '', sort: null, tab: 'overview' }; PG.reset('onus'); PG.reset('oev'); }
    const ht = location.hash.split('/')[3];
    if (OLT_TABS.some((t) => t[0] === ht)) S.olt.tab = ht;
    $('#view').innerHTML = `<div class="page"><div class="card muted">Memuat OLT…</div></div>`;
    let d;
    try {
      d = await api('GET', `/api/olts/${id}`);
    } catch (e) {
      if (e.auth || S.view !== 'olt' || S.olt.id !== id) return;
      $('#view').innerHTML = '<div class="page"></div>';
      $('#view .page').append(errBox(e.message, () => renderOltDetail(id)));
      return;
    }
    if (S.view !== 'olt' || S.olt.id !== id) return;
    S.olts.set(id, d.state);
    S.oltCfg = d.config;
    const O = S.olt;
    $('#view').innerHTML = `
      <div class="page" id="o-page">
        <div class="card rbar with-tabs">
          <div class="rbar-ic" id="o-ic">${ICON.olt}</div>
          <div class="rbar-t">
            <div class="rbar-name"><h1 id="o-name"></h1></div>
            <div class="rbar-ip" title="Alamat SNMP OLT">${ICON.globe}<span class="mono" id="o-host"></span><span class="rbar-st" id="o-badge"></span></div>
          </div>
          <div class="dd" id="o-act">
            <button class="btn act-btn" id="o-act-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Aksi">${ICON.dots}<span class="act-lbl">Aksi</span>${ICON.caret}</button>
            <div class="dd-menu" role="menu" hidden>
              <button role="menuitem" id="o-edit">${ICON.edit}Edit OLT</button>
              <div class="dd-sep"></div>
              <button role="menuitem" class="danger" id="o-del">${ICON.trash}Hapus OLT</button>
            </div>
          </div>
          <div class="tabs" id="o-tabs">${OLT_TABS.map(([k, l, ic]) => `<button data-t="${k}" class="${O.tab === k ? 'on' : ''}">${ICON[ic]}<span>${l}</span></button>`).join('')}</div>
        </div>
        <div class="note-bar" id="o-note"></div>
        <div id="o-p-overview" class="tpanel">
        <div class="dgrid">
          <div class="kpis two" id="o-kpis"></div>
          <div class="card sys">
            <div class="card-head"><h2>Perangkat</h2><span class="muted small" id="o-model"></span></div>
            <div class="oports old-able" id="o-ports"></div>
            <div class="srows" id="o-rows"></div>
          </div>
        </div>
        <div class="traffic-row">
          <div class="card chart-card tchart">
            <div class="card-head"><h2>Trafik uplink</h2><span class="muted small hide-sm" id="o-up-sub"></span>${rangeSelect('o-range', OLT_RANGES, O.range)}</div>
            <div class="chart-box"><canvas id="oc-up"></canvas></div>
          </div>
          <div class="card tstats" id="o-tstats"></div>
        </div>
        <div class="chart-grid">
          <div class="card chart-card onu-chart">
            <div class="card-head">
              <h2 id="oc-onu-h">ONU</h2>
              <div class="seg" id="oc-onu-seg"><button type="button" data-v="onl">Online</button><button type="button" data-v="dist">Redaman</button></div>
            </div>
            <div class="chart-box" id="oc-onl-box"><canvas id="oc-onl"></canvas></div>
            <div class="chart-box" id="oc-dist-box" hidden><canvas id="oc-dist"></canvas></div>
            <div class="chart-foot"><div class="pstat" id="oc-onl-stat"></div><div class="pstat" id="oc-dist-stat" hidden></div></div>
          </div>
          <div class="card chart-card" id="oc-res-card" hidden>
            <div class="card-head"><h2>CPU & memori OLT</h2></div>
            <div class="chart-box"><canvas id="oc-res"></canvas></div>
            <div class="chart-foot"><div class="pstat" id="oc-res-stat"></div></div>
          </div>
        </div>
        <div class="card list-card">
          <div class="card-head"><h2>Riwayat kejadian</h2></div>
          <div id="o-events" class="evlist"><div class="empty-list muted">Memuat…</div></div>
        </div>
        </div>
        <div id="o-p-onu" class="tpanel">
        <div class="card list-card" id="o-onu-card">
          <div class="card-head list-head">
            <h2>${ICON.onu}<span id="o-onu-title">ONU</span> <span class="muted" id="o-onu-count"></span></h2>
            <button type="button" class="btn" id="o-export" title="Unduh daftar ONU sesuai filter sebagai CSV">${ICON.download}<span>Ekspor CSV</span></button>
            <div class="toolbar">
              <div class="seg" id="o-filter">
                ${[['all', 'Semua'], ['online', 'Online'], ['offline', 'Offline'], ['weak', 'Redaman buruk']].map(([k, l]) => `<button type="button" data-f="${k}" class="${O.filter === k ? 'on' : ''}">${l}<span class="cnt" data-c="${k}"></span></button>`).join('')}
              </div>
              <div class="find">
                <input type="search" id="o-search" class="search" placeholder="Cari nama / SN / model…" aria-label="Cari nama / SN / model…" value="${esc(O.search)}">
                ${sortSelect('o-sort', onuCols(O.tab), O.sort)}
              </div>
            </div>
          </div>
          <div class="rlist onus" id="o-onulist">
            <div class="rrow rhead" id="o-onuhead"></div>
            <div class="rbody old-able" id="o-onus"></div>
          </div>
        </div>
        </div>
      </div>`;
    $('#o-edit').onclick = async () => {
      try {
        const x = await api('GET', `/api/olts/${id}`);
        openRouterForm(x.config, 'olt');
      } catch (e) { toast(e.message, true); }
    };
    $('#o-del').onclick = () => confirmDelete(S.olts.get(id), 'olt');
    const dd = $('#o-act');
    const menu = $('.dd-menu', dd);
    const oBtn = $('#o-act-btn');
    const setOOpen = (o) => {
      menu.hidden = !o;
      dd.classList.toggle('open', o);
      oBtn.setAttribute('aria-expanded', String(o));
    };
    oBtn.onclick = (e) => { e.stopPropagation(); setOOpen(menu.hidden); };
    menu.addEventListener('click', () => setOOpen(false));
    const outside = (e) => {
      if (!dd.isConnected) return document.removeEventListener('click', outside);
      if (!dd.contains(e.target)) setOOpen(false);
    };
    document.addEventListener('click', outside);
    initPickers($('#view'));
    $('#o-range').onchange = (e) => {
      O.range = keepRange('olt', e.target.value);
      renderOltCharts();
    };
    $$('#o-filter button').forEach((b) => {
      b.onclick = () => {
        O.filter = b.dataset.f;
        PG.reset('onus');
        $$('#o-filter button').forEach((x) => x.classList.toggle('on', x === b));
        drawOnus();
      };
    });
    $('#o-search').oninput = (e) => { O.search = e.target.value; PG.reset('onus'); drawOnus(); };
    $('#o-export').onclick = () => exportOnusCsv();
    $('#o-onuhead').onclick = (e) => {
      const h = e.target.closest('[data-s]');
      if (!h) return;
      const k = h.dataset.s;
      O.sort = nextSort(O.sort, k, onuCols(O.tab));
      PG.reset('onus');
      drawOnus();
      $(`#o-onuhead [data-s="${k}"]`)?.focus({ preventScroll: true });
    };
    $('#o-sort').onchange = (e) => { O.sort = parseSort(e.target.value); PG.reset('onus'); drawOnus(); };
    $$('#o-tabs button').forEach((b) => (b.onclick = () => setOltTab(b.dataset.t)));
    setOltTab(O.tab, true);
    $('#o-onus').onclick = (e) => {
      const row = e.target.closest('[data-idx]');
      if (row) openOnu(id, Number(row.dataset.idx));
    };
    S.olt.evAt = 0;
    $$('#oc-onu-seg button').forEach((b) => (b.onclick = () => setOnuView(b.dataset.v)));
    setOnuView(S.olt.onuView || 'onl');
    updateOlt(d.state);
    renderOltCharts();
  }

  function updateOlt(o) {
    if (S.view !== 'olt' || S.olt.id !== o.id) return;
    const thr = o.thr || THR0;
    const sm = o.summary || {};
    const i = o.info || {};
    const live = o.status === 'up';
    const old = live ? '' : 'old';
    $('#o-page').classList.toggle('dev-off', !live);
    $('#o-name').textContent = o.name;
    if ($('#top-olt')) $('#top-olt').textContent = o.name;
    $('#o-ic').className = `rbar-ic ${o.status}`;
    const oSt = STATUS_TXT[o.status] || o.status;
    $('#o-badge').innerHTML = `<span class="st-pill ${o.status}" title="${oSt}" aria-label="${oSt}"><i class="st-dot"></i><span class="st-txt">${oSt}</span></span>`;
    $('#o-host').textContent = `${o.host}:${o.port}`;
    setHtmlIfChanged($('#o-note'), offNote(o, 'OLT'));
    $('#o-model').textContent = [i.vendor, i.model].filter(Boolean).join(' ') || 'Menunggu data OLT…';
    // kartu ringkasan
    const st = (lvl) => (live ? { bad: 'hot', warn: 'warnc' }[lvl] || '' : 'old');
    const lim = (v, w, b) => (!isNum(v) ? '' : v >= b ? 'bad' : v >= w ? 'warn' : '');
    const rs = o.res;
    const rxOn = (o.onus || []).filter((x) => x.status === 'online' && isNum(x.rx));
    const rxAvg = rxOn.length ? rxOn.reduce((t, x) => t + x.rx, 0) / rxOn.length : null;
    const u = o.uplink;
    const util = u?.speed && isNum(u.rx) ? (Math.max(u.rx, u.tx || 0) / (u.speed * 1e6)) * 100 : null;
    const speed = u?.speed ? (u.speed >= 1000 ? `${nf(u.speed / 1000, dec1(u.speed / 1000))} Gbps` : `${u.speed} Mbps`) : '';
    const causes = [sm.los && `LOS ${sm.los}`, sm.dyingGasp && `dying gasp ${sm.dyingGasp}`].filter(Boolean).join(' · ');
    const worst = sm.worst ? `terburuk ${esc(sm.worst.name)} <span class="${rxCls(sm.worst.rx, thr) === 'ok' ? '' : `t-${rxCls(sm.worst.rx, thr)}`}">${fmtDbm(sm.worst.rx)}</span>` : `≤ ${thr.onuRxBad} dBm`;
    setHtmlIfChanged($('#o-kpis'), [
      o.status === 'down' && sm.total
        ? kpi('hot', ICON.onu, 'ONU online', `–<i class="of">/${fmtNum(sm.total)}</i>`, `${fmtNum(sm.total)} ONU tidak terpantau`)
        : kpi(old, ICON.onu, 'ONU online', `${fmtNum(sm.online)}<i class="of">/${fmtNum(sm.total)}</i>`,
          sm.offline ? `<span class="${sm.los ? 't-bad' : 't-warn'}">${sm.offline} offline</span>${causes ? ` · ${causes}` : ''}` : sm.total ? 'semua online' : 'belum ada ONU'),
      kpi(old, ICON.updown, 'Trafik uplink', duo(u?.rx, u?.tx), u ? [esc(u.name), isNum(util) ? `terpakai ${nf(util, util < 1 ? 1 : 0)}%` : speed ? `kapasitas ${speed}` : ''].filter(Boolean).join(' · ') : live ? 'uplink belum terdeteksi' : 'tidak ada data'),
      kpi(st(rxCls(rxAvg, thr)), ICON.signal, 'Rata-rata redaman', big(fmtDbm(rxAvg)), rxOn.length ? `dari ${fmtNum(rxOn.length)} ONU yang terbaca` : ''),
      kpi(st(sm.weak ? 'bad' : ''), ICON.signal, 'Redaman buruk', fmtNum(sm.weak), worst),
      ...(rs ? [kpi(st(lim(rs.temp, 60, 70)), ICON.temp, 'Suhu OLT', fmtTemp(rs.temp), 'suhu perangkat OLT')] : []),
      kpi(st(tmpCls(sm.hottest?.temp, thr)), ICON.temp, 'Suhu ONU tertinggi', fmtTemp(sm.hottest?.temp), sm.hottest ? esc(sm.hottest.name) : ''),
      ...(rs ? [
        kpi(st(lim(rs.memPct, 80, 90)), ICON.mem, 'Memori OLT', fmtPct(rs.memPct), isNum(rs.memUsed) && isNum(rs.memTotal) ? `${fmtNum(rs.memUsed)} MB / ${fmtNum(rs.memTotal)} MB` : ''),
        kpi(st(lim(rs.cpu, 60, 80)), ICON.cpu, 'CPU OLT', fmtPct(rs.cpu), 'prosesor OLT'),
      ] : []),
    ].join(''));
    // port: di port PON arah turun ke pelanggan = Tx
    setHtmlIfChanged($('#o-ports'), (o.ports || [])
      .map((p) => `<div class="oport ${p.oper}"><span class="dot ${p.oper === 'up' ? 'up' : 'off'}"></span><b><span class="pn">${esc(p.name)}</span>${p.uplink ? '<span class="badge wan">UPLINK</span>' : p.pon ? '<span class="badge">PON</span>' : ''}</b>
        <span class="muted">${p.oper === 'up' ? (p.speed >= 1000 ? nf(p.speed / 1000, dec1(p.speed / 1000)) + 'G' : (p.speed || '?') + 'M') : 'down'}</span>
        <span class="ptr">${p.oper === 'up' ? `<i class="rx">↓ ${fmtBps(p.pon ? p.tx : p.rx)}</i><i class="tx">↑ ${fmtBps(p.pon ? p.rx : p.tx)}</i>` : ''}</span></div>`)
      .join('') || '<div class="muted small">Port belum terbaca</div>');
    const row = (l, v, o2) => `<div class="srow${o2 ? ' old-able' : ''}"><span>${l}</span><b>${v}</b></div>`;
    const sfp = (o.sfp || [])[0];
    setHtmlIfChanged($('#o-rows'), (o.status === 'down' ? row('Lama offline', offFor(o.last_seen)) : row('Uptime', fmtUptime(i.uptime), true))
      + row('Firmware', esc(i.firmware || '–')) + row('Serial', esc(i.serial || '–')) + row('Modul PON', sfp ? esc([sfp.cls, sfp.sn].filter(Boolean).join(' · ')) : '–'));
    upSub(o);
    S.oltState = o;
    if (Date.now() - (S.olt.evAt || 0) > 30000) {
      S.olt.evAt = Date.now();
      loadOltEvents();
    }
    drawOnus();
    setLiveTraffic('#o-tstats', o.uplink?.rx, o.uplink?.tx);
    drawDist(o);
  }

  const OLT_TABS = [['overview', 'Ringkasan', 'dash'], ['info', 'Info ONU', 'onu'], ['running', 'Status ONU', 'clock'], ['optical', 'Optik', 'signal']];

  function setOltTab(t, first) {
    const O = S.olt;
    O.tab = t;
    $$('#o-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    $('#o-p-overview').hidden = t !== 'overview';
    $('#o-p-onu').hidden = t === 'overview';
    if (t !== 'overview') {
      $('#o-onu-title').textContent = OLT_TABS.find((x) => x[0] === t)[1];
      $('#o-onulist').className = `rlist onus m-${t}`;
      if (O.sort && !onuCols(t).some((c) => c[0] === O.sort.k)) O.sort = null;
      $('#o-sort').innerHTML = sortOptions(onuCols(t), O.sort);
      drawOnus();
    } else if (!first) setTimeout(() => Object.values(S.charts).forEach((c) => c?.resize()), 0);
    if (!first) history.replaceState(null, '', `#/olt/${O.id}${t === 'overview' ? '' : '/' + t}`);
  }

  // waktu lokal "2026-12-14 16:50:00" (sama dengan format OLT)
  const fmtDT = (ts) => {
    if (!isNum(ts)) return '–';
    const d = new Date(ts * 1000);
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };
  const num2 = (v, d = 2) => (isNum(v) ? nf(v, d) : '–');
  let BLN = (window.I18N && window.I18N.months) || ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const dtHtml = (t) => {
    const m = String(t).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}(:\d{2})?)/);
    if (!m) return esc(t);
    const yr = Number(m[1]) !== new Date().getFullYear() ? ` ${m[1]}` : '';
    return `<span title="${esc(t)}">${Number(m[3])} ${BLN[Number(m[2]) - 1]}${yr} ${m[4]}</span>`;
  };

  function onuCols(tab) {
    const base = [['no', 'No', 'num', 1], ['name', 'ONU', '', 1], ['model', 'Model', '', 1], ['status', 'Status', '']];
    if (tab === 'running') return [...base, ['lastCause', 'Sebab terakhir', '', 1], ['lastDown', 'Waktu offline', 'num'], ['lastUp', 'Waktu online', 'num'], ['uptime', 'Lama online', 'num']];
    if (tab === 'optical') {
      return [...base, ['rx', 'Rx ONU (dBm)', 'num', 1], ['tx', 'Tx ONU (dBm)', 'num', 1], ['oltRx', 'Rx OLT (dBm)', 'num', 1], ['distance', 'Jarak (m)', 'num'],
        ['volt', 'Volt (V)', 'num'], ['bias', 'Bias (mA)', 'num'], ['temp', 'Suhu (°C)', 'num']];
    }
    return [...base, ['rx', 'Rx ONU (dBm)', 'num', 1], ['temp', 'Suhu (°C)', 'num'], ['down', 'Download', 'num'], ['up', 'Upload', 'num'], ['uptime', 'Uptime', 'num']];
  }

  function onuCell(k, x, o, tab) {
    const thr = o.thr || THR0;
    const on = x.status === 'online';
    const lastUp = on ? x.lastUp : null;
    const num = (label, html, cls = '') => `<div class="num ${cls}" data-l="${label}">${html}</div>`;
    switch (k) {
      case 'no':
        return `<div class="num onu-no">${x.no ?? dash}</div>`;
      case 'name':
        return `<div class="r-name"><span class="r-id"><b title="${esc(onuLabel(x))}">${esc(onuLabel(x))}</b><span class="sub mono">${esc(x.sn || '')}</span></span></div>`;
      case 'model':
        return `<div data-l="Model" title="${esc(x.model || '')}">${esc(x.model || '–')}</div>`;
      case 'status':
        return `<div class="c-status" data-l="Status">${on ? '<span class="badge up">Online</span>' : `<span class="badge down" title="${esc(causeTxt(x.lastCause))}">${esc(x.lastCause ? (x.lastCause === 'dying-gasp' ? 'Dying gasp' : x.lastCause) : 'Offline')}</span>`}</div>`;
      case 'rx':
        return num('Rx ONU (dBm)', on ? `<span class="t-${rxCls(x.rx, thr)}">${num2(x.rx)}</span>` : dash);
      case 'oltRx': // hanya informasi: sinyal lemah dinilai dari RX Power di ONU
        return num('Rx OLT (dBm)', on ? num2(x.oltRx) : dash);
      case 'temp':
        return num('Suhu (°C)', on ? `<span class="t-${tmpCls(x.temp, thr)}">${num2(x.temp, 1)}</span>` : dash);
      case 'tx':
        return num('Tx ONU (dBm)', on ? num2(x.tx) : dash);
      case 'volt':
        return num('Volt (V)', on ? num2(x.volt) : dash);
      case 'bias':
        return num('Bias (mA)', on ? num2(x.bias) : dash);
      case 'distance':
        return num('Jarak (m)', on && isNum(x.distance) ? fmtNum(x.distance) : dash);
      case 'down':
        return num('Download', on ? fmtBps(x.down) : dash, 'rx');
      case 'up':
        return num('Upload', on ? fmtBps(x.up) : dash, 'tx');
      case 'lastCause':
        return `<div data-l="Sebab terakhir">${x.lastCause ? `<span class="${/dying/i.test(x.lastCause) ? 't-warn' : /los/i.test(x.lastCause) ? 't-bad' : ''}">${esc(x.lastCause)}</span>` : dash}</div>`;
      case 'lastDown':
        return num('Waktu offline', x.lastDown ? dtHtml(x.lastDown) : dash);
      case 'lastUp':
        return num('Waktu online', lastUp ? dtHtml(fmtDT(lastUp)) : dash);
      case 'uptime':
        if (tab === 'running') return num('Lama online', on ? fmtUptime(x.uptime) : dash);
        return num(on ? 'Uptime' : 'Lama offline', on ? fmtUptime(x.uptime) : x.lastDown ? `<span class="t-bad" title="Offline sejak ${esc(x.lastDown)}">${fmtUptime(sinceText(x.lastDown))}</span>` : dash);
      default:
        return '<div></div>';
    }
  }

  function filteredOnus(o) {
    const O = S.olt;
    const thr = o.thr || THR0;
    const all = o.onus || [];
    const isWeak = (x) => x.status === 'online' && isNum(x.rx) && x.rx <= thr.onuRxBad; // sama dengan angka di kartu
    const f = O.search.trim().toLowerCase();
    let list = all.filter((x) => O.filter === 'all' || (O.filter === 'online' ? x.status === 'online' : O.filter === 'offline' ? x.status !== 'online' : isWeak(x)));
    if (f) list = list.filter((x) => `${x.name} ${x.sn} ${x.model} ${x.vendor} onu ${x.no} ${x.lastCause || ''}`.toLowerCase().includes(f));
    if (O.sort) {
      const k = O.sort.k;
      const val = (x) =>
        k === 'no' ? x.no ?? x.idx
        : k === 'name' ? onuLabel(x).toLowerCase()
        : k === 'model' ? x.model || ''
        : k === 'status' ? (x.status === 'online' ? 1 : 0)
        : k === 'lastCause' ? x.lastCause || ''
        : k === 'lastDown' ? x.lastDown || ''
        : k === 'lastUp' ? (x.status === 'online' ? x.lastUp : null)
        : x.status === 'online' ? x[k] : null;
      list = [...list].sort((a, b) => {
        const A = val(a), B = val(b);
        const ea = A === null || A === undefined || A === '', eb = B === null || B === undefined || B === '';
        if (ea || eb) return ea && eb ? 0 : ea ? 1 : -1;
        return (typeof A === 'string' ? A.localeCompare(B) : A - B) * O.sort.dir;
      });
    }
    return { all, list, isWeak };
  }

  function exportOnusCsv() {
    const o = S.oltState;
    if (!o) return;
    const { list } = filteredOnus(o);
    if (!list.length) return toast('Tidak ada data ONU untuk diekspor', true);
    const cell = (v) => {
      let s = v === null || v === undefined ? '' : String(v);
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; // cegah CSV formula injection di Excel
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const header = ['Port', 'No', 'Nama', 'SN', 'Vendor', 'Model', 'Status', 'Rx ONU (dBm)', 'Rx OLT (dBm)', 'Tx (dBm)', 'Suhu (C)', 'Jarak (m)', 'Sebab Terakhir', 'Waktu Offline', 'Download (bps)', 'Upload (bps)', 'Uptime (detik)'];
    const rows = [header, ...list.map((x) => [
      x.port || '', x.no ?? '', onuLabel(x), x.sn || '', x.vendor || '', x.model || '', x.status,
      isNum(x.rx) ? x.rx.toFixed(2) : '', isNum(x.oltRx) ? x.oltRx.toFixed(2) : '', isNum(x.tx) ? x.tx.toFixed(2) : '',
      isNum(x.temp) ? x.temp.toFixed(1) : '', isNum(x.distance) ? x.distance : '',
      x.lastCause || '', x.lastDown || '',
      isNum(x.down) ? Math.round(x.down) : '', isNum(x.up) ? Math.round(x.up) : '', isNum(x.uptime) ? x.uptime : '',
    ])];
    const csv = '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    const slug = (o.name || 'olt').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const d = new Date();
    const stamp = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    a.href = URL.createObjectURL(blob);
    a.download = `onu-${slug}-${S.olt.filter || 'all'}-${stamp}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    toast(`${fmtNum(list.length)} ONU diekspor ke CSV`);
  }

  function drawOnus() {
    const o = S.oltState;
    const box = $('#o-onus');
    if (!o || !box || $('#o-p-onu').hidden) return;
    const O = S.olt;
    const tab = O.tab;
    const cols = onuCols(tab);
    const { all, list, isWeak } = filteredOnus(o);
    const counts = { all: all.length, online: all.filter((x) => x.status === 'online').length, offline: all.filter((x) => x.status !== 'online').length, weak: all.filter(isWeak).length };
    $$('#o-filter .cnt').forEach((c) => (c.textContent = counts[c.dataset.c] ? ` ${counts[c.dataset.c]}` : ''));
    setHtmlIfChanged($('#o-onuhead'), headHtml(cols, O.sort));
    $('#o-onu-count').textContent = `(${all.length})`;
    const pg = PG.slice('onus', list, 50);
    PG.on('onus', drawOnus);
    PG.put(box, pg);
    setRows(box, pg.rows
      .map((x) => `<div class="rrow ${x.status === 'online' ? 'up' : 'down'}" data-idx="${x.idx}" role="button" tabindex="0">${cols.map(([k]) => onuCell(k, x, o, tab)).join('')}</div>`)
      .join('') || `<div class="empty-list muted">${all.length ? 'Tidak ada ONU yang cocok.' : 'Belum ada data ONU.'}</div>`);
  }

  function drawDist(o) {
    const thr = o.thr || THR0;
    const on = (o.onus || []).filter((x) => x.status === 'online' && isNum(x.rx));
    const bins = [
      ['> -20', (v) => v > -20, '--ok-dot'],
      ['-20 s/d -23', (v) => v <= -20 && v > -23, '--ok-dot'],
      [`-23 s/d ${thr.onuRxWarn}`, (v) => v <= -23 && v > thr.onuRxWarn, '--accent'],
      [`${thr.onuRxWarn} s/d ${thr.onuRxBad}`, (v) => v <= thr.onuRxWarn && v > thr.onuRxBad, '--warn-dot'],
      [`≤ ${thr.onuRxBad}`, (v) => v <= thr.onuRxBad, '--bad-dot'],
    ];
    const data = bins.map(([, fn]) => on.filter((x) => fn(x.rx)).length);
    const canvas = document.getElementById('oc-dist');
    if (!canvas) return;
    const colors = bins.map((b) => cssVar(b[2]));
    const avg = on.length ? on.reduce((a, x) => a + x.rx, 0) / on.length : null;
    statBox('oc-dist-stat', on.length ? [['Rata-rata', fmtDbm(avg)], ['Baik', fmtNum(data[0] + data[1] + data[2]), 'ok'], ['Waspada', fmtNum(data[3]), data[3] ? 'warn' : ''], ['Buruk', fmtNum(data[4]), data[4] ? 'bad' : '']] : []);
    const ch = S.charts.odist;
    if (ch) {
      ch.data.datasets[0].data = data;
      ch.data.labels = bins.map((b) => b[0]);
      ch.update('none');
      return;
    }
    const muted = cssVar('--muted');
    S.charts.odist = new Chart(canvas, {
      type: 'bar',
      data: { labels: bins.map((b) => b[0]), datasets: [{ label: 'ONU', data, backgroundColor: colors.map((c) => c + 'cc'), borderRadius: 4, maxBarThickness: 46 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: (c) => `Rx ${c[0].label} dBm`, label: (c) => `${c.parsed.y} ONU` } } },
        scales: {
          x: { ticks: { color: muted, font: { size: 11 } }, grid: { display: false }, title: { display: true, text: 'Rx ONU (dBm)', color: muted, font: { size: 11 } } },
          y: { beginAtZero: true, ticks: { color: muted, precision: 0, font: { size: 11 } }, grid: { color: cssVar('--line') } },
        },
      },
    });
  }

  async function renderOltCharts(live) {
    const O = S.olt;
    const range = O.range;
    const id = O.id;
    if (!live) {
      for (const k of ['oup', 'oonl', 'ores', 'odist']) { S.charts[k]?.destroy(); delete S.charts[k]; }
      if (S.oltState?.id === id) drawDist(S.oltState); // warnanya ikut tema
      scheduleCharts(range, () => {
        if (S.view === 'olt' && S.olt.id === id && S.olt.range === range) renderOltCharts(true);
        else clearInterval(chartTimer);
      });
    }
    if (!live) setChartLoading(['oc-up', 'oc-onl', 'oc-res'], true);
    let h;
    try {
      if (range === 'rt') {
        const rt = await api('GET', `/api/olts/${id}/realtime`);
        h = { bucket: rt.bucket, since: null, rows: rt.rows };
      } else h = await api('GET', `/api/olts/${id}/history?range=${range}`);
    } catch (e) {
      if (!live) chartFail(['oc-up', 'oc-onl']);
      return;
    } finally {
      if (!live) setChartLoading(['oc-up', 'oc-onl', 'oc-res'], false);
    }
    if (S.view !== 'olt' || S.olt.id !== id || S.olt.range !== range) return;
    const rows = fillTimeline(h);
    const labels = rows.map((x) => axisLabel(x.t, range));
    const o = S.olts.get(id);
    upSub(o);
    setChart('oup', 'oc-up', labels, trafficSets(rows), fmtBps, { wide: true });
    trafficTable('#o-tstats', rows, h.bucket, range, o?.uplink, o?.uplink?.name || '');
    const hasRes = !!o?.res;
    $('#oc-res-card').hidden = !hasRes;
    $('.onu-chart')?.classList.toggle('solo', !hasRes);
    if (hasRes) resTempChart('ores', 'oc-res', labels, rows, 'Memori');
    if (range === 'rt' && rows.some((x) => isNum(x.online))) onlChart(rows, labels);
    else if (range === 'rt') {
      // data realtime lama belum punya jumlah ONU -> pakai riwayat 1 jam
      const hh = await api('GET', `/api/olts/${id}/history?range=1h`).catch(() => null);
      if (!hh || S.view !== 'olt') return;
      const r2 = fillTimeline(hh);
      onlChart(r2, r2.map((x) => axisLabel(x.t, '1h')));
    } else onlChart(rows, labels);
  }

  /** OLT memperbarui counter trafiknya tiap belasan-puluhan detik; ditulis supaya grafik yang "bertangga" bisa dipahami */
  function upSub(o) {
    const el = $('#o-up-sub');
    if (el) el.textContent = o?.counterRefresh ? `counter OLT diperbarui ±${o.counterRefresh} detik` : '';
  }

  const ONU_VIEW_TXT = { onl: 'ONU online', dist: 'Sebaran redaman' };
  function setOnuView(v) {
    S.olt.onuView = v;
    $$('#oc-onu-seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    $('#oc-onu-h').textContent = ONU_VIEW_TXT[v];
    $('#oc-onl-box').hidden = $('#oc-onl-stat').hidden = v !== 'onl';
    $('#oc-dist-box').hidden = $('#oc-dist-stat').hidden = v !== 'dist';
    setTimeout(() => { S.charts.oonl?.resize(); S.charts.odist?.resize(); }, 0);
  }

  function onlChart(rows, labels) {
    setChart('oonl', 'oc-onl', labels, [ds('Online', rows.map((x) => x.online), '--ok-dot'), ds('Total', rows.map((x) => x.total), '--muted')], (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–'), { y: { ticks: { precision: 0 } } });
    onlStat('oc-onl-stat', rows, S.olts.get(S.olt.id)?.status === 'up');
  }
  function onlStat(id, rows, live) {
    const on = rows.map((x) => x.online).filter(isNum);
    const lo = Math.min(...on), hi = Math.max(...on);
    statBox(id, on.length ? [['Sekarang', live ? fmtNum(on[on.length - 1]) : '–'], ['Terendah', fmtNum(lo), lo < hi ? 'warn' : ''], ['Tertinggi', fmtNum(hi)]] : []);
  }

  async function loadOltEvents() {
    const id = S.olt.id;
    const box = $('#o-events');
    if (!box) return;
    PG.on('oev', loadOltEvents);
    try {
      const per = 10, p = PG.page.oev || 1;
      const res = await api('GET', `/api/olts/${id}/events?limit=${per}&offset=${(p - 1) * per}&paged=1`);
      if (S.view !== 'olt' || S.olt.id !== id) return;
      const pg = PG.info('oev', res.total, per);
      if (pg.p !== p) return loadOltEvents();
      const rows = res.rows;
      PG.put(box, pg);
      setHtmlIfChanged(box, rows.map(evRow).join('') || '<div class="empty-list muted">Belum ada kejadian tercatat. Kejadian dicatat saat OLT atau ONU putus dan tersambung kembali.</div>');
    } catch (_) {}
  }
  /** kejadian OLT & ONU: baris tanpa nomor ONU = kejadian OLT itu sendiri */
  const evRow = (e, i, rows) => {
    if (e.type === 'olt_down') return evLine('down', e.ts, 'OLT offline', esc(T(e.cause || '')));
    if (e.type === 'olt_up') return evLine('up', e.ts, 'OLT online kembali', downFor(rows, i, 'olt_down'));
    const name = esc(e.name || `ONU ${e.idx}`);
    if (e.type === 'online') return evLine('up', e.ts, name, `<span>Tersambung kembali</span> ${downFor(rows, i, 'offline')}`);
    return evLine(/dying/i.test(e.cause || '') ? 'warn' : 'down', e.ts, name, `Putus · ${esc(causeTxt(e.cause))}`);
  };

  /* ---------- detail ONU (modal) ---------- */
  /** bagian atas modal ONU; digambar ulang setiap ada data baru dari OLT */
  function drawOnuModal() {
    const M = S.onuModal;
    const o = M && S.olts.get(M.oltId);
    const x = o?.onus?.find((u) => u.idx === M.idx);
    if (!x || !$('#onu-title')) return;
    const thr = o.thr || THR0;
    const on = x.status === 'online';
    const blind = o.status !== 'up'; // OLT mati: angka di bawah adalah data terakhir
    const kv = (l, v, cls = '') => `<div class="kv"><span>${l}</span><b class="${cls}">${v}</b></div>`;
    const model = kv('Model', esc([x.vendor, x.model].filter(Boolean).join(' ') || '–')) + kv('Versi HW / SW', esc([x.hw, x.sw].filter(Boolean).join(' / ') || '–'));
    setHtmlIfChanged($('#onu-title'), `<div class="rbar-ic ${blind ? '' : on ? 'up' : 'down'}">${ICON.onu}</div>
          <div><h2>${esc(onuLabel(x))} <span class="badge ${blind ? '' : on ? 'up' : 'down'}">${blind ? 'Tidak terpantau' : on ? 'Online' : 'Offline'}</span></h2>
            <div class="muted small">${[x.port && esc(x.port), isNum(x.no) && `ONU ${x.no}`, x.sn && `<span class="mono">${esc(x.sn)}</span>`].filter(Boolean).join(' · ')}</div></div>`);
    setHtmlIfChanged($('#onu-now'), `${blind ? `<div class="note-bar">${ICON.alert}<span><b>OLT offline.</b> <span>Angka di bawah adalah data terakhir sebelum offline.</span></span></div>` : ''}
<div class="kvs${blind ? ' old' : ''}">
          ${on
            ? `${kv('Rx ONU', fmtDbm(x.rx), 't-' + rxCls(x.rx, thr))}${kv('Rx di OLT', fmtDbm(x.oltRx))}${kv('Tx ONU', fmtDbm(x.tx))}
          ${kv('Suhu', fmtTemp(x.temp), 't-' + tmpCls(x.temp, thr))}${kv('Tegangan', isNum(x.volt) ? `${nf(x.volt, 2)} V` : '–')}${kv('Bias', isNum(x.bias) ? `${nf(x.bias, 2)} mA` : '–')}
          ${kv('Download saat ini', fmtBps(x.down), 'rx')}${kv('Upload saat ini', fmtBps(x.up), 'tx')}${kv('Online selama', fmtUptime(x.uptime))}
          ${model}${kv('Sebab offline terakhir', esc(causeTxt(x.lastCause)))}`
            : `${kv('Offline selama', x.lastDown ? fmtUptime(sinceText(x.lastDown)) : '–', 't-bad')}${kv('Sejak', x.lastDown ? dtHtml(x.lastDown) : '–')}${kv('Sebab offline', esc(causeTxt(x.lastCause)), x.lastCause ? 't-bad' : '')}
          ${model}${kv('Jarak terakhir', isNum(x.distance) ? fmtNum(x.distance) + ' m' : '–')}`}
        </div>`);
  }

  function openOnu(oltId, idx, range = rangeOf('onu', ONU_RANGES, '24h')) {
    if (S.onuOpen !== `${oltId}:${idx}`) { S.onuOpen = `${oltId}:${idx}`; PG.reset('onuev'); }
    if (!S.olts.get(oltId)?.onus?.some((u) => u.idx === idx)) return;
    $('#modal-root').innerHTML = `
      <div class="modal-bg"><div class="modal onu-modal">
        <div class="onu-head"><div id="onu-title"></div><button type="button" class="btn icon" id="onu-x" title="Tutup" aria-label="Tutup">✕</button></div>
        <div id="onu-now"></div>
        <div class="onu-range"><span class="muted small">Riwayat & pemakaian</span><div class="seg" id="onu-range">${ONU_RANGES.map(([k, l]) => `<button type="button" data-r="${k}" class="${k === range ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="kvs" id="onu-usage"></div>
        <div class="onu-charts">
          <div><h3>Redaman <small class="muted">(tiap 5 menit)</small></h3><div class="chart-box sm"><canvas id="onu-c-opt"></canvas></div></div>
          <div><h3>Trafik</h3><div class="chart-box sm"><canvas id="onu-c-tr"></canvas></div></div>
        </div>
        <h3>Kejadian</h3>
        <div class="evlist sm" id="onu-ev"><div class="empty-list muted">Memuat…</div></div>
      </div></div>`;
    S.onuModal = { oltId, idx };
    drawOnuModal();
    $('#onu-x').onclick = closeModal;
    $$('#onu-range button').forEach((b) => (b.onclick = () => {
      const back = S.lastFocus;
      S.lastFocus = null;
      closeModal();
      openOnu(oltId, idx, keepRange('onu', b.dataset.r));
      S.lastFocus = back;
      $(`#onu-range [data-r="${b.dataset.r}"]`)?.focus();
    }));
    (async () => {
      try {
        const [h, ev] = await Promise.all([api('GET', `/api/olts/${oltId}/onus/${idx}/history?range=${range}`), api('GET', `/api/olts/${oltId}/events?idx=${idx}&limit=200`)]);
        if (!$('#onu-c-opt')) return;
        const opt = fillTimeline({ bucket: h.opticBucket, since: h.since, rows: h.optics });
        setChart('onuopt', 'onu-c-opt', opt.map((r) => axisLabel(r.t, range)),
          [ds('Rx ONU', opt.map((r) => r.rx), '--accent'), ds('Rx di OLT', opt.map((r) => r.olt_rx), '--c4')],
          (v) => (isNum(v) ? nf(v, dec1(v)) : '–'), { y: { beginAtZero: false }, emptyText: 'Belum ada data redaman pada rentang ini (tersimpan tiap 5 menit, hanya saat ONU online)' });
        const tr = fillTimeline({ bucket: h.bucket, since: h.since, rows: h.traffic });
        setChart('onutr', 'onu-c-tr', tr.map((r) => axisLabel(r.t, range)), trafficSets(tr), fmtBps, { emptyText: 'Belum ada data trafik pada rentang ini (tersimpan tiap 1 menit, hanya saat ONU online)' });
        // total pemakaian pada rentang = jumlah (rata-rata bps × lama bucket) / 8
        const tot = (k) => h.traffic.reduce((a, r) => a + (isNum(r[k]) ? (r[k] * h.bucket) / 8 : 0), 0);
        const RT = { '24h': '24 jam', '7d': '7 hari', '30d': '30 hari' };
        $('#onu-usage').innerHTML = h.traffic.length
          ? `<div class="kv"><span>Total download ${RT[range]}</span><b class="rx">${fmtBytes(tot('rx'))}</b></div><div class="kv"><span>Total upload ${RT[range]}</span><b class="tx">${fmtBytes(tot('tx'))}</b></div><div class="kv"><span>Total ${RT[range]}</span><b>${fmtBytes(tot('rx') + tot('tx'))}</b></div>`
          : '';
        const drawEv = () => {
          const el = $('#onu-ev');
          if (!el) return;
          const pg = PG.slice('onuev', ev, 8);
          el.innerHTML = ev.length ? pg.rows.map((e) => evRow(e, ev.indexOf(e), ev)).join('') : '<div class="empty-list muted">Belum ada kejadian untuk ONU ini.</div>';
          PG.put(el, pg);
        };
        PG.on('onuev', drawEv);
        drawEv();
      } catch (_) {}
    })();
  }

  /* ================= pengaturan interface per router ================= */
  function openInterfaceSettings(id) {
    const r = S.routers.get(id);
    if (!r) return;
    const ifs = r.interfaces.filter((f) => f.type !== 24 && f.name !== 'lo').sort((a, b) => a.name.localeCompare(b.name));
    const wanMode = r.wan?.mode === 'manual' ? 'manual' : 'auto';
    const curWan = r.interfaces.find((f) => f.is_uplink);
    const wanSel = wanMode === 'auto' ? 'auto' : String(curWan?.id ?? 'auto');
    const userMon = (f) => f.monitored && !f.auto_mon; // dicentang pengguna
    $('#modal-root').innerHTML = `
      <div class="modal-bg"><form class="modal" id="ifs-form" style="max-width:620px">
        <div><h2>Atur interface · ${esc(r.name)}</h2>
          <div class="muted small">Pilih interface yang ingin dipantau trafiknya. WAN selalu ikut dipantau.</div></div>
        <label class="field">Interface WAN
          <select name="wan" id="ifs-wan">
            <option value="auto" ${wanSel === 'auto' ? 'selected' : ''}>Otomatis (0.0.0.0/0${wanMode === 'auto' && curWan ? ` · ${esc(curWan.name)}` : ''})</option>
            ${ifs.map((f) => `<option value="${f.id}" ${wanSel === String(f.id) ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}
          </select>
          <span class="hint">Otomatis: bila WAN pindah (mis. ether2 → ether1), WAN ikut pindah dan langsung dipantau.</span>
        </label>
        <div class="ifs-body">
          <div class="ifs-head"><b>Interface dipantau</b>
            <span class="ifs-tools"><a href="#" id="ifs-all">Pilih semua</a> · <a href="#" id="ifs-none">Kosongkan</a></span></div>
          <input class="search" id="ifs-q" placeholder="Cari interface…">
          <div class="ifs-list" id="ifs-list">
            ${ifs.map((f) => `<label class="ifs-item" data-name="${esc(f.name.toLowerCase())}">
                <input type="checkbox" name="mon" value="${f.id}" ${userMon(f) ? 'checked' : ''}>
                <span class="ifs-meta"><span class="nm">${esc(f.name)}</span><span class="muted small if-type">${IFTYPE[f.type] || ''}</span></span>
                <span class="wan-tag" data-wan-tag="${f.id}"></span>
                <span class="st ${f.oper === 1 ? 'up' : f.oper === 2 ? 'down' : ''}">${f.oper === 1 ? 'up' : f.oper === 2 ? 'down' : '–'}</span>
              </label>`).join('') || '<div class="muted">Belum ada interface terdeteksi.</div>'}
          </div>
        </div>
        <div class="foot">
          <button type="button" class="btn" id="ifs-cancel">Batal</button>
          <button type="submit" class="btn primary">Simpan</button>
        </div>
      </form></div>`;
    const f = $('#ifs-form');
    const syncWan = () => {
      const v = f.wan.value;
      const wanId = v === 'auto' ? (wanMode === 'auto' ? curWan?.id : null) : Number(v);
      $$('[data-wan-tag]', f).forEach((el) => {
        const isW = Number(el.dataset.wanTag) === wanId;
        el.innerHTML = isW ? '<span class="badge wan" title="WAN · otomatis dipantau">WAN</span>' : '';
        const cb = el.parentElement.querySelector('input');
        cb.disabled = isW;
        if (isW) cb.checked = true;
        else if (cb.dataset.forced) { cb.checked = false; }
        cb.dataset.forced = isW ? '1' : '';
      });
    };
    f.wan.onchange = syncWan;
    syncWan();
    $('#ifs-q').oninput = (e) => {
      const q = e.target.value.toLowerCase();
      $$('.ifs-item', f).forEach((el) => (el.style.display = el.dataset.name.includes(q) ? '' : 'none'));
    };
    $('#ifs-all').onclick = (e) => { e.preventDefault(); $$('input[name=mon]', f).forEach((c) => { if (c.closest('.ifs-item').style.display !== 'none') c.checked = true; }); };
    $('#ifs-none').onclick = (e) => { e.preventDefault(); $$('input[name=mon]:not(:disabled)', f).forEach((c) => (c.checked = false)); };
    const close = closeModal;
    $('#ifs-cancel').onclick = close;
    guardForm(f);
    f.onsubmit = async (e) => {
      e.preventDefault();
      const monitored = $$('input[name=mon]', f).filter((c) => c.checked && !c.dataset.forced).map((c) => Number(c.value));
      try {
        await api('PUT', `/api/routers/${id}/interfaces`, { monitored, wan: f.wan.value });
        close();
        toast('Pengaturan interface disimpan');
      } catch (err) { toast(err.message, true); }
    };
  }

  /* ================= form router ================= */
  /** Alamat & port SNMP dalam satu kolom: "10.10.0.2" (port 161) atau "10.10.0.2:1161"; IPv6 berport ditulis "[fd00::1]:1161" */
  function joinAddr(host, port, def = 161) {
    if (!host) return '';
    if (!port || Number(port) === def) return host;
    return host.includes(':') ? `[${host}]:${port}` : `${host}:${port}`;
  }
  function splitAddr(text, def = 161) {
    const t = String(text).replace(/\s+/g, '').replace(/^[a-z]+:\/\//i, '').replace(/\/.*$/, '');
    const v6 = t.match(/^\[([^\]]+)\](?::(.*))?$/);
    if (!v6 && t.split(':').length > 2) return { host: t, port: def }; // IPv6 tanpa port
    const [host, port] = v6 ? [v6[1], v6[2]] : t.split(':');
    if (!host) throw new Error('Isi IP perangkat');
    if (port === undefined) return { host, port: def };
    if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) throw new Error('Port tidak valid. Contoh penulisan: 203.0.113.10:1161');
    return { host, port: Number(port) };
  }
  function openRouterForm(cfg, kind = 'router') {
    const edit = !!cfg;
    const K = kind === 'olt'
      ? { t: 'OLT', api: '/api/olts', path: '#/olt/', ip: 'IP OLT', namePh: 'Kosongkan = otomatis dari nama/model OLT', comm: 'public' }
      : { t: 'router', api: '/api/routers', path: '#/router/', ip: 'IP router', namePh: 'Kosongkan = otomatis dari identity router', comm: 'public (bawaan RouterOS)' };
    cfg = cfg || { port: 161, snmp_version: '2c', v3_level: 'authPriv', v3_auth_proto: 'sha', v3_priv_proto: 'aes', enabled: true };
    const ph = (has) => (edit && has ? 'placeholder="(tidak diubah)"' : '');
    const opt = (v, cur, l) => `<option value="${v}" ${String(cur) === v ? 'selected' : ''}>${l}</option>`;
    $('#modal-root').innerHTML = `
      <div class="modal-bg"><form class="modal" id="rf" autocomplete="off">
        <h2>${edit ? 'Edit' : 'Tambah'} ${K.t}</h2>
        <div class="form-grid">
          <label class="field full">${K.ip}<input name="host" required value="${esc(joinAddr(cfg.host, cfg.port))}" placeholder="203.0.113.10 atau 203.0.113.10:1161" autocapitalize="off" spellcheck="false" autofocus></label>
          <div class="hint full addr-hint">Port SNMP bawaan 161. Bila berbeda, tulis di belakang IP.</div>
          <label class="field full">Nama (opsional)<input name="name" value="${esc(cfg.name || '')}" placeholder="${K.namePh}"></label>
          <label class="check full"><input type="checkbox" name="enabled" ${cfg.enabled ? 'checked' : ''}> Aktifkan polling</label>
        </div>
        <details ${cfg.snmp_version === '3' || (kind !== 'olt' && ((cfg.ping_mode && cfg.ping_mode !== 'auto') || cfg.ping_host)) ? 'open' : ''}>
          <summary class="muted" style="cursor:pointer;font-size:12.5px">${kind === 'olt' ? 'Pengaturan lanjutan (community / SNMP v3)' : 'Pengaturan lanjutan (community / SNMP v3 / ping)'}</summary>
          <div class="form-grid" style="margin-top:12px">
            <label class="field full">Versi SNMP<select name="snmp_version">${opt('2c', cfg.snmp_version, 'v2c (community)')}${opt('3', cfg.snmp_version, 'v3 (user + password)')}</select></label>
            <label class="field full v2">Community<input name="community" ${edit && cfg.has_community ? 'placeholder="(tidak diubah)"' : `placeholder="${K.comm}"`}></label>
            <label class="field v3">Username (nama community v3)<input name="v3_user" value="${esc(cfg.v3_user || '')}"></label>
            <label class="field v3">Security level<select name="v3_level">
              ${opt('authPriv', cfg.v3_level, 'authPriv (private)')}${opt('authNoPriv', cfg.v3_level, 'authNoPriv (authorized)')}${opt('noAuthNoPriv', cfg.v3_level, 'noAuthNoPriv')}</select></label>
            <label class="field v3 auth">Auth protocol<select name="v3_auth_proto">${opt('sha', cfg.v3_auth_proto, 'SHA1')}${opt('md5', cfg.v3_auth_proto, 'MD5')}</select></label>
            <label class="field v3 auth">Auth password<input name="v3_auth_key" type="password" ${ph(cfg.has_auth_key)}></label>
            <label class="field v3 priv">Privacy protocol<select name="v3_priv_proto">${opt('aes', cfg.v3_priv_proto, 'AES')}${opt('des', cfg.v3_priv_proto, 'DES')}</select></label>
            <label class="field v3 priv">Privacy password<input name="v3_priv_key" type="password" ${ph(cfg.has_priv_key)}></label>
            ${kind === 'olt' ? '' : `<label class="field">Cara ping<select name="ping_mode">${opt('auto', cfg.ping_mode || 'auto', 'Otomatis')}${opt('icmp', cfg.ping_mode, 'ICMP (ping biasa)')}${opt('snmp', cfg.ping_mode, 'SNMP (lewat port SNMP)')}${opt('off', cfg.ping_mode, 'Nonaktif')}</select></label>
            <label class="field">Alamat ping (opsional)<input name="ping_host" value="${esc(cfg.ping_host || '')}" placeholder="kosongkan = alamat router"></label>
            <div class="hint full">Otomatis: router dengan port SNMP selain 161 (diteruskan lewat server VPN/NAT) di-ping lewat SNMP, karena ICMP ke alamat itu hanya sampai server VPN, bukan ke MikroTik. Isi <b>Alamat ping</b> bila MikroTik bisa di-ping langsung dari server di alamat lain (mis. IP VPN-nya).</div>`}
          </div>
        </details>
        <div id="rf-test"></div>
        <div class="foot">
          <button type="button" class="btn left" id="rf-test-btn">Tes koneksi</button>
          <button type="button" class="btn" id="rf-cancel">Batal</button>
          <button type="submit" class="btn primary">${edit ? 'Simpan' : 'Tambah'}</button>
        </div>
      </form></div>`;
    const f = $('#rf');
    const sync = () => {
      const v3 = f.snmp_version.value === '3';
      const lvl = f.v3_level.value;
      $$('.v2', f).forEach((e) => (e.style.display = v3 ? 'none' : ''));
      $$('.v3', f).forEach((e) => (e.style.display = v3 ? '' : 'none'));
      if (v3) {
        $$('.auth', f).forEach((e) => (e.style.display = lvl === 'noAuthNoPriv' ? 'none' : ''));
        $$('.priv', f).forEach((e) => (e.style.display = lvl === 'authPriv' ? '' : 'none'));
      }
    };
    f.snmp_version.onchange = sync;
    f.v3_level.onchange = sync;
    sync();
    const close = closeModal;
    $('#rf-cancel').onclick = close;
    guardForm(f);
    const body = () => {
      const o = Object.fromEntries(new FormData(f).entries());
      Object.assign(o, splitAddr(o.host));
      o.enabled = f.enabled.checked;
      if (edit) o.id = cfg.id;
      return o;
    };
    $('#rf-test-btn').onclick = async (e) => {
      const btn = e.target;
      btn.disabled = true;
      btn.textContent = 'Mengetes…';
      const box = $('#rf-test');
      try {
        const r = await api('POST', `${K.api}/test`, body());
        if (kind === 'olt') {
          box.innerHTML = `<div class="test-result ok"><b>✔ Terhubung</b> — ${esc(r.info.vendor || '')} ${esc(r.info.model || '')} · firmware ${esc(r.info.firmware || '?')}<br>
            ${fmtNum(r.onus)} ONU (${fmtNum(r.online)} online) · ${fmtNum(r.ports)} port · uptime ${fmtUptime(r.info.uptime)}</div>`;
          return;
        }
        const res = r.resource || {};
        const h = r.health || {};
        box.innerHTML = `<div class="test-result ok"><b>✔ Terhubung</b> — ${esc(r.info.sys_name || '')} · ${esc(r.info.board || '')} · RouterOS ${esc(r.info.ros_version || '?')}<br>
          CPU ${fmtPct(res.cpu)} · RAM ${fmtBytes(res.memUsed)}/${fmtBytes(res.memTotal)} · Uptime ${fmtUptime(res.uptime)} · Suhu ${fmtTemp(h.temperature ?? h.cpuTemperature)}<br>
          ${r.interfaces} interface · PPPoE ${fmtNum(r.counts.pppoe)} (${SRC_TXT[r.counts.pppoeSource] || '-'}) · Hotspot ${fmtNum(r.counts.hotspot)} (${SRC_TXT[r.counts.hotspotSource] || '-'})</div>`;
      } catch (err) {
        box.innerHTML = `<div class="test-result bad">✖ ${esc(err.message)}</div>`;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Tes koneksi';
      }
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const btn = $('button[type=submit]', f);
      btn.disabled = true;
      try {
        if (edit) {
          await api('PUT', `${K.api}/${cfg.id}`, body());
          toast(`${K.t === 'OLT' ? 'OLT' : 'Router'} disimpan`);
        } else {
          const r = await api('POST', K.api, body());
          toast(`${K.t === 'OLT' ? 'OLT' : 'Router'} ditambahkan`);
          location.hash = `${K.path}${r.id}`;
        }
        close();
      } catch (err) {
        $('#rf-test').innerHTML = `<div class="test-result bad">✖ ${esc(err.message)}</div>`;
      } finally {
        btn.disabled = false;
      }
    };
  }

  function confirmDelete(r, kind = 'router') {
    if (!r) return;
    const olt = kind === 'olt';
    $('#modal-root').innerHTML = `
      <div class="modal-bg"><div class="modal" style="max-width:420px">
        <h2>Hapus ${olt ? 'OLT' : 'router'}?</h2>
        <p>${olt ? 'OLT' : 'Router'} <b>${esc(r.name)}</b> beserta <b>semua data riwayat</b> (${olt ? 'ONU, redaman, trafik, kejadian' : 'trafik, resource, user'}) akan dihapus permanen.</p>
        <div class="foot"><button class="btn" id="cd-no">Batal</button><button class="btn danger solid" id="cd-yes">Hapus</button></div>
      </div></div>`;
    $('#cd-no').onclick = closeModal;
    $('#cd-yes').onclick = async () => {
      try {
        await api('DELETE', `${olt ? '/api/olts' : '/api/routers'}/${r.id}`);
        closeModal();
        toast(`${olt ? 'OLT' : 'Router'} dihapus`);
        (olt ? S.olts : S.routers).delete(r.id);
        location.hash = olt ? '#/olts' : '#/routers';
      } catch (err) { toast(err.message, true); }
    };
  }

  /* ================= Starlink ================= */
  // pemakaian ditulis dalam GB desimal (1 GB = 1.000 MB), sama seperti aplikasi Starlink
  const fmtGB = unitFmt(1000, ['B', 'KB', 'MB', 'GB', 'TB']);
  const fmtLoss = (v) => (isNum(v) ? `${nf(v, v > 0 && v < 10 ? 1 : 0)}%` : '–');
  const fmtSec = (s) => (s < 60 ? `${nf(s, 1)} detik` : fmtUptime(Math.round(s)));
  const cycTotal = (s) => s.cycle.base + s.cycle.rx + s.cycle.tx;
  const cycFrom = (s) => `sejak ${fmtTime(s.cycle.start, true).slice(0, 6)}`;
  /** keadaan ringkas: [kelas titik, teks] */
  function starState(s) {
    if (s.status !== 'up') return [s.status, STATUS_TXT[s.status] || s.status];
    if (s.live?.link === 'disabled') return ['down', 'Layanan nonaktif'];
    if (s.live?.link === 'outage') return ['down', 'Terputus'];
    return s.live?.loss >= 5 ? ['unknown', 'Tidak stabil'] : ['up', 'Online'];
  }
  function applyStar(s) {
    S.starlinks.set(s.id, s);
    S.lastUpd = Date.now();
    drawSideRouters();
    if (S.view === 'fleet') updateDash();
    else if (S.view === 'starlinks') drawStarList();
    else if (S.view === 'starlink' && S.star.id === s.id) {
      updateStar(s);
      if (S.star.range === 'rt' && Date.now() - (S.star.chAt || 0) > 14000) renderStarCharts(true);
    }
  }
  function drawStarSummary() {
    const sec = $('#f-star-sec');
    if (!sec) return;
    const list = [...S.starlinks.values()].filter((s) => s.status !== 'disabled');
    sec.hidden = !list.length;
    if (!list.length) return;
    const link = (s) => `href="#/starlink/${s.id}"`;
    if (list.length === 1) {
      const s = list[0], L = s.live || {}, up = s.status === 'up', [cls, txt] = starState(s);
      setHtmlIfChanged($('#f-star'), [
        kpi(cls === 'down' ? 'hot' : cls === 'unknown' ? 'warnc' : '', ICON.dish, esc(s.name), txt, up ? (L.linkText ? esc(L.linkText) : `menyala ${fmtUptime(L.uptime)}`) : esc(shortErr(s.last_error)), link(s)),
        kpi(!up || L.loss < 5 ? '' : 'hot', ICON.pulse, 'Ping', up ? (L.ping === null ? 'timeout' : big(fmtMs(L.ping))) : '–', up ? `loss ${fmtLoss(L.loss)}` : '', link(s)),
        kpi('', ICON.updown, 'Trafik', duo(up ? L.rx : null, up ? L.tx : null), 'sedang terpakai', link(s)),
        kpi('', ICON.swap, 'Pemakaian siklus ini', big(fmtGB(cycTotal(s))), cycFrom(s), link(s)),
      ].join(''));
    } else {
      setHtmlIfChanged($('#f-star'), list.map((s) => {
        const L = s.live || {}, up = s.status === 'up', [cls, txt] = starState(s);
        return kpi(cls === 'down' ? 'hot' : cls === 'unknown' ? 'warnc' : '', ICON.dish, esc(s.name), up && L.link === 'ok' ? duo(L.rx, L.tx) : txt,
          up ? `ping ${fmtMs(L.ping)} · loss ${fmtLoss(L.loss)}` : esc(shortErr(s.last_error)), link(s));
      }).join(''));
    }
  }

  const STAR_COLS = [
    ['name', 'Starlink', '', 1],
    ['ping', 'Ping', 'num', 1],
    ['loss', 'Loss', 'num'],
    ['rx', 'Download', 'num'],
    ['tx', 'Upload', 'num'],
    ['today', 'Hari ini', 'num'],
    ['cycle', 'Siklus ini', 'num'],
    ['uptime', 'Menyala', 'num'],
  ];
  function renderStarlinks() {
    S.view = 'starlinks';
    const F = (S.starList ||= { status: 'all', filter: '' });
    $('#view').innerHTML = `
      <div class="page">
        <div class="card list-card">
          ${listHead({ icon: ICON.dish, title: 'Daftar Starlink', add: 'Tambah Starlink', id: 'sl', list: F, cols: STAR_COLS, sort: S.starSort, ph: 'Cari Starlink…' })}
          <div class="rlist stars">
            <div class="rrow rhead" id="sl-rhead"></div>
            <div class="rbody" id="sl-list"></div>
          </div>
        </div>
      </div>`;
    $('#sl-add').onclick = () => openStarForm();
    bindList('sl', F, STAR_COLS, 'stars', drawStarList, () => S.starSort, (v) => (S.starSort = v));
    drawStarList();
  }
  function drawStarList() {
    const box = $('#sl-list');
    if (!box) return;
    setHtmlIfChanged($('#sl-rhead'), headHtml(STAR_COLS, S.starSort));
    const all = [...S.starlinks.values()];
    if (!all.length) {
      box.innerHTML = `<div class="empty-list"><h2>Belum ada Starlink</h2><p class="muted">Tambahkan antena untuk mulai memantau.</p>
        <button type="button" class="btn primary">${ICON.plus}<span>Tambah Starlink</span></button></div>`;
      $('button', box).onclick = () => openStarForm();
      lastHtml.delete(box);
      PG.put(box, null);
      return;
    }
    const F = S.starList, q = F.filter.trim().toLowerCase();
    const live = (s) => (s.status === 'up' && s.live) || null;
    // antena terjangkau tetapi putus dari satelit: di daftar ikut dianggap offline
    const cut = (s) => !!live(s) && live(s).link !== 'ok';
    const stOf = (s) => (cut(s) ? 'down' : s.status);
    const list = all.filter((s) => !q || `${s.name} ${s.host} ${s.live?.info?.model || ''}`.toLowerCase().includes(q)).filter((s) => F.status === 'all' || stOf(s) === F.status);
    if (S.starSort) {
      const { k, dir } = S.starSort;
      const val = (s) => (k === 'name' ? s.name.toLowerCase() : k === 'today' ? s.today.rx + s.today.tx : k === 'cycle' ? cycTotal(s) : live(s)?.[k] ?? null);
      list.sort((a, b) => {
        const A = val(a), B = val(b);
        if (A === null || B === null) return A === B ? a.name.localeCompare(b.name) : A === null ? 1 : -1;
        return (typeof A === 'string' ? A.localeCompare(B) : A - B) * dir;
      });
    } else list.sort((a, b) => (stOf(a) === 'down' ? 0 : 1) - (stOf(b) === 'down' ? 0 : 1) || a.name.localeCompare(b.name));
    const pg = PG.slice('stars', list, 20);
    PG.on('stars', drawStarList);
    PG.put(box, pg);
    setRows(box, pg.rows.map((s) => {
      const L = live(s), view = cut(s) ? { ...s, status: 'down', last_error: L.linkText } : s;
      return `<a class="rrow ${view.status}" href="#/starlink/${s.id}" data-id="${s.id}">${nameCell(view, [s.live?.info?.model, s.host].filter(Boolean).join(' · '))}
        <div class="num" data-l="Ping">${L ? (isNum(L.ping) ? fmtMs(L.ping) : '<span class="t-bad">timeout</span>') : dash}</div>
        <div class="num" data-l="Loss">${L ? `<span class="${L.loss >= 5 ? 't-bad' : L.loss > 0 ? 't-warn' : 'muted'}">${fmtLoss(L.loss)}</span>` : dash}</div>
        <div class="num rx" data-l="Download">${L ? fmtBps(L.rx) : dash}</div>
        <div class="num tx" data-l="Upload">${L ? fmtBps(L.tx) : dash}</div>
        <div class="num" data-l="Hari ini">${fmtGB(s.today.rx + s.today.tx)}</div>
        <div class="num" data-l="Siklus ini">${fmtGB(cycTotal(s))}</div>
        ${s.status === 'down' ? `<div class="num" data-l="Lama offline">${offFor(s.last_seen)}</div>` : `<div class="num" data-l="Menyala">${L ? fmtUptime(L.uptime) : dash}</div>`}
      </a>`;
    }).join('') || '<div class="empty-list muted">Tidak ada Starlink yang cocok.</div>');
  }

  function renderStarlink(id) {
    S.view = 'starlink';
    if (S.star.id !== id) { S.star = { id, range: S.star.range }; PG.reset('sev'); }
    const s = S.starlinks.get(id);
    if (!s) {
      $('#view').innerHTML = `<div class="page"><div class="card err-box"><b>Starlink tidak ditemukan.</b><p class="muted">Mungkin sudah dihapus.</p><a class="btn primary" href="#/starlinks">Lihat Starlink</a></div></div>`;
      return;
    }
    const chart = (title, cid, note = '') => `<div class="card chart-card"><div class="card-head"><h2>${title}</h2>${note}</div><div class="chart-box"><canvas id="${cid}"></canvas></div><div class="chart-foot"><div class="pstat" id="${cid}-stat"></div></div></div>`;
    $('#view').innerHTML = `
      <div class="page" id="st-page">
        <div class="card rbar">
          <div class="rbar-ic" id="st-ic">${ICON.dish}</div>
          <div class="rbar-t">
            <div class="rbar-name"><h1 id="st-name"></h1></div>
            <div class="rbar-ip" title="Alamat antena">${ICON.globe}<span class="mono" id="st-host"></span><span class="rbar-st" id="st-badge"></span></div>
          </div>
          <div class="dd" id="st-act">
            <button class="btn act-btn" aria-haspopup="menu" aria-expanded="false" aria-label="Aksi">${ICON.dots}<span class="act-lbl">Aksi</span>${ICON.caret}</button>
            <div class="dd-menu" role="menu" hidden>
              <button role="menuitem" id="st-edit">${ICON.edit}Edit Starlink</button>
              <button role="menuitem" id="st-new">${ICON.plus}Tambah Starlink</button>
              <button role="menuitem" id="st-reboot">${ICON.power}Reboot antena</button>
              <div class="dd-sep"></div>
              <button role="menuitem" class="danger" id="st-del">${ICON.trash}Hapus Starlink</button>
            </div>
          </div>
        </div>
        <div id="st-notes" class="st-notes"></div>
        <div class="dgrid">
          <div class="kpis two" id="st-kpis"></div>
          <div class="card sys"><div class="card-head"><h2>Antena</h2><span class="muted small" id="st-model" data-notr></span></div><div class="srows" id="st-rows"></div></div>
        </div>
        <div class="traffic-row">
          <div class="card chart-card tchart"><div class="card-head"><h2>Trafik terpakai</h2>${rangeSelect('st-range', OLT_RANGES, S.star.range)}</div><div class="chart-box"><canvas id="sc-traffic"></canvas></div></div>
          <div class="card tstats" id="st-tstats"></div>
        </div>
        <div class="chart-grid fgrid">
          ${chart('Ping', 'sc-ping')}
          ${chart('Pemakaian harian', 'sc-daily', '<span class="muted small" id="sc-daily-note"></span>')}
          ${chart('Daya listrik', 'sc-power')}
          <div class="card"><div class="card-head"><h2>Halangan pandangan</h2></div>
            <div class="sky"><canvas id="st-map" role="img" aria-label="Peta halangan antena"></canvas>
              <div class="sky-t"><b id="st-obh"></b><span class="sky-pct" id="st-ob"></span><p class="muted small" id="st-obt"></p>
              <p class="sky-leg small"><i class="clear"></i><span>Terbuka</span><i class="block"></i><span>Terhalang</span><i></i><span>Tidak dilewati satelit</span></p></div></div></div>
        </div>
        <div class="card list-card"><div class="card-head"><h2>Riwayat kejadian</h2></div><div id="st-events" class="evlist"><div class="empty-list muted">Memuat…</div></div></div>
      </div>`;
    bindDD('st-act');
    $('#st-new').onclick = () => openStarForm();
    $('#st-edit').onclick = async () => { try { openStarForm((await api('GET', `/api/starlinks/${id}`)).config); } catch (e) { toast(e.message, true); } };
    $('#st-reboot').onclick = () => confirmModal({
      title: 'Reboot antena Starlink?',
      body: `<p>${esc(T('Internet semua pengguna di jaringan ini akan putus beberapa menit sampai antena tersambung lagi.'))}</p>`,
      okText: 'Reboot sekarang', danger: true,
      onConfirm: async () => {
        const r = await api('POST', `/api/starlinks/${id}/reboot`);
        toast(r.sure ? 'Antena menerima perintah reboot' : 'Perintah dikirim, tetapi antena belum mengonfirmasi. Pantau statusnya.');
        loadStarEvents(id);
      },
    });
    $('#st-del').onclick = () => confirmModal({
      title: 'Hapus Starlink?', body: `<p><b>${esc(S.starlinks.get(id)?.name)}</b></p><p>${esc(T('Semua data riwayatnya akan dihapus permanen.'))}</p>`, okText: 'Hapus', danger: true,
      onConfirm: async () => { await api('DELETE', `/api/starlinks/${id}`); S.starlinks.delete(id); toast('Starlink dihapus'); location.hash = '#/starlinks'; },
    });
    initPickers($('#view'));
    $('#st-range').onchange = (e) => { S.star.range = keepRange('star', e.target.value); renderStarCharts(); };
    S.star.stSig = null;
    updateStar(s);
    renderStarCharts();
    loadStarMap(id);
  }

  function updateStar(s) {
    if (!$('#st-page')) return;
    const L = s.live || {}, i = L.info || {}, up = s.status === 'up', old = up ? '' : 'old', [cls, txt] = starState(s);
    const pill = cls === 'unknown' ? '' : cls;
    $('#st-page').classList.toggle('dev-off', !up);
    $('#st-name').textContent = s.name;
    $('#st-host').textContent = `${s.host}:${s.port}`;
    $('#st-ic').className = `rbar-ic ${pill}`;
    setHtmlIfChanged($('#st-badge'), `<span class="st-pill ${pill}"><i class="st-dot"></i><span class="st-txt">${txt}</span></span>`);
    $('#st-model').textContent = i.model || '';
    const note = (c, a, b) => `<div class="note-bar ${c}">${ICON.alert}<span><b>${a}</b>${b ? ` <span>${b}</span>` : ''}</span></div>`;
    setHtmlIfChanged($('#st-notes'), !up ? (offNote(s, 'Starlink') ? `<div class="note-bar">${offNote(s, 'Starlink')}</div>` : '')
      : (L.link !== 'ok' && L.linkText ? note('', L.link === 'disabled' ? 'Layanan nonaktif.' : 'Terputus dari satelit.', esc(L.linkText)) : '')
        + (L.alerts || []).map((a) => note(a.level === 2 ? '' : 'soft', esc(a.text))).join(''));
    const c = s.cycle;
    setHtmlIfChanged($('#st-kpis'), [
      kpi(`${old} ${L.loss >= 5 ? 'warnc' : ''}`, ICON.pulse, 'Ping', isNum(L.ping) ? big(fmtMs(L.ping)) : up ? 'timeout' : '–', 'antena → jaringan Starlink'),
      kpi(`${old} ${L.loss >= 5 ? 'hot' : ''}`, ICON.signal, 'Packet loss', fmtLoss(L.loss), 'saat ini'),
      kpi(old, ICON.updown, 'Trafik terpakai', duo(L.rx, L.tx), 'bukan kecepatan maksimal'),
      kpi('', ICON.swap, 'Pemakaian hari ini', duo(s.today.rx, s.today.tx, fmtGB), `total ${fmtGB(s.today.rx + s.today.tx)}`),
      kpi('', ICON.disk, 'Pemakaian siklus ini', big(fmtGB(cycTotal(s))), c.base ? `${cycFrom(s)} · termasuk angka awal` : c.since && c.since > c.start + 86400 ? `tercatat ${fmtTime(c.since, true).slice(0, 6)}` : cycFrom(s)),
      kpi(old, ICON.clock, 'Menyala', fmtUptime(L.uptime), isNum(i.boots) ? `${fmtNum(i.boots)} kali restart` : ''),
    ].join(''));
    const row = (l, v) => (v === null || v === undefined ? '' : `<div class="srow old-able"><span>${l}</span><b>${v}</b></div>`);
    setHtmlIfChanged($('#st-rows'), (!up ? `<div class="srow"><span>Lama offline</span><b>${offFor(s.last_seen)}</b></div>` : '')
      + row('Firmware', i.firmware && esc(i.firmware)) + row('Update', i.update) + row('Port LAN', i.eth && `${fmtNum(i.eth)} Mbps`) + row('Sinyal', i.signal)
      + (i.gps ? row('Satelit GPS', i.gps === 'off' ? 'Dimatikan' : `<span>${i.gps === 'ok' ? 'Terkunci' : 'Belum terkunci'}</span> · ${fmtNum(i.gpsSats)}`) : '')
      + row('Arah / elevasi', isNum(i.azimuth) && isNum(i.elevation) ? `${nf(i.azimuth)}° / ${nf(i.elevation)}°` : null)
      + row('Kemiringan', isNum(i.tilt) ? `${nf(i.tilt, 1)}°` : null) + row('ID', i.id && esc(i.id)));
    const ob = L.obstruction, obs = !ob ? ['', '–'] : ob.now ? ['bad', 'Sedang terhalang'] : ob.pct >= 1 ? ['warn', 'Ada halangan'] : ['ok', 'Pandangan bersih'];
    $('#st-obh').className = obs[0] && `t-${obs[0]}`;
    $('#st-obh').textContent = obs[1];
    $('#st-ob').textContent = ob ? `${nf(ob.pct, 2)}%` : '';
    $('#st-obt').textContent = ob ? 'langit terhalang' : '';
    const rb = $('#st-reboot');
    rb.disabled = !up || s.rebootWait > 0;
    rb.title = s.rebootWait > 0 ? T('Baru saja di-reboot. Tunggu beberapa menit.') : '';
    const cur = (k) => $(`#st-tstats [data-cur="${k}"]`);
    if (cur('rx')) { cur('rx').textContent = fmtBps(up ? L.rx : null); cur('tx').textContent = fmtBps(up ? L.tx : null); }
    // kejadian dimuat ulang saat keadaan berubah, atau tiap menit; peta tiap 5 menit
    const sig = `${s.status}:${L.link}`;
    if (sig !== S.star.stSig || Date.now() - (S.star.evAt || 0) > 60000) { S.star.stSig = sig; loadStarEvents(s.id); }
    if (Date.now() - (S.star.mapAt || 0) > 300000) loadStarMap(s.id);
  }

  async function renderStarCharts(live) {
    const { id, range } = S.star;
    const on = () => S.view === 'starlink' && S.star.id === id && S.star.range === range;
    S.star.chAt = Date.now();
    if (!live) { scheduleCharts(range, () => renderStarCharts(true)); destroyCharts(); }
    const ids = ['sc-traffic', 'sc-ping', 'sc-power'];
    let h;
    try { h = await api('GET', range === 'rt' ? `/api/starlinks/${id}/realtime` : `/api/starlinks/${id}/history?range=${range}`); } catch (_) { if (on() && !live) chartFail(ids); return; }
    if (!on()) return;
    const rows = range === 'rt' ? h.rows : fillTimeline(h);
    const lab = rows.map((r) => axisLabel(r.t, range));
    setChart('straffic', 'sc-traffic', lab, trafficSets(rows), fmtBps, { wide: true });
    const s = S.starlinks.get(id);
    trafficTable('#st-tstats', rows, h.bucket, range, s?.status === 'up' ? s.live : null, s?.name);
    if (range === 'rt') $('#st-tstats .tt-note').textContent = T('Realtime · 15 menit terakhir');
    pingChart('sping', 'sc-ping', lab, rows);
    const w = rows.map((r) => (isNum(r.power) ? r.power : null)), v = w.filter(isNum), fw = (x) => (isNum(x) ? `${nf(x)} W` : '–');
    setChart('spower', 'sc-power', lab, [ds('Daya', w, '--c4')], fw);
    statBox('sc-power-stat', v.length ? [['Rata-rata', fw(v.reduce((a, b) => a + b, 0) / v.length)], ['Maks', fw(Math.max(...v))]] : []);
    const days = range === '30d' ? 30 : 7;
    let d;
    try { d = await api('GET', `/api/starlinks/${id}/daily?days=${days}`); } catch (_) { return; }
    if (!on()) return;
    const key = (t) => new Date(t * 1000).toDateString(), by = new Map(d.rows.map((r) => [key(r.t), r])), dr = [];
    for (let k = 0; k < days; k++) { const t = new Date(d.since * 1000); t.setDate(t.getDate() + k); dr.push(by.get(t.toDateString()) || { t: t / 1000, rx: null, tx: null }); }
    const bar = (label, k, cv) => ({ type: 'bar', label: T(label), data: dr.map((r) => r[k]), backgroundColor: cssVar(cv) + 'cc', borderRadius: 4, maxBarThickness: 18, yAxisID: 'y' });
    setChart('sdaily', 'sc-daily', dr.map((r) => { const x = new Date(r.t * 1000); return `${x.getDate()}/${x.getMonth() + 1}`; }), [bar('Download', 'rx', '--rx'), bar('Upload', 'tx', '--tx')], fmtGB, { emptyText: 'Belum ada data pemakaian' });
    $('#sc-daily-note').textContent = T(`${days} hari terakhir`);
    const last = dr[dr.length - 1];
    statBox('sc-daily-stat', d.rows.length ? [['Hari ini', duoRows(last.rx, last.tx, fmtGB)], ['Total', duoRows(d.rows.reduce((a, r) => a + r.rx, 0), d.rows.reduce((a, r) => a + r.tx, 0), fmtGB)]] : []);
  }

  async function loadStarMap(id) {
    S.star.mapAt = Date.now();
    let d;
    try { d = await api('GET', `/api/starlinks/${id}/map`); } catch (_) { return; }
    if (S.view !== 'starlink' || S.star.id !== id) return;
    S.star.map = d.map;
    if (!d.map && !d.error) S.star.mapAt = Date.now() - 290000; // antena baru ditambahkan: coba lagi sebentar lagi
    $('#st-map').title = d.error ? T(d.error) : '';
    drawStarMap();
  }
  /** Peta langit: tepi dihaluskan dan diperbesar sampai bagian yang terpetakan mengisi lingkaran. */
  function drawStarMap() {
    const c = $('#st-map');
    if (!c) return;
    const N = 480, R = N / 2, m = S.star.map, x = c.getContext('2d');
    c.width = c.height = N;
    const rgb = (v) => { x.fillStyle = cssVar(v); const h = x.fillStyle; return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)); };
    const bg = rgb('--surface-2'), blue = rgb('--rx'), red = rgb('--bad-dot'), sf = rgb('--surface');
    const mix = (a, b, t) => a + (b - a) * t;
    const img = x.createImageData(N, N), px = img.data;
    let W = 1, H = 1, span = 1, known = null, block = null;
    if (m) {
      W = m.cols; H = m.rows;
      known = new Float32Array(W * H); block = new Float32Array(W * H);
      let far = 0;
      for (let i = 0; i < W * H; i++) {
        const v = m.cells[i];
        if (v === '0') continue;
        const cx = i % W, cy = Math.floor(i / W);
        known[i] = 1;
        far = Math.max(far, Math.hypot(cx - (W - 1) / 2, cy - (H - 1) / 2));
        // halangan sekecil satu titik pun tetap terlihat setelah dihaluskan
        if (v === '1') for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = cx + dx, Y = cy + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) block[Y * W + X] = 1; }
      }
      const blur = (a) => { const o = new Float32Array(W * H); for (let Y = 0; Y < H; Y++) for (let X = 0; X < W; X++) { let t = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const q = X + dx, w = Y + dy; if (q >= 0 && w >= 0 && q < W && w < H) { t += a[w * W + q]; n++; } } o[Y * W + X] = t / n; } return o; };
      known = blur(blur(known)); block = blur(block);
      span = Math.max(far + 3, W / 4);
    }
    const at = (a, X, Y) => {
      const i = Math.floor(X), j = Math.floor(Y), fx = X - i, fy = Y - j;
      const g = (q, w) => (q < 0 || w < 0 || q >= W || w >= H ? 0 : a[w * W + q]);
      return mix(mix(g(i, j), g(i + 1, j), fx), mix(g(i, j + 1), g(i + 1, j + 1), fx), fy);
    };
    const step = (v, a, b) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
    for (let Y = 0; Y < N; Y++) for (let X = 0; X < N; X++) {
      const dx = (X + 0.5 - R) / R, dy = (Y + 0.5 - R) / R, d = Math.hypot(dx, dy), k = (Y * N + X) * 4;
      if (d > 1) continue;
      let k1 = 0, k2 = 0;
      if (m) { const u = (W - 1) / 2 + dx * span, v = (H - 1) / 2 + dy * span; k1 = step(at(known, u, v), 0.42, 0.58); k2 = step(at(block, u, v), 0.35, 0.6); }
      for (let q = 0; q < 3; q++) px[k + q] = mix(mix(bg[q], mix(mix(sf[q], blue[q], 0.5), blue[q], d * d), k1), red[q], k2);
      px[k + 3] = 255 * Math.min(1, (1 - d) * R); // tepi lingkaran halus
    }
    x.putImageData(img, 0, 0);
    // lingkaran & garis bantu
    x.strokeStyle = cssVar('--muted'); x.globalAlpha = 0.28; x.lineWidth = 1.5;
    for (const f of [1 / 3, 2 / 3]) { x.beginPath(); x.arc(R, R, R * f, 0, 7); x.stroke(); }
    x.beginPath(); x.moveTo(R, 8); x.lineTo(R, N - 8); x.moveTo(8, R); x.lineTo(N - 8, R); x.stroke();
    x.globalAlpha = 1; x.strokeStyle = cssVar('--line-2'); x.lineWidth = 3;
    x.beginPath(); x.arc(R, R, R - 1.5, 0, 7); x.stroke();
    x.fillStyle = cssVar('--surface'); x.beginPath(); x.arc(R, R, 11, 0, 7); x.fill();
    x.fillStyle = cssVar('--accent'); x.beginPath(); x.arc(R, R, 6.5, 0, 7); x.fill();
  }

  const EV_STAR = { down: ['Antena offline', 'down'], up: ['Antena online kembali', 'up'], outage: ['Putus dari satelit', 'warn'], reboot: ['Reboot dari dashboard', 'unknown'] };
  async function loadStarEvents(id) {
    const box = $('#st-events');
    if (!box) return;
    S.star.evAt = Date.now();
    PG.on('sev', () => loadStarEvents(id));
    try {
      const per = 10, p = PG.page.sev || 1;
      const res = await api('GET', `/api/starlinks/${id}/events?limit=${per}&offset=${(p - 1) * per}`);
      if (S.view !== 'starlink' || S.star.id !== id) return;
      const pg = PG.info('sev', res.total, per);
      if (pg.p !== p) return loadStarEvents(id);
      PG.put(box, pg);
      setHtmlIfChanged(box, res.rows.map((e) => {
        const [t, dot] = EV_STAR[e.type] || [esc(e.type), 'warn'];
        const txt = e.type === 'up' ? (isNum(e.duration) ? `offline ${fmtUptime(e.duration)}` : '') : [isNum(e.duration) ? `<span>${fmtSec(e.duration)}</span>` : '', e.detail ? `<span>${esc(e.detail)}</span>` : ''].filter(Boolean).join(' · ');
        return evLine(dot, e.ts, t, txt);
      }).join('') || '<div class="empty-list muted">Belum ada kejadian tercatat.</div>');
    } catch (_) {}
  }

  function openStarForm(cfg) {
    const edit = !!cfg;
    cfg = cfg || { name: '', host: '192.168.100.1', port: 9200, enabled: true, cycle_day: 1 };
    $('#modal-root').innerHTML = `
      <div class="modal-bg"><form class="modal" id="sf" autocomplete="off">
        <h2>${edit ? 'Edit Starlink' : 'Tambah Starlink'}</h2>
        <div class="form-grid">
          <label class="field full">Nama<input name="name" maxlength="80" value="${esc(cfg.name)}" placeholder="Starlink"></label>
          <label class="field full">Alamat antena<input name="host" required value="${esc(joinAddr(cfg.host, cfg.port, 9200))}" placeholder="192.168.100.1 atau 10.10.10.2:9201" autocapitalize="off" spellcheck="false"></label>
          <div class="hint full addr-hint">Port bawaan 9200. Bila berbeda, tulis di belakang IP.</div>
          <label class="field">Tanggal mulai siklus<input name="cycle_day" type="number" min="1" max="31" required value="${cfg.cycle_day}"></label>
          <label class="field">Pemakaian saat ini (GB)<input name="used_gb" type="number" min="0" step="any" placeholder="${edit ? '(tidak diubah)' : 'opsional'}"></label>
          <div class="hint full addr-hint">Salin tanggal siklus dan total pemakaian dari aplikasi Starlink. Selanjutnya dihitung otomatis dan mulai dari nol tiap siklus baru.</div>
          <label class="check full"><input type="checkbox" name="enabled" ${cfg.enabled ? 'checked' : ''}> Aktifkan pemantauan</label>
        </div>
        <details><summary class="muted" style="cursor:pointer;font-size:12.5px">Server ini di luar jaringan Starlink (VPS)</summary>
          <div class="hint">Isi alamat antena dengan IP tunnel MikroTik, lalu tempel ini di Terminal MikroTik. Ganti NAMA-TUNNEL dengan interface tunnel ke server.</div>
          <pre class="dom-pre" data-notr>/ip firewall nat add chain=dstnat in-interface=NAMA-TUNNEL protocol=tcp dst-port=9200 action=dst-nat to-addresses=192.168.100.1 to-ports=9200 comment="Starlink API"</pre></details>
        <div id="sf-test"></div>
        <div class="foot"><button type="button" class="btn left" id="sf-try">Tes koneksi</button><button type="button" class="btn" id="sf-no">Batal</button><button type="submit" class="btn primary">${edit ? 'Simpan' : 'Tambah'}</button></div>
      </form></div>`;
    const f = $('#sf'), out = (cls, html) => { $('#sf-test').innerHTML = `<div class="test-result ${cls}">${html}</div>`; };
    const body = () => ({ name: f.name.value, ...splitAddr(f.host.value, 9200), cycle_day: f.cycle_day.value, used_gb: f.used_gb.value, enabled: f.enabled.checked });
    $('#sf-no').onclick = closeModal;
    guardForm(f);
    $('#sf-try').onclick = async (e) => {
      const b = e.currentTarget;
      b.disabled = true; b.textContent = 'Mengetes…';
      try {
        const { live: L } = await api('POST', '/api/starlinks/test', body());
        out('ok', `<b>✔ Terhubung</b> — <span data-notr>${esc(L.info.model || '')}</span> · ping ${fmtMs(L.ping)} · ↓ ${fmtBps(L.rx)} ↑ ${fmtBps(L.tx)}`);
      } catch (err) { if (f.isConnected) out('bad', `✖ ${esc(T(err.message))}`); } finally { b.disabled = false; b.textContent = 'Tes koneksi'; }
    };
    f.onsubmit = async (e) => {
      e.preventDefault();
      const b = $('button[type=submit]', f);
      b.disabled = true;
      try {
        const r = await api(edit ? 'PUT' : 'POST', edit ? `/api/starlinks/${cfg.id}` : '/api/starlinks', body());
        const id = edit ? cfg.id : r.id;
        S.starlinks.set(id, (await api('GET', `/api/starlinks/${id}`)).state);
        toast(edit ? 'Starlink disimpan' : 'Starlink ditambahkan');
        closeModal();
        if (location.hash === `#/starlink/${id}`) route(); else location.hash = `#/starlink/${id}`;
      } catch (err) { if (f.isConnected) out('bad', `✖ ${esc(T(err.message))}`); } finally { b.disabled = false; }
    };
  }

  /* ================= pencarian cepat (Ctrl+K) ================= */
  /** semua yang bisa dicari: router, OLT, dan ONU */
  function quickItems() {
    const items = [];
    for (const r of S.routers.values()) {
      items.push({
        kind: 'Router', status: r.status, name: r.name,
        sub: [r.host, r.info?.board].filter(Boolean).join(' · '),
        hay: `${r.name} ${r.host} ${r.info?.board || ''} ${r.info?.sys_name || ''}`.toLowerCase(),
        go: () => { location.hash = `#/router/${r.id}`; },
      });
    }
    for (const s of S.starlinks.values()) {
      items.push({ kind: 'Starlink', status: s.status, name: s.name, sub: s.host, hay: `${s.name} ${s.host} starlink antena`.toLowerCase(), go: () => { location.hash = `#/starlink/${s.id}`; } });
    }
    for (const o of S.olts.values()) {
      items.push({
        kind: 'OLT', status: o.status, name: o.name,
        sub: [o.host, o.info?.model].filter(Boolean).join(' · '),
        hay: `${o.name} ${o.host} ${o.info?.model || ''} ${o.info?.vendor || ''}`.toLowerCase(),
        go: () => { location.hash = `#/olt/${o.id}`; },
      });
      for (const u of o.onus || []) {
        items.push({
          kind: 'ONU', status: u.status === 'online' ? 'up' : 'down', name: onuLabel(u),
          sub: [o.name, u.port, u.sn].filter(Boolean).join(' · '),
          hay: `${u.name || ''} ${u.sn || ''} ${u.model || ''} ${o.name} onu ${u.no ?? ''}`.toLowerCase(),
          go: () => {
            if (S.view === 'olt' && S.olt.id === o.id) openOnu(o.id, u.idx);
            else {
              location.hash = `#/olt/${o.id}/info`;
              setTimeout(() => openOnu(o.id, u.idx), 250);
            }
          },
        });
      }
    }
    return items;
  }

  function openQuickJump() {
    if (!S.started) return;
    closeModal();
    let items = quickItems();
    const navs = [
      { kind: 'Menu', status: '', name: 'Dashboard', sub: 'Ringkasan jaringan', hay: 'dashboard beranda home ringkasan', go: () => (location.hash = '#/') },
      { kind: 'Menu', status: '', name: 'Router', sub: 'Daftar router MikroTik', hay: 'router mikrotik daftar', go: () => { S.fleet.status = 'all'; S.fleet.filter = ''; location.hash = '#/routers'; } },
      { kind: 'Menu', status: '', name: 'OLT', sub: 'Daftar OLT & ONU', hay: 'olt onu gpon daftar', go: () => (location.hash = '#/olts') },
      { kind: 'Menu', status: '', name: 'Starlink', sub: 'Antena Starlink', hay: 'starlink antena satelit', go: () => (location.hash = '#/starlinks') },
      { kind: 'Menu', status: '', name: 'Pengaturan', sub: 'Polling, notifikasi, backup, domain', hay: 'pengaturan settings backup domain telegram password', go: () => (location.hash = '#/settings') },
    ];
    $('#modal-root').innerHTML = `
      <div class="modal-bg"><div class="modal qj-modal" role="dialog" aria-label="Pencarian cepat">
        <div class="qj-input-wrap">${ICON.search}<input id="qj-in" placeholder="Cari router, IP, OLT, atau nama/SN ONU…" autocomplete="off" autofocus></div>
        <div class="qj-list" id="qj-list"></div>
        <div class="qj-foot"><span>↑↓ pilih · Enter buka · Esc tutup</span><span id="qj-cnt"></span></div>
      </div></div>`;
    const inp = $('#qj-in');
    const box = $('#qj-list');
    let cur = [], sel = 0;
    // daftar ONU baru ada setelah data OLT pertama masuk; ambil langsung bila belum ada
    let waiting = [...S.olts.values()].filter((o) => !o.onus).length;
    for (const o of S.olts.values()) {
      if (o.onus) continue;
      api('GET', `/api/olts/${o.id}`)
        .then((d) => { if (S.olts.has(o.id)) S.olts.set(o.id, d.state); })
        .catch(() => {})
        .finally(() => { waiting--; if (box.isConnected) { items = quickItems(); draw(); } });
    }
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      cur = (q ? [...items, ...navs].filter((x) => x.hay.includes(q)) : [...items.filter((x) => x.kind !== 'ONU'), ...navs]).slice(0, 25);
      sel = Math.min(sel, Math.max(0, cur.length - 1));
      $('#qj-cnt').textContent = waiting ? 'Memuat daftar ONU…' : cur.length ? `${cur.length} hasil` : '';
      box.innerHTML = cur.length
        ? cur.map((x, i) => `<button type="button" class="qj-item${i === sel ? ' sel' : ''}" data-qi="${i}">
            ${x.status ? `<span class="dot ${x.status}"></span>` : ''}
            <span class="qj-t"><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></span>
            <span class="qj-k">${esc(x.kind)}</span></button>`).join('')
        : `<div class="empty-list muted">${waiting ? 'Memuat daftar ONU…' : 'Tidak ditemukan hasil yang cocok.'}</div>`;
    };
    const pick = (idx) => {
      const it = cur[idx];
      if (!it) return;
      closeModal();
      it.go();
    };
    inp.oninput = () => { sel = 0; draw(); };
    inp.onkeydown = (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); if (cur.length) { sel = (sel + 1) % cur.length; draw(); box.querySelector('.sel')?.scrollIntoView({ block: 'nearest' }); } }
      else if (e.key === 'ArrowUp') { e.preventDefault(); if (cur.length) { sel = (sel - 1 + cur.length) % cur.length; draw(); box.querySelector('.sel')?.scrollIntoView({ block: 'nearest' }); } }
      else if (e.key === 'Enter') { e.preventDefault(); pick(sel); }
    };
    box.onclick = (e) => {
      const b = e.target.closest('[data-qi]');
      if (b) pick(Number(b.dataset.qi));
    };
    draw();
    inp.focus();
  }

  // otomatis pasang role="dialog", aria-modal="true" & kelola fokus awal setiap modal dibuka
  new MutationObserver(() => {
    const m = $('#modal-root .modal');
    if (!m) return;
    if (!S.lastFocus && document.activeElement && !$('#modal-root').contains(document.activeElement)) {
      S.lastFocus = document.activeElement;
    }
    if (!m.hasAttribute('role')) m.setAttribute('role', 'dialog');
    m.setAttribute('aria-modal', 'true');
    if (!$('#modal-root').contains(document.activeElement)) {
      const target = $('[autofocus]', m) || $(FOCUSABLE, m);
      if (target) try { target.focus(); } catch (_) {}
    }
  }).observe($('#modal-root'), { childList: true });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      dismissModal();
      $('#shell')?.classList.remove('side-open');
      return;
    }
    if (e.key === 'Tab') {
      const m = $('#modal-root .modal');
      if (m) {
        const items = $$(FOCUSABLE, m).filter((el) => el.offsetParent !== null);
        if (items.length) {
          const first = items[0], last = items[items.length - 1];
          if (e.shiftKey && (document.activeElement === first || !m.contains(document.activeElement))) {
            e.preventDefault();
            last.focus();
          } else if (!e.shiftKey && document.activeElement === last) {
            e.preventDefault();
            first.focus();
          }
        }
        return;
      }
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (S.started) openQuickJump();
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target?.matches?.('[role="button"][tabindex="0"]')) {
      e.preventDefault();
      e.target.click();
    }
  });

  /* ================= boot ================= */
  if (window.Chart) {
    Chart.defaults.font.family = '"Plus Jakarta Sans", system-ui, sans-serif';
    Chart.defaults.font.size = 11;
    // jendela komputer yang dikecilkan memakai zoom (index.html): titik kursor dihitung ulang supaya tooltip tidak meleset
    Chart.register({
      id: 'kursorZoom',
      beforeEvent(chart, args) {
        const n = args.event.native;
        if (args.replay || !document.documentElement.style.zoom || n?.clientX === undefined) return;
        const r = chart.canvas.getBoundingClientRect();
        args.event.x = ((n.clientX - r.left) / r.width) * chart.width;
        args.event.y = ((n.clientY - r.top) / r.height) * chart.height;
        args.inChartArea = chart.isPointInArea(args.event);
      },
    });
  }
  (async function boot() {
    let me;
    try { me = await api('GET', '/api/me'); } catch (e) {
      if (!e.auth) bootError(e, boot);
      return;
    }
    startApp(me);
  })();
})();
