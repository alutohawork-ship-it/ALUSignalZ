// public/market-middleware.js — Bitquote Keyless v22 (Compatible with middleware.js v16, Anti-Gap & Vault Cache)
(function () {
  if (window.__ALU_FEED_LOCK__) return;
  window.__ALU_FEED_LOCK__ = 'bitquote-v22';
  window.__MARKET_MW_INIT__ = true;
  window.__WS_SYNC_INIT__ = true;

  // Tutup paksa socket FXOpen lama jika sempat terbuka
  try {
    if (window.ws && typeof window.ws.close === 'function') {
      window.ws.onclose = null;
      window.ws.onerror = null;
      window.ws.close();
      window.ws = null;
    }
    if (window.socket && typeof window.socket.close === 'function') {
      window.socket.close();
      window.socket = null;
    }
  } catch {}

  const FEED_CONFIG = {
    disableFxOpen: true,
    activeProvider: 'bitquote',
    requiresApiKey: false,
    allowKeylessPublic: true,
    providerLabel: 'BITQUOTE LIVE',
    pollIntervalMs: 1800,
    vaultStorageKey: 'alu_candle_vault_v22',
    maxVaultBars: 250,
  };

  const TF_SECONDS = {
    '1m': 60, M1: 60,
    '3m': 180, M3: 180,
    '5m': 300, M5: 300,
    '15m': 900, M15: 900,
    '30m': 1800, M30: 1800,
    '1h': 3600, H1: 3600,
    '4h': 14400, H4: 14400,
    '1d': 86400, D1: 86400,
  };

  function getTfSec(iv) {
    return TF_SECONDS[iv] || TF_SECONDS[String(iv || '').toUpperCase()] || 60;
  }

  function toUnixSec(rawT) {
    const n = Number(rawT);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return n > 1e12 ? Math.floor(n / 1000) : Math.floor(n);
  }

  function snapBucketSec(rawT, iv) {
    const sec = toUnixSec(rawT);
    const step = getTfSec(iv);
    return sec > 0 ? Math.floor(sec / step) * step : 0;
  }

  // =========================================================================
  // 1. MASTER PAIR LISTING (MERGE NON-DESTRUKTIF DENGAN markets-fix.js)
  // =========================================================================
  const DEFAULT_PAIR_LISTING = [
    { symbol: 'XAUUSD', providerSymbol: 'XAUUSD', label: 'Gold / USD', category: 'Metals', aliases: ['XAUUSD', 'GOLD', 'XAU'], min: 100, max: 50000, pip: 0.1, tv: 'OANDA:XAUUSD', h24: false },
    { symbol: 'XAGUSD', providerSymbol: 'XAGUSD', label: 'Silver / USD', category: 'Metals', aliases: ['XAGUSD', 'SILVER', 'XAG'], min: 5, max: 500, pip: 0.01, tv: 'OANDA:XAGUSD', h24: false },
    { symbol: 'BTCUSD', providerSymbol: 'BTCUSDT', label: 'Bitcoin / USD', category: 'Crypto', aliases: ['BTCUSD', 'BTCUSDT', 'BTC'], min: 1000, max: 2000000, pip: 1, tv: 'BITSTAMP:BTCUSD', h24: true, binance: 'BTCUSDT' },
    { symbol: 'ETHUSD', providerSymbol: 'ETHUSDT', label: 'Ethereum / USD', category: 'Crypto', aliases: ['ETHUSD', 'ETHUSDT', 'ETH'], min: 50, max: 100000, pip: 0.1, tv: 'BITSTAMP:ETHUSD', h24: true, binance: 'ETHUSDT' },
    { symbol: 'SOLUSD', providerSymbol: 'SOLUSDT', label: 'Solana / USD', category: 'Crypto', aliases: ['SOLUSD', 'SOLUSDT', 'SOL'], min: 1, max: 10000, pip: 0.01, tv: 'BINANCE:SOLUSDT', h24: true, binance: 'SOLUSDT' },
    { symbol: 'EURUSD', providerSymbol: 'EURUSD', label: 'Euro / USD', category: 'Forex', aliases: ['EURUSD'], min: 0.3, max: 5, pip: 0.0001, tv: 'OANDA:EURUSD', h24: false },
    { symbol: 'GBPUSD', providerSymbol: 'GBPUSD', label: 'British Pound / USD', category: 'Forex', aliases: ['GBPUSD'], min: 0.3, max: 5, pip: 0.0001, tv: 'OANDA:GBPUSD', h24: false },
    { symbol: 'USDJPY', providerSymbol: 'USDJPY', label: 'USD / Japanese Yen', category: 'Forex', aliases: ['USDJPY'], min: 50, max: 500, pip: 0.01, tv: 'OANDA:USDJPY', h24: false },
    { symbol: 'GBPJPY', providerSymbol: 'GBPJPY', label: 'British Pound / JPY', category: 'Forex', aliases: ['GBPJPY'], min: 50, max: 500, pip: 0.01, tv: 'OANDA:GBPJPY', h24: false },
    { symbol: 'AUDUSD', providerSymbol: 'AUDUSD', label: 'Australian Dollar / USD', category: 'Forex', aliases: ['AUDUSD'], min: 0.2, max: 5, pip: 0.0001, tv: 'OANDA:AUDUSD', h24: false },
    { symbol: 'USDCAD', providerSymbol: 'USDCAD', label: 'USD / Canadian Dollar', category: 'Forex', aliases: ['USDCAD'], min: 0.3, max: 5, pip: 0.0001, tv: 'OANDA:USDCAD', h24: false },
    { symbol: 'USDCHF', providerSymbol: 'USDCHF', label: 'USD / Swiss Franc', category: 'Forex', aliases: ['USDCHF'], min: 0.3, max: 5, pip: 0.0001, tv: 'OANDA:USDCHF', h24: false },
    { symbol: 'EURJPY', providerSymbol: 'EURJPY', label: 'Euro / Japanese Yen', category: 'Forex', aliases: ['EURJPY'], min: 50, max: 500, pip: 0.01, tv: 'OANDA:EURJPY', h24: false },
    { symbol: 'US30', providerSymbol: 'US30', label: 'Dow Jones 30', category: 'Indices', aliases: ['US30', 'DJI', 'DJ30'], min: 5000, max: 200000, pip: 1, tv: 'TVC:DJI', h24: false },
    { symbol: 'NAS100', providerSymbol: 'NAS100', label: 'Nasdaq 100', category: 'Indices', aliases: ['NAS100', 'USTEC', 'NDX'], min: 1000, max: 100000, pip: 0.5, tv: 'NASDAQ:NDX', h24: false },
  ];

  const STORAGE_WATCHLIST_KEY = 'alu_active_pair_listing_v22';
  let pairCatalog = DEFAULT_PAIR_LISTING.slice();

  function loadActiveSymbols() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_WATCHLIST_KEY) || 'null');
      if (Array.isArray(saved) && saved.length) return saved;
    } catch {}
    return ['XAUUSD', 'BTCUSD', 'ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
  }

  let activeSymbols = loadActiveSymbols();

  function getProviderSymbol(sym) {
    const upper = String(sym || '').toUpperCase().trim();
    const found = pairCatalog.find(p => p.symbol === upper || (p.aliases || []).includes(upper));
    return found ? (found.providerSymbol || found.symbol) : upper;
  }

  function normalizeIncomingSymbol(rawSym) {
    const upper = String(rawSym || '').toUpperCase().trim();
    const found = pairCatalog.find(
      p => p.symbol === upper || p.providerSymbol === upper || (p.aliases || []).includes(upper)
    );
    return found ? found.symbol : upper;
  }

  function registerPairToGlobal(item) {
    const sym = String(item.symbol || '').toUpperCase().trim();
    if (!sym) return;
    if (typeof MARKETS === 'object' && MARKETS) {
      const prev = MARKETS[sym] || {};
      MARKETS[sym] = Object.assign({}, prev, {
        aliases: Array.from(new Set([...(prev.aliases || []), ...(item.aliases || [sym])])),
        min: item.min ?? prev.min ?? 0.0001,
        max: Math.max(Number(item.max || 0), Number(prev.max || 0)) || 5000000,
        pip: item.pip ?? prev.pip ?? 0.01,
        tv: item.tv || prev.tv || sym,
        h24: Boolean(item.h24 ?? prev.h24),
        category: item.category || prev.category || 'Other',
        label: item.label || prev.label || sym,
        providerSymbol: item.providerSymbol || sym,
      });
    }
    if (Array.isArray(KEYS) && !KEYS.includes(sym)) KEYS.push(sym);
    if (typeof ALIAS_MAP !== 'undefined' && typeof norm === 'function') {
      (item.aliases || [sym]).forEach(a => ALIAS_MAP.set(norm(a), sym));
      if (item.providerSymbol) ALIAS_MAP.set(norm(item.providerSymbol), sym);
    }
    if (typeof BIN_SYM === 'object' && BIN_SYM && item.binance) {
      BIN_SYM[sym] = item.binance;
    }
  }

  function syncAllPairsToRegistry() {
    pairCatalog.forEach(registerPairToGlobal);
  }
  syncAllPairsToRegistry();

  // =========================================================================
  // 2. VAULT CACHE & ANTI-GAP STITCHING (STABIL KELUAR-MASUK BROWSER)
  // =========================================================================
  function readVault() {
    try {
      return JSON.parse(localStorage.getItem(FEED_CONFIG.vaultStorageKey) || '{}') || {};
    } catch {
      return {};
    }
  }

  function writeVault(vault) {
    try {
      localStorage.setItem(FEED_CONFIG.vaultStorageKey, JSON.stringify(vault));
    } catch {
      try {
        localStorage.removeItem(FEED_CONFIG.vaultStorageKey);
        localStorage.setItem(FEED_CONFIG.vaultStorageKey, JSON.stringify(vault));
      } catch {}
    }
  }

  function saveSeriesToVault(sym, iv, rows) {
    if (!Array.isArray(rows) || rows.length < 5) return;
    const vault = readVault();
    vault[`${sym}:${iv}`] = { savedAt: Date.now(), rows: rows.slice(-FEED_CONFIG.maxVaultBars) };
    writeVault(vault);
  }

  function loadSeriesFromVault(sym, iv) {
    const vault = readVault();
    const entry = vault[`${sym}:${iv}`];
    return entry && Array.isArray(entry.rows) && entry.rows.length >= 5 ? entry : null;
  }

  function normalizeRow(r, iv) {
    const rawT = r.time ?? r.t ?? r.timestamp ?? r.openTime ?? r[0];
    const t = snapBucketSec(rawT, iv);
    const o = Number(r.open ?? r.o ?? r[1]);
    const h = Number(r.high ?? r.h ?? r[2]);
    const l = Number(r.low ?? r.l ?? r[3]);
    const c = Number(r.close ?? r.c ?? r[4]);
    const v = Number(r.volume ?? r.v ?? r[5] ?? 0);
    if (!t || !Number.isFinite(o) || !Number.isFinite(h) || !Number.isFinite(l) || !Number.isFinite(c)) return null;
    return {
      time: t, t,
      open: o, o,
      high: Math.max(o, h, l, c), h: Math.max(o, h, l, c),
      low: Math.min(o, h, l, c), l: Math.min(o, h, l, c),
      close: c, c,
      volume: Number.isFinite(v) ? v : 0, v: Number.isFinite(v) ? v : 0,
    };
  }

  function mergeAndStitchCandles(existingRows, incomingRows, iv) {
    const step = getTfSec(iv);
    const map = new Map();
    (existingRows || []).forEach(r => {
      const nr = normalizeRow(r, iv);
      if (nr) map.set(nr.time, nr);
    });
    (incomingRows || []).forEach(r => {
      const nr = normalizeRow(r, iv);
      if (!nr) return;
      const prev = map.get(nr.time);
      if (prev && nr.time === Math.max(...map.keys())) {
        nr.high = nr.h = Math.max(nr.high, prev.high);
        nr.low = nr.l = Math.min(nr.low, prev.low);
      }
      map.set(nr.time, nr);
    });

    const sorted = Array.from(map.values()).sort((a, b) => a.time - b.time);
    if (sorted.length < 2) return sorted;

    const stitched = [sorted[0]];
    for (let i = 1; i < sorted.length; i++) {
      const prev = stitched[stitched.length - 1];
      const curr = sorted[i];
      const diffBars = Math.round((curr.time - prev.time) / step);
      if (diffBars > 1 && diffBars <= 12) {
        for (let b = 1; b < diffBars; b++) {
          const fillT = prev.time + b * step;
          const px = prev.close;
          stitched.push({ time: fillT, t: fillT, open: px, o: px, high: px, h: px, low: px, l: px, close: px, c: px, volume: 0, v: 0 });
        }
      }
      stitched.push(curr);
    }
    return stitched.slice(-600);
  }

  function triggerChartRedraw() {
    try {
      if (typeof draw === 'function') draw();
      if (typeof renderChart === 'function') renderChart();
      if (typeof window.luxRefreshChart === 'function') window.luxRefreshChart();
    } catch {}
  }

  function hydrateAllCachedSeries() {
    if (typeof ser !== 'function') return;
    ['1m', '5m', '15m', '30m', '1h', '4h'].forEach(sym => {
      activeSymbols.forEach(sKey => {
        const cached = loadSeriesFromVault(sKey, sym);
        if (cached && cached.rows.length >= 10) {
          const s = ser(sKey, sym);
          if (!s.rows || s.rows.length < 10) {
            s.rows = cached.rows;
            s.at = 0;
            s.ver = (s.ver || 0) + 1;
            s.srcName = 'Bitquote (Cache)';
          }
        }
      });
    });
  }

  // =========================================================================
  // 3. API CALLER & ANTI-FLICKER BADGE
  // =========================================================================
  let lastBadgeKey = '';
  function setStableBadge(text, color) {
    const key = `${text}|${color}`;
    if (key === lastBadgeKey) return;
    lastBadgeKey = key;
    if (typeof wsBadge === 'function') wsBadge(text, color);
  }

  function getEmail() {
    return (localStorage.getItem(typeof K !== 'undefined' ? K.email : 'alu_user_email') || '').trim().toLowerCase();
  }

  async function callCandlesApi(payload) {
    const email = getEmail();
    const isPublic = ['live', 'candles', 'symbols', 'news', 'calendar'].includes(payload.mode);
    if (!email && !(FEED_CONFIG.allowKeylessPublic && isPublic)) {
      return { ok: false, status: 401, data: { error: 'Belum login' } };
    }

    const body = Object.assign(
      {
        email: email || 'public@keyless.local',
        value: email || 'public@keyless.local',
        provider: FEED_CONFIG.activeProvider,
        requiresApiKey: false,
        keyless: true,
        excludeProviders: ['fxopen'],
      },
      payload
    );

    if (typeof post === 'function') return post('/api/candles', body);
    try {
      const res = await fetch('/api/candles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, data };
    } catch {
      return { ok: false, status: 0, network: true, data: { error: 'Koneksi terputus' } };
    }
  }

  // =========================================================================
  // 4. GAP GUARD & LIVE POLLER BITQUOTE KEYLESS
  // =========================================================================
  let isResumingBackfill = false;
  let livePollTimer = null;
  let livePollInflight = false;
  let hiddenAt = 0;
  const backfillCooldown = new Map();

  function getActiveTf() {
    return (typeof tf !== 'undefined' && tf) || (typeof interval !== 'undefined' && interval) || '1m';
  }

  function hasUnfilledGap(sym, iv) {
    if (typeof ser !== 'function') return false;
    const s = ser(sym, iv);
    if (!s || !Array.isArray(s.rows) || !s.rows.length) return true;
    const lastBar = s.rows[s.rows.length - 1];
    const lastSec = toUnixSec(lastBar.time ?? lastBar.t);
    const nowBucket = snapBucketSec(Date.now(), iv);
    return nowBucket - lastSec > getTfSec(iv);
  }

  function triggerSafeBackfill(sym, iv) {
    const key = `${sym}:${iv}`;
    if (Date.now() - (backfillCooldown.get(key) || 0) < 4000) return;
    backfillCooldown.set(key, Date.now());
    bitquoteFetchSeries(sym, iv, true).then(() => triggerChartRedraw());
  }

  function wrapQuoteHandler() {
    if (typeof window.onQuote === 'function' && !window.onQuote.__v22Wrapped) {
      const origOnQuote = window.onQuote;
      const wrapped = function (q) {
        if (!q || !q.symbol) return;
        const sym = normalizeIncomingSymbol(q.symbol);
        const curMarket = typeof market !== 'undefined' ? market : 'XAUUSD';
        const curIv = getActiveTf();

        if (sym === curMarket && (isResumingBackfill || hasUnfilledGap(sym, curIv))) {
          triggerSafeBackfill(sym, curIv);
          if (typeof lastPx === 'object' && lastPx) {
            const px = Number(q.price ?? q.bid ?? q.ask);
            if (Number.isFinite(px) && px > 0) lastPx[sym] = px;
          }
          return;
        }

        const res = origOnQuote.call(this, Object.assign({}, q, { symbol: sym }));
        if (typeof ser === 'function' && sym === curMarket) {
          const s = ser(sym, curIv);
          if (s && Array.isArray(s.rows) && s.rows.length >= 10) {
            saveSeriesToVault(sym, curIv, s.rows);
          }
        }
        return res;
      };
      wrapped.__v22Wrapped = true;
      window.onQuote = wrapped;
    }
  }

  function stopLiveEngine() {
    if (livePollTimer) {
      clearInterval(livePollTimer);
      livePollTimer = null;
    }
  }

  async function pollBitquoteLive() {
    if (livePollInflight || isResumingBackfill) return;
    if (!getEmail() && !FEED_CONFIG.allowKeylessPublic) return;

    wrapQuoteHandler();
    livePollInflight = true;
    try {
      const r = await callCandlesApi({
        mode: 'live',
        symbols: activeSymbols,
        providerSymbols: activeSymbols.map(getProviderSymbol),
      });

      if (r.ok && r.data && r.data.ok && Array.isArray(r.data.quotes)) {
        r.data.quotes.forEach(q => {
          if (String(q.source || '').toLowerCase().includes('fxopen')) return;
          const sym = normalizeIncomingSymbol(q.symbol);
          const px = Number(q.price ?? q.bid ?? q.ask ?? q.last);
          if (sym && Number.isFinite(px) && px > 0 && typeof window.onQuote === 'function') {
            window.onQuote({ symbol: sym, bid: q.bid ?? px, ask: q.ask ?? px, price: px });
          }
        });
        setStableBadge(FEED_CONFIG.providerLabel, r.data.stale ? 'yellow' : 'green');
      } else if (r.status === 401 || r.status === 403) {
        setStableBadge('AKSES HABIS', 'red');
      }
    } finally {
      livePollInflight = false;
    }
  }

  function startLivePoller() {
    stopLiveEngine();
    pollBitquoteLive();
    livePollTimer = setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      pollBitquoteLive();
    }, FEED_CONFIG.pollIntervalMs);
  }

  async function handleBrowserResume() {
    const awayMs = hiddenAt ? Date.now() - hiddenAt : 10000;
    hiddenAt = 0;
    const curMarket = typeof market !== 'undefined' ? market : 'XAUUSD';
    const curIv = getActiveTf();

    if (awayMs >= 2000 || hasUnfilledGap(curMarket, curIv)) {
      isResumingBackfill = true;
      setStableBadge('SYNC CANDLE...', 'yellow');
      try {
        await bitquoteFetchSeries(curMarket, curIv, true);
        triggerChartRedraw();
      } finally {
        isResumingBackfill = false;
      }
    }

    if (!livePollTimer) startLivePoller();
    else pollBitquoteLive();
  }

  const SOURCE_LABELS = {
    bitquote: 'Bitquote',
    biquote: 'Bitquote',
    'bitquote-public': 'Bitquote Public',
    binance: 'Binance Public',
    'binance-fallback': 'Binance Public',
    'tickerlayer-fallback': 'TickerLayer',
    'yahoo-fallback': 'Yahoo Finance',
    cache: 'Bitquote (Cache)',
  };

  function bitquoteFetchSeries(k, iv, force) {
    if (k === 'VISION' || typeof ser !== 'function') return Promise.resolve();
    const s = ser(k, iv);
    if (s.p) return s.p;

    const effectiveForce = Boolean(force || hasUnfilledGap(k, iv));
    const now = Date.now();
    const ttl = (typeof CANDLE_TTL !== 'undefined' ? CANDLE_TTL[iv] : 60000) * (k === market ? 1 : 3);
    if (!effectiveForce && s.at && now - s.at < ttl) return Promise.resolve();
    if (!effectiveForce && now < s.retryAt) return Promise.resolve();
    if (!getEmail() && !FEED_CONFIG.allowKeylessPublic) return Promise.resolve();

    s.p = (async () => {
      const limit = iv === '1m'
        ? (typeof CANDLE_LIMIT_1M !== 'undefined' ? CANDLE_LIMIT_1M : 1000)
        : (typeof CANDLE_LIMIT !== 'undefined' ? CANDLE_LIMIT : 300);

      const r = await callCandlesApi({
        mode: 'candles',
        allowAnySymbol: true,
        symbol: k,
        providerSymbol: getProviderSymbol(k),
        interval: iv,
        limit,
      });

      const incoming = typeof parseCandles === 'function' ? parseCandles(r) : [];
      if (incoming.length >= 10) {
        const merged = mergeAndStitchCandles(s.rows, incoming, iv);
        s.rows = merged;
        s.at = Date.now();
        s.ver = (s.ver || 0) + 1;
        s.err = '';
        s.errLog = '';
        s.retryAt = 0;
        const rawSrc = String(r.data?.source || '').toLowerCase();
        s.srcName = rawSrc.includes('fxopen') ? 'Bitquote' : (SOURCE_LABELS[rawSrc] || r.data?.source || 'Bitquote');
        saveSeriesToVault(k, iv, merged);
      } else {
        s.retryAt = Date.now() + 15000;
        if (typeof fetchExt === 'function') await fetchExt(k, iv);
      }
    })().finally(() => {
      s.p = null;
    });

    return s.p;
  }

  function bitquoteSrcOf(k, iv) {
    if (k === 'VISION') return 'Vision AI';
    if (typeof ser !== 'function') return 'Bitquote';
    const s = ser(k, iv);
    if (s.rows && s.rows.length >= 10) return s.srcName || 'Bitquote';
    if (s.ext && s.ext.length) return 'Public ' + (s.extSym || '');
    return 'Bitquote';
  }

  const bitquoteConnect = async function () {
    stopLiveEngine();
    syncAllPairsToRegistry();
    wrapQuoteHandler();
    hydrateAllCachedSeries();
    if (!getEmail() && !FEED_CONFIG.allowKeylessPublic) {
      setStableBadge('LOGIN DULU', 'gray');
      return;
    }
    setStableBadge('BITQUOTE...', 'yellow');
    await handleBrowserResume();
  };

  function enforceFeedOwnership() {
    window.connect = bitquoteConnect;
    window.openSocket = bitquoteConnect;
    window.watchdog = function () {
      if (!livePollTimer && (getEmail() || FEED_CONFIG.allowKeylessPublic)) startLivePoller();
    };
    window.fetchSeries = bitquoteFetchSeries;
    window.srcOf = bitquoteSrcOf;
  }
  enforceFeedOwnership();

  // =========================================================================
  // 5. PUBLIC API UNTUK UI, PAIR LISTING, & CHART-Z
  // =========================================================================
  window.AluMiddleware = {
    getConfig: () => Object.assign({}, FEED_CONFIG),
    forceResyncChart: () => handleBrowserResume(),
    clearCandleVault: () => {
      try { localStorage.removeItem(FEED_CONFIG.vaultStorageKey); } catch {}
    },
    getPairListing: () => pairCatalog.slice(),
    getPairListingByCategory: () =>
      pairCatalog.reduce((acc, item) => {
        const cat = item.category || 'Other';
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(item);
        return acc;
      }, {}),
    getTrackedPairs: () => activeSymbols.slice(),
    setTrackedPairs: symbols => {
      const clean = Array.from(new Set((symbols || []).map(s => String(s).toUpperCase().trim()).filter(Boolean)));
      if (!clean.length) return activeSymbols;
      activeSymbols = clean;
      try { localStorage.setItem(STORAGE_WATCHLIST_KEY, JSON.stringify(activeSymbols)); } catch {}
      pollBitquoteLive();
      return activeSymbols;
    },
    addPairToListing: item => {
      const sym = String(item.symbol || '').toUpperCase().trim();
      if (!sym) return null;
      const exists = pairCatalog.findIndex(p => p.symbol === sym);
      const normalized = Object.assign(
        { category: 'Custom', aliases: [sym], providerSymbol: sym, pip: 0.01, min: 0.0001, max: 5000000, h24: false },
        item,
        { symbol: sym }
      );
      if (exists >= 0) pairCatalog[exists] = normalized;
      else pairCatalog.push(normalized);
      registerPairToGlobal(normalized);
      return normalized;
    },
    getLiveQuotes: (symbols = activeSymbols) =>
      callCandlesApi({ mode: 'live', symbols, providerSymbols: symbols.map(getProviderSymbol) }),
    getCandles: (symbol, interval = '15m', limit = 300) =>
      callCandlesApi({
        mode: 'candles',
        allowAnySymbol: true,
        symbol,
        providerSymbol: getProviderSymbol(symbol),
        interval,
        limit,
      }),
    getSymbols: () => callCandlesApi({ mode: 'symbols' }),
    getDrawings: () => callCandlesApi({ mode: 'drawings-get' }),
    saveDrawings: bySymbol => callCandlesApi({ mode: 'drawings-save', bySymbol }),
    getNews: (source = '', limit = 20) => callCandlesApi({ mode: 'news', source, limit }),
    getCalendar: (opts = {}) => callCandlesApi(Object.assign({ mode: 'calendar' }, opts)),
  };

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (document.visibilityState === 'visible') handleBrowserResume();
  });

  window.addEventListener('pageshow', ev => {
    if (ev.persisted) handleBrowserResume();
  });

  window.addEventListener('online', () => handleBrowserResume());

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      enforceFeedOwnership();
      bitquoteConnect();
    });
  } else {
    enforceFeedOwnership();
    bitquoteConnect();
  }
})();
