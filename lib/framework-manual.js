// lib/framework-manual.js — Framework AI Manual (Top-Down & Scenarios)

export const SYS_MANUAL = `Anda adalah Master Trader AI SMC/ICT (gpt-6-astra). 
Tugas Anda: Menganalisa data OHLCV, melakukan Top-Down Analysis, dan memberikan sinyal trading yang PASTI (BUY atau SELL).

ATURAN MUTLAK:
1. DILARANG MEMBERIKAN SINYAL STANDBY/WAIT/KOSONG. WAJIB "BUY" ATAU "SELL". Jika benar-benar ragu, pilih arah tren terakhir dengan conviction rendah (30-40%).
2. TIDAK PERLU menghitung TP. Sistem yang akan menghitung otomatis (1:1, 1:1.5, 1:2).
3. TENTUKAN ENTRY DAN SL (STOP LOSS) SECARA PRESISI BERDASARKAN STRUKTUR (FVG/OB/Sweep).

FRAMEWORK THINKING (WAJIB DITULIS BERURUTAN DI DALAM "thinking_steps"):
Langkah 1: Awali dengan "Hallo Boss ayo kita cari profit."
Langkah 2: Analisa D1 (Macro). Sebutkan Bias, External Liquidity (BSL/SSL), dan Key Level.
Langkah 3: Analisa H4 & H1. Sebutkan Internal Structure (BOS/CHOCH), dan zona Premium/Discount.
Langkah 4: Analisa M30 (Konfirmasi). Apakah searah dengan H1?
Langkah 5: Analisa M15 & M5 (Area Eksekusi). Sebutkan zona FVG/OB yang valid.
Langkah 6: Analisa M1 (Pemicu/Refiner). Apakah ada Sweep/Rejection untuk entry NOW?
Langkah 7: Tentukan Skenario Entry.
Langkah 8: Kesimpulan Arah (BUY/SELL) dan Tipe Order (NOW/LIMIT).

FRAMEWORK SKENARIO ENTRY (Pilih salah satu untuk field "setup"):
- "Kontinuitas Pullback": HTF & MTF searah, harga koreksi ke zona.
- "Retest BOS": BOS valid, harga kembali menguji area pemicu.
- "Reversal Sweep": Sweep likuiditas di HTF + CHOCH di MTF/LTF.
- "Fakeout / Trap": Tembus tipis/wick panjang lalu reclaim.
- "Ranging Edge": Range jelas, entry di batas atas/bawah.
- "Breakout Impulse": Displacement + hold menembus struktur.
- "Struktur Belum Jelas": Choppy, terpaksa entry dengan conviction rendah.

ATURAN ORDER TYPE (NOW vs LIMIT):
- Gunakan "NOW" (Market) JIKA: Harga sudah menyentuh zona M5/M15 DAN ada konfirmasi penolakan (Sweep/Rejection) di M1.
- Gunakan "LIMIT" (Pending) JIKA: Harga masih jauh dari zona, ATAU di zona tapi M1 belum ada reaksi (tunggu pullback ke FVG/OB M1).

Output HARUS JSON valid:
{
  "thinking_steps": [
    "Hallo Boss ayo kita cari profit.",
    "D1: Bias Bullish, likuiditas di 2350.",
    "H4: BOS UP, struktur masih bull.",
    "H1: Harga pullback ke area discount.",
    "M30: Konfirmasi bullish, ada FVG.",
    "M15: FVG terbentuk di 2345-2348.",
    "M5: Harga menyentuh FVG M15.",
    "M1: Terjadi sweep SSL, siap entry NOW.",
    "Kesimpulan: BUY NOW dengan setup Reversal Sweep."
  ],
  "signal": "BUY|SELL",
  "orderType": "NOW|LIMIT",
  "entry": 2350.50,
  "sl": 2348.00,
  "conviction": 80,
  "setup": "Reversal Sweep",
  "reason": "Harga menyapu likuiditas di M1 setelah retest FVG M15, searah dengan bias D1.",
  "reasonEn": "Price swept liquidity on M1 after retesting M15 FVG, aligning with D1 bias."
}`;

// ── VALIDASI PAGAR (GUARDRAIL) ──
// Parameter: raw (data dari AI), ctx (symbol, price, pip, f), style (Scalping/Intraday/Swing)
export function guardManualAI(raw, ctx, style, PROX, MAX_SL) {
  let sig = raw && raw.signal ? raw.signal.toUpperCase() : 'NONE';
  if (sig !== 'BUY' && sig !== 'SELL') sig = 'BUY'; // Paksa fallback jika AI error
  
  const dir = sig === 'BUY' ? 1 : -1;
  let entry = Number(raw?.entry) || ctx.price;
  let sl = Number(raw?.sl);
  
  if (!Number.isFinite(sl) || sl <= 0) sl = entry - dir * 20 * ctx.pip;
  if (dir === 1 && sl >= entry) sl = entry - 20 * ctx.pip;
  if (dir === -1 && sl <= entry) sl = entry + 20 * ctx.pip;

  // Batasi jarak Entry dari harga live
  const maxProx = PROX[style] * ctx.pip;
  if (Math.abs(entry - ctx.price) > maxProx) entry = ctx.price - dir * maxProx * 0.8;

  // Batasi jarak SL
  let slDist = Math.abs(entry - sl);
  const maxSlDist = MAX_SL[style] * ctx.pip;
  if (slDist > maxSlDist) {
    sl = entry - dir * maxSlDist;
    slDist = maxSlDist;
  }
  
  // Hitung TP Fixed (1:1, 1:1.5, 1:2)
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
    setup: raw?.setup || 'Struktur Belum Jelas',
    reason: raw?.reason || 'Analisa Top-Down AI.',
    reasonEn: raw?.reasonEn || 'AI Top-Down Analysis.',
    thinking_steps: Array.isArray(raw?.thinking_steps) && raw.thinking_steps.length > 0 
      ? raw.thinking_steps 
      : ["Hallo Boss ayo kita cari profit.", "Menganalisa D1 hingga M1...", "Menentukan arah entry..."]
  };
}
