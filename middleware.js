// middleware.js — v16: Bitquote Keyless (live-fx-fix OFF) + Unified market-middleware.js v22
export const config = { matcher: ['/'] };

export const ADDED_PAIRS = [
  'ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD',
  'SOLUSD', 'AUDUSD', 'USDCAD', 'USDCHF', 'EURJPY', 'US30', 'NAS100',
];
export const SUPPORTED_PAIRS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];

export function normalizePairSymbol(rawPair = 'XAUUSD') {
  const cleaned = String(rawPair || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
  return cleaned || 'XAUUSD';
}

const SCRIPTS = [
  'ui-luxury-fix.js',
  'botz-fix.js',
  'visionz-fix.js',
  'live-i18n.js',
  // 'live-fx-fix.js', // DIMATIKAN: diganti sepenuhnya oleh market-middleware.js (Bitquote Keyless, FXOpen OFF)
  'live-news-fix.js',
  'live-calendar-fix.js',
  'markets-fix.js',
  'chart-markets-fix.js',
  'chart-tab-fix.js',
  'chart-indicators-ai.js',
  'live-map-smc-fix.js',
  'signalz-engine-fix.js',
  'market-middleware.js?v=22', // WAJIB PALING AKHIR agar mengunci Bitquote, Pair Listing, & Anti-Gap Resume
];

const HTML_PATCHES = [
  {
    name: 'live-map-candle-types',
    from: `        <div class="flex flex-wrap gap-1 pb-1">
          <button data-live-type="candle" onclick="setLiveType('candle')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">CANDLE</button>
          <button data-live-type="line" onclick="setLiveType('line')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">LINE</button>
          <button data-live-ind="fvg" onclick="toggleLiveInd('fvg')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">FVG</button>
          <button data-live-ind="ob" onclick="toggleLiveInd('ob')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">OB</button>
          <button data-live-ind="liq" onclick="toggleLiveInd('liq')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">BSL/SSL</button>
          <button data-live-ind="str" onclick="toggleLiveInd('str')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">BOS/CHoCH</button>
          <button data-live-ind="sma" onclick="toggleLiveInd('sma')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">SMA20</button>
        </div>`,
    to: `        <div id="liveTypeBar" class="flex flex-wrap gap-1 pb-1">
          <button data-live-type="candle" onclick="setLiveType('candle')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">CANDLE</button>
          <button data-live-type="heikin" onclick="setLiveType('heikin')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">HEIKIN ASHI</button>
          <button data-live-type="hollow" onclick="setLiveType('hollow')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">HOLLOW</button>
          <button data-live-type="bar" onclick="setLiveType('bar')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">BAR</button>
          <button data-live-type="line" onclick="setLiveType('line')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">LINE</button>
          <button data-live-type="area" onclick="setLiveType('area')" class="text-[8px] font-mono font-bold px-1.5 py-0.5 rounded border border-panelborder text-gray-500 hover:text-white transition">AREA</button>
        </div>`,
  },
  {
    name: 'kartu-entry-placeholder',
    from: '<h2 id="cardZone" class="text-xl font-black text-white font-mono tracking-tight">-- - --</h2>',
    to: '<h2 id="cardZone" class="text-xl font-black text-white font-mono tracking-tight">--</h2>',
  },
  {
    name: 'kartu-entry-tunggal',
    from: "    setTxt('cardZone', t.zone ? fmt(t.zone.min) + ' - ' + fmt(t.zone.max) : fmt(t.entry));",
    to: "    setTxt('cardZone', fmt(t.entry));",
  },
  {
    name: 'riwayat-entry-tunggal',
    from: "    const z = t.zone ? fmt(t.zone.min) + ' \u2013 ' + fmt(t.zone.max) : '--';\n    return { main: `ZONA ${z} \u00b7 entry ${fmt(t.entry)}`,",
    to: "    return { main: `${t.mode === 'LIMIT' ? 'LIMIT' : 'NOW'} ${fmt(t.entry)}`,",
  },
  {
    name: 'label-entry-id',
    from: "standby1: 'Chart di bawah sudah aktif. Tekan Analisa Signal untuk membuat sinyal.', entryZone: 'ENTRY ZONE',",
    to: "standby1: 'Chart di bawah sudah aktif. Tekan Analisa Signal untuk membuat sinyal.', entryZone: 'ENTRY',",
  },
  {
    name: 'label-entry-en',
    from: "standby1: 'The chart below is active. Press Analyze Signal to create a signal.', entryZone: 'ENTRY ZONE',",
    to: "standby1: 'The chart below is active. Press Analyze Signal to create a signal.', entryZone: 'ENTRY',",
  },
];

function applyHtmlPatches(html) {
  const applied = [];
  for (const p of HTML_PATCHES) {
    const n = html.split(p.from).length - 1;
    if (n === 1) {
      html = html.replace(p.from, () => p.to);
      applied.push(p.name);
    }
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

  // Bersihkan tag script lama jika sempat menempel di index.html agar tidak dimuat ganda
  html = html
    .replace(/<script[^>]+src=["']\/?(fxopen-middleware|ws-auth-sync-fix|market-middleware|live-fx-fix)\.js[^"']*["'][^>]*><\/script>\s*/gi, '');

  const add = SCRIPTS
    .filter(f => !html.includes(f.split('?')[0]))
    .map(f => '<script src="/' + f + '"></script>')
    .join('\n');

  if (add) html = html.replace('</body>', add + '\n</body>');

  return new Response(html, {
    status: res.status,
    headers: {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'x-supported-pairs': SUPPORTED_PAIRS.join(','),
      'x-middleware': 'v16-bitquote',
      'x-html-patches': patched.applied.join(',') || 'none',
    },
  });
}
