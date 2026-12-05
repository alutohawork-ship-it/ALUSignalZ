// api/user-info.js — status klien untuk badge di frontend (dibaca dari tabel clients).
import { getClient } from '../lib/access.js';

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
    return res.status(200).json({
      ok: true,
      status: c.status,
      expires_at: c.expires_at,
      email: c.email,
    });
  } catch (err) {
    console.error('user-info error:', err);
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
  }
}
