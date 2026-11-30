// charting-fix.js — Dedicated Module for Charting Tab & Live Map Chart Overlay
// Draws non-overlapping Entry/SL/TP1/TP2 lines on Live Map Chart & keeps Charting tab crisp
(function () {
  if (window.__SZ_CHARTING_MODULE_INIT__) return;
  window.__SZ_CHARTING_MODULE_INIT__ = true;

  function core() {
    return window.SignalZCore;
  }

  function drawLimitLinesOnLiveMap() {
    const c = core();
    const sigApi = window.SignalZSignals;
    if (!c || !sigApi) return;

    const chartPanel = document.getElementById('chartPanel');
    if (!chartPanel) return;
    const canvas = chartPanel.querySelector('canvas');
    if (!canvas || !canvas.width || !canvas.height) return;

    const currentPair = (document.getElementById('marketSelect')?.value || 'XAUUSD')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

    const activeSig = sigApi.getSelectedSignalForPair(currentPair);
    if (!activeSig || !c.isRealisticPrice(currentPair, activeSig.entry)) return;

    const livePx = c.getLivePriceForPair(currentPair);
    if (livePx && c.calcDistancePips(currentPair, livePx, activeSig.entry) > 500) return;

    const pts = [];
    if (livePx) pts.push(livePx);

    try {
      const cMap = (typeof candles !== 'undefined' && candles) ? candles : window.candles;
      if (cMap && cMap[currentPair] && Array.isArray(cMap[currentPair][1])) {
        cMap[currentPair][1].slice(-50).forEach((bar) => {
          const h = Number(bar.high ?? bar.h ?? bar.close ?? bar.c);
          const l = Number(bar.low ?? bar.l ?? bar.close ?? bar.c);
          if (Number.isFinite(h)) pts.push(h);
          if (Number.isFinite(l)) pts.push(l);
        });
      }
    } catch (e) {}

    const rawLevels = [
      { label: `ENTRY ${activeSig.side}`, val: activeSig.entry, color: '#38bdf8', dash: [] },
      { label: 'SL LIMIT', val: activeSig.sl, color: '#f87171', dash: [6, 4] },
      { label: 'TP 1', val: activeSig.tp1, color: '#34d399', dash: [5, 3] },
      { label: 'TP 2', val: activeSig.tp2, color: '#fbbf24', dash: [5, 3] }
    ].filter((lv) => Number.isFinite(lv.val) && lv.val > 0);

    if (!rawLevels.length) return;

    rawLevels.forEach((lv) => pts.push(lv.val));
    const minRaw = Math.min(...pts);
    const maxRaw = Math.max(...pts);
    const margin = (maxRaw - minRaw) * 0.15 || 1;
    const minP = minRaw - margin;
    const maxP = maxRaw + margin;
    const span = maxP - minP || 1;

    const dpr = window.devicePixelRatio || 1;
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    const padTop = 26;
    const padBot = 26;

    const sorted = rawLevels
      .map((lv) => {
        const rawY = padTop + (1 - (lv.val - minP) / span) * (H - padTop - padBot);
        return Object.assign({}, lv, {
          lineY: Math.max(padTop, Math.min(H - padBot, rawY)),
          boxY: Math.max(padTop, Math.min(H - padBot, rawY))
        });
      })
      .sort((a, b) => a.lineY - b.lineY);

    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].boxY - sorted[i - 1].boxY < 16) {
        sorted[i].boxY = Math.min(H - padBot, sorted[i - 1].boxY + 16);
      }
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = 'bold 8.5px ui-monospace, monospace';

    sorted.forEach((lv) => {
      ctx.save();
      ctx.strokeStyle = lv.color;
      ctx.lineWidth = 1.2;
      ctx.setLineDash(lv.dash);
      ctx.beginPath();
      ctx.moveTo(8, lv.lineY);
      ctx.lineTo(W - 8, lv.lineY);
      ctx.stroke();
      ctx.restore();

      const tag = `${lv.label}: ${lv.val}`;
      const tw = ctx.measureText(tag).width + 8;
      const th = 13;
      const bx = W - tw - 8;
      const by = Math.max(4, Math.min(H - th - 4, lv.boxY - th / 2));

      ctx.fillStyle = 'rgba(8, 11, 16, 0.94)';
      ctx.fillRect(bx, by, tw, th);
      ctx.strokeStyle = lv.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, tw, th);

      ctx.fillStyle = lv.color;
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + 4, by + th / 2);
    });

    ctx.restore();
  }

  function ensureChartTabRender() {
    const paneChart = document.getElementById('pane-chart');
    if (!paneChart || paneChart.classList.contains('hidden')) return;
    window.dispatchEvent(new Event('resize'));
  }

  window.addEventListener('sz:active-signal-changed', drawLimitLinesOnLiveMap);

  function bootCharting() {
    setInterval(drawLimitLinesOnLiveMap, 1000);
    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-tab="chart"], #nav-chart')) {
        setTimeout(ensureChartTabRender, 120);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootCharting);
  } else {
    bootCharting();
  }
})();
