// lib/db.js — Postgres untuk Cloudflare Workers (tanpa TCP, tanpa npm).
// Neon / Vercel Postgres -> SQL-over-HTTP (env DATABASE_URL / POSTGRES_URL)
// Supabase               -> PostgREST (env DATABASE_URL + SUPABASE_SERVICE_ROLE_KEY)
const CONN = process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
const isSupabase = /supabase\./i.test(CONN);

function sbBase() {
  const m = CONN.match(/db\.([a-z0-9]+)\.supabase\./i);
  if (!m) throw new Error('Tidak bisa membaca project ref Supabase dari DATABASE_URL');
  return 'https://' + m[1] + '.supabase.co';
}

async function neonQuery(text, params) {
  const u = new URL(CONN);
  const r = await fetch('https://' + u.host + '/sql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': CONN },
    body: JSON.stringify({ query: text, params }),
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw new Error('DB HTTP ' + r.status + ': ' + (await r.text()).slice(0, 200));
  const j = await r.json();
  return { rows: j.rows || [], rowCount: j.rowCount };
}

async function supabaseQuery(text, params) {
  if (!SB_KEY) throw new Error('SUPABASE_SERVICE_ROLE_KEY belum diisi');
  const base = sbBase();
  const h = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' };
  if (/^\s*select\b[\s\S]*\bfrom\s+clients\b[\s\S]*\bemail\s*=\s*\$1/i.test(text)) {
    const r = await fetch(base + '/rest/v1/clients?email=eq.' + encodeURIComponent(params[0]) + '&select=email,status,expires_at,trial_bot_used', {
      headers: h, signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error('Supabase HTTP ' + r.status);
    return { rows: await r.json() };
  }
  if (/^\s*update\s+clients\b/i.test(text)) {
    const r = await fetch(base + '/rest/v1/clients?email=eq.' + encodeURIComponent(params[0]) + '&status=eq.trial', {
      method: 'PATCH',
      headers: { ...h, Prefer: 'return=minimal' },
      body: JSON.stringify({ trial_bot_used: true }),
      signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error('Supabase HTTP ' + r.status);
    return { rows: [] };
  }
  throw new Error('Query belum didukung jalur Supabase REST: ' + text.slice(0, 80));
}

export const db = {
  async query(text, params = []) {
    if (!CONN) throw new Error('DATABASE_URL belum diisi di secret Worker');
    return isSupabase ? supabaseQuery(text, params) : neonQuery(text, params);
  },
  close: () => Promise.resolve(),
};
