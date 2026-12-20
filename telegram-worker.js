// Worker khusus Bot Telegram VIP Alu Signal Z (berdiri sendiri, terpisah dari worker aplikasi).
// Isi: webhook Telegram (penjaga join), pembuat tautan undangan, daftar member, unban, status, dan auto-kick (cron).
// Pengiriman sinyal otomatis ke grup TETAP di worker utama (butuh mesin analisis).
const __m = {};

__m['lib/db.js'] = (() => {
const __exp = {};
// lib/db.js — Postgres untuk Cloudflare Workers (tanpa TCP, tanpa npm).
// Neon -> SQL-over-HTTP (DATABASE_URL). Supabase -> PostgREST (DATABASE_URL + SUPABASE_SERVICE_ROLE_KEY).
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

const db = {
  async query(text, params = []) {
    if (!CONN) throw new Error('DATABASE_URL belum diisi di secret Worker');
    return isSupabase ? supabaseQuery(text, params) : neonQuery(text, params);
  },
  close: () => Promise.resolve(),
};

__exp.db = db;
return __exp;
})();
__m['lib/access.js'] = (() => {
const __exp = {};
// lib/access.js — cek akses klien dari tabel `clients`
// Cache 60 detik per instance supaya query tidak berulang untuk setiap request.
const { db } = __m['lib/db.js'];

const CACHE_TTL_MS = 300000;      // klien ditemukan: cache 5 menit per instance (kurangi beban Neon)
const CACHE_NULL_TTL_MS = 15000;  // email belum terdaftar: cache singkat agar klien baru langsung bisa login
const cache = new Map(); // email -> { t, client }

async function getClient(email) {
  const hit = cache.get(email);
  if (hit && Date.now() - hit.t < (hit.client ? CACHE_TTL_MS : CACHE_NULL_TTL_MS)) return hit.client;

  // Retry 1x bila DB lambat/gagal; kalau tetap gagal, pakai data klien lama (maks 24 jam) agar login tidak ditolak karena gangguan DB.
  let r = null, lastErr = null;
  for (let i = 0; i < 2 && !r; i++) {
    try {
      r = await db.query(
        'select email, status, expires_at, trial_bot_used from clients where email = $1',
        [email]
      );
    } catch (e) {
      lastErr = e;
      if (i === 0) await new Promise(x => setTimeout(x, 300));
    }
  }
  if (!r) {
    if (hit && hit.client && Date.now() - hit.t < 24 * 3600 * 1000) return hit.client;
    throw lastErr || new Error('DB tidak merespons');
  }
  const row = r.rows[0] || null;
  const client = row
    ? { email: row.email, status: row.status, expires_at: row.expires_at, trial_bot_used: !!row.trial_bot_used }
    : null;
  cache.set(email, { t: Date.now(), client });
  return client;
}

async function checkAccess(email, isAutoBot) {
  if (!email) return { ok: false, key: 'noEmail' };
  let c;
  try {
    c = await getClient(email);
  } catch (e) {
    // fail closed: kalau database gangguan, akses ditolak (bukan dibiarkan)
    console.error('DB access check:', e.message);
    return { ok: false, key: 'kvError' };
  }
  if (!c) return { ok: false, key: 'notRegistered' };
  if (new Date(c.expires_at) <= new Date()) return { ok: false, key: 'expired' };
  if (c.status === 'trial' && isAutoBot && c.trial_bot_used) return { ok: false, key: 'trialLimit' };
  return { ok: true, status: c.status };
}

async function markTrialBotUsed(email) {
  try {
    await db.query(
      "update clients set trial_bot_used = true where email = $1 and status = 'trial'",
      [email]
    );
    cache.delete(email);
  } catch (e) {
    console.error('markTrialBotUsed:', e.message);
  }
}

// Dipanggil setelah klien ditambah/dihapus, supaya cache tidak menyimpan data lama
function invalidate(email) {
  cache.delete(email);
}

__exp.getClient = getClient;
__exp.checkAccess = checkAccess;
__exp.markTrialBotUsed = markTrialBotUsed;
__exp.invalidate = invalidate;
return __exp;
})();
__m['lib/quota.js'] = (() => {
const __exp = {};
// lib/quota.js — kuota signal sistem top-up persisten (tidak reset harian). Penyimpanan: Upstash REST (KV_REST_API_*).
const KV_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const KV_TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const DAY = 86400000, WIB = 7 * 3600000, TRIAL_DAYS = 30;
const CFG_TTL = String(365 * 86400);

const wibDate = (ms = Date.now()) => new Date(ms + WIB).toISOString().slice(0, 10);
const wibWeekday = (ms = Date.now()) => new Date(ms + WIB).getUTCDay(); // 0=Min .. 6=Sab

// Hari dihitung dari (expires_at - 30 hari). Hari ke-1 = hari pertama.
function trialDay(expiresAt) {
  const start = new Date(expiresAt).getTime() - TRIAL_DAYS * DAY;
  return Math.floor((Date.parse(wibDate()) - Date.parse(wibDate(start))) / DAY) + 1;
}

function trialLimit(day) {
  if (day < 1) return 0;
  if (day === 1) return 5;
  if (day === 2) return 4;
  if (day === 3) return 3;
  if (day <= 7) return 2;
  if (day <= 14) return 1;
  return 0;
}

// Monthly: Senin–Jumat unlimited, Sabtu & Minggu 5 per hari. Lifetime/admin: unlimited.
function planLimit(client) {
  if (!client) return 0;
  if (client.status === 'lifetime' || client.status === 'admin') return Infinity;
  if (client.status === 'monthly') {
    const wd = wibWeekday();
    return wd === 0 || wd === 6 ? 5 : Infinity;
  }
  if (client.status === 'trial' || client.status === 'regular') return 0;
  return 0;
}

const msg = (lang, k, used, limit) => {
  const rem = Math.max(0, (Number(limit) || 0) - (Number(used) || 0));
  const id = {
    none: 'Kuota token signal habis (0). Hubungi admin untuk top up atau upgrade.',
    full: `Kuota signal hari ini habis (${rem}/${limit}).`,
    full_trial: `Saldo kuota signal habis (${rem}/${limit}). Silakan top up token atau upgrade paket.`
  };
  const en = {
    none: 'Signal token balance is 0. Contact admin to top up or upgrade.',
    full: `Today's signal quota is used up (${rem}/${limit}).`,
    full_trial: `Signal quota balance is empty (${rem}/${limit}). Please top up tokens or upgrade your plan.`
  };
  return (lang === 'en' ? en : id)[k];
};

async function kvPost(args) {
  if (!KV_URL || !KV_TOK) return null;
  try {
    const r = await fetch(KV_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + KV_TOK, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(4000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.result !== undefined ? j.result : null;
  } catch {
    return null;
  }
}
const keyOf = (email) => `sigq:${String(email).trim().toLowerCase()}:${wibDate()}`;
const cfgKey = (email) => `quota_cfg:${String(email).trim().toLowerCase()}`;
const admUseKey = (email, since) => `sigq_adm:${String(email).trim().toLowerCase()}:${since || 0}`;

async function getQuotaCfg(email) {
  try {
    const raw = await kvPost(['GET', cfgKey(email)]);
    if (!raw) return null;
    const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return j && Number.isFinite(Number(j.limit)) ? { limit: Math.max(0, Number(j.limit)), since: Number(j.since) || 0 } : null;
  } catch { return null; }
}
async function setQuotaCfg(email, limit, since = Date.now()) {
  const cleanLimit = Math.max(0, Math.round(Number(limit) || 0));
  const cfg = { limit: cleanLimit, since: Number(since) || Date.now() };
  await kvPost(['SET', cfgKey(email), JSON.stringify(cfg), 'EX', CFG_TTL]);
  return cfg;
}
// Top up: tambahkan kuota ke sisa saldo yang masih ada, lalu reset counter used = 0 sejak waktu baru
async function topupQuotaCfg(email, addAmount) {
  const add = Math.max(0, Math.round(Number(addAmount) || 0));
  const old = await getQuotaCfg(email);
  let remaining = 0;
  if (old) {
    const used = Number(await kvPost(['GET', admUseKey(email, old.since)])) || 0;
    remaining = Math.max(0, old.limit - used);
  }
  const newLimit = remaining + add;
  return await setQuotaCfg(email, newLimit, Date.now());
}
// Atur ulang kuota: set limit persis sesuai input baru dan reset used = 0
async function resetQuotaCfg(email, exactLimit) {
  const cleanLimit = Math.max(0, Math.round(Number(exactLimit) || 0));
  return await setQuotaCfg(email, cleanLimit, Date.now());
}
async function delQuotaCfg(email) {
  const old = await getQuotaCfg(email);
  await kvPost(['DEL', cfgKey(email)]);
  if (old) await kvPost(['DEL', admUseKey(email, old.since)]);
}

const isTopupPlan = (st) => st === 'regular' || st === 'trial';

// Cek sebelum generate (tidak menambah pemakaian)
async function quotaCheck(client, email, lang = 'id') {
  if (!client) return { ok: false, limit: 0, used: 0, reason: msg(lang, 'none') };
  if (client.status === 'lifetime' || client.status === 'admin') return { ok: true, limit: null, used: 0 };
  const cfg = await getQuotaCfg(email);
  if (cfg) {
    const limit = cfg.limit;
    if (limit <= 0) return { ok: false, limit: 0, used: 0, reason: msg(lang, 'full_trial', 0, 0) };
    const used = Number(await kvPost(['GET', admUseKey(email, cfg.since)])) || 0;
    if (used >= limit) return { ok: false, limit, used, reason: msg(lang, 'full_trial', used, limit) };
    return { ok: true, limit, used };
  }
  if (isTopupPlan(client.status)) {
    return { ok: false, limit: 0, used: 0, reason: msg(lang, 'none') };
  }
  const limit = planLimit(client);
  if (limit === Infinity) return { ok: true, limit: null, used: 0 };
  if (limit === 0) return { ok: false, limit: 0, used: 0, reason: msg(lang, 'none') };
  const used = Number(await kvPost(['GET', keyOf(email)])) || 0;
  if (used >= limit) return { ok: false, limit, used, reason: msg(lang, 'full', used, limit) };
  return { ok: true, limit, used };
}

// Tambah pemakaian hanya saat sinyal benar-benar dihasilkan (bukan STANDBY)
async function quotaConsume(email) {
  const cfg = await getQuotaCfg(email);
  if (cfg) {
    const k = admUseKey(email, cfg.since);
    await kvPost(['INCR', k]);
    await kvPost(['EXPIRE', k, CFG_TTL]);
    return;
  }
  const k = keyOf(email);
  await kvPost(['INCR', k]);
  await kvPost(['EXPIRE', k, '172800']);
}

async function quotaStatus(client, email) {
  if (!client) return { ok: false, limit: 0, used: 0 };
  if (client.status === 'lifetime' || client.status === 'admin') return { ok: true, limit: null, used: 0 };
  const cfg = await getQuotaCfg(email);
  if (cfg) {
    const used = Number(await kvPost(['GET', admUseKey(email, cfg.since)])) || 0;
    return { ok: used < cfg.limit, limit: cfg.limit, used, since: cfg.since };
  }
  if (isTopupPlan(client.status)) {
    return { ok: false, limit: 0, used: 0 };
  }
  const limit = planLimit(client);
  if (limit === Infinity) return { ok: true, limit: null, used: 0 };
  if (limit === 0) return { ok: false, limit: 0, used: 0 };
  const used = Number(await kvPost(['GET', keyOf(email)])) || 0;
  return { ok: used < limit, limit, used };
}

__exp.trialDay = trialDay;
__exp.trialLimit = trialLimit;
__exp.planLimit = planLimit;
__exp.getQuotaCfg = getQuotaCfg;
__exp.setQuotaCfg = setQuotaCfg;
__exp.topupQuotaCfg = topupQuotaCfg;
__exp.resetQuotaCfg = resetQuotaCfg;
__exp.delQuotaCfg = delQuotaCfg;
async function batchQuotaStatus(rows) {
  const out = new Map();
  if (!Array.isArray(rows) || !rows.length) return out;
  const targets = rows.filter(r => r && r.email && r.status !== 'lifetime' && r.status !== 'admin');
  if (!targets.length) return out;
  const emails = targets.map(r => String(r.email).trim().toLowerCase());
  const cfgKeys = emails.map(e => cfgKey(e));
  const rawCfgs = await kvPost(['MGET', ...cfgKeys]);
  const cfgs = emails.map((e, i) => {
    try {
      const raw = Array.isArray(rawCfgs) ? rawCfgs[i] : null;
      if (!raw) return null;
      const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return j && Number.isFinite(Number(j.limit)) ? { limit: Math.max(0, Number(j.limit)), since: Number(j.since) || 0 } : null;
    } catch { return null; }
  });
  const admIdx = [];
  const admKeys = [];
  const dailyIdx = [];
  const dailyKeys = [];
  targets.forEach((row, i) => {
    if (cfgs[i]) {
      admIdx.push(i);
      admKeys.push(admUseKey(emails[i], cfgs[i].since));
    } else if (!isTopupPlan(row.status)) {
      const lim = planLimit(row);
      if (lim !== Infinity && lim > 0) {
        dailyIdx.push(i);
        dailyKeys.push(keyOf(emails[i]));
      }
    }
  });
  const [admVals, dailyVals] = await Promise.all([
    admKeys.length ? kvPost(['MGET', ...admKeys]) : Promise.resolve([]),
    dailyKeys.length ? kvPost(['MGET', ...dailyKeys]) : Promise.resolve([]),
  ]);
  const admMap = new Map();
  admIdx.forEach((rowI, k) => admMap.set(rowI, Number(Array.isArray(admVals) ? admVals[k] : 0) || 0));
  const dailyMap = new Map();
  dailyIdx.forEach((rowI, k) => dailyMap.set(rowI, Number(Array.isArray(dailyVals) ? dailyVals[k] : 0) || 0));

  targets.forEach((row, i) => {
    const em = emails[i];
    const cfg = cfgs[i];
    if (cfg) {
      const used = admMap.get(i) || 0;
      out.set(em, { ok: used < cfg.limit, limit: cfg.limit, used, since: cfg.since });
    } else if (isTopupPlan(row.status)) {
      out.set(em, { ok: false, limit: 0, used: 0 });
    } else {
      const lim = planLimit(row);
      if (lim === Infinity) out.set(em, { ok: true, limit: null, used: 0 });
      else if (lim === 0) out.set(em, { ok: false, limit: 0, used: 0 });
      else {
        const used = dailyMap.get(i) || 0;
        out.set(em, { ok: used < lim, limit: lim, used });
      }
    }
  });
  return out;
}

__exp.quotaCheck = quotaCheck;
__exp.quotaStatus = quotaStatus;
__exp.batchQuotaStatus = batchQuotaStatus;
__exp.quotaConsume = quotaConsume;
return __exp;
})();
function __xAdmin(req) {
  const k = String((req.headers && (req.headers['x-admin-code'] || req.headers['X-Admin-Code'])) || '').trim();
  return !!((process.env.ADMIN_CODE || '').trim()) && k === (process.env.ADMIN_CODE || '').trim();
}
const __TG_MAX_PER_DAY = 13; // Weekday XAUUSD: 3+3+3+3 Scalping + 1 Intraday Auto
const __TG_SESSION_SCALP_CAPS = { ASIA: 3, LONDON: 3, NY_AM: 3, NY_PM: 3 };
const __TG_MAX_INTRADAY_DAY = 1;
const __TG_WEEKEND_CAPS = { SAT: 3, SUN: 2 };
const __TG_MIN_GAP_MS = 45 * 60 * 1000;
const __TG_ACTIVE_KEY = 'tg_active_signals_v1';
const __TG_MEMBERS_KEY = 'tg_vip_members_v1';
const __TG_WIB_MS = 7 * 3600 * 1000;
const __TG_PAUSE_KEY = 'tg_pause_until_v1';
const __TG_ATTEMPT_KEY = 'tg_last_attempt_v1';
const __TG_ATTEMPT_GAP_MS = 15 * 60 * 1000;
const __TG_DAY_MAX = 15;               // total setup per hari
const __TG_GROUP_CAP = 5;              // scalping per sesi (Asia / London / New York)
const __TG_INTRA_DAY_CAP = 3;          // intraday saat jadwal news, per hari
const __TG_READY_DELAY_MS = 5 * 60 * 1000;
const __TG_PENDING_EXPIRE_MS = 3 * 3600 * 1000;
const __TG_RECAP_HOUR_UTC = 21;        // tutup sesi NY (04:00 WIB)
const __TG_PIP_SIZE = 0.1;             // XAUUSD
const __TG_GROUP_OF = { ASIA: 'ASIA', LONDON: 'LONDON', NY_AM: 'NY', NY_PM: 'NY' };
const __TG_GROUP_LABEL = { ASIA: 'Asia', LONDON: 'London', NY: 'New York' };
const __TG_DAYS_ID = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const __TG_MONTHS_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
const __TG_SESSION_STARTS_UTC = [0, 7, 12, 17];

function nextSessionStartMs(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const dayStart = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  for (const h of __TG_SESSION_STARTS_UTC) {
    const t = dayStart + h * 3600000;
    if (t > nowMs) return t;
  }
  return dayStart + 86400000;
}

// ── Penyimpanan Telegram: Upstash KV, otomatis cadangan ke tabel SQL (Neon) bila KV tidak ada / gagal ──
let __tgDbReady = false;
function __tgDbHandle() { try { return __m['lib/db.js'].db; } catch { return null; } }
async function __tgDbInit(db) {
  if (__tgDbReady) return;
  await db.query('create table if not exists tg_kv (k text primary key, v text not null, exp bigint not null)', []);
  __tgDbReady = true;
}
async function __tgDbSet(key, val, ttlSec) {
  try {
    const db = __tgDbHandle();
    if (!db) return false;
    await __tgDbInit(db);
    const payload = typeof val === 'string' ? val : JSON.stringify(val);
    await db.query(
      'insert into tg_kv (k, v, exp) values ($1, $2, $3) on conflict (k) do update set v = excluded.v, exp = excluded.exp',
      [key, payload, Date.now() + Number(ttlSec) * 1000]
    );
    globalThis.__tgKvBackend = 'db';
    return true;
  } catch (e) {
    globalThis.__tgKvLastErr = (globalThis.__tgKvLastErr ? globalThis.__tgKvLastErr + ' | ' : '') + 'DB ' + String((e && e.message) || e).slice(0, 100);
    return false;
  }
}
async function __tgDbGet(key) {
  try {
    const db = __tgDbHandle();
    if (!db) return null;
    await __tgDbInit(db);
    const r = await db.query('select v from tg_kv where k = $1 and exp > $2', [key, Date.now()]);
    const row = r && r.rows && r.rows[0];
    if (!row) return null;
    try { return JSON.parse(row.v); } catch { return row.v; }
  } catch { return null; }
}

async function __tgKvGet(key) {
  let kvAnswered = false;
  try {
    const kvUrl = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
    const kvTok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
    if (kvUrl && kvTok) {
      const r = await fetch(kvUrl, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + kvTok, 'Content-Type': 'application/json' },
        body: JSON.stringify(['GET', key]),
        signal: AbortSignal.timeout(4000),
      });
      const j = await r.json();
      if (r.ok && j && !j.error) {
        kvAnswered = true;
        if (j.result !== undefined && j.result !== null) {
          try { return JSON.parse(j.result); } catch { return j.result; }
        }
      }
    }
  } catch {}
  // KV sehat & menjawab kosong -> percaya, KECUALI kunci undangan/join (jarang dibaca): cek SQL juga, karena data
  // bisa tertulis ke SQL saat KV sempat gagal dan flag __tgKvBackend hanya hidup per-isolate.
  // Kunci lain tidak ke SQL agar Neon tidak dibebani (beban Neon membuat login timeout).
  if (kvAnswered && globalThis.__tgKvBackend !== 'db' && !/^tg_(inv_|user_inv:)/.test(key)) return null;
  return await __tgDbGet(key);
}

async function __tgKvSet(key, val, ttlSec = 172800) {
  let kvErr = '';
  try {
    const kvUrl = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
    const kvTok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
    if (!kvUrl || !kvTok) {
      kvErr = 'ENV kosong: ' + (!kvUrl ? 'URL ' : '') + (!kvTok ? 'TOKEN' : '');
    } else {
      const payload = typeof val === 'string' ? val : JSON.stringify(val);
      const r = await fetch(kvUrl, {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + kvTok, 'Content-Type': 'application/json' },
        body: JSON.stringify(['SET', key, payload, 'EX', String(ttlSec)]),
        signal: AbortSignal.timeout(4000),
      });
      if (!r.ok) {
        let detail = '';
        try { detail = String((await r.text()) || '').slice(0, 120); } catch {}
        kvErr = 'HTTP ' + r.status + (detail ? ' ' + detail : '');
      } else {
        let jj = null;
        try { jj = await r.json(); } catch {}
        if (jj && jj.error) kvErr = String(jj.error).slice(0, 120);
        else { globalThis.__tgKvBackend = 'kv'; return true; }
      }
    }
  } catch (e) { kvErr = 'EXC ' + String((e && e.message) || e).slice(0, 100); }
  globalThis.__tgKvLastErr = 'KV ' + kvErr;
  // Cadangan: simpan ke SQL
  const ok = await __tgDbSet(key, val, ttlSec);
  if (ok) globalThis.__tgKvLastErr = '';
  return ok;
}

// SET NX EX: atomik, hanya satu worker (utama / cadangan) yang dapat lock per run cron
async function __tgKvSetNX(key, val, ttlSec) {
  try {
    const kvUrl = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
    const kvTok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
    if (!kvUrl || !kvTok) return false;
    const r = await fetch(kvUrl, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + kvTok, 'Content-Type': 'application/json' },
      body: JSON.stringify(['SET', key, String(val), 'NX', 'EX', String(ttlSec)]),
      signal: AbortSignal.timeout(4000),
    });
    const j = await r.json();
    return !!(j && j.result === 'OK');
  } catch { return false; }
}

// Kick = ban lalu unban. Unban WAJIB berhasil (retry); kalau gagal user tertahan "diblokir oleh admin" / "tautan kedaluwarsa".
async function __tgKick(token, chatId, userId) {
  try { await __tgApi(token, 'banChatMember', { chat_id: chatId, user_id: userId }); } catch (e) {}
  for (let i = 0; i < 3; i++) {
    try {
      const r = await __tgApi(token, 'unbanChatMember', { chat_id: chatId, user_id: userId, only_if_banned: true });
      if (r && r.ok) return true;
    } catch (e) {}
    await new Promise(r => setTimeout(r, 400 * (i + 1)));
  }
  try { await __tgLog('unban_failed', { uid: String(userId).slice(-4) }); } catch (e) {}
  return false;
}

async function __tgApi(token, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(8000),
  });
  return await r.json();
}

function __tgSessionInfo(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const utcDay = d.getUTCDay(); // 0=Sun, 6=Sat
  const utcHour = d.getUTCHours();
  const wibDate = new Date(nowMs + __TG_WIB_MS).toISOString().slice(0, 10);
  const isWeekend = (utcDay === 0 || utcDay === 6);
  const symbol = 'XAUUSD';

  // Sesi WIB:
  // ASIA:   07:00-14:00 WIB (00:00-06:59 UTC)
  // LONDON: 14:00-19:00 WIB (07:00-11:59 UTC)
  // NY_AM:  19:00-00:00 WIB (12:00-16:59 UTC)
  // NY_PM:  00:00-04:00 WIB (17:00-20:59 UTC)
  let session = null;
  if (utcHour >= 0 && utcHour < 7) session = 'ASIA';
  else if (utcHour >= 7 && utcHour < 12) session = 'LONDON';
  else if (utcHour >= 12 && utcHour < 17) session = 'NY_AM';
  else if (utcHour >= 17 && utcHour < 21) session = 'NY_PM';

  return { session, wibDate, isWeekend, utcDay, symbol };
}

// Trial 2 hari perdagangan (Senin-Jumat, WIB). Sabtu/Minggu tidak dihitung.
// Daftar Sabtu/Minggu dianggap mulai Senin. Berakhir 23:59:59 WIB hari perdagangan ke-2.
function __tgCalcTrialExpiryMs(nowMs = Date.now()) {
  const w = new Date(nowMs + __TG_WIB_MS);
  const dow = w.getUTCDay(); // 0=Min, 6=Sab (WIB)
  let d = w.getUTCDate();
  if (dow === 6) d += 2;      // Sabtu -> Senin
  else if (dow === 0) d += 1; // Minggu -> Senin
  let cur = new Date(Date.UTC(w.getUTCFullYear(), w.getUTCMonth(), d)); // hari ke-1 (hari kerja)
  let counted = 1;
  while (counted < 2) {
    cur = new Date(cur.getTime() + 86400000);
    const cd = cur.getUTCDay();
    if (cd !== 0 && cd !== 6) counted++; // lewati Sabtu & Minggu
  }
  return Date.UTC(cur.getUTCFullYear(), cur.getUTCMonth(), cur.getUTCDate(), 23, 59, 59) - __TG_WIB_MS;
}

// Tier Telegram dari status akun dan saldo (quota_cfg.limit):
// lifetime -> selamanya | regular/trial dengan saldo >= 9000 -> monthly | saldo < 9000 -> trial
// Status legacy 'monthly' tetap dianggap paket sebulan.
async function __tgResolveTier(email) {
  const { getClient } = __m['lib/access.js'];
  const { getQuotaCfg } = __m['lib/quota.js'];
  const c = await getClient(String(email || '').trim().toLowerCase());
  if (!c) return null;
  const st = String(c.status || '').toLowerCase();
  if (st === 'lifetime' || st === 'admin') return { tier: 'lifetime', exp: null };
  const accExp = c.expires_at ? new Date(c.expires_at).getTime() : null;
  if (st === 'monthly') return { tier: 'monthly', exp: accExp };
  const cfg = await getQuotaCfg(c.email);
  const limit = cfg ? Number(cfg.limit) || 0 : 0;
  if (limit >= 9000) return { tier: 'monthly', exp: accExp };
  return { tier: 'trial', exp: null }; // exp dihitung dari join pertama
}


function __tgFmtPrice(v, sym) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v || '-');
  const s = String(sym || '').toUpperCase();
  if (/EURUSD|GBPUSD|AUDUSD|NZDUSD|USDCAD|USDCHF/.test(s)) return n.toFixed(5);
  if (/JPY|XAG/.test(s)) return n.toFixed(3);
  return n.toFixed(2);
}

async function __tgFetchLivePrice(symbol) {
  try {
    const { fetchFallbackLiveSnapshot } = __m['api/candles.js'];
    const snap = await fetchFallbackLiveSnapshot(symbol);
    const px = Number(snap && (snap.price ?? snap.close ?? snap.last));
    if (Number.isFinite(px) && px > 0) return px;
  } catch {}
  return null;
}

// Log singkat alur invite/webhook (maks 30 entri, tanpa data pribadi) untuk diagnosa
async function __tgLog(event, info) {
  try {
    console.log('[tg]', event, JSON.stringify(info || {}));
    let arr = await __tgKvGet('tg_wh_log');
    if (!Array.isArray(arr)) arr = [];
    arr.push({ t: new Date().toISOString(), e: event, ...(info || {}) });
    await __tgKvSet('tg_wh_log', arr.slice(-30), 7 * 86400);
  } catch {}
}

async function __xTelegramInviteHandler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const input = String(body.value || body.email || '').trim();
    if (!input) return res.status(200).json({ ok: false, msg: 'Silakan login terlebih dahulu.' });

    const adminCode = (process.env.ADMIN_CODE || '').trim();
    const isAdmin = !!(adminCode && input === adminCode);
    let userKey = 'admin';
    let userStatus = 'lifetime';
    let userExpiresAt = null;

    if (!isAdmin) {
      const { getClient } = __m['lib/access.js'];
      const c = await getClient(input.toLowerCase());
      if (!c) return res.status(200).json({ ok: false, msg: 'Email tidak terdaftar.' });
      if (c.expires_at && new Date(c.expires_at).getTime() <= Date.now()) {
        return res.status(200).json({ ok: false, msg: 'Masa aktif akun sudah berakhir. Silakan perpanjang akses.' });
      }
      userKey = c.email;
      const tierInfo = await __tgResolveTier(userKey);
      userStatus = tierInfo ? tierInfo.tier : 'trial';
      userExpiresAt = c.expires_at || null;

      if (userStatus === 'trial') {
        const usedTrial = await __tgKvGet('tg_trial_used:' + userKey);
        if (usedTrial && usedTrial.exp && Date.now() > Number(usedTrial.exp)) {
          return res.status(200).json({
            ok: false,
            msg: 'Masa Trial Telegram VIP (2 hari / Senin) sudah berakhir. Silakan upgrade ke Monthly atau Lifetime untuk akses penuh.',
          });
        }
      }
    }

    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    const staticFallback = (process.env.TELEGRAM_INVITE_URL || '').trim();

    if (!token || !chatId) {
      if (staticFallback) return res.status(200).json({ ok: true, inviteUrl: staticFallback, mode: 'static' });
      return res.status(200).json({ ok: false, msg: 'Channel VIP Telegram belum dikonfigurasi oleh admin.' });
    }

    const LINK_TTL_SEC = 7 * 86400;      // masa simpan mapping/claim
    const LINK_VALID_SEC = 24 * 3600;    // masa berlaku link di Telegram (24 jam)
    const userInvKey = 'tg_user_inv:' + userKey;
    const nowSec = Math.floor(Date.now() / 1000);

    // Selalu buat link BARU (tidak pernah pakai ulang link lama yang bisa sudah kedaluwarsa/dicabut di sisi Telegram).
    // User yang sudah terdaftar & sah masuk lewat link ini; link lama user yang sama dicabut agar tidak menumpuk.
    const prevInv = await __tgKvGet(userInvKey);
    const expireSec = nowSec + LINK_VALID_SEC;
    const tg = await __tgApi(token, 'createChatInviteLink', {
      chat_id: chatId,
      name: ('VIP:' + userKey).slice(0, 32),
      creates_join_request: false,
      expire_date: expireSec,
    });
    if (!tg || !tg.ok || !tg.result || !tg.result.invite_link) {
      // Link statis TIDAK dipakai sebagai cadangan: join lewat link statis tidak terpetakan dan akan di-kick penjaga.
      return res.status(200).json({ ok: false, msg: 'Gagal membuat link VIP Telegram: ' + (tg?.description || 'cek izin Admin Bot (Invite Users)') });
    }
    const inviteUrl = tg.result.invite_link;
    const mapSaved = await __tgKvSet('tg_inv_map:' + inviteUrl, { email: userKey, status: userStatus, expires_at: userExpiresAt }, LINK_TTL_SEC);
    if (!mapSaved) {
      try { await __tgApi(token, 'revokeChatInviteLink', { chat_id: chatId, invite_link: inviteUrl }); } catch (e) {}
      return res.status(200).json({ ok: false, msg: 'Server belum bisa menyimpan data undangan (KV). Hubungi admin.' + (globalThis.__tgKvLastErr ? ' [' + String(globalThis.__tgKvLastErr).slice(0, 60) + ']' : '') });
    }
    await __tgKvSet(userInvKey, { inviteUrl, expSec: expireSec }, LINK_TTL_SEC);
    // Claim lama (akun Telegram yang sudah memakai link sebelumnya) dibawa ke link baru agar akun yang sama tidak ditolak.
    if (prevInv && prevInv.inviteUrl && prevInv.inviteUrl !== inviteUrl) {
      try {
        const oldClaim = await __tgKvGet('tg_inv_claim:' + prevInv.inviteUrl);
        if (oldClaim && oldClaim.tgUserId) await __tgKvSet('tg_inv_claim:' + inviteUrl, oldClaim, LINK_TTL_SEC);
        await __tgApi(token, 'revokeChatInviteLink', { chat_id: chatId, invite_link: prevInv.inviteUrl });
      } catch (e) {}
    }
    await __tgLog('invite_created', { saved: true, tier: userStatus, ttlSec: LINK_VALID_SEC });
    return res.status(200).json({ ok: true, inviteUrl, expiresInSec: LINK_VALID_SEC });
  } catch (e) {
    return res.status(200).json({ ok: false, msg: 'Error Telegram invite: ' + (e?.message || 'unknown') });
  }
}

async function __xTelegramWebhookHandler(req, res) {
  if (req.method !== 'POST') return res.status(200).json({ ok: true });
  // Verifikasi secret_token webhook (aktif bila secret TELEGRAM_WEBHOOK_SECRET diisi): tolak update palsu.
  const __whSecret = (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
  if (__whSecret) {
    const got = String((req.headers && (req.headers['x-telegram-bot-api-secret-token'] || req.headers['X-Telegram-Bot-Api-Secret-Token'])) || '').trim();
    if (got !== __whSecret) return res.status(401).json({ ok: false });
  }
  try {
    const update = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});

    // Penjaga & pencatat otomatis untuk user yang masuk langsung lewat link resmi aplikasi.
    const cm = update && update.chat_member;
    if (cm && cm.new_chat_member && cm.new_chat_member.user && cm.chat) {
      const gToken = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
      const gChat = (process.env.TELEGRAM_CHAT_ID || '').trim();
      const u = cm.new_chat_member.user;
      const oldSt = cm.old_chat_member && cm.old_chat_member.status;
      const newSt = cm.new_chat_member.status;
      const joined = (oldSt === 'left' || oldSt === 'kicked') && (newSt === 'member' || newSt === 'restricted');
      const selfJoin = cm.from && String(cm.from.id) === String(u.id); // ditambahkan admin secara manual = bukan self-join
      if (gToken && gChat && String(cm.chat.id) === gChat && joined && selfJoin && !u.is_bot) {
        const exempt = String(process.env.TELEGRAM_ADMIN_IDS || '').split(',').map(x => x.trim()).filter(Boolean);
        let allowed = exempt.includes(String(u.id));
        if (!allowed) allowed = !!(await __tgKvGet('tg_ok_join:' + u.id));
        if (!allowed) {
          const ml = await __tgKvGet(__TG_MEMBERS_KEY);
          allowed = Array.isArray(ml) && ml.some(m => m && String(m.tgUserId) === String(u.id));
        }

        // Validasi link undangan resmi aplikasi sebelum penjaga kick berjalan
        const invUrlCm = cm.invite_link && cm.invite_link.invite_link;
        if (!allowed && invUrlCm) {
          let meta = await __tgKvGet('tg_inv_map:' + invUrlCm);
          if (!meta || !meta.email) { await new Promise(r => setTimeout(r, 1500)); meta = await __tgKvGet('tg_inv_map:' + invUrlCm); }
          if (!meta || !meta.email) {
            const nmCm = String((cm.invite_link && cm.invite_link.name) || '');
            const emCm = nmCm.startsWith('VIP:') ? nmCm.slice(4).trim().toLowerCase() : '';
            if (emCm && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(emCm) && nmCm.length < 32) meta = { email: emCm };
            else if (nmCm.startsWith('VIP:')) {
              // Link VIP buatan bot tapi mapping hilang (gangguan KV): jangan kick user sah, catat untuk dicek admin.
              await __tgLog('join_unmapped_grace', { nameLen: nmCm.length });
              return res.status(200).json({ ok: true });
            }
          }
          if (meta && meta.email) {
            const t = await __tgResolveTier(meta.email);
            if (t) {
              const claimKey = 'tg_inv_claim:' + invUrlCm;
              const claim = await __tgKvGet(claimKey);
              const claimedByOther = claim && claim.tgUserId && String(claim.tgUserId) !== String(u.id);
              let trialExpired = false;
              let tgExp = t.exp;
              if (t.tier === 'trial') {
                const prev = await __tgKvGet('tg_trial_used:' + meta.email);
                if (prev && prev.exp && Date.now() > Number(prev.exp)) trialExpired = true;
                else {
                  tgExp = prev && prev.exp ? Number(prev.exp) : __tgCalcTrialExpiryMs(Date.now());
                  await __tgKvSet('tg_trial_used:' + meta.email, { exp: tgExp, tgUserId: u.id }, 35 * 86400);
                }
              }
              if (!claimedByOther && !trialExpired) {
                if (!claim) await __tgKvSet(claimKey, { tgUserId: u.id }, 7 * 86400);
                let members = await __tgKvGet(__TG_MEMBERS_KEY);
                if (!Array.isArray(members)) members = [];
                if (meta.email !== 'admin') {
                  const olds = members.filter(m => m && m.email === meta.email && String(m.tgUserId) !== String(u.id));
                  for (const o of olds) {
                    await __tgKick(gToken, gChat, o.tgUserId);
                  }
                  if (olds.length) await __tgLog('old_account_replaced', { count: olds.length });
                  members = members.filter(m => !(m && m.email === meta.email && String(m.tgUserId) !== String(u.id)));
                }
                members = members.filter(m => m && m.tgUserId !== u.id);
                members.push({ tgUserId: u.id, email: meta.email, status: t.tier, tgExp, joinedAt: Date.now() });
                await __tgKvSet(__TG_MEMBERS_KEY, members, 90 * 86400);
                await __tgKvSet('tg_ok_join:' + u.id, 1, 600);
                await __tgLog('direct_join_ok', { tier: t.tier });
                allowed = true;
              }
            }
          }
        }

        if (!allowed) {
          await __tgKick(gToken, gChat, u.id);
          await __tgLog('outside_join_kicked', { via: invUrlCm ? 'link' : 'unknown' });
        }
      }
      return res.status(200).json({ ok: true });
    }

    const reqJoin = update && update.chat_join_request;
    if (!reqJoin || !reqJoin.from || !reqJoin.chat) {
      await __tgLog('webhook_other', { keys: Object.keys(update || {}).slice(0, 5) });
      return res.status(200).json({ ok: true });
    }

    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = String(reqJoin.chat.id);
    const tgUserId = reqJoin.from.id;
    const invUrl = reqJoin.invite_link && reqJoin.invite_link.invite_link;
    if (!token || !invUrl) {
      await __tgLog('join_skip', { reason: !token ? 'no_token' : 'no_invite_link' });
      return res.status(200).json({ ok: true });
    }

    const decline = async (reason) => {
      const r = await __tgApi(token, 'declineChatJoinRequest', { chat_id: chatId, user_id: tgUserId });
      await __tgLog('join_declined', { reason, tgOk: !!(r && r.ok), tgErr: r && !r.ok ? r.description : undefined });
      return res.status(200).json({ ok: true });
    };

    let meta = await __tgKvGet('tg_inv_map:' + invUrl);
    if (!meta || !meta.email) {
      // Cadangan: nama link berformat "VIP:<email>" (dipotong 32 karakter, jadi hanya andal untuk email pendek)
      const nm = String((reqJoin.invite_link && reqJoin.invite_link.name) || '');
      const em = nm.startsWith('VIP:') ? nm.slice(4).trim().toLowerCase() : '';
      if (em && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em) && em.length < 28) {
        meta = { email: em };
        await __tgLog('join_map_fallback', { by: 'name' });
      } else {
        return await decline('no_invite_map');
      }
    }

    const t = await __tgResolveTier(meta.email);
    if (!t) return await decline('no_tier_or_account');

    // Satu link hanya untuk satu akun Telegram: yang pertama meminta. Akun lain lewat link yang sama ditolak.
    const claimKey = 'tg_inv_claim:' + invUrl;
    const claim = await __tgKvGet(claimKey);
    if (claim && claim.tgUserId && String(claim.tgUserId) !== String(tgUserId)) return await decline('link_used_by_other');
    if (!claim) await __tgKvSet(claimKey, { tgUserId }, 7 * 86400);

    let tgExp = t.exp; // lifetime = null, monthly = expires_at
    if (t.tier === 'trial') {
      // Trial: 2 hari dari JOIN PERTAMA (Senin-Jumat), tidak diperpanjang oleh top-up
      const prev = await __tgKvGet('tg_trial_used:' + meta.email);
      if (prev && prev.exp && Date.now() > Number(prev.exp)) return await decline('trial_expired');
      tgExp = prev && prev.exp ? Number(prev.exp) : __tgCalcTrialExpiryMs(Date.now());
      await __tgKvSet('tg_trial_used:' + meta.email, { exp: tgExp, tgUserId }, 35 * 86400);
    }

    let members = await __tgKvGet(__TG_MEMBERS_KEY);
    if (!Array.isArray(members)) members = [];
    // Satu email = satu akun Telegram aktif. Akun lama dengan email yang sama dikeluarkan saat akun baru bergabung.
    if (meta.email !== 'admin') {
      const olds = members.filter(m => m && m.email === meta.email && String(m.tgUserId) !== String(tgUserId));
      for (const o of olds) {
        await __tgKick(token, chatId, o.tgUserId);
      }
      if (olds.length) await __tgLog('old_account_replaced', { count: olds.length });
      members = members.filter(m => !(m && m.email === meta.email && String(m.tgUserId) !== String(tgUserId)));
    }

    await __tgKvSet('tg_ok_join:' + tgUserId, 1, 600);
    const ap = await __tgApi(token, 'approveChatJoinRequest', { chat_id: chatId, user_id: tgUserId });
    await __tgLog('join_approved', { tier: t.tier, tgOk: !!(ap && ap.ok), tgErr: ap && !ap.ok ? ap.description : undefined });

    members = members.filter(m => m && m.tgUserId !== tgUserId);
    members.push({ tgUserId, email: meta.email, status: t.tier, tgExp, joinedAt: Date.now() });
    await __tgKvSet(__TG_MEMBERS_KEY, members, 90 * 86400);
    return res.status(200).json({ ok: true });
  } catch (e) {
    await __tgLog('webhook_error', { msg: String((e && e.message) || e).slice(0, 120) });
    return res.status(200).json({ ok: true });
  }
}

// Admin: daftar member VIP Telegram (tier, masa aktif, sisa hari) untuk pemantauan.
async function __xTelegramMembersHandler(req, res) {
  if (!__xAdmin(req)) return res.status(401).json({ ok: false, msg: 'Akses admin ditolak.' });
  try {
    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    const list = await __tgKvGet(__TG_MEMBERS_KEY);
    const now = Date.now();
    const fmt = (ms) => new Date(Number(ms) + __TG_WIB_MS).toISOString().replace('T', ' ').slice(0, 16) + ' WIB';
    const rows = (Array.isArray(list) ? list : []).filter(Boolean).map((m) => {
      const exp = m.tgExp ? Number(m.tgExp) : null;
      return {
        email: m.email,
        tgUserId: m.tgUserId,
        tier: m.status, // trial | monthly | lifetime
        joinedAt: m.joinedAt ? fmt(m.joinedAt) : null,
        expiresAt: exp ? fmt(exp) : 'selamanya',
        daysLeft: exp ? Math.max(0, Math.ceil((exp - now) / 86400000)) : null,
        expired: !!(exp && now > exp),
      };
    });
    const summary = { trial: 0, monthly: 0, lifetime: 0, expiredNotKicked: 0 };
    for (const r of rows) {
      if (summary[r.tier] != null) summary[r.tier]++;
      if (r.expired) summary.expiredNotKicked++;
    }
    let telegramCount = null; // total anggota channel menurut Telegram (termasuk admin dan bot)
    if (token && chatId) {
      try {
        const r = await __tgApi(token, 'getChatMemberCount', { chat_id: chatId });
        if (r && r.ok) telegramCount = Number(r.result);
      } catch {}
    }
    return res.status(200).json({ ok: true, summary, listed: rows.length, telegramCount, rows });
  } catch (e) {
    return res.status(200).json({ ok: false, msg: 'Error: ' + (e && e.message || 'unknown') });
  }
}

// Admin: bebaskan user yang terlanjur "diblokir" oleh penjaga (body: { email } atau { tgUserId }).
async function __xTelegramUnbanHandler(req, res) {
  if (!__xAdmin(req)) return res.status(401).json({ ok: false, msg: 'Akses admin ditolak.' });
  try {
    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const ids = new Set();
    if (body.tgUserId) ids.add(String(body.tgUserId));
    const em = String(body.email || '').trim().toLowerCase();
    if (em) {
      const inv = await __tgKvGet('tg_user_inv:' + em);
      if (inv && inv.inviteUrl) {
        const cl = await __tgKvGet('tg_inv_claim:' + inv.inviteUrl);
        if (cl && cl.tgUserId) ids.add(String(cl.tgUserId));
      }
      const ml = await __tgKvGet(__TG_MEMBERS_KEY);
      for (const m of (Array.isArray(ml) ? ml : [])) if (m && m.email === em && m.tgUserId) ids.add(String(m.tgUserId));
    }
    if (!ids.size) return res.status(200).json({ ok: false, msg: 'tgUserId tidak ditemukan. Kirim tgUserId langsung.' });
    const out = [];
    for (const id of ids) {
      const r = await __tgApi(token, 'unbanChatMember', { chat_id: chatId, user_id: Number(id), only_if_banned: true });
      out.push({ tgUserId: id, ok: !!(r && r.ok), err: r && !r.ok ? r.description : undefined });
    }
    return res.status(200).json({ ok: true, results: out });
  } catch (e) {
    return res.status(200).json({ ok: false, msg: 'Error: ' + (e && e.message || 'unknown') });
  }
}

async function __xTelegramStatusHandler(req, res) {
  const token = !!(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = !!(process.env.TELEGRAM_CHAT_ID || '').trim();
  const info = __tgSessionInfo();
  const qDay = Number(await __tgKvGet(`tg_quota_day:${info.wibDate}`)) || 0;
  const qAsia = Number(await __tgKvGet(`tg_quota:${info.wibDate}:ASIA`)) || 0;
  const qLon = Number(await __tgKvGet(`tg_quota:${info.wibDate}:LONDON`)) || 0;
  const qNyAm = Number(await __tgKvGet(`tg_quota:${info.wibDate}:NY_AM`)) || 0;
  const qNyPm = Number(await __tgKvGet(`tg_quota:${info.wibDate}:NY_PM`)) || 0;
  const qIntra = Number(await __tgKvGet(`tg_quota_intraday:${info.wibDate}`)) || 0;
  const active = (await __tgKvGet(__TG_ACTIVE_KEY)) || [];
  const kvOk = !!(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL) && !!(process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN);
  globalThis.__tgKvLastErr = '';
  const kvSetOk = await __tgKvSet('tg_kv_selftest', { t: Date.now() }, 60);
  const kvSetErr = kvSetOk ? '' : (globalThis.__tgKvLastErr || 'unknown');
  const kvGetOk = !!(await __tgKvGet('tg_kv_selftest'));
  const joinLog = ((await __tgKvGet('tg_wh_log')) || []).slice(-15);
  return res.status(200).json({
    ok: true,
    kvOk,
    kvTest: { urlSet: !!(process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL), tokenSet: !!(process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN), write: kvSetOk, read: kvGetOk, backend: globalThis.__tgKvBackend || '', error: kvSetErr },
    joinLog,
    configured: token && chatId,
    hasToken: token,
    hasChatId: chatId,
    tgEnvNames: Object.keys(process.env || {}).filter(k => /TELE|TG/i.test(k)),
    symbol: info.symbol,
    isWeekend: info.isWeekend,
    session: info.session,
    wibDate: info.wibDate,
    quota: {
      DAILY: qDay,
      maxPerDay: info.isWeekend ? (info.utcDay === 6 ? __TG_WEEKEND_CAPS.SAT : __TG_WEEKEND_CAPS.SUN) : __TG_MAX_PER_DAY,
      ASIA: qAsia,
      LONDON: qLon,
      NY_AM: qNyAm,
      NY_PM: qNyPm,
      INTRADAY_AUTO: qIntra,
    },
    activeSignals: Array.isArray(active) ? active.length : 0,
  });
}

function __tgUtcDate(ms = Date.now()) { return new Date(ms).toISOString().slice(0, 10); }
function __tgDateLabel(ms) {
  const d = new Date(ms);
  return `${__TG_DAYS_ID[d.getUTCDay()]}, ${d.getUTCDate()} ${__TG_MONTHS_ID[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
function __tgPips(sig, px) {
  const dir = sig.signal === 'BUY' ? 1 : -1;
  return Math.round((dir * (px - sig.entry) / __TG_PIP_SIZE) * 10) / 10;
}
function __tgFmtPips(v) { return (v >= 0 ? '+' : '') + v.toFixed(1) + ' pip'; }
// BE SL+: 15% dari entry ke TP1, dibatasi 10-15 pip
function __tgBeSlPrice(sig) {
  const distPips = Math.abs(sig.tp1 - sig.entry) / __TG_PIP_SIZE;
  const offPips = Math.min(15, Math.max(10, distPips * 0.15));
  const off = offPips * __TG_PIP_SIZE;
  return sig.signal === 'BUY' ? sig.entry + off : sig.entry - off;
}
async function __tgCountersGet(date) {
  return (await __tgKvGet(`tg_cnt_v2:${date}`)) || { total: 0, intra: 0, ASIA: 0, LONDON: 0, NY: 0 };
}
async function __tgCountersSet(date, c) { await __tgKvSet(`tg_cnt_v2:${date}`, c, 172800); }

// Auto-kick member yang masa aktifnya habis (cron). Kunci lock sendiri, tidak bentrok dengan cron sinyal di worker utama.
async function __tgSweep(env) {
  if (env && typeof env === 'object') {
    for (const k of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) {
      if (env[k] && !process.env[k]) process.env[k] = String(env[k]);
    }
  }
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) return;
  const gotLock = await __tgKvSetNX('tg_sweep_lock_v1', 'tgworker:' + Date.now(), 600);
  if (!gotLock) return;
  try {
    const members = await __tgKvGet(__TG_MEMBERS_KEY);
    if (Array.isArray(members) && members.length) {
      const kept = [];
      let mChanged = false;
      for (const m of members) {
        if (!m || !m.tgUserId) continue;
        let effExp = m.tgExp;
        if (m.email && m.email !== 'admin') {
          try {
            const t = await __tgResolveTier(m.email);
            if (t) {
              const newExp = t.tier === 'trial' ? m.tgExp : t.exp;
              if (m.status !== t.tier || m.tgExp !== newExp) { m.status = t.tier; m.tgExp = newExp; mChanged = true; }
              effExp = newExp;
            }
          } catch {}
        }
        if (effExp && Date.now() > Number(effExp)) {
          await __tgKick(token, chatId, m.tgUserId);
          mChanged = true;
          continue;
        }
        kept.push(m);
      }
      if (mChanged) await __tgKvSet(__TG_MEMBERS_KEY, kept, 90 * 86400);
    }
  } catch (e) { console.error('[tg-sweep]', e && e.message); }
}

const ROUTES = {
  '/api/telegram/invite': __xTelegramInviteHandler,
  '/api/telegram/status': __xTelegramStatusHandler,
  '/api/telegram/members': __xTelegramMembersHandler,
  '/api/telegram/unban': __xTelegramUnbanHandler,
  '/api/telegram/webhook': __xTelegramWebhookHandler,
};
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,DELETE,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization,x-api-key,x-admin-code',
};
async function toReq(request, url) {
  let body;
  if (request.method === 'POST' || request.method === 'PUT') {
    const text = await request.text();
    try { body = text ? JSON.parse(text) : {}; } catch { body = {}; }
  }
  return { method: request.method, headers: Object.fromEntries(request.headers), query: Object.fromEntries(url.searchParams), body };
}
function makeRes(out) {
  const res = {
    status(c) { out.status = c; return res; },
    setHeader(k, v) { out.headers[k.toLowerCase()] = String(v); return res; },
    json(o) { out.payload = JSON.stringify(o); out.headers['content-type'] = 'application/json; charset=utf-8'; return res; },
    send(b) { out.payload = typeof b === 'string' ? b : JSON.stringify(b); return res; },
    end(b) { if (b !== undefined) out.payload = b; return res; },
  };
  return res;
}
export default {
  async fetch(request, env) {
    if (env && typeof env === 'object') {
      for (const k of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'TELEGRAM_INVITE_URL', 'TELEGRAM_ADMIN_IDS', 'TELEGRAM_WEBHOOK_SECRET', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'ADMIN_CODE']) {
        if (typeof env[k] === 'string' && env[k]) process.env[k] = env[k];
      }
    }
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    if (url.pathname === '/' ) return new Response(JSON.stringify({ ok: true, service: 'alusignalz-telegram' }), { status: 200, headers: { ...CORS, 'content-type': 'application/json' } });
    const handler = ROUTES[url.pathname];
    if (!handler) return new Response(JSON.stringify({ ok: false, error: 'endpoint tidak dikenal: ' + url.pathname }), { status: 404, headers: { ...CORS, 'content-type': 'application/json' } });
    const out = { status: 200, headers: { ...CORS }, payload: '' };
    try { await handler(await toReq(request, url), makeRes(out)); }
    catch (e) { out.status = 500; out.payload = JSON.stringify({ ok: false, error: String((e && e.message) || e).slice(0, 200) }); out.headers['content-type'] = 'application/json; charset=utf-8'; }
    return new Response(out.payload, { status: out.status, headers: out.headers });
  },
  async scheduled(event, env, ctx) {
    const job = __tgSweep(env).catch(e => console.error('[tg-cron]', e && e.message));
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(job);
    else await job;
  },
};
