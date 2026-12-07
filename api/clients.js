// api/clients.js — dashboard admin: daftar, tambah, hapus klien. Semua wajib header x-admin-code = ADMIN_CODE.
// Tabel clients tidak punya kolom id, jadi email dipakai sebagai pengenal.
import { db } from '../lib/db.js';

const DAY = 86400000;
const adminKey = () => (process.env.ADMIN_CODE || '').trim();
const isAdmin = (req) => {
  const k = String((req.headers && (req.headers['x-admin-code'] || req.headers['X-Admin-Code'])) || '').trim();
  return !!adminKey() && k === adminKey();
};
// Trial & Monthly = 30 hari dari sekarang. Lifetime = jauh di masa depan.
const expiryFor = (status) => new Date(Date.now() + (status === 'lifetime' ? 36500 : 30) * DAY).toISOString();

export default async function handler(req, res) {
  if (!isAdmin(req)) return res.status(401).json({ ok: false, msg: 'Akses admin ditolak.' });
  try {
    if (req.method === 'GET') {
      const r = await db.query('select email as id, email, status, expires_at from clients order by expires_at desc limit 500', []);
      return res.status(200).json(r.rows || []);
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    if (req.method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase();
      const status = ['trial', 'monthly', 'lifetime'].includes(body.status) ? body.status : 'trial';
      if (!email || !email.includes('@')) return res.status(200).json({ ok: false, msg: 'Email tidak valid.' });
      const dup = await db.query('select email from clients where email = $1', [email]);
      if (dup.rows && dup.rows.length) return res.status(200).json({ ok: false, msg: 'Email ini sudah terdaftar.' });
      await db.query('insert into clients (email, status, expires_at) values ($1, $2, $3)', [email, status, expiryFor(status)]);
      return res.status(200).json({ ok: true });
    }
    if (req.method === 'DELETE') {
      const email = String((req.query && req.query.id) || '').trim().toLowerCase();
      if (!email) return res.status(200).json({ ok: false, msg: 'Email tidak ada.' });
      await db.query('delete from clients where email = $1', [email]);
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  } catch (err) {
    console.error('clients error:', err);
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
  }
}
