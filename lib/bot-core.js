// bot-core.js — inti bot ALUSignalZ (tab Bot saja)
// v322: scalping metode EA struktur LTF, LTF belum terbentuk = tidak ada
// sinyal scalping. Intraday tetap prinsip v293: WAIT dihapus, area kuat
// skor >= 70 sinyal utama, selain itu Kandidat Pantulan Terdekat.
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
  scalping: { biasTf: 'm15', zoneTf: 'm5', structTf: 'm5', triggerTf: 'm1', maxSlPips: 35, minSlPips: 20, maxDistAtr: 3 },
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
  // v324: RUNNING tidak pernah diganti/ditutup jalur dinamis; hanya PENDING.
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

// v322 keputusan pemilik 2026-12-31: scalping metode EA struktur LTF
// berjalan (M15>M5>M1). Bot tidak menunggu area jauh: bias M15, struktur
// M5 yang sedang terbentuk (BOS/CHoCH/displacement segar), konfirmasi
// candle M1 TERTUTUP (engulfing/pin/sweep+reclaim/three-candle), lalu
// LIMIT pantulan dekat harga di tepi micro-supply/demand (contoh pemilik:
// konfirmasi sell close 4016.58 -> limit 4017, sedikit mantul, bukan sell
// now). BUY/SELL NOW hanya displacement kuat. Harga lanjut tanpa pantul
// melewati batas = batal, baca struktur baru. LTF belum terbentuk = TIDAK
// ADA sinyal scalping apa pun (pengecualian always-signal khusus scalping
// atas keputusan pemilik); panel jujur menunggu pembentukan struktur.
// Intraday H4>H1>M15 tidak diubah sama sekali.
export function closedRows(rows, tfMs) {
  const r = Array.isArray(rows) ? rows : [];
  if (r.length < 2) return r.slice();
  const last = r[r.length - 1];
  let t = Number(last && last.t) || 0;
  if (t > 0 && t < 1e12) t *= 1000;
  // Candle terakhir masih forming (atau timestamp tidak jelas) -> buang;
  // konfirmasi hanya dari candle yang sudah tertutup.
  if (!(t > 0) || t + tfMs > Date.now() + 5000) return r.slice(0, -1);
  return r.slice();
}
export function scalpStructEvent(rows, L = 2) {
  const r = (Array.isArray(rows) ? rows : []).filter(c => c && [c.o, c.h, c.l, c.c].every(v => Number.isFinite(Number(v))));
  if (r.length < L * 2 + 4) return null;
  let lastH = null, lastL = null, trend = 0, ev = null;
  for (let i = L * 2; i < r.length; i++) {
    const ci = i - L, c = r[ci];
    let isH = true, isL = true;
    for (let j = 1; j <= L; j++) {
      const nb = r[ci - j], na = r[ci + j];
      if (!nb || !na) { isH = false; isL = false; break; }
      if (c.h <= nb.h || c.h <= na.h) isH = false;
      if (c.l >= nb.l || c.l >= na.l) isL = false;
    }
    if (isH) lastH = c.h;
    if (isL) lastL = c.l;
    const cur = r[i];
    if (lastH != null && cur.c > lastH) { ev = { type: trend === -1 ? 'CHoCH' : 'BOS', dir: 1, level: lastH, at: Number(cur.t) || null, idx: i, barsAgo: (r.length - 1) - i }; trend = 1; lastH = null; }
    else if (lastL != null && cur.c < lastL) { ev = { type: trend === 1 ? 'CHoCH' : 'BOS', dir: -1, level: lastL, at: Number(cur.t) || null, idx: i, barsAgo: (r.length - 1) - i }; trend = -1; lastL = null; }
  }
  return ev;
}
export function scalpConfirm(dir, trigClosed, atrM1, pip) {
  const out = { confirmed: false, kind: null, label: 'belum ada konfirmasi candle M1 tertutup', close: null, extreme: null, sweepLevel: null };
  if (!dir || !Array.isArray(trigClosed) || trigClosed.length < 14) return out;
  const last = trigClosed[trigClosed.length - 1], prev = trigClosed[trigClosed.length - 2];
  const body = Math.abs(last.c - last.o), range = Math.max(last.h - last.l, pip);
  const tol = pip * 0.5;
  const prior = trigClosed.slice(-13, -1);
  const swingHi = Math.max(...prior.map(c => c.h)), swingLo = Math.min(...prior.map(c => c.l));
  const sweepReclaim = dir > 0
    ? (last.l < swingLo && last.c > swingLo && last.c > last.o)
    : (last.h > swingHi && last.c < swingHi && last.c < last.o);
  const engulfing = dir > 0
    ? (prev.c < prev.o && last.c > last.o && last.o <= prev.c + tol && last.c >= prev.o - tol && body >= 0.3 * atrM1)
    : (prev.c > prev.o && last.c < last.o && last.o >= prev.c - tol && last.c <= prev.o + tol && body >= 0.3 * atrM1);
  const wick = dir > 0 ? Math.min(last.o, last.c) - last.l : last.h - Math.max(last.o, last.c);
  const pin = (dir > 0 ? last.c > last.o : last.c < last.o) && wick > body * 1.5 && wick >= range * 0.45;
  const trio = trigClosed.slice(-3);
  const pat = trio.map(c => c.c > c.o ? 'G' : c.c < c.o ? 'R' : 'D').join('');
  const three = ((dir > 0 && pat === 'RGG') || (dir < 0 && pat === 'GRR'))
    && trio.every(c => Math.abs(c.c - c.o) >= 0.15 * atrM1);
  if (sweepReclaim) { out.kind = 'SWEEP_RECLAIM'; out.label = 'sweep+reclaim candle M1 tertutup'; out.sweepLevel = dir > 0 ? swingLo : swingHi; }
  else if (engulfing) { out.kind = 'ENGULFING'; out.label = 'engulfing candle M1 tertutup'; }
  else if (pin) { out.kind = 'PIN'; out.label = 'pin rejection candle M1 tertutup'; }
  else if (three) { out.kind = 'THREE_CANDLE'; out.label = 'three-candle M1 tertutup (' + pat + ')'; }
  out.confirmed = !!out.kind;
  out.close = last.c;
  out.extreme = dir > 0
    ? Math.min(last.l, prev.l, out.sweepLevel != null ? out.sweepLevel : Infinity)
    : Math.max(last.h, prev.h, out.sweepLevel != null ? out.sweepLevel : -Infinity);
  return out;
}

// v325 klasifikasi skenario scalping (keputusan pemilik 2026-12-31).
// Prioritas WAJIB: DROP/RALLY > REVERSAL > REJECTION > KOREKSI >
// RETRACEMENT > KONTINUITAS. dir=arah sinyal, struktur M5 tertutup,
// bias M15, trigger M1 tertutup. Intraday tidak memakai ini (null).
export function classifyScalpScenario({ dir, bias, struct, structEvent, structClosed, trigClosed, price, atrM5, atrM1 }) {
  const rows = cleanCandles(structClosed);
  const trig = cleanCandles(trigClosed);
  const atr = Number(atrM5) || 0;
  const atr1 = Number(atrM1) || 0;
  const labels = { DROP: 'Drop', RALLY: 'Rally', REVERSAL: 'Reversal', REJECTION: 'Rejection', KOREKSI: 'Koreksi', RETRACEMENT: 'Retracement', KONTINUITAS: 'Kontinuitas' };
  const last6 = rows.slice(-6);
  const leg = rows.slice(-30);
  const extreme = leg.length ? (dir > 0 ? Math.max(...leg.map(c => c.h)) : Math.min(...leg.map(c => c.l))) : price;
  const distAtr = atr > 0 ? (dir > 0 ? extreme - price : price - extreme) / atr : 0;
  let scenario;
  // DROP (SELL) / RALLY (BUY): displacement searah body>=1,2xATR M5 dalam
  // 6 candle M5 terakhir, atau harga bergerak searah >=2xATR M5 dalam 6
  // candle M5 (open candle pertama jendela -> close terakhir).
  const impulse = atr > 0 && last6.length === 6 && (last6.some(c => dir * (c.c - c.o) >= 1.2 * atr)
    || dir * (last6[last6.length - 1].c - last6[0].o) >= 2 * atr);
  // REJECTION: pin wick M1 tertutup dalam 3 candle terakhir menyapu
  // extreme 10 M1 sebelumnya, wick penolakan >=0,5xATR M1 dan >=2x body,
  // close kembali di 40% range searah dir (BUY: wick bawah, close atas).
  const rejection = atr1 > 0 && trig.length >= 13 && trig.slice(-3).some((c, k, arr) => {
    const idx = trig.length - arr.length + k;
    const prior = trig.slice(idx - 10, idx);
    const range = c.h - c.l, body = Math.abs(c.c - c.o);
    const wick = dir > 0 ? Math.min(c.o, c.c) - c.l : c.h - Math.max(c.o, c.c);
    const swept = dir > 0 ? c.l <= Math.min(...prior.map(x => x.l)) : c.h >= Math.max(...prior.map(x => x.h));
    const closePos = range > 0 ? (dir > 0 ? (c.c - c.l) / range : (c.h - c.c) / range) : 0;
    return swept && range > 0 && wick >= 0.5 * atr1 && wick >= 2 * body && closePos >= 0.6;
  });
  if (impulse) scenario = dir < 0 ? 'DROP' : 'RALLY';
  // REVERSAL: event struktur M5 segar CHoCH searah dir (<=12 candle,
  // definisi segar yang sama dengan gerbang struktur scalping).
  else if (structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === dir && Number(structEvent.barsAgo) <= 12) scenario = 'REVERSAL';
  else if (rejection) scenario = 'REJECTION';
  // KOREKSI: pullback dalam >=1,5xATR dari extreme searah leg M5
  // terakhir (30 candle M5), atau dir melawan bias M15 tanpa CHoCH segar.
  else if (distAtr >= 1.5 || (bias && bias !== dir)) scenario = 'KOREKSI';
  // RETRACEMENT: searah bias M15, pullback dangkal 0,5<=jarak<1,5xATR.
  else if (bias === dir && distAtr >= 0.5 && distAtr < 1.5) scenario = 'RETRACEMENT';
  // KONTINUITAS: selain di atas (BOS M5 searah dir+bias, harga dekat
  // extreme searah jarak <0,5xATR, leg lanjutan).
  else scenario = 'KONTINUITAS';
  return { scenario, scenarioLabel: 'Skenario: ' + labels[scenario],
    scenarioDistAtr: Math.round(distAtr * 100) / 100 };
}

export function evaluateScalpEaLtf({ symbol = 'XAUUSD', candles = {}, price, pip = 0.1 }) {
  const cfg = { ...BOT_CFG.scalping, ...((SL_LIMITS[symbol] || {}).scalping || {}) };
  const biasRows = cleanCandles(candles.m15);
  const structClosed = closedRows(cleanCandles(candles.m5), 300000);
  const trigClosed = closedRows(cleanCandles(candles.m1), 60000);
  if (!(price > 0) || biasRows.length < 30 || structClosed.length < 30 || trigClosed.length < 30) {
    return { ok: false, status: 'LOADING', style: 'Scalping', reason: 'Data candle M15/M5/M1 belum cukup, scanner memuat data.', area: null, momentum: null };
  }
  const bias = trendOf(biasRows);
  const struct = trendOf(structClosed);
  const ev = scalpStructEvent(structClosed);
  const atrM5 = atr(structClosed) || pip * 15;
  const atrM1 = atr(trigClosed) || atrM5 / 3 || pip * 5;
  const chochDir = ev && ev.type === 'CHoCH' && ev.barsAgo <= 12 ? ev.dir : 0;
  const dir = chochDir || bias || struct || 0;
  const dispM5 = dir ? structClosed.slice(-6).some(c => {
    const b = (c.c - c.o) * dir, rg = c.h - c.l;
    return rg > 0 && b >= 0.8 * atrM5 && Math.abs(c.c - c.o) / rg >= 0.55;
  }) : false;
  const evFresh = !!(dir && ev && ev.dir === dir && ev.barsAgo <= 12);
  const structFormed = !!(dir && (evFresh || (struct === dir && dispM5)));
  const confirmation = scalpConfirm(dir, trigClosed, atrM1, pip);
  // v323 backtest: hanya sweep+reclaim mengonfirmasi (formula-v323.md).
  if (confirmation.kind !== 'SWEEP_RECLAIM') confirmation.confirmed = false;
  const momentum = dir ? momentumNow(trigClosed, dir) : { strong: false, displacement: false, bos: false, bodyAtr: 0, bodyRatio: 0, missing: ['arah struktur belum jelas'] };
  const ltfBase = { formed: false, biasDir: bias, structDir: struct, structEvent: ev, displacementM5: dispM5, confirmation, atrM1, atrM5 };
  const waitStructure = (missing) => ({
    ok: false, status: 'WAIT_STRUCTURE', style: 'Scalping', area: null, momentum,
    biasDir: bias, structDir: struct, structEvent: ev, biasTf: 'M15', structTf: 'M5', triggerTf: 'M1', tfHierarchy: 'M15>M5>M1',
    ltf: { ...ltfBase, missing },
    nowCheck: { checked: true, order: 'NOW→LIMIT', valid: false, signal: null,
      label: 'Cek NOW dulu: BUY/SELL NOW tidak valid (struktur LTF belum terbentuk) → tidak ada LIMIT, menunggu pembentukan struktur.',
      buy: { valid: false, missing }, sell: { valid: false, missing } },
    reason: 'Menunggu pembentukan struktur LTF scalping (M15>M5>M1): ' + missing.join('; ')
      + '. Tidak ada sinyal scalping sampai struktur M5 + konfirmasi candle M1 tertutup terbentuk.',
  });
  const missing = [];
  if (!dir) missing.push('bias M15 dan struktur M5 belum jelas arahnya');
  else if (!structFormed) missing.push('struktur M5 belum terbentuk searah ' + (dir > 0 ? 'BUY' : 'SELL') + ' (BOS/CHoCH segar atau displacement M5 belum ada' + (struct && struct !== dir ? ', struktur M5 masih melawan' : '') + ')');
  if (dir && structFormed && !confirmation.confirmed) missing.push('konfirmasi candle M1 tertutup belum terbentuk (sweep+reclaim searah ' + (dir > 0 ? 'BUY' : 'SELL') + ')');
  if (missing.length) return waitStructure(missing);

  const signal = dir > 0 ? 'BUY' : 'SELL';
  const confClose = confirmation.close;
  // Limit pantulan dekat harga: sedikit berlawanan arah dari close
  // konfirmasi (sell close 4016.58, ATR M1 ~1.2 -> limit ~4017.00).
  // v323 backtest formula final (Dukascopy XAUUSD M1 Sep-Des 2026, expectancy realistis masih negatif tipis, belum klaim profit): bounce 0.6x ATR M1,
  // min 3 pip, maks 0.6x ATR M5), buffer SL 0.15x ATR M1, min
  // 2 pip), batas min/max SL cfg.minSlPips/maxSlPips, geseran limit sesudah mantul 0.15x ATR M1, event M5 segar <=12, konfirmasi hanya sweep+reclaim, SL XAU scalping 20-35 pip.
  const bounce = Math.min(Math.max(0.6 * atrM1, 3 * pip), 0.6 * atrM5);
  let limitEntry = confClose - dir * bounce;
  const buffer = Math.max(0.15 * atrM1, 2 * pip);
  const extreme = confirmation.extreme;
  const pastAtr = atrM5 > 0 ? dir * (price - limitEntry) / atrM5 : 0;
  if (pastAtr > BOT_CFG.now.maxExtendedAtr) {
    return waitStructure(['harga sudah lanjut ' + pastAtr.toFixed(2) + 'x ATR M5 melewati limit pantulan tanpa mantul (extended, tidak dikejar); menunggu struktur LTF baru']);
  }
  const rangeRef = structClosed.slice(-60);
  const rangeHi = Math.max(...rangeRef.map(c => c.h)), rangeLo = Math.min(...rangeRef.map(c => c.l));
  const pos = rangeHi > rangeLo ? (price - rangeLo) / (rangeHi - rangeLo) : 0.5;
  let score = 0; const reasons = [];
  if (bias === dir) { score += 20; reasons.push('bias M15 searah'); }
  else if (chochDir === dir) { score += 10; reasons.push('CHoCH M5 melawan bias M15 (reversal struktur)'); }
  if (evFresh) { score += 25; reasons.push(ev.type + ' M5 segar (' + ev.barsAgo + ' candle lalu)'); }
  if (dispM5) { score += 15; reasons.push('displacement M5'); }
  score += 25; reasons.push(confirmation.label);
  if ((dir > 0 && pos < 0.4) || (dir < 0 && pos > 0.6)) { score += 10; reasons.push(dir > 0 ? 'di area discount M5' : 'di area premium M5'); }
  score = Math.min(92, score);
  const candidate = score < BOT_CFG.minZoneScore;
  const scen = classifyScalpScenario({ dir, bias, struct, structEvent: ev, structClosed, trigClosed, price, atrM5, atrM1 });
  reasons.push(scen.scenarioLabel);
  const setupLabel = 'EA Struktur LTF Terkonfirmasi';
  const areaKind = dir > 0 ? 'MICRO-DEMAND' : 'MICRO-SUPPLY';
  const mkArea = (entry) => ({
    kind: areaKind, lo: Math.min(entry, extreme), hi: Math.max(entry, extreme), score,
    label: areaKind + ' M5/M1 Scalping EA skor ' + score, reasons, candidate, setupLabel,
    distPips: Math.round(Math.abs(price - entry) / pip * 10) / 10,
    distAtr: Math.round(Math.abs(price - entry) / atrM5 * 100) / 100, maxDistAtr: 1,
  });
  const common = {
    ok: true, status: 'SIGNAL', style: 'Scalping', candidate, setupLabel, price,
    atrStruct: atrM5, maxDistAtr: 1, biasDir: bias, structDir: struct, structEvent: ev,
    biasTf: 'M15', structTf: 'M5', triggerTf: 'M1', tfHierarchy: 'M15>M5>M1', score,
    signal, scenario: scen.scenario, scenarioLabel: scen.scenarioLabel, scenarioDistAtr: scen.scenarioDistAtr, expireMs: 15 * 60000,
    ltf: { ...ltfBase, formed: true, missing: [] },
    trigger28: { confirmed: true, label: confirmation.label },
    conviction: candidate ? Math.min(69, score) : Math.min(92, score),
  };
  // NOW hanya displacement kuat: momentum M1 displacement+BOS, displacement
  // M5, dan harga sudah melewati limit pantulan >0.75x ATR M5 sehingga
  // limit tidak realistis lagi (tetapi belum extended >2.5x, dicek di atas).
  if (pastAtr > BOT_CFG.now.limitDistAtr && momentum.strong && dispM5) {
    let sl = extreme - dir * buffer;
    let risk = Math.abs(price - sl);
    if (risk < cfg.minSlPips * pip) { sl = price - dir * cfg.minSlPips * pip; risk = cfg.minSlPips * pip; }
    const liqRoom = dir * ((dir > 0 ? rangeHi : rangeLo) - price);
    if (risk > cfg.maxSlPips * pip) return waitStructure(['displacement kuat tetapi SL ' + signal + ' NOW ' + Math.round(risk / pip) + ' pip melewati batas scalping ' + cfg.maxSlPips + ' pip; menunggu struktur baru']);
    if (liqRoom > 0 && liqRoom < risk) return waitStructure(['displacement kuat tetapi ruang ke likuiditas lawan < 1R; menunggu struktur baru']);
    const nowCheck = { checked: true, order: 'NOW→LIMIT', valid: true, signal,
      label: 'Cek NOW dulu: ' + signal + ' NOW valid (displacement kuat M5+M1, harga sudah ' + pastAtr.toFixed(2) + 'x ATR M5 melewati limit pantulan) → eksekusi NOW.',
      buy: { valid: dir > 0, missing: dir > 0 ? [] : ['arah struktur SELL'] },
      sell: { valid: dir < 0, missing: dir < 0 ? [] : ['arah struktur BUY'] } };
    return { ...common, execution: 'NOW', orderType: 'MARKET', entry: price, sl,
      tp1: price + dir * risk, tp2: price + dir * risk * 1.5, tp3: price + dir * risk * 2,
      area: mkArea(price), momentum, nowCheck,
      reason: nowCheck.label + ' Struktur LTF terbentuk: ' + reasons.join(', ') + '. SL di balik swing/sweep + buffer ATR M1, TP RR 1:1/1:1.5/1:2.' };
  }
  // LIMIT pantulan: entry harus di sisi pantulan harga live. Bila harga
  // sudah mantul melewati limit awal tetapi belum menembus extreme/SL,
  // limit digeser sedikit di depan harga live (tetap dekat, bukan area jauh).
  // v323 gerbang extreme diperbaiki arahnya: harga BARU mantul melewati
  // limit awal bila dir*(price-limitEntry) <= 0 (BUY turun ke/bawah limit,
  // SELL naik ke/atas limit). Syarat lama >= 0 benar justru SEBELUM harga
  // mantul (masih di sisi arah), sehingga cabang ini hampir selalu masuk
  // dan menuduh extreme tembus. Extreme benar-benar tembus bila
  // dir*(price-extreme) <= 0. v323 backtest formula final (Dukascopy XAUUSD M1 Sep-Des 2026, expectancy realistis masih negatif tipis, belum klaim profit): geseran limit di bawah
  // (0.15x ATR M1, min 1 pip) ikut parameter bounce/SL final.
  if (dir * (price - limitEntry) <= 0) {
    if (dir * (price - extreme) <= 0) return waitStructure(['harga sudah menembus extreme struktur ' + signal + '; struktur batal, menunggu pembentukan struktur LTF baru']);
    limitEntry = price - dir * Math.max(pip, 0.15 * atrM1);
  }
  let sl = extreme - dir * buffer;
  let risk = Math.abs(limitEntry - sl);
  if (risk < cfg.minSlPips * pip) { sl = limitEntry - dir * cfg.minSlPips * pip; risk = cfg.minSlPips * pip; }
  if (risk > cfg.maxSlPips * pip) {
    return waitStructure(['swing/sweep struktur terlalu lebar, risiko LIMIT ' + Math.round(risk / pip) + ' pip melewati batas scalping ' + cfg.maxSlPips + ' pip; menunggu struktur LTF yang lebih rapat']);
  }
  const nowMissing = momentum.strong
    ? ['displacement ada tetapi harga belum melewati limit pantulan, LIMIT pantulan lebih realistis']
    : (momentum.missing && momentum.missing.length ? momentum.missing : ['displacement belum kuat']);
  const nowCheck = { checked: true, order: 'NOW→LIMIT', valid: false, signal: null,
    label: 'Cek NOW dulu: ' + signal + ' NOW tidak valid (' + nowMissing.join('; ') + ') → LIMIT pantulan dekat harga di tepi ' + areaKind.toLowerCase() + '.',
    buy: { valid: false, missing: dir > 0 ? nowMissing : ['arah struktur SELL'] },
    sell: { valid: false, missing: dir < 0 ? nowMissing : ['arah struktur BUY'] } };
  return { ...common, execution: 'LIMIT', orderType: 'LIMIT', entry: limitEntry, sl,
    tp1: limitEntry + dir * risk, tp2: limitEntry + dir * risk * 1.5, tp3: limitEntry + dir * risk * 2,
    area: mkArea(limitEntry), momentum, nowCheck,
    reason: nowCheck.label + ' Struktur LTF terbentuk: ' + reasons.join(', ')
      + '. Konfirmasi close ' + confClose + ' -> limit pantulan ' + Math.round(limitEntry * 100) / 100
      + ' (sedikit mantul, bukan ' + signal + ' NOW), SL di balik swing/sweep + buffer ATR M1, TP RR 1:1/1:1.5/1:2. '
      + 'Batal bila harga lanjut tanpa mantul melewati batas atau limit tidak tersentuh 15 menit.' };
}

export function evaluateBot({ style = 'Scalping', symbol = 'XAUUSD', candles = {}, price, pip = 0.1, newsBlock = false }) {
  if (style !== 'Intraday') return evaluateScalpEaLtf({ symbol, candles, price, pip });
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
    return { ok: true, status: 'SIGNAL', style, candidate: false, setupLabel: 'Area Kuat', price, atrStruct: a, maxDistAtr, biasDir: bias, structDir: struct, structEvent, score: validNow.score, scenario: null, scenarioLabel: null,
      signal: validNow.signal, execution: 'NOW', orderType: 'MARKET', entry: validNow.entry, sl: validNow.sl,
      tp1: validNow.entry + d * validNow.risk, tp2: validNow.entry + d * validNow.risk * 1.5, tp3: validNow.entry + d * validNow.risk * 2,
      conviction: Math.min(92, validNow.score), area: areaN, momentum: validNow.momentum, nowCheck,
      reason: nowLabel + ' Entry harga sekarang, SL di balik impulse terakhir, TP RR 1:1/1:1.5/1:2.' };
  }
  const { entry, sl, risk } = lp;
  const why = candidate
    ? `Kandidat Pantulan Terdekat (bukan area kuat): zona ${areaInfo.label} skor ${best.score}/100 (< ${BOT_CFG.minZoneScore}), jarak entry ${areaInfo.distPips} pip (${areaInfo.distAtr}x ATR, batas ${maxDistAtr}x ATR). ${best.reasons.join(', ')}.`
    : `LIMIT di area kuat ${areaInfo.label}: ${best.reasons.join(', ')}.`;
  return { ok: true, status: 'SIGNAL', style, candidate, setupLabel, price, atrStruct: a, maxDistAtr, biasDir: bias, structDir: struct, structEvent, score: best.score, scenario: null, scenarioLabel: null,
    signal: dir > 0 ? 'BUY' : 'SELL', execution: 'LIMIT', orderType: 'LIMIT', entry, sl,
    tp1: entry + dir * risk, tp2: entry + dir * risk * 1.5, tp3: entry + dir * risk * 2,
    conviction, area: areaInfo, momentum, nowCheck,
    reason: nowLabel + ' ' + why + ' Entry LIMIT di zona, SL di luar zona + buffer ATR, TP RR 1:1/1:1.5/1:2.' };
}

// Guard khusus bot: sinyal tidak valid DITOLAK (LOADING), tidak pernah
// diubah menjadi BUY seperti guard manual lama. Kandidat pantulan berlabel
// jujur boleh conviction di bawah ambang area kuat.
export function guardBotSignal(sig) {
  if (!sig || sig.status !== 'SIGNAL') return { ok: false, status: (sig && sig.status) || 'LOADING', reason: (sig && sig.reason) || 'Belum ada sinyal bot yang valid.', area: (sig && sig.area) || null, momentum: (sig && sig.momentum) || null, ltf: (sig && sig.ltf) || null };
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
