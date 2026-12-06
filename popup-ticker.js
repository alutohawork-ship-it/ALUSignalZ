/* popup-ticker.js — running text pop up (kanan ke kiri) + panel admin Harga & Pop Up. */
(function () {
  var API = '/api/settings';
  var cache = { popups: [], pricing: null, key: '' };
  var bar = null;
  // Teks umum: selalu tampil di dashboard klien, di depan pop up dari admin
  var GENERAL = {
    id: 'Selamat datang di Alu Signal Z, jaga manajemen risiko Anda',
    en: 'Welcome to Alu Signal Z, keep your risk management'
  };

  function curLang() { return (typeof window.lang === 'string' && window.lang) || (document.documentElement.lang === 'en' ? 'en' : 'id'); }
  function mainShown() { var m = document.getElementById('mainApp'); return !!m && !m.classList.contains('hidden'); }

  function ensureBar() {
    if (bar) return bar;
    var st = document.createElement('style');
    st.textContent = '@keyframes aluTicker{0%{transform:translateX(100%)}100%{transform:translateX(-100%)}}';
    document.head.appendChild(st);
    bar = document.createElement('div');
    bar.id = 'aluTicker';
    bar.style.cssText = 'position:fixed;top:0;left:0;right:0;height:26px;z-index:45;overflow:hidden;background:#151924;border-bottom:1px solid #232936;display:none;align-items:center;pointer-events:none';
    bar.innerHTML = '<div id="aluTickerTrack" style="white-space:nowrap;font:600 11px ui-monospace,monospace;color:#fde68a;will-change:transform"></div>';
    document.body.appendChild(bar);
    return bar;
  }

  function render() {
    var list = cache.popups.filter(function (p) { return p.active; });
    var show = mainShown();
    ensureBar();
    bar.style.display = show ? 'flex' : 'none';
    document.body.style.paddingTop = show ? '26px' : '';
    if (!show) return;
    var lg = curLang();
    var items = [GENERAL[lg === 'en' ? 'en' : 'id']].concat(list.map(function (p) { return lg === 'en' ? (p.text_en || p.text_id) : p.text_id; }));
    var text = items.map(function (t) { return '  •  ' + t; }).join('        ');
    var key = lg + '|' + text;
    if (key === cache.key) return;
    cache.key = key;
    var track = document.getElementById('aluTickerTrack');
    track.textContent = text + '        ';
    var secs = Math.max(30, Math.round(text.length * 0.45));
    track.style.animation = 'none';
    void track.offsetWidth;
    track.style.animation = 'aluTicker ' + secs + 's linear infinite';
  }

  function load() {
    fetch(API).then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok) { cache.popups = j.popups || []; cache.pricing = j.pricing || null; render(); }
    }).catch(function () {});
  }

  // ── Panel admin ──
  var K_ADMIN = 'alu_admin_code';
  function adminHeaders() { return { 'Content-Type': 'application/json', 'x-admin-code': localStorage.getItem(K_ADMIN) || '' }; }
  function setVal(id, v) { var el = document.getElementById(id); if (el) el.value = v == null ? '' : v; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  window.loadAdminSettings = function (tab) {
    fetch(API, { headers: adminHeaders() }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j || !j.ok) return;
      var p = j.pricing || {};
      setVal('hCryptoM', p.crypto && p.crypto.monthly); setVal('hCryptoL', p.crypto && p.crypto.lifetime);
      setVal('hBankM', p.bank && p.bank.monthly); setVal('hBankL', p.bank && p.bank.lifetime);
      var box = document.getElementById('popList');
      if (box) {
        box.innerHTML = j.popups && j.popups.length ? j.popups.map(function (x) {
          return '<div class="bg-darkbg border border-panelborder rounded-lg p-2 flex justify-between items-start gap-2">' +
            '<div class="min-w-0"><p class="text-[9px] font-bold text-yellow-400">' + esc(x.jenis) + '</p>' +
            '<p class="text-[10px] text-white break-words">' + esc(x.text_id) + '</p>' +
            (x.text_en && x.text_en !== x.text_id ? '<p class="text-[10px] text-gray-400 break-words">EN: ' + esc(x.text_en) + '</p>' : '') + '</div>' +
            '<button onclick="deletePopup(\'' + esc(x.id) + '\')" class="text-red-400 text-[10px] px-2 py-1 shrink-0">Hapus</button></div>';
        }).join('') : '<p class="text-[10px] text-gray-500">Belum ada pop up.</p>';
      }
    }).catch(function () {});
  };

  window.saveHarga = function () {
    var body = { type: 'pricing', pricing: {
      crypto: { monthly: (document.getElementById('hCryptoM') || {}).value || '', lifetime: (document.getElementById('hCryptoL') || {}).value || '' },
      bank: { monthly: (document.getElementById('hBankM') || {}).value || '', lifetime: (document.getElementById('hBankL') || {}).value || '' }
    } };
    fetch(API, { method: 'POST', headers: adminHeaders(), body: JSON.stringify(body) }).then(function (r) { return r.json(); })
      .then(function (j) { alert(j && j.ok ? 'Harga tersimpan.' : ((j && j.msg) || 'Gagal menyimpan harga.')); })
      .catch(function () { alert('Koneksi gagal. Coba lagi.'); });
  };

  window.savePopup = function () {
    var body = {
      type: 'popup',
      jenis: (document.getElementById('popType') || {}).value || 'Info',
      text_id: ((document.getElementById('popText') || {}).value || '').trim(),
      text_en: ((document.getElementById('popTextEn') || {}).value || '').trim()
    };
    fetch(API, { method: 'POST', headers: adminHeaders(), body: JSON.stringify(body) }).then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok) return alert((j && j.msg) || 'Gagal menyimpan pop up.');
        setVal('popText', ''); setVal('popTextEn', '');
        window.loadAdminSettings('popup'); load();
        alert('Pop up tersimpan dan tampil di dashboard klien.');
      }).catch(function () { alert('Koneksi gagal. Coba lagi.'); });
  };

  window.deletePopup = function (id) {
    if (!confirm('Hapus pop up ini?')) return;
    fetch(API + '?id=' + encodeURIComponent(id), { method: 'DELETE', headers: adminHeaders() }).then(function () {
      window.loadAdminSettings('popup'); load();
    });
  };

  load();
  setInterval(load, 60000);
  setInterval(render, 3000);
})();
