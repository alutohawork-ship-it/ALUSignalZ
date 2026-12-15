/* api-bridge.js (v4, hemat request): semua polling harga live (api-bridge, biquote-feed, ws-auth-sync, Chart-Z)
   digabung jadi SATU request ke server per ~2,5 dtk lewat cache di browser; tab tersembunyi memakai cache 30 dtk.
   (v3): jembatan frontend (GitHub Pages) ke API Netlify.
   - /api/* diarahkan ke API_BASE.
   - /api/telegram/* diarahkan ke TELEGRAM_WORKER_URL.
   - /api/stream-token dijawab langsung di browser (XBTFX sudah tidak dipakai), tidak ada request ke Netlify.
   - WebSocket xbtfx / alamat tidak valid dimatikan (koneksi palsu, tidak ada reconnect).
   - Harga live: poll /api/candles mode live, masuk ke onQuote() halaman.
   - Badge WS: teks XBTFX diganti status API. */
(function () {
  window.SIG_PAIRS = ['XAUUSD', 'BTCUSD', 'USDJPY', 'GBPUSD', 'EURUSD', 'ETHUSD', 'GBPJPY', 'XAGUSD', 'USTEC', 'US30', 'US500', 'DE30', 'UK100', 'JP225'];
  var TELEGRAM_WORKER_URL = 'https://alusignalz-telegram.aliyudintoha1.workers.dev';
  // Daftar Worker: Utama + Cadangan (isi URL Worker cadangan dari akun Cloudflare ke-2 / host lain, tanpa / di akhir)
  var API_BASES = [
    'https://alusignalz.alutoha-work.workers.dev',
    'https://alusignalz-cadangan.aliyudintoha1.workers.dev'
  ];
  try {
    var savedBackup = localStorage.getItem('alu_api_backup_url');
    if (savedBackup && /^https?:\/\//i.test(savedBackup.trim())) API_BASES.push(savedBackup.trim().replace(/\/+$/, ''));
  } catch (e) {}
  API_BASES = API_BASES.map(function (s) { return String(s || '').trim().replace(/\/+$/, ''); }).filter(function (s, i, a) { return s && a.indexOf(s) === i; });
  var activeBaseIdx = 0;
  var workerCooldownUntil = {};
  var API_BASE = API_BASES[0];
  window.setAluBackupWorker = function (url) {
    var clean = String(url || '').trim().replace(/\/+$/, '');
    try { if (clean) localStorage.setItem('alu_api_backup_url', clean); else localStorage.removeItem('alu_api_backup_url'); } catch (e) {}
    if (clean && API_BASES.indexOf(clean) === -1) API_BASES.push(clean);
    return API_BASES.slice();
  };
  window.__aluApiStatus = function () {
    return { active: API_BASES[activeBaseIdx] || API_BASE, activeIndex: activeBaseIdx, bases: API_BASES.slice(), telegram: TELEGRAM_WORKER_URL, cooldowns: Object.assign({}, workerCooldownUntil) };
  };
  var LASTSRC = {};
  var apiOk = null; // null = belum tahu, true = poll berhasil, false = gagal
  var LABEL_OF = {
    'biquote-fallback': 'Biquote', 'tickerlayer-fallback': 'TickerLayer',
    'binance-fallback': 'Binance', 'yahoo-fallback': 'Yahoo',
    'cache': 'server (cache)', 'stale-cache': 'server (cache)',
    'fallback-partial': 'server (parsial)', 'empty': 'server (kosong)'
  };

  // ── Salinan lokal drawing Chart-Z (garis, fib, dll) per email di browser ──
  var DKEY = 'alu_chart_z_drawings_v1';
  function hasKeys(o) { return !!o && typeof o === 'object' && Object.keys(o).some(function (k) { return Array.isArray(o[k]) && o[k].length; }); }
  function localDrawings(em) { try { return (JSON.parse(localStorage.getItem(DKEY) || '{}')[em]) || null; } catch (e) { return null; } }
  function saveLocalDrawings(em, by) { try { var all = JSON.parse(localStorage.getItem(DKEY) || '{}'); all[em] = by || {}; localStorage.setItem(DKEY, JSON.stringify(all)); } catch (e) {} }

  // ── Penggabung request harga live: banyak poller -> satu request ──
  var LIVE_TTL = 5000;          // umur cache saat tab terlihat
  var LIVE_TTL_HIDDEN = 60000;  // umur cache saat tab tersembunyi
  var rateLimitUntil = 0;
  var liveCache = {};           // SYM -> { q, at, stale }
  var liveTried = {};           // SYM -> waktu terakhir diminta ke server (juga untuk simbol yang tidak dijawab)
  var liveSeen = {};            // SYM -> waktu terakhir diminta oleh poller mana pun
  var liveInflight = null;
  function nsym(x) { return String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function jsonResp(obj, status) {
    return new Response(JSON.stringify(obj), { status: status || 200, headers: { 'content-type': 'application/json' } });
  }
  function liveResponse(syms) {
    var now = Date.now(), quotes = [], stale = false;
    syms.forEach(function (s) {
      var h = liveCache[s];
      if (!h) return;
      quotes.push(h.q);
      if (h.stale || now - h.at > 10000) stale = true;
    });
    return jsonResp({ ok: true, quotes: quotes, source: 'bridge-cache', at: now, stale: stale });
  }
  function realLive(u, o, body) {
    var now = Date.now();
    if (now < rateLimitUntil) return Promise.resolve({ passthrough: jsonResp({ ok: false, error: 'Rate limit cooldown' }, 429) });
    var want = Object.keys(liveSeen).filter(function (s) { return now - liveSeen[s] < 60000; }).slice(0, 16);
    var b = Object.assign({}, body, { symbols: want });
    return fetchWithFailover(u, Object.assign({}, o, { body: JSON.stringify(b) })).then(function (r) {
      if (r.status === 429) {
        rateLimitUntil = Date.now() + 30000;
        window.__aluApiRateLimitedUntil = rateLimitUntil;
        return { passthrough: r };
      }
      return r.clone().json().then(function (j) {
        if (!r.ok || !j || !j.ok || !Array.isArray(j.quotes)) return { passthrough: r };
        var tOk = Date.now();
        want.forEach(function (s) { liveTried[s] = tOk; });
        j.quotes.forEach(function (q) {
          var k = nsym(q && q.symbol);
          if (k) liveCache[k] = { q: q, at: tOk, stale: !!j.stale };
        });
        return {};
      }, function () { return { passthrough: r }; });
    });
  }
  function liveRequest(u, o, body, depth) {
    var syms = (Array.isArray(body.symbols) ? body.symbols : []).map(nsym).filter(Boolean);
    if (!syms.length) return fetchWithFailover(u, o);
    var t0 = Date.now();
    syms.forEach(function (s) { liveSeen[s] = t0; });
    var ttl = document.hidden ? LIVE_TTL_HIDDEN : LIVE_TTL;
    var fresh = syms.every(function (s) { return liveTried[s] && t0 - liveTried[s] < ttl; });
    if (fresh) return Promise.resolve(liveResponse(syms));
    if (!liveInflight) {
      // tunggu 60 ms supaya poller lain yang bersamaan ikut terkumpul dalam satu request
      liveInflight = new Promise(function (ok) { setTimeout(ok, 60); })
        .then(function () { return realLive(u, o, body); })
        .then(
          function (res) { liveInflight = null; return res; },
          function (e) { liveInflight = null; throw e; }
        );
    }
    return liveInflight.then(function (res) {
      if (res && res.passthrough) return res.passthrough.clone();
      var missed = syms.some(function (s) { return !liveTried[s] || liveTried[s] < t0; });
      if (missed && !depth) return liveRequest(u, o, body, 1);
      return liveResponse(syms);
    });
  }

  // Failover otomatis antar-Worker (jika Worker utama kena 429/1027 atau 5xx/offline, pindah ke Worker cadangan)
  var _fetch = window.fetch;
  function pickHealthyBaseIdx(startIdx) {
    var now = Date.now(), n = API_BASES.length;
    for (var step = 0; step < n; step++) {
      var idx = (startIdx + step) % n;
      var base = API_BASES[idx];
      if (!workerCooldownUntil[base] || now >= workerCooldownUntil[base]) return idx;
    }
    return -1;
  }
  function fetchWithFailover(u, o, triedCount, startIdx) {
    var n = API_BASES.length;
    var attempt = triedCount || 0;
    var idx = pickHealthyBaseIdx(startIdx != null ? startIdx : activeBaseIdx);
    if (idx === -1) idx = activeBaseIdx;
    activeBaseIdx = idx;
    API_BASE = API_BASES[idx];
    return _fetch.call(window, API_BASE + u, o).then(function (r) {
      var failStatus = r && (r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504);
      if (failStatus && n > 1 && attempt + 1 < n) {
        workerCooldownUntil[API_BASE] = Date.now() + 300000; // 5 menit cooldown untuk Worker yg limit/down
        var nextIdx = pickHealthyBaseIdx((idx + 1) % n);
        if (nextIdx !== -1 && nextIdx !== idx) {
          activeBaseIdx = nextIdx;
          API_BASE = API_BASES[nextIdx];
          return fetchWithFailover(u, o, attempt + 1, nextIdx);
        }
      }
      if (r && r.status === 429) {
        rateLimitUntil = Date.now() + 30000;
        window.__aluApiRateLimitedUntil = rateLimitUntil;
      }
      return r;
    }, function (err) {
      if (n > 1 && attempt + 1 < n) {
        workerCooldownUntil[API_BASE] = Date.now() + 120000;
        var nextIdx = pickHealthyBaseIdx((idx + 1) % n);
        if (nextIdx !== -1 && nextIdx !== idx) {
          activeBaseIdx = nextIdx;
          API_BASE = API_BASES[nextIdx];
          return fetchWithFailover(u, o, attempt + 1, nextIdx);
        }
      }
      throw err;
    });
  }
  window.fetch = function (u, o) {
    var isApi = typeof u === 'string' && u.indexOf('/api/') === 0;
    if (isApi && u.indexOf('/api/telegram/') === 0) {
      return _fetch.call(window, TELEGRAM_WORKER_URL + u, o);
    }
    if (isApi && u.indexOf('/api/stream-token') === 0) {
      return Promise.resolve(new Response(JSON.stringify({ ok: false, msg: 'Stream XBTFX dinonaktifkan' }),
        { status: 404, headers: { 'content-type': 'application/json' } }));
    }
    if (isApi && u.indexOf('/api/candles') === 0 && o && typeof o.body === 'string') {
      var lb = null;
      try { lb = JSON.parse(o.body); } catch (e) {}
      if (lb && lb.mode === 'live') return liveRequest(u, o, lb);
    }
    if (isApi && u.indexOf('/api/candles') === 0 && o && typeof o.body === 'string') {
      try {
        var bq = JSON.parse(o.body);
        if (bq.mode === undefined && bq.symbol && !bq.allowAnySymbol) { bq.allowAnySymbol = true; o = Object.assign({}, o, { body: JSON.stringify(bq) }); }
      } catch (e) {}
    }
    if (isApi && window.__aluApiRateLimitedUntil && Date.now() < window.__aluApiRateLimitedUntil && u.indexOf('/api/generate') !== 0 && u.indexOf('/api/user-info') !== 0 && u.indexOf('/api/telegram/') !== 0) {
      return Promise.resolve(jsonResp({ ok: false, error: 'Worker rate limit cooldown (1027)' }, 429));
    }
    var p = isApi ? fetchWithFailover(u, o) : _fetch.call(this, u, o);
    if (isApi) {
      p.then(function (r) {
        if (r && r.status === 429) window.__aluApiRateLimitedUntil = Date.now() + 30000;
      }).catch(function () {});
    }
    if (isApi && u.indexOf('/api/candles') === 0 && o && typeof o.body === 'string') {
      try {
        var b = JSON.parse(o.body);
        if (b.mode === undefined && b.symbol && b.interval) {
          var key = b.symbol + '|' + b.interval;
          p.then(function (r) { return r.clone().json(); })
            .then(function (j) { if (j && j.source) LASTSRC[key] = j.source; })
            .catch(function () {});
        }
      } catch (e) {}
    }
    if (isApi && u.indexOf('/api/candles') === 0 && o && typeof o.body === 'string') {
      try {
        var bd = JSON.parse(o.body);
        var em = bd.email || bd.value;
        if (bd.mode === 'drawings-save' && em) saveLocalDrawings(em, bd.bySymbol);
        if (bd.mode === 'drawings-get' && em) {
          p = p.then(function (r) {
            return r.clone().json().then(function (j) {
              if (j && j.ok && hasKeys(j.bySymbol)) { saveLocalDrawings(em, j.bySymbol); return r; }
              var loc = localDrawings(em);
              if (hasKeys(loc)) { j = j || { ok: true }; j.bySymbol = loc; j.source = 'local'; }
              return new Response(JSON.stringify(j), { status: r.status, headers: { 'content-type': 'application/json' } });
            }).catch(function () { return r; });
          });
        }
      } catch (e) {}
    }
    return p;
  };

  // WebSocket: hanya izinkan URL ws/wss yang valid dan bukan XBTFX
  var _WS = window.WebSocket;
  function dead() { this.readyState = 0; this.close = function () {}; this.send = function () {}; return this; }
  window.WebSocket = function (url, proto) {
    var s = String(url || '');
    if (s.indexOf('xbtfx') !== -1 || !/^wss?:\/\//.test(s)) return dead.call(this);
    return new _WS(url, proto);
  };
  window.WebSocket.OPEN = 1; window.WebSocket.CONNECTING = 0;
  window.WebSocket.CLOSING = 2; window.WebSocket.CLOSED = 3;

  // Harga live dari server
  function liveSyms() {
    var m = (typeof window.market === 'string' && window.market && window.market !== 'VISION') ? window.market : null;
    return ['XAUUSD', 'BTCUSD'].concat(window.SIG_PAIRS || [], [m]).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
  }
  function poll() {
    var email = localStorage.getItem('alu_user_email');
    if (!email || typeof window.onQuote !== 'function') return;
    if (document.hidden) return;
    window.fetch('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'live', email: email, value: email, symbols: liveSyms() })
    })
      .then(function (r) {
        if (r.status === 429) { apiOk = 'limit'; setBadge(); throw new Error('limit'); }
        return r.json();
      })
      .then(function (j) {
        if (!j || !j.ok || !Array.isArray(j.quotes) || j.quotes.length === 0) throw new Error('bad');
        j.quotes.forEach(function (q) {
          window.onQuote({ channel: 'quote', symbol: q.symbol, bid: q.bid, ask: q.ask, price: q.price });
        });
        apiOk = true; setBadge();
      })
      .catch(function () { if (apiOk !== 'limit') apiOk = false; setBadge(); });
  }
  function setBadge() {
    if (typeof window.wsBadge !== 'function') return;
    if (apiOk === 'limit') return window.wsBadge('API LIMIT', 'red');
    var okLabel = activeBaseIdx > 0 ? 'API CADANGAN' : 'API LIVE';
    window.wsBadge(apiOk === null ? 'API MENCARI...' : apiOk === true ? okLabel : 'API OFF', apiOk === true ? 'green' : apiOk === false ? 'red' : 'yellow');
  }

  // Gambar ulang ringan: 500 ms, dan berhenti saat jari menyentuh SMC atau halaman tidak terlihat
  var touching = false;
  ['pointerdown', 'touchstart'].forEach(function (ev) {
    document.addEventListener(ev, function (e) { if (e.target && e.target.id === 'smcCanvas') touching = true; }, true);
  });
  ['pointerup', 'pointercancel', 'touchend', 'touchcancel'].forEach(function (ev) {
    document.addEventListener(ev, function () { touching = false; }, true);
  });
  setInterval(function () {
    if (document.hidden || touching) return;
    if (typeof window.market === 'string' && window.market === 'VISION') return;
    if (typeof window.drawChart === 'function') window.drawChart();
    if (typeof window.drawSMC === 'function') window.drawSMC();
  }, 1000);

  window.addEventListener('load', function () {
    // Badge: teks XBTFX dari halaman diganti status API
    if (typeof window.wsBadge === 'function') {
      var origBadge = window.wsBadge;
      window.wsBadge = function (text, color) {
        if (/XBTFX|CLOSED|SESI/i.test(String(text))) return setBadge();
        return origBadge(text, color);
      };
    }
    setBadge();
    poll();
    setInterval(poll, 6000);

    // Label sumber candle
    if (typeof window.srcOf === 'function') {
      window.srcOf = function (k, iv) {
        if (k === 'VISION') return 'Vision AI';
        var sym = (typeof CSYM !== 'undefined' && CSYM[k]) || (typeof workingSym !== 'undefined' && workingSym[k]) || k;
        var s = LASTSRC[sym + '|' + iv];
        if (!s) return 'memuat';
        return LABEL_OF[s] || 'server';
      };
    }
  });
  // ── Sinkron bahasa: header (ID/EN) <-> kalender & berita (AluI18n) ──
  function syncFromHeader(l) {
    if (l !== 'id' && l !== 'en') return;
    if (window.AluI18n) window.AluI18n.setLang(l);
    var sel = document.querySelector('select[data-k="lang"]');
    if (sel && sel.value !== l) { sel.value = l; sel.dispatchEvent(new Event('change', { bubbles: true })); }
    else if (window.__aluNews && typeof window.__aluNews.rerender === 'function') window.__aluNews.rerender();
  }
  function headerLang() { return document.documentElement.lang === 'en' ? 'en' : 'id'; }
  // Tombol ID/EN di header: halaman mengganti bahasanya dulu, lalu kita ikuti
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#langBtn')) setTimeout(function () { syncFromHeader(headerLang()); }, 0);
  });
  // Pilihan bahasa di kalender: ubah juga bahasa header
  document.addEventListener('change', function (e) {
    if (!e.target || !e.target.matches || !e.target.matches('select[data-k="lang"]')) return;
    var l = e.target.value;
    if (typeof window.applyLang === 'function' && typeof window.lang !== 'undefined' && window.lang !== l) { window.langMode = l; window.lang = l; window.applyLang(); }
  });
  window.addEventListener('load', function () { setTimeout(function () { syncFromHeader(headerLang()); }, 400); });
})();


/* ── Signal Z mengikuti simbol Chart-Z ── */
(function () {
  var LAST = null;
  function chartZSym() {
    try { var st = JSON.parse(localStorage.getItem('alu_chart_z_state_v5') || '{}'); return st.symbol ? String(st.symbol).toUpperCase() : null; }
    catch (e) { return null; }
  }
  function ensureMarket(k) {
    if (typeof MARKETS === 'undefined' || MARKETS[k]) return;
    var isIdx = ['USTEC', 'US30', 'US500', 'DE30', 'UK100', 'JP225'].indexOf(k) >= 0;
    MARKETS[k] = { aliases: [k], min: 0, max: 1e12, pip: isIdx ? 1 : (k.indexOf('JPY') > -1 ? 0.001 : (k === 'XAGUSD' ? 0.01 : 0.0001)), tv: '', h24: true };
    if (typeof ALIAS_MAP !== 'undefined') ALIAS_MAP.set(k.replace(/[^A-Z0-9]/g, ''), k);
  }
  setInterval(function () {
    var sel = document.getElementById('marketSelect');
    if (!sel) return;
    var s = chartZSym();
    if (!s || s === LAST || window.SIG_PAIRS.indexOf(s) < 0) return;  // hanya pair Signal Z
    LAST = s;
    if (sel.value === 'AUTOBOT' || sel.value === 'CHATBOT' || sel.value === 'VISION') return;
    ensureMarket(s);
    if (!Array.from(sel.options).some(function (o) { return o.value === s; })) sel.add(new Option(s, s));
    sel.value = s;
    if (typeof syncMarket === 'function') syncMarket();
  }, 1500);
})();

/* ── Pair Signal Z: 8 pair utama + 6 pair Index (USTEC, US30, US500, DE30, UK100, JP225) ── */
(function () {
  var pairs = window.SIG_PAIRS || [];
  var idxPairs = ['USTEC', 'US30', 'US500', 'DE30', 'UK100', 'JP225'];
  pairs.forEach(function (k) {
    if (typeof MARKETS === 'undefined' || MARKETS[k]) return;
    var pipVal = idxPairs.indexOf(k) >= 0 ? 1 : (k.indexOf('JPY') > -1 ? 0.001 : (k === 'ETHUSD' ? 0.1 : (k === 'XAGUSD' ? 0.01 : 0.0001)));
    MARKETS[k] = { aliases: [k], min: 0, max: 1e12, pip: pipVal, tv: '', h24: true };
    if (typeof ALIAS_MAP !== 'undefined') ALIAS_MAP.set(k.replace(/[^A-Z0-9]/g, ''), k);
    if (typeof KEYS !== 'undefined' && KEYS.indexOf(k) < 0) KEYS.push(k);
  });
  function addOpts() {
    var sel = document.getElementById('marketSelect');
    if (!sel) return;
    var have = new Set(Array.from(sel.options).map(function (o) { return o.value; }));
    pairs.forEach(function (k) { if (!have.has(k)) sel.add(new Option(k, k)); });
  }
  window.addEventListener('load', addOpts);
  addOpts();
})();

/* ── Tombol Header: Connect Telegram VIP (anti popup-blocker HP) ── */
(function () {
  function showTgModal(title, bodyHtml, linkUrl) {
    var old = document.getElementById('aluTgVipModal');
    if (old) old.remove();
    var wrap = document.createElement('div');
    wrap.id = 'aluTgVipModal';
    wrap.className = 'fixed inset-0 z-[9999] bg-black/75 flex items-center justify-center p-4';
    wrap.innerHTML =
      '<div class="bg-[#0d121d] border border-sky-500/40 rounded-2xl p-4 max-w-xs w-full space-y-3 shadow-2xl text-center">' +
        '<div class="w-11 h-11 mx-auto rounded-full bg-sky-500/15 border border-sky-500/40 text-sky-400 flex items-center justify-center text-xl"><i class="fa-brands fa-telegram"></i></div>' +
        '<h3 class="text-sm font-black text-white">' + title + '</h3>' +
        '<p class="text-[11px] text-gray-300 leading-relaxed">' + bodyHtml + '</p>' +
        (linkUrl ? '<a href="' + linkUrl + '" target="_blank" rel="noopener noreferrer" onclick="setTimeout(function(){var m=document.getElementById(\'aluTgVipModal\');if(m)m.remove();},400)" class="block w-full bg-sky-500 hover:bg-sky-400 text-slate-950 font-black text-xs py-2.5 rounded-xl shadow-lg">Buka Grup VIP Telegram</a>' : '') +
        '<button type="button" onclick="var m=document.getElementById(\'aluTgVipModal\');if(m)m.remove();" class="w-full py-2 rounded-xl border border-gray-700 text-gray-300 text-[11px] font-bold">Tutup</button>' +
      '</div>';
    wrap.addEventListener('click', function (e) { if (e.target === wrap) wrap.remove(); });
    document.body.appendChild(wrap);
  }

  function mountHeaderVipBtn() {
    var oldCard = document.getElementById('homeTgVipWrap');
    if (oldCard) oldCard.style.display = 'none';
    if (document.getElementById('hdrVipSignalBtn')) return;
    var trBtn = document.getElementById('hdrTraderRoomBtn');
    if (!trBtn || !trBtn.parentNode) return;
    var btn = document.createElement('button');
    btn.id = 'hdrVipSignalBtn';
    btn.type = 'button';
    btn.title = 'Connect Telegram VIP';
    btn.className = 'text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25 flex items-center gap-1 transition whitespace-nowrap cursor-pointer';
    btn.innerHTML = '<i class="fa-brands fa-telegram"></i><span>Connect Telegram VIP</span>';
    btn.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      if (typeof window.__aluJoinTelegramVip === 'function') window.__aluJoinTelegramVip();
    });
    trBtn.parentNode.insertBefore(btn, trBtn.nextSibling);
  }

  window.__aluJoinTelegramVip = async function () {
    var btn = document.getElementById('hdrVipSignalBtn');
    var cred = '';
    try {
      var kEmail = (typeof K !== 'undefined' && K.email) ? K.email : 'alu_user_email';
      var kAdmin = (typeof K !== 'undefined' && K.admin) ? K.admin : 'alu_admin_code';
      var kType = (typeof K !== 'undefined' && K.type) ? K.type : 'alu_user_type';
      var tp = localStorage.getItem(kType);
      cred = (tp === 'admin_reg' ? localStorage.getItem(kAdmin) : localStorage.getItem(kEmail))
        || localStorage.getItem(kEmail)
        || localStorage.getItem(kAdmin)
        || '';
    } catch (e) {}
    if (!cred) {
      showTgModal('Connect Telegram VIP', 'Silakan login terlebih dahulu untuk mengambil link grup VIP.', '');
      return;
    }
    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-brands fa-telegram"></i><span>Memuat...</span>';
    }
    try {
      var r = await fetch('/api/telegram/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: cred })
      });
      var j = await r.json().catch(function () { return {}; });
      if (j && j.ok && j.inviteUrl) {
        showTgModal(
          'Link VIP Telegram Siap',
          'Link berlaku 1 jam. Klik tombol di bawah untuk bergabung ke grup <b>A-SIGNAL Z VIP</b>.',
          j.inviteUrl
        );
        try { window.open(j.inviteUrl, '_blank', 'noopener,noreferrer'); } catch (_) {}
      } else {
        showTgModal(
          'Connect Telegram VIP',
          (j && (j.msg || j.error)) ? String(j.msg || j.error) : 'Gagal membuat link VIP Telegram.',
          ''
        );
      }
    } catch (e) {
      showTgModal('Connect Telegram VIP', 'Koneksi ke server gagal, silakan coba lagi.', '');
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i class="fa-brands fa-telegram"></i><span>Connect Telegram VIP</span>';
      }
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountHeaderVipBtn);
  } else {
    mountHeaderVipBtn();
  }
  window.addEventListener('load', mountHeaderVipBtn);
})();
