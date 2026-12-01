// lib/framework-manual.js — Single Source of Truth: TF_ROLE, Kalibrasi Pair, & Market Structure Bias Resolver
export const TF_ROLE = {
  Scalping: { htf: 'm15', mtf: 'm5',  ltf: 'm1', exec: 'm1' },
  Intraday: { htf: 'h4',  mtf: 'm30', ltf: 'm5', exec: null },
  Swing:    { htf: 'd1',  mtf: 'h4',  ltf: 'h1', exec: null },
};

export const PROX = { Scalping: 55, Intraday: 95, Swing: 220 };

const lab = tf => String(tf || '').toUpperCase();
const sideOf = dir => (dir === 1 ? 'demand' : 'supply');
const oppOf = dir => (dir === 1 ? 'supply' : 'demand');
const isGoldSym = s => s === 'XAUUSD' || s === 'XAUUSDX';

// Kalibrasi SL, buffer sweep, lebar zona minimal, dan jarak entry per pair & gaya trading
export function pairSpec(symbol, price, pip, style = 'Scalping') {
  const sym = String(symbol || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const st = /swing/i.test(style) ? 'Swing' : /intra/i.test(style) ? 'Intraday' : 'Scalping';
  const p = Number(price) > 0 ? Number(price) : 1;
  const unit = Number(pip) > 0 ? Number(pip) : 0.1;

  if (isGoldSym(sym)) {
    const map = {
      Scalping: { slMinPips: 28, slMaxPips: 65,  sweepBufferPips: 8,  minZonePips: 12, proxPips: 55,  nowThresholdPips: 10 },
      Intraday: { slMinPips: 50, slMaxPips: 145, sweepBufferPips: 15, minZonePips: 22, proxPips: 95,  nowThresholdPips: 18 },
      Swing:    { slMinPips: 100, slMaxPips: 320, sweepBufferPips: 25, minZonePips: 35, proxPips: 220, nowThresholdPips: 35 },
    };
    const c = map[st];
    return {
      ...c,
      slMin: c.slMinPips * unit,
      slMax: c.slMaxPips * unit,
      sweepBuffer: c.sweepBufferPips * unit,
      minZone: c.minZonePips * unit,
      prox: c.proxPips * unit,
      nowThreshold: c.nowThresholdPips * unit,
    };
  }

  // Skala persentase adaptif untuk Forex, Silver, Crypto, dan Indeks
  const pctMap = {
    Scalping: { minPct: 0.00055, maxPct: 0.0016, bufPct: 0.00018, zonePct: 0.00025, proxPct: 0.0015, nowPct: 0.00028, floorSl: 7,  floorProx: 18 },
    Intraday: { minPct: 0.00130, maxPct: 0.0038, bufPct: 0.00035, zonePct: 0.00055, proxPct: 0.0035, nowPct: 0.00055, floorSl: 15, floorProx: 35 },
    Swing:    { minPct: 0.00320, maxPct: 0.0085, bufPct: 0.00075, zonePct: 0.00110, proxPct: 0.0080, nowPct: 0.00110, floorSl: 32, floorProx: 80 },
  };
  const cfg = pctMap[st];
  const toPips = (pct, floor) => Math.max(floor, Math.round(((p * pct) / unit) * 10) / 10);

  const slMinPips = toPips(cfg.minPct, cfg.floorSl);
  const slMaxPips = Math.max(slMinPips * 2.2, toPips(cfg.maxPct, cfg.floorSl * 2.4));
  const sweepBufferPips = toPips(cfg.bufPct, 2);
  const minZonePips = toPips(cfg.zonePct, 3);
  const proxPips = toPips(cfg.proxPct, cfg.floorProx);
  const nowThresholdPips = toPips(cfg.nowPct, 3);

  return {
    slMinPips,
    slMaxPips,
    sweepBufferPips,
    minZonePips,
    proxPips,
    nowThresholdPips,
    slMin: slMinPips * unit,
    slMax: slMaxPips * unit,
    sweepBuffer: sweepBufferPips * unit,
    minZone: minZonePips * unit,
    prox: proxPips * unit,
    nowThreshold: nowThresholdPips * unit,
  };
}

export function zoneDist(ctx, z, dir) {
  if (ctx.price >= z.lo && ctx.price <= z.hi) return 0;
  const edge = dir === 1 ? z.hi : z.lo;
  return ((ctx.price - edge) * dir) / ctx.pip;
}

export function nearestWall(ctx, dir, zones, htfTf, mtfTf) {
  const want = oppOf(dir);
  const H = lab(htfTf), M = lab(mtfTf);
  let best = null;
  for (const z of zones) {
    if (z.side !== want) continue;
    const tf = lab(z.tf);
    if (tf !== H && tf !== M) continue;
    const edge = dir === 1 ? z.lo : z.hi;
    const distPip = ((edge - ctx.price) * dir) / ctx.pip;
    if (distPip <= 0) continue;
    if (!best || distPip < best.distPip) best = { zone: z, edge, distPip };
  }
  return best;
}

export function resolveBias({ ht, it, lt, zones, ctx, style, atrM15, slPips, allowCounter = true }) {
  const role = TF_ROLE[style] || TF_ROLE.Scalping;
  const spec = pairSpec(ctx.symbol, ctx.price, ctx.pip, style);
  const prox = spec.proxPips;
  const clearNeed = Math.max((2.5 * atrM15) / ctx.pip, 1.15 * slPips);

  // Struktur aktif: jika MTF (it) punya displacement fresh berlawanan HTF, MTF memimpin fase pullback/shift
  const mtfLeading = it.dir !== 0 && it.fresh && it.displaced;
  const structDir = mtfLeading ? it.dir : (ht.dir || it.dir || lt.dir || 1);

  const ltfDir = lt.dir;
  const ltfConfirmed = !!lt.fresh && !!lt.displaced && ltfDir !== 0;
  const L = lab(role.ltf);
  const nearLtf = zones
    .filter(z => lab(z.tf) === L && z.side === sideOf(ltfDir))
    .map(z => ({ z, d: zoneDist(ctx, z, ltfDir) }))
    .filter(x => x.d >= 0 && x.d <= prox)
    .sort((a, b) => a.d - b.d)[0] || null;

  const wallLtf = nearestWall(ctx, ltfDir, zones, role.htf, role.mtf);
  const runwayOk = !wallLtf || wallLtf.distPip >= clearNeed;

  // 1. LTF searah struktur dominan
  if (ltfDir !== 0 && ltfDir === structDir) {
    return {
      dir: structDir,
      mode: mtfLeading && it.dir !== ht.dir ? 'MTF_SHIFT' : 'HTF_LEAD',
      ltfRole: 'TRIGGER',
      penalty: 0,
      forcedLow: false,
      zone: nearLtf ? nearLtf.z : null,
      wall: wallLtf,
      clearNeed,
    };
  }

  // 2. Anti-Falling-Knife Guard: Counter-trend hanya diizinkan bila LTF terkonfirmasi displacement + zona fresh + runway cukup
  if (allowCounter && ltfConfirmed && nearLtf && runwayOk) {
    const mtfAgrees = it.dir === ltfDir;
    return {
      dir: ltfDir,
      mode: 'LTF_COUNTER',
      ltfRole: 'LEAD',
      penalty: mtfAgrees ? 8 : 18,
      forcedLow: !mtfAgrees,
      mtfAgrees,
      zone: nearLtf.z,
      zoneDistPip: nearLtf.d,
      wall: wallLtf,
      clearNeed,
    };
  }

  // 3. Default aman: ikuti struktur dominan (tidak menangkap pisau jatuh)
  return {
    dir: structDir,
    mode: mtfLeading && it.dir !== ht.dir ? 'MTF_SHIFT' : 'HTF_LEAD',
    ltfRole: 'PULLBACK_SYNC',
    penalty: 0,
    forcedLow: false,
    zone: null,
    wall: nearestWall(ctx, structDir, zones, role.htf, role.mtf),
    clearNeed,
  };
}

export function counterGuard(bias, slPips) {
  if (bias.mode !== 'LTF_COUNTER') return { ok: true };
  if (!bias.wall) return { ok: true };
  if (bias.wall.distPip < slPips) {
    return { ok: false, reason: 'Runway ' + Math.round(bias.wall.distPip) + ' pip < 1R (' + slPips + ' pip) — R:R tidak layak, kembali ke struktur dominan.' };
  }
  return { ok: true };
}

export function capTPs({ tps, entry, dir, wall, ctx, mode }) {
  if (!wall) return { tps, capped: false };
  const limit = wall.edge - dir * 2 * ctx.pip;
  const runway = (limit - entry) * dir;
  if (runway <= 2 * ctx.pip) return { tps, capped: false, blocked: true };

  const raw = tps.map(t => (((t - entry) * dir > runway) ? limit : t));
  const tp1Clamped = (raw[0] - entry) * dir >= runway - ctx.pip;

  if (tp1Clamped && mode === 'LTF_COUNTER') {
    const fr = [0.4, 0.6, 0.8, 0.95, 1.0];
    return {
      tps: fr.map(f => entry + dir * runway * f),
      capped: true,
      redistributed: true,
      runwayPip: ctx.dp(runway / ctx.pip),
    };
  }
  return { tps: raw, capped: raw.some((t, i) => t !== tps[i]), runwayPip: ctx.dp(runway / ctx.pip) };
}

export function adjustConviction(base, bias, tps, entry, dir) {
  let c = base - (bias.penalty || 0);
  let wallInPath = false;
  if (bias.wall && Array.isArray(tps) && tps.length) {
    const tp3 = tps[2] != null ? tps[2] : tps[tps.length - 1];
    wallInPath = (bias.wall.edge - entry) * dir <= (tp3 - entry) * dir;
    if (wallInPath) c -= 10;
  }
  if (bias.mode === 'LTF_COUNTER' && bias.forcedLow) c = Math.min(c, 54);
  return { conviction: Math.max(0, Math.min(100, Math.round(c))), wallInPath };
}

export function counterExpiry(style) {
  const m = {
    Scalping: { candles: 6, tf: 'M5',  minutes: 30 },
    Intraday: { candles: 6, tf: 'M15', minutes: 90 },
    Swing:    { candles: 6, tf: 'H1',  minutes: 360 },
  };
  const e = m[style] || m.Scalping;
  return {
    ...e,
    id: 'Counter-HTF: auto-cancel ' + e.candles + ' candle ' + e.tf + ' (' + e.minutes + ' menit) atau SL tertembus lebih dulu.',
    en: 'Counter-HTF: auto-cancel ' + e.candles + ' ' + e.tf + ' candles (' + e.minutes + ' min) or SL hit first.',
  };
}
