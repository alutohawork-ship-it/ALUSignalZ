// chart-tab-fix.js — Chart-Z Pro (TradingView-style: Dynamic Axis Zoom, Countdown, Chart Types, 7 Indicators, Grouped Tools, Edit Modal & GitHub Sync)
(function () {
  const STATE_KEY = 'alu_chart_z_state_v2';
  const TFS = ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1'];
  const TF_MS = { m1: 60e3, m5: 300e3, m15: 900e3, m30: 1800e3, h1: 3600e3, h4: 14400e3, d1: 86400e3 };

  const CHART_TYPES = [
    { id: 'candle', label: 'Candles' },
    { id: 'heikin', label: 'Heikin Ashi' },
    { id: 'hollow', label: 'Hollow' },
    { id: 'bar', label: 'OHLC Bars' },
    { id: 'line', label: 'Line' },
    { id: 'area', label: 'Area' },
  ];

  const INDICATORS_LIST = [
    { id: 'ma', label: 'Moving Average (EMA 20 / SMA 50)', type: 'overlay' },
    { id: 'bb', label: 'Bollinger Bands (20, 2)', type: 'overlay' },
    { id: 'vwap', label: 'VWAP (Daily Session)', type: 'overlay' },
    { id: 'vol', label: 'Volume Histogram', type: 'overlay' },
    { id: 'rsi', label: 'RSI (14)', type: 'sub' },
    { id: 'stoch', label: 'Stochastic (14, 3, 3)', type: 'sub' },
    { id: 'macd', label: 'MACD (12, 26, 9)', type: 'sub' },
  ];

  const TOOL_GROUPS = [
    {
      id: 'lines',
      label: 'Lines',
      icon: '╱',
      items: [
        { id: 'trend', label: 'Trend Line', icon: '╱' },
        { id: 'ray', label: 'Ray Line', icon: '↗' },
        { id: 'hline', label: 'Horizontal Line', icon: '―' },
        { id: 'vline', label: 'Vertical Line', icon: '│' },
        { id: 'regchannel', label: 'Regression Channel', icon: '⫽' },
      ],
    },
    {
      id: 'fibvp',
      label: 'Fib/VP',
      icon: '≡',
      items: [
        { id: 'fib', label: 'Fib Retracement', icon: '≡' },
        { id: 'vp', label: 'Volume Profile (FRVP)', icon: '▤' },
      ],
    },
    {
      id: 'positions',
      label: 'Zone/Pos',
      icon: '▭',
      items: [
        { id: 'box', label: 'Zone / Rectangle', icon: '▭' },
        { id: 'long', label: 'Long Position (Buy)', icon: '▲' },
        { id: 'short', label: 'Short Position (Sell)', icon: '▼' },
      ],
    },
    {
      id: 'notes',
      label: 'Note',
      icon: 'T',
      items: [
        { id: 'text', label: 'Text Note', icon: 'T' },
        { id: 'callout', label: 'Price Callout', icon: '🏷' },
      ],
    },
  ];

  const PALETTE = ['#f59e0b', '#10b981', '#ef4444', '#38bdf8', '#a855f7', '#ffffff'];

  let savedState = {};
  try { savedState = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) {}

  const st = {
    symbol: savedState.symbol || 'XAUUSD',
    tf: savedState.tf || 'm15',
    chartType: savedState.chartType || 'candle',
    indicators: Object.assign(
      { ma: true, bb: false, vwap: false, vol: true, rsi: false, stoch: false, macd: false },
      savedState.indicators || {}
    ),
    candles: [],
    bid: 0,
    ask: 0,
    wsStatus: 'CONNECTING',
    syncStatus: 'SYNCED',
    tool: 'cursor',
    color: savedState.color || '#f59e0b',
    drawingsBySymbol: {},
    selectedId: null,
    draft: null,
    barWidth: 8.5,
    rightOffset: 7,
    priceScaleZoom: 1,
    pricePanOffset: 0,
    crosshair: null,
    activeAxisDrag: null, // 'price' | 'time' | null
  };

  function saveLocalState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({
        symbol: st.symbol,
        tf: st.tf,
        chartType: st.chartType,
        indicators: st.indicators,
        color: st.color,
      }));
    } catch (e) {}
  }

  function getEmail() {
    return (typeof K !== 'undefined' && localStorage.getItem(K.email)) || '';
  }

  function meta() {
    return window.__aluChartMarkets
      ? window.__aluChartMarkets.getMeta(st.symbol)
      : { symbol: st.symbol, digits: 2, pip: 0.01, category: 'FXOPEN' };
  }

  function fmtPrice(p) {
    if (!Number.isFinite(p)) return '-';
    return p.toFixed(meta().digits);
  }

  // ---- GitHub Drawings Sync (drawings.json) ----
  let saveTimer = null;
  async function loadDrawingsFromGitHub() {
    const email = getEmail();
    if (!email || typeof post !== 'function') return;
    st.syncStatus = 'LOADING...';
    updateBadges();
    try {
      const r = await post('/api/candles', { value: email, email, mode: 'drawings-get' });
      if (r && r.ok && r.data && r.data.bySymbol) {
        st.drawingsBySymbol = r.data.bySymbol;
        st.syncStatus = r.data.source === 'github' ? 'GH SYNCED ✓' : 'SAVED ✓';
      } else {
        st.syncStatus = 'LOCAL';
      }
    } catch (e) {
      st.syncStatus = 'OFFLINE';
    }
    updateBadges();
    renderCanvas();
  }

  function scheduleSaveDrawings() {
    st.syncStatus = 'SAVING...';
    updateBadges();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const email = getEmail();
      if (!email || typeof post !== 'function') return;
      try {
        const r = await post('/api/candles', {
          value: email,
          email,
          mode: 'drawings-save',
          bySymbol: st.drawingsBySymbol,
        });
        st.syncStatus = (r && r.ok) ? (r.data?.source === 'github' ? 'GH SAVED ✓' : 'SAVED ✓') : 'ERR SAVE';
      } catch (e) {
        st.syncStatus = 'ERR SAVE';
      }
      updateBadges();
    }, 1000);
  }

  function getDrawings() {
    if (!Array.isArray(st.drawingsBySymbol[st.symbol])) st.drawingsBySymbol[st.symbol] = [];
    return st.drawingsBySymbol[st.symbol];
  }

  // ---- FXOpen WebSocket + Fallback Polling ----
  let ws = null;
  let wsSubSym = '';
  let fallbackTimer = null;

  function isChartTabActive() {
    const el = document.getElementById('pane-chart');
    return !!(el && el.classList.contains('active'));
  }

  function applyLiveTick(bid, ask, ts) {
    if (!(bid > 0)) return;
    st.bid = bid;
    if (ask > 0) st.ask = ask;
    const tfMs = TF_MS[st.tf] || 900e3;
    const tNow = ts || Date.now();
    const barStart = Math.floor(tNow / tfMs) * tfMs;

    if (st.candles.length) {
      const last = st.candles[st.candles.length - 1];
      if (last.t === barStart) {
        last.c = bid;
        if (bid > last.h) last.h = bid;
        if (bid < last.l) last.l = bid;
        last.v = (last.v || 1) + 1;
      } else if (barStart > last.t) {
        st.candles.push({ t: barStart, o: bid, h: bid, l: bid, c: bid, v: 1 });
        if (st.candles.length > 500) st.candles.shift();
      }
    }
    updatePriceHeader();
    if (isChartTabActive()) renderCanvas();
  }

  function startFallbackPoll() {
    clearInterval(fallbackTimer);
    fallbackTimer = setInterval(async () => {
      if (!isChartTabActive()) return;
      const email = getEmail();
      if (!email || typeof post !== 'function') return;
      try {
        const r = await post('/api/candles', { value: email, email, mode: 'live', symbols: [st.symbol] });
        if (r && r.ok && r.data && Array.isArray(r.data.quotes) && r.data.quotes[0]) {
          const q = r.data.quotes[0];
          applyLiveTick(q.bid, q.ask, q.t);
          if (st.wsStatus !== 'WS LIVE') {
            st.wsStatus = 'REST LIVE';
            updateBadges();
          }
        }
      } catch (e) {}
    }, 1500);
  }

  function subscribeWsSymbol(sym) {
    if (!ws || ws.readyState !== 1) return;
    if (wsSubSym && wsSubSym !== sym) {
      ws.send(JSON.stringify({
        Id: 'unsub-' + Date.now(),
        Request: 'FeedUnsubscribe',
        Params: { Unsubscribe: [wsSubSym] },
      }));
    }
    wsSubSym = sym;
    ws.send(JSON.stringify({
      Id: 'sub-' + Date.now(),
      Request: 'FeedSubscribe',
      Params: { Subscribe: [{ Symbol: sym, BookDepth: 1 }] },
    }));
  }

  async function connectChartWs() {
    const email = getEmail();
    if (!email || typeof post !== 'function') return;
    try {
      const r = await post('/api/candles', { value: email, email, mode: 'ws-auth' });
      if (!r || !r.ok || !r.data || !r.data.wsUrl) {
        st.wsStatus = 'REST LIVE';
        updateBadges();
        return startFallbackPoll();
      }
      if (ws) { try { ws.close(); } catch (e) {} }
      ws = new WebSocket(r.data.wsUrl);
      ws.onopen = () => {
        ws.send(JSON.stringify({
          Id: 'login-' + Date.now(),
          Request: 'Login',
          Params: {
            AuthType: 'HMAC',
            WebApiId: r.data.webApiId,
            WebApiKey: r.data.webApiKey,
            Timestamp: r.data.timestamp,
            Signature: r.data.signature,
          },
        }));
      };
      ws.onmessage = ev => {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.Response === 'Login') {
            if (msg.Error) {
              st.wsStatus = 'REST LIVE';
              updateBadges();
              startFallbackPoll();
            } else {
              st.wsStatus = 'WS LIVE';
              updateBadges();
              clearInterval(fallbackTimer);
              subscribeWsSymbol(st.symbol);
            }
          } else if (msg.Response === 'FeedTick' && msg.Result) {
            const res = msg.Result;
            if (res.Symbol === st.symbol && res.BestBid && res.BestBid.Price) {
              applyLiveTick(Number(res.BestBid.Price), Number(res.BestAsk && res.BestAsk.Price), Number(res.Timestamp));
            }
          }
        } catch (e) {}
      };
      ws.onerror = () => {
        st.wsStatus = 'REST LIVE';
        updateBadges();
        startFallbackPoll();
      };
      ws.onclose = () => {
        if (st.wsStatus === 'WS LIVE') st.wsStatus = 'REST LIVE';
        updateBadges();
        startFallbackPoll();
      };
    } catch (e) {
      st.wsStatus = 'REST LIVE';
      updateBadges();
      startFallbackPoll();
    }
  }

  async function loadCandles() {
    const email = getEmail();
    if (!email || typeof post !== 'function') return;
    try {
      const r = await post('/api/candles', {
        value: email,
        email,
        mode: 'candles',
        allowAnySymbol: true,
        symbol: st.symbol,
        tf: st.tf,
        limit: 320,
      });
      if (r && r.ok && r.data && Array.isArray(r.data.candles)) {
        st.candles = r.data.candles;
        if (st.candles.length) {
          st.bid = st.candles[st.candles.length - 1].c;
        }
        st.rightOffset = 7;
        st.pricePanOffset = 0;
        updatePriceHeader();
        renderCanvas();
      }
    } catch (e) {}
  }

  async function selectSymbol(sym) {
    st.symbol = sym;
    st.selectedId = null;
    st.draft = null;
    st.bid = 0;
    st.ask = 0;
    st.pricePanOffset = 0;
    st.priceScaleZoom = 1;
    saveLocalState();
    updatePriceHeader();
    updateSelectionToolbar();
    await loadCandles();
    subscribeWsSymbol(sym);
  }

  async function selectTf(tf) {
    st.tf = tf;
    saveLocalState();
    updateTfButtons();
    await loadCandles();
  }

  // ---- Technical Indicators Math Engine ----
  function getBarVolume(c) {
    if (Number.isFinite(c.v) && c.v > 0) return c.v;
    const pip = meta().pip || 0.01;
    return Math.max(1, ((c.h - c.l) + Math.abs(c.c - c.o) * 0.5) / pip);
  }

  function buildDisplayBars(raw) {
    if (st.chartType !== 'heikin') return raw;
    const out = [];
    for (let i = 0; i < raw.length; i++) {
      const c = raw[i];
      const haC = (c.o + c.h + c.l + c.c) / 4;
      const haO = i === 0 ? (c.o + c.c) / 2 : (out[i - 1].o + out[i - 1].c) / 2;
      const haH = Math.max(c.h, haO, haC);
      const haL = Math.min(c.l, haO, haC);
      out.push({ t: c.t, o: haO, h: haH, l: haL, c: haC, v: c.v });
    }
    return out;
  }

  function calcSMA(vals, period) {
    const out = new Array(vals.length).fill(null);
    let sum = 0;
    for (let i = 0; i < vals.length; i++) {
      sum += vals[i];
      if (i >= period) sum -= vals[i - period];
      if (i >= period - 1) out[i] = sum / period;
    }
    return out;
  }

  function calcEMA(vals, period) {
    const out = new Array(vals.length).fill(null);
    if (vals.length < period) return out;
    let sum = 0;
    for (let i = 0; i < period; i++) sum += vals[i];
    let prev = sum / period;
    out[period - 1] = prev;
    const k = 2 / (period + 1);
    for (let i = period; i < vals.length; i++) {
      prev = vals[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  }

  function calcBB(closes, period = 20, mult = 2) {
    const basis = calcSMA(closes, period);
    const upper = new Array(closes.length).fill(null);
    const lower = new Array(closes.length).fill(null);
    for (let i = period - 1; i < closes.length; i++) {
      const m = basis[i];
      let sq = 0;
      for (let j = 0; j < period; j++) {
        const d = closes[i - j] - m;
        sq += d * d;
      }
      const sd = Math.sqrt(sq / period);
      upper[i] = m + mult * sd;
      lower[i] = m - mult * sd;
    }
    return { basis, upper, lower };
  }

  function calcVWAP(bars) {
    const out = new Array(bars.length).fill(null);
    let cumPV = 0, cumV = 0, lastDay = -1;
    for (let i = 0; i < bars.length; i++) {
      const c = bars[i];
      const day = Math.floor(c.t / 86400000);
      if (day !== lastDay) {
        cumPV = 0;
        cumV = 0;
        lastDay = day;
      }
      const tp = (c.h + c.l + c.c) / 3;
      const v = getBarVolume(c);
      cumPV += tp * v;
      cumV += v;
      out[i] = cumV > 0 ? cumPV / cumV : tp;
    }
    return out;
  }

  function calcRSI(closes, period = 14) {
    const out = new Array(closes.length).fill(null);
    if (closes.length <= period) return out;
    let gainSum = 0, lossSum = 0;
    for (let i = 1; i <= period; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gainSum += diff;
      else lossSum -= diff;
    }
    let avgGain = gainSum / period;
    let avgLoss = lossSum / period;
    out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    for (let i = period + 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      const g = diff > 0 ? diff : 0;
      const l = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (period - 1) + g) / period;
      avgLoss = (avgLoss * (period - 1) + l) / period;
      out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
    return out;
  }

  function calcStoch(bars, kPeriod = 14, smoothK = 3, dPeriod = 3) {
    const rawK = new Array(bars.length).fill(50);
    for (let i = 0; i < bars.length; i++) {
      const start = Math.max(0, i - kPeriod + 1);
      let hh = -Infinity, ll = Infinity;
      for (let j = start; j <= i; j++) {
        if (bars[j].h > hh) hh = bars[j].h;
        if (bars[j].l < ll) ll = bars[j].l;
      }
      rawK[i] = hh === ll ? 50 : ((bars[i].c - ll) / (hh - ll)) * 100;
    }
    const kLine = calcSMA(rawK, smoothK);
    const dLine = calcSMA(kLine.map(v => v ?? 50), dPeriod);
    for (let i = 0; i < kPeriod - 1; i++) {
      kLine[i] = null;
      dLine[i] = null;
    }
    return { kLine, dLine };
  }

  function calcMACD(closes, fast = 12, slow = 26, sig = 9) {
    const emaFast = calcEMA(closes, fast);
    const emaSlow = calcEMA(closes, slow);
    const macdLine = closes.map((_, i) =>
      emaFast[i] != null && emaSlow[i] != null ? emaFast[i] - emaSlow[i] : null
    );
    const validMacd = macdLine.map(v => v ?? 0);
    const rawSig = calcEMA(validMacd, sig);
    const sigLine = macdLine.map((v, i) => (v != null && i >= slow + sig - 2 ? rawSig[i] : null));
    const hist = macdLine.map((v, i) => (v != null && sigLine[i] != null ? v - sigLine[i] : null));
    return { macdLine, sigLine, hist };
  }

  // ---- Canvas Layout & Coordinate Helpers ----
  let canvas, ctx, width = 360, height = 460;
  const PAD_RIGHT = 68;
  const PAD_BOTTOM = 24;

  function getActiveSubPanes() {
    const list = [];
    if (st.indicators.rsi) list.push('rsi');
    if (st.indicators.stoch) list.push('stoch');
    if (st.indicators.macd) list.push('macd');
    return list;
  }

  function getLayoutMetrics() {
    const w = Math.max(100, width - PAD_RIGHT);
    const totalH = Math.max(120, height - PAD_BOTTOM);
    const subs = getActiveSubPanes();
    const subH = subs.length ? Math.max(48, Math.min(72, Math.floor(totalH * 0.19))) : 0;
    const mainH = Math.max(90, totalH - subs.length * subH);
    return { w, totalH, mainH, subH, subs };
  }

  function getVisibleRange() {
    const { w } = getLayoutMetrics();
    const total = st.candles.length;
    if (!total) return { startIdx: 0, endIdx: 0, startFloat: 0, endFloat: 1, minP: 0, maxP: 1 };
    const visibleBars = Math.max(8, Math.floor(w / st.barWidth));
    const endFloat = total + st.rightOffset;
    const startFloat = endFloat - visibleBars;
    const startIdx = Math.max(0, Math.floor(startFloat));
    const endIdx = Math.min(total - 1, Math.ceil(endFloat));

    let minP = Infinity, maxP = -Infinity;
    for (let i = startIdx; i <= endIdx; i++) {
      const c = st.candles[i];
      if (c.l < minP) minP = c.l;
      if (c.h > maxP) maxP = c.h;
    }
    if (st.bid > 0) {
      if (st.bid < minP) minP = st.bid;
      if (st.bid > maxP) maxP = st.bid;
    }
    if (!Number.isFinite(minP) || minP === maxP) {
      minP = (st.bid || 1) * 0.999;
      maxP = (st.bid || 1) * 1.001;
    }
    const mid = (minP + maxP) / 2 + st.pricePanOffset;
    const half = ((maxP - minP) / 2) * 1.15 * st.priceScaleZoom;
    return { startIdx, endIdx, startFloat, endFloat, minP: mid - half, maxP: mid + half };
  }

  function indexToX(idx, vr) {
    const { w } = getLayoutMetrics();
    return ((idx - vr.startFloat) / (vr.endFloat - vr.startFloat)) * w;
  }

  function xToTime(x, vr) {
    const { w } = getLayoutMetrics();
    const idxFloat = vr.startFloat + (x / w) * (vr.endFloat - vr.startFloat);
    const tfMs = TF_MS[st.tf] || 900e3;
    if (!st.candles.length) return Date.now();
    const baseIdx = Math.max(0, Math.min(st.candles.length - 1, Math.floor(idxFloat)));
    const diffBars = idxFloat - baseIdx;
    return st.candles[baseIdx].t + diffBars * tfMs;
  }

  function timeToIndexFloat(t) {
    if (!st.candles.length) return 0;
    const tfMs = TF_MS[st.tf] || 900e3;
    const first = st.candles[0].t;
    const last = st.candles[st.candles.length - 1].t;
    if (t <= first) return (t - first) / tfMs;
    if (t >= last) return (st.candles.length - 1) + (t - last) / tfMs;
    let lo = 0, hi = st.candles.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (st.candles[mid].t <= t) lo = mid;
      else hi = mid - 1;
    }
    const c0 = st.candles[lo];
    const span = (lo + 1 < st.candles.length) ? (st.candles[lo + 1].t - c0.t) : tfMs;
    return lo + Math.max(0, Math.min(1, (t - c0.t) / (span || tfMs)));
  }

  function timeToX(t, vr) {
    return indexToX(timeToIndexFloat(t), vr);
  }

  function priceToY(p, vr) {
    const { mainH } = getLayoutMetrics();
    return mainH - ((p - vr.minP) / (vr.maxP - vr.minP)) * mainH;
  }

  function yToPrice(y, vr) {
    const { mainH } = getLayoutMetrics();
    return vr.minP + ((mainH - y) / mainH) * (vr.maxP - vr.minP);
  }

  // ---- Countdown Helper ----
  function formatCandleCountdown() {
    const tfMs = TF_MS[st.tf] || 900e3;
    const remSec = Math.max(0, Math.floor((tfMs - (Date.now() % tfMs)) / 1000));
    const hh = Math.floor(remSec / 3600);
    const mm = Math.floor((remSec % 3600) / 60);
    const ss = remSec % 60;
    if (hh > 0) return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
    return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  // ---- Drawing Tools Renderer ----
  function drawItem(d, vr, isSelected) {
    const { w, mainH } = getLayoutMetrics();
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, width, mainH);
    ctx.clip();

    const col = d.color || '#f59e0b';
    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = d.lineWidth || (isSelected ? 2.2 : 1.5);
    if (d.dashed) ctx.setLineDash([5, 4]);

    if (d.type === 'hline') {
      const y = priceToY(d.p1, vr);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(d.label, 8, y - 4);
      }
      ctx.fillRect(w + 2, y - 9, PAD_RIGHT - 4, 18);
      ctx.fillStyle = '#090d16';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(fmtPrice(d.p1), w + 5, y + 3);
      if (isSelected) drawHandle(w * 0.5, y, 'p1');
    } else if (d.type === 'vline') {
      const x = timeToX(d.t1, vr);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, mainH);
      ctx.stroke();
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(d.label, x + 5, 14);
      }
      if (isSelected) drawHandle(x, mainH * 0.5, 't1');
    } else if (d.type === 'trend' || d.type === 'ray') {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      let x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      if (d.type === 'ray' && Math.abs(x2 - x1) > 1) {
        const slope = (y2 - y1) / (x2 - x1);
        const targetX = x2 > x1 ? w : 0;
        y2 = y1 + slope * (targetX - x1);
        x2 = targetX;
      }
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(d.label, (x1 + x2) / 2, (y1 + y2) / 2 - 5);
      }
      if (isSelected) {
        drawHandle(x1, y1, 'h1');
        drawHandle(timeToX(d.t2, vr), priceToY(d.p2, vr), 'h2');
      }
    } else if (d.type === 'regchannel') {
      const i1 = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t1))));
      const i2 = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t2))));
      const startI = Math.min(i1, i2);
      const endI = Math.max(i1, i2);
      const n = endI - startI + 1;
      if (n >= 2 && st.candles.length) {
        let sumX = 0, sumY = 0, sumXY = 0, sumXX = 0;
        for (let k = 0; k < n; k++) {
          const yVal = st.candles[startI + k].c;
          sumX += k;
          sumY += yVal;
          sumXY += k * yVal;
          sumXX += k * k;
        }
        const denom = n * sumXX - sumX * sumX || 1;
        const slope = (n * sumXY - sumX * sumY) / denom;
        const intercept = (sumY - slope * sumX) / n;
        let sqErr = 0;
        for (let k = 0; k < n; k++) {
          const pred = intercept + slope * k;
          const err = st.candles[startI + k].c - pred;
          sqErr += err * err;
        }
        const std = Math.sqrt(sqErr / n);
        const mult = d.devMult || 2;
        const pStart = intercept;
        const pEnd = intercept + slope * (n - 1);

        const xStart = indexToX(startI, vr);
        const xEnd = indexToX(endI, vr);
        const yMid1 = priceToY(pStart, vr), yMid2 = priceToY(pEnd, vr);
        const yUp1 = priceToY(pStart + mult * std, vr), yUp2 = priceToY(pEnd + mult * std, vr);
        const yDn1 = priceToY(pStart - mult * std, vr), yDn2 = priceToY(pEnd - mult * std, vr);

        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.moveTo(xStart, yUp1);
        ctx.lineTo(xEnd, yUp2);
        ctx.lineTo(xEnd, yDn2);
        ctx.lineTo(xStart, yDn1);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Upper & Lower
        ctx.beginPath();
        ctx.moveTo(xStart, yUp1); ctx.lineTo(xEnd, yUp2);
        ctx.moveTo(xStart, yDn1); ctx.lineTo(xEnd, yDn2);
        ctx.stroke();

        // Midline dashed
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(xStart, yMid1); ctx.lineTo(xEnd, yMid2);
        ctx.stroke();
        ctx.restore();

        ctx.setLineDash([]);
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(d.label || `Reg Channel (±${mult}σ)`, xStart + 4, yUp1 - 4);
        if (isSelected) {
          drawHandle(xStart, yMid1, 'h1');
          drawHandle(xEnd, yMid2, 'h2');
        }
      }
    } else if (d.type === 'vp') {
      const i1 = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t1))));
      const i2 = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t2))));
      const startI = Math.min(i1, i2);
      const endI = Math.max(i1, i2);
      const xLeft = indexToX(startI, vr);
      const xRight = Math.max(xLeft + 45, indexToX(endI, vr));
      const boxW = xRight - xLeft;

      let hi = -Infinity, lo = Infinity;
      for (let i = startI; i <= endI; i++) {
        if (st.candles[i].h > hi) hi = st.candles[i].h;
        if (st.candles[i].l < lo) lo = st.candles[i].l;
      }
      if (Number.isFinite(hi) && hi > lo) {
        const rows = 24;
        const bins = new Array(rows).fill(0);
        const step = (hi - lo) / rows;
        for (let i = startI; i <= endI; i++) {
          const c = st.candles[i];
          const v = getBarVolume(c);
          const b0 = Math.max(0, Math.floor((c.l - lo) / step));
          const b1 = Math.min(rows - 1, Math.floor((c.h - lo) / step));
          const share = v / (b1 - b0 + 1);
          for (let b = b0; b <= b1; b++) bins[b] += share;
        }
        let maxBin = 0, pocIdx = 0;
        bins.forEach((val, idx) => {
          if (val > maxBin) { maxBin = val; pocIdx = idx; }
        });

        const yTop = priceToY(hi, vr);
        const yBot = priceToY(lo, vr);
        ctx.save();
        ctx.strokeStyle = 'rgba(148,163,184,0.35)';
        ctx.strokeRect(xLeft, yTop, boxW, yBot - yTop);

        for (let b = 0; b < rows; b++) {
          const p0 = lo + b * step;
          const p1 = p0 + step;
          const y0 = priceToY(p1, vr);
          const y1 = priceToY(p0, vr);
          const barLen = maxBin > 0 ? (bins[b] / maxBin) * (boxW * 0.85) : 0;
          ctx.fillStyle = b === pocIdx ? 'rgba(251, 191, 36, 0.85)' : 'rgba(56, 189, 248, 0.38)';
          ctx.fillRect(xLeft + 1, y0 + 0.5, barLen, Math.max(1.5, y1 - y0 - 1));
        }

        const pocPrice = lo + (pocIdx + 0.5) * step;
        const yPoc = priceToY(pocPrice, vr);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(xLeft, yPoc);
        ctx.lineTo(xRight, yPoc);
        ctx.stroke();

        ctx.fillStyle = '#fbbf24';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(`${d.label || 'VP'} POC: ${fmtPrice(pocPrice)}`, xLeft + 4, yTop - 4);
        ctx.restore();

        if (isSelected) {
          drawHandle(xLeft, (yTop + yBot) / 2, 'h1');
          drawHandle(xRight, (yTop + yBot) / 2, 'h2');
        }
      }
    } else if (d.type === 'box') {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.restore();
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(d.label, rx + 5, ry + 13);
      }
      if (isSelected) {
        drawHandle(x1, y1, 'h1');
        drawHandle(x2, y2, 'h2');
      }
    } else if (d.type === 'fib') {
      const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
      const left = Math.min(x1, x2), right = Math.max(x1, x2, left + 80);
      const levels = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
      ctx.font = '10px monospace';
      for (const lv of levels) {
        const p = d.p1 + (d.p2 - d.p1) * lv;
        const y = priceToY(p, vr);
        ctx.globalAlpha = (lv === 0.5 || lv === 0.618 || lv === 0.786) ? 0.95 : 0.55;
        ctx.setLineDash(lv === 0 || lv === 1 ? [] : [3, 3]);
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText(`${lv} (${fmtPrice(p)})`, left + 4, y - 3);
      }
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = 'bold 10px sans-serif';
        ctx.fillText(d.label, left + 4, priceToY(Math.max(d.p1, d.p2), vr) - 14);
      }
      if (isSelected) {
        drawHandle(x1, priceToY(d.p1, vr), 'h1');
        drawHandle(x2, priceToY(d.p2, vr), 'h2');
      }
    } else if (d.type === 'long' || d.type === 'short') {
      const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
      const left = Math.min(x1, x2);
      const right = Math.max(x1, x2, left + 36);
      const rw = right - left;
      const midX = (left + right) / 2;

      const entry = d.p1;
      const tp = d.p2;
      const defaultRisk = Math.max(Math.abs(tp - entry) * 0.5, meta().pip * 10);
      if (d.sl == null) {
        d.sl = d.type === 'long' ? entry - defaultRisk : entry + defaultRisk;
      }
      const sl = d.sl;

      const yEntry = priceToY(entry, vr);
      const yTp = priceToY(tp, vr);
      const ySl = priceToY(sl, vr);

      ctx.save();
      ctx.setLineDash([]);
      // TP Reward Box
      ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
      ctx.fillRect(left, Math.min(yEntry, yTp), rw, Math.abs(yTp - yEntry));
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
      ctx.strokeRect(left, Math.min(yEntry, yTp), rw, Math.abs(yTp - yEntry));

      // SL Risk Box
      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      ctx.fillRect(left, Math.min(yEntry, ySl), rw, Math.abs(ySl - yEntry));
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
      ctx.strokeRect(left, Math.min(yEntry, ySl), rw, Math.abs(ySl - yEntry));

      // Entry Line
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(left, yEntry);
      ctx.lineTo(right, yEntry);
      ctx.stroke();

      const rr = Math.abs(sl - entry) > 0 ? (Math.abs(tp - entry) / Math.abs(sl - entry)).toFixed(2) : '0.00';
      const title = d.label ? `${d.label} • ` : '';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(`${title}${d.type.toUpperCase()} RR 1:${rr}`, left + 4, yEntry - 4);
      ctx.restore();

      if (isSelected) {
        // 4 Handle Dinamis: Kiri (lebar/pendek + entry), Kanan (lebar/pendek + entry), Atas/Bawah TP, Atas/Bawah SL
        drawHandle(left, yEntry, 'pos_left');
        drawHandle(right, yEntry, 'pos_right');
        drawHandle(midX, yTp, 'pos_tp');
        drawHandle(midX, ySl, 'pos_sl');
      }
    } else if (d.type === 'text' || d.type === 'callout') {
      const x = timeToX(d.t1, vr), y = priceToY(d.p1, vr);
      ctx.setLineDash([]);
      const label = d.type === 'callout'
        ? `${d.label || 'Level'} (${fmtPrice(d.p1)})`
        : (d.label || d.text || 'Note');
      ctx.font = 'bold 11px sans-serif';
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.fillRect(x, y - 15, tw, 20);
      ctx.strokeStyle = col;
      ctx.strokeRect(x, y - 15, tw, 20);
      ctx.fillStyle = col;
      ctx.fillText(label, x + 6, y - 1);
      if (isSelected) drawHandle(x, y, 'h1');
    }

    ctx.restore();
  }

  function drawHandle(x, y) {
    ctx.save();
    ctx.setLineDash([]);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  // ---- Main Canvas Render ----
  function renderCanvas() {
    if (!canvas || !ctx || width <= 0 || height <= 0) return;
    const { w, totalH, mainH, subH, subs } = getLayoutMetrics();
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    const vr = getVisibleRange();
    const dispBars = buildDisplayBars(st.candles);

    // Grid & Price Axis Labels
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.lineWidth = 1;
    const steps = 6;
    for (let i = 1; i < steps; i++) {
      const y = (mainH / steps) * i;
      const p = yToPrice(y, vr);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.fillText(fmtPrice(p), w + 5, y + 3);
    }

    // Highlight axis saat sedang di-drag untuk zoom
    if (st.activeAxisDrag === 'price') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.fillRect(w, 0, PAD_RIGHT, totalH);
    } else if (st.activeAxisDrag === 'time') {
      ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
      ctx.fillRect(0, totalH, w, PAD_BOTTOM);
    }

    // Volume Overlay (bawah main chart)
    if (st.indicators.vol && dispBars.length) {
      let maxV = 0;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const v = getBarVolume(dispBars[i]);
        if (v > maxV) maxV = v;
      }
      if (maxV > 0) {
        const maxVolH = mainH * 0.18;
        const bw = Math.max(1.5, st.barWidth * 0.65);
        for (let i = vr.startIdx; i <= vr.endIdx; i++) {
          const c = dispBars[i];
          const x = indexToX(i, vr);
          const vh = (getBarVolume(c) / maxV) * maxVolH;
          ctx.fillStyle = c.c >= c.o ? 'rgba(16, 185, 129, 0.24)' : 'rgba(239, 68, 68, 0.24)';
          ctx.fillRect(x - bw / 2, mainH - vh, bw, vh);
        }
      }
    }

    // Price Series Render (Candles, Heikin, Hollow, Bars, Line, Area)
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, mainH);
    ctx.clip();

    const bodyW = Math.max(1.5, st.barWidth * 0.68);
    if (st.chartType === 'line' || st.chartType === 'area') {
      ctx.beginPath();
      let firstX = null, lastX = null;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const c = dispBars[i];
        if (!c) continue;
        const x = indexToX(i, vr);
        const y = priceToY(c.c, vr);
        if (firstX === null) { firstX = x; ctx.moveTo(x, y); }
        else ctx.lineTo(x, y);
        lastX = x;
      }
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 2;
      ctx.stroke();

      if (st.chartType === 'area' && firstX !== null && lastX !== null) {
        const grad = ctx.createLinearGradient(0, 0, 0, mainH);
        grad.addColorStop(0, 'rgba(56, 189, 248, 0.32)');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0.0)');
        ctx.lineTo(lastX, mainH);
        ctx.lineTo(firstX, mainH);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
      }
    } else {
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const c = dispBars[i];
        if (!c) continue;
        const x = indexToX(i, vr);
        const prevC = i > 0 ? dispBars[i - 1].c : c.o;
        const bull = st.chartType === 'hollow' ? c.c >= prevC : c.c >= c.o;
        const col = bull ? '#10b981' : '#ef4444';
        const yH = priceToY(c.h, vr);
        const yL = priceToY(c.l, vr);
        const yO = priceToY(c.o, vr);
        const yC = priceToY(c.c, vr);

        ctx.strokeStyle = col;
        ctx.fillStyle = col;
        ctx.lineWidth = 1.1;

        if (st.chartType === 'bar') {
          ctx.beginPath();
          ctx.moveTo(x, yH); ctx.lineTo(x, yL);
          ctx.moveTo(x - bodyW * 0.5, yO); ctx.lineTo(x, yO);
          ctx.moveTo(x, yC); ctx.lineTo(x + bodyW * 0.5, yC);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.moveTo(x, yH);
          ctx.lineTo(x, yL);
          ctx.stroke();

          const top = Math.min(yO, yC);
          const bh = Math.max(1.5, Math.abs(yC - yO));
          if (st.chartType === 'hollow' && c.c >= c.o) {
            ctx.strokeRect(x - bodyW / 2, top, bodyW, bh);
          } else {
            ctx.fillRect(x - bodyW / 2, top, bodyW, bh);
          }
        }
      }
    }

    // Overlay Indicators (MA, Bollinger Bands, VWAP)
    const closes = dispBars.map(c => c.c);
    const legendParts = [];

    if (st.indicators.ma && closes.length) {
      const ema20 = calcEMA(closes, 20);
      const sma50 = calcSMA(closes, 50);
      drawLineSeries(ema20, vr, '#38bdf8', 1.5);
      drawLineSeries(sma50, vr, '#f59e0b', 1.5);
      const lastE = ema20[ema20.length - 1];
      const lastS = sma50[sma50.length - 1];
      if (lastE != null) legendParts.push(`EMA20:${fmtPrice(lastE)}`);
      if (lastS != null) legendParts.push(`SMA50:${fmtPrice(lastS)}`);
    }

    if (st.indicators.bb && closes.length) {
      const bb = calcBB(closes, 20, 2);
      drawLineSeries(bb.upper, vr, 'rgba(56, 189, 248, 0.75)', 1.2);
      drawLineSeries(bb.basis, vr, 'rgba(251, 191, 36, 0.75)', 1.1, [3, 3]);
      drawLineSeries(bb.lower, vr, 'rgba(56, 189, 248, 0.75)', 1.2);
      const lastU = bb.upper[bb.upper.length - 1];
      if (lastU != null) legendParts.push(`BB(20,2)`);
    }

    if (st.indicators.vwap && dispBars.length) {
      const vwap = calcVWAP(dispBars);
      drawLineSeries(vwap, vr, '#c084fc', 1.8);
      const lastV = vwap[vwap.length - 1];
      if (lastV != null) legendParts.push(`VWAP:${fmtPrice(lastV)}`);
    }

    ctx.restore();

    // Legend Overlay di Kiri Atas Chart
    if (legendParts.length) {
      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 9.5px monospace';
      ctx.fillText(legendParts.join('  '), 8, 14);
    }

    // Drawings Layer
    const list = getDrawings();
    for (const d of list) drawItem(d, vr, d.id === st.selectedId);
    if (st.draft) drawItem(st.draft, vr, true);

    // Live Bid Line + Price Badge + Candle Countdown Badge
    if (st.bid > 0) {
      const yBid = Math.max(10, Math.min(mainH - 22, priceToY(st.bid, vr)));
      ctx.save();
      ctx.strokeStyle = '#38bdf8';
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.moveTo(0, yBid);
      ctx.lineTo(w, yBid);
      ctx.stroke();
      ctx.setLineDash([]);

      // Price Box
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(w + 1, yBid - 9, PAD_RIGHT - 2, 17);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(fmtPrice(st.bid), w + 4, yBid + 3);

      // Countdown Box right below Bid Price
      const cdTxt = formatCandleCountdown();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w + 1, yBid + 8, PAD_RIGHT - 2, 14);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1;
      ctx.strokeRect(w + 1, yBid + 8, PAD_RIGHT - 2, 14);
      ctx.fillStyle = '#fbbf24';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(cdTxt, w + 6, yBid + 18);
      ctx.restore();
    }

    // Render Sub-Pane Oscillators (RSI, Stochastic, MACD)
    subs.forEach((subType, idx) => {
      const topY = mainH + idx * subH;
      renderSubPane(subType, topY, subH, w, vr, dispBars, closes);
    });

    // Borders Axis Kanan & Bawah
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(w, 0); ctx.lineTo(w, totalH);
    ctx.moveTo(0, totalH); ctx.lineTo(width, totalH);
    ctx.stroke();

    // Time Axis Labels
    ctx.fillStyle = '#64748b';
    ctx.font = '10px monospace';
    const labelStep = Math.max(1, Math.floor(72 / st.barWidth));
    for (let i = vr.startIdx; i <= vr.endIdx; i += labelStep) {
      const c = dispBars[i];
      if (!c) continue;
      const x = indexToX(i, vr);
      const dt = new Date(c.t);
      const txt = st.tf === 'd1'
        ? `${dt.getDate()}/${dt.getMonth() + 1}`
        : `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      ctx.fillText(txt, x - 14, totalH + 15);
    }

    // Crosshair
    if (st.crosshair) {
      const { x, y } = st.crosshair;
      if (x >= 0 && x <= w && y >= 0 && y <= totalH) {
        ctx.save();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x, totalH);
        ctx.moveTo(0, y); ctx.lineTo(w, y);
        ctx.stroke();
        ctx.setLineDash([]);
        if (y <= mainH) {
          ctx.fillStyle = '#334155';
          ctx.fillRect(w + 1, y - 9, PAD_RIGHT - 2, 18);
          ctx.fillStyle = '#f8fafc';
          ctx.font = '10px monospace';
          ctx.fillText(fmtPrice(yToPrice(y, vr)), w + 4, y + 3);
        }
        ctx.restore();
      }
    }
  }

  function drawLineSeries(arr, vr, color, lineWidth = 1.5, dash = []) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(dash);
    ctx.beginPath();
    let started = false;
    for (let i = vr.startIdx; i <= vr.endIdx; i++) {
      const v = arr[i];
      if (v == null || !Number.isFinite(v)) continue;
      const x = indexToX(i, vr);
      const y = priceToY(v, vr);
      if (!started) { ctx.moveTo(x, y); started = true; }
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function renderSubPane(type, topY, subH, w, vr, bars, closes) {
    ctx.save();
    ctx.fillStyle = '#070b13';
    ctx.fillRect(0, topY, width, subH);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(0, topY); ctx.lineTo(width, topY);
    ctx.stroke();

    ctx.beginPath();
    ctx.rect(0, topY, w, subH);
    ctx.clip();

    const yVal = (val, minV, maxV) => topY + subH - 6 - ((val - minV) / (maxV - minV || 1)) * (subH - 16);

    if (type === 'rsi') {
      const rsi = calcRSI(closes, 14);
      const y70 = yVal(70, 0, 100);
      const y30 = yVal(30, 0, 100);
      ctx.fillStyle = 'rgba(168, 85, 247, 0.08)';
      ctx.fillRect(0, y70, w, y30 - y70);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, y70); ctx.lineTo(w, y70);
      ctx.moveTo(0, y30); ctx.lineTo(w, y30);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let started = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (rsi[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(rsi[i], 0, 100);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      const lastRsi = rsi[rsi.length - 1];
      ctx.fillStyle = '#c084fc';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`RSI(14): ${lastRsi != null ? lastRsi.toFixed(1) : '-'}`, 6, topY + 11);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('70', w + 6, y70 + 3);
      ctx.fillText('30', w + 6, y30 + 3);
    } else if (type === 'stoch') {
      const { kLine, dLine } = calcStoch(bars, 14, 3, 3);
      const y80 = yVal(80, 0, 100);
      const y20 = yVal(20, 0, 100);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, y80); ctx.lineTo(w, y80);
      ctx.moveTo(0, y20); ctx.lineTo(w, y20);
      ctx.stroke();
      ctx.setLineDash([]);

      // %K
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let s1 = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (kLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(kLine[i], 0, 100);
        if (!s1) { ctx.moveTo(x, y); s1 = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // %D
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let s2 = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (dLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(dLine[i], 0, 100);
        if (!s2) { ctx.moveTo(x, y); s2 = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      const lk = kLine[kLine.length - 1];
      const ld = dLine[dLine.length - 1];
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`STOCH: ${lk != null ? lk.toFixed(1) : '-'} / ${ld != null ? ld.toFixed(1) : '-'}`, 6, topY + 11);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('80', w + 6, y80 + 3);
      ctx.fillText('20', w + 6, y20 + 3);
    } else if (type === 'macd') {
      const { macdLine, sigLine, hist } = calcMACD(closes, 12, 26, 9);
      let minM = Infinity, maxM = -Infinity;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        [macdLine[i], sigLine[i], hist[i]].forEach(v => {
          if (v != null && Number.isFinite(v)) {
            if (v < minM) minM = v;
            if (v > maxM) maxM = v;
          }
        });
      }
      if (!Number.isFinite(minM) || minM === maxM) { minM = -1; maxM = 1; }
      const absMax = Math.max(Math.abs(minM), Math.abs(maxM)) * 1.1;
      const yZero = yVal(0, -absMax, absMax);

      const bw = Math.max(1.5, st.barWidth * 0.55);
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const hv = hist[i];
        if (hv == null) continue;
        const x = indexToX(i, vr);
        const yh = yVal(hv, -absMax, absMax);
        ctx.fillStyle = hv >= 0 ? 'rgba(16, 185, 129, 0.65)' : 'rgba(239, 68, 68, 0.65)';
        ctx.fillRect(x - bw / 2, Math.min(yZero, yh), bw, Math.max(1, Math.abs(yh - yZero)));
      }

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let sm = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (macdLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(macdLine[i], -absMax, absMax);
        if (!sm) { ctx.moveTo(x, y); sm = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let ss = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (sigLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(sigLine[i], -absMax, absMax);
        if (!ss) { ctx.moveTo(x, y); ss = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      const lm = macdLine[macdLine.length - 1];
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`MACD(12,26,9): ${lm != null ? lm.toFixed(meta().digits) : '-'}`, 6, topY + 11);
    }
  }

  // ---- Hit Test untuk Seleksi Tool & Handle Dinamis ----
  function hitTestDrawing(x, y, vr) {
    const list = getDrawings();
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      if (d.type === 'long' || d.type === 'short') {
        const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
        const left = Math.min(x1, x2);
        const right = Math.max(x1, x2, left + 36);
        const midX = (left + right) / 2;
        const yEntry = priceToY(d.p1, vr);
        const yTp = priceToY(d.p2, vr);
        const ySl = priceToY(d.sl ?? d.p1, vr);

        if (Math.hypot(x - left, y - yEntry) < 18) return { item: d, handle: 'pos_left' };
        if (Math.hypot(x - right, y - yEntry) < 18) return { item: d, handle: 'pos_right' };
        if (Math.hypot(x - midX, y - yTp) < 18) return { item: d, handle: 'pos_tp' };
        if (Math.hypot(x - midX, y - ySl) < 18) return { item: d, handle: 'pos_sl' };

        const minY = Math.min(yEntry, yTp, ySl) - 8;
        const maxY = Math.max(yEntry, yTp, ySl) + 8;
        if (x >= left - 8 && x <= right + 8 && y >= minY && y <= maxY) {
          return { item: d, handle: 'move' };
        }
      } else if (d.type === 'hline') {
        if (Math.abs(priceToY(d.p1, vr) - y) < 15) return { item: d, handle: 'move' };
      } else if (d.type === 'vline') {
        if (Math.abs(timeToX(d.t1, vr) - x) < 15) return { item: d, handle: 'move' };
      } else {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = d.t2 != null ? timeToX(d.t2, vr) : x1;
        const y2 = d.p2 != null ? priceToY(d.p2, vr) : y1;
        if (Math.hypot(x - x1, y - y1) < 18) return { item: d, handle: 'h1' };
        if (d.t2 != null && Math.hypot(x - x2, y - y2) < 18) return { item: d, handle: 'h2' };
        const minX = Math.min(x1, x2) - 10, maxX = Math.max(x1, x2) + 10;
        const minY = Math.min(y1, y2) - 10, maxY = Math.max(y1, y2) + 10;
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) return { item: d, handle: 'move' };
      }
    }
    return null;
  }

  // ---- Touch & Pointer Events (Termasuk Zoom Axis Price & Time) ----
  function bindCanvasEvents() {
    let dragging = false;
    let dragMode = null; // 'pan' | 'zoom_price' | 'zoom_time' | 'draw' | 'move' | handleName
    let startX = 0, startY = 0;
    let startOffset = 0, startPricePan = 0, startPriceZoom = 1, startBarW = 8.5;
    let pinchDist = 0;
    let moveOrig = null;
    let lastTapTime = 0, lastTapZone = '';

    function getPos(ev) {
      const rect = canvas.getBoundingClientRect();
      const t = ev.touches ? ev.touches[0] : ev;
      return { x: t.clientX - rect.left, y: t.clientY - rect.top };
    }

    canvas.addEventListener('touchstart', ev => {
      if (ev.touches.length === 2) {
        const dx = ev.touches[0].clientX - ev.touches[1].clientX;
        const dy = ev.touches[0].clientY - ev.touches[1].clientY;
        pinchDist = Math.hypot(dx, dy);
        startBarW = st.barWidth;
        return;
      }
      const pos = getPos(ev);
      onDown(pos.x, pos.y);
    }, { passive: true });

    canvas.addEventListener('touchmove', ev => {
      if (ev.touches.length === 2 && pinchDist > 0) {
        const dx = ev.touches[0].clientX - ev.touches[1].clientX;
        const dy = ev.touches[0].clientY - ev.touches[1].clientY;
        const dist = Math.hypot(dx, dy);
        st.barWidth = Math.max(2.5, Math.min(32, startBarW * (dist / pinchDist)));
        renderCanvas();
        return;
      }
      const pos = getPos(ev);
      onMove(pos.x, pos.y);
    }, { passive: true });

    canvas.addEventListener('touchend', () => {
      pinchDist = 0;
      onUp();
    });

    canvas.addEventListener('mousedown', ev => {
      const pos = getPos(ev);
      onDown(pos.x, pos.y);
    });
    window.addEventListener('mousemove', ev => {
      if (!canvas) return;
      const pos = getPos(ev);
      if (dragging) onMove(pos.x, pos.y);
      else if (isChartTabActive()) {
        st.crosshair = pos;
        renderCanvas();
      }
    });
    window.addEventListener('mouseup', () => { if (dragging) onUp(); });
    canvas.addEventListener('wheel', ev => {
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.12 : 0.88;
      st.barWidth = Math.max(2.5, Math.min(32, st.barWidth * factor));
      renderCanvas();
    }, { passive: false });

    function onDown(x, y) {
      const { w, totalH, mainH } = getLayoutMetrics();
      const now = Date.now();
      const zone = x >= w ? 'price' : y >= totalH ? 'time' : 'main';

      // Double-tap pada Price Axis atau Time Axis untuk Auto-Reset Zoom
      if (now - lastTapTime < 300 && lastTapZone === zone) {
        if (zone === 'price') {
          st.priceScaleZoom = 1;
          st.pricePanOffset = 0;
          renderCanvas();
          lastTapTime = 0;
          return;
        } else if (zone === 'time') {
          st.barWidth = 8.5;
          st.rightOffset = 7;
          renderCanvas();
          lastTapTime = 0;
          return;
        }
      }
      lastTapTime = now;
      lastTapZone = zone;

      dragging = true;
      startX = x;
      startY = y;
      st.crosshair = { x, y };

      // 1. Sentuh pinggir kanan (Price Axis) -> Vertical Zoom In/Out
      if (x >= w) {
        dragMode = 'zoom_price';
        st.activeAxisDrag = 'price';
        startPriceZoom = st.priceScaleZoom;
        renderCanvas();
        return;
      }

      // 2. Sentuh bagian bawah (Time Axis) -> Horizontal Zoom In/Out
      if (y >= totalH) {
        dragMode = 'zoom_time';
        st.activeAxisDrag = 'time';
        startBarW = st.barWidth;
        renderCanvas();
        return;
      }

      const vr = getVisibleRange();
      const t = xToTime(x, vr);
      const p = yToPrice(y, vr);

      if (st.tool === 'cursor') {
        const hit = hitTestDrawing(x, y, vr);
        if (hit) {
          st.selectedId = hit.item.id;
          dragMode = hit.handle;
          moveOrig = { ...hit.item, startT: t, startP: p };
          updateSelectionToolbar();
        } else {
          st.selectedId = null;
          dragMode = 'pan';
          startOffset = st.rightOffset;
          startPricePan = st.pricePanOffset;
          updateSelectionToolbar();
        }
      } else if (st.tool === 'hline') {
        const item = { id: 'd-' + Date.now(), type: 'hline', p1: p, color: st.color, label: '' };
        getDrawings().push(item);
        st.selectedId = item.id;
        st.tool = 'cursor';
        updateToolButtons();
        updateSelectionToolbar();
        scheduleSaveDrawings();
        dragging = false;
      } else if (st.tool === 'vline') {
        const item = { id: 'd-' + Date.now(), type: 'vline', t1: t, color: st.color, label: '' };
        getDrawings().push(item);
        st.selectedId = item.id;
        st.tool = 'cursor';
        updateToolButtons();
        updateSelectionToolbar();
        scheduleSaveDrawings();
        dragging = false;
      } else if (st.tool === 'text' || st.tool === 'callout') {
        const txt = prompt('Masukkan teks / nama catatan:', st.tool === 'callout' ? 'Key Level' : 'OB / Liquidity');
        if (txt) {
          const item = { id: 'd-' + Date.now(), type: st.tool, t1: t, p1: p, label: txt, text: txt, color: st.color };
          getDrawings().push(item);
          st.selectedId = item.id;
          updateSelectionToolbar();
          scheduleSaveDrawings();
        }
        st.tool = 'cursor';
        updateToolButtons();
        dragging = false;
      } else {
        dragMode = 'draw';
        const tfMs = TF_MS[st.tf] || 900e3;
        const defaultWidthT = tfMs * 12;
        const pip = meta().pip || 0.01;
        const deltaP = pip * 25;
        st.draft = {
          id: 'd-' + Date.now(),
          type: st.tool,
          t1: t,
          p1: p,
          t2: t + defaultWidthT,
          p2: st.tool === 'short' ? p - deltaP * 2 : p + deltaP * 2,
          sl: st.tool === 'long' ? p - deltaP : st.tool === 'short' ? p + deltaP : undefined,
          color: st.color,
          label: '',
        };
      }
      renderCanvas();
    }

    function onMove(x, y) {
      if (!dragging) return;
      st.crosshair = { x, y };
      const { mainH } = getLayoutMetrics();

      if (dragMode === 'zoom_price') {
        const dy = y - startY;
        const factor = Math.exp(dy * 0.008);
        st.priceScaleZoom = Math.max(0.2, Math.min(5, startPriceZoom * factor));
        renderCanvas();
        return;
      }

      if (dragMode === 'zoom_time') {
        const dx = x - startX;
        const factor = Math.exp(-dx * 0.008);
        st.barWidth = Math.max(2.5, Math.min(32, startBarW * factor));
        renderCanvas();
        return;
      }

      const vr = getVisibleRange();
      if (dragMode === 'pan') {
        const dx = x - startX;
        const dy = y - startY;
        st.rightOffset = Math.max(-15, Math.min(st.candles.length - 4, startOffset + dx / st.barWidth));
        const priceSpan = vr.maxP - vr.minP;
        st.pricePanOffset = startPricePan + (dy / mainH) * priceSpan;
      } else if (dragMode === 'draw' && st.draft) {
        st.draft.t2 = xToTime(x, vr);
        st.draft.p2 = yToPrice(y, vr);
        if (st.draft.type === 'long' || st.draft.type === 'short') {
          const risk = Math.max(Math.abs(st.draft.p2 - st.draft.p1) * 0.5, meta().pip * 5);
          st.draft.sl = st.draft.type === 'long' ? st.draft.p1 - risk : st.draft.p1 + risk;
        }
      } else if (moveOrig) {
        const d = getDrawings().find(item => item.id === moveOrig.id);
        if (d) {
          const curT = xToTime(x, vr);
          const curP = yToPrice(y, vr);
          const dt = curT - moveOrig.startT;
          const dp = curP - moveOrig.startP;

          if (dragMode === 'move') {
            if (d.p1 != null) d.p1 = moveOrig.p1 + dp;
            if (d.p2 != null) d.p2 = moveOrig.p2 + dp;
            if (d.sl != null) d.sl = moveOrig.sl + dp;
            if (d.t1 != null) d.t1 = moveOrig.t1 + dt;
            if (d.t2 != null) d.t2 = moveOrig.t2 + dt;
          } else if (dragMode === 'h1') {
            d.t1 = curT;
            d.p1 = curP;
          } else if (dragMode === 'h2') {
            d.t2 = curT;
            d.p2 = curP;
          } else if (dragMode === 'pos_left') {
            // Lebar/pendekkan sisi kiri + geser Entry
            if (moveOrig.t1 <= moveOrig.t2) d.t1 = curT;
            else d.t2 = curT;
            d.p1 = curP;
          } else if (dragMode === 'pos_right') {
            // Lebar/pendekkan sisi kanan + geser Entry
            if (moveOrig.t2 >= moveOrig.t1) d.t2 = curT;
            else d.t1 = curT;
            d.p1 = curP;
          } else if (dragMode === 'pos_tp') {
            d.p2 = curP;
          } else if (dragMode === 'pos_sl') {
            d.sl = curP;
          }
        }
      }
      renderCanvas();
    }

    function onUp() {
      st.activeAxisDrag = null;
      if (dragMode === 'draw' && st.draft) {
        getDrawings().push(st.draft);
        st.selectedId = st.draft.id;
        st.draft = null;
        st.tool = 'cursor';
        updateToolButtons();
        updateSelectionToolbar();
        scheduleSaveDrawings();
      } else if (dragMode && dragMode !== 'pan' && dragMode !== 'zoom_price' && dragMode !== 'zoom_time' && moveOrig) {
        scheduleSaveDrawings();
      }
      dragging = false;
      dragMode = null;
      moveOrig = null;
      renderCanvas();
    }
  }

  // ---- Edit Tool Modal (Seperti TradingView) ----
  function openEditToolModal() {
    if (!st.selectedId) return;
    const d = getDrawings().find(item => item.id === st.selectedId);
    if (!d) return;

    let modal = document.getElementById('alu-ct-edit-modal');
    if (modal) modal.remove();

    const isPos = d.type === 'long' || d.type === 'short';
    const hasP1 = d.p1 != null;
    const hasP2 = d.p2 != null && !isPos;

    modal = document.createElement('div');
    modal.id = 'alu-ct-edit-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.85);display:flex;align-items:center;justify-content:center;padding:16px;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="width:100%;max-width:340px;background:#0f172a;border:1px solid #334155;border-radius:16px;padding:14px;color:#f8fafc;box-shadow:0 20px 40px rgba(0,0,0,0.6);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <strong style="font-size:13px;color:#fbbf24;">✎ Edit Tool (${d.type.toUpperCase()})</strong>
          <button id="alu-ed-close" style="background:#1e293b;color:#fff;border:none;border-radius:6px;padding:4px 9px;font-weight:700;">✕</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:8px;font-size:11px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Nama / Label Zona</label>
            <input id="alu-ed-label" type="text" value="${(d.label || d.text || '').replace(/"/g, '&quot;')}" placeholder="Contoh: OB H1 / BSL / Setup Buy..."
              style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-size:12px;">
          </div>

          ${isPos ? `
            <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
              <div>
                <label style="color:#94a3b8;display:block;margin-bottom:2px;">Entry</label>
                <input id="alu-ed-p1" type="number" step="any" value="${d.p1}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
              </div>
              <div>
                <label style="color:#34d399;display:block;margin-bottom:2px;">Take Profit</label>
                <input id="alu-ed-p2" type="number" step="any" value="${d.p2}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#34d399;font-family:monospace;">
              </div>
              <div>
                <label style="color:#f87171;display:block;margin-bottom:2px;">Stop Loss</label>
                <input id="alu-ed-sl" type="number" step="any" value="${d.sl ?? ''}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#f87171;font-family:monospace;">
              </div>
            </div>
          ` : hasP1 ? `
            <div style="display:grid;grid-template-columns:${hasP2 ? '1fr 1fr' : '1fr'};gap:6px;">
              <div>
                <label style="color:#94a3b8;display:block;margin-bottom:2px;">Harga 1</label>
                <input id="alu-ed-p1" type="number" step="any" value="${d.p1}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
              </div>
              ${hasP2 ? `
                <div>
                  <label style="color:#94a3b8;display:block;margin-bottom:2px;">Harga 2</label>
                  <input id="alu-ed-p2" type="number" step="any" value="${d.p2}" style="width:100%;box-sizing:border-box;padding:6px;border-radius:6px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
                </div>
              ` : ''}
            </div>
          ` : ''}

          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:4px;">Warna & Gaya Garis</label>
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
              <div style="display:flex;gap:6px;">
                ${PALETTE.map(c => `<button type="button" class="alu-ed-col" data-c="${c}" style="width:22px;height:22px;border-radius:50%;border:2px solid ${(d.color || '#f59e0b') === c ? '#fff' : '#334155'};background:${c};"></button>`).join('')}
              </div>
              <label style="display:flex;align-items:center;gap:4px;color:#cbd5e1;cursor:pointer;">
                <input id="alu-ed-dash" type="checkbox" ${d.dashed ? 'checked' : ''}> Dashed
              </label>
            </div>
          </div>

          <div style="display:flex;gap:8px;margin-top:6px;">
            <button id="alu-ed-save" style="flex:1;padding:8px;border-radius:8px;border:none;background:#fbbf24;color:#090d16;font-weight:800;font-size:12px;">Simpan</button>
            <button id="alu-ed-del" style="padding:8px 12px;border-radius:8px;border:1px solid #7f1d1d;background:#450a0a;color:#fca5a5;font-weight:700;font-size:12px;">Hapus</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    let pickedColor = d.color || '#f59e0b';
    modal.querySelectorAll('.alu-ed-col').forEach(btn => {
      btn.onclick = () => {
        pickedColor = btn.dataset.c;
        modal.querySelectorAll('.alu-ed-col').forEach(b => {
          b.style.borderColor = b.dataset.c === pickedColor ? '#fff' : '#334155';
        });
      };
    });

    modal.querySelector('#alu-ed-close').onclick = () => modal.remove();
    modal.querySelector('#alu-ed-del').onclick = () => {
      st.drawingsBySymbol[st.symbol] = getDrawings().filter(x => x.id !== d.id);
      st.selectedId = null;
      updateSelectionToolbar();
      scheduleSaveDrawings();
      renderCanvas();
      modal.remove();
    };
    modal.querySelector('#alu-ed-save').onclick = () => {
      const lbl = modal.querySelector('#alu-ed-label').value.trim();
      d.label = lbl;
      if (d.type === 'text' || d.type === 'callout') d.text = lbl || 'Note';
      d.color = pickedColor;
      d.dashed = modal.querySelector('#alu-ed-dash').checked;

      const p1El = modal.querySelector('#alu-ed-p1');
      const p2El = modal.querySelector('#alu-ed-p2');
      const slEl = modal.querySelector('#alu-ed-sl');
      if (p1El && Number.isFinite(parseFloat(p1El.value))) d.p1 = parseFloat(p1El.value);
      if (p2El && Number.isFinite(parseFloat(p2El.value))) d.p2 = parseFloat(p2El.value);
      if (slEl && Number.isFinite(parseFloat(slEl.value))) d.sl = parseFloat(slEl.value);

      scheduleSaveDrawings();
      renderCanvas();
      modal.remove();
    };
  }

  function cloneSelectedTool() {
    if (!st.selectedId) return;
    const orig = getDrawings().find(x => x.id === st.selectedId);
    if (!orig) return;
    const pip = meta().pip || 0.01;
    const tfMs = TF_MS[st.tf] || 900e3;
    const copy = JSON.parse(JSON.stringify(orig));
    copy.id = 'd-' + Date.now();
    if (copy.p1 != null) copy.p1 += pip * 15;
    if (copy.p2 != null) copy.p2 += pip * 15;
    if (copy.sl != null) copy.sl += pip * 15;
    if (copy.t1 != null) copy.t1 += tfMs * 3;
    if (copy.t2 != null) copy.t2 += tfMs * 3;
    getDrawings().push(copy);
    st.selectedId = copy.id;
    scheduleSaveDrawings();
    renderCanvas();
  }

  // ---- UI DOM & Popover Menus ----
  function updatePriceHeader() {
    const symEl = document.getElementById('alu-ct-sym');
    const bidEl = document.getElementById('alu-ct-bid');
    const catEl = document.getElementById('alu-ct-cat');
    if (symEl) symEl.textContent = st.symbol;
    if (bidEl) bidEl.textContent = st.bid > 0 ? fmtPrice(st.bid) : 'Loading...';
    if (catEl) catEl.textContent = meta().category || 'FXOPEN';
  }

  function updateBadges() {
    const wsEl = document.getElementById('alu-ct-ws');
    const syncEl = document.getElementById('alu-ct-sync');
    if (wsEl) {
      wsEl.textContent = st.wsStatus;
      wsEl.style.color = st.wsStatus === 'WS LIVE' ? '#10b981' : '#f59e0b';
    }
    if (syncEl) syncEl.textContent = st.syncStatus;
  }

  function updateTfButtons() {
    document.querySelectorAll('.alu-ct-tf').forEach(btn => {
      const active = btn.dataset.tf === st.tf;
      btn.style.background = active ? '#fbbf24' : 'rgba(30,41,59,0.8)';
      btn.style.color = active ? '#090d16' : '#cbd5e1';
      btn.style.fontWeight = active ? '800' : '600';
    });
  }

  function updateToolButtons() {
    const curBtn = document.getElementById('alu-ct-cursor-btn');
    if (curBtn) {
      const active = st.tool === 'cursor';
      curBtn.style.background = active ? '#38bdf8' : 'rgba(30,41,59,0.9)';
      curBtn.style.color = active ? '#090d16' : '#e2e8f0';
    }
    document.querySelectorAll('.alu-ct-grpbtn').forEach(btn => {
      const grp = TOOL_GROUPS.find(g => g.id === btn.dataset.grp);
      const isMatch = grp && grp.items.some(it => it.id === st.tool);
      btn.style.background = isMatch ? '#38bdf8' : 'rgba(30,41,59,0.9)';
      btn.style.color = isMatch ? '#090d16' : '#e2e8f0';
    });
  }

  function updateSelectionToolbar() {
    const bar = document.getElementById('alu-ct-selbar');
    if (!bar) return;
    bar.style.display = st.selectedId ? 'flex' : 'none';
  }

  function closeAllPopovers() {
    ['alu-ct-ind-pop', 'alu-ct-type-pop', 'alu-ct-grp-pop'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.remove();
    });
  }

  function toggleChartTypePopover(anchorBtn) {
    const existing = document.getElementById('alu-ct-type-pop');
    closeAllPopovers();
    if (existing) return;

    const pop = document.createElement('div');
    pop.id = 'alu-ct-type-pop';
    pop.style.cssText = 'position:absolute;top:44px;left:110px;z-index:60;background:#0f172a;border:1px solid #334155;border-radius:12px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:130px;box-shadow:0 12px 28px rgba(0,0,0,0.65);';
    pop.innerHTML = CHART_TYPES.map(t => `
      <button data-ctype="${t.id}" style="text-align:left;padding:7px 10px;border-radius:8px;border:none;background:${st.chartType === t.id ? '#fbbf24' : 'transparent'};color:${st.chartType === t.id ? '#090d16' : '#f1f5f9'};font-size:11px;font-weight:700;cursor:pointer;">
        ${t.label}
      </button>
    `).join('');
    document.getElementById('alu-ct-root').appendChild(pop);

    pop.querySelectorAll('[data-ctype]').forEach(b => {
      b.onclick = () => {
        st.chartType = b.dataset.ctype;
        saveLocalState();
        const lbl = CHART_TYPES.find(x => x.id === st.chartType)?.label || 'Candles';
        if (anchorBtn) anchorBtn.textContent = lbl + ' ▾';
        closeAllPopovers();
        renderCanvas();
      };
    });
  }

  function toggleIndicatorsPopover() {
    const existing = document.getElementById('alu-ct-ind-pop');
    closeAllPopovers();
    if (existing) return;

    const pop = document.createElement('div');
    pop.id = 'alu-ct-ind-pop';
    pop.style.cssText = 'position:absolute;top:44px;right:10px;z-index:60;background:#0f172a;border:1px solid #334155;border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:5px;min-width:225px;box-shadow:0 12px 28px rgba(0,0,0,0.65);';
    pop.innerHTML = `
      <div style="font-size:10px;font-weight:800;color:#fbbf24;padding:2px 4px;border-bottom:1px solid #1e293b;">INDIKATOR TEKNIKAL</div>
      ${INDICATORS_LIST.map(ind => `
        <label style="display:flex;align-items:center;justify-content:space-between;padding:6px 8px;border-radius:8px;background:#090d16;font-size:11px;color:#e2e8f0;cursor:pointer;">
          <span>${ind.label}</span>
          <input type="checkbox" data-ind="${ind.id}" ${st.indicators[ind.id] ? 'checked' : ''} style="accent-color:#fbbf24;width:15px;height:15px;">
        </label>
      `).join('')}
    `;
    document.getElementById('alu-ct-root').appendChild(pop);

    pop.querySelectorAll('[data-ind]').forEach(chk => {
      chk.onchange = () => {
        st.indicators[chk.dataset.ind] = chk.checked;
        saveLocalState();
        resizeCanvas();
      };
    });
  }

  function toggleToolGroupPopover(grpId) {
    const existing = document.getElementById('alu-ct-grp-pop');
    const prevGrp = existing ? existing.dataset.grp : '';
    closeAllPopovers();
    if (existing && prevGrp === grpId) return;

    const grp = TOOL_GROUPS.find(g => g.id === grpId);
    if (!grp) return;

    const pop = document.createElement('div');
    pop.id = 'alu-ct-grp-pop';
    pop.dataset.grp = grpId;
    pop.style.cssText = 'position:absolute;bottom:48px;left:10px;z-index:60;background:#0f172a;border:1px solid #334155;border-radius:12px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:190px;box-shadow:0 12px 28px rgba(0,0,0,0.7);';
    pop.innerHTML = grp.items.map(it => `
      <button data-pick-tool="${it.id}" style="display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:8px;border:none;background:${st.tool === it.id ? '#38bdf8' : '#090d16'};color:${st.tool === it.id ? '#090d16' : '#f8fafc'};font-size:11.5px;font-weight:700;text-align:left;cursor:pointer;">
        <span style="width:18px;text-align:center;">${it.icon}</span>
        <span>${it.label}</span>
      </button>
    `).join('');
    document.getElementById('alu-ct-root').appendChild(pop);

    pop.querySelectorAll('[data-pick-tool]').forEach(btn => {
      btn.onclick = () => {
        st.tool = btn.dataset.pickTool;
        updateToolButtons();
        closeAllPopovers();
      };
    });
  }

  function openSymbolModal() {
    closeAllPopovers();
    let modal = document.getElementById('alu-ct-modal');
    if (modal) { modal.style.display = 'flex'; renderSymbolList('', 'ALL'); return; }

    modal = document.createElement('div');
    modal.id = 'alu-ct-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.94);display:flex;flex-direction:column;padding:14px;color:#f8fafc;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong style="font-size:15px;">Chart-Z • Pilih Pair FXOpen (<span id="alu-ct-count">0</span>)</strong>
        <button id="alu-ct-close" style="background:#1e293b;color:#fff;border:none;border-radius:8px;padding:6px 12px;font-weight:700;">✕</button>
      </div>
      <input id="alu-ct-search" type="text" placeholder="Cari 685 pair (XAUUSD, US30, EURJPY, AAPL, BTCUSD)..."
        style="width:100%;box-sizing:border-box;padding:10px 12px;border-radius:10px;border:1px solid #334155;background:#0f172a;color:#fff;font-size:14px;margin-bottom:8px;outline:none;" />
      <div id="alu-ct-cats" style="display:flex;gap:6px;overflow-x:auto;padding-bottom:8px;margin-bottom:6px;">
        ${['FAV', 'ALL', 'METALS', 'FOREX', 'CRYPTO', 'INDICES', 'COMMODITIES', 'STOCKS']
          .map(c => `<button class="alu-ct-catbtn" data-cat="${c}" style="padding:5px 10px;border-radius:999px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:11px;white-space:nowrap;">${c}</button>`).join('')}
      </div>
      <div id="alu-ct-list" style="flex:1;overflow-y:auto;display:flex;flex-direction:column;gap:6px;"></div>
    `;
    document.body.appendChild(modal);

    let activeCat = 'ALL';
    const searchEl = modal.querySelector('#alu-ct-search');
    modal.querySelector('#alu-ct-close').onclick = () => { modal.style.display = 'none'; };
    searchEl.oninput = () => renderSymbolList(searchEl.value, activeCat);
    modal.querySelectorAll('.alu-ct-catbtn').forEach(b => {
      b.onclick = () => {
        activeCat = b.dataset.cat;
        renderSymbolList(searchEl.value, activeCat);
      };
    });
    renderSymbolList('', 'ALL');
  }

  function renderSymbolList(query, cat) {
    const listEl = document.getElementById('alu-ct-list');
    const countEl = document.getElementById('alu-ct-count');
    if (!listEl) return;
    const reg = window.__aluChartMarkets;
    const allKeys = reg ? reg.keys : ['XAUUSD', 'BTCUSD'];
    const favs = new Set(reg ? reg.getFavorites() : []);
    if (countEl) countEl.textContent = allKeys.length;

    const q = String(query || '').trim().toUpperCase();
    const filtered = allKeys.filter(sym => {
      const m = reg ? reg.getMeta(sym) : { category: 'ALL', desc: sym };
      if (cat === 'FAV' && !favs.has(sym)) return false;
      if (cat !== 'ALL' && cat !== 'FAV' && m.category !== cat) return false;
      if (q && !sym.toUpperCase().includes(q) && !(m.desc || '').toUpperCase().includes(q)) return false;
      return true;
    }).slice(0, 150);

    listEl.innerHTML = filtered.map(sym => {
      const m = reg ? reg.getMeta(sym) : { category: '', desc: sym };
      const isFav = favs.has(sym);
      return `
        <div class="alu-ct-row" data-sym="${sym}" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:#0f172a;border:1px solid ${sym === st.symbol ? '#fbbf24' : '#1e293b'};">
          <div>
            <div style="font-weight:700;font-size:14px;">${sym} <span style="font-size:10px;color:#94a3b8;font-weight:400;">${m.category}</span></div>
            <div style="font-size:11px;color:#64748b;">${m.desc}</div>
          </div>
          <button class="alu-ct-fav" data-fav="${sym}" style="background:none;border:none;font-size:18px;color:${isFav ? '#fbbf24' : '#475569'};padding:4px 8px;">★</button>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('.alu-ct-row').forEach(row => {
      row.onclick = ev => {
        if (ev.target && ev.target.dataset && ev.target.dataset.fav) return;
        const sym = row.dataset.sym;
        document.getElementById('alu-ct-modal').style.display = 'none';
        selectSymbol(sym);
      };
    });
    listEl.querySelectorAll('.alu-ct-fav').forEach(btn => {
      btn.onclick = ev => {
        ev.stopPropagation();
        if (reg) reg.toggleFavorite(btn.dataset.fav);
        renderSymbolList(query, cat);
      };
    });
  }

  function resizeCanvas() {
    const wrap = document.getElementById('alu-ct-wrap');
    if (!wrap || !canvas || !ctx) return;
    const rect = wrap.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      const dpr = window.devicePixelRatio || 1;
      width = rect.width;
      height = rect.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderCanvas();
    }
  }

  function mountChartTab() {
    const container = document.getElementById('pane-chart');
    if (!container || container.dataset.mounted) return;
    container.dataset.mounted = '1';

    const curTypeLabel = CHART_TYPES.find(x => x.id === st.chartType)?.label || 'Candles';

    container.innerHTML = `
      <div id="alu-ct-root" style="position:relative;display:flex;flex-direction:column;height:calc(100dvh - 78px);min-height:460px;background:#090d16;color:#f8fafc;font-family:sans-serif;user-select:none;border-radius:16px;overflow:hidden;border:1px solid rgba(255,255,255,0.08);">
        <!-- Header Bar Chart-Z -->
        <div style="display:flex;justify-content:space-between;align-items:center;padding:7px 9px;background:#0f172a;border-bottom:1px solid #1e293b;gap:6px;">
          <div style="display:flex;align-items:center;gap:5px;">
            <button id="alu-ct-picker" style="display:flex;align-items:center;gap:5px;background:#1e293b;color:#fff;border:1px solid #334155;border-radius:8px;padding:5px 9px;font-weight:800;font-size:12px;">
              <span id="alu-ct-sym">${st.symbol}</span>
              <span id="alu-ct-cat" style="font-size:8.5px;padding:1px 4px;border-radius:4px;background:#334155;color:#cbd5e1;">FXOPEN</span>
              <span>▾</span>
            </button>
            <button id="alu-ct-typebtn" style="background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:8px;padding:5px 8px;font-size:11px;font-weight:700;">
              ${curTypeLabel} ▾
            </button>
            <button id="alu-ct-indbtn" style="background:#1e293b;color:#fbbf24;border:1px solid #334155;border-radius:8px;padding:5px 8px;font-size:11px;font-weight:700;">
              ƒx Indikator
            </button>
          </div>
          <div style="text-align:right;">
            <div id="alu-ct-bid" style="font-family:monospace;font-weight:800;font-size:13.5px;color:#38bdf8;line-height:1.1;">-</div>
            <div style="font-size:8px;display:flex;gap:5px;justify-content:flex-end;">
              <span id="alu-ct-ws" style="color:#f59e0b;font-weight:700;">CONNECTING</span>
              <span id="alu-ct-sync" style="color:#94a3b8;">SYNCED</span>
            </div>
          </div>
        </div>

        <!-- Timeframe Bar -->
        <div style="display:flex;gap:4px;padding:5px 8px;background:#0b1120;border-bottom:1px solid #1e293b;overflow-x:auto;align-items:center;">
          ${TFS.map(tf => `<button class="alu-ct-tf" data-tf="${tf}" style="padding:3.5px 8px;border-radius:6px;border:none;font-size:10.5px;text-transform:uppercase;">${tf}</button>`).join('')}
          <button id="alu-ct-reset" style="margin-left:auto;padding:3.5px 8px;border-radius:6px;border:1px solid #334155;background:transparent;color:#94a3b8;font-size:10px;font-weight:700;">Auto</button>
        </div>

        <!-- Main Canvas Wrap -->
        <div id="alu-ct-wrap" style="flex:1;position:relative;overflow:hidden;">
          <canvas id="alu-ct-canvas" style="display:block;width:100%;height:100%;touch-action:none;"></canvas>

          <!-- Floating Edit/Clone/Delete Toolbar saat Tool Dipilih -->
          <div id="alu-ct-selbar" style="display:none;position:absolute;top:24px;left:8px;z-index:25;background:rgba(15,23,42,0.95);border:1px solid #38bdf8;border-radius:10px;padding:4px 6px;gap:5px;align-items:center;box-shadow:0 8px 20px rgba(0,0,0,0.6);">
            <button id="alu-ct-editbtn" style="padding:4px 8px;border-radius:6px;border:none;background:#fbbf24;color:#090d16;font-size:10.5px;font-weight:800;">✎ Edit</button>
            <button id="alu-ct-clonebtn" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:10.5px;font-weight:700;">⧉ Clone</button>
            <button id="alu-ct-del" style="padding:4px 8px;border-radius:6px;border:1px solid #7f1d1d;background:#450a0a;color:#fca5a5;font-size:10.5px;font-weight:700;">🗑</button>
          </div>
        </div>

        <!-- Grouped Drawing Toolbar (TradingView-Style) -->
        <div style="display:flex;align-items:center;gap:4px;padding:5px 7px;background:#0f172a;border-top:1px solid #1e293b;overflow-x:auto;">
          <button id="alu-ct-cursor-btn" style="padding:5px 8px;border-radius:8px;border:1px solid #334155;font-size:11px;font-weight:700;white-space:nowrap;">✛</button>
          ${TOOL_GROUPS.map(g => `
            <button class="alu-ct-grpbtn" data-grp="${g.id}" style="padding:5px 8px;border-radius:8px;border:1px solid #334155;font-size:10.5px;font-weight:700;white-space:nowrap;">
              ${g.icon} ${g.label} ▴
            </button>
          `).join('')}
          <div style="display:flex;gap:3px;margin-left:3px;">
            ${PALETTE.slice(0, 4).map(c => `<button class="alu-ct-col" data-col="${c}" style="width:16px;height:16px;border-radius:50%;border:1px solid #475569;background:${c};"></button>`).join('')}
          </div>
          <button id="alu-ct-clear" style="margin-left:auto;padding:5px 8px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;white-space:nowrap;">Clear</button>
        </div>
      </div>
    `;

    canvas = document.getElementById('alu-ct-canvas');
    ctx = canvas.getContext('2d');
    new ResizeObserver(resizeCanvas).observe(document.getElementById('alu-ct-wrap'));

    document.getElementById('alu-ct-picker').onclick = openSymbolModal;
    document.getElementById('alu-ct-typebtn').onclick = e => toggleChartTypePopover(e.currentTarget);
    document.getElementById('alu-ct-indbtn').onclick = toggleIndicatorsPopover;
    document.getElementById('alu-ct-reset').onclick = () => {
      st.barWidth = 8.5;
      st.rightOffset = 7;
      st.priceScaleZoom = 1;
      st.pricePanOffset = 0;
      renderCanvas();
    };
    document.querySelectorAll('.alu-ct-tf').forEach(b => { b.onclick = () => selectTf(b.dataset.tf); });
    document.getElementById('alu-ct-cursor-btn').onclick = () => {
      st.tool = 'cursor';
      updateToolButtons();
      closeAllPopovers();
    };
    document.querySelectorAll('.alu-ct-grpbtn').forEach(b => {
      b.onclick = () => toggleToolGroupPopover(b.dataset.grp);
    });
    document.querySelectorAll('.alu-ct-col').forEach(b => {
      b.onclick = () => {
        st.color = b.dataset.col;
        saveLocalState();
        if (st.selectedId) {
          const d = getDrawings().find(x => x.id === st.selectedId);
          if (d) { d.color = st.color; scheduleSaveDrawings(); renderCanvas(); }
        }
      };
    });

    document.getElementById('alu-ct-editbtn').onclick = openEditToolModal;
    document.getElementById('alu-ct-clonebtn').onclick = cloneSelectedTool;
    document.getElementById('alu-ct-del').onclick = () => {
      if (!st.selectedId) return;
      st.drawingsBySymbol[st.symbol] = getDrawings().filter(x => x.id !== st.selectedId);
      st.selectedId = null;
      updateSelectionToolbar();
      scheduleSaveDrawings();
      renderCanvas();
    };
    document.getElementById('alu-ct-clear').onclick = () => {
      if (!confirm(`Hapus semua coretan di ${st.symbol}?`)) return;
      st.drawingsBySymbol[st.symbol] = [];
      st.selectedId = null;
      updateSelectionToolbar();
      scheduleSaveDrawings();
      renderCanvas();
    };

    // Update countdown setiap 250ms agar detik selalu akurat
    setInterval(() => {
      if (isChartTabActive() && st.bid > 0) renderCanvas();
    }, 250);

    bindCanvasEvents();
    updateTfButtons();
    updateToolButtons();
    updatePriceHeader();
    loadCandles();
    loadDrawingsFromGitHub();
    connectChartWs();
  }

  window.__aluChartTab = {
    mount: mountChartTab,
    onShow() {
      mountChartTab();
      setTimeout(resizeCanvas, 50);
      if (!st.candles.length) loadCandles();
    },
    selectSymbol,
    selectTf,
    reloadDrawings: loadDrawingsFromGitHub,
  };

  window.addEventListener('load', () => setTimeout(mountChartTab, 400));
  setTimeout(mountChartTab, 900);
})();
