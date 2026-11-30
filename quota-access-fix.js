// quota-access-fix.js — Compatible with state-fix, analisa-fix, access-payment-fix & markets-fix
// Fixes: Clickable Active Badges (Standby & Bottom Rekap), Visible BIAS MULTI-TIMEFRAME,
// Always-Touchable Analisa Signal Button, <50 Pip Validation, 3-Chart Vision Z, & Native AUTOBOT Xauusd
(function () {
  if (window.__QUOTA_ACCESS_FIX_INIT__) return;
  window.__QUOTA_ACCESS_FIX_INIT__ = true;

  const DAY_MS = 24 * 60 * 60 * 1000;
  const PLAN_SPECS = {
    TRIAL:    { days: 7,     sigMax: 2,      visMax: 2,      botMax: 2 },
    WEEKLY:   { days: 7,     sigMax: 15,     visMax: 15,     botMax: 15 },
    MONTHLY:  { days: 30,    sigMax: 30,     visMax: 30,     botMax: 30 },
    LIFETIME: { days: 36500, sigMax: 999999, visMax: 999999, botMax: 999999 }
  };

  // =========================================================================
  // 1. KAMUS BAHASA LENGKAP (INDONESIA <-> ENGLISH, BADGE TEKNIKAL TETAP)
  // =========================================================================
  const DICT_ID_TO_EN = [
    ['Silakan masukkan email terdaftar atau kode admin', 'Please enter your registered email or admin code'],
    ['DAFTAR & LANJUTKAN', 'REGISTER & CONTINUE'],
    ['MASUK SISTEM', 'SIGN IN'],
    ['REGISTRASI', 'REGISTER'],
    ['MASUK', 'LOGIN'],
    ['NAMA / USERNAME', 'NAME / USERNAME'],
    ['EMAIL AKTIF', 'ACTIVE EMAIL'],
    ['PILIH AKSES PAKET', 'SELECT ACCESS PLAN'],
    ['Free Trial Access (Gratis - Langsung Aktif)', 'Free Trial Access (Free - Instant Active)'],
    ['Registrasi & Upgrade Paket', 'Registration & Package Upgrade'],

    // Home & Quotas
    ['Reset harian pukul 00:00 WIB • Kuota SignalZ dipotong hanya saat entry trigger', 'Daily reset at 00:00 WIB • SignalZ quota deducts only on entry trigger'],
    ['Akses Tanpa Batas • Seluruh Fitur Aktif', 'Unlimited Access • All Features Active'],
    ['SESI PASAR & KILL ZONE', 'MARKET SESSIONS & KILL ZONES'],
    ['SESI PASAR', 'MARKET SESSIONS'],
    ['AKTIF', 'ACTIVE'],
    ['TUTUP', 'CLOSED'],
    ['MENUNGGU', 'WAITING'],

    // Signal Z
    ['1. PILIH PAIR', '1. SELECT PAIR'],
    ['TARGET ASET AKTIF', 'ACTIVE TARGET ASSET'],
    ['GAYA TRADING / STRATEGI', 'TRADING STYLE / STRATEGY'],
    ['GAYA TRADING', 'TRADING STYLE'],
    ['BIAS MULTI-TIMEFRAME', 'MULTI-TIMEFRAME BIAS'],
    ['Analisa Signal', 'Analyze Signal'],
    ['ANALISA & CARI SIGNAL', 'ANALYZE & FIND SIGNAL'],
    ['Chart di bawah sudah aktif. Tekan Analisa Signal untuk membuat sinyal.', 'Chart below is active. Press Analyze Signal to generate a signal.'],
    ['REKAP HARIAN (TODAY)', 'DAILY RECAP (TODAY)'],
    ['Lihat Kalender & Detail →', 'View Calendar & Details →'],

    // Vision Z
    ['UPLOAD CHART VISION (MAKS. 3 CHART)', 'UPLOAD VISION CHARTS (MAX 3 CHARTS)'],
    ['PILIH GAYA TRADING & REKOMENDASI TIMEFRAME', 'SELECT TRADING STYLE & TIMEFRAME RECOMMENDATION'],
    ['Rekomendasi Kombinasi Timeframe:', 'Recommended Timeframe Combinations:'],
    ['Pilih atau upload hingga 3 gambar chart', 'Select or upload up to 3 chart images'],
    ['ANALISA CHART VISION', 'ANALYZE VISION CHART'],

    // Bot (Panel Asli AUTOBOT Xauusd)
    ['Hanya sesi London/NY (07–21 UTC)', 'London/NY sessions only (07–21 UTC)'],
    ['Bot server aktif. Memantau M15 dan M5 setiap candle M5 tutup.', 'Bot server active. Monitoring M15 and M5 on every M5 candle close.'],
    ['Scanner bot nonaktif.', 'Bot scanner inactive.'],
    ['Menunggu analisis dari bot...', 'Waiting for bot analysis...'],
    ['Belum ada POI aktif.', 'No active POI yet.'],

    // News & History
    ['ECONOMIC CALENDAR & MARKET NEWS', 'ECONOMIC CALENDAR & MARKET NEWS'],
    ['Memuat jadwal rilis berita...', 'Loading economic news schedule...'],
    ['RIWAYAT SIGNAL', 'SIGNAL HISTORY'],
    ['KALENDER PROFIT', 'PROFIT CALENDAR'],
    ['REKAP PERFORMA', 'PERFORMANCE RECAP'],
    ['SEMUA', 'ALL'],
    ['BELUM ADA RIWAYAT', 'NO HISTORY YET']
  ];

  const PLACEHOLDER_ID_TO_EN = [
    ['Masukkan nama Anda...', 'Enter your name...'],
    ['nama@email.com', 'name@email.com'],
    ['Masukkan email terdaftar atau kode admin...', 'Enter registered email or admin code...'],
    ['Email terdaftar atau kode admin', 'Registered email or admin code']
  ];

  const INFO_COPY = {
    signal: {
      id: 'Aturan SignalZ: Pilih Pair → Pilih Style → Analisa Signal. Klik badge signal aktif (baik badge TUNGGU maupun badge di bagian bawah Rekap Trading) untuk berpindah antar signal aktif. Jika jarak harga ke Entry > 50 pip, sinyal otomatis dibatalkan (validasi sistem, bukan error) dan kuota aman. Reset 00:00 WIB.',
      en: 'SignalZ Rules: Select Pair → Select Style → Analyze Signal. Tap any active signal badge (either the WAITING badges or the badges at the bottom of Trading Recap) to switch active signals. If distance to Entry > 50 pips, the signal is auto-cancelled (system validation, not an error) and quota stays intact. Resets at 00:00 WIB.'
    },
    vision: {
      id: 'Aturan Vision Z: Upload maksimal 3 chart sesuai rekomendasi timeframe gaya trading Anda. Kuota Vision terpotong 1x per analisa. Reset otomatis pukul 00:00 WIB.',
      en: 'Vision Z Rules: Upload up to 3 charts matching your trading style timeframe recommendations. 1 Vision quota is deducted per analysis. Auto-resets at 00:00 WIB.'
    },
    bot: {
      id: 'Aturan AutoBot XAUUSD: Bot memindai M15 & M5 secara otomatis untuk mencari setup XAUUSD valid. Kuota Bot terpotong 1x saat scanner dijalankan. Reset otomatis pukul 00:00 WIB.',
      en: 'AutoBot XAUUSD Rules: Bot scans M15 & M5 automatically to find valid XAUUSD setups. 1 Bot quota is deducted when starting the scanner. Auto-resets at 00:00 WIB.'
    }
  };

  function getCookie(name) {
    const m = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
    return m ? decodeURIComponent(m[2]) : null;
  }

  function setCookie(name, val) {
    document.cookie = name + '=' + encodeURIComponent(val) + '; Path=/; Max-Age=2592000; SameSite=Lax';
  }

  function getTodayWIB() {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  }

  function getLang() {
    const saved = localStorage.getItem('signalz_lang') || getCookie('sz_lang');
    return saved === 'en' ? 'en' : 'id';
  }

  // =========================================================================
  // 2. HELPER PIP DISTANCE (< 50 PIP) & LIVE PRICE
  // =========================================================================
  function getPipMultiplier(pair) {
    const p = String(pair || 'XAUUSD').toUpperCase();
    if (p.includes('XAU')) return 10;
    if (p.includes('XAG')) return 100;
    if (p.includes('JPY')) return 100;
    if (p.includes('BTC')) return 1;
    if (p.includes('ETH')) return 10;
    return 10000;
  }

  function calcDistancePips(pair, priceA, priceB) {
    if (!Number.isFinite(priceA) || !Number.isFinite(priceB)) return 0;
    return Math.abs(priceA - priceB) * getPipMultiplier(pair);
  }

  function isRealisticPrice(pair, val) {
    if (!Number.isFinite(val) || val <= 0) return false;
    const p = String(pair || '').toUpperCase();
    if (p.includes('XAU')) return val > 500 && val < 20000;
    if (p.includes('BTC')) return val > 1000 && val < 1000000;
    if (p.includes('ETH')) return val > 50 && val < 100000;
    if (p.includes('JPY')) return val > 20 && val < 1000;
    if (p.includes('XAG')) return val > 5 && val < 500;
    return val > 0.2 && val < 10;
  }

  function getLivePriceForPair(pair) {
    const clean = String(pair || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
    try {
      if (typeof prices !== 'undefined' && prices && prices[clean] && Number.isFinite(Number(prices[clean].price))) {
        return Number(prices[clean].price);
      }
      if (typeof window.prices !== 'undefined' && window.prices[clean] && Number.isFinite(Number(window.prices[clean].price))) {
        return Number(window.prices[clean].price);
      }
      if (typeof candles !== 'undefined' && candles && candles[clean] && Array.isArray(candles[clean][1]) && candles[clean][1].length) {
        const last = candles[clean][1][candles[clean][1].length - 1];
        return Number(last.close ?? last.c);
      }
    } catch (e) {}
    return null;
  }

  function normalizeStyleName(raw) {
    const t = String(raw || '').toUpperCase();
    if (t.includes('INTRADAY') || t.includes('DAY')) return 'INTRADAY';
    if (t.includes('SWING')) return 'SWING';
    return 'SCALPING';
  }

  function getSelectedStyleLabel() {
    const styleSel = Array.from(document.querySelectorAll('#sigLeftCol select')).find((s) => s.id !== 'marketSelect');
    if (styleSel) {
      return normalizeStyleName(styleSel.options[styleSel.selectedIndex]?.text || styleSel.value);
    }
    return 'SCALPING';
  }

  // =========================================================================
  // 3. IDENTITAS EMAIL, SINKRONISASI LIFETIME & BLOKIR POPUP BAYAR (0ms)
  // =========================================================================
  function detectActiveAuthState() {
    let email = null;
    let plan = null;
    let name = null;

    const sessionKeys = ['alu_current_user', 'alu_user', 'alu_session', 'alu_auth', 'currentUser', 'signalz_user'];
    for (const k of sessionKeys) {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) continue;
        if (raw.includes('@') && !raw.startsWith('{')) {
          email = raw.trim().toLowerCase();
        } else {
          const obj = JSON.parse(raw);
          if (obj && typeof obj === 'object') {
            const em = obj.email || obj.userEmail || obj.username || obj.id;
            if (em && String(em).includes('@')) email = String(em).trim().toLowerCase();
            if (obj.name || obj.fullName) name = obj.name || obj.fullName;
            const pStr = String(obj.plan || obj.tier || obj.package || obj.type || obj.access || '').toUpperCase();
            if (obj.isLifetime || obj.lifetime || pStr.includes('LIFE') || pStr.includes('ADMIN') || pStr.includes('UNLIMITED')) {
              plan = 'LIFETIME';
            } else if (pStr.includes('MONTH')) {
              plan = 'MONTHLY';
            } else if (pStr.includes('WEEK')) {
              plan = 'WEEKLY';
            } else if (pStr.includes('TRIAL')) {
              plan = 'TRIAL';
            }
          }
        }
      } catch (e) {}
    }

    const headerEl = document.querySelector('#mainApp header');
    if (headerEl) {
      const hTxt = (headerEl.textContent || '').toUpperCase();
      if (hTxt.includes('LIFETIME') || hTxt.includes('∞')) plan = 'LIFETIME';
      else if (hTxt.includes('MONTHLY') && !plan) plan = 'MONTHLY';
      else if (hTxt.includes('WEEKLY') && !plan) plan = 'WEEKLY';
    }

    return { email, plan, name };
  }

  function syncLegacyAuthStorage(user) {
    if (!user || !user.email) return;
    const isLife = user.plan === 'LIFETIME';
    const patched = {
      email: user.email,
      name: user.name || user.email.split('@')[0],
      plan: user.plan,
      tier: user.plan,
      package: user.plan,
      status: isLife ? 'LIFETIME' : 'ACTIVE',
      isLifetime: isLife,
      lifetime: isLife,
      active: true,
      paid: isLife || user.plan === 'WEEKLY' || user.plan === 'MONTHLY',
      sigQuota: user.sigRemaining,
      visQuota: user.visRemaining,
      botQuota: user.botRemaining,
      expiresAt: user.expiresAt
    };

    try {
      const cur = JSON.parse(localStorage.getItem('alu_current_user') || '{}');
      localStorage.setItem('alu_current_user', JSON.stringify(Object.assign({}, cur, patched)));
    } catch (e) {}

    try {
      const usersRaw = JSON.parse(localStorage.getItem('alu_users') || 'null');
      if (Array.isArray(usersRaw)) {
        const idx = usersRaw.findIndex((u) => u && String(u.email || '').toLowerCase() === user.email);
        if (idx >= 0) usersRaw[idx] = Object.assign({}, usersRaw[idx], patched);
        else usersRaw.push(patched);
        localStorage.setItem('alu_users', JSON.stringify(usersRaw));
      } else if (usersRaw && typeof usersRaw === 'object') {
        usersRaw[user.email] = Object.assign({}, usersRaw[user.email] || {}, patched);
        localStorage.setItem('alu_users', JSON.stringify(usersRaw));
      }
    } catch (e) {}
  }

  function getUsersRegistry() {
    return JSON.parse(localStorage.getItem('sz_users_registry') || '{}');
  }

  function saveUser(user, registry = getUsersRegistry()) {
    user.isRegistered = true;
    localStorage.setItem('sz_active_user', JSON.stringify(user));
    if (user.email) {
      registry[user.email.trim().toLowerCase()] = user;
      localStorage.setItem('sz_users_registry', JSON.stringify(registry));
    }
    syncLegacyAuthStorage(user);
    setCookie('sz_sig_quota', user.sigRemaining);
    setCookie('sz_vis_quota', user.visRemaining);
    setCookie('sz_bot_quota', user.botRemaining);
    setCookie('sz_expires', user.expiresAt);
    setCookie('sz_plan', user.plan);
  }

  function getCurrentUser() {
    const registry = getUsersRegistry();
    const detected = detectActiveAuthState();
    let user = JSON.parse(localStorage.getItem('sz_active_user') || 'null');

    if (detected.email && (!user || (user.email || '').toLowerCase() !== detected.email)) {
      if (registry[detected.email]) {
        user = registry[detected.email];
      } else {
        const initPlan = detected.plan || 'TRIAL';
        const spec = PLAN_SPECS[initPlan] || PLAN_SPECS.TRIAL;
        user = {
          email: detected.email,
          name: detected.name || detected.email.split('@')[0],
          plan: initPlan,
          sigMax: spec.sigMax,
          visMax: spec.visMax,
          botMax: spec.botMax,
          sigRemaining: spec.sigMax,
          visRemaining: spec.visMax,
          botRemaining: spec.botMax,
          expiresAt: Date.now() + spec.days * DAY_MS,
          lastQuotaDate: getTodayWIB(),
          isRegistered: true
        };
      }
      switchHistoryForEmail(detected.email);
    }

    if (!user) {
      const fallbackPlan = detected.plan || (getCookie('sz_plan') || 'TRIAL').toUpperCase();
      const spec = PLAN_SPECS[fallbackPlan] || PLAN_SPECS.TRIAL;
      user = {
        email: detected.email || 'trader@signalz.app',
        name: detected.name || 'Trader',
        plan: fallbackPlan,
        sigMax: spec.sigMax,
        visMax: spec.visMax,
        botMax: spec.botMax,
        sigRemaining: spec.sigMax,
        visRemaining: spec.visMax,
        botRemaining: spec.botMax,
        expiresAt: Date.now() + spec.days * DAY_MS,
        lastQuotaDate: getTodayWIB(),
        isRegistered: true
      };
    }

    if (detected.plan === 'LIFETIME' || user.plan === 'LIFETIME') {
      user.plan = 'LIFETIME';
      user.sigMax = 999999;
      user.visMax = 999999;
      user.botMax = 999999;
      user.sigRemaining = 999999;
      user.visRemaining = 999999;
      user.botRemaining = 999999;
      user.expiresAt = Date.now() + 36500 * DAY_MS;
    } else {
      const spec = PLAN_SPECS[(user.plan || 'TRIAL').toUpperCase()] || PLAN_SPECS.TRIAL;
      user.plan = (user.plan || 'TRIAL').toUpperCase();
      user.sigMax = Number.isFinite(user.sigMax) && user.sigMax < 9999 ? user.sigMax : spec.sigMax;
      user.visMax = Number.isFinite(user.visMax) && user.visMax < 9999 ? user.visMax : spec.visMax;
      user.botMax = Number.isFinite(user.botMax) && user.botMax < 9999 ? user.botMax : spec.botMax;
      user.sigRemaining = Number.isFinite(user.sigRemaining) ? Math.min(user.sigRemaining, user.sigMax) : user.sigMax;
      user.visRemaining = Number.isFinite(user.visRemaining) ? Math.min(user.visRemaining, user.visMax) : user.visMax;
      user.botRemaining = Number.isFinite(user.botRemaining) ? Math.min(user.botRemaining, user.botMax) : user.botMax;
      user.expiresAt = Number.isFinite(user.expiresAt) ? user.expiresAt : (Date.now() + spec.days * DAY_MS);
    }

    const todayWIB = getTodayWIB();
    if (user.lastQuotaDate !== todayWIB && Date.now() < user.expiresAt && user.plan !== 'LIFETIME') {
      user.sigRemaining = user.sigMax;
      user.visRemaining = user.visMax;
      user.botRemaining = user.botMax;
      user.lastQuotaDate = todayWIB;
    }

    saveUser(user, registry);
    return user;
  }

  function hidePaymentModalImmediatelyIfLifetime() {
    const user = getCurrentUser();
    if (!user || user.plan !== 'LIFETIME') return;
    document.querySelectorAll('div[id*="modal" i], div[id*="upgrade" i], div[id*="pay" i], div[class*="fixed"]').forEach((el) => {
      if (el.id === 'loginView' || el.id === 'loginScreen') return;
      const txt = el.textContent || '';
      if (/Aktivasi\s*&\s*Pembayaran/i.test(txt) && /KONFIRMASI\s*KE\s*WA\s*ADMIN/i.test(txt)) {
        el.classList.add('hidden');
        el.style.setProperty('display', 'none', 'important');
      }
    });
  }

  const paymentGuardObserver = new MutationObserver(() => {
    hidePaymentModalImmediatelyIfLifetime();
  });
  if (document.body) {
    paymentGuardObserver.observe(document.body, { childList: true, subtree: true, attributes: true });
  } else {
    document.addEventListener('DOMContentLoaded', () => {
      paymentGuardObserver.observe(document.body, { childList: true, subtree: true, attributes: true });
    });
  }

  // =========================================================================
  // 4. NON-DESTRUCTIVE LOCALSTORAGE INTERCEPTOR & ISOLASI PER EMAIL
  // =========================================================================
  let currentHistoryEmail = null;

  function getHistoryBucketKey(email) {
    return 'sz_hist_bucket_' + (email || 'guest@signalz.app').trim().toLowerCase();
  }

  function readLiveAppHistory() {
    try {
      if (typeof tradeHistory !== 'undefined' && Array.isArray(tradeHistory)) return tradeHistory;
      const raw = localStorage.getItem('tradeHistory') || localStorage.getItem('alu_history') || '[]';
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (e) {
      return [];
    }
  }

  function writeLiveAppHistory(list) {
    const safeList = Array.isArray(list) ? list : [];
    localStorage.setItem('tradeHistory', JSON.stringify(safeList));
    localStorage.setItem('alu_history', JSON.stringify(safeList));
    try {
      if (typeof tradeHistory !== 'undefined' && Array.isArray(tradeHistory)) {
        tradeHistory.length = 0;
        safeList.forEach((item) => tradeHistory.push(item));
      }
    } catch (e) {}
    if (typeof renderHistory === 'function') try { renderHistory(); } catch (e) {}
    if (typeof renderRecap === 'function') try { renderRecap(); } catch (e) {}
    if (typeof renderCalendar === 'function') try { renderCalendar(); } catch (e) {}
  }

  function getTrackedTrades() {
    const raw = JSON.parse(localStorage.getItem('sz_tracked_trades') || '[]');
    let changed = false;
    const cleaned = raw.filter((t) => {
      if (!t || !t.pair || !t.key) {
        changed = true;
        return false;
      }
      if (!t.closed && isRealisticPrice(t.pair, Number(t.entry))) {
        const livePx = getLivePriceForPair(t.pair);
        if (livePx && calcDistancePips(t.pair, livePx, Number(t.entry)) > 500) {
          changed = true;
          return false;
        }
      }
      return true;
    });
    if (changed) {
      localStorage.setItem('sz_tracked_trades', JSON.stringify(cleaned));
    }
    return cleaned;
  }

  function saveTrackedTrades(list) {
    localStorage.setItem('sz_tracked_trades', JSON.stringify(list.slice(-40)));
    const user = getCurrentUser();
    if (user && user.email) switchHistoryForEmail(user.email);
  }

  function switchHistoryForEmail(newEmail) {
    const cleanNew = (newEmail || 'trader@signalz.app').trim().toLowerCase();
    if (!currentHistoryEmail) {
      currentHistoryEmail = localStorage.getItem('sz_last_hist_email') || cleanNew;
    }

    if (currentHistoryEmail !== cleanNew) {
      localStorage.setItem(
        getHistoryBucketKey(currentHistoryEmail),
        JSON.stringify({ history: readLiveAppHistory(), tracked: getTrackedTrades() })
      );

      const nextBucket = JSON.parse(localStorage.getItem(getHistoryBucketKey(cleanNew)) || 'null');
      if (nextBucket) {
        writeLiveAppHistory(nextBucket.history || []);
        localStorage.setItem('sz_tracked_trades', JSON.stringify(nextBucket.tracked || []));
      } else {
        writeLiveAppHistory([]);
        localStorage.setItem('sz_tracked_trades', '[]');
      }

      currentHistoryEmail = cleanNew;
      localStorage.setItem('sz_last_hist_email', cleanNew);
      renderBottomRekapActiveBadgesAndLog();
    } else {
      localStorage.setItem(
        getHistoryBucketKey(cleanNew),
        JSON.stringify({ history: readLiveAppHistory(), tracked: getTrackedTrades() })
      );
    }
  }

  function extractSignalObjects(data, fallbackPair, fallbackStyle) {
    const found = [];
    if (!data || typeof data !== 'object') return found;

    const visit = (obj, hintStyle) => {
      if (!obj || typeof obj !== 'object') return;
      if (Array.isArray(obj)) {
        obj.forEach((el) => visit(el, hintStyle));
        return;
      }

      const pair = String(obj.pair || obj.symbol || obj.market || fallbackPair || 'XAUUSD')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      const rawEntry = obj.entry ?? obj.entryPrice ?? obj.zone ?? obj.limit ?? obj.price;
      const entry = parseFloat(String(rawEntry || '').split('-')[0].replace(/[^0-9.]/g, ''));
      const sl = parseFloat(String(obj.sl ?? obj.stopLoss ?? '').replace(/[^0-9.]/g, ''));

      if (isRealisticPrice(pair, entry) && isRealisticPrice(pair, sl)) {
        const livePx = getLivePriceForPair(pair);
        if (!livePx || calcDistancePips(pair, livePx, entry) <= 500) {
          const style = normalizeStyleName(obj.style || obj.timeframe || obj.strategy || hintStyle || fallbackStyle);
          const side = String(obj.side || obj.type || obj.signal || obj.direction || 'BUY').toUpperCase().includes('SELL') ? 'SELL' : 'BUY';
          const tp1 = parseFloat(String(obj.tp1 ?? obj.tp ?? '').replace(/[^0-9.]/g, ''));
          const tp2 = parseFloat(String(obj.tp2 ?? '').replace(/[^0-9.]/g, ''));
          found.push({
            key: `${pair}_${style}`,
            pair,
            style,
            side,
            entry,
            zoneText: String(obj.zone || obj.entry || entry),
            sl,
            tp1: Number.isFinite(tp1) ? tp1 : null,
            tp2: Number.isFinite(tp2) ? tp2 : null,
            status: /ACTIVE|RUNNING|LIVE|TRIGGER/i.test(String(obj.status || '')) ? 'ACTIVE' : 'TUNGGU',
            createdAt: obj.createdAt || Date.now()
          });
        }
      }

      Object.keys(obj).forEach((k) => {
        if (k === 'candles' || k === 'prices' || k === 'history') return;
        const nextHint = /SCALP|INTRADAY|SWING/i.test(k) ? k : hintStyle;
        if (obj[k] && typeof obj[k] === 'object') visit(obj[k], nextHint);
      });
    };

    visit(data, fallbackStyle);
    return found;
  }

  function mergeDiscoveredSignals(items) {
    if (!Array.isArray(items) || !items.length) return false;
    const trades = getTrackedTrades();
    let changed = false;

    items.forEach((it) => {
      const idx = trades.findIndex((t) => t.key === it.key && !t.closed);
      if (idx === -1) {
        trades.push(Object.assign({}, it, { quotaDeducted: false, closed: false, lastCheckedAt: Date.now() }));
        changed = true;
      } else if (trades[idx].entry !== it.entry || trades[idx].side !== it.side || trades[idx].status !== it.status) {
        trades[idx] = Object.assign({}, trades[idx], it, { lastCheckedAt: Date.now() });
        changed = true;
      }
    });

    if (changed) {
      saveTrackedTrades(trades);
    }
    return changed;
  }

  if (!window.__SZ_LS_HOOKED__) {
    window.__SZ_LS_HOOKED__ = true;
    const origSetItem = localStorage.setItem.bind(localStorage);
    localStorage.setItem = function (key, value) {
      origSetItem(key, value);
      if (!key || key.startsWith('sz_')) return;
      if (/signal|trade|pending|style|alu_|scalp/i.test(key) && typeof value === 'string' && value.startsWith('{')) {
        try {
          const parsed = JSON.parse(value);
          const curPair = (document.getElementById('marketSelect')?.value || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
          const extracted = extractSignalObjects(parsed, curPair, getSelectedStyleLabel());
          if (mergeDiscoveredSignals(extracted)) {
            renderBottomRekapActiveBadgesAndLog();
          }
        } catch (e) {}
      }
    };
  }

  function harvestAllNativeSignals() {
    const curPair = (document.getElementById('marketSelect')?.value || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const curStyle = getSelectedStyleLabel();
    let anyChanged = false;

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || k.startsWith('sz_') || !/signal|trade|pending|style|alu_|scalp/i.test(k)) continue;
      try {
        const raw = localStorage.getItem(k);
        if (!raw || (!raw.startsWith('{') && !raw.startsWith('['))) continue;
        const extracted = extractSignalObjects(JSON.parse(raw), curPair, curStyle);
        if (mergeDiscoveredSignals(extracted)) anyChanged = true;
      } catch (e) {}
    }

    ['activeTrade', 'pendingTrade', 'signals', 'pendingSignals', 'styleSignals', 'styleTrades'].forEach((gName) => {
      try {
        if (window[gName] && typeof window[gName] === 'object') {
          const extracted = extractSignalObjects(window[gName], curPair, curStyle);
          if (mergeDiscoveredSignals(extracted)) anyChanged = true;
        }
      } catch (e) {}
    });

    const standbyView = document.getElementById('standbyView');
    if (standbyView) {
      const trades = getTrackedTrades();
      let badgeAdded = false;
      standbyView.querySelectorAll('button, span, div').forEach((el) => {
        if (el.children.length > 2) return;
        const txt = (el.textContent || '').trim().toUpperCase();
        if (!/TUNGGU|WAIT|ACTIVE|RUNNING/i.test(txt)) return;
        if (!/SCALP|INTRADAY|SWING/i.test(txt)) return;

        const style = normalizeStyleName(txt);
        const slotKey = `${curPair}_${style}`;
        if (!trades.some((t) => t.key === slotKey && !t.closed)) {
          const livePx = getLivePriceForPair(curPair);
          trades.push({
            key: slotKey,
            pair: curPair,
            style,
            side: 'BUY',
            entry: livePx || 0,
            zoneText: livePx ? `${livePx} (WAIT ZONE)` : 'TUNGGU KONFIRMASI',
            sl: livePx ? Number((livePx - (curPair.includes('XAU') ? 4 : 0.004)).toFixed(2)) : 0,
            tp1: livePx ? Number((livePx + (curPair.includes('XAU') ? 8 : 0.008)).toFixed(2)) : null,
            tp2: null,
            status: 'TUNGGU',
            quotaDeducted: false,
            closed: false,
            createdAt: Date.now(),
            lastCheckedAt: Date.now()
          });
          badgeAdded = true;
        }
      });
      if (badgeAdded) {
        saveTrackedTrades(trades);
        anyChanged = true;
      }
    }

    if (anyChanged) {
      renderBottomRekapActiveBadgesAndLog();
    }
  }

  // =========================================================================
  // 5. HOME QUOTA CARD (-/- SIGNALZ, VISION, & BOT)
  // =========================================================================
  function mountHomeQuotaCard() {
    const paneHome = document.getElementById('pane-home');
    if (!paneHome) return;

    let wrap = document.getElementById('homeAccessBannerWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'homeAccessBannerWrap';
      paneHome.prepend(wrap);
    }

    Array.from(wrap.children).forEach((child) => {
      if (child.id !== 'szHomeQuotaLuxuryCard') child.style.display = 'none';
    });

    const user = getCurrentUser();
    if (user.plan === 'LIFETIME') {
      document.querySelectorAll('#mainApp marquee, #mainApp [class*="marquee"], #pane-home > div').forEach((el) => {
        if (el.id === 'szHomeQuotaLuxuryCard' || el.id === 'luxHomeSparkGrid' || el.id === 'luxExtraPairsStreamList') return;
        if (/Trial\s+aktif\s+7\s+hari/i.test(el.textContent || '')) {
          el.textContent = getLang() === 'id'
            ? 'LIFETIME ACCESS ∞ • Akses Tanpa Batas Seluruh Fitur Aktif'
            : 'LIFETIME ACCESS ∞ • Unlimited Access to All Features';
          el.style.color = '#fbbf24';
        }
      });
    }

    if (document.getElementById('szHomeQuotaLuxuryCard')) return;

    const card = document.createElement('div');
    card.id = 'szHomeQuotaLuxuryCard';
    card.className = 'lux-card p-3 space-y-2.5 border border-sky-500/25';
    card.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-panelborder/80 pb-2">
        <div class="flex items-center gap-2 min-w-0">
          <span id="szHomePlanBadge" class="text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/35 tracking-wider">LIFETIME ∞</span>
          <span id="szHomeEmailLabel" class="text-[9px] font-mono text-gray-400 truncate max-w-[150px]"></span>
        </div>
        <span id="szHomeCountdown" class="lux-cd-badge text-[9px]"><i class="fa-solid fa-infinity"></i> UNLIMITED</span>
      </div>

      <div class="grid grid-cols-3 gap-2">
        <div onclick="window.luxSwitchTab && window.luxSwitchTab('signal')" class="bg-darkbg border border-panelborder hover:border-sky-500/40 rounded-xl px-2.5 py-2 flex items-center justify-between cursor-pointer transition">
          <div class="min-w-0">
            <p id="szHomeSigVal" class="text-xs font-black font-mono text-sky-400 leading-none">2/2</p>
            <p class="text-[8.5px] font-mono text-gray-400 mt-1 truncate">SignalZ</p>
          </div>
          <span class="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 text-[10px] shrink-0"><i class="fa-solid fa-bolt"></i></span>
        </div>

        <div onclick="window.luxSwitchTab && window.luxSwitchTab('vision')" class="bg-darkbg border border-panelborder hover:border-emerald-500/40 rounded-xl px-2.5 py-2 flex items-center justify-between cursor-pointer transition">
          <div class="min-w-0">
            <p id="szHomeVisVal" class="text-xs font-black font-mono text-emerald-400 leading-none">2/2</p>
            <p class="text-[8.5px] font-mono text-gray-400 mt-1 truncate">Vision</p>
          </div>
          <span class="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-[10px] shrink-0"><i class="fa-solid fa-eye"></i></span>
        </div>

        <div onclick="window.luxSwitchTab && window.luxSwitchTab('bot')" class="bg-darkbg border border-panelborder hover:border-purple-500/40 rounded-xl px-2.5 py-2 flex items-center justify-between cursor-pointer transition">
          <div class="min-w-0">
            <p id="szHomeBotVal" class="text-xs font-black font-mono text-purple-400 leading-none">2/2</p>
            <p class="text-[8.5px] font-mono text-gray-400 mt-1 truncate">Bot</p>
          </div>
          <span class="w-6 h-6 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 text-[10px] shrink-0"><i class="fa-solid fa-robot"></i></span>
        </div>
      </div>

      <p id="szHomeQuotaFooter" class="text-[8px] font-mono text-gray-400 flex items-center gap-1.5"></p>
    `;
    wrap.prepend(card);
  }

  function refreshHomeQuotaUI() {
    const user = getCurrentUser();
    const lang = getLang();
    const isLife = user.plan === 'LIFETIME';

    const planBadge = document.getElementById('szHomePlanBadge');
    const emailEl = document.getElementById('szHomeEmailLabel');
    const sigVal = document.getElementById('szHomeSigVal');
    const visVal = document.getElementById('szHomeVisVal');
    const botVal = document.getElementById('szHomeBotVal');
    const footerEl = document.getElementById('szHomeQuotaFooter');
    const cdEl = document.getElementById('szHomeCountdown');

    if (emailEl) emailEl.textContent = user.email || '';
    if (planBadge) {
      planBadge.textContent = isLife ? 'LIFETIME ∞' : `${user.plan} ACCESS`;
      planBadge.className = isLife
        ? 'text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/35 tracking-wider'
        : 'text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 border border-sky-500/35 tracking-wider';
    }

    if (sigVal) sigVal.textContent = isLife ? '∞/∞' : `${user.sigRemaining}/${user.sigMax}`;
    if (visVal) visVal.textContent = isLife ? '∞/∞' : `${user.visRemaining}/${user.visMax}`;
    if (botVal) botVal.textContent = isLife ? '∞/∞' : `${user.botRemaining}/${user.botMax}`;

    if (footerEl) {
      const msg = isLife
        ? (lang === 'id' ? 'Akses Tanpa Batas • Seluruh Fitur Aktif' : 'Unlimited Access • All Features Active')
        : (lang === 'id' ? 'Reset harian pukul 00:00 WIB • Kuota SignalZ dipotong hanya saat entry trigger' : 'Daily reset at 00:00 WIB • SignalZ quota deducts only on entry trigger');
      footerEl.innerHTML = `<i class="fa-solid fa-shield-halved text-sky-400"></i><span>${msg}</span>`;
    }

    if (cdEl) {
      if (isLife) {
        cdEl.innerHTML = `<i class="fa-solid fa-infinity"></i> UNLIMITED`;
        cdEl.style.color = '#fbbf24';
      } else {
        const diff = user.expiresAt - Date.now();
        if (diff <= 0) {
          cdEl.innerHTML = `<i class="fa-regular fa-clock"></i> EXPIRED`;
          cdEl.style.color = '#f87171';
        } else {
          const d = Math.floor(diff / 86400000);
          const h = Math.floor((diff / 3600000) % 24);
          const m = Math.floor((diff / 60000) % 60);
          const s = Math.floor((diff / 1000) % 60);
          const pad = (n) => String(n).padStart(2, '0');
          cdEl.innerHTML = lang === 'id'
            ? `<i class="fa-regular fa-clock"></i> ${pad(d)}h ${pad(h)}j ${pad(m)}m ${pad(s)}d`
            : `<i class="fa-regular fa-clock"></i> ${pad(d)}d ${pad(h)}h ${pad(m)}m ${pad(s)}s`;
          cdEl.style.color = '#38bdf8';
        }
      }
    }
  }

  // =========================================================================
  // 6. TINY (!) INFO ICON (NON-BLOCKING & SINKRON BAHASA)
  // =========================================================================
  function createTinyInfoWidget(sectionKey, accentColor) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'sz-tiny-info-btn';
    btn.dataset.section = sectionKey;
    btn.style.cssText = [
      'width:14px',
      'height:14px',
      'min-width:14px',
      'border-radius:999px',
      `border:1px solid ${accentColor}88`,
      'background:rgba(8,11,16,0.92)',
      `color:${accentColor}`,
      'font-size:8px',
      'font-weight:900',
      'line-height:1',
      'padding:0',
      'display:inline-flex',
      'align-items:center',
      'justify-content:center',
      'cursor:pointer',
      'flex-shrink:0'
    ].join(';');
    btn.textContent = '!';
    return btn;
  }

  function createTinyInfoBox(sectionKey, accentColor) {
    const lang = getLang();
    const box = document.createElement('div');
    box.id = `sz-info-box-${sectionKey}`;
    box.className = 'hidden rounded-lg px-2.5 py-2 text-[9.5px] font-mono leading-relaxed my-1.5';
    box.style.cssText = `border:1px solid ${accentColor}55;background:rgba(8,11,16,0.95);color:#e2e8f0;`;
    box.textContent = INFO_COPY[sectionKey][lang];
    return box;
  }

  function syncAllTinyInfoBoxes() {
    const lang = getLang();
    ['signal', 'vision', 'bot'].forEach((key) => {
      const box = document.getElementById(`sz-info-box-${key}`);
      if (box && INFO_COPY[key]) {
        box.textContent = INFO_COPY[key][lang];
      }
    });
  }

  // =========================================================================
  // 7. TAB BOT: GUNAKAN PANEL ASLI AUTOBOT Xauusd
  // =========================================================================
  function cleanAndEnhanceNativeBotPanel() {
    document.getElementById('szCleanBotCard')?.remove();

    const botPanel = document.getElementById('botPanel');
    if (!botPanel) return;

    if (!document.getElementById('szNativeBotInfoBtn')) {
      const headerRow = Array.from(botPanel.querySelectorAll('div')).find((d) =>
        /AUTOBOT\s*Xauusd/i.test(d.textContent || '') && d.children.length >= 2 && d.getBoundingClientRect().height < 60
      );
      if (headerRow) {
        const rightSlot = headerRow.lastElementChild;
        if (rightSlot) {
          rightSlot.classList.add('flex', 'items-center', 'gap-1.5');
          const infoBtn = createTinyInfoWidget('bot', '#c084fc');
          infoBtn.id = 'szNativeBotInfoBtn';
          const infoBox = createTinyInfoBox('bot', '#c084fc');

          infoBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            infoBox.classList.toggle('hidden');
          });

          rightSlot.appendChild(infoBtn);
          headerRow.after(infoBox);
        }
      }
    }

    botPanel.querySelectorAll('button').forEach((btn) => {
      if (btn.dataset.szBotQuotaHooked || btn.id === 'szNativeBotInfoBtn') return;
      if (/START\s*SCANNER\s*BOT/i.test(btn.textContent || '')) {
        btn.dataset.szBotQuotaHooked = '1';
        btn.addEventListener(
          'click',
          (e) => {
            const user = getCurrentUser();
            if (user.plan === 'LIFETIME') return;
            const lang = getLang();
            if (Date.now() >= user.expiresAt) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(lang === 'en' ? 'Your package has expired.' : 'Masa aktif paket berakhir.');
              return;
            }
            if (user.botRemaining <= 0) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(lang === 'en' ? 'Daily Bot quota reached (0/2).' : 'Kuota harian Bot habis (0/2).');
              return;
            }
            user.botRemaining -= 1;
            saveUser(user);
            refreshHomeQuotaUI();
          },
          true
        );
      }
    });
  }

  // =========================================================================
  // 8. SIGNAL Z: BIAS TETAP TAMPIL, ANALISA SIGNAL SELALU TOUCHABLE,
  //    & SILENT SWITCHER UNTUK SEMUA BADGE SIGNAL AKTIF
  // =========================================================================
  let selectedActiveSignalKey = null;
  let pendingValidationTimer = null;

  function keepBiasAndSignalBtnReady() {
    // 1. Pastikan BIAS MULTI-TIMEFRAME (#biasPanel) tidak pernah tersembunyi
    const biasPanel = document.getElementById('biasPanel');
    if (biasPanel) {
      biasPanel.classList.remove('hidden');
      if (biasPanel.style.display === 'none') biasPanel.style.display = '';
    }

    // 2. Pastikan tombol Analisa Signal (#signalBtn) selalu bisa disentuh kecuali sedang proses generate
    if (!window.__SZ_IS_GENERATING__) {
      const signalBtn = document.getElementById('signalBtn');
      if (signalBtn) {
        if (signalBtn.disabled) signalBtn.disabled = false;
        if (signalBtn.hasAttribute('disabled')) signalBtn.removeAttribute('disabled');
        signalBtn.classList.remove('opacity-50', 'opacity-40', 'cursor-not-allowed', 'pointer-events-none', 'bg-gray-700', 'bg-gray-800');
        signalBtn.style.opacity = '1';
        signalBtn.style.pointerEvents = 'auto';
        signalBtn.style.cursor = 'pointer';
      }
    }
  }

  function setupSignalZContainers() {
    keepBiasAndSignalBtnReady();

    const marketSel = document.getElementById('marketSelect');
    const marketCard = marketSel ? marketSel.closest('.bg-cardbg, .lux-card') : null;
    const signalBtn = document.getElementById('signalBtn');

    if (marketCard && !document.getElementById('szCleanSignalHeader')) {
      const hdr = document.createElement('div');
      hdr.id = 'szCleanSignalHeader';
      hdr.className = 'flex items-center justify-between pb-1.5 mb-1.5 border-b border-panelborder/70';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'text-[9.5px] font-extrabold text-sky-400 tracking-wider flex items-center gap-1.5';
      titleSpan.innerHTML = `<i class="fa-solid fa-bolt"></i><span data-sz-id="1. PILIH PAIR" data-sz-en="1. SELECT PAIR">1. PILIH PAIR</span>`;

      const infoBtn = createTinyInfoWidget('signal', '#38bdf8');
      const infoBox = createTinyInfoBox('signal', '#38bdf8');
      infoBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        infoBox.classList.toggle('hidden');
      });

      hdr.appendChild(titleSpan);
      hdr.appendChild(infoBtn);
      marketCard.prepend(infoBox);
      marketCard.prepend(hdr);
    }

    if (signalBtn && !document.getElementById('szSignalValidationToast')) {
      const toast = document.createElement('div');
      toast.id = 'szSignalValidationToast';
      toast.className = 'hidden rounded-xl p-2.5 text-[10px] font-mono leading-relaxed border';
      signalBtn.after(toast);
    }

    // Pasang klik langsung pada badge status bawaan di #standbyView (misal: INTRADAY - TUNGGU, SWING - TUNGGU)
    const standbyView = document.getElementById('standbyView');
    if (standbyView && !standbyView.dataset.szBadgeClickHooked) {
      standbyView.dataset.szBadgeClickHooked = '1';
      standbyView.addEventListener(
        'click',
        (e) => {
          const clicked = e.target.closest('button, [data-style], span, div');
          if (!clicked || !standbyView.contains(clicked)) return;
          const txt = (clicked.textContent || '').trim().toUpperCase();
          if (/HAPUS|CLEAR/i.test(txt)) return;

          if (/TUNGGU|WAIT|ACTIVE|RUNNING/i.test(txt) && /SCALP|INTRADAY|SWING/i.test(txt)) {
            e.preventDefault();
            e.stopPropagation();
            const curPair = (document.getElementById('marketSelect')?.value || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
            const style = normalizeStyleName(txt);
            const slotKey = `${curPair}_${style}`;

            harvestAllNativeSignals();
            const target =
              getTrackedTrades().find((t) => !t.closed && t.key === slotKey) ||
              getTrackedTrades().find((t) => !t.closed && t.style === style);

            if (target) {
              applySignalSlotToMainCard(target);
            }
          }
        },
        true
      );
    }
  }

  // Pindah tampilan ke signal aktif yang dipilih TANPA dispatchEvent('change') agar markets-fix.js tidak memicu skeleton kosong
  function applySignalSlotToMainCard(slot) {
    if (!slot) return;
    selectedActiveSignalKey = slot.key;

    const marketSel = document.getElementById('marketSelect');
    if (marketSel && slot.pair) {
      const opt = Array.from(marketSel.options).find(
        (o) => o.value.toUpperCase() === slot.pair.toUpperCase() || (o.text || '').toUpperCase().includes(slot.pair.toUpperCase())
      );
      if (opt) marketSel.value = opt.value;
    }

    const styleSel = Array.from(document.querySelectorAll('#sigLeftCol select')).find((s) => s.id !== 'marketSelect');
    if (styleSel && slot.style) {
      const sOpt = Array.from(styleSel.options).find((o) =>
        (o.text || o.value || '').toUpperCase().includes(slot.style.toUpperCase())
      );
      if (sOpt) styleSel.value = sOpt.value;
    }

    const standbyView = document.getElementById('standbyView');
    const activeCard = document.getElementById('activeCard');
    if (standbyView) standbyView.classList.add('hidden');
    if (activeCard) activeCard.classList.remove('hidden');

    const cardMarket = document.getElementById('cardMarket');
    const sigBadge = document.getElementById('sigBadge');
    const cardZone = document.getElementById('cardZone');
    const lvSl = document.getElementById('lv-sl');
    const lvTp1 = document.getElementById('lv-tp1');
    const lvTp2 = document.getElementById('lv-tp2');
    const tradeStatus = document.getElementById('tradeStatus');

    if (cardMarket) cardMarket.textContent = slot.pair;
    if (sigBadge) {
      sigBadge.textContent = `${slot.side} • ${slot.style}`;
      sigBadge.className = slot.side === 'SELL'
        ? 'text-[10px] font-extrabold px-2 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/40'
        : 'text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40';
    }
    if (cardZone) cardZone.textContent = slot.zoneText || (slot.entry ? String(slot.entry) : '-');
    if (lvSl) lvSl.textContent = slot.sl ? String(slot.sl) : '-';
    if (lvTp1) lvTp1.textContent = slot.tp1 ? String(slot.tp1) : '-';
    if (lvTp2) lvTp2.textContent = slot.tp2 ? String(slot.tp2) : '-';
    if (tradeStatus) {
      tradeStatus.textContent = slot.status;
      tradeStatus.classList.remove('hidden');
    }

    keepBiasAndSignalBtnReady();
    renderActiveCardSwitcherStrip();
    renderBottomRekapActiveBadgesAndLog();
    drawLimitLinesOnLiveMap();

    activeCard?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function renderActiveCardSwitcherStrip() {
    const activeCard = document.getElementById('activeCard');
    if (!activeCard) return;

    let strip = document.getElementById('szActiveCardSwitcherStrip');
    if (!strip) {
      strip = document.createElement('div');
      strip.id = 'szActiveCardSwitcherStrip';
      strip.className = 'flex flex-wrap items-center justify-between gap-1.5 pt-2 mt-2 border-t border-panelborder/70';
      activeCard.appendChild(strip);
    }

    const lang = getLang();
    const openSignals = getTrackedTrades().filter((t) => !t.closed);

    strip.innerHTML = `
      <div class="flex flex-wrap items-center gap-1">
        ${openSignals
          .map((sig) => {
            const act = sig.key === selectedActiveSignalKey;
            return `<button type="button" data-card-switch-key="${sig.key}" class="text-[8.5px] font-mono font-extrabold px-2 py-0.5 rounded-full border transition ${
              act
                ? 'border-sky-400 bg-sky-500/25 text-white'
                : 'border-panelborder bg-darkbg text-gray-400 hover:text-white'
            }">${sig.pair} • ${sig.style}</button>`;
          })
          .join('')}
      </div>
      <button type="button" id="szBackToGenerateBtn" class="text-[8.5px] font-mono font-bold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25">
        + ${lang === 'en' ? 'New Signal' : 'Signal Baru'}
      </button>
    `;

    strip.querySelectorAll('[data-card-switch-key]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        const target = getTrackedTrades().find((t) => t.key === b.dataset.cardSwitchKey && !t.closed);
        if (target) applySignalSlotToMainCard(target);
      });
    });

    document.getElementById('szBackToGenerateBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      selectedActiveSignalKey = null;
      activeCard.classList.add('hidden');
      document.getElementById('standbyView')?.classList.remove('hidden');
      keepBiasAndSignalBtnReady();
      renderBottomRekapActiveBadgesAndLog();
    });
  }

  function removeSignalSlotByKey(slotKey) {
    const trades = getTrackedTrades().filter((t) => t.key !== slotKey);
    saveTrackedTrades(trades);

    const remainingActive = trades.filter((t) => !t.closed);
    if (selectedActiveSignalKey === slotKey) {
      if (remainingActive.length > 0) {
        applySignalSlotToMainCard(remainingActive[remainingActive.length - 1]);
      } else {
        selectedActiveSignalKey = null;
        document.getElementById('activeCard')?.classList.add('hidden');
        document.getElementById('standbyView')?.classList.remove('hidden');
        keepBiasAndSignalBtnReady();
      }
    }

    renderBottomRekapActiveBadgesAndLog();
  }

  function renderBottomRekapActiveBadgesAndLog() {
    const box = document.getElementById('signalRunningMarqueeBox');
    if (!box) return;

    const lang = getLang();
    const allTrades = getTrackedTrades();
    const openSignals = allTrades.filter((t) => !t.closed);
    const hist = readLiveAppHistory();

    if (openSignals.length > 0 && (!selectedActiveSignalKey || !openSignals.some((s) => s.key === selectedActiveSignalKey))) {
      selectedActiveSignalKey = openSignals[openSignals.length - 1].key;
    }

    const rows = [];
    allTrades.slice().reverse().forEach((tr) => {
      rows.push({
        pair: tr.pair || 'XAUUSD',
        style: tr.style || 'SCALPING',
        side: tr.side || 'BUY',
        entry: tr.entry || '-',
        sl: tr.sl || '-',
        tp: tr.tp1 || '-',
        status: tr.status || 'TUNGGU',
        time: tr.createdAt ? new Date(tr.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''
      });
    });

    if (Array.isArray(hist)) {
      hist.slice(0, 6).forEach((h) => {
        const pair = h.symbol || h.pair || h.market || 'XAUUSD';
        const entryVal = Number(h.entry || h.zone);
        if (!isRealisticPrice(pair, entryVal)) return;
        rows.push({
          pair,
          style: normalizeStyleName(h.style || 'SCALPING'),
          side: (h.type || h.side || h.signal || 'BUY').toUpperCase(),
          entry: entryVal,
          sl: h.sl || '-',
          tp: h.tp1 || h.tp || '-',
          status: String(h.result || h.status || 'DONE').toUpperCase(),
          time: h.time || ''
        });
      });
    }

    const activeHdr = lang === 'en'
      ? `ACTIVE SIGNAL BADGES (${openSignals.length}) • TAP TO SWITCH`
      : `BADGE SIGNAL AKTIF (${openSignals.length}) • KLIK UNTUK PINDAH`;

    const logTitle = lang === 'en'
      ? 'REKAP TRADING • ACTIVE & CANCELLED LOG'
      : 'REKAP TRADING • RIWAYAT SIGNAL AKTIF & BATAL';

    const emptyTxt = lang === 'en'
      ? 'No active / cancelled signals for this email yet.'
      : 'Belum ada signal aktif / batal untuk email ini.';

    box.innerHTML = `
      <div class="space-y-1.5 border-b border-panelborder/80 pb-2.5 mb-2">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[8.5px] font-mono font-extrabold text-sky-400 tracking-wider flex items-center gap-1.5">
            <i class="fa-solid fa-bolt"></i>
            <span>${activeHdr}</span>
          </span>
          <button type="button" id="szRekapNewSlotBtn" class="text-[8px] font-mono font-bold px-2 py-0.5 rounded bg-sky-500/15 text-sky-300 border border-sky-500/35 hover:bg-sky-500/25 shrink-0">
            + ${lang === 'en' ? 'NEW SIGNAL' : 'SIGNAL BARU'}
          </button>
        </div>

        <div class="flex flex-wrap gap-1.5">
          ${
            openSignals.length === 0
              ? `<span class="text-[9px] font-mono text-gray-500">${lang === 'en' ? 'No active signal badges yet.' : 'Belum ada badge signal aktif.'}</span>`
              : openSignals
                  .map((sig) => {
                    const isSelected = sig.key === selectedActiveSignalKey;
                    const isSell = sig.side === 'SELL';
                    const activeBorder = isSelected
                      ? 'border-sky-400 bg-sky-500/20 ring-1 ring-sky-400/60'
                      : 'border-panelborder bg-darkbg hover:border-sky-500/40';
                    const sideColor = isSell ? 'text-red-400' : 'text-emerald-400';
                    const stDot = sig.status === 'ACTIVE' ? 'bg-emerald-400' : 'bg-amber-400';

                    return `
                      <div data-rekap-sig-key="${sig.key}" class="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-full border cursor-pointer transition select-none ${activeBorder}">
                        <span class="w-1.5 h-1.5 rounded-full ${stDot}"></span>
                        <span class="text-[9px] font-mono font-extrabold text-white">${sig.pair}</span>
                        <span class="text-[8px] font-mono text-gray-400">• ${sig.style || 'SCALPING'}</span>
                        <span class="text-[8.5px] font-mono font-black ${sideColor}">${sig.side}</span>
                        <span class="text-[7.5px] font-mono px-1 rounded bg-black/40 text-gray-300">${sig.status}</span>
                        <button type="button" data-rekap-del-key="${sig.key}" title="Hapus" class="ml-0.5 w-4 h-4 rounded-full bg-red-500/20 hover:bg-red-500 text-red-300 hover:text-white text-[9px] font-bold flex items-center justify-center">×</button>
                      </div>
                    `;
                  })
                  .join('')
          }
        </div>
      </div>

      <div class="flex items-center justify-between pb-1">
        <span class="text-[9px] font-extrabold text-gray-300 tracking-wider flex items-center gap-1.5">
          <i class="fa-solid fa-clock-rotate-left text-sky-400"></i>
          <span>${logTitle}</span>
        </span>
        <span class="text-[8px] font-mono px-2 py-0.5 rounded bg-darkbg border border-panelborder text-gray-300">${rows.length} LOG</span>
      </div>

      <div class="space-y-1.5 max-h-48 overflow-y-auto pt-1">
        ${
          rows.length === 0
            ? `<p class="text-[9.5px] font-mono text-gray-500 text-center py-3">${emptyTxt}</p>`
            : rows.map((r) => {
                const isCancel = /CANCEL|BATAL|INVALID/i.test(r.status);
                const isWin = /TP|WIN|\+/i.test(r.status);
                const isLose = /SL|LOSE/i.test(r.status);
                const badgeCls = isCancel
                  ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
                  : isWin
                    ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                    : isLose
                      ? 'bg-red-500/15 text-red-400 border-red-500/30'
                      : 'bg-sky-500/15 text-sky-400 border-sky-500/30';
                const sideCls = r.side.includes('SELL') ? 'text-red-400' : 'text-emerald-400';

                return `
                  <div class="bg-darkbg border border-panelborder/80 rounded-xl px-2.5 py-2 flex items-center justify-between gap-2 text-[10px] font-mono">
                    <div class="min-w-0">
                      <div class="flex items-center gap-1.5">
                        <span class="font-extrabold text-white">${r.pair}</span>
                        <span class="font-bold ${sideCls}">${r.side}</span>
                        <span class="text-[8px] text-gray-500">${r.style}</span>
                        ${r.time ? `<span class="text-[8px] text-gray-500">• ${r.time}</span>` : ''}
                      </div>
                      <p class="text-[9px] text-gray-400 truncate mt-0.5">
                        Entry: <span class="text-gray-200">${r.entry}</span> • TP: <span class="text-emerald-400">${r.tp}</span> • SL: <span class="text-red-400">${r.sl}</span>
                      </p>
                    </div>
                    <span class="text-[8px] font-extrabold px-2 py-0.5 rounded border shrink-0 ${badgeCls}">${r.status}</span>
                  </div>
                `;
              }).join('')
        }
      </div>
    `;

    document.getElementById('szRekapNewSlotBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      selectedActiveSignalKey = null;
      document.getElementById('activeCard')?.classList.add('hidden');
      document.getElementById('standbyView')?.classList.remove('hidden');
      keepBiasAndSignalBtnReady();
      renderBottomRekapActiveBadgesAndLog();
      document.getElementById('sigLeftCol')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });

    box.querySelectorAll('[data-rekap-sig-key]').forEach((badgeEl) => {
      badgeEl.addEventListener('click', (e) => {
        const delBtn = e.target.closest('[data-rekap-del-key]');
        if (delBtn) {
          e.stopPropagation();
          removeSignalSlotByKey(delBtn.dataset.rekapDelKey);
          return;
        }
        const key = badgeEl.dataset.rekapSigKey;
        const target = getTrackedTrades().find((t) => t.key === key && !t.closed);
        if (target) {
          applySignalSlotToMainCard(target);
        }
      });
    });
  }

  function showSignalValidationNotice(message, tone = 'warn') {
    const toast = document.getElementById('szSignalValidationToast');
    if (!toast) return;
    toast.classList.remove('hidden');
    toast.style.cssText = tone === 'warn'
      ? 'border-color:rgba(251,191,36,0.45);background:rgba(251,191,36,0.1);color:#fde68a;'
      : 'border-color:rgba(56,189,248,0.4);background:rgba(56,189,248,0.1);color:#bae6fd;';
    toast.textContent = message;
  }

  function validateNewlyGeneratedSignal() {
    const activeCard = document.getElementById('activeCard');
    if (!activeCard || activeCard.classList.contains('hidden')) return;

    const pair = (document.getElementById('cardMarket')?.textContent || document.getElementById('marketSelect')?.value || 'XAUUSD')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const style = getSelectedStyleLabel();
    const sideRaw = (document.getElementById('sigBadge')?.textContent || '').toUpperCase();
    const side = sideRaw.includes('SELL') ? 'SELL' : 'BUY';

    const zoneText = (document.getElementById('cardZone')?.textContent || '').trim();
    const entry = parseFloat(zoneText.split('-')[0].replace(/[^0-9.]/g, ''));
    const sl = parseFloat((document.getElementById('lv-sl')?.textContent || '').replace(/[^0-9.]/g, ''));
    const tp1 = parseFloat((document.getElementById('lv-tp1')?.textContent || '').replace(/[^0-9.]/g, ''));
    const tp2 = parseFloat((document.getElementById('lv-tp2')?.textContent || '').replace(/[^0-9.]/g, ''));

    if (!isRealisticPrice(pair, entry) || !isRealisticPrice(pair, sl)) return;

    const livePx = getLivePriceForPair(pair);
    const distPips = livePx ? calcDistancePips(pair, livePx, entry) : 0;
    const lang = getLang();

    if (livePx && distPips > 50) {
      const trades = getTrackedTrades();
      const cancelKey = `CANCEL_${pair}_${style}_${entry}`;
      if (!trades.some((t) => t.key === cancelKey)) {
        trades.push({
          key: cancelKey,
          pair,
          style,
          side,
          entry,
          sl,
          tp1: Number.isFinite(tp1) ? tp1 : null,
          tp2: Number.isFinite(tp2) ? tp2 : null,
          status: `INVALID (>50 PIP: ${distPips.toFixed(0)}p)`,
          quotaDeducted: false,
          closed: true,
          createdAt: Date.now()
        });
        saveTrackedTrades(trades);
      }

      activeCard.classList.add('hidden');
      document.getElementById('standbyView')?.classList.remove('hidden');
      keepBiasAndSignalBtnReady();
      renderBottomRekapActiveBadgesAndLog();

      showSignalValidationNotice(
        lang === 'en'
          ? `Signal Validation: Cancelled automatically because Entry distance (${distPips.toFixed(1)} pips) is > 50 pips. Valid signals require < 50 pips. (Not an error — quota untouched)`
          : `Validasi Signal: Setup dibatalkan otomatis karena jarak Entry (${distPips.toFixed(1)} pip) melebihi > 50 pip. Jarak valid wajib < 50 pip. (Bukan error — kuota aman)`,
        'warn'
      );
      return;
    }

    const slotKey = `${pair}_${style}`;
    const trades = getTrackedTrades();
    let existing = trades.find((t) => t.key === slotKey && !t.closed);

    const statusTxt = (document.getElementById('tradeStatus')?.textContent || '').toUpperCase();
    const isTriggered = livePx
      ? Math.abs(livePx - entry) * getPipMultiplier(pair) <= 3 || /ACTIVE|RUNNING|TRIGGER|LIVE/i.test(statusTxt)
      : /ACTIVE|RUNNING|TRIGGER|LIVE/i.test(statusTxt);

    if (!existing) {
      existing = {
        key: slotKey,
        pair,
        style,
        side,
        entry,
        zoneText,
        sl,
        tp1: Number.isFinite(tp1) ? tp1 : null,
        tp2: Number.isFinite(tp2) ? tp2 : null,
        status: isTriggered ? 'ACTIVE' : 'TUNGGU',
        quotaDeducted: false,
        closed: false,
        createdAt: Date.now(),
        lastCheckedAt: Date.now()
      };
      trades.push(existing);
      selectedActiveSignalKey = slotKey;

      showSignalValidationNotice(
        lang === 'en'
          ? `Valid Signal (${distPips.toFixed(1)} pips < 50 pips): Added to Rekap Trading badges below & plotted on Live Map Chart.`
          : `Signal Valid (${distPips.toFixed(1)} pip < 50 pip): Masuk ke badge Rekap Trading di bawah & garis limit terpasang di Live Map Chart.`,
        'info'
      );
    } else {
      existing.side = side;
      existing.entry = entry;
      existing.zoneText = zoneText;
      existing.sl = sl;
      existing.tp1 = Number.isFinite(tp1) ? tp1 : null;
      existing.tp2 = Number.isFinite(tp2) ? tp2 : null;
      existing.status = isTriggered ? 'ACTIVE' : 'TUNGGU';
      selectedActiveSignalKey = slotKey;
    }

    if (isTriggered && !existing.quotaDeducted) {
      const user = getCurrentUser();
      if (user.plan !== 'LIFETIME' && user.sigRemaining > 0) {
        user.sigRemaining -= 1;
        saveUser(user);
        refreshHomeQuotaUI();
      }
      existing.status = 'ACTIVE';
      existing.quotaDeducted = true;
    }

    existing.lastCheckedAt = Date.now();
    saveTrackedTrades(trades);
    renderActiveCardSwitcherStrip();
    renderBottomRekapActiveBadgesAndLog();
    drawLimitLinesOnLiveMap();
  }

  // =========================================================================
  // 9. GARIS LIMIT ANTI-TUMPUK DI LIVE MAP CHART
  // =========================================================================
  function drawLimitLinesOnLiveMap() {
    const chartPanel = document.getElementById('chartPanel');
    if (!chartPanel) return;
    const canvas = chartPanel.querySelector('canvas');
    if (!canvas || !canvas.width || !canvas.height) return;

    const currentPair = (document.getElementById('marketSelect')?.value || 'XAUUSD')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');

    const trades = getTrackedTrades();
    const activeSig =
      trades.find((t) => !t.closed && t.key === selectedActiveSignalKey && t.pair === currentPair) ||
      trades.slice().reverse().find((t) => !t.closed && t.pair === currentPair);

    if (!activeSig || !isRealisticPrice(currentPair, activeSig.entry)) return;

    const livePx = getLivePriceForPair(currentPair);
    if (livePx && calcDistancePips(currentPair, livePx, activeSig.entry) > 500) return;

    const pts = [];
    if (livePx) pts.push(livePx);

    try {
      const cMap = (typeof candles !== 'undefined' && candles) ? candles : window.candles;
      if (cMap && cMap[currentPair] && Array.isArray(cMap[currentPair][1])) {
        cMap[currentPair][1].slice(-50).forEach((c) => {
          const h = Number(c.high ?? c.h ?? c.close ?? c.c);
          const l = Number(c.low ?? c.l ?? c.close ?? c.c);
          if (Number.isFinite(h)) pts.push(h);
          if (Number.isFinite(l)) pts.push(l);
        });
      }
    } catch (e) {}

    const rawLevels = [
      { label: `ENTRY ${activeSig.side}`, val: activeSig.entry, color: '#38bdf8', dash: [] },
      { label: 'SL LIMIT', val: activeSig.sl, color: '#f87171', dash: [6, 4] },
      { label: 'TP 1', val: activeSig.tp1, color: '#34d399', dash: [5, 3] },
      { label: 'TP 2', val: activeSig.tp2, color: '#fbbf24', dash: [5, 3] }
    ].filter((lv) => Number.isFinite(lv.val) && lv.val > 0);

    if (!rawLevels.length) return;

    rawLevels.forEach((lv) => pts.push(lv.val));
    const minRaw = Math.min(...pts);
    const maxRaw = Math.max(...pts);
    const margin = (maxRaw - minRaw) * 0.15 || 1;
    const minP = minRaw - margin;
    const maxP = maxRaw + margin;
    const span = maxP - minP || 1;

    const dpr = window.devicePixelRatio || 1;
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    const padTop = 26;
    const padBot = 26;

    const sorted = rawLevels
      .map((lv) => {
        const rawY = padTop + (1 - (lv.val - minP) / span) * (H - padTop - padBot);
        return Object.assign({}, lv, {
          lineY: Math.max(padTop, Math.min(H - padBot, rawY)),
          boxY: Math.max(padTop, Math.min(H - padBot, rawY))
        });
      })
      .sort((a, b) => a.lineY - b.lineY);

    for (let i = 1; i < sorted.length; i++) {
      if (sorted[i].boxY - sorted[i - 1].boxY < 16) {
        sorted[i].boxY = Math.min(H - padBot, sorted[i - 1].boxY + 16);
      }
    }

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = 'bold 8.5px ui-monospace, monospace';

    sorted.forEach((lv) => {
      ctx.save();
      ctx.strokeStyle = lv.color;
      ctx.lineWidth = 1.2;
      ctx.setLineDash(lv.dash);
      ctx.beginPath();
      ctx.moveTo(8, lv.lineY);
      ctx.lineTo(W - 8, lv.lineY);
      ctx.stroke();
      ctx.restore();

      const tag = `${lv.label}: ${lv.val}`;
      const tw = ctx.measureText(tag).width + 8;
      const th = 13;
      const bx = W - tw - 8;
      const by = Math.max(4, Math.min(H - th - 4, lv.boxY - th / 2));

      ctx.fillStyle = 'rgba(8, 11, 16, 0.94)';
      ctx.fillRect(bx, by, tw, th);
      ctx.strokeStyle = lv.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, tw, th);

      ctx.fillStyle = lv.color;
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + 4, by + th / 2);
    });

    ctx.restore();
  }

  // =========================================================================
  // 10. TAB VISION Z: UPLOAD MAKS. 3 CHART + REKOMENDASI TIMEFRAME
  // =========================================================================
  const VISION_STYLE_RECS = {
    SCALPING: { combos: ['M1 + M5', 'M5 + M15', 'M1 + M5 + M15'] },
    INTRADAY: { combos: ['M5 + M15 + H1', 'M5 + H1 + H4'] },
    SWING:    { combos: ['Daily + Weekly + H1', 'M15 + H4 + Daily'] }
  };

  let visionFilesBuffer = [];
  let selectedVisionStyle = 'SCALPING';

  function rebuildCleanVisionPanel() {
    const visionPanel = document.getElementById('visionPanel');
    if (!visionPanel || document.getElementById('szCleanVisionCard')) return;

    Array.from(visionPanel.children).forEach((ch) => (ch.style.display = 'none'));

    const card = document.createElement('div');
    card.id = 'szCleanVisionCard';
    card.className = 'space-y-3';

    const hdr = document.createElement('div');
    hdr.className = 'flex items-center justify-between border-b border-panelborder/70 pb-2';
    hdr.innerHTML = `
      <span class="text-[10px] font-extrabold text-emerald-400 tracking-wider flex items-center gap-1.5">
        <i class="fa-solid fa-eye"></i>
        <span data-sz-id="UPLOAD CHART VISION (MAKS. 3 CHART)" data-sz-en="UPLOAD VISION CHARTS (MAX 3 CHARTS)">UPLOAD CHART VISION (MAKS. 3 CHART)</span>
      </span>
    `;
    const infoBtn = createTinyInfoWidget('vision', '#34d399');
    const infoBox = createTinyInfoBox('vision', '#34d399');
    infoBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      infoBox.classList.toggle('hidden');
    });
    hdr.appendChild(infoBtn);

    const body = document.createElement('div');
    body.className = 'space-y-2.5';
    body.innerHTML = `
      <div>
        <label class="block text-[9px] font-mono font-bold text-gray-400 mb-1"
          data-sz-id="PILIH GAYA TRADING & REKOMENDASI TIMEFRAME"
          data-sz-en="SELECT TRADING STYLE & TIMEFRAME RECOMMENDATION">PILIH GAYA TRADING & REKOMENDASI TIMEFRAME</label>
        <div class="grid grid-cols-3 gap-1.5" id="szVisionStyleBtns">
          <button type="button" data-vstyle="SCALPING" class="py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-emerald-500/40 bg-emerald-500/20 text-emerald-300">Scalping</button>
          <button type="button" data-vstyle="INTRADAY" class="py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-panelborder bg-darkbg text-gray-400">Intraday / Day Trade</button>
          <button type="button" data-vstyle="SWING" class="py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-panelborder bg-darkbg text-gray-400">Swing</button>
        </div>
      </div>

      <div class="bg-darkbg border border-emerald-500/25 rounded-xl p-2.5 space-y-1">
        <p class="text-[9px] font-mono text-gray-400" data-sz-id="Rekomendasi Kombinasi Timeframe:" data-sz-en="Recommended Timeframe Combinations:">Rekomendasi Kombinasi Timeframe:</p>
        <div id="szVisionTfChips" class="flex flex-wrap gap-1.5"></div>
      </div>

      <div class="space-y-2">
        <input type="file" id="szVisionMultiInput" accept="image/*" multiple class="hidden">
        <button type="button" id="szVisionPickBtn" class="w-full py-2.5 px-3 rounded-xl border border-dashed border-emerald-500/45 bg-darkbg hover:bg-emerald-500/10 text-emerald-300 text-xs font-mono font-bold flex items-center justify-center gap-2 transition">
          <i class="fa-solid fa-cloud-arrow-up"></i>
          <span id="szVisionCountLabel" data-sz-id="Pilih atau upload hingga 3 gambar chart" data-sz-en="Select or upload up to 3 chart images">Pilih atau upload hingga 3 gambar chart</span>
        </button>
        <div id="szVisionThumbsGrid" class="grid grid-cols-3 gap-2"></div>
      </div>
    `;

    card.appendChild(hdr);
    card.appendChild(infoBox);
    card.appendChild(body);
    visionPanel.appendChild(card);

    function renderVisionStyleRecs() {
      const spec = VISION_STYLE_RECS[selectedVisionStyle] || VISION_STYLE_RECS.SCALPING;
      const chips = document.getElementById('szVisionTfChips');
      if (chips) {
        chips.innerHTML = spec.combos
          .map((c) => `<span class="text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">${c}</span>`)
          .join('');
      }
      document.querySelectorAll('#szVisionStyleBtns button').forEach((b) => {
        const act = b.dataset.vstyle === selectedVisionStyle;
        b.className = act
          ? 'py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
          : 'py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-panelborder bg-darkbg text-gray-400';
      });
    }

    function syncVisionFilesToNativeInput() {
      const grid = document.getElementById('szVisionThumbsGrid');
      const lbl = document.getElementById('szVisionCountLabel');
      const lang = getLang();

      if (lbl) {
        lbl.textContent = visionFilesBuffer.length
          ? `${visionFilesBuffer.length}/3 Chart Uploaded`
          : (lang === 'en' ? 'Select or upload up to 3 chart images' : 'Pilih atau upload hingga 3 gambar chart');
      }

      if (grid) {
        grid.innerHTML = visionFilesBuffer
          .map((f, idx) => {
            const url = URL.createObjectURL(f);
            return `
              <div class="relative rounded-lg overflow-hidden border border-panelborder bg-black aspect-video">
                <img src="${url}" class="w-full h-full object-cover">
                <span class="absolute bottom-1 left-1 text-[8px] font-mono font-bold px-1.5 py-0.2 rounded bg-black/80 text-emerald-400">Chart ${idx + 1}</span>
                <button type="button" data-rm-vimg="${idx}" class="absolute top-1 right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">×</button>
              </div>
            `;
          })
          .join('');
      }

      const nativeInput = visionPanel.querySelector('input[type="file"]:not(#szVisionMultiInput)');
      if (nativeInput && typeof DataTransfer !== 'undefined') {
        const dt = new DataTransfer();
        visionFilesBuffer.forEach((f) => dt.items.add(f));
        nativeInput.files = dt.files;
        nativeInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    document.getElementById('szVisionStyleBtns').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-vstyle]');
      if (!btn) return;
      selectedVisionStyle = btn.dataset.vstyle;
      renderVisionStyleRecs();
    });

    const multiInp = document.getElementById('szVisionMultiInput');
    document.getElementById('szVisionPickBtn').addEventListener('click', () => multiInp.click());

    multiInp.addEventListener('change', () => {
      const picked = Array.from(multiInp.files || []);
      if (!picked.length) return;
      const combined = [...visionFilesBuffer, ...picked];
      if (combined.length > 3) {
        alert(getLang() === 'en' ? 'Maximum 3 chart images allowed.' : 'Maksimal 3 gambar chart.');
      }
      visionFilesBuffer = combined.slice(0, 3);
      multiInp.value = '';
      syncVisionFilesToNativeInput();
    });

    document.getElementById('szVisionThumbsGrid').addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm-vimg]');
      if (!rm) return;
      visionFilesBuffer.splice(Number(rm.dataset.rmVimg), 1);
      syncVisionFilesToNativeInput();
    });

    renderVisionStyleRecs();
  }

  // =========================================================================
  // 11. TRANSLASI BAHASA GLOBAL (ID <-> EN, BADGE TETAP)
  // =========================================================================
  function findHeaderLangButton() {
    const header = document.querySelector('#mainApp header');
    if (!header) return null;
    return Array.from(header.querySelectorAll('button')).find((b) =>
      /\b(ID|EN)\b/i.test((b.textContent || '').trim())
    );
  }

  function applyFullTranslation(lang) {
    document.querySelectorAll('[data-sz-id][data-sz-en]').forEach((el) => {
      el.textContent = lang === 'en' ? el.getAttribute('data-sz-en') : el.getAttribute('data-sz-id');
    });

    syncAllTinyInfoBoxes();

    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style, #szInnerLangPill, [data-sz-id]')) continue;

      const raw = node.nodeValue || '';
      const trimmed = raw.trim();
      if (!trimmed || trimmed.length < 2) continue;

      let replaced = trimmed;
      for (const [idStr, enStr] of DICT_ID_TO_EN) {
        if (lang === 'en' && trimmed.toUpperCase() === idStr.toUpperCase()) {
          replaced = enStr;
          break;
        }
        if (lang === 'id' && trimmed.toUpperCase() === enStr.toUpperCase()) {
          replaced = idStr;
          break;
        }
      }
      if (replaced !== trimmed) {
        node.nodeValue = raw.replace(trimmed, replaced);
      }
    }

    document.querySelectorAll('input').forEach((inp) => {
      const ph = (inp.placeholder || '').trim();
      if (!ph) return;
      for (const [idPh, enPh] of PLACEHOLDER_ID_TO_EN) {
        if (lang === 'en' && ph.toLowerCase() === idPh.toLowerCase()) {
          inp.placeholder = enPh;
          break;
        }
        if (lang === 'id' && ph.toLowerCase() === enPh.toLowerCase()) {
          inp.placeholder = idPh;
          break;
        }
      }
    });

    const headerBtn = findHeaderLangButton();
    if (headerBtn) {
      const w = document.createTreeWalker(headerBtn, NodeFilter.SHOW_TEXT, null);
      let tNode;
      while ((tNode = w.nextNode())) {
        if (/^(ID|EN)$/i.test(tNode.nodeValue.trim())) {
          tNode.nodeValue = tNode.nodeValue.replace(/ID|EN/i, lang.toUpperCase());
        }
      }
    }
  }

  function setLanguage(lang) {
    const cleanLang = lang === 'en' ? 'en' : 'id';
    localStorage.setItem('signalz_lang', cleanLang);
    setCookie('sz_lang', cleanLang);

    if (typeof window.setLang === 'function') {
      try { window.setLang(cleanLang); } catch (e) {}
    }

    enhanceLoginCardPill();
    refreshHomeQuotaUI();
    renderBottomRekapActiveBadgesAndLog();
    applyFullTranslation(cleanLang);
  }

  function hookHeaderLangButton() {
    const btn = findHeaderLangButton();
    if (btn && !btn.dataset.szLangHooked) {
      btn.dataset.szLangHooked = '1';
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          const next = getLang() === 'id' ? 'en' : 'id';
          setLanguage(next);
        },
        true
      );
    }
  }

  function enhanceLoginCardPill() {
    const loginOverlay = document.getElementById('loginView') || document.getElementById('loginScreen') || document.getElementById('authScreen');
    if (!loginOverlay) return;

    const card = Array.from(loginOverlay.querySelectorAll('div')).find((box) => {
      if (box === loginOverlay) return false;
      const rect = box.getBoundingClientRect();
      return /Welcome,\s*Alu\s*Signal\s*Z/i.test(box.textContent || '') && !!box.querySelector('input') && rect.width > 240 && rect.width < window.innerWidth * 0.96;
    });
    if (!card) return;

    const lang = getLang();
    if (getComputedStyle(card).position === 'static') card.style.position = 'relative';

    if (!card.querySelector('#szInnerLangPill')) {
      const pill = document.createElement('div');
      pill.id = 'szInnerLangPill';
      pill.style.cssText = 'position:absolute;top:10px;right:10px;z-index:25;display:inline-flex;align-items:center;background:rgba(5,7,10,0.88);border:1px solid rgba(56,189,248,0.35);border-radius:999px;padding:2px;gap:2px;';
      pill.innerHTML = `
        <button type="button" data-sz-lang="id" style="font-size:9px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;line-height:1.2;">ID</button>
        <button type="button" data-sz-lang="en" style="font-size:9px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;line-height:1.2;">EN</button>
      `;
      pill.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sz-lang]');
        if (b) setLanguage(b.dataset.szLang);
      });
      card.appendChild(pill);
    }

    card.querySelectorAll('[data-sz-lang]').forEach((b) => {
      const act = b.dataset.szLang === lang;
      b.style.background = act ? '#38bdf8' : 'transparent';
      b.style.color = act ? '#05070a' : '#94a3b8';
    });
  }

  // =========================================================================
  // 12. HOOK ANALISA SIGNAL & AUTO-SYNC BROWSER RESUME
  // =========================================================================
  function hookGenerateSignalButton() {
    const signalBtn = document.getElementById('signalBtn');
    if (signalBtn && !signalBtn.dataset.szHooked) {
      signalBtn.dataset.szHooked = '1';
      signalBtn.addEventListener(
        'click',
        function (e) {
          const user = getCurrentUser();
          const lang = getLang();
          const marketVal = (document.getElementById('marketSelect')?.value || '').toUpperCase();

          syncLegacyAuthStorage(user);

          if (user.plan !== 'LIFETIME') {
            if (Date.now() >= user.expiresAt) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(lang === 'en' ? 'Your package has expired.' : 'Masa aktif paket berakhir.');
              return;
            }

            if (marketVal === 'VISION') {
              if (user.visRemaining <= 0) {
                e.preventDefault();
                e.stopImmediatePropagation();
                alert(lang === 'en' ? 'Daily Vision quota reached (0/2).' : 'Kuota harian Vision habis (0/2).');
                return;
              }
              user.visRemaining -= 1;
              saveUser(user);
              refreshHomeQuotaUI();
            } else if (user.sigRemaining <= 0) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(lang === 'en' ? 'Daily SignalZ quota reached (0/2).' : 'Kuota harian SignalZ habis (0/2).');
              return;
            }
          }

          window.__SZ_IS_GENERATING__ = true;
          if (pendingValidationTimer) clearTimeout(pendingValidationTimer);
          pendingValidationTimer = setTimeout(() => {
            window.__SZ_IS_GENERATING__ = false;
            keepBiasAndSignalBtnReady();
            hidePaymentModalImmediatelyIfLifetime();
            harvestAllNativeSignals();
            validateNewlyGeneratedSignal();
          }, 1500);
        },
        true
      );
    }
  }

  function syncMissedTradesOnBrowserResume() {
    const trades = getTrackedTrades();
    const openTrades = trades.filter((t) => !t.closed);
    if (!openTrades.length) return;

    let changed = false;
    openTrades.forEach((tr) => {
      const livePx = getLivePriceForPair(tr.pair);
      if (!livePx || !isRealisticPrice(tr.pair, tr.entry)) return;

      if (tr.status === 'PENDING' || tr.status === 'TUNGGU') {
        const invalid = (tr.side === 'BUY' && livePx <= tr.sl) || (tr.side === 'SELL' && livePx >= tr.sl);
        if (invalid) {
          tr.status = 'CANCELLED';
          tr.closed = true;
          changed = true;
          return;
        }
        if (calcDistancePips(tr.pair, livePx, tr.entry) <= 3) {
          tr.status = 'ACTIVE';
          if (!tr.quotaDeducted) {
            const user = getCurrentUser();
            if (user.plan !== 'LIFETIME' && user.sigRemaining > 0) {
              user.sigRemaining -= 1;
              saveUser(user);
            }
            tr.quotaDeducted = true;
          }
          changed = true;
        }
      }

      if (tr.status === 'ACTIVE') {
        if ((tr.side === 'BUY' && livePx <= tr.sl) || (tr.side === 'SELL' && livePx >= tr.sl)) {
          tr.status = 'SL HIT';
          tr.closed = true;
          changed = true;
        } else if (tr.tp1 && ((tr.side === 'BUY' && livePx >= tr.tp1) || (tr.side === 'SELL' && livePx <= tr.tp1))) {
          tr.status = 'TP HIT';
          tr.closed = true;
          changed = true;
        }
      }
      tr.lastCheckedAt = Date.now();
    });

    if (changed) {
      saveTrackedTrades(trades);
      refreshHomeQuotaUI();
      renderBottomRekapActiveBadgesAndLog();
    }
  }

  function boot() {
    const user = getCurrentUser();
    if (user && user.email) switchHistoryForEmail(user.email);

    hidePaymentModalImmediatelyIfLifetime();
    enhanceLoginCardPill();
    hookHeaderLangButton();
    mountHomeQuotaCard();
    setupSignalZContainers();
    harvestAllNativeSignals();
    rebuildCleanVisionPanel();
    cleanAndEnhanceNativeBotPanel();
    refreshHomeQuotaUI();
    renderBottomRekapActiveBadgesAndLog();
    hookGenerateSignalButton();
    syncMissedTradesOnBrowserResume();
    applyFullTranslation(getLang());

    setInterval(() => {
      const u = getCurrentUser();
      if (u && u.email) switchHistoryForEmail(u.email);
      enhanceLoginCardPill();
      hookHeaderLangButton();
      mountHomeQuotaCard();
      setupSignalZContainers();
      harvestAllNativeSignals();
      rebuildCleanVisionPanel();
      cleanAndEnhanceNativeBotPanel();
      refreshHomeQuotaUI();
      hookGenerateSignalButton();
      drawLimitLinesOnLiveMap();
      applyFullTranslation(getLang());
    }, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      keepBiasAndSignalBtnReady();
      refreshHomeQuotaUI();
      syncMissedTradesOnBrowserResume();
      drawLimitLinesOnLiveMap();
    }
  });
})();
