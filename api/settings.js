// api/settings.js — harga akses & pop up pengumuman. Penyimpanan: Upstash (KV_REST_API_*).
const KV_URL = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '';
const KV_TOK = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const adminKey = () => (process.env.ADMIN_CODE || '').trim();
const isAdmin = (req) => {
  const k = String((req.headers && (req.headers['x-admin-code'] || req.headers['X-Admin-Code'])) || '').trim();
  return !!adminKey() && k === adminKey();
};
const DEF_PRICING = { crypto: { monthly: '', lifetime: '' }, bank: { monthly: '', lifetime: '' } };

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

export default async function handler(req, res) {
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
      const pricing = {
        crypto: { monthly: clean(p.crypto && p.crypto.monthly), lifetime: clean(p.crypto && p.crypto.lifetime) },
        bank: { monthly: clean(p.bank && p.bank.monthly), lifetime: clean(p.bank && p.bank.lifetime) },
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
