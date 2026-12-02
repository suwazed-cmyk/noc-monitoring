// Pilihan bahasa halaman login (English bawaan / Bahasa Indonesia); file terpisah karena CSP melarang skrip inline.
(function () {
  var lang = 'en';
  try { lang = localStorage.getItem('noc.lang') || 'en'; } catch (e) {}
  if (lang !== 'id') lang = 'en';
  document.documentElement.lang = lang;
  var sel = document.getElementById('langSel');
  sel.value = lang;
  sel.onchange = function () { try { localStorage.setItem('noc.lang', sel.value); } catch (e) {} location.reload(); };
  if (lang === 'id') return;
  var D = {
    'Monitoring jaringan MikroTik · masuk untuk melanjutkan': 'MikroTik network monitoring · sign in to continue',
    'Nama pengguna': 'Username', 'Sandi': 'Password', 'Masuk': 'Sign in',
    'Nama pengguna atau sandi salah.': 'Wrong username or password.',
    'Sesi formulir kedaluwarsa, silakan coba lagi.': 'The form session expired, please try again.'
  };
  document.title = 'Sign in — NOC Monitor';
  var els = document.querySelectorAll('[data-t], .err');
  for (var i = 0; i < els.length; i++) {
    var k = els[i].textContent.trim(), m;
    if (D[k]) els[i].textContent = D[k];
    else if ((m = k.match(/^Terlalu banyak percobaan gagal\. Coba lagi dalam (\d+) menit\.$/))) els[i].textContent = 'Too many failed attempts. Try again in ' + m[1] + ' minute(s).';
  }
})();
