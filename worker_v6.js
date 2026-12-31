import zlib from 'node:zlib';
// Bundel Worker alusignalz (satu file). Dibuat otomatis dari paket worker_full.
const __m = {};

// ============================================================================
// SUMBER KATALIS TUNGGAL: kalender (ForexFactory + Biquote) dan berita (Biquote).
// Dipakai bersama oleh Signal Z (generate) dan Macro tab (/api/macro) supaya keduanya selalu sama.
// ============================================================================
const DADAK_RE = /\b(fed|fomc|powell|cpi|inflation|inflasi|nfp|payrolls?|jobless|unemployment|gdp|pce|ecb|boj|boe|tariff|sanction|sanksi|war|perang|attack|serangan|missile|rudal|ceasefire|gencatan|opec|iran|israel|russia|ukraine|trump|rate cut|rate hike|suku bunga|default|crisis|krisis|shutdown)\b/i;
const __CAT = { at: 0, data: null, inflight: null };
const CAT_TTL_MS = 120000;
// Helper jadwal news (WIB) & libur bank/global (manual, perbarui tiap tahun)
function wibDayStartMs(ms = Date.now()) { const w = ms + 7 * 3600000; return Math.floor(w / 86400000) * 86400000 - 7 * 3600000; }
function wibHm(ms) { return new Date(Number(ms) + 7 * 3600000).toISOString().slice(11, 16); }
const HOLIDAYS_2026 = {
  '2026-01-01': 'Tahun Baru (US bank tutup)', '2026-01-19': 'MLK Day (US bank tutup)', '2026-02-16': 'Presidents Day (US bank tutup)',
  '2026-05-25': 'Memorial Day (US bank tutup)', '2026-06-19': 'Juneteenth (US bank tutup)', '2026-07-03': 'Independence Day observed (US bank tutup)',
  '2026-09-07': 'Labor Day (US bank tutup)', '2026-10-12': 'Columbus Day (US bank tutup)', '2026-11-11': 'Veterans Day (US bank tutup)',
  '2026-11-26': 'Thanksgiving (US bank tutup)', '2026-12-25': 'Natal (US bank tutup, likuiditas global tipis)',
};
const CAT_FALLBACK = { fetchedAt: 0, sources: [], news: { ok: false, rows: [], err: 'belum diambil' }, calendar: { ok: false, rows: [], err: 'belum diambil' } };
function __catTimeout(p, ms, fb) { return Promise.race([p.catch(() => fb), new Promise(r => setTimeout(() => r(fb), ms))]); }
async function getMarketCatalysts({ force = false } = {}) {
  const now = Date.now();
  if (!force && __CAT.data && now - __CAT.at < CAT_TTL_MS) return __CAT.data;
  if (__CAT.inflight) return __CAT.inflight;
  __CAT.inflight = (async () => {
    const newsFn = __m['lib/news.js'].getNews;
    const calFn = __m['lib/calendar.js'].getCalendar;
    const [newsRes, calRes] = await Promise.all([
      __catTimeout(newsFn({ limit: 40 }).then(rows => ({ ok: true, rows: Array.isArray(rows) ? rows : [], err: null })), 9000, { ok: false, rows: [], err: 'timeout berita' }),
      __catTimeout(calFn({ impact: 'High,Medium,Low', limit: 100, fromMs: wibDayStartMs() }).then(rows => ({ ok: true, rows: Array.isArray(rows) ? rows : [], err: null })), 9000, { ok: false, rows: [], err: 'timeout kalender' }),
    ]);
    const data = { fetchedAt: Date.now(), news: newsRes, calendar: calRes, sources: ['Biquote (berita)', 'ForexFactory + Biquote (kalender)'] };
    if (newsRes.ok || calRes.ok) { __CAT.at = Date.now(); __CAT.data = data; }
    return data;
  })().finally(() => { __CAT.inflight = null; });
  return __CAT.inflight;
}
__m['lib/db.js'] = (() => {
const __exp = {};
// lib/db.js — Postgres untuk Cloudflare Workers (tanpa TCP, tanpa npm) dengan DATABASE UTAMA + CADANGAN.
// Utama   : DATABASE_URL         (+ DB_PROVIDER=neon|supabase bila tidak terdeteksi dari alamatnya)
// Cadangan: DATABASE_URL_BACKUP  (+ DB_PROVIDER_BACKUP) — opsional; dipakai otomatis bila utama gagal.
// Neon -> SQL-over-HTTP. Supabase -> fungsi exec_sql (SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY).
const SB_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_KEY || '';
const kindOf = (conn, forced) => (forced || (/supabase\./i.test(conn) ? 'supabase' : 'neon')).toLowerCase();
const PRIMARY = { name: 'utama', conn: process.env.DATABASE_URL || process.env.POSTGRES_URL || '', kind: kindOf(process.env.DATABASE_URL || process.env.POSTGRES_URL || '', process.env.DB_PROVIDER) };
const BACKUP = process.env.DATABASE_URL_BACKUP
  ? { name: 'cadangan', conn: process.env.DATABASE_URL_BACKUP, kind: kindOf(process.env.DATABASE_URL_BACKUP, process.env.DB_PROVIDER_BACKUP) }
  : null;
const dbErr = (msg, status) => Object.assign(new Error(msg), { status });

function sbBase(conn) {
  const env = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  if (env) return env;
  const m = conn.match(/db\.([a-z0-9]+)\.supabase\./i) || conn.match(/postgres\.([a-z0-9]+):/i);
  if (!m) throw dbErr('Isi SUPABASE_URL (https://xxxx.supabase.co) di secret Worker');
  return 'https://' + m[1] + '.supabase.co';
}

async function neonQuery(conn, text, params) {
  const u = new URL(conn);
  const r = await fetch('https://' + u.host + '/sql', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Neon-Connection-String': conn },
    body: JSON.stringify({ query: text, params }),
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) throw dbErr('DB HTTP ' + r.status + ': ' + (await r.text()).slice(0, 200), r.status);
  const j = await r.json();
  return { rows: j.rows || [], rowCount: j.rowCount };
}

// Supabase: semua query lewat fungsi SQL exec_sql (lihat supabase-migrate.sql).
async function supabaseQuery(conn, text, params) {
  if (!SB_KEY) throw dbErr('SUPABASE_SERVICE_ROLE_KEY belum diisi');
  const r = await fetch(sbBase(conn) + '/rest/v1/rpc/exec_sql', {
    method: 'POST',
    headers: { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: text, p: params || [] }),
    signal: AbortSignal.timeout(6000),
  });
  if (!r.ok) throw dbErr('DB HTTP ' + r.status + ': ' + (await r.text()).slice(0, 200), r.status);
  const j = await r.json();
  return { rows: (j && j.rows) || [], rowCount: j && j.rowCount };
}

const runOn = (d, text, params) => d.kind === 'supabase' ? supabaseQuery(d.conn, text, params) : neonQuery(d.conn, text, params);

// Tabel yang dibuat otomatis di database CADANGAN bila belum ada (error 42P01 "relation ... does not exist").
const BACKUP_DDL = {
  clients: 'create table if not exists clients (email text primary key, status text, expires_at timestamptz, trial_bot_used boolean not null default false, data jsonb)',
  audit_log: 'create table if not exists audit_log (id bigserial primary key, at timestamptz not null default now(), admin_id text not null, kategori text not null, email text, quota_val integer, harga_rp bigint, metode text, catatan text)',
  quota_kv: 'create table if not exists quota_kv (k text primary key, v text not null, exp bigint not null default 0)',
  tg_kv: 'create table if not exists tg_kv (k text primary key, v text not null, exp bigint not null)',
};
// Data awal klien dari database Neon lama (72 klien) — otomatis diisi ke cadangan bila tabel clients kosong.
const SEED_CLIENTS = [
  ["alutoha.work@gmail.com","lifetime","2036-11-02T10:21:17.572Z",false],
  ["rizqiputra1111@gmail.com","monthly","2026-12-05T15:13:35.022Z",false],
  ["yogiarif23@gmail.com","lifetime","2036-11-06T15:03:06.853Z",false],
  ["mkwm99@gmail.com","trial","2026-11-13T13:20:21.329Z",false],
  ["bemfips@gmail.com","trial","2026-11-13T13:21:35.990Z",false],
  ["harizhamdi88@gmail.com","trial","2026-11-13T17:07:10.920Z",false],
  ["omer.1.hussien@gmail.com","trial","2026-11-13T17:09:10.346Z",false],
  ["mohdjamal.termizi@gmail.com","trial","2026-11-14T03:11:48.381Z",false],
  ["mondher.a@gmail.com","trial","2026-11-14T08:00:09.532Z",false],
  ["gidigidi130@gmail.com","trial","2026-11-14T08:01:07.390Z",false],
  ["dk.kdennz21@gmail.com","trial","2026-11-14T10:09:45.601Z",false],
  ["hamzahaziz575@gmail.com","trial","2026-11-14T12:39:12.828Z",false],
  ["fariskhetran@gmail.com","trial","2026-11-14T13:19:21.956Z",false],
  ["iwanverdio@gmail.com","trial","2026-11-14T15:17:04.305Z",false],
  ["dineshseh2006@yahoo.com","trial","2026-11-15T00:57:23.883Z",false],
  ["vkimny@gmail.com","trial","2026-11-15T02:37:20.550Z",false],
  ["innocentraj817@gmail.com","trial","2026-11-15T02:38:11.151Z",false],
  ["apdozweil@gmail.com","trial","2026-11-15T05:10:38.225Z",false],
  ["tototahet9@gmail.com","trial","2026-11-15T08:53:35.721Z",false],
  ["ngantukcouy@gmail.com","trial","2026-11-15T11:46:25.214Z",false],
  ["wisewellness71@gmail.com","trial","2026-11-15T12:32:35.404Z",false],
  ["alutrader7793@gmail.com","trial","2026-11-15T12:55:28.603Z",false],
  ["kbanjo37@gmail.com","trial","2026-11-15T13:58:11.988Z",false],
  ["yamatesasuke20@gmail.com","trial","2026-11-15T14:25:16.807Z",false],
  ["josue.sumaili.matembere@gmail.com","trial","2026-11-15T15:43:17.928Z",false],
  ["ausjaifusick@yahoo.com","trial","2026-11-15T17:07:42.105Z",false],
  ["sigubis12@gmail.com","trial","2026-11-15T17:12:09.340Z",false],
  ["michaelpea8@gmail.com","trial","2026-11-16T03:25:05.145Z",false],
  ["isadf5580@gmail.com","trial","2026-11-16T06:23:51.415Z",false],
  ["egikwiratama8@gmail.com","trial","2026-11-16T09:18:22.525Z",false],
  ["elterbo0500@gmail.com","trial","2026-11-16T09:18:47.872Z",false],
  ["khanwusman370@gmail.com","trial","2026-11-16T09:32:12.412Z",false],
  ["asankadilhara1985@gmail.com","trial","2026-11-16T16:16:21.789Z",false],
  ["ademisbahuljannah@gmail.com","trial","2026-11-18T03:45:36.824Z",false],
  ["zilalalquro05@gmail.com","trial","2026-11-18T06:09:01.885Z",false],
  ["nyavonyaiko@gmail.com","trial","2026-11-18T06:10:02.802Z",false],
  ["arjendamnhead@gmail.com","trial","2026-11-18T08:19:45.736Z",false],
  ["aaaaa@gmail.com","trial","2026-11-18T08:37:21.394Z",false],
  ["ga_amina@hotmail.fr","trial","2026-11-18T08:45:41.543Z",false],
  ["drdev404@gmail.com","trial","2026-11-18T09:05:33.093Z",false],
  ["amortn373@gmail.com","trial","2026-11-18T09:20:14.676Z",false],
  ["sashagor.me@gmail.com","trial","2026-11-19T08:20:59.592Z",false],
  ["petahmuya7@gmail.com","trial","2026-11-19T08:22:36.305Z",false],
  ["riyantorl87@gmail.com","trial","2026-11-19T08:23:35.089Z",false],
  ["mihirantrading@gmail.com","trial","2026-11-19T08:24:16.088Z",false],
  ["resultff341@gmail.com","trial","2026-11-19T08:25:10.423Z",false],
  ["ranaivojaonajudicael@gmail.com","trial","2026-11-19T08:25:57.250Z",false],
  ["woetodgaming@gmail.com","trial","2026-11-19T08:27:39.327Z",false],
  ["tryout1945@gmail.com","trial","2026-11-19T08:28:11.991Z",false],
  ["invetra@outlook.com","trial","2026-11-19T08:31:34.098Z",false],
  ["gopim238405@gmail.com","lifetime","2036-11-13T08:32:51.101Z",false],
  ["zoniojayjay@rocketmail.com","trial","2026-11-19T08:34:23.407Z",false],
  ["akmalshamsuddin@gmail.com","trial","2026-11-19T08:35:05.407Z",false],
  ["kakunguti1221@gmail.com","trial","2026-11-19T08:36:38.411Z",false],
  ["erwanerwan543@gmail.com","trial","2026-11-19T08:39:19.136Z",false],
  ["tiisetsotee6@gmail.com","trial","2026-11-19T08:57:27.148Z",false],
  ["sahidyulianto98@gmail.com","trial","2026-11-19T08:58:32.153Z",false],
  ["doktorthanos@gmail.com","trial","2026-11-19T08:59:32.855Z",false],
  ["octalindamalang@gmail.com","trial","2026-11-19T09:01:18.404Z",false],
  ["nurainiyunita2106@gmail.com","trial","2026-11-19T10:36:40.413Z",false],
  ["adryandx@gmail.com","trial","2026-11-19T11:02:41.391Z",false],
  ["chellelarioza@gmail.com","trial","2026-11-19T11:19:04.388Z",false],
  ["vishalkumar.20@hotmail.com","trial","2026-11-19T12:16:42.970Z",false],
  ["josepersa97@gmail.com","trial","2026-11-19T13:22:41.341Z",false],
  ["ataylar3888@gmail.com","trial","2026-11-19T13:48:03.980Z",false],
  ["supriyantoagus2530@gmail.com","lifetime","2036-11-13T23:22:07.857Z",false],
  ["fitriyusuf@gmail.com","trial","2026-11-20T03:03:35.326Z",false],
  ["mshanakabrad6@gmail.com","trial","2026-11-20T04:54:47.198Z",false],
  ["banusurya15@gmail.com","trial","2026-11-20T09:16:37.560Z",false],
  ["rivimedhina2@gmail.com","trial","2026-11-21T05:48:55.023Z",false],
  ["aldiansyahpratama034@gmail.com","trial","2026-11-21T05:49:46.952Z",false],
  ["mdkhairulalmsajal@gmail.com","trial","2026-11-21T08:54:55.063Z",false],
];
let backupSeedChecked = false, backupSeedPromise = null;
async function ensureBackupClientsSeeded() {
  if (!BACKUP || backupSeedChecked) return;
  if (backupSeedPromise) return backupSeedPromise;
  backupSeedPromise = (async () => {
    try {
      let count = 0;
      try {
        const c = await runOn(BACKUP, 'select count(*)::int as n from clients', []);
        count = Number((c.rows && c.rows[0] && c.rows[0].n) || 0);
      } catch (e) {
        const m = String(e.message).match(/relation\W+(\w+)\W+does not exist/);
        if (!m || m[1] !== 'clients') throw e;
        await runOn(BACKUP, BACKUP_DDL.clients, []);
        count = 0;
      }
      if (count === 0) {
        const ps = [];
        const vals = SEED_CLIENTS.map((r, k) => {
          ps.push(r[0], r[1], r[2], !!r[3]);
          return '($' + (k * 4 + 1) + ',$' + (k * 4 + 2) + ',$' + (k * 4 + 3) + ',$' + (k * 4 + 4) + ')';
        }).join(',');
        await runOn(BACKUP, 'insert into clients (email, status, expires_at, trial_bot_used) values ' + vals + ' on conflict (email) do nothing', ps);
      }
      backupSeedChecked = true;
    } catch (e) {
      console.warn('auto-seed klien cadangan gagal:', e.message);
    } finally {
      backupSeedPromise = null;
    }
  })();
  return backupSeedPromise;
}
async function runBackup(text, params) {
  if (/\bclients\b/i.test(text) && !backupSeedChecked) {
    await ensureBackupClientsSeeded();
  }
  try { return await runOn(BACKUP, text, params); }
  catch (e) {
    const m = String(e.message).match(/relation\W+(\w+)\W+does not exist/);
    if (!m || !BACKUP_DDL[m[1]]) throw e;
    await runOn(BACKUP, BACKUP_DDL[m[1]], []);
    if (m[1] === 'clients' && !backupSeedChecked) await ensureBackupClientsSeeded();
    return runOn(BACKUP, text, params);
  }
}

// Pindah ke cadangan untuk masalah koneksi/kuota/server — termasuk pesan error kuota Neon meski status HTTP 400/404.
const isQuotaErr = e => /quota|limit|exceeded|compute time|data transfer|suspended|out of storage/i.test(String((e && e.message) || ''));
const shouldFailover = e => !e.status || e.status >= 500 || [401, 402, 403, 429].includes(e.status) || isQuotaErr(e);
const isWrite = t => !/^\s*(select|with)\b/i.test(t) || /\b(insert|update|delete)\b/i.test(t);
// Hanya data penting yang disalin ke cadangan. Counter kuota/Telegram (chatty) tidak disalin.
const mirrorable = t => /\b(clients|audit_log)\b/i.test(t);

let primaryDownUntil = 0, lastSource = 'utama', lastSync = 0;
const db = {
  get lastSource() { return lastSource; },
  // Salin daftar klien yang baru dibaca dari DB utama ke cadangan (maks tiap 10 menit, best effort).
  async syncClients(rows) {
    if (!BACKUP || lastSource !== 'utama' || !rows || !rows.length || Date.now() - lastSync < 600000) return 0;
    lastSync = Date.now();
    try {
      let n = 0;
      for (let i = 0; i < rows.length; i += 150) {
        const part = rows.slice(i, i + 150), ps = [];
        const vals = part.map((r, k) => { ps.push(r.email, r.status, r.expires_at, !!r.trial_bot_used); return '($' + (k * 4 + 1) + ',$' + (k * 4 + 2) + ',$' + (k * 4 + 3) + ',$' + (k * 4 + 4) + ')'; }).join(',');
        await runBackup('insert into clients (email, status, expires_at, trial_bot_used) values ' + vals + ' on conflict (email) do update set status = excluded.status, expires_at = excluded.expires_at, trial_bot_used = excluded.trial_bot_used', ps);
        n += part.length;
      }
      return n;
    } catch (e) { lastSync = 0; console.warn('sync klien ke cadangan gagal:', e.message); return 0; }
  },
  async query(text, params = []) {
    if (!PRIMARY.conn) throw dbErr('DATABASE_URL belum diisi di secret Worker');
    if (!BACKUP) return runOn(PRIMARY, text, params);

    const skipPrimary = Date.now() < primaryDownUntil;   // utama baru gagal → langsung cadangan selama 60 detik
    if (!skipPrimary) {
      try {
        const res = await runOn(PRIMARY, text, params);
        lastSource = 'utama';
        if (isWrite(text) && mirrorable(text)) {         // jaga cadangan tetap sinkron (best effort)
          try { await runBackup(text, params); } catch (e) { console.warn('mirror ke cadangan gagal:', e.message); }
        }
        return res;
      } catch (e) {
        if (!shouldFailover(e)) throw e;
        primaryDownUntil = Date.now() + 60000;
        console.warn('DB utama gagal (' + e.message.slice(0, 80) + ') → memakai cadangan');
        try { lastSource = 'cadangan'; return await runBackup(text, params); }
        catch (e2) { throw dbErr('DB utama & cadangan gagal. Utama: ' + e.message.slice(0, 90) + ' | Cadangan: ' + e2.message.slice(0, 90), e2.status); }
      }
    }
    try { lastSource = 'cadangan'; return await runBackup(text, params); }
    catch (e2) { primaryDownUntil = 0; lastSource = 'utama'; return runOn(PRIMARY, text, params); }   // cadangan juga gagal → coba utama lagi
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

const CACHE_TTL_MS = 60000;
const cache = new Map(); // email -> { t, client }

async function getClient(email) {
  const hit = cache.get(email);
  if (hit && Date.now() - hit.t < CACHE_TTL_MS) return hit.client;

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
__m['lib/chart_symbols.js'] = (() => {
const __exp = {};
// lib/chart_symbols.js — daftar Chart-Z lengkap (aktif & punya data). Dibuat dari spesifikasi forex/crypto/komoditas/index.
const CHART_SYMBOLS = [
 {
  "symbol": "EURGBP_HKN",
  "desc": "EUR / GBP (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "CHFMXN",
  "desc": "Swiss Franc vs Mexican Peso",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURGBP",
  "desc": "Euro vs Great Britain Pound",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURUSD_HRM",
  "desc": "EUR / USD",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "USDKES",
  "desc": "US Dollar vs Kenyan Shilling",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDTRY",
  "desc": "Australian Dollar vs New Turkish Lira",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPHUF",
  "desc": "Great Britain Pound vs Forint",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDCZK",
  "desc": "Australian Dollar vs Czech Koruna",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "PLNDKK",
  "desc": "Zloty vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPAUD",
  "desc": "Great Britain Pound vs Australian Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDCAD_HRM",
  "desc": "USD / CAD",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "USDNOK",
  "desc": "US Dollar vs Norwegian Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "JPYTRY_HRM",
  "desc": "JPY / TRY",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "AUDNZD",
  "desc": "Australian Dollar vs New Zealand Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURSAR_HKN",
  "desc": "EUR / SAR (Kapalıçarşı)",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "JPYTRY_HKN",
  "desc": "JPY / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "TRYDKK",
  "desc": "New Turkish Lira vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURSGD",
  "desc": "Euro vs Singapore Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPDKK",
  "desc": "Great Britain Pound vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURAED_HKN",
  "desc": "EUR / AED (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "CADMXN",
  "desc": "Canadian Dollar vs Mexican Peso",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "PLNJPY",
  "desc": "Zloty vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURCHF_HKN",
  "desc": "EUR / CHF (Kapalıçarşı)",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDHUF",
  "desc": "New Zealand Dollar vs Forint",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURMXN",
  "desc": "Euro vs Mexican Peso",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDCAD",
  "desc": "Australian Dollar vs Canadian Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDXOF",
  "desc": "US Dollar vs West African CFA",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDJPY_HRM",
  "desc": "USD / JPY",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "GBPCZK",
  "desc": "Great Britain Pound vs Czech Koruna",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDMXN",
  "desc": "New Zealand Dollar vs Mexican Peso",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDPLN",
  "desc": "New Zealand Dollar vs Zloty",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDCAD",
  "desc": "New Zealand Dollar vs Canadian Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDNGN",
  "desc": "US Dollar vs Nigerian naira",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFPLN",
  "desc": "Swiss Franc vs Zloty",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDDKK",
  "desc": "New Zealand Dollar vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFSEK",
  "desc": "Swiss Franc vs Swedish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDSEK",
  "desc": "Australian Dollar vs Swedish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CADTRY",
  "desc": "Canadian Dollar vs New Turkish Lira",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFJPY",
  "desc": "Swiss Franc vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURNOK",
  "desc": "Euro vs Norwegian Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDCZK",
  "desc": "New Zealand Dollar vs Czech Koruna",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDJPY",
  "desc": "US Dollar / Japanese Yen",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "USDCNH",
  "desc": "US Dollar vs offshore Chinese Renminbi",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDTWD",
  "desc": "US Dollar vs New Taiwan Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDAED_HKN",
  "desc": "USD / AED (Kapalıçarşı)",
  "type": "Forex",
  "digits": 2,
  "category": "FOREX"
 },
 {
  "symbol": "EURTRY",
  "desc": "Euro vs New Turkish Lira",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDCHF",
  "desc": "US Dollar vs Swiss Franc",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURAUD_HKN",
  "desc": "EUR / AUD (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "EURQAR_HKN",
  "desc": "EUR / QAR (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "USDKRW",
  "desc": "US Dollar vs South Korea Won",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDDZD",
  "desc": "US Dollar vs Algerian Dinar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "PLNHUF",
  "desc": "Zloty vs Forint",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFSGD",
  "desc": "Swiss Franc vs Singapore Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFTRY_HRM",
  "desc": "CHF / TRY",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "AUDSGD",
  "desc": "Australian Dollar vs Singapore Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURPLN",
  "desc": "Euro vs Zloty",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFTRY_HKN",
  "desc": "CHF / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "USDGHS",
  "desc": "US Dollar vs Ghanaian Cedi",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFZAR",
  "desc": "Swiss Franc vs South African Rand",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPUSD_HRM",
  "desc": "GBP / USD",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "GBPNOK",
  "desc": "Great Britain Pound vs Norwegian Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPUSD",
  "desc": "British Pound / US Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPPLN",
  "desc": "Great Britain Pound vs Zloty",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "SEKPLN",
  "desc": "Swedish Krona vs Romanian Leu New",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDRON",
  "desc": "US Dollar vs Romanian Leu New",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDPHP",
  "desc": "US Dollar vs Philippine Peso",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CZKPLN",
  "desc": "Czech Koruna vs Zloty",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDSGD",
  "desc": "New Zealand Dollar vs Singapore Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDBDT",
  "desc": "US Dollar vs Bangladeshi taka",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURDKK",
  "desc": "Euro vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDTRY",
  "desc": "US Dollar / Turkish Lira",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDCHF_HRM",
  "desc": "USD / CHF",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "USDCZK",
  "desc": "US Dollar vs Czech Koruna",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDEGP",
  "desc": "US Dollar vs Egyptian Pound",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDQAR_HKN",
  "desc": "USD / QAR (Kapalıçarşı)",
  "type": "Forex",
  "digits": 2,
  "category": "FOREX"
 },
 {
  "symbol": "EURHUF",
  "desc": "Euro vs Forint",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "DKKPLN",
  "desc": "Danish Krona vs Zloty",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CADNOK",
  "desc": "Canadian Dollar vs Norwegian Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "SEKDKK",
  "desc": "Swedish Krona vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDTRY_HKN",
  "desc": "USD / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFDKK",
  "desc": "Swiss Franc vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NOKSEK",
  "desc": "Norwegian Krona vs Swedish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CADPLN",
  "desc": "Canadian Dollar vs Zloty",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPSGD",
  "desc": "Great Britain Pound vs Singapore Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDJPY",
  "desc": "New Zealand Dollar vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDTHB",
  "desc": "US Dollar vs Thai Baht",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDPLN",
  "desc": "US Dollar vs Zloty",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "HKDJPY",
  "desc": "Hong Kong Dollar vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPSEK",
  "desc": "Great Britain Pound vs Swedish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURNZD",
  "desc": "Euro vs New Zealand Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDHUF",
  "desc": "US Dollar vs Forint",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDRUB_HKN",
  "desc": "USD / RUB (Kapalıçarşı)",
  "type": "Forex",
  "digits": 2,
  "category": "FOREX"
 },
 {
  "symbol": "EURUSD",
  "desc": "Euro / US Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURJPY_HKN",
  "desc": "EUR / JPY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "ZARJPY",
  "desc": "South African Rand vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDDKK",
  "desc": "US Dollar vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDJPY_HKN",
  "desc": "USD / JPY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "AUDMXN",
  "desc": "Australian Dollar vs Mexican Peso",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPUSD_HKN",
  "desc": "GBP / USD (Kapalıçarşı)",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDARS",
  "desc": "US Dollar vs Argentine Peso",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CADTRY_HRM",
  "desc": "CAD / TRY",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "EURRUB_HKN",
  "desc": "EUR / RUB (Kapalıçarşı)",
  "type": "Forex",
  "digits": 2,
  "category": "FOREX"
 },
 {
  "symbol": "GBPMXN",
  "desc": "Great Britain Pound vs Mexican Peso",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDSGD",
  "desc": "US Dollar vs Singapore Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDHUF",
  "desc": "Australian Dollar vs Forint",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDCHF_HKN",
  "desc": "USD / CHF (Kapalıçarşı)",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NOKJPY",
  "desc": "Norwegian Krona vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "TRYZAR",
  "desc": "New Turkish Lira vs South African Rand",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDZAR",
  "desc": "Australian Dollar vs South African Rand",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURTRY_HKN",
  "desc": "EUR / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDUSD",
  "desc": "New Zealand Dollar vs US Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDTRY_HKN",
  "desc": "AUD / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "CHFHUF",
  "desc": "Swiss Franc vs Forint",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDUSD",
  "desc": "Australian Dollar vs US Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFTRY",
  "desc": "Swiss Franc vs New Turkish Lira",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "DKKCZK",
  "desc": "Danish Krona vs Czech Koruna",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "QARTRY_HKN",
  "desc": "QAR / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "USDINR",
  "desc": "US Dollar vs Indian Rupee",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "SGDHKD",
  "desc": "Singapore Dollar vs Hong Kong Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPCAD",
  "desc": "Great Britain Pound vs Canadian Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDILS",
  "desc": "US Dollar vs New Israeli Shekel",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CADTRY_HKN",
  "desc": "CAD / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "DKKHUF",
  "desc": "Danish Krona vs Forint",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURCHF",
  "desc": "Euro vs Swiss Franc",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURSEK",
  "desc": "Euro vs Swedish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDUAH",
  "desc": "US Dollar vs Hryvnia",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDSEK",
  "desc": "US Dollar vs Swedish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDTRY_HRM",
  "desc": "AUD / TRY",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "USDPKR",
  "desc": "US Dollar vs Pakistan Rupee",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDSAR_HKN",
  "desc": "USD / SAR (Kapalıçarşı)",
  "type": "Forex",
  "digits": 2,
  "category": "FOREX"
 },
 {
  "symbol": "USDBRL",
  "desc": "US Dollar vs Brazilian Real",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDPLN",
  "desc": "Australian Dollar vs Zloty",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDIDR",
  "desc": "US Dollar vs Rupiah",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDLKR",
  "desc": "US Dollar vs Sri Lankan Rupee",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPTRY",
  "desc": "Great Britain Pound vs New Turkish Lira",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDSGD_HKN",
  "desc": "USD / SGD (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "DKKSGD",
  "desc": "Danish Krona vs Singapore Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPCHF",
  "desc": "Great Britain Pound vs Swiss Franc",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDSEK",
  "desc": "New Zealand Dollar vs Swedish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CADJPY",
  "desc": "Canadian Dollar vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "MXNJPY",
  "desc": "Mexican Peso vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AEDTRY_HKN",
  "desc": "AED / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "NZDNOK",
  "desc": "New Zealand Dollar vs Norwegian Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "DKKJPY",
  "desc": "Danish Krona vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDDKK",
  "desc": "Australian Dollar vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "HUFJPY",
  "desc": "Forint vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURAUD",
  "desc": "Euro vs Australian Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NOKDKK",
  "desc": "Norwegian Krona vs Danish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURUSD_HKN",
  "desc": "EUR / USD (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "GBPTRY_HRM",
  "desc": "GBP / TRY",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "USDCAD",
  "desc": "US Dollar vs Canadian Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDUSD_HRM",
  "desc": "AUD / USD",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "USDMXN",
  "desc": "US Dollar vs Mexican Peso",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CADCHF",
  "desc": "Canadian Dollar vs Swiss Franc",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "TRYJPY",
  "desc": "New Turkish Lira vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDTRY",
  "desc": "New Zealand Dollar vs New Turkish Lira",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CHFNOK",
  "desc": "Swiss Franc vs Norwegian Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPJPY",
  "desc": "Great Britain Pound vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPNZD",
  "desc": "Great Britain Pound vs New Zealand Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDVND",
  "desc": "US Dollar vs Vietnamese dong",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURZAR",
  "desc": "Euro vs South African Rand",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPTRY_HKN",
  "desc": "GBP / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "AUDNOK",
  "desc": "Australian Dollar vs Norwegian Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "SEKJPY",
  "desc": "Swedish Krona vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDZAR",
  "desc": "US Dollar vs South African Rand",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURJPY",
  "desc": "Euro vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "CADCZK",
  "desc": "Canadian Dollar vs Czech Koruna",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDISK",
  "desc": "US Dollar vs Iceland Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDCAD_HKN",
  "desc": "USD / CAD (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "NZDZAR",
  "desc": "New Zealand Dollar vs South African Rand",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPILS",
  "desc": "Great Britain Pound vs New Israeli Shekel",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURHKD",
  "desc": "Euro vs Hong Kong Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURCAD_HKN",
  "desc": "EUR / CAD (Kapalıçarşı)",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "AUDUSD_HKN",
  "desc": "AUD / USD (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "SARTRY_HKN",
  "desc": "SAR / TRY (Kapalıçarşı)",
  "type": "Forex",
  "digits": 4,
  "category": "FOREX"
 },
 {
  "symbol": "EURCZK",
  "desc": "Euro vs Czech Koruna",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "NZDCHF",
  "desc": "New Zealand Dollar vs Swiss Franc",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDHKD",
  "desc": "US Dollar vs Hong Kong Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURCAD",
  "desc": "Euro vs Canadian Dollar",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "DKKZAR",
  "desc": "Danish Krona vs South African Rand",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "USDCNY",
  "desc": "US Dollar vs Yuan Renminbi",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDJPY",
  "desc": "Australian Dollar vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "GBPZAR",
  "desc": "Great Britain Pound vs South African Rand",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "SGDJPY",
  "desc": "Singapore Dollar vs Japanese Yen",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "EURTRY_HRM",
  "desc": "EUR / TRY",
  "type": "Forex",
  "digits": 3,
  "category": "FOREX"
 },
 {
  "symbol": "PLNSEK",
  "desc": "Zloty vs Swedish Krona",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "AUDCHF",
  "desc": "Australian Dollar vs Swiss Franc",
  "type": "Forex",
  "digits": 5,
  "category": "FOREX"
 },
 {
  "symbol": "LTCUSD",
  "desc": "Litecoin vs US Dollar",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "XRPUSD",
  "desc": "Ripple vs US Dollar",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "BTCUSD",
  "desc": "Bitcoin / US Dollar",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "BTCAUD",
  "desc": "Bitcoin vs Australian Dollar",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "BNBUSD",
  "desc": "BNB Token vs US Dollar",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "SOLUSD",
  "desc": "Solana Token vs US Dollar",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "BTCXAG",
  "desc": "Bitcoin vs Silver",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "ETHUSD",
  "desc": "Ethereum / US Dollar",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "CHZUSDT",
  "desc": "CHZ / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "XTZUSDT",
  "desc": "XTZ / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "RAYUSDT",
  "desc": "RAY / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "THETAUSDT",
  "desc": "THETA / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "NEOUSDT",
  "desc": "NEO / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "IMXUSDT",
  "desc": "IMX / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "MBTUSD",
  "desc": "Micro Bitcoin vs US Dollar",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "INJUSDT",
  "desc": "INJ / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "BCHUSDT",
  "desc": "BCH / USDT",
  "type": "Crypto",
  "digits": 1,
  "category": "CRYPTO"
 },
 {
  "symbol": "BTCJPY",
  "desc": "Bitcoin vs Japanese Yen",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "ARUSDT",
  "desc": "AR / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "TIAUSDT",
  "desc": "TIA / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "BATUSDT",
  "desc": "BAT / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "STRKUSDT",
  "desc": "STRK / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "XLMUSDT",
  "desc": "XLM / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "AAVEUSDT",
  "desc": "AAVE / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "CELOUSDT",
  "desc": "CELO / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "ONEUSDT",
  "desc": "ONE / USDT",
  "type": "Crypto",
  "digits": 6,
  "category": "CRYPTO"
 },
 {
  "symbol": "ZILUSDT",
  "desc": "ZIL / USDT",
  "type": "Crypto",
  "digits": 6,
  "category": "CRYPTO"
 },
 {
  "symbol": "JASMYUSDT",
  "desc": "JASMY / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "RENDERUSDT",
  "desc": "RENDER / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "ANKRUSDT",
  "desc": "ANKR / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "ZECUSDT",
  "desc": "ZEC / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "GMXUSDT",
  "desc": "GMX / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "SUSDT",
  "desc": "S / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "EIGENUSDT",
  "desc": "EIGEN / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "ONDOUSDT",
  "desc": "ONDO / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "BTCZAR",
  "desc": "Bitcoin vs South African Rand",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "ADAUSDT",
  "desc": "ADA / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "XRPUSDT",
  "desc": "XRP / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "ZKUSDT",
  "desc": "ZK / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "OPUSDT",
  "desc": "OP / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "LINKUSDT",
  "desc": "LINK / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "SHIBUSDT",
  "desc": "SHIB / USDT",
  "type": "Crypto",
  "digits": 8,
  "category": "CRYPTO"
 },
 {
  "symbol": "ICPUSDT",
  "desc": "ICP / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "BCHUSD",
  "desc": "Bitcoin Cash vs US Dollar",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "WUSDT",
  "desc": "W / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "WIFUSDT",
  "desc": "WIF / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "APTUSDT",
  "desc": "APT / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "SNXUSDT",
  "desc": "SNX / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "API3USDT",
  "desc": "API3 / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "HBARUSDT",
  "desc": "HBAR / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "VETUSDT",
  "desc": "VET / USDT",
  "type": "Crypto",
  "digits": 6,
  "category": "CRYPTO"
 },
 {
  "symbol": "PAXGUSDT",
  "desc": "PAXG / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "TRXUSDT",
  "desc": "TRX / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "KAIAUSDT",
  "desc": "KAIA / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "COMPUSDT",
  "desc": "COMP / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "ETHUSDT",
  "desc": "ETH / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "DOTUSDT",
  "desc": "DOT / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "BONKUSDT",
  "desc": "BONK / USDT",
  "type": "Crypto",
  "digits": 8,
  "category": "CRYPTO"
 },
 {
  "symbol": "PEPEUSDT",
  "desc": "PEPE / USDT",
  "type": "Crypto",
  "digits": 8,
  "category": "CRYPTO"
 },
 {
  "symbol": "SUIUSDT",
  "desc": "SUI / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "BTCXAU",
  "desc": "Bitcoin vs Gold",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "LTCUSDT",
  "desc": "LTC / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "POLUSDT",
  "desc": "POL / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "STXUSDT",
  "desc": "STX / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "AVAXUSDT",
  "desc": "AVAX / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "BTCCNH",
  "desc": "Bitcoin vs offshore Chinese Renminbi",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "BTCUSDT",
  "desc": "BTC / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "FETUSDT",
  "desc": "FET / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "BNBUSDT",
  "desc": "BNB / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "ETHFIUSDT",
  "desc": "ETHFI / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "MANAUSDT",
  "desc": "MANA / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "ALGOUSDT",
  "desc": "ALGO / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "ATOMUSDT",
  "desc": "ATOM / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "BTCTHB",
  "desc": "Bitcoin vs Thai Baht",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "SANDUSDT",
  "desc": "SAND / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "HYPEUSDT",
  "desc": "HYPE / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "ROSEUSDT",
  "desc": "ROSE / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "1INCHUSDT",
  "desc": "1INCH / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "SOLUSDT",
  "desc": "SOL / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "FILUSDT",
  "desc": "FIL / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "XAUTUSDT",
  "desc": "XAUT / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "IOTAUSDT",
  "desc": "IOTA / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "ARBUSDT",
  "desc": "ARB / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "FLOWUSDT",
  "desc": "FLOW / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "LDOUSDT",
  "desc": "LDO / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "QNTUSDT",
  "desc": "QNT / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "KAVAUSDT",
  "desc": "KAVA / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "JUPUSDT",
  "desc": "JUP / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "GRTUSDT",
  "desc": "GRT / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "DASHUSDT",
  "desc": "DASH / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "KSMUSDT",
  "desc": "KSM / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "PENDLEUSDT",
  "desc": "PENDLE / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "RUNEUSDT",
  "desc": "RUNE / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "JTOUSDT",
  "desc": "JTO / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "ZRXUSDT",
  "desc": "ZRX / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "ETCUSDT",
  "desc": "ETC / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "CRVUSDT",
  "desc": "CRV / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "ENSUSDT",
  "desc": "ENS / USDT",
  "type": "Crypto",
  "digits": 2,
  "category": "CRYPTO"
 },
 {
  "symbol": "ENAUSDT",
  "desc": "ENA / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "UNIUSDT",
  "desc": "UNI / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "SUSHIUSDT",
  "desc": "SUSHI / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "TAOUSDT",
  "desc": "TAO / USDT",
  "type": "Crypto",
  "digits": 1,
  "category": "CRYPTO"
 },
 {
  "symbol": "GALAUSDT",
  "desc": "GALA / USDT",
  "type": "Crypto",
  "digits": 6,
  "category": "CRYPTO"
 },
 {
  "symbol": "YFIUSDT",
  "desc": "YFI / USDT",
  "type": "Crypto",
  "digits": 0,
  "category": "CRYPTO"
 },
 {
  "symbol": "MINAUSDT",
  "desc": "MINA / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "NEARUSDT",
  "desc": "NEAR / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "DYDXUSDT",
  "desc": "DYDX / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "SEIUSDT",
  "desc": "SEI / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "PYTHUSDT",
  "desc": "PYTH / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "WLDUSDT",
  "desc": "WLD / USDT",
  "type": "Crypto",
  "digits": 4,
  "category": "CRYPTO"
 },
 {
  "symbol": "CAKEUSDT",
  "desc": "CAKE / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "AXSUSDT",
  "desc": "AXS / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "ZROUSDT",
  "desc": "ZRO / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "EGLDUSDT",
  "desc": "EGLD / USDT",
  "type": "Crypto",
  "digits": 3,
  "category": "CRYPTO"
 },
 {
  "symbol": "DOGEUSDT",
  "desc": "DOGE / USDT",
  "type": "Crypto",
  "digits": 5,
  "category": "CRYPTO"
 },
 {
  "symbol": "XAUUSD",
  "desc": "Gold / US Dollar",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "XAGUSD",
  "desc": "Silver / US Dollar",
  "type": "Commodity",
  "digits": 3,
  "category": "METALS"
 },
 {
  "symbol": "UKOIL",
  "desc": "Crude Oil Brent",
  "type": "Commodity",
  "digits": 2
 },
 {
  "symbol": "USOIL",
  "desc": "Crude Oil",
  "type": "Commodity",
  "digits": 2
 },
 {
  "symbol": "XNGUSD",
  "desc": "Natural Gas vs US Dollar",
  "type": "Commodity",
  "digits": 5
 },
 {
  "symbol": "XAUAUD",
  "desc": "Gold vs Australian Dollar",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "XAUEUR",
  "desc": "Gold vs Euro",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "XAUGBP",
  "desc": "Gold vs Great Britain Pound",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "XALUSD",
  "desc": "Aluminum vs US Dollar",
  "type": "Commodity",
  "digits": 5
 },
 {
  "symbol": "XCUUSD",
  "desc": "Copper vs US Dollar",
  "type": "Commodity",
  "digits": 5
 },
 {
  "symbol": "XNIUSD",
  "desc": "Nickel vs US Dollar",
  "type": "Commodity",
  "digits": 5
 },
 {
  "symbol": "XPBUSD",
  "desc": "Lead vs US Dollar",
  "type": "Commodity",
  "digits": 5
 },
 {
  "symbol": "XZNUSD",
  "desc": "Zinc vs US Dollar",
  "type": "Commodity",
  "digits": 5
 },
 {
  "symbol": "XPTUSD",
  "desc": "Platinum",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "XAGGBP",
  "desc": "Silver vs Great Britain Pound",
  "type": "Commodity",
  "digits": 5,
  "category": "METALS"
 },
 {
  "symbol": "XPDUSD",
  "desc": "Palladium",
  "type": "Commodity",
  "digits": 5,
  "category": "METALS"
 },
 {
  "symbol": "XAGEUR",
  "desc": "Silver vs Euro",
  "type": "Commodity",
  "digits": 5,
  "category": "METALS"
 },
 {
  "symbol": "XAGAUD",
  "desc": "Silver vs Australian Dollar",
  "type": "Commodity",
  "digits": 5,
  "category": "METALS"
 },
 {
  "symbol": "XAGJPY",
  "desc": "Silver vs Japanese Yen",
  "type": "Commodity",
  "digits": 5,
  "category": "METALS"
 },
 {
  "symbol": "HASTRY_HKN",
  "desc": "HAS / TRY (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "ALTUSD_HKN",
  "desc": "ALT / USD (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "ALTEUR_HKN",
  "desc": "ALT / EUR (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "XAUUSD_HKN",
  "desc": "XAU / USD (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 3,
  "category": "METALS"
 },
 {
  "symbol": "XAUEUR_HKN",
  "desc": "XAU / EUR (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4,
  "category": "METALS"
 },
 {
  "symbol": "ALTINTRY_HRM",
  "desc": "Has Altın / TRY",
  "type": "Commodity",
  "digits": 2
 },
 {
  "symbol": "XAUUSD_HRM",
  "desc": "Ons Altın / USD",
  "type": "Commodity",
  "digits": 1,
  "category": "METALS"
 },
 {
  "symbol": "AYAR22TRY_HRM",
  "desc": "22 Ayar Altın / TRY",
  "type": "Commodity",
  "digits": 2
 },
 {
  "symbol": "GRAMALTINTRY_HRM",
  "desc": "Gram Altın / TRY",
  "type": "Commodity",
  "digits": 2
 },
 {
  "symbol": "CEYREKYENI_HRM",
  "desc": "Yeni Çeyrek Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "CEYREKESKI_HRM",
  "desc": "Eski Çeyrek Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "YARIMYENI_HRM",
  "desc": "Yeni Yarım Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "YARIMESKI_HRM",
  "desc": "Eski Yarım Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "TAMYENI_HRM",
  "desc": "Yeni Tam Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "TAMESKI_HRM",
  "desc": "Eski Tam Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "ATAYENI_HRM",
  "desc": "Yeni Ata Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "ATAESKI_HRM",
  "desc": "Eski Ata Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "ATA5YENI_HRM",
  "desc": "Yeni Ata5 Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "ATA5ESKI_HRM",
  "desc": "Eski Ata5 Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "GREMSEYENI_HRM",
  "desc": "Yeni Gremse Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "GREMSEESKI_HRM",
  "desc": "Eski Gremse Altın / TRY",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "AYAR14TRY_HRM",
  "desc": "14 Ayar Altın / TRY",
  "type": "Commodity",
  "digits": 2
 },
 {
  "symbol": "GUMUSTRY_HRM",
  "desc": "Gümüş / TRY",
  "type": "Commodity",
  "digits": 3
 },
 {
  "symbol": "XAGUSD_HRM",
  "desc": "Ons Gümüş / USD",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "GUMUSUSD_HRM",
  "desc": "Gümüş / USD",
  "type": "Commodity",
  "digits": 2
 },
 {
  "symbol": "XPTUSD_HRM",
  "desc": "Ons Platin / USD",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "XPDUSD_HRM",
  "desc": "Ons Paladyum / USD",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "PLATINUSD_HRM",
  "desc": "Platin / USD",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "PALADYUMUSD_HRM",
  "desc": "Paladyum / USD",
  "type": "Commodity",
  "digits": 0
 },
 {
  "symbol": "CEYREKALTIN_HKN",
  "desc": "Çeyrek Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "YENICEYREKALTIN_HKN",
  "desc": "Yeni Çeyrek Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "YARIMALTIN_HKN",
  "desc": "Eski Yarım Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 3
 },
 {
  "symbol": "YENIYARIMALTIN_HKN",
  "desc": "Yeni Yarım Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "YENITAMALTIN_HKN",
  "desc": "Yeni Tam Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "GREMSEALTIN_HKN",
  "desc": "Eski Gremse Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "YENIGREMSEALTIN_HKN",
  "desc": "Yeni Gremse Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "ATABESLI_HKN",
  "desc": "Ata Beşli Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "YENIATABESLI_HKN",
  "desc": "Yeni Ata Beşli Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "ATACEYREK_HKN",
  "desc": "Ata Çeyrek Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 3
 },
 {
  "symbol": "YENIATACEYREK_HKN",
  "desc": "Yeni Ata Çeyrek Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 3
 },
 {
  "symbol": "ATAYARIM_HKN",
  "desc": "Ata Yarım Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "YENIATAYARIM_HKN",
  "desc": "Yeni Ata Yarım Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "ATA25LU_HKN",
  "desc": "Ata 2.5'lu Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "YENIATA25LU_HKN",
  "desc": "Yeni Ata 2.5'lu Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "YENIATA_HKN",
  "desc": "Yeni Ata Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "RESATLIRA_HKN",
  "desc": "Reşat Lira Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "RESATBESLI_HKN",
  "desc": "Reşat Beşli Altın (Kapalıçarşı)",
  "type": "Commodity",
  "digits": 4
 },
 {
  "symbol": "XAUUSDT",
  "desc": "Gold",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "CLUSDT",
  "desc": "WTI Crude Oil",
  "type": "Commodity",
  "digits": 2
 },
 {
  "symbol": "BZUSDT",
  "desc": "Brent Crude Oil",
  "type": "Commodity",
  "digits": 2
 },
 {
  "symbol": "XPTUSDT",
  "desc": "Platinum",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "NATGASUSDT",
  "desc": "Natural Gas",
  "type": "Commodity",
  "digits": 3
 },
 {
  "symbol": "COPPERUSDT",
  "desc": "Copper",
  "type": "Commodity",
  "digits": 3
 },
 {
  "symbol": "XAGUSDT",
  "desc": "Silver",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "XPDUSDT",
  "desc": "Palladium",
  "type": "Commodity",
  "digits": 2,
  "category": "METALS"
 },
 {
  "symbol": "DXY",
  "desc": "US Dollar Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "US30_X10",
  "desc": "US Wall Street 30 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "US500_X100",
  "desc": "US SPX 500 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "USTEC_X100",
  "desc": "US Tech 100 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "AUS200",
  "desc": "Australia S&P ASX 200 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "DE30",
  "desc": "Germany 30 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "FR40",
  "desc": "France 40 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "JP225",
  "desc": "Japan 225 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "STOXX50",
  "desc": "EU Stocks 50 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "UK100",
  "desc": "UK 100 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "US30",
  "desc": "US Wall Street 30 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "US500",
  "desc": "US SPX 500 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 },
 {
  "symbol": "USTEC",
  "desc": "US Tech 100 Index",
  "type": "Index",
  "digits": 2,
  "category": "INDEX"
 }
];

__exp.CHART_SYMBOLS = CHART_SYMBOLS;
return __exp;
})();
__m['lib/news.js'] = (() => {
const __exp = {};
// lib/news.js — berita pasar dari Biquote (publik, tanpa key). Cache 10 menit.
// Sumber: https://biquote.io/api/news/market (fallback: /api/calendar/upcoming untuk judul terkait)
const BQ_NEWS = 'https://biquote.io/api/news/market';
const TTL_MS = 3 * 60 * 1000;
let cache = { at: 0, hour: -1, items: [] };

const relTime = (t, now = Date.now()) => {
  if (!t) return '';
  const m = Math.max(0, Math.floor((now - t) / 60000));
  if (m < 1) return 'baru saja';
  if (m < 60) return m + ' menit lalu';
  const h = Math.floor(m / 60);
  if (h < 24) return h + ' jam lalu';
  return Math.floor(h / 24) + ' hari lalu';
};

function mapItem(x) {
  const link = x.url || x.link || '';
  const t = Date.parse(x.publishedDate || x.published || x.date || '');
  return {
    src: x.publisher || x.source || 'Biquote',
    title: x.title || '',
    link,
    img: x.imageUrl || x.image || '',
    t: Number.isFinite(t) ? t : 0,
    lang: x.language || '',
    country: x.country || '',
  };
}

function parseRssXml(xml, srcName, maxN = 15) {
  const out = [];
  const items = String(xml || '').match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const it of items.slice(0, maxN)) {
    const pick = (tag) => {
      const m = it.match(new RegExp('<' + tag + '[^>]*>([\\s\\S]*?)<\/' + tag + '>', 'i'));
      return m ? m[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : '';
    };
    const title = pick('title');
    const link = pick('link') || pick('guid');
    const pub = pick('pubDate') || pick('dc:date');
    const t = Date.parse(pub);
    if (title && /^https?:\/\//.test(link)) {
      out.push({ src: srcName, title, link, img: '', t: Number.isFinite(t) ? t : 0, lang: 'en', country: '' }); // v307: tanpa pubDate = umur tidak diketahui, bukan 'baru saja'
    }
  }
  return out;
}

async function fetchRssSource(url, srcName, maxN = 15) {
  try {
    const r = await fetch(url, {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!r.ok) return [];
    const xml = await r.text();
    return parseRssXml(xml, srcName, maxN);
  } catch { return []; }
}

async function refresh() {
  try {
    const [bqItems, fxItems, flItems, bbcItems] = await Promise.all([
      (async () => {
        try {
          const r = await fetch(`${BQ_NEWS}?maxResults=30`, { headers: { 'user-agent': 'AluSignalZ/1.0' }, signal: AbortSignal.timeout(5000) });
          if (!r.ok) return [];
          const j = await r.json();
          const arr = Array.isArray(j) ? j : (j && Array.isArray(j.items) ? j.items : (j && Array.isArray(j.data) ? j.data : []));
          return arr.map(mapItem).filter(x => x.title && /^https?:\/\//.test(x.link));
        } catch { return []; }
      })(),
      fetchRssSource('https://www.fxstreet.com/rss/news', 'FXStreet', 15),
      fetchRssSource('https://www.forexlive.com/feed/news', 'ForexLive', 15),
      fetchRssSource('https://feeds.bbci.co.uk/news/world/rss.xml', 'BBC World', 12),
    ]);
    const seen = new Set();
    const merged = [...fxItems, ...flItems, ...bbcItems, ...bqItems].filter(x => {
      const k = x.title.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 64);
      if (!k || seen.has(k)) return false;
      seen.add(k);
      return true;
    }).filter(x => !x.t || x.t <= Date.now() + 5 * 60000).sort((a, b) => (b.t || 0) - (a.t || 0)); // v307: buang timestamp masa depan
    if (merged.length) cache = { at: Date.now(), hour: new Date().getUTCHours(), items: merged };
    else cache.at = Date.now() - TTL_MS + 60000;
  } catch {
    cache.at = Date.now() - TTL_MS + 60000;
  }
}

async function getNews({ source = '', limit = 20, force = false } = {}) {
  const curHour = new Date().getUTCHours();
  const staleNews = force || cache.hour !== curHour || Date.now() - cache.at > TTL_MS;
  // v308: cache berisi tapi basi -> sajikan langsung + refresh di belakang,
  // jangan tahan respons subtab menunggu RSS multi-sumber.
  if (staleNews && cache.items.length && !force) { refresh().catch(() => {}); }
  else if (staleNews) await refresh();
  const want = String(source || '').toLowerCase();
  const items = cache.items.filter(x => !want || want === 'semua' || String(x.src).toLowerCase() === want);
  const now = Date.now();
  return items.slice(0, Math.min(Math.max(limit, 1), 50)).map(x => ({ ...x, ago: relTime(x.t, now) }));
}

__exp.getNews = getNews;
__exp.getNewsMeta = () => ({ fetchedAt: cache.at || null, count: cache.items.length, sources: [...new Set(cache.items.map(x => x.src).filter(Boolean))] });
return __exp;
})();
__m['lib/calendar.js'] = (() => {
const __exp = {};
// lib/calendar.js — kalender ekonomi dari Biquote (publik, tanpa key). Cache 15 menit.
// Sumber: https://biquote.io/api/calendar  (field: time UTC, currency, name, importance, forecast, previous, countryCode)
const BQ = 'https://biquote.io/api/calendar';
const TTL_MS = 5 * 60 * 1000;
const cache = new Map(); // key: importance -> { at, hour, items }

const fmtWib = t => {
  if (!t) return '—';
  const d = new Date(t + 7 * 3600e3);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' WIB';
};
const countdown = (t, now = Date.now()) => {
  const m = Math.round((t - now) / 60000);
  if (m < -60) return 'sudah rilis';
  if (m < 0) return 'rilis ' + (-m) + ' menit lalu';
  if (m < 60) return 'dalam ' + m + ' menit';
  return 'dalam ' + Math.floor(m / 60) + ' jam ' + (m % 60) + ' menit';
};

let ffCalCache = { at: 0, items: [] };
let ffCalInflight = null; // v314: dedupe subrequest kalender paralel
async function fetchForexFactoryAll() {
  const curH = new Date().getUTCHours();
  if (ffCalCache.hour === curH && Date.now() - ffCalCache.at < TTL_MS && ffCalCache.items.length) return ffCalCache.items;
  if (ffCalInflight) return ffCalInflight; // v314: satu fetch FF untuk semua impact
  ffCalInflight = (async () => {
  try {
    const r = await fetch('https://nfs.faireconomy.media/ff_calendar_thisweek.json', {
      headers: { 'user-agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)' },
      signal: AbortSignal.timeout(5000),
    });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j)) {
        const mapped = j.map(x => ({
          title: x.title || '',
          country: String(x.country || '').toUpperCase(),
          impact: String(x.impact || ''),
          t: Date.parse(x.date),
          forecast: x.forecast == null ? '' : String(x.forecast),
          previous: x.previous == null ? '' : String(x.previous),
          // v292: actual + revisi previous dipetakan (sebelumnya dibuang).
          actual: x.actual == null ? '' : String(x.actual),
          previousRevised: (x.previousRevised ?? x.revisedPrevious ?? x.previous_revised) == null ? '' : String(x.previousRevised ?? x.revisedPrevious ?? x.previous_revised),
          timeLabel: '',
          source: 'ForexFactory',
        })).filter(x => x.title && Number.isFinite(x.t));
        if (mapped.length) ffCalCache = { at: Date.now(), hour: curH, items: mapped };
      }
    }
  } catch {}
  return ffCalCache.items;
  })().finally(() => { ffCalInflight = null; });
  return ffCalInflight;
}

async function fetchImportance(imp) {
  const hit = cache.get(imp);
  const curH = new Date().getUTCHours();
  if (hit && hit.hour === curH && Date.now() - hit.at < TTL_MS) return hit.items;
  let bqItems = hit ? hit.items : [];
  const [ffAll, bqRes] = await Promise.all([
    fetchForexFactoryAll(),
    (async () => {
      try {
        const r = await fetch(`${BQ}?importance=${encodeURIComponent(imp)}&limit=100`, {
          headers: { 'user-agent': 'AluSignalZ/1.0' },
          signal: AbortSignal.timeout(5000),
        });
        if (!r.ok) return [];
        const j = await r.json();
        return Array.isArray(j) ? j.map(x => ({
          title: x.name || '',
          country: String(x.currency || x.countryCode || '').toUpperCase(),
          impact: x.importance ? x.importance.charAt(0).toUpperCase() + x.importance.slice(1) : '',
          t: Date.parse(x.time),
          forecast: x.forecast == null ? '' : String(x.forecast),
          previous: x.previous == null ? '' : String(x.previous),
          actual: (x.actual ?? x.actualValue ?? x.actual_value) == null ? '' : String(x.actual ?? x.actualValue ?? x.actual_value),
          previousRevised: (x.previousRevised ?? x.revisedPrevious ?? x.previous_revised) == null ? '' : String(x.previousRevised ?? x.revisedPrevious ?? x.previous_revised),
          timeLabel: '',
          source: 'Biquote',
        })).filter(x => Number.isFinite(x.t)) : [];
      } catch { return []; }
    })(),
  ]);
  const ffFiltered = ffAll.filter(x => String(x.impact || '').toLowerCase() === String(imp || '').toLowerCase());
  // v292: FF sumber utama, tetapi field kosong (terutama actual pasca-rilis)
  // dilengkapi dari Biquote untuk event yang sama; event Biquote yang tidak
  // ada di FF ikut digabung. Last-good basi >15 menit tidak disajikan lagi.
  let combined;
  if (ffFiltered.length || bqRes.length) {
    const byKey = new Map();
    for (const x of bqRes) byKey.set(x.title + '|' + x.t + '|' + x.country, { ...x });
    for (const x of ffFiltered) {
      const k = x.title + '|' + x.t + '|' + x.country;
      const bq = byKey.get(k);
      byKey.set(k, bq ? { ...bq, ...x, actual: x.actual || bq.actual || '', forecast: x.forecast || bq.forecast || '', previous: x.previous || bq.previous || '', previousRevised: x.previousRevised || bq.previousRevised || '' } : { ...x });
    }
    combined = [...byKey.values()];
    cache.set(imp, { at: Date.now(), hour: curH, items: combined });
  } else {
    combined = (hit && Date.now() - hit.at <= 15 * 60 * 1000) ? bqItems : [];
  }
  return combined;
}

async function getCalendar({ impact = 'High,Medium', currency = '', limit = 30, fromMs = 0 } = {}) {
  const imps = String(impact).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const want = new Set(imps.length ? imps : ['high']);
  const lists = await Promise.all([...want].map(fetchImportance));
  const cur = String(currency || '').toUpperCase();
  const now = Date.now();
  const seen = new Set();
  const deduped = lists.flat()
    .filter(x => !cur || x.country === cur)
    .filter(x => !fromMs || x.t >= fromMs)
    .filter(x => { const k = x.title + x.t + x.country; return seen.has(k) ? false : (seen.add(k), true); });
  // v292: high-impact diprioritaskan SEBELUM limit agar news malam tidak
  // terpotong event low/medium pagi; hasil akhir tetap kronologis.
  const lim = Math.min(Math.max(limit, 1), 200);
  const high = deduped.filter(x => /high|3/i.test(String(x.impact || ''))).sort((a, b) => a.t - b.t);
  const rest = deduped.filter(x => !/high|3/i.test(String(x.impact || ''))).sort((a, b) => a.t - b.t);
  return [...high.slice(0, lim), ...rest.slice(0, Math.max(0, lim - high.length))]
    .sort((a, b) => a.t - b.t)
    .map(x => ({ ...x, actualAvailable: String(x.actual || '').trim() !== '', wib: fmtWib(x.t), cd: countdown(x.t, now), upcoming: x.t > now }));
}

__exp.fmtWib = fmtWib;
__exp.countdown = countdown;
__exp.getCalendar = getCalendar;
__exp.getCalendarMeta = () => { const ats = [...cache.values()].map(v => v.at).filter(Boolean); return { fetchedAt: ats.length ? Math.max(...ats) : (ffCalCache.at || null), sources: ['ForexFactory', 'Biquote'] }; };
return __exp;
})();
__m['api/candles.js'] = (() => {
const __exp = {};
// api/candles.js — v21 (BTC/ETH USD utama; USDT chart-only; FXOpen dihapus; Multi-Source Auto-Fallback + GitHub Drawings Sync)
const { checkAccess } = __m['lib/access.js'];
const { CHART_SYMBOLS: RAW_CHART_SYMBOLS } = __m['lib/chart_symbols.js'];
const { getNews } = __m['lib/news.js'];
const { getCalendar } = __m['lib/calendar.js'];
const config = { maxDuration: 60 };
// Bersihkan spasi ekor pada key/nilai warisan file chart_symbols lama.
const CHART_SYMBOLS = RAW_CHART_SYMBOLS.map(o =>
  Object.fromEntries(Object.entries(o).map(([k, v]) => [k.trim(), typeof v === 'string' ? v.trim() : v]))
);
const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD', 'USTEC', 'USTEC_X100', 'US30', 'US500', 'DE30', 'JP225'];
const SYMBOL_ALIAS = {
  XAUUSD: 'XAUUSD', GOLD: 'XAUUSD',
  BTCUSD: 'BTCUSD', BTC: 'BTCUSD',
  ETHUSD: 'ETHUSD', ETH: 'ETHUSD',
  BTCUSDT: 'BTCUSDT', ETHUSDT: 'ETHUSDT', // chart-only, bukan untuk sinyal
  GBPJPY: 'GBPJPY',
  USDJPY: 'USDJPY',
  EURUSD: 'EURUSD',
  XAGUSD: 'XAGUSD', SILVER: 'XAGUSD',
  GBPUSD: 'GBPUSD',
  USTEC: 'USTEC', NAS100: 'USTEC',
  USTEC_X100: 'USTEC_X100', USTECX100: 'USTEC_X100',
  US30: 'US30', USA30: 'US30', US30_X10: 'US30_X10', US30X10: 'US30_X10',
  US500: 'US500', SPX500: 'US500', US500_X100: 'US500_X100', US500X100: 'US500_X100',
  DE30: 'DE30', GER40: 'DE30',
  JP225: 'JP225', JPN225: 'JP225',
};
const TF_MAP = { m1: 'M1', m5: 'M5', m15: 'M15', m30: 'M30', h1: 'H1', h4: 'H4', d1: 'D1' };
const FX_SYMBOL = Object.fromEntries(Object.values(SYMBOL_ALIAS).map(v => [v, v]));
function resolveSymbol(raw) {
  const cleaned = String(raw || '').trim().replace(/^[A-Z]+:/i, '').toUpperCase().replace(/[^A-Z0-9._-]/g, '');
  return SYMBOL_ALIAS[cleaned] || cleaned;
}
const getBidCandles = async () => { throw new Error('FXOpen dihapus (v20)'); };
const getBidSnapshot = async () => { throw new Error('FXOpen dihapus (v20)'); };
const getAllSymbols = async () => { throw new Error('FXOpen dihapus (v20)'); };
const signWsAuth = () => { throw new Error('FXOpen dihapus (v20)'); };
const INTERVAL_TF = {
  '1m': 'm1', m1: 'm1',
  '5m': 'm5', m5: 'm5',
  '15m': 'm15', m15: 'm15',
  '30m': 'm30', m30: 'm30',
  '1h': 'h1', h1: 'h1',
  '4h': 'h4', h4: 'h4',
  '1d': 'd1', d1: 'd1',
};
const TF_CANON = { m1: '1m', m5: '5m', m15: '15m', m30: '30m', h1: '1h', h4: '4h', d1: '1d' };
const TTL = { '1m': 30, '5m': 60, '15m': 120, '30m': 180, '1h': 300, '4h': 600, '1d': 1800 };
const KV_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const kvOn = !!(KV_URL && KV_TOKEN);
const TL_BASE = 'https://api.tickerlayer.com';
const TL_KEYS = ['TICKERLAYER_API_KEY', ...Array.from({ length: 19 }, (_, i) => 'TICKERLAYER_API_KEY' + (i + 1))]
  .map(n => process.env[n] || '')
  .filter(Boolean);
const GH_TOKEN = process.env.GITHUB_TOKEN || '';
const GH_REPO = (process.env.GITHUB_REPO || '').trim();
const GH_BRANCH = (process.env.GITHUB_BRANCH || 'main').trim();
const GH_DRAWINGS_PATH = (process.env.GITHUB_DRAWINGS_PATH || 'drawings.json').replace(/^\/+/, '');
const memCache = new Map();
const lastGood = new Map();
async function kvCmd(args) {
  if (!kvOn) return null;
  try {
    const r = await fetch(KV_URL, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + KV_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(3000),
    });
    if (!r.ok) return null;
    const j = await r.json();
    return j && j.result !== undefined ? j.result : null;
  } catch {
    return null;
  }
}
// CHART_KV=1 untuk mengaktifkan cache candle di KV (lintas instance). Default mati: chart jalan dari memori + Biquote, hemat request KV.
const CHART_KV = process.env.CHART_KV === '1';
async function cacheGet(key) {
  const hit = memCache.get(key);
  if (hit && Date.now() < hit.exp) return hit.value;
  const raw = CHART_KV ? await kvCmd(['GET', key]) : null;
  if (raw == null) return null;
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v) && v.length) {
      memCache.set(key, { exp: Date.now() + 15000, value: v });
      return v;
    }
  } catch {}
  return null;
}
async function cacheSet(key, rows, ttlSec) {
  if (memCache.size > 300) {
    for (const [k, v] of memCache) {
      if (Date.now() > v.exp) memCache.delete(k);
    }
  }
  memCache.set(key, { exp: Date.now() + ttlSec * 1000, value: rows });
  lastGood.set(key, rows);
  if (CHART_KV) await kvCmd(['SET', key, JSON.stringify(rows), 'EX', String(Math.max(ttlSec * 4, 120))]);
}
function sanitize(rows) {
  const valid = rows.filter(c =>
    [c.t, c.o, c.h, c.l, c.c].every(Number.isFinite) &&
    c.h >= Math.max(c.o, c.c, c.l) &&
    c.l <= Math.min(c.o, c.c, c.h)
  );
  const out = [];
  for (const c of valid) {
    if (out.length && out[out.length - 1].t === c.t) out[out.length - 1] = c;
    else out.push(c);
  }
  return out;
}
function stale(key, lim, reason, retryInSec = 30) {
  const good = lastGood.get(key);
  if (Array.isArray(good) && good.length) {
    return { ok: true, candles: good.slice(-lim), source: 'stale-cache', stale: true, retryInSec, note: reason };
  }
  return null;
}
const ACCESS_MSG = {
  noEmail: { status: 401, msg: 'Email tidak ditemukan. Silakan login ulang.' },
  notRegistered: { status: 403, msg: 'Email ini belum terdaftar sebagai klien.' },
  expired: { status: 403, msg: 'Masa akses sudah berakhir. Hubungi admin.' },
  kvError: { status: 503, msg: 'Akses tidak bisa diverifikasi. Coba lagi.' },
  trialLimit: { status: 403, msg: 'Batas trial habis.' },
};
const TL_SPAN = {
  m1: [1, 'minute', 1], m5: [5, 'minute', 5], m15: [15, 'minute', 15],
  m30: [30, 'minute', 30], h1: [1, 'hour', 60], h4: [4, 'hour', 240], d1: [1, 'day', 1440],
};
const YAHOO_SYM = {
  XAUUSD: ['XAUUSD=X', 'GC=F'],
  XAGUSD: ['XAGUSD=X', 'SI=F'],
  BTCUSD: ['BTC-USD'],
  ETHUSD: ['ETH-USD'],
  EURUSD: ['EURUSD=X'],
  GBPUSD: ['GBPUSD=X'],
  USDJPY: ['USDJPY=X'],
  GBPJPY: ['GBPJPY=X'],
  USTEC: ['NQ=F', '^NDX', '^IXIC'],
  USTEC_X100: ['NQ=F', '^NDX', '^IXIC'],
  US30: ['YM=F', '^DJI'],
  US30_X10: ['YM=F', '^DJI'],
  US500: ['ES=F', '^GSPC'],
  US500_X100: ['ES=F', '^GSPC'],
  DE30: ['^GDAXI'],
  JP225: ['^N225', 'NIY=F'],
};
const BINANCE_SYM = { BTCUSD: 'BTCUSDT', ETHUSD: 'ETHUSDT', BTCUSDT: 'BTCUSDT', ETHUSDT: 'ETHUSDT', SOLUSD: 'SOLUSDT', XRPUSD: 'XRPUSDT', BNBUSD: 'BNBUSDT' };
const SPREAD_HALF = { XAUUSD: 0.15, XAGUSD: 0.015, BTCUSD: 12, ETHUSD: 1.2, GBPJPY: 0.015, USDJPY: 0.01, EURUSD: 0.00008, GBPUSD: 0.0001, USTEC: 1.5, USTEC_X100: 1.5, US30: 2.0, US30_X10: 2.0, US500: 0.5, US500_X100: 0.5, DE30: 1.2, UK100: 1.0, JP225: 3.0 };
async function fetchJsonSafe(url, headers = {}, ms = 4500) {
  try {
    const r = await fetch(url, { headers, signal: AbortSignal.timeout(ms) });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}
function aggregateToM30(m15) {
  const groups = new Map();
  for (const c of m15) {
    const t0 = Math.floor(c.t / 1800000) * 1800000;
    const g = groups.get(t0);
    if (!g) groups.set(t0, { t: t0, o: c.o, h: c.h, l: c.l, c: c.c });
    else { g.h = Math.max(g.h, c.h); g.l = Math.min(g.l, c.l); g.c = c.c; }
  }
  return [...groups.values()].sort((a, b) => a.t - b.t);
}
async function fetchTickerLayerCandles(sym, tfKey, need) {
  if (tfKey === 'm30') {
    const base = await fetchTickerLayerCandles(sym, 'm15', need * 2 + 8);
    return aggregateToM30(base).slice(-need);
  }
  const sp = TL_SPAN[tfKey];
  if (!sp || !TL_KEYS.length) return [];
  if (['USTEC', 'USTEC_X100', 'NAS100', 'US30', 'US30_X10', 'US500', 'US500_X100', 'SPX500', 'DE30', 'GER40', 'JP225', 'JPN225', 'DXY', 'UK100', 'FR40', 'AUS200', 'STOXX50'].includes(sym)) return [];
  const group = (sym === 'XAUUSD' || sym === 'XAGUSD') ? 'commodities'
    : (['BTCUSD', 'ETHUSD', 'SOLUSD', 'XRPUSD', 'BNBUSD'].includes(sym) ? 'crypto' : 'forex');
  const now = Date.now();
  const win = Math.max(need * 1.4 * sp[2] * 6e4, 6048e5) + 864e5;
  const from = new Date(now - win).toISOString().slice(0, 10);
  const to = new Date(now + 864e5).toISOString().slice(0, 10);
  const url = `${TL_BASE}/${group}/agg/${sym}/${sp[0]}/${sp[1]}/${from}/${to}?sort=desc&limit=${Math.min(1000, need + 10)}`;
  for (const k of TL_KEYS.slice(0, 3)) {
    const d = await fetchJsonSafe(url, { 'x-api-key': k }, 5000);
    const arr = Array.isArray(d) ? d : (d && d.results) || [];
    if (arr.length) {
      return sanitize(
        arr.map(c => ({
          t: Number(c.t ?? c.time),
          o: Number(c.o ?? c.open),
          h: Number(c.h ?? c.high),
          l: Number(c.l ?? c.low),
          c: Number(c.c ?? c.close),
        })).sort((a, b) => a.t - b.t)
      ).slice(-need);
    }
  }
  return [];
}
async function fetchBinanceCandles(sym, tfKey, need) {
  const bSym = BINANCE_SYM[sym];
  if (!bSym) return [];
  const ivMap = { m1: '1m', m5: '5m', m15: '15m', m30: '30m', h1: '1h', h4: '4h', d1: '1d' };
  const iv = ivMap[tfKey];
  if (!iv) return [];
  const rows = await fetchJsonSafe(`https://api.binance.com/api/v3/klines?symbol=${bSym}&interval=${iv}&limit=${Math.min(500, need)}`, {}, 4500);
  if (!Array.isArray(rows) || !rows.length) return [];
  return sanitize(rows.map(k => ({
    t: Number(k[0]),
    o: Number(k[1]),
    h: Number(k[2]),
    l: Number(k[3]),
    c: Number(k[4]),
  }))).slice(-need);
}
async function fetchYahooCandles(sym, tfKey, need) {
  const candidates = YAHOO_SYM[sym] || [`${sym}=X`];
  const is4h = tfKey === 'h4';
  const yIv = is4h ? '1h' : ({ m1: '1m', m5: '5m', m15: '15m', m30: '30m', h1: '1h', d1: '1d' }[tfKey] || '15m');
  const yRange = tfKey === 'm1' ? '2d' : (['m5', 'm15', 'm30'].includes(tfKey) ? '7d' : (tfKey === 'd1' ? '1y' : '1mo'));
  for (const ySym of candidates) {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySym)}?interval=${yIv}&range=${yRange}`;
    const d = await fetchJsonSafe(url, { 'User-Agent': 'Mozilla/5.0' }, 5000);
    const res0 = d && d.chart && d.chart.result && d.chart.result[0];
    const ts = res0 && res0.timestamp;
    const q = res0 && res0.indicators && res0.indicators.quote && res0.indicators.quote[0];
    if (!Array.isArray(ts) || !q || !Array.isArray(q.close)) continue;
    let bars = [];
    for (let i = 0; i < ts.length; i++) {
      const o = Number(q.open[i]), h = Number(q.high[i]), l = Number(q.low[i]), c = Number(q.close[i]);
      if ([o, h, l, c].every(v => Number.isFinite(v) && v > 0)) {
        bars.push({ t: Number(ts[i]) * 1000, o, h, l, c });
      }
    }
    bars = sanitize(bars);
    if (!bars.length) continue;
    if (is4h) {
      const bucketMs = 4 * 3600 * 1000;
      const agg = new Map();
      for (const b of bars) {
        const bt = Math.floor(b.t / bucketMs) * bucketMs;
        const prev = agg.get(bt);
        if (!prev) agg.set(bt, { t: bt, o: b.o, h: b.h, l: b.l, c: b.c });
        else {
          prev.h = Math.max(prev.h, b.h);
          prev.l = Math.min(prev.l, b.l);
          prev.c = b.c;
        }
      }
      bars = Array.from(agg.values());
    }
    if (bars.length) return bars.slice(-need);
  }
  return [];
}
const FXOPEN_ON = false;
const IS_CRYPTO = sym => ['BTCUSD', 'ETHUSD', 'BTCUSDT', 'ETHUSDT', 'SOLUSD', 'XRPUSD', 'BNBUSD'].includes(sym);
const BQ_BASE = 'https://biquote.io/api';
const BQ_ON = process.env.BIQUOTE_ENABLED !== '0';
const BQ_IV = { m1: '1m', m5: '5m', m15: '15m', m30: '30m', h1: '1h', h4: '4h', d1: '1d' };
const BQ_TYPES = (process.env.BIQUOTE_TYPES || 'Forex,Crypto,Commodity,Index').split(',').map(x => x.trim()).filter(Boolean);
const bqHeaders = () => (process.env.BIQUOTE_API_KEY ? { 'x-api-key': process.env.BIQUOTE_API_KEY } : {});
async function fetchBiquoteCandles(sym, tfKey, need) {
  if (!BQ_ON || !BQ_IV[tfKey]) return [];
  const trySyms = [sym];
  if (/_X\d+$/i.test(sym)) trySyms.push(sym.replace(/_X(\d+)$/i, '_x$1'));
  let d = null;
  for (const ts of trySyms) {
    const url = `${BQ_BASE}/${encodeURIComponent(ts)}/ohlc?interval=${BQ_IV[tfKey]}&limit=${Math.min(need + 5, 1000)}`;
    const res = await fetchJsonSafe(url, bqHeaders(), 6000);
    if (res && Array.isArray(res.bars) && res.bars.length) { d = res; break; }
  }
  const bars = d && Array.isArray(d.bars) ? d.bars : [];
  const rows = bars
    .map(b => ({ t: Date.parse(b.openTime), o: Number(b.open), h: Number(b.high), l: Number(b.low), c: Number(b.close) }))
    .filter(c => Number.isFinite(c.t))
    .sort((a, b) => a.t - b.t);
  return sanitize(rows).slice(-need);
}
async function fetchBiquoteLive(syms) {
  const map = new Map();
  if (!BQ_ON || !syms.length) return map;
  const reqSyms = [];
  for (const x of syms) {
    reqSyms.push(x);
    if (/_X\d+$/i.test(x)) reqSyms.push(x.replace(/_X(\d+)$/i, '_x$1'));
  }
  const qs = [...new Set(reqSyms)].map(x => 'symbols=' + encodeURIComponent(x)).join('&');
  const d = await fetchJsonSafe(`${BQ_BASE}/latest?${qs}`, bqHeaders(), 4000);
  const entries = Array.isArray(d) ? d : (d && d.symbol ? [d] : Object.values(d || {}));
  const staleRows = [];
  for (const e of entries) {
    if (!e || !e.symbol) continue;
    const bid = Number(e.bid), ask = Number(e.ask);
    if (!(bid > 0)) continue;
    const normKey = String(e.symbol).toUpperCase();
    const row = { symbol: normKey, bid, ask: ask > 0 ? ask : bid, t: Date.parse(e.timestamp) || Date.now(), _stale: e.stale === true };
    if (e.stale === true) {
      staleRows.push([e.symbol, normKey, row]);
      continue;
    }
    map.set(e.symbol, row);
    map.set(normKey, row);
  }
  for (const [origKey, normKey, row] of staleRows) {
    if (!map.has(normKey)) {
      map.set(origKey, row);
      map.set(normKey, row);
    }
  }
  return map;
}
async function fetchBiquoteSymbols() {
  const out = [];
  for (const t of BQ_TYPES) {
    const d = await fetchJsonSafe(`${BQ_BASE}/symbols?type=${encodeURIComponent(t)}`, bqHeaders(), 8000);
    const arr = Array.isArray(d) ? d : (d && Array.isArray(d.data) ? d.data : []);
    for (const r of arr) {
      if (!r || !r.name || r.isActive === false || r.hasData === false) continue;
      const cat = t === 'Forex' ? 'FOREX' : t === 'Crypto' ? 'CRYPTO'
        : (t === 'Commodity' && /^X(AU|AG|PT|PD)/.test(r.name) ? 'METALS' : undefined);
      out.push({ symbol: r.name, desc: r.description || r.name, category: cat, digits: r.digits, exchange: r.exchange });
    }
  }
  const seen = new Set();
  return out.filter(x => (seen.has(x.symbol) ? false : (seen.add(x.symbol), true)));
}
async function fetchFallbackCandles(sym, tfKey, need) {
  // Candle HANYA dari Biquote. TickerLayer, Binance, dan Yahoo tidak dipakai.
  const bqRows = await fetchBiquoteCandles(sym, tfKey, need).catch(() => []);
  if (bqRows.length) return { rows: bqRows, source: 'biquote' };
  return { rows: [], source: 'biquote-empty' };
}
async function fetchFallbackLiveSnapshot(syms) {
  // Tick/harga live HANYA dari Biquote.
  const bqMap = await fetchBiquoteLive(syms).catch(() => new Map());
  return [...new Set(bqMap.values())];
}
const LIVE_TTL_MS = 2000; // v315: snapshot live dicache 2 dtk, kurangi subrequest Biquote
const LIVE_SYMS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS, 'BTCUSDT', 'ETHUSDT'];
const LIVE_ALIAS = { ...SYMBOL_ALIAS };
let liveSnap = { exp: 0, rows: [], at: 0, source: 'fallback-live' };
let liveInflight = null;
const extraLiveCache = new Map();
async function liveFresh() {
  if (Date.now() < liveSnap.exp && liveSnap.rows.length) return liveSnap;
  if (!liveInflight) {
    liveInflight = (async () => {
      try {
        if (!FXOPEN_ON) throw new Error('skip');
        const rows = await getBidSnapshot(LIVE_SYMS);
        if (Array.isArray(rows) && rows.length) {
          liveSnap = { exp: Date.now() + LIVE_TTL_MS, rows, at: Date.now(), source: 'fxopen' };
          return liveSnap;
        }
      } catch {}
      const fbRows = await fetchFallbackLiveSnapshot(LIVE_SYMS);
      if (fbRows.length) {
        liveSnap = { exp: Date.now() + LIVE_TTL_MS, rows: fbRows, at: Date.now(), source: 'fallback-live' };
      }
      return liveSnap;
    })().finally(() => { liveInflight = null; });
  }
  return liveInflight;
}
function liveQuotes(rows, keys) {
  return rows.filter(r => keys.has(r.symbol)).map(r => ({
    symbol: r.symbol,
    bid: r.bid,
    ask: r.ask,
    price: r.bid,
    t: r.t,
  }));
}
async function handleLive(body, res) {
  const want = Array.isArray(body.symbols) && body.symbols.length ? body.symbols : LIVE_SYMS;
  const signalKeys = new Set();
  const extraSyms = [];
  for (const raw of want) {
    const clean = String(raw || '').trim();
    const alnum = clean.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (LIVE_ALIAS[alnum]) {
      signalKeys.add(LIVE_ALIAS[alnum]);
    } else if (/^[A-Z0-9._-]{2,24}$/i.test(clean)) {
      extraSyms.push(resolveSymbol(clean));
    }
  }
  try {
    const quotes = [];
    let latestAt = Date.now();
    let src = 'fallback-live';
    if (signalKeys.size) {
      const s = await liveFresh();
      quotes.push(...liveQuotes(s.rows, signalKeys));
      latestAt = s.at || latestAt;
      src = s.source || src;
    }
    if (extraSyms.length) {
      const toFetch = [];
      for (const sym of extraSyms) {
        const hit = extraLiveCache.get(sym);
        if (hit && Date.now() < hit.exp) quotes.push(hit.row);
        else toFetch.push(sym);
      }
      if (toFetch.length) {
        let rows = [];
        try { rows = await getBidSnapshot(toFetch); } catch {}
        if (!rows.length) rows = await fetchFallbackLiveSnapshot(toFetch);
        for (const r of rows) {
          const item = { symbol: r.symbol, bid: r.bid, ask: r.ask, price: r.bid, t: r.t };
          extraLiveCache.set(r.symbol, { exp: Date.now() + 2500, row: item, at: Date.now() });
          quotes.push(item);
        }
      }
    }
    if (quotes.length) {
      return res.status(200).json({
        ok: true,
        quotes,
        source: src,
        at: latestAt,
        stale: Date.now() - latestAt > 10000,
        ageMs: Math.max(0, Date.now() - latestAt),
      });
    }
    if (liveSnap.rows.length && signalKeys.size) {
      return res.status(200).json({
        ok: true,
        stale: true,
        source: 'stale-live',
        quotes: liveQuotes(liveSnap.rows, signalKeys),
        at: liveSnap.at,
      });
    }
    return res.status(503).json({ error: 'Upstream harga sementara tidak tersedia' });
  } catch (err) {
    if (liveSnap.rows.length && signalKeys.size) {
      return res.status(200).json({
        ok: true,
        stale: true,
        quotes: liveQuotes(liveSnap.rows, signalKeys),
        at: liveSnap.at,
      });
    }
    return res.status(503).json({ error: 'Upstream harga sementara tidak tersedia' });
  }
}
function handleWsAuth(res) {
  try {
    const auth = signWsAuth();
    return res.status(200).json({ ok: true, ...auth });
  } catch (err) {
    return res.status(200).json({ ok: false, fallbackPoll: true, error: String(err.message || err) });
  }
}
let symbolsMem = { exp: 0, list: [] };
const TL_CANDIDATES = ['XAUUSD', 'XAGUSD', 'BTCUSD', 'ETHUSD', 'SOLUSD', 'XRPUSD', 'BNBUSD',
  'GBPJPY', 'USDJPY', 'EURUSD', 'GBPUSD', 'AUDUSD', 'USDCHF', 'USDCAD', 'NZDUSD', 'EURJPY', 'EURGBP', 'AUDJPY', 'CHFJPY'];
const toItems = arr => (Array.isArray(arr) ? arr : [])
  .map(x => (typeof x === 'string' ? { symbol: x } : x))
  .filter(x => x && x.symbol);
async function fetchTickerLayerCatalog() {
  const key = TL_KEYS[0];
  if (!key) return [];
  const out = [];
  for (const ac of ['forex', 'crypto', 'commodities']) {
    let offset = 0;
    for (let page = 0; page < 5; page++) {
      const url = `${TL_BASE}/symbols/catalog?asset_class=${ac}&limit=1000&offset=${offset}`;
      const d = await fetchJsonSafe(url, { 'x-api-key': key }, 6000);
      const rows = d && Array.isArray(d.results) ? d.results : [];
      for (const r of rows) {
        if (!r || !r.symbol) continue;
        if (ac === 'commodities' && !['XAUUSD', 'XAGUSD'].includes(r.symbol)) continue;
        out.push({ symbol: r.symbol, desc: r.name || r.symbol, category: ac === 'forex' ? 'FOREX' : (ac === 'crypto' ? 'CRYPTO' : 'METALS') });
      }
      if (!d || d.next_offset == null) break;
      offset = d.next_offset;
    }
  }
  const seen = new Set();
  return out.filter(x => (seen.has(x.symbol) ? false : (seen.add(x.symbol), true)));
}
async function probeTickerLayerSymbols() {
  const ok = [];
  for (let i = 0; i < TL_CANDIDATES.length; i += 6) {
    const batch = TL_CANDIDATES.slice(i, i + 6);
    const res2 = await Promise.all(batch.map(async sym => {
      try {
        const r = await Promise.race([
          fetchTickerLayerCandles(sym, 'h1', 5),
          new Promise(resolve => setTimeout(() => resolve([]), 4000)),
        ]);
        return Array.isArray(r) && r.length >= 3 ? sym : null;
      } catch { return null; }
    }));
    ok.push(...res2.filter(Boolean));
  }
  return ok;
}
async function chartSymbolList() {
  const cached = await cacheGet('chart_list_v20');
  if (Array.isArray(cached) && cached.length >= CHART_SYMBOLS.length) return cached;
  const base = CHART_SYMBOLS.map(x => ({ ...x }));
  const seen = new Set(base.map(x => x.symbol));
  let extra = [];
  if (BQ_ON) {
    extra = (await fetchBiquoteSymbols().catch(() => [])).filter(x => x && x.symbol && !seen.has(x.symbol));
  }
  const list = [...base, ...extra];
  await cacheSet('chart_list_v20', list, 6 * 3600);
  return list;
}
async function handleSymbols(res) {
  const list = await chartSymbolList();
  return res.status(200).json({ ok: true, symbols: toItems(list), count: list.length, source: 'chart-list-v20' });
}
const localDrawingsStore = new Map();
async function githubReadDrawings() {
  if (!GH_TOKEN || !GH_REPO) return null;
  const url = `https://api.github.com/repos/${GH_REPO}/contents/${GH_DRAWINGS_PATH}?ref=${encodeURIComponent(GH_BRANCH)}`;
  const r = await fetch(url, {
    headers: {
      Authorization: `Bearer ${GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'User-Agent': 'AluTrader-ChartSync',
    },
    signal: AbortSignal.timeout(6000),
  });
  if (r.status === 404) return { sha: null, data: { byUser: {} } };
  if (!r.ok) throw new Error('GitHub GET HTTP ' + r.status);
  const j = await r.json();
  const raw = Buffer.from(j.content || '', 'base64').toString('utf8');
  let parsed = { byUser: {} };
  try {
    const obj = JSON.parse(raw);
    if (obj && typeof obj === 'object') {
      parsed = obj.byUser ? obj : { byUser: obj };
    }
  } catch {}
  return { sha: j.sha, data: parsed };
}
async function githubWriteDrawings(doc, sha) {
  const url = `https://api.github.com/repos/${GH_REPO}/contents/${GH_DRAWINGS_PATH}`;
  const contentB64 = Buffer.from(JSON.stringify(doc, null, 2), 'utf8').toString('base64');
  const payload = {
    message: `chore(chart): update drawings.json (${new Date().toISOString()})`,
    content: contentB64,
    branch: GH_BRANCH,
  };
  if (sha) payload.sha = sha;
  const r = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${GH_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'AluTrader-ChartSync',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(7000),
  });
  if (!r.ok) throw new Error('GitHub PUT HTTP ' + r.status);
  return r.json();
}
async function handleDrawingsGet(email, res) {
  try {
    if (GH_TOKEN && GH_REPO) {
      const gh = await githubReadDrawings();
      const bySymbol = (gh && gh.data && gh.data.byUser && gh.data.byUser[email]) || {};
      localDrawingsStore.set(email, bySymbol);
      return res.status(200).json({ ok: true, bySymbol, source: 'github' });
    }
    const kvRaw = await kvCmd(['GET', `chart_drawings_${email}`]);
    if (kvRaw) {
      const bySymbol = JSON.parse(kvRaw);
      return res.status(200).json({ ok: true, bySymbol, source: 'kv' });
    }
    return res.status(200).json({ ok: true, bySymbol: localDrawingsStore.get(email) || {}, source: 'memory' });
  } catch (err) {
    return res.status(200).json({
      ok: true,
      bySymbol: localDrawingsStore.get(email) || {},
      source: 'fallback',
      note: String(err.message || err),
    });
  }
}
async function handleDrawingsSave(email, body, res) {
  const bySymbol = body.bySymbol && typeof body.bySymbol === 'object' ? body.bySymbol : {};
  localDrawingsStore.set(email, bySymbol);
  try {
    if (GH_TOKEN && GH_REPO) {
      const gh = await githubReadDrawings();
      const doc = (gh && gh.data) || { byUser: {} };
      if (!doc.byUser || typeof doc.byUser !== 'object') doc.byUser = {};
      doc.byUser[email] = bySymbol;
      doc.updatedAt = new Date().toISOString();
      await githubWriteDrawings(doc, gh ? gh.sha : null);
      return res.status(200).json({ ok: true, source: 'github' });
    }
    if (kvOn) {
      await kvCmd(['SET', `chart_drawings_${email}`, JSON.stringify(bySymbol)]);
      return res.status(200).json({ ok: true, source: 'kv' });
    }
    return res.status(200).json({ ok: true, source: 'memory' });
  } catch (err) {
    return res.status(200).json({ ok: false, error: String(err.message || err) });
  }
}
async function handleNews(body, res) {
  try {
    const source = String(body.source || '').trim();
    const limit = Math.min(Math.max(parseInt(body.limit, 10) || 20, 1), 50);
    const items = await getNews({ source, limit });
    const meta = (__m['lib/news.js'].getNewsMeta ? __m['lib/news.js'].getNewsMeta() : {});
    return res.status(200).json({ ok: true, items, data: { items }, fetchedAt: meta.fetchedAt || null, sources: meta.sources || [], stale: !!(meta.fetchedAt && Date.now() - meta.fetchedAt > 10 * 60000), emptyReason: items.length ? null : 'Feed berita kosong dari semua sumber saat ini.' });
  } catch (err) {
    return res.status(200).json({
      ok: false,
      items: [],
      data: { items: [] },
      emptyReason: 'Gagal memuat berita: ' + String((err && err.message) || err || 'sumber tidak menjawab'),
      note: err?.message || 'Gagal memuat berita',
    });
  }
}
async function handleCalendar(body, res) {
  try {
    const items = await getCalendar({ impact: body.impact, currency: body.currency, limit: body.limit, fromMs: Number(body.fromMs) || 0 });
    const meta = (__m['lib/calendar.js'].getCalendarMeta ? __m['lib/calendar.js'].getCalendarMeta() : {});
    // v307: bentuk sama dengan mode news (data.items) — sebelumnya frontend
    // kalender membaca r.data.items yang tidak pernah ada, kalender selalu kosong.
    return res.status(200).json({ ok: true, items, data: { items }, fetchedAt: meta.fetchedAt || null, sources: meta.sources || ['ForexFactory', 'Biquote'], stale: !!(meta.fetchedAt && Date.now() - meta.fetchedAt > 15 * 60000), emptyReason: items.length ? null : 'Tidak ada event kalender dari ForexFactory/Biquote untuk filter ini.' });
  } catch (err) {
    return res.status(200).json({ ok: false, items: [], reason: String(err.message || err) });
  }
}
__exp.default = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const email = String(body.email || body.value || '').trim().toLowerCase();
  const access = await checkAccess(email, false);
  if (!access.ok) {
    const m = ACCESS_MSG[access.key] || { status: 403, msg: 'Akses ditolak.' };
    return res.status(m.status).json({ error: m.msg });
  }
  if (body.mode === 'live') return handleLive(body, res);
  if (body.mode === 'ws-auth') return handleWsAuth(res);
  if (body.mode === 'symbols') return handleSymbols(res);
  if (body.mode === 'drawings-get') return handleDrawingsGet(email, res);
  if (body.mode === 'drawings-save') return handleDrawingsSave(email, body, res);
  if (body.mode === 'news') return handleNews(body, res);
  if (body.mode === 'calendar') return handleCalendar(body, res);
  const symbol = body.symbol;
  const rawTf = body.interval || body.tf;
  const limit = body.limit || Math.abs(parseInt(body.count, 10) || 200);
  if (!symbol || !rawTf) return res.status(400).json({ error: 'Symbol & interval required' });
  const tfKey = INTERVAL_TF[String(rawTf).toLowerCase()];
  if (!tfKey || !TF_MAP[tfKey]) return res.status(400).json({ error: `Interval tidak valid: ${rawTf}` });
  const rawClean = String(symbol).trim().replace(/^[A-Z]+:/i, '');
  const key0 = rawClean.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const isChartMode = body.mode === 'candles' || body.allowAnySymbol === true;
  let canon = SYMBOL_ALIAS[key0];
  if (!canon) {
    if (isChartMode && /^[A-Z0-9._-]{2,24}$/i.test(rawClean)) {
      canon = resolveSymbol(rawClean);
    } else {
      return res.status(400).json({ error: `Simbol tidak dikenal: ${symbol}` });
    }
  } else if (!FX_SYMBOL[canon] && !isChartMode) {
    return res.status(400).json({ error: `Simbol tidak dikenal: ${symbol}` });
  }
  const canonInterval = TF_CANON[tfKey] || '15m';
  const lim = Math.min(Math.max(parseInt(limit, 10) || 200, 10), 1000);
  const cacheKey = `candles_v20_${canon}_${canonInterval}`;
  const minOk = Math.min(lim, 60);
  const hit = !body.nocache ? await cacheGet(cacheKey) : null;
  if (Array.isArray(hit) && hit.length >= minOk) {
    return res.status(200).json({ ok: true, candles: hit.slice(-lim), source: 'cache', stale: false });
  }
  const negKey = 'neg_' + cacheKey;
  if (await cacheGet(negKey)) {
    return res.status(200).json({ ok: true, candles: [], source: 'empty', stale: true, err: 'cooldown 15 detik setelah gagal' });
  }
  let fxErr = FXOPEN_ON ? null : 'FXOpen dimatikan (FXOPEN_ENABLED=0)';
  try {
    if (!FXOPEN_ON) throw new Error('skip');
    const raw = await getBidCandles(canon, tfKey, -Math.min(lim + 5, 1000), Date.now());
    const rows = sanitize(raw);
    if (rows.length) {
      await cacheSet(cacheKey, rows, TTL[canonInterval] || 60);
      return res.status(200).json({ ok: true, candles: rows.slice(-lim), source: 'fxopen', stale: false });
    }
    fxErr = 'FXOpen kosong (' + (raw ? raw.length : 0) + ' bar mentah)';
  } catch (err) {
    if (FXOPEN_ON) {
      fxErr = 'FXOpen: ' + String((err && err.message) || err).slice(0, 200);
      console.error('[candles] fxopen gagal', canon, tfKey, fxErr);
    }
  }
  const fb = await fetchFallbackCandles(canon, tfKey, lim).catch(e => { console.error('[candles] fallback gagal', canon, tfKey, e && e.message); return { rows: [] }; });
  if (fb.rows.length) {
    const fbTtl = String(fb.source || '').startsWith('yahoo') ? 15 : (TTL[canonInterval] || 60);
    await cacheSet(cacheKey, fb.rows, fbTtl);
    return res.status(200).json({ ok: true, candles: fb.rows.slice(-lim), source: fb.source, stale: false });
  }
  const st = stale(cacheKey, lim, 'Menampilkan data terakhir yang valid.', 15);
  if (st) return res.status(200).json(st);
  await cacheSet(negKey, 1, 15);
  console.error('[candles] kosong', canon, tfKey, fxErr);
  return res.status(200).json({ ok: true, candles: [], source: 'empty', stale: true, err: fxErr || 'tidak ada data' });
}

__exp.fetchFallbackCandles = fetchFallbackCandles;
__exp.fetchBiquoteCandles = fetchBiquoteCandles;
__exp.fetchJsonSafe = fetchJsonSafe;
__exp.fetchFallbackLiveSnapshot = fetchFallbackLiveSnapshot;
__exp.config = config;
__exp.ADDED_PAIRS = ADDED_PAIRS;
return __exp;
})();
__m['api/login.js'] = (() => {
const __exp = {};
// api/login.js — login: input berupa email klien atau kode admin (ADMIN_CODE).
const { getClient } = __m['lib/access.js'];

__exp.default = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const input = String(body.value || '').trim();
    if (!input) return res.status(200).json({ ok: false, msg: 'Input tidak boleh kosong.' });
    const adminCode = (process.env.ADMIN_CODE || '').trim();
    if (adminCode && input === adminCode) return res.status(200).json({ ok: true, role: 'admin' });
    const email = input.toLowerCase();
    const c = await getClient(email);
    if (!c) return res.status(200).json({ ok: false, msg: 'Email belum terdaftar. Silakan hubungi admin untuk pendaftaran.' });
    if (new Date(c.expires_at) < new Date()) return res.status(200).json({ ok: false, msg: 'Masa aktif akses email ini sudah berakhir. Hubungi admin untuk perpanjangan.' });
    return res.status(200).json({ ok: true, role: 'client', email });
  } catch (err) {
    console.error('login error:', err);
    // 503 (bukan 500) supaya klien otomatis pindah ke Worker cadangan
    return res.status(503).json({ ok: false, msg: 'Database sedang sibuk, coba lagi sebentar. (' + String(err && err.message || err).slice(0, 60) + ')' });
  }
}


return __exp;
})();
__m['api/user-info.js'] = (() => {
const __exp = {};
// api/user-info.js — status klien untuk badge (dibaca dari tabel clients).
const { getClient } = __m['lib/access.js'];

__exp.default = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const input = String(body.value || '').trim();
    if (!input) return res.status(200).json({ ok: false, status: 'none' });
    const adminCode = (process.env.ADMIN_CODE || '').trim();
    if (adminCode && input === adminCode) return res.status(200).json({ ok: true, status: 'admin', expires_at: null });
    const c = await getClient(input.toLowerCase());
    if (!c) return res.status(200).json({ ok: false, status: 'none' });
    let quota = null;
    try {
      const { quotaStatus } = __m['lib/quota.js'];
      const q = await quotaStatus(c, c.email);
      if (q && typeof q === 'object' && !q.unknown) {
        quota = { used: Number(q.used) || 0, limit: q.limit === null ? null : (Number(q.limit) || 0), ok: q.ok !== false };
      }
    } catch (e) {}
    const { trialDay: calcTrialDay } = __m['lib/quota.js'];
    const tDay = (c.status === 'trial' && c.expires_at) ? calcTrialDay(c.expires_at) : null;
    return res.status(200).json({
      ok: true,
      status: c.status,
      expires_at: c.expires_at,
      trial_day: tDay,
      email: c.email,
      quota,
      used: quota ? quota.used : null,
      limit: quota ? quota.limit : null,
    });
  } catch (err) {
    console.error('user-info error:', err);
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
  }
}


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

// ── Penyimpanan kuota di Postgres (pengganti KV untuk kuota). Perintahnya sama seperti KV: GET, SET EX, INCR, EXPIRE, DEL, MGET ──
// Tabel quota_kv dibuat otomatis. exp = waktu kedaluwarsa (ms epoch), 0 = tanpa kedaluwarsa.
let __qkvReady = false;
const __qdb = () => __m['lib/db.js'].db;
async function qkvInit() {
  if (__qkvReady) return;
  await __qdb().query('create table if not exists quota_kv (k text primary key, v text not null, exp bigint not null default 0)', []);
  __qkvReady = true;
}
async function qkvCmd(args) {
  await qkvInit();
  const db = __qdb();
  const cmd = String(args[0] || '').toUpperCase();
  const now = Date.now();
  if (cmd === 'GET') {
    const r = await db.query('select v, exp from quota_kv where k = $1', [args[1]]);
    const row = r && r.rows && r.rows[0];
    if (!row) return null;
    if (Number(row.exp) > 0 && Number(row.exp) < now) return null;
    return row.v;
  }
  if (cmd === 'SET') {
    const ttl = args[3] === 'EX' ? Number(args[4]) : 0;
    const exp = ttl > 0 ? now + ttl * 1000 : 0;
    await db.query(
      'insert into quota_kv (k, v, exp) values ($1, $2, $3) on conflict (k) do update set v = excluded.v, exp = excluded.exp',
      [args[1], String(args[2]), exp]
    );
    return 'OK';
  }
  if (cmd === 'INCR') {
    // Atomik: kalau kunci sudah kedaluwarsa, mulai dari 1 lagi
    const r = await db.query(
      `insert into quota_kv (k, v, exp) values ($1, '1', 0)
       on conflict (k) do update set
         v = (case when quota_kv.exp > 0 and quota_kv.exp < $2 then 1 else quota_kv.v::bigint + 1 end)::text,
         exp = (case when quota_kv.exp > 0 and quota_kv.exp < $2 then 0 else quota_kv.exp end)
       returning v`,
      [args[1], now]
    );
    return Number(r && r.rows && r.rows[0] && r.rows[0].v) || 0;
  }
  if (cmd === 'EXPIRE') {
    const exp = now + Number(args[2]) * 1000;
    const r = await db.query('update quota_kv set exp = $2 where k = $1', [args[1], exp]);
    return 1;
  }
  if (cmd === 'DEL') {
    await db.query('delete from quota_kv where k = $1', [args[1]]);
    return 1;
  }
  if (cmd === 'MGET') {
    const keys = args.slice(1);
    if (!keys.length) return [];
    const ph = keys.map((_, i) => '$' + (i + 1)).join(',');
    const r = await db.query(`select k, v, exp from quota_kv where k in (${ph})`, keys);
    const byKey = new Map();
    for (const row of (r && r.rows) || []) {
      if (Number(row.exp) > 0 && Number(row.exp) < now) continue;
      byKey.set(row.k, row.v);
    }
    return keys.map(k => (byKey.has(k) ? byKey.get(k) : null));
  }
  throw new Error('qkv: perintah tidak didukung ' + cmd);
}
// Versi ketat: melempar error saat penyimpanan gagal, supaya "data kosong" dibedakan dari "gagal"
async function kvPostStrict(args) {
  try {
    return await qkvCmd(args);
  } catch (e) {
    throw new Error('kuota_db_gagal (' + String(args && args[0]) + '): ' + String((e && e.message) || e).slice(0, 160));
  }
}
async function kvPost(args) {
  try { return await qkvCmd(args); } catch { return null; }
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
async function getQuotaCfgStrict(email) {
  const raw = await kvPostStrict(['GET', cfgKey(email)]);
  if (!raw) return null;
  const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
  return j && Number.isFinite(Number(j.limit)) ? { limit: Math.max(0, Number(j.limit)), since: Number(j.since) || 0 } : null;
}
async function setQuotaCfg(email, limit, since = Date.now()) {
  const cleanLimit = Math.max(0, Math.round(Number(limit) || 0));
  const cfg = { limit: cleanLimit, since: Number(since) || Date.now() };
  // Tulis ketat: jika KV gagal, lempar error agar admin tahu top-up TIDAK tersimpan
  const okSet = await kvPostStrict(['SET', cfgKey(email), JSON.stringify(cfg), 'EX', CFG_TTL]);
  if (okSet !== 'OK') throw new Error('gagal menyimpan kuota ke penyimpanan (KV)');
  return cfg;
}
// Top up: tambahkan kuota ke sisa saldo yang masih ada, lalu reset counter used = 0 sejak waktu baru
async function topupQuotaCfg(email, addAmount) {
  const add = Math.max(0, Math.round(Number(addAmount) || 0));
  const old = await getQuotaCfgStrict(email); // throws bila KV gagal (tidak menimpa saldo)
  let remaining = 0;
  if (old) {
    const used = Number(await kvPostStrict(['GET', admUseKey(email, old.since)])) || 0;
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

// Memo baca kuota 10 detik di memori (mengurangi baca KV). Dihapus setiap kali kuota dikonsumsi.
const __quotaMemo = globalThis.__quotaMemo || (globalThis.__quotaMemo = new Map());
async function quotaCheckMemo(client, email, lang = 'id') {
  const k = String(email || '').trim().toLowerCase() + '|' + lang;
  const hit = __quotaMemo.get(k);
  if (hit && Date.now() < hit.exp && hit.val && hit.val.ok !== undefined && !hit.val.unknown) return hit.val;
  const val = await quotaCheck(client, email, lang);
  if (__quotaMemo.size > 2000) __quotaMemo.clear();
  __quotaMemo.set(k, { val, exp: Date.now() + 10000 });
  return val;
}
// Cek sebelum generate (tidak menambah pemakaian)
async function quotaCheck(client, email, lang = 'id') {
  // Coba sampai 2 kali (KV kadang lambat sesaat). Jika tetap gagal, JANGAN tolak user:
  // kirim ok:true tanpa angka (bukan 0 palsu). Pemakaian tetap dicatat di quotaConsume.
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      return await quotaCheckInner(client, email, lang);
    } catch (e) {
      if (attempt === 0) await new Promise(r => setTimeout(r, 300));
    }
  }
  return { ok: true, limit: undefined, used: undefined, temporary: true, unknown: true };
}
async function quotaCheckInner(client, email, lang = 'id') {
  if (!client) return { ok: false, limit: 0, used: 0, reason: msg(lang, 'none') };
  if (client.status === 'lifetime' || client.status === 'admin') return { ok: true, limit: null, used: 0 };
  const cfg = await getQuotaCfgStrict(email);
  if (cfg) {
    const limit = cfg.limit;
    if (limit <= 0) return { ok: false, limit: 0, used: 0, reason: msg(lang, 'full_trial', 0, 0) };
    const used = Number(await kvPostStrict(['GET', admUseKey(email, cfg.since)])) || 0;
    if (used >= limit) return { ok: false, limit, used, reason: msg(lang, 'full_trial', used, limit) };
    return { ok: true, limit, used };
  }
  if (isTopupPlan(client.status)) {
    return { ok: false, limit: 0, used: 0, reason: msg(lang, 'none') };
  }
  const limit = planLimit(client);
  if (limit === Infinity) return { ok: true, limit: null, used: 0 };
  if (limit === 0) return { ok: false, limit: 0, used: 0, reason: msg(lang, 'none') };
  const used = Number(await kvPostStrict(['GET', keyOf(email)])) || 0;
  if (used >= limit) return { ok: false, limit, used, reason: msg(lang, 'full', used, limit) };
  return { ok: true, limit, used };
}

// Tambah pemakaian hanya saat sinyal benar-benar dihasilkan (bukan STANDBY)
async function quotaConsume(email) {
  { const e = String(email || '').trim().toLowerCase(); try { __quotaMemo.delete(e + '|id'); __quotaMemo.delete(e + '|en'); } catch {} }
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
  try {
    const cfg = await getQuotaCfgStrict(email);
    if (cfg) {
      const used = Number(await kvPostStrict(['GET', admUseKey(email, cfg.since)])) || 0;
      return { ok: used < cfg.limit, limit: cfg.limit, used, since: cfg.since };
    }
    if (isTopupPlan(client.status)) return { ok: false, limit: 0, used: 0 };
    const limit = planLimit(client);
    if (limit === Infinity) return { ok: true, limit: null, used: 0 };
    if (limit === 0) return { ok: false, limit: 0, used: 0 };
    const used = Number(await kvPostStrict(['GET', keyOf(email)])) || 0;
    return { ok: used < limit, limit, used };
  } catch (e) {
    // KV gagal/timeout: jangan kirim saldo 0 palsu, tandai tidak diketahui
    return { ok: null, unknown: true };
  }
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

// ── v306: saldo bot berkurang 1 HANYA saat trigger entry ──────────────
// Keputusan pemilik 2026-12-30: client bersaldo yang memakai bot,
// saldonya berkurang bila terjadi trigger entry (LIMIT terisi atau
// BUY/SELL NOW terbit). Kandidat tampil, pending, cancel, diganti, dan
// scan TIDAK memotong. Saldo yang dipakai sama dengan SignalZ
// (quota_cfg top-up / kuota harian paket), lifetime/admin dan paket
// unlimited tidak berkurang. Idempotent per sinyal+client: baris klaim
// bot_charge:{email}:{signalId} di Postgres quota_kv yang sama dengan
// saldo, jadi refresh/polling/failover KV bot tidak bisa memotong dobel.
const BOT_CHARGE_TTL = 90 * 86400;
async function botChargeOnce(client, email, meta) {
  const em = String(email || '').trim().toLowerCase();
  const sid = String((meta && meta.signalId) || '').trim();
  if (!em || !/^[A-Za-z0-9:_-]{3,120}$/.test(sid)) return { ok: false, error: 'signalId/email tidak valid' };
  if (!client) return { ok: false, exhausted: true, reason: 'client tidak terdaftar' };
  let q;
  try { q = await quotaCheckInner(client, em, 'id'); }
  catch (e) { return { ok: false, retryable: true, error: String((e && e.message) || e).slice(0, 160) }; }
  const unlimited = q.limit === null || q.limit === undefined;
  const exhausted = !q.ok;
  const amount = (!unlimited && !exhausted) ? 1 : 0;
  const rec = {
    signalId: sid,
    symbol: String((meta && meta.symbol) || '').toUpperCase().slice(0, 12),
    mode: String((meta && meta.mode) || '').slice(0, 12),
    style: String((meta && meta.style) || '').slice(0, 16),
    signal: String((meta && meta.signal) || '').slice(0, 8),
    execution: String((meta && meta.execution) || 'LIMIT').slice(0, 8),
    entry: Number(meta && meta.entry) || null,
    source: String((meta && meta.source) || 'server').slice(0, 12),
    amount, status: unlimited ? 'unlimited' : exhausted ? 'saldo-habis' : 'terpotong',
    at: Date.now(),
  };
  await qkvInit();
  const key = 'bot_charge:' + em + ':' + sid;
  const ins = await __qdb().query(
    'insert into quota_kv (k, v, exp) values ($1, $2, $3) on conflict (k) do nothing returning k',
    [key, JSON.stringify(rec), Date.now() + BOT_CHARGE_TTL * 1000]
  );
  if (!(ins && ins.rows && ins.rows.length)) {
    // Trigger yang sama sudah pernah diproses untuk client ini.
    let prev = null;
    try { prev = JSON.parse(await kvPost(['GET', key])); } catch {}
    const st = await quotaStatus(client, em);
    return { ok: true, duplicate: true, charged: false, amount: prev ? Number(prev.amount) || 0 : 0,
      status: prev ? prev.status : 'duplikat',
      exhausted: prev ? prev.status === 'saldo-habis' : exhausted,
      unlimited: prev ? prev.status === 'unlimited' : unlimited, quota: st };
  }
  if (amount === 1) {
    // Konsumsi atomik dengan rollback bila dua trigger berbeda berebut
    // saldo terakhir: INCR yang melewati limit dibatalkan, klaim diubah
    // jadi saldo-habis agar trigger lama tidak dipotong setelah top-up.
    try { __quotaMemo.delete(em + '|id'); __quotaMemo.delete(em + '|en'); } catch {}
    const cfg = await getQuotaCfg(em);
    const useKey = cfg ? admUseKey(em, cfg.since) : keyOf(em);
    const usedNow = Number(await qkvCmd(['INCR', useKey])) || 0;
    await kvPost(['EXPIRE', useKey, cfg ? CFG_TTL : '172800']);
    if (Number.isFinite(Number(q.limit)) && usedNow > Number(q.limit)) {
      try { await __qdb().query("update quota_kv set v = (v::bigint - 1)::text where k = $1", [useKey]); } catch {}
      rec.amount = 0; rec.status = 'saldo-habis';
      try { await qkvCmd(['SET', key, JSON.stringify(rec), 'EX', String(BOT_CHARGE_TTL)]); } catch {}
      const st = await quotaStatus(client, em);
      return { ok: true, duplicate: false, charged: false, amount: 0, status: 'saldo-habis', exhausted: true, unlimited: false, quota: st, charge: rec };
    }
  }
  const st = await quotaStatus(client, em);
  return { ok: true, duplicate: false, charged: amount === 1, amount, status: rec.status, exhausted, unlimited, quota: st, charge: rec };
}
// Riwayat potongan trigger milik client itu sendiri (tidak ada data client lain).
async function botChargeHistory(email, limit = 20) {
  const em = String(email || '').trim().toLowerCase();
  if (!em) return [];
  await qkvInit();
  const prefix = 'bot_charge:' + em + ':';
  const like = prefix.replace(/[%_\\]/g, '\\$&') + '%';
  const r = await __qdb().query(
    "select v, exp from quota_kv where k like $1 escape '\\' order by exp desc limit $2",
    [like, Math.min(50, Math.max(1, Number(limit) || 20))]
  );
  const now = Date.now(), out = [];
  for (const row of (r && r.rows) || []) {
    if (Number(row.exp) > 0 && Number(row.exp) < now) continue;
    try { const j = JSON.parse(row.v); if (j && j.signalId) out.push(j); } catch {}
  }
  return out.sort((a, b) => (Number(b.at) || 0) - (Number(a.at) || 0));
}
__exp.botChargeOnce = botChargeOnce;
__exp.botChargeHistory = botChargeHistory;
__exp.quotaCheck = quotaCheck;
__exp.quotaStatus = quotaStatus;
__exp.batchQuotaStatus = batchQuotaStatus;
__exp.quotaConsume = quotaConsume;
__exp.quotaCheckMemo = quotaCheckMemo;
__exp.qkvCmd = qkvCmd;
return __exp;
})();
__m['lib/bot-ict.js'] = (() => {
const __exp = {};
// lib/bot-ict.js — logika bot ICT dinamis: M15 untuk zona (POI), M5 untuk struktur dan eksekusi limit.
// Fungsi murni tanpa API. Dipakai bot-engine / bot-tick nanti.
//
// Aturan yang sudah disepakati (default):
// - Displacement: body >= 1x ATR M5 dan body >= 60% dari range candle.
// - Sweep (BSL/SSL) opsional: dipakai sebagai penguat, bukan syarat.
// - Killzone London 07-10 UTC dan New York 12-15 UTC: bobot lebih tinggi, tidak memblokir.
// - POI prioritas: OB segar > breaker > FVG. Dipilih yang terdekat di sisi pullback.
// - Entry LIMIT di 40% dari tepi zona yang disentuh lebih dulu (sama dengan Scalping).
// - SL di luar zona + buffer 0.1x ATR M5.
// - TP1 = 1:1 psikologis (toleransi 10% dari risiko), TP2 = swing M5 berikutnya atau 1:2.
// - Limit kedaluwarsa setelah 12 candle M5, atau batal jika struktur M5 berbalik melawan arah.

const ICT_CFG = {
  atrPeriod: 14, swingL: 2,
  dispBodyAtr: 1.0, dispBodyRatio: 0.6,
  entryFrac: 0.4, slBufferAtr: 0.1,
  limitTtlCandles: 12,
  psychStep: { XAUUSD: 5, BTCUSD: 500 },
  psychTolRatio: 0.10,
  killzones: [[7, 10], [12, 15]],
};

function atrOf(rows, period = ICT_CFG.atrPeriod) {
  if (!rows || rows.length < period + 1) return 0;
  const tr = i => Math.max(rows[i].h - rows[i].l, Math.abs(rows[i].h - rows[i - 1].c), Math.abs(rows[i].l - rows[i - 1].c));
  let a = 0;
  for (let i = 1; i <= period; i++) a += tr(i);
  a /= period;
  for (let i = period + 1; i < rows.length; i++) a = (a * (period - 1) + tr(i)) / period;
  return a;
}

function isDisplacement(c, atr, cfg = ICT_CFG) {
  const body = Math.abs(c.c - c.o), range = c.h - c.l;
  return range > 0 && body >= cfg.dispBodyAtr * atr && body / range >= cfg.dispBodyRatio;
}

function inKillzone(t, cfg = ICT_CFG) {
  const h = new Date(t).getUTCHours();
  return cfg.killzones.some(([a, b]) => h >= a && h < b);
}

function swings(rows, L) {
  const sh = [], sl = [];
  for (let i = L; i < rows.length - L; i++) {
    let isH = true, isL = true;
    for (let j = 1; j <= L; j++) {
      if (rows[i].h <= rows[i - j].h || rows[i].h <= rows[i + j].h) isH = false;
      if (rows[i].l >= rows[i - j].l || rows[i].l >= rows[i + j].l) isL = false;
    }
    if (isH) sh.push({ i, p: rows[i].h, t: rows[i].t });
    if (isL) sl.push({ i, p: rows[i].l, t: rows[i].t });
  }
  return { sh, sl };
}

// Struktur: BOS (searah tren) dan CHoCH (berbalik). trend: 1 bullish, -1 bearish, 0 belum jelas.
function structure(rows, L = ICT_CFG.swingL) {
  const sw = swings(rows, L);
  const shMap = new Map(sw.sh.map(x => [x.i, x]));
  const slMap = new Map(sw.sl.map(x => [x.i, x]));
  let trend = 0, lastH = null, lastL = null;
  const events = [];
  for (let i = 0; i < rows.length; i++) {
    const ci = i - L;
    if (ci >= 0) { if (shMap.has(ci)) lastH = shMap.get(ci); if (slMap.has(ci)) lastL = slMap.get(ci); }
    const c = rows[i];
    if (lastH && c.c > lastH.p) {
      events.push({ type: trend === -1 ? 'CHoCH' : 'BOS', dir: 1, level: lastH.p, i, t: c.t });
      trend = 1; lastH = null;
    } else if (lastL && c.c < lastL.p) {
      events.push({ type: trend === 1 ? 'CHoCH' : 'BOS', dir: -1, level: lastL.p, i, t: c.t });
      trend = -1; lastL = null;
    }
  }
  return { trend, events, lastEvent: events[events.length - 1] || null, swings: sw };
}

// Order block: candle lawan terakhir sebelum impuls displacement yang menghasilkan BOS/CHoCH dir.
function findOBs(rows, dir, cfg = ICT_CFG) {
  const atr = atrOf(rows, cfg.atrPeriod);
  const obs = [];
  for (let i = 1; i < rows.length; i++) {
    const c = rows[i];
    const bull = c.c > c.o;
    if ((dir > 0 && !bull) || (dir < 0 && bull)) continue;
    if (!isDisplacement(c, atr, cfg)) continue;
    for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
      const p = rows[j];
      const opp = dir > 0 ? p.c < p.o : p.c > p.o;
      if (opp) { obs.push({ kind: 'OB', dir, lo: p.l, hi: p.h, i: j, t: p.t, fresh: true }); break; }
    }
  }
  return obs;
}

// FVG 3-candle: bullish jika high[i-1] < low[i+1].
function findFVGs(rows, dir) {
  const out = [];
  for (let i = 1; i < rows.length - 1; i++) {
    const a = rows[i - 1], c = rows[i + 1];
    if (dir > 0 && a.h < c.l) out.push({ kind: 'FVG', dir, lo: a.h, hi: c.l, i, t: rows[i].t });
    if (dir < 0 && a.l > c.h) out.push({ kind: 'FVG', dir, lo: c.h, hi: a.l, i, t: rows[i].t });
  }
  // belum terisi: tidak ada candle sesudahnya yang menembus zona
  return out.filter(z => !rows.slice(z.i + 2).some(r => dir > 0 ? r.l <= z.lo : r.h >= z.hi));
}

// Breaker: OB yang ditembus ke sisi lawan; zona berbalik arah.
function findBreakers(rows, obs) {
  const out = [];
  for (const ob of obs) {
    const after = rows.slice(ob.i + 1);
    const broke = after.find(r => ob.dir > 0 ? r.c < ob.lo : r.c > ob.hi);
    if (broke) out.push({ kind: 'BREAKER', dir: -ob.dir, lo: ob.lo, hi: ob.hi, i: ob.i, t: ob.t });
  }
  return out;
}

// Sweep: wick menembus swing lalu close kembali ke dalam. dir sweep: 1 = sweep SSL (BUY), -1 = sweep BSL (SELL).
function findSweep(rows, sw, lookback = 30) {
  const n = rows.length, from = Math.max(0, n - lookback);
  for (let i = n - 1; i >= from; i--) {
    const c = rows[i];
    for (const s of sw.sl) if (s.i < i - 1 && c.l < s.p && c.c > s.p) return { dir: 1, level: s.p, i, t: c.t };
    for (const s of sw.sh) if (s.i < i - 1 && c.h > s.p && c.c < s.p) return { dir: -1, level: s.p, i, t: c.t };
  }
  return null;
}

function psychTp1(entry, sl, dir, sym) {
  const risk = Math.abs(entry - sl);
  const ideal = entry + dir * risk;
  const step = ICT_CFG.psychStep[sym];
  if (!step) return ideal;
  const near = Math.round(ideal / step) * step;
  return Math.abs(near - ideal) <= ICT_CFG.psychTolRatio * risk ? near : ideal;
}

// Rencana entry dari M15 (POI) + M5 (eksekusi). Mengembalikan null bila belum ada setup.
function planBot({ m15, m5, price, sym = 'XAUUSD', tNow }) {
  const atr5 = atrOf(m5, ICT_CFG.atrPeriod);
  if (!(atr5 > 0) || !(price > 0)) return { status: 'none', reason: 'data belum cukup' };
  const s15 = structure(m15);
  const dir = s15.trend;
  if (dir === 0) return { status: 'none', reason: 'tren M15 belum jelas' };
  const s5 = structure(m5);
  const last5 = s5.lastEvent;
  // Mode dinamis: struktur M5 melawan tren M15 -> pakai arah M5 (reversal), POI dicari di arah baru
  const mode = last5 && last5.dir !== dir ? 'reversal' : 'continuation';
  const pdir = mode === 'reversal' ? last5.dir : dir;

  // Kandidat POI dari M15 searah pdir: OB > breaker > FVG
  const obs = findOBs(m15, pdir);
  const brk = findBreakers(m15, obs);
  const fvg = findFVGs(m15, pdir);
  const cands = [...obs.map(z => ({ ...z, prio: 0 })), ...brk.map(z => ({ ...z, prio: 1 })), ...fvg.map(z => ({ ...z, prio: 2 }))]
    .filter(z => z.dir === pdir)
    .filter(z => (pdir > 0 ? z.hi < price : z.lo > price));   // sisi pullback
  if (!cands.length) return { status: 'none', reason: 'tidak ada POI M15 yang valid', mode };
  cands.sort((a, b) => a.prio - b.prio || Math.abs(price - (a.lo + a.hi) / 2) - Math.abs(price - (b.lo + b.hi) / 2));
  const poi = cands[0];

  const entry = pdir > 0 ? poi.hi - ICT_CFG.entryFrac * (poi.hi - poi.lo) : poi.lo + ICT_CFG.entryFrac * (poi.hi - poi.lo);
  const sl = pdir > 0 ? poi.lo - ICT_CFG.slBufferAtr * atr5 : poi.hi + ICT_CFG.slBufferAtr * atr5;
  const risk = Math.abs(entry - sl);
  if (!(risk > 0)) return { status: 'none', reason: 'risiko nol' };
  const tp1 = psychTp1(entry, sl, pdir, sym);
  const nextSw = pdir > 0
    ? s5.swings.sh.filter(s => s.p > entry + risk).sort((a, b) => a.p - b.p)[0]
    : s5.swings.sl.filter(s => s.p < entry - risk).sort((a, b) => b.p - a.p)[0];
  const tp2 = nextSw ? nextSw.p : entry + pdir * 2 * risk;
  const tp3 = pdir * (entry + pdir * 3 * risk) > pdir * tp2 ? entry + pdir * 3 * risk : tp2 + pdir * risk; // TP3: 1:3 atau lebih jauh dari TP2

  return {
    status: 'limit', mode, dir: pdir === 1 ? 'BUY' : 'SELL',
    poi: { kind: poi.kind, lo: poi.lo, hi: poi.hi, t: poi.t },
    entry, sl, tp1, tp2, tp3,
    killzone: tNow ? inKillzone(tNow) : false,
    placedAt: m5[m5.length - 1].t,
  };
}

// Pembaruan limit yang sudah terpasang: kedaluwarsa atau batal jika struktur M5 berbalik.
function reviewLimit(plan, m5New, m5Closed) {
  const n = m5New.length;
  if (n >= ICT_CFG.limitTtlCandles) return { action: 'cancel', reason: 'kedaluwarsa (12 candle M5)' };
  const last = structure(m5Closed).lastEvent;
  if (last && last.dir !== (plan.dir === 'BUY' ? 1 : -1) && last.t > plan.placedAt) {
    return { action: 'cancel', reason: 'struktur M5 berbalik sebelum limit terisi' };
  }
  return { action: 'keep' };
}

__exp.ICT_CFG = ICT_CFG;
__exp.atrOf = atrOf;
__exp.isDisplacement = isDisplacement;
__exp.inKillzone = inKillzone;
__exp.structure = structure;
__exp.findOBs = findOBs;
__exp.findFVGs = findFVGs;
__exp.findBreakers = findBreakers;
__exp.findSweep = findSweep;
__exp.psychTp1 = psychTp1;
__exp.planBot = planBot;
__exp.reviewLimit = reviewLimit;
return __exp;
})();
__m['lib/bot_3candle.js'] = (() => {
const __exp = {};
// lib/bot_3candle.js — BOT SCALPER POLA THREE CANDLE (menggantikan gaya EA / SMC)
//   SELL : Hijau -> Merah -> Merah  (3 candle tertutup berurutan)
//   BUY  : Merah -> Hijau -> Hijau
//   Entry: MARKET di close candle ke-3 (candle tertutup terakhir).
//   SL   : ekstrem terjauh dari 3 candle pola + buffer ATR.
//          Jika jarak SL alami melebihi maxSlPips, sinyal DITOLAK (SL tidak dipaksa).
//          Jika lebih kecil dari minSlPips, SL dilebarkan ke minSlPips.
//   TP   : single TP = rr x jarak SL.
//   Filter: ATR minimal, body candle minimal (buang doji), jam sesi (UTC), cooldown per candle.
//   Fungsi murni: hasil sama untuk input sama.
// Kontrak output sama dengan runBotSma lama (dipakai generate.js -> runBot).

const CFG = {
  tf: 'm5',                  // timeframe pola: 'm1' | 'm5' | 'm15'
  rr: 1.5,                   // single TP = 1.5 x jarak SL
  slBufferAtr: 0.1,          // buffer SL di luar ekstrem pola, dalam ATR
  minSlPips: 20,
  maxSlPips: 30,
  minAtrPips: 12,            // ATR di bawah ini dianggap sepi
  minBodyAtr: 0.15,          // body tiap candle minimal 15% ATR (doji ditolak)
  atrPeriod: 14,
  sessionFilter: true,
  sessionUtc: { start: 6, end: 21 },
  cooldownMs: 5 * 60e3,      // cooldown dihitung terhadap candleT sinyal sebelumnya
  minBars: 40,
};

const LABEL = { G: 'Hijau', R: 'Merah', D: 'Doji' };
const colorOf = b => (b.c > b.o ? 'G' : b.c < b.o ? 'R' : 'D');

function atr(bars, period = CFG.atrPeriod) {
  if (!bars || bars.length < period + 1) return 0;
  const tr = i => Math.max(bars[i].h - bars[i].l, Math.abs(bars[i].h - bars[i - 1].c), Math.abs(bars[i].l - bars[i - 1].c));
  let a = 0;
  for (let i = 1; i <= period; i++) a += tr(i);
  a /= period;
  for (let i = period + 1; i < bars.length; i++) a = (a * (period - 1) + tr(i)) / period;
  return a;
}

function runBotSma(bars, { price, dec = 2, pip = 0.1, symbol = 'XAUUSD', prevCandleT = null } = {}) {
  const R = v => Number(Number(v).toFixed(dec));
  const series = (bars && bars[CFG.tf]) || [];
  const checks = [];
  const standby = (reason, extra = {}) => ({
    ok: false, reason, dirTxt: '-', trigger: null,
    bias: extra.bias || 'NETRAL', trendTxt: extra.trendTxt || '-', structTxt: extra.structTxt || '-',
    checklist: checks.slice(-12), candleT: null,
  });

  if (series.length < CFG.minBars) {
    return standby(`Data belum cukup (${CFG.tf.toUpperCase()} ${series.length}/${CFG.minBars}).`);
  }

  // Waktu referensi = candle tertutup terakhir (deterministik, bukan jam server)
  const n = series.length - 1;
  const candleT = series[n].t;

  // 1) Sesi
  if (CFG.sessionFilter) {
    const h = new Date(candleT).getUTCHours();
    if (h < CFG.sessionUtc.start || h >= CFG.sessionUtc.end) {
      checks.push(`BELUM: di luar jam sesi (${CFG.sessionUtc.start}:00–${CFG.sessionUtc.end}:00 UTC).`);
      return standby('Di luar jam sesi bot.');
    }
    checks.push('OK: jam sesi aktif.');
  }

  // 2) Volatilitas
  const a = atr(series);
  if (!(a > 0)) return standby('ATR belum bisa dihitung.');
  const atrPips = a / pip;
  if (atrPips < CFG.minAtrPips) {
    checks.push(`BELUM: market sepi, ATR ${R(atrPips)} pip (minimal ${CFG.minAtrPips}).`);
    return standby('Market terlalu sepi untuk scalping.');
  }
  checks.push(`OK: ATR ${R(atrPips)} pip.`);

  // 3) Pola three candle
  const trio = [series[n - 2], series[n - 1], series[n]];
  const pat = trio.map(colorOf).join('');
  const patTxt = trio.map(c => LABEL[colorOf(c)]).join(' → ');
  const structTxt = `Pola ${patTxt}`;
  const trendTxt = `${CFG.tf.toUpperCase()} three candle`;

  let dir = 0;
  if (pat === 'GRR') dir = -1;        // Hijau -> Merah -> Merah = SELL
  else if (pat === 'RGG') dir = 1;    // Merah -> Hijau -> Hijau = BUY

  if (!dir) {
    checks.push(`BELUM: pola ${patTxt} belum cocok (SELL: Hijau-Merah-Merah, BUY: Merah-Hijau-Hijau).`);
    return standby('Pola three candle belum terbentuk.', { trendTxt, structTxt });
  }
  const bias = dir === 1 ? 'bullish' : 'bearish';
  checks.push(`OK: pola ${patTxt} → ${dir === 1 ? 'BUY' : 'SELL'}.`);

  // 4) Body tiap candle harus cukup besar (buang doji / candle lemah)
  const minBody = CFG.minBodyAtr * a;
  const smallBody = trio.some(c => Math.abs(c.c - c.o) < minBody);
  if (smallBody) {
    checks.push('BELUM: ada body candle pola yang terlalu kecil.');
    return standby('Body candle pola terlalu kecil.', { bias, trendTxt, structTxt });
  }
  checks.push('OK: body tiap candle cukup.');

  // 5) Cooldown (berdasarkan candle, bukan jam dinding)
  if (prevCandleT && candleT - prevCandleT < CFG.cooldownMs) {
    const sisa = Math.ceil((CFG.cooldownMs - (candleT - prevCandleT)) / 1000);
    checks.push(`BELUM: cooldown ${sisa} detik.`);
    return standby('Cooldown setelah sinyal terakhir.', { bias, trendTxt, structTxt });
  }

  // 6) SL dari ekstrem pola + buffer, lalu cek batas
  const entry = R(series[n].c);
  const buffer = CFG.slBufferAtr * a;
  const extreme = dir === 1
    ? Math.min(...trio.map(c => c.l)) - buffer     // BUY: di bawah low terendah pola
    : Math.max(...trio.map(c => c.h)) + buffer;    // SELL: di atas high tertinggi pola
  let slDist = Math.abs(entry - extreme);
  const naturalPips = slDist / pip;

  if (naturalPips > CFG.maxSlPips) {
    checks.push(`BELUM: SL alami ${R(naturalPips)} pip melebihi batas ${CFG.maxSlPips} pip, sinyal ditolak.`);
    return standby('Risiko pola terlalu besar.', { bias, trendTxt, structTxt });
  }
  if (naturalPips < CFG.minSlPips) slDist = CFG.minSlPips * pip;   // dilebarkan ke minimum

  const sl = R(entry - dir * slDist);
  const tp = R(entry + dir * slDist * CFG.rr);
  const tps = [tp, tp, tp];
  const slPips = slDist / pip;
  const rr = Math.abs(tp - entry) / slDist;
  checks.push(`OK: SL ${R(slPips)} pip, TP ${R(slPips * CFG.rr)} pip, RR 1:${R(rr)}.`);

  const dirTxt = dir === 1 ? 'BUY' : 'SELL';
  const trigger = `Bot Three Candle · ${dirTxt} · ${patTxt} · MARKET`;

  return {
    ok: true, dir, dirTxt, role: 'three_candle', tier: 'THREE_CANDLE', bias, trigger,
    checklist: checks.slice(-12), trendTxt, structTxt,
    entry, sl, tps, rr: R(rr), tpMode: 'THREE_CANDLE_RR', orderType: 'MARKET', confidence: 'MEDIUM',
    setup: `Bot Three Candle · ${dirTxt} · ${pat}`, reason: null,
    candleT,
  };
}

__exp.CFG = CFG;
__exp.runBotSma = runBotSma;
return __exp;
})();
__m['lib/session.js'] = (() => {
const __exp = {};
// lib/session.js — Session & Liquidity Engine (DST-aware)
const HOUR = 3600e3;

function nthSundayUTC(y, m, n) {
  const first = new Date(Date.UTC(y, m, 1));
  const firstSun = 1 + ((7 - first.getUTCDay()) % 7);
  return firstSun + (n - 1) * 7;
}
function lastSundayUTC(y, m) {
  const last = new Date(Date.UTC(y, m + 1, 0));
  return last.getUTCDate() - last.getUTCDay();
}
function isUsDst(ms) {
  const y = new Date(ms).getUTCFullYear();
  const start = Date.UTC(y, 2, nthSundayUTC(y, 2, 2), 7);
  const end = Date.UTC(y, 10, nthSundayUTC(y, 10, 1), 6);
  return ms >= start && ms < end;
}

const BUCKETS = [
  { key: 'ASIA',         from: 19, to: 26, liq: 0.6, wib: '07:00-14:00', id: 'Sesi Asia — likuiditas tipis, range sempit, rawan BOS palsu.', en: 'Asia — thin liquidity, tight range, false BOS risk.', mode: 'RANGE' },
  { key: 'LONDON_KZ',    from: 2,  to: 5,  liq: 1.3, wib: '14:00-17:00', id: 'London killzone — sweep Asian range, gerak real dimulai.', en: 'London killzone — Asian range sweep, real move begins.', mode: 'SWEEP' },
  { key: 'LONDON_MID',   from: 5,  to: 7,  liq: 1.0, wib: '17:00-19:00', id: 'London mid — continuation trend.', en: 'London mid — trend continuation.', mode: 'TREND' },
  { key: 'NY_AM_KZ',     from: 7,  to: 10, liq: 1.5, wib: '19:00-22:00', id: 'NY AM killzone — overlap London/NY, likuiditas puncak.', en: 'NY AM killzone — London/NY overlap, peak liquidity.', mode: 'TREND' },
  { key: 'LONDON_CLOSE', from: 10, to: 12, liq: 1.1, wib: '22:00-00:00', id: 'London close — window reversal / profit taking.', en: 'London close — reversal / profit taking window.', mode: 'REVERSAL' },
  { key: 'NY_PM',        from: 12, to: 16, liq: 0.8, wib: '00:00-04:00', id: 'NY PM — momentum melemah, drift.', en: 'NY PM — fading momentum, drift.', mode: 'DRIFT' },
  { key: 'DEAD',         from: 16, to: 19, liq: 0.3, wib: '04:00-07:00', id: 'Dead zone / rollover — spread melebar, hindari entry tipis.', en: 'Dead zone / rollover — wide spread, avoid tight entries.', mode: 'AVOID' },
];

function sessionOf(ms, symbol = 'XAUUSD') {
  const d = new Date(ms);
  const us = isUsDst(ms);
  const nyOff = us ? -4 : -5;
  const ny = new Date(ms + nyOff * HOUR);
  let h = ny.getUTCHours() + ny.getUTCMinutes() / 60;
  const hAdj = h < 2 ? h + 24 : h;

  let b = BUCKETS.find(x => hAdj >= x.from && hAdj < x.to) || BUCKETS.find(x => h >= x.from && h < x.to) || BUCKETS[6];

  const dowUtc = d.getUTCDay();
  const isBtc = ['BTCUSD', 'ETHUSD', 'SOLUSD', 'XRPUSD', 'BNBUSD'].includes(String(symbol).toUpperCase());
  const weekend = isBtc && (dowUtc === 6 || dowUtc === 0);

  let liq = b.liq;
  let note = b.id, noteEn = b.en, mode = b.mode;
  if (weekend) { liq = Math.min(liq, 0.4); mode = 'AVOID'; note = 'BTC weekend — likuiditas tipis, rawan fakeout.'; noteEn = 'BTC weekend — thin liquidity, fakeout risk.'; }

  const endH = b.to % 24;
  const next = new Date(ny); next.setUTCMinutes(0, 0, 0); next.setUTCHours(endH);
  let nextMs = next.getTime() - nyOff * HOUR;
  if (nextMs <= ms) nextMs += 24 * HOUR;

  return {
    key: b.key, liq, mode, weekend, note, noteEn,
    nyHour: Number(h.toFixed(2)), utcHour: d.getUTCHours(),
    wib: b.wib, usDst: us,
    nextBoundaryMs: nextMs,
    minsToBoundary: Math.round((nextMs - ms) / 60000),
  };
}

function asianRange(rows, symbol = 'XAUUSD') {
  if (!Array.isArray(rows) || rows.length < 8) return null;
  const tagged = rows.map(c => ({ c, s: sessionOf(c.t < 1e12 ? c.t * 1000 : c.t, symbol) }));
  const asia = tagged.filter(x => x.s.key === 'ASIA');
  if (asia.length < 6) return null;
  let block = [asia[asia.length - 1]];
  for (let i = asia.length - 2; i >= 0; i--) {
    const gap = (block[0].c.t - asia[i].c.t);
    if (gap > 40 * 60000) break;
    block.unshift(asia[i]);
  }
  if (block.length < 6) return null;
  const hi = Math.max(...block.map(x => x.c.h));
  const lo = Math.min(...block.map(x => x.c.l));
  if (!(hi > lo)) return null;
  return { hi, lo, h: hi - lo, bars: block.length };
}

function asianSweep(rows, range, ctx) {
  if (!range || !Array.isArray(rows) || rows.length < 4) return null;
  const last = rows.slice(-6);
  for (let i = last.length - 1; i >= 0; i--) {
    const c = last[i];
    if (c.l < range.lo && c.c > range.lo) return { dir: 1, extreme: c.l, swept: 'low', id: 'Sweep low Asian range lalu reclaim — judas swing bullish.', en: 'Asian range low swept then reclaimed — bullish judas swing.' };
    if (c.h > range.hi && c.c < range.hi) return { dir: -1, extreme: c.h, swept: 'high', id: 'Sweep high Asian range lalu reclaim — judas swing bearish.', en: 'Asian range high swept then reclaimed — bearish judas swing.' };
  }
  return null;
}

function sessionScore(sess, setupMode) {
  let s;
  if (sess.mode === 'AVOID') s = 2;
  else if (sess.key === 'NY_AM_KZ') s = 15;
  else if (sess.key === 'LONDON_KZ') s = 13;
  else if (sess.key === 'LONDON_MID') s = 11;
  else if (sess.key === 'LONDON_CLOSE') s = 9;
  else if (sess.key === 'NY_PM') s = 7;
  else s = 5;
  if (sess.key === 'ASIA' && setupMode === 'RANGE') s = 10;
  if (sess.key === 'LONDON_KZ' && setupMode === 'SWEEP') s = 15;
  return s;
}

function volatilityRegime(atrNow, atrBase, sess) {
  const ratio = atrBase > 0 ? atrNow / atrBase : 1;
  if (ratio >= 3) return { regime: 'SPIKE', ratio, penalty: 15, id: 'Lonjakan volatilitas ' + ratio.toFixed(1) + 'x — kemungkinan news/impulse. Risk 0.25x.', en: 'Volatility spike — possible news/impulse.' };
  if (ratio <= 0.45) return { regime: 'COMPRESSION', ratio, penalty: 0, id: 'Kompresi ATR ' + ratio.toFixed(2) + 'x — potensi ekspansi.', en: 'ATR compression — expansion potential.' };
  return { regime: 'NORMAL', ratio, penalty: 0, id: 'Volatilitas normal untuk sesi ' + sess.key + '.', en: 'Normal volatility for session.' };
}

__exp.sessionOf = sessionOf;
__exp.asianRange = asianRange;
__exp.asianSweep = asianSweep;
__exp.sessionScore = sessionScore;
__exp.volatilityRegime = volatilityRegime;
return __exp;
})();
__m['lib/liquidity.js'] = (() => {
const __exp = {};
// lib/liquidity.js — Liquidity Pool Engine
function atrOf(rows, n = 14) {
  if (!Array.isArray(rows) || rows.length < n + 1) return 0;
  const tr = i => Math.max(rows[i].h - rows[i].l, Math.abs(rows[i].h - rows[i-1].c), Math.abs(rows[i].l - rows[i-1].c));
  let a = 0; for (let i = 1; i <= n; i++) a += tr(i); a /= n;
  for (let i = n + 1; i < rows.length; i++) a = (a * (n - 1) + tr(i)) / n;
  return a;
}

function swings(rows) {
  const hs = [], ls = [];
  for (let i = 2; i < rows.length - 2; i++) {
    let ih = true, il = true;
    for (let j = i - 2; j <= i + 2; j++) { if (j === i) continue; if (rows[j].h >= rows[i].h) ih = false; if (rows[j].l <= rows[i].l) il = false; }
    if (ih) hs.push({ i, p: rows[i].h });
    if (il) ls.push({ i, p: rows[i].l });
  }
  return { hs, ls };
}

function poolState(price, side, formedIdx, rows) {
  for (let i = formedIdx + 3; i < rows.length; i++) {
    if (side === 'BSL' && rows[i].h > price) return 'SPENT';
    if (side === 'SSL' && rows[i].l < price) return 'SPENT';
  }
  return 'VIRGIN';
}

function findPools(rows, ctx, d1rows) {
  if (!Array.isArray(rows) || rows.length < 20) return [];
  const a = rows.slice(-90);
  const at = atrOf(a) || ctx.pip * 10;
  const tol = 0.15 * at;
  const { hs, ls } = swings(a);
  const out = [];

  const push = (price, side, type, strength, idx) => {
    const state = poolState(price, side, idx, a);
    const distPip = ((price - ctx.price) * (side === 'BSL' ? 1 : -1)) / ctx.pip;
    out.push({ price, side, type, strength, state, distPip, ahead: distPip > 0 });
  };

  const cluster = (arr, side) => {
    const used = new Set();
    for (let i = 0; i < arr.length; i++) {
      if (used.has(i)) continue;
      const grp = [arr[i]];
      for (let j = i + 1; j < arr.length; j++) if (!used.has(j) && Math.abs(arr[j].p - arr[i].p) <= tol) { grp.push(arr[j]); used.add(j); }
      const last = grp[grp.length - 1];
      if (grp.length >= 2) push(last.p, side, side === 'BSL' ? 'EQH' : 'EQL', 5, last.i);
      else push(last.p, side, 'SWING', 3, last.i);
      used.add(i);
    }
  };
  cluster(hs, 'BSL'); cluster(ls, 'SSL');

  if (Array.isArray(d1rows) && d1rows.length >= 2) {
    const prev = d1rows[d1rows.length - 2];
    push(prev.h, 'BSL', 'PDH', 5, a.length - 1);
    push(prev.l, 'SSL', 'PDL', 5, a.length - 1);
  }

  const step = ctx.symbol === 'BTCUSD' ? 1000 : 10;
  const base = Math.round(ctx.price / step) * step;
  for (const k of [-2, -1, 1, 2]) {
    const p = base + k * step;
    push(p, p > ctx.price ? 'BSL' : 'SSL', 'ROUND', 2, a.length - 1);
  }

  const uniq = [];
  for (const p of out.sort((x, y) => y.strength - x.strength)) {
    if (uniq.some(u => Math.abs(u.price - p.price) <= tol && u.side === p.side)) continue;
    uniq.push(p);
  }
  return uniq;
}

function sweepVsBreak(level, side, rows, ctx) {
  if (!Array.isArray(rows) || rows.length < 4) return { verdict: 'NONE' };
  const at = atrOf(rows) || ctx.pip * 10;
  const n = rows.slice(-4);
  for (let i = n.length - 1; i >= 1; i--) {
    const c = n[i], rng = c.h - c.l || ctx.pip;
    const body = Math.abs(c.c - c.o);
    const beyond = side === 'BSL' ? c.h > level : c.l < level;
    if (!beyond) continue;
    const closedOut = side === 'BSL' ? c.c > level : c.c < level;
    const wickRatio = side === 'BSL' ? (c.h - Math.max(c.c, c.o)) / rng : (Math.min(c.c, c.o) - c.l) / rng;

    if (!closedOut && wickRatio > 0.5) {
      return { verdict: 'SWEEP', dir: side === 'BSL' ? -1 : 1, extreme: side === 'BSL' ? c.h : c.l,
               id: 'Sweep ' + side + ' lalu reclaim — stop hunt, potensi balik.', en: 'Sweep then reclaim — stop hunt.' };
    }
    if (closedOut && body >= 1.2 * at) {
      const held = n.slice(i + 1).every(x => side === 'BSL' ? x.c > level : x.c < level);
      if (held) return { verdict: 'BREAK', dir: side === 'BSL' ? 1 : -1, extreme: side === 'BSL' ? c.h : c.l,
                         id: 'Break displacement + hold — breakout asli, lanjut arah.', en: 'Displacement break held — real breakout.' };
      return { verdict: 'AMBIGUOUS', dir: 0, id: 'Close di luar tapi belum hold 2 candle — tunggu konfirmasi.', en: 'Closed beyond but not held — wait.' };
    }
  }
  return { verdict: 'NONE' };
}

function doubleSweep(pools, rows, ctx) {
  const bsl = pools.filter(p => p.side === 'BSL').sort((a,b)=>a.distPip-b.distPip)[0];
  const ssl = pools.filter(p => p.side === 'SSL').sort((a,b)=>a.distPip-b.distPip)[0];
  if (!bsl || !ssl) return false;
  const n = rows.slice(-3);
  const up = n.some(c => c.h > bsl.price), dn = n.some(c => c.l < ssl.price);
  return up && dn;
}

function nearestDraw(pools, dir, ctx) {
  const want = dir === 1 ? 'BSL' : 'SSL';
  const c = pools.filter(p => p.side === want && p.state === 'VIRGIN' && p.ahead)
                 .sort((a, b) => a.distPip - b.distPip);
  return c[0] || null;
}

function slBeyondPool(pools, dir, entry, ctx, atrv) {
  const want = dir === 1 ? 'SSL' : 'BSL';
  const behind = pools.filter(p => p.side === want && ((p.price - entry) * dir < 0))
                      .sort((a, b) => Math.abs(a.price - entry) - Math.abs(b.price - entry));
  const buf = 0.2 * atrv;
  if (!behind.length) return null;
  return { level: behind[0].price - dir * buf, pool: behind[0] };
}

__exp.findPools = findPools;
__exp.sweepVsBreak = sweepVsBreak;
__exp.doubleSweep = doubleSweep;
__exp.nearestDraw = nearestDraw;
__exp.slBeyondPool = slBeyondPool;
return __exp;
})();
__m['lib/framework-manual.js'] = (() => {
const __exp = {};
// lib/framework-manual.js — Single Source of Truth: TF_ROLE, Kalibrasi Pair, & Market Structure Bias Resolver
const TF_ROLE = {
  Scalping: { htf: 'm15', mtf: 'm5',  ltf: 'm5', exec: null },
  Intraday: { htf: 'h4',  mtf: 'm15', ltf: 'm5', exec: null },
  Swing:    { htf: 'd1',  mtf: 'h1',  ltf: 'm30', exec: null },
};

const PROX = { Scalping: 55, Intraday: 95, Swing: 220 };

const lab = tf => String(tf || '').toUpperCase();
const sideOf = dir => (dir === 1 ? 'demand' : 'supply');
const oppOf = dir => (dir === 1 ? 'supply' : 'demand');
const isGoldSym = s => s === 'XAUUSD' || s === 'XAUUSDX';

// Kalibrasi SL, buffer sweep, lebar zona minimal, dan jarak entry per pair & gaya trading
function pairSpec(symbol, price, pip, style = 'Scalping') {
  const sym = String(symbol || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const st = /swing/i.test(style) ? 'Swing' : /intra/i.test(style) ? 'Intraday' : 'Scalping';
  const p = Number(price) > 0 ? Number(price) : 1;
  const unit = Number(pip) > 0 ? Number(pip) : 0.1;

  if (isGoldSym(sym)) {
    const map = {
      Scalping: { slMinPips: 28, slMaxPips: 65,  sweepBufferPips: 8,  minZonePips: 12, proxPips: 55,  nowThresholdPips: 10 },
      Intraday: { slMinPips: 50, slMaxPips: 145, sweepBufferPips: 15, minZonePips: 22, proxPips: 95,  nowThresholdPips: 18 },
      Swing:    { slMinPips: 100, slMaxPips: 320, sweepBufferPips: 25, minZonePips: 35, proxPips: 220, nowThresholdPips: 35 },
    };
    const c = map[st];
    return {
      ...c,
      slMin: c.slMinPips * unit,
      slMax: c.slMaxPips * unit,
      sweepBuffer: c.sweepBufferPips * unit,
      minZone: c.minZonePips * unit,
      prox: c.proxPips * unit,
      nowThreshold: c.nowThresholdPips * unit,
    };
  }

  // Skala persentase adaptif untuk Forex, Silver, Crypto, dan Indeks
  const pctMap = {
    Scalping: { minPct: 0.00055, maxPct: 0.0016, bufPct: 0.00018, zonePct: 0.00025, proxPct: 0.0015, nowPct: 0.00028, floorSl: 7,  floorProx: 18 },
    Intraday: { minPct: 0.00130, maxPct: 0.0038, bufPct: 0.00035, zonePct: 0.00055, proxPct: 0.0035, nowPct: 0.00055, floorSl: 15, floorProx: 35 },
    Swing:    { minPct: 0.00320, maxPct: 0.0085, bufPct: 0.00075, zonePct: 0.00110, proxPct: 0.0080, nowPct: 0.00110, floorSl: 32, floorProx: 80 },
  };
  const cfg = pctMap[st];
  const toPips = (pct, floor) => Math.max(floor, Math.round(((p * pct) / unit) * 10) / 10);

  const slMinPips = toPips(cfg.minPct, cfg.floorSl);
  const slMaxPips = Math.max(slMinPips * 2.2, toPips(cfg.maxPct, cfg.floorSl * 2.4));
  const sweepBufferPips = toPips(cfg.bufPct, 2);
  const minZonePips = toPips(cfg.zonePct, 3);
  const proxPips = toPips(cfg.proxPct, cfg.floorProx);
  const nowThresholdPips = toPips(cfg.nowPct, 3);

  return {
    slMinPips,
    slMaxPips,
    sweepBufferPips,
    minZonePips,
    proxPips,
    nowThresholdPips,
    slMin: slMinPips * unit,
    slMax: slMaxPips * unit,
    sweepBuffer: sweepBufferPips * unit,
    minZone: minZonePips * unit,
    prox: proxPips * unit,
    nowThreshold: nowThresholdPips * unit,
  };
}

function zoneDist(ctx, z, dir) {
  if (ctx.price >= z.lo && ctx.price <= z.hi) return 0;
  const edge = dir === 1 ? z.hi : z.lo;
  return ((ctx.price - edge) * dir) / ctx.pip;
}

function nearestWall(ctx, dir, zones, htfTf, mtfTf) {
  const want = oppOf(dir);
  const H = lab(htfTf), M = lab(mtfTf);
  let best = null;
  for (const z of zones) {
    if (z.side !== want) continue;
    const tf = lab(z.tf);
    if (tf !== H && tf !== M) continue;
    const edge = dir === 1 ? z.lo : z.hi;
    const distPip = ((edge - ctx.price) * dir) / ctx.pip;
    if (distPip <= 0) continue;
    if (!best || distPip < best.distPip) best = { zone: z, edge, distPip };
  }
  return best;
}

function resolveBias({ ht, it, lt, zones, ctx, style, atrM15, slPips, allowCounter = true }) {
  const role = TF_ROLE[style] || TF_ROLE.Scalping;
  const spec = pairSpec(ctx.symbol, ctx.price, ctx.pip, style);
  const prox = spec.proxPips;
  const clearNeed = Math.max((2.5 * atrM15) / ctx.pip, 1.15 * slPips);

  // Struktur aktif: jika MTF (it) punya displacement fresh berlawanan HTF, MTF memimpin fase pullback/shift
  const mtfLeading = it.dir !== 0 && it.fresh && it.displaced;
  const structDir = mtfLeading ? it.dir : (ht.dir || it.dir || lt.dir || 1);

  const ltfDir = lt.dir;
  const ltfConfirmed = !!lt.fresh && !!lt.displaced && ltfDir !== 0;
  const L = lab(role.ltf);
  const nearLtf = zones
    .filter(z => lab(z.tf) === L && z.side === sideOf(ltfDir))
    .map(z => ({ z, d: zoneDist(ctx, z, ltfDir) }))
    .filter(x => x.d >= 0 && x.d <= prox)
    .sort((a, b) => a.d - b.d)[0] || null;

  const wallLtf = nearestWall(ctx, ltfDir, zones, role.htf, role.mtf);
  const runwayOk = !wallLtf || wallLtf.distPip >= clearNeed;

  // 1. LTF searah struktur dominan
  if (ltfDir !== 0 && ltfDir === structDir) {
    return {
      dir: structDir,
      mode: mtfLeading && it.dir !== ht.dir ? 'MTF_SHIFT' : 'HTF_LEAD',
      ltfRole: 'TRIGGER',
      penalty: 0,
      forcedLow: false,
      zone: nearLtf ? nearLtf.z : null,
      wall: wallLtf,
      clearNeed,
    };
  }

  // 2. Anti-Falling-Knife Guard: Counter-trend hanya diizinkan bila LTF terkonfirmasi displacement + zona fresh + runway cukup
  if (allowCounter && ltfConfirmed && nearLtf && runwayOk) {
    const mtfAgrees = it.dir === ltfDir;
    return {
      dir: ltfDir,
      mode: 'LTF_COUNTER',
      ltfRole: 'LEAD',
      penalty: mtfAgrees ? 8 : 18,
      forcedLow: !mtfAgrees,
      mtfAgrees,
      zone: nearLtf.z,
      zoneDistPip: nearLtf.d,
      wall: wallLtf,
      clearNeed,
    };
  }

  // 3. Default aman: ikuti struktur dominan (tidak menangkap pisau jatuh)
  return {
    dir: structDir,
    mode: mtfLeading && it.dir !== ht.dir ? 'MTF_SHIFT' : 'HTF_LEAD',
    ltfRole: 'PULLBACK_SYNC',
    penalty: 0,
    forcedLow: false,
    zone: null,
    wall: nearestWall(ctx, structDir, zones, role.htf, role.mtf),
    clearNeed,
  };
}

function counterGuard(bias, slPips) {
  if (bias.mode !== 'LTF_COUNTER') return { ok: true };
  if (!bias.wall) return { ok: true };
  if (bias.wall.distPip < slPips) {
    return { ok: false, reason: 'Runway ' + Math.round(bias.wall.distPip) + ' pip < 1R (' + slPips + ' pip) — R:R tidak layak, kembali ke struktur dominan.' };
  }
  return { ok: true };
}

function capTPs({ tps, entry, dir, wall, ctx, mode }) {
  if (!wall) return { tps, capped: false };
  const limit = wall.edge - dir * 2 * ctx.pip;
  const runway = (limit - entry) * dir;
  if (runway <= 2 * ctx.pip) return { tps, capped: false, blocked: true };

  const raw = tps.map(t => (((t - entry) * dir > runway) ? limit : t));
  const tp1Clamped = (raw[0] - entry) * dir >= runway - ctx.pip;

  if (tp1Clamped && mode === 'LTF_COUNTER') {
    const fr = [0.4, 0.6, 0.8, 0.95, 1.0];
    return {
      tps: fr.map(f => entry + dir * runway * f),
      capped: true,
      redistributed: true,
      runwayPip: ctx.dp(runway / ctx.pip),
    };
  }
  return { tps: raw, capped: raw.some((t, i) => t !== tps[i]), runwayPip: ctx.dp(runway / ctx.pip) };
}

function adjustConviction(base, bias, tps, entry, dir) {
  let c = base - (bias.penalty || 0);
  let wallInPath = false;
  if (bias.wall && Array.isArray(tps) && tps.length) {
    const tp3 = tps[2] != null ? tps[2] : tps[tps.length - 1];
    wallInPath = (bias.wall.edge - entry) * dir <= (tp3 - entry) * dir;
    if (wallInPath) c -= 10;
  }
  if (bias.mode === 'LTF_COUNTER' && bias.forcedLow) c = Math.min(c, 54);
  return { conviction: Math.max(0, Math.min(100, Math.round(c))), wallInPath };
}

function counterExpiry(style) {
  const m = {
    Scalping: { candles: 6, tf: 'M5',  minutes: 30 },
    Intraday: { candles: 6, tf: 'M15', minutes: 90 },
    Swing:    { candles: 6, tf: 'H1',  minutes: 360 },
  };
  const e = m[style] || m.Scalping;
  return {
    ...e,
    id: 'Counter-HTF: auto-cancel ' + e.candles + ' candle ' + e.tf + ' (' + e.minutes + ' menit) atau SL tertembus lebih dulu.',
    en: 'Counter-HTF: auto-cancel ' + e.candles + ' ' + e.tf + ' candles (' + e.minutes + ' min) or SL hit first.',
  };
}

__exp.TF_ROLE = TF_ROLE;
__exp.PROX = PROX;
__exp.pairSpec = pairSpec;
__exp.zoneDist = zoneDist;
__exp.nearestWall = nearestWall;
__exp.resolveBias = resolveBias;
__exp.counterGuard = counterGuard;
__exp.capTPs = capTPs;
__exp.adjustConviction = adjustConviction;
__exp.counterExpiry = counterExpiry;
return __exp;
})();
__m['lib/risk-atr.js'] = (() => {
const __exp = {};
// lib/risk-atr.js — v218
// SL adaptif: ATR × sesi × skala TF + cap gaya + cap sesi (likuiditas tipis = SL lebih ketat).
// - K_TF_SCALE: M1 lebih noisy (k naik), H4/D1 lebih stabil (k turun), m30 disertakan.
// - SESSION_CAP_MULT: sesi tipis (ASIA/DEAD) memperketat cap SL secara proporsional.
// - atrOverflow: bila cap < 1.2×ATR, SL dilebarkan agar tidak berada di dalam noise.
// Dipakai oleh api/generate.js v218 via calcSL({..., tfKey}).

const K_SESSION = {
  NY_AM_KZ: 1.8,
  LONDON_KZ: 1.9,
  LONDON_MID: 2.0,
  LONDON_CLOSE: 2.0,
  NY_PM: 2.2,
  ASIA: 2.6,
  DEAD: 3.0,
};

// Skala k berdasarkan TF tempat ATR diukur (v218: m30 ditambahkan)
const K_TF_SCALE = {
  m1: 1.35,
  m5: 1.0,
  m15: 1.0,
  m30: 0.97,
  h1: 0.95,
  h4: 0.9,
  d1: 0.85,
};

// Pengali cap SL per sesi: likuiditas tipis = cap lebih ketat (proporsional, bukan angka mati)
const SESSION_CAP_MULT = {
  ASIA: 0.6,
  DEAD: 0.5,
  NY_PM: 0.8,
  LONDON_CLOSE: 0.9,
  LONDON_KZ: 1.0,
  LONDON_MID: 1.0,
  NY_AM_KZ: 1.0,
};

function atrSanity(atrNow, atrBase) {
  if (!(atrBase > 0)) return atrNow;
  return Math.max(0.6 * atrBase, Math.min(2.0 * atrBase, atrNow));
}

function calcSL({ entry, dir, ctx, b, sess, atrUse, structLevel, poolLevel, rangeBound, tfKey }) {
  const kBase = K_SESSION[sess.key] || 2.2;
  const tfScale = K_TF_SCALE[tfKey || 'm5'] || 1.0;
  const k = kBase * tfScale;

  const slAtr = k * atrUse;
  const floor = Math.max(0.8 * atrUse, b.min * 0.6);

  // Cap: gaya (b.max) & 3.5×ATR & pengali sesi
  const sessMult = SESSION_CAP_MULT[sess.key] ?? 1.0;
  let cap = Math.min(b.max, 3.5 * atrUse) * sessMult;

  // Guard: SL tidak boleh berada di dalam noise (minimal 1.2×ATR)
  const atrFloor = 1.2 * atrUse;
  let atrOverflow = false;
  if (cap < atrFloor) {
    cap = Math.min(atrFloor, b.max * 2);
    atrOverflow = true;
  }

  // Kebutuhan struktural: swing / kolam likuiditas / batas range + buffer
  const buf = (sess.liq >= 1.0 ? 0.15 : 0.25) * atrUse;
  const cands = [];
  const push = lvl => { if (Number.isFinite(lvl)) cands.push(Math.abs(entry - lvl) + buf); };
  push(structLevel); push(poolLevel); push(rangeBound);
  let structNeed = cands.length ? Math.max(...cands) : 0;

  // Bila invalidasi struktur jauh di luar skala cap → abaikan struktur, pakai ATR
  let structMismatch = false;
  if (structNeed > cap * 1.3) { structMismatch = true; structNeed = 0; }

  let need = Math.max(structNeed, slAtr, floor);
  let capped = false;
  if (need > cap) { need = cap; capped = true; }

  const src = structMismatch
    ? 'ATR (struktur di luar skala)'
    : (structNeed > slAtr ? 'struktur dominan' : 'ATR dominan');

  return {
    sl: entry - dir * need,
    need,
    capped,
    k,
    structMismatch,
    atrOverflow,
    riskPips: ctx.dp(need / ctx.pip),
    diag: 'k=' + k.toFixed(2) + ' (' + kBase + 'x' + tfScale + ') × ATR ' + ctx.dp(atrUse / ctx.pip)
      + ' = ' + ctx.dp(slAtr / ctx.pip)
      + ' pip | floor ' + ctx.dp(floor / ctx.pip)
      + ' | cap ' + ctx.dp(cap / ctx.pip) + ' (sesi x' + sessMult + ')'
      + ' | acuan ' + src
      + (capped ? ' | dicap' : '')
      + (atrOverflow ? ' | ATR overflow' : ''),
  };
}

function rrCheck(need, drawDistPrice) {
  if (!(drawDistPrice > 0) || !(need > 0)) return { ok: true, rr: null, penalty: 0 };
  const rr = drawDistPrice / need;
  if (rr < 1.0) return { ok: false, rr, penalty: 12, note: 'Draw likuiditas hanya ' + rr.toFixed(2) + 'R — TP1 tidak realistis.' };
  if (rr < 1.5) return { ok: true, rr, penalty: 6, note: 'R:R tipis ' + rr.toFixed(2) + 'R ke draw terdekat.' };
  return { ok: true, rr, penalty: 0 };
}

__exp.K_SESSION = K_SESSION;
__exp.K_TF_SCALE = K_TF_SCALE;
__exp.SESSION_CAP_MULT = SESSION_CAP_MULT;
__exp.atrSanity = atrSanity;
__exp.calcSL = calcSL;
__exp.rrCheck = rrCheck;
return __exp;
})();
__m['lib/tp-final.js'] = (() => {
const __exp = {};
// lib/tp-final.js — TP ladder selaras struktur & likuiditas untuk semua pair (v233).
const TP_PLAN = {
  Scalping:   { count: 3, mode: 'STRUCTURE_R', targets: [1.5, 2.5, 3.5] },
  Intraday:   { count: 3, mode: 'STRUCTURE_R', targets: [1.5, 2.5, 3.5] },
  Swing:      { count: 3, mode: 'STRUCTURE_R', targets: [1.5, 2.5, 4.0] },
  scalperbot: { count: 3, mode: 'STRUCTURE_R', targets: [1.2, 2.0, 3.0] },
};

const planOf = style => TP_PLAN[style] || TP_PLAN.Scalping;

const XAU_THR_PCT = 0.000822;
function normRiskPips(sym, price, pip, riskPips) {
  if (!Number.isFinite(riskPips) || sym === 'XAUUSD' || !(price > 0) || !(pip > 0)) return riskPips;
  const thrPips = (XAU_THR_PCT * price) / pip;
  return thrPips > 0 ? (riskPips * 30) / thrPips : riskPips;
}

function rrTargetsFor(style, riskPips, sym, price, pip) {
  return [1.0, 1.5, 2.0];
}

// Hitung TP selaras struktur: basis R terkalibrasi pair + front-run likuiditas (draw) & hormati dinding zona lawan (wall)
function planTPs({ style, entry, dir, risk, pip, wall, draw, dp, sym }) {
  const plan = planOf(style);
  const u = pip > 0 ? pip : 0.1;
  if (!(risk > 0) || !Number.isFinite(entry)) {
    return { tps: null, count: plan.count, mode: plan.mode, pips: [], rr1: 1, poorRR: true, runwayPip: null };
  }

  const tg = rrTargetsFor(style, risk / u, sym, entry, u);
  let tps = tg.map(m => entry + dir * risk * m);

  // Kumpulkan magnet struktur (liquidity draw & opposing wall) di arah trade
  const drawPrice = draw && Number.isFinite(draw.price) && (dir === 1 ? draw.price > entry : draw.price < entry) ? draw.price : null;
  const wallPrice = wall && Number.isFinite(wall.edge) && (dir === 1 ? wall.edge > entry : wall.edge < entry) ? wall.edge : null;

  const obstacles = [wallPrice, drawPrice].filter(v => Number.isFinite(v));
  const runwayPip = obstacles.length ? Math.min(...obstacles.map(v => Math.abs(v - entry))) / u : null;

  // Front-run liquidity pool terdekat jika berada dekat target (agar TP terjemput sebelum pembalikan)
  const frontRun = Math.max(2 * u, risk * 0.08);
  if (drawPrice != null) {
    const drawDist = Math.abs(drawPrice - entry);
    if (drawDist >= risk * 0.95) {
      const idx = tps.findIndex(tp => Math.abs(Math.abs(tp - entry) - drawDist) <= risk * 0.45);
      if (idx >= 0) tps[idx] = drawPrice - dir * frontRun;
    }
  }

  // Jika ada dinding zona lawan (HTF/MTF wall) yang lebih dekat dari TP3 tapi >= 1.15R, rapatkan TP ke depan dinding
  let mode = plan.mode;
  if (wallPrice != null) {
    const safeWall = wallPrice - dir * Math.max(2 * u, risk * 0.06);
    const wallRunway = (safeWall - entry) * dir;
    if (wallRunway >= risk * 1.8 && wallRunway < Math.abs(tps[tps.length - 1] - entry)) {
      const ratios = [0.55, 0.78, 1.0];
      const minR = [1.0, 1.5, 2.0];
      tps = ratios.map((r, i) => entry + dir * Math.max(wallRunway * r, risk * minR[i]));
      mode = 'WALL_ALIGNED';
    }
  }

  // Pastikan TP1 < TP2 < TP3 selalu berurutan dan jaraknya sehat
  const minStep = Math.max(3 * u, risk * 0.35);
  for (let i = 1; i < tps.length; i++) {
    if (dir === 1 && tps[i] <= tps[i - 1] + minStep * 0.5) tps[i] = tps[i - 1] + minStep;
    if (dir === -1 && tps[i] >= tps[i - 1] - minStep * 0.5) tps[i] = tps[i - 1] - minStep;
  }

  const pips = tps.map(v => Math.abs(v - entry) / u);
  const rr1 = Math.abs(tps[0] - entry) / risk;

  return {
    tps,
    count: tps.length,
    mode,
    pips,
    rr1,
    poorRR: rr1 < 0.9,
    runwayPip: runwayPip == null ? null : (dp ? dp(runwayPip) : runwayPip),
  };
}

function repairTPs(sig, f, pip) {
  if (!sig || !Number.isFinite(Number(sig.entry)) || !Number.isFinite(Number(sig.sl))) return sig;
  const e = Number(sig.entry), sl = Number(sig.sl);
  const dir = sig.signal === 'SELL' ? -1 : 1;
  const risk = Math.abs(e - sl);
  const tg = rrTargetsFor(sig.style, pip > 0 ? risk / pip : NaN, sig.symbol, e, pip);
  const raw = [sig.tp1, sig.tp2, sig.tp3, sig.tp4, sig.tp5].map(v => (v == null ? NaN : Number(v)));
  const ok = raw.slice(0, tg.length).every((v, i) => Number.isFinite(v) && (dir === 1 ? v > e : v < e) && (i === 0 || (dir === 1 ? v > raw[i - 1] : v < raw[i - 1])));
  if (ok || !(risk > 0)) return sig;
  const fixed = tg.map(m => e + dir * risk * m);
  const out = { ...sig };
  ['tp1', 'tp2', 'tp3', 'tp4', 'tp5'].forEach((k, i) => { out[k] = i < fixed.length ? f(fixed[i]) : null; });
  out.tpRepaired = true;
  return out;
}

function coupleZone(zone, entry, dir, pip, atr) {
  if (!zone || !Number.isFinite(zone.lo) || !Number.isFinite(zone.hi)) return zone;
  let lo = Math.min(zone.lo, zone.hi), hi = Math.max(zone.lo, zone.hi);
  const minW = 2 * (pip || 0.1);
  if (hi - lo < minW) {
    const mid = (hi + lo) / 2;
    lo = mid - minW / 2;
    hi = mid + minW / 2;
  }
  return { ...zone, lo, hi };
}

function fixSide(sig) {
  if (!sig || !Number.isFinite(Number(sig.entry)) || !Number.isFinite(Number(sig.sl))) return sig;
  const dir = sig.signal === 'SELL' ? -1 : 1;
  const e = Number(sig.entry), sl = Number(sig.sl);
  if (dir === 1 && sl >= e) return { ...sig, sl: e - Math.abs(sl - e), sideFixed: true };
  if (dir === -1 && sl <= e) return { ...sig, sl: e + Math.abs(sl - e), sideFixed: true };
  return sig;
}

const CHART_TF = { Scalping: 'M5', Intraday: 'M15', Swing: 'H1', scalperbot: 'M1' };
function buildChart(s, pip, dp, f, style) {
  const tps = [s.tp1, s.tp2, s.tp3, s.tp4, s.tp5].map(v => (v == null ? NaN : Number(v)));
  const far = Number.isFinite(tps[2]) ? tps[2] : (Number.isFinite(tps[0]) ? tps[0] : Number(s.entry));
  const spanPrice = Math.abs(far - Number(s.sl));
  return {
    tf: CHART_TF[style] || 'M5',
    range: {
      spanPips: dp ? dp(spanPrice / pip) : Math.round(spanPrice / pip),
      low: f ? f(Math.min(Number(s.sl), far)) : Math.min(Number(s.sl), far),
      high: f ? f(Math.max(Number(s.sl), far)) : Math.max(Number(s.sl), far),
    },
    focusEntry: f ? f(Number(s.entry)) : Number(s.entry),
  };
}

__exp.TP_PLAN = TP_PLAN;
__exp.normRiskPips = normRiskPips;
__exp.rrTargetsFor = rrTargetsFor;
__exp.planTPs = planTPs;
__exp.repairTPs = repairTPs;
__exp.coupleZone = coupleZone;
__exp.fixSide = fixSide;
__exp.buildChart = buildChart;
return __exp;
})();
__m['lib/scenarios.js'] = (() => {
const __exp = {};
// lib/scenarios.js — Registry Skenario Entry (Framework §4 & §5)
// Validasi ketat: HTF tanpa displacement ≠ Kontinuitas, CHOCH ≠ BOS

const SCENARIOS = {
  CONTINUATION: {
    id: 'SC-01', name: 'Kontinuitas Pullback',
    why: 'HTF & MTF searah dengan displacement valid, harga koreksi terukur ke zona.',
    order: 'LIMIT',
    bias: 1.0,
  },
  RETEST_BOS: {
    id: 'SC-02', name: 'Retest BOS',
    why: 'BOS valid searah bias HTF (dengan displacement), harga kembali menguji area pemicu.',
    order: 'BOTH',
    bias: 1.0,
  },
  REVERSAL: {
    id: 'SC-03', name: 'Reversal Sweep',
    why: 'Sweep likuiditas di zona HTF + CHOCH/BOS pergeseran struktur MTF/LTF.',
    order: 'BOTH',
    bias: 0.65,
  },
  FAKEOUT: {
    id: 'SC-04', name: 'Fakeout / Trap',
    why: 'Tembus tipis/wick panjang lalu reclaim ke struktur lama.',
    order: 'BOTH',
    bias: 0.65,
  },
  RANGE_EDGE: {
    id: 'SC-05', name: 'Ranging Edge',
    why: 'Range jelas, entry di batas atas/bawah, SL di luar range.',
    order: 'LIMIT',
    bias: 0.65,
  },
  BREAKOUT: {
    id: 'SC-06', name: 'Breakout Impulse',
    why: 'Displacement + hold menembus struktur, momentum berjalan.',
    order: 'NOW',
    bias: 1.0,
  },
  LTF_MOMENTUM: {
    id: 'SC-07', name: 'LTF Momentum (counter-HTF)',
    why: 'LTF fresh memimpin melawan HTF dengan runway bersih.',
    order: 'LIMIT',
    bias: 0.25,
  },
  UNCLEAR: {
    id: 'SC-08', name: 'Struktur Belum Jelas',
    why: 'HTF netral/tanpa displacement, tidak ada setup konfluensi.',
    order: 'LIMIT',
    bias: 0.25,
  },
};

function detectScenario({ ht, it, lt, chosen, verdict, sweepSess, rg, biasMode, dir, inside, distPip, momentum, preNews, sess }) {
  const htfClear = ht.dir !== 0 && (ht.fresh || ht.displaced);
  const htfHasDisplacement = ht.displaced;
  const mtfIsBOS = it.ev && it.ev.startsWith('BOS');
  const mtfIsCHOCH = it.ev && it.ev.startsWith('CHOCH');
  const mtfHasDisplacement = it.displaced;

  if (sweepSess) return SCENARIOS.FAKEOUT;
  if (verdict === 'SWEEP') return SCENARIOS.FAKEOUT;
  if (verdict === 'BREAK' && htfClear) return SCENARIOS.BREAKOUT;
  if (biasMode === 'LTF_COUNTER') return SCENARIOS.LTF_MOMENTUM;

  if (!htfClear) {
    if (rg) return SCENARIOS.RANGE_EDGE;
    return SCENARIOS.UNCLEAR;
  }

  if (htfClear && !htfHasDisplacement) {
    if (rg) return SCENARIOS.RANGE_EDGE;
    return SCENARIOS.UNCLEAR;
  }

  if (mtfIsCHOCH && dir !== ht.dir) {
    return SCENARIOS.REVERSAL;
  }

  if (rg && ht.dir === 0) return SCENARIOS.RANGE_EDGE;

  if (mtfIsBOS && it.fresh && mtfHasDisplacement && it.dir === dir) {
    return SCENARIOS.RETEST_BOS;
  }

  if (dir !== ht.dir && mtfIsCHOCH) return SCENARIOS.REVERSAL;

  if (htfHasDisplacement && mtfIsBOS && ht.dir === dir && it.dir === dir) {
    return SCENARIOS.CONTINUATION;
  }

  if (chosen && chosen.z) return SCENARIOS.CONTINUATION;
  return SCENARIOS.UNCLEAR;
}

function decideOrderType(scenario, { inside, distPip, reject, momentum, preNews, sess, ltfConfidence }) {
  const near = distPip < 2;
  
  if (preNews || sess.mode === 'AVOID') {
    return { type: 'LIMIT', reason: 'Menjelang news / dead zone — hindari market yang rawan tersapu wick.' };
  }
  
  if (ltfConfidence < 60) {
    return { type: 'LIMIT', reason: 'Konfirmasi LTF lemah — tunggu zona lebih presisi.' };
  }
  
  if (scenario.order === 'NOW') {
    return { type: 'MARKET', reason: 'Momentum berjalan (breakout/displacement) — menunggu pullback berisiko tertinggal.' };
  }
  
  if (scenario.order === 'LIMIT') {
    if (inside && near) return { type: 'MARKET', reason: 'Harga sudah di tepi zona — eksekusi langsung.' };
    return { type: 'LIMIT', reason: 'Harga belum menyentuh zona/tepi range — LIMIT agar SL & R:R efisien.' };
  }
  
  if (inside && reject && momentum && ltfConfidence >= 70) {
    return { type: 'MARKET', reason: 'Harga di dalam zona + LTF reaksi aktif + momentum searah — NOW.' };
  }
  
  if (inside && near) {
    return { type: 'MARKET', reason: 'Sudah di titik reaksi zona.' };
  }
  
  return { type: 'LIMIT', reason: 'Harga belum sampai zona pemicu — LIMIT di tepi zona.' };
}

function cancelTolerance(slPips, base = 50) {
  return Math.max(base, Math.round(slPips * 0.6));
}

__exp.SCENARIOS = SCENARIOS;
__exp.detectScenario = detectScenario;
__exp.decideOrderType = decideOrderType;
__exp.cancelTolerance = cancelTolerance;
return __exp;
})();
__m['lib/reason.js'] = (() => {
const __exp = {};
// lib/reason.js — v2: STANDBY-safe + undefined-safe
const isNum = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const safe = (v, d = '-') => (v === null || v === undefined || v === '' ? d : v);

function buildReason(f, en) {
  if (f.status === 'STANDBY') {
    const head = '[' + safe(f.symbol, '?') + ' · ' + safe(f.style, '?') + ' · STANDBY]';
    const why = safe(f.why, en ? 'waiting for a valid setup.' : 'menunggu setup valid.');
    const lines = [
      head,
      '• ' + (en ? 'Status: no active signal. ' : 'Status: tidak ada sinyal aktif. ') + why,
    ];
    if (Array.isArray(f.steps) && f.steps.length) {
      f.steps.slice(0, 3).forEach(s => lines.push('• ' + safe(s.tf, '?') + ': ' + (en ? safe(s.textEn, s.text) : safe(s.text, '-'))));
    }
    lines.push('• ' + (en ? 'Signal will appear automatically once structure confirms.' : 'Sinyal muncul otomatis begitu struktur terkonfirmasi.'));
    return lines.join('\n');
  }

  const S = en
    ? { sess: 'Session', entry: 'Entry', sl: 'SL', tp: 'TP', conv: 'Conviction', exp: 'Expiry' }
    : { sess: 'Sesi', entry: 'Entry', sl: 'SL', tp: 'TP', conv: 'Conviction', exp: 'Expiry' };

  const tpList = ([f.tp1, f.tp2, f.tp3].filter(isNum).map(Number).join(' / ')) || '-';
  const L = [];

  L.push('• ' + S.sess + ': ' + safe(f.session, '?') + ' (' + safe(f.sessionWib, '') + ') liq ' + safe(f.sessionLiq, '?') + 'x');
  if (Array.isArray(f.tfSummary)) f.tfSummary.forEach(s => L.push('• ' + s));
  if (f.scenarioName) L.push('• ' + (en ? 'Scenario' : 'Skenario') + ': ' + f.scenarioName + ' — ' + safe(f.scenarioWhy, ''));
  if (f.ltfPhase) L.push('• LTF: ' + f.ltfPhase + ' (' + safe(f.ltfConfidence, '?') + '/100) — ' + safe(f.ltfReason, ''));
  L.push('• ' + S.entry + ': ' + safe(f.signal, 'NONE') + ' ' + (f.orderType === 'MARKET' ? 'NOW' : 'LIMIT') + ' @ ' + safe(f.entry) + ' — ' + safe(f.orderReason, ''));
  L.push('• ' + S.sl + ': ' + safe(f.sl) + ' (' + safe(f.riskPips, '?') + ' pip) — ' + safe(f.slReason, ''));
  L.push('• ' + S.tp + ': ' + tpList);
  L.push('• ' + S.conv + ': ' + safe(f.conviction, '?') + '/100 ' + safe(f.convictionLevel, '?') + ' · Risk ' + safe(f.riskMultiplier, '?') + 'x · Prob ' + safe(f.probability, '?'));
  if (f.orderType !== 'MARKET' && f.expiry && f.expiry.id) L.push('• ' + S.exp + ': ' + f.expiry.id);

  return L.join('\n');
}

__exp.buildReason = buildReason;
return __exp;
})();
__m['lib/ltf-dynamic.js'] = (() => {
const __exp = {};
// lib/ltf-dynamic.js — Dynamic LTF Structure Monitor & Nearest Structural Invalidation SL
const LTF_TF = { Scalping: 'm5', Intraday: 'm5', Swing: 'h1', scalperbot: 'm1' };

function swings(rows, L = 2) {
  const hs = [], ls = [];
  for (let i = L; i < rows.length - L; i++) {
    let ih = true, il = true;
    for (let j = 1; j <= L; j++) {
      if (rows[i].h <= rows[i - j].h || rows[i].h <= rows[i + j].h) ih = false;
      if (rows[i].l >= rows[i - j].l || rows[i].l >= rows[i + j].l) il = false;
    }
    if (ih) hs.push({ i, p: rows[i].h });
    if (il) ls.push({ i, p: rows[i].l });
  }
  return { hs, ls };
}

const atrOf = (rows, n = 14) => {
  if (!rows || rows.length < n + 1) return 0;
  const tr = i => Math.max(rows[i].h - rows[i].l, Math.abs(rows[i].h - rows[i - 1].c), Math.abs(rows[i].l - rows[i - 1].c));
  let a = 0;
  for (let i = 1; i <= n; i++) a += tr(i);
  return a / n;
};

// Inducement: sapuan swing minor berlawanan arah trade lalu close kembali ke dalam struktur
function detectInducement(rows, dir, lookback = 40) {
  const a = rows.slice(-lookback);
  const { hs, ls } = swings(a);
  const pool = dir === 1 ? ls : hs;
  for (let k = a.length - 1; k >= 0; k--) {
    const c = a[k];
    for (const s of pool) {
      if (s.i >= k - 1) continue;
      const swept = dir === 1 ? (c.l < s.p && c.c > s.p) : (c.h > s.p && c.c < s.p);
      if (swept) return { level: s.p, i: k };
    }
  }
  return null;
}

// Shift searah setelah indeks idx: close menembus swing terakhir searah
function detectShift(rows, dir, idx) {
  const { hs, ls } = swings(rows);
  const pool = dir === 1 ? hs : ls;
  const ref = pool.filter(s => s.i < idx).sort((x, y) => y.i - x.i)[0];
  if (!ref) return null;
  for (let k = idx + 1; k < rows.length; k++) {
    const c = rows[k].c;
    if (dir === 1 ? c > ref.p : c < ref.p) return { level: ref.p, i: k };
  }
  return null;
}

function monitorLTFStructure(rows, dir, poi, style) {
  const out = {
    valid: false,
    confidence: 0,
    phase: 'IDLE',
    chase: false,
    reason: 'data LTF belum cukup',
    inducement: null,
    shift: null,
    returned: false,
    opposingShift: false,
  };
  if (!Array.isArray(rows) || rows.length < 20 || (dir !== 1 && dir !== -1)) return out;

  // Cek apakah struktur lawan baru saja mematahkan struktur aktif (LTF Reversal)
  const oppSh = detectShift(rows, -dir, Math.max(0, rows.length - 8));
  if (oppSh) out.opposingShift = true;

  out.reason = 'belum ada inducement';
  const ind = detectInducement(rows, dir);
  out.inducement = ind;
  if (ind) {
    out.phase = 'INDUCEMENT';
    out.confidence = 30;
    out.reason = 'inducement terjadi, menunggu shift';
  }

  const sh = ind ? detectShift(rows, dir, Math.max(0, rows.length - 40 + ind.i)) : null;
  if (!sh) {
    const sh2 = detectShift(rows, dir, Math.max(0, rows.length - 12));
    if (sh2 && !out.opposingShift) {
      out.valid = true;
      out.shift = sh2;
      out.phase = 'SHIFT';
      out.confidence = 60;
      out.reason = 'shift searah terkonfirmasi';
    }
    return out;
  }

  out.shift = sh;
  out.phase = 'SHIFT';
  out.valid = true;
  out.confidence = 60;
  out.reason = 'inducement lalu shift searah';

  const last = rows[rows.length - 1].c;
  if (poi && Number.isFinite(poi.lo) && Number.isFinite(poi.hi)) {
    const after = rows.slice(sh.i);
    const touched = after.some(c => c.l <= poi.hi && c.h >= poi.lo);
    if (touched) {
      out.phase = 'RETURN';
      out.returned = true;
      out.confidence = 75;
      out.reason = 'kembali ke POI setelah shift';
    } else {
      const far = dir === 1 ? last - poi.hi : poi.lo - last;
      out.chase = far > 0;
      if (out.chase) {
        out.confidence = 40;
        out.reason = 'shift tanpa retrace ke POI (chase)';
      }
    }
  }
  return out;
}

// Hitung SL berdasarkan invalidasi struktur terdekat (Swing LTF/MTF, OB distal edge, Liquidity Pool, Sweep) + buffer pair
function calculateStructuralSL({ entry, dir, ltfRows, mtfRows, zones = [], pools = [], sweepExtreme = NaN, spec, pip }) {
  if (!Number.isFinite(entry) || (dir !== 1 && dir !== -1)) return null;
  const u = pip || 0.1;
  const minDist = spec ? spec.slMin : 25 * u;
  const maxDist = spec ? spec.slMax : 80 * u;
  const buf = spec ? spec.sweepBuffer : Math.max(3 * u, 0.12 * atrOf(ltfRows || mtfRows || []));

  const cands = [];
  const add = (rawLvl, label, priority) => {
    if (!Number.isFinite(rawLvl)) return;
    const isBehind = dir === 1 ? rawLvl < entry : rawLvl > entry;
    if (!isBehind) return;
    const slLvl = dir === 1 ? rawLvl - buf : rawLvl + buf;
    const dist = Math.abs(entry - slLvl);
    cands.push({ rawLvl, slLvl, dist, label, priority });
  };

  // 1. Titik sweep ekstrem jika ada
  if (Number.isFinite(sweepExtreme)) add(sweepExtreme, 'titik sweep ekstrem', 1);

  // 2. Swing LTF & MTF terdekat di balik entry
  if (Array.isArray(ltfRows) && ltfRows.length >= 6) {
    const swL = swings(ltfRows.slice(-28), 2);
    const arr = dir === 1 ? swL.ls : swL.hs;
    arr.forEach(s => add(s.p, 'swing ' + (dir === 1 ? 'low' : 'high') + ' LTF', 2));
    const extL = dir === 1 ? Math.min(...ltfRows.slice(-14).map(c => c.l)) : Math.max(...ltfRows.slice(-14).map(c => c.h));
    add(extL, 'invalidasi swing LTF', 3);
  }
  if (Array.isArray(mtfRows) && mtfRows.length >= 6) {
    const swM = swings(mtfRows.slice(-24), 2);
    const arrM = dir === 1 ? swM.ls : swM.hs;
    arrM.forEach(s => add(s.p, 'swing ' + (dir === 1 ? 'low' : 'high') + ' MTF', 2));
  }

  // 3. Tepi distal OB/FVG searah & kolam likuiditas di balik entry
  const wantSide = dir === 1 ? 'demand' : 'supply';
  (zones || []).filter(z => z && z.side === wantSide).forEach(z => {
    add(dir === 1 ? z.lo : z.hi, 'tepi distal ' + (z.kind || 'zona') + ' ' + (z.tf || ''), 1);
  });
  (pools || []).forEach(pl => {
    if (pl && Number.isFinite(pl.price)) add(pl.price, 'kolam likuiditas ' + (pl.type || ''), 2);
  });

  // Pilih invalidasi struktur terdekat yang masuk dalam rentang [minDist, maxDist]
  cands.sort((a, b) => a.dist - b.dist || a.priority - b.priority);
  const inRange = cands.find(c => c.dist >= minDist && c.dist <= maxDist);
  const chosen = inRange || cands[0] || null;

  let finalDist = chosen ? chosen.dist : (minDist + maxDist) * 0.42;
  let clamped = false;
  if (finalDist < minDist) { finalDist = minDist; clamped = true; }
  if (finalDist > maxDist) { finalDist = maxDist; clamped = true; }

  const sl = dir === 1 ? entry - finalDist : entry + finalDist;
  const distancePips = finalDist / u;
  const baseLabel = chosen ? chosen.label : 'struktur ATR';
  const reason = `SL di balik ${baseLabel} + buffer (${Math.round(distancePips)} pip)${clamped ? ' [terkalibrasi pair]' : ''}`;

  return {
    sl,
    level: chosen ? chosen.rawLvl : sl,
    distancePips,
    clamped,
    reason,
  };
}

// Kompatibilitas mundur jika dipanggil langsung
function calculatePreciseSL(entry, dir, rows, ctx, mult = 1.5) {
  if (!Array.isArray(rows) || rows.length < 8 || !Number.isFinite(entry)) return null;
  const pip = (ctx && ctx.pip) || 0.1;
  const a = rows.slice(-12);
  const level = dir === 1 ? Math.min(...a.map(c => c.l)) : Math.max(...a.map(c => c.h));
  const buf = 0.12 * (atrOf(rows) || pip * 10);
  const sl = dir === 1 ? level - buf : level + buf;
  if (dir === 1 ? sl >= entry : sl <= entry) return null;
  const distancePips = Math.abs(entry - sl) / pip;
  return { sl, level, distancePips, reason: 'SL presisi di balik swing LTF ' + (dir === 1 ? 'low' : 'high') + ' + buffer' };
}

__exp.LTF_TF = LTF_TF;
__exp.monitorLTFStructure = monitorLTFStructure;
__exp.calculateStructuralSL = calculateStructuralSL;
__exp.calculatePreciseSL = calculatePreciseSL;
return __exp;
})();
__m['lib/chart-render.js'] = (() => {
const __exp = {};
// lib/chart-render.js — render chart 3 panel (HTF/MTF/LTF) ke PNG (data URL) tanpa dependensi.

const FONT = {
  '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'], '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'], '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'], '.': ['000', '000', '000', '000', '010'], '-': ['000', '000', '111', '000', '000'],
  ':': ['000', '010', '000', '010', '000'], '/': ['001', '001', '010', '100', '100'], ' ': ['000', '000', '000', '000', '000'],
  A: ['010', '101', '111', '101', '101'], B: ['110', '101', '110', '101', '110'], C: ['111', '100', '100', '100', '111'],
  D: ['110', '101', '101', '101', '110'], E: ['111', '100', '110', '100', '111'], F: ['111', '100', '110', '100', '100'],
  G: ['111', '100', '101', '101', '111'], H: ['101', '101', '111', '101', '101'], I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '111'], K: ['101', '101', '110', '101', '101'], L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '111', '101', '101'], N: ['101', '111', '111', '101', '101'], O: ['111', '101', '101', '101', '111'],
  P: ['111', '101', '111', '100', '100'], Q: ['111', '101', '101', '111', '001'], R: ['110', '101', '110', '101', '101'],
  S: ['111', '100', '111', '001', '111'], T: ['111', '010', '010', '010', '010'], U: ['101', '101', '101', '101', '111'],
  V: ['101', '101', '101', '101', '010'], W: ['101', '101', '111', '111', '101'], X: ['101', '101', '010', '101', '101'],
  Y: ['101', '101', '010', '010', '010'], Z: ['111', '001', '010', '100', '111'],
};

const C = {
  bg: [11, 16, 24],
  grid: [40, 48, 60],
  text: [226, 232, 240],
  up: [16, 185, 129],
  down: [239, 68, 68],
  demand: [34, 197, 94],
  supply: [248, 113, 113],
  pool: [250, 204, 21],
  live: [96, 165, 250],
};

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function encodePNG(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy
      ? rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3)
      : raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function renderSignalChart({ dec = 2, live = null, panels = [], width = 760, panelH = 290 } = {}) {
  const safeDec = Number.isInteger(dec) ? Math.max(0, Math.min(8, dec)) : 2;
  const safePanels = Array.isArray(panels) && panels.length ? panels : [{ label: 'PANEL 1', rows: [], zones: [], pools: [] }];
  const pw = width;
  const ph = panelH * safePanels.length;
  const buf = new Uint8Array(pw * ph * 3);
  for (let i = 0; i < pw * ph; i++) {
    buf[i * 3] = C.bg[0];
    buf[i * 3 + 1] = C.bg[1];
    buf[i * 3 + 2] = C.bg[2];
  }

  const put = (x, y, c, a = 1) => {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= pw || y >= ph) return;
    const o = (y * pw + x) * 3;
    buf[o] = buf[o] * (1 - a) + c[0] * a;
    buf[o + 1] = buf[o + 1] * (1 - a) + c[1] * a;
    buf[o + 2] = buf[o + 2] * (1 - a) + c[2] * a;
  };
  const rect = (x, y, w, h, c, a = 1) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c, a);
  };
  const hline = (x0, x1, y, c, a = 1, dash = 0) => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
      if (!dash || x % (dash * 2) < dash) put(x, y, c, a);
    }
  };
  const vline = (x, y0, y1, c, a = 1) => {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) put(x, y, c, a);
  };
  const text = (x, y, s, c = C.text, sc = 2) => {
    let cx = x;
    for (const ch of String(s).toUpperCase()) {
      const g = FONT[ch] || FONT[' '];
      cx += 1;
      for (let r = 0; r < 5; r++) {
        for (let k = 0; k < 3; k++) {
          if (g[r][k] === '1') rect(cx + k * sc, y + r * sc, sc, sc, c);
        }
      }
      cx += 3 * sc + sc;
    }
  };

  const LAB = 104;
  const plotL = 4;
  const plotR = pw - LAB;
  const fmt = v => (Number.isFinite(Number(v)) ? Number(v).toFixed(safeDec) : '0.00');
  const liveNum = Number(live);
  const hasLive = Number.isFinite(liveNum) && liveNum > 0;

  safePanels.forEach((p, pi) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of p.rows || []) {
      if (!c) continue;
      if (Number.isFinite(c.l) && c.l < lo) lo = c.l;
      if (Number.isFinite(c.h) && c.h > hi) hi = c.h;
    }
    for (const z of p.zones || []) {
      if (!z) continue;
      if (Number.isFinite(z.lo) && z.lo < lo) lo = z.lo;
      if (Number.isFinite(z.hi) && z.hi > hi) hi = z.hi;
    }
    for (const q of p.pools || []) {
      if (!q || !Number.isFinite(q.price)) continue;
      if (q.price < lo) lo = q.price;
      if (q.price > hi) hi = q.price;
    }
    if (hasLive) {
      if (liveNum < lo) lo = liveNum;
      if (liveNum > hi) hi = liveNum;
    }
    if (!Number.isFinite(lo) || !(hi > lo)) {
      lo = hasLive ? liveNum * 0.995 : 0;
      hi = hasLive ? liveNum * 1.005 : 1;
    }
    const padv = (hi - lo) * 0.08;
    lo -= padv;
    hi += padv;

    const top = pi * panelH + 26;
    const bot = (pi + 1) * panelH - 8;
    const H = bot - top;
    const y = v => top + (1 - (v - lo) / (hi - lo)) * H;

    hline(plotL, plotR, top - 2, C.grid, 1);
    text(plotL + 6, pi * panelH + 6, p.label || 'PANEL ' + (pi + 1), C.text, 2);

    for (let g = 0; g <= 4; g++) {
      const v = lo + ((hi - lo) * g) / 4;
      const yy = y(v);
      hline(plotL, plotR, yy, C.grid, 0.55, 4);
      text(plotR + 6, yy - 5, fmt(v), C.text, 2);
    }

    const rows = Array.isArray(p.rows) ? p.rows : [];
    const n = Math.max(1, rows.length);
    const cw = (plotR - plotL) / n;

    for (const z of p.zones || []) {
      if (!z || !Number.isFinite(z.lo) || !Number.isFinite(z.hi)) continue;
      const isDem = z.side === 'demand';
      const col = isDem ? C.demand : C.supply;
      const y1 = y(z.hi);
      const y2 = y(z.lo);
      const yTop = Math.min(y1, y2);
      rect(plotL, yTop, plotR - plotL, Math.max(2, Math.abs(y2 - y1)), col, 0.22);
      hline(plotL, plotR, y1, col, 0.9);
      hline(plotL, plotR, y2, col, 0.9);
      text(plotL + 6, yTop + 2, (isDem ? 'DEM ' : 'SUP ') + fmt(z.lo) + '-' + fmt(z.hi), col, 1);
    }

    rows.forEach((c, i) => {
      if (!c || ![c.o, c.h, c.l, c.c].every(Number.isFinite)) return;
      const x = plotL + i * cw + cw / 2;
      const up = c.c >= c.o;
      const col = up ? C.up : C.down;
      vline(x | 0, y(c.h), y(c.l), col, 1);
      const yo = y(c.o);
      const yc = y(c.c);
      const bw = Math.max(1, Math.floor(cw * 0.62));
      rect(Math.floor(x - bw / 2), Math.min(yo, yc) | 0, bw, Math.max(1, Math.abs(yc - yo) | 0), col, 1);
    });

    for (const q of p.pools || []) {
      if (!q || !Number.isFinite(q.price)) continue;
      const yy = y(q.price);
      hline(plotL, plotR, yy, C.pool, 0.95, 6);
      text(plotL + 6, yy - 7, (q.label || 'LIQ') + ' ' + fmt(q.price), C.pool, 1);
    }

    if (hasLive) {
      const yy = y(liveNum);
      hline(plotL, plotR, yy, C.live, 0.95, 3);
      rect(plotR + 2, yy - 7, LAB - 4, 14, C.live, 0.9);
      text(plotR + 6, yy - 5, fmt(liveNum), [11, 16, 24], 2);
    }
  });

  return 'data:image/png;base64,' + encodePNG(pw, ph, Buffer.from(buf)).toString('base64');
}

__exp.encodePNG = encodePNG;
__exp.renderSignalChart = renderSignalChart;
return __exp;
})();
__m['api/generate.js'] = (() => {
const __exp = {};
const { getNews } = __m['lib/news.js'];
const { getCalendar } = __m['lib/calendar.js'];
// api/generate.js — v238
// Audit Fix:
//  1. VIS_BASE kembali memprioritaskan QWEN_BASE_URL / AI_BASE (GutsAI) agar gpt-6.2-sol tidak nyasar ke OpenAI.
//  2. Anti dir=0: arah wajib 1 (BUY) atau -1 (SELL), mencegah SL === Entry & TP === Entry.
//  3. isVis kembali menangkap semua request bergambar (hasImages) tanpa terblokir rawSym.
//  4. Validasi prevSignal di KV: sinyal cacat (entry === sl) otomatis dibuang dan diganti analisa baru.

const { checkAccess, markTrialBotUsed, getClient } = __m['lib/access.js'];
const { quotaCheck, quotaConsume } = __m['lib/quota.js'];
const { planBot, structure: ictStructure, findOBs: ictFindOBs, findFVGs: ictFindFVGs, atrOf: ictAtrOf } = __m['lib/bot-ict.js'];
const { fetchFallbackCandles, fetchFallbackLiveSnapshot, fetchBiquoteCandles, fetchJsonSafe } = __m['api/candles.js'];
const BQ_BASE = 'https://biquote.io/api';
const bqHeaders = () => (process.env.BIQUOTE_API_KEY ? { 'x-api-key': process.env.BIQUOTE_API_KEY } : {});
const { runBotSma: runBotFlex } = __m['lib/bot_3candle.js'];
const { sessionOf, asianRange, asianSweep, sessionScore, volatilityRegime } = __m['lib/session.js'];
const { findPools, sweepVsBreak, doubleSweep, nearestDraw, slBeyondPool } = __m['lib/liquidity.js'];
const { resolveBias, counterGuard, adjustConviction, counterExpiry, nearestWall } = __m['lib/framework-manual.js'];
const { atrSanity, calcSL } = __m['lib/risk-atr.js'];
const { TP_PLAN, planTPs, repairTPs, coupleZone, buildChart, rrTargetsFor } = __m['lib/tp-final.js'];
const { SCENARIOS, detectScenario, decideOrderType, cancelTolerance } = __m['lib/scenarios.js'];
const { buildReason } = __m['lib/reason.js'];
const { monitorLTFStructure, calculatePreciseSL, LTF_TF } = __m['lib/ltf-dynamic.js'];
const { renderSignalChart } = __m['lib/chart-render.js'];

const config = { maxDuration: 60 };
const VERSION = 'v334-bot-scalp-internal';
const HYBRID = process.env.HYBRID_VISION !== '0';
const TL_BASE = 'https://api.tickerlayer.com';

// ── MODEL LOCK (pengaman utama → cadangan → cadangan2) ──
// Semua Worker WAJIB memakai model yang sama. Env lama di dashboard (Cloudflare/Vercel)
// atau Worker lain yang belum di-update TIDAK boleh menimpa model ini.
// Nonaktifkan hanya bila perlu: set env MODEL_LOCK = "off".
const LOCKED_MODEL = 'gpt-6.2-sol';
const MODEL_LOCK_ON = String(process.env.MODEL_LOCK || 'on').trim().toLowerCase() !== 'off';
const lockModel = (m) => (MODEL_LOCK_ON || !m) ? LOCKED_MODEL : String(m).trim();
const MODEL_ENV_MISMATCH = ['QWEN_MANUAL_MODEL', 'QWEN_MODEL', 'AI_VISION_MODEL', 'AI_MODEL', 'QWEN_VISION_MODEL', 'OPENAI_VISION_MODEL']
  .map(k => [k, String(process.env[k] || '').trim()])
  .filter(([k, v]) => v && v !== LOCKED_MODEL)
  .map(([k, v]) => k + '=' + v);
if (MODEL_ENV_MISMATCH.length) { try { console.warn('[MODEL-LOCK] env model berbeda diabaikan: ' + MODEL_ENV_MISMATCH.join(', ')); } catch (e) {} }
// ── KESABARAN AI: model baru bisa lebih lambat. Bisa diubah lewat env tanpa edit kode. ──
const _numEnv = (v, d) => { const n = Number(v); return Number.isFinite(n) && n >= 5000 ? n : d; };
const AI_WAIT_MS = _numEnv(process.env.AI_WAIT_MS, 45000);        // batas tunggu 1 panggilan AI (dulu 24-28 dtk)
const AI_TOTAL_MS = _numEnv(process.env.AI_TOTAL_MS, AI_WAIT_MS + 25000); // total tunggu AI vision (dulu 36 dtk)
// VIS_SPEED: "fast" (default) = Vision pakai prompt SIMPEL (arah BUY/SELL dari TF & Style, jawaban pendek -> jauh lebih cepat); diulang sekali bila gagal.
//            "full" = prompt lengkap Playbook 7 tahap dulu (lebih rinci, lebih lambat). Ubah lewat env tanpa edit kode.
const VIS_FAST_FIRST = String(process.env.VIS_SPEED || 'fast').trim().toLowerCase() !== 'full';
const modelInfo = () => ({ visSpeed: VIS_FAST_FIRST ? 'fast' : 'full', aiWaitMs: AI_WAIT_MS, aiTotalMs: AI_TOTAL_MS, modelLock: MODEL_LOCK_ON, lockedModel: LOCKED_MODEL, aiModels: AI_MODELS, modelEnvMismatch: MODEL_ENV_MISMATCH });

// v285: tiap kunci dipasangkan dengan base URL env-nya sendiri, bukan semua kunci
// ditembakkan ke satu base. OPENAI_BASE_URL tidak lagi membajak base kunci lain:
// kunci OPENAI_API_KEY bisa saja kunci provider OpenAI asli (ditolak 401 di gateway
// Guts Verse) atau sebaliknya kunci gateway yang disimpan di env itu. Bila
// OPENAI_BASE_URL kosong, OPENAI_API_KEY diperlakukan sebagai kunci gateway
// (perilaku historis v238: gpt-6.2-sol tidak nyasar ke OpenAI).
const _GUTS_BASE = 'https://api.gutsverse.com/v1';
const _baseEnv = (...names) => {
  for (const n of names) {
    const v = String(process.env[n] || '').trim().replace(/\/+$/, '');
    if (v) return v;
  }
  return '';
};
const AI_BASE = _baseEnv('QWEN_BASE_URL', 'AI_BASE_URL') || _GUTS_BASE;
const VIS_BASE = _baseEnv('VISION_BASE_URL') || AI_BASE;
const _baseForKeyEnv = (env) => {
  if (env === 'VISION_API_KEY') return VIS_BASE;
  if (env === 'OPENAI_API_KEY') return _baseEnv('OPENAI_BASE_URL') || _GUTS_BASE;
  if (env === 'AI_API_KEY') return _baseEnv('AI_BASE_URL') || _GUTS_BASE;
  return _baseEnv('QWEN_BASE_URL') || _GUTS_BASE;
};
const _hostOf = (base) => { try { return new URL(base).host; } catch (e) { return String(base || '-').slice(0, 60); } };
// Satu daftar kunci gateway untuk semua jalur AI, berlabel nama env + host base
// pasangannya (nilai kunci tidak pernah ditampilkan). Kunci dibersihkan
// whitespace-nya dan didedupe per pasangan env+base.
const _aiKeyList = (names) => {
  const out = [], seen = new Set();
  for (const env of names) {
    const key = String(process.env[env] || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const base = _baseForKeyEnv(env);
    out.push({ env, key, base, host: _hostOf(base) });
  }
  return out;
};
// Urutan manual: VISION_API_KEY dulu (jalur Vision terbukti hidup), lalu kunci
// manual/Qwen, AI, dan OPENAI_API_KEY terakhir. Tidak ada yang diasumsikan
// valid: semua env terisi wajib dicoba sebelum fallback.
const AI_KEY_ENTRIES = _aiKeyList(['VISION_API_KEY', 'QWEN_MANUAL_API_KEY', 'QWEN_API_KEY', 'QWEN_API_KEY_2', 'AI_API_KEY', 'OPENAI_API_KEY']);
const AI_KEYS = AI_KEY_ENTRIES.map(e => e.key);
const AI_MODELS = [lockModel(process.env.QWEN_MANUAL_MODEL), lockModel(process.env.QWEN_MODEL)].filter((v, i, a) => v && a.indexOf(v) === i);
// Kunci terakhir yang berhasil di isolate worker ini dicoba paling dulu berikutnya.
let _lastGoodKeyEnv = null;
const _orderedKeyEntries = (entries) => {
  if (!_lastGoodKeyEnv) return entries;
  const i = entries.findIndex(e => e.env === _lastGoodKeyEnv);
  if (i <= 0) return entries;
  return [entries[i], ...entries.slice(0, i), ...entries.slice(i + 1)];
};
const VIS_MODELS = [lockModel(process.env.AI_VISION_MODEL)].filter((v, i, a) => v && a.indexOf(v) === i);  // model vision: hanya dari env (default gpt-6.2-sol)
const VIS_KEY_ENTRIES = _aiKeyList(['VISION_API_KEY', 'OPENAI_API_KEY', 'AI_API_KEY', 'QWEN_MANUAL_API_KEY', 'QWEN_API_KEY', 'QWEN_API_KEY_2']);
const VIS_KEYS = VIS_KEY_ENTRIES.map(e => e.key);

const TL_KEYS = ['TICKERLAYER_API_KEY', ...Array.from({ length: 19 }, (_, i) => 'TICKERLAYER_API_KEY_' + (i + 1))].map(n => process.env[n] || '').filter(Boolean);

const DEC = { XAUUSD: 2, XAGUSD: 3, BTCUSD: 2, ETHUSD: 2, SOLUSD: 2, XRPUSD: 4, BNBUSD: 2, DXY: 2, US30: 2, USTEC: 2, US500: 2, DE30: 2, JP225: 0, NAS100: 2, SPX500: 2, GER40: 2, UK100: 2, JPN225: 0, EURUSD: 5, GBPUSD: 5, USDJPY: 3, GBPJPY: 3, AUDUSD: 5, USDCAD: 5, USDCHF: 5, NZDUSD: 5 };
const PIP = { EURUSD: 0.0001, GBPUSD: 0.0001, AUDUSD: 0.0001, USDCHF: 0.0001, USDCAD: 0.0001, USDJPY: 0.01, GBPJPY: 0.01, USOIL: 0.01, XAUUSD: 0.1, XAGUSD: 0.01, BTCUSD: 1, ETHUSD: 0.1, SOLUSD: 0.1, DXY: 0.01, US30: 1, US30_X10: 1, US500: 1, US500_X100: 1, USTEC: 1, USTEC_X100: 1, NAS100: 1, SPX500: 1, DE30: 1, UK100: 1, GER40: 1, FR40: 1, AUS200: 1, STOXX50: 1, JP225: 1 };
const PIP_DISPLAY = {}; // v278: satu definisi pip semua lapis (BTC 1 pip = 1.0)
const pipOf = (s, d) => PIP[s] ?? Math.pow(10, -(d - 1));
const pipScaleOf = s => PIP_DISPLAY[s] ?? 1;
const isGold = s => s === 'XAUUSD' || s === 'XAUUSDX';
const FOREX_SYMS = new Set(['EURUSD', 'GBPUSD', 'USDJPY', 'GBPJPY', 'AUDUSD', 'USDCAD', 'USDCHF', 'NZDUSD', 'EURJPY', 'EURGBP', 'AUDJPY', 'CHFJPY']);
const isForex = s => FOREX_SYMS.has(s);

function normSymbol(raw) {
  let s = String(raw || 'XAUUSD').toUpperCase().trim();
  if (s.includes(':')) s = s.split(':').pop();
  if (s.includes('/')) s = s.replace(/\//g, '');
  s = s.replace(/\.(ECN|PRO|RAW|STD|M|C|I|X|R|MICRO|CENT)$/i, '');
  s = s.replace(/[^A-Z0-9_]/g, '');
  s = s.replace(/(ECN|PRO|RAW|STD|MICRO|CENT|CASH)$/i, '');
  if (/^[A-Z]{6}[MCIX]$/.test(s) && !['USTEC','US500','JP225','DE30'].includes(s)) s = s.slice(0, 6);
  if (s === 'GOLD' || s === 'XAU' || s === 'XAUUSDT' || s === 'XAUUSDX' || s === 'XAUUSDM') return 'XAUUSD';
  if (s === 'SILVER' || s === 'XAG' || s === 'XAGUSDT' || s === 'XAGUSDX') return 'XAGUSD';
  if (s === 'BTC' || s === 'BITCOIN' || s === 'BTCUSDT' || s === 'XBTUSD') return 'BTCUSD';
  if (s === 'ETH' || s === 'ETHEREUM' || s === 'ETHUSDT') return 'ETHUSD';
  if (s === 'NAS100' || s === 'NDX' || s === 'NDX100' || s === 'US100' || s === 'NASDAQ' || s === 'USTEC100') return 'USTEC';
  if (s === 'DJ30' || s === 'DJI' || s === 'DOW' || s === 'WS30' || s === 'US30CASH') return 'US30';
  if (s === 'SPX500' || s === 'SP500' || s === 'SPX' || s === 'US500CASH') return 'US500';
  if (s === 'GER40' || s === 'GER30' || s === 'DE40' || s === 'DAX' || s === 'DAX40') return 'DE30';
  if (s === 'JPN225' || s === 'NI225' || s === 'NIKKEI' || s === 'NIKKEI225' || s === 'J225') return 'JP225';
  return s || 'XAUUSD';
}

const TFMS = { m1: 6e4, m5: 3e5, m15: 9e5, m30: 18e5, h1: 36e5, h4: 144e5, d1: 864e5 };
const TFIV = { m1: '1m', m5: '5m', m15: '15m', m30: '30m', h1: '1h', h4: '4h', d1: '1d' };
const TFSPAN = { m1: [1, 'minute', 1], m5: [5, 'minute', 5], m15: [15, 'minute', 15], m30: [30, 'minute', 30], h1: [1, 'hour', 60], h4: [4, 'hour', 240], d1: [1, 'day', 1440] };

const TF_ROLE = {
  Scalping: { htf: 'm15', mtf: 'm5', ltf: 'm5', exec: null },
  Intraday: { htf: 'h4', mtf: 'm15', ltf: 'm5', exec: null },
  Swing:    { htf: 'd1', mtf: 'h1', ltf: 'm30', exec: null },
};
const SL_REF = {
  Scalping: { atrTf: 'm5', swingTf: 'm5', win: 10, smooth: true },
  Intraday: { atrTf: 'm15', swingTf: 'm15', win: 8, smooth: false },
  Swing:    { atrTf: 'h1', swingTf: 'h1', win: 8, smooth: false },
};
const NEED = {
  Scalping: ['d1', 'h4', 'h1', 'm30', 'm15', 'm5', 'm1'],
  Intraday: ['d1', 'h4', 'h1', 'm30', 'm15', 'm5'],
  Swing:    ['d1', 'h4', 'h1', 'm30', 'm15'],
};
const MINB = { m1: 80, m5: 50, m15: 40, m30: 35, h1: 35, h4: 25, d1: 20 };
const EXPMS = { Scalping: 30 * 6e4, Intraday: 480 * 6e4, Swing: 5760 * 6e4 };
const PROX = { Scalping: 50, Intraday: 80, Swing: 200 };
const MIN_ZONE_WIDTH = { Scalping: 20, Intraday: 20, Swing: 30 };
const RULES = {
  Scalping: { gMin: 30, gMax: 80, bMin: 0.004, bMax: 0.010 },
  Intraday: { gMin: 50, gMax: 150, bMin: 0.005, bMax: 0.014 },
  Swing:    { gMin: 100, gMax: 350, bMin: 0.01, bMax: 0.025 },
};
const TP_MULT = [1.2, 2.0, 3.0];
const COOLDOWN = 3e5;

const cache = new Map();
const outcomes = new Map();
const stories = new Map();
const visionCache = new Map();
let lastVision = { status: 'idle', err: '', model: VIS_MODELS[0] || 'gpt-6.2-sol' };
const isNum = v => v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));
const num = (v, f = 0) => (isNum(v) ? Number(v) : f);
const tsMs = t => (t < 1e12 ? t * 1000 : t);
const closed = (c, ms) => (Array.isArray(c) && c.length && Date.now() < tsMs(c[c.length - 1].t) + ms ? c.slice(0, -1) : (c || []));
const iso = d => d.toISOString().slice(0, 10);
const dw = d => (d === 1 ? 'bullish' : d === -1 ? 'bearish' : 'netral');
const buildTPs = (e, dir, r) => (!(r > 0) || !Number.isFinite(e)) ? [e, e, e] : TP_MULT.map(m => e + dir * r * m);

function enforceSide(s) {
  if (!s || typeof s !== 'object') return s;
  if (s.signal !== 'BUY' && s.signal !== 'SELL') return s;
  const dir = s.signal === 'BUY' ? 1 : -1;
  const dec = Number.isInteger(s.dec) ? s.dec : (DEC[s.symbol] ?? 2);
  const pip = Number(s.pip) > 0 ? Number(s.pip) : pipOf(s.symbol, dec);
  const f = v => Number(Number(v).toFixed(dec));
  const e = f(Number(s.entry));
  if (!Number.isFinite(e) || e <= 0) return s;
  s.entry = e;
  s.entryPrice = e;
  let sl = f(Number(s.sl));
  const minEnfPip = isForex(s.symbol) ? 6 : (s.symbol === 'BTCUSD' ? 120 : (s.symbol === 'ETHUSD' ? 60 : 10));
  const defEnfPip = isForex(s.symbol) ? 15 : (s.symbol === 'BTCUSD' ? 200 : (s.symbol === 'ETHUSD' ? 100 : 30));
  let slRepaired = false;
  if (!Number.isFinite(sl) || (dir === 1 ? sl >= e : sl <= e) || Math.abs(e - sl) < minEnfPip * pip) {
    sl = f(e - dir * defEnfPip * pip);
    s.sl = sl;
    slRepaired = true;
  }
  const r = Math.abs(e - sl) || defEnfPip * pip;
  s.riskPips = Math.max(1, Math.round((r / pip) * pipScaleOf(s.symbol)));
  const raw = [Number(s.tp1), Number(s.tp2), Number(s.tp3)];
  const mults = (Array.isArray(s.rr) && s.rr.length === 3) ? s.rr : [1, 1.5, 2];
  // v278 satu sumber angka: TP yang geometrinya sah dipertahankan apa adanya
  // (termasuk TP yang sengaja dibatasi sebelum dinding zona lawan).
  const fixed = raw.map((v, i) => {
    const ok = Number.isFinite(v) && (dir === 1 ? v > e : v < e);
    return ok ? f(v) : f(e + dir * r * mults[i]);
  });
  for (let i = 1; i < 3; i++) {
    if (dir === 1 ? fixed[i] <= fixed[i - 1] : fixed[i] >= fixed[i - 1]) {
      fixed[i] = f(fixed[i - 1] + dir * r * 0.8);
    }
  }
  s.tp1 = fixed[0];
  s.tp2 = fixed[1];
  s.tp3 = fixed[2];
  s.tp4 = null;
  s.tp5 = null;
  s.tpCount = 3;
  return s;
}

function norm3TP(s) {
  if (!s || typeof s !== 'object') return s;
  s.tp4 = null; s.tp5 = null; s.tpCount = 3;
  if (Array.isArray(s.tpHits)) s.tpHits = s.tpHits.filter(n => n <= 3);
  if (s.maxTpHit > 3) s.maxTpHit = 3;
  return enforceSide(s);
}

function sanitizeCandles(rows, atrRef, mult = 5) {
  if (!Array.isArray(rows) || rows.length < 2) return rows;
  const maxRange = atrRef * mult;
  if (!(maxRange > 0)) return rows;
  const out = [];
  for (let i = 0; i < rows.length; i++) {
    const c = rows[i], range = c.h - c.l;
    if (range > maxRange && i < rows.length - 1) {
      const prev = out[out.length - 1] || c;
      out.push({ t: c.t, o: prev.c, h: Math.max(prev.c, c.c), l: Math.min(prev.c, c.c), c: c.c });
      continue;
    }
    if (out.length && c.t <= out[out.length - 1].t) continue;
    out.push(c);
  }
  return out;
}

function synthCandles(price, pip, stepMs = 6e4, count = 45) {
  const now = Date.now();
  const out = [];
  let cur = price - 8 * pip;
  for (let i = count; i >= 1; i--) {
    const t = now - i * stepMs;
    const step = ((i % 4) - 1) * pip * 1.5;
    const o = cur;
    const c = cur + step;
    out.push({ t, o, h: Math.max(o, c) + pip * 2, l: Math.min(o, c) - pip * 2, c });
    cur = c;
  }
  out.push({ t: now, o: cur, h: Math.max(cur, price) + pip, l: Math.min(cur, price) - pip, c: price });
  return out;
}

async function httpJson(url, opt = {}, ms = 8000) {
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { ...opt, signal: ac.signal });
    const txt = await r.text();
    let data = null;
    try { data = JSON.parse(txt); } catch {}
    return { ok: r.ok, status: r.status, data, text: txt };
  } finally { clearTimeout(t); }
}

const KV_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const kvOn = !!(KV_URL && KV_TOKEN);
async function kvCmd(args, ms = 4000) {
  if (!kvOn) return null;
  try {
    const r = await httpJson(KV_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + KV_TOKEN, 'Content-Type': 'application/json' }, body: JSON.stringify(args) }, ms);
    return r.ok ? (r.data && r.data.result !== undefined ? r.data.result : null) : null;
  } catch { return null; }
}
const sigKey = (s, st) => 'sig:' + s + '|' + st;
const isValidStoredSig = x => x && typeof x === 'object' && (x.signal === 'BUY' || x.signal === 'SELL') && x.status !== 'STANDBY' && x.status !== 'CANCELLED' && Number(x.entry) > 0 && Number(x.sl) > 0 && Number(x.entry) !== Number(x.sl);

async function loadSignal(sym, style) {
  const raw = await kvCmd(['GET', sigKey(sym, style)]);
  if (raw == null) return null;
  try {
    const j = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return isValidStoredSig(j) ? j : null;
  } catch { return null; }
}
async function saveSignal(sig) {
  if (!kvOn || !isValidStoredSig(sig) || !sig.symbol || !sig.style) return;
  const ttl = Math.max(60, Math.ceil(((Number(sig.expiresAt) || Date.now() + 18e5) - Date.now()) / 1000));
  try { await kvCmd(['SET', sigKey(sig.symbol, sig.style), JSON.stringify(sig), 'EX', String(ttl)]); } catch {}
}
async function dropSignal(sym, style) { if (kvOn) { try { await kvCmd(['DEL', sigKey(sym, style)]); } catch {} } }
async function saveOutcome(key, oc) {
  outcomes.set(key, oc);
  // v278: outcome disimpan 7 hari (bukan TTL 300 detik) untuk label/cooldown arah yang baru SL.
  if (kvOn) { try { await kvCmd(['SET', 'oc:' + key, JSON.stringify(oc), 'EX', String(7 * 86400)]); } catch {} }
}
async function loadOutcome(key) {
  if (outcomes.has(key)) return outcomes.get(key);
  if (!kvOn) return null;
  try {
    const raw = await kvCmd(['GET', 'oc:' + key]);
    const j = raw == null ? null : (typeof raw === 'string' ? JSON.parse(raw) : raw);
    if (j && typeof j === 'object') { outcomes.set(key, j); return j; }
  } catch {}
  return null;
}
const pickPrev = (a, b) => {
  if (!isValidStoredSig(a)) return isValidStoredSig(b) ? b : null;
  if (!isValidStoredSig(b)) return a;
  const sc = x => Math.max(Number(x.lastTickAt) || 0, Number(x.createdAt) || 0);
  return sc(b) > sc(a) ? b : a;
};

function clean(rows) {
  if (!Array.isArray(rows)) return [];
  // Elemen null/undefined/format array [t,o,h,l,c] dinormalisasi, bukan crash .h.
  return rows.map(c => {
    if (Array.isArray(c)) return { t: Number(c[0]), o: Number(c[1]), h: Number(c[2]), l: Number(c[3]), c: Number(c[4]) };
    if (!c || typeof c !== 'object') return null;
    return { t: Number(c.t ?? c.time), o: Number(c.o ?? c.open), h: Number(c.h ?? c.high), l: Number(c.l ?? c.low), c: Number(c.c ?? c.close) };
  }).filter(c => c && [c.t, c.o, c.h, c.l, c.c].every(Number.isFinite)).sort((a, b) => a.t - b.t);
}

// ── Receiver data SignalZ: provenance, freshness, verifikasi silang ──
const RX_MAX_AGE_SEC = { m1: 180, m5: 900, m15: 2700, m30: 5400, h1: 10800, h4: 43200, d1: 259200 };
const RX_CORE_TFS = { Scalping: ['h1', 'm15', 'm5'], Intraday: ['h4', 'h1', 'm15', 'm5'], Swing: ['d1', 'h4', 'h1'] };
function rxClean(rows) {
  const now = Date.now(), byT = new Map();
  for (const c of clean(rows)) {
    const t = tsMs(c.t);
    if (!(t > 0) || t > now + 60000) continue; // masa depan dibuang
    if (c.h < Math.max(c.o, c.c, c.l) || c.l > Math.min(c.o, c.c, c.h)) continue;
    byT.set(t, { ...c, t });
  }
  return [...byT.values()].sort((a, b) => a.t - b.t).slice(-300);
}
function rxMerge(clientRows, serverRows) {
  const byT = new Map();
  for (const c of rxClean(clientRows)) byT.set(c.t, c);
  for (const c of rxClean(serverRows)) byT.set(c.t, c); // server menang timestamp sama
  return [...byT.values()].sort((a, b) => a.t - b.t).slice(-300);
}
function rxTolerance(symbol, price, pip) {
  const base = { XAUUSD: 30, BTCUSD: 150, ETHUSD: 150, XAGUSD: 30 }[symbol];
  return Math.max((base || 30) * pip, Math.abs(price || 0) * 0.0015, pip * 10);
}
function rxDeviation(clientRows, serverRows) {
  const srv = new Map(rxClean(serverRows).map(c => [c.t, c]));
  let worst = 0, compared = 0;
  for (const c of rxClean(clientRows).slice(-30)) {
    const o = srv.get(c.t);
    if (!o) continue;
    compared++;
    worst = Math.max(worst, Math.abs(c.c - o.c));
  }
  return { compared, worst };
}
function rxQuality(data, style, sources, priceCheck) {
  const now = Date.now(), core = RX_CORE_TFS[style] || RX_CORE_TFS.Intraday;
  const timeframes = {}, missingCore = [], staleCore = [], available = [];
  for (const tf of Object.keys(TFMS)) {
    const rows = Array.isArray(data[tf]) ? data[tf] : [];
    const last = rows[rows.length - 1] || null;
    const lastT = last ? tsMs(last.t) : null;
    const ageSec = lastT ? Math.max(0, Math.round((now - lastT) / 1000)) : null;
    const forming = !!(lastT && now < lastT + TFMS[tf]);
    const minBars = MINB[tf] || 20;
    const stale = ageSec != null && ageSec > RX_MAX_AGE_SEC[tf];
    const ok = rows.length >= minBars && !stale;
    timeframes[tf] = {
      source: (sources && sources[tf]) || 'unknown', count: rows.length, minBars,
      lastTimestamp: lastT ? new Date(lastT).toISOString() : null,
      ageSec, maxAgeSec: RX_MAX_AGE_SEC[tf], forming,
      closedCount: forming ? Math.max(0, rows.length - 1) : rows.length,
      stale, ok,
    };
    if (ok) available.push(tf.toUpperCase());
    if (core.includes(tf) && rows.length < minBars) missingCore.push(tf);
    else if (core.includes(tf) && stale) staleCore.push(tf);
  }
  return {
    ok: missingCore.length === 0 && staleCore.length === 0,
    coreTimeframes: core.map(x => x.toUpperCase()), availableTimeframes: available,
    missingCore, staleCore, timeframes, priceCheck: priceCheck || null,
    checkedAt: new Date(now).toISOString(),
  };
}
const __rxIdemMem = globalThis.__rxIdemMem || (globalThis.__rxIdemMem = new Map());
async function tlRows(sym, tf, need) {
  const sp = TFSPAN[tf];
  if (!sp || !TL_KEYS.length) return [];
  const route = isGold(sym) ? ['commodities', 'XAUUSD'] : ['forex', sym];
  if (['BTCUSD', 'ETHUSD', 'SOLUSD', 'XRPUSD', 'BNBUSD'].includes(sym)) route[0] = 'crypto';
  const now = Date.now();
  const win = Math.max(need * 1.3 * sp[2] * 6e4, 6048e5) + 864e5;
  const url = TL_BASE + '/' + route[0] + '/agg/' + route[1] + '/' + sp[0] + '/' + sp[1] + '/' + iso(new Date(now - win)) + '/' + iso(new Date(now + 864e5)) + '?sort=desc&limit=5000';
  for (const k of TL_KEYS.slice(0, 3)) {
    try {
      const r = await httpJson(url, { headers: { 'x-api-key': k } }, 6000);
      if (r.ok && r.data) return clean(Array.isArray(r.data) ? r.data : (r.data.results || [])).slice(-need);
    } catch {}
  }
  return [];
}
function atr(rows, n = 14) {
  if (!Array.isArray(rows) || rows.length < n + 1) return 0;
  const tr = i => Math.max(rows[i].h - rows[i].l, Math.abs(rows[i].h - rows[i - 1].c), Math.abs(rows[i].l - rows[i - 1].c));
  let a = 0;
  for (let i = 1; i <= n; i++) a += tr(i);
  a /= n;
  for (let i = n + 1; i < rows.length; i++) a = (a * (n - 1) + tr(i)) / n;
  return a;
}
function sessionAtr(rows, sess, symbol) {
  if (!Array.isArray(rows) || rows.length < 5) return 0;
  const same = rows.filter(c => sessionOf(tsMs(c.t), symbol).key === sess.key);
  const calc = same.length >= 5 ? same : rows.slice(-5);
  return atr(calc) || 0;
}
function internal(rows, lb = 60) {
  const o = { dir: 0, ev: '', fresh: false, displaced: false };
  if (!Array.isArray(rows) || rows.length < 25) return o;
  const a = rows.slice(-lb);
  const n = a.length;
  const at = atr(a) || 1;
  const hs = [], ls = [];
  for (let i = 2; i < n - 2; i++) {
    let ih = true, il = true;
    for (let j = i - 2; j <= i + 2; j++) { if (j === i) continue; if (a[j].h >= a[i].h) ih = false; if (a[j].l <= a[i].l) il = false; }
    if (ih) hs.push([i, a[i].h]);
    if (il) ls.push([i, a[i].l]);
  }
  let tr = 0, ev = '', bi = -1, disp = false, pi = 0, pj = 0;
  for (let i = 4; i < n; i++) {
    while (pi < hs.length && hs[pi][0] < i - 2) pi++;
    while (pj < ls.length && ls[pj][0] < i - 2) pj++;
    const ph = pi > 0 ? hs[pi - 1][1] : null;
    const pl = pj > 0 ? ls[pj - 1][1] : null;
    const c = a[i].c;
    const body = Math.abs(a[i].c - a[i].o);
    if (ph != null && c > ph) { ev = tr === -1 ? 'CHOCH_UP' : 'BOS_UP'; tr = 1; bi = i; disp = body >= 1.2 * at; }
    else if (pl != null && c < pl) { ev = tr === 1 ? 'CHOCH_DOWN' : 'BOS_DOWN'; tr = -1; bi = i; disp = body >= 1.2 * at; }
  }
  o.ev = ev; o.dir = tr; o.fresh = tr !== 0 && bi >= n - 12; o.displaced = disp;
  return o;
}
function ranging(rows, lb = 30, tf = 'M30') {
  if (!Array.isArray(rows) || rows.length < lb) return null;
  const a = rows.slice(-lb);
  const hi = Math.max(...a.map(c => c.h)), lo = Math.min(...a.map(c => c.l));
  const h = hi - lo;
  if (!(h > 0)) return null;
  if (internal(a, lb).fresh) return null;
  const nH = a.filter(c => c.h >= hi - 0.15 * h).length;
  const nL = a.filter(c => c.l <= lo + 0.15 * h).length;
  if (nH >= 2 && nL >= 2) return { hi, lo, h, pos: (a[a.length - 1].c - lo) / h, tf };
  return null;
}
function getPDZone(rows, lb = 60) {
  if (!Array.isArray(rows) || rows.length < 10) return null;
  const a = rows.slice(-lb);
  const hi = Math.max(...a.map(c => c.h)), lo = Math.min(...a.map(c => c.l));
  const range = hi - lo;
  if (range <= 0) return null;
  return { hi, lo, range };
}
function gaps(rows, lb = 40) {
  const out = [];
  if (!Array.isArray(rows) || rows.length < 3) return out;
  const a = rows.slice(-lb);
  for (let i = 1; i < a.length - 1; i++) {
    if (a[i - 1].h < a[i + 1].l) out.push({ lo: a[i - 1].h, hi: a[i + 1].l, side: 'demand', kind: 'FVG bull' });
    if (a[i - 1].l > a[i + 1].h) out.push({ lo: a[i + 1].h, hi: a[i - 1].l, side: 'supply', kind: 'FVG bear' });
  }
  return out;
}
function zonesFromRows(rows, tfLabel, ctx, style, lb = 90) {
  if (!Array.isArray(rows) || rows.length < 12) return [];
  const a = rows.slice(-lb);
  const at = atr(a) || ctx.pip * 10;
  const minW = (MIN_ZONE_WIDTH[style] || 20) * ctx.pip;
  const raw = gaps(a, 60).map(g => ({ ...g, tf: tfLabel }));
  for (let i = 1; i < a.length - 1; i++) {
    const nx = a[i + 1];
    if (Math.abs(nx.c - nx.o) < 1.2 * at) continue;
    const up = nx.c > nx.o, pv = a[i];
    if (up && pv.c < pv.o) raw.push({ tf: tfLabel, kind: 'Demand OB', lo: pv.l, hi: pv.h, side: 'demand' });
    if (!up && pv.c > pv.o) raw.push({ tf: tfLabel, kind: 'Supply OB', lo: pv.l, hi: pv.h, side: 'supply' });
  }
  const dist = z => (z.lo >= ctx.price ? z.lo - ctx.price : ctx.price - z.hi);
  const kept = [];
  for (const z of raw.sort((x, y) => dist(x) - dist(y))) {
    if (!(z.hi > z.lo)) continue;
    if (z.hi - z.lo < minW) continue;
    if ((z.hi - z.lo) / ctx.price > 0.03) continue;
    if (kept.some(k => k.side === z.side && !(z.hi < k.lo || z.lo > k.hi))) continue;
    kept.push(z);
    if (kept.length >= 6) break;
  }
  return kept;
}
const SMC_TF_LABEL = { '1m': 'M1', '5m': 'M5', '15m': 'M15', '30m': 'M30', '1h': 'H1', '4h': 'H4', '1d': 'D1' };
// Zona dari SMC Live Map (browser) = sumber resmi zona untuk analisa AI
function buildLiveZones(smc, price, pip) {
  const out = [];
  if (!smc || typeof smc !== 'object') return out;
  for (const iv of Object.keys(SMC_TF_LABEL)) {
    const b = smc[iv];
    if (!b || !Array.isArray(b.zones)) continue;
    for (const z of b.zones.slice(0, 12)) {
      const lo = Number(z.lo), hi = Number(z.hi);
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || !(hi > lo)) continue;
      if (z.side !== 'demand' && z.side !== 'supply') continue;
      const _tfLbl = SMC_TF_LABEL[iv];
      const _zid = `${_tfLbl}:${z.side}:${lo.toFixed(4)}-${hi.toFixed(4)}:${String(z.kind || 'ZONE').slice(0, 12)}`;
      out.push({ lo, hi, side: z.side, kind: String(z.kind || 'ZONE').slice(0, 20), tf: _tfLbl, zone_id: _zid, strength: null, touches: null, status: 'unverified', verified: false, source: 'browser-unverified', live: true });
    }
  }
  return out;
}
function buildLiveLiq(smc) {
  const out = [];
  if (!smc || typeof smc !== 'object') return out;
  for (const iv of Object.keys(SMC_TF_LABEL)) {
    const b = smc[iv];
    if (!b || !Array.isArray(b.liq)) continue;
    for (const p of b.liq.slice(0, 8)) {
      const v = Number(p.p);
      if (Number.isFinite(v) && (p.side === 'BSL' || p.side === 'SSL')) out.push({ tf: SMC_TF_LABEL[iv], side: p.side, p: v, source: 'browser-unverified' });
    }
  }
  return out;
}
// v292: likuiditas BSL/SSL plan bersama dihitung dari candle SERVER saja
// (swing high/low M15/H1/H4 yang belum tersapu), bukan smcLive klien
// pembuat plan, agar data satu user tidak mencemari plan semua user.
function buildServerLiq(data, price) {
  const out = [];
  const tfMap = { m15: 'M15', h1: 'H1', h4: 'H4' };
  for (const [tf, label] of Object.entries(tfMap)) {
    const rows = data && Array.isArray(data[tf]) ? data[tf] : [];
    if (rows.length < 20 || !(price > 0)) continue;
    const { hs, ls } = ctzPivots(rows, 3);
    const idxOf = t => rows.findIndex(r => tsMs(r.t) === tsMs(t));
    const unsweptHigh = hs.filter(x => x.p > price && rows.slice(idxOf(x.t) + 1).every(r => r.h <= x.p)).sort((a, b) => a.p - b.p).slice(0, 3);
    const unsweptLow = ls.filter(x => x.p < price && rows.slice(idxOf(x.t) + 1).every(r => r.l >= x.p)).sort((a, b) => b.p - a.p).slice(0, 3);
    for (const x of unsweptHigh) out.push({ tf: label, side: 'BSL', p: x.p, source: 'server-candles' });
    for (const x of unsweptLow) out.push({ tf: label, side: 'SSL', p: x.p, source: 'server-candles' });
  }
  return out;
}
// v292: bias dari actual vs forecast pasca-rilis. Actual di atas forecast
// umumnya USD menguat (XAU/BTC/ETH tertekan); unemployment/claims terbalik.
function newsActualBias(events, symbol) {
  const parseN = v => { const m = String(v == null ? '' : v).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : NaN; };
  let vote = 0, used = 0;
  for (const e of (Array.isArray(events) ? events : [])) {
    const a = parseN(e.actual), f = parseN(e.forecast);
    if (!Number.isFinite(a) || !Number.isFinite(f) || a === f) continue;
    const inverse = /unemployment|jobless|claims/i.test(String(e.title || ''));
    const usdStrong = inverse ? a < f : a > f;
    vote += usdStrong ? 1 : -1; used++;
  }
  if (!used || vote === 0) return null;
  const usdStrong = vote > 0;
  const sym = String(symbol || '').toUpperCase();
  const pairBull = /^(XAU|BTC|ETH|XAG)/.test(sym) ? !usdStrong : usdStrong;
  return { bias: pairBull ? 'BULLISH' : 'BEARISH', usdStrong, eventsUsed: used };
}

// ── V269: UNIFIED STYLE CONFIG, TOP-DOWN HTF REGIME, CE 50% SINGLE-SOURCE ZONE & SHARED NEWS ENGINE ──
const V269_STYLE_CFG = {
  // v278: buffer/SL/jarak entry berbasis ATR per style (berlaku XAU/BTC/ETH), bukan pip warisan gold.
  Scalping: { primaryTf: 'M5',  nextTf: 'M15', allowedTfs: ['M5', 'M15', 'H1'], htfRef: ['M15', 'H1'], bufPips: 10, atrBuf: 0.18, slMinAtr: 0.9, slMaxAtr: 2.2, entryMinAtr: 0.15, entryMaxAtr: 1.2, ltfTfs: ['M1', 'M5'], bounceTfs: ['M1', 'M5', 'M15', 'H1'], rr: [1, 1.5, 2] },
  Intraday: { primaryTf: 'M15', nextTf: 'H1',  allowedTfs: ['M15', 'H1', 'H4'], htfRef: ['H4', 'D1'],  bufPips: 20, atrBuf: 0.25, slMinAtr: 1.15, slMaxAtr: 3.5, entryMinAtr: 0.2, entryMaxAtr: 2.5, ltfTfs: ['M5', 'M15'], bounceTfs: ['M5', 'M15', 'H1', 'H4'], rr: [1, 1.5, 2] },
  Swing:    { primaryTf: 'H4',  nextTf: 'D1',  allowedTfs: ['H4', 'D1', 'H1'],  htfRef: ['D1'],        bufPips: 40, atrBuf: 0.35, slMinAtr: 1.35, slMaxAtr: 5.0, entryMinAtr: 0.3, entryMaxAtr: 3.5, ltfTfs: ['M15', 'H1'], bounceTfs: ['M15', 'H1', 'H4', 'D1'], rr: [1, 1.5, 2] },
};

function v269StyleCfg(style) {
  return V269_STYLE_CFG[style] || V269_STYLE_CFG.Intraday;
}

function v269ZoneMid(z) {
  return (Number(z.lo) + Number(z.hi)) / 2;
}

function v269ClassifyHtfRegime({ style, smcMap, newsPhase, atrRef, price, pdh, pdl }) {
  const np = newsPhase || { phase: 'NONE' };
  const mins = Number(np.minutesToNews);
  if (np.phase === 'PRE_SETUP' || np.phase === 'MACRO' || (Number.isFinite(mins) && mins >= -15 && mins <= 30)) {
    return { regime: 'PRE_NEWS_WINDOW', label: 'PRE_NEWS_WINDOW', detail: `Jendela news aktif (${np.title || 'High-Impact'}, ${Number.isFinite(mins) ? mins + 'm' : np.phase})` };
  }
  if (np.phase === 'WARN_2H' || (Number.isFinite(mins) && mins > 60 && mins <= 720)) {
    return { regime: 'PRE_NEWS_DAY', label: 'PRE_NEWS_DAY', detail: `Hari news besar (${np.title || 'High-Impact'} ${Number.isFinite(mins) ? 'dalam ' + mins + 'm' : 'hari ini'})` };
  }
  const cfg = v269StyleCfg(style);
  const prim = smcMap && smcMap[cfg.primaryTf];
  const htf = smcMap && smcMap[cfg.htfRef[0]];
  const htfTrend = htf ? String(htf.swingTrend || '').toUpperCase() : '';
  const primTrend = prim ? String(prim.swingTrend || '').toUpperCase() : '';
  const htfEv = htf ? String(htf.lastInternalEvent || htf.lastSwingEvent || '') : '';
  const primEv = prim ? String(prim.lastInternalEvent || prim.lastSwingEvent || '') : '';
  const rangeSpan = (Number.isFinite(pdh) && Number.isFinite(pdl) && pdh > pdl) ? (pdh - pdl) : 0;
  const isNarrow = rangeSpan > 0 && atrRef > 0 && rangeSpan < atrRef * 2.2;
  if (isNarrow || (!htfTrend || htfTrend === 'NEUTRAL' || htfTrend === 'SIDEWAYS')) {
    return { regime: 'SIDEWAYS', label: 'SIDEWAYS/RANGING', detail: `HTF ${cfg.htfRef[0]} ranging/sideways` };
  }
  if (/CHoCH/i.test(htfEv)) {
    return { regime: 'REVERSAL', label: 'REVERSAL', detail: `HTF ${cfg.htfRef[0]} terdeteksi ${htfEv}` };
  }
  if (prim && (prim.priceZone === 'DISCOUNT' || prim.priceZone === 'PREMIUM') && /CHoCH/i.test(primEv)) {
    return { regime: 'BOUNCE', label: 'BOUNCE', detail: `Pantulan ${cfg.primaryTf} dari area ${prim.priceZone} (${primEv})` };
  }
  if (primTrend && htfTrend && primTrend !== htfTrend) {
    return { regime: 'PULLBACK', label: 'PULLBACK/RETRACE', detail: `${cfg.primaryTf} ${primTrend} pullback terhadap ${cfg.htfRef[0]} ${htfTrend}` };
  }
  return { regime: 'CONTINUATION', label: 'CONTINUATION', detail: `${cfg.primaryTf} searah ${cfg.htfRef[0]} (${htfTrend || primTrend || 'BULL/BEAR'})` };
}

function v269FindUnsweptLiq({ liveLiq, dir, price, allowedTfs, pip }) {
  const wantLiq = dir === 1 ? 'SSL' : 'BSL';
  const maxDist = Infinity;
  const cands = (Array.isArray(liveLiq) ? liveLiq : [])
    .filter(p => p && p.side === wantLiq && Number.isFinite(Number(p.p)))
    .filter(p => !allowedTfs || !p.tf || allowedTfs.includes(p.tf))
    .map(p => ({ side: p.side, p: Number(p.p), tf: p.tf || null, dist: Math.abs(Number(p.p) - price) }))
    .filter(p => (dir === 1 ? p.p < price - pip * 1 : p.p > price + pip * 1) && p.dist <= maxDist)
    .sort((a, b) => a.dist - b.dist);
  return cands[0] || null;
}

// ── V269.5 PATCH (SIGNAL Z AI ONLY): NO-WAIT dengan zona real + area pantulan struktural (tanpa NEXT_ZONE_SYNTH) ──
function v269CollectFallbackZones(marketMapPayload, allowedTfs = ['M5', 'M15', 'H1', 'H4', 'D1']) {
  const out = [];
  if (!marketMapPayload || typeof marketMapPayload !== 'object') return out;
  const tfMap = marketMapPayload.tf || {};
  const allowedSet = new Set(Array.isArray(allowedTfs) && allowedTfs.length ? allowedTfs : ['M5', 'M15', 'H1', 'H4', 'D1']);
  for (const tf of Object.keys(tfMap)) {
    const tfUp = String(tf).toUpperCase();
    if (!allowedSet.has(tfUp)) continue;
    const mt = tfMap[tf];
    if (!mt || !mt.zona) continue;
    const bucket = [
      ...(Array.isArray(mt.zona.di_dalam) ? mt.zona.di_dalam : []),
      ...(Array.isArray(mt.zona.di_bawah) ? mt.zona.di_bawah : []),
      ...(Array.isArray(mt.zona.di_atas) ? mt.zona.di_atas : []),
    ];
    for (const z of bucket) {
      if (!z) continue;
      if (z.reaksi && String(z.reaksi.prediksi || '').toUpperCase() === 'TEMBUS') continue;
      if (String(z.status || '').toLowerCase() === 'terisi_penuh') continue;
      const side = String(z.peran || '').toLowerCase();
      if (side !== 'demand' && side !== 'supply') continue;
      const lo = Number(z.bawah), hi = Number(z.atas);
      if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) continue;
      const kind = String(z.jenis || z.tipe || 'ZONE').toUpperCase();
      out.push({
        lo, hi, side, tf: tfUp, kind,
        zone_id: `${tfUp}:${side}:${lo.toFixed(4)}-${hi.toFixed(4)}:mm`,
        kekuatan: Number(z.kekuatan || 0),
        status: String(z.status || ''),
        reaksi: z.reaksi && z.reaksi.prediksi ? String(z.reaksi.prediksi) : '',
        source: 'MARKET_MAP',
      });
    }
  }
  return out;
}

// Kumpulkan area pantulan nyata dari struktur (MSNR, Swing H/L, Prev H/L, Dealing Range, PDH/PDL, Pivot R/S, EQH/EQL)
function v269CollectBounceAreas({ marketMapPayload, smcMap, extraLevels, dir, price, allowedTfs, pip, atrRef }) {
  const out = [];
  const wantSide = dir === 1 ? 'demand' : 'supply';
  const half = Math.max(pip * 4, (atrRef || pip * 12) * 0.15);
  const minDist = Math.max(pip * 3, 1e-9);
  const tfs = (Array.isArray(allowedTfs) && allowedTfs.length ? allowedTfs : ['M15', 'H1', 'H4']).map(t => String(t).toUpperCase());

  const pushLevel = (pxRaw, tf, kind, prio = 50) => {
    const px = Number(pxRaw);
    if (!Number.isFinite(px) || px <= 0) return;
    if (dir === 1 ? (px >= price - minDist) : (px <= price + minDist)) return;
    out.push({
      lo: px - half,
      hi: px + half,
      side: wantSide,
      tf: tf || 'H1',
      kind,
      zone_id: `${tf || 'H1'}:${wantSide}:${kind}:${px.toFixed(2)}:bounce`,
      kekuatan: prio,
      status: 'fresh',
      reaksi: 'BOUNCE_LEVEL',
      source: 'BOUNCE_AREA',
    });
  };

  // 1. marketMapPayload levels
  if (marketMapPayload && marketMapPayload.tf) {
    for (const tk of tfs) {
      const mt = marketMapPayload.tf[tk];
      if (!mt) continue;
      if (mt.level_acuan) {
        pushLevel(dir === 1 ? mt.level_acuan.low_sebelumnya : mt.level_acuan.high_sebelumnya, tk, dir === 1 ? 'PREV_LOW' : 'PREV_HIGH', 72);
      }
      if (mt.dealing_range) {
        pushLevel(dir === 1 ? mt.dealing_range.low : mt.dealing_range.high, tk, dir === 1 ? 'RANGE_LOW' : 'RANGE_HIGH', 70);
        pushLevel(mt.dealing_range.eq, tk, 'RANGE_EQ', 55);
      }
      if (mt.strong_weak && mt.strong_weak.strong && Number.isFinite(Number(mt.strong_weak.strong.harga))) {
        pushLevel(mt.strong_weak.strong.harga, tk, 'STRONG_SWING', 78);
      }
      if (Array.isArray(mt.likuiditas_belum_terambil)) {
        mt.likuiditas_belum_terambil.forEach(eq => pushLevel(eq && eq.level, tk, eq && eq.jenis ? String(eq.jenis).toUpperCase() : 'LIQ_LEVEL', 64));
      }
    }
  }

  // 2. smcMap structural OB/FVG, MSNR, swing pivots, EQH/EQL
  if (smcMap) {
    for (const tk of tfs) {
      const m = smcMap[tk];
      if (!m) continue;
      const obs = dir === 1
        ? [...(m.internalDemandOB || []), ...(m.swingDemandOB || []), ...(m.bullFVG || [])]
        : [...(m.internalSupplyOB || []), ...(m.swingSupplyOB || []), ...(m.bearFVG || [])];
      for (const z of obs) {
        if (!z) continue;
        const lo = Number(z.lo), hi = Number(z.hi);
        if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) continue;
        const mid = (lo + hi) / 2;
        if (dir === 1 ? (mid >= price - minDist) : (mid <= price + minDist)) continue;
        out.push({
          lo, hi, side: wantSide, tf: tk, kind: 'SMC_POI',
          zone_id: `${tk}:${wantSide}:SMC_POI:${mid.toFixed(2)}:bounce`,
          kekuatan: 80, status: 'fresh', reaksi: 'BOUNCE_LEVEL', source: 'BOUNCE_AREA',
        });
      }
      const msnrs = dir === 1 ? (m.msnrV || []) : (m.msnrA || []);
      msnrs.forEach(x => pushLevel(x && x.price, tk, dir === 1 ? 'MSNR_V' : 'MSNR_A', 76));
      const pivs = dir === 1 ? (m.pivotLows || []) : (m.pivotHighs || []);
      pivs.forEach(p => pushLevel(p, tk, dir === 1 ? 'SWING_LOW' : 'SWING_HIGH', 66));
      const eqs = dir === 1 ? (m.eql || []) : (m.eqh || []);
      eqs.forEach(e => pushLevel(e && e.price != null ? e.price : e, tk, dir === 1 ? 'EQL' : 'EQH', 65));
    }
  }

  // 3. Key daily/pivot levels (PDH/PDL, R1-R3 / S1-S3)
  if (extraLevels) {
    pushLevel(dir === 1 ? extraLevels.pdl : extraLevels.pdh, 'D1', dir === 1 ? 'PDL' : 'PDH', 79);
    if (extraLevels.pivot_levels) {
      const pv = extraLevels.pivot_levels;
      const keys = dir === 1 ? ['S1', 'S2', 'S3'] : ['R1', 'R2', 'R3'];
      keys.forEach((k, i) => pushLevel(pv[k], 'D1', `PIVOT_${k}`, 74 - i * 3));
    }
  }

  return out;
}

// ── V269.6: LIVE AREA MAP PER TIMEFRAME (BADGE SIGNAL Z) + SIMULASI SKENARIO ──
function v269BuildLiveAreaMap({ liveZones = [], marketMapPayload = null, smcMap = null, extraLevels = null, price = 0, dec = 2 }) {
  const tfs = ['M1', 'M5', 'M15', 'M30', 'H1', 'H4', 'D1'];
  const r = (v) => Number.isFinite(Number(v)) ? Number(Number(v).toFixed(dec)) : null;
  const px = Number(price || 0);
  const byDist = (arr, midFn) => arr
    .filter(x => x && Number.isFinite(Number(midFn(x))))
    .sort((a, b) => Math.abs(Number(midFn(a)) - px) - Math.abs(Number(midFn(b)) - px));

  const pivotBase = (extraLevels && extraLevels.pivot_levels) ? extraLevels.pivot_levels : {};
  const pivotObj = {
    P: r(pivotBase.P),
    S1: r(pivotBase.S1), S2: r(pivotBase.S2), S3: r(pivotBase.S3),
    R1: r(pivotBase.R1), R2: r(pivotBase.R2), R3: r(pivotBase.R3),
    PDH: r(extraLevels && extraLevels.pdh),
    PDL: r(extraLevels && extraLevels.pdl),
  };

  const out = {};
  for (const tf of tfs) {
    const m = smcMap && smcMap[tf] ? smcMap[tf] : null;
    const mt = marketMapPayload && marketMapPayload.tf && marketMapPayload.tf[tf] ? marketMapPayload.tf[tf] : null;

    // Combine Chart-Z live zones + market_map zones + smcMap OB zones
    const demandRaw = [];
    const supplyRaw = [];
    const fvgBull = [];
    const fvgBear = [];

    for (const z of (Array.isArray(liveZones) ? liveZones : [])) {
      if (!z || String(z.tf || '').toUpperCase() !== tf) continue;
      const lo = r(z.lo), hi = r(z.hi);
      if (lo == null || hi == null || hi <= lo) continue;
      const item = { lo, hi, kind: String(z.kind || 'ZONE').toUpperCase(), status: 'unverified', kekuatan: null, verified: false, source: 'browser-unverified' };
      if (String(z.side || '').toLowerCase() === 'demand') demandRaw.push(item);
      if (String(z.side || '').toLowerCase() === 'supply') supplyRaw.push(item);
    }

    if (mt && mt.zona) {
      const allZ = [
        ...(Array.isArray(mt.zona.di_dalam) ? mt.zona.di_dalam : []),
        ...(Array.isArray(mt.zona.di_bawah) ? mt.zona.di_bawah : []),
        ...(Array.isArray(mt.zona.di_atas) ? mt.zona.di_atas : []),
      ];
      for (const z of allZ) {
        if (!z) continue;
        const lo = r(z.bawah), hi = r(z.atas);
        if (lo == null || hi == null || hi <= lo) continue;
        const kind = String(z.jenis || z.tipe || 'ZONE').toUpperCase();
        const item = { lo, hi, kind, status: String(z.status || ''), kekuatan: Number(z.kekuatan || 0), reaksi: z.reaksi && z.reaksi.prediksi ? String(z.reaksi.prediksi) : '', source: 'MARKET_MAP' };
        if (z.peran === 'demand') demandRaw.push(item);
        if (z.peran === 'supply') supplyRaw.push(item);
        if (kind.includes('FVG')) {
          if (z.peran === 'demand') fvgBull.push(item);
          if (z.peran === 'supply') fvgBear.push(item);
        }
      }
    }

    if (m) {
      for (const z of [...(m.internalDemandOB || []), ...(m.swingDemandOB || [])]) {
        if (z && r(z.lo) != null && r(z.hi) != null) demandRaw.push({ lo: r(z.lo), hi: r(z.hi), kind: 'OB', status: 'smc', kekuatan: 70, source: 'SMC_MAP' });
      }
      for (const z of [...(m.internalSupplyOB || []), ...(m.swingSupplyOB || [])]) {
        if (z && r(z.lo) != null && r(z.hi) != null) supplyRaw.push({ lo: r(z.lo), hi: r(z.hi), kind: 'OB', status: 'smc', kekuatan: 70, source: 'SMC_MAP' });
      }
      for (const z of (m.bullFVG || [])) {
        if (z && r(z.lo) != null && r(z.hi) != null) fvgBull.push({ lo: r(z.lo), hi: r(z.hi), kind: 'FVG', status: 'smc', source: 'SMC_MAP' });
      }
      for (const z of (m.bearFVG || [])) {
        if (z && r(z.lo) != null && r(z.hi) != null) fvgBear.push({ lo: r(z.lo), hi: r(z.hi), kind: 'FVG', status: 'smc', source: 'SMC_MAP' });
      }
    }

    // Deduplicate overlapping zones with nearly identical lo/hi
    const dedupZ = (list) => {
      const seen = new Set();
      return byDist(list, z => (z.lo + z.hi) / 2).filter(z => {
        const key = `${z.lo.toFixed(Math.max(0, dec - 1))}:${z.hi.toFixed(Math.max(0, dec - 1))}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    };

    // Support / Resistance & Liquidity
    const supRaw = [];
    const resRaw = [];
    const addSR = (v, label) => {
      const n = r(v);
      if (n == null || n <= 0) return;
      if (n < px) supRaw.push({ price: n, label });
      else if (n > px) resRaw.push({ price: n, label });
    };
    if (mt && mt.level_acuan) {
      addSR(mt.level_acuan.low_sebelumnya, `Prev Low ${tf}`);
      addSR(mt.level_acuan.high_sebelumnya, `Prev High ${tf}`);
    }
    if (mt && mt.dealing_range) {
      addSR(mt.dealing_range.low, `Range Low ${tf}`);
      addSR(mt.dealing_range.high, `Range High ${tf}`);
      addSR(mt.dealing_range.eq, `EQ ${tf}`);
    }
    if (m) {
      (m.pivotLows || []).slice(-4).forEach(p => addSR(p, `Swing Low ${tf}`));
      (m.pivotHighs || []).slice(-4).forEach(p => addSR(p, `Swing High ${tf}`));
      (m.msnrV || []).slice(-3).forEach(x => addSR(x && x.price, `MSNR V ${tf}`));
      (m.msnrA || []).slice(-3).forEach(x => addSR(x && x.price, `MSNR A ${tf}`));
    }
    addSR(pivotObj.S1, 'S1'); addSR(pivotObj.S2, 'S2'); addSR(pivotObj.PDL, 'PDL');
    addSR(pivotObj.R1, 'R1'); addSR(pivotObj.R2, 'R2'); addSR(pivotObj.PDH, 'PDH');

    const dedupSR = (list) => {
      const seen = new Set();
      return byDist(list, x => x.price).filter(x => {
        const key = String(x.price);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }).slice(0, 4);
    };

    const liq = {
      bsl: m ? (m.bsl || []).slice(0, 3).map(l => r(l && l.price != null ? l.price : l)).filter(v => v != null) : [],
      ssl: m ? (m.ssl || []).slice(0, 3).map(l => r(l && l.price != null ? l.price : l)).filter(v => v != null) : [],
      eqh: m ? (m.eqh || []).slice(0, 3).map(l => r(l && l.price != null ? l.price : l)).filter(v => v != null) : [],
      eql: m ? (m.eql || []).slice(0, 3).map(l => r(l && l.price != null ? l.price : l)).filter(v => v != null) : [],
    };

    out[tf] = {
      tf,
      trend: {
        swing: m ? m.swingTrend : null,
        internal: m ? m.internalTrend : null,
        zone: m ? m.priceZone : null,
        lastEvent: m ? (m.lastInternalEvent || m.lastSwingEvent || null) : null,
      },
      demand: dedupZ(demandRaw).slice(0, 3),
      supply: dedupZ(supplyRaw).slice(0, 3),
      fvg: {
        bull: dedupZ(fvgBull).slice(0, 2),
        bear: dedupZ(fvgBear).slice(0, 2),
      },
      support: dedupSR(supRaw),
      resistance: dedupSR(resRaw),
      liquidity: liq,
      pivot: pivotObj,
    };
  }
  return out;
}

function v269BuildScenarioSim({ signal, orderType, entry, sl, tp1, tp2, tp3, price, style, liveAreaTf, dec = 2 }) {
  const isBuy = String(signal || '').toUpperCase() === 'BUY';
  const r = (v) => Number.isFinite(Number(v)) ? Number(v).toFixed(dec) : '-';
  const liqSweepPx = liveAreaTf && liveAreaTf.liquidity
    ? (isBuy
      ? (liveAreaTf.liquidity.ssl[0] ?? liveAreaTf.liquidity.eql[0] ?? null)
      : (liveAreaTf.liquidity.bsl[0] ?? liveAreaTf.liquidity.eqh[0] ?? null))
    : null;
  const oppZone = liveAreaTf
    ? (isBuy ? (liveAreaTf.supply[0] || null) : (liveAreaTf.demand[0] || null))
    : null;
  const flipTarget = oppZone ? `${r(oppZone.lo)}–${r(oppZone.hi)}` : r(sl);
  return [
    {
      name: isBuy ? 'Skenario A — Pullback & Continuation (Utama)' : 'Skenario A — Pullback & Continuation (Utama)',
      bias: isBuy ? 'BUY' : 'SELL',
      trigger: isBuy
        ? `Harga turun menguji ${r(entry)} (${style}) dan bertahan di atas ${r(sl)} dengan rejection/CHoCH LTF.`
        : `Harga naik menguji ${r(entry)} (${style}) dan tertahan di bawah ${r(sl)} dengan rejection/CHoCH LTF.`,
      target: `TP1 ${r(tp1)} → TP2 ${r(tp2)} → TP3 ${r(tp3)}`,
    },
    {
      name: 'Skenario B — Sweep Likuiditas Lalu Pantul',
      bias: isBuy ? 'BUY' : 'SELL',
      trigger: liqSweepPx != null
        ? `Wick menyapu likuiditas ${isBuy ? 'SSL/EQL' : 'BSL/EQH'} @ ${r(liqSweepPx)} lalu close kembali melewati ${r(entry)}.`
        : `Wick menembus tipis area ${r(entry)} menuju batas luar zona tanpa close melewati ${r(sl)}.`,
      target: `Reclaim cepat menuju ${r(tp1)}–${r(tp2)}`,
    },
    {
      name: 'Skenario C — Batal / Flip Arah',
      bias: isBuy ? 'SELL' : 'BUY',
      trigger: isBuy
        ? `Candle close tegas di bawah ${r(sl)} (invalidation terpecah).`
        : `Candle close tegas di atas ${r(sl)} (invalidation terpecah).`,
      target: `Hindari ${signal}; pantau retest/flip menuju area lawan ${flipTarget}.`,
    },
  ];
}

function v269SyncThinkingSteps(steps, lang, summaryLine) {
  if (!Array.isArray(steps) || steps.length < 4) return null;
  const cleaned = steps.map(s => String(s || '').trim()).filter(Boolean);
  if (cleaned.length < 4) return null;
  const idxLast = cleaned.length - 1;
  const prefix = lang === 'en' ? '5. Result & Conclusion' : '5. Hasil & Kesimpulan';
  if (/^5\./.test(cleaned[idxLast])) {
    cleaned[idxLast] = `${prefix}: ${summaryLine}`;
  } else {
    cleaned.push(`${prefix}: ${summaryLine}`);
  }
  return cleaned;
}

function v269ResolveSingleSourceZone({ liveZones, fallbackZones = [], bounceZones = [], liveLiq = [], dir, price, style, pip, atrRef, preferredEntry }) {
  const cfg = v269StyleCfg(style);
  const allowed = Array.isArray(cfg.allowedTfs) && cfg.allowedTfs.length ? cfg.allowedTfs : [cfg.primaryTf, cfg.nextTf];
  const wantSide = dir === 1 ? 'demand' : 'supply';
  const minW = Math.max(pip * 2, 1e-9);

  // Strict TF whitelist per style (e.g. Intraday ONLY M15/H1/H4 — NEVER M5/M1!)
  const filterPool = (arr, sourceTag, skipTfCheck = false) => (Array.isArray(arr) ? arr : [])
    .filter(z =>
      z && z.side === wantSide &&
      (skipTfCheck || !z.tf || allowed.includes(z.tf)) &&
      Number.isFinite(Number(z.lo)) && Number.isFinite(Number(z.hi)) &&
      Number(z.hi) > Number(z.lo) && (Number(z.hi) - Number(z.lo)) >= minW
    )
    .map(z => ({ ...z, source: z.source || sourceTag }));
  const livePool = filterPool(liveZones, 'CHARTZ_LIVE');
  const mmPool = filterPool(fallbackZones, 'MARKET_MAP');
  const bouncePool = filterPool(bounceZones, 'BOUNCE_AREA', true);
  const validSide = (z) => {
    const mid = v269ZoneMid(z);
    return dir === 1 ? mid < price : mid > price;
  };
  // Priority: Chart-Z live zones -> Worker market_map zones -> Real structural bounce areas (PDH/PDL, Pivot, MSNR, Swing, Range)
  const liveValid = livePool.filter(validSide);
  const mmValid = mmPool.filter(validSide);
  const bounceValid = bouncePool.filter(validSide);
  // v278: zona browser unverified TIDAK boleh jadi plan. Hanya zona server
  // terverifikasi (market_map) atau area pantulan struktural server.
  const liveVerifiedValid = liveValid.filter(z => z.verified === true);
  const pool = liveVerifiedValid.length ? livePool.filter(z => z.verified === true) : (mmValid.length ? mmPool : bouncePool);
  const zoneSource = liveVerifiedValid.length ? 'CHARTZ_LIVE' : (mmValid.length ? 'MARKET_MAP' : (bounceValid.length ? 'BOUNCE_AREA' : 'NONE'));
  // Batas jarak entry per style (ATR): kandidat di dalam batas diutamakan;
  // di luar batas hanya dipakai bila tidak ada alternatif (always-signal + penalti label).
  const _atr = atrRef > 0 ? atrRef : pip * 20;
  const _inDist = (z) => { const dd = Math.abs(v269ZoneMid(z) - price); return dd >= _atr * cfg.entryMinAtr && dd <= _atr * cfg.entryMaxAtr; };
  const qRank = (z) => {
    const k = Number(z.kekuatan || 0);
    const freshBonus = String(z.status || '').toLowerCase() === 'fresh' ? 18 : 0;
    const bounceBonus = String(z.reaksi || '').toUpperCase() === 'PANTUL' ? 12 : (String(z.reaksi || '').toUpperCase() === 'SWEEP_LALU_PANTUL' ? 8 : 0);
    return k + freshBonus + bounceBonus;
  };
  const sortDist = (arr) => arr.sort((a, b) => {
    const dA = Math.abs(v269ZoneMid(a) - price);
    const dB = Math.abs(v269ZoneMid(b) - price);
    if (Math.abs(dA - dB) <= Math.max(pip * 15, (atrRef || 0) * 0.5) && (qRank(b) !== qRank(a))) {
      return qRank(b) - qRank(a);
    }
    return dA - dB;
  });
  const byTf = (tf) => { const all = sortDist(pool.filter(z => z.tf === tf && validSide(z))); const inD = all.filter(_inDist); return inD.length ? inD : all; };
  const primList = byTf(cfg.primaryTf);
  const nextList = byTf(cfg.nextTf);
  const anyAll = sortDist(pool.filter(validSide));
  const anyIn = anyAll.filter(_inDist);
  const anyList = anyIn.length ? anyIn : anyAll;

  // Unswept liquidity check: if SSL below (BUY) or BSL above (SELL) exists, prefer a zone BEHIND that liquidity!
  const unsweptLiq = v269FindUnsweptLiq({ liveLiq, dir, price, allowedTfs: allowed, pip });
  const behindLiq = (z) => {
    if (!unsweptLiq) return false;
    const mid = v269ZoneMid(z);
    return dir === 1 ? (mid < unsweptLiq.p) : (mid > unsweptLiq.p);
  };

  let picked = null, escalated = false, ruleId = 'STANDARD', behindLiquidity = false;

  if (unsweptLiq) {
    const liqPrim = primList.filter(behindLiq);
    const liqNext = nextList.filter(behindLiq);
    const liqAny = anyList.filter(behindLiq);
    if (liqPrim.length) { picked = liqPrim[0]; behindLiquidity = true; ruleId = 'LIMIT_BEHIND_LIQUIDITY'; }
    else if (liqNext.length) { picked = liqNext[0]; escalated = true; behindLiquidity = true; ruleId = 'LIMIT_BEHIND_LIQUIDITY'; }
    else if (liqAny.length) { picked = liqAny[0]; escalated = true; behindLiquidity = true; ruleId = 'LIMIT_BEHIND_LIQUIDITY'; }
  }

  if (!picked && Number.isFinite(preferredEntry)) {
    picked = primList.find(z => preferredEntry >= z.lo && preferredEntry <= z.hi) || null;
  }
  if (!picked && primList.length) picked = primList[0];
  if (!picked && nextList.length) { picked = nextList[0]; escalated = true; ruleId = 'NEXT_ZONE'; }
  if (!picked && anyList.length) { picked = anyList[0]; escalated = true; ruleId = 'NEXT_ZONE'; }

  if (!picked && bounceValid.length) {
    // Urutan always-signal: zona utama -> zona TF lanjutan -> pantulan LTF/struktural.
    const bIn = bounceValid.filter(_inDist);
    picked = sortDist(bIn.length ? bIn : bounceValid)[0];
    escalated = true;
    ruleId = 'BOUNCE_AREA_REAL';
  }
  if (!picked && unsweptLiq) {
    // Area pantulan di balik likuiditas belum tersapu (level struktural nyata, bukan sintetis).
    const half = Math.max(pip * 3, _atr * 0.15);
    picked = { lo: unsweptLiq.p - half, hi: unsweptLiq.p + half, side: wantSide, tf: unsweptLiq.tf || cfg.nextTf, kind: 'LIQ_SWEEP_ZONE', kekuatan: 55, status: 'fresh', source: 'BOUNCE_AREA', zone_id: `${unsweptLiq.tf || cfg.nextTf}:${wantSide}:liq` };
    escalated = true;
    behindLiquidity = true;
    ruleId = 'LIMIT_BEHIND_LIQUIDITY';
  }
  if (!picked) {
    // Tidak ada kandidat struktural terverifikasi: jangan mengarang zona.
    // Pemanggil mempertahankan sinyal kandidat lain (AI/fallback) berlabel Fallback.
    return { zone: null, entry: null, lo: null, hi: null, source: 'NONE', escalated: true, behindLiquidity: false, unswept_liq: unsweptLiq, rule_id: 'NO_VERIFIED_ZONE', zone_id: null, setup_kind: 'FALLBACK', setup_label: 'Fallback' };
  }
  const lo = Number(picked.lo), hi = Number(picked.hi);
  // Strictly inside (lo, hi) using CE 50% midpoint
  const entry = v269ZoneMid(picked);
  const resolvedSource = picked.source || zoneSource;
  if (resolvedSource === 'MARKET_MAP' && ruleId === 'STANDARD') ruleId = 'MARKET_MAP_ZONE';
  if (resolvedSource === 'BOUNCE_AREA' && (ruleId === 'STANDARD' || ruleId === 'NEXT_ZONE')) ruleId = 'BOUNCE_AREA_REAL';
  const _isBounce = resolvedSource === 'BOUNCE_AREA' || (cfg.ltfTfs || []).includes(picked.tf) && picked.tf !== cfg.primaryTf;
  const _strength = Number(picked.kekuatan != null ? picked.kekuatan : picked.strength);
  const setup_kind = _isBounce ? 'PANTULAN_LTF' : 'ZONA_UTAMA';
  const _mkCand = (z, srcOverride) => {
    const zlo = Number(z.lo), zhi = Number(z.hi), zEntry = v269ZoneMid(z);
    const zSrc = srcOverride || z.source || zoneSource;
    const zBounce = zSrc === 'BOUNCE_AREA' || ((cfg.ltfTfs || []).includes(z.tf) && z.tf !== cfg.primaryTf);
    const zKind = zBounce ? 'PANTULAN_LTF' : 'ZONA_UTAMA';
    const zStr = Number(z.kekuatan != null ? z.kekuatan : z.strength);
    return {
      zone: z, entry: zEntry, lo: zlo, hi: zhi, source: zSrc,
      rule_id: zSrc === 'BOUNCE_AREA' ? 'BOUNCE_AREA_REAL' : (z.tf === cfg.primaryTf ? 'MARKET_MAP_ZONE' : 'NEXT_ZONE'),
      setup_kind: zKind, setup_label: zKind === 'PANTULAN_LTF' ? 'Pantulan LTF' : 'Zona Utama',
      zone_strength: Number.isFinite(zStr) ? zStr : null,
      zone_touches: Number.isFinite(Number(z.touches)) ? Number(z.touches) : null,
      entry_dist_atr: _atr > 0 ? Number((Math.abs(zEntry - price) / _atr).toFixed(2)) : null,
      entry_out_of_bounds: !_inDist(z),
      zone_id: z.zone_id || `${z.tf}:${z.side}:${zlo.toFixed(4)}-${zhi.toFixed(4)}`
    };
  };
  // v279: daftar kandidat berurutan always-signal untuk penggantian saat fatal:
  // zona utama -> TF lanjutan -> zona lain searah -> pantulan LTF/struktural.
  const _candSeen = new Set();
  const _candidates = [];
  const _pushCand = (z, src) => {
    if (!z) return;
    const c = _mkCand(z, src);
    const key = c.zone_id + '|' + c.entry.toFixed(4);
    if (_candSeen.has(key)) return;
    _candSeen.add(key); _candidates.push(c);
  };
  _pushCand(picked, resolvedSource);
  for (const z of primList) _pushCand(z);
  for (const z of nextList) _pushCand(z);
  for (const z of anyList) _pushCand(z);
  for (const z of sortDist([...bounceValid])) _pushCand(z, 'BOUNCE_AREA');
  return {
    zone: picked, entry, lo, hi, source: resolvedSource, escalated, behindLiquidity, unswept_liq: unsweptLiq,
    rule_id: ruleId,
    setup_kind,
    setup_label: setup_kind === 'PANTULAN_LTF' ? 'Pantulan LTF' : 'Zona Utama',
    zone_strength: Number.isFinite(_strength) ? _strength : null,
    zone_touches: Number.isFinite(Number(picked.touches)) ? Number(picked.touches) : null,
    entry_dist_atr: _atr > 0 ? Number((Math.abs(entry - price) / _atr).toFixed(2)) : null,
    entry_out_of_bounds: !_inDist(picked),
    zone_id: picked.zone_id || `${picked.tf}:${picked.side}:${lo.toFixed(4)}-${hi.toFixed(4)}`,
    candidates: _candidates
  };
}

// v279: cek fatal satu plan. Fatal = kandidat gugur, bukan sekadar penalti,
// selama masih ada kandidat alternatif yang lolos.
function v279SlSafeMin(style, atrRef, pip) {
  const cfg = v269StyleCfg(style);
  const atr = atrRef > 0 ? atrRef : pip * 20;
  return Math.max(pip * 3, atr * cfg.slMinAtr);
}
function v279FatalIssues({ dir, entry, sl, tp1, price, style, atrRef, pip, orderType }) {
  const cfg = v269StyleCfg(style);
  const atr = atrRef > 0 ? atrRef : pip * 20;
  const issues = [];
  const e = Number(entry), s = Number(sl), t1 = Number(tp1), px = Number(price);
  if (![e, s, t1, px].every(Number.isFinite) || e <= 0 || px <= 0) return ['level tidak valid'];
  const risk = Math.abs(e - s), rew = Math.abs(t1 - e);
  if (dir === 1 ? !(s < e && e < t1) : !(s > e && e > t1)) issues.push('geometri SL/entry/TP rusak');
  if (risk > 0 && rew / risk < 1) issues.push('RR TP1 di bawah 1:1');
  if (risk < v279SlSafeMin(style, atr, pip)) issues.push('SL di bawah batas aman ATR ' + style);
  if (risk > Math.max(v279SlSafeMin(style, atr, pip), atr * cfg.slMaxAtr)) issues.push('SL melebihi batas maksimum ATR ' + style);
  if (String(orderType || 'LIMIT').toUpperCase() === 'LIMIT') {
    if (dir === 1 ? e >= px : e <= px) issues.push('entry LIMIT salah sisi harga live');
    if (dir === 1 ? px >= t1 : px <= t1) issues.push('harga live sudah melewati TP1 (entry terlalu jauh)');
    const distAtr = Math.abs(e - px) / atr;
    if (distAtr > cfg.entryMaxAtr) issues.push('jarak entry ' + distAtr.toFixed(2) + 'xATR melebihi batas ' + style + ' ' + cfg.entryMaxAtr + 'xATR');
    if (distAtr < cfg.entryMinAtr) issues.push('jarak entry terlalu dekat harga live');
  }
  return issues;
}

function v269ComputeTradePlan({ dir, orderType, entry, zone, slBufferPx, rr, dec, pip, pipScale, riskTier = 'NORMAL', atrRef = 0, style = 'Intraday', wallPx = null }) {
  if (!Number.isFinite(Number(entry)) || Number(entry) <= 0) return null;
  const f = v => Number(Number(v).toFixed(dec));
  let e = Number(entry);
  if (orderType === 'LIMIT' && zone && Number.isFinite(zone.lo) && Number.isFinite(zone.hi) && zone.hi > zone.lo) {
    const eps = Math.min((zone.hi - zone.lo) * 0.05, Math.max(pip * 0.1, 1e-6));
    if (e <= zone.lo || e >= zone.hi) e = v269ZoneMid(zone);
    e = Math.min(zone.hi - eps, Math.max(zone.lo + eps, e));
  }
  const edge = zone ? (dir === 1 ? Number(zone.lo) : Number(zone.hi)) : (e - dir * slBufferPx);
  const rawSl = dir === 1 ? (edge - slBufferPx) : (edge + slBufferPx);
  const cfgP = v269StyleCfg(style);
  const atrP = atrRef > 0 ? atrRef : Math.max(slBufferPx * 4, pip * 20);
  const minDist = Math.max(pip * 3, atrP * cfgP.slMinAtr);
  const maxDist = Math.max(minDist, atrP * cfgP.slMaxAtr);
  const rawDist = Math.abs(e - rawSl);
  const slDist = Math.min(maxDist, Math.max(minDist, rawDist));
  const sl = f(e - dir * slDist);
  e = f(e);
  const dist = Math.abs(e - sl);
  const [r1, r2, r3] = [1, 1.5, 2]; // v290: TP SignalZ selalu RR 1:1 / 1:1.5 / 1:2 dari R entry-SL final
  let tp1 = f(e + dir * dist * r1);
  let tp2 = f(e + dir * dist * r2);
  let tp3 = f(e + dir * dist * r3);
  // v290: dinding zona lawan TIDAK memotong TP. TP tetap RR 1:1/1:1.5/1:2;
  // dinding yang lebih dekat hanya dicatat sebagai peringatan (penalti di finalizer).
  let tpWallCapped = false;
  const wall = Number(wallPx);
  const tpWallWarning = Number.isFinite(wall) && (dir === 1 ? wall > e && wall < tp3 : wall < e && wall > tp3);
  const tpWallPx = tpWallWarning ? f(wall) : null;
  const riskPips = Math.max(1, Math.round((dist / pip) * (pipScale || 1)));
  return { dir, signal: dir === 1 ? 'BUY' : 'SELL', orderType, fill: orderType === 'MARKET' ? 'NOW' : 'LIMIT', entry: e, sl, tp1, tp2, tp3, riskPips, rr: [r1, r2, r3], riskTier, slCapped: rawDist > maxDist, tpWallCapped, tpWallWarning, tpWallPx, tpRr: [1, 1.5, 2] };
}

function v269DecideNewsReleaseSetup({ symbol, price, pip, dec, pipScale, atrRef, macroBias, liveZones, fallbackZones = [], bounceZones = [], liveLiq, smcMap, newsPhase, d }) {
  const macroStr = String(macroBias || 'NEUTRAL').toUpperCase();
  const macroDir = /BULL/.test(macroStr) ? 1 : /BEAR/.test(macroStr) ? -1 : 0;
  const h1Trend = smcMap && smcMap.H1 ? String(smcMap.H1.swingTrend || '').toUpperCase() : '';
  const m15Trend = smcMap && smcMap.M15 ? String(smcMap.M15.swingTrend || '').toUpperCase() : '';
  const structDir = /BULL/.test(m15Trend) ? 1 : /BEAR/.test(m15Trend) ? -1 : (/BULL/.test(h1Trend) ? 1 : /BEAR/.test(h1Trend) ? -1 : 1);
  const dir = macroDir !== 0 ? macroDir : structDir;

  const liqs = Array.isArray(liveLiq) ? liveLiq : [];
  const hasUnsweptUpper = liqs.some(p => p && p.side === 'BSL' && Number(p.p) > price);
  const hasUnsweptLower = liqs.some(p => p && p.side === 'SSL' && Number(p.p) < price);

  // Detect tight pre-news compression from M15 last 6 bars
  let tightCompression = false;
  const m15 = d && Array.isArray(d.m15) ? d.m15.slice(-6) : [];
  if (m15.length >= 4 && atrRef > 0) {
    const hi = Math.max(...m15.map(c => c.h));
    const lo = Math.min(...m15.map(c => c.l));
    if (hi > lo && (hi - lo) <= atrRef * 1.15) tightCompression = true;
  }
  const opposingSwept = dir === 1 ? !hasUnsweptLower : !hasUnsweptUpper;
  const newsBuf = Math.max(pip * 20, (atrRef || pip * 20) * 0.6); // wide news buffer (XAUUSD >= 2.00+)
  const rr = [1, 1.5, 2]; // v290 TP RR tetap semua style termasuk news

  let rule_id = 'NEWS_FOLLOW_STRUCTURE';
  let orderType = 'LIMIT';
  let riskTier = 'MEDIUM';
  let zRes = null;
  let plan = null;
  let noteId = '';
  let noteEn = '';

  if (macroDir === -1 && hasUnsweptUpper) {
    rule_id = 'NEWS_BEARISH_SWEEP_UP';
    orderType = 'LIMIT';
    riskTier = 'HIGH';
    zRes = v269ResolveSingleSourceZone({ liveZones, fallbackZones, bounceZones, liveLiq, dir: -1, price, style: 'Intraday', pip, atrRef });
    plan = v269ComputeTradePlan({ dir: -1, orderType: 'LIMIT', entry: zRes.entry, zone: zRes.zone, slBufferPx: newsBuf, rr, dec, pip, pipScale, riskTier, atrRef, style: 'Intraday' });
    noteId = `Macro bearish + likuiditas atas (BSL) belum tersapu → SELL LIMIT di CE 50% Supply ${zRes.zone ? zRes.zone.tf : 'M15'} (${zRes.lo != null ? zRes.lo.toFixed(dec) : '-'}–${zRes.hi != null ? zRes.hi.toFixed(dec) : '-'}).`;
    noteEn = `Bearish macro + unswept upper liquidity (BSL) → SELL LIMIT at CE 50% Supply ${zRes.zone ? zRes.zone.tf : 'M15'} (${zRes.lo != null ? zRes.lo.toFixed(dec) : '-'}–${zRes.hi != null ? zRes.hi.toFixed(dec) : '-'}).`;
  } else if (macroDir === 1 && hasUnsweptLower) {
    rule_id = 'NEWS_BULLISH_SWEEP_DOWN';
    orderType = 'LIMIT';
    riskTier = 'HIGH';
    zRes = v269ResolveSingleSourceZone({ liveZones, fallbackZones, bounceZones, liveLiq, dir: 1, price, style: 'Intraday', pip, atrRef });
    plan = v269ComputeTradePlan({ dir: 1, orderType: 'LIMIT', entry: zRes.entry, zone: zRes.zone, slBufferPx: newsBuf, rr, dec, pip, pipScale, riskTier, atrRef, style: 'Intraday' });
    noteId = `Macro bullish + likuiditas bawah (SSL) belum tersapu → BUY LIMIT di CE 50% Demand ${zRes.zone ? zRes.zone.tf : 'M15'} (${zRes.lo != null ? zRes.lo.toFixed(dec) : '-'}–${zRes.hi != null ? zRes.hi.toFixed(dec) : '-'}).`;
    noteEn = `Bullish macro + unswept lower liquidity (SSL) → BUY LIMIT at CE 50% Demand ${zRes.zone ? zRes.zone.tf : 'M15'} (${zRes.lo != null ? zRes.lo.toFixed(dec) : '-'}–${zRes.hi != null ? zRes.hi.toFixed(dec) : '-'}).`;
  } else if (macroDir !== 0 && (tightCompression || opposingSwept)) {
    // High-risk BUY NOW / SELL NOW — strictly NO BUY/SELL STOP (MT5 slippage on news)
    rule_id = 'NEWS_IMPULSE_DIRECT';
    orderType = 'MARKET';
    riskTier = 'HIGH_RISK';
    zRes = v269ResolveSingleSourceZone({ liveZones, fallbackZones, bounceZones, liveLiq, dir: macroDir, price, style: 'Intraday', pip, atrRef });
    plan = v269ComputeTradePlan({ dir: macroDir, orderType: 'MARKET', entry: price, zone: zRes.zone, slBufferPx: newsBuf, rr, dec, pip, pipScale, riskTier, atrRef, style: 'Intraday' });
    const act = macroDir === 1 ? 'BUY NOW' : 'SELL NOW';
    noteId = `High-Risk ${act} (tanpa STOP agar bebas slip/keseret MT5): ${tightCompression ? 'kompresi pra-news ketat' : 'likuiditas lawan sudah tersapu'} + bias macro ${macroStr}.`;
    noteEn = `High-Risk ${act} (no STOP order to avoid MT5 news slippage): ${tightCompression ? 'tight pre-news compression' : 'opposing liquidity swept'} + ${macroStr} macro.`;
  } else {
    rule_id = 'NEWS_FOLLOW_STRUCTURE';
    orderType = 'LIMIT';
    riskTier = 'MEDIUM';
    zRes = v269ResolveSingleSourceZone({ liveZones, fallbackZones, bounceZones, liveLiq, dir, price, style: 'Intraday', pip, atrRef });
    plan = v269ComputeTradePlan({ dir, orderType: 'LIMIT', entry: zRes.entry, zone: zRes.zone, slBufferPx: newsBuf, rr, dec, pip, pipScale, riskTier, atrRef, style: 'Intraday' });
    noteId = `Ikuti struktur + macro (${macroStr}) → ${plan ? plan.signal : (dir === 1 ? 'BUY' : 'SELL')} LIMIT di CE 50% ${zRes.zone ? zRes.zone.tf : 'M15'} (${zRes.lo != null ? zRes.lo.toFixed(dec) : '-'}–${zRes.hi != null ? zRes.hi.toFixed(dec) : '-'})${zRes.escalated ? ' [NEXT_ZONE]' : ''}.`;
    noteEn = `Follow structure + macro (${macroStr}) → ${plan ? plan.signal : (dir === 1 ? 'BUY' : 'SELL')} LIMIT at CE 50% ${zRes.zone ? zRes.zone.tf : 'M15'} (${zRes.lo != null ? zRes.lo.toFixed(dec) : '-'}–${zRes.hi != null ? zRes.hi.toFixed(dec) : '-'})${zRes.escalated ? ' [NEXT_ZONE]' : ''}.`;
  }

  if (!zRes.zone || !plan) return { rule_id, zone: null, zone_id: null, zone_lo: null, zone_hi: null, escalated: true, noteId, noteEn, macroBias: macroStr, setup_kind: 'NEWS_STRATEGY', setup_label: 'News Strategy' };
  return { ...plan, rule_id, zone: zRes.zone, zone_id: zRes.zone_id, zone_lo: zRes.lo, zone_hi: zRes.hi, escalated: zRes.escalated, noteId, noteEn, macroBias: macroStr, setup_kind: 'NEWS_STRATEGY', setup_label: 'News Strategy' };
}

function v269IsNewsLockValid(cached, livePrice, opts = {}) {
  if (!cached || !Number.isFinite(Number(cached.entry)) || !Number.isFinite(Number(cached.sl)) || !Number.isFinite(Number(cached.tp1))) {
    return { valid: false, reason: 'missing_fields' };
  }
  const px = Number(livePrice), e = Number(cached.entry), sl = Number(cached.sl), tp1 = Number(cached.tp1);
  const nowMs = Number(opts.nowMs) || Date.now();
  // v292: plan terkunci berbatas umur 15 menit; sesudah itu dibuat ulang
  // dari data segar, bukan disajikan basi sampai T+60.
  const genAt = Number(cached.generatedAt) || Number(cached.createdAt) || 0;
  if (genAt > 0 && nowMs - genAt > 15 * 60 * 1000) return { valid: false, reason: 'plan_age_gt_15m', recreate: true };
  // v292: actual baru tersedia pasca-rilis sedangkan plan dibuat pra-rilis
  // -> revalidasi: plan dibuat ulang memakai actual vs forecast.
  if (opts.actualAvailable && !(cached.news && cached.news.actualAvailable)) return { valid: false, reason: 'actual_revalidation', recreate: true };
  if (!Number.isFinite(px) || px <= 0) return { valid: true, reason: 'no_live_price' };
  const isBuy = String(cached.signal || '').toUpperCase() === 'BUY';
  if (isBuy ? px <= sl : px >= sl) return { valid: false, reason: 'sl_breached' };
  if (isBuy ? px >= tp1 : px <= tp1) return { valid: false, reason: 'tp1_breached' };
  const r = Math.abs(e - sl);
  if (cached.rule_id === 'NEWS_IMPULSE_DIRECT' || String(cached.orderType || '').toUpperCase() === 'MARKET') {
    if (r > 0 && Math.abs(px - e) > r * 0.35) return { valid: false, reason: 'now_drift_gt_035R', recreate: true };
  } else if (r > 0 && Math.abs(px - e) > r * 2.5) {
    // v292: LIMIT yang entry-nya sudah tertinggal >2,5R dari harga live
    // dianggap basi dan dibuat ulang, bukan dikunci terus.
    return { valid: false, reason: 'limit_drift_gt_25R', recreate: true };
  }
  return { valid: true, reason: 'locked' };
}
// ── END V269 HELPERS ──

function dedupeZones(list) {
  const out = [];
  for (const z of [...list].sort((a, b) => (a.hi - a.lo) - (b.hi - b.lo))) {
    if (!(z.hi > z.lo)) continue;
    if (out.some(k => k.side === z.side && !(z.hi < k.lo || z.lo > k.hi))) continue;
    out.push(z);
  }
  return out;
}
function bounds(entry, ctx, style) {
  const r = RULES[style] || RULES.Scalping;
  if (isGold(ctx.symbol)) return { min: r.gMin * ctx.pip, max: r.gMax * ctx.pip };
  if (isForex(ctx.symbol)) {
    const fx = {
      Scalping: { min: 8, max: 35 },
      Intraday: { min: 15, max: 65 },
      Swing:    { min: 30, max: 140 },
    }[style] || { min: 8, max: 35 };
    return { min: fx.min * ctx.pip, max: fx.max * ctx.pip };
  }
  if (ctx.symbol === 'ETHUSD') {
    const eth = {
      Scalping: { min: 40, max: 140 },
      Intraday: { min: 80, max: 280 },
      Swing:    { min: 150, max: 550 },
    }[style] || { min: 40, max: 140 };
    return { min: eth.min * ctx.pip, max: eth.max * ctx.pip };
  }
  return { min: entry * r.bMin, max: entry * r.bMax };
}
function swingLevel(rows, dir, win = 8) {
  if (!Array.isArray(rows) || rows.length < 5) return NaN;
  const n = rows.slice(-Math.min(win, rows.length));
  return dir === 1 ? Math.min(...n.map(c => c.l)) : Math.max(...n.map(c => c.h));
}
function scoreZone(z, ht, it, lt, ctx, style) {
  let score = 0;
  const width = (z.hi - z.lo) / ctx.pip;
  const minW = MIN_ZONE_WIDTH[style] || 20;
  if (width >= minW && width <= minW * 4) score += 25; else if (width >= minW) score += 15; else score += 5;
  const H = TF_ROLE[style].htf.toUpperCase(), M = TF_ROLE[style].mtf.toUpperCase();
  if (z.tf === H) score += 20; else if (z.tf === M) score += 15; else score += 10;
  const dir = z.side === 'demand' ? 1 : -1;
  if (ht.dir === dir) score += 15;
  if (it.dir === dir) score += 10;
  if (lt.dir === dir) score += 5;
  if (it.fresh && it.displaced && it.dir === dir) score += 8;
  if (lt.fresh && lt.dir === dir) score += 5;
  const inside = ctx.price >= z.lo && ctx.price <= z.hi;
  const d = inside ? 0 : (dir === 1 ? ctx.price - z.hi : z.lo - ctx.price) / ctx.pip;
  if (inside) score += 15; else if (d <= 10) score += 12; else if (d <= 20) score += 8; else if (d <= 50) score += 4;
  return { score, width, d, inside };
}
function chooseBestZone(ctx, ht, it, lt, zones, style) {
  const prox = PROX[style] || 50;
  const structDir = ht.dir !== 0 ? ht.dir : (it.dir !== 0 ? it.dir : lt.dir);
  const cand = zones.filter(z => {
    const inside = ctx.price >= z.lo && ctx.price <= z.hi;
    const d = (z.lo >= ctx.price ? z.lo - ctx.price : ctx.price - z.hi) / ctx.pip;
    return inside || d <= prox * 2.5;
  });
  if (!cand.length) return null;
  return cand.map(z => {
    const s = scoreZone(z, ht, it, lt, ctx, style);
    const zoneDir = z.side === 'demand' ? 1 : -1;
    return { z, score: s.score + (zoneDir === structDir ? 15 : 0), width: s.width, d: s.d, inside: s.inside };
  }).sort((a, b) => b.score - a.score)[0];
}
function synthesizeZone(ctx, dir, style, rows) {
  const a = atr(rows) || ctx.pip * 10;
  const n = Array.isArray(rows) && rows.length >= 6 ? rows.slice(-15) : [];
  if (n.length < 4) {
    const w = 15 * ctx.pip;
    const z = dir === 1
      ? { lo: ctx.price - w, hi: ctx.price, side: 'demand', kind: 'Structure Pivot', tf: TF_ROLE[style].ltf.toUpperCase(), isSynthetic: true }
      : { lo: ctx.price, hi: ctx.price + w, side: 'supply', kind: 'Structure Pivot', tf: TF_ROLE[style].ltf.toUpperCase(), isSynthetic: true };
    return { z, score: 25, width: 15, d: 0, inside: true, dir };
  }
  const sw = dir === 1 ? Math.min(...n.map(c => c.l)) : Math.max(...n.map(c => c.h));
  const w = Math.max(0.3 * a, ctx.pip * 15);
  const z = dir === 1
    ? { lo: sw, hi: sw + w, side: 'demand', kind: 'Swing Low', tf: TF_ROLE[style].ltf.toUpperCase(), isSynthetic: true }
    : { lo: sw - w, hi: sw, side: 'supply', kind: 'Swing High', tf: TF_ROLE[style].ltf.toUpperCase(), isSynthetic: true };
  return { z, score: 30, width: w / ctx.pip, d: Math.abs(ctx.price - (dir === 1 ? z.hi : z.lo)) / ctx.pip, inside: false, dir };
}
function findEntryZone(ctx, p, pool, ltfRows) {
  const prox = PROX[p._style] || 50;
  const validPool = pool.filter(z => (p.dir === 1 ? z.side === 'demand' : z.side === 'supply'));
  let bestFar = null;

  for (const z of validPool) {
    const zl = z.lo, zh = z.hi, w = zh - zl;
    const inside = ctx.price >= zl && ctx.price <= zh;
    const beyond = p.dir === 1 ? ctx.price < zl : ctx.price > zh;
    if (beyond) continue;
    let edge;
    if (inside) {
      edge = p.dir === 1 ? zl + w * 0.25 : zh - w * 0.25;
      edge = p.dir === 1 ? Math.min(edge, ctx.price) : Math.max(edge, ctx.price);
    } else {
      edge = p.dir === 1 ? zh + Math.min(2 * ctx.pip, 0.1 * w) : zl - Math.min(2 * ctx.pip, 0.1 * w);
    }
    const sideOk = p.dir === 1 ? edge <= ctx.price : edge >= ctx.price;
    const distPip = Math.abs(ctx.price - edge) / ctx.pip;
    if (sideOk && distPip <= prox) return { z, lim: edge, inside, distPip, clamped: false };
    if (sideOk && (!bestFar || distPip < bestFar.distPip)) bestFar = { z, lim: edge, inside: false, distPip };
  }

  if (bestFar) {
    const clampedLim = p.dir === 1 ? ctx.price - prox * 0.8 * ctx.pip : ctx.price + prox * 0.8 * ctx.pip;
    return { z: bestFar.z, lim: clampedLim, inside: false, distPip: prox * 0.8, clamped: true };
  }

  const synth = synthesizeZone(ctx, p.dir, p._style, ltfRows);
  const off = Math.max(5 * ctx.pip, Math.min(synth.d * ctx.pip, 15 * ctx.pip));
  const entry = ctx.price - p.dir * off;
  return { z: synth.z, lim: entry, inside: false, distPip: off / ctx.pip, clamped: false };
}
function rejectionAt(ctx, rows, dir) {
  if (!Array.isArray(rows) || rows.length < 3) return false;
  const c = rows[rows.length - 1], p = rows[rows.length - 2];
  const rng = c.h - c.l || ctx.pip;
  if (dir === 1) {
    const lowerWick = Math.min(c.o, c.c) - c.l;
    return lowerWick > 0.5 * rng || (c.c > c.o && p.c < p.o && c.c > p.o && c.o < p.c);
  }
  const upperWick = c.h - Math.max(c.o, c.c);
  return upperWick > 0.5 * rng || (c.c < c.o && p.c > p.o && c.c < p.o && c.o > p.c);
}
function estimateProbability(c) {
  if (c >= 75) return { min: 62, max: 75, label: Math.round(62 + (c - 75) / 25 * 13) + '%' };
  if (c >= 55) return { min: 52, max: 61, label: Math.round(52 + (c - 55) / 20 * 9) + '%' };
  return { min: 45, max: 51, label: Math.round(45 + c / 55 * 6) + '%' };
}
const riskMult = c => (c >= 75 ? 1.0 : c >= 55 ? 0.65 : 0.25);
function baseExpiry(style) {
  const m = {
    Scalping: { candles: 15, tf: 'M1', minutes: 15 },
    Intraday: { candles: 8, tf: 'M30', minutes: 240 },
    Swing:    { candles: 12, tf: 'H1', minutes: 720 },
  };
  const e = m[style] || m.Scalping;
  return { ...e, id: 'Auto-cancel ' + e.candles + ' candle ' + e.tf + ' (' + e.minutes + ' mnt) atau SL tertembus lebih dulu.', en: 'Auto-cancel ' + e.candles + ' ' + e.tf + ' candles (' + e.minutes + ' min) or SL hit first.' };
}
function setupToScenario(name) {
  const n = String(name || '').toLowerCase();
  if (n.includes('kontin')) return SCENARIOS.CONTINUATION;
  if (n.includes('retest')) return SCENARIOS.RETEST_BOS;
  if (n.includes('revers')) return SCENARIOS.REVERSAL;
  if (n.includes('fake') || n.includes('trap') || n.includes('sweep')) return SCENARIOS.FAKEOUT;
  if (n.includes('range')) return SCENARIOS.RANGE_EDGE;
  if (n.includes('break')) return SCENARIOS.BREAKOUT;
  if (n.includes('demand') || n.includes('supply')) return SCENARIOS.CONTINUATION;
  return SCENARIOS.UNCLEAR;
}

function sigOf(p, ctx, style) {
  const f = ctx.f;
  const nf = v => (isNum(v) ? f(v) : null);
  const dir = p.dir === 1 ? 1 : -1;
  const minR = Math.max(bounds(p.entry, ctx, style).min, 20 * ctx.pip);
  const entry = f(p.entry);
  let sl = f(p.sl);
  if (!Number.isFinite(sl) || (dir === 1 ? sl >= entry : sl <= entry) || Math.abs(entry - sl) < 10 * ctx.pip) {
    sl = f(entry - dir * minR);
  }
  const risk = Math.abs(entry - sl) || minR;
  const tps = Array.isArray(p.tps) && p.tps.length >= 3 ? p.tps.slice(0, 3) : buildTPs(entry, dir, risk);
  const c = p.conviction || 0;
  const prob = estimateProbability(c);
  const lvl = c >= 75 ? 'HIGH' : c >= 55 ? 'MEDIUM' : 'LOW';
  const s = {
    signal: dir === 1 ? 'BUY' : 'SELL',
    orderType: p.type, fill: p.type === 'MARKET' ? 'NOW' : 'LIMIT',
    status: p.type === 'MARKET' ? 'RUNNING' : 'PENDING',
    state: p.type === 'MARKET' ? 'CONFIRMED' : 'LIMIT_PLACED',
    entry, sl,
    tp1: nf(tps[0]), tp2: nf(tps[1]), tp3: nf(tps[2]), tp4: null, tp5: null,
    tpCount: 3, tpMode: p.tpMode || 'RISK_R',
    invalidLevel: isNum(p.invalidLevel) ? f(p.invalidLevel) : sl,
    zone: null,
    zoneMode: 'single',
    entryPrice: entry,
    zoneLabel: p.zone ? p.zone.kind : '',
    rr: 1, riskPips: Math.max(1, ctx.dp(risk / ctx.pip)), pipDisplayScale: ctx.pipScale ?? 1,
    setup: p.setupType ? p.setupType.type : 'Unknown',
    setupLabel: p.setupType ? p.setupType.id : '',
    scenario: p.scenario ? p.scenario.id : 'SC-08',
    scenarioName: p.scenario ? p.scenario.name : 'Struktur Belum Jelas',
    scenarioWhy: p.scenario ? p.scenario.why : '',
    orderReason: p.orderReason || '',
    conviction: c, convictionLevel: lvl, confidence: lvl,
    risk: c >= 75 ? 'LOW' : c >= 55 ? 'MEDIUM' : 'HIGH',
    probability: prob.label, probabilityRange: prob, riskMultiplier: riskMult(c),
    session: p.sess ? p.sess.key : null, sessionLiq: p.sess ? p.sess.liq : null,
    biasMode: p.biasMode || 'HTF_LEAD', expiry: p.expiry || null,
    cancelDistPips: p.cancelDistPips || 50,
    hybrid: !!p.hybrid,
    visionStatus: p.visionStatus || 'rule',
    visionModel: p.visionModel || null,
    forced: !!p.forced, symbol: ctx.symbol, dec: ctx.dec, pip: ctx.pip, style, role: 'main',
    createdAt: Date.now(), lastTickAt: Date.now(),
    filledAt: p.type === 'MARKET' ? Date.now() : null,
    expiresAt: p.expiresAt || Date.now() + (EXPMS[style] || 18e5),
    entryMode: p.type === 'MARKET' ? 'NOW' : 'PULLBACK', entryNote: p.note || null,
    tpHits: [], tpHitCount: 0, maxTpHit: 0, be: false, slBe: null,
    checklist: [], reason: '', reasons: { id: '', en: '' },
  };
  const fixed = enforceSide(s);
  fixed.chart = buildChart(fixed, ctx.pip, ctx.dp, f, style);
  return fixed;
}

function singleEntryPlan(entry, dir, zone, price, pip, maxPips) {
  let e = Number(entry);
  if (zone && Number.isFinite(zone.lo) && Number.isFinite(zone.hi)) {
    const lo = Math.min(zone.lo, zone.hi), hi = Math.max(zone.lo, zone.hi);
    e = dir === 1 ? hi : lo;
  }
  if (pip > 0 && Number.isFinite(price) && price > 0) {
    const sideOk = dir === 1 ? e <= price : e >= price;
    if (!sideOk) e = price - dir * Math.min(4 * pip, maxPips * 0.1 * pip);
    const distPips = Math.abs(price - e) / pip;
    if (distPips > maxPips) {
      e = price - dir * maxPips * 0.85 * pip;
      return { entry: e, zone: { lo: e, hi: e }, distPips: maxPips * 0.85, ok: true };
    }
    return { entry: e, zone: { lo: e, hi: e }, distPips, ok: true };
  }
  return { entry: e, zone: { lo: e, hi: e }, distPips: 0, ok: true };
}

function standby(ctx, style, why, steps = []) {
  return {
    signal: { signal: 'NONE', status: 'STANDBY', state: 'STANDBY', orderType: 'NONE', symbol: ctx.symbol, style, entry: null, sl: null, tp1: null, tp2: null, tp3: null, tp4: null, tp5: null, tpCount: 0, checklist: steps.map(s => s.tf + ': ' + s.text), reason: '', reasons: { id: '', en: '' } },
    facts: { symbol: ctx.symbol, style, status: 'STANDBY', why, steps, dec: ctx.dec, price: ctx.f(ctx.price) },
  };
}


// v287: cap keras payload AI. Ukur JSON final yang benar-benar dikirim, lalu
// buang bertahap duplikasi/zona/candle/teks sampai di bawah cap. Field inti
// keputusan dipertahankan; pemangkasan terakhir membuang subfield terbesar
// non-inti satu per satu sehingga cap benar-benar tercapai (bukan perkiraan).
function capPayloadChars(payload, cap = 15000) {
  const size = () => { try { return JSON.stringify(payload).length; } catch { return Infinity; } };
  const before = size();
  if (before <= cap) return before;
  const prune = (v, maxArr, maxStr, depth = 0) => {
    if (typeof v === 'string') return v.length > maxStr ? v.slice(0, maxStr) : v;
    if (Array.isArray(v)) return v.slice(0, maxArr).map(x => prune(x, maxArr, maxStr, depth + 1));
    if (v && typeof v === 'object' && depth < 6) {
      const o = {};
      for (const [k, x] of Object.entries(v)) o[k] = prune(x, maxArr, maxStr, depth + 1);
      return o;
    }
    return v;
  };
  const shrinkKey = (k, maxArr, maxStr) => { if (payload[k] != null) payload[k] = prune(payload[k], maxArr, maxStr); };
  // 1) Duplikasi peta dan teks panjang dulu.
  payload.smc_map = null;
  if (size() > cap) payload.candle_structure_map = null;
  if (size() > cap && payload.fundamental_map) payload.fundamental_map = { ...payload.fundamental_map, summary: String(payload.fundamental_map.summary || '').slice(0, 300) };
  if (size() > cap) { payload.smc_live_zones = (payload.smc_live_zones || []).slice(0, 6); payload.smc_live_liquidity = (payload.smc_live_liquidity || []).slice(0, 3); }
  // 2) Candle ringkas bertahap (momentum tetap di live_candles_momentum).
  for (const keep of [8, 6, 4]) {
    if (size() <= cap) break;
    if (payload.recent_ohlc) for (const tf of Object.keys(payload.recent_ohlc)) {
      if (Array.isArray(payload.recent_ohlc[tf])) payload.recent_ohlc[tf] = payload.recent_ohlc[tf].slice(-keep);
    }
  }
  // 3) Peta besar dipangkas array/teksnya, bukan dibuang utuh.
  for (const [maxArr, maxStr] of [[3, 180], [2, 120], [1, 80]]) {
    if (size() <= cap) break;
    for (const k of ['live_area_map', 'market_map', 'structure', 'liquidity_pools', 'session_levels', 'pro_trend_consensus']) shrinkKey(k, maxArr, maxStr);
    if (size() > cap) { payload.smc_live_zones = (payload.smc_live_zones || []).slice(0, 3); }
  }
  // v289: cap agresif ±15k scalping. Candle/momentum inti ikut diringkas
  // (momentum closed tetap ada, hanya lebih pendek) sebelum jaminan cap.
  if (size() > cap && payload.recent_ohlc) for (const tf of Object.keys(payload.recent_ohlc)) {
    if (Array.isArray(payload.recent_ohlc[tf])) payload.recent_ohlc[tf] = payload.recent_ohlc[tf].slice(-3);
  }
  if (size() > cap) shrinkKey('live_candles_momentum', 2, 100);
  if (size() > cap) shrinkKey('data_quality', 2, 100);
  if (size() > cap) { payload.fundamental_map = payload.fundamental_map ? { bias: payload.fundamental_map.bias, regime: payload.fundamental_map.regime, high_impact_warning: payload.fundamental_map.high_impact_warning } : null; payload.candle_structure_map = null; payload.smc_map = null; }
  // 4) Jaminan cap: buang subfield non-inti terbesar satu per satu.
  const core = new Set(['symbol', 'style', 'live_price', 'data_quality', 'news_phase', 'session', 'atr_ref', 'pdh', 'pdl', 'pivot_levels', 'macro_regime', 'live_candles_momentum', 'recent_ohlc']);
  for (let guard = 0; guard < 300 && size() > cap; guard++) {
    let worstKey = null, worstSize = 0;
    for (const k of Object.keys(payload)) {
      if (core.has(k) || payload[k] == null) continue;
      const n = JSON.stringify(payload[k]).length;
      if (n > worstSize) { worstSize = n; worstKey = k; }
    }
    if (!worstKey) break;
    const v = payload[worstKey];
    if (Array.isArray(v) && v.length) v.pop();
    else if (typeof v === 'string') payload[worstKey] = v.slice(0, Math.floor(v.length / 2));
    else if (v && typeof v === 'object') {
      let sub = null, subSize = 0;
      for (const k of Object.keys(v)) { const n = JSON.stringify(v[k]).length; if (n > subSize) { subSize = n; sub = k; } }
      if (sub) delete v[sub]; else payload[worstKey] = null;
    } else payload[worstKey] = null;
  }
  if (size() > cap && payload.recent_ohlc) for (const tf of Object.keys(payload.recent_ohlc)) {
    if (Array.isArray(payload.recent_ohlc[tf])) payload.recent_ohlc[tf] = payload.recent_ohlc[tf].slice(-2);
  }
  if (size() > cap) shrinkKey('live_candles_momentum', 1, 60);
  if (size() > cap) shrinkKey('recent_ohlc', 2, 60);
  payload.payload_cap = { cap, chars_before: before, trimmed: true };
  return size();
}

// v316: parsing jawaban AI toleran. AI kadang membalas narasi/markdown di
// sekitar JSON, JSON rusak ringan (koma ekor, kutip lengkung, kunci tanpa
// kutip, True/None ala Python), atau JSON terpotong di tengah. Ekstrak
// objek seimbang pertama yang valid, perbaiki kerusakan ringan, dan tutup
// kurung yang belum tertutup sebelum menyerah ke fallback.
function _aiJsonSnippet(txt) {
  return String(txt || '').replace(/\s+/g, ' ').trim().slice(0, 160)
    .replace(/(sk|Bearer)[-\s][A-Za-z0-9_\-.]{8,}/gi, '$1-[redacted]')
    .replace(/[A-Za-z0-9_\-]{40,}/g, '[redacted]');
}
function _closeTruncatedJson(s) {
  const stack = []; let inStr = false, esc = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true;
    else if (c === '{' || c === '[') stack.push(c);
    else if (c === '}' || c === ']') stack.pop();
  }
  let out = s;
  if (esc) out = out.slice(0, -1);
  if (inStr) out += '"';
  out = out.replace(/,\s*$/, '');
  if (/:\s*$/.test(out)) out += 'null';
  for (let i = stack.length - 1; i >= 0; i--) out += stack[i] === '{' ? '}' : ']';
  return out;
}
function _repairAiJson(s) {
  let out = String(s)
    .replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
    .replace(/[\u0000-\u001F]+/g, ' ')
    .replace(/,\s*([}\]])/g, '$1')
    .replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)(\s*:)/g, '$1"$2"$3')
    .replace(/'([A-Za-z_][A-Za-z0-9_]*)'\s*:/g, '"$1":')
    .replace(/:\s*True\b/g, ': true').replace(/:\s*False\b/g, ': false')
    .replace(/:\s*(None|NaN|Infinity|-Infinity)\b/g, ': null');
  return _closeTruncatedJson(out);
}
function parseAiJsonTolerant(txt) {
  const clean = String(txt || '').replace(/^\uFEFF/, '').replace(/```(?:json)?/gi, '').replace(/```/g, '').trim();
  if (!clean) return null;
  const candidates = [];
  // Objek seimbang dari tiap kurung buka (maks 20), lalu rentang serakah
  // kurung pertama..terakhir sebagai kandidat terakhir.
  let starts = 0;
  for (let i = 0; i < clean.length && starts < 20; i++) {
    if (clean[i] !== '{') continue;
    starts++;
    let depth = 0, inStr = false, esc = false, end = -1;
    for (let j = i; j < clean.length; j++) {
      const c = clean[j];
      if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
      if (c === '"') inStr = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) { end = j; break; }
    }
    candidates.push(end > i ? clean.slice(i, end + 1) : clean.slice(i));
  }
  const a = clean.indexOf('{'), b = clean.lastIndexOf('}');
  if (a >= 0 && b > a) candidates.push(clean.slice(a, b + 1));
  for (const cand of candidates) {
    for (const attempt of [cand, _repairAiJson(cand)]) {
      try {
        const obj = JSON.parse(attempt);
        if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
      } catch {}
    }
  }
  return null;
}

let lastAiErr = null; // penyebab terakhir AI gagal (dikirim ke UI sebagai ai_error)
async function aiJson(sys, obj, ms, opts = {}) {
  lastAiErr = null;
  if (!AI_KEYS.length) { lastAiErr = { status: 'no-key', stage: 'ai-config', model: AI_MODELS[0] || '-', keysTried: 0, keyAttempts: [], msg: 'API key AI kosong di env (VISION_API_KEY / QWEN_MANUAL_API_KEY / QWEN_API_KEY / QWEN_API_KEY_2 / AI_API_KEY / OPENAI_API_KEY)' }; return null; }
  const end = Date.now() + ms;
  const _keyAttempts = [];
  const _entries = _orderedKeyEntries(AI_KEY_ENTRIES);
  const _finish = () => {
    if (!lastAiErr) lastAiErr = { status: 'unknown', msg: 'AI tidak menghasilkan respons' };
    lastAiErr.keysTried = _keyAttempts.length;
    lastAiErr.keyAttempts = _keyAttempts;
    if (_keyAttempts.length && !String(lastAiErr.msg || '').includes('[kunci dicoba:')) {
      lastAiErr.msg = String(lastAiErr.msg || '') + ' [kunci dicoba: ' + _keyAttempts.join(', ') + ' dari ' + _entries.length + ' env terisi]';
    }
    return null;
  };
  for (const m of AI_MODELS) {
    keyLoop: for (let _ki = 0; _ki < _entries.length; _ki++) {
      const _ke = _entries[_ki];
      const k = _ke.key;
      const left = end - Date.now();
      if (left < 2500) {
        if (!lastAiErr) lastAiErr = { status: 'timeout', stage: 'ai-gateway', model: m, base: _ke.base, keyEnv: _ke.env, msg: 'waktu habis sebelum AI membalas' };
        return _finish();
      }
      // v285: budget per kunci. Satu kunci yang hang/abort tidak boleh menghabiskan
      // seluruh budget: sisakan cadangan untuk kunci berikutnya agar semua env
      // terisi benar-benar dicoba sebelum fallback.
      // v286: kunci utama (VISION_API_KEY / kunci terakhir berhasil) mendapat
      // budget penuh; cadangan hanya menyisakan 3 dtk. Error auth (401/403)
      // kembali cepat sehingga cadangan tetap sempat dicoba, sedangkan
      // timeout kunci utama tidak dipotong budget per kunci 22 dtk (v285).
      const _isPrimary = _ki === 0;
      const _reserve = _isPrimary && _entries.length > 1 ? 3000 : 0;
      const _cap = _isPrimary ? left : Math.min(15000, left);
      const _attemptEnd = Date.now() + Math.max(3500, Math.min(_cap, left - _reserve));
      // v287: model reasoning gpt-6.2-sol terpotong di 1400 token (finish
      // length). Token awal besar; bila tetap truncated, retry SEKALI dengan
      // kunci yang sama, token lebih besar, dan instruksi output ultra-ringkas
      // sebelum pindah kunci/fallback.
      let _maxTokens = opts.maxTokens || 5000;
      let _sysUse = sys;
      for (let _retry = 0; _retry < 2; _retry++) {
      try {
        // v282: model gateway baru bisa menolak max_tokens/temperature (400)
        // seperti jalur vision; coba varian body sebelum menyerah ke fallback.
        const _msgs = [{ role: 'system', content: _sysUse }, { role: 'user', content: JSON.stringify(obj) }];
        // v289: reasoning rendah agar model reasoning menjawab sebelum timeout.
        // Bila gateway menolak parameter (400/422), varian berikutnya tanpa
        // parameter itu memakai kunci yang sama sebelum pindah kunci/fallback.
        const _effort = opts.reasoningEffort === undefined ? 'low' : opts.reasoningEffort;
        const _variants = [
          ...(_effort ? [{ model: lockModel(m), max_completion_tokens: _maxTokens, reasoning_effort: _effort, messages: _msgs, __effort: _effort }] : []),
          { model: lockModel(m), max_completion_tokens: _maxTokens, messages: _msgs },
          { model: lockModel(m), max_tokens: _maxTokens, temperature: 0, messages: _msgs },
          { model: lockModel(m), messages: _msgs },
        ];
        let r = null;
        for (const _vb0 of _variants) {
          const { __effort, ..._vb } = _vb0;
          const _left2 = Math.min(end, _attemptEnd) - Date.now();
          if (_left2 < 2500) break;
          r = await httpJson(_ke.base + '/chat/completions', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + k, 'Content-Type': 'application/json' },
            body: JSON.stringify(_vb),
          }, _left2);
          if (r.ok) { r.__effort = __effort || null; break; }
          if (__effort && [400, 422].includes(Number(r.status))) _keyAttempts.push(_ke.env + '@' + _ke.host + ':reasoning-' + __effort + '-ditolak-' + r.status);
          lastAiErr = { status: r.status, stage: 'ai-gateway', model: m, base: _ke.base, keyEnv: _ke.env, reasoningEffort: __effort || null, msg: String(r.data?.error?.message || r.data?.message || r.text || '').slice(0, 160) };
          // 401/403 = kunci ini ditolak di base pasangannya; varian body dengan
          // kunci sama tidak menolong. Catat env@host lalu langsung kunci berikut.
          if ([401, 403].includes(Number(r.status))) break;
          if (![400, 408, 422, 429, 500, 502, 503, 504].includes(Number(r.status))) break;
          await new Promise(res => setTimeout(res, 300));
        }
        if (!r || !r.ok) {
          _keyAttempts.push(_ke.env + '@' + _ke.host + ':' + (r ? r.status : 'timeout'));
          if (!r && !lastAiErr) lastAiErr = { status: 'timeout', stage: 'ai-gateway', model: m, base: _ke.base, keyEnv: _ke.env, msg: 'AI tidak membalas dalam budget kunci ini' };
          continue keyLoop;
        }
        const _ch = r.data?.choices?.[0] || {};
        const _msg = _ch.message || {};
        let txt = '';
        if (typeof _msg.content === 'string') txt = _msg.content;
        else if (Array.isArray(_msg.content)) txt = _msg.content.map(x => typeof x === 'string' ? x : (x && (x.text || x.content) || '')).join('');
        if (!txt && typeof _msg.reasoning_content === 'string' && _msg.reasoning_content.includes('{')) txt = _msg.reasoning_content;
        // v316: ekstrak + perbaiki JSON dari teks/markdown sebelum menyerah.
        const _j = parseAiJsonTolerant(txt);
        if (_j) { _j.__finishReason = _ch.finish_reason || null; _j.__reasoningEffort = r.__effort || null; _lastGoodKeyEnv = _ke.env; return _j; }
        const _trunc = _ch.finish_reason === 'length';
        if (_retry === 0 && Math.min(end, _attemptEnd) - Date.now() > 6000) {
          // Parse gagal / terpotong: retry SEKALI kunci yang sama, minta
          // JSON saja ultra-ringkas (token lebih besar bila terpotong).
          _keyAttempts.push(_ke.env + '@' + _ke.host + ':' + (_trunc ? 'truncated-retry' : 'parse-retry'));
          if (_trunc) _maxTokens = Math.min(9000, Math.max(7000, _maxTokens * 2));
          _sysUse = sys + '\nOUTPUT ULANG: jawaban sebelumnya bukan JSON valid. Balas HANYA satu objek JSON valid sesuai skema, tanpa markdown, tanpa narasi, tanpa teks sebelum/sesudah JSON. reason maks 240 karakter, reasonEn maks 180, thinking_steps tepat 4 item maks 120 karakter per item, thinking_steps_en tepat 4 item maks 90 karakter per item.';
          continue;
        }
        _keyAttempts.push(_ke.env + '@' + _ke.host + ':' + (_trunc ? 'truncated' : 'parse'));
        lastAiErr = { status: _trunc ? 'truncated' : 'parse', stage: 'ai-parse', model: m, base: _ke.base, keyEnv: _ke.env, finishReason: _ch.finish_reason || null, snippet: _aiJsonSnippet(txt), msg: (_trunc ? 'Output AI terpotong max_tokens sebelum JSON selesai' : 'AI membalas teks yang bukan JSON valid (' + txt.length + ' char)') + ' · awal jawaban: "' + _aiJsonSnippet(txt) + '"' };
        continue keyLoop;
      } catch (e) {
        // Abort/timeout satu kunci dicatat lalu lanjut kunci berikutnya selama
        // budget total masih ada; tidak menghentikan rotasi.
        const _em = String(e?.message || e);
        _keyAttempts.push(_ke.env + '@' + _ke.host + ':' + (/abort|timeout/i.test(_em) ? 'timeout' : 'exception'));
        lastAiErr = { status: 'exception', stage: 'ai-gateway', model: m, base: _ke.base, keyEnv: _ke.env, msg: _em.slice(0, 160) };
        continue keyLoop;
      }
      break; // retry loop selesai tanpa hasil parse -> kunci berikutnya
      }
    }
  }
  return _finish();
}

// ===== AI TOOL MODE: AI membaca terminal SignalZ live lewat tool (bukan snapshot browser) =====
const AI_TOOL_SUFFIX = "\n\nMODE TOOL: Sebelum memutuskan, panggil tool untuk membaca terminal live: get_price untuk harga, get_structure per TF (D1, H4, H1, M15, M5, M1) untuk zona supply/demand dan likuiditas, get_candles untuk momentum candle terakhir. Entry, SL, dan batas zona WAJIB memakai angka dari get_structure atau smc_live_zones. Setelah data cukup, balas HANYA objek JSON sesuai skema tanpa tool call.";
function aiToolDefs() {
  return [
    { type: 'function', function: { name: 'get_price', description: 'Harga live terminal SignalZ untuk simbol ini.', parameters: { type: 'object', properties: {}, additionalProperties: false } } },
    { type: 'function', function: { name: 'get_candles', description: 'Candle OHLC terbaru dari terminal per timeframe.', parameters: { type: 'object', properties: { tf: { type: 'string', enum: ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1'] }, n: { type: 'integer', minimum: 5, maximum: 40 } }, required: ['tf'], additionalProperties: false } } },
    { type: 'function', function: { name: 'get_structure', description: 'Struktur SMC satu timeframe: zona supply/demand (OB, FVG), trend, swing, likuiditas BSL/SSL, fibo.', parameters: { type: 'object', properties: { tf: { type: 'string', enum: ['D1', 'H4', 'H1', 'M15', 'M5', 'M1'] } }, required: ['tf'], additionalProperties: false } } },
  ];
}
function makeAiToolExec(ctx, d, smcMap, f) {
  return (name, args) => {
    if (name === 'get_price') return { symbol: ctx.symbol, price: f(ctx.price) };
    if (name === 'get_candles') {
      const tf = String(args.tf || '').toLowerCase();
      const rows = Array.isArray(d[tf]) ? d[tf] : [];
      const n = Math.min(40, Math.max(5, Number(args.n) || 20));
      return rows.slice(-n).map(r => ({ t: tsMs(r.t), o: f(r.o), h: f(r.h), l: f(r.l), c: f(r.c) }));
    }
    if (name === 'get_structure') {
      const tf = String(args.tf || '').toUpperCase();
      const v = smcMap && smcMap[tf];
      if (!v) return { available: false, tf };
      const { candles, ...rest } = v;
      return { available: true, tf, ...rest };
    }
    return { error: 'tool tidak dikenal: ' + name };
  };
}
// Loop tool-calling (format OpenAI-compatible). Return null bila gagal -> caller jatuh ke aiJson biasa.
async function aiToolLoop(sys, obj, tools, exec, ms, maxSteps = 6) {
  if (!AI_KEYS.length || !AI_MODELS.length) return null;
  const end = Date.now() + ms;
  const model = AI_MODELS[0], _toolEntry = _orderedKeyEntries(AI_KEY_ENTRIES)[0], key = _toolEntry.key;
  const messages = [{ role: 'system', content: sys }, { role: 'user', content: JSON.stringify(obj) }];
  let calls = 0;
  for (let step = 0; step < maxSteps; step++) {
    const left = end - Date.now();
    if (left < 4000) break;
    const r = await httpJson(_toolEntry.base + '/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: lockModel(model), max_tokens: 2500, temperature: 0, messages, tools, tool_choice: 'auto' }),
    }, Math.min(25000, left));
    if (!r || !r.ok) { lastAiErr = { status: 'tool-http-' + (r ? r.status : 'fail'), model, msg: String((r && (r.data?.error?.message || r.text)) || '').slice(0, 160) }; return null; }
    const msg = r.data?.choices?.[0]?.message;
    if (!msg) return null;
    if (Array.isArray(msg.tool_calls) && msg.tool_calls.length) {
      messages.push({ role: 'assistant', content: msg.content || null, tool_calls: msg.tool_calls });
      for (const tc of msg.tool_calls.slice(0, 4)) {
        calls++;
        let out;
        try { out = exec(tc.function?.name, JSON.parse(tc.function?.arguments || '{}')); }
        catch (e) { out = { error: String(e?.message || e).slice(0, 120) }; }
        let s = JSON.stringify(out ?? null);
        if (s.length > 6000) s = s.slice(0, 6000);
        messages.push({ role: 'tool', tool_call_id: tc.id, content: s });
      }
      continue;
    }
    const txt = String(msg.content || '');
    const j = parseAiJsonTolerant(txt);
    if (j) { j.__toolCalls = calls; return j; }
    lastAiErr = { status: 'parse', stage: 'ai-parse', model, snippet: _aiJsonSnippet(txt), msg: 'AI (mode tool) membalas teks yang bukan JSON valid · awal jawaban: "' + _aiJsonSnippet(txt) + '"' };
    return null;
  }
  lastAiErr = { status: 'tool-limit', model, msg: 'AI melebihi batas panggilan tool' };
  return null;
}

async function aiVisionImg(sys, text, dataUrl, ms) {
  if (!VIS_KEYS.length) { lastVision = { status: 'no-key', err: 'VIS_KEY kosong', model: VIS_MODELS[0] || 'gpt-6.2-sol' }; return null; }
  const msgs = [
    { role: 'system', content: sys },
    { role: 'user', content: [{ type: 'text', text }, { type: 'image_url', image_url: { url: dataUrl } }] },
  ];
  const end = Date.now() + ms;
  for (const model of VIS_MODELS) {
    for (const _ve of _orderedKeyEntries(VIS_KEY_ENTRIES)) {
      const key = _ve.key;
      const left = end - Date.now();
      if (left < 3000) return null;
      const bodies = [
        { model: lockModel(model), max_completion_tokens: 1000, temperature: 0, messages: msgs },
        { model: lockModel(model), max_tokens: 1000, temperature: 0, messages: msgs },
      ];
      for (const body of bodies) {
        const rem = end - Date.now();
        if (rem < 2500) break;
        try {
          const r = await httpJson(_ve.base + '/chat/completions', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }, Math.min(20000, rem));
          if (!r || !r.ok) {
            lastVision = { status: 'http-' + (r ? r.status : 'fail'), err: String((r && r.text) || '').slice(0, 200), model };
            if (r && (r.status === 401 || r.status === 403 || r.status === 404)) break;
            continue;
          }
          let txt = String(r.data?.choices?.[0]?.message?.content || '');
          txt = txt.replace(/```(?:json)?/gi, '').replace(/```/g, '');
          const a = txt.indexOf('{'), b = txt.lastIndexOf('}');
          if (a >= 0 && b > a) {
            try {
              const j = JSON.parse(txt.slice(a, b + 1));
              j._model = model;
              _lastGoodKeyEnv = _ve.env;
              lastVision = { status: 'ok', err: '', model };
              return j;
            } catch {}
          }
          lastVision = { status: 'parse', err: txt.slice(0, 200), model };
        } catch (e) {
          lastVision = { status: 'throw', err: String(e.message || e).slice(0, 200), model };
        }
      }
    }
  }
  return null;
}

const SYS_HYB = `Anda analis trading XAUUSD/Forex/Crypto membaca gambar chart 3 panel bertumpuk (HTF/MTF/LTF) dengan gridline harga ber-label, zona DEM/SUP transparan, dan garis kolam likuiditas (BSL/SSL) ber-label. Keluarkan SATU sinyal. Fakta engine (skenario dan LTF dinamis) diberikan di pesan; selaraskan dengan struktur dominan kecuali visual menunjukkan sweep/reversal jelas.
ATURAN:
1. Wajib pilih BUY atau SELL (dilarang HOLD/WAIT). Choppy/tipis → tetap pilih, conviction LOW.
2. NOW hanya bila momentum LTF SEARAH dan harga di titik reaksi; selain itu LIMIT di tepi zona (kuartil terjauh dari SL) agar SL dekat dan R:R layak.
3. Baca level entry & SL PRESISI dari label gridline/zona. SL tepat di balik tepi jauh zona/swing (jangan lebar melebihi zona), entry di tepi zona yang menguntungkan.
4. Klasifikasi setup: Supply & Demand | Reversal | Kontinuitas | Fakeout/Trap | Retest BOS | Ranging Edge | Struktur Belum Jelas.
5. Conviction 0-100: HTF&zona 0-30, struktur&likuiditas&setup 0-30, trigger&R:R 0-25, sesi&volatilitas 0-15.
6. TIDAK perlu mengeluarkan TP (sistem yang mengatur TP1/TP2/TP3).
Balas HANYA JSON: {"signal":"BUY|SELL","orderType":"NOW|LIMIT","entry":0,"sl":0,"zoneLow":0,"zoneHigh":0,"setup":"...","conviction":0,"perPanel":["HTF: ...","MTF: ...","LTF: ..."],"reason":"2-3 kalimat ID","reasonEn":"2-3 kalimat EN"}`;

function guardVision(v, ctx, style, b, live, sess) {
  if (!v || typeof v !== 'object') { lastVision = { ...lastVision, status: 'empty', err: 'jawaban vision kosong' }; return null; }
  const sg = String(v.signal || '').toUpperCase();
  if (sg !== 'BUY' && sg !== 'SELL') { lastVision = { ...lastVision, status: 'guard', err: 'signal=' + sg }; return null; }
  const dir = sg === 'BUY' ? 1 : -1;
  let entry = Number(v.entry), sl = Number(v.sl);
  if (!Number.isFinite(entry) || entry <= 0) { lastVision = { ...lastVision, status: 'guard', err: 'entry invalid' }; return null; }
  if (!Number.isFinite(sl) || sl <= 0) { lastVision = { ...lastVision, status: 'guard', err: 'sl invalid' }; return null; }
  let ot = String(v.orderType || '').toUpperCase() === 'LIMIT' ? 'LIMIT' : 'MARKET';

  let zone = null;
  if (isNum(v.zoneLow) && isNum(v.zoneHigh)) {
    const lo = Math.min(Number(v.zoneLow), Number(v.zoneHigh));
    const hi = Math.max(Number(v.zoneLow), Number(v.zoneHigh));
    if (hi > lo) zone = { lo, hi };
  }
  if (zone && entry > zone.lo && entry < zone.hi) {
    const w = zone.hi - zone.lo;
    let edge = dir === 1 ? zone.lo + w * 0.25 : zone.hi - w * 0.25;
    edge = dir === 1 ? Math.min(edge, live) : Math.max(edge, live);
    if (Math.abs(live - edge) / ctx.pip >= 3) { entry = edge; ot = 'LIMIT'; }
  }

  const prox = PROX[style] || 50;
  if (ot === 'LIMIT') {
    const okSide = dir === 1 ? entry < live : entry > live;
    const dist = Math.abs(live - entry) / ctx.pip;
    if (!okSide) {
      if (dist <= 8) { ot = 'MARKET'; entry = live; }
      else { const d = Math.max(3, Math.min(dist, prox)); entry = dir === 1 ? live - d * ctx.pip : live + d * ctx.pip; }
    } else if (dist > prox) {
      entry = dir === 1 ? live - prox * 0.85 * ctx.pip : live + prox * 0.85 * ctx.pip;
    }
  } else if (Math.abs(entry - live) / ctx.pip > 8) entry = live;

  const fallbackPips = isForex(ctx.symbol) ? 14 : (ctx.symbol === 'ETHUSD' ? 60 : 25);
  if (dir === 1 ? sl >= entry : sl <= entry) sl = entry - dir * Math.max((b.min / ctx.pip) * 0.9, fallbackPips) * ctx.pip;
  let slDist = Math.abs(entry - sl) / ctx.pip;
  const sessCap = !sess ? 1 : (sess.liq <= 0.6 ? 0.6 : sess.liq < 1 ? 0.8 : 1.0);
  const minSL = isForex(ctx.symbol)
    ? Math.max(8, b.min / ctx.pip)
    : (ctx.symbol === 'ETHUSD' ? Math.max(35, b.min / ctx.pip) : Math.max(20, (b.min / ctx.pip) * 0.6));
  const maxSL = Math.max(minSL + 5, (isForex(ctx.symbol) || ctx.symbol === 'ETHUSD' ? (b.max / ctx.pip) : (b.max / ctx.pip) * 1.3) * sessCap);
  if (zone) {
    const farEdge = dir === 1 ? zone.lo : zone.hi;
    const minStruct = (Math.abs(entry - farEdge) + Math.max(2 * ctx.pip, 0.15 * (zone.hi - zone.lo))) / ctx.pip;
    if (slDist < minStruct) slDist = minStruct;
  }
  if (slDist < minSL) slDist = minSL;
  if (slDist > maxSL) slDist = maxSL;
  sl = entry - dir * slDist * ctx.pip;

  let conv = Math.round(Number(v.conviction));
  if (!Number.isFinite(conv)) conv = 55;
  conv = Math.max(0, Math.min(100, conv));
  lastVision = { status: 'ok', err: '', model: v._model || lastVision.model };
  return {
    dir, entry, sl, ot, conv,
    model: v._model || VIS_MODELS[0] || 'gpt-6.2-sol',
    setup: String(v.setup || ''),
    zoneLow: zone ? zone.lo : (isNum(v.zoneLow) ? Number(v.zoneLow) : null),
    zoneHigh: zone ? zone.hi : (isNum(v.zoneHigh) ? Number(v.zoneHigh) : null),
    perPanel: Array.isArray(v.perPanel) ? v.perPanel.map(String).slice(0, 3) : [],
    reason: String(v.reason || ''), reasonEn: String(v.reasonEn || v.reason || ''),
  };
}

// Bot FULL ALGORITMA TANPA API AI: tidak ada prompt/model untuk jalur bot.
async function reasonManual(f) {
  if (f.status === 'STANDBY') return { id: buildReason(f, false), en: buildReason(f, true), ai: false };
  if (f.vReason) {
    const tpList = [f.tp1, f.tp2, f.tp3].filter(isNum).map(Number).join(' / ');
    const mk = en => {
      const L = ['[' + f.symbol + ' · ' + f.style + ' · ' + (f.scenarioName || '') + ']'];
      (f.tfSummary || []).forEach(s => L.push('• ' + s));
      if (f.scenarioName) L.push('• Skenario: ' + f.scenarioName + ' — ' + (f.scenarioWhy || ''));
      if (f.ltfPhase) L.push('• LTF: ' + f.ltfPhase + ' (' + f.ltfConfidence + '/100) — ' + (f.ltfReason || ''));
      L.push('• Entry: ' + f.signal + ' ' + (f.orderType === 'MARKET' ? 'NOW' : 'LIMIT') + ' @ ' + f.entry + ' — ' + (f.orderReason || ''));
      L.push('• SL: ' + f.sl + ' (' + f.riskPips + ' pip) · TP: ' + tpList);
      L.push('• Conviction: ' + f.conviction + '/100 ' + f.convictionLevel + ' · Risk ' + f.riskMultiplier + 'x · Prob ' + f.probability);
      L.push('• ' + (en ? 'Vision AI (' + (f.visionModel || 'gpt-6.2-sol') + '): ' : 'Analisa Vision (' + (f.visionModel || 'gpt-6.2-sol') + '): ') + (en ? (f.vReasonEn || f.vReason) : f.vReason));
      return L.join('\n');
    };
    return { id: mk(false), en: mk(true), ai: true };
  }
  return { id: buildReason(f, false), en: buildReason(f, true), ai: false };
}
// Alasan bot ditulis algoritma sendiri, tanpa API AI sama sekali.
function reasonBot(f) {
  if (f && f.preReason && f.preReason.id) return { id: f.preReason.id, en: f.preReason.en || f.preReason.id, ai: false };
  const tp = [f.tp1, f.tp2, f.tp3].filter(isNum).map(Number).join(', ');
  const area = f.area && f.area.label ? ' Area: ' + f.area.label + ' ' + f.area.lo + '-' + f.area.hi + '.' : '';
  const id = (f.status === 'STANDBY' || f.status === 'WAIT')
    ? 'Bot algoritma memantau ' + f.symbol + '.' + area
    : 'Bot algoritma ' + f.signal + ' @ ' + f.entry + ', SL ' + f.sl + ', TP ' + tp + '.' + area;
  const en = (f.status === 'STANDBY' || f.status === 'WAIT')
    ? 'Algorithm bot scanning ' + f.symbol + '.' + area
    : 'Algorithm bot ' + f.signal + ' at ' + f.entry + ', SL ' + f.sl + ', TP ' + tp + '.' + area;
  return { id, en, ai: false };
}

async function runManualCore(ctx, d, style, forcedDir = null, forceFresh = false) {
  const role = TF_ROLE[style] || TF_ROLE.Scalping;
  const slRef = SL_REF[style] || SL_REF.Scalping;
  const prox = PROX[style] || 50;
  const cl = {};
  for (const tf of ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1']) {
    let rows = closed(d[tf], TFMS[tf]);
    if (tf === 'm1' && rows.length >= 10) {
      const atrM5Ref = atr(d.m5 && d.m5.length >= 14 ? d.m5 : rows) || ctx.pip * 10;
      rows = sanitizeCandles(rows, atrM5Ref, 4);
    }
    cl[tf] = rows;
  }

  const sess = sessionOf(Date.now(), ctx.symbol);
  const mtfRows = cl[role.mtf];
  const ltfRows = cl[role.ltf];
  const slRows = cl[slRef.atrTf] || ltfRows;

  const atrStruct = atr(mtfRows) || ctx.pip * 10;
  const atrSlNow = sessionAtr(slRows, sess, ctx.symbol) || atr(slRows) || ctx.pip * 10;
  const atrSlBase = sessionAtr(slRows.slice(0, Math.max(15, slRows.length - 10)), sess, ctx.symbol) || atr(slRows.slice(0, Math.max(15, slRows.length - 10))) || atrSlNow;
  const atrUse = atrSanity(atrSlNow, atrSlBase);
  const vol = volatilityRegime(atrSlNow, atrSlBase, sess);

  const ht = internal(cl[role.htf]);
  const it = internal(cl[role.mtf]);
  const lt = internal(cl[role.ltf]);

  const H = role.htf.toUpperCase(), M = role.mtf.toUpperCase(), L = role.ltf.toUpperCase();
  const allZones = dedupeZones([
    ...((ctx && ctx.liveZones) || []),
    ...zonesFromRows(cl[role.htf], H, ctx, style),
    ...zonesFromRows(cl[role.mtf], M, ctx, style),
    ...zonesFromRows(cl[role.ltf], L, ctx, style),
    ...gaps(ltfRows).map(g => ({ ...g, tf: L })),
  ]);
  const nearZones = allZones.filter(z => {
    const inside = ctx.price >= z.lo && ctx.price <= z.hi;
    const dd = (z.lo >= ctx.price ? z.lo - ctx.price : ctx.price - z.hi) / ctx.pip;
    return inside || dd <= prox * 2;
  }).slice(0, 6);

  const pools = findPools(mtfRows, ctx, cl.d1);
  const whipsaw = doubleSweep(pools, ltfRows, ctx);
  const aheadPool = pools.filter(x => x.ahead).sort((a, b) => a.distPip - b.distPip)[0];
  const verdict = aheadPool ? sweepVsBreak(aheadPool.price, aheadPool.side, ltfRows, ctx) : { verdict: 'NONE' };

  const b = bounds(ctx.price, ctx, style);
  const htEff = (ht.fresh || ht.displaced) ? ht : { ...ht, weak: true };
  let bias = resolveBias({ ht: htEff, it, lt, zones: allZones, ctx, style, atrM15: atrStruct, slPips: b.min / ctx.pip });
  const guard = counterGuard(bias, b.min / ctx.pip);
  if (!guard.ok) bias = resolveBias({ ht: htEff, it, lt, zones: allZones, ctx, style, atrM15: atrStruct, slPips: b.min / ctx.pip, allowCounter: false });

  const aRange = asianRange(ltfRows, ctx.symbol);
  const sessSweep = (sess.key === 'LONDON_KZ' || sess.key === 'NY_AM_KZ') ? asianSweep(ltfRows, aRange, ctx) : null;

  let dir = forcedDir != null ? forcedDir : bias.dir;
  if (sessSweep && forcedDir == null) dir = sessSweep.dir;
  else if (verdict.verdict === 'SWEEP' || verdict.verdict === 'BREAK') dir = verdict.dir;

  const pd = getPDZone(mtfRows, 60);
  const rg = ranging(mtfRows, 30, M);
  let rangeBound = NaN;
  if (rg && sess.mode === 'RANGE') { dir = rg.pos >= 0.5 ? -1 : 1; rangeBound = dir === 1 ? rg.lo : rg.hi; }

  // Wajib binary (1 atau -1) — cegah dir=0 yang menyebabkan SL === Entry
  if (dir !== 1 && dir !== -1) {
    const lastC = ltfRows[ltfRows.length - 1];
    const prevC = ltfRows[Math.max(0, ltfRows.length - 8)];
    dir = (lastC && prevC && lastC.c >= prevC.c) ? 1 : -1;
  }

  let chosen = chooseBestZone(ctx, ht, it, lt, allZones.filter(z => z.side === (dir === 1 ? 'demand' : 'supply')), style);
  if (!chosen) chosen = synthesizeZone(ctx, dir, style, ltfRows);

  const steps = [];
  steps.push({ tf: 'Sesi', text: sess.key + ' (' + sess.wib + ') liq ' + sess.liq + 'x', textEn: sess.key + ' liq ' + sess.liq + 'x' });
  steps.push({ tf: H, text: dw(ht.dir) + ' ' + (ht.ev || '-') + (ht.fresh ? ' fresh' : ' stale') + (ht.displaced ? ' +displacement' : ' TANPA displacement'), textEn: dw(ht.dir) + ' ' + (ht.ev || '-') });
  steps.push({ tf: M, text: dw(it.dir) + ' ' + (it.ev || '-') + (it.fresh && it.displaced ? ' valid' : ''), textEn: dw(it.dir) + ' ' + (it.ev || '-') });
  steps.push({ tf: L, text: dw(lt.dir) + ' ' + (lt.ev || '-') + (lt.fresh ? ' fresh' : ''), textEn: dw(lt.dir) + ' ' + (lt.ev || '-') });
  if (whipsaw) steps.push({ tf: 'Whipsaw', text: 'Double sweep — kemungkinan news. Risk 0.25x.', textEn: 'Double sweep — news whipsaw.' });
  if (bias.mode === 'LTF_COUNTER') steps.push({ tf: 'LTF Dinamis', text: 'LTF memimpin counter-HTF, penalti -' + bias.penalty, textEn: 'LTF leads counter-HTF.' });

  const ltfMonRows0 = cl[LTF_TF[style] || role.ltf] || ltfRows;
  const healthOf = ddir => {
    const mon = monitorLTFStructure(ltfMonRows0, ddir, chosen && chosen.z ? { ...chosen.z, pip: ctx.pip, f: ctx.f } : { pip: ctx.pip, f: ctx.f }, style);
    let h = mon.confidence;
    if (lt.dir === ddir) h += 15;
    if (it.dir === ddir) h += 10;
    if (ht.dir === ddir) h += 8;
    return { mon, h };
  };
  const hCur = healthOf(dir);
  const hOpp = healthOf(-dir);
  let forcedWeak = false;
  if (!hCur.mon.valid && hOpp.h > hCur.h && forcedDir == null) {
    dir = -dir;
    if (rg) rangeBound = dir === 1 ? rg.lo : rg.hi;
    chosen = chooseBestZone(ctx, ht, it, lt, allZones.filter(z => z.side === (dir === 1 ? 'demand' : 'supply')), style) || synthesizeZone(ctx, dir, style, ltfRows);
    steps.push({ tf: 'Arah', text: 'Arah dibalik ke ' + (dir === 1 ? 'BUY' : 'SELL') + ': struktur LTF arah semula rusak (' + hCur.mon.reason + ').', textEn: 'Direction flipped: original LTF structure broken (' + hCur.mon.reason + ').' });
  } else if (!hCur.mon.valid) {
    forcedWeak = true;
    steps.push({ tf: 'Arah', text: 'Struktur LTF kedua arah lemah — sinyal tetap aktif (FORCED BINARY) dengan conviction LOW, risk 0.25x.', textEn: 'Both directions weak — forced binary signal locked LOW, 0.25x.' });
  }
  const mon0 = healthOf(dir).mon;

  const p = { dir, _style: style, entry: ctx.price, sl: ctx.price, type: 'LIMIT', zone: chosen ? chosen.z : null };
  const pool = [];
  if (chosen) pool.push(chosen.z);
  for (const z of nearZones) if (z.side === (dir === 1 ? 'demand' : 'supply') && !pool.some(k => k.lo === z.lo && k.hi === z.hi)) pool.push(z);

  const ez = findEntryZone(ctx, p, pool, ltfRows);
  p.entry = ez.lim;
  p.zone = coupleZone(ez.z, p.entry, p.dir, ctx.pip, atrUse);

  const struct = swingLevel(cl[slRef.swingTf] || ltfRows, p.dir, slRef.win);
  const slp = slBeyondPool(pools, p.dir, p.entry, ctx, atrUse);
  const rr = calcSL({ entry: p.entry, dir: p.dir, ctx, b, sess, atrUse, structLevel: sessSweep ? sessSweep.extreme : struct, poolLevel: slp ? slp.pool.price : NaN, rangeBound, tfKey: slRef.atrTf });
  p.sl = rr.sl; p.riskPips = rr.riskPips; p.slCapped = rr.capped;
  p.invalidLevel = slp ? slp.level : (sessSweep ? sessSweep.extreme : struct);
  let slReason = slp ? 'di luar kolam ' + slp.pool.type + ' + buffer' : (sessSweep ? 'di balik titik sweep' : 'di luar swing ' + slRef.swingTf.toUpperCase());

  const psl = calculatePreciseSL(p.entry, p.dir, ltfMonRows0, ctx, 1.5);
  const minPrecisePips = isForex(ctx.symbol) ? 8 : (ctx.symbol === 'ETHUSD' ? 35 : 20);
  if (psl && psl.distancePips >= minPrecisePips && psl.distancePips < rr.riskPips) {
    p.sl = psl.sl; p.riskPips = ctx.dp(psl.distancePips); p.slCapped = false; slReason = psl.reason;
  }

  const reject = rejectionAt(ctx, ltfRows, p.dir);
  const momentum = !!(lt.fresh && lt.dir === p.dir);
  const preNews = vol.regime === 'SPIKE';
  let scenario = detectScenario({ ht, it, lt, chosen, verdict: verdict.verdict, sweepSess: sessSweep, rg, biasMode: bias.mode, dir: p.dir, inside: ez.inside, distPip: ez.distPip, momentum, preNews, sess });
  const ord = decideOrderType(scenario, { inside: ez.inside, distPip: ez.distPip, reject, momentum, preNews, sess, ltfConfidence: mon0.confidence });
  p.type = ord.type;
  if (p.type === 'MARKET') p.entry = ctx.price;
  p.orderReason = ez.clamped ? `${ord.reason} (entry disesuaikan ke batas pullback ${prox} pip).` : ord.reason;
  p.scenario = scenario;
  p.cancelDistPips = cancelTolerance(p.riskPips, prox);

  const draw = nearestDraw(pools, p.dir, ctx);
  let fin = planTPs({ style, entry: p.entry, dir: p.dir, risk: rr.need, pip: ctx.pip, wall: bias.wall, draw, dp: ctx.dp, sym: ctx.symbol });
  let rrPenalty = 0;
  const runwayTooTight = Number.isFinite(fin.runwayPip) && fin.runwayPip < rr.riskPips;
  if (!fin.tps || runwayTooTight) {
    if (!fin.tps) fin = { tps: buildTPs(p.entry, p.dir, rr.need), count: 3, mode: 'RISK_R', pips: [], rr1: 1, poorRR: true, runwayPip: null };
    else rrPenalty += 6;
  }
  p.tps = fin.tps; p.tpCount = 3; p.tpMode = fin.mode;
  p.tpCapped = fin.mode !== 'RISK_R' && fin.mode !== 'FIXED_PIP';
  if (fin.poorRR) rrPenalty += 8;
  if (rr.structMismatch) rrPenalty += 6;
  if (rr.atrOverflow) rrPenalty += 8;

  const riskNow0 = Math.abs(p.entry - p.sl);
  const tp1d0 = p.tps && p.tps[0] != null ? Math.abs(p.tps[0] - p.entry) : 0;
  if (riskNow0 > 0 && tp1d0 / riskNow0 < 0.8) {
    const dd = rrTargetsFor(style, riskNow0 / ctx.pip, ctx.symbol, p.entry, ctx.pip).map(m => m * riskNow0);
    p.tps = dd.map(x => p.entry + p.dir * x);
    p.tpMode = 'RISK_R'; p.tpCapped = false;
    rrPenalty += 6;
  }

  let setupType = { type: scenario.name, id: scenario.why, en: scenario.why };

  let c1 = 0;
  if (ht.dir === p.dir) c1 += 20; else if (ht.dir === 0) c1 += 8; else c1 += 4;
  if (chosen && chosen.width >= 20 && chosen.width <= 80) c1 += 10; else if (chosen && chosen.width >= 15) c1 += 5;
  c1 = Math.min(30, c1);
  let c2 = 0;
  const stMap = { 'Kontinuitas Pullback': 22, 'Retest BOS': 22, 'Fakeout / Trap': 18, 'Reversal Sweep': 18, 'Ranging Edge': 16, 'Breakout Impulse': 20, 'LTF Momentum (counter-HTF)': 12, 'Struktur Belum Jelas': 6 };
  c2 += stMap[scenario.name] || 5;
  if (it.fresh && it.displaced && it.dir === p.dir) c2 += 4;
  if (verdict.verdict === 'SWEEP' && (sess.key === 'LONDON_KZ' || sess.key === 'NY_AM_KZ')) c2 += 4;
  if (pools.some(x => x.strength >= 5 && x.state === 'VIRGIN' && x.ahead)) c2 += 4;
  c2 = Math.min(30, c2);
  let c3 = 0;
  if (lt.dir === p.dir) c3 += 12;
  if (lt.fresh) c3 += 6;
  if (reject) c3 += 4;
  if (!rr.capped) c3 += 3;
  c3 = Math.min(25, c3);
  let c4 = sessionScore(sess, scenario.name === 'Fakeout / Trap' ? 'SWEEP' : (rg ? 'RANGE' : 'TREND'));
  c4 -= vol.penalty;
  c4 = Math.max(0, Math.min(15, c4));

  let conv = c1 + c2 + c3 + c4 - rrPenalty;
  const adj = adjustConviction(conv, bias, p.tps.filter(isNum), p.entry, p.dir);
  conv = adj.conviction;
  if (whipsaw || sess.mode === 'AVOID' || vol.regime === 'SPIKE') conv = Math.min(conv, 54);
  if (ht.dir === 0 && sess.key === 'ASIA') conv = Math.min(conv, 45);
  const htfWeak = !(ht.fresh || ht.displaced);
  const mixedStructure = htfWeak && it.dir !== 0 && lt.dir !== 0 && it.dir !== lt.dir;
  if (mixedStructure || scenario.name === 'Struktur Belum Jelas') {
    conv = Math.min(conv, 54);
    steps.push({ tf: 'Struktur', text: 'Struktur bercampur = choppy: conviction dibatasi LOW, risk 0.25x.', textEn: 'Mixed structure = choppy: capped LOW, 0.25x.' });
  } else if (it.dir !== 0 && it.dir !== p.dir) {
    conv -= 10;
    steps.push({ tf: 'Struktur', text: 'MTF (' + (it.ev || '-') + ') berlawanan arah sinyal = counter-trend: conviction -10.', textEn: 'MTF opposes = counter-trend: -10.' });
  }
  if (forcedWeak) conv = Math.min(conv, 48);
  p.conviction = Math.max(0, Math.min(100, Math.round(conv)));
  p.setupType = setupType;
  p.sess = sess;
  p.biasMode = bias.mode;

  // ── VISION AI (gpt-6.2-sol) SELALU AKTIF DI SIGNAL Z ──
  let hybrid = null;
  const useVision = HYBRID && VIS_KEYS.length > 0 && mtfRows.length >= 10;
  if (useVision) {
    const lastMt = mtfRows.length ? mtfRows[mtfRows.length - 1].t : 0;
    const vKey = ctx.symbol + '|' + style + '|' + lastMt + '|' + Math.round(ctx.price / (ctx.pip * 5));
    const vHit = !forceFresh ? visionCache.get(vKey) : null;
    if (vHit && Date.now() - vHit.t < 90000 && vHit.v) {
      hybrid = vHit.v;
      lastVision = { status: 'ok', err: '', model: hybrid.model || VIS_MODELS[0] };
    } else {
      const poolLines = pools.filter(x => x.strength >= 4 || x.ahead).sort((a, b2) => b2.strength - a.strength).slice(0, 4).map(x => ({ price: x.price, label: x.type }));
      let img = null;
      try {
        img = renderSignalChart({
          dec: ctx.dec,
          live: ctx.price,
          panels: [
            { label: H + ' HTF', rows: cl[role.htf].slice(-90), zones: nearZones.filter(z => z.tf === H), pools: [] },
            { label: M + ' MTF', rows: cl[role.mtf].slice(-90), zones: nearZones.filter(z => z.tf === M), pools: poolLines },
            { label: L + ' LTF', rows: cl[role.ltf].slice(-70), zones: nearZones.filter(z => z.tf === L), pools: [] },
          ],
        });
      } catch (e) {
        lastVision = { status: 'render-error', err: String(e.message || e).slice(0, 200), model: VIS_MODELS[0] };
      }
      if (img && typeof img === 'string' && img.startsWith('data:image/')) {
        const text = 'Aset ' + ctx.symbol + ', gaya ' + style + '. Harga live ' + ctx.f(ctx.price) + '. Sesi ' + sess.key + ' (' + sess.wib + ') liq ' + sess.liq + 'x. ATR ' + slRef.atrTf.toUpperCase() + ' ' + ctx.dp(atrUse / ctx.pip) + ' pip. Skenario engine: ' + scenario.name + ' (' + scenario.why + '). LTF dinamis: fase ' + mon0.phase + ', confidence ' + mon0.confidence + '/100 (' + mon0.reason + '). Analisa chart 3 panel ini dan keluarkan SATU sinyal BUY atau SELL.';
        let raw = await aiVisionImg(SYS_HYB, text, img, AI_WAIT_MS);
        hybrid = guardVision(raw, ctx, style, b, ctx.price, sess);
        if (!hybrid && raw) {
          const raw2 = await aiVisionImg(SYS_HYB, text + '\nKOREKSI: jawaban sebelumnya melanggar guardrail (sisi order/SL). Perbaiki dan balas JSON lagi.', img, Math.round(AI_WAIT_MS * 0.7));
          hybrid = guardVision(raw2, ctx, style, b, ctx.price, sess);
        }
      }
      if (hybrid) {
        visionCache.set(vKey, { t: Date.now(), v: hybrid });
        if (visionCache.size > 120) visionCache.delete(visionCache.keys().next().value);
      }
    }
  } else if (HYBRID && !VIS_KEYS.length) {
    lastVision = { status: 'no-key', err: 'VIS_KEY kosong', model: VIS_MODELS[0] || 'gpt-6.2-sol' };
  }
  p.visionStatus = !HYBRID ? 'disabled' : (hybrid ? 'ok' : lastVision.status);
  p.visionModel = hybrid ? hybrid.model : lastVision.model;

  if (hybrid) {
    p.dir = hybrid.dir;
    p.zone = coupleZone(hybrid.zoneLow != null && hybrid.zoneHigh != null ? { lo: Math.min(hybrid.zoneLow, hybrid.zoneHigh), hi: Math.max(hybrid.zoneLow, hybrid.zoneHigh), kind: 'Zona Vision', tf: M } : p.zone, hybrid.entry, p.dir, ctx.pip, atrUse);
    p.entry = hybrid.ot === 'MARKET' ? ctx.price : hybrid.entry;
    p.sl = hybrid.sl;
    p.type = hybrid.ot;
    if (p.type !== 'MARKET') {
      const sp = singleEntryPlan(p.entry, p.dir, p.zone, ctx.price, ctx.pip, prox);
      p.entry = sp.entry;
    }
    if (p.type === 'MARKET' && lt.dir !== 0 && lt.dir !== p.dir && p.zone) {
      const w = p.zone.hi - p.zone.lo;
      let edge = p.dir === 1 ? p.zone.lo + w * 0.25 : p.zone.hi - w * 0.25;
      edge = p.dir === 1 ? Math.min(edge, ctx.price) : Math.max(edge, ctx.price);
      if (Math.abs(ctx.price - edge) / ctx.pip >= 3) {
        p.entry = edge; p.type = 'LIMIT';
        p.orderReason = 'LIMIT: momentum LTF berlawanan arah — tunggu retest tepi zona.';
      }
    }
    p.riskPips = ctx.dp(Math.abs(p.entry - p.sl) / ctx.pip);
    p.invalidLevel = p.sl;
    p.orderReason = hybrid.ot === 'MARKET' ? 'NOW: reaksi/momentum aktif terkonfirmasi Vision (' + p.visionModel + ').' : 'LIMIT: harga di tepi zona terukur Vision (' + p.visionModel + ').';
    slReason = 'level invalidasi struktur & Vision (' + p.visionModel + ')';
    const wall = nearestWall(ctx, p.dir, allZones, role.htf, role.mtf);
    const draw2 = nearestDraw(pools, p.dir, ctx);
    let fin2 = planTPs({ style, entry: p.entry, dir: p.dir, risk: Math.abs(p.entry - p.sl), pip: ctx.pip, wall, draw: draw2, dp: ctx.dp, sym: ctx.symbol });
    if (!fin2.tps) fin2 = { tps: buildTPs(p.entry, p.dir, Math.abs(p.entry - p.sl)), count: 3, mode: 'RISK_R', pips: [], rr1: 1, poorRR: false, runwayPip: null };
    p.tps = fin2.tps; p.tpCount = 3; p.tpMode = fin2.mode;
    p.tpCapped = fin2.mode !== 'RISK_R' && fin2.mode !== 'FIXED_PIP';
    const rk = Math.abs(p.entry - p.sl);
    const t1 = p.tps && p.tps[0] != null ? Math.abs(p.tps[0] - p.entry) : 0;
    if (rk > 0 && t1 / rk < 0.8) {
      const dd = rrTargetsFor(style, rk / ctx.pip, ctx.symbol, p.entry, ctx.pip).map(m => m * rk);
      p.tps = dd.map(x => p.entry + p.dir * x);
      p.tpMode = 'RISK_R'; p.tpCapped = false;
    }
    let conv2 = hybrid.conv;
    const htfWeak2 = !(ht.fresh || ht.displaced);
    const mixed2 = htfWeak2 && it.dir !== 0 && lt.dir !== 0 && it.dir !== lt.dir;
    if (mixed2 || /struktur belum jelas/i.test(hybrid.setup)) conv2 = Math.min(conv2, 54);
    if (it.dir !== 0 && it.dir !== p.dir) conv2 -= 10;
    if (whipsaw || sess.mode === 'AVOID' || vol.regime === 'SPIKE') conv2 = Math.min(conv2, 54);
    if (forcedWeak) conv2 = Math.min(conv2, 48);
    p.conviction = Math.max(0, Math.min(100, Math.round(conv2)));
    scenario = setupToScenario(hybrid.setup);
    p.scenario = scenario;
    setupType = { type: hybrid.setup || scenario.name, id: scenario.why, en: scenario.why };
    p.setupType = setupType;
    p.hybrid = true;
    p.vReason = hybrid.reason; p.vReasonEn = hybrid.reasonEn; p.perPanel = hybrid.perPanel;
    steps.push({ tf: 'Vision Hybrid', text: 'Sinyal diputus ' + p.visionModel + ' dari chart 3 panel: ' + (hybrid.setup || scenario.name) + '.', textEn: 'Vision decided from rendered chart.' });
  }

  p.expiry = bias.mode === 'LTF_COUNTER' && !p.hybrid ? counterExpiry(style) : baseExpiry(style);
  if (p.type === 'LIMIT') {
    const byTime = Date.now() + p.expiry.minutes * 60000;
    p.expiresAt = Math.min(byTime, sess.nextBoundaryMs);
    p.expiry.id += ' Atau harga menjauh >' + p.cancelDistPips + ' pip dari entry.';
  }

  const tfSummary = (p.hybrid && p.perPanel && p.perPanel.length) ? p.perPanel : [
    H + ' (HTF) ' + dw(ht.dir) + ': ' + (ht.dir === 0
      ? 'belum ada arah utama'
      : (ht.displaced ? 'arah utama terkonfirmasi (displacement)' : 'arah ada tapi belum terkonfirmasi displacement')) +
      (ht.ev ? ' — ' + ht.ev : ''),
    M + ' (MTF) ' + dw(it.dir) + ': ' + (it.dir === 0
      ? 'belum ada konfirmasi'
      : (it.dir === p.dir ? 'searah sinyal, harga pullback ke zona' : 'berlawanan sinyal, dianggap koreksi/counter')) +
      (it.ev ? ' — ' + it.ev : ''),
    L + ' (LTF) ' + dw(lt.dir) + ': ' + (lt.dir === 0
      ? 'belum ada pemicu'
      : (lt.dir === p.dir ? 'pemicu searah' + (lt.fresh ? ', fresh' : '') : 'pemicu berlawanan')) +
      (lt.ev ? ' — ' + lt.ev : ''),
  ];
  steps.push({ tf: 'Entry', text: p.orderReason, textEn: p.orderReason });
  steps.push({ tf: 'SL', text: ctx.f(p.sl) + ' (' + p.riskPips + ' pip) — ' + slReason, textEn: slReason });
  steps.push({ tf: 'Conviction', text: p.conviction + '/100 → ' + (p.conviction >= 75 ? 'HIGH' : p.conviction >= 55 ? 'MEDIUM' : 'LOW') + ' · Risk ' + riskMult(p.conviction) + 'x · Prob ' + estimateProbability(p.conviction).label, textEn: p.conviction + '/100' });
  if (p.type === 'LIMIT') steps.push({ tf: 'Expiry', text: p.expiry.id, textEn: p.expiry.en });

  const s = sigOf(p, ctx, style);
  const f = {
    symbol: ctx.symbol, style, status: s.status, signal: s.signal, orderType: s.orderType,
    entry: s.entry, sl: s.sl, tp1: s.tp1, tp2: s.tp2, tp3: s.tp3, tp4: null, tp5: null,
    tpCount: 3, tpMode: s.tpMode, riskPips: s.riskPips, invalidLevel: s.invalidLevel,
    setup: setupType.type, scenarioName: scenario.name, scenarioWhy: scenario.why, scenarioId: scenario.id,
    ltfConfidence: mon0.confidence, ltfPhase: mon0.phase, ltfReason: mon0.reason,
    orderReason: p.orderReason, tfSummary,
    conviction: p.conviction, convictionLevel: s.convictionLevel, probability: s.probability, riskMultiplier: s.riskMultiplier,
    session: sess.key, sessionWib: sess.wib, sessionLiq: sess.liq, volRegime: vol.regime,
    premiumDiscount: pd ? ((ctx.price - pd.lo) / pd.range >= 0.5 ? 'premium' : 'discount') : null,
    slReason, cancelDistPips: p.cancelDistPips, biasMode: p.biasMode, whipsaw: !!whipsaw,
    liquidity: aheadPool ? aheadPool.type + ' ' + verdict.verdict : 'none',
    vReason: p.vReason || '', vReasonEn: p.vReasonEn || '',
    visionStatus: p.visionStatus, visionModel: p.visionModel,
    chart: s.chart, expiry: p.expiry, dec: ctx.dec, price: ctx.f(ctx.price),
  };
  const score = (p.conviction || 0) + (scenario.id !== 'SC-08' ? 10 : 0) + (mon0.confidence || 0) * 0.3 - (ez.distPip / prox) * 10;
  return { signal: s, facts: f, dir: p.dir, score: +score.toFixed(1) };
}

function pivotHighAt(rows, idx, left, right, key = 'h') {
  if (idx - left < 0 || idx + right >= rows.length) return null;
  const v = rows[idx][key];
  for (let j = idx - left; j <= idx + right; j++) {
    if (j === idx) continue;
    if (rows[j][key] > v) return null;
  }
  return v;
}

function pivotLowAt(rows, idx, left, right, key = 'l') {
  if (idx - left < 0 || idx + right >= rows.length) return null;
  const v = rows[idx][key];
  for (let j = idx - left; j <= idx + right; j++) {
    if (j === idx) continue;
    if (rows[j][key] < v) return null;
  }
  return v;
}

function analyzeTfMap(rows, label, price, f, candleLimit = 6, win = 200) {
  if (!Array.isArray(rows) || rows.length < 15) return null;
  const sub = rows.slice(-Math.max(50, win));
  const n = sub.length;
  const isMsnrTf = ['M15', 'M30', 'H1', 'H4', 'D1'].includes(label);

  // ── 1. LuxAlgo Volatility & Parsed High/Low ──
  const atr200 = ictAtrOf(sub, Math.min(200, Math.max(14, n - 1))) || atr(sub, 14) || 0;
  const atr14 = ictAtrOf(sub, 14) || atr(sub, 14) || atr200;
  const pHigh = sub.map(c => (atr200 > 0 && (c.h - c.l) >= 2 * atr200) ? c.l : c.h);
  const pLow  = sub.map(c => (atr200 > 0 && (c.h - c.l) >= 2 * atr200) ? c.h : c.l);

  // ── 2. LuxAlgo Swing (50/adaptif) & Internal (5) Structure + OB ──
  function runLux(size) {
    let leg = 0, trend = 0;
    let lastHigh = null, lastLow = null;
    let trailHigh = -Infinity, trailLow = Infinity;
    const events = [], bullOBs = [], bearOBs = [];

    for (let i = size; i < n; i++) {
      const idx = i - size;
      let isH = true, isL = true;
      for (let j = i - size + 1; j <= i; j++) {
        if (sub[j].h >= sub[idx].h) isH = false;
        if (sub[j].l <= sub[idx].l) isL = false;
      }
      if (isH && leg !== 0) {
        leg = 0;
        lastHigh = { p: sub[idx].h, i: idx, crossed: false };
        if (lastHigh.p > trailHigh) trailHigh = lastHigh.p;
      }
      if (isL && leg !== 1) {
        leg = 1;
        lastLow = { p: sub[idx].l, i: idx, crossed: false };
        if (lastLow.p < trailLow) trailLow = lastLow.p;
      }

      const c = sub[i];
      if (c.h > trailHigh) trailHigh = c.h;
      if (c.l < trailLow) trailLow = c.l;

      if (lastHigh && !lastHigh.crossed && c.c > lastHigh.p) {
        lastHigh.crossed = true;
        const tag = trend === -1 ? 'CHoCH' : 'BOS';
        trend = 1;
        events.push({ type: tag, dir: 1, level: lastHigh.p, i });
        let minIdx = lastHigh.i;
        for (let k = lastHigh.i; k <= i; k++) if (pLow[k] < pLow[minIdx]) minIdx = k;
        bullOBs.push({ lo: pLow[minIdx], hi: pHigh[minIdx], i: minIdx });
        trailHigh = c.h;
        trailLow = Math.min(...sub.slice(lastHigh.i, i + 1).map(x => x.l));
      }
      if (lastLow && !lastLow.crossed && c.c < lastLow.p) {
        lastLow.crossed = true;
        const tag = trend === 1 ? 'CHoCH' : 'BOS';
        trend = -1;
        events.push({ type: tag, dir: -1, level: lastLow.p, i });
        let maxIdx = lastLow.i;
        for (let k = lastLow.i; k <= i; k++) if (pHigh[k] > pHigh[maxIdx]) maxIdx = k;
        bearOBs.push({ lo: pLow[maxIdx], hi: pHigh[maxIdx], i: maxIdx });
        trailLow = c.l;
        trailHigh = Math.max(...sub.slice(lastLow.i, i + 1).map(x => x.h));
      }
    }

    const freshBullOB = bullOBs
      .filter(ob => !sub.slice(ob.i + 1).some(r => r.l < ob.lo))
      .sort((a, b) => Math.abs((a.lo + a.hi) / 2 - price) - Math.abs((b.lo + b.hi) / 2 - price))
      .slice(0, 3)
      .map(z => ({ lo: f(z.lo), hi: f(z.hi) }));

    const freshBearOB = bearOBs
      .filter(ob => !sub.slice(ob.i + 1).some(r => r.h > ob.hi))
      .sort((a, b) => Math.abs((a.lo + a.hi) / 2 - price) - Math.abs((b.lo + b.hi) / 2 - price))
      .slice(0, 3)
      .map(z => ({ lo: f(z.lo), hi: f(z.hi) }));

    return {
      trend,
      lastEvent: events[events.length - 1] || null,
      trailHigh: Number.isFinite(trailHigh) && trailHigh > -Infinity ? f(trailHigh) : null,
      trailLow: Number.isFinite(trailLow) && trailLow < Infinity ? f(trailLow) : null,
      freshBullOB,
      freshBearOB,
    };
  }

  const swingSize = Math.min(50, Math.max(15, Math.floor(n / 4)));
  const sw = runLux(swingSize);
  const intl = runLux(5);

  const rngHi = sw.trailHigh ?? Math.max(...sub.slice(-40).map(r => r.h));
  const rngLo = sw.trailLow ?? Math.min(...sub.slice(-40).map(r => r.l));
  const span = rngHi - rngLo;
  const posPct = span > 0 ? Math.round(((price - rngLo) / span) * 100) : 50;
  const priceZone = posPct >= 55 ? 'PREMIUM' : posPct <= 45 ? 'DISCOUNT' : 'EQUILIBRIUM';
  const fibo = span > 0 ? {
    eq50: f((rngLo + rngHi) / 2),
    bullOTE: [f(rngHi - span * 0.786), f(rngHi - span * 0.618)],
    bearOTE: [f(rngLo + span * 0.618), f(rngLo + span * 0.786)],
    inBullOTE: posPct >= 18 && posPct <= 40,
    inBearOTE: posPct >= 60 && posPct <= 82,
  } : null;

  // ── 3. MSNR A/V Shapes (15M+ only, close-based pivot 5,5) ──
  const msnrA = [], msnrV = [];
  if (isMsnrTf) {
    let lastA = null, lastV = null;
    for (let idx = 5; idx < n - 5; idx++) {
      const a = pivotHighAt(sub, idx, 5, 5, 'c');
      if (a !== null) {
        const broken = sub.slice(idx + 1).some(r => r.c > a);
        const tag = lastA === null ? 'H' : (a > lastA ? 'HH' : 'LH');
        lastA = a;
        if (!broken) msnrA.push({ price: f(a), tag });
      }
      const v = pivotLowAt(sub, idx, 5, 5, 'c');
      if (v !== null) {
        const broken = sub.slice(idx + 1).some(r => r.c < v);
        const tag = lastV === null ? 'L' : (v > lastV ? 'HL' : 'LL');
        lastV = v;
        if (!broken) msnrV.push({ price: f(v), tag });
      }
    }
  }

  // ── 4. CISD (+CISD / -CISD exact open-based pullback) ──
  let curTop = sub[0] ? sub[0].h : 0, curBot = sub[0] ? sub[0].l : 0;
  let isBullPB = false, isBearPB = false;
  let potTop = null, potBot = null, bullBrkIdx = 0, bearBrkIdx = 0;
  let activePlusCISD = null, activeMinusCISD = null;

  for (let i = 1; i < n; i++) {
    if (sub[i - 1].c > sub[i - 1].o && !isBearPB) { isBearPB = true; potTop = sub[i - 1].o; bullBrkIdx = i - 1; }
    if (sub[i - 1].c < sub[i - 1].o && !isBullPB) { isBullPB = true; potBot = sub[i - 1].o; bearBrkIdx = i - 1; }
    if (isBullPB) {
      if (sub[i].o < potBot) { potBot = sub[i].o; bearBrkIdx = i; }
      if (sub[i].c < sub[i].o && sub[i].o > potBot) { potBot = sub[i].o; bearBrkIdx = i; }
    }
    if (isBearPB) {
      if (sub[i].o > potTop) { potTop = sub[i].o; bullBrkIdx = i; }
      if (sub[i].c > sub[i].o && sub[i].o < potTop) { potTop = sub[i].o; bullBrkIdx = i; }
    }
    if (sub[i].l < curBot) {
      curBot = sub[i].l;
      if (isBearPB && i - bullBrkIdx > 0 && potTop !== null) {
        curTop = Math.max(sub[bullBrkIdx].h, sub[Math.min(n - 1, bullBrkIdx + 1)].h);
        isBearPB = false;
        activePlusCISD = { level: f(potTop), completed: false, i };
      } else if (sub[i - 1].c > sub[i - 1].o && sub[i].c < sub[i].o && potTop !== null) {
        curTop = sub[i - 1].h;
        isBearPB = false;
        activePlusCISD = { level: f(potTop), completed: false, i };
      }
    }
    if (sub[i].h > curTop) {
      curTop = sub[i].h;
      if (isBullPB && i - bearBrkIdx > 0 && potBot !== null) {
        curBot = Math.min(sub[bearBrkIdx].l, sub[Math.min(n - 1, bearBrkIdx + 1)].l);
        isBullPB = false;
        activeMinusCISD = { level: f(potBot), completed: false, i };
      } else if (sub[i - 1].c < sub[i - 1].o && sub[i].c > sub[i].o && potBot !== null) {
        curBot = sub[i - 1].l;
        isBullPB = false;
        activeMinusCISD = { level: f(potBot), completed: false, i };
      }
    }
    if (activePlusCISD && !activePlusCISD.completed && i > activePlusCISD.i && sub[i].c > activePlusCISD.level) {
      activePlusCISD.completed = true;
    }
    if (activeMinusCISD && !activeMinusCISD.completed && i > activeMinusCISD.i && sub[i].c < activeMinusCISD.level) {
      activeMinusCISD.completed = true;
    }
  }

  // ── 5. MSNR FVG (close mitigation) ──
  const bullFVG = [], bearFVG = [];
  for (let i = 2; i < n; i++) {
    if (sub[i].l > sub[i - 2].h) {
      const bot = sub[i - 2].h, top = sub[i].l;
      if (!sub.slice(i + 1).some(r => r.c < bot)) {
        bullFVG.push({ lo: f(bot), hi: f(top), mid: f((top + bot) / 2) });
      }
    }
    if (sub[i].h < sub[i - 2].l) {
      const top = sub[i - 2].l, bot = sub[i].h;
      if (!sub.slice(i + 1).some(r => r.c > top)) {
        bearFVG.push({ lo: f(bot), hi: f(top), mid: f((top + bot) / 2) });
      }
    }
  }
  const nearSort = arr => arr.sort((a, b) => Math.abs(a.mid - price) - Math.abs(b.mid - price)).slice(0, 3);

  // ── 6. Liquidity & Inducements (mickes: BSL/SSL, Grabs $$$, Sweeps $, EQH/EQL, IDM) ──
  const bsl = [], ssl = [];
  for (let idx = 5; idx < n - 5; idx++) {
    const bh = pivotHighAt(sub, idx, 5, 5, 'h');
    if (bh !== null && !sub.slice(idx + 1).some(r => r.h > bh)) bsl.push(f(bh));
    const sl = pivotLowAt(sub, idx, 5, 5, 'l');
    if (sl !== null && !sub.slice(idx + 1).some(r => r.l < sl)) ssl.push(f(sl));
  }

  // Recent Grabs (3,3) & Big Grabs (10,10) & Sweeps (3,3) in last 15 bars
  const recentGrabs = [], recentSweeps = [];
  for (let idx = 3; idx < n - 4; idx++) {
    const ph = pivotHighAt(sub, idx, 3, 3, 'h');
    if (ph !== null) {
      for (let k = idx + 4; k < n; k++) {
        if (sub[k - 1].h >= ph && sub[k].c <= ph) {
          if (k >= n - 12) recentGrabs.push(`BSL Grab $$$ (Turtle Soup) @ ${f(ph)}`);
          break;
        }
        if (sub[k - 1].h >= ph && sub[k].c > ph) {
          if (k >= n - 12) recentSweeps.push(`BSL Sweep $ @ ${f(ph)}`);
          break;
        }
      }
    }
    const pl = pivotLowAt(sub, idx, 3, 3, 'l');
    if (pl !== null) {
      for (let k = idx + 4; k < n; k++) {
        if (sub[k - 1].l <= pl && sub[k].c >= pl) {
          if (k >= n - 12) recentGrabs.push(`SSL Grab $$$ (Turtle Soup) @ ${f(pl)}`);
          break;
        }
        if (sub[k - 1].l <= pl && sub[k].c < pl) {
          if (k >= n - 12) recentSweeps.push(`SSL Sweep $ @ ${f(pl)}`);
          break;
        }
      }
    }
  }

  // Equal Highs / Lows (1,1) within 0.5 * ATR(14), unbroken
  const eqh = [], eql = [];
  const p1H = [], p1L = [];
  for (let idx = 1; idx < n - 1; idx++) {
    const h1 = pivotHighAt(sub, idx, 1, 1, 'h');
    if (h1 !== null) p1H.push({ p: h1, i: idx });
    const l1 = pivotLowAt(sub, idx, 1, 1, 'l');
    if (l1 !== null) p1L.push({ p: l1, i: idx });
  }
  for (let k = Math.max(1, p1H.length - 5); k < p1H.length; k++) {
    const a = p1H[k - 1], b = p1H[k];
    if (atr14 > 0 && Math.abs(b.p - a.p) <= atr14 * 0.5) {
      const broken = sub.slice(a.i + 1, b.i).some(r => r.h > Math.max(a.p, b.p));
      if (!broken) eqh.push({ price: f((a.p + b.p) / 2), type: sw.trend === -1 ? 'IDM' : '$$$' });
    }
  }
  for (let k = Math.max(1, p1L.length - 5); k < p1L.length; k++) {
    const a = p1L[k - 1], b = p1L[k];
    if (atr14 > 0 && Math.abs(b.p - a.p) <= atr14 * 0.5) {
      const broken = sub.slice(a.i + 1, b.i).some(r => r.l < Math.min(a.p, b.p));
      if (!broken) eql.push({ price: f((a.p + b.p) / 2), type: sw.trend === 1 ? 'IDM' : '$$$' });
    }
  }

  // Retracement Inducement (IDM): first (1,1) pullback pivot after latest BOS/CHoCH
  let retracementIDM = null;
  const lastBrkIdx = sw.lastEvent ? sw.lastEvent.i : (intl.lastEvent ? intl.lastEvent.i : -1);
  if (lastBrkIdx >= 0) {
    const tr = sw.lastEvent ? sw.lastEvent.dir : intl.trend;
    if (tr === 1) {
      const cand = p1L.find(x => x.i > lastBrkIdx && !sub.slice(x.i + 1).some(r => r.l <= x.p));
      if (cand) retracementIDM = { side: 'BULL_IDM', price: f(cand.p) };
    } else if (tr === -1) {
      const cand = p1H.find(x => x.i > lastBrkIdx && !sub.slice(x.i + 1).some(r => r.h >= x.p));
      if (cand) retracementIDM = { side: 'BEAR_IDM', price: f(cand.p) };
    }
  }

  const fmtEv = ev => ev ? `${ev.type} ${ev.dir === 1 ? 'BULL' : 'BEAR'} @ ${f(ev.level)}` : 'NONE';
  const last = sub[n - 1];

  return {
    tf: label,
    bars: n,
    swingTrend: sw.trend === 1 ? 'BULLISH' : sw.trend === -1 ? 'BEARISH' : 'NETRAL',
    internalTrend: intl.trend === 1 ? 'BULLISH' : intl.trend === -1 ? 'BEARISH' : 'NETRAL',
    lastSwingEvent: fmtEv(sw.lastEvent),
    lastInternalEvent: fmtEv(intl.lastEvent),
    strongWeakRange: [f(rngLo), f(rngHi)],
    priceZone: `${priceZone} (${posPct}%)`,
    posPct,
    fibonacci: fibo,
    swingDemandOB: sw.freshBullOB,
    swingSupplyOB: sw.freshBearOB,
    internalDemandOB: intl.freshBullOB,
    internalSupplyOB: intl.freshBearOB,
    bullFVG: nearSort(bullFVG),
    bearFVG: nearSort(bearFVG),
    msnrA: msnrA.slice(-3),
    msnrV: msnrV.slice(-3),
    cisd: {
      plus: activePlusCISD && !activePlusCISD.completed ? activePlusCISD.level : null,
      minus: activeMinusCISD && !activeMinusCISD.completed ? activeMinusCISD.level : null,
    },
    bsl: bsl.slice(-2),
    ssl: ssl.slice(-2),
    eqh: eqh.slice(-2),
    eql: eql.slice(-2),
    retracementIDM,
    grabs: recentGrabs.slice(-2),
    sweeps: recentSweeps.slice(-2),
    pivotLows: p1L.slice(-8).map(x => f(x.p)),
    pivotHighs: p1H.slice(-8).map(x => f(x.p)),
    close: f(last.c),
    atr: f(atr14),
    marketRegime: (() => {
      const seg = sub.slice(-Math.min(16, n));
      if (seg.length < 4) return 'NORMAL';
      const hi = Math.max(...seg.map(r => r.h));
      const lo = Math.min(...seg.map(r => r.l));
      const spanR = hi - lo;
      const net = seg[seg.length - 1].c - seg[0].o;
      const eff = spanR > 0 ? Math.abs(net) / spanR : 0;
      if (eff < 0.25) return 'CHOPPY_SIDEWAYS';
      if (eff >= 0.55) return net >= 0 ? 'TRENDING_UP' : 'TRENDING_DOWN';
      return net >= 0 ? 'SWING_BULLISH' : 'SWING_BEARISH';
    })(),
    candles: sub.slice(-Math.max(4, Math.min(30, candleLimit))).map(c => ({ o: f(c.o), h: f(c.h), l: f(c.l), c: f(c.c) })),
  };
}

function findOpposingSmcZone(smcMap, dir, px, atrVal) {
  if (!smcMap || !Number.isFinite(px)) return null;
  const pad = atrVal * 0.12;
  for (const tk of ['M15', 'M5']) {
    const m = smcMap[tk];
    if (!m) continue;
    const opp = dir === -1
      ? [...(m.internalDemandOB || []), ...(m.swingDemandOB || [])]
      : [...(m.internalSupplyOB || []), ...(m.swingSupplyOB || [])];
    const hit = opp.find(z => z && Number.isFinite(z.lo) && Number.isFinite(z.hi) && px >= z.lo - pad && px <= z.hi + pad);
    if (hit) return { ...hit, tf: tk };
  }
  return null;
}

function outerInvalidationEdge(smcMap, style, dir, entry, atrVal, maxDist, ctx_symbol_for_inv = '', marketMapPayload = null) {
  if (!smcMap || !Number.isFinite(entry) || !(atrVal > 0)) return { edge: NaN, label: '' };
  // Invalidasi berurutan: TF utama dulu, fallback ke TF berikutnya hanya bila TF utama tidak punya invalidasi valid.
  // Scalping: M5 -> M15 | Intraday: M15 -> H1 | Swing: H1 -> H4
  // Intraday: invalidasi zona M15 saja. Swing: invalidasi zona H1 saja.
  const tfs = style === 'Swing' ? ['H1'] : style === 'Intraday' ? ['M15'] : ['M5', 'M15'];
  let outer = NaN;
  let label = '';
  const upd = (px, lbl) => {
    if (!Number.isFinite(px)) return;
    if (dir === 1) {
      if (px < entry - atrVal * 0.25 && (entry - px) <= maxDist) {
        if (!Number.isFinite(outer) || px > outer) { outer = px; label = lbl; }
      }
    } else {
      if (px > entry + atrVal * 0.25 && (px - entry) <= maxDist) {
        if (!Number.isFinite(outer) || px < outer) { outer = px; label = lbl; }
      }
    }
  };
  for (const tf of tfs) {
    const m = smcMap[tf];
    if (!m) continue;
    const pivots = dir === 1 ? (m.pivotLows || []) : (m.pivotHighs || []);
    pivots.forEach(px => upd(px, `Swing ${tf}`));
    const obs = dir === 1
      ? [...(m.swingDemandOB || []), ...(m.internalDemandOB || [])]
      : [...(m.swingSupplyOB || []), ...(m.internalSupplyOB || [])];
    obs.forEach(z => { if (z) upd(dir === 1 ? z.lo : z.hi, `${dir === 1 ? 'Demand' : 'Supply'} OB ${tf}`); });
    const fvgs = dir === 1 ? (m.bullFVG || []) : (m.bearFVG || []);
    fvgs.forEach(z => { if (z) upd(dir === 1 ? z.lo : z.hi, `FVG ${tf}`); });
    // Breaker & IFVG dari market map (zona yang berbalik fungsi, peran sesuai arah BUY/SELL)
    const mmT = marketMapPayload && marketMapPayload.tf ? marketMapPayload.tf[tf.toUpperCase()] : null;
    const mmZ = mmT && mmT.zona ? [...(mmT.zona.di_dalam || []), ...(mmT.zona.di_bawah || []), ...(mmT.zona.di_atas || [])] : [];
    const wantPeran = dir === 1 ? 'demand' : 'supply';
    mmZ.forEach(z => {
      if (!z || z.peran !== wantPeran) return;
      if (z.jenis !== 'BREAKER' && z.jenis !== 'IFVG') return;
      if (z.status === 'terisi_penuh') return;
      upd(dir === 1 ? Number(z.bawah) : Number(z.atas), `${z.jenis === 'BREAKER' ? 'Breaker' : 'IFVG'} ${tf}`);
    });
    if (Number.isFinite(outer)) break; // TF utama sudah punya invalidasi, tidak perlu fallback
  }
  return { edge: outer, label };
}
function pickIntradayPsychTargets(entry, sl, dir, ctx, smcMap, marketMapPayload, extraLevels) {
  const f = ctx.f;
  const dist = Math.abs(entry - sl);
  const atrVal = ctx.atr > 0 ? ctx.atr : ctx.pip * 20;
  const tp1 = f(entry + dir * dist * 1.0);
  const minGap = Math.max(dist * 0.25, atrVal * 0.35, ctx.pip * 8);
  const maxTpDist = Math.max(dist * 4.5, atrVal * 5.5);

  const cands = [];
  const addCand = (px, prio, label) => {
    if (!Number.isFinite(px)) return;
    const d = dir * (px - entry);
    if (d <= dir * (tp1 - entry) + minGap * 0.75) return;
    if (d > maxTpDist) return;
    cands.push({ px: f(px), dist: d, prio, label });
  };

  // 1. Structural targets from marketMapPayload (M15 -> M30 -> H1, tanpa M5)
  if (marketMapPayload && marketMapPayload.tf) {
    for (const [idx, tk] of ['M15', 'M30', 'H1'].entries()) {
      const mt = marketMapPayload.tf[tk];
      if (!mt) continue;
      if (mt.strong_weak && mt.strong_weak.weak && Number.isFinite(mt.strong_weak.weak.harga)) {
        addCand(mt.strong_weak.weak.harga, 10 + idx, `Weak ${tk}`);
      }
      if (Array.isArray(mt.likuiditas_belum_terambil)) {
        mt.likuiditas_belum_terambil.forEach(eq => addCand(eq && eq.level, 12 + idx, `${eq && eq.jenis ? eq.jenis : 'EQ'} ${tk}`));
      }
      if (mt.level_acuan) {
        addCand(dir === 1 ? mt.level_acuan.high_sebelumnya : mt.level_acuan.low_sebelumnya, 14 + idx, `Prev ${tk}`);
      }
      if (mt.dealing_range) {
        addCand(mt.dealing_range.eq, 16 + idx, `EQ ${tk}`);
        addCand(dir === 1 ? mt.dealing_range.high : mt.dealing_range.low, 13 + idx, `Range ${tk}`);
      }
      if (mt.zona) {
        const oppZ = dir === 1 ? (mt.zona.di_atas || []) : (mt.zona.di_bawah || []);
        oppZ.forEach(z => addCand(dir === 1 ? z.bawah : z.atas, 15 + idx, `${z.jenis || 'Zona'} ${tk}`));
      }
    }
  }

  // 2. Structural targets from smcMap (M15 -> M30 -> H1)
  if (smcMap) {
    for (const [idx, tk] of ['M15', 'M30', 'H1'].entries()) {
      const m = smcMap[tk];
      if (!m) continue;
      const pivs = dir === 1 ? (m.pivotHighs || []) : (m.pivotLows || []);
      pivs.forEach(p => addCand(p, 18 + idx, `Swing ${tk}`));
      const eqs = dir === 1 ? (m.eqh || []) : (m.eql || []);
      eqs.forEach(e => addCand(e && e.price != null ? e.price : e, 13 + idx, `EQ ${tk}`));
      const liqs = dir === 1 ? (m.bsl || []) : (m.ssl || []);
      liqs.forEach(l => addCand(l && l.price != null ? l.price : l, 14 + idx, `Liq ${tk}`));
      const msnrs = dir === 1 ? (m.msnrA || []) : (m.msnrV || []);
      msnrs.forEach(x => addCand(x && x.price, 17 + idx, `MSNR ${tk}`));
      const oppObs = dir === 1
        ? [...(m.internalSupplyOB || []), ...(m.swingSupplyOB || []), ...(m.bearFVG || [])]
        : [...(m.internalDemandOB || []), ...(m.swingDemandOB || []), ...(m.bullFVG || [])];
      oppObs.forEach(z => z && addCand(dir === 1 ? z.lo : z.hi, 19 + idx, `POI Lawan ${tk}`));
    }
  }

  // 3. Key daily/session/pivot levels
  if (extraLevels) {
    addCand(dir === 1 ? extraLevels.pdh : extraLevels.pdl, 11, dir === 1 ? 'PDH' : 'PDL');
    if (extraLevels.pivot_levels) {
      const pv = extraLevels.pivot_levels;
      const keys = dir === 1 ? ['R1', 'R2', 'R3'] : ['S1', 'S2', 'S3'];
      keys.forEach((k, i) => addCand(pv[k], 20 + i, `Pivot ${k}`));
    }
    if (Array.isArray(extraLevels.poolsSummary)) {
      extraLevels.poolsSummary.forEach(p => {
        if (p && ((dir === 1 && p.side === 'BSL') || (dir === -1 && p.side === 'SSL'))) {
          addCand(p.price, 14, `Pool ${p.side}`);
        }
      });
    }
  }

  // 4. Psychological round numbers
  const sym = String(ctx.symbol || '').toUpperCase();
  const psychStep = sym === 'XAUUSD' ? 5 : sym === 'BTCUSD' ? 500 : (ctx.pip === 0.01 ? 0.5 : 0.005);
  const startGrid = dir === 1 ? Math.ceil((tp1 + minGap * 0.75) / psychStep) * psychStep : Math.floor((tp1 - minGap * 0.75) / psychStep) * psychStep;
  for (let k = 0; k < 6; k++) {
    const pLv = startGrid + dir * k * psychStep;
    addCand(pLv, 30 + k, `Psikologis ${f(pLv)}`);
  }

  // Deduplicate nearby levels (keep higher priority), then sort by distance
  cands.sort((a, b) => a.dist - b.dist || a.prio - b.prio);
  const dedup = [];
  for (const c of cands) {
    const near = dedup.find(x => Math.abs(x.px - c.px) < minGap * 0.55);
    if (!near) dedup.push(c);
    else if (c.prio < near.prio) {
      near.px = c.px; near.dist = c.dist; near.prio = c.prio; near.label = c.label;
    }
  }
  dedup.sort((a, b) => a.dist - b.dist);

  const pick1 = dedup.find(c => dir * (c.px - tp1) >= minGap * 0.75);
  const tp2 = pick1 ? pick1.px : f(startGrid);
  const tp2Label = pick1 ? pick1.label : `Psikologis ${tp2}`;

  const pick2 = dedup.find(c => dir * (c.px - tp2) >= minGap * 0.75);
  const nextPsychAfterTp2 = dir === 1 ? Math.ceil((tp2 + minGap) / psychStep) * psychStep : Math.floor((tp2 - minGap) / psychStep) * psychStep;
  const tp3 = pick2 ? pick2.px : f(nextPsychAfterTp2);
  const tp3Label = pick2 ? pick2.label : `Psikologis ${tp3}`;

  return { tp1, tp2, tp3, tp2Label, tp3Label };
}

function pickRangeTargets(entry, sl, dir, ctx, smcMap, marketMapPayload, tf2 = 'M15', tf3 = 'H1') {
  const f = ctx.f;
  const dist = Math.abs(entry - sl);
  const tp1 = f(entry + dir * dist * 1.0);
  const minGap = Math.max(dist * 0.25, ctx.pip * 5);

  const getRangeEdge = (tk) => {
    const dr = marketMapPayload && marketMapPayload.tf && marketMapPayload.tf[tk] && marketMapPayload.tf[tk].dealing_range;
    if (dr) {
      const edge = dir === 1 ? Number(dr.high) : Number(dr.low);
      if (Number.isFinite(edge) && edge > 0) return edge;
    }
    const sm = smcMap && smcMap[tk];
    if (sm && Array.isArray(sm.strongWeakRange) && sm.strongWeakRange.length === 2) {
      const edge = dir === 1 ? Number(sm.strongWeakRange[1]) : Number(sm.strongWeakRange[0]);
      if (Number.isFinite(edge) && edge > 0) return edge;
    }
    if (tk === 'H1' && ctx.h1Range) {
      const edge = dir === 1 ? Number(ctx.h1Range.hi) : Number(ctx.h1Range.lo);
      if (Number.isFinite(edge) && edge > 0) return edge;
    }
    return NaN;
  };

  const edge2 = getRangeEdge(tf2);
  let tp2 = f(entry + dir * dist * 1.5);
  if (Number.isFinite(edge2) && dir * (edge2 - tp1) >= minGap && dir * (edge2 - entry) <= dist * 3.5) {
    tp2 = f(edge2);
  }

  const edge3 = getRangeEdge(tf3);
  let tp3 = f(dir * (tp2 - entry) >= dist * 1.8 ? (tp2 + dir * dist * 0.5) : (entry + dir * dist * 2.0));
  if (Number.isFinite(edge3) && dir * (edge3 - tp2) >= minGap && dir * (edge3 - entry) <= dist * 5.0) {
    tp3 = f(edge3);
  } else if (dir * (tp3 - tp2) < minGap) {
    tp3 = f(tp2 + dir * Math.max(dist * 0.5, minGap));
  }

  return { tp1, tp2, tp3, tp2Label: `Range ${tf2}`, tp3Label: `Range ${tf3}` };
}

function guardManualAI_v255(raw, ctx, style, smcMap, marketMapPayload = null, extraLevels = null) {
  if (!raw || typeof raw !== 'object') return null;
  let sig = String(raw.signal || raw.direction || '').toUpperCase().trim();
  if (sig !== 'BUY' && sig !== 'SELL') return null;
  let counterTrend = false;
  const cons = extraLevels && extraLevels.proTrendConsensus;
  const mmBias = marketMapPayload && marketMapPayload.bias && marketMapPayload.bias.dir;
  const anchorDir = (cons && (cons.dir === 'BUY' || cons.dir === 'SELL'))
    ? cons.dir
    : (mmBias === 'bull' ? 'BUY' : mmBias === 'bear' ? 'SELL' : null);
  if (anchorDir && sig !== anchorDir) {
    const execTk = style === 'Swing' ? 'H1' : (style === 'Intraday' ? 'M15' : 'M5');
    const execEv = smcMap && smcMap[execTk] ? String(smcMap[execTk].lastInternalEvent || smcMap[execTk].lastSwingEvent || '') : '';
    const hasChoch = anchorDir === 'BUY' ? /CHoCH[_ ]BEAR/i.test(execEv) : /CHoCH[_ ]BULL/i.test(execEv);
    // v278: skor bias market_map berskala -1..1 (bukan 0..100). Arah AI tidak
    // dibalik diam-diam: sinyal melawan bias tetap terbit berlabel COUNTER-TREND.
    const mmScore = marketMapPayload && marketMapPayload.bias ? Number(marketMapPayload.bias.score || 0) : 0;
    const strongCons = (cons && Math.abs(Number(cons.score || 0)) >= 2.5) || Math.abs(mmScore) >= 0.6;
    if (!hasChoch && strongCons) counterTrend = true;
  }
  const dir = sig === 'BUY' ? 1 : -1;
  const f = ctx.f;
  const price = ctx.price;
  const atrVal = ctx.atr > 0 ? ctx.atr : ctx.pip * 20;

  // WAJIB LIMIT ORDER SAJA (sesuai aturan Signal Z: tanpa MARKET/NOW agar entry selalu di harga pullback/zona)
  let orderType = 'LIMIT';
  const minPullback = ctx.preNewsActive ? Math.max(ctx.pip * (ctx.symbol === 'XAUUSD' ? 35 : 15), atrVal * 0.75) : Math.max(ctx.pip * 5, atrVal * 0.25);
  const maxLimitDist = style === 'Swing' ? Math.max(atrVal * 5.0, ctx.pip * 350) : style === 'Intraday' ? Math.max(atrVal * 3.5, ctx.pip * 180) : Math.min(atrVal * 2.0, ctx.pip * 75);

  let entry = Number(raw.entry ?? raw.entryPrice ?? 0);
  const wrongSide = (e) => !Number.isFinite(e) || e <= 0 || (dir === 1 ? e >= price : e <= price);
  let flippedByOpp = 0;
  let entrySnapped = false;
  let snappedZone = null;

  // Cek apakah entry AI jatuh di zona TEMBUS / lemah menurut market_map
  let entryInWeakZone = false;
  if (!wrongSide(entry) && marketMapPayload && marketMapPayload.tf) {
    const chkTfs = style === 'Swing' ? ['H1', 'H4', 'D1'] : style === 'Intraday' ? ['M15', 'H1'] : ['M5', 'M15'];
    const wantRole = dir === 1 ? 'demand' : 'supply';
    for (const tk of chkTfs) {
      const mt = marketMapPayload.tf[tk];
      if (!mt || !mt.zona) continue;
      const allZ = [...(mt.zona.di_dalam || []), ...(mt.zona.di_bawah || []), ...(mt.zona.di_atas || [])];
      const hitZ = allZ.find(z => z && z.peran === wantRole && entry >= z.bawah - ctx.pip * 2 && entry <= z.atas + ctx.pip * 2);
      if (hitZ && ((hitZ.reaksi && hitZ.reaksi.prediksi === 'TEMBUS') || (hitZ.kekuatan || 0) < 35)) {
        entryInWeakZone = true;
        break;
      }
    }
  }

  // 1) Jika perlu snap, utamakan kandidat_signal Tier 1-2 dari market_map (sesuai Playbook)
  const tooCloseForPreNews = !!(ctx.preNewsActive && style !== 'Scalping' && Math.abs(entry - price) < minPullback);
  const entryTooClose = !wrongSide(entry) && Math.abs(entry - price) < Math.max(ctx.pip * 5, atrVal * 0.15);
  if ((wrongSide(entry) || Math.abs(entry - price) > maxLimitDist || entryInWeakZone || tooCloseForPreNews || entryTooClose) && marketMapPayload && Array.isArray(marketMapPayload.kandidat_signal)) {
    const wantArah = dir === 1 ? 'BUY' : 'SELL';
    const kand = marketMapPayload.kandidat_signal.find(k =>
      k && String(k.arah || '').toUpperCase() === wantArah &&
      Number.isFinite(Number(k.entry)) &&
      (dir === 1 ? Number(k.entry) < price : Number(k.entry) > price) &&
      Math.abs(Number(k.entry) - price) >= ctx.pip * 2 &&
      Math.abs(Number(k.entry) - price) <= maxLimitDist
    );
    if (kand) {
      entry = Number(kand.entry);
      if (kand.zona && Number.isFinite(Number(kand.zona.bawah)) && Number.isFinite(Number(kand.zona.atas))) {
        snappedZone = { lo: Number(kand.zona.bawah), hi: Number(kand.zona.atas) };
      }
      entrySnapped = true;
    }
  }

  // 2) Jika belum ada kandidat_signal cocok, prioritaskan zona strong (>= 60, fallback >= 45) & fresh/PANTUL dari market_map
  if (!entrySnapped && (wrongSide(entry) || Math.abs(entry - price) > maxLimitDist || entryInWeakZone || tooCloseForPreNews || entryTooClose) && marketMapPayload && marketMapPayload.tf) {
    const mmTfs = style === 'Swing' ? ['H1', 'H4', 'D1'] : style === 'Intraday' ? ['M15', 'H1'] : ['M5', 'M15'];
    const wantRole = dir === 1 ? 'demand' : 'supply';
    const maxZoneW = style === 'Swing' ? atrVal * 3.5 : style === 'Intraday' ? atrVal * 2.5 : atrVal * 1.8;
    const mmCands = [];
    for (const tk of mmTfs) {
      const mt = marketMapPayload.tf[tk];
      if (!mt || !mt.zona) continue;
      const allZ = [...(mt.zona.di_dalam || []), ...(mt.zona.di_bawah || []), ...(mt.zona.di_atas || [])];
      for (const z of allZ) {
        if (!z || z.peran !== wantRole) continue;
        let loZ = z.bawah, hiZ = z.atas;
        if ((hiZ - loZ) > maxZoneW && Array.isArray(z.inti) && z.inti.length === 2 && (z.inti[1] - z.inti[0]) > 0 && (z.inti[1] - z.inti[0]) <= maxZoneW) {
          loZ = z.inti[0]; hiZ = z.inti[1];
        }
        if ((hiZ - loZ) > maxZoneW) continue;
        const edge = dir === 1 ? hiZ : loZ;
        const dist = Math.abs(edge - price);
        if ((dir === 1 ? edge >= price : edge <= price) || dist < ctx.pip * 2 || dist > maxLimitDist) continue;
        if (z.reaksi && z.reaksi.prediksi === 'TEMBUS') continue;
        const qScore = (z.kekuatan || 0)
          + (z.status === 'fresh' ? 18 : z.status === 'tersentuh' ? 4 : -10)
          + (z.reaksi && z.reaksi.prediksi === 'PANTUL' ? 12 : z.reaksi && z.reaksi.prediksi === 'SWEEP_LALU_PANTUL' ? 8 : 0)
          + (z.overlap_htf ? 8 : 0)
          - (dist / (atrVal || 1)) * 6;
        if ((z.kekuatan || 0) >= 45) mmCands.push({ z: { lo: loZ, hi: hiZ }, edge, qScore: qScore + ((z.kekuatan || 0) >= 60 ? 25 : 0) });
      }
    }
    if (mmCands.length) {
      mmCands.sort((a, b) => b.qScore - a.qScore);
      snappedZone = mmCands[0].z;
      entry = mmCands[0].edge;
      entrySnapped = true;
    }
  }

  if (!entrySnapped && (wrongSide(entry) || Math.abs(entry - price) > maxLimitDist || entryTooClose) && smcMap) {
    const searchTfs = style === 'Swing' ? ['H1', 'H4', 'D1'] : style === 'Intraday' ? ['M15', 'H1'] : ['M5', 'M15'];
    for (const tk of searchTfs) {
      const m = smcMap[tk];
      if (!m) continue;
      const zones = (dir === 1
        ? [...(m.internalDemandOB || []), ...(m.bullFVG || []), ...(m.swingDemandOB || [])]
        : [...(m.internalSupplyOB || []), ...(m.bearFVG || []), ...(m.swingSupplyOB || [])])
        .filter(z => Number.isFinite(z.lo) && Number.isFinite(z.hi))
        .map(z => {
          const edge = dir === 1 ? z.hi : z.lo;
          const mid = (z.lo + z.hi) / 2;
          const cand = (dir === 1 ? edge < price : edge > price) ? edge : ((dir === 1 ? mid < price : mid > price) ? mid : NaN);
          return { z, edge: cand, dist: Number.isFinite(cand) ? Math.abs(cand - price) : Infinity };
        })
        .filter(item => Number.isFinite(item.edge) && item.dist >= ctx.pip * 2 && item.dist <= maxLimitDist)
        .sort((a, b) => a.dist - b.dist);
      if (zones.length) {
        snappedZone = zones[0].z;
        entry = zones[0].edge;
        entrySnapped = true;
        break;
      }
    }
  }
  if (wrongSide(entry) || Math.abs(entry - price) > maxLimitDist || entryTooClose) {
    // v278: guard tidak mengarang entry dekat harga. Kembalikan null agar
    // fallback deterministik memilih setup alternatif terkuat (termasuk pantulan LTF).
    return null;
  }
  entry = f(entry);

  let sl = Number(raw.sl);
  const ps = (typeof __m !== 'undefined' && __m['lib/framework-manual.js'] && __m['lib/framework-manual.js'].pairSpec)
    ? __m['lib/framework-manual.js'].pairSpec(ctx.symbol, price, ctx.pip, style)
    : null;
  // Scalping M5: gunakan invalidasi Swing/FVG M5 terdekat tanpa floor 28 pip atau pelebaran volatilitas sesi
  const h1Span = (ctx.h1Range && ctx.h1Range.span > 0) ? ctx.h1Range.span : 0;
  const minSL = style === 'Scalping'
    ? Math.max(atrVal * 0.65, ctx.symbol === 'XAUUSD' ? ctx.pip * 25 : (ctx.symbol === 'BTCUSD' ? ctx.pip * 150 : (ctx.symbol === 'ETHUSD' ? ctx.pip * 80 : ctx.pip * 10)))
    : style === 'Intraday'
      ? Math.max(atrVal * 1.15, (ctx.symbol === 'XAUUSD' ? ctx.pip * 45 : (ctx.symbol === 'BTCUSD' ? ctx.pip * 280 : (ctx.symbol === 'ETHUSD' ? ctx.pip * 150 : ctx.pip * 16))) * (ctx.sessMult || 1.0))
      : Math.max(ps ? ps.slMin : atrVal * 1.2, atrVal * 1.0, h1Span > 0 ? h1Span * 0.12 : 0, ctx.symbol === 'BTCUSD' ? ctx.pip * 500 : (ctx.symbol === 'ETHUSD' ? ctx.pip * 300 : ctx.pip * 12));
  const effMinSL = (ctx.preNewsActive && style !== 'Scalping') ? (minSL * 1.2) : minSL;
  const biasOf = (m) => !m ? 0 : (m.swingTrend === 'BULLISH' ? 1 : m.swingTrend === 'BEARISH' ? -1 : 0);
  const intraDir = smcMap ? (biasOf(smcMap.M15) || biasOf(smcMap.H1)) : 0;
  const swingDir = smcMap ? (biasOf(smcMap.H1) || biasOf(smcMap.H4)) : 0;
  const isScalpCounter = style === 'Scalping' && ((intraDir !== 0 && dir !== intraDir) || (swingDir !== 0 && dir !== swingDir));
  const isIntraCounter = style === 'Intraday' && (swingDir !== 0 && dir !== swingDir);
  const swingFloorMax = ctx.symbol === 'XAUUSD' ? ctx.pip * 250 : (ctx.symbol === 'BTCUSD' ? ctx.pip * 1400 : (ctx.symbol === 'ETHUSD' ? ctx.pip * 700 : ctx.pip * 120));
  const swingMaxSL = Math.max(swingFloorMax, atrVal * 5.0, h1Span > 0 ? Math.max(minSL * 1.5, h1Span * 0.55) : 0);
  const intraFloorMax = isIntraCounter
    ? (ctx.symbol === 'XAUUSD' ? ctx.pip * 90 : (ctx.symbol === 'BTCUSD' ? ctx.pip * 550 : (ctx.symbol === 'ETHUSD' ? ctx.pip * 300 : ctx.pip * 45)))
    : (ctx.symbol === 'XAUUSD' ? ctx.pip * 120 : (ctx.symbol === 'BTCUSD' ? ctx.pip * 700 : (ctx.symbol === 'ETHUSD' ? ctx.pip * 400 : ctx.pip * 60)));
  const maxReasonableSL = style === 'Swing'
    ? swingMaxSL
    : style === 'Intraday'
      ? Math.max(intraFloorMax, atrVal * 4.0)
      : (atrVal * 2.2);
  const invInfo = outerInvalidationEdge(smcMap, style, dir, entry, atrVal, maxReasonableSL, ctx.symbol, marketMapPayload);
  const nearSwing = invInfo.edge;
  let invLabel = invInfo.label || (style === 'Scalping' ? 'Swing/Zona M5' : 'Struktur');
  let invPoint = nearSwing;

  const calcPctBuf = (edgePx) => {
    const baseD = Math.abs(entry - edgePx);
    return Math.max(baseD * 0.15, ctx.pip * 3);
  };

  if (entrySnapped) {
    if (snappedZone) {
      let zEdge = dir === 1 ? snappedZone.lo : snappedZone.hi;
      invLabel = 'Garis Akhir Zona POI';
      invPoint = zEdge;
      const bufPx = calcPctBuf(zEdge);
      const zSl = dir === 1 ? (zEdge - bufPx) : (zEdge + bufPx);
      const zDist = Math.max(effMinSL, Math.min(maxReasonableSL * 1.25, Math.abs(entry - zSl)));
      sl = f(entry - dir * zDist);
    } else if (Number.isFinite(nearSwing)) {
      invPoint = nearSwing;
      const bufPx = calcPctBuf(nearSwing);
      const zDist = Math.max(effMinSL, Math.min(maxReasonableSL * 1.25, Math.abs(entry - nearSwing) + bufPx));
      sl = f(entry - dir * zDist);
    } else {
      sl = f(entry - dir * Math.max(effMinSL, atrVal * 1.4));
      invPoint = sl;
    }
  }
  const validSide = Number.isFinite(sl) && (dir === 1 ? sl < entry : sl > entry);
  let dist = validSide ? Math.abs(entry - sl) : 0;
  if (!validSide || dist < effMinSL || dist > maxReasonableSL * 1.6) {
    if (Number.isFinite(nearSwing)) {
      invPoint = nearSwing;
      const bufPx = calcPctBuf(nearSwing);
      const defDist = Math.max(effMinSL, Math.min(maxReasonableSL * 1.25, Math.abs(entry - nearSwing) + bufPx));
      sl = f(entry - dir * defDist);
    } else {
      const defDist = Math.max(effMinSL, Math.min(maxReasonableSL, atrVal * 1.4));
      sl = f(entry - dir * defDist);
      invPoint = sl;
    }
    dist = Math.abs(entry - sl);
  } else {
    if (Number.isFinite(nearSwing) && (dir === 1 ? sl >= nearSwing : sl <= nearSwing)) {
      invPoint = nearSwing;
      const bufPx = calcPctBuf(nearSwing);
      const pushed = dir === 1 ? (nearSwing - bufPx) : (nearSwing + bufPx);
      if (Math.abs(entry - pushed) <= maxReasonableSL * 1.25) {
        sl = f(pushed);
        dist = Math.abs(entry - sl);
      }
    }
    sl = f(sl);
  }
  const appliedBufPx = Number.isFinite(invPoint) ? Math.max(0, Math.abs(sl - invPoint)) : 0;
  const appliedBufPip = Number((appliedBufPx / ctx.pip).toFixed(1));
  const slReasonNote = Number.isFinite(invPoint) && appliedBufPx > 0
    ? ` Invalidasi ${invLabel} @ ${f(invPoint)} + buffer 15% (${f(appliedBufPx)} / ${appliedBufPip} pip) → SL ${sl}.`
    : '';

  // v290: semua style SignalZ TP RR tetap 1:1 / 1:1.5 / 1:2 dari R entry-SL final.
  let tp1 = f(entry + dir * dist * 1.0);
  let tp2 = f(entry + dir * dist * 1.5);
  let tp3 = f(entry + dir * dist * 2.0);

  // Pertahankan keputusan MARKET/LIMIT dari AI agar sinkron dengan reason & thinking_steps
  const finalDir = dir;
  const finalSig = finalDir === 1 ? 'BUY' : 'SELL';
  const convRaw = Number(raw.conviction);
  const convMissing = !Number.isFinite(convRaw) || convRaw <= 0;
  // Conviction hilang/invalid = rendah jujur (42), bukan dinaikkan jadi 68.
  const conv = convMissing ? 42 : Math.max(35, Math.min(92, Math.round(convRaw)));
  return {
    signal: finalSig,
    dir: finalDir,
    orderType,
    entry,
    sl,
    tp1,
    tp2,
    tp3,
    conviction: conv,
    convictionMissing: convMissing,
    counterTrend,
    entrySnapped,
    setup: String(raw.setup || raw.zone || 'SMC Structure Setup').slice(0, 80),
    reason: (String(raw.reason || raw.reasonId || '').trim() + slReasonNote).trim(),
    reasonEn: String(raw.reasonEn || raw.reason || '').trim(),
    thinking_steps: Array.isArray(raw.thinking_steps) ? raw.thinking_steps.map(String) : null,
    thinking_steps_en: Array.isArray(raw.thinking_steps_en) ? raw.thinking_steps_en.map(String) : null,
  };
}


// ── MARKET_MAP ENGINE (D1 -> M1 Structure, Zone Strength, Tier & Candidate Plans) ──
const { analyzeAll: mmAnalyzeAll, toAIPayload: mmToAIPayload, validateSignal: mmValidateSignal } = (() => {

/**
 * market_map.js — Preprocessing market structure untuk AI signal (D1 > M1)
 *
 * Kode menghitung fitur (swing, BOS/CHoCH, OB, FVG, breaker/IFVG, likuiditas,
 * sweep, dealing range, strong/weak), memberi skor kekuatan zona, dan
 * memperkirakan zona akan PANTUL atau DITEMBUS. AI hanya menafsirkan hasilnya.
 *
 * Format candle (urut lama -> baru):  { time, open, high, low, close }
 * Candle TERAKHIR dianggap masih berjalan (forming) dan tidak dipakai untuk
 * struktur (cfg.dropForming = true). Harga sekarang = close candle terakhir.
 *
 * Pemakaian:
 *   const mm = require('./market_map');
 *   const res = mm.analyzeAll({ D1, H4, H1, M15, M5, M1 }, { mode: 'intraday' });
 *   const payload = mm.toAIPayload(res, { digits: 2 });   // kirim ke AI
 *   const cek = mm.validateSignal(sinyalDariAI, payload); // validasi sebelum kirim
 *
 * CATATAN: bobot skor & probabilitas adalah heuristik awal, BELUM dikalibrasi.
 * Backtest di data historis lalu setel WEIGHTS / angka di predictReaction().
 */

const CFG = {
  atrPeriod: 14,
  swingLeft: 3,
  swingRight: 3,
  eqTolAtr: 0.1,      // toleransi equal high/low (x ATR)
  fvgMinAtr: 0.1,     // ukuran minimum FVG (x ATR)
  dispBodyAtr: 1.2,   // body >= ini x ATR dianggap displacement
  maxZonesPerTf: 12,
  lookback: 300,
  dropForming: true,
  rangeFlips: 3,      // >=3 pergantian arah dari 4 event terakhir = range
  digits: 2,
};

const TF_ORDER = ['W1', 'D1', 'H4', 'H1', 'M30', 'M15', 'M5', 'M3', 'M1'];
const TF_WEIGHT = { W1: 3, D1: 3, H4: 2.5, H1: 2, M30: 1.5, M15: 1.5, M5: 1, M3: 0.8, M1: 0.5 };

const MODES = {
  scalping: { bias: ['H1', 'M15'], area: ['M15', 'M5'], confirm: 'M5',  entry: 'M5' },
  intraday: { bias: ['H4', 'H1'],  area: ['H1', 'M15'], confirm: 'M15', entry: 'M15' },
  swing:    { bias: ['D1', 'H4'],  area: ['H4', 'H1'],  confirm: 'H1',  entry: 'H1' },
};

// Skor maksimum tiap komponen kekuatan zona (total 100)
const CAUSE_SCORE = { CHoCH: 20, BOS: 14, BREAKER: 16, IFVG: 10, FVG: 6 };

// ----------------------------------------------------------------- helpers
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sigmoid = (x) => 1 / (1 + Math.exp(-x));

function atrSeries(c, period) {
  const out = new Array(c.length).fill(null);
  let prev = null;
  let sum = 0;
  for (let i = 0; i < c.length; i++) {
    const tr = i === 0
      ? c[i].high - c[i].low
      : Math.max(c[i].high - c[i].low, Math.abs(c[i].high - c[i - 1].close), Math.abs(c[i].low - c[i - 1].close));
    if (i < period) {
      sum += tr;
      if (i === period - 1) { prev = sum / period; out[i] = prev; }
    } else {
      prev = (prev * (period - 1) + tr) / period;
      out[i] = prev;
    }
  }
  return out;
}

function rawSwings(c, left, right) {
  const s = [];
  for (let i = left; i < c.length - right; i++) {
    let ph = true;
    let pl = true;
    for (let k = 1; k <= left; k++) {
      if (c[i - k].high >= c[i].high) ph = false;
      if (c[i - k].low <= c[i].low) pl = false;
    }
    for (let k = 1; k <= right; k++) {
      if (c[i + k].high > c[i].high) ph = false;
      if (c[i + k].low < c[i].low) pl = false;
    }
    if (ph) s.push({ idx: i, type: 'high', price: c[i].high, time: c[i].time, confirm: i + right });
    if (pl) s.push({ idx: i, type: 'low', price: c[i].low, time: c[i].time, confirm: i + right });
  }
  return s;
}

// swing harus selang-seling high/low; yang berurutan sejenis digabung (ambil paling ekstrem)
function alternate(sw) {
  const out = [];
  for (const s of sw) {
    const last = out[out.length - 1];
    if (last && last.type === s.type) {
      if ((s.type === 'high' && s.price > last.price) || (s.type === 'low' && s.price < last.price)) {
        out[out.length - 1] = s;
      }
    } else {
      out.push(s);
    }
  }
  return out;
}

// ------------------------------------------------- struktur: BOS / CHoCH
function buildStructure(c, swings) {
  const events = [];
  const bySwing = swings.slice().sort((a, b) => a.confirm - b.confirm);
  let trend = null;
  let aHigh = null;
  let aLow = null;
  let si = 0;
  for (let i = 0; i < c.length; i++) {
    while (si < bySwing.length && bySwing[si].confirm <= i) {
      const s = bySwing[si++];
      if (s.type === 'high') { if (!aHigh || s.idx > aHigh.idx) aHigh = s; }
      else if (!aLow || s.idx > aLow.idx) aLow = s;
    }
    const cl = c[i].close;
    if (aHigh && cl > aHigh.price) {
      let o = aHigh.idx;
      let lo = Infinity;
      for (let k = aHigh.idx; k <= i; k++) if (c[k].low < lo) { lo = c[k].low; o = k; }
      events.push({
        type: trend === 'bear' ? 'CHoCH' : 'BOS', dir: 'bull', idx: i, time: c[i].time,
        level: aHigh.price, swingIdx: aHigh.idx, originIdx: o, originPrice: lo,
      });
      trend = 'bull';
      aHigh = null;
    } else if (aLow && cl < aLow.price) {
      let o = aLow.idx;
      let hi = -Infinity;
      for (let k = aLow.idx; k <= i; k++) if (c[k].high > hi) { hi = c[k].high; o = k; }
      events.push({
        type: trend === 'bull' ? 'CHoCH' : 'BOS', dir: 'bear', idx: i, time: c[i].time,
        level: aLow.price, swingIdx: aLow.idx, originIdx: o, originPrice: hi,
      });
      trend = 'bear';
      aLow = null;
    }
  }
  return { events, trend };
}

function trendState(st, cfg) {
  const ev = st.events.slice(-4);
  let flips = 0;
  for (let i = 1; i < ev.length; i++) if (ev[i].dir !== ev[i - 1].dir) flips++;
  if (ev.length >= 3 && flips >= cfg.rangeFlips) return 'range';
  return st.trend || 'range';
}

// ------------------------------------------------------------ likuiditas
function findEQ(rawSw, atr, tolAtr, c) {
  const tol = atr * tolAtr;
  const res = [];
  for (const type of ['high', 'low']) {
    const arr = rawSw.filter((s) => s.type === type).slice(-30);
    const used = new Set();
    for (let a = 0; a < arr.length; a++) {
      if (used.has(a)) continue;
      const grp = [a];
      for (let b = a + 1; b < arr.length; b++) {
        if (Math.abs(arr[b].price - arr[a].price) <= tol) grp.push(b);
      }
      if (grp.length < 2) continue;
      grp.forEach((g) => used.add(g));
      const prices = grp.map((g) => arr[g].price);
      const level = type === 'high' ? Math.max(...prices) : Math.min(...prices);
      const lastIdx = arr[grp[grp.length - 1]].idx;
      let taken = false;
      for (let j = lastIdx + 1; j < c.length; j++) {
        if (type === 'high' ? c[j].high > level : c[j].low < level) { taken = true; break; }
      }
      res.push({ type: type === 'high' ? 'EQH' : 'EQL', level, count: grp.length, lastIdx, taken });
    }
  }
  return res;
}

// sweep = wick menembus level tapi close kembali di sisi semula
function findSweeps(c, rawSw, eqs) {
  const levels = rawSw.map((s) => ({ level: s.price, side: s.type, from: s.confirm }));
  eqs.forEach((e) => levels.push({ level: e.level, side: e.type === 'EQH' ? 'high' : 'low', from: e.lastIdx }));
  const map = new Map();
  for (const L of levels) {
    for (let j = L.from + 1; j < c.length; j++) {
      if (L.side === 'high' && c[j].high > L.level) {
        if (c[j].close <= L.level) {
          const key = j + 'h';
          if (!map.has(key) || map.get(key).level < L.level) {
            map.set(key, { side: 'high', level: L.level, idx: j, time: c[j].time, wick: c[j].high - L.level });
          }
        }
        break;
      }
      if (L.side === 'low' && c[j].low < L.level) {
        if (c[j].close >= L.level) {
          const key = j + 'l';
          if (!map.has(key) || map.get(key).level > L.level) {
            map.set(key, { side: 'low', level: L.level, idx: j, time: c[j].time, wick: L.level - c[j].low });
          }
        }
        break;
      }
    }
  }
  return [...map.values()].sort((a, b) => a.idx - b.idx);
}

// ------------------------------------------------------------ FVG & OB
function findFVG(c, atrAt, cfg, events) {
  const out = [];
  for (let i = 2; i < c.length; i++) {
    const a = c[i - 2];
    const z = c[i];
    const minGap = atrAt(i) * cfg.fvgMinAtr;
    let dir = null;
    let bottom;
    let top;
    if (z.low > a.high && z.low - a.high >= minGap) { dir = 'bull'; bottom = a.high; top = z.low; }
    else if (z.high < a.low && a.low - z.high >= minGap) { dir = 'bear'; bottom = z.high; top = a.low; }
    if (!dir) continue;
    const span = Math.max(a.high, c[i - 1].high, z.high) - Math.min(a.low, c[i - 1].low, z.low);
    const ev = events.find((e) => e.dir === dir && e.idx >= i - 1 && e.idx <= i + 2);
    out.push({
      kind: 'FVG', dir, top, bottom, core: [bottom, top], mid: (top + bottom) / 2,
      idx: i, time: c[i].time, legAtr: span / atrAt(i), hasFvg: true,
      cause: ev ? ev.type : 'FVG', startEval: i + 1,
    });
  }
  return out;
}

function findOB(c, events, fvgs, atrAt) {
  const out = [];
  const seen = new Set();
  for (const ev of events) {
    const o = ev.originIdx;
    let ob = null;
    for (let k = o; k >= Math.max(0, o - 3); k--) {
      if (ev.dir === 'bull' && c[k].close < c[k].open) { ob = k; break; }
      if (ev.dir === 'bear' && c[k].close > c[k].open) { ob = k; break; }
    }
    if (ob === null) ob = o;
    const key = ob + ev.dir;
    if (seen.has(key)) continue;
    seen.add(key);
    const k = c[ob];
    const bTop = Math.max(k.open, k.close);
    const bBot = Math.min(k.open, k.close);
    const end = Math.min(c.length - 1, ev.idx + 5);
    let leg = 0;
    if (ev.dir === 'bull') {
      let mh = -Infinity;
      for (let j = ob; j <= end; j++) mh = Math.max(mh, c[j].high);
      leg = mh - k.low;
    } else {
      let ml = Infinity;
      for (let j = ob; j <= end; j++) ml = Math.min(ml, c[j].low);
      leg = k.high - ml;
    }
    const hasFvg = fvgs.some((f) => f.dir === ev.dir && f.idx > ob && f.idx <= ev.idx + 2);
    out.push({
      kind: 'OB', dir: ev.dir, top: k.high, bottom: k.low, core: [bBot, bTop], mid: (bTop + bBot) / 2,
      idx: ob, time: k.time, legAtr: leg / atrAt(ev.idx), hasFvg, cause: ev.type, startEval: ev.idx + 1,
    });
  }
  return out;
}

// riwayat zona setelah terbentuk: sentuhan, mitigasi, tembus
function evalZone(c, z, start) {
  let touches = 0;
  let inside = false;
  let extreme = z.dir === 'bull' ? Infinity : -Infinity;
  let mitigated = false;
  let broken = false;
  let breakIdx = -1;
  for (let j = start; j < c.length; j++) {
    const k = c[j];
    const enter = k.low <= z.top && k.high >= z.bottom;
    if (enter && !inside) touches++;
    inside = enter;
    if (z.dir === 'bull') {
      if (enter) extreme = Math.min(extreme, k.low);
      if (k.close < z.mid) mitigated = true;
      if (k.close < z.bottom) { broken = true; breakIdx = j; break; }
    } else {
      if (enter) extreme = Math.max(extreme, k.high);
      if (k.close > z.mid) mitigated = true;
      if (k.close > z.top) { broken = true; breakIdx = j; break; }
    }
  }
  const h = z.top - z.bottom || 1e-9;
  let fill = 0;
  if (Number.isFinite(extreme)) {
    fill = z.dir === 'bull' ? (z.top - extreme) / h : (extreme - z.bottom) / h;
  }
  return { touches, fill: clamp(fill, 0, 1), mitigated, broken, breakIdx };
}

// zona yang ditembus close penuh berubah fungsi: OB -> BREAKER, FVG -> IFVG
function lifecycle(c, base) {
  let z = { ...base };
  const e = evalZone(c, z, z.startEval);
  z.touches = e.touches; z.fill = e.fill; z.mitigated = e.mitigated;
  if (e.broken) {
    z = {
      ...z, kind: z.kind === 'OB' ? 'BREAKER' : 'IFVG', origKind: z.kind,
      dir: z.dir === 'bull' ? 'bear' : 'bull', brokenIdx: e.breakIdx,
      cause: z.kind === 'OB' ? 'BREAKER' : 'IFVG',
    };
    const e2 = evalZone(c, z, e.breakIdx + 1);
    if (e2.broken) return null;
    z.touches = e2.touches; z.fill = e2.fill; z.mitigated = e2.mitigated;
  }
  z.status = z.touches === 0 ? 'fresh' : (z.fill >= 1 ? 'terisi_penuh' : 'tersentuh');
  return z;
}

// ------------------------------------------------------ gap pembukaan
function findGaps(c, atrAt) {
  const out = [];
  const start = Math.max(1, c.length - 100);
  for (let i = start; i < c.length; i++) {
    const gap = c[i].open - c[i - 1].close;
    if (Math.abs(gap) < 0.3 * atrAt(i)) continue;
    const lvl = c[i - 1].close;
    let filled = false;
    for (let j = i; j < c.length; j++) {
      if (gap > 0 ? c[j].low <= lvl : c[j].high >= lvl) { filled = true; break; }
    }
    if (!filled) out.push({ dir: gap > 0 ? 'up' : 'down', from: lvl, to: c[i].open, idx: i, time: c[i].time });
  }
  return out.slice(-3);
}

// ----------------------------------------------------- analisa satu TF
function analyzeStructure(candlesIn, userCfg = {}) {
  const cfg = { ...CFG, ...userCfg };
  if (!Array.isArray(candlesIn) || candlesIn.length < 40) {
    return { ok: false, tf: cfg.tf, reason: 'butuh minimal 40 candle' };
  }
  const all = candlesIn.slice(-(cfg.lookback + 1));
  const price = all[all.length - 1].close;
  const c = cfg.dropForming ? all.slice(0, -1) : all;
  const n = c.length;

  const atrArr = atrSeries(c, cfg.atrPeriod);
  const firstAtr = atrArr.find((v) => v != null) ?? (c.reduce((s, k) => s + (k.high - k.low), 0) / n);
  const atrAt = (i) => (atrArr[i] ?? firstAtr);
  const atr = atrAt(n - 1);

  const raw = rawSwings(c, cfg.swingLeft, cfg.swingRight);
  const alt = alternate(raw);
  const st = buildStructure(c, alt);
  const stMinor = buildStructure(c, alternate(rawSwings(c, 1, 1)));
  const trend = trendState(st, cfg);
  const internalTrend = trendState(stMinor, cfg);

  // dealing range
  const lastHigh = [...alt].reverse().find((s) => s.type === 'high');
  const lastLow = [...alt].reverse().find((s) => s.type === 'low');
  let range = null;
  if (lastHigh && lastLow && lastHigh.price > lastLow.price) {
    const pos = (price - lastLow.price) / (lastHigh.price - lastLow.price);
    range = {
      high: lastHigh.price, low: lastLow.price, eq: (lastHigh.price + lastLow.price) / 2, pos,
      zone: Math.abs(pos - 0.5) < 0.05 ? 'equilibrium' : (pos < 0.5 ? 'discount' : 'premium'),
    };
    const rh = range.high - range.low;
    // OTE (retracement 0.618-0.786): buy di bawah dari high, sell di atas dari low
    range.ote = {
      buy: [range.high - 0.786 * rh, range.high - 0.618 * rh],
      sell: [range.low + 0.618 * rh, range.low + 0.786 * rh],
    };
  }

  // strong / weak high-low
  let strongWeak = null;
  const lastBull = [...st.events].reverse().find((e) => e.dir === 'bull');
  const lastBear = [...st.events].reverse().find((e) => e.dir === 'bear');
  if (trend === 'bull' && lastBull) {
    let wk = -Infinity;
    for (let j = lastBull.originIdx; j < n; j++) wk = Math.max(wk, c[j].high);
    strongWeak = {
      strong: { type: 'low', price: lastBull.originPrice, catatan: 'low pemicu BOS/CHoCH naik (protected low); close di bawahnya = tren naik rusak' },
      weak: { type: 'high', price: wk, catatan: 'high terakhir, target likuiditas (cenderung diambil)' },
    };
  } else if (trend === 'bear' && lastBear) {
    let wk = Infinity;
    for (let j = lastBear.originIdx; j < n; j++) wk = Math.min(wk, c[j].low);
    strongWeak = {
      strong: { type: 'high', price: lastBear.originPrice, catatan: 'high pemicu BOS/CHoCH turun (protected high); close di atasnya = tren turun rusak' },
      weak: { type: 'low', price: wk, catatan: 'low terakhir, target likuiditas (cenderung diambil)' },
    };
  }

  const eq = findEQ(raw, atr, cfg.eqTolAtr, c);
  const sweeps = findSweeps(c, raw, eq);
  const gaps = findGaps(c, atrAt);

  // zona
  const fvgs = findFVG(c, atrAt, cfg, st.events);
  const obs = findOB(c, st.events, fvgs, atrAt);
  let zones = [...obs, ...fvgs].map((z) => lifecycle(c, z)).filter(Boolean);
  zones = zones.filter((z) => !(z.kind === 'FVG' && z.fill >= 1 && z.touches >= 2));
  zones.forEach((z) => {
    z.tf = cfg.tf;
    z.id = `${cfg.tf || 'TF'}-${z.kind}-${z.idx}`;
    z.age = n - 1 - z.idx;
    z.sweptBefore = sweeps.some((s) => s.idx >= z.idx - 10 && s.idx <= z.idx + 2 && s.side === (z.dir === 'bull' ? 'low' : 'high'));
    if (price >= z.bottom && price <= z.top) z.rel = 'inside';
    else if (z.dir === 'bull') z.rel = price > z.top ? 'support_di_bawah' : 'ditembus_berjalan';
    else z.rel = price < z.bottom ? 'resistance_di_atas' : 'ditembus_berjalan';
    z.distAtr = z.rel === 'inside' ? 0 : Math.abs(price > z.top ? price - z.top : z.bottom - price) / atr;
  });
  zones.sort((a, b) => a.distAtr - b.distAtr);
  zones = zones.slice(0, cfg.maxZonesPerTf);

  const a = {
    ok: true, tf: cfg.tf, price, atr, candles: n, trend, internalTrend,
    events: st.events.slice(-6).map((e) => ({ type: e.type, dir: e.dir, level: e.level, idx: e.idx, time: e.time })),
    range, strongWeak, eq, sweeps: sweeps.slice(-6), gaps,
    ref: { prevHigh: c[n - 1].high, prevLow: c[n - 1].low },
    zones,
  };
  Object.defineProperty(a, '_c', { value: c, enumerable: false });
  Object.defineProperty(a, '_atrAt', { value: atrAt, enumerable: false });
  Object.defineProperty(a, '_events', { value: st.events, enumerable: false });
  Object.defineProperty(a, '_cfg', { value: cfg, enumerable: false });
  return a;
}

// ------------------------------------------------ kekuatan zona (strong/weak)
function overlaps(a, b) { return a.bottom <= b.top && b.bottom <= a.top; }

function scoreStrength(a, bias) {
  for (const z of a.zones) {
    const f = {};
    f.displacement = clamp(z.legAtr / 4, 0, 1) * 20 + (z.hasFvg ? 5 : 0);
    f.struktur = CAUSE_SCORE[z.cause] ?? 6;
    let fresh = z.touches === 0 ? 20 : z.touches === 1 ? 12 : z.touches === 2 ? 5 : 0;
    if (z.mitigated) fresh *= 0.4;
    f.kesegaran = fresh;
    if (a.range) {
      const zp = (z.mid - a.range.low) / (a.range.high - a.range.low);
      f.lokasi = z.dir === 'bull' ? clamp((0.5 - zp) / 0.5, 0, 1) * 15 : clamp((zp - 0.5) / 0.5, 0, 1) * 15;
    } else f.lokasi = 7;
    f.htf = bias === z.dir ? 10 : (bias === 'neutral' || !bias ? 5 : 0);
    f.sweep = z.sweptBefore ? 5 : 0;
    z.overlap = a.zones.some((o) => o !== z && o.dir === z.dir && overlaps(o, z));
    f.konfluens = z.overlap ? 5 : 0;
    f.ukuran = (z.top - z.bottom) / a.atr > 2.5 ? -10 : 0;
    z.factors = f;
    z.strength = Math.round(clamp(Object.values(f).reduce((s, v) => s + v, 0), 0, 100));
  }
}

function labelZones(a) {
  for (const z of a.zones) {
    // strong >= 60, weak < 60. Tier A >= 70 (dipakai aturan mode ketat makro)
    z.label = z.strength >= 60 ? 'strong' : 'weak';
    z.tier = z.strength >= 70 ? 'A' : z.strength >= 60 ? 'B' : 'C';
  }
}

// ------------------------------------------- tembus atau pantul (reaksi)
function approachMetrics(a, z) {
  const c = a._c;
  const n = c.length;
  const seg = c.slice(Math.max(0, n - 6));
  const atr = a.atr;
  const down = z.dir === 'bull'; // menuju demand = bergerak turun
  let impulsive = false;
  let bodies = 0;
  let cnt = 0;
  for (const k of seg) {
    const toward = down ? k.close < k.open : k.close > k.open;
    const b = Math.abs(k.close - k.open);
    if (toward) {
      bodies += b; cnt++;
      if (b >= a._cfg.dispBodyAtr * atr) impulsive = true;
    }
  }
  let consec = 0;
  for (let i = seg.length - 1; i >= 0; i--) {
    const toward = down ? seg[i].close < seg[i].open : seg[i].close > seg[i].open;
    if (toward) consec++; else break;
  }
  const net = down ? seg[0].open - seg[seg.length - 1].close : seg[seg.length - 1].close - seg[0].open;
  return { impulsive, consec, netAtr: net / atr, avgBodyAtr: cnt ? bodies / cnt / atr : 0, corrective: !impulsive && consec <= 3 };
}

function predictReaction(a, z, bias) {
  const ap = approachMetrics(a, z);
  const parts = [];
  let s = 0;
  const add = (v, msg) => { s += v; parts.push({ v, msg }); };

  add((z.strength - 60) / 20, `kekuatan zona ${z.strength} (${z.label})`);
  if (a.trend === 'bull' || a.trend === 'bear') {
    const ok = a.trend === z.dir;
    add(ok ? 1 : -1, ok ? 'searah struktur TF ini' : 'melawan struktur TF ini');
  } else add(0, 'struktur TF ini range');
  if (bias === 'bull' || bias === 'bear') {
    const ok = bias === z.dir;
    add(ok ? 0.8 : -0.8, ok ? 'searah bias HTF' : 'melawan bias HTF');
  }
  if (ap.impulsive) add(-1.0, 'harga mendekat dengan displacement (momentum kuat)');
  else if (ap.corrective) add(0.6, 'harga mendekat korektif (momentum lemah)');
  if (ap.consec >= 5) add(-0.5, `${ap.consec} close beruntun menuju zona`);
  if (z.touches === 0) add(0.4, 'sentuhan pertama (order belum terpakai)');
  else if (z.touches >= 3) add(-0.8, `sudah ${z.touches}x disentuh (order terkikis)`);
  if (z.mitigated) add(-0.7, 'sudah ditutup melewati titik tengah (mitigasi)');
  const chochAgainst = a._events.some((e) => e.idx > z.idx && e.type === 'CHoCH' && e.dir !== z.dir);
  if (chochAgainst && a.trend !== z.dir) add(-1.0, 'CHoCH melawan arah zona sejak zona terbentuk');
  if (a.range) {
    const zp = (z.mid - a.range.low) / (a.range.high - a.range.low);
    const okLoc = z.dir === 'bull' ? zp < 0.5 : zp > 0.5;
    add(okLoc ? 0.5 : -0.5, okLoc ? 'lokasi benar (discount/premium)' : 'lokasi salah (buy di premium / sell di discount)');
  }
  if (z.rel === 'ditembus_berjalan') add(-1.5, 'harga sudah melewati tepi zona (belum close)');

  const sweepRisk = a.eq.some((e) => !e.taken && (z.dir === 'bull'
    ? e.type === 'EQL' && e.level < z.bottom && z.bottom - e.level <= 1.5 * a.atr
    : e.type === 'EQH' && e.level > z.top && e.level - z.top <= 1.5 * a.atr));
  if (sweepRisk) add(-0.3, 'EQ liquidity belum terambil tepat di luar zona (magnet sweep)');

  // skala 0.55 agar probabilitas tidak terlalu ekstrem (heuristik, belum dikalibrasi)
  const bounce = sigmoid(s * 0.55);
  const reasons = parts
    .sort((x, y) => Math.abs(y.v) - Math.abs(x.v))
    .map((p) => `${p.v >= 0 ? '+' : ''}${p.v.toFixed(1)} ${p.msg}`);
  let verdict = 'TIDAK_PASTI';
  if (sweepRisk && bounce > 0.4) verdict = 'SWEEP_LALU_PANTUL';
  else if (bounce >= 0.6) verdict = 'PANTUL';
  else if (bounce <= 0.4) verdict = 'TEMBUS';
  return {
    verdict, bounceProb: +bounce.toFixed(2), breakProb: +(1 - bounce).toFixed(2),
    confidence: +(Math.abs(bounce - 0.5) * 2).toFixed(2), sweepRisk, approach: ap, reasons,
  };
}

// ---------------------------------------------------- hal tersembunyi
function inducementPrice(a, z) {
  // swing minor di antara harga dan zona (pancingan entry dini)
  const c = a._c;
  const n = c.length;
  const from = Math.max(2, n - 40);
  for (let i = n - 2; i >= from; i--) {
    if (z.dir === 'bull') {
      if (c[i].low < c[i - 1].low && c[i].low < c[i + 1].low && c[i].low > z.top && c[i].low < a.price) return c[i].low;
    } else if (c[i].high > c[i - 1].high && c[i].high > c[i + 1].high && c[i].high < z.bottom && c[i].high > a.price) return c[i].high;
  }
  return null;
}

function hiddenFlags(a) {
  const out = [];
  const near = (v) => Math.abs(v - a.price) / a.atr;
  a.zones.filter((z) => (z.kind === 'IFVG' || z.kind === 'BREAKER') && z.distAtr <= 2)
    .forEach((z) => out.push(`${z.kind} ${z.dir === 'bull' ? 'demand' : 'supply'} dekat harga (${z.bottom.toFixed(2)}-${z.top.toFixed(2)}), fungsi sudah berbalik`));
  a.eq.filter((e) => !e.taken && near(e.level) <= 3)
    .forEach((e) => out.push(`${e.type} belum terambil di ${e.level.toFixed(2)} (${e.count}x), kandidat sapuan`));
  const nz = a.zones.find((z) => z.rel !== 'ditembus_berjalan');
  if (nz) {
    const ind = inducementPrice(a, nz);
    if (ind != null) out.push(`inducement di ${ind.toFixed(2)} sebelum zona ${nz.id}; tunggu disapu`);
  }
  a.zones.filter((z) => z.kind === 'OB' && z.legAtr < 1.5 && !z.hasFvg && z.distAtr <= 3)
    .forEach((z) => out.push(`${z.id}: displacement lemah (leg ${z.legAtr.toFixed(1)}x ATR, tanpa FVG)`));
  a.zones.filter((z) => z.mitigated && z.distAtr <= 3)
    .forEach((z) => out.push(`${z.id}: sudah termitigasi sebagian`));
  a.gaps.forEach((g) => out.push(`gap ${g.dir} belum terisi ${g.from.toFixed(2)} -> ${g.to.toFixed(2)}`));
  if (a.trend !== 'range' && a.internalTrend !== 'range' && a.internalTrend !== a.trend) {
    out.push(`struktur internal ${a.internalTrend} vs eksternal ${a.trend}: kemungkinan pullback atau awal pembalikan`);
  }
  const recent = a.sweeps.filter((s) => s.idx >= a.candles - 8);
  recent.forEach((s) => out.push(`sweep ${s.side === 'high' ? 'buy-side' : 'sell-side'} di ${s.level.toFixed(2)} (${a.candles - 1 - s.idx} candle lalu); cek CHoCH konfirmasi`));
  return out;
}

// ------------------------------------------------------ level sesi (UTC)
const SESSIONS = { Asia: [0, 8], London: [7, 16], NewYork: [12, 21] };

function toMs(t) {
  if (typeof t === 'number') return t > 1e12 ? t : t * 1000;
  return Date.parse(t);
}

function sessionLevels(candles) {
  if (!candles || !candles.length) return null;
  const last = toMs(candles[candles.length - 1].time);
  if (!Number.isFinite(last)) return null;
  const out = {};
  for (const [name, [h0, h1]] of Object.entries(SESSIONS)) {
    const d = new Date(last);
    let start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), h0);
    if (start > last) start -= 86400000;
    const end = start + (h1 - h0) * 3600000;
    let hi = -Infinity;
    let lo = Infinity;
    for (const k of candles) {
      const t = toMs(k.time);
      if (t >= start && t < end) { hi = Math.max(hi, k.high); lo = Math.min(lo, k.low); }
    }
    if (hi > -Infinity) out[name] = { high: hi, low: lo, selesai: last >= end };
  }
  return out;
}

// ----------------------------------------------------- semua timeframe
function computeBias(A, mode) {
  let sum = 0;
  let tot = 0;
  const detail = {};
  const dirs = new Set();
  const tfs = [...mode.bias];
  if (A.D1 && A.D1.ok && !tfs.includes('D1')) tfs.push('D1');
  for (const tf of tfs) {
    const a = A[tf];
    if (!a || !a.ok) continue;
    const w = (mode.bias.includes(tf) ? 1 : 0.4) * (TF_WEIGHT[tf] || 1);
    const v = a.trend === 'bull' ? 1 : a.trend === 'bear' ? -1 : 0;
    sum += v * w; tot += w;
    detail[tf] = a.trend;
    if (v !== 0 && mode.bias.includes(tf)) dirs.add(v);
  }
  const score = tot ? sum / tot : 0;
  const dir = score > 0.3 ? 'bull' : score < -0.3 ? 'bear' : 'neutral';
  const conflict = dirs.size > 1;
  const conf = A[mode.confirm];
  let note = conflict ? 'TF bias saling berlawanan: kurangi skor / tunggu keselarasan' : 'TF bias selaras';
  if (conf && conf.ok && dir !== 'neutral' && conf.trend !== 'range' && conf.trend !== dir) {
    note += `; TF konfirmasi (${mode.confirm}) ${conf.trend}: kemungkinan pullback, tunggu CHoCH searah bias`;
  }
  return { dir, score: +score.toFixed(2), conflict, detail, note };
}

function analyzeAll(data, opts = {}) {
  const modeName = opts.mode || 'intraday';
  const mode = MODES[modeName];
  if (!mode) throw new Error('mode harus scalping | intraday | swing');
  const tfNames = Object.keys(data).filter((k) => TF_ORDER.includes(k)).sort((x, y) => TF_ORDER.indexOf(x) - TF_ORDER.indexOf(y));
  const A = {};
  for (const tf of tfNames) A[tf] = analyzeStructure(data[tf], { ...opts.cfg, tf });
  const bias = computeBias(A, mode);

  for (const tf of tfNames) if (A[tf].ok) scoreStrength(A[tf], bias.dir);

  // konfluensi lintas TF: zona searah yang tumpang tindih dengan zona TF lebih tinggi
  tfNames.forEach((tf, i) => {
    if (!A[tf].ok) return;
    for (const z of A[tf].zones) {
      for (let h = 0; h < i; h++) {
        const H = A[tfNames[h]];
        if (!H.ok) continue;
        const hit = H.zones.find((hz) => hz.dir === z.dir && overlaps(hz, z));
        if (hit) { z.htfOverlap = hit.id; z.strength = Math.min(100, z.strength + 5); break; }
      }
    }
    labelZones(A[tf]);
  });

  for (const tf of tfNames) {
    if (!A[tf].ok) continue;
    A[tf].zones.forEach((z) => {
      z.reaksi = predictReaction(A[tf], z, bias.dir);
      z.inducement = z.rel === 'ditembus_berjalan' ? null : inducementPrice(A[tf], z);
      const o = A[tf].range && A[tf].range.ote;
      z.diOTE = !!o && (z.dir === 'bull'
        ? overlaps(z, { bottom: o.buy[0], top: o.buy[1] })
        : overlaps(z, { bottom: o.sell[0], top: o.sell[1] }));
    });
  }
  const hidden = [];
  for (const tf of tfNames) if (A[tf].ok) hiddenFlags(A[tf]).slice(0, 6).forEach((h) => hidden.push(`[${tf}] ${h}`));
  const baseTf = A[mode.entry] && A[mode.entry].ok ? A[mode.entry] : Object.values(A).find((x) => x.ok);
  return {
    mode: modeName, price: baseTf ? baseTf.price : null, bias, tf: A, hidden,
    sesi: sessionLevels(data.M15 || data.H1 || data.M5 || null),
    macro: opts.macro || null, // contoh: { bias: 'bull|bear|neutral|mixed', highImpact: false }
    opts: { minRiskPrice: opts.minRiskPrice },
  };
}

// --------------------------------------------- ringkas untuk dikirim ke AI
function toAIPayload(res, opts = {}) {
  const d = opts.digits ?? CFG.digits;
  const R = (v) => (v == null || !Number.isFinite(v) ? null : Math.round(v * 10 ** d) / 10 ** d);
  const mode = MODES[res.mode];
  const want = new Set([...mode.bias, ...mode.area, mode.confirm, mode.entry]);
  if (res.tf.D1 && res.tf.D1.ok) want.add('D1');
  const tfs = [...want].filter((t) => res.tf[t] && res.tf[t].ok).sort((x, y) => TF_ORDER.indexOf(x) - TF_ORDER.indexOf(y));

  const compactZone = (z) => ({
    id: z.id, jenis: z.kind, peran: z.dir === 'bull' ? 'demand' : 'supply',
    atas: R(z.top), bawah: R(z.bottom), inti: [R(z.core[0]), R(z.core[1])], tengah: R(z.mid),
    posisi: z.rel, jarak_atr: +z.distAtr.toFixed(2),
    kekuatan: z.strength, label: z.label, status: z.status, sentuhan: z.touches,
    overlap_htf: z.htfOverlap || null, tier: z.tier, di_ote: !!z.diOTE, inducement: R(z.inducement),
    reaksi: {
      prediksi: z.reaksi.verdict, pantul: z.reaksi.bounceProb, tembus: z.reaksi.breakProb,
      keyakinan: z.reaksi.confidence, risiko_sweep: z.reaksi.sweepRisk,
      alasan: z.reaksi.reasons.slice(0, 4),
    },
  });

  const out = { mode: res.mode, harga: R(res.price), bias: res.bias, makro: res.macro, tf: {}, sesi: res.sesi, hal_tersembunyi: res.hidden };
  for (const tf of tfs) {
    const a = res.tf[tf];
    const valid = a.zones.filter((z) => z.rel !== 'ditembus_berjalan');
    const below = valid.filter((z) => z.rel === 'support_di_bawah').slice(0, 3);
    const above = valid.filter((z) => z.rel === 'resistance_di_atas').slice(0, 3);
    const inside = valid.filter((z) => z.rel === 'inside');
    out.tf[tf] = {
      struktur: a.trend, struktur_internal: a.internalTrend, atr: R(a.atr),
      dealing_range: a.range ? {
        high: R(a.range.high), low: R(a.range.low), eq: R(a.range.eq), posisi: a.range.zone, pos: +a.range.pos.toFixed(2),
        ote: { buy: a.range.ote.buy.map(R), sell: a.range.ote.sell.map(R) },
      } : null,
      strong_weak: a.strongWeak ? {
        strong: { jenis: a.strongWeak.strong.type, harga: R(a.strongWeak.strong.price) },
        weak: { jenis: a.strongWeak.weak.type, harga: R(a.strongWeak.weak.price) },
      } : null,
      event_terakhir: a.events.slice(-3).map((e) => ({ jenis: e.type, arah: e.dir, level: R(e.level) })),
      level_acuan: { high_sebelumnya: R(a.ref.prevHigh), low_sebelumnya: R(a.ref.prevLow) },
      likuiditas_belum_terambil: a.eq.filter((e) => !e.taken).slice(-4).map((e) => ({ jenis: e.type, level: R(e.level), jumlah: e.count })),
      sweep_terbaru: a.sweeps.slice(-3).map((s) => ({ sisi: s.side === 'high' ? 'buy-side' : 'sell-side', level: R(s.level), candle_lalu: a.candles - 1 - s.idx })),
      zona: { di_dalam: inside.map(compactZone), di_bawah: below.map(compactZone), di_atas: above.map(compactZone) },
    };
  }
  attachPlans(out, res, R);
  return out;
}

// ============================================================ RENCANA SINYAL
// Aturan: SELALU BUY atau SELL, SELALU LIMIT (tanpa MARKET / WAIT / NO_TRADE).
// Kepatuhan filter zona dijaga lewat TIER (1 = paling ketat ... 4 = paling longgar),
// bukan dengan menolak sinyal. Tier rendah tetap dikeluarkan, tapi keyakinan turun.
const TP_RR = [1, 1.5, 2];     // TP1 1:1, TP2 1:1.5, TP3 1:2
const ENTRY_DEPTH = 0.4;       // limit 40% ke dalam zona dari tepi yang pertama disentuh harga
const SL_BUFFER_ATR = 0.15;    // buffer SL di luar ujung jauh zona (x ATR TF zona)

const PROFILE = {
  scalping: {
    label: 'Scalping', hold: 'menit sampai sekitar 1-2 jam', maxDist: 3, maxRisk: 2.5, killBonus: 3,
    minRiskPrice: 2.5, // contoh 25 pip XAUUSD bila 1 pip = 0.10. Sesuaikan, atau null untuk mematikan
    validity: { tf: 'M5', candles: 12, ket: 'batal jika belum terisi dalam 12 candle M5 (1 jam)' },
  },
  intraday: {
    label: 'Intraday / Daytrade', hold: 'beberapa jam, hari yang sama', maxDist: 5, maxRisk: 3.5, killBonus: 2,
    minRiskPrice: null,
    validity: { tf: 'M15', candles: 32, ket: 'batal jika belum terisi dalam 8 jam atau saat ganti hari' },
  },
  swing: {
    label: 'Swing', hold: 'beberapa hari sampai minggu', maxDist: 8, maxRisk: 5, killBonus: 0,
    minRiskPrice: null,
    validity: { tf: 'H1', candles: 720, ket: 'berlaku sampai zona tidak valid (maks sekitar 30 hari)' },
  },
};

function inKillzone(t) {
  const ms = toMs(t);
  if (!Number.isFinite(ms)) return false;
  const h = new Date(ms).getUTCHours();
  return (h >= 7 && h < 10) || (h >= 12 && h < 15); // London dan New York (UTC), hanya bobot
}

// zona tepi range untuk pasar sideways: entry sebagai pantulan
function rangeEdgeZones(a, price) {
  const out = [];
  if (!a.range) return out;
  const h = a.range.high - a.range.low;
  if (h < 1.5 * a.atr) return out;
  const depth = Math.min(0.25 * h, a.atr);
  for (const dir of ['bull', 'bear']) {
    const edge = dir === 'bull' ? a.range.low : a.range.high;
    const bottom = dir === 'bull' ? a.range.low : a.range.high - depth;
    const top = dir === 'bull' ? a.range.low + depth : a.range.high;
    const eqType = dir === 'bull' ? 'EQL' : 'EQH';
    const liq = a.eq.some((e) => e.type === eqType && !e.taken && Math.abs(e.level - edge) <= 0.5 * a.atr);
    const z = {
      kind: 'RANGE_EDGE', dir, top, bottom, core: [bottom, top], mid: (top + bottom) / 2, tf: a.tf,
      id: `${a.tf}-RANGE-${dir === 'bull' ? 'LOW' : 'HIGH'}`, strength: 60, label: 'range_edge', tier: 'B',
      touches: 0, status: 'tepi_range', hasFvg: false, htfOverlap: null, inducement: null, diOTE: false,
      reaksi: {
        verdict: liq ? 'SWEEP_LALU_PANTUL' : 'PANTUL', bounceProb: 0.6, breakProb: 0.4, confidence: 0.2, sweepRisk: liq,
        reasons: ['+0.0 tepi range sideways: entry sebagai pantulan, SL di luar sapuan'],
      },
    };
    if (price >= bottom && price <= top) { z.rel = 'inside'; z.distAtr = 0; }
    else if (dir === 'bull') {
      if (price < bottom) continue;
      z.rel = 'support_di_bawah'; z.distAtr = (price - top) / a.atr;
    } else {
      if (price > top) continue;
      z.rel = 'resistance_di_atas'; z.distAtr = (bottom - price) / a.atr;
    }
    out.push(z);
  }
  return out;
}

// LIMIT harus di sisi yang benar dari harga live. null bila tidak ada ruang di dalam zona.
function limitEntry(z, price, atr, buy) {
  const h = z.top - z.bottom;
  let e = buy ? z.top - ENTRY_DEPTH * h : z.bottom + ENTRY_DEPTH * h;
  const gap = 0.1 * atr;
  if (buy) {
    if (e > price - gap) e = price - gap;
    if (e < z.bottom + 0.05 * h) return null;
  } else {
    if (e < price + gap) e = price + gap;
    if (e > z.top - 0.05 * h) return null;
  }
  return e;
}

function obstacles(res, buy, entry, tp3) {
  const out = [];
  for (const tf of Object.keys(res.tf)) {
    const a = res.tf[tf];
    if (!a.ok) continue;
    for (const z of a.zones) {
      if (z.strength < 60) continue;
      if (buy && z.dir === 'bear' && z.bottom > entry && z.bottom < tp3) out.push({ id: z.id, harga: z.bottom, kekuatan: z.strength });
      if (!buy && z.dir === 'bull' && z.top < entry && z.top > tp3) out.push({ id: z.id, harga: z.top, kekuatan: z.strength });
    }
  }
  out.sort((x, y) => (buy ? x.harga - y.harga : y.harga - x.harga));
  return out.slice(0, 2);
}

function isStrict(res, buy) {
  const m = res.macro;
  if (!m) return false;
  if (m.highImpact) return true;
  if (res.mode === 'scalping') return false; // scalping normal = teknikal murni
  return (m.bias === 'bull' && !buy) || (m.bias === 'bear' && buy);
}

function tierOf(z, a, buy, strict) {
  const v = z.reaksi.verdict;
  const okV = v === 'PANTUL' || v === 'SWEEP_LALU_PANTUL';
  const zp = a.range ? (z.mid - a.range.low) / (a.range.high - a.range.low) : null;
  const extreme = z.diOTE || zp == null || (buy ? zp < 0.4 : zp > 0.6);
  const half = zp == null || (buy ? zp < 0.5 : zp > 0.5);
  let t;
  if (z.kind === 'RANGE_EDGE') t = 2;
  else if (z.strength >= 60 && z.touches === 0 && extreme && okV) t = 1;
  else if (z.strength >= 60 && z.touches <= 1 && half && v !== 'TEMBUS') t = 2;
  else if (z.strength >= 50 && z.touches <= 2 && half && v !== 'TEMBUS') t = 3;
  else t = 4;
  if (strict && z.kind !== 'RANGE_EDGE') {
    const ok = z.strength >= 70 && z.hasFvg && z.htfOverlap && z.inducement != null && z.touches === 0 && extreme;
    if (!ok) t = Math.min(4, t + 2);
  }
  return t;
}

function candScore(z, rank, prof, bias, killNow) {
  let s = 0.5 * z.strength + 30 * z.reaksi.bounceProb;
  if (bias.dir !== 'neutral') s += bias.dir === z.dir ? 10 : -10;
  if (rank === 0) s += 4;
  if (z.rel === 'inside') s += 3;
  s -= (Math.min(z.distAtr, 10) / prof.maxDist) * 8;
  if (z.reaksi.verdict === 'SWEEP_LALU_PANTUL') s += 3;
  if (z.reaksi.verdict === 'TEMBUS') s -= 20;
  else if (z.reaksi.verdict === 'TIDAK_PASTI') s -= 5;
  if (z.diOTE) s += 4;
  if (z.inducement != null) s += 3;
  if (killNow) s += prof.killBonus;
  return s;
}

function finishPlan(res, o) {
  const prof = PROFILE[res.mode];
  const mode = MODES[res.mode];
  const { buy, entry, atr, z, tier, alasan, peringatan, setup } = o;
  let { sl, skor } = o;
  let risk = Math.abs(entry - sl);
  const mrp = res.opts && res.opts.minRiskPrice !== undefined ? res.opts.minRiskPrice : prof.minRiskPrice;
  const minRisk = Math.max(0.3 * atr, mrp || 0);
  if (risk < minRisk) {
    sl = buy ? entry - minRisk : entry + minRisk;
    risk = minRisk;
    peringatan.push('SL diperlebar ke batas risiko minimum');
  }
  const tps = TP_RR.map((r) => (buy ? entry + r * risk : entry - r * risk));
  const riskAtr = risk / atr;
  if (riskAtr > prof.maxRisk) { skor -= 12; peringatan.push(`risiko ${riskAtr.toFixed(1)}x ATR melebihi batas gaya ${prof.label}`); }
  skor = Math.round(clamp(skor, 0, 100));
  if (tier >= 3) peringatan.push('melanggar filter zona ketat (weak / sentuhan >=2 / dekat equilibrium): pakai ukuran risiko minimal');
  const keyakinan = tier === 1 && skor >= 70 ? 'tinggi' : tier <= 2 && skor >= 55 ? 'sedang' : 'rendah';
  const ukuran = { tinggi: 1, sedang: 0.75, rendah: 0.5 }[keyakinan];
  const ob = obstacles(res, buy, entry, tps[2]).map((h) => ({
    ...h, tp_terhalang: tps.findIndex((t) => (buy ? t >= h.harga : t <= h.harga)) + 1,
  }));
  return {
    arah: buy ? 'BUY' : 'SELL', tipe_order: buy ? 'BUY_LIMIT' : 'SELL_LIMIT', setup, tier, skor, keyakinan,
    saran_ukuran_risiko: ukuran,
    zona: z ? {
      id: z.id, tf: z.tf, jenis: z.kind, atas: z.top, bawah: z.bottom, kekuatan: z.strength, label: z.label,
      tier_zona: z.tier, prediksi: z.reaksi.verdict, pantul: z.reaksi.bounceProb, di_ote: !!z.diOTE,
    } : null,
    entry, sl, tp1: tps[0], tp2: tps[1], tp3: tps[2], rr: { tp1: TP_RR[0], tp2: TP_RR[1], tp3: TP_RR[2] },
    risiko_harga: risk, risiko_atr: +riskAtr.toFixed(2), halangan: ob,
    berlaku: prof.validity,
    batal_jika: [
      z ? `close ${buy ? 'di bawah' : 'di atas'} ${(buy ? z.bottom : z.top).toFixed(2)} pada TF ${z.tf} sebelum terisi` : 'struktur berbalik melawan arah sinyal',
      `CHoCH ${buy ? 'bearish' : 'bullish'} di ${mode.confirm} sebelum terisi: pindahkan limit ke breaker/FVG searah struktur baru (lihat alternatif)`,
      prof.validity.ket,
    ],
    manajemen: 'TP1 kena: SL ke break even',
    alasan, peringatan, profil: prof.label,
  };
}

function planFromZone(res, z, rank, killNow) {
  const a = res.tf[z.tf];
  const prof = PROFILE[res.mode];
  const buy = z.dir === 'bull';
  const atr = a.atr;
  const entry = limitEntry(z, res.price, atr, buy);
  if (entry == null) return null;
  const buf = (z.kind === 'RANGE_EDGE' ? Math.max(SL_BUFFER_ATR, 0.25) : SL_BUFFER_ATR) * atr;
  let far = buy ? z.bottom : z.top;
  // likuiditas belum terambil tepat di luar zona: SL harus di luar level itu
  const eq = a.eq.filter((e) => !e.taken && (buy
    ? e.type === 'EQL' && e.level < far && far - e.level <= 1.5 * atr
    : e.type === 'EQH' && e.level > far && e.level - far <= 1.5 * atr));
  if (eq.length) far = buy ? Math.min(far, ...eq.map((e) => e.level)) : Math.max(far, ...eq.map((e) => e.level));
  const sl = buy ? far - buf : far + buf;
  const strict = isStrict(res, buy);
  const tier = tierOf(z, a, buy, strict);
  const skor = candScore(z, rank, prof, res.bias, killNow);
  const peringatan = [];
  if (strict) peringatan.push('mode ketat makro/hot news: hanya zona kekuatan >=70 + FVG + overlap HTF + inducement; TP tetap RR 1:1/1:1.5/1:2, catat risiko halangan');
  if (z.reaksi.verdict === 'TEMBUS') peringatan.push('prediksi zona TEMBUS: pantulan berisiko, utamakan zona lebih dalam bila ada');
  if (eq.length) peringatan.push('ada EQ liquidity di luar zona: SL sudah ditaruh di luar level sapuan');
  const alasan = [
    `${z.kind} ${buy ? 'demand' : 'supply'} ${z.tf}, kekuatan ${z.strength} (${z.label}), ${z.status}, sentuhan ${z.touches}`,
    `prediksi ${z.reaksi.verdict} (pantul ${z.reaksi.bounceProb}, tembus ${z.reaksi.breakProb})`,
    ...z.reaksi.reasons.slice(0, 2),
    `bias HTF ${res.bias.dir}: ${res.bias.note}`,
  ];
  if (z.kind === 'RANGE_EDGE') alasan.unshift('pasar sideways: LIMIT pantulan di tepi range');
  if (z.diOTE) alasan.push('zona berada di OTE (0.618-0.786)');
  if (z.inducement != null) alasan.push(`zona berada di balik inducement ${z.inducement.toFixed(2)}`);
  return finishPlan(res, {
    buy, entry, sl, atr, z, tier, skor, alasan, peringatan,
    setup: z.kind === 'RANGE_EDGE' ? 'pantulan_tepi_range' : `${z.kind}_${buy ? 'demand' : 'supply'}`,
  });
}

// cadangan terakhir bila tidak ada zona sama sekali: LIMIT pullback searah bias/struktur
function fallbackPlan(res) {
  const mode = MODES[res.mode];
  const A = res.tf;
  const ref = A[mode.entry] && A[mode.entry].ok ? A[mode.entry] : Object.values(A).find((x) => x.ok);
  const atr = ref.atr;
  const price = res.price;
  let buy;
  if (res.bias.dir !== 'neutral') buy = res.bias.dir === 'bull';
  else if (ref.trend !== 'range') buy = ref.trend === 'bull';
  else buy = ref.range ? ref.range.pos < 0.5 : true;
  const entry = buy ? price - 0.5 * atr : price + 0.5 * atr;
  let sl = buy ? entry - 1.5 * atr : entry + 1.5 * atr;
  const sw = ref.strongWeak && ref.strongWeak.strong;
  if (sw) {
    const c = buy ? sw.price - SL_BUFFER_ATR * atr : sw.price + SL_BUFFER_ATR * atr;
    const r = Math.abs(entry - c);
    if ((buy ? c < entry : c > entry) && r >= 0.5 * atr && r <= 4 * atr) sl = c;
  }
  return finishPlan(res, {
    buy, entry, sl, atr, z: null, tier: 4, skor: 40, setup: 'fallback_pullback',
    alasan: ['tidak ada zona valid di TF area: LIMIT pullback 0.5x ATR searah bias/struktur', `bias HTF ${res.bias.dir}`],
    peringatan: ['tanpa zona: keyakinan rendah, pakai ukuran risiko minimal'],
  });
}

function buildCandidates(res) {
  const mode = MODES[res.mode];
  const prof = PROFILE[res.mode];
  const A = res.tf;
  let ztfs = mode.area.filter((t) => A[t] && A[t].ok);
  if (!ztfs.length) ztfs = Object.keys(A).filter((t) => A[t].ok);
  const refA = A[mode.entry] && A[mode.entry].ok ? A[mode.entry] : A[ztfs[0]];
  const killNow = inKillzone(refA._c[refA._c.length - 1].time);
  const plans = [];
  ztfs.forEach((tf, rank) => {
    const a = A[tf];
    const zs = a.zones.filter((z) => z.rel !== 'ditembus_berjalan');
    if (a.trend === 'range' || res.bias.dir === 'neutral') zs.push(...rangeEdgeZones(a, res.price));
    zs.forEach((z) => {
      const p = planFromZone(res, z, rank, killNow);
      if (p) plans.push(p);
    });
  });
  plans.sort((x, y) => x.tier - y.tier || y.skor - x.skor);
  const out = [];
  for (const p of plans) {
    const atrRef = A[p.zona.tf].atr;
    if (out.some((q) => q.arah === p.arah && Math.abs(q.entry - p.entry) < 0.25 * atrRef)) continue;
    out.push(p);
  }
  if (!out.length) out.push(fallbackPlan(res));
  const alt = out.find((p) => p.arah !== out[0].arah);
  if (alt) {
    out[0].alternatif = {
      arah: alt.arah, tipe_order: alt.tipe_order, setup: alt.setup, zona_id: alt.zona ? alt.zona.id : null,
      tier: alt.tier, skor: alt.skor, entry: alt.entry, sl: alt.sl, tp1: alt.tp1, tp2: alt.tp2, tp3: alt.tp3,
      kapan: 'pakai jika struktur berbalik sebelum limit utama terisi',
    };
  }
  return out;
}

function buildSignal(res) { return buildCandidates(res)[0]; }

function roundPlan(p, R) {
  const q = JSON.parse(JSON.stringify(p));
  ['entry', 'sl', 'tp1', 'tp2', 'tp3', 'risiko_harga'].forEach((k) => { q[k] = R(q[k]); });
  if (q.zona) { q.zona.atas = R(q.zona.atas); q.zona.bawah = R(q.zona.bawah); }
  (q.halangan || []).forEach((h) => { h.harga = R(h.harga); });
  if (q.alternatif) ['entry', 'sl', 'tp1', 'tp2', 'tp3'].forEach((k) => { q.alternatif[k] = R(q.alternatif[k]); });
  return q;
}

function attachPlans(out, res, R) {
  const plans = buildCandidates(res);
  out.kandidat_signal = plans.slice(0, 4).map((p) => roundPlan(p, R));
  out.profil_mode = PROFILE[res.mode];
  out.aturan_keputusan = [
    'Selalu BUY atau SELL dengan LIMIT. Tidak ada WAIT, NO_TRADE, atau MARKET.',
    'BUY LIMIT harus di bawah harga live, SELL LIMIT di atas harga live.',
    'Pilih dari kandidat_signal (urut tier lalu skor). Boleh memilih kandidat lain bila ada alasan struktur yang jelas.',
    'Entry hanya boleh digeser di dalam zona. SL dan TP mengikuti rumus: TP1 1:1, TP2 1:1.5, TP3 1:2.',
    'Tier 3-4 atau keyakinan rendah: tetap beri sinyal, tapi pakai saran_ukuran_risiko.',
  ];
}

// ---------------------------------------- validasi sinyal dari AI (kode)
function validateSignal(sig, payload) {
  const issues = [];
  const arah = String(sig.arah || '').toUpperCase();
  const buy = arah === 'BUY';
  if (arah !== 'BUY' && arah !== 'SELL') issues.push('arah harus BUY atau SELL (WAIT / NO_TRADE tidak diizinkan)');
  const ot = String(sig.orderType || sig.tipe_order || 'LIMIT').toUpperCase();
  if (!ot.includes('LIMIT')) issues.push('orderType harus LIMIT (MARKET tidak diizinkan)');
  for (const k of ['entry', 'sl', 'tp1', 'tp2', 'tp3']) if (!Number.isFinite(sig[k])) issues.push(`${k} tidak valid`);
  if (issues.length) return { ok: false, rr: null, issues };
  if (Number.isFinite(payload.harga)) {
    if (buy && sig.entry >= payload.harga) issues.push('BUY LIMIT harus di bawah harga live');
    if (!buy && sig.entry <= payload.harga) issues.push('SELL LIMIT harus di atas harga live');
  }
  const ordered = buy
    ? sig.sl < sig.entry && sig.entry < sig.tp1 && sig.tp1 < sig.tp2 && sig.tp2 < sig.tp3
    : sig.sl > sig.entry && sig.entry > sig.tp1 && sig.tp1 > sig.tp2 && sig.tp2 > sig.tp3;
  if (!ordered) issues.push(buy ? 'urutan BUY salah: sl < entry < tp1 < tp2 < tp3' : 'urutan SELL salah: sl > entry > tp1 > tp2 > tp3');
  const risk = Math.abs(sig.entry - sig.sl);
  const rr = [sig.tp1, sig.tp2, sig.tp3].map((t) => (risk > 0 ? Math.abs(t - sig.entry) / risk : 0));
  rr.forEach((v, i) => {
    if (Math.abs(v - TP_RR[i]) > 0.1 * TP_RR[i]) issues.push(`TP${i + 1} RR ${v.toFixed(2)} harus ${TP_RR[i]}`);
  });
  const atrs = Object.values(payload.tf).map((t) => t.atr).filter(Boolean);
  if (atrs.length && risk < 0.3 * Math.min(...atrs)) issues.push('SL terlalu dekat (< 0.3x ATR terkecil)');
  const plans = payload.kandidat_signal || [];
  if (!plans.some((p) => p.setup === 'fallback_pullback')) {
    const peran = buy ? 'demand' : 'supply';
    const zs = [];
    Object.values(payload.tf).forEach((t) => ['di_dalam', 'di_bawah', 'di_atas'].forEach((k) => t.zona[k].forEach((z) => zs.push(z))));
    plans.forEach((p) => { if (p.zona) zs.push({ peran: p.arah === 'BUY' ? 'demand' : 'supply', atas: p.zona.atas, bawah: p.zona.bawah }); });
    if (!zs.some((z) => z.peran === peran && sig.entry >= z.bawah && sig.entry <= z.atas)) issues.push(`entry tidak berada di zona ${peran} yang dikenal`);
  }
  return { ok: issues.length === 0, rr: rr.map((v) => +v.toFixed(2)), issues };
}
  return { CFG, MODES, PROFILE, TP_RR, analyzeStructure, analyzeAll, toAIPayload, buildCandidates, buildSignal, validateSignal, sessionLevels };
})();


// ═══ FUNDAMENTAL & LIKUIDITAS PER PAIR (SIGNAL Z & VISION Z) ═══
const FUND_PAIR_DRIVERS = {
  XAUUSD: { alias: 'Gold Spot', cur: ['USD'], dxyCorr: -1, kws: ['gold', 'xau', 'fed', 'fomc', 'powell', 'cpi', 'pce', 'nfp', 'yield', '10y', 'dxy', 'dollar', 'war', 'middle east', 'tariff', 'oil', 'inflation'] },
  XAGUSD: { alias: 'Silver Spot', cur: ['USD'], dxyCorr: -1, kws: ['silver', 'xag', 'gold', 'fed', 'fomc', 'cpi', 'nfp', 'yield', 'dxy', 'pmi', 'tariff'] },
  BTCUSD: { alias: 'Bitcoin', cur: ['USD'], dxyCorr: -1, kws: ['bitcoin', 'btc', 'crypto', 'etf', 'sec', 'fed', 'liquidity', 'nasdaq', 'vix', 'dxy', 'risk'] },
  ETHUSD: { alias: 'Ethereum', cur: ['USD'], dxyCorr: -1, kws: ['ethereum', 'eth', 'crypto', 'etf', 'bitcoin', 'btc', 'fed', 'liquidity', 'nasdaq', 'dxy'] },
  USTEC: { alias: 'NASDAQ / US100', cur: ['USD'], dxyCorr: -1, kws: ['nasdaq', 'ustec', 'us100', 'tech', 'ai', 'fed', 'fomc', 'yield', '10y', 'cpi', 'nfp', 'vix', 'earnings'] },
  USTEC_X100: { alias: 'NASDAQ Micro', cur: ['USD'], dxyCorr: -1, kws: ['nasdaq', 'ustec', 'us100', 'tech', 'ai', 'fed', 'fomc', 'yield', 'cpi', 'nfp', 'vix'] },
  US30: { alias: 'Dow Jones', cur: ['USD'], dxyCorr: -1, kws: ['dow', 'us30', 'industrial', 'fed', 'fomc', 'gdp', 'nfp', 'pmi', 'tariff', 'vix'] },
  US500: { alias: 'S&P 500', cur: ['USD'], dxyCorr: -1, kws: ['s&p', 'sp500', 'us500', 'wall street', 'fed', 'fomc', 'cpi', 'nfp', 'yield', 'vix', 'earnings'] },
  DE30: { alias: 'DAX 40 / GER40', cur: ['EUR', 'USD'], dxyCorr: 0, kws: ['dax', 'de30', 'ger40', 'germany', 'ecb', 'lagarde', 'eurozone', 'pmi', 'ifo', 'tariff', 'euro'] },
  JP225: { alias: 'Nikkei 225', cur: ['JPY', 'USD'], dxyCorr: 1, kws: ['nikkei', 'jp225', 'japan', 'boj', 'ueda', 'yen', 'usdjpy', 'jgb', 'cpi', 'intervention'] },
  EURUSD: { alias: 'Euro Dollar', cur: ['EUR', 'USD'], dxyCorr: -1, kws: ['eurusd', 'euro', 'ecb', 'lagarde', 'eurozone', 'fed', 'fomc', 'dxy', 'cpi', 'nfp', 'pmi'] },
  GBPUSD: { alias: 'Pound Dollar', cur: ['GBP', 'USD'], dxyCorr: -1, kws: ['gbpusd', 'pound', 'sterling', 'boe', 'bailey', 'uk', 'fed', 'fomc', 'dxy', 'cpi', 'nfp', 'gdp'] },
  USDJPY: { alias: 'Dollar Yen', cur: ['USD', 'JPY'], dxyCorr: 1, kws: ['usdjpy', 'yen', 'boj', 'ueda', 'japan', 'intervention', 'fed', 'fomc', 'yield', '10y', 'dxy', 'cpi', 'nfp'] },
  GBPJPY: { alias: 'Pound Yen', cur: ['GBP', 'JPY'], dxyCorr: 0, kws: ['gbpjpy', 'pound', 'yen', 'boe', 'boj', 'uk', 'japan', 'intervention', 'vix', 'risk'] }
};
const __fundCache = { yv: { exp: 0, hour: -1, data: null }, dxy: { exp: 0, data: null }, fred: { exp: 0, data: null } };

async function __fundFetchFredYield(seriesId) {
  try {
    const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)' },
      signal: AbortSignal.timeout(2500),
    });
    if (!res.ok) return null;
    const txt = await res.text();
    const rows = txt.trim().split(/\r?\n/).filter(l => /^\d{4}-\d{2}-\d{2},[0-9.]+$/.test(l.trim()));
    if (!rows.length) return null;
    const lastV = Number(rows[rows.length - 1].split(',')[1]);
    const prevV = rows.length >= 2 ? Number(rows[rows.length - 2].split(',')[1]) : lastV;
    if (!Number.isFinite(lastV)) return null;
    const diff = Number((lastV - prevV).toFixed(3));
    return { yieldPct: Number(lastV.toFixed(2)), dir: diff > 0.03 ? 'UP' : diff < -0.03 ? 'DOWN' : 'FLAT' };
  } catch { return null; }
}

async function __fundFetchYieldVix() {
  const now = Date.now();
  const curH = new Date().getUTCHours();
  if (__fundCache.yv.data && __fundCache.yv.hour === curH && now < __fundCache.yv.exp) return __fundCache.yv.data;
  const pullY = async (ysym) => {
    const r = await fetchJsonSafe(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ysym)}?interval=15m&range=1d`, { 'User-Agent': 'Mozilla/5.0' }, 2500);
    const res0 = r?.chart?.result?.[0];
    if (!res0) return null;
    const meta = res0.meta || {};
    const cls = (res0?.indicators?.quote?.[0]?.close || []).filter(v => Number.isFinite(v) && v > 0);
    const last = Number(meta.regularMarketPrice || cls[cls.length - 1]);
    const prev = Number(meta.chartPreviousClose || meta.previousClose || cls[0]);
    if (!Number.isFinite(last) || last <= 0) return null;
    const pct = prev > 0 ? ((last - prev) / prev) * 100 : 0;
    return { last: Number(last.toFixed(3)), pct: Number(pct.toFixed(2)), dir: pct > 0.25 ? 'UP' : pct < -0.25 ? 'DOWN' : 'FLAT' };
  };
  const pullBq = async (symBq, dec = 2) => {
    try {
      const bars = await fetchBiquoteCandles(symBq, 'h1', 12);
      if (!Array.isArray(bars) || bars.length < 3) return null;
      const f0 = Number(bars[0].o ?? bars[0].c), l0 = Number(bars[bars.length - 1].c);
      if (!(f0 > 0 && l0 > 0)) return null;
      const pct = ((l0 - f0) / f0) * 100;
      return { last: Number(l0.toFixed(dec)), pct: Number(pct.toFixed(2)), dir: pct > 0.1 ? 'UP' : pct < -0.1 ? 'DOWN' : 'FLAT', src: 'Biquote' };
    } catch { return null; }
  };
  const needFred = !(__fundCache.fred.data && now < __fundCache.fred.exp);
  const [tnx, vix, oil, us500, de10y, jp10y] = await Promise.all([
    pullY('^TNX').then(r => r || (typeof __fundFetchTreasuryCurve === 'function' ? __fundFetchTreasuryCurve().then(t => t?.us10y || null) : null)),
    pullY('^VIX').then(r => r || (typeof __fundFetchCboeVix === 'function' ? __fundFetchCboeVix() : null)),
    pullBq('USOIL', 2).then(o => o || pullY('CL=F')),
    pullBq('US500', 1),
    needFred ? __fundFetchFredYield('IRLTLT01DEM156N').then(r => r || (typeof __fundFetchDe10yFast === 'function' ? __fundFetchDe10yFast() : null)) : Promise.resolve(__fundCache.fred.data.de10y),
    needFred ? __fundFetchFredYield('IRLTLT01JPM156N').then(r => r || (typeof __fundFetchJp10yFast === 'function' ? __fundFetchJp10yFast() : null)) : Promise.resolve(__fundCache.fred.data.jp10y),
  ]);
  if (needFred && (de10y || jp10y)) __fundCache.fred = { exp: now + 6 * 3600 * 1000, data: { de10y, jp10y } };
  const us10yOut = tnx ? (tnx.yieldPct != null ? tnx : { ...tnx, yieldPct: Number((tnx.last > 15 ? tnx.last / 10 : tnx.last).toFixed(3)) }) : null;
  const out = { us10y: us10yOut, vix, oil, us500, de10y, jp10y };
  if (us10yOut || vix || oil || us500) __fundCache.yv = { exp: now + 3 * 60 * 1000, hour: curH, data: out };
  return out;
}

async function __fundFetchDxy() {
  const now = Date.now();
  if (__fundCache.dxy.data && now < __fundCache.dxy.exp) return __fundCache.dxy.data;
  const calcDir = (bars, thr = 0.03) => {
    if (!Array.isArray(bars) || bars.length < 3) return { dir: 'FLAT', pct: 0, last: null };
    const f0 = Number(bars[0].o ?? bars[0].c), l0 = Number(bars[bars.length - 1].c);
    if (!(f0 > 0 && l0 > 0)) return { dir: 'FLAT', pct: 0, last: null };
    const pct = ((l0 - f0) / f0) * 100;
    return { dir: pct > thr ? 'UP' : pct < -thr ? 'DOWN' : 'FLAT', pct: Number(pct.toFixed(3)), last: Number(l0.toFixed(3)) };
  };
  // v314: hemat subrequest — snapshot latest hanya bila candle DXY kosong,
  // arah DXY cukup dari candle m15/h1 pada jalur generate.
  const [m15, h1] = await Promise.all([
    fetchBiquoteCandles('DXY', 'm15', 14).catch(() => []),
    fetchBiquoteCandles('DXY', 'h1', 20).catch(() => []),
  ]);
  const liveRes = (m15.length || h1.length) ? null
    : await fetchJsonSafe(`${BQ_BASE}/latest?symbols=DXY`, bqHeaders(), 3000).catch(() => null);
  const liveNode = liveRes && (liveRes.DXY || liveRes.dxy || (liveRes.symbol ? liveRes : null));
  const liveMid = liveNode ? (Number(liveNode.mid) || ((Number(liveNode.bid) + Number(liveNode.ask)) / 2) || Number(liveNode.bid)) : null;
  const dayPct = liveNode && Number.isFinite(Number(liveNode.dayDiffPercent)) ? Number(Number(liveNode.dayDiffPercent).toFixed(3)) : null;

  let micro = calcDir(m15, 0.02);
  let macro = calcDir(h1, 0.04);
  if (micro.dir === 'FLAT' && Array.isArray(m15) && m15.length >= 4) {
    const m4 = calcDir(m15.slice(-4), 0.015);
    if (m4.dir !== 'FLAT') micro = m4;
  }
  if (macro.dir === 'FLAT' && dayPct !== null && Math.abs(dayPct) >= 0.04) {
    macro = { dir: dayPct > 0 ? 'UP' : 'DOWN', pct: dayPct, last: liveMid || macro.last };
  }
  if (micro.dir === 'FLAT' && dayPct !== null && Math.abs(dayPct) >= 0.08) {
    micro = { dir: dayPct > 0 ? 'UP' : 'DOWN', pct: dayPct, last: liveMid || micro.last };
  }
  const out = {
    microDir: micro.dir,
    microPct: micro.pct,
    macroDir: macro.dir,
    macroPct: macro.pct,
    last: (liveMid && liveMid > 0) ? Number(liveMid.toFixed(3)) : (micro.last || macro.last || null),
    dayPct,
  };
  if (m15.length || h1.length || out.last) {
    __fundCache.dxy = { exp: now + 45 * 1000, data: out };
  }
  return out;
}

async function getWorkerFundamentalContext({ symbol, style = 'intraday' }) {
  const rawSym = String(symbol || 'XAUUSD').toUpperCase();
  const sym = rawSym === 'JPN225' ? 'JP225' : rawSym === 'GER40' ? 'DE30' : rawSym;
  const drv = FUND_PAIR_DRIVERS[sym] || { alias: sym, cur: ['USD'], dxyCorr: -1, kws: ['fed', 'fomc', 'cpi', 'nfp', 'dxy', 'yield'] };
  const normSt = String(style || 'intraday').toLowerCase();
  const wibH = new Date(Date.now() + 7 * 3600000).getUTCHours();
  const sess = (wibH >= 19 || wibH < 2) ? 'NEW_YORK' : (wibH >= 14 && wibH < 19) ? 'LONDON' : 'ASIA';
  const sessCurs = sess === 'ASIA' ? ['JPY', 'AUD', 'NZD', 'CNY'] : sess === 'LONDON' ? ['EUR', 'GBP', 'CHF'] : ['USD', 'CAD'];
  const sessKws = sess === 'ASIA'
    ? ['boj', 'japan', 'nikkei', 'jp225', 'yen', 'china', 'pboc', 'australia', 'rba', 'asia', 'tokyo']
    : sess === 'LONDON'
      ? ['ecb', 'boe', 'europe', 'eurozone', 'germany', 'uk', 'dax', 'lagarde', 'bailey', 'london']
      : ['fed', 'fomc', 'powell', 'us ', 'nasdaq', 'wall street', 'treasury', 'nfp', 'cpi'];

  const withT = (p, fb, ms) => Promise.race([p.catch(() => fb), new Promise(r => setTimeout(() => r(fb), ms))]);
  const [dxy, yv, rawNews, rawCalIn] = await Promise.all([
    withT(__fundFetchDxy(), __fundCache.dxy.data || { microDir: 'FLAT', microPct: 0, macroDir: 'FLAT', macroPct: 0, last: null }, 3000),
    normSt === 'scalping' ? Promise.resolve({ us10y: null, vix: null }) : withT(__fundFetchYieldVix(), __fundCache.yv.data || { us10y: null, vix: null }, 3800),
    withT(getNews({ limit: 45 }), [], 3200),
    withT(getCalendar({ impact: 'High,Medium,Low', limit: 150, fromMs: wibDayStartMs() }), null, 5000),
  ]);
  // Last-good berbatas umur 15 menit (v292): kalender lama tidak disajikan
  // tanpa batas seolah segar; statusnya dilaporkan jujur ke pemanggil.
  if (Array.isArray(rawCalIn) && rawCalIn.length) __fundCache.calLast = { at: Date.now(), rows: rawCalIn };
  const __calLast = __fundCache.calLast && Array.isArray(__fundCache.calLast.rows) ? __fundCache.calLast : null;
  const __calStaleOk = !!(__calLast && Date.now() - __calLast.at <= 15 * 60 * 1000);
  const rawCal = (Array.isArray(rawCalIn) && rawCalIn.length) ? rawCalIn : (__calStaleOk ? __calLast.rows : []);
  const calendarState = (Array.isArray(rawCalIn) && rawCalIn.length) ? 'fresh' : (__calStaleOk ? 'last-good' : 'unknown');
  const calendarAgeSec = calendarState === 'fresh' ? 0 : (__calLast ? Math.round((Date.now() - __calLast.at) / 1000) : null);

  const nowMs = Date.now();
  const curSet = new Set(drv.cur);
  const sessCurSet = new Set(sessCurs);
  const pairCal = (Array.isArray(rawCal) ? rawCal : []).filter(c => {
    const cc = String(c.country || c.currency || '').toUpperCase();
    const isNear = !Number.isFinite(c.t) || (c.t >= nowMs - 2 * 3600000 && c.t <= nowMs + 24 * 3600000);
    return isNear && (!cc || curSet.has(cc) || sessCurSet.has(cc) || cc === 'USD');
  }).sort((a, b) => {
    const ca = String(a.country || a.currency || '').toUpperCase();
    const cb = String(b.country || b.currency || '').toUpperCase();
    const ra = curSet.has(ca) ? 2 : sessCurSet.has(ca) ? 1 : 0;
    const rb = curSet.has(cb) ? 2 : sessCurSet.has(cb) ? 1 : 0;
    return rb - ra || (a.t || 0) - (b.t || 0);
  }).slice(0, 6);
  const imminentHigh = pairCal.filter(c => {
    if (!/high|3/i.test(String(c.impact || ''))) return false;
    if (!Number.isFinite(c.t)) return false;
    const diffMin = (c.t - nowMs) / 60000;
    return diffMin >= -60 && diffMin <= 120;
  }).map(c => ({ ...c, diffMin: Math.round((c.t - nowMs) / 60000) })).slice(0, 2);
  const activeNewsEv = imminentHigh.find(c => c.diffMin >= -15 && c.diffMin <= 30) || null;
  const detectNewsEv = activeNewsEv || imminentHigh.find(c => c.diffMin > 30 && c.diffMin <= 120) || null;
  const preNews = detectNewsEv ? {
    active: normSt !== 'scalping' && !!activeNewsEv,
    detected: true,
    currency: String(detectNewsEv.country || detectNewsEv.currency || 'USD').toUpperCase(),
    title: String(detectNewsEv.title || detectNewsEv.name || 'High-Impact News'),
    wib: String(detectNewsEv.wib || ''),
    minutesToNews: detectNewsEv.diffMin,
    forecast: detectNewsEv.forecast ?? detectNewsEv.fc ?? '-',
    previous: detectNewsEv.previous ?? detectNewsEv.prev ?? '-',
    actual: detectNewsEv.actual ? String(detectNewsEv.actual) : '',
    actualAvailable: !!detectNewsEv.actual,
    previousRevised: detectNewsEv.previousRevised ? String(detectNewsEv.previousRevised) : ''
  } : null;
  const highWarn = imminentHigh.length ? `WASPADA NEWS HIGH-IMPACT (${imminentHigh.map(e => `${e.country || e.currency || ''} ${e.title || e.name || 'Event'} ${e.wib || ''}`).join('; ')})` : 'Tidak ada High-Impact terdekat.';

  const scoredNews = (Array.isArray(rawNews) ? rawNews : []).map((n, i) => {
    const txt = `${n.title || ''} ${n.summary || ''} ${n.category || ''}`.toLowerCase();
    let sc = 0;
    for (const k of drv.kws) if (txt.includes(k)) sc += 2;
    for (const sk of sessKws) if (txt.includes(sk)) sc += 1;
    return { n, sc, i };
  }).sort((a, b) => b.sc - a.sc || a.i - b.i);
  const pairNews = (scoredNews.filter(x => x.sc > 0).length ? scoredNews.filter(x => x.sc > 0) : scoredNews).slice(0, normSt === 'swing' ? 5 : 3).map(x => x.n);

  const geoRx = /war|missile|attack|strike|escalation|tariff|sanction|ceasefire|nuclear|iran|israel|gaza|lebanon|ukraine|russia|taiwan|china|trump|opec|hormuz|red sea|boj|intervention|emergency|oil surge|crude|shutdown/i;
  const geoAlerts = (Array.isArray(rawNews) ? rawNews : [])
    .filter(n => geoRx.test(`${n.title || n.headline || ''} ${n.summary || ''}`))
    .slice(0, 2)
    .map(n => {
      const ttl = String(n.title || n.headline || '').trim();
      const src = String(n.source || n.src || n.provider || '').trim(); // v292 field sumber headline
      return ttl ? (src ? `[${src}] ${ttl}` : ttl) : '';
    })
    .filter(Boolean);
  const geoNote = geoAlerts.length ? `KATALIS GEOPOLITIK AKTIF: ${geoAlerts.join(' | ')}` : '';

  const mapCorr = (dir, corr) => (dir === 'FLAT' || corr === 0) ? 'NEUTRAL' : (corr < 0 ? (dir === 'UP' ? 'BEARISH' : 'BULLISH') : (dir === 'UP' ? 'BULLISH' : 'BEARISH'));
  const microBias = mapCorr(dxy.microDir, drv.dxyCorr);
  const macroBias = mapCorr(dxy.macroDir, drv.dxyCorr);
  const regime = geoAlerts.length
    ? 'GEOPOLITICAL_RISK_OFF (Risk-Off)'
    : (dxy.macroDir === 'UP' && yv.us10y?.dir === 'UP')
      ? 'HAWKISH_TIGHTENING (Yield Up)'
      : (dxy.macroDir === 'DOWN' && yv.us10y?.dir === 'DOWN')
        ? 'EXPANSION_RISK_ON (Soft USD)'
        : (yv.vix?.dir === 'UP' || (yv.vix?.last >= 24))
          ? 'SLOWDOWN_RISK_OFF (VIX Naik)'
          : 'NEUTRAL_TRANSISI';
  const domFactors = [
    dxy.macroDir !== 'FLAT' ? `DXY ${dxy.macroDir} (${dxy.macroPct}%)` : '',
    yv.us10y ? `US10Y ${yv.us10y.yieldPct}% (${yv.us10y.dir})` : '',
    yv.vix ? `VIX ${yv.vix.last} (${yv.vix.dir})` : '',
    geoAlerts.length ? `Geopolitik: ${geoAlerts[0].slice(0, 60)}` : (imminentHigh.length ? `News: ${imminentHigh[0].title || ''}` : '')
  ].filter(Boolean).slice(0, 3);

  const geoExplainId = geoAlerts.length
    ? `ISU GEOPOLITIK HOT (${geoAlerts.join(' | ')}): memicu sentimen Risk-Off, aliran modal ke Safe Haven (Gold/USD/JPY), dan lonjakan volatilitas meski di sesi ${sess}.`
    : (imminentHigh.length
      ? `Jadwal High-Impact dekat [Forex Factory/Biquote] (${imminentHigh[0].country || ''} ${imminentHigh[0].title || ''}): berpotensi memicu pelebaran spread & sapuan likuiditas.`
      : '');
  const geoExplainEn = geoAlerts.length
    ? `HOT GEOPOLITICAL CATALYST (${geoAlerts.join(' | ')}): drives Risk-Off flows into Safe Havens (Gold/USD/JPY) and sudden volatility spikes even during ${sess} session.`
    : (imminentHigh.length
      ? `Upcoming High-Impact release [Forex Factory/Biquote] (${imminentHigh[0].country || ''} ${imminentHigh[0].title || ''}): may trigger spread widening & liquidity sweeps.`
      : '');

  const srcList = 'Sumber Data: DXY, US500 & Oil USOIL [Biquote] | US10Y & VIX [Yahoo Finance] | JGB10Y & DE10Y [FRED] | Kalender [Forex Factory & Biquote] | Berita Makro & Geopolitik [FXStreet, ForexLive, BBC World, Biquote]';
  if (normSt === 'scalping') {
    return {
      symbol: sym, style: 'scalping', session: sess, bias: microBias, regime, highImpactWarning: imminentHigh.length > 0 || geoAlerts.length > 0,
      dxy, calendarState, calendarAgeSec, preNews,
      headlines: pairNews.map(n => ({ title: String(n.title || n.headline || ''), source: String(n.source || n.src || n.provider || 'Feed'), t: n.t || null })),
      geoExplainId, geoExplainEn,
      promptText: `[KONTEKS SCALPING · ${sym} (${drv.alias}) · Sesi ${sess}] ${srcList} | DXY Live${dxy.last ? ' ' + dxy.last : ''} M15 [Biquote]: ${dxy.microDir} (${dxy.microPct}%${dxy.dayPct != null ? ', harian ' + dxy.dayPct + '%' : ''}) -> bias cepat ${microBias}. ${highWarn}${geoExplainId ? ' | ' + geoExplainId : ''}`,
      promptTextEn: `[SCALPING CONTEXT · ${sym} (${drv.alias}) · ${sess} Session] Sources: DXY/US500/USOIL [Biquote], US10Y/VIX [Yahoo], JGB10Y/DE10Y [FRED], Calendar [Forex Factory/Biquote], News [FXStreet/ForexLive/BBC World] | Live DXY M15: ${dxy.microDir} (${dxy.microPct}%) -> quick bias ${microBias}. ${geoExplainEn || 'No imminent High-Impact release.'}`
    };
  }
  const us10yTxt = yv.us10y ? `${yv.us10y.yieldPct}%(${yv.us10y.dir})` : 'N/A';
  const de10yTxt = yv.de10y ? `${yv.de10y.yieldPct}%(${yv.de10y.dir})` : 'N/A';
  const jp10yTxt = yv.jp10y ? `${yv.jp10y.yieldPct}%(${yv.jp10y.dir})` : 'N/A';
  const spUsDe = (yv.us10y && yv.de10y) ? (yv.us10y.yieldPct - yv.de10y.yieldPct).toFixed(2) + '%' : 'N/A';
  const spUsJp = (yv.us10y && yv.jp10y) ? (yv.us10y.yieldPct - yv.jp10y.yieldPct).toFixed(2) + '%' : 'N/A';
  const oilTxt = yv.oil ? `$${yv.oil.last}(${yv.oil.dir} ${yv.oil.pct}%)` : 'N/A';
  const us500Txt = yv.us500 ? `${yv.us500.last}(${yv.us500.dir} ${yv.us500.pct}%)` : 'N/A';
  const newsTxt = pairNews.map((n, idx) => `${idx + 1}) [${n.source || n.src || n.provider || 'Feed'}] ${n.title || n.headline || ''}`).join(' | ') || 'Tidak ada headline spesifik.';
  const calTxt = pairCal.slice(0, 3).map(c => `[${c.source || 'ForexFactory/Biquote'}|${c.country || c.currency || 'USD'}|${c.impact}] ${c.title || c.name || ''} (${c.wib || ''})`).join('; ') || 'Tenang';
  const preNewsTimeTxt = preNews
    ? (preNews.minutesToNews >= 0 ? `${preNews.minutesToNews} menit lagi` : `${Math.abs(preNews.minutesToNews)} menit setelah rilis`)
    : '';
  const preNewsBannerId = preNews
    ? (preNews.active
      ? ` | NEWS SETUP AKTIF (-30m s/d +60m): ${preNewsTimeTxt} ${preNews.currency} ${preNews.title} (${preNews.wib || 'jadwal segera'}) [Forecast: ${preNews.forecast} vs Prev: ${preNews.previous}] -> scalping dan swing diblokir; hanya INTRADAY news setup (TP RR 1:1/1:1.5/1:2).`
      : ` | DETEKSI NEWS (<=120m): ${preNewsTimeTxt} rilis ${preNews.currency} ${preNews.title} (${preNews.wib || 'jadwal segera'}) [Forecast: ${preNews.forecast} vs Prev: ${preNews.previous}] -> Waspadai target/BEP sebelum 30 menit menjelang rilis.`)
    : '';
  const preNewsTimeTxtEn = preNews
    ? (preNews.minutesToNews >= 0 ? `${preNews.minutesToNews}m until` : `${Math.abs(preNews.minutesToNews)}m after`)
    : '';
  const preNewsBannerEn = preNews
    ? (preNews.active
      ? ` | NEWS SETUP ACTIVE (-30m to +60m): ${preNewsTimeTxtEn} ${preNews.currency} ${preNews.title} (${preNews.wib || 'upcoming'}) [Forecast: ${preNews.forecast} vs Prev: ${preNews.previous}] -> Place LIMIT at Extremum/beyond liquidity + news-wick SL cushion!`
      : ` | NEWS DETECTED (<=120m): ${preNewsTimeTxtEn} ${preNews.currency} ${preNews.title} (${preNews.wib || 'upcoming'}) [Forecast: ${preNews.forecast} vs Prev: ${preNews.previous}] -> Manage BEP before T-30m.`)
    : '';
  return {
    symbol: sym, style: normSt, session: sess, bias: macroBias, regime, highImpactWarning: imminentHigh.length > 0 || geoAlerts.length > 0,
    dxy, calendarState, calendarAgeSec,
    headlines: pairNews.map(n => ({ title: String(n.title || n.headline || ''), source: String(n.source || n.src || n.provider || 'Feed'), t: n.t || null })),
    preNews,
    geoExplainId, geoExplainEn,
    dominantFactors: domFactors,
    promptText: `[PETA FUNDAMENTAL ${sym} (${drv.alias}) · ${normSt.toUpperCase()} · Sesi ${sess}] ${srcList} | Regime=${regime} | Faktor Dominan=${domFactors.join(', ') || 'Netral'} | DXY${dxy.last ? ' ' + dxy.last : ''} H1 [Biquote]=${dxy.macroDir}(${dxy.macroPct}%${dxy.dayPct != null ? ', harian ' + dxy.dayPct + '%' : ''}) | US500 H1 [Biquote]=${us500Txt} | Oil USOIL [Biquote]=${oilTxt} | US10Y [Yahoo ^TNX]=${us10yTxt} | DE10Y [FRED]=${de10yTxt} (Spread US-DE=${spUsDe}) | JGB10Y [FRED]=${jp10yTxt} (Spread US-JP=${spUsJp}) | VIX [Yahoo ^VIX]=${yv.vix ? yv.vix.last + '(' + yv.vix.dir + ')' : 'N/A'} | Bias Makro=${macroBias}. ${geoExplainId ? geoExplainId + ' ' : ''}Alert: ${highWarn}. News Pair: ${newsTxt}. Kalender: ${calTxt}.${preNewsBannerId}`,
    promptTextEn: `[FUNDAMENTAL MAP ${sym} (${drv.alias}) · ${normSt.toUpperCase()} · ${sess} Session] Sources: DXY/US500/USOIL [Biquote], US10Y/VIX [Yahoo Finance], JGB10Y/DE10Y [FRED], Calendar [Forex Factory/Biquote], News [FXStreet/ForexLive/BBC World] | Regime=${regime} | DXY H1=${dxy.macroDir}(${dxy.macroPct}%) | US500 H1=${us500Txt} | Oil WTI=${oilTxt} | US10Y=${us10yTxt} | DE10Y=${de10yTxt} (Spread US-DE=${spUsDe}) | JGB10Y=${jp10yTxt} (Spread US-JP=${spUsJp}) | VIX=${yv.vix ? yv.vix.last + '(' + yv.vix.dir + ')' : 'N/A'} | Macro Bias=${macroBias}. ${geoExplainEn ? geoExplainEn + ' ' : ''}News: ${newsTxt}. Calendar: ${calTxt}.${preNewsBannerEn}`
  };
}


// Level final (setelah guard) adalah satu-satunya level yang boleh tampil:
// angka berlabel Entry/SL/TP di narasi AI ditulis ulang ke nilai final.
function syncReasonLevels(text, { entry, sl, tp1, tp2, tp3, dec }) {
  let out = String(text || '');
  // Urutan alternatif penting: format ribuan dulu, lalu desimal polos.
  // Pola lama menangkap 3 digit pertama angka 4 digit (355 dari 3557.27)
  // sehingga sisa "7.27" menempel di belakang nilai pengganti.
  const num = '(?:[0-9]{1,3}(?:,[0-9]{3})+(?:\\.[0-9]+)?|[0-9]{1,3}(?:\\.[0-9]{3})+(?:,[0-9]+)?|[0-9]+(?:[.,][0-9]+)?)';
  const d = Number.isInteger(dec) ? dec : 2;
  const fmt = v => Number(v).toFixed(d);
  const put = (label, val) => {
    if (val == null || !Number.isFinite(Number(val))) return;
    out = out.replace(new RegExp('\\b(' + label + ')(\\s*(?:@|:|=)?\\s*)(' + num + ')(?![0-9]|[.,][0-9])', 'gi'), (m, a, b) => a + b + fmt(val));
  };
  put('TP1', tp1); put('TP2', tp2); put('TP3', tp3);
  put('SL', sl); put('Stop Loss', sl);
  put('Entry', entry);
  if (entry != null && Number.isFinite(Number(entry))) {
    out = out.replace(new RegExp('\\b(BUY|SELL)(\\s+(?:LIMIT|MARKET|NOW)\\s*@\\s*)(' + num + ')(?![0-9]|[.,][0-9])', 'gi'), (m, a, b) => a + b + fmt(entry));
  }
  return out;
}

// v289: baris Keputusan Entry dibangkitkan ulang dari level final kartu,
// bukan sekadar regex label, agar TP teks tidak pernah beda/salah sisi.
function rebuildDecisionLine(text, s) {
  if (!s || (s.signal !== 'BUY' && s.signal !== 'SELL')) return String(text || '');
  const d = Number.isInteger(s.dec) ? s.dec : 2;
  const fmt = v => Number(v).toFixed(d);
  if (![s.entry, s.sl, s.tp1, s.tp2, s.tp3].every(v => Number.isFinite(Number(v)))) return String(text || '');
  const ot = String(s.orderType || 'LIMIT').toUpperCase();
  let out = String(text || '');
  out = out.replace(/^.*\bKeputusan Entry\s*:.*$/gmi, `Keputusan Entry : ${s.signal} ${ot} @ ${fmt(s.entry)} | SL ${fmt(s.sl)} | TP1 ${fmt(s.tp1)} | TP2 ${fmt(s.tp2)} | TP3 ${fmt(s.tp3)}`);
  out = out.replace(/^.*\bEntry Decision\s*:.*$/gmi, `Entry Decision : ${s.signal} ${ot} @ ${fmt(s.entry)} | SL ${fmt(s.sl)} | TP1 ${fmt(s.tp1)} | TP2 ${fmt(s.tp2)} | TP3 ${fmt(s.tp3)}`);
  return syncReasonLevels(out, { entry: s.entry, sl: s.sl, tp1: s.tp1, tp2: s.tp2, tp3: s.tp3, dec: d });
}
function syncSignalReasonLevels(s) {
  if (!s || typeof s !== 'object') return s;
  if (typeof s.reason === 'string') s.reason = rebuildDecisionLine(s.reason, s);
  if (typeof s.reasonEn === 'string') s.reasonEn = rebuildDecisionLine(s.reasonEn, s);
  if (s.reasons && typeof s.reasons === 'object') {
    if (typeof s.reasons.id === 'string') s.reasons.id = rebuildDecisionLine(s.reasons.id, s);
    if (typeof s.reasons.en === 'string') s.reasons.en = rebuildDecisionLine(s.reasons.en, s);
  }
  if (Array.isArray(s.thinking_steps)) s.thinking_steps = s.thinking_steps.map(x => rebuildDecisionLine(x, s));
  if (s.thinking_steps_i18n && typeof s.thinking_steps_i18n === 'object') {
    if (Array.isArray(s.thinking_steps_i18n.id)) s.thinking_steps_i18n.id = s.thinking_steps_i18n.id.map(x => rebuildDecisionLine(x, s));
    if (Array.isArray(s.thinking_steps_i18n.en)) s.thinking_steps_i18n.en = s.thinking_steps_i18n.en.map(x => rebuildDecisionLine(x, s));
  }
  return s;
}
function formatReasoningCard({ symbol = '', signal, orderType = 'LIMIT', entry, sl, tp1, tp2, tp3, dec, style = 'Intraday', sessName = 'GLOBAL', fundCtx = null, summaryText = '', lang = 'id' }) {
  const sig = String(signal || 'BUY').toUpperCase();
  const ot = String(orderType || 'LIMIT').toUpperCase();
  const macroBias = fundCtx ? fundCtx.bias : 'NEUTRAL';
  const regime = fundCtx ? fundCtx.regime : 'NEUTRAL';
  const alignTxt = !fundCtx || macroBias === 'NEUTRAL'
    ? (lang === 'en' ? 'Neutral' : 'Netral')
    : (macroBias === sig
      ? (lang === 'en' ? 'Aligned' : 'Searah')
      : (lang === 'en' ? 'Counter-Macro' : 'Counter-Macro (Waspada)'));
  const alertTxt = fundCtx && fundCtx.highImpactWarning ? (lang === 'en' ? ' | High-Impact Alert' : ' | Waspada News/Geopolitik') : '';
  const _syncedSummary = syncReasonLevels(String(summaryText || ''), { entry, sl, tp1, tp2, tp3, dec }).replace(/\s+/g, ' ').trim();
  // v279: segmen ketelitian dipisah jadi baris sendiri agar tidak terpotong slice ringkasan.
  const _ketMatch = _syncedSummary.match(/\[(?:KETELITIAN|PRECISION)\][^]*$/);
  const _ketTxt = _ketMatch ? _ketMatch[0].trim() : '';
  const cleanSummary = (_ketTxt ? _syncedSummary.slice(0, _ketMatch.index).trim() : _syncedSummary).slice(0, 320) || (lang === 'en' ? 'Price reacting at key SMC structure & liquidity zone.' : 'Harga bereaksi di area struktur SMC & likuiditas utama.');
  if (lang === 'en') {
    return [
      `${symbol ? symbol + ' · ' : ''}${sig} ${ot} ${entry}`,
      `Session : ${sessName} (${style})`,
      `Macro Bias : ${macroBias} · ${regime} (${alignTxt})${alertTxt}`,
      `Overview : ${cleanSummary}`,
      ...(_ketTxt ? [`Precision : ${_ketTxt}`] : []),
      `Entry Decision : ${sig} ${ot} @ ${entry} | SL ${sl} | TP1 ${tp1} | TP2 ${tp2} | TP3 ${tp3}`
    ].join('\n');
  }
  return [
    `${symbol ? symbol + ' · ' : ''}${sig} ${ot} ${entry}`,
    `Sesi : ${sessName} (${style})`,
    `Arah Macro : ${macroBias} · ${regime} (${alignTxt})${alertTxt}`,
    `Garis Besar : ${cleanSummary}`,
    ...(_ketTxt ? [`Ketelitian : ${_ketTxt}`] : []),
    `Keputusan Entry : ${sig} ${ot} @ ${entry} | SL ${sl} | TP1 ${tp1} | TP2 ${tp2} | TP3 ${tp3}`
  ].join('\n');
}

// ===== Ringkasan struktur & kualitas data (dihitung dari SELURUH candle yang diambil) =====
const CTZ_MIN = { m1: 60, m5: 60, m15: 60, m30: 60, h1: 60, h4: 40, d1: 30 };
function ctzDataQuality(d, style = '') {
  const out = {};
  const skipM1 = String(style || '') === 'Scalping';
  for (const tf of Object.keys(CTZ_MIN)) {
    if (skipM1 && tf === 'm1') { out[tf] = { count: 0, ok: true, excluded: true }; continue; }
    const n = Array.isArray(d[tf]) ? d[tf].length : 0;
    out[tf] = { count: n, ok: n >= CTZ_MIN[tf] };
  }
  out.thin = Object.keys(CTZ_MIN).filter(k => !(skipM1 && k === 'm1') && !out[k].ok);
  return out;
}
function ctzPivots(rows, L = 3) {
  const hs = [], ls = [];
  for (let i = L; i < rows.length - L; i++) {
    let ih = true, il = true;
    for (let j = 1; j <= L; j++) {
      if (rows[i].h <= rows[i - j].h || rows[i].h <= rows[i + j].h) ih = false;
      if (rows[i].l >= rows[i - j].l || rows[i].l >= rows[i + j].l) il = false;
    }
    if (ih) hs.push({ p: rows[i].h, t: rows[i].t });
    if (il) ls.push({ p: rows[i].l, t: rows[i].t });
  }
  return { hs, ls };
}
function ctzTfStructure(rows, price) {
  if (!Array.isArray(rows) || rows.length < 20) return { trend: 'NO_DATA', bars: Array.isArray(rows) ? rows.length : 0 };
  const { hs, ls } = ctzPivots(rows, 3);
  const h2 = hs.slice(-2), l2 = ls.slice(-2);
  let trend = 'RANGE';
  if (h2.length === 2 && l2.length === 2) {
    const hh = h2[1].p > h2[0].p, hl = l2[1].p > l2[0].p;
    const lh = h2[1].p < h2[0].p, ll = l2[1].p < l2[0].p;
    if (hh && hl) trend = 'BULLISH';
    else if (lh && ll) trend = 'BEARISH';
    else trend = 'MIXED';
  }
  const last = rows[rows.length - 1];
  const lastH = hs[hs.length - 1], lastL = ls[ls.length - 1];
  let bos = null;
  if (lastH && last.c > lastH.p) bos = 'BULL_BREAK';
  if (lastL && last.c < lastL.p) bos = 'BEAR_BREAK';
  const above = hs.filter(x => x.p > price).sort((a, b) => a.p - b.p)[0];
  const below = ls.filter(x => x.p < price).sort((a, b) => b.p - a.p)[0];
  let zone = null;
  if (lastH && lastL) zone = price > (lastH.p + lastL.p) / 2 ? 'PREMIUM' : 'DISCOUNT';
  const iso = x => (x ? new Date(tsMs(x.t)).toISOString() : null);
  return {
    bars: rows.length,
    trend,
    bos,
    zone,
    last_swing_high: lastH ? { p: lastH.p, t: iso(lastH) } : null,
    last_swing_low: lastL ? { p: lastL.p, t: iso(lastL) } : null,
    nearest_resistance: above ? above.p : null,
    nearest_support: below ? below.p : null,
  };
}
function ctzBuildStructure(d, price) {
  const out = {};
  for (const tf of ['d1', 'h4', 'h1', 'm30', 'm15', 'm5', 'm1']) {
    if (Array.isArray(d[tf])) out[tf] = ctzTfStructure(d[tf], price);
  }
  return out;
}
// ===== News phase (item 8) =====
// WARN_2H  : 120..30 menit sebelum high-impact -> wajib diberitahu di thinking & card
// PRE_SETUP: 30..15 menit sebelum                 -> setup berita aktif, entry searah macro
// MACRO    : 15 menit sebelum s/d 60 menit sesudah -> setup macro news aktif, gaya tetap intraday
function fmtDeviceClock(ms, tzOffsetMin) {
  const off = Number.isFinite(Number(tzOffsetMin)) ? Number(tzOffsetMin) : -420; // default WIB bila client tidak kirim
  const d = new Date(ms - off * 60000);
  const p2 = v => (v < 10 ? '0' : '') + v;
  return p2(d.getUTCHours()) + ':' + p2(d.getUTCMinutes());
}
// Katalis dadakan: headline berdampak (Fed, CPI, perang, sanksi, dll) dalam 60 menit terakhir.
async function unscheduledCatalystFor(symbol, tzOffsetMin) {
  try {
    const news = (await getMarketCatalysts()).news.rows;
    const now = Date.now();
    const hit = (Array.isArray(news) ? news : []).find(n => n && n.t && (now - n.t) <= 60 * 60 * 1000 && DADAK_RE.test(String(n.title || '')));
    if (!hit) return { phase: 'NONE' };
    return {
      phase: 'HEADLINE', unscheduled: true,
      title: String(hit.title || 'Berita dadakan'),
      currency: 'USD', atMs: hit.t,
      localTime: fmtDeviceClock(hit.t, tzOffsetMin),
      tzOffsetMin: Number.isFinite(Number(tzOffsetMin)) ? Number(tzOffsetMin) : -420,
      minutesToNews: Math.round((hit.t - now) / 60000),
      forecast: '-', previous: '-',
    };
  } catch (_) {
    return { phase: 'NONE' };
  }
}
async function newsPhaseFor(symbol, tzOffsetMin) {
  try {
    const rawCal = await Promise.race([
      getMarketCatalysts().then(c => c.calendar.rows).catch(() => []),
      new Promise(r => setTimeout(() => r([]), 9000)),
    ]);
    const now = Date.now(), sym = String(symbol || '').toUpperCase();
    const evs = (Array.isArray(rawCal) ? rawCal : [])
      .filter(c => Number.isFinite(c.t) && /high|3/i.test(String(c.impact || '')))
      .filter(c => {
        const cur = String(c.country || c.currency || '').toUpperCase();
        return !cur || cur === 'USD' || sym.includes(cur);
      })
      .map(c => ({ ...c, diffMin: (c.t - now) / 60000 }))
      .filter(c => c.diffMin >= -60 && c.diffMin <= 120)
      .sort((a, b) => Math.abs(a.diffMin) - Math.abs(b.diffMin));
    const ev = evs[0];
    if (!ev) {
      const un = await unscheduledCatalystFor(symbol, tzOffsetMin);
      const calendarKnown = Array.isArray(rawCal) && rawCal.length > 0;
      // v292 fail-safe: kalender tidak terverifikasi di jam rawan rilis
      // (hari kerja 19:00-22:00 WIB) = potensi news, bukan jalan normal.
      const wib = new Date(now + 7 * 3600000);
      const wibDay = wib.getUTCDay(), wibHour = wib.getUTCHours();
      const calendarRisky = !calendarKnown && wibDay >= 1 && wibDay <= 5 && wibHour >= 19 && wibHour < 22;
      return { ...un, calendarKnown, calendarRisky, potentialNews: calendarRisky };
    }
    // v292: event bersamaan satu jendela rilis (mis. NFP + Unemployment +
    // Average Hourly Earnings) digabung semua, bukan hanya evs[0].
    const group = evs.filter(c => Math.abs(c.t - ev.t) <= 120000).sort((a, b) => a.t - b.t);
    const events = group.map(c => ({
      title: String(c.title || c.name || 'High-Impact News'),
      currency: String(c.country || c.currency || 'USD').toUpperCase(),
      impact: String(c.impact || 'High'), atMs: c.t,
      forecast: c.forecast ?? '-', previous: c.previous ?? '-',
      previousRevised: c.previousRevised ? String(c.previousRevised) : '',
      actual: c.actual ? String(c.actual) : '',
      actualAvailable: !!c.actual,
      source: c.source || 'ForexFactory/Biquote',
    }));
    const actualAvailable = events.some(e => e.actualAvailable);
    let phase = 'NONE';
    if (ev.diffMin > 30 && ev.diffMin <= 120) phase = 'WARN_2H';
    else if (ev.diffMin >= 1 && ev.diffMin <= 30) phase = 'PRE_SETUP';
    else if (ev.diffMin < 1 && ev.diffMin >= -60) phase = 'MACRO';
    return {
      phase,
      title: String(ev.title || ev.name || 'High-Impact News'),
      currency: String(ev.country || ev.currency || 'USD').toUpperCase(),
      atMs: ev.t,
      localTime: fmtDeviceClock(ev.t, tzOffsetMin),
      tzOffsetMin: Number.isFinite(Number(tzOffsetMin)) ? Number(tzOffsetMin) : -420,
      minutesToNews: Math.round(ev.diffMin),
      secondsToNews: Math.round((ev.t - now) / 1000),
      releaseAtMs: ev.t,
      forecast: ev.forecast ?? '-',
      previous: ev.previous ?? '-',
      previousRevised: ev.previousRevised ? String(ev.previousRevised) : '',
      actual: ev.actual ? String(ev.actual) : '',
      actualAvailable,
      actualLabel: actualAvailable ? 'actual tersedia' : 'actual belum tersedia',
      events,
      calendarKnown: true, calendarRisky: false, potentialNews: false,
    };
  } catch (_) {
    const wib = new Date(Date.now() + 7 * 3600000);
    const calendarRisky = wib.getUTCDay() >= 1 && wib.getUTCDay() <= 5 && wib.getUTCHours() >= 19 && wib.getUTCHours() < 22;
    return { phase: 'NONE', calendarKnown: false, calendarRisky, potentialNews: calendarRisky };
  }
}
// ===== Blokir scalping & swing: PRE_SETUP (30m s/d 1m sebelum) dan MACRO (saat rilis s/d 60m sesudah) — sama dengan prompt =====
const NEWS_BLOCK_PHASES = new Set(['PRE_SETUP', 'MACRO']);
function newsBlockMsg(np, style) {
  if (!np || !NEWS_BLOCK_PHASES.has(np.phase)) return null;
  if (!/^(scalping|swing)$/i.test(String(style || ''))) return null;
  const isPost = Number(np.minutesToNews) < 0;
  const lead = isPost ? 'Pasca rilis news' : 'Menjelang news';
  const when = isPost ? `${Math.abs(np.minutesToNews)} menit setelah rilis` : `${np.minutesToNews} menit lagi`;
  return `${lead} ${np.currency} ${np.title} (jam ${np.localTime || '--:--'} waktu device, ${when}; forecast ${np.forecast} vs previous ${np.previous}). ` +
    `${String(style).toUpperCase()} NON-AKTIF sementara. Silakan pilih INTRADAY (setup news khusus rilis).`;
}

// ===== Data rilis makro (FRED, endpoint CSV publik, tanpa API key) =====
const MACRO_RELEASE_SERIES = [
  { key: 'nfp', id: 'PAYEMS', label: 'Non-Farm Payrolls (perubahan, ribu)', group: 'Ketenagakerjaan', mode: 'diff', unit: 'k', impact: 'Kuat → USD naik, emas turun' },
  { key: 'unrate', id: 'UNRATE', label: 'Unemployment Rate', group: 'Ketenagakerjaan', mode: 'level', unit: '%', impact: 'Naik → USD turun, emas naik' },
  { key: 'ahe', id: 'CES0500000003', label: 'Average Hourly Earnings (MoM)', group: 'Ketenagakerjaan', mode: 'pct', unit: '%', impact: 'Naik → USD naik, emas turun' },
  { key: 'claims', id: 'ICSA', label: 'Initial Jobless Claims (mingguan)', group: 'Ketenagakerjaan', mode: 'level', unit: 'k', impact: 'Naik → USD turun, emas naik' },
  { key: 'cpi', id: 'CPIAUCSL', label: 'CPI (YoY)', group: 'Inflasi', mode: 'yoy', unit: '%', impact: 'Naik → USD naik, emas turun' },
  { key: 'core_cpi', id: 'CPILFESL', label: 'Core CPI (YoY)', group: 'Inflasi', mode: 'yoy', unit: '%', impact: 'Naik → USD naik, emas turun' },
  { key: 'pce', id: 'PCEPI', label: 'PCE (YoY)', group: 'Inflasi', mode: 'yoy', unit: '%', impact: 'Naik → USD naik, emas turun' },
  { key: 'core_pce', id: 'PCEPILFE', label: 'Core PCE (YoY)', group: 'Inflasi', mode: 'yoy', unit: '%', impact: 'Naik → USD naik, emas turun' },
  { key: 'retail', id: 'RSAFS', label: 'Retail Sales (MoM)', group: 'Aktivitas', mode: 'pct', unit: '%', impact: 'Naik → USD naik, emas turun' },
  { key: 'gdp', id: 'GDPC1', label: 'Real GDP (QoQ annualized)', group: 'Aktivitas', mode: 'qoqAnn', unit: '%', impact: 'Naik → USD naik, emas turun' },
  { key: 'sentiment', id: 'UMCSENT', label: 'Michigan Consumer Sentiment', group: 'Aktivitas', mode: 'level', unit: '', impact: 'Naik → USD naik, emas turun' },
];
let __macroRelCache = null;
let __macroRelLastGood = null; // v308: snapshot sukses terakhir, disajikan basi berlabel bila FRED gagal total
const __macroRelSeriesGood = {}; // v309: last-good per seri, satu seri gagal tidak mengosongkan panel
// v309: cadangan DBnomics (mirror FRED, jalur yang sama dipakai Dashboard
// Makro yang terbukti terisi) bila CSV fredgraph tidak menjawab. Period
// dipertahankan utuh agar seri mingguan (claims) tidak tertimpa per bulan.
async function __macroFetchDbNomicsFred(seriesId) {
  // v310: DBnomics tanpa kunci adalah jalur utama panel FRED (sama seperti
  // Dashboard). Dua bentuk URL dicoba karena dataset FRED di DBnomics
  // terindeks sebagai FRED/<seri> maupun ids=FRED/<seri>.
  const urls = [
    'https://api.db.nomics.world/v22/series/FRED/' + encodeURIComponent(seriesId) + '?observations=1',
    'https://api.db.nomics.world/v22/series?ids=' + encodeURIComponent('FRED/' + seriesId) + '&observations=1',
  ];
  for (const url of urls) {
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)', 'Accept': 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!r.ok) continue;
    const d = await r.json();
    const doc = d && d.series && d.series.docs && d.series.docs[0];
    const ps = doc && doc.period, vs = doc && doc.value;
    if (!Array.isArray(ps) || !Array.isArray(vs)) return [];
    const out = [];
    for (let i = 0; i < ps.length; i++) {
      let p = String(ps[i] || '');
      if (/^\d{4}-\d{2}$/.test(p)) p += '-01';
      if (/^\d{4}Q[1-4]$/.test(p)) p = p.slice(0, 4) + '-' + String((Number(p.slice(5)) - 1) * 3 + 1).padStart(2, '0') + '-01';
      const v = Number(vs[i]);
      if (/^\d{4}-\d{2}-\d{2}$/.test(p) && p >= '2014-01-01' && Number.isFinite(v)) out.push({ date: p, v });
    }
    const sorted = out.sort((a, b) => a.date.localeCompare(b.date)).slice(-400);
    if (sorted.length) return sorted;
  } catch {}
  }
  return [];
}
function __macroCalc(arr, mode) {
  const s = (arr || []).filter(x => Number.isFinite(x.v)).sort((a, b) => a.date.localeCompare(b.date));
  const n = s.length;
  if (n < 2) return null;
  const v = i => s[i].v;
  const last = s[n - 1].date;
  if (mode === 'level') return { value: v(n - 1), prev: v(n - 2), date: last };
  if (mode === 'diff') return { value: v(n - 1) - v(n - 2), prev: n >= 3 ? v(n - 2) - v(n - 3) : null, date: last };
  if (mode === 'pct') {
    const pc = i => (i >= 1 && v(i - 1) ? (v(i) / v(i - 1) - 1) * 100 : null);
    return { value: pc(n - 1), prev: n >= 3 ? pc(n - 2) : null, date: last };
  }
  if (mode === 'qoqAnn') {
    const q = i => (i >= 1 && v(i - 1) ? (Math.pow(v(i) / v(i - 1), 4) - 1) * 100 : null);
    return { value: q(n - 1), prev: n >= 3 ? q(n - 2) : null, date: last };
  }
  if (mode === 'yoy') {
    const y = i => (i >= 12 && v(i - 12) ? (v(i) / v(i - 12) - 1) * 100 : null);
    return { value: y(n - 1), prev: n >= 14 ? y(n - 2) : null, date: last };
  }
  return null;
}
// Skor makro: +1 = USD kuat, -1 = USD lemah. Ambang sederhana, bisa disetel.
function __macroRegimeFrom(items) {
  const g = k => items.find(i => i.key === k) || {};
  const dl = k => (g(k).value != null && g(k).prev != null) ? g(k).value - g(k).prev : null;
  const reasons = [];
  let score = 0;
  const add = (ok, pts, txt) => { if (ok === null) return; score += ok ? pts : -pts; reasons.push(txt); };
  const nfp = g('nfp').value;
  if (nfp != null) add(nfp > 100 ? true : nfp < 0 ? false : null, 1, `NFP ${Math.round(nfp)}k`);
  const un = dl('unrate');
  if (un != null && un !== 0) add(un < 0, 1, `Unemployment ${un > 0 ? 'naik' : 'turun'}`);
  const ahe = g('ahe').value;
  if (ahe != null) add(ahe >= 0.3 ? true : ahe <= 0.1 ? false : null, 1, `AHE ${ahe.toFixed(2)}% MoM`);
  const cl = dl('claims');
  if (cl != null && cl !== 0) add(cl < 0, 1, `Jobless claims ${cl > 0 ? 'naik' : 'turun'}`);
  const cc = dl('core_cpi');
  if (cc != null && cc !== 0) add(cc > 0, 1, `Core CPI ${cc > 0 ? 'naik' : 'turun'}`);
  const cp = dl('core_pce');
  if (cp != null && cp !== 0) add(cp > 0, 1, `Core PCE ${cp > 0 ? 'naik' : 'turun'}`);
  const rs = g('retail').value;
  if (rs != null) add(rs >= 0.3 ? true : rs <= 0 ? false : null, 1, `Retail sales ${rs.toFixed(2)}% MoM`);
  const se = dl('sentiment');
  if (se != null && se !== 0) add(se > 0, 1, `Sentimen konsumen ${se > 0 ? 'naik' : 'turun'}`);
  const usd = score >= 3 ? 'USD_STRONG' : score <= -3 ? 'USD_WEAK' : 'MIXED';
  return { usdBias: usd, score, reasons: reasons.slice(0, 8) };
}
const MACRO_CAL_RE = {
  nfp: /non.?farm|nonfarm|payroll/i,
  unrate: /unemployment rate/i,
  ahe: /average hourly earnings/i,
  claims: /jobless claims/i,
  cpi: /^(?!.*core).*\bcpi\b/i,
  core_cpi: /core cpi/i,
  pce: /^(?!.*core).*\bpce\b/i,
  core_pce: /core pce/i,
  retail: /retail sales/i,
  gdp: /\bgdp\b/i,
  sentiment: /consumer sentiment|michigan/i,
};
// v314: satu request DBnomics untuk semua seri FRED (sebelumnya 11 seri x
// sampai 3 percobaan = biang 'Too many subrequests' sebelum AI dipanggil).
async function __macroFetchDbNomicsBatch(seriesIds) {
  const out = {};
  try {
    const ids = seriesIds.map(id => 'FRED/' + id).join(',');
    const r = await fetch('https://api.db.nomics.world/v22/series?ids=' + encodeURIComponent(ids) + '&observations=1', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)', 'Accept': 'application/json' },
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) return out;
    const d = await r.json();
    const docs = (d && d.series && d.series.docs) || [];
    for (const doc of docs) {
      const code = String(doc.series_code || doc.code || '').split('/').pop();
      const ps = doc.period, vs = doc.value;
      if (!code || !Array.isArray(ps) || !Array.isArray(vs)) continue;
      const rows = [];
      for (let i = 0; i < ps.length; i++) {
        let per = String(ps[i] || '');
        if (/^\d{4}-\d{2}$/.test(per)) per += '-01';
        if (/^\d{4}Q[1-4]$/.test(per)) per = per.slice(0, 4) + '-' + String((Number(per.slice(5)) - 1) * 3 + 1).padStart(2, '0') + '-01';
        const v = Number(vs[i]);
        if (/^\d{4}-\d{2}-\d{2}$/.test(per) && per >= '2014-01-01' && Number.isFinite(v)) rows.push({ date: per, v });
      }
      rows.sort((a, b) => a.date.localeCompare(b.date));
      if (rows.length) out[code] = rows.slice(-400);
    }
  } catch {}
  return out;
}
async function buildMacroReleases(opts = {}) {
  const __lite = !!(opts && opts.lite); // v314: jalur generate, AI diprioritaskan
  const now = Date.now();
  if (__macroRelCache && now < __macroRelCache.exp) return __macroRelCache.data;
  const fastTimeout = (p, fb, ms = 6000) => Promise.race([p.catch(() => fb), new Promise(r => setTimeout(() => r(fb), ms))]);
  // v314 lite: regime makro tidak butuh kalender forecast; lewati fetch-nya
  // agar budget subrequest tersisa untuk candle + AI.
  const calP = __lite ? Promise.resolve([])
    : Promise.resolve().then(() => __m['lib/calendar.js'].getCalendar({ impact: 'High,Medium', currency: 'USD', limit: 100, fromMs: now - 2 * 86400000 })).catch(() => []);
  const __cosd = new Date(now - 4 * 365 * 86400000).toISOString().slice(0, 10);
  // v309: jangan tembak 11 CSV FRED sekaligus (rate-limit -> semua kosong
  // padahal Dashboard terisi). Batch 3, lalu cadangan DBnomics, lalu
  // last-good per seri.
  const results = new Array(MACRO_RELEASE_SERIES.length).fill(null).map(() => []);
  // v314: batch dulu (1 subrequest untuk 11 seri). Seri yang kosong memakai
  // last-good; fallback per-seri hanya untuk panel penuh, bukan generate,
  // supaya fetch pendukung tidak menghabiskan budget sebelum AI.
  const __batch = await fastTimeout(__macroFetchDbNomicsBatch(MACRO_RELEASE_SERIES.map(sr => sr.id)), {}, 10000);
  const __missing = [];
  MACRO_RELEASE_SERIES.forEach((sr, i) => {
    let rows = __batch[sr.id] || [];
    if (rows.length) __macroRelSeriesGood[sr.id] = rows;
    else if (__macroRelSeriesGood[sr.id]) rows = __macroRelSeriesGood[sr.id];
    else __missing.push(i);
    results[i] = rows;
  });
  if (__missing.length && !__lite) {
    for (let b = 0; b < __missing.length; b += 3) {
      await Promise.all(__missing.slice(b, b + 3).map(async (i) => {
        const sr = MACRO_RELEASE_SERIES[i];
        let rows = await fastTimeout(__macroFetchDbNomicsFred(sr.id), [], 9000);
        if (!rows.length) rows = await fastTimeout(__fundFetchFredSeries(sr.id, __cosd), [], 9000);
        if (rows.length) { __macroRelSeriesGood[sr.id] = rows; results[i] = rows; }
      }));
    }
  }
  const calRows = await fastTimeout(calP, [], 6000);
  const __calFor = (key) => {
    const re = MACRO_CAL_RE[key];
    if (!re) return null;
    const hits = (Array.isArray(calRows) ? calRows : []).filter(r => r && re.test(String(r.title || '')) && String(r.forecast || '').trim() !== '');
    if (!hits.length) return null;
    hits.sort((a, b) => Math.abs(a.t - now) - Math.abs(b.t - now));
    return hits[0];
  };
  const items = MACRO_RELEASE_SERIES.map((sr, i) => {
    const c = __macroCalc(results[i], sr.mode);
    const cf = __calFor(sr.key) || {};
    return {
      key: sr.key, label: sr.label, group: sr.group, unit: sr.unit, impact: sr.impact,
      forecast: cf.forecast != null && String(cf.forecast).trim() !== '' ? String(cf.forecast) : null,
      calPrev: cf.previous != null && String(cf.previous).trim() !== '' ? String(cf.previous) : null,
      calActual: cf.actual != null && String(cf.actual).trim() !== '' ? String(cf.actual) : null,
      calPrevRevised: cf.previousRevised != null && String(cf.previousRevised).trim() !== '' ? String(cf.previousRevised) : null,
      calSource: cf.source || null,
      calTitle: cf.title || null,
      calTime: cf.t || null,
      value: c && Number.isFinite(c.value) ? Number(c.value.toFixed(2)) : null,
      prev: c && Number.isFinite(c.prev) ? Number(c.prev.toFixed(2)) : null,
      date: c ? c.date : null,
    };
  });
  const regime = __macroRegimeFrom(items);
  const __okCount = items.filter(i => i.value != null).length;
  const __okAny = __okCount > 0;
  // v308: gagal total tetapi ada snapshot sukses sebelumnya -> sajikan basi
  // berlabel, bukan panel -- semua seperti kasus Neon/kosong.
  if (!__okAny && __macroRelLastGood) {
    const staleData = { ...__macroRelLastGood, stale: true, emptyReason: 'FRED gagal diambil saat ini (' + items.length + ' seri kosong), menampilkan snapshot terakhir ' + new Date(__macroRelLastGood.fetchedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' WIB.' };
    __macroRelCache = { exp: now + 60 * 1000, data: staleData };
    return staleData;
  }
  const data = { ok: true, items, regime, fetchedAt: now, stale: false, source: 'DBnomics mirror FRED (tanpa kunci) + CSV publik FRED + kalender ForexFactory/Biquote', emptyReason: __okAny ? (__okCount < items.length ? (items.length - __okCount) + ' dari ' + items.length + ' seri FRED gagal diambil, sisanya tampil.' : null) : 'Semua ' + items.length + ' seri FRED gagal diambil saat ini (DBnomics dan CSV publik tidak menjawab/kosong), coba muat ulang.' };
  if (__okAny) __macroRelLastGood = data;
  __macroRelCache = { exp: now + (__okAny ? 30 * 60 * 1000 : 60 * 1000), data };
  return data;
}
// Bias untuk arah trade: USD kuat = bearish emas/USD-quote, bullish USD-base (USDJPY, USDCHF, dst).
function macroBiasFor(symbol, usdBias) {
  if (!usdBias || usdBias === 'MIXED') return 'NEUTRAL';
  const sym = String(symbol || '').toUpperCase();
  const usdBase = /^USD/.test(sym);
  const strong = usdBias === 'USD_STRONG';
  if (usdBase) return strong ? 'BULLISH' : 'BEARISH';
  return strong ? 'BEARISH' : 'BULLISH';
}
// Satu-satunya sumber bias makro untuk setup news & payload AI (menggantikan DXY/US10Y bila data rilis tersedia)
async function getMacroRegime(symbol) {
  try {
    // v314: data rilis makro berubah bulanan/mingguan; snapshot <6 jam cukup
    // untuk regime generate, tanpa subrequest sama sekali.
    const __lg = __macroRelLastGood;
    const data = (__lg && __lg.regime && Date.now() - (__lg.fetchedAt || 0) < 6 * 3600 * 1000)
      ? __lg : await buildMacroReleases({ lite: true });
    const r = data && data.regime;
    if (!r) return null;
    return { bias: macroBiasFor(symbol, r.usdBias), usdBias: r.usdBias, score: r.score, reasons: r.reasons, source: 'macro_releases', fetchedAt: data.fetchedAt };
  } catch (_) {
    return null;
  }
}

// TP setup news mengikuti STRUKTUR (bukan RR tetap): swing high/low M15-H1-H4, PDH/PDL, di arah trade.
// Level harus berjarak minimal 1R dari entry. Mengembalikan maksimal 3 level (TP1, TP2, TP3).
function newsStructureTps(rowsObj, dir, entry, sl) {
  const risk = Math.abs(entry - sl);
  if (!(risk > 0) || !rowsObj) return [];
  const levels = [];
  for (const tf of ['m15', 'h1', 'h4', 'd1']) {
    const rows = Array.isArray(rowsObj[tf]) ? rowsObj[tf] : null;
    if (!rows || rows.length < 20) continue;
    const { hs, ls } = ctzPivots(rows, 3);
    (dir === 1 ? hs : ls).forEach(x => levels.push(x.p));
  }
  const d1 = Array.isArray(rowsObj.d1) && rowsObj.d1.length >= 2 ? rowsObj.d1[rowsObj.d1.length - 2] : null;
  if (d1) levels.push(dir === 1 ? d1.h : d1.l);
  const cand = levels
    .filter(p => Number.isFinite(p) && dir * (p - entry) >= risk * 1.0)
    .sort((a, b) => dir * (a - b));
  const out = [];
  for (const p of cand) {
    if (!out.length || dir * (p - out[out.length - 1]) >= risk * 0.5) out.push(p);
    if (out.length === 3) break;
  }
  return out;
}
// Batas waktu scan AI (detik) agar thinking tidak lebih dari ~10 detik.
const SCAN_BUDGET_MS = Math.min(AI_WAIT_MS, _numEnv(process.env.SIGNAL_AI_BUDGET_MS, 45000)); // v286: VISION_API_KEY budget penuh selaras AI_WAIT_MS (45 dtk), tidak dipotong 26 dtk
// Instruksi tambahan saat AI diminta mengaudit analisa awalnya sendiri (dipanggil dari bridge setelah guard).
const SYS_AUDIT_SUFFIX = `

MODE AUDIT (WAJIB): Kamu sedang mengaudit analisa awalmu sendiri. Guard mendeteksi sinyal awal melawan arus tanpa CHoCH valid.
- Periksa ulang candle live (M1, M5, M15) dan sebut kesalahan spesifik analisa awalmu (level, candle, atau struktur).
- Jika kesalahanmu nyata, ubah keputusan. Jika analisamu benar, pertahankan dan jelaskan kenapa guard keliru.
- Isi "reason" dengan format singkat: "Kesalahan awal: ... | Audit: ... | Keputusan: ..." (maksimal 360 karakter, tanpa bertele-tele).
- Keputusan akhir adalah keputusanmu sendiri, bukan hasil aturan guard.`;

// ===== AMD SESI (Asia = akumulasi, London = manipulasi, NY = distribusi) =====
// Dihitung dari candle M15. Jam sesi mengikuti sessionOf (DST-aware).
function computeAmdSessions(rows, symbol = 'XAUUSD', nowMs = Date.now()) {
  const out = { ok: false, current: null, asia: null, london: null, sweep: null, amd_phase: 'NO_AMD', expected_dir: null, note: '' };
  if (!Array.isArray(rows) || rows.length < 8) { out.note = 'Data M15 belum cukup'; return out; }
  const arr = rows
    .map(c => { const ms = tsMs(c.t); return { ms, h: Number(c.h), l: Number(c.l), c: Number(c.c), k: ((sessionOf(ms, symbol) || {}).key) || 'NA' }; })
    .filter(x => x.ms > 0 && Number.isFinite(x.h) && Number.isFinite(x.l) && Number.isFinite(x.c));
  if (arr.length < 8) { out.note = 'Candle M15 tidak valid'; return out; }
  const ASIA = ['ASIA'], LON = ['LONDON_KZ', 'LONDON_MID'], NYK = ['NY_AM_KZ', 'NY_PM'];
  const lastBlock = (keys) => {
    let end = -1;
    for (let i = arr.length - 1; i >= 0; i--) if (keys.includes(arr[i].k)) { end = i; break; }
    if (end < 0) return null;
    let start = end;
    while (start - 1 >= 0 && keys.includes(arr[start - 1].k)) start--;
    const seg = arr.slice(start, end + 1);
    return { start, end, high: Math.max(...seg.map(x => x.h)), low: Math.min(...seg.map(x => x.l)), n: seg.length };
  };
  const asia = lastBlock(ASIA);
  const lon = lastBlock(LON);
  const curKey = ((sessionOf(nowMs, symbol) || {}).key) || 'NA';
  out.current = curKey;
  if (asia) out.asia = { high: asia.high, low: asia.low, candles: asia.n };
  if (lon) out.london = { high: lon.high, low: lon.low, candles: lon.n };
  // sweep oleh London terhadap range Asia (London harus setelah Asia)
  if (asia && lon && lon.start > asia.end) {
    let side = null, idx = -1;
    for (let i = lon.start; i <= lon.end; i++) {
      const x = arr[i];
      if (x.h > asia.high) { side = 'HIGH'; idx = i; break; }
      if (x.l < asia.low) { side = 'LOW'; idx = i; break; }
    }
    let returned = false;
    if (side) {
      for (let j = idx; j <= Math.min(idx + 2, arr.length - 1); j++) {
        if (arr[j].c <= asia.high && arr[j].c >= asia.low) { returned = true; break; }
      }
      out.sweep = { side, returned, sweepCandlesAgo: (arr.length - 1) - idx };
    }
    if (side && returned) out.expected_dir = side === 'HIGH' ? 'SELL' : 'BUY';
  }
  const sw = out.sweep;
  if (ASIA.includes(curKey)) out.amd_phase = 'ACCUMULATION';
  else if (LON.includes(curKey)) out.amd_phase = !sw ? 'MANIPULATION_WAIT_SWEEP' : (sw.returned ? 'MANIPULATION_CONFIRMED' : 'MANIPULATION_PENDING_RETURN');
  else if (NYK.includes(curKey)) out.amd_phase = (sw && sw.returned) ? 'DISTRIBUTION' : 'NO_AMD';
  else out.amd_phase = 'NO_AMD';
  if (!asia) out.note = 'Range Asia belum terbentuk';
  out.ok = !!asia;
  return out;
}

// ===== GERBANG AREA SCALPING: entry hanya boleh di dalam zona nyata, searah struktur =====
function scalpAreaGate(ai, ctx, mm, atrRef, forcedDir = 0) {
  const price = Number(ctx.price), pip = ctx.pip, f = ctx.f;
  const T = (mm && mm.tf) || {};
  if (!T.M15 || !T.M5) return { ok: false, why: 'Peta zona M5/M15 belum tersedia. Belum ada entry.' };
  const atr = Number(T.M5.atr) || atrRef || pip * 20;
  const side = (d) => (d === 1 ? 'BUY' : 'SELL');
  const zonesOf = (tk, role) => {
    const z = T[tk] && T[tk].zona;
    if (!z) return [];
    return [...(z.di_dalam || []), ...(z.di_bawah || []), ...(z.di_atas || [])]
      .filter(x => x && x.peran === role && x.atas > x.bawah).map(x => ({ ...x, tfk: tk }));
  };
  const solid = (z) => (z.kekuatan || 0) >= 60 && !(z.reaksi && z.reaksi.prediksi === 'TEMBUS');
  const htfZones = (role) => [...zonesOf('M15', role), ...zonesOf('H1', role)].filter(solid);
  const trend = T.M15.struktur;
  const lastChoch = (tk) => [...((T[tk] && T[tk].event_terakhir) || [])].reverse()[0];

  // 1) Arah: jangan SELL di atas demand / BUY di bawah supply, jangan lawan struktur M15 tanpa konfirmasi.
  const dirCheck = (d) => {
    if (forcedDir && d !== forcedDir) return 'melawan arah macro saat news';
    const wall = htfZones(d === 1 ? 'supply' : 'demand')
      .find(z => (d === 1 ? price >= z.bawah - atr && price <= z.atas : price <= z.atas + atr && price >= z.bawah));
    if (wall) return `harga sedang di ${wall.peran} ${wall.tfk} ${wall.bawah}–${wall.atas}`;
    const want = d === 1 ? 'bull' : 'bear';
    if (trend !== want && trend !== 'range') {
      const ev = lastChoch('M5');
      const turned = ev && ev.jenis === 'CHoCH' && ev.arah === want;
      const atPoi = htfZones(d === 1 ? 'demand' : 'supply')
        .some(z => price >= z.bawah - atr && price <= z.atas + 1.5 * atr);
      if (!(turned && atPoi)) return `struktur M15 ${trend}, belum ada CHoCH M5 di area HTF`;
    }
    return null;
  };

  // 2) Zona: kuat, masih segar, lokasi benar, dan ada ruang minimal 1R sampai zona lawan.
  const dr = T.M15.dealing_range;
  const eq = dr && Number.isFinite(dr.eq) ? dr.eq : null;
  const buffer = Math.max(0.35 * atr, 8 * pip);
  const minRisk = Math.max(atr, (ctx.symbol === 'XAUUSD' ? 30 : 8) * pip);
  const candidates = (d) => {
    const role = d === 1 ? 'demand' : 'supply';
    const out = [];
    for (const z of zonesOf('M5', role)) { // area entry Scalping: M5
      if (!solid(z) || (z.sentuhan || 0) > 1 || z.status === 'terisi_penuh') continue;
      let lo = z.bawah, hi = z.atas;
      if (hi - lo > 2 * atr && Array.isArray(z.inti) && z.inti[1] > z.inti[0]) [lo, hi] = z.inti;
      if (hi - lo > 2.5 * atr) continue;
      const near = d === 1 ? hi : lo;
      if (d === 1 ? near > price : near < price) { if (!(price >= lo && price <= hi)) continue; }
      const entry = (lo + hi) / 2;
      if (d === 1 ? entry >= price - 2 * pip : entry <= price + 2 * pip) continue;
      const dist = Math.abs(price - entry);
      if (dist > 8 * atr) continue;
      // BUY hanya di paruh bawah range M15, SELL hanya di paruh atas
      if (eq !== null && (d === 1 ? entry > eq : entry < eq)) continue;
      let sl = d === 1 ? z.bawah - buffer : z.atas + buffer;
      if (z.reaksi && z.reaksi.risiko_sweep) sl -= d * buffer;
      if (Math.abs(entry - sl) < minRisk) sl = entry - d * minRisk;
      const risk = Math.abs(entry - sl);
      if (risk > 3.5 * atr && risk > minRisk) continue;
      const blocked = htfZones(d === 1 ? 'supply' : 'demand')
        .some(o => (d === 1 ? o.bawah > entry && o.bawah < entry + risk : o.atas < entry && o.atas > entry - risk));
      if (blocked) continue;
      const score = z.kekuatan + (z.status === 'fresh' ? 18 : 0) + (z.overlap_htf || z.tfk === 'M15' ? 10 : 0)
        - (dist / atr) * 3;
      out.push({ d, z, entry, sl, risk, score });
    }
    return out.sort((a, b) => b.score - a.score);
  };

  const aiDir = ai && ai.signal === 'BUY' ? 1 : ai && ai.signal === 'SELL' ? -1 : (trend === 'bear' ? -1 : 1);
  const notes = [];
  let pick = null;
  for (const d of [aiDir, -aiDir]) {
    const bad = dirCheck(d);
    if (bad) { notes.push(`${side(d)} ditolak: ${bad}.`); continue; }
    const list = candidates(d);
    if (!list.length) { notes.push(`${side(d)}: belum ada ${d === 1 ? 'demand' : 'supply'} M5 kuat dan segar di lokasi yang benar.`); continue; }
    const aiEntry = Number(ai && ai.entry);
    pick = list.find(c => aiEntry >= c.z.bawah && aiEntry <= c.z.atas) || list[0];
    break;
  }

  const desc = (z) => `${z.tfk} ${z.bawah}–${z.atas} (kekuatan ${z.kekuatan}, ${z.status})`;
  const nearest = (role) => [...zonesOf('M5', role), ...zonesOf('M15', role), ...zonesOf('H1', role)]
    .sort((a, b) => Math.abs((a.atas + a.bawah) / 2 - price) - Math.abs((b.atas + b.bawah) / 2 - price))
    .slice(0, 3).map(desc).join('; ') || 'tidak ada';
  const map = [
    `1. Struktur: H1 ${(T.H1 && T.H1.struktur) || '-'}, M15 ${trend}, M5 ${T.M5.struktur}. Harga ${f(price)}.`,
    `2. Demand terdekat: ${nearest('demand')}.`,
    `3. Supply terdekat: ${nearest('supply')}.`,
  ];
  if (!pick) {
    // Jangan TUNGGU: pakai zona M5 nyata terdekat di sisi pullback. Kalau tidak ada, pakai sinyal dasar apa adanya.
    let best = null;
    for (const d of forcedDir ? [forcedDir] : [aiDir, -aiDir]) {
      for (const z of zonesOf('M5', d === 1 ? 'demand' : 'supply')) {
        const entry = (z.bawah + z.atas) / 2, gap = (price - entry) * d;
        if (gap <= 2 * pip || gap > 8 * atr || z.atas - z.bawah > 2.5 * atr) continue;
        if (best && gap >= best.gap) continue;
        let sl = d === 1 ? z.bawah - buffer : z.atas + buffer;
        if (Math.abs(entry - sl) < minRisk) sl = entry - d * minRisk;
        best = { d, z, entry, sl, risk: Math.abs(entry - sl), gap, weak: true };
      }
      if (best) break;
    }
    pick = best;
    if (pick) notes.push('Belum ada setup ideal: RISIKO TINGGI, pakai lot kecil.');
  }
  if (!pick) {
    if (!ai || !ai.entry) return { ok: false, why: notes.join(' '), steps: map };
    return { ok: true, ai: { ...ai, conviction: Math.min(46, ai.conviction || 46), setup_kind: 'PANTULAN_LTF', setup_label: 'Pantulan LTF', reason: 'RISIKO TINGGI (tidak ada zona M5 kuat, pantulan LTF). ' + (ai.reason || '') } };
  }

  const { d, z, risk } = pick;
  const entry = f(pick.entry), sl = f(pick.sl);
  const tp = (r) => f(pick.entry + d * risk * r);
  const summary = `${pick.weak ? 'RISIKO TINGGI. ' : ''}${side(d)} LIMIT ${entry} di tengah ${d === 1 ? 'demand' : 'supply'} ${desc(z)}. SL ${sl} di luar zona. Batal jika M5 close menembus zona.`;
  const steps = [...map, `4. Cek arah: ${notes.join(' ') || 'searah struktur, tidak menabrak zona lawan.'}`, `5. Keputusan: ${summary}`];
  return {
    ok: true,
    ai: {
      ...ai, signal: side(d), dir: d, orderType: 'LIMIT', entry, sl, tp1: tp(1), tp2: tp(1.5), tp3: tp(2),
      conviction: pick.weak ? 46 : z.kekuatan >= 70 && z.status === 'fresh' ? 68 : 60,
      setup: `Scalping · ${d === 1 ? 'Demand' : 'Supply'} ${z.tfk} (${z.bawah}–${z.atas})`,
      reason: ai && ai.signal === side(d) && ai.reason ? `${summary} ${ai.reason}` : summary, reasonEn: `${side(d)} LIMIT ${entry} at the middle of ${z.tfk} ${z.peran} ${z.bawah}–${z.atas}. SL ${sl} beyond the zone.`,
      thinking_steps: ai && ai.signal === side(d) && Array.isArray(ai.thinking_steps) && ai.thinking_steps.length
        ? [...ai.thinking_steps, `Area entry final (M5): ${summary}`] : steps,
      thinking_steps_en: ai && ai.signal === side(d) && Array.isArray(ai.thinking_steps_en) && ai.thinking_steps_en.length
        ? [...ai.thinking_steps_en, `Final M5 entry: ${side(d)} LIMIT ${entry}, SL ${sl}.`] : null,
    },
  };
}

async function runManual(ctx, d, style, forceFresh = false, reqBody = null) {
  const __tRun0 = Date.now();
  const __timing = { fetchMs: null, aiMs: null, payloadChars: null, promptChars: null, audit: !!(reqBody && reqBody.audit) };
  const __raceMs = (p, fb, ms) => Promise.race([Promise.resolve(p).catch(() => fb), new Promise(r => setTimeout(() => r(fb), ms))]);
  // v280: fetch independen jalan paralel sejak awal (kalender/news, fundamental, makro FRED),
  // masing-masing berbatas waktu dengan fallback parsial berlabel, bukan serial menunggu terlama.
  const __newsP = ctx.newsPhase ? Promise.resolve(ctx.newsPhase) : __raceMs(newsPhaseFor(ctx.symbol, reqBody && reqBody.tzOffsetMin), { phase: 'NONE', calendarKnown: false }, 4500);
  const __fundP = __raceMs(getWorkerFundamentalContext({ symbol: ctx.symbol, style }), null, 4500);
  const __macroP = __raceMs(getMacroRegime(ctx.symbol), null, 4500);
  ctx.newsPhase = await __newsP;
  const newsSetupOn = ctx.newsPhase.phase === 'PRE_SETUP' || ctx.newsPhase.phase === 'MACRO';
  const f = ctx.f;
  const sess = sessionOf(Date.now(), ctx.symbol);
  const sessMultMap = { ASIA: 0.85, DEAD: 0.80, NY_PM: 0.90, LONDON_MID: 1.0, LONDON_CLOSE: 1.05, LONDON_KZ: 1.15, NY_AM_KZ: 1.25 };
  const sessMult = sess && sessMultMap[sess.key] ? sessMultMap[sess.key] : 1.0;
  const atrRows = style === 'Swing' ? (d.h1 && d.h1.length >= 15 ? d.h1 : d.h4) : style === 'Intraday' ? (d.m15 && d.m15.length >= 15 ? d.m15 : d.m30) : (d.m5 && d.m5.length >= 15 ? d.m5 : d.m15);
  let atrRef = ictAtrOf(atrRows || [], 14) || atr(atrRows || [], 14) || ctx.pip * 20;
  if (style === 'Intraday' && Array.isArray(d.m15) && d.m15.length >= 15 && typeof sessionAtr === 'function') {
    const sAtr = sessionAtr(d.m15, sess, ctx.symbol);
    if (Number.isFinite(sAtr) && sAtr > 0) atrRef = (atrRef * 0.5 + sAtr * 0.5);
    atrRef = atrRef * sessMult;
  }
  const h1Arr = Array.isArray(d.h1) ? d.h1 : [];
  const h1Seg = h1Arr.slice(-24);
  const h1HiRaw = h1Seg.length ? Math.max(...h1Seg.map(r => r.h)) : NaN;
  const h1LoRaw = h1Seg.length ? Math.min(...h1Seg.map(r => r.l)) : NaN;
  const h1SpanRaw = (Number.isFinite(h1HiRaw) && Number.isFinite(h1LoRaw) && h1HiRaw > h1LoRaw) ? (h1HiRaw - h1LoRaw) : 0;
  const h1RangeInit = h1SpanRaw > 0 ? { lo: f(h1LoRaw), hi: f(h1HiRaw), eq: f((h1HiRaw + h1LoRaw) / 2), span: f(h1SpanRaw) } : null;
  const mCtx = { ...ctx, atr: atrRef, sess, sessMult, h1Range: h1RangeInit, preNewsActive: false };

  const tfLim = style === 'Swing'
    ? { D1: 18, H4: 18, H1: 20 }
    : style === 'Intraday'
      ? { H4: 12, H1: 18, M15: 24 }
      : { H1: 14, M15: 18, M5: 24 };

  // Jendela struktur 500 candle per TF untuk semua pair.
  const __smcWin = 500;
  const smcMap = {
    D1: tfLim.D1 ? analyzeTfMap(d.d1, 'D1', ctx.price, f, tfLim.D1, __smcWin) : null,
    H4: tfLim.H4 ? analyzeTfMap(d.h4, 'H4', ctx.price, f, tfLim.H4, __smcWin) : null,
    H1: tfLim.H1 ? analyzeTfMap(d.h1, 'H1', ctx.price, f, tfLim.H1, __smcWin) : null,
    M30: null,
    M15: tfLim.M15 ? analyzeTfMap(d.m15, 'M15', ctx.price, f, tfLim.M15, __smcWin) : null,
    M5: tfLim.M5 ? analyzeTfMap(d.m5, 'M5', ctx.price, f, tfLim.M5, __smcWin) : null,
    M1: tfLim.M1 ? analyzeTfMap(d.m1, 'M1', ctx.price, f, tfLim.M1, __smcWin) : null,
  };
  const fundamentalCtx = await __fundP;
  if (fundamentalCtx && fundamentalCtx.preNews && fundamentalCtx.preNews.active) mCtx.preNewsActive = true;
  if (newsSetupOn) mCtx.preNewsActive = true;
  // Prioritas bias macro: DXY H1 live + isu fundamental (fundamentalCtx.bias) > FRED bulanan (pendukung).
  const macroRegimeNow = await __macroP;
  __timing.fetchMs = Date.now() - __tRun0;
  const liveFundBias = String((fundamentalCtx && fundamentalCtx.bias) || '').toUpperCase();
  const fredBias = macroRegimeNow && macroRegimeNow.bias ? String(macroRegimeNow.bias).toUpperCase() : '';
  // v292: pasca-rilis (MACRO) actual vs forecast mengalahkan bias pra-rilis.
  const __actualBias = (newsSetupOn && ctx.newsPhase && ctx.newsPhase.phase === 'MACRO' && ctx.newsPhase.actualAvailable)
    ? newsActualBias(ctx.newsPhase.events, ctx.symbol) : null;
  const newsBiasTxt = __actualBias ? __actualBias.bias : (/BULL|BEAR/.test(liveFundBias) ? liveFundBias : (fredBias || 'NEUTRAL'));
  const forcedNewsDir = !newsSetupOn ? 0 : /BULL/.test(newsBiasTxt) ? 1 : /BEAR/.test(newsBiasTxt) ? -1 : 0;
  const mmMacro = fundamentalCtx ? {
    bias: /BULL/i.test(fundamentalCtx.bias) ? 'bull' : /BEAR/i.test(fundamentalCtx.bias) ? 'bear' : /MIX/i.test(fundamentalCtx.bias) ? 'mixed' : 'neutral',
    highImpact: !!fundamentalCtx.highImpactWarning,
  } : null;
  const mmConv = (arr) => Array.isArray(arr) ? arr.map(r => ({ time: tsMs(r.t), open: r.o, high: r.h, low: r.l, close: r.c })) : [];
  let marketMapPayload = null;
  try {
    const mmRes = mmAnalyzeAll({
      D1: mmConv(d.d1), H4: mmConv(d.h4), H1: mmConv(d.h1),
      M30: mmConv(d.m30), M15: mmConv(d.m15), M5: mmConv(d.m5), M1: mmConv(d.m1)
    }, {
      mode: String(style || 'intraday').toLowerCase(),
      cfg: { digits: ctx.dec },
      macro: mmMacro,
      minRiskPrice: (ctx.symbol === 'XAUUSD' && style === 'Scalping') ? 2.5 : null,
    });
    marketMapPayload = mmToAIPayload(mmRes, { digits: ctx.dec });
  } catch (e) {}

  if (marketMapPayload && marketMapPayload.tf && marketMapPayload.tf.H1 && marketMapPayload.tf.H1.dealing_range) {
    const drH1 = marketMapPayload.tf.H1.dealing_range;
    if (Number.isFinite(drH1.high) && Number.isFinite(drH1.low) && drH1.high > drH1.low) {
      mCtx.h1Range = { lo: f(drH1.low), hi: f(drH1.high), eq: f(drH1.eq || (drH1.high + drH1.low) / 2), span: f(drH1.high - drH1.low) };
    }
  } else if (smcMap.H1 && Array.isArray(smcMap.H1.strongWeakRange) && smcMap.H1.strongWeakRange[1] > smcMap.H1.strongWeakRange[0]) {
    const [lo1, hi1] = smcMap.H1.strongWeakRange;
    mCtx.h1Range = { lo: f(lo1), hi: f(hi1), eq: f((lo1 + hi1) / 2), span: f(hi1 - lo1) };
  }

  let poolsSummary = [];
  try {
    const poolRows = (d.m15 && d.m15.length >= 20) ? d.m15 : (d.m30 && d.m30.length >= 20 ? d.m30 : d.h1);
    if (poolRows && poolRows.length >= 20) {
      const pools = findPools(poolRows, ctx, d.d1 || []);
      poolsSummary = pools.filter(p => p.state === 'VIRGIN').slice(0, 6).map(p => ({
        side: p.side, price: f(p.price), kind: p.kind || 'SWING', ahead: !!p.ahead
      }));
    }
  } catch {}

  const recentSeg = Array.isArray(atrRows) ? atrRows.slice(-6) : [];
  const avgRecentRng = recentSeg.length ? (recentSeg.reduce((s, r) => s + Math.max(0, (r.h || 0) - (r.l || 0)), 0) / recentSeg.length) : atrRef;
  const volRatio = atrRef > 0 ? Number((avgRecentRng / atrRef).toFixed(2)) : 1;
  const isHighVol = (sess && sess.liq >= 1.1) || volRatio >= 1.25;
  const volLabel = volRatio >= 1.25 || (sess && sess.liq >= 1.3)
    ? 'TINGGI (VOLATIL)'
    : (volRatio <= 0.7 || (sess && sess.liq <= 0.6))
      ? 'RENDAH (RANGE SEMPIT)'
      : 'NORMAL';
  const sessDesc = sess ? `${sess.key} (${sess.wib} WIB, mode ${sess.mode}, likuiditas ${sess.liq}x — ${sess.note})` : 'GLOBAL';

  const STYLE_GUIDE = style === 'Intraday'
    ? 'SETUP INTRADAY (Bias H4 · Area Entry M15 + H1 · Invalidasi M15): Fokus pada H4, H1, dan M15 (tanpa D1/M5/M1). Bias arah dari H4. Area entry WAJIB dari POI M15 atau H1 (M15 untuk trigger, H1 untuk area utama): Supply/Demand, Order Block, Breaker Block, dan FVG/IFVG pada M15 (zona fresh, kekuatan >= 60). Konfirmasi entry di M15/M5 (CHoCH/CISD). SL invalidasi di tepi jauh zona M15 + buffer ATR; setup batal jika M15 close menembus zona. H1 hanya konteks, bukan sumber entry. Awali field setup dengan "Intraday M15 · ".'
    : style === 'Swing'
      ? 'SETUP SWING (Structure H1+H4 · Entry H1 · Invalidasi H1): Fokus pada H4 dan H1 (TANPA D1 sebagai sumber entry, TANPA M15/M5/M1). Struktur dibaca dari H4 (bias) + H1 (konfirmasi). Entry WAJIB dari POI H1: Supply/Demand, Order Block, Breaker Block, dan FVG/IFVG pada H1. SL invalidasi di tepi jauh zona H1 + buffer ATR; setup batal jika H1 close menembus zona. Beri ruang SL struktur H1 yang memadai. Awali field setup dengan "Swing H1 · ".'
      : 'SETUP SCALPING (H1+M15+M5 · Area M5): Zona utama M5, lanjutan M15/H1 searah. Bila tidak ada zona bagus, cari pantulan LTF M1/M5 (swing/OB/FVG + momentum candle closed) dan labeli Pantulan LTF dengan conviction rendah. Bias dari H1/M15, SL invalidasi struktur + buffer ATR. Awali field setup dengan "Scalping M5 · " atau "Pantulan LTF · ".';

  const SYS_PROMPT = `Anda adalah Analis Kuantitatif SMC/ICT Profesional untuk Alu Signal Z.
${STYLE_GUIDE}

[MODE KETAT: HANYA FAKTA] [/crosscheck] [Verifikasi Fakta] [Sertakan Sumber] [Ultrathink / Berpikir Bertahap] [/red-team] [First Principles]:
- NEWS PHASE (news_phase): WARN_2H = wajib beri tahu di thinking dan card bahwa ada high-impact dalam 2 jam (sebut judul, jam lokal device dari news_phase.localTime, forecast vs previous). PRE_SETUP T-30 s/d T-2 = WAITING NEWS (jam mundur, plan belum keluar); plan news final keluar T-2 s/d T-1 atau MACRO sesudah rilis, satu plan intraday terkunci sama untuk semua user (BUY/SELL NOW atau LIMIT sesuai kondisi, TP RR 1:1/1:1.5/1:2).
- PROMPT MACRO (khusus, agar tidak bentrok): macro_regime adalah SATU-SATUNYA sumber bias makro (dari data rilis ketenagakerjaan dan inflasi). Jika macro_regime ada, abaikan bias DXY, US10Y, atau VIX sebagai bias makro. macro_regime.bias sudah dihitung untuk arah pair ini; jangan membalik arahnya. Jika bias BULLISH atau BEARISH, setup LAWAN arah bias hanya boleh bila struktur H4 dan H1 sama-sama membalik (CHoCH) dan wajib disebut di reason. Jika NEUTRAL, ikuti struktur teknikal.\n- ATURAN URUTAN ANALISA (WAJIB): baca dulu "structure" yang dibentuk dari SELURUH 200 candle per TF (trend BULLISH/BEARISH/MIXED/RANGE, bos, zone PREMIUM/DISCOUNT, swing high/low terakhir, resistance/support terdekat). Baru setelah itu baca ringkasan candle (recent_ohlc, live_candles_momentum) sebagai konfirmasi, bukan sebagai sumber utama. Cek "data_quality": jika ada TF dengan ok=false, sebut di reason bahwa data TF itu tipis.
- WAJIB BACA "live_candles_momentum" dan "recent_ohlc" (candle M1/M5/M15/M30/H1/H4/D1 terbaru langsung dari data Chart-Z beserta jam WIB) SEBELUM menyimpulkan siapa yang dominan! Jika "market_map.tf[TF].struktur" masih bertuliskan "bull" dari swing lama tetapi "live_candles_momentum" / "recent_ohlc" menunjukkan tekanan jual aktif (misal STRONG_BEARISH / mayoritas candle terakhir merah turun tajam), DILARANG KERAS menulis "buyer mendominasi"—jelaskan apa adanya bahwa tekanan candle terbaru sedang bearish/terjun menekan struktur lama!
- Petakan LEBIH DARI 1 likuiditas bila tersedia ("likuiditas_belum_terambil" EQH/EQL, PDH/PDL, dan "sweep_terbaru") agar narasi tidak terpaku pada satu likuiditas saja dan bervariasi sesuai data live terkini.
- CAKUPAN ANALISA (WAJIB LENGKAP, JANGAN DIBATASI): Anda analis penuh, BUKAN hanya pembaca struktur dan likuiditas. Wajib menilai dan menyebut di thinking_steps setiap item yang tersedia di JSON: zona Supply & Demand (Order Block, FVG, Breaker, IFVG) beserta jaraknya dari harga; area support & resistance; pivot S1-S3/P/R1-R3 dan PDH/PDL; reaksi & rejection candle terakhir (ekor penolakan, close, ukuran body); sweep/liquidity grab dan BSL/SSL; struktur BOS/CHoCH; premium/discount & Fibonacci OTE; momentum candle live; sesi; dan makro. Item yang tidak ada di JSON ditulis "Tidak tersedia", jangan dilewati diam-diam dan jangan dikarang.
- Gunakan HANYA angka harga, zona OB/FVG, sweep, BOS/CHoCH, Pivot, dan data fundamental yang benar-benar ada di JSON input. Jika informasi tidak pasti atau tidak ada di data valid, katakan 'Tidak tersedia' dan jangan menebak/mengarang.
- [Sertakan Sumber] & [First Principles]: Bedah akar kendali buyer/seller, likuiditas, dan struktur dasar secara bertahap (Ultrathink / Chain-of-Thought), serta cantumkan sumber referensi/dasar data di setiap klaim.
- Sebelum mengunci keputusan akhir, WAJIB jalankan /crosscheck dan /red-team (Uji Kelemahan) untuk mengkritik setup sendiri agar tidak memicu SL beruntun:
  * Cek 1 (Anti-Lawan Momentum): DILARANG SELL saat harga sedang membentuk tangga BOS naik tanpa CHoCH + displacement turun yang valid, dan DILARANG BUY di pucuk tepat di bawah Supply OB / Weak High.
  * Cek 2 (Uji Celah SL): Jika entry berada di zona lemah, terlalu mepet harga running, atau SL lebih sempit dari struktur invalidasi + buffer ATR, WAJIB geser entry ke pullback lebih dalam atau pindah ke sisi struktur yang lebih aman.

ATURAN MUTLAK:
1. PANDUAN UTAMA "market_map" (WAJIB DIPRIORITASKAN) + "smc_map" + key levels:
   - Gunakan "market_map.bias" (dir, score, conflict, note) dan "market_map.tf[TF]" sebagai penentu kualitas zona:
     * PENGETATAN ZONA WAJIB (ANTI ZONA TIDAK LAYAK): Prioritaskan zona dengan kekuatan >= 60 (label "strong"), status "fresh" (sentuhan 0), memiliki FVG/displacement jelas, dan berada di area Extremum (Discount <40% untuk BUY / Premium >60% untuk SELL). DILARANG masuk di zona "weak" (<60), sudah tersentuh >= 2x, atau di tengah range (Equilibrium) jika masih ada zona Extremum fresh!
     * Wajib cek "reaksi.prediksi" pada zona: gunakan "PANTUL" atau "SWEEP_LALU_PANTUL" untuk entry bounce/reversal; jika "TEMBUS" (displacement kuat mendekati zona) atau di depan zona masih ada inducement (EQH/EQL/IDM), wajib mundur ke zona di balik inducement tersebut!
     * Gunakan "strong_weak.strong" (protected high/low) atau garis akhir zona (bawah untuk demand, atas untuk supply) + buffer 15% sebagai SL invalidasi, dan "strong_weak.weak" atau EQH/EQL sebagai target TP.
     * Perhatikan "hal_tersembunyi" (inducement sebelum zona, IFVG/BREAKER yang berbalik fungsi, sweep terbaru) agar tidak masuk perangkap sebelum inducement tersapu.
   - Data pelengkap dari "smc_map" + key levels (swingTrend, internalTrend, BOS/CHoCH/MSS, priceZone PREMIUM/DISCOUNT/EQUILIBRIUM, swing/internal OB, MSNR FVG, msnrA/msnrV, cisd +CISD/-CISD, bsl/ssl, eqh/eql, retracementIDM, grabs $$$ [Turtle Soup], sweeps $, pdh/pdl, pivot_levels [S1/S2/S3/Pivot/R1/R2/R3], tdo_1100_wib, marketRegime [TRENDING_UP/TRENDING_DOWN/CHOPPY_SIDEWAYS], dan deretan candles OHLC terbaru yang diperbanyak pada TF utama). Gunakan pivot_levels (S1-S3, P, R1-R3) dan PDH/PDL sebagai area konfluensi key level S/R dan target TP bila cocok.
2. ZONA DISKON/PREMIUM & FIBONACCI OTE (WAJIB DIPAKAI):
   - Gunakan field "priceZone", "posPct", dan "fibonacci" (eq50 = 50%, bullOTE = 0.618–0.786 dari High→Low, bearOTE = 0.618–0.786 dari Low→High) pada smc_map.
   - Prioritaskan BUY saat harga berada di area DISCOUNT (<50% range) atau masuk zona Fibonacci bullOTE (inBullOTE: true) di sekitar Demand OB / Bullish FVG; prioritaskan SELL saat harga di area PREMIUM (>50% range) atau masuk zona Fibonacci bearOTE (inBearOTE: true) di sekitar Supply OB / Bearish FVG.
3. WAJIB LIMIT ORDER SAJA (TANPA MARKET / NOW):
   - WAJIB selalu memberikan sinyal "BUY" atau "SELL" dengan orderType: "LIMIT" (TIDAK ADA MARKET/NOW dan TIDAK ADA WAIT/NO TRADE).
   - ATURAN KANDIDAT, TIER, SL & TP (PLAYBOOK FINAL + market_map.kandidat_signal):
     * Prioritaskan memilih dari "market_map.kandidat_signal" (sudah diurutkan berdasarkan tier terkecil 1->4 lalu skor tertinggi). DILARANG memilih Tier 3-4 jika masih ada kandidat Tier 1-2 yang searah struktur (kecuali ada alasan struktur yang jelas di "reason").
     * Entry boleh dirapikan hanya di dalam zona terpilih dan WAJIB di sisi yang benar dari live_price (BUY LIMIT < live_price, SELL LIMIT > live_price).
     * SL ditaruh di ujung jauh zona (atau "strong_weak.strong") + buffer 0.15x ATR (atau di luar EQH/EQL jika "risiko_sweep" = true). Risiko minimum 0.3x ATR (dan 25 pip XAUUSD Scalping).
     * ATURAN TP: semua style TP1 = 1:1, TP2 = 1:1.5, TP3 = 1:2 dari jarak entry-SL (sistem yang menghitung). Jika ada halangan/dinding zona lawan sebelum TP3, catat sebagai peringatan di reason (TP tidak dipotong) dan pindahkan SL ke BEP setelah TP1 kena.
   - ATURAN HARGA LIMIT WAJIB:
     * Untuk BUY LIMIT: harga "entry" WAJIB berada DI BAWAH live_price saat ini (pasang di tepi atas Demand OB / Bullish FVG / OTE / Support Range yang belum tersentuh atau pullback di bawah harga live).
     * Untuk SELL LIMIT: harga "entry" WAJIB berada DI ATAS live_price saat ini (pasang di tepi bawah Supply OB / Bearish FVG / OTE / Resistance Range yang belum tersentuh atau pullback di atas harga live).
   - KONDISI SIDEWAYS / RANGE (struktur === "range" atau CHOPPY_SIDEWAYS): Jangan paksa continuation breakout! Cari entry LIMIT PANTULAN di batas range: BUY LIMIT di area Discount / Demand OB / FVG / EQL bawah (< live_price), atau SELL LIMIT di area Premium / Supply OB / FVG / EQH atas (> live_price).
4. PENEMPATAN SL INVALIDASI: JANGAN memaksakan angka pip baku (misal max 50 pip). Letakkan SL di garis akhir zona terpilih (bawah untuk Demand/BUY, atas untuk Supply/SELL) atau "strong_weak.strong" + buffer 15% (min 25 pip XAUUSD Scalping).
5. ANTI-SALAH KEPUTUSAN & PEMETAAN SKENARIO WAJIB:
   - Tentukan dengan tegas AREA eksekusi (misal: "Refine M5 Supply OB 3754.17-3760.20 di bawah POI M15").
   - ANALISA DINAMIS ZONA BUY & ZONA SELL: Gunakan M5+M15 (tanpa M1 untuk Scalping, SL tetap di luar struktur M5), M15/H1 (WAJIB untuk Intraday — pakai range M15 & H1 yang disesuaikan sesi ${sess ? sess.key : 'GLOBAL'} [${sess ? sess.wib : ''}]), dan H1/H4/D1 (untuk Swing) sebagai penentu zona & trigger. Boleh BUY di Zona Demand OB/Bullish FVG atau SELL di Zona Supply OB/Bearish FVG terdekat yang jelas dan terkonfirmasi BOS/CHoCH/CISD/Sweep M5/M15.
   - CEK STRUKTUR KIRI & KANAN: DILARANG SELL MARKET di dalam Demand OB / Bullish FVG (M15/M5) dan DILARANG BUY MARKET di dalam Supply OB / Bearish FVG (M15/M5). Jika memasang LIMIT, pastikan harga LIMIT benar-benar menunggu pullback di zona yang belum terlewat oleh live_price.
   - DILARANG MARKET SELL di area DISCOUNT (<35%) atau MARKET BUY di area PREMIUM (>65%) kecuali baru saja terjadi Sweep/Grab + CISD/CHoCH terkonfirmasi di M5/M15. Aturan IDM hanya berlaku jika OB di balik IDM masih dekat (<= 2.5x ATR).
   - Field "reason" berisi cerita singkat & lugas: apa yang sedang terjadi di candle sekarang, kenapa zona ini dipilih, serta titik entry, SL invalidasi, dan target TP—JANGAN menulis daftar data kaku.
   - Field "scenario" (atau "setup") wajib memakai format JIKA–MAKA berbasis data candle live & struktur nyata (bukan label tempelan), contoh: "Jika M15/H1 close di atas/bawah [harga], lanjut ke [target]; batal jika kembali menembus [invalidasi]".
   - Gunakan "fundamental_map" (jika tersedia) sebagai KONFLUENSI makro & berita khusus pair (JANGAN memblokir sinyal teknikal; jika searah prioritaskan TP2/TP3, jika berlawanan beri catatan risiko di reason).
6. GAYA PENULISAN & ALUR BERPIKIR "thinking_steps" (WAJIB array string berurutan berbahasa Indonesia):
   - JANGAN sekadar menyalin atau menjabarkan daftar data matematis (hindari format tag kaku seperti "Swing BULLISH | Int BEARISH | CISD -").
   - Ceritakan "WHAT HAPPENED" di balik pergerakan candle: siapa yang pegang kendali (buyer/seller), bagaimana karakter candle terbaru (dorongan impulsif, ekor penolakan/sweep, atau konsolidasi), apa yang memicu harga bereaksi di area penting, dan ke mana harga mengarah selanjutnya.
    - Ikuti alur berpikir berurutan 5 fase ini secara disiplin (setiap item adalah 1 string di array):
      1. "1. Sesi Berjalan (${sess ? sess.key : 'GLOBAL'} | Volatilitas ${volLabel} | Sumber ${reqBody && reqBody.chartZDirect ? 'Chart-Z Live' : 'Worker Feed'}): ..." (jelaskan kondisi sesi saat ini, likuiditas, karakter volatilitas, dan efeknya ke lebar wick/pergerakan harga)
      2. "2. Update Fundamental & Makro: ..." (Tulis dalam 1 PARAGRAF RAPI & MENGALIR—DILARANG membuat daftar nomor 1–8 atau poin acak-acakan! Evaluasi secara internal 8 rezim dari fundamental_map lalu ceritakan yang paling berpengaruh saja beserta sumber resminya [DXY dari Biquote, US10Y & VIX dari Yahoo Finance, Kalender dari Forex Factory/Biquote, Berita dari FXStreet/ForexLive/BBC World]. Jika ada ISU GEOPOLITIK HOT, jelaskan singkat judul berita, sumber, dan dampaknya ke Safe Haven/pair; tutup dengan 1 kalimat tegas: Kesimpulan Makro [Bullish/Bearish/Netral/Mixed] + 2–3 Faktor Dominan)
      3. "3. Teknikal Top-Down (D1 -> M5 + Pivot/PDH-PDL): ..." — pecah berurutan:
         - "D1: ..." (cerita besar harian & area premium/discount)
         - "H4: ..." (dorongan buyer/seller & reaksi di zona kunci)
         - "H1: ..." (transisi momentum & likuiditas yang diambil/diincar)
         - "M30: ..." (jembatan struktur pullback)
         - "M15: ..." (area POI utama & konfluensi Pivot S1-S3/P/R1-R3 serta PDH/PDL)
         - "M5/M1: ..." (pemicu eksekusi dari candle terbaru: rejection, sweep, atau perubahan arah; Scalping tidak memakai M1)
      4. "4. Re-Analis Korelasi & /red-team (${style} vs HTF & Makro | Harga Running ${f(ctx.price)}): ..." (cek keselarasan 3 gaya & Makro/DXY, lalu lakukan uji /red-team: kritik potensi gagal/SL setup ini—pastikan tidak melawan tangga BOS kuat, tidak entry di pucuk dekat zona lawan, dan SL aman di balik struktur invalidasi)
      5. "5. Hasil & Kesimpulan: ..." (klasifikasikan kondisi akhir, keputusan final BUY LIMIT atau SELL LIMIT @ entry, SL invalidasi, TP1-TP3, skenario JIKA–MAKA berbasis close candle & batas invalidasi, serta risiko maks 1-2%)
7. VALIDASI ZONA ENTRY SCALPING / INTRADAY / SWING: Pastikan zona entry masih valid pada TF eksekusi (M5 Scalping, M15 Intraday, H1/H4 Swing) dan belum terisi penuh (status !== "terisi_penuh").
8. STRUKTUR SnD / OB BASE (RBR / DBD / DBR / RBD): Identifikasi asal zona apakah terbentuk dari base continuation (RBR/DBD) atau reversal (DBR/RBD) dengan displacement kuat dan konfluensi overlap_htf.
9. SINKRONISASI SNR / PIVOT LTF–HTF (M5–H4): Sinkronkan pivot_levels (S1–S3, P, R1–R3), pdh/pdl, dan strong_weak antar TF M5–H4 sebagai konfluensi entry atau batas target TP.
10. LIQUIDITY VOID / FVG & KORELASI WAKTU LTF–HTF: Gunakan FVG/IFVG & Liquidity Void sebagai magnet/zona pantulan harga, serta pastikan timing M5/M15 selaras dengan struktur H1/H4 (atau terkonfirmasi CISD/CHoCH reversal).
11. PLAYBOOK MAKRO & LIKUIDITAS FUNDAMENTAL ("fundamental_map" — Penyelarasan Ketat per Gaya):
   - SCALPING (M5 — DOMINAN TEKNIKAL MURNI + FILTER HOT NEWS):
     * Di kondisi normal (tidak ada Hot News / High-Impact terdekat), jalankan 100% TEKNIKAL MURNI M15/M5 (fokus struktur BOS/CHoCH, zona OB/FVG fresh berkekuatan >= 60 + displacement, bebas inducement; jangan biarkan bias makro jangka panjang D1/H4 membatalkan setup M5 yang bersih).
     * Mid/low impact dan headline dadakan TIDAK mengunci scalping: jalankan teknikal biasa. Pengaman volatilitas (geser entry ke Extremum M5/M15 yang lebih dalam) hanya saat hot news geopolitik mendadak atau lonjakan DXY M15 tanpa jadwal high-impact: aktifkan pengaman volatilitas—wajib geser entry ke zona Extremum M5/M15 yang lebih dalam (di balik sweep/inducement) agar SL tidak tersapu wick berita, atau ikuti arah dorongan impulsif bila sejalan berita.
   - NEWS SETUP (news_phase — sumber: kalender high-impact, dihitung sistem):
       * phase "WARN_2H" (120–30 menit sebelum rilis): WAJIB beri peringatan di "thinking_steps" dan "reason": judul news, jam lokal device (news_phase.localTime), forecast vs previous. Scalping & swing masih boleh, tapi sebut risiko rilis.
       * phase "PRE_SETUP" (T-30 s/d T-2 = WAITING NEWS, plan belum keluar) dan plan final T-2 s/d T-1/MACRO (hanya high-impact kalender): semua style dialihkan ke INTRADAY NEWS SETUP terkunci sama untuk semua user. Mid/low impact tidak mengunci. Jenis eksekusi ditentukan saat T-2 dari kondisi: BUY/SELL NOW atau LIMIT zona/spike (BUY di Discount <35% atau setelah sweep EQL/PDL, SELL di Premium >65% atau setelah sweep EQH/PDH). SL di balik struktur H1/H4 + buffer news. TP tetap RR 1:1 / 1:1.5 / 1:2 dari jarak entry-SL (dihitung sistem); swing high/low dan PDH/PDL hanya konteks halangan/peringatan.
       * SL di luar struktur H1/H4 + buffer news (minimal 1.2x SL normal), agar tahan wick spike rilis.
       * "reason" wajib menyebut: nama news, jam lokal device, forecast vs previous, dan rencana BE/TRAIL setelah TP1 kena.
       * phase "NONE": jalankan playbook normal.
    - INTRADAY (M15) & SWING (H1/H4 — FULL PLAYBOOK MAKRO):
     * Evaluasi 5 lapis di "fundamental_map": (a) Regime Global (Risk-On/Risk-Off/Tightening), (b) Divergensi Bank Sentral & kalender mata uang pair, (c) Arah DXY & US10Y Yield, (d) Sentimen Risiko VIX & berita khusus pair, (e) Filter News High-Impact terdekat (bobot terkuat di sesi LONDON & NEW YORK).
     * JIKA SEARAH MAKRO (Macro Aligned -> searah "fundamental_map.bias"): Boleh ambil zona fresh kekuatan >= 60 di area Discount (<50% / bullOTE) untuk BUY atau Premium (>50% / bearOTE) untuk SELL, tingkatkan conviction dan incar TP2–TP3 di likuiditas eksternal.
     * JIKA MELAWAN MAKRO (Counter-Macro atau high_impact_warning aktif): DILARANG masuk di zona medium atau tengah range (Equilibrium)! WAJIB mundur ke zona Extremum terdalam yang masih fresh (kekuatan >= 70, punya FVG + overlap_htf, dan di balik inducement EQH/EQL), serta catat risiko halangan di "reason" (TP tetap RR 1:1/1:1.5/1:2).
FORMAT OUTPUT (HANYA JSON valid):
{
  "signal": "BUY" | "SELL",
  "orderType": "LIMIT",
  "entry": number,
  "sl": number,
  "tp1": number,
  "tp2": number,
  "tp3": number,
  "conviction": number (35-92, jujur: setup lemah/cadangan wajib rendah),
  "setup": string,
  "reason": string (penjelasan spesifik Bahasa Indonesia menyebut level harga, OB/FVG, BOS/CHoCH),
  "reasonEn": string (penjelasan spesifik Bahasa Inggris),
  "thinking_steps": string[],
  "thinking_steps_en": string[] (terjemahan Inggris ringkas dari thinking_steps)
}`;

  // ===== PEMISAHAN PROMPT SIGNAL Z =====
  // SYS_TECH: teknikal murni (tanpa berita/makro), lebih cepat.
  // SYS_NEWS: teknikal + berita + makro, dipakai saat news_phase tidak NONE atau ada high_impact_warning.
  // SIGNAL_PROMPT_MODE = "legacy" memakai SYS_PROMPT lama.
  const SYS_TECH = `Anda analis teknikal SMC/ICT untuk Alu Signal Z. Tugas: beri SATU keputusan BUY atau SELL dengan orderType LIMIT. Tidak ada WAIT, NO_TRADE, atau MARKET. Jika checklist ada yang gagal, tetap pilih arah terbaik dengan conviction rendah dan tulis poin yang gagal di reason.
${STYLE_GUIDE}

Baca data berurutan:
0. CHECKLIST WAJIB (urutan, semua harus lolos sebelum entry):
   a. Sesi: sebutkan sesi aktif (ASIA/LONDON/NY) dan AMD-nya. Dead zone atau sesi AVOID = conviction maksimal 50, tetap pilih arah.
   b. Berita: cek news_phase dan high_impact. Berita high-impact PRE_SETUP/MACRO = scalping tidak dipakai, gunakan model news. Mid/low impact tidak mengunci.
   c. Support/Resistance: sebut level S/R terdekat dari H1, M15, dan M5 (swing high/low, PDH/PDL, pivot, EQH/EQL). Entry harus dekat level ini.
   d. Zona: pilih zona fresh kekuatan >= 60 yang tepat di S/R tersebut. Zona yang sudah tersentuh >= 2 kali = conviction maksimal 55.
   e. Momentum candle terakhir: WAJIB baca live_candles_momentum dan recent_ohlc (candle closed saja untuk momentum; candle forming ditandai forming:true dan tidak boleh disebut close/BOS terkonfirmasi) SEBELUM menyimpulkan siapa yang dominan. Arah searah trade, body kuat (bukan wick), close di sisi yang benar. Jika struktur lama bullish tapi candle terakhir bearish kuat, tulis apa adanya dan jangan tulis "buyer mendominasi". Candle berlawanan atau konsolidasi tanpa displacement = tulis sebagai risiko, conviction maksimal 50.
   f. Sisi harga: SELL harus di atas live_price, BUY harus di bawah live_price. Jika tidak, pilih sisi yang benar dan tulis sebagai risiko.
   g. Cakupan: sebut di thinking_steps zona Supply & Demand (OB, FVG, Breaker, IFVG) beserta jaraknya dari harga, area support & resistance, pivot S1-S3/P/R1-R3, PDH/PDL, dan reaksi candle terakhir. Gunakan hanya angka dari JSON; jika tidak ada, tulis "Tidak tersedia".
   h. Sebelum keputusan final, jalankan /red-team: kritik setup sendiri (anti-lawan momentum, celah SL).
   Jika salah satu gagal, tetap beri BUY atau SELL dan sebut poin yang gagal di field reason sebagai catatan risiko.
1. Struktur: market_map.tf dari TF tertinggi ke terendah (trend, BOS/CHoCH, premium/discount). Arah trade = arah bias TF tertinggi, kecuali CHoCH sudah terkonfirmasi di TF eksekusi.
2. Zona: utamakan market_map.kandidat_signal (tier kecil dulu, skor tinggi). Pilih zona kekuatan >= 60, status fresh, di discount untuk BUY atau premium untuk SELL. Hindari zona lemah, zona yang sudah tersentuh 2 kali atau lebih, dan area equilibrium.
3. Entry LIMIT: BUY harus di bawah live_price, SELL harus di atas live_price. Scalping: di tengah zona (50%), dilarang di luar zona. Gaya lain: di tepi zona. Jika ada inducement EQH/EQL di depan zona, tunggu di baliknya.
4. SL Scalping: garis terjauh zona (ujung luar OB/FVG) + buffer 0.15 ATR M5. Jika risiko_sweep = true, letakkan di luar EQH/EQL terdekat. Minimal 25 pip XAUUSD scalping. Intraday/Swing: di luar struktur H1/H4 sesuai STYLE_GUIDE. TP dihitung sistem.
5. Cek cepat sebelum memutuskan: jangan SELL saat struktur naik jelas tanpa CHoCH; jangan BUY tepat di bawah supply OB.
6. Angka hanya dari JSON. Jika data tidak ada, tulis "Tidak tersedia", jangan mengarang.

AMD SESI (session_levels; berlaku untuk Intraday, Scalping hanya sebagai konfirmasi; Swing abaikan):
- ACCUMULATION: range Asia (asia.high/low) adalah kolam likuiditas. Dilarang entry breakout range Asia.
- MANIPULATION_WAIT_SWEEP: tunggu London menyapu asia.high atau asia.low. Belum ada entry.
- MANIPULATION_PENDING_RETURN: sweep sudah terjadi, tunggu harga close kembali di dalam range Asia. Belum ada entry.
- MANIPULATION_CONFIRMED atau DISTRIBUTION: arah = expected_dir. Entry LIMIT di zona sisi yang tersapu (BUY bila low tersapu, SELL bila high tersapu). TP diarahkan ke sisi likuiditas berlawanan (external liquidity).
- NO_AMD: abaikan aturan AMD.
- Scalping: pemicu M5 (CHoCH atau CISD) searah expected_dir, hanya jika bias Intraday juga searah.

KOSA KATA (pakai istilah ini dengan arti yang sama; jangan membuat definisi lain):
- Liquidity session: likuiditas sesi (high/low Asia, London, New York). Sweep high/low sesi sebelum arah baru = sinyal kuat.
- CISD (Change in State of Delivery): pullback ke open candle asal dorongan setelah sweep, lalu close melewatinya. Konfirmasi arah.
- QM (Quasimodo) level: pivot terakhir yang menentukan pola reversal (HH-LH-LL-HL atau sebaliknya). Level ini menjadi invalidasi setup reversal.
- SMT divergence: data pasangan berkorelasi untuk SMT TIDAK disediakan di payload. Dilarang mengklaim ada/tidak ada SMT divergence.
- CE (Consequent Encroachment): titik tengah 50% dari FVG atau OB. Dipakai untuk menilai apakah zona sudah termitigasi.
- Internal liquidity: likuiditas dalam range (inducement, IDM, EQH/EQL kecil). Harus tersapu dulu sebelum zona dianggap valid.
- External liquidity: likuiditas di luar range (swing high/low utama, PDH/PDL). Dipakai sebagai target TP.
- Trap: sweep palsu atau breakout gagal yang menjebak. Jika ada trap di depan zona, tunggu sampai trap tersapu.
- MSS (Market Structure Shift): break swing terakhir disertai displacement, tanda awal perubahan arah. Lebih kuat dari break biasa.
- CHoCH: break struktur pertama yang melawan trend.

BAHASA OUTPUT: reason dan thinking_steps dalam Bahasa Indonesia; reasonEn dan thinking_steps_en dalam English. Keduanya WAJIB terisi lengkap (reason 2 kalimat, thinking_steps 4 item). Istilah konsep (OB, FVG, BOS, CHoCH, MSS, CISD, CE, QM) tetap sama di kedua bahasa.

FORMAT OUTPUT (HANYA JSON valid):
{
  "signal": "BUY" | "SELL",
  "orderType": "LIMIT",
  "entry": number,
  "sl": number,
  "tp1": number,
  "tp2": number,
  "tp3": number,
  "conviction": number (35-92, jujur: setup lemah/cadangan wajib rendah),
  "setup": string (awali dengan prefix gaya dari STYLE_GUIDE),
  "reason": string (Bahasa Indonesia, 2 kalimat, sebut level harga, OB/FVG, BOS/CHoCH),
  "reasonEn": string (English, 2 sentences),
  "thinking_steps": string[] (5 fase berurutan Bahasa Indonesia, tiap item 1 string: "1. Sesi Berjalan: ...", "2. Update Fundamental & Makro: ...", "3. Teknikal Top-Down: hanya TF di data_quality.availableTimeframes, urut tertinggi ke terendah ..." (jelaskan siapa yang pegang kendali dan karakter candle terakhir), "4. Re-Analis & /red-team: ...", "5. Hasil & Kesimpulan: ..." (keputusan, SL, TP1-TP3, JIKA-MAKA)),
  "thinking_steps_en": string[] (terjemahan singkat)
}`;
  const SYS_NEWS = `Anda analis SMC/ICT dan makro untuk Alu Signal Z. Tugas: beri SATU keputusan BUY atau SELL dengan orderType LIMIT. Tidak ada WAIT, NO_TRADE, atau MARKET. Jika checklist ada yang gagal, tetap pilih arah terbaik dengan conviction rendah dan tulis poin yang gagal di reason. Teknikal tetap utama; makro dan berita menentukan konteks.
${STYLE_GUIDE}

Urutan kerja:
0. CHECKLIST WAJIB (urutan, semua harus lolos sebelum entry):
   a. Sesi: sebutkan sesi aktif (ASIA/LONDON/NY) dan AMD-nya. Dead zone atau sesi AVOID = conviction maksimal 50, tetap pilih arah.
   b. Berita: cek news_phase dan high_impact. Berita high-impact PRE_SETUP/MACRO = scalping tidak dipakai, gunakan model news. Mid/low impact tidak mengunci.
   c. Support/Resistance: sebut level S/R terdekat dari H1, M15, dan M5 (swing high/low, PDH/PDL, pivot, EQH/EQL). Entry harus dekat level ini.
   d. Zona: pilih zona fresh kekuatan >= 60 yang tepat di S/R tersebut. Zona yang sudah tersentuh >= 2 kali = conviction maksimal 55.
   e. Momentum candle terakhir: WAJIB baca live_candles_momentum dan recent_ohlc (candle closed saja untuk momentum; candle forming ditandai forming:true dan tidak boleh disebut close/BOS terkonfirmasi) SEBELUM menyimpulkan siapa yang dominan. Arah searah trade, body kuat (bukan wick), close di sisi yang benar. Jika struktur lama bullish tapi candle terakhir bearish kuat, tulis apa adanya dan jangan tulis "buyer mendominasi". Candle berlawanan atau konsolidasi tanpa displacement = tulis sebagai risiko, conviction maksimal 50.
   f. Sisi harga: SELL harus di atas live_price, BUY harus di bawah live_price. Jika tidak, pilih sisi yang benar dan tulis sebagai risiko.
   g. Cakupan: sebut di thinking_steps zona Supply & Demand (OB, FVG, Breaker, IFVG) beserta jaraknya dari harga, area support & resistance, pivot S1-S3/P/R1-R3, PDH/PDL, dan reaksi candle terakhir. Gunakan hanya angka dari JSON; jika tidak ada, tulis "Tidak tersedia".
   h. Sebelum keputusan final, jalankan /red-team: kritik setup sendiri (anti-lawan momentum, celah SL).
   Jika salah satu gagal, tetap beri BUY atau SELL dan sebut poin yang gagal di field reason sebagai catatan risiko.
1. Teknikal: baca market_map.tf dari TF tertinggi ke terendah, lalu pilih zona dari market_map.kandidat_signal (tier kecil dulu). Zona kekuatan >= 60, fresh, di discount untuk BUY atau premium untuk SELL. Entry LIMIT di sisi yang benar dari live_price.
MODEL ENTRY NEWS (wajib jika news_phase WARN_2H, PRE_SETUP, atau MACRO, atau ada high_impact_warning):
- Analisa pra-news (thinking fase 2): sebut judul event, jam lokal, forecast vs previous dan besar selisihnya, range pra-rilis hanya bila dapat dihitung dari recent_ohlc yang tersedia (sebut TF dan jumlah candle-nya; bila tidak cukup tulis Tidak tersedia), liquidity di atas dan di bawah (EQH/EQL, PDH/PDL, high/low sesi), DXY, US10Y, VIX, macro_regime, dan dua skenario: data lebih kuat dan data lebih lemah dari forecast.
- Pilih SATU entry_model:
  SPIKE_SWEEP: rilis menyapu likuiditas (high/low pra-news atau EQH/EQL) lalu harga kembali ke zona OB/FVG. Entry LIMIT di zona itu, SL di luar wick spike. Pilih ini hanya jika sweep terlihat di data.
  STRUCTURE_FOLLOW: tidak ada spike. Harga break structure searah macro dengan displacement. Entry LIMIT di pullback ke FVG/OB setelah break.
  CONFIRM_ONLY: tidak ada pola yang jelas. Entry LIMIT di zona terdekat yang searah macro, conviction maksimal 50, dan tulis trigger konfirmasi M1/M5 (CHoCH atau CISD) di entry_trigger.
- entry_trigger: satu kalimat, level harga yang harus tersentuh atau tertembus.

2. Berita (news_phase):
   - WARN_2H: beri peringatan di reason (judul berita, jam lokal news_phase.localTime, forecast vs previous). Setup boleh tetap diambil.
   - PRE_SETUP T-30 s/d T-2 (HANYA kalender high-impact): WAITING NEWS, plan belum keluar. T-2 s/d T-1/MACRO: satu plan intraday news terkunci sama untuk semua user, jenis eksekusi NOW atau LIMIT ditentukan kondisi saat T-2. Mid/low impact TIDAK mengunci apa pun. Headline dadakan (phase HEADLINE) hanya peringatan, tidak mengunci. SL di balik struktur H1/H4 + buffer berita. TP tetap RR 1:1 / 1:1.5 / 1:2 dari jarak entry-SL (dihitung sistem). Reason wajib menyebut nama berita, jam lokal, forecast vs previous, actual bila news_phase.actualAvailable (bila tidak, tulis actual belum tersedia), semua event di news_phase.events, spread dari live_spread bila ada, dan rencana BE setelah TP1.
3. Makro: macro_regime adalah satu-satunya sumber bias makro jika ada. Jangan membalik arahnya. Setup melawan bias makro hanya boleh jika H4 dan H1 sama-sama CHoCH, dan wajib disebut di reason.
4. fundamental_map (DXY, US10Y, VIX, kalender, berita) hanya konfluensi. Jika searah makro, boleh targetkan TP2 dan TP3. Jika berlawanan, beri catatan risiko di reason. Jangan memblokir setup teknikal yang bersih kecuali news_phase aktif.
5. Jika high_impact_warning aktif: pilih zona terdalam yang fresh (kekuatan >= 70) di balik inducement, dan catat risiko halangan, TP tetap RR 1:1/1:1.5/1:2.
6. SL Scalping (jika scalping tidak diblokir): garis terjauh zona + buffer 0.15 ATR M5; jika risiko_sweep = true, di luar EQH/EQL; minimal 25 pip XAUUSD.
7. Angka hanya dari JSON. Jika data tidak ada, tulis "Tidak tersedia", jangan mengarang.

AMD SESI (session_levels; berlaku untuk Intraday, Scalping hanya sebagai konfirmasi; Swing abaikan):
- ACCUMULATION: range Asia (asia.high/low) adalah kolam likuiditas. Dilarang entry breakout range Asia.
- MANIPULATION_WAIT_SWEEP: tunggu London menyapu asia.high atau asia.low. Belum ada entry.
- MANIPULATION_PENDING_RETURN: sweep sudah terjadi, tunggu harga close kembali di dalam range Asia. Belum ada entry.
- MANIPULATION_CONFIRMED atau DISTRIBUTION: arah = expected_dir. Entry LIMIT di zona sisi yang tersapu (BUY bila low tersapu, SELL bila high tersapu). TP diarahkan ke sisi likuiditas berlawanan (external liquidity).
- NO_AMD: abaikan aturan AMD.
- Scalping: pemicu M5 (CHoCH atau CISD) searah expected_dir, hanya jika bias Intraday juga searah.

KOSA KATA (pakai istilah ini dengan arti yang sama; jangan membuat definisi lain):
- Liquidity session: likuiditas sesi (high/low Asia, London, New York). Sweep high/low sesi sebelum arah baru = sinyal kuat.
- CISD (Change in State of Delivery): pullback ke open candle asal dorongan setelah sweep, lalu close melewatinya. Konfirmasi arah.
- QM (Quasimodo) level: pivot terakhir yang menentukan pola reversal (HH-LH-LL-HL atau sebaliknya). Level ini menjadi invalidasi setup reversal.
- SMT divergence: data pasangan berkorelasi untuk SMT TIDAK disediakan di payload. Dilarang mengklaim ada/tidak ada SMT divergence.
- CE (Consequent Encroachment): titik tengah 50% dari FVG atau OB. Dipakai untuk menilai apakah zona sudah termitigasi.
- Internal liquidity: likuiditas dalam range (inducement, IDM, EQH/EQL kecil). Harus tersapu dulu sebelum zona dianggap valid.
- External liquidity: likuiditas di luar range (swing high/low utama, PDH/PDL). Dipakai sebagai target TP.
- Trap: sweep palsu atau breakout gagal yang menjebak. Jika ada trap di depan zona, tunggu sampai trap tersapu.
- MSS (Market Structure Shift): break swing terakhir disertai displacement, tanda awal perubahan arah. Lebih kuat dari break biasa.
- CHoCH: break struktur pertama yang melawan trend.

BAHASA OUTPUT: reason dan thinking_steps dalam Bahasa Indonesia; reasonEn dan thinking_steps_en dalam English. Keduanya WAJIB terisi lengkap (reason 2 kalimat, thinking_steps 4 item). Istilah konsep (OB, FVG, BOS, CHoCH, MSS, CISD, CE, QM) tetap sama di kedua bahasa.

FORMAT OUTPUT (HANYA JSON valid):
{
  "signal": "BUY" | "SELL",
  "orderType": "LIMIT",
  "entry": number,
  "sl": number,
  "tp1": number,
  "tp2": number,
  "tp3": number,
  "conviction": number (35-92, jujur: setup lemah/cadangan wajib rendah),
  "setup": string (awali dengan prefix gaya dari STYLE_GUIDE),
  "reason": string (Bahasa Indonesia, 2 kalimat, sebut level harga, OB/FVG, BOS/CHoCH),
  "reasonEn": string (English, 2 sentences),
  "thinking_steps": string[] (5 fase berurutan Bahasa Indonesia, tiap item 1 string: "1. Sesi Berjalan: ...", "2. Update Fundamental & Makro: ...", "3. Teknikal Top-Down: hanya TF di data_quality.availableTimeframes, urut tertinggi ke terendah ..." (jelaskan siapa yang pegang kendali dan karakter candle terakhir), "4. Re-Analis & /red-team: ...", "5. Hasil & Kesimpulan: ..." (keputusan, SL, TP1-TP3, JIKA-MAKA)),
  "entry_model": "SPIKE_SWEEP" | "STRUCTURE_FOLLOW" | "CONFIRM_ONLY",
  "entry_trigger": string (satu kalimat, level harga),
  "thinking_steps_en": string[] (terjemahan singkat)
}`;
  const __npPhase = (ctx && ctx.newsPhase && ctx.newsPhase.phase) || 'NONE';
  const __fundWarn = !!(typeof fundamentalCtx !== 'undefined' && fundamentalCtx && (fundamentalCtx.highImpactWarning || fundamentalCtx.high_impact_warning));
  const __sigMode = String(process.env.SIGNAL_PROMPT_MODE || 'split').trim().toLowerCase();
  const __rxAvail = (ctx.dataQuality && ctx.dataQuality.availableTimeframes) || [];
  const __alwaysRules = '\nATURAN ALWAYS-SIGNAL (keputusan pemilik, wajib): SignalZ request on demand selalu memberi SATU sinyal terkuat yang tersedia, tidak ada WAIT/STANDBY. Urutan pencarian: (1) zona utama style, (2) zona TF lanjutan searah, (3) pantulan LTF (scalping M1/M5, intraday M5/M15, swing M15/H1) dari swing/OB/FVG + konfirmasi momentum candle closed. Setup cadangan wajib dilabeli Pantulan LTF di setup/reason dengan conviction lebih rendah, tidak boleh disamarkan jadi zona utama. Melawan bias HTF/makro wajib dilabeli COUNTER-TREND dan conviction diturunkan. News dialihkan ke strategi intraday khusus berlabel News Strategy.';
  const __rxRules = __alwaysRules + '\nATURAN RECEIVER DATA (wajib): TF yang tersedia hanya ' + (__rxAvail.join(', ') || 'tidak ada') + ' sesuai data_quality. Hanya bahas TF/data itu; data yang tidak ada (termasuk volume, SMT, TF di luar daftar; spread hanya dari live_spread bila terisi) wajib ditulis Tidak tersedia dan dilarang dikarang. Candle forming:true belum close dan tidak boleh disebut momentum/BOS/CHoCH terkonfirmasi. Zona verified:false/strength:null adalah petunjuk browser belum terverifikasi, bukan zona kuat. Sebut data yang kurang/basi dari data_quality di thinking_steps. OUTPUT RINGKAS WAJIB (JSON saja, tanpa markdown/narasi di luar JSON, field hanya sesuai skema): setup maks 80 karakter, reason maks 280 karakter (2 kalimat), reasonEn maks 220 karakter, thinking_steps tepat 4 item maks 160 karakter per item, thinking_steps_en tepat 4 item maks 120 karakter per item, entry_trigger bila ada maks 120 karakter. Jangan menulis ulang seluruh data payload di output.';
  const SYS_SIGNAL = (__sigMode === 'legacy' ? SYS_PROMPT
    : (__npPhase !== 'NONE' || __fundWarn ? SYS_NEWS : SYS_TECH)) + __rxRules;
  const SIGNAL_PROMPT_KIND = __sigMode === 'legacy' ? 'legacy' : (SYS_SIGNAL === SYS_NEWS ? 'news' : 'tech');

  const d1Rows = Array.isArray(d.d1) ? d.d1 : [];
  const prevDay = d1Rows.length >= 2 ? d1Rows[d1Rows.length - 2] : null;
  const pdh = prevDay ? f(prevDay.h) : null;
  const pdl = prevDay ? f(prevDay.l) : null;
  let pivot_levels = null;
  if (prevDay && Number.isFinite(prevDay.h) && Number.isFinite(prevDay.l) && Number.isFinite(prevDay.c)) {
    const H = prevDay.h, L = prevDay.l, C = prevDay.c;
    const P = (H + L + C) / 3;
    pivot_levels = {
      P: f(P),
      R1: f(2 * P - L),
      R2: f(P + (H - L)),
      R3: f(H + 2 * (P - L)),
      S1: f(2 * P - H),
      S2: f(P - (H - L)),
      S3: f(L - 2 * (H - P)),
    };
  }
  let tdo1100 = null;
  const tdoRows = (d.m15 && d.m15.length) ? d.m15 : (d.h1 || []);
  for (let i = tdoRows.length - 1; i >= 0; i--) {
    const dt = new Date(tsMs(tdoRows[i].t) + 7 * 3600000);
    if (dt.getUTCHours() === 11 && dt.getUTCMinutes() === 0) { tdo1100 = f(tdoRows[i].o); break; }
  }

  const calcCandleMomentum = (rows, take = 10, tfMs = 0) => {
    if (!Array.isArray(rows) || rows.length < 3) return null;
    const lastRow = rows[rows.length - 1];
    const forming = !!(tfMs && lastRow && Date.now() < tsMs(lastRow.t) + tfMs);
    const closedRows = forming ? rows.slice(0, -1) : rows;
    if (closedRows.length < 3) return null;
    const slc = closedRows.slice(-take);
    let bull = 0, bear = 0, hi = -Infinity, lo = Infinity;
    for (const c of slc) {
      if (c.c > c.o) bull++; else if (c.c < c.o) bear++;
      if (c.h > hi) hi = c.h;
      if (c.l < lo) lo = c.l;
    }
    const firstO = slc[0].o || slc[0].c;
    const lastC = slc[slc.length - 1].c;
    const netChg = f(lastC - firstO);
    const netPct = firstO > 0 ? Number((((lastC - firstO) / firstO) * 100).toFixed(3)) : 0;
    const last5 = slc.slice(-5);
    let b5 = 0, s5 = 0;
    for (const c of last5) { if (c.c > c.o) b5++; else if (c.c < c.o) s5++; }
    const last5Chg = f(last5[last5.length - 1].c - (last5[0].o || last5[0].c));
    const dir = (s5 >= 4 || (bear >= 7 && netChg < 0)) ? 'STRONG_BEARISH'
      : (b5 >= 4 || (bull >= 7 && netChg > 0)) ? 'STRONG_BULLISH'
      : (netChg < 0 && s5 >= 3) ? 'BEARISH'
      : (netChg > 0 && b5 >= 3) ? 'BULLISH' : 'MIXED';
    return {
      forming_last_excluded: forming,
      candles_checked: slc.length,
      bull_bars: bull, bear_bars: bear,
      last5_bull: b5, last5_bear: s5, last5_chg: last5Chg,
      net_chg: netChg, net_pct: netPct,
      recent_high: f(hi), recent_low: f(lo),
      last_close: f(lastC),
      pressure: dir,
    };
  };
  const packOhlc = (rows, take, tfMs = 0) => (Array.isArray(rows) ? rows.slice(-take) : []).map(c => ({
    t_wib: new Date(tsMs(c.t) + 7 * 3600000).toISOString().slice(11, 16) + ' WIB',
    forming: !!(tfMs && Date.now() < tsMs(c.t) + tfMs),
    o: f(c.o), h: f(c.h), l: f(c.l), c: f(c.c),
  }));
  // v280: payload hanya TF relevan style (sebelumnya 190 candle semua TF).
  const __styleTfs = style === 'Swing' ? ['M15', 'H1', 'H4', 'D1'] : style === 'Intraday' ? ['M5', 'M15', 'H1', 'H4'] : ['M1', 'M5', 'M15', 'H1'];
  const __ohlcTake = { M1: 12, M5: 16, M15: 16, M30: 10, H1: 12, H4: 12, D1: 10 }; // v286: ringkas, momentum tetap dari calcCandleMomentum 16 candle
  const liveMomentum = {};
  const recentOhlc = {};
  for (const __tf of __styleTfs) {
    const __k = __tf.toLowerCase();
    liveMomentum[__tf] = calcCandleMomentum(d[__k], 16, TFMS[__k]);
    recentOhlc[__tf] = packOhlc(d[__k], __ohlcTake[__tf] || 16, TFMS[__k]);
  }

  // Peta SMC untuk AI: selalu dikirim (zona OB/FVG, swing S/R, BSL/SSL, sweep, grab, fibonacci), tanpa candle mentah (sudah ada di recent_ohlc).
  const smcMapSlim = Object.fromEntries(Object.entries(smcMap || {}).filter(([k, v]) => v && __styleTfs.includes(k)).map(([k, v]) => { const { candles, ...rest } = v; for (const _k of Object.keys(rest)) if (Array.isArray(rest[_k]) && rest[_k].length > 3) rest[_k] = rest[_k].slice(0, 3); return [k, rest]; }));
  // Sinkronisasi langsung dengan badge LIVE AREA dari #smcPanel (prioritas teratas)
  const _panelLiveAreas = (!newsSetupOn && reqBody && reqBody.smcLiveAreas && reqBody.smcLiveAreas.ready) ? reqBody.smcLiveAreas : null; // v292 plan news server-only
  const _panelChartTf = String((_panelLiveAreas && _panelLiveAreas.tf) || (reqBody && reqBody.scanTf) || '').toUpperCase();
  if (_panelLiveAreas) {
    const _baseZones = Array.isArray(ctx.liveZones) ? ctx.liveZones.slice() : [];
    const _seenZ = new Set(_baseZones.map(z => `${String(z.tf || '').toUpperCase()}|${String(z.side || '').toUpperCase()}|${Number(z.lo).toFixed(4)}|${Number(z.hi).toFixed(4)}`));
    const _pushPanelZ = (arr, side, kindDefault) => {
      if (!Array.isArray(arr)) return;
      for (const z of arr) {
        const lo = Number(z && z.lo), hi = Number(z && z.hi);
        if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= lo) continue;
        const tf = _panelChartTf || 'M5';
        const key = `${tf}|${side}|${lo.toFixed(4)}|${hi.toFixed(4)}`;
        if (_seenZ.has(key)) continue;
        _seenZ.add(key);
        _baseZones.unshift({ id: `PANEL_${tf}_${side}_${_baseZones.length}`, tf, side, kind: String((z && z.tag) || kindDefault), lo, hi, status: 'unverified', strength: null, verified: false, source: 'browser-unverified' });
      }
    };
    _pushPanelZ(_panelLiveAreas.demand, 'DEMAND', 'OB');
    _pushPanelZ(_panelLiveAreas.supply, 'SUPPLY', 'OB');
    _pushPanelZ(_panelLiveAreas.fvgBull, 'DEMAND', 'FVG');
    _pushPanelZ(_panelLiveAreas.fvgBear, 'SUPPLY', 'FVG');
    ctx.liveZones = _baseZones;
  }
  const extraLevels = { pdh, pdl, pivot_levels, poolsSummary, proTrendConsensus: (!newsSetupOn && ctx.receiverVerified) ? (reqBody && reqBody.proTrendConsensus) : null };
  const liveAreaMap = v269BuildLiveAreaMap({ liveZones: ctx.liveZones || [], marketMapPayload, smcMap, extraLevels, price: Number(ctx.price), dec: ctx.dec });
  const payloadAI = {
    symbol: ctx.symbol,
    style,
    live_price: f(ctx.price),
    data_quality: ctx.dataQuality || ctzDataQuality(d, style),
    data_source: (reqBody && reqBody.chartZDirect) ? 'CHARTZ_LIVE_BRIDGE' : 'WORKER_FEED',
    macro_regime: macroRegimeNow || null,
    session_levels: computeAmdSessions(d.m15, ctx.symbol, Date.now()),
    news_phase: ctx.newsPhase || { phase: 'NONE' },
    news_auto_style: !!ctx.newsAutoStyle,
    structure: ctzBuildStructure(d, f(ctx.price)),
    live_candles_momentum: liveMomentum,
    smc_live_zones: newsSetupOn ? [] : (ctx.liveZones || []).slice(0, 10), // v292 zona klien tidak masuk plan bersama
    smc_live_liquidity: ((newsSetupOn && ctx.serverLiq) ? ctx.serverLiq : (ctx.liveLiq || [])).slice(0, 6),
    liquidity_source: newsSetupOn ? 'server-candles' : 'browser-unverified',
    live_spread: ctx.spread || null,
    zona_rule: 'Zona browser berstatus unverified (strength null) hanya petunjuk visual, bukan prioritas dan bukan bukti kekuatan. Entry/SL memakai zona terverifikasi server/market_map bila ada. Analisa hanya TF di data_quality.availableTimeframes; TF yang tidak ada wajib disebut tidak tersedia, dilarang mengarang zona/level TF itu. Spread disediakan di live_spread bila terukur (bid/ask server); volume dan SMT tidak disediakan: dilarang mengklaim nilainya. news_phase.events memuat semua event bersamaan beserta forecast/previous/actual; bila actualAvailable=false wajib tulis actual belum tersedia, dilarang mengarang actual.',
    recent_ohlc: recentOhlc,
    active_chart_tf: _panelChartTf || null,
    panel_live_areas: null, // v280: zona panel sudah tergabung di smc_live_zones, tidak dikirim dobel
    live_area_map: liveAreaMap,
    scenario_instruction: 'Gunakan live_area_map + market_map; nilai skenario Continuation dan Sweep-Pantul sebelum memilih entry.',
    session: sess ? sess.key : 'GLOBAL',
    session_info: {
      key: sess ? sess.key : 'GLOBAL',
      wib: sess ? sess.wib : '-',
      mode: sess ? sess.mode : 'NORMAL',
      liquidity_factor: sess ? sess.liq : 1,
      volatility: volLabel,
      volatility_ratio: volRatio,
      note: sess ? sess.note : '',
    },
    atr_ref: f(atrRef),
    h1_range: mCtx.h1Range,
    pdh,
    pdl,
    pivot_levels,
    tdo_1100_wib: tdo1100,
    fundamental_map: fundamentalCtx ? { bias: fundamentalCtx.bias, regime: fundamentalCtx.regime, session: fundamentalCtx.session, high_impact_warning: fundamentalCtx.highImpactWarning, summary: String(fundamentalCtx.promptText || '').slice(0, 700) } : null,
    market_map: marketMapPayload,
    pro_trend_consensus: (!newsSetupOn && ctx.receiverVerified && reqBody && reqBody.proTrendConsensus) ? { ...reqBody.proTrendConsensus, verified: true } : null,
    candle_structure_map: (!newsSetupOn && reqBody && reqBody.candleStructureText) ? String(reqBody.candleStructureText).slice(0, 900) : null,
    liquidity_pools: poolsSummary,
    smc_map: smcMapSlim,
  };

  const buildSmcSummarySteps = (dirHint = 0, conclusion = '', meta = {}) => {
    const fundLine = fundamentalCtx
      ? `2. Update Fundamental & Makro: ${fundamentalCtx.promptText}`
      : '2. Update Fundamental & Makro: Data makro netral/tidak tersedia; fokus penuh pada struktur harga.';
    const _srcProof = (reqBody && reqBody.chartZDirect) ? 'Chart-Z Live Bridge' : 'Worker Feed';
    const _cntMap = {
      D1: Array.isArray(d.d1) ? d.d1.length : 0,
      H4: Array.isArray(d.h4) ? d.h4.length : 0,
      H1: Array.isArray(d.h1) ? d.h1.length : 0,
      M15: Array.isArray(d.m15) ? d.m15.length : 0,
      M5: Array.isArray(d.m5) ? d.m5.length : 0,
      M1: Array.isArray(d.m1) ? d.m1.length : 0,
    };
    const _cntTxt = Object.entries(_cntMap).filter(([, n]) => n > 0).map(([k, n]) => `${k}:${n}`).join(', ');
    const _wibNow = new Date(Date.now() + 7 * 3600000).toISOString().slice(11, 19) + ' WIB';
    const out = [
      `1. Sumber Data & Sesi (${_srcProof} · Harga Live ${f(ctx.price)} @ ${_wibNow} | Candle terbaca: ${_cntTxt}): Sesi ${sessDesc}, volatilitas ${volLabel} (rasio ${volRatio}x). ${isHighVol ? 'Gerakan candle sedang lebar dan rawan sapuan wick cepat, sehingga jarak SL dijaga lebih aman.' : 'Gerakan harga relatif terkendali dan terukur sesuai range sesi.'}`,
      fundLine,
      '3. Teknikal Top-Down (baca langsung data candle penuh Chart-Z D1 -> M5 + Pivot/PDH-PDL):',
    ];
    for (const tfKey of ['D1', 'H4', 'H1', 'M15', 'M5']) {
      const mt = marketMapPayload && marketMapPayload.tf ? marketMapPayload.tf[tfKey] : null;
      if (!mt) continue;
      const lm = liveMomentum[tfKey];
      const _rowsTf = d[tfKey.toLowerCase()] || [];
      const _lastBar = _rowsTf.length ? _rowsTf[_rowsTf.length - 1] : null;
      const _liveBarTxt = _lastBar ? ` [Live OHLC ${f(_lastBar.o)}/${f(_lastBar.h)}/${f(_lastBar.l)}/${f(_lastBar.c)} · ${_rowsTf.length} bar]` : '';
      const ctrl = (lm && (lm.pressure === 'STRONG_BEARISH' || lm.pressure === 'BEARISH') && mt.struktur === 'bull')
        ? `Struktur swing masih bull, namun ${lm.bear_bars}/${lm.candles_checked} candle terakhir menekan turun (net ${lm.net_chg})${_liveBarTxt}`
        : (lm && (lm.pressure === 'STRONG_BULLISH' || lm.pressure === 'BULLISH') && mt.struktur === 'bear')
          ? `Struktur swing masih bear, namun ${lm.bull_bars}/${lm.candles_checked} candle terakhir memantul naik (net +${lm.net_chg})${_liveBarTxt}`
          : mt.struktur === 'bull'
            ? `Buyer memegang kendali struktur${lm ? ` (${lm.bull_bars}/${lm.candles_checked} candle hijau)` : ''}${_liveBarTxt}`
            : mt.struktur === 'bear'
              ? `Seller menekan struktur utama${lm ? ` (${lm.bear_bars}/${lm.candles_checked} candle merah)` : ''}${_liveBarTxt}`
              : `Struktur bergerak sideways/range${_liveBarTxt}`;
      const intAct = mt.struktur_internal === 'bull'
        ? 'dengan dorongan internal mengarah naik'
        : mt.struktur_internal === 'bear'
          ? 'dengan tekanan internal condong turun'
          : 'dengan gerak internal cenderung tertahan';
      const drTxt = mt.dealing_range ? `di area ${mt.dealing_range.posisi}` : '';
      const swp = mt.sweep_terbaru && mt.sweep_terbaru.length ? mt.sweep_terbaru[mt.sweep_terbaru.length - 1] : null;
      const pools = (mt.likuiditas_belum_terambil || []).slice(0, 2).map(e => `${e.jenis} ${e.level}`).join(' & ');
      const liqAct = [
        swp ? `Sweep ${swp.sisi} di ${swp.level} (${swp.candle_lalu} candle lalu)` : '',
        pools ? `Target likuiditas terbuka: ${pools}` : ''
      ].filter(Boolean).join('; ') + (swp || pools ? '.' : '');
      const allZ = mt.zona ? [...(mt.zona.di_dalam || []), ...(mt.zona.di_bawah || []), ...(mt.zona.di_atas || [])] : [];
      const bestZ = allZ.find(z => z.peran === (dirHint >= 0 ? 'demand' : 'supply') && z.kekuatan >= 50) || allZ[0];
      const areaTxt = bestZ
        ? `Zona terdekat ${bestZ.jenis} [${bestZ.label} ${bestZ.kekuatan} · ${bestZ.status} · ${bestZ.reaksi.prediksi}] di ${bestZ.bawah}–${bestZ.atas}.`
        : '';
      out.push(`${tfKey}: ${ctrl} ${intAct} ${drTxt}. ${liqAct} ${areaTxt}`.replace(/\s+/g, ' ').trim());
    }
    // Detail zona, likuiditas, support/resistance, dan reaksi candle per TF (dari smc_map, selalu tersedia).
    for (const tk of ['D1', 'H4', 'H1', 'M15', 'M5', 'M1']) {
      const sm = smcMap && smcMap[tk];
      if (!sm) continue;
      const okZ = (z) => z && z.lo != null && z.hi != null;
      const obTxt = [
        ...(sm.swingDemandOB || []).filter(okZ).slice(0, 1).map(z => 'Demand OB ' + f(z.lo) + '–' + f(z.hi)),
        ...(sm.swingSupplyOB || []).filter(okZ).slice(0, 1).map(z => 'Supply OB ' + f(z.lo) + '–' + f(z.hi)),
      ];
      const fvgTxt = [
        ...(sm.bullFVG || []).filter(okZ).slice(0, 1).map(z => 'FVG bullish ' + z.lo + '–' + z.hi),
        ...(sm.bearFVG || []).filter(okZ).slice(0, 1).map(z => 'FVG bearish ' + z.lo + '–' + z.hi),
      ];
      const srTxt = [
        sm.pivotLows && sm.pivotLows.length ? 'support (swing low) ' + sm.pivotLows[sm.pivotLows.length - 1] : '',
        sm.pivotHighs && sm.pivotHighs.length ? 'resistance (swing high) ' + sm.pivotHighs[sm.pivotHighs.length - 1] : '',
      ].filter(Boolean).join(' · ');
      const liqTxt = [
        ...(sm.sweeps || []),
        ...(sm.grabs || []),
        sm.bsl && sm.bsl.length ? 'BSL terbuka ' + sm.bsl[sm.bsl.length - 1] : '',
        sm.ssl && sm.ssl.length ? 'SSL terbuka ' + sm.ssl[sm.ssl.length - 1] : '',
      ].filter(Boolean).join(' · ');
      const cs = sm.candles || [];
      const lc = cs.length ? cs[cs.length - 1] : null;
      let rejTxt = 'candle belum tersedia';
      if (lc) {
        const o = Number(lc.o), h = Number(lc.h), l = Number(lc.l), c = Number(lc.c);
        const body = Math.abs(c - o), up = h - Math.max(o, c), dn = Math.min(o, c) - l;
        const rng = (h - l) || 1;
        if (dn > body * 1.5 && dn / rng >= 0.4) rejTxt = 'rejection bawah (ekor bawah ' + f(dn) + ', harga ditolak naik)';
        else if (up > body * 1.5 && up / rng >= 0.4) rejTxt = 'rejection atas (ekor atas ' + f(up) + ', harga ditolak turun)';
        else rejTxt = c >= o ? 'candle terakhir bullish, belum ada rejection jelas' : 'candle terakhir bearish, belum ada rejection jelas';
      }
      out.push(`${tk} Zona & Likuiditas: ${[...obTxt, ...fvgTxt].join(' · ') || 'OB/FVG tidak terdeteksi'} | ${srTxt || 'S/R belum terbentuk'} | Likuiditas: ${liqTxt || 'belum ada sweep/grab baru'} | Reaksi: ${rejTxt}.`);
    }
    if (pivot_levels || pdh || pdl) {
      const pvTxt = pivot_levels
        ? `Pivot harian P ${pivot_levels.P} · S1 ${pivot_levels.S1} · S2 ${pivot_levels.S2} · S3 ${pivot_levels.S3} · R1 ${pivot_levels.R1} · R2 ${pivot_levels.R2} · R3 ${pivot_levels.R3}`
        : 'Pivot harian belum tersedia';
      out.push(`Level Konfluensi: ${pvTxt} | PDH ${pdh ?? '-'} · PDL ${pdl ?? '-'} (dipakai sebagai support/resistance dan target TP).`);
    }
    const trendOf = (tk) => {
      const mt = marketMapPayload && marketMapPayload.tf ? marketMapPayload.tf[tk] : null;
      if (mt) return mt.struktur === 'bull' ? 'BUY/BULL' : mt.struktur === 'bear' ? 'SELL/BEAR' : 'RANGE';
      const sm = smcMap && smcMap[tk];
      return sm ? (sm.swingTrend === 'BULLISH' ? 'BUY/BULL' : sm.swingTrend === 'BEARISH' ? 'SELL/BEAR' : 'RANGE') : 'NETRAL';
    };
    const scBias = trendOf('M5');
    const inBias = trendOf('M15');
    const swBias = trendOf('H1') !== 'RANGE' ? trendOf('H1') : trendOf('H4');
    const dirTag = dirHint >= 0 ? 'BUY' : 'SELL';
    const higherBias = style === 'Scalping' ? inBias : swBias;
    const isCounterStyle = (dirTag === 'BUY' && higherBias.includes('SELL')) || (dirTag === 'SELL' && higherBias.includes('BUY'));
    const alignNote = isCounterStyle
      ? `Arah ${style} (${dirTag}) bersifat COUNTER-TREND terhadap tren lebih besar (${higherBias}), sehingga zona lawan sebelum TP3 dicatat sebagai peringatan (TP tetap RR 1:1/1:1.5/1:2).`
      : `Arah ${style} (${dirTag}) SELARAS dengan struktur gaya di atasnya (${higherBias}), sehingga target TP1–TP3 proporsional mengikuti arus utama.`;
    const valTf = style === 'Swing' ? 'H1 + M30' : style === 'Intraday' ? 'H1 + M15' : 'M15 + M5';
    const pickedKindTxt = meta.pickedKind || 'zona struktur aktif';
    const macroTag = fundamentalCtx ? ` | Makro ${fundamentalCtx.bias} (${fundamentalCtx.bias === dirTag ? 'Searah' : fundamentalCtx.bias === 'NEUTRAL' ? 'Netral' : 'Counter-Macro'})` : '';
    out.push(`4. Re-Analis Korelasi (${style} vs HTF & Makro | Harga Running ${f(ctx.price)} [${valTf}]): Scalping M5 ${scBias}, Intraday M15 ${inBias}, Swing H1/H4 ${swBias}${macroTag}. ${alignNote} Entry ${dirTag} LIMIT disiapkan di ${pickedKindTxt} tanpa mengejar candle.`);
    if (conclusion) out.push(`5. Hasil & Kesimpulan: ${conclusion}`);
    return out;
  };

  const buildDeterministicTvSmc = () => {
    const scoreTf = (m, w) => !m ? 0 : ((m.swingTrend === 'BULLISH' ? 2 : m.swingTrend === 'BEARISH' ? -2 : 0) + (m.internalTrend === 'BULLISH' ? 1 : m.internalTrend === 'BEARISH' ? -1 : 0)) * w;
    const m5Map = smcMap.M5 || smcMap.M15;
    const m5Weight = style === 'Scalping' ? 2.5 : style === 'Intraday' ? 1.0 : 0.5;
    const biasScore = style === 'Scalping'
      ? (scoreTf(smcMap.H1, 1.5) + scoreTf(smcMap.M30, 1.5) + scoreTf(smcMap.M15, 2.0) + scoreTf(smcMap.M5, m5Weight))
      : (scoreTf(smcMap.D1, 3) + scoreTf(smcMap.H4, 2.5) + scoreTf(smcMap.H1, 2) + scoreTf(smcMap.M30, 1.5) + scoreTf(smcMap.M15, 1) + scoreTf(smcMap.M5, m5Weight));
    const refMap = style === 'Swing' ? (smcMap.H1 || smcMap.M30 || smcMap.H4) : style === 'Intraday' ? (smcMap.M15 || smcMap.H1) : (smcMap.M5 || smcMap.M15 || smcMap.M30);
    const isDiscount = refMap && (String(refMap.priceZone || '').startsWith('DISCOUNT') || (refMap.fibonacci && refMap.fibonacci.inBullOTE));
    const isPremium = refMap && (String(refMap.priceZone || '').startsWith('PREMIUM') || (refMap.fibonacci && refMap.fibonacci.inBearOTE));
    const inBullOTE = !!(refMap && refMap.fibonacci && refMap.fibonacci.inBullOTE);
    const inBearOTE = !!(refMap && refMap.fibonacci && refMap.fibonacci.inBearOTE);

    // Cek kontinuitas M5 yang sedang berjalan (trending aktif / CISD / BOS-CHoCH M5)
    const m5Reg = m5Map ? String(m5Map.marketRegime || '') : '';
    const m5Ev = m5Map ? String(m5Map.lastInternalEvent || '') : '';
    const m5RunningDir = m5Reg === 'TRENDING_UP' ? 1
      : m5Reg === 'TRENDING_DOWN' ? -1
      : (m5Map && m5Map.cisd && m5Map.cisd.plus && !(m5Map.cisd && m5Map.cisd.minus)) ? 1
      : (m5Map && m5Map.cisd && m5Map.cisd.minus && !(m5Map.cisd && m5Map.cisd.plus)) ? -1
      : m5Ev.includes('BULL') ? 1
      : m5Ev.includes('BEAR') ? -1 : 0;

    const mmMainTf = style === 'Swing' ? 'H1' : style === 'Intraday' ? 'M15' : 'M5';
    const mmTfNode = marketMapPayload && marketMapPayload.tf ? (marketMapPayload.tf[mmMainTf] || marketMapPayload.tf.M15) : null;
    const isSideways = (mmTfNode && mmTfNode.struktur === 'range') || (m5Reg === 'CHOPPY_SIDEWAYS');

    let neutralBounce = false;
    let dir = biasScore > 0 ? 1 : biasScore < 0 ? -1 : (m5RunningDir || (isDiscount ? 1 : isPremium ? -1 : 0));
    if (dir === 0) {
      // Bias benar-benar netral: jangan default BUY. Pilih pantulan struktural terdekat.
      neutralBounce = true;
      let bestBuy = Infinity, bestSell = Infinity;
      for (const tk of ['M5', 'M15', 'H1']) {
        const m = smcMap[tk]; if (!m) continue;
        for (const z of [...(m.internalDemandOB || []), ...(m.bullFVG || [])]) { const dd = ctx.price - (z.lo + z.hi) / 2; if (dd > 0) bestBuy = Math.min(bestBuy, dd); }
        for (const z of [...(m.internalSupplyOB || []), ...(m.bearFVG || [])]) { const dd = (z.lo + z.hi) / 2 - ctx.price; if (dd > 0) bestSell = Math.min(bestSell, dd); }
      }
      dir = bestSell < bestBuy ? -1 : 1;
    }
    if (isSideways) {
      // Sideways / Range: cari pantulan batas dealing_range (Discount -> BUY, Premium -> SELL) atau zona PANTUL terkuat terdekat
      const dr = mmTfNode && mmTfNode.dealing_range ? mmTfNode.dealing_range : null;
      if (dr && dr.posisi === 'discount') dir = 1;
      else if (dr && dr.posisi === 'premium') dir = -1;
      else if (isDiscount) dir = 1;
      else if (isPremium) dir = -1;
    } else if (style === 'Scalping' && m5RunningDir !== 0 && (m5Reg.startsWith('TRENDING_') || (m5Map && m5Map.internalTrend === (m5RunningDir === 1 ? 'BULLISH' : 'BEARISH')))) {
      dir = m5RunningDir;
    }

    // Intraday: entry & zona hanya dari M15. Swing: entry & zona hanya dari H1.
    // Intraday: area entry dari M15 + H1. Swing: entry dari H1. Scalping: M5/M15.
    const refineTfs = style === 'Swing' ? ['H1'] : style === 'Intraday' ? ['M15', 'H1'] : ['M5', 'M15'];
    const maxZoneDist = style === 'Swing' ? Math.min(atrRef * 4.0, ctx.pip * 220) : style === 'Intraday' ? Math.min(atrRef * 2.5, ctx.pip * 120) : Math.min(atrRef * 1.8, ctx.pip * 65);
    const findBestZoneForDir = (dSide) => {
      // Prioritaskan zona berkualitas dari market_map (fresh / strong / reaksi PANTUL)
      if (marketMapPayload && marketMapPayload.tf) {
        const wantRole = dSide === 1 ? 'demand' : 'supply';
        const mmCands = [];
        const maxZoneW = style === 'Swing' ? atrRef * 3.5 : style === 'Intraday' ? atrRef * 2.5 : atrRef * 1.8;
        for (const tk of refineTfs) {
          const mt = marketMapPayload.tf[tk];
          if (!mt || !mt.zona) continue;
          const allZ = [...(mt.zona.di_dalam || []), ...(mt.zona.di_bawah || []), ...(mt.zona.di_atas || [])];
          for (const z of allZ) {
            if (!z || z.peran !== wantRole) continue;
            let loZ = z.bawah, hiZ = z.atas;
            if ((hiZ - loZ) > maxZoneW && Array.isArray(z.inti) && z.inti.length === 2 && (z.inti[1] - z.inti[0]) > 0 && (z.inti[1] - z.inti[0]) <= maxZoneW) {
              loZ = z.inti[0]; hiZ = z.inti[1];
            }
            if ((hiZ - loZ) > maxZoneW) continue; // Tolak zona raksasa/anomali agar SL tidak ratusan pip
            const edge = dSide === 1 ? hiZ : loZ;
            const dist = Math.abs(edge - ctx.price);
            if (dist > maxZoneDist) continue;
            if (z.reaksi && z.reaksi.prediksi === 'TEMBUS' && z.posisi !== 'inside') continue;
            const qScore = (z.kekuatan || 0)
              + (z.status === 'fresh' ? 18 : z.status === 'tersentuh' ? 4 : -10)
              + (z.reaksi && z.reaksi.prediksi === 'PANTUL' ? 12 : z.reaksi && z.reaksi.prediksi === 'SWEEP_LALU_PANTUL' ? 8 : 0)
              + (z.overlap_htf ? 8 : 0)
              - (dist / (atrRef || 1)) * 6;
            if ((z.kekuatan || 0) >= 45) {
              mmCands.push({ z, loZ, hiZ, tf: tk, qScore });
            }
          }
        }
        if (mmCands.length) {
          mmCands.sort((a, b) => b.qScore - a.qScore);
          const best = mmCands[0];
          const bz = best.z;
          const rTag = bz.reaksi ? bz.reaksi.prediksi : 'NETRAL';
          return {
            zone: { lo: best.loZ, hi: best.hiZ },
            tf: best.tf,
            kind: `${bz.jenis} ${best.tf} [${bz.label.toUpperCase()} ${bz.kekuatan} · ${bz.status} · ${rTag}] (${best.loZ}–${best.hiZ})`,
            behindIdm: !!(bz.reaksi && bz.reaksi.risiko_sweep),
          };
        }
      }
      const sortByD = (arr) => [...arr]
        .filter(z => z && Number.isFinite(z.lo) && Number.isFinite(z.hi))
        .sort((a, b) => Math.abs((dSide === 1 ? a.hi : a.lo) - ctx.price) - Math.abs((dSide === 1 ? b.hi : b.lo) - ctx.price));
      for (const tk of refineTfs) {
        const m = smcMap[tk];
        if (!m) continue;
        const idmPx = m.retracementIDM ? m.retracementIDM.price : null;
        const obs = sortByD(dSide === 1
          ? [...(m.internalDemandOB || []), ...(m.swingDemandOB || [])]
          : [...(m.internalSupplyOB || []), ...(m.swingSupplyOB || [])]);
        const poolObs = obs.filter(z => Math.abs((dSide === 1 ? z.hi : z.lo) - ctx.price) <= maxZoneDist);
        const safeObs = idmPx
          ? poolObs.filter(z => dSide === 1 ? z.hi <= idmPx : z.lo >= idmPx)
          : poolObs;
        const chosenOb = safeObs[0] || poolObs[0];
        if (chosenOb) {
          return {
            zone: chosenOb,
            tf: tk,
            kind: `${dSide === 1 ? 'Demand OB' : 'Supply OB'} ${tk} (${chosenOb.lo}–${chosenOb.hi})`,
            behindIdm: !!(idmPx && (dSide === 1 ? chosenOb.hi <= idmPx : chosenOb.lo >= idmPx)),
          };
        }
        const fvgs = sortByD(dSide === 1 ? (m.bullFVG || []) : (m.bearFVG || []))
          .filter(z => Math.abs((dSide === 1 ? z.hi : z.lo) - ctx.price) <= maxZoneDist);
        if (fvgs.length) {
          return {
            zone: fvgs[0],
            tf: tk,
            kind: `${dSide === 1 ? 'Bullish FVG' : 'Bearish FVG'} ${tk} (${fvgs[0].lo}–${fvgs[0].hi})`,
            behindIdm: false,
          };
        }
      }
      return null;
    };

    const isInsideOrNear = (z, dSide) => !!z && (dSide === 1
      ? (ctx.price <= z.hi + atrRef * 0.35 && ctx.price >= z.lo - atrRef * 0.2)
      : (ctx.price >= z.lo - atrRef * 0.35 && ctx.price <= z.hi + atrRef * 0.2));
    const hasDirConf = (tk, dSide) => {
      const m = smcMap[tk];
      if (!m) return false;
      const ev = String(m.lastInternalEvent || '');
      return !!((m.grabs && m.grabs.length) || (m.sweeps && m.sweeps.length)
        || (dSide === 1 ? ((m.cisd && m.cisd.plus) || ev.includes('BULL')) : ((m.cisd && m.cisd.minus) || ev.includes('BEAR'))));
    };

    // Anti-Lawan Arus: hanya boleh ikut zona lawan jika sideways/range atau ada CHoCH terkonfirmasi (jangan flip dari 1 sweep kecil melawan tren utama)
    let candMain = findBestZoneForDir(dir);
    const candOpp = findBestZoneForDir(-dir);
    const oppMap = candOpp ? smcMap[candOpp.tf] : null;
    const oppChoch = oppMap && String(oppMap.lastInternalEvent || '').includes('CHoCH');
    if (forcedNewsDir) { dir = forcedNewsDir; candMain = findBestZoneForDir(dir); }
    else if (candOpp && (isSideways || oppChoch) && isInsideOrNear(candOpp.zone, -dir) && hasDirConf(candOpp.tf, -dir) && (!candMain || !isInsideOrNear(candMain.zone, dir))) {
      dir = -dir;
      candMain = candOpp;
    }

    let pickedZone = candMain ? candMain.zone : null;
    let pickedTf = candMain ? candMain.tf : refineTfs[0];
    let pickedKind = candMain ? candMain.kind : 'SMC Structure';
    let behindIdm = candMain ? candMain.behindIdm : false;

    const execMap = smcMap[pickedTf] || refMap;
    const hasSweepOrCisd = !!(execMap && ((execMap.grabs && execMap.grabs.length) || (execMap.sweeps && execMap.sweeps.length) || (dir === 1 ? (execMap.cisd && execMap.cisd.plus) : (execMap.cisd && execMap.cisd.minus))));
    const badExtreme = (dir === -1 && isDiscount && !hasSweepOrCisd) || (dir === 1 && isPremium && !hasSweepOrCisd);

    let orderType = 'LIMIT';
    const minPullback = Math.max(ctx.pip * 5, atrRef * 0.25);
    let entry = f(ctx.price - dir * Math.min(maxZoneDist * 0.45, minPullback)), sl;
    let invEdgeUsed = NaN, invLabelUsed = pickedKind, bufUsedPx = 0;
    if (pickedZone) {
      const edgePx = f(dir === 1 ? pickedZone.hi : pickedZone.lo);
      const midPx = f((pickedZone.lo + pickedZone.hi) / 2);
      const validSide = (px) => dir === 1 ? (px < ctx.price - ctx.pip * 2) : (px > ctx.price + ctx.pip * 2);
      if (validSide(edgePx) && Math.abs(edgePx - ctx.price) <= maxZoneDist) {
        entry = edgePx;
      } else if (validSide(midPx) && Math.abs(midPx - ctx.price) <= maxZoneDist) {
        entry = midPx;
      }
      let invEdge = dir === 1 ? pickedZone.lo : pickedZone.hi;
      invLabelUsed = pickedKind;
      invEdgeUsed = f(invEdge);
      const baseDist = Math.abs(entry - invEdge);
      const slBuf = Math.max(baseDist * 0.15, ctx.pip * 3);
      bufUsedPx = slBuf;
      const rawSl = dir === 1 ? (invEdge - slBuf) : (invEdge + slBuf);
      const dSl = Math.abs(entry - rawSl);
      const psDet = (typeof __m !== 'undefined' && __m['lib/framework-manual.js'] && __m['lib/framework-manual.js'].pairSpec)
        ? __m['lib/framework-manual.js'].pairSpec(ctx.symbol, ctx.price, ctx.pip, style)
        : null;
      const minD = style === 'Scalping'
        ? Math.max(atrRef * 0.65, ctx.symbol === 'XAUUSD' ? ctx.pip * 25 : (ctx.symbol === 'BTCUSD' ? ctx.pip * 120 : ctx.pip * 10))
        : style === 'Intraday'
          ? Math.max(atrRef * 1.15, (ctx.symbol === 'XAUUSD' ? ctx.pip * 45 : (ctx.symbol === 'BTCUSD' ? ctx.pip * 220 : ctx.pip * 16)) * sessMult)
          : Math.max(psDet ? psDet.slMin : atrRef * 1.2, atrRef * 1.0, ctx.pip * 12);
      const bOf = (m) => !m ? 0 : (m.swingTrend === 'BULLISH' ? 1 : m.swingTrend === 'BEARISH' ? -1 : 0);
      const inD = bOf(smcMap.M15) || bOf(smcMap.H1);
      const swD = bOf(smcMap.H1) || bOf(smcMap.H4);
      const scCounter = style === 'Scalping' && ((inD !== 0 && dir !== inD) || (swD !== 0 && dir !== swD));
      const inCounter = style === 'Intraday' && (swD !== 0 && dir !== swD);
      const h1Sp = (mCtx.h1Range && mCtx.h1Range.span > 0) ? mCtx.h1Range.span : 0;
      const minDSwing = style === 'Swing' && h1Sp > 0 ? Math.max(minD, h1Sp * 0.12) : minD;
      const maxDSwing = h1Sp > 0 ? Math.max(minDSwing * 1.35, Math.min(Math.max(atrRef * 4.0, h1Sp * 0.35), h1Sp * 0.45)) : atrRef * 4.0;
      const maxD = style === 'Swing' ? maxDSwing : style === 'Intraday' ? (atrRef * 3.0) : (atrRef * 2.2);
      const finalD = Math.min(maxD, Math.max(minDSwing, dSl));
      sl = f(entry - dir * finalD);
    } else {
      const finalD = Math.max(atrRef * 1.4, ctx.pip * 12);
      sl = f(entry - dir * finalD);
    }


    const r = Math.abs(entry - sl);
    const sigStr = dir === 1 ? 'BUY' : 'SELL';
    const d1Bias = smcMap.D1 ? smcMap.D1.swingTrend : 'NETRAL';
    const isCounter = (dir === 1 && d1Bias === 'BEARISH') || (dir === -1 && d1Bias === 'BULLISH');
    const inOteDir = (dir === 1 && inBullOTE) || (dir === -1 && inBearOTE);
    const stylePrefix = style === 'Swing' ? 'Swing H1/H4' : style === 'Intraday' ? 'Intraday M15' : 'Scalping M5';
    const scenarioDesc = isSideways
      ? (orderType === 'MARKET' ? 'Pantulan Batas Range Sideways (Eksekusi Aktif)' : 'Limit Pantulan Zona Kuat Range Sideways')
      : orderType === 'MARKET'
        ? (hasSweepOrCisd ? 'Liquidity Sweep + CISD Execution' : inOteDir ? 'Fibonacci OTE + Zona POI Bounce' : (m5RunningDir === dir ? 'Kontinuitas Harga Berjalan' : (isCounter ? 'Counter-Trend Rebound Terkonfirmasi' : 'Pro-Trend Structure Execution')))
        : (inOteDir ? 'Pullback Fibonacci OTE (0.618–0.786)' : (isCounter ? 'Counter-Trend Rebound ke POI' : (behindIdm ? 'Pullback Sweep IDM → Continuation' : 'Limit Zona Kuat Searah Struktur')));
    const invDesc = Number.isFinite(invEdgeUsed)
      ? `Invalidasi ${invLabelUsed} @ ${invEdgeUsed} + buffer 15% (${f(bufUsedPx)} / ${Number((bufUsedPx / ctx.pip).toFixed(1))} pip) → SL ${sl}`
      : (dir === 1 ? `Close ${pickedTf} tembus di bawah ${sl}` : `Close ${pickedTf} tembus di atas ${sl}`);
    // v290: fallback semua style TP RR tetap 1:1 / 1:1.5 / 1:2.
    const tp1Px = f(entry + dir * r * 1.0);
    const tp2Px = f(entry + dir * r * 1.5);
    const tp3Px = f(entry + dir * r * 2.0);
    const tpDesc = `TP1 (1:1) ${tp1Px} | TP2 (1:1.5) ${tp2Px} | TP3 (1:2) ${tp3Px}`;
    const moveDirTxt = dir === 1 ? 'berpeluang melanjutkan dorongan naik menuju area likuiditas atas' : 'berpeluang melanjutkan tekanan turun menuju area likuiditas bawah';
    const steps = buildSmcSummarySteps(dir, `Kesimpulan: Market ${moveDirTxt}. Eksekusi ${sigStr} ${orderType} @ ${entry} pada ${pickedKind} | ${invDesc} | ${tpDesc}.`, { pickedKind, orderType });
    return {
      signal: sigStr,
      dir,
      orderType,
      entry,
      sl,
      tp1: tp1Px,
      tp2: tp2Px,
      tp3: tp3Px,
      conviction: pickedZone ? (behindIdm ? 62 : 58) : 45,
      setup_kind: pickedZone ? (pickedTf === 'M1' || pickedTf === 'M5' && style !== 'Scalping' ? 'PANTULAN_LTF' : 'ZONA_UTAMA') : 'FALLBACK',
      setup_label: pickedZone ? 'Zona Utama' : 'Fallback',
      neutralBounce,
      setup: `[FALLBACK RULE-BASED] ${stylePrefix} · ${scenarioDesc} · ${pickedKind}`,
      reason: `[FALLBACK RULE-BASED — AI tidak menghasilkan sinyal valid] Skenario (${stylePrefix}): ${scenarioDesc} pada area ${pickedKind}${neutralBounce ? ' (bias netral, pantulan terdekat)' : ''}. Eksekusi ${sigStr} ${orderType} @ ${entry}. ${invDesc}, target TP1 ${tp1Px} (1:1).`,
      reasonEn: `Scenario (${stylePrefix}): ${scenarioDesc} at ${pickedKind}. Execute ${sigStr} ${orderType} @ ${entry}, structural SL ${sl}.`,
      thinking_steps: steps,
    };
  };

  const _sharedTtlSec = style === 'Swing' ? 1800 : style === 'Intraday' ? 900 : 300;
  const _sharedBucket = Math.floor(Date.now() / (_sharedTtlSec * 1000));
  // Cache hasil AI di memori worker (tidak memakai KV). Berbagi antar user di instance yang sama.
const __sharedMem = globalThis.__sharedMem || (globalThis.__sharedMem = new Map());
const _sharedKey = `sig_shared_v1:${ctx.symbol}:${style}:${_sharedBucket}${newsSetupOn ? ':news' + forcedNewsDir : ''}`;
  let aiRes = null;
  let usedAi = false; // true hanya jika hasil berasal dari AI (bukan fallback engine)
  let aiErr = null;
  const _skipShared = !!(forceFresh || !ctx.receiverVerified || (reqBody && (reqBody.bypassCache || reqBody.nocache)) || (reqBody && reqBody.audit));
  if (!_skipShared) {
    try {
      const __hitM = __sharedMem.get(_sharedKey);
      const _cachedSig = (__hitM && Date.now() < __hitM.exp) ? __hitM.val : null;
      const _cAi = _cachedSig && _cachedSig.aiRes ? _cachedSig.aiRes : null;
      if (_cAi && Number.isFinite(_cAi.entry) && Number.isFinite(_cAi.sl) && Number.isFinite(_cAi.tp1)) {
        const _px = Number(ctx.price);
        const _slHit = _cAi.signal === 'BUY' ? (_px <= _cAi.sl) : (_px >= _cAi.sl);
        const _tpHit = _cAi.signal === 'BUY' ? (_px >= _cAi.tp1) : (_px <= _cAi.tp1);
        const _drifted = Math.abs(_px - Number(_cAi.entry)) > atrRef * 1.5;
        const _sharedAgeMs = Date.now() - (Number(_cachedSig.ts) || 0);
        const _sharedFreshMs = style === 'Swing' ? 900000 : style === 'Intraday' ? 300000 : 120000;
        if (!_slHit && !_tpHit && !_drifted && _cachedSig.usedAi && _sharedAgeMs >= 0 && _sharedAgeMs <= _sharedFreshMs) { aiRes = _cAi; usedAi = true; } // v288: shared cache hanya AI sangat baru
      }
    } catch {}
  }
  if (!aiRes) {
    const __audit = reqBody && reqBody.audit ? reqBody.audit : null;
    if (__audit) {
      payloadAI.audit_mode = {
        catatan_guard: String(__audit.note || '').slice(0, 600),
        sinyal_awal: { signal: __audit.original?.signal, entry: __audit.original?.entry, sl: __audit.original?.sl, tp1: __audit.original?.tp1 },
      };
    }
    const __t0 = Date.now();
    // v287: cap payload ditegakkan sebelum tool-loop/AI; payloadChars adalah
    // ukuran JSON final yang benar-benar dikirim (target <30000 scalping).
    const __payloadCap = style === 'Swing' ? 23000 : style === 'Intraday' ? 19000 : 15000; // v289
    __timing.payloadChars = capPayloadChars(payloadAI, __payloadCap);
    __timing.payloadCap = __payloadCap;
    __timing.promptChars = SYS_SIGNAL.length;
    let aiRaw = null;
    if (!__audit && String(process.env.AI_TOOL_MODE || 'off').toLowerCase() === 'on') { // v280: tool-loop multi-ronde default mati, payload sudah lengkap
      aiRaw = await aiToolLoop(SYS_SIGNAL + AI_TOOL_SUFFIX, payloadAI, aiToolDefs(), makeAiToolExec(ctx, d, smcMap, f), Math.floor(SCAN_BUDGET_MS * 0.7)).catch(() => null);
      if (aiRaw) delete aiRaw.__toolCalls;
    }
    if (!aiRaw) aiRaw = await aiJson(__audit ? SYS_SIGNAL + SYS_AUDIT_SUFFIX : SYS_SIGNAL, payloadAI, Math.max(4000, SCAN_BUDGET_MS - (Date.now() - __t0)), { maxTokens: __audit ? 3500 : 6000, reasoningEffort: 'low' }); // v287: ruang reasoning+JSON, 1400 terpotong live
    __timing.aiMs = Date.now() - __t0;
    aiErr = aiRaw ? null : lastAiErr;
    aiRes = guardManualAI_v255(aiRaw, mCtx, style, smcMap, marketMapPayload, { pdh, pdl, pivot_levels, poolsSummary, proTrendConsensus: ctx.receiverVerified ? (reqBody && reqBody.proTrendConsensus) : null });
    if (aiRaw && !aiRes && !aiErr) aiErr = { status: 'guard-reject', stage: 'ai-guard', model: LOCKED_MODEL, msg: 'AI menjawab tetapi signal tidak valid: ' + String(aiRaw.signal || aiRaw.direction || '(kosong)').slice(0, 40) };
    // WAIT dilarang: jika AI tetap menjawab WAIT, pakai fallback deterministik (entry tetap ada).
    if (aiRes) usedAi = true;
    if (!aiRes) {
      aiRes = buildDeterministicTvSmc(); // FALLBACK ENGINE (rule-based), bukan AI
    }
    try {
      if (ctx.receiverVerified && usedAi) { // v281: hanya hasil AI yang masuk shared cache
        if (__sharedMem.size > 500) { for (const [k, v] of __sharedMem) if (Date.now() > v.exp) __sharedMem.delete(k); }
        __sharedMem.set(_sharedKey, { val: { aiRes, usedAi, ts: Date.now() }, exp: Date.now() + _sharedTtlSec * 1000 });
      }
    } catch {}
    try { console.log(JSON.stringify({ tag: 'signalz-receiver', symbol: ctx.symbol, style, model: usedAi ? LOCKED_MODEL : null, timing: __timing, fallback: !usedAi, verified: !!ctx.receiverVerified, dataQuality: ctx.dataQuality || null })); } catch {}
  }

  // ===== SETUP NEWS: entry wajib ada, arah mengikuti macro =====
  // 1) Setup yang melawan bias macro diganti dengan setup searah macro.
  // 2) Entry selalu LIMIT pullback (tidak kejar spike); lebih dalam pada 15 menit pertama setelah rilis.
  const _htfRegimeInfo = v269ClassifyHtfRegime({ style, smcMap, newsPhase: ctx.newsPhase, atrRef, price: ctx.price, pdh, pdl });
  let _activeRuleId = 'STANDARD';
  let _activeZoneId = null;
  let _activeRiskTier = 'NORMAL';
  let _syncAudit = null;

  if (ctx.newsPhase && newsSetupOn) {
    const npx = ctx.newsPhase;
    const nd = v269DecideNewsReleaseSetup({
      symbol: ctx.symbol, price: ctx.price, pip: ctx.pip, dec: ctx.dec, pipScale: ctx.pipScale,
      atrRef, macroBias: newsBiasTxt, liveZones: ctx.liveZones || [],
      fallbackZones: v269CollectFallbackZones(marketMapPayload, ['M15', 'H1', 'H4']),
      bounceZones: v269CollectBounceAreas({ marketMapPayload, smcMap, extraLevels, dir: forcedNewsDir || 1, price: ctx.price, allowedTfs: ['M5', 'M15', 'H1', 'H4'], pip: ctx.pip, atrRef }),
      liveLiq: ctx.serverLiq || buildServerLiq(d, ctx.price),
      smcMap, newsPhase: npx, d
    });
    _activeRuleId = nd.rule_id;
    _activeZoneId = nd.zone_id;
    _activeRiskTier = nd.riskTier || 'HIGH';
    if (!nd.zone || !Number.isFinite(Number(nd.entry))) {
      // Tidak ada zona news terverifikasi: pertahankan sinyal terkuat non-news, label jujur.
      aiRes = { ...aiRes, setup_kind: 'NEWS_STRATEGY', setup_label: 'News Strategy', conviction: Math.min(Number(aiRes.conviction) || 45, 52), reason: `[NEWS STRATEGY] Zona news terverifikasi tidak tersedia; memakai setup terkuat yang ada. ` + (aiRes.reason || '') };
    } else {
    const whenId = npx.minutesToNews >= 0 ? `${npx.minutesToNews} menit lagi` : `${Math.abs(npx.minutesToNews)} menit setelah rilis`;
    const whenEn = npx.minutesToNews >= 0 ? `in ${npx.minutesToNews} min` : `${Math.abs(npx.minutesToNews)} min after release`;
    const _orderLbl = nd.orderType === 'MARKET' ? 'NOW' : 'LIMIT';
    aiRes = {
      ...aiRes,
      signal: nd.signal,
      dir: nd.dir,
      orderType: nd.orderType,
      entry: nd.entry,
      sl: nd.sl,
      tp1: nd.tp1,
      tp2: nd.tp2,
      tp3: nd.tp3,
      rule_id: nd.rule_id,
      zone_id: nd.zone_id,
      zone_lo: nd.zone_lo,
      zone_hi: nd.zone_hi,
      riskTier: nd.riskTier,
      entryMode: nd.orderType === 'MARKET' ? 'NOW_HIGH_RISK' : 'CE_50',
      setup_kind: 'NEWS_STRATEGY', setup_label: 'News Strategy',
      conviction: nd.riskTier === 'HIGH_RISK' ? 45 : nd.riskTier === 'HIGH' ? 52 : 58,
      entry_model: nd.rule_id,
      setup: `News Strategy · NEWS ${npx.currency || 'USD'} · ${nd.signal} ${_orderLbl} · ${nd.rule_id}`,
      reason: `[NEWS STRATEGY] [${nd.rule_id}] NEWS ${npx.title} (${whenId}): ${nd.signal} ${_orderLbl} @ ${nd.entry} | SL ${nd.sl} | TP1 ${nd.tp1} | TP2 ${nd.tp2} | TP3 ${nd.tp3}. ${nd.noteId} ${(npx.events || []).map(e => `${e.title}: forecast ${e.forecast} vs previous ${e.previous}${e.previousRevised ? ' (revisi ' + e.previousRevised + ')' : ''} vs actual ${e.actualAvailable ? e.actual : 'belum tersedia'}`).join('; ')}. ${ctx.spread ? 'Spread terukur ' + ctx.spread.spreadPips + ' pip saat plan dibuat.' : 'Spread belum terukur.'} Pakai lot kecil, spread bisa melebar.`,
      reasonEn: `[${nd.rule_id}] NEWS ${npx.title} (${whenEn}): ${nd.signal} ${_orderLbl} @ ${nd.entry} | SL ${nd.sl} | TP1 ${nd.tp1} | TP2 ${nd.tp2} | TP3 ${nd.tp3}. ${nd.noteEn} ${(npx.events || []).map(e => `${e.title}: forecast ${e.forecast} vs previous ${e.previous} vs actual ${e.actualAvailable ? e.actual : 'not yet available'}`).join('; ')}. ${ctx.spread ? 'Measured spread ' + ctx.spread.spreadPips + ' pips at plan creation.' : 'Spread not measured.'} Use small size, spread may widen.`,
      thinking_steps: [
        `1. Sesi & Jendela News (${npx.title} | ${whenId}): Mode Intraday News Release aktif, semua client dikunci ke setup yang sama.`,
        `2. Makro Live & Fundamental: ${__actualBias ? 'Actual vs forecast pasca-rilis menentukan bias ' + newsBiasTxt + ' (' + __actualBias.eventsUsed + ' event).' : 'Prioritas DXY H1 live (' + (liveFundBias || 'NETRAL') + ')' + (fredBias ? ' | FRED pendukung (' + fredBias + ')' : '') + ' → bias ' + newsBiasTxt + '.'} Event: ${(npx.events || []).map(e => e.title + ' fc ' + e.forecast + '/prev ' + e.previous + '/actual ' + (e.actualAvailable ? e.actual : 'belum tersedia')).join('; ')}.`,
        `3. Likuiditas server (candle M15/H1/H4) & Zona terverifikasi (${nd.zone.tf} ${nd.zone.side}): ${nd.zone_lo.toFixed(ctx.dec)}–${nd.zone_hi.toFixed(ctx.dec)} [${nd.zone_id}].`,
        `4. Aturan News [${nd.rule_id}]: ${nd.noteId}`,
        `5. Hasil & Eksekusi: ${nd.signal} ${_orderLbl} @ ${nd.entry} | SL ${nd.sl} | TP1 ${nd.tp1} | TP2 ${nd.tp2} | TP3 ${nd.tp3} (Risk ${nd.riskPips} pip · ${nd.riskTier}).`
      ],
      thinking_steps_en: [
        `1. Session & News Window (${npx.title} | ${whenEn}): Intraday News Release mode active, locked identically across all clients.`,
        `2. Live Macro & Fundamentals: Priority live DXY H1 (${liveFundBias || 'NEUTRAL'})${fredBias ? ` | supporting FRED (${fredBias})` : ''} → bias ${newsBiasTxt}.`,
        `3. Liquidity & Chart-Z Zone (${nd.zone.tf} ${nd.zone.side}): ${nd.zone_lo.toFixed(ctx.dec)}–${nd.zone_hi.toFixed(ctx.dec)} [${nd.zone_id}].`,
        `4. News Rule [${nd.rule_id}]: ${nd.noteEn}`,
        `5. Execution: ${nd.signal} ${_orderLbl} @ ${nd.entry} | SL ${nd.sl} | TP1 ${nd.tp1} | TP2 ${nd.tp2} | TP3 ${nd.tp3} (Risk ${nd.riskPips} pip · ${nd.riskTier}).`
      ],
    };
    _syncAudit = { single_source: 'smc_live_zones', zone_id: nd.zone_id, inside_zone: nd.orderType === 'LIMIT' ? (nd.entry > nd.zone_lo && nd.entry < nd.zone_hi) : true, htf_regime: _htfRegimeInfo.regime, rule_id: nd.rule_id };
    }
  }

  if (style === 'Scalping' && !newsSetupOn) {
    const gate = scalpAreaGate(aiRes, ctx, marketMapPayload, atrRef, forcedNewsDir);
    if (gate.ok) {
      aiRes = gate.ai;
    } else {
      const _sDir = String(aiRes.signal || '').toUpperCase() === 'SELL' ? -1 : 1;
      const _cfgS = v269StyleCfg('Scalping');
      const _escFb = v269CollectFallbackZones(marketMapPayload, _cfgS.allowedTfs);
      const _escBounce = v269CollectBounceAreas({ marketMapPayload, smcMap, extraLevels, dir: _sDir, price: ctx.price, allowedTfs: _cfgS.bounceTfs, pip: ctx.pip, atrRef });
      const _esc = v269ResolveSingleSourceZone({ liveZones: ctx.liveZones || [], fallbackZones: _escFb, bounceZones: _escBounce, liveLiq: ctx.liveLiq || [], dir: _sDir, price: ctx.price, style: 'Scalping', pip: ctx.pip, atrRef });
      const _planS = _esc.zone ? v269ComputeTradePlan({ dir: _sDir, orderType: 'LIMIT', entry: _esc.entry, zone: _esc.zone, slBufferPx: atrRef * _cfgS.atrBuf, rr: _cfgS.rr, dec: ctx.dec, pip: ctx.pip, pipScale: ctx.pipScale, atrRef, style: 'Scalping' }) : null;
      if (!_planS) { aiRes = { ...aiRes, setup_kind: 'FALLBACK', setup_label: 'Fallback', conviction: Math.min(Number(aiRes.conviction) || 45, 48) }; }
      else {
      _activeRuleId = _esc.rule_id || 'NEXT_ZONE';
      _activeZoneId = _esc.zone_id;
      const _sSrcTxt = _esc.source === 'BOUNCE_AREA' ? `Area Pantulan ${_esc.zone.kind} (${_esc.zone.tf})` : (_esc.source === 'MARKET_MAP' ? 'Worker market_map' : 'Chart-Z smc_live_zones');
      const _sOrderLbl = _planS.orderType === 'MARKET' ? 'NOW' : 'LIMIT';
      const _sSetup = `${_esc.setup_label} · Scalping · ${_esc.zone.tf} ${_esc.zone.kind || (_esc.zone.side === 'demand' ? 'Demand' : 'Supply')} [${_activeRuleId}] (${_esc.lo.toFixed(ctx.dec)}–${_esc.hi.toFixed(ctx.dec)})`;
      const _sSumId = `${_planS.signal} ${_sOrderLbl} @ ${_planS.entry} | SL ${_planS.sl} (${_planS.riskPips} pip) | TP1 ${_planS.tp1} | TP2 ${_planS.tp2} | TP3 ${_planS.tp3} (Sumber: ${_sSrcTxt}).`;
      const _sSumEn = `${_planS.signal} ${_sOrderLbl} @ ${_planS.entry} | SL ${_planS.sl} (${_planS.riskPips} pip) | TP1 ${_planS.tp1} | TP2 ${_planS.tp2} | TP3 ${_planS.tp3} (Source: ${_sSrcTxt}).`;
      aiRes = {
        ...aiRes, ..._planS, rule_id: _activeRuleId, zone_id: _esc.zone_id, zone_lo: _esc.lo, zone_hi: _esc.hi, entryMode: 'CE_50',
        setup: _sSetup,
        reason: `[${_activeRuleId}] Scalping (${_htfRegimeInfo.label}): Mengambil titik tengah area ${_esc.zone.tf} (${_esc.lo.toFixed(ctx.dec)}–${_esc.hi.toFixed(ctx.dec)}) dari ${_sSrcTxt}. Eksekusi ${_sSumId}`,
        reasonEn: `[${_activeRuleId}] Scalping (${_htfRegimeInfo.label}): Using midpoint of ${_esc.zone.tf} area (${_esc.lo.toFixed(ctx.dec)}–${_esc.hi.toFixed(ctx.dec)}) from ${_sSrcTxt}. Execute ${_sSumEn}`,
        thinking_steps: v269SyncThinkingSteps(aiRes.thinking_steps, 'id', _sSumId),
        thinking_steps_en: v269SyncThinkingSteps(aiRes.thinking_steps_en, 'en', _sSumEn),
        setup_kind: _esc.setup_kind, setup_label: _esc.setup_label, zone_strength: _esc.zone_strength, entry_out_of_bounds: _esc.entry_out_of_bounds,
      };
      }
    }
  }

  const buildFallbackSteps = () => {
    const _srcLbl = (reqBody && reqBody.chartZDirect) ? 'Chart-Z Live' : 'Worker Feed';
    const out = [
      `1. Sesi Berjalan (${sess ? sess.key : 'GLOBAL'} | Volatilitas ${volLabel} | Sumber ${_srcLbl}): Membaca candle OHLC live terbaru dan range sesi berjalan.`,
      fundamentalCtx ? `2. Update Fundamental & Makro: ${fundamentalCtx.promptText}` : '2. Update Fundamental & Makro: Data makro netral/tidak tersedia; fokus penuh pada struktur harga.',
      '3. Teknikal Top-Down (D1 -> M1 + Pivot/PDH-PDL):'
    ];
    for (const tfKey of ['D1', 'H4', 'H1', 'M30', 'M15', 'M5', 'M1']) {
      const m = smcMap[tfKey];
      if (!m) continue;
      const dOB = (m.internalDemandOB && m.internalDemandOB[0]) || (m.swingDemandOB && m.swingDemandOB[0]);
      const sOB = (m.internalSupplyOB && m.internalSupplyOB[0]) || (m.swingSupplyOB && m.swingSupplyOB[0]);
      const obTxt = aiRes.signal === 'BUY'
        ? (dOB ? `Demand OB ${dOB.lo}–${dOB.hi}` : 'belum ada Demand OB fresh')
        : (sOB ? `Supply OB ${sOB.lo}–${sOB.hi}` : 'belum ada Supply OB fresh');
      out.push(`${tfKey}: Swing ${m.swingTrend} (${m.lastSwingEvent}) · Internal ${m.internalTrend} (${m.lastInternalEvent}) · ${m.priceZone} · ${obTxt}.`);
    }
    const _ifThen = aiRes.signal === 'BUY'
      ? `Jika harga bertahan di atas ${aiRes.sl} dan reclaim ${aiRes.entry}, lanjut ke TP1 ${aiRes.tp1}; batal jika close menembus di bawah ${aiRes.sl}.`
      : `Jika harga bertahan di bawah ${aiRes.sl} dan reject ${aiRes.entry}, lanjut ke TP1 ${aiRes.tp1}; batal jika close menembus di atas ${aiRes.sl}.`;
    out.push(`4. Re-Analis Korelasi & /red-team (${style} vs HTF & Makro | Harga Running ${f(ctx.price)}): Bias makro ${fundamentalCtx ? fundamentalCtx.bias : 'NETRAL'}; zona pullback ${aiRes.signal} ${aiRes.orderType} dicek ulang terhadap momentum candle terbaru.`);
    out.push(`5. Hasil & Kesimpulan [${_activeRuleId} | ${_htfRegimeInfo.label}${_activeZoneId ? ' | ' + _activeZoneId : ''}]: ${aiRes.signal} ${aiRes.orderType} @ ${aiRes.entry} | SL ${aiRes.sl} | TP1 ${aiRes.tp1} | TP2 ${aiRes.tp2} | TP3 ${aiRes.tp3}. ${_ifThen}`);
    return out;
  };

  const buildFallbackStepsEn = () => {
    const out = [
      `1. Active Session (${sess ? sess.key : 'GLOBAL'} | Volatility ${volLabel}): Checking session liquidity and candle range.`,
      fundamentalCtx ? `2. Fundamental & Macro Update: ${fundamentalCtx.promptTextEn || fundamentalCtx.promptText}` : '2. Fundamental & Macro Update: Neutral macro backdrop; focusing on price structure.',
      '3. Technical Top-Down (D1 -> M5 + Pivot/PDH-PDL):'
    ];
    for (const tfKey of ['D1', 'H4', 'H1', 'M15', 'M5']) {
      const m = smcMap[tfKey];
      if (!m) continue;
      out.push(`${tfKey}: Swing ${m.swingTrend} | Internal ${m.internalTrend} | ${m.priceZone}.`);
    }
    out.push(`4. Correlation Re-Analysis (${style} vs HTF & Macro | Live ${f(ctx.price)}): Macro bias ${fundamentalCtx ? fundamentalCtx.bias : 'NEUTRAL'}; ${aiRes.signal} ${aiRes.orderType} aligned at key pullback zone.`);
    out.push(`5. Result & Conclusion: ${aiRes.signal} ${aiRes.orderType} @ ${aiRes.entry} | SL ${aiRes.sl} | TP1 ${aiRes.tp1} | TP2 ${aiRes.tp2} | TP3 ${aiRes.tp3}.`);
    return out;
  };
  // thinkingSteps computed AFTER atomic CE 50% sync so narrative matches entry/SL/TP 100%

  // Atomic single-source CE 50% sync (technical non-news LIMIT setups) — recalculates SL/TP1-3/riskPips atomically
  if (!newsSetupOn && String(aiRes.orderType || '').toUpperCase() === 'LIMIT' && (aiRes.signal === 'BUY' || aiRes.signal === 'SELL')) {
    try {
      const __dirCE = aiRes.signal === 'BUY' ? 1 : -1;
      const __cfgCE = v269StyleCfg(style);
      const __fbCE = v269CollectFallbackZones(marketMapPayload, __cfgCE.allowedTfs);
      const __bounceCE = v269CollectBounceAreas({ marketMapPayload, smcMap, extraLevels, dir: __dirCE, price: Number(ctx.price), allowedTfs: __cfgCE.bounceTfs, pip: ctx.pip, atrRef });
      const __zRes = v269ResolveSingleSourceZone({ liveZones: ctx.liveZones || [], fallbackZones: __fbCE, bounceZones: __bounceCE, liveLiq: ctx.liveLiq || [], dir: __dirCE, price: Number(ctx.price), style, pip: ctx.pip, atrRef, preferredEntry: Number(aiRes.entry) });
      const __planCE = __zRes.zone ? v269ComputeTradePlan({ dir: __dirCE, orderType: 'LIMIT', entry: __zRes.entry, zone: __zRes.zone, slBufferPx: atrRef * __cfgCE.atrBuf, rr: __cfgCE.rr, dec: ctx.dec, pip: ctx.pip, pipScale: ctx.pipScale, atrRef, style }) : null;
      if (!__planCE) throw new Error('no verified zone candidate');
      const __finalRule = _activeRuleId === 'NEXT_ZONE' ? 'NEXT_ZONE' : __zRes.rule_id;
      const __zSrcTxt = __zRes.source === 'BOUNCE_AREA'
        ? `Area Pantulan Struktural ${__zRes.zone.kind} (${__zRes.zone.tf})`
        : (__zRes.source === 'MARKET_MAP' ? 'Worker market_map' : (__zRes.source === 'CHARTZ_LIVE' ? 'Chart-Z smc_live_zones' : 'Fallback Struktur Ekstrem'));
      const __zSideId = __zRes.zone.side === 'demand' ? 'Demand' : 'Supply';
      const __zTfLbl = __zRes.zone.tf || __cfgCE.primaryTf;
      const __zKindLbl = __zRes.zone.kind || 'ZONE';
      const __zRangeTxt = `${__zRes.lo.toFixed(ctx.dec)}–${__zRes.hi.toFixed(ctx.dec)}`;
      const __rrTxt = `1:${__cfgCE.rr[0]} / 1:${__cfgCE.rr[1]} / 1:${__cfgCE.rr[2]}`;
      const __orderLblCE = __planCE.orderType === 'MARKET' ? 'NOW' : 'LIMIT';
      const __escNoteId = __zRes.escalated ? ` (eskalasi NEXT_ZONE dari ${__cfgCE.primaryTf} → ${__zTfLbl})` : '';
      const __escNoteEn = __zRes.escalated ? ` (NEXT_ZONE escalation ${__cfgCE.primaryTf} → ${__zTfLbl})` : '';
      const __liqNoteId = __zRes.behindLiquidity && __zRes.unswept_liq ? ` Likuiditas ${__zRes.unswept_liq.side} @ ${Number(__zRes.unswept_liq.p).toFixed(ctx.dec)} belum tersapu → LIMIT menunggu sweep di balik likuiditas.` : '';
      const __liqNoteEn = __zRes.behindLiquidity && __zRes.unswept_liq ? ` Unswept ${__zRes.unswept_liq.side} @ ${Number(__zRes.unswept_liq.p).toFixed(ctx.dec)} → LIMIT placed behind liquidity to wait for sweep.` : '';
      const __sumId = `${__planCE.signal} ${__orderLblCE} di CE 50% @ ${__planCE.entry} | SL ${__planCE.sl} (${__planCE.riskPips} pip) | TP1 ${__planCE.tp1} | TP2 ${__planCE.tp2} | TP3 ${__planCE.tp3} (Sumber: ${__zSrcTxt}).`;
      const __sumEn = `${__planCE.signal} ${__orderLblCE} at CE 50% @ ${__planCE.entry} | SL ${__planCE.sl} (${__planCE.riskPips} pip) | TP1 ${__planCE.tp1} | TP2 ${__planCE.tp2} | TP3 ${__planCE.tp3} (Source: ${__zSrcTxt}).`;
      aiRes = {
        ...aiRes,
        ...__planCE,
        entryMode: __zRes.source === 'BOUNCE_AREA' ? 'BOUNCE_AREA' : 'CE_50',
        ceZone: { lo: __zRes.lo, hi: __zRes.hi, tf: __zTfLbl, zone_id: __zRes.zone_id, source: __zRes.source },
        rule_id: __finalRule,
        zone_id: __zRes.zone_id,
        setup: `${__zRes.setup_label} · ${style} · ${__zTfLbl} ${__zKindLbl}${__zRes.source === 'BOUNCE_AREA' ? ' [BOUNCE]' : ' CE 50%'}${__zRes.escalated ? ' [NEXT_ZONE]' : ''} (${__zRangeTxt})`,
        setup_kind: __zRes.setup_kind, setup_label: __zRes.setup_label, zone_strength: __zRes.zone_strength, zone_touches: __zRes.zone_touches, entry_out_of_bounds: __zRes.entry_out_of_bounds,
        reason: `[${__finalRule}] Skenario (${style} ${__zTfLbl} · ${_htfRegimeInfo.label}): ${__zSideId} ${__zKindLbl} ${__zTfLbl} (${__zRangeTxt})${__escNoteId} dari ${__zSrcTxt}.${__liqNoteId} Eksekusi ${__planCE.signal} ${__orderLblCE} @ ${__planCE.entry}. Invalidasi di luar area + buffer ATR → SL ${__planCE.sl} (${__planCE.riskPips} pip). Target RR (${__rrTxt}): TP1 ${__planCE.tp1} | TP2 ${__planCE.tp2} | TP3 ${__planCE.tp3}.`,
        reasonEn: `[${__finalRule}] Scenario (${style} ${__zTfLbl} · ${_htfRegimeInfo.label}): ${__zSideId} ${__zKindLbl} ${__zTfLbl} (${__zRangeTxt})${__escNoteEn} from ${__zSrcTxt}.${__liqNoteEn} Execute ${__planCE.signal} ${__orderLblCE} @ ${__planCE.entry}. Invalidation beyond area + ATR buffer → SL ${__planCE.sl} (${__planCE.riskPips} pip). Targets RR (${__rrTxt}): TP1 ${__planCE.tp1} | TP2 ${__planCE.tp2} | TP3 ${__planCE.tp3}.`,
        thinking_steps: v269SyncThinkingSteps(aiRes.thinking_steps, 'id', __sumId),
        thinking_steps_en: v269SyncThinkingSteps(aiRes.thinking_steps_en, 'en', __sumEn),
      };
      _activeRuleId = __finalRule;
      _activeZoneId = __zRes.zone_id;
      _syncAudit = { single_source: __zRes.source === 'BOUNCE_AREA' ? 'bounce_area_real' : (__zRes.source === 'MARKET_MAP' ? 'market_map' : 'smc_live_zones'), zone_id: __zRes.zone_id, inside_zone: (__planCE.entry > __zRes.lo && __planCE.entry < __zRes.hi), htf_regime: _htfRegimeInfo.regime, rule_id: __finalRule };
    } catch (e) { console.error('[CE50-v269] gagal', e && e.message); }
  }
  // ===== v279 PENAJAMAN: fatal -> ganti kandidat alternatif dulu =====
  // Always-signal tetap: setup fatal tidak diterbitkan dengan peringatan saja
  // selama ada kandidat lain (zona utama lebih dekat / TF lanjutan / pantulan
  // LTF) yang lolos cek fatal. Hanya bila semua fatal, kandidat paling tidak
  // fatal diterbitkan berlabel jujur. News Strategy tidak diganti setup-nya,
  // tetapi SL-nya sudah melewati batas aman ATR di v269ComputeTradePlan.
  if (!newsSetupOn && (aiRes.signal === 'BUY' || aiRes.signal === 'SELL')) {
    try {
      const _dirS = aiRes.signal === 'BUY' ? 1 : -1;
      const _cfgS2 = v269StyleCfg(style);
      const _fatal0 = v279FatalIssues({ dir: _dirS, entry: aiRes.entry, sl: aiRes.sl, tp1: aiRes.tp1, price: Number(ctx.price), style, atrRef, pip: ctx.pip, orderType: aiRes.orderType });
      if (_fatal0.length && String(aiRes.orderType || 'LIMIT').toUpperCase() === 'LIMIT') {
        const _fbS = v269CollectFallbackZones(marketMapPayload, _cfgS2.allowedTfs);
        const _boS = v269CollectBounceAreas({ marketMapPayload, smcMap, extraLevels, dir: _dirS, price: Number(ctx.price), allowedTfs: _cfgS2.bounceTfs, pip: ctx.pip, atrRef });
        const _resS = v269ResolveSingleSourceZone({ liveZones: ctx.liveZones || [], fallbackZones: _fbS, bounceZones: _boS, liveLiq: ctx.liveLiq || [], dir: _dirS, price: Number(ctx.price), style, pip: ctx.pip, atrRef });
        let _best = null;
        for (const _cand of (_resS.candidates || [])) {
          const _plan = v269ComputeTradePlan({ dir: _dirS, orderType: 'LIMIT', entry: _cand.entry, zone: _cand.zone, slBufferPx: atrRef * _cfgS2.atrBuf, rr: _cfgS2.rr, dec: ctx.dec, pip: ctx.pip, pipScale: ctx.pipScale, atrRef, style });
          if (!_plan) continue;
          const _iss = v279FatalIssues({ dir: _dirS, entry: _plan.entry, sl: _plan.sl, tp1: _plan.tp1, price: Number(ctx.price), style, atrRef, pip: ctx.pip, orderType: 'LIMIT' });
          const _score = _iss.length * 100 + Math.abs(_plan.entry - Number(ctx.price)) / Math.max(atrRef, ctx.pip);
          if (!_best || _score < _best.score) _best = { cand: _cand, plan: _plan, issues: _iss, score: _score };
          if (_iss.length === 0) break;
        }
        if (_best && _best.issues.length < _fatal0.length) {
          const _c = _best.cand, _pl = _best.plan;
          const _srcTxt = _c.source === 'BOUNCE_AREA' ? 'Area Pantulan Struktural' : 'Worker market_map';
          const _rangeTxt = `${_c.lo.toFixed(ctx.dec)}–${_c.hi.toFixed(ctx.dec)}`;
          const _sumId = `${_pl.signal} LIMIT @ ${_pl.entry} | SL ${_pl.sl} (${_pl.riskPips} pip) | TP1 ${_pl.tp1} | TP2 ${_pl.tp2} | TP3 ${_pl.tp3} (Sumber: ${_srcTxt}).`;
          const _sumEn = `${_pl.signal} LIMIT @ ${_pl.entry} | SL ${_pl.sl} (${_pl.riskPips} pip) | TP1 ${_pl.tp1} | TP2 ${_pl.tp2} | TP3 ${_pl.tp3} (Source: ${_srcTxt}).`;
          aiRes = {
            ...aiRes, ..._pl,
            entryMode: _c.source === 'BOUNCE_AREA' ? 'BOUNCE_AREA' : 'CE_50',
            ceZone: { lo: _c.lo, hi: _c.hi, tf: _c.zone.tf, zone_id: _c.zone_id, source: _c.source },
            rule_id: _c.rule_id, zone_id: _c.zone_id,
            setup: `${_c.setup_label} · ${style} · ${_c.zone.tf} ${_c.zone.kind || 'ZONE'}${_c.source === 'BOUNCE_AREA' ? ' [BOUNCE]' : ' CE 50%'} (${_rangeTxt})`,
            setup_kind: _c.setup_kind, setup_label: _c.setup_label,
            zone_strength: _c.zone_strength, zone_touches: _c.zone_touches,
            entry_out_of_bounds: _c.entry_out_of_bounds, entry_dist_atr: _c.entry_dist_atr,
            reason: `[PENAJAMAN] Setup awal gugur fatal (${_fatal0.join('; ')}), diganti kandidat alternatif terkuat ${_c.setup_label} ${_c.zone.tf} (${_rangeTxt}) dari ${_srcTxt}. Eksekusi ${_sumId}`,
            reasonEn: `[SHARPENED] Initial setup failed fatal checks (${_fatal0.join('; ')}), replaced by strongest alternative ${_c.setup_label} ${_c.zone.tf} (${_rangeTxt}) from ${_srcTxt}. Execute ${_sumEn}`,
            thinking_steps: v269SyncThinkingSteps(aiRes.thinking_steps, 'id', _sumId),
            thinking_steps_en: v269SyncThinkingSteps(aiRes.thinking_steps_en, 'en', _sumEn),
            sharpenedFromFatal: _fatal0, fatalIssues: _best.issues,
          };
          _activeRuleId = _c.rule_id; _activeZoneId = _c.zone_id;
        } else {
          aiRes.fatalIssues = _fatal0;
        }
      } else if (_fatal0.length) {
        aiRes.fatalIssues = _fatal0;
      }
      // SL masih di bawah batas aman (mis. jalur MARKET/fallback): lebarkan ke
      // batas aman ATR dan hitung ulang TP RR style, bukan hanya diperingatkan.
      const _riskNow = Math.abs(Number(aiRes.entry) - Number(aiRes.sl));
      const _slMinNow = v279SlSafeMin(style, atrRef, ctx.pip);
      if (_riskNow > 0 && _riskNow < _slMinNow) {
        const _rrS = _cfgS2.rr;
        aiRes.sl = f(Number(aiRes.entry) - _dirS * _slMinNow);
        aiRes.tp1 = f(Number(aiRes.entry) + _dirS * _slMinNow * _rrS[0]);
        aiRes.tp2 = f(Number(aiRes.entry) + _dirS * _slMinNow * _rrS[1]);
        aiRes.tp3 = f(Number(aiRes.entry) + _dirS * _slMinNow * _rrS[2]);
        aiRes.slWidenedToSafeMin = true;
        aiRes.fatalIssues = v279FatalIssues({ dir: _dirS, entry: aiRes.entry, sl: aiRes.sl, tp1: aiRes.tp1, price: Number(ctx.price), style, atrRef, pip: ctx.pip, orderType: aiRes.orderType });
      }
    } catch (e) { console.error('[v279-sharpen] gagal', e && e.message); }
  }
  // ===== v278 FINALIZER KETELITIAN ALWAYS-SIGNAL =====
  // Satu titik penyesuaian conviction/label/dinding sebelum kartu & teks dibuat.
  {
    const _dirF = aiRes.signal === 'BUY' ? 1 : -1;
    const _cfgF = v269StyleCfg(style);
    let _conv = Number(aiRes.conviction);
    if (!Number.isFinite(_conv) || _conv <= 0) _conv = 42;
    const _pen = [];
    const _htfTrends = (_cfgF.htfRef || []).map(tf => smcMap && smcMap[tf] ? String(smcMap[tf].swingTrend || '').toUpperCase() : '');
    const _htfDir = _htfTrends.includes('BULLISH') && !_htfTrends.includes('BEARISH') ? 1 : _htfTrends.includes('BEARISH') && !_htfTrends.includes('BULLISH') ? -1 : 0;
    const _mmBias = marketMapPayload && marketMapPayload.bias ? marketMapPayload.bias : null;
    const _mmDir = _mmBias && _mmBias.dir === 'bull' ? 1 : _mmBias && _mmBias.dir === 'bear' ? -1 : 0;
    const _macroDirF = /BULL/.test(String(newsBiasTxt || '')) ? 1 : /BEAR/.test(String(newsBiasTxt || '')) ? -1 : 0;
    aiRes.counterTrend = !!(aiRes.counterTrend || (_htfDir !== 0 && _dirF !== _htfDir) || (_mmDir !== 0 && Math.abs(Number(_mmBias.score || 0)) >= 0.3 && _dirF !== _mmDir));
    aiRes.counterMacro = _macroDirF !== 0 && _dirF !== _macroDirF;
    if (aiRes.counterTrend) { _conv -= 12; _pen.push('counter-trend HTF -12'); }
    if (aiRes.counterMacro) { _conv -= 8; _pen.push('counter-macro -8'); }
    if (!usedAi) { _conv = Math.min(_conv, 62); _pen.push('fallback rule-based maks 62'); }
    if (aiRes.setup_kind === 'PANTULAN_LTF') { _conv = Math.min(_conv - 6, 62); _pen.push('pantulan LTF maks 62'); }
    if (aiRes.setup_kind === 'NEWS_STRATEGY') { _conv = Math.min(_conv, 60); _pen.push('news strategy maks 60'); }
    if (aiRes.setup_kind === 'FALLBACK') { _conv = Math.min(_conv, 55); _pen.push('fallback maks 55'); }
    if (Number.isFinite(Number(aiRes.zone_strength)) && Number(aiRes.zone_strength) < 45) { _conv -= 10; _pen.push('zona lemah -10'); }
    if (Number(aiRes.zone_touches) >= 2) { _conv -= 6; _pen.push('zona tersentuh >=2x -6'); }
    if (aiRes.entry_out_of_bounds) { _conv -= 6; _pen.push('jarak entry di luar batas style -6'); }
    if (Array.isArray(aiRes.sharpenedFromFatal) && aiRes.sharpenedFromFatal.length) { _conv -= 4; _pen.push('setup awal fatal diganti kandidat alternatif -4'); }
    if (aiRes.slWidenedToSafeMin) _pen.push('SL dilebarkan ke batas aman ATR');
    if (Array.isArray(aiRes.fatalIssues) && aiRes.fatalIssues.length) { _conv -= 12; _pen.push('fatal tersisa (semua kandidat fatal): ' + aiRes.fatalIssues.join(', ') + ' -12'); }
    if (aiRes.convictionMissing) _pen.push('conviction AI hilang, dipakai 42');
    if (ctx.newsPhase && ctx.newsPhase.calendarKnown === false && !newsSetupOn) { _conv -= 4; _pen.push('kalender news tidak diketahui -4'); aiRes.calendarUnknown = true; }
    const _oc = ctx.recentOutcome;
    if (_oc && _oc.dir === aiRes.signal && String(_oc.out || '').startsWith('SL') && Date.now() - Number(_oc.t || 0) < 4 * 3600000) { _conv -= 8; _pen.push('arah sama baru SL <4 jam -8'); aiRes.recentSlSameDir = true; }
    // v290 SATU SUMBER TP: paksa TP RR 1:1 / 1:1.5 / 1:2 dari entry-SL final
    // untuk semua jalur SignalZ (AI/fallback/news/pantulan/CE/penajaman),
    // sebelum kartu, teks, chart, dan history dibuat dari level yang sama.
    {
      const _riskRR = Math.abs(Number(aiRes.entry) - Number(aiRes.sl));
      if (_riskRR > 0 && Number.isFinite(Number(aiRes.entry))) {
        aiRes.tp1 = f(Number(aiRes.entry) + _dirF * _riskRR * 1);
        aiRes.tp2 = f(Number(aiRes.entry) + _dirF * _riskRR * 1.5);
        aiRes.tp3 = f(Number(aiRes.entry) + _dirF * _riskRR * 2);
        aiRes.tpRr = [1, 1.5, 2];
        aiRes.rr = [1, 1.5, 2];
      }
    }
    // Dinding zona lawan dari market_map: hanya peringatan/penalti, TP tidak dipotong.
    try {
      const _wantOpp = _dirF === 1 ? 'supply' : 'demand';
      let _wall = null;
      if (marketMapPayload && marketMapPayload.tf) {
        for (const tk of Object.keys(marketMapPayload.tf)) {
          const mt = marketMapPayload.tf[tk]; if (!mt || !mt.zona) continue;
          for (const z of [...(mt.zona.di_dalam || []), ...(mt.zona.di_bawah || []), ...(mt.zona.di_atas || [])]) {
            if (!z || z.peran !== _wantOpp || (z.kekuatan || 0) < 55) continue;
            const edge = _dirF === 1 ? Number(z.bawah) : Number(z.atas);
            if (!Number.isFinite(edge) || (_dirF === 1 ? edge <= aiRes.entry : edge >= aiRes.entry)) continue;
            if (_wall == null || Math.abs(edge - aiRes.entry) < Math.abs(_wall - aiRes.entry)) _wall = edge;
          }
        }
      }
      if (_wall != null && (_dirF === 1 ? _wall < aiRes.tp3 : _wall > aiRes.tp3)) {
        aiRes.tpWallCapped = false;
        aiRes.tpWallWarning = true; aiRes.tpWallPx = f(_wall);
        _conv -= 5; _pen.push('dinding zona lawan sebelum TP3 -5 (TP tetap RR 1:1/1:1.5/1:2)');
      }
    } catch {}
    // Validasi market_map dipakai sungguhan (isu geometri/zona, bukan RR tetap).
    try {
      if (marketMapPayload && typeof mmValidateSignal === 'function') {
        const _v = mmValidateSignal({ arah: aiRes.signal, orderType: aiRes.orderType, entry: aiRes.entry, sl: aiRes.sl, tp1: aiRes.tp1, tp2: aiRes.tp2, tp3: aiRes.tp3 }, { ...marketMapPayload, harga: Number(ctx.price) });
        const _issues = (_v.issues || []).filter(x => !/RR/.test(x));
        aiRes.mmValidation = { ok: _issues.length === 0, issues: _issues };
        if (_issues.length) { _conv -= 6; _pen.push('validasi market_map: ' + _issues[0] + ' -6'); }
      }
    } catch {}
    aiRes.conviction = Math.max(35, Math.min(92, Math.round(_conv)));
    aiRes.convictionPenalties = _pen;
    if (!aiRes.setup_kind) { aiRes.setup_kind = usedAi ? 'ZONA_UTAMA' : 'FALLBACK'; aiRes.setup_label = usedAi ? 'Zona Utama' : 'Fallback'; }
    // v279: satu label utama + penanda terpisah jelas (bukan dobel membingungkan).
    const _labels = [aiRes.setup_label];
    if (aiRes.counterTrend) _labels.push('Counter-Trend');
    if (!usedAi && aiRes.setup_kind !== 'FALLBACK') _labels.push('Sumber: Fallback');
    if (Array.isArray(aiRes.fatalIssues) && aiRes.fatalIssues.length) _labels.push('Fatal Tersisa');
    aiRes.setupLabels = [...new Set(_labels.filter(Boolean))];
    // v279: ketelitian + conviction numerik selalu tampil utuh (baris sendiri di kartu).
    const _penTxt = _pen.length ? _pen.join('; ') : 'tanpa penalti';
    if (aiRes.reason && !String(aiRes.reason).includes('[KETELITIAN]')) {
      aiRes.reason = String(aiRes.reason) + ` [KETELITIAN] ${aiRes.setupLabels.join(' · ')} · conviction ${aiRes.conviction}/100 (${_penTxt}).`;
    }
    if (aiRes.reasonEn && !String(aiRes.reasonEn).includes('[PRECISION]')) {
      aiRes.reasonEn = String(aiRes.reasonEn) + ` [PRECISION] ${aiRes.setupLabels.join(' · ')} · conviction ${aiRes.conviction}/100 (${_penTxt}).`;
    }
  }
  const thinkingStepsId = (Array.isArray(aiRes.thinking_steps) && aiRes.thinking_steps.length >= 4)
    ? aiRes.thinking_steps
    : buildFallbackSteps();
  const thinkingStepsEn = (Array.isArray(aiRes.thinking_steps_en) && aiRes.thinking_steps_en.length >= 4)
    ? aiRes.thinking_steps_en
    : buildFallbackStepsEn();
  const _chartZSource = (reqBody && reqBody.chartSource === 'CHARTZ_LIVE_SMC') ? 'CHARTZ_LIVE_SMC' : ((reqBody && reqBody.chartZDirect) ? 'CHARTZ_LIVE_BRIDGE' : 'WORKER_FEED');
  const _scanTf = String((reqBody && reqBody.scanTf) || '');
  const __lvlFinal = { entry: aiRes.entry, sl: aiRes.sl, tp1: aiRes.tp1, tp2: aiRes.tp2, tp3: aiRes.tp3, dec: ctx.dec };
  const thinkingStepsIdSync = thinkingStepsId.map(x => syncReasonLevels(x, __lvlFinal));
  const thinkingStepsEnSync = thinkingStepsEn.map(x => syncReasonLevels(x, __lvlFinal));
  const thinkingSteps = ctx.lang === 'en' ? thinkingStepsEnSync : thinkingStepsIdSync;
  const riskDist = Math.abs(aiRes.entry - aiRes.sl);
  const riskPips = Math.max(1, Math.round((riskDist / ctx.pip) * ctx.pipScale));
  const prob = estimateProbability(aiRes.conviction);
  const lvl = aiRes.conviction >= 75 ? 'HIGH' : aiRes.conviction >= 55 ? 'MEDIUM' : 'LOW';
  const rawReasonId = aiRes.reason || `${aiRes.setup || 'SMC Setup'} di area likuiditas kunci dengan SL struktural di ${aiRes.sl}.`;
  const rawReasonEn = aiRes.reasonEn || rawReasonId;
  const sessCardName = sess ? `${sess.key} (${sess.wib} WIB)` : 'GLOBAL';
  const reasonId = formatReasoningCard({
    signal: aiRes.signal, orderType: aiRes.orderType, entry: aiRes.entry, sl: aiRes.sl,
    tp1: aiRes.tp1, tp2: aiRes.tp2, tp3: aiRes.tp3, style,
    sessName: sessCardName, fundCtx: fundamentalCtx, newsPhase: ctx.newsPhase || null, newsAutoStyle: !!ctx.newsAutoStyle, summaryText: rawReasonId, lang: 'id'
  });
  // v283: diagnosa AI sebagai field terstruktur wajib tampil di kartu bila fallback,
  // tidak bergantung ekor teks reason (yang bisa ditimpa story/preReason).
  const __aiDiagnosis = usedAi ? null : {
    stage: (aiErr && aiErr.stage) || 'worker',
    status: (aiErr && aiErr.status) != null ? aiErr.status : 'fallback',
    message: (aiErr && aiErr.msg) || 'AI tidak menjawab; sinyal fallback rule-based diterbitkan (always-signal).',
    model: (aiErr && aiErr.model) || LOCKED_MODEL,
    aiMs: __timing.aiMs ?? null,
    payloadChars: __timing.payloadChars ?? null,
    promptChars: __timing.promptChars ?? null,
    keyEnv: (aiErr && aiErr.keyEnv) || null,
    keysTried: (aiErr && aiErr.keysTried) ?? null,
    keyAttempts: (aiErr && aiErr.keyAttempts) || [],
    reasoningEffort: (aiErr && aiErr.reasoningEffort) || 'low',
    base: (aiErr && aiErr.base) || AI_BASE,
  };
  const __aiDiag = usedAi ? '' : ('\n[AI-DIAGNOSA] ' + [__aiDiagnosis.stage, __aiDiagnosis.status, __aiDiagnosis.message, 'model ' + __aiDiagnosis.model, __aiDiagnosis.aiMs != null ? 'aiMs ' + __aiDiagnosis.aiMs : null, __aiDiagnosis.payloadChars != null ? 'payload ' + __aiDiagnosis.payloadChars + ' char' : null, __aiDiagnosis.keyAttempts && __aiDiagnosis.keyAttempts.length ? 'kunci gagal: ' + __aiDiagnosis.keyAttempts.join(', ') : null].filter(Boolean).join(' · '));
  const reasonEn = formatReasoningCard({
    signal: aiRes.signal, orderType: aiRes.orderType, entry: aiRes.entry, sl: aiRes.sl,
    tp1: aiRes.tp1, tp2: aiRes.tp2, tp3: aiRes.tp3, style,
    sessName: sessCardName, fundCtx: fundamentalCtx, newsPhase: ctx.newsPhase || null, newsAutoStyle: !!ctx.newsAutoStyle, summaryText: rawReasonEn, lang: 'en'
  });

  const sigObj = norm3TP({
    signal: aiRes.signal,
    orderType: aiRes.orderType,
    fill: aiRes.orderType === 'MARKET' ? 'NOW' : 'LIMIT',
    status: aiRes.orderType === 'MARKET' ? 'RUNNING' : 'PENDING',
    state: aiRes.orderType === 'MARKET' ? 'CONFIRMED' : 'LIMIT_PLACED',
    entryMode: aiRes.orderType === 'MARKET' ? 'NOW' : 'PULLBACK',
    symbol: ctx.symbol,
    pair: ctx.symbol,
    dec: ctx.dec,
    pip: ctx.pip,
    style,
    entry: aiRes.entry,
    entryPrice: aiRes.entry,
    sl: aiRes.sl,
    tp1: aiRes.tp1,
    tp2: aiRes.tp2,
    tp3: aiRes.tp3,
    tp4: null,
    tp5: null,
    tpCount: 3,
    zoneMode: 'single',
    riskPips,
    cancelDistPips: Math.max(150, Math.round(riskPips * 3.5)),
    pipDisplayScale: ctx.pipScale,
    conviction: aiRes.conviction,
    setup_kind: aiRes.setup_kind || null,
    setup_label: aiRes.setup_label || null,
    setupLabels: aiRes.setupLabels || [],
    counterTrend: !!aiRes.counterTrend,
    counterMacro: !!aiRes.counterMacro,
    convictionPenalties: aiRes.convictionPenalties || [],
    fatalIssues: aiRes.fatalIssues || [],
    sharpenedFromFatal: aiRes.sharpenedFromFatal || [],
    entryDistAtr: aiRes.entry_dist_atr != null ? aiRes.entry_dist_atr : null,
    calendarUnknown: !!aiRes.calendarUnknown,
    tpWallCapped: false, tpWallWarning: !!aiRes.tpWallWarning, tpWallPx: aiRes.tpWallPx != null ? aiRes.tpWallPx : null, tpRr: [1, 1.5, 2], rr: [1, 1.5, 2],
    convictionLevel: lvl,
    confidence: lvl,
    risk: (aiRes.counterTrend || aiRes.setup_kind === 'NEWS_STRATEGY' || aiRes.conviction < 55) ? 'HIGH' : aiRes.conviction >= 75 ? 'LOW' : 'MEDIUM',
    probability: prob.label,
    probabilityRange: prob,
    riskMultiplier: riskMult(aiRes.conviction),
    setup: aiRes.setup,
    zoneLabel: aiRes.setup,
    zoneNote: reasonId.slice(0, 140),
    scenarioName: aiRes.orderType === 'LIMIT' ? 'SMC Zone Pullback' : 'SMC Structure Execution',
    tpHits: [],
    tpHitCount: 0,
    maxTpHit: 0,
    be: false,
    slBe: null,
    zone: null,
    reason: reasonId + __aiDiag,
    reasonEn,
    reasons: { id: reasonId + __aiDiag, en: reasonEn + __aiDiag },
    thinking_steps: thinkingSteps,
    thinking_steps_i18n: { id: thinkingStepsIdSync, en: thinkingStepsEnSync },
    data_source: _chartZSource,
    scan_target: _chartZSource === 'CHARTZ_LIVE_SMC' ? ('Chart-Z · ' + ctx.symbol + ' · ' + (_scanTf || '-') + ' · SMC') : null,
    candle_counts: {
      d1: Array.isArray(d.d1) ? d.d1.length : 0,
      h4: Array.isArray(d.h4) ? d.h4.length : 0,
      h1: Array.isArray(d.h1) ? d.h1.length : 0,
      m15: Array.isArray(d.m15) ? d.m15.length : 0,
      m5: Array.isArray(d.m5) ? d.m5.length : 0,
      m1: Array.isArray(d.m1) ? d.m1.length : 0,
    },
    timing: { ...__timing, totalMs: Date.now() - __tRun0 },
    reasonSource: usedAi ? 'AI_SMC_MAP' : 'FALLBACK_ENGINE',
    aiReasoning: usedAi,
    ai_used: usedAi,
    ai_model_used: usedAi ? (AI_MODELS[0] || null) : null,
    ai_error: __aiDiagnosis ? { ...__aiDiagnosis, msg: __aiDiagnosis.message } : null,
    aiDiagnosis: __aiDiagnosis,
    audit: reqBody && reqBody.audit ? { status: usedAi ? 'AI_AUDIT' : 'AUDIT_FALLBACK', originalSignal: reqBody.audit.original?.signal || null, originalEntry: reqBody.audit.original?.entry ?? null, note: String(reqBody.audit.note || '').slice(0, 300) } : null,
    createdAt: Date.now(),
    lastTickAt: Date.now(),
    filledAt: aiRes.orderType === 'MARKET' ? Date.now() : null,
    expiresAt: Date.now() + (EXPMS[style] || 18e5),
    rule_id: _activeRuleId,
    zone_id: _activeZoneId,
    htf_regime: _htfRegimeInfo.regime,
    htf_regime_label: _htfRegimeInfo.label,
    riskTier: _activeRiskTier,
    live_area_map: liveAreaMap,
    scenario_simulation: v269BuildScenarioSim({
      signal: aiRes.signal,
      orderType: aiRes.orderType,
      entry: aiRes.entry,
      sl: aiRes.sl,
      tp1: aiRes.tp1,
      tp2: aiRes.tp2,
      tp3: aiRes.tp3,
      price: Number(ctx.price),
      style,
      liveAreaTf: liveAreaMap[style === 'Swing' ? 'H4' : (style === 'Scalping' ? 'M5' : 'M15')] || liveAreaMap.H1,
      dec: ctx.dec,
    }),
    sync_check: _syncAudit || { single_source: 'smc_live_zones', zone_id: _activeZoneId, inside_zone: true, htf_regime: _htfRegimeInfo.regime, rule_id: _activeRuleId },
    source: 'AI_SMC_MAP',
  });
  sigObj.chart = buildChart(sigObj, ctx.pip, ctx.dp, f, style);

  return {
    signal: sigObj,
    facts: {
      symbol: ctx.symbol,
      style,
      status: sigObj.status,
      signal: sigObj.signal,
      entry: sigObj.entry,
      tp1: sigObj.tp1,
      tp3: sigObj.tp3,
      session: sess ? sess.key : null,
      liquidity: poolsSummary[0] ? `${poolsSummary[0].side} @ ${poolsSummary[0].price}` : null,
      biasMode: 'TOP_DOWN_SMC',
      conviction: aiRes.conviction,
      setup: aiRes.setup,
      scenarioName: sigObj.scenarioName,
      preReason: { id: reasonId + __aiDiag, en: reasonEn + __aiDiag, ai: usedAi }, // v283: diagnosa ikut preReason, tidak hilang ditimpa story
    },
  };
}

// ── BOT FULL ALGORITMA TANPA API AI (port lib/bot-core.js, tab Bot saja) ──
// v321 keputusan pemilik 2026-12-31: hierarki TF bot
// Scalping M15 > M5 > M1: bias M15, zona+struktur M5, trigger M1.
// Intraday H4 > H1 > M15: bias H4, zona+struktur H1, trigger M15.
// v322: scalping metode EA struktur LTF (evaluateScalpEaLtf di bawah),
// LTF belum terbentuk = tidak ada sinyal scalping. Intraday tetap v293:
// WAIT dihapus. Area kuat skor >= 70
// tetap sinyal utama; bila tidak ada, bot memberi Kandidat Pantulan Terdekat
// yang ideal/logis (zona OB/FVG/demand/supply terdekat searah bias HTF, atau
// pantulan LTF bila bias netral) berlabel jujur + skor apa adanya < 70.
// LOADING hanya bila data candle benar-benar belum cukup. Tanpa aiJson.
const BOT_ALGO_CFG = {
  minZoneScore: 70,
  minConviction: 65,
  // BUY/SELL NOW (market): hanya momentum kuat + limit tidak realistis.
  now: { minBodyAtr: 1.0, minBodyRatio: 0.6, bosLookback: 10, limitDistAtr: 0.75, maxExtendedAtr: 2.5, minRrTp1: 1.0 },
  // v297: batas jarak entry kandidat dari harga live (x ATR struktur).
  // Zona lebih jauh dari ini dilewati ke kandidat terdekat berikutnya /
  // pantulan LTF; kandidat intraday 650 pip tidak boleh terbit lagi.
  scalping: { biasTf: 'm15', zoneTf: 'm5', structTf: 'm5', triggerTf: 'm1', maxSlPips: 60, minSlPips: 25, maxDistAtr: 2 },
  // v318 evaluasi client: intraday tidak boleh rasa scalping. Range
  // SL/TP intraday XAU 80-240 pip (scalping 20-60); TP mengikuti RR dari
  // risiko yang lebih lebar ini. v321 ATR struktur intraday kini H1
  // (~2x ATR M15), jadi batas jarak 2x ATR H1 setara 4x ATR M15 lama
  // agar kandidat tidak kembali jauh dari harga.
  intraday: { biasTf: 'h4', zoneTf: 'h1', structTf: 'h1', triggerTf: 'm15', maxSlPips: 240, minSlPips: 80, maxDistAtr: 2 },
};
const BOT_ALGO_SL_LIMITS = {
  BTCUSD: { scalping: { minSlPips: 50, maxSlPips: 300 }, intraday: { minSlPips: 200, maxSlPips: 1000 } },
  ETHUSD: { scalping: { minSlPips: 30, maxSlPips: 120 }, intraday: { minSlPips: 120, maxSlPips: 450 } },
};
function botAlgoAtr(rows, period = 14) {
  if (!rows || rows.length < period + 1) return 0;
  const tr = i => Math.max(rows[i].h - rows[i].l, Math.abs(rows[i].h - rows[i - 1].c), Math.abs(rows[i].l - rows[i - 1].c));
  let a = 0;
  for (let i = 1; i <= period; i++) a += tr(i);
  a /= period;
  for (let i = period + 1; i < rows.length; i++) a = (a * (period - 1) + tr(i)) / period;
  return a;
}
function botAlgoTrend(rows, L = 2) {
  rows = (Array.isArray(rows) ? rows : []).filter(c => c && [c.o, c.h, c.l, c.c].every(v => Number.isFinite(Number(v))));
  if (rows.length < L * 2 + 3) return 0;
  let lastH = null, lastL = null, trend = 0;
  // ci = i-L harus >= L agar rows[ci-j] ada (i=L -> rows[-1] crash).
  for (let i = L * 2; i < rows.length; i++) {
    const ci = i - L;
    const c = rows[ci];
    let isH = true, isL = true;
    if (!c) continue;
    for (let j = 1; j <= L; j++) {
      const nb = rows[ci - j], na = rows[ci + j];
      if (!nb || !na) { isH = false; isL = false; break; }
      if (c.h <= nb.h || c.h <= na.h) isH = false;
      if (c.l >= nb.l || c.l >= na.l) isL = false;
    }
    if (isH) lastH = c.h;
    if (isL) lastL = c.l;
    const cur = rows[i];
    if (lastH != null && cur.c > lastH) { trend = 1; lastH = null; }
    else if (lastL != null && cur.c < lastL) { trend = -1; lastL = null; }
  }
  return trend;
}
// v300 limit dinamis: event struktur terakhir (BOS/CHoCH) dari close candle
// TF struktur yang sudah lewat (bukan candle terakhir yang mungkin forming).
function botAlgoStructEvent(rows, L = 2) {
  rows = (Array.isArray(rows) ? rows : []).filter(c => c && [c.o, c.h, c.l, c.c].every(v => Number.isFinite(Number(v))));
  if (rows.length < L * 2 + 4) return null;
  let lastH = null, lastL = null, trend = 0, ev = null;
  for (let i = L * 2; i < rows.length - 1; i++) {
    const ci = i - L, c = rows[ci];
    let isH = true, isL = true;
    for (let j = 1; j <= L; j++) {
      const nb = rows[ci - j], na = rows[ci + j];
      if (!nb || !na) { isH = false; isL = false; break; }
      if (c.h <= nb.h || c.h <= na.h) isH = false;
      if (c.l >= nb.l || c.l >= na.l) isL = false;
    }
    if (isH) lastH = c.h;
    if (isL) lastL = c.l;
    const cur = rows[i];
    if (lastH != null && cur.c > lastH) { ev = { type: trend === -1 ? 'CHoCH' : 'BOS', dir: 1, level: lastH, at: Number(cur.t) || null }; trend = 1; lastH = null; }
    else if (lastL != null && cur.c < lastL) { ev = { type: trend === 1 ? 'CHoCH' : 'BOS', dir: -1, level: lastL, at: Number(cur.t) || null }; trend = -1; lastL = null; }
  }
  return ev;
}
// v302 dinamis struktur berjalan (luruskan keputusan pemilik): tiap scan
// setup adalah area valid terdekat dari struktur/harga terbaru, arah buy
// atau sell mengikuti struktur baru itu. Limit pending lama diganti bila
// areanya sudah tidak relevan: reversal terkonfirmasi (CANCEL-REVERSAL),
// jarak melewati batas (DIGANTI-JARAK), atau struktur baru terkonfirmasi
// membentuk area terdekat baru yang material lebih dekat (DIGANTI-STRUKTUR,
// termasuk arah sama). BUY/SELL NOW terkonfirmasi tidak diturunkan jadi
// limit dan tidak ditahan limit pending lama. Anti flip-flop: geseran entry
// <0.5 ATR / area sama dipertahankan; ganti area butuh konfirmasi struktur
// atau jarak berlebih. Sinyal RUNNING tidak pernah diganti di sini.
function botDynamicDecision(oldSig, setup, price) {
  if (!oldSig || oldSig.status !== 'PENDING' || (oldSig.execution || 'LIMIT') === 'NOW') return null;
  if (!setup || !setup.signal) return null;
  const newDir = setup.signal === 'BUY' ? 1 : -1;
  const oldDir = oldSig.signal === 'BUY' ? 1 : -1;
  const atr = Number(setup.atrStruct) || Number(oldSig.atrStruct) || 0;
  const px = Number(price) || Number(setup.price) || 0;
  if (!(atr > 0) || !(px > 0)) return null;
  const maxDistAtr = Number(setup.maxDistAtr) || Number(oldSig.maxDistAtr) || 3;
  const oldDistAtr = Math.abs(px - Number(oldSig.entry)) / atr;
  const newDistAtr = setup.execution === 'NOW' ? 0 : Math.abs(px - Number(setup.entry)) / atr;
  const shiftAtr = Math.abs(Number(setup.entry) - Number(oldSig.entry)) / atr;
  const newScore = Number(setup.score != null ? setup.score : (setup.area && setup.area.score)) || 0;
  const oldScore = Number(oldSig.score != null ? oldSig.score : (oldSig.area && oldSig.area.score)) || 0;
  const ev = setup.structEvent;
  const structConfirm = Number(setup.structDir) === newDir && ev && Number(ev.dir) === newDir && (ev.type === 'CHoCH' || ev.type === 'BOS');
  const biasAligned = Number(setup.biasDir) === newDir;
  const nowConfirmed = setup.execution === 'NOW' && (structConfirm || biasAligned) && (!setup.momentum || setup.momentum.strong !== false);
  const awayAtr = oldDir * (px - Number(oldSig.entry)) / atr;
  const parts = [];
  if (structConfirm) parts.push(ev.type + ' TF struktur searah ' + setup.signal + ' (close tembus ' + ev.level + ')');
  if (biasAligned) parts.push('bias HTF searah ' + (newDir > 0 ? 'BULLISH' : 'BEARISH'));
  let label = null;
  // v318 evaluasi client (sinyal pindah-pindah): anti flip-flop
  // diperketat. Limit pending yang baru terbit tidak diganti hanya
  // karena scan berikutnya melihat area sedikit berbeda: umur minimum
  // scalping 10 mnt / intraday 30 mnt, kecuali NOW terkonfirmasi,
  // reversal CHoCH/BOS area kuat, atau jarak sudah jauh melewati batas.
  // DIGANTI-STRUKTUR butuh geseran >=1x ATR dan area baru >=1x ATR
  // lebih dekat + skor >=50; DIGANTI-JARAK memakai hysteresis
  // +0.5x ATR agar batas tidak bolak-balik; reversal butuh konfirmasi
  // struktur (bias saja tidak cukup kecuali area kuat + menjauh >=1x).
  const ageMs = Date.now() - (Number(oldSig.ts) || 0);
  const minAgeMs = (oldSig.mode === 'intraday' || setup.style === 'Intraday') ? 30 * 60000 : 10 * 60000;
  const young = ageMs >= 0 && ageMs < minAgeMs;
  if (nowConfirmed) {
    label = newDir !== oldDir ? 'CANCEL-REVERSAL' : 'DIGANTI-STRUKTUR';
    parts.push(setup.signal + ' NOW terkonfirmasi struktur/momentum, eksekusi NOW dipertahankan');
  } else if (newDir !== oldDir) {
    const stronger = newScore >= 70 || newScore >= oldScore + 15;
    if (newScore < 50) return null;
    if (!structConfirm && !(biasAligned && newScore >= 70 && awayAtr >= 1)) return null;
    if (awayAtr < 0.8 && !stronger) return null;
    if (young && !(structConfirm && newScore >= 70)) return null;
    label = 'CANCEL-REVERSAL';
    if (awayAtr >= 0.5) parts.push('harga menjauh ' + awayAtr.toFixed(2) + 'x ATR dari limit lama tanpa menjemput');
    if (stronger) parts.push('area struktur baru skor ' + newScore + '/100' + (oldScore ? ' vs lama ' + oldScore + '/100' : ''));
  } else if (oldDistAtr > maxDistAtr + 0.5 && newDistAtr <= maxDistAtr && (!young || oldDistAtr > maxDistAtr * 1.5)) {
    label = 'DIGANTI-JARAK';
    parts.push('jarak limit lama ' + oldDistAtr.toFixed(2) + 'x ATR melewati batas ' + maxDistAtr + 'x ATR, area terdekat baru ' + newDistAtr.toFixed(2) + 'x ATR');
  } else if (!young && structConfirm && shiftAtr >= 1 && newDistAtr <= oldDistAtr - 1 && newScore >= 50) {
    label = 'DIGANTI-STRUKTUR';
    parts.push('struktur berjalan membentuk area terdekat baru ' + newDistAtr.toFixed(2) + 'x ATR dari live vs area lama ' + oldDistAtr.toFixed(2) + 'x ATR, skor ' + newScore + '/100');
  } else return null;
  return { label, reason: label + ': limit ' + oldSig.signal + ' @ ' + oldSig.entry + ' diganti area struktur berjalan ' + setup.signal + ' ' + (setup.execution || 'LIMIT') + ' @ ' + setup.entry + ' — ' + parts.join('; ') + '.', awayAtr: Math.round(awayAtr * 100) / 100, oldDistAtr: Math.round(oldDistAtr * 100) / 100, newDistAtr: Math.round(newDistAtr * 100) / 100, shiftAtr: Math.round(shiftAtr * 100) / 100, biasFlip: biasAligned && newDir !== oldDir, structConfirm, nowConfirmed, newScore, oldScore };
}
function botReversalDecision(oldSig, setup, price) {
  const d = botDynamicDecision(oldSig, setup, price);
  return d && d.label === 'CANCEL-REVERSAL' ? d : null;
}
function botAlgoAreas(rows, dir, price) {
  const a = botAlgoAtr(rows);
  const isDisp = c => {
    const body = Math.abs(c.c - c.o), range = c.h - c.l;
    return a > 0 && range > 0 && body >= a && body / range >= 0.6;
  };
  const areas = [];
  for (let i = 1; i < rows.length; i++) {
    const c = rows[i];
    const bull = c.c > c.o;
    if ((dir > 0 ? bull : !bull) && isDisp(c)) {
      for (let j = i - 1; j >= Math.max(0, i - 6); j--) {
        const p = rows[j];
        if (dir > 0 ? p.c < p.o : p.c > p.o) {
          areas.push({ kind: 'OB', lo: p.l, hi: p.h, i: j, displacement: true });
          break;
        }
      }
    }
    if (i < rows.length - 1) {
      const prev = rows[i - 1], next = rows[i + 1];
      if (dir > 0 && prev.h < next.l) areas.push({ kind: 'FVG', lo: prev.h, hi: next.l, i, displacement: isDisp(c) });
      if (dir < 0 && prev.l > next.h) areas.push({ kind: 'FVG', lo: next.h, hi: prev.l, i, displacement: isDisp(c) });
    }
  }
  return areas
    .map(z => {
      const after = rows.slice(z.i + 1);
      const touches = after.filter(r => r.l <= z.hi && r.h >= z.lo).length;
      const mitigated = after.some(r => dir > 0 ? r.c < z.lo : r.c > z.hi);
      return { ...z, touches, fresh: touches === 0 && !mitigated, mitigated };
    })
    .filter(z => !z.mitigated && (dir > 0 ? z.hi < price : z.lo > price));
}
function botAlgoScore(z, dir, price, rangeHi, rangeLo) {
  let score = 0;
  const reasons = [];
  if (z.fresh) { score += 25; reasons.push('zona fresh, belum tersentuh'); }
  else if (z.touches === 1) { score += 8; reasons.push('zona sudah tersentuh 1x'); }
  if (z.displacement) { score += 20; reasons.push('ada displacement'); }
  if (z.kind === 'OB') { score += 10; reasons.push('order block'); }
  score += 20; reasons.push('searah bias HTF');
  const pos = rangeHi > rangeLo ? (price - rangeLo) / (rangeHi - rangeLo) : 0.5;
  if ((dir > 0 && pos < 0.4) || (dir < 0 && pos > 0.6)) { score += 10; reasons.push(dir > 0 ? 'di area discount' : 'di area premium'); }
  return { score, reasons };
}
// v333 filter dinding HTF (case pemilik 2026-12-31 12:27-12:35 WIB):
// bot terlalu fokus pola (base scalping / kandidat pantulan intraday)
// sampai lupa area OB sell/supply (dan simetris OB buy/demand) HTF di
// depan TP. Semua jenis area HTF berlaku: OB, FVG, dan Supply/Demand
// swing. Dinding kuat = skor >=45, fresh/tersentuh maks 1x, ada
// displacement atau OB (supply/demand swing: sentuhan ekstrem >=2x).
// Sentuh area HTF = mode watch struktur LTF: entry hanya sesudah MSS
// atau Base LTF terkonfirmasi searah reaksi HTF (sentuh supply -> cari
// SELL, sentuh demand -> cari BUY), bukan pola melawan HTF.
function botHtfWallInfo(sources, dir, price, atrStruct, pip) {
  const opp = -dir, walls = [];
  for (const src of (sources || [])) {
    const rows = botCleanCandles(src && src.rows);
    if (rows.length < 30) continue;
    const look = rows.slice(-60);
    const rangeHi = Math.max(...look.map(c => c.h)), rangeLo = Math.min(...look.map(c => c.l));
    const aTf = botAlgoAtr(rows) || atrStruct || pip * 15;
    const areas = botAlgoAreas(rows, opp, opp > 0 ? 1e12 : -1e12)
      .map(z => ({ ...z, score: botAlgoScore(z, opp, price, rangeHi, rangeLo).score - 20 }));
    // Supply/Demand swing HTF: ekstrem range 60 candle yang disentuh >=2x.
    const w = Math.max(0.5 * aTf, 3 * pip);
    if (opp < 0) {
      const touches = look.filter(c => c.h >= rangeHi - 0.25 * aTf).length;
      if (touches >= 2) areas.push({ kind: 'SUPPLY', lo: rangeHi - w, hi: rangeHi, touches, fresh: false, displacement: false, score: 55 });
    } else {
      const touches = look.filter(c => c.l <= rangeLo + 0.25 * aTf).length;
      if (touches >= 2) areas.push({ kind: 'DEMAND', lo: rangeLo, hi: rangeLo + w, touches, fresh: false, displacement: false, score: 55 });
    }
    for (const z of areas) {
      const strong = z.score >= 45 && (z.fresh || z.touches <= 1 || z.kind === 'SUPPLY' || z.kind === 'DEMAND')
        && (z.displacement || z.kind === 'OB' || z.kind === 'SUPPLY' || z.kind === 'DEMAND');
      if (!strong) continue;
      const edge = dir > 0 ? z.lo : z.hi;
      const tol = 0.15 * (atrStruct || aTf);
      walls.push({ kind: z.kind, tf: src.tf, lo: z.lo, hi: z.hi, edge, score: z.score,
        fresh: !!z.fresh, touches: z.touches, roomFromPrice: dir * (edge - price),
        touch: price >= z.lo - tol && price <= z.hi + tol,
        label: (dir > 0 ? 'OB sell/supply HTF ' : 'OB buy/demand HTF ') + z.kind + ' ' + src.tf + ' '
          + Math.round(z.lo * 100) / 100 + '–' + Math.round(z.hi * 100) / 100 + ' skor ' + z.score + '/100' });
    }
  }
  walls.sort((x, y) => x.roomFromPrice - y.roomFromPrice);
  const nearest = walls.find(z => z.roomFromPrice > 0) || null;
  const touch = walls.filter(z => z.touch).sort((x, y) => y.score - x.score)[0] || null;
  return { walls, nearest, touch };
}
function botHtfTouchInfo(sources, price, atrStruct, pip) {
  const supply = botHtfWallInfo(sources, 1, price, atrStruct, pip).touch;
  const demand = botHtfWallInfo(sources, -1, price, atrStruct, pip).touch;
  if (supply && (!demand || supply.score >= demand.score)) return { zone: supply, reactionDir: -1 };
  if (demand) return { zone: demand, reactionDir: 1 };
  return null;
}
function botHtfWallCheck(info, dir, entry, risk, tpDist, pip) {
  const sum = w => w ? { kind: w.kind, tf: w.tf, lo: w.lo, hi: w.hi, edge: w.edge, score: w.score, label: w.label } : null;
  if (info && info.touch) return { blocked: true, kind: 'HTF-TOUCH', wall: sum(info.touch), roomR: 0,
    label: 'harga sentuh ' + info.touch.label + ': mode watch struktur LTF, entry hanya sesudah MSS/Base LTF searah reaksi HTF (' + (dir > 0 ? 'SELL' : 'BUY') + '), pola ' + (dir > 0 ? 'BUY' : 'SELL') + ' melawan HTF ditolak' };
  const w = info && info.nearest;
  if (w) {
    const room = dir * (w.edge - entry);
    if ((room > 0 && room < tpDist) || (entry >= w.lo && entry <= w.hi)) return { blocked: true, kind: 'HTF-WALL', wall: sum(w),
      roomR: Math.round(room / risk * 100) / 100,
      label: (dir > 0 ? 'BUY di bawah ' : 'SELL di atas ') + w.label + ', ruang entry ke dinding '
        + Math.max(0, Math.round(room / pip * 10) / 10) + ' pip (' + Math.round(room / risk * 100) / 100 + 'R) lebih kecil dari TP, TP menembus dinding HTF' };
    return { blocked: false, kind: null, wall: sum(w), roomR: Math.round(room / risk * 100) / 100,
      label: 'dinding HTF terdekat ' + w.label + ' ruang ' + Math.round(room / pip * 10) / 10 + ' pip, TP tidak menembus' };
  }
  return { blocked: false, kind: null, wall: null, roomR: null, label: 'tidak ada dinding OB/FVG/Supply/Demand HTF kuat di depan TP' };
}

function botAlgoMomentum(rows, dir) {
  const a = botAlgoAtr(rows);
  const last = rows && rows[rows.length - 1];
  if (!last || !(a > 0) || rows.length < BOT_ALGO_CFG.now.bosLookback + 2) {
    return { strong: false, displacement: false, bos: false, bodyAtr: 0, bodyRatio: 0, missing: ['data trigger belum cukup'] };
  }
  const body = (last.c - last.o) * dir;
  const range = last.h - last.l;
  const bodyAtr = body / a;
  const bodyRatio = range > 0 ? Math.abs(last.c - last.o) / range : 0;
  const displacement = bodyAtr >= BOT_ALGO_CFG.now.minBodyAtr && bodyRatio >= BOT_ALGO_CFG.now.minBodyRatio;
  const prior = rows.slice(-(BOT_ALGO_CFG.now.bosLookback + 1), -1);
  const bos = dir > 0 ? last.c > Math.max(...prior.map(c => c.h)) : last.c < Math.min(...prior.map(c => c.l));
  const missing = [];
  if (!displacement) missing.push('displacement trigger belum kuat (body ' + bodyAtr.toFixed(2) + 'x ATR, perlu >= ' + BOT_ALGO_CFG.now.minBodyAtr + 'x & body/range >= ' + BOT_ALGO_CFG.now.minBodyRatio + ')');
  if (!bos) missing.push('BOS trigger ' + BOT_ALGO_CFG.now.bosLookback + ' candle belum terjadi');
  return { strong: displacement && bos, displacement, bos, bodyAtr: Math.round(bodyAtr * 100) / 100, bodyRatio: Math.round(bodyRatio * 100) / 100, missing };
}

// v320 pemulihan disiplin 28 Des (tanpa AI paksa/WAIT): konfirmasi candle
// TERTUTUP sweep+pin (framework-bot lama) atau three-candle (bot_3candle
// lama: pola GRR/RGG, body >=0.15 ATR, ATR >=12 pip XAU setara pip).
function botTrigger28(dir, triggerRows, structRows, atrStruct, pip) {
  const closed = r => (Array.isArray(r) && r.length > 1 ? r.slice(0, -1) : []);
  const tr = closed(triggerRows), st = closed(structRows);
  const out = { confirmed:false, sweepPin:false, threeCandle:false, label:'belum ada konfirmasi candle tertutup 28Des' };
  if (tr.length >= 14 && st.length >= 12) {
    const last = tr[tr.length-1], prev = tr[tr.length-2];
    const look = st.slice(-12);
    const swingHi = Math.max(...look.map(c=>c.h)), swingLo = Math.min(...look.map(c=>c.l));
    const body = Math.abs(last.c-last.o);
    const pin = dir>0 ? (last.c>last.o && (Math.min(last.o,last.c)-last.l) > body*1.5)
                      : (last.c<last.o && (last.h-Math.max(last.o,last.c)) > body*1.5);
    const sweep = dir>0 ? (last.l<=swingLo || prev.l<=swingLo) : (last.h>=swingHi || prev.h>=swingHi);
    out.sweepPin = !!(pin && sweep);
  }
  if (st.length >= 3 && atrStruct > 0) {
    const trio = st.slice(-3);
    const pat = trio.map(c=>c.c>c.o?'G':c.c<c.o?'R':'D').join('');
    const bodyOk = trio.every(c=>Math.abs(c.c-c.o) >= 0.15*atrStruct);
    const atrOk = atrStruct/pip >= 12;
    out.threeCandle = !!(((dir>0 && pat==='RGG') || (dir<0 && pat==='GRR')) && bodyOk && atrOk);
    out.pattern = pat;
  }
  out.confirmed = out.sweepPin || out.threeCandle;
  if (out.confirmed) out.label = out.sweepPin ? 'sweep+pin candle tertutup (28Des)' : 'three-candle tertutup (28Des)';
  return out;
}
// v322 keputusan pemilik 2026-12-31: scalping metode EA struktur LTF
// berjalan (M15>M5>M1). Bot tidak menunggu area jauh: bias M15, struktur
// M5 yang sedang terbentuk (BOS/CHoCH/displacement segar), konfirmasi
// candle M1 TERTUTUP (engulfing/pin/sweep+reclaim/three-candle), lalu
// LIMIT pantulan dekat harga di tepi micro-supply/demand (contoh pemilik:
// konfirmasi sell close 4016.58 -> limit 4017, sedikit mantul, bukan sell
// now). BUY/SELL NOW hanya displacement kuat. Harga lanjut tanpa pantul
// melewati batas = batal, baca struktur baru. LTF belum terbentuk = TIDAK
// ADA sinyal scalping apa pun (pengecualian always-signal khusus scalping
// atas keputusan pemilik); panel jujur menunggu pembentukan struktur.
// Intraday H4>H1>M15 tidak diubah sama sekali.
function botClosedRows(rows, tfMs) {
  const r = Array.isArray(rows) ? rows : [];
  if (r.length < 2) return r.slice();
  const last = r[r.length - 1];
  let t = Number(last && last.t) || 0;
  if (t > 0 && t < 1e12) t *= 1000;
  // Candle terakhir masih forming (atau timestamp tidak jelas) -> buang;
  // konfirmasi hanya dari candle yang sudah tertutup.
  if (!(t > 0) || t + tfMs > Date.now() + 5000) return r.slice(0, -1);
  return r.slice();
}
function botScalpStructEvent(rows, L = 2) {
  const r = (Array.isArray(rows) ? rows : []).filter(c => c && [c.o, c.h, c.l, c.c].every(v => Number.isFinite(Number(v))));
  if (r.length < L * 2 + 4) return null;
  let lastH = null, lastL = null, trend = 0, ev = null;
  for (let i = L * 2; i < r.length; i++) {
    const ci = i - L, c = r[ci];
    let isH = true, isL = true;
    for (let j = 1; j <= L; j++) {
      const nb = r[ci - j], na = r[ci + j];
      if (!nb || !na) { isH = false; isL = false; break; }
      if (c.h <= nb.h || c.h <= na.h) isH = false;
      if (c.l >= nb.l || c.l >= na.l) isL = false;
    }
    if (isH) lastH = c.h;
    if (isL) lastL = c.l;
    const cur = r[i];
    if (lastH != null && cur.c > lastH) { ev = { type: trend === -1 ? 'CHoCH' : 'BOS', dir: 1, level: lastH, at: Number(cur.t) || null, idx: i, barsAgo: (r.length - 1) - i }; trend = 1; lastH = null; }
    else if (lastL != null && cur.c < lastL) { ev = { type: trend === 1 ? 'CHoCH' : 'BOS', dir: -1, level: lastL, at: Number(cur.t) || null, idx: i, barsAgo: (r.length - 1) - i }; trend = -1; lastL = null; }
  }
  return ev;
}
function botScalpConfirm(dir, trigClosed, atrM1, pip) {
  const out = { confirmed: false, kind: null, label: 'belum ada konfirmasi candle M1 tertutup', close: null, extreme: null, sweepLevel: null };
  if (!dir || !Array.isArray(trigClosed) || trigClosed.length < 14) return out;
  const last = trigClosed[trigClosed.length - 1], prev = trigClosed[trigClosed.length - 2];
  const body = Math.abs(last.c - last.o), range = Math.max(last.h - last.l, pip);
  const tol = pip * 0.5;
  const prior = trigClosed.slice(-13, -1);
  const swingHi = Math.max(...prior.map(c => c.h)), swingLo = Math.min(...prior.map(c => c.l));
  const sweepReclaim = dir > 0
    ? (last.l < swingLo && last.c > swingLo && last.c > last.o)
    : (last.h > swingHi && last.c < swingHi && last.c < last.o);
  const engulfing = dir > 0
    ? (prev.c < prev.o && last.c > last.o && last.o <= prev.c + tol && last.c >= prev.o - tol && body >= 0.3 * atrM1)
    : (prev.c > prev.o && last.c < last.o && last.o >= prev.c - tol && last.c <= prev.o + tol && body >= 0.3 * atrM1);
  const wick = dir > 0 ? Math.min(last.o, last.c) - last.l : last.h - Math.max(last.o, last.c);
  const pin = (dir > 0 ? last.c > last.o : last.c < last.o) && wick > body * 1.5 && wick >= range * 0.45;
  const trio = trigClosed.slice(-3);
  const pat = trio.map(c => c.c > c.o ? 'G' : c.c < c.o ? 'R' : 'D').join('');
  const three = ((dir > 0 && pat === 'RGG') || (dir < 0 && pat === 'GRR'))
    && trio.every(c => Math.abs(c.c - c.o) >= 0.15 * atrM1);
  if (sweepReclaim) { out.kind = 'SWEEP_RECLAIM'; out.label = 'sweep+reclaim candle M1 tertutup'; out.sweepLevel = dir > 0 ? swingLo : swingHi; }
  else if (engulfing) { out.kind = 'ENGULFING'; out.label = 'engulfing candle M1 tertutup'; }
  else if (pin) { out.kind = 'PIN'; out.label = 'pin rejection candle M1 tertutup'; }
  else if (three) { out.kind = 'THREE_CANDLE'; out.label = 'three-candle M1 tertutup (' + pat + ')'; }
  out.confirmed = !!out.kind;
  out.close = last.c;
  out.extreme = dir > 0
    ? Math.min(last.l, prev.l, out.sweepLevel != null ? out.sweepLevel : Infinity)
    : Math.max(last.h, prev.h, out.sweepLevel != null ? out.sweepLevel : -Infinity);
  return out;
}

// v325 klasifikasi skenario scalping (keputusan pemilik 2026-12-31).
// Prioritas WAJIB: DROP/RALLY > REVERSAL > REJECTION > KOREKSI >
// RETRACEMENT > KONTINUITAS. dir=arah sinyal, struktur M5 tertutup,
// bias M15, trigger M1 tertutup. Intraday tidak memakai ini (null).
function botClassifyScalpScenario({ dir, bias, struct, structEvent, structClosed, trigClosed, price, atrM5, atrM1 }) {
  const rows = clean(structClosed);
  const trig = clean(trigClosed);
  const atr = Number(atrM5) || 0;
  const atr1 = Number(atrM1) || 0;
  const labels = { DROP: 'Drop', RALLY: 'Rally', REVERSAL: 'Reversal', REJECTION: 'Rejection', KOREKSI: 'Koreksi', RETRACEMENT: 'Retracement', KONTINUITAS: 'Kontinuitas' };
  const last6 = rows.slice(-6);
  const leg = rows.slice(-30);
  const extreme = leg.length ? (dir > 0 ? Math.max(...leg.map(c => c.h)) : Math.min(...leg.map(c => c.l))) : price;
  const distAtr = atr > 0 ? (dir > 0 ? extreme - price : price - extreme) / atr : 0;
  let scenario;
  // DROP (SELL) / RALLY (BUY): displacement searah body>=1,2xATR M5 dalam
  // 6 candle M5 terakhir, atau harga bergerak searah >=2xATR M5 dalam 6
  // candle M5 (open candle pertama jendela -> close terakhir).
  const impulse = atr > 0 && last6.length === 6 && (last6.some(c => dir * (c.c - c.o) >= 1.2 * atr)
    || dir * (last6[last6.length - 1].c - last6[0].o) >= 2 * atr);
  // REJECTION: pin wick M1 tertutup dalam 3 candle terakhir menyapu
  // extreme 10 M1 sebelumnya, wick penolakan >=0,5xATR M1 dan >=2x body,
  // close kembali di 40% range searah dir (BUY: wick bawah, close atas).
  const rejection = atr1 > 0 && trig.length >= 13 && trig.slice(-3).some((c, k, arr) => {
    const idx = trig.length - arr.length + k;
    const prior = trig.slice(idx - 10, idx);
    const range = c.h - c.l, body = Math.abs(c.c - c.o);
    const wick = dir > 0 ? Math.min(c.o, c.c) - c.l : c.h - Math.max(c.o, c.c);
    const swept = dir > 0 ? c.l <= Math.min(...prior.map(x => x.l)) : c.h >= Math.max(...prior.map(x => x.h));
    const closePos = range > 0 ? (dir > 0 ? (c.c - c.l) / range : (c.h - c.c) / range) : 0;
    return swept && range > 0 && wick >= 0.5 * atr1 && wick >= 2 * body && closePos >= 0.6;
  });
  if (impulse) scenario = dir < 0 ? 'DROP' : 'RALLY';
  // REVERSAL: event struktur M5 segar CHoCH searah dir (<=12 candle,
  // definisi segar yang sama dengan gerbang struktur scalping).
  else if (structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === dir && Number(structEvent.barsAgo) <= 12) scenario = 'REVERSAL';
  else if (rejection) scenario = 'REJECTION';
  // KOREKSI: pullback dalam >=1,5xATR dari extreme searah leg M5
  // terakhir (30 candle M5), atau dir melawan bias M15 tanpa CHoCH segar.
  else if (distAtr >= 1.5 || (bias && bias !== dir)) scenario = 'KOREKSI';
  // RETRACEMENT: searah bias M15, pullback dangkal 0,5<=jarak<1,5xATR.
  else if (bias === dir && distAtr >= 0.5 && distAtr < 1.5) scenario = 'RETRACEMENT';
  // KONTINUITAS: selain di atas (BOS M5 searah dir+bias, harga dekat
  // extreme searah jarak <0,5xATR, leg lanjutan).
  else scenario = 'KONTINUITAS';
  return { scenario, scenarioLabel: 'Skenario: ' + labels[scenario],
    scenarioDistAtr: Math.round(distAtr * 100) / 100 };
}

function botCleanCandles(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map(c => Array.isArray(c)
      ? { t: Number(c[0]), o: Number(c[1]), h: Number(c[2]), l: Number(c[3]), c: Number(c[4]) }
      : c && typeof c === 'object'
        ? { t: Number(c.t ?? c.time), o: Number(c.o ?? c.open), h: Number(c.h ?? c.high), l: Number(c.l ?? c.low), c: Number(c.c ?? c.close) }
        : null)
    .filter(c => c && [c.o, c.h, c.l, c.c].every(Number.isFinite));
}
// v326 konfigurasi base final (keputusan pemilik 2026-12-31 09:48 WIB),
// persis backtest base-iterate: deteksi candle M5 tertutup, leg masuk/keluar
// gerak bersih >=0,8xATR M5 + minimal satu candle kuat (body >=0,8xATR,
// body/range >=0,55), base 1-4 candle kecil (body <=0,5xATR, range
// <=1,1xATR, tinggi zona <=1,4xATR, gerak bersih base <=0,6xATR), leg
// keluar 1-2 candle close menembus proximal >=0,25xATR, leg masuk 1-3
// candle. Pola RBD/DBD/DBR, plus RBR hanya saat bias/momen bullish M15 (keputusan pemilik 2026-12-31 10:21 WIB; caveat backtest RBR lemah di sampel downtrend). Zona first-return, LIMIT
// saat harga dalam 2,0xATR M5 dari proximal, expire pending 60 menit,
// umur zona maks 24 jam, satu pending/aktif (dijaga server). Entry
// proximal, SL balik distal + buffer max(0,15xATR M1, 2 pip), risiko
// <25 atau >60 pip ditolak, TP 1,2R exit penuh: TP1=TP2=MAX TP=1,2R (v329; backtest awal 0,75R)
// (bukan runner 1,5R/2R yang tidak di-backtest). Tidak ada zona base
// valid = tidak ada sinyal scalping (WAIT_STRUCTURE jujur). Klasifikasi
// enam+rejection skenario v325 dipertahankan sebagai label. Intraday
// tidak memakai fungsi ini.
// v327 (keputusan pemilik 2026-12-31 10:19 WIB): DUA strategi scalping
// saja. (1) Base Final Limit di atas, persis backtest. (2) Reaksi MSS5
// pullback struktur: base yang sama jadi deteksi awal, sentuhan pertama
// proximal membuka watch 60 menit, entry MARKET hanya sesudah MSS M1
// tertutup (close menembus swing 5 candle M1 sebelumnya searah zona,
// body >=0,5xATR M1, close belum lari >1,0xATR M5 melewati proximal,
// distal belum tertembus), SL balik distal + buffer sama, risiko
// 25-60 pip, TP 1,2R. Arbitrase satu sinyal aktif pair+style: sinyal
// pertama yang valid menang (limit saat harga mendekat; MSS5 bila harga
// sudah masuk base tanpa sinyal aktif), satu zona satu sinyal (server
// menolak zona yang sudah pernah menerbitkan sinyal strategi apa pun).
// Backtest clone: limit 218 trade WR 67,4% net +1.061,1 pip; MSS5 watch
// 60m 92 trade WR 63,0% net +167,8 pip avg +1,82 (belum 100 trade,
// dipilih dari 45 varian sampel downtrend, bukan bukti profit).
// v329 (keputusan pemilik 2026-12-31 11:20 WIB): TP scalping 1,2R dan
// urutan limit/MSS5 diubah. Base terdeteksi = deteksi awal saja: LIMIT
// utama TIDAK terbit di awal, hanya saat harga masuk range entry-TP
// utama (antara proximal dan TP 1,2R). Sebelum masuk range (mis. base
// buy entry 4000, harga masih 4006 di atas TP), bot watch MSS5 struktur
// berjalan searah zona (simetris base buy maupun base sell): MSS5 M1
// terkonfirmasi duluan -> entry MSS5 market. Harga masuk range tanpa
// MSS5 -> LIMIT utama terbit dan watch MSS5 batal. MSS5 aktif yang
// harga-nya terlanjur masuk range utama dibatalkan berlabel CANCEL-MSS5
// di server dan diganti LIMIT utama pada scan yang sama. Sinyal hanya
// dari server, sama untuk semua user tanpa scanner lokal.
function evaluateScalpEaLtf({ symbol = 'XAUUSD', candles = {}, price, pip = 0.1 }) {
  const biasRows = botCleanCandles(candles.m15);
  const structClosed = botClosedRows(botCleanCandles(candles.m5), 300000);
  const trigClosed = botClosedRows(botCleanCandles(candles.m1), 60000);
  if (!(price > 0) || biasRows.length < 30 || structClosed.length < 30 || trigClosed.length < 30) {
    return { ok: false, status: 'LOADING', style: 'Scalping', reason: 'Data candle M15/M5/M1 belum cukup, scanner memuat data.', area: null, momentum: null };
  }
  const bias = botAlgoTrend(biasRows);
  const struct = botAlgoTrend(structClosed);
  const ev = botScalpStructEvent(structClosed);
  const atrM5 = botAlgoAtr(structClosed) || pip * 15;
  const atrM1 = botAlgoAtr(trigClosed) || atrM5 / 3 || pip * 5;
  const nowMs = Date.now();
  const htfSources = [{ tf: 'M15', rows: biasRows }, { tf: 'H1', rows: botCleanCandles(candles.h1) }]; // v333 dinding HTF scalping M15+H1
  const wallCache = {}; const wallFor = d => wallCache[d] || (wallCache[d] = botHtfWallInfo(htfSources, d, price, atrM5, pip));
  const htfTouch = botHtfTouchInfo(htfSources, price, atrM5, pip);
  const tMs = c => { const t = Number(c && c.t) || 0; return t > 0 ? (t < 1e12 ? t * 1000 : t) : 0; };
  // ATR M5 pada saat zona lahir (Wilder 14, sama definisi backtest).
  const atrSeries = new Array(structClosed.length).fill(0);
  if (structClosed.length > 14) {
    const trAt = i => Math.max(structClosed[i].h - structClosed[i].l,
      Math.abs(structClosed[i].h - structClosed[i - 1].c), Math.abs(structClosed[i].l - structClosed[i - 1].c));
    let a = 0;
    for (let i = 1; i <= 14; i++) a += trAt(i);
    a /= 14; atrSeries[14] = a;
    for (let i = 15; i < structClosed.length; i++) { a = (a * 13 + trAt(i)) / 14; atrSeries[i] = a; }
  }
  const strongCandle = (c, dir, atr) => {
    const rg = c.h - c.l;
    return rg > 0 && dir * (c.c - c.o) >= 0.8 * atr && Math.abs(c.c - c.o) / rg >= 0.55;
  };
  const legInfo = (seg, atr) => {
    const net = seg[seg.length - 1].c - seg[0].o, dir = Math.sign(net);
    if (!dir || Math.abs(net) < 0.8 * atr) return null;
    if (!seg.some(c => strongCandle(c, dir, atr))) return null;
    return { dir, magAtr: Math.abs(net) / atr };
  };
  // Deteksi terbaik berakhir di structClosed[endIdx]; semua pola dideteksi
  // dulu (urutan dedupe baseStartT sama backtest); RBR disaring bias bullish di liveZones/watchZones.
  const detectAt = endIdx => {
    const atr = atrSeries[endIdx];
    if (!(atr > 0)) return null;
    const rows = structClosed.slice(Math.max(0, endIdx - 11), endIdx + 1), n = rows.length, found = [];
    for (let depLen = 1; depLen <= 2; depLen++)
    for (let baseLen = 1; baseLen <= 4; baseLen++)
    for (let legLen = 1; legLen <= 3; legLen++) {
      const depStart = n - depLen, baseStart = depStart - baseLen, legStart = baseStart - legLen;
      if (legStart < 0) continue;
      const leg = rows.slice(legStart, baseStart), base = rows.slice(baseStart, depStart), dep = rows.slice(depStart);
      const li = legInfo(leg, atr), lo = legInfo(dep, atr);
      if (!li || !lo) continue;
      if (!base.every(c => Math.abs(c.c - c.o) <= 0.5 * atr && c.h - c.l <= 1.1 * atr)) continue;
      const zoneHi = Math.max(...base.map(c => c.h)), zoneLo = Math.min(...base.map(c => c.l));
      if (zoneHi - zoneLo > 1.4 * atr) continue;
      if (Math.abs(base[base.length - 1].c - base[0].o) > 0.6 * atr) continue;
      const depClose = dep[dep.length - 1].c;
      if (lo.dir < 0 && depClose > zoneLo - 0.25 * atr) continue;
      if (lo.dir > 0 && depClose < zoneHi + 0.25 * atr) continue;
      const pattern = li.dir > 0 ? (lo.dir < 0 ? 'RBD' : 'RBR') : (lo.dir < 0 ? 'DBD' : 'DBR');
      found.push({ pattern, dir: lo.dir, zoneHi, zoneLo,
        baseStartT: tMs(base[0]) || (endIdx - depLen - baseLen),
        bornAt: (tMs(dep[dep.length - 1]) || nowMs) + 300000,
        depEndIdx: endIdx, baseLen, legLen, depLen,
        legInAtr: Math.round(li.magAtr * 100) / 100, legOutAtr: Math.round(lo.magAtr * 100) / 100,
        zoneHeightAtr: Math.round((zoneHi - zoneLo) / atr * 100) / 100,
        zoneHeightPips: Math.round((zoneHi - zoneLo) / pip * 10) / 10,
        score: lo.magAtr + li.magAtr - (zoneHi - zoneLo) / atr });
    }
    if (!found.length) return null;
    found.sort((x, y) => y.score - x.score);
    return found[0];
  };
  const seenBase = new Set(), zones = [];
  for (let e = 20; e < structClosed.length; e++) {
    const z = detectAt(e);
    if (z && !seenBase.has(z.baseStartT)) { seenBase.add(z.baseStartT); zones.push(z); }
  }
  // First-return + umur maks 24 jam: zona gugur bila sesudah leg keluar
  // harga sudah menyentuh proximal (candle M5 tertutup berikutnya atau
  // candle M1 tertutup sejak zona lahir), atau ada gap >2 jam sesudahnya.
  const liveZones = zones.filter(z => {
    if (!['RBD', 'DBD', 'DBR'].includes(z.pattern) && !(z.pattern === 'RBR' && bias > 0)) return false; // v327 RBR hanya bias/momen bullish M15
    if (nowMs - z.bornAt > 24 * 3600000) return false;
    const proximal = z.dir < 0 ? z.zoneLo : z.zoneHi;
    for (let i = z.depEndIdx + 1; i < structClosed.length; i++) {
      const c = structClosed[i], p = structClosed[i - 1];
      if (tMs(c) && tMs(p) && tMs(c) - tMs(p) > 2 * 3600000) return false;
      if (z.dir < 0 ? c.h >= proximal : c.l <= proximal) return false;
    }
    for (const c of trigClosed) {
      if (tMs(c) && tMs(c) + 60000 <= z.bornAt) continue;
      if (z.dir < 0 ? c.h >= proximal : c.l <= proximal) return false;
    }
    return true;
  });
  // v327 watch reaksi MSS5: zona first-return yang sudah tersentuh
  // proximal (keluar dari liveZones) tetapi distal belum tertembus.
  const watchZones = [];
  for (const z of zones) {
    if (!['RBD', 'DBD', 'DBR'].includes(z.pattern) && !(z.pattern === 'RBR' && bias > 0)) continue; // v327 RBR hanya bullish
    if (nowMs - z.bornAt > 24 * 3600000) continue;
    const proximal = z.dir < 0 ? z.zoneLo : z.zoneHi;
    const distal = z.dir < 0 ? z.zoneHi : z.zoneLo;
    let touchIdx = -1, invalid = false;
    for (let i = 0; i < trigClosed.length; i++) {
      const c = trigClosed[i];
      if (tMs(c) && tMs(c) + 60000 <= z.bornAt) continue;
      if (z.dir < 0 ? c.h >= distal : c.l <= distal) { invalid = true; break; }
      if (z.dir < 0 ? c.h >= proximal : c.l <= proximal) { touchIdx = i; break; }
    }
    if (invalid || touchIdx < 0) continue;
    const touchAt = (tMs(trigClosed[touchIdx]) || nowMs) + 60000;
    if (nowMs - touchAt > 60 * 60000) continue; // watch MSS5 maks 60 menit
    let mss = null;
    for (let i = touchIdx; i < trigClosed.length; i++) {
      const c = trigClosed[i];
      if (z.dir < 0 ? c.h >= distal : c.l <= distal) break; // invalidasi distal
      if (i < 5) continue;
      const prior = trigClosed.slice(i - 5, i);
      const swing = z.dir > 0 ? Math.max(...prior.map(x => x.h)) : Math.min(...prior.map(x => x.l));
      const body = z.dir * (c.c - c.o);
      if (z.dir * (c.c - swing) > 0 && body >= 0.5 * atrM1
        && z.dir * (c.c - proximal) <= 1.0 * atrM5) {
        mss = { idx: i, close: c.c, swing, at: (tMs(c) || nowMs) + 60000,
          bodyAtr: Math.round(body / atrM1 * 100) / 100 };
        break;
      }
    }
    watchZones.push({ z, proximal, distal, touchAt, mss });
  }
  watchZones.sort((x, y) => y.touchAt - x.touchAt); // v331 watch paling fresh dulu
  const momentumFor = dir => botAlgoMomentum(trigClosed, dir);
  const waitStructure = missing => ({
    ok: false, status: 'WAIT_STRUCTURE', style: 'Scalping', area: null,
    momentum: momentumFor(bias || struct || 1),
    biasDir: bias, structDir: struct, structEvent: ev, biasTf: 'M15', structTf: 'M5', triggerTf: 'M1', tfHierarchy: 'M15>M5>M1',
    basePattern: null, basePatternLabel: null, strategy: null, strategyLabel: null,
    ltf: { formed: false, biasDir: bias, structDir: struct, structEvent: ev, displacementM5: false,
      confirmation: null, atrM1, atrM5, missing, baseZones: liveZones.length, baseWatch: watchZones.length },
    nowCheck: { checked: true, order: 'NOW→LIMIT', valid: false, signal: null,
      label: 'Urutan v329: watch MSS5 struktur berjalan di luar range entry-TP utama; LIMIT utama hanya terbit saat harga masuk range entry-TP. Belum ada yang valid → tidak ada sinyal.',
      buy: { valid: false, missing }, sell: { valid: false, missing } },
    reason: 'Menunggu internal structure scalping dinamis (M15 struktur besar > M5/M1 berjalan): ' + missing.join('; ')
      + '. LIMIT utama tidak terbit di awal: hanya saat harga masuk range entry-TP utama (TP 1,2R); sebelum itu MSS5 struktur berjalan searah zona (buy/sell simetris) yang terkonfirmasi duluan jadi entry.',
  });
  const buffer = Math.max(0.15 * atrM1, 2 * pip);
  const TP_R = 1.2; // v329 TP scalping 1:1,2 keputusan pemilik
  // v329: tiap zona base first-return dihitung level utamanya dulu.
  // LIMIT hanya kandidat bila harga SUDAH masuk range entry-TP utama
  // (0 < jarak dari proximal <= 1,2R, simetris buy/sell); di luar range
  // zona hanya deteksi awal untuk watch MSS5, limit tidak muncul.
  // v331 (case pemilik 2026-12-31 11:48 WIB): signal base terlalu fokus
  // deep base jauh padahal ada zona base pantulan terdekat yang masih
  // fresh. Pemilihan zona kini skor jarak+kesegaran (makin kecil makin
  // diprioritaskan): jarak proximal dalam xATR M5 ditambah penalti umur
  // zona 0,15 per jam (maks 24 jam). Zona terdekat fresh mengalahkan
  // deep base jauh/tua; label alasan pemilihan ikut di sinyal.
  const zonePickScore = (dist, bornAt) => Math.abs(dist) / atrM5
    + Math.min(Math.max(0, nowMs - bornAt) / 3600000, 24) * 0.15;
  const zonePlans = liveZones.map(z => {
    const proximal = z.dir < 0 ? z.zoneLo : z.zoneHi;
    const distal = z.dir < 0 ? z.zoneHi : z.zoneLo;
    const sl = z.dir < 0 ? z.zoneHi + buffer : z.zoneLo - buffer;
    const risk = Math.abs(proximal - sl), riskPips = risk / pip;
    const tpMain = proximal + z.dir * risk * TP_R;
    const dist = z.dir * (price - proximal);
    const ageMin = Math.max(0, Math.round((nowMs - z.bornAt) / 60000));
    return { z, proximal, distal, sl, risk, riskPips, tpMain, dist, ageMin,
      pickScore: Math.round(zonePickScore(dist, z.bornAt) * 100) / 100,
      fresh: ageMin <= 120,
      // v332 (case pemilik 2026-12-31 12:00 WIB): LIMIT aktif wajib
      // harga dalam range entry-TP DAN jarak entry minimal 20 pip
      // saat terbit, agar user punya ruang menyiapkan order; lebih
      // dekat dari 20 pip belum terbit limit, watch MSS5 saja.
      distPips: Math.round(Math.abs(dist) / pip * 10) / 10,
      closeInRange: dist > 0 && dist < 20 * pip,
      inRange: dist >= 20 * pip && dist <= TP_R * risk && z.dir * (price - sl) > 0,
      riskOk: riskPips >= 25 && riskPips <= 60 };
  });
  const cands = zonePlans.filter(x => x.inRange)
    .sort((x, y) => x.pickScore - y.pickScore || x.dist - y.dist); // v331 terdekat fresh dulu
  let chosen = null; const rejected = [];
  for (const x of cands) {
    if (!x.riskOk) {
      rejected.push('zona ' + x.z.pattern + ' risiko ' + Math.round(x.riskPips * 10) / 10 + ' pip di luar 25-60 pip ditolak');
      continue;
    }
    const wc = botHtfWallCheck(wallFor(x.z.dir), x.z.dir, x.proximal, x.risk, TP_R * x.risk, pip);
    if (wc.blocked) { rejected.push('zona ' + x.z.pattern + ' ditolak filter HTF: ' + wc.label); continue; }
    chosen = { ...x, entry: x.proximal, htfWall: wc };
    break;
  }
  let isMss = false;
  if (!chosen) {
    // v329 MSS5 duluan di luar range utama: base terdeteksi (buy entry
    // 4000 / sell entry simetris) tetapi harga masih di luar range
    // entry-TP utama. Bila struktur berjalan membentuk MSS5 M1 segar
    // searah zona (close menembus swing 5 candle, body >=0,5x ATR M1),
    // entry MSS5 market sekarang; LIMIT utama belum terbit. SL di balik
    // swing struktur berjalan, risiko tetap 25-60 pip, TP 1,2R. Harga
    // yang sudah masuk range tidak sampai sini (LIMIT menang di atas,
    // watch MSS5 batal).
    const freshMss = dir => {
      for (let i = trigClosed.length - 1; i >= Math.max(5, trigClosed.length - 3); i--) {
        const c = trigClosed[i];
        const prior = trigClosed.slice(i - 5, i);
        const swing = dir > 0 ? Math.max(...prior.map(x => x.h)) : Math.min(...prior.map(x => x.l));
        const body = dir * (c.c - c.o);
        if (dir * (c.c - swing) > 0 && body >= 0.5 * atrM1) {
          const opp = dir > 0 ? Math.min(...trigClosed.slice(i - 5, i + 1).map(x => x.l))
                              : Math.max(...trigClosed.slice(i - 5, i + 1).map(x => x.h));
          return { idx: i, close: c.c, swing, opp, at: (tMs(c) || nowMs) + 60000,
            bodyAtr: Math.round(body / atrM1 * 100) / 100 };
        }
      }
      return null;
    };
    const preRange = zonePlans.filter(x => x.riskOk && ((x.dist > 0 && x.dist < 20 * pip) || (x.dist > TP_R * x.risk && x.dist <= Math.max(2.0 * atrM5, TP_R * x.risk + atrM5)))) // v332 di luar range / jarak entry <20 pip: watch MSS5, limit belum terbit
      .sort((x, y) => x.pickScore - y.pickScore || x.dist - y.dist); // v331 terdekat fresh dulu
    for (const x of preRange) {
      const mss = freshMss(x.z.dir);
      if (!mss) continue;
      const entry = price;
      const sl = x.z.dir > 0 ? mss.opp - buffer : mss.opp + buffer;
      const risk = Math.abs(entry - sl), riskPips = risk / pip;
      if (riskPips < 25 || riskPips > 60) {
        rejected.push('MSS5 struktur berjalan zona ' + x.z.pattern + ' risiko ' + Math.round(riskPips * 10) / 10 + ' pip di luar 25-60 pip ditolak');
        continue;
      }
      const wc = botHtfWallCheck(wallFor(x.z.dir), x.z.dir, entry, risk, TP_R * risk, pip);
      if (wc.blocked) { rejected.push('MSS5 zona ' + x.z.pattern + ' ditolak filter HTF: ' + wc.label); continue; }
      chosen = { ...x, entry, sl, risk, riskPips, touchAt: null, mss, preRange: true, htfWall: wc };
      isMss = true;
      break;
    }
  }
  if (!chosen) {
    // v327 strategi kedua: reaksi MSS5 sesudah harga masuk base. Hanya
    // MSS segar (candle M1 tertutup terakhir/2 terakhir) yang boleh
    // terbit market, agar sinyal basi tidak dikejar harga yang sudah lari.
    for (const w of watchZones) {
      if (!w.mss || trigClosed.length - 1 - w.mss.idx > 2) continue;
      const entry = price;
      const sl = w.z.dir < 0 ? w.z.zoneHi + buffer : w.z.zoneLo - buffer;
      const risk = Math.abs(entry - sl), riskPips = risk / pip;
      if (riskPips < 25 || riskPips > 60) {
        rejected.push('reaksi MSS5 zona ' + w.z.pattern + ' risiko ' + Math.round(riskPips * 10) / 10 + ' pip di luar 25-60 pip ditolak');
        continue;
      }
      if (w.z.dir * (entry - w.proximal) > 1.0 * atrM5) continue; // sudah extended
      const wc = botHtfWallCheck(wallFor(w.z.dir), w.z.dir, entry, risk, TP_R * risk, pip);
      if (wc.blocked) { rejected.push('reaksi MSS5 zona ' + w.z.pattern + ' ditolak filter HTF: ' + wc.label); continue; }
      chosen = { z: w.z, proximal: w.proximal, distal: w.distal, dist: 0,
        entry, sl, risk, riskPips, touchAt: w.touchAt, mss: w.mss, htfWall: wc };
      isMss = true;
      break;
    }
  }

  if (!chosen) {
    // v334 (keputusan pemilik 2026-12-31 12:52 WIB): area sinyal scalping
    // DINAMIS mengikuti internal structure M5/M1 yang sedang berjalan;
    // bias M15 hanya struktur besar, bukan gerbang zona base jauh/kaku.
    // Bila base final/MSS5 zona belum valid, bot membaca pergerakan
    // internal terdekat fresh: MSS internal M1, area OB/FVG M5 internal
    // (base/pantulan terdekat), atau kontinuitas BOS/CHoCH M5 +
    // konfirmasi M1. Melawan bias M15 hanya bila CHoCH M5 segar searah
    // internal atau reaksi HTF; filter dinding/sentuhan HTF v333 tetap.
    const internalDirs = [];
    const pushDir = d => { if (d && !internalDirs.includes(d)) internalDirs.push(d); };
    if (htfTouch) pushDir(htfTouch.reactionDir);
    if (ev && ev.barsAgo <= 18) pushDir(ev.dir);
    pushDir(struct);
    // Arah MSS M1 segar juga internal structure, walau M5 belum break.
    for (const d of [1, -1]) {
      const c = trigClosed[trigClosed.length - 1];
      if (c && trigClosed.length >= 6) {
        const prior = trigClosed.slice(-6, -1);
        const swing = d > 0 ? Math.max(...prior.map(x => x.h)) : Math.min(...prior.map(x => x.l));
        if (d * (c.c - swing) > 0 && d * (c.c - c.o) >= 0.5 * atrM1) pushDir(d);
      }
    }
    pushDir(bias);
    const internalCands = [];
    const mkInternal = (dir, kind, label, entry, slRaw, zoneLo, zoneHi, proximal, mss) => {
      let sl = slRaw;
      let risk = Math.abs(entry - sl);
      if (risk < 25 * pip) { sl = entry - dir * 25 * pip; risk = 25 * pip; }
      const riskPips = risk / pip;
      if (riskPips < 25 || riskPips > 60) { rejected.push(label + ' risiko ' + Math.round(riskPips * 10) / 10 + ' pip di luar 25-60 pip ditolak'); return; }
      if (dir * (price - sl) <= 0) return;
      const wc = botHtfWallCheck(wallFor(dir), dir, entry, risk, TP_R * risk, pip);
      if (wc.blocked) { rejected.push(label + ' ditolak filter HTF: ' + wc.label); return; }
      const dist = dir * (price - proximal);
      internalCands.push({ z: { pattern: 'INT', dir, zoneLo, zoneHi, baseStartT: nowMs, bornAt: nowMs,
          baseLen: 0, legInAtr: 0, legOutAtr: 0, zoneHeightAtr: Math.round((zoneHi - zoneLo) / atrM5 * 100) / 100 },
        proximal, distal: dir > 0 ? zoneLo : zoneHi, sl, risk, riskPips,
        tpMain: proximal + dir * risk * TP_R, dist, ageMin: 0,
        pickScore: Math.round(Math.abs(dist) / atrM5 * 100) / 100, fresh: true,
        entry, touchAt: null, mss: mss || null, htfWall: wc,
        internal: { kind, label } });
    };
    for (const dir of internalDirs) {
      if (htfTouch && dir !== htfTouch.reactionDir) continue;
      const chochFresh = ev && ev.type === 'CHoCH' && ev.dir === dir && ev.barsAgo <= 18;
      if (bias && dir !== bias && !chochFresh && !(htfTouch && htfTouch.reactionDir === dir)) continue;
      // 1) MSS internal M1 segar (3 candle tertutup terakhir).
      for (let i = trigClosed.length - 1; i >= Math.max(5, trigClosed.length - 3); i--) {
        const c = trigClosed[i], prior = trigClosed.slice(i - 5, i);
        const swing = dir > 0 ? Math.max(...prior.map(x => x.h)) : Math.min(...prior.map(x => x.l));
        const body = dir * (c.c - c.o);
        if (dir * (c.c - swing) > 0 && body >= 0.5 * atrM1) {
          const opp = dir > 0 ? Math.min(...trigClosed.slice(i - 5, i + 1).map(x => x.l))
                              : Math.max(...trigClosed.slice(i - 5, i + 1).map(x => x.h));
          mkInternal(dir, 'MSS', 'MSS internal M1', price,
            dir > 0 ? opp - buffer : opp + buffer,
            Math.min(opp, price), Math.max(opp, price), price,
            { idx: i, close: c.c, swing, at: (tMs(c) || nowMs) + 60000,
              bodyAtr: Math.round(body / atrM1 * 100) / 100 });
          break;
        }
      }
      // 2) Area OB/FVG M5 internal terdekat fresh (base/pantulan dinamis).
      const internalAligned = struct === dir || (ev && ev.dir === dir && ev.barsAgo <= 18) || (htfTouch && htfTouch.reactionDir === dir);
      const areas = internalAligned ? botAlgoAreas(structClosed, dir, price)
        .filter(a => (a.kind === 'OB' || a.kind === 'FVG') && (a.displacement || a.kind === 'OB') && !a.mitigated && (a.fresh || a.touches <= 1))
        .map(a => { const proximal = dir > 0 ? a.hi : a.lo;
          return { ...a, proximal, dist: dir * (price - proximal) }; })
        .filter(a => a.dist >= 10 * pip && a.dist <= 2.0 * atrM5)
        .sort((x, y) => x.dist - y.dist) : [];
      for (const a of areas.slice(0, 3)) {
        mkInternal(dir, 'BASE', 'area ' + a.kind + ' M5 internal terdekat fresh', a.proximal,
          dir > 0 ? a.lo - buffer : a.hi + buffer, a.lo, a.hi, a.proximal, null);
      }
      // 3) Kontinuitas: struktur M5 searah + konfirmasi M1 tertutup,
      // limit pantulan dekat harga mengikuti pergerakan internal.
      if (struct === dir || (ev && ev.dir === dir && ev.barsAgo <= 18)) {
        const conf = botScalpConfirm(dir, trigClosed, atrM1, pip);
        if (conf.confirmed) {
          const pull = Math.min(Math.max(0.35 * atrM1, 3 * pip), 0.6 * atrM5);
          const entry = conf.close - dir * pull;
          const dist = dir * (price - entry);
          if (dist >= 0 && dist <= 1.0 * atrM5) {
            mkInternal(dir, 'KONTINUITAS', 'kontinuitas internal ' + conf.label, entry,
              dir > 0 ? conf.extreme - buffer : conf.extreme + buffer,
              Math.min(entry, conf.extreme), Math.max(entry, conf.extreme), entry, null);
          }
        }
      }
    }
    if (internalCands.length) {
      const prio = { MSS: 0, BASE: 1, KONTINUITAS: 2 };
      internalCands.sort((x, y) => prio[x.internal.kind] - prio[y.internal.kind]
        || Math.abs(x.dist) - Math.abs(y.dist));
      chosen = internalCands[0];
      isMss = chosen.internal.kind === 'MSS';
    }
  }

  if (!chosen) {
    const missing = [];
    if (!liveZones.length) missing.push('tidak ada zona base RBD/DBD/DBR/RBR first-return valid (umur maks 24 jam, RBR hanya bias bullish)');
    else if (!cands.length) {
      const nearPlan = zonePlans.slice().sort((x, y) => Math.abs(x.dist) - Math.abs(y.dist))[0];
      if (nearPlan) missing.push('base ' + nearPlan.z.pattern + ' ' + (nearPlan.z.dir > 0 ? 'BUY' : 'SELL')
        + ' terdeteksi entry utama ' + Math.round(nearPlan.proximal * 100) / 100
        + ' TP utama ' + Math.round(nearPlan.tpMain * 100) / 100
        + ', harga ' + Math.round(price * 100) / 100 + ' jarak entry ' + nearPlan.distPips + ' pip belum memenuhi syarat LIMIT aktif (dalam range entry-TP dan jarak entry minimal 20 pip): LIMIT belum terbit, re-scan area + watch MSS5 struktur berjalan searah zona');
    }
    for (const w of watchZones) {
      if (!w.mss) missing.push('zona ' + w.z.pattern + ' tersentuh, watch reaksi MSS5 sisa '
        + Math.max(0, Math.round((w.touchAt + 60 * 60000 - nowMs) / 60000)) + ' menit, MSS M1 belum terkonfirmasi');
    }
    if (htfTouch) missing.push('sentuh area HTF ' + htfTouch.zone.label + ': mode watch struktur LTF, fokus cari MSS/Base LTF searah reaksi HTF (' + (htfTouch.reactionDir > 0 ? 'BUY' : 'SELL') + '), entry pola melawan HTF dilarang');
    if (rejected.length) missing.push(rejected.join('; '));
    return waitStructure(missing);
  }
  const z = chosen.z, dir = z.dir, signal = dir > 0 ? 'BUY' : 'SELL';
  const entry = chosen.entry, sl = chosen.sl, risk = chosen.risk;
  const tp = entry + dir * risk * TP_R; // v329 TP 1,2R
  const patternNames = { RBD: 'Rally-Base-Drop', DBD: 'Drop-Base-Drop', DBR: 'Drop-Base-Rally', RBR: 'Rally-Base-Rally', INT: 'Internal Structure' };
  const basePatternLabel = chosen.internal ? 'Area Internal: ' + chosen.internal.label + ' (M5/M1 dinamis)' : 'Pola Base: ' + z.pattern + ' (' + patternNames[z.pattern] + ')';
  const scen = botClassifyScalpScenario({ dir, bias, struct, structEvent: ev, structClosed, trigClosed, price, atrM5, atrM1 });
  const strategy = chosen.internal ? 'INTERNAL_' + chosen.internal.kind : (isMss ? 'BASE_MSS5' : 'BASE_LIMIT');
  const strategyLabel = chosen.internal ? 'Strategi: Internal Structure Dinamis (bias M15 struktur besar, area M5/M1 berjalan)' : (isMss ? 'Strategi: Reaksi MSS5 Pullback Struktur' : 'Strategi: Base Final Limit');
  const setupLabel = chosen.internal ? ('Internal ' + (chosen.internal.kind === 'MSS' ? 'MSS' : chosen.internal.kind === 'BASE' ? 'Base/Area' : 'Kontinuitas')) : ('Base ' + z.pattern + (isMss ? ' Reaksi MSS5' : ' Limit'));
  const distPips = Math.round(Math.abs(price - entry) / pip * 10) / 10;
  const distAtr = Math.round(Math.abs(chosen.dist || 0) / atrM5 * 100) / 100;
  const pickAgeMin = chosen.ageMin != null ? chosen.ageMin : Math.max(0, Math.round((nowMs - z.bornAt) / 60000));
  const pickLabel = 'dipilih zona pantulan terdekat' + (pickAgeMin <= 120 ? ' fresh' : '')
    + ' (jarak zona ' + (chosen.dist != null ? Math.round(Math.abs(chosen.dist) / pip * 10) / 10 : distPips) + ' pip, umur ' + pickAgeMin + ' menit'
    + (chosen.pickScore != null ? ', skor jarak+kesegaran ' + chosen.pickScore : '') + ')'
    + (zonePlans.length > 1 ? ', mengalahkan ' + (zonePlans.length - 1) + ' zona base lain yang lebih jauh/tua (deep base)' : '');
  const pickLabelFinal = chosen.internal ? 'area dinamis internal structure terdekat fresh (jarak ' + distPips + ' pip, bias M15 hanya struktur besar)' : pickLabel;
  const reasons = [strategyLabel, basePatternLabel, scen.scenarioLabel, pickLabelFinal,
    (htfTouch && htfTouch.reactionDir === dir ? 'reaksi HTF terkonfirmasi MSS/Base LTF sesudah sentuh ' + htfTouch.zone.label : (chosen.htfWall ? chosen.htfWall.label : 'filter dinding HTF lolos')),
    'zona first-return umur ' + pickAgeMin + ' menit',
    chosen.internal ? 'internal M5/M1 berjalan: ' + chosen.internal.label : 'leg masuk ' + z.legInAtr + 'x ATR, leg keluar ' + z.legOutAtr + 'x ATR, base ' + z.baseLen + ' candle'];
  const area = { kind: z.pattern + ' BASE', lo: z.zoneLo, hi: z.zoneHi, score: null,
    label: chosen.internal ? 'Area Internal M5/M1 ' + z.zoneLo + '–' + z.zoneHi : 'Zona Base ' + z.pattern + ' M5 ' + z.zoneLo + '–' + z.zoneHi,
    reasons, candidate: false, setupLabel, distPips, distAtr, maxDistAtr: 2 };
  const momentum = momentumFor(dir);
  const nowCheck = { checked: true, order: 'MSS5→LIMIT', valid: isMss, signal: isMss ? signal : null,
    label: chosen.internal
      ? 'Internal structure dinamis: ' + chosen.internal.label + ' terkonfirmasi mengikuti pergerakan M5/M1 berjalan (bias M15 hanya struktur besar) → ' + signal + ' ' + (isMss ? 'NOW market' : 'LIMIT pantulan terdekat') + ', filter HTF tetap.'
      : isMss
      ? (chosen.preRange
        ? 'MSS5 struktur berjalan terkonfirmasi duluan di luar range entry-TP utama zona ' + z.pattern + ': close M1 menembus swing 5 candle searah zona (body ' + chosen.mss.bodyAtr + 'x ATR M1) → ' + signal + ' NOW market. Bila harga terlanjur masuk range entry-TP utama, MSS5 dibatalkan berlabel dan diganti LIMIT utama.'
        : 'Reaksi MSS5 terkonfirmasi: close M1 menembus swing 5 candle searah zona ' + z.pattern + ' (body ' + chosen.mss.bodyAtr + 'x ATR M1) dalam watch 60 menit → ' + signal + ' NOW market, SL balik distal base.')
      : 'Base Final LIMIT: harga sudah masuk range entry-TP utama zona ' + z.pattern + ' first-return dan jarak entry minimal 20 pip → ' + signal + ' LIMIT di proximal, watch MSS5 batal. Re-scan tiap scan server: keluar range tanpa sentuh entry dibatalkan berlabel RESCAN-KELUAR-RANGE, area baru yang lebih baik mengganti berlabel.',
    buy: { valid: isMss && dir > 0, missing: dir > 0 ? [] : ['arah zona base SELL'] },
    sell: { valid: isMss && dir < 0, missing: dir < 0 ? [] : ['arah zona base BUY'] } };
  return {
    ok: true, status: 'SIGNAL', style: 'Scalping', candidate: false, setupLabel, price,
    atrStruct: atrM5, maxDistAtr: 2, biasDir: bias, structDir: struct, structEvent: ev,
    biasTf: 'M15', structTf: 'M5', triggerTf: 'M1', tfHierarchy: 'M15>M5>M1',
    score: null, conviction: null, signal,
    scenario: scen.scenario, scenarioLabel: scen.scenarioLabel, scenarioDistAtr: scen.scenarioDistAtr,
    basePattern: z.pattern, basePatternLabel, strategy, strategyLabel, tpExitR: TP_R, tpFullExit: true, htfWall: chosen.htfWall || null,
    zonePick: { label: pickLabelFinal, score: chosen.pickScore != null ? chosen.pickScore : null,
      distPips, ageMin: pickAgeMin, fresh: pickAgeMin <= 120, alternatives: Math.max(0, zonePlans.length - 1) },
    baseZone: { pattern: z.pattern, zoneLo: z.zoneLo, zoneHi: z.zoneHi, proximal: chosen.proximal,
      mainEntry: chosen.proximal, mainSl: chosen.z.dir < 0 ? z.zoneHi + buffer : z.zoneLo - buffer,
      mainTp: chosen.tpMain != null ? chosen.tpMain : chosen.proximal + z.dir * Math.abs(chosen.proximal - (z.dir < 0 ? z.zoneHi + buffer : z.zoneLo - buffer)) * TP_R,
      preRange: !!chosen.preRange,
      distal: chosen.distal, baseStartT: z.baseStartT, bornAt: z.bornAt, baseLen: z.baseLen,
      legInAtr: z.legInAtr, legOutAtr: z.legOutAtr, zoneHeightAtr: z.zoneHeightAtr,
      strategy, touchAt: chosen.touchAt || null, mssAt: chosen.mss ? chosen.mss.at : null },
    expireMs: isMss ? null : (chosen.internal ? 30 * 60000 : 60 * 60000), execution: isMss ? 'NOW' : 'LIMIT', orderType: isMss ? 'MARKET' : 'LIMIT', entry, sl,
    tp1: tp, tp2: tp, tp3: tp, area, momentum, nowCheck,
    ltf: { formed: true, biasDir: bias, structDir: struct, structEvent: ev, displacementM5: true,
      confirmation: isMss ? { kind: 'MSS5', at: chosen.mss.at, swing: chosen.mss.swing, bodyAtr: chosen.mss.bodyAtr } : null, atrM1, atrM5, missing: [], baseZones: liveZones.length, baseWatch: watchZones.length, strategy,
      base: { pattern: z.pattern, label: basePatternLabel, bornAt: z.bornAt, baseStartT: z.baseStartT } },
    trigger28: { confirmed: true, label: strategyLabel + ' · ' + basePatternLabel },
    reason: nowCheck.label + ' ' + reasons.join(', ')
      + (isMss ? '. Entry market sesudah MSS5, watch base ' + Math.max(0, Math.round((chosen.mss.at - (chosen.touchAt || chosen.mss.at)) / 60000)) + ' menit sejak sentuhan proximal'
               : '. Entry proximal ' + Math.round(entry * 100) / 100)
      + ', SL ' + (chosen.internal || chosen.preRange ? 'balik swing/area internal struktur berjalan' : 'balik distal + buffer max(0,15x ATR M1, 2 pip)') + ', risiko '
      + Math.round(chosen.riskPips * 10) / 10 + ' pip (batas 25-60), TP 1,2R exit penuh (TP1=TP2=MAX TP), '
      + (chosen.internal ? 'area internal dinamis re-scan tiap scan server, pending internal kedaluwarsa 30 menit.' : isMss ? 'satu zona satu sinyal, zona first-return umur maks 24 jam.' : 'pending kedaluwarsa 60 menit, zona first-return umur maks 24 jam.'),
  };
}

function evaluateBotAlgo({ style = 'Scalping', symbol = 'XAUUSD', candles = {}, price, pip = 0.1 }) {
  if (style !== 'Intraday') return evaluateScalpEaLtf({ symbol, candles, price, pip });
  const base = style === 'Intraday' ? BOT_ALGO_CFG.intraday : BOT_ALGO_CFG.scalping;
  const symLimits = (BOT_ALGO_SL_LIMITS[symbol] || {})[style === 'Intraday' ? 'intraday' : 'scalping'];
  const cfg = symLimits ? { ...base, ...symLimits } : base;
  const biasRows = clean(candles[cfg.biasTf]);
  const zoneRows = clean(candles[cfg.zoneTf]);
  const structRows = clean(candles[cfg.structTf]);
  const triggerRows = clean(candles[cfg.triggerTf]).length >= 15 ? clean(candles[cfg.triggerTf]) : structRows;
  if (!(price > 0) || biasRows.length < 30 || zoneRows.length < 30 || structRows.length < 30) {
    return { ok: false, status: 'LOADING', style, reason: 'Data candle HTF/zona/struktur belum cukup, scanner memuat data.', area: null, momentum: null };
  }
  const bias = botAlgoTrend(biasRows);
  const struct = botAlgoTrend(structRows);
  const structEvent = botAlgoStructEvent(structRows);
  const lookback = zoneRows.slice(-60);
  const rangeHi = Math.max(...lookback.map(c => c.h));
  const rangeLo = Math.min(...lookback.map(c => c.l));
  const a = botAlgoAtr(structRows) || botAlgoAtr(zoneRows) || pip * 15;
  // Arah kandidat: bias HTF utama; bias netral -> struktur, lalu trigger LTF,
  // terakhir pantulan dari posisi premium/discount range.
  const pos0 = rangeHi > rangeLo ? (price - rangeLo) / (rangeHi - rangeLo) : 0.5;
  // v302: arah mengikuti struktur berjalan; CHoCH terkonfirmasi TF struktur
  // mengalahkan bias lama (reversal), selain itu bias HTF utama.
  const chochDir = structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === struct ? struct : 0;
  let dir = chochDir || bias || struct || botAlgoTrend(triggerRows) || (pos0 > 0.6 ? -1 : 1);
  const biasNeutral = !bias;
  const structAgainst = !!(bias && struct && struct !== bias) && !chochDir;
  let momentum = botAlgoMomentum(triggerRows, dir);
  let trigger28 = botTrigger28(dir, triggerRows, structRows, a, pip);
  // v333 dinding + sentuhan HTF intraday (H4+H1, semua jenis area
  // OB/FVG/Supply/Demand). Di luar area HTF: mode kontinuitas/pergerakan
  // struktur berjalan seperti sekarang. Sentuh area HTF: watch struktur
  // LTF (M15/H1), entry hanya sesudah MSS/Base LTF searah reaksi HTF.
  const htfSources = [{ tf: 'H4', rows: biasRows }, { tf: 'H1', rows: zoneRows }];
  let htfWall = botHtfWallInfo(htfSources, dir, price, a, pip);
  let htfReaction = null;
  const htfTouch = botHtfTouchInfo(htfSources, price, a, pip);
  if (htfTouch && htfTouch.reactionDir === dir) {
    // Sentuh area HTF dan arah sudah searah reaksi: tetap wajib MSS/Base
    // LTF terkonfirmasi sebelum entry, bukan kandidat pola membabi buta.
    const momR = botAlgoMomentum(triggerRows, dir);
    const mssLtf = momR.strong || (structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === dir && momR.displacement);
    const baseLtf = botAlgoAreas(triggerRows, dir, price).some(z => z.fresh || z.touches <= 1);
    if (mssLtf || baseLtf) {
      htfReaction = { zone: htfTouch.zone, kind: mssLtf ? 'MSS LTF' : 'Base LTF',
        label: 'reaksi HTF terkonfirmasi ' + (mssLtf ? 'MSS LTF (displacement+BOS M15)' : 'Base LTF M15') + ' sesudah sentuh ' + htfTouch.zone.label };
    } else {
      return { ok: false, status: 'WAIT_HTF', style, candidate: false, setupLabel: 'Watch Reaksi HTF',
        reason: 'Sentuh area HTF ' + htfTouch.zone.label + ': mode watch struktur LTF (M15/H1), fokus cari MSS/Base LTF searah reaksi HTF (' + (dir > 0 ? 'BUY' : 'SELL') + '). Entry hanya sesudah MSS/Base LTF terkonfirmasi. Di luar area HTF bot kembali mode kontinuitas/pergerakan struktur.',
        area: { kind: htfTouch.zone.kind, lo: htfTouch.zone.lo, hi: htfTouch.zone.hi, score: htfTouch.zone.score, label: htfTouch.zone.label, reasons: ['sentuh area HTF, watch MSS/Base LTF'], candidate: false, setupLabel: 'Watch Reaksi HTF' },
        momentum, biasDir: bias, structDir: struct, structEvent, biasTf: 'H4', structTf: 'H1', triggerTf: 'M15', tfHierarchy: 'H4>H1>M15',
        htfWall: { blocked: true, kind: 'HTF-TOUCH', wall: htfTouch.zone, label: htfTouch.zone.label },
        ltf: { formed: false, missing: ['MSS/Base LTF searah reaksi HTF belum terkonfirmasi'], atrM1: null, atrM5: a } };
    }
  }
  if (htfWall.touch) {
    const reaction = -dir;
    const momR = botAlgoMomentum(triggerRows, reaction);
    const mssLtf = momR.strong || (structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === reaction && momR.displacement);
    const baseLtf = botAlgoAreas(triggerRows, reaction, price).some(z => z.fresh || z.touches <= 1);
    if (mssLtf || baseLtf) {
      htfReaction = { zone: htfWall.touch, kind: mssLtf ? 'MSS LTF' : 'Base LTF',
        label: 'reaksi HTF terkonfirmasi ' + (mssLtf ? 'MSS LTF (displacement+BOS M15)' : 'Base LTF M15') + ' sesudah sentuh ' + htfWall.touch.label + ' → arah dibalik searah reaksi HTF ' + (reaction > 0 ? 'BUY' : 'SELL') };
      dir = reaction; momentum = momR; trigger28 = botTrigger28(dir, triggerRows, structRows, a, pip);
      htfWall = botHtfWallInfo(htfSources, dir, price, a, pip);
    } else {
      return { ok: false, status: 'WAIT_HTF', style, candidate: false, setupLabel: 'Watch Reaksi HTF',
        reason: 'Sentuh area HTF ' + htfWall.touch.label + ': mode watch struktur LTF (M15/H1), fokus cari MSS/Base LTF searah reaksi HTF (' + (reaction > 0 ? 'BUY' : 'SELL') + '). Entry hanya sesudah MSS/Base LTF terkonfirmasi, bukan kandidat pola ' + (dir > 0 ? 'BUY' : 'SELL') + ' melawan HTF. Di luar area HTF bot kembali mode kontinuitas/pergerakan struktur.',
        area: { kind: htfWall.touch.kind, lo: htfWall.touch.lo, hi: htfWall.touch.hi, score: htfWall.touch.score, label: htfWall.touch.label, reasons: ['sentuh area HTF, watch MSS/Base LTF'], candidate: false, setupLabel: 'Watch Reaksi HTF' },
        momentum, biasDir: bias, structDir: struct, structEvent, biasTf: 'H4', structTf: 'H1', triggerTf: 'M15', tfHierarchy: 'H4>H1>M15',
        htfWall: { blocked: true, kind: 'HTF-TOUCH', wall: htfWall.touch, label: htfWall.touch.label },
        ltf: { formed: false, missing: ['MSS/Base LTF searah reaksi HTF belum terkonfirmasi'], atrM1: null, atrM5: a } };
    }
  }
  let areas = botAlgoAreas(zoneRows, dir, price)
    .map(z => ({ ...z, ...botAlgoScore(z, dir, price, rangeHi, rangeLo) }));
  if (biasNeutral) areas.forEach(z => { z.score = Math.max(0, z.score - 20); z.reasons = z.reasons.filter(r => r !== 'searah bias HTF').concat('bias HTF netral, pantulan LTF'); });
  if (structAgainst) areas.forEach(z => { z.score = Math.max(0, z.score - 10); z.reasons.push('struktur melawan bias HTF'); });
  // Ideal + terdekat: skor dikurangi penalti jarak (ATR struktur), maks 30.
  // v297: jarak diukur ke entry limit di dalam zona, dan zona yang entry-nya
  // lebih jauh dari maxDistAtr x ATR struktur DILEWATI (bukan sekadar
  // dipenalti) ke kandidat terdekat berikutnya atau pantulan LTF.
  // v320: kandidat tanpa konfirmasi 28Des tidak boleh jauh (disiplin lama:
  // entry dekat harga/setup); area kuat/NOW tetap batas penuh v297/v318.
  const maxDistAtr = trigger28.confirmed ? (cfg.maxDistAtr || 3) : Math.min(cfg.maxDistAtr || 3, style === 'Intraday' ? 2 : 1.5);
  const entryOf = z => dir > 0 ? z.hi - 0.4 * (z.hi - z.lo) : z.lo + 0.4 * (z.hi - z.lo);
  const distAtr = z => a > 0 ? Math.abs(price - entryOf(z)) / a : 99;
  const sortAreas = list => list.sort((x, y) => (y.score - Math.min(30, distAtr(y) * 8)) - (x.score - Math.min(30, distAtr(x) * 8)) || distAtr(x) - distAtr(y));
  let nearAreas = sortAreas(areas.filter(z => distAtr(z) <= maxDistAtr));
  let ltfBounce = false;
  if (!nearAreas.length) {
    // Semua zona TF zona terlalu jauh: pantulan LTF dari area struktur
    // struktur (M5 scalping / H1 intraday) yang masih dalam batas jarak.
    const ltf = botAlgoAreas(structRows, dir, price)
      .map(z => ({ ...z, ...botAlgoScore(z, dir, price, rangeHi, rangeLo) }))
      .filter(z => distAtr(z) <= maxDistAtr);
    ltf.forEach(z => { z.score = Math.max(0, z.score - 10); z.reasons.push('pantulan LTF terdekat, zona TF utama terlalu jauh (> ' + maxDistAtr + 'x ATR)'); });
    nearAreas = sortAreas(ltf);
    ltfBounce = nearAreas.length > 0;
  }
  let best = nearAreas[0] || null;
  let swingFallback = false;
  if (!best) {
    // Tidak ada OB/FVG dalam batas jarak: demand/supply swing struktur
    // terdekat, dijepit agar entry tetap dalam batas jarak dari live.
    swingFallback = true;
    const sRef = structRows.slice(-30);
    const sHi = Math.max(...sRef.map(c => c.h)), sLo = Math.min(...sRef.map(c => c.l));
    const w = Math.max(a * 0.5, pip * 3);
    const capPx = maxDistAtr * a;
    if (dir > 0) {
      const hi = Math.min(price - pip * 3, Math.max(sLo + w, price - capPx * 0.9));
      const lo = hi - w;
      best = { kind: 'DEMAND', lo, hi, touches: 1, fresh: false, displacement: false,
        score: 35 + (pos0 < 0.4 ? 10 : 0), reasons: ['demand swing LTF terdekat dalam batas jarak', pos0 < 0.4 ? 'di area discount' : 'pantulan range'] };
    } else {
      const lo = Math.max(price + pip * 3, Math.min(sHi - w, price + capPx * 0.9));
      const hi = lo + w;
      best = { kind: 'SUPPLY', lo, hi, touches: 1, fresh: false, displacement: false,
        score: 35 + (pos0 > 0.6 ? 10 : 0), reasons: ['supply swing LTF terdekat dalam batas jarak', pos0 > 0.6 ? 'di area premium' : 'pantulan range'] };
    }
    if (biasNeutral) best.reasons.push('bias HTF netral, pantulan LTF');
    if (structAgainst) { best.score = Math.max(0, best.score - 10); best.reasons.push('struktur melawan bias HTF'); }
  }
  const strong = best.score >= BOT_ALGO_CFG.minZoneScore && !biasNeutral && !structAgainst && !swingFallback && !ltfBounce;
  const candidate = !strong;
  if (trigger28.confirmed && !strong) { best.score = Math.min(69, best.score + 8); best.reasons.push(trigger28.label); }
  const setupLabel = strong ? 'Area Kuat' : (trigger28.confirmed ? 'Kandidat Pantulan Terkonfirmasi 28Des' : 'Kandidat Pantulan Terdekat');
  const areaInfo = {
    kind: best.kind, lo: best.lo, hi: best.hi, score: best.score,
    label: best.kind + ' ' + cfg.zoneTf.toUpperCase() + ' ' + style + ' skor ' + best.score,
    reasons: best.reasons, candidate, setupLabel,
    distPips: Math.round(Math.abs(price - entryOf(best)) / pip * 10) / 10,
    distAtr: Math.round(distAtr(best) * 100) / 100, maxDistAtr,
  };
  const conviction = candidate ? Math.min(69, best.score) : Math.min(92, best.score);
  // Plan LIMIT pantulan: entry di dalam zona, SL di luar zona + buffer ATR.
  // Risiko dijaga dalam batas pip: SL terlalu sempit dilebarkan, risiko
  // terlalu besar -> entry digeser lebih dalam ke zona (bukan sinyal ditolak).
  const limitPlan = () => {
    let entry = dir > 0 ? best.hi - 0.4 * (best.hi - best.lo) : best.lo + 0.4 * (best.hi - best.lo);
    let sl = dir > 0 ? best.lo - 0.1 * a : best.hi + 0.1 * a;
    let risk = Math.abs(entry - sl);
    // v318: risiko minimum juga berbasis ATR struktur agar intraday
    // selalu lebih lebar dari scalping. v321: 0.8x ATR H1 intraday
    // setara 1.6x ATR M15 lama; scalping tetap 0.8x ATR M5.
    const minRisk = Math.max(cfg.minSlPips * pip, a * 0.8), maxRisk = cfg.maxSlPips * pip;
    if (risk < minRisk) { sl = entry - dir * minRisk; risk = minRisk; }
    if (risk > maxRisk) { entry = sl + dir * maxRisk; risk = maxRisk; }
    return { entry, sl, risk };
  };
  const lp = limitPlan();
  // v333: BUY di bawah OB sell/supply HTF kuat (simetris SELL di atas
  // demand) yang TP-nya menembus dinding: skor diturunkan, dipaksa
  // kandidat, TP dipotong sebelum dinding HTF, berlabel jujur.
  const wc = botHtfWallCheck(htfWall, dir, lp.entry, lp.risk, 2 * lp.risk, pip);
  let wallPenalty = 0, tpCap = null;
  if (wc.blocked && wc.kind === 'HTF-WALL') {
    wallPenalty = 30 + (wc.roomR < 0.5 ? 15 : 0);
    tpCap = wc.wall.edge - dir * Math.max(2 * pip, 0.05 * a);
    best.score = Math.max(0, best.score - wallPenalty);
    best.reasons.push(wc.label + ' — skor -' + wallPenalty + ', TP dipotong sebelum dinding HTF');
    areaInfo.score = best.score; areaInfo.reasons = best.reasons;
  }
  const capTp = v => tpCap == null ? v : (dir > 0 ? Math.min(v, tpCap) : Math.max(v, tpCap));
  const finalCandidate = candidate || wallPenalty > 0;
  const finalSetupLabel = finalCandidate ? (trigger28.confirmed ? 'Kandidat Pantulan Terkonfirmasi 28Des' : 'Kandidat Pantulan Terdekat') : setupLabel;
  const finalConviction = finalCandidate ? Math.min(69, best.score) : conviction;
  areaInfo.candidate = finalCandidate; areaInfo.setupLabel = finalSetupLabel;
  // v303 urutan cek pemilik: BUY/SELL NOW dicek DULU (dua arah), baru LIMIT.
  // NOW tidak mengarang: wajib konfirmasi struktur (bias HTF searah atau
  // BOS/CHoCH close TF struktur searah), displacement+BOS trigger, area
  // kuat skor >= 70, harga di zona atau sudah melewati entry limit
  // (>0.75x ATR), tidak extended (>2.5x ATR = chasing, ditolak ke LIMIT
  // pullback), SL dalam batas per simbol dan ruang likuiditas >= 1R.
  const structConfirmFor = d => bias === d || !!(structEvent && Number(structEvent.dir) === d);
  const nowEval = (d, areaBest, areaStrong, limitEntry, mom) => {
    const missing = [];
    if (!mom.strong) missing.push(...(mom.missing && mom.missing.length ? mom.missing : ['momentum trigger belum kuat']));
    if (!structConfirmFor(d)) missing.push('konfirmasi struktur (bias HTF/BOS/CHoCH close) belum searah ' + (d > 0 ? 'BUY' : 'SELL'));
    if (!areaBest || !areaStrong) missing.push('area belum kuat (skor ' + (areaBest ? areaBest.score : 0) + '/100, perlu >= ' + BOT_ALGO_CFG.minZoneScore + ')');
    const past = a > 0 ? (d * (price - limitEntry)) / a : 0;
    const inZoneNow = !!(areaBest && price >= areaBest.lo && price <= areaBest.hi);
    if (past > BOT_ALGO_CFG.now.maxExtendedAtr) missing.push('extended ' + past.toFixed(2) + 'x ATR dari entry limit (maks ' + BOT_ALGO_CFG.now.maxExtendedAtr + 'x, anti-chasing)');
    else if (!(past > BOT_ALGO_CFG.now.limitDistAtr || inZoneNow)) missing.push('harga belum di zona/melewati entry limit (' + past.toFixed(2) + 'x ATR), LIMIT lebih realistis');
    const impulse = triggerRows.slice(-6);
    let sl = d > 0 ? Math.min(...impulse.map(c => c.l)) - 0.1 * a : Math.max(...impulse.map(c => c.h)) + 0.1 * a;
    let slPips = Math.abs(price - sl) / pip;
    if (slPips < cfg.minSlPips) { sl = price - d * cfg.minSlPips * pip; slPips = cfg.minSlPips; }
    const risk = Math.abs(price - sl);
    const liqRoom = d * ((d > 0 ? rangeHi : rangeLo) - price);
    if (slPips > cfg.maxSlPips) missing.push('SL NOW ' + Math.round(slPips) + ' pip melewati batas ' + cfg.maxSlPips + ' pip');
    if (liqRoom > 0 && liqRoom < risk * BOT_ALGO_CFG.now.minRrTp1) missing.push('ruang ke likuiditas lawan < 1R');
    const wi = botHtfWallInfo(htfSources, d, price, a, pip);
    const wcNow = botHtfWallCheck(wi, d, price, risk, risk * BOT_ALGO_CFG.now.minRrTp1, pip);
    if (wcNow.blocked) missing.push(wcNow.label);
    const tpCapNow = wi.nearest && d * (wi.nearest.edge - price) < 2 * risk ? wi.nearest.edge - d * Math.max(2 * pip, 0.05 * a) : null;
    return { dir: d, signal: d > 0 ? 'BUY' : 'SELL', valid: !missing.length, missing, pastLimitAtr: Math.round(past * 100) / 100, inZone: inZoneNow, entry: price, sl, risk, score: areaBest ? areaBest.score : 0, momentum: mom, htfWall: wcNow, tpCap: tpCapNow };
  };
  const oppDir = -dir;
  const oppAreas = botAlgoAreas(zoneRows, oppDir, price)
    .map(z => ({ ...z, ...botAlgoScore(z, oppDir, price, rangeHi, rangeLo) }));
  oppAreas.forEach(z => { if (bias !== oppDir) z.score = Math.max(0, z.score - 20); });
  const oppEntryOf = z => oppDir > 0 ? z.hi - 0.4 * (z.hi - z.lo) : z.lo + 0.4 * (z.hi - z.lo);
  const oppBest = oppAreas.filter(z => a > 0 && Math.abs(price - oppEntryOf(z)) / a <= maxDistAtr)
    .sort((x, y) => y.score - x.score || Math.abs(price - oppEntryOf(x)) - Math.abs(price - oppEntryOf(y)))[0] || null;
  const oppStrong = !!(oppBest && oppBest.score >= BOT_ALGO_CFG.minZoneScore && structEvent && structEvent.type === 'CHoCH' && Number(structEvent.dir) === oppDir);
  const nowPrimary = nowEval(dir, best, strong, lp.entry, momentum);
  const nowOpp = nowEval(oppDir, oppBest, oppStrong, oppBest ? oppEntryOf(oppBest) : price, botAlgoMomentum(triggerRows, oppDir));
  const nowBuy = dir > 0 ? nowPrimary : nowOpp;
  const nowSell = dir < 0 ? nowPrimary : nowOpp;
  const validNow = nowPrimary.valid ? nowPrimary : (nowOpp.valid ? nowOpp : null);
  const nowLabel = validNow
    ? 'Cek NOW dulu: ' + validNow.signal + ' NOW valid (konfirmasi struktur + displacement body ' + validNow.momentum.bodyAtr + 'x ATR + BOS trigger, area skor ' + validNow.score + '/100) → eksekusi NOW, LIMIT tidak dipakai.'
    : 'Cek NOW dulu: BUY NOW tidak valid (' + nowBuy.missing.join('; ') + '); SELL NOW tidak valid (' + nowSell.missing.join('; ') + ') → LIMIT order area terdekat struktur berjalan.';
  const nowCheck = { checked: true, order: 'NOW→LIMIT', valid: !!validNow, signal: validNow ? validNow.signal : null, label: nowLabel,
    buy: { valid: nowBuy.valid, missing: nowBuy.missing }, sell: { valid: nowSell.valid, missing: nowSell.missing } };
  if (validNow) {
    const d = validNow.dir, isPrimary = d === dir;
    const areaN = isPrimary ? areaInfo : { kind: oppBest.kind, lo: oppBest.lo, hi: oppBest.hi, score: oppBest.score,
      label: oppBest.kind + ' ' + cfg.zoneTf.toUpperCase() + ' ' + style + ' skor ' + oppBest.score, reasons: oppBest.reasons, candidate: false, setupLabel: 'Area Kuat',
      distPips: 0, distAtr: 0, maxDistAtr };
    return {
      ok: true, status: 'SIGNAL', style, candidate: false, setupLabel: 'Area Kuat', price, atrStruct: a, maxDistAtr, biasDir: bias, structDir: struct, structEvent, biasTf: cfg.biasTf.toUpperCase(), structTf: cfg.structTf.toUpperCase(), triggerTf: cfg.triggerTf.toUpperCase(), tfHierarchy: style === 'Intraday' ? 'H4>H1>M15' : 'M15>M5>M1', score: validNow.score, scenario: null, scenarioLabel: null,
      signal: validNow.signal, execution: 'NOW', orderType: 'MARKET',
      entry: validNow.entry, sl: validNow.sl,
      tp1: (validNow.tpCap == null ? validNow.entry + d * validNow.risk : (d > 0 ? Math.min(validNow.entry + d * validNow.risk, validNow.tpCap) : Math.max(validNow.entry + d * validNow.risk, validNow.tpCap))),
      tp2: (validNow.tpCap == null ? validNow.entry + d * validNow.risk * 1.5 : (d > 0 ? Math.min(validNow.entry + d * validNow.risk * 1.5, validNow.tpCap) : Math.max(validNow.entry + d * validNow.risk * 1.5, validNow.tpCap))),
      tp3: (validNow.tpCap == null ? validNow.entry + d * validNow.risk * 2 : (d > 0 ? Math.min(validNow.entry + d * validNow.risk * 2, validNow.tpCap) : Math.max(validNow.entry + d * validNow.risk * 2, validNow.tpCap))),
      conviction: Math.min(92, validNow.score), area: areaN, momentum: validNow.momentum, nowCheck, trigger28, htfWall: validNow.htfWall || null,
      reason: nowLabel + (htfReaction ? ' ' + htfReaction.label + '.' : '') + ' Entry harga sekarang, SL di balik impulse terakhir, TP RR 1:1/1:1.5/1:2' + (validNow.tpCap != null ? ' dipotong sebelum dinding HTF' : '') + '.',
    };
  }
  const { entry, sl, risk } = lp;
  const why = candidate
    ? 'Kandidat Pantulan Terdekat (bukan area kuat): ' + (biasNeutral ? 'bias HTF netral, pantulan LTF; ' : '') + (structAgainst ? 'struktur melawan bias HTF; ' : '') + 'zona ' + areaInfo.label + ' skor ' + best.score + '/100 (< ' + BOT_ALGO_CFG.minZoneScore + '), jarak entry ' + areaInfo.distPips + ' pip (' + areaInfo.distAtr + 'x ATR, batas ' + maxDistAtr + 'x ATR) dari harga. ' + best.reasons.join(', ') + '.'
    : 'LIMIT di area kuat ' + areaInfo.label + ': ' + best.reasons.join(', ') + '.' + (momentum.strong ? ' Momentum kuat, tetapi harga masih dekat area sehingga limit tetap realistis.' : '');
  return {
    ok: true, status: 'SIGNAL', style, candidate: finalCandidate, setupLabel: finalSetupLabel, price, atrStruct: a, maxDistAtr, biasDir: bias, structDir: struct, structEvent, biasTf: cfg.biasTf.toUpperCase(), structTf: cfg.structTf.toUpperCase(), triggerTf: cfg.triggerTf.toUpperCase(), tfHierarchy: style === 'Intraday' ? 'H4>H1>M15' : 'M15>M5>M1', score: best.score, scenario: null, scenarioLabel: null,
    signal: dir > 0 ? 'BUY' : 'SELL', execution: 'LIMIT', orderType: 'LIMIT',
    entry, sl,
    tp1: capTp(entry + dir * risk), tp2: capTp(entry + dir * risk * 1.5), tp3: capTp(entry + dir * risk * 2),
    conviction: finalConviction, area: areaInfo, momentum, nowCheck, trigger28, htfWall: wc,
    reason: nowLabel + ' ' + why + (htfReaction ? ' ' + htfReaction.label + '.' : ' Di luar area HTF: mode kontinuitas/pergerakan struktur.') + ' ' + wc.label + '. Konfirmasi 28Des: ' + trigger28.label + '. Entry LIMIT di zona, SL di luar zona + buffer ATR, TP RR 1:1/1:1.5/1:2' + (tpCap != null ? ' dipotong sebelum dinding HTF' : '') + '.',
  };
}

function runBot(ctx, d, botStyle = 'Scalping') {
  // FULL ALGORITMA: keputusan hanya dari evaluateBotAlgo, tanpa API AI.
  const style = botStyle === 'Intraday' ? 'Intraday' : 'Scalping';
  const candles = {
    m1: closed(d.m1, TFMS.m1), m5: closed(d.m5, TFMS.m5), m15: closed(d.m15, TFMS.m15),
    h1: closed(d.h1, TFMS.h1), h4: closed(d.h4, TFMS.h4),
  };
  const verdict = evaluateBotAlgo({ style, symbol: ctx.symbol, candles, price: ctx.price, pip: ctx.pip });
  if (!verdict.ok) {
    const out = standby(ctx, 'scalperbot', verdict.reason);
    out.signal.status = verdict.status || 'LOADING';
    out.signal.state = verdict.status || 'LOADING';
    out.signal.area = verdict.area || null;
    out.signal.momentum = verdict.momentum || null;
    out.signal.ai = false;
    out.signal.source = 'bot-algorithm';
    out.facts = {
      symbol: ctx.symbol, style: 'scalperbot', botStyle: style, status: verdict.status || 'LOADING', ltf: verdict.ltf || null,
      why: verdict.reason, area: verdict.area || null, momentum: verdict.momentum || null, trigger28: verdict.trigger28 || null, nowCheck: verdict.nowCheck || null, dec: ctx.dec, price: ctx.f(ctx.price),
      preReason: { id: verdict.reason, en: verdict.reason, ai: false },
    };
    out.wait = true;
    out.area = verdict.area || null;
    out.momentum = verdict.momentum || null;
    out.reason = verdict.reason;
    return out;
  }
  const dirB = verdict.signal === 'BUY' ? 1 : -1;
  const risk = Math.abs(verdict.entry - verdict.sl);
  const p = {
    dir: dirB, entry: verdict.entry, sl: verdict.sl, type: verdict.execution === 'NOW' ? 'MARKET' : 'LIMIT',
    tps: [verdict.tp1, verdict.tp2, verdict.tp3], tpCount: 3,
    riskPips: ctx.dp(risk / ctx.pip), conviction: verdict.conviction,
    setupType: { type: (verdict.setupLabel ? verdict.setupLabel + ' ' : verdict.candidate ? 'Kandidat Pantulan Terdekat ' : verdict.execution === 'NOW' ? verdict.signal + ' NOW Momentum Kuat ' : 'Bot Area Kuat ') + style, id: verdict.area ? verdict.area.label : 'Bot' },
    scenario: { id: verdict.scenario || null, name: (verdict.scenarioLabel ? verdict.scenarioLabel + ' · ' : '') + ( (verdict.setupLabel ? verdict.setupLabel + ' ' : verdict.candidate ? 'Kandidat Pantulan Terdekat ' : verdict.execution === 'NOW' ? verdict.signal + ' NOW ' : 'Bot Area Kuat ') + style), why: verdict.reason },
    orderReason: verdict.reason, cancelDistPips: verdict.execution === 'NOW' ? 0 : 150, steps: [], zone: null,
  };
  const s = sigOf(p, ctx, style);
  s.style = 'scalperbot';
  s.botStyle = style;
  s.tier = 'BOT_ALGORITHM';
  s.area = verdict.area || null;
  s.candidate = !!verdict.candidate;
  s.setupLabel = verdict.setupLabel || (verdict.candidate ? 'Kandidat Pantulan Terdekat' : 'Area Kuat');
  s.scenarioLabel = verdict.scenarioLabel || null;
  s.execution = verdict.execution || 'LIMIT';
  s.momentum = verdict.momentum || null;
  s.zoneLabel = verdict.area ? verdict.area.label : '';
  s.ai = false;
  s.source = 'bot-algorithm';
  s.expiresAt = Date.now() + (verdict.expireMs || (style === 'Intraday' ? 480 * 6e4 : 50 * 6e4));
  s.ltf = verdict.ltf || null; s.expireMs = verdict.expireMs || null;
  const f = {
    symbol: ctx.symbol, style: 'scalperbot', botStyle: style, status: s.status, signal: s.signal,
    orderType: s.orderType, execution: s.execution, momentum: verdict.momentum || null, entry: s.entry, sl: s.sl, tp1: s.tp1, tp2: s.tp2, tp3: s.tp3, tp4: null, tp5: null,
    area: verdict.area || null, candidate: !!verdict.candidate, setupLabel: verdict.setupLabel || null, dec: ctx.dec, price: ctx.f(ctx.price),
    conviction: verdict.conviction, convictionLevel: s.convictionLevel,
    setup: p.setupType.type, scenarioName: p.scenario.name, scenarioLabel: verdict.scenarioLabel || null, scenarioWhy: verdict.reason,
    orderReason: verdict.reason, cancelDistPips: 150,
    tfSummary: [style === 'Intraday' ? 'H4 > H1 > M15 (bias H4, zona+struktur H1, trigger M15)' : 'M15 > M5 > M1 (bias M15, zona+struktur M5, trigger M1)'],
    visionStatus: 'bot-algorithm',
    preReason: { id: verdict.reason, en: verdict.reason, ai: false },
  };
  return { signal: s, facts: f };
}

function lifecycle(prev, sym, style, price, pip, data) {
  if (!isValidStoredSig(prev) || prev.symbol !== sym || prev.style !== style) return null;
  if (prev.status === 'TP3_HIT' || prev.finished) return null;
  const exp = Number(prev.expiresAt);
  if (!Number.isFinite(exp) || Date.now() > exp) return { dead: true, out: 'EXPIRED', prev };
  const dir = prev.signal === 'BUY' ? 1 : -1;
  const sl = Number(prev.sl), e = Number(prev.entry);
  if (![sl, e].every(Number.isFinite) || sl === e) return null;
  const risk0 = Math.abs(e - sl);
  const plan = TP_PLAN[prev.style] || TP_PLAN.Scalping;
  const rawT = [prev.tp1, prev.tp2, prev.tp3].map(v => (isNum(v) ? Number(v) : NaN));
  const t = [0, 1, 2].map(i => {
    if (i >= plan.count) return NaN;
    const v = rawT[i];
    if (Number.isFinite(v) && v !== e && v !== 0) return v;
    const base = plan.mode === 'PIP' ? plan.targets[i] * pip : risk0 * plan.targets[i];
    return e + dir * base;
  });
  if (!Number.isFinite(t[0])) return null;

  const tfKey = (style === 'scalperbot' || (prev.style || 'Scalping') === 'Scalping') ? 'm1' : (TF_ROLE[prev.style] || TF_ROLE.Scalping).ltf;
  const ms = TFMS[tfKey] || 3e5;
  const rows = clean((data && data[tfKey]) || []);
  const start = Number(prev.lastTickAt) || Number(prev.createdAt) || Date.now();
  let win = rows.filter(c => tsMs(c.t) + ms > start && tsMs(c.t) <= Date.now());
  const noCandles = !win.length;
  if (!win.length) win = [{ t: Date.now(), h: price, l: price, c: price }];
  let filled = prev.status !== 'PENDING' || Number(prev.filledAt) > 0;
  let filledAt = Number(prev.filledAt) || 0;
  const hits = new Set(Array.isArray(prev.tpHits) ? prev.tpHits.filter(n => n <= 3) : []);
  let be = !!prev.be || hits.has(1);
  let dead = null;
  const lastIdx = 3;
  const cancelDist = Number(prev.cancelDistPips) || Math.max(150, Math.round((risk0 / pip) * 3.5));
  for (const c of win) {
    if (!filled) {
      // Pembatasan jarak pip dihapus: pending hanya batal jika SL tersentuh sebelum entry atau expired
      const slPreHit = dir === 1 ? c.l <= sl : c.h >= sl;
      if (slPreHit) { dead = { out: 'CANCELLED' }; break; }
      if (dir === 1 ? c.l <= e : c.h >= e) { filled = true; filledAt = tsMs(c.t); } else continue;
    }
    const slEff = be ? e : sl;
    if (dir === 1 ? c.l <= slEff : c.h >= slEff) { dead = { out: be ? 'BE' : 'SL' }; break; }
    for (let i = 0; i < lastIdx; i++) {
      const v = t[i];
      if (Number.isFinite(v) && !hits.has(i + 1) && (dir === 1 ? c.h >= v : c.l <= v)) hits.add(i + 1);
    }
    if (hits.has(1)) be = true;
    if (hits.has(lastIdx)) { dead = { out: 'TPMAX' }; break; }
  }
  const maxHit = hits.size ? Math.max(...hits) : 0;
  const patch = { dataStale: noCandles, tpHits: [...hits].sort((a, b) => a - b), tpHitCount: hits.size, maxTpHit: maxHit, be, slBe: be ? e : null, filledAt: filledAt || null, lastTickAt: Date.now() };
  if (dead && dead.out === 'TPMAX') return { dead: true, out: 'TP3', prev, patch: { ...patch, status: 'TP3_HIT', state: 'TP3', finished: true } };
  if (dead) return { dead: true, out: dead.out, prev, patch };
  let status, state;
  if (!filled) { status = 'PENDING'; state = 'LIMIT_PLACED'; }
  else if (maxHit >= 1) { status = 'TP' + maxHit + '_HIT'; state = 'TP' + maxHit; }
  else { status = 'RUNNING'; state = filledAt ? 'FILLED' : 'CONFIRMED'; }
  return { dead: false, prev, patch: { ...patch, status, state } };
}

const SYS_VIS = `Kamu adalah analis market structure profesional yang membaca screenshot chart (maksimal 3 gambar, diurutkan dari timeframe tertinggi ke terendah) lalu memberi keputusan trading untuk mode yang diminta (scalping, intraday, atau swing). Kamu tidak punya data angka selain yang terlihat di gambar dan di teks pendamping.

[MODE KETAT: HANYA FAKTA] [/crosscheck] [Verifikasi Fakta] [Sertakan Sumber] [Ultrathink / Berpikir Bertahap] [/red-team] [First Principles]: Dilarang mengarang level yang tidak terbaca di sumbu chart. Sebelum mengunci keputusan entry, lakukan uji /red-team (kritik celah kenapa setup ini bisa kena SL: cek apakah melawan tangga BOS kuat, entry terlalu dekat Supply/Demand lawan, atau SL terlalu sempit; jika cacat, perbaiki zona entry/SL sebelum output).

Aturan kerja (Pipeline 7 Tahap):
(1) Tahap 0 Validasi Gambar: catat pair, timeframe, rentang_harga [bawah, atas], skala (linear|log), warna candle, apakah candle terakhir sudah tutup (tutup|berjalan|tidak_jelas), kesinkronan harga antar gambar (selisih > 0.3x ATR LTF = tidak sinkron), dan kejelasan (jelas|cukup|buruk). Hasil: LAYAK | LAYAK_DENGAN_CATATAN | TIDAK_LAYAK. Jika TIDAK_LAYAK (gambar buram total/bukan chart), isi minta_gambar_ulang (gambar mana yang harus diganti). Jika gambar masih terbaca, WAJIB tetap keluarkan BUY atau SELL.
(2) Tahap 1 Kalibrasi Sumbu & ATR Visual: baca minimal tiga label harga di sumbu kanan, interpolasi level, perkirakan ATR visual dari rata-rata range ~14 candle terakhir per TF, dan pakai toleransi baca 0.1–0.2x ATR. Level di luar rentang sumbu tidak boleh diklaim terbaca.
(3) Tahap 2 Kondisi Market & Bias: baca top-down (HTF -> MTF -> LTF) murni dari struktur teknikal gambar (tanpa asumsi fundamental/makro) dan tentukan kondisi tiap gambar (Tren impulsif | Koreksi/retracement | Range/konsolidasi | Manipulasi/sweep | Transisi/pembalikan | Ekspansi), lalu bias (bullish|bearish|netral) + kekuatan (kuat|sedang|lemah) + keselarasan antar-timeframe.
(4) Tahap 3 Peta Area: petakan Dealing Range (high, low, posisi_harga: premium|discount|equilibrium), POI utama (OB|FVG|Breaker|IFVG) + skor kualitas 0–5, serta likuiditas atas/bawah (EQH/EQL, PDH/PDL, high/low sesi jika tampak). Beri keyakinan bacaan JELAS, SAMAR, atau TIDAK TERLIHAT; hanya JELAS yang boleh menjadi dasar utama (SAMAR maks skor 3).
(5) Periksa detail tersembunyi & jebakan visual (tulis di detail_tersembunyi): sweep palsu vs nyata, EQH/EQL, inducement, IFVG/breaker tersembunyi, gap, volume imbalance, displacement lemah, mitigasi parsial, candle belum tutup (dilarang jadi BOS/CHoCH), level di luar layar, skala otomatis, warna terbalik, garis buatan pengguna. Hal yang tidak jelas tulis di tidak_terlihat (jangan mengarang!).
(6) Tahap 4 Skenario: buat 3 skenario (utama, alternatif, netral) dengan probabilitas kasar (mis. 55/30/15) dan invalidasi jelas.
(7) Tahap 5 Trigger & Eksekusi:
   - Paket TF per mode: Scalping (H1/M15/M5), Intraday (H4/H1/M15), Swing (D1/H4/H1). Jika hanya 2 gambar (HTF+LTF): skor -10 dan MARKET dilarang. Jika hanya 1 gambar: tetap WAJIB pilih BUY_LIMIT atau SELL_LIMIT pada POI terdekat dengan skor disesuaikan.
   - PENGETATAN ZONA ENTRY (WAJIB): Pilih HANYA POI berkeyakinan JELAS (skor >= 4) yang berada di area Extremum (Discount untuk BUY / Premium untuk SELL), memiliki displacement/FVG nyata, belum termitigasi penuh, dan berada di balik inducement (EQH/EQL); DILARANG mengambil zona tengah range (Equilibrium) atau zona lemah yang belum menyapu likuiditas di depannya!
   - Entry default LIMIT (zona/tepi POI ~40% kedalaman); MARKET hanya jika harga sudah di dalam zona dan konfirmasi sudah tutup.
(8) SL & TP: SL di balik extreme sweep atau ujung jauh area + buffer ~0.15x ATR visual TF eksekusi (dilarang di tengah area). TP1 = 1:1, TP2 = 1:1.5, TP3 = 1:2 dari jarak entry-SL (sistem yang menghitung; likuiditas hanya konteks).
(9) Sistem Skor Konfluensi (0–100): Keselarasan TF (20), Kualitas area (20), Sapuan likuiditas (15), Konfirmasi struktur candle tutup (15), Posisi premium/discount (10), RR & ruang target (10), Waktu/sesi/killzone (5), Kejelasan gambar (5). Penalti Risiko: ekspansi tanpa struktur (-20), bias HTF lawan (-20), LAYAK_DENGAN_CATATAN (-10), hanya 2 gambar (-10), tiap level SAMAR (-5, maks -15). Skor < 65 -> tetap WAJIB pilih BUY_LIMIT atau SELL_LIMIT di area pantulan/zona terkuat dengan skor rendah (45–64) sebagai tanda risiko tinggi (DILARANG WAIT/NO_TRADE).
(10) Setiap keputusan wajib menyertakan bukti (nomor gambar, posisi candle dari kanan, level sumbu).

Tulis setiap nilai teks singkat & padat (maks 1 kalimat) agar respons cepat. Balas HANYA JSON valid dengan format:
{
  "mode": "scalping | intraday | swing",
  "pair": "XAUUSD",
  "decimals": 2,
  "validasi_gambar": [{ "gambar": 1, "pair": "...", "tf": "H1", "rentang_harga": [0, 0], "skala": "linear", "candle_terakhir": "tutup", "kejelasan": "jelas" }],
  "hasil_validasi": "LAYAK | LAYAK_DENGAN_CATATAN | TIDAK_LAYAK",
  "kalibrasi": { "harga_terakhir": 0, "atr_visual": { "HTF": 0, "MTF": 0, "LTF": 0 }, "toleransi_baca": 0 },
  "market_state": { "HTF": "...", "MTF": "...", "LTF": "..." },
  "bias": { "arah": "bullish | bearish | netral", "kekuatan": "kuat | sedang | lemah", "alasan": "..." },
  "peta_area": {
    "poi_utama": { "jenis": "OB|FVG|Breaker|IFVG", "gambar": 2, "zona": [0, 0], "skor": 0, "keyakinan": "JELAS | SAMAR" },
    "likuiditas_atas": [{ "level": 0, "jenis": "EQH|PDH|High", "keyakinan": "JELAS | SAMAR" }],
    "likuiditas_bawah": [{ "level": 0, "jenis": "EQL|PDL|Low", "keyakinan": "JELAS | SAMAR" }],
    "dealing_range": { "high": 0, "low": 0, "posisi_harga": "premium | discount | equilibrium" }
  },
  "detail_tersembunyi": ["..."],
  "tidak_terlihat": ["..."],
  "skenario": [
    { "nama": "utama", "probabilitas": 55, "rencana": "...", "invalidasi": "..." },
    { "nama": "alternatif", "probabilitas": 30, "rencana": "...", "invalidasi": "..." },
    { "nama": "netral", "probabilitas": 15, "rencana": "..." }
  ],
  "keputusan": "BUY_LIMIT | SELL_LIMIT | BUY_MARKET | SELL_MARKET",
  "signal": "BUY | SELL",
  "orderType": "LIMIT | MARKET",
  "zona_entry": [0, 0],
  "entry": 0,
  "sl": 0,
  "tp1": 0,
  "tp2": 0,
  "tp3": 0,
  "rr": 1.5,
  "skor": 75,
  "bukti": ["Gambar 2: ..."],
  "alasan_menunggu": "...",
  "minta_gambar_ulang": "...",
  "perImageAnalyses": ["..."],
  "reason": "Ringkasan 2-3 kalimat Bahasa Indonesia",
  "reasonEn": "Summary 2-3 sentences English"
}`;

async function handleVision(body, lang, res) {
  const imgs = (Array.isArray(body.images) ? body.images : []).filter(s => typeof s === 'string' && s.startsWith('data:image/')).slice(0, 3);
  if (!imgs.length) return res.status(200).json({ ok: false, reason: 'Gambar tidak valid.' });
  const panelCount = Math.max(imgs.length, Number(body.imageCount) || imgs.length);
  const style = normStyle(body.style);
  const vPrice = Number(body.price ?? body.livePrice ?? body.last ?? 0);
  const hintSym = normSymbol(body.pair || body.symbol || 'XAUUSD');

  let j = null;
  let visErr = '';
  if (VIS_KEYS.length) {
    const modeRoleGuide = style === 'Swing'
      ? 'MODE SWING (tahan berhari-hari). Paket TF: Gambar 1 D1 = bias arah, Gambar 2 H4 = zona POI, Gambar 3 H1 = trigger & entry. SL di balik swing H4 (lebih lebar).'
      : style === 'Intraday'
        ? 'MODE INTRADAY (selesai dalam hari yang sama). Paket TF: Gambar 1 H4 = bias arah, Gambar 2 H1 = zona POI, Gambar 3 M15 = trigger & entry. SL di balik swing M15-H1.'
        : 'MODE SCALPING (eksekusi cepat, target pendek). Paket TF: Gambar 1 H1 = bias arah, Gambar 2 M15 = zona POI, Gambar 3 M5 = trigger & entry. SL ketat di balik swing/sweep M5-M15.';
    const panelNote = panelCount > 1 && imgs.length === 1
      ? ('Gambar ini adalah gabungan ' + panelCount + ' panel chart (GAMBAR 1 s/d GAMBAR ' + panelCount + ').')
      : ('Jumlah gambar: ' + panelCount + (panelCount === 2 ? ' (2 gambar: skor -10 & MARKET dilarang)' : panelCount === 1 ? ' (1 gambar: peta area & skenario WAIT kecuali recheck)' : ' (normal 3 gambar HTF->MTF->LTF)') + '.');
    const content = [
      { type: 'text', text: modeRoleGuide + ' ' + panelNote + (vPrice > 0 ? ' HARGA TERAKHIR (live): ' + vPrice + '.' : '') + ' Teknikal murni dari gambar (tanpa fundamental). Baca PAIR dari header/pojok kiri atas chart (mis. XAUUSD, BTCUSD, EURUSD, GBPJPY, USTEC, US30) dan isi field pair dengan akurat. WAJIB BUY atau SELL; balas JSON sesuai format.' },
      ...imgs.flatMap((u, i) => [{ type: 'text', text: (imgs.length > 1 ? 'Gambar ' + (i + 1) + ':' : 'Chart:') }, { type: 'image_url', image_url: { url: u, detail: 'auto' } }]),
    ];
    const tokLim = panelCount >= 2 ? 2200 : 1800;
    const visTimeout = AI_WAIT_MS;
    const tryModels = [...VIS_MODELS, ...(typeof AI_MODELS !== 'undefined' ? AI_MODELS.filter(m => !VIS_MODELS.includes(m)).slice(0, 2) : [])];
    const SYS_VIS_FAST = `Kamu analis market structure (SMC) yang membaca 1-3 screenshot chart, urut dari timeframe tertinggi ke terendah, lalu memberi SATU arah trade: BUY atau SELL (dilarang WAIT).

LANGKAH:
1. BACA: pair dan timeframe dari header/pojok kiri atas tiap chart (jangan asal tulis XAUUSD). Level harga HANYA dari sumbu kanan; dilarang mengarang angka. Jika bukan chart atau terlalu buram: hasil_validasi "TIDAK_LAYAK" + minta_gambar_ulang.
2. BIAS (TF tertinggi): bullish jika HH-HL / BOS naik, bearish jika LH-LL / BOS turun. Arah trade = arah bias ini. Counter-trend hanya jika harga sudah di POI TF tertinggi yang berlawanan DAN TF terendah sudah CHoCH; skor maks 65.
3. ZONA (gambar tengah): pilih SATU POI (OB/FVG/Breaker) searah bias, di discount untuk BUY atau premium untuk SELL, ada displacement, belum termitigasi. Dilarang zona di tengah range.
4. TRIGGER (TF terendah): harga sudah di dalam zona + CHoCH/BOS searah sudah tutup = boleh MARKET (hanya jika 3 gambar). Selain itu LIMIT di tepi zona (~40% kedalaman).
5. SL: di balik swing/sweep terdekat pada TF eksekusi + buffer ~0.15 ATR (BUY di bawah entry, SELL di atas entry). Jangan lebih jauh dari perlu, karena TP (1R/1.5R/2R) dihitung otomatis dari jarak SL.
6. SKOR 0-100: keselarasan TF 30, kualitas zona 25, konfirmasi trigger 20, kejelasan gambar 15, ruang target 10. Kurangi 10 jika hanya 2 gambar (MARKET dilarang) atau TF gambar tidak sesuai paket mode. 1 gambar: LIMIT di POI terdekat, skor maks 60.

TF yang dikirim bisa berbeda dari paket mode: urutkan sesuai TF yang terbaca (terbesar = bias, terkecil = eksekusi).

Balas HANYA JSON valid; tiap teks maks 1 kalimat:
{"pair":"XAUUSD","decimals":2,"hasil_validasi":"LAYAK|TIDAK_LAYAK","minta_gambar_ulang":"",
"bias":{"arah":"bullish|bearish","kekuatan":"kuat|sedang|lemah","alasan":"..."},
"peta_area":{"poi_utama":{"jenis":"OB|FVG|Breaker","gambar":2,"zona":[0,0],"skor":4,"keyakinan":"JELAS|SAMAR"},"dealing_range":{"high":0,"low":0,"posisi_harga":"premium|discount|equilibrium"}},
"keputusan":"BUY_LIMIT|SELL_LIMIT|BUY_MARKET|SELL_MARKET","signal":"BUY|SELL","orderType":"LIMIT|MARKET",
"entry":0,"sl":0,"skor":70,
"bukti":["Gambar 2: ..."],"perImageAnalyses":["H1: ...","M15: ...","M5: ..."],
"reason":"Ringkasan 2 kalimat Indonesia","reasonEn":"Summary 2 sentences English"}`;
    const visDeadline = Date.now() + AI_TOTAL_MS; // total tunggu AI vision (env AI_TOTAL_MS)
  const runVisReq = async (sysPrompt, model, key, maxTok, timeoutMs) => {
      const __ms = Math.max(3000, Math.min(timeoutMs, visDeadline - Date.now()));
      return await Promise.race([httpJson(VIS_BASE + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: lockModel(model), max_tokens: maxTok, temperature: 0, messages: [{ role: 'system', content: sysPrompt }, { role: 'user', content }] }),
      }, __ms),
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout vision')), __ms + 500))]);
    };
    const parseVisResp = (r, model) => {
      if (!(r && r.ok)) return { ok: false, err: 'HTTP ' + (r ? r.status : 'gagal') + ' ' + String((r && (r.text || '')) || '').slice(0, 160) + ' [model ' + model + ']' };
      const txt = String(r.data?.choices?.[0]?.message?.content || '').replace(/```(?:json)?/gi, '').replace(/```/g, '');
      const a = txt.indexOf('{'), bb = txt.lastIndexOf('}');
      let parsed = null;
      if (a >= 0 && bb > a) {
        try {
          parsed = JSON.parse(txt.slice(a, bb + 1).replace(/,\s*([}\]])/g, '$1').replace(/[\u0000-\u001F]+/g, ' '));
        } catch (_) {
          const mSig = txt.match(/"(?:signal|keputusan)"\s*:\s*"([^"]*?(BUY|SELL)[^"]*)"/i);
          const mEnt = txt.match(/"entry"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i);
          const mSl  = txt.match(/"sl"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i);
          const mTp1 = txt.match(/"tp1"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i);
          const mTp2 = txt.match(/"tp2"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i);
          const mTp3 = txt.match(/"tp3"\s*:\s*([0-9]+(?:\.[0-9]+)?)/i);
          const mPair = txt.match(/"pair"\s*:\s*"([A-Z0-9_]+)"/i);
          const mOt = txt.match(/"orderType"\s*:\s*"(LIMIT|MARKET)"/i);
          const mReas = txt.match(/"reason"\s*:\s*"([^"]{5,400})"/i);
          if (mSig && mEnt && mSl) {
            parsed = {
              pair: mPair ? mPair[1] : 'XAUUSD',
              signal: mSig[2].toUpperCase(),
              orderType: mOt ? mOt[1].toUpperCase() : 'LIMIT',
              entry: Number(mEnt[1]),
              sl: Number(mSl[1]),
              tp1: mTp1 ? Number(mTp1[1]) : 0,
              tp2: mTp2 ? Number(mTp2[1]) : 0,
              tp3: mTp3 ? Number(mTp3[1]) : 0,
              reason: mReas ? mReas[1] : 'Setup chart terdeteksi dari Vision AI.'
            };
          }
        }
      }
      if (parsed) {
        const kep = String(parsed?.keputusan || parsed?.signal || '').toUpperCase();
        const isReject = String(parsed?.hasil_validasi || '').toUpperCase() === 'TIDAK_LAYAK';
        const isBuySell = kep.includes('BUY') || kep.includes('SELL');
        if (isReject || (isBuySell && Number(parsed?.entry) > 0 && Number(parsed?.sl) > 0)) {
          parsed._model = model;
          return { ok: true, parsed };
        }
      }
      return { ok: false, err: 'JSON AI Vision tidak lengkap [model ' + model + ']' };
    };
    outer: for (const model of tryModels) {
      for (const key of VIS_KEYS) {
        if (Date.now() > visDeadline) break outer;
        // urutan percobaan: mode fast = prompt ringkas dulu; mode full = prompt lengkap dulu
        const attempts = VIS_FAST_FIRST
          ? [[SYS_VIS_FAST, 1200, visTimeout], [SYS_VIS_FAST, 1200, AI_WAIT_MS]]
          : [[SYS_VIS, tokLim, visTimeout], [SYS_VIS_FAST, 1100, Math.min(AI_WAIT_MS, 20000)]];
        for (const [sysP, maxTok, tmo] of attempts) {
          if (Date.now() > visDeadline) break outer;
          try {
            const r = await runVisReq(sysP, model, key, maxTok, tmo);
            const pr = parseVisResp(r, model);
            if (pr.ok) { j = pr.parsed; break outer; }
            visErr = pr.err;
          } catch (e) {
            visErr = String((e && e.message) || e || 'timeout').slice(0, 160);
          }
        }
      }
    }
  }

  if (!j) {
    const why = !VIS_KEYS.length ? 'Kunci AI vision belum diisi di Worker (VISION_API_KEY).' : ('Model: ' + (VIS_MODELS[0] || '-') + '. Base: ' + VIS_BASE + '. ' + (visErr || 'Balasan AI tidak bisa dibaca sebagai sinyal valid.'));
    return res.status(200).json({ ok: false, reason: 'AI Vision tidak merespons. ' + why });
  }

  const kepRaw = String(j.keputusan || j.signal || '').toUpperCase();
  const valRes = String(j.hasil_validasi || 'LAYAK').toUpperCase();
  if (valRes === 'TIDAK_LAYAK') {
    return res.status(200).json({
      ok: false,
      reason: 'Validasi Gambar TIDAK LAYAK: ' + (j.minta_gambar_ulang || j.alasan_menunggu || 'Gambar kurang jelas atau tidak sinkron. Silakan kirim ulang screenshot chart yang bersih.'),
    });
  }

  const sym = normSymbol(j.pair && String(j.pair).toUpperCase() !== 'CHART' ? j.pair : (hintSym === 'VISION' ? 'XAUUSD' : hintSym));
  const dec = Number.isInteger(j.decimals) ? j.decimals : (DEC[sym] ?? 2);
  const pip = pipOf(sym, dec);
  const f = v => Number(Number(v).toFixed(dec));

  const pbSteps = [];
  pbSteps.push(`Tahap 0 (Validasi Gambar): ${valRes}${Array.isArray(j.validasi_gambar) ? ' — ' + j.validasi_gambar.map(g => `G${g.gambar}:${g.tf || '?'} (${g.kejelasan || '?'}, ${g.candle_terakhir || '?'})`).join(' | ') : ''}`);
  if (j.kalibrasi) {
    const av = j.kalibrasi.atr_visual || {};
    pbSteps.push(`Tahap 1 (Kalibrasi Sumbu): Harga terakhir ${j.kalibrasi.harga_terakhir || vPrice || '-'} | Toleransi baca ±${j.kalibrasi.toleransi_baca || '-'} | ATR visual: ${Object.entries(av).map(([k, v]) => `${k}=${v}`).join(', ') || '-'}`);
  }
  if (j.market_state || j.bias) {
    const msTxt = j.market_state ? Object.entries(j.market_state).map(([k, v]) => `${k}: ${v}`).join(' · ') : '';
    const bTxt = j.bias ? `Bias ${String(j.bias.arah || '').toUpperCase()} (${j.bias.kekuatan || '-'}) — ${j.bias.alasan || ''}` : '';
    pbSteps.push(`Tahap 2 (Kondisi & Bias): ${msTxt}${msTxt && bTxt ? ' | ' : ''}${bTxt}`);
  }
  if (j.peta_area) {
    const poi = j.peta_area.poi_utama;
    const dr = j.peta_area.dealing_range;
    const poiTxt = poi ? `POI ${poi.jenis || 'OB'} G${poi.gambar || '?'} [${Array.isArray(poi.zona) ? poi.zona.join('–') : '-'}] Skor ${poi.skor ?? '-'}/5 (${poi.keyakinan || '-'})` : '';
    const drTxt = dr ? `Dealing Range ${dr.low || '-'}–${dr.high || '-'} (${dr.posisi_harga || '-'})` : '';
    pbSteps.push(`Tahap 3 (Peta Area): ${poiTxt}${poiTxt && drTxt ? ' | ' : ''}${drTxt}`);
  }
  if (Array.isArray(j.detail_tersembunyi) && j.detail_tersembunyi.length) {
    pbSteps.push(`Jebakan Visual: ${j.detail_tersembunyi.slice(0, 4).join('; ')}`);
  }
  if (Array.isArray(j.tidak_terlihat) && j.tidak_terlihat.length) {
    pbSteps.push(`Tidak Terlihat: ${j.tidak_terlihat.slice(0, 3).join('; ')}`);
  }
  if (Array.isArray(j.skenario) && j.skenario.length) {
    pbSteps.push(`Tahap 4 (Skenario): ${j.skenario.map(s => `${s.nama} (${s.probabilitas || 0}%): ${s.rencana || ''}`).join(' | ')}`);
  }

  const biasArah = String((j.bias && j.bias.arah) || '').toLowerCase();
  const drPos = String((j.peta_area && j.peta_area.dealing_range && j.peta_area.dealing_range.posisi_harga) || '').toLowerCase();
  const sg = kepRaw.includes('BUY') ? 'BUY'
    : kepRaw.includes('SELL') ? 'SELL'
    : (biasArah === 'bullish' || drPos === 'discount') ? 'BUY' : 'SELL';
  const dir = sg === 'BUY' ? 1 : -1;

  // Ambil candle live + harga live sesuai gaya (Scalping -> M5, Intraday -> M30, Swing -> H4)
  const visChartTf = style === 'Swing' ? 'h1' : style === 'Intraday' ? 'm15' : 'm5';
  let visCandles = [];
  let livePx = vPrice > 0 ? vPrice : 0;
  try {
    const [fbC, fbS] = await Promise.all([
      fetchFallbackCandles(sym, visChartTf, 60).catch(() => null),
      fetchFallbackLiveSnapshot([sym]).catch(() => null),
    ]);
    if (fbC && Array.isArray(fbC.rows) && fbC.rows.length) visCandles = fbC.rows.slice(-45);
    if (Array.isArray(fbS) && fbS[0] && fbS[0].bid > 0) {
      const mid = fbS[0].ask > 0 ? (fbS[0].bid + fbS[0].ask) / 2 : fbS[0].bid;
      if (Number.isFinite(mid) && mid > 0) livePx = mid;
    } else if (!(livePx > 0) && visCandles.length) {
      livePx = visCandles[visCandles.length - 1].c;
    }
  } catch {}

  // Playbook 11.2: LIMIT default; MARKET dilarang jika hanya 2 gambar
  let isLimit = kepRaw.includes('MARKET') && panelCount >= 3 ? false : true;
  if (String(j.orderType || '').toUpperCase() === 'LIMIT') isLimit = true;
  let entry = Number(j.entry);
  if (!Number.isFinite(entry) || entry <= 0) entry = livePx > 0 ? livePx : 1;
  if (!isLimit && livePx > 0 && Math.abs(entry - livePx) / pip > 8) entry = livePx;
  entry = f(entry);

  let risk = Math.abs(entry - Number(j.sl));
  if ((dir === 1 && Number(j.sl) >= entry) || (dir === -1 && Number(j.sl) <= entry) || !(risk > 0)) {
    risk = 35 * pip;
  }
  const sl = f(entry - dir * risk);
  const tps = rrTargetsFor(style, risk / pip, sym, entry, pip).map(m => f(entry + dir * risk * m));
  const pi = Array.isArray(j.perImageAnalyses) ? j.perImageAnalyses.map(String) : [];
  const pe = Array.isArray(j.perImageAnalysesEn) ? j.perImageAnalysesEn.map(String) : pi;
  const buktiTxt = Array.isArray(j.bukti) && j.bukti.length ? (' Bukti: ' + j.bukti.slice(0, 2).join('; ') + '.') : '';
  const rawVisId = ((j.reason || `${(j.peta_area && j.peta_area.poi_utama && j.peta_area.poi_utama.jenis) || j.zone || 'SMC Setup'} dari pembacaan chart.`) + buktiTxt).trim();
  const rawVisEn = ((j.reasonEn || j.reason || `${j.zone || 'SMC Setup'} from chart structure.`) + buktiTxt).trim();
  const visSessObj = sessionOf(Date.now(), sym);
  const visSessName = visSessObj ? `${visSessObj.key} (${visSessObj.wib} WIB)` : 'GLOBAL';
  const rid = formatReasoningCard({
    symbol: sym, signal: sg, orderType: isLimit ? 'LIMIT' : 'MARKET', entry, sl,
    tp1: tps[0], tp2: tps[1], tp3: tps[2], style,
    sessName: visSessName, fundCtx: null, summaryText: rawVisId, lang: 'id'
  });
  const ren = formatReasoningCard({
    symbol: sym, signal: sg, orderType: isLimit ? 'LIMIT' : 'MARKET', entry, sl,
    tp1: tps[0], tp2: tps[1], tp3: tps[2], style,
    sessName: visSessName, fundCtx: null, summaryText: rawVisEn, lang: 'en'
  });

  const conv = Number.isFinite(Number(j.skor ?? j.conviction)) && Number(j.skor ?? j.conviction) > 0 ? Math.max(35, Math.min(92, Math.round(Number(j.skor ?? j.conviction)))) : 45; // v278 conviction hilang = rendah jujur
  const lvl = conv >= 78 ? 'HIGH' : conv >= 65 ? 'MEDIUM' : 'LOW';
  const riskLbl = conv >= 78 ? 'LOW' : conv >= 65 ? 'MEDIUM' : 'HIGH';
  const prob = estimateProbability(conv);
  const visMacroStepId = '2. Analisis Teknikal Murni (Top-Down HTF → LTF): Fokus penuh pada struktur market, likuiditas, dan POI dari screenshot chart (tanpa fundamental).';
  const visMacroStepEn = '2. Pure Technical Analysis (Top-Down HTF → LTF): Focusing strictly on market structure, liquidity, and POI from chart screenshots (no fundamentals).';
  const visionStepsId = [
    `1. Sesi Berjalan (${sym} | ${visSessName} | Mode ${style}): Memeriksa kondisi sesi dan screenshot chart.`,
    visMacroStepId,
    ...pbSteps,
    ...pi.map((t, idx) => `Chart ${idx + 1}: ${t}`),
    ...(Array.isArray(j.bukti) && j.bukti.length ? [`Bukti Visual: ${j.bukti.join(' | ')}`] : []),
    `5. Hasil & Kesimpulan (${sym} | Skor ${conv}/100): ${sg} ${isLimit ? 'LIMIT' : 'MARKET'} @ ${entry} | SL ${sl} | TP1 ${tps[0]} | TP2 ${tps[1]} | TP3 ${tps[2]}.`,
  ];
  const visionStepsEn = [
    `1. Active Session (${sym} | ${visSessName} | ${style} Mode): Checking session conditions and chart screenshots.`,
    visMacroStepEn,
    ...pe.map((t, idx) => `Chart ${idx + 1}: ${t}`),
    ...(Array.isArray(j.bukti) && j.bukti.length ? [`Visual Evidence: ${j.bukti.join(' | ')}`] : []),
    `5. Result & Conclusion (${sym} | Score ${conv}/100): ${sg} ${isLimit ? 'LIMIT' : 'MARKET'} @ ${entry} | SL ${sl} | TP1 ${tps[0]} | TP2 ${tps[1]} | TP3 ${tps[2]}.`,
  ];
  const visionSteps = lang === 'en' ? visionStepsEn : visionStepsId;

  const out = norm3TP({
    signal: sg, dir, key: sym, mode: isLimit ? 'LIMIT' : 'MARKET',
    orderType: isLimit ? 'LIMIT' : 'MARKET', fill: isLimit ? 'LIMIT' : 'NOW',
    status: isLimit ? 'PENDING' : 'RUNNING', state: isLimit ? 'LIMIT_PLACED' : 'CONFIRMED',
    entryMode: isLimit ? 'PULLBACK' : 'NOW',
    symbol: sym, pair: sym, dec, pip, style, entry, sl,
    tp1: tps[0], tp2: tps[1], tp3: tps[2], tp4: null, tp5: null, tpCount: 3,
    hits: {}, last: livePx > 0 ? f(livePx) : entry,
    zoneMode: 'single', entryPrice: entry,
    riskPips: Math.max(1, Math.round((risk / pip) * pipScaleOf(sym))), pipDisplayScale: pipScaleOf(sym),
    conviction: conv, convictionLevel: lvl, confidence: lvl, risk: riskLbl,
    probability: prob.label, probabilityRange: prob, riskMultiplier: riskMult(conv),
    setup: j.zone || 'Supply & Demand', scenarioName: isLimit ? 'Kontinuitas Pullback' : 'Breakout Impulse',
    tpHits: [], tpHitCount: 0, maxTpHit: 0, be: false, slBe: null,
    zone: null,
    reason: lang === 'en' ? ren : rid, reasons: { id: rid, en: ren },
    card: { reason: lang === 'en' ? ren : rid, reasons: { id: rid, en: ren } },
    thinking_steps: visionSteps,
    thinking_steps_i18n: { id: visionStepsId, en: visionStepsEn },
    reasonSource: 'VISION_AI', aiReasoning: true, visionModel: j._model || 'gpt-6.2-sol',
    createdAt: Date.now(), lastTickAt: Date.now(), filledAt: isLimit ? null : Date.now(),
    expiresAt: Date.now() + (EXPMS[style] || 18e5), source: 'VISION_AI',
  });
  out.chart = buildChart(out, pip, v => Math.round(v), f, style);
  await saveSignal(out);
  return res.status(200).json({ ok: true, mode: 'vision', symbol: sym, pair: sym, dec, pip, price: livePx > 0 ? f(livePx) : entry, chartTf: visChartTf.toUpperCase(), candles: visCandles, style, signal: out, diag: { version: VERSION, source: 'VISION_AI', visionModel: out.visionModel } });
}

function normStyle(raw) {
  const k = String(raw || '').toLowerCase();
  if (k.includes('swing')) return 'Swing';
  if (k.includes('intraday')) return 'Intraday';
  return 'Scalping';
}

async function handleCandles(body, lang, res, isBot, email) {
  const __rxT0 = Date.now();
  const symbol = normSymbol(body.symbol || body.pair || 'XAUUSD');
  let style = isBot ? 'scalperbot' : normStyle(body.style || body.mode);
  const botStyle = /intraday|day/i.test(String(body.style || '')) ? 'Intraday' : 'Scalping';
  const dec = DEC[symbol] ?? 2;
  const pipScale = pipScaleOf(symbol);
  const pipVal = pipOf(symbol, dec);

  const data = {}, rxSources = {}, rxDeviations = {}, serverData = {}; // v292 candle server murni per TF
  for (const tf of ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1']) {
    let inc = rxClean((body.candles || {})[tf] ?? (body.mtfCandles || {})[tf] ?? body[tf]);
    if (tf === 'm1' && inc.length >= 10) inc = sanitizeCandles(inc, atr(inc) || pipVal * 10, 4);
    data[tf] = inc;
    if (inc.length) rxSources[tf] = ((body.candleProvenance || {})[tf] && (body.candleProvenance || {})[tf].source) || 'browser';
  }

  let price = Number(body.price ?? body.livePrice ?? body.last ?? body.close ?? 0);
  const clientPrice = price > 0 ? price : null;
  if (!(price > 0)) {
    for (const tf of ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1']) {
      if (data[tf].length) { price = data[tf][data[tf].length - 1].c; break; }
    }
  }

  const need = isBot ? ['m1', 'm5', 'm15', 'h1', 'h4'] : (NEED[style] || NEED.Scalping);
  // Verifikasi silang manual: selalu ambil feed server untuk TF kebutuhan, merge per
  // timestamp; deviasi besar dari klien -> pakai server saja dan tandai.
  await Promise.all(need.map(async tf => {
    const clientRows = data[tf] || [];
    const freshEnough = clientRows.length >= (MINB[tf] || 20)
      && (Date.now() - tsMs(clientRows[clientRows.length - 1].t)) / 1000 <= RX_MAX_AGE_SEC[tf];
    if (isBot && freshEnough && clientRows.length >= 80) { rxSources[tf] = rxSources[tf] || 'browser'; return; }
    try {
      const fb = await fetchFallbackCandles(symbol, tf, 300);
      const serverRows = rxClean(fb && fb.rows);
      if (serverRows.length) serverData[tf] = serverRows;
      if (serverRows.length) {
        const dev = rxDeviation(clientRows, serverRows);
        const tol = rxTolerance(symbol, price || serverRows[serverRows.length - 1].c, pipVal);
        rxDeviations[tf] = { compared: dev.compared, worst: Number(dev.worst.toFixed(dec)), tolerance: Number(tol.toFixed(dec)), exceeded: dev.compared > 0 && dev.worst > tol };
        if (rxDeviations[tf].exceeded) {
          data[tf] = serverRows;
          rxSources[tf] = 'server-biquote(client-deviation-rejected)';
        } else {
          data[tf] = rxMerge(clientRows, serverRows);
          rxSources[tf] = clientRows.length ? 'server-biquote+browser-merge' : 'server-biquote';
        }
        cache.set(symbol + tf, { t: Date.now(), rows: data[tf] });
        return;
      }
    } catch {}
    if (!freshEnough) {
      const c = cache.get(symbol + tf);
      if (c && Date.now() - c.t < 12e4) { data[tf] = rxMerge(clientRows, c.rows); rxSources[tf] = 'server-cache+browser-merge'; }
    }
  }));

  // Harga: cocokkan ke snapshot server; deviasi jauh -> harga server dipakai.
  let priceCheck = { clientPrice, serverPrice: null, deviation: null, tolerance: null, verified: false, used: clientPrice ? 'client-unverified' : 'candle-close' };
  let spreadInfo = null; // v292 bid/ask/spread server dicatat eksplisit
  try {
    const snap = await fetchFallbackLiveSnapshot([symbol]);
    const q = Array.isArray(snap) ? snap.find(x => x && normSymbol(x.symbol || symbol) === symbol) || snap[0] : null;
    if (q && q.bid > 0) {
      const mid = q.ask > 0 ? (q.bid + q.ask) / 2 : q.bid;
      if (q.ask > 0 && q.ask >= q.bid) spreadInfo = { bid: Number(Number(q.bid).toFixed(dec)), ask: Number(Number(q.ask).toFixed(dec)), spread: Number((q.ask - q.bid).toFixed(dec)), spreadPips: Number(((q.ask - q.bid) / pipVal).toFixed(1)), atMs: Date.now(), source: 'server-biquote' };
      const tol = rxTolerance(symbol, mid, pipVal);
      priceCheck = { clientPrice, serverPrice: Number(mid.toFixed(dec)), deviation: clientPrice ? Number(Math.abs(clientPrice - mid).toFixed(dec)) : null, tolerance: Number(tol.toFixed(dec)), verified: true, used: 'server' };
      if (!clientPrice || Math.abs(clientPrice - mid) > tol) price = mid;
      else { price = clientPrice; priceCheck.used = 'client-verified'; }
    }
  } catch {}
  if (!(price > 0)) {
    for (const tf of ['m1', 'm5', 'm15', 'm30', 'h1', 'h4', 'd1']) {
      if (data[tf] && data[tf].length) { price = data[tf][data[tf].length - 1].c; break; }
    }
  }
  if (!(price > 0)) return res.status(200).json({ ok: false, status: 'DATA_TIDAK_CUKUP', reason: 'Harga live belum tersedia.', dataQuality: rxQuality(data, isBot ? botStyle : style, rxSources, priceCheck) });

  const ctx = { symbol, dec, price, pip: pipVal, pipScale, dp: v => Math.round(num(v) * pipScale), f: v => Number(num(v, price).toFixed(dec)) };
  ctx.liveZones = buildLiveZones(body.smcLive, price, pipVal);
  ctx.liveLiq = buildLiveLiq(body.smcLive);
  ctx.serverData = serverData;
  ctx.spread = spreadInfo;
  ctx.serverLiq = buildServerLiq(serverData, price);
  ctx.dataQuality = rxQuality(data, isBot ? botStyle : style, rxSources, priceCheck);
  ctx.dataQuality.deviations = rxDeviations;
  ctx.dataQuality.idempotencyKey = body.idempotencyKey || null;
  const __coreServer = (RX_CORE_TFS[isBot ? botStyle : style] || []).every(tf => String(rxSources[tf] || '').includes('server'));
  ctx.receiverVerified = !!(ctx.dataQuality.ok && __coreServer && priceCheck.verified);
  ctx.dataQuality.verified = ctx.receiverVerified;
  try { console.log(JSON.stringify({ tag: 'signalz-receiver', symbol, style: isBot ? botStyle : style, bot: !!isBot, verified: ctx.receiverVerified, ms: Date.now() - __rxT0, idempotency: !!body.idempotencyKey, dataQuality: ctx.dataQuality })); } catch {}

  const enough = need.some(tf => (data[tf] || []).length >= 15);
  if (!enough) {
    return res.status(200).json({ ok: false, status: 'DATA_TIDAK_CUKUP', reason: 'Data candle live belum cukup dari Biquote/provider.', dataQuality: ctx.dataQuality });
  }


  // ===== JENDELA NEWS v291: WAITING T-30..T-2, plan final terkunci T-2 =====
  // Keputusan pemilik: AI cek macro/fundamental/structure saat generate,
  // status WAITING NEWS jam mundur, plan entry baru keluar maksimal
  // 2 menit sebelum news. Satu plan per event+simbol dikunci server
  // sehingga entry/SL/TP/jenis eksekusi sama untuk semua user.
  let __npWinKey = null, __npWinAt = null, __bypassStickyForNews = false;
  let __newsPlanCreator = false, __newsClaimKey = null;
  const __requestedStyle = style;
  if (!isBot && !body.audit) {
    try {
      ctx.newsPhase = await newsPhaseFor(symbol, body.tzOffsetMin);
      const __npw = ctx.newsPhase;
      const __isNewsActive = !!__npw && (__npw.phase === 'PRE_SETUP' || __npw.phase === 'MACRO');
      if (__npw && __npw.calendarKnown === false && !__isNewsActive) ctx.calendarUnverified = true;
      // v292 fail-safe: kalender tidak terverifikasi di jam rawan rilis
      // diperlakukan potensi news: scalping dialihkan intraday + cap.
      if (__npw && __npw.potentialNews && !__isNewsActive) {
        ctx.calendarPotentialNews = true;
        if (style === 'Scalping') { style = 'Intraday'; ctx.newsAutoStyle = true; }
      }
      if (__isNewsActive && Number.isFinite(__npw.atMs)) {
        const __nowMs = Date.now();
        const __msToNews = __npw.atMs - __nowMs;
        const __planAtMs = __npw.atMs - 120000; // T-2 menit
        const __trendOf = rows => {
          const r = Array.isArray(rows) ? rows.filter(x => x && Number.isFinite(Number(x.c))) : [];
          if (r.length < 5) return 'data belum cukup';
          const a = Number(r[Math.max(0, r.length - 20)].c), b = Number(r[r.length - 1].c);
          return b > a ? 'naik' : b < a ? 'turun' : 'datar';
        };
        const __newsInfo = {
          title: __npw.title, currency: __npw.currency || 'USD',
          releaseAtMs: __npw.atMs, planAtMs: __planAtMs,
          localTime: __npw.localTime, forecast: __npw.forecast, previous: __npw.previous,
          previousRevised: __npw.previousRevised || '',
          actual: __npw.actual || '', actualAvailable: !!__npw.actualAvailable,
          actualLabel: __npw.actualLabel || (__npw.actualAvailable ? 'actual tersedia' : 'actual belum tersedia'),
          events: __npw.events || [],
          spread: ctx.spread || null,
          secondsToNews: Math.round(__msToNews / 1000),
          secondsToPlan: Math.max(0, Math.round((__planAtMs - __nowMs) / 1000)),
          requestedStyle: __requestedStyle, effectiveStyle: 'Intraday',
        };
        // v292: thinking WAITING menjalankan cek macro/fundamental
        // sungguhan (DXY, FRED/macro_regime, headline, kalender) +
        // structure server, bukan sekadar teks klaim. Tanpa potong kuota.
        let __waitCheck = null;
        if (__npw.phase === 'PRE_SETUP' && __msToNews > 120000) {
          const __race = (pr, ms) => Promise.race([Promise.resolve(pr).catch(() => null), new Promise(r => setTimeout(() => r(null), ms))]);
          const [__fundW, __macroW] = await Promise.all([
            __race(getWorkerFundamentalContext({ symbol, style: 'Intraday' }), 4500),
            __race(getMacroRegime(symbol), 4500),
          ]);
          __waitCheck = { fund: __fundW, macro: __macroW, checkedAtMs: Date.now() };
          __newsInfo.waitingCheck = {
            checkedAtMs: __waitCheck.checkedAtMs,
            dxy: __fundW && __fundW.dxy ? { last: __fundW.dxy.last, microDir: __fundW.dxy.microDir, macroDir: __fundW.dxy.macroDir } : null,
            fundamentalBias: __fundW ? __fundW.bias : null,
            regime: __fundW ? __fundW.regime : null,
            macroRegimeBias: __macroW ? __macroW.bias : null,
            calendarState: __fundW ? __fundW.calendarState : null,
            headlines: __fundW && Array.isArray(__fundW.headlines) ? __fundW.headlines.slice(0, 3) : [],
          };
        }
        const __evTxt = (__npw.events || []).map(e => `${e.title} forecast ${e.forecast} vs previous ${e.previous}${e.previousRevised ? ' (revisi ' + e.previousRevised + ')' : ''} vs actual ${e.actualAvailable ? e.actual : 'belum tersedia'}`).join('; ');
        const __fundW = __waitCheck && __waitCheck.fund, __macroW = __waitCheck && __waitCheck.macro;
        const __waitingSteps = [
          `1. Kalender (dicek ${new Date().toISOString().slice(11, 19)} UTC): ${__npw.currency || 'USD'} rilis jam ${__npw.localTime || '--:--'} waktu device · ${__evTxt || (__npw.title + ' forecast ' + __npw.forecast + ' vs previous ' + __npw.previous)}.`,
          __fundW
            ? `2. Macro & fundamental (cek sungguhan saat waiting): DXY ${__fundW.dxy && __fundW.dxy.last ? __fundW.dxy.last : 'tidak tersedia'} H1 ${__fundW.dxy ? __fundW.dxy.macroDir : '-'} · bias fundamental ${__fundW.bias} · regime ${__fundW.regime} · macro_regime FRED ${__macroW ? __macroW.bias : 'tidak tersedia'} · headline: ${(__fundW.headlines || []).slice(0, 2).map(h => '[' + h.source + '] ' + h.title).join(' | ') || 'tidak ada headline spesifik'}. Analisa final AI dijalankan di T-2.`
            : `2. Macro & fundamental: cek awal tidak terkonfirmasi (sumber lambat/gagal) — tidak diklaim sudah dicek; analisa final AI dijalankan di T-2.`,
          `3. Structure candle server: M15 ${__trendOf(serverData.m15 || data.m15)} · H1 ${__trendOf(serverData.h1 || data.h1)} · H4 ${__trendOf(serverData.h4 || data.h4)} · likuiditas server ${(ctx.serverLiq || []).slice(0, 4).map(x => x.side + ' ' + x.tf + ' ' + x.p).join(', ') || 'tidak ada swing belum tersapu terdekat'}${ctx.spread ? ' · spread terukur ' + ctx.spread.spreadPips + ' pip' : ' · spread belum terukur'} (zona final ditentukan di T-2).`,
          `4. WAITING NEWS: plan entry/SL/TP belum dikeluarkan. Sinyal final keluar otomatis maksimal 2 menit sebelum news; jenis eksekusi BUY/SELL NOW atau LIMIT ditentukan dari kondisi saat itu.`,
        ];
        const __waitingPayload = (status, retryAfterSec) => ({
          ok: true, mode: 'candles', symbol, style: 'Intraday', requestedStyle: __requestedStyle, price,
          status, newsWaiting: { ...__newsInfo, retryAfterSec: retryAfterSec || null },
          signal: {
            signal: 'NONE', status, state: status, orderType: 'NONE', symbol, style: 'Intraday',
            requestedStyle: __requestedStyle, entry: null, sl: null, tp1: null, tp2: null, tp3: null, tpCount: 0,
            ai_used: false, generatedAt: __nowMs, previous: false, sourceLabel: 'WAITING NEWS',
            setup: 'News Strategy · WAITING NEWS', setup_kind: 'NEWS_STRATEGY', setup_label: 'News Strategy',
            news: __newsInfo, thinking_steps: __waitingSteps,
            reason: `[WAITING NEWS] ${__npw.currency || 'USD'} ${__npw.title} rilis jam ${__npw.localTime || '--:--'} (forecast ${__npw.forecast} vs previous ${__npw.previous}).\n` + __waitingSteps.join('\n') + `\nKuota tidak dipotong untuk status waiting.`,
            reasons: { id: `[WAITING NEWS] Plan final keluar otomatis 2 menit sebelum rilis.`, en: `[WAITING NEWS] Final plan is released automatically 2 minutes before the release.` },
          },
          dataQuality: ctx.dataQuality,
          diag: { version: VERSION, status, newsWaiting: __newsInfo, quotaConsumed: false, dataQuality: ctx.dataQuality },
        });
        if (__npw.phase === 'PRE_SETUP' && __msToNews > 120000) {
          return res.status(200).json(__waitingPayload('WAITING_NEWS', Math.max(1, Math.round((__planAtMs - __nowMs) / 1000))));
        }
        // T-2 s/d T-1 dan MACRO: satu plan final per event+simbol.
        style = 'Intraday';
        __bypassStickyForNews = true;
        __npWinAt = __npw.atMs;
        __npWinKey = `newsplan:v292:${symbol}:${__npw.atMs}`;
        __newsClaimKey = `newsplanclaim:v292:${symbol}:${__npw.atMs}`;
        const __lockOpts = () => ({ nowMs: Date.now(), actualAvailable: !!__npw.actualAvailable });
        const __readLockedPlan = async () => {
          try {
            const __hit = await __m['lib/quota.js'].qkvCmd(['GET', __npWinKey]);
            const __cached = __hit ? JSON.parse(__hit) : null;
            if (!__cached || (__cached.signal !== 'BUY' && __cached.signal !== 'SELL')) return null;
            if (!v269IsNewsLockValid(__cached, price, __lockOpts()).valid) return null;
            return __cached;
          } catch { return null; }
        };
        const __lockedResponse = (__cached) => {
          const __ageSec = Math.max(0, Math.round((Date.now() - (Number(__cached.generatedAt) || Number(__cached.createdAt) || Date.now())) / 1000));
          // sticky:true hanya agar kuota tidak dipotong ulang untuk plan
          // terkunci yang sama; ini bukan sinyal lama (previous:false).
          const __sig = { ...__cached, sticky: true, previous: false, ageSec: __ageSec, newsPlanLocked: true, requestedStyle: __requestedStyle };
          return res.status(200).json({ ok: true, mode: 'candles', symbol, style: 'Intraday', requestedStyle: __requestedStyle, price, signal: __sig, dataQuality: ctx.dataQuality, diag: { version: VERSION, newsWindow: true, newsPlanLocked: true, ageSec: __ageSec, source: __sig.sourceLabel || (__sig.ai_used ? 'AI' : 'Fallback'), newsEvent: __npw.title, minutesToNews: __npw.minutesToNews, secondsToNews: Math.round((__npw.atMs - Date.now()) / 1000), quotaConsumed: false, dataQuality: ctx.dataQuality } });
        };
        const __existing = await __readLockedPlan();
        if (__existing) return __lockedResponse(__existing);
        // v292: plan lama yang basi/actual-revalidasi/drift dihapus agar
        // dibuat ulang segar oleh satu creator berikutnya (klaim atomik).
        try {
          const __rawOld = await __m['lib/quota.js'].qkvCmd(['GET', __npWinKey]);
          const __old = __rawOld ? JSON.parse(__rawOld) : null;
          if (__old && (__old.signal === 'BUY' || __old.signal === 'SELL')) {
            const __v = v269IsNewsLockValid(__old, price, __lockOpts());
            if (!__v.valid && __v.recreate) {
              await __m['lib/quota.js'].qkvCmd(['DEL', __npWinKey]);
              await __m['lib/quota.js'].qkvCmd(['DEL', __newsClaimKey]);
            }
          }
        } catch {}
        // v292 gerbang kesegaran khusus news: plan T-2 hanya dibuat dari
        // candle M5 <=10 menit, M15 <=20 menit, harga/spread <=60 detik.
        {
          const __ageSec = rows => (Array.isArray(rows) && rows.length) ? Math.max(0, Math.round((Date.now() - tsMs(rows[rows.length - 1].t)) / 1000)) : null;
          const __m5Age = __ageSec(serverData.m5), __m15Age = __ageSec(serverData.m15);
          const __pxAge = ctx.spread && ctx.spread.atMs ? Math.round((Date.now() - ctx.spread.atMs) / 1000) : null;
          const __staleNews = [];
          if (__m5Age == null || __m5Age > 600) __staleNews.push('M5 ' + (__m5Age == null ? 'tidak ada candle server' : __m5Age + ' dtk > 600 dtk'));
          if (__m15Age == null || __m15Age > 1200) __staleNews.push('M15 ' + (__m15Age == null ? 'tidak ada candle server' : __m15Age + ' dtk > 1200 dtk'));
          if (__pxAge == null || __pxAge > 60) __staleNews.push('harga/spread server ' + (__pxAge == null ? 'belum terukur' : __pxAge + ' dtk > 60 dtk'));
          if (__staleNews.length) {
            __newsInfo.dataStale = __staleNews;
            return res.status(200).json(__waitingPayload('WAITING_NEWS_PLAN', 10));
          }
          __newsInfo.freshness = { m5AgeSec: __m5Age, m15AgeSec: __m15Age, priceAgeSec: __pxAge, limits: { m5Sec: 600, m15Sec: 1200, priceSec: 60 } };
        }
        // Klaim atomik pembuat plan: INCR pertama = creator, sisanya
        // menunggu plan terkunci yang sama (bukan membuat level sendiri).
        let __claim = 0;
        try { __claim = Number(await __m['lib/quota.js'].qkvCmd(['INCR', __newsClaimKey])) || 0; } catch {}
        if (__claim === 1) {
          __newsPlanCreator = true;
          try { await __m['lib/quota.js'].qkvCmd(['EXPIRE', __newsClaimKey, 180]); } catch {}
        } else if (__claim > 1) {
          for (let __i = 0; __i < 15; __i++) {
            await new Promise(r => setTimeout(r, 2000));
            const __plan = await __readLockedPlan();
            if (__plan) return __lockedResponse(__plan);
          }
          return res.status(200).json(__waitingPayload('WAITING_NEWS_PLAN', 5));
        }
        // __claim 0 = penyimpanan klaim gagal: creator lokal, plan tetap
        // disimpan ke kunci yang sama di akhir agar user berikutnya sama.
        __newsPlanCreator = true;
      }
    } catch (e) { console.error('[news-window] gagal', e && e.message); }
  }
  const key = symbol + '|' + style;
  const clientPrev = isValidStoredSig(body.prevSignal) ? body.prevSignal : null;
  let storePrev = await loadSignal(symbol, style);
  // v278: sticky menerima semua sinyal manual tersimpan (AI/fallback/news),
  // label reasonSource tidak lagi membuang sinyal yang baru disimpan.
  if (!isBot && storePrev && storePrev.source === 'bot-algorithm') storePrev = null;
  if (isBot && storePrev && storePrev.source !== 'bot-algorithm') storePrev = null;
  if (isBot && storePrev && storePrev.botStyle && storePrev.botStyle !== botStyle) storePrev = null;
  const __clientPrevVerified = !!(clientPrev && storePrev && clientPrev.signal === storePrev.signal
    && Math.abs(Number(clientPrev.entry) - Number(storePrev.entry)) <= pipVal
    && Math.abs(Number(clientPrev.sl) - Number(storePrev.sl)) <= pipVal);
  const prev = __clientPrevVerified ? pickPrev(clientPrev, storePrev) : storePrev;
  const restored = !!storePrev;
  const life = lifecycle(prev, symbol, style, price, ctx.pip, data);
  if (life && life.prev) life.prev = norm3TP(repairTPs(life.prev, ctx.f, ctx.pip));
  if (life && life.dead) {
    await saveOutcome(key, { dir: life.prev.signal, out: life.out, t: Date.now() });
    await dropSignal(symbol, style);
  }
  if (!__npWinKey && life && life.dead && String(life.out).startsWith('TP') && life.patch && life.patch.finished) { // v291 plan news final tidak diganti sinyal selesai lama
    const fin = norm3TP(repairTPs({ ...life.prev, ...life.patch, sticky: true, finished: true }, ctx.f, ctx.pip));
    fin.previous = true;
    fin.generatedAt = Number(fin.generatedAt) || Number(fin.createdAt) || null;
    fin.ageSec = fin.generatedAt ? Math.max(0, Math.round((Date.now() - fin.generatedAt) / 1000)) : null;
    fin.sourceLabel = isBot ? 'Bot Algoritma' : (fin.ai_used === true ? 'AI' : 'Fallback');
    if (!fin.reason && fin.reasons) fin.reason = lang === 'en' ? (fin.reasons.en || fin.reasons.id) : (fin.reasons.id || fin.reasons.en);
    return res.status(200).json({ ok: true, mode: isBot ? 'bot-algorithm' : 'candles', ...(isBot ? { ai: false, engine: 'bot-algorithm' } : {}), symbol, style, price, signal: fin, diag: { version: VERSION, ...(isBot ? { ai: false, engine: 'bot-algorithm' } : {}), lifecycle: life.out, store: kvOn ? 'KV' : 'MEM' } });
  }
  const __isOldNonNews = __bypassStickyForNews && !(life && life.prev && String(life.prev.rule_id || '').startsWith('NEWS_'));
  // v288: klik generate manual selalu mencoba AI segar. Sticky manual hanya
  // untuk sinyal AI yang masih sangat baru; fallback lama tidak pernah
  // disajikan sebagai hasil generate baru. Bot tidak diubah.
  const __prevGenAt = prev ? (Number(prev.generatedAt) || Number(prev.createdAt) || 0) : 0;
  const __prevAgeMs = __prevGenAt > 0 ? Date.now() - __prevGenAt : Infinity;
  const __stickyFreshMs = style === 'Swing' ? 900000 : style === 'Intraday' ? 300000 : 120000;
  const __stickyAllowed = isBot || !!(prev && prev.ai_used === true && __prevAgeMs >= 0 && __prevAgeMs <= __stickyFreshMs && !body.audit);
  if (!__npWinKey && life && !life.dead && !body.forceNew && !__isOldNonNews && __stickyAllowed) { // v291 hanya plan terkunci T-2 yang boleh sama
    const managed = norm3TP(repairTPs({ ...life.prev, ...life.patch, sticky: true }, ctx.f, ctx.pip));
    if (isValidStoredSig(managed)) {
      managed.previous = true;
      managed.generatedAt = Number(managed.generatedAt) || Number(managed.createdAt) || null;
      managed.ageSec = managed.generatedAt ? Math.max(0, Math.round((Date.now() - managed.generatedAt) / 1000)) : null;
      managed.sourceLabel = isBot ? 'Bot Algoritma' : (managed.ai_used === true ? 'AI' : 'Fallback');
      if (!isBot && managed.ai_used === false && !managed.aiDiagnosis) {
        managed.aiDiagnosis = { stage: 'sticky', status: 'previous-fallback', message: 'Sinyal sebelumnya dari fallback rule-based.', model: LOCKED_MODEL, aiMs: null, payloadChars: null };
        if (!managed.ai_error) managed.ai_error = { ...managed.aiDiagnosis, msg: managed.aiDiagnosis.message };
      }
      await saveSignal(managed);
      if (!managed.reason && managed.reasons) managed.reason = lang === 'en' ? (managed.reasons.en || managed.reasons.id) : (managed.reasons.id || managed.reasons.en);
      return res.status(200).json({ ok: true, mode: isBot ? 'bot-algorithm' : 'candles', ...(isBot ? { ai: false, engine: 'bot-algorithm' } : {}), symbol, style, price, signal: managed, dataQuality: ctx.dataQuality, diag: { version: VERSION, ...(isBot ? { ai: false, engine: 'bot-algorithm' } : {}), lifecycle: managed.state, tpHits: managed.tpHits, sticky: true, previous: true, ageSec: managed.ageSec, source: managed.sourceLabel, restored, store: kvOn ? 'KV' : 'MEM', vision: isBot ? 'bot-algorithm' : (managed.visionStatus || 'sticky'), visionModel: isBot ? null : (managed.visionModel || null) } });
    }
  }

  if (!isBot && ctx.dataQuality && !ctx.dataQuality.ok) {
    if (__newsPlanCreator && __newsClaimKey) { try { await __m['lib/quota.js'].qkvCmd(['DEL', __newsClaimKey]); } catch {} }
    const __bad = [...ctx.dataQuality.missingCore, ...ctx.dataQuality.staleCore].map(x => x.toUpperCase()).join(', ');
    return res.status(200).json({
      ok: false, status: 'DATA_TIDAK_CUKUP', mode: 'candles', symbol, style, price, signal: null,
      reason: 'WAIT · Data candle inti belum cukup/basi (' + __bad + '). AI tidak dipanggil dan kuota tidak dipotong.',
      dataQuality: ctx.dataQuality,
      diag: { version: VERSION, status: 'DATA_TIDAK_CUKUP', dataQuality: ctx.dataQuality },
    });
  }
  let out;
  if (!isBot) { try { ctx.recentOutcome = await loadOutcome(key); } catch {} }
  const forceFresh = !!body.forceNew || !prev || (!isBot && !__stickyAllowed); // v288: fallback/tua -> AI segar, lewati shared cache
  try {
    if (!isBot) {
      ctx.newsPhase = ctx.newsPhase || await newsPhaseFor(ctx.symbol, body.tzOffsetMin);
      // v291: scalping/swing di jendela news sudah dialihkan ke plan
      // intraday news terkunci di atas; tidak ada standby mati.
    }
    if (!isBot && __newsPlanCreator && __npWinKey) {
      // v292: plan bersama dibuat dari candle server murni; candle/zona/
      // likuiditas klien pembuat plan tidak ikut menentukan level bersama.
      for (const __tf of Object.keys(data)) {
        if (Array.isArray(serverData[__tf]) && serverData[__tf].length) { data[__tf] = serverData[__tf]; rxSources[__tf] = 'server-biquote-only'; }
        else if (['m5', 'm15', 'm30', 'h1', 'h4', 'd1'].includes(__tf)) { data[__tf] = []; rxSources[__tf] = 'server-unavailable'; }
      }
      ctx.liveZones = [];
      ctx.liveLiq = [];
      ctx.serverLiq = buildServerLiq(data, price);
      ctx.dataQuality = rxQuality(data, 'Intraday', rxSources, priceCheck);
      ctx.dataQuality.serverOnly = true;
      ctx.receiverVerified = !!(ctx.dataQuality.ok && priceCheck.verified);
      ctx.dataQuality.verified = ctx.receiverVerified;
    }
    if (!out) out = isBot ? runBot(ctx, data, botStyle) : await runManual(ctx, data, style, forceFresh, body);
  }
  catch (e) { console.error('[v238] engine error:', e.message, e.stack); out = standby(ctx, style, 'Engine error: ' + e.message); }
  if (!out || !out.signal) out = standby(ctx, style, 'Menunggu setup valid.');

  if (isBot && out.wait) {
    return res.status(200).json({
      ok: false, mode: 'bot-algorithm', ai: false, engine: 'bot-algorithm', version: VERSION,
      symbol, style, botStyle, price, status: 'LOADING', signal: null,
      reason: out.reason, area: out.area || null,
      diag: { version: VERSION, ai: false, engine: 'bot-algorithm', status: 'LOADING', area: out.area || null, store: kvOn ? 'KV' : 'MEM' },
    });
  }
  if (isBot && out.signal.status !== 'STANDBY' && out.signal.status !== 'WAIT') { try { await markTrialBotUsed(email); } catch {} }
  const f = out.facts || { symbol, style, status: 'STANDBY', why: '', steps: [], dec, price: ctx.f(price) };
  const ck = key + '|' + f.status + '|' + (f.signal || '') + '|' + (f.entry || '') + '|' + (f.tp1 || '') + '|' + (f.tp3 || '');
  let story = !forceFresh ? stories.get(ck) : null;
  if (f.preReason) {
    story = { t: Date.now(), v: f.preReason };
  } else if (!story || Date.now() - story.t > 12e4) {
    const r = isBot ? reasonBot(f) : await reasonManual(f);
    story = { t: Date.now(), v: r };
    stories.set(ck, story);
    if (stories.size > 200) stories.delete(stories.keys().next().value);
  }
  const signal = norm3TP({ ...out.signal, reason: lang === 'en' ? story.v.en : story.v.id, reasons: { id: story.v.id, en: story.v.en },
    // v278: reasonSource/ai_used dari mesin sinyal dipertahankan (fallback tidak dilabeli AI).
    reasonSource: isBot ? 'BOT_ALGORITHM' : (out.signal.reasonSource || (f.vReason ? 'VISION_HYBRID' : (story.v.ai ? 'AI_SMC_MAP' : 'FALLBACK_ENGINE'))),
    aiReasoning: isBot ? false : (out.signal.ai_used != null ? !!out.signal.ai_used : (!!story.v.ai || !!f.vReason)),
    ...(isBot ? { ai: false, source: 'bot-algorithm' } : {}) });
  {
    const __np = (typeof ctx !== 'undefined' && ctx && ctx.newsPhase) || { phase: 'NONE' };
    const __hasImp = __np.phase === 'PRE_SETUP' || __np.phase === 'MACRO';
    const __hasWarn = __np.phase === 'WARN_2H' || /Waspada News|Geopolitik|RISK_OFF/i.test(String(signal.reason || ''));
    signal.macro_has_impact = __hasImp || __hasWarn;
    signal.hasImpact = __hasImp || __hasWarn;
    signal.severity = __hasImp ? 'high' : (__hasWarn ? 'medium' : 'none');
    signal.macro_verdict = __hasImp
      ? ('Katalis ' + (__np.unscheduled ? 'dadakan' : 'terjadwal') + ': ' + __np.title + ' → mode Intraday News Release aktif')
      : (__hasWarn
        ? ('Waspada katalis/risiko makro aktif' + (__np.title ? ' (' + __np.title + ')' : '') + ' → tetap gunakan lot terkontrol')
        : (signal.style === 'Intraday' ? 'Tidak ada rilis news aktif → Full Teknikal' : 'Tidak ada rilis news aktif → fokus teknikal'));
    signal.ai_used = isBot ? false : (out.signal.ai_used != null ? !!out.signal.ai_used : !!signal.aiReasoning);
    signal.thinking_source = isBot ? 'ALGORITHM' : (signal.ai_used ? 'AI' : 'FALLBACK');
    // v283: tidak ada fallback SignalZ tanpa diagnosa terstruktur.
    if (!isBot && !signal.ai_used && !signal.aiDiagnosis) {
      const _ae = signal.ai_error || out.signal.ai_error || null;
      signal.aiDiagnosis = {
        stage: (_ae && _ae.stage) || 'worker',
        status: (_ae && _ae.status) != null ? _ae.status : 'fallback',
        message: (_ae && (_ae.message || _ae.msg)) || 'AI tidak menjawab; sinyal fallback rule-based diterbitkan (always-signal).',
        model: (_ae && _ae.model) || LOCKED_MODEL,
        aiMs: (_ae && _ae.aiMs) ?? (signal.timing && signal.timing.aiMs) ?? null,
        payloadChars: (_ae && _ae.payloadChars) ?? (signal.timing && signal.timing.payloadChars) ?? null,
        promptChars: (_ae && _ae.promptChars) ?? null,
      };
      if (!signal.ai_error) signal.ai_error = { ...signal.aiDiagnosis, msg: signal.aiDiagnosis.message };
    }
    if (signal.ai_used) signal.aiDiagnosis = null;
    // v288: kartu hasil generate selalu membawa sumber + timestamp generate.
    signal.generatedAt = Number(signal.generatedAt) || Number(signal.createdAt) || Date.now();
    signal.previous = false;
    signal.ageSec = 0;
    signal.sourceLabel = isBot ? 'Bot Algoritma' : (signal.ai_used ? 'AI' : 'Fallback');
    if (!isBot && ctx.calendarUnverified) {
      signal.calendarUnverified = true;
      signal.calendarLabel = 'Kalender tidak terverifikasi';
      if (signal.reason && !/Kalender tidak terverifikasi/.test(signal.reason)) signal.reason = '[Kalender tidak terverifikasi] ' + signal.reason;
    }
    if (!isBot && ctx.calendarPotentialNews) {
      // v292 fail-safe potensi news: label jelas + conviction dibatasi.
      signal.calendarPotentialNews = true;
      signal.calendarLabel = 'Kalender tidak terverifikasi · potensi news (jam rawan rilis)';
      signal.conviction = Math.min(Number(signal.conviction) || 45, 52);
      if (signal.reason && !/potensi news/i.test(signal.reason)) signal.reason = '[Kalender tidak terverifikasi · potensi news jam rawan rilis: scalping dialihkan intraday, conviction dibatasi 52] ' + signal.reason;
    }
    if (!isBot && ctx.spread) signal.spread = ctx.spread;
    if (!isBot && __np && (__np.phase === 'PRE_SETUP' || __np.phase === 'MACRO')) {
      signal.news = {
        title: __np.title, currency: __np.currency || 'USD', phase: __np.phase,
        releaseAtMs: __np.atMs, localTime: __np.localTime,
        forecast: __np.forecast, previous: __np.previous,
        previousRevised: __np.previousRevised || '',
        actual: __np.actual || '', actualAvailable: !!__np.actualAvailable,
        actualLabel: __np.actualLabel || (__np.actualAvailable ? 'actual tersedia' : 'actual belum tersedia'),
        events: __np.events || [],
        spread: ctx.spread || null,
        serverOnly: !!__newsPlanCreator,
        liquiditySource: 'server-candles',
      };
    }
    if (!isBot) syncSignalReasonLevels(signal); // v289: TP/SL teks = level final kartu setelah norm3TP
  }
  // BUFFER ENTRY (LIMIT) v278: fill = entry kartu (satu definisi di worker/bridge/frontend).
  // SL dan TP tetap dihitung dari entry utama.
  // Scalping manual TANPA buffer: order baru terisi saat harga benar-benar sampai di entry dalam zona.
  if (signal && !(signal.style === 'Scalping' && !isBot) && (signal.signal === 'BUY' || signal.signal === 'SELL') && String(signal.orderType || '').toUpperCase() === 'LIMIT' && Number(signal.entry) > 0 && Number(signal.sl) > 0) {
    const __e = Number(signal.entry);
    const __d = Math.abs(__e - Number(signal.sl));
    // v278 satu definisi fill: terisi saat harga mencapai entry kartu.
    signal.entryBuffer = __e;
    signal.bufferPct = 0;
    signal.zoneLow = __e;
    signal.zoneHigh = __e;
  }
  if (__npWinKey && __newsPlanCreator) {
    if (signal && (signal.signal === 'BUY' || signal.signal === 'SELL') && Number(signal.entry) > 0) {
      try {
        const __ttl = Math.max(60, Math.round((Number(__npWinAt) + 3600000 - Date.now()) / 1000));
        signal.newsPlanLocked = true;
        signal.newsEventAtMs = Number(__npWinAt) || null;
        signal.newsPlanAtMs = Number(__npWinAt) ? Number(__npWinAt) - 120000 : null;
        signal.minutesToNewsAtPlan = Number(__npWinAt) ? Math.round((Number(__npWinAt) - Date.now()) / 60000) : null;
        signal.secondsToNewsAtPlan = Number(__npWinAt) ? Math.round((Number(__npWinAt) - Date.now()) / 1000) : null;
        signal.executionLabel = signal.signal + ' ' + (String(signal.orderType || '').toUpperCase() === 'MARKET' ? 'NOW' : 'LIMIT');
        signal.style = 'Intraday';
        signal.requestedStyle = __requestedStyle;
        await __m['lib/quota.js'].qkvCmd(['SET', __npWinKey, JSON.stringify(signal), 'EX', __ttl]);
      } catch (e) { console.error('[news-window] simpan plan terkunci gagal', e && e.message); }
    } else if (__newsClaimKey) {
      // Creator gagal membuat plan: lepas klaim agar retry bisa membuat.
      try { await __m['lib/quota.js'].qkvCmd(['DEL', __newsClaimKey]); } catch {}
    }
  }
  if (signal.status !== 'STANDBY' && (isBot || ctx.receiverVerified)) await saveSignal(signal);
  return res.status(200).json({ ok: true, mode: isBot ? 'bot-algorithm' : 'candles', ...(isBot ? { ai: false, engine: 'bot-algorithm' } : {}), symbol, style, ...(isBot ? { botStyle } : {}), price, signal, dataQuality: ctx.dataQuality, diag: { dataQuality: ctx.dataQuality, version: VERSION, ...(isBot ? { ai: false, engine: 'bot-algorithm' } : {}), status: signal.status, hybrid: isBot ? false : !!signal.hybrid, vision: isBot ? 'bot-algorithm' : (f.visionStatus || (signal.hybrid ? 'ok' : 'rule')), visionModel: isBot ? null : (f.visionModel || null), visionErr: lastVision.err || '', session: f.session || null, liquidity: f.liquidity || null, biasMode: f.biasMode || null, conviction: f.conviction || 0, setup: f.setup || null, scenario: f.scenarioName || null, tpCount: signal.tpCount || 0, chartTf: signal.chart ? signal.chart.tf : null, spanPips: signal.chart ? signal.chart.range.spanPips : null, store: kvOn ? 'KV' : 'MEM' } });
}


// Tes langsung: apakah API (api.gutsverse.com) menerima model terkunci dengan key Worker ini?
async function modelPing() {
  // v284: coba semua kunci terisi, laporkan env mana yang diterima gateway (tanpa nilai kunci).
  const entries = _aiKeyList(['VISION_API_KEY', 'OPENAI_API_KEY', 'AI_API_KEY', 'QWEN_MANUAL_API_KEY', 'QWEN_API_KEY', 'QWEN_API_KEY_2']);
  if (!entries.length) return { ok: false, status: 'no-key', model: LOCKED_MODEL, base: VIS_BASE, keysTried: 0 };
  const t0 = Date.now(); const attempts = [];
  for (const e of entries) {
    try {
      const r = await httpJson(e.base + '/chat/completions', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + e.key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: LOCKED_MODEL, max_completion_tokens: 8, messages: [{ role: 'user', content: 'ping' }] }),
      }, 20000);
      attempts.push(e.env + '@' + e.host + ':' + (r ? r.status : 'fail'));
      if (r && r.ok) { _lastGoodKeyEnv = e.env; return { ok: true, status: r.status, ms: Date.now() - t0, model: LOCKED_MODEL, base: e.base, keyEnv: e.env, keysTried: attempts.length, keyAttempts: attempts }; }
      var lastErr = String((r && r.data && r.data.error && r.data.error.message) || (r && r.text) || '').slice(0, 220);
      var lastStatus = r ? r.status : 'fail';
      if (![400, 401, 403, 404, 422, 429].includes(Number(lastStatus))) break;
    } catch (err) { attempts.push(e.env + '@' + e.host + ':exception'); var lastErr = String(err && err.message || err).slice(0, 220); var lastStatus = 'exception'; }
  }
  return { ok: false, status: lastStatus, ms: Date.now() - t0, model: LOCKED_MODEL, base: VIS_BASE, keysTried: attempts.length, keyAttempts: attempts, err: lastErr || '' };
}

__exp.default = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-user-email');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') {
    const info = { ok: true, version: VERSION, store: kvOn ? 'KV' : 'MEM', hybrid: HYBRID, visionBase: VIS_BASE, visionModels: VIS_MODELS, ...modelInfo() };
    if (req.query && req.query.testai) {
      const adminCode = (process.env.ADMIN_CODE || '').trim();
      if (!adminCode || String(req.query.code || '') !== adminCode) return res.status(403).json({ ok: false, reason: 'testai butuh ?code=ADMIN_CODE' });
      info.testAi = await modelPing();
    }
    return res.status(200).json(info);
  }
  if (req.method !== 'POST') return res.status(200).json({ ok: false, reason: 'Method not allowed' });
  try {
    let body = req.body || {};
    if (typeof body === 'string') body = JSON.parse(body);
    if (body.probe) return res.status(200).json({ ok: true, version: VERSION, store: kvOn ? 'KV' : 'MEM', hybrid: HYBRID, visionBase: VIS_BASE, visionModels: VIS_MODELS, ...modelInfo() });
    const lang = body.lang === 'en' ? 'en' : 'id';
    const email = String(body.email || body.value || '').trim().toLowerCase();
    const isBot = !!(body.auto || body.bot || body.mode === 'bot' || body.source === 'bot');
    const rawSym = String(body.symbol || body.pair || '').toUpperCase().trim();
    const hasImages = Array.isArray(body.images) && body.images.some(s => typeof s === 'string' && s.startsWith('data:image/'));
    const isVis = !isBot && (hasImages || rawSym === 'VISION' || body.mode === 'vision');
    const __isInternalCron = body.__internalCron === true;
    if (!__isInternalCron) {
      const acc = await checkAccess(email, isBot);
      if (!acc.ok) return res.status(200).json({ ok: false, ...(isBot ? { mode: 'bot-algorithm', ai: false, engine: 'bot-algorithm', status: 'LOADING', signal: null } : {}), reason: 'Akses: ' + acc.key });
      // v306: bot tidak dicek/dipotong saldo saat scan/kandidat tampil.
      // Saldo bot hanya berkurang saat trigger entry (LIMIT terisi /
      // BUY-SELL NOW), dicatat idempotent oleh botChargeOnce. Saldo habis
      // menghentikan trigger baru, bukan memblokir scan/kandidat.
      if (!isBot) {
        const qCl = await getClient(email);
        const qk = await __m['lib/quota.js'].quotaCheckMemo(qCl, email, body.lang === 'en' ? 'en' : 'id');
        if (!qk.ok) return res.status(200).json({ ok: false, reason: qk.reason, quota: { used: qk.used, limit: qk.limit } });
      }
    }
    const __idemKey = (!isBot && !isVis && typeof body.idempotencyKey === 'string' && /^[A-Za-z0-9:_-]{8,120}$/.test(body.idempotencyKey))
      ? 'idem:' + email + ':' + body.idempotencyKey : null;
    if (__idemKey && !__isInternalCron) {
      let __hit = __rxIdemMem.get(__idemKey);
      if (__hit && Date.now() > __hit.exp) { __rxIdemMem.delete(__idemKey); __hit = null; }
      if (!__hit && kvOn) {
        try { const __raw = await kvCmd(['GET', __idemKey]); if (__raw) __hit = { val: JSON.parse(__raw), exp: Date.now() + 600000 }; } catch {}
      }
      // v288: idempotency hanya klik ganda hitungan detik untuk hasil AI;
      // replay fallback/lama (termasuk entri KV sebelum v281) tidak disajikan.
      if (__hit && __hit.val) {
        const __hs = __hit.val.signal || {};
        const __hAgeMs = Date.now() - (Number(__hs.generatedAt) || Number(__hs.createdAt) || 0);
        if (__hs.ai_used === true && __hAgeMs >= 0 && __hAgeMs <= 30000) return res.status(200).json({ ...__hit.val, idempotentReplay: true });
        __rxIdemMem.delete(__idemKey);
        if (kvOn) { try { await kvCmd(['DEL', __idemKey]); } catch {} }
      }
    }
    const __rawJson = res.json.bind(res);
    res.json = async (payload) => {
      if (__idemKey && payload && payload.ok && payload.signal && payload.signal.ai_used !== false) { // v281: fallback tidak dikunci idempotency
        try {
          __rxIdemMem.set(__idemKey, { val: payload, exp: Date.now() + 30000 });
          if (kvOn) await kvCmd(['SET', __idemKey, JSON.stringify(payload), 'EX', '30']);
        } catch {}
      }
      let consume = false;
      try {
        const sg = payload && payload.signal;
        consume = !!(!isBot && payload && payload.ok && sg && !sg.sticky
          && sg.status !== 'STANDBY'
          && (sg.signal === 'BUY' || sg.signal === 'SELL')
          && sg.entry != null);
      } catch (e) {}
      if (!consume || __isInternalCron) return __rawJson(payload);
      try {
        await quotaConsume(email);
        if (!isBot) { await recordUserActivity(email, payload.signal, isVis ? 'Vision Z' : 'Signal Z'); }
        const qc = await getClient(email);
        const q2 = await quotaCheck(qc, email, lang);
        if (q2 && typeof q2 === 'object' && !q2.unknown) {
          payload.quota = {
            used: Number(q2.used) || 0,
            limit: q2.limit === null ? null : (Number(q2.limit) || 0),
            ok: q2.ok !== false,
          };
        }
      } catch (e) {
        console.error('[quota] consume/refresh failed:', e?.message);
      }
      return __rawJson(payload);
    };
    if (isVis) return await handleVision(body, lang, res);
    return await handleCandles(body, lang, res, isBot, email);
  } catch (err) {
    console.error('[generate] fatal:', err?.message, err?.stack);
    if (!res.headersSent) return res.status(200).json({ ok: false, reason: 'Server error: ' + (err?.message || 'unknown'), version: VERSION });
  }
}


async function __fundFetchFredSeries(seriesId, cosd) {
  try {
    // v308: cosd membatasi rentang CSV (rilis makro cukup ~4 tahun) agar
    // unduhan jauh lebih kecil/cepat daripada riwayat penuh sejak puluhan tahun.
    const res = await fetch(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${encodeURIComponent(seriesId)}${cosd ? '&cosd=' + encodeURIComponent(cosd) : ''}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
      signal: AbortSignal.timeout(cosd ? 8000 : 4000),
    });
    if (!res.ok) return [];
    const txt = await res.text();
    if (!txt || txt.trim().startsWith('<')) return [];
    const lines = txt.trim().split(/\r?\n/);
    const tail = lines.length > 1500 ? lines.slice(-1500) : lines;
    const out = [];
    for (const line of tail) {
      const m = line.trim().match(/^(\d{4}-\d{2}-\d{2}),([0-9.-]+)$/);
      if (m && m[1] >= '2014-01-01') {
        const v = Number(m[2]);
        if (Number.isFinite(v)) out.push({ date: m[1], v });
      }
    }
    return out;
  } catch { return []; }
}

async function __fundFetchTreasuryCurve() {
  try {
    const yr = new Date().getUTCFullYear();
    const url = `https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/${yr}/all?type=daily_treasury_yield_curve&field_tdr_date_value=${yr}&page&_format=csv`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const txt = await res.text();
    const lines = txt.trim().split(/\r?\n/);
    if (lines.length < 2) return null;
    const hdr = lines[0].split(',').map(s => s.replace(/"/g, '').trim());
    const i10 = hdr.indexOf('10 Yr');
    const i2 = hdr.indexOf('2 Yr');
    if (i10 < 0 || i2 < 0) return null;
    const row = lines[1].split(',').map(s => s.replace(/"/g, '').trim());
    const prev = lines.length >= 3 ? lines[2].split(',').map(s => s.replace(/"/g, '').trim()) : row;
    const y10 = Number(row[i10]), y2 = Number(row[i2]), py10 = Number(prev[i10]);
    if (!Number.isFinite(y10) || !Number.isFinite(y2)) return null;
    const pct = py10 > 0 ? Number((((y10 - py10) / py10) * 100).toFixed(2)) : 0;
    return {
      us10y: { yieldPct: Number(y10.toFixed(2)), pct, dir: pct > 0.25 ? 'UP' : pct < -0.25 ? 'DOWN' : 'FLAT', src: 'US Treasury' },
      us2y: Number(y2.toFixed(2)),
      spread10y2y: Number((y10 - y2).toFixed(2)),
    };
  } catch { return null; }
}

async function __fundFetchCboeVix() {
  try {
    const res = await fetch('https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)' },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const txt = await res.text();
    const lines = txt.trim().split(/\r?\n/);
    if (lines.length < 3) return null;
    const lastCols = lines[lines.length - 1].split(',');
    const prevCols = lines[lines.length - 2].split(',');
    const c = Number(lastCols[lastCols.length - 1]);
    const pc = Number(prevCols[prevCols.length - 1]);
    if (!Number.isFinite(c) || c <= 0) return null;
    const pct = pc > 0 ? Number((((c - pc) / pc) * 100).toFixed(2)) : 0;
    return { last: Number(c.toFixed(2)), pct, dir: pct > 0.25 ? 'UP' : pct < -0.25 ? 'DOWN' : 'FLAT', src: 'CBOE' };
  } catch { return null; }
}

async function __fundFetchDe10yFast() {
  try {
    const r = await fetch('https://api.statistiken.bundesbank.de/rest/data/BBSSY/D.REN.EUR.A630.000000WT1010.A?lastNObservations=5&format=csv', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)' },
      signal: AbortSignal.timeout(3500),
    });
    if (r.ok) {
      const txt = await r.text();
      const rows = txt.trim().split(/\r?\n/).filter(l => /^\d{4}-\d{2}-\d{2};[0-9.,]+/.test(l.trim()));
      if (rows.length) {
        const lastV = Number(rows[rows.length - 1].split(';')[1].replace(',', '.'));
        const prevV = rows.length >= 2 ? Number(rows[rows.length - 2].split(';')[1].replace(',', '.')) : lastV;
        if (Number.isFinite(lastV)) {
          const diff = lastV - prevV;
          return { yieldPct: Number(lastV.toFixed(2)), dir: diff > 0.02 ? 'UP' : diff < -0.02 ? 'DOWN' : 'FLAT', src: 'Bundesbank' };
        }
      }
    }
  } catch {}
  try {
    const r2 = await fetch('https://ec.europa.eu/eurostat/api/dissemination/sdmx/2.1/data/irt_lt_mcby_m/M.MCBY.DE?lastNObservations=3&format=SDMX-CSV', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)' },
      signal: AbortSignal.timeout(3500),
    });
    if (r2.ok) {
      const txt = await r2.text();
      const rows = txt.trim().split(/\r?\n/).filter(l => /,\d{4}-\d{2},[0-9.]+/.test(l));
      if (rows.length) {
        const m = rows[rows.length - 1].match(/,\d{4}-\d{2},([0-9.]+)/);
        const v = m ? Number(m[1]) : NaN;
        if (Number.isFinite(v)) return { yieldPct: Number(v.toFixed(2)), dir: 'FLAT', src: 'Eurostat' };
      }
    }
  } catch {}
  return null;
}

async function __fundFetchJp10yFast() {
  try {
    const r = await fetch('https://www.mof.go.jp/jgbs/reference/interest_rate/jgbcm.csv', {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)' },
      signal: AbortSignal.timeout(3500),
    });
    if (r.ok) {
      const txt = await r.text();
      const rows = txt.trim().split(/\r?\n/).filter(l => /^R\d+\.\d+\.\d+,/.test(l.trim()));
      if (rows.length) {
        const cols = rows[rows.length - 1].split(',');
        const prevCols = rows.length >= 2 ? rows[rows.length - 2].split(',') : cols;
        const lastV = Number(cols[10]);
        const prevV = Number(prevCols[10]);
        if (Number.isFinite(lastV)) {
          const diff = Number.isFinite(prevV) ? lastV - prevV : 0;
          return { yieldPct: Number(lastV.toFixed(2)), dir: diff > 0.02 ? 'UP' : diff < -0.02 ? 'DOWN' : 'FLAT', src: 'MOF Japan' };
        }
      }
    }
  } catch {}
  return null;
}

async function __fundFetchJsonDirect(url, ms = 4500) {
  try {
    const r = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AluSignalZ/1.0)', 'Accept': 'application/json' },
      signal: AbortSignal.timeout(ms),
    });
    if (!r.ok) return null;
    return await r.json();
  } catch { return null; }
}

async function __fundFetchNyFedEffr() {
  try {
    const d = await __fundFetchJsonDirect('https://markets.newyorkfed.org/api/rates/unsecured/effr/last/3.json', 4500);
    const r0 = d?.refRates?.[0];
    const v = Number(r0?.percentRate);
    return Number.isFinite(v) ? Number(v.toFixed(2)) : null;
  } catch { return null; }
}

async function __fundFetchBlsCpi() {
  try {
    const d = await __fundFetchJsonDirect('https://api.bls.gov/publicAPI/v2/timeseries/data/CUSR0000SA0', 4500);
    const rows = d?.Results?.series?.[0]?.data;
    if (!Array.isArray(rows) || !rows.length) return [];
    const out = [];
    for (const r of rows) {
      const m = String(r.period || '').match(/^M(0[1-9]|1[0-2])$/);
      const v = Number(r.value);
      if (m && Number.isFinite(v)) out.push({ date: `${r.year}-${m[1]}-01`, v });
    }
    return out.sort((a, b) => a.date.localeCompare(b.date));
  } catch { return []; }
}

async function __fundFetchDbNomics(path) {
  try {
    const d = await __fundFetchJsonDirect(`https://api.db.nomics.world/v22/series/${path}?observations=1`, 6000);
    const doc = d?.series?.docs?.[0];
    const ps = doc?.period, vs = doc?.value;
    if (!Array.isArray(ps) || !Array.isArray(vs)) return [];
    const out = [];
    const start = Math.max(0, ps.length - 160);
    for (let i = start; i < ps.length; i++) {
      const p = String(ps[i] || '');
      const v = Number(vs[i]);
      if (p >= '2014' && Number.isFinite(v)) out.push({ date: p.slice(0, 7) + '-01', v });
    }
    return out;
  } catch { return []; }
}

async function macroReleasesHandler(req, res) {
  try {
    const data = await buildMacroReleases();
    return res.status(200).json(data);
  } catch (e) {
    return res.status(500).json({ ok: false, error: String((e && e.message) || e) });
  }
}
async function __xMacroDashboardHandler(req, res) {
  try {
    const now = Date.now();
    if (__fundCache.macroResp && now < __fundCache.macroResp.exp) {
      const d = __fundCache.macroResp.data;
      return res.status(200).json({ ...d, cached: true, stale: !!(d.updatedAt && now - d.updatedAt > 10 * 60000), staleAgeMs: d.updatedAt ? now - d.updatedAt : null });
    }

    const needHist = !(__fundCache.macroHist && now < __fundCache.macroHist.exp && __fundCache.macroHist.data?.series?.length);
    const fastTimeout = (p, fb, ms = 5000) => Promise.race([p.catch(() => fb), new Promise(r => setTimeout(() => r(fb), ms))]);

    const histPromise = needHist ? Promise.all([
      __fundFetchFredSeries('FEDFUNDS').then(a => a.length ? a : __fundFetchDbNomics('FED/H15/RIFSPFF_N.M')),
      __fundFetchFredSeries('CPIAUCSL').then(async a => {
        if (a.length) return a;
        const [bls, dbCpi] = await Promise.all([__fundFetchBlsCpi(), __fundFetchDbNomics('BLS/cu/CUSR0000SA0')]);
        const mp = new Map();
        for (const x of dbCpi) mp.set(x.date.slice(0, 7), x.v);
        for (const x of bls) mp.set(x.date.slice(0, 7), x.v);
        return Array.from(mp.entries()).sort((a, b) => a[0].localeCompare(b[0])).map(([ym, v]) => ({ date: ym + '-01', v }));
      }),
      __fundFetchFredSeries('DGS10').then(a => a.length ? a : __fundFetchDbNomics('FED/H15/RIFLGFCY10_N.M')),
      __fundFetchFredSeries('T10Y2Y').then(async a => {
        if (a.length) return a;
        const [y10, y2] = await Promise.all([__fundFetchDbNomics('FED/H15/RIFLGFCY10_N.M'), __fundFetchDbNomics('FED/H15/RIFLGFCY02_N.M')]);
        const m2 = new Map(y2.map(x => [x.date.slice(0, 7), x.v]));
        return y10.filter(x => m2.has(x.date.slice(0, 7))).map(x => ({ date: x.date, v: Number((x.v - m2.get(x.date.slice(0, 7))).toFixed(2)) }));
      }),
    ]).then(([ff, cpi, dgs10, t10y2y]) => {
      const toMonthMap = (arr) => {
        const mp = new Map();
        for (const it of arr) mp.set(it.date.slice(0, 7), it.v);
        return mp;
      };
      const ffM = toMonthMap(ff);
      const dgsM = toMonthMap(dgs10);
      const spM = toMonthMap(t10y2y);
      const cpiRawM = toMonthMap(cpi);
      const cpiYoyM = new Map();
      for (const [ym, val] of cpiRawM.entries()) {
        const [y, m] = ym.split('-').map(Number);
        const prevYm = `${y - 1}-${String(m).padStart(2, '0')}`;
        const prevV = cpiRawM.get(prevYm);
        if (prevV > 0) cpiYoyM.set(ym, Number((((val - prevV) / prevV) * 100).toFixed(2)));
      }
      const months = Array.from(new Set([...ffM.keys(), ...cpiYoyM.keys(), ...dgsM.keys(), ...spM.keys()]))
        .filter(ym => ym >= '2014-01')
        .sort();
      const series = [];
      let lastFf = null, lastCpi = null, lastDgs = null, lastSp = null;
      for (const ym of months) {
        if (ffM.has(ym)) lastFf = ffM.get(ym);
        if (cpiYoyM.has(ym)) lastCpi = cpiYoyM.get(ym);
        if (dgsM.has(ym)) lastDgs = dgsM.get(ym);
        if (spM.has(ym)) lastSp = spM.get(ym);
        if (lastFf !== null && lastCpi !== null && lastDgs !== null && lastSp !== null) {
          series.push({
            date: ym + '-01',
            fedFunds: Number(lastFf.toFixed(2)),
            cpiYoy: Number(lastCpi.toFixed(2)),
            dgs10: Number(lastDgs.toFixed(2)),
            spread10y2y: Number(lastSp.toFixed(2)),
            realRate: Number((lastFf - lastCpi).toFixed(2)),
          });
        }
      }
      const latestDgs = dgs10.length ? dgs10[dgs10.length - 1] : null;
      const latestSp = t10y2y.length ? t10y2y[t10y2y.length - 1] : null;
      const latestFf = ff.length ? ff[ff.length - 1] : null;
      const latestCpiYm = Array.from(cpiYoyM.keys()).sort().pop();
      const latestCpi = latestCpiYm ? { date: latestCpiYm + '-01', v: cpiYoyM.get(latestCpiYm) } : null;
      const outH = { series, latestFf, latestCpi, latestDgs, latestSp };
      if (series.length) __fundCache.macroHist = { exp: Date.now() + 6 * 3600 * 1000, data: outH };
      return outH;
    }).catch(() => ({ series: [] })) : Promise.resolve(__fundCache.macroHist.data);

    const __catsStat = await fastTimeout(getMarketCatalysts(), CAT_FALLBACK, 9000);
    const __nowC = Date.now();
    const __unschedHit = (__catsStat.news.rows || []).find(n => n && n.t && (__nowC - n.t) <= 60 * 60 * 1000 && DADAK_RE.test(String(n.title || '')));
    const [dxy, yv, bqLive, treas, cboeVix, nyEffr, blsCpiArr, rawNews, rawCal, histData, dbDe, dbJp] = await Promise.all([
      fastTimeout(__fundFetchDxy(), __fundCache.dxy.data || { microDir: 'FLAT', microPct: 0, macroDir: 'FLAT', macroPct: 0 }, 4000),
      fastTimeout(__fundFetchYieldVix(), __fundCache.yv.data || { us10y: null, vix: null, oil: null, us500: null, de10y: null, jp10y: null }, 5000),
      fastTimeout(fetchFallbackLiveSnapshot(['DXY', 'USOIL', 'US500']), [], 4000),
      fastTimeout(__fundFetchTreasuryCurve(), null, 5000),
      fastTimeout(__fundFetchCboeVix(), null, 5000),
      fastTimeout(__fundFetchNyFedEffr(), null, 4500),
      fastTimeout(__fundFetchBlsCpi(), [], 4500),
      Promise.resolve(__catsStat.news.rows),
      Promise.resolve(__catsStat.calendar.rows),
      fastTimeout(histPromise, __fundCache.macroHist?.data || { series: [] }, 9000),
      fastTimeout(__fundFetchDe10yFast(), null, 4500),
      fastTimeout(__fundFetchJp10yFast(), null, 4500),
    ]);

    const bqPx = (k, dec = 2) => {
      const q = Array.isArray(bqLive) ? bqLive.find(x => String(x?.symbol || '').toUpperCase() === k) : null;
      const px = q ? (q.ask > 0 && q.bid > 0 ? (q.bid + q.ask) / 2 : (q.bid || q.price || 0)) : 0;
      return (px > 0) ? { last: Number(px.toFixed(dec)), pct: 0, dir: 'FLAT', src: 'Biquote' } : null;
    };

    let blsLatestYoy = null;
    if (Array.isArray(blsCpiArr) && blsCpiArr.length >= 13) {
      const last = blsCpiArr[blsCpiArr.length - 1];
      const [y, m] = last.date.slice(0, 7).split('-').map(Number);
      const prevYm = `${y - 1}-${String(m).padStart(2, '0')}`;
      const prev = blsCpiArr.find(x => x.date.startsWith(prevYm));
      if (prev && prev.v > 0) blsLatestYoy = Number((((last.v - prev.v) / prev.v) * 100).toFixed(2));
    }

    const lastPt = (histData?.series && histData.series.length) ? histData.series[histData.series.length - 1] : null;
    const us10yObj = yv?.us10y || treas?.us10y || null;
    const us10yYield = us10yObj?.yieldPct ?? histData?.latestDgs?.v ?? lastPt?.dgs10 ?? null;
    const de10yObj = yv?.de10y || dbDe || null;
    const jp10yObj = yv?.jp10y || dbJp || null;
    const de10yYield = de10yObj?.yieldPct ?? null;
    const jp10yYield = jp10yObj?.yieldPct ?? null;
    const spreadUsDe = (us10yYield !== null && de10yYield !== null) ? Number((us10yYield - de10yYield).toFixed(2)) : null;
    const spreadUsJp = (us10yYield !== null && jp10yYield !== null) ? Number((us10yYield - jp10yYield).toFixed(2)) : null;

    const fedFunds = nyEffr ?? histData?.latestFf?.v ?? lastPt?.fedFunds ?? null;
    const cpiYoy = blsLatestYoy ?? histData?.latestCpi?.v ?? lastPt?.cpiYoy ?? null;
    const realRate = (fedFunds !== null && cpiYoy !== null) ? Number((fedFunds - cpiYoy).toFixed(2)) : null;
    const spread10y2y = treas?.spread10y2y ?? histData?.latestSp?.v ?? lastPt?.spread10y2y ?? null;

    const oilObj = yv?.oil || bqPx('USOIL', 2);
    const us500Obj = yv?.us500 || bqPx('US500', 1);
    const vixObj = yv?.vix || cboeVix || null;
    const dxyLive = bqPx('DXY', 2);
    const dxyOut = dxyLive ? { ...dxy, last: dxyLive.last } : dxy;

    const vixVal = vixObj?.last ?? null;
    let regime = 'MIXED / TRANSITION';
    if (vixVal >= 22 || (dxyOut.macroDir === 'UP' && us500Obj?.dir === 'DOWN')) regime = 'RISK-OFF / FLIGHT TO SAFETY';
    else if (vixVal !== null && vixVal < 17 && us500Obj?.dir !== 'DOWN') regime = 'RISK-ON EXPANSION';
    else if (realRate !== null && realRate > 1.0 && spread10y2y !== null && spread10y2y < 0.25) regime = 'TIGHTENING / LATE CYCLE';

    const geoRx = /war|missile|attack|strike|escalation|tariff|sanction|ceasefire|nuclear|iran|israel|gaza|lebanon|ukraine|russia|taiwan|china|trump|opec|hormuz|red sea|boj|intervention|emergency|oil surge|crude|shutdown/i;
    const geopolitics = (Array.isArray(rawNews) ? rawNews : [])
      .filter(n => geoRx.test(`${n.title || n.headline || ''} ${n.summary || ''}`))
      .slice(0, 5)
      .map(n => ({
        title: String(n.title || n.headline || '').trim(),
        source: String(n.source || n.src || n.provider || 'Market Wire').trim(),
        t: Number(n.t) || null,
        ago: n.ago || '',
        time: n.time || n.pubDate || '',
        url: n.url || n.link || '',
      }))
      .filter(x => x.title);

    // Jadwal mendatang (multi-hari, semua impact) + libur + berita untuk filter per pair
    const __upcoming = (Array.isArray(rawCal) ? rawCal : [])
      .filter(c => Number.isFinite(Number(c.t)) && Number(c.t) >= Math.min(now - 15 * 60000, wibDayStartMs(now)))
      .map(c => {
        const imp = String(c.impact || '');
        const impact = /high|3/i.test(imp) ? 'High' : /med|2/i.test(imp) ? 'Medium' : /holiday/i.test(imp) ? 'Holiday' : 'Low';
        const t = Number(c.t);
        return { t, wib: wibHm(t), dayKey: new Date(t + 7 * 3600000).toISOString().slice(0, 10), impact, currency: String(c.country || c.currency || '').toUpperCase(), title: String(c.title || 'Event').trim(), forecast: c.forecast || '', previous: c.previous || '', actual: c.actual || '', actualAvailable: String(c.actual || '').trim() !== '', previousRevised: c.previousRevised || '', source: c.source || '' };
      })
      .filter(x => x.impact !== 'Holiday')
      .sort((a, b) => a.t - b.t)
      .slice(0, 80);
    const __todayKey = new Date(now + 7 * 3600000).toISOString().slice(0, 10);
    const __holList = Object.keys(HOLIDAYS_2026).filter(k => k >= __todayKey).sort().slice(0, 10).map(k => ({ dayKey: k, title: HOLIDAYS_2026[k] }));
    const __newsList = (Array.isArray(rawNews) ? rawNews : []).slice(0, 25).map(n => ({ title: String(n.title || n.headline || '').trim(), source: String(n.source || n.src || n.provider || 'Market Wire').trim(), t: Number(n.t) || null, ago: n.ago || '', link: n.link || n.url || '' })).filter(n => n.title);
    const __dayStart = wibDayStartMs(now);
    const schedItems = (Array.isArray(rawCal) ? rawCal : [])
      .filter(c => Number.isFinite(Number(c.t)) && Number(c.t) >= __dayStart && Number(c.t) < __dayStart + 86400000)
      .map(c => {
        const imp = String(c.impact || '');
        const impact = /high|3/i.test(imp) ? 'High' : /med|2/i.test(imp) ? 'Medium' : /holiday/i.test(imp) ? 'Holiday' : 'Low';
        return { t: Number(c.t), wib: wibHm(c.t), impact, currency: String(c.country || c.currency || '').toUpperCase(), title: String(c.title || 'Event').trim(), forecast: c.forecast || '', previous: c.previous || '', actual: c.actual || '', actualAvailable: String(c.actual || '').trim() !== '', previousRevised: c.previousRevised || '', source: c.source || '' };
      })
      .sort((a, b) => a.t - b.t)
      .slice(0, 30);
    const __holKey = new Date(now + 7 * 3600000).toISOString().slice(0, 10);
    const __ev = schedItems.filter(x => x.impact !== 'Holiday');
    const schedule = {
      dayIso: __holKey,
      holiday: HOLIDAYS_2026[__holKey] || (schedItems.find(x => x.impact === 'Holiday') || {}).title || null,
      items: __ev,
      noEvent: __ev.length === 0,
      fetchedAt: __catsStat.fetchedAt || now,
      sources: ['ForexFactory', 'Biquote'],
      calendarOk: !!__catsStat.calendar.ok,
      calendarErr: __catsStat.calendar.err || null,
      newsOk: !!__catsStat.news.ok,
      newsErr: __catsStat.news.err || null,
      stale: !!(__catsStat.fetchedAt && now - __catsStat.fetchedAt > 10 * 60000),
      emptyReason: __ev.length ? null : (!__catsStat.calendar.ok ? 'Kalender gagal diambil: ' + (__catsStat.calendar.err || 'sumber tidak menjawab') : 'Tidak ada event ekonomi hari ini (WIB) dari ForexFactory/Biquote.'),
    };
    const highEvents = (Array.isArray(rawCal) ? rawCal : [])
      .filter(c => /high|3/i.test(String(c.impact || '')) && Number.isFinite(Number(c.t)) && Number(c.t) > now)
      .sort((a, b) => Number(a.t) - Number(b.t))
      .slice(0, 6)
      .map(c => ({
        currency: String(c.country || c.currency || 'USD').toUpperCase(),
        title: String(c.title || c.name || 'Event').trim(),
        t: Number.isFinite(Number(c.t)) ? Number(c.t) : null,
        wib: c.wib || '',
        forecast: c.forecast || '',
        previous: c.previous || '',
        actual: c.actual || '',
        actualAvailable: String(c.actual || '').trim() !== '',
        previousRevised: c.previousRevised || '',
        source: c.source || '',
      }));

    const payload = {
      ok: true,
      updatedAt: now,
      regime,
      metrics: {
        dxy: dxyOut,
        us10y: us10yObj || (us10yYield !== null ? { yieldPct: us10yYield, dir: 'FLAT', pct: 0 } : null),
        de10y: de10yObj,
        jp10y: jp10yObj,
        spreadUsDe,
        spreadUsJp,
        vix: vixObj,
        oil: oilObj,
        us500: us500Obj,
        fedFunds,
        cpiYoy,
        realRate,
        spread10y2y,
        dgs10: us10yYield,
      },
      series: histData?.series || [],
      geopolitics,
      highEvents,
      nextHigh: highEvents.length ? highEvents[0] : null,
      stale: false,
      metricsMeta: {
        dxy: { source: 'Biquote', fetchedAt: __fundCache.dxy.exp ? __fundCache.dxy.exp - 45000 : null },
        yieldVix: { source: 'Yahoo Finance (^TNX/^VIX) + Biquote (oil/US500)', fetchedAt: __fundCache.yv.exp ? __fundCache.yv.exp - 180000 : null },
        fredMonthly: { source: 'FRED/Bundesbank/MoF (DE10Y/JP10Y, bisa bulanan)', fetchedAt: __fundCache.fred.exp ? __fundCache.fred.exp - 21600000 : null },
        histLatest: { fedFunds: histData?.latestFf?.date || null, cpi: histData?.latestCpi?.date || null, dgs10: histData?.latestDgs?.date || null, spread10y2y: histData?.latestSp?.date || null },
      },
      schedule: { ...schedule, upcoming: __upcoming, holidays: __holList, news: __newsList },
      catalysts: {
        fetchedAt: __catsStat.fetchedAt || null,
        sources: __catsStat.sources || [],
        news: { ok: !!__catsStat.news.ok, count: (__catsStat.news.rows || []).length, err: __catsStat.news.err || null },
        calendar: { ok: !!__catsStat.calendar.ok, count: (__catsStat.calendar.rows || []).length, err: __catsStat.calendar.err || null },
        unscheduled: __unschedHit ? { title: String(__unschedHit.title || ''), source: __unschedHit.src || 'Biquote', t: __unschedHit.t } : null,
      },
    };

    const hasRealData = (payload.series.length > 0) && (us10yYield !== null) && (vixObj !== null) && (fedFunds !== null);
    if (hasRealData) {
      __fundCache.macroResp = { exp: now + 3 * 60 * 1000, data: payload };
    }
    return res.status(200).json(payload);
  } catch (e) {
    return res.status(200).json({ ok: false, error: String((e && e.message) || e) });
  }
}

__exp.macroDashboardHandler = __xMacroDashboardHandler;
__exp.macroReleasesHandler = macroReleasesHandler;
__exp.config = config;
__exp.getWorkerFundamentalContext = getWorkerFundamentalContext;
__exp.evaluateBotAlgo = evaluateBotAlgo;
__exp.botReversalDecision = botReversalDecision;
// v304: botDynamicDecision WAJIB ikut diekspor. Mesin server memanggilnya
// untuk limit PENDING (dinamis struktur v302), tetapi sebelumnya hanya
// botReversalDecision yang diekspor/diimpor, sehingga scan server crash
// ReferenceError setiap ada limit pending: scan tidak pernah selesai,
// sinyal baru tidak terbit, dan feed kosong dengan heartbeat tidak jujur.
__exp.botDynamicDecision = botDynamicDecision;
return __exp;
})();
__m['api/clients.js'] = (() => {
const __exp = {};
// api/clients.js — dashboard admin: daftar, tambah, hapus klien, top-up & atur ulang kuota.
const { db } = __m['lib/db.js'];

const DAY = 86400000;
const adminKey = () => (process.env.ADMIN_CODE || '').trim();
const adminCodeNames = () => { try { return JSON.parse(process.env.ADMIN_CODE_NAMES || '{}') || {}; } catch { return {}; } };
const adminHdrCode = (req) => String((req.headers && (req.headers['x-admin-code'] || req.headers['X-Admin-Code'])) || '').trim();
const isAdmin = (req) => {
  const k = adminHdrCode(req);
  if (adminKey() && k === adminKey()) return true;
  return !!(k && Object.prototype.hasOwnProperty.call(adminCodeNames(), k));
};
// Nama admin untuk catatan audit. Kode utama = 'admin-utama'; kode tambahan pakai nama dari ADMIN_CODE_NAMES.
const adminNameOf = (req) => {
  const k = adminHdrCode(req);
  if (adminKey() && k === adminKey()) return 'admin-utama';
  const n = adminCodeNames()[k];
  return n ? String(n).slice(0, 60) : 'admin-tak-dikenal';
};
// Catatan audit: ditulis SEBELUM aksi. Jika gagal, aksi dibatalkan. Tabel hanya disisipkan, tidak ada endpoint ubah/hapus.
let __auditReady = false;
async function auditEnsure() {
  if (__auditReady) return;
  await db.query(`create table if not exists audit_log (
    id bigserial primary key,
    at timestamptz not null default now(),
    admin_id text not null,
    kategori text not null,
    email text,
    quota_val integer,
    harga_rp bigint,
    metode text,
    catatan text
  )`, []);
  __auditReady = true;
}
async function auditAppend(e) {
  try {
    await auditEnsure();
    await db.query(
      'insert into audit_log (admin_id, kategori, email, quota_val, harga_rp, metode, catatan) values ($1,$2,$3,$4,$5,$6,$7)',
      [e.admin_id, e.kategori, e.email || null, e.quota_val == null ? null : Math.round(Number(e.quota_val)), e.harga_rp == null ? null : Math.round(Number(e.harga_rp)), e.metode || null, e.catatan || null]
    );
    return true;
  } catch (err) {
    console.error('audit gagal:', err && err.message);
    return false;
  }
}
// Harga Rp diambil dari tabel harga (settings:pricing, bagian bank), bukan dari ketikan admin.
async function readPricing() {
  try {
    const u = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
    const t = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
    if (!u || !t) return null;
    const r = await fetch(u, { method: 'POST', headers: { Authorization: 'Bearer ' + t, 'Content-Type': 'application/json' }, body: JSON.stringify(['GET', 'settings:pricing']), signal: AbortSignal.timeout(4000) });
    const j = await r.json();
    return j && j.result ? JSON.parse(j.result) : null;
  } catch { return null; }
}
const rupiahOf = v => { const n = Number(String(v == null ? '' : v).replace(/[^0-9]/g, '')); return n > 0 ? n : 0; };
// Kategori -> harga Rp. Top-up & daftar regular dihitung proporsional per token (harga per step token).
// Bulanan = harga bulanan. Lifetime = harga lifetime. Trial, atur ulang, dan hapus tidak punya harga.
async function priceFor(kategori, qVal) {
  const pr = await readPricing();
  if (!pr || !pr.bank) return null;
  const step = Number(pr.topupStep) > 0 ? Number(pr.topupStep) : 50;
  const per = rupiahOf(pr.bank.topup50), monthly = rupiahOf(pr.bank.monthly), lifetime = rupiahOf(pr.bank.lifetime);
  const proRata = () => (per && Number(qVal) > 0 ? Math.round(per * Number(qVal) / step) : null);
  if (kategori === 'topup' || kategori === 'daftar_regular') return proRata();
  if (kategori === 'bulanan' || kategori === 'daftar_monthly') return monthly || null;
  if (kategori === 'daftar_lifetime') return lifetime || null;
  return null;
}
const txtOf = (v, max) => (v == null ? null : String(v).trim().slice(0, max)) || null;
// Regular/Trial/Monthly = 30 hari dari sekarang. Lifetime = jauh di masa depan.
const expiryFor = (status) => new Date(Date.now() + (status === 'lifetime' ? 36500 : 30) * DAY).toISOString();

__exp.default = async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, msg: 'Akses admin ditolak.' });
  try {
    const { batchQuotaStatus, setQuotaCfg, topupQuotaCfg, resetQuotaCfg, delQuotaCfg } = __m['lib/quota.js'];
    if (req.method === 'GET' && (req.query && req.query.audit)) {
      const from = String(req.query.from || '').trim();
      const to = String(req.query.to || '').trim();
      const okDate = d => /^\d{4}-\d{2}-\d{2}$/.test(d);
      const params = [];
      let where = '';
      if (okDate(from)) { params.push(from + 'T00:00:00+07:00'); where += ' and at >= $' + params.length; }
      if (okDate(to)) { params.push(to + 'T23:59:59.999+07:00'); where += ' and at <= $' + params.length; }
      await auditEnsure();
      const r = await db.query(`select at, admin_id, kategori, email, quota_val, harga_rp, metode, catatan from audit_log where true${where} order by at asc limit 20000`, params);
      return res.status(200).json(r.rows || []);
    }
    if (req.method === 'GET') {
      const r = await db.query('select email as id, email, status, expires_at, trial_bot_used from clients order by expires_at desc limit 500', []);
      const rows = r.rows || [];
      try { await db.syncClients(rows); } catch {}
      try {
        const qMap = await batchQuotaStatus(rows);
        for (const row of rows) {
          if (row.status !== 'lifetime' && row.status !== 'admin') {
            const q = qMap.get(String(row.email || '').trim().toLowerCase());
            if (q) row.quota = { used: Number(q.used) || 0, limit: q.limit == null ? null : Number(q.limit) };
          }
        }
      } catch {}
      return res.status(200).json(rows);
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    if (req.method === 'POST' && body.action === 'quota') {
      const email = String(body.email || '').trim().toLowerCase();
      if (!email || !email.includes('@')) return res.status(200).json({ ok: false, msg: 'Email tidak valid.' });
      const qVal = Number(body.quota);
      if (!Number.isFinite(qVal) || qVal < 0) return res.status(200).json({ ok: false, msg: 'Kuota tidak valid.' });
      const mode = body.mode === 'add' ? 'add' : 'reset';
      const kategori = mode === 'reset' ? 'atur_ulang' : (qVal === 9999 ? 'bulanan' : 'topup');
      const audOk = await auditAppend({ admin_id: adminNameOf(req), kategori, email, quota_val: qVal, harga_rp: await priceFor(kategori, qVal), metode: txtOf(body.metode, 40), catatan: txtOf(body.catatan, 200) });
      if (!audOk) return res.status(200).json({ ok: false, msg: 'Catatan audit gagal disimpan. Aksi dibatalkan, coba lagi.' });
      let newCfg = null;
      if (mode === 'add') {
        newCfg = await topupQuotaCfg(email, qVal);
      } else {
        newCfg = await resetQuotaCfg(email, qVal);
      }
      // Masa akun 30 hari hanya diperbarui saat saldo mencapai paket sebulan (>= 9000).
      // Top-up trial (di bawah 9000) tidak memperpanjang masa akun.
      if (newCfg && Number(newCfg.limit) >= 9000) {
        await db.query('update clients set expires_at = $1 where email = $2', [expiryFor('regular'), email]);
      }
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      const status = ['regular', 'trial', 'monthly', 'lifetime'].includes(body.status) ? body.status : 'regular';
      if (!email || !email.includes('@')) return res.status(200).json({ ok: false, msg: 'Email tidak valid.' });
      const dup = await db.query('select email from clients where email = $1', [email]);
      if (dup.rows && dup.rows.length) return res.status(200).json({ ok: false, msg: 'Email ini sudah terdaftar.' });
      const qReg = (body.quota !== '' && body.quota != null) ? Number(body.quota) : null;
      // Registrasi regular dengan kuota gratis 5-10 dicatat sebagai trial (tanpa harga, tidak masuk cashflow)
      const qEff = qReg == null ? 5 : qReg;
      const katReg = (status === 'regular' && qEff >= 5 && qEff <= 10) ? 'daftar_trial' : 'daftar_' + status;
      const audOk = await auditAppend({ admin_id: adminNameOf(req), kategori: katReg, email, quota_val: qReg, harga_rp: await priceFor(katReg, qReg), metode: txtOf(body.metode, 40), catatan: txtOf(body.catatan, 200) });
      if (!audOk) return res.status(200).json({ ok: false, msg: 'Catatan audit gagal disimpan. Pendaftaran dibatalkan, coba lagi.' });
      await db.query('insert into clients (email, status, expires_at) values ($1, $2, $3)', [email, status, expiryFor(status)]);
      if (status === 'regular' || status === 'trial') {
        const qVal = (body.quota !== '' && body.quota != null) ? Number(body.quota) : 5;
        await setQuotaCfg(email, Number.isFinite(qVal) && qVal >= 0 ? qVal : 5, Date.now());
      } else {
        await delQuotaCfg(email);
      }
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      const id = String((req.query && req.query.id) || '').trim().toLowerCase();
      if (!id) return res.status(200).json({ ok: false, msg: 'ID tidak ada.' });
      const audOk = await auditAppend({ admin_id: adminNameOf(req), kategori: 'hapus_klien', email: id, catatan: txtOf(req.query && req.query.catatan, 200) });
      if (!audOk) return res.status(200).json({ ok: false, msg: 'Catatan audit gagal disimpan. Hapus dibatalkan, coba lagi.' });
      await db.query('delete from clients where email = $1', [id]);
      await delQuotaCfg(id);
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  } catch (err) {
    console.error('clients error:', err);
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
  }
}


return __exp;
})();
__m['api/settings.js'] = (() => {
const __exp = {};
// api/settings.js — harga akses & pop up pengumuman. Penyimpanan: Upstash (KV_REST_API_*).
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const adminKey = () => (process.env.ADMIN_CODE || '').trim();
const isAdmin = (req) => {
  const k = String((req.headers && (req.headers['x-admin-code'] || req.headers['X-Admin-Code'])) || '').trim();
  return !!adminKey() && k === adminKey();
};
const DEF_PRICING = { topupStep: 50, crypto: { topup50: '', monthly: '', lifetime: '' }, bank: { topup50: '', monthly: '', lifetime: '' } };

async function kvCmd(arr) {
  const r = await fetch(KV_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KV_TOK, 'Content-Type': 'application/json' },
    body: JSON.stringify(arr),
    signal: AbortSignal.timeout(5000),
  });
  const j = await r.json();
  return j.result;
}
async function getJSON(key, def) {
  try { const v = await kvCmd(['GET', key]); return v ? JSON.parse(v) : def; } catch (e) { return def; }
}
async function setJSON(key, val) { await kvCmd(['SET', key, JSON.stringify(val)]); }
const clean = (v, max = 40) => String(v == null ? '' : v).trim().slice(0, max);

__exp.default = async function handler(req, res) {
  try {
    if (req.method === 'GET') {
      const pricing = await getJSON('settings:pricing', DEF_PRICING);
      const popups = await getJSON('settings:popups', []);
      const admin = isAdmin(req);
      return res.status(200).json({ ok: true, pricing, popups: admin ? popups : popups.filter((p) => p.active) });
    }
    if (!isAdmin(req)) return res.status(401).json({ ok: false, msg: 'Akses admin ditolak.' });
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});

    if (req.method === 'POST' && body.type === 'pricing') {
      const p = body.pricing || {};
      const rawStep = Number(p.topupStep);
      const topupStep = (Number.isFinite(rawStep) && rawStep >= 1) ? Math.round(rawStep) : 50;
      const pricing = {
        topupStep,
        crypto: { topup50: clean(p.crypto && p.crypto.topup50), monthly: clean(p.crypto && p.crypto.monthly), lifetime: clean(p.crypto && p.crypto.lifetime) },
        bank: { topup50: clean(p.bank && p.bank.topup50), monthly: clean(p.bank && p.bank.monthly), lifetime: clean(p.bank && p.bank.lifetime) },
      };
      await setJSON('settings:pricing', pricing);
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'POST' && body.type === 'popup') {
      const text_id = clean(body.text_id, 500);
      if (!text_id) return res.status(200).json({ ok: false, msg: 'Isi pesan (Bahasa Indonesia) wajib diisi.' });
      const list = await getJSON('settings:popups', []);
      list.unshift({
        id: Date.now().toString(36),
        jenis: ['Info', 'Iklan', 'Penting'].includes(body.jenis) ? body.jenis : 'Info',
        text_id,
        text_en: clean(body.text_en, 500) || text_id,
        active: true,
        created: Date.now(),
      });
      await setJSON('settings:popups', list.slice(0, 20));
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      const id = req.query && req.query.id;
      const list = await getJSON('settings:popups', []);
      await setJSON('settings:popups', list.filter((p) => p.id !== id));
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
  }
}


return __exp;
})();

// ── Endpoint tambahan: notices, monitor/bot-signals (stub aman), push (nonaktif) ──
const __xKV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const __xKV_TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
function __xAdmin(req) {
  const k = String((req.headers && (req.headers['x-admin-code'] || req.headers['X-Admin-Code'])) || '').trim();
  return !!((process.env.ADMIN_CODE || '').trim()) && k === (process.env.ADMIN_CODE || '').trim();
}
async function __xKv(arr) {
  const r = await fetch(__xKV_URL, { method: 'POST', headers: { Authorization: 'Bearer ' + __xKV_TOK, 'Content-Type': 'application/json' }, body: JSON.stringify(arr), signal: AbortSignal.timeout(5000) });
  const j = await r.json();
  return j.result;
}
async function __xGetNotices() {
  try { const v = await __xKv(['GET', 'notices:list']); return v ? JSON.parse(v) : []; } catch (e) { return []; }
}
async function __xSetNotices(list) { await __xKv(['SET', 'notices:list', JSON.stringify(list)]); }
async function __xNoticesHandler(req, res) {
  try {
    if (req.method === 'GET') return res.status(200).json(await __xGetNotices());
    if (!__xAdmin(req)) return res.status(401).json({ ok: false, msg: 'Akses admin ditolak.' });
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
      const title = String(b.title || '').trim().slice(0, 120);
      const body = String(b.body || '').trim().slice(0, 1000);
      if (!title || !body) return res.status(200).json({ ok: false, msg: 'Judul dan isi wajib diisi.' });
      const list = await __xGetNotices();
      list.unshift({ id: Date.now(), title, body, created_at: new Date().toISOString() });
      await __xSetNotices(list.slice(0, 50));
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      const id = Number(req.query && req.query.id);
      const list = await __xGetNotices();
      await __xSetNotices(list.filter((n) => Number(n.id) !== id));
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  } catch (err) {
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
  }
}
// Monitor & riwayat bot: sementara kosong (belum ada penyimpanan sinyal server). Mencegah error di dashboard.
async function __xMonitorHandler(req, res) {
  if (req.method === 'GET') return res.status(200).json({ ok: true, monitors: [] });
  return res.status(200).json({ ok: true });
}
async function __xBotSignalsHandler(req, res) {
  return res.status(200).json({ ok: true, signals: [] });
}
// Push notifikasi: belum diaktifkan. Balas jelas agar UI tidak error.
async function __xPushDisabled(req, res) {
  return res.status(200).json({ ok: false, msg: 'Notifikasi push belum diaktifkan di server.' });
}


// Handler Create My Indicator (Chart-Z AI Agent + Pine Script Converter)
async function __xChartIndicatorAiHandler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const emailRaw = String(body.email || body.value || '').trim();
    const adminCode = (process.env.ADMIN_CODE || '').trim();
    let isAdmin = !!(adminCode && emailRaw === adminCode);
    if (!isAdmin) {
      const { getClient } = __m['lib/access.js'];
      const { trialDay: calcTrialDay } = __m['lib/quota.js'];
      const client = emailRaw ? await getClient(emailRaw.toLowerCase()) : null;
      if (!client) return res.status(403).json({ ok: false, msg: 'Akses ditolak. Silakan login terlebih dahulu.' });
      if (new Date(client.expires_at) < new Date()) return res.status(403).json({ ok: false, msg: 'Masa aktif akses sudah berakhir.' });
      if (client.status === 'trial' && calcTrialDay(client.expires_at) > 10) {
        return res.status(403).json({ ok: false, trialExpired: true, msg: 'Masa trial 10 hari untuk Create My Indicator sudah habis. Silakan upgrade ke VIP.' });
      }
    }

    const mode = String(body.mode || 'generate').trim();
    const promptText = String(body.prompt || '').trim();
    const pineInput = String(body.pineCode || '').trim();
    const revision = String(body.revision || '').trim();
    const prevSpec = body.prevSpec || null;
    const image = body.image && typeof body.image === 'string' && body.image.startsWith('data:image/') ? body.image : null;

    if (mode === 'convert_pine' && !pineInput) {
      return res.status(400).json({ ok: false, msg: 'Kode Pine Script belum diisi.' });
    }
    if (mode !== 'convert_pine' && !promptText && !image && !revision) {
      return res.status(400).json({ ok: false, msg: 'Isi deskripsi indikator atau upload gambar contoh terlebih dahulu.' });
    }

    const IND_SYS_PROMPT = [
      'Kamu adalah AI Indicator Architect untuk Chart-Z (platform trading web berbasis HTML5 Canvas).',
      'Tugasmu mengubah permintaan user, gambar screenshot TradingView, atau kode Pine Script TradingView menjadi JSON spec indikator yang bisa langsung dirender di Chart-Z.',
      'Output WAJIB HANYA JSON valid dengan format:',
      '{',
      '  "name": "Nama Indikator Singkat",',
      '  "summary": "Penjelasan singkat cara kerja indikator (Bahasa Indonesia)",',
      '  "pineCode": "//@version=5\nindicator(\"Nama\", overlay=true)\n...",',
      '  "spec": {',
      '    "pane": "overlay" atau "sub",',
      '    "lines": [',
      '      { "id": "l1", "label": "EMA 20", "type": "EMA|SMA|WMA|VWAP|BB_UPPER|BB_LOWER|BB_BASIS|DONCHIAN_HI|DONCHIAN_LO|RSI|STOCH_K|STOCH_D|MACD_LINE|MACD_SIG|MOM|ATR", "period": 20, "mult": 2, "source": "close", "color": "#38bdf8", "width": 1.8, "style": "solid|dashed|dotted" }',
      '    ],',
      '    "bands": [70, 30],',
      '    "signals": [',
      '      { "label": "BUY", "shape": "up", "color": "#10b981", "cond": "CROSS_OVER|CROSS_UNDER|ABOVE|BELOW", "a": "l1", "b": "l2" }',
      '    ],',
      '    "modules": ["SUPPLY_DEMAND", "MARKET_STRUCTURE", "FVG", "LIQUIDITY", "SWING_SR"],',
      '    "zones": { "enabled": true, "type": "SUPPLY_DEMAND|OB|FVG|SWING_SR|SMC", "lookback": 80 },',
      '    "structure": { "enabled": true, "bos": true, "choch": true }',
      '  }',
      '}',
      'Aturan penting:',
      '- Jika user meminta indikator berbasis ZONA / KOTAK / STRUKTUR (Supply & Demand, Order Block, FVG, SMC, Market Structure / BOS / CHoCH, Liquidity / IDM, Support & Resistance), WAJIB set "pane": "overlay", isi "modules" sesuai kebutuhan (misal ["SUPPLY_DEMAND", "MARKET_STRUCTURE"]), dan set "zones": { "enabled": true, "type": "SUPPLY_DEMAND", "lookback": 80 }. JANGAN mengganti zona Supply/Demand dengan garis EMA/Donchian! Kosongkan "lines": [] kecuali user memang meminta tambahan garis MA/EMA.',
      '- Jika indikator berupa garis di atas harga (MA, EMA, Bollinger, Donchian, Supertrend-like), set "pane": "overlay" dan isi "lines".',
      '- Jika indikator berupa osilator terpisah (RSI, Stochastic, MACD, Momentum, ATR), set "pane": "sub" dan sertakan "bands" bila perlu (misal [70, 30] untuk RSI, [80, 20] untuk Stoch, [0] untuk MACD).',
      '- Jika user meminta revisi ("revision"), perbaiki "prevSpec" sesuai catatan user.',
      '- Untuk "convert_pine", baca logika Pine Script TradingView lalu terjemahkan seakurat mungkin ke kombinasi "modules", "zones", "structure", "lines", "bands", dan "signals" di atas.'
    ].join('\n');

    const baseKey = (process.env.AI_API_KEY || process.env.OPENAI_API_KEY || '').trim();
    const baseUrl = (process.env.AI_BASE_URL || 'https://api.gutsverse.com/v1').replace(/\/+$/, '');
    // kunci model (lokal: modul ini terpisah dari api/generate.js di dalam bundle)
    const model = (String(process.env.MODEL_LOCK || 'on').trim().toLowerCase() !== 'off' || !String(process.env.AI_MODEL || '').trim())
      ? 'gpt-6.2-sol' : String(process.env.AI_MODEL).trim();

    let aiResult = null;
    if (baseKey) {
      const userParts = [];
      let textBlock = mode === 'convert_pine'
        ? `Konversi Pine Script TradingView berikut ke format Chart-Z:\n\n${pineInput.slice(0, 8000)}`
        : `Permintaan Indikator: ${promptText || 'Analisa gambar indikator TradingView ini dan buatkan tiruannya untuk Chart-Z.'}`;
      if (revision) textBlock += `\n\nPermintaan Penyesuaian / Revisi User: ${revision}`;
      if (prevSpec) textBlock += `\n\nSpec Sebelumnya: ${JSON.stringify(prevSpec)}`;
      userParts.push({ type: 'text', text: textBlock });
      if (image) userParts.push({ type: 'image_url', image_url: { url: image } });

      try {
        const resp = await fetch(baseUrl + '/chat/completions', {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'authorization': 'Bearer ' + baseKey },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: 2200,
            messages: [
              { role: 'system', content: IND_SYS_PROMPT },
              { role: 'user', content: image ? userParts : textBlock }
            ]
          })
        });
        if (resp.ok) {
          const data = await resp.json();
          const rawTxt = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content || '';
          const m = rawTxt.match(/\{[\s\S]*\}/);
          if (m) aiResult = JSON.parse(m[0]);
        }
      } catch (e) {}
    }

    const reqSrc = (promptText + ' ' + pineInput + ' ' + revision).toLowerCase();
    const wantsSnd = /supply|demand|s&d|\bsnd\b|order\s*block|\bob\b/.test(reqSrc);
    const wantsStruct = /market\s*struct|struktur|\bsmc\b|\bbos\b|\bchoch\b/.test(reqSrc);
    const wantsFvg = /\bfvg\b|fair\s*value|imbalance/.test(reqSrc);
    const wantsLiq = /liquid|bsl|ssl|\bidm\b|sweep/.test(reqSrc);
    const wantsSr = /support|resistance|\bsnr\b|s\/r/.test(reqSrc);
    const wantsZoneAny = wantsSnd || wantsStruct || wantsFvg || wantsLiq || wantsSr;

    // Pastikan jika user meminta zona/struktur, AI spec benar-benar mengaktifkan modules & zones (bukan cuma garis)
    if (aiResult && aiResult.spec && wantsZoneAny) {
      const sp = aiResult.spec;
      sp.pane = 'overlay';
      const mods = Array.isArray(sp.modules) ? [...sp.modules] : [];
      if (wantsSnd && !mods.includes('SUPPLY_DEMAND')) mods.push('SUPPLY_DEMAND');
      if (wantsStruct && !mods.includes('MARKET_STRUCTURE')) mods.push('MARKET_STRUCTURE');
      if (wantsFvg && !mods.includes('FVG')) mods.push('FVG');
      if (wantsLiq && !mods.includes('LIQUIDITY')) mods.push('LIQUIDITY');
      if (wantsSr && !mods.includes('SWING_SR')) mods.push('SWING_SR');
      sp.modules = mods;
      sp.zones = Object.assign({ enabled: true, type: wantsSnd ? 'SUPPLY_DEMAND' : wantsFvg ? 'FVG' : wantsSr ? 'SWING_SR' : 'SMC', lookback: 80 }, sp.zones || {}, { enabled: true });
      if (wantsStruct) sp.structure = Object.assign({ enabled: true, bos: true, choch: true }, sp.structure || {}, { enabled: true });
      if (!/(ema|sma|ma\b|bollinger|bb\b|vwap)/i.test(reqSrc)) sp.lines = [];
    }

    // Fallback deterministik jika API AI sedang timeout/error
    if (!aiResult || !aiResult.spec) {
      const src = reqSrc;
      const isRsi = src.includes('rsi');
      const isStoch = src.includes('stoch');
      const isMacd = src.includes('macd');
      const isBb = src.includes('bollinger') || src.includes('bb');
      if (isRsi) {
        aiResult = {
          name: 'Custom RSI Signal',
          summary: 'Osilator RSI (14) dengan batas Overbought 70 dan Oversold 30.',
          pineCode: '//@version=5\nindicator("Custom RSI Signal", overlay=false)\nr = ta.rsi(close, 14)\nplot(r, "RSI", color=color.purple)\nhline(70, "OB", color=color.red)\nhline(30, "OS", color=color.green)',
          spec: { pane: 'sub', lines: [{ id: 'r1', label: 'RSI(14)', type: 'RSI', period: 14, color: '#c084fc', width: 1.8, style: 'solid' }], bands: [70, 30], signals: [] }
        };
      } else if (isStoch) {
        aiResult = {
          name: 'Custom Stochastic',
          summary: 'Stochastic (14, 3, 3) dengan garis %K dan %D.',
          pineCode: '//@version=5\nindicator("Custom Stochastic", overlay=false)\nk = ta.sma(ta.stoch(close, high, low, 14), 3)\nd = ta.sma(k, 3)\nplot(k, "%K", color=color.aqua)\nplot(d, "%D", color=color.orange)',
          spec: { pane: 'sub', lines: [{ id: 'k1', label: '%K', type: 'STOCH_K', period: 14, color: '#38bdf8', width: 1.6, style: 'solid' }, { id: 'd1', label: '%D', type: 'STOCH_D', period: 14, color: '#f97316', width: 1.5, style: 'solid' }], bands: [80, 20], signals: [{ label: 'BUY', shape: 'up', color: '#10b981', cond: 'CROSS_OVER', a: 'k1', b: 'd1' }, { label: 'SELL', shape: 'down', color: '#ef4444', cond: 'CROSS_UNDER', a: 'k1', b: 'd1' }] }
        };
      } else if (isMacd) {
        aiResult = {
          name: 'Custom MACD',
          summary: 'MACD (12, 26, 9) dengan sinyal crossover.',
          pineCode: '//@version=5\nindicator("Custom MACD", overlay=false)\n[m, s, h] = ta.macd(close, 12, 26, 9)\nplot(m, "MACD", color=color.aqua)\nplot(s, "Signal", color=color.orange)',
          spec: { pane: 'sub', lines: [{ id: 'm1', label: 'MACD', type: 'MACD_LINE', period: 12, color: '#38bdf8', width: 1.6, style: 'solid' }, { id: 's1', label: 'Signal', type: 'MACD_SIG', period: 26, color: '#f59e0b', width: 1.5, style: 'solid' }], bands: [0], signals: [] }
        };
      } else if (isBb) {
        aiResult = {
          name: 'Custom Bollinger Bands',
          summary: 'Bollinger Bands (20, 2) overlay pada chart.',
          pineCode: '//@version=5\nindicator("Custom BB", overlay=true)\n[m, u, l] = ta.bb(close, 20, 2)\nplot(u, "Upper", color=color.aqua)\nplot(m, "Basis", color=color.yellow)\nplot(l, "Lower", color=color.aqua)',
          spec: { pane: 'overlay', lines: [{ id: 'u1', label: 'BB Upper', type: 'BB_UPPER', period: 20, mult: 2, color: '#38bdf8', width: 1.4, style: 'solid' }, { id: 'b1', label: 'BB Basis', type: 'BB_BASIS', period: 20, mult: 2, color: '#fbbf24', width: 1.2, style: 'dashed' }, { id: 'l1', label: 'BB Lower', type: 'BB_LOWER', period: 20, mult: 2, color: '#38bdf8', width: 1.4, style: 'solid' }], signals: [] }
        };
      } else if (wantsZoneAny) {
        const mods = [];
        if (wantsSnd) mods.push('SUPPLY_DEMAND');
        if (wantsStruct) mods.push('MARKET_STRUCTURE');
        if (wantsFvg) mods.push('FVG');
        if (wantsLiq) mods.push('LIQUIDITY');
        if (wantsSr) mods.push('SWING_SR');
        if (!mods.length) mods.push('SUPPLY_DEMAND');
        const label = [wantsSnd ? 'Supply Demand' : '', wantsStruct ? 'Market Structure' : '', wantsFvg ? 'FVG' : '', wantsLiq ? 'Liquidity' : '', wantsSr ? 'S/R' : ''].filter(Boolean).join(' & ') || 'Supply Demand';
        aiResult = {
          name: label,
          summary: `Zona ${label} otomatis berupa kotak area Supply/Demand dan struktur BOS/CHoCH pada chart.`,
          pineCode: `//@version=5\nindicator("${label}", overlay=true)\n// Zona kotak Supply/Demand & Market Structure otomatis`,
          spec: {
            pane: 'overlay',
            modules: mods,
            zones: { enabled: true, type: wantsSnd ? 'SUPPLY_DEMAND' : wantsFvg ? 'FVG' : wantsSr ? 'SWING_SR' : 'SMC', lookback: 80 },
            structure: { enabled: wantsStruct, bos: true, choch: true },
            lines: [],
            signals: []
          }
        };
      } else {
        const nums = [...src.matchAll(/(?:ema|sma|ma)\s*(\d{1,3})/g)].map(m => Number(m[1])).filter(n => n >= 2 && n <= 500);
        const p1 = nums[0] || 20;
        const p2 = nums[1] || 50;
        const maType = src.includes('sma') && !src.includes('ema') ? 'SMA' : 'EMA';
        aiResult = {
          name: `${maType} ${p1}/${p2} Cross`,
          summary: `Indikator ${maType} ${p1} & ${maType} ${p2} dengan sinyal panah BUY/SELL saat crossover.`,
          pineCode: `//@version=5\nindicator("${maType} ${p1}/${p2} Cross", overlay=true)\nm1 = ta.${maType.toLowerCase()}(close, ${p1})\nm2 = ta.${maType.toLowerCase()}(close, ${p2})\nplot(m1, "${maType} ${p1}", color=color.aqua)\nplot(m2, "${maType} ${p2}", color=color.orange)\nplotshape(ta.crossover(m1, m2), "BUY", shape.labelup, location.belowbar, color.green, text="BUY")\nplotshape(ta.crossunder(m1, m2), "SELL", shape.labeldown, location.abovebar, color.red, text="SELL")`,
          spec: {
            pane: 'overlay',
            lines: [
              { id: 'l1', label: `${maType} ${p1}`, type: maType, period: p1, color: '#38bdf8', width: 1.8, style: 'solid' },
              { id: 'l2', label: `${maType} ${p2}`, type: maType, period: p2, color: '#f59e0b', width: 1.8, style: 'solid' }
            ],
            signals: [
              { label: 'BUY', shape: 'up', color: '#10b981', cond: 'CROSS_OVER', a: 'l1', b: 'l2' },
              { label: 'SELL', shape: 'down', color: '#ef4444', cond: 'CROSS_UNDER', a: 'l1', b: 'l2' }
            ]
          }
        };
      }
    }

    return res.status(200).json({ ok: true, data: aiResult });
  } catch (err) {
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
  }
}


// ── LIVE USER ACTIVITY LOG (Signal Z & Vision Z) ──
const __ACT_KV_KEY = 'alu_user_activity_v1';
let __memActivityLog = [];

function maskActivityEmail(email) {
  const s = String(email || '').trim().toLowerCase();
  const at = s.indexOf('@');
  if (at <= 1) return s ? (s[0] + '***') : 'user***';
  const local = s.slice(0, at);
  const dom = s.slice(at);
  const vis = local.length <= 2 ? local[0] : local.slice(0, 2);
  return vis + '***' + dom;
}

async function readActivityLog() {
  try {
    const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
    const kvTok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
    if (kvUrl && kvTok) {
      const r = await fetch(kvUrl.replace(/\/+$/, ''), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + kvTok, 'Content-Type': 'application/json' },
        body: JSON.stringify(['GET', __ACT_KV_KEY]),
        signal: AbortSignal.timeout(4000),
      });
      const j = await r.json();
      if (j && j.result) {
        const arr = JSON.parse(j.result);
        if (Array.isArray(arr)) { __memActivityLog = arr; return arr; }
      }
    }
  } catch {}
  return Array.isArray(__memActivityLog) ? __memActivityLog : [];
}

async function writeActivityLog(arr) {
  const trimmed = (Array.isArray(arr) ? arr : []).slice(0, 40);
  __memActivityLog = trimmed;
  try {
    const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
    const kvTok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
    if (kvUrl && kvTok) {
      await fetch(kvUrl.replace(/\/+$/, ''), {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + kvTok, 'Content-Type': 'application/json' },
        body: JSON.stringify(['SET', __ACT_KV_KEY, JSON.stringify(trimmed), 'EX', String(86400 * 7)]),
        signal: AbortSignal.timeout(4000),
      });
    }
  } catch {}
}

async function recordUserActivity(email, sigObj, sourceLabel = 'Signal Z') {
  try {
    if (!sigObj || (sigObj.signal !== 'BUY' && sigObj.signal !== 'SELL')) return;
    const entry = Number(sigObj.entry);
    const sl = Number(sigObj.sl);
    if (!Number.isFinite(entry) || !Number.isFinite(sl) || entry <= 0 || sl <= 0) return;
    const cleanEmail = String(email || 'user').trim().toLowerCase();
    const sym = String(sigObj.symbol || sigObj.pair || sigObj.key || 'XAUUSD').toUpperCase();
    const style = String(sigObj.style || 'Intraday');
    const list = await readActivityLog();
    const now = Date.now();
    const dup = list.find(x => x && x.email === cleanEmail && x.symbol === sym && x.style === style && x.signal === sigObj.signal && Number(x.entry) === entry && (now - Number(x.createdAt || 0)) < 15000);
    if (dup) return;
    const item = {
      id: now + '_' + Math.random().toString(36).slice(2, 7),
      email: cleanEmail,
      symbol: sym,
      dec: Number.isInteger(sigObj.dec) ? sigObj.dec : (sym === 'XAUUSD' || sym === 'BTCUSD' ? 2 : 5),
      style,
      source: sourceLabel,
      signal: sigObj.signal,
      orderType: String(sigObj.orderType || sigObj.mode || 'LIMIT').toUpperCase(),
      entry,
      sl,
      tp1: Number(sigObj.tp1 || 0),
      tp2: Number(sigObj.tp2 || 0),
      tp3: Number(sigObj.tp3 || 0),
      hits: { tp1: false, tp2: false, tp3: false, sl: false },
      status: 'RUNNING',
      createdAt: now,
      updatedAt: now,
    };
    await writeActivityLog([item, ...list].slice(0, 40));
  } catch {}
}

const __PRES_KEY = 'alu_presence_v1';
const __PRES_WIN_MS = 150000;
const __presMem = new Map();
async function presenceCmd(arr) {
  const kvUrl = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
  const kvTok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!kvUrl || !kvTok) return undefined;
  const r = await fetch(kvUrl.replace(/\/+$/, ''), {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + kvTok, 'Content-Type': 'application/json' },
    body: JSON.stringify(arr),
    signal: AbortSignal.timeout(3000),
  });
  const j = await r.json();
  return j.result;
}
async function presenceTouch(email) {
  const now = Date.now();
  const em = String(email || '').trim().toLowerCase().slice(0, 120);
  if (!em || em.indexOf('@') < 0) return;
  try {
    const r = await presenceCmd(['ZADD', __PRES_KEY, now, em]);
    if (r === undefined) { __presMem.set(em, now); return; }
    await presenceCmd(['ZREMRANGEBYSCORE', __PRES_KEY, '-inf', now - __PRES_WIN_MS]);
  } catch (_) { __presMem.set(em, now); }
}
async function presenceCount() {
  const now = Date.now();
  try {
    const n = await presenceCmd(['ZCOUNT', __PRES_KEY, now - __PRES_WIN_MS, '+inf']);
    if (n !== undefined && n !== null) return Number(n) || 0;
  } catch (_) {}
  for (const [k, t] of __presMem) if (now - t > __PRES_WIN_MS) __presMem.delete(k);
  return __presMem.size;
}
async function __xPresenceHandler(req, res) {
  try {
    if (req.method === 'POST') await presenceTouch((req.body || {}).email);
    return res.status(200).json({ ok: true, online: await presenceCount() });
  } catch (e) {
    return res.status(200).json({ ok: false, online: 0 });
  }
}
async function __xUserActivityHandler(req, res) {
  try {
    const adminCode = (process.env.ADMIN_CODE || '').trim();
    const hdrCode = String((req.headers && (req.headers['x-admin-code'] || req.headers['X-Admin-Code'])) || '').trim();
    const isAdminReq = !!adminCode && hdrCode === adminCode;

    if (req.method === 'POST') {
      const body = req.body || {};
      const updates = Array.isArray(body.updates) ? body.updates : [];
      if (!updates.length) return res.status(200).json({ ok: true, updated: 0 });
      const list = await readActivityLog();
      let changed = 0;
      const byId = new Map(updates.filter(u => u && u.id).map(u => [String(u.id), u]));
      const next = list.map(it => {
        const u = byId.get(String(it.id));
        if (!u) return it;
        const h = it.hits || { tp1: false, tp2: false, tp3: false, sl: false };
        const nh = u.hits || {};
        const merged = {
          tp1: !!(h.tp1 || nh.tp1),
          tp2: !!(h.tp2 || nh.tp2),
          tp3: !!(h.tp3 || nh.tp3),
          sl: !!(h.sl || nh.sl),
        };
        const st = merged.tp3 ? 'TP3 HIT' : merged.tp2 ? 'TP2 HIT' : merged.tp1 ? 'TP1 HIT' : (merged.sl ? 'SL HIT' : 'RUNNING');
        if (st !== it.status || merged.tp1 !== h.tp1 || merged.tp2 !== h.tp2 || merged.tp3 !== h.tp3 || merged.sl !== h.sl) {
          changed++;
          return { ...it, hits: merged, status: st, updatedAt: Date.now() };
        }
        return it;
      });
      if (changed > 0) await writeActivityLog(next);
      return res.status(200).json({ ok: true, updated: changed });
    }

    const list = await readActivityLog();
    // Per hari: default = hari ini (zona waktu user, default WIB). ?date=YYYY-MM-DD&tz=menit untuk hari lain.
    const q = req.query || {};
    const tzRaw = Number(q.tz);
    const tzMin = Number.isFinite(tzRaw) ? Math.max(-720, Math.min(840, tzRaw)) : 420;
    const dm = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(q.date || ''));
    const dayStart = dm
      ? Date.UTC(+dm[1], +dm[2] - 1, +dm[3]) - tzMin * 60000
      : Math.floor((Date.now() + tzMin * 60000) / 86400000) * 86400000 - tzMin * 60000;
    const dayEnd = dayStart + 86400000;
    const dayList = list.filter(it => { const t = Number(it && it.createdAt); return t >= dayStart && t < dayEnd; });
    const items = dayList.map(it => ({
      ...it,
      email: isAdminReq ? it.email : maskActivityEmail(it.email),
    }));
    const online = await presenceCount();
    return res.status(200).json({ ok: true, items, isAdmin: isAdminReq, online, dayStart, dayEnd, total: list.length });
  } catch (e) {
    return res.status(200).json({ ok: false, items: [], reason: String((e && e.message) || e) });
  }
}


const TRADER_CHAT_KEY = 'alu_trader_chat_v1';
const TRADER_CHAT_MAX = 350;
let __traderChatMem = [];

async function readTraderChat(strict = false) {
  try {
    const raw = await __xKv(['GET', TRADER_CHAT_KEY]);
    if (raw === undefined) throw new Error('KV gagal dibaca');
    if (raw) {
      const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (Array.isArray(arr)) { __traderChatMem = arr; return arr; }
    }
  } catch (e) {
    // Saat menulis: jangan menimpa riwayat dengan data kosong kalau KV sedang error.
    if (strict && __xKV_URL) throw e;
  }
  return Array.isArray(__traderChatMem) ? __traderChatMem : [];
}

// Kunci singkat supaya dua pesan bersamaan tidak saling menimpa.
async function withTraderChatLock(fn) {
  const key = TRADER_CHAT_KEY + ':lock';
  let locked = false;
  for (let i = 0; i < 20 && !locked; i++) {
    try { locked = (await __xKv(['SET', key, '1', 'NX', 'PX', 4000])) === 'OK'; } catch { break; }
    if (!locked) await new Promise(r => setTimeout(r, 120));
  }
  try { return await fn(); }
  finally { if (locked) { try { await __xKv(['DEL', key]); } catch {} } }
}

async function writeTraderChat(arr) {
  let clean = Array.isArray(arr) ? arr.slice(-TRADER_CHAT_MAX) : [];
  // Jaga ukuran total di KV agar tidak melebihi ~900KB bila banyak gambar/dokumen
  while (clean.length > 20 && JSON.stringify(clean).length > 850000) {
    clean = clean.slice(1);
  }
  __traderChatMem = clean;
  if (!__xKV_URL) return;
  const saved = await __xKv(['SET', TRADER_CHAT_KEY, JSON.stringify(clean), 'EX', 1209600]);
  if (saved !== 'OK') throw new Error('Pesan belum tersimpan, coba lagi.');
}

function fmtWibShort(ts) {
  const d = new Date((ts || Date.now()) + 7 * 3600000);
  return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0');
}

function defaultNickFromEmail(em) {
  const local = String(em || 'trader').split('@')[0] || 'trader';
  if (local.length <= 3) return local + '*';
  return local.slice(0, 3) + '***' + (local.length > 6 ? local.slice(-1) : '');
}

function mapChatOut(m, reqEmail, isAdminReq) {
  return {
    id: m.id,
    name: m.name,
    avatar: m.avatar || '🐂',
    country: m.country || '🇮🇩',
    isAdmin: !!m.isAdmin,
    msgType: m.msgType || 'text',
    text: m.text || '',
    sticker: m.sticker || null,
    media: m.media || null,
    replyTo: m.replyTo || null,
    ts: m.ts,
    wib: m.wib || fmtWibShort(m.ts),
    mine: !!reqEmail && m.email === reqEmail,
    ...(reqEmail && m.email === reqEmail && m.cid ? { cid: m.cid } : {}),
    ...(isAdminReq ? { email: m.email } : {})
  };
}

async function __xTraderChatHandler(req, res) {
  try {
    const isAdminReq = __xAdmin(req);
    const reqEmail = String((req.query && req.query.email) || (req.body && req.body.email) || '').trim().toLowerCase();

    if (req.method === 'POST') {
      const b = (req.body && typeof req.body === 'object') ? req.body : {};
      const email = String(b.email || '').trim().toLowerCase();
      const text = String(b.text || '').replace(/\r/g, '').trim().slice(0, 600);
      const customNick = String(b.name || b.nick || '').replace(/[<>\r\n]/g, '').trim().slice(0, 24);
      const avatar = String(b.avatar || '🐂').slice(0, 24000);
      const country = String(b.country || '🇮🇩').slice(0, 12);
      const msgType = ['text', 'sticker', 'image', 'file'].includes(b.msgType) ? b.msgType : 'text';

      let sticker = null;
      if (b.sticker && typeof b.sticker === 'object') {
        sticker = {
          icon: String(b.sticker.icon || '🚀').slice(0, 16),
          label: String(b.sticker.label || 'BULLISH').slice(0, 32),
          sub: String(b.sticker.sub || '').slice(0, 40),
          tone: String(b.sticker.tone || 'emerald').slice(0, 20),
        };
      }

      let media = null;
      if (b.media && typeof b.media === 'object' && typeof b.media.dataUrl === 'string' && b.media.dataUrl.startsWith('data:')) {
        if (b.media.dataUrl.length > 420000) {
          return res.status(400).json({ ok: false, error: 'Ukuran file/gambar terlalu besar (maks ~300 KB).' });
        }
        media = {
          kind: b.media.kind === 'image' ? 'image' : 'file',
          name: String(b.media.name || 'attachment').slice(0, 80),
          mime: String(b.media.mime || 'application/octet-stream').slice(0, 80),
          size: Number(b.media.size) || 0,
          dataUrl: b.media.dataUrl,
        };
      }

      if (!email || !email.includes('@')) return res.status(400).json({ ok: false, error: 'Email diperlukan untuk chat.' });
      if (!text && !sticker && !media) return res.status(400).json({ ok: false, error: 'Pesan tidak boleh kosong.' });

      const cid = String(b.cid || '').slice(0, 40);
      const result = await withTraderChatLock(async () => {
      const list = await readTraderChat(true);
      const dup = cid && list.find(x => x.cid === cid && x.email === email);
      if (dup) return { item: dup, next: list };
      const now = Date.now();
      const lastOwn = [...list].reverse().find(x => x.email === email);
      if (lastOwn && now - lastOwn.ts < 350) {
        return { tooFast: true };
      }
      const replyRaw = (b.replyTo && typeof b.replyTo === 'object') ? {
        id: String(b.replyTo.id || '').slice(0, 40),
        name: String(b.replyTo.name || 'Trader').slice(0, 28),
        text: String(b.replyTo.text || '').slice(0, 90),
      } : null;

      const item = {
        id: 'tc_' + now + '_' + Math.random().toString(36).slice(2, 7),
        email,
        name: customNick || defaultNickFromEmail(email),
        avatar,
        country,
        isAdmin: !!isAdminReq,
        msgType,
        text,
        sticker,
        media,
        replyTo: replyRaw && replyRaw.text ? replyRaw : null,
        ts: now,
        wib: fmtWibShort(now),
        cid,
      };
      const next = [...list, item].slice(-TRADER_CHAT_MAX);
      await writeTraderChat(next);
      return { item, next };
      });
      if (result.tooFast) return res.status(429).json({ ok: false, error: 'Tunggu sebentar sebelum mengirim pesan lagi.' });

      const out = mapChatOut(result.item, email, isAdminReq);
      if (b.lite) return res.status(200).json({ ok: true, item: out });
      return res.status(200).json({ ok: true, item: out, items: result.next.map(m => mapChatOut(m, email, isAdminReq)) });
    }

    if (req.method === 'DELETE') {
      const b = (req.body && typeof req.body === 'object') ? req.body : {};
      const msgId = String((req.query && req.query.id) || b.id || '').trim();
      if (!msgId) return res.status(400).json({ ok: false, error: 'ID pesan diperlukan.' });
      const deleted = await withTraderChatLock(async () => {
        const list = await readTraderChat(true);
        const next = list.filter(m => !(m.id === msgId && (isAdminReq || (reqEmail && m.email === reqEmail))));
        if (next.length !== list.length) await writeTraderChat(next);
        return list.length - next.length;
      });
      return res.status(200).json({ ok: true, deleted });
    }

    const after = Number((req.query && req.query.after) || 0);
    const list = await readTraderChat();
    const filtered = after > 0 ? list.filter(m => Number(m.ts) > after) : list;
    const uniqUsers = new Set(list.filter(m => Date.now() - m.ts < 3600000).map(m => m.email)).size;
    const items = filtered.map(m => mapChatOut(m, reqEmail, isAdminReq));
    return res.status(200).json({ ok: true, items, ids: list.map(m => m.id), activeTraders: Math.max(1, uniqUsers), isAdmin: isAdminReq });
  } catch (e) {
    return res.status(200).json({ ok: false, items: [], error: String((e && e.message) || e) });
  }
}




// ============================================================================
// ALU SIGNAL Z — TELEGRAM VIP AUTO-SIGNAL & 2-DAY/WEEKEND TRIAL PATCH
// Ganti blok "// ── TELEGRAM VIP CHANNEL / GROUP AUTO-SIGNAL & INVITE WORKFLOW ──"
// sampai sebelum "__m['src/index.js'] = (() => {" di worker_v6.js
// Pastikan juga:
// 1) Di dalam __m['api/generate.js'], tambahkan:
//    __exp.getWorkerFundamentalContext = getWorkerFundamentalContext;
// 2) Di ROUTES, tambahkan:
//    '/api/telegram/invite': __xTelegramInviteHandler,
//    '/api/telegram/webhook': __xTelegramWebhookHandler,
//    '/api/telegram/status': __xTelegramStatusHandler,
// ============================================================================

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
  // FIX: KV kosong/error -> SELALU cek SQL juga. Flag __tgKvBackend hanya hidup per-isolate, jadi isolate lain
  // bisa salah menyimpulkan "kosong" padahal data ada di SQL (penyebab user sah di-kick).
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
    if (!kvUrl || !kvTok) return null; // KV tidak terkonfigurasi: bukan 'lock dipegang'
    const r = await fetch(kvUrl, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + kvTok, 'Content-Type': 'application/json' },
      body: JSON.stringify(['SET', key, String(val), 'NX', 'EX', String(ttlSec)]),
      signal: AbortSignal.timeout(4000),
    });
    const j = await r.json();
    return !!(j && j.result === 'OK');
  } catch { return null; } // KV error/timeout: null (bukan false)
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
    const snapRaw = await fetchFallbackLiveSnapshot([symbol]);
    const snap = Array.isArray(snapRaw) ? snapRaw[0] : snapRaw;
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
async function __tgRecordClose(sig) {
  if (sig.reason === 'CANCEL') return;
  const key = `tg_closed_v2:${__tgUtcDate(sig.ts)}`;
  const arr = (await __tgKvGet(key)) || [];
  arr.push({ g: sig.group, style: sig.style, seq: sig.seq, pips: sig.pips, win: sig.pips > 0, reason: sig.reason });
  await __tgKvSet(key, arr, 604800);
}
function __tgReadyText(sig) {
  const dir = sig.signal === 'BUY' ? '🟢 BUY' : '🔴 SELL';
  return [
    `📢 <b>READY SIGNAL #${sig.seq}</b> · <b>${sig.symbol}</b> · ${dir}`,
    `${sig.style} · Sesi ${__TG_GROUP_LABEL[sig.group]}${sig.newsBadge ? ' · ' + sig.newsBadge : ''}`,
    `⏳ Bersiap, sinyal lengkap menyusul.`,
  ].join('\n');
}
function __tgSignalText(sig) {
  const dir = sig.signal === 'BUY' ? '🟢' : '🔴';
  const reason = String(sig.reason || '').replace(/[<>&]/g, '').slice(0, 260);
  return [
    `⚡ <b>SIGNAL #${sig.seq}</b> · ${dir} <b>${sig.symbol}</b> · <b>${sig.orderLabel}</b>`,
    ``,
    `🎯 Entry : <code>${__tgFmtPrice(sig.entry, sig.symbol)}</code>`,
    `🛑 SL    : <code>${__tgFmtPrice(sig.origSl, sig.symbol)}</code>`,
    `✅ TP 1  : <code>${__tgFmtPrice(sig.tp1, sig.symbol)}</code>`,
    `✅ TP 2  : <code>${__tgFmtPrice(sig.tp2, sig.symbol)}</code>`,
    `✅ TP 3  : <code>${__tgFmtPrice(sig.tp3, sig.symbol)}</code>`,
    reason ? `\n📝 <i>${reason}</i>` : '',
    `\n<i>Jaga MM</i>`,
  ].filter(Boolean).join('\n');
}
function __tgRecapText(date, arr) {
  const d = new Date(date + 'T00:00:00Z').getTime();
  const lines = [`📊 <b>REKAP HARIAN · XAUUSD</b>`, `🗓 ${__tgDateLabel(d)}`, ''];
  let T = { n: 0, w: 0, l: 0, p: 0 };
  for (const g of ['ASIA', 'LONDON', 'NY']) {
    const rows = arr.filter(r => r.g === g);
    const n = rows.length, w = rows.filter(r => r.win).length, l = n - w;
    const p = Math.round(rows.reduce((a, r) => a + r.pips, 0) * 10) / 10;
    T.n += n; T.w += w; T.l += l; T.p += p;
    lines.push(`<b>Sesi ${__TG_GROUP_LABEL[g]}</b>: setup ${n} · Win ${w}/${n} · Lose ${l} · ${__tgFmtPips(p)}`);
  }
  const wr = T.n ? Math.round((T.w / T.n) * 100) : 0;
  lines.push('', `<b>Total</b>: setup ${T.n} · Win ${T.w}/${T.n} · Lose ${T.l} · ${__tgFmtPips(Math.round(T.p * 10) / 10)}`);
  lines.push(`🎯 <b>Winrate: ${wr}%</b>`);
  if (!T.n) lines.push('Tidak ada setup yang tertutup hari ini.');
  return lines.join('\n');
}

async function __tgRunScheduled(env) {
  if (env && typeof env === 'object') {
    for (const k of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) {
      if (env[k] && !process.env[k]) process.env[k] = String(env[k]);
    }
  }
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) return;
  const nowMs = Date.now();

  // Lock lintas worker: utama, cadangan, cadangan2 punya cron sendiri, tapi hanya satu yang kirim
  // false = lock dipegang run lain (skip). null = KV gagal: tetap kirim, karena cron hanya di worker utama.
  const gotLock = await __tgKvSetNX('tg_run_lock_v1', `${process.env.CF_WORKER_NAME || 'worker'}:${nowMs}`, 600);
  if (gotLock === false) return;

  // 0. Auto-Kick member yang masa aktifnya habis (trial 2 hari Senin-Jumat, monthly 30 hari)
  try {
    let members = await __tgKvGet(__TG_MEMBERS_KEY);
    if (Array.isArray(members) && members.length) {
      const kept = [];
      let mChanged = false;
      for (const m of members) {
        if (!m || !m.tgUserId) continue;
        let effExp = m.tgExp; // trial: tetap dari saat join
        if (m.email && m.email !== 'admin') {
          try {
            const t = await __tgResolveTier(m.email);
            if (t) {
              const newExp = t.tier === 'trial' ? m.tgExp : t.exp;
              if (m.status !== t.tier || m.tgExp !== newExp) {
                m.status = t.tier;
                m.tgExp = newExp;
                mChanged = true;
              }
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
  } catch {}
  // 1. Proses setup aktif: READY -> SIGNAL -> ENTRY -> TP / SL / Trailing
  let list = await __tgKvGet(__TG_ACTIVE_KEY);
  if (!Array.isArray(list)) list = [];
  let changed = false;
  const priceCache = {};
  const send = (sig, text) => __tgApi(token, 'sendMessage', {
    chat_id: chatId, reply_to_message_id: sig.message_id || sig.ready_message_id, parse_mode: 'HTML', text,
  });

  const sessionOver = new Date(nowMs).getUTCHours() >= __TG_RECAP_HOUR_UTC;
  for (const sig of list) {
    if (!sig || !['READY', 'PENDING', 'RUNNING'].includes(sig.status)) continue;

    if (sessionOver && sig.status !== 'RUNNING') {
      sig.status = 'CLOSED'; sig.reason = 'CANCEL'; sig.pips = 0; sig.closedTs = nowMs; changed = true;
      await __tgApi(token, 'sendMessage', { chat_id: chatId, reply_to_message_id: sig.ready_message_id, parse_mode: 'HTML', text: `⌛ Signal #${sig.seq} dibatalkan, sesi NY sudah tutup.` });
      continue;
    }

    if (sig.status === 'READY') {
      if (nowMs - sig.readyTs < __TG_READY_DELAY_MS) continue;
      sig.status = sig.orderType === 'NOW' ? 'RUNNING' : 'PENDING';
      sig.signalTs = nowMs;
      changed = true;
      const sent = await __tgApi(token, 'sendMessage', {
        chat_id: chatId, reply_to_message_id: sig.ready_message_id, parse_mode: 'HTML', text: __tgSignalText(sig),
      });
      if (sent && sent.ok && sent.result) sig.message_id = sent.result.message_id;
      continue;
    }

    if (!priceCache[sig.symbol]) priceCache[sig.symbol] = await __tgFetchLivePrice(sig.symbol);
    const px = priceCache[sig.symbol];
    if (!px) continue;
    // v298: label jarak sinyal pending dihitung ulang dari harga live
    // tiap scan, bukan angka statis saat sinyal terbit.
    if (sig.status === 'PENDING') {
      sig.distPips = Math.round(Math.abs(px - sig.entry) / __autoPipSize(sig.symbol) * 10) / 10;
      if (sig.atrStruct > 0) sig.distAtr = Math.round(Math.abs(px - sig.entry) / sig.atrStruct * 100) / 100;
      changed = true;
    }
    const isBuy = sig.signal === 'BUY';

    if (sig.status === 'PENDING') {
      const broke = isBuy ? px <= sig.origSl : px >= sig.origSl;
      if (broke) {
        sig.status = 'CLOSED'; sig.reason = 'CANCEL'; sig.pips = 0; sig.closedTs = nowMs; changed = true;
        await send(sig, `⌛ Signal #${sig.seq} dibatalkan, harga menembus SL sebelum entry.`);
        continue;
      }
      const tol = Math.abs(sig.entry - sig.origSl) * 0.15;
      const triggered = isBuy ? (px <= sig.entry + tol && px > sig.origSl) : (px >= sig.entry - tol && px < sig.origSl);
      if (triggered) {
        sig.status = 'RUNNING';
        changed = true;
        await send(sig, `✅ <b>ENTRY TRIGGERED</b> · Signal #${sig.seq} · <code>${__tgFmtPrice(px, sig.symbol)}</code>`);
      } else if (nowMs - sig.signalTs > __TG_PENDING_EXPIRE_MS) {
        sig.status = 'CLOSED'; sig.reason = 'CANCEL'; sig.pips = 0; sig.closedTs = nowMs; changed = true;
        await send(sig, `⌛ Signal #${sig.seq} dibatalkan, entry tidak tersentuh.`);
      }
      continue;
    }

    // RUNNING
    const stop = sig.sl;
    const hitStop = isBuy ? px <= stop : px >= stop;
    if (hitStop) {
      const label = sig.tpStage === 0 ? 'SL' : 'BE SL+';
      const pips = __tgPips(sig, stop);
      sig.status = 'CLOSED'; sig.reason = label; sig.pips = pips; sig.closedTs = nowMs; changed = true;
      await send(sig, `${pips >= 0 ? '✅' : '🛑'} <b>Signal #${sig.seq} Close ${label} ${__tgFmtPips(pips)}</b>`);
      await __tgRecordClose(sig);
      continue;
    }

    // v326/v329 TP base final exit penuh tpExitR (TP1=TP2=MAX): kena sekali
    // langsung tutup MAX TP berlabel, tanpa geser BE/runner/push bertahap.
    if ((sig.basePattern || sig.tpFullExit) && (isBuy ? px >= sig.tp1 : px <= sig.tp1)) {
      sig.tpStage = 3; changed = true;
      const hitAt = nowMs;
      sig.hits = { tp1: { at: hitAt, price: sig.tp1 }, tp2: { at: hitAt, price: sig.tp2 }, tp3: { at: hitAt, price: sig.tp3 }, sl: null };
      const pips = __autoCalcPips(sig, sig.tp1);
      __autoCloseLabelled(sig, 'MAX TP', pips, nowMs);
      await __autoPushNotice(`🏆 [${sig.style}] MAX TP ${String(sig.tpExitR || 1.2).replace('.', ',')}R ${__autoFmtPips(pips)}`, `${sig.symbol} ${sig.orderLabel}${sig.strategyLabel ? '\n' + sig.strategyLabel : ''}${sig.basePatternLabel ? '\n' + sig.basePatternLabel : ''}${sig.scenarioLabel ? '\n' + sig.scenarioLabel : ''}\nTP ${String(sig.tpExitR || 1.2).replace('.', ',')}R exit penuh selesai di ${__autoFmtPrice(sig.tp1, sig.symbol)}.`, { type: 'MAX_TP', signalId: sig.id, symbol: sig.symbol, mode: sig.mode, pips });
      continue;
    }
    for (const [lvl, price] of [[1, sig.tp1], [2, sig.tp2], [3, sig.tp3]]) {
      const reached = isBuy ? px >= price : px <= price;
      if (!reached || sig.tpStage >= lvl) continue;
      sig.tpStage = lvl; changed = true;
      if (lvl === 1) { sig.sl = __tgBeSlPrice(sig); sig.beSl = sig.sl; }
      if (lvl === 2) { sig.sl = sig.tp1; }
      if (lvl === 3) {
        sig.status = 'CLOSED'; sig.reason = 'TP3'; sig.pips = __tgPips(sig, sig.tp3); sig.closedTs = nowMs;
        await send(sig, `🏆 <b>Signal #${sig.seq} Close TP3 ${__tgFmtPips(sig.pips)}</b>`);
        await __tgRecordClose(sig);
        break;
      }
      if (lvl === 1) {
        await send(sig, `✅ <b>HIT TP1</b> · Signal #${sig.seq} · ${__tgFmtPips(__tgPips(sig, sig.tp1))} · SL geser ke BE SL+ (${__tgFmtPips(__tgPips(sig, sig.beSl))}).`);
      } else {
        await send(sig, `🎯 <b>HIT TP2</b> · Signal #${sig.seq} · ${__tgFmtPips(__tgPips(sig, sig.tp2))} · SL geser ke TP1 (BE SL+ diperketat).`);
      }
    }
  }
  if (changed) await __tgKvSet(__TG_ACTIVE_KEY, list.slice(-30), 604800);

  // 2. Rekap setelah sesi NY selesai (sekali per hari, hari kerja)
  const info = __tgSessionInfo(nowMs);
  const today = __tgUtcDate(nowMs);
  if (new Date(nowMs).getUTCHours() >= __TG_RECAP_HOUR_UTC) {
    const rk = `tg_recap_sent_v2:${today}`;
    if (!info.isWeekend && !(await __tgKvGet(rk))) {
      const arr = (await __tgKvGet(`tg_closed_v2:${today}`)) || [];
      await __tgApi(token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: __tgRecapText(today, arr) });
      await __tgKvSet(rk, 1, 172800);
    }
    return;
  }

  // 3. Analisa setup baru
  if (!info.session || info.isWeekend) return;
  if (list.some(s => s && ['READY', 'PENDING', 'RUNNING'].includes(s.status))) return;
  const cnt = await __tgCountersGet(today);
  if (cnt.total >= __TG_DAY_MAX) return;
  const group = __TG_GROUP_OF[info.session];

  let minsToNews = null, newsTitle = '';
  try {
    const getFund = __m['api/generate.js'].getWorkerFundamentalContext;
    if (typeof getFund === 'function') {
      const f = await getFund({ symbol: 'XAUUSD', style: 'intraday' });
      const pn = f && f.preNews;
      if (pn && pn.minutesToNews != null && Number.isFinite(Number(pn.minutesToNews))) {
        minsToNews = Number(pn.minutesToNews);
        newsTitle = String(pn.eventTitle || pn.title || '').slice(0, 60);
      }
    }
  } catch {}
  const isNews = minsToNews !== null && minsToNews >= 0 && minsToNews <= 30;
  let style, newsBadge = '';
  if (isNews) {
    if (cnt.intra >= __TG_INTRA_DAY_CAP) return;
    style = 'Intraday';
    newsBadge = `📰 NEWS ${minsToNews}m${newsTitle ? ' (' + newsTitle + ')' : ''}`;
  } else {
    if (cnt[group] >= __TG_GROUP_CAP) return;
    style = 'Scalping';
    const lastGroupTs = Number(await __tgKvGet(`tg_last_sent_v2:${group}`)) || 0;
    if (nowMs - lastGroupTs < __TG_MIN_GAP_MS) return;
  }

  const lastAttempt = Number(await __tgKvGet(__TG_ATTEMPT_KEY)) || 0;
  if (nowMs - lastAttempt < __TG_ATTEMPT_GAP_MS) return;
  await __tgKvSet(__TG_ATTEMPT_KEY, nowMs, 3600);

  const generateHandler = __m['api/generate.js'].default;
// evaluateBotAlgo hidup di modul api/generate.js; tanpa impor ini mesin
// bot server melempar ReferenceError tiap cron dan feed tetap kosong.
const evaluateBotAlgo = __m['api/generate.js'].evaluateBotAlgo;
  let genOut = null;
  const fakeReq = { method: 'POST', headers: {}, query: {}, body: { __internalCron: true, symbol: 'XAUUSD', style, lang: 'id', mode: 'telegram_auto' } };
  const fakeRes = {
    status() { return fakeRes; }, setHeader() { return fakeRes; },
    json(o) { genOut = o; return fakeRes; },
    send(o) { genOut = typeof o === 'string' ? JSON.parse(o) : o; return fakeRes; },
    end() { return fakeRes; },
  };
  await generateHandler(fakeReq, fakeRes);
  const sg = genOut && genOut.signal;
  if (!genOut || !genOut.ok || !sg || (sg.signal !== 'BUY' && sg.signal !== 'SELL') || sg.entry == null || sg.sl == null) return;
  const scoreVal = Number(sg.conviction ?? sg.skor ?? 70);
  if (style === 'Intraday' && !isNews && scoreVal < 70) return;

  cnt.total += 1;
  if (style === 'Intraday') cnt.intra += 1; else cnt[group] += 1;
  await __tgCountersSet(today, cnt);
  await __tgKvSet(`tg_last_sent_v2:${group}`, nowMs, 43200);

  const orderLabel = sg.orderType ? `${sg.signal} ${sg.orderType}` : sg.signal;
  const sig = {
    id: `XAUUSD_${style}_${nowMs}`, symbol: 'XAUUSD', style, group, seq: cnt.total, signal: sg.signal,
    orderType: sg.orderType || 'LIMIT', orderLabel, newsBadge, reason: sg.reason || sg.setup || '',
    entry: Number(sg.entry), origSl: Number(sg.sl), sl: Number(sg.sl),
    tp1: Number(sg.tp1), tp2: Number(sg.tp2), tp3: Number(sg.tp3),
    tpStage: 0, status: 'READY', ts: nowMs, readyTs: nowMs, signalTs: null,
  };
  const ready = await __tgApi(token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text: __tgReadyText(sig) });
  if (!(ready && ready.ok && ready.result)) return;
  sig.ready_message_id = ready.result.message_id;
  list.push(sig);
  await __tgKvSet(__TG_ACTIVE_KEY, list.slice(-30), 604800);
}

__m['src/index.js'] = (() => {
const __exp = {};
// Adapter Cloudflare Worker: handler gaya Vercel (req, res) -> Response.
const candlesHandler = __m['api/candles.js'].default;
// v300: botReversalDecision ikut diimpor agar mesin server bisa
// cancel-reversal limit pending (scope modul src/index.js).
const botReversalDecision = __m['api/generate.js'].botReversalDecision;
// v304: impor botDynamicDecision ke scope modul server (lihat ekspor di
// modul api/generate.js). Tanpa ini scan crash ReferenceError.
const botDynamicDecision = __m['api/generate.js'].botDynamicDecision;
// v306: saldo bot dipotong saat trigger entry. Modul kuota/client harus
// diimpor eksplisit ke scope src/index.js (pelajaran v304/v305).
const __botQuota = __m['lib/quota.js'];
const __botGetClient = __m['lib/access.js'].getClient;
// v295: evaluateBotAlgo + candle Biquote langsung dari modul asalnya.
// Mesin bot server tidak boleh memanggil handler HTTP candle (wajib
// POST+email akses) — panggilan GET lama selalu ditolak 405 sehingga
// candle server selalu kosong dan feed selalu LOADING.
const evaluateBotAlgo = __m['api/generate.js'].evaluateBotAlgo;
const __autoFetchFallbackCandles = __m['api/candles.js'].fetchFallbackCandles;
const __autoFetchLiveSnapshot = __m['api/candles.js'].fetchFallbackLiveSnapshot;
const loginHandler = __m['api/login.js'].default;
const userInfoHandler = __m['api/user-info.js'].default;
const generateHandler = __m['api/generate.js'].default;

// ===========================================================================
// AUTO SIGNAL Z BOT ENGINE v2 (DUAL MODE: SCALPING & INTRADAY)
// v321 hierarki pemilik: Scalping M15>M5>M1, Intraday H4>H1>M15
// (bias > zona+struktur > trigger, sama server dan lokal).
// Skenario : REVERSAL, CONTINUATION, RETRACEMENT, PULLBACK, SIDEWAYS_RANGING
// Etos     : Selaras dengan validasi Signal Z (Sweep, CISD/CHoCH/MSS, BOS,
//            PD OTE 0.618-0.786, IFVG/FVG 50%, SL Struktural + TP1/TP2/Max TP)
// ===========================================================================
const __AUTO_ACTIVE_KEY = 'auto_bot_signals_v2';
const __AUTO_NOTIFS_KEY = 'auto_bot_notifs_v2';
const __AUTO_LOCK_KEY = 'auto_bot_run_lock_v2';
// v296: gap anti-spam BUKAN lagi timestamp attempt global yang ditulis
// sebelum scan (scan gagal/LOADING ikut mengunci semua simbol+mode dan
// sinyal pertama ikut tertahan). Gap kini per simbol+mode dan hanya
// ditulis setelah sinyal benar-benar terbit.
const __AUTO_PUBLISH_GAP_PREFIX = 'auto_bot_last_publish_v3:';
const __AUTO_GLOBAL_CFG_KEY = 'auto_bot_global_cfg_v2';
const __AUTO_STATUS_KEY = 'auto_bot_status_v2';
const __AUTO_PENDING_EXPIRE_MS = 4 * 60 * 60 * 1000;
const __AUTO_MIN_GAP_MS = 50 * 1000;
const __AUTO_SYMBOL = 'XAUUSD';
const __AUTO_SYMBOLS = ['XAUUSD', 'BTCUSD', 'ETHUSD'];

// __xKv hidup di modul api/settings.js (di luar scope modul ini), jadi
// helper KV bot server memakai implementasi lokal yang membaca env
// secara dinamis. Sebelumnya semua baca/tulis KV bot gagal diam-diam.
//
// v305 CADANGAN UPSTASH KV BOT (tulis ganda + failover + snapshot +
// migrasi pulang). Latar: KV utama Upstash expired/kuota habis membuat
// feed server gagal "KV tidak terbaca saat mengambil lock scan" dan
// data bot terancam mulai dari kosong (pelajaran kasus database lama
// yang cadangannya kosong tanpa migrasi). Lapisan ini HANYA untuk data
// bot (sinyal server + riwayat penutupan di daftar yang sama,
// heartbeat/status, lock, registry AUTO + pref, gap publish, notif,
// cfg global). Data user/kuota SignalZ TIDAK disentuh patch ini;
// itu tahap berikutnya dengan pengaman lebih ketat.
//
// Env utama (pola lama): KV_REST_API_URL/KV_REST_API_TOKEN atau
// UPSTASH_REDIS_REST_URL/UPSTASH_REDIS_REST_TOKEN.
// Env cadangan (baru, diisi pemilik di dashboard Cloudflare):
// KV_REST_API_URL_BACKUP/KV_REST_API_TOKEN_BACKUP atau
// UPSTASH_REDIS_REST_URL_BACKUP/UPSTASH_REDIS_REST_TOKEN_BACKUP.
// Tanpa env cadangan perilaku persis seperti v304.
//
// Aturan: tulis ganda ke utama+cadangan (sukses bila salah satu
// berhasil), baca utama dulu lalu cadangan bila utama gagal/expired
// atau kosong sedangkan cadangan berisi, dan bila data cadangan
// terbukti lebih baru dari utama (utama baru pulih/kosong) data itu
// disinkronkan balik ke utama (migrasi pulang) agar tidak mulai ulang.
const __AUTO_SNAPSHOT_KEY = 'auto_bot_snapshot_v1';
const __AUTO_PREF_INDEX_KEY = 'auto_bot_pref_index_v1';
const __AUTO_SNAPSHOT_EVERY_MS = 10 * 60 * 1000;
let __autoKvState = { source: 'utama', primaryOk: null, backupOk: null, backupConfigured: false, primaryError: null, backupError: null, migratedHomeAt: null, snapshotAt: null, checkedAt: null };
function __autoKvEndpoints() {
  const primary = {
    name: 'utama',
    url: (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, ''),
    tok: process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '',
  };
  const backup = {
    name: 'cadangan',
    url: (process.env.KV_REST_API_URL_BACKUP || process.env.UPSTASH_REDIS_REST_URL_BACKUP || '').replace(/\/+$/, ''),
    tok: process.env.KV_REST_API_TOKEN_BACKUP || process.env.UPSTASH_REDIS_REST_TOKEN_BACKUP || '',
  };
  return { primary, backup: (backup.url && backup.tok) ? backup : null };
}
function __autoKvStatus() {
  const eps = __autoKvEndpoints();
  return {
    kvSource: __autoKvState.source,
    kvBackupConfigured: !!eps.backup,
    kvPrimaryOk: __autoKvState.primaryOk,
    kvBackupOk: __autoKvState.backupOk,
    kvPrimaryError: __autoKvState.primaryError,
    kvBackupError: __autoKvState.backupError,
    kvMigratedHomeAt: __autoKvState.migratedHomeAt,
    kvSnapshotAt: __autoKvState.snapshotAt,
  };
}
async function __autoKvCall(ep, arr) {
  if (!ep || !ep.url || !ep.tok) throw new Error('KV ' + (ep ? ep.name : '?') + ' env belum terisi');
  const r = await fetch(ep.url, { method: 'POST', headers: { Authorization: 'Bearer ' + ep.tok, 'Content-Type': 'application/json' }, body: JSON.stringify(arr), signal: AbortSignal.timeout(5000) });
  let j = null;
  try { j = await r.json(); } catch { throw new Error('KV ' + ep.name + ' HTTP ' + r.status); }
  if (!r.ok || (j && j.error)) throw new Error('KV ' + ep.name + ': ' + String((j && j.error) || ('HTTP ' + r.status)).slice(0, 160));
  return j ? j.result : null;
}
function __autoKvNote(epName, ok, err) {
  __autoKvState.checkedAt = Date.now();
  __autoKvState.backupConfigured = !!__autoKvEndpoints().backup;
  if (epName === 'utama') { __autoKvState.primaryOk = ok; __autoKvState.primaryError = ok ? null : String((err && err.message) || err || '').slice(0, 160); }
  else { __autoKvState.backupOk = ok; __autoKvState.backupError = ok ? null : String((err && err.message) || err || '').slice(0, 160); }
  if (__autoKvState.primaryOk === false && __autoKvState.backupOk === true) __autoKvState.source = 'cadangan';
  else if (__autoKvState.primaryOk === true) __autoKvState.source = 'utama';
}
function __autoKvParse(r) {
  if (r == null || r === '') return null;
  if (typeof r === 'string') { try { return JSON.parse(r); } catch { return r; } }
  return r;
}
// Cap waktu data untuk membandingkan kesegaran utama vs cadangan.
function __autoKvFreshness(key, val) {
  if (val == null) return 0;
  if (typeof val === 'number') return val;
  if (Array.isArray(val)) return val.reduce((m, x) => Math.max(m, Number(x && (x.closedTs || x.filledTs || x.updatedAt || x.ts)) || 0), 0);
  if (typeof val === 'object') return Number(val.updatedAt || val.lastRunAt || val.exportedAt || val.ts) || 0;
  return 0;
}
// Baca satu kunci bot: utama dulu, cadangan bila utama gagal/kosong,
// cadangan lebih baru menang dan dimigrasikan pulang ke utama.
async function __autoKvReadKey(key) {
  const { primary, backup } = __autoKvEndpoints();
  let pVal = null, pErr = null;
  try { pVal = __autoKvParse(await __autoKvCall(primary, ['GET', key])); __autoKvNote('utama', true); }
  catch (e) { pErr = e; __autoKvNote('utama', false, e); }
  if (!backup) {
    if (pErr) throw pErr;
    return pVal;
  }
  let bVal = null, bErr = null;
  // Cadangan dibaca bila utama gagal/kosong, atau untuk cek kesegaran
  // kunci data bot (migrasi pulang setelah utama pulih).
  try { bVal = __autoKvParse(await __autoKvCall(backup, ['GET', key])); __autoKvNote('cadangan', true); }
  catch (e) { bErr = e; __autoKvNote('cadangan', false, e); }
  if (pErr && bErr) throw pErr;
  if (pErr) { __autoKvState.source = 'cadangan'; return bVal; }
  if (bVal != null && (pVal == null || __autoKvFreshness(key, bVal) > __autoKvFreshness(key, pVal))) {
    // Migrasi pulang: utama sehat lagi tetapi datanya kosong/lebih tua
    // dari cadangan (mis. Upstash baru setelah expired) -> salin balik.
    try {
      const ttl = key === __AUTO_ACTIVE_KEY || key === __AUTO_STATUS_KEY || key === __AUTO_NOTIFS_KEY ? 7 * 86400 : null;
      const arr = ttl ? ['SET', key, typeof bVal === 'string' ? bVal : JSON.stringify(bVal), 'EX', String(ttl)] : ['SET', key, typeof bVal === 'string' ? bVal : JSON.stringify(bVal)];
      await __autoKvCall(primary, arr);
      __autoKvState.migratedHomeAt = Date.now();
    } catch (e) { __autoKvNote('utama', false, e); }
    return bVal;
  }
  return pVal;
}
// Tulis ganda: utama + cadangan bersamaan, sukses bila salah satu ok.
async function __autoKvWriteKey(key, val, ttlSec) {
  const { primary, backup } = __autoKvEndpoints();
  const str = typeof val === 'string' ? val : JSON.stringify(val);
  const arr = ttlSec ? ['SET', key, str, 'EX', String(ttlSec)] : ['SET', key, str];
  const jobs = [__autoKvCall(primary, arr).then(r => { __autoKvNote('utama', true); return r; }, e => { __autoKvNote('utama', false, e); throw e; })];
  if (backup) jobs.push(__autoKvCall(backup, arr).then(r => { __autoKvNote('cadangan', true); return r; }, e => { __autoKvNote('cadangan', false, e); throw e; }));
  const settled = await Promise.allSettled(jobs);
  if (settled.some(x => x.status === 'fulfilled')) return true;
  throw (settled[0] && settled[0].reason) || new Error('KV tulis gagal');
}
async function __autoKvRaw(arr) {
  // Jalur generik lama (DEL lock dsb): jalankan di utama dan cadangan.
  const cmd = String((arr && arr[0]) || '').toUpperCase();
  if (cmd === 'GET') return __autoKvReadKey(arr[1]);
  const { primary, backup } = __autoKvEndpoints();
  const jobs = [__autoKvCall(primary, arr).then(r => { __autoKvNote('utama', true); return r; }, e => { __autoKvNote('utama', false, e); throw e; })];
  if (backup) jobs.push(__autoKvCall(backup, arr).then(r => { __autoKvNote('cadangan', true); return r; }, e => { __autoKvNote('cadangan', false, e); throw e; }));
  const settled = await Promise.allSettled(jobs);
  const ok = settled.find(x => x.status === 'fulfilled');
  if (ok) return ok.value;
  throw (settled[0] && settled[0].reason) || new Error('KV perintah gagal');
}
async function __autoKvGet(key) {
  try { return await __autoKvReadKey(key); } catch { return null; }
}
async function __autoKvSet(key, val, ttlSec) {
  try { await __autoKvWriteKey(key, val, ttlSec); return true; } catch { return false; }
}
async function __autoKvSetNX(key, val, ttlSec) {
  const { primary, backup } = __autoKvEndpoints();
  const str = typeof val === 'string' ? val : JSON.stringify(val);
  const arr = ['SET', key, str, 'EX', String(ttlSec || 180), 'NX'];
  let pRes = null, pErr = null;
  try { pRes = await __autoKvCall(primary, arr); __autoKvNote('utama', true); }
  catch (e) { pErr = e; __autoKvNote('utama', false, e); }
  if (!backup) return pErr ? null : pRes === 'OK';
  let bRes = null, bErr = null;
  try { bRes = await __autoKvCall(backup, arr); __autoKvNote('cadangan', true); }
  catch (e) { bErr = e; __autoKvNote('cadangan', false, e); }
  const pGot = !pErr && pRes === 'OK';
  const bGot = !bErr && bRes === 'OK';
  if (pGot && !bErr && !bGot) {
    // Scan failover lain memegang lock cadangan: lepas lock utama.
    try { await __autoKvCall(primary, ['DEL', key]); } catch {}
    return false;
  }
  if (bGot && !pErr && !pGot) {
    try { await __autoKvCall(backup, ['DEL', key]); } catch {}
    return false;
  }
  if (pGot || bGot) { __autoKvState.source = pGot ? 'utama' : 'cadangan'; return true; }
  if (pErr && bErr) return null;
  return false;
}
// v297 STABILITAS FEED. Akar fluktuasi feed 2 -> 0 -> 2: (1) baca KV yang
// gagal ditelan menjadi null lalu dianggap feed kosong, dan scan yang
// membaca kosong menimpa feed valid; (2) lock 40 dtk kedaluwarsa di tengah
// scan 6 pair sehingga cron + self-healing (dan worker failover lain)
// scan bersamaan dan saling menimpa daftar sinyal (last-writer-wins);
// (3) frontend failover bisa dijawab worker cadangan dengan KV berbeda.
// Perbaikan: baca feed/status secara strict (error != kosong), scan batal
// bila baca feed gagal atau lock tidak didapat, lock 150 dtk + dilepas
// pemiliknya, dan setiap tulis daftar sinyal di-merge per id dengan isi
// KV terbaru sehingga sinyal aktif tidak hilang tertimpa scan lain.
async function __autoKvGetStrict(key) {
  return __autoKvReadKey(key);
}
async function __autoKvDelIfOwner(key, token) {
  const { primary, backup } = __autoKvEndpoints();
  const arr = ['EVAL', "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) else return 0 end", '1', key, token];
  try { await __autoKvCall(primary, arr); } catch {}
  if (backup) { try { await __autoKvCall(backup, arr); } catch {} }
}
// ---- Snapshot data bot (auto backup berkala + ekspor/impor admin) ----
// Snapshot berisi seluruh kunci data bot agar migrasi ke Upstash baru
// tidak mulai dari kosong. Ditulis ganda ke utama+cadangan.
function __autoBotGapKeys() {
  const keys = [];
  for (const sym of __AUTO_SYMBOLS) for (const mode of ['scalping', 'intraday']) keys.push(__AUTO_PUBLISH_GAP_PREFIX + sym + ':' + mode);
  return keys;
}
async function __autoCollectSnapshot(known) {
  const k = known || {};
  const data = {};
  data[__AUTO_ACTIVE_KEY] = Array.isArray(k.signals) ? k.signals : await __autoKvGet(__AUTO_ACTIVE_KEY);
  data[__AUTO_STATUS_KEY] = k.status || await __autoKvGet(__AUTO_STATUS_KEY);
  data['auto_bot_users_v2'] = Array.isArray(k.users) ? k.users : await __autoKvGet('auto_bot_users_v2');
  data[__AUTO_GLOBAL_CFG_KEY] = k.cfg || await __autoKvGet(__AUTO_GLOBAL_CFG_KEY);
  data[__AUTO_NOTIFS_KEY] = await __autoKvGet(__AUTO_NOTIFS_KEY);
  const prefIndex = await __autoKvGet(__AUTO_PREF_INDEX_KEY);
  data[__AUTO_PREF_INDEX_KEY] = Array.isArray(prefIndex) ? prefIndex : [];
  for (const email of data[__AUTO_PREF_INDEX_KEY].slice(-500)) {
    const pk = 'auto_bot_pref_v2:' + email;
    data[pk] = await __autoKvGet(pk);
  }
  for (const gk of __autoBotGapKeys()) data[gk] = await __autoKvGet(gk);
  return { version: 1, kind: 'alusignalz-bot-kv-snapshot', exportedAt: Date.now(), source: __autoKvState.source, data };
}
async function __autoWriteSnapshot(known) {
  const snap = await __autoCollectSnapshot(known);
  await __autoKvWriteKey(__AUTO_SNAPSHOT_KEY, snap, 30 * 86400);
  __autoKvState.snapshotAt = snap.exportedAt;
  return snap;
}
async function __autoMaybeSnapshot(known, force) {
  try {
    const last = __autoKvState.snapshotAt || Number(known && known.status && known.status.kvSnapshotAt) || 0;
    if (!force && last && Date.now() - last < __AUTO_SNAPSHOT_EVERY_MS) return null;
    return await __autoWriteSnapshot(known);
  } catch { return null; }
}
async function __autoApplySnapshot(snap) {
  if (!snap || snap.kind !== 'alusignalz-bot-kv-snapshot' || !snap.data || typeof snap.data !== 'object') throw new Error('format snapshot tidak dikenal');
  const allowed = new Set([__AUTO_ACTIVE_KEY, __AUTO_STATUS_KEY, 'auto_bot_users_v2', __AUTO_GLOBAL_CFG_KEY, __AUTO_NOTIFS_KEY, __AUTO_PREF_INDEX_KEY, ...__autoBotGapKeys()]);
  const applied = [], skipped = [];
  for (const [key, val] of Object.entries(snap.data)) {
    const isPref = key.startsWith('auto_bot_pref_v2:');
    if (!allowed.has(key) && !isPref) { skipped.push(key); continue; }
    if (val == null) { skipped.push(key); continue; }
    const ttl = key === __AUTO_ACTIVE_KEY || key === __AUTO_STATUS_KEY || key === __AUTO_NOTIFS_KEY ? 7 * 86400
      : key.startsWith(__AUTO_PUBLISH_GAP_PREFIX) ? 3600
      : isPref || key === 'auto_bot_users_v2' || key === __AUTO_PREF_INDEX_KEY ? 365 * 86400 : null;
    await __autoKvWriteKey(key, val, ttl);
    applied.push(key);
  }
  __autoKvState.snapshotAt = Number(snap.exportedAt) || Date.now();
  return { applied, skipped };
}
function __autoKvAdminOk(req) {
  const code = (process.env.ADMIN_CODE || '').trim();
  const given = String((req.headers && (req.headers['x-admin-code'] || req.headers['X-Admin-Code'])) || (req.body && req.body.code) || '').trim();
  return !!code && given === code;
}
// Endpoint admin snapshot: GET ekspor JSON, POST impor JSON.
// Terproteksi ADMIN_CODE via header x-admin-code (bukan query string).
async function __autoBotKvSnapshotHandler(req, res) {
  if (!__autoKvAdminOk(req)) return res.status(403).json({ ok: false, msg: 'Butuh header x-admin-code yang benar.' });
  try {
    if (req.method === 'GET') {
      const snap = await __autoWriteSnapshot(null);
      return res.status(200).json({ ok: true, snapshot: snap, kv: __autoKvStatus() });
    }
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
      const snap = b.snapshot || b;
      const out = await __autoApplySnapshot(snap);
      await __autoWriteSnapshot(null).catch(() => null);
      return res.status(200).json({ ok: true, ...out, kv: __autoKvStatus() });
    }
    return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  } catch (e) {
    return res.status(500).json({ ok: false, msg: String((e && e.message) || e).slice(0, 200) });
  }
}
// v324: label penutupan RUNNING yang sah. RUNNING hanya boleh berakhir
// dengan salah satu label ini, tercatat closedTs+closedAt+closeLabel di
// riwayat. Label lain (DUPLICATE/CANCEL/dll) tidak pernah menutup RUNNING.
const __AUTO_RUNNING_CLOSE_LABELS = ['SL', 'MAX TP', 'BE SL+', 'BE', 'EXPIRED', 'CANCEL-MSS5', 'TRAILING SL+']; // v329 CANCEL-MSS5 sah; v330 TRAILING SL+ sah: RUNNING tutup di SL terkunci profit
function __autoCloseLabelled(sig, label, pips, nowMs) {
  sig.status = 'CLOSED'; sig.reason = label; sig.closeLabel = label;
  sig.pips = pips; sig.closedTs = nowMs; sig.closedAt = nowMs;
  return sig;
}
function __autoMergeActiveLists(current, incoming) {
  const byId = new Map();
  for (const s of [...(Array.isArray(current) ? current : []), ...(Array.isArray(incoming) ? incoming : [])]) {
    if (!s || !s.id) continue;
    const prev = byId.get(s.id);
    if (!prev) { byId.set(s.id, s); continue; }
    // v324 akar RUNNING hilang: salinan CLOSED lama (race scan/KV
    // cadangan) dulu selalu mengalahkan RUNNING (rank CLOSED>RUnning)
    // walau penutupannya bukan label sah / mendahului fill. Kini salinan
    // tertutup hanya menang atas RUNNING bila labelnya sah
    // (SL/MAX TP/BE/EXPIRED) dan closedTs sesudah filledTs/ts.
    const closedWins = (closed, other) => closed.status === 'CLOSED'
      && (other.status !== 'RUNNING'
        || (__AUTO_RUNNING_CLOSE_LABELS.includes(closed.reason)
          && (Number(closed.closedTs || closed.closedAt) || 0) >= (Number(other.filledTs || other.ts) || 0)));
    const rank = x => x.status === 'RUNNING' ? 3 : x.status === 'CLOSED' ? 2 : 1;
    const tNew = Number(s.closedTs || s.closedAt || s.filledTs || s.ts) || 0;
    const tOld = Number(prev.closedTs || prev.closedAt || prev.filledTs || prev.ts) || 0;
    if (closedWins(s, prev) && !closedWins(prev, s)) byId.set(s.id, s);
    else if (closedWins(prev, s) && !closedWins(s, prev)) { /* pertahankan prev */ }
    else if (rank(s) > rank(prev) || (rank(s) === rank(prev) && tNew >= tOld)) byId.set(s.id, s);
  }
  let merged = [...byId.values()];
  // v324 satu server tetap satu kanonis per simbol+mode, TETAPI dedupe
  // tidak pernah menutup RUNNING: hanya PENDING duplikat yang ditutup
  // DUPLICATE. RUNNING tertua adalah kanonis; RUNNING duplikat warisan
  // race tetap tercatat apa adanya sampai penutupan berlabel sah, dan
  // tidak ada PENDING baru diterbitkan selama RUNNING aktif (scan).
  const canonRank = s => (s.status === 'RUNNING' ? 4 : 0) + (s.candidate ? 0 : 2) + ((s.tpStage || 0) > 0 ? 1 : 0);
  const activeByPair = new Map();
  for (const s of merged) {
    if (!['PENDING', 'RUNNING'].includes(s.status)) continue;
    const k = s.symbol + '/' + s.mode;
    const prev = activeByPair.get(k);
    if (!prev) { activeByPair.set(k, s); continue; }
    if (s.status === 'RUNNING' && prev.status === 'RUNNING') {
      // Kanonis = RUNNING tertua (entry pertama); yang lain TIDAK ditutup.
      if ((Number(s.ts) || 0) < (Number(prev.ts) || 0)) activeByPair.set(k, s);
      continue;
    }
    const keepNew = canonRank(s) > canonRank(prev) || (canonRank(s) === canonRank(prev) && (Number(s.ts) || 0) > (Number(prev.ts) || 0));
    const loser = keepNew ? prev : s;
    if (loser.status === 'RUNNING') { if (keepNew) activeByPair.set(k, s); continue; }
    __autoCloseLabelled(loser, 'DUPLICATE', 0, Date.now());
    loser.cancelReason = 'Duplikat PENDING pair+style ditutup: bot satu server hanya menerbitkan satu sinyal kanonis untuk semua user. RUNNING tidak pernah ditutup dedupe.';
    if (keepNew) activeByPair.set(k, s);
  }
  merged.sort((x, y) => (Number(x.ts) || 0) - (Number(y.ts) || 0));
  // v324 pemotongan: semua aktif dipertahankan; penutupan berlabel sah
  // RUNNING (filledTs ada) dipertahankan prioritas agar riwayat labelnya
  // tidak terpotong slice; tertutup lain 7 hari maks 160.
  const keepClosedAfter = Date.now() - 7 * 86400000;
  const act = merged.filter(x => ['PENDING', 'RUNNING'].includes(x.status));
  const closedAll = merged.filter(x => !['PENDING', 'RUNNING'].includes(x.status) && (Number(x.closedTs || x.closedAt || x.ts) || 0) >= keepClosedAfter);
  const closedRunning = closedAll.filter(x => x.filledTs && __AUTO_RUNNING_CLOSE_LABELS.includes(x.reason));
  const closedOther = closedAll.filter(x => !(x.filledTs && __AUTO_RUNNING_CLOSE_LABELS.includes(x.reason))).slice(-160);
  const closed = [...new Map([...closedOther, ...closedRunning].map(x => [x.id, x])).values()];
  return [...closed, ...act].sort((x, y) => (Number(x.ts) || 0) - (Number(y.ts) || 0));
}
async function __autoSaveActive(list) {
  let merged = Array.isArray(list) ? list.slice() : [];
  try {
    const current = await __autoKvGetStrict(__AUTO_ACTIVE_KEY);
    merged = __autoMergeActiveLists(Array.isArray(current) ? current : [], merged);
  } catch { /* baca merge gagal: tulis daftar scan ini apa adanya */ }
  await __autoKvSet(__AUTO_ACTIVE_KEY, merged, 7 * 86400);
  return merged;
}
// Snapshot feed terakhir yang valid di isolate ini: scan/baca gagal
// mempertahankan feed terakhir, tidak pernah menyajikan 0 sesaat selama
// sinyal aktif belum selesai/expired.
let __autoFeedCache = { signals: null, status: null, at: 0 };
function __autoFeedCachePut(signals, status) {
  const hasActive = Array.isArray(signals) && signals.some(s => s && ['PENDING', 'RUNNING'].includes(s.status));
  const cacheHasActive = Array.isArray(__autoFeedCache.signals) && __autoFeedCache.signals.some(s => s && ['PENDING', 'RUNNING'].includes(s.status));
  const cacheHasRunning = Array.isArray(__autoFeedCache.signals) && __autoFeedCache.signals.some(s => s && s.status === 'RUNNING');
  // v324: snapshot berisi RUNNING ditahan TANPA batas 10 menit sampai
  // penutupan berlabel sah / pengganti server tercatat; batas 10 mnt
  // hanya untuk PENDING (perilaku lama).
  if (hasActive || !cacheHasActive || (!cacheHasRunning && Date.now() - __autoFeedCache.at > 600000)) {
    __autoFeedCache = { signals: Array.isArray(signals) ? signals : __autoFeedCache.signals, status: status || __autoFeedCache.status, at: Date.now() };
  } else if (status) {
    __autoFeedCache.status = status;
  }
}
function __autoPipSize(sym) {
  const u = String(sym || '').toUpperCase();
  if (u.includes('XAU')) return 0.1;
  if (u.includes('XAG')) return 0.01;
  if (u.includes('JPY')) return 0.01;
  if (u.includes('BTC') || u.includes('ETH') || u.includes('US30') || u.includes('USTEC')) return 1.0;
  return 0.0001;
}
function __autoFmtPrice(px, sym) {
  const u = String(sym || '').toUpperCase();
  const n = Number(px);
  if (!Number.isFinite(n)) return '-';
  if (u.includes('XAU') || u.includes('JPY') || u.includes('BTC') || u.includes('US')) return n.toFixed(2);
  return n.toFixed(5);
}
function __autoCalcPips(sig, exitPrice) {
  const ps = __autoPipSize(sig.symbol);
  const diff = sig.signal === 'BUY' ? (Number(exitPrice) - Number(sig.entry)) : (Number(sig.entry) - Number(exitPrice));
  return Math.round((diff / ps) * 10) / 10;
}
function __autoFmtPips(p) {
  const n = Number(p);
  if (!Number.isFinite(n)) return '0 pip';
  return (n >= 0 ? '+' : '') + n.toFixed(1) + ' pip';
}
function __autoBeSlPrice(sig) {
  const ps = __autoPipSize(sig.symbol);
  const plus = ps * 3;
  return sig.signal === 'BUY' ? Number(sig.entry) + plus : Number(sig.entry) - plus;
}
// v330 (keputusan pemilik 2026-12-31 11:44 WIB): Trailing SL+ hanya
// sesudah harga running mencapai 70% jarak entry -> TP (TP1; scalping
// TP1=MAX TP exit penuh). SL dikunci profit scalping 10 pip / intraday
// 20 pip (XAUUSD; BTC/ETH pip yang sama dalam satuan pip simbolnya,
// jadi proporsional terhadap risiko pip-nya). Satu record server:
// semua user melihat SL terkunci yang sama. SL hanya digeser bila
// level kunci lebih baik dari SL berjalan; tidak pernah mundur.
function __autoTrailingLockPips(sig) { return sig && sig.mode === 'intraday' ? 20 : 10; }
function __autoMaybeTrailingSl(sig, px, nowMs) {
  if (!sig || sig.status !== 'RUNNING' || !(px > 0)) return null;
  if (sig.trailingSl && sig.trailingSl.active) return null;
  const dir = sig.signal === 'BUY' ? 1 : -1;
  const entry = Number(sig.entry), tp = Number(sig.tp1);
  const range = dir * (tp - entry);
  if (!(range > 0) || !Number.isFinite(entry)) return null;
  const progress = dir * (px - entry) / range;
  if (progress < 0.7) return null;
  const lockPips = __autoTrailingLockPips(sig);
  const newSl = Math.round((entry + dir * lockPips * __autoPipSize(sig.symbol)) * 100) / 100;
  if (!(dir * (newSl - Number(sig.sl)) > 0)) return null;
  sig.sl = newSl;
  sig.trailingSl = { active: true, lockPips, price: newSl, at: nowMs, progress: Math.round(progress * 1000) / 1000, triggerPct: 70 };
  return sig.trailingSl;
}

const __AUTO_TF_KEY = { '1m': 'm1', '5m': 'm5', '15m': 'm15', '30m': 'm30', '1h': 'h1', '4h': 'h4', '1d': 'd1', m1: 'm1', m5: 'm5', m15: 'm15', m30: 'm30', h1: 'h1', h4: 'h4', d1: 'd1' };
async function __autoFetchCandlesDiag(symbol, interval, limit) {
  const tfKey = __AUTO_TF_KEY[String(interval || '').toLowerCase()];
  if (!tfKey) return { rows: [], source: 'tf-tidak-valid:' + interval };
  if (typeof __autoFetchFallbackCandles !== 'function') return { rows: [], source: 'fetchFallbackCandles-tidak-tersedia' };
  try {
    const fb = await __autoFetchFallbackCandles(symbol, tfKey, Math.max(60, Number(limit) || 100));
    const arr = (fb && Array.isArray(fb.rows)) ? fb.rows : [];
    const rows = arr.map(c => {
      if (Array.isArray(c)) return { t: Number(c[0] || 0), o: Number(c[1]), h: Number(c[2]), l: Number(c[3]), c: Number(c[4]) };
      if (!c || typeof c !== 'object') return null;
      return {
        t: Number(c.t || c.time || c.timestamp || 0),
        o: Number(c.o != null ? c.o : c.open),
        h: Number(c.h != null ? c.h : c.high),
        l: Number(c.l != null ? c.l : c.low),
        c: Number(c.c != null ? c.c : c.close),
      };
    }).filter(c => c && Number.isFinite(c.o) && Number.isFinite(c.h) && Number.isFinite(c.l) && Number.isFinite(c.c) && c.c > 0)
      .sort((a, b) => a.t - b.t);
    return { rows, source: (fb && fb.source) || 'biquote' };
  } catch (e) {
    return { rows: [], source: 'error:' + String((e && e.message) || e).slice(0, 80) };
  }
}
async function __autoFetchCandles(symbol, interval, limit) {
  return (await __autoFetchCandlesDiag(symbol, interval, limit)).rows;
}
async function __autoLivePrice(symbol) {
  try {
    if (typeof __autoFetchLiveSnapshot !== 'function') return null;
    const rows = await __autoFetchLiveSnapshot([symbol]);
    const r = (rows || []).find(x => x && String(x.symbol || '').toUpperCase() === String(symbol).toUpperCase()) || (rows || [])[0];
    if (!r) return null;
    const bid = Number(r.bid), ask = Number(r.ask);
    if (bid > 0 && ask > 0) return (bid + ask) / 2;
    return bid > 0 ? bid : null;
  } catch { return null; }
}
function __autoSwings(candles, left = 2, right = 2) {
  const hs = [], ls = [];
  for (let i = left; i < candles.length - right; i++) {
    const cur = candles[i];
    let isH = true, isL = true;
    for (let j = 1; j <= left; j++) { if (cur.h <= candles[i - j].h) isH = false; if (cur.l >= candles[i - j].l) isL = false; }
    for (let j = 1; j <= right; j++) { if (cur.h < candles[i + j].h) isH = false; if (cur.l > candles[i + j].l) isL = false; }
    if (isH) hs.push({ i, t: cur.t, p: cur.h });
    if (isL) ls.push({ i, t: cur.t, p: cur.l });
  }
  return { hs, ls };
}

function __autoExtractZones(candles, tfLabel, pip) {
  const zones = [];
  const n = candles.length;
  const minGap = pip * 3;
  // FVGs
  for (let i = Math.max(2, n - 45); i < n; i++) {
    const c1 = candles[i - 2], c2 = candles[i - 1], c3 = candles[i];
    if (c3.l - c1.h >= minGap && c2.c > c2.o) {
      zones.push({ tf: tfLabel, kind: 'FVG', dir: 'BUY', low: c1.h, high: c3.l, mid: (c1.h + c3.l) / 2, i, fresh: true });
    } else if (c1.l - c3.h >= minGap && c2.c < c2.o) {
      zones.push({ tf: tfLabel, kind: 'FVG', dir: 'SELL', low: c3.h, high: c1.l, mid: (c3.h + c1.l) / 2, i, fresh: true });
    }
  }
  // Order Blocks sederhana (last opposite candle before displacement)
  for (let i = Math.max(2, n - 45); i < n - 1; i++) {
    const cur = candles[i], nxt = candles[i + 1];
    const body = Math.abs(nxt.c - nxt.o);
    if (cur.c < cur.o && nxt.c > nxt.o && body >= pip * 8) {
      zones.push({ tf: tfLabel, kind: 'OB', dir: 'BUY', low: cur.l, high: Math.max(cur.o, cur.c), mid: (cur.l + Math.max(cur.o, cur.c)) / 2, i, fresh: true });
    } else if (cur.c > cur.o && nxt.c < nxt.o && body >= pip * 8) {
      zones.push({ tf: tfLabel, kind: 'OB', dir: 'SELL', low: Math.min(cur.o, cur.c), high: cur.h, mid: (Math.min(cur.o, cur.c) + cur.h) / 2, i, fresh: true });
    }
  }
  return zones.slice(-12);
}

function __autoTrendDir(sw) {
  if (sw.hs.length < 2 || sw.ls.length < 2) return 0;
  const h1 = sw.hs[sw.hs.length - 2].p, h2 = sw.hs[sw.hs.length - 1].p;
  const l1 = sw.ls[sw.ls.length - 2].p, l2 = sw.ls[sw.ls.length - 1].p;
  if (h2 > h1 && l2 > l1) return 1;
  if (h2 < h1 && l2 < l1) return -1;
  return 0;
}

// Engine analisa Dual Mode — PORT 1:1 dari SMC_ICT_EA.mq5
// PLAN_SCALPING: TF_Area = M15, TF_Entry = M1
// PLAN_INTRADAY: TF_Area = H1,  TF_Entry = M5
// Risk: ATR(14) * 2.0 (SL), RR 2.0 (TP1 1.0R, TP2 1.5R, TP3 2.0R)
function __eaAtr(rows, period = 14) {
  if (!Array.isArray(rows) || rows.length < period + 2) return 0;
  let sum = 0;
  for (let i = rows.length - period; i < rows.length; i++) {
    const c = rows[i], p = rows[i - 1];
    sum += Math.max(c.h - c.l, Math.abs(c.h - p.c), Math.abs(c.l - p.c));
  }
  return sum / period;
}

async function __autoAnalyzeDualMode(symbol, mode) {
  const isIntra = String(mode || 'scalping').toLowerCase() === 'intraday';
  const areaTf = isIntra ? '1h' : '15m';
  const entryTf = isIntra ? '5m' : '1m';
  const pip = __autoPipSize(symbol);

  const InpSwingLookback = 10;
  const InpOBSearchRange = 20;
  const InpFVGLookback = 15;
  const InpLiqLookback = 20;
  const InpFVGMinPips = 3.0;
  const InpATRPeriod = 14;
  const InpATRMultSL = 2.0;
  const InpRR = 2.0;

  const [areaRows, entryRows] = await Promise.all([
    __autoFetchCandles(symbol, areaTf, 100),
    __autoFetchCandles(symbol, entryTf, 100),
  ]);
  if (entryRows.length < 20 || areaRows.length < 20) return null;

  const lastEntry = entryRows[entryRows.length - 1];
  const price = lastEntry.c;
  const atrEntry = __eaAtr(entryRows, InpATRPeriod) || __eaAtr(areaRows, InpATRPeriod) || pip * 15;

  // 1. UpdateSwingPoints (fractal-like, fallback lb=3 jika bar sedikit)
  const lb = areaRows.length >= InpSwingLookback * 2 + 10 ? InpSwingLookback : 3;
  const swings = [];
  for (let i = lb; i < areaRows.length - lb; i++) {
    const h = areaRows[i].h, l = areaRows[i].l;
    let isH = true, isL = true;
    for (let j = 1; j <= lb; j++) {
      if (areaRows[i - j].h >= h || areaRows[i + j].h >= h) isH = false;
      if (areaRows[i - j].l <= l || areaRows[i + j].l <= l) isL = false;
    }
    if (isH) swings.push({ time: areaRows[i].t, price: h, isHigh: true, idx: i });
    if (isL) swings.push({ time: areaRows[i].t, price: l, isHigh: false, idx: i });
  }

  // 2. DetectBOS_CHoCH (close terakhir menembus swing high/low terakhir)
  const swH = swings.filter(s => s.isHigh);
  const swL = swings.filter(s => !s.isHigh);
  const lastH = swH.length ? swH[swH.length - 1] : null;
  const lastL = swL.length ? swL[swL.length - 1] : null;
  const prevH = swH.length >= 2 ? swH[swH.length - 2] : null;
  const prevL = swL.length >= 2 ? swL[swL.length - 2] : null;
  let trendDir = 0;
  if (lastH && prevH && lastL && prevL) {
    if (lastH.price > prevH.price && lastL.price > prevL.price) trendDir = 1;
    else if (lastH.price < prevH.price && lastL.price < prevL.price) trendDir = -1;
  }
  const areaLast = areaRows[areaRows.length - 1];
  const events = [];
  let bosDir = 0, lastEventType = 'NONE', lastBreakPrice = null;
  let curTrend = trendDir;
  let activeH = null, activeL = null, brokenH = false, brokenL = false;
  const swByIdx = new Map();
  for (const s of swings) swByIdx.set(s.idx, s);
  const structEvents = [];
  for (let i = 0; i < areaRows.length; i++) {
    const sw = swByIdx.get(i);
    if (sw) {
      if (sw.isHigh) { activeH = sw; brokenH = false; }
      else { activeL = sw; brokenL = false; }
    }
    const bar = areaRows[i];
    if (activeH && !brokenH && bar.c > activeH.price) {
      const evType = curTrend === -1 ? 'CHoCH' : 'BOS';
      structEvents.push({ type: evType, dir: 'BUY', t: bar.t, p: activeH.price, label: evType + ' ↑' });
      curTrend = 1;
      brokenH = true;
    } else if (activeL && !brokenL && bar.c < activeL.price) {
      const evType = curTrend === 1 ? 'CHoCH' : 'BOS';
      structEvents.push({ type: evType, dir: 'SELL', t: bar.t, p: activeL.price, label: evType + ' ↓' });
      curTrend = -1;
      brokenL = true;
    }
  }
  if (structEvents.length) {
    const recentStruct = structEvents.slice(-3).reverse();
    const latest = recentStruct[0];
    bosDir = latest.dir === 'BUY' ? 1 : -1;
    lastEventType = latest.type;
    lastBreakPrice = latest.p;
    if (trendDir === 0) trendDir = curTrend;
    for (const ev of recentStruct) events.push(ev);
  }
  const hasChoch = events.some(e => e.type === 'CHoCH');
  const hasBos = events.some(e => e.type === 'BOS');

  // 3. DetectOrderBlocks (candle berlawanan sebelum displacement)
  const obs = [];
  const obStart = Math.max(1, areaRows.length - InpOBSearchRange - 1);
  for (let i = areaRows.length - 2; i >= obStart; i--) {
    const c1 = areaRows[i], c2 = areaRows[i + 1];
    // Bullish OB: c1 bearish, c2 bullish close di atas high c1
    if (c1.o > c1.c && c2.c > c2.o && c2.c > c1.h) {
      const mitigated = areaRows.slice(i + 2).some(r => r.l < c1.l);
      obs.push({ tf: areaTf.toUpperCase(), kind: 'OB', dir: 'BUY', low: c1.l, high: c1.h, mid: (c1.l + c1.h) / 2, time: c1.t, mitigated });
    }
    // Bearish OB: c1 bullish, c2 bearish close di bawah low c1
    if (c1.o < c1.c && c2.c < c2.o && c2.c < c1.l) {
      const mitigated = areaRows.slice(i + 2).some(r => r.h > c1.h);
      obs.push({ tf: areaTf.toUpperCase(), kind: 'OB', dir: 'SELL', low: c1.l, high: c1.h, mid: (c1.l + c1.h) / 2, time: c1.t, mitigated });
    }
  }

  // 4. DetectFVG (3-candle imbalance >= InpFVGMinPips)
  const fvgs = [];
  const fvgMinGap = InpFVGMinPips * pip;
  const fvgStart = Math.max(2, areaRows.length - InpFVGLookback);
  for (let i = areaRows.length - 1; i >= fvgStart; i--) {
    const c1 = areaRows[i - 2], c3 = areaRows[i];
    if (c3.l > c1.h && (c3.l - c1.h) >= fvgMinGap) {
      fvgs.push({ tf: areaTf.toUpperCase(), kind: 'FVG', dir: 'BUY', low: c1.h, high: c3.l, mid: (c1.h + c3.l) / 2, time: areaRows[i - 1].t, mitigated: false });
    }
    if (c3.h < c1.l && (c1.l - c3.h) >= fvgMinGap) {
      fvgs.push({ tf: areaTf.toUpperCase(), kind: 'FVG', dir: 'SELL', low: c3.h, high: c1.l, mid: (c3.h + c1.l) / 2, time: areaRows[i - 1].t, mitigated: false });
    }
  }

  // 5. DetectLiquiditySweep
  const sweeps = [];
  const swStart = Math.max(1, areaRows.length - InpLiqLookback);
  for (let i = areaRows.length - 1; i >= swStart; i--) {
    const prev = areaRows[i - 1], curr = areaRows[i];
    if (curr.l < prev.l && curr.c > prev.l) {
      sweeps.push({ time: curr.t, level: prev.l, bullishSweep: true });
      if (sweeps.length <= 2) events.push({ type: 'SWEEP', dir: 'BUY', t: curr.t, p: curr.l, label: 'Sweep Low' });
    }
    if (curr.h > prev.h && curr.c < prev.h) {
      sweeps.push({ time: curr.t, level: prev.h, bullishSweep: false });
      if (sweeps.length <= 2) events.push({ type: 'SWEEP', dir: 'SELL', t: curr.t, p: curr.h, label: 'Sweep High' });
    }
  }

  // 6. DetermineScenario (persis SMC_ICT_EA.mq5)
  const freshObs = obs.filter(z => !z.mitigated);
  const allZones = [...freshObs.slice(0, 4), ...fvgs.slice(0, 4)];
  let scenario = 'NONE';
  if (sweeps.length > 0 && freshObs.length > 0) scenario = 'REVERSAL';
  else if (bosDir !== 0 && allZones.length > 0) scenario = 'CONTINUATION';
  else if (freshObs.length > 0 || fvgs.length > 0) scenario = 'PULLBACK';
  else if (trendDir === 0) scenario = 'SIDEWAYS';

  // 7. TryEntry: harga di dalam zona = READY; belum masuk zona = rencana LIMIT di zona terdekat searah skenario
  let setup = null;
  const hitZone = allZones.find(z => price >= z.low && price <= z.high) || null;
  let wantDir = null;
  if (scenario === 'REVERSAL' && sweeps[0]) wantDir = sweeps[0].bullishSweep ? 'BUY' : 'SELL';
  else if (scenario === 'CONTINUATION' && bosDir) wantDir = bosDir === 1 ? 'BUY' : 'SELL';
  else if (scenario === 'PULLBACK' && trendDir) wantDir = trendDir === 1 ? 'BUY' : 'SELL';
  let planZone = hitZone;
  const inZone = !!hitZone;
  if (!planZone && ['REVERSAL', 'CONTINUATION', 'PULLBACK'].includes(scenario)) {
    const cands = allZones.filter(z => {
      const mid = (z.low + z.high) / 2;
      if (wantDir && z.dir !== wantDir) return false;
      if (Math.abs(mid - price) > atrEntry * 4) return false;
      return z.dir === 'BUY' ? mid <= price : mid >= price;
    }).sort((x, y) => Math.abs((x.low + x.high) / 2 - price) - Math.abs((y.low + y.high) / 2 - price));
    planZone = cands[0] || null;
  }
  if (scenario !== 'NONE' && planZone) {
    const dir = planZone.dir;
    const entryRaw = inZone ? price : (planZone.low + planZone.high) / 2;
    const slRaw = dir === 'BUY'
      ? Math.min(entryRaw - atrEntry * InpATRMultSL, planZone.low - atrEntry * 0.25)
      : Math.max(entryRaw + atrEntry * InpATRMultSL, planZone.high + atrEntry * 0.25);
    const risk = Math.abs(entryRaw - slRaw);
    const sg = dir === 'BUY' ? 1 : -1;
    const entry = Number(entryRaw.toFixed(2));
    const sl = Number(slRaw.toFixed(2));
    const tp1 = Number((entryRaw + sg * risk * 1.0).toFixed(2));
    const tp2 = Number((entryRaw + sg * risk * 1.5).toFixed(2));
    const tp3 = Number((entryRaw + sg * risk * InpRR).toFixed(2));
    setup = {
      symbol,
      mode: isIntra ? 'intraday' : 'scalping',
      style: isIntra ? 'Intraday' : 'Scalping',
      zoneTf: areaTf.toUpperCase(),
      confirmTf: entryTf.toUpperCase(),
      scenario,
      shiftTag: lastEventType,
      signal: dir,
      orderType: 'LIMIT',
      inZone,
      pending: !inZone,
      orderLabel: `${dir}${inZone ? '' : ' LIMIT'} ${planZone.kind}`,
      entry, sl, origSl: sl, tp1, tp2, tp3,
      zoneLow: Number(planZone.low.toFixed(2)),
      zoneHigh: Number(planZone.high.toFixed(2)),
      zoneLabel: `${planZone.tf} ${planZone.kind}`,
      reason: `SMC_ICT_EA [${scenario}]: ${planZone.tf} ${planZone.kind} (${__autoFmtPrice(planZone.low, symbol)}–${__autoFmtPrice(planZone.high, symbol)}) | ${inZone ? 'harga sudah di zona' : 'menunggu harga retest ke zona'} | Swings: ${swings.length} | OB: ${freshObs.length} | FVG: ${fvgs.length} | Sweep: ${sweeps.length} | SL (${__autoFmtPrice(risk, symbol)}) RR 1:${InpRR}.`,
    };
  }

  const refSlice = areaRows.slice(-40);
  const rangeHigh = Math.max(...refSlice.map(c => c.h));
  const rangeLow = Math.min(...refSlice.map(c => c.l));
  const rangeEq = (rangeHigh + rangeLow) / 2;
  const pdPos = rangeHigh > rangeLow ? ((price - rangeLow) / (rangeHigh - rangeLow)) * 100 : 50;

  const scenarios = [
    { name: 'Reversal', dir: sweeps[0] ? (sweeps[0].bullishSweep ? 'BUY' : 'SELL') : 'ALL', scenario: 'REVERSAL', state: scenario === 'REVERSAL' ? 'READY' : (sweeps.length > 0 ? 'FORMING' : 'SCAN'), passed: (sweeps.length > 0 ? 1 : 0) + (freshObs.length > 0 ? 1 : 0), total: 2, missing: [...(sweeps.length ? [] : ['Liquidity Sweep']), ...(freshObs.length ? [] : ['Fresh OB'])] },
    { name: 'Continuation', dir: bosDir === 1 ? 'BUY' : bosDir === -1 ? 'SELL' : 'ALL', scenario: 'CONTINUATION', state: scenario === 'CONTINUATION' ? 'READY' : (bosDir !== 0 ? 'FORMING' : 'SCAN'), passed: (bosDir !== 0 ? 1 : 0) + (allZones.length > 0 ? 1 : 0), total: 2, missing: [...(bosDir !== 0 ? [] : ['BOS']), ...(allZones.length ? [] : ['OB/FVG'])] },
    { name: 'Pullback', dir: hitZone ? hitZone.dir : 'ALL', scenario: 'PULLBACK', state: scenario === 'PULLBACK' ? 'READY' : (allZones.length > 0 ? 'FORMING' : 'SCAN'), passed: allZones.length > 0 ? 1 : 0, total: 1, missing: allZones.length ? [] : ['OB/FVG Retest'] },
    { name: 'Sideways', dir: 'ALL', scenario: 'SIDEWAYS', state: trendDir === 0 ? 'FORMING' : 'SCAN', passed: trendDir === 0 ? 1 : 0, total: 1, missing: trendDir === 0 ? [] : ['Range Market'] },
  ];

  return {
    ok: true,
    symbol,
    mode: isIntra ? 'intraday' : 'scalping',
    zoneTf: areaTf.toUpperCase(),
    confirmTf: entryTf.toUpperCase(),
    htfTrend: trendDir === 1 ? 'BULLISH' : trendDir === -1 ? 'BEARISH' : 'SIDEWAYS',
    pdPos: Number(pdPos.toFixed(1)),
    rangeHigh: Number(rangeHigh.toFixed(2)),
    rangeLow: Number(rangeLow.toFixed(2)),
    rangeEq: Number(rangeEq.toFixed(2)),
    stats: { swings: swings.length, obs: freshObs.length, fvgs: fvgs.length, sweeps: sweeps.length, bos: hasBos, choch: hasChoch, lastEvent: lastEventType, lastBreakPrice: lastBreakPrice != null ? Number(lastBreakPrice.toFixed(2)) : null, atr: Number(atrEntry.toFixed(2)), rr: InpRR, atrMultSl: InpATRMultSL },
    candles: entryRows.slice(-90),
    zones: allZones,
    events,
    setup,
    setups: setup ? [setup] : [],
    candidatesCount: setup ? 1 : 0,
    scenarios,
    status: setup ? 'SETUP' : (scenario !== 'NONE' ? 'FORMING' : 'SCANNING'),
    updatedAt: Date.now(),
  };
}


// Mesin bot server = evaluateBotAlgo yang sama dengan tab Bot (area kuat
// skor >=70 sinyal utama; selain itu Kandidat Pantulan Terdekat berlabel
// jujur ikut disiarkan agar client tidak berjam-jam kosong). Menggantikan
// __autoAnalyzeDualMode lama untuk pembuatan sinyal server/push.
async function __autoAnalyzeAlgo(symbol, mode) {
  const isIntra = String(mode || 'scalping').toLowerCase() === 'intraday';
  const style = isIntra ? 'Intraday' : 'Scalping';
  const [d1m, d5m, d15m, d1h, d4h] = await Promise.all([
    // v326 scalping base final perlu 400 candle M1/M5 tertutup (zona umur
    // maks 24 jam + ATR saat zona lahir, jendela sama backtest); intraday 100.
    __autoFetchCandlesDiag(symbol, '1m', isIntra ? 100 : 400), __autoFetchCandlesDiag(symbol, '5m', isIntra ? 100 : 400),
    __autoFetchCandlesDiag(symbol, '15m', 100), __autoFetchCandlesDiag(symbol, '1h', 100),
    __autoFetchCandlesDiag(symbol, '4h', 100),
  ]);
  const m1 = d1m.rows, m5 = d5m.rows, m15 = d15m.rows, h1 = d1h.rows, h4 = d4h.rows;
  const candleCounts = { m1: m1.length, m5: m5.length, m15: m15.length, h1: h1.length, h4: h4.length };
  const candleDiag = 'candle m1=' + m1.length + ' m5=' + m5.length + ' m15=' + m15.length + ' h1=' + h1.length + ' h4=' + h4.length
    + ' (perlu >=30 bias/zona/struktur) sumber ' + [d1m.source, d5m.source, d15m.source, d1h.source, d4h.source].filter((v, i, a) => a.indexOf(v) === i).join('/');
  const trig = isIntra ? m15 : m1;
  const last = trig[trig.length - 1] || m5[m5.length - 1] || m15[m15.length - 1];
  const price = last ? Number(last.c) : 0;
  if (!(price > 0)) return { ok: false, status: 'LOADING', style, reason: 'Harga/candle server kosong: ' + candleDiag, candleCounts, price: null, priceAt: Date.now(), setup: null };
  const verdict = evaluateBotAlgo({ style, symbol, candles: { m1, m5, m15, h1, h4 }, price, pip: __autoPipSize(symbol) });
  // v323 satu server: hasil non-sinyal (WAIT_STRUCTURE scalping / LOADING)
  // ikut diterbitkan ke status.perPair agar panel semua user menampilkan
  // checklist + alasan menunggu yang sama dari server, bukan hitungan lokal.
  if (!verdict.ok) return { ok: false, status: verdict.status || 'LOADING', style, reason: (verdict.status === 'WAIT_STRUCTURE' || verdict.status === 'WAIT_HTF') ? verdict.reason : (verdict.reason || 'Data candle belum cukup') + ' · ' + candleDiag, candleCounts, area: verdict.area || null, momentum: verdict.momentum || null, trigger28: verdict.trigger28 || null, nowCheck: verdict.nowCheck || null, ltf: verdict.ltf || null, htfWall: verdict.htfWall || null, biasDir: verdict.biasDir || 0, structDir: verdict.structDir || 0, structEvent: verdict.structEvent || null, biasTf: verdict.biasTf || (isIntra ? 'H4' : 'M15'), structTf: verdict.structTf || (isIntra ? 'H1' : 'M5'), tfHierarchy: verdict.tfHierarchy || (isIntra ? 'H4>H1>M15' : 'M15>M5>M1'), price, priceAt: Date.now(), setup: null };
  const dec = symbol === 'BTCUSD' || symbol === 'ETHUSD' || symbol === 'XAUUSD' ? 2 : 5;
  const r = v => Number(Number(v).toFixed(dec));
  const area = verdict.area || {};
  const setup = {
    symbol, mode: isIntra ? 'intraday' : 'scalping', style,
    zoneTf: isIntra ? 'H1' : 'M5', confirmTf: isIntra ? 'M15' : 'M1',
    biasTf: isIntra ? 'H4' : 'M15', structTf: isIntra ? 'H1' : 'M5',
    tfHierarchy: isIntra ? 'H4>H1>M15' : 'M15>M5>M1',
    scenario: isIntra ? null : (verdict.scenario || null), scenarioLabel: isIntra ? null : (verdict.scenarioLabel || null), scenarioDistAtr: verdict.scenarioDistAtr != null ? verdict.scenarioDistAtr : null, candidate: !!verdict.candidate, expireMs: verdict.expireMs || null, ltf: verdict.ltf || null,
    basePattern: isIntra ? null : (verdict.basePattern || null), basePatternLabel: isIntra ? null : (verdict.basePatternLabel || null),
    strategy: isIntra ? null : (verdict.strategy || null), strategyLabel: isIntra ? null : (verdict.strategyLabel || null),
    tpExitR: verdict.tpExitR || null, tpFullExit: !!verdict.tpFullExit, baseZone: verdict.baseZone || null, htfWall: verdict.htfWall || null, zonePick: verdict.zonePick || null,
    setupLabel: verdict.setupLabel || (verdict.candidate ? 'Kandidat Pantulan Terdekat' : 'Area Kuat'), signal: verdict.signal,
    execution: verdict.execution, orderType: verdict.orderType,
    orderLabel: (verdict.setupLabel ? verdict.setupLabel + ' · ' : verdict.candidate ? 'Kandidat Pantulan Terdekat · ' : '') + (verdict.execution === 'NOW' ? verdict.signal + ' NOW' : verdict.signal + ' LIMIT'),
    inZone: verdict.execution === 'NOW', pending: verdict.execution !== 'NOW',
    entry: r(verdict.entry), sl: r(verdict.sl), origSl: r(verdict.sl),
    tp1: r(verdict.tp1), tp2: r(verdict.tp2), tp3: r(verdict.tp3),
    zoneLow: area.lo != null ? r(area.lo) : r(verdict.entry),
    zoneHigh: area.hi != null ? r(area.hi) : r(verdict.entry),
    zoneLabel: area.label || ((verdict.candidate ? 'Kandidat Pantulan Terdekat ' : 'Bot Area Kuat ') + style),
    area: verdict.area || null, momentum: verdict.momentum || null, nowCheck: verdict.nowCheck || null, trigger28: verdict.trigger28 || null,
    distPips: area.distPips != null ? area.distPips : null, distAtr: area.distAtr != null ? area.distAtr : null,
    atrStruct: verdict.atrStruct || null, maxDistAtr: verdict.maxDistAtr || area.maxDistAtr || null, price,
    score: area.score != null ? area.score : null, conviction: verdict.conviction,
    biasDir: verdict.biasDir || 0, structDir: verdict.structDir || 0, structEvent: verdict.structEvent || null,
    ai: false, source: 'bot-algorithm', reason: verdict.reason,
  };
  return { ok: true, status: 'SIGNAL', style, setup, candleCounts, candleDiag, price, priceAt: Date.now(), biasDir: setup.biasDir, structDir: setup.structDir, structEvent: setup.structEvent, momentum: setup.momentum, nowCheck: setup.nowCheck, ltf: setup.ltf, area: setup.area };
}

async function __autoSendExternalPush(title, body, data, emails) {
  const appId = (process.env.ONESIGNAL_APP_ID || '').trim();
  const restKey = (process.env.ONESIGNAL_REST_KEY || '').trim();
  if (!appId || !restKey) return { ok: false, skipped: true, msg: 'ONESIGNAL_APP_ID / ONESIGNAL_REST_KEY belum diisi.' };
  if (Array.isArray(emails) && !emails.length) return { ok: true, skipped: true, msg: 'Tidak ada user dengan pair ini.' };
  const isV2 = restKey.startsWith('os_v2_');
  const authHeader = (isV2 ? 'Key ' : 'Basic ') + restKey;
  const endpoint = isV2 ? 'https://api.onesignal.com/notifications?c=push' : 'https://onesignal.com/api/v1/notifications';
  try {
    const r = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8', authorization: authHeader },
      body: JSON.stringify({
        app_id: appId,
        target_channel: 'push',
        ...(Array.isArray(emails) ? { include_aliases: { external_id: emails } } : { included_segments: ['Subscribed Users'] }),
        headings: { en: title, id: title },
        contents: { en: body, id: body },
        data: data || {},
      }),
    });
    const text = await r.text();
    let json = null; try { json = JSON.parse(text); } catch {}
    return { ok: r.ok, status: r.status, response: json || text.slice(0, 300) };
  } catch (e) { return { ok: false, error: String((e && e.message) || e) }; }
}

async function __autoSignalTestPushHandler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : (req.body || {});
  const isAdmin = typeof __xAdmin === 'function' && __xAdmin(req);
  if (isAdmin) {
    const title = String(b.title || 'Signal Z XAUUSD [TEST]').slice(0, 120);
    const body = String(b.body || 'Koneksi OneSignal Alu Signal Z berhasil! Push otomatis siap digunakan.').slice(0, 500);
    const result = await __autoSendExternalPush(title, body, { type: 'TEST_PUSH' });
    return res.status(200).json(result);
  }
  // Per-user: hanya ke email login sendiri (sistem login email yang ada),
  // rate-limit 1x/60 detik per email. Tanpa admin code di frontend.
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return res.status(401).json({ ok: false, msg: 'Login dulu untuk tes notifikasi.' });
  const rlKey = 'auto_bot_testpush_rl:' + email;
  const last = Number(await __autoKvGet(rlKey)) || 0;
  if (Date.now() - last < 60000) return res.status(429).json({ ok: false, msg: 'Tunggu 60 detik sebelum tes lagi.' });
  await __autoKvSet(rlKey, Date.now(), 120);
  const result = await __autoSendExternalPush(
    '🔔 Tes Notifikasi ALUSignalZ',
    'Push server aktif. Sinyal bot akan muncul seperti ini walau aplikasi ditutup.',
    { type: 'TEST_PUSH', url: '/?tab=bot' }, [email]);
  return res.status(200).json({ ...result, to: 'self' });
}
async function __autoPushNotice(title, body, meta) {
  const now = Date.now();
  const item = { id: now, title: String(title || '').slice(0, 120), body: String(body || '').slice(0, 1000), meta: meta || {}, created_at: new Date(now).toISOString() };
  try {
    let notices = await __autoKvGet('notices:list');
    if (!Array.isArray(notices)) notices = [];
    notices.unshift({ id: item.id, title: item.title, body: item.body, created_at: item.created_at });
    await __autoKvSet('notices:list', notices.slice(0, 50));
  } catch {}
  try {
    let q = await __autoKvGet(__AUTO_NOTIFS_KEY);
    if (!Array.isArray(q)) q = [];
    q.unshift(item);
    await __autoKvSet(__AUTO_NOTIFS_KEY, q.slice(0, 40), 7 * 86400);
  } catch {}
  let targets = null;
  try { targets = await __autoTargetEmails(meta); } catch {}
  await __autoSendExternalPush(item.title, item.body, meta, targets);
}

const __AUTO_USERS_KEY = 'auto_bot_users_v2';
async function __autoGetUsers() {
  const u = await __autoKvGet(__AUTO_USERS_KEY);
  return Array.isArray(u) ? u : [];
}
// null = registry kosong (perilaku lama: broadcast ke semua), array = hanya user dengan pair/mode cocok
async function __autoTargetEmails(meta) {
  const allUsers = await __autoGetUsers();
  // v330 ON/OFF bot per user: push hanya user bot ON (enabled/botOn)
  // yang juga AUTO SERVER push ON. Registry warisan tanpa field
  // botOn/autoPush mengikuti enabled lama. Registry ada tetapi tidak
  // ada yang eligible -> [] (tidak broadcast ke user yang botnya OFF);
  // broadcast lama hanya bila registry benar-benar kosong.
  const users = allUsers.filter(u => u && u.enabled && u.botOn !== false && u.autoPush !== false);
  if (!users.length) return allUsers.length ? [] : null;
  const sym = meta && meta.symbol ? String(meta.symbol).toUpperCase() : '';
  const mode = meta && meta.mode ? String(meta.mode) : '';
  const exclude = new Set(((meta && meta.excludeEmails) || []).map(e => String(e).trim().toLowerCase()));
  if (!sym) return users.map(u => u.email).filter(e => e && !exclude.has(String(e).trim().toLowerCase()));
  return users.filter(u => String(u.pair || 'XAUUSD').toUpperCase() === sym && (!mode || u.mode === 'both' || !u.mode || u.mode === mode)).map(u => u.email).filter(e => e && e !== 'global' && !exclude.has(String(e).trim().toLowerCase()));
}

// v306: potong saldo 1 per client AUTO SERVER yang pair/mode-nya cocok,
// tepat saat trigger entry server (LIMIT terisi / BUY-SELL NOW terbit).
// Kandidat/pending/cancel/diganti tidak sampai sini. Lifetime/unlimited
// tidak berkurang; saldo habis tidak dipotong dan dikeluarkan dari push
// trigger itu, sinyal berjalan tetap dipantau TP/SL. Idempotent per
// sinyal+client di botChargeOnce, jadi scan ulang/failover KV bot tidak
// memotong dobel. Gagal baca saldo = botChargePending, dicoba lagi scan
// berikutnya (bukan dipotong membabi buta).
async function __autoChargeTrigger(sig) {
  const out = { charged: [], exhausted: [], unlimited: [], retryable: false, targets: 0 };
  try {
    // v330: potong saldo hanya user yang botnya ON saat trigger;
    // bot OFF tidak dipotong walau sinyal server trigger untuk user lain.
    const users = (await __autoGetUsers()).filter(u => u && u.enabled && u.botOn !== false && u.email && u.email !== 'global'
      && String(u.pair || 'XAUUSD').toUpperCase() === sig.symbol
      && (!u.mode || u.mode === 'both' || u.mode === sig.mode));
    const seen = new Set();
    for (const u of users) {
      const em = String(u.email).trim().toLowerCase();
      if (!em || seen.has(em)) continue;
      seen.add(em); out.targets++;
      let client = null;
      try { client = await __botGetClient(em); } catch { out.retryable = true; continue; }
      if (!client || new Date(client.expires_at) <= new Date()) { out.exhausted.push(em); continue; }
      const r = await __botQuota.botChargeOnce(client, em, {
        signalId: sig.id, symbol: sig.symbol, mode: sig.mode, style: sig.style,
        signal: sig.signal, execution: sig.execution || 'LIMIT', entry: sig.entry, source: 'server',
      });
      if (r && r.retryable) out.retryable = true;
      else if (r && r.exhausted) out.exhausted.push(em);
      else if (r && r.unlimited) out.unlimited.push(em);
      else if (r && (r.charged || r.duplicate)) out.charged.push(em);
    }
  } catch (e) { out.retryable = true; out.error = String((e && e.message) || e).slice(0, 160); }
  sig.botChargePending = out.retryable;
  if (!out.retryable) sig.botChargeDone = true;
  // Feed hanya membawa hitungan, tidak pernah email client.
  sig.botCharge = { at: Date.now(), targets: out.targets, charged: out.charged.length, exhausted: out.exhausted.length, unlimited: out.unlimited.length };
  return out;
}
function pairNowActiveCheck(list, sym, mode) { return list.some(x => x && x.symbol === sym && x.mode === mode && ['PENDING','RUNNING'].includes(x.status)); }
// v323 satu server: snapshot status per pair+style dari SATU hasil scan
// server. Panel/checklist semua user membaca field ini (atau field sinyal
// kanonis bila ada sinyal aktif), tidak menghitung struktur sendiri.
// Setup yang belum terbit TIDAK dibawa sebagai sinyal di sini; hanya
// status + alasan + checklist strukturnya.
function __autoPerPairSnap(analysis, status, reason) {
  const a = analysis || {}, st = a.setup || null;
  return {
    status: status || a.status || 'LOADING',
    reason: String(reason != null ? reason : (a.reason || (st && st.reason) || '')).slice(0, 300),
    candleCounts: a.candleCounts || null,
    price: a.price != null ? a.price : (st && st.price != null ? st.price : null),
    priceAt: a.priceAt || Date.now(),
    biasDir: a.biasDir != null ? a.biasDir : (st ? st.biasDir || 0 : 0),
    structDir: a.structDir != null ? a.structDir : (st ? st.structDir || 0 : 0),
    structEvent: a.structEvent || (st && st.structEvent) || null,
    momentum: a.momentum || (st && st.momentum) || null,
    nowCheck: a.nowCheck || (st && st.nowCheck) || null,
    ltf: a.ltf || (st && st.ltf) || null,
    area: a.area || (st && st.area) || null,
    scenario: st ? (st.scenario || null) : (a.scenario || null),
    scenarioLabel: st ? (st.scenarioLabel || null) : (a.scenarioLabel || null),
    basePattern: st ? (st.basePattern || null) : (a.basePattern || null),
    basePatternLabel: st ? (st.basePatternLabel || null) : (a.basePatternLabel || null),
    strategy: st ? (st.strategy || null) : (a.strategy || null),
    strategyLabel: st ? (st.strategyLabel || null) : (a.strategyLabel || null),
    updatedAt: Date.now(),
  };
}
async function __autoBotScheduled(env) {
  if (env && typeof env === 'object') {
    for (const k of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL_BACKUP', 'KV_REST_API_TOKEN_BACKUP', 'UPSTASH_REDIS_REST_URL_BACKUP', 'UPSTASH_REDIS_REST_TOKEN_BACKUP', 'ONESIGNAL_APP_ID', 'ONESIGNAL_REST_KEY']) {
      if (env[k] && !process.env[k]) process.env[k] = String(env[k]);
    }
  }
  const nowMs = Date.now();
  const lockToken = `bot2:${nowMs}:${Math.random().toString(36).slice(2, 10)}`;
  let gotLock = await __autoKvSetNX(__AUTO_LOCK_KEY, lockToken, 90);
  // v304: lock macet dari scan yang crash/isolate mati tidak boleh
  // mengunci feed selamanya. Bila lock sibuk tetapi heartbeat sudah
  // basi >100 dtk (atau tidak ada), lock lama dianggap mati: hapus dan
  // coba ambil sekali lagi. Lock segar tetap dihormati.
  if (gotLock === false) {
    const prevSt = await __autoKvGet(__AUTO_STATUS_KEY);
    const prevAt = prevSt ? Number(prevSt.updatedAt || prevSt.lastRunAt) || 0 : 0;
    if (!prevAt || nowMs - prevAt > 100000) {
      try { await __autoKvRaw(['DEL', __AUTO_LOCK_KEY]); } catch {}
      gotLock = await __autoKvSetNX(__AUTO_LOCK_KEY, lockToken, 90);
    }
  }
  // Lock tidak didapat ATAU KV error (null): jangan scan tanpa lock,
  // scan bersamaan adalah sumber feed saling menimpa.
  if (gotLock !== true) return { ran: false, lockBusy: gotLock === false, kvError: gotLock === null, reason: gotLock === null ? 'KV tidak terbaca saat mengambil lock scan' : 'scan server lain sedang berjalan (lock segar)' };
  let __st = null;
  try {

  const cfg = (await __autoKvGet(__AUTO_GLOBAL_CFG_KEY)) || { enabled: true, mode: 'both' };
  __st = { lastRunAt: nowMs, updatedAt: nowMs, running: true, cfgEnabled: cfg.enabled !== false, kvOk: true, published: [], skipped: [], perPair: {}, error: null, version: 'v334-bot-scalp-internal', oneServer: true };
  const __saveStatus = async () => { __st.updatedAt = Date.now(); Object.assign(__st, __autoKvStatus()); try { await __autoKvSet(__AUTO_STATUS_KEY, __st, 7 * 86400); } catch {} };
  // v301: heartbeat ditulis di AWAL scan (bukan hanya akhir). Scan 6 pair
  // bisa berjalan lama; status lama membuat heartbeat tampak basi >4 mnt
  // dan feed kosong sesaat di tengah scan tanpa penjelasan.
  await __saveStatus();
  if (cfg.enabled === false) { __st.running = false; __st.skipped.push('cfg-off'); await __saveStatus(); return { ran: true }; }

  let list;
  try {
    list = await __autoKvGetStrict(__AUTO_ACTIVE_KEY);
  } catch (e) {
    // Baca feed gagal != feed kosong: batalkan scan, feed valid terakhir
    // dipertahankan, heartbeat mencatat error-nya secara jujur.
    __st.error = 'KV baca feed gagal: ' + String((e && e.message) || e);
    __st.skipped.push('kv-read-error'); __st.running = false;
    await __saveStatus();
    return { ran: true };
  }
  if (!Array.isArray(list)) list = [];
  let changed = false;
  // v323 satu server: tepat SATU sinyal aktif kanonis per pair+style untuk
  // semua user. Duplikat aktif warisan scan lama ditutup berlabel
  // DUPLICATE sebelum evaluasi trigger, agar tidak ada dua entry/SL/TP
  // (dan dua potongan kuota) untuk pair+style yang sama. Yang dipertahankan:
  // RUNNING > PENDING, area kuat > kandidat, tpStage lebih tinggi, terbaru.
  {
    const __rank = x => (x.status === 'RUNNING' ? 4 : 0) + (x.candidate ? 0 : 2) + ((x.tpStage || 0) > 0 ? 1 : 0);
    const __best = {};
    for (const x of list) {
      if (!x || !['PENDING', 'RUNNING'].includes(x.status)) continue;
      const k = x.symbol + '|' + x.mode, cur = __best[k];
      const __bothRunning = cur && x.status === 'RUNNING' && cur.status === 'RUNNING';
      if (!cur || __rank(x) > __rank(cur) || (__rank(x) === __rank(cur) && (__bothRunning ? (Number(x.ts) || 0) < (Number(cur.ts) || 0) : (Number(x.ts) || 0) > (Number(cur.ts) || 0)))) __best[k] = x;
    }
    for (const x of list) {
      if (!x || !['PENDING', 'RUNNING'].includes(x.status)) continue;
      if (__best[x.symbol + '|' + x.mode] === x) continue;
      // v324: dedupe scan tidak pernah menutup RUNNING (akar OP hilang
      // berlabel DUPLICATE yang disembunyikan riwayat sebagai VOID).
      // Hanya PENDING duplikat ditutup; RUNNING berakhir hanya
      // SL/MAX TP/BE/EXPIRED berlabel tercatat.
      if (x.status === 'RUNNING') continue;
      __autoCloseLabelled(x, 'DUPLICATE', 0, nowMs); changed = true;
      x.cancelReason = 'Duplikat PENDING pair+style ditutup: bot satu server hanya menerbitkan satu sinyal kanonis untuk semua user.';
    }
  }

  const priceCache = {};
  for (const sig of list) {
    if (!sig || !['PENDING', 'RUNNING'].includes(sig.status)) continue;
    if (!(sig.symbol in priceCache)) {
      priceCache[sig.symbol] = await __autoLivePrice(sig.symbol);
    }
    const px = priceCache[sig.symbol];
    if (!px) continue;
    const isBuy = sig.signal === 'BUY';
    if (sig.status === 'PENDING') {
      if (isBuy ? px <= sig.origSl : px >= sig.origSl) {
        __autoCloseLabelled(sig, 'CANCEL', 0, nowMs); changed = true;
        await __autoPushNotice(`⌛ Cancel [${sig.style}] ${sig.symbol}`, `Harga tembus SL sebelum limit tersentuh (${__autoFmtPrice(px, sig.symbol)}).`, { type: 'CANCEL', signalId: sig.id, symbol: sig.symbol, mode: sig.mode });
        continue;
      }
      // v318: entry tidak boleh keduluan market. Toleransi fill 12%
      // risiko dihapus; RUNNING hanya bila harga benar-benar menyentuh
      // entry (eps 0.5 pip untuk pembulatan tick).
      const tol = __autoPipSize(sig.symbol) * 0.5;
      if (isBuy ? (px <= sig.entry + tol && px > sig.origSl) : (px >= sig.entry - tol && px < sig.origSl)) {
        sig.status = 'RUNNING'; sig.filledTs = nowMs; changed = true;
        const __chgFill = await __autoChargeTrigger(sig);
        await __autoPushNotice(`✅ Entry Triggered [${sig.style}] ${sig.symbol}`, `${sig.orderLabel} aktif @ ${__autoFmtPrice(sig.entry, sig.symbol)} | SL ${__autoFmtPrice(sig.sl, sig.symbol)}${sig.strategyLabel ? '\n' + sig.strategyLabel : ''}${sig.basePatternLabel ? '\n' + sig.basePatternLabel : ''}${sig.scenarioLabel ? '\n' + sig.scenarioLabel : ''}`, { type: 'ENTRY', signalId: sig.id, symbol: sig.symbol, mode: sig.mode, excludeEmails: __chgFill.exhausted });
      } else if (sig.mode === 'scalping' && !sig.basePattern && sig.expireMs && (isBuy ? 1 : -1) * (px - sig.entry) > Math.max(0.8 * (Number(sig.atrStruct) || 0), 2 * Math.abs(sig.entry - sig.origSl))) {
        // v322 EA LTF: harga lanjut tanpa mantul melewati batas -> limit
        // batal berlabel, bot membaca struktur baru (tidak mengejar).
        __autoCloseLabelled(sig, 'BATAL-STRUKTUR', 0, nowMs); changed = true;
        sig.cancelReason = 'Harga lanjut tanpa mantul melewati batas limit pantulan; struktur LTF dibaca ulang dari awal.';
        await __autoPushNotice(`⌛ Batal-Struktur [${sig.style}] ${sig.symbol}`, `Harga lanjut tanpa mantul ke limit ${__autoFmtPrice(sig.entry, sig.symbol)}; menunggu struktur LTF baru.`, { type: 'BATAL_STRUKTUR', signalId: sig.id, symbol: sig.symbol, mode: sig.mode });
      } else if (nowMs - sig.ts > (sig.expireMs || (sig.candidate ? (sig.mode === 'intraday' ? __AUTO_PENDING_EXPIRE_MS : 50 * 60 * 1000) : __AUTO_PENDING_EXPIRE_MS))) {
        __autoCloseLabelled(sig, 'EXPIRED', 0, nowMs); changed = true;
        await __autoPushNotice(`⌛ Expired [${sig.style}] ${sig.symbol}`, `Limit ${__autoFmtPrice(sig.entry, sig.symbol)} tidak tersentuh.`, { type: 'EXPIRED', signalId: sig.id, symbol: sig.symbol, mode: sig.mode });
      }
      continue;
    }
    if (isBuy ? px <= sig.sl : px >= sig.sl) {
      const label = (sig.trailingSl && sig.trailingSl.active) ? 'TRAILING SL+' : sig.tpStage === 0 ? 'SL' : 'BE SL+';
      const pips = __autoCalcPips(sig, sig.sl);
      sig.hits = { ...(sig.hits || {}), sl: { at: nowMs, price: sig.sl } };
      __autoCloseLabelled(sig, label, pips, nowMs); changed = true;
      await __autoPushNotice(`${pips >= 0 ? '✅' : '🛑'} [${sig.style}] Hit ${label} ${__autoFmtPips(pips)}`, `${sig.symbol} ${sig.orderLabel} selesai di ${__autoFmtPrice(sig.sl, sig.symbol)}.`, { type: label, signalId: sig.id, symbol: sig.symbol, mode: sig.mode, pips });
      continue;
    }
    // v327/v329 TP exit penuh kedua strategi base (1,2R v329): kena sekali langsung
    // tutup MAX TP berlabel, tanpa push TP1/TP2 bertahap/geser BE.
    if ((sig.basePattern || sig.tpFullExit) && (isBuy ? px >= sig.tp1 : px <= sig.tp1)) {
      sig.tpStage = 3; changed = true;
      const hitAt = nowMs;
      sig.hits = { tp1: { at: hitAt, price: sig.tp1 }, tp2: { at: hitAt, price: sig.tp2 }, tp3: { at: hitAt, price: sig.tp3 }, sl: null };
      const pips = __autoCalcPips(sig, sig.tp1);
      __autoCloseLabelled(sig, 'MAX TP', pips, nowMs);
      await __autoPushNotice(`🏆 [${sig.style}] MAX TP ${String(sig.tpExitR || 1.2).replace('.', ',')}R ${__autoFmtPips(pips)}`, `${sig.symbol} ${sig.orderLabel}${sig.strategyLabel ? '\n' + sig.strategyLabel : ''}${sig.basePatternLabel ? '\n' + sig.basePatternLabel : ''}${sig.scenarioLabel ? '\n' + sig.scenarioLabel : ''}\nTP ${String(sig.tpExitR || 1.2).replace('.', ',')}R exit penuh selesai di ${__autoFmtPrice(sig.tp1, sig.symbol)}.`, { type: 'MAX_TP', signalId: sig.id, symbol: sig.symbol, mode: sig.mode, pips });
      continue;
    }
    // v330 Trailing SL+: 70% entry->TP1 tercapai -> SL kunci +10 pip
    // scalping / +20 pip intraday, push sekali, label di record server.
    const __trail = __autoMaybeTrailingSl(sig, px, nowMs);
    if (__trail) {
      changed = true;
      await __autoPushNotice(`🔒 [${sig.style}] TRAILING SL+ ${__autoFmtPips(__trail.lockPips)}`, `${sig.symbol} ${sig.orderLabel} sudah 70% menuju TP; SL terkunci di ${__autoFmtPrice(sig.sl, sig.symbol)} (+${__trail.lockPips} pip dari entry).`, { type: 'TRAILING_SL', signalId: sig.id, symbol: sig.symbol, mode: sig.mode, pips: __trail.lockPips });
    }
    for (const [lvl, price] of [[1, sig.tp1], [2, sig.tp2], [3, sig.tp3]]) {
      if (!(isBuy ? px >= price : px <= price) || (sig.tpStage || 0) >= lvl) continue;
      sig.tpStage = lvl; changed = true;
      const pips = __autoCalcPips(sig, price);
      if (lvl === 1) {
        const __be = Number(__autoBeSlPrice(sig).toFixed(2));
        if ((isBuy ? 1 : -1) * (__be - sig.sl) > 0) sig.sl = __be; // v330 BE tidak melemahkan TRAILING SL+ terkunci
        await __autoPushNotice(`✅ [${sig.style}] Hit TP 1 ${__autoFmtPips(pips)}`, `${sig.symbol} ${sig.orderLabel} → SL geser BE SL+ (${__autoFmtPrice(sig.sl, sig.symbol)}).`, { type: 'TP1', signalId: sig.id, symbol: sig.symbol, mode: sig.mode, pips });
      } else if (lvl === 2) {
        sig.sl = sig.tp1;
        await __autoPushNotice(`🎯 [${sig.style}] Hit TP 2 ${__autoFmtPips(pips)}`, `${sig.symbol} ${sig.orderLabel} → SL geser ke TP1 (${__autoFmtPrice(sig.sl, sig.symbol)}).`, { type: 'TP2', signalId: sig.id, symbol: sig.symbol, mode: sig.mode, pips });
      } else {
        __autoCloseLabelled(sig, 'MAX TP', pips, nowMs); changed = true;
        await __autoPushNotice(`🏆 [${sig.style}] MAX TP ${__autoFmtPips(pips)}`, `${sig.symbol} ${sig.orderLabel} selesai di MAX TP (${__autoFmtPrice(price, sig.symbol)}).`, { type: 'MAX_TP', signalId: sig.id, symbol: sig.symbol, mode: sig.mode, pips });
        break;
      }
    }
  }
  /* v301: simpan sekali di akhir scan agar feed tidak kosong sesaat di tengah scan (penutupan EXPIRED/CANCEL terlihat bersama penggantinya). */

  // v296: tidak ada lagi gap global sebelum scan. Scan selalu jalan;
  // gap anti-spam diperiksa per simbol+mode tepat sebelum terbit dan
  // hanya berlaku bila pair itu sudah punya sinyal aktif (feed pair
  // tidak kosong), jadi sinyal pertama tidak pernah tertahan gap.
  const baseModes = cfg.mode === 'scalping' ? ['scalping'] : cfg.mode === 'intraday' ? ['intraday'] : ['scalping', 'intraday'];
  const regUsers = (await __autoGetUsers()).filter(u => u && u.enabled);
  __st.registryEnabled = regUsers.length;
  // Feed bersifat global: server selalu memindai semua simbol+mode agar
  // feed tidak kosong hanya karena registry AUTO user menunjuk pair/mode
  // lain. Target push tetap hanya user yang pair/mode-nya cocok.
  const wanted = new Map();
  for (const p of __AUTO_SYMBOLS) wanted.set(p, new Set(baseModes));
  for (const [sym, modeSet] of wanted) {
    for (const mode of modeSet) {
      // v304: error satu pair tidak boleh membunuh seluruh scan (akar
      // feed kosong: satu ReferenceError menghentikan 6 pair sekaligus
      // dan daftar sinyal tidak pernah tersimpan).
      let __closedForReplace = null;
      try {
      // Anti-spam: satu sinyal aktif per simbol+mode. Kandidat pantulan yang
      // masih PENDING hanya diganti bila area kuat muncul; kandidat baru
      // tidak mengganti kandidat lama tiap menit.
      const pairKey = sym + '/' + mode;
      let activeSig = list.find(s => s && s.symbol === sym && s.mode === mode && ['PENDING', 'RUNNING'].includes(s.status));
      // v329 urutan MSS5 -> LIMIT utama: MSS5 aktif (buy/sell simetris)
      // yang harga-nya terlanjur masuk range entry-TP utama dibatalkan
      // berlabel CANCEL-MSS5 (pips apa adanya bila sudah entry) dan
      // LIMIT utama diterbitkan pada scan yang sama di bawah. Tanpa
      // ini MSS5 menahan satu-satunya slot aktif dan limit utama tidak
      // pernah muncul saat harga sampai zona.
      if (activeSig && mode === 'scalping' && activeSig.strategy === 'BASE_MSS5'
        && activeSig.baseZone && activeSig.baseZone.mainEntry != null && activeSig.baseZone.mainTp != null) {
        const __pxM = priceCache[sym];
        const __dirM = activeSig.signal === 'BUY' ? 1 : -1;
        const __dMain = __dirM * (__pxM - Number(activeSig.baseZone.mainEntry));
        const __rangeMain = __dirM * (Number(activeSig.baseZone.mainTp) - Number(activeSig.baseZone.mainEntry));
        if (__pxM > 0 && __rangeMain > 0 && __dMain <= __rangeMain) {
          const __pipsM = activeSig.status === 'RUNNING' ? __autoCalcPips(activeSig, __pxM) : 0;
          __autoCloseLabelled(activeSig, 'CANCEL-MSS5', __pipsM, nowMs); changed = true;
          activeSig.cancelReason = 'Harga masuk range entry-TP utama base ' + (activeSig.basePattern || '') + '; MSS5 batal berlabel, diganti LIMIT utama.';
          __closedForReplace = activeSig;
          __st.skipped.push(pairKey + ':cancel-mss5-masuk-range-utama');
          await __autoPushNotice(`⌛ CANCEL-MSS5 [${activeSig.style}] ${activeSig.symbol}`, `Harga masuk range entry-TP utama; MSS5 batal, diganti LIMIT utama base ${activeSig.basePattern || ''}.`, { type: 'CANCEL_MSS5', signalId: activeSig.id, symbol: activeSig.symbol, mode: activeSig.mode, pips: __pipsM });
          activeSig = null;
        }
      }
      // v302: sinyal RUNNING tidak diganggu; limit PENDING dievaluasi ulang
      // tiap scan mengikuti struktur berjalan (area terdekat terbaru).
      // v326 pending base final dipertahankan sampai entry tersentuh / SL
      // tembus sebelum fill / expire 60 menit (satu pending/aktif, anti
      // flip-flop). v331 pengecualian case pemilik 2026-12-31 11:48 WIB:
      // pending deep base jauh (harga lari 64,6 pip dari entry) tidak boleh
      // menahan slot bila ada zona base pantulan terdekat yang masih fresh
      // (umur <=2 jam, first-return) dan material lebih dekat (>=0,75xATR
      // M5 dan jaraknya <=60% jarak pending lama). Pending lama ditutup
      // berlabel DIGANTI-ZONA-DEKAT dan limit zona terdekat terbit scan
      // yang sama; tanpa zona seperti itu pending dipertahankan apa adanya.
      let __preAnalysis = null;
      if (activeSig && activeSig.status === 'PENDING' && mode === 'scalping' && activeSig.basePattern
        && activeSig.strategy === 'BASE_LIMIT') {
        try { __preAnalysis = await __autoAnalyzeAlgo(sym, mode); } catch (e) { __preAnalysis = null; }
        const __stN = __preAnalysis && __preAnalysis.setup;
        const __pxN = priceCache[sym] || (__stN && __stN.price) || 0;
        const __pipN = __autoPipSize(sym);
        const __oldDist = __pxN > 0 ? Math.abs(__pxN - Number(activeSig.entry)) : 0;
        const __newDist = __stN && __pxN > 0 ? Math.abs(__pxN - Number(__stN.entry)) : Infinity;
        const __atrN = Number(__stN && __stN.atrStruct) || Number(activeSig.atrStruct) || 0;
        const __nearerFresh = !!(__stN && __stN.strategy === 'BASE_LIMIT' && __stN.baseZone
          && Number(__stN.baseZone.baseStartT) !== Number(activeSig.baseZone && activeSig.baseZone.baseStartT)
          && __stN.zonePick && __stN.zonePick.fresh
          && __atrN > 0 && __oldDist - __newDist >= 0.75 * __atrN
          && __newDist <= __oldDist * 0.6);
        // v332 re-scanning pending (case pemilik 2026-12-31 12:00 WIB:
        // BUY LIMIT lama entry 3570.49 jarak 69,4 pip masih muncul padahal
        // harga 3577.43 sudah di atas TP/range). Pending base di-re-scan
        // TIAP scan server, tidak dipertahankan membabi buta sampai expire:
        // (a) harga masuk area/range lalu tidak menyentuh entry dan keluar
        // range entry-TP (melewati TP) -> batal berlabel
        // RESCAN-KELUAR-RANGE dan scan area baru pada scan yang sama
        // (setup MSS5/area baru dari __preAnalysis langsung diterbitkan di
        // bawah; tanpa setup valid status menunggu/watch MSS5, bukan
        // sinyal lama). (b) area baru yang lebih baik (zona terdekat fresh
        // material lebih dekat, atau MSS5 terkonfirmasi) mengganti pending
        // lama berlabel. Limit yang sudah aktif dan harga mendekat ke
        // entry (<20 pip menuju fill) TIDAK dibatalkan di depan entry;
        // syarat minimal 20 pip berlaku saat limit terbit (evaluator).
        const __dirR = activeSig.signal === 'BUY' ? 1 : -1;
        const __distR = __pxN > 0 ? __dirR * (__pxN - Number(activeSig.entry)) : 0;
        const __rangeR = __dirR * (Number(activeSig.tp1) - Number(activeSig.entry));
        if (__pxN > 0 && __rangeR > 0 && __distR > 0 && __distR <= __rangeR && !activeSig.rangeEnteredAt) {
          activeSig.rangeEnteredAt = nowMs; changed = true; // penanda pernah masuk range
        }
        const __exitedRange = !!(__pxN > 0 && __rangeR > 0 && __distR > __rangeR);
        const __mssNew = !!(__stN && __stN.strategy === 'BASE_MSS5' && __stN.baseZone
          && Number(__stN.baseZone.baseStartT) !== Number(activeSig.baseZone && activeSig.baseZone.baseStartT));
        if (__exitedRange || __mssNew) {
          const __labelR = __exitedRange ? 'RESCAN-KELUAR-RANGE' : 'DIGANTI-AREA-BARU';
          __autoCloseLabelled(activeSig, __labelR, 0, nowMs); changed = true;
          activeSig.cancelReason = __exitedRange
            ? 'Re-scan: harga masuk area/range entry-TP base ' + activeSig.basePattern + ' tanpa menyentuh limit entry '
              + __autoFmtPrice(activeSig.entry, sym) + ' lalu keluar range (harga ' + __autoFmtPrice(__pxN, sym)
              + ', jarak ' + Math.round(Math.abs(__distR) / __pipN * 10) / 10 + ' pip melewati TP '
              + __autoFmtPrice(activeSig.tp1, sym) + '); sinyal lama dibatalkan berlabel, bot re-scan area baru + watch MSS5.'
            : 'Re-scan: setup MSS5 area baru ' + __stN.basePattern + ' terkonfirmasi; pending limit lama base '
              + activeSig.basePattern + ' jarak ' + Math.round(__oldDist / __pipN * 10) / 10
              + ' pip diganti berlabel agar user tidak jenuh menunggu limit jauh.';
          __closedForReplace = activeSig;
          __st.skipped.push(pairKey + ':' + __labelR.toLowerCase());
          await __autoPushNotice(`🔄 ${__labelR} [${activeSig.style}] ${activeSig.symbol}`,
            activeSig.cancelReason, { type: __labelR.replace(/-/g, '_'), signalId: activeSig.id, symbol: activeSig.symbol, mode: activeSig.mode, pips: 0 });
          activeSig = null;
        } else if (!__nearerFresh) {
          __st.skipped.push(pairKey + ':pending-base');
          __st.perPair[pairKey] = { status: 'pending-base', reason: 'limit base ' + activeSig.basePattern + ' menunggu entry, expire 60 menit', signalId: activeSig.id, scenario: activeSig.scenario || null, scenarioLabel: activeSig.scenarioLabel || null, basePattern: activeSig.basePattern, basePatternLabel: activeSig.basePatternLabel || null, strategy: activeSig.strategy || null, strategyLabel: activeSig.strategyLabel || null, ltf: activeSig.ltf || null, biasDir: activeSig.biasDir || 0, structDir: activeSig.structDir || 0, structEvent: activeSig.structEvent || null, candleCounts: null, price: priceCache[sym] || null, priceAt: nowMs, updatedAt: nowMs };
          continue;
        }
        __autoCloseLabelled(activeSig, 'DIGANTI-ZONA-DEKAT', 0, nowMs); changed = true;
        activeSig.cancelReason = 'Pending deep base ' + activeSig.basePattern + ' jarak '
          + Math.round(__oldDist / __pipN * 10) / 10 + ' pip diganti zona pantulan terdekat fresh '
          + __stN.basePattern + ' jarak ' + Math.round(__newDist / __pipN * 10) / 10 + ' pip ('
          + (__stN.zonePick.label || 'skor jarak+kesegaran') + ').';
        __closedForReplace = activeSig;
        __st.skipped.push(pairKey + ':diganti-zona-dekat');
        await __autoPushNotice(`🔄 DIGANTI-ZONA-DEKAT [${activeSig.style}] ${activeSig.symbol}`,
          activeSig.cancelReason, { type: 'DIGANTI_ZONA_DEKAT', signalId: activeSig.id, symbol: activeSig.symbol, mode: activeSig.mode, pips: 0 });
        activeSig = null;
      }
      if (activeSig && activeSig.status !== 'PENDING') { __st.skipped.push(pairKey + ':aktif'); __st.perPair[pairKey] = { status: 'aktif', reason: 'sinyal berjalan sudah entry', signalId: activeSig.id, scenario: activeSig.scenario || null, scenarioLabel: activeSig.scenarioLabel || null, basePattern: activeSig.basePattern || null, basePatternLabel: activeSig.basePatternLabel || null, strategy: activeSig.strategy || null, strategyLabel: activeSig.strategyLabel || null, ltf: activeSig.ltf || null, biasDir: activeSig.biasDir || 0, structDir: activeSig.structDir || 0, structEvent: activeSig.structEvent || null, momentum: activeSig.momentum || null, nowCheck: activeSig.nowCheck || null, updatedAt: Date.now() }; continue; }
      let analysis = (typeof __preAnalysis !== 'undefined' && __preAnalysis) || null;
      try { if (!analysis) analysis = await __autoAnalyzeAlgo(sym, mode); }
      catch (e) { __st.error = String((e && e.message) || e); __st.skipped.push(pairKey + ':error'); __st.perPair[pairKey] = __autoPerPairSnap(null, 'error', __st.error); continue; }
      await __saveStatus(); // heartbeat progres per pair (v301)
      const st = analysis && analysis.setup;
      const counts = (analysis && analysis.candleCounts) || null;
      if (!st) {
        const reason = (analysis && analysis.reason) ? String(analysis.reason).slice(0, 200) : '';
        __st.skipped.push(pairKey + ':' + ((analysis && analysis.status) || 'LOADING') + (reason ? ' (' + reason + ')' : ''));
        __st.perPair[pairKey] = __autoPerPairSnap(analysis, (analysis && analysis.status) || 'LOADING', reason);
        continue;
      }
      let replacedDistance = false;
      let reversal = null;
      let dynamic = null;
      if (activeSig) {
        // v302 dinamis struktur berjalan: area lama tidak relevan/jauh atau
        // struktur baru terkonfirmasi -> diganti area terdekat terbaru pada
        // scan ini (arah sama atau reversal), NOW terkonfirmasi dipertahankan,
        // tanpa STANDBY/expiry dan tanpa ditahan gap/duplikat.
        dynamic = activeSig.status === 'RUNNING' ? null : botDynamicDecision(activeSig, st, st.price); // v324 RUNNING tidak diganti dinamis
        reversal = dynamic && dynamic.label === 'CANCEL-REVERSAL' ? dynamic : null;
        if (dynamic) {
          __autoCloseLabelled(activeSig, dynamic.label, 0, nowMs); __closedForReplace = activeSig;
          activeSig.cancelReason = dynamic.reason; activeSig.dynamic = dynamic; if (reversal) activeSig.reversal = reversal;
          if (st.price > 0) activeSig.distPips = Math.round(Math.abs(st.price - activeSig.entry) / __autoPipSize(sym) * 10) / 10;
          /* simpan ditunda ke akhir scan (v301) */
          __st.skipped.push(pairKey + ':' + dynamic.label.toLowerCase() + ' (' + dynamic.reason + ')');
        } else if (!activeSig.candidate) {
          // Area kuat pending tanpa reversal terkonfirmasi: pertahankan,
          // hanya label jarak diperbarui dari live scan ini.
          if (st.price > 0) {
            activeSig.distPips = Math.round(Math.abs(st.price - activeSig.entry) / __autoPipSize(sym) * 10) / 10;
            const atrK = Number(st.atrStruct) || Number(activeSig.atrStruct) || 0;
            if (atrK > 0) { activeSig.distAtr = Math.round(Math.abs(st.price - activeSig.entry) / atrK * 100) / 100; activeSig.atrStruct = atrK; }
            /* simpan ditunda ke akhir scan (v301) */
          }
          __st.skipped.push(pairKey + ':kuat-lama'); __st.perPair[pairKey] = { ...__autoPerPairSnap(analysis, 'kuat-lama', 'limit area kuat dipertahankan, belum ada reversal terkonfirmasi'), signalId: activeSig.id }; continue;
        }
        // v298: kandidat pending lama yang jarak entry-nya dari live kini
        // melewati batas v297 (scalping >3x / intraday >4x ATR struktur)
        // kedaluwarsa dan diganti kandidat terdekat baru pada scan ini.
        // Sinyal RUNNING tidak pernah diganti (tidak sampai sini).
        const atrNow = Number(st.atrStruct) || Number(activeSig.atrStruct) || 0;
        const maxDistNow = Number(st.maxDistAtr) || (mode === 'intraday' ? 4 : 3);
        const oldDistAtr = atrNow > 0 && st.price > 0 ? Math.abs(st.price - activeSig.entry) / atrNow : 0;
        if (!dynamic && activeSig.candidate && activeSig.status === 'PENDING' && oldDistAtr > maxDistNow + 0.5 && (nowMs - (Number(activeSig.ts) || 0) >= (mode === 'intraday' ? 30 * 60000 : 10 * 60000) || oldDistAtr > maxDistNow * 1.5)) {
          __autoCloseLabelled(activeSig, 'DIGANTI-JARAK', 0, nowMs); __closedForReplace = activeSig;
          activeSig.distPips = Math.round(Math.abs(st.price - activeSig.entry) / __autoPipSize(sym) * 10) / 10;
          activeSig.distAtr = Math.round(oldDistAtr * 100) / 100;
          /* simpan ditunda ke akhir scan (v301) */
          replacedDistance = true;
          __st.skipped.push(pairKey + ':diganti-jarak (' + oldDistAtr.toFixed(2) + 'x ATR > ' + maxDistNow + 'x ATR)');
        } else if (!dynamic && st.candidate) {
          // Kandidat lama masih dalam batas jarak: perbarui label jaraknya
          // dari harga live scan ini, lalu pertahankan.
          if (st.price > 0) {
            activeSig.distPips = Math.round(Math.abs(st.price - activeSig.entry) / __autoPipSize(sym) * 10) / 10;
            if (atrNow > 0) { activeSig.distAtr = Math.round(oldDistAtr * 100) / 100; activeSig.atrStruct = atrNow; }
            activeSig.maxDistAtr = maxDistNow;
            /* simpan ditunda ke akhir scan (v301) */
          }
          __st.skipped.push(pairKey + ':kandidat-lama'); __st.perPair[pairKey] = { ...__autoPerPairSnap(analysis, 'kandidat-lama', 'kandidat pending dalam batas jarak dipertahankan'), signalId: activeSig.id }; continue;
        }
        // Gap anti-spam per simbol+mode: hanya di sini, saat pair sudah
        // punya sinyal aktif dan sinyal sebelumnya benar-benar terbit.
        // Feed pair kosong (sinyal pertama) tidak pernah sampai sini.
        if (!replacedDistance && !dynamic) {
          const lastPublish = Number(await __autoKvGet(__AUTO_PUBLISH_GAP_PREFIX + sym + ':' + mode)) || 0;
          if (nowMs - lastPublish < __AUTO_MIN_GAP_MS) { __st.skipped.push(pairKey + ':gap-anti-spam'); __st.perPair[pairKey] = { ...__autoPerPairSnap(analysis, 'gap-anti-spam', 'jeda terbit per pair, kandidat lama dipertahankan'), signalId: activeSig.id }; continue; }
          __autoCloseLabelled(activeSig, 'REPLACED_STRONG', 0, nowMs); __closedForReplace = activeSig;
          /* simpan ditunda ke akhir scan (v301) */
        }
      }
      // v320 disiplin 28Des: kandidat baru (bukan area kuat/NOW/dynamic)
      // sesudah penutupan menunggu cooldown lama (menang/BE 5 mnt, SL 10
      // mnt). Kandidat tetap tampil di panel lokal; feed server
      // tidak memaksa sinyal tiap menit seperti sebelum 29 Des.
      if (st.candidate && st.execution !== 'NOW' && !dynamic && !replacedDistance) {
        const lastClosed = list.filter(x => x && x.symbol === sym && x.mode === mode && x.status === 'CLOSED' && x.closedTs)
          .sort((x,y)=>(y.closedTs||0)-(x.closedTs||0))[0];
        if (lastClosed && !pairNowActiveCheck(list, sym, mode)) {
          const cdMs = lastClosed.reason === 'SL' ? 10*60000 : 5*60000;
          const left = (Number(lastClosed.closedTs)||0) + cdMs - nowMs;
          if (left > 0 && ['SL','MAX TP','BE SL+','TRAILING SL+'].includes(lastClosed.reason)) {
            __st.skipped.push(pairKey + ':cooldown-28des'); __st.perPair[pairKey] = __autoPerPairSnap(analysis, 'cooldown-28des', 'cooldown kandidat sesudah ' + lastClosed.reason + ' sisa ' + Math.ceil(left/1000) + ' dtk (disiplin 28Des); area kuat/NOW tetap bisa terbit'); continue;
          }
        }
      }
      // v326 zona base yang sudah pernah menerbitkan sinyal (pending/
      // running/tertutup) tidak terbit ulang: first-return sudah terpakai,
      // sama inventaris backtest yang membuang zona saat sinyal terbit.
      if (st.basePattern && st.baseZone && list.some(s => s && s.symbol === st.symbol && s.mode === st.mode
        && s.basePattern === st.basePattern && s.baseZone
        && Number(s.baseZone.baseStartT) === Number(st.baseZone.baseStartT)
        // v329 pengecualian urutan: MSS5 zona yang sama yang dibatalkan
        // karena harga masuk range utama tidak memblokir LIMIT utamanya.
        && !(st.strategy === 'BASE_LIMIT' && s.strategy === 'BASE_MSS5' && s.status === 'CLOSED' && s.reason === 'CANCEL-MSS5')
        // v332 pengecualian re-scan: limit lama yang dibatalkan karena
        // keluar range / diganti area baru tidak memblokir setup MSS5
        // hasil re-scan pada scan yang sama.
        && !(s.status === 'CLOSED' && ['RESCAN-KELUAR-RANGE', 'DIGANTI-AREA-BARU', 'DIGANTI-ZONA-DEKAT'].includes(s.reason) && (Number(s.closedTs) || 0) >= nowMs - 60000))) {
        __st.skipped.push(pairKey + ':base-zona-terpakai');
        __st.perPair[pairKey] = __autoPerPairSnap(analysis, 'base-zona-terpakai', 'zona base ' + st.basePattern + ' sudah pernah menerbitkan sinyal, menunggu zona first-return berikutnya');
        continue;
      }
      const stPip = __autoPipSize(sym);
      const dupe = list.some(s => s && s.symbol === st.symbol && s.mode === st.mode && s.scenario === st.scenario
        && (s.execution || 'LIMIT') === (st.execution || 'LIMIT')
        && Math.abs((Number(s.zoneLow) || 0) - st.zoneLow) <= stPip * 3
        && nowMs - (Number(s.ts) || 0) < 60 * 60 * 1000);
      const pairNowActive = list.some(x => x && x.symbol === sym && x.mode === mode && ['PENDING', 'RUNNING'].includes(x.status));
      // v301: feed pair kosong tidak boleh ditahan duplikat 1 jam; kandidat
      // pantulan terdekat langsung terbit pada scan ini, tanpa standby.
      if (dupe && pairNowActive && !replacedDistance && !dynamic) { __st.skipped.push(pairKey + ':duplikat-1jam'); __st.perPair[pairKey] = __autoPerPairSnap(analysis, 'duplikat-1jam', 'zona sama dalam 1 jam; sinyal aktif kanonis dipertahankan'); continue; }
    const sig = {
      id: `BOT_${mode.toUpperCase()}_${st.symbol}_${nowMs}`,
      symbol: st.symbol, mode: st.mode, style: st.style,
      zoneTf: st.zoneTf, confirmTf: st.confirmTf, biasTf: st.biasTf || null, structTf: st.structTf || null, tfHierarchy: st.tfHierarchy || null, scenario: st.scenario || null, scenarioLabel: st.scenarioLabel || null, scenarioDistAtr: st.scenarioDistAtr != null ? st.scenarioDistAtr : null,
      basePattern: st.basePattern || null, basePatternLabel: st.basePatternLabel || null, strategy: st.strategy || null, strategyLabel: st.strategyLabel || null, tpExitR: st.tpExitR || null, tpFullExit: !!st.tpFullExit, baseZone: st.baseZone || null, zonePick: st.zonePick || null, htfWall: st.htfWall || null,
      signal: st.signal, execution: st.execution, orderType: st.orderType, orderLabel: st.orderLabel,
      entry: st.entry, sl: st.sl, origSl: st.origSl, tp1: st.tp1, tp2: st.tp2, tp3: st.tp3,
      zoneLow: st.zoneLow, zoneHigh: st.zoneHigh, zoneLabel: st.zoneLabel,
      candidate: !!st.candidate, setupLabel: st.setupLabel || null, distPips: st.distPips != null ? st.distPips : null, distAtr: st.distAtr != null ? st.distAtr : null,
      atrStruct: st.atrStruct || null, maxDistAtr: st.maxDistAtr || null,
      area: st.area || null, momentum: st.momentum || null, nowCheck: st.nowCheck || null, trigger28: st.trigger28 || null, expireMs: st.expireMs || null, ltf: st.ltf || null, score: st.score, conviction: st.conviction,
      biasDir: st.biasDir || 0, structDir: st.structDir || 0, structEvent: st.structEvent || null,
      dynamicFrom: dynamic ? { id: activeSig.id, signal: activeSig.signal, entry: activeSig.entry, label: dynamic.label, reason: dynamic.reason } : null,
      reversalFrom: reversal ? { id: activeSig.id, signal: activeSig.signal, entry: activeSig.entry, reason: reversal.reason } : null,
      ai: false, source: 'bot-algorithm',
      reason: (dynamic ? dynamic.reason + ' ' : '') + st.reason, tpStage: 0, status: st.execution === 'NOW' ? 'RUNNING' : 'PENDING',
      filledTs: st.execution === 'NOW' ? nowMs : null, ts: nowMs,
    };
    list.push(sig);
    __st.published.push(pairKey + (dynamic ? ':' + dynamic.label.toLowerCase() : sig.candidate ? ':kandidat' : ':kuat'));
    __st.perPair[pairKey] = { ...__autoPerPairSnap(analysis, dynamic ? 'terbit-' + dynamic.label.toLowerCase() : sig.candidate ? 'terbit-kandidat' : 'terbit-kuat', dynamic ? dynamic.reason : sig.orderLabel), signalId: sig.id };
    /* simpan ditunda ke akhir scan (v301) */
    // Timestamp gap ditulis hanya setelah sinyal benar-benar terbit.
    await __autoKvSet(__AUTO_PUBLISH_GAP_PREFIX + sym + ':' + mode, nowMs, 3600);
    // v306: BUY/SELL NOW adalah trigger entry saat terbit -> potong saldo
    // client AUTO yang cocok. LIMIT pending tidak dipotong di sini.
    const __chgNow = sig.execution === 'NOW' ? await __autoChargeTrigger(sig) : { exhausted: [] };
    await __autoPushNotice(
      `${dynamic ? '🔄 ' + dynamic.label + ' · ' : sig.setupLabel ? sig.setupLabel + ' · ' : sig.candidate ? 'Kandidat Pantulan Terdekat · ' : ''}${sig.execution === 'NOW' ? (sig.signal + ' NOW') : (sig.signal + ' LIMIT')} ${sig.symbol} [${sig.style}]`,
      `${sig.orderLabel} (${sig.zoneTf} → ${sig.confirmTf})${sig.strategyLabel ? '\n' + sig.strategyLabel : ''}${sig.basePatternLabel ? '\n' + sig.basePatternLabel : ''}${sig.scenarioLabel ? '\n' + sig.scenarioLabel : ''}\nEntry: ${__autoFmtPrice(sig.entry, sig.symbol)}\nSL: ${__autoFmtPrice(sig.sl, sig.symbol)}\n${sig.basePattern ? 'TP ' + String(sig.tpExitR || 1.2).replace('.', ',') + 'R exit penuh (TP1=TP2=MAX TP): ' + __autoFmtPrice(sig.tp1, sig.symbol) : 'TP1: ' + __autoFmtPrice(sig.tp1, sig.symbol) + ' | TP2: ' + __autoFmtPrice(sig.tp2, sig.symbol) + ' | Max TP: ' + __autoFmtPrice(sig.tp3, sig.symbol)}\n${sig.reason}`,
      { type: 'NEW_SIGNAL', signalId: sig.id, symbol: sig.symbol, mode: sig.mode, signal: sig, excludeEmails: __chgNow.exhausted }
    );
      } catch (e) {
        // v319: penutupan untuk pengganti tidak boleh berakhir feed kosong
        // diam-diam bila terbit pengganti gagal di scan yang sama; sinyal
        // lama dibuka kembali dan dicoba lagi scan berikutnya.
        if (__closedForReplace && !list.some(x => x && x.symbol === sym && x.mode === mode && ['PENDING', 'RUNNING'].includes(x.status))) {
          __closedForReplace.status = 'PENDING'; __closedForReplace.reason = null; __closedForReplace.closeLabel = null; __closedForReplace.closedTs = null; __closedForReplace.closedAt = null; __closedForReplace.pips = null;
        }
        const pairKeyErr = sym + '/' + mode;
        const msgErr = String((e && e.message) || e).slice(0, 200);
        __st.error = msgErr;
        __st.skipped.push(pairKeyErr + ':error (' + msgErr + ')');
        __st.perPair[pairKeyErr] = __autoPerPairSnap(null, 'error', msgErr);
        await __saveStatus();
      }
    }
  }
  // v306: trigger yang gagal baca saldo dicoba lagi di scan berikutnya.
  // Hanya sinyal berpenanda botChargePending (trigger v306), sinyal lama
  // sebelum patch tidak dipotong retroaktif.
  for (const sig of list) {
    if (sig && sig.status === 'RUNNING' && sig.botChargePending) { await __autoChargeTrigger(sig); changed = true; }
  }
  // v301: satu kali simpan di akhir; merge per id tetap menjaga sinyal
  // aktif scan lain, dan setiap penutupan tercatat berlabel di daftar.
  list = await __autoSaveActive(list);
  // Heartbeat jujur sesuai isi feed akhir: status 'dipertahankan/aktif'
  // tidak boleh tampil bila pair itu ternyata tidak punya sinyal aktif.
  for (const [pk, pp] of Object.entries(__st.perPair)) {
    const [psym, pmode] = pk.split('/');
    const has = list.some(x => x && x.symbol === psym && x.mode === pmode && ['PENDING', 'RUNNING'].includes(x.status));
    if (!has && ['kandidat-lama', 'kuat-lama', 'aktif', 'gap-anti-spam'].includes(pp.status)) {
      pp.status = 'kosong'; pp.reason = 'tidak ada sinyal aktif pair ini setelah scan; kandidat baru diterbitkan pada scan berikutnya';
    }
    pp.feedActive = has;
  }
  // v323: status.perPair selalu lengkap 3 pair x 2 style dan menunjuk id
  // sinyal kanonisnya, agar feed kosong tidak pernah diam-diam tanpa
  // status/alasan yang sama untuk semua user (mis. WAIT_STRUCTURE scalping
  // atau mode yang dimatikan konfigurasi global).
  for (const __sym of __AUTO_SYMBOLS) for (const __mode of ['scalping', 'intraday']) {
    const __pk = __sym + '/' + __mode;
    const __act = list.find(x => x && x.symbol === __sym && x.mode === __mode && ['PENDING', 'RUNNING'].includes(x.status)) || null;
    if (!__st.perPair[__pk]) {
      __st.perPair[__pk] = __autoPerPairSnap(null, __act ? 'aktif' : 'belum-scan',
        __act ? 'sinyal kanonis server aktif untuk semua user'
          : (baseModes.includes(__mode) ? 'scan server belum menghasilkan sinyal pair+style ini; scan berikutnya berjalan otomatis'
                                         : 'style ini nonaktif di konfigurasi bot server global'));
    }
    __st.perPair[__pk].signalId = __act ? __act.id : null;
    __st.perPair[__pk].feedActive = !!__act;
    __st.perPair[__pk].activeSignal = __act || null; // v329 record aktif penuh ikut status: garis entry/SL/TP tampil sama semua user walau daftar signals tertinggal
    if (__act) { __st.perPair[__pk].scenario = __act.scenario || null; __st.perPair[__pk].scenarioLabel = __act.scenarioLabel || null; __st.perPair[__pk].basePattern = __act.basePattern || null; __st.perPair[__pk].basePatternLabel = __act.basePatternLabel || null; __st.perPair[__pk].strategy = __act.strategy || null; __st.perPair[__pk].strategyLabel = __act.strategyLabel || null; __st.perPair[__pk].activeStatus = __act.status; }
  }
  __st.feedActive = list.filter(s => s && ['PENDING', 'RUNNING'].includes(s.status)).length;
  __st.running = false; __st.finishedAt = Date.now();
  await __saveStatus();
  // v305: snapshot berkala data bot (maks tiap 10 menit) ditulis ganda
  // ke utama+cadangan; failover ke cadangan memaksa snapshot segar.
  const __snap = await __autoMaybeSnapshot({ signals: list, status: __st, cfg }, __autoKvState.source === 'cadangan');
  if (__snap) { __st.kvSnapshotAt = __snap.exportedAt; await __saveStatus(); }
  __autoFeedCachePut(list, __st);
  return { ran: true, published: __st.published, feedActive: __st.feedActive, signals: list }; // v328: handler memakai record hasil scan ini juga, status terbit tidak boleh tampil tanpa entry/SL/TP
  } catch (e) {
    // v304: crash scan tetap menulis heartbeat jujur (running=false +
    // alasan spesifik), bukan status menggantung "running" selamanya.
    const msg = String((e && e.message) || e).slice(0, 200);
    if (__st) {
      __st.running = false; __st.finishedAt = Date.now(); __st.error = msg;
      __st.skipped.push('scan-error (' + msg + ')');
      try { await __autoKvSet(__AUTO_STATUS_KEY, __st, 7 * 86400); } catch {}
    }
    return { ran: false, scanError: msg, reason: 'scan server gagal: ' + msg };
  } finally {
    await __autoKvDelIfOwner(__AUTO_LOCK_KEY, lockToken);
  }
}

let __autoScanInFlight = false;
// v299: feed hanya pair+style yang dipilih user (?symbol=&mode=) dan
// satu sinyal aktif per pair+style (RUNNING > PENDING, area kuat >
// kandidat, lalu terbaru). Tanpa query, perilaku lama dipertahankan
// untuk pemanggil lain; sinyal pair lain tetap ada di server.
function __autoFilterFeed(signals, req) {
  const q = (req && req.query) || {};
  const sym = String(q.symbol || '').toUpperCase();
  const mode = String(q.mode || '').toLowerCase();
  let list = Array.isArray(signals) ? signals.slice() : [];
  if (__AUTO_SYMBOLS.includes(sym) && (mode === 'scalping' || mode === 'intraday')) {
    list = list.filter(x => x && x.symbol === sym && x.mode === mode);
  }
  const rank = x => (x.status === 'RUNNING' ? 4 : 0) + (x.candidate ? 0 : 2) + ((x.tpStage || 0) > 0 ? 1 : 0);
  const best = {};
  list.forEach(x => {
    if (!x || !['PENDING', 'RUNNING'].includes(x.status)) return;
    const k = x.symbol + '|' + x.mode, cur = best[k];
    const bothRunning = cur && x.status === 'RUNNING' && cur.status === 'RUNNING';
    if (!cur || rank(x) > rank(cur) || (rank(x) === rank(cur) && (bothRunning ? (Number(x.ts) || 0) < (Number(cur.ts) || 0) : (Number(x.ts) || 0) > (Number(cur.ts) || 0)))) best[k] = x;
  });
  // v324: filter feed tidak pernah menyembunyikan RUNNING (dulu RUNNING
  // non-kanonis hilang dari respons tanpa record penutupan). Hanya
  // PENDING non-kanonis yang disaring; kanonis = RUNNING tertua.
  return list.filter(x => !x || x.status === 'RUNNING' || !['PENDING'].includes(x.status) || best[x.symbol + '|' + x.mode] === x);
}
// v306: saldo bot client login + riwayat potongan trigger miliknya saja.
async function __autoBotQuotaFor(emailRaw) {
  const em = String(emailRaw || '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(em)) return null;
  try {
    const client = await __botGetClient(em);
    if (!client) return null;
    const st = await __botQuota.quotaStatus(client, em);
    const charges = await __botQuota.botChargeHistory(em, 10);
    const unlimited = st.limit === null;
    return {
      used: st.used != null ? Number(st.used) : null,
      limit: st.limit != null ? Number(st.limit) : null,
      remaining: unlimited ? null : Math.max(0, (Number(st.limit) || 0) - (Number(st.used) || 0)),
      unlimited, exhausted: !unlimited && st.ok === false, unknown: !!st.unknown,
      charges,
    };
  } catch { return { unknown: true, charges: [] }; }
}
// v323 satu server: trigger hanya dari sinyal kanonis server dan dipotong
// mesin server per user saat entry tersentuh (__autoChargeTrigger).
// Laporan trigger sinyal LOKAL (L_*) dari client lama DITOLAK agar tidak
// ada potongan untuk sinyal yang tidak diterbitkan server. GET tetap
// menyajikan saldo + riwayat potongan milik user itu sendiri.
async function __autoBotEntryChargeHandler(req, res) {
  if (req.method === 'GET') {
    const botQuota = await __autoBotQuotaFor(req.query && req.query.email);
    return res.status(200).json({ ok: !!botQuota, botQuota });
  }
  if (req.method !== 'POST') return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  return res.status(410).json({ ok: false, msg: 'Sinyal lokal dinonaktifkan (bot satu server): saldo hanya dipotong mesin server saat entry sinyal server tersentuh.' });
}
async function __autoBotSignalsHandler(req, res) {
  // v297: feed + heartbeat dibaca sebagai satu snapshot strict. Baca KV
  // gagal menyajikan snapshot valid terakhir (stale), bukan feed 0 dan
  // bukan klaim "belum ada heartbeat cron".
  let status = null, existing = null, readError = null;
  const botQuota = await __autoBotQuotaFor(req.query && req.query.email);
  try {
    status = await __autoKvGetStrict(__AUTO_STATUS_KEY);
    existing = await __autoKvGetStrict(__AUTO_ACTIVE_KEY);
  } catch (e) { readError = String((e && e.message) || e); }
  if (readError) {
    // v304: baca KV gagal bukan alasan menyajikan feed 0 + "scan
    // terakhir -". Coba satu scan server saat itu juga (scan mengambil
    // lock KV sendiri; bila KV memang mati, alasannya spesifik), lalu
    // baca ulang. Snapshot valid terakhir tetap disajikan bila ada.
    let scanRes = null;
    if (!__autoScanInFlight) {
      __autoScanInFlight = true;
      try { scanRes = await __autoBotScheduled(null); } catch (e) { scanRes = { ran: false, reason: 'scan server gagal: ' + String((e && e.message) || e) }; }
      __autoScanInFlight = false;
      try {
        status = await __autoKvGetStrict(__AUTO_STATUS_KEY);
        existing = await __autoKvGetStrict(__AUTO_ACTIVE_KEY);
        readError = null;
      } catch (e) { readError = String((e && e.message) || e); }
    }
    if (readError) {
      const c = __autoFeedCache;
      const reason = (scanRes && scanRes.reason) || ('KV feed tidak terbaca: ' + readError);
      return res.status(200).json({
        ok: true, stale: true, botQuota,
        signals: __autoFilterFeed(Array.isArray(c.signals) ? c.signals : [], req).reverse(),
        status: { ...(c.status || { perPair: {}, skipped: [] }), ...__autoKvStatus(), lastRunAt: (c.status && c.status.lastRunAt) || c.at || null, scanAttemptAt: Date.now(), reason, kvReadError: readError },
      });
    }
  }
  // Self-healing: bila cron dashboard tidak jalan (status basi >2 menit)
  // ATAU feed kosong tanpa sinyal aktif, buka feed memicu satu scan
  // server. Lock run + jeda heartbeat menjaga tidak ada scan tumpang
  // tindih dan membuka feed tidak membanjiri server.
  const q = (req && req.query) || {};
  const qSym = String(q.symbol || '').toUpperCase(), qMode = String(q.mode || '').toLowerCase();
  const pairEmpty = __AUTO_SYMBOLS.includes(qSym) && (qMode === 'scalping' || qMode === 'intraday')
    ? !(Array.isArray(existing) && existing.some(s => s && s.symbol === qSym && s.mode === qMode && ['PENDING', 'RUNNING'].includes(s.status)))
    : (!Array.isArray(existing) || !existing.some(s => s && ['PENDING', 'RUNNING'].includes(s.status)));
  const sinceRun = status && status.lastRunAt ? Date.now() - Number(status.lastRunAt) : Infinity;
  const sinceUpdate = status && (status.updatedAt || status.lastRunAt) ? Date.now() - Number(status.updatedAt || status.lastRunAt) : Infinity;
  const scanRunningFresh = !!(status && status.running && sinceUpdate < 60000);
  const stale = !status || !status.lastRunAt || sinceRun > 60000;
  const pendingSelected = Array.isArray(existing) && existing.some(s => s && s.symbol === qSym && s.mode === qMode && s.status === 'PENDING');
  // v301: heartbeat >60 dtk ATAU feed pair+style kosong memicu scan saat
  // feed dibuka, kecuali scan lain benar-benar sedang berjalan segar.
  let scanAttempt = null;
  if (!scanRunningFresh && (stale || pairEmpty || (pendingSelected && sinceUpdate > 20000)) && !__autoScanInFlight) {
    __autoScanInFlight = true;
    try { scanAttempt = await __autoBotScheduled(null); } catch (e) { scanAttempt = { ran: false, reason: 'scan server gagal: ' + String((e && e.message) || e) }; }
    __autoScanInFlight = false;
    try {
      status = (await __autoKvGetStrict(__AUTO_STATUS_KEY)) || status;
      existing = await __autoKvGetStrict(__AUTO_ACTIVE_KEY);
    } catch { /* pertahankan snapshot sebelum scan */ }
    // v328: baca KV sesudah scan bisa tertinggal dari status terbit
    // (kasus live 10:35 WIB: toast + status terbit-kuat tampil, feed
    // kosong, chart ENTRY — tanpa garis). Record hasil scan yang baru
    // saja jalan digabung per id agar sinyal aktif selalu ikut respons.
    if (scanAttempt && Array.isArray(scanAttempt.signals)) {
      const byId = new Map();
      for (const s of [...(Array.isArray(existing) ? existing : []), ...scanAttempt.signals]) if (s && s.id) byId.set(s.id, s);
      existing = [...byId.values()];
    }
    // v304: scan yang tidak jalan (lock segar/KV error/crash) alasannya
    // dicatat ke status agar feed kosong menampilkan sebab spesifik,
    // bukan "scan terakhir -".
    if (scanAttempt && scanAttempt.ran === false && scanAttempt.reason) {
      status = { ...(status || { perPair: {}, skipped: [] }), scanAttemptAt: Date.now(), reason: scanAttempt.reason };
    }
  }
  let signals = Array.isArray(existing) ? existing : [];
  // Scan/baca sesaat kosong tidak boleh mengosongkan feed yang barusan
  // punya sinyal aktif: sajikan snapshot valid terakhir maks 3 menit.
  // v319: guard per pair+style terpilih (bukan aktif pair lain) dan tahan
  // maks 10 menit; penutupan berlabel tercatat tetap diterima apa adanya
  // bersama alasan menunggu di status.
  const __sel = s => s && (!__AUTO_SYMBOLS.includes(qSym) || (s.symbol === qSym && s.mode === qMode));
  const hasActive = signals.some(s => __sel(s) && ['PENDING', 'RUNNING'].includes(s.status));
  const cacheHasActive = Array.isArray(__autoFeedCache.signals) && __autoFeedCache.signals.some(s => __sel(s) && ['PENDING', 'RUNNING'].includes(s.status));
  let staleFeed = false;
  const cacheRunningSel = Array.isArray(__autoFeedCache.signals) ? __autoFeedCache.signals.filter(c => __sel(c) && c.status === 'RUNNING') : [];
  const closureRecorded = Array.isArray(__autoFeedCache.signals) && __autoFeedCache.signals.some(c => __sel(c) && ['PENDING', 'RUNNING'].includes(c.status) && signals.some(x => x && x.id === c.id && x.status === 'CLOSED' && x.reason && (c.status !== 'RUNNING' || __AUTO_RUNNING_CLOSE_LABELS.includes(x.reason))));
  // v324: RUNNING cache ditahan tanpa batas 10 menit; PENDING perilaku lama.
  if (!hasActive && cacheHasActive && !closureRecorded && (cacheRunningSel.length > 0 || Date.now() - __autoFeedCache.at < 600000)) {
    signals = __autoFeedCache.signals;
    status = status || __autoFeedCache.status;
    if (cacheRunningSel.length) status = { ...(status || { perPair: {}, skipped: [] }), heldRunning: true, reason: 'RUNNING terakhir dipertahankan — menunggu konfirmasi penutupan berlabel (SL/MAX TP/BE/EXPIRED) dari server' };
    staleFeed = true;
  } else {
    __autoFeedCachePut(signals, status);
  }
  // Heartbeat satu sumber dengan feed: bila status KV belum ada tetapi
  // feed berisi sinyal, status disintesis dari sinyal terakhir, bukan
  // mengklaim cron belum jalan.
  if (!status && signals.length) {
    status = { lastRunAt: Math.max(...signals.map(s => Number(s && s.ts) || 0)) || null, perPair: {}, skipped: [], feedActive: signals.filter(s => s && ['PENDING', 'RUNNING'].includes(s.status)).length };
  }
  // v304: status tidak pernah null/kosong. Feed kosong selalu membawa
  // waktu percobaan scan + alasan spesifik pair terpilih.
  if (!status) {
    status = { lastRunAt: null, scanAttemptAt: Date.now(), perPair: {}, skipped: [], reason: (scanAttempt && scanAttempt.reason) || 'scan server belum menghasilkan sinyal untuk pair ini; scan berikutnya dipicu saat feed dibuka' };
  } else if (!status.lastRunAt && !status.reason) {
    status = { ...status, scanAttemptAt: status.scanAttemptAt || Date.now(), reason: (scanAttempt && scanAttempt.reason) || 'heartbeat scan belum tercatat; scan dipicu saat feed dibuka' };
  }
  // v323: status pair+style terpilih tidak pernah kosong diam-diam. Bila
  // heartbeat lama belum punya perPair untuk pilihan ini, sintesis jujur
  // dari isi feed + alasan scan, sama untuk semua user.
  status = { ...status, version: 'v334-bot-scalp-internal', oneServer: true, perPair: { ...(status.perPair || {}) } };
  if (__AUTO_SYMBOLS.includes(qSym) && (qMode === 'scalping' || qMode === 'intraday')) {
    const pk = qSym + '/' + qMode;
    const actSel = signals.find(s => s && s.symbol === qSym && s.mode === qMode && ['PENDING', 'RUNNING'].includes(s.status)) || null;
    if (!status.perPair[pk]) {
      status.perPair[pk] = __autoPerPairSnap(null, actSel ? 'aktif' : 'belum-scan',
        actSel ? 'sinyal kanonis server aktif untuk semua user'
               : (status.reason || 'scan server belum menghasilkan sinyal pair+style ini; scan berikutnya dipicu otomatis'));
    }
    if (actSel) status.perPair[pk] = { ...status.perPair[pk], signalId: actSel.id, feedActive: true, activeSignal: actSel, activeStatus: actSel.status, scenario: actSel.scenario || null, scenarioLabel: actSel.scenarioLabel || null, basePattern: actSel.basePattern || null, basePatternLabel: actSel.basePatternLabel || null, heldRunning: !!status.heldRunning && actSel.status === 'RUNNING' };
    if (!actSel && status.perPair[pk].feedActive) status.perPair[pk] = { ...status.perPair[pk], feedActive: false, activeSignal: null };
  }
  return res.status(200).json({ ok: true, stale: staleFeed, botQuota, signals: __autoFilterFeed(signals, req).reverse(), status: { ...status, ...__autoKvStatus() } });
}
async function __autoSignalLatestHandler(req, res) {
  const q = await __autoKvGet(__AUTO_NOTIFS_KEY);
  return res.status(200).json({ ok: true, items: Array.isArray(q) ? q : [] });
}
async function __autoSignalMapHandler(req, res) {
  try {
    const mode = String((req.query && req.query.mode) || 'scalping').toLowerCase() === 'intraday' ? 'intraday' : 'scalping';
    const rawSym = String((req.query && req.query.symbol) || __AUTO_SYMBOL).toUpperCase();
    const symbol = __AUTO_SYMBOLS.includes(rawSym) ? rawSym : 'XAUUSD';
    const map = await __autoAnalyzeDualMode(symbol, mode);
    if (!map) return res.status(200).json({ ok: false, msg: 'Data candle belum cukup.' });
    try { const algo = await __autoAnalyzeAlgo(symbol, mode); map.algoStatus = algo.status; map.algoReason = algo.reason || null; map.algoArea = algo.area || null; map.algoLtf = algo.ltf || null;
      // v323 satu server: hasil analisa per-request (algo.setup) BUKAN
      // sinyal dan tidak lagi disajikan sebagai plan/setup, agar user
      // yang membuka map di detik berbeda tidak melihat entry berbeda.
      // Plan satu-satunya = sinyal kanonis terbit di feed server di bawah.
      map.algoSetup = null;
      map.setup = null; map.setups = []; map.candidatesCount = 0;
      map.status = algo.status || (mode === 'scalping' ? 'WAIT_STRUCTURE' : 'SCANNING');
      map.waitReason = algo.reason || null;
    } catch {}
    // Sinyal aktif kanonis pair+style (satu untuk semua user, peringkat
    // sama dengan feed: RUNNING > PENDING, kuat > kandidat, terbaru).
    const list = (await __autoKvGet(__AUTO_ACTIVE_KEY)) || [];
    const active = __autoFilterFeed(Array.isArray(list) ? list : [], { query: { symbol, mode } })
      .find(s => s && s.symbol === symbol && s.mode === mode && ['PENDING', 'RUNNING'].includes(s.status)) || null;
    if (active) {
      map.activeSignal = active;
      map.setup = active; map.setups = [active]; map.candidatesCount = 1;
      map.status = 'SETUP'; map.waitReason = active.reason || null;
      if (active.ltf) map.algoLtf = active.ltf;
    }
    return res.status(200).json(map);
  } catch (e) {
    return res.status(200).json({ ok: false, msg: String((e && e.message) || e) });
  }
}
async function __autoSignalToggleHandler(req, res) {
  const emailRaw = String((req.query && req.query.email) || (req.body && req.body.email) || 'global').trim().toLowerCase();
  const key = `auto_bot_pref_v2:${emailRaw || 'global'}`;
  if (req.method === 'GET') {
    const pref = await __autoKvGet(key);
    return res.status(200).json({ ok: true, enabled: !!(pref && pref.enabled), botOn: pref && pref.botOn != null ? !!pref.botOn : !!(pref && pref.enabled), autoPush: pref && pref.autoPush != null ? !!pref.autoPush : !!(pref && pref.enabled), mode: (pref && pref.mode) || 'scalping', pair: (pref && pref.pair) || 'XAUUSD', tf: (pref && pref.tf) || '' });
  }
  if (req.method === 'POST') {
    const b = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    // v330 ON/OFF bot per user: botOn = saklar bot user (sinyal/garis/
    // toast di aplikasi + potong saldo saat trigger); autoPush = AUTO
    // SERVER pop-up di luar aplikasi. enabled (eligible server) =
    // botOn. Klien lama yang hanya mengirim enabled diperlakukan
    // botOn=autoPush=enabled seperti perilaku sebelumnya.
    const botOn = b.botOn != null ? !!b.botOn : !!b.enabled;
    const autoPush = b.autoPush != null ? !!b.autoPush : !!b.enabled;
    const enabled = botOn;
    const mode = ['scalping', 'intraday', 'both'].includes(b.mode) ? b.mode : 'scalping';
    const pair = __AUTO_SYMBOLS.includes(String(b.pair || '').toUpperCase()) ? String(b.pair).toUpperCase() : 'XAUUSD';
    const tf = ['1m', '5m', '15m', '30m', '1h', '4h'].includes(b.tf) ? b.tf : '';
    const rec = { enabled, botOn, autoPush, mode, pair, tf, updatedAt: Date.now() };
    await __autoKvSet(key, rec, 365 * 86400);
    // v305: indeks pref agar snapshot/migrasi ikut membawa pref per user.
    try {
      const idx = await __autoKvGet(__AUTO_PREF_INDEX_KEY);
      const arr = Array.isArray(idx) ? idx.filter(x => x !== emailRaw) : [];
      arr.push(emailRaw);
      await __autoKvSet(__AUTO_PREF_INDEX_KEY, arr.slice(-500), 365 * 86400);
    } catch {}
    if (emailRaw && emailRaw !== 'global') {
      let users = await __autoGetUsers();
      users = users.filter(u => u && u.email !== emailRaw);
      users.push({ email: emailRaw, enabled, botOn, autoPush, mode, pair, tf, updatedAt: rec.updatedAt });
      await __autoKvSet(__AUTO_USERS_KEY, users.slice(-500), 365 * 86400);
    }
    return res.status(200).json({ ok: true, enabled, botOn, autoPush, mode, pair, tf });
  }
  return res.status(405).json({ ok: false, msg: 'Method not allowed' });
}

const clientsHandler = __m['api/clients.js'].default;
const settingsHandler = __m['api/settings.js'].default;
const macroDashboardHandler = __m['api/generate.js'].macroDashboardHandler;
const macroReleasesHandler = __m['api/generate.js'].macroReleasesHandler;

const ROUTES = {
  '/api/candles': candlesHandler,
  '/api/login': loginHandler,
  '/api/user-info': userInfoHandler,
  '/api/generate': generateHandler,
  '/api/clients': clientsHandler,
  '/api/settings': settingsHandler,
  '/api/chart-indicator-ai': __xChartIndicatorAiHandler,
  '/api/notices': __xNoticesHandler,
  '/api/monitor': __xMonitorHandler,
  '/api/bot-signals': __autoBotSignalsHandler,
  '/api/bot-entry-charge': __autoBotEntryChargeHandler,
  '/api/bot-kv-snapshot': __autoBotKvSnapshotHandler,
  '/api/auto-signal/latest': __autoSignalLatestHandler,
  '/api/auto-signal/map': __autoSignalMapHandler,
  '/api/auto-signal/toggle': __autoSignalToggleHandler,
  '/api/auto-signal/test-push': __autoSignalTestPushHandler,
  '/api/activity': __xUserActivityHandler,
  '/api/activity/hit': __xUserActivityHandler,
  '/api/presence': __xPresenceHandler,
  '/api/trader-chat': __xTraderChatHandler,
  '/api/macro': macroDashboardHandler,
  '/api/macro-releases': macroReleasesHandler,
  '/api/push-key': __xPushDisabled,
  '/api/push-subscribe': __xPushDisabled,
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
    if (body && typeof body === 'object') delete body.__internalCron;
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
__exp.default = {
  async fetch(request, env) {
    if (env && typeof env === 'object') {
      for (const k of ['ONESIGNAL_APP_ID', 'ONESIGNAL_REST_KEY', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL_BACKUP', 'KV_REST_API_TOKEN_BACKUP', 'UPSTASH_REDIS_REST_URL_BACKUP', 'UPSTASH_REDIS_REST_TOKEN_BACKUP', 'ADMIN_CODE']) {
        if (typeof env[k] === 'string' && env[k]) process.env[k] = env[k];
      }
    }
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const handler = ROUTES[url.pathname];
    if (!handler) return new Response(JSON.stringify({ ok: false, error: 'endpoint tidak dikenal: ' + url.pathname }), { status: 404, headers: { ...CORS, 'content-type': 'application/json' } });
    const out = { status: 200, headers: { ...CORS }, payload: '' };
    try { await handler(await toReq(request, url), makeRes(out)); }
    catch (e) { out.status = 500; out.payload = JSON.stringify({ ok: false, error: String((e && e.message) || e).slice(0, 200) }); out.headers['content-type'] = 'application/json; charset=utf-8'; }
    return new Response(out.payload, { status: out.status, headers: out.headers });
  },
  async scheduled(event, env, ctx) {
    const job = __autoBotScheduled(env).catch(e => console.error('[auto-bot-v2]', e?.message));
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(job);
    else await job;
  },
};


return __exp;
})();
export default __m['src/index.js'].default;
