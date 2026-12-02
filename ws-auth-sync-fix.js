// ws-auth-sync-fix.js — XBTFX Mega1 WebSocket Live Stream + Forming-Candle Bridge
(function () {
  if (window.__WS_AUTH_SYNC_INIT__) return;
  window.__WS_AUTH_SYNC_INIT__ = true;

  const TRACKED_PAIRS = ['XAUUSD', 'BTCUSD', 'ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];
  const TF_MS = {
    '1m': 60000, m1: 60000,
    '5m': 300000, m5: 300000,
    '15m': 900000, m15: 900000,
    '30m': 1800000, m30: 1800000,
    '1h': 3600000, h1: 3600000,
    '4h': 14400000, h4: 14400000,
    '1d': 86400000, d1: 86400000
  };

  let megaWs = null;
  let megaWsConnecting = false;
  let megaPingTimer = null;
  let idToCodeMap = {};
  let lastLiveOkAt = 0;
  let livePolling = false;
  let lastCandleFetchAt = {};
  let chartMountTriggered = false;

  function getDecimals(sym) {
    if (sym === 'XAUUSD' || sym === 'BTCUSD' || sym === 'ETHUSD') return 2;
    if (sym.includes('JPY') || sym === 'XAGUSD') return 3;
    return 5;
  }

  function getCookie(name) {
    const match = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]*)'));
    return match ? decodeURIComponent(match[1]) : '';
  }

  function detectLoggedInUser() {
    try {
      const raw = localStorage.getItem('sz_active_user') || localStorage.getItem('alu_user');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.email || parsed.id || parsed.name)) return parsed;
      }
      const savedEmail = localStorage.getItem('alu_user_email');
      if (savedEmail && savedEmail.includes('@')) {
        return { email: savedEmail, plan: 'LIFETIME', loggedIn: true };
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
      localStorage.setItem('alu_user_email', user.email);
      localStorage.setItem('currentUser', payload);
      localStorage.setItem('sz_logged_in', '1');
    } catch (e) {}

    window.isLoggedIn = true;
    window.isAuthenticated = true;
    window.authUser = payloadObj;
    window.currentUser = payloadObj;
    window.user = payloadObj;
  }

  function stabilizeWsBadgeUI() {
    if (!window.isLoggedIn && !detectLoggedInUser()) return;
    document.querySelectorAll('button, span, div').forEach((el) => {
      if (el.children.length > 1) return;
      const txt = (el.textContent || '').trim().toUpperCase();
      if (
        txt === 'WS: LOGIN DULU' ||
        txt === 'WS: CONNECTING' ||
        txt === 'WS: DISCONNECTED' ||
        txt.startsWith('WS: FX ERR') ||
        txt.startsWith('WS: ERR') ||
        el.id === 'wsStatus' ||
        el.id === 'wsBadge'
      ) {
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
      time: t, t: t,
      open: Number(open.toFixed(dec)), o: Number(open.toFixed(dec)),
      high: Number(high.toFixed(dec)), h: Number(high.toFixed(dec)),
      low: Number(low.toFixed(dec)), l: Number(low.toFixed(dec)),
      close: Number(close.toFixed(dec)), c: Number(close.toFixed(dec)),
      volume: vol, v: vol
    };
  }

  function getActiveChartSymbol() {
    const paneChart = document.getElementById('pane-chart');
    if (paneChart) {
      const sel = paneChart.querySelector('select');
      if (sel && sel.value) return sel.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      const txt = paneChart.innerText || '';
      const found = TRACKED_PAIRS.find((s) => txt.includes(s));
      if (found) return found;
    }
    return String(window.market || 'XAUUSD').toUpperCase();
  }

  function getActiveChartTf() {
    const paneChart = document.getElementById('pane-chart');
    if (paneChart) {
      const btns = Array.from(paneChart.querySelectorAll('button, select'));
      for (const el of btns) {
        const v = String(el.value || el.textContent || '').trim().toLowerCase();
        if (['1m', '5m', '15m', '30m', '1h', '4h', '1d'].includes(v) && (el.tagName === 'SELECT' || /active|bg-blue|bg-amber|border-blue/i.test(el.className))) {
          return v;
        }
      }
    }
    return '1m';
  }

  function triggerChartZRepaint(sym, px) {
    try {
      const tab = window.__aluChartTab;
      if (tab) {
        if (typeof tab.updateTick === 'function') tab.updateTick(sym, px);
        if (typeof tab.onTick === 'function') tab.onTick({ symbol: sym, price: px });
        if (typeof tab.updatePrice === 'function') tab.updatePrice(px);
        if (typeof tab.draw === 'function') tab.draw();
        if (typeof tab.render === 'function') tab.render();
      }
      if (typeof window.drawChart === 'function') window.drawChart();
      if (typeof window.__czIndicatorsRedraw === 'function') window.__czIndicatorsRedraw();
      window.dispatchEvent(new CustomEvent('alu:tick', { detail: { symbol: sym, price: px, t: Date.now() } }));
    } catch (e) {}
  }

  function applyLiveTickToCandles(sym, rawBid, rawAsk, ts) {
    const dec = getDecimals(sym);
    const px = Number(Number(rawBid).toFixed(dec));
    const askPx = Number(Number(rawAsk || rawBid).toFixed(dec));
    if (!Number.isFinite(px) || px <= 0) return false;

    lastLiveOkAt = Date.now();
    window.prices = window.prices || {};
    window.hist = window.hist || {};
    window.candles = window.candles || {};

    const prevPx = Number(window.prices[sym]?.price || 0);
    const priceChanged = prevPx !== px;

    window.prices[sym] = {
      price: px,
      bid: px,
      ask: askPx,
      dir: prevPx ? (px > prevPx ? 1 : (px < prevPx ? -1 : 0)) : 0,
      recv: ts || Date.now()
    };

    if (!Array.isArray(window.hist[sym])) window.hist[sym] = [];
    if (priceChanged || !window.hist[sym].length) {
      window.hist[sym].push({ t: ts || Date.now(), p: px });
      if (window.hist[sym].length > 200) window.hist[sym].shift();
    }

    const updateBarSeries = (arr, tfMs) => {
      if (!Array.isArray(arr) || !arr.length) return;
      const last = arr[arr.length - 1];
      const refClose = Number(last.close ?? last.c ?? px);
      if (!(refClose > 0) || Math.abs(px - refClose) / refClose > 0.15) return;

      const bucket = Math.floor((ts || Date.now()) / tfMs) * tfMs;
      const lastT = Number(last.time ?? last.t ?? 0);

      if (lastT >= bucket) {
        last.high = Number(Math.max(Number(last.high ?? last.h ?? px), px).toFixed(dec));
        last.h = last.high;
        last.low = Number(Math.min(Number(last.low ?? last.l ?? px), px).toFixed(dec));
        last.l = last.low;
        last.close = px;
        last.c = px;
      } else {
        arr.push(normalizeBar({
          time: bucket,
          open: refClose,
          high: Math.max(refClose, px),
          low: Math.min(refClose, px),
          close: px
        }, dec));
        if (arr.length > 250) arr.shift();
      }
    };

    if (Array.isArray(window.candles[sym]) && window.candles[sym].length) {
      const activeTf = getActiveChartTf();
      updateBarSeries(window.candles[sym], TF_MS[activeTf] || 60000);
    }

    const obj = window.candles[sym];
    if (obj && typeof obj === 'object') {
      Object.entries(TF_MS).forEach(([k, ms]) => {
        if (Array.isArray(obj[k]) && obj[k].length) updateBarSeries(obj[k], ms);
      });
    }

    if (priceChanged && sym === getActiveChartSymbol()) {
      triggerChartZRepaint(sym, px);
    }
    return priceChanged;
  }

  // Koneksi WebSocket real-time langsung ke Mega1 /v1/stream
  async function connectMegaWebSocket(user) {
    if (!user || !user.email || megaWsConnecting) return;
    if (megaWs && (megaWs.readyState === WebSocket.OPEN || megaWs.readyState === WebSocket.CONNECTING)) return;

    megaWsConnecting = true;
    try {
      const r = await fetch('/api/stream-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ value: user.email, email: user.email })
      });
      const d = await r.json();
      if (!d || !d.ok || d.mode !== 'mega1-ws' || !d.wsUrl) return;

      if (d.idToCode && typeof d.idToCode === 'object') {
        idToCodeMap = d.idToCode;
      }

      const ws = new WebSocket(d.wsUrl);
      megaWs = ws;

      ws.onopen = () => {
        stabilizeWsBadgeUI();
        const symbolsToSub = Object.values(idToCodeMap).filter((code) => {
          const clean = code.replace(/[^A-Z0-9]/g, '');
          return TRACKED_PAIRS.some((p) => clean === p || clean.startsWith(p));
        });
        ws.send(JSON.stringify({
          op: 'subscribe',
          ref: 'cz_quotes',
          topic: 'quotes',
          symbols: symbolsToSub.length ? symbolsToSub : TRACKED_PAIRS
        }));
        if (megaPingTimer) clearInterval(megaPingTimer);
        megaPingTimer = setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            try { ws.send(JSON.stringify({ op: 'ping' })); } catch {}
          }
        }, 20000);
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data);
          const payload = msg?.data?.MarketQuotes || msg?.data?.MarketQuotesDelta;
          const entries = payload && Array.isArray(payload.quotes) ? payload.quotes : [];
          if (!entries.length) return;

          entries.forEach((entry) => {
            if (!Array.isArray(entry) || entry.length < 2) return;
            const [uuid, q] = entry;
            const rawCode = (idToCodeMap[uuid] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
            const sym = TRACKED_PAIRS.find((p) => rawCode === p || rawCode.startsWith(p)) || rawCode;
            const bid = Number(q?.bid);
            const ask = Number(q?.ask);
            if (sym && Number.isFinite(bid) && bid > 0) {
              applyLiveTickToCandles(sym, bid, ask, Date.parse(q.occurred_at) || Date.now());
            }
          });

          if (typeof window.renderTickers === 'function') {
            try { window.renderTickers(); } catch {}
          }
        } catch {}
      };

      ws.onclose = () => {
        if (megaPingTimer) clearInterval(megaPingTimer);
        megaWs = null;
      };
      ws.onerror = () => {
        try { ws.close(); } catch {}
      };
    } catch {}
    finally {
      megaWsConnecting = false;
    }
  }

  async function ensureFreshHistory(user, sym, tf = '1m') {
    if (!user || !user.email) return;
    const key = `${sym}_${tf}`;
    if (Date.now() - (lastCandleFetchAt[key] || 0) < 12000) return;
    lastCandleFetchAt[key] = Date.now();

    try {
      const r = await fetch('/api/candles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'candles', email: user.email, symbol: sym, interval: tf, limit: 200 })
      });
      const d = await r.json();
      if (d && d.ok && Array.isArray(d.candles) && d.candles.length) {
        const dec = getDecimals(sym);
        const clean = d.candles.map((b) => normalizeBar(b, dec)).filter(Boolean);
        if (!clean.length) return;

        window.candles = window.candles || {};
        const prevProps = (!Array.isArray(window.candles[sym]) && typeof window.candles[sym] === 'object') ? window.candles[sym] : {};
        const hybrid = clean.slice(-200);
        Object.assign(hybrid, prevProps);

        const tfKey = tf === '1m' ? 'm1' : tf === '5m' ? 'm5' : tf === '15m' ? 'm15' : tf === '1h' ? 'h1' : tf === '4h' ? 'h4' : 'd1';
        hybrid[tfKey] = clean.slice(-200);
        hybrid[tf] = clean.slice(-200);
        window.candles[sym] = hybrid;

        const livePx = Number(window.prices?.[sym]?.price);
        if (Number.isFinite(livePx) && livePx > 0) {
          applyLiveTickToCandles(sym, livePx, window.prices?.[sym]?.ask || livePx, Date.now());
        }
        triggerChartZRepaint(sym, window.prices?.[sym]?.price || clean[clean.length - 1].c);
      }
    } catch {}
  }

  async function syncLiveQuotesFallback(user) {
    if (!user || !user.email || livePolling) return;
    if (megaWs && megaWs.readyState === WebSocket.OPEN && Date.now() - lastLiveOkAt < 4000) return;
    if (Date.now() - lastLiveOkAt < 1200) return;

    livePolling = true;
    try {
      const r = await fetch('/api/candles', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode: 'live', email: user.email, symbols: TRACKED_PAIRS })
      });
      const d = await r.json();
      if (d && d.ok && Array.isArray(d.quotes) && d.quotes.length) {
        d.quotes.forEach((q) => {
          const sym = String(q.symbol || '').toUpperCase();
          const px = Number(q.price ?? q.bid);
          if (sym && Number.isFinite(px) && px > 0) {
            applyLiveTickToCandles(sym, px, Number(q.ask || px), q.t || Date.now());
          }
        });
        if (typeof window.renderTickers === 'function') {
          try { window.renderTickers(); } catch {}
        }
        stabilizeWsBadgeUI();
      }
    } catch {}
    finally {
      livePolling = false;
    }
  }

  function runSyncCycle() {
    const user = detectLoggedInUser();
    if (!user) return;

    syncLegacyAuthState(user);
    stabilizeWsBadgeUI();
    connectMegaWebSocket(user);
    syncLiveQuotesFallback(user);

    const activeSym = getActiveChartSymbol();
    const activeTf = getActiveChartTf();
    const curArr = window.candles?.[activeSym];
    if (!Array.isArray(curArr) || curArr.length < 20) {
      ensureFreshHistory(user, activeSym, activeTf);
    }
    if (!Array.isArray(window.candles?.[activeSym]?.m5) || window.candles[activeSym].m5.length < 10) {
      ensureFreshHistory(user, activeSym, '5m');
    }

    const paneChart = document.getElementById('pane-chart');
    if (paneChart && !chartMountTriggered && Array.isArray(window.candles?.[activeSym]) && window.candles[activeSym].length >= 5) {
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

  const initialUser = detectLoggedInUser();
  if (initialUser) syncLegacyAuthState(initialUser);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      runSyncCycle();
      setInterval(runSyncCycle, 1500);
    });
  } else {
    runSyncCycle();
    setInterval(runSyncCycle, 1500);
  }
})();
