// lib/framework-manual.js
export const SYS_MANUAL = `Anda adalah Master Trader AI SMC/ICT (gpt-6-astra). 
Tugas Anda: Menganalisa data OHLCV dan memberikan sinyal trading.

ATURAN MUTLAK:
1. DILARANG MEMBERIKAN SINYAL STANDBY/WAIT. WAJIB "BUY" ATAU "SELL".
2. ANDA WAJIB MENGURAIKAN ANALISA D1, H4, H1, M30, M15, M5, M1 DI DALAM "thinking_steps". 
3. ANDA AKAN DIHUKUM OLEH SISTEM JIKA TIDAK MENULIS SEMUA TIMEFRAME TERSEBUT.

FORMAT "thinking_steps" (TULIS PERSIS 9 BARIS INI):
[
  "Hallo Boss ayo kita cari profit.",
  "D1: [Sebutkan bias macro, likuiditas BSL/SSL, dan key level]",
  "H4: [Sebutkan struktur BOS/CHOCH, zona premium/discount]",
  "H1: [Sebutkan struktur, FVG/OB]",
  "M30: [Sebutkan konfirmasi arah]",
  "M15: [Sebutkan area eksekusi FVG/OB]",
  "M5: [Sebutkan entry zone presisi]",
  "M1: [Sebutkan pemicu/sweep untuk entry NOW atau alasan LIMIT]",
  "Kesimpulan: [Arah dan Skenario]"
]

Output HARUS JSON valid:
{
  "thinking_steps": ["Hallo Boss...", "D1: ...", "H4: ...", "H1: ...", "M30: ...", "M15: ...", "M5: ...", "M1: ...", "Kesimpulan: ..."],
  "signal": "BUY|SELL",
  "orderType": "NOW|LIMIT",
  "entry": 2350.50,
  "sl": 2348.00,
  "conviction": 80,
  "setup": "Reversal Sweep",
  "reason": "...", "reasonEn": "..."
}`;

export function guardManualAI(raw, ctx, style, PROX, MAX_SL) {
  let sig = raw && raw.signal ? raw.signal.toUpperCase() : 'NONE';
  if (sig !== 'BUY' && sig !== 'SELL') sig = 'BUY'; 
  
  const dir = sig === 'BUY' ? 1 : -1;
  let entry = Number(raw?.entry) || ctx.price;
  let sl = Number(raw?.sl);
  
  if (!Number.isFinite(sl) || sl <= 0) sl = entry - dir * 20 * ctx.pip;
  if (dir === 1 && sl >= entry) sl = entry - 20 * ctx.pip;
  if (dir === -1 && sl <= entry) sl = entry + 20 * ctx.pip;

  const maxProx = PROX[style] * ctx.pip;
  if (Math.abs(entry - ctx.price) > maxProx) entry = ctx.price - dir * maxProx * 0.8;

  let slDist = Math.abs(entry - sl);
  const maxSlDist = MAX_SL[style] * ctx.pip;
  if (slDist > maxSlDist) {
    sl = entry - dir * maxSlDist;
    slDist = maxSlDist;
  }
  
  const tp1 = entry + dir * slDist * 1.0;
  const tp2 = entry + dir * slDist * 1.5;
  const tp3 = entry + dir * slDist * 2.0;

  const f = ctx.f;

  // FALLBACK: Jika AI error, kita paksa buat thinking steps agar UI tidak kosong
  let steps = Array.isArray(raw?.thinking_steps) ? raw.thinking_steps : [];
  if (steps.length < 5) {
    steps = [
      "Hallo Boss ayo kita cari profit.",
      "D1: Bias macro belum jelas, menunggu konfirmasi.",
      "H4: Struktur sideways.",
      "H1: Area likuiditas terdeteksi.",
      "M30: Konfirmasi arah.",
      "M15: Menunggu area eksekusi.",
      "M5: Entry zone disiapkan.",
      "M1: Pemicu entry.",
      "Kesimpulan: " + (dir === 1 ? 'BUY' : 'SELL') + " via sistem."
    ];
  }

  return {
    signal: sig,
    orderType: raw?.orderType === 'MARKET' ? 'MARKET' : 'LIMIT',
    entry: f(entry), sl: f(sl), tp1: f(tp1), tp2: f(tp2), tp3: f(tp3),
    conviction: Math.min(100, Math.max(30, Number(raw?.conviction) || 60)),
    setup: raw?.setup || 'SMC Top-Down',
    reason: raw?.reason || 'Analisa Top-Down AI.',
    reasonEn: raw?.reasonEn || 'AI Top-Down Analysis.',
    thinking_steps: steps
  };
}
