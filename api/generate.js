// api/generate.js — v250 (Clean Manual Router + Quota/Access + Fixed AI JSON Parse)
import { checkAccess, getClient } from '../lib/access.js';
import { quotaCheck, quotaConsume } from '../lib/quota-v2.js';
import { SYS_MANUAL, guardManualAI } from '../lib/framework-manual.js';
import { planScalping, planIntraday, planSwing } from '../lib/mtf-engine.js';

export const config = { maxDuration: 60 };
const VERSION = 'v251';

const AI_BASE = (process.env.QWEN_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.gutsverse.com/v1').replace(/\/+$/, '');
const AI_KEYS = [process.env.QWEN_MANUAL_API_KEY, process.env.QWEN_API_KEY, process.env.QWEN_API_KEY_2, process.env.OPENAI_API_KEY].filter(Boolean);
const AI_MODELS = [process.env.QWEN_MANUAL_MODEL || 'gpt-6-astra', process.env.QWEN_MODEL || 'gpt-6-astra'].filter((v, i, a) => v && a.indexOf(v) === i);

const DEC = { XAUUSD: 2, XAGUSD: 3, BTCUSD: 2, ETHUSD: 2, SOLUSD: 2, XRPUSD: 4, BNBUSD: 2, DXY: 2, US30: 2, NAS100: 2, SPX500: 2, GER40: 2, UK100: 2, JPN225: 0, EURUSD: 5, GBPUSD: 5, USDJPY: 3, GBPJPY: 3, AUDUSD: 5, USDCAD: 5, USDCHF: 5, NZDUSD: 5 };
const PIP = { XAUUSD: 0.1, BTCUSD: 1, DXY: 0.01, US30: 1, NAS100: 1 };
const pipOf = (s, d) => PIP[s] ?? Math.pow(10, -(d - 1));

const EXPMS = { Scalping: 30 * 6e4, Intraday: 480 * 6e4, Swing: 5760 * 6e4 };
const PROX = { Scalping: 50, Intraday: 80, Swing: 200 };
const MAX_SL = { Scalping: 50, Intraday: 150, Swing: 300 };

const isNum = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const num = (v, f = 0) => (isNum(v) ? Number(v) : f);

function normSymbol(raw) {
  let s = String(raw || 'XAUUSD').toUpperCase().trim();
  if (s.includes(':')) s = s.split(':').pop();
  s = s.replace(/\.(ECN|PRO|RAW|STD|M|C|I|X|MICRO|CENT)$/i, '');
  s = s.replace(/[^A-Z0-9]/g, '');
  if (s === 'GOLD' || s === 'XAUUSDX' || s === 'XAUUSDPRO' || s === 'XAUUSDM') return 'XAUUSD';
  if (s === 'SILVER' || s === 'XAGUSDX') return 'XAGUSD';
  return s || 'XAUUSD';
}

function normStyle(raw) {
  const k = String(raw || '').toLowerCase();
  if (k.includes('swing')) return 'Swing';
  if (k.includes('intraday')) return 'Intraday';
  return 'Scalping';
}

async function aiJson(sys, obj, ms) {
  if (!AI_KEYS.length) return null;
  const end = Date.now() + ms;
  for (const m of AI_MODELS) {
    for (const k of AI_KEYS.slice(0, 2)) {
      const left = end - Date.now();
      if (left < 2500) return null;
      try {
        const r = await fetch(AI_BASE + '/chat/completions', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: m,
            max_tokens: 2500,
            temperature: 0.1,
            messages: [
              { role: 'system', content: sys },
              { role: 'user', content: JSON.stringify(obj) },
            ],
          }),
          signal: AbortSignal.timeout(Math.min(25000, left)),
        });
        if (!r.ok) continue;
        const data = await r.json();
        let content = String(data?.choices?.[0]?.message?.content || '');
        content = content.replace(/```(?:json)?/gi, '').replace(/```/g, '');
        const a = content.indexOf('{'), b = content.lastIndexOf('}');
        if (a >= 0 && b > a) return JSON.parse(content.slice(a, b + 1));
      } catch (e) {}
    }
  }
  return null;
}

// ── MANUAL (SIGNAL Z) ──
async function handleManual(body, lang, res) {
  const symbol = normSymbol(body.symbol || body.pair || 'XAUUSD');
  const style = normStyle(body.style || body.mode);
  const dec = DEC[symbol] ?? 2;
  const pipVal = pipOf(symbol, dec);

  const data = {};
  for (const tf of ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1']) {
    const inc = (body.candles || {})[tf] || [];
    data[tf] = inc.map(c => ({
      t: Number(c.t ?? c.time),
      o: Number(c.o ?? c.open),
      h: Number(c.h ?? c.high),
      l: Number(c.l ?? c.low),
      c: Number(c.c ?? c.close),
    })).filter(c => [c.o, c.h, c.l, c.c].every(Number.isFinite));
  }

  let price = Number(body.price ?? body.livePrice ?? body.last ?? 0);
  if (!(price > 0)) {
    for (const tf of ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1']) {
      if (data[tf].length) { price = data[tf][data[tf].length - 1].c; break; }
    }
  }
  if (!(price > 0)) return res.status(200).json({ ok: false, reason: 'Harga live tidak tersedia.' });

  const ctx = { symbol, dec, price, pip: pipVal, f: v => Number(num(v, price).toFixed(dec)) };
  const summarize = rows => (rows || []).slice(-15).map(c => ({
    o: ctx.f(c.o), h: ctx.f(c.h), l: ctx.f(c.l), c: ctx.f(c.c),
  }));

  let mtfPlan = null;
  try {
    if (style === 'Intraday') mtfPlan = planIntraday({ h4: data.h4, h1: data.h1, m15: data.m15, m5: data.m5, price, sym: symbol });
    else if (style === 'Swing') mtfPlan = planSwing({ d1: data.d1, h4: data.h4, h1: data.h1, m15: data.m15, price, sym: symbol });
    else mtfPlan = planScalping({ m15: data.m15, m5: data.m5, m1: data.m1, price, sym: symbol });
  } catch (_) { mtfPlan = null; }

  const mtfSummary = mtfPlan ? {
    status: mtfPlan.status,
    direction: mtfPlan.dir || null,
    orderType: mtfPlan.orderType || null,
    zone: mtfPlan.zone || null,
    entry: mtfPlan.entry != null ? ctx.f(mtfPlan.entry) : null,
    sl: mtfPlan.sl != null ? ctx.f(mtfPlan.sl) : null,
    reason: mtfPlan.reason || null,
    steps: Array.isArray(mtfPlan.steps) ? mtfPlan.steps : [],
  } : null;

  const payloadAI = {
    symbol,
    style,
    live_price: ctx.f(price),
    mtf_analysis: mtfSummary,
    data: {
      D1: summarize(data.d1),
      H4: summarize(data.h4),
      H1: summarize(data.h1),
      M30: summarize(data.m30),
      M15: summarize(data.m15),
      M5: summarize(data.m5),
      M1: summarize(data.m1),
    },
  };

  const SYS_THINKING = `${SYS_MANUAL}

ATURAN WAJIB OUTPUT TAMBAHAN:
- Sertakan field "thinking_steps" berupa array berisi 6-8 string singkat berbahasa Indonesia yang menjelaskan analisa Top-Down berurutan dari data OHLC nyata: D1 (bias & swing), H4 (struktur BOS/CHoCH & zona), H1 (konfirmasi & likuiditas), M30/M15 (FVG/Order Block), M5/M1 (trigger & entry), serta kesimpulan setup.
- Field "reason" wajib menjelaskan struktur market (BOS/CHoCH, liquidity sweep, zona OB/FVG, dan alasan entry/SL/TP) secara spesifik berdasarkan harga pada data.`;

  const aiRaw = await aiJson(SYS_THINKING, payloadAI, 25000);
  const aiRes = guardManualAI(aiRaw, ctx, style, PROX, MAX_SL);
  if (!aiRes) return res.status(200).json({ ok: false, reason: 'AI belum menemukan setup valid.' });

  const buildDataSteps = () => {
    const out = ['Hallo Boss ayo kita cari profit.'];
    if (mtfPlan && Array.isArray(mtfPlan.steps) && mtfPlan.steps.length) {
      for (const s of mtfPlan.steps) out.push(`${s.tf}: ${s.text}`);
    } else {
      const tfs = [['D1', data.d1], ['H4', data.h4], ['H1', data.h1], ['M15', data.m15], ['M5', data.m5], ['M1', data.m1]];
      for (const [label, rows] of tfs) {
        if (!rows || rows.length < 2) continue;
        const first = rows[0], last = rows[rows.length - 1];
        const hi = Math.max(...rows.map(r => r.h)), lo = Math.min(...rows.map(r => r.l));
        const dir = last.c >= first.o ? 'Bullish' : 'Bearish';
        out.push(`${label}: Struktur ${dir} (Range ${ctx.f(lo)} - ${ctx.f(hi)}, Close ${ctx.f(last.c)}).`);
      }
    }
    if (aiRes.setup) out.push(`Setup: ${aiRes.setup}`);
    out.push(`Kesimpulan: ${aiRes.signal} ${aiRes.orderType} @ ${aiRes.entry} | SL ${aiRes.sl} | TP1 ${aiRes.tp1}`);
    return out;
  };

  const thinkingSteps = (Array.isArray(aiRes.thinking_steps) && aiRes.thinking_steps.length)
    ? aiRes.thinking_steps
    : (Array.isArray(aiRaw?.thinking_steps) && aiRaw.thinking_steps.length ? aiRaw.thinking_steps : buildDataSteps());

  const reasonId = aiRes.reason || '';
  const reasonEn = aiRes.reasonEn || reasonId;

  const signal = {
    symbol,
    style,
    status: aiRes.orderType === 'MARKET' ? 'RUNNING' : 'PENDING',
    state: aiRes.orderType === 'MARKET' ? 'CONFIRMED' : 'LIMIT_PLACED',
    signal: aiRes.signal,
    orderType: aiRes.orderType,
    fill: aiRes.orderType === 'MARKET' ? 'NOW' : 'LIMIT',
    entry: aiRes.entry,
    sl: aiRes.sl,
    tp1: aiRes.tp1,
    tp2: aiRes.tp2,
    tp3: aiRes.tp3,
    tpCount: 3,
    riskPips: Math.round(Math.abs(aiRes.entry - aiRes.sl) / pipVal),
    setup: aiRes.setup || 'SMC Structure Setup',
    zoneLabel: aiRes.setup || 'SMC Structure',
    zoneNote: (lang === 'en' ? reasonEn : reasonId).slice(0, 140),
    conviction: aiRes.conviction,
    convictionLevel: aiRes.conviction >= 75 ? 'HIGH' : aiRes.conviction >= 55 ? 'MEDIUM' : 'LOW',
    confidence: aiRes.conviction >= 75 ? 'HIGH' : aiRes.conviction >= 55 ? 'MEDIUM' : 'LOW',
    risk: aiRes.conviction >= 75 ? 'LOW' : aiRes.conviction >= 55 ? 'MEDIUM' : 'HIGH',
    probability: aiRes.conviction >= 75 ? '68%' : aiRes.conviction >= 55 ? '57%' : '48%',
    riskMultiplier: aiRes.conviction >= 75 ? 1.0 : aiRes.conviction >= 55 ? 0.65 : 0.25,
    reason: lang === 'en' ? reasonEn : reasonId,
    reasonEn,
    reasons: { id: reasonId, en: reasonEn },
    thinking_steps: thinkingSteps,
    createdAt: Date.now(),
    lastTickAt: Date.now(),
    filledAt: aiRes.orderType === 'MARKET' ? Date.now() : null,
    expiresAt: Date.now() + (EXPMS[style] || 18e5),
    dec,
    pip: pipVal,
  };

  return res.status(200).json({ ok: true, mode: 'manual', version: VERSION, signal });
}

// ── ROUTER ──
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-user-email');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') return res.status(200).json({ ok: true, version: VERSION });
  if (req.method !== 'POST') return res.status(200).json({ ok: false, reason: 'Method not allowed' });

  try {
    let body = req.body || {};
    if (typeof body === 'string') body = JSON.parse(body);
    if (body.probe) return res.status(200).json({ ok: true, version: VERSION });

    const lang = body.lang === 'en' ? 'en' : 'id';
    const email = String(body.email || body.value || '').trim().toLowerCase();
    const isBot = !!(body.auto || body.bot || body.mode === 'bot' || body.source === 'bot');
    const hasImages = Array.isArray(body.images) && body.images.some(s => typeof s === 'string' && s.startsWith('data:image/'));

    const acc = await checkAccess(email, isBot);
    if (!acc.ok) return res.status(200).json({ ok: false, reason: 'Akses: ' + acc.key });

    const qCl = await getClient(email);
    const qk = await quotaCheck(qCl, email, lang);
    if (!qk.ok) return res.status(200).json({ ok: false, reason: qk.reason, quota: { used: qk.used, limit: qk.limit } });

    const __rawJson = res.json.bind(res);
    res.json = async function (payload) {
      let consume = false;
      try {
        const sg = payload && payload.signal;
        consume = !!(payload && payload.ok && sg && !sg.sticky
          && sg.status !== 'STANDBY'
          && (sg.signal === 'BUY' || sg.signal === 'SELL')
          && sg.entry != null);
      } catch (_) {}

      if (!consume) return __rawJson(payload);

      try {
        await quotaConsume(email);
        const qc = await getClient(email);
        const q2 = await quotaCheck(qc, email, lang);
        if (q2 && typeof q2 === 'object') {
          payload.quota = {
            used: Number(q2.used) || 0,
            limit: Number(q2.limit) || 0,
            ok: q2.ok !== false,
          };
        }
      } catch (e) {
        console.error('[quota] consume/refresh failed:', e?.message);
      }

      return __rawJson(payload);
    };

    if (hasImages || body.symbol === 'VISION' || body.mode === 'vision') {
      return res.status(200).json({ ok: false, reason: 'Mode Vision sedang diperbaiki.' });
    }
    return await handleManual(body, lang, res);
  } catch (err) {
    if (!res.headersSent) return res.status(200).json({ ok: false, reason: 'Server error: ' + (err?.message || 'unknown'), version: VERSION });
  }
}
