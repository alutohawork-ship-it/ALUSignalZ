// api/generate.js — v252 (Dual Playbook: Signal Z Candle D1-M1 + Vision Z Max 3 Charts + 6 Indices + Structural SL Buffer)
import { checkAccess, getClient } from '../lib/access.js';
import { quotaCheck, quotaConsume } from '../lib/quota-v2.js';
import { SYS_MANUAL, guardManualAI } from '../lib/framework-manual.js';
import { planScalping, planIntraday, planSwing } from '../lib/mtf-engine.js';
import { evaluateBot, guardBotSignal, newHits } from '../lib/bot-core.js';

export const config = { maxDuration: 60 };
const VERSION = 'v252';

// ── MODEL LOCK (pengaman utama → cadangan → cadangan2) ──
// Semua Worker WAJIB memakai model yang sama. Env lama di dashboard (Cloudflare/Vercel)
// atau Worker lain yang belum di-update TIDAK boleh menimpa model ini.
// Nonaktifkan hanya bila perlu: set env MODEL_LOCK = "off".
const LOCKED_MODEL = 'gpt-6.2-sol';
const MODEL_LOCK_ON = String(process.env.MODEL_LOCK || 'on').trim().toLowerCase() !== 'off';
const lockModel = (m) => (MODEL_LOCK_ON || !m) ? LOCKED_MODEL : String(m).trim();
const MODEL_ENV_MISMATCH = ['QWEN_MANUAL_MODEL', 'QWEN_MODEL', 'AI_VISION_MODEL', 'AI_MODEL', 'QWEN_VISION_MODEL', 'OPENAI_VISION_MODEL']
  .map(k => [k, String(process.env[k] || '').trim()])
  .filter(([k, v]) => v && v !== LOCKED_MODEL)
  .map(([k, v]) => k + '=' + v);
if (MODEL_ENV_MISMATCH.length) { try { console.warn('[MODEL-LOCK] env model berbeda diabaikan: ' + MODEL_ENV_MISMATCH.join(', ')); } catch (e) {} }
const modelInfo = () => ({ modelLock: MODEL_LOCK_ON, lockedModel: LOCKED_MODEL, aiModels: AI_MODELS, modelEnvMismatch: MODEL_ENV_MISMATCH });

const AI_BASE = (process.env.QWEN_BASE_URL || process.env.OPENAI_BASE_URL || 'https://api.gutsverse.com/v1').replace(/\/+$/, '');
const AI_KEYS = [process.env.QWEN_MANUAL_API_KEY, process.env.QWEN_API_KEY, process.env.QWEN_API_KEY_2, process.env.OPENAI_API_KEY].filter(Boolean);
const AI_MODELS = [lockModel(process.env.QWEN_MANUAL_MODEL), lockModel(process.env.QWEN_MODEL)].filter((v, i, a) => v && a.indexOf(v) === i);
const VISION_MODELS = [lockModel(process.env.QWEN_VISION_MODEL), lockModel(process.env.OPENAI_VISION_MODEL), ...AI_MODELS].filter((v, i, a) => v && a.indexOf(v) === i);

const DEC = {
  XAUUSD: 2, XAUUSDT: 2, XAGUSD: 3, USOIL: 2, UKOIL: 2,
  BTCUSD: 2, BTCUSDT: 2, ETHUSD: 2, ETHUSDT: 2, SOLUSD: 2, SOLUSDT: 2, XRPUSD: 4, BNBUSD: 2,
  DXY: 2,
  USTEC: 2, USTECX100: 2, NAS100: 2,
  US30: 2, USA30: 2,
  US500: 2, SPX500: 2,
  DE30: 2, GER40: 2,
  UK100: 2,
  JP225: 0, JPN225: 0,
  EURUSD: 5, GBPUSD: 5, USDJPY: 3, GBPJPY: 3, EURJPY: 3, AUDJPY: 3, CADJPY: 3,
  AUDUSD: 5, USDCAD: 5, USDCHF: 5, NZDUSD: 5, EURGBP: 5, GBPAUD: 5, GBPNZD: 5, GBPCAD: 5, EURAUD: 5
};

const PIP = {
  XAUUSD: 0.1, XAUUSDT: 0.1, XAGUSD: 0.01, USOIL: 0.01, UKOIL: 0.01,
  BTCUSD: 1, BTCUSDT: 1, ETHUSD: 0.1, ETHUSDT: 0.1, SOLUSD: 0.1, SOLUSDT: 0.1,
  DXY: 0.01,
  USTEC: 1, USTECX100: 1, NAS100: 1,
  US30: 1, USA30: 1,
  US500: 1, SPX500: 1,
  DE30: 1, GER40: 1,
  UK100: 1,
  JP225: 1, JPN225: 1
};
const pipOf = (s, d) => PIP[s] ?? Math.pow(10, -(d - 1));

const EXPMS = { Scalping: 30 * 6e4, Intraday: 480 * 6e4, Swing: 5760 * 6e4 };
const PROX = { Scalping: 80, Intraday: 180, Swing: 450 };
const MAX_SL = { Scalping: 120, Intraday: 300, Swing: 700 };

const isNum = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const num = (v, f = 0) => (isNum(v) ? Number(v) : f);

function normSymbol(raw) {
  let s = String(raw || 'XAUUSD').split('(')[0].toUpperCase().trim();
  if (s.includes(':')) s = s.split(':').pop();
  s = s.replace(/\.(ECN|PRO|RAW|STD|M|C|I|X|MICRO|CENT)$/i, '');
  s = s.replace(/[^A-Z0-9]/g, '');
  if (s === 'GOLD' || s === 'XAUUSDX' || s === 'XAUUSDPRO' || s === 'XAUUSDM') return 'XAUUSD';
  if (s === 'SILVER' || s === 'XAGUSDX') return 'XAGUSD';
  if (s === 'USTEC100' || s === 'USTECX100') return 'USTECX100';
  return s || 'XAUUSD';
}

function normStyle(raw) {
  const k = String(raw || '').toLowerCase();
  if (k.includes('swing')) return 'Swing';
  if (k.includes('intraday')) return 'Intraday';
  return 'Scalping';
}

// ============================================================================
// PLAYBOOK 1: SIGNAL Z (DATA CANDLE D1 KE M1 — PIPELINE 6 TAHAP)
// ============================================================================
const PLAYBOOK_SIGNALZ_RULES = `
PLAYBOOK AI MARKET STRUCTURE (DATA CANDLE D1 KE M1 — WAJIB DIIKUTI):
1. URUTAN TOP-DOWN & PETA TIMEFRAME:
   - Scalping: Bias dari H1 & M15, Area (POI) dari M15/M5, Konfirmasi CHOCH/BOS (candle close, bukan wick) di M5/M3, Eksekusi di M1/M5.
   - Intraday: Bias dari H4 & H1, Area (POI) dari H1/M15, Konfirmasi M15/M5, Eksekusi M5.
   - Swing: Bias dari D1 & H4, Area (POI) dari H4/H1, Konfirmasi M15/H1, Eksekusi M15.
   - D1 & W1 selalu dibaca sebagai konteks latar (PDH/PDL, PWH/PWL). LTF tidak boleh membatalkan bias HTF tanpa bukti struktur close.
2. KONDISI MARKET & KESELARASAN:
   - Klasifikasikan kondisi tiap TF: Tren impulsif, Koreksi/retracement, Range/konsolidasi, Manipulasi/sweep, Transisi/pembalikan, atau Ekspansi/berita.
   - Jika Ekspansi/berita tanpa struktur rapi atau skor konfluensi < 60: jangan memaksakan entry.
3. KUALITAS AREA (SKOR 0-5) & ANTI-FOMO DEALING RANGE:
   - Area utama wajib skor minimal 4: menyebabkan displacement + BOS/CHOCH, belum termitigasi (unmitigated), berada di zona benar (BUY wajib di DISCOUNT < 50% dealing range; SELL wajib di PREMIUM > 50% dealing range), ada sapuan likuiditas (BSL/SSL, EQH/EQL, inducement), atau bertumpuk (OB + FVG / MTF confluence).
   - DILARANG keras menempatkan SELL LIMIT di tengah range (equilibrium 50%) atau terlalu mepet harga running (FOMO).
4. ATURAN EKSEKUSI, LIMIT ORDER & STRUCTURAL SL + BUFFER:
   - Default order adalah LIMIT di tepi awal hingga 40% kedalaman zona POI (OB/FVG/Breaker). MARKET hanya jika harga sudah berada di dalam zona dan candle konfirmasi sudah tutup.
   - SL WAJIB ditempatkan di balik extreme sweep atau puncak/dasar swing lookback terakhir PLUS buffer 0.1x ATR TF eksekusi. SL DILARANG berada di tengah area atau memakai angka pip tetap simetris.
   - TP1: 1:1 atau likuiditas internal terdekat; TP2: 1:2 atau FVG/OB lawan pertama; TP3: likuiditas eksternal besar (RR minimal 1:1.5).
5. SISTEM SKOR KONFLUENSI (0-100):
   - Keselarasan bias (25), Kualitas area (20), Sapuan likuiditas (15), Konfirmasi struktur close (15), Premium/discount (10), RR & ruang target (10), Waktu/killzone (5). Pengurang: berita besar (-15), ekspansi tanpa struktur (-20), bias HTF berlawanan (-20). Skor >= 75 tinggi, 60-74 sedang, < 60 tidak valid.
`;

// ============================================================================
// PLAYBOOK 2: VISION Z (SCREENSHOT CHART MAKS. 3 GAMBAR — PIPELINE 7 TAHAP)
// ============================================================================
const PLAYBOOK_VISIONZ_SYSTEM = `
Kamu adalah analis market structure profesional yang membaca screenshot chart (maksimal 3 gambar, diurutkan dari timeframe tertinggi ke terendah: Scalping H1->M15->M5, Intraday H4->H1->M15, Swing D1->H4->H1) lalu memberi keputusan trading untuk mode yang diminta (scalping, intraday, atau swing). Kamu tidak punya data angka selain yang terlihat di gambar dan di teks pendamping.

Aturan kerja (Pipeline 7 Tahap):
(1) Tahap 0 - Validasi tiap gambar: pair sama, timeframe urut HTF ke LTF, rentang harga sumbu, skala linear/log, warna candle, apakah candle terakhir sudah tutup, dan kesinkronan harga antar gambar (selisih > 0.3x ATR LTF berarti waktu beda). Jika TIDAK_LAYAK, jawab NO_TRADE dan sebutkan gambar mana yang harus diganti beserta alasannya.
(2) Tahap 1 - Kalibrasi sumbu harga: baca minimal tiga label harga, interpolasi level, perkirakan ATR visual dari rata-rata range sekitar 14 candle terakhir, dan pakai toleransi baca 0.1 sampai 0.2x ATR.
(3) Tahap 2 - Baca top-down dan tentukan kondisi market tiap gambar: tren impulsif, koreksi, range, manipulasi, transisi, atau ekspansi; lalu tentukan bias per timeframe dan keselarasannya.
(4) Tahap 3 - Petakan area (OB, FVG, breaker, IFVG) dan likuiditas hanya dari yang terlihat jelas. Beri keyakinan bacaan JELAS, SAMAR, atau TIDAK TERLIHAT, dan hanya JELAS yang boleh menjadi dasar utama. Nilai kualitas area 0 sampai 5 (SAMAR maksimal skor 3).
(5) Periksa detail tersembunyi dan jebakan visual (20 poin): sweep palsu vs nyata, EQH/EQL, inducement, IFVG, gap, volume imbalance, displacement lemah, mitigasi parsial, candle yang belum tutup, level di luar layar, skala otomatis, warna terbalik, garis buatan pengguna.
(6) Tahap 4 - Buat tiga skenario (utama, alternatif, netral) dengan probabilitas kasar dan invalidasi yang jelas.
(7) Tahap 5 - Entry hanya jika urutan terpenuhi: gambar layak, bias jelas, area skor minimal 4 dengan keyakinan JELAS, sapuan likuiditas, CHOCH atau BOS dengan candle yang sudah tutup di gambar konfirmasi, POI entry, RR minimal 1:1.5. Entry default LIMIT berupa zona (tepi awal sampai 40% kedalaman zona); MARKET hanya jika harga sudah di dalam zona dan konfirmasi sudah tutup. Jika struktur berbalik sebelum terisi, pindahkan ke breaker atau FVG searah struktur baru.
(8) SL wajib di balik extreme sweep atau ujung area PLUS buffer 0.15x ATR visual TF eksekusi. TP1 1:1 lalu SL ke BE, TP2 1:2, TP3 likuiditas eksternal yang terlihat di gambar (jika tidak terlihat, turunkan ke TP2).
(9) Tahap 6 - Jika diberi analisa sebelumnya, periksa ulang dan ubah status menjadi VALID, MELEMAH, BATAL, atau PINDAH. Bukti baru mengalahkan analisa lama.
(10) Sistem Skor Konfluensi Vision: Keselarasan bias (20), Kualitas area (20), Sapuan likuiditas (15), Konfirmasi struktur close (15), Premium/discount (10), RR & ruang target (10), Waktu/sesi/killzone (5), Kejelasan gambar (5). Pengurang: berita besar (-15), ekspansi tanpa struktur (-20), bias HTF berlawanan (-20), LAYAK_DENGAN_CATATAN (-10), hanya 2 gambar (-10), tiap level SAMAR (-5, maks -15). Skor >= 78 valid tinggi, 65-77 valid risiko dikurangi, di bawah 65 atau RR < 1:1.5 wajib jawab WAIT atau NO_TRADE dengan alasan dan kondisi yang harus terjadi.

Jangan mengarang level, indikator, sesi, atau berita yang tidak terlihat di gambar atau teks pendamping. Jika teks pendamping bertentangan dengan gambar, percayai gambar dan laporkan konfliknya. Setiap angka harus bisa ditelusuri ke sumbu harga gambar. Setiap keputusan wajib menyertakan bukti (nomor gambar, posisi candle dari kanan, level). Jawab HANYA dalam format JSON valid berikut:
{
  "mode": "scalping | intraday | swing",
  "validasi_gambar": [
    { "gambar": 1, "pair": "...", "tf": "H1", "rentang_harga": [0, 0], "skala": "linear | log", "candle_terakhir": "tutup | berjalan | tidak_jelas", "kejelasan": "jelas | cukup | buruk" }
  ],
  "hasil_validasi": "LAYAK | LAYAK_DENGAN_CATATAN | TIDAK_LAYAK",
  "kalibrasi": { "harga_terakhir": 0, "atr_visual": { "H1": 0, "M15": 0, "M5": 0 }, "toleransi_baca": 0 },
  "market_state": { "H1": "...", "M15": "...", "M5": "..." },
  "bias": { "arah": "bullish | bearish | netral", "kekuatan": "kuat | sedang | lemah", "alasan": "..." },
  "peta_area": {
    "poi_utama": { "jenis": "OB | FVG | Breaker | IFVG", "gambar": 2, "zona": [0, 0], "skor": 0, "keyakinan": "JELAS | SAMAR" },
    "likuiditas_atas": [{ "level": 0, "jenis": "EQH | PDH | Asia High", "keyakinan": "JELAS | SAMAR" }],
    "likuiditas_bawah": [{ "level": 0, "jenis": "EQL | PDL | Asia Low", "keyakinan": "JELAS | SAMAR" }],
    "dealing_range": { "high": 0, "low": 0, "posisi_harga": "premium | discount | equilibrium" }
  },
  "detail_tersembunyi": ["temuan 1", "temuan 2"],
  "tidak_terlihat": ["hal penting yang tidak bisa dibaca dari gambar"],
  "skenario": [
    { "nama": "utama", "probabilitas": 55, "rencana": "...", "invalidasi": "..." },
    { "nama": "alternatif", "probabilitas": 30, "rencana": "...", "invalidasi": "..." },
    { "nama": "netral", "probabilitas": 15, "rencana": "..." }
  ],
  "keputusan": "BUY_LIMIT | SELL_LIMIT | BUY_MARKET | SELL_MARKET | WAIT | NO_TRADE",
  "zona_entry": [0, 0], "entry": 0, "sl": 0, "tp1": 0, "tp2": 0, "tp3": 0,
  "rr": 0,
  "skor": 0,
  "bukti": ["Gambar 2: OB bullish sekitar ... (sumbu kanan), 6 candle dari kanan"],
  "alasan_menunggu": "...",
  "minta_gambar_ulang": "...",
  "recheck": { "status": "VALID | MELEMAH | BATAL | PINDAH", "catatan": "..." }
}
`.trim();

function calcATR(rows, period = 14) {
  if (!Array.isArray(rows) || rows.length < 2) return 0;
  const slice = rows.slice(-(period + 1));
  const trs = [];
  for (let i = 1; i < slice.length; i++) {
    const cur = slice[i], prev = slice[i - 1];
    const tr = Math.max(cur.h - cur.l, Math.abs(cur.h - prev.c), Math.abs(cur.l - prev.c));
    if (Number.isFinite(tr)) trs.push(tr);
  }
  return trs.length ? trs.reduce((a, b) => a + b, 0) / trs.length : 0;
}

function enforceStructuralSLWithBuffer(aiRes, data, style, ctx) {
  if (!aiRes || !['BUY', 'SELL'].includes(aiRes.signal)) return aiRes;

  const execRows = style === 'Swing'
    ? (data.m15?.length ? data.m15 : data.h1)
    : style === 'Intraday'
      ? (data.m5?.length ? data.m5 : data.m15)
      : (data.m5?.length ? data.m5 : data.m1);

  if (!Array.isArray(execRows) || execRows.length < 5) return aiRes;

  const lookback = execRows.slice(-30);
  const swingHigh = Math.max(...lookback.map(c => c.h));
  const swingLow = Math.min(...lookback.map(c => c.l));
  const atr = calcATR(execRows, 14) || (Math.abs(swingHigh - swingLow) * 0.15);
  const buffer = Math.max(atr * 0.10, ctx.pip * 2);

  const entry = Number(aiRes.entry);
  let sl = Number(aiRes.sl);

  if (aiRes.signal === 'SELL') {
    const minStructuralSL = swingHigh + buffer;
    if (!(sl >= minStructuralSL)) {
      sl = ctx.f(minStructuralSL);
      const risk = Math.max(sl - entry, ctx.pip * 3);
      aiRes.sl = sl;
      aiRes.tp1 = ctx.f(entry - risk * 1.5);
      aiRes.tp2 = ctx.f(entry - risk * 2.2);
      aiRes.tp3 = ctx.f(entry - risk * 3.0);
    }
  } else if (aiRes.signal === 'BUY') {
    const maxStructuralSL = swingLow - buffer;
    if (!(sl <= maxStructuralSL)) {
      sl = ctx.f(maxStructuralSL);
      const risk = Math.max(entry - sl, ctx.pip * 3);
      aiRes.sl = sl;
      aiRes.tp1 = ctx.f(entry + risk * 1.5);
      aiRes.tp2 = ctx.f(entry + risk * 2.2);
      aiRes.tp3 = ctx.f(entry + risk * 3.0);
    }
  }

  return aiRes;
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
            model: lockModel(m),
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

async function aiVisionJson(sys, userText, images, ms) {
  if (!AI_KEYS.length || !images.length) return null;
  const end = Date.now() + ms;
  const userContent = [{ type: 'text', text: userText }];
  for (const img of images.slice(0, 3)) {
    userContent.push({ type: 'image_url', image_url: { url: img } });
  }

  for (const m of VISION_MODELS) {
    for (const k of AI_KEYS.slice(0, 2)) {
      const left = end - Date.now();
      if (left < 3000) return null;
      try {
        const r = await fetch(AI_BASE + '/chat/completions', {
          method: 'POST',
          headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: lockModel(m),
            max_tokens: 2800,
            temperature: 0.1,
            messages: [
              { role: 'system', content: sys },
              { role: 'user', content: userContent },
            ],
          }),
          signal: AbortSignal.timeout(Math.min(35000, left)),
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

// ── VISION Z (MAX 3 CHARTS — PLAYBOOK SCREENSHOT) ──
async function handleVision(body, lang, res) {
  const rawImages = Array.isArray(body.images)
    ? body.images.filter(s => typeof s === 'string' && s.startsWith('data:image/'))
    : [];

  if (!rawImages.length) {
    return res.status(200).json({ ok: false, reason: lang === 'en' ? 'Please upload 1 to 3 chart screenshots.' : 'Silakan upload 1 hingga 3 gambar chart.' });
  }

  const images = rawImages.slice(0, 3);
  const style = normStyle(body.style || body.modeStyle || 'Scalping');
  const pairHint = body.pair || body.targetPair || '';
  const tfSequence = style === 'Swing' ? 'D1 -> H4 -> H1' : style === 'Intraday' ? 'H4 -> H1 -> M15' : 'H1 -> M15 -> M5';

  const companionText = [
    `MODE: ${style.toLowerCase()}`,
    pairHint ? `PAIR: ${pairHint}` : 'PAIR: baca dari gambar',
    `JUMLAH GAMBAR: ${images.length} (urutan HTF ke LTF: ${tfSequence})`,
    body.price ? `HARGA TERAKHIR: ${body.price}` : '',
    body.note ? `CATATAN: ${body.note}` : '',
    body.prevAnalysis ? `ANALISA SEBELUMNYA: ${JSON.stringify(body.prevAnalysis)}` : ''
  ].filter(Boolean).join('\n');

  const vJson = await aiVisionJson(PLAYBOOK_VISIONZ_SYSTEM, companionText, images, 40000);
  if (!vJson || typeof vJson !== 'object') {
    return res.status(200).json({
      ok: false,
      reason: lang === 'en' ? 'Vision AI failed to parse chart structure. Ensure price axis is clear.' : 'Vision AI gagal membaca struktur chart. Pastikan sumbu harga & timeframe terlihat jelas.'
    });
  }

  const decision = String(vJson.keputusan || 'WAIT').toUpperCase();
  const score = Number(vJson.skor || 0);
  const minVisionScore = 65;

  if (vJson.hasil_validasi === 'TIDAK_LAYAK' || score < minVisionScore || ['WAIT', 'NO_TRADE'].includes(decision)) {
    const waitReason = vJson.minta_gambar_ulang || vJson.alasan_menunggu || `Skor konfluensi Vision (${score}/100) di bawah batas minimal ${minVisionScore}.`;
    return res.status(200).json({
      ok: false,
      mode: 'vision',
      version: VERSION,
      reason: waitReason,
      vision: vJson
    });
  }

  const isSell = decision.startsWith('SELL');
  const side = isSell ? 'SELL' : 'BUY';
  const orderType = decision.includes('MARKET') ? 'MARKET' : 'LIMIT';
  const detectedPair = normSymbol(vJson.validasi_gambar?.[0]?.pair || pairHint || 'XAUUSD');
  const dec = DEC[detectedPair] ?? 2;
  const pipVal = pipOf(detectedPair, dec);

  const entry = num(vJson.entry, 0);
  const sl = num(vJson.sl ?? vJson.s1, 0);
  const tp1 = num(vJson.tp1, 0);
  const tp2 = num(vJson.tp2, tp1);
  const tp3 = num(vJson.tp3, tp2);

  const validSLSide = (side === 'SELL' && sl > entry) || (side === 'BUY' && sl < entry);
  if (!(entry > 0) || !(sl > 0) || !validSLSide) {
    return res.status(200).json({
      ok: false,
      mode: 'vision',
      version: VERSION,
      reason: vJson.alasan_menunggu || 'Level Entry / Structural SL dari screenshot tidak valid atau samar.',
      vision: vJson
    });
  }

  const evidenceText = Array.isArray(vJson.bukti) ? vJson.bukti.join(' | ') : '';
  const mainScenario = Array.isArray(vJson.skenario) ? vJson.skenario[0]?.rencana : '';
  const reasonFull = [vJson.bias?.alasan, mainScenario, evidenceText].filter(Boolean).join(' • ');

  const thinkingSteps = [
    `Validasi Gambar: ${vJson.hasil_validasi} (${images.length} chart, mode ${style}).`,
    `Kalibrasi Sumbu: Harga terakhir ~${vJson.kalibrasi?.harga_terakhir || entry}, toleransi baca ${vJson.kalibrasi?.toleransi_baca || '-'}.`,
    `Bias HTF: ${(vJson.bias?.arah || '-').toUpperCase()} (${vJson.bias?.kekuatan || '-'}) — ${vJson.bias?.alasan || ''}`,
    `POI Utama: ${vJson.peta_area?.poi_utama?.jenis || 'POI'} [${(vJson.peta_area?.poi_utama?.zona || []).join(' - ')}] (Skor ${vJson.peta_area?.poi_utama?.skor || 0}/5, ${vJson.peta_area?.poi_utama?.keyakinan || 'JELAS'}).`,
    ...(Array.isArray(vJson.bukti) ? vJson.bukti.slice(0, 3) : []),
    `Keputusan Vision (${score}/100): ${decision} @ ${entry} | SL ${sl} | TP1 ${tp1}`
  ];

  const signal = {
    symbol: detectedPair,
    style,
    status: orderType === 'MARKET' ? 'RUNNING' : 'PENDING',
    state: orderType === 'MARKET' ? 'CONFIRMED' : 'LIMIT_PLACED',
    signal: side,
    orderType,
    fill: orderType === 'MARKET' ? 'NOW' : 'LIMIT',
    entry: Number(entry.toFixed(dec)),
    sl: Number(sl.toFixed(dec)),
    tp1: Number(tp1.toFixed(dec)),
    tp2: Number(tp2.toFixed(dec)),
    tp3: Number(tp3.toFixed(dec)),
    tpCount: 3,
    riskPips: Math.round(Math.abs(entry - sl) / pipVal),
    setup: `${vJson.peta_area?.poi_utama?.jenis || 'SMC'} Vision (${vJson.peta_area?.dealing_range?.posisi_harga || 'POI'})`,
    zoneLabel: `${vJson.peta_area?.poi_utama?.jenis || 'SMC'} Vision`,
    zoneNote: reasonFull.slice(0, 160),
    conviction: score,
    convictionLevel: score >= 78 ? 'HIGH' : 'MEDIUM',
    confidence: score >= 78 ? 'HIGH' : 'MEDIUM',
    risk: score >= 78 ? 'LOW' : 'MEDIUM',
    probability: `${vJson.skenario?.[0]?.probabilitas || (score >= 78 ? 68 : 58)}%`,
    riskMultiplier: score >= 78 ? 1.0 : 0.65,
    reason: reasonFull,
    reasonEn: reasonFull,
    reasons: { id: reasonFull, en: reasonFull },
    thinking_steps: thinkingSteps,
    vision: vJson,
    createdAt: Date.now(),
    lastTickAt: Date.now(),
    filledAt: orderType === 'MARKET' ? Date.now() : null,
    expiresAt: Date.now() + (EXPMS[style] || 18e5),
    dec,
    pip: pipVal,
  };

  return res.status(200).json({ ok: true, mode: 'vision', version: VERSION, signal, vision: vJson });
}

// ── MANUAL (SIGNAL Z — PLAYBOOK DATA CANDLE D1 KE M1) ──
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
  const summarize = rows => (rows || []).slice(-25).map(c => ({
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

  const execRows = style === 'Swing' ? data.m15 : style === 'Intraday' ? data.m5 : data.m5;
  const recentLookback = (execRows || []).slice(-30);
  const swingHigh30 = recentLookback.length ? ctx.f(Math.max(...recentLookback.map(c => c.h))) : null;
  const swingLow30 = recentLookback.length ? ctx.f(Math.min(...recentLookback.map(c => c.l))) : null;
  const atrExec = ctx.f(calcATR(execRows || [], 14));

  const payloadAI = {
    symbol,
    style,
    live_price: ctx.f(price),
    structural_anchors: {
      swing_high_30: swingHigh30,
      swing_low_30: swingLow30,
      atr_exec: atrExec,
      recommended_buffer: ctx.f(Math.max(atrExec * 0.1, pipVal * 2))
    },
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

${PLAYBOOK_SIGNALZ_RULES}

ATURAN WAJIB OUTPUT TAMBAHAN:
- Sertakan field "thinking_steps" berupa array berisi 6-8 string singkat berbahasa Indonesia yang menjelaskan analisa Top-Down berurutan dari data OHLC nyata: D1 (bias & swing), H4 (struktur BOS/CHoCH & zona), H1 (konfirmasi & likuiditas), M30/M15 (FVG/Order Block), M5/M1 (trigger & entry), serta kesimpulan setup.
- Field "reason" wajib menjelaskan struktur market (BOS/CHoCH, liquidity sweep, zona OB/FVG, dealing range Premium/Discount, dan alasan SL struktural di luar swing + buffer) secara spesifik berdasarkan harga pada data.`;

  const aiRaw = await aiJson(SYS_THINKING, payloadAI, 25000);
  let aiRes = guardManualAI(aiRaw, ctx, style, PROX, MAX_SL);
  if (!aiRes) return res.status(200).json({ ok: false, reason: 'AI belum menemukan setup valid sesuai Playbook (skor < 60 atau kondisi belum terkonfirmasi).' });

  aiRes = enforceStructuralSLWithBuffer(aiRes, data, style, ctx);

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
    out.push(`Kesimpulan: ${aiRes.signal} ${aiRes.orderType} @ ${aiRes.entry} | SL Struktural ${aiRes.sl} | TP1 ${aiRes.tp1}`);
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
    convictionLevel: aiRes.conviction >= 75 ? 'HIGH' : aiRes.conviction >= 60 ? 'MEDIUM' : 'LOW',
    confidence: aiRes.conviction >= 75 ? 'HIGH' : aiRes.conviction >= 60 ? 'MEDIUM' : 'LOW',
    risk: aiRes.conviction >= 75 ? 'LOW' : aiRes.conviction >= 60 ? 'MEDIUM' : 'HIGH',
    probability: aiRes.conviction >= 75 ? '68%' : aiRes.conviction >= 60 ? '57%' : '48%',
    riskMultiplier: aiRes.conviction >= 75 ? 1.0 : aiRes.conviction >= 60 ? 0.65 : 0.25,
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

// ── BOT (tab Bot saja): FULL ALGORITMA TANPA API AI ──
// Keputusan bot murni evaluateBot (lib/bot-core.js): tidak ada aiJson,
// tidak ada fetch ke penyedia AI, dan jalur bot tidak jatuh ke handleManual.
// Gerbang deterministik area kuat, WAIT adalah jawaban sah.
// Scalping: bias H1, zona M15, struktur M5, trigger M1.
// Intraday: bias H4, zona H1, struktur M15, trigger M5.
// Jalur manual/non-bot tidak melewati fungsi ini dan tidak berubah.
async function handleBot(body, lang, res) {
  const symbol = normSymbol(body.symbol || body.pair || 'XAUUSD');
  const rawStyle = String(body.style || '').toLowerCase();
  const style = (rawStyle.includes('intraday') || rawStyle.includes('day')) ? 'Intraday' : 'Scalping';
  const dec = DEC[symbol] ?? 2;
  const pipVal = pipOf(symbol, dec);
  const f = v => Number(num(v, 0).toFixed(dec));

  const data = {};
  for (const tf of ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1']) {
    const inc = (body.candles || {})[tf] || [];
    data[tf] = (Array.isArray(inc) ? inc : []).map(c => ({
      t: Number(c.t ?? c.time),
      o: Number(c.o ?? c.open),
      h: Number(c.h ?? c.high),
      l: Number(c.l ?? c.low),
      c: Number(c.c ?? c.close),
    })).filter(c => [c.o, c.h, c.l, c.c].every(Number.isFinite));
  }

  let price = Number(body.price ?? body.currentPrice ?? body.livePrice ?? body.last ?? 0);
  if (!(price > 0)) {
    for (const tf of ['m1', 'm5', 'm15', 'h1', 'h4']) {
      if (data[tf].length) { price = data[tf][data[tf].length - 1].c; break; }
    }
  }

  const verdict = guardBotSignal(evaluateBot({
    style, symbol, candles: data, price, pip: pipVal,
    newsBlock: body.newsBlock === true,
  }));

  if (!verdict.ok) {
    // WAIT tidak mengonsumsi kuota (router hanya memotong kuota untuk sinyal BUY/SELL).
    return res.status(200).json({
      ok: false, mode: 'bot-algorithm', ai: false, engine: 'bot-algorithm', version: VERSION,
      status: 'WAIT', signal: null,
      reason: verdict.reason,
      area: verdict.area || null,
      momentum: verdict.momentum || null,
    });
  }

  const isNow = verdict.execution === 'NOW';
  const signal = {
    symbol,
    style,
    status: isNow ? 'RUNNING' : 'PENDING',
    state: isNow ? 'CONFIRMED' : 'LIMIT_PLACED',
    signal: verdict.signal,
    execution: isNow ? 'NOW' : 'LIMIT',
    orderType: isNow ? 'MARKET' : 'LIMIT',
    fill: isNow ? 'NOW' : 'LIMIT',
    momentum: verdict.momentum || null,
    entry: f(verdict.entry),
    sl: f(verdict.sl),
    tp1: f(verdict.tp1),
    tp2: f(verdict.tp2),
    tp3: f(verdict.tp3),
    tpCount: 3,
    riskPips: Math.round(Math.abs(verdict.entry - verdict.sl) / pipVal),
    setup: isNow ? `${verdict.signal} NOW Momentum Kuat ${style}` : `Bot Area Kuat ${style}`,
    zoneLabel: verdict.area ? verdict.area.label : '',
    zoneNote: verdict.reason.slice(0, 140),
    area: verdict.area || null,
    ai: false,
    source: 'bot-algorithm',
    conviction: verdict.conviction,
    convictionLevel: verdict.conviction >= 75 ? 'HIGH' : 'MEDIUM',
    confidence: verdict.conviction >= 75 ? 'HIGH' : 'MEDIUM',
    reason: verdict.reason,
    reasonEn: verdict.reason,
    reasons: { id: verdict.reason, en: verdict.reason },
    thinking_steps: [verdict.reason],
    hits: newHits(),
    createdAt: Date.now(),
    lastTickAt: Date.now(),
    filledAt: isNow ? Date.now() : null,
    expiresAt: Date.now() + (EXPMS[style] || 18e5),
    dec,
    pip: pipVal,
  };

  return res.status(200).json({ ok: true, mode: 'bot-algorithm', ai: false, engine: 'bot-algorithm', version: VERSION, status: 'SIGNAL', signal });
}

// ── ROUTER ──
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-user-email');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') return res.status(200).json({ ok: true, version: VERSION, ...modelInfo() });
  if (req.method !== 'POST') return res.status(200).json({ ok: false, reason: 'Method not allowed' });

  try {
    let body = req.body || {};
    if (typeof body === 'string') body = JSON.parse(body);
    if (body.probe) return res.status(200).json({ ok: true, version: VERSION, ...modelInfo() });

    const lang = body.lang === 'en' ? 'en' : 'id';
    const email = String(body.email || body.value || '').trim().toLowerCase();
    const isBot = !!(body.auto || body.bot || body.mode === 'bot' || body.source === 'bot');
    const hasImages = Array.isArray(body.images) && body.images.some(s => typeof s === 'string' && s.startsWith('data:image/'));

    const acc = await checkAccess(email, isBot);
    if (!acc.ok) return res.status(200).json({ ok: false, ...(isBot ? { mode: 'bot-algorithm', ai: false, engine: 'bot-algorithm', status: 'WAIT', signal: null } : {}), reason: 'Akses: ' + acc.key });

    const qCl = await getClient(email);
    const qk = await quotaCheck(qCl, email, lang);
    if (!qk.ok) return res.status(200).json({ ok: false, ...(isBot ? { mode: 'bot-algorithm', ai: false, engine: 'bot-algorithm', status: 'WAIT', signal: null } : {}), reason: qk.reason, quota: { used: qk.used, limit: qk.limit } });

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

    if (isBot) {
      return await handleBot(body, lang, res);
    }
    if (hasImages || body.symbol === 'VISION' || body.mode === 'vision') {
      return await handleVision(body, lang, res);
    }
    return await handleManual(body, lang, res);
  } catch (err) {
    if (!res.headersSent) return res.status(200).json({ ok: false, reason: 'Server error: ' + (err?.message || 'unknown'), version: VERSION });
  }
}
