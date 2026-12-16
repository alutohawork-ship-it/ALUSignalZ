/**
 * api-bridge.js v6.3 — ALUSignalZ Unified Biquote Feed, Auth Router & Playbook Engine
 * - Direct Biquote-first live & OHLC feed (no API key required) + Worker failover
 * - Hard blocks XTBFX / XBTFX / FXOpen fetch & WebSocket leaks + actively locks WS badge to BIQUOTE LIVE
 * - Direct DOM ticker price updater fallback so prices never stay stuck on "--.--"
 * - Auto-routes all /api/* requests (login/auth/user-info/admin/trial/bot) to Cloudflare Workers
 * - M1 Entry Trigger only + M5 SL Range Zone for Scalping & Crypto SL calibration
 */
(function () {
  'use strict';

  if (window.__ALU_BRIDGE_V63__) return;
  window.__ALU_BRIDGE_V63__ = true;
  window.XBTFX_DISABLED = true;

  const API_BASES = [
    'https://alusignalz.alutoha-work.workers.dev',
    'https://alusignalz-cadangan.alutoha-work.workers.dev'
  ];

  const BIQUOTE_BASE = 'https://biquote.io/api';
  const SIG_PAIRS = [
    'XAUUSD', 'BTCUSD', 'ETHUSD', 'USDJPY', 'GBPUSD', 'EURUSD', 'GBPJPY',
    'XAGUSD', 'USTEC', 'US30', 'US500', 'DE30', 'UK100', 'JP225'
  ];

  const BIQUOTE_SYM_MAP = {
    XAUUSD: 'XAUUSD',
    BTCUSD: 'BTCUSD',
    ETHUSD: 'ETHUSD',
    USDJPY: 'USDJPY',
    GBPUSD: 'GBPUSD',
    EURUSD: 'EURUSD',
    GBPJPY: 'GBPJPY',
    XAGUSD: 'XAGUSD',
    USTEC: 'USTEC',
    NAS100: 'USTEC',
    US30: 'US30',
    USA30: 'US30',
    US500: 'US500',
    SPX500: 'US500',
    DE30: 'DE30',
    GER40: 'DE30',
    UK100: 'UK100',
    FTSE100: 'UK100',
    JP225: 'JP225',
    JPN225: 'JP225'
  };

  const TF_MAP_BIQUOTE = {
    '1': '1m', M1: '1m', m1: '1m', '1m': '1m',
    '5': '5m', M5: '5m', m5: '5m', '5m': '5m',
    '15': '15m', M15: '15m', m15: '15m', '15m': '15m',
    '30': '30m', M30: '30m', m30: '30m', '30m': '30m',
    '60': '1h', H1: '1h', h1: '1h', '1h': '1h',
    '240': '4h', H4: '4h', h4: '4h', '4h': '4h',
    D: '1d', D1: '1d', d1: '1d', '1d': '1d'
  };

  const PIP_SIZE = {
    XAUUSD: 0.1,
    XAGUSD: 0.01,
    BTCUSD: 1.0,
    ETHUSD: 0.1,
    USDJPY: 0.01,
    GBPJPY: 0.01,
    GBPUSD: 0.0001,
    EURUSD: 0.0001,
    USTEC: 1.0,
    US30: 1.0,
    US500: 0.1,
    DE30: 1.0,
    UK100: 1.0,
    JP225: 1.0
  };

  const DECIMALS = {
    XAUUSD: 2,
    XAGUSD: 3,
    BTCUSD: 2,
    ETHUSD: 2,
    USDJPY: 3,
    GBPJPY: 3,
    GBPUSD: 5,
    EURUSD: 5,
    USTEC: 2,
    US30: 2,
    US500: 2,
    DE30: 2,
    UK100: 2,
    JP225: 0
  };

  const state = {
    activeBaseIdx: 0,
    quotes: {},
    lastQuoteTs: {},
    liveSeen: {},
    liveInflight: null,
    liveInflightStartedAt: 0,
    lastLiveFetchAt: 0,
    directCooldownUntil: 0,
    wsStatus: 'BIQUOTE LIVE',
    wsIsStale: false,
    pollBusy: false,
    pollStartedAt: 0,
    candleCache: {},
    recentMtfSnapshot: {}
  };

  // 1. Hard-block legacy XTBFX / XBTFX / FXOpen WebSockets
  const OrigWebSocket = window.WebSocket;
  if (typeof OrigWebSocket === 'function') {
    window.WebSocket = function (url, protocols) {
      const u = String(url || '');
      if (/xbtfx|xtbfx|fxopen|ticktrader/i.test(u)) {
        return {
          url: u,
          readyState: 3,
          close: function () {},
          send: function () {},
          addEventListener: function () {},
          removeEventListener: function () {}
        };
      }
      return protocols !== undefined ? new OrigWebSocket(url, protocols) : new OrigWebSocket(url);
    };
    window.WebSocket.prototype = OrigWebSocket.prototype;
  }

  function normSym(s) {
    const clean = String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return BIQUOTE_SYM_MAP[clean] || clean;
  }

  function normTf(tf) {
    const k = String(tf || 'M5').trim();
    return TF_MAP_BIQUOTE[k] || TF_MAP_BIQUOTE[k.toUpperCase()] || '5m';
  }

  function pipOf(sym) {
    return PIP_SIZE[normSym(sym)] || 0.0001;
  }

  function decOf(sym) {
    const d = DECIMALS[normSym(sym)];
    return typeof d === 'number' ? d : 2;
  }

  function roundPrice(sym, val) {
    const n = Number(val);
    if (!Number.isFinite(n)) return 0;
    const d = decOf(sym);
    return Number(n.toFixed(d));
  }

  function formatDisplayPrice(sym, val) {
    const n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return '--.--';
    const d = decOf(sym);
    return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  function applyBadgeText(el, label, stale) {
    if (!el) return;
    if (el.textContent.trim() !== label) el.textContent = label;
    el.style.color = stale ? '#fbbf24' : '#34d399';
    el.style.borderColor = stale ? 'rgba(251,191,36,0.45)' : 'rgba(52,211,153,0.45)';
  }

  function syncAllWsBadges() {
    const label = 'WS: ' + state.wsStatus;
    const badges = document.querySelectorAll('#wsStatusBadge, [data-ws-badge], .ws-status-pill');
    badges.forEach(function (el) { applyBadgeText(el, label, state.wsIsStale); });

    const allEls = document.querySelectorAll('span, div, button');
    for (let i = 0; i < allEls.length; i++) {
      const el = allEls[i];
      if (el.childElementCount === 0) {
        const txt = (el.textContent || '').trim();
        if (/^WS:\s*/i.test(txt) && txt !== label) {
          applyBadgeText(el, label, state.wsIsStale);
        }
      }
    }
  }

  function updateWsBadge(mode, stale) {
    const cleanMode = String(mode || 'BIQUOTE LIVE').replace(/xbtfx|xtbfx|fxopen|closed|connecting|token/gi, 'BIQUOTE');
    state.wsStatus = stale ? 'API STALE' : (cleanMode.includes('BIQUOTE') ? cleanMode : 'BIQUOTE LIVE');
    state.wsIsStale = Boolean(stale);
    syncAllWsBadges();
  }

  // Guard against any inline script overwriting WS badge with XBTFX / CLOSED
  function startBadgeGuard() {
    if (typeof MutationObserver === 'function') {
      const obs = new MutationObserver(function (mutations) {
        const expected = 'WS: ' + state.wsStatus;
        for (let i = 0; i < mutations.length; i++) {
          const target = mutations[i].target;
          const el = target && target.nodeType === 3 ? target.parentElement : target;
          if (!el || el.childElementCount > 0) continue;
          const txt = (el.textContent || '').trim();
          if (/^WS:\s*/i.test(txt) && (/xbtfx|xtbfx|fxopen|closed|token/i.test(txt) || txt !== expected)) {
            applyBadgeText(el, expected, state.wsIsStale);
          }
        }
      });
      const attach = function () {
        if (document.body) {
          obs.observe(document.body, { childList: true, characterData: true, subtree: true });
        }
      };
      if (document.body) attach();
      else window.addEventListener('DOMContentLoaded', attach, { once: true });
    }
    setInterval(syncAllWsBadges, 500);
  }

  // Direct DOM fallback updater if inline XBTFX listener stopped updating "--.--"
  function syncDomTickers() {
    const syms = Object.keys(state.quotes);
    if (!syms.length) return;

    syms.forEach(function (sym) {
      const q = state.quotes[sym];
      if (!q || !q.price) return;
      const formatted = formatDisplayPrice(sym, q.price);
      const pctStr = (q.changePct >= 0 ? '▲ +' : '▼ ') + q.changePct.toFixed(2) + '%';

      const directIds = [
        'price-' + sym, 'ticker-' + sym, 'quote-' + sym,
        'price_' + sym, 'ticker_' + sym, sym + '_price'
      ];
      for (let i = 0; i < directIds.length; i++) {
        const el = document.getElementById(directIds[i]);
        if (el && el.textContent.trim() !== formatted) el.textContent = formatted;
      }

      const dataNodes = document.querySelectorAll('[data-symbol="' + sym + '"], [data-pair="' + sym + '"]');
      dataNodes.forEach(function (card) {
        const priceEl = card.querySelector('.price, .ticker-price, [data-price]');
        if (priceEl && priceEl.textContent.trim() !== formatted) {
          priceEl.textContent = formatted;
        }
        const pctEl = card.querySelector('.change, .pct, [data-change]');
        if (pctEl && pctEl.textContent.trim() !== pctStr) {
          pctEl.textContent = pctStr;
          pctEl.style.color = q.changePct >= 0 ? '#34d399' : '#f87171';
        }
      });
    });
  }

  async function fetchJsonTimeout(url, opts, timeoutMs) {
    const ctrl = new AbortController();
    const timer = setTimeout(function () {
      try { ctrl.abort(); } catch (_) {}
    }, timeoutMs || 5000);
    try {
      const res = await fetch(url, Object.assign({ cache: 'no-store' }, opts || {}, { signal: ctrl.signal }));
      const text = await res.text();
      let data = null;
      try { data = JSON.parse(text); } catch (_) { data = { raw: text }; }
      return { ok: res.ok, status: res.status, data: data };
    } finally {
      clearTimeout(timer);
    }
  }

  function isPrimaryOnlyEndpoint(path) {
    return /\/api\/(user-info|generate|admin|auth|login|trial|quota)/i.test(String(path || ''));
  }

  async function fetchWithFailover(path, opts, timeoutMs) {
    const order = isPrimaryOnlyEndpoint(path)
      ? [0, 1]
      : [state.activeBaseIdx, state.activeBaseIdx === 0 ? 1 : 0];

    let lastErr = null;
    for (let i = 0; i < order.length; i++) {
      const idx = order[i];
      const url = API_BASES[idx] + path;
      try {
        const res = await fetchJsonTimeout(url, opts, timeoutMs || 6500);
        if (res.ok && res.data && !res.data.error) {
          if (!isPrimaryOnlyEndpoint(path)) state.activeBaseIdx = idx;
          return res.data;
        }
        lastErr = new Error((res.data && res.data.error) || ('HTTP ' + res.status));
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr || new Error('Worker unreachable');
  }

  function ingestQuote(sym, raw) {
    const s = normSym(sym);
    if (!s) return null;
    const price = Number(raw.price ?? raw.close ?? raw.last ?? raw.bid ?? raw.ask);
    if (!Number.isFinite(price) || price <= 0) return null;

    const now = Date.now();
    const ts = Number(raw.ts || raw.timestamp || now);
    const prevTs = state.lastQuoteTs[s] || 0;
    if (ts + 1500 < prevTs && state.quotes[s]) {
      return state.quotes[s];
    }

    const bid = Number.isFinite(Number(raw.bid)) && Number(raw.bid) > 0 ? Number(raw.bid) : price;
    const ask = Number.isFinite(Number(raw.ask)) && Number(raw.ask) > 0 ? Number(raw.ask) : price;
    const prevClose = Number(raw.prevClose ?? raw.open ?? (state.quotes[s] && state.quotes[s].prevClose) ?? price);
    const changePct = Number.isFinite(Number(raw.changePct ?? raw.change_percent))
      ? Number(raw.changePct ?? raw.change_percent)
      : (prevClose > 0 ? ((price - prevClose) / prevClose) * 100 : 0);

    const q = {
      symbol: s,
      price: roundPrice(s, price),
      bid: roundPrice(s, bid),
      ask: roundPrice(s, ask),
      prevClose: roundPrice(s, prevClose),
      changePct: Number(changePct.toFixed(2)),
      ts: now,
      source: 'biquote',
      provider: 'biquote',
      stale: Boolean(raw.stale)
    };

    state.quotes[s] = q;
    state.lastQuoteTs[s] = now;
    return q;
  }

  async function fetchDirectBiquoteLive(symbols) {
    if (Date.now() < state.directCooldownUntil) return null;
    try {
      const res = await fetchJsonTimeout(BIQUOTE_BASE + '/latest?_t=' + Date.now(), { method: 'GET' }, 5000);
      if (!res.ok || !res.data) throw new Error('Biquote latest HTTP ' + res.status);

      const list = Array.isArray(res.data)
        ? res.data
        : Array.isArray(res.data.data)
          ? res.data.data
          : (typeof res.data === 'object' ? Object.entries(res.data).map(function (kv) {
              return Object.assign({ symbol: kv[0] }, typeof kv[1] === 'object' ? kv[1] : { price: kv[1] });
            }) : []);

      let matched = 0;
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const sym = normSym(item.symbol || item.pair || item.ticker || item.name);
        if (!sym) continue;
        if (ingestQuote(sym, item)) matched++;
      }

      if (matched === 0) throw new Error('No symbols matched from Biquote');

      const out = {};
      const reqList = (symbols && symbols.length ? symbols : SIG_PAIRS).map(normSym);
      for (let i = 0; i < reqList.length; i++) {
        const s = reqList[i];
        if (state.quotes[s]) out[s] = state.quotes[s];
      }
      return out;
    } catch (_) {
      state.directCooldownUntil = Date.now() + 1500;
      return null;
    }
  }

  async function fetchDirectBiquoteCandles(symbol, tf, limit) {
    const s = normSym(symbol);
    const interval = normTf(tf);
    const count = Math.min(Math.max(Number(limit) || 200, 10), 500);
    const url = BIQUOTE_BASE + '/' + encodeURIComponent(s) + '/ohlc?interval=' + encodeURIComponent(interval) + '&limit=' + count + '&_t=' + Date.now();
    const res = await fetchJsonTimeout(url, { method: 'GET' }, 5500);
    if (!res.ok || !res.data) throw new Error('Biquote OHLC failed');

    const rows = Array.isArray(res.data)
      ? res.data
      : Array.isArray(res.data.candles)
        ? res.data.candles
        : Array.isArray(res.data.data)
          ? res.data.data
          : [];

    const candles = [];
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const tRaw = Number(r.time ?? r.t ?? r.ts ?? r.timestamp ?? Date.parse(r.date || r.datetime || ''));
      const time = tRaw > 1e12 ? Math.floor(tRaw / 1000) : Math.floor(tRaw);
      const open = Number(r.open ?? r.o);
      const high = Number(r.high ?? r.h);
      const low = Number(r.low ?? r.l);
      const close = Number(r.close ?? r.c);
      if (!Number.isFinite(time) || !Number.isFinite(open) || !Number.isFinite(close)) continue;
      candles.push({
        time: time,
        open: roundPrice(s, open),
        high: roundPrice(s, Math.max(high, open, close)),
        low: roundPrice(s, Math.min(low, open, close)),
        close: roundPrice(s, close),
        volume: Number(r.volume ?? r.v ?? 0)
      });
    }

    candles.sort(function (a, b) { return a.time - b.time; });
    if (candles.length > 0) {
      const last = candles[candles.length - 1];
      ingestQuote(s, { price: last.close, open: candles[0].open, ts: Date.now() });
    }
    return candles;
  }

  function liveResponse(symbols, sourceMode, forceStale) {
    const req = (symbols && symbols.length ? symbols : SIG_PAIRS).map(normSym);
    const quotes = {};
    const now = Date.now();
    let freshCount = 0;
    let totalCount = 0;

    for (let i = 0; i < req.length; i++) {
      const s = req[i];
      const q = state.quotes[s];
      if (!q) continue;
      totalCount++;
      const isFresh = !q.stale && (now - q.ts) < 15000;
      if (isFresh) freshCount++;
      quotes[s] = Object.assign({}, q, { stale: !isFresh });
    }

    const allStale = Boolean(forceStale) || (totalCount > 0 && freshCount === 0);
    updateWsBadge(sourceMode, allStale);

    return {
      ok: true,
      source: sourceMode,
      provider: 'biquote',
      stale: allStale,
      quotes: quotes,
      ts: now
    };
  }

  async function realLive(symbols) {
    const now = Date.now();
    const list = Array.from(new Set((symbols || []).concat(SIG_PAIRS).map(normSym)));
    list.forEach(function (s) { state.liveSeen[s] = now; });

    const prioritized = list
      .sort(function (a, b) { return (state.liveSeen[b] || 0) - (state.liveSeen[a] || 0); })
      .slice(0, 24);

    if (state.liveInflight && (now - state.liveInflightStartedAt) > 6500) {
      state.liveInflight = null;
    }

    if (!state.liveInflight && (now - state.lastLiveFetchAt) >= 550) {
      state.liveInflightStartedAt = now;
      state.liveInflight = (async function () {
        try {
          const direct = await fetchDirectBiquoteLive(prioritized);
          if (direct && Object.keys(direct).length > 0) {
            state.lastLiveFetchAt = Date.now();
            return liveResponse(prioritized, 'BIQUOTE LIVE', false);
          }

          const fb = await fetchWithFailover('/api/candles', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'live',
              symbols: prioritized,
              provider: 'biquote',
              source: 'biquote',
              preferBiquote: true,
              disableXtbfx: true,
              disableFxOpen: true,
              nocache: true,
              _t: Date.now()
            })
          }, 5000);

          const fbQuotes = (fb && (fb.quotes || fb.data)) || {};
          Object.keys(fbQuotes).forEach(function (k) {
            ingestQuote(k, fbQuotes[k]);
          });
          state.lastLiveFetchAt = Date.now();
          const modeLabel = state.activeBaseIdx === 0 ? 'BIQUOTE API' : 'BIQUOTE CADANGAN';
          return liveResponse(prioritized, modeLabel, Boolean(fb && fb.stale));
        } catch (_) {
          return liveResponse(prioritized, state.wsStatus || 'API STALE', true);
        } finally {
          state.liveInflight = null;
        }
      })();
    }

    if (state.liveInflight) return state.liveInflight;
    return liveResponse(prioritized, state.wsStatus || 'BIQUOTE LIVE', false);
  }

  async function getCandles(symbol, tf, limit) {
    const s = normSym(symbol);
    const t = String(tf || 'M5').toUpperCase();
    const lim = Number(limit) || 200;
    const cacheKey = s + '_' + t;

    try {
      const directCandles = await fetchDirectBiquoteCandles(s, t, lim);
      if (directCandles && directCandles.length >= 5) {
        state.candleCache[cacheKey] = { ts: Date.now(), candles: directCandles };
        state.recentMtfSnapshot[cacheKey] = { ts: Date.now(), candles: directCandles };
        return { ok: true, symbol: s, tf: t, provider: 'biquote', candles: directCandles };
      }
    } catch (_) {}

    const fb = await fetchWithFailover('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'candles',
        symbol: s,
        tf: t,
        limit: lim,
        provider: 'biquote',
        source: 'biquote',
        preferBiquote: true,
        disableXtbfx: true,
        disableFxOpen: true,
        nocache: true,
        _t: Date.now()
      })
    }, 6500);

    const candles = (fb && fb.candles) || [];
    if (candles.length > 0) {
      state.candleCache[cacheKey] = { ts: Date.now(), candles: candles };
      state.recentMtfSnapshot[cacheKey] = { ts: Date.now(), candles: candles };
    }
    return { ok: true, symbol: s, tf: t, provider: 'biquote', candles: candles };
  }

  function analyzeTfStructure(sym, tf, candles) {
    if (!Array.isArray(candles) || candles.length < 10) {
      return { tf: tf, bias: 'NEUTRAL', avgRange14: 0, lastClose: 0, choch: false, bos: false, ob: null, fvg: null };
    }
    const recent = candles.slice(-60);
    const last14 = candles.slice(-14);
    let sumRange = 0;
    for (let i = 0; i < last14.length; i++) {
      sumRange += Math.max(0, last14[i].high - last14[i].low);
    }
    const avgRange14 = sumRange / Math.max(1, last14.length);

    const first = recent[0];
    const mid = recent[Math.floor(recent.length / 2)];
    const last = recent[recent.length - 1];
    const prev = recent[recent.length - 2];
    const prev2 = recent[recent.length - 3];

    let bias = 'NEUTRAL';
    if (last.close > mid.close && mid.close >= first.close) bias = 'BULLISH';
    else if (last.close < mid.close && mid.close <= first.close) bias = 'BEARISH';
    else if (last.close > prev2.close && last.close > prev.high) bias = 'BULLISH';
    else if (last.close < prev2.close && last.close < prev.low) bias = 'BEARISH';

    const swingHigh = Math.max.apply(null, recent.slice(-20, -2).map(function (c) { return c.high; }));
    const swingLow = Math.min.apply(null, recent.slice(-20, -2).map(function (c) { return c.low; }));
    const bos = (bias === 'BULLISH' && last.close > swingHigh) || (bias === 'BEARISH' && last.close < swingLow);
    const choch = (bias === 'BEARISH' && last.close > swingHigh) || (bias === 'BULLISH' && last.close < swingLow);

    let ob = null;
    let fvg = null;
    for (let i = recent.length - 3; i >= 3; i--) {
      const c0 = recent[i - 2];
      const c1 = recent[i - 1];
      const c2 = recent[i];
      if (!fvg && c2.low > c0.high) {
        fvg = { dir: 'BUY', top: roundPrice(sym, c2.low), bottom: roundPrice(sym, c0.high) };
      } else if (!fvg && c2.high < c0.low) {
        fvg = { dir: 'SELL', top: roundPrice(sym, c0.low), bottom: roundPrice(sym, c2.high) };
      }
      if (!ob && c1.close < c1.open && c2.close > c1.high) {
        ob = { dir: 'BUY', high: roundPrice(sym, c1.high), low: roundPrice(sym, c1.low) };
      } else if (!ob && c1.close > c1.open && c2.close < c1.low) {
        ob = { dir: 'SELL', high: roundPrice(sym, c1.high), low: roundPrice(sym, c1.low) };
      }
      if (ob && fvg) break;
    }

    return {
      tf: tf,
      bias: bias,
      avgRange14: avgRange14,
      lastClose: last.close,
      swingHigh: roundPrice(sym, swingHigh),
      swingLow: roundPrice(sym, swingLow),
      bos: bos,
      choch: choch,
      ob: ob,
      fvg: fvg
    };
  }

  function computePivots(sym, d1Candles) {
    if (!Array.isArray(d1Candles) || d1Candles.length < 2) return null;
    const prev = d1Candles[d1Candles.length - 2];
    const pp = (prev.high + prev.low + prev.close) / 3;
    const r1 = 2 * pp - prev.low;
    const s1 = 2 * pp - prev.high;
    const r2 = pp + (prev.high - prev.low);
    const s2 = pp - (prev.high - prev.low);
    const r3 = prev.high + 2 * (pp - prev.low);
    const s3 = prev.low - 2 * (prev.high - pp);
    return {
      PP: roundPrice(sym, pp),
      R1: roundPrice(sym, r1),
      R2: roundPrice(sym, r2),
      R3: roundPrice(sym, r3),
      S1: roundPrice(sym, s1),
      S2: roundPrice(sym, s2),
      S3: roundPrice(sym, s3)
    };
  }

  function getTfsForStyle(style) {
    const st = String(style || 'SCALPING').toUpperCase();
    if (st.includes('SWING')) return ['D1', 'H4', 'H1'];
    if (st.includes('INTRA')) return ['H4', 'H1', 'M15', 'M5'];
    return ['H1', 'M15', 'M5', 'M1'];
  }

  function computeProTrendConsensus(style, structMap) {
    const st = String(style || 'SCALPING').toUpperCase();
    const weights = st.includes('SWING')
      ? { D1: 3, H4: 2, H1: 1 }
      : st.includes('INTRA')
        ? { H4: 3, H1: 2, M15: 1.5, M5: 1 }
        : { H1: 3, M15: 2, M5: 1.5 };

    let score = 0;
    Object.keys(weights).forEach(function (tf) {
      const info = structMap[tf];
      if (!info) return;
      if (info.bias === 'BULLISH') score += weights[tf];
      else if (info.bias === 'BEARISH') score -= weights[tf];
    });

    const dir = score >= 1.5 ? 'BUY' : score <= -1.5 ? 'SELL' : 'NEUTRAL';
    return { dir: dir, score: score, style: st };
  }

  function minSlPipsFor(sym, style, avgRange14) {
    const s = normSym(sym);
    const st = String(style || 'SCALPING').toUpperCase();
    const pip = pipOf(s);
    const atrPips = avgRange14 > 0 ? Math.round((avgRange14 * 0.65) / pip) : 0;

    let floor = 12;
    if (s === 'BTCUSD') {
      floor = st.includes('SWING') ? 500 : st.includes('INTRA') ? 280 : 150;
    } else if (s === 'ETHUSD') {
      floor = st.includes('SWING') ? 300 : st.includes('INTRA') ? 150 : 80;
    } else if (s === 'XAUUSD') {
      floor = st.includes('SWING') ? 120 : st.includes('INTRA') ? 60 : 30;
    } else if (s === 'XAGUSD') {
      floor = st.includes('SWING') ? 80 : st.includes('INTRA') ? 45 : 25;
    } else if (/^(USTEC|US30|US500|DE30|UK100|JP225)$/.test(s)) {
      floor = st.includes('SWING') ? 150 : st.includes('INTRA') ? 80 : 40;
    } else {
      floor = st.includes('SWING') ? 45 : st.includes('INTRA') ? 22 : 12;
    }
    return Math.max(floor, atrPips);
  }

  async function enrichGenerateRequest(body) {
    const sym = normSym(body.symbol || body.pair || 'XAUUSD');
    const style = String(body.style || body.timeframe_style || 'SCALPING').toUpperCase();
    const tfs = getTfsForStyle(style);
    const needD1Pivot = !tfs.includes('D1');

    const tasks = tfs.map(function (tf) {
      const lim = tf === 'M1' ? 120 : 200;
      return getCandles(sym, tf, lim).catch(function () { return { candles: [] }; });
    });
    if (needD1Pivot) {
      tasks.push(getCandles(sym, 'D1', 5).catch(function () { return { candles: [] }; }));
    }

    const [liveRes, ...candleResults] = await Promise.all([
      realLive([sym]),
      ...tasks
    ]);

    const structMap = {};
    tfs.forEach(function (tf, idx) {
      const c = (candleResults[idx] && candleResults[idx].candles) || [];
      structMap[tf] = analyzeTfStructure(sym, tf, c);
    });

    const d1Candles = needD1Pivot
      ? ((candleResults[candleResults.length - 1] && candleResults[candleResults.length - 1].candles) || [])
      : ((candleResults[tfs.indexOf('D1')] && candleResults[tfs.indexOf('D1')].candles) || []);
    const pivots = computePivots(sym, d1Candles);
    const consensus = computeProTrendConsensus(style, structMap);
    const liveQuote = (liveRes && liveRes.quotes && liveRes.quotes[sym]) || state.quotes[sym] || null;

    const lines = [
      'PAIR: ' + sym + ' | STYLE: ' + style + ' | LIVE: ' + (liveQuote ? liveQuote.price : 'N/A'),
      'ARAH ARUS UTAMA (PRO-TREND): ' + consensus.dir + ' (score=' + consensus.score + ')',
      'ATURAN WAJIB: M1 HANYA PEMICU ENTRY (ENTRY_TRIGGER_ONLY). SL RANGE ZONE SCALPING TETAP PAKAI M5.'
    ];
    if (pivots) {
      lines.push('PIVOT D1: PP=' + pivots.PP + ' | R1=' + pivots.R1 + ' R2=' + pivots.R2 + ' R3=' + pivots.R3 + ' | S1=' + pivots.S1 + ' S2=' + pivots.S2 + ' S3=' + pivots.S3);
    }
    tfs.forEach(function (tf) {
      const st = structMap[tf];
      if (!st) return;
      const tag = tf === 'M1' ? ' [PEMICU ENTRY ONLY]' : (tf === 'M5' && style.includes('SCALP') ? ' [SL RANGE ZONE]' : '');
      lines.push(tf + tag + ': bias=' + st.bias + ' close=' + st.lastClose + ' swingH=' + st.swingHigh + ' swingL=' + st.swingLow + (st.bos ? ' BOS' : '') + (st.choch ? ' CHoCH' : ''));
    });

    return Object.assign({}, body, {
      symbol: sym,
      style: style,
      provider: 'biquote',
      preferBiquote: true,
      disableXtbfx: true,
      disableFxOpen: true,
      nocache: true,
      bypassCache: true,
      m1TriggerOnly: true,
      scalpingSlTf: 'M5',
      livePrice: liveQuote ? liveQuote.price : body.livePrice,
      proTrendConsensus: consensus,
      detailedStructureData: {
        tfs: tfs,
        structMap: structMap,
        pivots: pivots,
        m1TriggerOnly: true,
        scalpingSlTf: 'M5'
      },
      candleStructureText: lines.join('\n')
    });
  }

  async function runSignalDoubleCheck(reqBody, respData) {
    if (!respData || typeof respData !== 'object') return respData;
    const sig = respData.signal || respData;
    if (!sig || (!sig.entry && !sig.entry_price)) return respData;

    const sym = normSym(reqBody.symbol || sig.symbol || 'XAUUSD');
    const style = String(reqBody.style || sig.style || 'SCALPING').toUpperCase();
    const slTf = style.includes('SWING') ? 'H1' : style.includes('INTRA') ? 'M15' : 'M5';
    const pip = pipOf(sym);

    const snapSl = state.recentMtfSnapshot[sym + '_' + slTf];
    const snapM1 = state.recentMtfSnapshot[sym + '_M1'];
    const now = Date.now();

    const slCandles = (snapSl && (now - snapSl.ts) < 15000)
      ? snapSl.candles
      : ((await getCandles(sym, slTf, 100).catch(function () { return { candles: [] }; })).candles || []);

    const m1Candles = style.includes('SCALP')
      ? ((snapM1 && (now - snapM1.ts) < 15000)
          ? snapM1.candles
          : ((await getCandles(sym, 'M1', 60).catch(function () { return { candles: [] }; })).candles || []))
      : [];

    const slStruct = analyzeTfStructure(sym, slTf, slCandles);
    const m1Struct = m1Candles.length ? analyzeTfStructure(sym, 'M1', m1Candles) : null;
    const consensus = reqBody.proTrendConsensus || { dir: 'NEUTRAL' };
    const livePrice = Number((state.quotes[sym] && state.quotes[sym].price) || reqBody.livePrice || sig.entry || sig.entry_price);

    let dir = String(sig.direction || sig.action || sig.type || '').toUpperCase().includes('SELL') ? 'SELL' : 'BUY';
    let entry = Number(sig.entry ?? sig.entry_price);
    let sl = Number(sig.sl ?? sig.stop_loss);
    let flippedToProTrend = false;

    const hasValidChoch = Boolean(slStruct.choch || (m1Struct && m1Struct.choch));
    if (consensus.dir !== 'NEUTRAL' && dir !== consensus.dir && !hasValidChoch) {
      dir = consensus.dir;
      flippedToProTrend = true;
      const zone = (slStruct.ob && slStruct.ob.dir === dir) ? slStruct.ob : ((slStruct.fvg && slStruct.fvg.dir === dir) ? slStruct.fvg : null);
      if (dir === 'BUY') {
        entry = zone ? Math.min(livePrice - pip * 3, (zone.high + zone.low) / 2) : (livePrice - Math.max(pip * 8, slStruct.avgRange14 * 0.35));
      } else {
        entry = zone ? Math.max(livePrice + pip * 3, (zone.high + zone.low) / 2) : (livePrice + Math.max(pip * 8, slStruct.avgRange14 * 0.35));
      }
    }

    if (dir === 'BUY' && entry >= livePrice) {
      entry = livePrice - Math.max(pip * 5, slStruct.avgRange14 * 0.25);
    } else if (dir === 'SELL' && entry <= livePrice) {
      entry = livePrice + Math.max(pip * 5, slStruct.avgRange14 * 0.25);
    }

    const minPips = minSlPipsFor(sym, style, slStruct.avgRange14);
    const minDist = minPips * pip;
    const curDist = Math.abs(entry - sl);

    if (!Number.isFinite(sl) || curDist < minDist || (dir === 'BUY' && sl >= entry) || (dir === 'SELL' && sl <= entry)) {
      sl = dir === 'BUY' ? (entry - minDist) : (entry + minDist);
    }

    const finalDist = Math.abs(entry - sl);
    const tp1 = dir === 'BUY' ? entry + finalDist * 1.0 : entry - finalDist * 1.0;
    const tp2 = dir === 'BUY' ? entry + finalDist * 1.5 : entry - finalDist * 1.5;
    const tp3 = dir === 'BUY' ? entry + finalDist * 2.2 : entry - finalDist * 2.2;

    sig.direction = dir;
    sig.action = dir + ' LIMIT';
    sig.type = dir + ' LIMIT';
    sig.entry = roundPrice(sym, entry);
    sig.entry_price = sig.entry;
    sig.sl = roundPrice(sym, sl);
    sig.stop_loss = sig.sl;
    sig.tp1 = roundPrice(sym, tp1);
    sig.tp2 = roundPrice(sym, tp2);
    sig.tp3 = roundPrice(sym, tp3);
    sig.riskPips = Math.round(finalDist / pip);

    if (flippedToProTrend) {
      const note = '[Playbook Guard] Setup diselaraskan ke Pro-Trend ' + dir + ' LIMIT mengikuti arus utama (' + slTf + ' SL range, M1 trigger). ';
      sig.reason = note + String(sig.reason || '');
      if (Array.isArray(sig.thinking_steps) && sig.thinking_steps.length >= 4) {
        sig.thinking_steps[sig.thinking_steps.length - 1] = 'Eksekusi ' + dir + ' LIMIT di ' + sig.entry + ' dengan SL ' + sig.sl + ' (' + sig.riskPips + ' pips, basis ' + slTf + ').';
      }
    }

    return respData;
  }

  async function forwardApiToWorker(apiPath, init) {
    const order = [0, 1];
    let lastResp = null;
    for (let i = 0; i < order.length; i++) {
      const targetUrl = API_BASES[order[i]] + apiPath;
      try {
        const resp = await origFetch(targetUrl, init);
        if (resp.status !== 405 && resp.status < 500) {
          return resp;
        }
        lastResp = resp;
      } catch (_) {}
    }
    return lastResp;
  }

  // Intercept window.fetch for /api/candles, /api/generate, block XTBFX/XBTFX, and forward /api/*
  const origFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const urlStr = typeof input === 'string' ? input : (input && input.url) || '';

    // Hard block any direct XTBFX / XBTFX / FXOpen external calls
    if (/xbtfx|xtbfx|fxopen|ticktrader/i.test(urlStr)) {
      return new Response(JSON.stringify({ ok: false, disabled: true, provider: 'biquote' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    if (/\/api\/candles(\?|$)/i.test(urlStr)) {
      let body = {};
      try {
        if (init && typeof init.body === 'string') body = JSON.parse(init.body);
      } catch (_) {}

      if (body.mode === 'ws-auth') {
        return new Response(JSON.stringify({ ok: false, disabled: true, provider: 'biquote' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (body.mode === 'live') {
        const data = await realLive(body.symbols || []);
        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }

      if (body.mode === 'candles' || body.symbol) {
        const data = await getCandles(body.symbol || 'XAUUSD', body.tf || 'M5', body.limit || 200);
        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
    }

    if (/\/api\/generate(\?|$)/i.test(urlStr) && init && typeof init.body === 'string') {
      try {
        const parsed = new URL(urlStr, window.location.origin);
        const apiPath = parsed.pathname + parsed.search;
        const rawBody = JSON.parse(init.body);
        const enriched = await enrichGenerateRequest(rawBody);
        const nextInit = Object.assign({}, init, { body: JSON.stringify(enriched) });
        const rawResp = (await forwardApiToWorker(apiPath, nextInit)) || (await origFetch(input, nextInit));
        const cloned = rawResp.clone();
        const json = await cloned.json();
        const checked = await runSignalDoubleCheck(enriched, json);
        return new Response(JSON.stringify(checked), {
          status: rawResp.status,
          headers: { 'Content-Type': 'application/json' }
        });
      } catch (_) {}
    }

    if (/\/api\//i.test(urlStr) && !/\/api\/candles(\?|$)/i.test(urlStr)) {
      try {
        const parsed = new URL(urlStr, window.location.origin);
        const apiPath = parsed.pathname + parsed.search;
        const workerResp = await forwardApiToWorker(apiPath, init);
        if (workerResp) return workerResp;
      } catch (_) {}
    }

    return origFetch(input, init);
  };

  async function poll() {
    const now = Date.now();
    if (state.pollBusy && (now - state.pollStartedAt) < 6000) return;
    state.pollBusy = true;
    state.pollStartedAt = now;
    try {
      const res = await realLive(SIG_PAIRS);
      if (res && res.quotes) {
        if (typeof window.onQuote === 'function') {
          Object.values(res.quotes).forEach(function (q) {
            try { window.onQuote(q); } catch (_) {}
          });
        }
        syncDomTickers();
      }
    } finally {
      state.pollBusy = false;
    }
  }

  window.ALU_BRIDGE = {
    version: '6.3',
    getQuotes: function () { return state.quotes; },
    getQuote: function (sym) { return state.quotes[normSym(sym)] || null; },
    getCandles: getCandles,
    realLive: realLive,
    normSym: normSym
  };

  startBadgeGuard();
  updateWsBadge('BIQUOTE LIVE', false);

  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    poll();
  } else {
    window.addEventListener('DOMContentLoaded', poll, { once: true });
  }
  setInterval(poll, 1000);
})();
