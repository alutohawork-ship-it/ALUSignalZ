// lib/ltf-dynamic.js — v2 kontrak untuk generate v221.
// monitorLTFStructure(rows, dir, poi?, style?) -> { valid, confidence (0-100), phase, chase, reason, inducement, shift, returned }
// Skala: inducement saja 30 | shift searah 60 | shift + kembali ke POI 75 | shift chase 40.
//   Fase: IDLE -> INDUCEMENT -> SHIFT -> RETURN (ke POI). valid = ada SHIFT searah arah sinyal.
// calculatePreciseSL(entry, dir, rows, ctx, mult?) -> { sl, distancePips, level, reason } | null
export const LTF_TF = { Scalping: 'm1', Intraday: 'm5', Swing: 'h1', scalperbot: 'm1' };

function swings(rows, L = 2) {
  const hs = [], ls = [];
  for (let i = L; i < rows.length - L; i++) {
    let ih = true, il = true;
    for (let j = 1; j <= L; j++) {
      if (rows[i].h <= rows[i - j].h || rows[i].h <= rows[i + j].h) ih = false;
      if (rows[i].l >= rows[i - j].l || rows[i].l >= rows[i + j].l) il = false;
    }
    if (ih) hs.push({ i, p: rows[i].h }); if (il) ls.push({ i, p: rows[i].l });
  }
  return { hs, ls };
}
const atrOf = (rows, n = 14) => {
  if (!rows || rows.length < n + 1) return 0;
  const tr = i => Math.max(rows[i].h - rows[i].l, Math.abs(rows[i].h - rows[i - 1].c), Math.abs(rows[i].l - rows[i - 1].c));
  let a = 0; for (let i = 1; i <= n; i++) a += tr(i); return a / n;
};

// Inducement: sapuan swing minor berlawanan arah trade, lalu close kembali.
function detectInducement(rows, dir, lookback = 40) {
  const a = rows.slice(-lookback);
  const { hs, ls } = swings(a);
  const pool = dir === 1 ? ls : hs;
  for (let k = a.length - 1; k >= 0; k--) {
    const c = a[k];
    for (const s of pool) {
      if (s.i >= k - 1) continue;
      const swept = dir === 1 ? (c.l < s.p && c.c > s.p) : (c.h > s.p && c.c < s.p);
      if (swept) return { level: s.p, i: k };
    }
  }
  return null;
}
// Shift searah setelah indeks idx: close menembus swing terakhir searah.
function detectShift(rows, dir, idx) {
  const { hs, ls } = swings(rows);
  const pool = dir === 1 ? hs : ls;
  const ref = pool.filter(s => s.i < idx).sort((x, y) => y.i - x.i)[0];
  if (!ref) return null;
  for (let k = idx + 1; k < rows.length; k++) {
    const c = rows[k].c;
    if (dir === 1 ? c > ref.p : c < ref.p) return { level: ref.p, i: k };
  }
  return null;
}

export function monitorLTFStructure(rows, dir, poi, style) {
  const out = { valid: false, confidence: 0, phase: 'IDLE', chase: false, reason: 'data LTF belum cukup', inducement: null, shift: null, returned: false };
  if (!Array.isArray(rows) || rows.length < 20 || (dir !== 1 && dir !== -1)) return out;
  out.reason = 'belum ada inducement';
  const ind = detectInducement(rows, dir);
  out.inducement = ind;
  if (ind) { out.phase = 'INDUCEMENT'; out.confidence = 30; out.reason = 'inducement terjadi, menunggu shift'; }
  const sh = ind ? detectShift(rows, dir, rows.length - 40 + ind.i) : null;
  if (!sh) {
    // tanpa inducement: shift searah langsung (BOS/CHoCH fresh) tetap dihitung
    const sh2 = detectShift(rows, dir, Math.max(0, rows.length - 12));
    if (sh2) { out.valid = true; out.shift = sh2; out.phase = 'SHIFT'; out.confidence = 60; out.reason = 'shift searah terkonfirmasi'; }
    return out;
  }
  out.shift = sh; out.phase = 'SHIFT'; out.valid = true; out.confidence = 60;
  out.reason = 'inducement lalu shift searah';
  const last = rows[rows.length - 1].c;
  if (poi && Number.isFinite(poi.lo) && Number.isFinite(poi.hi)) {
    const after = rows.slice(sh.i);
    const touched = after.some(c => c.l <= poi.hi && c.h >= poi.lo);
    if (touched) { out.phase = 'RETURN'; out.returned = true; out.confidence = 75; out.reason = 'kembali ke POI setelah shift'; }
    else {
      const far = dir === 1 ? last - poi.hi : poi.lo - last;
      out.chase = far > 0;
      if (out.chase) { out.confidence = 40; out.reason = 'shift tanpa retrace ke POI (chase)'; }
    }
  }
  return out;
}

export function calculatePreciseSL(entry, dir, rows, ctx, mult = 1.5) {
  if (!Array.isArray(rows) || rows.length < 8 || !Number.isFinite(entry)) return null;
  const pip = (ctx && ctx.pip) || 0.1;
  const a = rows.slice(-12);
  const level = dir === 1 ? Math.min(...a.map(c => c.l)) : Math.max(...a.map(c => c.h));
  const buf = 0.1 * (atrOf(rows) || pip * 10);
  const sl = dir === 1 ? level - buf : level + buf;
  if (dir === 1 ? sl >= entry : sl <= entry) return null;
  const distancePips = Math.abs(entry - sl) / pip;
  return { sl, level, distancePips, reason: 'SL presisi di balik swing LTF ' + (dir === 1 ? 'low' : 'high') + ' + buffer 0.1 ATR' };
}
