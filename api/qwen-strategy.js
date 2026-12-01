// api/qwen-strategy.js — generator indikator Charting Z memakai Qwen 4 Max (model yang sama dengan api/generate.js)
// Mode:
//  - schema  : prompt user (+ revisi opsional) -> Qwen menyusun SPEC dari primitif yang didukung engine
//              -> server memvalidasi -> teks BUY / SELL / Risk DIBANGUN dari spec (selalu sesuai yang dijalankan)
//  - compile : approvedSchema -> validasi ulang -> spec final + pineCode (tanpa memanggil AI lagi)
// Tidak ada fallback EMA diam-diam: jika AI gagal atau jawabannya tidak valid, server mengembalikan alasan.
import { checkAccess } from '../lib/access.js';

export const config = { maxDuration: 60 };

const AI_BASE = (process.env.QWEN_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.gutsai.id/v1').replace(/\/+$/, '');
const AI_KEYS = [process.env.QWEN_MANUAL_API_KEY, process.env.QWEN_API_KEY, process.env.QWEN_API_KEY_2, process.env.OPENAI_API_KEY].filter(Boolean);
const AI_MODEL = process.env.QWEN_MANUAL_MODEL || 'qwen-4-max';
const COLORS = ['#38bdf8', '#fbbf24', '#a855f7', '#f97316'];
const SOURCES = ['close', 'open', 'high', 'low', 'hl2', 'hlc3'];
const SR_TF = ['AUTO', 'M15', 'H1', 'H4', 'D1'];

// ---------- helpers ----------
async function httpJson(url, opt = {}, ms = 40000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { ...opt, signal: ac.signal });
    const txt = await r.text();
    let data = null;
    try { data = JSON.parse(txt); } catch {}
    return { ok: r.ok, status: r.status, data, text: txt };
  } finally { clearTimeout(t); }
}
const clampN = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const clampI = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const asBool = (v, d) => (typeof v === 'boolean' ? v : d);
const enumOf = (v, list, d) => { const s = String(v ?? '').trim().toUpperCase(); return list.includes(s) ? s : d; };
const dirOf = v => { const s = String(v ?? '').trim().toLowerCase(); return s === 'buy' || s === 'sell' ? s : 'both'; };
const srcOf = v => { const s = String(v ?? '').trim().toLowerCase(); return SOURCES.includes(s) ? s : 'close'; };
const hexOf = (v, d) => (/^#[0-9a-fA-F]{6}$/.test(String(v ?? '')) ? String(v) : d);
const safeName = (name, fallback) => {
  const s = String(name ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
  return s || fallback || 'CUSTOM INDICATOR';
};

// ---------- validasi spec (satu-satunya sumber kebenaran) ----------
function sanitizeSpec(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const notes = [];

  const lines = (Array.isArray(r.lines) ? r.lines : []).slice(0, 4).map((l, i) => ({
    type: String(l?.type ?? '').toUpperCase() === 'SMA' ? 'SMA' : 'EMA',
    period: clampI(l?.period, 2, 500, 20),
    source: srcOf(l?.source),
    color: hexOf(l?.color, COLORS[i % COLORS.length]),
  }));

  const ov = r.overlays && typeof r.overlays === 'object' ? r.overlays : {};
  const sm = ov.smc && typeof ov.smc === 'object' ? ov.smc : {};
  const sd = ov.snd && typeof ov.snd === 'object' ? ov.snd : {};
  const sr = ov.sr && typeof ov.sr === 'object' ? ov.sr : {};
  const overlays = {
    smc: {
      enabled: asBool(sm.enabled, false),
      fvg: asBool(sm.fvg, true), ob: asBool(sm.ob, true),
      bos: asBool(sm.bos, true), choch: asBool(sm.choch, true),
      eqh: asBool(sm.eqh, false), eql: asBool(sm.eql, false),
      inducement: asBool(sm.inducement, false), premiumDiscount: asBool(sm.premiumDiscount, false),
      swingLen: clampI(sm.swingLen, 2, 15, 5),
    },
    snd: { enabled: asBool(sd.enabled, false) },
    sr: {
      enabled: asBool(sr.enabled, false),
      timeframe: enumOf(sr.timeframe, SR_TF, 'AUTO'),
      maxLevels: clampI(sr.maxLevels, 1, 6, 4),
      pivotLen: clampI(sr.pivotLen, 2, 10, 4),
    },
  };

  const validLine = i => Number.isInteger(i) && i >= 0 && i < lines.length;
  const signals = [];
  const sigIn = Array.isArray(r.signals) ? r.signals.slice(0, 6) : [];
  for (const s of sigIn) {
    const kind = String(s?.kind ?? '').toLowerCase();
    if (kind === 'cross') {
      const fast = Number(s.fast), slow = Number(s.slow);
      if (!validLine(fast) || !validLine(slow) || fast === slow) {
        notes.push('Sinyal cross dilewati: indeks garis tidak valid.');
        continue;
      }
      const fl = s.filterLine == null || s.filterLine === '' ? null : Number(s.filterLine);
      signals.push({ kind: 'cross', fast, slow, direction: dirOf(s.direction), filterLine: validLine(fl) ? fl : null });
    } else if (kind === 'smc_entry') {
      signals.push({
        kind: 'smc_entry',
        zone: enumOf(s.zone, ['OB', 'FVG', 'ANY'], 'ANY'),
        structure: enumOf(s.structure, ['BOS', 'CHOCH', 'ANY'], 'ANY'),
        direction: dirOf(s.direction),
        confirm: String(s.confirm ?? '').toLowerCase() === 'none' ? 'none' : 'candle',
        maxBars: clampI(s.maxBars, 3, 80, 25),
      });
      overlays.smc.enabled = true; // sinyal SMC butuh struktur SMC agar bisa diverifikasi visual
    } else {
      notes.push(`Sinyal "${String(s?.kind ?? '?')}" belum didukung engine dan diabaikan.`);
    }
  }

  // kompatibilitas: skema lama { lines, useSignals } -> cross garis 0 vs 1
  if (!Array.isArray(r.signals) && r.useSignals !== false && lines.length >= 2) {
    signals.push({ kind: 'cross', fast: 0, slow: 1, direction: 'both', filterLine: null });
  }

  const rk = r.risk && typeof r.risk === 'object' ? r.risk : {};
  let tps = (Array.isArray(rk.tps) ? rk.tps : []).map(Number).filter(v => Number.isFinite(v) && v >= 0.5 && v <= 6);
  tps = [...new Set(tps)].sort((a, b) => a - b).slice(0, 3);
  const risk = {
    sl: String(rk.sl ?? '').toLowerCase() === 'zone' ? 'zone' : 'atr',
    atrMult: clampN(rk.atrMult, 0.5, 3, 1.5),
    tps: tps.length ? tps : [1, 2],
  };

  const hasAnything = lines.length || overlays.smc.enabled || overlays.snd.enabled || overlays.sr.enabled || signals.length;
  if (!hasAnything) return { ok: false, reason: 'Skema kosong: tidak ada garis, overlay, atau sinyal yang bisa dibuat dari permintaan ini.' };

  return {
    ok: true,
    spec: { version: 2, lines, overlays, signals: signals.slice(0, 4), risk },
    notes,
    unsupported: Array.isArray(r.unsupported) ? r.unsupported.map(x => String(x)).slice(0, 6) : [],
  };
}

// ---------- deskripsi dibangun dari spec (bukan dari teks AI) ----------
function describeSpec(spec) {
  const LN = l => `${l.type} ${l.period}`;
  const ind = [];
  if (spec.lines.length) ind.push(spec.lines.map(LN).join(' + '));
  const sm = spec.overlays.smc;
  if (sm.enabled) {
    const parts = [sm.ob && 'Order Block', sm.fvg && 'FVG', sm.bos && 'BOS', sm.choch && 'CHoCH',
      (sm.eqh || sm.eql) && 'EQH/EQL', sm.inducement && 'IDM', sm.premiumDiscount && 'Premium/Discount'].filter(Boolean);
    ind.push('SMC (' + (parts.join(', ') || 'struktur') + ')');
  }
  if (spec.overlays.snd.enabled) ind.push('Supply & Demand');
  if (spec.overlays.sr.enabled) ind.push(`Auto S&R (${spec.overlays.sr.timeframe})`);

  const buy = [], sell = [];
  for (const s of spec.signals) {
    if (s.kind === 'cross') {
      const f = LN(spec.lines[s.fast]), l = LN(spec.lines[s.slow]);
      const fl = s.filterLine != null ? spec.lines[s.filterLine] : null;
      if (s.direction !== 'sell') buy.push(`${f} cross up ${l}` + (fl ? ` dan harga di atas ${LN(fl)}` : '') + ' → BUY');
      if (s.direction !== 'buy') sell.push(`${f} cross down ${l}` + (fl ? ` dan harga di bawah ${LN(fl)}` : '') + ' → SELL');
    } else {
      const z = s.zone === 'ANY' ? 'OB/FVG' : s.zone;
      const st = s.structure === 'ANY' ? 'BOS/CHoCH' : s.structure === 'CHOCH' ? 'CHoCH' : 'BOS';
      const conf = s.confirm === 'candle' ? ', konfirmasi candle searah' : '';
      if (s.direction !== 'sell') buy.push(`${st} bullish → harga kembali ke ${z} bullish (≤ ${s.maxBars} candle)${conf} → BUY di tepi atas zona`);
      if (s.direction !== 'buy') sell.push(`${st} bearish → harga kembali ke ${z} bearish (≤ ${s.maxBars} candle)${conf} → SELL di tepi bawah zona`);
    }
  }

  const hasSmc = spec.signals.some(s => s.kind === 'smc_entry');
  const hasCross = spec.signals.some(s => s.kind === 'cross');
  const slParts = [];
  if (hasSmc) slParts.push(spec.risk.sl === 'zone' ? 'SL (OB/FVG): di balik batas jauh zona + 0.1 ATR' : `SL (OB/FVG): entry ∓ ${spec.risk.atrMult} ATR(14)`);
  if (hasCross) slParts.push(`SL (cross): entry ∓ ${spec.risk.atrMult} ATR(14)`);
  const tpTxt = spec.risk.tps.map((r, i) => `TP${i + 1} ${r}R`).join(' • ');
  const riskManagement = [...slParts, tpTxt, 'Hanya sinyal terbaru yang tampil; sinyal lama hilang'].filter(Boolean).join(' • ');

  return {
    indicators: ind.join(' + ') || '-',
    buyCondition: buy.join('  |  ') || 'Tidak ada sinyal BUY',
    sellCondition: sell.join('  |  ') || 'Tidak ada sinyal SELL',
    riskManagement,
  };
}

// ---------- Pine v6 (sebagian; fitur ICT/SMC hanya di Charting Z) ----------
function buildPine(name, spec) {
  const out = ['//@version=6', `indicator("${String(name).replace(/"/g, '')} [Charting Z]", overlay=true)`];
  spec.lines.forEach((l, i) => {
    const fn = l.type === 'SMA' ? 'ta.sma' : 'ta.ema';
    out.push(`ma${i + 1} = ${fn}(${l.source}, ${l.period})`);
    out.push(`plot(ma${i + 1}, "${l.type} ${l.period}", color=${l.color}, linewidth=2)`);
  });
  const crosses = spec.signals.filter(s => s.kind === 'cross');
  if (crosses.length) {
    out.push('buyCond = false', 'sellCond = false');
    for (const s of crosses) {
      const a = `ma${s.fast + 1}`, b = `ma${s.slow + 1}`;
      const fl = s.filterLine != null ? `ma${s.filterLine + 1}` : null;
      if (s.direction !== 'sell') out.push(`buyCond := buyCond or (ta.crossover(${a}, ${b})${fl ? ` and close > ${fl}` : ''})`);
      if (s.direction !== 'buy') out.push(`sellCond := sellCond or (ta.crossunder(${a}, ${b})${fl ? ` and close < ${fl}` : ''})`);
    }
    out.push('plotshape(buyCond, "BUY", shape.labelup, location.belowbar, color.green, text="BUY")');
    out.push('plotshape(sellCond, "SELL", shape.labeldown, location.abovebar, color.red, text="SELL")');
  }
  if (spec.signals.some(s => s.kind === 'smc_entry')) out.push('// Sinyal SMC/ICT (OB/FVG + BOS/CHoCH) hanya tampil di Charting Z; port Pine belum tersedia.');
  if (spec.overlays.smc.enabled) out.push('// Overlay SMC hanya tampil di Charting Z.');
  return out.join('\n');
}

// ---------- prompt untuk Qwen 4 Max ----------
const SYS_SCHEMA = `Anda perancang indikator untuk Charting Z. Ubah permintaan user menjadi SPEC JSON. Jangan menulis kode Pine atau JavaScript.
PRIMITIF YANG DIDUKUNG ENGINE:
- lines (maks 4): {"type":"EMA"|"SMA","period":2-500,"source":"close"|"open"|"high"|"low"|"hl2"|"hlc3","color":"#hex"}
- overlays.smc: {"enabled":bool,"fvg":bool,"ob":bool,"bos":bool,"choch":bool,"eqh":bool,"eql":bool,"inducement":bool,"premiumDiscount":bool,"swingLen":2-15}  (Order Block, FVG, BOS/CHoCH, EQH/EQL, inducement, premium/discount)
- overlays.snd: {"enabled":bool}  (zona supply & demand)
- overlays.sr: {"enabled":bool,"timeframe":"AUTO"|"M15"|"H1"|"H4"|"D1","maxLevels":1-6,"pivotLen":2-10}  (support & resistance)
- signals (maks 4):
  a) {"kind":"cross","fast":<indeks garis>,"slow":<indeks garis>,"direction":"both"|"buy"|"sell","filterLine":<indeks garis atau null>}
     EMA/SMA crossover. filterLine: BUY hanya jika harga di atas garis itu, SELL hanya jika di bawahnya.
  b) {"kind":"smc_entry","zone":"OB"|"FVG"|"ANY","structure":"BOS"|"CHOCH"|"ANY","direction":"both"|"buy"|"sell","confirm":"none"|"candle","maxBars":3-80}
     ICT: setelah BOS/CHoCH searah, harga kembali ke OB/FVG lalu entry di tepi zona.
- risk: {"sl":"zone"|"atr","atrMult":0.5-3,"tps":[rr,...]} maks 3 TP; rr = kelipatan R (1 = 1R, 2 = 1:2).

ATURAN:
1. Ikuti maksud user. Pakai primitif yang sesuai dengan konsep yang disebut (ICT, OB, FVG, BOS, CHoCH, supply demand, EMA cross, S&R, dst.).
2. Jangan menambahkan EMA cross jika user tidak memintanya.
3. Konsep yang tidak ada primitifnya (RSI, MACD, divergence, liquidity sweep, volume, berita, dst.) JANGAN dipaksakan. Tulis di "unsupported" dan pilih primitif terdekat yang relevan.
4. Ikuti angka dari user: "TP 1:2" -> tps [2]; "SL di balik OB" -> sl "zone"; "buy saja" -> direction "buy".
5. name: judul singkat (maks 4 kata) dari maksud user, BUKAN kalimat permintaan.

CONTOH 1 — "EMA 9 cross EMA 21, buy hanya di atas EMA 200":
{"name":"EMA 9/21 Cross Filter 200","summary":"Buy saat EMA 9 menyilang ke atas EMA 21 di atas EMA 200.","lines":[{"type":"EMA","period":9,"source":"close","color":"#38bdf8"},{"type":"EMA","period":21,"source":"close","color":"#fbbf24"},{"type":"EMA","period":200,"source":"close","color":"#a855f7"}],"overlays":{},"signals":[{"kind":"cross","fast":0,"slow":1,"direction":"buy","filterLine":2}],"risk":{"sl":"atr","atrMult":1.5,"tps":[1,2]},"unsupported":[]}

CONTOH 2 — "ICT: setelah BOS/CHoCH entry di OB atau FVG searah, SL di balik OB, TP 1:2":
{"name":"ICT OB FVG Entry","summary":"Entry di OB/FVG setelah BOS/CHoCH searah, SL di balik zona, TP 1:2.","lines":[],"overlays":{"smc":{"enabled":true,"fvg":true,"ob":true,"bos":true,"choch":true,"swingLen":5}},"signals":[{"kind":"smc_entry","zone":"ANY","structure":"ANY","direction":"both","confirm":"candle","maxBars":25}],"risk":{"sl":"zone","atrMult":1.5,"tps":[2]},"unsupported":["Liquidity sweep sebagai syarat entry belum didukung"]}

Balas HANYA JSON valid, tanpa teks lain, dengan kunci: name, summary, lines, overlays, signals, risk, unsupported.`;

async function askAi(system, payload) {
  if (!AI_KEYS.length) return { ok: false, reason: 'API key Qwen belum diatur di server (QWEN_MANUAL_API_KEY).' };
  let reason = 'AI tidak merespons.';
  for (const k of AI_KEYS.slice(0, 2)) {
    try {
      const r = await httpJson(AI_BASE + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: AI_MODEL, max_tokens: 1500, temperature: 0.1,
          messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(payload) }],
        }),
      }, 40000);
      if (!r.ok) { reason = `AI gagal (HTTP ${r.status}).`; continue; }
      const txt = String(r.data?.choices?.[0]?.message?.content || '').replace(/```(?:json)?/gi, '').replace(/```/g, '');
      const a = txt.indexOf('{'), b = txt.lastIndexOf('}');
      if (a >= 0 && b > a) {
        try { return { ok: true, json: JSON.parse(txt.slice(a, b + 1)) }; } catch {}
      }
      reason = 'Jawaban AI bukan JSON yang valid.';
    } catch (e) {
      reason = 'AI timeout / jaringan: ' + (e?.message || 'unknown');
    }
  }
  return { ok: false, reason };
}

// ---------- handler ----------
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-user-email');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') return res.status(200).json({ ok: true, service: 'qwen-strategy', model: AI_MODEL, keys: AI_KEYS.length });
  if (req.method !== 'POST') return res.status(200).json({ ok: false, reason: 'Method not allowed' });

  try {
    let body = req.body || {};
    if (typeof body === 'string') body = JSON.parse(body);
    const email = String(body.email || '').trim().toLowerCase();
    const acc = await checkAccess(email, false);
    if (!acc || !acc.ok) return res.status(200).json({ ok: false, reason: 'Akses: ' + (acc?.key || 'ditolak') });

    if (body.mode === 'compile') {
      const appr = body.approvedSchema && typeof body.approvedSchema === 'object' ? body.approvedSchema : {};
      const s = sanitizeSpec(appr.spec);
      if (!s.ok) return res.status(200).json({ ok: false, reason: s.reason });
      const name = safeName(appr.name, 'CUSTOM INDICATOR');
      const d = describeSpec(s.spec);
      return res.status(200).json({
        ok: true,
        data: { name, summary: String(appr.summary || d.indicators).slice(0, 200), spec: s.spec, pineCode: buildPine(name, s.spec) },
      });
    }

    // mode schema (default)
    const prompt = String(body.prompt || '').trim().slice(0, 600);
    if (!prompt) return res.status(200).json({ ok: false, reason: 'Permintaan indikator masih kosong.' });
    const payload = { permintaan: prompt };
    if (body.revision) {
      payload.revisi = String(body.revision).slice(0, 400);
      if (body.previousSpec && typeof body.previousSpec === 'object') payload.spec_sebelumnya = body.previousSpec;
    }
    const ai = await askAi(SYS_SCHEMA, payload);
    if (!ai.ok) return res.status(200).json({ ok: false, reason: ai.reason });

    const s = sanitizeSpec(ai.json);
    if (!s.ok) return res.status(200).json({ ok: false, reason: s.reason });
    const d = describeSpec(s.spec);
    return res.status(200).json({
      ok: true,
      data: {
        name: safeName(ai.json.name, 'CUSTOM INDICATOR'),
        summary: String(ai.json.summary || '').slice(0, 200),
        indicators: d.indicators,
        buyCondition: d.buyCondition,
        sellCondition: d.sellCondition,
        riskManagement: d.riskManagement,
        notes: [...s.unsupported.map(u => 'Belum didukung: ' + u), ...s.notes],
        spec: s.spec,
      },
    });
  } catch (err) {
    console.error('[qwen-strategy] fatal:', err?.message, err?.stack);
    return res.status(200).json({ ok: false, reason: 'Server error: ' + (err?.message || 'unknown') });
  }
}
