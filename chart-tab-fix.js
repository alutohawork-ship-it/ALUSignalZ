/**
 * chart-tab-fix.js v8.5 — Chart-Z Full Biquote + Instant TF Switch Cache
 * - FXOpen disabled; uses Biquote OHLC & 1s live interpolation
 * - In-memory candle cache + background pre-warm for M1, M5, M15 (no loading flash on TF switch)
 * - 6s anti-stuck watchdog on fallback polling
 */
(function () {
  'use strict';

  if (window.__CHART_TAB_FIX_V85__) return;
  window.__CHART_TAB_FIX_V85__ = true;

  const SYMBOLS = [
    { sym: 'XAUUSD', label: 'Gold Spot', cat: 'Metals' },
    { sym: 'BTCUSD', label: 'Bitcoin', cat: 'Crypto' },
    { sym: 'ETHUSD', label: 'Ethereum', cat: 'Crypto' },
    { sym: 'USDJPY', label: 'USD/JPY', cat: 'Forex' },
    { sym: 'GBPUSD', label: 'GBP/USD', cat: 'Forex' },
    { sym: 'EURUSD', label: 'EUR/USD', cat: 'Forex' },
    { sym: 'GBPJPY', label: 'GBP/JPY', cat: 'Forex' },
    { sym: 'XAGUSD', label: 'Silver Spot', cat: 'Metals' },
    { sym: 'USTEC', label: 'US Tech 100', cat: 'Indices' },
    { sym: 'US30', label: 'Wall Street 30', cat: 'Indices' },
    { sym: 'US500', label: 'US 500', cat: 'Indices' },
    { sym: 'DE30', label: 'Germany 40', cat: 'Indices' },
    { sym: 'UK100', label: 'UK 100 (FTSE)', cat: 'Indices' },
    { sym: 'JP225', label: 'Japan 225', cat: 'Indices' }
  ];

  const TFS = ['M1', 'M5', 'M15', 'H1', 'H4', 'D1'];
  const TF_SECONDS = { M1: 60, M5: 300, M15: 900, H1: 3600, H4: 14400, D1: 86400 };

  const st = {
    symbol: 'XAUUSD',
    tf: 'M5',
    candles: [],
    loadingCandles: false,
    candleMemCache: {},
    pollBusy: false,
    pollStartedAt: 0,
    statusText: 'Memuat chart Biquote...'
  };

  function normSym(s) {
    return String(s || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function cacheKey(sym, tf) {
    return normSym(sym) + '_' + String(tf || 'M5').toUpperCase();
  }

  async function fetchCandlesFromBridge(sym, tf, limit) {
    if (window.ALU_BRIDGE && typeof window.ALU_BRIDGE.getCandles === 'function') {
      const res = await window.ALU_BRIDGE.getCandles(sym, tf, limit || 180);
      return (res && res.candles) || [];
    }
    const r = await fetch('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'candles',
        symbol: normSym(sym),
        tf: tf,
        limit: limit || 180,
        provider: 'biquote',
        preferBiquote: true,
        disableFxOpen: true,
        nocache: true
      })
    });
    const j = await r.json();
    return (j && j.candles) || [];
  }

  function prewarmCommonTfs(sym) {
    ['M1', 'M5', 'M15'].forEach(function (tf) {
      const key = cacheKey(sym, tf);
      const cached = st.candleMemCache[key];
      if (cached && (Date.now() - cached.ts) < 20000) return;
      fetchCandlesFromBridge(sym, tf, 160).then(function (list) {
        if (list && list.length > 0) {
          st.candleMemCache[key] = { ts: Date.now(), candles: list };
          if (st.symbol === normSym(sym) && st.tf === tf && st.candles.length === 0) {
            st.candles = list.slice();
            renderCanvas();
          }
        }
      }).catch(function () {});
    });
  }

  async function loadCandles(silent) {
    const sym = st.symbol;
    const tf = st.tf;
    const key = cacheKey(sym, tf);
    const cached = st.candleMemCache[key];

    if (cached && cached.candles && cached.candles.length > 0) {
      st.candles = cached.candles.slice();
      st.statusText = '';
      renderCanvas();
      silent = true;
    }

    if (st.loadingCandles && !silent) return;
    st.loadingCandles = true;
    if (!silent && st.candles.length === 0) {
      st.statusText = 'Memuat chart Biquote (' + sym + ' ' + tf + ')...';
      renderCanvas();
    }

    try {
      const list = await fetchCandlesFromBridge(sym, tf, 180);
      if (list && list.length > 0) {
        st.candleMemCache[key] = { ts: Date.now(), candles: list };
        if (st.symbol === sym && st.tf === tf) {
          st.candles = list.slice();
          st.statusText = '';
          renderCanvas();
        }
      } else if (st.candles.length === 0) {
        st.statusText = 'Data Biquote belum tersedia, mencoba ulang...';
        renderCanvas();
      }
    } catch (_) {
      if (st.candles.length === 0) {
        st.statusText = 'Koneksi Biquote lambat, mencoba ulang...';
        renderCanvas();
      }
    } finally {
      st.loadingCandles = false;
      prewarmCommonTfs(sym);
    }
  }

  function applyLiveTick(price) {
    const p = Number(price);
    if (!Number.isFinite(p) || p <= 0) return;
    const step = TF_SECONDS[st.tf] || 300;
    const nowSec = Math.floor(Date.now() / 1000);
    const bucket = Math.floor(nowSec / step) * step;

    if (st.candles.length === 0) {
      st.candles.push({ time: bucket, open: p, high: p, low: p, close: p, volume: 1 });
      st.statusText = '';
      renderCanvas();
      return;
    }

    const last = st.candles[st.candles.length - 1];
    if (last.time === bucket) {
      last.close = p;
      if (p > last.high) last.high = p;
      if (p < last.low) last.low = p;
    } else if (bucket > last.time) {
      st.candles.push({ time: bucket, open: last.close, high: Math.max(last.close, p), low: Math.min(last.close, p), close: p, volume: 1 });
      if (st.candles.length > 220) st.candles.shift();
    }
    st.candleMemCache[cacheKey(st.symbol, st.tf)] = { ts: Date.now(), candles: st.candles.slice() };
    renderCanvas();
  }

  function renderCanvas() {
    const canvas = document.getElementById('chartZCanvas') || document.getElementById('smcCanvas');
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.floor(rect.width * dpr) || canvas.height !== Math.floor(rect.height * dpr)) {
      canvas.width = Math.floor(rect.width * dpr);
      canvas.height = Math.floor(rect.height * dpr);
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);

    const w = rect.width;
    const h = rect.height;
    ctx.fillStyle = '#0b101b';
    ctx.fillRect(0, 0, w, h);

    if (!st.candles.length) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = '13px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(st.statusText || 'Memuat chart Biquote...', w / 2, h / 2);
      ctx.restore();
      return;
    }

    const visible = st.candles.slice(-65);
    let hi = -Infinity;
    let lo = Infinity;
    for (let i = 0; i < visible.length; i++) {
      if (visible[i].high > hi) hi = visible[i].high;
      if (visible[i].low < lo) lo = visible[i].low;
    }
    if (hi === lo) { hi += 1; lo -= 1; }
    const padY = (hi - lo) * 0.08;
    hi += padY;
    lo -= padY;

    const chartW = w - 62;
    const chartH = h - 24;
    const slotW = chartW / visible.length;
    const bodyW = Math.max(2, slotW * 0.64);
    const yOf = function (val) {
      return 10 + ((hi - val) / (hi - lo)) * chartH;
    };

    ctx.strokeStyle = 'rgba(148,163,184,0.1)';
    ctx.lineWidth = 1;
    for (let g = 0; g <= 4; g++) {
      const y = 10 + (chartH / 4) * g;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(chartW, y);
      ctx.stroke();

      const priceLabel = (hi - ((hi - lo) / 4) * g).toFixed(st.symbol === 'JP225' ? 0 : (st.symbol.endsWith('JPY') || st.symbol === 'XAGUSD' ? 3 : (st.symbol === 'EURUSD' || st.symbol === 'GBPUSD' ? 5 : 2)));
      ctx.fillStyle = '#64748b';
      ctx.font = '10px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(priceLabel, chartW + 4, y + 3);
    }

    for (let i = 0; i < visible.length; i++) {
      const c = visible[i];
      const bull = c.close >= c.open;
      const color = bull ? '#10b981' : '#ef4444';
      const cx = i * slotW + slotW / 2;
      const yOpen = yOf(c.open);
      const yClose = yOf(c.close);
      const yHigh = yOf(c.high);
      const yLow = yOf(c.low);

      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(cx, yHigh);
      ctx.lineTo(cx, yLow);
      ctx.stroke();

      ctx.fillStyle = color;
      const top = Math.min(yOpen, yClose);
      const bh = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillRect(cx - bodyW / 2, top, bodyW, bh);
    }

    const last = visible[visible.length - 1];
    const lastY = yOf(last.close);
    ctx.strokeStyle = '#38bdf8';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(0, lastY);
    ctx.lineTo(chartW, lastY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#0284c7';
    ctx.fillRect(chartW + 2, lastY - 8, 58, 16);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(String(last.close), chartW + 4, lastY + 3);

    ctx.restore();
  }

  function startFallbackPoll() {
    setInterval(async function () {
      const now = Date.now();
      if (st.pollBusy && (now - st.pollStartedAt) < 6000) return;
      st.pollBusy = true;
      st.pollStartedAt = now;
      try {
        if (window.ALU_BRIDGE) {
          const q = window.ALU_BRIDGE.getQuote(st.symbol);
          if (q && q.price) {
            applyLiveTick(q.price);
            return;
          }
          const res = await window.ALU_BRIDGE.realLive([st.symbol]);
          if (res && res.quotes && res.quotes[st.symbol]) {
            applyLiveTick(res.quotes[st.symbol].price);
          }
        }
      } finally {
        st.pollBusy = false;
      }
    }, 1000);
  }

  window.CHART_Z = {
    SYMBOLS: SYMBOLS,
    TFS: TFS,
    selectSymbol: function (sym) {
      st.symbol = normSym(sym);
      loadCandles(false);
    },
    selectTf: function (tf) {
      st.tf = String(tf || 'M5').toUpperCase();
      loadCandles(false);
    },
    reload: function () { loadCandles(false); }
  };

  loadCandles(false);
  startFallbackPoll();
  setInterval(function () { loadCandles(true); }, 15000);
})();
