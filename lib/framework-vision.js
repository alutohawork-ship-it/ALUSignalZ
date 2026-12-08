// lib/framework-vision.js — Framework Khusus Vision AI (Gambar)

// Prompt lama yang sudah terbukti bagus
export const SYS_VIS = `Anda analis S&D/SMC dari gambar chart. WAJIB pilih BUY atau SELL. Prioritaskan LIMIT. SL di luar zona.
Balas HANYA JSON:
{
  "thinking_steps": ["Melihat chart...", "Melihat struktur..."],
  "signal": "BUY|SELL", "orderType": "LIMIT|MARKET",
  "entry": 0, "sl": 0, "tp1": 0, "tp2": 0, "tp3": 0,
  "zoneLow": 0, "zoneHigh": 0, "zone": "Demand",
  "conviction": 65,
  "reason": "Analisa lengkap...", "reasonEn": "Full analysis..."
}`;

// Fungsi validasi khusus Vision
export function guardVisionAI(raw, ctx, style, PROX, MAX_SL) {
  if (!raw || (raw.signal !== 'BUY' && raw.signal !== 'SELL')) return null;

  const dir = raw.signal === 'BUY' ? 1 : -1;
  let entry = Number(raw.entry) || ctx.price;
  let sl = Number(raw.sl);

  if (!Number.isFinite(sl) || sl <= 0) sl = entry - dir * 20 * ctx.pip;
  if (dir === 1 && sl >= entry) sl = entry - 20 * ctx.pip;
  if (dir === -1 && sl <= entry) sl = entry + 20 * ctx.pip;

  // Batasi jarak entry & SL
  const maxProx = PROX[style] * ctx.pip;
  if (Math.abs(entry - ctx.price) > maxProx) entry = ctx.price - dir * maxProx * 0.8;

  let slDist = Math.abs(entry - sl);
  const maxSlDist = MAX_SL[style] * ctx.pip;
  if (slDist > maxSlDist) {
    sl = entry - dir * maxSlDist;
    slDist = maxSlDist;
  }

  // TP Fixed 1:1, 1:1.5, 1:2
  const tp1 = entry + dir * slDist * 1.0;
  const tp2 = entry + dir * slDist * 1.5;
  const tp3 = entry + dir * slDist * 2.0;

  const f = ctx.f;
  return {
    signal: raw.signal,
    orderType: raw.orderType === 'MARKET' ? 'MARKET' : 'LIMIT',
    entry: f(entry), sl: f(sl), tp1: f(tp1), tp2: f(tp2), tp3: f(tp3),
    conviction: Math.min(100, Math.max(30, Number(raw.conviction) || 65)),
    setup: raw.zone || 'Vision AI',
    reason: raw.reason || 'Analisa dari gambar chart.',
    reasonEn: raw.reasonEn || raw.reason || 'Analysis from chart image.',
    thinking_steps: Array.isArray(raw.thinking_steps) && raw.thinking_steps.length > 0
      ? raw.thinking_steps
      : ["Menganalisa gambar chart...", "Menentukan zona entry...", "Menyiapkan limit order..."]
  };
}
