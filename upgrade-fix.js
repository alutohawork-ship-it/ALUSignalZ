/* upgrade-fix.js
   1) Tombol UPGRADE di header (sebelah badge sisa waktu) untuk akun TRIAL dan MONTHLY.
   2) Modal upgrade: hanya Monthly dan Lifetime. Harga dari admin (GET /api/settings) hanya acuan,
      nominalnya dimasukkan ke template chat WhatsApp.
   3) Kartu "SINYAL AKTIF" + rekap di tab Signal Z.
   Pasang di index.html SETELAH ui-luxury-fix.js:  <script src="./upgrade-fix.js"></script> */
(function () {
  'use strict';
  var WA_NUMBER = '6282317895931'; // sama dengan tombol bantuan di index.html
  var pricing = null, pricingAt = 0;
  var method = 'crypto';   // crypto | bank
  var plan = 'monthly';    // monthly | lifetime

  function isEn() { return document.documentElement.lang === 'en'; }
  function T(id, en) { return isEn() ? en : id; }
  function el(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = Number(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isFinite(n) && n > 0 ? n : null; }

  /* ───────────── Harga dari admin ───────────── */
  function usd(v) { var n = num(v); return n == null ? null : '$' + (n % 1 ? n.toFixed(2) : n); }
  function idr(v) { var n = num(v); return n == null ? null : 'Rp ' + Math.round(n).toLocaleString('id-ID'); }
  function priceOf(m, p) {
    var pr = pricing && pricing[m] ? pricing[m][p] : '';
    return m === 'crypto' ? usd(pr) : idr(pr);
  }
  function loadPricing(cb) {
    if (pricing && Date.now() - pricingAt < 60000) return cb && cb();
    window.fetch('/api/settings').then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok && j.pricing) { pricing = j.pricing; pricingAt = Date.now(); }
    }).catch(function () {}).then(function () { if (cb) cb(); });
  }

  /* ───────────── Tombol UPGRADE di header ───────────── */
  function ensureButton() {
    var badge = el('userStatusBadge');
    if (!badge || el('upgradeBtn')) return;
    var b = document.createElement('button');
    b.id = 'upgradeBtn'; b.type = 'button';
    b.className = 'hidden text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-yellow-500/20 text-yellow-300 border border-yellow-500/50 hover:bg-yellow-500/30';
    b.addEventListener('click', openModal);
    badge.parentNode.insertBefore(b, badge.nextSibling);
    new MutationObserver(syncButton).observe(badge, { childList: true, characterData: true, subtree: true, attributes: true });
  }
  function syncButton() {
    var b = el('upgradeBtn'), badge = el('userStatusBadge'), ty = el('statusType');
    if (!b || !badge || !ty) return;
    var t = String(ty.textContent || '').trim().toUpperCase();
    var show = !badge.classList.contains('hidden') && (t === 'TRIAL' || t === 'MONTHLY');
    b.classList.toggle('hidden', !show);
    b.textContent = '⬆ ' + T('UPGRADE', 'UPGRADE');
  }

  /* ───────────── Modal upgrade ───────────── */
  function statusText() {
    var a = el('statusType'), b = el('statusTimer');
    return ((a && a.textContent) || '').trim() + (b && b.textContent ? ' · ' + b.textContent.trim() : '');
  }
  function planCard(key, title, lines) {
    var on = plan === key;
    var pc = priceOf('crypto', key), pb = priceOf('bank', key);
    var none = T('Harga diumumkan admin', 'Price announced by admin');
    return '<div data-plan="' + key + '" class="cursor-pointer rounded-xl p-2.5 border ' + (on ? 'border-yellow-400 bg-yellow-500/10' : 'border-panelborder bg-darkbg') + '">' +
      '<div class="flex justify-between items-start gap-2"><span class="text-xs font-extrabold text-white">' + title + '</span>' +
      '<span class="text-[9px] font-mono font-bold text-yellow-400 text-right">' +
      '<span class="block">' + T('Crypto', 'Crypto') + ': ' + esc(pc || none) + '</span>' +
      '<span class="block">' + T('Transfer Bank', 'Bank Transfer') + ': ' + esc(pb || none) + '</span></span></div>' +
      '<ul class="mt-1 text-[9px] text-gray-300 space-y-0.5">' + lines.map(function (l) { return '<li>• ' + l + '</li>'; }).join('') + '</ul></div>';
  }
  function renderModal() {
    var box = el('upgBody');
    if (!box) return;
    var mBtn = function (k, label) {
      return '<button type="button" data-method="' + k + '" class="flex-1 text-[10px] font-bold py-1.5 rounded-lg border ' +
        (method === k ? 'border-yellow-400 bg-yellow-500/15 text-yellow-300' : 'border-panelborder bg-darkbg text-gray-300') + '">' + label + '</button>';
    };
    box.innerHTML =
      '<p class="text-[9px] font-mono text-gray-400">' + T('Paket saat ini', 'Current plan') + ': <span class="text-yellow-400 font-bold">' + esc(statusText() || '-') + '</span></p>' +
      '<p class="text-[9px] font-bold text-gray-400">' + T('Metode pembayaran', 'Payment method') + '</p>' +
      '<div class="flex gap-1.5">' + mBtn('crypto', 'Crypto (USDT / BTC)') + mBtn('bank', T('Transfer Bank (IDR)', 'Bank Transfer (IDR)')) + '</div>' +
      '<p class="text-[9px] font-bold text-gray-400">' + T('Pilih paket', 'Choose plan') + '</p>' +
      planCard('monthly', 'Monthly', [
        T('Sinyal unlimited Senin–Jumat', 'Unlimited signals Monday–Friday'),
        T('Sabtu & Minggu: 5 sinyal per hari', 'Saturday & Sunday: 5 signals per day'),
        T('Masa aktif 30 hari', '30-day active period')]) +
      planCard('lifetime', 'Lifetime', [
        T('Akses unlimited ke semua fitur', 'Unlimited access to everything'),
        T('Berlaku selamanya', 'Valid forever')]) +
      '<button id="upgSend" type="button" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 rounded-xl text-xs">' + T('Kirim Request via WhatsApp', 'Send Request via WhatsApp') + '</button>' +
      '<p class="text-[8px] text-gray-500 leading-snug">' + T('Ini hanya request. Harga hanya acuan; admin akan mengaktifkan akun setelah pembayaran dikonfirmasi lewat WhatsApp.',
        'This is only a request. Prices are a reference; the admin will upgrade your account after payment is confirmed on WhatsApp.') + '</p>';
  }
  function message() {
    var email = (localStorage.getItem('alu_user_email') || '-');
    var pr = priceOf(method, plan);
    var methodName = method === 'crypto' ? 'Crypto (USDT TRC-20 / BEP20 / BTC)' : T('Transfer Bank (IDR)', 'Bank Transfer (IDR)');
    var planName = plan === 'monthly' ? 'Monthly' : 'Lifetime';
    return isEn()
      ? ['Hello admin, I would like to upgrade my Alu Signal Z access.', 'Email: ' + email, 'Plan: ' + planName, 'Payment: ' + methodName,
        'Amount: ' + (pr || '(please confirm)'), 'Current plan: ' + (statusText() || '-')].join('\n')
      : ['Halo admin, saya ingin upgrade akses Alu Signal Z.', 'Email: ' + email, 'Paket: ' + planName, 'Pembayaran: ' + methodName,
        'Nominal: ' + (pr || '(mohon konfirmasi)'), 'Paket saat ini: ' + (statusText() || '-')].join('\n');
  }
  function openModal() {
    var m = el('upgModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'upgModal';
      m.className = 'fixed inset-0 flex items-center justify-center p-4';
      m.style.cssText = 'z-index:10000;background:rgba(0,0,0,.65)';
      m.innerHTML = '<div class="w-full max-w-sm bg-cardbg border border-panelborder rounded-2xl p-4 space-y-2.5 max-h-[90vh] overflow-y-auto">' +
        '<div class="flex justify-between items-center"><h3 class="text-sm font-extrabold text-white" id="upgTitle"></h3>' +
        '<button id="upgClose" type="button" class="text-xs text-gray-400 hover:text-white">' + T('Tutup', 'Close') + '</button></div>' +
        '<div id="upgBody" class="space-y-2.5"></div></div>';
      document.body.appendChild(m);
      m.addEventListener('click', function (e) {
        var t = e.target;
        if (t === m || (t.closest && t.closest('#upgClose'))) return closeModal();
        var p = t.closest && t.closest('[data-plan]');
        if (p) { plan = p.getAttribute('data-plan'); return renderModal(); }
        var mt = t.closest && t.closest('[data-method]');
        if (mt) { method = mt.getAttribute('data-method'); return renderModal(); }
        if (t.closest && t.closest('#upgSend')) {
          window.open('https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(message()), '_blank', 'noopener');
        }
      });
    }
    el('upgTitle').textContent = T('Upgrade Layanan', 'Upgrade Service');
    m.style.display = 'flex';
    renderModal();
    loadPricing(renderModal);
  }
  function closeModal() { var m = el('upgModal'); if (m) m.style.display = 'none'; }

  /* ───────────── Kartu SINYAL AKTIF ───────────── */
  function hasTrades() { return typeof trades !== 'undefined' && Array.isArray(trades); }
  function stopLevel(t) { return t.trailSL != null ? t.trailSL : (t.hits && (t.hits.tp1 || t.hits.tp2 || t.hits.tp3) ? t.entry : t.sl); }
  function fp(v) { return typeof fmt === 'function' ? fmt(v) : v; }
  function fpp(v) { return typeof fmtPips === 'function' ? fmtPips(v) : (v > 0 ? '+' : '') + v.toFixed(1) + ' pip'; }
  function colorOf(v) { return v > 0 ? 'text-emerald-400' : v < 0 ? 'text-red-400' : 'text-gray-400'; }

  function ensureActiveCard() {
    if (el('activeSignalsCard')) return el('activeSignalsCard');
    var card = document.createElement('div');
    card.id = 'activeSignalsCard';
    card.className = 'lux-card bg-cardbg rounded-xl border border-panelborder p-2.5 shadow-md space-y-1.5';
    card.innerHTML = '<div class="flex items-center justify-between"><span id="asTitle" class="text-[9px] font-extrabold text-sky-400 tracking-wider"></span>' +
      '<span id="asCount" class="text-[8px] font-mono text-gray-400"></span></div>' +
      '<p id="asRecap" class="text-[8px] font-mono text-gray-300 break-words"></p><div id="asList" class="space-y-1"></div>';
    var left = el('sigLeftCol'), anchor = el('signalDailyRecapBox') || el('highlightList');
    if (left) left.appendChild(card);
    else if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(card, anchor);
    else return null;
    return card;
  }
  function renderActive() {
    if (!hasTrades()) return;
    var card = ensureActiveCard();
    if (!card || card.offsetParent === null) return;
    var list = trades.filter(function (t) { return t && t.key !== 'VISION' && t.status !== 'CLOSED'; });
    var d0 = new Date(); d0.setHours(0, 0, 0, 0);
    var w = 0, l = 0, be = 0, banked = 0;
    trades.forEach(function (t) {
      if (!t || t.status !== 'CLOSED' || t.result === 'CANCEL' || !t.closedAt || t.closedAt < d0.getTime()) return;
      var p = Number(t.pips) || 0; banked += p;
      if (p > 0) w++; else if (p < 0) l++; else be++;
    });
    var floating = 0;
    var rows = list.map(function (t) {
      var pr = typeof prices !== 'undefined' && prices[t.key] ? prices[t.key].price : null;
      var pip = t.pip || (typeof MARKETS !== 'undefined' && MARKETS[t.key] ? MARKETS[t.key].pip : 0.01);
      var pending = t.status === 'PENDING';
      var pips = pr != null && !pending ? (pr - t.entry) * t.dir / pip : null;
      if (pips != null) floating += pips;
      var hits = t.hits || {};
      var maxTp = ['tp1', 'tp2', 'tp3'].reduce(function (m, k, i) { return hits[k] ? i + 1 : m; }, 0);
      var state = pending ? 'PENDING' : (maxTp ? 'TP' + maxTp + ' · SL→' + (t.trailSL != null ? 'TRAIL' : 'BE') : 'RUNNING');
      var tps = ['tp1', 'tp2', 'tp3'].filter(function (k) { return t[k] != null; }).map(function (k) {
        return '<span class="' + (hits[k] ? 'text-emerald-400 font-bold' : 'text-gray-500') + '">' + k.toUpperCase() + (hits[k] ? ' ✓' : ' ' + fp(t[k])) + '</span>';
      }).join(' · ');
      var side = t.dir > 0 ? 'BUY' : 'SELL';
      var right = pending
        ? (pr != null ? '→ ' + (Math.abs(pr - t.entry) / pip).toFixed(1) + ' pip' : '--')
        : (pips != null ? fpp(pips) : '--');
      return '<div class="bg-darkbg border border-panelborder rounded-lg px-2 py-1.5">' +
        '<div class="flex justify-between items-center gap-2"><span class="text-[10px] font-bold text-white">' + esc(t.key) +
        ' <span class="' + (t.dir > 0 ? 'text-sky-400' : 'text-red-400') + '">' + side + '</span>' +
        ' <span class="text-[8px] text-gray-500 font-normal">' + esc(t.style || '') + (t.src === 'bot' ? ' · BOT' : '') + '</span></span>' +
        '<span class="text-[10px] font-mono font-bold ' + colorOf(pips == null ? 0 : pips) + '">' + right + '</span></div>' +
        '<div class="text-[8px] font-mono text-gray-400 mt-0.5">' + esc(state) + ' · Entry ' + fp(t.entry) + ' · SL ' + fp(stopLevel(t)) +
        (pr != null ? ' · live ' + fp(pr) : '') + '</div>' +
        '<div class="text-[8px] font-mono mt-0.5">' + tps + '</div></div>';
    });
    el('asTitle').textContent = T('SINYAL AKTIF', 'ACTIVE SIGNALS');
    el('asCount').textContent = list.length + ' ' + T('aktif', 'active');
    el('asRecap').textContent = T('Floating', 'Floating') + ' ' + fpp(floating) + ' · ' + T('Hari ini', 'Today') + ' ' + w + 'W/' + l + 'L/' + be + 'BE · ' + fpp(banked);
    el('asList').innerHTML = rows.length ? rows.join('') : '<p class="text-[9px] text-gray-500 text-center py-2">' + T('Belum ada sinyal aktif.', 'No active signals.') + '</p>';
  }

  /* ───────────── Jalankan ───────────── */
  function boot() {
    ensureButton(); syncButton(); ensureActiveCard(); renderActive();
    setInterval(function () { ensureButton(); syncButton(); renderActive(); }, 1500);
    loadPricing();
  }
  if (document.readyState === 'complete') setTimeout(boot, 600);
  else window.addEventListener('load', function () { setTimeout(boot, 800); });
})();
