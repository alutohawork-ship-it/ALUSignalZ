// markets-fix.js — mendaftarkan pair tambahan ke MARKETS (frontend) tanpa edit file frontend.
// Pair: ETHUSD, GBPJPY, USDJPY, EURUSD, XAGUSD, GBPUSD. Entri yang sudah ada TIDAK ditimpa.
// Harus dimuat setelah script frontend utama (middleware menaruhnya di akhir <body>).
(function () {
  const ADD = {
    ETHUSD: { aliases: ['ETHUSD', 'ETH'], min: 50, max: 50000, pip: 0.1, tv: 'BITSTAMP:ETHUSD', h24: true },
    GBPJPY: { aliases: ['GBPJPY'], min: 50, max: 400, pip: 0.01, tv: 'FX:GBPJPY', h24: false },
    USDJPY: { aliases: ['USDJPY'], min: 50, max: 400, pip: 0.01, tv: 'FX:USDJPY', h24: false },
    EURUSD: { aliases: ['EURUSD'], min: 0.5, max: 2, pip: 0.0001, tv: 'FX:EURUSD', h24: false },
    XAGUSD: { aliases: ['XAGUSD', 'SILVER'], min: 5, max: 200, pip: 0.01, tv: 'OANDA:XAGUSD', h24: false },
    GBPUSD: { aliases: ['GBPUSD'], min: 0.5, max: 2, pip: 0.0001, tv: 'FX:GBPUSD', h24: false },
  };
  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  function register() {
    let m;
    try { m = (typeof MARKETS !== 'undefined') ? MARKETS : null; } catch (e) { m = null; }
    if (!m || typeof m !== 'object') return false;
    let added = [];
    for (const [k, v] of Object.entries(ADD)) {
      if (!m[k]) { m[k] = { ...v }; added.push(k); }
    }
    // Sinkronkan daftar kunci & peta alias bila frontend memakainya
    try {
      if (typeof KEYS !== 'undefined' && Array.isArray(KEYS)) {
        for (const k of added) if (!KEYS.includes(k)) KEYS.push(k);
      }
    } catch (e) {}
    try {
      if (typeof ALIAS_MAP !== 'undefined' && ALIAS_MAP && typeof ALIAS_MAP.set === 'function') {
        for (const k of added) for (const a of m[k].aliases) ALIAS_MAP.set(norm(a), k);
      }
    } catch (e) {}
    if (added.length) console.log('[markets-fix] terdaftar:', added.join(', '));
    return true;
  }

  // Coba segera; jika MARKETS belum siap, ulangi sebentar
  let tries = 0;
  const t = setInterval(() => { if (register() || ++tries > 40) clearInterval(t); }, 250);
  window.__aluMarketsFix = { ADD, register, norm };
})();
