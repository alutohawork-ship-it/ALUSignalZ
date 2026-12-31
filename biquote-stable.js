/* v346 SATU feed Biquote: satu koneksi SignalR untuk semua simbol,
   tick diteruskan ke onQuote (Bot/SignalZ) dan alu:tick (Chart-Z).
   Sebelumnya Chart-Z membuka koneksi SignalR kedua ke hub yang sama
   sehingga tick yang sama masuk dua kali dan render/checkTrades ganda.
   Urutan cadangan: poll Worker -> REST biquote langsung. */
(function () {
  if (window.__BQ_STABLE__ || typeof window.onQuote !== 'function') return;
  window.__BQ_STABLE__ = true;
  var base = window.onQuote, wsAt = {}, anyAt = {}, hub = null, wsMsg = 0, busy = false;
  var syms = function () { return window.SIG_PAIRS || ['XAUUSD', 'XAGUSD', 'BTCUSD', 'ETHUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'GBPJPY', 'USTEC', 'US30', 'US500', 'DE30', 'JP225']; };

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
    if (gap && k === market) fetchSeries(k, getLiveMapTf(activeTrade()), true);
  }
  window.onQuote = function (m) { feed(m, false); };

  function subscribe() { return hub.invoke('Subscribe', syms()); }
  function start() {
    if (!window.signalR) return;
    if (!hub) {
      hub = new signalR.HubConnectionBuilder().withUrl('https://biquote.io/hubs/tick')
        .withAutomaticReconnect([0, 1000, 3000, 5000, 10000]).build();
      hub.on('ReceiveTick', function (t) { if (t && !t.stale) { wsMsg = Date.now(); feed(t, true); } });
      hub.onreconnected(function () { subscribe().catch(function () {}); });
    }
    if (hub.state === 'Disconnected') hub.start().then(subscribe).catch(function () {});
  }

  // cadangan terakhir: langsung ke biquote bila simbol aktif diam > 5 detik
  function backup() {
    var cur = String(market || '').toUpperCase();
    if (busy || document.hidden || Date.now() - (anyAt[cur] || 0) < 5000) return;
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
    // socket tersambung tapi bisu > 60 detik: putus, nanti disambung ulang
    if (hub && hub.state === 'Connected' && wsMsg && Date.now() - wsMsg > 60000) { wsMsg = 0; hub.stop(); }
  }, 3000);
})();
