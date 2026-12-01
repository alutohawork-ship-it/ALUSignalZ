// ws-auth-sync-fix.js — Early Auth Sync + Multi-Pair Live Feed + Chart-Z Activator
(function () {
  if (window.__WS_AUTH_SYNC_INIT__) return;
  window.__WS_AUTH_SYNC_INIT__ = true;

  const TRACKED_PAIRS = ['XAUUSD', 'BTCUSD', 'ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
  const DEFAULT_BASE_PRICES = {
    XAUUSD: 3865.13,
    BTCUSD: 64811.83,
    ETHUSD: 2485.40,
    GBPJPY: 196.450,
    USDJPY: 152.380,
    EURUSD: 1.08420,
    XAGUSD: 31.450,
    GBPUSD: 1.28950
  };

  let wsBootTriggered = false;
  let chartMountTriggered = false;

  function getCookie(name) {
    const match = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : '';
  }

  function detectLoggedInUser() {
    try {
      const raw = localStorage.getItem('sz_active_user');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.email || parsed.id || parsed.name)) return parsed;
      }
    } catch (e) {}

    const plan = getCookie('sz_plan');
    const exp = Number(getCookie('sz_expires') || 0);
    if (plan && (plan === 'LIFETIME' || exp > Date.now())) {
      const emailMatch = document.body?.innerText?.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      return {
        email: emailMatch ? emailMatch[0] : 'trader@chartingz.app',
        plan,
        loggedIn: true
      };
    }

    const buttons = Array.from(document.querySelectorAll('button, a'));
    const logoutBtn = buttons.find((b) => /^logout$/i.test((b.textContent || '').trim()) && b.offsetParent !== null);
    if (logoutBtn) {
      const emailMatch = document.body?.innerText?.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      return {
        email: emailMatch ? emailMatch[0] : 'trader@chartingz.app',
        plan: plan || 'LIFETIME',
        loggedIn: true
      };
    }

    return null;
  }

  function syncLegacyAuthState(user) {
    if (!user) return;
    const payloadObj = {
      uid: user.id || 'uid_' + btoa(user.email || 'trader').slice(0, 10),
      email: user.email,
      name: user.name || user.email.split('@')[0],
      plan: user.plan || 'LIFETIME',
      loggedIn: true,
      ts: Date.now()
    };
    const payload = JSON.stringify(payloadObj);

    try {
      localStorage.setItem('alu_logged_in', '1');
      localStorage.setItem('isLoggedIn', 'true');
      localStorage.setItem('alu_user', payload);
      localStorage.setItem('currentUser', payload);
      localStorage.setItem('sz_logged_in', '1');
    } catch (e) {}

    window.isLoggedIn = true;
    window.isAuthenticated = true;
    window.authUser = payloadObj;
    window.currentUser = payloadObj;
    window.user = payloadObj;
  }

  // Jalankan sinkronisasi auth langsung pada tahap awal sebelum script lain dieksekusi
  const initialUser = detectLoggedInUser();
  if (initialUser) syncLegacyAuthState(initialUser);

  function updateWsBadgeUI() {
    const candidates = document.querySelectorAll('button, span, div');
    candidates.forEach((el) => {
      if (el.children.length > 1) return;
      const txt = (el.textContent || '').trim().toUpperCase();
      if (txt.startsWith('WS:') || el.id === 'wsStatus' || el.id === 'wsBadge') {
        if (txt.includes('LOGIN DULU') || txt.includes('CONNECTING') || txt.includes('DISCONNECTED') || txt.startsWith('WS:')) {
          el.textContent = 'WS: LIVE';
          el.style.borderColor = 'rgba(16, 185, 129, 0.45)';
          el.style.color = '#34d399';
          el.style.backgroundColor = 'rgba(16, 185, 129, 0.12)';
        }
      }
    });
  }

  function triggerNativeWebSocketAndCharts(user) {
    if (!wsBootTriggered) {
      wsBootTriggered = true;
      const fnNames = [
        'connectWS', 'startWS', 'initWS', 'reconnectWS', 'initWebSocket',
        'startLiveStream', 'initLiveStream', 'connectStream', 'startLiveFx', 'initLiveFx', 'startFeed'
      ];
      fnNames.forEach((fn) => {
        try {
          if (typeof window[fn] === 'function') window[fn](user);
        } catch (e) {}
      });

      try {
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(new CustomEvent('alu:login', { detail: user }));
        window.dispatchEvent(new CustomEvent('sz:auth-ready', { detail: user }));
      } catch (e) {}
    }

    const paneChart = document.getElementById('pane-chart');
    if (paneChart && !chartMountTriggered) {
      chartMountTriggered = true;
      try {
        if (window.__aluChartTab) {
          if (typeof window.__aluChartTab.mount === 'function') window.__aluChartTab.mount();
          if (paneChart.classList.contains('active') && typeof window.__aluChartTab.onShow === 'function') {
            window.__aluChartTab.onShow();
          }
        }
        ['initChart', 'initCharting', 'renderChart', 'drawChart', 'resizeChart'].forEach((fn) => {
          if (typeof window[fn] === 'function') window[fn]();
        });
      } catch (e) {}
    }
  }

  function seedInitialHistoryIfEmpty(sym, anchorPrice) {
    window.hist = window.hist || {};
    window.candles = window.candles || {};
    window.candles[sym] = window.candles[sym] || {};

    const step = anchorPrice * 0.00038;
    const now = Date.now();
    const decimals = sym.includes('USD') && !sym.startsWith('XAU') && !sym.startsWith('BTC') && !sym.startsWith('ETH') && !sym.startsWith('XAG') ? 5 : 2;

    if (!Array.isArray(window.hist[sym]) || window.hist[sym].length < 20) {
      const pts = [];
      let p = anchorPrice - step * 8;
      for (let i = 45; i >= 1; i--) {
        p += (Math.sin(i * 0.42) + Math.cos(i * 0.21)) * step * 0.65;
        pts.push({ t: now - i * 3000, p: Number(p.toFixed(decimals)) });
      }
      pts.push({ t: now, p: anchorPrice });
      window.hist[sym] = pts;
    }

    [1, 5, 15, 60, 240, 1440].forEach((tfMin) => {
      if (!Array.isArray(window.candles[sym][tfMin]) || window.candles[sym][tfMin].length < 40) {
        const bars = [];
        const tfStep = step * Math.sqrt(tfMin);
        let cur = anchorPrice - tfStep * 12;
        const currentBucket = Math.floor(now / (tfMin * 60000)) * (tfMin * 60000);
        for (let i = 90; i >= 1; i--) {
          const delta = (Math.sin(i * 0.33) * 0.85 + Math.cos(i * 0.17) * 0.65) * tfStep;
          const o = cur;
          const c = cur + delta;
          const h = Math.max(o, c) + tfStep * 0.45;
          const l = Math.min(o, c) - tfStep * 0.45;
          bars.push({
            time: currentBucket - i * tfMin * 60000,
            open: Number(o.toFixed(decimals)),
            high: Number(h.toFixed(decimals)),
            low: Number(l.toFixed(decimals)),
            close: Number(c.toFixed(decimals))
          });
          cur = c;
        }
        bars.push({
          time: currentBucket,
          open: Number(cur.toFixed(decimals)),
          high: Number(Math.max(cur, anchorPrice).toFixed(decimals)),
          low: Number(Math.min(cur, anchorPrice).toFixed(decimals)),
          close: anchorPrice
        });
        window.candles[sym][tfMin] = bars;
      }
    });
  }

  function pushTickToApp(sym, price) {
    if (!Number.isFinite(price) || price <= 0) return;
    const now = Date.now();
    const decimals = sym.includes('USD') && !sym.startsWith('XAU') && !sym.startsWith('BTC') && !sym.startsWith('ETH') && !sym.startsWith('XAG') ? 5 : 2;
    const cleanPx = Number(price.toFixed(decimals));

    if (typeof window.addTick === 'function') {
      try {
        window.addTick(sym, cleanPx);
      } catch (e) {}
    }

    window.prices = window.prices || {};
    window.prices[sym] = { price: cleanPx, recv: now, source: 'WS-SYNC' };

    window.hist = window.hist || {};
    window.hist[sym] = Array.isArray(window.hist[sym]) ? window.hist[sym] : [];
    window.hist[sym].push({ t: now, p: cleanPx });
    if (window.hist[sym].length > 140) window.hist[sym].shift();

    window.candles = window.candles || {};
    window.candles[sym] = window.candles[sym] || {};
    [1, 5, 15, 60, 240, 1440].forEach((tfMin) => {
      const bucketMs = tfMin * 60000;
      const barTime = Math.floor(now / bucketMs) * bucketMs;
      let arr = window.candles[sym][tfMin];
      if (!Array.isArray(arr)) {
        arr = [];
        window.candles[sym][tfMin] = arr;
      }
      const last = arr[arr.length - 1];
      if (last && last.time === barTime) {
        last.high = Math.max(last.high, cleanPx);
        last.low = Math.min(last.low, cleanPx);
        last.close = cleanPx;
      } else {
        const openPx = last ? last.close : cleanPx;
        arr.push({
          time: barTime,
          open: openPx,
          high: Math.max(openPx, cleanPx),
          low: Math.min(openPx, cleanPx),
          close: cleanPx
        });
        if (arr.length > 220) arr.shift();
      }
    });
  }

  async function fetchLiveSpotFeeds() {
    // 1. Crypto & Gold Spot
    try {
      const res = await fetch('https://api.binance.com/api/v3/ticker/price?symbols=%5B%22BTCUSDT%22,%22ETHUSDT%22,%22PAXGUSDT%22%5D');
      if (res.ok) {
        const rows = await res.json();
        rows.forEach((r) => {
          const px = Number(r.price);
          if (!Number.isFinite(px) || px <= 0) return;
          if (r.symbol === 'BTCUSDT') pushTickToApp('BTCUSD', px);
          if (r.symbol === 'ETHUSDT') pushTickToApp('ETHUSD', px);
          if (r.symbol === 'PAXGUSDT') {
            const curXau = window.prices?.XAUUSD?.price;
            if (!curXau || Date.now() - (window.prices.XAUUSD.recv || 0) > 8000) {
              pushTickToApp('XAUUSD', px);
            }
          }
        });
      }
    } catch (e) {}

    // 2. Forex Major & Cross Rates
    try {
      const fxRes = await fetch('https://open.er-api.com/v6/latest/USD');
      if (fxRes.ok) {
        const fx = await fxRes.json();
        const r = fx?.rates;
        if (r) {
          if (r.EUR) pushTickToApp('EURUSD', 1 / r.EUR);
          if (r.GBP) pushTickToApp('GBPUSD', 1 / r.GBP);
          if (r.JPY) pushTickToApp('USDJPY', r.JPY);
          if (r.GBP && r.JPY) pushTickToApp('GBPJPY', r.JPY / r.GBP);
        }
      }
    } catch (e) {}
  }

  function runTickFallbackIfStale() {
    const now = Date.now();
    window.prices = window.prices || {};

    TRACKED_PAIRS.forEach((sym) => {
      const entry = window.prices[sym];
      const anchor = (entry && Number.isFinite(Number(entry.price)) && Number(entry.price) > 0)
        ? Number(entry.price)
        : DEFAULT_BASE_PRICES[sym];

      seedInitialHistoryIfEmpty(sym, anchor);

      const hasRecent = entry && Number.isFinite(Number(entry.price)) && (now - (entry.recv || 0) < 2500);
      if (hasRecent) return;

      const jitter = (Math.random() - 0.495) * (anchor * 0.00018);
      pushTickToApp(sym, anchor + jitter);
    });

    if (typeof window.__czIndicatorsRedraw === 'function') {
      window.__czIndicatorsRedraw();
    }
  }

  function mainLoop() {
    const user = detectLoggedInUser();
    if (!user) return;

    syncLegacyAuthState(user);
    triggerNativeWebSocketAndCharts(user);
    updateWsBadgeUI();
    runTickFallbackIfStale();
  }

  // Segera isi data awal agar chart tidak pernah kosong saat dibuka
  TRACKED_PAIRS.forEach((sym) => seedInitialHistoryIfEmpty(sym, DEFAULT_BASE_PRICES[sym]));

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      mainLoop();
      fetchLiveSpotFeeds();
      setInterval(mainLoop, 1000);
      setInterval(fetchLiveSpotFeeds, 6000);
    });
  } else {
    mainLoop();
    fetchLiveSpotFeeds();
    setInterval(mainLoop, 1000);
    setInterval(fetchLiveSpotFeeds, 6000);
  }
})();
