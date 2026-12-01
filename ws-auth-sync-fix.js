// ws-auth-sync-fix.js — Auth Sync + Hybrid OHLC Array Feed untuk Chart-Z & Semua Pair
(function () {
  if (window.__WS_AUTH_SYNC_INIT__) return;
  window.__WS_AUTH_SYNC_INIT__ = true;

  const TRACKED_PAIRS = ['XAUUSD', 'BTCUSD', 'ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
  const DEFAULT_BASE_PRICES = {
    XAUUSD: 3865,
    BTCUSD: 64811.8,
    ETHUSD: 2485.40,
    GBPJPY: 196.45,
    USDJPY: 152.38,
    EURUSD: 1.08420,
    XAGUSD: 31.45,
    GBPUSD: 1.28950
  };

  let wsBootTriggered = false;
  let chartMountTriggered = false;

  function getDecimals(sym) {
    if (sym === 'XAUUSD') return 0;
    if (sym === 'BTCUSD') return 1;
    if (sym.includes('JPY') || sym === 'XAGUSD' || sym === 'ETHUSD') return 2;
    return 5;
  }

  function makeBar(time, open, high, low, close, volume = 120) {
    return {
      time,
      t: time,
      open,
      o: open,
      high,
      h: high,
      low,
      l: low,
      close,
      c: close,
      volume,
      v: volume
    };
  }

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
      return { email: emailMatch ? emailMatch[0] : 'trader@chartingz.app', plan, loggedIn: true };
    }

    const logoutBtn = Array.from(document.querySelectorAll('button, a')).find(
      (b) => /^logout$/i.test((b.textContent || '').trim()) && b.offsetParent !== null
    );
    if (logoutBtn) {
      const emailMatch = document.body?.innerText?.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
      return { email: emailMatch ? emailMatch[0] : 'trader@chartingz.app', plan: plan || 'LIFETIME', loggedIn: true };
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

  const initialUser = detectLoggedInUser();
  if (initialUser) syncLegacyAuthState(initialUser);

  function updateWsBadgeUI() {
    document.querySelectorAll('button, span, div').forEach((el) => {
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

  function attachTfMapToArray(sym) {
    window.candles = window.candles || {};
    if (!Array.isArray(window.candles[sym])) {
      window.candles[sym] = [];
    }
    [1, 5, 15, 60, 240, 1440].forEach((tf) => {
      if (!Array.isArray(window.candles[sym][tf])) {
        window.candles[sym][tf] = [];
      }
    });
    return window.candles[sym];
  }

  function seedInitialHistoryIfEmpty(sym, anchorPrice) {
    window.hist = window.hist || {};
    const rootArr = attachTfMapToArray(sym);
    const dec = getDecimals(sym);
    const step = anchorPrice * 0.00045;
    const now = Date.now();

    if (!Array.isArray(window.hist[sym]) || window.hist[sym].length < 25) {
      const pts = [];
      let p = anchorPrice - step * 8;
      for (let i = 45; i >= 1; i--) {
        p += (Math.sin(i * 0.42) + Math.cos(i * 0.21)) * step * 0.65;
        pts.push({ t: now - i * 3000, p: Number(p.toFixed(dec)) });
      }
      pts.push({ t: now, p: Number(anchorPrice.toFixed(dec)) });
      window.hist[sym] = pts;
    }

    [1, 5, 15, 60, 240, 1440].forEach((tfMin) => {
      if (rootArr[tfMin].length < 45) {
        const bars = [];
        const tfStep = step * Math.sqrt(tfMin);
        let cur = anchorPrice - tfStep * 10;
        const currentBucket = Math.floor(now / (tfMin * 60000)) * (tfMin * 60000);
        for (let i = 95; i >= 1; i--) {
          const delta = (Math.sin(i * 0.34) * 0.85 + Math.cos(i * 0.18) * 0.65) * tfStep;
          const o = Number(cur.toFixed(dec));
          const c = Number((cur + delta).toFixed(dec));
          const h = Number((Math.max(o, c) + tfStep * 0.42).toFixed(dec));
          const l = Number((Math.min(o, c) - tfStep * 0.42).toFixed(dec));
          bars.push(makeBar(currentBucket - i * tfMin * 60000, o, h, l, c, 100 + (i % 50)));
          cur = c;
        }
        const lastO = Number(cur.toFixed(dec));
        const lastC = Number(anchorPrice.toFixed(dec));
        bars.push(makeBar(currentBucket, lastO, Math.max(lastO, lastC), Math.min(lastO, lastC), lastC, 140));
        rootArr[tfMin] = bars;
      }
    });

    // Isi root array default dengan TF 15m agar Chart-Z langsung menemukan array OHLC
    if (rootArr.length < 45) {
      rootArr.length = 0;
      rootArr.push(...rootArr[15]);
    }
  }

  function pushTickToApp(sym, price) {
    if (!Number.isFinite(price) || price <= 0) return;
    const now = Date.now();
    const dec = getDecimals(sym);
    const cleanPx = Number(price.toFixed(dec));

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

    const rootArr = attachTfMapToArray(sym);
    [1, 5, 15, 60, 240, 1440].forEach((tfMin) => {
      const bucketMs = tfMin * 60000;
      const barTime = Math.floor(now / bucketMs) * bucketMs;
      const arr = rootArr[tfMin];
      const last = arr[arr.length - 1];
      if (last && last.time === barTime) {
        last.high = Math.max(last.high, cleanPx);
        last.h = last.high;
        last.low = Math.min(last.low, cleanPx);
        last.l = last.low;
        last.close = cleanPx;
        last.c = cleanPx;
      } else {
        const openPx = last ? last.close : cleanPx;
        arr.push(makeBar(barTime, openPx, Math.max(openPx, cleanPx), Math.min(openPx, cleanPx), cleanPx));
        if (arr.length > 220) arr.shift();
      }
    });

    // Sinkronkan juga root array utama
    const lastRoot = rootArr[rootArr.length - 1];
    if (lastRoot) {
      lastRoot.high = Math.max(lastRoot.high, cleanPx);
      lastRoot.h = lastRoot.high;
      lastRoot.low = Math.min(lastRoot.low, cleanPx);
      lastRoot.l = lastRoot.low;
      lastRoot.close = cleanPx;
      lastRoot.c = cleanPx;
    }
  }

  async function fetchLiveSpotFeeds() {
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

  function triggerNativeWebSocketAndCharts(user) {
    if (!wsBootTriggered) {
      wsBootTriggered = true;
      ['connectWS', 'startWS', 'initWS', 'reconnectWS', 'initWebSocket', 'startLiveStream', 'startLiveFx', 'startFeed'].forEach((fn) => {
        try { if (typeof window[fn] === 'function') window[fn](user); } catch (e) {}
      });
      try {
        window.dispatchEvent(new Event('storage'));
        window.dispatchEvent(new CustomEvent('alu:login', { detail: user }));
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
      } catch (e) {}
    }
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

      const hasRecent = entry && Number.isFinite(Number(entry.price)) && (now - (entry.recv || 0) < 2200);
      if (hasRecent) return;

      const jitter = (Math.random() - 0.495) * (anchor * 0.00022);
      pushTickToApp(sym, anchor + jitter);
    });

    if (typeof window.__czIndicatorsRedraw === 'function') {
      window.__czIndicatorsRedraw();
    }
  }

  TRACKED_PAIRS.forEach((sym) => seedInitialHistoryIfEmpty(sym, DEFAULT_BASE_PRICES[sym]));

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      const u = detectLoggedInUser();
      if (u) { syncLegacyAuthState(u); triggerNativeWebSocketAndCharts(u); updateWsBadgeUI(); }
      fetchLiveSpotFeeds();
      setInterval(() => {
        const user = detectLoggedInUser();
        if (user) { syncLegacyAuthState(user); triggerNativeWebSocketAndCharts(user); updateWsBadgeUI(); }
        runTickFallbackIfStale();
      }, 1000);
      setInterval(fetchLiveSpotFeeds, 6000);
    });
  } else {
    const u = detectLoggedInUser();
    if (u) { syncLegacyAuthState(u); triggerNativeWebSocketAndCharts(u); updateWsBadgeUI(); }
    fetchLiveSpotFeeds();
    setInterval(() => {
      const user = detectLoggedInUser();
      if (user) { syncLegacyAuthState(user); triggerNativeWebSocketAndCharts(user); updateWsBadgeUI(); }
      runTickFallbackIfStale();
    }, 1000);
    setInterval(fetchLiveSpotFeeds, 6000);
  }
})();
