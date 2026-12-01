// middleware.js — v11: mode aman + Chart-Z (chart-markets-fix + chart-tab-fix).
// Syarat: paket_candles_v13 (api/candles.js mode 'candles', 'symbols', 'drawings-*') sudah dideploy.
// Tidak dimuat: ws-auth-sync-fix (menimpa window.candles/user), quota-access-fix (menghapus registry user),
// chart-indicators-ai (butuh /api/qwen-strategy yang belum ada).
export const config = { matcher: ['/'] };

export const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
export const SUPPORTED_PAIRS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];

export function normalizePairSymbol(rawPair = 'XAUUSD') {
  const cleaned = String(rawPair || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
  return cleaned || 'XAUUSD';
}

// Urutan: UI & i18n dulu, lalu harga/berita/kalender, pendaftaran pair paling akhir.
const SCRIPTS = [
  'ui-luxury-fix.js',
  'botz-fix.js',
  'visionz-fix.js',
  'live-i18n.js',
  'live-fx-fix.js',
  'live-news-fix.js',
  'live-calendar-fix.js',
  'markets-fix.js',
  'chart-markets-fix.js',
  'chart-tab-fix.js',
];

export default async function middleware(request) {
  const res = await fetch(new URL('/index.html', request.url));
  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html')) return res;
  let html = await res.text();
  const add = SCRIPTS.filter(f => !html.includes(f)).map(f => '<script src="/' + f + '"></script>').join('\n');
  if (add) html = html.replace('</body>', add + '\n</body>');
  return new Response(html, {
    status: res.status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-supported-pairs': SUPPORTED_PAIRS.join(',') },
  });
}
