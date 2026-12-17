(function () {
  if (window.__SZ_LIVE__) return; window.__SZ_LIVE__ = true;
  var SEC = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };
  function json(o) { return new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } }); }

  /* 1. Hemat request Worker + cadangan candle langsung ke biquote */
  var prevFetch = window.fetch, lastPoll = 0;
  window.fetch = function (u, o) {
    var b = null;
    if (u === '/api/candles' && o && o.body) { try { b = JSON.parse(o.body); } catch (e) {} }
    if (!b) return prevFetch.apply(window, arguments);
    var W = window.__bqWs || {};
    if (b.mode === 'live') {
      var cur = W[market], now = Date.now();
      // WS segar: jawab dari WS, Worker cukup dicek tiap 30 detik
      if (cur && now - cur.at < 5000 && now - lastPoll < 30000) {
        var qs = Object.keys(W).filter(function (s) { return now - W[s].at < 10000; }).map(function (s) { return W[s].q; });
        return Promise.resolve(json({ ok: true, quotes: qs, stale: false }));
      }
      lastPoll = now;
      return prevFetch.apply(window, arguments);
    }
    if (b.mode !== 'candles' || !b.symbol) return prevFetch.apply(window, arguments);
    var self = arguments;
    function direct() {
      return window.__ALU_NATIVE_FETCH__('https://biquote.io/api/' + encodeURIComponent(b.symbol) + '/ohlc?interval=' + (b.interval || '1m') + '&limit=' + (b.limit || 250))
        .then(function (r) { return r.json(); })
        .then(function (d) { return json({ ok: true, candles: (d.bars || []).slice().sort(function (x, y) { return Date.parse(x.openTime) - Date.parse(y.openTime); }).map(function (c) { return { t: Date.parse(c.openTime), o: c.open, h: c.high, l: c.low, c: c.close }; }) }); });
    }
    return prevFetch.apply(window, self).then(function (r) {
      return r.clone().json().then(function (j) { return j && j.ok && j.candles && j.candles.length ? r : direct().catch(function () { return r; }); }, direct);
    }, direct);
  };

  /* 2. Badge mengikuti data yang benar-benar masuk */
  var badge = window.wsBadge;
  if (badge) window.wsBadge = function (t, c) {
    var p = prices[market], w = (window.__bqWs || {})[market];
    if (w && Date.now() - w.at < 10000) return badge('WS LIVE', 'green');
    if (p && Date.now() - p.recv < 10000) return badge('API LIVE', 'green');
    return badge(t, c);
  };
  setInterval(function () { window.wsBadge && window.wsBadge('MENYAMBUNG...', 'yellow'); }, 2000);

  /* 3. Live Map multi-TF (sumber sama dengan Chart-Z) */
  var tf = '5m', rows = [], n = 80, off = 0, key = '', at = 0, box, cv, cx, req = 0, drag;
  function load() {
    var id = ++req, k = market, email = (localStorage.getItem('alu_user_email') || '').trim().toLowerCase() || 'public@keyless.local';
    at = Date.now();
    window.fetch('/api/candles', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, value: email, mode: 'candles', provider: 'biquote', symbol: k, interval: tf, limit: 250, allowAnySymbol: true }) })
      .then(function (r) { return r.json(); }).then(function (j) {
        if (id !== req) return;
        var a = parseCandles({ ok: true, data: j }); if (a.length) { rows = a; draw(); }
      }).catch(function () {});
  }
  function pick(v) { tf = v; rows = []; off = 0; load(); paint(); draw(); }
  function paint() { box.querySelectorAll('[data-tf]').forEach(function (b) { b.style.background = b.dataset.tf === tf ? '#2962ff' : '#1e222d'; }); }
  function build() {
    box = document.createElement('div'); box.style.cssText = 'flex-shrink:0;border:1px solid #2a2e39;border-radius:12px;padding:8px;background:#0b0e14';
    box.innerHTML = '<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:6px"><b style="font-size:10px;color:#cbd5e1;margin-right:4px">LIVE MAP ANALISA · SMC</b></div><canvas style="width:100%;height:340px;display:block;touch-action:pan-y"></canvas>';
    Object.keys(SEC).forEach(function (v) {
      var b = document.createElement('button'); b.type = 'button'; b.dataset.tf = v; b.textContent = v.toUpperCase();
      b.style.cssText = 'font:700 10px monospace;color:#fff;padding:4px 8px;border-radius:5px';
      b.onclick = function () { pick(v); }; box.firstChild.appendChild(b);
    });
    cv = box.lastChild; cx = cv.getContext('2d');
    cv.onpointerdown = function (e) { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, off: off }; };
    cv.onpointermove = function (e) { if (drag) { off = drag.off + (e.clientX - drag.x) / (cv.clientWidth - 60) * n; draw(); } };
    cv.onpointerup = cv.onpointercancel = function () { drag = null; };
    cv.onwheel = function (e) { e.preventDefault(); n = Math.max(20, Math.min(220, n * (e.deltaY > 0 ? 1.15 : .87))); draw(); };
    paint();
  }
  function draw() {
    var W = cv.clientWidth, H = cv.clientHeight; if (!W) return;
    var d = window.devicePixelRatio || 1; cv.width = W * d; cv.height = H * d; cx.setTransform(d, 0, 0, d, 0, 0); cx.font = '10px monospace';
    if (!rows.length) { cx.fillStyle = '#94a3b8'; cx.fillText('Menunggu data...', 8, H / 2); return; }
    var R = rows.slice(), l = R[R.length - 1], P = prices[market], ms = SEC[tf] * 1000;
    if (P) {
      var bt = Math.floor(Date.now() / ms) * ms;
      if (bt > l.t) R.push({ t: bt, o: l.c, h: Math.max(l.c, P.price), l: Math.min(l.c, P.price), c: P.price });
      else R[R.length - 1] = { t: l.t, o: l.o, h: Math.max(l.h, P.price), l: Math.min(l.l, P.price), c: P.price };
    }
    off = Math.max(-n * .5, Math.min(off, R.length - 5));
    var X = W - 60, bw = X / n, iL = R.length - off - n + n * .08, a0 = Math.max(0, Math.floor(iL)), vis = R.slice(a0, Math.max(a0, Math.ceil(iL + n)));
    if (!vis.length) return;
    var lo = Math.min.apply(0, vis.map(function (c) { return c.l; })), hi = Math.max.apply(0, vis.map(function (c) { return c.h; })), pad = (hi - lo) * .08 || 1;
    lo -= pad; hi += pad;
    var px = R[R.length - 1].c, dec = px >= 100 ? 2 : px >= 10 ? 3 : 5;
    function x(i) { return (i - iL + .5) * bw; } function y(v) { return H - 4 - (v - lo) / (hi - lo) * (H - 20); }
    function line(a, b, c, e) { cx.beginPath(); cx.moveTo(a, b); cx.lineTo(c, e); cx.stroke(); }
    for (var i = 0; i <= 5; i++) { var v = lo + (hi - lo) * i / 5; cx.strokeStyle = '#161c26'; line(0, y(v), X, y(v)); cx.fillStyle = '#b2b5be'; cx.fillText(v.toFixed(dec), X + 4, y(v) + 3); }
    cx.save(); cx.beginPath(); cx.rect(0, 0, X, H); cx.clip();
    if (window.__aluSmc && R.length > 10) {
      var s = window.__aluSmc(R);
      [[s.fvg, 'FVG'], [s.ob, 'OB']].forEach(function (g) {
        g[0].forEach(function (z) {
          cx.fillStyle = g[1] === 'FVG' ? 'rgba(56,189,248,.14)' : z.d > 0 ? 'rgba(16,185,129,.18)' : 'rgba(239,68,68,.18)';
          cx.fillRect(x(z.i), y(z.t), X - x(z.i), y(z.b) - y(z.t));
          cx.fillStyle = '#cbd5e1'; cx.fillText(g[1] === 'FVG' ? 'FVG' : z.d > 0 ? 'Demand' : 'Supply', Math.max(2, x(z.i)), y(z.t) + 9);
        });
      });
      cx.strokeStyle = cx.fillStyle = '#facc15'; cx.setLineDash([4, 4]);
      s.liq.forEach(function (q) { line(x(q.i), y(q.p), X, y(q.p)); cx.fillText(q.s > 0 ? 'BSL' : 'SSL', X - 22, y(q.p) - 2); }); cx.setLineDash([]);
      cx.strokeStyle = cx.fillStyle = '#e5e7eb';
      s.str.forEach(function (z) { line(x(z.a), y(z.p), x(z.b), y(z.p)); cx.fillText(z.t, (x(z.a) + x(z.b)) / 2 - 10, y(z.p) - 3); });
    }
    for (i = a0; i < a0 + vis.length; i++) { var c = R[i]; cx.strokeStyle = cx.fillStyle = c.c >= c.o ? '#26a69a' : '#ef5350'; line(x(i), y(c.h), x(i), y(c.l)); cx.fillRect(x(i) - bw * .35, Math.min(y(c.o), y(c.c)), Math.max(1, bw * .7), Math.abs(y(c.o) - y(c.c)) || 1); }
    cx.restore(); cx.fillStyle = '#0f766e'; cx.fillRect(X + 1, y(px) - 7, 58, 14); cx.fillStyle = '#fff'; cx.fillText(px.toFixed(dec), X + 4, y(px) + 3);
    cx.fillText(market + ' · ' + tf.toUpperCase(), 6, 12);
  }

  /* 4. Posisi: desktop ke kolom kanan, Android di bawah map entry */
  setInterval(function () {
    var sr = document.getElementById('signalResultCard'); if (!sr) return;
    if (!box) build();
    var old = document.getElementById('xMapBox'); if (old) old.style.setProperty('display', 'none', 'important');
    var live = document.getElementById('aluLiveBox'), left = sr.parentElement;
    while (left.parentElement && !/(^|\s)lg:grid-cols-12(\s|$)/.test(left.parentElement.className)) left = left.parentElement;
    var right = null;
    if (innerWidth >= 1024 && sr.offsetParent && left.parentElement) {
      Array.prototype.forEach.call(left.parentElement.children, function (el) {
        if (el !== left && el.offsetWidth && el.getBoundingClientRect().left > left.getBoundingClientRect().left) right = el;
      });
    }
    window.__aluDesk = !!right;
    if (right) {
      right.style.overflowY = 'auto';
      if (live && live.parentElement !== right) right.appendChild(live);
      if (box.parentElement !== right) right.appendChild(box);
    } else {
      var anchor = live && live.previousElementSibling === sr ? live : sr;
      if (anchor.nextElementSibling !== box) anchor.after(box);
    }
    // sembunyikan bila tab Signal Z tidak aktif
    var show = !!(right ? sr.offsetParent : box.parentElement.offsetParent);
    box.style.display = show ? '' : 'none';
    if (!show) return;
    if (key !== market) { key = market; rows = []; off = 0; load(); }
    else if (Date.now() - at > 20000) load();
    draw();
  }, 500);
})();
