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
    { id: 'vip-mm-algo-v5', name: 'Million Moves Algo V5 [Replica]', vipType: 'mm_algo_v5', isVip: true },
  ];

  const COMMON_TV_STYLE = {
    corakBoxes: true,
    corakLabels: true,
    corakLines: true,
    visMenit: true,
    visJam: true,
    visHari: true,
    visMinggu: true,
  };

  const VIP_DEFAULTS = {
    'vip-lux-smc': Object.assign({}, COMMON_TV_STYLE, {
      mode: 'Historical',
      style: 'Colored',
      colorCandles: false,
      showIntStruct: true,
      intBullFilter: 'All',
      intBullColor: '#089981',
      intBearFilter: 'All',
      intBearColor: '#f23645',
      confluenceFilter: false,
      intLabelSize: 'tiny',
      showSwingStruct: true,
      swingBullFilter: 'All',
      swingBullColor: '#089981',
      swingBearFilter: 'All',
      swingBearColor: '#f23645',
      swingLabelSize: 'small',
      showSwingPoints: false,
      swingLen: 50,
      showStrongWeak: true,
      showIntOB: true,
      intObCount: 5,
      showSwingOB: true,
      swingObCount: 5,
      obFilter: 'Atr',
      obMitigation: 'High/Low',
      intBullObColor: '#3179f5',
      intBearObColor: '#f77c80',
      swingBullObColor: '#1848cc',
      swingBearObColor: '#b22833',
      showEqhl: true,
      eqhlBars: 3,
      eqhlThreshold: 0.1,
      eqhlLabelSize: 'tiny',
      showFvg: true,
      fvgAutoThresh: true,
      fvgTimeframe: 'Chart',
      fvgBullColor: '#00ff68',
      fvgBearColor: '#ff0008',
      fvgExtend: 1,
      showDailyHL: true,
      dailyStyle: 'Dashed',
      dailyColor: '#2962ff',
      showWeeklyHL: false,
      weeklyStyle: 'Dashed',
      weeklyColor: '#2962ff',
      showMonthlyHL: false,
      monthlyStyle: 'Dashed',
      monthlyColor: '#2962ff',
      showPD: true,
      premiumColor: '#f23645',
      eqColor: '#878b94',
      discountColor: '#089981',
    }),
    'vip-msnr-cisd': Object.assign({}, COMMON_TV_STYLE, {
      pivotLen: 5, showMsnr: true, showCisd: true, showFvg: true, showTdo: true, tdoHour: 11,
      msnrHighColor: '#f87171', msnrLowColor: '#34d399', plusCisdColor: '#38bdf8', minusCisdColor: '#fb923c',
      fvgBullColor: '#38bdf8', fvgBearColor: '#f43f5e', fvgOpacity: 16, tdoColor: '#fde047',
    }),
    'vip-liq-idm': Object.assign({}, COMMON_TV_STYLE, {
      liqPivotLen: 5, grabPivotLen: 3, showBslSsl: true, showGrabs: true, showIdm: true,
      bslColor: '#fbbf24', sslColor: '#38bdf8', grabBullColor: '#34d399', grabBearColor: '#f87171', idmColor: '#c084fc',
    }),
    'vip-aplus-snd': Object.assign({}, COMMON_TV_STYLE, {
      atrLen: 14, dispMult: 3.0, minVol: 1.5, emaFilter: 200,
      minRR: 2.0, slAtrMult: 1.0, entryOffset: 0,
      hideMitigated: true, showDash: true, showLevels: true,
      demandColor: '#089981', supplyColor: '#f23645', zoneOpacity: 5, borderOpacity: 20,
      buySignalColor: '#089981', sellSignalColor: '#f23645', emaColor: '#787b86',
      entryColor: '#ffffff', tpColor: '#089981', slColor: '#f23645', lvlWidth: 2,
    }),
    'vip-alu-ribbon': Object.assign({}, COMMON_TV_STYLE, {
      showRibbon: true, autoRibbon: true, manualStart: 20, manualStep: 5,
      showSignal: true, rrRatio: 1.5, tpSteps: 7, swingLookback: 5,
      showMtfDash: true, bullColor: '#10b981', bearColor: '#ef4444',
      entryColor: '#38bdf8', slColor: '#ef4444', tpColor: '#10b981',
    }),
    'vip-mm-algo-v5': Object.assign({}, COMMON_TV_STYLE, {
      sens: 2.5,
      sigType: 'Smart Signals',
      hawksMode: false,
      showTPX: true,
      showCloud: true,
      showSR: false,
      srStrength: 10,
      showChaos: false,
      showOB: true,
      obLookback: 5,
      showMA: true,
      maLen: 200,
      maType: 'EMA',
      showVLines: false,
      vDensity: 4,
      candleMode: 'Gradient Cloud',
      showSLTP: false,
      sltpMult: 1.5,
      showDash: true,
      dashPosIn: 'Top Right',
      dashSizeIn: 'Small',
      dashMaType: 'EMA',
      dashMaLen: 200,
      useMaCross: false,
      showCrossLn: false,
      showTFs: true,
      showAvg: true,
      showVol: true,
      tf1m: true,
      tf2m: true,
      tf3m: false,
      tf5m: true,
      tf10m: false,
      tf15m: true,
      tf30m: true,
      tf1h: true,
      tf4h: true,
      tf1d: true,
      colBull: '#00E676',
      colBear: '#FF1744',
      colNeut: '#9C27B0',
      colDashBg: '#12151E',
      colDashTxt: '#E0E3EB',
    }),
  };

  function isVipVisibleOnTf(cfg, bars) {
    if (!bars || bars.length < 2) return true;
    const dt = Math.abs(bars[bars.length - 1].t - bars[bars.length - 2].t);
    if (dt < 3600000) return cfg.visMenit !== false;
    if (dt < 86400000) return cfg.visJam !== false;
    if (dt < 604800000) return cfg.visHari !== false;
    return cfg.visMinggu !== false;
  }

  function tvLineDash(style) {
    if (style === 'Dashed') return [5, 4];
    if (style === 'Dotted') return [2, 3];
    return [];
  }

  function tvFontPx(sz) {
    if (sz === 'normal') return '10px';
    if (sz === 'small') return '8.5px';
    return '7.5px';
  }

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

  function calcAtrSeries(bars, len) {
    const n = bars.length;
    const out = new Array(n).fill(0);
    if (n < 2) return out;
    const p = Math.max(1, len || 14);
    const tr = new Array(n).fill(0);
    tr[0] = bars[0].h - bars[0].l;
    let sum = 0;
    for (let i = 1; i < n; i++) {
      tr[i] = Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - bars[i - 1].c), Math.abs(bars[i].l - bars[i - 1].c));
      sum += tr[i];
      if (i > p) sum -= tr[i - p];
      out[i] = sum / Math.min(i, p);
    }
    return out;
  }

  function calcSuffixExtremes(bars) {
    const n = bars.length;
    const maxH = new Array(n).fill(-Infinity);
    const minL = new Array(n).fill(Infinity);
    const maxC = new Array(n).fill(-Infinity);
    const minC = new Array(n).fill(Infinity);
    for (let i = n - 1; i >= 0; i--) {
      const b = bars[i];
      maxH[i] = i === n - 1 ? b.h : Math.max(b.h, maxH[i + 1]);
      minL[i] = i === n - 1 ? b.l : Math.min(b.l, minL[i + 1]);
      maxC[i] = i === n - 1 ? b.c : Math.max(b.c, maxC[i + 1]);
      minC[i] = i === n - 1 ? b.c : Math.min(b.c, minC[i + 1]);
    }
    return { maxH, minL, maxC, minC };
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
      const cfg = getVipCfg('vip-lux-smc');
      if (!isVipVisibleOnTf(cfg, bars)) return;
      const showBoxes = cfg.corakBoxes !== false;
      const showLabels = cfg.corakLabels !== false;
      const showLines = cfg.corakLines !== false;
      const isMono = cfg.style === 'Monochrome';
      const isPresent = cfg.mode === 'Present';

      const pHigh = bars.map(c => (atr200 > 0 && (c.h - c.l) >= 2 * atr200) ? c.l : c.h);
      const pLow  = bars.map(c => (atr200 > 0 && (c.h - c.l) >= 2 * atr200) ? c.h : c.l);
      const mitByClose = cfg.obMitigation === 'Close';

      const runLux = (size, maxOBs) => {
        let leg = 0, trend = 0, lastHigh = null, lastLow = null, prevH = null, prevL = null;
        let trailHigh = -Infinity, trailLow = Infinity, trailHiIdx = 0, trailLoIdx = 0;
        const events = [], bullOBs = [], bearOBs = [], swingPts = [];
        for (let i = size; i < n; i++) {
          const idx = i - size;
          let isH = true, isL = true;
          for (let j = i - size + 1; j <= i; j++) {
            if (bars[j].h >= bars[idx].h) isH = false;
            if (bars[j].l <= bars[idx].l) isL = false;
          }
          if (isH && leg !== 0) {
            leg = 0;
            const lbl = prevH === null ? 'HH' : (bars[idx].h > prevH ? 'HH' : 'LH');
            prevH = bars[idx].h;
            swingPts.push({ p: bars[idx].h, i: idx, lbl, dir: 1 });
            lastHigh = { p: bars[idx].h, i: idx, crossed: false };
            if (lastHigh.p > trailHigh) { trailHigh = lastHigh.p; trailHiIdx = idx; }
          }
          if (isL && leg !== 1) {
            leg = 1;
            const lbl = prevL === null ? 'LL' : (bars[idx].l < prevL ? 'LL' : 'HL');
            prevL = bars[idx].l;
            swingPts.push({ p: bars[idx].l, i: idx, lbl, dir: -1 });
            lastLow = { p: bars[idx].l, i: idx, crossed: false };
            if (lastLow.p < trailLow) { trailLow = lastLow.p; trailLoIdx = idx; }
          }
          const c = bars[i];
          if (c.h > trailHigh) { trailHigh = c.h; trailHiIdx = i; }
          if (c.l < trailLow) { trailLow = c.l; trailLoIdx = i; }
          if (lastHigh && !lastHigh.crossed && c.c > lastHigh.p) {
            lastHigh.crossed = true;
            const tag = trend === -1 ? 'CHoCH' : 'BOS';
            trend = 1;
            events.push({ type: tag, dir: 1, level: lastHigh.p, fromI: lastHigh.i, toI: i });
            let minIdx = lastHigh.i;
            for (let k = lastHigh.i; k <= i; k++) if (pLow[k] < pLow[minIdx]) minIdx = k;
            bullOBs.push({ lo: pLow[minIdx], hi: pHigh[minIdx], i: minIdx });
            trailHigh = c.h; trailHiIdx = i;
          }
          if (lastLow && !lastLow.crossed && c.c < lastLow.p) {
            lastLow.crossed = true;
            const tag = trend === 1 ? 'CHoCH' : 'BOS';
            trend = -1;
            events.push({ type: tag, dir: -1, level: lastLow.p, fromI: lastLow.i, toI: i });
            let maxIdx = lastLow.i;
            for (let k = lastLow.i; k <= i; k++) if (pHigh[k] > pHigh[maxIdx]) maxIdx = k;
            bearOBs.push({ lo: pLow[maxIdx], hi: pHigh[maxIdx], i: maxIdx });
            trailLow = c.l; trailLoIdx = i;
          }
        }
        const fBull = bullOBs.filter(ob => !bars.slice(ob.i + 1).some(r => (mitByClose ? r.c : r.l) < ob.lo)).slice(-maxOBs);
        const fBear = bearOBs.filter(ob => !bars.slice(ob.i + 1).some(r => (mitByClose ? r.c : r.h) > ob.hi)).slice(-maxOBs);
        return { events, fBull, fBear, trailHigh, trailLow, trailHiIdx, trailLoIdx, trend, swingPts };
      };

      const swLen = Math.min(Number(cfg.swingLen) || 50, Math.max(10, Math.floor(n / 4)));
      const inLen = Math.max(2, Number(cfg.internalLen) || 5);
      const sw = runLux(swLen, Math.max(1, Number(cfg.swingObCount) || 5));
      const intl = runLux(inLen, Math.max(1, Number(cfg.intObCount) || 5));

      // 1. Premium / Equilibrium / Discount Zones
      if (cfg.showPD !== false && Number.isFinite(sw.trailHigh) && Number.isFinite(sw.trailLow) && sw.trailHigh > sw.trailLow) {
        const yH = priceToY(sw.trailHigh), yL = priceToY(sw.trailLow), yEq = priceToY((sw.trailHigh + sw.trailLow) / 2);
        const x0 = Math.max(0, indexToX(Math.max(0, n - 80)));
        const premCol = isMono ? '#b2b5be' : (cfg.premiumColor || '#f23645');
        const eqCol = isMono ? '#878b94' : (cfg.eqColor || '#878b94');
        const discCol = isMono ? '#b2b5be' : (cfg.discountColor || '#089981');
        ctx.save();
        if (showBoxes) {
          ctx.fillStyle = hexToRgba(premCol, 0.08); ctx.fillRect(x0, yH, w - x0, Math.max(2, yEq - yH));
          ctx.fillStyle = hexToRgba(discCol, 0.08); ctx.fillRect(x0, yEq, w - x0, Math.max(2, yL - yEq));
        }
        if (showLines) {
          ctx.strokeStyle = hexToRgba(eqCol, 0.65); ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.moveTo(x0, yEq); ctx.lineTo(w, yEq); ctx.stroke();
        }
        if (showLabels) {
          ctx.fillStyle = premCol; ctx.font = 'bold 7.5px monospace'; ctx.fillText('Premium', w - 46, yH + 9);
          ctx.fillStyle = eqCol; ctx.fillText('EQ 50%', x0 + 4, yEq - 3);
          ctx.fillStyle = discCol; ctx.fillText('Discount', w - 50, yL - 4);
        }
        ctx.restore();
      }

      // 2. Strong / Weak High / Low
      if (cfg.showStrongWeak !== false && showLabels && Number.isFinite(sw.trailHigh) && Number.isFinite(sw.trailLow)) {
        ctx.save();
        ctx.font = `bold ${tvFontPx(cfg.swingLabelSize)} monospace`;
        const hiLbl = sw.trend === -1 ? 'Strong High' : 'Weak High';
        const loLbl = sw.trend === 1 ? 'Strong Low' : 'Weak Low';
        const hiCol = isMono ? '#b2b5be' : (cfg.swingBearColor || '#f23645');
        const loCol = isMono ? '#b2b5be' : (cfg.swingBullColor || '#089981');
        const yH = priceToY(sw.trailHigh), yL = priceToY(sw.trailLow);
        if (showLines) {
          ctx.strokeStyle = hexToRgba(hiCol, 0.45); ctx.setLineDash([3, 3]);
          ctx.beginPath(); ctx.moveTo(Math.max(0, indexToX(sw.trailHiIdx)), yH); ctx.lineTo(w, yH); ctx.stroke();
          ctx.strokeStyle = hexToRgba(loCol, 0.45);
          ctx.beginPath(); ctx.moveTo(Math.max(0, indexToX(sw.trailLoIdx)), yL); ctx.lineTo(w, yL); ctx.stroke();
        }
        ctx.fillStyle = hiCol; ctx.fillText(hiLbl, w - 66, yH - 3);
        ctx.fillStyle = loCol; ctx.fillText(loLbl, w - 62, yL + 9);
        ctx.restore();
      }

      // 3. Fair Value Gaps (FVG)
      if (cfg.showFvg !== false && (showBoxes || showLines)) {
        const fvgBullCol = isMono ? '#b2b5be' : (cfg.fvgBullColor || '#00ff68');
        const fvgBearCol = isMono ? '#787b86' : (cfg.fvgBearColor || '#ff0008');
        const extBars = Math.max(1, Number(cfg.fvgExtend) || 1);
        const autoThr = cfg.fvgAutoThresh !== false ? (atr200 * 0.2) : 0;
        const fvgs = [];
        for (let i = 2; i < n; i++) {
          if (bars[i].l > bars[i - 2].h && (bars[i].l - bars[i - 2].h) >= autoThr) {
            if (!bars.slice(i + 1).some(r => r.l <= bars[i - 2].h)) {
              fvgs.push({ dir: 1, lo: bars[i - 2].h, hi: bars[i].l, i: i - 1 });
            }
          }
          if (bars[i].h < bars[i - 2].l && (bars[i - 2].l - bars[i].h) >= autoThr) {
            if (!bars.slice(i + 1).some(r => r.h >= bars[i - 2].l)) {
              fvgs.push({ dir: -1, lo: bars[i].h, hi: bars[i - 2].l, i: i - 1 });
            }
          }
        }
        fvgs.slice(-8).forEach(f => {
          const x1 = indexToX(f.i);
          const x2 = Math.min(w, Math.max(x1 + 24, indexToX(Math.min(n - 1, f.i + extBars * 8))));
          const y1 = priceToY(f.hi), y2 = priceToY(f.lo);
          if (x1 > w) return;
          const col = f.dir === 1 ? fvgBullCol : fvgBearCol;
          ctx.save();
          if (showBoxes) {
            ctx.fillStyle = hexToRgba(col, 0.22);
            ctx.fillRect(x1, y1, x2 - x1, Math.max(3, y2 - y1));
          }
          if (showLines) {
            ctx.strokeStyle = hexToRgba(col, 0.65);
            ctx.strokeRect(x1, y1, x2 - x1, Math.max(3, y2 - y1));
          }
          ctx.restore();
        });
      }

      // 4. Order Blocks (Internal & Swing with separate colors)
      const drawOBs = (arr, col, prefix) => {
        if (!showBoxes && !showLines) return;
        arr.forEach(ob => {
          const x1 = indexToX(ob.i), y1 = priceToY(ob.hi), y2 = priceToY(ob.lo);
          if (x1 > w) return;
          ctx.save();
          if (showBoxes) {
            ctx.fillStyle = hexToRgba(col, 0.18);
            ctx.fillRect(x1, y1, w - x1, Math.max(4, y2 - y1));
          }
          if (showLines) {
            ctx.strokeStyle = hexToRgba(col, 0.72);
            ctx.strokeRect(x1, y1, w - x1, Math.max(4, y2 - y1));
          }
          if (showLabels) {
            ctx.fillStyle = col;
            ctx.font = 'bold 7.5px monospace';
            ctx.fillText(prefix, Math.max(4, x1 + 4), y1 + 8);
          }
          ctx.restore();
        });
      };
      if (cfg.showIntOB !== false) {
        drawOBs(intl.fBull, isMono ? '#b2b5be' : (cfg.intBullObColor || '#3179f5'), 'iOB+');
        drawOBs(intl.fBear, isMono ? '#787b86' : (cfg.intBearObColor || '#f77c80'), 'iOB-');
      }
      if (cfg.showSwingOB !== false) {
        drawOBs(sw.fBull, isMono ? '#b2b5be' : (cfg.swingBullObColor || '#1848cc'), 'sOB+');
        drawOBs(sw.fBear, isMono ? '#787b86' : (cfg.swingBearObColor || '#b22833'), 'sOB-');
      }

      // 5. Equal Highs / Equal Lows (EQH / EQL)
      if (cfg.showEqhl !== false && (showLines || showLabels)) {
        const eqBars = Math.max(2, Number(cfg.eqhlBars) || 3);
        const eqThr = Math.max(0.01, Number(cfg.eqhlThreshold) || 0.1) * (atr200 || (bars[n - 1].h - bars[n - 1].l));
        const pHs = [], pLs = [];
        for (let idx = eqBars; idx < n - eqBars; idx++) {
          const ph = vipPivotHigh(bars, idx, eqBars, eqBars, 'h'); if (ph !== null) pHs.push({ p: ph, i: idx });
          const pl = vipPivotLow(bars, idx, eqBars, eqBars, 'l'); if (pl !== null) pLs.push({ p: pl, i: idx });
        }
        const eqFont = `bold ${tvFontPx(cfg.eqhlLabelSize)} monospace`;
        for (let k = Math.max(1, pHs.length - 4); k < pHs.length; k++) {
          if (Math.abs(pHs[k].p - pHs[k - 1].p) <= eqThr) {
            const x1 = indexToX(pHs[k - 1].i), x2 = indexToX(pHs[k].i), y = priceToY((pHs[k].p + pHs[k - 1].p) / 2);
            const col = isMono ? '#b2b5be' : (cfg.swingBearColor || '#f23645');
            ctx.save();
            if (showLines) { ctx.strokeStyle = col; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); }
            if (showLabels) { ctx.fillStyle = col; ctx.font = eqFont; ctx.fillText('EQH', (x1 + x2) / 2 - 8, y - 3); }
            ctx.restore();
          }
        }
        for (let k = Math.max(1, pLs.length - 4); k < pLs.length; k++) {
          if (Math.abs(pLs[k].p - pLs[k - 1].p) <= eqThr) {
            const x1 = indexToX(pLs[k - 1].i), x2 = indexToX(pLs[k].i), y = priceToY((pLs[k].p + pLs[k - 1].p) / 2);
            const col = isMono ? '#b2b5be' : (cfg.swingBullColor || '#089981');
            ctx.save();
            if (showLines) { ctx.strokeStyle = col; ctx.setLineDash([2, 2]); ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke(); }
            if (showLabels) { ctx.fillStyle = col; ctx.font = eqFont; ctx.fillText('EQL', (x1 + x2) / 2 - 8, y + 9); }
            ctx.restore();
          }
        }
      }

      // 6. Highs & Lows MTF (PDH/PDL, PWH/PWL, PMH/PML)
      const drawMtfHL = (enabled, keyFn, tag, col, style) => {
        if (!enabled) return;
        const map = new Map();
        bars.forEach((b, idx) => {
          const k = keyFn(new Date(b.t));
          const cur = map.get(k) || { hi: -Infinity, lo: Infinity, i: idx };
          if (b.h > cur.hi) cur.hi = b.h;
          if (b.l < cur.lo) cur.lo = b.l;
          map.set(k, cur);
        });
        const keys = Array.from(map.keys());
        if (keys.length < 2) return;
        const prev = map.get(keys[keys.length - 2]);
        const dash = tvLineDash(style);
        [
          { px: prev.hi, lbl: `${tag}H` },
          { px: prev.lo, lbl: `${tag}L` },
        ].forEach(lv => {
          const y = priceToY(lv.px);
          const x1 = Math.max(0, indexToX(prev.i));
          ctx.save();
          if (showLines) {
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.1;
            ctx.setLineDash(dash);
            ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
          }
          if (showLabels) {
            ctx.fillStyle = col;
            ctx.font = 'bold 8px monospace';
            ctx.fillText(lv.lbl, w - 28, y - 3);
          }
          ctx.restore();
        });
      };
      drawMtfHL(cfg.showDailyHL !== false, d => d.toISOString().slice(0, 10), 'PD', cfg.dailyColor || '#2962ff', cfg.dailyStyle);
      drawMtfHL(!!cfg.showWeeklyHL, d => {
        const tmp = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
        tmp.setUTCDate(tmp.getUTCDate() + 4 - (tmp.getUTCDay() || 7));
        const yStart = new Date(Date.UTC(tmp.getUTCFullYear(), 0, 1));
        const wk = Math.ceil((((tmp - yStart) / 86400000) + 1) / 7);
        return `${tmp.getUTCFullYear()}-W${wk}`;
      }, 'PW', cfg.weeklyColor || '#2962ff', cfg.weeklyStyle);
      drawMtfHL(!!cfg.showMonthlyHL, d => d.toISOString().slice(0, 7), 'PM', cfg.monthlyColor || '#2962ff', cfg.monthlyStyle);

      // 7. Swing Points (HH/HL/LH/LL)
      if (cfg.showSwingPoints && showLabels) {
        ctx.save();
        ctx.font = `bold ${tvFontPx(cfg.swingLabelSize)} monospace`;
        sw.swingPts.slice(-10).forEach(pt => {
          if (pt.i < vr.startIdx || pt.i > vr.endIdx) return;
          const x = indexToX(pt.i), y = pt.dir === 1 ? priceToY(pt.p) - 4 : priceToY(pt.p) + 10;
          ctx.fillStyle = isMono ? '#b2b5be' : (pt.dir === 1 ? (cfg.swingBearColor || '#f23645') : (cfg.swingBullColor || '#089981'));
          ctx.fillText(pt.lbl, x - 8, y);
        });
        ctx.restore();
      }

      // 8. BOS / CHoCH (Internal & Swing with All/BOS/CHoCH filter)
      const filterEv = (list, bFlt, sFlt, bCol, sCol, fSz) => {
        const filtered = list.filter(ev => {
          const flt = ev.dir === 1 ? bFlt : sFlt;
          return !flt || flt === 'All' || flt === ev.type;
        });
        return (isPresent ? filtered.slice(-1) : filtered.slice(-6)).map(ev => ({
          ...ev,
          col: isMono ? '#b2b5be' : (ev.dir === 1 ? bCol : sCol),
          fSz,
        }));
      };
      const evList = [
        ...(cfg.showIntStruct !== false ? filterEv(intl.events, cfg.intBullFilter, cfg.intBearFilter, cfg.intBullColor || '#089981', cfg.intBearColor || '#f23645', tvFontPx(cfg.intLabelSize)) : []),
        ...(cfg.showSwingStruct !== false ? filterEv(sw.events, cfg.swingBullFilter, cfg.swingBearFilter, cfg.swingBullColor || '#089981', cfg.swingBearColor || '#f23645', tvFontPx(cfg.swingLabelSize)) : []),
      ];
      evList.forEach(ev => {
        const x1 = indexToX(ev.fromI), x2 = indexToX(ev.toI), y = priceToY(ev.level);
        if (x2 < 0 || x1 > w) return;
        ctx.save();
        if (showLines) {
          ctx.strokeStyle = ev.col;
          if (ev.type === 'BOS') ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
        }
        if (showLabels) {
          ctx.fillStyle = ev.col;
          ctx.font = `bold ${ev.fSz} monospace`;
          ctx.fillText(ev.type, (x1 + x2) / 2 - 10, ev.dir === 1 ? y - 3 : y + 9);
        }
        ctx.restore();
      });
    } else if (vipType === 'msnr_cisd') {
      const cfg = getVipCfg('vip-msnr-cisd');
      if (!isVipVisibleOnTf(cfg, bars)) return;
      const pLen = Math.max(2, Number(cfg.pivotLen) || 5);
      const hiCol = cfg.msnrHighColor || '#f87171';
      const loCol = cfg.msnrLowColor || '#34d399';
      const pCisdCol = cfg.plusCisdColor || '#2962ff';
      const mCisdCol = cfg.minusCisdColor || '#f59e0b';
      const fvgBCol = cfg.fvgBullColor || '#38bdf8';
      const fvgSCol = cfg.fvgBearColor || '#f43f5e';
      const fvgAlpha = Math.max(0.02, Math.min(0.8, (Number(cfg.fvgOpacity ?? 16)) / 100));
      const tdoCol = cfg.tdoColor || '#e2e8f0';

      const sfx = calcSuffixExtremes(bars);
      let lastA = null, lastV = null;
      const mA = [], mV = [];
      if (cfg.showMsnr !== false) {
        for (let idx = pLen; idx < n - pLen; idx++) {
          const a = vipPivotHigh(bars, idx, pLen, pLen, 'c');
          if (a !== null) {
            const broken = idx + 1 < n && sfx.maxC[idx + 1] > a;
            const tag = lastA === null ? 'H' : (a > lastA ? 'HH' : 'LH');
            lastA = a;
            if (!broken) mA.push({ price: a, hi: Math.max(a, bars[idx].h), tag, i: idx });
          }
          const v = vipPivotLow(bars, idx, pLen, pLen, 'c');
          if (v !== null) {
            const broken = idx + 1 < n && sfx.minC[idx + 1] < v;
            const tag = lastV === null ? 'L' : (v > lastV ? 'HL' : 'LL');
            lastV = v;
            if (!broken) mV.push({ price: v, lo: Math.min(v, bars[idx].l), tag, i: idx });
          }
        }
      }
      mA.slice(-4).forEach(m => {
        const x1 = indexToX(m.i), y = priceToY(m.price), yTop = priceToY(m.hi);
        ctx.save();
        ctx.fillStyle = hexToRgba(hiCol, 0.08);
        ctx.fillRect(x1, Math.min(yTop, y), w - x1, Math.max(2, Math.abs(y - yTop)));
        ctx.strokeStyle = hiCol; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = hiCol; ctx.font = 'bold 8px monospace'; ctx.fillText(`A:${m.tag}`, w - 42, y - 3);
        ctx.restore();
      });
      mV.slice(-4).forEach(m => {
        const x1 = indexToX(m.i), y = priceToY(m.price), yBot = priceToY(m.lo);
        ctx.save();
        ctx.fillStyle = hexToRgba(loCol, 0.08);
        ctx.fillRect(x1, Math.min(y, yBot), w - x1, Math.max(2, Math.abs(yBot - y)));
        ctx.strokeStyle = loCol; ctx.lineWidth = 1; ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = loCol; ctx.font = 'bold 8px monospace'; ctx.fillText(`V:${m.tag}`, w - 42, y + 9);
        ctx.restore();
      });

      // ── +CISD / -CISD (Change in State of Delivery) ──
      let curTop = bars[0].h, curBot = bars[0].l;
      let bearLegOpen = null, bearLegIdx = 0;
      let bullLegOpen = null, bullLegIdx = 0;
      const plusList = [], minusList = [];
      let activePlus = null, activeMinus = null;

      for (let i = 1; i < n; i++) {
        const b = bars[i], prev = bars[i - 1];
        if (b.c < b.o) {
          if (prev.c >= prev.o || bearLegOpen === null) { bearLegOpen = b.o; bearLegIdx = i; }
        }
        if (b.c > b.o) {
          if (prev.c <= prev.o || bullLegOpen === null) { bullLegOpen = b.o; bullLegIdx = i; }
        }

        if (b.l <= curBot) {
          curBot = b.l;
          if (bearLegOpen !== null) {
            activePlus = { level: bearLegOpen, startIdx: bearLegIdx, i, completed: false };
            plusList.push(activePlus);
          }
        }
        if (b.h >= curTop) {
          curTop = b.h;
          if (bullLegOpen !== null) {
            activeMinus = { level: bullLegOpen, startIdx: bullLegIdx, i, completed: false };
            minusList.push(activeMinus);
          }
        }

        // Juga deteksi CISD lokal terbaru pada 25 bar terakhir agar selalu responsif di M1
        if (i >= Math.max(2, n - 25)) {
          if (b.c > b.o && bearLegOpen !== null && b.c > bearLegOpen && (!activePlus || activePlus.startIdx !== bearLegIdx)) {
            activePlus = { level: bearLegOpen, startIdx: bearLegIdx, i, completed: true };
            plusList.push(activePlus);
          }
          if (b.c < b.o && bullLegOpen !== null && b.c < bullLegOpen && (!activeMinus || activeMinus.startIdx !== bullLegIdx)) {
            activeMinus = { level: bullLegOpen, startIdx: bullLegIdx, i, completed: true };
            minusList.push(activeMinus);
          }
        }

        if (activePlus && !activePlus.completed && i > activePlus.startIdx && b.c > activePlus.level) {
          activePlus.completed = true;
          activePlus.confirmIdx = i;
        }
        if (activeMinus && !activeMinus.completed && i > activeMinus.startIdx && b.c < activeMinus.level) {
          activeMinus.completed = true;
          activeMinus.confirmIdx = i;
        }
      }

      if (cfg.showCisd !== false) {
        const lastPlus = plusList.filter(x => x.completed).pop() || activePlus;
        const lastMinus = minusList.filter(x => x.completed).pop() || activeMinus;

        if (lastPlus) {
          const x1 = indexToX(lastPlus.startIdx), x2 = Math.min(w - 4, Math.max(x1 + 55, indexToX(lastPlus.confirmIdx || lastPlus.i) + 45));
          const y = priceToY(lastPlus.level);
          ctx.save();
          ctx.strokeStyle = pCisdCol;
          ctx.lineWidth = 2.2;
          if (!lastPlus.completed) ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = pCisdCol;
          ctx.font = 'italic bold 9px monospace';
          ctx.fillText('+CISD', x2 + 4, y + 3);
          ctx.restore();
        }
        if (lastMinus) {
          const x1 = indexToX(lastMinus.startIdx), x2 = Math.min(w - 4, Math.max(x1 + 55, indexToX(lastMinus.confirmIdx || lastMinus.i) + 45));
          const y = priceToY(lastMinus.level);
          ctx.save();
          ctx.strokeStyle = mCisdCol;
          ctx.lineWidth = 2.2;
          if (!lastMinus.completed) ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(x2, y); ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = mCisdCol;
          ctx.font = 'italic bold 9px monospace';
          ctx.fillText('-CISD', x2 + 4, y + 3);
          ctx.restore();
        }
      }

      const fvgs = [];
      for (let i = 2; i < n; i++) {
        if (bars[i].l > bars[i - 2].h && !(i + 1 < n && sfx.minC[i + 1] < bars[i - 2].h)) {
          fvgs.push({ dir: 1, lo: bars[i - 2].h, hi: bars[i].l, i: i - 1 });
        }
        if (bars[i].h < bars[i - 2].l && !(i + 1 < n && sfx.maxC[i + 1] > bars[i - 2].l)) {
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
        const th = Number(cfg.tdoHour ?? 11);
        const targetMin = th * 60;
        const localDayKey = d => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
        let tdoIdx = -1;
        for (let i = n - 1; i >= 0; i--) {
          const dt = new Date(bars[i].t);
          const mins = dt.getHours() * 60 + dt.getMinutes();
          const prevDt = i > 0 ? new Date(bars[i - 1].t) : null;
          const prevMins = prevDt ? (prevDt.getHours() * 60 + prevDt.getMinutes()) : -1;
          const sameDay = prevDt && localDayKey(prevDt) === localDayKey(dt);
          if (mins === targetMin || (mins > targetMin && (!sameDay || prevMins < targetMin))) {
            tdoIdx = i;
            break;
          }
        }
        if (tdoIdx >= 0) {
          const x1 = indexToX(tdoIdx), y = priceToY(bars[tdoIdx].o);
          ctx.save(); ctx.strokeStyle = tdoCol; ctx.lineWidth = 1.2; ctx.setLineDash([2, 4]);
          ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(w, y); ctx.stroke();
          ctx.fillStyle = tdoCol; ctx.font = 'bold 8px monospace'; ctx.fillText(`${String(th).padStart(2, '0')}:00 Open`, x1 + 4, y - 4);
          ctx.restore();
        }
      }
    } else if (vipType === 'liq_idm') {
      const cfg = getVipCfg('vip-liq-idm');
      if (!isVipVisibleOnTf(cfg, bars)) return;
      const lLen = Math.max(2, Number(cfg.liqPivotLen) || 5);
      const gLen = Math.max(2, Number(cfg.grabPivotLen) || 3);
      const bslCol = cfg.bslColor || '#fbbf24';
      const sslCol = cfg.sslColor || '#38bdf8';
      const gBullCol = cfg.grabBullColor || '#34d399';
      const gBearCol = cfg.grabBearColor || '#f87171';
      const idmCol = cfg.idmColor || '#c084fc';

      const sfxLiq = calcSuffixExtremes(bars);
      const bsls = [], ssls = [];
      if (cfg.showBslSsl !== false) {
        for (let idx = lLen; idx < n - lLen; idx++) {
          const bh = vipPivotHigh(bars, idx, lLen, lLen, 'h');
          if (bh !== null && !(idx + 1 < n && sfxLiq.maxH[idx + 1] > bh)) bsls.push({ p: bh, i: idx });
          const sl = vipPivotLow(bars, idx, lLen, lLen, 'l');
          if (sl !== null && !(idx + 1 < n && sfxLiq.minL[idx + 1] < sl)) ssls.push({ p: sl, i: idx });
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
          for (let k = idx + gLen + 1; k < n; k++) {
            if (bars[k - 1].h >= ph) {
              if (k >= vr.startIdx && k <= vr.endIdx) {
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
          for (let k = idx + gLen + 1; k < n; k++) {
            if (bars[k - 1].l <= pl) {
              if (k >= vr.startIdx && k <= vr.endIdx) {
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
        const idmH = [...p1H].reverse().find(x => !(x.i + 1 < n && sfxLiq.maxH[x.i + 1] >= x.p));
        const idmL = [...p1L].reverse().find(x => !(x.i + 1 < n && sfxLiq.minL[x.i + 1] <= x.p));
        [idmH && { ...idmH, lbl: 'IDM ↑' }, idmL && { ...idmL, lbl: 'IDM ↓' }].filter(Boolean).forEach(idm => {
          const x1 = indexToX(idm.i), y = priceToY(idm.p);
          ctx.save(); ctx.strokeStyle = idmCol; ctx.setLineDash([2, 3]);
          ctx.beginPath(); ctx.moveTo(x1, y); ctx.lineTo(Math.min(w, x1 + 80), y); ctx.stroke();
          ctx.fillStyle = idmCol; ctx.font = 'bold 8px monospace'; ctx.fillText(idm.lbl, x1 + 3, y - 3); ctx.restore();
        });
      }
    } else if (vipType === 'aplus_snd') {
      const cfg = getVipCfg('vip-aplus-snd');
      if (!isVipVisibleOnTf(cfg, bars)) return;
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
      const atrSeriesSnd = calcAtrSeries(bars, atrLen);
      const zones = [];
      const markers = [];
      let totalTrades = 0, wins = 0, losses = 0, lastTrade = null;

      for (let i = 1; i < n; i++) {
        const b = bars[i], prev = bars[i - 1];
        const tr = Math.max(b.h - b.l, Math.abs(b.h - prev.c), Math.abs(b.l - prev.c));
        const curAtr = i >= atrLen ? atrSeriesSnd[i] : tr;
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
      if (!isVipVisibleOnTf(cfg, bars)) return;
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
      const atrSeriesRib = calcAtrSeries(bars, 14);
      const tpCnt = Math.max(1, Math.min(10, Number(cfg.tpSteps) || 7));
      let activeSig = null;
      if (!helpers.isBotChart && cfg.showSignal !== false) for (let i = 1; i < n; i++) {
        const buy = !bullStack[i - 1] && bullStack[i];
        const sell = !bearStack[i - 1] && bearStack[i];
        if (buy || sell) {
          let swL = Infinity, swH = -Infinity;
          for (let j = Math.max(0, i - swLb + 1); j <= i; j++) { swL = Math.min(swL, bars[j].l); swH = Math.max(swH, bars[j].h); }
          const curAtr = atrSeriesRib[i] || (bars[i].h - bars[i].l);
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

      if (!helpers.isBotChart && cfg.showMtfDash !== false) {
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
    } else if (vipType === 'mm_algo_v5') {
      const cfg = getVipCfg('vip-mm-algo-v5');
      if (!isVipVisibleOnTf(cfg, bars)) return;
      const showBoxes = cfg.corakBoxes !== false;
      const showLabels = cfg.corakLabels !== false;
      const showLines = cfg.corakLines !== false;
      const colBull = cfg.colBull || '#00E676';
      const colBear = cfg.colBear || '#FF1744';
      const colNeut = cfg.colNeut || '#9C27B0';
      const colDashBg = cfg.colDashBg || '#12151E';
      const colDashTxt = cfg.colDashTxt || '#E0E3EB';

      const closes = bars.map(b => b.c);
      const vols = bars.map(b => Number(b.v) || Math.abs(b.c - b.o) * 100 || 1);
      const atr14Arr = calcAtrSeries(bars, 14);
      const atr10Arr = calcAtrSeries(bars, 10);

      const calcSma = (arr, len) => {
        const L = Math.max(1, Math.round(len));
        const out = new Array(arr.length).fill(null);
        let sum = 0;
        for (let i = 0; i < arr.length; i++) {
          sum += arr[i];
          if (i >= L) sum -= arr[i - L];
          if (i >= L - 1) out[i] = sum / L;
        }
        return out;
      };
      const calcWma = (arr, len) => {
        const L = Math.max(1, Math.round(len));
        const out = new Array(arr.length).fill(null);
        const den = (L * (L + 1)) / 2;
        for (let i = L - 1; i < arr.length; i++) {
          let num = 0;
          for (let k = 0; k < L; k++) num += arr[i - k] * (L - k);
          out[i] = num / den;
        }
        return out;
      };
      const calcRma = (arr, len) => {
        const L = Math.max(1, Math.round(len));
        const out = new Array(arr.length).fill(null);
        let prev = null;
        for (let i = 0; i < arr.length; i++) {
          if (i < L - 1) continue;
          if (i === L - 1) {
            let s = 0; for (let k = 0; k < L; k++) s += arr[i - k];
            prev = s / L;
          } else {
            prev = (prev * (L - 1) + arr[i]) / L;
          }
          out[i] = prev;
        }
        return out;
      };
      const calcMaType = (arr, len, mType) => {
        if (mType === 'SMA') return calcSma(arr, len);
        if (mType === 'WMA') return calcWma(arr, len);
        if (mType === 'RMA') return calcRma(arr, len);
        return calcEMA(arr, Math.max(1, Math.round(len)));
      };
      const calcRsi = (arr, len = 14) => {
        const out = new Array(arr.length).fill(50);
        let avgG = 0, avgL = 0;
        for (let i = 1; i < arr.length; i++) {
          const ch = arr[i] - arr[i - 1];
          const g = ch > 0 ? ch : 0, l = ch < 0 ? -ch : 0;
          if (i <= len) {
            avgG += g / len; avgL += l / len;
            if (i === len) out[i] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
          } else {
            avgG = (avgG * (len - 1) + g) / len;
            avgL = (avgL * (len - 1) + l) / len;
            out[i] = avgL === 0 ? 100 : 100 - 100 / (1 + avgG / avgL);
          }
        }
        return out;
      };

      const sens = Math.max(0.5, Number(cfg.sens) || 2.5);
      const xATRTrail = new Array(n).fill(0);
      const trailDir = new Array(n).fill(1);
      for (let i = 0; i < n; i++) {
        const c = closes[i], cPrev = i > 0 ? closes[i - 1] : c;
        const nLoss = sens * (atr14Arr[i] || (bars[i].h - bars[i].l));
        const prevT = i > 0 ? xATRTrail[i - 1] : 0;
        let tVal = 0;
        if (c > prevT && cPrev > prevT) tVal = Math.max(prevT, c - nLoss);
        else if (c < prevT && cPrev < prevT) tVal = Math.min(prevT, c + nLoss);
        else if (c > prevT) tVal = c - nLoss;
        else tVal = c + nLoss;
        xATRTrail[i] = tVal;
        trailDir[i] = c > tVal ? 1 : c < tVal ? -1 : (i > 0 ? trailDir[i - 1] : 1);
      }

      const maFilter = calcMaType(closes, Number(cfg.maLen) || 200, cfg.maType || 'EMA');
      const cloudFast = calcEMA(closes, 13);
      const cloudSlow = calcEMA(closes, 34);
      const cloudMid = closes.map((_, i) => (cloudFast[i] != null && cloudSlow[i] != null) ? (cloudFast[i] + cloudSlow[i]) / 2 : null);

      const vDensity = Math.max(1, Math.min(10, Number(cfg.vDensity) || 4));
      const vMult = (11 - vDensity) * 0.45;
      const vLine = new Array(n).fill(closes[0]);
      const vDir = new Array(n).fill(1);
      for (let i = 0; i < n; i++) {
        const vAtr = (atr10Arr[i] || (bars[i].h - bars[i].l)) * vMult;
        const prevV = i > 0 ? vLine[i - 1] : closes[i];
        if (closes[i] > prevV) {
          vDir[i] = 1;
          vLine[i] = Math.max(prevV, closes[i] - vAtr);
        } else {
          vDir[i] = -1;
          vLine[i] = Math.min(prevV, closes[i] + vAtr);
        }
      }

      const ema21 = calcEMA(closes, 21);
      const chaosLine = new Array(n).fill(closes[0]);
      for (let i = 0; i < n; i++) {
        const cAtr = (atr14Arr[i] || (bars[i].h - bars[i].l)) * 1.2;
        const prevC = i > 0 ? chaosLine[i - 1] : closes[i];
        chaosLine[i] = Math.abs(closes[i] - prevC) > cAtr ? (ema21[i] ?? closes[i]) : prevC;
      }

      const volSma = calcSma(vols, 20);
      const rsiArr = calcRsi(closes, 14);

      // 1. Gradient Cloud
      if (cfg.showCloud !== false && showBoxes) {
        for (let i = Math.max(1, vr.startIdx); i <= vr.endIdx; i++) {
          if (cloudFast[i] == null || cloudSlow[i] == null || cloudFast[i - 1] == null || cloudSlow[i - 1] == null) continue;
          const bullC = cloudFast[i] >= cloudSlow[i];
          const baseCol = bullC ? colBull : colBear;
          const x0 = indexToX(i - 1), x1 = indexToX(i);
          // Inner fill (fast - mid)
          ctx.save();
          ctx.fillStyle = hexToRgba(baseCol, 0.16);
          ctx.beginPath();
          ctx.moveTo(x0, priceToY(cloudFast[i - 1]));
          ctx.lineTo(x1, priceToY(cloudFast[i]));
          ctx.lineTo(x1, priceToY(cloudMid[i]));
          ctx.lineTo(x0, priceToY(cloudMid[i - 1]));
          ctx.closePath();
          ctx.fill();
          // Outer fill (mid - slow)
          ctx.fillStyle = hexToRgba(baseCol, 0.30);
          ctx.beginPath();
          ctx.moveTo(x0, priceToY(cloudMid[i - 1]));
          ctx.lineTo(x1, priceToY(cloudMid[i]));
          ctx.lineTo(x1, priceToY(cloudSlow[i]));
          ctx.lineTo(x0, priceToY(cloudSlow[i - 1]));
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
        if (showLines) {
          for (let i = Math.max(1, vr.startIdx); i <= vr.endIdx; i++) {
            if (cloudSlow[i] == null || cloudSlow[i - 1] == null) continue;
            ctx.save();
            ctx.strokeStyle = hexToRgba(cloudFast[i] >= cloudSlow[i] ? colBull : colBear, 0.65);
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(indexToX(i - 1), priceToY(cloudSlow[i - 1]));
            ctx.lineTo(indexToX(i), priceToY(cloudSlow[i]));
            ctx.stroke();
            ctx.restore();
          }
        }
      }

      // 2. Order Blocks (Dynamic Flip)
      if (cfg.showOB !== false && showBoxes) {
        const obLb = Math.max(2, Math.min(20, Number(cfg.obLookback) || 5));
        const obs = [];
        for (let i = obLb * 2; i < n; i++) {
          const pivIdx = i - obLb;
          let isH = true, isL = true;
          for (let j = pivIdx - obLb; j <= pivIdx + obLb; j++) {
            if (j === pivIdx || j < 0 || j >= n) continue;
            if (bars[j].h >= bars[pivIdx].h) isH = false;
            if (bars[j].l <= bars[pivIdx].l) isL = false;
          }
          if (isL) {
            const top = Math.max(bars[pivIdx].o, bars[pivIdx].c);
            const bot = bars[pivIdx].l;
            obs.push({ start: pivIdx, top, bot, isBull: true });
            if (obs.length > 12) obs.shift();
          }
          if (isH) {
            const top = bars[pivIdx].h;
            const bot = Math.min(bars[pivIdx].o, bars[pivIdx].c);
            obs.push({ start: pivIdx, top, bot, isBull: false });
            if (obs.length > 12) obs.shift();
          }
          for (const ob of obs) {
            if (ob.isBull && bars[i].c < ob.bot) ob.isBull = false;
            else if (!ob.isBull && bars[i].c > ob.top) ob.isBull = true;
          }
        }
        const xRight = indexToX(Math.min(n - 1, vr.endIdx)) + 16;
        for (const ob of obs) {
          const xL = Math.max(0, indexToX(ob.start));
          const yT = priceToY(ob.top), yB = priceToY(ob.bot);
          const cHex = ob.isBull ? colBull : colBear;
          ctx.save();
          ctx.fillStyle = hexToRgba(cHex, 0.16);
          ctx.strokeStyle = hexToRgba(cHex, 0.65);
          ctx.lineWidth = 1;
          ctx.fillRect(xL, yT, Math.max(6, xRight - xL), Math.max(2, yB - yT));
          ctx.strokeRect(xL, yT, Math.max(6, xRight - xL), Math.max(2, yB - yT));
          ctx.restore();
        }
      }

      // 3. S/R Lines
      if (cfg.showSR && showLines) {
        const srStr = Math.max(3, Math.min(30, Number(cfg.srStrength) || 10));
        const resL = [], supL = [];
        for (let i = srStr * 2; i < n; i++) {
          const pIdx = i - srStr;
          let isH = true, isL = true;
          for (let j = pIdx - srStr; j <= pIdx + srStr; j++) {
            if (j === pIdx || j < 0 || j >= n) continue;
            if (bars[j].h >= bars[pIdx].h) isH = false;
            if (bars[j].l <= bars[pIdx].l) isL = false;
          }
          if (isH) { resL.push({ i: pIdx, p: bars[pIdx].h }); if (resL.length > 6) resL.shift(); }
          if (isL) { supL.push({ i: pIdx, p: bars[pIdx].l }); if (supL.length > 6) supL.shift(); }
        }
        const xRight = indexToX(Math.min(n - 1, vr.endIdx)) + 14;
        for (const ln of [...resL.map(x => ({ ...x, c: colBear })), ...supL.map(x => ({ ...x, c: colBull }))]) {
          const y = priceToY(ln.p);
          ctx.save();
          ctx.strokeStyle = hexToRgba(ln.c, 0.72);
          ctx.lineWidth = 1;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(Math.max(0, indexToX(ln.i)), y);
          ctx.lineTo(xRight, y);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 4. Trend Moving Average & Dashboard Cross Lines
      if (cfg.showMA !== false && showLines) {
        for (let i = Math.max(1, vr.startIdx); i <= vr.endIdx; i++) {
          if (maFilter[i] == null || maFilter[i - 1] == null) continue;
          ctx.save();
          ctx.strokeStyle = hexToRgba(closes[i] >= maFilter[i] ? colBull : colBear, 0.85);
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(indexToX(i - 1), priceToY(maFilter[i - 1]));
          ctx.lineTo(indexToX(i), priceToY(maFilter[i]));
          ctx.stroke();
          ctx.restore();
        }
      }
      if (cfg.showCrossLn && cfg.useMaCross && showLines) {
        const dFast = calcMaType(closes, 20, cfg.dashMaType || 'EMA');
        const dSlow = calcMaType(closes, Number(cfg.dashMaLen) || 200, cfg.dashMaType || 'EMA');
        for (const [arr, col, lw] of [[dFast, '#38bdf8', 1.1], [dSlow, '#f59e0b', 1.7]]) {
          ctx.save();
          ctx.strokeStyle = col;
          ctx.lineWidth = lw;
          ctx.beginPath();
          let st = false;
          for (let i = vr.startIdx; i <= vr.endIdx; i++) {
            if (arr[i] == null) continue;
            const x = indexToX(i), y = priceToY(arr[i]);
            if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
          }
          ctx.stroke();
          ctx.restore();
        }
      }

      // 5. V-Lines & Chaos Trend Line
      if (cfg.showVLines && showLines) {
        for (let i = Math.max(1, vr.startIdx); i <= vr.endIdx; i++) {
          if (vDir[i] !== vDir[i - 1]) continue;
          ctx.save();
          ctx.strokeStyle = vDir[i] === 1 ? colBull : colBear;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(indexToX(i - 1), priceToY(vLine[i - 1]));
          ctx.lineTo(indexToX(i), priceToY(vLine[i]));
          ctx.stroke();
          ctx.restore();
        }
      }
      if (cfg.showChaos && showLines) {
        for (let i = Math.max(1, vr.startIdx); i <= vr.endIdx; i++) {
          ctx.save();
          ctx.strokeStyle = closes[i] >= chaosLine[i] ? colBull : colBear;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.moveTo(indexToX(i - 1), priceToY(chaosLine[i - 1]));
          ctx.lineTo(indexToX(i), priceToY(chaosLine[i]));
          ctx.stroke();
          ctx.restore();
        }
      }

      // 6. Candlestick Colors Overlay
      const candleMode = cfg.candleMode || 'Gradient Cloud';
      if (candleMode !== 'Off') {
        const barStep = vr.endIdx > vr.startIdx ? Math.abs(indexToX(vr.endIdx) - indexToX(vr.startIdx)) / (vr.endIdx - vr.startIdx) : 6;
        const bodyW = Math.max(2, Math.min(12, barStep * 0.62));
        for (let i = vr.startIdx; i <= vr.endIdx; i++) {
          const b = bars[i];
          const isCloudBull = (cloudFast[i] ?? b.c) >= (cloudSlow[i] ?? b.c);
          let col = null;
          if (candleMode === 'Gradient Cloud') col = isCloudBull ? colBull : colBear;
          else if (candleMode === 'V-Lines') col = vDir[i] === 1 ? colBull : colBear;
          else if (candleMode === 'Clean Scalper') {
            const cBull = cloudFast[i] != null && b.c > cloudFast[i] && rsiArr[i] > 53;
            const cBear = cloudFast[i] != null && b.c < cloudFast[i] && rsiArr[i] < 47;
            col = cBull ? colBull : cBear ? colBear : colNeut;
          }
          if (!col) continue;
          const x = indexToX(i), yH = priceToY(b.h), yL = priceToY(b.l), yO = priceToY(b.o), yC = priceToY(b.c);
          ctx.save();
          ctx.strokeStyle = col;
          ctx.fillStyle = col;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, yH);
          ctx.lineTo(x, yL);
          ctx.stroke();
          const topY = Math.min(yO, yC), hBody = Math.max(1.5, Math.abs(yC - yO));
          ctx.fillRect(x - bodyW / 2, topY, bodyW, hBody);
          ctx.restore();
        }
      }

      // 7. Signals (All / Smart / Smart+ / Off) + TP-X + SL/TP Assistant
      const sigType = cfg.sigType || 'Smart Signals';
      const hawksMode = !!cfg.hawksMode;
      let lastSig = null;
      for (let i = 1; i < n; i++) {
        const rawBuy = closes[i - 1] <= xATRTrail[i - 1] && closes[i] > xATRTrail[i];
        const rawSell = closes[i - 1] >= xATRTrail[i - 1] && closes[i] < xATRTrail[i];
        const maOk = maFilter[i] != null;
        const smartBuy = rawBuy && (!maOk || closes[i] > maFilter[i]);
        const smartSell = rawSell && (!maOk || closes[i] < maFilter[i]);
        const cBull = cloudFast[i] != null && cloudSlow[i] != null ? cloudFast[i] >= cloudSlow[i] : true;
        const hasVol = volSma[i] == null || vols[i] >= volSma[i] * 0.8;
        const smartPlusBuy = smartBuy && cBull && closes[i] > vLine[i] && hasVol;
        const smartPlusSell = smartSell && !cBull && closes[i] < vLine[i] && hasVol;
        const hawksBuy = !hawksMode || (bars[i].c > bars[i].o && rsiArr[i] > 50 && rsiArr[i] < 75 && hasVol);
        const hawksSell = !hawksMode || (bars[i].c < bars[i].o && rsiArr[i] < 50 && rsiArr[i] > 25 && hasVol);

        let fBuy = false, fSell = false;
        if (sigType === 'All Signals') { fBuy = rawBuy && hawksBuy; fSell = rawSell && hawksSell; }
        else if (sigType === 'Smart Signals') { fBuy = smartBuy && hawksBuy; fSell = smartSell && hawksSell; }
        else if (sigType === 'Smart+ Signals') { fBuy = smartPlusBuy && hawksBuy; fSell = smartPlusSell && hawksSell; }

        if (fBuy || fSell) {
          lastSig = { i, buy: fBuy, entry: closes[i], atr: atr14Arr[i] || (bars[i].h - bars[i].l) };
          if (showLabels && i >= vr.startIdx && i <= vr.endIdx) {
            const x = indexToX(i);
            const y = fBuy ? priceToY(bars[i].l) + 14 : priceToY(bars[i].h) - 10;
            const txt = sigType === 'Smart+ Signals' ? 'Smart+' : (fBuy ? 'Buy' : 'Sell');
            ctx.save();
            ctx.font = 'bold 8.5px sans-serif';
            const tw = ctx.measureText(txt).width + 10;
            ctx.fillStyle = fBuy ? colBull : colBear;
            ctx.beginPath();
            if (ctx.roundRect) ctx.roundRect(x - tw / 2, y - 8, tw, 15, 4);
            else ctx.rect(x - tw / 2, y - 8, tw, 15);
            ctx.fill();
            ctx.fillStyle = fBuy ? '#000000' : '#ffffff';
            ctx.fillText(txt, x - tw / 2 + 5, y + 3);
            ctx.restore();
          }
        }

        if (cfg.showTPX !== false && showLabels && i >= vr.startIdx && i <= vr.endIdx) {
          const spanBar = Math.max(1e-9, bars[i].h - bars[i].l);
          const tpxBear = trailDir[i] === 1 && rsiArr[i] > 72 && bars[i].c < bars[i].h - spanBar * 0.3;
          const tpxBull = trailDir[i] === -1 && rsiArr[i] < 28 && bars[i].c > bars[i].l + spanBar * 0.3;
          if (tpxBear || tpxBull) {
            const x = indexToX(i), y = tpxBear ? priceToY(bars[i].h) - 14 : priceToY(bars[i].l) + 16;
            ctx.save();
            ctx.fillStyle = tpxBear ? '#fb923c' : '#22d3ee';
            ctx.font = 'bold 8px monospace';
            ctx.fillText('✕TP', x - 9, y);
            ctx.restore();
          }
        }
      }

      if (cfg.showSLTP && lastSig) {
        const mult = Math.max(0.5, Math.min(5, Number(cfg.sltpMult) || 1.5));
        const slDist = lastSig.atr * mult;
        const entryP = lastSig.entry;
        const slP = lastSig.buy ? entryP - slDist : entryP + slDist;
        const tp1P = lastSig.buy ? entryP + slDist : entryP - slDist;
        const tp2P = lastSig.buy ? entryP + slDist * 2 : entryP - slDist * 2;
        const x1 = Math.max(0, indexToX(lastSig.i));
        const x2 = Math.min(w - 50, indexToX(Math.min(n - 1, vr.endIdx)) + 36);
        const yE = priceToY(entryP), ySL = priceToY(slP), yTP1 = priceToY(tp1P), yTP2 = priceToY(tp2P);
        if (x2 > x1) {
          ctx.save();
          if (showBoxes) {
            ctx.fillStyle = hexToRgba(colBear, 0.12);
            ctx.fillRect(x1, Math.min(yE, ySL), x2 - x1, Math.abs(ySL - yE));
            ctx.fillStyle = hexToRgba(colBull, 0.12);
            ctx.fillRect(x1, Math.min(yE, yTP2), x2 - x1, Math.abs(yTP2 - yE));
          }
          if (showLines) {
            for (const [yy, cc, dash] of [[yE, '#94a3b8', []], [ySL, colBear, []], [yTP1, colBull, [4, 3]], [yTP2, colBull, []]]) {
              ctx.strokeStyle = cc; ctx.lineWidth = 1.3; ctx.setLineDash(dash);
              ctx.beginPath(); ctx.moveTo(x1, yy); ctx.lineTo(x2, yy); ctx.stroke();
            }
            ctx.setLineDash([]);
          }
          if (showLabels) {
            ctx.font = 'bold 8px monospace';
            for (const [yy, lbl, cc] of [[yE, 'Entry ' + fmtPrice(entryP), '#cbd5e1'], [ySL, 'SL ' + fmtPrice(slP), colBear], [yTP1, 'TP1 ' + fmtPrice(tp1P), colBull], [yTP2, 'TP2 ' + fmtPrice(tp2P), colBull]]) {
              ctx.fillStyle = cc; ctx.fillText(lbl, x2 + 3, yy + 3);
            }
          }
          ctx.restore();
        }
      }

      // 8. Trend Dashboard (MTF + Average + Volume)
      if (cfg.showDash !== false) {
        const dMaType = cfg.dashMaType || 'EMA';
        const dMaLen = Math.max(1, Number(cfg.dashMaLen) || 200);
        const useCross = !!cfg.useMaCross;
        const tfMsBase = n >= 2 ? Math.max(60000, Math.abs(bars[n - 1].t - bars[n - 2].t)) : 900000;
        const aggTrend = (targetMin) => {
          const factor = Math.max(1, Math.round((targetMin * 60000) / tfMsBase));
          const agg = [];
          for (let i = 0; i < n; i += factor) {
            const slice = bars.slice(i, i + factor);
            if (slice.length) agg.push(slice[slice.length - 1].c);
          }
          const seq = agg.length >= 25 ? agg : closes;
          const sMa = calcMaType(seq, Math.min(dMaLen, Math.max(5, seq.length - 1)), dMaType);
          const fMa = calcMaType(seq, Math.min(20, Math.max(3, seq.length - 1)), dMaType);
          const li = seq.length - 1;
          if (useCross) return (fMa[li] ?? seq[li]) >= (sMa[li] ?? seq[li]) ? 1 : -1;
          return seq[li] >= (sMa[li] ?? seq[li]) ? 1 : -1;
        };
        const tfCfgList = [
          ['tf1m', '1 Minute', 1], ['tf2m', '2 Minutes', 2], ['tf3m', '3 Minutes', 3],
          ['tf5m', '5 Minutes', 5], ['tf10m', '10 Minutes', 10], ['tf15m', '15 Minutes', 15],
          ['tf30m', '30 Minutes', 30], ['tf1h', '1 Hour', 60], ['tf4h', '4 Hours', 240], ['tf1d', 'Daily', 1440],
        ];
        const rowsDash = [];
        let bullCnt = 0, totCnt = 0;
        for (const [key, lbl, mins] of tfCfgList) {
          if (!cfg[key]) continue;
          const dirT = aggTrend(mins);
          totCnt++;
          if (dirT === 1) bullCnt++;
          if (cfg.showTFs !== false) rowsDash.push({ k: lbl, v: dirT === 1 ? '▲ Bullish' : '▼ Bearish', c: dirT === 1 ? colBull : colBear });
        }
        if (cfg.showAvg !== false && totCnt > 0) {
          const avgDir = bullCnt > totCnt / 2 ? 1 : bullCnt < totCnt / 2 ? -1 : 0;
          rowsDash.push({
            k: 'Average',
            v: avgDir === 1 ? `▲ UP (${bullCnt}/${totCnt})` : avgDir === -1 ? `▼ DOWN (${totCnt - bullCnt}/${totCnt})` : '— NEUTRAL',
            c: avgDir === 1 ? colBull : avgDir === -1 ? colBear : '#94a3b8',
          });
        }
        if (cfg.showVol !== false) {
          const vrLast = volSma[n - 1] > 0 ? vols[n - 1] / volSma[n - 1] : 1;
          const dots = vrLast >= 1.8 ? 4 : vrLast >= 1.3 ? 3 : vrLast >= 0.95 ? 2 : vrLast >= 0.65 ? 1 : 0;
          rowsDash.push({ k: 'Volume', v: dots > 0 ? '● '.repeat(dots).trim() : '—', c: dots > 0 ? colBull : '#94a3b8' });
        }

        const sz = cfg.dashSizeIn || 'Small';
        const rowH = sz === 'Tiny' ? 12 : sz === 'Normal' ? 16 : sz === 'Large' ? 18 : 14;
        const fontPx = sz === 'Tiny' ? 7.5 : sz === 'Normal' ? 9.5 : sz === 'Large' ? 10.5 : 8.5;
        const boxW = sz === 'Tiny' ? 132 : sz === 'Normal' ? 164 : sz === 'Large' ? 182 : 148;
        const boxH = 18 + rowsDash.length * rowH + 6;
        const chH = ctx.canvas ? ctx.canvas.height : 320;
        const pos = cfg.dashPosIn || 'Top Right';
        const dx = pos.includes('Left') ? 8 : Math.max(8, w - boxW - 56);
        const dy = pos.includes('Bottom') ? Math.max(8, chH - boxH - 26) : 8;

        ctx.save();
        ctx.fillStyle = hexToRgba(colDashBg, 0.90);
        ctx.strokeStyle = 'rgba(148,163,184,0.35)';
        ctx.lineWidth = 1;
        if (ctx.roundRect) { ctx.beginPath(); ctx.roundRect(dx, dy, boxW, boxH, 6); ctx.fill(); ctx.stroke(); }
        else { ctx.fillRect(dx, dy, boxW, boxH); ctx.strokeRect(dx, dy, boxW, boxH); }
        ctx.fillStyle = '#ffffff';
        ctx.font = `bold ${fontPx}px sans-serif`;
        ctx.fillText('Million Moves V5', dx + 7, dy + 13);
        ctx.fillStyle = '#94a3b8';
        ctx.font = `${fontPx - 1}px monospace`;
        const hdrR = useCross ? 'MA Cross' : `${dMaLen} ${dMaType}`;
        ctx.fillText(hdrR, dx + boxW - ctx.measureText(hdrR).width - 6, dy + 13);

        rowsDash.forEach((rw, idx) => {
          const ry = dy + 24 + idx * rowH;
          ctx.fillStyle = colDashTxt;
          ctx.font = `${fontPx}px sans-serif`;
          ctx.fillText(rw.k, dx + 7, ry);
          ctx.fillStyle = rw.c;
          ctx.font = `bold ${fontPx}px monospace`;
          ctx.fillText(rw.v, dx + boxW - ctx.measureText(rw.v).width - 6, ry);
        });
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
      if (spec.mode === 'pine_runtime' && window.__aluPineEngine && typeof window.__aluPineEngine.renderOverlay === 'function') {
        try { window.__aluPineEngine.renderOverlay(ctx, item, bars, vr, helpers); } catch (e) {}
        continue;
      }
      const mods = new Set(Array.isArray(spec.modules) ? spec.modules.map((m) => String(m).toUpperCase()) : []);
      if (spec.zones && spec.zones.enabled) {
        const zt = String(spec.zones.type || '').toUpperCase();
        if (zt === 'SUPPLY_DEMAND' || zt === 'OB' || zt === 'SD' || zt === 'SND') mods.add('SUPPLY_DEMAND');
        else if (zt === 'FVG') mods.add('FVG');
        else if (zt === 'SWING_SR' || zt === 'SR' || zt === 'SNR') mods.add('SWING_SR');
        else if (zt === 'SMC') mods.add('MARKET_STRUCTURE');
      }
      if (spec.structure && spec.structure.enabled) mods.add('MARKET_STRUCTURE');
      // Kompatibilitas mundur untuk My Indi lama yang sudah tersimpan dengan nama zona/struktur
      if (!mods.size) {
        const nm = String(item.name || '').toLowerCase();
        if (/supply|demand|order\s*block|\bsnd\b|s&d/.test(nm)) mods.add('SUPPLY_DEMAND');
        if (/market\s*struct|struktur|\bsmc\b|\bbos\b|\bchoch\b/.test(nm)) mods.add('MARKET_STRUCTURE');
        if (/\bfvg\b|fair\s*value/.test(nm)) mods.add('FVG');
        if (/liquid|bsl|ssl|\bidm\b/.test(nm)) mods.add('LIQUIDITY');
        if (/support|resistance|\bsnr\b/.test(nm)) mods.add('SWING_SR');
      }
      if (mods.has('SUPPLY_DEMAND')) renderVipIndicator(ctx, 'aplus_snd', bars, vr, helpers);
      if (mods.has('MARKET_STRUCTURE')) renderVipIndicator(ctx, 'lux_smc', bars, vr, helpers);
      if (mods.has('FVG')) renderVipIndicator(ctx, 'msnr_cisd', bars, vr, helpers);
      if (mods.has('LIQUIDITY')) renderVipIndicator(ctx, 'liq_idm', bars, vr, helpers);
      if (mods.has('SWING_SR')) renderVipIndicator(ctx, 'snr_mtf', bars, vr, helpers);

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

  window.__aluRenderBotVipIndicators = function (ctx, bars, vr, helpers, execMode) {
    if (!ctx || !Array.isArray(bars) || bars.length < 20 || !vr || !helpers) return;
    const types = ['lux_smc', 'aplus_snd', 'msnr_cisd', 'liq_idm'];
    for (const tp of types) {
      try {
        renderVipIndicator(ctx, tp, bars, vr, helpers);
      } catch (e) {}
    }
  };

  window.__aluRenderCustomSubPane = function (ctx, item, topY, subH, w, vr, bars, helpers) {
    const spec = item.spec || {};
    if (spec.mode === 'pine_runtime' && window.__aluPineEngine && typeof window.__aluPineEngine.renderSubPane === 'function') {
      try { window.__aluPineEngine.renderSubPane(ctx, item, topY, subH, w, vr, bars, helpers); } catch (e) {}
      return;
    }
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
            <button type="button" data-f-cfg="${esc(item.id)}" title="Setting TradingView UI" style="padding:3px 7px;border-radius:6px;border:1px solid #334155;background:#0f172a;color:#38bdf8;font-size:10px;font-weight:800;cursor:pointer;">⚙</button>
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
    box.querySelectorAll('[data-f-cfg]').forEach((b) => {
      b.onclick = () => {
        if (typeof window.__aluOpenCustomIndSettingsModal === 'function') {
          window.__aluOpenCustomIndSettingsModal(b.dataset.fCfg);
        }
      };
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
      if (mode === 'convert_pine' && !isRevision && window.__aluPineEngine && typeof window.__aluPineEngine.compile === 'function') {
        const compiled = window.__aluPineEngine.compile(pineCode);
        if (compiled && compiled.ok) {
          pendingDraft = {
            name: compiled.name,
            summary: compiled.summary,
            pineCode,
            spec: compiled.spec,
            userCfg: compiled.userCfg,
          };
          previewIndicator = {
            id: 'preview-tmp',
            name: pendingDraft.name || 'Pine Indicator',
            pineCode,
            spec: pendingDraft.spec,
            userCfg: pendingDraft.userCfg,
            active: true,
          };
          if (window.__aluChartTab && typeof window.__aluChartTab.redraw === 'function') {
            window.__aluChartTab.redraw();
          }
          modal.querySelector('#cz-cmi-resname').textContent = pendingDraft.name || 'Custom Indicator';
          modal.querySelector('#cz-cmi-ressum').textContent = pendingDraft.summary || '';
          modal.querySelector('#cz-cmi-rescode').textContent = pineCode;
          modal.querySelector('#cz-cmi-result').style.display = 'flex';
          modal.querySelector('#cz-cmi-revbox').style.display = 'none';
          return;
        }
      }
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
      userCfg: pendingDraft.userCfg || null,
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

    const grp = (title) =>
      `<div style="font-size:10px;font-weight:800;letter-spacing:0.6px;text-transform:uppercase;color:#787b86;padding:10px 2px 4px;">${title}</div>`;

    const row = (label, ctrl) =>
      `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 4px;">
        <span style="font-size:12px;color:#d1d4dc;flex:1;">${label}</span>
        <div style="display:flex;align-items:center;gap:6px;">${ctrl}</div>
      </div>`;

    const sel = (k, opts, val) =>
      `<select data-vcfg="${k}" style="background:#1e222d;color:#d1d4dc;border:1px solid #363a45;border-radius:6px;padding:5px 8px;font-size:11.5px;outline:none;">
        ${opts.map(o => `<option value="${o}" ${String(val) === String(o) ? 'selected' : ''}>${o}</option>`).join('')}
      </select>`;

    const num = (k, val, step = '1', min = '0', max = '999') =>
      `<input type="number" data-vcfg="${k}" value="${val}" step="${step}" min="${min}" max="${max}" style="width:68px;background:#1e222d;color:#d1d4dc;border:1px solid #363a45;border-radius:6px;padding:5px 8px;font-size:11.5px;text-align:right;outline:none;">`;

    const chk = (k, label, val) =>
      `<label style="display:flex;align-items:center;gap:8px;padding:6px 4px;cursor:pointer;">
        <input type="checkbox" data-vcfg="${k}" ${val ? 'checked' : ''} style="width:15px;height:15px;accent-color:#2962ff;cursor:pointer;">
        <span style="font-size:12px;color:#d1d4dc;">${label}</span>
      </label>`;

    const chkCtrl = (k, label, val, ctrl) =>
      `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 4px;">
        <label style="display:flex;align-items:center;gap:8px;cursor:pointer;flex:1;">
          <input type="checkbox" data-vcfg="${k}" ${val ? 'checked' : ''} style="width:15px;height:15px;accent-color:#2962ff;cursor:pointer;">
          <span style="font-size:12px;color:#d1d4dc;">${label}</span>
        </label>
        <div style="display:flex;align-items:center;gap:6px;">${ctrl}</div>
      </div>`;

    const col = (k, val) =>
      `<input type="color" data-vcfg="${k}" value="${val}" style="width:26px;height:26px;padding:1px;border-radius:6px;border:1px solid #363a45;background:#1e222d;cursor:pointer;">`;

    let inputFields = '';
    if (vipId === 'vip-lux-smc') {
      inputFields = [
        grp('Smart Money Concepts'),
        row('Mode', sel('mode', ['Historical', 'Present'], cfg.mode)),
        row('Style', sel('style', ['Colored', 'Monochrome'], cfg.style)),
        chk('colorCandles', 'Color Candles', cfg.colorCandles),

        grp('Real Time Internal Structure'),
        chk('showIntStruct', 'Show Internal Structure', cfg.showIntStruct),
        row('Bullish Structure', sel('intBullFilter', ['All', 'BOS', 'CHoCH'], cfg.intBullFilter) + col('intBullColor', cfg.intBullColor)),
        row('Bearish Structure', sel('intBearFilter', ['All', 'BOS', 'CHoCH'], cfg.intBearFilter) + col('intBearColor', cfg.intBearColor)),
        chk('confluenceFilter', 'Confluence Filter', cfg.confluenceFilter),
        row('Internal Label Size', sel('intLabelSize', ['tiny', 'small', 'normal'], cfg.intLabelSize)),

        grp('Real Time Swing Structure'),
        chk('showSwingStruct', 'Show Swing Structure', cfg.showSwingStruct),
        row('Bullish Structure', sel('swingBullFilter', ['All', 'BOS', 'CHoCH'], cfg.swingBullFilter) + col('swingBullColor', cfg.swingBullColor)),
        row('Bearish Structure', sel('swingBearFilter', ['All', 'BOS', 'CHoCH'], cfg.swingBearFilter) + col('swingBearColor', cfg.swingBearColor)),
        row('Swing Label Size', sel('swingLabelSize', ['tiny', 'small', 'normal'], cfg.swingLabelSize)),
        chkCtrl('showSwingPoints', 'Show Swings Points', cfg.showSwingPoints, num('swingLen', cfg.swingLen, 1, 10, 100)),
        chk('showStrongWeak', 'Show Strong/Weak High/Low', cfg.showStrongWeak),

        grp('Order Blocks'),
        chkCtrl('showIntOB', 'Internal Order Blocks', cfg.showIntOB, num('intObCount', cfg.intObCount, 1, 1, 20)),
        chkCtrl('showSwingOB', 'Swing Order Blocks', cfg.showSwingOB, num('swingObCount', cfg.swingObCount, 1, 1, 20)),
        row('Order Block Filter', sel('obFilter', ['Atr', 'Cumulative Mean Range'], cfg.obFilter)),
        row('Order Block Mitigation', sel('obMitigation', ['High/Low', 'Close'], cfg.obMitigation)),
        row('Internal Bullish OB', col('intBullObColor', cfg.intBullObColor)),
        row('Internal Bearish OB', col('intBearObColor', cfg.intBearObColor)),
        row('Swing Bullish OB', col('swingBullObColor', cfg.swingBullObColor)),
        row('Swing Bearish OB', col('swingBearObColor', cfg.swingBearObColor)),

        grp('EQH/EQL'),
        chk('showEqhl', 'Equal High/Low', cfg.showEqhl),
        row('Bars Confirmation', num('eqhlBars', cfg.eqhlBars, 1, 1, 10)),
        row('Threshold', num('eqhlThreshold', cfg.eqhlThreshold, 0.05, 0.01, 2.0)),
        row('Label Size', sel('eqhlLabelSize', ['tiny', 'small', 'normal'], cfg.eqhlLabelSize)),

        grp('Fair Value Gaps'),
        chk('showFvg', 'Fair Value Gaps', cfg.showFvg),
        chk('fvgAutoThresh', 'Auto Threshold', cfg.fvgAutoThresh),
        row('Timeframe', sel('fvgTimeframe', ['Chart', '15m', '1h', '4h', '1D'], cfg.fvgTimeframe)),
        row('Bullish FVG', col('fvgBullColor', cfg.fvgBullColor)),
        row('Bearish FVG', col('fvgBearColor', cfg.fvgBearColor)),
        row('Extend FVG', num('fvgExtend', cfg.fvgExtend, 1, 1, 20)),

        grp('Highs & Lows MTF'),
        chkCtrl('showDailyHL', 'Daily (PDH / PDL)', cfg.showDailyHL, sel('dailyStyle', ['Solid', 'Dashed', 'Dotted'], cfg.dailyStyle) + col('dailyColor', cfg.dailyColor)),
        chkCtrl('showWeeklyHL', 'Weekly (PWH / PWL)', cfg.showWeeklyHL, sel('weeklyStyle', ['Solid', 'Dashed', 'Dotted'], cfg.weeklyStyle) + col('weeklyColor', cfg.weeklyColor)),
        chkCtrl('showMonthlyHL', 'Monthly (PMH / PML)', cfg.showMonthlyHL, sel('monthlyStyle', ['Solid', 'Dashed', 'Dotted'], cfg.monthlyStyle) + col('monthlyColor', cfg.monthlyColor)),

        grp('Premium / Discount Zones'),
        chk('showPD', 'Premium/Discount Zones', cfg.showPD),
        row('Premium Zone', col('premiumColor', cfg.premiumColor)),
        row('Equilibrium Zone', col('eqColor', cfg.eqColor)),
        row('Discount Zone', col('discountColor', cfg.discountColor)),
      ].join('');
    } else if (vipId === 'vip-msnr-cisd') {
      inputFields = [
        grp('MSNR + CISD + FVG + TDO'),
        row('MSNR Pivot Length', num('pivotLen', cfg.pivotLen, 1, 2, 15)),
        chk('showMsnr', 'MSNR A/V-Shape', cfg.showMsnr),
        chk('showCisd', '+CISD / -CISD', cfg.showCisd),
        chk('showFvg', 'FVG Aktif', cfg.showFvg),
        chkCtrl('showTdo', 'TDO WIB (Jam)', cfg.showTdo, num('tdoHour', cfg.tdoHour, 1, 0, 23)),
        grp('Colors'),
        row('MSNR High (A)', col('msnrHighColor', cfg.msnrHighColor)),
        row('MSNR Low (V)', col('msnrLowColor', cfg.msnrLowColor)),
        row('+CISD Color', col('plusCisdColor', cfg.plusCisdColor)),
        row('-CISD Color', col('minusCisdColor', cfg.minusCisdColor)),
        row('Bullish FVG', col('fvgBullColor', cfg.fvgBullColor)),
        row('Bearish FVG', col('fvgBearColor', cfg.fvgBearColor)),
        row('FVG Opacity %', num('fvgOpacity', cfg.fvgOpacity, 1, 0, 80)),
        row('TDO Line Color', col('tdoColor', cfg.tdoColor)),
      ].join('');
    } else if (vipId === 'vip-liq-idm') {
      inputFields = [
        grp('Liquidity & Inducements'),
        row('BSL / SSL Pivot Length', num('liqPivotLen', cfg.liqPivotLen, 1, 2, 15)),
        row('Grab / Sweep Pivot Length', num('grabPivotLen', cfg.grabPivotLen, 1, 2, 10)),
        chk('showBslSsl', 'BSL & SSL', cfg.showBslSsl),
        chk('showGrabs', 'Grab ($$$) & Sweep ($)', cfg.showGrabs),
        chk('showIdm', 'Retracement IDM', cfg.showIdm),
        grp('Colors'),
        row('BSL Line Color', col('bslColor', cfg.bslColor)),
        row('SSL Line Color', col('sslColor', cfg.sslColor)),
        row('Bullish Grab ($$$)', col('grabBullColor', cfg.grabBullColor)),
        row('Bearish Grab ($$$)', col('grabBearColor', cfg.grabBearColor)),
        row('IDM Line Color', col('idmColor', cfg.idmColor)),
      ].join('');
    } else if (vipId === 'vip-aplus-snd') {
      inputFields = [
        grp('Institutional Detection'),
        row('ATR Length', num('atrLen', cfg.atrLen, 1, 1, 100)),
        row('Displacement Multiplier', num('dispMult', cfg.dispMult, 0.5, 1.0, 10)),
        row('Min Vol Ratio', num('minVol', cfg.minVol, 0.1, 0.5, 10)),
        row('Trend Filter (EMA)', num('emaFilter', cfg.emaFilter, 1, 5, 500)),
        grp('Risk Management'),
        row('Target Risk:Reward', num('minRR', cfg.minRR, 0.1, 1.0, 20)),
        row('SL Buffer (ATR)', num('slAtrMult', cfg.slAtrMult, 0.1, 0.0, 10)),
        row('Entry Depth %', num('entryOffset', cfg.entryOffset, 10, 0, 100)),
        grp('Visuals & Stats'),
        chk('hideMitigated', 'Hide Mitigated Zones', cfg.hideMitigated),
        chk('showDash', 'Show Performance Dashboard', cfg.showDash),
        chk('showLevels', 'Show Signal Levels', cfg.showLevels),
        grp('Style & Colors'),
        row('Demand Color', col('demandColor', cfg.demandColor)),
        row('Supply Color', col('supplyColor', cfg.supplyColor)),
        row('Zone Fill Opacity %', num('zoneOpacity', cfg.zoneOpacity, 1, 0, 100)),
        row('Zone Border Opacity %', num('borderOpacity', cfg.borderOpacity, 1, 0, 100)),
        row('Buy Signal', col('buySignalColor', cfg.buySignalColor)),
        row('Sell Signal', col('sellSignalColor', cfg.sellSignalColor)),
        row('EMA Color', col('emaColor', cfg.emaColor)),
        row('Entry Level', col('entryColor', cfg.entryColor)),
        row('TP Level', col('tpColor', cfg.tpColor)),
        row('SL Level', col('slColor', cfg.slColor)),
        row('Signal Line Width', num('lvlWidth', cfg.lvlWidth, 1, 1, 5)),
      ].join('');
    } else if (vipId === 'vip-alu-ribbon') {
      inputFields = [
        grp('EMA Ribbon Setup'),
        chk('showRibbon', 'Tampilkan EMA Ribbon', cfg.showRibbon),
        chk('autoRibbon', 'Mode Otomatis (sesuai timeframe)', cfg.autoRibbon),
        row('EMA Start Manual', num('manualStart', cfg.manualStart, 1, 1, 200)),
        row('Step Manual', num('manualStep', cfg.manualStep, 1, 1, 50)),
        grp('Sinyal & Trade Logic'),
        chk('showSignal', 'Tampilkan Sinyal (BUY/SELL, Entry, SL, TP)', cfg.showSignal),
        row('Risk to Reward Ratio', num('rrRatio', cfg.rrRatio, 0.1, 0.5, 10)),
        row('Jumlah Level TP (1–10)', num('tpSteps', cfg.tpSteps, 1, 1, 10)),
        row('Swing Lookback', num('swingLookback', cfg.swingLookback, 1, 2, 50)),
        grp('Style & Dashboard MTF'),
        chk('showMtfDash', 'Tampilkan Panel MTF & PnL', cfg.showMtfDash),
        row('Bullish / BUY Color', col('bullColor', cfg.bullColor)),
        row('Bearish / SELL Color', col('bearColor', cfg.bearColor)),
        row('Entry Line Color', col('entryColor', cfg.entryColor)),
        row('Stop Loss Color', col('slColor', cfg.slColor)),
        row('Target TP Color', col('tpColor', cfg.tpColor)),
      ].join('');
    } else if (vipId === 'vip-mm-algo-v5') {
      inputFields = [
        grp('═══ Signal Settings ═══'),
        row('Sensitivity', num('sens', cfg.sens, 0.1, 0.5, 10.0)),
        row('Signal Type', sel('sigType', ['All Signals', 'Smart Signals', 'Smart+ Signals', 'Turn Signals Off'], cfg.sigType)),
        chk('hawksMode', '1M Hawks Strategy (Scalping Filter)', cfg.hawksMode),
        chk('showTPX', 'Show TP-X (Take Profit Exhaustion)', cfg.showTPX),

        grp('═══ Overlays & Visuals ═══'),
        chk('showCloud', 'Gradient Cloud', cfg.showCloud),
        chk('showSR', 'S/R Lines (Support & Resistance)', cfg.showSR),
        row('S/R Pivot Strength', num('srStrength', cfg.srStrength, 1, 3, 30)),
        chk('showChaos', 'Chaos Trend Line', cfg.showChaos),
        chk('showOB', 'Order Blocks (Dynamic Flip)', cfg.showOB),
        row('Order Block Pivot Length', num('obLookback', cfg.obLookback, 1, 2, 20)),
        chk('showMA', 'Moving Average (Trend Filter)', cfg.showMA),
        row('MA Length', num('maLen', cfg.maLen, 1, 1, 500)),
        row('MA Type', sel('maType', ['EMA', 'SMA', 'WMA', 'RMA'], cfg.maType)),
        chk('showVLines', 'V-Lines', cfg.showVLines),
        row('V-Lines Density', num('vDensity', cfg.vDensity, 1, 1, 10)),
        row('Candlestick Colors', sel('candleMode', ['Off', 'Gradient Cloud', 'V-Lines', 'Clean Scalper'], cfg.candleMode)),

        grp('═══ SL / Take Profit Lines ═══'),
        chk('showSLTP', 'Enable SL/Take Profit Lines', cfg.showSLTP),
        row('SL/TP Range Multiplier', num('sltpMult', cfg.sltpMult, 0.1, 0.5, 5.0)),

        grp('═══ Trend Dashboard ═══'),
        chk('showDash', 'Show Dashboard', cfg.showDash),
        row('Dashboard Position', sel('dashPosIn', ['Top Right', 'Top Left', 'Bottom Right', 'Bottom Left'], cfg.dashPosIn)),
        row('Dashboard Size', sel('dashSizeIn', ['Tiny', 'Small', 'Normal', 'Large'], cfg.dashSizeIn)),
        row('Dashboard MA Type', sel('dashMaType', ['EMA', 'SMA', 'WMA', 'RMA'], cfg.dashMaType)),
        row('Dashboard MA Length', num('dashMaLen', cfg.dashMaLen, 1, 1, 500)),
        chk('useMaCross', 'Use MA Cross', cfg.useMaCross),
        chk('showCrossLn', 'Show MA Cross Lines on Chart', cfg.showCrossLn),
        chk('showTFs', 'Show Timeframes', cfg.showTFs),
        chk('showAvg', 'Show Average', cfg.showAvg),
        chk('showVol', 'Show Volume', cfg.showVol),
        chk('tf1m', 'TF 1m', cfg.tf1m),
        chk('tf2m', 'TF 2m', cfg.tf2m),
        chk('tf3m', 'TF 3m', cfg.tf3m),
        chk('tf5m', 'TF 5m', cfg.tf5m),
        chk('tf10m', 'TF 10m', cfg.tf10m),
        chk('tf15m', 'TF 15m', cfg.tf15m),
        chk('tf30m', 'TF 30m', cfg.tf30m),
        chk('tf1h', 'TF 1H', cfg.tf1h),
        chk('tf4h', 'TF 4H', cfg.tf4h),
        chk('tf1d', 'TF 1D', cfg.tf1d),

        grp('═══ Style & Colors ═══'),
        row('Bullish Color', col('colBull', cfg.colBull)),
        row('Bearish Color', col('colBear', cfg.colBear)),
        row('Neutral / Undecided Color', col('colNeut', cfg.colNeut)),
        row('Dashboard Background', col('colDashBg', cfg.colDashBg)),
        row('Dashboard Text', col('colDashTxt', cfg.colDashTxt)),
      ].join('');
    }

    const corakFields = [
      grp('Objek Grafis'),
      chk('corakBoxes', 'Kotak (Order Block / FVG / Zona)', cfg.corakBoxes !== false),
      chk('corakLabels', 'Label panel (BOS / CHoCH / PDH / EQH)', cfg.corakLabels !== false),
      chk('corakLines', 'Baris (Garis Struktur & Level)', cfg.corakLines !== false),
    ].join('');

    const visFields = [
      grp('Visibilitas Timeframe'),
      chk('visMenit', 'Menit (M1 – M30)', cfg.visMenit !== false),
      chk('visJam', 'Jam (H1 – H4)', cfg.visJam !== false),
      chk('visHari', 'Hari (Daily)', cfg.visHari !== false),
      chk('visMinggu', 'Minggu (Weekly)', cfg.visMinggu !== false),
    ].join('');

    modal = document.createElement('div');
    modal.id = 'czVipSettingsModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:99999;background:rgba(2,6,23,0.82);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;';
    modal.innerHTML = `
      <div style="width:100%;max-width:390px;max-height:88vh;background:#131722;border:1px solid #2a2e39;border-radius:12px;color:#d1d4dc;display:flex;flex-direction:column;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,0.85);">
        <!-- Header -->
        <div style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px 10px;">
          <strong style="font-size:15px;font-weight:700;color:#f0f3fa;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(def.name)}</strong>
          <button type="button" id="cz-vs-close" style="background:transparent;color:#787b86;border:none;font-size:18px;line-height:1;padding:2px 6px;cursor:pointer;">✕</button>
        </div>

        <!-- Tabs TradingView: Input | Corak | Visibilitas -->
        <div style="display:flex;gap:18px;padding:0 16px;border-bottom:1px solid #2a2e39;">
          <button type="button" data-tv-tab="input" style="background:none;border:none;border-bottom:2px solid #f0f3fa;color:#f0f3fa;padding:8px 2px;font-size:13px;font-weight:600;cursor:pointer;">Input</button>
          <button type="button" data-tv-tab="corak" style="background:none;border:none;border-bottom:2px solid transparent;color:#787b86;padding:8px 2px;font-size:13px;font-weight:600;cursor:pointer;">Corak</button>
          <button type="button" data-tv-tab="vis" style="background:none;border:none;border-bottom:2px solid transparent;color:#787b86;padding:8px 2px;font-size:13px;font-weight:600;cursor:pointer;">Visibilitas</button>
        </div>

        <!-- Body -->
        <div style="flex:1;overflow-y:auto;padding:8px 16px 14px;">
          <div id="cz-tv-pane-input" style="display:flex;flex-direction:column;gap:2px;">${inputFields}</div>
          <div id="cz-tv-pane-corak" style="display:none;flex-direction:column;gap:2px;">${corakFields}</div>
          <div id="cz-tv-pane-vis" style="display:none;flex-direction:column;gap:2px;">${visFields}</div>
        </div>

        <!-- Footer TradingView: Reset (...) | Batal | Ok -->
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-top:1px solid #2a2e39;background:#131722;">
          <button type="button" id="cz-vs-reset" title="Reset ke Pengaturan Awal" style="background:transparent;border:1px solid #363a45;color:#d1d4dc;border-radius:6px;padding:6px 12px;font-size:12px;font-weight:700;cursor:pointer;">••• Reset</button>
          <div style="display:flex;gap:8px;">
            <button type="button" id="cz-vs-cancel" style="background:transparent;border:1px solid #363a45;color:#d1d4dc;border-radius:6px;padding:7px 16px;font-size:12.5px;font-weight:600;cursor:pointer;">Batal</button>
            <button type="button" id="cz-vs-save" style="background:#f0f3fa;border:none;color:#131722;border-radius:6px;padding:7px 20px;font-size:12.5px;font-weight:700;cursor:pointer;">Ok</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelectorAll('[data-tv-tab]').forEach(btn => {
      btn.onclick = () => {
        const t = btn.dataset.tvTab;
        modal.querySelectorAll('[data-tv-tab]').forEach(b => {
          const act = b.dataset.tvTab === t;
          b.style.color = act ? '#f0f3fa' : '#787b86';
          b.style.borderBottomColor = act ? '#f0f3fa' : 'transparent';
        });
        modal.querySelector('#cz-tv-pane-input').style.display = t === 'input' ? 'flex' : 'none';
        modal.querySelector('#cz-tv-pane-corak').style.display = t === 'corak' ? 'flex' : 'none';
        modal.querySelector('#cz-tv-pane-vis').style.display = t === 'vis' ? 'flex' : 'none';
      };
    });

    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    modal.querySelector('#cz-vs-close').onclick = () => modal.remove();
    modal.querySelector('#cz-vs-cancel').onclick = () => modal.remove();
    modal.querySelector('#cz-vs-reset').onclick = () => {
      saveVipCfg(vipId, Object.assign({}, VIP_DEFAULTS[vipId] || {}));
      modal.remove();
      window.__aluOpenVipSettingsModal(vipId);
    };
    modal.querySelector('#cz-vs-save').onclick = () => {
      const next = Object.assign({}, cfg);
      modal.querySelectorAll('[data-vcfg]').forEach(el => {
        const k = el.dataset.vcfg;
        if (el.type === 'checkbox') next[k] = el.checked;
        else if (el.type === 'color' || el.tagName === 'SELECT') next[k] = el.value;
        else next[k] = parseFloat(el.value) || 0;
      });
      saveVipCfg(vipId, next);
      modal.remove();
    };
  };

  window.__aluOpenCustomIndSettingsModal = function (indId) {
    const list = loadMyIndicators();
    const idx = list.findIndex((x) => x.id === indId);
    const item = idx >= 0 ? list[idx] : (previewIndicator && previewIndicator.id === indId ? previewIndicator : null);
    if (!item) return;

    // Ensure parsed schema exists if pineCode is present
    if (item.pineCode && window.__aluPineEngine && (!item.spec || !item.spec.inputsSchema)) {
      const comp = window.__aluPineEngine.compile(item.pineCode);
      if (comp && comp.ok) {
        item.spec = Object.assign({}, item.spec || {}, comp.spec);
        if (!item.userCfg) item.userCfg = comp.userCfg;
      }
    }

    const spec = item.spec || {};
    const inputsSchema = Array.isArray(spec.inputsSchema) ? spec.inputsSchema : [];
    const styleSchema = Array.isArray(spec.styleSchema) ? spec.styleSchema : [];
    const defCfg = (window.__aluPineEngine && item.pineCode)
      ? window.__aluPineEngine.buildDefaultCfg(window.__aluPineEngine.parsePineScript(item.pineCode))
      : { inputs: {}, styles: {}, visibility: { M1: true, M5: true, M15: true, M30: true, H1: true, H4: true, D1: true } };

    const cfg = JSON.parse(JSON.stringify(item.userCfg || defCfg));
    if (!cfg.inputs) cfg.inputs = Object.assign({}, defCfg.inputs);
    if (!cfg.styles) cfg.styles = Object.assign({}, defCfg.styles);
    if (!cfg.visibility) cfg.visibility = Object.assign({}, defCfg.visibility);

    let modal = document.getElementById('czCustomIndSettingsModal');
    if (modal) modal.remove();

    const grp = (title) =>
      `<div style="font-size:10px;font-weight:800;letter-spacing:0.6px;text-transform:uppercase;color:#787b86;padding:10px 2px 4px;border-bottom:1px solid #2a2e39;margin-bottom:4px;">${esc(title)}</div>`;
    const row = (label, ctrl) =>
      `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 4px;">
        <span style="font-size:12px;color:#d1d4dc;flex:1;">${esc(label)}</span>
        <div style="display:flex;align-items:center;gap:6px;">${ctrl}</div>
      </div>`;

    // Build Inputs Tab HTML grouped by input.group
    let inputsHtml = '';
    if (!inputsSchema.length) {
      inputsHtml = '<div style="padding:18px;text-align:center;color:#787b86;font-size:12px;">Indikator ini tidak memiliki parameter input tambahan.</div>';
    } else {
      const groups = {};
      for (const inp of inputsSchema) {
        const g = inp.group || 'Inputs';
        if (!groups[g]) groups[g] = [];
        groups[g].push(inp);
      }
      for (const [gName, gItems] of Object.entries(groups)) {
        inputsHtml += grp(gName);
        for (const inp of gItems) {
          const val = cfg.inputs[inp.id] !== undefined ? cfg.inputs[inp.id] : inp.defval;
          if (inp.type === 'bool') {
            inputsHtml += `<label style="display:flex;align-items:center;gap:8px;padding:6px 4px;cursor:pointer;">
              <input type="checkbox" data-cinp="${esc(inp.id)}" data-ctype="bool" ${val ? 'checked' : ''} style="width:15px;height:15px;accent-color:#2962ff;cursor:pointer;">
              <span style="font-size:12px;color:#d1d4dc;">${esc(inp.title || inp.id)}</span>
            </label>`;
          } else if (inp.type === 'color') {
            inputsHtml += row(inp.title || inp.id, `<input type="color" data-cinp="${esc(inp.id)}" data-ctype="color" value="${esc(val || '#38bdf8')}" style="width:28px;height:26px;padding:1px;border-radius:6px;border:1px solid #363a45;background:#1e222d;cursor:pointer;">`);
          } else if (inp.type === 'source' || inp.options) {
            const opts = inp.options || ['close', 'open', 'high', 'low', 'hl2', 'hlc3', 'ohlc4'];
            inputsHtml += row(inp.title || inp.id, `<select data-cinp="${esc(inp.id)}" data-ctype="string" style="background:#1e222d;color:#d1d4dc;border:1px solid #363a45;border-radius:6px;padding:5px 8px;font-size:11.5px;outline:none;">
              ${opts.map((o) => `<option value="${esc(o)}" ${String(val) === String(o) ? 'selected' : ''}>${esc(o)}</option>`).join('')}
            </select>`);
          } else if (inp.type === 'int' || inp.type === 'float') {
            const step = inp.step || (inp.type === 'float' ? 0.1 : 1);
            const min = inp.minval != null ? inp.minval : -99999;
            const max = inp.maxval != null ? inp.maxval : 99999;
            inputsHtml += row(inp.title || inp.id, `<input type="number" data-cinp="${esc(inp.id)}" data-ctype="${inp.type}" value="${esc(val)}" step="${step}" min="${min}" max="${max}" style="width:76px;background:#1e222d;color:#d1d4dc;border:1px solid #363a45;border-radius:6px;padding:5px 8px;font-size:11.5px;text-align:right;outline:none;">`);
          } else {
            inputsHtml += row(inp.title || inp.id, `<input type="text" data-cinp="${esc(inp.id)}" data-ctype="string" value="${esc(val)}" style="width:120px;background:#1e222d;color:#d1d4dc;border:1px solid #363a45;border-radius:6px;padding:5px 8px;font-size:11.5px;outline:none;">`);
          }
        }
      }
    }

    // Build Style Tab HTML
    let styleHtml = '';
    if (!styleSchema.length) {
      styleHtml = '<div style="padding:18px;text-align:center;color:#787b86;font-size:12px;">Tidak ada plot style yang dapat dikonfigurasi.</div>';
    } else {
      styleHtml += grp('Plots & Lines');
      for (const st of styleSchema) {
        const cur = cfg.styles[st.id] || st;
        const vis = cur.visible !== false;
        const colVal = cur.color || st.color || '#38bdf8';
        const wVal = cur.width || st.width || 2;
        const lsVal = cur.lineStyle || st.lineStyle || 'solid';
        const extra = (st.kind === 'plot' || st.kind === 'hline')
          ? `<select data-csty="${esc(st.id)}" data-sprop="lineStyle" style="background:#1e222d;color:#d1d4dc;border:1px solid #363a45;border-radius:6px;padding:4px 6px;font-size:11px;outline:none;">
              ${['solid', 'dashed', 'dotted', 'histogram', 'circles'].map((o) => `<option value="${o}" ${lsVal === o ? 'selected' : ''}>${o}</option>`).join('')}
            </select>
            <input type="number" data-csty="${esc(st.id)}" data-sprop="width" value="${wVal}" min="1" max="8" step="0.5" style="width:48px;background:#1e222d;color:#d1d4dc;border:1px solid #363a45;border-radius:6px;padding:4px 6px;font-size:11px;text-align:right;outline:none;">`
          : '';
        styleHtml += `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 4px;">
          <label style="display:flex;align-items:center;gap:8px;cursor:pointer;flex:1;min-width:0;">
            <input type="checkbox" data-csty="${esc(st.id)}" data-sprop="visible" ${vis ? 'checked' : ''} style="width:15px;height:15px;accent-color:#2962ff;cursor:pointer;">
            <span style="font-size:12px;color:#d1d4dc;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(st.title || st.id)}</span>
          </label>
          <div style="display:flex;align-items:center;gap:6px;">
            <input type="color" data-csty="${esc(st.id)}" data-sprop="color" value="${esc(colVal)}" style="width:26px;height:26px;padding:1px;border-radius:6px;border:1px solid #363a45;background:#1e222d;cursor:pointer;">
            ${extra}
          </div>
        </div>`;
      }
    }

    // Build Visibility Tab HTML
    const tfs = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'];
    const visHtml = grp('Timeframes Visibility') + tfs.map((tf) => `
      <label style="display:flex;align-items:center;justify-content:space-between;padding:7px 4px;cursor:pointer;border-bottom:1px solid #1e222d;">
        <span style="font-size:12px;color:#d1d4dc;">${tf}</span>
        <input type="checkbox" data-cvis="${tf}" ${cfg.visibility[tf] !== false ? 'checked' : ''} style="width:16px;height:16px;accent-color:#2962ff;cursor:pointer;">
      </label>
    `).join('');

    modal = document.createElement('div');
    modal.id = 'czCustomIndSettingsModal';
    modal.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(10,14,23,0.75);backdrop-filter:blur(4px);display:flex;align-items:center;justify-content:center;padding:12px;font-family:-apple-system,BlinkMacSystemFont,sans-serif;';
    modal.innerHTML = `
      <div style="width:100%;max-width:410px;max-height:86vh;display:flex;flex-direction:column;background:#131722;border:1px solid #2a2e39;border-radius:10px;color:#d1d4dc;box-shadow:0 24px 60px rgba(0,0,0,0.85);overflow:hidden;">
        <div style="display:flex;justify-content:space-between;align-items:center;padding:13px 16px;border-bottom:1px solid #2a2e39;">
          <span style="font-size:14px;font-weight:700;color:#f0f3fa;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(item.name || 'Indicator Settings')}</span>
          <button type="button" id="cz-cs-close" style="background:transparent;border:none;color:#787b86;font-size:17px;cursor:pointer;padding:2px 6px;">✕</button>
        </div>
        <div style="display:flex;gap:18px;padding:0 16px;border-bottom:1px solid #2a2e39;background:#131722;">
          <button type="button" data-cs-tab="inputs" style="background:transparent;border:none;border-bottom:2px solid #f0f3fa;color:#f0f3fa;padding:10px 2px;font-size:12.5px;font-weight:700;cursor:pointer;">Inputs</button>
          <button type="button" data-cs-tab="style" style="background:transparent;border:none;border-bottom:2px solid transparent;color:#787b86;padding:10px 2px;font-size:12.5px;font-weight:700;cursor:pointer;">Style</button>
          <button type="button" data-cs-tab="vis" style="background:transparent;border:none;border-bottom:2px solid transparent;color:#787b86;padding:10px 2px;font-size:12.5px;font-weight:700;cursor:pointer;">Visibility</button>
        </div>
        <div style="flex:1;overflow-y:auto;padding:10px 14px;">
          <div id="cz-cs-pane-inputs" style="display:flex;flex-direction:column;gap:2px;">${inputsHtml}</div>
          <div id="cz-cs-pane-style" style="display:none;flex-direction:column;gap:2px;">${styleHtml}</div>
          <div id="cz-cs-pane-vis" style="display:none;flex-direction:column;gap:2px;">${visHtml}</div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 16px;border-top:1px solid #2a2e39;background:#131722;">
          <button type="button" id="cz-cs-reset" style="background:transparent;border:1px solid #363a45;color:#d1d4dc;border-radius:6px;padding:7px 12px;font-size:12px;font-weight:600;cursor:pointer;">Defaults</button>
          <div style="display:flex;gap:8px;">
            <button type="button" id="cz-cs-cancel" style="background:transparent;border:1px solid #363a45;color:#d1d4dc;border-radius:6px;padding:7px 14px;font-size:12px;font-weight:600;cursor:pointer;">Cancel</button>
            <button type="button" id="cz-cs-save" style="background:#2962ff;border:none;color:#ffffff;border-radius:6px;padding:7px 20px;font-size:12.5px;font-weight:700;cursor:pointer;">Ok</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.querySelectorAll('[data-cs-tab]').forEach((btn) => {
      btn.onclick = () => {
        const t = btn.dataset.csTab;
        modal.querySelectorAll('[data-cs-tab]').forEach((b) => {
          const act = b.dataset.csTab === t;
          b.style.color = act ? '#f0f3fa' : '#787b86';
          b.style.borderBottomColor = act ? '#f0f3fa' : 'transparent';
        });
        modal.querySelector('#cz-cs-pane-inputs').style.display = t === 'inputs' ? 'flex' : 'none';
        modal.querySelector('#cz-cs-pane-style').style.display = t === 'style' ? 'flex' : 'none';
        modal.querySelector('#cz-cs-pane-vis').style.display = t === 'vis' ? 'flex' : 'none';
      };
    });

    modal.onclick = (e) => { if (e.target === modal) modal.remove(); };
    modal.querySelector('#cz-cs-close').onclick = () => modal.remove();
    modal.querySelector('#cz-cs-cancel').onclick = () => modal.remove();

    modal.querySelector('#cz-cs-reset').onclick = () => {
      if (idx >= 0) {
        list[idx].userCfg = JSON.parse(JSON.stringify(defCfg));
        saveMyIndicators(list);
      } else {
        item.userCfg = JSON.parse(JSON.stringify(defCfg));
        if (window.__aluChartTab && typeof window.__aluChartTab.redraw === 'function') window.__aluChartTab.redraw();
      }
      modal.remove();
      window.__aluOpenCustomIndSettingsModal(indId);
    };

    modal.querySelector('#cz-cs-save').onclick = () => {
      const next = { inputs: Object.assign({}, cfg.inputs), styles: JSON.parse(JSON.stringify(cfg.styles)), visibility: Object.assign({}, cfg.visibility) };
      modal.querySelectorAll('[data-cinp]').forEach((el) => {
        const k = el.dataset.cinp;
        const tp = el.dataset.ctype;
        if (tp === 'bool') next.inputs[k] = el.checked;
        else if (tp === 'int') next.inputs[k] = parseInt(el.value, 10) || 0;
        else if (tp === 'float') next.inputs[k] = parseFloat(el.value) || 0;
        else next.inputs[k] = el.value;
      });
      modal.querySelectorAll('[data-csty]').forEach((el) => {
        const sid = el.dataset.csty;
        const sp = el.dataset.sprop;
        if (!next.styles[sid]) next.styles[sid] = {};
        if (sp === 'visible') next.styles[sid].visible = el.checked;
        else if (sp === 'width') next.styles[sid].width = parseFloat(el.value) || 1.5;
        else next.styles[sid][sp] = el.value;
      });
      modal.querySelectorAll('[data-cvis]').forEach((el) => {
        next.visibility[el.dataset.cvis] = el.checked;
      });
      if (idx >= 0) {
        list[idx].userCfg = next;
        saveMyIndicators(list);
      } else {
        item.userCfg = next;
        if (window.__aluChartTab && typeof window.__aluChartTab.redraw === 'function') window.__aluChartTab.redraw();
      }
      modal.remove();
    };
  };
})();
