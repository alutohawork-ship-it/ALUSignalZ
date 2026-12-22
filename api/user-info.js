// api/user-info.js — status klien untuk badge (dibaca dari tabel clients).
import { getClient } from '../lib/access.js';
import { quotaStatus } from '../lib/quota-v2.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const input = String(body.value || '').trim();
    if (!input) return res.status(200).json({ ok: false, status: 'none' });

    const adminCode = (process.env.ADMIN_CODE || '').trim();
    if (adminCode && input === adminCode) {
      return res.status(200).json({ ok: true, status: 'admin', expires_at: null });
    }

    const c = await getClient(input.toLowerCase());
    if (!c) return res.status(200).json({ ok: false, status: 'none' });

    // Normalisasi output quota: selalu objek { used, limit, ok }
    let quota = null;
    try {
      const q = await quotaStatus(c, c.email);
      // Jangan kirim saldo bila tidak diketahui (KV gagal/timeout): browser mempertahankan saldo terakhir
      if (q && typeof q === 'object' && !q.unknown && q.used !== undefined) {
        quota = {
          used: Number(q.used) || 0,
          // null = unlimited (lifetime/admin). Jangan diubah jadi 0, karena 0 terbaca sebagai saldo habis.
          limit: q.limit === null ? null : (Number(q.limit) || 0),
          ok: q.ok !== false,
        };
      }
    } catch (e) {
      console.error('quotaStatus error:', e?.message);
    }

    return res.status(200).json({
      ok: true,
      status: c.status,
      expires_at: c.expires_at,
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
