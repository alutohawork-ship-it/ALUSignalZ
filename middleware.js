// middleware.js — Clean Restore: Signal, Charting, Vision, & Bot Tanpa Quota
export const config = { matcher: ['/'] };

export const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
export const SUPPORTED_PAIRS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];

const ASSET_VERSION = 'clean_no_quota_v1';

export function normalizePairSymbol(rawPair = 'XAUUSD') {
  const cleaned = String(rawPair || 'XAUUSD')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
  return cleaned || 'XAUUSD';
}

// Susunan asli modul fungsional tanpa modul quota / payment wall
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
  'chart-markets-fix.js',
  'chart-tab-fix.js',
  'live-i18n.js',
  'live-news-fix.js',
  'live-calendar-fix.js',
  'markets-fix.js',
];

export default async function middleware(request) {
  const url = new URL(request.url);
  const COOKIE_OPT = 'Path=/; Max-Age=2592000; SameSite=Lax';

  // Pertahankan pengaturan bahasa via URL (?lang=id atau ?lang=en)
  const langParam = url.searchParams.get('lang');
  if (langParam === 'id' || langParam === 'en') {
    const redirectHeaders = new Headers();
    redirectHeaders.append('Set-Cookie', `sz_lang=${langParam}; ${COOKIE_OPT}`);
    url.searchParams.delete('lang');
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
