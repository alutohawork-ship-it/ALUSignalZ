// lib/bot-engine.js — logika bot server: deteksi sinyal (three candle) dan pelacakan TP/SL/BE
// Dipakai oleh api/bot-tick.js. Memakai runBotSma yang sama dengan bot di browser.
import { runBotSma } from './bot_3candle.js';
import { newHits } from './bot-core.js';

export const M5_MS = 5 * 60000;
const PIP = 0.1;

// Hanya candle yang sudah tutup
export function closedBars(rows, tfMs) {
  const now = Date.now();
  return rows.filter(c => c.t + tfMs <= now);
}

export function detectSignal(m5Closed, price, prevCandleT) {
  return runBotSma({ m5: m5Closed }, { price, dec: 2, pip: PIP, symbol: 'XAUUSD', prevCandleT });
}

// Samakan bentuk hits dengan tab Bot: { tp1, tp2, tp3, sl } berisi { at, price } | null.
// Bentuk lama (angka timestamp) dikonversi agar ceklis lama tetap terbaca.
export function normalizeHits(sig) {
  const hits = { ...newHits(), ...(sig.hits || {}) };
  for (const k of ['tp1', 'tp2', 'tp3', 'sl']) {
    if (typeof hits[k] === 'number') hits[k] = { at: hits[k], price: sig[k] != null ? sig[k] : sig.sl };
    else if (hits[k] === true) hits[k] = { at: null, price: sig[k] != null ? sig[k] : sig.sl };
  }
  return hits;
}

// Evaluasi satu sinyal terhadap candle M1 yang sudah tutup sejak candle sinyal.
// TP1 tidak menutup sinyal bila masih ada TP2/TP3: stop pindah ke entry (BE),
// setelah TP2 stop dikunci di TP1. Sinyal single-TP ditutup sebagai TP saat TP1 kena.
// Mengembalikan { status, result, exit, hits, pips, maxTp } jika selesai, atau null.
export function trackSignal(sig, m1Closed) {
  const hits = normalizeHits(sig);
  const d = sig.dir;
  const eps = PIP * 0.5;
  const fromT = Number(sig.candle_t) + M5_MS;
  const bars = m1Closed.filter(c => c.t >= fromT).sort((a, b) => a.t - b.t);
  const hasTp2 = sig.tp2 != null;
  const hasTp3 = sig.tp3 != null;
  for (const c of bars) {
    const path = c.c >= c.o ? [c.o, c.l, c.h, c.c] : [c.o, c.h, c.l, c.c];
    for (const pt of path) {
      const reached = v => v != null && (d > 0 ? pt >= v - eps : pt <= v + eps);
      if (!hits.tp1 && reached(sig.tp1)) hits.tp1 = { at: c.t, price: sig.tp1 };
      if (hasTp2 && !hits.tp2 && reached(sig.tp2)) hits.tp2 = { at: c.t, price: sig.tp2 };
      if (hasTp3 && !hits.tp3 && reached(sig.tp3)) hits.tp3 = { at: c.t, price: sig.tp3 };

      if (hits.tp3) return finish(sig, 'TP', sig.tp3, hits, 3);
      if (hits.tp1 && !hasTp2 && !hasTp3) return finish(sig, 'TP', sig.tp1, hits, 1);

      const stop = hits.tp2 ? sig.tp1 : hits.tp1 ? sig.entry : sig.sl;
      const slHit = d > 0 ? pt <= stop + eps : pt >= stop - eps;
      if (slHit) {
        if (!hits.tp1) hits.sl = { at: c.t, price: sig.sl };
        const maxTp = hits.tp2 ? 2 : hits.tp1 ? 1 : 0;
        return finish(sig, hits.tp2 ? 'TP' : hits.tp1 ? 'BE' : 'SL', stop, hits, maxTp);
      }
    }
  }
  // Belum selesai, tetapi hits terbaru perlu disimpan pemanggil agar ceklis tampil.
  sig.hits = hits;
  return null;
}

function finish(sig, result, exit, hits, maxTp) {
  const pips = Math.round(((exit - sig.entry) * sig.dir / PIP) * 10) / 10;
  return { status: 'closed', result, exit, hits, pips, maxTp };
}
