/* v346 SATU feed Biquote: satu koneksi SignalR untuk semua simbol,
   tick diteruskan ke onQuote (Bot/SignalZ) dan alu:tick (Chart-Z).
   Sebelumnya Chart-Z membuka koneksi SignalR kedua ke hub yang sama
   sehingga tick yang sama masuk dua kali dan render/checkTrades ganda.
   Urutan cadangan: poll Worker -> REST biquote langsung. */
(function () {
  if (window.__BQ_STABLE__ || typeof window.onQuote !== 'function') return;
  window.__BQ_STABLE__ = true;
  var base = window.onQuote, wsAt = {}, anyAt = {}, hub = null, wsMsg = 0, busy = false;
  // v402: backoff sambung ulang. Dulu start() dipanggil interval 3 detik
  // tanpa jeda: saat transport Biquote gagal (WebSockets/ServerSentEvents
  // ditolak jaringan HP, LongPolling mati) percobaan sambung menumpuk dan
  // kegagalannya bocor jadi banner PROMISE ERROR berulang di Chart-Z.
  var retryAt = 0, retryMs = 5000;
  var syms = function () { return window.SIG_PAIRS || ['XAUUSD', 'XAGUSD', 'BTCUSD', 'ETHUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'GBPJPY', 'USTEC', 'US30', 'US500', 'DE30', 'UK100', 'JP225']; };

  function feed(q, fromWs) {
    var s = String((q && q.symbol) || '').toUpperCase(), now = Date.now();
    if (!s || !(Number(q.bid) > 0)) return;
    // quote poll yang lebih lambat tidak boleh menimpa harga WS yang masih segar
    if (!fromWs && now - (wsAt[s] || 0) < 3000) return;
    if (fromWs) { wsAt[s] = now; (window.__bqWs = window.__bqWs || {})[s] = { at: now, q: { symbol: s, bid: q.bid, ask: q.ask, price: q.bid } }; }
    var k = ALIAS_MAP.get(norm(s));
    // ada celah data: buang candle lokal yang bolong, ambil ulang dari server
    var gap = k && anyAt[s] && now - anyAt[s] > 15000;
    if (gap) delete candles[k];
    anyAt[s] = now;
    base({ channel: 'quote', symbol: s, bid: q.bid, ask: q.ask, price: q.bid });
    try { window.dispatchEvent(new CustomEvent('alu:tick', { detail: { symbol: s, price: q.bid, bid: q.bid, ask: q.ask } })); } catch (_) {}
    if (gap && (k === market || s === 'BTCUSD' || s === 'XAUUSD')) fetchSeries(k, getLiveMapTf(activeTrade()), true); // v392 candle pair inti ikut disegarkan sesudah celah tick
  }
  window.onQuote = function (m) { feed(m, false); };

  function subscribe() { return hub.invoke('Subscribe', syms()); }
  function scheduleRetry() {
    retryAt = Date.now() + retryMs;
    retryMs = Math.min(retryMs * 2, 60000);
  }
  function start() {
    if (!window.signalR || Date.now() < retryAt) return;
    if (!hub) {
      // v402: LongPolling ikut diaktifkan eksplisit sebagai transport
      // terakhir bila WebSockets/ServerSentEvents diblokir jaringan;
      // pesan error pemilik menyebut LongPolling disabled by the client.
      var transport = signalR.HttpTransportType
        ? (signalR.HttpTransportType.WebSockets | signalR.HttpTransportType.ServerSentEvents | signalR.HttpTransportType.LongPolling)
        : undefined;
      hub = new signalR.HubConnectionBuilder()
        .withUrl('https://biquote.io/hubs/tick', transport ? { transport: transport } : {})
        .withAutomaticReconnect([0, 2000, 5000, 10000, 30000])
        .build();
      hub.on('ReceiveTick', function (t) { if (t && !t.stale) { wsMsg = Date.now(); feed(t, true); } });
      hub.onreconnected(function () { retryMs = 5000; subscribe().catch(function () {}); });
      hub.onclose(function () { scheduleRetry(); });
    }
    if (hub.state === 'Disconnected') {
      wsMsg = Date.now();
      hub.start()
        .then(subscribe)
        .then(function () { retryMs = 5000; retryAt = 0; })
        .catch(function () { scheduleRetry(); });
    }
  }

  // cadangan terakhir: langsung ke biquote bila simbol aktif diam > 5 detik.
  // v392: yang diawasi bukan hanya simbol SignalZ (market) — pair Bot
  // terpilih dan pair inti XAUUSD/BTCUSD ikut, karena user bisa manteng
  // tab Bot BTCUSD sementara market SignalZ XAUUSD libur/diam dan tick
  // Bot basi tanpa ada yang memicu backup.
  function backup() {
    var botPair = '';
    try { botPair = String(localStorage.getItem('aluBotPair_v2') || '').toUpperCase(); } catch (_) {}
    var watch = [String(market || '').toUpperCase(), botPair, 'XAUUSD', 'BTCUSD'].filter(function (s, i, a) { return s && a.indexOf(s) === i; });
    var staleWatch = watch.some(function (s) {
      if (window.__aluMarketHoliday && window.__aluMarketHoliday(s)) return false;
      return Date.now() - (anyAt[s] || 0) >= 5000;
    });
    if (busy || document.hidden || !staleWatch) return;
    busy = true;
    var c = new AbortController(), to = setTimeout(function () { c.abort(); }, 4000);
    var qs = syms().map(function (s) { return 'symbols=' + encodeURIComponent(s); }).join('&');
    fetch('https://biquote.io/api/latest?' + qs, { signal: c.signal })
      .then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (d) { Object.values(d || {}).forEach(function (q) { if (q && !q.stale) feed(q, false); }); })
      .catch(function () {})
      .finally(function () { clearTimeout(to); busy = false; });
  }

  start();
  setInterval(function () {
    start(); backup();
    // socket tersambung tapi bisu > 20 detik: putus, nanti disambung ulang
    // (v392: dulu 60 dtk, tick BASI setengah menit sebelum reconnect;
    // wsMsg diisi saat hub mulai agar bisu sejak awal ikut terdeteksi)
    if (hub && hub.state === 'Connected' && wsMsg && Date.now() - wsMsg > 20000) { wsMsg = Date.now(); hub.stop().catch(function () {}); }
  }, 3000);
})();
