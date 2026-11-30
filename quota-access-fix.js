// quota-access-fix.js — Lifetime & Per-Email Auto-Sync, Home -/- Quotas (SignalZ, Vision, Bot),
// Static History-Style Log in Signal Z, Tab (!) Info Popovers, Full-App ID/EN & Per-Email History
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
  // KAMUS TERJEMAHAN LENGKAP SELURUH HALAMAN (ID <-> EN)
  // =========================================================================
  const FULL_I18N_MAP = [
    // Header & Banner
    ['Trading Anywhere with AI', 'Trading Anywhere with AI'],
    ['LIFETIME ACCESS ∞ • Akses Tanpa Batas Seluruh Fitur Aktif', 'LIFETIME ACCESS ∞ • Unlimited Access to All Features'],
    ['Reset harian pukul 00:00 WIB • Kuota SignalZ dipotong hanya saat entry trigger', 'Daily reset at 00:00 WIB • SignalZ quota deducts only on entry trigger'],

    // Login & Registrasi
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

    // Home & Sesi Pasar
    ['SESI PASAR & KILL ZONE', 'MARKET SESSIONS & KILL ZONES'],
    ['SESI PASAR', 'MARKET SESSIONS'],
    ['AKTIF', 'ACTIVE'],
    ['TUTUP', 'CLOSED'],
    ['MENUNGGU', 'WAITING'],

    // Tab Signal Z
    ['SIGNAL Z • ACTIVE & CANCELLED LOG', 'SIGNAL Z • ACTIVE & CANCELLED LOG'],
    ['BELUM ADA SIGNAL AKTIF / BATAL UNTUK EMAIL INI', 'NO ACTIVE / CANCELLED SIGNALS FOR THIS EMAIL'],
    ['REKAP HARIAN (TODAY)', 'DAILY RECAP (TODAY)'],
    ['Lihat Kalender & Detail →', 'View Calendar & Details →'],
    ['ANALISA & CARI SIGNAL', 'ANALYZE & FIND SIGNAL'],
    ['CARI SIGNAL', 'FIND SIGNAL'],
    ['MENUNGGU ANALISA', 'STANDBY FOR ANALYSIS'],
    ['GAYA TRADING', 'TRADING STYLE'],
    ['PILIH MARKET', 'SELECT MARKET'],
    ['KONFIRMASI BIAS', 'BIAS CONFIRMATION'],

    // Tab Vision Z
    ['VISUAL RE-DRAWING ENTRY / SL / TP (LTF)', 'VISUAL RE-DRAWING ENTRY / SL / TP (LTF)'],
    ['Garis Entry, SL, dan TP digambar otomatis di atas salinan chart LTF Anda.', 'Entry, SL, and TP lines are drawn automatically over your LTF chart copy.'],
    ['UPLOAD CHART HTF & LTF', 'UPLOAD HTF & LTF CHARTS'],
    ['ANALISA CHART VISION', 'ANALYZE VISION CHART'],

    // Tab Bot
    ['MULAI AUTO BOT', 'START AUTO BOT'],
    ['HENTIKAN BOT', 'STOP BOT'],
    ['AKTIFKAN BOT', 'ACTIVATE BOT'],
    ['SCANNER OTOMATIS', 'AUTO SCANNER'],

    // Tab News & History
    ['ECONOMIC CALENDAR & MARKET NEWS', 'ECONOMIC CALENDAR & MARKET NEWS'],
    ['Memuat jadwal rilis berita...', 'Loading economic news schedule...'],
    ['RIWAYAT SIGNAL', 'SIGNAL HISTORY'],
    ['KALENDER PROFIT', 'PROFIT CALENDAR'],
    ['REKAP PERFORMA', 'PERFORMANCE RECAP'],
    ['SEMUA', 'ALL'],
    ['BELUM ADA RIWAYAT', 'NO HISTORY YET'],
    ['HAPUS RIWAYAT', 'CLEAR HISTORY']
  ];

  const PLACEHOLDER_MAP = [
    ['Masukkan nama Anda...', 'Enter your name...'],
    ['nama@email.com', 'name@email.com'],
    ['Masukkan email terdaftar atau kode admin...', 'Enter registered email or admin code...'],
    ['Email terdaftar atau kode admin', 'Registered email or admin code'],
    ['Ketik pair (XAUUSD, BTCUSD, ETHUSD, GBPJPY, USDJPY, EURUSD, XAGUSD, GBPUSD)...', 'Type pair (XAUUSD, BTCUSD, ETHUSD, GBPJPY, USDJPY, EURUSD, XAGUSD, GBPUSD)...']
  ];

  const TAB_INFO_TEXT = {
    id: {
      signal: 'Keterangan Kuota SignalZ (-/-): Kuota hanya dipotong saat harga menyentuh zona Entry (Trigger). Jika sinyal dibatalkan (Cancel) sebelum menyentuh entry, kuota TIDAK dipotong. Reset otomatis pukul 00:00 WIB.',
      vision: 'Keterangan Kuota Vision (-/-): Kuota terpotong 1x setiap kali menjalankan analisa gambar Chart Vision. Reset otomatis pukul 00:00 WIB.',
      bot: 'Keterangan Kuota Bot (-/-): Kuota terpotong 1x saat menjalankan sesi scanner AutoBot. Reset otomatis pukul 00:00 WIB.',
      sigEmpty: 'Kuota harian SignalZ habis (0/2). Akun tetap aktif & otomatis reset pukul 00:00 WIB.',
      visEmpty: 'Kuota harian Vision habis (0/2). Akun tetap aktif & otomatis reset pukul 00:00 WIB.',
      botEmpty: 'Kuota harian Bot habis (0/2). Akun tetap aktif & otomatis reset pukul 00:00 WIB.',
      expired: 'Masa aktif paket berakhir. Silakan perpanjang akses Anda.'
    },
    en: {
      signal: 'SignalZ Quota Info (-/-): Quota is deducted only when price touches the Entry zone (Trigger). If a signal is cancelled before entry, quota is NOT deducted. Auto-resets at 00:00 WIB.',
      vision: 'Vision Quota Info (-/-): 1 quota is deducted each time you run Chart Vision image analysis. Auto-resets at 00:00 WIB.',
      bot: 'Bot Quota Info (-/-): 1 quota is consumed when starting an AutoBot scanner session. Auto-resets at 00:00 WIB.',
      sigEmpty: 'Daily SignalZ quota reached (0/2). Account stays active & auto-resets at 00:00 WIB.',
      visEmpty: 'Daily Vision quota reached (0/2). Account stays active & auto-resets at 00:00 WIB.',
      botEmpty: 'Daily Bot quota reached (0/2). Account stays active & auto-resets at 00:00 WIB.',
      expired: 'Your package has expired. Please renew your access.'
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
    return getCookie('sz_lang') || localStorage.getItem('signalz_lang') || 'id';
  }

  // =========================================================================
  // 1. DETEKSI IDENTITAS EMAIL & PAKET AKTIF (SINKRONISASI LIFETIME VS TRIAL)
  // =========================================================================
  function detectActiveAuthState() {
    let email = null;
    let plan = null;
    let name = null;

    // A. Periksa seluruh key session yang dipakai access-payment-fix.js / app
    const sessionKeys = [
      'alu_current_user',
      'alu_user',
      'alu_session',
      'alu_auth',
      'currentUser',
      'signalz_user'
    ];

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

    // B. Cek database `alu_users` untuk email yang terdeteksi
    if (email) {
      try {
        const aluUsers = JSON.parse(localStorage.getItem('alu_users') || 'null');
        let found = null;
        if (Array.isArray(aluUsers)) {
          found = aluUsers.find((u) => u && String(u.email || '').toLowerCase() === email);
        } else if (aluUsers && typeof aluUsers === 'object') {
          found = aluUsers[email];
        }
        if (found) {
          const fPlan = String(found.plan || found.tier || found.package || found.status || '').toUpperCase();
          if (found.isLifetime || found.lifetime || fPlan.includes('LIFE') || fPlan.includes('ADMIN')) {
            plan = 'LIFETIME';
          } else if (fPlan.includes('MONTH') && !plan) {
            plan = 'MONTHLY';
          } else if (fPlan.includes('WEEK') && !plan) {
            plan = 'WEEKLY';
          }
        }
      } catch (e) {}
    }

    // C. Cek langsung badge paket di header utama (misal "LIFETIME ∞")
    const headerEl = document.querySelector('#mainApp header');
    if (headerEl) {
      const hTxt = (headerEl.textContent || '').toUpperCase();
      if (hTxt.includes('LIFETIME') || hTxt.includes('∞')) {
        plan = 'LIFETIME';
      } else if (hTxt.includes('MONTHLY') && !plan) {
        plan = 'MONTHLY';
      } else if (hTxt.includes('WEEKLY') && !plan) {
        plan = 'WEEKLY';
      }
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

    // Jika berganti email saat login, muat profil & history milik email tersebut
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

    // Jika email / header terdeteksi LIFETIME, pastikan tidak tertahan di status TRIAL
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

    // Sinkronisasi Top-Up via URL middleware.js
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

    // Reset otomatis pukul 00:00 WIB selama masa aktif berlaku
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

  // =========================================================================
  // 2. ISOLASI HISTORY SIGNAL PER EMAIL (GANTI EMAIL = HISTORY BERUBAH)
  // =========================================================================
  let currentHistoryEmail = null;

  function getHistoryBucketKey(email) {
    return 'sz_hist_bucket_' + (email || 'guest@signalz.app').trim().toLowerCase();
  }

  function readLiveAppHistory() {
    try {
      if (typeof tradeHistory !== 'undefined' && Array.isArray(tradeHistory)) {
        return tradeHistory;
      }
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

    if (typeof renderHistory === 'function') {
      try { renderHistory(); } catch (e) {}
    }
    if (typeof renderRecap === 'function') {
      try { renderRecap(); } catch (e) {}
    }
    if (typeof renderCalendar === 'function') {
      try { renderCalendar(); } catch (e) {}
    }
  }

  function switchHistoryForEmail(newEmail) {
    const cleanNew = (newEmail || 'trader@signalz.app').trim().toLowerCase();
    if (!currentHistoryEmail) {
      currentHistoryEmail = localStorage.getItem('sz_last_hist_email') || cleanNew;
    }

    if (currentHistoryEmail !== cleanNew) {
      // Simpan bucket history email sebelumnya
      localStorage.setItem(
        getHistoryBucketKey(currentHistoryEmail),
        JSON.stringify({
          history: readLiveAppHistory(),
          tracked: JSON.parse(localStorage.getItem('sz_tracked_trades') || '[]')
        })
      );

      // Muat bucket history milik email yang baru login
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
          tracked: JSON.parse(localStorage.getItem('sz_tracked_trades') || '[]')
        })
      );
    }
  }

  // =========================================================================
  // 3. KARTU KUOTA -/- DI TAB HOME (SIGNALZ, VISION, & BOT) + BERSIHKAN BANNER TRIAL STALE
  // =========================================================================
  function sanitizeStaleTrialBanners(user) {
    const isLife = user.plan === 'LIFETIME';
    const lang = getLang();

    // 1. Perbaiki teks marquee di bawah header jika masih tertulis "Trial aktif 7 hari..."
    document.querySelectorAll('#mainApp marquee, #mainApp [class*="marquee"], #pane-home > div').forEach((el) => {
      if (el.id === 'szHomeQuotaLuxuryCard' || el.id === 'luxHomeSparkGrid' || el.id === 'luxExtraPairsStreamList') return;
      const txt = (el.textContent || '').trim();
      if (/Trial\s+aktif\s+7\s+hari/i.test(txt) && isLife) {
        el.textContent = lang === 'id'
          ? 'LIFETIME ACCESS ∞ • Akses Tanpa Batas Seluruh Fitur Aktif'
          : 'LIFETIME ACCESS ∞ • Unlimited Access to All Features';
        el.style.color = '#fbbf24';
      }
    });

    // 2. Sembunyikan kartu "Registrasi & Upgrade Paket / TRIAL • HARI 1" bawaan agar tidak bentrok dengan kartu Luxury Home
    const wrap = document.getElementById('homeAccessBannerWrap');
    if (wrap) {
      Array.from(wrap.children).forEach((child) => {
        if (child.id !== 'szHomeQuotaLuxuryCard') {
          child.style.display = 'none';
        }
      });
    }
  }

  function mountHomeQuotaCard() {
    // Hapus card lama jika sempat menempel di tab Signal / Vision
    document.getElementById('szTabSignalQuotaCard')?.remove();
    document.getElementById('szTabVisionQuotaCard')?.remove();

    const paneHome = document.getElementById('pane-home');
    if (!paneHome) return;

    let wrap = document.getElementById('homeAccessBannerWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'homeAccessBannerWrap';
      paneHome.prepend(wrap);
    }

    if (!document.getElementById('szHomeQuotaLuxuryCard')) {
      const card = document.createElement('div');
      card.id = 'szHomeQuotaLuxuryCard';
      card.className = 'lux-card p-3 space-y-2.5 border border-sky-500/25';
      card.innerHTML = `
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-panelborder/80 pb-2">
          <div class="flex items-center gap-2 min-w-0">
            <span id="szHomePlanBadge" class="text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/35 tracking-wider">
              LIFETIME ∞
            </span>
            <span id="szHomeEmailLabel" class="text-[9px] font-mono text-gray-400 truncate max-w-[150px]"></span>
          </div>
          <span id="szHomeCountdown" class="lux-cd-badge text-[9px]">
            <i class="fa-solid fa-infinity"></i> LIFETIME
          </span>
        </div>

        <div class="grid grid-cols-3 gap-2">
          <!-- 1. SignalZ Quota (-/-) -->
          <div onclick="window.luxSwitchTab && window.luxSwitchTab('signal')" class="bg-darkbg border border-panelborder hover:border-sky-500/40 rounded-xl px-2.5 py-2 flex items-center justify-between cursor-pointer transition">
            <div class="min-w-0">
              <p id="szHomeSigVal" class="text-xs font-black font-mono text-sky-400 leading-none">2/2</p>
              <p class="text-[8.5px] font-mono text-gray-400 mt-1 truncate">SignalZ</p>
            </div>
            <span class="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 text-[10px] shrink-0">
              <i class="fa-solid fa-bolt"></i>
            </span>
          </div>

          <!-- 2. Vision Quota (-/-) -->
          <div onclick="window.luxSwitchTab && window.luxSwitchTab('vision')" class="bg-darkbg border border-panelborder hover:border-emerald-500/40 rounded-xl px-2.5 py-2 flex items-center justify-between cursor-pointer transition">
            <div class="min-w-0">
              <p id="szHomeVisVal" class="text-xs font-black font-mono text-emerald-400 leading-none">2/2</p>
              <p class="text-[8.5px] font-mono text-gray-400 mt-1 truncate">Vision</p>
            </div>
            <span class="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-[10px] shrink-0">
              <i class="fa-solid fa-eye"></i>
            </span>
          </div>

          <!-- 3. Bot Quota (-/-) -->
          <div onclick="window.luxSwitchTab && window.luxSwitchTab('bot')" class="bg-darkbg border border-panelborder hover:border-purple-500/40 rounded-xl px-2.5 py-2 flex items-center justify-between cursor-pointer transition">
            <div class="min-w-0">
              <p id="szHomeBotVal" class="text-xs font-black font-mono text-purple-400 leading-none">2/2</p>
              <p class="text-[8.5px] font-mono text-gray-400 mt-1 truncate">Bot</p>
            </div>
            <span class="w-6 h-6 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 text-[10px] shrink-0">
              <i class="fa-solid fa-robot"></i>
            </span>
          </div>
        </div>

        <p id="szHomeQuotaFooter" class="text-[8px] font-mono text-gray-400 flex items-center gap-1.5">
          <i class="fa-solid fa-shield-halved text-sky-400"></i>
          <span>Reset harian pukul 00:00 WIB • Kuota SignalZ dipotong hanya saat entry trigger</span>
        </p>
      `;
      wrap.prepend(card);
    }
  }

  function refreshHomeQuotaUI() {
    const user = getCurrentUser();
    const lang = getLang();
    const isLife = user.plan === 'LIFETIME';

    sanitizeStaleTrialBanners(user);

    const planBadge = document.getElementById('szHomePlanBadge');
    const emailEl = document.getElementById('szHomeEmailLabel');
    const sigVal = document.getElementById('szHomeSigVal');
    const visVal = document.getElementById('szHomeVisVal');
    const botVal = document.getElementById('szHomeBotVal');
    const footerEl = document.getElementById('szHomeQuotaFooter');
    const cdEl = document.getElementById('szHomeCountdown');

    if (emailEl) emailEl.textContent = user.email || '';

    if (planBadge) {
      if (isLife) {
        planBadge.textContent = 'LIFETIME ∞';
        planBadge.className = 'text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-amber-500/15 text-amber-400 border border-amber-500/35 tracking-wider';
      } else {
        planBadge.textContent = `${user.plan} ACCESS`;
        planBadge.className = 'text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 border border-sky-500/35 tracking-wider';
      }
    }

    if (sigVal) {
      sigVal.textContent = isLife ? '∞/∞' : `${user.sigRemaining}/${user.sigMax}`;
      sigVal.className = `text-xs font-black font-mono leading-none ${(isLife || user.sigRemaining > 0) ? 'text-sky-400' : 'text-red-400'}`;
    }
    if (visVal) {
      visVal.textContent = isLife ? '∞/∞' : `${user.visRemaining}/${user.visMax}`;
      visVal.className = `text-xs font-black font-mono leading-none ${(isLife || user.visRemaining > 0) ? 'text-emerald-400' : 'text-red-400'}`;
    }
    if (botVal) {
      botVal.textContent = isLife ? '∞/∞' : `${user.botRemaining}/${user.botMax}`;
      botVal.className = `text-xs font-black font-mono leading-none ${(isLife || user.botRemaining > 0) ? 'text-purple-400' : 'text-red-400'}`;
    }

    if (footerEl) {
      const msg = isLife
        ? (lang === 'id' ? 'LIFETIME ACCESS ∞ • Akses Tanpa Batas Seluruh Fitur Aktif' : 'LIFETIME ACCESS ∞ • Unlimited Access to All Features')
        : (lang === 'id' ? 'Reset harian pukul 00:00 WIB • Kuota SignalZ dipotong hanya saat entry trigger' : 'Daily reset at 00:00 WIB • SignalZ quota deducts only on entry trigger');
      footerEl.innerHTML = `<i class="fa-solid fa-shield-halved text-sky-400"></i><span>${msg}</span>`;
    }

    if (cdEl) {
      if (isLife) {
        cdEl.innerHTML = `<i class="fa-solid fa-infinity"></i> UNLIMITED`;
        cdEl.style.color = '#fbbf24';
        cdEl.style.borderColor = 'rgba(251, 191, 36, 0.35)';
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
  // 4. ICON KETERANGAN (!) DI TAB SIGNAL Z, VISION Z, & BOT
  // =========================================================================
  function mountTabInfoIcons() {
    const lang = getLang();
    const infoMap = TAB_INFO_TEXT[lang] || TAB_INFO_TEXT.id;

    const tabs = [
      {
        key: 'signal',
        host: document.getElementById('sigLeftCol')?.firstElementChild || document.getElementById('pane-signal')?.firstElementChild,
        color: '#38bdf8'
      },
      {
        key: 'vision',
        host: document.getElementById('visionPanel') || document.getElementById('pane-vision')?.firstElementChild,
        color: '#34d399'
      },
      {
        key: 'bot',
        host: document.getElementById('botPanel') || document.getElementById('pane-bot')?.firstElementChild,
        color: '#c084fc'
      }
    ];

    tabs.forEach(({ key, host, color }) => {
      if (!host) return;
      if (getComputedStyle(host).position === 'static') {
        host.style.position = 'relative';
      }

      let btn = host.querySelector(`.sz-tab-info-btn[data-key="${key}"]`);
      let box = host.querySelector(`.sz-tab-info-box[data-key="${key}"]`);

      if (!btn) {
        btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.key = key;
        btn.className = 'sz-tab-info-btn';
        btn.style.cssText = [
          'position:absolute',
          'top:8px',
          'right:8px',
          'z-index:25',
          'width:20px',
          'height:20px',
          'border-radius:999px',
          `border:1px solid ${color}77`,
          'background:rgba(8,11,16,0.92)',
          `color:${color}`,
          'font-size:10px',
          'font-weight:900',
          'display:inline-flex',
          'align-items:center',
          'justify-content:center',
          'cursor:pointer'
        ].join(';');
        btn.textContent = '!';

        box = document.createElement('div');
        box.dataset.key = key;
        box.className = 'sz-tab-info-box hidden';
        box.style.cssText = [
          'margin-top:6px',
          'margin-bottom:8px',
          'padding:8px 10px',
          'border-radius:10px',
          `border:1px solid ${color}55`,
          'background:rgba(8,11,16,0.96)',
          'color:#e2e8f0',
          'font-size:10px',
          'line-height:1.45',
          'font-family:ui-monospace,monospace'
        ].join(';');

        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          box.classList.toggle('hidden');
        });

        host.appendChild(btn);
        host.prepend(box);
      }

      if (box) {
        box.textContent = infoMap[key];
      }
    });
  }

  // =========================================================================
  // 5. LOG SIGNAL AKTIF / BATAL DI TAB SIGNAL Z (GAYA HISTORY, BUKAN RUNNING)
  // =========================================================================
  function renderSignalZHistoryStyleLog() {
    const box = document.getElementById('signalRunningMarqueeBox');
    if (!box) return;

    const lang = getLang();
    const tracked = JSON.parse(localStorage.getItem('sz_tracked_trades') || '[]');
    const hist = readLiveAppHistory();

    const rows = [];

    // 1. Masukkan sinyal aktif, pending, atau batal dari tracker email aktif
    tracked.slice().reverse().forEach((tr) => {
      rows.push({
        pair: tr.pair || 'XAUUSD',
        side: tr.side || 'BUY',
        entry: tr.entry || '-',
        sl: tr.sl || '-',
        tp: tr.tp1 || '-',
        status: tr.status || 'PENDING',
        time: tr.createdAt
          ? new Date(tr.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
          : ''
      });
    });

    // 2. Lengkapi dengan riwayat selesai milik email aktif
    if (Array.isArray(hist)) {
      hist.slice(0, 8).forEach((h) => {
        const st = String(h.result || h.status || 'DONE').toUpperCase();
        rows.push({
          pair: h.symbol || h.pair || h.market || 'XAUUSD',
          side: (h.type || h.side || h.signal || 'BUY').toUpperCase(),
          entry: h.entry || h.zone || '-',
          sl: h.sl || '-',
          tp: h.tp1 || h.tp || '-',
          status: st,
          time: h.time || ''
        });
      });
    }

    const emptyMsg = lang === 'id'
      ? 'BELUM ADA SIGNAL AKTIF / BATAL UNTUK EMAIL INI'
      : 'NO ACTIVE / CANCELLED SIGNALS FOR THIS EMAIL';

    box.innerHTML = `
      <div class="flex items-center justify-between border-b border-panelborder/70 pb-1.5">
        <span class="text-[9px] font-extrabold text-sky-400 tracking-wider flex items-center gap-1.5">
          <i class="fa-solid fa-clock-rotate-left text-sky-400"></i>
          <span>SIGNAL Z • ACTIVE & CANCELLED LOG</span>
        </span>
        <span class="text-[8px] font-mono px-2 py-0.5 rounded bg-darkbg border border-panelborder text-gray-300">
          ${rows.length} LOG
        </span>
      </div>
      <div class="space-y-1.5 max-h-52 overflow-y-auto pt-1">
        ${
          rows.length === 0
            ? `<p class="text-[9.5px] font-mono text-gray-500 text-center py-3">${emptyMsg}</p>`
            : rows
                .map((r) => {
                  const isCancel = /CANCEL|BATAL/i.test(r.status);
                  const isWin = /TP|WIN|\+/i.test(r.status);
                  const isLose = /SL|LOSE/i.test(r.status);
                  const isPending = /PENDING|WAIT/i.test(r.status);

                  const badgeCls = isCancel
                    ? 'bg-gray-500/15 text-gray-400 border-gray-500/30'
                    : isWin
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : isLose
                        ? 'bg-red-500/15 text-red-400 border-red-500/30'
                        : isPending
                          ? 'bg-amber-500/15 text-amber-400 border-amber-500/30'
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
                      <span class="text-[8px] font-extrabold px-2 py-0.5 rounded border shrink-0 ${badgeCls}">
                        ${r.status}
                      </span>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    `;
  }

  // =========================================================================
  // 6. TERJEMAHAN BAHASA LENGKAP SELURUH TEXT (HEADER ID/EN + LOGIN PILL)
  // =========================================================================
  function translateWholePage(lang) {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || parent.closest('script, style, #szInnerLangPill')) continue;

      const raw = node.nodeValue || '';
      const trimmed = raw.trim();
      if (!trimmed || trimmed.length < 2) continue;

      if (!node.__szOrigStr) {
        node.__szOrigStr = raw;
      }

      if (lang === 'id') {
        node.nodeValue = node.__szOrigStr;
      } else {
        const origTrim = node.__szOrigStr.trim();
        let translated = origTrim;
        for (const [idTxt, enTxt] of FULL_I18N_MAP) {
          if (origTrim.toUpperCase() === idTxt.toUpperCase()) {
            translated = enTxt;
            break;
          }
        }
        if (translated !== origTrim) {
          node.nodeValue = node.__szOrigStr.replace(origTrim, translated);
        }
      }
    }

    document.querySelectorAll('input').forEach((inp) => {
      if (!inp.dataset.szOrigPh && inp.placeholder) {
        inp.dataset.szOrigPh = inp.placeholder;
      }
      const origPh = inp.dataset.szOrigPh || '';
      if (!origPh) return;

      if (lang === 'id') {
        inp.placeholder = origPh;
      } else {
        let outPh = origPh;
        for (const [idPh, enPh] of PLACEHOLDER_MAP) {
          if (origPh.toLowerCase() === idPh.toLowerCase()) {
            outPh = enPh;
            break;
          }
        }
        inp.placeholder = outPh;
      }
    });

    // Update label tombol bahasa di header utama (ID 🌐 <-> EN 🌐)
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

  function findHeaderLangButton() {
    const header = document.querySelector('#mainApp header');
    if (!header) return null;
    return Array.from(header.querySelectorAll('button')).find((b) =>
      /\b(ID|EN)\b/i.test((b.textContent || '').trim())
    );
  }

  function hookHeaderLangButton() {
    const btn = findHeaderLangButton();
    if (btn && !btn.dataset.szHeaderLangHooked) {
      btn.dataset.szHeaderLangHooked = '1';
      btn.addEventListener(
        'click',
        () => {
          const nextLang = getLang() === 'id' ? 'en' : 'id';
          setTimeout(() => setLanguage(nextLang), 30);
        },
        false
      );
    }
  }

  function enhanceLoginCardPill() {
    const loginOverlay = document.getElementById('loginView') ||
                         document.getElementById('loginScreen') ||
                         document.getElementById('authScreen');
    if (!loginOverlay) return;

    const card = Array.from(loginOverlay.querySelectorAll('div')).find((box) => {
      if (box === loginOverlay) return false;
      const rect = box.getBoundingClientRect();
      return /Welcome,\s*Alu\s*Signal\s*Z/i.test(box.textContent || '') &&
             !!box.querySelector('input') &&
             rect.width > 240 &&
             rect.width < window.innerWidth * 0.96;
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

  function setLanguage(lang) {
    localStorage.setItem('signalz_lang', lang);
    setCookie('sz_lang', lang);
    enhanceLoginCardPill();
    mountTabInfoIcons();
    refreshHomeQuotaUI();
    renderSignalZHistoryStyleLog();
    translateWholePage(lang);
    if (typeof window.setLang === 'function') {
      try { window.setLang(lang); } catch (e) {}
    }
  }

  // =========================================================================
  // 7. POTONG KUOTA TRIGGER-ONLY + VISION + BOT + AUTO-SYNC BROWSER RESUME
  // =========================================================================
  function getTrackedTrades() {
    return JSON.parse(localStorage.getItem('sz_tracked_trades') || '[]');
  }

  function saveTrackedTrades(list) {
    localStorage.setItem('sz_tracked_trades', JSON.stringify(list.slice(-40)));
    const user = getCurrentUser();
    if (user && user.email) switchHistoryForEmail(user.email);
  }

  function parsePriceNum(txt) {
    const n = parseFloat(String(txt || '').replace(/[^0-9.-]/g, ''));
    return Number.isFinite(n) ? n : null;
  }

  function captureActiveCardSignal() {
    const activeCard = document.getElementById('activeCard');
    if (!activeCard || activeCard.classList.contains('hidden')) return;

    const pair = (document.getElementById('cardMarket')?.textContent || document.getElementById('marketSelect')?.value || 'XAUUSD').trim();
    const sideRaw = (document.getElementById('sigBadge')?.textContent || 'BUY').toUpperCase();
    const side = sideRaw.includes('SELL') ? 'SELL' : 'BUY';
    const zoneTxt = (document.getElementById('cardZone')?.textContent || '').split('-')[0].trim();
    const entry = parsePriceNum(zoneTxt);
    const sl = parsePriceNum(document.getElementById('lv-sl')?.textContent);
    const tp1 = parsePriceNum(document.getElementById('lv-tp1')?.textContent);
    const statusTxt = (document.getElementById('tradeStatus')?.textContent || '').toUpperCase();

    if (!entry || !sl) return;

    const trades = getTrackedTrades();
    const sigKey = `${pair}_${side}_${entry}_${sl}`;
    let existing = trades.find((t) => t.key === sigKey && !t.closed);

    const isWaiting = /WAIT|STANDBY|PENDING|MENUNGGU|SCAN/i.test(statusTxt);
    const isCancelled = /CANCEL|BATAL|INVALID|EXPIRED/i.test(statusTxt);
    const isHitTP = /TP|WIN|PROFIT/i.test(statusTxt);
    const isHitSL = /SL|LOSE|LOSS/i.test(statusTxt);
    const isTriggered = !isWaiting && !isCancelled && !isHitTP && !isHitSL &&
      (/ACTIVE|RUNNING|TRIGGER|ENTRY|LIVE|OPEN/i.test(statusTxt) || statusTxt.length > 0);

    if (!existing) {
      existing = {
        key: sigKey,
        pair,
        side,
        entry,
        sl,
        tp1,
        status: isTriggered ? 'ACTIVE' : 'PENDING',
        quotaDeducted: false,
        closed: false,
        createdAt: Date.now(),
        lastCheckedAt: Date.now()
      };
      trades.push(existing);
    }

    if (isCancelled && existing.status === 'PENDING') {
      existing.status = 'CANCELLED';
      existing.closed = true;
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

    if (isHitTP || isHitSL) {
      existing.status = isHitTP ? 'TP HIT' : 'SL HIT';
      existing.closed = true;
    }

    existing.lastCheckedAt = Date.now();
    saveTrackedTrades(trades);
    renderSignalZHistoryStyleLog();
  }

  function syncMissedTradesOnBrowserResume() {
    const trades = getTrackedTrades();
    const openTrades = trades.filter((t) => !t.closed);
    if (!openTrades.length) return;

    let changed = false;

    openTrades.forEach((tr) => {
      let m1Candles = [];
      if (typeof candles !== 'undefined' && candles && candles[tr.pair] && Array.isArray(candles[tr.pair][1])) {
        m1Candles = candles[tr.pair][1];
      }

      const liveObj = (typeof prices !== 'undefined' && prices && prices[tr.pair]) ? prices[tr.pair] : null;
      const livePx = liveObj && Number.isFinite(Number(liveObj.price)) ? Number(liveObj.price) : null;

      const bars = m1Candles.filter((c) => {
        const ts = Number(c.time || c.ts || c.t || 0);
        return !ts || ts >= (tr.lastCheckedAt - 60000);
      });

      if (livePx !== null) {
        bars.push({ high: livePx, low: livePx, close: livePx });
      }

      for (const b of bars) {
        const high = Number(b.high ?? b.h ?? b.close ?? b.c);
        const low = Number(b.low ?? b.l ?? b.close ?? b.c);
        if (!Number.isFinite(high) || !Number.isFinite(low)) continue;

        if (tr.status === 'PENDING') {
          const invalidBeforeEntry =
            (tr.side === 'BUY' && low <= tr.sl) ||
            (tr.side === 'SELL' && high >= tr.sl);

          if (invalidBeforeEntry) {
            tr.status = 'CANCELLED';
            tr.closed = true;
            changed = true;
            break;
          }

          if (low <= tr.entry && high >= tr.entry) {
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
          if (tr.side === 'BUY') {
            if (low <= tr.sl) {
              tr.status = 'SL HIT';
              tr.closed = true;
              changed = true;
              break;
            }
            if (tr.tp1 && high >= tr.tp1) {
              tr.status = 'TP HIT';
              tr.closed = true;
              changed = true;
              break;
            }
          } else {
            if (high >= tr.sl) {
              tr.status = 'SL HIT';
              tr.closed = true;
              changed = true;
              break;
            }
            if (tr.tp1 && low <= tr.tp1) {
              tr.status = 'TP HIT';
              tr.closed = true;
              changed = true;
              break;
            }
          }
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

  function hookActionButtons() {
    const signalBtn = document.getElementById('signalBtn');
    if (signalBtn && !signalBtn.dataset.szQuotaHooked) {
      signalBtn.dataset.szQuotaHooked = '1';
      signalBtn.addEventListener(
        'click',
        function (e) {
          const user = getCurrentUser();
          if (user.plan === 'LIFETIME') return;

          const curInfo = TAB_INFO_TEXT[getLang()] || TAB_INFO_TEXT.id;
          const marketVal = (document.getElementById('marketSelect')?.value || '').toUpperCase();

          if (Date.now() >= user.expiresAt) {
            e.preventDefault();
            e.stopImmediatePropagation();
            alert(curInfo.expired);
            return;
          }

          if (marketVal === 'VISION') {
            if (user.visRemaining <= 0) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(curInfo.visEmpty);
              return;
            }
            user.visRemaining -= 1;
            saveUser(user);
            refreshHomeQuotaUI();
          } else if (user.sigRemaining <= 0) {
            e.preventDefault();
            e.stopImmediatePropagation();
            alert(curInfo.sigEmpty);
          }
        },
        true
      );
    }

    const botPanel = document.getElementById('botPanel');
    if (botPanel) {
      botPanel.querySelectorAll('button').forEach((btn) => {
        if (btn.dataset.szBotHooked || btn.classList.contains('sz-tab-info-btn')) return;
        const txt = (btn.textContent || '').toUpperCase();
        if (/START|MULAI|AKTIFKAN|JALANKAN|RUN/i.test(txt)) {
          btn.dataset.szBotHooked = '1';
          btn.addEventListener(
            'click',
            function (e) {
              const user = getCurrentUser();
              if (user.plan === 'LIFETIME') return;

              const curInfo = TAB_INFO_TEXT[getLang()] || TAB_INFO_TEXT.id;
              if (Date.now() >= user.expiresAt) {
                e.preventDefault();
                e.stopImmediatePropagation();
                alert(curInfo.expired);
                return;
              }
              if (user.botRemaining <= 0) {
                e.preventDefault();
                e.stopImmediatePropagation();
                alert(curInfo.botEmpty);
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

    const tradeStatusEl = document.getElementById('tradeStatus');
    if (tradeStatusEl && !tradeStatusEl.dataset.szObserved) {
      tradeStatusEl.dataset.szObserved = '1';
      const obs = new MutationObserver(() => captureActiveCardSignal());
      obs.observe(tradeStatusEl, { childList: true, subtree: true, characterData: true, attributes: true });
    }
  }

  function boot() {
    const user = getCurrentUser();
    if (user && user.email) switchHistoryForEmail(user.email);

    enhanceLoginCardPill();
    hookHeaderLangButton();
    mountHomeQuotaCard();
    mountTabInfoIcons();
    refreshHomeQuotaUI();
    renderSignalZHistoryStyleLog();
    hookActionButtons();
    syncMissedTradesOnBrowserResume();
    translateWholePage(getLang());

    setInterval(() => {
      const u = getCurrentUser();
      if (u && u.email) switchHistoryForEmail(u.email);
      enhanceLoginCardPill();
      hookHeaderLangButton();
      mountHomeQuotaCard();
      mountTabInfoIcons();
      refreshHomeQuotaUI();
      hookActionButtons();
      captureActiveCardSignal();
      translateWholePage(getLang());
    }, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      refreshHomeQuotaUI();
      setTimeout(syncMissedTradesOnBrowserResume, 1200);
    }
  });

  window.addEventListener('pageshow', () => {
    refreshHomeQuotaUI();
    setTimeout(syncMissedTradesOnBrowserResume, 1200);
  });
})();
