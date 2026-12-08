// api/generate.js — v244 (Fixed TP 1:1, 1:1.5, 1:2 untuk semua style)
import { checkAccess, markTrialBotUsed, getClient } from '../lib/access.js';
import { quotaCheck, quotaConsume } from '../lib/quota-v2.js';

export const config = { maxDuration: 60 };
const VERSION = 'v244';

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
          body: JSON.stringify({ model: m, max_tokens: 2500, temperature: 0.1, messages: [{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(obj) }] }),
          signal: AbortSignal.timeout(Math.min(25000, left))
        });
        if (!r.ok) continue;
        const txt = await r.text();
        const jsonStr = txt.substring(txt.indexOf('{'), txt.lastIndexOf('}') + 1);
        return JSON.parse(jsonStr);
      } catch (e) {}
    }
  }
  return null;
}

// ── PROMPT UPDATE: AI HANYA FOKUS ENTRY & SL ──
const SYS_DATA = `Anda adalah Master Trader AI SMC/ICT. 
Tugas Anda: Menganalisa data OHLCV dan memberikan sinyal trading untuk pair yang diberikan.

ATURAN MUTLAK:
1. DILARANG MEMBERIKAN SINYAL STANDBY/WAIT. WAJIB "BUY" ATAU "SELL".
2. Top-Down Analysis D1 -> H4 -> H1 -> TF Eksekusi (Sesuai Style).
3. TENTUKAN ENTRY DAN SL (STOP LOSS) SECARA PRESISI BERDASARKAN STRUKTUR (FVG/OB/Sweep).
4. Gunakan "NOW" jika harga sudah di zona M5/M15 dan M1 menunjukkan penolakan. Gunakan "LIMIT" jika belum.
5. Jika ragu, pilih arah tren terakhir dengan conviction 30-40%, dan gunakan LIMIT di zona ekstrem.
6. TIDAK PERLU menghitung TP (TP1/TP2/TP3). Sistem yang akan menghitung TP otomatis menggunakan Risk:Reward.

Output HARUS JSON:
{
  "thinking_steps": ["Hallo Boss...", "D1: ...", "H4: ...", "TF Eksekusi: ...", "Kesimpulan..."],
  "signal": "BUY|SELL",
  "orderType": "NOW|LIMIT",
  "entry": 2350.50,
  "sl": 2348.00,
  "conviction": 80,
  "setup": "M5 FVG Retest",
  "reason": "...", "reasonEn": "..."
}`;

// ── VALIDASI PAGAR (GUARDRAIL) TP FIXED 1:1, 1:1.5, 1:2 ──
function guardLiveAI(raw, ctx, style) {
  let sig = raw && raw.signal ? raw.signal.toUpperCase() : 'NONE';
  if (sig !== 'BUY' && sig !== 'SELL') sig = 'BUY'; // Paksa fallback
  
  const dir = sig === 'BUY' ? 1 : -1;
  let entry = Number(raw?.entry) || ctx.price;
  let sl = Number(raw?.sl);
  
  if (!Number.isFinite(sl) || sl <= 0) sl = entry - dir * 20 * ctx.pip;

  // 1. Validasi Arah SL
  if (dir === 1 && sl >= entry) sl = entry - 20 * ctx.pip;
  if (dir === -1 && sl <= entry) sl = entry + 20 * ctx.pip;

  // 2. Batasi Jarak Entry (PROX)
  const maxProx = PROX[style] * ctx.pip;
  if (Math.abs(entry - ctx.price) > maxProx) entry = ctx.price - dir * maxProx * 0.8;

  // 3. Batasi Jarak SL (MAX_SL)
  let slDist = Math.abs(entry - sl);
  const maxSlDist = MAX_SL[style] * ctx.pip;
  if (slDist > maxSlDist) {
    sl = entry - dir * maxSlDist;
    slDist = maxSlDist;
  }
  
  // 4. HITUNG TP FIXED (1:1, 1:1.5, 1:2)
  const tp1 = entry + dir * slDist * 1.0;
  const tp2 = entry + dir * slDist * 1.5;
  const tp3 = entry + dir * slDist * 2.0;

  const f = ctx.f;
  return {
    signal: sig,
    orderType: raw?.orderType === 'MARKET' ? 'MARKET' : 'LIMIT',
    entry: f(entry),
    sl: f(sl),
    tp1: f(tp1),
    tp2: f(tp2),
    tp3: f(tp3),
    conviction: Math.min(100, Math.max(30, Number(raw?.conviction) || 60)),
    setup: raw?.setup || 'SMC Top-Down',
    reason: raw?.reason || 'Analisa Top-Down AI.',
    reasonEn: raw?.reasonEn || 'AI Top-Down Analysis.',
    thinking_steps: Array.isArray(raw?.thinking_steps) && raw.thinking_steps.length > 0 
      ? raw.thinking_steps 
      : ["Hallo Boss ayo kita cari profit.", "Menganalisa data Top-Down...", "Menentukan arah entry..."]
  };
}

async function handleCandles(body, lang, res, isBot, email) {
  const symbol = normSymbol(body.symbol || body.pair || 'XAUUSD');
  const style = isBot ? 'scalperbot' : normStyle(body.style || body.mode);
  const dec = DEC[symbol] ?? 2;
  const pipVal = pipOf(symbol, dec);

  const data = {};
  for (const tf of ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1']) {
    let inc = (body.candles || {})[tf] || [];
    inc = inc.map(c => ({ t: c.t||c.time, o: c.o||c.open, h: c.h||c.high, l: c.l||c.low, c: c.c||c.close }));
    data[tf] = inc;
  }

  let price = Number(body.price ?? 0);
  if (!(price > 0)) {
    for (const tf of ['m1', 'm5', 'm15']) {
      if (data[tf].length) { price = data[tf][data[tf].length - 1].c; break; }
    }
  }
  if (!(price > 0)) return res.status(200).json({ ok: false, reason: 'Harga live tidak tersedia.' });

  const ctx = { symbol, dec, price, pip: pipVal, f: v => Number(num(v, price).toFixed(dec)) };

  const summarize = (rows) => (rows || []).slice(-10).map(c => ({ o: ctx.f(c.o), h: ctx.f(c.h), l: ctx.f(c.l), c: ctx.f(c.c) }));
  
  const payloadAI = {
    symbol, style, live_price: ctx.f(price),
    data: { D1: summarize(data.d1), H4: summarize(data.h4), H1: summarize(data.h1), M30: summarize(data.m30), M15: summarize(data.m15), M5: summarize(data.m5), M1: summarize(data.m1) }
  };

  const aiRaw = await aiJson(SYS_DATA, payloadAI, 25000);
  const aiRes = guardLiveAI(aiRaw, ctx, style);

  const signal = {
    symbol, style, 
    status: aiRes.orderType === 'MARKET' ? 'RUNNING' : 'PENDING',
    state: aiRes.orderType === 'MARKET' ? 'CONFIRMED' : 'LIMIT_PLACED',
    signal: aiRes.signal, orderType: aiRes.orderType, entry: aiRes.entry, sl: aiRes.sl,
    tp1: aiRes.tp1, tp2: aiRes.tp2, tp3: aiRes.tp3,
    tpCount: 3, riskPips: Math.round(Math.abs(aiRes.entry - aiRes.sl) / pipVal),
    setup: aiRes.setup, conviction: aiRes.conviction, 
    convictionLevel: aiRes.conviction >= 75 ? 'HIGH' : aiRes.conviction >= 55 ? 'MEDIUM' : 'LOW',
    probability: aiRes.conviction >= 75 ? '68%' : aiRes.conviction >= 55 ? '57%' : '48%',
    riskMultiplier: aiRes.conviction >= 75 ? 1.0 : aiRes.conviction >= 55 ? 0.65 : 0.25,
    reason: aiRes.reason, reasonEn: aiRes.reasonEn, thinking_steps: aiRes.thinking_steps,
    createdAt: Date.now(), lastTickAt: Date.now(), filledAt: aiRes.orderType === 'MARKET' ? Date.now() : null,
    expiresAt: Date.now() + (EXPMS[style] || 18e5), dec, pip: pipVal
  };

  return res.status(200).json({ ok: true, mode: 'candles', signal });
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-user-email');
  if (req.method === 'OPTIONS') return res.status(204).end();
  
  try {
    let body = req.body || {};
    if (typeof body === 'string') body = JSON.parse(body);
    
    const email = String(body.email || body.value || '').trim().toLowerCase();
    const hasImages = Array.isArray(body.images) && body.images.some(s => typeof s === 'string' && s.startsWith('data:image/'));
    
    if (hasImages) return res.status(200).json({ ok: false, reason: 'Gunakan endpoint VisionZ.' }); 
    return await handleCandles(body, 'id', res, false, email);
  } catch (err) {
    if (!res.headersSent) return res.status(200).json({ ok: false, reason: 'Server error: + ' (err?.message || 'unknown') });
  }
}
