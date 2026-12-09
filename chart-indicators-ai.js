// chart-indicators-ai.js — Create My Indicator (AI Agent + Image Upload + Pine Script Converter) & Custom Renderer
(function () {
  if (window.__CZ_MY_INDICATOR_INIT__) return;
  window.__CZ_MY_INDICATOR_INIT__ = true;

  const STORAGE_KEY = 'cz_my_indicators_v1';
  const VIP_STORAGE_KEY = 'cz_vip_indicators_v1';
  let previewIndicator = null;

  const VIP_SETTINGS_KEY = 'cz_vip_settings_v1';
  const VIP_DEFS = [
    { id: 'vip-lux-smc', name: 'Smart Money Concepts (BOS / CHoCH / OB)', vipType: 'lux_smc', isVip: true },
    { id: 'vip-msnr-cisd', name: 'MSNR + CISD + FVG + TDO 11:00', vipType: 'msnr_cisd', isVip: true },
    { id: 'vip-liq-idm', name: 'Liquidity & Inducements', vipType: 'liq_idm', isVip: true },
    { id: 'vip-aplus-snd', name: 'A+ Supply & Demand (Refined)', vipType: 'aplus_snd', isVip: true },
    { id: 'vip-alu-ribbon', name: 'Alu Algo Ribbon Strategy', vipType: 'alu_ribbon', isVip: true },
  ];

  const VIP_DEFAULTS = {
    'vip-lux-smc': {
      swingLen: 50, internalLen: 5,
      showSwingStruct: true, showIntStruct: true, showSwingOB: true, showIntOB: true, showPD: true,
      bullColor: '#089981', bearColor: '#f23645', obOpacity: 16, eqColor: '#fbbf24',
    },
    'vip-msnr-cisd': {
      pivotLen: 5, showMsnr: true, showCisd: true, showFvg: true, showTdo: true, tdoHour: 11,
      msnrHighColor: '#f87171', msnrLowColor: '#34d399', plusCisdColor: '#38bdf8', minusCisdColor: '#fb923c',
      fvgBullColor: '#38bdf8', fvgBearColor: '#f43f5e', fvgOpacity: 16, tdoColor: '#fde047',
    },
    'vip-liq-idm': {
      liqPivotLen: 5, grabPivotLen: 3, showBslSsl: true, showGrabs: true, showIdm: true,
      bslColor: '#fbbf24', sslColor: '#38bdf8', grabBullColor: '#34d399', grabBearColor: '#f87171', idmColor: '#c084fc',
    },
    'vip-aplus-snd': {
      atrLen: 14, dispMult: 3.0, minVol: 1.5, emaFilter: 200,
      minRR: 2.0, slAtrMult: 1.0, entryOffset: 0,
      hideMitigated: true, showDash: true, showLevels: true,
      demandColor: '#089981', supplyColor: '#f23645', zoneOpacity: 5, borderOpacity: 20,
      buySignalColor: '#089981', sellSignalColor: '#f23645', emaColor: '#787b86',
      entryColor: '#ffffff', tpColor: '#089981', slColor: '#f23645', lvlWidth: 2,
    },
    'vip-alu-ribbon': {
      showRibbon: true, autoRibbon: true, manualStart: 20, manualStep: 5,
      showSignal: true, rrRatio: 1.5, tpSteps: 7, swingLookback: 5,
      showMtfDash: true, bullColor: '#10b981', bearColor: '#ef4444',
      entryColor: '#38bdf8', slColor: '#ef4444', tpColor: '#10b981',
    },
  };

  function hexToRgba(hex, alpha01) {
    const h = String(hex || '#10b981').replace('#', '');
    if (h.length !== 6 && h.length !== 3) return `rgba(16,185,129,${alpha01})`;
    const full = h.length === 3 ? h.split('').map(c => c + c).join('') : h;
    const r = parseInt(full.slice(0, 2), 16);
    const g = parseInt(full.slice(2, 4), 16);
    const b = parseInt(full.slice(4, 6), 16);
    const a = Math.max(0, Math.min(1, Number(alpha01)));
    return `rgba(${r},${g},${b},${a})`;
  }

  function getVipCfg(vipId) {
    try {
      const all = JSON.parse(localStorage.getItem(VIP_SETTINGS_KEY) || '{}');
      return Object.assign({}, VIP_DEFAULTS[vipId] || {}, all[vipId] || {});
    } catch (e) {
      return Object.assign({}, VIP_DEFAULTS[vipId] || {});
    }
  }

  function saveVipCfg(vipId, cfg) {
    try {
      const all = JSON.parse(localStorage.getItem(VIP_SETTINGS_KEY) || '{}');
      all[vipId] = cfg;
      localStorage.setItem(VIP_SETTINGS_KEY, JSON.stringify(all));
    } catch (e) {}
    if (window.__aluChartTab && typeof window.__aluChartTab.redraw === 'function') {
      window.__aluChartTab.redraw();
    }
  }

  function loadVipActiveMap() {
    try {
      const o = JSON.parse(localStorage.getItem(VIP_STORAGE_KEY) || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch (e) { return {}; }
  }

  function syncVipCatalog() {
    const map = loadVipActiveMap();
    window.VIP_INDICATOR_CATALOG = VIP_DEFS.map(v => Object.assign({}, v, { active: !!map[v.id] }));
  }
  syncVipCatalog();

  window.__aluToggleVipIndicator = function (id) {
    if (!isTrialAllowed()) {
      alert('Akses Trial 10 Hari Habis. Upgrade ke VIP untuk memakai indikator VIP.');
      return;
    }
    const map = loadVipActiveMap();
    map[id] = !map[id];
    try { localStorage.setItem(VIP_STORAGE_KEY, JSON.stringify(map)); } catch (e) {}
    syncVipCatalog();
    if (window.__aluChartTab && typeof window.__aluChartTab.redraw === 'function') {
      window.__aluChartTab.redraw();
    }
  };
  let pendingDraft = null;
  let uploadedImageData = null;
  let activeModalTab = 'ai'; // 'ai' | 'pine' | 'folder'

  function getEmail() {
    try {
      return localStorage.getItem('alu_user_email') || '';
    } catch (e) {
      return '';
    }
  }

  function loadMyIndicators() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function saveMyIndicators(list) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (e) {}
    if (window.__aluChartTab && typeof window.__aluChartTab.redraw === 'function') {
      window.__aluChartTab.redraw();
    }
  }

  function isTrialAllowed() {
    if (typeof window.__aluIsChartVipAllowed === 'function') return window.__aluIsChartVipAllowed();
    return true;
  }

  function esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ---- Expose hooks for chart-tab-fix.js ----
  window.__aluGetMyIndicators = loadMyIndicators;

  window.__aluGetActiveCustomIndicators = function () {
    const active = loadMyIndicators().filter((x) => x.active);
    if (isTrialAllowed()) {
      syncVipCatalog();
      (window.VIP_INDICATOR_CATALOG || []).filter((v) => v.active).forEach((v) => active.push(v));
    }
    if (previewIndicator) active.push(previewIndicator);
    return active;
  };

  window.__aluToggleMyIndicator = function (id) {
    const list = loadMyIndicators();
    const item = list.find((x) => x.id === id);
    if (item) {
      item.active = !item.active;
      saveMyIndicators(list);
    }
  };

  window.__aluDeleteMyIndicator = function (id) {
    const list = loadMyIndicators().filter((x) => x.id !== id);
    saveMyIndicators(list);
  };

  // ---- Math Engine for Custom Indicator Spec ----
  function calcSMA(vals, p) {
    const n = Math.max(1, Math.round(p || 20));
    const out = new Array(vals.length).fill(null);
    let sum = 0;
    for (let i = 0; i < vals.length; i++) {
      sum += vals[i];
      if (i >= n) sum -= vals[i - n];
      if (i >= n - 1) out[i] = sum / n;
    }
    return out;
  }

  function calcEMA(vals, p) {
    const n = Math.max(1, Math.round(p || 20));
    const out = new Array(vals.length).fill(null);
    if (vals.length < n) return out;
    let sum = 0;
    for (let i = 0; i < n; i++) sum += vals[i];
    let prev = sum / n;
    out[n - 1] = prev;
    const k = 2 / (n + 1);
    for (let i = n; i < vals.length; i++) {
      prev = vals[i] * k + prev * (1 - k);
      out[i] = prev;
    }
    return out;
  }

  function calcWMA(vals, p) {
    const n = Math.max(1, Math.round(p || 20));
    const out = new Array(vals.length).fill(null);
    const den = (n * (n + 1)) / 2;
    for (let i = n - 1; i < vals.length; i++) {
      let s = 0;
      for (let j = 0; j < n; j++) s += vals[i - j] * (n - j);
      out[i] = s / den;
    }
    return out;
  }

  function calcRSI(closes, p) {
    const n = Math.max(2, Math.round(p || 14));
    const out = new Array(closes.length).fill(null);
    if (closes.length <= n) return out;
    let gSum = 0, lSum = 0;
    for (let i = 1; i <= n; i++) {
      const d = closes[i] - closes[i - 1];
      if (d >= 0) gSum += d;
      else lSum -= d;
    }
    let ag = gSum / n, al = lSum / n;
    out[n] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    for (let i = n + 1; i < closes.length; i++) {
      const d = closes[i] - closes[i - 1];
      ag = (ag * (n - 1) + (d > 0 ? d : 0)) / n;
      al = (al * (n - 1) + (d < 0 ? -d : 0)) / n;
      out[i] = al === 0 ? 100 : 100 - 100 / (1 + ag / al);
    }
    return out;
  }

  function calcStoch(bars, kp) {
    const n = Math.max(2, Math.round(kp || 14));
    const raw = new Array(bars.length).fill(50);
    for (let i = 0; i < bars.length; i++) {
      const s = Math.max(0, i - n + 1);
      let hh = -Infinity, ll = Infinity;
      for (let j = s; j <= i; j++) {
        if (bars[j].h > hh) hh = bars[j].h;
        if (bars[j].l < ll) ll = bars[j].l;
      }
      raw[i] = hh === ll ? 50 : ((bars[i].c - ll) / (hh - ll)) * 100;
    }
    const kLine = calcSMA(raw, 3);
    const dLine = calcSMA(kLine.map((v) => v ?? 50), 3);
    return { kLine, dLine };
  }

  function calcMACD(closes) {
    const f = calcEMA(closes, 12);
    const s = calcEMA(closes, 26);
    const m = closes.map((_, i) => (f[i] != null && s[i] != null ? f[i] - s[i] : null));
    const sig = calcEMA(m.map((v) => v ?? 0), 9);
    return { macdLine: m, sigLine: m.map((v, i) => (v != null ? sig[i] : null)) };
  }

  function computeLineSeries(bars, lineCfg) {
    const closes = bars.map((b) => b.c);
    const t = String(lineCfg.type || 'EMA').toUpperCase();
    const p = Number(lineCfg.period) || 20;
    const mult = Number(lineCfg.mult) || 2;

    if (t === 'SMA') return calcSMA(closes, p);
    if (t === 'WMA') return calcWMA(closes, p);
    if (t === 'EMA') return calcEMA(closes, p);
    if (t === 'VWAP') {
      let cpv = 0, cv = 0, lastD = -1;
      return bars.map((b) => {
        const d = Math.floor((b.t || 0) / 86400000);
        if (d !== lastD) { cpv = 0; cv = 0; lastD = d; }
        const tp = (b.h + b.l + b.c) / 3;
        const v = Math.max(1, b.v || 1);
        cpv += tp * v; cv += v;
        return cpv / cv;
      });
    }
    if (t === 'BB_BASIS' || t === 'BB_UPPER' || t === 'BB_LOWER') {
      const basis = calcSMA(closes, p);
      if (t === 'BB_BASIS') return basis;
      return basis.map((m, i) => {
        if (m == null) return null;
        let sq = 0;
        for (let j = 0; j < p; j++) { const d = closes[i - j] - m; sq += d * d; }
        const sd = Math.sqrt(sq / p);
        return t === 'BB_UPPER' ? m + mult * sd : m - mult * sd;
      });
    }
    if (t === 'DONCHIAN_HI' || t === 'DONCHIAN_LO') {
      return bars.map((_, i) => {
        if (i < p - 1) return null;
        let val = t === 'DONCHIAN_HI' ? -Infinity : Infinity;
        for (let j = i - p + 1; j <= i; j++) {
          val = t === 'DONCHIAN_HI' ? Math.max(val, bars[j].h) : Math.min(val, bars[j].l);
        }
        return val;
      });
    }
    if (t === 'RSI') return calcRSI(closes, p);
    if (t === 'STOCH_K') return calcStoch(bars, p).kLine;
    if (t === 'STOCH_D') return calcStoch(bars, p).dLine;
    if (t === 'MACD_LINE') return calcMACD(closes).macdLine;
    if (t === 'MACD_SIG') return calcMACD(closes).sigLine;
    if (t === 'MOM') return closes.map((c, i) => (i >= p ? c - closes[i - p] : null));
    if (t === 'ATR') {
      const tr = bars.map((b, i) => i === 0 ? b.h - b.l : Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c)));
      return calcEMA(tr, p);
    }
    return calcEMA(closes, p);
  }

  function applyDash(ctx, style) {
    if (style === 'dashed') ctx.setLineDash([6, 4]);
    else if (style === 'dotted') ctx.setLineDash([2, 3]);
    else ctx.setLineDash([]);
  }

  function drawSignals(ctx, bars, vr, seriesMap, signals, xFn, yFn, isSub) {
    if (!Array.isArray(signals) || !signals.length) return;
    for (const sig of signals) {
      const arrA = sig.a === 'close' ? bars.map((b) => b.c) : seriesMap[sig.a];
      const numB = Number(sig.b);
      const arrB = Number.isFinite(numB) && sig.b !== '' ? bars.map(() => numB) : (sig.b === 'close' ? bars.map((b) => b.c) : seriesMap[sig.b]);
      if (!arrA || !arrB) continue;

      for (let i = Math.max(1, vr.startIdx); i <= vr.endIdx; i++) {
        const a0 = arrA[i - 1], a1 = arrA[i];
        const b0 = arrB[i - 1], b1 = arrB[i];
        if (a0 == null || a1 == null || b0 == null || b1 == null) continue;
        let hit = false;
        if (sig.cond === 'CROSS_OVER') hit = a0 <= b0 && a1 > b1;
        else if (sig.cond === 'CROSS_UNDER') hit = a0 >= b0 && a1 < b1;
        else if (sig.cond === 'ABOVE') hit = a1 > b1 && a0 <= b0;
        else if (sig.cond === 'BELOW') hit = a1 < b1 && a0 >= b0;
        if (!hit) continue;

        const x = xFn(i);
        const y = isSub ? yFn(a1) : (sig.shape === 'up' ? yFn(bars[i].l) + 12 : yFn(bars[i].h) - 6);
        ctx.fillStyle = sig.color || (sig.shape === 'up' ? '#10b981' : '#ef4444');
        ctx.font = 'bold 8.5px monospace';
        ctx.fillText((sig.shape === 'up' ? '▲ ' : '▼ ') + (sig.label || ''), x - 12, y);
      }
    }
  }

  function vipAtr(bars, len) {
    if (bars.length < 2) return 0;
    let sum = 0, cnt = 0;
    const start = Math.max(1, bars.length - len);
    for (let i = start; i < bars.length; i++) {
      const tr = Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - bars[i - 1].c), Math.abs(bars[i].l - bars[i - 1].c));
      sum += tr; cnt++;
    }
    return cnt ? sum / cnt : 0;
  }

  function vipPivotHigh(bars, idx, l, r, key) {
    if (idx - l < 0 || idx + r >= bars.length) return null;
    const v = bars[idx][key];
    for (let j = idx - l; j <= idx + r; j++) {
      if (j !== idx && bars[j][key] >= v) return null;
    }
    return v;
  }

  function vipPivotLow(bars, idx, l, r, key) {
    if (idx - l < 0 || idx + r >= bars.length) return null;
    const v = bars[idx][key];
    for (let j = idx - l; j <= idx + r; j++) {
      if (j !== idx && bars[j][key] <= v) return null;
    }
    return v;
  }

  function renderVipIndicator(ctx, vipType, bars, vr, helpers) {
    const n = bars.length;
    if (n < 15) return;
    const { w, indexToX, priceToY, fmtPrice } = helpers;
    const atr200 = vipAtr(bars, Math.min(200, n - 1));

    if (vipType === 'lux_smc') {
      const pHigh = bars.map(c => (atr200 > 0 && (c.h - c.l) >= 2 * atr200) ? c.l : c.h);
      const pLow  = bars.map(c => (atr200 > 0 && (c.h - c.l) >= 2 * atr200) ? c.h : c.l);
      const runLux = (size) => {
        let leg = 0, trend = 0, lastHigh = null, lastLow = null;
        let trailHigh = -Infinity, trailLow = Infinity;
        const events = [], bullOBs = [], bearOBs = [];
        for (let i = size; i < n; i++) {
          const idx = i - size;
          let isH = true, isL = true;
          for (let j = i - size + 1; j <= i; j++) {
            if (bars[j].h >= bars[idx].h) isH = false;
            if (bars[j].l <= bars[idx].l) isL = false;
          }
          if (isH && leg !== 0) { leg = 0; lastHigh = { p: bars[idx].h, i: idx, crossed: false }; if (lastHigh.p > trailHigh) trailHigh = lastHigh.p; }
          if (isL && leg !== 1) { leg = 1; lastLow = { p: bars[idx].l, i: idx, crossed: false }; if (lastLow.p < trailLow) trailLow = lastLow.p; }
          const c = bars[i];
          if (c.h > trailHigh) trailHigh = c.h;
          if (c.l < trailLow) trailLow = c.l;
          if (lastHigh && !lastHigh.crossed && c.c > lastHigh.p) {
            lastHigh.crossed = true;
            const tag = trend === -1 ? 'CHoCH' : 'BOS';
            trend = 1;
            events.push({ type: tag, dir: 1, level: lastHigh.p, fromI: lastHigh.i, toI: i });
            let minIdx = lastHigh.i;
            for (let k = lastHigh.i; k <= i; k++) if (pLow[k] < pLow[minIdx]) minIdx = k;
            bullOBs.push({ lo: pLow[minIdx], hi: pHigh[minIdx], i: minIdx });
            trailHigh = c.h;
          }
          if (lastLow && !lastLow.crossed && c.c < lastLow.p) {
            lastLow.crossed = true;
            const tag = trend === 1 ? 'CHoCH' : 'BOS';
            trend = -1;
            events.push({ type: tag, dir: -1, level: lastLow.p, fromI: lastLow.i, toI: i });
            let maxIdx = lastLow.i;
            for (let k = lastLow.i; k <= i; k++) if (pHigh[k] > pHigh[maxIdx]) maxIdx = k;
            bearOBs.push({ lo: pLow[maxIdx], hi: pHigh[maxIdx], i: maxIdx });
            trailLow = c.l;
          }
        }
        const fBull = bullOBs.filter(ob => !bars.slice(ob.i + 1).some(r => r.l < ob.lo)).slice(-4);
        const fBear = bearOBs.filter(ob => !bars.slice(ob.i + 1).some(r => r.h > ob.hi)).slice(-4);
        return { events, fBull, fBear, trailHigh, trailLow };
      };
      const cfg = getVipCfg('vip-lux-smc');
      const bullCol = cfg.bullColor || '#089981';
      const bearCol = cfg.bearColor || '#f23645';
      const eqCol = cfg.eqColor || '#fbbf24';
      const obAlpha = Math.max(0.02, Math.min(0.8, (Number(cfg.obOpacity ?? 16)) / 100));
      const sw = runLux(Math.min(Number(cfg.swingLen) || 50, Math.max(10, Math.floor(n / 4))));
      const intl = runLux(Math.max(2, Number(cfg.internalLen) || 5));

      if (cfg.showPD !== false && Number.isFinite(sw.trailHigh) && Number.isFinite(sw.trailLow) && sw.trailHigh > sw.trailLow) {
        const yH = priceToY(sw.trailHigh), yL = priceToY(sw.trailLow), yEq = priceToY((sw.trailHigh + sw.trailLow) / 2);
        const x0 = Math.max(0, indexToX(Math.max(0, n - 80)));
        ctx.save();
        ctx.fillStyle = hexToRgba(bearCol, 0.06); ctx.fillRect(x0, yH, w - x0, Math.max(2, yEq - yH));
        ctx.fillStyle = hexToRgba(bullCol, 0.06); ctx.fillRect(x0, yEq, w - x0, Math.max(2, yL - yEq));
        ctx.strokeStyle = hexToRgba(eqCol, 0.65); ctx.setLineDash([5, 4]);
        ctx.beginPath(); ctx.moveTo(x0, yEq); ctx.lineTo(w, yEq); ctx.stroke();
        ctx.fillStyle = eqCol; ctx.font = 'bold 8px monospace'; ctx.fillText('EQ 50%', x0 + 4, yEq - 3);
        ctx.restore();
      }
      const drawOBs = (arr, isBull, prefix) => {
        const col = isBull ? bullCol : bearCol;
        arr.forEach(ob => {
          const x1 = indexToX(ob.i), y1 = priceToY(ob.hi), y2 = priceToY(ob.lo);
          if (x1 > w) return;
          ctx.save();
          ctx.fillStyle = hexToRgba(col, obAlpha);
          ctx.strokeStyle = hexToRgba(col, 0.7);
          ctx.fillRect(x1, y1, w - x1, Math.max(4, y2 - y1));
          ctx.strokeRect(x1, y1, w - x1, Math.max(4, y2 - y1));
          ctx.fillStyle = col;
          ctx.font = 'bold 8px monospace';
          ctx.fillText(prefix, Math.max(4, x1 + 4), y1 + 9);
          ctx.restore();
        });
      };
      if (cfg.showIntOB !== false) { drawOBs(intl.fBull, true, 'iOB+'); drawOBs(intl.fBear, false, 'iOB-'); }
      if (cfg.showSwingOB !== false) { drawOBs(sw.fBull, true, 'sOB+'); drawOBs(sw.fBear, false, 'sOB-'); }

      const evList = [
        ...(cfg.showIntStruct !== false ? intl.events.slice(-6) : []),
        ...(cfg.showSwingStruct !== false ? sw.events.slice(-4) : [])
      ];
      evList.forEach(ev => {
        const x1 = indexToX(ev.fromI), x2 = indexToX(ev.toI), y = priceToY(ev.level);
        if (x2 < 0 || x1 > w) return;
        const col = ev.dir === 1 ? bullCol : bearCol;
        ctx.save();
        ctx.strokeStyle = col;
        if (ev.type === 'BOS') ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = 'bold 8px monospace';
        ctx.fillText(ev.type, (x1 + x2) / 2 - 10, ev.dir === 1 ? y - 3 : y + 9);
        ctx.restore();
      });
    } else if (vipType === 'msnr_cisd') {
      const cfg = getVipCfg('vip-msnr-cisd');
      const pLen = Math.max(2, Number(cfg.pivotLen) || 5);
      const hiCol = cfg.msnrHighColor || '#f87171';
      const loCol = cfg.msnrLowColor || '#34d399';
      const pCisdCol = cfg.plusCisdColor || '#38bdf8';
      const mCisdCol = cfg.minusCisdColor || '#fb923c';
      const fvgBCol = cfg.fvgBullColor || '#38bdf8';
      const fvgSCol = cfg.fvgBearColor || '#f43f5e';
      const fvgAlpha = Math.max(0.02, Math.min(0.8, (Number(cfg.fvgOpacity ?? 16)) / 100));
      const tdoCol = cfg.tdoColor || '#fde047';

      let lastA = null, lastV = null;
      const mA = [], mV = [];
      if (cfg.showMsnr !== false) {
        for (let idx = pLen; idx < n - pLen; idx++) {
          const a = vipPivotHigh(bars, idx, pLen, pLen, 'c');
          if (a !== null) {
            const broken = bars.slice(idx + 1).some(r => r.c > a);
            const tag = lastA === null ? 'H' : (a > lastA ? 'HH' : 'LH');
            lastA = a;
            if (!broken) mA.push({ price: a, tag, i: idx });
          }
          const v = vipPivotLow(bars, idx, pLen, pLen, 'c');
          if (v !== null) {
            const broken = bars.slice(idx + 1).some(r => r.c < v);
            const tag = lastV === null ? 'L' : (v > lastV ? 'HL' : 'LL');
            lastV = v;
            if (!broken) mV.push({ price: v, tag, i: idx });
          }
        }
      }
      mA.slice(-4).forEach(m => {
        const x1 = indexToX(m.i), y = priceToY(m.price);
        ctx.save(); ctx.strokeStyle = hiCol; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = hiCol; ctx.font = 'bold 8px monospace'; ctx.fillText(`A:${m.tag}`, w - 42, y - 3); ctx.restore();
      });
      mV.slice(-4).forEach(m => {
        const x1 = indexToX(m.i), y = priceToY(m.price);
        ctx.save(); ctx.strokeStyle = loCol; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = loCol; ctx.font = 'bold 8px monospace'; ctx.fillText(`V:${m.tag}`, w - 42, y + 9); ctx.restore();
      });

      let curTop = 0, curBot = 0, isBullPB = false, isBearPB = false, potTop = null, potBot = null;
      let plusCisd = null, minusCisd = null;
      for (let i = 1; i < n; i++) {
        if (bars[i - 1].c > bars[i - 1].o && !isBearPB) { isBearPB = true; potTop = bars[i - 1].o; }
        if (bars[i - 1].c < bars[i - 1].o && !isBullPB) { isBullPB = true; potBot = bars[i - 1].o; }
        if (isBullPB && (bars[i].o < potBot || (bars[i].c < bars[i].o && bars[i].o > potBot))) potBot = bars[i].o;
        if (isBearPB && (bars[i].o > potTop || (bars[i].c > bars[i].o && bars[i].o < potTop))) potTop = bars[i].o;
        if (bars[i].l < curBot) { curBot = bars[i].l; if (isBearPB && potTop !== null) { isBearPB = false; plusCisd = { level: potTop, i, completed: false }; } }
        if (bars[i].h > curTop) { curTop = bars[i].h; if (isBullPB && potBot !== null) { isBullPB = false; minusCisd = { level: potBot, i, completed: false }; } }
        if (plusCisd && !plusCisd.completed && i > plusCisd.i && bars[i].c > plusCisd.level) plusCisd.completed = true;
        if (minusCisd && !minusCisd.completed && i > minusCisd.i && bars[i].c < minusCisd.level) minusCisd.completed = true;
      }
      if (cfg.showCisd !== false && plusCisd) {
        const x1 = indexToX(plusCisd.i), y = priceToY(plusCisd.level);
        ctx.save(); ctx.strokeStyle = pCisdCol; if (!plusCisd.completed) ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = pCisdCol; ctx.font = 'bold 8.5px monospace'; ctx.fillText('+CISD', x1 + 4, y - 3); ctx.restore();
      }
      if (cfg.showCisd !== false && minusCisd) {
        const x1 = indexToX(minusCisd.i), y = priceToY(minusCisd.level);
        ctx.save(); ctx.strokeStyle = mCisdCol; if (!minusCisd.completed) ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = mCisdCol; ctx.font = 'bold 8.5px monospace'; ctx.fillText('-CISD', x1 + 4, y + 9); ctx.restore();
      }

      const fvgs = [];
      for (let i = 2; i < n; i++) {
        if (bars[i].l > bars[i - 2].h && !bars.slice(i + 1).some(r => r.c < bars[i - 2].h)) {
          fvgs.push({ dir: 1, lo: bars[i - 2].h, hi: bars[i].l, i: i - 1 });
        }
        if (bars[i].h < bars[i - 2].l && !bars.slice(i + 1).some(r => r.c > bars[i - 2].l)) {
          fvgs.push({ dir: -1, lo: bars[i].h, hi: bars[i - 2].l, i: i - 1 });
        }
      }
      if (cfg.showFvg !== false) fvgs.slice(-6).forEach(f => {
        const x1 = indexToX(f.i), x2 = Math.min(w, x1 + 90), y1 = priceToY(f.hi), y2 = priceToY(f.lo);
        const fc = f.dir === 1 ? fvgBCol : fvgSCol;
        ctx.save();
        ctx.fillStyle = hexToRgba(fc, fvgAlpha);
        ctx.strokeStyle = hexToRgba(fc, 0.55);
        ctx.fillRect(x1, y1, x2 - x1, Math.max(3, y2 - y1));
        ctx.strokeRect(x1, y1, x2 - x1, Math.max(3, y2 - y1));
        ctx.restore();
      });

      if (cfg.showTdo !== false) {
        const WIB = 7 * 3600000;
        const th = Number(cfg.tdoHour ?? 11);
        for (let i = n - 1; i >= 0; i--) {
          const dt = new Date(bars[i].t + WIB);
          if (dt.getUTCHours() === th && dt.getUTCMinutes() === 0) {
            const x1 = indexToX(i), y = priceToY(bars[i].o);
            ctx.save(); ctx.strokeStyle = tdoCol; ctx.setLineDash([5, 3]);
            ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
            ctx.fillStyle = tdoCol; ctx.font = 'bold 8px monospace'; ctx.fillText(`TDO ${String(th).padStart(2, '0')}:00`, x1 + 4, y - 3); ctx.restore();
            break;
          }
        }
      }
    } else if (vipType === 'liq_idm') {
      const cfg = getVipCfg('vip-liq-idm');
      const lLen = Math.max(2, Number(cfg.liqPivotLen) || 5);
      const gLen = Math.max(2, Number(cfg.grabPivotLen) || 3);
      const bslCol = cfg.bslColor || '#fbbf24';
      const sslCol = cfg.sslColor || '#38bdf8';
      const gBullCol = cfg.grabBullColor || '#34d399';
      const gBearCol = cfg.grabBearColor || '#f87171';
      const idmCol = cfg.idmColor || '#c084fc';

      const bsls = [], ssls = [];
      if (cfg.showBslSsl !== false) {
        for (let idx = lLen; idx < n - lLen; idx++) {
          const bh = vipPivotHigh(bars, idx, lLen, lLen, 'h');
          if (bh !== null && !bars.slice(idx + 1).some(r => r.h > bh)) bsls.push({ p: bh, i: idx });
          const sl = vipPivotLow(bars, idx, lLen, lLen, 'l');
          if (sl !== null && !bars.slice(idx + 1).some(r => r.l < sl)) ssls.push({ p: sl, i: idx });
        }
      }
      bsls.slice(-4).forEach(b => {
        const x1 = indexToX(b.i), y = priceToY(b.p);
        ctx.save(); ctx.strokeStyle = bslCol; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = bslCol; ctx.font = 'bold 8px monospace'; ctx.fillText('BSL $$$', x1 + 4, y - 3); ctx.restore();
      });
      ssls.slice(-4).forEach(s => {
        const x1 = indexToX(s.i), y = priceToY(s.p);
        ctx.save(); ctx.strokeStyle = sslCol; ctx.setLineDash([4, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = sslCol; ctx.font = 'bold 8px monospace'; ctx.fillText('SSL $$$', x1 + 4, y + 9); ctx.restore();
      });

      if (cfg.showGrabs !== false) for (let idx = gLen; idx < n - gLen - 1; idx++) {
        const ph = vipPivotHigh(bars, idx, gLen, gLen, 'h');
        if (ph !== null) {
          for (let k = idx + 4; k < n; k++) {
            if (bars[k - 1].h >= ph) {
              if (k >= n - 25) {
                const isGrab = bars[k].c <= ph;
                const x = indexToX(k), y = priceToY(bars[k].h) - 6;
                ctx.save(); ctx.fillStyle = isGrab ? gBearCol : bslCol; ctx.font = 'bold 8px monospace';
                ctx.fillText(isGrab ? '$$$' : '$', x - 6, y); ctx.restore();
              }
              break;
            }
          }
        }
        const pl = vipPivotLow(bars, idx, gLen, gLen, 'l');
        if (pl !== null) {
          for (let k = idx + 4; k < n; k++) {
            if (bars[k - 1].l <= pl) {
              if (k >= n - 25) {
                const isGrab = bars[k].c >= pl;
                const x = indexToX(k), y = priceToY(bars[k].l) + 10;
                ctx.save(); ctx.fillStyle = isGrab ? gBullCol : sslCol; ctx.font = 'bold 8px monospace';
                ctx.fillText(isGrab ? '$$$' : '$', x - 6, y); ctx.restore();
              }
              break;
            }
          }
        }
      }

      if (cfg.showIdm !== false) {
        const p1H = [], p1L = [];
        for (let idx = 1; idx < n - 1; idx++) {
          const h1 = vipPivotHigh(bars, idx, 1, 1, 'h'); if (h1 !== null) p1H.push({ p: h1, i: idx });
          const l1 = vipPivotLow(bars, idx, 1, 1, 'l'); if (l1 !== null) p1L.push({ p: l1, i: idx });
        }
        const idmH = [...p1H].reverse().find(x => !bars.slice(x.i + 1).some(r => r.h >= x.p));
        const idmL = [...p1L].reverse().find(x => !bars.slice(x.i + 1).some(r => r.l <= x.p));
        [idmH && { ...idmH, lbl: 'IDM ↑' }, idmL && { ...idmL, lbl: 'IDM ↓' }].filter(Boolean).forEach(idm => {
          const x1 = indexToX(idm.i), y = priceToY(idm.p);
          ctx.save(); ctx.strokeStyle = idmCol; ctx.setLineDash([2, 3]);
          ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(Math.min(w, x1 + 80), y); ctx.stroke();
          ctx.fillStyle = idmCol; ctx.font = 'bold 8px monospace'; ctx.fillText(idm.lbl, x1 + 3, y - 3); ctx.restore();
        });
      }
    } else if (vipType === 'aplus_snd') {
      const cfg = getVipCfg('vip-aplus-snd');
      const atrLen = Math.max(1, Number(cfg.atrLen) || 14);
      const dispMult = Math.max(0.5, Number(cfg.dispMult) || 3.0);
      const minVol = Math.max(0.1, Number(cfg.minVol) || 1.5);
      const emaLen = Math.max(2, Number(cfg.emaFilter) || 200);
      const minRR = Math.max(0.5, Number(cfg.minRR) || 2.0);
      const slMult = Math.max(0, Number(cfg.slAtrMult ?? 1.0));
      const entryOff = Math.max(0, Math.min(100, Number(cfg.entryOffset) || 0)) / 100;

      const demCol = cfg.demandColor || '#089981';
      const supCol = cfg.supplyColor || '#f23645';
      const zAlpha = Math.max(0, Math.min(1, (Number(cfg.zoneOpacity ?? 5)) / 100));
      const bAlpha = Math.max(0, Math.min(1, (Number(cfg.borderOpacity ?? 20)) / 100));
      const buyCol = cfg.buySignalColor || '#089981';
      const sellCol = cfg.sellSignalColor || '#f23645';
      const emaCol = cfg.emaColor || '#787b86';
      const entCol = cfg.entryColor || '#ffffff';
      const tpCol = cfg.tpColor || '#089981';
      const slCol = cfg.slColor || '#f23645';
      const lWidth = Math.max(1, Math.min(5, Number(cfg.lvlWidth) || 2));

      const closes = bars.map(b => b.c);
      const ema200 = calcEMA(closes, Math.min(emaLen, Math.max(10, Math.floor(n * 0.85))));
      const vols = bars.map(b => Math.max(1, b.v || ((b.h - b.l) * 1000)));
      const volMa = calcSMA(vols, 20);
      const zones = [];
      const markers = [];
      let totalTrades = 0, wins = 0, losses = 0, lastTrade = null;

      for (let i = 1; i < n; i++) {
        const b = bars[i], prev = bars[i - 1];
        const tr = Math.max(b.h - b.l, Math.abs(b.h - prev.c), Math.abs(b.l - prev.c));
        const curAtr = i >= atrLen ? vipAtr(bars.slice(0, i + 1), atrLen) : tr;
        const body = Math.abs(b.c - b.o);
        const vRatio = volMa[i] ? vols[i] / volMa[i] : 1;
        if (curAtr > 0 && body > curAtr * dispMult && vRatio >= minVol) {
          zones.push({
            i: i - 1, top: prev.h, bot: prev.l, isSupply: b.c <= b.o,
            mitigated: false, touchCount: 0, endI: n - 1, vol: vols[i]
          });
        }
        for (let zIdx = zones.length - 1; zIdx >= 0; zIdx--) {
          const z = zones[zIdx];
          if (z.mitigated) continue;
          const breach = z.isSupply ? b.h > z.top : b.l < z.bot;
          const inZone = b.l <= z.top && b.h >= z.bot;
          if (breach) {
            z.mitigated = true; z.endI = i;
          } else if (inZone) {
            z.touchCount += 1;
            if (z.touchCount === 1 && ema200[i] != null) {
              const zh = z.top - z.bot;
              if (!z.isSupply && b.c > ema200[i]) {
                markers.push({ i, isLong: true, price: b.l });
                if (!lastTrade || !lastTrade.active) {
                  const entry = z.top - zh * entryOff, sl = z.bot - curAtr * slMult, tp = entry + (entry - sl) * minRR;
                  totalTrades++;
                  lastTrade = { entry, sl, tp, isLong: true, active: true, i };
                }
              } else if (z.isSupply && b.c < ema200[i]) {
                markers.push({ i, isLong: false, price: b.h });
                if (!lastTrade || !lastTrade.active) {
                  const entry = z.bot + zh * entryOff, sl = z.top + curAtr * slMult, tp = entry - (sl - entry) * minRR;
                  totalTrades++;
                  lastTrade = { entry, sl, tp, isLong: false, active: true, i };
                }
              }
            }
          }
        }
        if (lastTrade && lastTrade.active && i > lastTrade.i) {
          if (lastTrade.isLong) {
            if (b.h >= lastTrade.tp) { wins++; lastTrade.active = false; }
            else if (b.l <= lastTrade.sl) { losses++; lastTrade.active = false; }
          } else {
            if (b.l <= lastTrade.tp) { wins++; lastTrade.active = false; }
            else if (b.h >= lastTrade.sl) { losses++; lastTrade.active = false; }
          }
        }
      }

      ctx.save();
      ctx.strokeStyle = hexToRgba(emaCol, 0.7);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      let started = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (ema200[i] == null) continue;
        const x = indexToX(i), y = priceToY(ema200[i]);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();

      const fmtVol = (v) => v >= 1e6 ? (v / 1e6).toFixed(2) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : String(Math.round(v));
      zones.filter(z => cfg.hideMitigated === false || !z.mitigated).slice(-8).forEach(z => {
        const x1 = indexToX(z.i), y1 = priceToY(z.top), y2 = priceToY(z.bot);
        if (x1 > w) return;
        const col = z.isSupply ? supCol : demCol;
        ctx.save();
        ctx.fillStyle = z.mitigated ? 'rgba(148,163,184,0.06)' : hexToRgba(col, zAlpha);
        ctx.strokeStyle = z.mitigated ? 'rgba(148,163,184,0.18)' : hexToRgba(col, bAlpha);
        ctx.fillRect(x1, y1, w - x1, Math.max(4, y2 - y1));
        ctx.strokeRect(x1, y1, w - x1, Math.max(4, y2 - y1));
        if (!z.mitigated) {
          ctx.fillStyle = col;
          ctx.font = 'bold 7.5px monospace';
          ctx.fillText(`VOL: ${fmtVol(z.vol)}`, Math.max(4, x1 + 4), y1 + 8);
        }
        ctx.restore();
      });

      markers.slice(-10).forEach(m => {
        if (m.i < vr.startIdx || m.i > vr.endIdx) return;
        const x = indexToX(m.i), y = m.isLong ? priceToY(m.price) + 11 : priceToY(m.price) - 5;
        ctx.save();
        ctx.fillStyle = m.isLong ? buyCol : sellCol;
        ctx.font = 'bold 9px monospace';
        ctx.fillText(m.isLong ? '▲' : '▼', x - 4, y);
        ctx.restore();
      });

      if (cfg.showLevels !== false && lastTrade) {
        const xStart = Math.max(0, indexToX(lastTrade.i));
        const drawLvl = (px, col, lbl, dash) => {
          const y = priceToY(px);
          ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = lWidth;
          if (dash) ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(xStart, y); ctx.lineTo(w, y); ctx.stroke();
          ctx.fillStyle = col; ctx.font = 'bold 8px monospace'; ctx.fillText(`${lbl} ${fmtPrice(px)}`, xStart + 4, y - 3);
          ctx.restore();
        };
        drawLvl(lastTrade.entry, entCol, 'ENTRY', false);
        drawLvl(lastTrade.sl, slCol, 'SL', true);
        drawLvl(lastTrade.tp, tpCol, 'TP', true);
      }

      if (cfg.showDash !== false) {
        const wr = totalTrades > 0 ? ((wins / totalTrades) * 100).toFixed(1) : '0.0';
        ctx.save();
        ctx.fillStyle = 'rgba(15,23,42,0.86)';
        ctx.fillRect(w - 134, 8, 126, 28);
        ctx.strokeStyle = '#334155';
        ctx.strokeRect(w - 134, 8, 126, 28);
        ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 8px monospace';
        ctx.fillText(`A+ S&D: ${totalTrades} sig | ${wins}W-${losses}L`, w - 129, 19);
        ctx.fillStyle = Number(wr) >= 50 ? buyCol : sellCol;
        ctx.fillText(`WinRate: ${wr}%`, w - 129, 30);
        ctx.restore();
      }
    } else if (vipType === 'alu_ribbon') {
      const cfg = getVipCfg('vip-alu-ribbon');
      const bullCol = cfg.bullColor || '#10b981';
      const bearCol = cfg.bearColor || '#ef4444';
      const entCol = cfg.entryColor || '#38bdf8';
      const slCol = cfg.slColor || '#ef4444';
      const tpCol = cfg.tpColor || '#10b981';

      const closes = bars.map(b => b.c);
      const tfMsEst = n >= 2 ? Math.abs(bars[n - 1].t - bars[n - 2].t) : 900000;
      let startLen = Number(cfg.manualStart) || 20, stepLen = Number(cfg.manualStep) || 5;
      if (cfg.autoRibbon !== false) {
        if (tfMsEst <= 60000) { startLen = 9; stepLen = 3; }
        else if (tfMsEst <= 300000) { startLen = 12; stepLen = 4; }
        else if (tfMsEst <= 900000) { startLen = 20; stepLen = 5; }
        else if (tfMsEst <= 1800000) { startLen = 20; stepLen = 6; }
        else if (tfMsEst <= 3600000) { startLen = 25; stepLen = 5; }
        else if (tfMsEst <= 14400000) { startLen = 30; stepLen = 6; }
        else { startLen = 20; stepLen = 10; }
      }

      const emas = [];
      for (let k = 0; k < 8; k++) emas.push(calcEMA(closes, startLen + stepLen * k));

      const bullStack = new Array(n).fill(false);
      const bearStack = new Array(n).fill(false);
      for (let i = 0; i < n; i++) {
        let isB = true, isS = true;
        for (let k = 0; k < 7; k++) {
          if (emas[k][i] == null || emas[k + 1][i] == null) { isB = false; isS = false; break; }
          if (!(emas[k][i] > emas[k + 1][i])) isB = false;
          if (!(emas[k][i] < emas[k + 1][i])) isS = false;
        }
        bullStack[i] = isB;
        bearStack[i] = isS;
      }

      if (cfg.showRibbon !== false) for (let k = 0; k < 8; k++) {
        ctx.save();
        ctx.strokeStyle = k === 0 ? hexToRgba(bullCol, 0.8) : k === 7 ? hexToRgba(bearCol, 0.8) : 'rgba(148,163,184,0.45)';
        ctx.lineWidth = (k === 0 || k === 7) ? 1.5 : 0.9;
        ctx.beginPath();
        let started = false;
        for (let i = vr.startIdx; i <= vr.endIdx; i++) {
          const v = emas[k][i];
          if (v == null) continue;
          const x = indexToX(i), y = priceToY(v);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      }

      const swLb = Math.max(2, Number(cfg.swingLookback) || 5);
      const rrRat = Math.max(0.5, Number(cfg.rrRatio) || 1.5);
      const tpCnt = Math.max(1, Math.min(10, Number(cfg.tpSteps) || 7));
      let activeSig = null;
      if (cfg.showSignal !== false) for (let i = 1; i < n; i++) {
        const buy = !bullStack[i - 1] && bullStack[i];
        const sell = !bearStack[i - 1] && bearStack[i];
        if (buy || sell) {
          let swL = Infinity, swH = -Infinity;
          for (let j = Math.max(0, i - swLb + 1); j <= i; j++) { swL = Math.min(swL, bars[j].l); swH = Math.max(swH, bars[j].h); }
          const curAtr = vipAtr(bars.slice(0, i + 1), 14) || (bars[i].h - bars[i].l);
          const e1 = emas[0][i] ?? bars[i].c, e8 = emas[7][i] ?? bars[i].c;
          const entry = bars[i].c;
          const sl = buy ? (Math.min(swL, Math.min(e1, e8)) - curAtr * 0.2) : (Math.max(swH, Math.max(e1, e8)) + curAtr * 0.2);
          const risk = Math.abs(entry - sl);
          const tps = [];
          for (let s = 1; s <= tpCnt; s++) tps.push({ px: buy ? entry + risk * rrRat * s : entry - risk * rrRat * s, hit: false });
          activeSig = { dir: buy ? 1 : -1, i, entry, sl, tps };

          if (i >= vr.startIdx && i <= vr.endIdx) {
            const x = indexToX(i), y = buy ? priceToY(bars[i].l) + 12 : priceToY(bars[i].h) - 6;
            ctx.save();
            ctx.fillStyle = buy ? bullCol : bearCol;
            ctx.font = 'bold 8.5px monospace';
            ctx.fillText(buy ? '▲ BUY' : '▼ SELL', x - 12, y);
            ctx.restore();
          }
        } else if (activeSig) {
          activeSig.tps.forEach(t => {
            if (!t.hit && ((activeSig.dir === 1 && bars[i].h >= t.px) || (activeSig.dir === -1 && bars[i].l <= t.px))) t.hit = true;
          });
        }
      }

      if (activeSig) {
        const xStart = Math.max(0, indexToX(activeSig.i));
        const drawRLine = (px, col, txt, dash) => {
          const y = priceToY(px);
          ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 1.2;
          if (dash) ctx.setLineDash(dash);
          ctx.beginPath(); ctx.moveTo(xStart, y); ctx.lineTo(w, y); ctx.stroke();
          ctx.fillStyle = col; ctx.font = 'bold 7.5px monospace';
          ctx.fillText(txt, w - 76, y - 2);
          ctx.restore();
        };
        drawRLine(activeSig.entry, entCol, `Entry ${fmtPrice(activeSig.entry)}`, [4, 3]);
        drawRLine(activeSig.sl, slCol, `Stop ${fmtPrice(activeSig.sl)}`, null);
        activeSig.tps.forEach((tp, idx) => {
          drawRLine(tp.px, tpCol, `TP${idx + 1} ${fmtPrice(tp.px)}${tp.hit ? ' ✔' : ''}`, [2, 2]);
        });
      }

      if (cfg.showMtfDash !== false) {
        const ema20 = calcEMA(closes, 20);
        const ema55 = calcEMA(closes, 55);
        const lastC = closes[n - 1];
        const bullNow = (ema20[n - 1] ?? lastC) > (ema55[n - 1] ?? lastC);
        const pnl = activeSig ? (activeSig.dir === 1 ? lastC - activeSig.entry : activeSig.entry - lastC) : 0;
        const pnlSign = pnl > 0 ? '+' : '';
        ctx.save();
        ctx.fillStyle = 'rgba(15,23,42,0.88)';
        ctx.fillRect(w - 134, 8, 126, 40);
        ctx.strokeStyle = '#334155';
        ctx.strokeRect(w - 134, 8, 126, 40);
        ctx.fillStyle = '#e2e8f0'; ctx.font = 'bold 8px monospace';
        ctx.fillText(`Alu Ribbon (${startLen}/${stepLen})`, w - 129, 19);
        ctx.fillStyle = bullNow ? bullCol : bearCol;
        ctx.fillText(`EMA20/55: ${bullNow ? 'BULL' : 'BEAR'}`, w - 129, 30);
        ctx.fillStyle = pnl >= 0 ? bullCol : bearCol;
        ctx.fillText(`PnL: ${pnlSign}${fmtPrice(pnl)}`, w - 129, 41);
        ctx.restore();
      }
    }
  }

  window.__aluRenderCustomOverlays = function (ctx, bars, vr, helpers) {
    const items = window.__aluGetActiveCustomIndicators().filter((x) => !x.spec || x.spec.pane !== 'sub');
    if (!items.length) return;

    for (const item of items) {
      if (item.vipType) {
        renderVipIndicator(ctx, item.vipType, bars, vr, helpers);
        continue;
      }
      const spec = item.spec || {};
      const seriesMap = {};
      (spec.lines || []).forEach((ln) => {
        const series = computeLineSeries(bars, ln);
        seriesMap[ln.id] = series;
        ctx.save();
        ctx.strokeStyle = ln.color || '#a855f7';
        ctx.lineWidth = Number(ln.width) || 1.7;
        applyDash(ctx, ln.style);
        ctx.beginPath();
        let started = false;
        for (let i = vr.startIdx; i <= vr.endIdx; i++) {
          const v = series[i];
          if (v == null || !Number.isFinite(v)) continue;
          const x = helpers.indexToX(i);
          const y = helpers.priceToY(v);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();
      });
      drawSignals(ctx, bars, vr, seriesMap, spec.signals, helpers.indexToX, helpers.priceToY, false);
    }
  };

  window.__aluRenderCustomSubPane = function (ctx, item, topY, subH, w, vr, bars, helpers) {
    const spec = item.spec || {};
    const seriesMap = {};
    let minV = Infinity, maxV = -Infinity;
    (spec.lines || []).forEach((ln) => {
      const s = computeLineSeries(bars, ln);
      seriesMap[ln.id] = s;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (s[i] != null && Number.isFinite(s[i])) {
          if (s[i] < minV) minV = s[i];
          if (s[i] > maxV) maxV = s[i];
        }
      }
    });
    if (Array.isArray(spec.bands)) {
      spec.bands.forEach((b) => {
        if (Number.isFinite(Number(b))) {
          minV = Math.min(minV, Number(b));
          maxV = Math.max(maxV, Number(b));
        }
      });
    }
    if (!Number.isFinite(minV) || minV === maxV) { minV = 0; maxV = 100; }

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, topY, w, subH);
    ctx.clip();

    if (Array.isArray(spec.bands)) {
      spec.bands.forEach((b) => {
        const y = helpers.yVal(Number(b), minV, maxV);
        ctx.strokeStyle = 'rgba(148,163,184,0.35)';
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.moveTo(0, y); ctx.lineTo(w, y);
        ctx.stroke();
      });
      ctx.setLineDash([]);
    }

    (spec.lines || []).forEach((ln) => {
      const s = seriesMap[ln.id];
      ctx.strokeStyle = ln.color || '#a855f7';
      ctx.lineWidth = Number(ln.width) || 1.5;
      applyDash(ctx, ln.style);
      ctx.beginPath();
      let started = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        if (s[i] == null || !Number.isFinite(s[i])) continue;
        const x = helpers.indexToX(i);
        const y = helpers.yVal(s[i], minV, maxV);
        if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
      }
      ctx.stroke();
    });

    drawSignals(ctx, bars, vr, seriesMap, spec.signals, helpers.indexToX, (v) => helpers.yVal(v, minV, maxV), true);
    ctx.restore();

    ctx.fillStyle = (spec.lines && spec.lines[0] && spec.lines[0].color) || '#c084fc';
    ctx.font = 'bold 9px monospace';
    ctx.fillText(`✨ ${item.name}`, 6, topY + 11);
  };

  // ---- Image Compression for TradingView Screenshot Upload ----
  function compressUploadImage(file, maxSide = 1280, quality = 0.72) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onerror = () => reject(new Error('read'));
      fr.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('decode'));
        img.onload = () => {
          const sc = Math.min(1, maxSide / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * sc);
          c.height = Math.round(img.height * sc);
          const g = c.getContext('2d');
          g.fillStyle = '#000';
          g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', quality));
        };
        img.src = fr.result;
      };
      fr.readAsDataURL(file);
    });
  }

  // ---- Modal UI: Create My Indicator ----
  function ensureModal() {
    if (document.getElementById('czCreateMyIndModal')) return;
    const modal = document.createElement('div');
    modal.id = 'czCreateMyIndModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.88);backdrop-filter:blur(6px);display:none;align-items:flex-end;justify-content:center;padding:10px;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="width:100%;max-width:480px;max-height:90vh;overflow-y:auto;background:#0b0f17;border:1px solid #a855f7;border-radius:18px;padding:14px;color:#f8fafc;display:flex;flex-direction:column;gap:10px;box-shadow:0 20px 50px rgba(0,0,0,0.8);">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <div>
            <div style="font-size:13px;font-weight:900;color:#e9d5ff;">✨ CREATE MY INDICATOR</div>
            <div style="font-size:10px;color:#94a3b8;">AI Indicator Agent &amp; Pine Script Converter</div>
          </div>
          <button type="button" id="cz-cmi-close" style="background:#1e293b;color:#fff;border:none;border-radius:8px;padding:5px 10px;font-weight:800;cursor:pointer;">✕</button>
        </div>

        <div id="cz-cmi-lockbanner" style="display:none;padding:10px;border-radius:10px;background:rgba(239,68,68,0.14);border:1px solid rgba(239,68,68,0.45);color:#fca5a5;font-size:11px;line-height:1.45;">
          🔒 <b>Akses Trial 10 Hari Habis</b><br>Fitur Create My Indicator (AI &amp; Pine Script) hanya aktif 10 hari untuk akun Trial. Silakan upgrade ke VIP untuk membuka kembali.
        </div>

        <!-- Tabs -->
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:5px;background:#090d16;padding:4px;border-radius:10px;border:1px solid #1e293b;">
          <button type="button" data-cmi-tab="ai" style="padding:7px 4px;border-radius:7px;border:none;font-size:10.5px;font-weight:800;cursor:pointer;">🤖 AI + Gambar</button>
          <button type="button" data-cmi-tab="pine" style="padding:7px 4px;border-radius:7px;border:none;font-size:10.5px;font-weight:800;cursor:pointer;">📜 Pine Script</button>
          <button type="button" data-cmi-tab="folder" style="padding:7px 4px;border-radius:7px;border:none;font-size:10.5px;font-weight:800;cursor:pointer;">📁 My List (<span id="cz-cmi-count">0</span>)</button>
        </div>

        <!-- TAB 1: AI Chat + Upload Gambar -->
        <div id="cz-cmi-pane-ai" style="display:flex;flex-direction:column;gap:8px;">
          <label for="cz-cmi-imginput" style="position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;gap:6px;padding:9px;border-radius:10px;border:1px dashed #475569;background:#0f172a;color:#cbd5e1;font-size:11px;font-weight:700;cursor:pointer;">
            <span>📷 Upload Contoh Gambar TradingView (Opsional)</span>
            <input type="file" id="cz-cmi-imginput" accept="image/*,.jpg,.jpeg,.png,.webp" style="position:absolute;inset:0;width:100%;height:100%;opacity:0.001;cursor:pointer;">
          </label>
          <div id="cz-cmi-imgpreview" style="display:none;position:relative;border-radius:10px;overflow:hidden;border:1px solid #334155;background:#000;max-height:140px;">
            <img id="cz-cmi-imgtag" style="width:100%;max-height:140px;object-fit:contain;display:block;">
            <button type="button" id="cz-cmi-imgclear" style="position:absolute;top:5px;right:5px;background:#ef4444;color:#fff;border:none;border-radius:999px;width:22px;height:22px;font-weight:800;cursor:pointer;">✕</button>
          </div>
          <textarea id="cz-cmi-prompt" rows="3" placeholder="Jelaskan indikator yang ingin dibuat... Contoh: Buatkan indikator EMA 20 dan EMA 50 crossover dengan sinyal panah BUY/SELL" style="width:100%;box-sizing:border-box;padding:9px 11px;border-radius:10px;border:1px solid #334155;background:#090d16;color:#fff;font-size:11.5px;resize:none;outline:none;"></textarea>
          <button type="button" id="cz-cmi-genbtn" style="width:100%;padding:10px;border-radius:10px;border:none;background:linear-gradient(90deg,#a855f7,#38bdf8);color:#fff;font-size:12px;font-weight:900;cursor:pointer;">✨ Generate / Create Indicator</button>
        </div>

        <!-- TAB 2: Upload Pine Script TradingView -->
        <div id="cz-cmi-pane-pine" style="display:none;flex-direction:column;gap:8px;">
          <label for="cz-cmi-pinefile" style="position:relative;overflow:hidden;display:flex;align-items:center;justify-content:center;gap:6px;padding:8px;border-radius:10px;border:1px dashed #38bdf8;background:#0f172a;color:#7dd3fc;font-size:11px;font-weight:700;cursor:pointer;">
            <span>📄 Upload File Pine Script (.pine / .txt)</span>
            <input type="file" id="cz-cmi-pinefile" accept=".pine,.txt,text/plain" style="position:absolute;inset:0;width:100%;height:100%;opacity:0.001;cursor:pointer;">
          </label>
          <textarea id="cz-cmi-pineinput" rows="6" placeholder="Tempel (paste) kode Pine Script TradingView Anda di sini..." style="width:100%;box-sizing:border-box;padding:9px 11px;border-radius:10px;border:1px solid #334155;background:#090d16;color:#6ee7b7;font-family:monospace;font-size:10.5px;resize:vertical;outline:none;"></textarea>
          <button type="button" id="cz-cmi-pinebtn" style="width:100%;padding:10px;border-radius:10px;border:none;background:linear-gradient(90deg,#0284c7,#10b981);color:#fff;font-size:12px;font-weight:900;cursor:pointer;">⚡ Konversi &amp; Create Indicator</button>
        </div>

        <!-- TAB 3: Folder List My Indicator -->
        <div id="cz-cmi-pane-folder" style="display:none;flex-direction:column;gap:7px;">
          <div id="cz-cmi-folderlist" style="display:flex;flex-direction:column;gap:6px;"></div>
        </div>

        <!-- RESULT + CODE + PREVIEW + YA/TIDAK -->
        <div id="cz-cmi-result" style="display:none;flex-direction:column;gap:8px;background:#0f172a;border:1px solid #38bdf8;border-radius:12px;padding:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <strong id="cz-cmi-resname" style="font-size:12px;color:#38bdf8;"></strong>
            <span style="font-size:9px;padding:2px 6px;border-radius:999px;background:#10b981;color:#052e16;font-weight:800;">LIVE PREVIEW AKTIF</span>
          </div>
          <div id="cz-cmi-ressum" style="font-size:10.5px;color:#cbd5e1;line-height:1.4;"></div>
          <pre id="cz-cmi-rescode" style="margin:0;padding:8px;border-radius:8px;background:#090d16;border:1px solid #1e293b;color:#6ee7b7;font-size:9.5px;max-height:130px;overflow:auto;white-space:pre-wrap;"></pre>

          <div style="border-top:1px solid #1e293b;padding-top:8px;display:flex;flex-direction:column;gap:6px;">
            <div style="text-align:center;font-size:11px;font-weight:800;color:#fde047;">Apakah hasil indikator sudah sesuai?</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
              <button type="button" id="cz-cmi-yes" style="padding:8px;border-radius:8px;border:none;background:#10b981;color:#052e16;font-size:11px;font-weight:900;cursor:pointer;">✓ Ya, Simpan ke My Indicator</button>
              <button type="button" id="cz-cmi-no" style="padding:8px;border-radius:8px;border:1px solid #ef4444;background:rgba(239,68,68,0.15);color:#fca5a5;font-size:11px;font-weight:800;cursor:pointer;">✕ Tidak, Sesuaikan</button>
            </div>
          </div>

          <div id="cz-cmi-revbox" style="display:none;flex-direction:column;gap:6px;border-top:1px solid #334155;padding-top:8px;">
            <textarea id="cz-cmi-revinput" rows="2" placeholder="Tuliskan penyesuaian yang diinginkan..." style="width:100%;box-sizing:border-box;padding:8px;border-radius:8px;border:1px solid #f59e0b;background:#090d16;color:#fff;font-size:11px;outline:none;"></textarea>
            <button type="button" id="cz-cmi-revbtn" style="padding:8px;border-radius:8px;border:none;background:#f59e0b;color:#090d16;font-size:11px;font-weight:900;cursor:pointer;">🔄 Kirim Penyesuaian</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.onclick = (e) => { if (e.target === modal) closeModal(); };
    modal.querySelector('#cz-cmi-close').onclick = closeModal;
    modal.querySelectorAll('[data-cmi-tab]').forEach((b) => {
      b.onclick = () => switchModalTab(b.dataset.cmiTab);
    });

    const imgInput = modal.querySelector('#cz-cmi-imginput');
    imgInput.onchange = async (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      try {
        uploadedImageData = await compressUploadImage(f);
        modal.querySelector('#cz-cmi-imgtag').src = uploadedImageData;
        modal.querySelector('#cz-cmi-imgpreview').style.display = 'block';
      } catch (err) {
        alert('Gagal membaca gambar.');
      } finally {
        e.target.value = '';
      }
    };

    modal.querySelector('#cz-cmi-imgclear').onclick = () => {
      uploadedImageData = null;
      modal.querySelector('#cz-cmi-imgpreview').style.display = 'none';
    };

    const pineFile = modal.querySelector('#cz-cmi-pinefile');
    pineFile.onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const fr = new FileReader();
      fr.onload = () => { modal.querySelector('#cz-cmi-pineinput').value = String(fr.result || ''); };
      fr.readAsText(f);
      e.target.value = '';
    };

    modal.querySelector('#cz-cmi-genbtn').onclick = () => runCreateRequest('generate');
    modal.querySelector('#cz-cmi-pinebtn').onclick = () => runCreateRequest('convert_pine');
    modal.querySelector('#cz-cmi-no').onclick = () => {
      modal.querySelector('#cz-cmi-revbox').style.display = 'flex';
      modal.querySelector('#cz-cmi-revinput').focus();
    };
    modal.querySelector('#cz-cmi-revbtn').onclick = () => runCreateRequest(activeModalTab === 'pine' ? 'convert_pine' : 'generate', true);
    modal.querySelector('#cz-cmi-yes').onclick = savePendingToMyIndicators;
  }

  function closeModal() {
    const modal = document.getElementById('czCreateMyIndModal');
    if (modal) modal.style.display = 'none';
    previewIndicator = null;
    if (window.__aluChartTab && typeof window.__aluChartTab.redraw === 'function') {
      window.__aluChartTab.redraw();
    }
  }

  function switchModalTab(tab) {
    activeModalTab = tab;
    const modal = document.getElementById('czCreateMyIndModal');
    if (!modal) return;
    modal.querySelectorAll('[data-cmi-tab]').forEach((b) => {
      const act = b.dataset.cmiTab === tab;
      b.style.background = act ? '#a855f7' : 'transparent';
      b.style.color = act ? '#ffffff' : '#94a3b8';
    });
    modal.querySelector('#cz-cmi-pane-ai').style.display = tab === 'ai' ? 'flex' : 'none';
    modal.querySelector('#cz-cmi-pane-pine').style.display = tab === 'pine' ? 'flex' : 'none';
    modal.querySelector('#cz-cmi-pane-folder').style.display = tab === 'folder' ? 'flex' : 'none';
    if (tab === 'folder') renderFolderList();
  }

  function renderFolderList() {
    const modal = document.getElementById('czCreateMyIndModal');
    if (!modal) return;
    const list = loadMyIndicators();
    modal.querySelector('#cz-cmi-count').textContent = String(list.length);
    const box = modal.querySelector('#cz-cmi-folderlist');
    if (!list.length) {
      box.innerHTML = '<div style="padding:18px;text-align:center;color:#64748b;font-size:11px;">Belum ada indikator di folder My Indicator.</div>';
      return;
    }
    box.innerHTML = list.map((item) => `
      <div style="background:#0f172a;border:1px solid ${item.active ? '#a855f7' : '#1e293b'};border-radius:10px;padding:9px;display:flex;flex-direction:column;gap:5px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:11.5px;color:#e9d5ff;">✨ ${esc(item.name)}</strong>
          <div style="display:flex;gap:4px;">
            <button type="button" data-f-tog="${esc(item.id)}" style="padding:3px 8px;border-radius:6px;border:none;background:${item.active ? '#10b981' : '#1e293b'};color:${item.active ? '#052e16' : '#cbd5e1'};font-size:10px;font-weight:800;cursor:pointer;">${item.active ? 'AKTIF' : 'PASANG'}</button>
            <button type="button" data-f-del="${esc(item.id)}" style="padding:3px 7px;border-radius:6px;border:none;background:#450a0a;color:#fca5a5;font-size:10px;font-weight:700;cursor:pointer;">✕</button>
          </div>
        </div>
        <div style="font-size:10px;color:#94a3b8;">${esc(item.summary || '')}</div>
      </div>
    `).join('');

    box.querySelectorAll('[data-f-tog]').forEach((b) => {
      b.onclick = () => { window.__aluToggleMyIndicator(b.dataset.fTog); renderFolderList(); };
    });
    box.querySelectorAll('[data-f-del]').forEach((b) => {
      b.onclick = () => { window.__aluDeleteMyIndicator(b.dataset.fDel); renderFolderList(); };
    });
  }

  async function runCreateRequest(mode, isRevision = false) {
    if (!isTrialAllowed()) {
      alert('Masa trial 10 hari untuk Create My Indicator sudah habis.');
      return;
    }
    const modal = document.getElementById('czCreateMyIndModal');
    const email = getEmail();
    const prompt = (modal.querySelector('#cz-cmi-prompt').value || '').trim();
    const pineCode = (modal.querySelector('#cz-cmi-pineinput').value || '').trim();
    const revision = isRevision ? (modal.querySelector('#cz-cmi-revinput').value || '').trim() : '';

    if (mode === 'convert_pine' && !pineCode) return alert('Masukkan atau upload kode Pine Script terlebih dahulu.');
    if (mode === 'generate' && !prompt && !uploadedImageData && !revision) return alert('Isi chat permintaan atau upload gambar contoh terlebih dahulu.');

    const btn = modal.querySelector(isRevision ? '#cz-cmi-revbtn' : (mode === 'convert_pine' ? '#cz-cmi-pinebtn' : '#cz-cmi-genbtn'));
    const origText = btn.textContent;
    btn.textContent = '⏳ Memproses Indikator...';
    btn.disabled = true;

    try {
      const resp = await fetch('/api/chart-indicator-ai', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email,
          value: email,
          mode,
          prompt,
          pineCode,
          image: uploadedImageData,
          revision,
          prevSpec: isRevision && pendingDraft ? pendingDraft.spec : null,
        }),
      });
      const json = await resp.json();
      if (!json || !json.ok || !json.data) {
        alert((json && json.msg) || 'Gagal memproses indikator.');
        return;
      }

      pendingDraft = json.data;
      previewIndicator = {
        id: 'preview-tmp',
        name: pendingDraft.name || 'Preview Indicator',
        spec: pendingDraft.spec,
        active: true,
      };
      if (window.__aluChartTab && typeof window.__aluChartTab.redraw === 'function') {
        window.__aluChartTab.redraw();
      }

      modal.querySelector('#cz-cmi-resname').textContent = pendingDraft.name || 'Custom Indicator';
      modal.querySelector('#cz-cmi-ressum').textContent = pendingDraft.summary || '';
      modal.querySelector('#cz-cmi-rescode').textContent = pendingDraft.pineCode || JSON.stringify(pendingDraft.spec, null, 2);
      modal.querySelector('#cz-cmi-result').style.display = 'flex';
      modal.querySelector('#cz-cmi-revbox').style.display = 'none';
      if (isRevision) modal.querySelector('#cz-cmi-revinput').value = '';
    } catch (e) {
      alert('Terjadi gangguan koneksi ke server AI.');
    } finally {
      btn.textContent = origText;
      btn.disabled = false;
    }
  }

  function savePendingToMyIndicators() {
    if (!pendingDraft) return;
    const list = loadMyIndicators();
    list.unshift({
      id: 'myind-' + Date.now(),
      name: pendingDraft.name || 'My Indicator',
      summary: pendingDraft.summary || '',
      pineCode: pendingDraft.pineCode || '',
      spec: pendingDraft.spec,
      active: true,
      createdAt: Date.now(),
    });
    previewIndicator = null;
    pendingDraft = null;
    saveMyIndicators(list);
    const modal = document.getElementById('czCreateMyIndModal');
    if (modal) {
      modal.querySelector('#cz-cmi-result').style.display = 'none';
      modal.querySelector('#cz-cmi-prompt').value = '';
      modal.querySelector('#cz-cmi-pineinput').value = '';
      uploadedImageData = null;
      modal.querySelector('#cz-cmi-imgpreview').style.display = 'none';
    }
    switchModalTab('folder');
  }

  window.__aluOpenCreateIndicatorModal = function (tab = 'ai') {
    ensureModal();
    const modal = document.getElementById('czCreateMyIndModal');
    const allowed = isTrialAllowed();
    modal.querySelector('#cz-cmi-lockbanner').style.display = allowed ? 'none' : 'block';
    modal.querySelector('#cz-cmi-genbtn').disabled = !allowed;
    modal.querySelector('#cz-cmi-pinebtn').disabled = !allowed;
    modal.querySelector('#cz-cmi-count').textContent = String(loadMyIndicators().length);
    modal.style.display = 'flex';
    switchModalTab(tab);
  };

  window.__aluOpenVipSettingsModal = function (vipId) {
    const def = VIP_DEFS.find(v => v.id === vipId);
    if (!def) return;
    const cfg = getVipCfg(vipId);

    let modal = document.getElementById('czVipSettingsModal');
    if (modal) modal.remove();

    const groupHeader = (title) =>
      `<div style="font-size:10px;font-weight:900;letter-spacing:0.6px;text-transform:uppercase;color:#fbbf24;padding:6px 2px 2px;border-bottom:1px solid #1e293b;margin-top:2px;">${title}</div>`;

    const numInput = (k, label, val, step = '1', min = '0', max = '999') =>
      `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;background:#090d16;border:1px solid #1e293b;border-radius:8px;">
        <span style="font-size:11px;color:#cbd5e1;">${label}</span>
        <input type="number" data-vcfg="${k}" value="${val}" step="${step}" min="${min}" max="${max}" style="width:74px;padding:4px 6px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#fff;font-family:monospace;font-size:11px;text-align:right;">
      </div>`;

    const chkInput = (k, label, val) =>
      `<label style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;background:#090d16;border:1px solid #1e293b;border-radius:8px;cursor:pointer;">
        <span style="font-size:11px;color:#cbd5e1;">${label}</span>
        <input type="checkbox" data-vcfg="${k}" ${val ? 'checked' : ''}>
      </label>`;

    const colorInput = (k, label, val) =>
      `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 8px;background:#090d16;border:1px solid #1e293b;border-radius:8px;">
        <span style="font-size:11px;color:#cbd5e1;">${label}</span>
        <input type="color" data-vcfg="${k}" value="${val}" style="width:42px;height:24px;padding:1px;border-radius:6px;border:1px solid #334155;background:#0f172a;cursor:pointer;">
      </div>`;

    let fields = '';
    if (vipId === 'vip-lux-smc') {
      fields = [
        groupHeader('Structure & Order Blocks'),
        numInput('swingLen', 'Swing Length', cfg.swingLen, 1, 10, 100),
        numInput('internalLen', 'Internal Length', cfg.internalLen, 1, 2, 20),
        chkInput('showSwingStruct', 'Swing BOS / CHoCH', cfg.showSwingStruct),
        chkInput('showIntStruct', 'Internal BOS / CHoCH', cfg.showIntStruct),
        chkInput('showSwingOB', 'Swing Order Blocks', cfg.showSwingOB),
        chkInput('showIntOB', 'Internal Order Blocks', cfg.showIntOB),
        chkInput('showPD', 'Premium / Discount / EQ', cfg.showPD),
        groupHeader('Style & Colors'),
        colorInput('bullColor', 'Bullish Color (BOS/OB)', cfg.bullColor),
        colorInput('bearColor', 'Bearish Color (BOS/OB)', cfg.bearColor),
        colorInput('eqColor', 'Equilibrium 50% Line', cfg.eqColor),
        numInput('obOpacity', 'OB Fill Opacity %', cfg.obOpacity, 1, 0, 80),
      ].join('');
    } else if (vipId === 'vip-msnr-cisd') {
      fields = [
        groupHeader('MSNR + CISD + FVG + TDO'),
        numInput('pivotLen', 'MSNR Pivot Length', cfg.pivotLen, 1, 2, 15),
        chkInput('showMsnr', 'Tampilkan MSNR A/V-Shape', cfg.showMsnr),
        chkInput('showCisd', 'Tampilkan +CISD / -CISD', cfg.showCisd),
        chkInput('showFvg', 'Tampilkan FVG Aktif', cfg.showFvg),
        chkInput('showTdo', 'Tampilkan TDO WIB', cfg.showTdo),
        numInput('tdoHour', 'Jam TDO (WIB 0–23)', cfg.tdoHour, 1, 0, 23),
        groupHeader('Style & Colors'),
        colorInput('msnrHighColor', 'MSNR High (A) Color', cfg.msnrHighColor),
        colorInput('msnrLowColor', 'MSNR Low (V) Color', cfg.msnrLowColor),
        colorInput('plusCisdColor', '+CISD Color', cfg.plusCisdColor),
        colorInput('minusCisdColor', '-CISD Color', cfg.minusCisdColor),
        colorInput('fvgBullColor', 'Bullish FVG Color', cfg.fvgBullColor),
        colorInput('fvgBearColor', 'Bearish FVG Color', cfg.fvgBearColor),
        numInput('fvgOpacity', 'FVG Opacity %', cfg.fvgOpacity, 1, 0, 80),
        colorInput('tdoColor', 'TDO Line Color', cfg.tdoColor),
      ].join('');
    } else if (vipId === 'vip-liq-idm') {
      fields = [
        groupHeader('Liquidity & Inducements'),
        numInput('liqPivotLen', 'BSL / SSL Pivot Length', cfg.liqPivotLen, 1, 2, 15),
        numInput('grabPivotLen', 'Grab / Sweep Pivot Length', cfg.grabPivotLen, 1, 2, 10),
        chkInput('showBslSsl', 'Tampilkan BSL & SSL', cfg.showBslSsl),
        chkInput('showGrabs', 'Tampilkan Grab ($$$) & Sweep ($)', cfg.showGrabs),
        chkInput('showIdm', 'Tampilkan Retracement IDM', cfg.showIdm),
        groupHeader('Style & Colors'),
        colorInput('bslColor', 'BSL Line Color', cfg.bslColor),
        colorInput('sslColor', 'SSL Line Color', cfg.sslColor),
        colorInput('grabBullColor', 'Bullish Grab ($$$) Color', cfg.grabBullColor),
        colorInput('grabBearColor', 'Bearish Grab ($$$) Color', cfg.grabBearColor),
        colorInput('idmColor', 'IDM Line Color', cfg.idmColor),
      ].join('');
    } else if (vipId === 'vip-aplus-snd') {
      fields = [
        groupHeader('Institutional Detection'),
        numInput('atrLen', 'ATR Length', cfg.atrLen, 1, 1, 100),
        numInput('dispMult', 'Displacement Multiplier', cfg.dispMult, 0.5, 1.0, 10),
        numInput('minVol', 'Min Vol Ratio', cfg.minVol, 0.1, 0.5, 10),
        numInput('emaFilter', 'Trend Filter (EMA)', cfg.emaFilter, 1, 5, 500),
        groupHeader('Risk Management'),
        numInput('minRR', 'Target Risk:Reward', cfg.minRR, 0.1, 1.0, 20),
        numInput('slAtrMult', 'SL Buffer (ATR)', cfg.slAtrMult, 0.1, 0.0, 10),
        numInput('entryOffset', 'Entry Depth %', cfg.entryOffset, 10, 0, 100),
        groupHeader('Visuals & Stats'),
        chkInput('hideMitigated', 'Hide Mitigated Zones', cfg.hideMitigated),
        chkInput('showDash', 'Show Performance Dashboard', cfg.showDash),
        chkInput('showLevels', 'Show Signal Levels', cfg.showLevels),
        groupHeader('Style & Colors'),
        colorInput('demandColor', 'Demand Color', cfg.demandColor),
        colorInput('supplyColor', 'Supply Color', cfg.supplyColor),
        numInput('zoneOpacity', 'Zone Fill Opacity %', cfg.zoneOpacity, 1, 0, 100),
        numInput('borderOpacity', 'Zone Border Opacity %', cfg.borderOpacity, 1, 0, 100),
        colorInput('buySignalColor', 'Buy Signal', cfg.buySignalColor),
        colorInput('sellSignalColor', 'Sell Signal', cfg.sellSignalColor),
        colorInput('emaColor', 'EMA Color', cfg.emaColor),
        colorInput('entryColor', 'Entry Level', cfg.entryColor),
        colorInput('tpColor', 'TP Level', cfg.tpColor),
        colorInput('slColor', 'SL Level', cfg.slColor),
        numInput('lvlWidth', 'Signal Line Width', cfg.lvlWidth, 1, 1, 5),
      ].join('');
    } else if (vipId === 'vip-alu-ribbon') {
      fields = [
        groupHeader('EMA Ribbon Setup'),
        chkInput('showRibbon', 'Tampilkan EMA Ribbon', cfg.showRibbon),
        chkInput('autoRibbon', 'Mode Otomatis (sesuai timeframe)', cfg.autoRibbon),
        numInput('manualStart', 'EMA Start Manual', cfg.manualStart, 1, 1, 200),
        numInput('manualStep', 'Step Manual', cfg.manualStep, 1, 1, 50),
        groupHeader('Sinyal & Trade Logic'),
        chkInput('showSignal', 'Tampilkan Sinyal (BUY/SELL, Entry, SL, TP)', cfg.showSignal),
        numInput('rrRatio', 'Risk to Reward Ratio per TP Step', cfg.rrRatio, 0.1, 0.5, 10),
        numInput('tpSteps', 'Jumlah Level TP (1–10)', cfg.tpSteps, 1, 1, 10),
        numInput('swingLookback', 'Swing High/Low Lookback', cfg.swingLookback, 1, 2, 50),
        groupHeader('Style & Dashboard MTF'),
        chkInput('showMtfDash', 'Tampilkan Panel MTF & PnL', cfg.showMtfDash),
        colorInput('bullColor', 'Bullish Ribbon / BUY Color', cfg.bullColor),
        colorInput('bearColor', 'Bearish Ribbon / SELL Color', cfg.bearColor),
        colorInput('entryColor', 'Entry Line Color', cfg.entryColor),
        colorInput('slColor', 'Stop Loss Line Color', cfg.slColor),
        colorInput('tpColor', 'Target TP Line Color', cfg.tpColor),
      ].join('');
    }

    modal = document.createElement('div');
    modal.id = 'czVipSettingsModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.86);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:14px;font-family:sans-serif;';
    modal.innerHTML = `
      <div style="width:100%;max-width:380px;max-height:85vh;overflow-y:auto;background:#0f172a;border:1px solid #fbbf24;border-radius:16px;padding:14px;color:#f8fafc;display:flex;flex-direction:column;gap:8px;box-shadow:0 20px 45px rgba(0,0,0,0.8);">
        <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid #1e293b;padding-bottom:8px;">
          <strong style="font-size:12.5px;color:#fde68a;">⚙ Setting ${esc(def.name)}</strong>
          <button type="button" id="cz-vs-close" style="background:#1e293b;color:#fff;border:none;border-radius:6px;padding:4px 9px;font-weight:700;cursor:pointer;">✕</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:6px;">${fields}</div>
        <div style="display:flex;gap:6px;padding-top:4px;">
          <button type="button" id="cz-vs-save" style="flex:1;padding:9px;border-radius:8px;border:none;background:#fbbf24;color:#090d16;font-weight:900;font-size:12px;cursor:pointer;">Terapkan</button>
          <button type="button" id="cz-vs-reset" style="padding:9px 11px;border-radius:8px;border:1px solid #334155;background:#1e293b;color:#cbd5e1;font-weight:700;font-size:11px;cursor:pointer;">Reset</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    modal.querySelector('#cz-vs-close').onclick = () => modal.remove();
    modal.querySelector('#cz-vs-reset').onclick = () => {
      saveVipCfg(vipId, Object.assign({}, VIP_DEFAULTS[vipId] || {}));
      modal.remove();
    };
    modal.querySelector('#cz-vs-save').onclick = () => {
      const next = Object.assign({}, cfg);
      modal.querySelectorAll('[data-vcfg]').forEach(el => {
        const k = el.dataset.vcfg;
        if (el.type === 'checkbox') next[k] = el.checked;
        else if (el.type === 'color') next[k] = el.value;
        else next[k] = parseFloat(el.value) || 0;
      });
      saveVipCfg(vipId, next);
      modal.remove();
    };
  };
})();
