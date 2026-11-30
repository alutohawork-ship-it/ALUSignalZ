// middleware.js — menyisipkan script tambahan ke halaman utama tanpa mengubah index.html
export const config = { matcher: ['/'] };

export const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
export const SUPPORTED_PAIRS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];

const ASSET_VERSION = '20261130d';

export function normalizePairSymbol(rawPair = 'XAUUSD') {
  const cleaned = String(rawPair || 'XAUUSD')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
  return cleaned || 'XAUUSD';
}

// Urutan penting: ui-luxury-fix menyiapkan #pane-home & #pane-chart,
// access-payment-fix & quota-access-fix memasang registrasi, kuota -/-, & countdown luxury;
// markets-fix.js tetap paling akhir khusus untuk tab Signal.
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
  'quota-access-fix.js',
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

  // Handler Top-Up Instan via URL: /?topup=alu2026&sig=2&vis=2&days=7
  if (url.searchParams.get('topup') === 'alu2026') {
    const addSig = parseInt(url.searchParams.get('sig') || '2', 10);
    const addVis = parseInt(url.searchParams.get('vis') || '2', 10);
    const addDays = parseInt(url.searchParams.get('days') || '7', 10);
    const plan = (url.searchParams.get('plan') || cookies.sz_plan || 'TRIAL').toUpperCase();

    const curSig = Math.max(0, parseInt(cookies.sz_sig_quota || '0', 10));
    const curVis = Math.max(0, parseInt(cookies.sz_vis_quota || '0', 10));
    const newSig = curSig + addSig;
    const newVis = curVis + addVis;

    const curExp = parseInt(cookies.sz_expires || '0', 10);
    const baseTime = curExp > Date.now() ? curExp : Date.now();
    const newExpires = baseTime + addDays * DAY_MS;

    redirectHeaders.append('Set-Cookie', `sz_sig_quota=${newSig}; ${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_vis_quota=${newVis}; ${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_expires=${newExpires}; ${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_plan=${plan}; ${COOKIE_OPT}`);
    redirectHeaders.append('Set-Cookie', `sz_topup_ts=${Date.now()}; ${COOKIE_OPT}`);

    ['topup', 'sig', 'vis', 'days', 'plan'].forEach((k) => url.searchParams.delete(k));
    shouldRedirect = true;
  }

  // Handler Bahasa via URL: /?lang=id atau /?lang=en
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
