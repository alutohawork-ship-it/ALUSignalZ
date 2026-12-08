// api/generate.js — v249 (Manual, Vision, & Full Engine Bot)
import { checkAccess, markTrialBotUsed, getClient } from '../lib/access.js';
import { quotaCheck, quotaConsume } from '../lib/quota-v2.js';
import { SYS_MANUAL, guardManualAI } from '../lib/framework-manual.js';
import { SYS_VIS, guardVisionAI } from '../lib/framework-vision.js';
import { runScalperBot } from '../lib/framework-bot.js'; // <-- IMPORT BOT

export const config = { maxDuration: 60 };
const VERSION = 'v249';

const AI_BASE = (process.env.QWEN_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.gutsverse.com/v1').replace(/\/+$/, '');
const AI_KEYS = [process.env.QWEN_MANUAL_API_KEY, process.env.QWEN_API_KEY, process.env.QWEN_API_KEY_2, process.env.OPENAI_API_KEY].filter(Boolean);
const AI_MODELS = [process.env.QWEN_MANUAL_MODEL || 'gpt-6-astra', process.env.QWEN_MODEL || 'gpt-6-astra'].filter((v, i, a) => v && a.indexOf(v) === i);

const VIS_BASE = (process.env.VISION_BASE_URL || AI_BASE).replace(/\/+$/, '');
const VIS_MODELS = [process.env.AI_VISION_MODEL || 'gpt-6-astra'].filter((v, i, a) => v && a.indexOf(v) === i);
const VIS_KEYS = [process.env.VISION_API_KEY, process.env.OPENAI_API_KEY, ...AI_KEYS].filter((v, i, a) => v && a.indexOf(v) === i);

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

async function aiVisionImg(sys, text, dataUrl, ms) {
  if (!VIS_KEYS.length) return null;
  const msgs = [
    { role: 'system', content: sys },
    { role: 'user', content: [{ type: 'text', text }, { type: 'image_url', image_url: { url: dataUrl } }] },
  ];
  const end = Date.now() + ms;
  for (const model of VIS_MODELS) {
    for (const key of VIS_KEYS.slice(0, 3)) {
      const left = end - Date.now();
      if (left < 3000) return null;
      try {
        const r = await fetch(VIS_BASE + '/chat/completions', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, max_tokens: 2000, temperature: 0.2, messages: msgs }),
          signal: AbortSignal.timeout(Math.min(20000, left))
        });
        if (!r || !r.ok) continue;
        const txt = await r.text();
        const jsonStr = txt.substring(txt.indexOf('{'), txt.lastIndexOf('}') + 1);
        return JSON.parse(jsonStr);
      } catch (e) {}
    }
  }
  return null;
}

// ═══════════════════════════════════════════════════════════════════
// 1. HANDLE BOT (LIVE ENTRY ENGINE)
// ═══════════════════════════════════════════════════════════════════
async function handleBot(body, res) {
  const symbol = normSymbol(body.symbol || body.pair || 'XAUUSD');
  const dec = DEC[symbol] ?? 2;
  const pipVal = pipOf(symbol, dec);

  const data = {};
  for (const tf of ['m1', 'm5', 'm15']) {
    let inc = (body.candles || {})[tf] || [];
    inc = inc.map(c => ({ t: c.t||c.time, o: c.o||c.open, h: c.h||c.high, l: c.l||c.low, c: c.c||c.close }));
    data[tf] = inc;
  }

  let price = Number(body.price ?? 0);
  if (!(price > 0) && data.m1.length) price = data.m1[data.m1.length - 1].c;
  if (!(price > 0)) return res.status(200).json({ ok: false, reason: 'Harga live tidak tersedia.' });

  const ctx = { symbol, dec, price, pip: pipVal, f: v => Number(num(v, price).toFixed(dec)) };

  // Panggil Engine Bot (Super Cepat, Tanpa AI)
  const botResult = runScalperBot(ctx, data);
  
  if (!botResult.ok) {
    return res.status(200).json({ ok: false, reason: botResult.reason });
  }

  // Susun Payload Sinyal (Semua Entry Bot adalah MARKET)
  const signal = {
    symbol, style: 'ScalperBot', 
    status: 'RUNNING', state: 'CONFIRMED',
    signal: botResult.signal, orderType: 'MARKET', 
    entry: botResult.entry, sl: botResult.sl,
    tp1: botResult.tp1, tp2: botResult.tp2, tp3: botResult.tp3, 
    tpCount: 3, riskPips: Math.round(Math.abs(botResult.entry - botResult.sl) / pipVal),
    setup: botResult.setup, conviction: botResult.conviction, 
    convictionLevel: 'HIGH', probability: '85%', riskMultiplier: 1.0,
    reason: botResult.reason, reasonEn: botResult.reasonEn, thinking_steps: botResult.thinking_steps,
    createdAt: Date.now(), lastTickAt: Date.now(), filledAt: Date.now(), // LANGSUNG FILLED
    expiresAt: Date.now() + (30 * 6e4), dec, pip: pipVal
  };

  return res.status(200).json({ ok: true, mode: 'bot', signal });
}

// ═══════════════════════════════════════════════════════════════════
// 2. HANDLE MANUAL (SIGNAL Z)
// ═══════════════════════════════════════════════════════════════════
async function handleManual(body, res) {
  const symbol = normSymbol(body.symbol || body.pair || 'XAUUSD');
  const style = normStyle(body.style || body.mode);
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
  const summarize = (rows) => (rows || []).slice(-15).map(c => ({ o: ctx.f(c.o), h: ctx.f(c.h), l: ctx.f(c.l), c: ctx.f(c.c) }));
  
  const payloadAI = {
    symbol, style, live_price: ctx.f(price),
    data: { D1: summarize(data.d1), H4: summarize(data.h4), H1: summarize(data.h1), M30: summarize(data.m30), M15: summarize(data.m15), M5: summarize(data.m5), M1: summarize(data.m1) }
  };

  const aiRaw = await aiJson(SYS_MANUAL, payloadAI, 25000);
  const aiRes = guardManualAI(aiRaw, ctx, style, PROX, MAX_SL);

  const signal = {
    symbol, style, status: aiRes.orderType === 'MARKET' ? 'RUNNING' : 'PENDING',
    state: aiRes.orderType === 'MARKET' ? 'CONFIRMED' : 'LIMIT_PLACED',
    signal: aiRes.signal, orderType: aiRes.orderType, entry: aiRes.entry, sl: aiRes.sl,
    tp1: aiRes.tp1, tp2: aiRes.tp2, tp3: aiRes.tp3, tpCount: 3, riskPips: Math.round(Math.abs(aiRes.entry - aiRes.sl) / pipVal),
    setup: aiRes.setup, conviction: aiRes.conviction, 
    convictionLevel: aiRes.conviction >= 75 ? 'HIGH' : aiRes.conviction >= 55 ? 'MEDIUM' : 'LOW',
    probability: aiRes.conviction >= 75 ? '68%' : aiRes.conviction >= 55 ? '57%' : '48%',
    riskMultiplier: aiRes.conviction >= 75 ? 1.0 : aiRes.conviction >= 55 ? 0.65 : 0.25,
    reason: aiRes.reason, reasonEn: aiRes.reasonEn, thinking_steps: aiRes.thinking_steps,
    createdAt: Date.now(), lastTickAt: Date.now(), filledAt: aiRes.orderType === 'MARKET' ? Date.now() : null,
    expiresAt: Date.now() + (EXPMS[style] || 18e5), dec, pip: pipVal
  };

  return res.status(200).json({ ok: true, mode: 'manual', signal });
}

// ═══════════════════════════════════════════════════════════════════
// 3. HANDLE VISION (VISION Z)
// ═══════════════════════════════════════════════════════════════════
async function handleVision(body, res) {
  const imgs = (Array.isArray(body.images) ? body.images : []).filter(s => typeof s === 'string' && s.startsWith('data:image/')).slice(0, 3);
  if (!imgs.length) return res.status(200).json({ ok: false, reason: 'Gambar tidak valid.' });
  
  const vPrice = Number(body.price ?? 0);
  const style = normStyle(body.style);
  const symbol = normSymbol(body.symbol || 'XAUUSD');
  const dec = DEC[symbol] ?? 2;
  const pipVal = pipOf(symbol, dec);
  const ctx = { symbol, dec, price: vPrice, pip: pipVal, f: v => Number(num(v, vPrice).toFixed(dec)) };

  const content = [
    { type: 'text', text: `Jumlah gambar: ${imgs.length}. Style: ${style}. Harga live: ${vPrice}.` },
    ...imgs.flatMap((u, i) => [{ type: 'text', text: `Gambar ${i + 1}:` }, { type: 'image_url', image_url: { url: u } }]),
  ];

  let j = null;
  for (const model of VIS_MODELS) {
    if (j) break;
    for (const key of VIS_KEYS.slice(0, 2)) {
      if (j) break;
      try {
        const r = await fetch(VIS_BASE + '/chat/completions', {
          method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model, max_tokens: 2000, messages: [{ role: 'system', content: SYS_VIS }, { role: 'user', content }] }),
          signal: AbortSignal.timeout(30000)
        });
        if (r.ok) {
          const txt = await r.text();
          j = JSON.parse(txt.substring(txt.indexOf('{'), txt.lastIndexOf('}') + 1));
        }
      } catch {}
    }
  }

  if (!j) return res.status(200).json({ ok: false, reason: 'AI Vision gagal merespons.' });

  const aiRes = guardVisionAI(j, ctx, style, PROX, MAX_SL);
  if (!aiRes) return res.status(200).json({ ok: false, reason: 'Sinyal Vision tidak valid.' });

  const signal = {
    symbol, style, status: aiRes.orderType === 'MARKET' ? 'RUNNING' : 'PENDING',
    state: aiRes.orderType === 'MARKET' ? 'CONFIRMED' : 'LIMIT_PLACED',
    signal: aiRes.signal, orderType: aiRes.orderType, entry: aiRes.entry, sl: aiRes.sl,
    tp1: aiRes.tp1, tp2: aiRes.tp2, tp3: aiRes.tp3, tpCount: 3, riskPips: Math.round(Math.abs(aiRes.entry - aiRes.sl) / pipVal),
    setup: aiRes.setup, conviction: aiRes.conviction, 
    convictionLevel: aiRes.conviction >= 75 ? 'HIGH' : aiRes.conviction >= 55 ? 'MEDIUM' : 'LOW',
    probability: aiRes.conviction >= 75 ? '68%' : aiRes.conviction >= 55 ? '57%' : '48%',
    riskMultiplier: aiRes.conviction >= 75 ? 1.0 : aiRes.conviction >= 55 ? 0.65 : 0.25,
    reason: aiRes.reason, reasonEn: aiRes.reasonEn, thinking_steps: aiRes.thinking_steps,
    createdAt: Date.now(), lastTickAt: Date.now(), filledAt: aiRes.orderType === 'MARKET' ? Date.now() : null,
    expiresAt: Date.now() + (EXPMS[style] || 18e5), dec, pip: pipVal
  };

  return res.status(200).json({ ok: true, mode: 'vision', signal });
}

// ═══════════════════════════════════════════════════════════════════
// 4. ROUTER UTAMA
// ═══════════════════════════════════════════════════════════════════
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-user-email');
  if (req.method === 'OPTIONS') return res.status(204).end();
  
  try {
    let body = req.body || {};
    if (typeof body === 'string') body = JSON.parse(body);
    
    const isBot = !!(body.auto || body.bot || body.mode === 'bot');
    const hasImages = Array.isArray(body.images) && body.images.some(s => typeof s === 'string' && s.startsWith('data:image/'));
    
    if (isBot) return await handleBot(body, res);
    if (hasImages || body.symbol === 'VISION') return await handleVision(body, res);
    return await handleManual(body, res);
  } catch (err) {
    if (!res.headersSent) return res.status(200).json({ ok: false, reason: 'Server error: ' + (err?.message || 'unknown') });
  }
}
