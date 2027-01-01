// bot-core.js — inti bot ALUSignalZ (tab Bot saja)
// v327: scalping dua strategi base final limit + reaksi MSS5 (v326 base final RBD/DBD/DBR (backtest
// base-iterate), tidak ada zona base valid = tidak ada sinyal scalping.
// Intraday tetap prinsip v293: WAIT dihapus, area kuat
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
  scalping: { biasTf: 'm15', zoneTf: 'm5', structTf: 'm5', triggerTf: 'm1', maxSlPips: 60, minSlPips: 25, maxDistAtr: 2 },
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
  // v335 audit bentrok NOW tidak terbit: MSS5/Internal MSS sudah
  // terkonfirmasi evaluator (close M1 tembus swing + body), tetapi
  // gerbang lama menuntut structDir/bias searah + momentum strong,
  // sehingga SELL/BUY NOW melawan bias/CHoCH internal ditelan pending
  // lama (kandidat-lama/gap) dan entry/SL/TP tidak pernah terbit.
  const mssConfirmed = setup.execution === 'NOW' && (['BASE_MSS5','INTERNAL_MSS'].includes(setup.strategy) || (setup.nowCheck && setup.nowCheck.valid));
  const nowConfirmed = setup.execution === 'NOW' && (mssConfirmed || ((structConfirm || biasAligned) && (!setup.momentum || setup.momentum.strong !== false)));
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

// v333 filter dinding HTF (case pemilik 2026-12-31 12:27-12:35 WIB):
// bot terlalu fokus pola (base scalping / kandidat pantulan intraday)
// sampai lupa area OB sell/supply (dan simetris OB buy/demand) HTF di
// depan TP. Semua jenis area HTF berlaku: OB, FVG, dan Supply/Demand
// swing. Dinding kuat = skor >=45, fresh/tersentuh maks 1x, ada
// displacement atau OB (supply/demand swing: sentuhan ekstrem >=2x).
// Sentuh area HTF = mode watch struktur LTF: entry hanya sesudah MSS
// atau Base LTF terkonfirmasi searah reaksi HTF (sentuh supply -> cari
// SELL, sentuh demand -> cari BUY), bukan pola melawan HTF.
export function htfWallInfo(sources, dir, price, atrStruct, pip) {
  const opp = -dir, walls = [];
  for (const src of (sources || [])) {
    const rows = cleanCandles(src && src.rows);
    if (rows.length < 30) continue;
    const look = rows.slice(-60);
    const rangeHi = Math.max(...look.map(c => c.h)), rangeLo = Math.min(...look.map(c => c.l));
    const aTf = atr(rows) || atrStruct || pip * 15;
    const areas = findStrongAreas(rows, opp, opp > 0 ? 1e12 : -1e12)
      .map(z => ({ ...z, score: scoreArea(z, { dir: opp, price, rangeHi, rangeLo, biasAligned: false, sweep: false }).score }));
    // Supply/Demand swing HTF: ekstrem range 60 candle yang disentuh >=2x.
    const w = Math.max(0.5 * aTf, 3 * pip);
    if (opp < 0) {
      const touches = look.filter(c => c.h >= rangeHi - 0.25 * aTf).length;
      if (touches >= 2) areas.push({ kind: 'SUPPLY', lo: rangeHi - w, hi: rangeHi, touches, fresh: false, displacement: false, score: 55 });
    } else {
      const touches = look.filter(c => c.l <= rangeLo + 0.25 * aTf).length;
      if (touches >= 2) areas.push({ kind: 'DEMAND', lo: rangeLo, hi: rangeLo + w, touches, fresh: false, displacement: false, score: 55 });
    }
    for (const z of areas) {
      const strong = z.score >= 45 && (z.fresh || z.touches <= 1 || z.kind === 'SUPPLY' || z.kind === 'DEMAND')
        && (z.displacement || z.kind === 'OB' || z.kind === 'SUPPLY' || z.kind === 'DEMAND');
      if (!strong) continue;
      const edge = dir > 0 ? z.lo : z.hi;
      const tol = 0.15 * (atrStruct || aTf);
      walls.push({ kind: z.kind, tf: src.tf, lo: z.lo, hi: z.hi, edge, score: z.score,
        fresh: !!z.fresh, touches: z.touches, roomFromPrice: dir * (edge - price),
        touch: price >= z.lo - tol && price <= z.hi + tol,
        label: (dir > 0 ? 'OB sell/supply HTF ' : 'OB buy/demand HTF ') + z.kind + ' ' + src.tf + ' '
          + Math.round(z.lo * 100) / 100 + '–' + Math.round(z.hi * 100) / 100 + ' skor ' + z.score + '/100' });
    }
  }
  walls.sort((x, y) => x.roomFromPrice - y.roomFromPrice);
  const nearest = walls.find(z => z.roomFromPrice > 0) || null;
  const touch = walls.filter(z => z.touch).sort((x, y) => y.score - x.score)[0] || null;
  return { walls, nearest, touch };
}
export function htfTouchInfo(sources, price, atrStruct, pip) {
  const supply = htfWallInfo(sources, 1, price, atrStruct, pip).touch;
  const demand = htfWallInfo(sources, -1, price, atrStruct, pip).touch;
  if (supply && (!demand || supply.score >= demand.score)) return { zone: supply, reactionDir: -1 };
  if (demand) return { zone: demand, reactionDir: 1 };
  return null;
}
export function htfWallCheck(info, dir, entry, risk, tpDist, pip) {
  const sum = w => w ? { kind: w.kind, tf: w.tf, lo: w.lo, hi: w.hi, edge: w.edge, score: w.score, label: w.label } : null;
  if (info && info.touch) return { blocked: true, kind: 'HTF-TOUCH', wall: sum(info.touch), roomR: 0,
    label: 'harga sentuh ' + info.touch.label + ': mode watch struktur LTF, entry hanya sesudah MSS/Base LTF searah reaksi HTF (' + (dir > 0 ? 'SELL' : 'BUY') + '), pola ' + (dir > 0 ? 'BUY' : 'SELL') + ' melawan HTF ditolak' };
  const w = info && info.nearest;
  if (w) {
    const room = dir * (w.edge - entry);
    if ((room > 0 && room < tpDist) || (entry >= w.lo && entry <= w.hi)) return { blocked: true, kind: 'HTF-WALL', wall: sum(w),
      roomR: Math.round(room / risk * 100) / 100,
      label: (dir > 0 ? 'BUY di bawah ' : 'SELL di atas ') + w.label + ', ruang entry ke dinding '
        + Math.max(0, Math.round(room / pip * 10) / 10) + ' pip (' + Math.round(room / risk * 100) / 100 + 'R) lebih kecil dari TP, TP menembus dinding HTF' };
    return { blocked: false, kind: null, wall: sum(w), roomR: Math.round(room / risk * 100) / 100,
      label: 'dinding HTF terdekat ' + w.label + ' ruang ' + Math.round(room / pip * 10) / 10 + ' pip, TP tidak menembus' };
  }
  return { blocked: false, kind: null, wall: null, roomR: null, label: 'tidak ada dinding OB/FVG/Supply/Demand HTF kuat di depan TP' };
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
export function scalpConfirm(dir, trigClosed, atrM1, pip, tfLabel = 'M1') { // v387 label TF trigger (BTC scalping M5, XAU M1)
  const out = { confirmed: false, kind: null, label: 'belum ada konfirmasi candle ' + tfLabel + ' tertutup', close: null, extreme: null, sweepLevel: null };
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
  if (sweepReclaim) { out.kind = 'SWEEP_RECLAIM'; out.label = 'sweep+reclaim candle ' + tfLabel + ' tertutup'; out.sweepLevel = dir > 0 ? swingLo : swingHi; }
  else if (engulfing) { out.kind = 'ENGULFING'; out.label = 'engulfing candle ' + tfLabel + ' tertutup'; }
  else if (pin) { out.kind = 'PIN'; out.label = 'pin rejection candle ' + tfLabel + ' tertutup'; }
  else if (three) { out.kind = 'THREE_CANDLE'; out.label = 'three-candle ' + tfLabel + ' tertutup (' + pat + ')'; }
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

// v326 konfigurasi base final (keputusan pemilik 2026-12-31 09:48 WIB),
// persis backtest base-iterate: deteksi candle M5 tertutup, leg masuk/keluar
// gerak bersih >=0,8xATR M5 + minimal satu candle kuat (body >=0,8xATR,
// body/range >=0,55), base 1-4 candle kecil (body <=0,5xATR, range
// <=1,1xATR, tinggi zona <=1,4xATR, gerak bersih base <=0,6xATR), leg
// keluar 1-2 candle close menembus proximal >=0,25xATR, leg masuk 1-3
// candle. Pola RBD/DBD/DBR, plus RBR hanya saat bias/momen bullish M15 (keputusan pemilik 2026-12-31 10:21 WIB; caveat backtest RBR lemah di sampel downtrend). Zona first-return, LIMIT
// saat harga dalam 2,0xATR M5 dari proximal, expire pending 60 menit,
// umur zona maks 24 jam, satu pending/aktif (dijaga server). Entry
// proximal, SL balik distal + buffer max(0,15xATR M1, 2 pip), risiko
// <25 atau >60 pip ditolak, TP 1,2R exit penuh: TP1=TP2=MAX TP=1,2R (v329; backtest awal 0,75R)
// (bukan runner 1,5R/2R yang tidak di-backtest). Tidak ada zona base
// valid = tidak ada sinyal scalping (WAIT_STRUCTURE jujur). Klasifikasi
// enam+rejection skenario v325 dipertahankan sebagai label. Intraday
// tidak memakai fungsi ini.
// v327 (keputusan pemilik 2026-12-31 10:19 WIB): DUA strategi scalping
// saja. (1) Base Final Limit di atas, persis backtest. (2) Reaksi MSS5
// pullback struktur: base yang sama jadi deteksi awal, sentuhan pertama
// proximal membuka watch 60 menit, entry MARKET hanya sesudah MSS M1
// tertutup (close menembus swing 5 candle M1 sebelumnya searah zona,
// body >=0,5xATR M1, close belum lari >1,0xATR M5 melewati proximal,
// distal belum tertembus), SL balik distal + buffer sama, risiko
// 25-60 pip, TP 1,2R. Arbitrase satu sinyal aktif pair+style: sinyal
// pertama yang valid menang (limit saat harga mendekat; MSS5 bila harga
// sudah masuk base tanpa sinyal aktif), satu zona satu sinyal (server
// menolak zona yang sudah pernah menerbitkan sinyal strategi apa pun).
// Backtest clone: limit 218 trade WR 67,4% net +1.061,1 pip; MSS5 watch
// 60m 92 trade WR 63,0% net +167,8 pip avg +1,82 (belum 100 trade,
// dipilih dari 45 varian sampel downtrend, bukan bukti profit).
// v329 (keputusan pemilik 2026-12-31 11:20 WIB): TP scalping 1,2R dan
// urutan limit/MSS5 diubah. Base terdeteksi = deteksi awal saja: LIMIT
// utama TIDAK terbit di awal, hanya saat harga masuk range entry-TP
// utama (antara proximal dan TP 1,2R). Sebelum masuk range (mis. base
// buy entry 4000, harga masih 4006 di atas TP), bot watch MSS5 struktur
// berjalan searah zona (simetris base buy maupun base sell): MSS5 M1
// terkonfirmasi duluan -> entry MSS5 market. Harga masuk range tanpa
// MSS5 -> LIMIT utama terbit dan watch MSS5 batal. MSS5 aktif yang
// harga-nya terlanjur masuk range utama dibatalkan berlabel CANCEL-MSS5
// di server dan diganti LIMIT utama pada scan yang sama. Sinyal hanya
// dari server, sama untuk semua user tanpa scanner lokal.
export function evaluateScalpEaLtf({ symbol = 'XAUUSD', candles = {}, price, pip = 0.1 }) {
  // v387 (keputusan pemilik 2027-01-01 16:08/16:15 WIB): BTCUSD scalping
  // bersih M15>M5 (bias M15, struktur+trigger M5 tertutup, tanpa M1);
  // XAUUSD tetap M15>M5>M1. Salinan lib ini dulu tertinggal dari worker.
  const isBtcScalp = String(symbol || '').toUpperCase() === 'BTCUSD';
  const trigTfLabel = isBtcScalp ? 'M5' : 'M1';
  const hierLabel = isBtcScalp ? 'M15>M5' : 'M15>M5>M1';
  const dynLabel = isBtcScalp ? 'M5' : 'M5/M1';
  const trigMs = isBtcScalp ? 300000 : 60000;
  const biasRows = cleanCandles(candles.m15);
  const structClosed = closedRows(cleanCandles(candles.m5), 300000);
  const trigClosed = isBtcScalp ? structClosed : closedRows(cleanCandles(candles.m1), 60000);
  if (!(price > 0) || biasRows.length < 30 || structClosed.length < 30 || trigClosed.length < 30) {
    return { ok: false, status: 'LOADING', style: 'Scalping', reason: 'Data candle ' + hierLabel + ' belum cukup, scanner memuat data.', area: null, momentum: null, triggerTf: trigTfLabel, tfHierarchy: hierLabel };
  }
  const bias = trendOf(biasRows);
  const struct = trendOf(structClosed);
  const ev = scalpStructEvent(structClosed);
  const atrM5 = atr(structClosed) || pip * 15;
  const atrM1 = isBtcScalp ? atrM5 : (botAlgoAtr(trigClosed) || atrM5 / 3 || pip * 5); // v387 ATR trigger BTC=M5
  const nowMs = Date.now();
  const htfSources = [{ tf: 'M15', rows: biasRows }, { tf: 'H1', rows: cleanCandles(candles.h1) }]; // v333 dinding HTF scalping M15+H1
  const wallCache = {}; const wallFor = d => wallCache[d] || (wallCache[d] = htfWallInfo(htfSources, d, price, atrM5, pip));
  const htfTouch = htfTouchInfo(htfSources, price, atrM5, pip);
  const tMs = c => { const t = Number(c && c.t) || 0; return t > 0 ? (t < 1e12 ? t * 1000 : t) : 0; };
  // ATR M5 pada saat zona lahir (Wilder 14, sama definisi backtest).
  const atrSeries = new Array(structClosed.length).fill(0);
  if (structClosed.length > 14) {
    const trAt = i => Math.max(structClosed[i].h - structClosed[i].l,
      Math.abs(structClosed[i].h - structClosed[i - 1].c), Math.abs(structClosed[i].l - structClosed[i - 1].c));
    let a = 0;
    for (let i = 1; i <= 14; i++) a += trAt(i);
    a /= 14; atrSeries[14] = a;
    for (let i = 15; i < structClosed.length; i++) { a = (a * 13 + trAt(i)) / 14; atrSeries[i] = a; }
  }
  const strongCandle = (c, dir, atr) => {
    const rg = c.h - c.l;
    return rg > 0 && dir * (c.c - c.o) >= 0.8 * atr && Math.abs(c.c - c.o) / rg >= 0.55;
  };
  const legInfo = (seg, atr) => {
    const net = seg[seg.length - 1].c - seg[0].o, dir = Math.sign(net);
    if (!dir || Math.abs(net) < 0.8 * atr) return null;
    if (!seg.some(c => strongCandle(c, dir, atr))) return null;
    return { dir, magAtr: Math.abs(net) / atr };
  };
  // Deteksi terbaik berakhir di structClosed[endIdx]; semua pola dideteksi
  // dulu (urutan dedupe baseStartT sama backtest); RBR disaring bias bullish di liveZones/watchZones.
  const detectAt = endIdx => {
    const atr = atrSeries[endIdx];
    if (!(atr > 0)) return null;
    const rows = structClosed.slice(Math.max(0, endIdx - 11), endIdx + 1), n = rows.length, found = [];
    for (let depLen = 1; depLen <= 2; depLen++)
    for (let baseLen = 1; baseLen <= 4; baseLen++)
    for (let legLen = 1; legLen <= 3; legLen++) {
      const depStart = n - depLen, baseStart = depStart - baseLen, legStart = baseStart - legLen;
      if (legStart < 0) continue;
      const leg = rows.slice(legStart, baseStart), base = rows.slice(baseStart, depStart), dep = rows.slice(depStart);
      const li = legInfo(leg, atr), lo = legInfo(dep, atr);
      if (!li || !lo) continue;
      if (!base.every(c => Math.abs(c.c - c.o) <= 0.5 * atr && c.h - c.l <= 1.1 * atr)) continue;
      const zoneHi = Math.max(...base.map(c => c.h)), zoneLo = Math.min(...base.map(c => c.l));
      if (zoneHi - zoneLo > 1.4 * atr) continue;
      if (Math.abs(base[base.length - 1].c - base[0].o) > 0.6 * atr) continue;
      const depClose = dep[dep.length - 1].c;
      if (lo.dir < 0 && depClose > zoneLo - 0.25 * atr) continue;
      if (lo.dir > 0 && depClose < zoneHi + 0.25 * atr) continue;
      const pattern = li.dir > 0 ? (lo.dir < 0 ? 'RBD' : 'RBR') : (lo.dir < 0 ? 'DBD' : 'DBR');
      found.push({ pattern, dir: lo.dir, zoneHi, zoneLo,
        baseStartT: tMs(base[0]) || (endIdx - depLen - baseLen),
        bornAt: (tMs(dep[dep.length - 1]) || nowMs) + 300000,
        depEndIdx: endIdx, baseLen, legLen, depLen,
        legInAtr: Math.round(li.magAtr * 100) / 100, legOutAtr: Math.round(lo.magAtr * 100) / 100,
        zoneHeightAtr: Math.round((zoneHi - zoneLo) / atr * 100) / 100,
        zoneHeightPips: Math.round((zoneHi - zoneLo) / pip * 10) / 10,
        score: lo.magAtr + li.magAtr - (zoneHi - zoneLo) / atr });
    }
    if (!found.length) return null;
    found.sort((x, y) => y.score - x.score);
    return found[0];
  };
  const seenBase = new Set(), zones = [];
  for (let e = 20; e < structClosed.length; e++) {
    const z = detectAt(e);
    if (z && !seenBase.has(z.baseStartT)) { seenBase.add(z.baseStartT); zones.push(z); }
  }
  // First-return + umur maks 24 jam: zona gugur bila sesudah leg keluar
  // harga sudah menyentuh proximal (candle M5 tertutup berikutnya atau
  // candle M1 tertutup sejak zona lahir), atau ada gap >2 jam sesudahnya.
  const liveZones = zones.filter(z => {
    if (!['RBD', 'DBD', 'DBR'].includes(z.pattern) && !(z.pattern === 'RBR' && bias > 0)) return false; // v327 RBR hanya bias/momen bullish M15
    if (nowMs - z.bornAt > 24 * 3600000) return false;
    const proximal = z.dir < 0 ? z.zoneLo : z.zoneHi;
    for (let i = z.depEndIdx + 1; i < structClosed.length; i++) {
      const c = structClosed[i], p = structClosed[i - 1];
      if (tMs(c) && tMs(p) && tMs(c) - tMs(p) > 2 * 3600000) return false;
      if (z.dir < 0 ? c.h >= proximal : c.l <= proximal) return false;
    }
    for (const c of trigClosed) {
      if (tMs(c) && tMs(c) + trigMs <= z.bornAt) continue;
      if (z.dir < 0 ? c.h >= proximal : c.l <= proximal) return false;
    }
    return true;
  });
  // v327 watch reaksi MSS5: zona first-return yang sudah tersentuh
  // proximal (keluar dari liveZones) tetapi distal belum tertembus.
  const watchZones = [];
  for (const z of zones) {
    if (!['RBD', 'DBD', 'DBR'].includes(z.pattern) && !(z.pattern === 'RBR' && bias > 0)) continue; // v327 RBR hanya bullish
    if (nowMs - z.bornAt > 24 * 3600000) continue;
    const proximal = z.dir < 0 ? z.zoneLo : z.zoneHi;
    const distal = z.dir < 0 ? z.zoneHi : z.zoneLo;
    let touchIdx = -1, invalid = false;
    for (let i = 0; i < trigClosed.length; i++) {
      const c = trigClosed[i];
      if (tMs(c) && tMs(c) + trigMs <= z.bornAt) continue;
      if (z.dir < 0 ? c.h >= distal : c.l <= distal) { invalid = true; break; }
      if (z.dir < 0 ? c.h >= proximal : c.l <= proximal) { touchIdx = i; break; }
    }
    if (invalid || touchIdx < 0) continue;
    const touchAt = (tMs(trigClosed[touchIdx]) || nowMs) + 60000;
    if (nowMs - touchAt > 60 * 60000) continue; // watch MSS5 maks 60 menit
    let mss = null;
    for (let i = touchIdx; i < trigClosed.length; i++) {
      const c = trigClosed[i];
      if (z.dir < 0 ? c.h >= distal : c.l <= distal) break; // invalidasi distal
      if (i < 5) continue;
      const prior = trigClosed.slice(isBtcScalp ? i - 2 : i - 5, i);
      const swing = z.dir > 0 ? Math.max(...prior.map(x => x.h)) : Math.min(...prior.map(x => x.l));
      const body = z.dir * (c.c - c.o);
      if (z.dir * (c.c - swing) > 0 && body >= 0.5 * atrM1
        && z.dir * (c.c - proximal) <= 1.0 * atrM5) {
        mss = { idx: i, close: c.c, swing, at: (tMs(c) || nowMs) + 60000,
          bodyAtr: Math.round(body / atrM1 * 100) / 100 };
        break;
      }
    }
    watchZones.push({ z, proximal, distal, touchAt, mss });
  }
  watchZones.sort((x, y) => y.touchAt - x.touchAt); // v331 watch paling fresh dulu
  const momentumFor = dir => momentumNow(trigClosed, dir);
  const waitStructure = missing => ({
    ok: false, status: 'WAIT_STRUCTURE', style: 'Scalping', area: null,
    momentum: momentumFor(bias || struct || 1),
    biasDir: bias, structDir: struct, structEvent: ev, biasTf: 'M15', structTf: 'M5', triggerTf: trigTfLabel, tfHierarchy: hierLabel,
    basePattern: null, basePatternLabel: null, strategy: null, strategyLabel: null,
    ltf: { formed: false, biasDir: bias, structDir: struct, structEvent: ev, displacementM5: false,
      confirmation: null, atrM1, atrM5, missing, baseZones: liveZones.length, baseWatch: watchZones.length },
    nowCheck: { checked: true, order: 'NOW→LIMIT', valid: false, signal: null,
      label: 'Urutan v329: watch MSS5 struktur berjalan di luar range entry-TP utama; LIMIT utama hanya terbit saat harga masuk range entry-TP. Belum ada yang valid → tidak ada sinyal.',
      buy: { valid: false, missing }, sell: { valid: false, missing } },
    reason: 'Menunggu internal structure scalping dinamis (M15 struktur besar > ' + dynLabel + ' berjalan): ' + missing.join('; ')
      + '. LIMIT utama tidak terbit di awal: hanya saat harga masuk range entry-TP utama (' + (isBtcScalp ? 'TP RR 1:1' : 'TP hit n run maks 35 pip') + '); sebelum itu MSS5 struktur berjalan searah zona (buy/sell simetris) yang terkonfirmasi duluan jadi entry.',
  });
  const buffer = Math.max(0.15 * atrM1, 2 * pip);
  const TP_R = 1.0; // v337 hit n run: TP 1,0R maks 35 pip, SL invalidasi zona 12-40 pip (pemilik 2026-12-31 13:45 WIB: scalping tidak harus SL TP jauh, range sesuai invalidasi zona saja)
  const tpDistFor = risk => isBtcScalp ? TP_R * risk : Math.min(Math.max(TP_R * risk, 12 * pip), 35 * pip); // v388 (pemilik 2027-01-01 16:37 WIB): BTC scalping RR 1:1 persis, TP=1R tanpa cap 35 pip (cap lama membuat TP 0,94R saat risiko 37,2 pip di screenshot); XAU scalping hit n run tetap 1,0R dibatasi 12-35 pip // v341: dulu tpDistFor(risk) memanggil diri sendiri -> Maximum call stack tiap scan scalping berzona base
  // v329: tiap zona base first-return dihitung level utamanya dulu.
  // LIMIT hanya kandidat bila harga SUDAH masuk range entry-TP utama
  // (0 < jarak dari proximal <= 1,2R, simetris buy/sell); di luar range
  // zona hanya deteksi awal untuk watch MSS5, limit tidak muncul.
  // v331 (case pemilik 2026-12-31 11:48 WIB): signal base terlalu fokus
  // deep base jauh padahal ada zona base pantulan terdekat yang masih
  // fresh. Pemilihan zona kini skor jarak+kesegaran (makin kecil makin
  // diprioritaskan): jarak proximal dalam xATR M5 ditambah penalti umur
  // zona 0,15 per jam (maks 24 jam). Zona terdekat fresh mengalahkan
  // deep base jauh/tua; label alasan pemilihan ikut di sinyal.
  const zonePickScore = (dist, bornAt) => Math.abs(dist) / atrM5
    + Math.min(Math.max(0, nowMs - bornAt) / 3600000, 24) * 0.15;
  const zonePlans = liveZones.map(z => {
    const proximal = z.dir < 0 ? z.zoneLo : z.zoneHi;
    const distal = z.dir < 0 ? z.zoneHi : z.zoneLo;
    const sl = z.dir < 0 ? z.zoneHi + buffer : z.zoneLo - buffer;
    const risk = Math.abs(proximal - sl), riskPips = risk / pip;
    const tpMain = proximal + z.dir * tpDistFor(risk);
    const dist = z.dir * (price - proximal);
    const ageMin = Math.max(0, Math.round((nowMs - z.bornAt) / 60000));
    return { z, proximal, distal, sl, risk, riskPips, tpMain, dist, ageMin,
      pickScore: Math.round(zonePickScore(dist, z.bornAt) * 100) / 100,
      fresh: ageMin <= 120,
      // v332 (case pemilik 2026-12-31 12:00 WIB): LIMIT aktif wajib
      // harga dalam range entry-TP DAN jarak entry minimal 20 pip
      // saat terbit, agar user punya ruang menyiapkan order; lebih
      // dekat dari 20 pip belum terbit limit, watch MSS5 saja.
      distPips: Math.round(Math.abs(dist) / pip * 10) / 10,
      closeInRange: dist > 0 && dist < 20 * pip,
      inRange: dist >= 20 * pip && dist <= tpDistFor(risk) && z.dir * (price - sl) > 0,
      riskOk: riskPips >= 12 && riskPips <= 40 };
  });
  const cands = zonePlans.filter(x => x.inRange)
    .sort((x, y) => x.pickScore - y.pickScore || x.dist - y.dist); // v331 terdekat fresh dulu
  let chosen = null; const rejected = [];
  for (const x of cands) {
    if (!x.riskOk) {
      rejected.push('zona ' + x.z.pattern + ' risiko ' + Math.round(x.riskPips * 10) / 10 + ' pip di luar 12-40 pip ditolak');
      continue;
    }
    const wc = htfWallCheck(wallFor(x.z.dir), x.z.dir, x.proximal, x.risk, tpDistFor(x.risk), pip);
    if (wc.blocked) { rejected.push('zona ' + x.z.pattern + ' ditolak filter HTF: ' + wc.label); continue; }
    chosen = { ...x, entry: x.proximal, htfWall: wc };
    break;
  }
  let isMss = false;
  if (!chosen) {
    // v329 MSS5 duluan di luar range utama: base terdeteksi (buy entry
    // 4000 / sell entry simetris) tetapi harga masih di luar range
    // entry-TP utama. Bila struktur berjalan membentuk MSS5 M1 segar
    // searah zona (close menembus swing 5 candle, body >=0,5x ATR M1),
    // entry MSS5 market sekarang; LIMIT utama belum terbit. SL di balik
    // swing struktur berjalan, risiko tetap 12-40 pip, TP hit n run. Harga
    // yang sudah masuk range tidak sampai sini (LIMIT menang di atas,
    // watch MSS5 batal).
    const freshMss = dir => {
      for (let i = trigClosed.length - 1; i >= Math.max(5, trigClosed.length - 3); i--) {
        const c = trigClosed[i];
        const prior = trigClosed.slice(isBtcScalp ? i - 2 : i - 5, i);
        const swing = dir > 0 ? Math.max(...prior.map(x => x.h)) : Math.min(...prior.map(x => x.l));
        const body = dir * (c.c - c.o);
        if (dir * (c.c - swing) > 0 && body >= 0.5 * atrM1) {
          const opp = dir > 0 ? Math.min(...trigClosed.slice(isBtcScalp ? i - 2 : i - 5, i + 1).map(x => x.l))
                              : Math.max(...trigClosed.slice(isBtcScalp ? i - 2 : i - 5, i + 1).map(x => x.h));
          return { idx: i, close: c.c, swing, opp, at: (tMs(c) || nowMs) + 60000,
            bodyAtr: Math.round(body / atrM1 * 100) / 100 };
        }
      }
      return null;
    };
    const preRange = zonePlans.filter(x => x.riskOk && x.dist > tpDistFor(x.risk) && x.dist <= Math.max(2.0 * atrM5, tpDistFor(x.risk) + atrM5)) // v336 MSS5 HANYA jauh dari zona base (di luar range entry-TP); di dalam/dekat range (<20 pip dari entry) utamakan LIMIT base, MSS dilarang keluar
      .sort((x, y) => x.pickScore - y.pickScore || x.dist - y.dist); // v331 terdekat fresh dulu
    for (const x of preRange) {
      const mss = freshMss(x.z.dir);
      if (!mss) continue;
      const entry = price;
      const sl = x.z.dir > 0 ? mss.opp - buffer : mss.opp + buffer;
      const risk = Math.abs(entry - sl), riskPips = risk / pip;
      if (riskPips < 12 || riskPips > 40) {
        rejected.push('MSS5 struktur berjalan zona ' + x.z.pattern + ' risiko ' + Math.round(riskPips * 10) / 10 + ' pip di luar 12-40 pip ditolak');
        continue;
      }
      const wc = htfWallCheck(wallFor(x.z.dir), x.z.dir, entry, risk, tpDistFor(risk), pip);
      if (wc.blocked) { rejected.push('MSS5 zona ' + x.z.pattern + ' ditolak filter HTF: ' + wc.label); continue; }
      chosen = { ...x, entry, sl, risk, riskPips, touchAt: null, mss, preRange: true, htfWall: wc };
      isMss = true;
      break;
    }
  }
  if (!chosen) {
    // v327 strategi kedua: reaksi MSS5 sesudah harga masuk base. Hanya
    // MSS segar (candle M1 tertutup terakhir/2 terakhir) yang boleh
    // terbit market, agar sinyal basi tidak dikejar harga yang sudah lari.
    for (const w of watchZones) {
      if (!w.mss || trigClosed.length - 1 - w.mss.idx > 2) continue;
      const entry = price;
      const sl = w.z.dir < 0 ? w.z.zoneHi + buffer : w.z.zoneLo - buffer;
      const risk = Math.abs(entry - sl), riskPips = risk / pip;
      if (riskPips < 12 || riskPips > 40) {
        rejected.push('reaksi MSS5 zona ' + w.z.pattern + ' risiko ' + Math.round(riskPips * 10) / 10 + ' pip di luar 12-40 pip ditolak');
        continue;
      }
      if (w.z.dir * (entry - w.proximal) > 1.0 * atrM5) continue; // sudah extended
      const wc = htfWallCheck(wallFor(w.z.dir), w.z.dir, entry, risk, tpDistFor(risk), pip);
      if (wc.blocked) { rejected.push('reaksi MSS5 zona ' + w.z.pattern + ' ditolak filter HTF: ' + wc.label); continue; }
      chosen = { z: w.z, proximal: w.proximal, distal: w.distal, dist: 0,
        entry, sl, risk, riskPips, touchAt: w.touchAt, mss: w.mss, htfWall: wc };
      isMss = true;
      break;
    }
  }

  if (!chosen) {
    // v334 (keputusan pemilik 2026-12-31 12:52 WIB): area sinyal scalping
    // DINAMIS mengikuti internal structure M5/M1 yang sedang berjalan;
    // bias M15 hanya struktur besar, bukan gerbang zona base jauh/kaku.
    // Bila base final/MSS5 zona belum valid, bot membaca pergerakan
    // internal terdekat fresh: MSS internal M1, area OB/FVG M5 internal
    // (base/pantulan terdekat), atau kontinuitas BOS/CHoCH M5 +
    // konfirmasi M1. Melawan bias M15 hanya bila CHoCH M5 segar searah
    // internal atau reaksi HTF; filter dinding/sentuhan HTF v333 tetap.
    const internalDirs = [];
    const pushDir = d => { if (d && !internalDirs.includes(d)) internalDirs.push(d); };
    if (htfTouch) pushDir(htfTouch.reactionDir);
    if (ev && ev.barsAgo <= 18) pushDir(ev.dir);
    pushDir(struct);
    // Arah MSS M1 segar juga internal structure, walau M5 belum break.
    for (const d of [1, -1]) {
      const c = trigClosed[trigClosed.length - 1];
      if (c && trigClosed.length >= 6) {
        const prior = trigClosed.slice(-6, -1);
        const swing = d > 0 ? Math.max(...prior.map(x => x.h)) : Math.min(...prior.map(x => x.l));
        if (d * (c.c - swing) > 0 && d * (c.c - c.o) >= 0.5 * atrM1) pushDir(d);
      }
    }
    pushDir(bias);
    const internalCands = [];
    const mkInternal = (dir, kind, label, entry, slRaw, zoneLo, zoneHi, proximal, mss) => {
      let sl = slRaw;
      let risk = Math.abs(entry - sl);
      if (risk < 12 * pip) { sl = entry - dir * 12 * pip; risk = 12 * pip; } // v337 SL invalidasi terdekat, tidak dilebarkan paksa
      const riskPips = risk / pip;
      if (riskPips < 12 || riskPips > 40) { rejected.push(label + ' risiko ' + Math.round(riskPips * 10) / 10 + ' pip di luar 12-40 pip ditolak'); return; }
      if (dir * (price - sl) <= 0) return;
      // v344 anti-churn: LIMIT internal hanya terbit bila harga BENAR
      // di dalam range entry-TP (jarak entry >=20 pip dan belum
      // melewati TP, buffer 3 pip dari TP). Dulu area internal cukup
      // jarak <=2xATR sehingga harga yang sudah melewati TP tetap
      // menerbitkan limit yang sama, lalu OnTick menutupnya
      // RESCAN-KELUAR-RANGE, re-scan menerbitkannya lagi, berputar
      // terbit-tutup tiap menit (live 18:07-18:10 WIB 3x/3 menit).
      // Harga masuk range lagi -> setup hidup lagi, tanpa putaran.
      if (!mss) {
        const __distLim = dir * (price - entry);
        const __tpDistLim = tpDistFor(risk);
        const __tpBufLim = Math.min(3 * pip, Math.max(0, __tpDistLim - 20 * pip));
        if (__distLim < 20 * pip || __distLim > __tpDistLim - __tpBufLim) {
          rejected.push(label + ' harga di luar range entry-TP limit (jarak entry ' + Math.round(__distLim / pip * 10) / 10 + ' pip, range TP ' + Math.round(__tpDistLim / pip * 10) / 10 + ' pip) ditolak, menunggu masuk range lagi');
          return;
        }
      }
      const wc = htfWallCheck(wallFor(dir), dir, entry, risk, tpDistFor(risk), pip);
      if (wc.blocked) { rejected.push(label + ' ditolak filter HTF: ' + wc.label); return; }
      const dist = dir * (price - proximal);
      internalCands.push({ z: { pattern: 'INT', dir, zoneLo, zoneHi, baseStartT: nowMs, bornAt: nowMs,
          baseLen: 0, legInAtr: 0, legOutAtr: 0, zoneHeightAtr: Math.round((zoneHi - zoneLo) / atrM5 * 100) / 100 },
        proximal, distal: dir > 0 ? zoneLo : zoneHi, sl, risk, riskPips,
        tpMain: proximal + dir * tpDistFor(risk), dist, ageMin: 0,
        pickScore: Math.round(Math.abs(dist) / atrM5 * 100) / 100, fresh: true,
        entry, touchAt: null, mss: mss || null, htfWall: wc,
        internal: { kind, label } });
    };
    const nearBaseDir = d => zonePlans.some(x => x.z.dir === d && x.dist <= tpDistFor(x.risk)) || watchZones.some(w => w.z.dir === d); // v336 harga di dalam/dekat range base utama arah ini
    for (const dir of internalDirs) {
      if (htfTouch && dir !== htfTouch.reactionDir) continue;
      const baseNear = nearBaseDir(dir); // v336 MSS internal hanya bila jauh dari zona base; dekat base utamakan limit base
      const chochFresh = ev && ev.type === 'CHoCH' && ev.dir === dir && ev.barsAgo <= 18;
      if (bias && dir !== bias && !chochFresh && !(htfTouch && htfTouch.reactionDir === dir)) continue;
      // 1) MSS internal M1 segar (3 candle tertutup terakhir), hanya jauh dari base.
      for (let i = baseNear ? -1 : trigClosed.length - 1; i >= Math.max(5, trigClosed.length - 3); i--) {
        const c = trigClosed[i], prior = trigClosed.slice(isBtcScalp ? i - 2 : i - 5, i);
        const swing = dir > 0 ? Math.max(...prior.map(x => x.h)) : Math.min(...prior.map(x => x.l));
        const body = dir * (c.c - c.o);
        if (dir * (c.c - swing) > 0 && body >= 0.5 * atrM1) {
          const opp = dir > 0 ? Math.min(...trigClosed.slice(isBtcScalp ? i - 2 : i - 5, i + 1).map(x => x.l))
                              : Math.max(...trigClosed.slice(isBtcScalp ? i - 2 : i - 5, i + 1).map(x => x.h));
          mkInternal(dir, 'MSS', 'MSS internal ' + trigTfLabel, price,
            dir > 0 ? opp - buffer : opp + buffer,
            Math.min(opp, price), Math.max(opp, price), price,
            { idx: i, close: c.c, swing, at: (tMs(c) || nowMs) + 60000,
              bodyAtr: Math.round(body / atrM1 * 100) / 100 });
          break;
        }
      }
      // 2) Area OB/FVG M5 internal terdekat fresh (base/pantulan dinamis).
      const internalAligned = struct === dir || (ev && ev.dir === dir && ev.barsAgo <= 18) || (htfTouch && htfTouch.reactionDir === dir);
      const areas = internalAligned ? findStrongAreas(structClosed, dir, price)
        .filter(a => (a.kind === 'OB' || a.kind === 'FVG') && (a.displacement || a.kind === 'OB') && !a.mitigated && (a.fresh || a.touches <= 1))
        .map(a => { const proximal = dir > 0 ? a.hi : a.lo;
          return { ...a, proximal, dist: dir * (price - proximal) }; })
        .filter(a => a.dist >= 20 * pip && a.dist <= 2.0 * atrM5) // v336 limit area internal juga minimal 20 pip dari entry
        .sort((x, y) => x.dist - y.dist) : [];
      for (const a of areas.slice(0, 3)) {
        mkInternal(dir, 'BASE', 'area ' + a.kind + ' M5 internal terdekat fresh', a.proximal,
          dir > 0 ? a.lo - buffer : a.hi + buffer, a.lo, a.hi, a.proximal, null);
      }
      // 3) Kontinuitas: struktur M5 searah + konfirmasi M1 tertutup,
      // limit pantulan dekat harga mengikuti pergerakan internal.
      if (!baseNear && (struct === dir || (ev && ev.dir === dir && ev.barsAgo <= 18))) { // v336 kontinuitas NOW/limit dekat base dilarang, utamakan limit base
        const conf = scalpConfirm(dir, trigClosed, atrM1, pip, trigTfLabel);
        if (conf.confirmed) {
          const pull = Math.min(Math.max(0.35 * atrM1, 3 * pip), 0.6 * atrM5);
          const entry = conf.close - dir * pull;
          const dist = dir * (price - entry);
          if (dist >= 20 * pip && dist <= Math.max(1.0 * atrM5, 20 * pip)) { // v336 limit kontinuitas minimal 20 pip dari entry
            mkInternal(dir, 'KONTINUITAS', 'kontinuitas internal ' + conf.label, entry,
              dir > 0 ? conf.extreme - buffer : conf.extreme + buffer,
              Math.min(entry, conf.extreme), Math.max(entry, conf.extreme), entry, null);
          }
        }
      }
    }
    if (internalCands.length) {
      const prio = { MSS: 0, BASE: 1, KONTINUITAS: 2 };
      internalCands.sort((x, y) => prio[x.internal.kind] - prio[y.internal.kind]
        || Math.abs(x.dist) - Math.abs(y.dist));
      chosen = internalCands[0];
      isMss = chosen.internal.kind === 'MSS';
    }
  }

  if (!chosen) {
    const missing = [];
    if (!liveZones.length) missing.push('tidak ada zona base RBD/DBD/DBR/RBR first-return valid (umur maks 24 jam, RBR hanya bias bullish)');
    else if (!cands.length) {
      const nearPlan = zonePlans.slice().sort((x, y) => Math.abs(x.dist) - Math.abs(y.dist))[0];
      if (nearPlan) missing.push('base ' + nearPlan.z.pattern + ' ' + (nearPlan.z.dir > 0 ? 'BUY' : 'SELL')
        + ' terdeteksi entry utama ' + Math.round(nearPlan.proximal * 100) / 100
        + ' TP utama ' + Math.round(nearPlan.tpMain * 100) / 100
        + ', harga ' + Math.round(price * 100) / 100 + ' jarak entry ' + nearPlan.distPips + ' pip belum memenuhi syarat LIMIT aktif (dalam range entry-TP dan jarak entry minimal 20 pip): LIMIT belum terbit, re-scan area + watch MSS5 struktur berjalan searah zona');
    }
    for (const w of watchZones) {
      if (!w.mss) missing.push('zona ' + w.z.pattern + ' tersentuh, watch reaksi MSS5 sisa '
        + Math.max(0, Math.round((w.touchAt + 60 * 60000 - nowMs) / 60000)) + ' menit, MSS M1 belum terkonfirmasi');
    }
    if (htfTouch) missing.push('sentuh area HTF ' + htfTouch.zone.label + ': mode watch struktur LTF, fokus cari MSS/Base LTF searah reaksi HTF (' + (htfTouch.reactionDir > 0 ? 'BUY' : 'SELL') + '), entry pola melawan HTF dilarang');
    if (rejected.length) missing.push(rejected.join('; '));
    return waitStructure(missing);
  }
  const z = chosen.z, dir = z.dir, signal = dir > 0 ? 'BUY' : 'SELL';
  const entry = chosen.entry, sl = chosen.sl, risk = chosen.risk;
  const tp = entry + dir * tpDistFor(risk); // v337 TP hit n run
  const patternNames = { RBD: 'Rally-Base-Drop', DBD: 'Drop-Base-Drop', DBR: 'Drop-Base-Rally', RBR: 'Rally-Base-Rally', INT: 'Internal Structure' };
  const basePatternLabel = chosen.internal ? 'Area Internal: ' + chosen.internal.label + ' (' + dynLabel + ' dinamis)' : 'Pola Base: ' + z.pattern + ' (' + patternNames[z.pattern] + ')';
  const scen = classifyScalpScenario({ dir, bias, struct, structEvent: ev, structClosed, trigClosed, price, atrM5, atrM1 });
  const strategy = chosen.internal ? 'INTERNAL_' + chosen.internal.kind : (isMss ? 'BASE_MSS5' : 'BASE_LIMIT');
  const strategyLabel = chosen.internal ? 'Strategi: Internal Structure Dinamis (bias M15 struktur besar, area ' + dynLabel + ' berjalan)' : (isMss ? 'Strategi: Reaksi MSS5 Pullback Struktur' : 'Strategi: Base Final Limit');
  const setupLabel = chosen.internal ? ('Internal ' + (chosen.internal.kind === 'MSS' ? 'MSS' : chosen.internal.kind === 'BASE' ? 'Base/Area' : 'Kontinuitas')) : ('Base ' + z.pattern + (isMss ? ' Reaksi MSS5' : ' Limit'));
  const distPips = Math.round(Math.abs(price - entry) / pip * 10) / 10;
  const distAtr = Math.round(Math.abs(chosen.dist || 0) / atrM5 * 100) / 100;
  const pickAgeMin = chosen.ageMin != null ? chosen.ageMin : Math.max(0, Math.round((nowMs - z.bornAt) / 60000));
  const pickLabel = 'dipilih zona pantulan terdekat' + (pickAgeMin <= 120 ? ' fresh' : '')
    + ' (jarak zona ' + (chosen.dist != null ? Math.round(Math.abs(chosen.dist) / pip * 10) / 10 : distPips) + ' pip, umur ' + pickAgeMin + ' menit'
    + (chosen.pickScore != null ? ', skor jarak+kesegaran ' + chosen.pickScore : '') + ')'
    + (zonePlans.length > 1 ? ', mengalahkan ' + (zonePlans.length - 1) + ' zona base lain yang lebih jauh/tua (deep base)' : '');
  const pickLabelFinal = chosen.internal ? 'area dinamis internal structure terdekat fresh (jarak ' + distPips + ' pip, bias M15 hanya struktur besar)' : pickLabel;
  const reasons = [strategyLabel, basePatternLabel, scen.scenarioLabel, pickLabelFinal,
    (htfTouch && htfTouch.reactionDir === dir ? 'reaksi HTF terkonfirmasi MSS/Base LTF sesudah sentuh ' + htfTouch.zone.label : (chosen.htfWall ? chosen.htfWall.label : 'filter dinding HTF lolos')),
    'zona first-return umur ' + pickAgeMin + ' menit',
    chosen.internal ? 'internal ' + dynLabel + ' berjalan: ' + chosen.internal.label : 'leg masuk ' + z.legInAtr + 'x ATR, leg keluar ' + z.legOutAtr + 'x ATR, base ' + z.baseLen + ' candle'];
  const area = { kind: z.pattern + ' BASE', lo: z.zoneLo, hi: z.zoneHi, score: null,
    label: chosen.internal ? 'Area Internal ' + dynLabel + ' ' + z.zoneLo + '–' + z.zoneHi : 'Zona Base ' + z.pattern + ' M5 ' + z.zoneLo + '–' + z.zoneHi,
    reasons, candidate: false, setupLabel, distPips, distAtr, maxDistAtr: 2 };
  const momentum = momentumFor(dir);
  const nowCheck = { checked: true, order: 'MSS5→LIMIT', valid: isMss, signal: isMss ? signal : null,
    label: chosen.internal
      ? 'Internal structure dinamis: ' + chosen.internal.label + ' terkonfirmasi mengikuti pergerakan ' + dynLabel + ' berjalan (bias M15 hanya struktur besar) → ' + signal + ' ' + (isMss ? 'NOW market' : 'LIMIT pantulan terdekat') + ', filter HTF tetap.'
      : isMss
      ? (chosen.preRange
        ? 'MSS5 struktur berjalan terkonfirmasi duluan di luar range entry-TP utama zona ' + z.pattern + ': close ' + trigTfLabel + ' menembus swing 5 candle searah zona (body ' + chosen.mss.bodyAtr + 'x ATR ' + trigTfLabel + ') → ' + signal + ' NOW market. Bila harga terlanjur masuk range entry-TP utama, MSS5 dibatalkan berlabel dan diganti LIMIT utama.'
        : 'Reaksi MSS5 terkonfirmasi: close ' + trigTfLabel + ' menembus swing 5 candle searah zona ' + z.pattern + ' (body ' + chosen.mss.bodyAtr + 'x ATR ' + trigTfLabel + ') dalam watch 60 menit → ' + signal + ' NOW market, SL balik distal base.')
      : 'Base Final LIMIT: harga sudah masuk range entry-TP utama zona ' + z.pattern + ' first-return dan jarak entry minimal 20 pip → ' + signal + ' LIMIT di proximal, watch MSS5 batal. Re-scan tiap scan server: keluar range tanpa sentuh entry dibatalkan berlabel RESCAN-KELUAR-RANGE, area baru yang lebih baik mengganti berlabel.',
    buy: { valid: isMss && dir > 0, missing: dir > 0 ? [] : ['arah zona base SELL'] },
    sell: { valid: isMss && dir < 0, missing: dir < 0 ? [] : ['arah zona base BUY'] } };
  return {
    ok: true, status: 'SIGNAL', style: 'Scalping', candidate: false, setupLabel, price,
    atrStruct: atrM5, maxDistAtr: 2, biasDir: bias, structDir: struct, structEvent: ev,
    biasTf: 'M15', structTf: 'M5', triggerTf: trigTfLabel, tfHierarchy: hierLabel,
    score: null, conviction: null, signal,
    scenario: scen.scenario, scenarioLabel: scen.scenarioLabel, scenarioDistAtr: scen.scenarioDistAtr,
    basePattern: z.pattern, basePatternLabel, strategy, strategyLabel, tpExitR: Math.round(tpDistFor(risk) / risk * 100) / 100, hitRun: true, slPips: Math.round(risk / pip * 10) / 10, tpPips: Math.round(tpDistFor(risk) / pip * 10) / 10, tpFullExit: true, htfWall: chosen.htfWall || null,
    zonePick: { label: pickLabelFinal, score: chosen.pickScore != null ? chosen.pickScore : null,
      distPips, ageMin: pickAgeMin, fresh: pickAgeMin <= 120, alternatives: Math.max(0, zonePlans.length - 1) },
    baseZone: { pattern: z.pattern, zoneLo: z.zoneLo, zoneHi: z.zoneHi, proximal: chosen.proximal,
      mainEntry: chosen.proximal, mainSl: chosen.z.dir < 0 ? z.zoneHi + buffer : z.zoneLo - buffer,
      mainTp: chosen.tpMain != null ? chosen.tpMain : chosen.proximal + z.dir * tpDistFor(Math.abs(chosen.proximal - (z.dir < 0 ? z.zoneHi + buffer : z.zoneLo - buffer))),
      preRange: !!chosen.preRange,
      distal: chosen.distal, baseStartT: z.baseStartT, bornAt: z.bornAt, baseLen: z.baseLen,
      legInAtr: z.legInAtr, legOutAtr: z.legOutAtr, zoneHeightAtr: z.zoneHeightAtr,
      strategy, touchAt: chosen.touchAt || null, mssAt: chosen.mss ? chosen.mss.at : null },
    expireMs: isMss ? null : (chosen.internal ? 30 * 60000 : 60 * 60000), execution: isMss ? 'NOW' : 'LIMIT', orderType: isMss ? 'MARKET' : 'LIMIT', entry, sl,
    tp1: tp, tp2: tp, tp3: tp, area, momentum, nowCheck,
    ltf: { formed: true, biasDir: bias, structDir: struct, structEvent: ev, displacementM5: true,
      confirmation: isMss ? { kind: 'MSS5', at: chosen.mss.at, swing: chosen.mss.swing, bodyAtr: chosen.mss.bodyAtr } : null, atrM1, atrM5, missing: [], baseZones: liveZones.length, baseWatch: watchZones.length, strategy,
      base: { pattern: z.pattern, label: basePatternLabel, bornAt: z.bornAt, baseStartT: z.baseStartT } },
    trigger28: { confirmed: true, label: strategyLabel + ' · ' + basePatternLabel },
    reason: nowCheck.label + ' ' + reasons.join(', ')
      + (isMss ? '. Entry market sesudah MSS5, watch base ' + Math.max(0, Math.round((chosen.mss.at - (chosen.touchAt || chosen.mss.at)) / 60000)) + ' menit sejak sentuhan proximal'
               : '. Entry proximal ' + Math.round(entry * 100) / 100)
      + ', SL ' + (chosen.internal || chosen.preRange ? 'balik swing/area internal struktur berjalan' : 'balik distal + buffer max(0,15x ATR ' + trigTfLabel + ', 2 pip)') + ', risiko '
      + Math.round(chosen.riskPips * 10) / 10 + ' pip (batas 12-40), TP ' + (isBtcScalp ? 'RR 1:1 ' : 'hit n run ') + Math.round(tpDistFor(risk) / pip * 10) / 10 + ' pip exit penuh (TP1=TP2=MAX TP), '
      + (chosen.internal ? 'area internal dinamis re-scan tiap scan server, pending internal kedaluwarsa 30 menit.' : isMss ? 'satu zona satu sinyal, zona first-return umur maks 24 jam.' : 'pending kedaluwarsa 60 menit, zona first-return umur maks 24 jam.'),
  };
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
  let dir = chochDir || bias || struct || trendOf(triggerRows) || (pos0 > 0.6 ? -1 : 1);
  const biasNeutral = !bias || !!newsBlock;
  const structAgainst = !!(bias && struct && struct !== bias) && !chochDir;
  let momentum = momentumNow(triggerRows, dir);
  // v333 dinding + sentuhan HTF intraday (H4+H1, semua jenis area
  // OB/FVG/Supply/Demand). Di luar area HTF: mode kontinuitas/pergerakan
  // struktur berjalan seperti sekarang. Sentuh area HTF: watch struktur
  // LTF (M15/H1), entry hanya sesudah MSS/Base LTF searah reaksi HTF.
  const htfSources = [{ tf: 'H4', rows: biasRows }, { tf: 'H1', rows: zoneRows }];
  let htfWall = htfWallInfo(htfSources, dir, price, a, pip);
  let htfReaction = null;
  const htfTouch = htfTouchInfo(htfSources, price, a, pip);
  if (htfTouch && htfTouch.reactionDir === dir) {
    // Sentuh area HTF dan arah sudah searah reaksi: tetap wajib MSS/Base
    // LTF terkonfirmasi sebelum entry, bukan kandidat pola membabi buta.
    const momR = momentumNow(triggerRows, dir);
    const mssLtf = momR.strong || (structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === dir && momR.displacement);
    const baseLtf = findStrongAreas(triggerRows, dir, price).some(z => z.fresh || z.touches <= 1);
    if (mssLtf || baseLtf) {
      htfReaction = { zone: htfTouch.zone, kind: mssLtf ? 'MSS LTF' : 'Base LTF',
        label: 'reaksi HTF terkonfirmasi ' + (mssLtf ? 'MSS LTF (displacement+BOS M15)' : 'Base LTF M15') + ' sesudah sentuh ' + htfTouch.zone.label };
    } else {
      return { ok: false, status: 'WAIT_HTF', style, candidate: false, setupLabel: 'Watch Reaksi HTF',
        reason: 'Sentuh area HTF ' + htfTouch.zone.label + ': mode watch struktur LTF (M15/H1), fokus cari MSS/Base LTF searah reaksi HTF (' + (dir > 0 ? 'BUY' : 'SELL') + '). Entry hanya sesudah MSS/Base LTF terkonfirmasi. Di luar area HTF bot kembali mode kontinuitas/pergerakan struktur.',
        area: { kind: htfTouch.zone.kind, lo: htfTouch.zone.lo, hi: htfTouch.zone.hi, score: htfTouch.zone.score, label: htfTouch.zone.label, reasons: ['sentuh area HTF, watch MSS/Base LTF'], candidate: false, setupLabel: 'Watch Reaksi HTF' },
        momentum, biasDir: bias, structDir: struct, structEvent, biasTf: 'H4', structTf: 'H1', triggerTf: 'M15', tfHierarchy: 'H4>H1>M15',
        htfWall: { blocked: true, kind: 'HTF-TOUCH', wall: htfTouch.zone, label: htfTouch.zone.label },
        ltf: { formed: false, missing: ['MSS/Base LTF searah reaksi HTF belum terkonfirmasi'], atrM1: null, atrM5: a } };
    }
  }
  if (htfWall.touch) {
    const reaction = -dir;
    const momR = momentumNow(triggerRows, reaction);
    const mssLtf = momR.strong || (structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === reaction && momR.displacement);
    const baseLtf = findStrongAreas(triggerRows, reaction, price).some(z => z.fresh || z.touches <= 1);
    if (mssLtf || baseLtf) {
      htfReaction = { zone: htfWall.touch, kind: mssLtf ? 'MSS LTF' : 'Base LTF',
        label: 'reaksi HTF terkonfirmasi ' + (mssLtf ? 'MSS LTF (displacement+BOS M15)' : 'Base LTF M15') + ' sesudah sentuh ' + htfWall.touch.label + ' → arah dibalik searah reaksi HTF ' + (reaction > 0 ? 'BUY' : 'SELL') };
      dir = reaction; momentum = momR;
      htfWall = htfWallInfo(htfSources, dir, price, a, pip);
    } else {
      return { ok: false, status: 'WAIT_HTF', style, candidate: false, setupLabel: 'Watch Reaksi HTF',
        reason: 'Sentuh area HTF ' + htfWall.touch.label + ': mode watch struktur LTF (M15/H1), fokus cari MSS/Base LTF searah reaksi HTF (' + (reaction > 0 ? 'BUY' : 'SELL') + '). Entry hanya sesudah MSS/Base LTF terkonfirmasi, bukan kandidat pola ' + (dir > 0 ? 'BUY' : 'SELL') + ' melawan HTF. Di luar area HTF bot kembali mode kontinuitas/pergerakan struktur.',
        area: { kind: htfWall.touch.kind, lo: htfWall.touch.lo, hi: htfWall.touch.hi, score: htfWall.touch.score, label: htfWall.touch.label, reasons: ['sentuh area HTF, watch MSS/Base LTF'], candidate: false, setupLabel: 'Watch Reaksi HTF' },
        momentum, biasDir: bias, structDir: struct, structEvent, biasTf: 'H4', structTf: 'H1', triggerTf: 'M15', tfHierarchy: 'H4>H1>M15',
        htfWall: { blocked: true, kind: 'HTF-TOUCH', wall: htfWall.touch, label: htfWall.touch.label },
        ltf: { formed: false, missing: ['MSS/Base LTF searah reaksi HTF belum terkonfirmasi'], atrM1: null, atrM5: a } };
    }
  }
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
  // v333: BUY di bawah OB sell/supply HTF kuat (simetris SELL di atas
  // demand) yang TP-nya menembus dinding: skor diturunkan, dipaksa
  // kandidat, TP dipotong sebelum dinding HTF, berlabel jujur.
  const wc = htfWallCheck(htfWall, dir, lp.entry, lp.risk, 2 * lp.risk, pip);
  let wallPenalty = 0, tpCap = null;
  if (wc.blocked && wc.kind === 'HTF-WALL') {
    wallPenalty = 30 + (wc.roomR < 0.5 ? 15 : 0);
    tpCap = wc.wall.edge - dir * Math.max(2 * pip, 0.05 * a);
    best.score = Math.max(0, best.score - wallPenalty);
    best.reasons.push(wc.label + ' — skor -' + wallPenalty + ', TP dipotong sebelum dinding HTF');
    areaInfo.score = best.score; areaInfo.reasons = best.reasons;
  }
  const capTp = v => tpCap == null ? v : (dir > 0 ? Math.min(v, tpCap) : Math.max(v, tpCap));
  const finalCandidate = candidate || wallPenalty > 0;
  const finalSetupLabel = finalCandidate ? 'Kandidat Pantulan Terdekat' : setupLabel;
  const finalConviction = finalCandidate ? Math.min(69, best.score) : conviction;
  areaInfo.candidate = finalCandidate; areaInfo.setupLabel = finalSetupLabel;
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
    const wi = htfWallInfo(htfSources, d, price, a, pip);
    const wcNow = htfWallCheck(wi, d, price, risk, risk * BOT_CFG.now.minRrTp1, pip);
    if (wcNow.blocked) missing.push(wcNow.label);
    const tpCapNow = wi.nearest && d * (wi.nearest.edge - price) < 2 * risk ? wi.nearest.edge - d * Math.max(2 * pip, 0.05 * a) : null;
    return { dir: d, signal: d > 0 ? 'BUY' : 'SELL', valid: !missing.length, missing, pastLimitAtr: Math.round(past * 100) / 100, inZone: inZoneNow, entry: price, sl, risk, score: areaBest ? areaBest.score : 0, momentum: mom, htfWall: wcNow, tpCap: tpCapNow };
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
    const capNow = v => validNow.tpCap == null ? v : (d > 0 ? Math.min(v, validNow.tpCap) : Math.max(v, validNow.tpCap));
    // v388 (pemilik 2027-01-01 16:37 WIB): intraday BTC/XAU RR 1:2,
    // TP=2R exit penuh (TP1=TP2=MAX TP); dinding HTF tetap memotong,
    // tpExitR mencatat R aktual.
    const tpNow = capNow(validNow.entry + d * validNow.risk * 2);
    const tpExitRNow = Math.round(Math.abs(tpNow - validNow.entry) / validNow.risk * 100) / 100;
    return { ok: true, status: 'SIGNAL', style, candidate: false, setupLabel: 'Area Kuat', price, atrStruct: a, maxDistAtr, biasDir: bias, structDir: struct, structEvent, score: validNow.score, scenario: null, scenarioLabel: null,
      signal: validNow.signal, execution: 'NOW', orderType: 'MARKET', entry: validNow.entry, sl: validNow.sl,
      tp1: tpNow, tp2: tpNow, tp3: tpNow, tpExitR: tpExitRNow, tpFullExit: true,
      conviction: Math.min(92, validNow.score), area: areaN, momentum: validNow.momentum, nowCheck, htfWall: validNow.htfWall || null,
      reason: nowLabel + (htfReaction ? ' ' + htfReaction.label + '.' : '') + ' Entry harga sekarang, SL di balik impulse terakhir, TP RR 1:2 exit penuh (TP1=TP2=MAX TP)' + (validNow.tpCap != null ? ' dipotong sebelum dinding HTF menjadi ' + String(tpExitRNow).replace('.', ',') + 'R' : '') + '.' };
  }
  const { entry, sl, risk } = lp;
  const why = candidate
    ? `Kandidat Pantulan Terdekat (bukan area kuat): zona ${areaInfo.label} skor ${best.score}/100 (< ${BOT_CFG.minZoneScore}), jarak entry ${areaInfo.distPips} pip (${areaInfo.distAtr}x ATR, batas ${maxDistAtr}x ATR). ${best.reasons.join(', ')}.`
    : `LIMIT di area kuat ${areaInfo.label}: ${best.reasons.join(', ')}.`;
  const tpIntra = capTp(entry + dir * risk * 2); // v388 intraday RR 1:2 exit penuh
  const tpExitRIntra = Math.round(Math.abs(tpIntra - entry) / risk * 100) / 100;
  return { ok: true, status: 'SIGNAL', style, candidate: finalCandidate, setupLabel: finalSetupLabel, price, atrStruct: a, maxDistAtr, biasDir: bias, structDir: struct, structEvent, score: best.score, scenario: null, scenarioLabel: null,
    signal: dir > 0 ? 'BUY' : 'SELL', execution: 'LIMIT', orderType: 'LIMIT', entry, sl,
    tp1: tpIntra, tp2: tpIntra, tp3: tpIntra, tpExitR: tpExitRIntra, tpFullExit: true,
    conviction: finalConviction, area: areaInfo, momentum, nowCheck, htfWall: wc,
    reason: nowLabel + ' ' + why + (htfReaction ? ' ' + htfReaction.label + '.' : ' Di luar area HTF: mode kontinuitas/pergerakan struktur.') + ' ' + wc.label + '. Entry LIMIT di zona, SL di luar zona + buffer ATR, TP RR 1:2 exit penuh (TP1=TP2=MAX TP)' + (tpCap != null ? ' dipotong sebelum dinding HTF menjadi ' + String(tpExitRIntra).replace('.', ',') + 'R' : '') + '.' };
}

// Guard khusus bot: sinyal tidak valid DITOLAK (LOADING), tidak pernah
// diubah menjadi BUY seperti guard manual lama. Kandidat pantulan berlabel
// jujur boleh conviction di bawah ambang area kuat.
export function guardBotSignal(sig) {
  if (!sig || sig.status !== 'SIGNAL') return { ok: false, status: (sig && sig.status) || 'LOADING', reason: (sig && sig.reason) || 'Belum ada sinyal bot yang valid.', area: (sig && sig.area) || null, momentum: (sig && sig.momentum) || null, ltf: (sig && sig.ltf) || null };
  const dirOk = sig.signal === 'BUY' || sig.signal === 'SELL';
  const numsOk = [sig.entry, sig.sl, sig.tp1].every(v => Number.isFinite(Number(v)));
  if (!dirOk || !numsOk) return { ok: false, status: 'LOADING', reason: 'Sinyal bot tidak valid, ditolak.', area: sig.area || null };
  // v326 sinyal base final tidak memakai skor/conviction karangan.
  if (!sig.candidate && !sig.basePattern && !(Number(sig.conviction) >= BOT_CFG.minConviction)) {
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
  // v326/v329 TP base final exit penuh: TP1=TP2=TP3=tpExitR (1,2R v329), kena = tutup TP
  // sekali (bukan BE/runner). SL kena di candle yang sama = konservatif SL.
  const fullExit = !!(trade.tpFullExit || trade.basePattern
    || (trade.tp1 != null && trade.tp1 === trade.tp2 && trade.tp2 === trade.tp3));
  if (fullExit) {
    const slHit = d > 0 ? worst <= trade.sl + eps : worst >= trade.sl - eps;
    if (reached(trade.tp1) && !slHit) {
      const hit = { at, price: trade.tp1 };
      trade.hits.tp1 = trade.hits.tp1 || hit; trade.hits.tp2 = trade.hits.tp2 || hit; trade.hits.tp3 = trade.hits.tp3 || hit;
      Object.assign(trade, { status: 'CLOSED', result: 'TP', maxTp: 3, exitPrice: trade.tp1, closedAt: at });
    } else if (slHit) {
      if (!trade.hits.tp1) trade.hits.sl = { at, price: trade.sl };
      Object.assign(trade, { status: 'CLOSED', result: 'SL', maxTp: 0, exitPrice: trade.sl, closedAt: at });
    }
    return trade;
  }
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
  if (trade.tpFullExit || trade.basePattern
    || (trade.tp1 != null && trade.tp1 === trade.tp2 && trade.tp2 === trade.tp3)) {
    return [
      { label: 'ENTRY', v: trade.entry, hit: false },
      { label: 'SL', v: trade.sl, hit: !!hits.sl },
      { label: 'TP ' + String(trade.tpExitR || 1.2).replace('.', ',') + 'R', v: trade.tp1, hit: !!hits.tp1 },
    ].filter(l => Number.isFinite(l.v));
  }
  return [
    { label: 'ENTRY', v: trade.entry, hit: false },
    { label: 'SL', v: trade.sl, hit: !!hits.sl },
    { label: 'TP1', v: trade.tp1, hit: !!hits.tp1 },
    { label: 'TP2', v: trade.tp2, hit: !!hits.tp2 },
    { label: 'TP3', v: trade.tp3, hit: !!hits.tp3 },
  ].filter(l => Number.isFinite(l.v));
}
