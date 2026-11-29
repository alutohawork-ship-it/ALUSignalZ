// chart-tab-fix.js — Chart-Z Pro v3 (1:1 Dynamic Pointer Pan/Zoom, Unlimited Click-to-Add Indicators + Settings, Fullscreen Landscape/Desktop, Grouped Tools & GitHub Sync)
(function () {
  const STATE_KEY = 'alu_chart_z_state_v3';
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

  const INDICATOR_CATALOG = [
    { type: 'ma', name: 'Moving Average (MA / EMA)', pane: 'overlay' },
    { type: 'bb', name: 'Bollinger Bands (BB)', pane: 'overlay' },
    { type: 'vwap', name: 'VWAP (Session)', pane: 'overlay' },
    { type: 'vol', name: 'Volume Histogram', pane: 'overlay' },
    { type: 'rsi', name: 'RSI (Relative Strength)', pane: 'sub' },
    { type: 'stoch', name: 'Stochastic Oscillator', pane: 'sub' },
    { type: 'macd', name: 'MACD (12, 26, 9)', pane: 'sub' },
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

  const PALETTE = ['#38bdf8', '#fbbf24', '#10b981', '#ef4444', '#a855f7', '#f97316', '#ffffff'];

  const DEFAULT_INDICATORS = [
    { uid: 'ind-def-1', type: 'ma', params: { period: 20, method: 'EMA' }, color: '#38bdf8' },
    { uid: 'ind-def-2', type: 'ma', params: { period: 50, method: 'SMA' }, color: '#f59e0b' },
    { uid: 'ind-def-3', type: 'vol', params: { heightPct: 18 }, color: '#10b981' },
  ];

  let savedState = {};
  try { savedState = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) {}

  const st = {
    symbol: savedState.symbol || 'XAUUSD',
    tf: savedState.tf || 'm15',
    chartType: savedState.chartType || 'candle',
    activeIndicators: Array.isArray(savedState.activeIndicators) ? savedState.activeIndicators : DEFAULT_INDICATORS,
    candles: [],
    bid: 0,
    ask: 0,
    wsStatus: 'CONNECTING',
    syncStatus: 'SYNCED',
    tool: 'cursor',
    color: savedState.color || '#38bdf8',
    drawingsBySymbol: {},
    selectedId: null,
    draft: null,
    barWidth: 8.5,
    rightOffset: 7,
    priceScaleZoom: 1,
    pricePanOffset: 0,
    crosshair: null,
    activeAxisDrag: null,
  };

  function saveLocalState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({
        symbol: st.symbol,
        tf: st.tf,
        chartType: st.chartType,
        activeIndicators: st.activeIndicators,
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

  function formatIndicatorTitle(ind) {
    const p = ind.params || {};
    if (ind.type === 'ma') return `${p.method || 'EMA'}(${p.period || 20})`;
    if (ind.type === 'bb') return `BB(${p.period || 20},${p.mult || 2})`;
    if (ind.type === 'vwap') return 'VWAP';
    if (ind.type === 'vol') return 'VOL';
    if (ind.type === 'rsi') return `RSI(${p.period || 14})`;
    if (ind.type === 'stoch') return `STOCH(${p.kPeriod || 14},${p.smoothK || 3},${p.dPeriod || 3})`;
    if (ind.type === 'macd') return `MACD(${p.fast || 12},${p.slow || 26},${p.sig || 9})`;
    return ind.type.toUpperCase();
  }

  function addIndicatorInstance(type) {
    const existingOfType = st.activeIndicators.filter(x => x.type === type);
    const uid = 'ind-' + Date.now() + '-' + Math.floor(Math.random() * 999);
    const col = PALETTE[st.activeIndicators.length % PALETTE.length];

    let inst = { uid, type, params: {}, color: col };
    if (type === 'ma') {
      const smartPeriods = [20, 50, 100, 200, 9, 21];
      const nextP = smartPeriods[existingOfType.length % smartPeriods.length];
      inst.params = { period: nextP, method: existingOfType.length % 2 === 0 ? 'EMA' : 'SMA' };
    } else if (type === 'bb') {
      inst.params = { period: 20, mult: 2 };
    } else if (type === 'vwap') {
      inst.params = {};
      inst.color = '#c084fc';
    } else if (type === 'vol') {
      inst.params = { heightPct: 18 };
      inst.color = '#10b981';
    } else if (type === 'rsi') {
      inst.params = { period: existingOfType.length ? 7 : 14, ob: 70, os: 30 };
      inst.color = '#c084fc';
    } else if (type === 'stoch') {
      inst.params = { kPeriod: 14, smoothK: 3, dPeriod: 3, dColor: '#f97316' };
      inst.color = '#38bdf8';
    } else if (type === 'macd') {
      inst.params = { fast: 12, slow: 26, sig: 9, sigColor: '#f59e0b' };
      inst.color = '#38bdf8';
    }

    st.activeIndicators.push(inst);
    saveLocalState();
    renderIndicatorLegend();
    resizeCanvas();
  }

  function removeIndicatorInstance(uid) {
    st.activeIndicators = st.activeIndicators.filter(x => x.uid !== uid);
    saveLocalState();
    renderIndicatorLegend();
    resizeCanvas();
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
    const p = Math.max(1, Math.round(period || 20));
    const out = new Array(vals.length).fill(null);
    let sum = 0;
    for (let i = 0; i < vals.length; i++) {
      sum += vals[i];
      if (i >= p) sum -= vals[i - p];
      if (i >= p - 1) out[i] = sum / p;
    }
    return out;
  }

  function calcWMA(vals, period) {
    const p = Math.max(1, Math.round(period || 20));
    const out = new Array(vals.length).fill(null);
    const denom = (p * (p + 1)) / 2;
    for (let i = p - 1; i < vals.length; i++) {
      let sum = 0;
      for (let j = 0; j < p; j++) {
        sum += vals[i - j] * (p - j);
      }
      out[i] = sum / denom;
    }
    return out;
  }

  function calcEMA(vals, period) {
    const p = Math.max(1, Math.round(period || 20));
    const out = new Array(vals.length).fill(null);
    if (vals.length < p) return out;
    let sum = 0;
    for (let i = 0; i < p; i++) sum += vals[i];
    let prev = sum / p;
    out[p - 1] = prev;
    const k = 2 / (p + 1);
    for (let i = p; i < vals.length; i++) {
      prev = vals[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  }

  function calcBB(closes, period = 20, mult = 2) {
    const p = Math.max(2, Math.round(period || 20));
    const basis = calcSMA(closes, p);
    const upper = new Array(closes.length).fill(null);
    const lower = new Array(closes.length).fill(null);
    for (let i = p - 1; i < closes.length; i++) {
      const m = basis[i];
      let sq = 0;
      for (let j = 0; j < p; j++) {
        const d = closes[i - j] - m;
        sq += d * d;
      }
      const sd = Math.sqrt(sq / p);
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
    const p = Math.max(2, Math.round(period || 14));
    const out = new Array(closes.length).fill(null);
    if (closes.length <= p) return out;
    let gainSum = 0, lossSum = 0;
    for (let i = 1; i <= p; i++) {
      const diff = closes[i] - closes[i - 1];
      if (diff >= 0) gainSum += diff;
      else lossSum -= diff;
    }
    let avgGain = gainSum / p;
    let avgLoss = lossSum / p;
    out[p] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    for (let i = p + 1; i < closes.length; i++) {
      const diff = closes[i] - closes[i - 1];
      const g = diff > 0 ? diff : 0;
      const l = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (p - 1) + g) / p;
      avgLoss = (avgLoss * (p - 1) + l) / p;
      out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
    }
    return out;
  }

  function calcStoch(bars, kPeriod = 14, smoothK = 3, dPeriod = 3) {
    const kp = Math.max(2, Math.round(kPeriod || 14));
    const sk = Math.max(1, Math.round(smoothK || 3));
    const dp = Math.max(1, Math.round(dPeriod || 3));
    const rawK = new Array(bars.length).fill(50);
    for (let i = 0; i < bars.length; i++) {
      const start = Math.max(0, i - kp + 1);
      let hh = -Infinity, ll = Infinity;
      for (let j = start; j <= i; j++) {
        if (bars[j].h > hh) hh = bars[j].h;
        if (bars[j].l < ll) ll = bars[j].l;
      }
      rawK[i] = hh === ll ? 50 : ((bars[i].c - ll) / (hh - ll)) * 100;
    }
    const kLine = calcSMA(rawK, sk);
    const dLine = calcSMA(kLine.map(v => v ?? 50), dp);
    for (let i = 0; i < kp - 1; i++) {
      kLine[i] = null;
      dLine[i] = null;
    }
    return { kLine, dLine };
  }

  function calcMACD(closes, fast = 12, slow = 26, sig = 9) {
    const f = Math.max(2, Math.round(fast || 12));
    const s = Math.max(f + 1, Math.round(slow || 26));
    const g = Math.max(2, Math.round(sig || 9));
    const emaFast = calcEMA(closes, f);
    const emaSlow = calcEMA(closes, s);
    const macdLine = closes.map((_, i) =>
      emaFast[i] != null && emaSlow[i] != null ? emaFast[i] - emaSlow[i] : null
    );
    const validMacd = macdLine.map(v => v ?? 0);
    const rawSig = calcEMA(validMacd, g);
    const sigLine = macdLine.map((v, i) => (v != null && i >= s + g - 2 ? rawSig[i] : null));
    const hist = macdLine.map((v, i) => (v != null && sigLine[i] != null ? v - sigLine[i] : null));
    return { macdLine, sigLine, hist };
  }

  // ---- Canvas Layout & Coordinate Helpers ----
  let canvas, ctx, width = 360, height = 460;
  const PAD_RIGHT = 68;
  const PAD_BOTTOM = 24;

  function getActiveSubIndicators() {
    return st.activeIndicators.filter(x => x.type === 'rsi' || x.type === 'stoch' || x.type === 'macd');
  }

  function getLayoutMetrics() {
    const w = Math.max(100, width - PAD_RIGHT);
    const totalH = Math.max(120, height - PAD_BOTTOM);
    const subs = getActiveSubIndicators();
    const subH = subs.length ? Math.max(44, Math.min(68, Math.floor((totalH * 0.44) / subs.length))) : 0;
    const mainH = Math.max(90, totalH - subs.length * subH);
    return { w, totalH, mainH, subH, subs };
  }

  function getVisibleRange() {
    const { w } = getLayoutMetrics();
    const total = st.candles.length;
    if (!total) return { startIdx: 0, endIdx: 0, startFloat: 0, endFloat: 1, minP: 0, maxP: 1 };
    const visibleBars = Math.max(6, w / st.barWidth);
    const endFloat = total + st.rightOffset;
    const startFloat = endFloat - visibleBars;
    const startIdx = Math.max(0, Math.floor(startFloat));
    const endIdx = Math.min(total - 1, Math.ceil(endFloat));

    let minP = Infinity, maxP = -Infinity;
    for (let i = startIdx; i <= endIdx; i++) {
      const c = st.candles[i];
      if (!c) continue;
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

    const col = d.color || '#38bdf8';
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
      if (isSelected) drawHandle(w * 0.5, y);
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
      if (isSelected) drawHandle(x, mainH * 0.5);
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
        drawHandle(x1, y1);
        drawHandle(timeToX(d.t2, vr), priceToY(d.p2, vr));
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

        ctx.beginPath();
        ctx.moveTo(xStart, yUp1); ctx.lineTo(xEnd, yUp2);
        ctx.moveTo(xStart, yDn1); ctx.lineTo(xEnd, yDn2);
        ctx.stroke();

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
          drawHandle(xStart, yMid1);
          drawHandle(xEnd, yMid2);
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
          drawHandle(xLeft, (yTop + yBot) / 2);
          drawHandle(xRight, (yTop + yBot) / 2);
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
        drawHandle(x1, y1);
        drawHandle(x2, y2);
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
        drawHandle(x1, priceToY(d.p1, vr));
        drawHandle(x2, priceToY(d.p2, vr));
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
      ctx.fillStyle = 'rgba(16, 185, 129, 0.24)';
      ctx.fillRect(left, Math.min(yEntry, yTp), rw, Math.abs(yTp - yEntry));
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
      ctx.strokeRect(left, Math.min(yEntry, yTp), rw, Math.abs(yTp - yEntry));

      ctx.fillStyle = 'rgba(239, 68, 68, 0.24)';
      ctx.fillRect(left, Math.min(yEntry, ySl), rw, Math.abs(ySl - yEntry));
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.75)';
      ctx.strokeRect(left, Math.min(yEntry, ySl), rw, Math.abs(ySl - yEntry));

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
        drawHandle(left, yEntry);
        drawHandle(right, yEntry);
        drawHandle(midX, yTp);
        drawHandle(midX, ySl);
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
      if (isSelected) drawHandle(x, y);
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

    if (st.activeAxisDrag === 'price') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
      ctx.fillRect(w, 0, PAD_RIGHT, totalH);
    } else if (st.activeAxisDrag === 'time') {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.15)';
      ctx.fillRect(0, totalH, w, PAD_BOTTOM);
    }

    // Volume Overlay Instances
    const volInds = st.activeIndicators.filter(x => x.type === 'vol');
    if (volInds.length && dispBars.length) {
      const vInd = volInds[volInds.length - 1];
      let maxV = 0;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (!dispBars[i]) continue;
        const v = getBarVolume(dispBars[i]);
        if (v > maxV) maxV = v;
      }
      if (maxV > 0) {
        const pct = Math.max(5, Math.min(45, Number(vInd.params?.heightPct) || 18)) / 100;
        const maxVolH = mainH * pct;
        const bw = Math.max(1.5, st.barWidth * 0.65);
        for (let i = vr.startIdx; i <= vr.endIdx; i++) {
          const c = dispBars[i];
          if (!c) continue;
          const x = indexToX(i, vr);
          const vh = (getBarVolume(c) / maxV) * maxVolH;
          ctx.fillStyle = c.c >= c.o ? 'rgba(16, 185, 129, 0.26)' : 'rgba(239, 68, 68, 0.26)';
          ctx.fillRect(x - bw / 2, mainH - vh, bw, vh);
        }
      }
    }

    // Price Series Render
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

    // Overlay Indicators (Multiple MA, BB, VWAP supported)
    const closes = dispBars.map(c => c.c);
    if (closes.length) {
      st.activeIndicators.forEach(ind => {
        const p = ind.params || {};
        if (ind.type === 'ma') {
          const method = (p.method || 'EMA').toUpperCase();
          const period = Number(p.period) || 20;
          const series = method === 'SMA' ? calcSMA(closes, period)
            : method === 'WMA' ? calcWMA(closes, period)
            : calcEMA(closes, period);
          drawLineSeries(series, vr, ind.color || '#38bdf8', 1.6);
        } else if (ind.type === 'bb') {
          const bb = calcBB(closes, Number(p.period) || 20, Number(p.mult) || 2);
          const c = ind.color || '#38bdf8';
          drawLineSeries(bb.upper, vr, c, 1.2);
          drawLineSeries(bb.basis, vr, c, 1.0, [3, 3]);
          drawLineSeries(bb.lower, vr, c, 1.2);
        } else if (ind.type === 'vwap') {
          const vwap = calcVWAP(dispBars);
          drawLineSeries(vwap, vr, ind.color || '#c084fc', 1.8);
        }
      });
    }

    ctx.restore();

    // Drawings Layer
    const list = getDrawings();
    for (const d of list) drawItem(d, vr, d.id === st.selectedId);
    if (st.draft) drawItem(st.draft, vr, true);

    // Live Bid Line + Price Badge + Candle Countdown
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

      ctx.fillStyle = '#0284c7';
      ctx.fillRect(w + 1, yBid - 9, PAD_RIGHT - 2, 17);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(fmtPrice(st.bid), w + 4, yBid + 3);

      const cdTxt = formatCandleCountdown();
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(w + 1, yBid + 8, PAD_RIGHT - 2, 14);
      ctx.strokeStyle = '#0284c7';
      ctx.lineWidth = 1;
      ctx.strokeRect(w + 1, yBid + 8, PAD_RIGHT - 2, 14);
      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(cdTxt, w + 6, yBid + 18);
      ctx.restore();
    }

    // Sub-Pane Oscillators
    subs.forEach((ind, idx) => {
      const topY = mainH + idx * subH;
      renderSubPane(ind, topY, subH, w, vr, dispBars, closes);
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

  function renderSubPane(ind, topY, subH, w, vr, bars, closes) {
    const p = ind.params || {};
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

    if (ind.type === 'rsi') {
      const period = Number(p.period) || 14;
      const ob = Number(p.ob) || 70;
      const os = Number(p.os) || 30;
      const rsi = calcRSI(closes, period);
      const yOb = yVal(ob, 0, 100);
      const yOs = yVal(os, 0, 100);
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.fillRect(0, yOb, w, yOs - yOb);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, yOb); ctx.lineTo(w, yOb);
      ctx.moveTo(0, yOs); ctx.lineTo(w, yOs);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = ind.color || '#c084fc';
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
      ctx.fillStyle = ind.color || '#c084fc';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`RSI(${period}): ${lastRsi != null ? lastRsi.toFixed(1) : '-'}`, 6, topY + 11);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(String(ob), w + 6, yOb + 3);
      ctx.fillText(String(os), w + 6, yOs + 3);
    } else if (ind.type === 'stoch') {
      const kp = Number(p.kPeriod) || 14;
      const sk = Number(p.smoothK) || 3;
      const dp = Number(p.dPeriod) || 3;
      const { kLine, dLine } = calcStoch(bars, kp, sk, dp);
      const y80 = yVal(80, 0, 100);
      const y20 = yVal(20, 0, 100);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.28)';
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(0, y80); ctx.lineTo(w, y80);
      ctx.moveTo(0, y20); ctx.lineTo(w, y20);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = ind.color || '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let s1 = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (kLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(kLine[i], 0, 100);
        if (!s1) { ctx.moveTo(x, y); s1 = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = p.dColor || '#f97316';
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
      ctx.fillStyle = ind.color || '#38bdf8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`STOCH(${kp},${sk},${dp}): ${lk != null ? lk.toFixed(1) : '-'}/${ld != null ? ld.toFixed(1) : '-'}`, 6, topY + 11);
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('80', w + 6, y80 + 3);
      ctx.fillText('20', w + 6, y20 + 3);
    } else if (ind.type === 'macd') {
      const fast = Number(p.fast) || 12;
      const slow = Number(p.slow) || 26;
      const sig = Number(p.sig) || 9;
      const { macdLine, sigLine, hist } = calcMACD(closes, fast, slow, sig);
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

      ctx.strokeStyle = ind.color || '#38bdf8';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let sm = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (macdLine[i] == null) continue;
        const x = indexToX(i, vr), y = yVal(macdLine[i], -absMax, absMax);
        if (!sm) { ctx.moveTo(x, y); sm = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = p.sigColor || '#f59e0b';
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
      ctx.fillStyle = ind.color || '#38bdf8';
      ctx.font = 'bold 9px monospace';
      ctx.fillText(`MACD(${fast},${slow},${sig}): ${lm != null ? lm.toFixed(meta().digits) : '-'}`, 6, topY + 11);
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

        if (Math.hypot(x - left, y - yEntry) < 20) return { item: d, handle: 'pos_left' };
        if (Math.hypot(x - right, y - yEntry) < 20) return { item: d, handle: 'pos_right' };
        if (Math.hypot(x - midX, y - yTp) < 20) return { item: d, handle: 'pos_tp' };
        if (Math.hypot(x - midX, y - ySl) < 20) return { item: d, handle: 'pos_sl' };

        const minY = Math.min(yEntry, yTp, ySl) - 8;
        const maxY = Math.max(yEntry, yTp, ySl) + 8;
        if (x >= left - 8 && x <= right + 8 && y >= minY && y <= maxY) {
          return { item: d, handle: 'move' };
        }
      } else if (d.type === 'hline') {
        if (Math.abs(priceToY(d.p1, vr) - y) < 16) return { item: d, handle: 'move' };
      } else if (d.type === 'vline') {
        if (Math.abs(timeToX(d.t1, vr) - x) < 16) return { item: d, handle: 'move' };
      } else {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = d.t2 != null ? timeToX(d.t2, vr) : x1;
        const y2 = d.p2 != null ? priceToY(d.p2, vr) : y1;
        if (Math.hypot(x - x1, y - y1) < 20) return { item: d, handle: 'h1' };
        if (d.t2 != null && Math.hypot(x - x2, y - y2) < 20) return { item: d, handle: 'h2' };
        const minX = Math.min(x1, x2) - 10, maxX = Math.max(x1, x2) + 10;
        const minY = Math.min(y1, y2) - 10, maxY = Math.max(y1, y2) + 10;
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) return { item: d, handle: 'move' };
      }
    }
    return null;
  }

  // ---- 1:1 Dynamic Pointer Events (Smooth Pan, Pinch Zoom & Axis Zoom) ----
  function bindCanvasEvents() {
    const pointers = new Map();
    let dragging = false;
    let dragMode = null;
    let startX = 0, startY = 0;
    let startOffset = 0, startPricePan = 0, startPriceSpan = 1, startPriceZoom = 1, startBarW = 8.5;
    let pinchStartDist = 0;
    let moveOrig = null;
    let lastTapTime = 0, lastTapZone = '';

    function getPos(ev) {
      const rect = canvas.getBoundingClientRect();
      return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
    }

    canvas.addEventListener('pointerdown', ev => {
      closeAllPopovers();
      const pos = getPos(ev);
      pointers.set(ev.pointerId, pos);
      try { canvas.setPointerCapture(ev.pointerId); } catch (e) {}

      // 2-jari pinch zoom
      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        startBarW = st.barWidth;
        dragMode = 'pinch';
        return;
      }

      const { w, totalH } = getLayoutMetrics();
      const now = Date.now();
      const zone = pos.x >= w ? 'price' : pos.y >= totalH ? 'time' : 'main';

      // Double-tap pada Price Axis atau Time Axis untuk Auto-Reset Zoom
      if (now - lastTapTime < 280 && lastTapZone === zone) {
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
      startX = pos.x;
      startY = pos.y;
      st.crosshair = { x: pos.x, y: pos.y };

      // 1. Sentuh pinggir kanan (Price Axis) -> Vertical Zoom In/Out
      if (pos.x >= w) {
        dragMode = 'zoom_price';
        st.activeAxisDrag = 'price';
        startPriceZoom = st.priceScaleZoom;
        renderCanvas();
        return;
      }

      // 2. Sentuh bagian bawah (Time Axis) -> Horizontal Zoom In/Out
      if (pos.y >= totalH) {
        dragMode = 'zoom_time';
        st.activeAxisDrag = 'time';
        startBarW = st.barWidth;
        renderCanvas();
        return;
      }

      const vr = getVisibleRange();
      const t = xToTime(pos.x, vr);
      const p = yToPrice(pos.y, vr);

      if (st.tool === 'cursor') {
        const hit = hitTestDrawing(pos.x, pos.y, vr);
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
          startPriceSpan = vr.maxP - vr.minP;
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
    });

    canvas.addEventListener('pointermove', ev => {
      const pos = getPos(ev);
      if (pointers.has(ev.pointerId)) {
        pointers.set(ev.pointerId, pos);
      }

      if (pointers.size === 2 && pinchStartDist > 0) {
        const pts = Array.from(pointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        st.barWidth = Math.max(2, Math.min(42, startBarW * (dist / pinchStartDist)));
        renderCanvas();
        return;
      }

      st.crosshair = { x: pos.x, y: pos.y };
      if (!dragging) {
        if (isChartTabActive()) renderCanvas();
        return;
      }

      const { w, mainH } = getLayoutMetrics();

      if (dragMode === 'zoom_price') {
        const dy = pos.y - startY;
        const factor = Math.exp(dy * 0.0085);
        st.priceScaleZoom = Math.max(0.15, Math.min(6, startPriceZoom * factor));
        renderCanvas();
        return;
      }

      if (dragMode === 'zoom_time') {
        const dx = pos.x - startX;
        const factor = Math.exp(-dx * 0.0085);
        st.barWidth = Math.max(2, Math.min(42, startBarW * factor));
        renderCanvas();
        return;
      }

      if (dragMode === 'pan') {
        const dx = pos.x - startX;
        const dy = pos.y - startY;
        const visibleBars = Math.max(6, w / st.barWidth);
        st.rightOffset = Math.max(-visibleBars * 0.85, Math.min(st.candles.length + visibleBars * 0.4, startOffset + dx / st.barWidth));
        st.pricePanOffset = startPricePan + (dy / mainH) * startPriceSpan;
        renderCanvas();
        return;
      }

      const vr = getVisibleRange();
      if (dragMode === 'draw' && st.draft) {
        st.draft.t2 = xToTime(pos.x, vr);
        st.draft.p2 = yToPrice(pos.y, vr);
        if (st.draft.type === 'long' || st.draft.type === 'short') {
          const risk = Math.max(Math.abs(st.draft.p2 - st.draft.p1) * 0.5, meta().pip * 5);
          st.draft.sl = st.draft.type === 'long' ? st.draft.p1 - risk : st.draft.p1 + risk;
        }
      } else if (moveOrig) {
        const d = getDrawings().find(item => item.id === moveOrig.id);
        if (d) {
          const curT = xToTime(pos.x, vr);
          const curP = yToPrice(pos.y, vr);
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
            if (moveOrig.t1 <= moveOrig.t2) d.t1 = curT;
            else d.t2 = curT;
            d.p1 = curP;
          } else if (dragMode === 'pos_right') {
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
    });

    function endPointer(ev) {
      pointers.delete(ev.pointerId);
      try { canvas.releasePointerCapture(ev.pointerId); } catch (e) {}
      if (pointers.size < 2) pinchStartDist = 0;

      if (pointers.size === 0) {
        st.activeAxisDrag = null;
        if (dragMode === 'draw' && st.draft) {
          getDrawings().push(st.draft);
          st.selectedId = st.draft.id;
          st.draft = null;
          st.tool = 'cursor';
          updateToolButtons();
          updateSelectionToolbar();
          scheduleSaveDrawings();
        } else if (dragMode && dragMode !== 'pan' && dragMode !== 'pinch' && dragMode !== 'zoom_price' && dragMode !== 'zoom_time' && moveOrig) {
          scheduleSaveDrawings();
        }
        dragging = false;
        dragMode = null;
        moveOrig = null;
        renderCanvas();
      }
    }

    canvas.addEventListener('pointerup', endPointer);
    canvas.addEventListener('pointercancel', endPointer);

    canvas.addEventListener('wheel', ev => {
      ev.preventDefault();
      const factor = ev.deltaY < 0 ? 1.12 : 0.88;
      st.barWidth = Math.max(2, Math.min(42, st.barWidth * factor));
      renderCanvas();
    }, { passive: false });
  }

  // ---- Indicator Settings Modal ----
  function openIndicatorSettingsModal(uid) {
    const ind = st.activeIndicators.find(x => x.uid === uid);
    if (!ind) return;

    let modal = document.getElementById('alu-ct-indset-modal');
    if (modal) modal.remove();

    const p = ind.params || {};
    let fieldsHtml = '';

    if (ind.type === 'ma') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Tipe MA</label>
            <select id="alu-iset-method" style="width:100%;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;">
              <option value="EMA" ${(p.method || 'EMA') === 'EMA' ? 'selected' : ''}>EMA (Exponential)</option>
              <option value="SMA" ${p.method === 'SMA' ? 'selected' : ''}>SMA (Simple)</option>
              <option value="WMA" ${p.method === 'WMA' ? 'selected' : ''}>WMA (Weighted)</option>
            </select>
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Period</label>
            <input id="alu-iset-period" type="number" min="1" max="500" value="${p.period || 20}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
        </div>
      `;
    } else if (ind.type === 'bb') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Length (Period)</label>
            <input id="alu-iset-period" type="number" min="2" max="300" value="${p.period || 20}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">StdDev Multiplier</label>
            <input id="alu-iset-mult" type="number" step="0.1" min="0.5" max="6" value="${p.mult || 2}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
        </div>
      `;
    } else if (ind.type === 'rsi') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Period</label>
            <input id="alu-iset-period" type="number" min="2" max="100" value="${p.period || 14}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Overbought</label>
            <input id="alu-iset-ob" type="number" min="50" max="95" value="${p.ob || 70}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Oversold</label>
            <input id="alu-iset-os" type="number" min="5" max="50" value="${p.os || 30}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
        </div>
      `;
    } else if (ind.type === 'stoch') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">%K Length</label>
            <input id="alu-iset-kp" type="number" min="2" max="100" value="${p.kPeriod || 14}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Smooth %K</label>
            <input id="alu-iset-sk" type="number" min="1" max="50" value="${p.smoothK || 3}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">%D Length</label>
            <input id="alu-iset-dp" type="number" min="1" max="50" value="${p.dPeriod || 3}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
        </div>
      `;
    } else if (ind.type === 'macd') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Fast</label>
            <input id="alu-iset-fast" type="number" min="2" max="100" value="${p.fast || 12}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Slow</label>
            <input id="alu-iset-slow" type="number" min="3" max="200" value="${p.slow || 26}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Signal</label>
            <input id="alu-iset-sig" type="number" min="2" max="100" value="${p.sig || 9}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
          </div>
        </div>
      `;
    } else if (ind.type === 'vol') {
      fieldsHtml = `
        <div>
          <label style="color:#94a3b8;display:block;margin-bottom:3px;">Tinggi Histogram (% layar)</label>
          <input id="alu-iset-hpct" type="number" min="5" max="45" value="${p.heightPct || 18}" style="width:100%;box-sizing:border-box;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;font-family:monospace;">
        </div>
      `;
    }

    modal = document.createElement('div');
    modal.id = 'alu-ct-indset-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.85);display:flex;align-items:center;justify-content:center;padding:16px;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="width:100%;max-width:340px;background:#0f172a;border:1px solid #334155;border-radius:16px;padding:14px;color:#f8fafc;box-shadow:0 20px 40px rgba(0,0,0,0.65);">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <strong style="font-size:13px;color:#38bdf8;">⚙ Setting ${formatIndicatorTitle(ind)}</strong>
          <button id="alu-iset-close" style="background:#1e293b;color:#fff;border:none;border-radius:6px;padding:4px 9px;font-weight:700;">✕</button>
        </div>

        <div style="display:flex;flex-direction:column;gap:10px;font-size:11px;">
          ${fieldsHtml}
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:4px;">Warna Garis Utama</label>
            <div style="display:flex;gap:7px;">
              ${PALETTE.map(c => `<button type="button" class="alu-iset-col" data-c="${c}" style="width:22px;height:22px;border-radius:50%;border:2px solid ${(ind.color || '#38bdf8') === c ? '#fff' : '#334155'};background:${c};"></button>`).join('')}
            </div>
          </div>

          <div style="display:flex;gap:8px;margin-top:4px;">
            <button id="alu-iset-save" style="flex:1;padding:8px;border-radius:8px;border:none;background:#38bdf8;color:#090d16;font-weight:800;font-size:12px;">Terapkan</button>
            <button id="alu-iset-del" style="padding:8px 12px;border-radius:8px;border:1px solid #7f1d1d;background:#450a0a;color:#fca5a5;font-weight:700;font-size:12px;">Hapus</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    let pickedCol = ind.color || '#38bdf8';
    modal.querySelectorAll('.alu-iset-col').forEach(btn => {
      btn.onclick = () => {
        pickedCol = btn.dataset.c;
        modal.querySelectorAll('.alu-iset-col').forEach(b => {
          b.style.borderColor = b.dataset.c === pickedCol ? '#fff' : '#334155';
        });
      };
    });

    modal.querySelector('#alu-iset-close').onclick = () => modal.remove();
    modal.querySelector('#alu-iset-del').onclick = () => {
      removeIndicatorInstance(uid);
      modal.remove();
    };
    modal.querySelector('#alu-iset-save').onclick = () => {
      ind.color = pickedCol;
      if (ind.type === 'ma') {
        ind.params.method = modal.querySelector('#alu-iset-method').value;
        ind.params.period = Math.max(1, parseInt(modal.querySelector('#alu-iset-period').value, 10) || 20);
      } else if (ind.type === 'bb') {
        ind.params.period = Math.max(2, parseInt(modal.querySelector('#alu-iset-period').value, 10) || 20);
        ind.params.mult = parseFloat(modal.querySelector('#alu-iset-mult').value) || 2;
      } else if (ind.type === 'rsi') {
        ind.params.period = Math.max(2, parseInt(modal.querySelector('#alu-iset-period').value, 10) || 14);
        ind.params.ob = parseInt(modal.querySelector('#alu-iset-ob').value, 10) || 70;
        ind.params.os = parseInt(modal.querySelector('#alu-iset-os').value, 10) || 30;
      } else if (ind.type === 'stoch') {
        ind.params.kPeriod = Math.max(2, parseInt(modal.querySelector('#alu-iset-kp').value, 10) || 14);
        ind.params.smoothK = Math.max(1, parseInt(modal.querySelector('#alu-iset-sk').value, 10) || 3);
        ind.params.dPeriod = Math.max(1, parseInt(modal.querySelector('#alu-iset-dp').value, 10) || 3);
      } else if (ind.type === 'macd') {
        ind.params.fast = Math.max(2, parseInt(modal.querySelector('#alu-iset-fast').value, 10) || 12);
        ind.params.slow = Math.max(3, parseInt(modal.querySelector('#alu-iset-slow').value, 10) || 26);
        ind.params.sig = Math.max(2, parseInt(modal.querySelector('#alu-iset-sig').value, 10) || 9);
      } else if (ind.type === 'vol') {
        ind.params.heightPct = Math.max(5, Math.min(45, parseInt(modal.querySelector('#alu-iset-hpct').value, 10) || 18));
      }

      saveLocalState();
      renderIndicatorLegend();
      renderCanvas();
      modal.remove();
    };
  }

  // ---- Edit Tool Modal ----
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
          <strong style="font-size:13px;color:#38bdf8;">✎ Edit Tool (${d.type.toUpperCase()})</strong>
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
                ${PALETTE.map(c => `<button type="button" class="alu-ed-col" data-c="${c}" style="width:22px;height:22px;border-radius:50%;border:2px solid ${(d.color || '#38bdf8') === c ? '#fff' : '#334155'};background:${c};"></button>`).join('')}
              </div>
              <label style="display:flex;align-items:center;gap:4px;color:#cbd5e1;cursor:pointer;">
                <input id="alu-ed-dash" type="checkbox" ${d.dashed ? 'checked' : ''}> Dashed
              </label>
            </div>
          </div>

          <div style="display:flex;gap:8px;margin-top:6px;">
            <button id="alu-ed-save" style="flex:1;padding:8px;border-radius:8px;border:none;background:#38bdf8;color:#090d16;font-weight:800;font-size:12px;">Simpan</button>
            <button id="alu-ed-del" style="padding:8px 12px;border-radius:8px;border:1px solid #7f1d1d;background:#450a0a;color:#fca5a5;font-weight:700;font-size:12px;">Hapus</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    let pickedColor = d.color || '#38bdf8';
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
  function renderIndicatorLegend() {
    const box = document.getElementById('alu-ct-indlegend');
    if (!box) return;
    box.innerHTML = st.activeIndicators.map(ind => `
      <span style="display:inline-flex;align-items:center;gap:4px;background:rgba(15,23,42,0.84);border:1px solid rgba(51,65,85,0.85);border-radius:6px;padding:2px 5px;font-size:9px;font-family:monospace;color:${ind.color || '#38bdf8'};">
        <span data-iset-open="${ind.uid}" style="cursor:pointer;font-weight:700;">${formatIndicatorTitle(ind)} ⚙</span>
        <span data-iset-rm="${ind.uid}" style="cursor:pointer;color:#94a3b8;padding-left:2px;">✕</span>
      </span>
    `).join('');

    box.querySelectorAll('[data-iset-open]').forEach(el => {
      el.onclick = e => { e.stopPropagation(); openIndicatorSettingsModal(el.dataset.isetOpen); };
    });
    box.querySelectorAll('[data-iset-rm]').forEach(el => {
      el.onclick = e => { e.stopPropagation(); removeIndicatorInstance(el.dataset.isetRm); };
    });
  }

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
      wsEl.style.color = st.wsStatus === 'WS LIVE' ? '#10b981' : '#38bdf8';
    }
    if (syncEl) syncEl.textContent = st.syncStatus;
  }

  function updateTfButtons() {
    document.querySelectorAll('.alu-ct-tf').forEach(btn => {
      const active = btn.dataset.tf === st.tf;
      btn.style.background = active ? '#38bdf8' : 'rgba(30,41,59,0.8)';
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
    pop.style.cssText = 'position:absolute;top:42px;left:105px;z-index:60;background:#0f172a;border:1px solid #334155;border-radius:12px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:130px;box-shadow:0 12px 28px rgba(0,0,0,0.65);';
    pop.innerHTML = CHART_TYPES.map(t => `
      <button data-ctype="${t.id}" style="text-align:left;padding:7px 10px;border-radius:8px;border:none;background:${st.chartType === t.id ? '#38bdf8' : 'transparent'};color:${st.chartType === t.id ? '#090d16' : '#f1f5f9'};font-size:11px;font-weight:700;cursor:pointer;">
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
    pop.style.cssText = 'position:absolute;top:42px;right:10px;z-index:60;background:#0f172a;border:1px solid #334155;border-radius:12px;padding:8px;display:flex;flex-direction:column;gap:6px;width:255px;max-height:72vh;overflow-y:auto;box-shadow:0 12px 28px rgba(0,0,0,0.75);';

    const renderPopContent = () => {
      pop.innerHTML = `
        <div style="font-size:10px;font-weight:800;color:#38bdf8;padding-bottom:3px;border-bottom:1px solid #1e293b;">
          + KLIK UNTUK TAMBAH INDIKATOR
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;">
          ${INDICATOR_CATALOG.map(cat => `
            <button type="button" data-add-ind="${cat.type}" style="display:flex;align-items:center;justify-content:space-between;padding:7px 9px;border-radius:8px;border:1px solid #1e293b;background:#090d16;color:#f1f5f9;font-size:11px;font-weight:600;text-align:left;cursor:pointer;">
              <span>${cat.name}</span>
              <span style="color:#38bdf8;font-weight:900;font-size:13px;">+</span>
            </button>
          `).join('')}
        </div>

        <div style="font-size:10px;font-weight:800;color:#94a3b8;padding-top:4px;border-top:1px solid #1e293b;">
          TERPASANG DI CHART (${st.activeIndicators.length})
        </div>
        <div style="display:flex;flex-direction:column;gap:4px;">
          ${st.activeIndicators.length ? st.activeIndicators.map(ind => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:5px 8px;border-radius:8px;background:#1e293b;font-size:10.5px;">
              <span style="color:${ind.color || '#38bdf8'};font-weight:700;font-family:monospace;">${formatIndicatorTitle(ind)}</span>
              <div style="display:flex;gap:4px;">
                <button type="button" data-cfg-ind="${ind.uid}" style="padding:3px 7px;border-radius:6px;border:none;background:#0f172a;color:#38bdf8;font-size:10px;font-weight:700;">⚙ Setting</button>
                <button type="button" data-del-ind="${ind.uid}" style="padding:3px 7px;border-radius:6px;border:none;background:#450a0a;color:#fca5a5;font-size:10px;font-weight:700;">✕</button>
              </div>
            </div>
          `).join('') : '<div style="font-size:10px;color:#64748b;text-align:center;padding:6px;">Belum ada indikator aktif</div>'}
        </div>
      `;

      pop.querySelectorAll('[data-add-ind]').forEach(btn => {
        btn.onclick = () => {
          addIndicatorInstance(btn.dataset.addInd);
          renderPopContent();
        };
      });
      pop.querySelectorAll('[data-cfg-ind]').forEach(btn => {
        btn.onclick = () => {
          const uid = btn.dataset.cfgInd;
          closeAllPopovers();
          openIndicatorSettingsModal(uid);
        };
      });
      pop.querySelectorAll('[data-del-ind]').forEach(btn => {
        btn.onclick = () => {
          removeIndicatorInstance(btn.dataset.delInd);
          renderPopContent();
        };
      });
    };

    renderPopContent();
    document.getElementById('alu-ct-root').appendChild(pop);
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
    pop.style.cssText = 'position:absolute;bottom:46px;left:10px;z-index:60;background:#0f172a;border:1px solid #334155;border-radius:12px;padding:6px;display:flex;flex-direction:column;gap:4px;min-width:190px;box-shadow:0 12px 28px rgba(0,0,0,0.7);';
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
        <strong style="font-size:15px;color:#38bdf8;">Chart-Z • Pilih Pair FXOpen (<span id="alu-ct-count">0</span>)</strong>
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
        <div class="alu-ct-row" data-sym="${sym}" style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:10px;background:#0f172a;border:1px solid ${sym === st.symbol ? '#38bdf8' : '#1e293b'};">
          <div>
            <div style="font-weight:700;font-size:14px;">${sym} <span style="font-size:10px;color:#94a3b8;font-weight:400;">${m.category}</span></div>
            <div style="font-size:11px;color:#64748b;">${m.desc}</div>
          </div>
          <button class="alu-ct-fav" data-fav="${sym}" style="background:none;border:none;font-size:18px;color:${isFav ? '#38bdf8' : '#475569'};padding:4px 8px;">★</button>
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
    const root = document.getElementById('alu-ct-root');
    const wrap = document.getElementById('alu-ct-wrap');
    if (!root || !wrap || !canvas || !ctx) return;

    const isFs = document.body.classList.contains('alu-chart-fullscreen');
    const isWideOrLandscape = window.innerWidth >= 768 || window.innerWidth > window.innerHeight;
    const navOffset = isFs ? 10 : isWideOrLandscape ? 58 : 78;
    root.style.height = `calc(100dvh - ${navOffset}px)`;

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
      <div id="alu-ct-root" style="position:relative;display:flex;flex-direction:column;height:calc(100dvh - 78px);min-height:320px;background:#090d16;color:#f8fafc;font-family:sans-serif;user-select:none;border-radius:14px;overflow:hidden;border:1px solid rgba(255,255,255,0.08);">
        <!-- Header Bar Chart-Z -->
        <div style="display:flex;justify-content:space-between;align-items:center;padding:5px 8px;background:#0f172a;border-bottom:1px solid #1e293b;gap:5px;flex-wrap:nowrap;">
          <div style="display:flex;align-items:center;gap:4px;overflow-x:auto;">
            <button id="alu-ct-picker" style="display:flex;align-items:center;gap:4px;background:#1e293b;color:#fff;border:1px solid #334155;border-radius:7px;padding:4px 8px;font-weight:800;font-size:11.5px;white-space:nowrap;">
              <span id="alu-ct-sym">${st.symbol}</span>
              <span id="alu-ct-cat" style="font-size:8px;padding:1px 4px;border-radius:4px;background:#334155;color:#cbd5e1;">FXOPEN</span>
              <span>▾</span>
            </button>
            <button id="alu-ct-typebtn" style="background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:7px;padding:4px 7px;font-size:10.5px;font-weight:700;white-space:nowrap;">
              ${curTypeLabel} ▾
            </button>
            <button id="alu-ct-indbtn" style="background:#1e293b;color:#38bdf8;border:1px solid #334155;border-radius:7px;padding:4px 7px;font-size:10.5px;font-weight:700;white-space:nowrap;">
              ƒx Indikator
            </button>
            ${TFS.map(tf => `<button class="alu-ct-tf" data-tf="${tf}" style="padding:3.5px 6.5px;border-radius:6px;border:none;font-size:10px;text-transform:uppercase;">${tf}</button>`).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
            <div style="text-align:right;">
              <div id="alu-ct-bid" style="font-family:monospace;font-weight:800;font-size:12.5px;color:#38bdf8;line-height:1.1;">-</div>
              <div style="font-size:7.5px;display:flex;gap:4px;justify-content:flex-end;">
                <span id="alu-ct-ws" style="color:#38bdf8;font-weight:700;">CONNECTING</span>
                <span id="alu-ct-sync" style="color:#94a3b8;">SYNCED</span>
              </div>
            </div>
            <button id="alu-ct-reset" title="Auto Fit" style="padding:4px 6px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;font-weight:700;">Auto</button>
            <button id="alu-ct-fsbtn" title="Fullscreen" style="padding:4px 7px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#38bdf8;font-size:11px;font-weight:800;">⛶</button>
          </div>
        </div>

        <!-- Main Canvas Wrap -->
        <div id="alu-ct-wrap" style="flex:1;position:relative;overflow:hidden;">
          <canvas id="alu-ct-canvas" style="display:block;width:100%;height:100%;touch-action:none;"></canvas>

          <!-- Interactive Indicator Legend (Klik untuk Setting / Hapus) -->
          <div id="alu-ct-indlegend" style="position:absolute;top:5px;left:6px;z-index:20;display:flex;flex-wrap:wrap;gap:4px;max-width:calc(100% - 76px);"></div>

          <!-- Floating Edit/Clone/Delete Toolbar saat Tool Dipilih -->
          <div id="alu-ct-selbar" style="display:none;position:absolute;top:32px;left:8px;z-index:25;background:rgba(15,23,42,0.95);border:1px solid #38bdf8;border-radius:10px;padding:4px 6px;gap:5px;align-items:center;box-shadow:0 8px 20px rgba(0,0,0,0.6);">
            <button id="alu-ct-editbtn" style="padding:4px 8px;border-radius:6px;border:none;background:#38bdf8;color:#090d16;font-size:10.5px;font-weight:800;">✎ Edit</button>
            <button id="alu-ct-clonebtn" style="padding:4px 8px;border-radius:6px;border:1px solid #334155;background:#1e293b;color:#e2e8f0;font-size:10.5px;font-weight:700;">⧉ Clone</button>
            <button id="alu-ct-del" style="padding:4px 8px;border-radius:6px;border:1px solid #7f1d1d;background:#450a0a;color:#fca5a5;font-size:10.5px;font-weight:700;">🗑</button>
          </div>
        </div>

        <!-- Grouped Drawing Toolbar -->
        <div style="display:flex;align-items:center;gap:4px;padding:4px 7px;background:#0f172a;border-top:1px solid #1e293b;overflow-x:auto;">
          <button id="alu-ct-cursor-btn" style="padding:4px 8px;border-radius:7px;border:1px solid #334155;font-size:11px;font-weight:700;white-space:nowrap;">✛</button>
          ${TOOL_GROUPS.map(g => `
            <button class="alu-ct-grpbtn" data-grp="${g.id}" style="padding:4px 7px;border-radius:7px;border:1px solid #334155;font-size:10px;font-weight:700;white-space:nowrap;">
              ${g.icon} ${g.label} ▴
            </button>
          `).join('')}
          <div style="display:flex;gap:3px;margin-left:3px;">
            ${PALETTE.slice(0, 4).map(c => `<button class="alu-ct-col" data-col="${c}" style="width:15px;height:15px;border-radius:50%;border:1px solid #475569;background:${c};"></button>`).join('')}
          </div>
          <button id="alu-ct-clear" style="margin-left:auto;padding:4px 7px;border-radius:7px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:10px;white-space:nowrap;">Clear</button>
        </div>
      </div>
    `;

    canvas = document.getElementById('alu-ct-canvas');
    ctx = canvas.getContext('2d');
    new ResizeObserver(resizeCanvas).observe(document.getElementById('alu-ct-wrap'));
    window.addEventListener('resize', resizeCanvas);
    window.addEventListener('orientationchange', () => setTimeout(resizeCanvas, 120));

    document.getElementById('alu-ct-picker').onclick = openSymbolModal;
    document.getElementById('alu-ct-typebtn').onclick = e => toggleChartTypePopover(e.currentTarget);
    document.getElementById('alu-ct-indbtn').onclick = toggleIndicatorsPopover;
    document.getElementById('alu-ct-fsbtn').onclick = () => {
      document.body.classList.toggle('alu-chart-fullscreen');
      resizeCanvas();
    };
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

    setInterval(() => {
      if (isChartTabActive() && st.bid > 0) renderCanvas();
    }, 250);

    bindCanvasEvents();
    renderIndicatorLegend();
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
      setTimeout(resizeCanvas, 60);
      if (!st.candles.length) loadCandles();
    },
    selectSymbol,
    selectTf,
    reloadDrawings: loadDrawingsFromGitHub,
  };

  window.addEventListener('load', () => setTimeout(mountChartTab, 400));
  setTimeout(mountChartTab, 900);
})();
