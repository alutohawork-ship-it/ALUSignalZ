// bot-core.js — inti bot ALUSignalZ (tab Bot saja)
// Prinsip v293: WAIT dihapus. Area kuat skor >= 70 = sinyal utama; selain
// itu Kandidat Pantulan Terdekat berlabel jujur + skor apa adanya.
// v321 hierarki pemilik: Scalping M15>M5>M1 (bias M15, zona+struktur M5,
// trigger M1); Intraday H4>H1>M15 (bias H4, zona+struktur H1, trigger M15).
// Fungsi murni: tidak fetch, tidak menyentuh DOM, bisa dipakai browser + worker.

export const BOT_CFG = {
  minZoneScore: 70,          // area >= ini = sinyal utama; di bawahnya kandidat pantulan
  minConviction: 65,
  // BUY/SELL NOW (market): hanya momentum kuat + limit sudah tidak realistis.
  now: {
    minBodyAtr: 1.0,         // body candle trigger >= 1.0x ATR trigger (displacement)
    minBodyRatio: 0.6,       // body dominan >= 60% range candle
    bosLookback: 10,         // close menembus ekstrem 10 candle trigger sebelumnya (BOS)
    limitDistAtr: 0.75,      // harga > 0.75x ATR struktur melewati entry limit = limit tidak realistis
    maxExtendedAtr: 2.5,     // harga > 2.5x ATR dari entry limit = extended, NOW dilarang (kandidat LIMIT)
    minRrTp1: 1.0,           // TP1 minimal 1R untuk NOW; gagal = kandidat LIMIT
  },
  // v297: batas jarak entry kandidat dari live (x ATR struktur); zona
  // lebih jauh dilewati ke kandidat terdekat / pantulan LTF.
  scalping: { biasTf: 'm15', zoneTf: 'm5', structTf: 'm5', triggerTf: 'm1', maxSlPips: 60, minSlPips: 20, maxDistAtr: 3 },
  intraday: { biasTf: 'h4', zoneTf: 'h1', structTf: 'h1', triggerTf: 'm15', maxSlPips: 150, minSlPips: 35, maxDistAtr: 2 },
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
  // ci = i-L harus >= L agar rows[ci-j] ada (i=L -> rows[-1] crash).
  for (let i = L * 2; i < rows.length; i++) {
    const ci = i - L;
    const c = rows[ci];
    let isH = true, isL = true;
    if (!c) continue;
    for (let j = 1; j <= L; j++) {
      const nb = rows[ci - j], na = rows[ci + j];
      if (!nb || !na) { isH = false; isL = false; break; }
      if (c.h <= nb.h || c.h <= na.h) isH = false;
      if (c.l >= nb.l || c.l >= na.l) isL = false;
    }
    if (isH) lastH = c.h;
    if (isL) lastL = c.l;
    const cur = rows[i];
    if (lastH != null && cur.c > lastH) { trend = 1; lastH = null; }
    else if (lastL != null && cur.c < lastL) { trend = -1; lastL = null; }
  }
  return trend;
}

// v302 dinamis struktur berjalan: event struktur terakhir (BOS/CHoCH close
// candle TF struktur yang sudah lewat) + keputusan ganti area limit pending.
export function structEventOf(rows, L = 2) {
  rows = cleanCandles(rows);
  if (rows.length < L * 2 + 4) return null;
  let lastH = null, lastL = null, trend = 0, ev = null;
  for (let i = L * 2; i < rows.length - 1; i++) {
    const ci = i - L, c = rows[ci];
    let isH = true, isL = true;
    for (let j = 1; j <= L; j++) {
      const nb = rows[ci - j], na = rows[ci + j];
      if (!nb || !na) { isH = false; isL = false; break; }
      if (c.h <= nb.h || c.h <= na.h) isH = false;
      if (c.l >= nb.l || c.l >= na.l) isL = false;
    }
    if (isH) lastH = c.h;
    if (isL) lastL = c.l;
    const cur = rows[i];
    if (lastH != null && cur.c > lastH) { ev = { type: trend === -1 ? 'CHoCH' : 'BOS', dir: 1, level: lastH, at: Number(cur.t) || null }; trend = 1; lastH = null; }
    else if (lastL != null && cur.c < lastL) { ev = { type: trend === 1 ? 'CHoCH' : 'BOS', dir: -1, level: lastL, at: Number(cur.t) || null }; trend = -1; lastL = null; }
  }
  return ev;
}
export function dynamicDecision(oldSig, setup, price) {
  if (!oldSig || oldSig.status !== 'PENDING' || (oldSig.execution || 'LIMIT') === 'NOW') return null;
  if (!setup || !setup.signal) return null;
  const newDir = setup.signal === 'BUY' ? 1 : -1;
  const oldDir = oldSig.signal === 'BUY' ? 1 : -1;
  const atrV = Number(setup.atrStruct) || Number(oldSig.atrStruct) || 0;
  const px = Number(price) || Number(setup.price) || 0;
  if (!(atrV > 0) || !(px > 0)) return null;
  const maxDistAtr = Number(setup.maxDistAtr) || Number(oldSig.maxDistAtr) || 3;
  const oldDistAtr = Math.abs(px - Number(oldSig.entry)) / atrV;
  const newDistAtr = setup.execution === 'NOW' ? 0 : Math.abs(px - Number(setup.entry)) / atrV;
  const shiftAtr = Math.abs(Number(setup.entry) - Number(oldSig.entry)) / atrV;
  const newScore = Number(setup.score != null ? setup.score : (setup.area && setup.area.score)) || 0;
  const oldScore = Number(oldSig.score != null ? oldSig.score : (oldSig.area && oldSig.area.score)) || 0;
  const ev = setup.structEvent;
  const structConfirm = Number(setup.structDir) === newDir && ev && Number(ev.dir) === newDir && (ev.type === 'CHoCH' || ev.type === 'BOS');
  const biasAligned = Number(setup.biasDir) === newDir;
  const nowConfirmed = setup.execution === 'NOW' && (structConfirm || biasAligned) && (!setup.momentum || setup.momentum.strong !== false);
  const awayAtr = oldDir * (px - Number(oldSig.entry)) / atrV;
  const parts = [];
  if (structConfirm) parts.push(ev.type + ' TF struktur searah ' + setup.signal + ' (close tembus ' + ev.level + ')');
  if (biasAligned) parts.push('bias HTF searah ' + (newDir > 0 ? 'BULLISH' : 'BEARISH'));
  let label = null;
  if (nowConfirmed) {
    label = newDir !== oldDir ? 'CANCEL-REVERSAL' : 'DIGANTI-STRUKTUR';
    parts.push(setup.signal + ' NOW terkonfirmasi struktur/momentum, eksekusi NOW dipertahankan');
  } else if (newDir !== oldDir) {
    const stronger = newScore >= 70 || newScore >= oldScore + 10;
    if ((!biasAligned && !structConfirm) || (awayAtr < 0.5 && !stronger) || newScore < 40) return null;
    label = 'CANCEL-REVERSAL';
    if (awayAtr >= 0.5) parts.push('harga menjauh ' + awayAtr.toFixed(2) + 'x ATR dari limit lama tanpa menjemput');
    if (stronger) parts.push('area struktur baru skor ' + newScore + '/100' + (oldScore ? ' vs lama ' + oldScore + '/100' : ''));
  } else if (oldDistAtr > maxDistAtr && newDistAtr <= maxDistAtr) {
    label = 'DIGANTI-JARAK';
    parts.push('jarak limit lama ' + oldDistAtr.toFixed(2) + 'x ATR melewati batas ' + maxDistAtr + 'x ATR, area terdekat baru ' + newDistAtr.toFixed(2) + 'x ATR');
  } else if ((structConfirm || (biasAligned && newScore >= 70 && oldSig.candidate)) && shiftAtr >= 0.5 && newDistAtr <= oldDistAtr - 0.5 && newScore >= 40) {
    label = 'DIGANTI-STRUKTUR';
    parts.push('struktur berjalan membentuk area terdekat baru ' + newDistAtr.toFixed(2) + 'x ATR dari live vs area lama ' + oldDistAtr.toFixed(2) + 'x ATR, skor ' + newScore + '/100');
  } else return null;
  return { label, reason: label + ': limit ' + oldSig.signal + ' @ ' + oldSig.entry + ' diganti area struktur berjalan ' + setup.signal + ' ' + (setup.execution || 'LIMIT') + ' @ ' + setup.entry + ' — ' + parts.join('; ') + '.', awayAtr: Math.round(awayAtr * 100) / 100, oldDistAtr: Math.round(oldDistAtr * 100) / 100, newDistAtr: Math.round(newDistAtr * 100) / 100, shiftAtr: Math.round(shiftAtr * 100) / 100, biasFlip: biasAligned && newDir !== oldDir, structConfirm, nowConfirmed, newScore, oldScore };
}
export function reversalDecision(oldSig, setup, price) {
  const d = dynamicDecision(oldSig, setup, price);
  return d && d.label === 'CANCEL-REVERSAL' ? d : null;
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

// Momentum kuat terukur: displacement candle trigger terakhir searah bias
// (body >= 1.0 ATR trigger, body/range >= 0.6) + BOS (close menembus ekstrem
// 10 candle trigger sebelumnya). Tanpa keduanya = bukan NOW.
export function momentumNow(triggerRows, dir) {
  const rows = cleanCandles(triggerRows);
  const a = atr(rows);
  const last = rows[rows.length - 1];
  if (!last || !(a > 0) || rows.length < BOT_CFG.now.bosLookback + 2) {
    return { strong: false, displacement: false, bos: false, bodyAtr: 0, bodyRatio: 0, missing: ['data trigger belum cukup'] };
  }
  const body = (last.c - last.o) * dir;
  const range = last.h - last.l;
  const bodyAtr = body / a;
  const bodyRatio = range > 0 ? Math.abs(last.c - last.o) / range : 0;
  const displacement = bodyAtr >= BOT_CFG.now.minBodyAtr && bodyRatio >= BOT_CFG.now.minBodyRatio;
  const prior = rows.slice(-(BOT_CFG.now.bosLookback + 1), -1);
  const bos = dir > 0
    ? last.c > Math.max(...prior.map(c => c.h))
    : last.c < Math.min(...prior.map(c => c.l));
  const missing = [];
  if (!displacement) missing.push(`displacement trigger belum kuat (body ${bodyAtr.toFixed(2)}x ATR, perlu >= ${BOT_CFG.now.minBodyAtr}x & body/range >= ${BOT_CFG.now.minBodyRatio})`);
  if (!bos) missing.push(`BOS trigger ${BOT_CFG.now.bosLookback} candle belum terjadi`);
  return { strong: displacement && bos, displacement, bos, bodyAtr: Math.round(bodyAtr * 100) / 100, bodyRatio: Math.round(bodyRatio * 100) / 100, missing };
}

// Evaluasi utama. Mengembalikan SIGNAL area kuat / kandidat pantulan, atau LOADING bila data kurang.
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
  const triggerRows = cleanCandles(candles[cfg.triggerTf]).length >= 15 ? cleanCandles(candles[cfg.triggerTf]) : structRows;
  if (!(price > 0) || biasRows.length < 30 || zoneRows.length < 30 || structRows.length < 30) {
    return { ok: false, status: 'LOADING', style, reason: 'Data candle HTF/zona/struktur belum cukup, scanner memuat data.', area: null, momentum: null };
  }
  const bias = trendOf(biasRows);
  const struct = trendOf(structRows);
  const structEvent = structEventOf(structRows);
  const lookback = zoneRows.slice(-60);
  const rangeHi = Math.max(...lookback.map(c => c.h));
  const rangeLo = Math.min(...lookback.map(c => c.l));
  const a = atr(structRows) || atr(zoneRows) || pip * 15;
  const pos0 = rangeHi > rangeLo ? (price - rangeLo) / (rangeHi - rangeLo) : 0.5;
  const chochDir = structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === struct ? struct : 0;
  const dir = chochDir || bias || struct || trendOf(triggerRows) || (pos0 > 0.6 ? -1 : 1);
  const biasNeutral = !bias || !!newsBlock;
  const structAgainst = !!(bias && struct && struct !== bias) && !chochDir;
  const momentum = momentumNow(triggerRows, dir);
  let areas = findStrongAreas(zoneRows, dir, price)
    .map(z => ({ ...z, ...scoreArea(z, { dir, price, rangeHi, rangeLo, biasAligned: !!bias, sweep: false }) }));
  if (biasNeutral) areas.forEach(z => { z.score = Math.max(0, z.score - 20); z.reasons = z.reasons.filter(r => r !== 'searah bias HTF').concat(newsBlock ? 'jendela berita, kandidat hati-hati' : 'bias HTF netral, pantulan LTF'); });
  if (structAgainst) areas.forEach(z => { z.score = Math.max(0, z.score - 10); z.reasons.push('struktur melawan bias HTF'); });
  const maxDistAtr = cfg.maxDistAtr || 3;
  const entryOf = z => dir > 0 ? z.hi - 0.4 * (z.hi - z.lo) : z.lo + 0.4 * (z.hi - z.lo);
  const distAtr = z => a > 0 ? Math.abs(price - entryOf(z)) / a : 99;
  const sortAreas = list => list.sort((x, y) => (y.score - Math.min(30, distAtr(y) * 8)) - (x.score - Math.min(30, distAtr(x) * 8)) || distAtr(x) - distAtr(y));
  let nearAreas = sortAreas(areas.filter(z => distAtr(z) <= maxDistAtr));
  let ltfBounce = false;
  if (!nearAreas.length) {
    const ltf = findStrongAreas(structRows, dir, price)
      .map(z => ({ ...z, ...scoreArea(z, { dir, price, rangeHi, rangeLo, biasAligned: !!bias, sweep: false }) }))
      .filter(z => distAtr(z) <= maxDistAtr);
    ltf.forEach(z => { z.score = Math.max(0, z.score - 10); z.reasons.push(`pantulan LTF terdekat, zona TF utama terlalu jauh (> ${maxDistAtr}x ATR)`); });
    nearAreas = sortAreas(ltf);
    ltfBounce = nearAreas.length > 0;
  }
  let best = nearAreas[0] || null;
  let swingFallback = false;
  if (!best) {
    swingFallback = true;
    const sRef = structRows.slice(-30);
    const sHi = Math.max(...sRef.map(c => c.h)), sLo = Math.min(...sRef.map(c => c.l));
    const w = Math.max(a * 0.5, pip * 3);
    const capPx = maxDistAtr * a;
    if (dir > 0) {
      const hi = Math.min(price - pip * 3, Math.max(sLo + w, price - capPx * 0.9));
      best = { kind: 'DEMAND', lo: hi - w, hi, score: 35 + (pos0 < 0.4 ? 10 : 0), reasons: ['demand swing LTF terdekat dalam batas jarak'] };
    } else {
      const lo = Math.max(price + pip * 3, Math.min(sHi - w, price + capPx * 0.9));
      best = { kind: 'SUPPLY', lo, hi: lo + w, score: 35 + (pos0 > 0.6 ? 10 : 0), reasons: ['supply swing LTF terdekat dalam batas jarak'] };
    }
    if (structAgainst) best.score = Math.max(0, best.score - 10);
  }
  const strong = best.score >= BOT_CFG.minZoneScore && !biasNeutral && !structAgainst && !swingFallback && !ltfBounce;
  const candidate = !strong;
  const setupLabel = strong ? 'Area Kuat' : 'Kandidat Pantulan Terdekat';
  const areaInfo = { kind: best.kind, lo: best.lo, hi: best.hi, score: best.score,
    label: `${best.kind} ${style} skor ${best.score}`, reasons: best.reasons, candidate, setupLabel,
    distPips: Math.round(Math.abs(price - entryOf(best)) / pip * 10) / 10,
    distAtr: Math.round(distAtr(best) * 100) / 100, maxDistAtr };
  const conviction = candidate ? Math.min(69, best.score) : Math.min(92, best.score);
  const limitPlan = () => {
    let entry = dir > 0 ? best.hi - 0.4 * (best.hi - best.lo) : best.lo + 0.4 * (best.hi - best.lo);
    let sl = dir > 0 ? best.lo - 0.1 * a : best.hi + 0.1 * a;
    let risk = Math.abs(entry - sl);
    const minRisk = cfg.minSlPips * pip, maxRisk = cfg.maxSlPips * pip;
    if (risk < minRisk) { sl = entry - dir * minRisk; risk = minRisk; }
    if (risk > maxRisk) { entry = sl + dir * maxRisk; risk = maxRisk; }
    return { entry, sl, risk };
  };
  const lp = limitPlan();
  // v303 urutan cek pemilik: BUY/SELL NOW dicek DULU (dua arah), baru LIMIT.
  // NOW wajib konfirmasi struktur (bias HTF/BOS/CHoCH close searah),
  // displacement+BOS trigger, area kuat >= 70, harga di zona/melewati entry
  // limit, tidak extended >2.5x ATR (chasing ditolak ke LIMIT pullback),
  // SL dalam batas dan ruang likuiditas >= 1R.
  const structConfirmFor = d => bias === d || !!(structEvent && Number(structEvent.dir) === d);
  const nowEval = (d, areaBest, areaStrong, limitEntry, mom) => {
    const missing = [];
    if (!mom.strong) missing.push(...(mom.missing && mom.missing.length ? mom.missing : ['momentum trigger belum kuat']));
    if (!structConfirmFor(d)) missing.push('konfirmasi struktur (bias HTF/BOS/CHoCH close) belum searah ' + (d > 0 ? 'BUY' : 'SELL'));
    if (!areaBest || !areaStrong) missing.push('area belum kuat (skor ' + (areaBest ? areaBest.score : 0) + '/100, perlu >= ' + BOT_CFG.minZoneScore + ')');
    const past = a > 0 ? (d * (price - limitEntry)) / a : 0;
    const inZoneNow = !!(areaBest && price >= areaBest.lo && price <= areaBest.hi);
    if (past > BOT_CFG.now.maxExtendedAtr) missing.push('extended ' + past.toFixed(2) + 'x ATR dari entry limit (maks ' + BOT_CFG.now.maxExtendedAtr + 'x, anti-chasing)');
    else if (!(past > BOT_CFG.now.limitDistAtr || inZoneNow)) missing.push('harga belum di zona/melewati entry limit (' + past.toFixed(2) + 'x ATR), LIMIT lebih realistis');
    const impulse = triggerRows.slice(-6);
    let sl = d > 0 ? Math.min(...impulse.map(c => c.l)) - 0.1 * a : Math.max(...impulse.map(c => c.h)) + 0.1 * a;
    let slPips = Math.abs(price - sl) / pip;
    if (slPips < cfg.minSlPips) { sl = price - d * cfg.minSlPips * pip; slPips = cfg.minSlPips; }
    const risk = Math.abs(price - sl);
    const liqRoom = d * ((d > 0 ? rangeHi : rangeLo) - price);
    if (slPips > cfg.maxSlPips) missing.push('SL NOW ' + Math.round(slPips) + ' pip melewati batas ' + cfg.maxSlPips + ' pip');
    if (liqRoom > 0 && liqRoom < risk * BOT_CFG.now.minRrTp1) missing.push('ruang ke likuiditas lawan < 1R');
    return { dir: d, signal: d > 0 ? 'BUY' : 'SELL', valid: !missing.length, missing, pastLimitAtr: Math.round(past * 100) / 100, inZone: inZoneNow, entry: price, sl, risk, score: areaBest ? areaBest.score : 0, momentum: mom };
  };
  const oppDir = -dir;
  const oppAreas = findStrongAreas(zoneRows, oppDir, price)
    .map(z => ({ ...z, ...scoreArea(z, { dir: oppDir, price, rangeHi, rangeLo, biasAligned: bias === oppDir, sweep: false }) }));
  const oppEntryOf = z => oppDir > 0 ? z.hi - 0.4 * (z.hi - z.lo) : z.lo + 0.4 * (z.hi - z.lo);
  const oppBest = oppAreas.filter(z => a > 0 && Math.abs(price - oppEntryOf(z)) / a <= maxDistAtr)
    .sort((x, y) => y.score - x.score || Math.abs(price - oppEntryOf(x)) - Math.abs(price - oppEntryOf(y)))[0] || null;
  const oppStrong = !!(oppBest && oppBest.score >= BOT_CFG.minZoneScore && structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === oppDir);
  const nowPrimary = nowEval(dir, best, strong, lp.entry, momentum);
  const nowOpp = nowEval(oppDir, oppBest, oppStrong, oppBest ? oppEntryOf(oppBest) : price, momentumNow(triggerRows, oppDir));
  const nowBuy = dir > 0 ? nowPrimary : nowOpp;
  const nowSell = dir < 0 ? nowPrimary : nowOpp;
  const validNow = nowPrimary.valid ? nowPrimary : (nowOpp.valid ? nowOpp : null);
  const nowLabel = validNow
    ? 'Cek NOW dulu: ' + validNow.signal + ' NOW valid (konfirmasi struktur + displacement body ' + validNow.momentum.bodyAtr + 'x ATR + BOS trigger, area skor ' + validNow.score + '/100) → eksekusi NOW, LIMIT tidak dipakai.'
    : 'Cek NOW dulu: BUY NOW tidak valid (' + nowBuy.missing.join('; ') + '); SELL NOW tidak valid (' + nowSell.missing.join('; ') + ') → LIMIT order area terdekat struktur berjalan.';
  const nowCheck = { checked: true, order: 'NOW→LIMIT', valid: !!validNow, signal: validNow ? validNow.signal : null, label: nowLabel,
    buy: { valid: nowBuy.valid, missing: nowBuy.missing }, sell: { valid: nowSell.valid, missing: nowSell.missing } };
  if (validNow) {
    const d = validNow.dir, isPrimary = d === dir;
    const areaN = isPrimary ? areaInfo : { kind: oppBest.kind, lo: oppBest.lo, hi: oppBest.hi, score: oppBest.score,
      label: oppBest.kind + ' ' + style + ' skor ' + oppBest.score, reasons: oppBest.reasons, candidate: false, setupLabel: 'Area Kuat', distPips: 0, distAtr: 0, maxDistAtr };
    return { ok: true, status: 'SIGNAL', style, candidate: false, setupLabel: 'Area Kuat', price, atrStruct: a, maxDistAtr, biasDir: bias, structDir: struct, structEvent, score: validNow.score,
      signal: validNow.signal, execution: 'NOW', orderType: 'MARKET', entry: validNow.entry, sl: validNow.sl,
      tp1: validNow.entry + d * validNow.risk, tp2: validNow.entry + d * validNow.risk * 1.5, tp3: validNow.entry + d * validNow.risk * 2,
      conviction: Math.min(92, validNow.score), area: areaN, momentum: validNow.momentum, nowCheck,
      reason: nowLabel + ' Entry harga sekarang, SL di balik impulse terakhir, TP RR 1:1/1:1.5/1:2.' };
  }
  const { entry, sl, risk } = lp;
  const why = candidate
    ? `Kandidat Pantulan Terdekat (bukan area kuat): zona ${areaInfo.label} skor ${best.score}/100 (< ${BOT_CFG.minZoneScore}), jarak entry ${areaInfo.distPips} pip (${areaInfo.distAtr}x ATR, batas ${maxDistAtr}x ATR). ${best.reasons.join(', ')}.`
    : `LIMIT di area kuat ${areaInfo.label}: ${best.reasons.join(', ')}.`;
  return { ok: true, status: 'SIGNAL', style, candidate, setupLabel, price, atrStruct: a, maxDistAtr, biasDir: bias, structDir: struct, structEvent, score: best.score,
    signal: dir > 0 ? 'BUY' : 'SELL', execution: 'LIMIT', orderType: 'LIMIT', entry, sl,
    tp1: entry + dir * risk, tp2: entry + dir * risk * 1.5, tp3: entry + dir * risk * 2,
    conviction, area: areaInfo, momentum, nowCheck,
    reason: nowLabel + ' ' + why + ' Entry LIMIT di zona, SL di luar zona + buffer ATR, TP RR 1:1/1:1.5/1:2.' };
}

// Guard khusus bot: sinyal tidak valid DITOLAK (LOADING), tidak pernah
// diubah menjadi BUY seperti guard manual lama. Kandidat pantulan berlabel
// jujur boleh conviction di bawah ambang area kuat.
export function guardBotSignal(sig) {
  if (!sig || sig.status !== 'SIGNAL') return { ok: false, status: 'LOADING', reason: (sig && sig.reason) || 'Belum ada sinyal bot yang valid.', area: (sig && sig.area) || null, momentum: (sig && sig.momentum) || null };
  const dirOk = sig.signal === 'BUY' || sig.signal === 'SELL';
  const numsOk = [sig.entry, sig.sl, sig.tp1].every(v => Number.isFinite(Number(v)));
  if (!dirOk || !numsOk) return { ok: false, status: 'LOADING', reason: 'Sinyal bot tidak valid, ditolak.', area: sig.area || null };
  if (!sig.candidate && !(Number(sig.conviction) >= BOT_CFG.minConviction)) {
    return { ok: false, status: 'LOADING', reason: `Conviction bot ${sig.conviction} di bawah ${BOT_CFG.minConviction}.`, area: sig.area || null };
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
