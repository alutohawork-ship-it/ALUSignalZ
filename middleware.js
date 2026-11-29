// middleware.js — menyisipkan script tambahan ke halaman utama tanpa mengubah index.html
export const config = { matcher: ['/'] };

export const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
export const SUPPORTED_PAIRS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];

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
  'live-fx-fix.js',
  'ui-luxury-fix.js',
  'live-news-fix.js'
];

export default async function middleware(request) {
  const res = await fetch(new URL('/index.html', request.url));
  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html')) return res;
  let html = await res.text();

  const pairBootstrap = `<script>
    window.ADDED_PAIRS = ${JSON.stringify(ADDED_PAIRS)};
    window.SUPPORTED_PAIRS = ${JSON.stringify(SUPPORTED_PAIRS)};
    window.addEventListener('unhandledrejection', function(e) {
      var m = String((e && e.reason && e.reason.message) || (e && e.reason) || '');
      if (m.indexOf('aliases') !== -1 && e && typeof e.preventDefault === 'function') e.preventDefault();
    });
  </script>`;

  if (!html.includes('window.SUPPORTED_PAIRS')) {
    html = html.includes('</head>') ? html.replace('</head>', pairBootstrap + '\n</head>') : pairBootstrap + '\n' + html;
  }

  const add = SCRIPTS.filter(f => !html.includes(f)).map(f => '<script src="/' + f + '"></script>').join('\n');
  if (add) html = html.replace('</body>', add + '\n</body>');
  return new Response(html, {
    status: res.status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-supported-pairs': SUPPORTED_PAIRS.join(',')
    },
  });
}
