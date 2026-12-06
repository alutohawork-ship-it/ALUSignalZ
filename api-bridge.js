/* api-bridge.js: jembatan frontend (GitHub Pages) ke API Netlify.
   1) Semua fetch('/api/...') diarahkan ke API_BASE.
   2) WebSocket XBTFX dimatikan (sudah tidak dipakai), harga live diambil dari /api/candles mode live.
   3) Label sumber data mengikuti sumber candle yang sebenarnya dari server. */
(function () {
  var API_BASE = 'https://alusignalz.netlify.app'; // ganti jika memakai domain sendiri (tanpa / di akhir)
  var LASTSRC = {};
  var LABEL_OF = {
    'biquote-fallback': 'Biquote',
    'tickerlayer-fallback': 'TickerLayer',
    'binance-fallback': 'Binance',
    'yahoo-fallback': 'Yahoo',
    'cache': 'server (cache)',
    'stale-cache': 'server (cache)',
    'fallback-partial': 'server (parsial)',
    'empty': 'server (kosong)'
  };

  // 1+3) Pengalih fetch dan pencatat sumber candle
  var _fetch = window.fetch;
  window.fetch = function (u, o) {
    var isApi = typeof u === 'string' && u.indexOf('/api/') === 0;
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

  // 2) WebSocket XBTFX dimatikan: koneksi palsu yang tidak pernah memicu reconnect
  var _WS = window.WebSocket;
  window.WebSocket = function (url, proto) {
    if (String(url).indexOf('xbtfx') !== -1) {
      this.readyState = 0;
      this.close = function () {};
      this.send = function () {};
      return this;
    }
    return new _WS(url, proto);
  };
  window.WebSocket.OPEN = 1; window.WebSocket.CONNECTING = 0;
  window.WebSocket.CLOSING = 2; window.WebSocket.CLOSED = 3;

  // 2) Harga live: poll /api/candles mode live, lalu masukkan ke onQuote() milik halaman
  var LIVE_SYMS = ['XAUUSD', 'BTCUSD'];
  function poll() {
    var email = localStorage.getItem('alu_user_email');
    if (!email || typeof window.onQuote !== 'function') return;
    fetch('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'live', email: email, value: email, symbols: LIVE_SYMS })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (!j || !j.ok || !Array.isArray(j.quotes)) return;
        j.quotes.forEach(function (q) {
          window.onQuote({ channel: 'quote', symbol: q.symbol, bid: q.bid, ask: q.ask, price: q.price });
        });
        if (typeof window.wsBadge === 'function') window.wsBadge('API LIVE', 'green');
      })
      .catch(function () {
        if (typeof window.wsBadge === 'function') window.wsBadge('API OFF', 'red');
      });
  }
  setInterval(poll, 2000);

  // 3) Ganti label sumber setelah halaman selesai dimuat
  window.addEventListener('load', function () {
    poll();
    if (typeof window.srcOf !== 'function') return;
    window.srcOf = function (k, iv) {
      if (k === 'VISION') return 'Vision AI';
      var sym = (typeof CSYM !== 'undefined' && CSYM[k]) || (typeof workingSym !== 'undefined' && workingSym[k]) || k;
      var s = LASTSRC[sym + '|' + iv];
      if (!s) return 'memuat';
      return LABEL_OF[s] || 'server';
    };
  });
})();
