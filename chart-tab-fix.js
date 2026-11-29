// chart-tab-fix.js — Tab Chart TradingView-style dengan WebSocket FXOpen & Drawing Tools sync GitHub (drawings.json)
(function () {
  const STATE_KEY = 'alu_chart_tab_state_v1';
  const TFS = ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1'];
  const TF_MS = { m1: 60e3, m5: 300e3, m15: 900e3, m30: 1800e3, h1: 3600e3, h4: 14400e3, d1: 86400e3 };
  const TOOLS = [
    { id: 'cursor', label: 'Cursor', icon: '✛' },
    { id: 'trend', label: 'Trend', icon: '╱' },
    { id: 'hline', label: 'H-Line', icon: '―' },
    { id: 'box', label: 'Zone', icon: '▭' },
    { id: 'fib', label: 'Fibo', icon: '≡' },
    { id: 'long', label: 'Long', icon: '▲' },
    { id: 'short', label: 'Short', icon: '▼' },
    { id: 'text', label: 'Note', icon: 'T' },
  ];
  const PALETTE = ['#f59e0b', '#10b981', '#ef4444', '#38bdf8', '#a855f7', '#ffffff'];

  let savedState = {};
  try { savedState = JSON.parse(localStorage.getItem(STATE_KEY) || '{}'); } catch (e) {}

  const st = {
    symbol: savedState.symbol || 'XAUUSD',
    tf: savedState.tf || 'm15',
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
    barWidth: 8,
    rightOffset: 6,
    priceScaleZoom: 1,
    crosshair: null,
  };

  function saveLocalState() {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify({ symbol: st.symbol, tf: st.tf, color: st.color }));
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
    }, 1200);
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
      } else if (barStart > last.t) {
        st.candles.push({ t: barStart, o: bid, h: bid, l: bid, c: bid });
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
        limit: 300,
      });
      if (r && r.ok && r.data && Array.isArray(r.data.candles)) {
        st.candles = r.data.candles;
        if (st.candles.length) {
          st.bid = st.candles[st.candles.length - 1].c;
        }
        st.rightOffset = 6;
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
    saveLocalState();
    updatePriceHeader();
    await loadCandles();
    subscribeWsSymbol(sym);
  }

  async function selectTf(tf) {
    st.tf = tf;
    saveLocalState();
    updateTfButtons();
    await loadCandles();
  }

  // ---- Canvas Coordinate Helpers ----
  let canvas, ctx, width = 360, height = 420;
  const PAD_RIGHT = 64;
  const PAD_BOTTOM = 22;

  function getPlotArea() {
    return { w: Math.max(100, width - PAD_RIGHT), h: Math.max(100, height - PAD_BOTTOM) };
  }

  function getVisibleRange() {
    const { w } = getPlotArea();
    const total = st.candles.length;
    if (!total) return { startIdx: 0, endIdx: 0, startFloat: 0, endFloat: 1, minP: 0, maxP: 1 };
    const visibleBars = Math.max(10, Math.floor(w / st.barWidth));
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
    const mid = (minP + maxP) / 2;
    const half = ((maxP - minP) / 2) * 1.15 * st.priceScaleZoom;
    return { startIdx, endIdx, startFloat, endFloat, minP: mid - half, maxP: mid + half };
  }

  function indexToX(idx, vr) {
    const { w } = getPlotArea();
    return ((idx - vr.startFloat) / (vr.endFloat - vr.startFloat)) * w;
  }

  function xToTime(x, vr) {
    const { w } = getPlotArea();
    const idxFloat = vr.startFloat + (x / w) * (vr.endFloat - vr.startFloat);
    const tfMs = TF_MS[st.tf] || 900e3;
    if (!st.candles.length) return Date.now();
    const baseIdx = Math.max(0, Math.min(st.candles.length - 1, Math.floor(idxFloat)));
    const diffBars = idxFloat - baseIdx;
    return st.candles[baseIdx].t + diffBars * tfMs;
  }

  function timeToX(t, vr) {
    if (!st.candles.length) return 0;
    const tfMs = TF_MS[st.tf] || 900e3;
    let idxFloat = 0;
    const first = st.candles[0].t;
    const last = st.candles[st.candles.length - 1].t;
    if (t <= first) {
      idxFloat = (t - first) / tfMs;
    } else if (t >= last) {
      idxFloat = (st.candles.length - 1) + (t - last) / tfMs;
    } else {
      let lo = 0, hi = st.candles.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (st.candles[mid].t <= t) lo = mid;
        else hi = mid - 1;
      }
      const c0 = st.candles[lo];
      const span = (lo + 1 < st.candles.length) ? (st.candles[lo + 1].t - c0.t) : tfMs;
      idxFloat = lo + Math.max(0, Math.min(1, (t - c0.t) / (span || tfMs)));
    }
    return indexToX(idxFloat, vr);
  }

  function priceToY(p, vr) {
    const { h } = getPlotArea();
    return h - ((p - vr.minP) / (vr.maxP - vr.minP)) * h;
  }

  function yToPrice(y, vr) {
    const { h } = getPlotArea();
    return vr.minP + ((h - y) / h) * (vr.maxP - vr.minP);
  }

  // ---- Drawing Renderer ----
  function drawItem(d, vr, isSelected) {
    const { w } = getPlotArea();
    ctx.save();
    ctx.strokeStyle = d.color || '#f59e0b';
    ctx.fillStyle = d.color || '#f59e0b';
    ctx.lineWidth = isSelected ? 2.2 : 1.5;

    if (d.type === 'hline') {
      const y = priceToY(d.p1, vr);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.fillRect(w + 2, y - 9, PAD_RIGHT - 4, 18);
      ctx.fillStyle = '#090d16';
      ctx.font = 'bold 10px monospace';
      ctx.fillText(fmtPrice(d.p1), w + 5, y + 3);
      if (isSelected) drawHandle(w * 0.5, y);
    } else if (d.type === 'trend') {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (d.type === 'box') {
      const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
      const x2 = timeToX(d.t2, vr), y2 = priceToY(d.p2, vr);
      const rx = Math.min(x1, x2), ry = Math.min(y1, y2);
      const rw = Math.abs(x2 - x1), rh = Math.abs(y2 - y1);
      ctx.globalAlpha = 0.18;
      ctx.fillRect(rx, ry, rw, rh);
      ctx.globalAlpha = 0.9;
      ctx.strokeRect(rx, ry, rw, rh);
      if (isSelected) { drawHandle(x1, y1); drawHandle(x2, y2); }
    } else if (d.type === 'fib') {
      const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
      const left = Math.min(x1, x2), right = Math.max(x1, x2, left + 75);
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
      ctx.setLineDash([]);
      if (isSelected) { drawHandle(x1, priceToY(d.p1, vr)); drawHandle(x2, priceToY(d.p2, vr)); }
    } else if (d.type === 'long' || d.type === 'short') {
      const x1 = timeToX(d.t1, vr), x2 = timeToX(d.t2, vr);
      const left = Math.min(x1, x2), right = Math.max(x1, x2, left + 70);
      const rw = right - left;
      const entry = d.p1;
      const tp = d.p2;
      const risk = Math.abs(tp - entry) * 0.5;
      const sl = d.sl != null ? d.sl : (d.type === 'long' ? entry - risk : entry + risk);
      const yEntry = priceToY(entry, vr);
      const yTp = priceToY(tp, vr);
      const ySl = priceToY(sl, vr);

      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.fillRect(left, Math.min(yEntry, yTp), rw, Math.abs(yTp - yEntry));
      ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
      ctx.fillRect(left, Math.min(yEntry, ySl), rw, Math.abs(ySl - yEntry));
      ctx.strokeStyle = '#ffffff';
      ctx.beginPath(); ctx.moveTo(left, yEntry); ctx.lineTo(right, yEntry); ctx.stroke();

      const rr = Math.abs(sl - entry) > 0 ? (Math.abs(tp - entry) / Math.abs(sl - entry)).toFixed(2) : '0.00';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(`${d.type.toUpperCase()} RR 1:${rr}`, left + 4, yEntry - 4);
      if (isSelected) { drawHandle(x1, yEntry); drawHandle(x2, yTp); drawHandle(right, ySl); }
    } else if (d.type === 'text') {
      const x = timeToX(d.t1, vr), y = priceToY(d.p1, vr);
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText(d.text || 'Note', x, y);
      if (isSelected) drawHandle(x, y);
    }
    ctx.restore();
  }

  function drawHandle(x, y) {
    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  function renderCanvas() {
    if (!canvas || !ctx || width <= 0 || height <= 0) return;
    const { w, h } = getPlotArea();
    ctx.clearRect(0, 0, width, height);

    ctx.fillStyle = '#090d16';
    ctx.fillRect(0, 0, width, height);

    const vr = getVisibleRange();

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px monospace';
    ctx.lineWidth = 1;
    const steps = 6;
    for (let i = 1; i < steps; i++) {
      const y = (h / steps) * i;
      const p = yToPrice(y, vr);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
      ctx.fillText(fmtPrice(p), w + 5, y + 3);
    }

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.2)';
    ctx.beginPath();
    ctx.moveTo(w, 0); ctx.lineTo(w, h);
    ctx.moveTo(0, h); ctx.lineTo(width, h);
    ctx.stroke();

    const bodyW = Math.max(1.5, st.barWidth * 0.68);
    for (let i = vr.startIdx; i <= vr.endIdx; i++) {
      const c = st.candles[i];
      if (!c) continue;
      const x = indexToX(i, vr);
      const bull = c.c >= c.o;
      const col = bull ? '#10b981' : '#ef4444';
      const yH = priceToY(c.h, vr);
      const yL = priceToY(c.l, vr);
      const yO = priceToY(c.o, vr);
      const yC = priceToY(c.c, vr);

      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x, yH);
      ctx.lineTo(x, yL);
      ctx.stroke();

      const top = Math.min(yO, yC);
      const bh = Math.max(1.5, Math.abs(yC - yO));
      ctx.fillRect(x - bodyW / 2, top, bodyW, bh);
    }

    ctx.fillStyle = '#64748b';
    ctx.font = '10px monospace';
    const labelStep = Math.max(1, Math.floor(70 / st.barWidth));
    for (let i = vr.startIdx; i <= vr.endIdx; i += labelStep) {
      const c = st.candles[i];
      if (!c) continue;
      const x = indexToX(i, vr);
      const dt = new Date(c.t);
      const txt = st.tf === 'd1'
        ? `${dt.getDate()}/${dt.getMonth() + 1}`
        : `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}`;
      ctx.fillText(txt, x - 14, h + 14);
    }

    const list = getDrawings();
    for (const d of list) drawItem(d, vr, d.id === st.selectedId);
    if (st.draft) drawItem(st.draft, vr, true);

    if (st.bid > 0) {
      const yBid = priceToY(st.bid, vr);
      if (yBid >= 0 && yBid <= h) {
        ctx.save();
        ctx.strokeStyle = '#38bdf8';
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(0, yBid);
        ctx.lineTo(w, yBid);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#0284c7';
        ctx.fillRect(w + 1, yBid - 9, PAD_RIGHT - 2, 18);
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 10px monospace';
        ctx.fillText(fmtPrice(st.bid), w + 4, yBid + 3);
        ctx.restore();
      }
    }

    if (st.crosshair) {
      const { x, y } = st.crosshair;
      if (x >= 0 && x <= w && y >= 0 && y <= h) {
        ctx.save();
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(x, 0); ctx.lineTo(x, h);
        ctx.moveTo(0, y); ctx.lineTo(w, y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#334155';
        ctx.fillRect(w + 1, y - 9, PAD_RIGHT - 2, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.font = '10px monospace';
        ctx.fillText(fmtPrice(yToPrice(y, vr)), w + 4, y + 3);
        ctx.restore();
      }
    }
  }

  // ---- Touch & Pointer Interaction ----
  function hitTestDrawing(x, y, vr) {
    const list = getDrawings();
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i];
      if (d.type === 'hline') {
        if (Math.abs(priceToY(d.p1, vr) - y) < 14) return d;
      } else {
        const x1 = timeToX(d.t1, vr), y1 = priceToY(d.p1, vr);
        const x2 = d.t2 != null ? timeToX(d.t2, vr) : x1;
        const y2 = d.p2 != null ? priceToY(d.p2, vr) : y1;
        if (Math.hypot(x - x1, y - y1) < 18 || Math.hypot(x - x2, y - y2) < 18) return d;
        const minX = Math.min(x1, x2) - 10, maxX = Math.max(x1, x2) + 10;
        const minY = Math.min(y1, y2) - 10, maxY = Math.max(y1, y2) + 10;
        if (x >= minX && x <= maxX && y >= minY && y <= maxY) return d;
      }
    }
    return null;
  }

  function bindCanvasEvents() {
    let dragging = false;
    let dragMode = null;
    let startX = 0, startOffset = 0;
    let pinchDist = 0, startBarW = 8;
    let moveOrig = null;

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
        st.barWidth = Math.max(2.5, Math.min(28, startBarW * (dist / pinchDist)));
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
      st.barWidth = Math.max(2.5, Math.min(28, st.barWidth * factor));
      renderCanvas();
    }, { passive: false });

    function onDown(x, y) {
      dragging = true;
      startX = x;
      st.crosshair = { x, y };
      const vr = getVisibleRange();
      const t = xToTime(x, vr);
      const p = yToPrice(y, vr);

      if (st.tool === 'cursor') {
        const hit = hitTestDrawing(x, y, vr);
        if (hit) {
          st.selectedId = hit.id;
          dragMode = 'move';
          moveOrig = { ...hit, startT: t, startP: p };
        } else {
          st.selectedId = null;
          dragMode = 'pan';
          startOffset = st.rightOffset;
        }
      } else if (st.tool === 'hline') {
        const item = { id: 'd-' + Date.now(), type: 'hline', p1: p, color: st.color };
        getDrawings().push(item);
        st.selectedId = item.id;
        st.tool = 'cursor';
        updateToolButtons();
        scheduleSaveDrawings();
        dragging = false;
      } else if (st.tool === 'text') {
        const txt = prompt('Tulis catatan zona (mis. OB H1 / BSL):', 'OB Zone');
        if (txt) {
          const item = { id: 'd-' + Date.now(), type: 'text', t1: t, p1: p, text: txt, color: st.color };
          getDrawings().push(item);
          st.selectedId = item.id;
          scheduleSaveDrawings();
        }
        st.tool = 'cursor';
        updateToolButtons();
        dragging = false;
      } else {
        dragMode = 'draw';
        st.draft = {
          id: 'd-' + Date.now(),
          type: st.tool,
          t1: t,
          p1: p,
          t2: t,
          p2: p,
          color: st.color,
        };
      }
      renderCanvas();
    }

    function onMove(x, y) {
      if (!dragging) return;
      st.crosshair = { x, y };
      const vr = getVisibleRange();
      if (dragMode === 'pan') {
        const dx = x - startX;
        st.rightOffset = Math.max(-10, Math.min(st.candles.length - 5, startOffset + dx / st.barWidth));
      } else if (dragMode === 'draw' && st.draft) {
        st.draft.t2 = xToTime(x, vr);
        st.draft.p2 = yToPrice(y, vr);
      } else if (dragMode === 'move' && moveOrig) {
        const d = getDrawings().find(item => item.id === moveOrig.id);
        if (d) {
          const dt = xToTime(x, vr) - moveOrig.startT;
          const dp = yToPrice(y, vr) - moveOrig.startP;
          d.p1 = moveOrig.p1 + dp;
          if (d.p2 != null) d.p2 = moveOrig.p2 + dp;
          if (d.sl != null) d.sl = moveOrig.sl + dp;
          if (d.t1 != null) d.t1 = moveOrig.t1 + dt;
          if (d.t2 != null) d.t2 = moveOrig.t2 + dt;
        }
      }
      renderCanvas();
    }

    function onUp() {
      if (dragMode === 'draw' && st.draft) {
        getDrawings().push(st.draft);
        st.selectedId = st.draft.id;
        st.draft = null;
        st.tool = 'cursor';
        updateToolButtons();
        scheduleSaveDrawings();
      } else if (dragMode === 'move' && moveOrig) {
        scheduleSaveDrawings();
      }
      dragging = false;
      dragMode = null;
      moveOrig = null;
      renderCanvas();
    }
  }

  // ---- UI DOM Builder ----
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
      btn.style.fontWeight = active ? '700' : '500';
    });
  }

  function updateToolButtons() {
    document.querySelectorAll('.alu-ct-tool').forEach(btn => {
      const active = btn.dataset.tool === st.tool;
      btn.style.background = active ? '#38bdf8' : 'rgba(30,41,59,0.9)';
      btn.style.color = active ? '#090d16' : '#e2e8f0';
    });
  }

  function openSymbolModal() {
    let modal = document.getElementById('alu-ct-modal');
    if (modal) { modal.style.display = 'flex'; renderSymbolList('', 'ALL'); return; }

    modal = document.createElement('div');
    modal.id = 'alu-ct-modal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.94);display:flex;flex-direction:column;padding:14px;color:#f8fafc;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
        <strong style="font-size:15px;">Pilih Pair FXOpen (<span id="alu-ct-count">0</span>)</strong>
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

    container.innerHTML = `
      <div style="display:flex;flex-direction:column;height:calc(100vh - 132px);min-height:430px;background:#090d16;color:#f8fafc;font-family:sans-serif;user-select:none;border-radius:16px;overflow:hidden;border:1px solid rgba(255,255,255,0.08);">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 10px;background:#0f172a;border-bottom:1px solid #1e293b;">
          <button id="alu-ct-picker" style="display:flex;align-items:center;gap:6px;background:#1e293b;color:#fff;border:1px solid #334155;border-radius:8px;padding:6px 10px;font-weight:700;font-size:13px;">
            <span id="alu-ct-sym">${st.symbol}</span>
            <span id="alu-ct-cat" style="font-size:9px;padding:2px 5px;border-radius:4px;background:#334155;color:#cbd5e1;">FXOPEN</span>
            <span>▾</span>
          </button>
          <div style="text-align:right;">
            <div id="alu-ct-bid" style="font-family:monospace;font-weight:700;font-size:15px;color:#38bdf8;">-</div>
            <div style="font-size:9px;display:flex;gap:8px;justify-content:flex-end;">
              <span id="alu-ct-ws" style="color:#f59e0b;font-weight:700;">CONNECTING</span>
              <span id="alu-ct-sync" style="color:#94a3b8;">SYNCED</span>
            </div>
          </div>
        </div>

        <div style="display:flex;gap:4px;padding:6px 10px;background:#0b1120;border-bottom:1px solid #1e293b;overflow-x:auto;">
          ${TFS.map(tf => `<button class="alu-ct-tf" data-tf="${tf}" style="padding:4px 9px;border-radius:6px;border:none;font-size:11px;text-transform:uppercase;">${tf}</button>`).join('')}
          <button id="alu-ct-reset" style="margin-left:auto;padding:4px 8px;border-radius:6px;border:1px solid #334155;background:transparent;color:#94a3b8;font-size:11px;">Auto</button>
        </div>

        <div id="alu-ct-wrap" style="flex:1;position:relative;overflow:hidden;">
          <canvas id="alu-ct-canvas" style="display:block;width:100%;height:100%;touch-action:none;"></canvas>
        </div>

        <div style="display:flex;align-items:center;gap:5px;padding:6px 8px;background:#0f172a;border-top:1px solid #1e293b;overflow-x:auto;">
          ${TOOLS.map(t => `<button class="alu-ct-tool" data-tool="${t.id}" title="${t.label}" style="padding:6px 9px;border-radius:8px;border:1px solid #334155;font-size:11px;white-space:nowrap;">${t.icon} ${t.label}</button>`).join('')}
          <div style="display:flex;gap:4px;margin-left:4px;">
            ${PALETTE.map(c => `<button class="alu-ct-col" data-col="${c}" style="width:18px;height:18px;border-radius:50%;border:1px solid #475569;background:${c};"></button>`).join('')}
          </div>
          <button id="alu-ct-del" style="padding:6px 9px;border-radius:8px;border:1px solid #7f1d1d;background:#450a0a;color:#fca5a5;font-size:11px;white-space:nowrap;">Hapus</button>
          <button id="alu-ct-clear" style="padding:6px 9px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-size:11px;white-space:nowrap;">Clear</button>
        </div>
      </div>
    `;

    canvas = document.getElementById('alu-ct-canvas');
    ctx = canvas.getContext('2d');
    new ResizeObserver(resizeCanvas).observe(document.getElementById('alu-ct-wrap'));

    document.getElementById('alu-ct-picker').onclick = openSymbolModal;
    document.getElementById('alu-ct-reset').onclick = () => {
      st.barWidth = 8;
      st.rightOffset = 6;
      st.priceScaleZoom = 1;
      renderCanvas();
    };
    document.querySelectorAll('.alu-ct-tf').forEach(b => { b.onclick = () => selectTf(b.dataset.tf); });
    document.querySelectorAll('.alu-ct-tool').forEach(b => {
      b.onclick = () => { st.tool = b.dataset.tool; updateToolButtons(); };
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
    document.getElementById('alu-ct-del').onclick = () => {
      if (!st.selectedId) return;
      st.drawingsBySymbol[st.symbol] = getDrawings().filter(x => x.id !== st.selectedId);
      st.selectedId = null;
      scheduleSaveDrawings();
      renderCanvas();
    };
    document.getElementById('alu-ct-clear').onclick = () => {
      if (!confirm(`Hapus semua coretan di ${st.symbol}?`)) return;
      st.drawingsBySymbol[st.symbol] = [];
      st.selectedId = null;
      scheduleSaveDrawings();
      renderCanvas();
    };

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
