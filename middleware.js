// middleware.js — Modular Architecture: Access/Session, SignalZ, VisionZ, BotZ, & Charting
export const config = { matcher: ['/'] };

export const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
export const SUPPORTED_PAIRS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];

const ASSET_VERSION = '20261130_mod_v1';

export function normalizePairSymbol(rawPair = 'XAUUSD') {
  const cleaned = String(rawPair || 'XAUUSD')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
  return cleaned || 'XAUUSD';
}

// Urutan terpisah & bersih:
// 1. Base fixes & ui-luxury-fix
// 2. access-payment-fix (Register, Kuota -/-, & Session Aktif)
// 3. Modul terpisah: signalz-fix, visionz-fix, botz-fix, charting-fix
// 4. Chart, i18n, news, calendar, & markets-fix
const SCRIPTS = [
  'notif-fix.js',
  'vision-fix.js',
  'crt-fix.js',
  'scalp5-fix.js',
  'livemap-fix.js',
  'view-fix.js',
  'analisa-fix.js',
  'state-fix.js',
  'live-fx-fix.js',
  'ui-luxury-fix.js',
  'access-payment-fix.js',
  'signalz-fix.js',
  'visionz-fix.js',
  'botz-fix.js',
  'charting-fix.js',
  'chart-markets-fix.js',
  'chart-tab-fix.js',
  'live-i18n.js',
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

export default async function middleware(request) {
  const url = new URL(request.url);
  const cookies = parseCookies(request.headers.get('cookie'));
  const DAY_MS = 24 * 60 * 60 * 1000;
  const COOKIE_OPT = 'Path=/; Max-Age=2592000; SameSite=Lax';

  let shouldRedirect = false;
  const redirectHeaders = new Headers();

  // Handler Top-Up / Aktivasi Paket Instan via URL: /?topup=alu2026&sig=2&vis=2&days=7 atau ?plan=LIFETIME
  const qTopup = url.searchParams.get('topup');
  const qPlan = url.searchParams.get('plan');

  if (qTopup === 'alu2026' || qPlan) {
    const plan = (qPlan || cookies.sz_plan || 'TRIAL').toUpperCase();
    const defaults = {
      TRIAL:    { sig: 2,      vis: 2,      bot: 2,      days: 7 },
      WEEKLY:   { sig: 15,     vis: 15,     bot: 15,     days: 7 },
      MONTHLY:  { sig: 30,     vis: 30,     bot: 30,     days: 30 },
      LIFETIME: { sig: 999999, vis: 999999, bot: 999999, days: 36500 }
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

    redirectHeaders.append('Set-Cookie', `sz_sig_quota=${newSig};${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_vis_quota=${newVis};${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_bot_quota=${newBot};${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_expires=${newExpires};${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_plan=${plan};${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_topup_ts=${Date.now()};${COOKIE_OPT}`);

    ['topup', 'sig', 'vis', 'bot', 'days', 'plan'].forEach((k) => url.searchParams.delete(k));
    shouldRedirect = true;
  }

  // Handler Bahasa via URL: /?lang=id atau /?lang=en
  const langParam = url.searchParams.get('lang');
  if (langParam === 'id' || langParam === 'en') {
    redirectHeaders.append('Set-Cookie', `sz_lang=${langParam};${COOKIE_OPT}`);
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
