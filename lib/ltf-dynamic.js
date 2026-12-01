// lib/ltf-dynamic.js — Dynamic LTF Structure Monitor & Nearest Structural Invalidation SL
export const LTF_TF = { Scalping: 'm1', Intraday: 'm5', Swing: 'h1', scalperbot: 'm1' };

function swings(rows, L = 2) {
  const hs = [], ls = [];
  for (let i = L; i < rows.length - L; i++) {
    let ih = true, il = true;
    for (let j = 1; j <= L; j++) {
      if (rows[i].h <= rows[i - j].h || rows[i].h <= rows[i + j].h) ih = false;
      if (rows[i].l >= rows[i - j].l || rows[i].l >= rows[i + j].l) il = false;
    }
    if (ih) hs.push({ i, p: rows[i].h });
    if (il) ls.push({ i, p: rows[i].l });
  }
  return { hs, ls };
}

const atrOf = (rows, n = 14) => {
  if (!rows || rows.length < n + 1) return 0;
  const tr = i => Math.max(rows[i].h - rows[i].l, Math.abs(rows[i].h - rows[i - 1].c), Math.abs(rows[i].l - rows[i - 1].c));
  let a = 0;
  for (let i = 1; i <= n; i++) a += tr(i);
  return a / n;
};

// Inducement: sapuan swing minor berlawanan arah trade lalu close kembali ke dalam struktur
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

// Shift searah setelah indeks idx: close menembus swing terakhir searah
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
  const out = {
    valid: false,
    confidence: 0,
    phase: 'IDLE',
    chase: false,
    reason: 'data LTF belum cukup',
    inducement: null,
    shift: null,
    returned: false,
    opposingShift: false,
  };
  if (!Array.isArray(rows) || rows.length < 20 || (dir !== 1 && dir !== -1)) return out;

  // Cek apakah struktur lawan baru saja mematahkan struktur aktif (LTF Reversal)
  const oppSh = detectShift(rows, -dir, Math.max(0, rows.length - 8));
  if (oppSh) out.opposingShift = true;

  out.reason = 'belum ada inducement';
  const ind = detectInducement(rows, dir);
  out.inducement = ind;
  if (ind) {
    out.phase = 'INDUCEMENT';
    out.confidence = 30;
    out.reason = 'inducement terjadi, menunggu shift';
  }

  const sh = ind ? detectShift(rows, dir, Math.max(0, rows.length - 40 + ind.i)) : null;
  if (!sh) {
    const sh2 = detectShift(rows, dir, Math.max(0, rows.length - 12));
    if (sh2 && !out.opposingShift) {
      out.valid = true;
      out.shift = sh2;
      out.phase = 'SHIFT';
      out.confidence = 60;
      out.reason = 'shift searah terkonfirmasi';
    }
    return out;
  }

  out.shift = sh;
  out.phase = 'SHIFT';
  out.valid = true;
  out.confidence = 60;
  out.reason = 'inducement lalu shift searah';

  const last = rows[rows.length - 1].c;
  if (poi && Number.isFinite(poi.lo) && Number.isFinite(poi.hi)) {
    const after = rows.slice(sh.i);
    const touched = after.some(c => c.l <= poi.hi && c.h >= poi.lo);
    if (touched) {
      out.phase = 'RETURN';
      out.returned = true;
      out.confidence = 75;
      out.reason = 'kembali ke POI setelah shift';
    } else {
      const far = dir === 1 ? last - poi.hi : poi.lo - last;
      out.chase = far > 0;
      if (out.chase) {
        out.confidence = 40;
        out.reason = 'shift tanpa retrace ke POI (chase)';
      }
    }
  }
  return out;
}

// Hitung SL berdasarkan invalidasi struktur terdekat (Swing LTF/MTF, OB distal edge, Liquidity Pool, Sweep) + buffer pair
export function calculateStructuralSL({ entry, dir, ltfRows, mtfRows, zones = [], pools = [], sweepExtreme = NaN, spec, pip }) {
  if (!Number.isFinite(entry) || (dir !== 1 && dir !== -1)) return null;
  const u = pip || 0.1;
  const minDist = spec ? spec.slMin : 25 * u;
  const maxDist = spec ? spec.slMax : 80 * u;
  const buf = spec ? spec.sweepBuffer : Math.max(3 * u, 0.12 * atrOf(ltfRows || mtfRows || []));

  const cands = [];
  const add = (rawLvl, label, priority) => {
    if (!Number.isFinite(rawLvl)) return;
    const isBehind = dir === 1 ? rawLvl < entry : rawLvl > entry;
    if (!isBehind) return;
    const slLvl = dir === 1 ? rawLvl - buf : rawLvl + buf;
    const dist = Math.abs(entry - slLvl);
    cands.push({ rawLvl, slLvl, dist, label, priority });
  };

  // 1. Titik sweep ekstrem jika ada
  if (Number.isFinite(sweepExtreme)) add(sweepExtreme, 'titik sweep ekstrem', 1);

  // 2. Swing LTF & MTF terdekat di balik entry
  if (Array.isArray(ltfRows) && ltfRows.length >= 6) {
    const swL = swings(ltfRows.slice(-28), 2);
    const arr = dir === 1 ? swL.ls : swL.hs;
    arr.forEach(s => add(s.p, 'swing ' + (dir === 1 ? 'low' : 'high') + ' LTF', 2));
    const extL = dir === 1 ? Math.min(...ltfRows.slice(-14).map(c => c.l)) : Math.max(...ltfRows.slice(-14).map(c => c.h));
    add(extL, 'invalidasi swing LTF', 3);
  }
  if (Array.isArray(mtfRows) && mtfRows.length >= 6) {
    const swM = swings(mtfRows.slice(-24), 2);
    const arrM = dir === 1 ? swM.ls : swM.hs;
    arrM.forEach(s => add(s.p, 'swing ' + (dir === 1 ? 'low' : 'high') + ' MTF', 2));
  }

  // 3. Tepi distal OB/FVG searah & kolam likuiditas di balik entry
  const wantSide = dir === 1 ? 'demand' : 'supply';
  (zones || []).filter(z => z && z.side === wantSide).forEach(z => {
    add(dir === 1 ? z.lo : z.hi, 'tepi distal ' + (z.kind || 'zona') + ' ' + (z.tf || ''), 1);
  });
  (pools || []).forEach(pl => {
    if (pl && Number.isFinite(pl.price)) add(pl.price, 'kolam likuiditas ' + (pl.type || ''), 2);
  });

  // Pilih invalidasi struktur terdekat yang masuk dalam rentang [minDist, maxDist]
  cands.sort((a, b) => a.dist - b.dist || a.priority - b.priority);
  const inRange = cands.find(c => c.dist >= minDist && c.dist <= maxDist);
  const chosen = inRange || cands[0] || null;

  let finalDist = chosen ? chosen.dist : (minDist + maxDist) * 0.42;
  let clamped = false;
  if (finalDist < minDist) { finalDist = minDist; clamped = true; }
  if (finalDist > maxDist) { finalDist = maxDist; clamped = true; }

  const sl = dir === 1 ? entry - finalDist : entry + finalDist;
  const distancePips = finalDist / u;
  const baseLabel = chosen ? chosen.label : 'struktur ATR';
  const reason = `SL di balik ${baseLabel} + buffer (${Math.round(distancePips)} pip)${clamped ? ' [terkalibrasi pair]' : ''}`;

  return {
    sl,
    level: chosen ? chosen.rawLvl : sl,
    distancePips,
    clamped,
    reason,
  };
}

// Kompatibilitas mundur jika dipanggil langsung
export function calculatePreciseSL(entry, dir, rows, ctx, mult = 1.5) {
  if (!Array.isArray(rows) || rows.length < 8 || !Number.isFinite(entry)) return null;
  const pip = (ctx && ctx.pip) || 0.1;
  const a = rows.slice(-12);
  const level = dir === 1 ? Math.min(...a.map(c => c.l)) : Math.max(...a.map(c => c.h));
  const buf = 0.12 * (atrOf(rows) || pip * 10);
  const sl = dir === 1 ? level - buf : level + buf;
  if (dir === 1 ? sl >= entry : sl <= entry) return null;
  const distancePips = Math.abs(entry - sl) / pip;
  return { sl, level, distancePips, reason: 'SL presisi di balik swing LTF ' + (dir === 1 ? 'low' : 'high') + ' + buffer' };
}
