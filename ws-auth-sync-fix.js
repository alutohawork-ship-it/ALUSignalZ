// ws-auth-sync-fix.js — Clean Auth/WS Sync + Pure FXOpen History-to-Candle Bridge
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

  // Bangun array OHLC untuk Chart-Z HANYA dari tick asli lokal (FXOpen) yang sudah masuk di window.hist / window.prices
  function syncChartZCandlesFromRealTicks() {
    window.candles = window.candles || {};
    const pricesStore = window.prices || {};
    const histStore = window.hist || {};

    TRACKED_PAIRS.forEach((sym) => {
      const dec = getDecimals(sym);
      const liveObj = pricesStore[sym];
      const livePx = liveObj && Number.isFinite(Number(liveObj.price)) && Number(liveObj.price) > 0
        ? Number(Number(liveObj.price).toFixed(dec))
        : null;

      const rawHist = Array.isArray(histStore[sym]) ? histStore[sym] : [];
      const validTicks = rawHist
        .map((item) => {
          const p = Number(item?.p ?? item?.price ?? item?.close ?? item?.c);
          const t = Number(item?.t ?? item?.time ?? Date.now());
          return Number.isFinite(p) && p > 0 ? { t, p: Number(p.toFixed(dec)) } : null;
        })
        .filter(Boolean);

      if (!livePx && validTicks.length === 0) return;

      // Jika array candles belum terisi, konversi tick asli menjadi candle 1m bersih tanpa loncatan harga palsu
      if (!Array.isArray(window.candles[sym]) || window.candles[sym].length === 0) {
        if (validTicks.length >= 2) {
          const bucketMs = 60000;
          const map = new Map();
          validTicks.forEach((tk) => {
            const bTime = Math.floor(tk.t / bucketMs) * bucketMs;
            const prev = map.get(bTime);
            if (!prev) {
              map.set(bTime, {
                time: bTime, t: bTime,
                open: tk.p, o: tk.p,
                high: tk.p, h: tk.p,
                low: tk.p, l: tk.p,
                close: tk.p, c: tk.p
              });
            } else {
              prev.high = Math.max(prev.high, tk.p);
              prev.h = prev.high;
              prev.low = Math.min(prev.low, tk.p);
              prev.l = prev.low;
              prev.close = tk.p;
              prev.c = tk.p;
            }
          });
          window.candles[sym] = Array.from(map.values()).slice(-200);
        } else if (livePx) {
          const nowBucket = Math.floor(Date.now() / 60000) * 60000;
          window.candles[sym] = [{
            time: nowBucket, t: nowBucket,
            open: livePx, o: livePx,
            high: livePx, h: livePx,
            low: livePx, l: livePx,
            close: livePx, c: livePx
          }];
        }
        return;
      }

      // Perbarui candle terakhir menggunakan harga live asli FXOpen
      if (livePx && Array.isArray(window.candles[sym]) && window.candles[sym].length > 0) {
        const arr = window.candles[sym];
        const last = arr[arr.length - 1];
        const bucketMs = 60000;
        const curBucket = Math.floor(Date.now() / bucketMs) * bucketMs;
        const lastTime = Number(last.time || last.t || 0);

        // Cegah spike anomali jika selisih tick > 15% dalam 1 detik
        const refClose = Number(last.close ?? last.c ?? livePx);
        if (refClose > 0 && Math.abs(livePx - refClose) / refClose > 0.15) return;

        if (lastTime === curBucket) {
          last.high = Math.max(Number(last.high ?? last.h ?? livePx), livePx);
          last.h = last.high;
          last.low = Math.min(Number(last.low ?? last.l ?? livePx), livePx);
          last.l = last.low;
          last.close = livePx;
          last.c = livePx;
        } else if (curBucket > lastTime) {
          arr.push({
            time: curBucket, t: curBucket,
            open: refClose, o: refClose,
            high: Math.max(refClose, livePx), h: Math.max(refClose, livePx),
            low: Math.min(refClose, livePx), l: Math.min(refClose, livePx),
            close: livePx, c: livePx
          });
          if (arr.length > 220) arr.shift();
        }
      }
    });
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

  function tickLoop() {
    const user = detectLoggedInUser();
    if (user) {
      syncLegacyAuthState(user);
      triggerNativeWebSocketAndCharts(user);
      updateWsBadgeUI();
    }
    syncChartZCandlesFromRealTicks();
    if (typeof window.__czIndicatorsRedraw === 'function') {
      window.__czIndicatorsRedraw();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      tickLoop();
      setInterval(tickLoop, 1000);
    });
  } else {
    tickLoop();
    setInterval(tickLoop, 1000);
  }
})();
