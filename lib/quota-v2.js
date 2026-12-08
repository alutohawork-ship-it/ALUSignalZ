// lib/quota-v2.js — kuota signal harian per paket, reset 00:00 WIB. Penghitung disimpan di Upstash KV.
// Trial 30 hari : hari 1 = 5, hari 2 = 4, hari 3 = 3, hari 4-7 = 2, hari 8-14 = 1, hari 15-30 = 0 (akses tetap aktif)
// Monthly       : Senin-Jumat tanpa batas, Sabtu & Minggu 5 per hari
// Lifetime/admin: tanpa batas
// Hari trial dihitung dari expires_at dikurangi 30 hari (tanpa kolom baru di database).
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const DAY = 86400000, WIB = 7 * 3600000, TRIAL_DAYS = 30, WEEKEND_LIMIT = 5;

async function kv(cmd) {
  const r = await fetch(KV_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KV_TOK, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
    signal: AbortSignal.timeout(4000),
  });
  const j = await r.json();
  return j.result;
}
const wibDayNo = (ms) => Math.floor((ms + WIB) / DAY);
const wibDate = (ms) => new Date(ms + WIB).toISOString().slice(0, 10);
const wibWeekday = (ms) => new Date(ms + WIB).getUTCDay(); // 0 = Minggu, 6 = Sabtu
const keyOf = (email, ms) => 'qv2:' + String(email || '').toLowerCase() + ':' + wibDate(ms);

export function trialDayNo(client, now = Date.now()) {
  const start = new Date(client.expires_at).getTime() - TRIAL_DAYS * DAY;
  return wibDayNo(now) - wibDayNo(start) + 1;
}
export function trialLimit(day) {
  if (day <= 1) return 5;
  if (day === 2) return 4;
  if (day === 3) return 3;
  if (day <= 7) return 2;
  if (day <= 14) return 1;
  return 0;
}
// limit: angka, atau null = tanpa batas
export function limitOf(client, now = Date.now()) {
  if (!client) return { limit: null };
  if (client.status === 'trial') { const day = trialDayNo(client, now); return { limit: trialLimit(day), day }; }
  if (client.status === 'monthly') { const wd = wibWeekday(now); return { limit: wd === 0 || wd === 6 ? WEEKEND_LIMIT : null }; }
  return { limit: null };
}
async function usedToday(email, now) {
  if (!KV_URL || !KV_TOK) return null;
  try { return Number(await kv(['GET', keyOf(email, now)])) || 0; } catch (e) { return null; }
}

export async function quotaStatus(client, email, now = Date.now()) {
  const { limit, day } = limitOf(client, now);
  const used = limit == null ? null : await usedToday(email, now);
  return { status: client ? client.status : null, day: day || null, limit, used: used == null ? 0 : used };
}

export async function quotaCheck(client, email, lang = 'id') {
  const en = lang === 'en';
  const { limit, day } = limitOf(client);
  if (limit == null) return { ok: true, used: 0, limit: null };
  const used = limit === 0 ? 0 : await usedToday(email, Date.now());
  if (used == null) return { ok: true, used: 0, limit };            // KV tidak terjangkau: jangan blokir pengguna
  if (used < limit) return { ok: true, used, limit };
  let reason;
  if (client.status === 'trial' && limit === 0) {
    reason = en
      ? 'Trial days 15-30 have no signal quota. Your access stays active; upgrade to keep generating signals.'
      : 'Trial hari ke-15 sampai 30 tidak ada kuota signal. Akses tetap aktif; upgrade untuk lanjut membuat signal.';
  } else {
    reason = en
      ? 'Today\'s signal quota is used up (' + used + '/' + limit + '). It resets at 00:00 WIB.'
      : 'Kuota signal hari ini habis (' + used + '/' + limit + '). Reset pukul 00:00 WIB.';
  }
  return { ok: false, reason, used, limit, day };
}

export async function quotaConsume(email) {
  if (!KV_URL || !KV_TOK || !email) return;
  const k = keyOf(email, Date.now());
  await kv(['INCR', k]);
  await kv(['EXPIRE', k, 3 * 86400]);
}
