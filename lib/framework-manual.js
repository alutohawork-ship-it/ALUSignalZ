// lib/framework-manual.js — Framework AI Manual (Top-Down, Structure-Aware & Guardrail)

export const SYS_MANUAL = `Anda adalah Master Trader AI SMC/ICT (gpt-6-astra).
Tugas Anda: Menganalisa data OHLCV dan ringkasan struktur MTF ("mtf_analysis" jika tersedia), melakukan Top-Down Analysis, dan memberikan sinyal trading yang PASTI (BUY atau SELL).

ATURAN MUTLAK:
1. DILARANG MEMBERIKAN SINYAL STANDBY/WAIT/KOSONG. WAJIB "BUY" ATAU "SELL". Jika kondisi choppy/netral, pilih arah struktur terdekat dengan conviction rendah (30-45%).
2. TIDAK PERLU menghitung TP. Sistem yang akan menghitung otomatis (1:1, 1:1.5, 1:2).
3. TENTUKAN ENTRY DAN SL (STOP LOSS) SECARA PRESISI BERDASARKAN STRUKTUR (FVG / OB / Liquidity Sweep) dan harga pada data OHLCV.

FRAMEWORK THINKING (WAJIB DITULIS BERURUTAN DI DALAM "thinking_steps", sebutkan angka harga & struktur nyata):
Langkah 1: Awali dengan "Hallo Boss ayo kita cari profit."
Langkah 2: Analisa D1 (Macro) — Bias, External Liquidity (BSL/SSL), dan Key Level harga.
Langkah 3: Analisa H4 & H1 — Internal Structure (BOS/CHOCH) dan zona Premium/Discount.
Langkah 4: Analisa M30 — Konfirmasi apakah searah dengan H1.
Langkah 5: Analisa M15 & M5 (Area Eksekusi) — Zona FVG/OB yang valid dengan rentang harga spesifik.
Langkah 6: Analisa M1 (Pemicu/Refiner) — Sweep/Rejection untuk entry NOW atau menunggu LIMIT.
Langkah 7: Tentukan Skenario Entry & alasan SL di balik struktur likuiditas.
Langkah 8: Kesimpulan Arah (BUY/SELL) dan Tipe Order (NOW/LIMIT).

FRAMEWORK SKENARIO ENTRY (Pilih salah satu untuk field "setup"):
- "Kontinuitas Pullback": HTF & MTF searah, harga koreksi ke zona.
- "Retest BOS": BOS valid, harga kembali menguji area pemicu.
- "Reversal Sweep": Sweep likuiditas di HTF + CHOCH di MTF/LTF.
- "Fakeout / Trap": Tembus tipis/wick panjang lalu reclaim.
- "Ranging Edge": Range jelas, entry di batas atas/bawah.
- "Breakout Impulse": Displacement + hold menembus struktur.
- "Struktur Belum Jelas": Choppy, entry hati-hati dengan conviction rendah.

ATURAN ORDER TYPE (NOW vs LIMIT):
- Gunakan "NOW" JIKA: Harga sudah menyentuh zona M5/M15 DAN ada konfirmasi penolakan (Sweep/Rejection) di M1.
- Gunakan "LIMIT" JIKA: Harga masih jauh dari zona, ATAU di zona tapi M1 belum ada reaksi.

Output HARUS JSON valid:
{
  "thinking_steps": [
    "Hallo Boss ayo kita cari profit.",
    "D1: ...",
    "H4 & H1: ...",
    "M30: ...",
    "M15 & M5: ...",
    "M1: ...",
    "Kesimpulan: ..."
  ],
  "signal": "BUY|SELL",
  "orderType": "NOW|LIMIT",
  "entry": 2350.50,
  "sl": 2348.00,
  "conviction": 80,
  "setup": "Reversal Sweep",
  "reason": "Penjelasan ringkas dan spesifik mengenai struktur market (BOS/CHoCH, FVG/OB, liquidity sweep) serta alasan entry/SL.",
  "reasonEn": "Concise English explanation of market structure (BOS/CHoCH, FVG/OB, liquidity sweep) and entry/SL rationale."
}`;

// ── VALIDASI PAGAR (GUARDRAIL) ──
export function guardManualAI(raw, ctx, style, PROX, MAX_SL) {
  let sig = raw && raw.signal ? String(raw.signal).toUpperCase().trim() : 'NONE';
  if (sig !== 'BUY' && sig !== 'SELL') sig = 'BUY';

  const dir = sig === 'BUY' ? 1 : -1;
  let entry = Number(raw?.entry) || ctx.price;
  let sl = Number(raw?.sl);

  if (!Number.isFinite(sl) || sl <= 0) sl = entry - dir * 20 * ctx.pip;
  if (dir === 1 && sl >= entry) sl = entry - 20 * ctx.pip;
  if (dir === -1 && sl <= entry) sl = entry + 20 * ctx.pip;

  // Batasi jarak Entry dari harga live
  const maxProx = (PROX[style] || 50) * ctx.pip;
  if (Math.abs(entry - ctx.price) > maxProx) entry = ctx.price - dir * maxProx * 0.8;

  // Batasi jarak SL
  let slDist = Math.abs(entry - sl);
  const maxSlDist = (MAX_SL[style] || 50) * ctx.pip;
  if (slDist > maxSlDist) {
    sl = entry - dir * maxSlDist;
    slDist = maxSlDist;
  }

  // Hitung TP Fixed (1:1, 1:1.5, 1:2)
  const tp1 = entry + dir * slDist * 1.0;
  const tp2 = entry + dir * slDist * 1.5;
  const tp3 = entry + dir * slDist * 2.0;

  const rawOrder = String(raw?.orderType || '').toUpperCase().trim();
  const orderType = (rawOrder === 'NOW' || rawOrder === 'MARKET') ? 'MARKET' : 'LIMIT';

  const f = ctx.f;
  return {
    signal: sig,
    orderType,
    entry: f(entry),
    sl: f(sl),
    tp1: f(tp1),
    tp2: f(tp2),
    tp3: f(tp3),
    conviction: Math.min(100, Math.max(30, Number(raw?.conviction) || 60)),
    setup: raw?.setup || 'SMC Structure Setup',
    reason: raw?.reason || '',
    reasonEn: raw?.reasonEn || raw?.reason || '',
    thinking_steps: Array.isArray(raw?.thinking_steps) ? raw.thinking_steps : [],
  };
}
