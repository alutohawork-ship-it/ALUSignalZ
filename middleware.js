// middleware.js — Modular Architecture + Early Auth/WS Sync + Chart Indicators & Qwen 4 Max
export const config = { matcher: ['/', '/api/qwen-strategy'] };

export const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
export const SUPPORTED_PAIRS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];

const ASSET_VERSION = '20261201_chart_ws_active_v5';
const DASHSCOPE_URL = 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1/chat/completions';

export function normalizePairSymbol(rawPair = 'XAUUSD') {
  const cleaned = String(rawPair || 'XAUUSD')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
  return cleaned || 'XAUUSD';
}

const SCRIPTS = [
  'notif-fix.js',
  'vision-fix.js',
  'crt-fix.js',
  'scalp5-fix.js',
  'livemap-fix.js',
  'view-fix.js',
  'analisa-fix.js',
  'state-fix.js',
  'ws-auth-sync-fix.js',
  'live-fx-fix.js',
  'ui-luxury-fix.js',
  'live-i18n.js',
  'access-payment-fix.js',
  'signalz-fix.js',
  'visionz-fix.js',
  'botz-fix.js',
  'charting-fix.js',
  'chart-markets-fix.js',
  'chart-tab-fix.js',
  'chart-indicators-ai.js',
  'live-news-fix.js',
  'live-calendar-fix.js',
  'markets-fix.js',
];

function parseCookies(cookieHeader) {
  const cookies = {};
  if (!cookieHeader) return cookies;
  cookieHeader.split(';').forEach((part) => {
    const [k, ...v] = part.trim().split('=');
    if (k) cookies[k] = decodeURIComponent(v.join('='));
  });
  return cookies;
}

function buildQwenSystemPrompt(mode) {
  if (mode === 'compile') {
    return `Kamu adalah compiler indikator & strategi trading untuk Charting Z.
Berdasarkan skema strategi yang sudah disetujui user, hasilkan JSON valid TANPA markdown dengan format persis seperti ini:
{
  "name": "NAMA STRATEGI",
  "summary": "Ringkasan indikator aktif",
  "pineCode": "//@version=6\\nindicator(\\"Nama\\", overlay=true)\\n...",
  "spec": {
    "lines": [
      { "type": "EMA", "period": 20, "color": "#38bdf8" },
      { "type": "EMA", "period": 50, "color": "#fbbf24" }
    ],
    "useBB": false,
    "useOB": true,
    "useFVG": true,
    "useSweep": false,
    "useRsi": false,
    "useSignals": true
  }
}`;
  }

  return `Kamu adalah arsitek indikator & strategi trading profesional untuk Charting Z.
Susun SKEMA STRATEGI berdasarkan permintaan user (dan catatan perbaikan jika ada) dalam Bahasa Indonesia yang jelas.
Wajib balas HANYA dengan JSON valid TANPA markdown dengan struktur:
{
  "name": "NAMA STRATEGI SINGKAT",
  "indicators": "Daftar indikator & parameter spesifik",
  "buyCondition": "Aturan lengkap konfirmasi entry BUY",
  "sellCondition": "Aturan lengkap konfirmasi entry SELL",
  "riskManagement": "Aturan Stop Loss, TP1, TP2 & Risk-to-Reward",
  "spec": {
    "lines": [
      { "type": "EMA", "period": 20, "color": "#38bdf8" }
    ],
    "useBB": false,
    "useOB": false,
    "useFVG": false,
    "useSweep": false,
    "useRsi": false,
    "useSignals": true
  }
}`;
}

async function handleQwenApiRequest(request) {
  const corsHeaders = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  };

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 200, headers: corsHeaders });
  }

  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), { status: 405, headers: corsHeaders });
  }

  try {
    const body = await request.json();
    const apiKey = (typeof process !== 'undefined' && process.env && process.env.QWEN_API_KEY) || '';
    const model = (typeof process !== 'undefined' && process.env && process.env.QWEN_MODEL) || 'qwen-max';

    if (!apiKey) {
      return new Response(
        JSON.stringify({ ok: false, fallback: true, error: 'QWEN_API_KEY belum diatur di environment.' }),
        { status: 200, headers: corsHeaders }
      );
    }

    const mode = body?.mode === 'compile' ? 'compile' : 'schema';
    const prompt = String(body?.prompt || '').trim();
    const revision = String(body?.revision || '').trim();
    const approvedSchema = body?.approvedSchema || null;

    let userMessage = '';
    if (mode === 'compile') {
      userMessage = `Kompilasi skema strategi yang disetujui ini menjadi kode Pine Script v6 dan spec JSON:\nPermintaan: ${prompt}\nSkema: ${JSON.stringify(approvedSchema)}`;
    } else if (revision) {
      userMessage = `Permintaan awal: ${prompt}\nPerbaikan dari user: ${revision}\nSusun ulang skema strateginya.`;
    } else {
      userMessage = `Buatkan skema strategi trading untuk: ${prompt}`;
    }

    const aiRes = await fetch(DASHSCOPE_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: mode === 'compile' ? 0.2 : 0.35,
        messages: [
          { role: 'system', content: buildQwenSystemPrompt(mode) },
          { role: 'user', content: userMessage },
        ],
      }),
    });

    if (!aiRes.ok) {
      return new Response(
        JSON.stringify({ ok: false, fallback: true, error: `Qwen HTTP ${aiRes.status}` }),
        { status: 200, headers: corsHeaders }
      );
    }

    const rawJson = await aiRes.json();
    const content = rawJson?.choices?.[0]?.message?.content || '';
    const match = content.match(/\{[\s\S]*\}/);
    if (!match) {
      return new Response(
        JSON.stringify({ ok: false, fallback: true, error: 'Format JSON AI tidak terbaca' }),
        { status: 200, headers: corsHeaders }
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        engine: 'QWEN-4-MAX',
        mode,
        data: JSON.parse(match[0]),
      }),
      { status: 200, headers: corsHeaders }
    );
  } catch (err) {
    return new Response(
      JSON.stringify({ ok: false, fallback: true, error: err?.message || 'Middleware error' }),
      { status: 200, headers: corsHeaders }
    );
  }
}

export default async function middleware(request) {
  const url = new URL(request.url);

  if (url.pathname === '/api/qwen-strategy') {
    return handleQwenApiRequest(request);
  }

  const cookies = parseCookies(request.headers.get('cookie'));
  const DAY_MS = 24 * 60 * 60 * 1000;
  const COOKIE_OPT = 'Path=/; Max-Age=2592000; SameSite=Lax';

  let shouldRedirect = false;
  const redirectHeaders = new Headers();

  const qTopup = url.searchParams.get('topup');
  const qPlan = url.searchParams.get('plan');

  if (qTopup === 'alu2026' || qPlan) {
    const plan = (qPlan || cookies.sz_plan || 'TRIAL').toUpperCase();
    const defaults = {
      TRIAL:    { sig: 2,      vis: 2,      bot: 2,      days: 7 },
      WEEKLY:   { sig: 15,     vis: 15,     bot: 15,     days: 7 },
      MONTHLY:  { sig: 30,     vis: 30,     bot: 30,     days: 30 },
      LIFETIME: { sig: 999999, vis: 999999, bot: 999999, days: 36500 },
    };
    const spec = defaults[plan] || defaults.TRIAL;

    let newSig = spec.sig;
    let newVis = spec.vis;
    let newBot = spec.bot;
    let newExpires = Date.now() + spec.days * DAY_MS;

    if (qTopup === 'alu2026' && plan !== 'LIFETIME') {
      const addSig = parseInt(url.searchParams.get('sig') || '2', 10);
      const addVis = parseInt(url.searchParams.get('vis') || '2', 10);
      const addBot = parseInt(url.searchParams.get('bot') || '2', 10);
      const addDays = parseInt(url.searchParams.get('days') || '7', 10);

      newSig = Math.max(0, parseInt(cookies.sz_sig_quota || '0', 10)) + addSig;
      newVis = Math.max(0, parseInt(cookies.sz_vis_quota || '0', 10)) + addVis;
      newBot = Math.max(0, parseInt(cookies.sz_bot_quota || '0', 10)) + addBot;

      const curExp = parseInt(cookies.sz_expires || '0', 10);
      const baseTime = curExp > Date.now() ? curExp : Date.now();
      newExpires = baseTime + addDays * DAY_MS;
    }

    redirectHeaders.append('Set-Cookie', `sz_sig_quota=${newSig}; ${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_vis_quota=${newVis}; ${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_bot_quota=${newBot}; ${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_expires=${newExpires}; ${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_plan=${plan}; ${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_topup_ts=${Date.now()}; ${COOKIE_OPT}`);

    ['topup', 'sig', 'vis', 'bot', 'days', 'plan'].forEach((k) => url.searchParams.delete(k));
    shouldRedirect = true;
  }

  const langParam = url.searchParams.get('lang');
  if (langParam === 'id' || langParam === 'en') {
    redirectHeaders.append('Set-Cookie', `sz_lang=${langParam}; ${COOKIE_OPT}`);
    url.searchParams.delete('lang');
    shouldRedirect = true;
  }

  if (shouldRedirect) {
    redirectHeaders.set('Location', url.pathname + (url.search ? url.search : ''));
    redirectHeaders.set('Cache-Control', 'no-store');
    return new Response(null, { status: 302, headers: redirectHeaders });
  }

  const res = await fetch(new URL('/index.html', request.url));
  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html')) return res;

  let html = await res.text();
  const add = SCRIPTS
    .filter((f) => !html.includes('/' + f))
    .map((f) => `<script src="/${f}?v=${ASSET_VERSION}"></script>`)
    .join('\n');

  if (add) html = html.replace('</body>', add + '\n</body>');

  return new Response(html, {
    status: res.status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store, no-cache, must-revalidate',
      'pragma': 'no-cache',
      'x-supported-pairs': SUPPORTED_PAIRS.join(','),
    },
  });
}
