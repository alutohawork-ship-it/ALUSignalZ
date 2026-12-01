// chart-indicators-ai.js — Unified Indicator Grouping (+ fx / Indikator N) + Precision FXOpen Chart & Overlay
(function () {
  if (window.__CZ_INDICATORS_AI_INIT__) return;
  window.__CZ_INDICATORS_AI_INIT__ = true;

  const MIDDLEWARE_URL = '/api/qwen-strategy';
  const KEY_SMC_CFG = 'cz_builtin_smc_cfg_v1';
  const KEY_SND_CFG = 'cz_builtin_snd_cfg_v1';
  const KEY_SR_CFG = 'cz_builtin_autosr_cfg_v1';
  const KEY_AI_SCRIPTS = 'cz_saved_ai_scripts_v1';

  const DEFAULT_SMC_CFG = {
    enabled: false,
    fvgBull: true,
    fvgBear: true,
    hideMitigatedFvg: true,
    obBull: true,
    obBear: true,
    bos: true,
    choch: true,
    eqh: true,
    eql: true,
    inducement: true,
    premiumDiscount: true,
    swingLen: 5
  };

  const DEFAULT_SND_CFG = {
    enabled: false,
    rbs: true,
    sbr: true,
    rbr: true,
    dbd: true,
    dbr: true,
    rbd: true,
    maxZones: 6
  };

  const DEFAULT_SR_CFG = {
    enabled: false,
    timeframe: 'AUTO',
    maxLevels: 4,
    pivotLen: 4
  };

  // =========================================================================
  // 2. STORAGE & HELPERS
  // =========================================================================
  function loadJson(key, fallback) {
    try {
      const val = JSON.parse(localStorage.getItem(key) || 'null');
      return val && typeof val === 'object' ? Object.assign({}, fallback, val) : Object.assign({}, fallback);
    } catch (e) {
      return Object.assign({}, fallback);
    }
  }

  function saveJson(key, obj) {
    localStorage.setItem(key, JSON.stringify(obj));
    injectIntoNativeIndicatorPopup();
    syncTopIndicatorBadgeCount();
    redrawAllIndicators();
  }

  function getSmcCfg() { return loadJson(KEY_SMC_CFG, DEFAULT_SMC_CFG); }
  function getSndCfg() { return loadJson(KEY_SND_CFG, DEFAULT_SND_CFG); }
  function getSrCfg()  { return loadJson(KEY_SR_CFG, DEFAULT_SR_CFG); }

  function getSavedAiScripts() {
    try {
      const list = JSON.parse(localStorage.getItem(KEY_AI_SCRIPTS) || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function saveAiScripts(list) {
    localStorage.setItem(KEY_AI_SCRIPTS, JSON.stringify(list));
    injectIntoNativeIndicatorPopup();
    syncTopIndicatorBadgeCount();
    renderSavedScriptsFolder();
    redrawAllIndicators();
  }

  function getCustomActiveCount() {
    let count = 0;
    if (getSmcCfg().enabled) count++;
    if (getSndCfg().enabled) count++;
    if (getSrCfg().enabled) count++;
    count += getSavedAiScripts().filter((s) => s.active).length;
    return count;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function makeScriptId() {
    return 'SCR-' + Date.now().toString(36).toUpperCase().slice(-4) + '-' + Math.random().toString(36).toUpperCase().slice(2, 6);
  }

  function formatPriceByPair(pair, val) {
    if (!Number.isFinite(val)) return '--.--';
    const p = String(pair || '').toUpperCase();
    if (p.includes('XAU')) return String(Math.round(val));
    if (p.includes('BTC')) return val.toFixed(1);
    if (p.includes('JPY') || p.includes('XAG') || p.includes('ETH')) return val.toFixed(2);
    return val.toFixed(5);
  }

  // =========================================================================
  // 3. BACA PAIR, TIMEFRAME, & DATA CANDLE ASLI FXOPEN
  // =========================================================================
  function getActiveChartPairAndTf() {
    const paneChart = document.getElementById('pane-chart');
    let pair = 'XAUUSD';
    let tfMin = 15;

    if (paneChart) {
      const headerBtns = paneChart.querySelectorAll('button, select');
      headerBtns.forEach((el) => {
        const txt = (el.value || el.textContent || '').toUpperCase().trim();
        const pairMatch = txt.match(/\b(XAUUSD|BTCUSD|ETHUSD|GBPJPY|USDJPY|EURUSD|XAGUSD|GBPUSD)\b/);
        if (pairMatch) pair = pairMatch[1];

        if (/^(M1|1M)$/.test(txt)) tfMin = 1;
        else if (/^(M5|5M)$/.test(txt)) tfMin = 5;
        else if (/^(M15|15M)$/.test(txt)) tfMin = 15;
        else if (/^(M30|30M)$/.test(txt)) tfMin = 30;
        else if (/^(H1|1H)$/.test(txt)) tfMin = 60;
        else if (/^(H4|4H)$/.test(txt)) tfMin = 240;
        else if (/^(D1|1D)$/.test(txt)) tfMin = 1440;
      });
    }
    return { pair, tfMin };
  }

  function normalizeCandleObj(c) {
    if (!c) return null;
    const open = Number(c.open ?? c.o);
    const high = Number(c.high ?? c.h);
    const low = Number(c.low ?? c.l);
    const close = Number(c.close ?? c.c);
    if (![open, high, low, close].every((v) => Number.isFinite(v) && v > 0)) return null;
    return { open, high, low, close, time: c.time || c.t || 0 };
  }

  function resampleBars(bars, targetTfMin) {
    if (!Array.isArray(bars) || bars.length === 0) return [];
    if (targetTfMin <= 1) return bars;
    const bucketMs = targetTfMin * 60000;
    const grouped = new Map();
    bars.forEach((b) => {
      const t = Number(b.time || 0);
      const key = t > 0 ? Math.floor(t / bucketMs) * bucketMs : 0;
      if (!key) return;
      const ex = grouped.get(key);
      if (!ex) {
        grouped.set(key, { time: key, open: b.open, high: b.high, low: b.low, close: b.close });
      } else {
        ex.high = Math.max(ex.high, b.high);
        ex.low = Math.min(ex.low, b.low);
        ex.close = b.close;
      }
    });
    const out = Array.from(grouped.values());
    return out.length >= 6 ? out : bars;
  }

  function getRealCandlesForPair(pair, targetTfMin = 15, limit = 80) {
    const cleanPair = String(pair || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');

    // Sumber utama: candle yang sedang tampil di Chart-Z (chart-tab-fix).
    // Sebelumnya file ini membaca window.candles yang tidak pernah diisi,
    // sehingga SMC / SnD / S&R / AI script terpasang tapi tidak pernah tergambar.
    let source = [];
    const tab = window.__aluChartTab;
    if (tab && typeof tab.getCandles === 'function' && typeof tab.getSymbol === 'function') {
      if (String(tab.getSymbol() || '').toUpperCase() === cleanPair) {
        source = tab.getCandles() || [];
      }
    }
    // Cadangan jika ada modul lain yang mengisi window.candles
    if (!source.length && window.candles && Array.isArray(window.candles[cleanPair])) {
      source = window.candles[cleanPair];
    }

    const raw = Array.isArray(source) ? source.map(normalizeCandleObj).filter(Boolean) : [];
    if (raw.length === 0) return [];
    const resampled = targetTfMin > 1 ? resampleBars(raw, targetTfMin) : raw;
    return resampled.slice(-limit);
  }

  // =========================================================================
  // 4. ENGINE INDIKATOR: SMC, SUPPLY & DEMAND, AUTO S&R
  // =========================================================================
  function computeSmcAnalysis(bars, cfg) {
    const n = bars.length;
    const len = Math.max(2, Math.min(15, Number(cfg.swingLen) || 5));
    const result = { fvgs: [], obs: [], structures: [], eqLevels: [], inducements: [], dealingRange: null };
    if (n < len * 2 + 3) return result;

    const swingHighs = [];
    const swingLows = [];
    for (let i = len; i < n - len; i++) {
      let isHigh = true;
      let isLow = true;
      for (let j = i - len; j <= i + len; j++) {
        if (j === i) continue;
        if (bars[j].high >= bars[i].high) isHigh = false;
        if (bars[j].low <= bars[i].low) isLow = false;
      }
      if (isHigh) swingHighs.push({ idx: i, price: bars[i].high });
      if (isLow) swingLows.push({ idx: i, price: bars[i].low });
    }

    let trend = 0;
    let lastSH = swingHighs[0] || null;
    let lastSL = swingLows[0] || null;
    const events = [
      ...swingHighs.map((s) => ({ type: 'SH', idx: s.idx, price: s.price })),
      ...swingLows.map((s) => ({ type: 'SL', idx: s.idx, price: s.price }))
    ].sort((a, b) => a.idx - b.idx);

    events.forEach((ev) => {
      if (ev.type === 'SH') {
        if (lastSH && ev.price > lastSH.price) {
          let breakIdx = ev.idx;
          for (let k = lastSH.idx + 1; k <= ev.idx; k++) if (bars[k].close > lastSH.price) { breakIdx = k; break; }
          result.structures.push({ kind: trend === -1 ? 'CHoCH' : 'BOS', dir: 'BULL', fromIdx: lastSH.idx, toIdx: breakIdx, price: lastSH.price });
          trend = 1;
        }
        lastSH = ev;
      } else {
        if (lastSL && ev.price < lastSL.price) {
          let breakIdx = ev.idx;
          for (let k = lastSL.idx + 1; k <= ev.idx; k++) if (bars[k].close < lastSL.price) { breakIdx = k; break; }
          result.structures.push({ kind: trend === 1 ? 'CHoCH' : 'BOS', dir: 'BEAR', fromIdx: lastSL.idx, toIdx: breakIdx, price: lastSL.price });
          trend = -1;
        }
        lastSL = ev;
      }
    });

    const avgRange = bars.slice(-30).reduce((acc, b) => acc + (b.high - b.low), 0) / Math.min(30, n);
    const eqTol = avgRange * 0.25;
    for (let i = 1; i < swingHighs.length; i++) {
      if (Math.abs(swingHighs[i - 1].price - swingHighs[i].price) <= eqTol) {
        result.eqLevels.push({ kind: 'EQH', fromIdx: swingHighs[i - 1].idx, toIdx: swingHighs[i].idx, price: Math.max(swingHighs[i - 1].price, swingHighs[i].price) });
      }
    }
    for (let i = 1; i < swingLows.length; i++) {
      if (Math.abs(swingLows[i - 1].price - swingLows[i].price) <= eqTol) {
        result.eqLevels.push({ kind: 'EQL', fromIdx: swingLows[i - 1].idx, toIdx: swingLows[i].idx, price: Math.min(swingLows[i - 1].price, swingLows[i].price) });
      }
    }

    if (swingHighs.length >= 2) result.inducements.push({ dir: 'BEAR', idx: swingHighs[swingHighs.length - 2].idx, price: swingHighs[swingHighs.length - 2].price });
    if (swingLows.length >= 2) result.inducements.push({ dir: 'BULL', idx: swingLows[swingLows.length - 2].idx, price: swingLows[swingLows.length - 2].price });

    for (let i = 2; i < n; i++) {
      if (bars[i].low > bars[i - 2].high) {
        let mitigated = false;
        for (let k = i + 1; k < n; k++) if (bars[k].low <= bars[i - 2].high) { mitigated = true; break; }
        if (!cfg.hideMitigatedFvg || !mitigated) result.fvgs.push({ dir: 'BULL', idx: i - 1, top: bars[i].low, bot: bars[i - 2].high });
      }
      if (bars[i].high < bars[i - 2].low) {
        let mitigated = false;
        for (let k = i + 1; k < n; k++) if (bars[k].high >= bars[i - 2].low) { mitigated = true; break; }
        if (!cfg.hideMitigatedFvg || !mitigated) result.fvgs.push({ dir: 'BEAR', idx: i - 1, top: bars[i - 2].low, bot: bars[i].high });
      }
    }

    for (let i = 2; i < n - 1; i++) {
      const bodyCur = Math.abs(bars[i].close - bars[i].open);
      const bodyNext = Math.abs(bars[i + 1].close - bars[i + 1].open);
      if (bars[i].close < bars[i].open && bars[i + 1].close > bars[i + 1].open && bodyNext > bodyCur * 1.35 && bars[i + 1].close > bars[i].high) {
        result.obs.push({ dir: 'BULL', idx: i, top: bars[i].high, bot: bars[i].low });
      }
      if (bars[i].close > bars[i].open && bars[i + 1].close < bars[i + 1].open && bodyNext > bodyCur * 1.35 && bars[i + 1].close < bars[i].low) {
        result.obs.push({ dir: 'BEAR', idx: i, top: bars[i].high, bot: bars[i].low });
      }
    }

    const rangeBars = bars.slice(-60);
    const rangeHigh = Math.max(...rangeBars.map((b) => b.high));
    const rangeLow = Math.min(...rangeBars.map((b) => b.low));
    result.dealingRange = { startIdx: Math.max(0, n - 60), high: rangeHigh, low: rangeLow, eq: (rangeHigh + rangeLow) / 2 };
    return result;
  }

  function computeSupplyDemandZones(bars, cfg) {
    const n = bars.length;
    if (n < 8) return [];
    const avgBody = bars.slice(-40).reduce((acc, b) => acc + Math.abs(b.close - b.open), 0) / Math.min(40, n);
    const zones = [];

    for (let i = 2; i < n - 2; i++) {
      const inMove = bars[i - 1].close - bars[i - 1].open;
      const outMove = bars[i + 1].close - bars[i + 1].open;
      const base = bars[i];
      const baseBody = Math.abs(base.close - base.open);
      const baseRange = Math.max(0.00001, base.high - base.low);

      if ((baseBody <= baseRange * 0.6 || baseBody <= avgBody * 0.95) && Math.abs(inMove) >= avgBody * 0.8 && Math.abs(outMove) >= avgBody * 1.1) {
        if (inMove > 0 && outMove < 0 && cfg.rbd) zones.push({ side: 'SUPPLY', pattern: 'RBD', idx: i, top: Math.max(base.high, bars[i + 1].open), bot: Math.min(base.low, base.close) });
        else if (inMove < 0 && outMove < 0 && cfg.dbd) zones.push({ side: 'SUPPLY', pattern: 'DBD', idx: i, top: base.high, bot: Math.min(base.open, base.close) });
        else if (inMove < 0 && outMove > 0 && cfg.dbr) zones.push({ side: 'DEMAND', pattern: 'DBR', idx: i, top: Math.max(base.open, base.close), bot: Math.min(base.low, bars[i + 1].open) });
        else if (inMove > 0 && outMove > 0 && cfg.rbr) zones.push({ side: 'DEMAND', pattern: 'RBR', idx: i, top: Math.max(base.open, base.close), bot: base.low });
      }
    }

    const swingLen = 4;
    for (let i = swingLen; i < n - swingLen - 3; i++) {
      let isH = true;
      let isL = true;
      for (let j = i - swingLen; j <= i + swingLen; j++) {
        if (j === i) continue;
        if (bars[j].high >= bars[i].high) isH = false;
        if (bars[j].low <= bars[i].low) isL = false;
      }
      if (isH && cfg.rbs) {
        const res = bars[i].high;
        for (let k = i + 2; k < n - 1; k++) {
          if (bars[k].close > res && bars[k - 1].close <= res) {
            zones.push({ side: 'DEMAND', pattern: 'RBS', idx: k, top: res + avgBody * 0.25, bot: res - avgBody * 0.35 });
            break;
          }
        }
      }
      if (isL && cfg.sbr) {
        const sup = bars[i].low;
        for (let k = i + 2; k < n - 1; k++) {
          if (bars[k].close < sup && bars[k - 1].close >= sup) {
            zones.push({ side: 'SUPPLY', pattern: 'SBR', idx: k, top: sup + avgBody * 0.35, bot: sup - avgBody * 0.25 });
            break;
          }
        }
      }
    }
    return zones.slice(-(Number(cfg.maxZones) || 6));
  }

  function tfStringToMinutes(tfStr, curMin) {
    const c = String(tfStr || 'AUTO').toUpperCase();
    if (c === 'AUTO') return curMin;
    if (c === '1M' || c === 'M1') return 1;
    if (c === '5M' || c === 'M5') return 5;
    if (c === '15M' || c === 'M15') return 15;
    if (c === '1H' || c === 'H1') return 60;
    if (c === '4H' || c === 'H4') return 240;
    if (c === '1D' || c === 'D1') return 1440;
    return curMin;
  }

  function tfMinutesToLabel(min) {
    return ({ 1: 'M1', 5: 'M5', 15: 'M15', 30: 'M30', 60: 'H1', 240: 'H4', 1440: 'D1' })[min] || `${min}M`;
  }

  function computeAutoSupportResistance(pair, currentChartTfMin, cfg) {
    const targetMin = tfStringToMinutes(cfg.timeframe, currentChartTfMin);
    const tfLabel = tfMinutesToLabel(targetMin);
    const bars = getRealCandlesForPair(pair, targetMin, 120);
    if (!bars || bars.length < 8) return { levels: [], tfLabel };

    const pLen = Math.max(2, Number(cfg.pivotLen) || 4);
    const rawLevels = [];
    const avgRange = bars.slice(-30).reduce((a, b) => a + (b.high - b.low), 0) / Math.min(30, bars.length);
    const clusterTol = Math.max(0.00001, avgRange * 0.45);

    for (let i = pLen; i < bars.length - pLen; i++) {
      let isH = true;
      let isL = true;
      for (let j = i - pLen; j <= i + pLen; j++) {
        if (j === i) continue;
        if (bars[j].high >= bars[i].high) isH = false;
        if (bars[j].low <= bars[i].low) isL = false;
      }
      if (isH) rawLevels.push({ price: bars[i].high, touches: 1 });
      if (isL) rawLevels.push({ price: bars[i].low, touches: 1 });
    }

    const merged = [];
    rawLevels.forEach((lv) => {
      const existing = merged.find((m) => Math.abs(m.price - lv.price) <= clusterTol);
      if (existing) {
        existing.price = (existing.price * existing.touches + lv.price) / (existing.touches + 1);
        existing.touches += 1;
      } else {
        merged.push({ ...lv });
      }
    });

    const curClose = bars[bars.length - 1].close;
    merged.forEach((m) => { m.role = m.price >= curClose ? 'RES' : 'SUP'; });
    merged.sort((a, b) => b.touches - a.touches || Math.abs(a.price - curClose) - Math.abs(b.price - curClose));
    return { levels: merged.slice(0, Number(cfg.maxLevels) || 4), tfLabel };
  }

  function calcEMA(closes, period) {
    const k = 2 / (period + 1);
    let prev = closes[0];
    return closes.map((c, i) => { prev = i === 0 ? c : c * k + prev * (1 - k); return prev; });
  }

  function calcSMA(closes, period) {
    return closes.map((_, idx) => {
      const slice = closes.slice(Math.max(0, idx - period + 1), idx + 1);
      return slice.reduce((a, b) => a + b, 0) / slice.length;
    });
  }

  // =========================================================================
  // 5. OVERLAY INDIKATOR (SATU SISTEM KOORDINAT DENGAN CANDLE CHART-Z)
  // =========================================================================
  // chart-tab-fix memanggil drawIndicatorOverlay() setiap frame render dengan viewport yang
  // sama dengan candle. Untuk setiap script aktif hanya SINYAL TERBARU yang ditampilkan
  // (sinyal lama hilang), lengkap dengan ENTRY, SL, dan TP.
  const OVERLAY_LOOKBACK = 240;
  let overlayCache = { key: '', data: null };
  let overlayRegistered = false;

  function getNativeChartState() {
    const tab = window.__aluChartTab;
    if (!tab || typeof tab.getCandles !== 'function') return null;
    return { candles: tab.getCandles() || [], symbol: String(tab.getSymbol() || '').toUpperCase() };
  }

  function clampNum(v, lo, hi, d) {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
  }

  // Normalisasi spec v2 (atau skema lama { lines, useSignals }) menjadi bentuk yang pasti.
  function normalizeSpec(raw) {
    if (!raw || typeof raw !== 'object') return null;
    const lines = (Array.isArray(raw.lines) ? raw.lines : []).slice(0, 4).map((l) => {
      const o = l || {};
      return {
        type: String(o.type || 'EMA').toUpperCase() === 'SMA' ? 'SMA' : 'EMA',
        period: clampNum(o.period, 2, 500, 20),
        source: ['close', 'open', 'high', 'low', 'hl2', 'hlc3'].includes(o.source) ? o.source : 'close',
        color: /^#[0-9a-fA-F]{6}$/.test(o.color || '') ? o.color : '#38bdf8',
      };
    });
    const ov = raw.overlays && typeof raw.overlays === 'object' ? raw.overlays : {};
    const sm = ov.smc || {}, sd = ov.snd || {}, sr = ov.sr || {};
    const overlays = {
      smc: {
        enabled: !!sm.enabled,
        fvg: sm.fvg !== false, ob: sm.ob !== false,
        bos: sm.bos !== false, choch: sm.choch !== false,
        eqh: !!sm.eqh, eql: !!sm.eql, inducement: !!sm.inducement, premiumDiscount: !!sm.premiumDiscount,
        swingLen: clampNum(sm.swingLen, 2, 15, 5),
      },
      snd: { enabled: !!sd.enabled },
      sr: { enabled: !!sr.enabled, timeframe: String(sr.timeframe || 'AUTO').toUpperCase(), maxLevels: clampNum(sr.maxLevels, 1, 6, 4), pivotLen: clampNum(sr.pivotLen, 2, 10, 4) },
    };
    const validLine = (i) => Number.isInteger(i) && i >= 0 && i < lines.length;
    let signals = [];
    if (Array.isArray(raw.signals)) {
      signals = raw.signals.filter((s) => s && typeof s === 'object').map((s) => {
        if (s.kind === 'cross') {
          const fast = Number(s.fast), slow = Number(s.slow);
          if (!validLine(fast) || !validLine(slow) || fast === slow) return null;
          const fl = s.filterLine == null ? NaN : Number(s.filterLine);
          return {
            kind: 'cross', fast, slow,
            direction: s.direction === 'buy' || s.direction === 'sell' ? s.direction : 'both',
            filterLine: validLine(fl) ? fl : null,
          };
        }
        if (s.kind === 'smc_entry') {
          const zone = String(s.zone || 'ANY').toUpperCase();
          const structure = String(s.structure || 'ANY').toUpperCase();
          return {
            kind: 'smc_entry',
            zone: ['OB', 'FVG', 'ANY'].includes(zone) ? zone : 'ANY',
            structure: ['BOS', 'CHOCH', 'ANY'].includes(structure) ? structure : 'ANY',
            direction: s.direction === 'buy' || s.direction === 'sell' ? s.direction : 'both',
            confirm: s.confirm === 'none' ? 'none' : 'candle',
            maxBars: clampNum(s.maxBars, 3, 80, 25),
          };
        }
        return null;
      }).filter(Boolean).slice(0, 4);
    } else if (raw.useSignals !== false && lines.length >= 2) {
      signals = [{ kind: 'cross', fast: 0, slow: 1, direction: 'both', filterLine: null }];
    }
    const rk = raw.risk && typeof raw.risk === 'object' ? raw.risk : {};
    let tps = (Array.isArray(rk.tps) ? rk.tps : []).map(Number).filter((v) => v >= 0.5 && v <= 6).slice(0, 3);
    if (!tps.length) tps = [1, 2];
    return {
      lines, overlays, signals,
      risk: { sl: rk.sl === 'zone' ? 'zone' : 'atr', atrMult: clampNum(rk.atrMult, 0.5, 3, 1.5), tps },
    };
  }

  function sourceSeries(bars, src) {
    switch (src) {
      case 'open': return bars.map((b) => b.open);
      case 'high': return bars.map((b) => b.high);
      case 'low': return bars.map((b) => b.low);
      case 'hl2': return bars.map((b) => (b.high + b.low) / 2);
      case 'hlc3': return bars.map((b) => (b.high + b.low + b.close) / 3);
      default: return bars.map((b) => b.close);
    }
  }

  function calcAtrValue(bars, n = 14) {
    if (!bars || bars.length < 2) return 0;
    const start = Math.max(1, bars.length - n);
    let sum = 0, cnt = 0;
    for (let i = start; i < bars.length; i++) {
      const b = bars[i], pc = bars[i - 1].close;
      sum += Math.max(b.high - b.low, Math.abs(b.high - pc), Math.abs(b.low - pc));
      cnt++;
    }
    return cnt ? sum / cnt : 0;
  }

  // Hasil SMC dipetakan ke indeks candle chart. raw = indeks lokal (dipakai untuk memindai sinyal).
  function mapSmc(bars, nativeIdx, cfg) {
    const toNative = (i) => nativeIdx[Math.max(0, Math.min(nativeIdx.length - 1, i))];
    const smc = computeSmcAnalysis(bars, cfg);
    return {
      raw: smc,
      dealing: smc.dealingRange ? { startI: toNative(smc.dealingRange.startIdx), high: smc.dealingRange.high, low: smc.dealingRange.low, eq: smc.dealingRange.eq } : null,
      fvgs: smc.fvgs.map((f) => ({ i: toNative(f.idx), dir: f.dir, top: f.top, bot: f.bot })),
      obs: smc.obs.map((o) => ({ i: toNative(o.idx), dir: o.dir, top: o.top, bot: o.bot })),
      structures: smc.structures.map((s) => ({ kind: s.kind, dir: s.dir, price: s.price, from: toNative(s.fromIdx), to: toNative(s.toIdx) })),
      eqs: smc.eqLevels.map((e) => ({ kind: e.kind, price: e.price, from: toNative(e.fromIdx), to: toNative(e.toIdx) })),
      idms: (smc.inducements || []).map((m) => ({ i: toNative(m.idx), price: m.price, dir: m.dir })),
    };
  }

  function flagsFromBuiltin(c) {
    return {
      fvgBull: c.fvgBull !== false, fvgBear: c.fvgBear !== false,
      obBull: c.obBull !== false, obBear: c.obBear !== false,
      bos: c.bos !== false, choch: c.choch !== false,
      eqh: !!c.eqh, eql: !!c.eql, inducement: !!c.inducement, pd: !!c.premiumDiscount,
    };
  }

  function flagsFromScript(sm) {
    return {
      fvgBull: sm.fvg, fvgBear: sm.fvg, obBull: sm.ob, obBear: sm.ob,
      bos: sm.bos, choch: sm.choch, eqh: sm.eqh, eql: sm.eql,
      inducement: sm.inducement, pd: sm.premiumDiscount,
    };
  }

  function toSndNative(bars, cfg, toNative) {
    return computeSupplyDemandZones(bars, cfg).map((z) => ({ i: toNative(z.idx), side: z.side, top: z.top, bot: z.bot, pattern: z.pattern }));
  }

  // Kandidat sinyal SMC: zona OB/FVG searah, disentuh harga, dengan BOS/CHoCH searah dalam maxBars.
  function smcEntryCandidates(rule, bars, raw) {
    const out = [];
    const zones = [];
    if (rule.zone !== 'FVG') raw.obs.forEach((o) => zones.push({ kind: 'OB', dir: o.dir === 'BULL' ? 1 : -1, top: o.top, bot: o.bot, created: o.idx }));
    if (rule.zone !== 'OB') raw.fvgs.forEach((f) => zones.push({ kind: 'FVG', dir: f.dir === 'BULL' ? 1 : -1, top: f.top, bot: f.bot, created: f.idx }));
    const wantDir = rule.direction === 'buy' ? 1 : rule.direction === 'sell' ? -1 : 0;
    for (const z of zones) {
      if (wantDir && z.dir !== wantDir) continue;
      for (let i = z.created + 1; i < bars.length; i++) {
        const b = bars[i];
        if (!(b.low <= z.top && b.high >= z.bot)) continue;
        const wantStruct = z.dir === 1 ? 'BULL' : 'BEAR';
        const st = raw.structures.some((s) =>
          s.dir === wantStruct &&
          (rule.structure === 'ANY' || s.kind.toUpperCase() === rule.structure) &&
          s.toIdx >= z.created && s.toIdx <= i && i - s.toIdx <= rule.maxBars);
        if (!st) continue;
        if (rule.confirm === 'candle' && (z.dir === 1 ? b.close <= b.open : b.close >= b.open)) continue;
        out.push({
          kind: 'smc_entry', i, dir: z.dir,
          entry: z.dir === 1 ? z.top : z.bot,
          zoneTop: z.top, zoneBot: z.bot, zoneKind: z.kind, zoneCreated: z.created,
        });
        break; // satu sinyal per zona: sentuhan pertama yang valid
      }
    }
    return out;
  }

  function buildTrade(c, risk, atrVal) {
    let sl;
    if (c.kind === 'smc_entry' && risk.sl === 'zone') {
      const buf = 0.1 * atrVal;
      sl = c.dir === 1 ? c.zoneBot - buf : c.zoneTop + buf;
    } else {
      sl = c.entry - c.dir * risk.atrMult * atrVal;
    }
    const R = Math.abs(c.entry - sl);
    if (!(R > 0) || !Number.isFinite(R)) return null;
    return { ...c, sl, tps: risk.tps.map((rr) => c.entry + c.dir * R * rr), R };
  }

  // Pemindaian ke depan: SL dicek dulu pada candle yang sama (konservatif), lalu TP bertahap.
  function scanOutcome(tr, bars) {
    let tpHit = 0, end = bars.length - 1, outcome = 'BERJALAN', closed = false;
    for (let k = tr.i + 1; k < bars.length; k++) {
      const b = bars[k];
      const slHit = tr.dir === 1 ? b.low <= tr.sl : b.high >= tr.sl;
      if (slHit && tpHit === 0) { end = k; outcome = 'SL'; closed = true; break; }
      for (let n = tpHit; n < tr.tps.length; n++) {
        const tp = tr.tps[n];
        const hit = tr.dir === 1 ? b.high >= tp : b.low <= tp;
        if (!hit) break;
        tpHit = n + 1;
      }
      if (slHit) { end = k; outcome = 'TP' + tpHit + ' lalu SL'; closed = true; break; }
      if (tpHit === tr.tps.length) { end = k; outcome = 'TP' + tpHit; closed = true; break; }
    }
    if (!closed && tpHit > 0) outcome = 'TP' + tpHit + ' (berjalan)';
    return { end, outcome, tpHit, closed };
  }

  function computeScriptOverlay(script, bars, nativeIdx, toNative, symbol, tfMin) {
    const sv = normalizeSpec(script.spec);
    const res = { id: script.id, lines: [], smc: null, smcFlags: null, snd: [], sr: [], srTf: '', trade: null };
    if (!sv) return res;

    const vals = sv.lines.map((l) => {
      const src = sourceSeries(bars, l.source);
      return l.type === 'SMA' ? calcSMA(src, l.period) : calcEMA(src, l.period);
    });
    res.lines = sv.lines.map((l, k) => ({ color: l.color, points: vals[k].map((v, i) => ({ i: toNative(i), v })) }));

    const hasSmcEntry = sv.signals.some((s) => s.kind === 'smc_entry');
    if (sv.overlays.smc.enabled || hasSmcEntry) {
      res.smc = mapSmc(bars, nativeIdx, { ...DEFAULT_SMC_CFG, swingLen: sv.overlays.smc.swingLen });
      res.smcFlags = sv.overlays.smc.enabled ? flagsFromScript(sv.overlays.smc) : null;
    }
    if (sv.overlays.snd.enabled) res.snd = toSndNative(bars, { ...DEFAULT_SND_CFG, enabled: true }, toNative);
    if (sv.overlays.sr.enabled) {
      const sr = computeAutoSupportResistance(symbol, tfMin, {
        ...DEFAULT_SR_CFG, enabled: true,
        timeframe: sv.overlays.sr.timeframe, maxLevels: sv.overlays.sr.maxLevels, pivotLen: sv.overlays.sr.pivotLen,
      });
      res.sr = sr.levels || [];
      res.srTf = sr.tfLabel || '';
    }

    // Kumpulkan kandidat sinyal, lalu ambil yang TERBARU saja.
    const atrVal = calcAtrValue(bars, 14);
    const cands = [];
    sv.signals.forEach((s) => {
      if (s.kind === 'cross') {
        const f = vals[s.fast], l = vals[s.slow];
        for (let i = 2; i < bars.length; i++) {
          const up = f[i - 1] <= l[i - 1] && f[i] > l[i];
          const dn = f[i - 1] >= l[i - 1] && f[i] < l[i];
          if (!up && !dn) continue;
          const dir = up ? 1 : -1;
          if ((dir === 1 && s.direction === 'sell') || (dir === -1 && s.direction === 'buy')) continue;
          if (s.filterLine != null) {
            const fv = vals[s.filterLine][i];
            if ((dir === 1 && bars[i].close <= fv) || (dir === -1 && bars[i].close >= fv)) continue;
          }
          cands.push({ kind: 'cross', i, dir, entry: bars[i].close, zoneTop: null, zoneBot: null, zoneCreated: null });
        }
      } else if (s.kind === 'smc_entry' && res.smc) {
        cands.push(...smcEntryCandidates(s, bars, res.smc.raw));
      }
    });
    cands.sort((a, b) => b.i - a.i);
    for (const c of cands) {
      const tr = buildTrade(c, sv.risk, atrVal);
      if (!tr) continue;
      const o = scanOutcome(tr, bars);
      res.trade = {
        ...tr,
        nI: toNative(tr.i),
        nEnd: toNative(o.end),
        nZone: tr.zoneCreated != null ? toNative(tr.zoneCreated) : null,
        outcome: o.outcome, closed: o.closed,
        markPrice: tr.dir === 1 ? bars[tr.i].low : bars[tr.i].high,
      };
      break;
    }
    return res;
  }

  function computeOverlayData(chartState) {
    const smcCfg = getSmcCfg(), sndCfg = getSndCfg(), srCfg = getSrCfg();
    const scripts = getSavedAiScripts().filter((s) => s.active);
    const { candles, symbol } = chartState;
    const total = candles.length;
    const last = total ? candles[total - 1] : null;

    const key = [
      symbol, total, last ? last.t : 0, last ? last.c : 0,
      JSON.stringify([smcCfg, sndCfg, srCfg]),
      scripts.map((s) => s.id + JSON.stringify(s.spec)).join('|'),
    ].join('#');
    if (overlayCache.key === key) return overlayCache.data;

    const data = { smc: null, smcFlags: null, snd: [], sr: [], srTf: '', scripts: [] };
    const nothing = !smcCfg.enabled && !sndCfg.enabled && !srCfg.enabled && scripts.length === 0;
    if (!symbol || total < 8 || nothing) { overlayCache = { key, data }; return data; }

    const start = Math.max(0, total - OVERLAY_LOOKBACK);
    const bars = [], nativeIdx = [];
    for (let i = start; i < total; i++) {
      const b = normalizeCandleObj(candles[i]);
      if (b) { bars.push(b); nativeIdx.push(i); }
    }
    if (bars.length < 8) { overlayCache = { key, data }; return data; }
    const toNative = (i) => nativeIdx[Math.max(0, Math.min(nativeIdx.length - 1, i))];
    const { tfMin } = getActiveChartPairAndTf();

    if (smcCfg.enabled) {
      data.smc = mapSmc(bars, nativeIdx, { ...DEFAULT_SMC_CFG, ...smcCfg });
      data.smcFlags = flagsFromBuiltin(smcCfg);
    }
    if (sndCfg.enabled) data.snd = toSndNative(bars, { ...DEFAULT_SND_CFG, ...sndCfg, enabled: true }, toNative);
    if (srCfg.enabled) {
      const sr = computeAutoSupportResistance(symbol, tfMin, { ...DEFAULT_SR_CFG, ...srCfg, enabled: true });
      data.sr = sr.levels || [];
      data.srTf = sr.tfLabel || '';
    }
    data.scripts = scripts.map((sc) => computeScriptOverlay(sc, bars, nativeIdx, toNative, symbol, tfMin));

    overlayCache = { key, data };
    return data;
  }

  // ---------- gambar ----------
  function drawSmcLayers(ctx, api, m, f) {
    if (!m || !f) return;
    const { w, x, y } = api;

    if (f.pd && m.dealing) {
      const dr = m.dealing;
      const xs = x(dr.startI), yHigh = y(dr.high), yEq = y(dr.eq), yLow = y(dr.low);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.06)';
      ctx.fillRect(xs, yHigh, w - xs, Math.max(2, yEq - yHigh));
      ctx.fillStyle = 'rgba(16, 185, 129, 0.06)';
      ctx.fillRect(xs, yEq, w - xs, Math.max(2, yLow - yEq));
      ctx.save();
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.65)';
      ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.moveTo(xs, yEq); ctx.lineTo(w, yEq); ctx.stroke();
      ctx.restore();
      ctx.font = 'bold 8px monospace';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText('EQ 50%', xs + 4, yEq - 3);
    }

    m.fvgs.filter((z) => (z.dir === 'BULL' ? f.fvgBull : f.fvgBear)).slice(-8).forEach((z) => {
      const bull = z.dir === 'BULL';
      const x1 = x(z.i);
      const x2 = x(z.i + 8); // kotak FVG sepanjang 8 candle dari titik terbentuk
      const y1 = y(z.top);
      const boxH = Math.max(4, y(z.bot) - y1);
      ctx.fillStyle = bull ? 'rgba(56, 189, 248, 0.16)' : 'rgba(244, 63, 94, 0.16)';
      ctx.strokeStyle = bull ? 'rgba(56, 189, 248, 0.5)' : 'rgba(244, 63, 94, 0.5)';
      ctx.fillRect(x1, y1, x2 - x1, boxH);
      ctx.strokeRect(x1, y1, x2 - x1, boxH);
      ctx.fillStyle = bull ? '#7dd3fc' : '#fda4af';
      ctx.font = 'bold 7.5px monospace';
      ctx.fillText(bull ? 'FVG+' : 'FVG-', x1 + 3, y1 + 8);
    });

    m.obs.filter((o) => (o.dir === 'BULL' ? f.obBull : f.obBear)).slice(-6).forEach((ob) => {
      const bull = ob.dir === 'BULL';
      const x1 = x(ob.i);
      const y1 = y(ob.top);
      const boxH = Math.max(7, y(ob.bot) - y1);
      ctx.fillStyle = bull ? 'rgba(16, 185, 129, 0.17)' : 'rgba(239, 68, 68, 0.17)';
      ctx.strokeStyle = bull ? 'rgba(52, 211, 153, 0.65)' : 'rgba(248, 113, 113, 0.65)';
      ctx.fillRect(x1, y1, w - x1, boxH);
      ctx.strokeRect(x1, y1, w - x1, boxH);
      ctx.fillStyle = bull ? '#6ee7b7' : '#fca5a5';
      ctx.font = 'bold 8px monospace';
      ctx.fillText(bull ? 'OB+' : 'OB-', x1 + 4, y1 + 9);
    });

    m.structures.filter((s) => (s.kind === 'BOS' ? f.bos : f.choch)).slice(-8).forEach((s) => {
      const bull = s.dir === 'BULL';
      const x1 = x(s.from), x2 = x(s.to), py = y(s.price);
      ctx.save();
      ctx.strokeStyle = bull ? '#34d399' : '#f87171';
      if (s.kind === 'BOS') ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.moveTo(x1, py); ctx.lineTo(x2, py); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = bull ? '#34d399' : '#f87171';
      ctx.font = 'bold 8px monospace';
      ctx.fillText(s.kind, (x1 + x2) / 2 - 10, bull ? py - 3 : py + 9);
    });

    m.eqs.filter((e) => (e.kind === 'EQH' ? f.eqh : f.eql)).slice(-6).forEach((e) => {
      const x1 = x(e.from), x2 = x(e.to), py = y(e.price);
      ctx.save();
      ctx.strokeStyle = '#fbbf24';
      ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(x1, py); ctx.lineTo(x2, py); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = '#fde047';
      ctx.font = 'bold 8px monospace';
      ctx.fillText(e.kind + ' $$$', (x1 + x2) / 2 - 14, e.kind === 'EQH' ? py - 3 : py + 9);
    });

    if (f.inducement) {
      m.idms.forEach((im) => {
        const x1 = x(im.i), x2 = x(im.i + 6), py = y(im.price);
        ctx.save();
        ctx.strokeStyle = '#c084fc';
        ctx.setLineDash([3, 3]);
        ctx.beginPath(); ctx.moveTo(x1, py); ctx.lineTo(x2, py); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = '#d8b4fe';
        ctx.font = 'bold 8px monospace';
        ctx.fillText('IDM', x1 + 2, im.dir === 'BEAR' ? py - 3 : py + 9);
      });
    }
  }

  function drawSndZones(ctx, api, list) {
    if (!list || !list.length) return;
    const { w, x, y } = api;
    list.forEach((z) => {
      const isSupply = z.side === 'SUPPLY';
      const x1 = x(z.i), y1 = y(z.top);
      const boxH = Math.max(8, y(z.bot) - y1);
      ctx.fillStyle = isSupply ? 'rgba(239, 68, 68, 0.22)' : 'rgba(16, 185, 129, 0.22)';
      ctx.strokeStyle = isSupply ? '#ef4444' : '#10b981';
      ctx.lineWidth = 1.2;
      ctx.fillRect(x1, y1, w - x1, boxH);
      ctx.strokeRect(x1, y1, w - x1, boxH);
      ctx.fillStyle = isSupply ? '#ef4444' : '#10b981';
      ctx.fillRect(w - 86, y1, 86, 12);
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 7.5px monospace';
      ctx.fillText((isSupply ? 'SUPPLY' : 'DEMAND') + ' • ' + z.pattern, w - 83, y1 + 9);
    });
  }

  function drawSrLevels(ctx, api, levels, tfLabel, symbol) {
    if (!levels || !levels.length) return;
    const { w, y } = api;
    levels.forEach((lv) => {
      const py = y(lv.price);
      const col = lv.role === 'RES' ? '#f97316' : '#06b6d4';
      ctx.save();
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.3;
      ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(0, py); ctx.lineTo(w, py); ctx.stroke();
      ctx.restore();
      const label = lv.role + ' (' + tfLabel + ') ' + formatPriceByPair(symbol, lv.price);
      ctx.font = 'bold 7.5px monospace';
      const tw = ctx.measureText(label).width;
      ctx.fillStyle = col;
      ctx.fillRect(4, py - 11, tw + 10, 11);
      ctx.fillStyle = '#05070a';
      ctx.fillText(label, 8, py - 3);
    });
  }

  function drawLines(ctx, api, lines) {
    if (!lines || !lines.length) return;
    const { x, y } = api;
    lines.forEach((ln) => {
      ctx.beginPath();
      ctx.strokeStyle = ln.color;
      ctx.lineWidth = 1.6;
      ln.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(x(p.i), y(p.v));
        else ctx.lineTo(x(p.i), y(p.v));
      });
      ctx.stroke();
    });
  }

  function drawTrade(ctx, api, tr, symbol) {
    const { w, x, y } = api;
    const xi = x(tr.nI);
    const xe = tr.closed ? x(tr.nEnd) : w;
    const fmt = (v) => formatPriceByPair(symbol, v);

    if (tr.kind === 'smc_entry' && tr.nZone != null) {
      const xz = x(tr.nZone);
      const yT = y(tr.zoneTop), yB = y(tr.zoneBot);
      ctx.fillStyle = tr.dir === 1 ? 'rgba(16, 185, 129, 0.10)' : 'rgba(239, 68, 68, 0.10)';
      ctx.strokeStyle = tr.dir === 1 ? 'rgba(52, 211, 153, 0.5)' : 'rgba(248, 113, 113, 0.5)';
      ctx.fillRect(xz, yT, Math.max(4, xe - xz), Math.max(3, yB - yT));
      ctx.strokeRect(xz, yT, Math.max(4, xe - xz), Math.max(3, yB - yT));
    }

    const hline = (price, color, dash, label, width) => {
      const py = y(price);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.setLineDash(dash);
      ctx.beginPath(); ctx.moveTo(xi, py); ctx.lineTo(xe, py); ctx.stroke();
      ctx.restore();
      ctx.font = 'bold 8px monospace';
      ctx.fillStyle = color;
      ctx.fillText(label, xi + 4, py - 3);
    };
    hline(tr.entry, '#e2e8f0', [4, 3], 'ENTRY ' + fmt(tr.entry), 1.2);
    hline(tr.sl, '#ef4444', [], 'SL ' + fmt(tr.sl), 1.4);
    tr.tps.forEach((tp, n) => hline(tp, '#22c55e', [6, 3], 'TP' + (n + 1) + ' ' + fmt(tp), 1.2));

    const my = tr.dir === 1 ? y(tr.markPrice) + 12 : y(tr.markPrice) - 6;
    ctx.font = 'bold 9px monospace';
    ctx.fillStyle = tr.dir === 1 ? '#10b981' : '#ef4444';
    ctx.fillText(tr.dir === 1 ? '▲ BUY' : '▼ SELL', xi - 10, my);

    if (tr.closed) {
      ctx.font = 'bold 8px monospace';
      ctx.fillStyle = '#cbd5e1';
      ctx.fillText('● ' + tr.outcome, Math.max(xi + 4, xe - 90), y(tr.entry) + 12);
    }
  }

  // Dipanggil oleh chart-tab-fix di dalam renderCanvas (api.x = indeks -> px, api.y = harga -> px)
  function drawIndicatorOverlay(ctx, api) {
    const cs = getNativeChartState();
    if (!cs) return;
    const data = computeOverlayData(cs);
    if (data.smc) drawSmcLayers(ctx, api, data.smc, data.smcFlags);
    drawSndZones(ctx, api, data.snd);
    drawSrLevels(ctx, api, data.sr, data.srTf, cs.symbol);
    data.scripts.forEach((sc) => {
      drawLines(ctx, api, sc.lines);
      if (sc.smc) drawSmcLayers(ctx, api, sc.smc, sc.smcFlags);
      drawSndZones(ctx, api, sc.snd);
      drawSrLevels(ctx, api, sc.sr, sc.srTf, cs.symbol);
      if (sc.trade) drawTrade(ctx, api, sc.trade, cs.symbol);
    });
  }

  function registerOverlayWithChart() {
    const tab = window.__aluChartTab;
    if (!tab || typeof tab.registerOverlay !== 'function') return false;
    tab.registerOverlay(drawIndicatorOverlay);
    return true;
  }

  // Tidak menggambar sendiri: minta chart-tab-fix me-render ulang (overlay ikut digambar)
  function redrawAllIndicators() {
    const paneChart = document.getElementById('pane-chart');
    if (!paneChart) return;
    ['czBuiltInIndicatorsCanvas', 'czBuiltInIndicatorToolbar', 'szBuildStrategyBottomBar'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.remove();
    });
    const fxBtn = Array.from(paneChart.querySelectorAll('button')).find((b) => /\+\s*fx/i.test((b.textContent || '').trim()));
    if (fxBtn && fxBtn.parentElement) {
      fxBtn.parentElement.style.overflowX = 'auto';
      fxBtn.parentElement.style.flexWrap = 'nowrap';
      fxBtn.parentElement.style.scrollbarWidth = 'none';
    }
    const tab = window.__aluChartTab;
    if (tab && typeof tab.redraw === 'function') tab.redraw();
  }

  window.__czIndicatorsRedraw = redrawAllIndicators;

  // =========================================================================
  // 6. SINKRONISASI BADGE "Indikator N ▾" & POPUP "+ TAMBAH INDIKATOR KE CHART"
  // =========================================================================
  function syncTopIndicatorBadgeCount() {
    const paneChart = document.getElementById('pane-chart');
    if (!paneChart) return;
    const indBtn = Array.from(paneChart.querySelectorAll('button')).find((b) => /Indikator/i.test(b.textContent || ''));
    if (!indBtn) return;

    const badgeSpan = Array.from(indBtn.querySelectorAll('span')).find((s) => /^\d+$/.test((s.textContent || '').trim()));
    if (!badgeSpan) return;

    if (!badgeSpan.dataset.nativeBaseCount) {
      badgeSpan.dataset.nativeBaseCount = badgeSpan.textContent.trim();
    }
    const nativeCount = Number(badgeSpan.dataset.nativeBaseCount || 1);
    const totalCount = nativeCount + getCustomActiveCount();
    if (badgeSpan.textContent.trim() !== String(totalCount)) {
      badgeSpan.textContent = String(totalCount);
    }
  }

  function injectIntoNativeIndicatorPopup() {
    const allEls = Array.from(document.querySelectorAll('div, p, span, h3, h4'));
    const headerTitle = allEls.find(
      (el) => el.children.length === 0 && /TAMBAH INDIKATOR KE CHART/i.test((el.textContent || '').trim())
    );
    if (!headerTitle) return;

    const popupContainer = headerTitle.parentElement;
    if (!popupContainer) return;

    popupContainer.style.maxHeight = '76vh';
    popupContainer.style.overflowY = 'auto';
    popupContainer.style.webkitOverflowScrolling = 'touch';

    const terpasangLabel = Array.from(popupContainer.querySelectorAll('div, p, span')).find(
      (el) => el.children.length === 0 && /^TERPASANG/i.test((el.textContent || '').trim())
    );

    const smc = getSmcCfg();
    const snd = getSndCfg();
    const sr = getSrCfg();
    const scripts = getSavedAiScripts();
    const activeScripts = scripts.filter((s) => s.active);

    // 1. Grup "+ TAMBAH INDIKATOR KE CHART" (SMC, SnD, Auto S&R, dan Build Strategy menyatu dengan RSI/MACD/BB)
    let customAddGroup = popupContainer.querySelector('#czUnifiedAddIndicatorsGroup');
    if (!customAddGroup) {
      customAddGroup = document.createElement('div');
      customAddGroup.id = 'czUnifiedAddIndicatorsGroup';
      customAddGroup.className = 'space-y-2 mt-2';
      if (terpasangLabel) {
        popupContainer.insertBefore(customAddGroup, terpasangLabel);
      } else {
        popupContainer.appendChild(customAddGroup);
      }
    }

    const availableRows = [];
    if (!smc.enabled || !snd.enabled || !sr.enabled) {
      availableRows.push(`<div class="pt-1.5 text-[10px] font-mono font-extrabold text-amber-400 tracking-wider">SMC &amp; PRICE ACTION</div>`);
    }
    if (!smc.enabled) {
      availableRows.push(`
        <div data-cz-add="smc" class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0d131f] border border-slate-800 hover:border-sky-500/50 cursor-pointer transition">
          <span class="text-xs font-mono text-gray-200 font-semibold">Smart Money Concept (SMC)</span>
          <span class="text-sky-400 font-bold text-sm">+</span>
        </div>
      `);
    }
    if (!snd.enabled) {
      availableRows.push(`
        <div data-cz-add="snd" class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0d131f] border border-slate-800 hover:border-emerald-500/50 cursor-pointer transition">
          <span class="text-xs font-mono text-gray-200 font-semibold">Supply &amp; Demand (SnD)</span>
          <span class="text-sky-400 font-bold text-sm">+</span>
        </div>
      `);
    }
    if (!sr.enabled) {
      availableRows.push(`
        <div data-cz-add="sr" class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0d131f] border border-slate-800 hover:border-amber-500/50 cursor-pointer transition">
          <span class="text-xs font-mono text-gray-200 font-semibold">Auto Support &amp; Resistance (S&amp;R)</span>
          <span class="text-sky-400 font-bold text-sm">+</span>
        </div>
      `);
    }

    availableRows.push(`<div class="pt-1.5 text-[10px] font-mono font-extrabold text-sky-400 tracking-wider">AI STRATEGY BUILDER</div>`);

    scripts.filter((s) => !s.active).forEach((s) => {
      availableRows.push(`
        <div data-cz-add-script="${escapeHtml(s.id)}" class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0d131f] border border-slate-800 hover:border-sky-500/50 cursor-pointer transition">
          <span class="text-xs font-mono text-gray-200 font-semibold truncate pr-2">AI Script: ${escapeHtml(s.name)}</span>
          <span class="text-sky-400 font-bold text-sm">+</span>
        </div>
      `);
    });

    availableRows.push(`
      <div class="space-y-2">
        <div data-cz-open-ai="builder" class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-sky-500/15 to-indigo-500/15 border border-sky-500/40 hover:border-sky-400 cursor-pointer transition">
          <div class="flex items-center gap-2">
            <i class="fa-solid fa-wand-magic-sparkles text-sky-400 text-xs"></i>
            <span class="text-xs font-mono text-sky-300 font-extrabold">Build Strategy (AI Script • Qwen 4 Max)</span>
          </div>
          <span class="text-sky-300 font-bold text-sm">+</span>
        </div>
        <div data-cz-open-ai="folder" class="flex items-center justify-between px-3.5 py-2 rounded-xl bg-[#0d131f] border border-amber-500/35 hover:border-amber-400 cursor-pointer transition">
          <div class="flex items-center gap-2">
            <i class="fa-solid fa-folder-open text-amber-400 text-xs"></i>
            <span class="text-[11px] font-mono text-amber-300 font-bold">Folder Badge Script (${scripts.length})</span>
          </div>
          <span class="text-[10px] font-mono text-amber-300 font-bold">BUKA</span>
        </div>
      </div>
    `);

    customAddGroup.innerHTML = availableRows.join('');

    customAddGroup.querySelectorAll('[data-cz-add]').forEach((row) => {
      row.onclick = (e) => {
        e.stopPropagation();
        const type = row.getAttribute('data-cz-add');
        if (type === 'smc') { const c = getSmcCfg(); c.enabled = true; saveJson(KEY_SMC_CFG, c); }
        if (type === 'snd') { const c = getSndCfg(); c.enabled = true; saveJson(KEY_SND_CFG, c); }
        if (type === 'sr')  { const c = getSrCfg();  c.enabled = true; saveJson(KEY_SR_CFG, c); }
      };
    });

    customAddGroup.querySelectorAll('[data-cz-add-script]').forEach((row) => {
      row.onclick = (e) => {
        e.stopPropagation();
        const id = row.getAttribute('data-cz-add-script');
        const list = getSavedAiScripts();
        const target = list.find((s) => s.id === id);
        if (target) { target.active = true; saveAiScripts(list); }
      };
    });

    customAddGroup.querySelectorAll('[data-cz-open-ai]').forEach((row) => {
      row.onclick = (e) => {
        e.stopPropagation();
        openAiScriptModal(row.getAttribute('data-cz-open-ai'));
      };
    });

    // 2. Grup "TERPASANG (N)"
    let activeGroup = popupContainer.querySelector('#czUnifiedActiveIndicatorsGroup');
    if (!activeGroup) {
      activeGroup = document.createElement('div');
      activeGroup.id = 'czUnifiedActiveIndicatorsGroup';
      activeGroup.className = 'space-y-2 mt-2';
      popupContainer.appendChild(activeGroup);
    }

    const activeRows = [];
    if (smc.enabled) {
      activeRows.push(`
        <div class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0d131f] border border-slate-800">
          <span class="text-xs font-mono text-sky-400 font-bold">SMC (FVG • OB • BOS/CHoCH)</span>
          <div class="flex items-center gap-1.5">
            <button type="button" data-cz-cfg="smc" class="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-400 flex items-center justify-center cursor-pointer"><i class="fa-solid fa-gear text-xs"></i></button>
            <button type="button" data-cz-rem="smc" class="w-7 h-7 rounded-lg bg-red-500/15 border border-red-500/35 text-red-400 flex items-center justify-center cursor-pointer">✕</button>
          </div>
        </div>
      `);
    }
    if (snd.enabled) {
      activeRows.push(`
        <div class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0d131f] border border-slate-800">
          <span class="text-xs font-mono text-emerald-400 font-bold">SnD (Supply Merah • Demand Hijau)</span>
          <div class="flex items-center gap-1.5">
            <button type="button" data-cz-cfg="snd" class="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-400 flex items-center justify-center cursor-pointer"><i class="fa-solid fa-gear text-xs"></i></button>
            <button type="button" data-cz-rem="snd" class="w-7 h-7 rounded-lg bg-red-500/15 border border-red-500/35 text-red-400 flex items-center justify-center cursor-pointer">✕</button>
          </div>
        </div>
      `);
    }
    if (sr.enabled) {
      activeRows.push(`
        <div class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0d131f] border border-slate-800">
          <span class="text-xs font-mono text-amber-400 font-bold">Auto S&amp;R (${escapeHtml(sr.timeframe || 'AUTO')})</span>
          <div class="flex items-center gap-1.5">
            <button type="button" data-cz-cfg="sr" class="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-400 flex items-center justify-center cursor-pointer"><i class="fa-solid fa-gear text-xs"></i></button>
            <button type="button" data-cz-rem="sr" class="w-7 h-7 rounded-lg bg-red-500/15 border border-red-500/35 text-red-400 flex items-center justify-center cursor-pointer">✕</button>
          </div>
        </div>
      `);
    }
    activeScripts.forEach((s) => {
      activeRows.push(`
        <div class="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-[#0d131f] border border-slate-800">
          <span class="text-xs font-mono text-purple-300 font-bold truncate pr-2">AI: ${escapeHtml(s.name)}</span>
          <div class="flex items-center gap-1.5">
            <button type="button" data-cz-edit-script="${escapeHtml(s.id)}" class="w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-400 flex items-center justify-center cursor-pointer"><i class="fa-solid fa-gear text-xs"></i></button>
            <button type="button" data-cz-rem-script="${escapeHtml(s.id)}" class="w-7 h-7 rounded-lg bg-red-500/15 border border-red-500/35 text-red-400 flex items-center justify-center cursor-pointer">✕</button>
          </div>
        </div>
      `);
    });

    activeGroup.innerHTML = activeRows.join('');

    if (terpasangLabel) {
      const m = (terpasangLabel.textContent || '').match(/TERPASANG\s*\((\d+)\)/i);
      if (m) {
        if (!terpasangLabel.dataset.nativeBaseCount) {
          // Label dibuat ulang oleh chart-tab-fix setiap render, angkanya sudah = jumlah indikator chart
          terpasangLabel.dataset.nativeBaseCount = String(Number(m[1]));
        }
        const nativeCount = Number(terpasangLabel.dataset.nativeBaseCount || 0);
        terpasangLabel.textContent = `TERPASANG (${nativeCount + activeRows.length})`;
      }
    }

    activeGroup.querySelectorAll('[data-cz-cfg]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        openIndicatorSettingsModal(btn.getAttribute('data-cz-cfg'));
      };
    });

    activeGroup.querySelectorAll('[data-cz-rem]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const type = btn.getAttribute('data-cz-rem');
        if (type === 'smc') { const c = getSmcCfg(); c.enabled = false; saveJson(KEY_SMC_CFG, c); }
        if (type === 'snd') { const c = getSndCfg(); c.enabled = false; saveJson(KEY_SND_CFG, c); }
        if (type === 'sr')  { const c = getSrCfg();  c.enabled = false; saveJson(KEY_SR_CFG, c); }
      };
    });

    activeGroup.querySelectorAll('[data-cz-edit-script]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        openAiScriptModal('folder');
      };
    });

    activeGroup.querySelectorAll('[data-cz-rem-script]').forEach((btn) => {
      btn.onclick = (e) => {
        e.stopPropagation();
        const id = btn.getAttribute('data-cz-rem-script');
        const list = getSavedAiScripts();
        const target = list.find((s) => s.id === id);
        if (target) { target.active = false; saveAiScripts(list); }
      };
    });
  }

  // =========================================================================
  // 7. MODAL PENGATURAN SMC, SND, AUTO S&R
  // =========================================================================
  function ensureSettingsModalsDOM() {
    if (document.getElementById('czBuiltInSettingsModal')) return;
    const modal = document.createElement('div');
    modal.id = 'czBuiltInSettingsModal';
    modal.className = 'fixed inset-0 hidden flex items-center justify-center p-4';
    modal.style.zIndex = '99998';
    modal.style.background = 'rgba(4,6,10,0.88)';
    modal.style.backdropFilter = 'blur(8px)';

    modal.innerHTML = `
      <div class="w-full max-w-md rounded-2xl border border-sky-500/40 bg-[#0b0f17] p-4 shadow-2xl space-y-3 text-[10px] font-mono max-h-[88vh] overflow-y-auto">
        <div class="flex items-center justify-between border-b border-panelborder pb-2">
          <span id="czSettingsModalTitle" class="text-xs font-black text-white">PENGATURAN INDIKATOR</span>
          <button type="button" id="czCloseSettingsModalBtn" class="w-7 h-7 rounded-lg bg-darkbg border border-panelborder text-gray-400 hover:text-white font-bold cursor-pointer">×</button>
        </div>

        <div id="czPaneCfgSmc" class="hidden space-y-2.5">
          <div class="grid grid-cols-2 gap-2">
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcFvgBull"> <span class="text-sky-300 font-bold">FVG Bullish</span></label>
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcFvgBear"> <span class="text-rose-300 font-bold">FVG Bearish</span></label>
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcObBull"> <span class="text-emerald-300 font-bold">OB Bullish</span></label>
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcObBear"> <span class="text-red-300 font-bold">OB Bearish</span></label>
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcBos"> <span class="text-white font-bold">Structure BOS</span></label>
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcChoch"> <span class="text-white font-bold">Structure CHoCH</span></label>
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcEqh"> <span class="text-amber-300 font-bold">Equal High (EQH)</span></label>
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcEql"> <span class="text-amber-300 font-bold">Equal Low (EQL)</span></label>
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcIdm"> <span class="text-purple-300 font-bold">Inducement (IDM)</span></label>
            <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer"><input type="checkbox" id="cfgSmcPd"> <span class="text-yellow-300 font-bold">Premium/Discount/EQ</span></label>
          </div>
          <div class="flex items-center justify-between p-2 rounded-lg bg-darkbg border border-panelborder">
            <span class="text-gray-300 font-bold">Swing Pivot Length:</span>
            <select id="cfgSmcSwingLen" class="px-2.5 py-1 rounded bg-[#0b0f17] border border-panelborder text-white">
              <option value="3">3 (Scalping)</option>
              <option value="5">5 (Standard)</option>
              <option value="8">8 (Intraday)</option>
              <option value="12">12 (Major Swing)</option>
            </select>
          </div>
          <label class="flex items-center gap-2 p-2 rounded-lg bg-darkbg border border-panelborder cursor-pointer">
            <input type="checkbox" id="cfgSmcHideMit"> <span class="text-gray-300">Sembunyikan FVG yang sudah Mitigated</span>
          </label>
          <button type="button" id="czSaveSmcCfgBtn" class="w-full py-2.5 rounded-xl bg-sky-500 text-black font-extrabold cursor-pointer">SIMPAN PENGATURAN SMC</button>
        </div>

        <div id="czPaneCfgSnd" class="hidden space-y-2.5">
          <div class="rounded-lg bg-red-500/10 border border-red-500/35 p-2.5 space-y-1.5">
            <p class="text-red-400 font-extrabold">ZONA SUPPLY (WARNA MERAH)</p>
            <div class="grid grid-cols-3 gap-1.5">
              <label class="flex items-center gap-1.5 p-1.5 rounded bg-darkbg border border-red-500/30 cursor-pointer"><input type="checkbox" id="cfgSndRbd"> <span class="text-red-300 font-bold">RBD</span></label>
              <label class="flex items-center gap-1.5 p-1.5 rounded bg-darkbg border border-red-500/30 cursor-pointer"><input type="checkbox" id="cfgSndDbd"> <span class="text-red-300 font-bold">DBD</span></label>
              <label class="flex items-center gap-1.5 p-1.5 rounded bg-darkbg border border-red-500/30 cursor-pointer"><input type="checkbox" id="cfgSndSbr"> <span class="text-red-300 font-bold">SBR</span></label>
            </div>
          </div>
          <div class="rounded-lg bg-emerald-500/10 border border-emerald-500/35 p-2.5 space-y-1.5">
            <p class="text-emerald-400 font-extrabold">ZONA DEMAND (WARNA HIJAU)</p>
            <div class="grid grid-cols-3 gap-1.5">
              <label class="flex items-center gap-1.5 p-1.5 rounded bg-darkbg border border-emerald-500/30 cursor-pointer"><input type="checkbox" id="cfgSndDbr"> <span class="text-emerald-300 font-bold">DBR</span></label>
              <label class="flex items-center gap-1.5 p-1.5 rounded bg-darkbg border border-emerald-500/30 cursor-pointer"><input type="checkbox" id="cfgSndRbr"> <span class="text-emerald-300 font-bold">RBR</span></label>
              <label class="flex items-center gap-1.5 p-1.5 rounded bg-darkbg border border-emerald-500/30 cursor-pointer"><input type="checkbox" id="cfgSndRbs"> <span class="text-emerald-300 font-bold">RBS</span></label>
            </div>
          </div>
          <div class="flex items-center justify-between p-2 rounded-lg bg-darkbg border border-panelborder">
            <span class="text-gray-300 font-bold">Maksimal Zona Aktif:</span>
            <select id="cfgSndMaxZones" class="px-2.5 py-1 rounded bg-[#0b0f17] border border-panelborder text-white">
              <option value="4">4 Zona</option>
              <option value="6">6 Zona</option>
              <option value="8">8 Zona</option>
              <option value="12">12 Zona</option>
            </select>
          </div>
          <button type="button" id="czSaveSndCfgBtn" class="w-full py-2.5 rounded-xl bg-emerald-500 text-black font-extrabold cursor-pointer">SIMPAN PENGATURAN SUPPLY &amp; DEMAND</button>
        </div>

        <div id="czPaneCfgSr" class="hidden space-y-2.5">
          <div>
            <label class="block text-gray-300 font-bold mb-1">PILIH TIME FRAME AUTO SUPPORT &amp; RESISTEN:</label>
            <select id="cfgSrTimeframeSel" class="w-full px-3 py-2.5 rounded-xl bg-darkbg border border-amber-500/40 text-white font-bold outline-none">
              <option value="AUTO">AUTO (Ikuti Timeframe Chart Aktif)</option>
              <option value="1m">M1 (1 Menit)</option>
              <option value="5m">M5 (5 Menit)</option>
              <option value="15m">M15 (15 Menit)</option>
              <option value="1h">H1 (1 Jam)</option>
              <option value="4h">H4 (4 Jam)</option>
              <option value="1d">D1 (Daily)</option>
            </select>
          </div>
          <div class="flex items-center justify-between p-2 rounded-lg bg-darkbg border border-panelborder">
            <span class="text-gray-300 font-bold">Jumlah Garis S&amp;R Utama:</span>
            <select id="cfgSrMaxLevels" class="px-2.5 py-1 rounded bg-[#0b0f17] border border-panelborder text-white">
              <option value="2">2 Level</option>
              <option value="4">4 Level</option>
              <option value="6">6 Level</option>
            </select>
          </div>
          <button type="button" id="czSaveSrCfgBtn" class="w-full py-2.5 rounded-xl bg-amber-500 text-black font-extrabold cursor-pointer">SIMPAN PENGATURAN AUTO S&amp;R</button>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('czCloseSettingsModalBtn').addEventListener('click', () => { modal.classList.add('hidden'); modal.style.display = 'none'; });

    document.getElementById('czSaveSmcCfgBtn').addEventListener('click', () => {
      saveJson(KEY_SMC_CFG, {
        enabled: true,
        fvgBull: document.getElementById('cfgSmcFvgBull').checked,
        fvgBear: document.getElementById('cfgSmcFvgBear').checked,
        obBull: document.getElementById('cfgSmcObBull').checked,
        obBear: document.getElementById('cfgSmcObBear').checked,
        bos: document.getElementById('cfgSmcBos').checked,
        choch: document.getElementById('cfgSmcChoch').checked,
        eqh: document.getElementById('cfgSmcEqh').checked,
        eql: document.getElementById('cfgSmcEql').checked,
        inducement: document.getElementById('cfgSmcIdm').checked,
        premiumDiscount: document.getElementById('cfgSmcPd').checked,
        swingLen: Number(document.getElementById('cfgSmcSwingLen').value) || 5,
        hideMitigatedFvg: document.getElementById('cfgSmcHideMit').checked
      });
      modal.classList.add('hidden');
      modal.style.display = 'none';
    });

    document.getElementById('czSaveSndCfgBtn').addEventListener('click', () => {
      saveJson(KEY_SND_CFG, {
        enabled: true,
        rbd: document.getElementById('cfgSndRbd').checked,
        dbd: document.getElementById('cfgSndDbd').checked,
        sbr: document.getElementById('cfgSndSbr').checked,
        dbr: document.getElementById('cfgSndDbr').checked,
        rbr: document.getElementById('cfgSndRbr').checked,
        rbs: document.getElementById('cfgSndRbs').checked,
        maxZones: Number(document.getElementById('cfgSndMaxZones').value) || 6
      });
      modal.classList.add('hidden');
      modal.style.display = 'none';
    });

    document.getElementById('czSaveSrCfgBtn').addEventListener('click', () => {
      saveJson(KEY_SR_CFG, {
        enabled: true,
        timeframe: document.getElementById('cfgSrTimeframeSel').value || 'AUTO',
        maxLevels: Number(document.getElementById('cfgSrMaxLevels').value) || 4,
        pivotLen: 4
      });
      modal.classList.add('hidden');
      modal.style.display = 'none';
    });
  }

  function openIndicatorSettingsModal(type) {
    ensureSettingsModalsDOM();
    const modal = document.getElementById('czBuiltInSettingsModal');
    const title = document.getElementById('czSettingsModalTitle');
    const pSmc = document.getElementById('czPaneCfgSmc');
    const pSnd = document.getElementById('czPaneCfgSnd');
    const pSr = document.getElementById('czPaneCfgSr');

    pSmc.classList.add('hidden');
    pSnd.classList.add('hidden');
    pSr.classList.add('hidden');

    if (type === 'smc') {
      const c = getSmcCfg();
      title.textContent = 'PENGATURAN SMART MONEY CONCEPT (SMC)';
      document.getElementById('cfgSmcFvgBull').checked = c.fvgBull;
      document.getElementById('cfgSmcFvgBear').checked = c.fvgBear;
      document.getElementById('cfgSmcObBull').checked = c.obBull;
      document.getElementById('cfgSmcObBear').checked = c.obBear;
      document.getElementById('cfgSmcBos').checked = c.bos;
      document.getElementById('cfgSmcChoch').checked = c.choch;
      document.getElementById('cfgSmcEqh').checked = c.eqh;
      document.getElementById('cfgSmcEql').checked = c.eql;
      document.getElementById('cfgSmcIdm').checked = c.inducement;
      document.getElementById('cfgSmcPd').checked = c.premiumDiscount;
      document.getElementById('cfgSmcSwingLen').value = String(c.swingLen || 5);
      document.getElementById('cfgSmcHideMit').checked = c.hideMitigatedFvg;
      pSmc.classList.remove('hidden');
    } else if (type === 'snd') {
      const c = getSndCfg();
      title.textContent = 'PENGATURAN SUPPLY & DEMAND';
      document.getElementById('cfgSndRbd').checked = c.rbd;
      document.getElementById('cfgSndDbd').checked = c.dbd;
      document.getElementById('cfgSndSbr').checked = c.sbr;
      document.getElementById('cfgSndDbr').checked = c.dbr;
      document.getElementById('cfgSndRbr').checked = c.rbr;
      document.getElementById('cfgSndRbs').checked = c.rbs;
      document.getElementById('cfgSndMaxZones').value = String(c.maxZones || 6);
      pSnd.classList.remove('hidden');
    } else {
      const c = getSrCfg();
      title.textContent = 'PENGATURAN AUTO SUPPORT & RESISTEN';
      document.getElementById('cfgSrTimeframeSel').value = c.timeframe || 'AUTO';
      document.getElementById('cfgSrMaxLevels').value = String(c.maxLevels || 4);
      pSr.classList.remove('hidden');
    }

    modal.classList.remove('hidden');
    modal.style.display = 'flex';
  }

  // =========================================================================
  // 8. MODAL AI SCRIPT & BUILD STRATEGY (QWEN 4 MAX) + FOLDER BADGE
  // =========================================================================
  let pendingDraftProposal = null;
  let editingScriptId = null;

  function encodeShareCode(scriptObj) {
    return 'CZS://TV-INT/' + btoa(unescape(encodeURIComponent(JSON.stringify({
      v: 1, id: scriptObj.id, name: scriptObj.name, author: scriptObj.author || 'Charting Z Trader',
      summary: scriptObj.summary, spec: scriptObj.spec, pineCode: scriptObj.pineCode
    }))));
  }

  function decodeShareCode(raw) {
    try {
      const token = String(raw || '').trim().replace(/^CZS:\/\/TV-INT\//i, '').trim();
      const obj = JSON.parse(decodeURIComponent(escape(atob(token))));
      return obj && obj.name && obj.spec ? obj : null;
    } catch (e) { return null; }
  }

  function buildPineFromSpec(name, spec) {
    const out = [`//@version=6`, `indicator("${name.replace(/"/g, '')} [Charting Z]", overlay=true)`];
    (spec.lines || []).forEach((l, i) => {
      const fn = l.type === 'SMA' ? 'ta.sma' : 'ta.ema';
      out.push(`ma${i + 1} = ${fn}(close, ${l.period})`);
      out.push(`plot(ma${i + 1}, "${l.type} ${l.period}", color=${i === 0 ? 'color.aqua' : 'color.orange'}, linewidth=2)`);
    });
    out.push(`buyCond = ${spec.lines && spec.lines.length >= 2 ? 'ta.crossover(ma1, ma2)' : 'ta.crossover(close, ta.ema(close, 20))'}`);
    out.push(`sellCond = ${spec.lines && spec.lines.length >= 2 ? 'ta.crossunder(ma1, ma2)' : 'ta.crossunder(close, ta.ema(close, 20))'}`);
    out.push(`plotshape(buyCond, "BUY", shape.labelup, location.belowbar, color.green, text="BUY")`);
    out.push(`plotshape(sellCond, "SELL", shape.labeldown, location.abovebar, color.red, text="SELL")`);
    return out.join('\n');
  }

  function readUserEmail() {
    try {
      const kk = (typeof K !== 'undefined') ? K : window.K;
      return kk && kk.email ? (localStorage.getItem(kk.email) || '') : '';
    } catch (e) { return ''; }
  }

  // Selalu mengembalikan { ok, data } atau { ok:false, reason }. Tidak pernah diam-diam pakai default.
  async function requestQwenMiddleware(mode, payload) {
    try {
      const res = await fetch(MIDDLEWARE_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, email: readUserEmail(), ...payload })
      });
      let json = null;
      try { json = await res.json(); } catch (e) {}
      if (json && json.ok && json.data) return { ok: true, data: json.data };
      const reason = (json && json.reason) || ('server tidak merespons (HTTP ' + res.status + ')');
      return { ok: false, reason };
    } catch (e) {
      return { ok: false, reason: 'gagal terhubung ke server AI (' + (e.message || e) + ').' };
    }
  }

  function setSchemaStatus(msg, kind) {
    const el = document.getElementById('szSchemaStatus');
    if (!el) return;
    const cls = kind === 'err'
      ? 'border-red-500/50 bg-red-500/10 text-red-300'
      : kind === 'ok'
        ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-300'
        : 'border-sky-500/40 bg-sky-500/10 text-sky-300';
    el.className = 'text-[9.5px] font-bold rounded-lg p-2 border ' + cls;
    el.textContent = msg;
  }

  function ensureAiScriptModalDOM() {
    if (document.getElementById('szAiScriptDrawerModal')) return;
    const modal = document.createElement('div');
    modal.id = 'szAiScriptDrawerModal';
    modal.className = 'fixed inset-0 hidden flex items-end sm:items-center justify-center p-2 sm:p-4';
    modal.style.zIndex = '99999';
    modal.style.background = 'rgba(4,6,10,0.88)';
    modal.style.backdropFilter = 'blur(8px)';

    modal.innerHTML = `
      <div class="w-full max-w-lg rounded-2xl border border-sky-500/40 bg-[#0b0f17] p-4 shadow-2xl space-y-3 max-h-[90vh] overflow-y-auto text-[10px] font-mono">
        <div class="flex items-center justify-between gap-2 border-b border-panelborder pb-2.5">
          <div>
            <h3 class="text-xs font-black text-white">BUILD STRATEGY &amp; AI SCRIPT</h3>
            <p class="text-[8.5px] text-emerald-400">Engine: Qwen 4 Max • Charting Z</p>
          </div>
          <button type="button" id="szCloseAiDrawerBtn" class="w-7 h-7 rounded-lg bg-darkbg border border-panelborder text-gray-400 hover:text-white font-bold text-sm cursor-pointer">×</button>
        </div>

        <div class="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-darkbg border border-panelborder">
          <button type="button" id="szAiTabBuilder" class="py-2 rounded-lg font-extrabold bg-sky-500 text-black cursor-pointer">AI SCRIPT</button>
          <button type="button" id="szAiTabFolder" class="py-2 rounded-lg font-extrabold text-gray-400 hover:text-white cursor-pointer">FOLDER BADGE (<span id="szTabFolderCount">0</span>)</button>
        </div>

        <div id="szAiBuilderView" class="space-y-3">
          <div>
            <label class="block text-gray-300 font-bold mb-1">KOLOM AI SCRIPT (MINTA BUATKAN STRATEGY):</label>
            <textarea id="szAiPromptInput" rows="3" placeholder="Contoh: ICT. Setelah BOS/CHoCH, entry di OB/FVG searah, SL di balik OB, TP 1:2, hanya tampilkan sinyal terbaru." class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-sky-400 text-white outline-none resize-none"></textarea>
          </div>

          <button type="button" id="szGenerateSchemaBtn" class="w-full py-2.5 rounded-xl bg-gradient-to-r from-sky-500 to-indigo-600 text-white font-extrabold tracking-wider cursor-pointer">
            BUAT SKEMA STRATEGY (QWEN 4 MAX)
          </button>
          <p id="szSchemaStatus" class="hidden"></p>

          <div id="szSchemaResultCard" class="hidden rounded-xl bg-darkbg border border-sky-500/40 p-3 space-y-2.5">
            <p class="font-extrabold text-sky-400 border-b border-panelborder pb-1">SKEMA STRATEGY DARI AI</p>
            <div id="szSchemaDetailsBody" class="space-y-1.5 text-[9.5px] text-gray-200"></div>

            <div class="pt-2 border-t border-panelborder space-y-2">
              <p class="text-center font-extrabold text-amber-300">Apakah strategy sudah cocok?</p>
              <div class="grid grid-cols-2 gap-2">
                <button type="button" id="szSchemaConfirmYesBtn" class="py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold cursor-pointer">Ya</button>
                <button type="button" id="szSchemaConfirmNoBtn" class="py-2 rounded-xl bg-red-500/20 border border-red-500/45 text-red-300 font-extrabold cursor-pointer">Tidak</button>
              </div>
            </div>

            <div id="szSchemaRevisionBox" class="hidden pt-2 border-t border-red-500/30 space-y-2">
              <label class="block text-red-300 font-bold">KOLOM PERBAIKAN:</label>
              <textarea id="szSchemaRevisionInput" rows="2" placeholder="Tuliskan perbaikan yang diinginkan..." class="w-full px-3 py-2 rounded-xl bg-[#0b0f17] border border-red-500/40 text-white outline-none resize-none"></textarea>
              <button type="button" id="szSubmitRevisionBtn" class="w-full py-2 rounded-xl bg-amber-500 text-black font-extrabold cursor-pointer">KIRIM PERBAIKAN</button>
            </div>
          </div>
        </div>

        <div id="szAiFolderView" class="hidden space-y-3">
          <div class="rounded-xl bg-darkbg border border-amber-500/35 p-2.5 space-y-2">
            <label class="block text-[9px] font-extrabold text-amber-400">IMPORT KODE INTEGRASI (DARI USER LAIN):</label>
            <div class="flex gap-1.5">
              <input type="text" id="szImportShareCodeInp" placeholder="Tempel kode CZS://TV-INT/..." class="flex-1 px-2.5 py-2 rounded-lg bg-[#0b0f17] border border-panelborder text-white outline-none">
              <button type="button" id="szImportShareCodeBtn" class="px-3 py-2 rounded-lg bg-amber-500 text-black font-extrabold cursor-pointer">IMPORT</button>
            </div>
            <p id="szImportFeedback" class="hidden text-[9px]"></p>
          </div>

          <div id="szScriptEditorBox" class="hidden rounded-xl bg-[#0e1522] border border-sky-500/45 p-3 space-y-2">
            <div class="flex items-center justify-between">
              <span class="font-extrabold text-sky-400">EDIT SCRIPT BADGE</span>
              <button type="button" id="szCancelEditScriptBtn" class="text-gray-400 hover:text-white cursor-pointer">Tutup</button>
            </div>
            <input type="text" id="szEditScriptNameInp" class="w-full px-2.5 py-1.5 rounded-lg bg-darkbg border border-panelborder text-white outline-none">
            <textarea id="szEditScriptCodeInp" rows="5" class="w-full px-2.5 py-1.5 rounded-lg bg-darkbg border border-panelborder text-emerald-300 text-[9px] outline-none"></textarea>
            <button type="button" id="szSaveEditedScriptBtn" class="w-full py-2 rounded-lg bg-sky-500 text-black font-extrabold cursor-pointer">SIMPAN PERUBAHAN</button>
          </div>

          <div id="szSavedScriptsCardsWrap" class="space-y-2"></div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('szCloseAiDrawerBtn').addEventListener('click', () => { modal.classList.add('hidden'); modal.style.display = 'none'; });
    document.getElementById('szAiTabBuilder').addEventListener('click', () => switchAiTab('builder'));
    document.getElementById('szAiTabFolder').addEventListener('click', () => switchAiTab('folder'));

    document.getElementById('szGenerateSchemaBtn').addEventListener('click', async () => {
      const promptVal = (document.getElementById('szAiPromptInput').value || '').trim();
      if (!promptVal) { setSchemaStatus('Tulis dulu permintaan indikatornya.', 'err'); return; }
      const btn = document.getElementById('szGenerateSchemaBtn');
      btn.textContent = 'QWEN 4 MAX MENYUSUN SKEMA...';
      btn.disabled = true;
      setSchemaStatus('Qwen 4 Max sedang menyusun skema...', 'info');

      const r = await requestQwenMiddleware('schema', { prompt: promptVal });

      btn.textContent = 'BUAT SKEMA STRATEGY (QWEN 4 MAX)';
      btn.disabled = false;
      document.getElementById('szSchemaRevisionBox').classList.add('hidden');
      if (!r.ok) {
        pendingDraftProposal = null;
        document.getElementById('szSchemaResultCard').classList.add('hidden');
        setSchemaStatus('Skema belum bisa dibuat: ' + r.reason + ' Tidak ada skema default yang dipakai. Coba lagi.', 'err');
        return;
      }
      pendingDraftProposal = Object.assign({}, r.data, { originalPrompt: promptVal });
      setSchemaStatus('Periksa skema di bawah. Setujui jika sudah sesuai, atau kirim perbaikan.', 'info');
      renderSchemaBox(pendingDraftProposal);
    });

    document.getElementById('szSchemaConfirmNoBtn').addEventListener('click', () => {
      document.getElementById('szSchemaRevisionBox').classList.remove('hidden');
      document.getElementById('szSchemaRevisionInput').focus();
    });

    document.getElementById('szSubmitRevisionBtn').addEventListener('click', async () => {
      if (!pendingDraftProposal) return;
      const rev = (document.getElementById('szSchemaRevisionInput').value || '').trim();
      if (!rev) return;
      const btn = document.getElementById('szSubmitRevisionBtn');
      btn.textContent = 'MEMPERBARUI SKEMA...';
      btn.disabled = true;
      const prev = pendingDraftProposal;

      const r = await requestQwenMiddleware('schema', { prompt: prev.originalPrompt, revision: rev, previousSpec: prev.spec });

      btn.textContent = 'KIRIM PERBAIKAN';
      btn.disabled = false;
      if (!r.ok) { setSchemaStatus('Perbaikan gagal: ' + r.reason + ' Skema sebelumnya masih dipakai.', 'err'); return; }
      pendingDraftProposal = Object.assign({}, r.data, { originalPrompt: prev.originalPrompt });
      document.getElementById('szSchemaRevisionInput').value = '';
      document.getElementById('szSchemaRevisionBox').classList.add('hidden');
      setSchemaStatus('Skema diperbarui. Periksa lagi sebelum disetujui.', 'info');
      renderSchemaBox(pendingDraftProposal);
    });

    document.getElementById('szSchemaConfirmYesBtn').addEventListener('click', async () => {
      if (!pendingDraftProposal) return;
      const btn = document.getElementById('szSchemaConfirmYesBtn');
      btn.textContent = 'MEMBUAT...';
      btn.disabled = true;

      const r = await requestQwenMiddleware('compile', { prompt: pendingDraftProposal.originalPrompt, approvedSchema: pendingDraftProposal });

      btn.textContent = 'Ya';
      btn.disabled = false;
      if (!r.ok) { setSchemaStatus('Indikator belum dibuat: ' + r.reason, 'err'); return; }

      const compiled = r.data;
      const activeUser = JSON.parse(localStorage.getItem('sz_active_user') || 'null');
      const list = getSavedAiScripts();
      list.unshift({
        id: makeScriptId(),
        name: String(compiled.name || pendingDraftProposal.name).toUpperCase(),
        author: activeUser?.name || activeUser?.email?.split('@')[0] || 'Charting Z Trader',
        summary: compiled.summary || pendingDraftProposal.indicators,
        spec: compiled.spec,
        pineCode: compiled.pineCode,
        active: true,
        createdAt: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB'
      });
      saveAiScripts(list);

      document.getElementById('szSchemaResultCard').classList.add('hidden');
      document.getElementById('szAiPromptInput').value = '';
      pendingDraftProposal = null;
      setSchemaStatus('Indikator dibuat dan langsung aktif di chart.', 'ok');
      switchAiTab('folder');
    });

    document.getElementById('szImportShareCodeBtn').addEventListener('click', () => {
      const inp = document.getElementById('szImportShareCodeInp');
      const fb = document.getElementById('szImportFeedback');
      const decoded = decodeShareCode(inp.value);
      if (!decoded) {
        fb.className = 'text-[9px] text-red-400';
        fb.textContent = 'Kode integrasi tidak valid.';
        fb.classList.remove('hidden');
        return;
      }
      const list = getSavedAiScripts();
      list.unshift({
        id: makeScriptId(),
        name: `${decoded.name} (Shared)`,
        author: decoded.author || 'Shared User',
        summary: decoded.summary || 'Imported Script',
        spec: decoded.spec,
        pineCode: decoded.pineCode || buildPineFromSpec(decoded.name, decoded.spec),
        active: true,
        createdAt: new Date().toLocaleString('id-ID', { timeZone: 'Asia/Jakarta' }) + ' WIB'
      });
      saveAiScripts(list);
      inp.value = '';
      fb.className = 'text-[9px] text-emerald-400';
      fb.textContent = 'Script berhasil di-import ke Folder Badge!';
      fb.classList.remove('hidden');
      setTimeout(() => fb.classList.add('hidden'), 2800);
    });

    document.getElementById('szCancelEditScriptBtn').addEventListener('click', () => {
      editingScriptId = null;
      document.getElementById('szScriptEditorBox').classList.add('hidden');
    });

    document.getElementById('szSaveEditedScriptBtn').addEventListener('click', () => {
      if (!editingScriptId) return;
      const list = getSavedAiScripts();
      const target = list.find((s) => s.id === editingScriptId);
      if (target) {
        const nextName = document.getElementById('szEditScriptNameInp').value.trim();
        const nextCode = document.getElementById('szEditScriptCodeInp').value;
        if (nextName) target.name = nextName.toUpperCase();
        target.pineCode = nextCode;
        saveAiScripts(list);
      }
      editingScriptId = null;
      document.getElementById('szScriptEditorBox').classList.add('hidden');
    });

    document.getElementById('szSavedScriptsCardsWrap').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-scr-act]');
      if (!btn) return;
      const act = btn.dataset.scrAct;
      const id = btn.dataset.scrId;
      const list = getSavedAiScripts();
      const idx = list.findIndex((s) => s.id === id);
      if (idx < 0) return;

      if (act === 'toggle') {
        list[idx].active = !list[idx].active;
        saveAiScripts(list);
      } else if (act === 'edit') {
        editingScriptId = id;
        document.getElementById('szEditScriptNameInp').value = list[idx].name;
        document.getElementById('szEditScriptCodeInp').value = list[idx].pineCode || '';
        document.getElementById('szScriptEditorBox').classList.remove('hidden');
      } else if (act === 'share') {
        const code = encodeShareCode(list[idx]);
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code);
        const orig = btn.innerHTML;
        btn.textContent = 'TERSALIN!';
        setTimeout(() => { btn.innerHTML = orig; }, 1500);
      } else if (act === 'del') {
        list.splice(idx, 1);
        saveAiScripts(list);
      }
    });
  }

  function renderSchemaBox(p) {
    const card = document.getElementById('szSchemaResultCard');
    const body = document.getElementById('szSchemaDetailsBody');
    if (!card || !body) return;
    const notes = Array.isArray(p.notes) && p.notes.length
      ? `<div class="p-2 rounded bg-[#0b0f17] border border-slate-600"><span class="text-gray-400 font-bold">Catatan:</span> ${p.notes.map(n => escapeHtml(String(n))).join('<br>')}</div>`
      : '';
    body.innerHTML = `
      <div class="p-2 rounded bg-[#0b0f17] border border-panelborder"><span class="text-gray-400">Nama:</span> <b class="text-white">${escapeHtml(String(p.name || ''))}</b></div>
      <div class="p-2 rounded bg-[#0b0f17] border border-panelborder"><span class="text-gray-400">Indikator:</span> <b class="text-sky-300">${escapeHtml(String(p.indicators || '-'))}</b></div>
      <div class="p-2 rounded bg-[#0b0f17] border border-emerald-500/30"><span class="text-emerald-400 font-bold">BUY:</span> ${escapeHtml(String(p.buyCondition || '-'))}</div>
      <div class="p-2 rounded bg-[#0b0f17] border border-red-500/30"><span class="text-red-400 font-bold">SELL:</span> ${escapeHtml(String(p.sellCondition || '-'))}</div>
      <div class="p-2 rounded bg-[#0b0f17] border border-amber-500/30"><span class="text-amber-300 font-bold">Risk:</span> ${escapeHtml(String(p.riskManagement || '-'))}</div>
      ${notes}
    `;
    card.classList.remove('hidden');
  }

  function switchAiTab(tab) {
    const bBtn = document.getElementById('szAiTabBuilder');
    const fBtn = document.getElementById('szAiTabFolder');
    const bView = document.getElementById('szAiBuilderView');
    const fView = document.getElementById('szAiFolderView');
    if (tab === 'folder') {
      fBtn.className = 'py-2 rounded-lg font-extrabold bg-amber-500 text-black cursor-pointer';
      bBtn.className = 'py-2 rounded-lg font-extrabold text-gray-400 hover:text-white cursor-pointer';
      fView.classList.remove('hidden');
      bView.classList.add('hidden');
      renderSavedScriptsFolder();
    } else {
      bBtn.className = 'py-2 rounded-lg font-extrabold bg-sky-500 text-black cursor-pointer';
      fBtn.className = 'py-2 rounded-lg font-extrabold text-gray-400 hover:text-white cursor-pointer';
      bView.classList.remove('hidden');
      fView.classList.add('hidden');
    }
  }

  function openAiScriptModal(tab = 'builder') {
    ensureAiScriptModalDOM();
    const modal = document.getElementById('szAiScriptDrawerModal');
    modal.classList.remove('hidden');
    modal.style.display = 'flex';
    switchAiTab(tab);
  }

  function renderSavedScriptsFolder() {
    const wrap = document.getElementById('szSavedScriptsCardsWrap');
    const tabCnt = document.getElementById('szTabFolderCount');
    const list = getSavedAiScripts();
    if (tabCnt) tabCnt.textContent = String(list.length);
    if (!wrap) return;

    if (!list.length) {
      wrap.innerHTML = `<div class="rounded-xl bg-darkbg border border-panelborder p-4 text-center text-gray-500">Belum ada Card Badge script tersimpan.</div>`;
      return;
    }

    wrap.innerHTML = list.map((s) => `
      <div class="rounded-xl bg-darkbg border ${s.active ? 'border-emerald-500/45' : 'border-panelborder'} p-3 space-y-2">
        <div class="min-w-0">
          <span class="px-1.5 py-0.5 rounded ${s.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-gray-800 text-gray-400'} text-[8px] font-extrabold">
            ${s.active ? 'AKTIF DI CHART' : 'NONAKTIF'}
          </span>
          <p class="text-[11px] font-extrabold text-white mt-1 truncate">${escapeHtml(s.name)}</p>
          <p class="text-[8.5px] text-sky-300 truncate">${escapeHtml(s.summary || '')}</p>
        </div>
        <div class="grid grid-cols-4 gap-1.5 pt-1 border-t border-panelborder/70 text-[8.5px] font-extrabold">
          <button type="button" data-scr-act="toggle" data-scr-id="${escapeHtml(s.id)}" class="py-1.5 rounded-lg ${s.active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-gray-800 text-gray-300'} cursor-pointer">${s.active ? 'ON' : 'OFF'}</button>
          <button type="button" data-scr-act="edit" data-scr-id="${escapeHtml(s.id)}" class="py-1.5 rounded-lg bg-sky-500/15 text-sky-300 cursor-pointer">EDIT</button>
          <button type="button" data-scr-act="share" data-scr-id="${escapeHtml(s.id)}" class="py-1.5 rounded-lg bg-amber-500/15 text-amber-300 cursor-pointer">SHARE</button>
          <button type="button" data-scr-act="del" data-scr-id="${escapeHtml(s.id)}" class="py-1.5 rounded-lg bg-red-500/15 text-red-300 cursor-pointer">HAPUS</button>
        </div>
      </div>
    `).join('');
  }

  function mountAll() {
    if (!overlayRegistered) overlayRegistered = registerOverlayWithChart();
    injectIntoNativeIndicatorPopup();
    syncTopIndicatorBadgeCount();
    redrawAllIndicators();
  }

  window.__czIndicatorsMount = mountAll;

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      mountAll();
      setInterval(mountAll, 800);
    });
  } else {
    mountAll();
    setInterval(mountAll, 800);
  }
})();
