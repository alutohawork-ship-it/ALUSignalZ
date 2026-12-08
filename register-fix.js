/* register-fix.js — form permintaan akses (tanpa daftar otomatis).
   Alur: pilih bahasa -> isi email -> pilih paket (+ metode bayar) -> kirim ke WhatsApp admin.
   Admin mendaftarkan klien secara manual dari dashboard admin. */
(function () {
  var WA = '6282317895931';
  // Harga dari tab Harga di dashboard admin (GET /api/settings). Hanya acuan; nominal ikut ke template chat WhatsApp.
  var pricing = null, pricingAt = 0;
  function pnum(v) { var n = Number(String(v == null ? '' : v).replace(/[^0-9.]/g, '')); return isFinite(n) && n > 0 ? n : null; }
  function usd(v) { var n = pnum(v); return n == null ? null : '$' + (n % 1 ? n.toFixed(2) : n); }
  function idr(v) { var n = pnum(v); return n == null ? null : 'Rp ' + Math.round(n).toLocaleString('id-ID'); }
  function priceOf(m, p) { var pr = pricing && pricing[m] ? pricing[m][p] : ''; return m === 'crypto' ? usd(pr) : idr(pr); }
  function loadPricing() {
    if (pricing && Date.now() - pricingAt < 60000) return;
    window.fetch('/api/settings').then(function (r) { return r.json(); }).then(function (j) {
      if (j && j.ok && j.pricing) { pricing = j.pricing; pricingAt = Date.now(); if (box) render(); }
    }).catch(function () {});
  }
  function priceHtml(k, L) {
    var pc = priceOf('crypto', k), pb = priceOf('bank', k);
    return '<span class="text-[9px] font-mono text-yellow-400 text-right"><span class="block">Crypto: ' + esc(pc || L.priceSoon) + '</span>' +
      '<span class="block">Bank: ' + esc(pb || L.priceSoon) + '</span></span>';
  }
  var TXT = {
    id: {
      pickLang: 'Pilih bahasa', daftar: 'Daftar Akses', back: 'Kembali', close: 'Tutup',
      email: 'Email', emailPh: 'nama@email.com', plan: 'Pilih paket', pay: 'Metode pembayaran',
      tnc: 'Syarat & ketentuan', agree: 'Saya sudah membaca dan menyetujui syarat & ketentuan',
      send: 'Kirim Permintaan via WhatsApp', needEmail: 'Isi email dulu.', needPlan: 'Pilih paket dulu.',
      needPay: 'Pilih metode pembayaran.', needAgree: 'Centang syarat & ketentuan dulu.',
      price: 'Harga', priceSoon: 'Akan diinformasikan admin',
      note: 'Pendaftaran ini hanya permintaan. Admin akan mendaftarkan akun Anda secara manual setelah menghubungi via WhatsApp.'
    },
    en: {
      pickLang: 'Choose language', daftar: 'Request Access', back: 'Back', close: 'Close',
      email: 'Email', emailPh: 'name@email.com', plan: 'Choose plan', pay: 'Payment method',
      tnc: 'Terms & conditions', agree: 'I have read and agree to the terms & conditions',
      send: 'Send Request via WhatsApp', needEmail: 'Enter your email first.', needPlan: 'Choose a plan first.',
      needPay: 'Choose a payment method.', needAgree: 'Please accept the terms first.',
      price: 'Price', priceSoon: 'To be announced by admin',
      note: 'This is only a request. The admin will register your account manually after contacting you on WhatsApp.'
    }
  };
  var PLANS = {
    free: {
      id: { name: 'Free Trial 1 Bulan', pay: false,
        feat: ['Chart-Z (charting seperti TradingView)', 'Signal hari 1: 5 · hari 2: 4 · hari 3: 3', 'Signal hari 4–7: 2 per hari · hari 8–14: 1 per hari', 'Hari 15–30: tanpa signal, akses tetap aktif', 'Masa akses 30 hari penuh'],
        tnc: 'Signal: kuota dihitung per hari dan direset 00:00 WIB. Kuota yang tidak terpakai tidak diakumulasi ke hari berikutnya. Signal bersifat edukasi, bukan saran keuangan. Trading berisiko kehilangan modal.' },
      en: { name: 'Free Trial 1 Month', pay: false,
        feat: ['Chart-Z (TradingView-style charting)', 'Signals day 1: 5 · day 2: 4 · day 3: 3', 'Signals day 4–7: 2 per day · day 8–14: 1 per day', 'Day 15–30: no signals, access stays active', 'Full 30-day access period'],
        tnc: 'Signals: quota is counted per day and resets at 00:00 WIB. Unused quota does not carry over. Signals are for education only, not financial advice. Trading carries the risk of losing capital.' }
    },
    monthly: {
      id: { name: 'Monthly', pay: true,
        feat: ['Signal unlimited Senin–Jumat', 'Sabtu & Minggu: 5 signal per hari', 'Masa aktif 30 hari'],
        tnc: 'Langganan Monthly berlaku 30 hari sejak akun diaktifkan admin. Akun diaktifkan setelah pembayaran dikonfirmasi admin. Pembayaran hanya melalui metode yang tertera. Setelah akun aktif, pengembalian dana tidak tersedia.' },
      en: { name: 'Monthly', pay: true,
        feat: ['Unlimited signals Monday–Friday', 'Saturday & Sunday: 5 signals per day', '30-day active period'],
        tnc: 'The Monthly plan is valid for 30 days from the date the admin activates the account. The account is activated after payment is confirmed by the admin. Payment is only through the listed methods. Refunds are not available once the account is active.' }
    },
    lifetime: {
      id: { name: 'Lifetime', pay: true,
        feat: ['Unlimited semua akses tanpa batas', 'Berlaku selamanya'],
        tnc: 'Lifetime membuka semua akses tanpa batas. Akun diaktifkan setelah pembayaran dikonfirmasi admin. Pembayaran hanya melalui metode yang tertera. Setelah akun aktif, pengembalian dana tidak tersedia.' },
      en: { name: 'Lifetime', pay: true,
        feat: ['Unlimited access to everything', 'Valid forever'],
        tnc: 'Lifetime unlocks all access without limits. The account is activated after payment is confirmed by the admin. Payment is only through the listed methods. Refunds are not available once the account is active.' }
    }
  };
  var PAY = [
    { k: 'usdt_trc20', id: 'USDT TRC-20', en: 'USDT TRC-20', cur: '$' },
    { k: 'usdt_bep20', id: 'USDT BEP20', en: 'USDT BEP20', cur: '$' },
    { k: 'btc', id: 'BTC', en: 'BTC', cur: '$' },
    { k: 'bank', id: 'Bank Transfer (IDR)', en: 'Bank Transfer (IDR)', cur: 'IDR' }
  ];

  var st = { lang: null, email: '', plan: null, pay: null, agree: false };
  var box = null;

  function t(k) { return TXT[st.lang][k]; }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }

  function msg() {
    var em = st.email;
    if (st.lang === 'id') {
      if (st.plan === 'free') return 'Hallo ,\nsaya mau daftar akses Signal Z\nAkses : free/trial\nemail : ' + em + '\nterimakasih';
      var pl = st.plan === 'monthly' ? 'Monthly' : 'Life time';
      var p = PAY.filter(function (x) { return x.k === st.pay; })[0];
      var nom = priceOf(p.cur === '$' ? 'crypto' : 'bank', st.plan);
      var harga = nom ? nom + (p.cur === '$' ? ' (crypto)' : ' (bank transfer)') : (p.cur === '$' ? '----- $ (crypto)' : '----- IDR (bank transfer)');
      return 'Hallo\nSaya mau berlangganan Signal Z\nAkses : ' + pl + '\nEmail : ' + em + '\nHarga : ' + harga + '\nmetode pembayaran : ' + p.id + '\nsaya mau minta Alamat wallet crypto/BTC/rekening bank transfernya\nterimakasih';
    }
    if (st.plan === 'free') return 'Hello,\nI would like to request access to Signal Z\nAccess: free/trial\nemail: ' + em + '\nthank you';
    var pl2 = st.plan === 'monthly' ? 'Monthly' : 'Lifetime';
    var p2 = PAY.filter(function (x) { return x.k === st.pay; })[0];
    var nom2 = priceOf(p2.cur === '$' ? 'crypto' : 'bank', st.plan);
    var harga2 = nom2 ? nom2 + (p2.cur === '$' ? ' (crypto)' : ' (bank transfer)') : (p2.cur === '$' ? '----- $ (crypto)' : '----- IDR (bank transfer)');
    return 'Hello\nI would like to subscribe to Signal Z\nAccess: ' + pl2 + '\nEmail: ' + em + '\nPrice: ' + harga2 + '\npayment method: ' + p2.en + '\nPlease send me the crypto wallet address / BTC address / bank account for transfer\nthank you';
  }

  function render() {
    if (!box) return;
    var ei = document.getElementById('rgEmail'); if (ei) st.email = ei.value;
    var h = '';
    if (!st.lang) {
      h = '<h3 class="text-sm font-extrabold text-white mb-3">' + TXT.id.pickLang + ' / ' + TXT.en.pickLang + '</h3>' +
        '<div class="grid grid-cols-2 gap-2">' +
        '<button data-lang="id" class="rg-b py-3 rounded-lg bg-yellow-500 text-darkbg font-bold text-xs">Bahasa Indonesia</button>' +
        '<button data-lang="en" class="rg-b py-3 rounded-lg bg-yellow-500 text-darkbg font-bold text-xs">English</button></div>';
    } else {
      var L = TXT[st.lang];
      h += '<div class="flex justify-between items-center mb-3"><h3 class="text-sm font-extrabold text-white">' + L.daftar + '</h3>' +
        '<button data-act="close" class="text-gray-400 text-xs">' + L.close + '</button></div>';
      h += '<label class="text-[10px] font-bold text-gray-400 block mb-1">' + L.email + '</label>' +
        '<input id="rgEmail" type="email" placeholder="' + L.emailPh + '" value="' + esc(st.email) + '" class="w-full bg-darkbg border border-panelborder rounded-lg p-2.5 text-xs font-mono text-white mb-3">';
      h += '<p class="text-[10px] font-bold text-gray-400 mb-1">' + L.plan + '</p><div class="space-y-2 mb-3">';
      ['free', 'monthly', 'lifetime'].forEach(function (k) {
        var P = PLANS[k][st.lang];
        var on = st.plan === k;
        h += '<div data-plan="' + k + '" class="rg-b cursor-pointer rounded-lg border p-2.5 ' + (on ? 'border-yellow-500 bg-yellow-500/10' : 'border-panelborder bg-darkbg') + '">' +
          '<div class="flex justify-between items-center"><span class="text-xs font-bold text-white">' + esc(P.name) + '</span>' +
          (PLANS[k].id.pay ? priceHtml(k, L) : '') + '</div>' +
          '<ul class="mt-1 space-y-0.5 text-[10px] text-gray-300">' + P.feat.map(function (f) { return '<li>• ' + esc(f) + '</li>'; }).join('') + '</ul></div>';
      });
      h += '</div>';
      if (st.plan && PLANS[st.plan][st.lang].pay !== undefined && PLANS[st.plan].id.pay) {
        h += '<p class="text-[10px] font-bold text-gray-400 mb-1">' + L.pay + '</p><div class="grid grid-cols-2 gap-1.5 mb-3">' +
          PAY.map(function (p) {
            var on = st.pay === p.k;
            return '<button data-pay="' + p.k + '" class="rg-b py-2 rounded-lg border text-[10px] font-bold ' + (on ? 'border-yellow-500 bg-yellow-500/15 text-yellow-300' : 'border-panelborder bg-darkbg text-gray-300') + '">' + esc(p[st.lang]) + '</button>';
          }).join('') + '</div>';
      }
      if (st.plan) {
        var T2 = PLANS[st.plan][st.lang];
        h += '<div class="bg-darkbg border border-panelborder rounded-lg p-2.5 mb-2"><p class="text-[10px] font-bold text-gray-400 mb-1">' + L.tnc + ' — ' + esc(T2.name) + '</p><p class="text-[10px] text-gray-300 leading-relaxed">' + esc(T2.tnc) + '</p></div>';
        h += '<label class="flex items-start gap-2 text-[10px] text-gray-300 mb-3"><input id="rgAgree" type="checkbox" ' + (st.agree ? 'checked' : '') + '> ' + L.agree + '</label>';
      }
      h += '<button data-act="send" class="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold py-2.5 rounded-lg text-xs">' + L.send + '</button>';
      h += '<p class="text-[9px] text-gray-500 mt-2">' + L.note + '</p>';
      if (st.lang) h = '<button data-act="back" class="text-[10px] text-accentblue mb-2">← ' + TXT[st.lang].back + '</button>' + h;
    }
    box.querySelector('.rg-body').innerHTML = h;
  }

  function fail(k) { alert(t(k)); }

  function open() {
    if (box) return;
    box = document.createElement('div');
    box.id = 'rgOverlay';
    box.style.cssText = 'position:fixed;inset:0;z-index:70;background:rgba(11,14,20,.94);display:flex;align-items:center;justify-content:center;padding:16px';
    box.innerHTML = '<div class="w-full max-w-sm bg-cardbg border border-panelborder rounded-2xl p-4 shadow-2xl max-h-[92vh] overflow-y-auto"><div class="rg-body"></div></div>';
    document.body.appendChild(box);
    loadPricing();
    box.addEventListener('click', function (e) {
      var el = e.target.closest('[data-lang],[data-plan],[data-pay],[data-act]');
      if (!el) return;
      if (el.dataset.lang) { st.lang = el.dataset.lang; }
      else if (el.dataset.plan) { st.plan = el.dataset.plan; st.pay = null; st.agree = false; }
      else if (el.dataset.pay) { st.pay = el.dataset.pay; }
      else if (el.dataset.act === 'close') { box.remove(); box = null; return; }
      else if (el.dataset.act === 'back') { st.lang = null; }
      else if (el.dataset.act === 'send') {
        var em = (document.getElementById('rgEmail') || {}).value || '';
        st.email = em.trim();
        var cb = document.getElementById('rgAgree');
        st.agree = cb ? cb.checked : st.agree;
        if (!st.email || st.email.indexOf('@') < 0) return fail('needEmail');
        if (!st.plan) return fail('needPlan');
        if (PLANS[st.plan].id.pay && !st.pay) return fail('needPay');
        if (!st.agree) return fail('needAgree');
        window.open('https://wa.me/' + WA + '?text=' + encodeURIComponent(msg()), '_blank', 'noopener');
        return;
      }
      render();
    });
    box.addEventListener('change', function (e) {
      if (e.target.id === 'rgAgree') st.agree = e.target.checked;
      if (e.target.id === 'rgEmail') st.email = e.target.value;
    });
    render();
  }

  function attach() {
    var exist = document.getElementById('rgOpenBtn');
    if (exist) {
      if (!exist.__rgBound) {
        exist.__rgBound = true;
        exist.onclick = function () { st.lang = null; st.plan = null; st.pay = null; st.agree = false; open(false); };
      }
      return;
    }
    var form = document.getElementById('authForm');
    if (!form || !form.parentElement) return;
    var b = document.createElement('button');
    b.id = 'rgOpenBtn';
    b.type = 'button';
    b.textContent = 'DAFTAR AKSES / REQUEST ACCESS';
    b.className = 'w-full border border-yellow-500/50 text-yellow-300 font-bold py-2.5 rounded-xl text-xs';
    b.onclick = function () { st.lang = null; st.plan = null; st.pay = null; st.agree = false; open(); };
    form.parentElement.appendChild(b);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach); else attach();
  setInterval(attach, 1500);
})();
