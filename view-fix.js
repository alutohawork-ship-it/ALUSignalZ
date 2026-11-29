// view-fix.js — sembunyikan kartu TP4 dan TP5 (kartu kembali 4 kolom: SL, TP1, TP2, TP3). Tanpa edit index.html.
(function () {
  const ADDED_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
  const SUPPORTED_PAIRS = ['XAUUSD', 'BTCUSD', ...ADDED_PAIRS];

  function safePair(raw) {
    const clean = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
    return clean || 'XAUUSD';
  }

  function ensureMarketsAliases() {
    if (typeof window.MARKETS === 'object' && window.MARKETS) {
      SUPPORTED_PAIRS.forEach(sym => {
        if (!window.MARKETS[sym] || !Array.isArray(window.MARKETS[sym].aliases)) {
          window.MARKETS[sym] = {
            ...(window.MARKETS[sym] || {}),
            aliases: [sym],
            pip: sym === 'XAUUSD' ? 0.1 : (sym === 'EURUSD' || sym === 'GBPUSD') ? 0.0001 : 0.01
          };
        }
      });
    }
  }

  function hideExtra() {
    ensureMarketsAliases();
    ['lb-tp4', 'lb-tp5'].forEach(id => {
      const e = document.getElementById(id);
      if (e) e.style.display = 'none';
    });
    const tp3 = document.getElementById('lb-tp3');
    if (tp3 && tp3.parentElement && tp3.parentElement.dataset.s5) {
      tp3.parentElement.className = 'grid grid-cols-2 sm:grid-cols-4 gap-1.5';
    }
    const sel = document.getElementById('marketSelect');
    if (sel) {
      const cur = safePair(sel.value);
      if (cur && !Array.from(sel.options).some(o => safePair(o.value) === cur)) {
        const opt = document.createElement('option');
        opt.value = cur;
        opt.textContent = cur;
        sel.appendChild(opt);
      }
    }
  }

  hideExtra();
  setInterval(hideExtra, 700);
})();
