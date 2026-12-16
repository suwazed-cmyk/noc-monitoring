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

  function fmtBps(v) {
    if (!isNum(v)) return '–';
    const u = ['bps', 'Kbps', 'Mbps', 'Gbps', 'Tbps'];
    let i = 0;
    while (v >= 1000 && i < u.length - 1) { v /= 1000; i++; }
    return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
  }
  function fmtBytes(v) {
    if (!isNum(v)) return '–';
    const u = ['B', 'KB', 'MB', 'GB', 'TB'];
    let i = 0;
    while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
    return `${v.toFixed(v >= 100 || i === 0 ? 0 : 1)} ${u[i]}`;
  }
  // semua durasi berjalan memakai format seperti MikroTik: "1d 11:13:20"
  function fmtUptime(s) {
    if (!isNum(s) || s < 0) return '–';
    const d = Math.floor(s / 86400);
    const p = (n) => String(n).padStart(2, '0');
    return `${d ? d + 'd ' : ''}${p(Math.floor((s % 86400) / 3600))}:${p(Math.floor((s % 3600) / 60))}:${p(Math.floor(s % 60))}`;
  }
  // lama sejak waktu teks OLT "2026-12-13 13:05:00" (detik)
  // perangkat offline: lama offline sejak terakhir terlihat, format sama
  const offFor = (lastSeen) =>
    isNum(lastSeen) && lastSeen > 0
      ? `<span class="t-bad" title="Terakhir terlihat ${new Date(lastSeen * 1000).toLocaleString(LOC)}">${fmtUptime(Math.floor(Date.now() / 1000) - lastSeen)}</span>`
      : '<span class="muted" title="Belum pernah online sejak ditambahkan">–</span>';
  const sinceText = (t) => {
    const ms = Date.parse(String(t || '').replace(' ', 'T'));
    return Number.isFinite(ms) ? Math.max(0, Math.floor((Date.now() - ms) / 1000)) : null;
  };
  const pct = (a, b) => (isNum(a) && isNum(b) && b > 0 ? (a / b) * 100 : null);
  const fmtPct = (v) => (isNum(v) ? `${v.toFixed(v < 10 ? 1 : 0)}%` : '–');
  const fmtNum = (v) => (isNum(v) ? v.toLocaleString(LOC) : '–');
  const fmtTemp = (v) => (isNum(v) ? `${v.toFixed(v % 1 ? 1 : 0)}°C` : '–');
  const fmtVolt = (v) => (isNum(v) ? `${v.toFixed(1)} V` : '–');
  // label sumbu grafik: jam untuk <=24 jam, tanggal+jam untuk 7/30 hari
  function axisLabel(ts, range) {
    const d = new Date(ts * 1000);
    const hm = d.toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit' });
    if (range === '1y') return d.toLocaleDateString(LOC, { day: 'numeric', month: 'short' });
    if (range === '7d' || range === '30d') return `${d.getDate()}/${d.getMonth() + 1} ${hm}`;
    if (range === 'rt') return d.toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    return hm;
  }
  function fmtTime(ts, withDate) {
    const d = new Date(ts * 1000);
    const hm = d.toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit', });
    return withDate ? `${d.toLocaleDateString(LOC, { day: '2-digit', month: 'short' })} ${hm}` : hm;
  }
  function fmtAgo(ts) {
    if (!ts) return 'belum pernah';
    const s = Math.max(0, Math.floor(Date.now() / 1000 - ts));
    if (s < 60) return `${s} detik lalu`;
    if (s < 3600) return `${Math.floor(s / 60)} menit lalu`;
    if (s < 86400) return `${Math.floor(s / 3600)} jam lalu`;
    return `${Math.floor(s / 86400)} hari lalu`;
  }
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
        <h2 style="font-size:17px">${esc(T(title))}</h2>
        <p style="margin:0">${body}</p>
        ${note ? `<p class="small muted" style="margin:0">${note}</p>` : ''}
        <div class="foot">
          <button type="button" class="btn" id="cm-no">${esc(T('Batal'))}</button>
          <button type="button" class="btn ${danger ? 'danger solid' : 'primary'}" id="cm-yes">${esc(T(okText))}</button>
        </div>
      </div></div>`;
    $('#cm-no').onclick = closeModal;
    $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg')) closeModal(); });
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
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : {},
      body: body ? JSON.stringify(body) : undefined,
    });
    let data = null;
    try { data = await res.json(); } catch {}
    if (res.status === 401 && url !== '/api/login') {
      showLogin();
      throw new Error('Sesi berakhir, silakan login ulang');
    }
    if (!res.ok) throw new Error(data?.error || `HTTP ${res.status}`);
    return data;
  }

  /* ================= state ================= */
  const S = {
    routers: new Map(),
    olts: new Map(),
    olt: { id: null, range: 'rt', filter: 'all', search: '', sort: null },
    socket: null,
    view: null,
    filter: '',
    charts: {},
    detail: { id: null, range: 'rt', ifaceId: null },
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
    const root = $('#modal-root');
    if (root) root.innerHTML = '';
    if (S.lastFocus && S.lastFocus.isConnected) {
      try { S.lastFocus.focus(); } catch (_) {}
    }
    S.lastFocus = null;
  }
  function setChartLoading(ids, on) {
    for (const id of ids) document.getElementById(id)?.closest('.chart-card')?.classList.toggle('loading', !!on);
  }
  /** Jadwalkan pembaruan grafik: untuk Realtime ikuti event socket kelompok (router/OLT) agar 100% serempak; rentang lain tiap 1 menit */
  function scheduleCharts(range, fn) {
    clearInterval(chartTimer);
    if (range === 'rt') return;
    chartTimer = setInterval(fn, 60000);
  }
  const syncTimers = { router: null, olt: null };
  function clearSyncTimers() {
    clearTimeout(syncTimers.router); syncTimers.router = null;
    clearTimeout(syncTimers.olt); syncTimers.olt = null;
  }
  const setHtmlIfChanged = (el, html) => {
    if (!el || el.dataset.prevHtml === html) return false;
    el.dataset.prevHtml = html;
    el.innerHTML = html;
    return true;
  };

  /* ================= tema ================= */
  function toggleTheme() {
    const t = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    ls.set('msm-theme', t);
    const tc = $('meta[name="theme-color"]');
    if (tc) tc.content = t === 'dark' ? '#0b1120' : '#f8fafc';
    $('#theme-btn').innerHTML = t === 'light' ? ICON.sun : ICON.moon;
    if (S.view === 'detail') renderCharts();
    if (S.view === 'olt') renderOltCharts();
    if (S.view === 'fleet') renderFleetCharts();
  }
  const cssVar = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

  /* ---------- tombol mata untuk semua isian password ---------- */
  const EYE = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const EYE_OFF = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.6 5.1A10.6 10.6 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2M3 3l18 18"/></svg>';
  function addEyes(root) {
    for (const inp of root.querySelectorAll ? root.querySelectorAll('input[type=password]:not([data-eye])') : []) {
      inp.dataset.eye = '1';
      const w = document.createElement('span');
      w.className = 'pw-wrap';
      inp.before(w);
      w.append(inp);
      w.insertAdjacentHTML('beforeend', `<button type="button" class="pw-eye" tabindex="-1" aria-label="Tampilkan password" title="Tampilkan password">${EYE}</button>`);
    }
  }
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) addEyes(n); }).observe(document.body, { childList: true, subtree: true });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.pw-eye');
    if (!b) return;
    e.preventDefault();
    const inp = b.parentElement.querySelector('input');
    const show = inp.type === 'password';
    inp.type = show ? 'text' : 'password';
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
    grid: svg('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>'),
    gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    logout: svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>'),
    sun: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
    moon: svg('<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>'),
    plus: svg('<path d="M12 5v14M5 12h14"/>'),
    check: svg('<path d="M20 6 9 17l-5-5"/>'),
    edit: svg('<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>'),
    trash: svg('<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'),
    back: svg('<path d="m15 18-6-6 6-6"/>'),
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
    tag: svg('<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/>'),
    globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>'),
    clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
    bolt: svg('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
    olt: svg('<rect x="2" y="4" width="20" height="7" rx="1.5"/><rect x="2" y="13" width="20" height="7" rx="1.5"/><path d="M6 7.5h.01M6 16.5h.01M10 7.5h8M10 16.5h8"/>'),
    onu: svg('<rect x="3" y="9" width="18" height="10" rx="2"/><path d="M7 14h.01M11 14h.01M8 9l-2-5M16 9l2-5"/>'),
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
          <div class="side-brand"><a href="#/" style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">${logo()}<span><b data-brand-name data-notr>${esc(S.brand.name)}</b><small data-brand-sub data-notr${S.brand.sub ? '' : ' hidden'}>${esc(S.brand.sub)}</small></span></a><button type="button" class="side-close" id="side-close" title="Tutup menu" aria-label="Tutup menu">✕</button></div>
          <nav class="side-nav" id="nav">
            <div class="side-label">Menu</div>
            <a href="#/" data-nav="fleet" title="Dashboard" aria-label="Dashboard">${ICON.dash}<span class="nl">Dashboard</span></a>
            <a href="#/routers" data-nav="router" title="Router" aria-label="Router">${ICON.router}<span class="nl">Router</span><span class="side-badge" id="side-count"></span></a>
            <a href="#/olts" data-nav="olt" title="OLT" aria-label="OLT">${ICON.olt}<span class="nl">OLT</span><span class="side-badge" id="side-olt"></span></a>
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
          <main id="view"></main>
        </div>
      </div>`;
    const shell = $('#shell');
    const narrow = () => window.matchMedia('(max-width: 960px)').matches;
    if (wasNoside || (!narrow() && ls.get('msm-side') === '0')) shell.classList.add('noside');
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

  async function startApp() {
    S.started = true;
    renderShell();
    try {
      const me = await api('GET', '/api/me');
      S.pollInterval = me.pollInterval;
      S.pingWarn = me.pingWarn || 60;
      S.pingBad = me.pingBad || 150;
      if (me.brand) applyBrand(me.brand);
      const list = await api('GET', '/api/routers');
      S.routers = new Map(list.map((r) => [r.id, r]));
      const ol = await api('GET', '/api/olts').catch(() => []);
      S.olts = new Map(ol.map((o) => [o.id, o]));
    } catch (e) {
      return;
    }
    connectSocket();
    route();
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
    el.textContent = all.length ? (down ? `${down} off` : all.length) : '';
    el.classList.toggle('bad', down > 0);
    el.title = all.length ? `${all.length} router · ${down} offline` : '';
    const ob = $('#side-olt');
    if (ob) {
      const ol = [...S.olts.values()];
      const od = ol.filter((o) => o.status === 'down').length;
      ob.textContent = ol.length ? (od ? `${od} off` : ol.length) : '';
      ob.classList.toggle('bad', od > 0);
    }
  }

  function setLiveState(connected) {
    const el = $('#live');
    if (!el) return;
    el.classList.toggle('on', connected);
    el.classList.toggle('off', !connected);
    const sp = $('span', el);
    if (sp) sp.textContent = connected ? 'Live' : 'Terputus…';
    el.title = connected ? T('Koneksi live ke server') : T('Koneksi terputus, menyambung ulang…');
  }

  function connectSocket() {
    const sock = io({ withCredentials: true });
    S.socket = sock;
    sock.on('connect', () => setLiveState(true));
    sock.on('disconnect', () => setLiveState(false));
    sock.on('connect_error', (err) => {
      setLiveState(false);
      if (err.message === 'unauthorized') showLogin();
    });
    const applyRouterBatch = (list, isFull = false) => {
      if (!Array.isArray(list) || !list.length) return;
      const prevDetailUpd = S.view === 'detail' ? S.routers.get(S.detail.id)?.updated_at : null;
      if (isFull) {
        const nextIds = new Set(list.map((d) => d.id));
        for (const id of [...S.routers.keys()]) if (!nextIds.has(id)) S.routers.delete(id);
      }
      for (const d of list) S.routers.set(d.id, d);
      S.lastUpd = Date.now();
      drawSideRouters();
      if (S.view === 'fleet') {
        updateDash();
        headerSub();
        if (S.fleet.range === 'rt') renderFleetCharts(true, 'router');
      } else if (S.view === 'routers') {
        for (const d of list) updateList(d);
      } else if (S.view === 'detail') {
        const d = S.routers.get(S.detail.id);
        if (!d && isFull) { location.hash = '#/routers'; return; }
        if (d) {
          updateDetail(d);
          if (S.detail.range === 'rt' && d.updated_at !== prevDetailUpd) renderCharts(null, true);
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
        drawOltSummary();
        headerSub();
        if (S.fleet.range === 'rt') renderFleetCharts(true, 'olt');
      }
    };
    sock.on('routers:batch', (list) => applyRouterBatch(list, true));
    sock.on('olts:batch', applyOltBatch);
    sock.on('router:update', (d) => applyRouterBatch([d], false));
    sock.on('olt:update', (d) => applyOltBatch([d]));
    sock.on('olt:removed', (id) => {
      S.olts.delete(id);
      drawSideRouters();
      if (S.view === 'olts') drawOltList();
      else if (S.view === 'olt' && S.olt.id === id) location.hash = '#/olts';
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
    clearSyncTimers();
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
    else if (h.startsWith('#/settings')) { navKey = 'settings'; renderSettings(); }
    else renderDashboard();
    $$('#nav > a').forEach((a) => a.classList.toggle('on', a.dataset.nav === navKey));
    drawSideRouters();
    $('#shell')?.classList.remove('side-open');
    const titles = { fleet: 'Dashboard', settings: 'Pengaturan', router: 'Router', olt: 'OLT' };
    const om = h.match(/^#\/olt\/(\d+)/);
    $('#top-title').innerHTML = m
      ? `<a href="#/routers" class="big">Router</a><span class="sep">/</span><b class="big">${esc(S.routers.get(Number(m[1]))?.name || 'Router')}</b>`
      : om
        ? `<a href="#/olts" class="big">OLT</a><span class="sep">/</span><b class="big" id="top-olt">${esc(S.olts.get(Number(om[1]))?.name || 'OLT')}</b>`
        : `<b class="big">${titles[navKey]}</b>`;
    window.I18N?.apply?.($('#app'));
    window.scrollTo(0, 0);
  }
  window.addEventListener('hashchange', route);

  /* ================= fleet overview ================= */
  const RANGES = [['rt', 'Realtime'], ['1h', '1 jam'], ['6h', '6 jam'], ['12h', '12 jam'], ['24h', '24 jam'], ['7d', '7 hari'], ['30d', '30 hari'], ['1y', '1 tahun']];

  function renderDashboard() {
    S.view = 'fleet';
    S.fleet = S.fleet || { range: 'rt', status: 'all' };
    const F = S.fleet;
    $('#view').innerHTML = `
      <div class="page">
        <div class="section-head dsec"><h2>${ICON.router}Router</h2><span class="dash-upd">${ICON.clock}<span id="f-sub">–</span></span><a class="btn sm" href="#/routers">Lihat router</a></div>
        <div class="minis fleet-minis" id="f-sum"></div>
        <div id="f-olt-sec" hidden>
          <div class="section-head dsec"><h2>${ICON.olt}OLT & ONU</h2><a class="btn sm" href="#/olts">Lihat OLT</a></div>
          <div class="minis fleet-minis" id="f-olt"></div>
        </div>
        <div class="traffic-row">
          <div class="card chart-card tchart">
            <div class="card-head"><h3>Network Traffic</h3>
              <label class="range-pick" title="Rentang waktu untuk semua grafik di halaman ini">${ICON.clock}<select id="f-range">${RANGES.map(([k, l]) => `<option value="${k}" ${F.range === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
            <div class="chart-box"><canvas id="fc-wan"></canvas></div>
          </div>
          <div class="card tstats" id="f-tstats"></div>
        </div>
        <div class="chart-grid" id="f-cgrid">
          <div class="card chart-card"><div class="card-head"><h3>Total User Aktif</h3></div><div class="chart-box"><canvas id="fc-users"></canvas></div><div class="chart-foot"><div class="pstat" id="fc-users-stat"></div></div></div>
          <div class="card chart-card" id="fc-onl-card" hidden><div class="card-head"><h3>ONU Online</h3></div><div class="chart-box"><canvas id="fc-onl"></canvas></div><div class="chart-foot"><div class="pstat" id="fc-onl-stat"></div></div></div>
        </div>
      </div>`;
    initPickers($('#view'));
    $('#f-range').onchange = (e) => {
      F.range = e.target.value;
      renderFleetCharts();
    };
    drawSummary();
    drawOltSummary();
    renderFleetCharts();
  }

  function renderRouters() {
    S.view = 'routers';
    S.fleet = S.fleet || { range: 'rt', status: 'all' };
    const F = S.fleet;
    $('#view').innerHTML = `
      <div class="page">
        <div class="card list-card">
          <div class="card-head list-head">
            <div class="lh-top">
              <div class="lh-title"><span class="lh-ic">${ICON.router}</span><h3>Daftar router</h3></div>
              <button class="btn primary lh-add" id="f-add">${ICON.plus}<span>Tambah router</span></button>
            </div>
            <div class="toolbar">
              <div class="seg" id="f-status">
                ${[['all', 'Semua'], ['up', 'Online'], ['down', 'Offline']].map(([k, l]) => `<button data-s="${k}" class="${F.status === k ? 'on' : ''}">${l}</button>`).join('')}
              </div>
            </div>
          </div>
          <div class="rlist v3">
            <div class="rrow rhead" id="f-rhead"></div>
            <div id="f-list"></div>
          </div>
        </div>
      </div>`;
    $('#f-add').onclick = () => openRouterForm();
    $$('#f-status button').forEach((b) => {
      b.onclick = () => {
        F.status = b.dataset.s;
        PG.reset('routers');
        $$('#f-status button').forEach((x) => x.classList.toggle('on', x === b));
        drawList();
      };
    });
    $('#f-rhead').onclick = (e) => {
      const h = e.target.closest('[data-s]');
      if (!h) return;
      const k = h.dataset.s;
      const asc = k === 'name';
      S.routerSort = S.routerSort?.k === k ? (S.routerSort.dir === (asc ? 1 : -1) ? { k, dir: asc ? -1 : 1 } : null) : { k, dir: asc ? 1 : -1 };
      PG.reset('routers');
      drawList();
    };
    headerSub();
    drawList();
  }

  // ringkasan di kartu header (Dashboard & Router)
  function headerSub() {
    const sub = $('#f-sub');
    if (S.view === 'fleet') {
      if (!sub) return;
      const t = S.lastUpd;
      sub.textContent = t ? `Update terakhir ${new Date(t).toLocaleTimeString(LOC, { hour12: false }).replace(/\./g, ':')}` : 'Menunggu data…';
      return;
    }
    const all = [...S.routers.values()];
    const down = all.filter((r) => r.status === 'down').length;
    if (sub) sub.textContent = all.length ? `${all.length} router dipantau` : 'Belum ada router';
    const bd = $('#f-badge');
    if (bd) bd.innerHTML = !all.length ? '' : down ? `<span class="badge down">${down} offline</span>` : '<span class="badge up">Semua online</span>';
  }

  // ringkasan gabungan semua OLT di Dashboard (download & upload selalu terpisah)
  function drawOltSummary() {
    const sec = $('#f-olt-sec');
    if (!sec) return;
    const list = [...S.olts.values()];
    sec.hidden = !list.length;
    const card = $('#fc-onl-card');
    if (card) card.hidden = !list.length;
    $('#f-cgrid')?.classList.toggle('solo', !list.length);
    if (!list.length) return;
    const up = list.filter((o) => o.status === 'up');
    const sumS = (k) => up.reduce((a, o) => a + (o.summary?.[k] || 0), 0);
    const total = sumS('total'), online = sumS('online'), offline = sumS('offline');
    const thr = list[0].thr || THR0;
    const pick = (fn, better) => up.filter((o) => fn(o) !== null && fn(o) !== undefined).sort((a, b) => better(fn(a), fn(b)))[0];
    const worstO = pick((o) => o.summary?.worst?.rx, (a, b) => a - b);
    const hotO = pick((o) => o.summary?.hottest?.temp, (a, b) => b - a);
    const worst = worstO?.summary.worst, hot = hotO?.summary.hottest;
    const hasUp = up.some((o) => isNum(o.uplink?.rx));
    const dl = hasUp ? up.reduce((a, o) => a + (o.uplink?.rx || 0), 0) : null;
    const ul = hasUp ? up.reduce((a, o) => a + (o.uplink?.tx || 0), 0) : null;

    const one = list.length === 1 ? list[0] : null;
    const go = (o, tab, filter, sort) => (o ? `data-olt="${o.id}" data-tab="${tab}" data-f="${filter || 'all'}" data-sort="${sort || ''}"` : 'data-go="#/olts"');
    const m = (cls, icon, l, v, sub, link) =>
      `<div class="mini v2 click ${cls}" ${link} role="button" tabindex="0"><div class="mi-top"><span class="l">${l}</span><span class="mi">${icon}</span></div><b>${v}</b><small>${sub || '&nbsp;'}</small></div>`;
    const oltDown = list.length - up.length;
    const weak = sumS('weak'), warn = sumS('warn');
    const wcls = !worst ? '' : { bad: 'hot', warn: 'warnc', ok: 'ok' }[rxCls(worst.rx, thr)];
    const hcls = !hot ? '' : { bad: 'hot', warn: 'warnc' }[tmpCls(hot.temp, thr)] || '';
    setHtmlIfChanged($('#f-olt'), [
      m(!up.length ? 'hot' : offline ? '' : total ? 'ok' : '', ICON.onu, 'ONU online', up.length ? `${fmtNum(online)} / ${fmtNum(total)}` : '–',
        oltDown ? `<span class="t-bad">${oltDown} OLT offline</span>` : `${list.length} OLT online`, go(one, 'info', 'online')),
      m(offline ? 'hot' : 'ok', ICON.alert, 'ONU offline', fmtNum(offline), offline ? `dying-gasp ${sumS('dyingGasp')} · LOS ${sumS('los')}` : 'tidak ada', go(one, 'running', 'offline')),
      m(weak ? 'hot' : warn ? 'warnc' : 'ok', ICON.signal, 'Redaman buruk', fmtNum(weak),
        worst ? `terburuk ${esc(worst.name)} <span class="t-${wcls === 'hot' ? 'bad' : wcls === 'warnc' ? 'warn' : 'ok'}">${fmtDbm(worst.rx)}</span>` : `≤ ${thr.onuRxBad} dBm`, go(worstO || one, 'optical', 'all', 'rx')),
      m('', ICON.updown, 'Trafik uplink', duo(dl, ul), `gabungan ${up.length} OLT`, go(one, 'overview')),
    ].join(''));
  }

  // klik kartu OLT di Dashboard -> buka OLT dengan tab & filter yang sesuai
  document.addEventListener('click', (e) => {
    const c = e.target.closest('#f-olt .mini.click, #f-sum .mini.click');
    if (!c) return;
    if (c.dataset.go) return (location.hash = c.dataset.go);
    const id = Number(c.dataset.olt);
    const k = c.dataset.sort;
    S.olt = { id, range: 'rt', filter: c.dataset.f || 'all', search: '', tab: c.dataset.tab, sort: k ? { k, dir: k === 'temp' ? -1 : 1 } : null };
    PG.reset('onus'); PG.reset('oev');
    location.hash = `#/olt/${id}${c.dataset.tab === 'overview' ? '' : '/' + c.dataset.tab}`;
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
    const t = fleetTotals();
    setLiveTraffic('#f-tstats', t.hasWan ? t.rx : 0, t.hasWan ? t.tx : 0);
  }

  function updateList(d) {
    headerSub();
    const el = $(`.rrow[data-id="${d.id}"]`);
    if (!el || !el.classList.contains(d.status)) return drawList();
    el.innerHTML = rowInner(d);
  }

  const ROUTER_COLS = [
    ['name', 'Router', ''],
    ['ping', 'Ping · loss', 'num'],
    ['cpu', 'CPU', ''],
    ['ram', 'RAM', ''],
    ['temp', 'Suhu', 'num'],
    ['pppoe', 'PPPoE', 'num'],
    ['hotspot', 'Hotspot', 'num'],
    ['rx', 'Download', 'num'],
    ['tx', 'Upload', 'num'],
    ['uptime', 'Uptime', 'num'],
  ];

  function drawRouterHead() {
    const hd = $('#f-rhead');
    if (!hd) return;
    const html = ROUTER_COLS.map(([k, l, cls]) => `<div data-s="${k}" class="${cls}${S.routerSort?.k === k ? ' sorted' : ''}">${l}${S.routerSort?.k === k ? (S.routerSort.dir === 1 ? ' ↑' : ' ↓') : ''}</div>`).join('');
    if (hd.dataset.h !== html) { hd.innerHTML = html; hd.dataset.h = html; }
  }

  function sortedRouters() {
    const order = { down: 0, unknown: 1, up: 2, disabled: 3 };
    const f = S.filter.trim().toLowerCase();
    const st = S.fleet?.status || 'all';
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

  function fmtPing(p, withLoss = true) {
    if (!p || (p.ms === null && !p.loss)) return '<span class="muted">–</span>';
    if (p.ms === null) return '<span class="ping bad">timeout</span>';
    const cls = p.loss > 0 || p.ms >= PB() ? 'bad' : p.ms >= PW() ? 'warn' : 'ok';
    const ms = p.ms < 10 ? p.ms.toFixed(1) : Math.round(p.ms);
    return `<span class="ping ${cls}">${ms} ms</span>${withLoss && p.loss > 0 ? `<small class="loss">loss ${p.loss}%</small>` : ''}`;
  }

  const avgOf = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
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
    const topTemp = maxBy(tempOf);
    const one = all.length === 1 ? all[0] : null;
    const link = one ? `#/router/${one.id}` : '#/routers';
    const m = (cls, icon, l, v, sub) =>
      `<div class="mini v2 click ${cls}" data-go="${link}" role="button" tabindex="0"><div class="mi-top"><span class="l">${l}</span><span class="mi">${icon}</span></div><b>${v}</b><small>${sub || '&nbsp;'}</small></div>`;
    setHtmlIfChanged(el, [
      m(down.length ? 'hot' : all.length ? 'ok' : '', ICON.router, 'Router online', `${up.length} / ${all.length}`,
        down.length ? `<span class="t-bad">offline: ${esc(down.map((r) => r.name).join(', '))}</span>` : 'semua online'),
      m('', ICON.users, 'User aktif', fmtNum(pppoe + hs), `PPPoE ${fmtNum(pppoe)} · Hotspot ${fmtNum(hs)}`),
      m('', ICON.updown, 'Trafik WAN', duo(hasWan ? rx : null, hasWan ? tx : null), `gabungan ${wanCount} WAN`),
      (() => {
        const mem = (r) => pct(r.resource?.memUsed, r.resource?.memTotal);
        const tc = maxBy((r) => r.resource?.cpu), tm = maxBy(mem);
        const c = tc?.resource.cpu, rm = tm ? mem(tm) : null;
        const cls = (isNum(c) && c >= 80) || (isNum(rm) && rm >= 90) ? 'hot' : (isNum(c) && c >= 60) || (isNum(rm) && rm >= 80) ? 'warnc' : isNum(c) ? 'ok' : '';
        const val = `${isNum(c) ? fmtPct(c) : '–'} <i class="cr-sep">·</i> ${isNum(rm) ? fmtPct(rm) : '–'}`;
        const t = topTemp ? `suhu ${fmtTemp(tempOf(topTemp))}` : '';
        const sub = up.length > 1 && tc ? `tertinggi ${esc(tc.name)}${t ? ' · ' + t : ''}` : t || 'CPU · RAM';
        return m(cls, ICON.cpu, 'CPU · RAM', val, sub);
      })(),
    ].join(''));
    headerSub();
  }

  function miniBar(p) {
    return `<div class="mbar"><div class="bar"><i class="${level(p)}" style="width:${isNum(p) ? Math.min(100, p) : 0}%"></i></div><span>${fmtPct(p)}</span></div>`;
  }

  // pesan error singkat untuk tabel ("Timeout: router tidak merespon SNMP" -> "Timeout")
  function shortErr(e) {
    const t = String(e || '').split(/[:(]/)[0].trim();
    return t.length > 22 ? t.slice(0, 20) + '…' : t || 'Error';
  }

  function rowInner(r) {
    const res = r.resource || {};
    // Router yang down tetap menampilkan nilai terakhirnya bersama status & badge down
    const hasData = r.status === 'up' || r.status === 'down' || !!r.updated_at;
    const info = [r.host, r.info?.board, r.info?.ros_version && `RouterOS ${r.info.ros_version}`].filter(Boolean).join(' · ');
    const wanName = r.wan?.names?.length ? r.wan.names.join(' + ') : '';
    const dash = '<span class="muted">–</span>';
    const p = r.ping;
    const pingTxt = !p || (p.ms === null && !p.loss) ? dash
      : p.ms === null ? '<span class="ping bad">timeout</span>'
      : `<span class="ping ${p.loss > 0 || p.ms >= PB() ? 'bad' : p.ms >= PW() ? 'warn' : 'ok'}">${p.ms < 10 ? p.ms.toFixed(1) : Math.round(p.ms)} ms</span>`;
    const bar = (v) => (isNum(v) ? `<span class="cbar"><b>${fmtPct(v)}</b><i class="bar"><i class="${level(v)}" style="width:${Math.min(100, v)}%"></i></i></span>` : dash);
    const sub = r.status === 'down' && r.last_error ? `<span class="err" title="${esc(r.last_error)}">${esc(shortErr(r.last_error))}</span>` : esc(r.host);
    return `
      <div class="r-name onu-cell" title="${esc(info)}"><span class="dot ${r.status}"></span>
        <span class="onu-id"><b>${esc(r.name)}</b><span class="sub mono">${sub}</span></span>
        <span class="badge ${r.status} r-badge">${STATUS_TXT[r.status] || r.status}</span>
      </div>
      <div class="num" data-l="Ping">${pingTxt}${p && p.loss > 0 && p.ms !== null ? ` <span class="t-bad lossx" title="Packet loss">${p.loss}%</span>` : ''}</div>
      <div data-l="CPU">${hasData ? bar(res.cpu) : dash}</div>
      <div data-l="RAM">${hasData ? bar(pct(res.memUsed, res.memTotal)) : dash}</div>
      <div class="num" data-l="Suhu">${hasData ? fmtTemp(tempOf(r)) : dash}</div>
      <div class="num" data-l="PPPoE">${hasData ? fmtNum(r.counts?.pppoe) : dash}</div>
      <div class="num" data-l="Hotspot">${hasData ? fmtNum(r.counts?.hotspot) : dash}</div>
      <div class="num rx" data-l="Download" title="${esc(wanName)}">${hasData && r.uplink ? `↓ ${fmtBps(r.uplink.rx)}` : dash}</div>
      <div class="num tx" data-l="Upload" title="${esc(wanName)}">${hasData && r.uplink ? `↑ ${fmtBps(r.uplink.tx)}` : dash}</div>
      <div class="num" data-l="Uptime">${r.status === 'down' ? offFor(r.last_seen) : hasData ? fmtClock(res.uptime) : dash}</div>`;
  }

  function drawList() {
    const box = $('#f-list');
    if (!box) return;
    drawRouterHead();
    const list = sortedRouters();
    if ($('#f-count')) $('#f-count').textContent = `(${S.routers.size})`;
    if (!S.routers.size) {
      box.innerHTML = `<div class="empty-list"><h3>Belum ada router</h3><p class="muted">Tambahkan router MikroTik pertama Anda untuk mulai memantau.</p>
        <button class="btn primary" onclick="document.getElementById('f-add').click()">${ICON.plus}<span>Tambah router</span></button></div>`;
      PG.put(box, null);
      return;
    }
    const pg = PG.slice('routers', list, 20);
    PG.on('routers', drawList);
    box.innerHTML =
      pg.rows.map((r) => `<a class="rrow ${r.status}" href="#/router/${r.id}" data-id="${r.id}">${rowInner(r)}</a>`).join('') ||
      `<div class="empty-list muted">Tidak ada router yang cocok.</div>`;
    PG.put(box, pg);
  }



  async function renderFleetCharts(live, group = 'all') {
    const range = S.fleet.range;
    const doRouter = group === 'all' || group === 'router';
    const doOlt = group === 'all' || group === 'olt';
    if (!live) for (const k of ['fwan', 'fusers', 'fres', 'ftemp', 'fping', 'fonl']) { S.charts[k]?.destroy(); delete S.charts[k]; }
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
          const rt = await api('GET', '/api/fleet/realtime');
          h = { bucket: rt.bucket, since: null, resource: rt.rows, wan: rt.rows };
        } else {
          h = await api('GET', `/api/fleet/history?range=${range}`);
        }
      } catch (e) {
        if (!live) setChartLoading(['fc-wan', 'fc-users', 'fc-onl'], false);
        return;
      }
      if (!live) setChartLoading(['fc-wan', 'fc-users'], false);
      if (S.view !== 'fleet' || S.fleet.range !== range) { setChartLoading(['fc-onl'], false); return; }
      const w = fillTimeline({ bucket: h.bucket, since: h.since, offset: h.offset, rows: h.wan });
      const r = fillTimeline({ bucket: h.bucket, since: h.since, offset: h.offset, rows: h.resource });
      const wl = w.map((x) => labelFn(x.t));
      const rl = r.map((x) => labelFn(x.t));
      setChart('fwan', 'fc-wan', wl, trafficSets(w), fmtBps, { wide: true, legendBottom: true });
      const ft = fleetTotals();
      trafficStats('#f-tstats', w, h.bucket, range, { rx: ft.hasWan ? ft.rx : 0, tx: ft.hasWan ? ft.tx : 0 }, 'Semua WAN', true);
      setChart('fusers', 'fc-users', rl, [ds('PPPoE', r.map((x) => x.pppoe), '--rx'), ds('Hotspot', r.map((x) => x.hotspot), '--c4')], (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–'), { y: { ticks: { precision: 0 } } });
      usersStat('fc-users-stat', r);
    }
    if (doOlt) {
      if (S.olts.size) {
        const hr = range === 'rt' ? '1h' : range === '1y' ? '30d' : range;
        const oh = await api('GET', `/api/olt-fleet/history?range=${hr}`).catch(() => null);
        if (!live) setChartLoading(['fc-onl'], false);
        if (!oh || S.view !== 'fleet' || S.fleet.range !== range) return;
        const orows = fillTimeline(oh);
        const ol = orows.map((x) => axisLabel(x.t, hr));
        setChart('fonl', 'fc-onl', ol, [ds('Online', orows.map((x) => x.online), '--ok-dot'), ds('Total', orows.map((x) => x.total), '--muted')], (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–'), { y: { ticks: { precision: 0 } } });
        const on = orows.map((x) => x.online).filter(isNum);
        statBox('fc-onl-stat', on.length ? [['Sekarang', fmtNum(on[on.length - 1])], ['Terendah', fmtNum(Math.min(...on)), Math.min(...on) < Math.max(...on) ? 'warn' : ''], ['Tertinggi', fmtNum(Math.max(...on))]] : []);
      } else if (!live) setChartLoading(['fc-onl'], false);
    }
  }

  // CPU & RAM: skala Y menyesuaikan data (tidak selalu 0–100%) + ringkasan di kepala kartu
  function resChart(key, canvasId, labels, rows, memLabel = 'RAM') {
    const cpu = rows.map((x) => (isNum(x.cpu) ? x.cpu : null));
    const mem = rows.map((x) => (isNum(x.mem) ? x.mem : null));
    const all = [...cpu, ...mem].filter(isNum);
    const top = all.length ? Math.max(...all) : 0;
    let max = Math.min(100, Math.max(20, Math.ceil((top * 1.3 + 2) / 10) * 10));
    const stp = max <= 20 ? 5 : max <= 60 ? 10 : 20;
    max = Math.min(100, Math.ceil(max / stp) * stp);
    const f = (v) => (isNum(v) ? `${Math.round(v)}%` : '–');
    const cd = ds('CPU', cpu, '--accent'), md = ds(memLabel, mem, '--c3');
    cd.unit = md.unit = '%';
    setChart(key, canvasId, labels, [cd, md], (v) => (isNum(v) ? `${Math.round(v)}` : '–'),
      { y: { min: 0, max, ticks: { stepSize: stp } } });
    const st = document.getElementById(`${canvasId}-stat`);
    if (st) {
      const c = cpu.filter(isNum);
      const m = mem.filter(isNum);
      const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
      const cls = (v) => (v >= 90 ? 'bad' : v >= 75 ? 'warn' : '');
      st.innerHTML = c.length
        ? `<span><small>CPU rata-rata</small><b>${f(avg(c))}</b></span><span class="${cls(Math.max(...c))}"><small>CPU maks</small><b>${f(Math.max(...c))}</b></span>${m.length ? `<span class="${cls(avg(m))}"><small>${memLabel}</small><b>${f(m[m.length - 1] ?? avg(m))}</b></span>` : ''}`
        : '';
    }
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
    setChart('daily', 'c-daily', lab, [bar('Download', 'rx', '--rx'), bar('Upload', 'tx', '--tx')], (v) => (isNum(v) ? fmtBytes(v) : '–'), { y: { ticks: { maxTicksLimit: 5 } }, emptyText: 'Belum ada data pemakaian WAN' });
    if ($('#c-daily-sub')) $('#c-daily-sub').textContent = `Total data WAN per hari · ${days} hari terakhir`;
    const rx = rows.map((r) => r.rx).filter(isNum), tx = rows.map((r) => r.tx).filter(isNum);
    const last = rows[rows.length - 1];
    const avg = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const f = (v) => (isNum(v) ? fmtBytes(v) : '–');
    statBox('c-daily-stat', rx.length ? [['Hari ini ↓', f(last.rx)], ['Hari ini ↑', f(last.tx)], ['Rata-rata ↓', f(avg(rx))], ['Rata-rata ↑', f(avg(tx))]] : []);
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
    setChart(key, canvasId, labels, sets, (v) => (isNum(v) ? `${Math.round(v)}` : '–'),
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
  function usersStat(id, rows) {
    const last = (k) => { for (let i = rows.length - 1; i >= 0; i--) if (isNum(rows[i][k])) return rows[i][k]; return null; };
    const tot = rows.map((x) => (isNum(x.pppoe) || isNum(x.hotspot) ? (x.pppoe || 0) + (x.hotspot || 0) : null)).filter(isNum);
    const f = (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–');
    statBox(id, tot.length ? [['PPPoE', f(last('pppoe'))], ['Hotspot', f(last('hotspot'))], ['Total', f(isNum(last('pppoe')) || isNum(last('hotspot')) ? (last('pppoe') || 0) + (last('hotspot') || 0) : null)]] : []);
  }
  function tempStat(id, vals) {
    const v = vals.filter(isNum);
    const f = (x) => (isNum(x) ? `${(Math.round(x * 10) / 10).toString().replace('.', ',')}°C` : '–');
    const cls = (x) => (x >= 70 ? 'bad' : x >= 60 ? 'warn' : '');
    const avg = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
    statBox(id, v.length ? [['Rata-rata', f(avg), cls(avg)], ['Maks', f(Math.max(...v)), cls(Math.max(...v))], ['Min', f(Math.min(...v))]] : []);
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
    const fmtMs = (v) => (isNum(v) ? `${v < 10 ? (Math.round(v * 10) / 10).toString().replace('.', ',') : Math.round(v)} ms` : '–');
    setChart(key, canvasId, labels, [lat, lossDs], fmtMs, { y1: true, legendBottom: true });
    // ringkasan di kepala kartu
    const st = document.getElementById(`${canvasId}-stat`);
    if (st) {
      const v = ms.filter(isNum);
      const lv = rows.map((x) => x.ping_loss).filter(isNum);
      const avgMs = v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
      const avgLoss = lv.length ? lv.reduce((a, b) => a + b, 0) / lv.length : null;
      st.innerHTML = v.length
        ? `<span><small>Rata-rata</small><b>${fmtMs(avgMs)}</b></span><span><small>Maks</small><b>${fmtMs(Math.max(...v))}</b></span><span class="${avgLoss > 0 ? 'bad' : 'ok'}"><small>Loss</small><b>${(Math.round(avgLoss * 10) / 10).toString().replace('.', ',')}%</b></span>`
        : '';
    }
  }


  /* ================= detail router ================= */
  async function renderDetail(id) {
    S.view = 'detail';
    if (S.detail.id !== id) { S.detail = { id, range: S.detail.range || 'rt', ifaceId: null, ifacePicked: false }; PG.reset('rev'); PG.reset('ifaces'); }
    const r = S.routers.get(id);
    if (!r) {
      $('#view').innerHTML = `<div class="page"><a href="#/routers">← Kembali</a><div class="card">Router tidak ditemukan.</div></div>`;
      return;
    }
    $('#view').innerHTML = `
      <div class="page">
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
        <div class="err-bar" id="d-err"></div>
        <div class="dgrid">
          <div class="minis" id="d-kpis"></div>
          <div class="card sys">
            <div class="card-head"><div><h3>MikroTik</h3><div class="sub" id="d-model"></div></div></div>
            <div class="inset">
              <div class="inset-row"><span class="l">${ICON.tag}Identity</span><b id="d-sys-name">–</b></div>
              <div class="inset-row"><span class="l">${ICON.pulse}Uptime</span><b class="mono" id="d-uptime">–</b></div>
            </div>
            <div class="sbars" id="d-bars"></div>
            <div class="srows" id="d-rows"></div>
          </div>
        </div>
        <div class="traffic-row">
          <div class="card chart-card tchart">
            <div class="card-head nowrap"><h3>Network Traffic</h3>
              <div class="head-tools"><label class="range-pick iface-pick" title="Interface">${ICON.router}<select id="d-iface"></select></label>
              <label class="range-pick" title="Rentang waktu untuk semua grafik di halaman ini">${ICON.clock}<select id="d-range">${RANGES.map(([k, l]) => `<option value="${k}" ${S.detail.range === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div></div>
            <div class="chart-box"><canvas id="c-traffic"></canvas></div>
          </div>
          <div class="card tstats" id="d-tstats"></div>
        </div>
        <div class="chart-grid fgrid">
          <div class="card chart-card"><div class="card-head"><h3>CPU & RAM</h3></div><div class="chart-box"><canvas id="c-res"></canvas></div><div class="chart-foot"><div class="pstat" id="c-res-stat"></div></div></div>
          <div class="card chart-card"><div class="card-head"><h3>Pemakaian Harian</h3></div><div class="chart-box"><canvas id="c-daily"></canvas></div><div class="chart-foot"><div class="pstat" id="c-daily-stat"></div></div></div>
          <div class="card chart-card"><div class="card-head"><h3>User Aktif</h3></div><div class="chart-box"><canvas id="c-users"></canvas></div><div class="chart-foot"><div class="pstat" id="c-users-stat"></div></div></div>
          <div class="card chart-card"><div class="card-head"><h3>Ping</h3></div><div class="chart-box"><canvas id="c-ping"></canvas></div><div class="chart-foot"><div class="pstat" id="c-ping-stat"></div></div></div>
        </div>
        <div class="card">
          <div class="card-head if-head">
            <h3>Interface</h3>
            <button class="btn" id="d-if-set" title="Atur interface" aria-label="Atur interface">${ICON.gear}<span>Atur interface</span></button>
          </div>
          <div class="table-wrap"><table class="iftable">
            <thead><tr><th>Interface</th><th class="hide-sm">Tipe</th><th>Status</th><th class="num">↓ Download</th><th class="num">↑ Upload</th></tr></thead>
            <tbody id="d-ifaces"></tbody>
          </table></div>
        </div>
        <div class="card list-card">
          <div class="card-head"><h3>Riwayat Kejadian</h3></div>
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
      S.detail.range = e.target.value;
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

  // uptime gaya "1d 22:38:56"
  function fmtClock(sec) {
    if (!isNum(sec)) return '–';
    const d = Math.floor(sec / 86400);
    const p = (n) => String(n).padStart(2, '0');
    return `${d ? d + 'd ' : ''}${p(Math.floor((sec % 86400) / 3600))}:${p(Math.floor((sec % 3600) / 60))}:${p(Math.floor(sec % 60))}`;
  }

  function detailHeader(r) {
    const i = r.info || {};
    const res = r.resource || {};
    $('#d-name').textContent = r.name;
    $('#d-ic').className = `rbar-ic ${r.status}`;
    const dSt = STATUS_TXT[r.status] || r.status;
    $('#d-badge').innerHTML = `<span class="st-pill ${r.status}" title="${dSt}" aria-label="${dSt}"><i class="st-dot"></i><span class="st-txt">${dSt}</span></span>`;
    $('#d-host').textContent = `${r.host}:${r.port}`;
    $('#d-model').textContent = [i.board || i.model, i.ros_version && `RouterOS ${i.ros_version}`].filter(Boolean).join(' · ') || 'Menunggu data router…';
    $('#d-sys-name').textContent = i.sys_name || r.name;
    $('#d-uptime').textContent = fmtClock(res.uptime);
    const memP = pct(res.memUsed, res.memTotal);
    const diskP = pct(res.diskUsed, res.diskTotal);
    const temp = isNum(res.temperature) ? res.temperature : res.cpuTemperature;
    const tempCls = !isNum(temp) ? '' : temp >= 70 ? 'bad' : temp >= 60 ? 'warn' : '';
    const sb = (l, p, size) =>
      `<div class="sbar"><span class="l">${l}</span><div class="bar"><i class="${level(p)}" style="width:${isNum(p) ? Math.min(100, p) : 0}%"></i></div><b class="mono">${size ? `<span class="sz">${size}</span>` : ''}${fmtPct(p)}</b></div>`;
    const size = (u, t) => (isNum(u) && isNum(t) ? `${fmtBytes(u)} / ${fmtBytes(t)}` : '');
    $('#d-bars').innerHTML = sb('CPU', res.cpu) + sb('Memori', memP, size(res.memUsed, res.memTotal)) + sb('Penyimpanan', diskP, size(res.diskUsed, res.diskTotal));
    const row = (l, v) => `<div class="srow"><span>${l}</span><b class="mono">${v}</b></div>`;
    const tTxt = isNum(temp) ? `<span class="${tempCls ? 't-' + (tempCls === 'bad' ? 'bad' : 'warn') : ''}">${fmtTemp(temp)}</span>` : '–';
    const cpuT = isNum(res.temperature) && isNum(res.cpuTemperature) ? ` · CPU ${fmtTemp(res.cpuTemperature)}` : '';
    $('#d-rows').innerHTML = row('Suhu', tTxt + cpuT) + row('Tegangan', fmtVolt(res.voltage));
    $('#d-err').textContent = r.status === 'down' && r.last_error ? r.last_error : '';
  }

  function detailKpis(r) {
    const p = r.ping;
    const wan = r.wan?.names?.length ? r.wan.names.join(' + ') : 'WAN belum terdeteksi';
    const m = (cls, icon, l, v, sub) =>
      `<div class="mini v2 ${cls}"><div class="mi-top"><span class="l">${l}</span><span class="mi">${icon}</span></div><b>${v}</b><small>${sub || '&nbsp;'}</small></div>`;
    const todayB = r.today ? r.today.rx + r.today.tx : null;
    const sla = r.sla?.d30;
    const slaCls = !isNum(sla) ? '' : sla >= 99.5 ? 'ok' : sla >= 98 ? 'warnc' : 'hot';
    const fmtSla = (v) => (isNum(v) ? `${v >= 99.995 ? '100' : v.toFixed(2).replace('.', ',')}%` : '–');
    const pingCls = !p ? '' : p.ms === null || p.loss > 0 || p.ms >= PB() ? 'hot' : p.ms >= PW() ? 'warnc' : '';
    const lossTxt = p && isNum(p.loss) ? `<span class="${p.loss > 0 ? 't-bad' : ''}">loss ${p.loss}%</span>` : '';
    $('#d-kpis').innerHTML = [
      m('', ICON.updown, 'Trafik WAN', duo(r.uplink?.rx, r.uplink?.tx), esc(wan)),
      m('', ICON.swap, 'Pemakaian hari ini', duo(r.today?.rx, r.today?.tx, fmtBytes), isNum(todayB) ? `total ${fmtBytes(todayB)}` : 'sejak 00:00'),
      m('', ICON.users, 'User PPPoE', fmtNum(r.counts?.pppoe), 'sesi aktif'),
      m('', ICON.wifi, 'User Hotspot', fmtNum(r.counts?.hotspot), r.counts?.hotspotSource === 'queue' ? 'perkiraan via queue' : 'sesi aktif'),
      m(pingCls, ICON.pulse, 'Ping', p ? fmtPing(p, false) : '–', p ? `${lossTxt}${lossTxt ? ' · ' : ''}${p.method === 'icmp' ? `ICMP${p.target && p.target !== r.host ? ` ${esc(p.target)}` : ''}` : 'SNMP'}` : 'server → router'),
      m(slaCls, ICON.clock, 'Uptime SLA', fmtSla(sla), r.sla ? `30 hari · 24 jam ${fmtSla(r.sla.d1)}` : 'menghitung…'),
    ].join('');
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
    $('#d-ifaces').innerHTML =
      rows ||
      `<tr><td colspan="5" class="muted" style="text-align:center;padding:22px">Belum ada interface yang dipantau. Klik <b>Atur interface</b> untuk memilih.</td></tr>`;

    // isi pilihan interface untuk grafik
    const sel = $('#d-iface');
    const mon = r.interfaces.filter((f) => f.monitored);
    const wanIf = mon.find((f) => f.is_uplink);
    const prevIf = S.detail.ifaceId;
    if (!mon.find((f) => f.id === S.detail.ifaceId) || (!S.detail.ifacePicked && wanIf && wanIf.id !== S.detail.ifaceId)) {
      S.detail.ifaceId = (wanIf || mon[0])?.id ?? null;
    }
    if (prevIf !== null && prevIf !== S.detail.ifaceId && S.charts.traffic) renderCharts('traffic');

    // status WAN
    const w = r.wan || {};
    const names = (w.names || []).join(' + ');
    if ($('#d-wan-info')) $('#d-wan-info').textContent =
      w.mode === 'manual'
        ? `WAN manual: ${names || 'belum dipilih'}`
        : w.detected
          ? `WAN otomatis dari default route 0.0.0.0/0: ${names}`
          : names
            ? `WAN: ${names} (terakhir terdeteksi) · default route belum terbaca`
            : 'Mendeteksi WAN dari default route…';
    const opts = mon.map((f) => `<option value="${f.id}" ${f.id === S.detail.ifaceId ? 'selected' : ''}>${esc(f.name)}${f.is_uplink ? ' (WAN)' : ''}</option>`).join('');
    if (sel.dataset.opts !== opts) {
      sel.innerHTML = opts || '<option>Tidak ada interface dipantau</option>';
      sel.dataset.opts = opts;
      syncPicker(sel);
    }
  }

  async function onIfaceToggle(e) {
    const mon = e.target.closest('[data-mon]');
    const up = e.target.closest('[data-up]');
    if (e.type === 'change' && mon) {
      try {
        await api('PUT', `/api/interfaces/${mon.dataset.mon}`, { monitored: mon.checked });
      } catch (err) { toast(err.message, true); mon.checked = !mon.checked; }
    } else if (e.type === 'click' && up && !up.disabled) {
      try {
        const res = await api('PUT', `/api/interfaces/${up.dataset.up}`, { is_uplink: !up.classList.contains('on') });
        if (res.switchedManual) toast('Deteksi WAN otomatis dimatikan karena WAN dipilih manual');
      } catch (err) { toast(err.message, true); }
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
      const TXT = { down: 'Offline', up: 'Online kembali', wan: 'WAN berpindah' };
      box.innerHTML = rows.length
        ? rows.map((e) => `<div class="ev ${e.type === 'up' ? 'online' : e.type === 'down' ? 'offline' : 'wan'}"><span class="dot ${e.type === 'down' ? 'down' : e.type === 'up' ? 'up' : 'warn'}"></span>
            <span class="ev-t mono">${fmtTime(e.ts, true)}</span><b>${TXT[e.type] || esc(e.type)}</b><span class="ev-m">${esc(e.detail || '')}</span></div>`).join('')
        : '<div class="empty-list muted">Belum ada kejadian tercatat. Dicatat saat router offline, online kembali, atau WAN berpindah.</div>';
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
  function restoreModal(html) {
    $('#modal-root').innerHTML = `<div class="modal-bg"><div class="modal rs-modal" style="max-width:480px">${html}</div></div>`;
    const c = $('#rs-cancel');
    if (c) c.onclick = () => ($('#modal-root').innerHTML = '');
  }
  function restoreUpload(file) {
    restoreModal(`<h2 style="font-size:17px">Memeriksa backup</h2>
      <div class="muted small">${esc(file.name)} · ${fmtBytes(file.size)}</div>
      <div class="rs-bar"><i id="rs-prog" style="width:0%"></i></div><div class="muted small" id="rs-st">Mengunggah… 0%</div>`);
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
      if (x.status !== 200 || !d) return restoreModal(`<h2 style="font-size:17px">Backup tidak bisa dipakai</h2><p class="t-bad">${esc(d?.error || `HTTP ${x.status}`)}</p>
        <div class="foot"><button type="button" class="btn" id="rs-cancel">Tutup</button></div>`);
      restoreModal(`<h2 style="font-size:17px">Pulihkan dari backup?</h2>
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
        restoreModal(`<h2 style="font-size:17px">Memulihkan…</h2><div class="muted small" id="rs-st">Database diganti, aplikasi sedang dijalankan ulang.</div><div class="rs-bar busy"><i></i></div>`);
        S.socket?.disconnect();
        const t0 = Date.now();
        await new Promise((r) => setTimeout(r, 2500));
        for (;;) {
          try { const r = await fetch('/api/setup', { cache: 'no-store' }); if (r.ok) break; } catch (_) {}
          if (Date.now() - t0 > 90000) { const st = $('#rs-st'); if (st) st.textContent = 'Aplikasi belum menyala lagi. Cek di VPS: sudo systemctl status noc-monitoring'; return; }
          await new Promise((r) => setTimeout(r, 1500));
        }
        location.hash = '#/'; location.reload();
      };
    };
    x.onerror = () => restoreModal(`<h2 style="font-size:17px">Unggahan gagal</h2><p class="t-bad">Koneksi terputus saat mengunggah.</p><div class="foot"><button type="button" class="btn" id="rs-cancel">Tutup</button></div>`);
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
        legend: { position: 'top', align: 'end', labels: { color: muted, usePointStyle: true, pointStyle: 'circle', boxWidth: 7, boxHeight: 7, padding: 6, font: { size: 11.5 } } },
        tooltip: { callbacks: { label: (c) => `${c.dataset.label}: ${c.dataset.yAxisID === 'y1' ? `${Math.round(c.parsed.y)}%` : c.dataset.unit ? `${Math.round(c.parsed.y)}${c.dataset.unit}` : yFmt(c.parsed.y)}` } },
      },
      scales: {
        ...(opts.y1
          ? { y1: { display: false, min: 0, max: 100 } }
          : {}),
        ...(opts.yt
          ? { yt: { position: 'right', grid: { display: false }, ...opts.yt, ticks: { color: muted, font: { size: 10.5 }, callback: (v) => `${v}°`, ...(opts.yt.ticks || {}) } } }
          : {}),
        x: { ticks: { color: muted, maxTicksLimit: window.innerWidth <= 640 ? (opts.wide ? 5 : 4) : (opts.wide ? 10 : 5), autoSkip: true, autoSkipPadding: 14, maxRotation: 0, font: { size: 10.5 } }, grid: { color: grid, display: false } },
        y: {
          beginAtZero: true,
          grid: { color: grid },
          ...opts.y,
          ticks: { color: muted, font: { size: 10.5 }, callback: (v) => yFmt(v), ...(opts.y?.ticks || {}) },
        },
      },
    };
  }

  /** Dataset trafik gaya referensi: garis tebal halus + isian lembut */
  function trafficSets(rows) {
    const mk = (label, key, colorVar) => {
      return ds(label, rows.map((x) => x[key]), colorVar);
    };
    return [mk('Download', 'rx', '--rx'), mk('Upload', 'tx', '--tx')];
  }

  const RANGE_TXT = { rt: 'Realtime · 30 menit terakhir', '1h': '1 jam terakhir', '6h': '6 jam terakhir', '12h': '12 jam terakhir', '24h': '24 jam terakhir', '7d': '7 hari terakhir', '30d': '30 hari terakhir', '1y': '1 tahun terakhir · per hari' };

  /** Kartu statistik trafik di samping grafik */
  function trafficStats(sel, rows, bucket, range, cur, name, noCur) {
    const el = $(sel);
    if (!el) return;
    const rx = rows.map((x) => x.rx).filter(isNum);
    const tx = rows.map((x) => x.tx).filter(isNum);
    const peakRx = Math.max(0, ...rows.map((x) => (isNum(x.rx_max) ? x.rx_max : x.rx)).filter(isNum));
    const peakTx = Math.max(0, ...rows.map((x) => (isNum(x.tx_max) ? x.tx_max : x.tx)).filter(isNum));
    const total = (arr) => arr.reduce((a, v) => a + (v * (bucket || 60)) / 8, 0);
    const avg = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);
    const curRx = cur && isNum(cur.rx) ? cur.rx : rx[rx.length - 1];
    const curTx = cur && isNum(cur.tx) ? cur.tx : tx[tx.length - 1];
    const totRx = total(rx);
    const totTx = total(tx);
    const share = totRx + totTx > 0 ? (totRx / (totRx + totTx)) * 100 : 50;
    const has = rx.length > 0;
    const dir = (cls, icon, l, v) =>
      `<div class="tdir v2 ${cls}" title="${l} saat ini"><div class="tdir-h"><span class="tdir-ic">${icon}</span>${l}</div><b class="mono" data-cur="${cls}">${fmtBps(v)}</b></div>`;
    const tr = (l, a1, a2) => `<tr><th>${l}</th><td class="mono">${a1}</td><td class="mono">${a2}</td></tr>`;
    // data lebih lengkap untuk Dashboard: jam puncak, terendah
    const longR = ['7d', '30d', '1y'].includes(range);
    const when = (t) => {
      if (!isNum(t)) return '';
      const d = new Date(t * 1000);
      const hm = d.toLocaleTimeString(LOC, { hour: '2-digit', minute: '2-digit', hour12: false }).replace(/\./g, ':');
      return longR ? `${d.getDate()}/${d.getMonth() + 1} ${hm}` : hm;
    };
    const peakAt = (k) => {
      let best = null;
      for (const x of rows) { const v = isNum(x[k + '_max']) ? x[k + '_max'] : x[k]; if (isNum(v) && (!best || v > best.v)) best = { v, t: x.t }; }
      return best;
    };
    const vt = (v, t) => `${fmtBps(v)}${t ? `<small class="tw">pukul ${t}</small>` : ''}`;
    const pR = peakAt('rx'), pT = peakAt('tx');
    const minOf = (a) => (a.length ? Math.min(...a) : null);
    el.classList.toggle('nocur', !!noCur);
    if (noCur) {
      // versi visual untuk Dashboard: donat total data + bar rentang kecepatan
      const R = 46, C = 2 * Math.PI * R;
      const tot = totRx + totTx;
      const segRx = tot > 0 ? (totRx / tot) * C : 0;
      const donut = `<svg viewBox="0 0 120 120" class="tdonut">
          <circle cx="60" cy="60" r="${R}" class="trk"/>
          ${tot > 0 ? `<circle cx="60" cy="60" r="${R}" class="seg tx" stroke-dasharray="${C} 0"/>
          <circle cx="60" cy="60" r="${R}" class="seg rx" stroke-dasharray="${segRx} ${C - segRx}"/>` : ''}
        </svg>
        <div class="tdonut-c"><b class="mono">${tot > 0 ? fmtBytes(tot) : '–'}</b><span>total data</span></div>`;
      const leg = (cls, l, v, pc) => `<div class="tleg ${cls}"><span class="dotc"></span><div><span>${l}</span><b class="mono">${has ? fmtBytes(v) : '–'}</b></div><em class="mono">${has ? Math.round(pc) + '%' : ''}</em></div>`;
      const rbar = (cls, icon, l, arr, pk) => {
        if (!arr.length || !pk) return `<div class="trange ${cls}"><div class="trange-h"><span class="tdir-ic">${icon}</span>${l}<span class="muted">tidak ada data</span></div></div>`;
        const mx = pk.v || Math.max(...arr) || 1, mn = Math.min(...arr), av = avg(arr);
        const p = (v) => Math.max(0, Math.min(100, (v / mx) * 100));
        return `<div class="trange ${cls}">
            <div class="trange-h"><span class="tdir-ic">${icon}</span>${l}</div>
            <div class="trange-bar"><i class="fill" style="left:${p(mn)}%;width:${Math.max(1, p(mx) - p(mn))}%"></i><i class="avg" style="left:${p(av)}%" title="Rata-rata ${fmtBps(av)}"></i></div>
            <div class="trange-v">
              <div><span>Puncak${when(pk.t) ? ` · ${when(pk.t)}` : ''}</span><b class="mono">${fmtBps(pk.v)}</b></div>
              <div class="mid"><span>Terendah</span><b class="mono">${fmtBps(mn)}</b></div>
              <div class="end"><span><i class="avgk"></i>Rata-rata</span><b class="mono">${fmtBps(av)}</b></div>
            </div>
          </div>`;
      };
      el.innerHTML = `
        <div class="card-head"><h3>Statistik Trafik</h3></div>
        <div class="tviz">
          <div class="tdonut-w">${donut}</div>
          <div class="tlegs">${leg('rx', 'Download', totRx, share)}${leg('tx', 'Upload', totTx, 100 - share)}</div>
        </div>
        <div class="tranges">${rbar('rx', ICON.down, 'Download', rx, pR)}${rbar('tx', ICON.up, 'Upload', tx, pT)}</div>`;
      return;
    }
    el.innerHTML = `
      <div class="card-head"><h3>Statistik Trafik</h3></div>
      ${noCur ? '' : `<div class="tdirs">${dir('rx', ICON.down, 'Download', curRx)}${dir('tx', ICON.up, 'Upload', curTx)}</div>`}
      <table class="ttab">
        <thead><tr><th></th><td>Download</td><td>Upload</td></tr></thead>
        <tbody>
          ${tr('Rata-rata', fmtBps(avg(rx)), fmtBps(avg(tx)))}
          ${noCur
            ? tr('Puncak', vt(pR?.v, when(pR?.t)), vt(pT?.v, when(pT?.t))) + tr('Terendah', fmtBps(minOf(rx)), fmtBps(minOf(tx)))
            : tr('Puncak', fmtBps(has ? peakRx : null), fmtBps(tx.length ? peakTx : null))}
          ${tr('Total data', has ? fmtBytes(totRx) : '–', tx.length ? fmtBytes(totTx) : '–')}
        </tbody>
      </table>
      <div class="tshare">
        <div class="tshare-h"><span>Komposisi data</span><span class="mono">${has ? `${Math.round(share)}% / ${Math.round(100 - share)}%` : '–'}</span></div>
        <div class="tshare-bar"><i class="rx" style="width:${share}%"></i><i class="tx" style="width:${100 - share}%"></i></div>
        <div class="tshare-l"><span><i class="rx"></i>Download</span><span><i class="tx"></i>Upload</span></div>
      </div>`;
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


  function setChart(key, canvasId, labels, datasets, yFmt, opts) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const box = canvas.parentElement;
    $('.empty', box)?.remove();
    canvas.style.display = '';
    const hasData = datasets.some((d) => d.data.some(isNum));
    if (!hasData) {
      S.charts[key]?.destroy();
      delete S.charts[key];
      canvas.style.display = 'none';
      box.insertAdjacentHTML('beforeend', `<div class="empty">${opts?.emptyText || 'Belum ada data pada rentang ini (data tersimpan tiap 1 menit)'}</div>`);
      return;
    }
    const ch = S.charts[key];
    if (ch) {
      ch.data.labels = labels;
      ch.data.datasets.forEach((d, i) => (d.data = datasets[i].data));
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
      toast(e.message, true);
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
    setChart('traffic', 'c-traffic', tl, trafficSets(trRows), fmtBps, { wide: true, legendBottom: true });
    const curIf = S.routers.get(id)?.interfaces.find((f) => f.id === S.detail.ifaceId);
    trafficStats('#d-tstats', trRows, histCache.traffic?.bucket || S.pollInterval, range, curIf ? { rx: curIf.rx, tx: curIf.tx } : null, curIf?.name || '–', true);
    if (only === 'traffic') return;
    const rl = resRows.map((x) => labelFn(x.t));
    resTempChart('res', 'c-res', rl, resRows);
    setChart('users', 'c-users', rl, [ds('PPPoE', resRows.map((x) => x.pppoe), '--rx'), ds('Hotspot', resRows.map((x) => x.hotspot), '--c4')], (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–'), { y: { ticks: { precision: 0 } } });
    usersStat('c-users-stat', resRows);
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
        ['concurrency', 'Jumlah router yang dipolling bersamaan.'],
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
        ['oltPollInterval', 'Trafik port & trafik per ONU. Tidak perlu lebih cepat dari OLT memperbarui counternya (lihat keterangan di grafik Trafik Uplink).'],
        ['oltStatusInterval', 'Status online/offline, redaman, suhu ONU. Makin kecil makin cepat ONU putus terdeteksi.'],
        ['onuRxWarn', 'Rx ONU di bawah nilai ini ditandai kuning (waspada).'],
        ['onuRxBad', 'Rx ONU di bawah nilai ini ditandai merah (buruk) dan dihitung di "Redaman buruk".'],
        ['oltRxBad', 'Rx yang diterima OLT dari ONU di bawah nilai ini ditandai merah.'],
        ['onuTempHot', 'Suhu ONU di atas nilai ini ditandai merah.'],
      ],
    },
    {
      title: 'Penyimpanan data',
      tab: 'data',
      desc: 'Riwayat lebih lama dari batas ini dihapus otomatis tiap jam.',
      fields: [['retentionDays', 'Untuk grafik 1 jam – 30 hari (minimal 30 hari). Grafik 1 tahun memakai ringkasan harian yang disimpan 2 tahun.']],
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
      $('#set-body').textContent = e.message;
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
            : `<div class="unit-input"><input id="s-${key}" name="${key}" type="number" min="${f.min}" max="${f.max}" step="1" value="${values[key]}"><span>${esc(f.unit)}</span></div>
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
    </div><div class="hint mono" style="margin-top:8px">${esc(stats.dbPath)}</div>
    <div class="backup-row"><div><b>Backup database</b><div class="hint">Unduh salinan lengkap database (router, OLT, riwayat, pengaturan). Simpan di tempat aman: berisi community SNMP.</div></div>
      <a class="btn" href="/api/backup" download>${ICON.disk}<span>Unduh backup</span></a></div>
    <div class="backup-row"><div><b>Pulihkan dari backup</b><div class="hint">Ganti seluruh isi database dengan berkas backup (.db). Database sekarang disimpan dulu sebagai <span class="mono">monitor.db.sebelum-pulih</span>.</div></div>
      <label class="btn" id="rs-pick">${ICON.disk}<span>Pilih berkas…</span><input type="file" id="rs-file" accept=".db,application/octet-stream" hidden></label></div>`;
    const brandHtml = `<div class="set-head"><h3>Identitas panel</h3><div class="muted small">Nama dan subjudul yang tampil di sidebar, halaman login, dan tab browser.</div></div>
    <form id="brand-form" class="pw-form" autocomplete="off">
      <div class="form-grid">
        <label class="field">Nama panel<input type="text" name="name" required maxlength="48" value="${esc(S.brand.name)}" placeholder="NOC Monitoring"></label>
        <label class="field">Subjudul (opsional)<input type="text" name="sub" maxlength="64" value="${esc(S.brand.sub)}" placeholder="MikroTik · OLT"></label>
      </div>
      <div class="pw-act"><button class="btn primary" type="submit">Simpan nama panel</button></div>
    </form>`;
    const pwHtml = `<div class="set-head"><h3>Ganti password dashboard</h3><div class="muted small">Password untuk masuk ke dashboard ini.</div></div>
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
          <div class="set-head"><h3>${g.title}</h3>${g.desc ? `<div class="muted small">${g.desc}</div>` : ''}</div>
          ${g.fields.map(field).join('')}
          ${g.stats ? statsHtml : ''}
          ${g.selfSave ? '<div class="set-card-foot"><button type="button" class="btn primary" id="set-session-save">Simpan lama sesi</button></div>' : ''}
        </section>`
      ).join('')}
    </form>
    <section class="card set-card" data-tab="panel" id="brand-card">${brandHtml}</section>
    <section class="card set-card" data-tab="panel" id="pw-card">${pwHtml}</section>
    <section class="card set-card" data-tab="notif" id="notif-card"><div class="muted">Memuat…</div></section>
    <section class="card set-card" data-tab="notif" id="notif-help-card">${NOTIF_HELP}</section>
    <section class="card set-card" data-tab="panel" id="dom-card"><div class="muted">Memuat…</div></section>`;
    $('#set-body').className = 'set-grid';
    $('#set-act').hidden = false;
    loadNotify();
    loadDomain();
    $$('#set-tabs button').forEach((b) => (b.onclick = () => setSetTab(b.dataset.t)));
    let ht = location.hash.split('/')[2];
    if (ht === 'akun' || ht === 'domain') ht = 'panel';
    setSetTab(SET_TABS.some((t) => t[0] === ht) ? ht : S.setTab || 'poll', true);

    $('#set-form').onsubmit = async (e) => {
      e.preventDefault();
      const body = Object.fromEntries([...new FormData(e.target).entries()].map(([k, v]) => [k, Number(v)]));
      try {
        const r = await api('PUT', '/api/settings', body);
        S.pollInterval = r.values.pollInterval;
        S.pingWarn = r.values.pingWarn;
        S.pingBad = r.values.pingBad;
        toast(r.changed.length ? 'Pengaturan disimpan & langsung berlaku' : 'Tidak ada perubahan');
      } catch (err) { toast(err.message, true); }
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
      $('#modal-root').innerHTML = `
        <div class="modal-bg"><div class="modal" style="max-width:440px">
          <h2 style="font-size:17px">Kembalikan pengaturan bawaan?</h2>
          <p style="margin:0">Semua pengaturan polling, batas warna ping, batas redaman/suhu OLT, lama retensi, dan lama sesi akan dikembalikan ke nilai bawaan file <span class="mono">.env</span>.</p>
          <p class="small muted" style="margin:0">Password dashboard, notifikasi Telegram, router, dan OLT tidak dihapus.</p>
          <div class="foot"><button type="button" class="btn" id="sr-no">Batal</button><button type="button" class="btn danger solid" id="sr-yes">Kembalikan bawaan</button></div>
        </div></div>`;
      $('#sr-no').onclick = closeModal;
      $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg')) closeModal(); });
      $('#sr-yes').onclick = async () => {
        $('#sr-yes').disabled = true;
        try {
          await api('PUT', '/api/settings', { reset: true });
          closeModal();
          toast('Pengaturan dikembalikan ke bawaan (.env)');
          renderSettings();
        } catch (err) {
          toast(err.message, true);
          $('#sr-yes').disabled = false;
        }
      };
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
  const NOTIF_HELP = `<div class="set-head"><h3>Cara menyiapkan</h3></div>
    <ol class="howto">
      <li><b>Buat bot:</b> chat <span class="mono">@BotFather</span> di Telegram → <span class="mono">/newbot</span>, lalu salin <b>token</b> ke kolom Token bot.</li>
      <li><b>Kirim 1 pesan ke bot:</b> kirim <span class="mono">/start</span> di chat pribadi, atau masukkan bot ke grup/topik lalu kirim pesan apa saja di sana.</li>
      <li><b>Deteksi otomatis:</b> klik tombol <b>Deteksi chat &amp; topik</b> lalu pilih tujuan dari daftar — <b>Chat ID</b> (dan <b>ID topik</b> bila grup forum) langsung terisi otomatis.</li>
      <li><b>Atau isi manual:</b> jika hanya ingin ke chat pribadi/grup biasa, cukup isi <b>Chat ID</b> dan kosongkan <b>ID topik</b>. Anda juga bisa tempel link pesan <span class="mono">t.me/c/…</span> ke kolom ID topik.</li>
      <li>Klik <b>Kirim tes</b>, centang jenis notifikasi, aktifkan, lalu <b>Simpan</b>.</li>
    </ol>
    <div class="hint">Notifikasi dikirim dari server ini, jadi server perlu bisa mengakses <span class="mono">api.telegram.org</span>.</div>`;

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
      <div class="set-head"><h3>Domain</h3><div class="muted small">Arahkan record A domain ke <b data-notr>${/^[\d.]+$/.test(location.hostname) ? location.hostname : 'IP VPS ini'}</b>, lalu isi di bawah. HTTPS dipasang otomatis oleh Caddy.</div></div>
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
    try { c = await api('GET', '/api/notify'); } catch (e) { box.textContent = e.message; return; }
    const groups = {};
    for (const [k, v] of Object.entries(c.eventList)) (groups[v.group] ||= []).push([k, v]);
    const st = c.status || {};
    const stTxt = st.lastError && (!st.lastOk || st.lastErrorAt > st.lastOk)
      ? `<span class="t-bad">Pengiriman terakhir gagal: ${esc(st.lastError)}</span>`
      : st.lastOk ? `<span class="t-ok">Terakhir terkirim ${fmtTime(Math.floor(st.lastOk / 1000), true)}</span> · ${fmtNum(st.sent)} pesan sejak server menyala` : '';
    box.innerHTML = `<form id="notif-form" autocomplete="off">
      <div class="set-head"><h3>Telegram</h3><div class="muted small">Pemberitahuan otomatis saat ada kejadian penting.</div></div>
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
  const OLT_RANGES = [['rt', 'Realtime'], ['1h', '1 jam'], ['6h', '6 jam'], ['24h', '24 jam'], ['7d', '7 hari'], ['30d', '30 hari']];
  const fmtDbm = (v) => (isNum(v) ? `${v.toFixed(2)} dBm` : '–');
  const rxCls = (v, thr) => (!isNum(v) ? '' : v <= thr.onuRxBad ? 'bad' : v <= thr.onuRxWarn ? 'warn' : 'ok');
  const oltRxCls = (v, thr) => (!isNum(v) ? '' : v <= thr.oltRxBad ? 'bad' : 'ok');
  const tmpCls = (v, thr) => (!isNum(v) ? '' : v >= thr.onuTempHot ? 'bad' : v >= thr.onuTempHot - 10 ? 'warn' : '');
  const onuLabel = (o) => o.name || `ONU ${o.no ?? o.idx}`;
  const CAUSE_TXT = { 'dying-gasp': 'Dying gasp (listrik padam)', los: 'LOS (sinyal hilang)', reboot: 'Reboot' };
  const causeTxt = (c) => (c ? CAUSE_TXT[String(c).toLowerCase()] || c : '–');
  const THR0 = { onuRxWarn: -25, onuRxBad: -27, oltRxBad: -30, onuTempHot: 70 };

  /* ---------- daftar OLT ---------- */
  function renderOlts() {
    S.view = 'olts';
    S.oltList = S.oltList || { status: 'all', filter: '' };
    const F = S.oltList;
    $('#view').innerHTML = `
      <div class="page">
        <div class="card list-card">
          <div class="card-head list-head">
            <div class="lh-top">
              <div class="lh-title"><span class="lh-ic">${ICON.olt}</span><h3>Daftar OLT</h3></div>
              <button class="btn primary lh-add" id="ol-add">${ICON.plus}<span>Tambah OLT</span></button>
            </div>
            <div class="toolbar">
              <div class="seg" id="ol-status">
                ${[['all', 'Semua'], ['up', 'Online'], ['down', 'Offline']].map(([k, l]) => `<button data-s="${k}" class="${F.status === k ? 'on' : ''}">${l}</button>`).join('')}
              </div>
            </div>
          </div>
          <div class="rlist v3 olist">
            <div class="rrow rhead" id="ol-head"></div>
            <div id="ol-list"></div>
          </div>
        </div>
      </div>`;
    $('#ol-add').onclick = () => openRouterForm(null, 'olt');
    $$('#ol-status button').forEach((b) => {
      b.onclick = () => {
        F.status = b.dataset.s;
        PG.reset('olts');
        $$('#ol-status button').forEach((x) => x.classList.toggle('on', x === b));
        drawOltList();
      };
    });
    $('#ol-head').onclick = (e) => {
      const h = e.target.closest('[data-s]');
      if (!h) return;
      const k = h.dataset.s;
      const asc = k === 'name' || k === 'worst';
      S.oltSort = S.oltSort?.k === k ? (S.oltSort.dir === (asc ? 1 : -1) ? { k, dir: asc ? -1 : 1 } : null) : { k, dir: asc ? 1 : -1 };
      PG.reset('olts');
      drawOltList();
    };
    drawOltList();
  }

  const OLT_COLS = [
    ['name', 'OLT'],
    ['online', 'ONU online'],
    ['offline', 'Offline'],
    ['weak', 'Redaman buruk'],
    ['worst', 'Terburuk'],
    ['cpu', 'CPU'],
    ['mem', 'Memori'],
    ['rx', 'Download'],
    ['tx', 'Upload'],
    ['uptime', 'Uptime'],
  ];

  function drawOltList() {
    const box = $('#ol-list');
    if (!box) return;
    const hd = $('#ol-head');
    if (hd) {
      const html = OLT_COLS.map(([k, l]) => `<div data-s="${k}" class="${S.oltSort?.k === k ? ' sorted' : ''}">${l}${S.oltSort?.k === k ? (S.oltSort.dir === 1 ? ' ↑' : ' ↓') : ''}</div>`).join('');
      if (hd.dataset.h !== html) { hd.innerHTML = html; hd.dataset.h = html; }
    }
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
      box.innerHTML = `<div class="empty-list"><h3>Belum ada OLT</h3><p class="muted">Tambahkan OLT C-Data Anda: cukup IP, port SNMP & community (read-only).</p>
        <button class="btn primary" onclick="document.getElementById('ol-add').click()">${ICON.plus}<span>Tambah OLT</span></button></div>`;
      PG.put(box, null);
      return;
    }
    const dash = '<span class="muted">–</span>';
    const bar = (v) => (isNum(v) ? `<span class="cbar"><b>${fmtPct(v)}</b><i class="bar"><i class="${level(v)}" style="width:${Math.min(100, v)}%"></i></i></span>` : dash);
    const pg = PG.slice('olts', list, 20);
    PG.on('olts', drawOltList);
    PG.put(box, pg);
    box.innerHTML = pg.rows
      .map((o) => {
        const sm = o.summary || {};
        const thr = o.thr || THR0;
        const on = o.status === 'up';
        return `<a class="rrow ${o.status}" href="#/olt/${o.id}" data-id="${o.id}">
          <div class="r-name onu-cell" title="${esc([[o.info?.vendor, o.info?.model].filter(Boolean).join(' '), o.host, o.info?.firmware].filter(Boolean).join(' · '))}"><span class="dot ${o.status}"></span><span class="onu-id"><b>${esc(o.name)}</b><span class="sub mono">${o.status === 'down' && o.last_error ? `<span class="err" title="${esc(o.last_error)}">${esc(shortErr(o.last_error))}</span>` : esc(o.host)}</span></span>
            <span class="badge ${o.status} r-badge">${STATUS_TXT[o.status] || o.status}</span></div>
          <div class="num" data-l="ONU online">${on ? `<b class="t-ok">${fmtNum(sm.online)}</b> / ${fmtNum(sm.total)}` : dash}</div>
          <div class="num" data-l="Offline">${on ? `<span class="${sm.offline ? 't-bad' : 'muted'}">${fmtNum(sm.offline)}</span>` : dash}</div>
          <div class="num" data-l="Redaman buruk">${on ? `<span class="${sm.weak ? 't-bad' : sm.warn ? 't-warn' : 'muted'}">${fmtNum(sm.weak)}${sm.warn ? ` <small>+${sm.warn} waspada</small>` : ''}</span>` : dash}</div>
          <div class="num" data-l="Terburuk">${on && sm.worst ? `<span class="t-${rxCls(sm.worst.rx, thr)}" title="${esc(sm.worst.name)}">${fmtDbm(sm.worst.rx)}</span>` : dash}</div>
          <div data-l="CPU">${on && o.res ? bar(o.res.cpu) : dash}</div>
          <div data-l="Memori">${on && o.res ? bar(o.res.memPct) : dash}</div>
          <div class="num rx" data-l="Download">${on && o.uplink ? `↓ ${fmtBps(o.uplink.rx)}` : dash}</div>
          <div class="num tx" data-l="Upload">${on && o.uplink ? `↑ ${fmtBps(o.uplink.tx)}` : dash}</div>
          <div class="num" data-l="Uptime">${on ? fmtClock(o.info?.uptime) : offFor(o.last_seen)}</div>
        </a>`;
      })
      .join('') || '<div class="empty-list muted">Tidak ada OLT yang cocok.</div>';
  }

  /* ---------- detail OLT ---------- */
  async function renderOltDetail(id) {
    S.view = 'olt';
    if (S.olt.id !== id) { S.olt = { id, range: S.olt.range || 'rt', filter: 'all', search: '', sort: null, tab: 'overview' }; PG.reset('onus'); PG.reset('oev'); }
    const ht = location.hash.split('/')[3];
    if (OLT_TABS.some((t) => t[0] === ht)) S.olt.tab = ht;
    $('#view').innerHTML = `<div class="page"><div class="card muted" style="padding:18px">Memuat OLT…</div></div>`;
    let d;
    try {
      d = await api('GET', `/api/olts/${id}`);
    } catch (e) {
      $('#view').innerHTML = `<div class="page"><a href="#/olts">← Kembali</a><div class="card" style="padding:18px">${esc(e.message)}</div></div>`;
      return;
    }
    if (S.view !== 'olt' || S.olt.id !== id) return;
    S.olts.set(id, d.state);
    S.oltCfg = d.config;
    const O = S.olt;
    $('#view').innerHTML = `
      <div class="page">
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
        <div class="err-bar" id="o-err"></div>
        <div id="o-p-overview" class="tpanel">
        <div class="dgrid">
          <div class="minis" id="o-kpis"></div>
          <div class="card sys">
            <div class="card-head"><div><h3>OLT</h3><div class="sub" id="o-model"></div></div></div>
            <div class="inset">
              <div class="inset-row"><span class="l">${ICON.tag}Merek</span><b id="o-sys">–</b></div>
              <div class="inset-row"><span class="l">${ICON.pulse}Uptime</span><b class="mono" id="o-uptime">–</b></div>
            </div>
            <div class="oports" id="o-ports"></div>
            <div class="srows" id="o-rows"></div>
          </div>
        </div>
        <div class="traffic-row">
          <div class="card chart-card tchart">
            <div class="card-head"><h3>Trafik Uplink</h3>
              <label class="range-pick" title="Rentang waktu untuk semua grafik di halaman ini">${ICON.clock}<select id="o-range">${OLT_RANGES.map(([k, l]) => `<option value="${k}" ${O.range === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
            <div class="chart-box"><canvas id="oc-up"></canvas></div>
          </div>
          <div class="card tstats" id="o-tstats"></div>
        </div>
        <div class="chart-grid">
          <div class="card chart-card onu-chart">
            <div class="card-head">
              <h3 id="oc-onu-h">ONU</h3>
              <div class="seg sm" id="oc-onu-seg"><button data-v="onl">Online</button><button data-v="dist">Redaman</button></div>
            </div>
            <div class="chart-box" id="oc-onl-box"><canvas id="oc-onl"></canvas></div>
            <div class="chart-box" id="oc-dist-box" hidden><canvas id="oc-dist"></canvas></div>
            <div class="chart-foot"><div class="pstat" id="oc-onl-stat"></div><div class="pstat" id="oc-dist-stat" hidden></div></div>
          </div>
          <div class="card chart-card" id="oc-res-card" hidden>
            <div class="card-head"><h3>CPU & Memori OLT</h3></div>
            <div class="chart-box"><canvas id="oc-res"></canvas></div>
            <div class="chart-foot"><div class="pstat" id="oc-res-stat"></div></div>
          </div>
        </div>
        <div class="card list-card">
          <div class="card-head"><h3>Riwayat Kejadian</h3></div>
          <div id="o-events" class="evlist"><div class="empty-list muted">Memuat…</div></div>
        </div>
        </div>
        <div id="o-p-onu" class="tpanel">
        <div class="card list-card" id="o-onu-card">
          <div class="card-head onu-list-head">
            <div class="onu-head-top">
              <h3><span id="o-onu-title">ONU</span> <span class="muted" id="o-onu-count"></span></h3>
              <button type="button" class="btn sm" id="o-export" title="Unduh daftar ONU sesuai filter sebagai CSV">${ICON.download}<span>Ekspor CSV</span></button>
            </div>
            <div class="toolbar">
              <div class="seg" id="o-filter">
                ${[['all', 'Semua'], ['online', 'Online'], ['offline', 'Offline'], ['weak', 'Redaman buruk']].map(([k, l]) => `<button data-f="${k}" class="${O.filter === k ? 'on' : ''}">${l}<span class="cnt" data-c="${k}"></span></button>`).join('')}
              </div>
              <input id="o-search" class="search" placeholder="Cari nama / SN / model…" value="${esc(O.search)}">
            </div>
          </div>
          <div class="rlist v3 onulist" id="o-onulist">
            <div class="rrow rhead" id="o-onuhead"></div>
            <div id="o-onus"></div>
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
      O.range = e.target.value;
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
      const asc = ['no', 'name', 'model', 'rx', 'oltRx', 'tx', 'lastCause'].includes(k);
      O.sort = O.sort?.k === k ? (O.sort.dir === (asc ? 1 : -1) ? { k, dir: asc ? -1 : 1 } : null) : { k, dir: asc ? 1 : -1 };
      drawOnus();
    };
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
    $('#o-name').textContent = o.name;
    if ($('#top-olt')) $('#top-olt').textContent = o.name;
    $('#o-ic').className = `rbar-ic ${o.status}`;
    const oSt = STATUS_TXT[o.status] || o.status;
    $('#o-badge').innerHTML = `<span class="st-pill ${o.status}" title="${oSt}" aria-label="${oSt}"><i class="st-dot"></i><span class="st-txt">${oSt}</span></span>`;
    $('#o-host').textContent = `${o.host}:${o.port}`;
    $('#o-err').textContent = o.status === 'down' && o.last_error ? o.last_error : '';
    $('#o-model').textContent = [i.model, i.firmware].filter(Boolean).join(' · ') || 'Menunggu data OLT…';
    $('#o-sys').textContent = i.vendor || '–';
    $('#o-uptime').textContent = fmtClock(i.uptime);
    // kartu ringkasan
    const m = (cls, icon, l, v, sub) =>
      `<div class="mini v2 ${cls}"><div class="mi-top"><span class="l">${l}</span><span class="mi">${icon}</span></div><b>${v}</b><small>${sub || '&nbsp;'}</small></div>`;
    const wcls = !sm.worst ? '' : { bad: 'hot', warn: 'warnc', ok: 'ok' }[rxCls(sm.worst.rx, thr)];
    const hcls = !sm.hottest ? '' : { bad: 'hot', warn: 'warnc' }[tmpCls(sm.hottest.temp, thr)] || '';
    const capTxt = o.uplink?.speed ? `kapasitas ${o.uplink.speed >= 1000 ? o.uplink.speed / 1000 + ' Gbps' : o.uplink.speed + ' Mbps'}` : '';
    const rs = o.res;
    const offSub = sm.offline ? `<span class="t-bad">${sm.offline} offline</span> · <span title="Dying gasp (listrik padam)">DG</span> ${sm.dyingGasp || 0} · LOS ${sm.los || 0}` : sm.total ? 'semua online' : 'belum ada ONU';
    const pcls = (v, w, b) => (!isNum(v) ? '' : v >= b ? 'hot' : v >= w ? 'warnc' : 'ok');
    const rxOn = (o.onus || []).filter((x) => x.status === 'online' && isNum(x.rx));
    const rxAvg = rxOn.length ? rxOn.reduce((t, x) => t + x.rx, 0) / rxOn.length : null;
    const u = o.uplink;
    const util = u?.speed && isNum(u.rx) ? (Math.max(u.rx, u.tx || 0) / (u.speed * 1e6)) * 100 : null;
    const upSubTxt = u ? [esc(u.name), isNum(util) ? `terpakai ${util < 1 ? util.toFixed(1) : Math.round(util)}%` : capTxt].filter(Boolean).join(' · ') : 'uplink belum terdeteksi';
    $('#o-kpis').innerHTML = [
      m(sm.total ? (sm.offline ? '' : 'ok') : '', ICON.onu, 'ONU online', `${fmtNum(sm.online)} / ${fmtNum(sm.total)}`, offSub),
      m('', ICON.updown, 'Trafik uplink', duo(u?.rx, u?.tx), upSubTxt),
      m(isNum(rxAvg) ? { bad: 'hot', warn: 'warnc', ok: 'ok' }[rxCls(rxAvg, thr)] || '' : '', ICON.signal, 'Rata-rata redaman', isNum(rxAvg) ? fmtDbm(rxAvg) : '–', rxOn.length ? `dari ${fmtNum(rxOn.length)} ONU yang terbaca` : '&nbsp;'),
      m(sm.weak ? 'hot' : sm.warn ? 'warnc' : 'ok', ICON.signal, 'Redaman buruk', fmtNum(sm.weak), sm.worst ? `terburuk ${esc(sm.worst.name)} <span class="t-${wcls === 'hot' ? 'bad' : wcls === 'warnc' ? 'warn' : 'ok'}">${fmtDbm(sm.worst.rx)}</span>` : `≤ ${thr.onuRxBad} dBm`),
      ...(rs ? [m(pcls(rs.temp, 60, 70), ICON.temp, 'Suhu OLT', fmtTemp(rs.temp), 'suhu perangkat OLT')] : []),
      m(hcls, ICON.temp, 'Suhu ONU tertinggi', sm.hottest ? fmtTemp(sm.hottest.temp) : '–', sm.hottest ? esc(sm.hottest.name) : '&nbsp;'),
      ...(rs ? [
        m(pcls(rs.memPct, 80, 90), ICON.olt, 'Memori OLT', fmtPct(rs.memPct), isNum(rs.memUsed) && isNum(rs.memTotal) ? `${fmtNum(rs.memUsed)} MB / ${fmtNum(rs.memTotal)} MB` : '&nbsp;'),
        m(pcls(rs.cpu, 60, 80), ICON.cpu, 'CPU OLT', fmtPct(rs.cpu), 'prosesor OLT'),
      ] : []),
    ].join('');
    // port
    $('#o-ports').innerHTML = (o.ports || [])
      .map((p) => `<div class="oport ${p.oper}"><span class="dot ${p.oper === 'up' ? 'up' : 'down'}"></span><b><span class="pn">${esc(p.name)}</span>${p.uplink ? '<span class="badge wan">UPLINK</span>' : p.pon ? '<span class="badge pon">PON</span>' : ''}</b>
        <span class="muted">${p.oper === 'up' ? (p.speed >= 1000 ? p.speed / 1000 + 'G' : (p.speed || '?') + 'M') : 'down'}</span>
        <span class="mono ptr">${p.oper === 'up' ? `<i class="rx">↓ ${fmtBps(p.pon ? p.tx : p.rx)}</i><i class="tx">↑ ${fmtBps(p.pon ? p.rx : p.tx)}</i>` : ''}</span></div>`)
      .join('') || '<div class="muted small">Port belum terbaca</div>';
    const row = (l, v) => `<div class="srow"><span>${l}</span><b class="mono">${v}</b></div>`;
    const sfp = (o.sfp || [])[0];
    $('#o-rows').innerHTML = row('Serial', esc(i.serial || '–')) + row('Modul PON', sfp ? esc([sfp.cls, sfp.sn].filter(Boolean).join(' · ')) : '–');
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
  const ONU_TAB_TXT = {
    info: ['Info ONU', 'Klik ONU untuk detail redaman, trafik & riwayat'],
    running: ['Status ONU', 'Status, sebab & waktu offline terakhir, lama online'],
    optical: ['Optik', 'Jarak & nilai optik tiap ONU (dibaca tiap interval status)'],
  };

  function setOltTab(t, first) {
    const O = S.olt;
    O.tab = t;
    $$('#o-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.t === t));
    $('#o-p-overview').hidden = t !== 'overview';
    $('#o-p-onu').hidden = t === 'overview';
    if (t !== 'overview') {
      $('#o-onu-title').textContent = ONU_TAB_TXT[t][0];
      if ($('#o-onu-sub')) $('#o-onu-sub').textContent = ONU_TAB_TXT[t][1];
      $('#o-onulist').className = `rlist v3 onulist m-${t}`;
      if (O.sort && !onuCols(t).some((c) => c[0] === O.sort.k)) O.sort = null;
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
  const num2 = (v, d = 2) => (isNum(v) ? v.toFixed(d) : '–');
  // "2026-12-14 00:47:31" -> tanggal & jam bisa turun baris bila kolom sempit
  let BLN = (window.I18N && window.I18N.months) || ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const dtHtml = (t) => {
    const m = String(t).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}(:\d{2})?)/);
    if (!m) return esc(t);
    const yr = Number(m[1]) !== new Date().getFullYear() ? ` ${m[1]}` : '';
    return `<span title="${esc(t)}">${Number(m[3])} ${BLN[Number(m[2]) - 1]}${yr} ${m[4]}</span>`;
  };

  function onuCols(tab) {
    const base = [['no', 'No'], ['name', 'ONU'], ['model', 'Model'], ['status', 'Status']];
    if (tab === 'running') return [...base, ['lastCause', 'Sebab terakhir'], ['lastDown', 'Waktu offline'], ['lastUp', 'Waktu online'], ['uptime', 'Lama online']];
    if (tab === 'optical') return [...base, ['distance', 'Jarak (m)'], ['rx', 'Rx (dBm)'], ['tx', 'Tx (dBm)'], ['oltRx', 'Rx OLT (dBm)'], ['volt', 'Volt (V)'], ['bias', 'Bias (mA)'], ['temp', 'Suhu (°C)']];
    return [...base, ['rx', 'Rx ONU (dBm)'], ['temp', 'Suhu (°C)'], ['down', 'Download'], ['up', 'Upload'], ['uptime', 'Uptime']];
  }

  function onuCell(k, x, o, tab) {
    const thr = o.thr || THR0;
    const on = x.status === 'online';
    const dash = '<span class="muted">–</span>';
    const lastUp = on ? x.lastUp : null;
    switch (k) {
      case 'no':
        return `<div class="num onu-no">${x.no ?? ''}</div>`;
      case 'name':
        return `<div class="r-name onu-cell"><span class="onu-id"><b title="${esc(onuLabel(x))}">${esc(onuLabel(x))}</b><span class="sub mono">${esc(x.sn || '')}</span></span></div>`;
      case 'model':
        return `<div data-l="Model">${esc(x.model || '–')}</div>`;
      case 'status':
        return `<div data-l="Status">${on ? '<span class="badge up">Online</span>' : `<span class="badge down" title="${esc(causeTxt(x.lastCause))}">${esc(x.lastCause ? (x.lastCause === 'dying-gasp' ? 'Dying gasp' : x.lastCause) : 'Offline')}</span>`}</div>`;
      case 'rx':
        return `<div class="num" data-l="${tab === 'optical' ? 'Rx (dBm)' : 'Rx ONU'}">${on ? `<span class="t-${rxCls(x.rx, thr)}">${num2(x.rx)}</span>` : dash}</div>`;
      case 'oltRx':
        return `<div class="num" data-l="${tab === 'optical' ? 'Rx OLT (dBm)' : 'Rx OLT'}">${on ? `<span class="t-${oltRxCls(x.oltRx, thr)}">${num2(x.oltRx)}</span>` : dash}</div>`;
      case 'temp':
        return `<div class="num" data-l="${tab === 'optical' ? 'Suhu (°C)' : 'Suhu'}">${on ? `<span class="t-${tmpCls(x.temp, thr)}">${num2(x.temp, 1)}</span>` : dash}</div>`;
      case 'tx':
        return `<div class="num" data-l="Tx (dBm)">${on ? num2(x.tx) : dash}</div>`;
      case 'volt':
        return `<div class="num" data-l="Volt (V)">${on ? num2(x.volt) : dash}</div>`;
      case 'bias':
        return `<div class="num" data-l="Bias (mA)">${on ? num2(x.bias) : dash}</div>`;
      case 'distance':
        return `<div class="num" data-l="Jarak (m)">${on && isNum(x.distance) ? fmtNum(x.distance) : dash}</div>`;
      case 'down':
        return `<div class="num rx" data-l="Download">${on ? `↓ ${fmtBps(x.down)}` : dash}</div>`;
      case 'up':
        return `<div class="num tx" data-l="Upload">${on ? `↑ ${fmtBps(x.up)}` : dash}</div>`;
      case 'lastCause':
        return `<div data-l="Sebab offline">${x.lastCause ? `<span class="${/dying/i.test(x.lastCause) ? 't-warn' : /los/i.test(x.lastCause) ? 't-bad' : ''}">${esc(x.lastCause)}</span>` : dash}</div>`;
      case 'lastDown':
        return `<div class="num dt" data-l="Waktu offline">${x.lastDown ? dtHtml(x.lastDown) : dash}</div>`;
      case 'lastUp':
        return `<div class="num dt" data-l="Waktu online">${lastUp ? dtHtml(fmtDT(lastUp)) : dash}</div>`;
      case 'uptime':
        if (tab === 'running') return `<div class="num" data-l="Lama online">${on ? fmtClock(x.uptime) : dash}</div>`;
        return `<div class="num" data-l="Uptime">${on ? fmtUptime(x.uptime) : x.lastDown ? `<span class="t-bad" title="Offline sejak ${esc(x.lastDown)}">${fmtUptime(sinceText(x.lastDown))}</span>` : dash}</div>`;
      default:
        return '<div></div>';
    }
  }

  function filteredOnus(o) {
    const O = S.olt;
    const thr = o.thr || THR0;
    const all = o.onus || [];
    const isWeak = (x) => x.status === 'online' && isNum(x.rx) && x.rx <= thr.onuRxWarn;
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
    const head = cols.map(([k, l]) => `<div data-s="${k}" class="${O.sort?.k === k ? 'sorted' : ''}">${l.replace(/\s*\((.+)\)/, '<span class="u">$1</span>')}${O.sort?.k === k ? (O.sort.dir === 1 ? ' ↑' : ' ↓') : ''}</div>`).join('');
    const hd = $('#o-onuhead');
    if (hd.dataset.h !== head) { hd.innerHTML = head; hd.dataset.h = head; }
    $('#o-onu-count').textContent = `(${all.length})`;
    const pg = PG.slice('onus', list, 50);
    PG.on('onus', drawOnus);
    PG.put(box, pg);
    box.innerHTML =
      pg.rows
        .map((x) => `<div class="rrow ${x.status === 'online' ? 'up' : 'down'}" data-idx="${x.idx}" role="button" tabindex="0">${cols.map(([k]) => onuCell(k, x, o, tab)).join('')}</div>`)
        .join('') || `<div class="empty-list muted">${all.length ? 'Tidak ada ONU yang cocok.' : 'Belum ada data ONU.'}</div>`;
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
    statBox('oc-dist-stat', on.length ? [['Rata-rata', fmtDbm(avg).replace(' dBm', '')], ['Baik', fmtNum(data[0] + data[1] + data[2]), 'ok'], ['Perlu cek', fmtNum(data[3] + data[4]), data[4] ? 'bad' : data[3] ? 'warn' : '']] : []);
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
      data: { labels: bins.map((b) => b[0]), datasets: [{ label: 'ONU', data, backgroundColor: colors.map((c) => c + 'cc'), borderRadius: 6, maxBarThickness: 46 }] },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: { legend: { display: false }, tooltip: { callbacks: { title: (c) => `Rx ${c[0].label} dBm`, label: (c) => `${c.parsed.y} ONU` } } },
        scales: {
          x: { ticks: { color: muted, font: { size: 10.5 } }, grid: { display: false }, title: { display: true, text: 'Rx ONU (dBm)', color: muted, font: { size: 10.5 } } },
          y: { beginAtZero: true, ticks: { color: muted, precision: 0, font: { size: 10.5 } }, grid: { color: cssVar('--line') } },
        },
      },
    });
  }

  async function renderOltCharts(live) {
    const O = S.olt;
    const range = O.range;
    const id = O.id;
    if (!live) {
      for (const k of ['oup', 'oonl', 'ores']) { S.charts[k]?.destroy(); delete S.charts[k]; }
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
      return;
    } finally {
      if (!live) setChartLoading(['oc-up', 'oc-onl', 'oc-res'], false);
    }
    if (S.view !== 'olt' || S.olt.id !== id || S.olt.range !== range) return;
    const rows = fillTimeline(h);
    const labels = rows.map((x) => axisLabel(x.t, range));
    const o = S.olts.get(id);
    upSub(o);
    setChart('oup', 'oc-up', labels, trafficSets(rows), fmtBps, { wide: true, legendBottom: true });
    trafficStats('#o-tstats', rows, h.bucket, range, o?.uplink ? { rx: o.uplink.rx, tx: o.uplink.tx } : null, o?.uplink?.name || 'Uplink', true);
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

  function upSub(o) {
    const el = $('#o-up-sub');
    if (!el) return;
    el.textContent = [o?.uplink ? `Port ${o.uplink.name}` : 'Port uplink OLT', o?.counterRefresh ? `counter OLT diperbarui ±${o.counterRefresh} detik` : ''].filter(Boolean).join(' · ');
  }

  const ONU_VIEW_TXT = { onl: ['ONU Online', 'Jumlah ONU online dari waktu ke waktu'], dist: ['Sebaran Redaman', 'Jumlah ONU per rentang Rx ONU (saat ini)'] };
  function setOnuView(v) {
    S.olt.onuView = v;
    $$('#oc-onu-seg button').forEach((b) => b.classList.toggle('on', b.dataset.v === v));
    $('#oc-onu-h').textContent = ONU_VIEW_TXT[v][0];
    if ($('#oc-onu-sub')) $('#oc-onu-sub').textContent = ONU_VIEW_TXT[v][1];
    $('#oc-onl-box').hidden = $('#oc-onl-stat').hidden = v !== 'onl';
    $('.onu-chart')?.classList.toggle('v-dist', v === 'dist');
    $('#oc-dist-box').hidden = $('#oc-dist-stat').hidden = v !== 'dist';
    setTimeout(() => { S.charts.oonl?.resize(); S.charts.odist?.resize(); }, 0);
  }

  function onlChart(rows, labels) {
    setChart('oonl', 'oc-onl', labels, [ds('Online', rows.map((x) => x.online), '--ok-dot'), ds('Total', rows.map((x) => x.total), '--muted')], (v) => (isNum(v) ? fmtNum(Math.round(v)) : '–'), { y: { ticks: { precision: 0 } }, legendBottom: true });
    const on = rows.map((x) => x.online).filter(isNum);
    statBox('oc-onl-stat', on.length ? [['Sekarang', fmtNum(on[on.length - 1])], ['Terendah', fmtNum(Math.min(...on)), Math.min(...on) < Math.max(...on) ? 'warn' : ''], ['Tertinggi', fmtNum(Math.max(...on))]] : []);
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
      box.innerHTML = rows.length ? rows.map(evRow).join('') : '<div class="empty-list muted">Belum ada kejadian tercatat. Kejadian dicatat saat ONU putus atau tersambung kembali.</div>';
    } catch (_) {}
  }
  const evRow = (e) => `<div class="ev ${e.type}"><span class="dot ${e.type === 'online' ? 'up' : 'down'}"></span>
    <span class="ev-t mono">${fmtTime(e.ts, true)}</span><b>${esc(e.name || `ONU ${e.idx}`)}</b>
    <span class="ev-m">${e.type === 'online' ? 'Tersambung kembali' : `Putus · ${esc(causeTxt(e.cause))}`}</span></div>`;

  /* ---------- detail ONU (modal) ---------- */
  function openOnu(oltId, idx, range = '24h') {
    if (S.onuOpen !== `${oltId}:${idx}`) { S.onuOpen = `${oltId}:${idx}`; PG.reset('onuev'); }
    const o = S.olts.get(oltId);
    const x = o?.onus?.find((u) => u.idx === idx);
    if (!x) return;
    const thr = o.thr || THR0;
    const on = x.status === 'online';
    const kv = (l, v, cls = '') => `<div class="kv"><span>${l}</span><b class="${cls}">${v}</b></div>`;
    $('#modal-root').innerHTML = `
      <div class="modal-bg"><div class="modal onu-modal">
        <div class="onu-head">
          <div class="rbar-ic ${on ? 'up' : 'down'}">${ICON.onu}</div>
          <div><h2>${esc(onuLabel(x))} <span class="badge ${on ? 'up' : 'down'}">${on ? 'Online' : 'Offline'}</span></h2>
            <div class="muted small">${esc(x.port || '')} · ONU ${x.no ?? ''} · <span class="mono">${esc(x.sn || '')}</span></div></div>
          <button class="btn icon" id="onu-x" title="Tutup" aria-label="Tutup">✕</button>
        </div>
        <div class="kvs">
          ${on
            ? `${kv('Rx ONU', fmtDbm(x.rx), 't-' + rxCls(x.rx, thr))}${kv('Rx di OLT', fmtDbm(x.oltRx), 't-' + oltRxCls(x.oltRx, thr))}${kv('Tx ONU', fmtDbm(x.tx))}
          ${kv('Suhu', fmtTemp(x.temp), 't-' + tmpCls(x.temp, thr))}${kv('Tegangan', isNum(x.volt) ? x.volt.toFixed(2) + ' V' : '–')}${kv('Bias', isNum(x.bias) ? x.bias.toFixed(2) + ' mA' : '–')}
          ${kv('Download saat ini', fmtBps(x.down), 'rx')}${kv('Upload saat ini', fmtBps(x.up), 'tx')}${kv('Online selama', fmtUptime(x.uptime))}
          ${kv('Model', esc([x.vendor, x.model].filter(Boolean).join(' ') || '–'))}${kv('Versi HW / SW', esc([x.hw, x.sw].filter(Boolean).join(' / ') || '–'))}${kv('Sebab offline terakhir', esc(causeTxt(x.lastCause)))}`
            : `${kv('Offline selama', x.lastDown ? fmtUptime(sinceText(x.lastDown)) : '–', 't-bad')}${kv('Sejak', x.lastDown ? dtHtml(x.lastDown) : '–')}${kv('Sebab offline', esc(causeTxt(x.lastCause)), x.lastCause ? 't-bad' : '')}
          ${kv('Model', esc([x.vendor, x.model].filter(Boolean).join(' ') || '–'))}${kv('Versi HW / SW', esc([x.hw, x.sw].filter(Boolean).join(' / ') || '–'))}${kv('Jarak terakhir', isNum(x.distance) ? fmtNum(x.distance) + ' m' : '–')}`}
        </div>
        <div class="onu-range"><span class="muted small">Riwayat & pemakaian</span><div class="seg" id="onu-range">${[['24h', '24 jam'], ['7d', '7 hari'], ['30d', '30 hari']].map(([k, l]) => `<button data-r="${k}" class="${k === range ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="kvs" id="onu-usage"></div>
        <div class="onu-charts">
          <div><h3>Redaman <small class="muted">(tiap 5 menit)</small></h3><div class="chart-box sm"><canvas id="onu-c-opt"></canvas></div></div>
          <div><h3>Trafik</h3><div class="chart-box sm"><canvas id="onu-c-tr"></canvas></div></div>
        </div>
        <h3 style="margin-top:4px">Kejadian</h3>
        <div class="evlist sm" id="onu-ev"><div class="empty-list muted">Memuat…</div></div>
      </div></div>`;
    const close = () => {
      for (const k of ['onuopt', 'onutr']) { S.charts[k]?.destroy(); delete S.charts[k]; }
      $('#modal-root').innerHTML = '';
    };
    $('#onu-x').onclick = close;
    $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg')) close(); });
    $$('#onu-range button').forEach((b) => (b.onclick = () => { close(); openOnu(oltId, idx, b.dataset.r); }));
    (async () => {
      try {
        const [h, ev] = await Promise.all([api('GET', `/api/olts/${oltId}/onus/${idx}/history?range=${range}`), api('GET', `/api/olts/${oltId}/events?idx=${idx}&limit=200`)]);
        if (!$('#onu-c-opt')) return;
        const opt = fillTimeline({ bucket: h.opticBucket, since: h.since, rows: h.optics });
        setChart('onuopt', 'onu-c-opt', opt.map((r) => axisLabel(r.t, range)),
          [ds('Rx ONU', opt.map((r) => r.rx), '--accent'), ds('Rx di OLT', opt.map((r) => r.olt_rx), '--c4')],
          (v) => (isNum(v) ? `${v.toFixed(1)}` : '–'), { y: { beginAtZero: false }, legendBottom: true, emptyText: 'Belum ada data redaman pada rentang ini (tersimpan tiap 5 menit, hanya saat ONU online)' });
        const tr = fillTimeline({ bucket: h.bucket, since: h.since, rows: h.traffic });
        setChart('onutr', 'onu-c-tr', tr.map((r) => axisLabel(r.t, range)), trafficSets(tr), fmtBps, { legendBottom: true, emptyText: 'Belum ada data trafik pada rentang ini (tersimpan tiap 1 menit, hanya saat ONU online)' });
        // total pemakaian pada rentang = jumlah (rata-rata bps × lama bucket) / 8
        const tot = (k) => h.traffic.reduce((a, r) => a + (isNum(r[k]) ? (r[k] * h.bucket) / 8 : 0), 0);
        const RT = { '24h': '24 jam', '7d': '7 hari', '30d': '30 hari' };
        $('#onu-usage').innerHTML = h.traffic.length
          ? `<div class="kv"><span>Total download ${RT[range]}</span><b class="rx">${fmtBytes(tot('rx'))}</b></div><div class="kv"><span>Total upload ${RT[range]}</span><b class="tx">${fmtBytes(tot('tx'))}</b></div>`
          : '';
        const drawEv = () => {
          const el = $('#onu-ev');
          if (!el) return;
          const pg = PG.slice('onuev', ev, 8);
          el.innerHTML = ev.length ? pg.rows.map(evRow).join('') : '<div class="empty-list muted">Belum ada kejadian untuk ONU ini.</div>';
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
        <div><h2 style="font-size:17px">Atur interface · ${esc(r.name)}</h2>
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
    const close = () => ($('#modal-root').innerHTML = '');
    $('#ifs-cancel').onclick = close;
    $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg')) close(); });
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
        <h2 style="font-size:17px">${edit ? 'Edit' : 'Tambah'} ${K.t}</h2>
        <div class="form-grid">
          <label class="field">${K.ip}<input name="host" required value="${esc(cfg.host || '')}" placeholder="203.0.113.10 atau 10.10.0.2" autofocus></label>
          <label class="field">Port SNMP<input name="port" type="number" min="1" max="65535" value="${esc(cfg.port)}"></label>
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
    const close = () => ($('#modal-root').innerHTML = '');
    $('#rf-cancel').onclick = close;
    $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg')) close(); });
    const body = () => {
      const o = Object.fromEntries(new FormData(f).entries());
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
        <h2 style="font-size:17px">Hapus ${olt ? 'OLT' : 'router'}?</h2>
        <p style="margin:0">${olt ? 'OLT' : 'Router'} <b>${esc(r.name)}</b> beserta <b>semua data riwayat</b> (${olt ? 'ONU, redaman, trafik, kejadian' : 'trafik, resource, user'}) akan dihapus permanen.</p>
        <div class="foot"><button class="btn" id="cd-no">Batal</button><button class="btn danger solid" id="cd-yes">Hapus</button></div>
      </div></div>`;
    $('#cd-no').onclick = () => ($('#modal-root').innerHTML = '');
    $('#cd-yes').onclick = async () => {
      try {
        await api('DELETE', `${olt ? '/api/olts' : '/api/routers'}/${r.id}`);
        $('#modal-root').innerHTML = '';
        toast(`${olt ? 'OLT' : 'Router'} dihapus`);
        (olt ? S.olts : S.routers).delete(r.id);
        location.hash = olt ? '#/olts' : '#/routers';
      } catch (err) { toast(err.message, true); }
    };
  }

  /* ================= pencarian cepat (Ctrl+K) ================= */
  function openQuickJump() {
    if (!S.started) return;
    closeModal();
    const items = [];
    for (const r of S.routers.values()) {
      items.push({
        kind: 'Router', status: r.status, name: r.name,
        sub: [r.host, r.info?.board].filter(Boolean).join(' · '),
        hay: `${r.name} ${r.host} ${r.info?.board || ''} ${r.info?.sys_name || ''}`.toLowerCase(),
        go: () => { location.hash = `#/router/${r.id}`; },
      });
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
    const navs = [
      { kind: 'Menu', status: '', name: 'Dashboard', sub: 'Ringkasan jaringan', hay: 'dashboard beranda home ringkasan', go: () => (location.hash = '#/') },
      { kind: 'Menu', status: '', name: 'Router', sub: 'Daftar router MikroTik', hay: 'router mikrotik daftar', go: () => (location.hash = '#/routers') },
      { kind: 'Menu', status: '', name: 'OLT', sub: 'Daftar OLT & ONU', hay: 'olt onu gpon daftar', go: () => (location.hash = '#/olts') },
      { kind: 'Menu', status: '', name: 'Pengaturan', sub: 'Polling, notifikasi, backup, domain', hay: 'pengaturan settings backup domain telegram password', go: () => (location.hash = '#/settings') },
    ];
    $('#modal-root').innerHTML = `
      <div class="modal-bg"><div class="modal qj-modal" role="dialog" aria-label="Pencarian cepat">
        <div class="qj-input-wrap">${ICON.search}<input id="qj-in" placeholder="Cari router, IP, OLT, atau nama/SN ONU…" autocomplete="off" autofocus></div>
        <div class="qj-list" id="qj-list"></div>
        <div class="qj-foot"><span>↑↓ pilih · Enter buka · Esc tutup</span><span id="qj-cnt"></span></div>
      </div></div>`;
    $('.modal-bg').addEventListener('mousedown', (e) => { if (e.target.classList.contains('modal-bg')) closeModal(); });
    const inp = $('#qj-in');
    const box = $('#qj-list');
    let cur = [], sel = 0;
    const draw = () => {
      const q = inp.value.trim().toLowerCase();
      cur = (q ? [...items, ...navs].filter((x) => x.hay.includes(q)) : [...items.filter((x) => x.kind !== 'ONU'), ...navs]).slice(0, 25);
      sel = Math.min(sel, Math.max(0, cur.length - 1));
      $('#qj-cnt').textContent = cur.length ? `${cur.length} hasil` : '';
      box.innerHTML = cur.length
        ? cur.map((x, i) => `<button type="button" class="qj-item${i === sel ? ' sel' : ''}" data-qi="${i}">
            ${x.status ? `<span class="dot ${x.status}"></span>` : ''}
            <span class="qj-t"><b>${esc(x.name)}</b><small>${esc(x.sub)}</small></span>
            <span class="qj-k">${esc(x.kind)}</span></button>`).join('')
        : '<div class="empty-list muted" style="padding:18px;border:0">Tidak ditemukan hasil yang cocok.</div>';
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
      closeModal();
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
  }
  api('GET', '/api/me')
    .then((me) => {
      S.pollInterval = me.pollInterval;
      if (me.brand) applyBrand(me.brand);
      startApp();
    })
    .catch(() => {});
})();
