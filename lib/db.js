// lib/db.js — Postgres (Neon / Vercel Postgres) via SQL-over-HTTP. Kompatibel Workers.
const CONN = process.env.DATABASE_URL || process.env.POSTGRES_URL || process.env.NEON_URL || process.env.POSTGRES_URL_NON_POOLING || '';
export const db = {
  async query(text, params = []) {
    if (!CONN) throw new Error('DATABASE_URL / POSTGRES_URL belum diisi di secret Worker');
    const u = new URL(CONN);
    const r = await fetch('https://' + u.host + '/sql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': CONN },
      body: JSON.stringify({ query: text, params }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error('DB HTTP ' + r.status);
    const j = await r.json();
    return { rows: j.rows || [] };
  },
};