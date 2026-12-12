// bitquote-feed-fix.js — v5.1 (hemat invocation Vercel): Instant Live Bar Bridge (M1/M5/M15/H1/H4 Chart-Z), Wick Preservation & Clean SMC Header
(function () {
  if (window.__BITQUOTE_FEED_V5__) return;
  window.__BITQUOTE_FEED_V5__ = true;
  window.__BITQUOTE_FEED_FIX_INIT__ = true;

  // Hapus cache lama versi sebelumnya
  ['alu_candle_vault_bq_v1', 'alu_candle_vault_bq_v2', 'alu_candle_vault_bq_v3', 'alu_candle_vault_bq_v4'].forEach(k => {
    try { localStorage.removeItem(k); } catch {}
  });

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
    pollIntervalMs: 3000, // v5.1: dari 1200 ms; memangkas invocation /api/candles ~60%
    vaultStorageKey: 'alu_candle_vault_bq_v5',
    maxVaultBars: 240,
    maxVaultAgeMs: 10 * 60 * 1000,
  };

  const ALL_TFS = ['1m', '5m', '15m', '30m', '1h', '4h'];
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

  function toUnixMs(rawT) {
    const n = Number(rawT);
    if (Number.isFinite(n) && n > 0) return n < 1e11 ? Math.floor(n * 1000) : Math.floor(n);
    const parsed = Date.parse(rawT);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }

  function getTfMs(iv) {
    return getTfSec(iv) * 1000;
  }

  function snapBucketMs(rawT, iv) {
    const ms = toUnixMs(rawT);
    const step = getTfMs(iv);
    return ms > 0 ? Math.floor(ms / step) * step : 0;
  }

  // =========================================================================
  // 1. 8 PAIR RESMI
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
    { symbol: 'USTEC', providerSymbol: 'USTEC', label: 'NASDAQ / US100', category: 'Index', aliases: ['USTEC', 'NAS100', 'NDX'], min: 1000, max: 100000, pip: 1, tv: 'NASDAQ:NDX', h24: false },
    { symbol: 'USTEC_X100', providerSymbol: 'USTEC_X100', label: 'NASDAQ Micro', category: 'Index', aliases: ['USTEC_X100', 'USTEC_x100', 'USTECX100'], min: 1000, max: 100000, pip: 1, tv: 'NASDAQ:NDX', h24: false },
    { symbol: 'US30', providerSymbol: 'US30', label: 'Dow Jones', category: 'Index', aliases: ['US30', 'USA30', 'DJI'], min: 1000, max: 200000, pip: 1, tv: 'DJ:DJI', h24: false },
    { symbol: 'US500', providerSymbol: 'US500', label: 'S&P 500', category: 'Index', aliases: ['US500', 'SPX500', 'SPX'], min: 500, max: 50000, pip: 1, tv: 'SP:SPX', h24: false },
    { symbol: 'DE30', providerSymbol: 'DE30', label: 'DAX 40 / GER40', category: 'Index', aliases: ['DE30', 'GER40', 'DAX'], min: 1000, max: 100000, pip: 1, tv: 'XETR:DAX', h24: false },
    { symbol: 'JP225', providerSymbol: 'JP225', label: 'Nikkei 225', category: 'Index', aliases: ['JP225', 'JPN225', 'NI225'], min: 1000, max: 200000, pip: 1, tv: 'TVC:NI225', h24: false },
  ];

  const VALID_SYMBOLS = new Set(PAIR_LISTING.map(p => p.symbol));
  const activeSymbols = PAIR_LISTING.map(p => p.symbol);
  const lastLiveTickAt = {};
  const liveQuotesMap = {};
  let activeSmcTf = '5m';

  function getLatestLivePrice(sym) {
    if (liveQuotesMap[sym] > 0) return liveQuotesMap[sym];
    if (typeof lastPx === 'object' && lastPx && Number(lastPx[sym]) > 0) return Number(lastPx[sym]);
    return 0;
  }

  function getProviderSymbol(sym) {
    const upper = String(sym || '').toUpperCase().trim();
    const found = PAIR_LISTING.find(p => p.symbol === upper || (p.aliases || []).includes(upper));
    return found ? (found.providerSymbol || found.symbol) : upper;
  }

  function normalizeIncomingSymbol(rawSym) {
    const upper = String(rawSym || '').toUpperCase().trim();
    const alnum = upper.replace(/[^A-Z0-9]/g, '');
    const found = PAIR_LISTING.find(
      p => p.symbol === upper ||
           p.providerSymbol === upper ||
           p.symbol.replace(/[^A-Z0-9]/g, '') === alnum ||
           (p.aliases || []).some(a => String(a).toUpperCase() === upper || String(a).toUpperCase().replace(/[^A-Z0-9]/g, '') === alnum)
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
  // 2. ALIASING ser() AGAR 'M1'/'M5'/'M15'/'H1' & '1m'/'5m'/'15m'/'1h' SAMA
  // =========================================================================
  function wrapSeriesAccessor() {
    if (typeof window.ser === 'function' && !window.ser.__bqAliased) {
      const origSer = window.ser;
      const wrappedSer = function (k, iv) {
        return origSer.call(this, k, normalizeTf(iv));
      };
      wrappedSer.__bqAliased = true;
      window.ser = wrappedSer;
    }
  }
  wrapSeriesAccessor();

  // =========================================================================
  // 3. VAULT CACHE, SANITIZER & JEMBATAN BAR AKTIF (ANTI-FREEZE M5/M15/H1)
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
    vault[`${sym}:${normalizeTf(iv)}`] = { savedAt: Date.now(), rows: rows.slice(-FEED_CONFIG.maxVaultBars) };
    writeVault(vault);
  }

  function loadSeriesFromVault(sym, iv) {
    const vault = readVault();
    const entry = vault[`${sym}:${normalizeTf(iv)}`];
    if (!entry || !Array.isArray(entry.rows) || entry.rows.length < 10) return null;
    if (Date.now() - Number(entry.savedAt || 0) > FEED_CONFIG.maxVaultAgeMs) return null;
    return entry;
  }

  function normalizeRow(r, iv) {
    const rawT = r.time ?? r.t ?? r.timestamp ?? r.openTime ?? r[0];
    const t = snapBucketMs(rawT, iv);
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

  // Pastikan bar waktu berjalan (nowBucket) selalu ada dan mempertahankan wick/close live
  function ensureActiveLiveBar(rows, sym, iv, existingRows) {
    const normIv = normalizeTf(iv);
    if (!Array.isArray(rows) || !rows.length) return rows;

    const step = getTfMs(normIv);
    const nowBucket = snapBucketMs(Date.now(), normIv);
    const livePx = getLatestLivePrice(sym);

    // Ambil bar aktif yang sudah terbentuk di memori sebelumnya agar wick tidak terhapus
    const prevActive = Array.isArray(existingRows)
      ? existingRows.find(b => Number(b.time ?? b.t) === nowBucket)
      : null;

    let last = rows[rows.length - 1];

    // Jika candle server tertinggal 1-2 bar dari jam sekarang (misal M5 masih 21:25 saat jam 21:33),
    // langsung buka candle berjalan (21:30) agar Chart-Z M5 tidak membeku
    if (last && nowBucket > last.time && nowBucket - last.time <= step * 2) {
      const openPx = prevActive ? Number(prevActive.open) : Number(last.close);
      const curClose = livePx > 0 ? livePx : (prevActive ? Number(prevActive.close) : openPx);
      const hi = Math.max(openPx, curClose, prevActive ? Number(prevActive.high) : curClose);
      const lo = Math.min(openPx, curClose, prevActive ? Number(prevActive.low) : curClose);
      const liveBar = {
        time: nowBucket, t: nowBucket,
        open: openPx, o: openPx,
        high: hi, h: hi,
        low: lo, l: lo,
        close: curClose, c: curClose,
        volume: prevActive ? Number(prevActive.volume || 1) : 1,
        v: prevActive ? Number(prevActive.v || 1) : 1,
      };
      rows.push(liveBar);
      last = liveBar;
    } else if (last && last.time === nowBucket) {
      // Gabungkan high/low wick live yang sudah tercatat sebelumnya + tick terbaru
      if (prevActive) {
        last.high = last.h = Math.max(last.high, Number(prevActive.high));
        last.low = last.l = Math.min(last.low, Number(prevActive.low));
      }
      if (livePx > 0) {
        last.close = last.c = livePx;
        if (livePx > last.high) last.high = last.h = livePx;
        if (livePx < last.low) last.low = last.l = livePx;
      }
    }

    return rows;
  }

  function sanitizeServerCandles(incomingRows, iv, sym, existingRows) {
    const normIv = normalizeTf(iv);
    const map = new Map();
    (incomingRows || []).forEach(r => {
      const nr = normalizeRow(r, normIv);
      if (nr) map.set(nr.time, nr);
    });

    const sorted = Array.from(map.values()).sort((a, b) => a.time - b.time);
    if (sorted.length < 5) return sorted;

    const sample = sorted.slice(-40).map(b => b.close).sort((a, b) => a - b);
    const median = sample[Math.floor(sample.length / 2)];
    const maxDev = median * 0.025;
    const filtered = sorted.filter(b => Math.abs(b.close - median) <= maxDev);
    const clean = (filtered.length >= 10 ? filtered : sorted).slice(-350);

    const step = getTfMs(normIv);
    for (let i = 1; i < clean.length; i++) {
      const prev = clean[i - 1];
      const curr = clean[i];
      if (curr.time - prev.time === step && curr.open === curr.close && curr.high === curr.low) {
        curr.open = curr.o = prev.close;
        curr.high = curr.h = Math.max(curr.open, curr.close, curr.high);
        curr.low = curr.l = Math.min(curr.open, curr.close, curr.low);
      }
    }

    return sym ? ensureActiveLiveBar(clean, sym, normIv, existingRows) : clean;
  }

  // =========================================================================
  // 4. REAL-TIME TICK-TO-CANDLE ENGINE (SEMUA TIMEFRAME: 1m, 5m, 15m, 1h, 4h)
  // =========================================================================
  function applyLiveTickToAllTimeframes(sym, px, tsMs) {
    if (typeof ser !== 'function' || !Number.isFinite(px) || px <= 0) return;
    const curMarket = typeof market !== 'undefined' ? market : 'XAUUSD';

    ALL_TFS.forEach(iv => {
      const s = ser(sym, iv);
      if (!s || !Array.isArray(s.rows) || !s.rows.length) return;

      const bucket = snapBucketMs(tsMs, iv);
      const step = getTfMs(iv);
      const last = s.rows[s.rows.length - 1];
      if (!last || !bucket) return;

      if (bucket === last.time) {
        last.close = last.c = px;
        if (px > last.high) last.high = last.h = px;
        if (px < last.low) last.low = last.l = px;
        s.ver = (s.ver || 0) + 1;
        s.srcName = 'Bitquote Live';
      } else if (bucket > last.time && bucket - last.time <= step * 2) {
        const openPx = Number(last.close) || px;
        s.rows.push({
          time: bucket, t: bucket,
          open: openPx, o: openPx,
          high: Math.max(openPx, px), h: Math.max(openPx, px),
          low: Math.min(openPx, px), l: Math.min(openPx, px),
          close: px, c: px,
          volume: 1, v: 1,
        });
        if (s.rows.length > 350) s.rows.shift();
        s.ver = (s.ver || 0) + 1;
        s.srcName = 'Bitquote Live';

        if (sym === curMarket) {
          bitquoteFetchSeries(sym, iv, false);
        }
      }
    });
  }

  // =========================================================================
  // 5. PERBAIKAN TEKS CANVAS SMC ('BiLIVEt' & TIMEFRAME '1m' -> '15m')
  // =========================================================================
  function patchCanvasTextOverlap() {
    if (CanvasRenderingContext2D.prototype.__bqTextPatchedV5) return;
    const origFillText = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (text, x, y, maxWidth) {
      let str = String(text ?? '');

      // Hilangkan teks duplikat 'LIVE · 3,647.06' di header SMC karena badge harga kanan sudah aktif
      if (/^LIVE\s*[·•]\s*[\d.,]+/i.test(str) && y < 48) {
        return;
      }

      // Sinkronkan label timeframe di header canvas SMC dengan tombol timeframe aktif
      if (/^SMC\s*[·•]/i.test(str) && activeSmcTf) {
        str = str.replace(/([·•]\s*)(1m|5m|15m|30m|1h|4h|1H|4H)(\s*[·•])/i, `$1${activeSmcTf}$3`);
      }

      return maxWidth !== undefined
        ? origFillText.call(this, str, x, y, maxWidth)
        : origFillText.call(this, str, x, y);
    };
    CanvasRenderingContext2D.prototype.__bqTextPatchedV5 = true;
  }
  patchCanvasTextOverlap();

  let redrawScheduled = false;
  function triggerAllChartsRedraw() {
    if (redrawScheduled) return;
    redrawScheduled = true;
    requestAnimationFrame(() => {
      redrawScheduled = false;
      try {
        if (typeof drawChart === 'function') drawChart();
        if (typeof drawSMC === 'function') drawSMC();
        if (typeof drawBotChart === 'function') drawBotChart();
        if (typeof draw === 'function') draw();
        if (typeof drawSmc === 'function') drawSmc();
        if (typeof renderChart === 'function') renderChart();
        if (typeof window.luxRefreshChart === 'function') window.luxRefreshChart();
      } catch {}
    });
  }

  function bindTimeframeSyncButtons() {
    if (document.__bqTfSyncBoundV5) return;
    document.__bqTfSyncBoundV5 = true;

    document.addEventListener('click', ev => {
      const btn = ev.target.closest('button');
      if (!btn) return;
      const label = btn.textContent.trim();
      if (!/^(1m|5m|15m|30m|1H|4H|1h|4h|M1|M5|M15|M30|H1|H4)$/.test(label)) return;

      const normIv = normalizeTf(label);
      if (!label.startsWith('M')) activeSmcTf = normIv;
      const curMarket = typeof market !== 'undefined' ? market : 'XAUUSD';

      try {
        if (typeof window.smcTf !== 'undefined') window.smcTf = normIv;
        if (typeof window.smcInterval !== 'undefined') window.smcInterval = normIv;
        if (typeof window.liveMapTf !== 'undefined') window.liveMapTf = normIv;
        if (typeof window.liveTf !== 'undefined') window.liveTf = normIv;
      } catch {}

      // Jangan paksa timpa jika candle sudah fresh; pastikan bar berjalan tetap aktif
      if (typeof ser === 'function') {
        const s = ser(curMarket, normIv);
        if (s && Array.isArray(s.rows) && s.rows.length) {
          ensureActiveLiveBar(s.rows, curMarket, normIv, s.rows);
          triggerAllChartsRedraw();
        }
      }
      bitquoteFetchSeries(curMarket, normIv, false).then(() => {
        triggerAllChartsRedraw();
      });
    }, true);
  }
  bindTimeframeSyncButtons();

  function hydrateAllCachedSeries() {
    if (typeof ser !== 'function') return;
    ALL_TFS.forEach(iv => {
      activeSymbols.forEach(sKey => {
        const cached = loadSeriesFromVault(sKey, iv);
        if (cached && cached.rows.length >= 10) {
          const s = ser(sKey, iv);
          if (!s.rows || s.rows.length < 10) {
            s.rows = ensureActiveLiveBar(cached.rows, sKey, iv, cached.rows);
            s.at = 0;
            s.ver = (s.ver || 0) + 1;
            s.srcName = 'Bitquote Live';
          }
        }
      });
    });
  }

  // =========================================================================
  // 6. API CALLER & INTERCEPTOR CANDLES UNTUK CHART-Z (M1/M5/M15/H1/H4)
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

  function enrichCandlesResponse(payload, res) {
    if (!payload || payload.mode !== 'candles' || !res || !res.ok || !res.data) return res;
    const sym = normalizeIncomingSymbol(payload.symbol) || String(payload.symbol || '').toUpperCase();
    const normIv = normalizeTf(payload.interval || '1m');
    const rawList = Array.isArray(res.data.candles)
      ? res.data.candles
      : (Array.isArray(res.data.rows) ? res.data.rows : null);

    if (sym && rawList && rawList.length >= 5) {
      const existing = typeof ser === 'function' ? (ser(sym, normIv).rows || []) : [];
      const bridged = sanitizeServerCandles(rawList, normIv, sym, existing);
      if (Array.isArray(res.data.candles)) res.data.candles = bridged;
      if (Array.isArray(res.data.rows)) res.data.rows = bridged;
    }
    return res;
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

    if (typeof post === 'function') {
      const r = await post('/api/candles', body);
      return enrichCandlesResponse(body, r);
    }
    try {
      const res = await fetch('/api/candles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      return enrichCandlesResponse(body, { ok: res.ok, status: res.status, data });
    } catch {
      return { ok: false, status: 0, network: true, data: { error: 'Koneksi terputus' } };
    }
  }

  // =========================================================================
  // 7. LIVE QUOTE GUARD & INSTANT CHART-Z / SIGNAL-Z UPDATE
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
    const s = ser(sym, normalizeTf(iv));
    if (!s || !Array.isArray(s.rows) || !s.rows.length) return true;
    const lastBar = s.rows[s.rows.length - 1];
    const lastMs = toUnixMs(lastBar.time ?? lastBar.t);
    const nowBucket = snapBucketMs(Date.now(), iv);
    return nowBucket - lastMs > getTfMs(iv);
  }

  function triggerSafeBackfill(sym, iv) {
    const normIv = normalizeTf(iv);
    const key = `${sym}:${normIv}`;
    if (Date.now() - (backfillCooldown.get(key) || 0) < 15000) return; // v5.1: 3000 -> 15000 (cegah loop backfill saat pasar sepi/tutup)
    backfillCooldown.set(key, Date.now());
    bitquoteFetchSeries(sym, normIv, true).then(() => triggerAllChartsRedraw());
  }

  function wrapQuoteHandler() {
    if (typeof window.onQuote === 'function' && !window.onQuote.__bqV5Wrapped) {
      const origOnQuote = window.onQuote;
      const wrapped = function (q) {
        try {
          if (!q || !q.symbol) return;
          const sym = normalizeIncomingSymbol(q.symbol);
          if (!sym || !VALID_SYMBOLS.has(sym)) return;
          if (typeof MARKETS === 'object' && MARKETS && !MARKETS[sym]) return;

          const px = Number(q.price ?? q.bid ?? q.ask);
          if (!Number.isFinite(px) || px <= 0) return;

          const nowMs = Date.now();
          lastLiveTickAt[sym] = nowMs;
          liveQuotesMap[sym] = px;

          const curMarket = typeof market !== 'undefined' ? market : 'XAUUSD';
          const curIv = getActiveTf();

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

          if (sym === curMarket && !isResumingBackfill && hasUnfilledGap(sym, curIv)) {
            triggerSafeBackfill(sym, curIv);
          }

          // Update bar aktif di semua timeframe (1m, 5m, 15m, 30m, 1h, 4h) secara serentak
          applyLiveTickToAllTimeframes(sym, px, nowMs);

          const res = origOnQuote.call(this, Object.assign({}, q, { symbol: sym, price: px }));

          if (typeof ser === 'function' && sym === curMarket) {
            const s = ser(sym, curIv);
            if (s && Array.isArray(s.rows) && s.rows.length >= 10) {
              s.srcName = 'Bitquote Live';
              saveSeriesToVault(sym, curIv, s.rows);
            }
            triggerAllChartsRedraw();
          }

          try {
            window.dispatchEvent(new CustomEvent('alu:quote', {
              detail: { symbol: sym, price: px, bid: q.bid ?? px, ask: q.ask ?? px, ts: nowMs },
            }));
          } catch {}

          return res;
        } catch (err) {
          console.warn('[Bitquote] Quote skipped:', err);
        }
      };
      wrapped.__bqV5Wrapped = true;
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

    wrapSeriesAccessor();
    syncAllPairsToRegistry();
    wrapQuoteHandler();
    livePollInflight = true;
    try {
      const r = await callCandlesApi({
        mode: 'live',
        nocache: true,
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
        setStableBadge(FEED_CONFIG.providerLabel, 'green');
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
    const smcTfVal = normalizeTf(activeSmcTf || '5m');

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
    bitquote: 'Bitquote Live',
    biquote: 'Bitquote Live',
    'bitquote-public': 'Bitquote Live',
    'biquote-fallback': 'Bitquote Live',
    cache: 'Bitquote Live',
    'stale-cache': 'Bitquote Live',
    binance: 'Binance Live',
    'binance-fallback': 'Binance Live',
    'tickerlayer-fallback': 'TickerLayer',
    'yahoo-fallback': 'Yahoo Finance',
  };

  function bitquoteFetchSeries(k, iv, force) {
    wrapSeriesAccessor();
    const normIv = normalizeTf(iv);
    if (!k || k === 'VISION' || !VALID_SYMBOLS.has(k) || typeof ser !== 'function') return Promise.resolve();
    const s = ser(k, normIv);
    if (s.p) return s.p;

    const curMarket = typeof market !== 'undefined' ? market : 'XAUUSD';
    const gapForce = !force && hasUnfilledGap(k, normIv);
    const effectiveForce = Boolean(force || gapForce);
    const now = Date.now();
    const shortTtl = k === curMarket
      ? (normIv === '1m' ? 12000 : normIv === '5m' ? 20000 : 35000)
      : 45000;

    if (gapForce && s.at && now - s.at < 15000) return Promise.resolve(); // v5.1: gap tak boleh memaksa fetch lebih sering dari 15 dtk
    if (!effectiveForce && s.at && now - s.at < shortTtl) return Promise.resolve();
    if (!effectiveForce && now < s.retryAt) return Promise.resolve();
    if (!getEmail() && !FEED_CONFIG.allowKeylessPublic) return Promise.resolve();

    s.p = (async () => {
      try {
        const limit = normIv === '1m' ? 300 : 250;
        const r = await callCandlesApi({
          mode: 'candles',
          allowAnySymbol: true,
          nocache: Boolean(effectiveForce || k === curMarket),
          symbol: k,
          providerSymbol: getProviderSymbol(k),
          interval: normIv,
          limit,
        });

        const incoming = typeof parseCandles === 'function' ? parseCandles(r) : [];
        if (incoming.length >= 10) {
          // Pertahankan bar aktif & wick live yang sudah berjalan di memori
          const clean = sanitizeServerCandles(incoming, normIv, k, s.rows);
          s.rows = clean;
          s.at = Date.now();
          s.ver = (s.ver || 0) + 1;
          s.err = '';
          s.errLog = '';
          s.retryAt = 0;
          const rawSrc = String(r.data?.source || '').toLowerCase();
          s.srcName = rawSrc.includes('fxopen') ? 'Bitquote Live' : (SOURCE_LABELS[rawSrc] || 'Bitquote Live');
          saveSeriesToVault(k, normIv, clean);

          try {
            window.dispatchEvent(new CustomEvent('alu:candles', {
              detail: { symbol: k, interval: normIv, rows: clean },
            }));
          } catch {}
        } else {
          s.retryAt = Date.now() + 10000;
          if (typeof fetchExt === 'function') await fetchExt(k, normIv);
        }
      } catch (err) {
        console.warn('[Bitquote] Fetch series error:', err);
        s.retryAt = Date.now() + 10000;
      }
    })().finally(() => {
      s.p = null;
    });

    return s.p;
  }

  function bitquoteSrcOf(k, iv) {
    if (k === 'VISION') return 'Vision AI';
    if (Date.now() - (lastLiveTickAt[k] || 0) < 12000) return 'Bitquote Live';
    if (typeof ser !== 'function') return 'Bitquote Live';
    const s = ser(k, normalizeTf(iv));
    if (s.rows && s.rows.length >= 10) return s.srcName || 'Bitquote Live';
    return 'Bitquote Live';
  }

  const bitquoteConnect = async function () {
    stopLiveEngine();
    wrapSeriesAccessor();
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
    wrapSeriesAccessor();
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
      callCandlesApi({ mode: 'live', nocache: true, symbols, providerSymbols: symbols.map(getProviderSymbol) }),
    getCandles: (symbol, interval = '15m', limit = 250) =>
      callCandlesApi({
        mode: 'candles',
        allowAnySymbol: true,
        nocache: true,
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
