// quota-access-fix.js — Per-Tab Quota Cards (SignalZ in Signal Tab, Vision in Vision Tab),
// In-Place Bilingual Login (No Duplicate Form), Trigger-Only Deduction & Browser Resume Sync
(function () {
  if (window.__QUOTA_ACCESS_FIX_INIT__) return;
  window.__QUOTA_ACCESS_FIX_INIT__ = true;

  const DAY_MS = 24 * 60 * 60 * 1000;
  const PLAN_SPECS = {
    TRIAL:   { days: 7,  sigMax: 2,  visMax: 2 },
    WEEKLY:  { days: 7,  sigMax: 15, visMax: 15 },
    MONTHLY: { days: 30, sigMax: 30, visMax: 30 }
  };

  // Kamus terjemahan in-place untuk kartu Login & Registrasi (ID <-> EN)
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
      sigNote: 'Reset 00:00 WIB • Terpotong hanya saat entry trigger',
      visNote: 'Reset 00:00 WIB • Terpotong saat analisa chart vision',
      sigEmptyAlert: 'Kuota harian SignalZ Request habis (0/2). Akun tetap aktif & reset otomatis pukul 00:00 WIB.',
      visEmptyAlert: 'Kuota harian Vision Request habis (0/2). Akun tetap aktif & reset otomatis pukul 00:00 WIB.',
      planExpiredAlert: 'Masa aktif paket Anda telah berakhir. Silakan perpanjang akses.'
    },
    en: {
      sigReq: 'SignalZ Request',
      visReq: 'Vision Request',
      expired: 'PACKAGE EXPIRED',
      sigNote: 'Resets 00:00 WIB • Deducts only when entry triggers',
      visNote: 'Resets 00:00 WIB • Deducts on chart vision analysis',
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
  // 2. TOMBOL BAHASA KECIL DI DALAM CARD LOGIN & TERJEMAHAN IN-PLACE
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

    card.querySelectorAll('option').forEach((opt) => {
      if (!opt.dataset.szOrigOpt) {
        opt.dataset.szOrigOpt = opt.textContent;
      }
      const origOpt = opt.dataset.szOrigOpt;
      if (lang === 'id') {
        opt.textContent = origOpt;
      } else {
        opt.textContent = origOpt
          .replace(/Gratis\s*-\s*Langsung\s*Aktif/gi, 'Free - Instant Active')
          .replace(/Hari/gi, 'Days')
          .replace(/Mingguan/gi, 'Weekly')
          .replace(/Bulanan/gi, 'Monthly');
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

    card.querySelectorAll('[data-sz-lang]').forEach((btn) => {
      const isAct = btn.dataset.szLang === lang;
      btn.style.background = isAct ? '#38bdf8' : 'transparent';
      btn.style.color = isAct ? '#05070a' : '#94a3b8';
    });

    translateTextInPlace(card, lang);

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
  // 3. PENEMPATAN KUOTA & ICON DI MASING-MASING TAB (BUKAN DI HOME)
  // =========================================================================
  function mountPerTabQuotaCards() {
    // Pastikan tidak ada card kuota menumpuk di tab Home
    const oldHomeCard = document.getElementById('szLuxuryQuotaCard');
    if (oldHomeCard) oldHomeCard.remove();

    // A. TAB SIGNAL Z -> Tempatkan card SignalZ Request (icon petir) di bagian atas #sigLeftCol
    const sigHost = document.getElementById('sigLeftCol') || document.getElementById('pane-signal');
    if (sigHost && !document.getElementById('szTabSignalQuotaCard')) {
      const sigCard = document.createElement('div');
      sigCard.id = 'szTabSignalQuotaCard';
      sigCard.className = 'lux-card p-2.5 border border-sky-500/25 flex items-center justify-between gap-2';
      sigCard.innerHTML = `
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-8 h-8 rounded-xl bg-sky-500/15 border border-sky-500/35 flex items-center justify-center text-sky-400 text-xs shrink-0">
            <i class="fa-solid fa-bolt"></i>
          </span>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span id="szSigQuotaVal" class="text-xs font-black font-mono text-sky-400 leading-none">2/2</span>
              <span id="szSigQuotaLbl" class="text-[10px] font-mono font-bold text-white truncate">SignalZ Request</span>
            </div>
            <p id="szSigSubNote" class="text-[8px] font-mono text-gray-400 truncate mt-1">Reset 00:00 WIB • Terpotong hanya saat entry trigger</p>
          </div>
        </div>
        <div class="flex flex-col items-end gap-1 shrink-0">
          <span id="szSigPlanBadge" class="text-[8px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30">TRIAL</span>
          <span id="szSigCountdown" class="lux-cd-badge text-[8px]"><i class="fa-regular fa-clock"></i> 07h 00j</span>
        </div>
      `;
      sigHost.prepend(sigCard);
    }

    // B. TAB VISION Z -> Tempatkan card Vision Request (icon mata) di bagian atas #pane-vision
    const paneVision = document.getElementById('pane-vision');
    const visHost = paneVision ? (paneVision.firstElementChild || paneVision) : null;
    if (visHost && !document.getElementById('szTabVisionQuotaCard')) {
      const visCard = document.createElement('div');
      visCard.id = 'szTabVisionQuotaCard';
      visCard.className = 'lux-card p-2.5 border border-emerald-500/25 flex items-center justify-between gap-2';
      visCard.innerHTML = `
        <div class="flex items-center gap-2.5 min-w-0">
          <span class="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center text-emerald-400 text-xs shrink-0">
            <i class="fa-solid fa-eye"></i>
          </span>
          <div class="min-w-0">
            <div class="flex items-center gap-1.5">
              <span id="szVisQuotaVal" class="text-xs font-black font-mono text-emerald-400 leading-none">2/2</span>
              <span id="szVisQuotaLbl" class="text-[10px] font-mono font-bold text-white truncate">Vision Request</span>
            </div>
            <p id="szVisSubNote" class="text-[8px] font-mono text-gray-400 truncate mt-1">Reset 00:00 WIB • Terpotong saat analisa chart vision</p>
          </div>
        </div>
        <div class="flex flex-col items-end gap-1 shrink-0">
          <span id="szVisPlanBadge" class="text-[8px] font-mono font-extrabold px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">TRIAL</span>
          <span id="szVisCountdown" class="lux-cd-badge text-[8px]"><i class="fa-regular fa-clock"></i> 07h 00j</span>
        </div>
      `;
      visHost.prepend(visCard);
    }
  }

  function refreshQuotaUI() {
    const user = getCurrentUser();
    const lang = getLang();
    const t = HUD_I18N[lang] || HUD_I18N.id;

    // Update elemen di Tab Signal Z
    const sigVal = document.getElementById('szSigQuotaVal');
    const sigLbl = document.getElementById('szSigQuotaLbl');
    const sigNote = document.getElementById('szSigSubNote');
    const sigPlan = document.getElementById('szSigPlanBadge');

    if (sigVal) {
      sigVal.textContent = `${user.sigRemaining}/${user.sigMax}`;
      sigVal.className = `text-xs font-black font-mono leading-none ${user.sigRemaining > 0 ? 'text-sky-400' : 'text-red-400'}`;
    }
    if (sigLbl) sigLbl.textContent = t.sigReq;
    if (sigNote) sigNote.textContent = t.sigNote;
    if (sigPlan) sigPlan.textContent = user.plan;

    // Update elemen di Tab Vision Z
    const visVal = document.getElementById('szVisQuotaVal');
    const visLbl = document.getElementById('szVisQuotaLbl');
    const visNote = document.getElementById('szVisSubNote');
    const visPlan = document.getElementById('szVisPlanBadge');

    if (visVal) {
      visVal.textContent = `${user.visRemaining}/${user.visMax}`;
      visVal.className = `text-xs font-black font-mono leading-none ${user.visRemaining > 0 ? 'text-emerald-400' : 'text-red-400'}`;
    }
    if (visLbl) visLbl.textContent = t.visReq;
    if (visNote) visNote.textContent = t.visNote;
    if (visPlan) visPlan.textContent = user.plan;
  }

  function updateCountdown() {
    const user = getCurrentUser();
    const lang = getLang();
    const t = HUD_I18N[lang] || HUD_I18N.id;

    const badges = [
      document.getElementById('szSigCountdown'),
      document.getElementById('szVisCountdown')
    ].filter(Boolean);

    if (!badges.length) return;

    const diff = user.expiresAt - Date.now();
    if (diff <= 0) {
      badges.forEach((b) => {
        b.innerHTML = `<i class="fa-regular fa-clock"></i> ${t.expired}`;
        b.style.color = '#f87171';
        b.style.borderColor = 'rgba(248, 113, 113, 0.4)';
      });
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

    badges.forEach((b) => {
      b.innerHTML = `<i class="fa-regular fa-clock"></i> ${str}`;
    });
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
    mountPerTabQuotaCards();
    refreshQuotaUI();
    updateCountdown();
    hookSignalAndVisionButtons();
    syncMissedTradesOnBrowserResume();

    setInterval(() => {
      enhanceLoginCardUI();
      mountPerTabQuotaCards();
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
