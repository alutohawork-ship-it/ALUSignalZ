// live-map-smc-fix.js
// 1. Live Map Chart: hapus semua indikator, tambah jenis candle (Candle, Heikin Ashi, Hollow, Bar, Line, Area)
//    + Timeframe otomatis: Scalping = M1 (1m), Intraday = M5 (5m), Swing = H1 (1h)
// 2. SMC Map: geser bebas X/Y, pinch zoom 2 jari, scroll zoom, & drag skala harga seperti Chart-Z
// 3. Signal Badge & Card: harga tunggal disamakan dengan LIMIT / NOW tanpa range

(function () {
  'use strict';

  const LIVE_TYPE_KEY = 'alu_live_chart_type_v1';
  const VALID_TYPES = ['candle', 'heikin', 'hollow', 'bar', 'line', 'area'];
  const TYPE_LABELS = {
    candle: 'CANDLE',
    heikin: 'HEIKIN ASHI',
    hollow: 'HOLLOW',
    bar: 'BAR',
    line: 'LINE',
    area: 'AREA',
  };

  let currentLiveType = 'candle';
  try {
    const saved = localStorage.getItem(LIVE_TYPE_KEY);
    if (saved && VALID_TYPES.includes(saved)) currentLiveType = saved;
  } catch (e) {}

  function resolveLiveMapTf(t) {
    if (typeof window.getLiveMapTf === 'function') return window.getLiveMapTf(t);
    let style = (t && t.style) || (document.getElementById('tradingStyleSelect') && document.getElementById('tradingStyleSelect').value) || '';
    if (!style) {
      const actBtn = document.querySelector('#styleTabs button.bg-accentblue, #signalStyleBtns button.bg-sky-500\\/20');
      if (actBtn) style = actBtn.dataset.styleTab || actBtn.dataset.style || '';
    }
    if (/intraday/i.test(style)) return '5m';
    if (/swing/i.test(style)) return '1h';
    return '1m';
  }

  function formatLiveTimerLabel(iv, tfMs) {
    const tfLbl = iv === '5m' ? 'M5' : iv === '1h' ? 'H1' : 'M1';
    const secLeft = Math.max(0, Math.floor((tfMs - (Date.now() % tfMs)) / 1000));
    const mm = Math.floor(secLeft / 60), ss = secLeft % 60;
    return `${tfLbl}: ${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }

  function syncChartPanelTimerBadge() {
    const oldBadge = document.getElementById('aluLiveMapTimerBadge');
    if (oldBadge) oldBadge.remove();
    ['chartPanel', 'aluLiveBox'].forEach(id => {
      const cpEl = document.getElementById(id);
      if (!cpEl) return;
      cpEl.querySelectorAll('span, div, button').forEach(el => {
        if (el.id === 'tradeStatus' || el.children.length > 1) return;
        const txt = (el.textContent || '').trim();
        if (/^(M1|M5|M15|M30|H1|H4|D1):\s*\d{1,2}:\d{2}$/i.test(txt)) {
          el.style.setProperty('display', 'none', 'important');
        }
      });
    });
  }

  function candleCountdownText(iv) {
    const tfMin = (typeof TF_MIN !== 'undefined' && TF_MIN[iv])
      ? TF_MIN[iv]
      : (iv === '5m' ? 5 : iv === '15m' ? 15 : iv === '30m' ? 30 : iv === '1h' ? 60 : iv === '4h' ? 240 : iv === '1d' ? 1440 : 1);
    const msTf = tfMin * 60000;
    const secLeft = Math.max(0, Math.floor((msTf - (Date.now() % msTf)) / 1000));
    const two = v => (v < 10 ? '0' : '') + v;
    return (secLeft >= 3600 ? Math.floor(secLeft / 3600) + ':' : '') + two(Math.floor((secLeft % 3600) / 60)) + ':' + two(secLeft % 60);
  }

  // ── 1. LIVE MAP CHART (TANPA INDIKATOR + JENIS CANDLE) ──────────────────
  function ensureLiveTypeButtons() {
    const panel = document.getElementById('chartPanel');
    if (!panel) return;
    panel.querySelectorAll('[data-live-ind]').forEach(btn => btn.remove());

    const bar = document.getElementById('liveTypeBar') || panel.querySelector('[data-live-type]')?.parentElement;
    if (!bar) return;

    const existing = [...bar.querySelectorAll('[data-live-type]')].map(b => b.dataset.liveType);
    if (existing.join(',') !== VALID_TYPES.join(',')) {
      bar.id = 'liveTypeBar';
      bar.innerHTML = VALID_TYPES.map(tp =>
        `<button data-live-type="${tp}" onclick="setLiveType('${tp}')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">${TYPE_LABELS[tp]}</button>`
      ).join('');
    }
  }

  function toHeikinAshi(rows) {
    if (!Array.isArray(rows) || !rows.length) return [];
    const out = new Array(rows.length);
    let prevOpen = (rows[0].o + rows[0].c) / 2;
    let prevClose = (rows[0].o + rows[0].h + rows[0].l + rows[0].c) / 4;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const haClose = (r.o + r.h + r.l + r.c) / 4;
      const haOpen = i === 0 ? prevOpen : (prevOpen + prevClose) / 2;
      const haHigh = Math.max(r.h, haOpen, haClose);
      const haLow = Math.min(r.l, haOpen, haClose);
      out[i] = { t: r.t, o: haOpen, h: haHigh, l: haLow, c: haClose };
      prevOpen = haOpen;
      prevClose = haClose;
    }
    return out;
  }

  window.syncLiveBtns = function () {
    ensureLiveTypeButtons();
    document.querySelectorAll('[data-live-type]').forEach(el => {
      const on = el.dataset.liveType === currentLiveType;
      el.classList.toggle('bg-accentblue/30', on);
      el.classList.toggle('border-accentblue', on);
      el.classList.toggle('text-white', on);
      el.classList.toggle('text-gray-500', !on);
    });
  };

  window.setLiveType = function (tp) {
    currentLiveType = VALID_TYPES.includes(tp) ? tp : 'candle';
    try { localStorage.setItem(LIVE_TYPE_KEY, currentLiveType); } catch (e) {}
    window.syncLiveBtns();
    if (typeof drawChart === 'function') drawChart();
  };

  window.toggleLiveInd = function () {
    window.syncLiveBtns();
  };

  window.drawLiveMap = function (cvEl, ctx, t, k) {
    if (!ctx) return;
    window.syncLiveBtns();
    const d = typeof fitCv === 'function' ? fitCv(cvEl, ctx) : null;
    if (!d) return;
    const CW = d.w, CH = d.h;

    const iv = resolveLiveMapTf(t);
    window.__aluLiveMapTf = iv;
    const tfMin = (typeof TF_MIN !== 'undefined' && TF_MIN[iv]) ? TF_MIN[iv] : (iv === '5m' ? 5 : iv === '1h' ? 60 : 1);
    const tfMs = tfMin * 60000;
    syncChartPanelTimerBadge(iv, tfMs);

    const rawRows = typeof displayRows === 'function' ? displayRows(k, iv) : [];
    if (!rawRows.length && typeof fetchSeries === 'function') fetchSeries(k, iv);
    const preparedRows = currentLiveType === 'heikin' ? toHeikinAshi(rawRows) : rawRows;

    const live = (typeof prices !== 'undefined' && prices[k]) ? prices[k].price : null;
    const liveDir = (typeof prices !== 'undefined' && prices[k]) ? prices[k].dir : 0;
    const gut = typeof CHART_GUT !== 'undefined' ? CHART_GUT : 80;
    const plotL = 6, plotT = 20, plotB = CH - 14, plotR = CW - gut;
    const plotH = plotB - plotT;

    ctx.font = '8px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(148,163,184,.9)';
    const headerBase = typeof srcLabel === 'function' ? srcLabel(k, iv) : `${k} · ${iv}`;
    ctx.fillText(`${headerBase} · ${TYPE_LABELS[currentLiveType] || 'CANDLE'}`, plotL + 2, 3);

    if (!preparedRows.length && live == null) {
      ctx.font = 'bold 11px ui-monospace, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(typeof T === 'function' ? T('waitTick') : 'Menunggu data...', CW / 2, CH / 2);
      ctx.textAlign = 'left';
      return;
    }

    const rows = typeof liveViewRows === 'function' ? liveViewRows(preparedRows, t, tfMs) : preparedRows.slice(-60);
    const { vis, slot, xOfT } = layoutX(rows, plotL, plotR, tfMs);

    const showLv = !!t && t.status !== 'CLOSED';
    const pre = t && t.ocoId ? (t.signal === 'BUY' ? 'B ' : 'S ') : '';
    const L = showLv ? [
      { label: pre + 'ENTRY', main: true, v: t.entry, c: '#93c5fd', bg: 'rgba(147,197,253,.14)', dash: [] },
      ...((() => {
        const spV = (t && t.fill !== 'STOP' && t.src !== 'bot' && typeof calcSpreadEntryEdge === 'function') ? calcSpreadEntryEdge(t) : null;
        return Number.isFinite(spV) ? [{ label: pre + 'SPREAD', v: spV, c: '#facc15', bg: 'rgba(250,204,21,.14)', dash: [4, 4] }] : [];
      })()),
      { label: pre + slLabel(t), v: effSL(t), c: '#f87171', bg: 'rgba(248,113,113,.14)', dash: [4, 4], hit: t.result === 'SL' },
      { label: pre + 'TP1', v: t.tp1, c: '#34d399', bg: 'rgba(52,211,153,.14)', dash: [4, 4], hit: !!(t.hits && t.hits.tp1) },
      { label: pre + 'TP2', v: t.tp2, c: '#34d399', bg: 'rgba(52,211,153,.14)', dash: [4, 4], hit: !!(t.hits && t.hits.tp2) },
      { label: pre + 'TP3', v: t.tp3, c: '#38bdf8', bg: 'rgba(56,189,248,.14)', dash: [4, 4], hit: !!(t.hits && t.hits.tp3) },
    ].filter(l => Number.isFinite(l.v)) : [];

    let lo = Infinity, hi = -Infinity;
    vis.forEach(c => {
      if (c.h < lo) lo = c.h;
      if (c.h > hi) hi = c.h;
      if (c.l < lo) lo = c.l;
      if (c.l > hi) hi = c.l;
    });
    if (live != null) {
      if (live < lo) lo = live;
      if (live > hi) hi = live;
    }
    L.forEach(l => {
      if (l.v < lo) lo = l.v;
      if (l.v > hi) hi = l.v;
    });

    if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1; }
    if (!(hi - lo > 0)) {
      const dd = Math.abs(hi) * 0.001 || 1;
      lo -= dd;
      hi += dd;
    }
    const pad = (hi - lo) * 0.12;
    lo -= pad;
    hi += pad;
    const yOf = p => plotT + (1 - (p - lo) / (hi - lo)) * plotH;

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(148,163,184,.08)';
    for (let i = 1; i < 4; i++) {
      const y = plotT + plotH * i / 4;
      ctx.beginPath();
      ctx.moveTo(plotL, y);
      ctx.lineTo(plotR, y);
      ctx.stroke();
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(plotL, plotT, plotR - plotL, plotH);
    ctx.clip();

    if (currentLiveType === 'line' || currentLiveType === 'area') {
      if (vis.length) {
        if (currentLiveType === 'area' && vis.length >= 2) {
          const grad = ctx.createLinearGradient(0, plotT, 0, plotB);
          grad.addColorStop(0, 'rgba(56,189,248,.28)');
          grad.addColorStop(1, 'rgba(56,189,248,.01)');
          ctx.beginPath();
          vis.forEach((c, j) => {
            const x = xOfT(c.t), y = yOf(c.c);
            if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
          });
          ctx.lineTo(xOfT(vis[vis.length - 1].t), plotB);
          ctx.lineTo(xOfT(vis[0].t), plotB);
          ctx.closePath();
          ctx.fillStyle = grad;
          ctx.fill();
        }
        ctx.strokeStyle = currentLiveType === 'area' ? '#38bdf8' : '#93c5fd';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        vis.forEach((c, j) => {
          const x = xOfT(c.t), y = yOf(c.c);
          if (j) ctx.lineTo(x, y); else ctx.moveTo(x, y);
        });
        ctx.stroke();
      }
    } else if (currentLiveType === 'bar') {
      const tickW = Math.max(2, slot * 0.34);
      ctx.lineWidth = 1.25;
      for (const c of vis) {
        const x = xOfT(c.t);
        if (x < plotL - slot || x > plotR + slot) continue;
        const up = c.c >= c.o;
        const col = up ? '#34d399' : '#f87171';
        const yH = yOf(c.h), yL = yOf(c.l), yO = yOf(c.o), yC = yOf(c.c);
        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(x, yH);
        ctx.lineTo(x, yL);
        ctx.moveTo(x - tickW, yO);
        ctx.lineTo(x, yO);
        ctx.moveTo(x, yC);
        ctx.lineTo(x + tickW, yC);
        ctx.stroke();
      }
    } else {
      const bodyW = Math.max(1.8, slot * 0.62);
      const isHollow = currentLiveType === 'hollow';
      ctx.lineWidth = 1;
      for (const c of vis) {
        const x = xOfT(c.t);
        if (x < plotL - slot || x > plotR + slot) continue;
        const up = c.c >= c.o;
        const col = up ? '#34d399' : '#f87171';
        const yH = yOf(c.h), yL = yOf(c.l), yO = yOf(c.o), yC = yOf(c.c);
        const topY = Math.min(yO, yC);
        const bodyH = Math.max(1.2, Math.abs(yC - yO));

        ctx.strokeStyle = col;
        ctx.beginPath();
        ctx.moveTo(x, yH);
        ctx.lineTo(x, yL);
        ctx.stroke();

        if (isHollow && up) {
          ctx.fillStyle = '#0b0e14';
          ctx.fillRect(x - bodyW / 2, topY, bodyW, bodyH);
          ctx.strokeStyle = col;
          ctx.strokeRect(x - bodyW / 2, topY, bodyW, bodyH);
        } else {
          ctx.fillStyle = col;
          ctx.fillRect(x - bodyW / 2, topY, bodyW, bodyH);
        }
      }
    }

    ctx.restore();

    L.forEach(l => {
      const y = yOf(l.v);
      ctx.save();
      ctx.strokeStyle = l.c;
      ctx.globalAlpha = l.main ? 0.95 : 0.8;
      ctx.lineWidth = l.main ? 1.4 : 1;
      ctx.setLineDash(l.dash);
      const lx = (t && t.status !== 'CLOSED' && t.status !== 'PENDING' && t.filledAt)
        ? clampX(xOfT(Math.floor(t.filledAt / tfMs) * tfMs), plotL, plotR)
        : plotL;
      ctx.beginPath();
      ctx.moveTo(lx, y);
      ctx.lineTo(plotR, y);
      ctx.stroke();
      ctx.restore();
    });

    const czLm = (window.__aluChartZBridge && typeof window.__aluChartZBridge.getBidLineState === 'function')
      ? window.__aluChartZBridge.getBidLineState(k, iv)
      : null;
    const P_lm = (typeof prices !== 'undefined' && prices[k]) ? prices[k] : null;
    const bidLm = (czLm && czLm.bid > 0) ? czLm.bid : ((P_lm && P_lm.bid > 0) ? P_lm.bid : live);
    const cdLm = (czLm && czLm.countdown) ? czLm.countdown : candleCountdownText(iv);
    const lcLm = (czLm && czLm.color) ? czLm.color : (liveDir < 0 ? '#ef5350' : '#26a69a');
    if (bidLm != null) {
      const y = yOf(bidLm);
      const lc = lcLm;
      ctx.save();
      ctx.strokeStyle = lc;
      ctx.globalAlpha = 0.9;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(plotL, y);
      ctx.lineTo(plotR, y);
      ctx.stroke();
      ctx.restore();
    }

    const tags = L.map(l => ({ text: (l.hit ? '✓ ' : '') + l.label + ' ' + fmt(l.v), c: l.c, bg: l.bg, y: yOf(l.v) }));
    if (bidLm != null) {
      tags.push({
        text: fmt(bidLm),
        sub: cdLm,
        c: '#ffffff',
        bg: lcLm,
        border: lcLm,
        y: yOf(bidLm),
      });
    }
    tags.sort((a, b) => a.y - b.y);

    const GAP = 15, capT = plotT + 6, capB = plotB - 6;
    tags.forEach(g => { g.y = Math.max(capT, Math.min(capB, g.y)); });
    for (let i = 1; i < tags.length; i++) {
      if (tags[i].y < tags[i - 1].y + GAP) tags[i].y = tags[i - 1].y + GAP;
    }

    ctx.font = 'bold 8px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (const g of tags) {
      const x = plotR + 4, w = gut - 8, h = g.sub ? 26 : 14, y = g.y - h / 2;
      rr(ctx, x, y, w, h, 3);
      ctx.fillStyle = g.bg;
      ctx.fill();
      ctx.strokeStyle = g.border || g.c;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.fillStyle = g.c;
      if (g.sub) {
        ctx.textAlign = 'center';
        ctx.font = 'bold 8.5px ui-monospace, monospace';
        ctx.fillText(g.text, x + w / 2, g.y - 5);
        ctx.font = 'bold 7.5px ui-monospace, monospace';
        ctx.fillStyle = '#e0f2fe';
        ctx.fillText(g.sub, x + w / 2, g.y + 7);
        ctx.textAlign = 'left';
        ctx.font = 'bold 8px ui-monospace, monospace';
      } else {
        ctx.fillText(g.text, x + 4, g.y + 0.5);
      }
    }
  };

  // ── 2. SMC MAP INTERAKTIF (GESER X/Y + PINCH/WHEEL ZOOM SEPERTI CHART-Z) ──
  const smcView = {
    zoomX: 1,
    zoomY: 1,
    panX: 0,
    panY: 0,
    slot: 5,
    spanY: 10,
    plotH: 300,
    plotR: 260,
    raf: 0,
  };

  function scheduleSmcRedraw() {
    if (smcView.raf) return;
    smcView.raf = requestAnimationFrame(() => {
      smcView.raf = 0;
      if (typeof drawSMC === 'function') drawSMC();
    });
  }

  window.zoomSMC = function (dir) {
    if (typeof market !== 'undefined' && market === 'VISION') return;
    const factor = dir > 0 ? 1.25 : 0.8;
    smcView.zoomX = Math.max(0.35, Math.min(8, smcView.zoomX * factor));
    if (typeof renderSmcInfo === 'function') renderSmcInfo();
    scheduleSmcRedraw();
  };

  window.resetSMC = function () {
    if (typeof market !== 'undefined' && market === 'VISION') return;
    smcView.zoomX = 1;
    smcView.zoomY = 1;
    smcView.panX = 0;
    smcView.panY = 0;
    if (typeof renderSmcInfo === 'function') renderSmcInfo();
    scheduleSmcRedraw();
  };

  const origSetSmcTf = window.setSmcTf;
  window.setSmcTf = function (tf) {
    smcView.panX = 0;
    smcView.panY = 0;
    smcView.zoomY = 1;
    if (typeof origSetSmcTf === 'function') origSetSmcTf(tf);
    scheduleSmcRedraw();
  };

  function bindSmcGestures() {
    const canvas = document.getElementById('smcCanvas');
    if (!canvas || canvas.dataset.chartzBound === '1') return;
    canvas.dataset.chartzBound = '1';
    canvas.style.touchAction = 'none';

    let mode = null;
    let startX = 0, startY = 0;
    let startPanX = 0, startPanY = 0, startZoomY = 1, startZoomX = 1;
    let pinchDist0 = 0, pinchZoom0 = 1, pinchPanX0 = 0, pinchMidX0 = 0;
    let lastTapAt = 0;

    ['pointerdown', 'pointermove', 'pointerup', 'pointercancel'].forEach(evt => {
      canvas.addEventListener(evt, e => { e.stopImmediatePropagation(); }, true);
    });

    canvas.addEventListener('touchstart', e => {
      if (typeof market !== 'undefined' && market === 'VISION') return;
      if (e.touches.length === 2) {
        e.preventDefault();
        mode = 'pinch';
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        pinchDist0 = Math.max(10, Math.hypot(dx, dy));
        pinchZoom0 = smcView.zoomX;
        pinchPanX0 = smcView.panX;
        const rect = canvas.getBoundingClientRect();
        pinchMidX0 = ((e.touches[0].clientX + e.touches[1].clientX) / 2) - rect.left;
        return;
      }
      if (e.touches.length === 1) {
        const now = Date.now();
        if (now - lastTapAt < 280) {
          lastTapAt = 0;
          window.resetSMC();
          return;
        }
        lastTapAt = now;
        const rect = canvas.getBoundingClientRect();
        const lx = e.touches[0].clientX - rect.left;
        const ly = e.touches[0].clientY - rect.top;
        mode = lx > smcView.plotR ? 'axisY' : (ly > rect.height - 18 ? 'axisX' : 'pan');
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        startPanX = smcView.panX;
        startPanY = smcView.panY;
        startZoomY = smcView.zoomY;
        startZoomX = smcView.zoomX;
      }
    }, { passive: false });

    canvas.addEventListener('touchmove', e => {
      if (typeof market !== 'undefined' && market === 'VISION') return;
      if (mode === 'pinch' && e.touches.length === 2) {
        e.preventDefault();
        const dx = e.touches[0].clientX - e.touches[1].clientX;
        const dy = e.touches[0].clientY - e.touches[1].clientY;
        const dist = Math.max(10, Math.hypot(dx, dy));
        const ratio = dist / pinchDist0;
        const nextZoom = Math.max(0.35, Math.min(8, pinchZoom0 * ratio));
        const rightDist = Math.max(0, smcView.plotR - pinchMidX0);
        const candlesFromRight = rightDist / Math.max(1, smcView.slot);
        smcView.panX = Math.max(0, pinchPanX0 + candlesFromRight * (1 - pinchZoom0 / nextZoom));
        smcView.zoomX = nextZoom;
        scheduleSmcRedraw();
        return;
      }
      if (e.touches.length === 1 && (mode === 'pan' || mode === 'axisY' || mode === 'axisX')) {
        e.preventDefault();
        const dx = e.touches[0].clientX - startX;
        const dy = e.touches[0].clientY - startY;
        if (mode === 'axisX') {
          smcView.zoomX = Math.max(0.35, Math.min(8, startZoomX * Math.exp(dx / 140)));
        } else if (mode === 'axisY') {
          const scale = Math.exp(-dy / 140);
          smcView.zoomY = Math.max(0.3, Math.min(5, startZoomY * scale));
        } else {
          smcView.panX = startPanX + (dx / Math.max(1.5, smcView.slot));
          const pricePerPx = smcView.spanY / Math.max(40, smcView.plotH);
          smcView.panY = startPanY + (dy * pricePerPx);
        }
        scheduleSmcRedraw();
      }
    }, { passive: false });

    canvas.addEventListener('touchend', e => {
      if (e.touches.length === 0) mode = null;
    });

    let mouseMode = null;
    canvas.addEventListener('mousedown', e => {
      if (typeof market !== 'undefined' && market === 'VISION') return;
      const rect = canvas.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const ly = e.clientY - rect.top;
      mouseMode = lx > smcView.plotR ? 'axisY' : (ly > rect.height - 18 ? 'axisX' : 'pan');
      startX = e.clientX;
      startY = e.clientY;
      startPanX = smcView.panX;
      startPanY = smcView.panY;
      startZoomY = smcView.zoomY;
      startZoomX = smcView.zoomX;
    });

    window.addEventListener('mousemove', e => {
      if (!mouseMode) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (mouseMode === 'axisX') {
        smcView.zoomX = Math.max(0.35, Math.min(8, startZoomX * Math.exp(dx / 140)));
      } else if (mouseMode === 'axisY') {
        const scale = Math.exp(-dy / 140);
        smcView.zoomY = Math.max(0.3, Math.min(5, startZoomY * scale));
      } else {
        smcView.panX = startPanX + (dx / Math.max(1.5, smcView.slot));
        const pricePerPx = smcView.spanY / Math.max(40, smcView.plotH);
        smcView.panY = startPanY + (dy * pricePerPx);
      }
      scheduleSmcRedraw();
    });

    window.addEventListener('mouseup', () => { mouseMode = null; });

    canvas.addEventListener('wheel', e => {
      if (typeof market !== 'undefined' && market === 'VISION') return;
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const lx = e.clientX - rect.left;
      const factor = e.deltaY < 0 ? 1.15 : 0.87;
      if (lx > smcView.plotR) {
        smcView.zoomY = Math.max(0.3, Math.min(5, smcView.zoomY * factor));
      } else {
        const prevZ = smcView.zoomX;
        const nextZ = Math.max(0.35, Math.min(8, prevZ * factor));
        const rightDist = Math.max(0, smcView.plotR - lx);
        const candlesFromRight = rightDist / Math.max(1, smcView.slot);
        smcView.panX = Math.max(0, smcView.panX + candlesFromRight * (1 - prevZ / nextZ));
        smcView.zoomX = nextZ;
      }
      scheduleSmcRedraw();
    }, { passive: false });

    canvas.addEventListener('dblclick', () => window.resetSMC());
  }

  window.drawSMC = function () {
    const canvas = document.getElementById('smcCanvas');
    const ctx = canvas ? canvas.getContext('2d') : null;
    if (!ctx) return;
    bindSmcGestures();

    const d = typeof fitCv === 'function' ? fitCv(canvas, ctx) : null;
    if (!d || (typeof market !== 'undefined' && market === 'VISION')) return;
    const CW = d.w, CH = d.h;
    const k = market;
    const t = typeof activeTrade === 'function' ? activeTrade() : null;
    const styleSel = document.getElementById('tradingStyleSelect');
    const style = t ? t.style : (styleSel ? styleSel.value : 'Scalping');

    const iv = (typeof smcTfOverride !== 'undefined' && smcTfOverride) || (typeof SMC_TF_MAP !== 'undefined' && SMC_TF_MAP[style]) || '5m';
    const rows = typeof displayRows === 'function' ? displayRows(k, iv) : [];
    const live = (typeof prices !== 'undefined' && prices[k]) ? prices[k].price : null;
    const gut = typeof CHART_GUT !== 'undefined' ? CHART_GUT : 80;
    const padCh = typeof CH_PAD !== 'undefined' ? CH_PAD : 4;
    const plotL = 6, plotT = 18, plotB = CH - 14, plotR = CW - gut;
    const plotH = plotB - plotT;

    smcView.plotH = plotH;
    smcView.plotR = plotR;

    const isCustomView = Math.abs(smcView.zoomX - 1) > 0.02 || Math.abs(smcView.zoomY - 1) > 0.02 || Math.abs(smcView.panX) > 0.5 || Math.abs(smcView.panY) > 0;
    ctx.font = '8px ui-monospace, monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillStyle = 'rgba(148,163,184,.9)';
    const zoomTag = isCustomView ? ` · ${smcView.zoomX.toFixed(1)}x (geser/pinch · ↺ reset)` : '';
    ctx.fillText('SMC · ' + (typeof srcLabel === 'function' ? srcLabel(k, iv) : `${k} · ${iv}`) + zoomTag, plotL + 2, 3);

    const s = typeof getSmc === 'function' ? getSmc(k, iv) : { status: 'loading' };
    if (s.status !== 'ok') {
      ctx.font = 'bold 10px ui-monospace, monospace';
      ctx.fillStyle = '#94a3b8';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(s.err ? 'Candle belum tersedia: ' + s.err : `Memuat candle (${s.n || 0}/20)...`, CW / 2, CH / 2);
      ctx.textAlign = 'left';
      return;
    }

    const plotW = plotR - plotL;
    const baseN = Math.max(12, Math.floor(plotW / 5) - padCh);
    const nWant = Math.max(6, Math.floor(baseN / smcView.zoomX));
    const slot = plotW / (Math.max(nWant, 5) + padCh);
    smcView.slot = slot;

    const maxPan = Math.max(0, rows.length - Math.min(rows.length, nWant));
    smcView.panX = Math.max(0, Math.min(smcView.panX, maxPan));

    const startIdx = Math.max(0, rows.length - nWant - Math.floor(smcView.panX));
    const endIdx = Math.min(rows.length, startIdx + nWant);
    const vis = rows.slice(startIdx, endIdx);

    const t0 = vis.length ? vis[0].t : 0;
    const xOfT = timeToX(vis, plotL, slot);
    const ref = vis.length ? vis[vis.length - 1].c : (live != null ? live : 0);
    const near = p => ref > 0 && Math.abs(p - ref) / ref < 0.08;
    const inBand = (a, b) => ref > 0 && b >= ref * 0.92 && a <= ref * 1.08;

    const fvgs = (s.fvgs || []).filter(z => inBand(z.bottom, z.top));
    const obs = (s.obs || []).filter(z => inBand(z.bottom, z.top));
    const pools = (s.liq && s.liq.pools ? s.liq.pools : []).filter(p => near(p.p));
    // Indikator tambahan (sama dengan dasar analisa AI): support/resistance, sweep likuiditas
    const srLines = (s.liq && s.liq.sr ? s.liq.sr : []).filter(p => near(p.p));
    const sweepMarks = (s.liq && s.liq.sweeps ? s.liq.sweeps : []).filter(p => near(p.p));
    const ev = (s.ev || []).filter(e => near(e.p) && e.toT >= t0);
    const sess = (typeof sessionBoxes === 'function' ? sessionBoxes(rows, Date.now()) : []).filter(se => se.b > t0);

    let lo = Infinity, hi = -Infinity;
    const grow = v => { if (Number.isFinite(v)) { if (v < lo) lo = v; if (v > hi) hi = v; } };
    vis.forEach(c => { grow(c.h); grow(c.l); });
    if (live != null && smcView.panX < 3) grow(live);
    fvgs.concat(obs).forEach(z => { grow(z.bottom); grow(z.top); });
    pools.forEach(p => grow(p.p));
    srLines.forEach(p => grow(p.p));
    sweepMarks.forEach(p => grow(p.p));
    sess.forEach(se => { grow(se.hi); grow(se.lo); });
    if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = 0; hi = 1; }
    if (!(hi - lo > 0)) {
      const dd = Math.abs(hi) * 0.001 || 1;
      lo -= dd;
      hi += dd;
    }

    const baseSpan = (hi - lo) * 1.2;
    const mid = (hi + lo) / 2 + smcView.panY;
    const halfSpan = (baseSpan / 2) / smcView.zoomY;
    lo = mid - halfSpan;
    hi = mid + halfSpan;
    smcView.spanY = hi - lo;

    const yOf = p => plotT + (1 - (p - lo) / (hi - lo)) * plotH;

    ctx.lineWidth = 1;
    ctx.strokeStyle = 'rgba(148,163,184,.08)';
    ctx.font = '7.5px ui-monospace, monospace';
    ctx.fillStyle = 'rgba(148,163,184,.55)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    for (let i = 1; i < 4; i++) {
      const y = plotT + plotH * i / 4;
      const pv = hi - (hi - lo) * (i / 4);
      ctx.beginPath();
      ctx.moveTo(plotL, y);
      ctx.lineTo(plotR, y);
      ctx.stroke();
      ctx.fillText(fmt(pv), plotR + 8, y);
    }

    ctx.save();
    ctx.beginPath();
    ctx.rect(plotL, plotT, plotR - plotL, plotH);
    ctx.clip();

    sess.forEach(se => {
      const x0 = clampX(xOfT(se.a), plotL, plotR), x1 = clampX(xOfT(se.b), plotL, plotR);
      if (x1 <= x0) return;
      const yh = yOf(se.hi), yl = yOf(se.lo);
      ctx.save();
      ctx.fillStyle = `rgba(${se.col},.07)`;
      ctx.fillRect(x0, Math.min(yh, yl), x1 - x0, Math.abs(yl - yh));
      ctx.strokeStyle = `rgba(${se.col},.85)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, yh);
      ctx.lineTo(x1, yh);
      ctx.moveTo(x0, yl);
      ctx.lineTo(x1, yl);
      ctx.stroke();
      ctx.restore();
    });

    const drawZone = (z, label, rgb) => {
      const x0 = clampX(xOfT(z.t), plotL, plotR);
      if (plotR - x0 < 2) return;
      const y1 = yOf(z.top), y2 = yOf(z.bottom);
      const y = Math.min(y1, y2), h = Math.abs(y2 - y1);
      ctx.save();
      ctx.fillStyle = `rgba(${rgb},.18)`;
      ctx.fillRect(x0, y, plotR - x0, h);
      ctx.strokeStyle = `rgba(${rgb},.6)`;
      ctx.lineWidth = 1;
      ctx.strokeRect(x0, y, plotR - x0, h);
      ctx.font = 'bold 8px ui-monospace, monospace';
      ctx.fillStyle = `rgba(${rgb},1)`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
      ctx.fillText(label, x0 + 3, y + 2);
      ctx.restore();
    };
    fvgs.forEach(z => {
      const kl = z.kind === 'IFVG' ? 'IFVG' : 'FVG';
      drawZone(z, z.dir > 0 ? kl + ' ▲' : kl + ' ▼', z.dir > 0 ? '59,130,246' : '168,85,247');
    });
    obs.forEach(z => {
      const lbl = z.kind === 'BREAKER' ? (z.dir > 0 ? 'Breaker ▲' : 'Breaker ▼') : (z.dir > 0 ? 'Demand OB' : 'Supply OB');
      drawZone(z, lbl, z.dir > 0 ? '16,185,129' : '239,68,68');
    });

    // Support / Resistance (swing terakhir): garis solid tipis
    srLines.forEach(p => {
      const y = yOf(p.p);
      const isSup = !!p.support;
      const col = isSup ? '74,222,128' : '248,113,113';
      ctx.save();
      ctx.strokeStyle = `rgba(${col},.75)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(plotL, y);
      ctx.lineTo(plotR, y);
      ctx.stroke();
      ctx.font = 'bold 8px ui-monospace, monospace';
      ctx.fillStyle = `rgba(${col},1)`;
      ctx.textAlign = 'left';
      ctx.textBaseline = isSup ? 'top' : 'bottom';
      ctx.fillText((isSup ? 'SUP ' : 'RES ') + fmt(p.p), plotL + 4, y + (isSup ? 2 : -2));
      ctx.restore();
    });

    // Sweep likuiditas: tanda X di titik sweep, label BSL / SSL
    sweepMarks.forEach(p => {
      const x = xOfT(p.t);
      if (!(x >= plotL && x <= plotR)) return;
      const y = yOf(p.p);
      const isBsl = p.side === 'high';
      const col = isBsl ? '251,146,60' : '125,211,252';
      ctx.save();
      ctx.strokeStyle = `rgba(${col},1)`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4);
      ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4);
      ctx.stroke();
      ctx.font = 'bold 8px ui-monospace, monospace';
      ctx.fillStyle = `rgba(${col},1)`;
      ctx.textAlign = 'center';
      ctx.textBaseline = isBsl ? 'bottom' : 'top';
      ctx.fillText(isBsl ? 'SWEEP BSL' : 'SWEEP SSL', x, y + (isBsl ? -6 : 6));
      ctx.restore();
    });

    pools.forEach(p => {
      const y = yOf(p.p);
      ctx.save();
      ctx.strokeStyle = 'rgba(245,158,11,.85)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(plotL, y);
      ctx.lineTo(plotR, y);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.font = 'bold 8px ui-monospace, monospace';
      ctx.fillStyle = 'rgba(245,158,11,1)';
      ctx.textAlign = 'right';
      ctx.textBaseline = p.high ? 'bottom' : 'top';
      ctx.fillText(p.label, plotR - 4, y + (p.high ? -2 : 2));
      ctx.restore();
    });

    ev.forEach(e => {
      const x0 = clampX(xOfT(e.fromT), plotL, plotR), x1 = clampX(xOfT(e.toT), plotL, plotR), y = yOf(e.p);
      const col = e.dir > 0 ? '125,211,252' : '251,146,60';
      ctx.save();
      ctx.strokeStyle = `rgba(${col},.95)`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x0, y);
      ctx.lineTo(x1, y);
      ctx.stroke();
      ctx.font = 'bold 8px ui-monospace, monospace';
      ctx.fillStyle = `rgba(${col},1)`;
      ctx.textAlign = 'right';
      ctx.textBaseline = e.dir > 0 ? 'bottom' : 'top';
      ctx.fillText(`${e.type} ${e.dir > 0 ? '▲' : '▼'}`, x1, y + (e.dir > 0 ? -2 : 2));
      ctx.restore();
    });

    if (typeof smaSeries === 'function') {
      const smaArr = smaSeries(rows, 20);
      ctx.save();
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      let on = false, endPt = null;
      for (let j = 0; j < vis.length; j++) {
        const v = smaArr[startIdx + j];
        if (v == null) { on = false; continue; }
        const x = xOfT(vis[j].t), y = yOf(v);
        if (!on) { ctx.moveTo(x, y); on = true; } else ctx.lineTo(x, y);
        endPt = { x, y };
      }
      ctx.stroke();
      if (endPt) {
        ctx.font = 'bold 8px ui-monospace, monospace';
        ctx.fillStyle = '#facc15';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'bottom';
        ctx.fillText('SMA 20', plotR - 4, endPt.y - 3);
      }
      ctx.restore();
    }

    const bodyW = Math.max(1.5, slot * 0.62);
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.92;
    for (const c of vis) {
      const x = xOfT(c.t);
      const up = c.c >= c.o;
      const col = up ? '#34d399' : '#f87171';
      const yH = yOf(c.h), yL = yOf(c.l), yO = yOf(c.o), yC = yOf(c.c);
      ctx.strokeStyle = col;
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.moveTo(x, yH);
      ctx.lineTo(x, yL);
      ctx.stroke();
      ctx.fillRect(x - bodyW / 2, Math.min(yO, yC), bodyW, Math.max(1, Math.abs(yC - yO)));
    }
    ctx.globalAlpha = 1;

    const czSmc = (window.__aluChartZBridge && typeof window.__aluChartZBridge.getBidLineState === 'function')
      ? window.__aluChartZBridge.getBidLineState(k, iv)
      : null;
    const P_smc = (typeof prices !== 'undefined' && prices[k]) ? prices[k] : null;
    const bidSmc = (czSmc && czSmc.bid > 0) ? czSmc.bid : ((P_smc && P_smc.bid > 0) ? P_smc.bid : live);
    const liveDirS = czSmc ? czSmc.dir : (P_smc ? P_smc.dir : 0);
    const lcSmc = (czSmc && czSmc.color) ? czSmc.color : (liveDirS < 0 ? '#ef5350' : '#26a69a');
    const bgTagSmc = lcSmc;
    const cdSmc = (czSmc && czSmc.countdown) ? czSmc.countdown : candleCountdownText(iv);

    if (bidSmc != null) {
      const ly = yOf(bidSmc);
      ctx.save();
      ctx.strokeStyle = lcSmc;
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = 1.1;
      ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.moveTo(plotL, ly);
      ctx.lineTo(plotR, ly);
      ctx.stroke();
      ctx.restore();

      if (vis.length && smcView.panX < 1) {
        const hx = xOfT(vis[vis.length - 1].t);
        const pr = 3 + Math.sin(Date.now() / 150) * 1.5;
        ctx.save();
        ctx.beginPath();
        ctx.arc(hx, ly, pr + 2.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(41,98,255,.35)';
        ctx.fill();
        ctx.beginPath();
        ctx.arc(hx, ly, 3, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.shadowColor = '#2962ff';
        ctx.shadowBlur = 8;
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();

    if (bidSmc != null) {
      const ly = yOf(bidSmc);
      const ty = Math.max(plotT + 14, Math.min(plotB - 14, ly));
      ctx.save();
      rr(ctx, plotR + 2, ty - 13, gut - 4, 26, 4);
      ctx.fillStyle = bgTagSmc;
      ctx.fill();
      ctx.strokeStyle = lcSmc;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 8.5px ui-monospace, monospace';
      ctx.fillStyle = '#ffffff';
      ctx.fillText(fmt(bidSmc), plotR + gut / 2, ty - 5);
      ctx.font = 'bold 7.5px ui-monospace, monospace';
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(cdSmc, plotR + gut / 2, ty + 7);
      ctx.restore();

      ctx.save();
      ctx.font = 'bold 9px ui-monospace, monospace';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.fillStyle = lcSmc;
      ctx.fillText('BID ' + fmt(bidSmc) + ' · ' + cdSmc, plotR - 4, 3);
      ctx.restore();
    }
  };

  // ── 3. SIGNAL BADGE & CARD SINGLE PRICE (TANPA RANGE) ────────────────────
  function enforceSinglePriceUI() {
    const t = typeof activeTrade === 'function' ? activeTrade() : null;
    const cz = document.getElementById('cardZone');
    if (cz && t && Number.isFinite(Number(t.entry))) {
      const single = fmt(t.entry);
      if (cz.textContent !== single && !cz.textContent.includes('BUY ') && !cz.textContent.includes('SELL ')) {
        cz.textContent = single;
      }
    }

    const czn = document.getElementById('cardZoneNote');
    if (czn && /\d[\d,.]*\s*[-–—]\s*\d[\d,.]*/.test(czn.textContent)) {
      czn.textContent = czn.textContent.replace(/\s*\(?\d[\d,.]*\s*[-–—]\s*\d[\d,.]*\)?/g, '').trim();
    }

    if (t && Number.isFinite(Number(t.entry))) {
      const singleEntry = fmt(t.entry);
      const orderTag = t.mode === 'LIMIT' ? 'LIMIT' : 'NOW';
      document.querySelectorAll('[data-signal-badge], .signal-badge-price, #activeSignalBadge').forEach(el => {
        if (/\d[\d,.]*\s*[-–—]\s*\d[\d,.]*/.test(el.textContent)) {
          el.textContent = el.textContent.replace(/\d[\d,.]*\s*[-–—]\s*\d[\d,.]*/g, `${orderTag} ${singleEntry}`);
        }
      });
    }
  }

  const origTradeFlow = window.tradeFlow;
  if (typeof origTradeFlow === 'function') {
    window.tradeFlow = function (t) {
      if (t && t.status === 'PENDING' && t.key !== 'VISION') {
        const live = (typeof prices !== 'undefined' && prices[t.key]) ? prices[t.key].price : null;
        return {
          main: `${t.mode === 'LIMIT' ? 'LIMIT' : 'NOW'} ${fmt(t.entry)}`,
          sub: live != null ? 'live ' + fmt(live) : '',
          pips: 0,
        };
      }
      return origTradeFlow(t);
    };
  }

  const origRefreshCard = window.refreshCard;
  if (typeof origRefreshCard === 'function') {
    window.refreshCard = function () {
      origRefreshCard();
      enforceSinglePriceUI();
    };
  }

  let lastTickSec = -1;
  function dynamicClockLoop() {
    if (!document.hidden) {
      const sec = Math.floor(Date.now() / 1000);
      if (sec !== lastTickSec) {
        lastTickSec = sec;
        syncChartPanelTimerBadge();
        const sc = document.getElementById('smcCanvas');
        if (sc && sc.offsetParent !== null && typeof drawSMC === 'function') drawSMC();
        const pc = document.getElementById('priceChart');
        if (pc && pc.offsetParent !== null && typeof drawChart === 'function') drawChart();
      }
    }
    requestAnimationFrame(dynamicClockLoop);
  }

  function onChartZSync() {
    if (document.hidden) return;
    const sc = document.getElementById('smcCanvas');
    if (sc && sc.offsetParent !== null && typeof drawSMC === 'function') scheduleSmcRedraw();
    const pc = document.getElementById('priceChart');
    if (pc && pc.offsetParent !== null && typeof drawChart === 'function') drawChart();
  }
  window.addEventListener('alu:tick', onChartZSync);
  if (window.__aluChartZBridge && typeof window.__aluChartZBridge.subscribe === 'function') {
    window.__aluChartZBridge.subscribe(onChartZSync);
  }

  function init() {
    window.syncLiveBtns();
    syncChartPanelTimerBadge();
    bindSmcGestures();
    enforceSinglePriceUI();
    if (typeof drawChart === 'function') drawChart();
    if (typeof drawSMC === 'function') drawSMC();
    requestAnimationFrame(dynamicClockLoop);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
