// api/stream-token.js — v3 (XBTFX Mega1 Single-Use WebSocket Stream Token)
import { checkAccess } from '../lib/access.js';

export const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
export const SUPPORTED_PAIRS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];

const XBTFX_URL = (process.env.XBTFX_API_URL || '').replace(/\/+$/, '');
const XBTFX_KEY = (process.env.XBTFX_API_KEY || '').trim();
const XBTFX_ACCOUNT_ID = (process.env.XBTFX_ACCOUNT_ID || '').trim();

let cachedIdToCode = { exp: 0, map: {} };

async function getIdToCodeMap() {
  if (Date.now() < cachedIdToCode.exp && Object.keys(cachedIdToCode.map).length) {
    return cachedIdToCode.map;
  }
  const qs = XBTFX_ACCOUNT_ID ? `?account_id=${encodeURIComponent(XBTFX_ACCOUNT_ID)}` : '';
  const r = await fetch(`${XBTFX_URL}/v1/my/symbols${qs}`, {
    headers: { 'X-API-Key': XBTFX_KEY, Accept: 'application/json' },
    signal: AbortSignal.timeout(5000),
  });
  if (!r.ok) return cachedIdToCode.map;
  const list = await r.json();
  const map = {};
  if (Array.isArray(list)) {
    for (const s of list) {
      if (s && s.id && s.code) map[s.id] = String(s.code).toUpperCase();
    }
  }
  if (Object.keys(map).length) {
    cachedIdToCode = { exp: Date.now() + 3600 * 1000, map };
  }
  return map;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ msg: 'Method not allowed' });

  let body = req.body || {};
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const value = String(body.value || body.email || '').trim();
  if (!value) return res.status(401).json({ msg: 'Sesi tidak valid, silakan login ulang.' });

  const isAdmin = !!process.env.ADMIN_CODE && value === process.env.ADMIN_CODE;
  if (!isAdmin) {
    const access = await checkAccess(value.toLowerCase(), false);
    if (!access.ok) {
      if (access.key === 'kvError') return res.status(503).json({ msg: 'Layanan akses sedang gangguan, coba lagi sebentar.' });
      return res.status(401).json({ msg: 'Sesi tidak valid, silakan login ulang.' });
    }
  }

  res.setHeader('Cache-Control', 'no-store');

  if (!XBTFX_URL || !XBTFX_KEY) {
    return res.status(200).json({
      ok: true,
      mode: 'poll-only',
      live: '/api/candles',
      pairs: SUPPORTED_PAIRS,
      addedPairs: ADDED_PAIRS,
    });
  }

  try {
    const [tokRes, idToCode] = await Promise.all([
      fetch(`${XBTFX_URL}/v1/stream/token`, {
        method: 'POST',
        headers: { 'X-API-Key': XBTFX_KEY, Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      }),
      getIdToCodeMap(),
    ]);

    if (!tokRes.ok) {
      return res.status(200).json({
        ok: true,
        mode: 'poll-only',
        live: '/api/candles',
        pairs: SUPPORTED_PAIRS,
        addedPairs: ADDED_PAIRS,
      });
    }

    const tokData = await tokRes.json();
    const wsBase = XBTFX_URL.replace(/^http/i, 'ws');
    const wsUrl = `${wsBase}/v1/stream?stream_token=${encodeURIComponent(tokData.stream_token)}`;

    return res.status(200).json({
      ok: true,
      mode: 'mega1-ws',
      wsUrl,
      stream_token: tokData.stream_token,
      expires_in_seconds: tokData.expires_in_seconds || 60,
      idToCode,
      live: '/api/candles',
      pairs: SUPPORTED_PAIRS,
      addedPairs: ADDED_PAIRS,
    });
  } catch {
    return res.status(200).json({
      ok: true,
      mode: 'poll-only',
      live: '/api/candles',
      pairs: SUPPORTED_PAIRS,
      addedPairs: ADDED_PAIRS,
    });
  }
}
