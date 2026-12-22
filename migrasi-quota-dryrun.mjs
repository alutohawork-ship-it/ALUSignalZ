// migrasi-quota-dryrun.mjs — membaca saldo kuota dari Upstash KV dan mencetak CSV.
// TIDAK menulis apa pun (read-only). Penulisan ke Postgres dibuat terpisah setelah dry run dicek.
//
// Jalankan (Node 18+):
//   KV_REST_API_URL=https://... KV_REST_API_TOKEN=... node migrasi-quota-dryrun.mjs > saldo-kv.csv

const KV_URL = (process.env.KV_REST_API_URL || '').replace(/\/+$/, '');
const KV_TOK = process.env.KV_REST_API_TOKEN || '';
if (!KV_URL || !KV_TOK) {
  console.error('Set KV_REST_API_URL dan KV_REST_API_TOKEN dulu.');
  process.exit(1);
}

async function kv(args) {
  const r = await fetch(KV_URL, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + KV_TOK, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(`${args[0]} gagal: ${j.error || 'HTTP ' + r.status}`);
  return j.result;
}

const csvCell = v => {
  const t = v == null ? '' : String(v);
  return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t;
};

// 1) Kumpulkan semua key quota_cfg:* dengan SCAN (tidak memblokir Redis seperti KEYS)
const keys = [];
let cursor = '0';
do {
  const [next, batch] = await kv(['SCAN', cursor, 'MATCH', 'quota_cfg:*', 'COUNT', '500']);
  keys.push(...(batch || []));
  cursor = String(next);
} while (cursor !== '0');

console.log(['email', 'limit_kv', 'since_kv', 'used_kv', 'sisa_kv', 'cfg_mentah'].join(','));

// 2) Untuk tiap klien: baca cfg, lalu pemakaian periode itu (sigq_adm:<email>:<since>)
for (const key of keys) {
  const email = key.slice('quota_cfg:'.length);
  const raw = await kv(['GET', key]);
  let cfg = null;
  try { cfg = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { cfg = null; }
  const limit = cfg && Number.isFinite(Number(cfg.limit)) ? Number(cfg.limit) : null;
  const since = cfg ? (Number(cfg.since) || 0) : 0;
  let used = null;
  let sisa = '';
  if (limit != null) {
    used = Number(await kv(['GET', `sigq_adm:${email}:${since}`])) || 0;
    sisa = Math.max(0, limit - used);
  }
  console.log([email, limit, since, used, sisa, raw].map(csvCell).join(','));
}

console.error(`Selesai. ${keys.length} klien dibaca. Tidak ada data yang ditulis.`);
