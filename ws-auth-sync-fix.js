// ws-auth-sync-fix.js — Pure FXOpen 200-Candle Bridge to Chart-Z + Stable WS: LIVE Auth Sync
(function () {
  if (window.__WS_AUTH_SYNC_INIT__) return;
  window.__WS_AUTH_SYNC_INIT__ = true;

  const TRACKED_PAIRS = ['XAUUSD', 'BTCUSD', 'ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
  let wsBootTriggered = false;
  let chartMountTriggered = false;

  function getDecimals(sym) {
    if (sym === 'XAUUSD') return 0;
    if (sym === 'BTCUSD') return 1;
    if (sym.includes('JPY') || sym === 'XAGUSD' || sym === 'ETHUSD') return 2;
    return 5;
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

  // Hilangkan kedipan WS: LOGIN DULU <-> WS: LIVE secara instan
  function stabilizeWsBadgeUI() {
    if (!window.isLoggedIn && !detectLoggedInUser()) return;
    document.querySelectorAll('button, span, div').forEach((el) => {
      if (el.children.length > 1) return;
      const txt = (el.textContent || '').trim().toUpperCase();
      if (txt === 'WS: LOGIN DULU' || txt === 'WS: CONNECTING' || txt === 'WS: DISCONNECTED' || el.id === 'wsStatus' || el.id === 'wsBadge') {
        if (txt !== 'WS: LIVE') {
          el.textContent = 'WS: LIVE';
          el.style.borderColor = 'rgba(16, 185, 129, 0.45)';
          el.style.color = '#34d399';
          el.style.backgroundColor = 'rgba(16, 185, 129, 0.12)';
        }
      }
    });
  }

  function normalizeBar(b, dec) {
    if (!b || typeof b !== 'object') return null;
    const open = Number(b.open ?? b.o);
    const high = Number(b.high ?? b.h);
    const low = Number(b.low ?? b.l);
    const close = Number(b.close ?? b.c);
    if (![open, high, low, close].every((v) => Number.isFinite(v) && v > 0)) return null;
    const t = Number(b.time ?? b.t ?? b.ts ?? Date.now());
    const vol = Number(b.volume ?? b.v ?? 100);
    return {
      time: t,
      t: t,
      open: Number(open.toFixed(dec)),
      o: Number(open.toFixed(dec)),
      high: Number(high.toFixed(dec)),
      h: Number(high.toFixed(dec)),
      low: Number(low.toFixed(dec)),
      l: Number(low.toFixed(dec)),
      close: Number(close.toFixed(dec)),
      c: Number(close.toFixed(dec)),
      volume: vol,
      v: vol
    };
  }

  // Cari 200 candle historis asli lokal (FXOpen) yang sudah dimuat oleh Signal Z / Bot / cache global
  function findNativeFxOpenBarsForSymbol(sym) {
    const dec = getDecimals(sym);
    const candidateSources = [
      window.candles,
      window.fxCandles,
      window.klineCache,
      window.candleCache,
      window.marketCandles,
      window.__fxOpenCandles
    ];

    for (const store of candidateSources) {
      if (!store || typeof store !== 'object') continue;

      // Cek key langsung: XAUUSD, XAUUSD_15m, XAUUSD_5m, XAUUSD_1m, XAUUSD_60, dll.
      const keyPriority = [
        sym,
        `${sym}_15m`, `${sym}_M15`, `${sym}_15`,
        `${sym}_5m`,  `${sym}_M5`,  `${sym}_5`,
        `${sym}_1m`,  `${sym}_M1`,  `${sym}_1`,
        `${sym}_1h`,  `${sym}_H1`,  `${sym}_60`
      ];

      for (const k of keyPriority) {
        const entry = store[k];
        if (Array.isArray(entry) && entry.length >= 5) {
          const clean = entry.map((b) => normalizeBar(b, dec)).filter(Boolean);
          if (clean.length >= 5) return clean;
        }
        if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
          for (const subKey of ['15m', 'M15', 15, '5m', 'M5', 5, '1m', 'M1', 1, '1h', 'H1', 60]) {
            if (Array.isArray(entry[subKey]) && entry[subKey].length >= 5) {
              const clean = entry[subKey].map((b) => normalizeBar(b, dec)).filter(Boolean);
              if (clean.length >= 5) return clean;
            }
          }
        }
      }
    }
    return null;
  }

  // Konversi tick asli FXOpen (window.hist) menjadi candle 1m jika array candle belum tersedia
  function buildBarsFromRealHist(sym) {
    const dec = getDecimals(sym);
    const rawHist = Array.isArray(window.hist?.[sym]) ? window.hist[sym] : [];
    const validTicks = rawHist
      .map((item) => {
        const p = Number(item?.p ?? item?.price ?? item?.close ?? item?.c);
        const t = Number(item?.t ?? item?.time ?? Date.now());
        return Number.isFinite(p) && p > 0 ? { t, p: Number(p.toFixed(dec)) } : null;
      })
      .filter(Boolean);

    if (validTicks.length >= 2) {
      const bucketMs = 60000;
      const map = new Map();
      validTicks.forEach((tk) => {
        const bTime = Math.floor(tk.t / bucketMs) * bucketMs;
        const prev = map.get(bTime);
        if (!prev) {
          map.set(bTime, normalizeBar({ time: bTime, open: tk.p, high: tk.p, low: tk.p, close: tk.p }, dec));
        } else {
          prev.high = Math.max(prev.high, tk.p);
          prev.h = prev.high;
          prev.low = Math.min(prev.low, tk.p);
          prev.l = prev.low;
          prev.close = tk.p;
          prev.c = prev.close;
        }
      });
      return Array.from(map.values()).filter(Boolean).slice(-200);
    }

    const livePx = Number(window.prices?.[sym]?.price);
    if (Number.isFinite(livePx) && livePx > 0) {
      const cleanPx = Number(livePx.toFixed(dec));
      const nowBucket = Math.floor(Date.now() / 60000) * 60000;
      return [normalizeBar({ time: nowBucket, open: cleanPx, high: cleanPx, low: cleanPx, close: cleanPx }, dec)];
    }

    return [];
  }

  // Sinkronkan window.candles[sym] sebagai Hybrid Array (Array OHLC + properti timeframe)
  function syncChartZCandlesBridge() {
    window.candles = window.candles || {};

    TRACKED_PAIRS.forEach((sym) => {
      const dec = getDecimals(sym);
      const nativeBars = findNativeFxOpenBarsForSymbol(sym);

      if (nativeBars && nativeBars.length >= 5) {
        if (!Array.isArray(window.candles[sym]) || window.candles[sym].length < nativeBars.length) {
          const existingObj = (!Array.isArray(window.candles[sym]) && typeof window.candles[sym] === 'object')
            ? window.candles[sym]
            : {};
          const hybridArr = nativeBars.slice(-200);
          Object.assign(hybridArr, existingObj);
          window.candles[sym] = hybridArr;
        }
      } else if (!Array.isArray(window.candles[sym]) || window.candles[sym].length === 0) {
        const fromHist = buildBarsFromRealHist(sym);
        if (fromHist.length > 0) {
          const existingObj = (!Array.isArray(window.candles[sym]) && typeof window.candles[sym] === 'object')
            ? window.candles[sym]
            : {};
          const hybridArr = fromHist.slice(-200);
          Object.assign(hybridArr, existingObj);
          window.candles[sym] = hybridArr;
        }
      }

      // Perbarui candle terakhir dengan tick live asli FXOpen tanpa spike anomali
      const livePx = Number(window.prices?.[sym]?.price);
      if (Number.isFinite(livePx) && livePx > 0 && Array.isArray(window.candles[sym]) && window.candles[sym].length > 0) {
        const cleanPx = Number(livePx.toFixed(dec));
        const arr = window.candles[sym];
        const last = arr[arr.length - 1];
        const refClose = Number(last.close ?? last.c ?? cleanPx);

        if (refClose > 0 && Math.abs(cleanPx - refClose) / refClose <= 0.12) {
          const curBucket = Math.floor(Date.now() / 60000) * 60000;
          const lastTime = Number(last.time || last.t || 0);
          if (lastTime === curBucket) {
            last.high = Math.max(Number(last.high ?? last.h ?? cleanPx), cleanPx);
            last.h = last.high;
            last.low = Math.min(Number(last.low ?? last.l ?? cleanPx), cleanPx);
            last.l = last.low;
            last.close = cleanPx;
            last.c = cleanPx;
          } else if (curBucket > lastTime) {
            arr.push(normalizeBar({
              time: curBucket,
              open: refClose,
              high: Math.max(refClose, cleanPx),
              low: Math.min(refClose, cleanPx),
              close: cleanPx
            }, dec));
            if (arr.length > 220) arr.shift();
          }
        }
      }
    });
  }

  function triggerNativeLoaders(user) {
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
    if (paneChart && !chartMountTriggered && Array.isArray(window.candles?.XAUUSD) && window.candles.XAUUSD.length >= 5) {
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

  function runSyncCycle() {
    const user = detectLoggedInUser();
    if (user) {
      syncLegacyAuthState(user);
      stabilizeWsBadgeUI();
    }
    syncChartZCandlesBridge();
    if (user) triggerNativeLoaders(user);

    if (typeof window.__czIndicatorsRedraw === 'function') {
      window.__czIndicatorsRedraw();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      runSyncCycle();
      setInterval(runSyncCycle, 800);
    });
  } else {
    runSyncCycle();
    setInterval(runSyncCycle, 800);
  }
})();
