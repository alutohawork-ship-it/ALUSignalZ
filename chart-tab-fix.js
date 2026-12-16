/**
 * chart-tab-fix.js v8.6 — Chart-Z Anti-Blank Wakeup & Nav Sync
 * - Tidak menimpa #smcCanvas milik index.html (menghindari flicker/blank hitam)
 * - Langsung membangunkan panel Chart-Z, fetch candle TF aktif, dan trigger drawSMC() saat tab dibuka
 */
(function () {
  'use strict';

  if (window.__CHART_TAB_FIX_V86__) return;
  window.__CHART_TAB_FIX_V86__ = true;

  function wakeChartZPanel() {
    const smcPanel = document.getElementById('smcPanel');
    if (smcPanel) {
      smcPanel.classList.remove('hidden');
      if (getComputedStyle(smcPanel).display === 'none') {
        smcPanel.style.display = 'flex';
      }
    }

    const curMarket = typeof window.market !== 'undefined' ? window.market : 'XAUUSD';
    const curTf = (typeof window.smcTf !== 'undefined' && window.smcTf) ||
                  (typeof window.tf !== 'undefined' && window.tf) || '5m';

    if (typeof window.fetchSeries === 'function') {
      window.fetchSeries(curMarket, curTf, false);
    }

    requestAnimationFrame(function () {
      setTimeout(function () {
        try {
          if (typeof window.drawSMC === 'function') window.drawSMC();
          if (typeof window.drawChart === 'function') window.drawChart();
          if (typeof window.renderSmcInfo === 'function') window.renderSmcInfo();
          window.dispatchEvent(new Event('resize'));
        } catch (_) {}
      }, 50);
    });
  }

  document.addEventListener('click', function (e) {
    const btn = e.target.closest('button, a, [data-nav], [data-tab]');
    if (!btn) return;
    const label = (btn.textContent || '').trim().toLowerCase();
    const target = (btn.getAttribute('data-nav') || btn.getAttribute('data-tab') || '').toLowerCase();

    if (label.includes('chart-z') || label === 'chart z' || target.includes('chart')) {
      wakeChartZPanel();
    }
  }, true);

  window.addEventListener('resize', function () {
    const smcPanel = document.getElementById('smcPanel');
    if (smcPanel && !smcPanel.classList.contains('hidden')) {
      try {
        if (typeof window.drawSMC === 'function') window.drawSMC();
        if (typeof window.drawChart === 'function') window.drawChart();
      } catch (_) {}
    }
  });
})();
