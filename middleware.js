// middleware.js — v13: v12 + penggantian kartu entry tunggal (HTML_PATCHES) tanpa mengubah index.
// Syarat: paket_candles_v13 sudah dideploy. ws-auth-sync-fix & quota-access-fix tetap tidak dimuat.
// chart-indicators-ai: tombol AI akan gagal sampai /api/qwen-strategy dibuat; overlay indikator tetap jalan.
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
  'chart-indicators-ai.js',
];

// Penggantian teks pada index.html yang sudah terpasang (tanpa mengubah file index).
// Hanya diterapkan bila teks asli cocok persis dan unik; kalau tidak, dilewati.
const HTML_PATCHES = [
  {
    name: 'kartu-entry-tunggal',
    from: "    setTxt('cardZone', t.zone ? fmt(t.zone.min) + ' - ' + fmt(t.zone.max) : fmt(t.entry));",
    to: "    setTxt('cardZone', fmt(t.entry));",
  },
  {
    name: 'riwayat-entry-tunggal',
    from: "    const z = t.zone ? fmt(t.zone.min) + ' \u2013 ' + fmt(t.zone.max) : '--';\n    return { main: `ZONA ${z} \u00b7 entry ${fmt(t.entry)}`,",
    to: "    return { main: `ENTRY ${fmt(t.entry)}`,",
  },
];

function applyHtmlPatches(html) {
  const applied = [];
  for (const p of HTML_PATCHES) {
    const n = html.split(p.from).length - 1;
    if (n === 1) { html = html.replace(p.from, () => p.to); applied.push(p.name); }
  }
  return { html, applied };
}

export default async function middleware(request) {
  const res = await fetch(new URL('/index.html', request.url));
  const type = res.headers.get('content-type') || '';
  if (!type.includes('text/html')) return res;
  let html = await res.text();
  const patched = applyHtmlPatches(html);
  html = patched.html;
  const add = SCRIPTS.filter(f => !html.includes(f)).map(f => '<script src="/' + f + '"></script>').join('\n');
  if (add) html = html.replace('</body>', add + '\n</body>');
  return new Response(html, {
    status: res.status,
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-supported-pairs': SUPPORTED_PAIRS.join(','), 'x-middleware': 'v13', 'x-html-patches': patched.applied.join(',') || 'none' },
  });
}
