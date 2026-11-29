// api/candles.js — v13 (FXOpen TickTrader REST + WS Auth + 685 Symbols + GitHub Drawings Sync)
// Tetap 1 serverless function (aman untuk limit 12 file Vercel Hobby).
import { checkAccess } from '../lib/access.js';
import {
  getBidCandles,
  getBidSnapshot,
  getAllSymbols,
  signWsAuth,
  resolveSymbol,
  SYMBOL_MAP as FX_SYMBOL,
  TF_MAP,
} from '../lib/fxopen.js';
import { getNews } from '../lib/news.js';
import { getCalendar } from '../lib/calendar.js';

export const config = { maxDuration: 60 };

export const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];

const SYMBOL_ALIAS = {
  XAUUSD: 'XAUUSD', GOLD: 'XAUUSD',
  BTCUSD: 'BTCUSD', BTCUSDT: 'BTCUSD', BTC: 'BTCUSD',
  ETHUSD: 'ETHUSD', ETHUSDT: 'ETHUSD', ETH: 'ETHUSD',
  GBPJPY: 'GBPJPY',
  USDJPY: 'USDJPY',
  EURUSD: 'EURUSD',
  XAGUSD: 'XAGUSD', SILVER: 'XAGUSD',
  GBPUSD: 'GBPUSD',
};

const INTERVAL_TF = {
  '1m': 'm1', m1: 'm1',
  '5m': 'm5', m5: 'm5',
  '15m': 'm15', m15: 'm15',
  '30m': 'm30', m30: 'm30',
  '1h': 'h1', h1: 'h1',
  '4h': 'h4', h4: 'h4',
  '1d': 'd1', d1: 'd1',
};

const TF_CANON = {
  m1: '1m', m5: '5m', m15: '15m', m30: '30m', h1: '1h', h4: '4h', d1: '1d',
};

const TTL = { '1m': 30, '5m': 60, '15m': 120, '30m': 180, '1h': 300, '4h': 600, '1d': 1800 };

const KV_URL = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
const KV_TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
const kvOn = !!(KV_URL && KV_TOKEN);

const GH_TOKEN = process.env.GITHUB_TOKEN || '';
const GH_REPO = (process.env.GITHUB_REPO || '').trim(); // format: username/repo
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

// ---- mode 'live': snapshot bid untuk Signal (8 pair) + fallback Chart (685 pair)
const LIVE_TTL_MS = 1000;
const LIVE_SYMS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];
const LIVE_ALIAS = { ...SYMBOL_ALIAS };
let liveSnap = { exp: 0, rows: [], at: 0 };
let liveInflight = null;
const extraLiveCache = new Map(); // sym -> { exp, row, at }

async function liveFresh() {
  if (Date.now() < liveSnap.exp) return liveSnap;
  if (!liveInflight) {
    liveInflight = getBidSnapshot(LIVE_SYMS)
      .then(rows => {
        if (rows.length) liveSnap = { exp: Date.now() + LIVE_TTL_MS, rows, at: Date.now() };
        return liveSnap;
      })
      .finally(() => { liveInflight = null; });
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

    if (signalKeys.size) {
      const s = await liveFresh();
      quotes.push(...liveQuotes(s.rows, signalKeys));
      latestAt = s.at || latestAt;
    }

    if (extraSyms.length) {
      const toFetch = [];
      for (const sym of extraSyms) {
        const hit = extraLiveCache.get(sym);
        if (hit && Date.now() < hit.exp) quotes.push(hit.row);
        else toFetch.push(sym);
      }
      if (toFetch.length) {
        const rows = await getBidSnapshot(toFetch);
        for (const r of rows) {
          const item = { symbol: r.symbol, bid: r.bid, ask: r.ask, price: r.bid, t: r.t };
          extraLiveCache.set(r.symbol, { exp: Date.now() + 1000, row: item, at: Date.now() });
          quotes.push(item);
        }
      }
    }

    return res.status(200).json({
      ok: true,
      quotes,
      at: latestAt,
      stale: Date.now() - latestAt > 5000,
    });
  } catch (err) {
    const rate = /HTTP 429/.test(String(err.message || ''));
    if (liveSnap.rows.length && signalKeys.size) {
      return res.status(200).json({
        ok: true,
        stale: true,
        retryInSec: rate ? 5 : 2,
        quotes: liveQuotes(liveSnap.rows, signalKeys),
        at: liveSnap.at,
      });
    }
    return res.status(rate ? 429 : 503).json({
      error: rate ? 'Batas request FXOpen tercapai' : 'Upstream FXOpen tidak tersedia',
    });
  }
}

// ---- mode 'ws-auth': signature HMAC WebSocket FXOpen untuk tab Chart
function handleWsAuth(res) {
  try {
    const auth = signWsAuth();
    return res.status(200).json({ ok: true, ...auth });
  } catch (err) {
    return res.status(503).json({ ok: false, error: String(err.message || err) });
  }
}

// ---- mode 'symbols': daftar 685 pair aktif FXOpen (tanpa akhiran _L), cache 6 jam
let symbolsMem = { exp: 0, list: [] };
async function handleSymbols(res) {
  if (Date.now() < symbolsMem.exp && symbolsMem.list.length) {
    return res.status(200).json({ ok: true, symbols: symbolsMem.list, source: 'mem-cache' });
  }
  const kvCached = await cacheGet('fxopen_all_symbols_v1');
  if (Array.isArray(kvCached) && kvCached.length) {
    symbolsMem = { exp: Date.now() + 6 * 3600 * 1000, list: kvCached };
    return res.status(200).json({ ok: true, symbols: kvCached, source: 'kv-cache' });
  }
  try {
    const list = await getAllSymbols();
    if (list.length) {
      symbolsMem = { exp: Date.now() + 6 * 3600 * 1000, list };
      await cacheSet('fxopen_all_symbols_v1', list, 6 * 3600);
    }
    return res.status(200).json({ ok: true, symbols: list, source: 'fxopen' });
  } catch (err) {
    if (symbolsMem.list.length) {
      return res.status(200).json({ ok: true, symbols: symbolsMem.list, source: 'stale' });
    }
    return res.status(503).json({ ok: false, error: String(err.message || err) });
  }
}

// ---- mode 'drawings-get' & 'drawings-save': simpan corat-coret chart ke GitHub drawings.json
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

// ---- mode 'news' & 'calendar'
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

export default async function handler(req, res) {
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
  const cacheKey = `candles_fx_v13_${canon}_${canonInterval}`;
  const minOk = Math.min(lim, 60);

  const hit = await cacheGet(cacheKey);
  if (Array.isArray(hit) && hit.length >= minOk) {
    return res.status(200).json({ ok: true, candles: hit.slice(-lim), source: 'cache', stale: false });
  }

  try {
    const raw = await getBidCandles(canon, tfKey, -Math.min(lim + 5, 1000), Date.now());
    const rows = sanitize(raw);
    if (!rows.length) {
      const st = stale(cacheKey, lim, 'FXOpen mengembalikan data kosong. Menampilkan data terakhir yang valid.', 20);
      if (st) return res.status(200).json(st);
      return res.status(200).json({ ok: true, candles: [], source: 'fxopen-empty', stale: true });
    }
    await cacheSet(cacheKey, rows, TTL[canonInterval] || 60);
    return res.status(200).json({ ok: true, candles: rows.slice(-lim), source: 'fxopen', stale: false });
  } catch (err) {
    const msg = String(err.message || '');
    const isRate = /HTTP 429/.test(msg);
    const reason = isRate
      ? 'Batas request FXOpen tercapai (429). Menampilkan data terakhir yang valid.'
      : 'Upstream FXOpen bermasalah. Menampilkan data terakhir yang valid.';
    const st = stale(cacheKey, lim, reason, isRate ? 10 : 20);
    if (st) return res.status(200).json(st);
    const status = isRate ? 429 : 503;
    return res.status(status).json({
      error: isRate ? 'Batas request FXOpen tercapai' : 'Upstream FXOpen tidak tersedia',
      detail: msg,
    });
  }
}
