// chart-tab-fix.js — Chart-Z Pro v8 (Clean Buy/Sell Right Labels, No Entry Line, Exact Geometric Tool Hit-Test, Clean Header, Auto-Hide Disclaimer)
(function () {
  const STATE_KEY = 'alu_chart_z_state_v5';
  const FAV_TOOLS_KEY = 'alu_chart_z_fav_tools_v1';
  const FIB_DEFAULT_KEY = 'alu_chart_z_fib_levels_v1';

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

  const MA_SOURCES = [
    { id: 'close', label: 'Close' },
    { id: 'open', label: 'Open' },
    { id: 'high', label: 'High' },
    { id: 'low', label: 'Low' },
    { id: 'hl2', label: 'HL/2 (Median)' },
    { id: 'hlc3', label: 'HLC/3 (Typical)' },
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

  const DRAWING_TOOLS_CATALOG = [
    // 1. Peralatan Tren
    { id: 'trend', name: 'Garis Tren', cat: 'Peralatan Tren', icon: '╱' },
    { id: 'ray', name: 'Sinar', cat: 'Peralatan Tren', icon: '↗' },
    { id: 'infoline', name: 'Garis Info', cat: 'Peralatan Tren', icon: '📏' },
    { id: 'extline', name: 'Garis Perpanjangan', cat: 'Peralatan Tren', icon: '⤢' },
    { id: 'angle', name: 'Sudut Tren', cat: 'Peralatan Tren', icon: '∠' },
    { id: 'hline', name: 'Garis Horizontal', cat: 'Peralatan Tren', icon: '―' },
    { id: 'hray', name: 'Sinar Horizontal', cat: 'Peralatan Tren', icon: '↦' },
    { id: 'vline', name: 'Garis Vertikal', cat: 'Peralatan Tren', icon: '│' },
    { id: 'crossline', name: 'Garis Persilangan', cat: 'Peralatan Tren', icon: '┼' },
    { id: 'channel', name: 'Kanal Paralel', cat: 'Peralatan Tren', icon: '⫽' },
    { id: 'regchannel', name: 'Tren Regresi', cat: 'Peralatan Tren', icon: '▱' },
    { id: 'flattop', name: 'Puncak/Dasar Datar', cat: 'Peralatan Tren', icon: '⏢' },
    { id: 'disjoint', name: 'Kanal Disjoin', cat: 'Peralatan Tren', icon: '⦧' },
    { id: 'pitchfork', name: 'Pitchfork', cat: 'Peralatan Tren', icon: 'Ψ' },

    // 2. Gann dan Fibonacci
    { id: 'fib', name: 'Fib Retracement', cat: 'Gann dan Fibonacci', icon: '☰' },
    { id: 'fibext', name: 'Fib Ekstensi Tren', cat: 'Gann dan Fibonacci', icon: '☵' },
    { id: 'fibchannel', name: 'Fib Kanal', cat: 'Gann dan Fibonacci', icon: '⫻' },
    { id: 'fibtz', name: 'Fib Zona Waktu', cat: 'Gann dan Fibonacci', icon: '⫼' },
    { id: 'fibfan', name: 'Fib Kipas Kecepatan', cat: 'Gann dan Fibonacci', icon: '◺' },
    { id: 'fibcircle', name: 'Fib Lingkaran', cat: 'Gann dan Fibonacci', icon: '◎' },
    { id: 'fibarc', name: 'Fib Busur Kecepatan', cat: 'Gann dan Fibonacci', icon: '◠' },
    { id: 'gannbox', name: 'Kotak Gann', cat: 'Gann dan Fibonacci', icon: '⊞' },
    { id: 'gannfan', name: 'Kipas Gann', cat: 'Gann dan Fibonacci', icon: '◺' },

    // 3. Motif
    { id: 'xabcd', name: 'Motif XABCD', cat: 'Motif', icon: '⋈' },
    { id: 'cypher', name: 'Motif Cypher', cat: 'Motif', icon: '⧓' },
    { id: 'hns', name: 'Head dan Shoulder', cat: 'Motif', icon: '⛰' },
    { id: 'abcd', name: 'Motif ABCD', cat: 'Motif', icon: '⧖' },
    { id: 'triangle_pat', name: 'Motif Segitiga', cat: 'Motif', icon: '▷' },
    { id: 'elliott15', name: 'Elliott Impulse (1-5)', cat: 'Motif', icon: '📈' },
    { id: 'elliottabc', name: 'Elliott Koreksi (A-B-C)', cat: 'Motif', icon: '📉' },
    { id: 'cyclical', name: 'Garis Siklus', cat: 'Motif', icon: '⫼' },
    { id: 'sineline', name: 'Garis Sinus', cat: 'Motif', icon: '∿' },

    // 4. Proyeksi dan Pengukuran
    { id: 'long', name: 'Posisi Pembelian (Buy)', cat: 'Proyeksi dan pengukuran', icon: '▲' },
    { id: 'short', name: 'Posisi Penjualan (Sell)', cat: 'Proyeksi dan pengukuran', icon: '▼' },
    { id: 'forecast', name: 'Prediksi Posisi', cat: 'Proyeksi dan pengukuran', icon: '🎯' },
    { id: 'vp', name: 'Profil Volume (FRVP)', cat: 'Proyeksi dan pengukuran', icon: '▤' },
    { id: 'pricerange', name: 'Rentang Harga', cat: 'Proyeksi dan pengukuran', icon: '↕' },
    { id: 'daterange', name: 'Rentang Tanggal', cat: 'Proyeksi dan pengukuran', icon: '↔' },
    { id: 'datepricerange', name: 'Rentang Tanggal & Harga', cat: 'Proyeksi dan pengukuran', icon: '⊞' },

    // 5. Bentuk-bentuk Geometris
    { id: 'brush', name: 'Kuas', cat: 'Bentuk-bentuk geometris', icon: '🖌' },
    { id: 'highlighter', name: 'Penanda', cat: 'Bentuk-bentuk geometris', icon: '🖍' },
    { id: 'arrow', name: 'Panah', cat: 'Bentuk-bentuk geometris', icon: '➔' },
    { id: 'arrowup', name: 'Tanda Panah Atas', cat: 'Bentuk-bentuk geometris', icon: '⬆' },
    { id: 'arrowdown', name: 'Tanda Panah Bawah', cat: 'Bentuk-bentuk geometris', icon: '⬇' },
    { id: 'box', name: 'Persegi / Zona', cat: 'Bentuk-bentuk geometris', icon: '▭' },
    { id: 'circle', name: 'Lingkaran', cat: 'Bentuk-bentuk geometris', icon: '○' },
    { id: 'ellipse', name: 'Elips', cat: 'Bentuk-bentuk geometris', icon: '⬭' },
    { id: 'triangle', name: 'Segitiga', cat: 'Bentuk-bentuk geometris', icon: '△' },
    { id: 'arc', name: 'Busur', cat: 'Bentuk-bentuk geometris', icon: '◜' },

    // 6. Anotasi
    { id: 'text', name: 'Teks', cat: 'Anotasi', icon: 'T' },
    { id: 'note', name: 'Catatan', cat: 'Anotasi', icon: '📝' },
    { id: 'pricenote', name: 'Catatan Harga', cat: 'Anotasi', icon: '💲' },
    { id: 'callout', name: 'Label Harga', cat: 'Anotasi', icon: '🏷' },
    { id: 'pin', name: 'Pin', cat: 'Anotasi', icon: '📍' },
    { id: 'flag', name: 'Tanda Bendera', cat: 'Anotasi', icon: '⚑' },
  ];

  const TOOL_CATEGORIES = [
    'Favorit',
    'Peralatan Tren',
    'Gann dan Fibonacci',
    'Motif',
    'Proyeksi dan pengukuran',
    'Bentuk-bentuk geometris',
    'Anotasi',
  ];

  const DEFAULT_FAV_TOOLS = ['trend', 'hline', 'hray', 'fib', 'long', 'short', 'box'];

  const DEFAULT_FIB_LEVELS = [
    { ratio: 0, color: '#94a3b8', enabled: true },
    { ratio: 0.236, color: '#ef4444', enabled: true },
    { ratio: 0.382, color: '#f59e0b', enabled: true },
    { ratio: 0.50, color: '#10b981', enabled: true },
    { ratio: 0.60, color: '#06b6d4', enabled: true },
    { ratio: 0.618, color: '#38bdf8', enabled: true },
    { ratio: 0.786, color: '#a855f7', enabled: true },
    { ratio: 1, color: '#94a3b8', enabled: true },
  ];

  const PALETTE = ['#38bdf8', '#fbbf24', '#10b981', '#ef4444', '#a855f7', '#f97316', '#ffffff'];
  const LINE_WIDTH_PRESETS = [1, 1.5, 2, 3, 4, 5];
  const FONT_SIZE_PRESETS = [10, 11, 12, 14, 16, 20, 24];

  const DEFAULT_INDICATORS = [
    { uid: 'ind-def-1', type: 'ma', params: { period: 20, method: 'EMA', source: 'close' }, color: '#38bdf8', visible: true },
    { uid: 'ind-def-2', type: 'ma', params: { period: 50, method: 'SMA', source: 'close' }, color: '#f59e0b', visible: true },
    { uid: 'ind-def-3', type: 'vol', params: { heightPct: 18 }, color: '#10b981', visible: true },
  ];

  let savedState = {};
  try { savedState = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) {}

  let favoriteTools = DEFAULT_FAV_TOOLS;
  try {
    const parsedFav = JSON.parse(localStorage.getItem(FAV_TOOLS_KEY));
    if (Array.isArray(parsedFav) && parsedFav.length) favoriteTools = parsedFav;
  } catch (e) {}

  let defaultFibLevels = DEFAULT_FIB_LEVELS;
  try {
    const parsedFib = JSON.parse(localStorage.getItem(FIB_DEFAULT_KEY));
    if (Array.isArray(parsedFib) && parsedFib.length) defaultFibLevels = parsedFib;
  } catch (e) {}

  const st = {
    symbol: savedState.symbol || 'XAUUSD',
    tf: savedState.tf || 'm15',
    chartType: savedState.chartType || 'candle',
    activeIndicators: Array.isArray(savedState.activeIndicators) ? savedState.activeIndicators : DEFAULT_INDICATORS,
    indDrawerOpen: false,
    candles: [],
    bid: 0,
    ask: 0,
    wsStatus: 'CONNECTING',
    syncStatus: 'SYNCED',
    tool: 'cursor',
    activeToolCat: 'Favorit',
    color: savedState.color || '#38bdf8',
    lineWidth: Number(savedState.lineWidth) || 1.5,
    lineStyle: savedState.lineStyle || 'solid',
    fontSize: Number(savedState.fontSize) || 11,
    showEndpointPrices: savedState.showEndpointPrices !== false,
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
        lineWidth: st.lineWidth,
        lineStyle: st.lineStyle,
        fontSize: st.fontSize,
        showEndpointPrices: st.showEndpointPrices,
      }));
    } catch (e) {}
  }

  function saveFavorites() {
    try { localStorage.setItem(FAV_TOOLS_KEY, JSON.stringify(favoriteTools)); } catch (e) {}
    renderFavQuickBar();
  }

  function getEmail() {
    return (typeof K !== 'undefined' && localStorage.getItem(K.email)) || '';
  }

  function meta() {
    return window.__aluChartMarkets
      ? window.__aluChartMarkets.getMeta(st.symbol)
      : { symbol: st.symbol, digits: 2, pip: 0.01, category: 'FXOPEN' };
  }

  function getPipUnit() {
    const sym = String(st.symbol || '').toUpperCase();
    if (sym.includes('XAU') || sym.includes('GOLD')) return 0.1;
    if (sym.includes('XAG') || sym.includes('SILVER')) return 0.01;
    if (sym.includes('BTC') || sym.includes('ETH') || sym.includes('US30') || sym.includes('NAS') || sym.includes('SPX')) return 1.0;
    if (sym.includes('JPY')) return 0.01;
    return 0.0001;
  }

  function fmtPrice(p) {
    if (!Number.isFinite(p)) return '-';
    return p.toFixed(meta().digits);
  }

  function applyLineDash(style, lw = 1.5) {
    if (style === 'dashed') ctx.setLineDash([Math.max(6, lw * 3.5), Math.max(4, lw * 2.2)]);
    else if (style === 'dotted') ctx.setLineDash([Math.max(1.5, lw * 1.1), Math.max(3, lw * 2)]);
    else ctx.setLineDash([]);
  }

  function drawEndpointPriceTag(x, y, price, color, alignSide, w, mainH) {
    if (!Number.isFinite(price)) return;
    ctx.save();
    ctx.setLineDash([]);
    const txt = fmtPrice(price);
    ctx.font = 'bold 9.5px monospace';
    const padX = 5;
    const tagW = ctx.measureText(txt).width + padX * 2;
    const tagH = 15;

    let bx = alignSide === 'left' ? x - tagW - 6 : x + 6;
    if (bx < 3) bx = x + 6;
    if (bx + tagW > w - 3) bx = Math.max(3, x - tagW - 6);

    let by = y - tagH / 2;
    by = Math.max(3, Math.min(mainH - tagH - 3, by));

    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, 2.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(9, 13, 22, 0.92)';
    ctx.fillRect(bx, by, tagW, tagH);
    ctx.strokeStyle = color;
    ctx.lineWidth = 1;
    ctx.strokeRect(bx, by, tagW, tagH);

    ctx.fillStyle = '#f8fafc';
    ctx.fillText(txt, bx + padX, by + 10.5);
    ctx.restore();
  }

  function formatIndicatorTitle(ind) {
    const p = ind.params || {};
    if (ind.type === 'ma') {
      const srcMap = { close: 'Close', open: 'Open', high: 'High', low: 'Low', hl2: 'HL/2', hlc3: 'HLC/3' };
      const srcTxt = srcMap[(p.source || 'close').toLowerCase()] || 'Close';
      return `${p.method || 'EMA'}(${p.period || 20}, ${srcTxt})`;
    }
    if (ind.type === 'bb') return `BB(${p.period || 20},${p.mult || 2})`;
    if (ind.type === 'vwap') return 'VWAP';
    if (ind.type === 'vol') return 'VOL';
    if (ind.type === 'rsi') return `RSI(${p.period || 14}) ${p.ob || 70}/${p.os || 30}`;
    if (ind.type === 'stoch') return `STOCH(${p.kPeriod || 14},${p.smoothK || 3},${p.dPeriod || 3})`;
    if (ind.type === 'macd') return `MACD(${p.fast || 12},${p.slow || 26},${p.sig || 9})`;
    return ind.type.toUpperCase();
  }

  function addIndicatorInstance(type) {
    const existingOfType = st.activeIndicators.filter(x => x.type === type);
    const uid = 'ind-' + Date.now() + '-' + Math.floor(Math.random() * 999);
    const col = PALETTE[st.activeIndicators.length % PALETTE.length];

    let inst = { uid, type, params: {}, color: col, visible: true };
    if (type === 'ma') {
      const smartPeriods = [20, 50, 100, 200, 9, 21];
      const nextP = smartPeriods[existingOfType.length % smartPeriods.length];
      inst.params = { period: nextP, method: existingOfType.length % 2 === 0 ? 'EMA' : 'SMA', source: 'close' };
    } else if (type === 'bb') {
      inst.params = { period: 20, mult: 2 };
    } else if (type === 'vwap') {
      inst.params = {};
      inst.color = '#c084fc';
    } else if (type === 'vol') {
      inst.params = { heightPct: 18 };
      inst.color = '#10b981';
    } else if (type === 'rsi') {
      inst.params = { period: existingOfType.length ? 7 : 14, ob: 70, os: 30, obColor: '#ef4444', osColor: '#10b981' };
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

  function toggleIndicatorVisibility(uid) {
    const ind = st.activeIndicators.find(x => x.uid === uid);
    if (!ind) return;
    ind.visible = ind.visible === false ? true : false;
    saveLocalState();
    renderIndicatorLegend();
    resizeCanvas();
  }

  // ---- Auto-Hide Disclaimer saat Tab Chart-Z Aktif ----
  function isChartTabActive() {
    const el = document.getElementById('pane-chart');
    if (!el) return false;
    return el.classList.contains('active') || (el.offsetParent !== null && getComputedStyle(el).display !== 'none');
  }

  function toggleChartDisclaimer(hide) {
    const root = document.getElementById('alu-ct-root');
    const allEls = document.querySelectorAll('div, p, footer, section, small');
    allEls.forEach(el => {
      if (root && root.contains(el)) return;
      if (el.querySelector('#pane-chart') || el.querySelector('nav')) return;
      const txt = (el.textContent || '').trim();
      if (txt.startsWith('DISCLAIMER:') && txt.length < 480) {
        if (hide) {
          if (el.dataset.aluPrevDisplay === undefined) {
            el.dataset.aluPrevDisplay = el.style.display || '';
          }
          el.style.display = 'none';
        } else if (el.dataset.aluPrevDisplay !== undefined) {
          el.style.display = el.dataset.aluPrevDisplay;
        }
      }
    });
  }

  function syncChartChromeState() {
    const active = isChartTabActive();
    toggleChartDisclaimer(active);
    if (active) resizeCanvas();
  }

  // ---- GitHub Drawings Sync (drawings.json) ----
  let saveTimer = null;
  async function loadDrawingsFromGitHub() {
    const email = getEmail();
    if (!email || typeof post !== 'function') return;
    st.syncStatus = 'LOADING...';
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
    renderCanvas();
  }

  function scheduleSaveDrawings() {
    st.syncStatus = 'SAVING...';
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
          if (st.wsStatus !== 'WS LIVE') st.wsStatus = 'REST LIVE';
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
              startFallbackPoll();
            } else {
              st.wsStatus = 'WS LIVE';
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
        startFallbackPoll();
      };
      ws.onclose = () => {
        if (st.wsStatus === 'WS LIVE') st.wsStatus = 'REST LIVE';
        startFallbackPoll();
      };
    } catch (e) {
      st.wsStatus = 'REST LIVE';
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

  function getPriceSourceSeries(bars, source = 'close') {
    const src = String(source || 'close').toLowerCase();
    if (src === 'open') return bars.map(c => c.o);
    if (src === 'high') return bars.map(c => c.h);
    if (src === 'low') return bars.map(c => c.l);
    if (src === 'hl2') return bars.map(c => (c.h + c.l) / 2);
    if (src === 'hlc3') return bars.map(c => (c.h + c.l + c.c) / 3);
    return bars.map(c => c.c);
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
      for (let j = 0; j < p; j++) sum += vals[i - j] * (p - j);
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
      if (day !== lastDay) { cumPV = 0; cumV = 0; lastDay = day; }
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
    for (let i = 0; i < kp - 1; i++) { kLine[i] = null; dLine[i] = null; }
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
    return st.activeIndicators.filter(x => x.visible !== false && (x.type === 'rsi' || x.type === 'stoch' || x.type === 'macd'));
  }

  function getLayoutMetrics() {
    const w = Math.max(100, width - PAD_RIGHT);
    const totalH = Math.max(120, height - PAD_BOTTOM);
    const subs = getActiveSubIndicators();
    const subH = subs.length ? Math.max(46, Math.min(72, Math.floor((totalH * 0.44) / subs.length))) : 0;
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
    const lw = Number(d.lineWidth) || 1.5;
    const lStyle = d.lineStyle || (d.dashed ? 'dashed' : 'solid');
    const fSize = Number(d.fontSize) || 11;
    const showEndPrices = d.showEndpointPrices !== false;

    ctx.strokeStyle = col;
    ctx.fillStyle = col;
    ctx.lineWidth = isSelected ? Math.max(lw + 0.6, 2) : lw;
    applyLineDash(lStyle, lw);

    if (d.type === 'hline' || d.type === 'hray') {
      const y = priceToY(d.p1, vr);
      const startX = d.type === 'hray' && d.t1 != null ? timeToX(d.t1, vr) : 0;
      ctx.beginPath();
      ctx.moveTo(startX, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.fillText(d.label, Math.max(8, startX + 6), y - 5);
      }
      ctx.fillRect(w + 2, y - 9, PAD_RIGHT - 4, 18);
      ctx.fillStyle = '#090d16';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(fmtPrice(d.p1), w + 5, y + 3);
      if (isSelected) drawHandle(d.type === 'hray' ? startX : w * 0.5, y);
    } else if (d.type === 'vline' || d.type === 'cyclical') {
      const x = timeToX(d.t1, vr);
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, mainH);
      ctx.stroke();
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.fillText(d.label, x + 5, 16);
      }
      if (isSelected) drawHandle(x, mainH * 0.5);
    } else if (d.type === 'crossline') {
      const x = timeToX(d.t1, vr), y = priceToY(d.p1, vr);
      ctx.beginPath();
      ctx.moveTo(0, y); ctx.lineTo(w, y);
      ctx.moveTo(x, 0); ctx.lineTo(x, mainH);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillRect(w + 2, y - 9, PAD_RIGHT - 4, 18);
      ctx.fillStyle = '#090d16';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(fmtPrice(d.p1), w + 5, y + 3);
      if (isSelected) drawHandle(x, y);
    } else if (['trend', 'ray', 'extline', 'infoline', 'angle', 'arrow', 'sineline'].includes(d.type)) {
      const anchorX1 = timeToX(d.t1, vr), anchorY1 = priceToY(d.p1, vr);
      const anchorX2 = timeToX(d.t2, vr), anchorY2 = priceToY(d.p2, vr);
      let drawX2 = anchorX2, drawY2 = anchorY2;

      if ((d.type === 'ray' || d.type === 'extline') && Math.abs(anchorX2 - anchorX1) > 1) {
        const slope = (anchorY2 - anchorY1) / (anchorX2 - anchorX1);
        if (d.type === 'extline') {
          ctx.beginPath();
          ctx.moveTo(0, anchorY1 + slope * (0 - anchorX1));
          ctx.lineTo(w, anchorY1 + slope * (w - anchorX1));
          ctx.stroke();
        } else {
          const targetX = anchorX2 > anchorX1 ? w : 0;
          drawY2 = anchorY1 + slope * (targetX - anchorX1);
          drawX2 = targetX;
          ctx.beginPath();
          ctx.moveTo(anchorX1, anchorY1);
          ctx.lineTo(drawX2, drawY2);
          ctx.stroke();
        }
      } else {
        ctx.beginPath();
        ctx.moveTo(anchorX1, anchorY1);
        ctx.lineTo(anchorX2, anchorY2);
        ctx.stroke();
      }
      ctx.setLineDash([]);

      if (d.type === 'arrow') {
        const ang = Math.atan2(anchorY2 - anchorY1, anchorX2 - anchorX1);
        const headLen = Math.max(10, lw * 4);
        ctx.beginPath();
        ctx.moveTo(anchorX2, anchorY2);
        ctx.lineTo(anchorX2 - headLen * Math.cos(ang - 0.4), anchorY2 - headLen * Math.sin(ang - 0.4));
        ctx.lineTo(anchorX2 - headLen * Math.cos(ang + 0.4), anchorY2 - headLen * Math.sin(ang + 0.4));
        ctx.closePath();
        ctx.fill();
      } else if (d.type === 'infoline') {
        const pipDiff = Math.round((d.p2 - d.p1) / getPipUnit());
        const barsDiff = Math.round(timeToIndexFloat(d.t2) - timeToIndexFloat(d.t1));
        const infoTxt = `${pipDiff >= 0 ? '+' : ''}${pipDiff} pips (${barsDiff} bar)`;
        ctx.font = `bold ${fSize}px monospace`;
        ctx.fillText(infoTxt, (anchorX1 + anchorX2) / 2, (anchorY1 + anchorY2) / 2 - 6);
      } else if (d.type === 'angle') {
        const deg = (-Math.atan2(anchorY2 - anchorY1, anchorX2 - anchorX1) * 180 / Math.PI).toFixed(1);
        ctx.font = `bold ${fSize}px monospace`;
        ctx.fillText(`${deg}°`, anchorX1 + 14, anchorY1 - 6);
      } else if (d.label) {
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.fillText(d.label, (anchorX1 + anchorX2) / 2, (anchorY1 + anchorY2) / 2 - 6);
      }

      if (showEndPrices) {
        const leftIs1 = anchorX1 <= anchorX2;
        drawEndpointPriceTag(anchorX1, anchorY1, d.p1, col, leftIs1 ? 'left' : 'right', w, mainH);
        drawEndpointPriceTag(anchorX2, anchorY2, d.p2, col, leftIs1 ? 'right' : 'left', w, mainH);
      }

      if (isSelected) {
        drawHandle(anchorX1, anchorY1);
        drawHandle(anchorX2, anchorY2);
      }
    } else if (['channel', 'disjoint', 'flattop', 'fibchannel'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const offsetY = d.chOffsetY != null ? d.chOffsetY : -38;
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.beginPath();
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.lineTo(x2, y2 + offsetY); ctx.lineTo(x1, y1 + offsetY);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      ctx.beginPath();
      ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
      ctx.moveTo(x1, y1 + offsetY); ctx.lineTo(x2, y2 + offsetY);
      ctx.stroke();

      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.moveTo(x1, y1 + offsetY / 2); ctx.lineTo(x2, y2 + offsetY / 2);
      ctx.stroke();
      ctx.restore();

      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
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
          sumX += k; sumY += yVal; sumXY += k * yVal; sumXX += k * k;
        }
        const denom = n * sumXX - sumX * sumX || 1;
        const slope = (n * sumXY - sumX * sumY) / denom;
        const intercept = (sumY - slope * sumX) / n;
        let sqErr = 0;
        for (let k = 0; k < n; k++) {
          const err = st.candles[startI + k].c - (intercept + slope * k);
          sqErr += err * err;
        }
        const std = Math.sqrt(sqErr / n);
        const mult = d.devMult || 2;
        const pStart = intercept, pEnd = intercept + slope * (n - 1);
        const xStart = indexToX(startI, vr), xEnd = indexToX(endI, vr);
        const yMid1 = priceToY(pStart, vr), yMid2 = priceToY(pEnd, vr);
        const yUp1 = priceToY(pStart + mult * std, vr), yUp2 = priceToY(pEnd + mult * std, vr);
        const yDn1 = priceToY(pStart - mult * std, vr), yDn2 = priceToY(pEnd - mult * std, vr);

        ctx.save();
        ctx.globalAlpha = 0.14;
        ctx.beginPath();
        ctx.moveTo(xStart, yUp1); ctx.lineTo(xEnd, yUp2);
        ctx.lineTo(xEnd, yDn2); ctx.lineTo(xStart, yDn1);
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

        if (isSelected) { drawHandle(xStart, yMid1); drawHandle(xEnd, yMid2); }
      }
    } else if (d.type === 'vp') {
      const i1 = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t1))));
      const i2 = Math.max(0, Math.min(st.candles.length - 1, Math.round(timeToIndexFloat(d.t2))));
      const startI = Math.min(i1, i2), endI = Math.max(i1, i2);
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
          const c = st.candles[i], v = getBarVolume(c);
          const b0 = Math.max(0, Math.floor((c.l - lo) / step));
          const b1 = Math.min(rows - 1, Math.floor((c.h - lo) / step));
          const share = v / (b1 - b0 + 1);
          for (let b = b0; b <= b1; b++) bins[b] += share;
        }
        let maxBin = 0, pocIdx = 0;
        bins.forEach((val, idx) => { if (val > maxBin) { maxBin = val; pocIdx = idx; } });

        const yTop = priceToY(hi, vr), yBot = priceToY(lo, vr);
        ctx.save();
        ctx.strokeStyle = 'rgba(148,163,184,0.35)';
        ctx.strokeRect(xLeft, yTop, boxW, yBot - yTop);
        for (let b = 0; b < rows; b++) {
          const p0 = lo + b * step, p1 = p0 + step;
          const y0 = priceToY(p1, vr), y1 = priceToY(p0, vr);
          const barLen = maxBin > 0 ? (bins[b] / maxBin) * (boxW * 0.85) : 0;
          ctx.fillStyle = b === pocIdx ? 'rgba(251, 191, 36, 0.85)' : 'rgba(56, 189, 248, 0.38)';
          ctx.fillRect(xLeft + 1, y0 + 0.5, barLen, Math.max(1.5, y1 - y0 - 1));
        }
        const pocPrice = lo + (pocIdx + 0.5) * step;
        const yPoc = priceToY(pocPrice, vr);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(xLeft, yPoc); ctx.lineTo(xRight, yPoc); ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.font = `bold ${fSize}px monospace`;
        ctx.fillText(`${d.label || 'VP'} POC: ${fmtPrice(pocPrice)}`, xLeft + 4, yTop - 4);
        ctx.restore();
        if (isSelected) { drawHandle(xLeft, (yTop + yBot) / 2); drawHandle(xRight, (yTop + yBot) / 2); }
      }
    } else if (['box', 'gannbox', 'pricerange', 'daterange', 'datepricerange', 'brush', 'highlighter'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
      ctx.save();
      ctx.globalAlpha = d.type === 'highlighter' ? 0.32 : 0.18;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.restore();
      ctx.strokeRect(rx, ry, rw, rh);
      ctx.setLineDash([]);

      if (d.type === 'gannbox') {
        ctx.beginPath();
        ctx.moveTo(rx, ry); ctx.lineTo(rx + rw, ry + rh);
        ctx.moveTo(rx, ry + rh); ctx.lineTo(rx + rw, ry);
        ctx.moveTo(rx + rw / 2, ry); ctx.lineTo(rx + rw / 2, ry + rh);
        ctx.moveTo(rx, ry + rh / 2); ctx.lineTo(rx + rw, ry + rh / 2);
        ctx.stroke();
      } else if (d.type === 'pricerange' || d.type === 'datepricerange') {
        const pipDiff = Math.round((d.p2 - d.p1) / getPipUnit());
        ctx.font = `bold ${fSize}px monospace`;
        ctx.fillText(`${pipDiff >= 0 ? '+' : ''}${pipDiff} pips`, rx + 5, ry + fSize + 3);
      } else if (d.label) {
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.fillText(d.label, rx + 5, ry + fSize + 3);
      }
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (['circle', 'ellipse', 'fibcircle'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const rx = Math.abs(x2 - x1) / 2 || 20;
      const ry = d.type === 'circle' ? rx : (Math.abs(y2 - y1) / 2 || 20);
      const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
      ctx.save();
      ctx.globalAlpha = 0.14;
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.beginPath(); ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (['triangle', 'triangle_pat', 'xabcd', 'cypher', 'hns', 'abcd', 'elliott15', 'elliottabc'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const xm = (x1 + x2) / 2;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(xm, y2);
      ctx.lineTo(x2, (y1 + y2) / 2);
      if (d.type === 'triangle' || d.type === 'triangle_pat') ctx.closePath();
      ctx.stroke();
      ctx.font = `bold ${fSize}px sans-serif`;
      ctx.fillText(d.label || d.type.toUpperCase(), xm - 14, y2 - 6);
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (['fib', 'fibext', 'fibfan', 'gannfan', 'pitchfork'].includes(d.type)) {
      const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
      const left = Math.min(x1, x2), right = Math.max(x1, x2, left + 85);
      const fibLevels = Array.isArray(d.fibLevels) && d.fibLevels.length
        ? d.fibLevels
        : defaultFibLevels;

      ctx.font = `bold ${Math.max(9.5, fSize - 1)}px monospace`;
      for (const lvObj of fibLevels) {
        if (lvObj.enabled === false) continue;
        const lv = Number(lvObj.ratio);
        const lvCol = lvObj.color || col;
        const p = d.p1 + (d.p2 - d.p1) * lv;
        const y = priceToY(p, vr);

        ctx.save();
        ctx.strokeStyle = lvCol;
        ctx.fillStyle = lvCol;
        ctx.lineWidth = lw;
        ctx.globalAlpha = (lv === 0.5 || lv === 0.6 || lv === 0.618 || lv === 0.786) ? 0.98 : 0.68;
        if (d.lineStyle) {
          applyLineDash(d.lineStyle, lw);
        } else {
          ctx.setLineDash(lv === 0 || lv === 1 ? [] : [4, 3]);
        }
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillText(`${lv.toFixed(lv % 0.01 === 0 ? 2 : 3)} (${fmtPrice(p)})`, left + 4, y - 3);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.setLineDash([]);
      if (d.label) {
        ctx.font = `bold ${fSize}px sans-serif`;
        ctx.fillText(d.label, left + 4, priceToY(Math.max(d.p1, d.p2), vr) - 14);
      }
      if (isSelected) {
        drawHandle(x1, priceToY(d.p1, vr));
        drawHandle(x2, priceToY(d.p2, vr));
      }
    } else if (d.type === 'long' || d.type === 'short' || d.type === 'forecast') {
      const isShort = d.type === 'short';
      const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
      const left = Math.min(x1, x2);
      const right = Math.max(x1, x2, left + 95);
      const rw = right - left;
      const midX = (left + right) / 2;

      const entry = d.p1;
      const tp = d.p2;
      const pipUnit = getPipUnit();
      const defaultRisk = Math.max(Math.abs(tp - entry) * 0.5, pipUnit * 20);
      if (d.sl == null) {
        d.sl = !isShort ? entry - defaultRisk : entry + defaultRisk;
      }
      const sl = d.sl;

      const yEntry = priceToY(entry, vr);
      const yTp = priceToY(tp, vr);
      const ySl = priceToY(sl, vr);

      const tpPips = Math.round(Math.abs(tp - entry) / pipUnit);
      const slPips = Math.round(Math.abs(sl - entry) / pipUnit);
      const rr = slPips > 0 ? (tpPips / slPips).toFixed(2) : '0.00';

      ctx.save();
      ctx.setLineDash([]);

      // Zona Profit (Hijau)
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.fillRect(left, Math.min(yEntry, yTp), rw, Math.abs(yTp - yEntry));
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
      ctx.strokeRect(left, Math.min(yEntry, yTp), rw, Math.abs(yTp - yEntry));

      // Zona Stop Loss (Merah)
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.fillRect(left, Math.min(yEntry, ySl), rw, Math.abs(ySl - yEntry));
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
      ctx.strokeRect(left, Math.min(yEntry, ySl), rw, Math.abs(ySl - yEntry));

      // Tanpa garis entry putih — batas zona hijau & merah sudah bersih
      // Semua teks (TP, SL, dan BUY/SELL Entry) di posisi KANAN
      ctx.textAlign = 'right';
      ctx.font = 'bold 9.5px monospace';

      ctx.fillStyle = '#34d399';
      ctx.fillText(`TP: +${tpPips}p (1:${rr})`, right - 5, !isShort ? yTp + 12 : yTp - 5);

      ctx.fillStyle = '#f87171';
      ctx.fillText(`SL: -${slPips}p`, right - 5, !isShort ? ySl - 5 : ySl + 12);

      // Badge BUY / SELL (menggantikan running pip) di posisi kanan garis entry
      const sideLbl = d.label ? d.label : (!isShort ? 'BUY' : 'SELL');
      ctx.font = `bold ${Math.max(10, fSize - 1)}px monospace`;
      const bw = ctx.measureText(sideLbl).width + 12;
      const bh = 18;
      const bx = right - bw - 4;
      const by = yEntry - bh / 2;

      ctx.fillStyle = !isShort ? 'rgba(5, 150, 105, 0.92)' : 'rgba(220, 38, 38, 0.92)';
      ctx.fillRect(bx, by, bw, bh);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(bx, by, bw, bh);

      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(sideLbl, bx + bw / 2, yEntry + 3.5);
      ctx.textAlign = 'left';
      ctx.restore();

      if (isSelected) {
        drawHandle(left, yEntry);
        drawHandle(right, yEntry);
        drawHandle(midX, yTp);
        drawHandle(midX, ySl);
      }
    } else if (['text', 'callout', 'note', 'pricenote', 'pin', 'flag', 'arrowup', 'arrowdown'].includes(d.type)) {
      const x = timeToX(d.t1, vr), y = priceToY(d.p1, vr);
      ctx.setLineDash([]);
      const prefix = d.type === 'pin' ? '📍 ' : d.type === 'flag' ? '⚑ ' : d.type === 'arrowup' ? '⬆ ' : d.type === 'arrowdown' ? '⬇ ' : '';
      const label = (d.type === 'callout' || d.type === 'pricenote')
        ? `${prefix}${d.label || 'Level'} (${fmtPrice(d.p1)})`
        : `${prefix}${d.label || d.text || 'Note'}`;
      ctx.font = `bold ${fSize}px sans-serif`;
      const padX = Math.max(6, Math.round(fSize * 0.55));
      const boxH = fSize + 9;
      const tw = ctx.measureText(label).width + padX * 2;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
      ctx.fillRect(x, y - boxH + 4, tw, boxH);
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.strokeRect(x, y - boxH + 4, tw, boxH);
      ctx.fillStyle = col;
      ctx.fillText(label, x + padX, y - 2);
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
    const volInds = st.activeIndicators.filter(x => x.type === 'vol' && x.visible !== false);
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

    // Overlay Indicators
    const closes = dispBars.map(c => c.c);
    if (closes.length) {
      st.activeIndicators.forEach(ind => {
        if (ind.visible === false) return;
        const p = ind.params || {};
        if (ind.type === 'ma') {
          const method = (p.method || 'EMA').toUpperCase();
          const period = Number(p.period) || 20;
          const srcSeries = getPriceSourceSeries(dispBars, p.source || 'close');
          const series = method === 'SMA' ? calcSMA(srcSeries, period)
            : method === 'WMA' ? calcWMA(srcSeries, period)
            : calcEMA(srcSeries, period);
          drawLineSeries(series, vr, ind.color || '#38bdf8', Number(p.lineWidth) || 1.6);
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

    // Live Bid Line + Price Badge + Candle Countdown (di Axis Y kanan)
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
      const ob = Math.max(1, Math.min(99, Number(p.ob) || 70));
      const os = Math.max(1, Math.min(99, Number(p.os) || 30));
      const obCol = p.obColor || '#ef4444';
      const osCol = p.osColor || '#10b981';
      const rsi = calcRSI(closes, period);
      const yOb = yVal(ob, 0, 100);
      const yOs = yVal(os, 0, 100);

      ctx.fillStyle = 'rgba(56, 189, 248, 0.06)';
      ctx.fillRect(0, Math.min(yOb, yOs), w, Math.abs(yOs - yOb));

      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.strokeStyle = obCol;
      ctx.beginPath(); ctx.moveTo(0, yOb); ctx.lineTo(w, yOb); ctx.stroke();

      ctx.strokeStyle = osCol;
      ctx.beginPath(); ctx.moveTo(0, yOs); ctx.lineTo(w, yOs); ctx.stroke();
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
      ctx.fillText(`RSI(${period}) OB:${ob} OS:${os} • ${lastRsi != null ? lastRsi.toFixed(1) : '-'} ⚙`, 6, topY + 11);
      ctx.fillStyle = obCol;
      ctx.fillText(String(ob), w + 6, yOb + 3);
      ctx.fillStyle = osCol;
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
      ctx.fillText(`STOCH(${kp},${sk},${dp}): ${lk != null ? lk.toFixed(1) : '-'}/${ld != null ? ld.toFixed(1) : '-'} ⚙`, 6, topY + 11);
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
      ctx.fillText(`MACD(${fast},${slow},${sig}): ${lm != null ? lm.toFixed(meta().digits) : '-'} ⚙`, 6, topY + 11);
    }
  }

  // ---- Capture & Download Gambar Chart (High-Res PNG + Share) ----
  function captureChartImage() {
    closeAllPopovers();
    if (!canvas || width <= 0 || height <= 0) return;

    const prevSelected = st.selectedId;
    const prevCrosshair = st.crosshair;
    st.selectedId = null;
    st.crosshair = null;
    renderCanvas();

    const dpr = Math.max(2, window.devicePixelRatio || 2);
    const headerH = 34;
    const outW = Math.round(width * dpr);
    const outH = Math.round((height + headerH) * dpr);

    const outCanvas = document.createElement('canvas');
    outCanvas.width = outW;
    outCanvas.height = outH;
    const octx = outCanvas.getContext('2d');
    octx.scale(dpr, dpr);

    octx.fillStyle = '#0f172a';
    octx.fillRect(0, 0, width, headerH);
    octx.strokeStyle = '#1e293b';
    octx.lineWidth = 1;
    octx.beginPath();
    octx.moveTo(0, headerH - 0.5);
    octx.lineTo(width, headerH - 0.5);
    octx.stroke();

    octx.fillStyle = '#38bdf8';
    octx.fillRect(8, 8, 56, 18);
    octx.fillStyle = '#090d16';
    octx.font = 'bold 9.5px sans-serif';
    octx.fillText('CHART-Z', 14, 20);

    octx.fillStyle = '#f8fafc';
    octx.font = 'bold 12px sans-serif';
    const pairTitle = `${st.symbol} • ${st.tf.toUpperCase()}`;
    octx.fillText(pairTitle, 72, 21);

    const visibleInds = st.activeIndicators.filter(x => x.visible !== false);
    const indSummary = visibleInds.slice(0, 3).map(formatIndicatorTitle).join(' ');
    if (indSummary && width > 320) {
      const pairW = octx.measureText(pairTitle).width;
      octx.fillStyle = '#94a3b8';
      octx.font = '9px monospace';
      octx.fillText(indSummary, 80 + pairW, 20.5);
    }

    const nowDt = new Date();
    const timeStr = `${String(nowDt.getHours()).padStart(2, '0')}:${String(nowDt.getMinutes()).padStart(2, '0')}`;
    octx.textAlign = 'right';
    octx.fillStyle = '#64748b';
    octx.font = '10px monospace';
    octx.fillText(timeStr, width - 8, 21);
    octx.textAlign = 'left';

    octx.drawImage(canvas, 0, headerH, width, height);

    const { w, mainH } = getLayoutMetrics();
    const wmText = 'Chart-Z • Trader Receh';
    octx.font = 'bold 9px sans-serif';
    const wmW = octx.measureText(wmText).width + 12;
    const wmX = Math.max(6, w - wmW - 6);
    const wmY = headerH + mainH - 20;
    octx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    octx.fillRect(wmX, wmY, wmW, 15);
    octx.fillStyle = 'rgba(148, 163, 184, 0.85)';
    octx.fillText(wmText, wmX + 6, wmY + 10.5);

    st.selectedId = prevSelected;
    st.crosshair = prevCrosshair;
    renderCanvas();

    const stamp = `${nowDt.getFullYear()}${String(nowDt.getMonth() + 1).padStart(2, '0')}${String(nowDt.getDate()).padStart(2, '0')}_${String(nowDt.getHours()).padStart(2, '0')}${String(nowDt.getMinutes()).padStart(2, '0')}${String(nowDt.getSeconds()).padStart(2, '0')}`;
    const fileName = `ChartZ_${st.symbol}_${st.tf.toUpperCase()}_${stamp}.png`;
    const dataUrl = outCanvas.toDataURL('image/png');

    const triggerDownload = () => {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };
    triggerDownload();

    outCanvas.toBlob(blob => {
      openCapturePreviewModal(dataUrl, blob, fileName, triggerDownload);
    }, 'image/png');
  }

  function openCapturePreviewModal(dataUrl, blob, fileName, triggerDownloadFn) {
    let modal = document.getElementById('alu-ct-cap-modal');
    if (modal) modal.remove();

    modal = document.createElement('div');
    modal.id = 'alu-ct-cap-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.88);display:flex;align-items:center;justify-content:center;padding:14px;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="width:100%;max-width:420px;background:#0f172a;border:1px solid #334155;border-radius:16px;padding:12px;color:#f8fafc;box-shadow:0 20px 44px rgba(0,0,0,0.75);display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>
            <strong style="font-size:13px;color:#34d399;">📷 Capture Chart Siap</strong>
            <div style="font-size:10px;color:#94a3b8;font-family:monospace;">${fileName}</div>
          </div>
          <button id="alu-cap-close" style="background:#1e293b;color:#fff;border:none;border-radius:8px;padding:5px 10px;font-weight:700;">✕</button>
        </div>

        <div style="border:1px solid #1e293b;border-radius:10px;overflow:hidden;background:#090d16;max-height:55vh;display:flex;align-items:center;justify-content:center;">
          <img src="${dataUrl}" alt="${fileName}" style="width:100%;height:auto;max-height:55vh;object-fit:contain;display:block;">
        </div>

        <div style="display:flex;gap:8px;">
          <button id="alu-cap-dl" style="flex:1;padding:9px;border-radius:9px;border:none;background:#10b981;color:#052e16;font-weight:800;font-size:12px;">⬇ Download PNG</button>
          <button id="alu-cap-share" style="flex:1;padding:9px;border-radius:9px;border:1px solid #38bdf8;background:#1e293b;color:#38bdf8;font-weight:800;font-size:12px;">📤 Share / Kirim</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.onclick = e => { if (e.target === modal) modal.remove(); };
    modal.querySelector('#alu-cap-close').onclick = () => modal.remove();
    modal.querySelector('#alu-cap-dl').onclick = triggerDownloadFn;
    modal.querySelector('#alu-cap-share').onclick = async () => {
      try {
        if (blob && navigator.share) {
          const file = new File([blob], fileName, { type: 'image/png' });
          if (!navigator.canShare || navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: `${st.symbol} ${st.tf.toUpperCase()} - Chart-Z`,
            });
            return;
          }
        }
      } catch (e) {}
      triggerDownloadFn();
    };
  }

  // ---- Hit Test Geometris Ketat (Hanya Tersentuh Jika Tepat Mengenai Tool) ----
  function distToSegment(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function distToRay(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    t = Math.max(0, t);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function distToInfiniteLine(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq === 0) return Math.hypot(px - x1, py - y1);
    const t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  function hitTestDrawing(x, y, vr) {
    const { w } = getLayoutMetrics();
    const list = getDrawings();
    const LINE_TOL = 9.5;
    const HANDLE_TOL = 14;

    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      const isSel = d.id === st.selectedId;

      if (d.type === 'long' || d.type === 'short' || d.type === 'forecast') {
        const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
        const left = Math.min(x1, x2);
        const right = Math.max(x1, x2, left + 95);
        const midX = (left + right) / 2;
        const yEntry = priceToY(d.p1, vr);
        const yTp = priceToY(d.p2, vr);
        const ySl = priceToY(d.sl ?? d.p1, vr);

        if (isSel) {
          if (Math.hypot(x - left, y - yEntry) <= HANDLE_TOL) return { item: d, handle: 'pos_left' };
          if (Math.hypot(x - right, y - yEntry) <= HANDLE_TOL) return { item: d, handle: 'pos_right' };
          if (Math.hypot(x - midX, y - yTp) <= HANDLE_TOL) return { item: d, handle: 'pos_tp' };
          if (Math.hypot(x - midX, y - ySl) <= HANDLE_TOL) return { item: d, handle: 'pos_sl' };
        }

        const minY = Math.min(yEntry, yTp, ySl);
        const maxY = Math.max(yEntry, yTp, ySl);
        const inX = x >= left - 6 && x <= right + 6;
        const inY = y >= minY - 6 && y <= maxY + 6;

        // Tersentuh jika mengenai garis batas TP/SL/Entry, tepi kiri/kanan, atau badge BUY/SELL di kanan
        const nearHorizBorder = inX && (
          Math.abs(y - yEntry) <= LINE_TOL ||
          Math.abs(y - yTp) <= LINE_TOL ||
          Math.abs(y - ySl) <= LINE_TOL
        );
        const nearVertBorder = inY && (
          Math.abs(x - left) <= LINE_TOL ||
          Math.abs(x - right) <= LINE_TOL
        );
        const onRightLabel = x >= right - 58 && x <= right + 4 && Math.abs(y - yEntry) <= 13;

        if (nearHorizBorder || nearVertBorder || onRightLabel) {
          return { item: d, handle: 'move' };
        }
        // Jika posisi sudah dipilih (selected), menyentuh bagian dalam kotak juga bisa menggesernya
        if (isSel && x >= left && x <= right && y >= minY && y <= maxY) {
          return { item: d, handle: 'move' };
        }
      } else if (d.type === 'hline') {
        if (x <= w && Math.abs(priceToY(d.p1, vr) - y) <= LINE_TOL) {
          return { item: d, handle: 'move' };
        }
      } else if (d.type === 'hray') {
        const startX = d.t1 != null ? timeToX(d.t1, vr) : 0;
        if (x >= startX - 8 && x <= w && Math.abs(priceToY(d.p1, vr) - y) <= LINE_TOL) {
          return { item: d, handle: 'move' };
        }
      } else if (d.type === 'vline' || d.type === 'cyclical') {
        if (Math.abs(timeToX(d.t1, vr) - x) <= LINE_TOL) {
          return { item: d, handle: 'move' };
        }
      } else if (d.type === 'crossline') {
        const cx = timeToX(d.t1, vr), cy = priceToY(d.p1, vr);
        if (Math.abs(cx - x) <= LINE_TOL || Math.abs(cy - y) <= LINE_TOL) {
          return { item: d, handle: 'move' };
        }
      } else if (['trend', 'ray', 'extline', 'infoline', 'angle', 'arrow', 'sineline'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };

        const dist = d.type === 'ray' ? distToRay(x, y, x1, y1, x2, y2)
          : d.type === 'extline' ? distToInfiniteLine(x, y, x1, y1, x2, y2)
          : distToSegment(x, y, x1, y1, x2, y2);
        if (dist <= LINE_TOL) return { item: d, handle: 'move' };
      } else if (['channel', 'disjoint', 'flattop', 'fibchannel'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        const offsetY = d.chOffsetY != null ? d.chOffsetY : -38;
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };

        const d1 = distToSegment(x, y, x1, y1, x2, y2);
        const d2 = distToSegment(x, y, x1, y1 + offsetY, x2, y2 + offsetY);
        const dMid = distToSegment(x, y, x1, y1 + offsetY / 2, x2, y2 + offsetY / 2);
        if (Math.min(d1, d2, dMid) <= LINE_TOL) return { item: d, handle: 'move' };
      } else if (['fib', 'fibext', 'fibfan', 'gannfan', 'pitchfork'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };

        const left = Math.min(x1, x2), right = Math.max(x1, x2, left + 85);
        if (x >= left - 4 && x <= right + 4) {
          const fibLevels = Array.isArray(d.fibLevels) && d.fibLevels.length ? d.fibLevels : defaultFibLevels;
          for (const lvObj of fibLevels) {
            if (lvObj.enabled === false) continue;
            const p = d.p1 + (d.p2 - d.p1) * Number(lvObj.ratio);
            if (Math.abs(y - priceToY(p, vr)) <= 8) {
              return { item: d, handle: 'move' };
            }
          }
        }
      } else if (['box', 'gannbox', 'pricerange', 'daterange', 'datepricerange', 'brush', 'highlighter', 'vp', 'regchannel'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };

        const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
        const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
        const inX = x >= rx - 6 && x <= rx + rw + 6;
        const inY = y >= ry - 6 && y <= ry + rh + 6;
        const onEdge = (inX && (Math.abs(y - ry) <= LINE_TOL || Math.abs(y - (ry + rh)) <= LINE_TOL)) ||
                       (inY && (Math.abs(x - rx) <= LINE_TOL || Math.abs(x - (rx + rw)) <= LINE_TOL));
        if (onEdge) return { item: d, handle: 'move' };
        if (isSel && x >= rx && x <= rx + rw && y >= ry && y <= ry + rh) return { item: d, handle: 'move' };
      } else if (['circle', 'ellipse', 'fibcircle'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };

        const rx = Math.abs(x2 - x1) / 2 || 20;
        const ry = d.type === 'circle' ? rx : (Math.abs(y2 - y1) / 2 || 20);
        const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
        const norm = Math.hypot((x - cx) / rx, (y - cy) / ry);
        if (Math.abs(norm - 1) <= 0.22 || (isSel && norm <= 1)) return { item: d, handle: 'move' };
      } else if (['triangle', 'triangle_pat', 'xabcd', 'cypher', 'hns', 'abcd', 'elliott15', 'elliottabc'].includes(d.type)) {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
        const xm = (x1 + x2) / 2, ym = (y1 + y2) / 2;
        if (Math.hypot(x - x1, y - y1) <= HANDLE_TOL) return { item: d, handle: 'h1' };
        if (Math.hypot(x - x2, y - y2) <= HANDLE_TOL) return { item: d, handle: 'h2' };

        const dA = distToSegment(x, y, x1, y1, xm, y2);
        const dB = distToSegment(x, y, xm, y2, x2, ym);
        const dC = distToSegment(x, y, x2, ym, x1, y1);
        if (Math.min(dA, dB, dC) <= LINE_TOL) return { item: d, handle: 'move' };
      } else {
        // Anotasi Teks / Callout / Pin / Flag
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const fSize = Number(d.fontSize) || 11;
        const boxH = fSize + 10;
        const approxW = Math.max(48, ((d.label || d.text || 'Note').length + 4) * (fSize * 0.62));
        if (x >= x1 - 4 && x <= x1 + approxW + 4 && y >= y1 - boxH && y <= y1 + 8) {
          return { item: d, handle: 'move' };
        }
      }
    }
    return null;
  }

  // ---- 1:1 Natural Pointer Events ----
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

      if (pointers.size === 2) {
        const pts = Array.from(pointers.values());
        pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        startBarW = st.barWidth;
        dragMode = 'pinch';
        return;
      }

      const { w, totalH, mainH, subH, subs } = getLayoutMetrics();

      // Tap langsung pada label header sub-pane (RSI / STOCH / MACD) -> buka setting indikator
      if (pos.y > mainH && pos.y < totalH && pos.x < w - 10 && subs.length) {
        const subIdx = Math.floor((pos.y - mainH) / subH);
        const relY = (pos.y - mainH) % subH;
        if (subs[subIdx] && relY <= 18) {
          openIndicatorSettingsModal(subs[subIdx].uid);
          return;
        }
      }

      const now = Date.now();
      const zone = pos.x >= w ? 'price' : pos.y >= totalH ? 'time' : 'main';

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

      if (pos.x >= w) {
        dragMode = 'zoom_price';
        st.activeAxisDrag = 'price';
        startPriceZoom = st.priceScaleZoom;
        renderCanvas();
        return;
      }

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

      const singleTapTools = ['hline', 'hray', 'vline', 'cyclical', 'crossline'];
      const textPromptTools = ['text', 'callout', 'note', 'pricenote', 'pin', 'flag', 'arrowup', 'arrowdown'];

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
      } else if (singleTapTools.includes(st.tool)) {
        const item = {
          id: 'd-' + Date.now(),
          type: st.tool,
          t1: t,
          p1: p,
          color: st.color,
          lineWidth: st.lineWidth,
          lineStyle: st.lineStyle,
          fontSize: st.fontSize,
          label: '',
        };
        getDrawings().push(item);
        st.selectedId = item.id;
        st.tool = 'cursor';
        updateToolButtons();
        updateSelectionToolbar();
        scheduleSaveDrawings();
        dragging = false;
      } else if (textPromptTools.includes(st.tool)) {
        const defaultTxt = st.tool === 'callout' || st.tool === 'pricenote' ? 'Key Level'
          : st.tool === 'arrowup' ? 'Buy' : st.tool === 'arrowdown' ? 'Sell' : 'OB / Liquidity';
        const txt = prompt('Masukkan teks / nama catatan:', defaultTxt);
        if (txt) {
          const item = {
            id: 'd-' + Date.now(),
            type: st.tool,
            t1: t,
            p1: p,
            label: txt,
            text: txt,
            color: st.color,
            lineWidth: st.lineWidth,
            fontSize: st.fontSize,
          };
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
        const pipUnit = getPipUnit();
        const deltaP = pipUnit * 35;
        st.draft = {
          id: 'd-' + Date.now(),
          type: st.tool,
          t1: t,
          p1: p,
          t2: t + defaultWidthT,
          p2: st.tool === 'short' ? p - deltaP * 2 : p + deltaP * 2,
          sl: (st.tool === 'long' || st.tool === 'forecast') ? p - deltaP : st.tool === 'short' ? p + deltaP : undefined,
          fibLevels: st.tool.startsWith('fib') ? JSON.parse(JSON.stringify(defaultFibLevels)) : undefined,
          color: st.color,
          lineWidth: st.lineWidth,
          lineStyle: st.lineStyle,
          fontSize: st.fontSize,
          showEndpointPrices: st.showEndpointPrices,
          label: '',
        };
      }
      renderCanvas();
    });

    canvas.addEventListener('pointermove', ev => {
      const pos = getPos(ev);
      if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, pos);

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
        const factor = Math.exp(dx * 0.0085);
        st.barWidth = Math.max(2, Math.min(42, startBarW * factor));
        renderCanvas();
        return;
      }

      if (dragMode === 'pan') {
        const dx = pos.x - startX;
        const dy = pos.y - startY;
        const visibleBars = Math.max(6, w / st.barWidth);
        st.rightOffset = Math.max(
          -visibleBars * 0.4,
          Math.min(st.candles.length + visibleBars * 0.85, startOffset - dx / st.barWidth)
        );
        st.pricePanOffset = startPricePan + (dy / mainH) * startPriceSpan;
        renderCanvas();
        return;
      }

      const vr = getVisibleRange();
      if (dragMode === 'draw' && st.draft) {
        st.draft.t2 = xToTime(pos.x, vr);
        st.draft.p2 = yToPrice(pos.y, vr);
        if (st.draft.type === 'long' || st.draft.type === 'short' || st.draft.type === 'forecast') {
          const risk = Math.max(Math.abs(st.draft.p2 - st.draft.p1) * 0.5, getPipUnit() * 10);
          st.draft.sl = st.draft.type === 'short' ? st.draft.p1 + risk : st.draft.p1 - risk;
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
            d.t1 = curT; d.p1 = curP;
          } else if (dragMode === 'h2') {
            d.t2 = curT; d.p2 = curP;
          } else if (dragMode === 'pos_left') {
            if (moveOrig.t1 <= moveOrig.t2) d.t1 = curT; else d.t2 = curT;
            d.p1 = curP;
          } else if (dragMode === 'pos_right') {
            if (moveOrig.t2 >= moveOrig.t1) d.t2 = curT; else d.t1 = curT;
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

  // ---- Popover Default Style ----
  function toggleDefaultStylePopover() {
    const existing = document.getElementById('alu-ct-style-pop');
    closeAllPopovers();
    if (existing) return;

    const pop = document.createElement('div');
    pop.id = 'alu-ct-style-pop';
    pop.style.cssText = 'position:absolute;bottom:42px;left:8px;z-index:70;background:#0f172a;border:1px solid #334155;border-radius:14px;padding:11px;display:flex;flex-direction:column;gap:9px;width:270px;box-shadow:0 14px 32px rgba(0,0,0,0.75);font-size:11px;color:#f8fafc;';

    const renderPop = () => {
      pop.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:5px;">
          <strong style="color:#38bdf8;">🎨 Style Default Garis & Huruf</strong>
          <button type="button" id="alu-stp-close" style="background:none;border:none;color:#94a3b8;font-weight:700;">✕</button>
        </div>

        <div>
          <div style="color:#94a3b8;margin-bottom:4px;">Ketebalan Garis (Pixel)</div>
          <div style="display:flex;gap:4px;">
            ${LINE_WIDTH_PRESETS.map(px => `
              <button type="button" data-st-lw="${px}" style="flex:1;padding:5px 0;border-radius:6px;border:1px solid ${st.lineWidth === px ? '#38bdf8' : '#334155'};background:${st.lineWidth === px ? '#38bdf8' : '#090d16'};color:${st.lineWidth === px ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10px;">${px}px</button>
            `).join('')}
          </div>
        </div>

        <div>
          <div style="color:#94a3b8;margin-bottom:4px;">Jenis Garis</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;">
            ${[
              { id: 'solid', label: '━━ Solid' },
              { id: 'dashed', label: '╌╌ Putus' },
              { id: 'dotted', label: '···· Titik' },
            ].map(s => `
              <button type="button" data-st-ls="${s.id}" style="padding:5px 4px;border-radius:6px;border:1px solid ${st.lineStyle === s.id ? '#38bdf8' : '#334155'};background:${st.lineStyle === s.id ? '#38bdf8' : '#090d16'};color:${st.lineStyle === s.id ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10px;">${s.label}</button>
            `).join('')}
          </div>
        </div>

        <div>
          <div style="color:#94a3b8;margin-bottom:4px;">Ukuran Huruf / Teks (Pixel)</div>
          <div style="display:flex;gap:4px;flex-wrap:wrap;">
            ${FONT_SIZE_PRESETS.map(fs => `
              <button type="button" data-st-fs="${fs}" style="padding:4px 7px;border-radius:6px;border:1px solid ${st.fontSize === fs ? '#38bdf8' : '#334155'};background:${st.fontSize === fs ? '#38bdf8' : '#090d16'};color:${st.fontSize === fs ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10px;">${fs}px</button>
            `).join('')}
          </div>
        </div>

        <div>
          <div style="color:#94a3b8;margin-bottom:4px;">Warna Default</div>
          <div style="display:flex;gap:6px;">
            ${PALETTE.map(c => `<button type="button" data-st-col="${c}" style="width:22px;height:22px;border-radius:50%;border:2px solid ${st.color === c ? '#fff' : '#334155'};background:${c};"></button>`).join('')}
          </div>
        </div>

        <label style="display:flex;align-items:center;gap:6px;color:#cbd5e1;cursor:pointer;padding-top:2px;">
          <input type="checkbox" id="alu-st-endpx" ${st.showEndpointPrices ? 'checked' : ''}>
          <span>Tampilkan titik harga ujung ke ujung garis</span>
        </label>
      `;

      pop.querySelector('#alu-stp-close').onclick = () => pop.remove();
      pop.querySelectorAll('[data-st-lw]').forEach(b => {
        b.onclick = () => {
          st.lineWidth = parseFloat(b.dataset.stLw);
          saveLocalState();
          updateStyleBadgeButton();
          renderPop();
        };
      });
      pop.querySelectorAll('[data-st-ls]').forEach(b => {
        b.onclick = () => {
          st.lineStyle = b.dataset.stLs;
          saveLocalState();
          updateStyleBadgeButton();
          renderPop();
        };
      });
      pop.querySelectorAll('[data-st-fs]').forEach(b => {
        b.onclick = () => {
          st.fontSize = parseInt(b.dataset.stFs, 10);
          saveLocalState();
          updateStyleBadgeButton();
          renderPop();
        };
      });
      pop.querySelectorAll('[data-st-col]').forEach(b => {
        b.onclick = () => {
          st.color = b.dataset.stCol;
          saveLocalState();
          updateStyleBadgeButton();
          renderPop();
        };
      });
      pop.querySelector('#alu-st-endpx').onchange = e => {
        st.showEndpointPrices = e.target.checked;
        saveLocalState();
      };
    };

    renderPop();
    document.getElementById('alu-ct-root').appendChild(pop);
  }

  function updateStyleBadgeButton() {
    const btn = document.getElementById('alu-ct-stylebtn');
    if (!btn) return;
    const sym = st.lineStyle === 'dashed' ? '╌' : st.lineStyle === 'dotted' ? '···' : '━';
    btn.innerHTML = `<span style="display:inline-block;width:8px;height:8px;border-radius:50%;background:${st.color};"></span><span>${st.lineWidth}px ${sym}</span>`;
  }

  // ---- Indicator Settings Modal (MA OHLC Source + RSI Custom OB/OS) ----
  function openIndicatorSettingsModal(uid) {
    const ind = st.activeIndicators.find(x => x.uid === uid);
    if (!ind) return;

    let modal = document.getElementById('alu-ct-indset-modal');
    if (modal) modal.remove();

    const p = ind.params || {};
    let fieldsHtml = '';

    if (ind.type === 'ma') {
      const curSrc = (p.source || 'close').toLowerCase();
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
        <div>
          <label style="color:#38bdf8;font-weight:700;display:block;margin-bottom:4px;">Sumber Harga (Apply To)</label>
          <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:5px;margin-bottom:5px;">
            ${['open', 'high', 'low', 'close'].map(s => `
              <button type="button" class="alu-iset-srcbtn" data-src="${s}" style="padding:6px 4px;border-radius:7px;border:1px solid ${curSrc === s ? '#38bdf8' : '#334155'};background:${curSrc === s ? '#38bdf8' : '#090d16'};color:${curSrc === s ? '#090d16' : '#e2e8f0'};font-weight:800;font-size:10.5px;text-transform:capitalize;">${s}</button>
            `).join('')}
          </div>
          <select id="alu-iset-source" style="width:100%;padding:7px;border-radius:8px;border:1px solid #334155;background:#090d16;color:#fff;">
            ${MA_SOURCES.map(s => `<option value="${s.id}" ${curSrc === s.id ? 'selected' : ''}>${s.label}</option>`).join('')}
          </select>
        </div>
      `;
    } else if (ind.type === 'bb') {
      fieldsHtml = `
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">
          <div>
            <label style="color:#94a3b8;display:block;margin-bottom:3px;">Length (Period)</label>
            <input id="alu-iset-period" type="number" min="2" max="300" value="${p.period || 20}" s
