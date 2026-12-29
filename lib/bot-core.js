// bot-core.js — inti bot ALUSignalZ (tab Bot saja)
// Prinsip: WAIT adalah jawaban sah. Sinyal hanya keluar dari AREA KUAT.
// Scalping : bias H1, zona M15, struktur M5, trigger M1.
// Intraday : bias H4, zona H1, struktur M15, trigger M5.
// Fungsi murni: tidak fetch, tidak menyentuh DOM, bisa dipakai browser + worker.

export const BOT_CFG = {
  minZoneScore: 70,          // area di bawah ini = WAIT, bukan sinyal lemah
  minConviction: 65,
  scalping: { biasTf: 'h1', zoneTf: 'm15', structTf: 'm5', triggerTf: 'm1', maxSlPips: 60, minSlPips: 20 },
  intraday: { biasTf: 'h4', zoneTf: 'h1', structTf: 'm15', triggerTf: 'm5', maxSlPips: 150, minSlPips: 35 },
};

// Normalisasi candle: buang elemen null/undefined/rusak, terima [t,o,h,l,c].
export const cleanCandles = rows => (Array.isArray(rows) ? rows : [])
  .map(c => {
    if (Array.isArray(c)) return { t: Number(c[0]), o: Number(c[1]), h: Number(c[2]), l: Number(c[3]), c: Number(c[4]) };
    if (!c || typeof c !== 'object') return null;
    return { t: Number(c.t ?? c.time), o: Number(c.o ?? c.open), h: Number(c.h ?? c.high), l: Number(c.l ?? c.low), c: Number(c.c ?? c.close) };
  })
  .filter(c => c && [c.o, c.h, c.l, c.c].every(Number.isFinite));

const atr = (rows, period = 14) => {
  rows = cleanCandles(rows);
  if (rows.length < period + 1) return 0;
  const tr = i => Math.max(rows[i].h - rows[i].l, Math.abs(rows[i].h - rows[i - 1].c), Math.abs(rows[i].l - rows[i - 1].c));
  let a = 0;
  for (let i = 1; i <= period; i++) a += tr(i);
  a /= period;
  for (let i = period + 1; i < rows.length; i++) a = (a * (period - 1) + tr(i)) / period;
  return a;
};

// Tren sederhana dari struktur swing terakhir yang sudah terkonfirmasi (close menembus swing).
export function trendOf(rows, L = 2) {
  rows = cleanCandles(rows);
  if (rows.length < L * 2 + 3) return 0;
  let lastH = null, lastL = null, trend = 0;
  for (let i = L; i < rows.length; i++) {
    const ci = i - L;
    const c = rows[ci];
    let isH = true, isL = true;
    for (let j = 1; j <= L; j++) {
      if (c.h <= rows[ci - j].h || c.h <= rows[ci + j].h) isH = false;
      if (c.l >= rows[ci - j].l || c.l >= rows[ci + j].l) isL = false;
    }
    if (isH) lastH = c.h;
    if (isL) lastL = c.l;
    const cur = rows[i];
    if (lastH != null && cur.c > lastH) { trend = 1; lastH = null; }
    else if (lastL != null && cur.c < lastL) { trend = -1; lastL = null; }
  }
  return trend;
}

const isDisplacement = (c, a) => {
  const body = Math.abs(c.c - c.o), range = c.h - c.l;
  return a > 0 && range > 0 && body >= a && body / range >= 0.6;
};

// Kandidat area: OB segar + FVG belum terisi, searah bias, di sisi pullback.
export function findStrongAreas(rows, dir, price) {
  rows = cleanCandles(rows);
  const a = atr(rows);
  const areas = [];
  for (let i = 1; i < rows.length; i++) {
    const c = rows[i];
    const bull = c.c > c.o;
    if (dir > 0 ? bull : !bull) {
      if (isDisplacement(c, a)) {
        for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
          const p = rows[j];
          if (dir > 0 ? p.c < p.o : p.c > p.o) {
            areas.push({ kind: 'OB', lo: p.l, hi: p.h, i: j, displacement: true });
            break;
          }
        }
      }
    }
    if (i < rows.length - 1) {
      const prev = rows[i - 1], next = rows[i + 1];
      if (dir > 0 && prev.h < next.l) areas.push({ kind: 'FVG', lo: prev.h, hi: next.l, i, displacement: isDisplacement(c, a) });
      if (dir < 0 && prev.l > next.h) areas.push({ kind: 'FVG', lo: next.h, hi: prev.l, i, displacement: isDisplacement(c, a) });
    }
  }
  return areas
    .map(z => {
      const after = rows.slice(z.i + 1);
      const touches = after.filter(r => r.l <= z.hi && r.h >= z.lo).length;
      const mitigated = after.some(r => dir > 0 ? r.c < z.lo : r.c > z.hi);
      return { ...z, touches, fresh: touches === 0 && !mitigated, mitigated };
    })
    .filter(z => !z.mitigated && (dir > 0 ? z.hi < price : z.lo > price));
}

export function scoreArea(z, { dir, price, rangeHi, rangeLo, biasAligned, sweep }) {
  let score = 0;
  const reasons = [];
  if (z.fresh) { score += 25; reasons.push('zona fresh, belum tersentuh'); }
  else if (z.touches === 1) { score += 8; reasons.push('zona sudah tersentuh 1x'); }
  if (z.displacement) { score += 20; reasons.push('ada displacement'); }
  if (z.kind === 'OB') { score += 10; reasons.push('order block'); }
  if (biasAligned) { score += 20; reasons.push('searah bias HTF'); }
  if (sweep) { score += 15; reasons.push('ada sweep likuiditas'); }
  const pos = rangeHi > rangeLo ? (price - rangeLo) / (rangeHi - rangeLo) : 0.5;
  if ((dir > 0 && pos < 0.4) || (dir < 0 && pos > 0.6)) { score += 10; reasons.push(dir > 0 ? 'di area discount' : 'di area premium'); }
  return { score, reasons, dealingPos: pos };
}

// Evaluasi utama. Mengembalikan WAIT (dengan area kuat yang ditunggu) atau SIGNAL.
// Batas SL per simbol (pip BTC/ETH berbeda skala dari XAU).
const SL_LIMITS = {
  BTCUSD: { scalping: { minSlPips: 50, maxSlPips: 300 }, intraday: { minSlPips: 100, maxSlPips: 800 } },
  ETHUSD: { scalping: { minSlPips: 30, maxSlPips: 120 }, intraday: { minSlPips: 60, maxSlPips: 300 } },
};

export function evaluateBot({ style = 'Scalping', symbol = 'XAUUSD', candles = {}, price, pip = 0.1, newsBlock = false }) {
  const base = style === 'Intraday' ? BOT_CFG.intraday : BOT_CFG.scalping;
  const symLimits = (SL_LIMITS[symbol] || {})[style === 'Intraday' ? 'intraday' : 'scalping'];
  const cfg = symLimits ? { ...base, ...symLimits } : base;
  const biasRows = cleanCandles(candles[cfg.biasTf]);
  const zoneRows = cleanCandles(candles[cfg.zoneTf]);
  const structRows = cleanCandles(candles[cfg.structTf]);
  const wait = (reason, area = null) => ({ ok: false, status: 'WAIT', style, reason, area });

  if (!(price > 0) || biasRows.length < 30 || zoneRows.length < 30 || structRows.length < 30) {
    return wait('Data candle HTF/zona/struktur belum cukup.');
  }
  if (newsBlock) return wait('Jendela berita high-impact: bot menunggu.');

  const bias = trendOf(biasRows);
  if (!bias) return wait('Bias HTF belum jelas, bot menunggu struktur.');
  const struct = trendOf(structRows);
  if (struct && struct !== bias) return wait('Struktur eksekusi melawan bias HTF, bot menunggu penyelarasan.');

  const lookback = zoneRows.slice(-60);
  const rangeHi = Math.max(...lookback.map(c => c.h));
  const rangeLo = Math.min(...lookback.map(c => c.l));
  const a = atr(structRows);

  const areas = findStrongAreas(zoneRows, bias, price)
    .map(z => ({ ...z, ...scoreArea(z, { dir: bias, price, rangeHi, rangeLo, biasAligned: true, sweep: false }) }))
    .sort((x, y) => y.score - x.score || Math.abs(price - (x.lo + x.hi) / 2) - Math.abs(price - (y.lo + y.hi) / 2));

  const best = areas[0] || null;
  if (!best) return wait('Belum ada area pullback yang valid, bot menunggu.');
  const areaInfo = {
    kind: best.kind, lo: best.lo, hi: best.hi, score: best.score,
    label: `${best.kind} ${style} skor ${best.score}`,
    reasons: best.reasons,
  };
  if (best.score < BOT_CFG.minZoneScore) {
    return wait(`Area terkuat baru skor ${best.score} (< ${BOT_CFG.minZoneScore}), bot menunggu area yang lebih kuat.`, areaInfo);
  }

  // Entry LIMIT di 40% kedalaman zona dari tepi yang disentuh dulu. SL di luar zona + buffer ATR.
  const entry = bias > 0 ? best.hi - 0.4 * (best.hi - best.lo) : best.lo + 0.4 * (best.hi - best.lo);
  const sl = bias > 0 ? best.lo - 0.1 * a : best.hi + 0.1 * a;
  const slPips = Math.abs(entry - sl) / pip;
  if (slPips > cfg.maxSlPips) return wait(`SL area ${Math.round(slPips)} pip melebihi batas ${cfg.maxSlPips} pip, sinyal ditolak.`, areaInfo);
  if (slPips < cfg.minSlPips) return wait(`SL area ${Math.round(slPips)} pip terlalu sempit (< ${cfg.minSlPips}), sinyal ditolak.`, areaInfo);

  const risk = Math.abs(entry - sl);
  return {
    ok: true, status: 'SIGNAL', style,
    signal: bias > 0 ? 'BUY' : 'SELL', orderType: 'LIMIT',
    entry, sl,
    tp1: entry + bias * risk, tp2: entry + bias * risk * 1.5, tp3: entry + bias * risk * 2,
    conviction: Math.min(92, best.score),
    area: areaInfo,
    reason: `Area kuat ${areaInfo.label}: ${best.reasons.join(', ')}.`,
  };
}

// Guard khusus bot: sinyal tidak valid / conviction rendah DITOLAK (WAIT),
// tidak pernah diubah menjadi BUY seperti guard manual lama.
export function guardBotSignal(sig) {
  if (!sig || sig.status !== 'SIGNAL') return { ok: false, status: 'WAIT', reason: (sig && sig.reason) || 'Belum ada sinyal bot yang valid.', area: (sig && sig.area) || null };
  const dirOk = sig.signal === 'BUY' || sig.signal === 'SELL';
  const numsOk = [sig.entry, sig.sl, sig.tp1].every(v => Number.isFinite(Number(v)));
  if (!dirOk || !numsOk) return { ok: false, status: 'WAIT', reason: 'Sinyal bot tidak valid, ditolak.', area: sig.area || null };
  if (!(Number(sig.conviction) >= BOT_CFG.minConviction)) {
    return { ok: false, status: 'WAIT', reason: `Conviction bot ${sig.conviction} di bawah ${BOT_CFG.minConviction}, bot menunggu.`, area: sig.area || null };
  }
  return sig;
}

// ── Pelacakan TP/SL: satu sumber kebenaran untuk ceklis + visual ──
// hits selalu berbentuk { tp1:{at,price}|null, tp2:..., tp3:..., sl:... }
export function newHits() { return { tp1: null, tp2: null, tp3: null, sl: null }; }

// Evaluasi satu candle/tick. hi/lo wajib diisi dari candle, bukan hanya harga terakhir,
// agar wick yang menyentuh TP/SL tidak terlewat saat tab tidak aktif.
export function evaluateTrade(trade, { hi, lo, close, at = Date.now() }) {
  if (!trade || trade.status === 'CLOSED') return trade;
  trade.hits = { ...newHits(), ...(trade.hits || {}) };
  const d = trade.dir;
  const eps = (trade.pip || 0.1) * 0.5;
  const best = d > 0 ? hi : lo;
  const worst = d > 0 ? lo : hi;
  const reached = v => v != null && (d > 0 ? best >= v - eps : best <= v + eps);

  // Urutan dalam candle: pakai jalur O-L-H-C / O-H-L-C bila open tersedia,
  // di sini disederhanakan: SL dicek dari sisi terburuk, TP dari sisi terbaik,
  // dan bila keduanya kena di candle yang sama, hasil konservatif = SL/BE.
  const stop = trade.hits.tp2 ? trade.tp1 : trade.hits.tp1 ? trade.entry : trade.sl;
  const stopHit = d > 0 ? worst <= stop + eps : worst >= stop - eps;

  if (!trade.hits.tp1 && reached(trade.tp1)) trade.hits.tp1 = { at, price: trade.tp1 };
  if (!trade.hits.tp2 && reached(trade.tp2)) trade.hits.tp2 = { at, price: trade.tp2 };
  if (!trade.hits.tp3 && reached(trade.tp3)) trade.hits.tp3 = { at, price: trade.tp3 };

  if (trade.hits.tp3 && !stopHit) {
    Object.assign(trade, { status: 'CLOSED', result: 'TP', maxTp: 3, exitPrice: trade.tp3, closedAt: at });
  } else if (stopHit) {
    if (!trade.hits.tp1) trade.hits.sl = { at, price: trade.sl };
    const result = trade.hits.tp2 ? 'TP' : trade.hits.tp1 ? 'BE' : 'SL';
    Object.assign(trade, {
      status: 'CLOSED', result,
      maxTp: trade.hits.tp2 ? 2 : trade.hits.tp1 ? 1 : 0,
      exitPrice: stop, closedAt: at,
    });
  } else if (trade.hits.tp1 || trade.hits.tp2) {
    trade.status = 'BE';
  }
  return trade;
}

// Visual entry/SL/TP hanya untuk trade yang masih hidup.
// Setelah hit SL atau Max TP (CLOSED), garis hilang sampai sinyal baru dibuat.
export function visualLevels(trade) {
  if (!trade || trade.status === 'CLOSED') return [];
  const hits = trade.hits || {};
  return [
    { label: 'ENTRY', v: trade.entry, hit: false },
    { label: 'SL', v: trade.sl, hit: !!hits.sl },
    { label: 'TP1', v: trade.tp1, hit: !!hits.tp1 },
    { label: 'TP2', v: trade.tp2, hit: !!hits.tp2 },
    { label: 'TP3', v: trade.tp3, hit: !!hits.tp3 },
  ].filter(l => Number.isFinite(l.v));
}
