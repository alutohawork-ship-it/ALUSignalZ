// chart-markets-fix.js — Registry pair terpisah khusus untuk tab Charting (685+ pair FXOpen).
// TIDAK menyentuh MARKETS / KEYS milik tab Signal di markets-fix.js.
(function () {
  const CACHE_KEY = 'alu_chart_symbols_v1';
  const FAV_KEY = 'alu_chart_favs_v1';

  // Seed awal agar dropdown langsung terbuka instan sebelum sync API selesai
  const SEED = [
    { symbol: 'XAUUSD', digits: 2, desc: 'Gold vs US Dollar' },
    { symbol: 'XAGUSD', digits: 3, desc: 'Silver vs US Dollar' },
    { symbol: 'BTCUSD', digits: 2, desc: 'Bitcoin vs US Dollar' },
    { symbol: 'ETHUSD', digits: 2, desc: 'Ethereum vs US Dollar' },
    { symbol: 'EURUSD', digits: 5, desc: 'Euro vs US Dollar' },
    { symbol: 'GBPUSD', digits: 5, desc: 'British Pound vs US Dollar' },
    { symbol: 'USDJPY', digits: 3, desc: 'US Dollar vs Japanese Yen' },
    { symbol: 'GBPJPY', digits: 3, desc: 'British Pound vs Japanese Yen' },
    { symbol: 'AUDUSD', digits: 5, desc: 'Australian Dollar vs US Dollar' },
    { symbol: 'USDCAD', digits: 5, desc: 'US Dollar vs Canadian Dollar' },
    { symbol: 'USDCHF', digits: 5, desc: 'US Dollar vs Swiss Franc' },
    { symbol: 'NZDUSD', digits: 5, desc: 'New Zealand Dollar vs US Dollar' },
    { symbol: 'US30', digits: 1, desc: 'Dow Jones Industrial Average' },
    { symbol: 'NAS100', digits: 1, desc: 'Nasdaq 100 Index' },
    { symbol: 'SPX500', digits: 1, desc: 'S&P 500 Index' },
    { symbol: 'GER40', digits: 1, desc: 'DAX 40 Index' },
    { symbol: 'XTIUSD', digits: 2, desc: 'WTI Crude Oil' },
    { symbol: 'XBRUSD', digits: 2, desc: 'Brent Crude Oil' },
    { symbol: 'SOLUSD', digits: 2, desc: 'Solana vs US Dollar' },
    { symbol: 'XRPUSD', digits: 4, desc: 'Ripple vs US Dollar' },
  ];

  const FIAT = new Set(['USD', 'EUR', 'GBP', 'JPY', 'AUD', 'NZD', 'CAD', 'CHF', 'SGD', 'HKD', 'NOK', 'SEK', 'DKK', 'PLN', 'TRY', 'ZAR', 'MXN', 'CNH', 'CZK', 'HUF', 'ILS', 'THB', 'INR', 'KRW', 'BRL']);
  const METALS = new Set(['XAUUSD', 'XAUEUR', 'XAUAUD', 'XAGUSD', 'XAGEUR', 'XPTUSD', 'XPDUSD']);
  const CRYPTO_PREFIX = ['BTC', 'ETH', 'SOL', 'XRP', 'ADA', 'DOGE', 'LTC', 'BNB', 'DOT', 'AVAX', 'LINK', 'MATIC', 'UNI', 'ATOM', 'TRX', 'TON', 'SHIB', 'BCH', 'NEAR', 'APT', 'ARB', 'OP', 'SUI', 'PEPE', 'FIL', 'ETC', 'XLM', 'HBAR', 'ICP', 'VET', 'ALGO', 'AAVE', 'MKR', 'SNX', 'CRV', 'COMP', 'SAND', 'MANA', 'AXS', 'ENJ', 'CHZ', 'BAT', 'ZEC', 'DASH', 'EOS', 'NEO', 'IOTA', 'QTUM', 'XTZ'];
  const INDEX_KEYS = ['US30', 'US500', 'SPX', 'NAS100', 'USTEC', 'NDX', 'GER40', 'GER30', 'DE40', 'UK100', 'FRA40', 'ESP35', 'EU50', 'JPN225', 'JP225', 'HK50', 'AUS200', 'CHINA50', 'CHINAA50', 'SWI20', 'NETH25', 'ITA40', 'US2000', 'VIX', 'DXY', 'USDX'];
  const COMM_KEYS = ['XTI', 'XBR', 'WTI', 'BRENT', 'NATGAS', 'XNG', 'COPPER', 'XCU', 'CORN', 'WHEAT', 'SOY', 'SUGAR', 'COFFEE', 'COCOA', 'COTTON'];

  function detectCategory(sym) {
    const s = String(sym || '').toUpperCase();
    if (METALS.has(s) || s.startsWith('XAU') || s.startsWith('XAG') || s.startsWith('XPT') || s.startsWith('XPD')) return 'METALS';
    if (COMM_KEYS.some(k => s.includes(k))) return 'COMMODITIES';
    if (INDEX_KEYS.some(k => s.includes(k))) return 'INDICES';
    if (CRYPTO_PREFIX.some(k => s.startsWith(k) && (s.endsWith('USD') || s.endsWith('EUR') || s.endsWith('BTC') || s.endsWith('USDT')))) return 'CRYPTO';
    if (s.length === 6 && FIAT.has(s.slice(0, 3)) && FIAT.has(s.slice(3, 6))) return 'FOREX';
    return 'STOCKS';
  }

  function guessDigits(sym, cat) {
    const s = String(sym || '').toUpperCase();
    if (cat === 'FOREX') return s.endsWith('JPY') ? 3 : 5;
    if (s.startsWith('XAU')) return 2;
    if (s.startsWith('XAG')) return 3;
    if (cat === 'INDICES') return 1;
    return 2;
  }

  const CHART_MARKETS = {};
  const CHART_KEYS = [];

  function upsertList(list) {
    for (const item of list) {
      const sym = String(item.symbol || '').trim();
      if (!sym || sym.endsWith('_L')) continue;
      const cat = item.category || detectCategory(sym);
      const digits = Number.isFinite(Number(item.digits)) ? Number(item.digits) : guessDigits(sym, cat);
      const pip = Number(Math.pow(10, -digits).toFixed(digits));
      if (!CHART_MARKETS[sym]) CHART_KEYS.push(sym);
      CHART_MARKETS[sym] = {
        symbol: sym,
        digits,
        pip,
        category: cat,
        desc: item.desc || sym,
      };
    }
  }

  // Muat dari cache lokal dulu, lalu seed
  upsertList(SEED);
  try {
    const cached = JSON.parse(localStorage.getItem(CACHE_KEY) || '[]');
    if (Array.isArray(cached) && cached.length) upsertList(cached);
  } catch (e) {}

  function getFavorites() {
    try {
      const arr = JSON.parse(localStorage.getItem(FAV_KEY) || 'null');
      if (Array.isArray(arr) && arr.length) return arr;
    } catch (e) {}
    return ['XAUUSD', 'BTCUSD', 'GBPJPY', 'EURUSD', 'US30', 'NAS100'];
  }

  function toggleFavorite(sym) {
    const favs = new Set(getFavorites());
    if (favs.has(sym)) favs.delete(sym);
    else favs.add(sym);
    const next = Array.from(favs);
    try { localStorage.setItem(FAV_KEY, JSON.stringify(next)); } catch (e) {}
    return next;
  }

  async function syncFromServer() {
    try {
      const email = (typeof K !== 'undefined' && localStorage.getItem(K.email)) || '';
      if (!email || typeof post !== 'function') return CHART_KEYS.length;
      const r = await post('/api/candles', { value: email, email, mode: 'symbols' });
      if (r && r.ok && r.data && Array.isArray(r.data.symbols) && r.data.symbols.length) {
        upsertList(r.data.symbols);
        try { localStorage.setItem(CACHE_KEY, JSON.stringify(r.data.symbols)); } catch (e) {}
        window.dispatchEvent(new CustomEvent('alu:chart-symbols-updated', { detail: { count: CHART_KEYS.length } }));
      }
    } catch (e) {}
    return CHART_KEYS.length;
  }

  window.CHART_MARKETS = CHART_MARKETS;
  window.CHART_KEYS = CHART_KEYS;
  window.__aluChartMarkets = {
    markets: CHART_MARKETS,
    keys: CHART_KEYS,
    getFavorites,
    toggleFavorite,
    syncFromServer,
    getMeta(sym) {
      return CHART_MARKETS[sym] || { symbol: sym, digits: guessDigits(sym, detectCategory(sym)), pip: 0.01, category: detectCategory(sym), desc: sym };
    },
  };

  setTimeout(syncFromServer, 1800);
})();
