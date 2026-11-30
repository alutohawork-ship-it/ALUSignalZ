// quota-access-fix.js — In-Place Bilingual Translation (No Duplicate Form),
// Compact ID/EN Pill Inside Login Card, Luxury -/- Quota, Trigger-Only Deduction & Resume Sync
(function () {
  if (window.__QUOTA_ACCESS_FIX_INIT__) return;
  window.__QUOTA_ACCESS_FIX_INIT__ = true;

  const DAY_MS = 24 * 60 * 60 * 1000;
  const PLAN_SPECS = {
    TRIAL:   { days: 7,  sigMax: 2,  visMax: 2 },
    WEEKLY:  { days: 7,  sigMax: 15, visMax: 15 },
    MONTHLY: { days: 30, sigMax: 30, visMax: 30 }
  };

  // Kamus terjemahan teks bawaan kartu Login & Registrasi (ID <-> EN)
  const AUTH_TEXT_MAP = [
    ['Silakan masukkan email terdaftar atau kode admin', 'Please enter your registered email or admin code'],
    ['DAFTAR & LANJUTKAN', 'REGISTER & CONTINUE'],
    ['MASUK SISTEM', 'SIGN IN'],
    ['REGISTRASI', 'REGISTER'],
    ['MASUK', 'LOGIN'],
    ['NAMA / USERNAME', 'NAME / USERNAME'],
    ['EMAIL AKTIF', 'ACTIVE EMAIL'],
    ['PILIH AKSES PAKET', 'SELECT ACCESS PLAN'],
    ['Free Trial Access (Gratis - Langsung Aktif)', 'Free Trial Access (Free - Instant Active)']
  ];

  const AUTH_PLACEHOLDER_MAP = [
    ['Masukkan nama Anda...', 'Enter your name...'],
    ['nama@email.com', 'name@email.com'],
    ['Masukkan email terdaftar atau kode admin...', 'Enter registered email or admin code...'],
    ['Email terdaftar atau kode admin', 'Registered email or admin code']
  ];

  const HUD_I18N = {
    id: {
      sigReq: 'SignalZ Request',
      visReq: 'Vision Request',
      expired: 'MASA AKTIF HABIS',
      resetNote: 'Reset harian pukul 00:00 WIB • Kuota SignalZ hanya terpotong saat entry trigger',
      sigEmptyAlert: 'Kuota harian SignalZ Request habis (0/2). Akun tetap aktif & reset otomatis pukul 00:00 WIB.',
      visEmptyAlert: 'Kuota harian Vision Request habis (0/2). Akun tetap aktif & reset otomatis pukul 00:00 WIB.',
      planExpiredAlert: 'Masa aktif paket Anda telah berakhir. Silakan perpanjang akses.'
    },
    en: {
      sigReq: 'SignalZ Request',
      visReq: 'Vision Request',
      expired: 'PACKAGE EXPIRED',
      resetNote: 'Daily reset at 00:00 WIB • SignalZ quota deducts only when entry triggers',
      sigEmptyAlert: 'Daily SignalZ Request quota reached (0/2). Account stays active & resets at 00:00 WIB.',
      visEmptyAlert: 'Daily Vision Request quota reached (0/2). Account stays active & resets at 00:00 WIB.',
      planExpiredAlert: 'Your package has expired. Please renew your access.'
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
  // 1. DATABASE USER PERSISTEN (AKUN TETAP TERDAFTAR SAAT KUOTA HARI KE-1 = 0)
  // =========================================================================
  function getUsersRegistry() {
    const reg = JSON.parse(localStorage.getItem('sz_users_registry') || '{}');
    try {
      const legacyUsers = JSON.parse(localStorage.getItem('alu_users') || 'null');
      if (Array.isArray(legacyUsers)) {
        legacyUsers.forEach((u) => {
          if (u && u.email) {
            const key = u.email.trim().toLowerCase();
            if (!reg[key]) reg[key] = u;
          }
        });
      } else if (legacyUsers && typeof legacyUsers === 'object') {
        Object.keys(legacyUsers).forEach((k) => {
          if (!reg[k.toLowerCase()]) reg[k.toLowerCase()] = legacyUsers[k];
        });
      }
    } catch (e) {}
    return reg;
  }

  function saveUser(user, registry = getUsersRegistry()) {
    user.isRegistered = true;
    localStorage.setItem('sz_active_user', JSON.stringify(user));

    if (user.email) {
      const cleanEmail = user.email.trim().toLowerCase();
      registry[cleanEmail] = user;
      localStorage.setItem('sz_users_registry', JSON.stringify(registry));

      try {
        localStorage.setItem('alu_current_user', JSON.stringify(user));
        const legacyMap = JSON.parse(localStorage.getItem('alu_users') || '{}');
        if (!Array.isArray(legacyMap)) {
          legacyMap[cleanEmail] = user;
          localStorage.setItem('alu_users', JSON.stringify(legacyMap));
        }
      } catch (e) {}
    }

    setCookie('sz_sig_quota', user.sigRemaining);
    setCookie('sz_vis_quota', user.visRemaining);
    setCookie('sz_expires', user.expiresAt);
    setCookie('sz_plan', user.plan);
  }

  function getCurrentUser() {
    const registry = getUsersRegistry();
    let user = JSON.parse(localStorage.getItem('sz_active_user') || 'null');

    if (!user) {
      try {
        const legacy = JSON.parse(
          localStorage.getItem('alu_current_user') ||
          localStorage.getItem('alu_user') ||
          localStorage.getItem('signalz_user') ||
          'null'
        );
        if (legacy && legacy.email) user = legacy;
      } catch (e) {}
    }

    if (!user) {
      const plan = (getCookie('sz_plan') || 'TRIAL').toUpperCase();
      const spec = PLAN_SPECS[plan] || PLAN_SPECS.TRIAL;
      user = {
        email: 'trader@signalz.app',
        name: 'Trader',
        plan: plan,
        sigMax: spec.sigMax,
        visMax: spec.visMax,
        sigRemaining: spec.sigMax,
        visRemaining: spec.visMax,
        expiresAt: Date.now() + spec.days * DAY_MS,
        lastQuotaDate: getTodayWIB(),
        isRegistered: true
      };
    }

    const spec = PLAN_SPECS[(user.plan || 'TRIAL').toUpperCase()] || PLAN_SPECS.TRIAL;
    user.plan = (user.plan || 'TRIAL').toUpperCase();
    user.sigMax = Number.isFinite(user.sigMax) ? user.sigMax : spec.sigMax;
    user.visMax = Number.isFinite(user.visMax) ? user.visMax : spec.visMax;
    user.sigRemaining = Number.isFinite(user.sigRemaining) ? user.sigRemaining : user.sigMax;
    user.visRemaining = Number.isFinite(user.visRemaining) ? user.visRemaining : user.visMax;
    user.expiresAt = Number.isFinite(user.expiresAt) ? user.expiresAt : (Date.now() + spec.days * DAY_MS);
    user.isRegistered = true;

    // Sinkronisasi Top-Up dari middleware.js
    const mwTopupTs = getCookie('sz_topup_ts');
    if (mwTopupTs && user.lastTopupTs !== mwTopupTs) {
      const mwSig = getCookie('sz_sig_quota');
      const mwVis = getCookie('sz_vis_quota');
      const mwExp = getCookie('sz_expires');
      const mwPlan = getCookie('sz_plan');
      if (mwSig !== null) user.sigRemaining = parseInt(mwSig, 10);
      if (mwVis !== null) user.visRemaining = parseInt(mwVis, 10);
      if (mwExp !== null) user.expiresAt = parseInt(mwExp, 10);
      if (mwPlan !== null) {
        user.plan = mwPlan.toUpperCase();
        const pSpec = PLAN_SPECS[user.plan] || PLAN_SPECS.TRIAL;
        user.sigMax = Math.max(pSpec.sigMax, user.sigRemaining);
        user.visMax = Math.max(pSpec.visMax, user.visRemaining);
      }
      user.lastTopupTs = mwTopupTs;
      user.lastQuotaDate = getTodayWIB();
    }

    // Reset harian pukul 00:00 WIB selama masa aktif berlaku
    const todayWIB = getTodayWIB();
    if (user.lastQuotaDate !== todayWIB && Date.now() < user.expiresAt) {
      user.sigRemaining = user.sigMax;
      user.visRemaining = user.visMax;
      user.lastQuotaDate = todayWIB;
    }

    saveUser(user, registry);
    return user;
  }

  // =========================================================================
  // 2. TOMBOL BAHASA KECIL DI DALAM CARD LOGIN & TERJEMAHAN IN-PLACE (TANPA DOUBLE)
  // =========================================================================
  function findInnerLoginCard() {
    const loginOverlay = document.getElementById('loginView') ||
                         document.getElementById('loginScreen') ||
                         document.getElementById('authScreen');
    if (!loginOverlay) return null;

    const candidates = Array.from(loginOverlay.querySelectorAll('div'));
    for (const box of candidates) {
      if (box === loginOverlay) continue;
      const txt = box.textContent || '';
      const hasHeading = /Welcome,\s*Alu\s*Signal\s*Z/i.test(txt);
      const hasInput = !!box.querySelector('input');
      const rect = box.getBoundingClientRect();
      if (hasHeading && hasInput && rect.width > 240 && rect.width < window.innerWidth * 0.96) {
        return box;
      }
    }
    return loginOverlay.firstElementChild || loginOverlay;
  }

  function translateTextInPlace(card, lang) {
    // 1. Terjemahkan text node tanpa merusak ikon <i> di dalam tombol
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      if (node.parentElement && node.parentElement.closest('#szInnerLangPill')) continue;

      const raw = node.nodeValue || '';
      const trimmed = raw.trim();
      if (!trimmed) continue;

      if (!node.__szOrigValue) {
        node.__szOrigValue = raw;
      }

      if (lang === 'id') {
        node.nodeValue = node.__szOrigValue;
      } else {
        const origTrimmed = node.__szOrigValue.trim();
        let translated = origTrimmed;
        for (const [idStr, enStr] of AUTH_TEXT_MAP) {
          if (origTrimmed.toUpperCase() === idStr.toUpperCase()) {
            translated = enStr;
            break;
          }
        }
        if (translated !== origTrimmed) {
          node.nodeValue = node.__szOrigValue.replace(origTrimmed, translated);
        }
      }
    }

    // 2. Terjemahkan placeholder input secara langsung
    card.querySelectorAll('input').forEach((inp) => {
      if (!inp.dataset.szOrigPh && inp.placeholder) {
        inp.dataset.szOrigPh = inp.placeholder;
      }
      const origPh = inp.dataset.szOrigPh || '';
      if (!origPh) return;

      if (lang === 'id') {
        inp.placeholder = origPh;
      } else {
        let translatedPh = origPh;
        for (const [idPh, enPh] of AUTH_PLACEHOLDER_MAP) {
          if (origPh.toLowerCase() === idPh.toLowerCase()) {
            translatedPh = enPh;
            break;
          }
        }
        inp.placeholder = translatedPh;
      }
    });

    // 3. Terjemahkan opsi <select> paket secara langsung
    card.querySelectorAll('option').forEach((opt) => {
      if (!opt.dataset.szOrigOpt) {
        opt.dataset.szOrigOpt = opt.textContent;
      }
      const origOpt = opt.dataset.szOrigOpt;
      if (lang === 'id') {
        opt.textContent = origOpt;
      } else {
        let enOpt = origOpt
          .replace(/Gratis\s*-\s*Langsung\s*Aktif/gi, 'Free - Instant Active')
          .replace(/Hari/gi, 'Days')
          .replace(/Mingguan/gi, 'Weekly')
          .replace(/Bulanan/gi, 'Monthly');
        opt.textContent = enOpt;
      }
    });
  }

  function enhanceLoginCardUI() {
    const card = findInnerLoginCard();
    if (!card) return;

    const lang = getLang();

    if (getComputedStyle(card).position === 'static') {
      card.style.position = 'relative';
    }

    // Pasang tombol bahasa kecil (ID | EN) tepat di pojok kanan atas DALAM kartu login
    if (!card.querySelector('#szInnerLangPill')) {
      const pill = document.createElement('div');
      pill.id = 'szInnerLangPill';
      pill.style.cssText = [
        'position:absolute',
        'top:10px',
        'right:10px',
        'z-index:25',
        'display:inline-flex',
        'align-items:center',
        'background:rgba(5,7,10,0.88)',
        'border:1px solid rgba(56,189,248,0.35)',
        'border-radius:999px',
        'padding:2px',
        'gap:2px'
      ].join(';');

      pill.innerHTML = `
        <button type="button" data-sz-lang="id" style="font-size:9px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;line-height:1.2;">ID</button>
        <button type="button" data-sz-lang="en" style="font-size:9px;font-weight:800;padding:2px 6px;border-radius:999px;border:none;cursor:pointer;line-height:1.2;">EN</button>
      `;

      pill.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sz-lang]');
        if (btn) setLanguage(btn.dataset.szLang);
      });

      card.appendChild(pill);
    }

    // Highlight tombol bahasa aktif
    card.querySelectorAll('[data-sz-lang]').forEach((btn) => {
      const isAct = btn.dataset.szLang === lang;
      btn.style.background = isAct ? '#38bdf8' : 'transparent';
      btn.style.color = isAct ? '#05070a' : '#94a3b8';
    });

    // Terjemahkan teks kartu login/registrasi bawaan secara in-place
    translateTextInPlace(card, lang);

    // Pastikan tombol Login bawaan tetap meloloskan akun yang sudah terdaftar meski kuota hari ke-1 habis
    const loginBtn = Array.from(card.querySelectorAll('button')).find(
      (b) => /MASUK\s*SISTEM|SIGN\s*IN/i.test(b.textContent || '')
    );
    if (loginBtn && !loginBtn.dataset.szPersistHooked) {
      loginBtn.dataset.szPersistHooked = '1';
      loginBtn.addEventListener(
        'click',
        (e) => {
          const emailInp = card.querySelector('input[type="email"], input[type="text"]');
          const emailVal = (emailInp?.value || '').trim().toLowerCase();
          if (!emailVal) return;

          const registry = getUsersRegistry();
          if (registry[emailVal]) {
            e.preventDefault();
            e.stopImmediatePropagation();
            saveUser(registry[emailVal], registry);
            refreshQuotaUI();

            const loginOverlay = document.getElementById('loginView') ||
                                 document.getElementById('loginScreen') ||
                                 document.getElementById('authScreen');
            const mainApp = document.getElementById('mainApp');
            if (loginOverlay) loginOverlay.classList.add('hidden');
            if (mainApp) mainApp.classList.remove('hidden');
            if (typeof window.luxSwitchTab === 'function') window.luxSwitchTab('home');
          }
        },
        true
      );
    }
  }

  function setLanguage(lang) {
    localStorage.setItem('signalz_lang', lang);
    setCookie('sz_lang', lang);
    enhanceLoginCardUI();
    refreshQuotaUI();
    if (typeof window.setLang === 'function') {
      try { window.setLang(lang); } catch (e) {}
    }
  }

  // =========================================================================
  // 3. LUXURY QUOTA BANNER (-/- SIGNALZ REQUEST & -/- VISION REQUEST)
  // =========================================================================
  function mountLuxuryQuotaBanner() {
    const paneHome = document.getElementById('pane-home');
    if (!paneHome) return;

    let wrap = document.getElementById('homeAccessBannerWrap');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.id = 'homeAccessBannerWrap';
      paneHome.prepend(wrap);
    }

    if (document.getElementById('szLuxuryQuotaCard')) return;

    const card = document.createElement('div');
    card.id = 'szLuxuryQuotaCard';
    card.className = 'lux-card p-3 space-y-2.5 border border-sky-500/25';
    card.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-panelborder/80 pb-2">
        <div class="flex items-center gap-2">
          <span id="szPlanBadge" class="text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 border border-sky-500/35 tracking-wider">
            TRIAL ACCESS
          </span>
          <span id="szCountdownBadge" class="lux-cd-badge">
            <i class="fa-regular fa-clock"></i> 07h 00j 00m 00d
          </span>
        </div>

        <div class="flex items-center gap-1 bg-darkbg border border-panelborder rounded-lg p-0.5">
          <button type="button" id="szLangIdBtn" class="px-2 py-0.5 rounded text-[9px] font-mono font-extrabold transition">ID</button>
          <button type="button" id="szLangEnBtn" class="px-2 py-0.5 rounded text-[9px] font-mono font-extrabold transition">EN</button>
        </div>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <div class="bg-darkbg border border-panelborder rounded-xl px-3 py-2 flex items-center justify-between">
          <div>
            <p id="szSigQuotaVal" class="text-sm font-black font-mono text-white leading-none">2/2</p>
            <p id="szSigQuotaLbl" class="text-[9px] font-mono text-gray-400 mt-1">SignalZ Request</p>
          </div>
          <span class="w-7 h-7 rounded-lg bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 text-xs">
            <i class="fa-solid fa-bolt"></i>
          </span>
        </div>

        <div class="bg-darkbg border border-panelborder rounded-xl px-3 py-2 flex items-center justify-between">
          <div>
            <p id="szVisQuotaVal" class="text-sm font-black font-mono text-white leading-none">2/2</p>
            <p id="szVisQuotaLbl" class="text-[9px] font-mono text-gray-400 mt-1">Vision Request</p>
          </div>
          <span class="w-7 h-7 rounded-lg bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-xs">
            <i class="fa-solid fa-eye"></i>
          </span>
        </div>
      </div>

      <p id="szQuotaFooterNote" class="text-[8.5px] font-mono text-gray-400 flex items-center gap-1.5">
        <i class="fa-solid fa-shield-halved text-sky-400"></i>
        <span>Reset harian pukul 00:00 WIB • Kuota SignalZ hanya terpotong saat entry trigger</span>
      </p>
    `;

    wrap.prepend(card);

    document.getElementById('szLangIdBtn').addEventListener('click', () => setLanguage('id'));
    document.getElementById('szLangEnBtn').addEventListener('click', () => setLanguage('en'));
  }

  function refreshQuotaUI() {
    const user = getCurrentUser();
    const lang = getLang();
    const t = HUD_I18N[lang] || HUD_I18N.id;

    const planBadge = document.getElementById('szPlanBadge');
    const sigVal = document.getElementById('szSigQuotaVal');
    const visVal = document.getElementById('szVisQuotaVal');
    const sigLbl = document.getElementById('szSigQuotaLbl');
    const visLbl = document.getElementById('szVisQuotaLbl');
    const noteEl = document.getElementById('szQuotaFooterNote');
    const btnId = document.getElementById('szLangIdBtn');
    const btnEn = document.getElementById('szLangEnBtn');

    if (planBadge) planBadge.textContent = `${user.plan} ACCESS`;
    if (sigVal) {
      sigVal.textContent = `${user.sigRemaining}/${user.sigMax}`;
      sigVal.className = `text-sm font-black font-mono leading-none ${user.sigRemaining > 0 ? 'text-sky-400' : 'text-red-400'}`;
    }
    if (visVal) {
      visVal.textContent = `${user.visRemaining}/${user.visMax}`;
      visVal.className = `text-sm font-black font-mono leading-none ${user.visRemaining > 0 ? 'text-emerald-400' : 'text-red-400'}`;
    }
    if (sigLbl) sigLbl.textContent = t.sigReq;
    if (visLbl) visLbl.textContent = t.visReq;
    if (noteEl) {
      noteEl.innerHTML = `<i class="fa-solid fa-shield-halved text-sky-400"></i><span>${t.resetNote}</span>`;
    }

    if (btnId && btnEn) {
      btnId.className = `px-2 py-0.5 rounded text-[9px] font-mono font-extrabold transition ${lang === 'id' ? 'bg-sky-500 text-slate-950' : 'text-gray-400 hover:text-white'}`;
      btnEn.className = `px-2 py-0.5 rounded text-[9px] font-mono font-extrabold transition ${lang === 'en' ? 'bg-sky-500 text-slate-950' : 'text-gray-400 hover:text-white'}`;
    }
  }

  function updateCountdown() {
    const user = getCurrentUser();
    const lang = getLang();
    const t = HUD_I18N[lang] || HUD_I18N.id;
    const badge = document.getElementById('szCountdownBadge');
    if (!badge) return;

    const diff = user.expiresAt - Date.now();
    if (diff <= 0) {
      badge.innerHTML = `<i class="fa-regular fa-clock"></i> ${t.expired}`;
      badge.style.color = '#f87171';
      badge.style.borderColor = 'rgba(248, 113, 113, 0.4)';
      return;
    }

    const d = Math.floor(diff / 86400000);
    const h = Math.floor((diff / 3600000) % 24);
    const m = Math.floor((diff / 60000) % 60);
    const s = Math.floor((diff / 1000) % 60);
    const pad = (n) => String(n).padStart(2, '0');

    const str = lang === 'id'
      ? `${pad(d)}h ${pad(h)}j ${pad(m)}m ${pad(s)}d`
      : `${pad(d)}d ${pad(h)}h ${pad(m)}m ${pad(s)}s`;

    badge.innerHTML = `<i class="fa-regular fa-clock"></i> ${str}`;
  }

  // =========================================================================
  // 4. POTONG KUOTA HANYA SAAT TRIGGER + AUTO-SYNC BROWSER RESUME
  // =========================================================================
  function getTrackedTrades() {
    return JSON.parse(localStorage.getItem('sz_tracked_trades') || '[]');
  }

  function saveTrackedTrades(list) {
    localStorage.setItem('sz_tracked_trades', JSON.stringify(list.slice(-30)));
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
      if (user.sigRemaining > 0) {
        user.sigRemaining -= 1;
        saveUser(user);
        refreshQuotaUI();
      }
      existing.status = 'ACTIVE';
      existing.quotaDeducted = true;
    }

    if (isHitTP || isHitSL) {
      existing.status = isHitTP ? 'TP_HIT' : 'SL_HIT';
      existing.closed = true;
    }

    existing.lastCheckedAt = Date.now();
    saveTrackedTrades(trades);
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
              if (user.sigRemaining > 0) {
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
              tr.status = 'SL_HIT';
              tr.closed = true;
              changed = true;
              break;
            }
            if (tr.tp1 && high >= tr.tp1) {
              tr.status = 'TP_HIT';
              tr.closed = true;
              changed = true;
              break;
            }
          } else {
            if (high >= tr.sl) {
              tr.status = 'SL_HIT';
              tr.closed = true;
              changed = true;
              break;
            }
            if (tr.tp1 && low <= tr.tp1) {
              tr.status = 'TP_HIT';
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
      refreshQuotaUI();
      const latest = openTrades[openTrades.length - 1];
      const statusEl = document.getElementById('tradeStatus');
      if (latest && statusEl) {
        if (latest.status === 'ACTIVE') {
          statusEl.textContent = 'RUNNING (TRIGGERED)';
          statusEl.classList.remove('hidden');
        } else if (latest.status === 'TP_HIT') {
          statusEl.textContent = 'TP1 HIT (AUTO-SYNC)';
          statusEl.classList.remove('hidden');
        } else if (latest.status === 'SL_HIT') {
          statusEl.textContent = 'SL HIT (AUTO-SYNC)';
          statusEl.classList.remove('hidden');
        }
      }
    }
  }

  function hookSignalAndVisionButtons() {
    const signalBtn = document.getElementById('signalBtn');
    if (signalBtn && !signalBtn.dataset.szQuotaHooked) {
      signalBtn.dataset.szQuotaHooked = '1';
      signalBtn.addEventListener(
        'click',
        function (e) {
          const user = getCurrentUser();
          const lang = getLang();
          const t = HUD_I18N[lang] || HUD_I18N.id;
          const marketVal = (document.getElementById('marketSelect')?.value || '').toUpperCase();

          if (Date.now() >= user.expiresAt) {
            e.preventDefault();
            e.stopImmediatePropagation();
            alert(t.planExpiredAlert);
            return;
          }

          if (marketVal === 'VISION') {
            if (user.visRemaining <= 0) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(t.visEmptyAlert);
              return;
            }
            user.visRemaining -= 1;
            saveUser(user);
            refreshQuotaUI();
          } else {
            if (user.sigRemaining <= 0) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(t.sigEmptyAlert);
            }
          }
        },
        true
      );
    }

    const tradeStatusEl = document.getElementById('tradeStatus');
    if (tradeStatusEl && !tradeStatusEl.dataset.szObserved) {
      tradeStatusEl.dataset.szObserved = '1';
      const obs = new MutationObserver(() => captureActiveCardSignal());
      obs.observe(tradeStatusEl, { childList: true, subtree: true, characterData: true, attributes: true });
    }
  }

  window.SignalZQuota = {
    getUser: getCurrentUser,
    refreshUI: refreshQuotaUI,
    setLanguage,
    deductSignalOnTrigger: captureActiveCardSignal,
    syncBrowserResume: syncMissedTradesOnBrowserResume
  };

  function boot() {
    enhanceLoginCardUI();
    mountLuxuryQuotaBanner();
    refreshQuotaUI();
    updateCountdown();
    hookSignalAndVisionButtons();
    syncMissedTradesOnBrowserResume();

    setInterval(() => {
      enhanceLoginCardUI();
      mountLuxuryQuotaBanner();
      updateCountdown();
      hookSignalAndVisionButtons();
      captureActiveCardSignal();
    }, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      refreshQuotaUI();
      setTimeout(syncMissedTradesOnBrowserResume, 1200);
    }
  });

  window.addEventListener('pageshow', () => {
    refreshQuotaUI();
    setTimeout(syncMissedTradesOnBrowserResume, 1200);
  });
})();
