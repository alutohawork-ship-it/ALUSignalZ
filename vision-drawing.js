/* vision-drawing.js — kartu drawing Vision (entry/SL/TP) di bawah kartu signal, gaya dark. */
(function () {
  var COL = { entry: '#60a5fa', sl: '#f87171', tp: '#34d399', tp3: '#38bdf8', zoneRed: 'rgba(239,68,68,.16)', zoneGreen: 'rgba(16,185,129,.14)' };
  var host = null, lastKey = '';

  function gv(name) { try { return eval(name); } catch (e) { return undefined; } }
  function sigObj() { var v = gv('visionTrade'); return v && typeof v === 'object' ? v : null; }
  function isVision() { return gv('market') === 'VISION'; }
  function fmt(p) {
    var n = Number(p); if (!Number.isFinite(n)) return '--';
    var d = Math.abs(n) >= 100 ? 2 : Math.abs(n) >= 1 ? 4 : 5;
    return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function ensureHost() {
    var ac = document.getElementById('activeCard'); if (!ac || !ac.parentElement) return null;
    var card = ac.parentElement;
    if (!host) {
      host = document.createElement('div');
      host.id = 'visDrawWrap';
      host.className = 'mt-2 bg-darkbg border border-panelborder rounded-xl p-2 space-y-1';
      host.innerHTML = '<canvas id="visDrawCv" style="width:100%;height:300px;display:block;border-radius:8px"></canvas>' +
        '<p id="visDrawNote" class="text-[8px] text-gray-500 font-mono">Skala harga: rentang SL sampai TP3 (gaya visual). Posisi entry dihitung dari level signal.</p>';
    }
    if (host.parentElement !== card.parentElement || host.previousElementSibling !== card) {
      card.parentElement.insertBefore(host, card.nextSibling);
    }
    return host;
  }
  function label(g, x, y, text, color, w) {
    var h = 16; g.fillStyle = 'rgba(11,14,20,.95)'; g.fillRect(x, y - h / 2, w, h);
    g.strokeStyle = color; g.lineWidth = 1; g.strokeRect(x + .5, y - h / 2 + .5, w - 1, h - 1);
    g.fillStyle = color; g.font = 'bold 9px ui-monospace,monospace'; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText(text, x + 5, y + 0.5);
  }
  function draw(s) {
    var c = document.getElementById('visDrawCv'); if (!c) return;
    var dpr = window.devicePixelRatio || 1, W = c.clientWidth || 340, H = 300;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    var g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0b0e14'; g.fillRect(0, 0, W, H);

    var entry = Number(s.entry), sl = Number(s.sl);
    var tps = [s.tp1, s.tp2, s.tp3].map(Number).filter(function (x) { return Number.isFinite(x); });
    var lv = [entry, sl].concat(tps).filter(function (x) { return Number.isFinite(x); });
    var lo = Math.min.apply(null, lv), hi = Math.max.apply(null, lv);
    var span = (hi - lo) || Math.abs(entry) * 0.002 || 1, pad = span * 0.22;
    var top = hi + pad, bot = lo - pad;
    var PADL = 10, PADR = 92, PADT = 30, PADB = 12, plotW = W - PADL - PADR, plotH = H - PADT - PADB;
    function y(p) { return PADT + (top - p) / (top - bot) * plotH; }

    // grid & skala
    g.font = '9px ui-monospace,monospace'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (var i = 0; i <= 4; i++) {
      var p = top - (top - bot) * i / 4, yy = y(p);
      g.strokeStyle = 'rgba(148,163,184,.12)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(PADL, yy); g.lineTo(W - PADR, yy); g.stroke();
      g.fillStyle = 'rgba(148,163,184,.75)'; g.fillText(fmt(p), W - PADR + 8, yy);
    }
    // zona entry -> SL (merah) dan entry -> TP terjauh (hijau)
    var yE = y(entry), ySL = y(sl), tpLast = tps.length ? tps[tps.length - 1] : entry, yT = y(tpLast);
    g.fillStyle = COL.zoneRed; g.fillRect(PADL, Math.min(yE, ySL), plotW, Math.abs(ySL - yE));
    g.fillStyle = COL.zoneGreen; g.fillRect(PADL, Math.min(yE, yT), plotW, Math.abs(yT - yE));

    // garis
    function hline(yy, color, dash, width) {
      g.save(); g.strokeStyle = color; g.lineWidth = width; g.setLineDash(dash);
      g.beginPath(); g.moveTo(PADL, yy); g.lineTo(W - PADR, yy); g.stroke(); g.restore();
    }
    hline(ySL, COL.sl, [5, 4], 1.2);
    hline(yE, COL.entry, [], 1.8);
    if (tps[0] !== undefined) hline(y(tps[0]), COL.tp, [5, 4], 1.2);
    if (tps[1] !== undefined) hline(y(tps[1]), COL.tp, [5, 4], 1.2);
    if (tps[2] !== undefined) hline(y(tps[2]), COL.tp3, [5, 4], 1.2);

    // harga live (opsional)
    var pr = gv('prices'); var live = pr && s.key && pr[s.key] ? Number(pr[s.key].price) : NaN;
    if (Number.isFinite(live)) {
      g.save(); g.fillStyle = '#e2e8f0'; g.beginPath(); g.arc(W - PADR - 6, y(live), 3, 0, Math.PI * 2); g.fill(); g.restore();
    }

    // label kanan
    label(g, W - PADR + 2, yE, 'ENTRY ' + fmt(entry), COL.entry, PADR - 4);
    label(g, W - PADR + 2, ySL, 'SL ' + fmt(sl), COL.sl, PADR - 4);
    if (tps[0] !== undefined) label(g, W - PADR + 2, y(tps[0]), 'TP1 ' + fmt(tps[0]), COL.tp, PADR - 4);
    if (tps[1] !== undefined) label(g, W - PADR + 2, y(tps[1]), 'TP2 ' + fmt(tps[1]), COL.tp, PADR - 4);
    if (tps[2] !== undefined) label(g, W - PADR + 2, y(tps[2]), 'TP3 ' + fmt(tps[2]), COL.tp3, PADR - 4);

    // header
    var isBuy = String(s.signal).toUpperCase() === 'BUY';
    g.font = 'bold 10px ui-monospace,monospace'; g.fillStyle = isBuy ? '#38bdf8' : '#f87171'; g.textAlign = 'left';
    g.fillText((s.key || 'XAUUSD') + ' · ' + (isBuy ? 'BUY' : 'SELL') + ' · ' + (s.mode === 'LIMIT' ? 'LIMIT' : 'NOW'), PADL, 14);
    g.fillStyle = 'rgba(148,163,184,.8)'; g.font = '9px ui-monospace,monospace';
    g.fillText('VISUAL ENTRY / SL / TP', W - PADR + 8, 14);
  }
  function tick() {
    if (!isVision()) { if (host) host.style.display = 'none'; return; }
    var s = sigObj(); var ac = document.getElementById('activeCard');
    if (!s || !ac || ac.classList.contains('hidden')) { if (host) host.style.display = 'none'; return; }
    if (!ensureHost()) return;
    host.style.display = '';
    var pr = gv('prices'); var live = pr && s.key && pr[s.key] ? pr[s.key].price : '';
    var key = [s.signal, s.entry, s.sl, s.tp1, s.tp2, s.tp3, s.mode, s.key, live].join('|');
    if (key !== lastKey) { lastKey = key; draw(s); }
  }
  setInterval(tick, 1000);
  window.addEventListener('resize', function () { lastKey = ''; });
})();
