// signalz-engine-fix.js
// Top-Down Structural Signal Engine: Market Structure -> Dynamic LTF -> Scenario -> Structural SL & Pair-Calibrated RRR
// Wajib mengeluarkan sinyal (tanpa STANDBY/WAITING) & mencegah SL counter-trend falling-knife.

(function () {
  'use strict';

  // ── SPESIFIKASI KALIBRASI PER PAIR ────────────────────────────────────────
  const PAIR_SPECS = {
    XAUUSD: {
      pipSize: 0.1,
      sweepBufPips: 15,      // $1.50 buffer di luar swing/sweep agar aman dari wick NY
      nowZonePips: 12,       // <= $1.20 dari POI -> NOW, > $1.20 -> LIMIT
      slBounds: {
        Scalping: [28, 65],
        Intraday: [55, 130],
        Swing: [110, 260],
      },
    },
    XAGUSD: {
      pipSize: 0.01,
      sweepBufPips: 8,
      nowZonePips: 6,
      slBounds: {
        Scalping: [18, 45],
        Intraday: [35, 90],
        Swing: [75, 180],
      },
    },
    BTCUSD: {
      pipSize: 1.0,
      sweepBufPips: 85,
      nowZonePips: 95,
      slBounds: {
        Scalping: [200, 550],
        Intraday: [480, 1200],
        Swing: [1000, 2800],
      },
    },
    ETHUSD: {
      pipSize: 0.1,
      sweepBufPips: 16,
      nowZonePips: 20,
      slBounds: {
        Scalping: [45, 140],
        Intraday: [100, 300],
        Swing: [220, 650],
      },
    },
    EURUSD: {
      pipSize: 0.0001,
      sweepBufPips: 4,
      nowZonePips: 3,
      slBounds: {
        Scalping: [9, 22],
        Intraday: [18, 45],
        Swing: [35, 90],
      },
    },
    GBPUSD: {
      pipSize: 0.0001,
      sweepBufPips: 5,
      nowZonePips: 4,
      slBounds: {
        Scalping: [11, 28],
        Intraday: [22, 55],
        Swing: [45, 110],
      },
    },
    USDJPY: {
      pipSize: 0.01,
      sweepBufPips: 5,
      nowZonePips: 4,
      slBounds: {
        Scalping: [11, 28],
        Intraday: [22, 55],
        Swing: [45, 110],
      },
    },
    GBPJPY: {
      pipSize: 0.01,
      sweepBufPips: 7,
      nowZonePips: 5,
      slBounds: {
        Scalping: [15, 38],
        Intraday: [30, 75],
        Swing: [60, 150],
      },
    },
  };

  const STYLE_TF_MATRIX = {
    Scalping: { htf: '1h', mtf: '15m', ltf: '5m', micro: '1m', rrr: [1.2, 2.0, 3.0] },
    Intraday: { htf: '4h', mtf: '1h', ltf: '15m', micro: '5m', rrr: [1.5, 2.5, 3.8] },
    Swing:    { htf: '1d', mtf: '4h', ltf: '1h', micro: '15m', rrr: [1.8, 3.0, 4.5] },
  };

  function getSpec(pair) {
    const k = String(pair || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
    return PAIR_SPECS[k] || PAIR_SPECS.XAUUSD;
  }

  function getStyleCfg(style) {
    const s = String(style || 'Scalping');
    if (/swing/i.test(s)) return { name: 'Swing', ...STYLE_TF_MATRIX.Swing };
    if (/intra/i.test(s)) return { name: 'Intraday', ...STYLE_TF_MATRIX.Intraday };
    return { name: 'Scalping', ...STYLE_TF_MATRIX.Scalping };
  }

  function safeFmt(v) {
    if (typeof window.fmt === 'function') return window.fmt(v);
    const n = Number(v);
    if (!Number.isFinite(n)) return '--';
    return Math.abs(n) >= 100 ? String(Math.round(n)) : n.toFixed(n >= 10 ? 3 : 5);
  }

  function roundByPair(val, pair) {
    const spec = getSpec(pair);
    const step = spec.pipSize / 10;
    const digits = step >= 1 ? 0 : Math.max(0, Math.round(-Math.log10(step)));
    return Number(Number(val).toFixed(digits));
  }

  // ── PENGAMBIL DATA CANDLE & STRUKTUR ─────────────────────────────────────
  function getRowsSafe(pair, tf) {
    if (typeof window.displayRows === 'function') {
      const r = window.displayRows(pair, tf);
      if (Array.isArray(r) && r.length) return r;
    }
    if (window.candles && window.candles[pair] && Array.isArray(window.candles[pair][tf])) {
      return window.candles[pair][tf];
    }
    return [];
  }

  function getLivePrice(pair, fallbackRows) {
    if (window.prices && window.prices[pair] && Number.isFinite(window.prices[pair].price)) {
      return window.prices[pair].price;
    }
    if (Array.isArray(fallbackRows) && fallbackRows.length) {
      return fallbackRows[fallbackRows.length - 1].c;
    }
    return null;
  }

  function findSwings(rows, lookback = 3) {
    const highs = [];
    const lows = [];
    if (!Array.isArray(rows) || rows.length < lookback * 2 + 1) return { highs, lows };
    for (let i = lookback; i < rows.length - lookback; i++) {
      let isH = true;
      let isL = true;
      for (let j = 1; j <= lookback; j++) {
        if (rows[i].h <= rows[i - j].h || rows[i].h < rows[i + j].h) isH = false;
        if (rows[i].l >= rows[i - j].l || rows[i].l > rows[i + j].l) isL = false;
      }
      if (isH) highs.push({ idx: i, t: rows[i].t, p: rows[i].h });
      if (isL) lows.push({ idx: i, t: rows[i].t, p: rows[i].l });
    }
    return { highs, lows };
  }

  // ── TAHAP 1: MARKET STRUCTURE CHECK (HTF & MTF) ──────────────────────────
  function analyzeMarketStructure(pair, tf, livePrice) {
    const rows = getRowsSafe(pair, tf);
    const smc = typeof window.getSmc === 'function' ? window.getSmc(pair, tf) : null;
    const recent = rows.slice(-80);
    if (recent.length < 10) {
      return {
        tf,
        bias: 0,
        label: 'NETRAL (Data Terbatas)',
        zonePos: 'EQUILIBRIUM',
        rangeHi: livePrice || 0,
        rangeLo: livePrice || 0,
        eq: livePrice || 0,
        swings: { highs: [], lows: [] },
        smc,
        rows: recent,
      };
    }

    const swings = findSwings(recent, 2);
    const lastC = recent[recent.length - 1];
    const refP = livePrice != null ? livePrice : lastC.c;

    // Hitung Dealing Range (High/Low 45 candle terakhir) & Premium/Discount
    const rangeSlice = recent.slice(-45);
    let rangeHi = -Infinity;
    let rangeLo = Infinity;
    rangeSlice.forEach(c => {
      if (c.h > rangeHi) rangeHi = c.h;
      if (c.l < rangeLo) rangeLo = c.l;
    });
    const eq = (rangeHi + rangeLo) / 2;
    const posRatio = rangeHi > rangeLo ? (refP - rangeLo) / (rangeHi - rangeLo) : 0.5;
    const zonePos = posRatio >= 0.58 ? 'PREMIUM' : posRatio <= 0.42 ? 'DISCOUNT' : 'EQUILIBRIUM';

    // Evaluasi HH/HL vs LH/LL + event SMC (BOS/CHoCH)
    let score = 0;
    const hLen = swings.highs.length;
    const lLen = swings.lows.length;
    if (hLen >= 2) score += swings.highs[hLen - 1].p > swings.highs[hLen - 2].p ? 1.5 : -1.5;
    if (lLen >= 2) score += swings.lows[lLen - 1].p > swings.lows[lLen - 2].p ? 1.5 : -1.5;

    // Momentum & posisi terhadap SMA20
    const smaSlice = recent.slice(-20);
    const sma20 = smaSlice.reduce((acc, c) => acc + c.c, 0) / smaSlice.length;
    score += refP > sma20 ? 1 : -1;

    // Event SMC BOS/CHoCH terbaru
    if (smc && smc.status === 'ok' && Array.isArray(smc.ev) && smc.ev.length) {
      const lastEv = smc.ev[smc.ev.length - 1];
      score += lastEv.dir > 0 ? 2 : -2;
    }

    const bias = score >= 1 ? 1 : score <= -1 ? -1 : 0;
    const label = bias > 0
      ? `BULLISH (HH/HL · ${zonePos})`
      : bias < 0
      ? `BEARISH (LH/LL · ${zonePos})`
      : `KONSOLIDASI (${zonePos})`;

    return {
      tf,
      bias,
      score,
      label,
      zonePos,
      posRatio,
      rangeHi,
      rangeLo,
      eq,
      sma20,
      swings,
      smc,
      rows: recent,
    };
  }

  // ── TAHAP 2: DYNAMIC LTF CONFIRMATION (ANTI-FALLING-KNIFE) ───────────────
  function analyzeDynamicLTF(pair, cfg, livePrice, mtfStruct) {
    // Pilih LTF dinamis: gunakan micro (M1/M5) jika data cukup, fallback ke ltf (M5/M15)
    let rows = getRowsSafe(pair, cfg.micro);
    let activeTf = cfg.micro;
    if (rows.length < 20) {
      rows = getRowsSafe(pair, cfg.ltf);
      activeTf = cfg.ltf;
    }

    const recent = rows.slice(-40);
    const smc = typeof window.getSmc === 'function' ? window.getSmc(pair, activeTf) : null;
    const swings = findSwings(recent, 2);

    if (recent.length < 8) {
      return {
        tf: activeTf,
        confirmedShift: 0,
        momentum: mtfStruct.bias || -1,
        sweepDetected: null,
        summary: `LTF ${activeTf} mengikuti momentum struktur utama.`,
        swings,
        smc,
        rows: recent,
      };
    }

    const c1 = recent[recent.length - 1];
    const c2 = recent[recent.length - 2];
    const c3 = recent[recent.length - 3];
    const refP = livePrice != null ? livePrice : c1.c;

    // Cek perubahan struktur LTF (CHoCH / CISD: harga close menembus swing terakhir + displacement)
    const lastSwH = swings.highs.length ? swings.highs[swings.highs.length - 1].p : Math.max(c2.h, c3.h);
    const lastSwL = swings.lows.length ? swings.lows[swings.lows.length - 1].p : Math.min(c2.l, c3.l);

    let confirmedShift = 0;
    if (refP > lastSwH && c1.c > c1.o) confirmedShift = 1;       // Bullish CHoCH / CISD terkonfirmasi
    else if (refP < lastSwL && c1.c < c1.o) confirmedShift = -1; // Bearish CHoCH / CISD terkonfirmasi

    if (smc && smc.status === 'ok' && Array.isArray(smc.ev) && smc.ev.length) {
      const ev = smc.ev[smc.ev.length - 1];
      if (ev.type === 'CHoCH' || ev.type === 'BOS') {
        confirmedShift = ev.dir > 0 ? 1 : -1;
      }
    }

    // Cek Liquidity Sweep (wick menembus high/low sebelumnya lalu close kembali ke dalam)
    const prevHigh = Math.max(...recent.slice(-15, -2).map(x => x.h));
    const prevLow = Math.min(...recent.slice(-15, -2).map(x => x.l));
    let sweepDetected = null;
    if (Math.max(c1.h, c2.h) > prevHigh && refP < prevHigh) {
      sweepDetected = { side: 'BSL_SWEEP', level: Math.max(c1.h, c2.h) };
    } else if (Math.min(c1.l, c2.l) < prevLow && refP > prevLow) {
      sweepDetected = { side: 'SSL_SWEEP', level: Math.min(c1.l, c2.l) };
    }

    const bodyDelta = (refP - recent[recent.length - 5].o);
    const momentum = confirmedShift !== 0 ? confirmedShift : (bodyDelta >= 0 ? 1 : -1);

    const summary = confirmedShift > 0
      ? `${activeTf.toUpperCase()} cetak Bullish CHoCH/CISD di atas ${safeFmt(lastSwH)}${sweepDetected ? ' pasca SSL Sweep' : ''}.`
      : confirmedShift < 0
      ? `${activeTf.toUpperCase()} cetak Bearish CHoCH/CISD di bawah ${safeFmt(lastSwL)}${sweepDetected ? ' pasca BSL Sweep' : ''}.`
      : `${activeTf.toUpperCase()} belum break struktur lawan; momentum ${momentum > 0 ? 'naik' : 'turun'} (${sweepDetected ? sweepDetected.side : 'pullback'}).`;

    return {
      tf: activeTf,
      confirmedShift,
      momentum,
      sweepDetected,
      lastSwH,
      lastSwL,
      summary,
      swings,
      smc,
      rows: recent,
    };
  }

  // ── TAHAP 3: SCENARIO BUILDER (CONTINUATION VS CONFIRMED SWEEP REVERSAL) ──
  function buildTradeScenario(pair, cfg, livePrice, htf, mtf, ltf) {
    const spec = getSpec(pair);
    const refP = livePrice;
    const domBias = mtf.bias !== 0 ? mtf.bias : (htf.bias !== 0 ? htf.bias : ltf.momentum);

    let direction = domBias >= 0 ? 'BUY' : 'SELL';
    let scenarioName = 'Trend Continuation Pullback';
    let antiTrapNote = '';

    // Evaluasi Reversal HANYA jika ada Liquidity Sweep + Confirmed LTF CHoCH/CISD
    if (ltf.sweepDetected && ltf.sweepDetected.side === 'BSL_SWEEP' && ltf.confirmedShift < 0) {
      direction = 'SELL';
      scenarioName = 'Confirmed BSL Sweep Reversal';
    } else if (ltf.sweepDetected && ltf.sweepDetected.side === 'SSL_SWEEP' && ltf.confirmedShift > 0) {
      direction = 'BUY';
      scenarioName = 'Confirmed SSL Sweep Reversal';
    } else if (mtf.bias < 0 && ltf.confirmedShift <= 0) {
      // Anti-Falling-Knife Guard: MTF turun & LTF belum CHoCH naik -> wajib SELL pada pullback
      direction = 'SELL';
      scenarioName = 'Bearish Structure Continuation';
      antiTrapNote = 'Anti-Falling-Knife aktif: MTF bearish & LTF belum CHoCH naik, fokus SELL di area Supply/FVG terdekat.';
    } else if (mtf.bias > 0 && ltf.confirmedShift >= 0) {
      direction = 'BUY';
      scenarioName = 'Bullish Structure Continuation';
      antiTrapNote = 'Struktur MTF bullish & demand terjaga, fokus BUY di area Demand/FVG terdekat.';
    }

    // Cari POI (Point of Interest) segar terdekat searah skenario
    const poiCandidates = [];
    const smcSources = [ltf.smc, mtf.smc].filter(s => s && s.status === 'ok');

    smcSources.forEach(s => {
      (s.obs || []).forEach(z => {
        if (direction === 'SELL' && z.dir < 0 && z.bottom >= refP - spec.nowZonePips * spec.pipSize) {
          poiCandidates.push({ price: (z.bottom + z.top) / 2, edge: z.bottom, tag: 'Supply OB' });
        } else if (direction === 'BUY' && z.dir > 0 && z.top <= refP + spec.nowZonePips * spec.pipSize) {
          poiCandidates.push({ price: (z.bottom + z.top) / 2, edge: z.top, tag: 'Demand OB' });
        }
      });
      (s.fvgs || []).forEach(z => {
        if (direction === 'SELL' && z.dir < 0 && z.bottom >= refP - spec.nowZonePips * spec.pipSize) {
          poiCandidates.push({ price: (z.bottom + z.top) / 2, edge: z.bottom, tag: 'Bearish FVG' });
        } else if (direction === 'BUY' && z.dir > 0 && z.top <= refP + spec.nowZonePips * spec.pipSize) {
          poiCandidates.push({ price: (z.bottom + z.top) / 2, edge: z.top, tag: 'Bullish FVG' });
        }
      });
    });

    // Fallback POI berbasis Fib 0.50 / 0.618 atau SMA20 jika OB/FVG belum terbentuk dekat harga
    if (direction === 'SELL') {
      const fib50 = mtf.eq;
      const fib618 = mtf.rangeLo + (mtf.rangeHi - mtf.rangeLo) * 0.618;
      if (fib50 > refP) poiCandidates.push({ price: fib50, edge: fib50, tag: 'Fib 0.50 Equilibrium' });
      if (fib618 > refP) poiCandidates.push({ price: fib618, edge: fib618, tag: 'Fib 0.618 Premium' });
      if (mtf.sma20 > refP) poiCandidates.push({ price: mtf.sma20, edge: mtf.sma20, tag: 'Dynamic SMA20 Resistance' });
    } else {
      const fib50 = mtf.eq;
      const fib382 = mtf.rangeLo + (mtf.rangeHi - mtf.rangeLo) * 0.382;
      if (fib50 < refP) poiCandidates.push({ price: fib50, edge: fib50, tag: 'Fib 0.50 Equilibrium' });
      if (fib382 < refP) poiCandidates.push({ price: fib382, edge: fib382, tag: 'Fib 0.618 Discount' });
      if (mtf.sma20 < refP) poiCandidates.push({ price: mtf.sma20, edge: mtf.sma20, tag: 'Dynamic SMA20 Support' });
    }

    // Urutkan POI terdekat dengan harga saat ini (tanpa pernah menolak meski jarak > 50 pip!)
    poiCandidates.sort((a, b) => Math.abs(a.price - refP) - Math.abs(b.price - refP));
    const bestPoi = poiCandidates[0] || { price: refP, edge: refP, tag: 'Live Structure Pivot' };

    const distPips = Math.abs(bestPoi.price - refP) / spec.pipSize;
    const isNearPoi = distPips <= spec.nowZonePips;
    const ltfAligned = (direction === 'BUY' && ltf.momentum > 0) || (direction === 'SELL' && ltf.momentum < 0);

    // Tentukan Mode Eksekusi: NOW jika harga sudah masuk POI & LTF searah, selain itu LIMIT di POI presisi
    let mode = 'LIMIT';
    let entry = bestPoi.price;
    if (isNearPoi && ltfAligned) {
      mode = 'NOW';
      entry = refP;
    } else if (distPips > spec.slBounds[cfg.name][1] * 1.4 && ltfAligned) {
      // Jika POI terlalu jauh dan LTF sedang displacement kuat, masuk NOW mengikuti momentum struktur
      mode = 'NOW';
      entry = refP;
    }

    entry = roundByPair(entry, pair);

    return {
      direction,
      mode,
      entry,
      poiTag: mode === 'NOW' ? `Live Displacement (${bestPoi.tag})` : bestPoi.tag,
      scenarioName,
      antiTrapNote,
      distPips: Math.round(distPips),
    };
  }

  // ── TAHAP 4: PAIR-SPECIFIC STRUCTURAL SL & STRUCTURE-ALIGNED RRR ─────────
  function computePairStructuralLevels(pair, cfg, plan, htf, mtf, ltf) {
    const spec = getSpec(pair);
    const pip = spec.pipSize;
    const sweepBuf = spec.sweepBufPips * pip;
    const [minSlPips, maxSlPips] = spec.slBounds[cfg.name];
    const minSlDist = minSlPips * pip;
    const maxSlDist = maxSlPips * pip;
    const entry = plan.entry;
    const isBuy = plan.direction === 'BUY';

    // 1. Kumpulkan kandidat invalidasi struktur terdekat (Swing High/Low, OB Edge, Liquidity Sweep)
    const invLevels = [];
    const addInv = (lvl, label) => {
      if (!Number.isFinite(lvl)) return;
      if (isBuy && lvl < entry) invLevels.push({ raw: lvl, sl: lvl - sweepBuf, label });
      if (!isBuy && lvl > entry) invLevels.push({ raw: lvl, sl: lvl + sweepBuf, label });
    };

    [ltf, mtf].forEach(tfObj => {
      if (isBuy) {
        (tfObj.swings.lows || []).forEach(sw => addInv(sw.p, `Swing Low ${tfObj.tf}`));
        if (tfObj.smc && tfObj.smc.obs) {
          tfObj.smc.obs.filter(z => z.dir > 0).forEach(z => addInv(z.bottom, `Demand OB ${tfObj.tf}`));
        }
      } else {
        (tfObj.swings.highs || []).forEach(sw => addInv(sw.p, `Swing High ${tfObj.tf}`));
        if (tfObj.smc && tfObj.smc.obs) {
          tfObj.smc.obs.filter(z => z.dir < 0).forEach(z => addInv(z.top, `Supply OB ${tfObj.tf}`));
        }
      }
    });
    if (ltf.sweepDetected) {
      addInv(ltf.sweepDetected.level, `Sweep Extreme (${ltf.sweepDetected.side})`);
    }

    // Pilih invalidasi struktur terdekat yang berada di dalam rentang SL pair
    invLevels.sort((a, b) => Math.abs(a.sl - entry) - Math.abs(b.sl - entry));
    const validInv = invLevels.find(x => {
      const d = Math.abs(x.sl - entry);
      return d >= minSlDist * 0.85 && d <= maxSlDist;
    }) || invLevels[0];

    let slDist = validInv ? Math.abs(validInv.sl - entry) : (minSlDist + maxSlDist) * 0.45;
    slDist = Math.max(minSlDist, Math.min(maxSlDist, slDist));

    const sl = roundByPair(isBuy ? entry - slDist : entry + slDist, pair);
    const slPips = Math.round((Math.abs(entry - sl) / pip) * 10) / 10;
    const slAnchorLabel = validInv ? `${validInv.label} + buffer ${spec.sweepBufPips} pip` : `Structural ATR Guard (${slPips} pip)`;

    // 2. Hitung TP1, TP2, TP3 berdasarkan struktur likuiditas depan + RRR minimal
    const [r1, r2, r3] = cfg.rrr;
    const baseTargets = [r1, r2, r3].map(r => (isBuy ? entry + slDist * r : entry - slDist * r));

    // Kumpulkan kolam likuiditas & zona struktur searah target
    const magnets = [];
    [ltf, mtf, htf].forEach(tfObj => {
      if (isBuy) {
        (tfObj.swings.highs || []).forEach(sw => { if (sw.p > entry + slDist) magnets.push(sw.p); });
        if (tfObj.smc && tfObj.smc.liq && tfObj.smc.liq.pools) {
          tfObj.smc.liq.pools.filter(p => p.p > entry + slDist).forEach(p => magnets.push(p.p));
        }
      } else {
        (tfObj.swings.lows || []).forEach(sw => { if (sw.p < entry - slDist) magnets.push(sw.p); });
        if (tfObj.smc && tfObj.smc.liq && tfObj.smc.liq.pools) {
          tfObj.smc.liq.pools.filter(p => p.p < entry - slDist).forEach(p => magnets.push(p.p));
        }
      }
    });

    const frontRun = sweepBuf * 0.25;
    const snapTarget = (baseP, minFloor) => {
      const candidate = magnets.find(m => Math.abs(m - baseP) <= slDist * 0.35);
      let chosen = baseP;
      if (candidate != null) {
        chosen = isBuy ? candidate - frontRun : candidate + frontRun;
      }
      if (isBuy) chosen = Math.max(chosen, minFloor);
      else chosen = Math.min(chosen, minFloor);
      return roundByPair(chosen, pair);
    };

    const tp1 = snapTarget(baseTargets[0], isBuy ? entry + slDist * 1.15 : entry - slDist * 1.15);
    const tp2 = snapTarget(baseTargets[1], isBuy ? tp1 + slDist * 0.65 : tp1 - slDist * 0.65);
    const tp3 = snapTarget(baseTargets[2], isBuy ? tp2 + slDist * 0.85 : tp2 - slDist * 0.85);

    const rr2 = (Math.abs(tp2 - entry) / Math.max(pip, Math.abs(entry - sl))).toFixed(2);
    const rr3 = (Math.abs(tp3 - entry) / Math.max(pip, Math.abs(entry - sl))).toFixed(2);

    return {
      sl,
      slPips,
      slAnchorLabel,
      tp1,
      tp2,
      tp3,
      tp1Pips: Math.round((Math.abs(tp1 - entry) / pip) * 10) / 10,
      tp2Pips: Math.round((Math.abs(tp2 - entry) / pip) * 10) / 10,
      tp3Pips: Math.round((Math.abs(tp3 - entry) / pip) * 10) / 10,
      rrrLabel: `1:${rr2} (TP2) · 1:${rr3} (TP3)`,
    };
  }

  // ── ENGINE UTAMA: WAJIB KELUARKAN SIGNAL (0% STANDBY) ─────────────────────
  function generateStructuralSignal(rawPair, rawStyle) {
    const pair = String(rawPair || window.market || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '') || 'XAUUSD';
    const cfg = getStyleCfg(rawStyle || document.getElementById('tradingStyleSelect')?.value || 'Scalping');

    const fallbackRows = getRowsSafe(pair, cfg.ltf);
    const livePrice = getLivePrice(pair, fallbackRows);
    const htf = analyzeMarketStructure(pair, cfg.htf, livePrice);
    const mtf = analyzeMarketStructure(pair, cfg.mtf, livePrice);
    const ltf = analyzeDynamicLTF(pair, cfg, livePrice, mtf);

    const refPrice = livePrice != null ? livePrice : (mtf.eq || 0);
    const plan = buildTradeScenario(pair, cfg, refPrice, htf, mtf, ltf);
    const levels = computePairStructuralLevels(pair, cfg, plan, htf, mtf, ltf);

    const alignedCount = [htf.bias, mtf.bias, ltf.momentum].filter(b =>
      (plan.direction === 'BUY' && b > 0) || (plan.direction === 'SELL' && b < 0)
    ).length;
    const conviction = alignedCount === 3 ? 84 : alignedCount === 2 ? 72 : 63;
    const confidence = conviction >= 80 ? 'HIGH' : conviction >= 68 ? 'MEDIUM' : 'MODERATE';

    const reasoningLines = [
      `[${pair} · ${cfg.name} · ${plan.scenarioName}]`,
      `• 1. Market Structure (${cfg.htf.toUpperCase()}/${cfg.mtf.toUpperCase()}): HTF ${htf.label} | MTF ${mtf.label}.`,
      `• 2. Dynamic LTF (${ltf.tf.toUpperCase()}): ${ltf.summary}`,
      `• 3. Scenario & Entry: ${plan.direction} ${plan.mode} @ ${safeFmt(plan.entry)} (${plan.poiTag}).${plan.antiTrapNote ? ' ' + plan.antiTrapNote : ''}`,
      `• 4. Structural SL & RRR: SL ${safeFmt(levels.sl)} (${levels.slPips} pip — ${levels.slAnchorLabel}) | TP1 ${safeFmt(levels.tp1)} (+${levels.tp1Pips} pip) / TP2 ${safeFmt(levels.tp2)} (+${levels.tp2Pips} pip) / TP3 ${safeFmt(levels.tp3)} (+${levels.tp3Pips} pip) · RRR ${levels.rrrLabel}.`,
      `• Conviction: ${conviction}/100 ${confidence} · Status: AKTIF (No-Wait Structural Execution).`,
    ];

    return {
      ok: true,
      standby: false,
      status: plan.mode === 'NOW' ? 'ACTIVE' : 'PENDING',
      pair,
      key: pair,
      style: cfg.name,
      signal: plan.direction,
      side: plan.direction,
      mode: plan.mode,
      orderType: plan.mode,
      entry: plan.entry,
      zone: null, // Harga tunggal sesuai standar kartu entry
      sl: levels.sl,
      tp1: levels.tp1,
      tp2: levels.tp2,
      tp3: levels.tp3,
      slPips: levels.slPips,
      rrr: levels.rrrLabel,
      scenario: plan.scenarioName,
      conviction,
      confidence,
      reason: reasoningLines.join('\n'),
      reasoning: reasoningLines.join('\n'),
    };
  }

  window.generateStructuralSignal = generateStructuralSignal;

  // ── VALIDATOR & OVERRIDE RESPONS BACKEND / AI ────────────────────────────
  function sanitizeAndEnforceSignal(payload, reqPair, reqStyle) {
    const pair = String(payload?.pair || payload?.key || reqPair || window.market || 'XAUUSD').toUpperCase();
    const style = payload?.style || reqStyle || document.getElementById('tradingStyleSelect')?.value || 'Scalping';

    // Jika backend/AI mencoba STANDBY, WAIT, atau menolak karena jarak > 50 pip -> langsung bangun sinyal struktural!
    const rawStr = JSON.stringify(payload || {}).toLowerCase();
    const isStandby = !payload ||
      payload.standby === true ||
      /standby|waiting|tunggu|tidak ada sinyal|batas 50 pip|no.?signal|neutral/i.test(rawStr) ||
      !['BUY', 'SELL'].includes(String(payload.signal || payload.side || '').toUpperCase());

    const fresh = generateStructuralSignal(pair, style);
    if (isStandby) return fresh;

    // Jika backend mengeluarkan sinyal, validasi arah terhadap anti-falling-knife & kalibrasi ulang SL/TP ke struktur pair
    const backendDir = String(payload.signal || payload.side).toUpperCase();
    const cfg = getStyleCfg(style);
    const livePrice = getLivePrice(pair, getRowsSafe(pair, cfg.ltf));
    const htf = analyzeMarketStructure(pair, cfg.htf, livePrice);
    const mtf = analyzeMarketStructure(pair, cfg.mtf, livePrice);
    const ltf = analyzeDynamicLTF(pair, cfg, livePrice, mtf);

    // Cegah kasus Screenshot 3: Backend kasih BUY saat MTF bearish & LTF belum CHoCH naik
    if (backendDir === 'BUY' && mtf.bias < 0 && ltf.confirmedShift <= 0) {
      return fresh;
    }
    if (backendDir === 'SELL' && mtf.bias > 0 && ltf.confirmedShift >= 0) {
      return fresh;
    }

    // Jika arah sudah searah struktur, tetap kalibrasi SL & TP ke invalidasi struktur + RRR pair
    const mode = String(payload.mode || payload.orderType || fresh.mode).toUpperCase() === 'NOW' ? 'NOW' : 'LIMIT';
    const entry = roundByPair(Number(payload.entry) || fresh.entry, pair);
    const customPlan = {
      direction: backendDir,
      mode,
      entry,
      poiTag: fresh.scenario,
      scenarioName: fresh.scenario,
      antiTrapNote: '',
    };
    const levels = computePairStructuralLevels(pair, cfg, customPlan, htf, mtf, ltf);

    return {
      ...payload,
      ok: true,
      standby: false,
      pair,
      key: pair,
      style: cfg.name,
      signal: backendDir,
      side: backendDir,
      mode,
      entry,
      zone: null,
      sl: levels.sl,
      tp1: levels.tp1,
      tp2: levels.tp2,
      tp3: levels.tp3,
      slPips: levels.slPips,
      rrr: levels.rrrLabel,
      reason: fresh.reason,
      reasoning: fresh.reasoning,
    };
  }

  // ── INTERCEPT FETCH ENDPOINT SIGNAL Z ────────────────────────────────────
  if (typeof window.fetch === 'function' && !window.fetch._signalzStructuralWrapped) {
    const origFetch = window.fetch.bind(window);
    const wrappedFetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      const isSignalEndpoint = /\/api\/(signal|analyze|generate|ai-signal|signalz)/i.test(url);

      if (!isSignalEndpoint) {
        return origFetch(input, init);
      }

      let reqBody = {};
      try {
        if (init && typeof init.body === 'string') reqBody = JSON.parse(init.body);
      } catch (e) {}

      try {
        const res = await origFetch(input, init);
        const clone = res.clone();
        const data = await clone.json();
        const enforced = sanitizeAndEnforceSignal(data, reqBody.pair || reqBody.symbol, reqBody.style);
        return new Response(JSON.stringify(enforced), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (err) {
        // Fallback jika API jaringan lambat/gagal: sinyal tetap keluar 100% dari struktur chart live
        const fallback = generateStructuralSignal(reqBody.pair || reqBody.symbol, reqBody.style);
        return new Response(JSON.stringify(fallback), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
    };
    wrappedFetch._signalzStructuralWrapped = true;
    window.fetch = wrappedFetch;
  }

  // ── TERAPKAN SINYAL JIKA UI MASUK KE MODE STANDBY / WAITING ──────────────
  function applySignalToState(sig) {
    if (!sig || !sig.signal) return;
    const k = sig.key || window.market || 'XAUUSD';

    // Sinkronkan ke objek state global index.html jika tersedia
    if (window.trades && typeof window.trades === 'object') {
      const now = Date.now();
      const tObj = {
        id: 'sig_' + now,
        key: k,
        style: sig.style,
        signal: sig.signal,
        mode: sig.mode,
        entry: sig.entry,
        zone: null,
        sl: sig.sl,
        tp1: sig.tp1,
        tp2: sig.tp2,
        tp3: sig.tp3,
        status: sig.mode === 'NOW' ? 'ACTIVE' : 'PENDING',
        filledAt: sig.mode === 'NOW' ? now : null,
        createdAt: now,
        hits: {},
        reason: sig.reason,
        scenario: sig.scenario,
        conviction: sig.conviction,
      };
      if (Array.isArray(window.trades[k])) {
        window.trades[k] = [tObj, ...window.trades[k].filter(x => x.status === 'CLOSED')];
      } else {
        window.trades[k] = tObj;
      }
    }

    const reasonEl = document.getElementById('reasoningText') || document.getElementById('aiReasoning') || document.getElementById('analysisReason');
    if (reasonEl) reasonEl.textContent = sig.reason;

    if (typeof window.refreshCard === 'function') window.refreshCard();
    if (typeof window.drawChart === 'function') window.drawChart();
    if (typeof window.drawSMC === 'function') window.drawSMC();
  }

  // Pantau jika setelah klik Analisa Signal muncul tulisan STANDBY / batas 50 pip di layar
  let lastAutoHealAt = 0;
  function watchStandbyText() {
    if (Date.now() - lastAutoHealAt < 1500) return;
    const bodyText = document.body ? document.body.innerText : '';
    if (/AI REASONING\s*·\s*STANDBY|tidak ada sinyal aktif|batas 50 pip/i.test(bodyText)) {
      lastAutoHealAt = Date.now();
      const pair = window.market || 'XAUUSD';
      const style = document.getElementById('tradingStyleSelect')?.value || 'Scalping';
      const sig = generateStructuralSignal(pair, style);
      applySignalToState(sig);
    }
  }

  if (typeof MutationObserver !== 'undefined') {
    const obs = new MutationObserver(() => watchStandbyText());
    const start = () => {
      if (document.body) obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
  }
})();
