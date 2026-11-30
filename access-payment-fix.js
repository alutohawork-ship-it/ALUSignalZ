// access-payment-fix.js — Outer Registration/Login Integration, Admin Payment/QRIS/Currency Settings, & Active Session (WIB)
(function () {
  if (window.__SZ_ACCESS_CORE_INIT__) return;
  window.__SZ_ACCESS_CORE_INIT__ = true;

  const DAY_MS = 24 * 60 * 60 * 1000;
  const DEFAULT_ADMIN_CFG = {
    waNumber: '', // Diatur langsung oleh Admin di Dashboard Pendaftaran Klien
    qrisDataUrl: '',
    bankInfo: '',
    ewalletInfo: '',
    cryptoWallet: '',
    usdRate: 16200,
    prices: {
      TRIAL: 0,
      WEEKLY: 49000,
      MONTHLY: 149000,
      LIFETIME: 399000
    }
  };

  const ADMIN_CODES = {
    'ALU2026': 'LIFETIME',
    'ALULIFETIME': 'LIFETIME',
    'SIGNALZVIP': 'LIFETIME',
    'ALUMONTHLY': 'MONTHLY',
    'ALUWEEKLY': 'WEEKLY'
  };

  const PLAN_QUOTAS = {
    TRIAL:    { days: 7,     sigMax: 2,      visMax: 2,      botMax: 2 },
    WEEKLY:   { days: 7,     sigMax: 15,     visMax: 15,     botMax: 15 },
    MONTHLY:  { days: 30,    sigMax: 30,     visMax: 30,     botMax: 30 },
    LIFETIME: { days: 36500, sigMax: 999999, visMax: 999999, botMax: 999999 }
  };

  const DICT_ID_TO_EN = [
    ['Registrasi & Akses Member', 'Member Registration & Access'],
    ['Daftar gratis (Free Trial) atau pilih paket akses penuh.', 'Register free (Free Trial) or choose a full access package.'],
    ['REGISTRASI', 'REGISTER'],
    ['MASUK', 'LOGIN'],
    ['NAMA / USERNAME', 'NAME / USERNAME'],
    ['EMAIL AKTIF', 'ACTIVE EMAIL'],
    ['PILIH AKSES PAKET', 'SELECT ACCESS PLAN'],
    ['DAFTAR & LANJUTKAN', 'REGISTER & CONTINUE'],
    ['MASUK SISTEM', 'SIGN IN'],
    ['Aktivasi & Pembayaran', 'Activation & Payment'],
    ['KONFIRMASI KE WA ADMIN', 'CONFIRM TO ADMIN WA'],
    ['SESI PASAR & SESSION AKTIF', 'MARKET SESSIONS & ACTIVE SESSION'],
    ['AKTIF', 'ACTIVE'],
    ['TUTUP', 'CLOSED'],
    ['1. PILIH PAIR', '1. SELECT PAIR'],
    ['GAYA TRADING / STRATEGI', 'TRADING STYLE / STRATEGY'],
    ['BIAS MULTI-TIMEFRAME', 'MULTI-TIMEFRAME BIAS'],
    ['Analisa Signal', 'Analyze Signal'],
    ['UPLOAD CHART VISION (MAKS. 3 CHART)', 'UPLOAD VISION CHARTS (MAX 3 CHARTS)'],
    ['PILIH GAYA TRADING & REKOMENDASI TIMEFRAME', 'SELECT TRADING STYLE & TIMEFRAME RECOMMENDATION'],
    ['Rekomendasi Kombinasi Timeframe:', 'Recommended Timeframe Combinations:'],
    ['Pilih atau upload hingga 3 gambar chart', 'Select or upload up to 3 chart images']
  ];

  const PLACEHOLDER_ID_TO_EN = [
    ['Masukkan nama Anda...', 'Enter your name...'],
    ['nama@email.com', 'name@email.com'],
    ['Masukkan email terdaftar atau kode admin...', 'Enter registered email or admin code...'],
    ['Masukkan kode aktivasi dari admin...', 'Enter activation code from admin...']
  ];

  // =========================================================================
  // 1. ADMIN PAYMENT, QRIS & CURRENCY SETTINGS STORAGE
  // =========================================================================
  function getAdminPaymentConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem('sz_admin_payment_cfg') || 'null');
      if (saved && typeof saved === 'object') {
        return {
          waNumber: String(saved.waNumber || '').replace(/[^0-9]/g, ''),
          qrisDataUrl: saved.qrisDataUrl || '',
          bankInfo: saved.bankInfo || '',
          ewalletInfo: saved.ewalletInfo || '',
          cryptoWallet: saved.cryptoWallet || '',
          usdRate: Number(saved.usdRate) > 1000 ? Number(saved.usdRate) : DEFAULT_ADMIN_CFG.usdRate,
          prices: Object.assign({}, DEFAULT_ADMIN_CFG.prices, saved.prices || {})
        };
      }
    } catch (e) {}
    return JSON.parse(JSON.stringify(DEFAULT_ADMIN_CFG));
  }

  function saveAdminPaymentConfig(cfg) {
    localStorage.setItem('sz_admin_payment_cfg', JSON.stringify(cfg));
    refreshPaymentModalUI();
    refreshOuterPlanSelectOptions();
  }

  function formatPriceWithCurrency(idrAmount, currency = 'IDR') {
    const cfg = getAdminPaymentConfig();
    const idr = Math.max(0, Number(idrAmount) || 0);
    if (idr === 0) return currency === 'USD' ? '$0 (FREE)' : 'Rp 0 (GRATIS)';
    if (currency === 'USD') {
      const usd = (idr / (cfg.usdRate || 16200)).toFixed(2);
      return `$${usd} USD`;
    }
    return `Rp ${idr.toLocaleString('id-ID')}`;
  }

  function formatDualPrice(idrAmount) {
    const cfg = getAdminPaymentConfig();
    const idr = Math.max(0, Number(idrAmount) || 0);
    if (idr === 0) return 'Rp 0 / $0';
    const usd = (idr / (cfg.usdRate || 16200)).toFixed(2);
    return `Rp ${idr.toLocaleString('id-ID')} (~$${usd} USD)`;
  }

  // =========================================================================
  // 2. HELPERS COOKIE, BAHASA & HARGA PASAR
  // =========================================================================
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
  // 3. USER REGISTRY & SINKRONISASI KE DASHBOARD ADMIN
  // =========================================================================
  function getUsersRegistry() {
    return JSON.parse(localStorage.getItem('sz_users_registry') || '{}');
  }

  function syncUserToNativeAdminClientList(user) {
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

    // Masukkan otomatis ke daftar klien di Dashboard Pendaftaran Klien Admin
    ['alu_users', 'registeredClients', 'alu_clients'].forEach((storageKey) => {
      try {
        const raw = JSON.parse(localStorage.getItem(storageKey) || 'null');
        if (Array.isArray(raw)) {
          const idx = raw.findIndex((u) => u && String(u.email || '').toLowerCase() === user.email);
          if (idx >= 0) raw[idx] = Object.assign({}, raw[idx], patched);
          else raw.push(patched);
          localStorage.setItem(storageKey, JSON.stringify(raw));
        } else if (raw && typeof raw === 'object') {
          raw[user.email] = Object.assign({}, raw[user.email] || {}, patched);
          localStorage.setItem(storageKey, JSON.stringify(raw));
        }
      } catch (e) {}
    });
  }

  function saveUser(user, registry = getUsersRegistry()) {
    user.isRegistered = true;
    localStorage.setItem('sz_active_user', JSON.stringify(user));
    if (user.email) {
      registry[user.email.trim().toLowerCase()] = user;
      localStorage.setItem('sz_users_registry', JSON.stringify(registry));
    }
    syncUserToNativeAdminClientList(user);
    setCookie('sz_sig_quota', user.sigRemaining);
    setCookie('sz_vis_quota', user.visRemaining);
    setCookie('sz_bot_quota', user.botRemaining);
    setCookie('sz_expires', user.expiresAt);
    setCookie('sz_plan', user.plan);
  }

  function detectNativeSessionUser() {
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
            const pStr = String(obj.plan || obj.tier || obj.package || obj.type || obj.status || '').toUpperCase();
            if (obj.isLifetime || obj.lifetime || pStr.includes('LIFE') || pStr.includes('ADMIN')) plan = 'LIFETIME';
            else if (pStr.includes('MONTH')) plan = 'MONTHLY';
            else if (pStr.includes('WEEK')) plan = 'WEEKLY';
            else if (pStr.includes('TRIAL')) plan = 'TRIAL';
          }
        }
      } catch (e) {}
    }
    return { email, plan, name };
  }

  function getCurrentUser() {
    const registry = getUsersRegistry();
    const detected = detectNativeSessionUser();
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
        const spec = PLAN_QUOTAS[initPlan] || PLAN_QUOTAS.TRIAL;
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

    if (!user) return null;

    if (cookieTopup && user.lastTopupTs !== cookieTopup) {
      user.lastTopupTs = cookieTopup;
      if (cookiePlan && PLAN_QUOTAS[cookiePlan]) user.plan = cookiePlan;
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
      const spec = PLAN_QUOTAS[(user.plan || 'TRIAL').toUpperCase()] || PLAN_QUOTAS.TRIAL;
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

  function applyPlanToCurrentUser(planKey, customEmail, customName) {
    const cleanPlan = PLAN_QUOTAS[planKey] ? planKey : 'TRIAL';
    const spec = PLAN_QUOTAS[cleanPlan];
    const registry = getUsersRegistry();
    const cur = getCurrentUser();
    const email = (customEmail || cur?.email || 'trader@signalz.app').trim().toLowerCase();
    const name = (customName || cur?.name || email.split('@')[0]).trim();

    const updated = {
      email,
      name,
      plan: cleanPlan,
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

    saveUser(updated, registry);
    switchHistoryForEmail(email);
    refreshHomeQuotaUI();
    return updated;
  }

  // =========================================================================
  // 4. REGISTRASI DI BAGIAN LUAR (TERINTEGRASI DENGAN LOGIN SCREEN BAWAAN)
  // =========================================================================
  function isAdminDashboardVisible() {
    const txt = (document.body.textContent || '');
    return /Dashboard\s*Pendaftaran\s*Klien/i.test(txt) && /Akses\s*Khusus\s*Admin/i.test(txt);
  }

  function refreshOuterPlanSelectOptions() {
    const sel = document.getElementById('szRegPlan');
    if (!sel) return;
    const cfg = getAdminPaymentConfig();
    const lang = getLang();

    const opts = [
      {
        val: 'TRIAL',
        label: lang === 'en'
          ? `Free Trial Access (7 Days • 2/day - Free Instant)`
          : `Free Trial Access (7 Hari • 2/hari - Gratis Langsung Aktif)`
      },
      {
        val: 'WEEKLY',
        label: lang === 'en'
          ? `Weekly Access (7 Days • 15/day - ${formatDualPrice(cfg.prices.WEEKLY)})`
          : `Weekly Access (7 Hari • 15/hari - ${formatDualPrice(cfg.prices.WEEKLY)})`
      },
      {
        val: 'MONTHLY',
        label: lang === 'en'
          ? `Monthly Access (30 Days • 30/day - ${formatDualPrice(cfg.prices.MONTHLY)})`
          : `Monthly Access (30 Hari • 30/hari - ${formatDualPrice(cfg.prices.MONTHLY)})`
      },
      {
        val: 'LIFETIME',
        label: lang === 'en'
          ? `Lifetime Access ∞ (Forever • Unlimited - ${formatDualPrice(cfg.prices.LIFETIME)})`
          : `Lifetime Access ∞ (Selamanya • Unlimited - ${formatDualPrice(cfg.prices.LIFETIME)})`
      }
    ];

    const curVal = sel.value || 'TRIAL';
    sel.innerHTML = opts.map((o) => `<option value="${o.val}">${o.label}</option>`).join('');
    sel.value = curVal;
  }

  function mountOuterRegistrationGate() {
    // Jika Admin sedang membuka Dashboard Pendaftaran Klien, jangan tutup dengan gate registrasi
    if (isAdminDashboardVisible()) {
      const gate = document.getElementById('szOuterAuthGate');
      if (gate) gate.classList.add('hidden');
      return;
    }

    const user = getCurrentUser();
    const nativeLogin = document.getElementById('loginView') || document.getElementById('loginScreen') || document.getElementById('authScreen');

    // Jika sudah terdaftar, pastikan layar luar tertutup
    if (user && user.isRegistered) {
      const gate = document.getElementById('szOuterAuthGate');
      if (gate) gate.classList.add('hidden');
      if (nativeLogin) nativeLogin.classList.add('hidden');
      return;
    }

    // Jika sudah ada gate, cukup tampilkan
    let gate = document.getElementById('szOuterAuthGate');
    if (gate) {
      gate.classList.remove('hidden');
      return;
    }

    // Temukan kartu login luar bawaan jika ada, atau buat layar luar penuh sebelum masuk aplikasi
    gate = document.createElement('div');
    gate.id = 'szOuterAuthGate';
    gate.className = 'fixed inset-0 z-[9990] flex items-center justify-center p-4 overflow-y-auto';
    gate.style.background = '#05070a';

    gate.innerHTML = `
      <div class="w-full max-w-md rounded-2xl border border-sky-500/30 bg-[#0b0f17] p-5 shadow-2xl relative space-y-4 my-auto">
        <div id="szInnerLangPill" style="position:absolute;top:14px;right:14px;z-index:25;display:inline-flex;align-items:center;background:rgba(5,7,10,0.9);border:1px solid rgba(56,189,248,0.4);border-radius:999px;padding:2px;gap:2px;">
          <button type="button" data-sz-lang="id" style="font-size:9px;font-weight:800;padding:2px 7px;border-radius:999px;border:none;cursor:pointer;">ID</button>
          <button type="button" data-sz-lang="en" style="font-size:9px;font-weight:800;padding:2px 7px;border-radius:999px;border:none;cursor:pointer;">EN</button>
        </div>

        <div class="space-y-1 pr-16">
          <div class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-500/30 text-sky-400 text-[9px] font-mono font-extrabold">
            <i class="fa-solid fa-bolt"></i>
            <span>ALU SIGNAL Z • TERMINAL</span>
          </div>
          <h2 class="text-lg font-black text-white tracking-wide" data-sz-id="Registrasi & Akses Member" data-sz-en="Member Registration & Access">Registrasi & Akses Member</h2>
          <p class="text-[10.5px] font-mono text-gray-400" data-sz-id="Daftar gratis (Free Trial) atau pilih paket akses penuh." data-sz-en="Register free (Free Trial) or choose a full access package.">Daftar gratis (Free Trial) atau pilih paket akses penuh.</p>
        </div>

        <div class="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-darkbg border border-panelborder">
          <button type="button" id="szTabRegBtn" class="py-2 rounded-lg text-[10px] font-mono font-extrabold bg-sky-500 text-black transition" data-sz-id="REGISTRASI" data-sz-en="REGISTER">REGISTRASI</button>
          <button type="button" id="szTabLoginBtn" class="py-2 rounded-lg text-[10px] font-mono font-extrabold text-gray-400 hover:text-white transition" data-sz-id="MASUK" data-sz-en="LOGIN">MASUK</button>
        </div>

        <div id="szAuthAlert" class="hidden rounded-lg px-3 py-2 text-[10px] font-mono border"></div>

        <!-- FORM REGISTRASI LUAR -->
        <form id="szRegisterForm" class="space-y-3">
          <div>
            <label class="block text-[9px] font-mono font-bold text-gray-400 mb-1" data-sz-id="NAMA / USERNAME" data-sz-en="NAME / USERNAME">NAMA / USERNAME</label>
            <input type="text" id="szRegName" required placeholder="Masukkan nama Anda..." class="w-full px-3 py-2.5 rounded-xl bg-darkbg border border-panelborder focus:border-sky-400 text-xs text-white font-mono outline-none">
          </div>

          <div>
            <label class="block text-[9px] font-mono font-bold text-gray-400 mb-1" data-sz-id="EMAIL AKTIF" data-sz-en="ACTIVE EMAIL">EMAIL AKTIF</label>
            <input type="email" id="szRegEmail" required placeholder="nama@email.com" class="w-full px-3 py-2.5 rounded-xl bg-darkbg border border-panelborder focus:border-sky-400 text-xs text-white font-mono outline-none">
          </div>

          <div>
            <label class="block text-[9px] font-mono font-bold text-gray-400 mb-1" data-sz-id="PILIH AKSES PAKET" data-sz-en="SELECT ACCESS PLAN">PILIH AKSES PAKET</label>
            <select id="szRegPlan" class="w-full px-3 py-2.5 rounded-xl bg-darkbg border border-panelborder focus:border-sky-400 text-xs text-white font-mono outline-none"></select>
          </div>

          <button type="submit" class="w-full py-3 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-mono font-extrabold text-xs tracking-wider shadow-lg transition" data-sz-id="DAFTAR & LANJUTKAN" data-sz-en="REGISTER & CONTINUE">
            DAFTAR & LANJUTKAN
          </button>
        </form>

        <!-- FORM LOGIN LUAR -->
        <form id="szLoginForm" class="hidden space-y-3">
          <div>
            <label class="block text-[9px] font-mono font-bold text-gray-400 mb-1" data-sz-id="EMAIL TERDAFTAR / KODE ADMIN" data-sz-en="REGISTERED EMAIL / ADMIN CODE">EMAIL TERDAFTAR / KODE ADMIN</label>
            <input type="text" id="szLoginInput" required placeholder="Masukkan email terdaftar atau kode admin..." class="w-full px-3 py-2.5 rounded-xl bg-darkbg border border-panelborder focus:border-sky-400 text-xs text-white font-mono outline-none">
          </div>

          <button type="submit" class="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-400 hover:to-teal-500 text-white font-mono font-extrabold text-xs tracking-wider shadow-lg transition" data-sz-id="MASUK SISTEM" data-sz-en="SIGN IN">
            MASUK SISTEM
          </button>

          <button type="button" id="szOpenNativeAdminLoginBtn" class="w-full py-2 rounded-xl bg-darkbg border border-amber-500/35 text-amber-400 hover:bg-amber-500/10 font-mono font-bold text-[10px] transition" data-sz-id="LOGIN DASHBOARD ADMIN" data-sz-en="ADMIN DASHBOARD LOGIN">
            LOGIN DASHBOARD ADMIN
          </button>
        </form>
      </div>
    `;

    document.body.appendChild(gate);
    refreshOuterPlanSelectOptions();

    gate.querySelector('#szInnerLangPill').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sz-lang]');
      if (b) setLanguage(b.dataset.szLang);
    });

    const regBtn = document.getElementById('szTabRegBtn');
    const logBtn = document.getElementById('szTabLoginBtn');
    const regForm = document.getElementById('szRegisterForm');
    const logForm = document.getElementById('szLoginForm');
    const alertBox = document.getElementById('szAuthAlert');

    function setAuthTab(tab) {
      alertBox.classList.add('hidden');
      if (tab === 'LOGIN') {
        logBtn.className = 'py-2 rounded-lg text-[10px] font-mono font-extrabold bg-emerald-500 text-black transition';
        regBtn.className = 'py-2 rounded-lg text-[10px] font-mono font-extrabold text-gray-400 hover:text-white transition';
        logForm.classList.remove('hidden');
        regForm.classList.add('hidden');
      } else {
        regBtn.className = 'py-2 rounded-lg text-[10px] font-mono font-extrabold bg-sky-500 text-black transition';
        logBtn.className = 'py-2 rounded-lg text-[10px] font-mono font-extrabold text-gray-400 hover:text-white transition';
        regForm.classList.remove('hidden');
        logForm.classList.add('hidden');
      }
    }

    regBtn.addEventListener('click', () => setAuthTab('REGISTER'));
    logBtn.addEventListener('click', () => setAuthTab('LOGIN'));
    gate._setAuthTab = setAuthTab;

    // Tombol Login Dashboard Admin: buka layar login bawaan agar admin bisa masuk ke Dashboard Pendaftaran Klien
    document.getElementById('szOpenNativeAdminLoginBtn').addEventListener('click', () => {
      gate.classList.add('hidden');
      if (nativeLogin) {
        nativeLogin.classList.remove('hidden');
        nativeLogin.style.display = '';
      }
    });

    // Submit Register Luar
    regForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const lang = getLang();
      const nameVal = (document.getElementById('szRegName').value || '').trim();
      const emailVal = (document.getElementById('szRegEmail').value || '').trim().toLowerCase();
      const chosenPlan = (document.getElementById('szRegPlan').value || 'TRIAL').toUpperCase();

      if (!emailVal || !emailVal.includes('@')) {
        alertBox.className = 'rounded-lg px-3 py-2 text-[10px] font-mono border border-red-500/40 bg-red-500/10 text-red-300';
        alertBox.textContent = lang === 'en' ? 'Please enter a valid active email.' : 'Masukkan alamat email aktif yang valid.';
        alertBox.classList.remove('hidden');
        return;
      }

      if (chosenPlan === 'TRIAL') {
        applyPlanToCurrentUser('TRIAL', emailVal, nameVal);
        gate.classList.add('hidden');
        if (nativeLogin) nativeLogin.classList.add('hidden');
      } else {
        applyPlanToCurrentUser('TRIAL', emailVal, nameVal);
        gate.classList.add('hidden');
        if (nativeLogin) nativeLogin.classList.add('hidden');
        openPaymentModal(chosenPlan);
      }
    });

    // Submit Login Luar
    logForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const lang = getLang();
      const rawVal = (document.getElementById('szLoginInput').value || '').trim();
      const upperVal = rawVal.toUpperCase();
      const lowerVal = rawVal.toLowerCase();

      if (ADMIN_CODES[upperVal]) {
        const plan = ADMIN_CODES[upperVal];
        const cur = getCurrentUser();
        applyPlanToCurrentUser(plan, cur?.email || 'vip@signalz.app', cur?.name || 'VIP Trader');
        gate.classList.add('hidden');
        if (nativeLogin) nativeLogin.classList.add('hidden');
        return;
      }

      const registry = getUsersRegistry();
      if (lowerVal.includes('@') && registry[lowerVal]) {
        saveUser(registry[lowerVal], registry);
        switchHistoryForEmail(lowerVal);
        refreshHomeQuotaUI();
        gate.classList.add('hidden');
        if (nativeLogin) nativeLogin.classList.add('hidden');
        return;
      }

      // Teruskan ke native login jika email terdaftar di database admin bawaan
      if (nativeLogin) {
        const nativeInp = nativeLogin.querySelector('input');
        const nativeBtn = Array.from(nativeLogin.querySelectorAll('button')).find((b) => /MASUK|LOGIN/i.test(b.textContent || ''));
        if (nativeInp && nativeBtn) {
          nativeInp.value = rawVal;
          nativeInp.dispatchEvent(new Event('input', { bubbles: true }));
          nativeBtn.click();
          setTimeout(() => {
            if (isAdminDashboardVisible()) {
              gate.classList.add('hidden');
            }
          }, 300);
          return;
        }
      }

      alertBox.className = 'rounded-lg px-3 py-2 text-[10px] font-mono border border-amber-500/40 bg-amber-500/10 text-amber-300';
      alertBox.textContent = lang === 'en'
        ? 'Email not registered yet. Please register on the REGISTER tab first.'
        : 'Email belum terdaftar. Silakan daftar terlebih dahulu di tab REGISTRASI.';
      alertBox.classList.remove('hidden');
    });

    updateLangPillsUI(getLang());
    applyFullTranslation(getLang());
  }

  function openRegistrationModal(defaultTab = 'REGISTER') {
    localStorage.removeItem('sz_active_user');
    ['alu_current_user', 'alu_user', 'alu_session', 'alu_auth', 'currentUser', 'signalz_user'].forEach((k) => {
      try { localStorage.removeItem(k); } catch (e) {}
    });
    mountOuterRegistrationGate();
    const gate = document.getElementById('szOuterAuthGate');
    if (gate) {
      gate.classList.remove('hidden');
      if (gate._setAuthTab) gate._setAuthTab(defaultTab);
    }
  }

  // =========================================================================
  // 5. PANEL PENGATURAN HARGA, QRIS, WALLET & KURS DI DASHBOARD ADMIN
  // =========================================================================
  function mountAdminPaymentSettingsPanel() {
    if (!isAdminDashboardVisible()) return;
    if (document.getElementById('szAdminPaymentSettingsCard')) return;

    // Cari container "Daftar Klien Terdaftar" di Dashboard Admin untuk menyisipkan panel pengaturan tepat di atasnya
    const targetAnchor = Array.from(document.querySelectorAll('div, section')).find((el) => {
      const txt = el.textContent || '';
      return /Daftar\s*Klien\s*Terdaftar/i.test(txt) && el.getBoundingClientRect().height > 80 && el.getBoundingClientRect().height < 900;
    });

    const cfg = getAdminPaymentConfig();
    const card = document.createElement('div');
    card.id = 'szAdminPaymentSettingsCard';
    card.className = 'rounded-2xl border border-amber-500/35 bg-[#0e131d] p-4 space-y-3 my-4 shadow-xl';
    card.innerHTML = `
      <div class="flex items-center justify-between border-b border-panelborder pb-2">
        <span class="text-xs font-extrabold text-amber-400 tracking-wide flex items-center gap-2">
          <i class="fa-solid fa-sliders"></i>
          <span>Pengaturan Harga, QRIS & Pembayaran</span>
        </span>
        <span class="text-[9px] font-mono px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">ADMIN CONFIG</span>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[10px] font-mono">
        <div>
          <label class="block text-gray-400 font-bold mb-1">NOMOR WHATSAPP ADMIN (628...)</label>
          <input type="tel" id="admWaNumberInp" value="${cfg.waNumber}" placeholder="Contoh: 6281234567890" class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-amber-400 text-white outline-none">
        </div>

        <div>
          <label class="block text-gray-400 font-bold mb-1">KURS KONVERSI (1 USD = Rp ...)</label>
          <input type="number" id="admUsdRateInp" value="${cfg.usdRate}" placeholder="16200" class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-amber-400 text-white outline-none">
        </div>
      </div>

      <div class="grid grid-cols-3 gap-2 text-[10px] font-mono">
        <div>
          <label class="block text-gray-400 font-bold mb-1">HARGA WEEKLY (Rp)</label>
          <input type="number" id="admPriceWeeklyInp" value="${cfg.prices.WEEKLY}" class="w-full px-2.5 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-sky-400 text-white outline-none">
          <p id="admConvWeekly" class="text-[8.5px] text-sky-400 mt-0.5">${formatDualPrice(cfg.prices.WEEKLY)}</p>
        </div>
        <div>
          <label class="block text-gray-400 font-bold mb-1">HARGA MONTHLY (Rp)</label>
          <input type="number" id="admPriceMonthlyInp" value="${cfg.prices.MONTHLY}" class="w-full px-2.5 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-amber-400 text-white outline-none">
          <p id="admConvMonthly" class="text-[8.5px] text-amber-400 mt-0.5">${formatDualPrice(cfg.prices.MONTHLY)}</p>
        </div>
        <div>
          <label class="block text-gray-400 font-bold mb-1">HARGA LIFETIME (Rp)</label>
          <input type="number" id="admPriceLifetimeInp" value="${cfg.prices.LIFETIME}" class="w-full px-2.5 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-emerald-400 text-white outline-none">
          <p id="admConvLifetime" class="text-[8.5px] text-emerald-400 mt-0.5">${formatDualPrice(cfg.prices.LIFETIME)}</p>
        </div>
      </div>

      <div class="border-t border-panelborder/70 pt-2.5 space-y-2 text-[10px] font-mono">
        <label class="block text-gray-300 font-bold">UPLOAD GAMBAR QRIS PEMBAYARAN (OPSIONAL)</label>
        <div class="flex items-center gap-2">
          <input type="file" id="admQrisFileInp" accept="image/*" class="hidden">
          <button type="button" id="admPickQrisBtn" class="px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-300 hover:bg-sky-500/25 font-bold">
            <i class="fa-solid fa-qrcode mr-1"></i> Upload QRIS
          </button>
          <button type="button" id="admClearQrisBtn" class="${cfg.qrisDataUrl ? '' : 'hidden'} px-2.5 py-2 rounded-xl bg-red-500/15 border border-red-500/35 text-red-300 font-bold">
            Hapus QRIS
          </button>
        </div>
        <div id="admQrisPreviewWrap" class="${cfg.qrisDataUrl ? '' : 'hidden'} pt-1">
          <img id="admQrisPreviewImg" src="${cfg.qrisDataUrl}" class="max-h-40 rounded-xl border border-panelborder bg-white p-1.5">
        </div>
      </div>

      <div class="border-t border-panelborder/70 pt-2.5 space-y-2 text-[10px] font-mono">
        <p class="text-gray-300 font-bold">METODE TRANSFER / REKENING / E-WALLET / CRYPTO (OPSIONAL)</p>
        <div>
          <label class="block text-gray-400 mb-0.5">Rekening Bank (Transfer Method)</label>
          <input type="text" id="admBankInfoInp" value="${cfg.bankInfo}" placeholder="Contoh: BCA 1234567890 a.n. Alu Toha" class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder text-white outline-none">
        </div>
        <div>
          <label class="block text-gray-400 mb-0.5">E-Wallet (DANA / OVO / GoPay / ShopeePay)</label>
          <input type="text" id="admEwalletInfoInp" value="${cfg.ewalletInfo}" placeholder="Contoh: DANA / GoPay 0812xxxx a.n. Alu Toha" class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder text-white outline-none">
        </div>
        <div>
          <label class="block text-gray-400 mb-0.5">Kode Wallet Crypto (USDT TRC20 / BEP20)</label>
          <input type="text" id="admCryptoWalletInp" value="${cfg.cryptoWallet}" placeholder="Contoh: USDT (TRC20): TXyz123..." class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder text-white outline-none">
        </div>
      </div>

      <button type="button" id="admSavePaymentCfgBtn" class="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black font-mono font-extrabold text-xs tracking-wider shadow-lg transition">
        SIMPAN PENGATURAN HARGA & PEMBAYARAN
      </button>
      <p id="admSaveFeedback" class="hidden text-[10px] font-mono text-emerald-400 text-center"></p>
    `;

    if (targetAnchor && targetAnchor.parentElement) {
      targetAnchor.parentElement.insertBefore(card, targetAnchor);
    } else {
      document.body.appendChild(card);
    }

    let tempQrisDataUrl = cfg.qrisDataUrl || '';

    function updateLiveConversionLabels() {
      const rate = Math.max(1000, Number(document.getElementById('admUsdRateInp').value) || 16200);
      const w = Number(document.getElementById('admPriceWeeklyInp').value) || 0;
      const m = Number(document.getElementById('admPriceMonthlyInp').value) || 0;
      const l = Number(document.getElementById('admPriceLifetimeInp').value) || 0;
      document.getElementById('admConvWeekly').textContent = `Rp ${w.toLocaleString('id-ID')} (~$${(w / rate).toFixed(2)} USD)`;
      document.getElementById('admConvMonthly').textContent = `Rp ${m.toLocaleString('id-ID')} (~$${(m / rate).toFixed(2)} USD)`;
      document.getElementById('admConvLifetime').textContent = `Rp ${l.toLocaleString('id-ID')} (~$${(l / rate).toFixed(2)} USD)`;
    }

    ['admUsdRateInp', 'admPriceWeeklyInp', 'admPriceMonthlyInp', 'admPriceLifetimeInp'].forEach((id) => {
      document.getElementById(id).addEventListener('input', updateLiveConversionLabels);
    });

    const qrisInp = document.getElementById('admQrisFileInp');
    document.getElementById('admPickQrisBtn').addEventListener('click', () => qrisInp.click());

    qrisInp.addEventListener('change', () => {
      const file = qrisInp.files && qrisInp.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = (ev) => {
        tempQrisDataUrl = String(ev.target?.result || '');
        document.getElementById('admQrisPreviewImg').src = tempQrisDataUrl;
        document.getElementById('admQrisPreviewWrap').classList.remove('hidden');
        document.getElementById('admClearQrisBtn').classList.remove('hidden');
      };
      reader.readAsDataURL(file);
    });

    document.getElementById('admClearQrisBtn').addEventListener('click', () => {
      tempQrisDataUrl = '';
      document.getElementById('admQrisPreviewImg').src = '';
      document.getElementById('admQrisPreviewWrap').classList.add('hidden');
      document.getElementById('admClearQrisBtn').classList.add('hidden');
    });

    document.getElementById('admSavePaymentCfgBtn').addEventListener('click', () => {
      const rawWa = (document.getElementById('admWaNumberInp').value || '').replace(/[^0-9]/g, '');
      const cleanWa = rawWa.startsWith('0') ? '62' + rawWa.slice(1) : rawWa;

      const nextCfg = {
        waNumber: cleanWa,
        qrisDataUrl: tempQrisDataUrl,
        bankInfo: (document.getElementById('admBankInfoInp').value || '').trim(),
        ewalletInfo: (document.getElementById('admEwalletInfoInp').value || '').trim(),
        cryptoWallet: (document.getElementById('admCryptoWalletInp').value || '').trim(),
        usdRate: Math.max(1000, Number(document.getElementById('admUsdRateInp').value) || 16200),
        prices: {
          TRIAL: 0,
          WEEKLY: Math.max(0, Number(document.getElementById('admPriceWeeklyInp').value) || 49000),
          MONTHLY: Math.max(0, Number(document.getElementById('admPriceMonthlyInp').value) || 149000),
          LIFETIME: Math.max(0, Number(document.getElementById('admPriceLifetimeInp').value) || 399000)
        }
      };

      saveAdminPaymentConfig(nextCfg);
      const fb = document.getElementById('admSaveFeedback');
      fb.textContent = 'Pengaturan Harga, QRIS, Kurs & Metode Pembayaran berhasil disimpan!';
      fb.classList.remove('hidden');
      setTimeout(() => fb.classList.add('hidden'), 3000);
    });
  }

  // =========================================================================
  // 6. MODAL PAYMENT KLIEN (MENAMPILKAN QRIS, WALLET, REKENING & KONVERSI KURS)
  // =========================================================================
  let selectedPaymentPlan = 'MONTHLY';
  let selectedPayCurrency = 'IDR';

  function ensurePaymentModalDOM() {
    if (document.getElementById('szPaymentModal')) return;

    const modal = document.createElement('div');
    modal.id = 'szPaymentModal';
    modal.className = 'fixed inset-0 z-[9999] hidden flex items-center justify-center p-4';
    modal.style.background = 'rgba(5, 7, 10, 0.92)';
    modal.style.backdropFilter = 'blur(10px)';

    modal.innerHTML = `
      <div class="w-full max-w-md rounded-2xl border border-amber-500/40 bg-[#0b0f17] p-5 shadow-2xl relative space-y-3.5 max-h-[92vh] overflow-y-auto">
        <div class="flex items-center justify-between gap-2 border-b border-panelborder pb-2.5">
          <div>
            <span class="text-[9px] font-mono font-extrabold text-amber-400 tracking-wider">SIGNAL Z PRO ACCESS</span>
            <h3 class="text-sm font-black text-white" data-sz-id="Aktivasi & Pembayaran" data-sz-en="Activation & Payment">Aktivasi & Pembayaran</h3>
          </div>
          <div class="flex items-center gap-1.5">
            <div id="szPayCurrencyPill" style="display:inline-flex;align-items:center;background:rgba(5,7,10,0.9);border:1px solid rgba(251,191,36,0.45);border-radius:999px;padding:2px;gap:2px;">
              <button type="button" data-pay-curr="IDR" style="font-size:8.5px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;">IDR</button>
              <button type="button" data-pay-curr="USD" style="font-size:8.5px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;">USD</button>
            </div>
            <div id="szPayLangPill" style="display:inline-flex;align-items:center;background:rgba(5,7,10,0.9);border:1px solid rgba(56,189,248,0.4);border-radius:999px;padding:2px;gap:2px;">
              <button type="button" data-sz-lang="id" style="font-size:8.5px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;">ID</button>
              <button type="button" data-sz-lang="en" style="font-size:8.5px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;">EN</button>
            </div>
            <button type="button" id="szClosePayModalBtn" class="w-7 h-7 rounded-lg bg-darkbg border border-panelborder text-gray-400 hover:text-white font-bold text-sm flex items-center justify-center">×</button>
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between">
            <p class="text-[9px] font-mono font-bold text-gray-400" data-sz-id="1. PILIH PAKET UPGRADE:" data-sz-en="1. SELECT UPGRADE PACKAGE:">1. PILIH PAKET UPGRADE:</p>
            <span id="szPayRateTag" class="text-[8.5px] font-mono text-gray-400">1 USD = Rp 16.200</span>
          </div>
          <div class="grid grid-cols-3 gap-1.5" id="szPayPlanCards"></div>
        </div>

        <div class="rounded-xl bg-darkbg border border-panelborder p-3 space-y-2 text-[10px] font-mono">
          <div class="flex justify-between">
            <span class="text-gray-400" data-sz-id="Akun Terdaftar:" data-sz-en="Registered Account:">Akun Terdaftar:</span>
            <span id="szPayUserEmail" class="text-white font-bold truncate max-w-[190px]">-</span>
          </div>
          <div class="flex justify-between">
            <span class="text-gray-400" data-sz-id="Total Tagihan:" data-sz-en="Total Amount:">Total Tagihan:</span>
            <span id="szPayPlanSummary" class="text-amber-400 font-extrabold">-</span>
          </div>

          <!-- QRIS IMAGE JIKA DIUPLOAD ADMIN -->
          <div id="szPayQrisBox" class="hidden pt-2 border-t border-panelborder/70 text-center space-y-1">
            <p class="text-[9px] font-bold text-sky-400">SCAN QRIS PEMBAYARAN:</p>
            <img id="szPayQrisImg" src="" class="max-h-44 mx-auto rounded-xl bg-white p-1.5 border border-panelborder">
          </div>

          <!-- METODE TRANSFER / E-WALLET / CRYPTO JIKA DIISI ADMIN -->
          <div id="szPayMethodsBox" class="hidden pt-2 border-t border-panelborder/70 space-y-1.5 text-[9.5px]"></div>
        </div>

        <a id="szConfirmWaBtn" href="#" target="_blank" rel="noopener" class="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-400 hover:to-green-500 text-white font-mono font-extrabold text-xs tracking-wider shadow-lg flex items-center justify-center gap-2 transition">
          <i class="fa-brands fa-whatsapp text-sm"></i>
          <span data-sz-id="KONFIRMASI KE WA ADMIN" data-sz-en="CONFIRM TO ADMIN WA">KONFIRMASI KE WA ADMIN</span>
        </a>
        <p id="szNoAdminWaWarn" class="hidden text-[9px] font-mono text-amber-300 text-center"></p>

        <div class="pt-2 border-t border-panelborder/80 space-y-2">
          <label class="block text-[9px] font-mono font-bold text-gray-400" data-sz-id="SUDAH PUNYA KODE AKTIVASI?" data-sz-en="ALREADY HAVE AN ACTIVATION CODE?">SUDAH PUNYA KODE AKTIVASI?</label>
          <div class="flex gap-1.5">
            <input type="text" id="szActivationCodeInp" placeholder="Masukkan kode aktivasi dari admin..." class="flex-1 px-3 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-sky-400 text-[10px] text-white font-mono outline-none">
            <button type="button" id="szRedeemCodeBtn" class="px-3 py-2 rounded-xl bg-sky-500/20 border border-sky-500/40 text-sky-300 hover:bg-sky-500/30 font-mono font-extrabold text-[10px]" data-sz-id="AKTIFKAN" data-sz-en="ACTIVATE">AKTIFKAN</button>
          </div>
          <p id="szPayCodeFeedback" class="hidden text-[9.5px] font-mono"></p>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.querySelector('#szPayLangPill').addEventListener('click', (e) => {
      const b = e.target.closest('[data-sz-lang]');
      if (b) setLanguage(b.dataset.szLang);
    });

    modal.querySelector('#szPayCurrencyPill').addEventListener('click', (e) => {
      const b = e.target.closest('[data-pay-curr]');
      if (!b) return;
      selectedPayCurrency = b.dataset.payCurr;
      refreshPaymentModalUI();
    });

    document.getElementById('szClosePayModalBtn').addEventListener('click', () => {
      modal.classList.add('hidden');
    });

    document.getElementById('szPayPlanCards').addEventListener('click', (e) => {
      const cardBtn = e.target.closest('[data-pay-plan]');
      if (!cardBtn) return;
      selectedPaymentPlan = cardBtn.dataset.payPlan;
      refreshPaymentModalUI();
    });

    document.getElementById('szConfirmWaBtn').addEventListener('click', (e) => {
      const cfg = getAdminPaymentConfig();
      if (!cfg.waNumber) {
        e.preventDefault();
        const lang = getLang();
        const warn = document.getElementById('szNoAdminWaWarn');
        warn.textContent = lang === 'en'
          ? 'Admin WhatsApp number has not been configured in Admin Dashboard yet.'
          : 'Nomor WhatsApp Admin belum diatur di Dashboard Admin.';
        warn.classList.remove('hidden');
      }
    });

    document.getElementById('szRedeemCodeBtn').addEventListener('click', () => {
      const lang = getLang();
      const code = (document.getElementById('szActivationCodeInp').value || '').trim().toUpperCase();
      const fb = document.getElementById('szPayCodeFeedback');
      if (ADMIN_CODES[code]) {
        const plan = ADMIN_CODES[code];
        applyPlanToCurrentUser(plan);
        fb.className = 'text-[9.5px] font-mono text-emerald-400';
        fb.textContent = lang === 'en' ? `Activated ${plan} package successfully!` : `Paket ${plan} berhasil diaktifkan!`;
        fb.classList.remove('hidden');
        setTimeout(() => modal.classList.add('hidden'), 900);
      } else {
        fb.className = 'text-[9.5px] font-mono text-red-400';
        fb.textContent = lang === 'en' ? 'Invalid activation code.' : 'Kode aktivasi tidak valid.';
        fb.classList.remove('hidden');
      }
    });
  }

  function refreshPaymentModalUI() {
    const modal = document.getElementById('szPaymentModal');
    if (!modal) return;

    const user = getCurrentUser();
    const lang = getLang();
    const cfg = getAdminPaymentConfig();

    document.querySelectorAll('#szPayCurrencyPill [data-pay-curr]').forEach((b) => {
      const act = b.dataset.payCurr === selectedPayCurrency;
      b.style.background = act ? '#fbbf24' : 'transparent';
      b.style.color = act ? '#05070a' : '#94a3b8';
    });

    const rateTag = document.getElementById('szPayRateTag');
    if (rateTag) rateTag.textContent = `1 USD = Rp ${cfg.usdRate.toLocaleString('id-ID')}`;

    const cardsWrap = document.getElementById('szPayPlanCards');
    if (cardsWrap) {
      const plans = [
        { key: 'WEEKLY',   title: 'WEEKLY',     sub: lang === 'en' ? '7 Days • 15/day' : '7 Hari • 15/hr',   color: 'text-sky-400' },
        { key: 'MONTHLY',  title: 'MONTHLY',    sub: lang === 'en' ? '30 Days • 30/day' : '30 Hari • 30/hr', color: 'text-amber-400' },
        { key: 'LIFETIME', title: 'LIFETIME ∞', sub: 'Unlimited ∞',                                         color: 'text-emerald-400' }
      ];
      cardsWrap.innerHTML = plans
        .map((p) => {
          const act = p.key === selectedPaymentPlan;
          const priceStr = formatPriceWithCurrency(cfg.prices[p.key], selectedPayCurrency);
          return `
            <button type="button" data-pay-plan="${p.key}" class="p-2.5 rounded-xl border text-left transition ${
              act ? 'border-amber-400 bg-amber-500/20 ring-1 ring-amber-400/50' : 'border-panelborder bg-darkbg hover:border-gray-600'
            }">
              <p class="text-[9px] font-mono font-extrabold ${p.color}">${p.title}</p>
              <p class="text-[10.5px] font-black text-white mt-0.5">${priceStr}</p>
              <p class="text-[8px] font-mono text-gray-400 mt-0.5">${p.sub}</p>
            </button>
          `;
        })
        .join('');
    }

    const idrVal = cfg.prices[selectedPaymentPlan] || 0;
    const dualStr = formatDualPrice(idrVal);

    const emailEl = document.getElementById('szPayUserEmail');
    const sumEl = document.getElementById('szPayPlanSummary');
    if (emailEl) emailEl.textContent = user?.email || 'trader@signalz.app';
    if (sumEl) sumEl.textContent = `${selectedPaymentPlan} • ${dualStr}`;

    // QRIS
    const qrisBox = document.getElementById('szPayQrisBox');
    const qrisImg = document.getElementById('szPayQrisImg');
    if (qrisBox && qrisImg) {
      if (cfg.qrisDataUrl) {
        qrisImg.src = cfg.qrisDataUrl;
        qrisBox.classList.remove('hidden');
      } else {
        qrisBox.classList.add('hidden');
      }
    }

    // Rekening / E-Wallet / Crypto Wallet
    const methodsBox = document.getElementById('szPayMethodsBox');
    if (methodsBox) {
      const items = [];
      if (cfg.bankInfo) items.push(`<div><span class="text-sky-400 font-bold">Bank Transfer:</span> <span class="text-white select-all">${cfg.bankInfo}</span></div>`);
      if (cfg.ewalletInfo) items.push(`<div><span class="text-emerald-400 font-bold">E-Wallet:</span> <span class="text-white select-all">${cfg.ewalletInfo}</span></div>`);
      if (cfg.cryptoWallet) items.push(`<div><span class="text-amber-400 font-bold">Crypto Wallet:</span> <span class="text-white select-all break-all">${cfg.cryptoWallet}</span></div>`);
      if (items.length) {
        methodsBox.innerHTML = items.join('');
        methodsBox.classList.remove('hidden');
      } else {
        methodsBox.classList.add('hidden');
      }
    }

    // WA Button
    const waBtn = document.getElementById('szConfirmWaBtn');
    const warnEl = document.getElementById('szNoAdminWaWarn');
    if (waBtn) {
      if (cfg.waNumber) {
        if (warnEl) warnEl.classList.add('hidden');
        const msg = lang === 'en'
          ? `Hello Admin Alu Signal Z, I want to confirm payment & activation:\n• Name: ${user?.name || '-'}\n• Email: ${user?.email || '-'}\n• Package: ${selectedPaymentPlan} (${dualStr})`
          : `Halo Admin Alu Signal Z, saya ingin konfirmasi pembayaran & aktivasi paket:\n• Nama: ${user?.name || '-'}\n• Email: ${user?.email || '-'}\n• Paket: ${selectedPaymentPlan} (${dualStr})`;
        waBtn.href = `https://wa.me/${cfg.waNumber}?text=${encodeURIComponent(msg)}`;
        waBtn.classList.remove('opacity-60');
      } else {
        waBtn.href = '#';
        waBtn.classList.add('opacity-60');
      }
    }
  }

  function openPaymentModal(planKey = 'MONTHLY') {
    if (PLAN_QUOTAS[planKey] && planKey !== 'TRIAL') {
      selectedPaymentPlan = planKey;
    }
    ensurePaymentModalDOM();
    const modal = document.getElementById('szPaymentModal');
    if (!modal) return;
    modal.classList.remove('hidden');
    refreshPaymentModalUI();
    updateLangPillsUI(getLang());
    applyFullTranslation(getLang());
  }

  // =========================================================================
  // 7. ISOLASI RIWAYAT PER EMAIL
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
  // 8. HOME QUOTA CARD (-/-) & SESSION AKTIF (SESI PASAR & KILL ZONE WIB)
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
          <span id="szHomePlanBadge" class="text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 border border-sky-500/35 tracking-wider">TRIAL ACCESS</span>
          <span id="szHomeEmailLabel" class="text-[9px] font-mono text-gray-400 truncate max-w-[145px]"></span>
        </div>
        <span id="szHomeCountdown" class="lux-cd-badge text-[9px]"><i class="fa-regular fa-clock"></i> 07d 00h</span>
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

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p id="szHomeQuotaFooter" class="text-[8px] font-mono text-gray-400 flex items-center gap-1.5"></p>
        <div class="flex items-center gap-1.5 shrink-0">
          <button type="button" id="szOpenUpgradeBtn" class="text-[8.5px] font-mono font-extrabold px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition" data-sz-id="UPGRADE / BAYAR" data-sz-en="UPGRADE / PAY">UPGRADE / BAYAR</button>
          <button type="button" id="szSwitchAccountBtn" class="text-[8.5px] font-mono font-bold px-2 py-1 rounded-lg bg-darkbg hover:bg-gray-800 text-gray-300 border border-panelborder transition" data-sz-id="KELUAR / DAFTAR" data-sz-en="LOGOUT / REGISTER">KELUAR / DAFTAR</button>
        </div>
      </div>
    `;
    wrap.prepend(card);

    document.getElementById('szOpenUpgradeBtn').addEventListener('click', () => openPaymentModal('MONTHLY'));
    document.getElementById('szSwitchAccountBtn').addEventListener('click', () => openRegistrationModal('REGISTER'));
  }

  function refreshHomeQuotaUI() {
    const user = getCurrentUser();
    const lang = getLang();
    if (!user) return;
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
        : (lang === 'id' ? 'Reset 00:00 WIB • Potong kuota hanya saat entry trigger' : 'Resets 00:00 WIB • Quota deducts only on entry trigger');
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
  // 9. HELPER TINY (!) INFO & MULTI-BAHASA GLOBAL (ID / EN)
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
      if (!parent || parent.closest('script, style, #szInnerLangPill, #szHeaderLangPill, #szPayLangPill, #szPayCurrencyPill, [data-sz-id]')) continue;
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
  }

  function updateLangPillsUI(lang) {
    ['#szInnerLangPill', '#szHeaderLangPill', '#szPayLangPill'].forEach((sel) => {
      const pill = document.querySelector(sel);
      if (!pill) return;
      pill.querySelectorAll('[data-sz-lang]').forEach((b) => {
        const act = b.dataset.szLang === lang;
        b.style.background = act ? '#38bdf8' : 'transparent';
        b.style.color = act ? '#05070a' : '#94a3b8';
      });
    });
  }

  function ensureHeaderLangSwitcher() {
    const header = document.querySelector('#mainApp header') || document.querySelector('header');
    if (!header) return;

    const nativeBtn = Array.from(header.querySelectorAll('button')).find((b) =>
      !b.closest('#szHeaderLangPill') && /\b(ID|EN)\b/i.test((b.textContent || '').trim())
    );
    if (nativeBtn && !nativeBtn.dataset.szLangHooked) {
      nativeBtn.dataset.szLangHooked = '1';
      nativeBtn.addEventListener(
        'click',
        (e) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          setLanguage(getLang() === 'id' ? 'en' : 'id');
        },
        true
      );
    }

    if (!nativeBtn && !document.getElementById('szHeaderLangPill')) {
      const pill = document.createElement('div');
      pill.id = 'szHeaderLangPill';
      pill.style.cssText = 'display:inline-flex;align-items:center;background:rgba(5,7,10,0.88);border:1px solid rgba(56,189,248,0.4);border-radius:999px;padding:2px;gap:2px;margin-left:auto;';
      pill.innerHTML = `
        <button type="button" data-sz-lang="id" style="font-size:9px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;line-height:1.2;">ID</button>
        <button type="button" data-sz-lang="en" style="font-size:9px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;line-height:1.2;">EN</button>
      `;
      pill.addEventListener('click', (e) => {
        const b = e.target.closest('[data-sz-lang]');
        if (b) setLanguage(b.dataset.szLang);
      });
      header.appendChild(pill);
    }

    updateLangPillsUI(getLang());
  }

  function setLanguage(lang) {
    const cleanLang = lang === 'en' ? 'en' : 'id';
    localStorage.setItem('signalz_lang', cleanLang);
    setCookie('sz_lang', cleanLang);
    if (typeof window.setLang === 'function') {
      try { window.setLang(cleanLang); } catch (e) {}
    }
    updateLangPillsUI(cleanLang);
    refreshOuterPlanSelectOptions();
    refreshHomeQuotaUI();
    refreshPaymentModalUI();
    ensureActiveSessionCardVisible();
    applyFullTranslation(cleanLang);
    window.dispatchEvent(new CustomEvent('sz:lang-changed', { detail: { lang: cleanLang } }));
  }

  window.SignalZCore = {
    getLang,
    setLanguage,
    getCurrentUser,
    saveUser,
    openRegistrationModal,
    openPaymentModal,
    syncLegacyAuthStorage: syncUserToNativeAdminClientList,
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
    ensurePaymentModalDOM();
    ensureHeaderLangSwitcher();
    mountOuterRegistrationGate();
    mountAdminPaymentSettingsPanel();

    const user = getCurrentUser();
    if (user && user.email) switchHistoryForEmail(user.email);

    mountHomeQuotaCard();
    refreshHomeQuotaUI();
    ensureActiveSessionCardVisible();
    applyFullTranslation(getLang());

    setInterval(() => {
      mountOuterRegistrationGate();
      mountAdminPaymentSettingsPanel();
      const u = getCurrentUser();
      if (u && u.email) switchHistoryForEmail(u.email);
      ensureHeaderLangSwitcher();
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
