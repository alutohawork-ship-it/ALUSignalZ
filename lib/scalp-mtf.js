// lib/scalp-mtf.js — Scalping M15 + M5 terkalibrasi per pair & selaras struktur zona.
import { structure, findOBs, findFVGs, atrOf } from './bot-ict.js';
import { pairSpec } from './framework-manual.js';

export const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];

const PIP_MAP = {
  XAUUSD: 0.1,
  XAGUSD: 0.01,
  BTCUSD: 1.0,
  ETHUSD: 0.1,
  GBPJPY: 0.01,
  USDJPY: 0.01,
  EURUSD: 0.0001,
  GBPUSD: 0.0001,
};

export const SMTF = {
  atrPeriod: 14,
  entryFrac: 0.35,
  slBufferAtr: 0.12,
  tpR: [1.5, 2.5, 3.5],
  limitTtlMs: 90 * 60e3,
};

function normSym(sym) {
  return String(sym || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
}

export function planScalpMtf({ m15, m5, price, sym, tNow = Date.now() }) {
  const s = normSym(sym);
  const none = reason => ({ status: 'none', sym: s, symbol: s, reason });
  if (!(price > 0)) return none('harga belum ada');
  const pip = PIP_MAP[s];
  if (!pip) return none('pair tidak didukung');
  if (m15.length < 40 || m5.length < 60) return none('data belum cukup');

  const spec = pairSpec(s, price, pip, 'Scalping');
  const s15 = structure(m15);
  const dir = s15.trend;
  if (dir === 0) return none('M15 belum punya arah (tren belum jelas)');

  const s5 = structure(m5);
  const last5 = s5.lastEvent;
  if (!last5 || last5.dir !== dir) return none('struktur M5 belum searah dengan M15');

  const atr5 = atrOf(m5, SMTF.atrPeriod);
  if (!(atr5 > 0)) return none('ATR M5 belum bisa dihitung');

  const side = dir > 0 ? 'demand' : 'supply';
  const obs = findOBs(m5, dir).map(z => ({ ...z, prio: 0 }));
  const fvgs = findFVGs(m5, dir).map(z => ({ ...z, prio: 1 }));
  const cands = [...obs, ...fvgs]
    .filter(z => (dir > 0 ? z.hi < price : z.lo > price))
    .map(z => ({ kind: z.kind, side, tf: 'M5', lo: z.lo, hi: z.hi, prio: z.prio, t: z.t }))
    .filter(z => {
      const dist = price > z.hi ? price - z.hi : price < z.lo ? z.lo - price : 0;
      return dist <= spec.prox;
    });

  if (!cands.length) return none('belum ada zona M5 searah yang dekat harga');
  cands.sort((a, b) => a.prio - b.prio || b.t - a.t);
  const z = cands[0];

  const entry = dir > 0 ? z.hi - SMTF.entryFrac * (z.hi - z.lo) : z.lo + SMTF.entryFrac * (z.hi - z.lo);
  const buf = Math.max(spec.sweepBuffer, SMTF.slBufferAtr * atr5);
  const rawSl = dir > 0 ? z.lo - buf : z.hi + buf;
  let dist = Math.abs(entry - rawSl);
  dist = Math.min(Math.max(dist, spec.slMin), spec.slMax);
  const sl = dir > 0 ? entry - dist : entry + dist;
  if (dir > 0 ? sl >= entry : sl <= entry) return none('SL tidak valid terhadap entry');

  const tps = SMTF.tpR.map(m => entry + dir * dist * m);
  return {
    status: 'limit',
    sym: s,
    symbol: s,
    dir: dir > 0 ? 'BUY' : 'SELL',
    entry,
    sl,
    tps,
    zone: { kind: z.kind, side: z.side, tf: 'M5', lo: z.lo, hi: z.hi },
    slClamped: Math.abs(Math.abs(entry - rawSl) - dist) > 1e-9,
    expiresAt: tNow + SMTF.limitTtlMs,
    reason: `M15 ${dir > 0 ? 'bullish' : 'bearish'}, M5 ${last5.type} searah, zona ${z.kind} ${z.lo.toFixed(2)}–${z.hi.toFixed(2)}`,
  };
}
