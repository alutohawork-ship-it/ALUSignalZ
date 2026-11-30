// quota-access-fix.js — Clean Signal Z (<50 Pip Validation + Live Map Limit Lines),
// 3-Chart Vision Z + Style TF Recommendations, XAUUSD Standby Bot,
// Tiny Non-Blocking (!) Info, Per-Email History & Exact ID/EN Translation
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
  // 1. KAMUS BAHASA LENGKAP (INDONESIA <-> ENGLISH, BADGE TETAP)
  // =========================================================================
  const DICT_ID_TO_EN = [
    // Auth & Header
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
    ['2. PILIH GAYA TRADING', '2. SELECT TRADING STYLE'],
    ['3. GENERATE SIGNAL VALID (<50 PIP)', '3. GENERATE VALID SIGNAL (<50 PIP)'],
    ['GENERATE SIGNAL', 'GENERATE SIGNAL'],
    ['RESET / HAPUS', 'RESET / CLEAR'],
    ['ANALISA & CARI SIGNAL', 'ANALYZE & FIND SIGNAL'],
    ['MENUNGGU ANALISA', 'STANDBY FOR ANALYSIS'],
    ['REKAP HARIAN (TODAY)', 'DAILY RECAP (TODAY)'],
    ['Lihat Kalender & Detail →', 'View Calendar & Details →'],
    ['RIWAYAT SIGNAL AKTIF & BATAL', 'ACTIVE & CANCELLED SIGNAL LOG'],
    ['Belum ada signal aktif / batal untuk email ini.', 'No active / cancelled signals for this email yet.'],

    // Vision Z
    ['UPLOAD CHART VISION (MAKS. 3 CHART)', 'UPLOAD VISION CHARTS (MAX 3 CHARTS)'],
    ['PILIH GAYA TRADING & REKOMENDASI TIMEFRAME', 'SELECT TRADING STYLE & TIMEFRAME RECOMMENDATION'],
    ['Rekomendasi Kombinasi Timeframe:', 'Recommended Timeframe Combinations:'],
    ['Pilih atau upload hingga 3 gambar chart', 'Select or upload up to 3 chart images'],
    ['ANALISA CHART VISION', 'ANALYZE VISION CHART'],
    ['VISUAL RE-DRAWING ENTRY / SL / TP (LTF)', 'VISUAL RE-DRAWING ENTRY / SL / TP (LTF)'],
    ['Garis Entry, SL, dan TP digambar otomatis di atas salinan chart LTF Anda.', 'Entry, SL, and TP lines are drawn automatically over your LTF chart copy.'],

    // Bot
    ['BOT HUNTER XAUUSD (WAJIB STANDBY)', 'XAUUSD HUNTER BOT (MANDATORY STANDBY)'],
    ['MULAI STANDBY BOT XAUUSD', 'START XAUUSD STANDBY BOT'],
    ['HENTIKAN BOT', 'STOP BOT'],
    ['STATUS: STANDBY • MENCARI SIGNAL XAUUSD VALID (<50 PIP)...', 'STATUS: STANDBY • SCANNING VALID XAUUSD SIGNAL (<50 PIP)...'],
    ['STATUS: SIAP STANDBY (KLIK MULAI UNTUK BERBURU XAUUSD)', 'STATUS: READY FOR STANDBY (CLICK START TO HUNT XAUUSD)'],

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
    ['Email terdaftar atau kode admin', 'Registered email or admin code'],
    ['Ketik atau pilih pair (XAUUSD, BTCUSD, ETHUSD, GBPJPY, USDJPY, EURUSD, XAGUSD, GBPUSD)...', 'Type or select pair (XAUUSD, BTCUSD, ETHUSD, GBPJPY, USDJPY, EURUSD, XAGUSD, GBPUSD)...']
  ];

  // Keterangan (!) eksplisit per bahasa agar tidak pernah terbalik
  const INFO_COPY = {
    signal: {
      id: 'Aturan SignalZ: Pilih Pair → Pilih Style → Generate. Jika jarak harga saat ini ke Entry > 50 pip, sinyal otomatis dibatalkan (validasi sistem, bukan error) dan kuota TIDAK dipotong. Kuota hanya dipotong saat Entry tersentuh (Trigger). Reset 00:00 WIB.',
      en: 'SignalZ Rules: Select Pair → Select Style → Generate. If current price distance to Entry is > 50 pips, the signal is automatically cancelled (system validation, not an error) and quota is NOT deducted. Quota deducts only when Entry triggers. Resets at 00:00 WIB.'
    },
    vision: {
      id: 'Aturan Vision Z: Upload maksimal 3 chart sesuai rekomendasi timeframe gaya trading Anda. Kuota Vision terpotong 1x per analisa. Reset otomatis pukul 00:00 WIB.',
      en: 'Vision Z Rules: Upload up to 3 charts matching your trading style timeframe recommendations. 1 Vision quota is deducted per analysis. Auto-resets at 00:00 WIB.'
    },
    bot: {
      id: 'Aturan Bot XAUUSD: Bot wajib dalam mode Standby dan akan terus memindai pasar XAUUSD tanpa berhenti hingga menemukan sinyal valid dengan jarak Entry < 50 pip.',
      en: 'XAUUSD Bot Rules: Bot stays in mandatory Standby mode and continuously scans XAUUSD until it finds a valid signal with Entry distance < 50 pips.'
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
  // 2. HELPER PIP DISTANCE (< 50 PIP VALIDATION) & LIVE PRICE
  // =========================================================================
  function getPipMultiplier(pair) {
    const p = String(pair || 'XAUUSD').toUpperCase();
    if (p.includes('XAU')) return 10;       // 0.1 = 1 pip -> 50 pips = 5.00 poin
    if (p.includes('XAG')) return 100;      // 0.01 = 1 pip -> 50 pips = 0.50
    if (p.includes('JPY')) return 100;      // 0.01 = 1 pip -> 50 pips = 0.50
    if (p.includes('BTC')) return 1;        // 1.0 = 1 pip -> 50 pips = 50.0
    if (p.includes('ETH')) return 10;       // 0.1 = 1 pip -> 50 pips = 5.0
    return 10000;                           // Forex major 0.0001 = 1 pip -> 50 pips = 0.0050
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
    const clean = String(pair || 'XAUUSD').toUpperCase();
    try {
      if (typeof prices !== 'undefined' && prices && prices[clean] && Number.isFinite(Number(prices[clean].price))) {
        return Number(prices[clean].price);
      }
      if (typeof candles !== 'undefined' && candles && candles[clean] && Array.isArray(candles[clean][1]) && candles[clean][1].length) {
        const last = candles[clean][1][candles[clean][1].length - 1];
        return Number(last.close ?? last.c);
      }
    } catch (e) {}
    return null;
  }

  // =========================================================================
  // 3. IDENTITAS EMAIL, PAKET LIFETIME/TRIAL & ISOLASI HISTORY PER EMAIL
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

    const mwTopupTs = getCookie('sz_topup_ts');
    if (mwTopupTs && user.lastTopupTs !== mwTopupTs && user.plan !== 'LIFETIME') {
      const mwSig = getCookie('sz_sig_quota');
      const mwVis = getCookie('sz_vis_quota');
      const mwExp = getCookie('sz_expires');
      const mwPlan = getCookie('sz_plan');
      if (mwSig !== null) {
        user.sigRemaining = parseInt(mwSig, 10);
        user.botRemaining = parseInt(mwSig, 10);
      }
      if (mwVis !== null) user.visRemaining = parseInt(mwVis, 10);
      if (mwExp !== null) user.expiresAt = parseInt(mwExp, 10);
      if (mwPlan !== null) user.plan = mwPlan.toUpperCase();
      user.lastTopupTs = mwTopupTs;
      user.lastQuotaDate = getTodayWIB();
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
    // Bersihkan data korup (seperti entry 20.45 pada XAUUSD)
    const valid = raw.filter((t) => t && isRealisticPrice(t.pair, Number(t.entry)));
    if (valid.length !== raw.length) {
      localStorage.setItem('sz_tracked_trades', JSON.stringify(valid));
    }
    return valid;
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
        JSON.stringify({
          history: readLiveAppHistory(),
          tracked: getTrackedTrades()
        })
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
      renderSignalZHistoryStyleLog();
    } else {
      localStorage.setItem(
        getHistoryBucketKey(cleanNew),
        JSON.stringify({
          history: readLiveAppHistory(),
          tracked: getTrackedTrades()
        })
      );
    }
  }

  // =========================================================================
  // 4. HOME QUOTA CARD (-/- SIGNALZ, VISION, & BOT)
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
  // 5. HELPER TINY (!) INFO BUTTON (NON-BLOCKING & SINKRON BAHASA)
  // =========================================================================
  function createTinyInfoWidget(sectionKey, accentColor) {
    const lang = getLang();
    const wrap = document.createElement('div');
    wrap.className = 'inline-flex items-center';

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

    wrap.appendChild(btn);
    return wrap;
  }

  function createTinyInfoBox(sectionKey, accentColor) {
    const lang = getLang();
    const box = document.createElement('div');
    box.id = `sz-info-box-${sectionKey}`;
    box.className = 'hidden rounded-lg px-2.5 py-2 text-[9.5px] font-mono leading-relaxed';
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
  // 6. REDESIGN TAB SIGNAL Z: PAIR > STYLE > GENERATE + VALIDASI <50 PIP
  // =========================================================================
  function clearStuckPendingSignal() {
    // Bersihkan state pending nyangkut di localStorage & UI bawaan
    ['activeTrade', 'pendingTrade', 'alu_active_trade', 'alu_pending_trade', 'currentSignal'].forEach((k) => {
      localStorage.removeItem(k);
    });
    try {
      if (typeof activeTrade !== 'undefined') window.activeTrade = null;
    } catch (e) {}

    const standbyView = document.getElementById('standbyView');
    const activeCard = document.getElementById('activeCard');
    if (activeCard) activeCard.classList.add('hidden');
    if (standbyView) standbyView.classList.remove('hidden');

    const sigBtn = document.getElementById('signalBtn');
    if (sigBtn) {
      sigBtn.disabled = false;
      sigBtn.removeAttribute('disabled');
      sigBtn.style.opacity = '1';
      sigBtn.style.pointerEvents = 'auto';
    }
  }

  function rebuildCleanSignalZPanel() {
    const sigLeftCol = document.getElementById('sigLeftCol');
    if (!sigLeftCol) return;

    // Sembunyikan panel Multi-Timeframe Bias lama agar tampilan ringkas (Pair > Style > Generate)
    const biasPanel = document.getElementById('biasPanel');
    if (biasPanel) biasPanel.classList.add('hidden');

    const marketSel = document.getElementById('marketSelect');
    const marketCard = marketSel ? marketSel.closest('.bg-cardbg, .lux-card') : null;
    const styleContainer = document.getElementById('styleContainer');
    const signalBtn = document.getElementById('signalBtn');

    if (marketCard && !document.getElementById('szCleanSignalHeader')) {
      // Buat header ringkas dengan tombol tiny (!) di pojok judul (tidak menghalangi input)
      const hdr = document.createElement('div');
      hdr.id = 'szCleanSignalHeader';
      hdr.className = 'flex items-center justify-between pb-1.5 mb-1.5 border-b border-panelborder/70';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'text-[9.5px] font-extrabold text-sky-400 tracking-wider flex items-center gap-1.5';
      titleSpan.innerHTML = `<i class="fa-solid fa-bolt"></i><span data-sz-id="1. PILIH PAIR" data-sz-en="1. SELECT PAIR">1. PILIH PAIR</span>`;

      const rightControls = document.createElement('div');
      rightControls.className = 'flex items-center gap-1.5';

      const resetBtn = document.createElement('button');
      resetBtn.type = 'button';
      resetBtn.id = 'szForceResetSignalBtn';
      resetBtn.className = 'text-[8.5px] font-mono px-2 py-0.5 rounded bg-darkbg border border-panelborder text-gray-300 hover:text-white';
      resetBtn.setAttribute('data-sz-id', 'RESET / HAPUS');
      resetBtn.setAttribute('data-sz-en', 'RESET / CLEAR');
      resetBtn.textContent = getLang() === 'en' ? 'RESET / CLEAR' : 'RESET / HAPUS';
      resetBtn.addEventListener('click', () => {
        clearStuckPendingSignal();
        showSignalValidationNotice(
          getLang() === 'en'
            ? 'Pending lock cleared. Select Pair & Style, then click Generate.'
            : 'Kunci pending dibersihkan. Silakan pilih Pair & Style lalu klik Generate.',
          'info'
        );
      });

      const infoWidget = createTinyInfoWidget('signal', '#38bdf8');
      const infoBox = createTinyInfoBox('signal', '#38bdf8');

      infoWidget.querySelector('button').addEventListener('click', (e) => {
        e.stopPropagation();
        infoBox.classList.toggle('hidden');
      });

      rightControls.appendChild(resetBtn);
      rightControls.appendChild(infoWidget);
      hdr.appendChild(titleSpan);
      hdr.appendChild(rightControls);

      marketCard.prepend(infoBox);
      marketCard.prepend(hdr);
    }

    // Pastikan tombol Generate Signal selalu bisa diklik (tidak terkunci pending order nyangkut)
    if (signalBtn) {
      signalBtn.disabled = false;
      signalBtn.removeAttribute('disabled');
      signalBtn.style.opacity = '1';
      signalBtn.style.pointerEvents = 'auto';
      signalBtn.style.cursor = 'pointer';
    }

    // Pastikan pilihan style (Scalping / Intraday / Swing) bisa dipindah-pindah bebas tanpa snap-back
    if (styleContainer && !styleContainer.dataset.szFreeSwitch) {
      styleContainer.dataset.szFreeSwitch = '1';
      styleContainer.addEventListener('click', (e) => {
        const btn = e.target.closest('button, [data-style]');
        if (!btn) return;
        clearStuckPendingSignal();
      }, true);
    }

    // Tempatkan box notifikasi validasi <50 pip tepat di bawah tombol Generate
    if (signalBtn && !document.getElementById('szSignalValidationToast')) {
      const toast = document.createElement('div');
      toast.id = 'szSignalValidationToast';
      toast.className = 'hidden rounded-xl p-2.5 text-[10px] font-mono leading-relaxed border';
      signalBtn.after(toast);
    }
  }

  function showSignalValidationNotice(message, tone = 'warn') {
    const toast = document.getElementById('szSignalValidationToast');
    if (!toast) return;
    toast.classList.remove('hidden');
    if (tone === 'warn') {
      toast.style.cssText = 'border-color:rgba(251,191,36,0.45);background:rgba(251,191,36,0.1);color:#fde68a;';
    } else {
      toast.style.cssText = 'border-color:rgba(56,189,248,0.4);background:rgba(56,189,248,0.1);color:#bae6fd;';
    }
    toast.textContent = message;
  }

  // Validasi Jarak Entry (< 50 pip): jika > 50 pip maka batal/invalidasi otomatis & kuota aman
  function validateAndTrackGeneratedSignal() {
    const activeCard = document.getElementById('activeCard');
    if (!activeCard || activeCard.classList.contains('hidden')) return;

    const pair = (document.getElementById('cardMarket')?.textContent || document.getElementById('marketSelect')?.value || 'XAUUSD')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const sideRaw = (document.getElementById('sigBadge')?.textContent || '').toUpperCase();
    const side = sideRaw.includes('SELL') ? 'SELL' : 'BUY';

    const zoneRaw = (document.getElementById('cardZone')?.textContent || '').split('-')[0].trim();
    const entry = parseFloat(zoneRaw.replace(/[^0-9.]/g, ''));
    const sl = parseFloat((document.getElementById('lv-sl')?.textContent || '').replace(/[^0-9.]/g, ''));
    const tp1 = parseFloat((document.getElementById('lv-tp1')?.textContent || '').replace(/[^0-9.]/g, ''));
    const tp2 = parseFloat((document.getElementById('lv-tp2')?.textContent || '').replace(/[^0-9.]/g, ''));

    // Abaikan jika card masih placeholder atau harga tidak realistis (mencegah bug 20.45)
    if (!isRealisticPrice(pair, entry) || !isRealisticPrice(pair, sl)) {
      return;
    }

    const livePx = getLivePriceForPair(pair);
    const distPips = livePx ? calcDistancePips(pair, livePx, entry) : 0;
    const lang = getLang();

    // ATURAN UTAMA: Jarak valid signal harus < 50 pip! Jika > 50 pip -> invalidasi otomatis
    if (livePx && distPips > 50) {
      const trades = getTrackedTrades();
      const sigKey = `${pair}_${side}_${entry}_${sl}`;
      if (!trades.some((t) => t.key === sigKey)) {
        trades.push({
          key: sigKey,
          pair,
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

      clearStuckPendingSignal();
      renderSignalZHistoryStyleLog();

      showSignalValidationNotice(
        lang === 'en'
          ? `Signal Validation: Setup cancelled automatically because Entry distance (${distPips.toFixed(1)} pips) is > 50 pips. Valid signals require < 50 pips. (Not an error — quota untouched)`
          : `Validasi Signal: Setup dibatalkan otomatis karena jarak Entry (${distPips.toFixed(1)} pip) melebihi > 50 pip. Jarak valid wajib < 50 pip. (Bukan error — kuota aman)`,
        'warn'
      );
      return;
    }

    // Jika jarak < 50 pip -> VALID! Simpan & pantau trigger
    const trades = getTrackedTrades();
    const sigKey = `${pair}_${side}_${entry}_${sl}`;
    let existing = trades.find((t) => t.key === sigKey && !t.closed);

    const statusTxt = (document.getElementById('tradeStatus')?.textContent || '').toUpperCase();
    const isTriggered = livePx
      ? Math.abs(livePx - entry) * getPipMultiplier(pair) <= 3 || /ACTIVE|RUNNING|TRIGGER|LIVE/i.test(statusTxt)
      : /ACTIVE|RUNNING|TRIGGER|LIVE/i.test(statusTxt);

    if (!existing) {
      existing = {
        key: sigKey,
        pair,
        side,
        entry,
        sl,
        tp1: Number.isFinite(tp1) ? tp1 : null,
        tp2: Number.isFinite(tp2) ? tp2 : null,
        status: isTriggered ? 'ACTIVE' : 'PENDING',
        quotaDeducted: false,
        closed: false,
        createdAt: Date.now(),
        lastCheckedAt: Date.now()
      };
      trades.push(existing);

      showSignalValidationNotice(
        lang === 'en'
          ? `Valid Signal (${distPips.toFixed(1)} pips < 50 pips): Limit lines plotted on Live Map Chart.`
          : `Signal Valid (${distPips.toFixed(1)} pip < 50 pip): Garis limit Entry / SL / TP terpasang di Live Map Chart.`,
        'info'
      );
    }

    // Potong kuota HANYA saat harga menyentuh Entry (Trigger)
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
    renderSignalZHistoryStyleLog();
  }

  // =========================================================================
  // 7. GAMBAR GARIS LIMIT (ENTRY / SL / TP1 / TP2) DI LIVE MAP CHART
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
    const activeSig = trades.slice().reverse().find((t) => !t.closed && t.pair === currentPair);
    if (!activeSig) return;

    // Ambil rentang harga candle yang sedang tampil di Live Map Chart
    let pts = [];
    try {
      if (typeof candles !== 'undefined' && candles && candles[currentPair] && Array.isArray(candles[currentPair][1])) {
        candles[currentPair][1].slice(-60).forEach((c) => {
          const h = Number(c.high ?? c.h ?? c.close ?? c.c);
          const l = Number(c.low ?? c.l ?? c.close ?? c.c);
          if (Number.isFinite(h)) pts.push(h);
          if (Number.isFinite(l)) pts.push(l);
        });
      }
    } catch (e) {}

    const levels = [
      { label: `ENTRY ${activeSig.side}`, val: activeSig.entry, color: '#38bdf8', dash: [] },
      { label: 'SL LIMIT', val: activeSig.sl, color: '#f87171', dash: [6, 4] },
      { label: 'TP 1', val: activeSig.tp1, color: '#34d399', dash: [5, 3] },
      { label: 'TP 2', val: activeSig.tp2, color: '#fbbf24', dash: [5, 3] }
    ].filter((lv) => Number.isFinite(lv.val) && lv.val > 0);

    if (!levels.length) return;

    levels.forEach((lv) => pts.push(lv.val));
    const minP = Math.min(...pts);
    const maxP = Math.max(...pts);
    const span = maxP - minP || 1;

    const dpr = window.devicePixelRatio || 1;
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    const padTop = 18;
    const padBot = 18;
    const yOf = (price) => padTop + (1 - (price - minP) / span) * (H - padTop - padBot);

    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = 'bold 9px ui-monospace, monospace';

    levels.forEach((lv) => {
      const y = Math.max(padTop, Math.min(H - padBot, yOf(lv.val)));
      ctx.save();
      ctx.strokeStyle = lv.color;
      ctx.lineWidth = 1.3;
      ctx.setLineDash(lv.dash);
      ctx.beginPath();
      ctx.moveTo(8, y);
      ctx.lineTo(W - 8, y);
      ctx.stroke();
      ctx.restore();

      const tag = `${lv.label}: ${lv.val}`;
      const tw = ctx.measureText(tag).width + 10;
      const th = 14;
      const bx = W - tw - 8;
      const by = Math.max(2, Math.min(H - th - 2, y - th / 2));

      ctx.fillStyle = 'rgba(8, 11, 16, 0.92)';
      ctx.fillRect(bx, by, tw, th);
      ctx.strokeStyle = lv.color;
      ctx.lineWidth = 1;
      ctx.strokeRect(bx, by, tw, th);

      ctx.fillStyle = lv.color;
      ctx.textBaseline = 'middle';
      ctx.fillText(tag, bx + 5, by + th / 2);
    });

    ctx.restore();
  }

  // =========================================================================
  // 8. LOG SIGNAL AKTIF / BATAL DI TAB SIGNAL Z (GAYA HISTORY)
  // =========================================================================
  function renderSignalZHistoryStyleLog() {
    const box = document.getElementById('signalRunningMarqueeBox');
    if (!box) return;

    const lang = getLang();
    const tracked = getTrackedTrades();
    const hist = readLiveAppHistory();
    const rows = [];

    tracked.slice().reverse().forEach((tr) => {
      rows.push({
        pair: tr.pair || 'XAUUSD',
        side: tr.side || 'BUY',
        entry: tr.entry || '-',
        sl: tr.sl || '-',
        tp: tr.tp1 || '-',
        status: tr.status || 'PENDING',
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
          side: (h.type || h.side || h.signal || 'BUY').toUpperCase(),
          entry: entryVal,
          sl: h.sl || '-',
          tp: h.tp1 || h.tp || '-',
          status: String(h.result || h.status || 'DONE').toUpperCase(),
          time: h.time || ''
        });
      });
    }

    const title = lang === 'en' ? 'ACTIVE & CANCELLED SIGNAL LOG' : 'RIWAYAT SIGNAL AKTIF & BATAL';
    const empty = lang === 'en'
      ? 'No active / cancelled signals for this email yet.'
      : 'Belum ada signal aktif / batal untuk email ini.';

    box.innerHTML = `
      <div class="flex items-center justify-between border-b border-panelborder/70 pb-1.5">
        <span class="text-[9px] font-extrabold text-sky-400 tracking-wider flex items-center gap-1.5">
          <i class="fa-solid fa-clock-rotate-left"></i>
          <span>${title}</span>
        </span>
        <span class="text-[8px] font-mono px-2 py-0.5 rounded bg-darkbg border border-panelborder text-gray-300">${rows.length} LOG</span>
      </div>
      <div class="space-y-1.5 max-h-48 overflow-y-auto pt-1">
        ${
          rows.length === 0
            ? `<p class="text-[9.5px] font-mono text-gray-500 text-center py-3">${empty}</p>`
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
                        ${r.time ? `<span class="text-[8px] text-gray-500">${r.time}</span>` : ''}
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
  }

  // =========================================================================
  // 9. REDESIGN TAB VISION Z: UPLOAD MAKS. 3 CHART + REKOMENDASI GAYA TRADING
  // =========================================================================
  const VISION_STYLE_RECS = {
    SCALPING: {
      label: 'Scalping',
      combos: ['M1 + M5', 'M5 + M15', 'M1 + M5 + M15']
    },
    INTRADAY: {
      label: 'Intraday / Day Trade',
      combos: ['M5 + M15 + H1', 'M5 + H1 + H4']
    },
    SWING: {
      label: 'Swing',
      combos: ['Daily + Weekly + H1', 'M15 + H4 + Daily']
    }
  };

  let visionFilesBuffer = [];
  let selectedVisionStyle = 'SCALPING';

  function rebuildCleanVisionPanel() {
    const visionPanel = document.getElementById('visionPanel');
    if (!visionPanel || document.getElementById('szCleanVisionCard')) return;

    // Sembunyikan isi lama visionPanel agar diganti UI bersih maks. 3 chart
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
    const infoWidget = createTinyInfoWidget('vision', '#34d399');
    const infoBox = createTinyInfoBox('vision', '#34d399');
    infoWidget.querySelector('button').addEventListener('click', (e) => {
      e.stopPropagation();
      infoBox.classList.toggle('hidden');
    });
    hdr.appendChild(infoWidget);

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

      // Teruskan ke input file bawaan (#visionInput) agar mesin analisa Vision langsung membacanya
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
  // 10. BOT XAUUSD WAJIB STANDBY SAMPAI MENEMUKAN SIGNAL VALID (<50 PIP)
  // =========================================================================
  let botStandbyTimer = null;
  let botStandbyRunning = false;
  let botScanAttempts = 0;
  let wakeLockObj = null;

  async function requestScreenWakeLock() {
    try {
      if ('wakeLock' in navigator && !wakeLockObj) {
        wakeLockObj = await navigator.wakeLock.request('screen');
      }
    } catch (e) {}
  }

  function rebuildCleanBotPanel() {
    const botPanel = document.getElementById('botPanel');
    if (!botPanel || document.getElementById('szCleanBotCard')) return;

    const card = document.createElement('div');
    card.id = 'szCleanBotCard';
    card.className = 'lux-card p-3 mb-2.5 border border-purple-500/30 space-y-2.5';

    const hdr = document.createElement('div');
    hdr.className = 'flex items-center justify-between border-b border-panelborder/70 pb-2';
    hdr.innerHTML = `
      <span class="text-[10px] font-extrabold text-purple-400 tracking-wider flex items-center gap-1.5">
        <i class="fa-solid fa-robot"></i>
        <span data-sz-id="BOT HUNTER XAUUSD (WAJIB STANDBY)" data-sz-en="XAUUSD HUNTER BOT (MANDATORY STANDBY)">BOT HUNTER XAUUSD (WAJIB STANDBY)</span>
      </span>
    `;
    const infoWidget = createTinyInfoWidget('bot', '#c084fc');
    const infoBox = createTinyInfoBox('bot', '#c084fc');
    infoWidget.querySelector('button').addEventListener('click', (e) => {
      e.stopPropagation();
      infoBox.classList.toggle('hidden');
    });
    hdr.appendChild(infoWidget);

    const body = document.createElement('div');
    body.className = 'space-y-2';
    body.innerHTML = `
      <div class="bg-darkbg border border-purple-500/25 rounded-xl p-2.5 flex items-center justify-between">
        <div>
          <p class="text-xs font-black font-mono text-white">XAUUSD • GOLD SPOT</p>
          <p id="szBotStandbyStatus" class="text-[9px] font-mono text-purple-300 mt-0.5"
            data-sz-id="STATUS: SIAP STANDBY (KLIK MULAI UNTUK BERBURU XAUUSD)"
            data-sz-en="STATUS: READY FOR STANDBY (CLICK START TO HUNT XAUUSD)">STATUS: SIAP STANDBY (KLIK MULAI UNTUK BERBURU XAUUSD)</p>
        </div>
        <span id="szBotPulseDot" class="w-2.5 h-2.5 rounded-full bg-gray-500"></span>
      </div>

      <button type="button" id="szBotToggleStandbyBtn"
        class="w-full py-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white text-xs font-extrabold tracking-wider shadow-lg"
        data-sz-id="MULAI STANDBY BOT XAUUSD"
        data-sz-en="START XAUUSD STANDBY BOT">MULAI STANDBY BOT XAUUSD</button>

      <div id="szBotScanLog" class="bg-darkbg border border-panelborder rounded-xl p-2 text-[9px] font-mono text-gray-400 max-h-28 overflow-y-auto space-y-1"></div>
    `;

    card.appendChild(hdr);
    card.appendChild(infoBox);
    card.appendChild(body);
    botPanel.prepend(card);

    document.getElementById('szBotToggleStandbyBtn').addEventListener('click', () => {
      if (botStandbyRunning) {
        stopXauusdStandbyBot();
      } else {
        startXauusdStandbyBot();
      }
    });
  }

  function appendBotLog(msg) {
    const logEl = document.getElementById('szBotScanLog');
    if (!logEl) return;
    const line = document.createElement('div');
    const ts = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    line.textContent = `[${ts}] ${msg}`;
    logEl.prepend(line);
    while (logEl.children.length > 15) logEl.lastChild.remove();
  }

  function startXauusdStandbyBot() {
    const user = getCurrentUser();
    const lang = getLang();

    if (user.plan !== 'LIFETIME') {
      if (Date.now() >= user.expiresAt) {
        alert(lang === 'en' ? 'Your package has expired.' : 'Masa aktif paket berakhir.');
        return;
      }
      if (user.botRemaining <= 0) {
        alert(lang === 'en' ? 'Daily Bot quota reached (0/2). Resets at 00:00 WIB.' : 'Kuota harian Bot habis (0/2). Reset otomatis pukul 00:00 WIB.');
        return;
      }
      user.botRemaining -= 1;
      saveUser(user);
      refreshHomeQuotaUI();
    }

    botStandbyRunning = true;
    botScanAttempts = 0;
    requestScreenWakeLock();

    const btn = document.getElementById('szBotToggleStandbyBtn');
    const st = document.getElementById('szBotStandbyStatus');
    const dot = document.getElementById('szBotPulseDot');

    if (btn) btn.textContent = lang === 'en' ? 'STOP BOT' : 'HENTIKAN BOT';
    if (st) st.textContent = lang === 'en'
      ? 'STATUS: STANDBY • SCANNING VALID XAUUSD SIGNAL (<50 PIP)...'
      : 'STATUS: STANDBY • MENCARI SIGNAL XAUUSD VALID (<50 PIP)...';
    if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping';

    appendBotLog(lang === 'en'
      ? 'Standby mode active. Hunting valid XAUUSD setup (< 50 pips)...'
      : 'Mode Standby aktif. Memindai setup XAUUSD valid (< 50 pip)...');

    const runScanCycle = () => {
      if (!botStandbyRunning) return;
      botScanAttempts += 1;

      const liveXau = getLivePriceForPair('XAUUSD');
      if (!liveXau) {
        appendBotLog(lang === 'en' ? `Scan #${botScanAttempts}: Waiting live XAUUSD feed...` : `Scan #${botScanAttempts}: Menunggu harga live XAUUSD...`);
        return;
      }

      // Cek apakah ada setup XAUUSD valid (< 50 pip) dari data candle M5/M15
      let validFound = false;
      try {
        const m5 = (typeof candles !== 'undefined' && candles && candles.XAUUSD && Array.isArray(candles.XAUUSD[5])) ? candles.XAUUSD[5] : [];
        if (m5.length >= 10) {
          const recent = m5.slice(-10);
          const hi = Math.max(...recent.map((c) => Number(c.high ?? c.h)));
          const lo = Math.min(...recent.map((c) => Number(c.low ?? c.l)));
          const distHi = calcDistancePips('XAUUSD', liveXau, hi);
          const distLo = calcDistancePips('XAUUSD', liveXau, lo);

          if (distHi > 3 && distHi < 50) {
            validFound = true;
            const entry = Number(hi.toFixed(2));
            const sl = Number((entry + 3.5).toFixed(2));
            const tp1 = Number((entry - 5.0).toFixed(2));
            recordBotFoundSignal('SELL', entry, sl, tp1, distHi);
          } else if (distLo > 3 && distLo < 50) {
            validFound = true;
            const entry = Number(lo.toFixed(2));
            const sl = Number((entry - 3.5).toFixed(2));
            const tp1 = Number((entry + 5.0).toFixed(2));
            recordBotFoundSignal('BUY', entry, sl, tp1, distLo);
          }
        }
      } catch (e) {}

      if (!validFound) {
        appendBotLog(lang === 'en'
          ? `Scan #${botScanAttempts}: XAUUSD @ ${liveXau} — No <50 pip setup yet, staying Standby...`
          : `Scan #${botScanAttempts}: XAUUSD @ ${liveXau} — Belum ada setup <50 pip, tetap Standby...`);
      }
    };

    runScanCycle();
    botStandbyTimer = setInterval(runScanCycle, 6000);
  }

  function recordBotFoundSignal(side, entry, sl, tp1, distPips) {
    const lang = getLang();
    const trades = getTrackedTrades();
    const sigKey = `XAUUSD_${side}_${entry}_${sl}`;
    if (!trades.some((t) => t.key === sigKey && !t.closed)) {
      trades.push({
        key: sigKey,
        pair: 'XAUUSD',
        side,
        entry,
        sl,
        tp1,
        status: 'PENDING',
        quotaDeducted: false,
        closed: false,
        createdAt: Date.now(),
        lastCheckedAt: Date.now()
      });
      saveTrackedTrades(trades);
      renderSignalZHistoryStyleLog();
    }

    appendBotLog(lang === 'en'
      ? `VALID XAUUSD ${side} FOUND! Entry ${entry} (${distPips.toFixed(1)} pips) | SL ${sl} | TP1 ${tp1}`
      : `SIGNAL XAUUSD ${side} VALID DITEMUKAN! Entry ${entry} (${distPips.toFixed(1)} pip) | SL ${sl} | TP1 ${tp1}`);

    // Tetap standby setelah menemukan sinyal valid sesuai instruksi "wajib standby"
  }

  function stopXauusdStandbyBot() {
    botStandbyRunning = false;
    if (botStandbyTimer) clearInterval(botStandbyTimer);
    const lang = getLang();
    const btn = document.getElementById('szBotToggleStandbyBtn');
    const st = document.getElementById('szBotStandbyStatus');
    const dot = document.getElementById('szBotPulseDot');

    if (btn) btn.textContent = lang === 'en' ? 'START XAUUSD STANDBY BOT' : 'MULAI STANDBY BOT XAUUSD';
    if (st) st.textContent = lang === 'en'
      ? 'STATUS: READY FOR STANDBY (CLICK START TO HUNT XAUUSD)'
      : 'STATUS: SIAP STANDBY (KLIK MULAI UNTUK BERBURU XAUUSD)';
    if (dot) dot.className = 'w-2.5 h-2.5 rounded-full bg-gray-500';
  }

  // =========================================================================
  // 11. TRANSLASI BAHASA GLOBAL AKURAT (ID <-> EN, BADGE TIDAK DIUBAH)
  // =========================================================================
  function findHeaderLangButton() {
    const header = document.querySelector('#mainApp header');
    if (!header) return null;
    return Array.from(header.querySelectorAll('button')).find((b) =>
      /\b(ID|EN)\b/i.test((b.textContent || '').trim())
    );
  }

  function applyFullTranslation(lang) {
    // 1. Terjemahkan semua elemen dengan atribut eksplisit data-sz-id / data-sz-en
    document.querySelectorAll('[data-sz-id][data-sz-en]').forEach((el) => {
      el.textContent = lang === 'en' ? el.getAttribute('data-sz-en') : el.getAttribute('data-sz-id');
    });

    // 2. Sinkronkan box keterangan (!)
    syncAllTinyInfoBoxes();

    // 3. Terjemahkan text node dua arah (ID <-> EN) tanpa mengubah badge teknikal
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

    // 4. Placeholder input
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

    // 5. Pastikan teks tombol bahasa di header selalu akurat (ID saat Indonesia, EN saat Inggris)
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

    // Panggil setLang bawaan jika ada, lalu paksa applyFullTranslation agar tidak terbalik
    if (typeof window.setLang === 'function') {
      try { window.setLang(cleanLang); } catch (e) {}
    }

    enhanceLoginCardPill();
    refreshHomeQuotaUI();
    renderSignalZHistoryStyleLog();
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
  // 12. HOOK GENERATE BUTTON & AUTO-SYNC BROWSER RESUME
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

          // Bebaskan pending order nyangkut sebelum generate baru
          clearStuckPendingSignal();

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

          // Cek hasil generate 1.2 detik setelah klik untuk validasi jarak entry < 50 pip
          setTimeout(validateAndTrackGeneratedSignal, 1200);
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
      if (!livePx) return;

      if (tr.status === 'PENDING') {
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
      renderSignalZHistoryStyleLog();
    }
  }

  function boot() {
    const user = getCurrentUser();
    if (user && user.email) switchHistoryForEmail(user.email);

    enhanceLoginCardPill();
    hookHeaderLangButton();
    mountHomeQuotaCard();
    rebuildCleanSignalZPanel();
    rebuildCleanVisionPanel();
    rebuildCleanBotPanel();
    refreshHomeQuotaUI();
    renderSignalZHistoryStyleLog();
    hookGenerateSignalButton();
    syncMissedTradesOnBrowserResume();
    applyFullTranslation(getLang());

    setInterval(() => {
      const u = getCurrentUser();
      if (u && u.email) switchHistoryForEmail(u.email);
      enhanceLoginCardPill();
      hookHeaderLangButton();
      mountHomeQuotaCard();
      rebuildCleanSignalZPanel();
      rebuildCleanVisionPanel();
      rebuildCleanBotPanel();
      refreshHomeQuotaUI();
      hookGenerateSignalButton();
      validateAndTrackGeneratedSignal();
      drawLimitLinesOnLiveMap();
      applyFullTranslation(getLang());
    }, 800);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      refreshHomeQuotaUI();
      syncMissedTradesOnBrowserResume();
      drawLimitLinesOnLiveMap();
    }
  });
})();
