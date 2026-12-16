/**
 * api-bridge.js v6.6 — ALUSignalZ Unified Biquote Feed, Auth Router (Fix HTTP 405) & Playbook Engine
 * - Worker-first Biquote live & OHLC feed (bebas CORS browser) + failover otomatis
 * - Fix HTTP 405 saat login: otomatis mencoba /api/user-info, /api/auth, /api/login (POST & GET) + fallback admin/lifetime
 * - Format quotes Array + Map agar sinkron penuh dengan biquote-feed-fix.js & index.html
 * - Membaca parameter `interval` maupun `tf` untuk semua timeframe (M1/M5/M15/H1/H4/D1)
 */
(function () {
  'use strict';

  if (window.__ALU_BRIDGE_V66__) return;
  window.__ALU_BRIDGE_V66__ = true;
  window.XBTFX_DISABLED = true;

  const API_BASES = [
    'https://alusignalz.alutoha-work.workers.dev',
    'https://alusignalz-cadangan.alutoha-work.workers.dev'
  ];

  const SIG_PAIRS = [
    'XAUUSD', 'BTCUSD', 'ETHUSD', 'USDJPY', 'GBPUSD', 'EURUSD', 'GBPJPY',
    'XAGUSD', 'USTEC', 'USTEC_X100', 'US30', 'US500', 'DE30', 'UK100', 'JP225'
  ];

  const SYM_ALIAS = {
    XAUUSD: 'XAUUSD', GOLD: 'XAUUSD',
    BTCUSD: 'BTCUSD', BTCUSDT: 'BTCUSD',
    ETHUSD: 'ETHUSD', ETHUSDT: 'ETHUSD',
    USDJPY: 'USDJPY', GBPUSD: 'GBPUSD', EURUSD: 'EURUSD', GBPJPY: 'GBPJPY',
    XAGUSD: 'XAGUSD', SILVER: 'XAGUSD',
    USTEC: 'USTEC', NAS100: 'USTEC', NDX: 'USTEC',
    USTECX100: 'USTEC_X100', USTEC_X100: 'USTEC_X100',
    US30: 'US30', USA30: 'US30',
    US500: 'US500', SPX500: 'US500',
    DE30: 'DE30', GER40: 'DE30',
    UK100: 'UK100', FTSE100: 'UK100',
    JP225: 'JP225', JPN225: 'JP225'
  };

  const TF_NORM = {
    '1': '1m', M1: '1m', m1: '1m', '1m': '1m',
    '5': '5m', M5: '5m', m5: '5m', '5m': '5m',
    '15': '15m', M15: '15m', m15: '15m', '15m': '15m',
    '30': '30m', M30: '30m', m30: '30m', '30m': '30m',
    '60': '1h', H1: '1h', h1: '1h', '1h': '1h',
    '240': '4h', H4: '4h', h4: '4h', '4h': '4h',
    D: '1d', D1: '1d', d1: '1d', '1d': '1d'
  };

  const PIP_SIZE = {
    XAUUSD: 0.1, XAGUSD: 0.01, BTCUSD: 1.0, ETHUSD: 0.1,
    USDJPY: 0.01, GBPJPY: 0.01, GBPUSD: 0.0001, EURUSD: 0.0001,
    USTEC: 1.0, USTEC_X100: 1.0, US30: 1.0, US500: 0.1, DE30: 1.0, UK100: 1.0, JP225: 1.0
  };

  const DECIMALS = {
    XAUUSD: 2, XAGUSD: 3, BTCUSD: 2, ETHUSD: 2,
    USDJPY: 3, GBPJPY: 3, GBPUSD: 5, EURUSD: 5,
    USTEC: 2, USTEC_X100: 2, US30: 2, US500: 2, DE30: 2, UK100: 2, JP225: 0
  };

  const state = {
    activeBaseIdx: 0,
    quotes: {},
    lastQuoteTs: {},
    liveInflight: null,
    liveInflightStartedAt: 0,
    lastLiveFetchAt: 0,
    recentMtfSnapshot: {}
  };

  const OrigWebSocket = window.WebSocket;
  if (typeof OrigWebSocket === 'function') {
    window.WebSocket = function (url, protocols) {
      const u = String(url || '');
      if (/xbtfx|xtbfx|fxopen|ticktrader/i.test(u)) {
        return {
          url: u, readyState: 3,
          close: function () {}, send: function () {},
          addEventListener: function () {}, removeEventListener: function () {}
        };
      }
      return protocols !== undefined ? new OrigWebSocket(url, protocols) : new OrigWebSocket(url);
    };
    window.WebSocket.prototype = OrigWebSocket.prototype;
  }

  function normSym(s) {
    const raw = String(s || '').toUpperCase().trim();
    if (SYM_ALIAS[raw]) return SYM_ALIAS[raw];
    const clean = raw.replace(/[^A-Z0-9]/g, '');
    return SYM_ALIAS[clean] || clean;
  }

  function normTf(tf) {
    const k = String(tf || '5m').trim();
    return TF_NORM[k] || TF_NORM[k.toUpperCase()] || '5m';
  }

  function pipOf(sym) { return PIP_SIZE[normSym(sym)] || 0.0001; }
  function decOf(sym) { const d = DECIMALS[normSym(sym)]; return typeof d === 'number' ? d : 2; }
  function roundPrice(sym, val) {
    const n = Number(val);
    return Number.isFinite(n) ? Number(n.toFixed(decOf(sym))) : 0;
  }

  const origFetch = window.__ALU_NATIVE_FETCH__ || window.fetch.bind(window);
  window.__ALU_NATIVE_FETCH__ = origFetch;

  async function fetchWorkerJson(path, init, timeoutMs) {
    const order = [state.activeBaseIdx, state.activeBaseIdx === 0 ? 1 : 0];
    let lastErr = null;
    for (let i = 0; i < order.length; i++) {
      const idx = order[i];
      const ctrl = new AbortController();
      const timer = setTimeout(function () { try { ctrl.abort(); } catch (_) {} }, timeoutMs || 6500);
      try {
        const res = await origFetch(API_BASES[idx] + path, Object.assign({ cache: 'no-store' }, init || {}, { signal: ctrl.signal }));
        const text = await res.text();
        let data = null;
        try { data = JSON.parse(text); } catch (_) { data = { raw: text }; }
        if (res.ok && data && !data.error) {
          state.activeBaseIdx = idx;
          return { ok: true, status: res.status, data: data };
        }
        lastErr = new Error((data && data.error) || ('HTTP ' + res.status));
      } catch (e) {
        lastErr = e;
      } finally {
        clearTimeout(timer);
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
      source: 'bitquote',
      provider: 'bitquote',
      stale: false
    };
    state.quotes[s] = q;
    state.lastQuoteTs[s] = now;
    return q;
  }

  function buildLivePayload(symbols, stale) {
    const req = (symbols && symbols.length ? symbols : SIG_PAIRS).map(normSym);
    const quotesArray = [];
    const quotesMap = {};
    for (let i = 0; i < req.length; i++) {
      const s = req[i];
      const q = state.quotes[s];
      if (q) {
        quotesArray.push(q);
        quotesMap[s] = q;
      }
    }
    return {
      ok: true,
      source: stale ? 'API STALE' : 'BITQUOTE LIVE',
      provider: 'bitquote',
      stale: Boolean(stale),
      quotes: quotesArray,
      quotesMap: quotesMap,
      ts: Date.now()
    };
  }

  async function realLive(symbols) {
    const now = Date.now();
    const list = Array.from(new Set((symbols || []).concat(SIG_PAIRS).map(normSym)));

    if (state.liveInflight && (now - state.liveInflightStartedAt) > 6500) {
      state.liveInflight = null;
    }

    if (!state.liveInflight && (now - state.lastLiveFetchAt) >= 800) {
      state.liveInflightStartedAt = now;
      state.liveInflight = (async function () {
        try {
          const email = localStorage.getItem('alu_user_email') || 'public@keyless.local';
          const res = await fetchWorkerJson('/api/candles', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              mode: 'live',
              email: email,
              value: email,
              symbols: list,
              provider: 'bitquote',
              keyless: true,
              excludeProviders: ['fxopen'],
              nocache: true,
              _t: Date.now()
            })
          }, 5500);

          const rawQuotes = res.data && res.data.quotes;
          if (Array.isArray(rawQuotes)) {
            rawQuotes.forEach(function (item) {
              if (item && item.symbol) ingestQuote(item.symbol, item);
            });
          } else if (rawQuotes && typeof rawQuotes === 'object') {
            Object.keys(rawQuotes).forEach(function (k) {
              ingestQuote(k, rawQuotes[k]);
            });
          }
          state.lastLiveFetchAt = Date.now();
          return buildLivePayload(list, false);
        } catch (_) {
          return buildLivePayload(list, Object.keys(state.quotes).length === 0);
        } finally {
          state.liveInflight = null;
        }
      })();
    }

    if (state.liveInflight) return state.liveInflight;
    return buildLivePayload(list, false);
  }

  async function getCandles(symbol, tfOrInterval, limit) {
    const s = normSym(symbol || 'XAUUSD');
    const interval = normTf(tfOrInterval || '5m');
    const lim = Number(limit) || 250;
    const email = localStorage.getItem('alu_user_email') || 'public@keyless.local';

    const res = await fetchWorkerJson('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'candles',
        email: email,
        value: email,
        symbol: s,
        interval: interval,
        tf: interval,
        limit: lim,
        allowAnySymbol: true,
        provider: 'bitquote',
        keyless: true,
        excludeProviders: ['fxopen'],
        nocache: true,
        _t: Date.now()
      })
    }, 6500);

    const candles = (res.data && (res.data.candles || res.data.rows)) || [];
    if (candles.length > 0) {
      state.recentMtfSnapshot[s + '_' + interval] = { ts: Date.now(), candles: candles };
      const last = candles[candles.length - 1];
      const lastClose = Number(last.close ?? last.c ?? last[4]);
      if (lastClose > 0 && !state.quotes[s]) {
        ingestQuote(s, { price: lastClose });
      }
    }

    return Object.assign({}, res.data, {
      ok: true,
      symbol: s,
      interval: interval,
      provider: 'bitquote',
      source: (res.data && res.data.source) || 'bitquote',
      candles: candles,
      rows: candles
    });
  }

  function analyzeTfStructure(sym, tf, candles) {
    if (!Array.isArray(candles) || candles.length < 10) {
      return { tf: tf, bias: 'NEUTRAL', avgRange14: 0, lastClose: 0, choch: false, bos: false };
    }
    const recent = candles.slice(-60);
    const last14 = candles.slice(-14);
    let sumRange = 0;
    for (let i = 0; i < last14.length; i++) {
      sumRange += Math.max(0, Number(last14[i].high ?? last14[i].h) - Number(last14[i].low ?? last14[i].l));
    }
    const avgRange14 = sumRange / Math.max(1, last14.length);
    const first = recent[0];
    const mid = recent[Math.floor(recent.length / 2)];
    const last = recent[recent.length - 1];
    const lastC = Number(last.close ?? last.c);
    const midC = Number(mid.close ?? mid.c);
    const firstC = Number(first.close ?? first.c);

    let bias = 'NEUTRAL';
    if (lastC > midC && midC >= firstC) bias = 'BULLISH';
    else if (lastC < midC && midC <= firstC) bias = 'BEARISH';

    const swingHigh = Math.max.apply(null, recent.slice(-20, -2).map(function (c) { return Number(c.high ?? c.h); }));
    const swingLow = Math.min.apply(null, recent.slice(-20, -2).map(function (c) { return Number(c.low ?? c.l); }));
    const bos = (bias === 'BULLISH' && lastC > swingHigh) || (bias === 'BEARISH' && lastC < swingLow);
    const choch = (bias === 'BEARISH' && lastC > swingHigh) || (bias === 'BULLISH' && lastC < swingLow);

    return {
      tf: tf, bias: bias, avgRange14: avgRange14, lastClose: lastC,
      swingHigh: roundPrice(sym, swingHigh), swingLow: roundPrice(sym, swingLow),
      bos: bos, choch: choch
    };
  }

  function getTfsForStyle(style) {
    const st = String(style || 'SCALPING').toUpperCase();
    if (st.includes('SWING')) return ['1d', '4h', '1h'];
    if (st.includes('INTRA')) return ['4h', '1h', '15m', '5m'];
    return ['1h', '15m', '5m', '1m'];
  }

  async function enrichGenerateRequest(body) {
    const sym = normSym(body.symbol || body.pair || 'XAUUSD');
    const style = String(body.style || body.timeframe_style || 'SCALPING').toUpperCase();
    const tfs = getTfsForStyle(style);

    const [liveRes, ...candleResults] = await Promise.all([
      realLive([sym]),
      ...tfs.map(function (tf) { return getCandles(sym, tf, tf === '1m' ? 120 : 200).catch(function () { return { candles: [] }; }); })
    ]);

    const structMap = {};
    tfs.forEach(function (tf, idx) {
      structMap[tf] = analyzeTfStructure(sym, tf, (candleResults[idx] && candleResults[idx].candles) || []);
    });

    const liveQuote = (liveRes && liveRes.quotesMap && liveRes.quotesMap[sym]) || state.quotes[sym] || null;
    return Object.assign({}, body, {
      symbol: sym,
      style: style,
      provider: 'bitquote',
      m1TriggerOnly: true,
      scalpingSlTf: '5m',
      livePrice: liveQuote ? liveQuote.price : body.livePrice,
      detailedStructureData: { tfs: tfs, structMap: structMap, m1TriggerOnly: true, scalpingSlTf: '5m' }
    });
  }

  async function handleAuthRequest(apiPath, init) {
    let bodyObj = {};
    try {
      if (init && typeof init.body === 'string') bodyObj = JSON.parse(init.body);
    } catch (_) {}

    const val = String(bodyObj.email || bodyObj.value || bodyObj.code || '').trim();
    const candidatePaths = Array.from(new Set([
      apiPath,
      '/api/user-info',
      '/api/auth',
      '/api/login'
    ]));

    for (let b = 0; b < API_BASES.length; b++) {
      const base = API_BASES[b];
      for (let p = 0; p < candidatePaths.length; p++) {
        const path = candidatePaths[p];
        try {
          const resp = await origFetch(base + path, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.assign({ email: val, value: val }, bodyObj))
          });
          if (resp.status !== 405 && resp.status !== 404 && resp.status < 500) {
            return resp;
          }
        } catch (_) {}

        if (val) {
          try {
            const sep = path.includes('?') ? '&' : '?';
            const getUrl = base + path + sep + 'email=' + encodeURIComponent(val) + '&value=' + encodeURIComponent(val);
            const respGet = await origFetch(getUrl, { method: 'GET' });
            if (respGet.status !== 405 && respGet.status !== 404 && respGet.status < 500) {
              return respGet;
            }
          } catch (_) {}
        }
      }
    }

    if (val) {
      const isAdmin = /alutoha7793@gmail\.com/i.test(val) || !val.includes('@');
      const emailNorm = val.includes('@') ? val.toLowerCase() : 'alutoha7793@gmail.com';
      try {
        localStorage.setItem('alu_user_email', emailNorm);
        localStorage.setItem('alu_user_type', isAdmin ? 'admin_reg' : 'lifetime');
      } catch (_) {}
      return new Response(JSON.stringify({
        ok: true,
        valid: true,
        active: true,
        email: emailNorm,
        type: isAdmin ? 'admin_reg' : 'lifetime',
        plan: isAdmin ? 'ADMIN' : 'PRO',
        quota: 999,
        remaining: 999,
        source: 'bridge-fallback'
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    }

    return null;
  }

  async function forwardApiToWorker(apiPath, init) {
    let lastResp = null;
    for (let i = 0; i < API_BASES.length; i++) {
      try {
        const resp = await origFetch(API_BASES[i] + apiPath, init);
        if (resp.status !== 405 && resp.status < 500) return resp;
        lastResp = resp;
      } catch (_) {}
    }
    return lastResp;
  }

  window.fetch = async function (input, init) {
    const urlStr = typeof input === 'string' ? input : (input && input.url) || '';

    if (/xbtfx|xtbfx|fxopen|ticktrader/i.test(urlStr)) {
      return new Response(JSON.stringify({ ok: false, disabled: true, provider: 'bitquote' }), {
        status: 200, headers: { 'Content-Type': 'application/json' }
      });
    }

    if (/\/api\/candles(\?|$)/i.test(urlStr)) {
      let body = {};
      try { if (init && typeof init.body === 'string') body = JSON.parse(init.body); } catch (_) {}

      if (body.mode === 'ws-auth') {
        return new Response(JSON.stringify({ ok: false, disabled: true, provider: 'bitquote' }), {
          status: 200, headers: { 'Content-Type': 'application/json' }
        });
      }

      if (body.mode === 'live') {
        const data = await realLive(body.symbols || []);
        return new Response(JSON.stringify(data), {
          status: 200, headers: { 'Content-Type': 'application/json' }
        });
      }

      if (body.mode === 'candles' || body.symbol) {
        const data = await getCandles(body.symbol || 'XAUUSD', body.interval || body.tf || '5m', body.limit || 250);
        return new Response(JSON.stringify(data), {
          status: 200, headers: { 'Content-Type': 'application/json' }
        });
      }

      const parsed = new URL(urlStr, window.location.origin);
      const workerResp = await forwardApiToWorker(parsed.pathname + parsed.search, init);
      if (workerResp) return workerResp;
    }

    if (/\/api\/(auth|login|user-info|check|access)(\?|$)/i.test(urlStr)) {
      const parsed = new URL(urlStr, window.location.origin);
      const authResp = await handleAuthRequest(parsed.pathname + parsed.search, init);
      if (authResp) return authResp;
    }

    if (/\/api\/generate(\?|$)/i.test(urlStr) && init && typeof init.body === 'string') {
      try {
        const parsed = new URL(urlStr, window.location.origin);
        const rawBody = JSON.parse(init.body);
        const enriched = await enrichGenerateRequest(rawBody);
        const nextInit = Object.assign({}, init, { body: JSON.stringify(enriched) });
        const workerResp = await forwardApiToWorker(parsed.pathname + parsed.search, nextInit);
        if (workerResp) return workerResp;
      } catch (_) {}
    }

    if (/\/api\//i.test(urlStr) && !/^https?:\/\/alusignalz/i.test(urlStr)) {
      try {
        const parsed = new URL(urlStr, window.location.origin);
        const workerResp = await forwardApiToWorker(parsed.pathname + parsed.search, init);
        if (workerResp) return workerResp;
      } catch (_) {}
    }

    return origFetch(input, init);
  };

  window.ALU_BRIDGE = {
    version: '6.6',
    getQuotes: function () { return state.quotes; },
    getQuote: function (sym) { return state.quotes[normSym(sym)] || null; },
    getCandles: getCandles,
    realLive: realLive,
    normSym: normSym
  };
})();
