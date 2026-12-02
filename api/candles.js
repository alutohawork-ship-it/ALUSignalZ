// api/candles.js — v14 (FXOpen TickTrader REST + Multi-Source Auto-Fallback + WS Auth + GitHub Drawings Sync)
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

const TL_BASE = 'https://api.tickerlayer.com';
const TL_KEYS = ['TICKERLAYER_API_KEY', ...Array.from({ length: 19 }, (_, i) => 'TICKERLAYER_API_KEY_' + (i + 1))]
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

// ---- FALLBACK DATA ENGINE (TickerLayer + Binance + Yahoo Finance) ----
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
const BINANCE_SYM = { BTCUSD: 'BTCUSDT', ETHUSD: 'ETHUSDT', SOLUSD: 'SOLUSDT', XRPUSD: 'XRPUSDT', BNBUSD: 'BNBUSDT' };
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

async function fetchTickerLayerCandles(sym, tfKey, need) {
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

async function fetchFallbackCandles(sym, tfKey, need) {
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

  await Promise.all(syms.map(async sym => {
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

// ---- mode 'live': snapshot bid untuk Signal (8 pair) + fallback Chart (685 pair)
const LIVE_TTL_MS = 1500;
const LIVE_SYMS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];
const LIVE_ALIAS = { ...SYMBOL_ALIAS };
let liveSnap = { exp: 0, rows: [], at: 0, source: 'fxopen' };
let liveInflight = null;
const extraLiveCache = new Map();

async function liveFresh() {
  if (Date.now() < liveSnap.exp && liveSnap.rows.length) return liveSnap;
  if (!liveInflight) {
    liveInflight = (async () => {
      try {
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
    let src = 'fxopen';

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

// ---- mode 'ws-auth': signature HMAC WebSocket FXOpen untuk tab Chart
function handleWsAuth(res) {
  try {
    const auth = signWsAuth();
    return res.status(200).json({ ok: true, ...auth });
  } catch (err) {
    return res.status(200).json({ ok: false, fallbackPoll: true, error: String(err.message || err) });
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
      return res.status(200).json({ ok: true, symbols: list, source: 'fxopen' });
    }
  } catch {}
  return res.status(200).json({ ok: true, symbols: symbolsMem.list.length ? symbolsMem.list : LIVE_SYMS, source: 'fallback-list' });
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
  const cacheKey = `candles_fx_v14_${canon}_${canonInterval}`;
  const minOk = Math.min(lim, 60);

  const hit = await cacheGet(cacheKey);
  if (Array.isArray(hit) && hit.length >= minOk) {
    return res.status(200).json({ ok: true, candles: hit.slice(-lim), source: 'cache', stale: false });
  }

  const negKey = 'neg_' + cacheKey;
  if (await cacheGet(negKey)) {
    return res.status(200).json({ ok: true, candles: [], source: 'empty', stale: true, err: 'cooldown 15 detik setelah gagal' });
  }

  let fxErr = null;
  try {
    const raw = await getBidCandles(canon, tfKey, -Math.min(lim + 5, 1000), Date.now());
    const rows = sanitize(raw);
    if (rows.length) {
      await cacheSet(cacheKey, rows, TTL[canonInterval] || 60);
      return res.status(200).json({ ok: true, candles: rows.slice(-lim), source: 'fxopen', stale: false });
    }
    fxErr = 'FXOpen kosong (' + (raw ? raw.length : 0) + ' bar mentah)';
  } catch (err) {
    fxErr = 'FXOpen: ' + String((err && err.message) || err).slice(0, 200);
    console.error('[candles] fxopen gagal', canon, tfKey, fxErr);
  }

  // Fallback otomatis saat FXOpen kosong atau 503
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
