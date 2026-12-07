// lib/access.js — cek akses klien + limit trial harian + kuota
// Aturan: D1:5 | D2:4 | D3:3 | D4-7:2 | D15-30:0 (masih akses) | >30: non-aktif
// Kuota terpotong HANYA saat sinyal trigger (batal/STANDBY tidak terpotong)
import { db } from './db.js';

const CACHE_TTL_MS = 60000;
const cache = new Map();

export function trialDay(c) {
const start = c.trial_start || c.created_at;
if (!start) return 1;
const ms = Date.now() - new Date(start).getTime();
return Math.max(1, Math.floor(ms / 86400000) + 1);
}

export function trialSignalLimit(c) {
const day = trialDay(c);
if (day === 1) return 5;
if (day === 2) return 4;
if (day === 3) return 3;
if (day <= 7) return 2;
if (day <= 14) return 2;
if (day <= 30) return 0; // masih akses dashboard, 0 sinyal
return -1; // expired → non-aktif, wajib upgrade
}

export async function trialUsedToday(email) {
try {
const r = await db.query(
select count from signal_usage where email = $1 and day = current_date, [email]);
return r.rows[0]?.count || 0;
} catch { return 0; }
}

// POTONG KUOTA — panggil HANYA saat sinyal benar-benar trigger
export async function trialConsume(email) {
try {
await db.query(
insert into signal_usage (email, day, count) values ($1, current_date, 1) on conflict (email, day) do update set count = signal_usage.count + 1, [email]);
return true;
} catch (e) { console.error('trialConsume:', e.message); return false; }
}

// Info kuota untuk badge UI → { used, limit, day, remaining, label "3/5" }
export async function trialQuotaInfo(email) {
let c;
try { c = await getClient(email); } catch { return null; }
if (!c || c.status !== 'trial') return null;
const limit = trialSignalLimit(c);
const used = await trialUsedToday(email);
return { day: trialDay(c), limit, used,
remaining: Math.max(0, limit - used),
label: ${Math.min(used, Math.max(limit, 0))}/${Math.max(limit, 0)} };
}

export async function getClient(email) {
const hit = cache.get(email);
if (hit && Date.now() - hit.t < CACHE_TTL_MS) return hit.client;
const r = await db.query(
'select email, status, expires_at, trial_bot_used, trial_start, created_at from clients where email = $1',
[email]);
const row = r.rows[0] || null;
const client = row
? { email: row.email, status: row.status, expires_at: row.expires_at,
trial_bot_used: !!row.trial_bot_used, trial_start: row.trial_start, created_at: row.created_at }
: null;
cache.set(email, { t: Date.now(), client });
return client;
}

export async function checkAccess(email, isAutoBot) {
if (!email) return { ok: false, key: 'noEmail' };
let c;
try { c = await getClient(email); }
catch (e) { console.error('DB access check:', e.message); return { ok: false, key: 'kvError' }; }
if (!c) return { ok: false, key: 'notRegistered' };
if (new Date(c.expires_at) <= new Date()) return { ok: false, key: 'expired' };

if (c.status === 'trial') {
const limit = trialSignalLimit(c);
if (limit < 0) return { ok: false, key: 'trialExpiredUpgrade',
reason: 'Masa trial 30 hari berakhir. Silakan upgrade ke Monthly/Lifetime.' };
if (limit === 0 && isAutoBot) return { ok: false, key: 'trialNoSignal',
reason: Hari ke-${trialDay(c)} trial: kuota sinyal habis. Masih bisa akses dashboard sampai hari ke-30. Upgrade untuk sinyal tanpa batas. };
}
return { ok: true, client: c };
}
