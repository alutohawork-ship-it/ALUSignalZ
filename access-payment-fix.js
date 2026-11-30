// access-payment-fix.js — Core State, Register/Login, Quota (-/-), & Session Aktif (WIB)
(function () {
  if (window.__SZ_ACCESS_CORE_INIT__) return;
  window.__SZ_ACCESS_CORE_INIT__ = true;

  const DAY_MS = 24 * 60 * 60 * 1000;
  const PLAN_SPECS = {
    TRIAL:    { days: 7,     sigMax: 2,      visMax: 2,      botMax: 2 },
    WEEKLY:   { days: 7,     sigMax: 15,     visMax: 15,     botMax: 15 },
    MONTHLY:  { days: 30,    sigMax: 30,     visMax: 30,     botMax: 30 },
    LIFETIME: { days: 36500, sigMax: 999999, visMax: 999999, botMax: 999999 }
  };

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
    ['SESI PASAR & SESSION AKTIF', 'MARKET SESSIONS & ACTIVE SESSION'],
    ['SESI PASAR & KILL ZONE', 'MARKET SESSIONS & KILL ZONES'],
    ['AKTIF', 'ACTIVE'],
    ['TUTUP', 'CLOSED'],
    ['1. PILIH PAIR', '1. SELECT PAIR'],
    ['GAYA TRADING / STRATEGI', 'TRADING STYLE / STRATEGY'],
    ['BIAS MULTI-TIMEFRAME', 'MULTI-TIMEFRAME BIAS'],
    ['Analisa Signal', 'Analyze Signal'],
    ['UPLOAD CHART VISION (MAKS. 3 CHART)', 'UPLOAD VISION CHARTS (MAX 3 CHARTS)'],
    ['PILIH GAYA TRADING & REKOMENDASI TIMEFRAME', 'SELECT TRADING STYLE & TIMEFRAME RECOMMENDATION'],
    ['Rekomendasi Kombinasi Timeframe:', 'Recommended Timeframe Combinations:'],
    ['Pilih atau upload hingga 3 gambar chart', 'Select or upload up to 3 chart images'],
    ['ANALISA CHART VISION', 'ANALYZE VISION CHART'],
    ['Hanya sesi London/NY (07–21 UTC)', 'London/NY sessions only (07–21 UTC)'],
    ['Bot server aktif. Memantau M15 dan M5 setiap candle M5 tutup.', 'Bot server active. Monitoring M15 and M5 on every M5 candle close.'],
    ['Scanner bot nonaktif.', 'Bot scanner inactive.'],
    ['Menunggu analisis dari bot...', 'Waiting for bot analysis...'],
    ['Belum ada POI aktif.', 'No active POI yet.']
  ];

  const PLACEHOLDER_ID_TO_EN = [
    ['Masukkan nama Anda...', 'Enter your name...'],
    ['nama@email.com', 'name@email.com'],
    ['Masukkan email terdaftar atau kode admin...', 'Enter registered email or admin code...'],
    ['Email terdaftar atau kode admin', 'Registered email or admin code']
  ];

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

  // =========================================================================
  // 1. AUTH, REGISTER & PLAN SYNC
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

    const cookiePlan = (getCookie('sz_plan') || '').toUpperCase();
    const cookieSig = Number(getCookie('sz_sig_quota'));
    const cookieVis = Number(getCookie('sz_vis_quota'));
    const cookieBot = Number(getCookie('sz_bot_quota'));
    const cookieExp = Number(getCookie('sz_expires'));
    const cookieTopup = getCookie('sz_topup_ts');

    if (detected.email && (!user || (user.email || '').toLowerCase() !== detected.email)) {
      if (registry[detected.email]) {
        user = registry[detected.email];
      } else {
        const initPlan = detected.plan || cookiePlan || 'TRIAL';
        const spec = PLAN_SPECS[initPlan] || PLAN_SPECS.TRIAL;
        user = {
          email: detected.email,
          name: detected.name || detected.email.split('@')[0],
          plan: initPlan,
          sigMax: spec.sigMax,
          visMax: spec.visMax,
          botMax: spec.botMax,
          sigRemaining: Number.isFinite(cookieSig) ? cookieSig : spec.sigMax,
          visRemaining: Number.isFinite(cookieVis) ? cookieVis : spec.visMax,
          botRemaining: Number.isFinite(cookieBot) ? cookieBot : spec.botMax,
          expiresAt: Number.isFinite(cookieExp) && cookieExp > 0 ? cookieExp : (Date.now() + spec.days * DAY_MS),
          lastQuotaDate: getTodayWIB(),
          isRegistered: true
        };
      }
      switchHistoryForEmail(detected.email);
    }

    if (!user) {
      const fallbackPlan = detected.plan || cookiePlan || 'TRIAL';
      const spec = PLAN_SPECS[fallbackPlan] || PLAN_SPECS.TRIAL;
      user = {
        email: detected.email || 'trader@signalz.app',
        name: detected.name || 'Trader',
        plan: fallbackPlan,
        sigMax: spec.sigMax,
        visMax: spec.visMax,
        botMax: spec.botMax,
        sigRemaining: Number.isFinite(cookieSig) ? cookieSig : spec.sigMax,
        visRemaining: Number.isFinite(cookieVis) ? cookieVis : spec.visMax,
        botRemaining: Number.isFinite(cookieBot) ? cookieBot : spec.botMax,
        expiresAt: Number.isFinite(cookieExp) && cookieExp > 0 ? cookieExp : (Date.now() + spec.days * DAY_MS),
        lastQuotaDate: getTodayWIB(),
        isRegistered: true
      };
    }

    if (cookieTopup && user.lastTopupTs !== cookieTopup) {
      user.lastTopupTs = cookieTopup;
      if (cookiePlan && PLAN_SPECS[cookiePlan]) user.plan = cookiePlan;
      if (Number.isFinite(cookieSig)) { user.sigRemaining = cookieSig; user.sigMax = Math.max(user.sigMax || 2, cookieSig); }
      if (Number.isFinite(cookieVis)) { user.visRemaining = cookieVis; user.visMax = Math.max(user.visMax || 2, cookieVis); }
      if (Number.isFinite(cookieBot)) { user.botRemaining = cookieBot; user.botMax = Math.max(user.botMax || 2, cookieBot); }
      if (Number.isFinite(cookieExp) && cookieExp > 0) user.expiresAt = cookieExp;
    }

    if (detected.plan === 'LIFETIME' || user.plan === 'LIFETIME' || cookiePlan === 'LIFETIME') {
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

  // Hook form Login & Register tanpa memblokir proses asli
  function hookLoginRegisterForms() {
    const loginOverlay = document.getElementById('loginView') || document.getElementById('loginScreen') || document.getElementById('authScreen');
    if (!loginOverlay || loginOverlay.dataset.szAuthHooked) return;
    loginOverlay.dataset.szAuthHooked = '1';

    loginOverlay.addEventListener(
      'click',
      (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        const txt = (btn.textContent || '').toUpperCase();
        if (!/DAFTAR|REGISTER|MASUK|LOGIN|LANJUTKAN/i.test(txt)) return;

        const inputs = Array.from(loginOverlay.querySelectorAll('input'));
        const emailInp = inputs.find((i) => i.type === 'email' || (i.value || '').includes('@') || /email/i.test(i.placeholder || ''));
        const nameInp = inputs.find((i) => i !== emailInp && i.type === 'text');
        const planSel = loginOverlay.querySelector('select');

        const emailVal = (emailInp?.value || '').trim().toLowerCase();
        if (!emailVal || !emailVal.includes('@')) return;

        let chosenPlan = 'TRIAL';
        if (planSel) {
          const pTxt = (planSel.options[planSel.selectedIndex]?.text || planSel.value || '').toUpperCase();
          if (pTxt.includes('LIFE')) chosenPlan = 'LIFETIME';
          else if (pTxt.includes('MONTH')) chosenPlan = 'MONTHLY';
          else if (pTxt.includes('WEEK')) chosenPlan = 'WEEKLY';
        }

        const registry = getUsersRegistry();
        const existing = registry[emailVal];
        const spec = PLAN_SPECS[chosenPlan] || PLAN_SPECS.TRIAL;

        const user = existing || {
          email: emailVal,
          name: (nameInp?.value || '').trim() || emailVal.split('@')[0],
          plan: chosenPlan,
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

        saveUser(user, registry);
        switchHistoryForEmail(emailVal);
      },
      true
    );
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

  // =========================================================================
  // 2. ISOLASI RIWAYAT PER EMAIL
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

  function switchHistoryForEmail(newEmail) {
    const cleanNew = (newEmail || 'trader@signalz.app').trim().toLowerCase();
    if (!currentHistoryEmail) {
      currentHistoryEmail = localStorage.getItem('sz_last_hist_email') || cleanNew;
    }

    const tracked = JSON.parse(localStorage.getItem('sz_tracked_trades') || '[]');
    if (currentHistoryEmail !== cleanNew) {
      localStorage.setItem(
        getHistoryBucketKey(currentHistoryEmail),
        JSON.stringify({ history: readLiveAppHistory(), tracked })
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
      window.dispatchEvent(new CustomEvent('sz:history-switched'));
    } else {
      localStorage.setItem(
        getHistoryBucketKey(cleanNew),
        JSON.stringify({ history: readLiveAppHistory(), tracked })
      );
    }
  }

  // =========================================================================
  // 3. HOME QUOTA CARD (-/-) & SESSION AKTIF (SESI PASAR & KILL ZONE WIB)
  // =========================================================================
  function getWIBParts() {
    const now = new Date();
    const fmt = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    const parts = fmt.formatToParts(now);
    const hh = parts.find((p) => p.type === 'hour')?.value || '00';
    const mm = parts.find((p) => p.type === 'minute')?.value || '00';
    const ss = parts.find((p) => p.type === 'second')?.value || '00';
    const h = Number(hh);
    const m = Number(mm);
    return { hh, mm, ss, h, m, dec: h + m / 60 };
  }

  function ensureActiveSessionCardVisible() {
    const paneHome = document.getElementById('pane-home');
    if (!paneHome) return;

    // 1. Jika ada elemen bawaan Sesi Pasar / Kill Zone yang tersembunyi, tampilkan kembali
    let nativeSessionFound = false;
    Array.from(paneHome.querySelectorAll('div, section')).forEach((el) => {
      if (el.id === 'szHomeQuotaLuxuryCard' || el.id === 'szHomeActiveSessionCard') return;
      const txt = (el.textContent || '').toUpperCase();
      if ((txt.includes('SESI PASAR') || txt.includes('KILL ZONE') || (txt.includes('LONDON') && txt.includes('NEW YORK'))) && txt.length < 600) {
        nativeSessionFound = true;
        el.classList.remove('hidden');
        if (el.style.display === 'none') el.style.display = '';
      }
    });

    // 2. Pastikan kartu Session Aktif WIB tersedia jika tidak ada panel bawaan yang aktif
    let sessionCard = document.getElementById('szHomeActiveSessionCard');
    if (nativeSessionFound) {
      if (sessionCard) sessionCard.style.display = 'none';
      return;
    }

    if (!sessionCard) {
      sessionCard = document.createElement('div');
      sessionCard.id = 'szHomeActiveSessionCard';
      sessionCard.className = 'lux-card p-3 space-y-2 border border-emerald-500/25 mt-2.5';
      const quotaCard = document.getElementById('szHomeQuotaLuxuryCard');
      if (quotaCard && quotaCard.parentElement) {
        quotaCard.after(sessionCard);
      } else {
        paneHome.prepend(sessionCard);
      }
    }
    sessionCard.style.display = '';

    const lang = getLang();
    const wib = getWIBParts();
    const d = wib.dec;

    const sessions = [
      { name: 'SYDNEY',       hours: '05:00–14:00 WIB', active: d >= 5 && d < 14 },
      { name: 'TOKYO (ASIA)', hours: '07:00–16:00 WIB', active: d >= 7 && d < 16 },
      { name: 'LONDON',       hours: '14:00–23:00 WIB', active: d >= 14 && d < 23 },
      { name: 'NEW YORK',     hours: '19:00–04:00 WIB', active: d >= 19 || d < 4 }
    ];

    let killZoneLabel = lang === 'en' ? 'NORMAL SESSION FLOW' : 'ALIRAN SESI NORMAL';
    let killZoneActive = false;
    if (d >= 14 && d < 17) {
      killZoneLabel = 'LONDON OPEN KILL ZONE (14:00–17:00 WIB)';
      killZoneActive = true;
    } else if (d >= 19 && d < 22) {
      killZoneLabel = 'NEW YORK KILL ZONE • OVERLAP (19:00–22:00 WIB)';
      killZoneActive = true;
    } else if (d >= 7 && d < 10) {
      killZoneLabel = 'ASIA / TOKYO OPEN RANGE (07:00–10:00 WIB)';
      killZoneActive = true;
    }

    const titleTxt = lang === 'en' ? 'MARKET SESSIONS & ACTIVE SESSION' : 'SESI PASAR & SESSION AKTIF';
    const actTxt = lang === 'en' ? 'ACTIVE' : 'AKTIF';
    const clsTxt = lang === 'en' ? 'CLOSED' : 'TUTUP';

    sessionCard.innerHTML = `
      <div class="flex items-center justify-between gap-2 border-b border-panelborder/70 pb-1.5">
        <span class="text-[9px] font-mono font-extrabold text-emerald-400 tracking-wider flex items-center gap-1.5">
          <span class="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
          <span>${titleTxt}</span>
        </span>
        <span class="text-[9px] font-mono font-bold px-2 py-0.5 rounded bg-darkbg border border-panelborder text-sky-300">
          ${wib.hh}:${wib.mm}:${wib.ss} WIB
        </span>
      </div>

      <div class="px-2.5 py-1.5 rounded-lg border text-[9px] font-mono font-bold flex items-center justify-between ${
        killZoneActive
          ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
          : 'border-panelborder bg-darkbg text-gray-400'
      }">
        <span><i class="fa-solid fa-crosshairs mr-1"></i>${killZoneLabel}</span>
        <span class="text-[8px] px-1.5 py-0.5 rounded ${killZoneActive ? 'bg-amber-500/20 text-amber-300' : 'bg-black/40 text-gray-500'}">
          ${killZoneActive ? 'KILL ZONE' : 'STANDBY'}
        </span>
      </div>

      <div class="grid grid-cols-2 gap-1.5">
        ${sessions
          .map(
            (s) => `
          <div class="bg-darkbg border ${s.active ? 'border-emerald-500/40' : 'border-panelborder/70'} rounded-xl px-2.5 py-1.5 flex items-center justify-between">
            <div>
              <p class="text-[9px] font-mono font-extrabold ${s.active ? 'text-white' : 'text-gray-400'}">${s.name}</p>
              <p class="text-[8px] font-mono text-gray-500">${s.hours}</p>
            </div>
            <span class="text-[7.5px] font-mono font-extrabold px-1.5 py-0.5 rounded ${
              s.active
                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                : 'bg-gray-800 text-gray-500 border border-gray-700'
            }">${s.active ? actTxt : clsTxt}</span>
          </div>`
          )
          .join('')}
      </div>
    `;
  }

  function mountHomeQuotaCard() {
    const paneHome = document.getElementById('pane-home');
    if (!paneHome) return;

    let wrap = document.getElementById('homeAccessBannerWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'homeAccessBannerWrap';
      paneHome.prepend(wrap);
    }

    // Hanya sembunyikan banner Trial teks polos jika LIFETIME, JANGAN sembunyikan widget Session!
    Array.from(wrap.children).forEach((child) => {
      if (child.id === 'szHomeQuotaLuxuryCard' || child.id === 'szHomeActiveSessionCard') return;
      const txt = (child.textContent || '').toUpperCase();
      if (txt.includes('SESI PASAR') || txt.includes('KILL ZONE') || txt.includes('LONDON')) {
        child.classList.remove('hidden');
        child.style.display = '';
      } else {
        child.style.display = 'none';
      }
    });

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
  // 4. HELPER TINY (!) INFO & TRANSLASI GLOBAL
  // =========================================================================
  function createTinyInfoWidget(sectionKey, accentColor, copyMap) {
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

    const box = document.createElement('div');
    box.id = `sz-info-box-${sectionKey}`;
    box.className = 'hidden rounded-lg px-2.5 py-2 text-[9.5px] font-mono leading-relaxed my-1.5';
    box.style.cssText = `border:1px solid ${accentColor}55;background:rgba(8,11,16,0.95);color:#e2e8f0;`;
    box.dataset.copyId = copyMap.id;
    box.dataset.copyEn = copyMap.en;
    box.textContent = copyMap[getLang()];

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      box.classList.toggle('hidden');
    });

    return { btn, box };
  }

  function applyFullTranslation(lang) {
    document.querySelectorAll('[data-sz-id][data-sz-en]').forEach((el) => {
      el.textContent = lang === 'en' ? el.getAttribute('data-sz-en') : el.getAttribute('data-sz-id');
    });

    document.querySelectorAll('[data-copy-id][data-copy-en]').forEach((el) => {
      el.textContent = lang === 'en' ? el.getAttribute('data-copy-en') : el.getAttribute('data-copy-id');
    });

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
        if (lang === 'en' && trimmed.toUpperCase() === idStr.toUpperCase()) { replaced = enStr; break; }
        if (lang === 'id' && trimmed.toUpperCase() === enStr.toUpperCase()) { replaced = idStr; break; }
      }
      if (replaced !== trimmed) node.nodeValue = raw.replace(trimmed, replaced);
    }

    document.querySelectorAll('input').forEach((inp) => {
      const ph = (inp.placeholder || '').trim();
      if (!ph) return;
      for (const [idPh, enPh] of PLACEHOLDER_ID_TO_EN) {
        if (lang === 'en' && ph.toLowerCase() === idPh.toLowerCase()) { inp.placeholder = enPh; break; }
        if (lang === 'id' && ph.toLowerCase() === enPh.toLowerCase()) { inp.placeholder = idPh; break; }
      }
    });

    const headerBtn = Array.from(document.querySelectorAll('#mainApp header button')).find((b) =>
      /\b(ID|EN)\b/i.test((b.textContent || '').trim())
    );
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
    ensureActiveSessionCardVisible();
    applyFullTranslation(cleanLang);
    window.dispatchEvent(new CustomEvent('sz:lang-changed', { detail: { lang: cleanLang } }));
  }

  function hookHeaderLangButton() {
    const btn = Array.from(document.querySelectorAll('#mainApp header button')).find((b) =>
      /\b(ID|EN)\b/i.test((b.textContent || '').trim())
    );
    if (btn && !btn.dataset.szLangHooked) {
      btn.dataset.szLangHooked = '1';
      btn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          setLanguage(getLang() === 'id' ? 'en' : 'id');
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

  // Ekspor Core API untuk digunakan oleh signalz-fix, visionz-fix, botz-fix, & charting-fix
  window.SignalZCore = {
    getLang,
    setLanguage,
    getCurrentUser,
    saveUser,
    syncLegacyAuthStorage,
    refreshHomeQuotaUI,
    switchHistoryForEmail,
    readLiveAppHistory,
    getPipMultiplier,
    calcDistancePips,
    isRealisticPrice,
    getLivePriceForPair,
    normalizeStyleName,
    createTinyInfoWidget
  };

  function bootAccessCore() {
    const user = getCurrentUser();
    if (user && user.email) switchHistoryForEmail(user.email);
    hookLoginRegisterForms();
    hidePaymentModalImmediatelyIfLifetime();
    enhanceLoginCardPill();
    hookHeaderLangButton();
    mountHomeQuotaCard();
    refreshHomeQuotaUI();
    ensureActiveSessionCardVisible();
    applyFullTranslation(getLang());

    setInterval(() => {
      const u = getCurrentUser();
      if (u && u.email) switchHistoryForEmail(u.email);
      hookLoginRegisterForms();
      hidePaymentModalImmediatelyIfLifetime();
      enhanceLoginCardPill();
      hookHeaderLangButton();
      mountHomeQuotaCard();
      refreshHomeQuotaUI();
      ensureActiveSessionCardVisible();
    }, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootAccessCore);
  } else {
    bootAccessCore();
  }
})();
