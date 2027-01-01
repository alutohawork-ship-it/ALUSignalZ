/* api-bridge.js (v6.1, Auth Timeout 25s + Max 1 Failover Backup + Style-Scoped TFs + Crypto BTC/ETH Calibration + Optimized Zero-Duplicate Double-Check + Synced Thinking Steps + Hard Anti-Counter-Trend Playbook Guard + Anti-SL-Sempit + Anti-Delay/Anti-Stack + Full Biquote + M1 Entry Trigger + M5 SL Range Zone + Pivot R1-R3/S1-S3):
   Semua polling harga live (api-bridge, biquote-feed, Chart-Z)
   digabung jadi SATU request ke server per ~0.8-1 dtk lewat cache di browser; tab tersembunyi memakai cache 60 dtk.
   (v6.1):
- Menaikkan timeout /api/login & /api/user-info dari 12 dtk ke 25 dtk agar aman saat DB cold start / jaringan lambat.
- Membatasi failover /api/login & /api/user-info maksimal 2 Worker (utama + 1 cadangan) agar tidak menggantung terlalu lama.
   (v5.6):
- Mengarahkan semua request live & candle ke Biquote (provider: 'biquote').
   (v5.4):
- Menambahkan M1 (250 bar, nocache: true) khusus sebagai PEMICU ENTRY (BOS/CHoCH/rejection/momentum M1) di /api/generate & Double-Check.
- Penentuan SL Range Zone untuk Scalping TETAP menggunakan M5 (avgRange14 M5), Intraday tetap M15, Swing tetap H1.
   (v5.3):
- Tegas tanpa indikator (hapus EMA/RSI dari map AI); analisa AI murni menggunakan Struktur Candle (HH/HL/LH/LL, BOS/CHoCH, OB, FVG, Liquidity EQH/EQL, Anatomi Candle) & Map Pivot Lengkap (Pivot PP, Resisten R1/R2/R3, Support S1/S2/S3, PDH/PDL, Sesi Asia/London/NY).
   (v5.2):
- Unrestricted Full MTF Candle Structure untuk AI (/api/generate): tanpa pemotongan candle (hingga 250 bar per TF: D1, H4, H1, M15, M5, M1).
- Double-Check diperkuat dengan 120 candle & validasi rasio SL terhadap rata-rata range candle murni.
   (v5.1):
- LIVE_TTL 800ms + poll() 1000ms (dengan in-flight guard) agar speed candle & harga live mulus tiap 1 detik seperti MT5. */
(function () {
  window.SIG_PAIRS = ['XAUUSD', 'BTCUSD', 'USDJPY', 'GBPUSD', 'EURUSD', 'ETHUSD', 'GBPJPY', 'XAGUSD', 'USTEC', 'US30', 'US500', 'DE30', 'UK100', 'JP225'];
  var TELEGRAM_WORKER_URL = 'https://alusignalz-telegram.aliyudintoha1.workers.dev';

  // Daftar Worker: Utama + Cadangan (tanpa / di akhir)
  var API_BASES = [
    'https://alusignalz.alutoha-work.workers.dev',
    'https://alusignalz-cadangan.aliyudintoha1.workers.dev',
    'https://alusignalz-cadangan2.workaliyudin.workers.dev'
  ];
  try {
    var savedBackup = localStorage.getItem('alu_api_backup_url');
    if (savedBackup && /^https?:\/\//i.test(savedBackup.trim())) {
      API_BASES.push(savedBackup.trim().replace(/\/+$/, ''));
    }
  } catch (e) {}

  API_BASES = API_BASES
    .map(function (s) { return String(s || '').trim().replace(/\/+$/, ''); })
    .filter(function (s, i, a) { return s && a.indexOf(s) === i; });

  var activeBaseIdx = 0;
  var workerCooldownUntil = {};
  var API_BASE = API_BASES[0];

  window.setAluBackupWorker = function (url) {
    var clean = String(url || '').trim().replace(/\/+$/, '');
    try {
      if (clean) localStorage.setItem('alu_api_backup_url', clean);
      else localStorage.removeItem('alu_api_backup_url');
    } catch (e) {}
    if (clean && API_BASES.indexOf(clean) === -1) API_BASES.push(clean);
    return API_BASES.slice();
  };

  window.__aluApiStatus = function () {
    return {
      active: API_BASES[activeBaseIdx] || API_BASE,
      activeIndex: activeBaseIdx,
      bases: API_BASES.slice(),
      telegram: TELEGRAM_WORKER_URL,
      cooldowns: Object.assign({}, workerCooldownUntil)
    };
  };

  var LASTSRC = {};
  var apiOk = null; // null = belum tahu, true = poll berhasil, false = gagal
  var LABEL_OF = {
    'biquote': 'Biquote',
    'biquote-ws': 'Biquote WS',
    'biquote-rest': 'Biquote',
    'biquote-fallback': 'Biquote',
    'tickerlayer-fallback': 'TickerLayer',
    'binance-fallback': 'Binance',
    'yahoo-fallback': 'Yahoo',
    'cache': 'server (cache)',
    'stale-cache': 'server (cache)',
    'fallback-partial': 'server (parsial)',
    'empty': 'server (kosong)'
  };

  // ── Salinan lokal drawing Chart-Z (garis, fib, dll) per email di browser ──
  var DKEY = 'alu_chart_z_drawings_v1';
  function hasKeys(o) {
    return !!o && typeof o === 'object' && Object.keys(o).some(function (k) {
      return Array.isArray(o[k]) && o[k].length;
    });
  }
  function localDrawings(em) {
    try { return (JSON.parse(localStorage.getItem(DKEY) || '{}')[em]) || null; }
    catch (e) { return null; }
  }
  function saveLocalDrawings(em, by) {
    try {
      var all = JSON.parse(localStorage.getItem(DKEY) || '{}');
      all[em] = by || {};
      localStorage.setItem(DKEY, JSON.stringify(all));
    } catch (e) {}
  }

  // ── Penggabung request harga live: banyak poller -> satu request (Full Biquote) ──
  var LIVE_TTL = 1800;          // v315: cache live 1,8 dtk; polling 1 dtk x banyak user menghabiskan kuota worker (1027) lalu tick freeze
  var LIVE_TTL_HIDDEN = 60000;  // umur cache saat tab tersembunyi
  var rateLimitUntil = 0;
  var liveCache = {};           // SYM -> { q, at, stale }
  var liveTried = {};           // SYM -> waktu terakhir diminta ke server
  var liveSeen = {};            // SYM -> waktu terakhir diminta oleh poller mana pun
  var liveInflight = null;
  var CANDLE_MEM_CACHE = {};    // "SYM|tf" -> { data, at, ttl }
  var CANDLE_MEM_INFLIGHT = {}; // "SYM|tf" -> Promise
  var apiFailStreak = 0;

  function candleTtlOf(tf) {
    var k = String(tf || 'm15').toLowerCase();
    if (k === 'm1' || k === '1m') return 15000;
    if (k === 'm5' || k === '5m') return 45000;
    if (k === 'm15' || k === '15m') return 90000;
    return 180000;
  }
  function emitTick(q, atMs) {
    if (!q || !q.symbol) return;
    var bid = Number(q.bid) > 0 ? Number(q.bid) : Number(q.price);
    var ask = Number(q.ask) > 0 ? Number(q.ask) : bid;
    var price = Number(q.price) > 0 ? Number(q.price) : bid;
    if (!(bid > 0) && !(price > 0)) return;
    var evData = { symbol: nsym(q.symbol), rawSymbol: q.symbol, bid: bid, ask: ask, price: price > 0 ? price : bid, at: atMs || Date.now() };
    try {
      window.dispatchEvent(new CustomEvent('alu:tick', { detail: evData }));
    } catch (e) {}
  }
  // Hook global agar SignalR / biquote-stable.js dapat menyuntikkan tick push sub-detik langsung ke seluruh UI & Chart-Z
  window.__aluPushTick = function (q) {
    if (!q || !q.symbol) return;
    var k = nsym(q.symbol);
    var tOk = Date.now();
    liveCache[k] = { q: q, at: tOk, stale: false };
    liveTried[k] = tOk;
    liveSeen[k] = tOk;
    apiFailStreak = 0;
    apiOk = true;
    setBadge();
    if (typeof window.onQuote === 'function') {
      var bid = Number(q.bid) > 0 ? Number(q.bid) : Number(q.price);
      var ask = Number(q.ask) > 0 ? Number(q.ask) : bid;
      var price = Number(q.price) > 0 ? Number(q.price) : bid;
      if (bid > 0) {
        try { window.onQuote({ channel: 'quote', symbol: q.symbol, bid: bid, ask: ask, price: price }); } catch (e) {}
      }
    }
    emitTick(q, tOk);
  };

  function nsym(x) { return String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function jsonResp(obj, status) {
    return new Response(JSON.stringify(obj), {
      status: status || 200,
      headers: { 'content-type': 'application/json' }
    });
  }
  function tfToMs(tf) {
    var k = String(tf || 'm15').toLowerCase();
    return ({ m1: 60e3, m5: 300e3, m15: 900e3, m30: 1800e3, h1: 3600e3, h4: 14400e3, d1: 86400e3 })[k] || 900e3;
  }
  function decOfSym(sym) {
    var s = nsym(sym);
    if (s.indexOf('JPY') !== -1 || s === 'XAGUSD') return 3;
    if (s === 'EURUSD' || s === 'GBPUSD' || s === 'AUDUSD' || s === 'NZDUSD' || s === 'USDCAD' || s === 'USDCHF') return 5;
    return 2;
  }
  function isWeekendMarketClosed(nowMs) {
    var d = new Date(nowMs || Date.now());
    var day = d.getUTCDay();
    var hr = d.getUTCHours();
    if (day === 6) return true;
    if (day === 5 && hr >= 22) return true;
    if (day === 0 && hr < 22) return true;
    return false;
  }
  function liveResponse(syms) {
    var now = Date.now(), quotes = [], stale = false;
    syms.forEach(function (s) {
      var h = liveCache[s];
      if (!h) return;
      quotes.push(h.q);
      if (h.stale || now - h.at > 10000) stale = true;
    });
    return jsonResp({ ok: true, quotes: quotes, source: 'biquote-bridge-cache', at: now, stale: stale });
  }
  function forceBiquotePayload(obj) {
    var b = Object.assign({}, obj || {});
    b.provider = 'biquote';
    b.source = 'biquote';
    b.preferBiquote = true;
    return b;
  }
  function realLive(u, o, body) {
    var now = Date.now();
    if (now < rateLimitUntil) {
      return Promise.resolve({ passthrough: jsonResp({ ok: false, error: 'Rate limit cooldown' }, 429) });
    }
    var activeM = (typeof window.market === 'string' && window.market && window.market !== 'VISION') ? nsym(window.market) : '';
    var prio = ['XAUUSD', 'BTCUSD'];
    if (activeM && prio.indexOf(activeM) === -1) prio.unshift(activeM);
    var want = prio.concat(
      Object.keys(liveSeen)
        .filter(function (s) { return now - liveSeen[s] < 60000 && prio.indexOf(s) === -1; })
        .sort(function (a, b) { return (liveSeen[b] || 0) - (liveSeen[a] || 0); })
    ).filter(function (x, i, a) { return x && a.indexOf(x) === i; }).slice(0, 10);
    var b = forceBiquotePayload(Object.assign({}, body, { symbols: want, nocache: true, _t: now }));
    return fetchWithFailover(u, Object.assign({}, o, { body: JSON.stringify(b) })).then(function (r) {
      if (r.status === 429) {
        rateLimitUntil = Date.now() + 15000;
        window.__aluApiRateLimitedUntil = rateLimitUntil;
        return { passthrough: r };
      }
      return r.clone().json().then(function (j) {
        if (!r.ok || !j || !j.ok || !Array.isArray(j.quotes)) return { passthrough: r };
        var tOk = Date.now();
        want.forEach(function (s) { liveTried[s] = tOk; });
        j.quotes.forEach(function (q) {
          var k = nsym(q && q.symbol);
          if (k) {
            liveCache[k] = { q: q, at: tOk, stale: !!j.stale };
            emitTick(q, tOk);
          }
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
      liveInflight = new Promise(function (ok) { setTimeout(ok, 10); })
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

  // ── Pure Price Action & Pivot Map Engine (Tanpa Batas & Tanpa Indikator untuk AI + M1 Pemicu) ──
  function calcAvgCandleRange(bars, period) {
    bars = (Array.isArray(bars) ? bars : []).filter(function (b) { return b && Number.isFinite(Number(b.h)) && Number.isFinite(Number(b.l)); });
    if (!bars.length) return 0;
    var n = Math.min(period || 14, bars.length);
    var sum = 0;
    for (var i = bars.length - n; i < bars.length; i++) {
      sum += Math.max(0, Number(bars[i].h) - Number(bars[i].l));
    }
    return n > 0 ? sum / n : 0;
  }
  function detectSwings(bars, lr) {
    var highs = [], lows = [];
    var w = lr || 3;
    for (var i = w; i < bars.length - w; i++) {
      var h = Number(bars[i].h), l = Number(bars[i].l);
      var isH = true, isL = true;
      for (var k = 1; k <= w; k++) {
        if (Number(bars[i - k].h) >= h || Number(bars[i + k].h) > h) isH = false;
        if (Number(bars[i - k].l) <= l || Number(bars[i + k].l) < l) isL = false;
      }
      if (isH) highs.push({ idx: i, t: Number(bars[i].t), price: h });
      if (isL) lows.push({ idx: i, t: Number(bars[i].t), price: l });
    }
    return { highs: highs, lows: lows };
  }
  function detectCandlePattern(b, prev) {
    var o = Number(b.o), h = Number(b.h), l = Number(b.l), c = Number(b.c);
    var rng = Math.max(1e-9, h - l);
    var body = Math.abs(c - o);
    var uw = h - Math.max(o, c);
    var lw = Math.min(o, c) - l;
    var tags = [];
    if (body / rng < 0.15) tags.push('DOJI');
    else if (body / rng > 0.72) tags.push(c >= o ? 'BULL_MARUBOZU' : 'BEAR_MARUBOZU');
    if (lw > body * 2 && uw < body * 0.8) tags.push('PIN_BULL');
    if (uw > body * 2 && lw < body * 0.8) tags.push('PIN_BEAR');
    if (prev) {
      var po = Number(prev.o), pc = Number(prev.c), ph = Number(prev.h), pl = Number(prev.l);
      if (c > o && pc < po && c >= po && o <= pc) tags.push('BULL_ENGULF');
      if (c < o && pc > po && c <= po && o >= pc) tags.push('BEAR_ENGULF');
      if (h <= ph && l >= pl) tags.push('INSIDE_BAR');
    }
    return {
      dir: c >= o ? 'BULL' : 'BEAR',
      bodyPct: Math.round((body / rng) * 100),
      upperWickPct: Math.round((uw / rng) * 100),
      lowerWickPct: Math.round((lw / rng) * 100),
      tags: tags
    };
  }
  function analyzeTfStructure(bars, tf, dec) {
    if (!Array.isArray(bars) || bars.length < 5) return null;
    var clean = bars.filter(function (b) { return b && typeof b === 'object'; }).map(function (b) {
      return { t: Number(b.t), o: Number(b.o), h: Number(b.h), l: Number(b.l), c: Number(b.c), v: Number(b.v || 0) };
    }).filter(function (b) { return [b.o, b.h, b.l, b.c].every(Number.isFinite) && b.h >= b.l; });
    if (clean.length < 5) return null;

    var last = clean[clean.length - 1];
    var avgRange14 = calcAvgCandleRange(clean, 14);
    var swings = detectSwings(clean, tf === 'd1' ? 2 : 3);

    var sh = swings.highs, sl = swings.lows;
    var lastSH = sh.length ? sh[sh.length - 1] : null;
    var prevSH = sh.length > 1 ? sh[sh.length - 2] : null;
    var lastSL = sl.length ? sl[sl.length - 1] : null;
    var prevSL = sl.length > 1 ? sl[sl.length - 2] : null;
    var seqTags = [];
    if (lastSH && prevSH) seqTags.push(lastSH.price > prevSH.price ? 'HH' : 'LH');
    if (lastSL && prevSL) seqTags.push(lastSL.price > prevSL.price ? 'HL' : 'LL');

    var bias = 'SIDEWAYS';
    if (seqTags.indexOf('HH') !== -1 && seqTags.indexOf('HL') !== -1) bias = 'BULLISH';
    else if (seqTags.indexOf('LH') !== -1 && seqTags.indexOf('LL') !== -1) bias = 'BEARISH';
    else if (lastSH && lastSL) {
      var midSwing = (lastSH.price + lastSL.price) / 2;
      bias = last.c > midSwing ? 'BULLISH_CONSOLIDATION' : 'BEARISH_CONSOLIDATION';
    }

    var structureEvent = 'NONE';
    if (lastSH && last.c > lastSH.price) structureEvent = (bias.indexOf('BEAR') === 0 ? 'CHoCH_BULL' : 'BOS_BULL') + ' > ' + lastSH.price.toFixed(dec);
    else if (lastSL && last.c < lastSL.price) structureEvent = (bias.indexOf('BULL') === 0 ? 'CHoCH_BEAR' : 'BOS_BEAR') + ' < ' + lastSL.price.toFixed(dec);

    var fvgs = [];
    for (var i = 2; i < clean.length; i++) {
      var b0 = clean[i - 2], b2 = clean[i];
      if (b2.l > b0.h) {
        var filledBull = false;
        for (var m = i + 1; m < clean.length; m++) { if (clean[m].l <= b0.h) { filledBull = true; break; } }
        if (!filledBull) fvgs.push({ type: 'BULL_FVG', low: Number(b0.h.toFixed(dec)), high: Number(b2.l.toFixed(dec)), mid: Number(((b0.h + b2.l) / 2).toFixed(dec)), t: b2.t });
      } else if (b2.h < b0.l) {
        var filledBear = false;
        for (var n = i + 1; n < clean.length; n++) { if (clean[n].h >= b0.l) { filledBear = true; break; } }
        if (!filledBear) fvgs.push({ type: 'BEAR_FVG', low: Number(b2.h.toFixed(dec)), high: Number(b0.l.toFixed(dec)), mid: Number(((b2.h + b0.l) / 2).toFixed(dec)), t: b2.t });
      }
    }

    var obs = [];
    for (var j = 1; j < clean.length - 1; j++) {
      var cur = clean[j], nxt = clean[j + 1];
      var disp = Math.abs(nxt.c - nxt.o);
      if (avgRange14 > 0 && disp >= avgRange14 * 1.15) {
        if (cur.c < cur.o && nxt.c > nxt.o && nxt.c > cur.h) {
          obs.push({ type: 'BULL_OB', low: Number(cur.l.toFixed(dec)), high: Number(cur.h.toFixed(dec)), mid: Number(((cur.l + cur.h) / 2).toFixed(dec)), t: cur.t });
        } else if (cur.c > cur.o && nxt.c < nxt.o && nxt.c < cur.l) {
          obs.push({ type: 'BEAR_OB', low: Number(cur.l.toFixed(dec)), high: Number(cur.h.toFixed(dec)), mid: Number(((cur.l + cur.h) / 2).toFixed(dec)), t: cur.t });
        }
      }
    }

    var tol = avgRange14 > 0 ? avgRange14 * 0.22 : (last.c * 0.0008);
    var eqh = [], eql = [];
    for (var a = Math.max(0, sh.length - 6); a < sh.length - 1; a++) {
      for (var b = a + 1; b < sh.length; b++) {
        if (Math.abs(sh[a].price - sh[b].price) <= tol) eqh.push(Number(((sh[a].price + sh[b].price) / 2).toFixed(dec)));
      }
    }
    for (var c = Math.max(0, sl.length - 6); c < sl.length - 1; c++) {
      for (var d = c + 1; d < sl.length; d++) {
        if (Math.abs(sl[c].price - sl[d].price) <= tol) eql.push(Number(((sl[c].price + sl[d].price) / 2).toFixed(dec)));
      }
    }

    var recentStart = Math.max(0, clean.length - 12);
    var recentCandles = [];
    for (var r = recentStart; r < clean.length; r++) {
      var cb = clean[r];
      var pat = detectCandlePattern(cb, r > 0 ? clean[r - 1] : null);
      recentCandles.push({
        t: cb.t,
        o: Number(cb.o.toFixed(dec)),
        h: Number(cb.h.toFixed(dec)),
        l: Number(cb.l.toFixed(dec)),
        c: Number(cb.c.toFixed(dec)),
        dir: pat.dir,
        bodyPct: pat.bodyPct,
        uwPct: pat.upperWickPct,
        lwPct: pat.lowerWickPct,
        patterns: pat.tags
      });
    }

    var lastRange = last.h - last.l;
    var rangeRatio = avgRange14 > 0 ? Number((lastRange / avgRange14).toFixed(2)) : 1;
    var tfKey = String(tf || '').toLowerCase();

    return {
      tf: tf.toUpperCase(),
      role: tfKey === 'm1' ? 'ENTRY_TRIGGER_ONLY' : 'STRUCTURE_AND_SL_ZONE',
      totalBars: clean.length,
      lastClose: Number(last.c.toFixed(dec)),
      avgRange14: Number(avgRange14.toFixed(dec)),
      rangeRatio: rangeRatio,
      bias: bias,
      structureSequence: seqTags.join('+') || 'RANGE',
      structureEvent: structureEvent,
      swingHighs: sh.slice(-4).map(function (x) { return Number(x.price.toFixed(dec)); }),
      swingLows: sl.slice(-4).map(function (x) { return Number(x.price.toFixed(dec)); }),
      unfilledFVG: fvgs.slice(-4),
      orderBlocks: obs.slice(-4),
      liquidityEQH: eqh.slice(-3),
      liquidityEQL: eql.slice(-3),
      recentCandles12: recentCandles
    };
  }
  function buildPivotAndSessions(d1Bars, m15Bars, dec) {
    var out = {};
    if (Array.isArray(d1Bars) && d1Bars.length >= 2) {
      var prevD = d1Bars[d1Bars.length - 2];
      var pdh = Number(prevD.h), pdl = Number(prevD.l), pdc = Number(prevD.c);
      var pp = (pdh + pdl + pdc) / 3;
      out.pdh = Number(pdh.toFixed(dec));
      out.pdl = Number(pdl.toFixed(dec));
      out.pivot = {
        pp: Number(pp.toFixed(dec)),
        r1: Number((2 * pp - pdl).toFixed(dec)),
        r2: Number((pp + (pdh - pdl)).toFixed(dec)),
        r3: Number((pdh + 2 * (pp - pdl)).toFixed(dec)),
        s1: Number((2 * pp - pdh).toFixed(dec)),
        s2: Number((pp - (pdh - pdl)).toFixed(dec)),
        s3: Number((pdl - 2 * (pdh - pp)).toFixed(dec))
      };
    }
    if (Array.isArray(m15Bars) && m15Bars.length) {
      var now = new Date();
      var dayStart = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0);
      var asia = { h: -Infinity, l: Infinity }, lon = { h: -Infinity, l: Infinity }, ny = { h: -Infinity, l: Infinity };
      m15Bars.forEach(function (b) {
        var t = Number(b.t);
        if (t < dayStart) return;
        var hr = new Date(t).getUTCHours();
        var bh = Number(b.h), bl = Number(b.l);
        if (hr >= 0 && hr < 7) { asia.h = Math.max(asia.h, bh); asia.l = Math.min(asia.l, bl); }
        else if (hr >= 7 && hr < 13) { lon.h = Math.max(lon.h, bh); lon.l = Math.min(lon.l, bl); }
        else if (hr >= 13 && hr < 21) { ny.h = Math.max(ny.h, bh); ny.l = Math.min(ny.l, bl); }
      });
      out.sessions = {};
      if (Number.isFinite(asia.h)) out.sessions.asia = { h: Number(asia.h.toFixed(dec)), l: Number(asia.l.toFixed(dec)) };
      if (Number.isFinite(lon.h)) out.sessions.london = { h: Number(lon.h.toFixed(dec)), l: Number(lon.l.toFixed(dec)) };
      if (Number.isFinite(ny.h)) out.sessions.ny = { h: Number(ny.h.toFixed(dec)), l: Number(ny.l.toFixed(dec)) };
    }
    return out;
  }
  function computeProTrendConsensus(structs, candlesByTf, style) {
    var byTf = {};
    (structs || []).forEach(function (s) { if (s && s.tf) byTf[s.tf] = s; });
    var stUp = String(style || 'INTRADAY').toUpperCase();
    var weights = stUp === 'SCALPING'
      ? { H1: 1.5, M15: 2.5, M5: 2.0 }
      : stUp === 'SWING'
        ? { D1: 3.0, H4: 2.5, H1: 2.0 }
        : { H4: 1.5, H1: 2.5, M15: 2.0, M5: 1.0 };
    var score = 0;
    Object.keys(weights).forEach(function (tf) {
      var st = byTf[tf];
      if (!st) return;
      var w = weights[tf];
      if (st.bias === 'BULLISH') score += 2 * w;
      else if (st.bias === 'BULLISH_CONSOLIDATION') score += 1 * w;
      else if (st.bias === 'BEARISH') score -= 2 * w;
      else if (st.bias === 'BEARISH_CONSOLIDATION') score -= 1 * w;
      if (String(st.structureEvent || '').indexOf('BOS_BULL') === 0 || String(st.structureEvent || '').indexOf('CHoCH_BULL') === 0) score += 0.8 * w;
      if (String(st.structureEvent || '').indexOf('BOS_BEAR') === 0 || String(st.structureEvent || '').indexOf('CHoCH_BEAR') === 0) score -= 0.8 * w;
    });
    var execTf = stUp === 'SCALPING' ? 'm5' : (stUp === 'SWING' ? 'h1' : 'm15');
    var execBars = (candlesByTf && candlesByTf[execTf]) || [];
    var momScore = 0;
    if (execBars.length >= 5) {
      var last5 = execBars.slice(-5);
      var bull5 = 0, bear5 = 0;
      last5.forEach(function (b) { if (Number(b.c) > Number(b.o)) bull5++; else if (Number(b.c) < Number(b.o)) bear5++; });
      var net5 = Number(last5[last5.length - 1].c) - Number(last5[0].o);
      if (bull5 >= 4 && net5 > 0) momScore = 2;
      else if (bear5 >= 4 && net5 < 0) momScore = -2;
      else if (bull5 >= 3 && net5 > 0) momScore = 1;
      else if (bear5 >= 3 && net5 < 0) momScore = -1;
    }
    var execSt = byTf[execTf.toUpperCase()];
    var execEv = execSt ? String(execSt.structureEvent || '') : '';
    var hasChochBull = execEv.indexOf('CHoCH_BULL') === 0;
    var hasChochBear = execEv.indexOf('CHoCH_BEAR') === 0;
    var dir = score >= 1.5 ? 'BUY' : (score <= -1.5 ? 'SELL' : (momScore > 0 ? 'BUY' : momScore < 0 ? 'SELL' : 'NEUTRAL'));
    return {
      dir: dir,
      score: Number(score.toFixed(2)),
      momDir: momScore > 0 ? 'BUY' : (momScore < 0 ? 'SELL' : 'MIXED'),
      execTf: execTf.toUpperCase(),
      hasChochBull: hasChochBull,
      hasChochBear: hasChochBear
    };
  }
  function formatStructureSummaryText(sym, livePx, pivots, structs, consensus) {
    var consLine = consensus && consensus.dir && consensus.dir !== 'NEUTRAL'
      ? 'ARAH ARUS UTAMA (PRO-TREND): ' + consensus.dir + ' (Skor HTF ' + consensus.score + ', Momentum ' + consensus.execTf + ' ' + consensus.momDir + '). DILARANG counter-trend melawan ' + consensus.dir + ' tanpa CHoCH + displacement terkonfirmasi di zona Extremum.'
      : 'ARAH ARUS UTAMA: NETRAL/SIDEWAYS — cari LIMIT pantulan hanya di batas Extremum (Discount/Demand atau Premium/Supply).';
    var lines = [
      '[PURE PRICE ACTION & PIVOT MAP - TANPA INDIKATOR | ' + sym + (livePx ? ' | LIVE ' + livePx : '') + ']',
      consLine,
      'ATURAN MAP AI: Gunakan MURNI struktur candle (BOS/CHoCH/OB/FVG/Liquidity/Swing/Anatomi Candle) & level Pivot di bawah. JANGAN gunakan indikator (EMA/MA/RSI/MACD/Stoch). R1/R2/R3 = Pivot Resisten 1/2/3; S1/S2/S3 = Pivot Support 1/2/3. M1 HANYA sebagai pemicu/konfirmasi entry (trigger); penentuan SL Range Zone untuk SCALPING TETAP menggunakan M5.'
    ];
    if (pivots && pivots.pivot) {
      var pv = pivots.pivot;
      lines.push(
        'Pivot Map (D1): PDH=' + pivots.pdh + ' | PDL=' + pivots.pdl + ' | Pivot(PP)=' + pv.pp +
        ' | Resisten: R1=' + pv.r1 + ', R2=' + pv.r2 + ', R3=' + pv.r3 +
        ' | Support: S1=' + pv.s1 + ', S2=' + pv.s2 + ', S3=' + pv.s3
      );
    }
    if (pivots && pivots.sessions) {
      var sParts = [];
      if (pivots.sessions.asia) sParts.push('Asia(' + pivots.sessions.asia.l + '-' + pivots.sessions.asia.h + ')');
      if (pivots.sessions.london) sParts.push('London(' + pivots.sessions.london.l + '-' + pivots.sessions.london.h + ')');
      if (pivots.sessions.ny) sParts.push('NY(' + pivots.sessions.ny.l + '-' + pivots.sessions.ny.h + ')');
      if (sParts.length) lines.push('Sessions: ' + sParts.join(' | '));
    }
    structs.forEach(function (st) {
      if (!st) return;
      var fvgTxt = st.unfilledFVG.map(function (f) { return f.type + '[' + f.low + '-' + f.high + ']'; }).join(', ') || 'none';
      var obTxt = st.orderBlocks.map(function (o) { return o.type + '[' + o.low + '-' + o.high + ']'; }).join(', ') || 'none';
      var liqTxt = (st.liquidityEQH.length ? 'EQH:' + st.liquidityEQH.join(',') + ' ' : '') + (st.liquidityEQL.length ? 'EQL:' + st.liquidityEQL.join(',') : '');
      var roleTag = st.tf === 'M1' ? ' [PEMICU ENTRY ONLY]' : '';
      lines.push(
        st.tf + roleTag + '(' + st.totalBars + 'bars): Bias=' + st.bias + '(' + st.structureSequence + ') Ev=' + st.structureEvent +
        ' AvgRange14=' + st.avgRange14 + ' (Ratio ' + st.rangeRatio + 'x)' +
        ' SH=[' + st.swingHighs.join(',') + '] SL=[' + st.swingLows.join(',') + ']' +
        ' OB={' + obTxt + '} FVG={' + fvgTxt + '}' + (liqTxt ? ' LIQ={' + liqTxt.trim() + '}' : '')
      );
      var cStr = st.recentCandles12.map(function (c) {
        return c.dir + '(' + c.o + '/' + c.h + '/' + c.l + '/' + c.c + ',B' + c.bodyPct + '%' + (c.patterns.length ? ',' + c.patterns.join('+') : '') + ')';
      }).join(' -> ');
      lines.push('  ' + st.tf + ' Last12: ' + cStr);
    });
    return lines.join('\n');
  }

  // ── Receiver data SignalZ: merge candle, provenance, freshness ──
  var RX_TF_MS = { m1: 6e4, m5: 3e5, m15: 9e5, m30: 18e5, h1: 36e5, h4: 144e5, d1: 864e5 };
  function rxCleanRows(rows) {
    var now = Date.now(), byT = {};
    (Array.isArray(rows) ? rows : []).forEach(function (c) {
      var r = Array.isArray(c) ? { t: Number(c[0]), o: Number(c[1]), h: Number(c[2]), l: Number(c[3]), c: Number(c[4]) }
        : (c && typeof c === 'object' ? { t: Number(c.t != null ? c.t : c.time), o: Number(c.o != null ? c.o : c.open), h: Number(c.h != null ? c.h : c.high), l: Number(c.l != null ? c.l : c.low), c: Number(c.c != null ? c.c : c.close) } : null);
      if (!r) return;
      if (r.t > 0 && r.t < 1e12) r.t *= 1000;
      if (![r.t, r.o, r.h, r.l, r.c].every(Number.isFinite)) return;
      if (r.t > now + 60000) return; // timestamp masa depan dibuang
      if (r.h < Math.max(r.o, r.c, r.l) || r.l > Math.min(r.o, r.c, r.h)) return;
      byT[r.t] = r;
    });
    return Object.keys(byT).map(function (k) { return byT[k]; }).sort(function (a, b) { return a.t - b.t; });
  }
  function rxMergeRows(baseRows, freshRows) {
    var byT = {};
    rxCleanRows(baseRows).forEach(function (r) { byT[r.t] = r; });
    rxCleanRows(freshRows).forEach(function (r) { byT[r.t] = r; }); // data fetch server menang pada timestamp sama
    return Object.keys(byT).map(function (k) { return byT[k]; }).sort(function (a, b) { return a.t - b.t; }).slice(-300);
  }
  function rxProvenance(tf, rows, source) {
    var clean = rxCleanRows(rows), last = clean[clean.length - 1] || null, now = Date.now();
    return {
      source: source || 'unknown', count: clean.length,
      lastTimestamp: last ? new Date(last.t).toISOString() : null,
      ageSec: last ? Math.max(0, Math.round((now - last.t) / 1000)) : null,
      forming: !!(last && now < last.t + (RX_TF_MS[tf] || 6e4)),
      closedCount: last && now < last.t + (RX_TF_MS[tf] || 6e4) ? Math.max(0, clean.length - 1) : clean.length
    };
  }
  function enrichGenerateRequest(reqBody) {
    if (!reqBody || typeof reqBody !== 'object') return Promise.resolve(reqBody);
    var sym = nsym(reqBody.symbol || reqBody.market || 'XAUUSD');
    var email = reqBody.email || reqBody.value || '';
    try { if (!email) email = localStorage.getItem('alu_user_email') || ''; } catch (e) {}
    if (!sym || !email) return Promise.resolve(reqBody);

    var dec = decOfSym(sym);
    var stUp = String(reqBody.style || 'INTRADAY').toUpperCase();
    var tfs = stUp === 'SCALPING'
      ? ['h1', 'm15', 'm5', 'm1']
      : (stUp === 'SWING' ? ['d1', 'h4', 'h1'] : ['h4', 'h1', 'm15', 'm5']);
    var fetchTf = function (tf, fresh, lim) {
      var targetLim = lim || 250;
      var tfKey = String(tf || 'm15').toLowerCase();
      var mem = CANDLE_MEM_CACHE[sym + '|' + tfKey];
      var nowM = Date.now();
      // Prioritas 1: Baca langsung candle live dari Chart-Z (update per detik, 0ms latency)
      if (!fresh && window.__aluChartZBridge && typeof window.__aluChartZBridge.getRows === 'function') {
        var czRows = window.__aluChartZBridge.getRows(sym, tfKey);
        if (Array.isArray(czRows) && czRows.length >= Math.min(targetLim, 40)) {
          return Promise.resolve({ ok: true, candles: czRows.slice(-targetLim), source: 'chartz-live' });
        }
      }
      // Prioritas 2: Pakai cache memori segar (0ms) agar analisa & entry tidak delay basi!
      if (!fresh && mem && mem.data && Array.isArray(mem.data.candles) && mem.data.candles.length >= Math.min(targetLim, 40) && (nowM - mem.at < Math.min(mem.ttl, 20000))) {
        return Promise.resolve(mem.data);
      }
      return fetchWithFailover('/api/candles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'candles',
          email: email,
          value: email,
          allowAnySymbol: true,
          symbol: sym,
          tf: tf,
          limit: targetLim,
          nocache: !!fresh
        })
      }).then(function (r) { return r.json(); }).then(function (j) {
        if (j && j.ok && Array.isArray(j.candles) && j.candles.length) {
          CANDLE_MEM_CACHE[sym + '|' + tfKey] = { data: j, at: Date.now(), ttl: candleTtlOf(tfKey) };
        }
        return j;
      }).catch(function () { return null; });
    };
    var fetchLive = liveRequest('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'live', email: email, value: email, symbols: [sym] })
    }, { mode: 'live', symbols: [sym] }).then(function (r) { return r.json(); }).catch(function () { return null; });

    // Ambil dari cache/Chart-Z bila segar; hanya paksa nocache untuk TF eksekusi utama jika belum ada cache
    var reqs = tfs.map(function (tf) { return fetchTf(tf, false, 250); });
    if (stUp !== 'SWING') reqs.push(fetchTf('d1', false, 60));
    reqs.push(fetchLive);

    var allWork = Promise.all(reqs).then(function (res) {
      // Merge, bukan timpa: candle frontend semua TF dipertahankan (termasuk M30),
      // hasil fetch bridge digabung per timestamp; gagal fetch tidak mengosongkan data sehat.
      var candlesByTf = {};
      var candleProvenance = {};
      var clientCandles = (reqBody && (reqBody.candles || reqBody.mtfCandles)) || {};
      Object.keys(RX_TF_MS).forEach(function (tf) {
        var rows = rxCleanRows(clientCandles[tf]);
        if (rows.length) { candlesByTf[tf] = rows; candleProvenance[tf] = rxProvenance(tf, rows, 'browser-chartz'); }
      });
      var structs = [];
      tfs.forEach(function (tf, i) {
        var fetched = res[i] && Array.isArray(res[i].candles) ? res[i].candles : [];
        var rows = rxMergeRows(candlesByTf[tf] || [], fetched);
        if (rows.length) {
          candlesByTf[tf] = rows;
          candleProvenance[tf] = rxProvenance(tf, rows, fetched.length ? ((res[i] && res[i].source) || 'server-biquote') + '+browser-merge' : 'browser-chartz');
          var s = analyzeTfStructure(rows, tf, dec);
          if (s) structs.push(s);
        }
      });
      if (stUp !== 'SWING') {
        var d1Only = res[tfs.length];
        var d1Rows = rxMergeRows(candlesByTf.d1 || [], d1Only && Array.isArray(d1Only.candles) ? d1Only.candles : []);
        if (d1Rows.length) { candlesByTf.d1 = d1Rows; candleProvenance.d1 = rxProvenance('d1', d1Rows, d1Only && d1Only.candles && d1Only.candles.length ? 'server-biquote+browser-merge' : 'browser-chartz'); }
      }
      var liveRes = res[res.length - 1];
      var quotes = liveRes && Array.isArray(liveRes.quotes) ? liveRes.quotes : [];
      var q = quotes.find(function (x) { return nsym(x && x.symbol) === sym; }) || null; // jangan pakai quote simbol lain
      var livePx = q && Number(q.bid) > 0
        ? (Number(q.ask) > 0 ? Number(((Number(q.bid) + Number(q.ask)) / 2).toFixed(dec)) : Number(q.bid))
        : (q && Number(q.price) > 0 ? Number(q.price) : null);

      var pivots = buildPivotAndSessions(candlesByTf.d1 || [], candlesByTf.m15 || [], dec);
      var consensus = computeProTrendConsensus(structs, candlesByTf, reqBody.style);
      var summaryText = formatStructureSummaryText(sym, livePx, pivots, structs, consensus);
      window.__aluLastEnrichBySym = window.__aluLastEnrichBySym || {};
      window.__aluLastEnrichBySym[sym] = {
        at: Date.now(),
        dec: dec,
        livePx: livePx,
        pivots: pivots,
        structs: structs,
        candlesByTf: candlesByTf,
        consensus: consensus
      };

      var _usedChartZ = res.slice(0, reqs.length - 1).some(function (r) { return r && r.source === 'chartz-live'; });
      var out = Object.assign({}, reqBody, {
        idempotencyKey: reqBody.idempotencyKey || ('sz-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10)),
        candleProvenance: candleProvenance,
        noCandleLimit: true,
        detailedStructure: true,
        purePriceAction: true,
        noIndicators: true,
        m1TriggerOnly: true,
        scalpingSlTf: 'm5',
        proTrendConsensus: consensus,
        livePrice: livePx,
        liveTimestamp: Date.now(),
        fullCandles: true,
        chartZDirect: _usedChartZ,
        chartZLiveAt: _usedChartZ ? Date.now() : null,
        candleLimit: Math.max(Number(reqBody.candleLimit || 0), 250),
        limit: Math.max(Number(reqBody.limit || 0), 250),
        candles: candlesByTf,
        mtfCandles: candlesByTf,
        detailedStructureData: {
          symbol: sym,
          livePrice: livePx,
          purePriceAction: true,
          noIndicators: true,
          m1TriggerOnly: true,
          scalpingSlTf: 'm5',
          pivotsAndSessions: pivots,
          timeframes: structs
        },
        candleStructureText: summaryText
      });
      if (typeof out.extraContext === 'string') {
        out.extraContext = out.extraContext + '\n\n' + summaryText;
      } else {
        out.extraContext = summaryText;
      }
      return out;
    });

    var timeoutFallback = new Promise(function (resolve) {
      setTimeout(function () {
        resolve(Object.assign({}, reqBody, {
          noCandleLimit: true,
          detailedStructure: true,
          purePriceAction: true,
          noIndicators: true,
          m1TriggerOnly: true,
          scalpingSlTf: 'm5'
        }));
      }, 3000); // v391: enrich maks 3 dtk, bagian dari budget total generate <100 dtk
    });
    return Promise.race([allWork, timeoutFallback]);
  }

  // ── Signal Z Double-Check (M1 Pemicu Entry + M5 SL Range Zone untuk Scalping) ──
  // Audit AI: dipanggil saat guard mendeteksi arah melawan arus.
  // v278: audit gagal/STANDBY tidak fail-open diam-diam — conviction diturunkan,
  // risk dinaikkan, label audit tidak lolos (sinyal tetap terbit, always-signal).
  // v283: conviction satu angka final — teks ketelitian/alasan disamakan setelah penalti bridge.
  function syncConvictionText(sg) {
    if (!sg || !Number.isFinite(Number(sg.conviction))) return;
    var cv = Math.round(Number(sg.conviction));
    var fix = function (t) {
      return String(t || '')
        .replace(/conviction\s+\d+\s*\/\s*100/gi, 'conviction ' + cv + '/100')
        .replace(/Conviction:\s*\d+\s*\/\s*100/g, 'Conviction: ' + cv + '/100');
    };
    if (typeof sg.reason === 'string') sg.reason = fix(sg.reason);
    if (typeof sg.reasonEn === 'string') sg.reasonEn = fix(sg.reasonEn);
    if (sg.reasons && typeof sg.reasons === 'object') {
      if (typeof sg.reasons.id === 'string') sg.reasons.id = fix(sg.reasons.id);
      if (typeof sg.reasons.en === 'string') sg.reasons.en = fix(sg.reasons.en);
    }
    if (Array.isArray(sg.thinking_steps)) sg.thinking_steps = sg.thinking_steps.map(fix);
    if (sg.thinking_steps_i18n && typeof sg.thinking_steps_i18n === 'object') {
      if (Array.isArray(sg.thinking_steps_i18n.id)) sg.thinking_steps_i18n.id = sg.thinking_steps_i18n.id.map(fix);
      if (Array.isArray(sg.thinking_steps_i18n.en)) sg.thinking_steps_i18n.en = sg.thinking_steps_i18n.en.map(fix);
    }
  }
  // v283: diagnosa fallback wajib ada sebagai field terstruktur sampai kartu.
  function ensureAiDiagnosis(sg, stage, message) {
    if (!sg || sg.ai_used !== false) return;
    if (!sg.aiDiagnosis) {
      var ae = sg.ai_error || null;
      sg.aiDiagnosis = {
        stage: (ae && ae.stage) || stage || 'bridge',
        status: ae && ae.status != null ? ae.status : 'fallback',
        message: (ae && (ae.message || ae.msg)) || message || 'AI tidak menjawab; sinyal fallback rule-based diterbitkan (always-signal).',
        model: (ae && ae.model) || null,
        aiMs: ae && ae.aiMs != null ? ae.aiMs : (sg.timing && sg.timing.aiMs != null ? sg.timing.aiMs : null),
        payloadChars: ae && ae.payloadChars != null ? ae.payloadChars : (sg.timing && sg.timing.payloadChars != null ? sg.timing.payloadChars : null),
        promptChars: ae && ae.promptChars != null ? ae.promptChars : null
      };
    }
    if (!sg.ai_error) sg.ai_error = Object.assign({}, sg.aiDiagnosis, { msg: sg.aiDiagnosis.message });
  }
  function penalizeAuditFail(sg, note) {
    sg.audit = { status: 'AUDIT_FALLBACK', originalSignal: sg.signal, note: note };
    var c = Number(sg.conviction);
    sg.conviction = Math.max(35, Math.min(55, (Number.isFinite(c) && c > 0 ? c : 45) - 10));
    sg.convictionLevel = sg.conviction >= 75 ? 'HIGH' : sg.conviction >= 55 ? 'MEDIUM' : 'LOW';
    sg.confidence = sg.convictionLevel;
    sg.risk = 'HIGH';
    sg.counterTrend = true;
    sg.setupLabels = Array.from(new Set([].concat(sg.setupLabels || [], ['Counter-Trend', 'Audit Tidak Lolos'])));
    var tag = '[AUDIT TIDAK LOLOS] Audit AI gagal/STANDBY; conviction diturunkan ke ' + sg.conviction + '/100, risk HIGH.';
    if (typeof sg.reason === 'string' && sg.reason.indexOf('[AUDIT TIDAK LOLOS]') === -1) sg.reason += '\n\n' + tag;
    if (sg.reasons && typeof sg.reasons.id === 'string' && sg.reasons.id.indexOf('[AUDIT TIDAK LOLOS]') === -1) sg.reasons.id += '\n\n' + tag;
    ensureAiDiagnosis(sg, 'bridge-audit', 'Audit AI gagal/STANDBY/lambat; sinyal fallback/penalti diterbitkan.');
    syncConvictionText(sg);
  }
  function auditWithAI(j, reqBody, info, budgetMs) {
    var __auditT0 = Date.now();
    var sg = j.signal;
    var note = 'Guard: sinyal awal ' + sg.signal + ' melawan arus ' + info.consDir + ' (skor ' + info.score + ') tanpa CHoCH valid di M1/M15. Audit analisa kamu: sebut kesalahan awalmu, lalu tentukan keputusan akhir.';
    // v391: audit bridge memakai sisa budget total generate, bukan 18 dtk
    // tetap sesudah worker menjawab; worker audit juga diberi deadlineMs
    // kecil agar panggilan audit tidak jalan penuh di latar.
    var __auditBudget = Math.max(0, Math.min(10000, (Number(budgetMs) || 10000) - 1500));
    if (__auditBudget < 5000) { penalizeAuditFail(sg, note + ' Audit dilewati: sisa budget generate tidak cukup.'); return Promise.resolve(j); }
    var body = Object.assign({}, reqBody, { forceNew: true, deadlineMs: __auditBudget, idempotencyKey: reqBody.idempotencyKey ? String(reqBody.idempotencyKey) + ':audit' : undefined, audit: { note: note, original: { signal: sg.signal, entry: sg.entry, sl: sg.sl, tp1: sg.tp1 } } }); // v288: audit tidak boleh sticky
    var __auditCall = fetchWithFailover('/api/generate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); })
      .then(function (a) {
        var ns = a && a.ok && a.signal ? a.signal : null;
        if (ns && (ns.signal === 'BUY' || ns.signal === 'SELL') && Number(ns.entry) > 0 && Number(ns.sl) > 0) {
          ensureAiDiagnosis(ns, 'worker-audit', 'AI audit tidak menjawab; sinyal fallback diterbitkan.');
          syncSignalTextLevels(ns, Number.isInteger(ns.dec) ? ns.dec : decOfSym(nsym(ns.symbol || (reqBody && reqBody.symbol) || 'XAUUSD'))); // v289
          syncConvictionText(ns);
          if (a.quota) j.quota = a.quota;
          return { ok: true, mode: j.mode, version: j.version, signal: ns, quota: j.quota };
        }
        penalizeAuditFail(sg, note);
        return j;
      })
      .catch(function () { penalizeAuditFail(sg, note); return j; });
    // v391: audit tidak memblokir kartu melewati sisa budget total.
    return Promise.race([__auditCall, new Promise(function (resolve) {
      setTimeout(function () { penalizeAuditFail(sg, note + ' Audit lambat >' + Math.round(__auditBudget / 1000) + ' dtk (' + (Date.now() - __auditT0) + ' ms).'); resolve(j); }, __auditBudget);
    })]);
  }

  // Level final ditetapkan di sini (SL diperlebar -> TP dihitung ulang RR),
  // jadi teks alasan/thinking WAJIB disinkronkan ulang setelah titik ini.
  function syncReasonLevelsBridge(text, lv, dec) {
    var out = String(text || '');
    var num = '(?:[0-9]{1,3}(?:,[0-9]{3})+(?:\\.[0-9]+)?|[0-9]{1,3}(?:\\.[0-9]{3})+(?:,[0-9]+)?|[0-9]+(?:[.,][0-9]+)?)';
    var d = Number.isInteger(dec) ? dec : 2;
    function put(label, val) {
      if (val == null || !Number.isFinite(Number(val))) return;
      out = out.replace(new RegExp('\\b(' + label + ')(\\s*(?:@|:|=)?\\s*)(' + num + ')(?![0-9]|[.,][0-9])', 'gi'), function (m, a, b) { return a + b + Number(val).toFixed(d); });
    }
    put('TP1', lv.tp1); put('TP2', lv.tp2); put('TP3', lv.tp3);
    put('SL', lv.sl); put('Stop Loss', lv.sl);
    put('Entry', lv.entry);
    if (lv.entry != null && Number.isFinite(Number(lv.entry))) {
      out = out.replace(new RegExp('\\b(BUY|SELL)(\\s+(?:LIMIT|MARKET|NOW)\\s*@\\s*)(' + num + ')(?![0-9]|[.,][0-9])', 'gi'), function (m, a, b) { return a + b + Number(lv.entry).toFixed(d); });
    }
    return out;
  }
  function syncSignalTextLevels(sg, dec) {
    if (!sg) return;
    var lv = { entry: sg.entry, sl: sg.sl, tp1: sg.tp1, tp2: sg.tp2, tp3: sg.tp3 };
    // v289: baris keputusan dibangkitkan ulang dari level final kartu.
    var _rebuild = function (text) {
      var out = syncReasonLevelsBridge(text, lv, dec);
      if ((sg.signal === 'BUY' || sg.signal === 'SELL') && [lv.entry, lv.sl, lv.tp1, lv.tp2, lv.tp3].every(function (v) { return Number.isFinite(Number(v)); })) {
        var d = Number.isInteger(dec) ? dec : 2;
        var fmt = function (v) { return Number(v).toFixed(d); };
        var ot = String(sg.orderType || 'LIMIT').toUpperCase();
        out = out.replace(/^.*\bKeputusan Entry\s*:.*$/gmi, 'Keputusan Entry : ' + sg.signal + ' ' + ot + ' @ ' + fmt(lv.entry) + ' | SL ' + fmt(lv.sl) + ' | TP1 ' + fmt(lv.tp1) + ' | TP2 ' + fmt(lv.tp2) + ' | TP3 ' + fmt(lv.tp3));
        out = out.replace(/^.*\bEntry Decision\s*:.*$/gmi, 'Entry Decision : ' + sg.signal + ' ' + ot + ' @ ' + fmt(lv.entry) + ' | SL ' + fmt(lv.sl) + ' | TP1 ' + fmt(lv.tp1) + ' | TP2 ' + fmt(lv.tp2) + ' | TP3 ' + fmt(lv.tp3));
      }
      return out;
    };
    if (typeof sg.reason === 'string') sg.reason = _rebuild(sg.reason);
    if (typeof sg.reasonEn === 'string') sg.reasonEn = _rebuild(sg.reasonEn);
    if (sg.reasons && typeof sg.reasons === 'object') {
      if (typeof sg.reasons.id === 'string') sg.reasons.id = _rebuild(sg.reasons.id);
      if (typeof sg.reasons.en === 'string') sg.reasons.en = _rebuild(sg.reasons.en);
    }
    if (typeof sg.reason === 'string') sg.reason = syncReasonLevelsBridge(sg.reason, lv, dec);
    if (typeof sg.reasonEn === 'string') sg.reasonEn = syncReasonLevelsBridge(sg.reasonEn, lv, dec);
    if (sg.reasons && typeof sg.reasons === 'object') {
      if (typeof sg.reasons.id === 'string') sg.reasons.id = syncReasonLevelsBridge(sg.reasons.id, lv, dec);
      if (typeof sg.reasons.en === 'string') sg.reasons.en = syncReasonLevelsBridge(sg.reasons.en, lv, dec);
    }
    if (Array.isArray(sg.thinking_steps)) sg.thinking_steps = sg.thinking_steps.map(function (x) { return syncReasonLevelsBridge(x, lv, dec); });
    if (sg.thinking_steps_i18n && typeof sg.thinking_steps_i18n === 'object') {
      if (Array.isArray(sg.thinking_steps_i18n.id)) sg.thinking_steps_i18n.id = sg.thinking_steps_i18n.id.map(function (x) { return syncReasonLevelsBridge(x, lv, dec); });
      if (Array.isArray(sg.thinking_steps_i18n.en)) sg.thinking_steps_i18n.en = sg.thinking_steps_i18n.en.map(function (x) { return syncReasonLevelsBridge(x, lv, dec); });
    }
  }

  function runSignalDoubleCheck(j, reqBody, budgetMs) { // v391 budget sisa total generate
    if (!j || !j.ok || !j.signal) return Promise.resolve(j);
    var sg = j.signal;
    // v288: sinyal sebelumnya (sticky AI sangat baru) tidak diaudit/dipenalti
    // ulang; sumber + umur dipertahankan apa adanya sampai kartu.
    if (sg.newsPlanLocked || sg.sticky || sg.previous) { // v291: plan news terkunci tidak diaudit ulang agar level/conviction sama semua user
      sg.previous = sg.newsPlanLocked ? false : true; // v291
      sg.sourceLabel = sg.sourceLabel || (sg.ai_used === true ? 'AI' : 'Fallback');
      if (!sg.newsPlanLocked) ensureAiDiagnosis(sg, 'sticky', 'Sinyal sebelumnya dari fallback rule-based.');
      return Promise.resolve(j);
    }
    if (!sg.generatedAt) sg.generatedAt = sg.createdAt || Date.now();
    sg.previous = false;
    sg.sourceLabel = sg.sourceLabel || (sg.ai_used === true ? 'AI' : sg.ai_used === false ? 'Fallback' : null);
    var dir = String(sg.signal || '').toUpperCase();
    if ((dir !== 'BUY' && dir !== 'SELL') || sg.status === 'STANDBY' || sg.finished) return Promise.resolve(j);
    var entry = Number(sg.entry), sl = Number(sg.sl), tp1 = Number(sg.tp1);
    if (!(entry > 0 && sl > 0 && tp1 > 0)) return Promise.resolve(j);

    var sym = nsym(sg.symbol || (reqBody && reqBody.symbol) || 'XAUUSD');
    var style = String(sg.style || (reqBody && reqBody.style) || 'INTRADAY').toUpperCase();
    var checkTf = style === 'SCALPING' ? 'm5' : (style === 'SWING' ? 'h1' : 'm15');
    var email = (reqBody && (reqBody.email || reqBody.value)) || localStorage.getItem('alu_user_email') || '';
    var lang = (reqBody && reqBody.lang === 'en') ? 'en' : 'id';
    var dec = Number.isInteger(sg.dec) ? sg.dec : decOfSym(sym);

    var pLive = email
      ? liveRequest('/api/candles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'live', email: email, value: email, symbols: [sym] }) }, { mode: 'live', symbols: [sym] })
          .then(function (r) { return r.json(); }).catch(function () { return null; })
      : Promise.resolve(null);

    var freshSnap = (window.__aluLastEnrichBySym && window.__aluLastEnrichBySym[sym] && (Date.now() - window.__aluLastEnrichBySym[sym].at < 15000)) ? window.__aluLastEnrichBySym[sym] : null;
    var cachedCheckBars = freshSnap && freshSnap.candlesByTf && Array.isArray(freshSnap.candlesByTf[checkTf]) && freshSnap.candlesByTf[checkTf].length >= 20 ? freshSnap.candlesByTf[checkTf] : null;
    var cachedM1Bars = freshSnap && freshSnap.candlesByTf && Array.isArray(freshSnap.candlesByTf.m1) && freshSnap.candlesByTf.m1.length >= 20 ? freshSnap.candlesByTf.m1 : null;

    var pBars = cachedCheckBars
      ? Promise.resolve({ ok: true, candles: cachedCheckBars })
      : (email
        ? fetchWithFailover('/api/candles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'candles', email: email, value: email, allowAnySymbol: true, symbol: sym, tf: checkTf, limit: 120, nocache: true }) })
            .then(function (r) { return r.json(); }).catch(function () { return null; })
        : Promise.resolve(null));

    var pM1 = cachedM1Bars
      ? Promise.resolve({ ok: true, candles: cachedM1Bars })
      : (email
        ? fetchWithFailover('/api/candles', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mode: 'candles', email: email, value: email, allowAnySymbol: true, symbol: sym, tf: 'm1', limit: 60, nocache: true }) })
            .then(function (r) { return r.json(); }).catch(function () { return null; })
        : Promise.resolve(null));

    return Promise.all([pLive, pBars, pM1]).then(function (res) {
      var liveRes = res[0], barsRes = res[1], m1Res = res[2];
      var quotes = liveRes && Array.isArray(liveRes.quotes) ? liveRes.quotes : [];
      var q = quotes.find(function (x) { return nsym(x && x.symbol) === sym; }) || quotes[0] || null;
      var bars = barsRes && Array.isArray(barsRes.candles) ? barsRes.candles : [];
      var m1Bars = m1Res && Array.isArray(m1Res.candles) ? m1Res.candles : [];
      var lastBar = bars.length ? bars[bars.length - 1] : null;
      var lastM1 = m1Bars.length ? m1Bars[m1Bars.length - 1] : null;
      var livePx = q && Number(q.bid) > 0
        ? (Number(q.ask) > 0 ? (Number(q.bid) + Number(q.ask)) / 2 : Number(q.bid))
        : (q && Number(q.price) > 0 ? Number(q.price) : (lastBar && Number(lastBar.c) > 0 ? Number(lastBar.c) : Number(j.price || 0)));

      var warnsId = [], warnsEn = [], notesId = [], notesEn = [];
      var isBuy = dir === 'BUY';
      var orderType = String(sg.orderType || 'LIMIT').toUpperCase();

      // 1. Cek Geometri SL/Entry/TP
      var geoOk = isBuy ? (sl < entry && entry < tp1) : (sl > entry && entry > tp1);
      if (!geoOk) {
        warnsId.push('Urutan SL/Entry/TP tidak simetris');
        warnsEn.push('Asymmetric SL/Entry/TP order');
      }

      // 2. Cek RR ke TP1 & Jarak SL terhadap rata-rata range candle murni
      var risk = Math.abs(entry - sl);
      var rew1 = Math.abs(tp1 - entry);
      var rr1 = risk > 0 ? rew1 / risk : 0;
      if (rr1 < 1.0) {
        warnsId.push('RR ke TP1 di bawah 1:1 (' + rr1.toFixed(2) + ')');
        warnsEn.push('RR to TP1 below 1:1 (' + rr1.toFixed(2) + ')');
      } else {
        notesId.push('RR TP1 1:' + rr1.toFixed(2));
        notesEn.push('TP1 RR 1:' + rr1.toFixed(2));
      }
      var avgRng14 = calcAvgCandleRange(bars, 14);
      if (avgRng14 > 0 && risk > 0 && risk < avgRng14 * 0.55) {
        warnsId.push('Jarak SL terlalu sempit (' + risk.toFixed(dec) + ' < 0.55x Range14 ' + checkTf.toUpperCase() + ' ' + avgRng14.toFixed(dec) + '), rawan tersapu noise');
        warnsEn.push('SL distance too tight (' + risk.toFixed(dec) + ' < 0.55x ' + checkTf.toUpperCase() + ' Range14 ' + avgRng14.toFixed(dec) + '), high sweep risk');
      }

      // 3. Cek Harga Live terhadap SL / TP1 / Entry LIMIT
      if (livePx > 0) {
        if (isBuy ? livePx <= sl : livePx >= sl) {
          warnsId.push('Harga live (' + livePx.toFixed(dec) + ') sudah menyentuh/melewati SL');
          warnsEn.push('Live price (' + livePx.toFixed(dec) + ') already breached SL');
        } else if (isBuy ? livePx >= tp1 : livePx <= tp1) {
          warnsId.push('Harga live (' + livePx.toFixed(dec) + ') sudah melewati TP1');
          warnsEn.push('Live price (' + livePx.toFixed(dec) + ') already reached TP1');
        } else if (orderType === 'LIMIT') {
          if (isBuy ? livePx < entry : livePx > entry) {
            warnsId.push('Harga live sudah melewati Entry menuju zona SL — tunggu konfirmasi rejection M1/' + checkTf.toUpperCase());
            warnsEn.push('Live price already past Entry toward SL — wait for M1/' + checkTf.toUpperCase() + ' rejection');
          } else {
            notesId.push('Harga live ' + livePx.toFixed(dec) + ' selaras posisi LIMIT');
            notesEn.push('Live price ' + livePx.toFixed(dec) + ' aligned with LIMIT');
          }
        } else {
          notesId.push('Harga live ' + livePx.toFixed(dec) + ' aktif dalam rentang aman');
          notesEn.push('Live price ' + livePx.toFixed(dec) + ' active in safe range');
        }
      }

      // 4. Cek Struktur Penuh & Momentum Candle Terakhir pada TF SL
      var stFull = analyzeTfStructure(bars, checkTf, dec);
      if (bars.length >= 3 && lastBar) {
        var ageMin = Math.max(0, Math.round((Date.now() - Number(lastBar.t || Date.now())) / 60000));
        if (!isWeekendMarketClosed(Date.now()) && ageMin > (tfToMs(checkTf) / 60000) * 3) {
          warnsId.push('Data candle ' + checkTf.toUpperCase() + ' tertinggal ~' + ageMin + 'm');
          warnsEn.push(checkTf.toUpperCase() + ' candle data lagging ~' + ageMin + 'm');
        }
        var bPrev = bars[bars.length - 2];
        var bPrev2 = bars[bars.length - 3];
        var oppCount = 0;
        [bPrev2, bPrev, lastBar].forEach(function (b) {
          if (!b) return;
          if (isBuy && Number(b.c) < Number(b.o)) oppCount++;
          if (!isBuy && Number(b.c) > Number(b.o)) oppCount++;
        });
        if (oppCount === 3) {
          warnsId.push('3 candle ' + checkTf.toUpperCase() + ' terakhir masih menekan berlawanan arah — disarankan tunggu candle konfirmasi');
          warnsEn.push('Last 3 ' + checkTf.toUpperCase() + ' candles still pushing against direction — wait for confirmation');
        } else {
          notesId.push('Struktur & SL Zone ' + checkTf.toUpperCase() + (stFull ? ' (' + stFull.bias + ', ' + bars.length + ' bar)' : '') + ' terverifikasi');
          notesEn.push(checkTf.toUpperCase() + ' structure & SL Zone' + (stFull ? ' (' + stFull.bias + ', ' + bars.length + ' bars)' : '') + ' verified');
        }
      }

      // 5. Cek M1 Khusus Pemicu Entry
      var m1Struct = analyzeTfStructure(m1Bars, 'm1', dec);
      if (m1Bars.length >= 3 && lastM1) {
        var m1AgeMin = Math.max(0, Math.round((Date.now() - Number(lastM1.t || Date.now())) / 60000));
        if (!isWeekendMarketClosed(Date.now()) && m1AgeMin > 3) {
          warnsId.push('Data pemicu M1 tertinggal ~' + m1AgeMin + 'm');
          warnsEn.push('M1 trigger data lagging ~' + m1AgeMin + 'm');
        }
        var m1Prev = m1Bars[m1Bars.length - 2];
        var m1Prev2 = m1Bars[m1Bars.length - 3];
        var oppM1 = 0;
        [m1Prev2, m1Prev, lastM1].forEach(function (b) {
          if (!b) return;
          if (isBuy && Number(b.c) < Number(b.o)) oppM1++;
          if (!isBuy && Number(b.c) > Number(b.o)) oppM1++;
        });
        var lastM1Pat = detectCandlePattern(lastM1, m1Prev);
        var hasM1TriggerPat = isBuy
          ? (lastM1Pat.tags.indexOf('PIN_BULL') !== -1 || lastM1Pat.tags.indexOf('BULL_ENGULF') !== -1 || (m1Struct && (m1Struct.structureEvent.indexOf('CHoCH_BULL') === 0 || m1Struct.structureEvent.indexOf('BOS_BULL') === 0)))
          : (lastM1Pat.tags.indexOf('PIN_BEAR') !== -1 || lastM1Pat.tags.indexOf('BEAR_ENGULF') !== -1 || (m1Struct && (m1Struct.structureEvent.indexOf('CHoCH_BEAR') === 0 || m1Struct.structureEvent.indexOf('BOS_BEAR') === 0)));
        if (oppM1 === 3 && !hasM1TriggerPat) {
          warnsId.push('Pemicu M1 belum konfirmasi (3 candle M1 terakhir masih berlawanan arah)');
          warnsEn.push('M1 entry trigger not yet confirmed (last 3 M1 candles still opposing)');
        } else {
          var m1EvTxt = m1Struct && m1Struct.structureEvent !== 'NONE' ? ', ' + m1Struct.structureEvent : '';
          notesId.push('Pemicu M1 (' + (m1Struct ? m1Struct.bias + m1EvTxt : 'aktif') + ') selaras');
          notesEn.push('M1 trigger (' + (m1Struct ? m1Struct.bias + m1EvTxt : 'active') + ') aligned');
        }
      }

      // 6. Hard Anti-Counter-Trend & Anti-SL-Sempit Playbook Guard
      var snap = (window.__aluLastEnrichBySym && window.__aluLastEnrichBySym[sym]) || null;
      var cons = (snap && snap.consensus) ? snap.consensus : computeProTrendConsensus(stFull ? [stFull] : [], (function () { var o = {}; o[checkTf] = bars; return o; })(), style);
      var pipVal = (typeof pipOf === 'function') ? pipOf(sym) : (sym === 'XAUUSD' || sym === 'ETHUSD' ? 0.1 : (sym === 'BTCUSD' ? 1 : (sym.indexOf('JPY') !== -1 || sym === 'XAGUSD' ? 0.01 : 0.0001)));

      function isForexSym(s) {
        return /^(EUR|GBP|AUD|NZD|USD|CAD|CHF|JPY){2}$/.test(String(s || ''));
      }
      var minPipFloor = style === 'SCALPING'
        ? (sym === 'XAUUSD' ? 25 * pipVal : (sym === 'BTCUSD' ? 150 * pipVal : (sym === 'ETHUSD' ? 80 * pipVal : (isForexSym(sym) ? 10 * pipVal : 15 * pipVal))))
        : style === 'INTRADAY'
          ? (sym === 'XAUUSD' ? 45 * pipVal : (sym === 'BTCUSD' ? 280 * pipVal : (sym === 'ETHUSD' ? 150 * pipVal : (isForexSym(sym) ? 16 * pipVal : 25 * pipVal))))
          : (sym === 'XAUUSD' ? 80 * pipVal : (sym === 'BTCUSD' ? 500 * pipVal : (sym === 'ETHUSD' ? 300 * pipVal : 30 * pipVal)));
      var minBreathingSl = Math.max(minPipFloor, avgRng14 > 0 ? avgRng14 * (style === 'SCALPING' ? 0.70 : 1.05) : 0);

      function pickProTrendZone(targetDir, pxNow) {
        var wantOb = targetDir === 'BUY' ? 'BULL_OB' : 'BEAR_OB';
        var wantFvg = targetDir === 'BUY' ? 'BULL_FVG' : 'BEAR_FVG';
        var tfList = style === 'SCALPING' ? ['M5', 'M15'] : (style === 'SWING' ? ['H1', 'H4'] : ['M15', 'H1']);
        var structsPool = (snap && Array.isArray(snap.structs) && snap.structs.length) ? snap.structs : (stFull ? [stFull] : []);
        for (var ti = 0; ti < tfList.length; ti++) {
          var tfSt = structsPool.find(function (x) { return x && x.tf === tfList[ti]; });
          if (!tfSt) continue;
          var cands = (tfSt.orderBlocks || []).filter(function (o) { return o && o.type === wantOb; })
            .concat((tfSt.unfilledFVG || []).filter(function (f) { return f && f.type === wantFvg; }));
          var valid = cands.filter(function (z) {
            var edge = targetDir === 'BUY' ? z.high : z.low;
            return targetDir === 'BUY' ? edge < pxNow - pipVal * 2 : edge > pxNow + pipVal * 2;
          }).sort(function (a, b) {
            var ea = targetDir === 'BUY' ? a.high : a.low;
            var eb = targetDir === 'BUY' ? b.high : b.low;
            return Math.abs(ea - pxNow) - Math.abs(eb - pxNow);
          });
          if (valid.length) return { zone: valid[0], tf: tfSt.tf, avgR: tfSt.avgRange14 || avgRng14 };
        }
        return null;
      }

      var hasValidChoch = isBuy
        ? (cons.hasChochBull || (m1Struct && String(m1Struct.structureEvent || '').indexOf('CHoCH_BULL') === 0))
        : (cons.hasChochBear || (m1Struct && String(m1Struct.structureEvent || '').indexOf('CHoCH_BEAR') === 0));
      var isInvalidCounter = cons && (cons.dir === 'BUY' || cons.dir === 'SELL') && dir !== cons.dir && !hasValidChoch && (cons.momDir === cons.dir || Math.abs(cons.score) >= 2.5);

      if (isInvalidCounter && livePx > 0) {
        // v400 pemilik: SignalZ 1 AI. Guard counter-trend tidak lagi memanggil
        // generate audit kedua; cukup penalti deterministik + label jujur,
        // arah/entry/SL/TP AI utama tidak diubah (always-signal utuh).
        penalizeAuditFail(sg, 'Guard: sinyal ' + sg.signal + ' melawan arus ' + cons.dir + ' (skor ' + cons.score + ') tanpa CHoCH valid. Audit AI kedua dimatikan (1 AI); conviction diturunkan, level tidak diubah.');
        sg.doubleCheck = { ok: false, fatal: ['counter-trend tanpa CHoCH valid'], warnings: warnsId, livePx: livePx || null, checkTf: checkTf, checkedAt: Date.now() };
        syncSignalTextLevels(sg, dec);
        return j;
      } else if (minBreathingSl > 0 && risk > 0 && risk < minBreathingSl) {
        // v278 satu sumber angka: bridge tidak menimpa SL/TP worker.
        // SL sempit = peringatan fatal + penalti conviction di bawah.
        warnsId.push('SL lebih sempit dari batas aman ' + checkTf.toUpperCase() + ' (' + Math.round(risk / pipVal) + ' pip), rawan tersapu');
        warnsEn.push('SL tighter than safe ' + checkTf.toUpperCase() + ' range (' + Math.round(risk / pipVal) + ' pips), sweep-prone');
      }

      var fatalRe = /tidak simetris|di bawah 1:1|menyentuh\/melewati SL|sudah melewati TP1|terlalu sempit|lebih sempit|tertinggal/i;
      var fatalWarns = warnsId.filter(function (w) { return fatalRe.test(w); });
      if (fatalWarns.length) {
        var c0 = Number(sg.conviction);
        sg.conviction = Math.max(35, (Number.isFinite(c0) && c0 > 0 ? c0 : 45) - 12);
        sg.convictionLevel = sg.conviction >= 75 ? 'HIGH' : sg.conviction >= 55 ? 'MEDIUM' : 'LOW';
        sg.confidence = sg.convictionLevel;
        sg.risk = 'HIGH';
        sg.convictionPenalties = [].concat(sg.convictionPenalties || [], ['double-check fatal -12']);
      }
      var statusId = fatalWarns.length ? 'PERINGATAN FATAL DOUBLE CHECK (' + fatalWarns.length + ') — conviction diturunkan' : warnsId.length ? 'CATATAN DOUBLE CHECK (' + warnsId.length + ')' : 'LOLOS DOUBLE CHECK ✓';
      var statusEn = fatalWarns.length ? 'DOUBLE CHECK FATAL WARNING (' + fatalWarns.length + ') — conviction lowered' : warnsEn.length ? 'DOUBLE CHECK NOTES (' + warnsEn.length + ')' : 'DOUBLE CHECK PASSED ✓';
      var detailId = (warnsId.length ? warnsId : notesId).join(' · ');
      var detailEn = (warnsEn.length ? warnsEn : notesEn).join(' · ');
      var stepId = '[DOUBLE CHECK LIVE] ' + statusId + ' — ' + detailId;
      var stepEn = '[LIVE DOUBLE CHECK] ' + statusEn + ' — ' + detailEn;

      if (Array.isArray(sg.thinking_steps)) {
        sg.thinking_steps = sg.thinking_steps.concat([lang === 'en' ? stepEn : stepId]);
      }
      if (sg.thinking_steps_i18n && typeof sg.thinking_steps_i18n === 'object') {
        if (Array.isArray(sg.thinking_steps_i18n.id)) sg.thinking_steps_i18n.id = sg.thinking_steps_i18n.id.concat([stepId]);
        if (Array.isArray(sg.thinking_steps_i18n.en)) sg.thinking_steps_i18n.en = sg.thinking_steps_i18n.en.concat([stepEn]);
      }
      if (typeof sg.reason === 'string' && sg.reason.indexOf('[DOUBLE CHECK') === -1) {
        sg.reason = sg.reason + '\n\n' + (lang === 'en' ? stepEn : stepId);
      }
      if (sg.reasons && typeof sg.reasons === 'object') {
        if (typeof sg.reasons.id === 'string' && sg.reasons.id.indexOf('[DOUBLE CHECK') === -1) sg.reasons.id += '\n\n' + stepId;
        if (typeof sg.reasons.en === 'string' && sg.reasons.en.indexOf('[LIVE DOUBLE CHECK') === -1) sg.reasons.en += '\n\n' + stepEn;
      }
      sg.doubleCheck = {
        ok: fatalWarns.length === 0,
        fatal: fatalWarns,
        warnings: lang === 'en' ? warnsEn : warnsId,
        livePx: livePx || null,
        checkTf: checkTf,
        slRangeTf: checkTf,
        triggerTf: 'm1',
        avgRange14: avgRng14 > 0 ? Number(avgRng14.toFixed(dec)) : null,
        barsChecked: bars.length,
        m1BarsChecked: m1Bars.length,
        rr1: Number(rr1.toFixed(2)),
        checkedAt: Date.now()
      };
      // Titik terakhir level final: sinkronkan semua teks ke level kartu.
      syncSignalTextLevels(sg, dec);
      ensureAiDiagnosis(sg, 'bridge', 'AI tidak menjawab; sinyal fallback rule-based diterbitkan (always-signal).');
      syncConvictionText(sg); // v283: kartu/badge/teks ketelitian satu angka
      return j;
    }).catch(function () { return j; });
  }

  // ── Failover otomatis antar-Worker ──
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
  function fetchWithTimeout(fullUrl, opts, timeoutMs) {
    if (typeof AbortController === 'undefined' || (opts && opts.signal)) {
      return _fetch.call(window, fullUrl, opts);
    }
    var ac = new AbortController();
    var ms = timeoutMs || 4500;
    var timer = setTimeout(function () { try { ac.abort(); } catch (e) {} }, ms);
    var nextOpts = Object.assign({}, opts || {}, { signal: ac.signal });
    return _fetch.call(window, fullUrl, nextOpts).finally(function () { clearTimeout(timer); });
  }
  function fetchWithFailover(u, o, triedCount, startIdx) {
    var n = API_BASES.length;
    var attempt = triedCount || 0;
    var idx = pickHealthyBaseIdx(startIdx != null ? startIdx : activeBaseIdx);
    if (idx === -1) idx = activeBaseIdx;
    activeBaseIdx = idx;
    API_BASE = API_BASES[idx];
    var isLiveOrCandle = typeof u === 'string' && u.indexOf('/api/candles') === 0;
    // v308: mode news/calendar mengambil RSS/kalender multi-sumber di worker
    // (bisa >5 dtk saat cache dingin); timeout 3 dtk jalur live/candle membunuhnya
    // lalu failover mengulang ke worker cadangan yang sama-sama dingin -> subtab kosong.
    var _bridgeMode = '';
    try { _bridgeMode = (o && typeof o.body === 'string') ? String(JSON.parse(o.body).mode || '') : ''; } catch (e) {}
    var isNewsCal = isLiveOrCandle && (_bridgeMode === 'news' || _bridgeMode === 'calendar' || _bridgeMode === 'drawings-get' || _bridgeMode === 'drawings-save');
    // /api/generate & Chart-Z AI menunggu AI (model baru lebih lambat): beri waktu lebih panjang dari Worker
    var isAiCall = typeof u === 'string' && (u.indexOf('/api/generate') === 0 || u.indexOf('/api/chart-indicator-ai') === 0);
    var isAuthCall = typeof u === 'string' && (u.indexOf('/api/login') === 0 || u.indexOf('/api/user-info') === 0);
    // v370-admin-no-ai-timeout: admin (clients/settings/backup-csv)
    // TIDAK lewat AI. Dulu timeout 25 dtk lalu failover MENGULANG POST
    // simpan ke worker berikutnya (sampai 3x25 dtk) dan pesan akhirnya
    // "Koneksi ke AI terlalu lama". Kini: timeout admin 20 dtk, dan
    // tulisan admin yang timeout TIDAK diulang (mungkin sudah
    // tersimpan di kedua database; ulangi = audit dobel). Failover
    // tetap jalan bila worker menolak di pintu (429/502/503/504/1027).
    var isAdminCall = typeof u === 'string' && (u.indexOf('/api/clients') === 0 || u.indexOf('/api/settings') === 0 || u.indexOf('/api/backup-csv') === 0 || u.indexOf('/api/instinct-report') === 0); // v397 rapot insting admin: timeout 20 dtk, impor CSV POST yang timeout tidak diulang (aditif, ulangi = hitungan dobel)
    var isAdminWrite = isAdminCall && o && o.method && String(o.method).toUpperCase() !== 'GET';
    // v349: macro TIDAK lagi dipin ke worker utama. Pin v310 membuat
    // /api/macro mati total saat utama kena 429/1027 walau cadangan sehat
    // (feed berita kosong + Dashboard basi live v348), padahal cadangan
    // kini versi sama. Macro failover seperti jalur lain.
    var isMacroCall = typeof u === 'string' && u.indexOf('/api/macro') === 0;
    var isGenerateCall = typeof u === 'string' && u.indexOf('/api/generate') === 0;
    // v314: generate BOLEH failover hanya bila worker utama menolak di pintu
    // (1027 batas paket/429/502/503/504) dengan idempotencyKey yang sama;
    // timeout AI tidak diulang agar tidak dobel kuota/waktu.
    var maxAttempts = isAuthCall ? Math.min(2, n) : n; // v349: macro boleh failover
    var timeoutMs = (isNewsCal || isMacroCall) ? 20000 : (isLiveOrCandle ? 6000 : // v392: dulu 3000 membunuh respons live worker (Biquote s/d 2,5 dtk + failover) -> tick BASI
         (isGenerateCall ? 68000 : (isAiCall ? 95000 : (isAdminCall ? 20000 : (isAuthCall ? 25000 : 25000))))); // v391 generate maks 80 dtk (worker deadline 72 + jaringan); dulu 95 dtk + enrich + double-check 20 dtk menembus watchdog 115 dtk
    var __attemptT0 = Date.now(); // v391
    var __workerLabel = idx === 0 ? 'utama' : ('cadangan' + idx);
    var __annotateWorker = function (r) {
      if (!isGenerateCall || !r || !r.ok) return Promise.resolve(r);
      return r.clone().json().then(function (j) {
        if (!j || typeof j !== 'object') return r;
        j.diag = j.diag || {};
        j.diag.worker = __workerLabel;
        j.diag.workerVersion = j.diag.version || j.version || null;
        if (attempt > 0) j.diag.failoverFrom = 'utama-1027/rate-limit';
        if (j.signal && j.signal.aiDiagnosis) {
          j.signal.aiDiagnosis.worker = __workerLabel;
          j.signal.aiDiagnosis.workerVersion = j.diag.workerVersion;
          if (j.signal.aiDiagnosis.message && j.signal.aiDiagnosis.message.indexOf('[worker ') === -1) {
            j.signal.aiDiagnosis.message += ' [worker ' + __workerLabel + (j.diag.workerVersion ? ' ' + j.diag.workerVersion : '') + ']';
          }
        }
        return new Response(JSON.stringify(j), { status: r.status, headers: { 'content-type': 'application/json' } });
      }, function () { return r; });
    };
    return fetchWithTimeout(API_BASE + u, o, timeoutMs).then(function (r) {
      var failStatus = r && (r.status === 429 || r.status === 502 || r.status === 503 || r.status === 504);
      // v315: 1027 batas paket juga untuk live/candles (sebelumnya hanya generate,
      // sehingga tick freeze walau worker cadangan sehat). Periksa isi respons.
      var __maybe1027 = r && !r.ok && !failStatus && attempt + 1 < maxAttempts;
      var __check1027 = __maybe1027 ? r.clone().text().then(function (t) {
        return /1027|temporarily rate limited|plan limits/i.test(String(t || ''));
      }, function () { return false; }) : Promise.resolve(failStatus);
      return __check1027.then(function (isFail) {
      // v391: generate yang sudah jalan >15 dtk tidak diulang ke worker
      // berikutnya (pengulangan penuh = timeout berulang); failover
      // hanya untuk penolakan pintu yang cepat (429/1027/5xx awal).
      if (isFail && maxAttempts > 1 && attempt + 1 < maxAttempts && !(isGenerateCall && Date.now() - __attemptT0 > 15000)) {
        workerCooldownUntil[API_BASE] = Date.now() + 60000;
        var nextIdx = pickHealthyBaseIdx((idx + 1) % n);
        if (nextIdx !== -1 && nextIdx !== idx) {
          activeBaseIdx = nextIdx;
          API_BASE = API_BASES[nextIdx];
          return fetchWithFailover(u, o, attempt + 1, nextIdx);
        }
      }
      if (r && r.status === 429 && attempt + 1 >= maxAttempts) {
        // v315: cooldown global hanya bila semua worker gagal; failover yang
        // berhasil tidak boleh memblokir poller tick lain.
        rateLimitUntil = Date.now() + 15000;
        window.__aluApiRateLimitedUntil = rateLimitUntil;
      }
      return __annotateWorker(r);
      });
    }, function (err) {
      // v314: generate yang timeout/abort tidak diulang ke cadangan.
      var __isTimeout = err && (err.name === 'AbortError' || /timeout|aborted/i.test(String(err.message || err)));
      if (isGenerateCall && __isTimeout) throw err;
      if (isAdminWrite && __isTimeout) throw err; // v370: jangan ulang simpan admin sesudah timeout
      if (isGenerateCall && Date.now() - __attemptT0 > 15000) throw err; // v391 error jaringan lambat tidak mengulang generate penuh
      if (maxAttempts > 1 && attempt + 1 < maxAttempts) {
        workerCooldownUntil[API_BASE] = Date.now() + 15000;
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

    var parsedBody = null;
    if (isApi && o && typeof o.body === 'string') {
      try { parsedBody = JSON.parse(o.body); } catch (e) {}
    }

    if (isApi && u.indexOf('/api/candles') === 0 && parsedBody && parsedBody.mode === 'live') {
      return liveRequest(u, o, parsedBody);
    }
    if (isApi && u.indexOf('/api/candles') === 0 && parsedBody && (parsedBody.mode === 'candles' || parsedBody.mode === undefined) && parsedBody.symbol && !parsedBody.nocache) {
      var _ckTf = String(parsedBody.tf || parsedBody.interval || 'm15').toLowerCase();
      var _ck = nsym(parsedBody.symbol) + '|' + _ckTf;
      var _mem = CANDLE_MEM_CACHE[_ck];
      var _now = Date.now();
      if (_mem && _mem.data) {
        // Trigger background refresh jika sudah lewat TTL (stale-while-revalidate)
        if (_now - _mem.at >= _mem.ttl && !CANDLE_MEM_INFLIGHT[_ck] && !(window.__aluApiRateLimitedUntil > _now)) {
          var _bgBody = forceBiquotePayload(Object.assign({}, parsedBody));
          if (!_bgBody.allowAnySymbol) _bgBody.allowAnySymbol = true;
          CANDLE_MEM_INFLIGHT[_ck] = fetchWithFailover(u, Object.assign({}, o, { body: JSON.stringify(_bgBody) }))
            .then(function (fr) { return fr && fr.ok ? fr.clone().json() : null; })
            .then(function (fj) {
              if (fj && fj.ok && Array.isArray(fj.candles) && fj.candles.length) {
                CANDLE_MEM_CACHE[_ck] = { data: fj, at: Date.now(), ttl: candleTtlOf(_ckTf) };
              }
            }).catch(function () {}).finally(function () { delete CANDLE_MEM_INFLIGHT[_ck]; });
        }
        return Promise.resolve(jsonResp(_mem.data, 200));
      }
    }
    if (isApi && u.indexOf('/api/candles') === 0 && parsedBody) {
      parsedBody = forceBiquotePayload(parsedBody);
      if (parsedBody.mode === undefined && parsedBody.symbol && !parsedBody.allowAnySymbol) {
        parsedBody.allowAnySymbol = true;
      }
      if (parsedBody.mode === 'candles' && Number(parsedBody.limit) > 0 && Number(parsedBody.limit) <= 40 && parsedBody.nocache === undefined) {
        parsedBody.nocache = true;
      }
      o = Object.assign({}, o, { body: JSON.stringify(parsedBody) });
    }
    // v349: news/calendar/macro bebas cooldown global — mereka punya failover
    // sendiri ke cadangan; gate ini yang membuat feed kosong 15 dtk berulang
    // tiap ada 429 dari poller lain walau cadangan sehat.
    var __newsMacroFree = u.indexOf('/api/macro') === 0 || (parsedBody && (parsedBody.mode === 'news' || parsedBody.mode === 'calendar'));
    if (isApi && !__newsMacroFree && window.__aluApiRateLimitedUntil && Date.now() < window.__aluApiRateLimitedUntil && u.indexOf('/api/generate') !== 0 && u.indexOf('/api/user-info') !== 0 && u.indexOf('/api/telegram/') !== 0) {
      return Promise.resolve(jsonResp({ ok: false, error: 'Worker rate limit cooldown (1027)' }, 429));
    }

    var isBotReq = !!(parsedBody && (parsedBody.bot || parsedBody.auto || parsedBody.mode === 'bot' || parsedBody.source === 'bot'));
    var finalGenerateBody = parsedBody;
    // v391: cap waktu mulai generate untuk budget double-check/audit;
    // deadlineMs memberi tahu worker batas totalnya (72 dtk).
    if (isApi && u.indexOf('/api/generate') === 0 && parsedBody && !parsedBody.probe && !isBotReq && !parsedBody.audit) {
      window.__aluGenT0 = Date.now();
      if (!parsedBody.deadlineMs) parsedBody.deadlineMs = 60000; // v396
      o = Object.assign({}, o, { body: JSON.stringify(parsedBody) });
      finalGenerateBody = parsedBody;
    }
    if (isApi && u.indexOf('/api/generate') === 0 && parsedBody && !parsedBody.probe && !isBotReq && !parsedBody.idempotencyKey) {
      parsedBody.idempotencyKey = 'sz-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
      o = Object.assign({}, o, { body: JSON.stringify(parsedBody) });
      finalGenerateBody = parsedBody;
    }
    var p;
    if (isApi && u.indexOf('/api/generate') === 0 && parsedBody && !parsedBody.probe && !isBotReq) {
      // Bot full algoritma tanpa API AI: payload candle bot tidak ditimpa enrich
      // struktur AI dan tidak diaudit AI; kirim apa adanya ke worker.
      p = enrichGenerateRequest(parsedBody).then(function (enrichedBody) {
        finalGenerateBody = enrichedBody;
        return fetchWithFailover(u, Object.assign({}, o, { body: JSON.stringify(enrichedBody) }));
      }).catch(function () {
        return fetchWithFailover(u, o);
      });
    } else {
      p = isApi ? fetchWithFailover(u, o) : _fetch.call(this, u, o);
    }

    if (isApi && !__newsMacroFree) { // v349: 429 news/macro tidak memblokir jalur lain
      p.then(function (r) {
        if (r && r.status === 429) window.__aluApiRateLimitedUntil = Date.now() + 60000; // v360 cooldown 1027 diperpanjang agar kuota harian tidak makin terbakar
      }).catch(function () {});
    }

    // Worker Cache-Age Bypass untuk /api/candles
    if (isApi && u.indexOf('/api/candles') === 0 && parsedBody && (parsedBody.mode === 'candles' || parsedBody.mode === undefined) && parsedBody.symbol && !parsedBody.nocache) {
      var reqTf = parsedBody.tf || parsedBody.interval || 'm15';
      var key = parsedBody.symbol + '|' + reqTf;
      p = p.then(function (r) {
        if (!r || !r.ok) return r;
        return r.clone().json().then(function (j) {
          if (j && j.source) LASTSRC[key] = j.source;
          if (j && j.ok && Array.isArray(j.candles) && j.candles.length) {
            CANDLE_MEM_CACHE[nsym(parsedBody.symbol) + '|' + String(reqTf).toLowerCase()] = { data: j, at: Date.now(), ttl: candleTtlOf(reqTf) };
          }
          var rows = j && Array.isArray(j.candles) ? j.candles : [];
          var lastBar = rows.length ? rows[rows.length - 1] : null;
          var isCached = j && (j.source === 'cache' || j.source === 'stale-cache');
          var isStaleBar = lastBar && Number(lastBar.t) > 0 && !isWeekendMarketClosed(Date.now()) && (Date.now() - Number(lastBar.t) > tfToMs(reqTf) * 2);
          if (isCached && isStaleBar) {
            var freshBody = Object.assign({}, parsedBody, { nocache: true });
            return fetchWithFailover(u, Object.assign({}, o, { body: JSON.stringify(freshBody) })).then(function (fr) {
              if (fr && fr.ok) {
                fr.clone().json().then(function (fj) { if (fj && fj.source) LASTSRC[key] = fj.source; }).catch(function () {});
                return fr;
              }
              return r;
            }).catch(function () { return r; });
          }
          return r;
        }, function () { return r; });
      });
    }

    // Signal Z Double-Check sebelum hasil /api/generate dikembalikan ke UI (dilewati untuk request audit agar tidak loop)
    if (isApi && u.indexOf('/api/generate') === 0 && parsedBody && !parsedBody.probe && !parsedBody.audit && !isBotReq) {
      p = p.then(function (r) {
        if (!r || !r.ok) return r;
        return r.clone().json().then(function (j) {
          if (!j || !j.ok || !j.signal || (j.signal.signal !== 'BUY' && j.signal.signal !== 'SELL') || j.signal.status === 'STANDBY') {
            return r;
          }
          // v391: double-check memakai sisa budget total (target kartu
          // <96 dtk sejak klik), maks 12 dtk; sisa <2,5 dtk dilewati
          // agar kartu sinyal langsung tampil sebelum watchdog 115 dtk.
          var __dcBudget = Math.max(0, Math.min(8000, 82000 - (Date.now() - (window.__aluGenT0 || Date.now())))); // v396 target kartu <82 dtk
          if (__dcBudget < 2500) return r;
          return Promise.race([
            runSignalDoubleCheck(j, finalGenerateBody, __dcBudget),
            new Promise(function (resolve) { setTimeout(function () { resolve(j); }, __dcBudget); })
          ]).then(function (checked) { // audit memakai payload final yang sama dengan AI pertama
            return new Response(JSON.stringify(checked), { status: r.status, headers: { 'content-type': 'application/json' } });
          });
        }, function () { return r; });
      });
    }

    if (isApi && u.indexOf('/api/candles') === 0 && parsedBody) {
      var em = parsedBody.email || parsedBody.value;
      if (parsedBody.mode === 'drawings-save' && em) saveLocalDrawings(em, parsedBody.bySymbol);
      if (parsedBody.mode === 'drawings-get' && em) {
        p = p.then(function (r) {
          return r.clone().json().then(function (j) {
            if (j && j.ok && hasKeys(j.bySymbol)) { saveLocalDrawings(em, j.bySymbol); return r; }
            var loc = localDrawings(em);
            if (hasKeys(loc)) { j = j || { ok: true }; j.bySymbol = loc; j.source = 'local'; }
            return new Response(JSON.stringify(j), { status: r.status, headers: { 'content-type': 'application/json' } });
          }).catch(function () { return r; });
        });
      }
    }
    return p;
  };

  // WebSocket: hanya izinkan URL ws/wss yang valid
  var _WS = window.WebSocket;
  function dead() { this.readyState = 0; this.close = function () {}; this.send = function () {}; return this; }
  window.WebSocket = function (url, proto) {
    var s = String(url || '');
    if (!/^wss?:\/\//.test(s)) return dead.call(this);
    return new _WS(url, proto);
  };
  window.WebSocket.OPEN = 1;
  window.WebSocket.CONNECTING = 0;
  window.WebSocket.CLOSING = 2;
  window.WebSocket.CLOSED = 3;

  // Harga live dari server
  function liveSyms() {
    var m = (typeof window.market === 'string' && window.market && window.market !== 'VISION') ? window.market : null;
    return ['XAUUSD', 'BTCUSD'].concat(window.SIG_PAIRS || [], [m]).filter(function (x, i, a) { return x && a.indexOf(x) === i; });
  }
  function getPollCred() {
    try {
      var kEmail = (typeof K !== 'undefined' && K.email) ? K.email : 'alu_user_email';
      var kAdmin = (typeof K !== 'undefined' && K.admin) ? K.admin : 'alu_admin_code';
      var kType = (typeof K !== 'undefined' && K.type) ? K.type : 'alu_user_type';
      var tp = localStorage.getItem(kType);
      return (tp === 'admin_reg' ? localStorage.getItem(kAdmin) : localStorage.getItem(kEmail))
        || localStorage.getItem('alu_user_email')
        || localStorage.getItem('alu_admin_code')
        || '';
    } catch (e) { return ''; }
  }

  var pollBusy = false;
  var pollStartedAt = 0;
  var lastQuoteSig = '';
  var sameQuoteCount = 0;
  var pollBackoffUntil = 0;   // v315: jeda bertingkat saat gagal/limit, bukan hammer 1 dtk
  var pollFailCount = 0;
  window.__aluLastTickAt = 0;
  window.__aluTickAgeMs = function () { return window.__aluLastTickAt ? Date.now() - window.__aluLastTickAt : null; };

  function poll() {
    var now = Date.now();
    if (pollBusy) {
      if (now - pollStartedAt > 4500) {
        pollBusy = false;
        liveInflight = null;
      } else {
        return;
      }
    }
    var email = getPollCred();
    if (!email || typeof window.onQuote !== 'function') return;
    if (document.hidden) return;
    if (now < pollBackoffUntil) return;
    pollBusy = true;
    pollStartedAt = now;
    window.fetch('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'live', email: email, value: email, symbols: liveSyms(), nocache: true, _t: now })
    })
      .then(function (r) {
        if (r.status === 429) { apiOk = 'limit'; setBadge(); throw new Error('limit'); }
        return r.json();
      })
      .then(function (j) {
        if (!j || !j.ok || !Array.isArray(j.quotes) || j.quotes.length === 0) throw new Error('bad');
        var sigParts = [];
        j.quotes.forEach(function (q) {
          if (!q || !q.symbol) return;
          var bid = Number(q.bid) > 0 ? Number(q.bid) : Number(q.price);
          var ask = Number(q.ask) > 0 ? Number(q.ask) : bid;
          var price = Number(q.price) > 0 ? Number(q.price) : bid;
          if (bid > 0) {
            sigParts.push(q.symbol + ':' + bid);
            window.onQuote({ channel: 'quote', symbol: q.symbol, bid: bid, ask: ask, price: price });
          }
        });
        var sig = sigParts.join('|');
        if (sig && sig === lastQuoteSig) sameQuoteCount++;
        else { lastQuoteSig = sig; sameQuoteCount = 0; }
        // v319: umur tick dihitung dari tick terakhir DITERIMA, bukan dari
        // terakhir harga berubah. Harga sama persis yang terus diterima
        // (pasar tenang / snapshot cache 2 dtk) bukan BASI; BASI hanya bila
        // server menyatakan snapshot basi (ageMs besar) atau poll berhenti
        // berhasil >=8 detik (badge umur terus bertambah saat gagal).
        var _srvAge = Number(j.ageMs);
        window.__aluLastTickAt = Date.now() - (isFinite(_srvAge) && _srvAge > 0 ? Math.min(_srvAge, 120000) : 0);
        pollFailCount = 0;
        apiFailStreak = 0;
        apiOk = (j.stale || (isFinite(_srvAge) && _srvAge >= 8000)) ? 'stale' : true;
        setBadge();
      })
      .catch(function () {
        apiFailStreak++;
        pollFailCount++;
        pollBackoffUntil = Date.now() + Math.min(30000, 2000 * Math.pow(2, Math.min(4, pollFailCount - 1)));
        if (apiOk !== 'limit' && apiFailStreak >= 3) apiOk = false;
        setBadge();
      })
      .finally(function () { pollBusy = false; });
  }

  function setBadge() {
    if (typeof window.wsBadge !== 'function') return;
    if (apiOk === 'limit') return window.wsBadge('API LIMIT', 'red');
    if (apiOk === 'stale') { var _age = window.__aluTickAgeMs(); return window.wsBadge('TICK BASI' + (_age != null ? ' ' + Math.round(_age / 1000) + 'd' : ''), 'yellow'); }
    var okLabel = activeBaseIdx > 0 ? 'API CADANGAN' : 'API LIVE';
    window.wsBadge(apiOk === null ? 'API MENCARI...' : apiOk === true ? okLabel : 'API OFF', apiOk === true ? 'green' : apiOk === false ? 'red' : 'yellow');
  }

  // Gambar ulang ringan: 1000 ms, berhenti saat jari menyentuh SMC atau halaman tidak terlihat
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
    var smcEl = document.getElementById('smcCanvas');
    if (!smcEl || smcEl.offsetParent === null) return;
    if (typeof window.drawChart === 'function') window.drawChart();
    if (typeof window.drawSMC === 'function') window.drawSMC();
  }, 1000);

  var liveStarted = false;
  function startLiveEngine() {
    if (liveStarted) return;
    liveStarted = true;
    if (typeof window.wsBadge === 'function') {
      var origBadge = window.wsBadge;
      window.wsBadge = function (text, color) {
        if (/CLOSED|SESI/i.test(String(text))) return setBadge();
        return origBadge(text, color);
      };
    }
    setBadge();
    poll();
    setInterval(poll, 2000); // v315: 2 dtk cukup untuk candle forming; 1 dtk memicu 1027
    // v315: reconnect langsung saat tab aktif lagi / jaringan pulih.
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { pollBackoffUntil = 0; poll(); } });
    window.addEventListener('online', function () { pollBackoffUntil = 0; pollFailCount = 0; poll(); });

    if (typeof window.srcOf === 'function') {
      window.srcOf = function (k, iv) {
        if (k === 'VISION') return 'Vision AI';
        var sym = (typeof CSYM !== 'undefined' && CSYM[k]) || (typeof workingSym !== 'undefined' && workingSym[k]) || k;
        var s = LASTSRC[sym + '|' + iv];
        if (!s) return 'memuat';
        return LABEL_OF[s] || 'server';
      };
    }
  }
  if (document.readyState === 'complete') startLiveEngine();
  else window.addEventListener('load', startLiveEngine);

  // ── Sinkron bahasa: header (ID/EN) <-> kalender & berita (AluI18n) ──
  function syncFromHeader(l) {
    if (l !== 'id' && l !== 'en') return;
    if (window.AluI18n) window.AluI18n.setLang(l);
    var sel = document.querySelector('select[data-k="lang"]');
    if (sel && sel.value !== l) {
      sel.value = l;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
    } else if (window.__aluNews && typeof window.__aluNews.rerender === 'function') {
      window.__aluNews.rerender();
    }
  }
  function headerLang() { return document.documentElement.lang === 'en' ? 'en' : 'id'; }
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('#langBtn')) setTimeout(function () { syncFromHeader(headerLang()); }, 0);
  });
  document.addEventListener('change', function (e) {
    if (!e.target || !e.target.matches || !e.target.matches('select[data-k="lang"]')) return;
    var l = e.target.value;
    if (typeof window.applyLang === 'function' && typeof window.lang !== 'undefined' && window.lang !== l) {
      window.langMode = l;
      window.lang = l;
      window.applyLang();
    }
  });
  window.addEventListener('load', function () { setTimeout(function () { syncFromHeader(headerLang()); }, 400); });
})();

/* ── Signal Z mengikuti simbol Chart-Z ── */
(function () {
  var LAST = null;
  function chartZSym() {
    try {
      var st = JSON.parse(localStorage.getItem('alu_chart_z_state_v5') || '{}');
      return st.symbol ? String(st.symbol).toUpperCase() : null;
    } catch (e) { return null; }
  }
  function ensureMarket(k) {
    if (typeof MARKETS === 'undefined' || MARKETS[k]) return;
    var isIdx = ['USTEC', 'US30', 'US500', 'DE30', 'UK100', 'JP225'].indexOf(k) >= 0;
    MARKETS[k] = {
      aliases: [k],
      min: 0,
      max: 1e12,
      pip: isIdx ? 1 : (k.indexOf('JPY') > -1 ? 0.001 : (k === 'XAGUSD' ? 0.01 : 0.0001)),
      tv: '',
      h24: true
    };
    if (typeof ALIAS_MAP !== 'undefined') ALIAS_MAP.set(k.replace(/[^A-Z0-9]/g, ''), k);
  }
  setInterval(function () {
    var sel = document.getElementById('marketSelect');
    if (!sel) return;
    var s = chartZSym();
    if (!s || s === LAST || window.SIG_PAIRS.indexOf(s) < 0) return;
    LAST = s;
    if (sel.value === 'AUTOBOT' || sel.value === 'CHATBOT' || sel.value === 'VISION') return;
    ensureMarket(s);
    if (!Array.from(sel.options).some(function (o) { return o.value === s; })) sel.add(new Option(s, s));
    sel.value = s;
    if (typeof syncMarket === 'function') syncMarket();
  }, 1500);
})();

/* ── Pair Signal Z: 8 pair utama + 6 pair Index ── */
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
          'Link berlaku 24 jam. Klik tombol di bawah untuk bergabung ke grup <b>A-SIGNAL Z VIP</b>.',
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

/* ── User Activity Pro: SL Trail, Buffer Spread, Live PnL (pip), & Win/Lose/Winrate ── */
(function () {
  if (window.__aluUaProInit) return;
  window.__aluUaProInit = true;

  var UA_CACHE_KEY = 'alu_ua_pro_state_v1';
  var uaItems = [];
  var uaFilter = 'all';
  var uaOnline = null;
  var rendering = false;
  var localState = {};
  try { localState = JSON.parse(localStorage.getItem(UA_CACHE_KEY) || '{}') || {}; } catch (_) { localState = {}; }

  function saveLocalState() {
    try {
      var keys = Object.keys(localState);
      if (keys.length > 80) {
        keys.slice(0, keys.length - 80).forEach(function (k) { delete localState[k]; });
      }
      localStorage.setItem(UA_CACHE_KEY, JSON.stringify(localState));
    } catch (_) {}
  }

  function pipOf(sym) {
    var s = String(sym || '').toUpperCase();
    if (s === 'XAUUSD' || s === 'ETHUSD') return 0.1;
    if (s === 'BTCUSD' || s === 'USTEC' || s === 'USTEC_X100' || s === 'US30' || s === 'US500' || s === 'DE30' || s === 'UK100' || s === 'JP225') return 1;
    if (s === 'XAGUSD') return 0.01;
    if (s.indexOf('JPY') !== -1) return 0.01;
    return 0.0001;
  }

  function decOf(it) {
    if (Number.isInteger(it && it.dec)) return it.dec;
    var s = String((it && it.symbol) || '').toUpperCase();
    if (s === 'XAUUSD' || s === 'BTCUSD' || s === 'ETHUSD' || s === 'USTEC' || s === 'US30' || s === 'US500' || s === 'DE30' || s === 'UK100' || s === 'JP225') return 2;
    if (s.indexOf('JPY') !== -1 || s === 'XAGUSD') return 3;
    return 5;
  }

  function spreadBufOf(sym) {
    var s = String(sym || '').toUpperCase();
    if (s === 'XAUUSD') return 0.30;
    if (s === 'BTCUSD') return 15;
    if (s === 'ETHUSD') return 1.5;
    if (s === 'USTEC' || s === 'USTEC_X100' || s === 'US30' || s === 'US500' || s === 'DE30' || s === 'UK100' || s === 'JP225') return 2;
    if (s === 'XAGUSD') return 0.03;
    if (s.indexOf('JPY') !== -1) return 0.03;
    return 0.0002;
  }

  function fmtPx(v, dec) {
    var n = Number(v);
    if (!Number.isFinite(n) || n <= 0) return '--';
    return n.toFixed(Number.isInteger(dec) ? dec : 2);
  }

  function fmtPips(p) {
    var n = Number(p);
    if (!Number.isFinite(n)) return '0.0 pip';
    return (n > 0 ? '+' : n < 0 ? '-' : '') + Math.abs(n).toFixed(1) + ' pip';
  }

  function relTime(ts) {
    var d = Math.max(0, Math.floor((Date.now() - Number(ts || Date.now())) / 1000));
    if (d < 60) return d + 'd lalu';
    if (d < 3600) return Math.floor(d / 60) + 'm lalu';
    if (d < 86400) return Math.floor(d / 3600) + 'j lalu';
    return Math.floor(d / 86400) + 'h lalu';
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  function livePriceOf(sym) {
    try {
      if (typeof prices !== 'undefined' && prices && prices[sym] && Number.isFinite(Number(prices[sym].price))) {
        return Number(prices[sym].price);
      }
    } catch (_) {}
    return null;
  }

  function evaluateItem(it) {
    if (!it || !it.id) return it;
    var st = localState[it.id] || {};
    var dir = String(it.signal || '').toUpperCase() === 'BUY' ? 1 : -1;
    var entry = Number(it.entry);
    var sl = Number(it.sl);
    var tp1 = Number(it.tp1 || 0);
    var tp2 = Number(it.tp2 || 0);
    var tp3 = Number(it.tp3 || 0);
    var pip = pipOf(it.symbol);
    var dec = decOf(it);
    var buf = spreadBufOf(it.symbol);
    var h = Object.assign({ tp1: false, tp2: false, tp3: false, sl: false }, it.hits || {}, st.hits || {});
    var px = livePriceOf(it.symbol);
    var changed = false;

    if (px && Number.isFinite(entry) && entry > 0 && !h.tp3 && !h.sl && !st.trailHit) {
      if (!h.tp1 && tp1 > 0 && (dir === 1 ? px >= tp1 - buf : px <= tp1 + buf)) { h.tp1 = true; changed = true; }
      if (!h.tp2 && tp2 > 0 && (dir === 1 ? px >= tp2 - buf : px <= tp2 + buf)) { h.tp2 = true; changed = true; }
      if (!h.tp3 && tp3 > 0 && (dir === 1 ? px >= tp3 - buf : px <= tp3 + buf)) { h.tp3 = true; changed = true; }

      var trailSL = st.trailSL != null ? Number(st.trailSL) : null;
      if (h.tp2 && tp1 > 0) {
        var cand2 = Number(tp1.toFixed(dec));
        if (trailSL == null || (dir === 1 ? cand2 > trailSL : cand2 < trailSL)) trailSL = cand2;
      } else if (h.tp1) {
        var bep1 = Number((entry + dir * pip * 2).toFixed(dec));
        if (trailSL == null || (dir === 1 ? bep1 > trailSL : bep1 < trailSL)) trailSL = bep1;
      } else if (tp1 > 0) {
        var fav = (px - entry) * dir;
        var tp1Dist = Math.abs(tp1 - entry);
        if (tp1Dist > 0 && fav >= tp1Dist * 0.75) {
          var bep0 = Number((entry + dir * pip).toFixed(dec));
          if (trailSL == null || (dir === 1 ? bep0 > trailSL : bep0 < trailSL)) trailSL = bep0;
        }
      }

      if (trailSL != null) {
        st.trailSL = trailSL;
        if (dir === 1 ? px <= trailSL : px >= trailSL) {
          st.trailHit = true;
          st.exitPrice = trailSL;
        }
      } else if (!h.tp1 && Number.isFinite(sl) && sl > 0 && (dir === 1 ? px <= sl : px >= sl)) {
        h.sl = true;
        st.exitPrice = sl;
        changed = true;
      }
    }

    if (st.trailSL == null) {
      if (h.tp2 && tp1 > 0) st.trailSL = Number(tp1.toFixed(dec));
      else if (h.tp1 && entry > 0) st.trailSL = Number((entry + dir * pip * 2).toFixed(dec));
    }

    localState[it.id] = Object.assign({}, st, { hits: h });

    var refPx = px;
    if (h.tp3 && tp3 > 0) refPx = tp3;
    else if (st.trailHit && st.exitPrice != null) refPx = Number(st.exitPrice);
    else if (h.sl && sl > 0) refPx = sl;
    else if (!refPx || !(refPx > 0)) {
      refPx = h.tp2 && tp2 > 0 ? tp2 : (h.tp1 && tp1 > 0 ? tp1 : entry);
    }
    var pnlPip = (Number.isFinite(entry) && entry > 0 && Number.isFinite(refPx)) ? ((refPx - entry) * dir / pip) : 0;

    return {
      raw: it,
      hits: h,
      trailSL: st.trailSL != null ? Number(st.trailSL) : null,
      trailHit: !!st.trailHit,
      pnlPip: pnlPip,
      hasLivePx: !!(px && px > 0),
      changed: changed
    };
  }

  function ensureSummaryBar() {
    var wrap = document.getElementById('userActivityWrap');
    var strip = document.getElementById('userActivityStrip');
    if (!wrap || !strip) return null;
    var bar = document.getElementById('uaWinrateBar');
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'uaWinrateBar';
      bar.className = 'flex flex-wrap items-center justify-between gap-1.5 bg-[#0a0f1c]/90 border border-gray-800/90 rounded-xl px-2.5 py-1.5 text-[9px] font-mono';
      strip.parentNode.insertBefore(bar, strip);
    }
    return bar;
  }

  function renderProUa() {
    var strip = document.getElementById('userActivityStrip');
    var cnt = document.getElementById('uaCountBadge');
    if (!strip || !uaItems.length) return;

    var evaluated = uaItems.map(evaluateItem);
    var syncUpdates = [];
    var winCnt = 0, loseCnt = 0, runCnt = 0, netPip = 0;
    var userStats = {};

    evaluated.forEach(function (ev) {
      var h = ev.hits;
      var isWin = !!(h.tp1 || h.tp2 || h.tp3 || ev.trailHit);
      var isLose = !isWin && !!(h.sl || ev.raw.status === 'SL HIT');
      var uKey = String(ev.raw.email || 'user').trim().toLowerCase();
      if (!userStats[uKey]) userStats[uKey] = { w: 0, l: 0, r: 0 };
      if (isWin) { winCnt++; userStats[uKey].w++; }
      else if (isLose) { loseCnt++; userStats[uKey].l++; }
      else { runCnt++; userStats[uKey].r++; }
      netPip += Number(ev.pnlPip || 0);
      if (ev.changed) {
        var stLbl = h.tp3 ? 'TP3 HIT' : h.tp2 ? 'TP2 HIT' : h.tp1 ? 'TP1 HIT' : (h.sl ? 'SL HIT' : 'RUNNING');
        syncUpdates.push({ id: ev.raw.id, hits: h, status: stLbl });
      }
    });
    saveLocalState();

    if (syncUpdates.length) {
      try {
        fetch('/api/activity/hit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ updates: syncUpdates })
        }).catch(function () {});
      } catch (_) {}
    }

    var closedTotal = winCnt + loseCnt;
    var winRate = closedTotal > 0 ? Math.round((winCnt / closedTotal) * 100) : 0;

    if (cnt) {
      cnt.textContent = uaItems.length + ' Log · ' + winCnt + ' TP Hit' + (uaOnline != null ? ' · ' + uaOnline + ' online' : '');
    }

    var bar = ensureSummaryBar();
    if (bar) {
      var netCls = netPip >= 0 ? 'text-emerald-400' : 'text-red-400';
      var wrCls = winRate >= 60 ? 'text-emerald-300' : (winRate >= 40 ? 'text-amber-300' : 'text-red-300');
      bar.innerHTML =
        '<div class="flex flex-wrap items-center gap-2">' +
          '<span class="text-emerald-400 font-bold">WIN: ' + winCnt + '</span>' +
          '<span class="text-gray-600">•</span>' +
          '<span class="text-red-400 font-bold">LOSE: ' + loseCnt + '</span>' +
          '<span class="text-gray-600">•</span>' +
          '<span class="text-sky-300 font-bold">RUN: ' + runCnt + '</span>' +
          '<span class="text-gray-600">•</span>' +
          '<span class="' + wrCls + ' font-black">WR: ' + winRate + '%</span>' +
        '</div>' +
        '<div class="flex items-center gap-2">' +
          '<span class="text-[8px] text-gray-400">Spread Buf + Trail Aktif</span>' +
          '<span class="px-1.5 py-0.5 rounded bg-darkbg border border-panelborder font-black ' + netCls + '">PnL: ' + fmtPips(netPip) + '</span>' +
        '</div>';
    }

    var filtered = evaluated.filter(function (ev) {
      var h = ev.hits;
      var hasTp = !!(h.tp1 || h.tp2 || h.tp3 || ev.trailHit || /TP[123] HIT/.test(String(ev.raw.status || '')));
      var isSl = !hasTp && !!(h.sl || ev.raw.status === 'SL HIT');
      if (uaFilter === 'tp') return hasTp;
      if (uaFilter === 'run') return !hasTp && !isSl;
      return true;
    });

    rendering = true;
    try {
      if (!filtered.length) {
        strip.innerHTML = '<div class="text-[10px] font-mono text-gray-500 py-3 px-2">Belum ada aktivitas user pada filter ini.</div>';
        return;
      }

      strip.innerHTML = filtered.map(function (ev) {
        var it = ev.raw;
        var h = ev.hits;
        var dec = decOf(it);
        var isBuy = String(it.signal || '').toUpperCase() === 'BUY';
        var sigCls = isBuy ? 'bg-sky-500/20 text-sky-300 border-sky-500/40' : 'bg-red-500/20 text-red-300 border-red-500/40';
        var initial = String(it.email || 'U').trim().charAt(0).toUpperCase() || 'U';
        var uSt = userStats[String(it.email || 'user').trim().toLowerCase()] || { w: 0, l: 0, r: 0 };
        var uClosed = uSt.w + uSt.l;
        var uWrTxt = uClosed > 0 ? (Math.round((uSt.w / uClosed) * 100) + '% WR') : '-- WR';

        var badgeText = 'RUNNING LIVE', badgeCls = 'bg-sky-500/15 text-sky-300 border border-sky-500/35', cardBorder = 'border-panelborder hover:border-sky-500/40';
        if (h.tp3 || it.status === 'TP3 HIT') {
          badgeText = 'TP3 HIT · MAX'; badgeCls = 'bg-gradient-to-r from-amber-500 to-emerald-500 text-darkbg shadow-[0_0_12px_rgba(16,185,129,0.55)]'; cardBorder = 'border-emerald-400/60';
        } else if (ev.trailHit) {
          badgeText = (h.tp2 ? 'TP2' : 'TP1') + ' · TRAIL LOCKED'; badgeCls = 'bg-emerald-500/25 text-emerald-300 border border-emerald-400/50'; cardBorder = 'border-emerald-500/45';
        } else if (h.tp2 || it.status === 'TP2 HIT') {
          badgeText = 'TP2 HIT · TRAIL'; badgeCls = 'bg-emerald-500 text-darkbg'; cardBorder = 'border-emerald-500/50';
        } else if (h.tp1 || it.status === 'TP1 HIT') {
          badgeText = 'TP1 HIT · BEP'; badgeCls = 'bg-emerald-500/90 text-darkbg'; cardBorder = 'border-emerald-500/45';
        } else if (h.sl || it.status === 'SL HIT') {
          badgeText = 'SL HIT'; badgeCls = 'bg-red-500/20 text-red-400 border border-red-500/40'; cardBorder = 'border-red-500/30 opacity-85';
        }

        var pnlCls = ev.pnlPip > 0 ? 'text-emerald-400 bg-emerald-500/10 border-emerald-500/30'
          : (ev.pnlPip < 0 ? 'text-red-400 bg-red-500/10 border-red-500/30' : 'text-gray-300 bg-darkbg border-panelborder');
        var pnlLabel = (h.tp3 || h.sl || ev.trailHit) ? fmtPips(ev.pnlPip) : ((ev.hasLivePx ? 'Live ' : '') + fmtPips(ev.pnlPip));

        var trailHtml = ev.trailSL != null
          ? '<span class="text-amber-300 font-bold">TRAIL: ' + esc(fmtPx(ev.trailSL, dec)) + '</span>'
          : '<span class="text-red-400 font-bold">SL: ' + esc(fmtPx(it.sl, dec)) + '</span>';

        var tpPill = function (lbl, val, hit) {
          var pCls = hit ? 'bg-emerald-500/25 border-emerald-400 text-emerald-300 shadow-[0_0_8px_rgba(16,185,129,0.3)]' : 'bg-darkbg/80 border-panelborder text-gray-400';
          return '<div class="rounded-lg border px-1.5 py-1 text-center font-mono ' + pCls + '">' +
            '<p class="text-[7px] font-bold leading-none">' + (hit ? '✓ ' : '') + lbl + '</p>' +
            '<p class="text-[9px] font-extrabold mt-0.5">' + esc(fmtPx(val, dec)) + '</p>' +
            '</div>';
        };

        return '<div class="min-w-[280px] sm:min-w-[304px] max-w-[318px] shrink-0 snap-start rounded-xl bg-[#0e1422]/90 border p-2.5 space-y-2 transition-all ' + cardBorder + '">' +
          '<div class="flex items-center justify-between gap-1.5">' +
            '<span class="px-2 py-0.5 rounded-full text-[8px] font-black tracking-wider uppercase ' + badgeCls + '">' + esc(badgeText) + '</span>' +
            '<span class="px-1.5 py-0.5 rounded border text-[8px] font-mono font-black ' + pnlCls + '">' + esc(pnlLabel) + '</span>' +
            '<span class="text-[8px] font-mono text-gray-500">' + esc(relTime(it.createdAt)) + '</span>' +
          '</div>' +
          '<div class="flex items-center justify-between gap-2">' +
            '<div class="flex items-center gap-1.5 min-w-0">' +
              '<span class="w-5 h-5 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white text-[9px] font-black flex items-center justify-center shrink-0">' + esc(initial) + '</span>' +
              '<div class="min-w-0">' +
                '<p class="text-[10px] font-bold text-gray-200 truncate leading-tight">' + esc(it.email || 'user') + '</p>' +
                '<p class="text-[8px] font-mono leading-tight mt-0.5"><span class="text-emerald-400 font-bold">' + uSt.w + 'W</span> <span class="text-gray-600">/</span> <span class="text-red-400 font-bold">' + uSt.l + 'L</span> <span class="text-gray-500">·</span> <span class="text-sky-300 font-bold">' + esc(uWrTxt) + '</span></p>' +
              '</div>' +
            '</div>' +
            '<div class="flex items-center gap-1 shrink-0">' +
              '<span class="text-[9px] font-black text-amber-300 bg-amber-500/10 border border-amber-500/30 px-1.5 py-0.5 rounded">' + esc(it.symbol) + '</span>' +
              '<span class="text-[8px] font-mono text-gray-300 bg-darkbg border border-panelborder px-1.5 py-0.5 rounded">' + esc(it.style) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="flex items-center justify-between gap-1.5 bg-darkbg/70 border border-panelborder/80 rounded-lg px-2 py-1 text-[9px] font-mono">' +
            '<span class="px-1.5 py-0.5 rounded border font-black ' + sigCls + '">' + esc(it.signal) + ' ' + esc(it.orderType || 'LIMIT') + '</span>' +
            '<span class="text-white font-bold">E: ' + esc(fmtPx(it.entry, dec)) + '</span>' +
            trailHtml +
          '</div>' +
          '<div class="grid grid-cols-3 gap-1.5">' +
            tpPill('TP1', it.tp1, !!h.tp1) +
            tpPill('TP2', it.tp2, !!h.tp2) +
            tpPill('TP3', it.tp3, !!h.tp3) +
          '</div>' +
        '</div>';
      }).join('');
    } finally {
      rendering = false;
    }
  }

  var prevFetch = window.fetch;
  window.fetch = function (u, o) {
    var p = prevFetch.apply(this, arguments);
    if (typeof u === 'string' && u.indexOf('/api/activity') === 0 && u.indexOf('/hit') === -1) {
      p.then(function (r) { return r.clone().json(); }).then(function (j) {
        if (j && j.ok && Array.isArray(j.items)) {
          uaItems = j.items;
          if (typeof j.online === 'number') uaOnline = j.online;
          setTimeout(renderProUa, 40);
        }
      }).catch(function () {});
    }
    return p;
  };

  function bindUaPro() {
    var strip = document.getElementById('userActivityStrip');
    if (strip && !strip.__aluProObs) {
      strip.__aluProObs = true;
      var obs = new MutationObserver(function () {
        if (!rendering && uaItems.length) setTimeout(renderProUa, 20);
      });
      obs.observe(strip, { childList: true });
    }
    var origFilter = window.__aluSetUaFilter;
    if (typeof origFilter === 'function' && !origFilter.__aluProWrapped) {
      window.__aluSetUaFilter = function (f) {
        uaFilter = f || 'all';
        origFilter(f);
        setTimeout(renderProUa, 20);
      };
      window.__aluSetUaFilter.__aluProWrapped = true;
    }
  }

  setInterval(function () {
    if (document.hidden) return;
    bindUaPro();
    if (uaItems.length) renderProUa();
  }, 4000);
  window.addEventListener('load', function () { setTimeout(bindUaPro, 600); });

  // Presence: kirim heartbeat tiap 60 dtk saat user login dan tab aktif (dipakai untuk hitung "online").
  function sendPresence() {
    if (document.hidden) return;
    var em = '';
    try { em = localStorage.getItem('alu_user_email') || ''; } catch (_) {}
    if (!em) return;
    fetch('/api/presence', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email: em }) })
      .then(function (r) { return r.json(); })
      .then(function (j) { if (j && typeof j.online === 'number') { uaOnline = j.online; if (uaItems.length) renderProUa(); } })
      .catch(function () {});
  }
  sendPresence();
  setInterval(sendPresence, 60000);
})();

/* ── Thinking Speed Boost ── */
(function () {
  if (window.__aluTypeRafBoost) return;
  window.__aluTypeRafBoost = true;
  var origSetTimeout = window.setTimeout;
  window.setTimeout = function (fn, delay) {
    if (typeof fn === 'function' && typeof requestAnimationFrame === 'function') {
      var nm = fn.name || '';
      if ((nm === 'typeChar' || nm === 'tick' || nm === 'nextStep') && Number(delay) <= 1500) {
        return requestAnimationFrame(function () { fn(); });
      }
    }
    return origSetTimeout.apply(window, arguments);
  };
})();
