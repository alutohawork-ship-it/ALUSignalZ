// bitquote-feed-fix.js — v3: Clean Bitquote Keyless, Anti-Squish Candles, SMC Sync & No Text Overlap
(function () {
  if (window.__BITQUOTE_FEED_V3__) return;
  window.__BITQUOTE_FEED_V3__ = true;
  window.__BITQUOTE_FEED_FIX_INIT__ = true;

  // 1. Hapus cache lama yang tercampur beda sesi harga (3624 vs 3664)
  ['alu_candle_vault_bq_v1', 'alu_candle_vault_bq_v2', 'alu_candle_vault_v21', 'alu_candle_vault_v22'].forEach(k => {
    try { localStorage.removeItem(k); } catch {}
  });

  // 2. Tutup paksa socket FXOpen lama jika sempat terbuka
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
    vaultStorageKey: 'alu_candle_vault_bq_v3',
    maxVaultBars: 220,
    maxVaultAgeMs: 15 * 60 * 1000, // Cache maksimal 15 menit agar tidak mencampur sesi lama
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

  function normalizeTf(rawTf) {
    const s = String(rawTf || '').trim();
    const u = s.toUpperCase();
    if (u === 'M1' || s === '1m') return '1m';
    if (u === 'M5' || s === '5m') return '5m';
    if (u === 'M15' || s === '15m') return '15m';
    if (u === 'M30' || s === '30m') return '30m';
    if (u === 'H1' || s === '1h' || s === '1H') return '1h';
    if (u === 'H4' || s === '4h' || s === '4H') return '4h';
    if (u === 'D1' || s === '1d' || s === '1D') return '1d';
    return s || '1m';
  }

  function getTfSec(iv) {
    const norm = normalizeTf(iv);
    return TF_SECONDS[norm] || TF_SECONDS[String(iv || '').toUpperCase()] || 60;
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
  // 3. 8 PAIR RESMI (SELARAS DENGAN markets-fix.js & chart-markets-fix.js)
  // =========================================================================
  const PAIR_LISTING = [
    { symbol: 'XAUUSD', providerSymbol: 'XAUUSD', label: 'Gold / USD', category: 'Metals', aliases: ['XAUUSD', 'GOLD', 'XAU'], min: 100, max: 50000, pip: 0.1, tv: 'OANDA:XAUUSD', h24: false },
    { symbol: 'BTCUSD', providerSymbol: 'BTCUSDT', label: 'Bitcoin / USD', category: 'Crypto', aliases: ['BTCUSD', 'BTCUSDT', 'BTC'], min: 1000, max: 2000000, pip: 1, tv: 'BITSTAMP:BTCUSD', h24: true, binance: 'BTCUSDT' },
    { symbol: 'ETHUSD', providerSymbol: 'ETHUSDT', label: 'Ethereum / USD', category: 'Crypto', aliases: ['ETHUSD', 'ETHUSDT', 'ETH'], min: 50, max: 100000, pip: 0.1, tv: 'BITSTAMP:ETHUSD', h24: true, binance: 'ETHUSDT' },
    { symbol: 'GBPJPY', providerSymbol: 'GBPJPY', label: 'British Pound / JPY', category: 'Forex', aliases: ['GBPJPY'], min: 50, max: 500, pip: 0.01, tv: 'OANDA:GBPJPY', h24: false },
    { symbol: 'USDJPY', providerSymbol: 'USDJPY', label: 'USD / Japanese Yen', category: 'Forex', aliases: ['USDJPY'], min: 50, max: 500, pip: 0.01, tv: 'OANDA:USDJPY', h24: false },
    { symbol: 'EURUSD', providerSymbol: 'EURUSD', label: 'Euro / USD', category: 'Forex', aliases: ['EURUSD'], min: 0.3, max: 5, pip: 0.0001, tv: 'OANDA:EURUSD', h24: false },
    { symbol: 'XAGUSD', providerSymbol: 'XAGUSD', label: 'Silver / USD', category: 'Metals', aliases: ['XAGUSD', 'SILVER', 'XAG'], min: 5, max: 500, pip: 0.01, tv: 'OANDA:XAGUSD', h24: false },
    { symbol: 'GBPUSD', providerSymbol: 'GBPUSD', label: 'British Pound / USD', category: 'Forex', aliases: ['GBPUSD'], min: 0.3, max: 5, pip: 0.0001, tv: 'OANDA:GBPUSD', h24: false },
  ];

  const VALID_SYMBOLS = new Set(PAIR_LISTING.map(p => p.symbol));
  const activeSymbols = PAIR_LISTING.map(p => p.symbol);

  function getProviderSymbol(sym) {
    const upper = String(sym || '').toUpperCase().trim();
    const found = PAIR_LISTING.find(p => p.symbol === upper || (p.aliases || []).includes(upper));
    return found ? (found.providerSymbol || found.symbol) : upper;
  }

  function normalizeIncomingSymbol(rawSym) {
    const upper = String(rawSym || '').toUpperCase().trim();
    const found = PAIR_LISTING.find(
      p => p.symbol === upper || p.providerSymbol === upper || (p.aliases || []).includes(upper)
    );
    return found ? found.symbol : '';
  }

  function ensurePairMetadata(item) {
    const sym = item.symbol;
    if (typeof MARKETS === 'object' && MARKETS) {
      const prev = MARKETS[sym] || {};
      MARKETS[sym] = Object.assign({}, prev, {
        aliases: Array.from(new Set([...(Array.isArray(prev.aliases) ? prev.aliases : []), ...(item.aliases || [sym])])),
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
    if (typeof ALIAS_MAP !== 'undefined' && typeof norm === 'function') {
      (item.aliases || [sym]).forEach(a => ALIAS_MAP.set(norm(a), sym));
      if (item.providerSymbol) ALIAS_MAP.set(norm(item.providerSymbol), sym);
    }
    if (typeof BIN_SYM === 'object' && BIN_SYM && item.binance) {
      BIN_SYM[sym] = item.binance;
    }
  }

  function syncAllPairsToRegistry() {
    PAIR_LISTING.forEach(ensurePairMetadata);
    if (Array.isArray(KEYS) && typeof MARKETS === 'object' && MARKETS) {
      for (let i = KEYS.length - 1; i >= 0; i--) {
        const k = KEYS[i];
        if (!MARKETS[k] || !Array.isArray(MARKETS[k].aliases)) KEYS.splice(i, 1);
      }
      PAIR_LISTING.forEach(p => {
        if (!KEYS.includes(p.symbol) && MARKETS[p.symbol]) KEYS.push(p.symbol);
      });
    }
  }
  syncAllPairsToRegistry();

  // =========================================================================
  // 4. CLEAN CANDLE SANITIZER (TANPA TITIK DATAR & TANPA OUTLIER PENGEPENG Y-AXIS)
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
    if (!Array.isArray(rows) || rows.length < 10) return;
    const vault = readVault();
    vault[`${sym}:${iv}`] = { savedAt: Date.now(), rows: rows.slice(-FEED_CONFIG.maxVaultBars) };
    writeVault(vault);
  }

  function loadSeriesFromVault(sym, iv) {
    const vault = readVault();
    const entry = vault[`${sym}:${iv}`];
    if (!entry || !Array.isArray(entry.rows) || entry.rows.length < 10) return null;
    if (Date.now() - Number(entry.savedAt || 0) > FEED_CONFIG.maxVaultAgeMs) return null;
    return entry;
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
    if (o <= 0 || h <= 0 || l <= 0 || c <= 0) return null;
    return {
      time: t, t,
      open: o, o,
      high: Math.max(o, h, l, c), h: Math.max(o, h, l, c),
      low: Math.min(o, h, l, c), l: Math.min(o, h, l, c),
      close: c, c,
      volume: Number.isFinite(v) ? v : 0, v: Number.isFinite(v) ? v : 0,
    };
  }

  // Bersihkan & urutkan data candle tanpa menyisipkan bar datar palsu (O=H=L=C)
  function sanitizeServerCandles(incomingRows, iv) {
    const map = new Map();
    (incomingRows || []).forEach(r => {
      const nr = normalizeRow(r, iv);
      if (nr) map.set(nr.time, nr);
    });

    const sorted = Array.from(map.values()).sort((a, b) => a.time - b.time);
    if (sorted.length < 5) return sorted;

    // Hitung median close dari 40 bar terakhir untuk membuang bar nyasar beda sesi (misal 3624 vs 3664)
    const sample = sorted.slice(-40).map(b => b.close).sort((a, b) => a - b);
    const median = sample[Math.floor(sample.length / 2)];
    const maxDev = median * 0.025; // Toleransi maksimal 2.5% dari harga terkini

    const filtered = sorted.filter(b => Math.abs(b.close - median) <= maxDev);
    const clean = (filtered.length >= 10 ? filtered : sorted).slice(-350);

    // Rapikan sambungan open antar candle yang berurutan agar body rapi
    const step = getTfSec(iv);
    for (let i = 1; i < clean.length; i++) {
      const prev = clean[i - 1];
      const curr = clean[i];
      if (curr.time - prev.time === step && curr.open === curr.close && curr.high === curr.low) {
        curr.open = curr.o = prev.close;
        curr.high = curr.h = Math.max(curr.open, curr.close, curr.high);
        curr.low = curr.l = Math.min(curr.open, curr.close, curr.low);
      }
    }
    return clean;
  }

  // =========================================================================
  // 5. PERBAIKAN OVERLAP TEKS CANVAS ('BiLIVE3,664.20') & REDRAW ALL CHARTS
  // =========================================================================
  function patchCanvasTextOverlap() {
    if (CanvasRenderingContext2D.prototype.__bqTextPatched) return;
    const origFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      const str = String(text ?? '');
      // Cegah badge 'LIVE · 3,664.20' menimpa tulisan 'SMC · XAUUSD ... Bitquote' di kiri atas canvas
      if (/^LIVE\s*[·•]\s*[\d.,]+/i.test(str) && y < 28 && x > 40 && x < 280 && this.canvas) {
        this.save();
        this.textAlign = 'right';
        origFillText.call(this, str, this.canvas.width - 10, y);
        this.restore();
        return;
      }
      return maxWidth !== undefined
        ? origFillText.call(this, text, x, y, maxWidth)
        : origFillText.call(this, text, x, y);
    };
    CanvasRenderingContext2D.prototype.__bqTextPatched = true;
  }
  patchCanvasTextOverlap();

  function triggerAllChartsRedraw() {
    try {
      if (typeof draw === 'function') draw();
      if (typeof drawLiveMap === 'function') drawLiveMap();
      if (typeof renderLiveMap === 'function') renderLiveMap();
      if (typeof drawSmc === 'function') drawSmc();
      if (typeof renderSmc === 'function') renderSmc();
      if (typeof renderChart === 'function') renderChart();
      if (typeof window.luxRefreshChart === 'function') window.luxRefreshChart();
    } catch {}
  }

  // Sinkronisasi klik tombol timeframe pada Live Map & SMC Card (1m, 5m, 15m, 1H, 4H)
  function bindTimeframeSyncButtons() {
    if (document.__bqTfSyncBound) return;
    document.__bqTfSyncBound = true;

    document.addEventListener('click', ev => {
      const btn = ev.target.closest('button');
      if (!btn) return;
      const label = btn.textContent.trim();
      if (!/^(1m|5m|15m|30m|1H|4H|1h|4h|M1|M5|M15|M30|H1|H4)$/.test(label)) return;

      const normIv = normalizeTf(label);
      const curMarket = typeof market !== 'undefined' ? market : 'XAUUSD';

      // Sinkronkan semua variabel timeframe global yang dipakai live-map-smc-fix.js
      try {
        if (typeof window.smcTf !== 'undefined') window.smcTf = normIv;
        if (typeof window.smcInterval !== 'undefined') window.smcInterval = normIv;
        if (typeof window.liveMapTf !== 'undefined') window.liveMapTf = normIv;
        if (typeof window.liveTf !== 'undefined') window.liveTf = normIv;
      } catch {}

      bitquoteFetchSeries(curMarket, normIv, false).then(() => {
        triggerAllChartsRedraw();
      });
    }, true);
  }
  bindTimeframeSyncButtons();

  function hydrateAllCachedSeries() {
    if (typeof ser !== 'function') return;
    ['1m', '5m', '15m', '30m', '1h', '4h'].forEach(iv => {
      activeSymbols.forEach(sKey => {
        const cached = loadSeriesFromVault(sKey, iv);
        if (cached && cached.rows.length >= 10) {
          const s = ser(sKey, iv);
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
  // 6. API CALLER & ANTI-FLICKER BADGE
  // =========================================================================
  let lastBadgeKey = '';
  function setStableBadge(text, color) {
    const key = `${text}|${color}`;
    if (key === lastBadgeKey) return;
    lastBadgeKey = key;
    try {
      if (typeof wsBadge === 'function') wsBadge(text, color);
    } catch {}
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
  // 7. LIVE QUOTE GUARD (CEGAH LONJAKAN OUTLIER & GAP CANDLE)
  // =========================================================================
  let isResumingBackfill = false;
  let livePollTimer = null;
  let livePollInflight = false;
  let hiddenAt = 0;
  const backfillCooldown = new Map();

  function getActiveTf() {
    const raw = (typeof tf !== 'undefined' && tf) || (typeof interval !== 'undefined' && interval) || '1m';
    return normalizeTf(raw);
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
    bitquoteFetchSeries(sym, iv, true).then(() => triggerAllChartsRedraw());
  }

  function wrapQuoteHandler() {
    if (typeof window.onQuote === 'function' && !window.onQuote.__bqV3Wrapped) {
      const origOnQuote = window.onQuote;
      const wrapped = function (q) {
        try {
          if (!q || !q.symbol) return;
          const sym = normalizeIncomingSymbol(q.symbol);
          if (!sym || !VALID_SYMBOLS.has(sym)) return;
          if (typeof MARKETS === 'object' && MARKETS && !MARKETS[sym]) return;

          const px = Number(q.price ?? q.bid ?? q.ask);
          if (!Number.isFinite(px) || px <= 0) return;

          const curMarket = typeof market !== 'undefined' ? market : 'XAUUSD';
          const curIv = getActiveTf();

          // Tolak tick nyasar jika berbeda > 2% dari close candle terakhir & paksa refresh candle
          if (typeof ser === 'function') {
            const s = ser(sym, curIv);
            if (s && Array.isArray(s.rows) && s.rows.length) {
              const lastClose = Number(s.rows[s.rows.length - 1].close);
              if (lastClose > 0 && Math.abs(px - lastClose) / lastClose > 0.02) {
                if (sym === curMarket) triggerSafeBackfill(sym, curIv);
                return;
              }
            }
          }

          if (sym === curMarket && (isResumingBackfill || hasUnfilledGap(sym, curIv))) {
            triggerSafeBackfill(sym, curIv);
            if (typeof lastPx === 'object' && lastPx) lastPx[sym] = px;
            return;
          }

          const res = origOnQuote.call(this, Object.assign({}, q, { symbol: sym, price: px }));

          if (typeof ser === 'function' && sym === curMarket) {
            const s = ser(sym, curIv);
            if (s && Array.isArray(s.rows) && s.rows.length >= 10) {
              saveSeriesToVault(sym, curIv, s.rows);
            }
          }
          return res;
        } catch (err) {
          console.warn('[Bitquote] Quote skipped:', err);
        }
      };
      wrapped.__bqV3Wrapped = true;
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

    syncAllPairsToRegistry();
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
          if (!sym || !VALID_SYMBOLS.has(sym)) return;
          const px = Number(q.price ?? q.bid ?? q.ask ?? q.last);
          if (Number.isFinite(px) && px > 0 && typeof window.onQuote === 'function') {
            window.onQuote({ symbol: sym, bid: q.bid ?? px, ask: q.ask ?? px, price: px });
          }
        });
        setStableBadge(FEED_CONFIG.providerLabel, r.data.stale ? 'yellow' : 'green');
      } else if (r.status === 401 || r.status === 403) {
        setStableBadge('AKSES HABIS', 'red');
      }
    } catch (err) {
      console.warn('[Bitquote] Poll error:', err);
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
    const smcTfVal = normalizeTf(window.smcTf || window.smcInterval || '5m');

    if (awayMs >= 2000 || hasUnfilledGap(curMarket, curIv)) {
      isResumingBackfill = true;
      setStableBadge('SYNC CANDLE...', 'yellow');
      try {
        await bitquoteFetchSeries(curMarket, curIv, true);
        if (smcTfVal !== curIv) {
          await bitquoteFetchSeries(curMarket, smcTfVal, true);
        }
        triggerAllChartsRedraw();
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
    'biquote-fallback': 'Bitquote',
    binance: 'Binance Public',
    'binance-fallback': 'Binance Public',
    'tickerlayer-fallback': 'TickerLayer',
    'yahoo-fallback': 'Yahoo Finance',
    cache: 'Bitquote (Cache)',
  };

  function bitquoteFetchSeries(k, iv, force) {
    const normIv = normalizeTf(iv);
    if (!k || k === 'VISION' || !VALID_SYMBOLS.has(k) || typeof ser !== 'function') return Promise.resolve();
    const s = ser(k, normIv);
    if (s.p) return s.p;

    const effectiveForce = Boolean(force || hasUnfilledGap(k, normIv));
    const now = Date.now();
    const ttl = (typeof CANDLE_TTL !== 'undefined' ? CANDLE_TTL[normIv] : 60000) * (k === market ? 1 : 3);
    if (!effectiveForce && s.at && now - s.at < ttl) return Promise.resolve();
    if (!effectiveForce && now < s.retryAt) return Promise.resolve();
    if (!getEmail() && !FEED_CONFIG.allowKeylessPublic) return Promise.resolve();

    s.p = (async () => {
      try {
        const limit = normIv === '1m' ? 300 : 250;
        const r = await callCandlesApi({
          mode: 'candles',
          allowAnySymbol: true,
          symbol: k,
          providerSymbol: getProviderSymbol(k),
          interval: normIv,
          limit,
        });

        const incoming = typeof parseCandles === 'function' ? parseCandles(r) : [];
        if (incoming.length >= 10) {
          // Ganti array secara bersih (JANGAN gabung dengan cache lama yang beda level harga)
          const clean = sanitizeServerCandles(incoming, normIv);
          s.rows = clean;
          s.at = Date.now();
          s.ver = (s.ver || 0) + 1;
          s.err = '';
          s.errLog = '';
          s.retryAt = 0;
          const rawSrc = String(r.data?.source || '').toLowerCase();
          s.srcName = rawSrc.includes('fxopen') ? 'Bitquote' : (SOURCE_LABELS[rawSrc] || 'Bitquote');
          saveSeriesToVault(k, normIv, clean);
        } else {
          s.retryAt = Date.now() + 15000;
          if (typeof fetchExt === 'function') await fetchExt(k, normIv);
        }
      } catch (err) {
        console.warn('[Bitquote] Fetch series error:', err);
        s.retryAt = Date.now() + 15000;
      }
    })().finally(() => {
      s.p = null;
    });

    return s.p;
  }

  function bitquoteSrcOf(k, iv) {
    if (k === 'VISION') return 'Vision AI';
    if (typeof ser !== 'function') return 'Bitquote';
    const s = ser(k, normalizeTf(iv));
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
  // 8. PUBLIC API UNTUK UI, PAIR LISTING, & CHART-Z
  // =========================================================================
  window.AluMiddleware = {
    getConfig: () => Object.assign({}, FEED_CONFIG),
    forceResyncChart: () => handleBrowserResume(),
    clearCandleVault: () => {
      try { localStorage.removeItem(FEED_CONFIG.vaultStorageKey); } catch {}
    },
    getPairListing: () => PAIR_LISTING.slice(),
    getPairListingByCategory: () =>
      PAIR_LISTING.reduce((acc, item) => {
        const cat = item.category || 'Other';
        if (!acc[cat]) acc[cat] = [];
        acc[cat].push(item);
        return acc;
      }, {}),
    getTrackedPairs: () => activeSymbols.slice(),
    getLiveQuotes: (symbols = activeSymbols) =>
      callCandlesApi({ mode: 'live', symbols, providerSymbols: symbols.map(getProviderSymbol) }),
    getCandles: (symbol, interval = '15m', limit = 250) =>
      callCandlesApi({
        mode: 'candles',
        allowAnySymbol: true,
        symbol,
        providerSymbol: getProviderSymbol(symbol),
        interval: normalizeTf(interval),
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
