import zlib from 'node:zlib';
// Bundel Worker alusignalz (satu file). Dibuat otomatis dari paket worker_full.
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

const CACHE_TTL_MS = 60000;
const cache = new Map(); // email -> { t, client }

async function getClient(email) {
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
const TTL_MS = 10 * 60 * 1000;
let cache = { at: 0, items: [] };

const relTime = (t, now = Date.now()) => {
  if (!t) return '';
  const m = Math.max(0, Math.floor((now - t) / 60000));
  if (m < 1) return 'baru saja';
  if (m < 60) return 'sekitar ' + m + ' menit';
  const h = Math.floor(m / 60);
  if (h < 24) return 'sekitar ' + h + ' jam';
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

async function refresh() {
  try {
    const r = await fetch(`${BQ_NEWS}?maxResults=50`, {
      headers: { 'user-agent': 'AluSignalZ/1.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (!r.ok) return;
    const j = await r.json();
    const arr = Array.isArray(j) ? j : (j && Array.isArray(j.items) ? j.items : (j && Array.isArray(j.data) ? j.data : []));
    const items = arr.map(mapItem).filter(x => x.title && /^https?:\/\//.test(x.link));
    if (items.length) cache = { at: Date.now(), items: items.sort((a, b) => b.t - a.t) };
    else cache.at = Date.now() - TTL_MS + 60000;
  } catch {
    cache.at = Date.now() - TTL_MS + 60000;
  }
}

async function getNews({ source = '', limit = 20, force = false } = {}) {
  if (force || Date.now() - cache.at > TTL_MS) await refresh();
  const want = String(source || '').toLowerCase();
  const items = cache.items.filter(x => !want || want === 'semua' || String(x.src).toLowerCase() === want);
  const now = Date.now();
  return items.slice(0, Math.min(Math.max(limit, 1), 50)).map(x => ({ ...x, ago: relTime(x.t, now) }));
}

__exp.getNews = getNews;
return __exp;
})();
__m['lib/calendar.js'] = (() => {
const __exp = {};
// lib/calendar.js — kalender ekonomi dari Biquote (publik, tanpa key). Cache 15 menit.
// Sumber: https://biquote.io/api/calendar  (field: time UTC, currency, name, importance, forecast, previous, countryCode)
const BQ = 'https://biquote.io/api/calendar';
const TTL_MS = 15 * 60 * 1000;
const cache = new Map(); // key: importance -> { at, items }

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

async function fetchImportance(imp) {
  const hit = cache.get(imp);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.items;
  let items = hit ? hit.items : [];
  try {
    const r = await fetch(`${BQ}?importance=${encodeURIComponent(imp)}&limit=100`, {
      headers: { 'user-agent': 'AluSignalZ/1.0' },
      signal: AbortSignal.timeout(6000),
    });
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j)) {
        items = j.map(x => ({
          title: x.name || '',
          country: x.currency || x.countryCode || '',
          impact: x.importance ? x.importance.charAt(0).toUpperCase() + x.importance.slice(1) : '',
          t: Date.parse(x.time),
          forecast: x.forecast == null ? '' : String(x.forecast),
          previous: x.previous == null ? '' : String(x.previous),
          timeLabel: '',
        })).filter(x => Number.isFinite(x.t));
      }
    }
  } catch {}
  cache.set(imp, { at: Date.now(), items });
  return items;
}

async function getCalendar({ impact = 'High,Medium', currency = '', limit = 30 } = {}) {
  const imps = String(impact).split(',').map(s => s.trim().toLowerCase()).filter(Boolean);
  const want = new Set(imps.length ? imps : ['high']);
  const lists = await Promise.all([...want].map(fetchImportance));
  const cur = String(currency || '').toUpperCase();
  const now = Date.now();
  const seen = new Set();
  return lists.flat()
    .filter(x => !cur || x.country === cur)
    .filter(x => { const k = x.title + x.t + x.country; return seen.has(k) ? false : (seen.add(k), true); })
    .sort((a, b) => a.t - b.t)
    .slice(0, Math.min(Math.max(limit, 1), 100))
    .map(x => ({ ...x, wib: fmtWib(x.t), cd: countdown(x.t, now), upcoming: x.t > now }));
}

__exp.fmtWib = fmtWib;
__exp.countdown = countdown;
__exp.getCalendar = getCalendar;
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
const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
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
async function cacheGet(key) {
  const hit = memCache.get(key);
  if (hit && Date.now() < hit.exp) return hit.value;
  const raw = await kvCmd(['GET', key]);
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
  await kvCmd(['SET', key, JSON.stringify(rows), 'EX', String(Math.max(ttlSec * 4, 120))]);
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
};
const BINANCE_SYM = { BTCUSD: 'BTCUSDT', ETHUSD: 'ETHUSDT', BTCUSDT: 'BTCUSDT', ETHUSDT: 'ETHUSDT', SOLUSD: 'SOLUSDT', XRPUSD: 'XRPUSDT', BNBUSD: 'BNBUSDT' };
const SPREAD_HALF = { XAUUSD: 0.15, XAGUSD: 0.015, BTCUSD: 12, ETHUSD: 1.2, GBPJPY: 0.015, USDJPY: 0.01, EURUSD: 0.00008, GBPUSD: 0.0001 };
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
  const url = `${BQ_BASE}/${encodeURIComponent(sym)}/ohlc?interval=${BQ_IV[tfKey]}&limit=${Math.min(need + 5, 1000)}`;
  const d = await fetchJsonSafe(url, bqHeaders(), 5000);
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
  const qs = syms.map(x => 'symbols=' + encodeURIComponent(x)).join('&');
  const d = await fetchJsonSafe(`${BQ_BASE}/latest?${qs}`, bqHeaders(), 4000);
  const entries = Array.isArray(d) ? d : (d && d.symbol ? [d] : Object.values(d || {}));
  for (const e of entries) {
    if (!e || !e.symbol || e.stale === true) continue;
    const bid = Number(e.bid), ask = Number(e.ask);
    if (!(bid > 0)) continue;
    map.set(e.symbol, { symbol: e.symbol, bid, ask: ask > 0 ? ask : bid, t: Date.parse(e.timestamp) || Date.now() });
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
  const bqRows = await fetchBiquoteCandles(sym, tfKey, need).catch(() => []);
  if (bqRows.length >= 10) return { rows: bqRows, source: 'biquote-fallback' };
  if (!IS_CRYPTO(sym)) {
    const tlFirst = await fetchTickerLayerCandles(sym, tfKey, need);
    if (tlFirst.length >= 10) return { rows: tlFirst, source: 'tickerlayer-fallback' };
  }
  const bRows = await fetchBinanceCandles(sym, tfKey, need);
  if (bRows.length >= 10) return { rows: bRows, source: 'binance-fallback' };
  const tlRows = await fetchTickerLayerCandles(sym, tfKey, need);
  if (tlRows.length >= 10) return { rows: tlRows, source: 'tickerlayer-fallback' };
  const yRows = await fetchYahooCandles(sym, tfKey, need);
  if (yRows.length) return { rows: yRows, source: 'yahoo-fallback' };
  return { rows: bRows.length ? bRows : tlRows, source: 'fallback-partial' };
}
async function fetchFallbackLiveSnapshot(syms) {
  const now = Date.now();
  const out = [];
  const bqMap = await fetchBiquoteLive(syms).catch(() => new Map());
  for (const row of bqMap.values()) out.push(row);
  const rest = syms.filter(x => !bqMap.has(x));
  await Promise.all(rest.map(async sym => {
    let mid = null;
    if (BINANCE_SYM[sym]) {
      const bt = await fetchJsonSafe(`https://api.binance.com/api/v3/ticker/bookTicker?symbol=${BINANCE_SYM[sym]}`, {}, 3500);
      const bid = Number(bt && bt.bidPrice), ask = Number(bt && bt.askPrice);
      if (Number.isFinite(bid) && bid > 0) {
        out.push({ symbol: sym, bid, ask: Number.isFinite(ask) && ask > 0 ? ask : bid, t: now });
        return;
      }
    }
    const tl = await fetchTickerLayerCandles(sym, 'm1', 2);
    if (tl.length && tl[tl.length - 1].c > 0) {
      mid = tl[tl.length - 1].c;
    } else {
      const candidates = YAHOO_SYM[sym] || [`${sym}=X`];
      for (const ySym of candidates) {
        const yd = await fetchJsonSafe(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ySym)}?interval=1m&range=1d`, { 'User-Agent': 'Mozilla/5.0' }, 4000);
        const metaPx = Number(yd?.chart?.result?.[0]?.meta?.regularMarketPrice);
        if (Number.isFinite(metaPx) && metaPx > 0) { mid = metaPx; break; }
      }
    }
    if (Number.isFinite(mid) && mid > 0) {
      const half = SPREAD_HALF[sym] ?? mid * 0.0001;
      out.push({ symbol: sym, bid: Number((mid - half).toFixed(5)), ask: Number((mid + half).toFixed(5)), t: now });
    }
  }));
  return out;
}
const LIVE_TTL_MS = 1500;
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
        liveSnap = { exp: Date.now() + 2500, rows: fbRows, at: Date.now(), source: 'fallback-live' };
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
          extraLiveCache.set(r.symbol, { exp: Date.now() + 1500, row: item, at: Date.now() });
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
    return res.status(200).json({ ok: true, items, data: { items } });
  } catch (err) {
    return res.status(200).json({
      ok: true,
      data: { items: [] },
      note: err?.message || 'Gagal memuat berita',
    });
  }
}
async function handleCalendar(body, res) {
  try {
    const items = await getCalendar({ impact: body.impact, currency: body.currency, limit: body.limit });
    return res.status(200).json({ ok: true, items });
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
  const hit = await cacheGet(cacheKey);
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
    await cacheSet(cacheKey, fb.rows, TTL[canonInterval] || 60);
    return res.status(200).json({ ok: true, candles: fb.rows.slice(-lim), source: fb.source, stale: false });
  }
  const st = stale(cacheKey, lim, 'Menampilkan data terakhir yang valid.', 15);
  if (st) return res.status(200).json(st);
  await cacheSet(negKey, 1, 15);
  console.error('[candles] kosong', canon, tfKey, fxErr);
  return res.status(200).json({ ok: true, candles: [], source: 'empty', stale: true, err: fxErr || 'tidak ada data' });
}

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
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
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
    return res.status(200).json({ ok: true, status: c.status, expires_at: c.expires_at, email: c.email });
  } catch (err) {
    console.error('user-info error:', err);
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
  }
}


return __exp;
})();
__m['lib/quota.js'] = (() => {
const __exp = {};
// lib/quota.js — kuota signal per hari (zona WIB). Penyimpanan: Upstash REST (KV_REST_API_*).
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const DAY = 86400000, WIB = 7 * 3600000, TRIAL_DAYS = 30;

const wibDate = (ms = Date.now()) => new Date(ms + WIB).toISOString().slice(0, 10);
const wibWeekday = (ms = Date.now()) => new Date(ms + WIB).getUTCDay(); // 0=Min .. 6=Sab

// Hari trial dihitung dari (expires_at - 30 hari). Hari ke-1 = hari pertama.
function trialDay(expiresAt) {
  const start = new Date(expiresAt).getTime() - TRIAL_DAYS * DAY;
  return Math.floor((Date.parse(wibDate()) - Date.parse(wibDate(start))) / DAY) + 1;
}

// Aturan trial: hari 1=5, 2=4, 3=3, 4–7=2, 8–14=1, 15–30=0 (chart tetap aktif)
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
  if (client.status === 'trial') return trialLimit(trialDay(client.expires_at));
  return 0;
}

const msg = (lang, k, used, limit) => {
  const id = {
    none: 'Masa signal trial sudah habis. Akses Chart-Z tetap aktif.',
    full: `Kuota signal hari ini habis (${used}/${limit}). Reset 00:00 WIB.`
  };
  const en = {
    none: 'Trial signal quota has ended. Chart-Z access remains active.',
    full: `Today's signal quota is used up (${used}/${limit}). Resets at 00:00 WIB.`
  };
  return (lang === 'en' ? en : id)[k];
};

async function kv(cmd) {
  const r = await fetch(`${KV_URL}/${cmd}`, { headers: { Authorization: 'Bearer ' + KV_TOK }, signal: AbortSignal.timeout(4000) });
  const j = await r.json();
  return j.result;
}
const keyOf = (email) => `sigq:${String(email).toLowerCase()}:${wibDate()}`;

// Cek sebelum generate (tidak menambah pemakaian)
async function quotaCheck(client, email, lang = 'id') {
  const limit = planLimit(client);
  if (limit === Infinity) return { ok: true, limit: null, used: 0 };
  if (limit === 0) return { ok: false, limit: 0, used: 0, reason: msg(lang, 'none') };
  const used = Number(await kv(`get/${encodeURIComponent(keyOf(email))}`)) || 0;
  if (used >= limit) return { ok: false, limit, used, reason: msg(lang, 'full', used, limit) };
  return { ok: true, limit, used };
}

// Tambah pemakaian hanya saat sinyal benar-benar dihasilkan (bukan STANDBY)
async function quotaConsume(email) {
  const k = encodeURIComponent(keyOf(email));
  await kv(`incr/${k}`);
  await kv(`expire/${k}/172800`);
}

__exp.trialDay = trialDay;
__exp.trialLimit = trialLimit;
__exp.planLimit = planLimit;
__exp.quotaCheck = quotaCheck;
__exp.quotaConsume = quotaConsume;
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
    : s5.swings.sl.filter(s => s.
