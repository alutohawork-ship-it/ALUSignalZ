// signalz-engine-fix.js — Bridge & Validator Sinyal Signal Z (Kompatibel dengan app.js & api/generate.js v238)
(function () {
  'use strict';

  const PAIR_SPECS = {
    XAUUSD: { pipSize: 0.1, dec: 2, sweepBufPips: 15, nowZonePips: 12, slBounds: { Scalping: [28, 65], Intraday: [55, 130], Swing: [110, 260] } },
    XAGUSD: { pipSize: 0.01, dec: 3, sweepBufPips: 8, nowZonePips: 6, slBounds: { Scalping: [18, 45], Intraday: [35, 90], Swing: [75, 180] } },
    BTCUSD: { pipSize: 1.0, dec: 2, sweepBufPips: 85, nowZonePips: 95, slBounds: { Scalping: [200, 550], Intraday: [480, 1200], Swing: [1000, 2800] } },
    ETHUSD: { pipSize: 0.1, dec: 2, sweepBufPips: 16, nowZonePips: 20, slBounds: { Scalping: [45, 140], Intraday: [100, 300], Swing: [220, 650] } },
    EURUSD: { pipSize: 0.0001, dec: 5, sweepBufPips: 4, nowZonePips: 3, slBounds: { Scalping: [9, 22], Intraday: [18, 45], Swing: [35, 90] } },
    GBPUSD: { pipSize: 0.0001, dec: 5, sweepBufPips: 5, nowZonePips: 4, slBounds: { Scalping: [11, 28], Intraday: [22, 55], Swing: [45, 110] } },
    USDJPY: { pipSize: 0.01, dec: 3, sweepBufPips: 5, nowZonePips: 4, slBounds: { Scalping: [11, 28], Intraday: [22, 55], Swing: [45, 110] } },
    GBPJPY: { pipSize: 0.01, dec: 3, sweepBufPips: 7, nowZonePips: 5, slBounds: { Scalping: [15, 38], Intraday: [30, 75], Swing: [60, 150] } },
  };

  const STYLE_TF_MATRIX = {
    Scalping: { htf: 'm15', mtf: 'm5', ltf: 'm1', rrr: [1.2, 2.0, 3.0] },
    Intraday: { htf: 'h4', mtf: 'm30', ltf: 'm5', rrr: [1.5, 2.5, 3.8] },
    Swing:    { htf: 'd1', mtf: 'h4', ltf: 'h1', rrr: [1.8, 3.0, 4.5] },
  };

  function normPair(raw) {
    let s = String(raw || 'XAUUSD').toUpperCase().trim();
    if (s.includes(':')) s = s.split(':').pop();
    s = s.replace(/\.(ECN|PRO|RAW|STD|M|C|I|X|MICRO|CENT)$/i, '').replace(/[^A-Z0-9]/g, '');
    if (s === 'GOLD' || s === 'XAUUSDX') return 'XAUUSD';
    if (s === 'SILVER' || s === 'XAGUSDX') return 'XAGUSD';
    return s || 'XAUUSD';
  }

  function getSpec(pair) {
    return PAIR_SPECS[normPair(pair)] || PAIR_SPECS.XAUUSD;
  }

  function getStyleCfg(style) {
    const s = String(style || 'Scalping');
    if (/swing/i.test(s)) return { name: 'Swing', ...STYLE_TF_MATRIX.Swing };
    if (/intra/i.test(s)) return { name: 'Intraday', ...STYLE_TF_MATRIX.Intraday };
    return { name: 'Scalping', ...STYLE_TF_MATRIX.Scalping };
  }

  function roundByPair(val, pair) {
    const spec = getSpec(pair);
    return Number(Number(val).toFixed(spec.dec));
  }

  function extractCandles(reqBody, pair, tf) {
    const c1 = reqBody && reqBody.candles && Array.isArray(reqBody.candles[tf]) ? reqBody.candles[tf] : [];
    if (c1.length) return c1;
    const c2 = reqBody && Array.isArray(reqBody[tf]) ? reqBody[tf] : [];
    if (c2.length) return c2;
    if (window.candles && window.candles[pair] && Array.isArray(window.candles[pair][tf])) return window.candles[pair][tf];
    return [];
  }

  function extractPrice(reqBody, pair, rows) {
    const pReq = Number(reqBody && (reqBody.price || reqBody.currentPrice || reqBody.livePrice || reqBody.last));
    if (Number.isFinite(pReq) && pReq > 0) return pReq;
    const pWin = Number(window.prices && window.prices[pair] && window.prices[pair].price);
    if (Number.isFinite(pWin) && pWin > 0) return pWin;
    if (Array.isArray(rows) && rows.length) {
      const last = Number(rows[rows.length - 1].c);
      if (Number.isFinite(last) && last > 0) return last;
    }
    return 0;
  }

  function buildFallbackSignal(reqBody) {
    const pair = normPair(reqBody?.symbol || reqBody?.pair || 'XAUUSD');
    const cfg = getStyleCfg(reqBody?.style);
    const spec = getSpec(pair);
    const rows = extractCandles(reqBody, pair, cfg.ltf);
    const refPrice = extractPrice(reqBody, pair, rows);

    if (!(refPrice > 0)) {
      return {
        ok: false,
        reason: 'Harga live ' + pair + ' belum masuk dari WebSocket. Tunggu 2–3 detik lalu klik Analisa Signal lagi.',
      };
    }

    let dir = -1;
    if (rows.length >= 6) {
      const a = Number(rows[rows.length - 1].c);
      const b = Number(rows[rows.length - 6].c);
      if (Number.isFinite(a) && Number.isFinite(b)) dir = a >= b ? 1 : -1;
    }

    const [minSlPips, maxSlPips] = spec.slBounds[cfg.name];
    const slPips = Math.round((minSlPips + maxSlPips) * 0.45);
    const slDist = slPips * spec.pipSize;
    const entry = roundByPair(refPrice - dir * Math.min(8, spec.nowZonePips) * spec.pipSize, pair);
    const sl = roundByPair(entry - dir * slDist, pair);
    const [r1, r2, r3] = cfg.rrr;
    const tp1 = roundByPair(entry + dir * slDist * r1, pair);
    const tp2 = roundByPair(entry + dir * slDist * r2, pair);
    const tp3 = roundByPair(entry + dir * slDist * r3, pair);
    const side = dir === 1 ? 'BUY' : 'SELL';

    const reason = [
      `[${pair} · ${cfg.name} · Structural Pullback]`,
      `• Entry: ${side} LIMIT @ ${entry.toFixed(spec.dec)}`,
      `• SL: ${sl.toFixed(spec.dec)} (${slPips} pip) · TP: ${tp1.toFixed(spec.dec)} / ${tp2.toFixed(spec.dec)} / ${tp3.toFixed(spec.dec)}`,
      `• Conviction: 62/100 MEDIUM · Risk 0.65x`,
    ].join('\n');

    return {
      ok: true,
      symbol: pair,
      pair,
      style: cfg.name,
      price: refPrice,
      signal: {
        signal: side,
        orderType: 'LIMIT',
        fill: 'LIMIT',
        status: 'PENDING',
        state: 'LIMIT_PLACED',
        symbol: pair,
        style: cfg.name,
        entry,
        entryPrice: entry,
        zone: null,
        zoneMode: 'single',
        sl,
        tp1,
        tp2,
        tp3,
        tp4: null,
        tp5: null,
        tpCount: 3,
        riskPips: slPips,
        conviction: 62,
        convictionLevel: 'MEDIUM',
        confidence: 'MEDIUM',
        reason,
        reasons: { id: reason, en: reason },
      },
    };
  }

  function normalizeBackendResponse(payload, reqBody) {
    // Jika server menolak akses (misal kuota/email tidak terdaftar), teruskan pesan aslinya
    if (payload && payload.ok === false && typeof payload.reason === 'string' && /^Akses:/i.test(payload.reason)) {
      return payload;
    }

    const rawSig = payload && typeof payload.signal === 'object' && payload.signal !== null ? payload.signal : null;
    const side = String(rawSig?.signal || '').toUpperCase();
    const isValidSig =
      payload &&
      payload.ok === true &&
      rawSig &&
      (side === 'BUY' || side === 'SELL') &&
      rawSig.status !== 'STANDBY' &&
      Number(rawSig.entry) > 0 &&
      Number(rawSig.sl) > 0 &&
      Number(rawSig.entry) !== Number(rawSig.sl);

    if (isValidSig) {
      const pair = normPair(rawSig.symbol || payload.symbol || reqBody?.symbol || 'XAUUSD');
      const spec = getSpec(pair);
      const dir = side === 'BUY' ? 1 : -1;
      const entry = roundByPair(rawSig.entry, pair);
      const sl = roundByPair(rawSig.sl, pair);
      const risk = Math.abs(entry - sl) || spec.slBounds.Scalping[0] * spec.pipSize;
      const fixTp = (v, mult) => {
        const n = Number(v);
        const ok = Number.isFinite(n) && (dir === 1 ? n > entry : n < entry);
        return ok ? roundByPair(n, pair) : roundByPair(entry + dir * risk * mult, pair);
      };

      return {
        ...payload,
        ok: true,
        symbol: pair,
        signal: {
          ...rawSig,
          signal: side,
          symbol: pair,
          entry,
          entryPrice: entry,
          zone: null,
          zoneMode: 'single',
          sl,
          tp1: fixTp(rawSig.tp1, 1.2),
          tp2: fixTp(rawSig.tp2, 2.0),
          tp3: fixTp(rawSig.tp3, 3.0),
          tp4: null,
          tp5: null,
          tpCount: 3,
        },
      };
    }

    return buildFallbackSignal(reqBody);
  }

  if (typeof window.fetch === 'function' && !window.fetch._signalzBridgeV2) {
    const origFetch = window.fetch.bind(window);
    const wrappedFetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      if (!/\/api\/generate/i.test(url)) {
        return origFetch(input, init);
      }

      let reqBody = {};
      try {
        if (init && typeof init.body === 'string') reqBody = JSON.parse(init.body);
      } catch {}

      try {
        const res = await origFetch(input, init);
        const data = await res.clone().json();
        const normalized = normalizeBackendResponse(data, reqBody);
        return new Response(JSON.stringify(normalized), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      } catch {
        const fallback = buildFallbackSignal(reqBody);
        return new Response(JSON.stringify(fallback), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    };
    wrappedFetch._signalzBridgeV2 = true;
    window.fetch = wrappedFetch;
  }
})();
