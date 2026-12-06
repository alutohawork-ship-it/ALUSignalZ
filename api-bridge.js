/* api-bridge.js (v3): jembatan frontend (GitHub Pages) ke API Netlify.
   - /api/* diarahkan ke API_BASE.
   - /api/stream-token dijawab langsung di browser (XBTFX sudah tidak dipakai), tidak ada request ke Netlify.
   - WebSocket xbtfx / alamat tidak valid dimatikan (koneksi palsu, tidak ada reconnect).
   - Harga live: poll /api/candles mode live, masuk ke onQuote() halaman.
   - Badge WS: teks XBTFX diganti jadi status API. */
(function () {
  var API_BASE = 'https://alusignalz.netlify.app'; // ganti jika memakai domain sendiri (tanpa / di akhir)
  var LASTSRC = {};
  var apiOk = null; // null = belum tahu, true = poll berhasil, false = gagal
  var LABEL_OF = {
    'biquote-fallback': 'Biquote', 'tickerlayer-fallback': 'TickerLayer',
    'binance-fallback': 'Binance', 'yahoo-fallback': 'Yahoo',
    'cache': 'server (cache)', 'stale-cache': 'server (cache)',
    'fallback-partial': 'server (parsial)', 'empty': 'server (kosong)'
  };

  // Pengalih fetch
  var _fetch = window.fetch;
  window.fetch = function (u, o) {
    var isApi = typeof u === 'string' && u.indexOf('/api/') === 0;
    if (isApi && u.indexOf('/api/stream-token') === 0) {
      return Promise.resolve(new Response(JSON.stringify({ ok: false, msg: 'Stream XBTFX dinonaktifkan' }),
        { status: 404, headers: { 'content-type': 'application/json' } }));
    }
    var url = isApi ? API_BASE + u : u;
    var p = _fetch.call(this, url, o);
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
  var LIVE_SYMS = ['XAUUSD', 'BTCUSD'];
  function poll() {
    var email = localStorage.getItem('alu_user_email');
    if (!email || typeof window.onQuote !== 'function') return;
    _fetch.call(window, API_BASE + '/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'live', email: email, value: email, symbols: LIVE_SYMS })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok || !Array.isArray(j.quotes)) throw new Error('bad');
        j.quotes.forEach(function (q) {
          window.onQuote({ channel: 'quote', symbol: q.symbol, bid: q.bid, ask: q.ask, price: q.price });
        });
        apiOk = true; setBadge();
      })
      .catch(function () { apiOk = false; setBadge(); });
  }
  function setBadge() {
    if (typeof window.wsBadge !== 'function') return;
    window.wsBadge(apiOk === null ? 'API MENCARI...' : apiOk ? 'API LIVE' : 'API OFF', apiOk ? 'green' : apiOk === false ? 'red' : 'yellow');
  }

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
    setInterval(poll, 2000);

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
})();
