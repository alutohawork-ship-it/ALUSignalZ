// middleware.js — v15: v14 + SMC Swing H1 + live map timeframe per gaya (M1/M5/H1).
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
    name: 'badge-entry-label',
    from: "entryZone: 'ENTRY ZONE',",
    to: "entryZone: 'ENTRY',",
    expect: 2,
  },
  {
    name: 'live-map-tanpa-indikator',
    from: "const LIVE_IND = { fvg: true, ob: true, liq: true, str: true, sma: true };",
    to: "const LIVE_IND = { fvg: false, ob: false, liq: false, str: false, sma: false };",
  },
  {
    name: 'smc-swing-h1',
    from: "const SMC_TF_MAP = { 'Scalping': '1m', 'Intraday': '5m', 'Swing': '15m' };",
    to: "const SMC_TF_MAP = { 'Scalping': '1m', 'Intraday': '5m', 'Swing': '1h' };",
  },
  {
    name: 'live-map-iv-per-gaya',
    from: "function drawLiveMap(cv, cx, t, k) {",
    to: "function liveIvFor(t) { const st = (t && t.style) || ($('tradingStyleSelect') ? $('tradingStyleSelect').value : 'Scalping'); return ({ Scalping: '1m', Intraday: '5m', Swing: '1h' })[st] || '1m'; }\nfunction drawLiveMap(cv, cx, t, k) {",
  },
  {
    name: 'live-map-iv-dipakai',
    from: "  syncLiveBtns();\n  const d = fitCv(cv, cx);\n  if (!d) return;\n  const CW = d.w, CH = d.h;\n\n  const iv = '1m';",
    to: "  syncLiveBtns();\n  const d = fitCv(cv, cx);\n  if (!d) return;\n  const CW = d.w, CH = d.h;\n\n  const iv = liveIvFor(t);",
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
    const want = p.expect || 1;
    if (n === want) { html = html.split(p.from).join(p.to); applied.push(p.name); }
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
    headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-supported-pairs': SUPPORTED_PAIRS.join(','), 'x-middleware': 'v15', 'x-html-patches': patched.applied.join(',') || 'none' },
  });
}
