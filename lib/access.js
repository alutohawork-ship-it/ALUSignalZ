// lib/access.js — cek akses klien dari tabel `clients` + kode admin dari env.
import { db } from './db.js';
const CACHE_TTL_MS = 60000;
const cache = new Map();
const ADMIN_CODE = (process.env.ADMIN_CODE || process.env.ADMIN_ACCESS_CODE || '').trim();

export async function getClient(email) {
  const hit = cache.get(email);
  if (hit && Date.now() - hit.t < CACHE_TTL_MS) return hit.client;
  const r = await db.query(
    'select email, status, expires_at, trial_bot_used from clients where email = $1',
    [email]
  );
  const row = r.rows[0] || null;
  const client = row
    ? { email: row.email, status: row.status, expires_at: row.expires_at, trial_bot_used: !!row.trial_bot_used }
    : null;
  cache.set(email, { t: Date.now(), client });
  return client;
}

export async function checkAccess(email, isAutoBot) {
  const v = String(email || '').trim();
  if (!v) return { ok: false, key: 'noEmail', status: 401, msg: 'Email tidak ditemukan. Silakan login ulang.' };
  if (ADMIN_CODE && v.toLowerCase() === ADMIN_CODE.toLowerCase()) return { ok: true, status: 'admin' };
  let c;
  try {
    c = await getClient(v.toLowerCase());
  } catch (e) {
    console.error('DB access check:', e.message);
    return { ok: false, key: 'kvError', status: 503, msg: 'Akses tidak bisa diverifikasi. Coba lagi.' };
  }
  if (!c) return { ok: false, key: 'notRegistered', status: 403, msg: 'Email ini belum terdaftar sebagai klien.' };
  if (new Date(c.expires_at) <= new Date()) return { ok: false, key: 'expired', status: 403, msg: 'Masa akses sudah berakhir. Hubungi admin.' };
  if (c.status === 'trial' && isAutoBot && c.trial_bot_used) return { ok: false, key: 'trialLimit', status: 403, msg: 'Batas trial habis.' };
  return { ok: true, status: c.status };
}

export async function markTrialBotUsed(email) {
  try {
    await db.query("update clients set trial_bot_used = true where email = $1 and status = 'trial'", [email]);
    cache.delete(email);
  } catch (e) {
    console.error('markTrialBotUsed:', e.message);
  }
}

export function invalidate(email) {
  cache.delete(email);
}
