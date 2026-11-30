// api/clients.js — Pendaftaran Mandiri, Konfirmasi ACC Admin, Harga & QR Payment (PostgreSQL)
import { db } from '../lib/db.js';
import { invalidate } from '../lib/access.js';

const ADMIN_PASS = 'KMZWAY87AA';

// Durasi total di DB (Masa aktif + masa tenggang 10 hari sebelum login diblokir)
const DB_EXPIRY_DAYS = {
  pending: 10,
  trial: 10,     // 7 hari kuota aktif + 3 hari tenggang (total 10 hari)
  weekly: 17,    // 7 hari aktif + 10 hari tenggang
  monthly: 40,   // 30 hari aktif + 10 hari tenggang
};
const LIFETIME_YEARS = 10;

const DEFAULT_CONFIG = {
  weekly: 1.5,
  monthly: 5,
  lifetime: 20,
  kurs: 16500,
  wa: '6281234567890',
  infoText: 'Gunakan manajemen risiko disiplin • Trial aktif 7 hari kuota bertahap (Maks. login 10 hari) • Klik Registrasi / Upgrade Paket di bawah untuk aktivasi Weekly, Monthly, atau Life Time!',
};

const DEFAULT_METHODS = {
  qris: { label: 'QRIS / Local Bank Indonesia', qr: '', address: '' },
  usdt_trc20: { label: 'USDT TRC20', qr: '', address: '' },
  usdt_bep20: { label: 'USDT BEP20', qr: '', address: '' },
  btc: { label: 'BTC', qr: '', address: '' },
};

function isAdmin(req) {
  const envCode = process.env.ADMIN_CODE;
  const hdr = String(req.headers['x-admin-code'] || '').trim();
  if (!hdr) return false;
  return hdr === ADMIN_PASS || (!!envCode && hdr === envCode);
}

function expiryFor(status) {
  const d = new Date();
  if (status === 'lifetime') {
    d.setFullYear(d.getFullYear() + LIFETIME_YEARS);
  } else {
    d.setDate(d.getDate() + (DB_EXPIRY_DAYS[status] || 10));
  }
  return d.toISOString();
}

async function ensureSettingsTable() {
  await db.query(`
    CREATE TABLE IF NOT EXISTS alu_settings (
      key TEXT PRIMARY KEY,
      val JSONB NOT NULL
    )
  `);
}

async function getSetting(key, fallback) {
  await ensureSettingsTable();
  const r = await db.query('SELECT val FROM alu_settings WHERE key = $1', [key]);
  return r.rows.length ? r.rows[0].val : fallback;
}

async function setSetting(key, val) {
  await ensureSettingsTable();
  await db.query(
    `INSERT INTO alu_settings (key, val)
     VALUES ($1, $2::jsonb)
     ON CONFLICT (key) DO UPDATE SET val = $2::jsonb`,
    [key, JSON.stringify(val)]
  );
}

export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-admin-code');
  if (req.method === 'OPTIONS') return res.status(204).end();

  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }

  try {
    // ==================== 1. ENDPOINT PUBLIK (CONFIG & STATUS USER) ====================
    if (req.method === 'GET' && req.query?.action === 'public_config') {
      const cfg = { ...DEFAULT_CONFIG, ...(await getSetting('app_config', {})) };
      const methods = { ...DEFAULT_METHODS, ...(await getSetting('pay_methods', {})) };
      return res.status(200).json({ ok: true, cfg, methods });
    }

    if (req.method === 'GET' && req.query?.action === 'me') {
      const email = String(req.query?.email || '').trim().toLowerCase();
      if (!email) return res.status(200).json({ ok: false, msg: 'Email kosong.' });

      const r = await db.query('SELECT email, status, expires_at FROM clients WHERE email = $1', [email]);
      if (!r.rows.length) return res.status(200).json({ ok: false, msg: 'User belum terdaftar.' });

      const row = r.rows[0];
      const metaMap = await getSetting('user_meta', {});
      const meta = metaMap[email] || {};

      const user = {
        email: row.email,
        nama: meta.nama || row.email.split('@')[0],
        plan: meta.plan || (row.status === 'pending' ? 'weekly' : row.status),
        approval: meta.approval || (row.status === 'pending' ? 'PENDING' : 'ACTIVE'),
        expires_at: row.expires_at,
        registeredAt: meta.registeredAt || Date.now(),
        activatedAt: meta.activatedAt || Date.now(),
      };
      return res.status(200).json({ ok: true, user });
    }

    // ==================== 2. PENDAFTARAN MANDIRI USER (OTOMATIS MASUK DB) ====================
    if (req.method === 'POST' && body.action === 'register') {
      const nama = String(body.nama || '').trim();
      const email = String(body.email || '').trim().toLowerCase().replace(/^email:\s*/, '');
      const plan = ['trial', 'weekly', 'monthly', 'lifetime'].includes(body.plan) ? body.plan : 'trial';

      if (!nama || !email || !email.includes('@')) {
        return res.status(200).json({ ok: false, msg: 'Nama dan Email wajib diisi dengan benar.' });
      }

      const existing = await db.query('SELECT email, status, expires_at FROM clients WHERE email = $1', [email]);
      const metaMap = await getSetting('user_meta', {});
      const prevMeta = metaMap[email];

      // Cegah pendaftaran ulang Free Trial jika email sudah pernah terdaftar
      if (existing.rows.length > 0 && plan === 'trial') {
        return res.status(200).json({
          ok: false,
          msg: 'Email ini sudah pernah terdaftar / memakai Free Trial. Silakan login atau pilih paket Weekly / Monthly / Life Time.',
        });
      }

      const isTrial = plan === 'trial';
      const dbStatus = isTrial ? 'trial' : 'pending';
      const expires = expiryFor(dbStatus);
      const now = Date.now();

      await db.query(
        `INSERT INTO clients (email, status, expires_at, trial_bot_used)
         VALUES ($1, $2, $3, false)
         ON CONFLICT (email) DO UPDATE
         SET status = $2, expires_at = $3, trial_bot_used = false`,
        [email, dbStatus, expires]
      );
      invalidate(email);

      metaMap[email] = {
        nama,
        plan,
        approval: isTrial ? 'ACTIVE' : 'PENDING',
        registeredAt: prevMeta?.registeredAt || now,
        activatedAt: isTrial ? now : null,
      };
      await setSetting('user_meta', metaMap);

      return res.status(200).json({
        ok: true,
        msg: isTrial ? 'Free Trial aktif!' : 'Pendaftaran tercatat, silakan selesaikan pembayaran.',
        user: { email, expires_at: expires, ...metaMap[email] },
      });
    }

    // ==================== 3. ENDPOINT KHUSUS ADMIN (WAJIB KMZWAY87AA) ====================
    if (!isAdmin(req)) {
      return res.status(401).json({ ok: false, msg: 'Kode admin salah.' });
    }

    // Simpan Pengaturan Harga, Kurs, WA & Info Berjalan
    if (req.method === 'POST' && body.action === 'save_config') {
      const current = await getSetting('app_config', DEFAULT_CONFIG);
      const updated = { ...current, ...(body.cfg || {}) };
      await setSetting('app_config', updated);
      return res.status(200).json({ ok: true, msg: 'Pengaturan harga & kurs disimpan.', cfg: updated });
    }

    // Simpan Metode Pembayaran (QRIS / Wallet)
    if (req.method === 'POST' && body.action === 'save_methods') {
      const current = await getSetting('pay_methods', DEFAULT_METHODS);
      const updated = { ...current, ...(body.methods || {}) };
      await setSetting('pay_methods', updated);
      return res.status(200).json({ ok: true, msg: 'Metode pembayaran disimpan.', methods: updated });
    }

    // GET Daftar Semua Klien di Postgres untuk Admin Dashboard
    if (req.method === 'GET') {
      const r = await db.query('SELECT email, status, expires_at FROM clients ORDER BY expires_at DESC');
      const metaMap = await getSetting('user_meta', {});

      const list = r.rows.map(x => {
        const meta = metaMap[x.email] || {};
        return {
          id: x.email,
          email: x.email,
          nama: meta.nama || x.email.split('@')[0],
          status: x.status,
          plan: meta.plan || (x.status === 'pending' ? 'weekly' : x.status),
          approval: meta.approval || (x.status === 'pending' ? 'PENDING' : 'ACTIVE'),
          expires_at: x.expires_at,
          registeredAt: meta.registeredAt || Date.now(),
          activatedAt: meta.activatedAt || Date.now(),
        };
      });
      return res.status(200).json(list);
    }

    // POST Tambah Klien Manual oleh Admin
    if (req.method === 'POST') {
      const email = String(body.email || '').trim().toLowerCase().replace(/^email:\s*/, '');
      const nama = String(body.nama || email.split('@')[0]).trim();
      const plan = ['trial', 'weekly', 'monthly', 'lifetime'].includes(body.status || body.plan)
        ? (body.status || body.plan)
        : 'trial';

      if (!email || !email.includes('@')) {
        return res.status(200).json({ ok: false, msg: 'Email tidak valid.' });
      }

      const expires = expiryFor(plan);
      const r = await db.query(
        `INSERT INTO clients (email, status, expires_at, trial_bot_used)
         VALUES ($1, $2, $3, false)
         ON CONFLICT (email) DO NOTHING
         RETURNING email`,
        [email, plan, expires]
      );
      if (!r.rows.length) {
        return res.status(200).json({ ok: false, msg: 'Email sudah terdaftar.' });
      }
      invalidate(email);

      const metaMap = await getSetting('user_meta', {});
      const now = Date.now();
      metaMap[email] = { nama, plan, approval: 'ACTIVE', registeredAt: now, activatedAt: now };
      await setSetting('user_meta', metaMap);

      return res.status(200).json({ ok: true, msg: 'Klien berhasil didaftarkan.' });
    }

    // PUT ACC / Aktivasi Paket Member oleh Admin
    if (req.method === 'PUT') {
      const email = String(body.email || '').trim().toLowerCase();
      const plan = ['trial', 'weekly', 'monthly', 'lifetime'].includes(body.plan) ? body.plan : 'monthly';
      if (!email) return res.status(200).json({ ok: false, msg: 'Email kosong.' });

      const expires = expiryFor(plan);
      await db.query(
        `UPDATE clients
         SET status = $2, expires_at = $3, trial_bot_used = false
         WHERE email = $1`,
        [email, plan, expires]
      );
      invalidate(email);

      const metaMap = await getSetting('user_meta', {});
      const prev = metaMap[email] || {};
      const now = Date.now();
      metaMap[email] = {
        nama: prev.nama || email.split('@')[0],
        plan,
        approval: 'ACTIVE',
        registeredAt: prev.registeredAt || now,
        activatedAt: now,
      };
      await setSetting('user_meta', metaMap);

      return res.status(200).json({ ok: true, msg: `Akun ${email} berhasil diaktifkan (${plan.toUpperCase()})!` });
    }

    // DELETE Hapus Klien
    if (req.method === 'DELETE') {
      const id = String(req.query?.id || '').trim().toLowerCase();
      if (!id) return res.status(200).json({ ok: false, msg: 'ID klien kosong.' });

      await db.query('DELETE FROM clients WHERE email = $1', [id]);
      invalidate(id);

      const metaMap = await getSetting('user_meta', {});
      delete metaMap[id];
      await setSetting('user_meta', metaMap);

      return res.status(200).json({ ok: true, msg: 'Klien dihapus.' });
    }

    return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  } catch (err) {
    console.error('clients error:', err);
    return res.status(500).json({ ok: false, msg: 'Server error: ' + err.message });
  }
}
