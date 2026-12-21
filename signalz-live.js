(function () {
  if (window.__SZ_LIVE__) return;
  window.__SZ_LIVE__ = true;
  var SEC = { '1m': 60, '5m': 300, '15m': 900, '30m': 1800, '1h': 3600, '4h': 14400, '1d': 86400 };
  function json(o) { return new Response(JSON.stringify(o), { headers: { 'content-type': 'application/json' } }); }
  function nsym(x) { return String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }

  /* 1. Hemat request Worker + sinkron ke Chart-Z Bridge + cadangan candle */
  var prevFetch = window.fetch, lastPoll = 0;
  window.fetch = function (u, o) {
    var b = null;
    if (u === '/api/candles' && o && o.body) { try { b = JSON.parse(o.body); } catch (e) {} }
    if (!b) return prevFetch.apply(window, arguments);
    var W = window.__bqWs || {};
    if (b.mode === 'live') {
      var cur = W[market], now = Date.now();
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
      var fetcher = window.__ALU_NATIVE_FETCH__ || prevFetch;
      return fetcher('https://biquote.io/api/' + encodeURIComponent(b.symbol) + '/ohlc?interval=' + (b.interval || '1m') + '&limit=' + (b.limit || 250))
        .then(function (r) { return r.json(); })
        .then(function (d) {
          return json({
            ok: true,
            candles: (d.bars || []).slice().sort(function (x, y) { return Date.parse(x.openTime) - Date.parse(y.openTime); })
              .map(function (c) { return { t: Date.parse(c.openTime), o: c.open, h: c.high, l: c.low, c: c.close }; })
          });
        });
    }
    return prevFetch.apply(window, self).then(function (r) {
      return r.clone().json().then(function (j) {
        return j && j.ok && j.candles && j.candles.length ? r : direct().catch(function () { return r; });
      }, function () { return direct().catch(function () { return r; }); });
    }, function (err) { return direct().catch(function () { throw err; }); });
  };

  /* 2. Badge mengikuti data yang benar-benar masuk (tanpa spam MENYAMBUNG tiap 2 detik) */
  var badge = window.wsBadge;
  if (badge) {
    window.wsBadge = function (t, c) {
      var p = (typeof prices !== 'undefined' && prices[market]) ? prices[market] : null;
      var w = (window.__bqWs || {})[market];
      var cz = window.__aluChartZBridge ? window.__aluChartZBridge.getBidLineState(market, '1m') : null;
      if (w && Date.now() - w.at < 10000) return badge('WS LIVE', 'green');
      if (p && Date.now() - p.recv < 10000) return badge('API LIVE', 'green');
      if (cz && cz.bid > 0 && /MENYAMBUNG|CLOSED|OFF/i.test(String(t))) return badge('API LIVE', 'green');
      return badge(t, c);
    };
  }

  /* 3. Live Map Analisa · SMC (langsung copy/sinkron dari Chart-Z: garis BID, warna & countdown sama persis) */
  var tf = '5m', rows = [], cache = {}, n = 80, off = 0, key = '', at = 0, box, cv, cx, req = 0, drag, lastSec = -1;

  function cacheKey(sym, iv) { return nsym(sym) + '|' + String(iv || '5m').toLowerCase(); }
  function countdownOf(iv) {
    var ms = (SEC[iv] || 300) * 1000;
    var s = Math.max(0, Math.floor((ms - (Date.now() % ms)) / 1000));
    var two = function (v) { return (v < 10 ? '0' : '') + v; };
    return (s >= 3600 ? Math.floor(s / 3600) + ':' : '') + two(Math.floor((s % 3600) / 60)) + ':' + two(s % 60);
  }

  function getRowsFor(k, iv) {
    var cz = window.__aluChartZBridge ? window.__aluChartZBridge.getBidLineState(k, iv) : null;
    if (cz && Array.isArray(cz.rows) && cz.rows.length) {
      cache[cacheKey(k, iv)] = cz.rows;
      return cz.rows;
    }
    var loc = cache[cacheKey(k, iv)];
    if (loc && loc.length) return loc;
    if (typeof displayRows === 'function') {
      var dr = displayRows(k, iv);
      if (Array.isArray(dr) && dr.length) {
        cache[cacheKey(k, iv)] = dr;
        return dr;
      }
    }
    return rows;
  }

  function load(force) {
    var k = market, curTf = tf, ck = cacheKey(k, curTf);
    if (window.__aluChartZBridge && typeof window.__aluChartZBridge.ensureLoaded === 'function') {
      window.__aluChartZBridge.ensureLoaded(k, curTf);
    }
    // Jika sudah ada cache lokal / Chart-Z, langsung gambar instan tanpa menunggu
    var instant = getRowsFor(k, curTf);
    if (instant && instant.length) {
      rows = instant;
      draw();
      if (!force && Date.now() - at < 20000) return;
    }
    var id = ++req;
    var email = (localStorage.getItem('alu_user_email') || '').trim().toLowerCase() || 'public@keyless.local';
    at = Date.now();
    window.fetch('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email, value: email, mode: 'candles', provider: 'biquote',
        symbol: k, interval: curTf, limit: 250, allowAnySymbol: true, nocache: !!force
      })
    })
      .then(function (r) { return r.json(); })
      .then(function (j) {
        if (id !== req) return;
        var a = typeof parseCandles === 'function'
          ? parseCandles({ ok: true, data: j })
          : ((j && Array.isArray(j.candles)) ? j.candles : []);
        if (a && a.length) {
          cache[ck] = a;
          rows = a;
          draw();
        }
      })
      .catch(function () {});
  }

  function pick(v) {
    tf = v;
    off = 0;
    // Ambil instan dari cache / Chart-Z tanpa pernah mengosongkan layar jadi "Menunggu data..."
    var cached = getRowsFor(market, tf);
    rows = (cached && cached.length) ? cached : [];
    paint();
    draw();
    load(false);
  }

  function paint() {
    if (!box) return;
    box.querySelectorAll('[data-tf]').forEach(function (b) {
      b.style.background = b.dataset.tf === tf ? '#2962ff' : '#1e222d';
    });
  }

  function build() {
    box = document.createElement('div');
    box.id = 'szLiveSmcBox';
    box.style.cssText = 'flex-shrink:0;border:1px solid #2a2e39;border-radius:12px;padding:8px;background:#0b0e14';
    box.innerHTML = '<div style="display:flex;flex-wrap:wrap;gap:4px;align-items:center;margin-bottom:6px"><b style="font-size:10px;color:#cbd5e1;margin-right:4px">LIVE MAP ANALISA · SMC</b></div><canvas style="width:100%;height:340px;display:block;touch-action:none"></canvas>';
    Object.keys(SEC).forEach(function (v) {
      var b = document.createElement('button');
      b.type = 'button';
      b.dataset.tf = v;
      b.textContent = v.toUpperCase();
      b.style.cssText = 'font:700 10px monospace;color:#fff;padding:4px 8px;border-radius:5px';
      b.onclick = function () { pick(v); };
      box.firstChild.appendChild(b);
    });
    cv = box.lastChild;
    cx = cv.getContext('2d');
    cv.onpointerdown = function (e) { cv.setPointerCapture(e.pointerId); drag = { x: e.clientX, off: off }; };
    cv.onpointermove = function (e) { if (drag) { off = drag.off + (e.clientX - drag.x) / (cv.clientWidth - 60) * n; draw(); } };
    cv.onpointerup = cv.onpointercancel = function () { drag = null; };
    cv.onwheel = function (e) { e.preventDefault(); n = Math.max(20, Math.min(220, n * (e.deltaY > 0 ? 1.15 : 0.87))); draw(); };
    cv.ondblclick = function () { n = 80; off = 0; draw(); };
    paint();
  }

  function draw() {
    if (!cv || !cx) return;
    var W = cv.clientWidth, H = cv.clientHeight;
    if (!W) return;
    var d = window.devicePixelRatio || 1;
    cv.width = W * d;
    cv.height = H * d;
    cx.setTransform(d, 0, 0, d, 0, 0);
    cx.font = '10px monospace';

    var k = market;
    var cz = window.__aluChartZBridge ? window.__aluChartZBridge.getBidLineState(k, tf) : null;
    var srcRows = (cz && cz.rows && cz.rows.length) ? cz.rows : getRowsFor(k, tf);
    if (srcRows && srcRows.length) rows = srcRows;

    if (!rows.length) {
      cx.fillStyle = '#94a3b8';
      cx.fillText('Memuat ' + k + ' · ' + tf.toUpperCase() + '...', 8, H / 2);
      return;
    }

    var R = rows.slice();
    var l = R[R.length - 1];
    var P = (typeof prices !== 'undefined' && prices[k]) ? prices[k] : null;
    var livePx = (cz && cz.bid > 0) ? cz.bid : (P && P.bid > 0 ? P.bid : (P && P.price > 0 ? P.price : null));
    var ms = SEC[tf] * 1000;

    if (livePx > 0) {
      var bt = Math.floor(Date.now() / ms) * ms;
      if (bt > l.t) R.push({ t: bt, o: l.c, h: Math.max(l.c, livePx), l: Math.min(l.c, livePx), c: livePx });
      else R[R.length - 1] = { t: l.t, o: l.o, h: Math.max(l.h, livePx), l: Math.min(l.l, livePx), c: livePx };
    }

    off = Math.max(-n * 0.5, Math.min(off, R.length - 5));
    var X = W - 64, T0 = 20, Y = H - 6, bw = X / n;
    var iL = R.length - off - n + n * 0.08;
    var a0 = Math.max(0, Math.floor(iL));
    var vis = R.slice(a0, Math.max(a0, Math.ceil(iL + n)));
    if (!vis.length) return;

    var lo = Math.min.apply(0, vis.map(function (c) { return c.l; }));
    var hi = Math.max.apply(0, vis.map(function (c) { return c.h; }));
    if (livePx > 0 && off < 5) { lo = Math.min(lo, livePx); hi = Math.max(hi, livePx); }
    var pad = (hi - lo) * 0.08 || 1;
    lo -= pad;
    hi += pad;

    var lastBar = R[R.length - 1];
    var px = livePx > 0 ? livePx : lastBar.c;
    var dec = k === 'XAUUSD' ? 2 : (px >= 100 ? 2 : px >= 10 ? 3 : 5);
    var isUp = lastBar.c >= lastBar.o;
    var bidCol = (cz && cz.color) ? cz.color : (isUp ? '#26a69a' : '#ef5350');
    var cdTxt = (cz && cz.countdown) ? cz.countdown : countdownOf(tf);

    function x(i) { return (i - iL + 0.5) * bw; }
    function y(v) { return Y - (v - lo) / (hi - lo) * (Y - T0); }
    function line(a, b, c, e) { cx.beginPath(); cx.moveTo(a, b); cx.lineTo(c, e); cx.stroke(); }

    // Grid & skala harga kanan
    for (var i = 0; i <= 5; i++) {
      var v = lo + (hi - lo) * i / 5;
      cx.strokeStyle = '#161c26';
      line(0, y(v), X, y(v));
      cx.fillStyle = '#b2b5be';
      cx.fillText(v.toFixed(dec), X + 4, y(v) + 3);
    }

    cx.save();
    cx.beginPath();
    cx.rect(0, T0 - 4, X, Y - T0 + 8);
    cx.clip();

    // Overlay SMC (FVG, OB, BSL/SSL, BOS/CHoCH)
    if (window.__aluSmc && R.length > 10) {
      var s = window.__aluSmc(R);
      [[s.fvg, 'FVG'], [s.ob, 'OB']].forEach(function (g) {
        g[0].forEach(function (z) {
          cx.fillStyle = g[1] === 'FVG' ? 'rgba(56,189,248,.14)' : z.d > 0 ? 'rgba(16,185,129,.18)' : 'rgba(239,68,68,.18)';
          cx.fillRect(x(z.i), y(z.t), X - x(z.i), y(z.b) - y(z.t));
          cx.fillStyle = '#cbd5e1';
          cx.fillText(g[1] === 'FVG' ? 'FVG' : z.d > 0 ? 'Demand' : 'Supply', Math.max(2, x(z.i)), y(z.t) + 9);
        });
      });
      cx.strokeStyle = cx.fillStyle = '#facc15';
      cx.setLineDash([4, 4]);
      s.liq.forEach(function (q) { line(x(q.i), y(q.p), X, y(q.p)); cx.fillText(q.s > 0 ? 'BSL' : 'SSL', X - 24, y(q.p) - 2); });
      cx.setLineDash([]);
      cx.strokeStyle = cx.fillStyle = '#e5e7eb';
      s.str.forEach(function (z) { line(x(z.a), y(z.p), x(z.b), y(z.p)); cx.fillText(z.t, (x(z.a) + x(z.b)) / 2 - 10, y(z.p) - 3); });
    }

    // Candle
    for (i = a0; i < a0 + vis.length; i++) {
      var c = R[i];
      cx.strokeStyle = cx.fillStyle = c.c >= c.o ? '#26a69a' : '#ef5350';
      line(x(i), y(c.h), x(i), y(c.l));
      cx.fillRect(x(i) - bw * 0.35, Math.min(y(c.o), y(c.c)), Math.max(1, bw * 0.7), Math.abs(y(c.o) - y(c.c)) || 1);
    }

    // Garis BID putus-putus penuh sama seperti Chart-Z
    var by = y(px);
    cx.strokeStyle = bidCol;
    cx.lineWidth = 1.1;
    cx.setLineDash([5, 3]);
    line(0, by, X, by);
    cx.setLineDash([]);
    cx.restore();

    // Tag kanan 2 baris: Harga BID + Countdown Candle (identik Chart-Z)
    var tagY = Math.max(T0 + 13, Math.min(Y - 15, by));
    cx.fillStyle = bidCol;
    cx.fillRect(X + 1, tagY - 13, 62, 26);
    cx.fillStyle = '#ffffff';
    cx.font = 'bold 9.5px monospace';
    cx.fillText(px.toFixed(dec), X + 4, tagY - 2);
    cx.font = 'bold 9px monospace';
    cx.fillStyle = '#e0f2fe';
    cx.fillText(cdTxt, X + 4, tagY + 10);

    // Header kiri & info BID kanan atas
    cx.font = 'bold 10px monospace';
    cx.fillStyle = '#cbd5e1';
    cx.fillText(k + ' · ' + tf.toUpperCase(), 6, 12);
    cx.fillStyle = bidCol;
    cx.textAlign = 'right';
    cx.fillText('BID ' + px.toFixed(dec) + ' · ' + cdTxt, X - 4, 12);
    cx.textAlign = 'left';
  }

  // Loop 1 detik mulus (requestAnimationFrame) + langganan langsung ke Chart-Z & alu:tick
  function clockLoop() {
    if (!document.hidden && box && box.style.display !== 'none' && cv && cv.offsetParent !== null) {
      var sec = Math.floor(Date.now() / 1000);
      if (sec !== lastSec) {
        lastSec = sec;
        draw();
      }
    }
    requestAnimationFrame(clockLoop);
  }
  requestAnimationFrame(clockLoop);

  window.addEventListener('alu:tick', function () {
    if (!document.hidden && box && box.style.display !== 'none' && cv && cv.offsetParent !== null) draw();
  });

  function bindBridge() {
    if (window.__aluChartZBridge && typeof window.__aluChartZBridge.subscribe === 'function') {
      window.__aluChartZBridge.subscribe(function () {
        if (!document.hidden && box && box.style.display !== 'none' && cv && cv.offsetParent !== null) draw();
      });
      return true;
    }
    return false;
  }
  if (!bindBridge()) {
    var bTries = 0;
    var bTimer = setInterval(function () {
      bTries++;
      if (bindBridge() || bTries > 20) clearInterval(bTimer);
    }, 300);
  }

  /* Desktop: kontrol di kiri, dua chart berdampingan di kanan, tinggi 1 layar */
  function deskCss() {
    if (document.getElementById('szDeskCss')) return;
    var st = document.createElement('style');
    st.id = 'szDeskCss';
    st.textContent = '@media (min-width:1024px){'
      + '.sz-desk>*{display:none!important}'
      + '.sz-desk>.sz-left{display:flex!important;grid-column:1/span 4!important;height:100%;min-height:0;overflow-y:auto}'
      + '.sz-desk>#szRight{display:grid!important;grid-column:5/-1!important;order:3;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-content:start;min-height:0;overflow-y:auto}'
      + '#szRight>*{margin:0!important;min-width:0}}';
    document.head.appendChild(st);
  }
  function deskOff(sr) {
    var r = document.getElementById('szRight');
    if (!r) return;
    var list = Array.prototype.slice.call(r.children);
    for (var i = list.length - 1; i >= 0; i--) sr.after(list[i]);
    r.remove();
    Array.prototype.forEach.call(document.querySelectorAll('.sz-desk,.sz-left'), function (e) { e.classList.remove('sz-desk', 'sz-left'); });
  }
  /* kembalikan susunan sebelum pindah menu */
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('button,a');
    var sr = document.getElementById('signalResultCard');
    if (sr && b && /^\s*(home|news|chart|vision|bot|history)/i.test(b.textContent)) deskOff(sr);
  }, true);

  /* 4. Posisi: desktop ke kolom kanan, Android di bawah map entry */
  setInterval(function () {
    var sr = document.getElementById('signalResultCard');
    // Tab Vision: live map ini tidak dipakai. Sembunyikan dan hentikan semua pemindahan DOM/request candle (penyebab kedip).
    if (window.__aluIsVisionActive && window.__aluIsVisionActive()) {
      if (box) box.style.display = 'none';
      if (sr) deskOff(sr);
      window.__aluDesk = false;
      return;
    }
    if (!sr) return;
    if (!box) build();
    var old = document.getElementById('xMapBox');
    if (old) old.style.setProperty('display', 'none', 'important');
    var live = document.getElementById('aluLiveBox'), left = sr.parentElement;
    while (left.parentElement && !/(^|\s)lg:grid-cols-12(\s|$)/.test(left.parentElement.className)) left = left.parentElement;
    var grid = left.parentElement;
    var right = null;
    if (innerWidth >= 1024 && sr.offsetParent && grid) {
      deskCss();
      right = document.getElementById('szRight');
      if (right && right.parentElement !== grid) { sr.after(right.firstChild || box); right.remove(); right = null; }
      if (!right) { right = document.createElement('div'); right.id = 'szRight'; grid.appendChild(right); }
      grid.classList.add('sz-desk');
      left.classList.add('sz-left');
      if (live && live.parentElement !== right) right.insertBefore(live, right.firstChild);
      if (box.parentElement !== right) right.appendChild(box);
    } else {
      deskOff(sr);
      live = document.getElementById('aluLiveBox');
      var anchor = live && live.previousElementSibling === sr ? live : sr;
      if (anchor.nextElementSibling !== box) anchor.after(box);
    }
    window.__aluDesk = !!right;
    var show = !!(right ? sr.offsetParent : box.parentElement.offsetParent);
    box.style.display = show ? '' : 'none';
    if (!show) return;
    if (key !== market) {
      key = market;
      off = 0;
      var cached = getRowsFor(market, tf);
      rows = (cached && cached.length) ? cached : [];
      load(false);
    } else if (Date.now() - at > 30000) {
      load(false);
    }
    draw();
  }, 1000);
})();
