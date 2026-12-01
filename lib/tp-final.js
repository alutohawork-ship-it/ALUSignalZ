// lib/tp-final.js — TP ladder selaras struktur & likuiditas untuk semua pair (v233).
export const TP_PLAN = {
  Scalping:   { count: 3, mode: 'STRUCTURE_R', targets: [1.5, 2.5, 3.5] },
  Intraday:   { count: 3, mode: 'STRUCTURE_R', targets: [1.5, 2.5, 3.5] },
  Swing:      { count: 3, mode: 'STRUCTURE_R', targets: [1.5, 2.5, 4.0] },
  scalperbot: { count: 3, mode: 'STRUCTURE_R', targets: [1.2, 2.0, 3.0] },
};

const planOf = style => TP_PLAN[style] || TP_PLAN.Scalping;

const XAU_THR_PCT = 0.000822;
export function normRiskPips(sym, price, pip, riskPips) {
  if (!Number.isFinite(riskPips) || sym === 'XAUUSD' || !(price > 0) || !(pip > 0)) return riskPips;
  const thrPips = (XAU_THR_PCT * price) / pip;
  return thrPips > 0 ? (riskPips * 30) / thrPips : riskPips;
}

export function rrTargetsFor(style, riskPips, sym, price, pip) {
  const rn = normRiskPips(sym, price, pip, riskPips);
  if (style === 'Scalping') return Number.isFinite(rn) && rn < 32 ? [1.5, 2.5, 3.5] : [1.2, 2.0, 3.0];
  if (style === 'Intraday') return [1.5, 2.2, 3.2];
  if (style === 'Swing') return [1.5, 2.5, 3.8];
  return planOf(style).targets.slice(0, 3);
}

// Hitung TP selaras struktur: basis R terkalibrasi pair + front-run likuiditas (draw) & hormati dinding zona lawan (wall)
export function planTPs({ style, entry, dir, risk, pip, wall, draw, dp, sym }) {
  const plan = planOf(style);
  const u = pip > 0 ? pip : 0.1;
  if (!(risk > 0) || !Number.isFinite(entry)) {
    return { tps: null, count: plan.count, mode: plan.mode, pips: [], rr1: 1, poorRR: true, runwayPip: null };
  }

  const tg = rrTargetsFor(style, risk / u, sym, entry, u);
  let tps = tg.map(m => entry + dir * risk * m);

  // Kumpulkan magnet struktur (liquidity draw & opposing wall) di arah trade
  const drawPrice = draw && Number.isFinite(draw.price) && (dir === 1 ? draw.price > entry : draw.price < entry) ? draw.price : null;
  const wallPrice = wall && Number.isFinite(wall.edge) && (dir === 1 ? wall.edge > entry : wall.edge < entry) ? wall.edge : null;

  const obstacles = [wallPrice, drawPrice].filter(v => Number.isFinite(v));
  const runwayPip = obstacles.length ? Math.min(...obstacles.map(v => Math.abs(v - entry))) / u : null;

  // Front-run liquidity pool terdekat jika berada dekat target (agar TP terjemput sebelum pembalikan)
  const frontRun = Math.max(2 * u, risk * 0.08);
  if (drawPrice != null) {
    const drawDist = Math.abs(drawPrice - entry);
    if (drawDist >= risk * 0.95) {
      const idx = tps.findIndex(tp => Math.abs(Math.abs(tp - entry) - drawDist) <= risk * 0.45);
      if (idx >= 0) tps[idx] = drawPrice - dir * frontRun;
    }
  }

  // Jika ada dinding zona lawan (HTF/MTF wall) yang lebih dekat dari TP3 tapi >= 1.15R, rapatkan TP ke depan dinding
  let mode = plan.mode;
  if (wallPrice != null) {
    const safeWall = wallPrice - dir * Math.max(2 * u, risk * 0.06);
    const wallRunway = (safeWall - entry) * dir;
    if (wallRunway >= risk * 1.15 && wallRunway < Math.abs(tps[tps.length - 1] - entry)) {
      const ratios = [0.45, 0.72, 1.0];
      tps = ratios.map(r => entry + dir * wallRunway * r);
      mode = 'WALL_ALIGNED';
    }
  }

  // Pastikan TP1 < TP2 < TP3 selalu berurutan dan jaraknya sehat
  const minStep = Math.max(3 * u, risk * 0.35);
  for (let i = 1; i < tps.length; i++) {
    if (dir === 1 && tps[i] <= tps[i - 1] + minStep * 0.5) tps[i] = tps[i - 1] + minStep;
    if (dir === -1 && tps[i] >= tps[i - 1] - minStep * 0.5) tps[i] = tps[i - 1] - minStep;
  }

  const pips = tps.map(v => Math.abs(v - entry) / u);
  const rr1 = Math.abs(tps[0] - entry) / risk;

  return {
    tps,
    count: tps.length,
    mode,
    pips,
    rr1,
    poorRR: rr1 < 0.9,
    runwayPip: runwayPip == null ? null : (dp ? dp(runwayPip) : runwayPip),
  };
}

export function repairTPs(sig, f, pip) {
  if (!sig || !Number.isFinite(Number(sig.entry)) || !Number.isFinite(Number(sig.sl))) return sig;
  const e = Number(sig.entry), sl = Number(sig.sl);
  const dir = sig.signal === 'SELL' ? -1 : 1;
  const risk = Math.abs(e - sl);
  const tg = rrTargetsFor(sig.style, pip > 0 ? risk / pip : NaN, sig.symbol, e, pip);
  const raw = [sig.tp1, sig.tp2, sig.tp3, sig.tp4, sig.tp5].map(v => (v == null ? NaN : Number(v)));
  const ok = raw.slice(0, tg.length).every((v, i) => Number.isFinite(v) && (dir === 1 ? v > e : v < e) && (i === 0 || (dir === 1 ? v > raw[i - 1] : v < raw[i - 1])));
  if (ok || !(risk > 0)) return sig;
  const fixed = tg.map(m => e + dir * risk * m);
  const out = { ...sig };
  ['tp1', 'tp2', 'tp3', 'tp4', 'tp5'].forEach((k, i) => { out[k] = i < fixed.length ? f(fixed[i]) : null; });
  out.tpRepaired = true;
  return out;
}

export function coupleZone(zone, entry, dir, pip, atr) {
  if (!zone || !Number.isFinite(zone.lo) || !Number.isFinite(zone.hi)) return zone;
  let lo = Math.min(zone.lo, zone.hi), hi = Math.max(zone.lo, zone.hi);
  const minW = 2 * (pip || 0.1);
  if (hi - lo < minW) {
    const mid = (hi + lo) / 2;
    lo = mid - minW / 2;
    hi = mid + minW / 2;
  }
  return { ...zone, lo, hi };
}

export function fixSide(sig) {
  if (!sig || !Number.isFinite(Number(sig.entry)) || !Number.isFinite(Number(sig.sl))) return sig;
  const dir = sig.signal === 'SELL' ? -1 : 1;
  const e = Number(sig.entry), sl = Number(sig.sl);
  if (dir === 1 && sl >= e) return { ...sig, sl: e - Math.abs(sl - e), sideFixed: true };
  if (dir === -1 && sl <= e) return { ...sig, sl: e + Math.abs(sl - e), sideFixed: true };
  return sig;
}

const CHART_TF = { Scalping: 'M5', Intraday: 'M15', Swing: 'H1', scalperbot: 'M1' };
export function buildChart(s, pip, dp, f, style) {
  const tps = [s.tp1, s.tp2, s.tp3, s.tp4, s.tp5].map(v => (v == null ? NaN : Number(v)));
  const far = Number.isFinite(tps[2]) ? tps[2] : (Number.isFinite(tps[0]) ? tps[0] : Number(s.entry));
  const spanPrice = Math.abs(far - Number(s.sl));
  return {
    tf: CHART_TF[style] || 'M5',
    range: {
      spanPips: dp ? dp(spanPrice / pip) : Math.round(spanPrice / pip),
      low: f ? f(Math.min(Number(s.sl), far)) : Math.min(Number(s.sl), far),
      high: f ? f(Math.max(Number(s.sl), far)) : Math.max(Number(s.sl), far),
    },
    focusEntry: f ? f(Number(s.entry)) : Number(s.entry),
  };
}
