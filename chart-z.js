/* chart-z.js — Chart-Z baru (Biquote-only). Mount ke #pane-chart.
 * Data candle dan harga live HANYA dari worker /api/candles (sumber Biquote).
 * Ekspos: window.__aluChartTab = { mount, onShow, redraw, setSymbol }
 */
(function () {
  'use strict';
  if (window.__ALU_CHARTZ_V1__) return;
  window.__ALU_CHARTZ_V1__ = true;

  var TFS = [
    { k: '1m', l: 'M1', ms: 6e4 }, { k: '5m', l: 'M5', ms: 3e5 }, { k: '15m', l: 'M15', ms: 9e5 },
    { k: '30m', l: 'M30', ms: 18e5 }, { k: '1h', l: 'H1', ms: 36e5 }, { k: '4h', l: 'H4', ms: 144e5 },
    { k: '1d', l: 'D1', ms: 864e5 }
  ];
  var TYPES = [['candle', 'Candle'], ['hollow', 'Hollow'], ['ha', 'Heikin Ashi'], ['bar', 'OHLC Bar'], ['line', 'Line'], ['area', 'Area']];
  var TOOLS = [['pan', 'Geser'], ['trend', 'Trend'], ['hline', 'H-Line'], ['rect', 'Kotak'], ['text', 'Teks']];
  var SEED = ['XAUUSD', 'XAGUSD', 'BTCUSD', 'ETHUSD', 'EURUSD', 'GBPUSD', 'USDJPY', 'GBPJPY', 'USTEC', 'US30', 'US500', 'DE30', 'JP225'];
  var KEY_STATE = 'alu_chartz_state_v1';
  var KEY_DRAW = 'alu_chartz_draw_v1';
  var PAX = 66;   // lebar sumbu harga
  var TAX = 20;   // tinggi sumbu waktu
  var UP = '#26a69a', DN = '#ef5350';
  var MAX_ROWS = 1500;

  var S = {
    sym: 'XAUUSD', tf: '1m', type: 'candle',
    ind: { sma: false, ema: false, bb: false },
    rows: [], ha: [], sma: [], ema: [], bbU: [], bbL: [],
    n: 90, off: 0, yMan: null,
    tool: 'pan', drawings: {}, pending: null, cross: null,
    quote: null, shown: null,
    symbols: SEED.slice(),
    dirty: true, busy: false, err: '', reqId: 0
  };
  var G = { iL: 0, iR: 0, n: 90, bw: 1, X1: 100, Y1: 100, lo: 0, hi: 1 };
  var W = 0, H = 0, dpr = 1;
  var root = null, tb = null, cv = null, ctx = null, info = null;
  var lastCdRedraw = 0;

  /* ---------- util ---------- */
  function h(tag, attrs, parent) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      if (k === 'text') e.textContent = attrs[k];
      else if (k.indexOf('on') === 0) e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    }
    if (parent) parent.appendChild(e);
    return e;
  }
  function markDirty() { S.dirty = true; }
  function tfMs() { for (var i = 0; i < TFS.length; i++) if (TFS[i].k === S.tf) return TFS[i].ms; return 6e4; }
  function tfLabel() { for (var i = 0; i < TFS.length; i++) if (TFS[i].k === S.tf) return TFS[i].l; return S.tf; }
  function normSym(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function clampN(v) { return Math.max(12, Math.min(v, Math.max(60, S.rows.length + 60))); }
  function clampOff(v) { return Math.max(-S.n * 0.6, Math.min(v, Math.max(0, S.rows.length - 5))); }

  function fmtPx(p) {
    if (!isFinite(p)) return '--';
    var d = /JPY/.test(S.sym) ? 3 : (S.sym === 'XAUUSD' ? 2 : (S.sym === 'XAGUSD' ? 3 : (p >= 100 ? 2 : p >= 10 ? 3 : p >= 1 ? 4 : 5)));
    return p.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function fmtT(t) {
    var opts = S.tf === '1d'
      ? { day: '2-digit', month: 'short', timeZone: 'Asia/Jakarta' }
      : { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' };
    try { return new Date(t).toLocaleString('id-ID', opts); } catch (e) { return ''; }
  }
  function cdText() {
    var ms = tfMs(), now = Date.now();
    var end = (Math.floor(now / ms) + 1) * ms;
    var rem = Math.max(0, Math.floor((end - now) / 1000));
    var hh = Math.floor(rem / 3600), mm = Math.floor((rem % 3600) / 60), ss = rem % 60;
    var p2 = function (v) { return (v < 10 ? '0' : '') + v; };
    return hh > 0 ? p2(hh) + ':' + p2(mm) + ':' + p2(ss) : p2(mm) + ':' + p2(ss);
  }

  /* ---------- API (Biquote via worker) ---------- */
  function api(mode, extra) {
    var email = (localStorage.getItem('alu_user_email') || '').trim().toLowerCase();
    var body = Object.assign({
      email: email || 'public@keyless.local',
      value: email || 'public@keyless.local',
      mode: mode,
      provider: 'biquote',
      requiresApiKey: false,
      keyless: true
    }, extra || {});
    return fetch('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    }).then(function (r) { return r.json(); }).catch(function () { return null; });
  }

  function normRows(arr) {
    var map = new Map();
    (arr || []).forEach(function (r) {
      var t = Number(r.time != null ? r.time : (r.t != null ? r.t : r.timestamp));
      if (t > 0 && t < 1e12) t *= 1000;
      var o = Number(r.open != null ? r.open : r.o), hi = Number(r.high != null ? r.high : r.h);
      var lo = Number(r.low != null ? r.low : r.l), c = Number(r.close != null ? r.close : r.c);
      var v = Number(r.volume != null ? r.volume : (r.v || 0));
      if (!(t > 0) || ![o, hi, lo, c].every(isFinite) || o <= 0 || hi <= 0 || lo <= 0 || c <= 0) return;
      map.set(t, { t: t, o: o, h: Math.max(o, hi, lo, c), l: Math.min(o, hi, lo, c), c: c, v: v });
    });
    var out = Array.from(map.values()).sort(function (a, b) { return a.t - b.t; });
    return out.length > MAX_ROWS ? out.slice(-MAX_ROWS) : out;
  }

  function computeDerived() {
    var r = S.rows, n = r.length, i, j;
    S.sma = new Array(n).fill(null); S.ema = new Array(n).fill(null);
    S.bbU = new Array(n).fill(null); S.bbL = new Array(n).fill(null);
    var sum = 0;
    for (i = 0; i < n; i++) {
      sum += r[i].c; if (i >= 20) sum -= r[i - 20].c;
      if (i >= 19) S.sma[i] = sum / 20;
    }
    var k = 2 / 51, e = null;
    for (i = 0; i < n; i++) {
      e = (e == null) ? r[i].c : r[i].c * k + e * (1 - k);
      if (i >= 49) S.ema[i] = e;
    }
    for (i = 19; i < n; i++) {
      var m = S.sma[i], sd = 0;
      for (j = i - 19; j <= i; j++) sd += Math.pow(r[j].c - m, 2);
      sd = Math.sqrt(sd / 20);
      S.bbU[i] = m + 2 * sd; S.bbL[i] = m - 2 * sd;
    }
    S.ha = [];
    for (i = 0; i < n; i++) {
      var c = r[i], hc = (c.o + c.h + c.l + c.c) / 4;
      var ho = i === 0 ? (c.o + c.c) / 2 : (S.ha[i - 1].o + S.ha[i - 1].c) / 2;
      S.ha.push({ t: c.t, o: ho, h: Math.max(c.h, ho, hc), l: Math.min(c.l, ho, hc), c: hc });
    }
  }

  function loadCandles(force) {
    var id = ++S.reqId;
    var sym = S.sym, tf = S.tf;
    S.busy = true; S.err = '';
    markDirty();
    api('candles', {
      symbol: sym, providerSymbol: sym, interval: tf,
      limit: tf === '1m' ? 300 : 250, nocache: !!force, allowAnySymbol: true
    }).then(function (j) {
      if (id !== S.reqId) return;                       // permintaan lama, abaikan
      if (j && j.ok && Array.isArray(j.candles) && j.candles.length) {
        S.rows = normRows(j.candles);
        computeDerived();
      } else {
        S.err = (j && (j.err || j.reason)) || 'Data candle belum tersedia dari Biquote';
      }
    }).catch(function () {
      if (id === S.reqId) S.err = 'Gagal memuat data Biquote';
    }).then(function () {
      if (id === S.reqId) S.busy = false;
      markDirty();
    });
  }

  function loadPairs() {
    api('symbols', {}).then(function (j) {
      if (!j || !j.ok || !Array.isArray(j.symbols)) return;
      var set = new Set(SEED);
      j.symbols.forEach(function (x) { var s = x && (x.symbol || x); if (s) set.add(String(s).toUpperCase()); });
      S.symbols = Array.from(set);
      renderToolbar();
    });
  }

  function tickLive() {
    var sym = S.sym;
    api('live', { symbols: [sym], providerSymbols: [sym] }).then(function (j) {
      if (sym !== S.sym || !j || !j.ok || !Array.isArray(j.quotes)) return;
      var q = null;
      for (var i = 0; i < j.quotes.length; i++) if (normSym(j.quotes[i].symbol) === normSym(sym)) { q = j.quotes[i]; break; }
      if (!q) return;
      var px = Number(q.price != null ? q.price : q.bid);
      if (!(px > 0)) return;
      S.quote = px;
      if (S.shown == null) S.shown = px;
      applyLive(px);
    });
  }

  function applyLive(px) {
    var r = S.rows;
    if (!r.length) return;
    var ms = tfMs(), bucket = Math.floor(Date.now() / ms) * ms;
    var last = r[r.length - 1];
    if (bucket === last.t) {
      last.c = px; last.h = Math.max(last.h, px); last.l = Math.min(last.l, px);
    } else if (bucket > last.t) {
      var o = last.c;
      r.push({ t: bucket, o: o, h: Math.max(o, px), l: Math.min(o, px), c: px, v: 0 });
      if (r.length > MAX_ROWS) r.shift();
    }
    computeDerived();
    markDirty();
  }

  /* ---------- persistence ---------- */
  function saveState() {
    try { localStorage.setItem(KEY_STATE, JSON.stringify({ sym: S.sym, tf: S.tf, type: S.type, ind: S.ind })); } catch (e) {}
  }
  function saveDraw() {
    try { localStorage.setItem(KEY_DRAW, JSON.stringify(S.drawings)); } catch (e) {}
  }
  function loadPersisted() {
    try {
      var st = JSON.parse(localStorage.getItem(KEY_STATE) || '{}');
      if (st.sym) S.sym = String(st.sym).toUpperCase();
      if (st.tf && TFS.some(function (t) { return t.k === st.tf; })) S.tf = st.tf;
      if (st.type && TYPES.some(function (t) { return t[0] === st.type; })) S.type = st.type;
      if (st.ind) S.ind = Object.assign({ sma: false, ema: false, bb: false }, st.ind);
    } catch (e) {}
    try { S.drawings = JSON.parse(localStorage.getItem(KEY_DRAW) || '{}') || {}; } catch (e) { S.drawings = {}; }
  }
  function drawingsFor(sym) { return S.drawings[sym] || (S.drawings[sym] = []); }
  function addDraw(d) { drawingsFor(S.sym).push(d); saveDraw(); markDirty(); }

  /* ---------- state changes ---------- */
  function resetView() { S.n = 90; S.off = 0; S.yMan = null; }
  function setSym(sym) {
    S.sym = String(sym).toUpperCase();
    S.rows = []; S.quote = null; S.shown = null; S.pending = null;
    resetView(); saveState(); renderToolbar(); loadCandles(true); markDirty();
  }
  function setTf(tf) {
    S.tf = tf; S.rows = []; S.pending = null;
    resetView(); saveState(); renderToolbar(); loadCandles(true); markDirty();
  }
  function setType(t) { S.type = t; saveState(); renderToolbar(); markDirty(); }
  function toggleInd(k) { S.ind[k] = !S.ind[k]; saveState(); renderToolbar(); markDirty(); }
  function setTool(t) { S.tool = t; renderToolbar(); }

  /* ---------- UI ---------- */
  var BTN = 'padding:3px 8px;border-radius:6px;border:1px solid #2a3442;background:#111721;color:#9aa4b2;font:700 10px monospace;cursor:pointer;';
  var BTN_ON = 'background:#1d4ed8;color:#fff;border-color:#2563eb;';
  var SEL = 'background:#111721;color:#e5e7eb;border:1px solid #2a3442;border-radius:6px;padding:3px 6px;font:700 11px monospace;';

  function btn(label, title, on, fn) {
    return h('button', { type: 'button', title: title, text: label, style: BTN + (on ? BTN_ON : ''), onclick: fn });
  }

  function renderToolbar() {
    if (!tb) return;
    tb.innerHTML = '';
    var r1 = h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;' }, tb);
    var pairSel = h('select', { style: SEL, onchange: function () { setSym(this.value); } }, r1);
    S.symbols.forEach(function (s) {
      var o = h('option', { value: s, text: s }, pairSel);
      if (s === S.sym) o.selected = true;
    });
    TFS.forEach(function (t) { r1.appendChild(btn(t.l, 'Timeframe', t.k === S.tf, function () { setTf(t.k); })); });
    var typeSel = h('select', { style: SEL, onchange: function () { setType(this.value); } }, r1);
    TYPES.forEach(function (t) {
      var o = h('option', { value: t[0], text: t[1] }, typeSel);
      if (t[0] === S.type) o.selected = true;
    });

    var r2 = h('div', { style: 'display:flex;flex-wrap:wrap;gap:4px;align-items:center;' }, tb);
    r2.appendChild(btn('SMA20', 'SMA 20', S.ind.sma, function () { toggleInd('sma'); }));
    r2.appendChild(btn('EMA50', 'EMA 50', S.ind.ema, function () { toggleInd('ema'); }));
    r2.appendChild(btn('BB20', 'Bollinger 20,2', S.ind.bb, function () { toggleInd('bb'); }));
    TOOLS.forEach(function (t) { r2.appendChild(btn(t[1], 'Tool gambar', S.tool === t[0], function () { setTool(t[0]); })); });
    r2.appendChild(btn('Hapus', 'Hapus semua gambar', false, function () {
      if (confirm('Hapus semua gambar untuk ' + S.sym + '?')) { S.drawings[S.sym] = []; saveDraw(); markDirty(); }
    }));
    r2.appendChild(btn('Reset', 'Reset tampilan', false, function () { resetView(); markDirty(); }));
    r2.appendChild(btn('+', 'Zoom in', false, function () { S.n = clampN(S.n * 0.85); markDirty(); }));
    r2.appendChild(btn('−', 'Zoom out', false, function () { S.n = clampN(S.n * 1.18); markDirty(); }));
  }

  function mount() {
    var pane = document.getElementById('pane-chart');
    if (!pane) return false;
    if (root && pane.contains(root)) { markDirty(); return true; }
    pane.innerHTML = '';
    root = h('div', { style: 'display:flex;flex-direction:column;gap:6px;height:calc(100vh - 150px);min-height:460px;padding:6px;background:#0a0c10;border-radius:12px;' }, pane);
    tb = h('div', { style: 'display:flex;flex-direction:column;gap:4px;' }, root);
    info = h('div', { style: 'font:600 10px monospace;color:#9aa4b2;padding:0 2px;' }, root);
    var wrap = h('div', { style: 'position:relative;flex:1;min-height:320px;border-radius:10px;overflow:hidden;background:#0b0e14;border:1px solid #1f2630;touch-action:none;user-select:none;-webkit-user-select:none;' }, root);
    cv = h('canvas', { style: 'position:absolute;inset:0;width:100%;height:100%;display:block;cursor:crosshair;' }, wrap);
    ctx = cv.getContext('2d');
    bindInput(cv);
    if (window.ResizeObserver) new ResizeObserver(resize).observe(wrap);
    resize();
    renderToolbar();
    markDirty();
    return true;
  }

  function resize() {
    if (!cv) return;
    var rect = cv.parentNode.getBoundingClientRect();
    W = Math.floor(rect.width); H = Math.floor(rect.height);
    dpr = window.devicePixelRatio || 1;
    cv.width = Math.floor(W * dpr); cv.height = Math.floor(H * dpr);
    markDirty();
  }

  /* ---------- geometry ---------- */
  function geometry() {
    var rows = S.rows, last = rows.length - 1;
    var n = clampN(S.n);
    var X1 = W - PAX, Y1 = H - TAX;
    var iR = last - S.off, iL = iR - n + 1;
    var lo = Infinity, hi = -Infinity, i;
    for (i = Math.max(0, Math.floor(iL)); i <= Math.min(last, Math.ceil(iR)); i++) {
      var c = rows[i];
      if (c.l < lo) lo = c.l;
      if (c.h > hi) hi = c.h;
      if (S.ind.bb && S.bbU[i] != null) { if (S.bbU[i] > hi) hi = S.bbU[i]; if (S.bbL[i] < lo) lo = S.bbL[i]; }
    }
    if (!isFinite(lo) || !isFinite(hi)) { lo = 0; hi = 1; }
    var pad = (hi - lo) * 0.06 || Math.abs(hi) * 0.001 || 1;
    lo -= pad; hi += pad;
    if (S.yMan) { lo = S.yMan.lo; hi = S.yMan.hi; }
    G = { iL: iL, iR: iR, n: n, bw: X1 / n, X1: X1, Y1: Y1, lo: lo, hi: hi };
    return G;
  }
  function xOf(fi) { return (fi - G.iL + 0.5) * G.bw; }
  function yOf(p) { return G.Y1 - (p - G.lo) / (G.hi - G.lo) * G.Y1; }
  function tAt(fi) {
    var r = S.rows, ms = tfMs(), last = r.length - 1;
    if (!r.length) return Date.now();
    if (fi <= 0) return r[0].t + fi * ms;
    if (fi >= last) return r[last].t + (fi - last) * ms;
    var i = Math.floor(fi);
    return r[i].t + (fi - i) * (r[i + 1].t - r[i].t);
  }
  function fiOfTime(t) {
    var r = S.rows, ms = tfMs(), last = r.length - 1;
    if (!r.length) return 0;
    if (t >= r[last].t) return last + (t - r[last].t) / ms;
    if (t <= r[0].t) return (t - r[0].t) / ms;
    var a = 0, b = last;
    while (a < b) { var m = (a + b + 1) >> 1; if (r[m].t <= t) a = m; else b = m - 1; }
    return a + (t - r[a].t) / ms;
  }
  function pointAt(p) {
    var fi = G.iL + p.x / G.bw - 0.5;
    return { t: tAt(fi), p: G.lo + (G.Y1 - p.y) / G.Y1 * (G.hi - G.lo) };
  }
  function toPx(pt) { return { x: xOf(fiOfTime(pt.t)), y: yOf(pt.p) }; }
  function zoneOf(p) { return p.x > G.X1 ? 'yaxis' : (p.y > G.Y1 ? 'xaxis' : 'plot'); }

  /* ---------- draw ---------- */
  function niceStep(range, target) {
    var raw = range / target, mag = Math.pow(10, Math.floor(Math.log10(raw))), f = raw / mag;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * mag;
  }

  function draw() {
    S.dirty = false;
    if (!ctx || W < 60 || H < 80) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#0b0e14'; ctx.fillRect(0, 0, W, H);
    if (!S.rows.length) {
      ctx.fillStyle = '#6b7280'; ctx.font = '12px sans-serif';
      ctx.fillText(S.busy ? 'Memuat data Biquote...' : (S.err || 'Belum ada data'), 14, 24);
      return;
    }
    geometry();
    drawGrid();
    var rows = S.rows, src = S.type === 'ha' ? S.ha : rows;
    var from = Math.max(0, Math.floor(G.iL)), to = Math.min(rows.length - 1, Math.ceil(G.iR));
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, G.X1, G.Y1); ctx.clip();
    if (S.ind.bb) { plotArr(S.bbU, from, to, '#a78bfa', true); plotArr(S.bbL, from, to, '#a78bfa', true); }
    if (S.ind.sma) plotArr(S.sma, from, to, '#38bdf8', false);
    if (S.ind.ema) plotArr(S.ema, from, to, '#f59e0b', false);
    if (S.type === 'line' || S.type === 'area') drawLine(from, to);
    else if (S.type === 'bar') drawBars(src, from, to);
    else drawCandles(src, from, to, S.type === 'hollow');
    drawDrawings();
    ctx.restore();
    drawAxes();
    drawLastPrice();
    drawCrosshair();
    updateInfo();
  }

  function drawGrid() {
    var step = niceStep(G.hi - G.lo, 6), p, k = 0;
    ctx.font = '10px monospace';
    ctx.strokeStyle = '#161c26'; ctx.fillStyle = '#6b7280'; ctx.lineWidth = 1;
    for (p = Math.ceil(G.lo / step) * step; p <= G.hi && k < 60; p += step, k++) {
      var y = Math.round(yOf(p)) + 0.5;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(G.X1, y); ctx.stroke();
      ctx.fillText(fmtPx(p), G.X1 + 4, y + 3);
    }
    var bars = Math.max(1, Math.ceil(90 / G.bw)), i0 = Math.max(0, Math.ceil(G.iL));
    for (var i = i0; i <= G.iR && i < S.rows.length; i += bars) {
      var x = Math.round(xOf(i)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, G.Y1); ctx.stroke();
      ctx.fillText(fmtT(S.rows[i].t), x - 22, G.Y1 + 14);
    }
  }

  function drawCandles(src, from, to, hol) {
    var w = Math.max(1, G.bw * 0.7);
    for (var i = from; i <= to; i++) {
      var c = src[i]; if (!c) continue;
      var x = xOf(i), up = c.c >= c.o, col = up ? UP : DN;
      ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(Math.round(x) + 0.5, yOf(c.h)); ctx.lineTo(Math.round(x) + 0.5, yOf(c.l)); ctx.stroke();
      var top = yOf(Math.max(c.o, c.c)), bot = yOf(Math.min(c.o, c.c)), bh = Math.max(1, bot - top);
      if (hol && up) ctx.strokeRect(Math.round(x - w / 2) + 0.5, Math.round(top) + 0.5, Math.max(1, Math.round(w) - 1), Math.max(1, Math.round(bh) - 1));
      else ctx.fillRect(x - w / 2, top, w, bh);
    }
  }

  function drawBars(src, from, to) {
    var t = Math.max(1, G.bw * 0.3);
    ctx.lineWidth = 1;
    for (var i = from; i <= to; i++) {
      var c = src[i]; if (!c) continue;
      var x = xOf(i), up = c.c >= c.o;
      ctx.strokeStyle = up ? UP : DN;
      ctx.beginPath();
      ctx.moveTo(x, yOf(c.h)); ctx.lineTo(x, yOf(c.l));
      ctx.moveTo(x - t, yOf(c.o)); ctx.lineTo(x, yOf(c.o));
      ctx.moveTo(x, yOf(c.c)); ctx.lineTo(x + t, yOf(c.c));
      ctx.stroke();
    }
  }

  function drawLine(from, to) {
    var rows = S.rows, started = false, fx = 0, lx = 0, first = true;
    ctx.beginPath();
    for (var i = from; i <= to; i++) {
      var x = xOf(i), y = yOf(rows[i].c);
      if (first) { ctx.moveTo(x, y); first = false; fx = x; } else ctx.lineTo(x, y);
      lx = x; started = true;
    }
    ctx.strokeStyle = '#60a5fa'; ctx.lineWidth = 1.5; ctx.stroke();
    if (S.type === 'area' && started) {
      ctx.lineTo(lx, G.Y1); ctx.lineTo(fx, G.Y1); ctx.closePath();
      var gr = ctx.createLinearGradient(0, 0, 0, G.Y1);
      gr.addColorStop(0, 'rgba(96,165,250,0.30)'); gr.addColorStop(1, 'rgba(96,165,250,0)');
      ctx.fillStyle = gr; ctx.fill();
    }
  }

  function plotArr(arr, from, to, color, dash) {
    ctx.save();
    ctx.strokeStyle = color; ctx.lineWidth = 1.2;
    if (dash) ctx.setLineDash([4, 3]);
    ctx.beginPath();
    var st = false;
    for (var i = from; i <= to; i++) {
      var v = arr[i];
      if (v == null) { st = false; continue; }
      var x = xOf(i), y = yOf(v);
      if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.restore();
  }

  function drawDrawings() {
    var list = (S.drawings[S.sym] || []).concat(S.pending ? [S.pending] : []);
    list.forEach(function (d) {
      ctx.save();
      if (d.k === 'hline') {
        var y = yOf(d.a.p);
        ctx.strokeStyle = '#fbbf24'; ctx.setLineDash([6, 4]); ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(G.X1, y); ctx.stroke();
        ctx.setLineDash([]); ctx.fillStyle = '#fbbf24'; ctx.font = '10px monospace';
        ctx.fillText(fmtPx(d.a.p), 6, y - 4);
      } else if (d.k === 'trend' && d.b) {
        var p1 = toPx(d.a), p2 = toPx(d.b);
        ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
        ctx.fillStyle = '#fbbf24';
        ctx.beginPath(); ctx.arc(p1.x, p1.y, 3, 0, Math.PI * 2); ctx.fill();
        ctx.beginPath(); ctx.arc(p2.x, p2.y, 3, 0, Math.PI * 2); ctx.fill();
      } else if (d.k === 'rect' && d.b) {
        var a = toPx(d.a), b = toPx(d.b);
        var rx = Math.min(a.x, b.x), ry = Math.min(a.y, b.y), rw = Math.abs(b.x - a.x), rh = Math.abs(b.y - a.y);
        ctx.fillStyle = 'rgba(251,191,36,0.12)'; ctx.fillRect(rx, ry, rw, rh);
        ctx.strokeStyle = '#fbbf24'; ctx.lineWidth = 1; ctx.strokeRect(rx + 0.5, ry + 0.5, rw, rh);
      } else if (d.k === 'text' && d.txt) {
        var q = toPx(d.a);
        ctx.fillStyle = '#fbbf24'; ctx.font = '12px sans-serif';
        ctx.fillText(d.txt, q.x, q.y);
      }
      ctx.restore();
    });
  }

  function drawAxes() {
    ctx.fillStyle = '#0b0e14';
    ctx.fillRect(G.X1, 0, PAX, H);
    ctx.fillRect(0, G.Y1, W, TAX);
    ctx.strokeStyle = '#1f2630'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(G.X1 + 0.5, 0); ctx.lineTo(G.X1 + 0.5, H); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, G.Y1 + 0.5); ctx.lineTo(W, G.Y1 + 0.5); ctx.stroke();
  }

  function drawLastPrice() {
    var last = S.rows[S.rows.length - 1];
    var px = S.shown != null ? S.shown : last.c;
    var y = Math.max(12, Math.min(G.Y1 - 12, yOf(px)));
    var col = last.c >= last.o ? UP : DN;
    ctx.save();
    ctx.strokeStyle = col; ctx.setLineDash([2, 3]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, y + 0.5); ctx.lineTo(G.X1, y + 0.5); ctx.stroke();
    ctx.restore();
    ctx.fillStyle = col;
    ctx.fillRect(G.X1 + 1, y - 16, PAX - 2, 32);
    ctx.fillStyle = '#fff'; ctx.font = '600 10px monospace';
    ctx.fillText(fmtPx(px), G.X1 + 4, y - 3);
    ctx.font = '9px monospace';
    ctx.fillText('⏱ ' + cdText(), G.X1 + 4, y + 10);
  }

  function drawCrosshair() {
    var c = S.cross;
    if (!c || c.x > G.X1 || c.y > G.Y1) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(148,163,184,0.5)'; ctx.setLineDash([3, 3]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(c.x + 0.5, 0); ctx.lineTo(c.x + 0.5, G.Y1); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, c.y + 0.5); ctx.lineTo(G.X1, c.y + 0.5); ctx.stroke();
    ctx.restore();
    var p = G.lo + (G.Y1 - c.y) / G.Y1 * (G.hi - G.lo);
    ctx.fillStyle = '#1f2937'; ctx.fillRect(G.X1 + 1, c.y - 9, PAX - 2, 18);
    ctx.fillStyle = '#e5e7eb'; ctx.font = '10px monospace';
    ctx.fillText(fmtPx(p), G.X1 + 4, c.y + 4);
  }

  function updateInfo() {
    if (!info) return;
    var l = S.rows[S.rows.length - 1];
    var txt = S.sym + ' · ' + tfLabel() + ' · WIB · Biquote';
    if (l) txt += '   O ' + fmtPx(l.o) + '  H ' + fmtPx(l.h) + '  L ' + fmtPx(l.l) + '  C ' + fmtPx(l.c);
    if (info.textContent !== txt) info.textContent = txt;
  }

  /* ---------- input ---------- */
  function bindInput(c) {
    var pts = new Map();
    var mode = null, st = null;

    function local(e) {
      var r = c.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    }
    function dist(a, b) { return Math.hypot(a.x - b.x, a.y - b.y); }

    c.addEventListener('pointerdown', function (e) {
      try { c.setPointerCapture(e.pointerId); } catch (err) {}
      var p = local(e);
      pts.set(e.pointerId, p);
      if (pts.size === 2) {
        var a2 = Array.from(pts.values());
        mode = 'pinch';
        st = { d: dist(a2[0], a2[1]), n: S.n };
        S.pending = null;
        markDirty();
        return;
      }
      var zone = zoneOf(p);
      st = { x: p.x, y: p.y, off: S.off, n: S.n, geo: { lo: G.lo, hi: G.hi } };
      mode = zone;
      if (zone === 'plot' && S.tool !== 'pan') {
        var pt = pointAt(p);
        if (S.tool === 'hline') { addDraw({ k: 'hline', a: pt }); mode = null; }
        else if (S.tool === 'text') {
          var txt = window.prompt('Teks gambar:', '');
          if (txt) addDraw({ k: 'text', a: pt, txt: txt });
          mode = null;
        } else {
          mode = 'draw';
          S.pending = { k: S.tool, a: pt, b: pt };
        }
      }
      markDirty();
    });

    c.addEventListener('pointermove', function (e) {
      var p = local(e);
      if (!pts.has(e.pointerId)) {
        S.cross = zoneOf(p) === 'plot' ? p : null;
        markDirty();
        return;
      }
      pts.set(e.pointerId, p);
      if (mode === 'pinch' && pts.size >= 2) {
        var a = Array.from(pts.values());
        S.n = clampN(st.n * st.d / Math.max(1, dist(a[0], a[1])));
      } else if (mode === 'draw' && S.pending) {
        S.pending.b = pointAt(p);
      } else if (mode === 'plot') {
        S.off = clampOff(st.off + (p.x - st.x) / G.bw);
        var dy = p.y - st.y;
        if (S.yMan || dy !== 0) {
          var dp = dy * (st.geo.hi - st.geo.lo) / G.Y1;
          S.yMan = { lo: st.geo.lo + dp, hi: st.geo.hi + dp };
        }
      } else if (mode === 'yaxis') {
        var f = Math.exp((p.y - st.y) * 0.005);
        var mid = (st.geo.lo + st.geo.hi) / 2, half = (st.geo.hi - st.geo.lo) / 2 * f;
        S.yMan = { lo: mid - half, hi: mid + half };
      } else if (mode === 'xaxis') {
        S.n = clampN(st.n * Math.exp(-(p.x - st.x) * 0.005));
      }
      markDirty();
    });

    function up(e) {
      pts.delete(e.pointerId);
      if (mode === 'draw' && S.pending) {
        var d = S.pending; S.pending = null;
        if (d.b && (d.a.p !== d.b.p || d.a.t !== d.b.t)) addDraw({ k: d.k, a: d.a, b: d.b });
      }
      if (pts.size === 0) mode = null;
      else if (mode === 'pinch' && pts.size < 2) mode = null;
      markDirty();
    }
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('pointerleave', function () { if (pts.size === 0) { S.cross = null; markDirty(); } });

    c.addEventListener('wheel', function (e) {
      e.preventDefault();
      var p = local(e);
      if (zoneOf(p) === 'yaxis') {
        var f = e.deltaY > 0 ? 1.1 : 0.9;
        var mid = (G.lo + G.hi) / 2, half = (G.hi - G.lo) / 2 * f;
        S.yMan = { lo: mid - half, hi: mid + half };
      } else {
        S.n = clampN(S.n * (e.deltaY > 0 ? 1.12 : 0.89));
      }
      markDirty();
    }, { passive: false });

    c.addEventListener('dblclick', function (e) {
      var p = local(e);
      if (zoneOf(p) === 'yaxis') S.yMan = null; else resetView();
      markDirty();
    });
  }

  /* ---------- loop ---------- */
  function loop(now) {
    requestAnimationFrame(loop);
    if (S.quote != null && S.shown != null) {
      var d = S.quote - S.shown;
      if (Math.abs(d) > 1e-9) { S.shown += d * 0.25; markDirty(); }
    }
    if (now - lastCdRedraw > 250) { lastCdRedraw = now; markDirty(); }
    if (S.dirty) draw();
  }

  /* ---------- boot ---------- */
  function onShow() { mount(); resize(); markDirty(); }

  window.__aluChartTab = {
    mount: mount,
    onShow: onShow,
    redraw: markDirty,
    setSymbol: setSym
  };

  function boot() {
    loadPersisted();
    var tries = 0;
    var t = setInterval(function () {
      tries++;
      if (mount() || tries > 60) clearInterval(t);
    }, 500);
    loadPairs();
    loadCandles(true);
    setInterval(tickLive, 2000);
    setInterval(function () { if (!S.busy) loadCandles(false); }, 60000);
    requestAnimationFrame(loop);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
