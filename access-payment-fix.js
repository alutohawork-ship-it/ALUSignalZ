// access-payment-fix.js — Unified Login/Register, Tiered Trial (3-3-2-2-1-1-1) & Unlimited Weekly/Monthly/Lifetime, Admin Config & Payment Review
(function () {
  if (window.__SZ_ACCESS_CORE_INIT__) return;
  window.__SZ_ACCESS_CORE_INIT__ = true;

  const DAY_MS = 24 * 60 * 60 * 1000;
  const ADMIN_ACCESS_CODE = 'KMZWAY87AA';

  const PLAN_RANK = {
    TRIAL: 1,
    WEEKLY: 2,
    MONTHLY: 3,
    LIFETIME: 4
  };

  const DEFAULT_ADMIN_CFG = {
    waNumber: '',
    qrisDataUrl: '',
    bankNameAcc: '',
    bankHolderName: '',
    ewalletInfo: '',
    ewalletHolderName: '',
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
    'KMZWAY87AA': 'LIFETIME',
    'ALU2026': 'LIFETIME',
    'ALULIFETIME': 'LIFETIME',
    'SIGNALZVIP': 'LIFETIME',
    'ALUMONTHLY': 'MONTHLY',
    'ALUWEEKLY': 'WEEKLY'
  };

  const PLAN_QUOTAS = {
    TRIAL:    { days: 7,     unlimited: false, sigMax: 3,      visMax: 3,      botMax: 3 },
    WEEKLY:   { days: 7,     unlimited: true,  sigMax: 999999, visMax: 999999, botMax: 999999 },
    MONTHLY:  { days: 30,    unlimited: true,  sigMax: 999999, visMax: 999999, botMax: 999999 },
    LIFETIME: { days: 36500, unlimited: true,  sigMax: 999999, visMax: 999999, botMax: 999999 }
  };

  function isUnlimitedPlan(planKey) {
    const clean = String(planKey || '').toUpperCase();
    return clean === 'WEEKLY' || clean === 'MONTHLY' || clean === 'LIFETIME';
  }

  // =========================================================================
  // 1. HELPER KOMPRESI GAMBAR & PENGATURAN PEMBAYARAN ADMIN
  // =========================================================================
  function compressImageFile(file, maxWidth = 560, quality = 0.84) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const rawUrl = String(ev.target?.result || '');
        const img = new Image();
        img.onload = () => {
          const scale = img.width > maxWidth ? maxWidth / img.width : 1;
          const w = Math.round(img.width * scale);
          const h = Math.round(img.height * scale);
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = () => resolve(rawUrl);
        img.src = rawUrl;
      };
      reader.onerror = () => resolve('');
      reader.readAsDataURL(file);
    });
  }

  function getAdminPaymentConfig() {
    try {
      const saved = JSON.parse(localStorage.getItem('sz_admin_payment_cfg') || 'null');
      if (saved && typeof saved === 'object') {
        return {
          waNumber: String(saved.waNumber || '').replace(/[^0-9]/g, ''),
          qrisDataUrl: saved.qrisDataUrl || '',
          bankNameAcc: saved.bankNameAcc || saved.bankInfo || '',
          bankHolderName: saved.bankHolderName || '',
          ewalletInfo: saved.ewalletInfo || '',
          ewalletHolderName: saved.ewalletHolderName || '',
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

  function getPaymentSubmissions() {
    try {
      const list = JSON.parse(localStorage.getItem('sz_payment_submissions') || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) {
      return [];
    }
  }

  function savePaymentSubmission(entry) {
    const list = getPaymentSubmissions();
    list.unshift(entry);
    localStorage.setItem('sz_payment_submissions', JSON.stringify(list.slice(0, 30)));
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

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // =========================================================================
  // 2. HELPERS COOKIE, BAHASA, WAKTU WIB & KUOTA BERTINGKAT TRIAL
  // =========================================================================
  function getCookie(name) {
    const m = document.cookie.match(new RegExp('(^| )' + name + '=([^;]+)'));
    return m ? decodeURIComponent(m[2]) : null;
  }

  function setCookie(name, val) {
    document.cookie = name + '=' + encodeURIComponent(val) + '; Path=/; Max-Age=2592000; SameSite=Lax';
  }

  function clearSessionCookies() {
    ['sz_sig_quota', 'sz_vis_quota', 'sz_bot_quota', 'sz_expires', 'sz_plan', 'sz_topup_ts'].forEach((name) => {
      document.cookie = name + '=; Path=/; Max-Age=0; SameSite=Lax';
    });
  }

  function getTodayWIB(dateObj = new Date()) {
    return dateObj.toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
  }

  function parseWIBDateUTC(ymdStr) {
    const m = String(ymdStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (!m) return null;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  }

  function getTrialDayAndQuota(trialStartDateWIB) {
    const todayStr = getTodayWIB();
    const startUTC = parseWIBDateUTC(trialStartDateWIB) ?? parseWIBDateUTC(todayStr);
    const todayUTC = parseWIBDateUTC(todayStr);
    const diffDays = Math.max(0, Math.floor((todayUTC - startUTC) / DAY_MS));
    const dayNumber = diffDays + 1; // Hari ke-1 s/d ke-7

    let dailyLimit = 0;
    if (dayNumber <= 2) {
      dailyLimit = 3; // Hari 1-2: 3x per hari per signal
    } else if (dayNumber <= 4) {
      dailyLimit = 2; // Hari 3-4: 2x per hari per signal
    } else if (dayNumber <= 7) {
      dailyLimit = 1; // Hari 5-7: 1x per hari per signal
    } else {
      dailyLimit = 0; // Lewat 7 hari: habis
    }

    // Berakhir pada pukul 23:59:59 WIB hari ke-7 (16:59:59 UTC hari ke-7)
    const endOfDay7UTC = startUTC + 6 * DAY_MS + (16 * 3600 + 59 * 60 + 59) * 1000;

    return {
      dayNumber,
      dailyLimit,
      expired: dayNumber > 7 || Date.now() > endOfDay7UTC,
      expiresAt: endOfDay7UTC
    };
  }

  function getNowTimestampWIB() {
    return new Date().toLocaleString('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    }) + ' WIB';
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
  // 3. DETEKSI AKURAT TIER PAKET (LIFETIME / MONTHLY / WEEKLY / TRIAL)
  // =========================================================================
  function parseExpiryTimestamp(rawExp) {
    if (!rawExp) return null;
    if (typeof rawExp === 'number' && Number.isFinite(rawExp)) {
      return rawExp > 1e12 ? rawExp : rawExp * 1000;
    }
    const str = String(rawExp).trim();
    const dmy = str.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (dmy) {
      const ts = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]), 23, 59, 59).getTime();
      if (Number.isFinite(ts)) return ts;
    }
    const parsed = Date.parse(str);
    return Number.isFinite(parsed) ? parsed : null;
  }

  function classifyPlanFromTextAndExpiry(rawText, rawExpiry) {
    const t = String(rawText || '').toUpperCase();
    const expTs = parseExpiryTimestamp(rawExpiry);

    if (expTs && expTs > Date.now() + 365 * DAY_MS) {
      return { plan: 'LIFETIME', expiresAt: expTs };
    }

    if (
      t.includes('LIFE') ||
      t.includes('VIP') ||
      t.includes('ADMIN') ||
      t.includes('PERMANEN') ||
      t.includes('SELAMANYA')
    ) {
      return { plan: 'LIFETIME', expiresAt: expTs || (Date.now() + 36500 * DAY_MS) };
    }

    if (t.includes('MONTH') || t.includes('BULAN') || t.includes('30 HARI') || t.includes('30 DAY')) {
      return { plan: 'MONTHLY', expiresAt: expTs || (Date.now() + 30 * DAY_MS) };
    }

    if (t.includes('WEEK') || t.includes('MINGGU') || t.includes('7 HARI') || t.includes('7 DAY')) {
      return { plan: 'WEEKLY', expiresAt: expTs || (Date.now() + 7 * DAY_MS) };
    }

    if (t.includes('TRIAL') || t.includes('FREE') || t.includes('GRATIS') || t.includes('3 HARI')) {
      return { plan: 'TRIAL', expiresAt: expTs || (Date.now() + 7 * DAY_MS) };
    }

    return null;
  }

  function buildUserRecord(email, planKey, options = {}) {
    const cleanEmail = String(email || 'trader@signalz.app').trim().toLowerCase();
    const cleanPlan = PLAN_QUOTAS[planKey] ? planKey : 'TRIAL';
    const spec = PLAN_QUOTAS[cleanPlan];
    const unlimited = isUnlimitedPlan(cleanPlan);
    const existing = options.existing || null;
    const samePlan = existing && existing.plan === cleanPlan;

    if (unlimited) {
      const defaultExp = cleanPlan === 'LIFETIME'
        ? Date.now() + 36500 * DAY_MS
        : Date.now() + spec.days * DAY_MS;

      return {
        email: cleanEmail,
        name: (options.name || existing?.name || cleanEmail.split('@')[0]).trim(),
        plan: cleanPlan,
        sigMax: 999999,
        visMax: 999999,
        botMax: 999999,
        sigRemaining: 999999,
        visRemaining: 999999,
        botRemaining: 999999,
        expiresAt: options.expiresAt || (samePlan && existing?.expiresAt ? existing.expiresAt : defaultExp),
        lastQuotaDate: getTodayWIB(),
        isRegistered: true,
        adminAssigned: Boolean(options.adminAssigned || existing?.adminAssigned)
      };
    }

    // Skema TRIAL 7 Hari: Hari 1-2 = 3/hr, Hari 3-4 = 2/hr, Hari 5-7 = 1/hr per signal
    let trialStartDateWIB = options.trialStartDateWIB || (samePlan ? existing?.trialStartDateWIB : null);
    if (!trialStartDateWIB) {
      if (samePlan && Number.isFinite(existing?.expiresAt)) {
        const inferredStart = new Date(existing.expiresAt - 6 * DAY_MS);
        const todayStr = getTodayWIB();
        const infStr = getTodayWIB(inferredStart);
        trialStartDateWIB = infStr <= todayStr ? infStr : todayStr;
      } else {
        trialStartDateWIB = getTodayWIB();
      }
    }

    const trialState = getTrialDayAndQuota(trialStartDateWIB);
    const dailyMax = trialState.dailyLimit;
    const todayWIB = getTodayWIB();
    const isSameDay = samePlan && existing?.lastQuotaDate === todayWIB;

    return {
      email: cleanEmail,
      name: (options.name || existing?.name || cleanEmail.split('@')[0]).trim(),
      plan: 'TRIAL',
      trialStartDateWIB,
      trialDay: trialState.dayNumber,
      sigMax: dailyMax,
      visMax: dailyMax,
      botMax: dailyMax,
      sigRemaining: isSameDay && Number.isFinite(existing.sigRemaining)
        ? Math.min(existing.sigRemaining, dailyMax)
        : dailyMax,
      visRemaining: isSameDay && Number.isFinite(existing.visRemaining)
        ? Math.min(existing.visRemaining, dailyMax)
        : dailyMax,
      botRemaining: isSameDay && Number.isFinite(existing.botRemaining)
        ? Math.min(existing.botRemaining, dailyMax)
        : dailyMax,
      expiresAt: options.expiresAt || trialState.expiresAt,
      lastQuotaDate: todayWIB,
      isRegistered: true,
      adminAssigned: Boolean(options.adminAssigned || existing?.adminAssigned)
    };
  }

  function scanStorageForEmailTier(targetEmail) {
    const clean = String(targetEmail || '').trim().toLowerCase();
    if (!clean || !clean.includes('@')) return null;

    let best = null;

    function considerCandidate(rawLabel, rawExp, rawName, isExplicitAdmin) {
      const classified = classifyPlanFromTextAndExpiry(rawLabel, rawExp);
      if (!classified) return;
      if (!best || isExplicitAdmin || PLAN_RANK[classified.plan] > PLAN_RANK[best.plan]) {
        best = {
          plan: classified.plan,
          expiresAt: classified.expiresAt,
          name: rawName || null,
          adminAssigned: Boolean(isExplicitAdmin)
        };
      }
    }

    function walkNode(node, depth = 0) {
      if (!node || depth > 5) return;
      if (Array.isArray(node)) {
        node.forEach((item) => walkNode(item, depth + 1));
        return;
      }
      if (typeof node !== 'object') return;

      Object.keys(node).forEach((k) => {
        if (k.trim().toLowerCase() === clean) {
          const val = node[k];
          if (typeof val === 'string') {
            considerCandidate(val, null, null, true);
          } else if (val && typeof val === 'object') {
            const label = [
              val.plan, val.tier, val.package, val.paket, val.status,
              val.type, val.role, val.membership, val.level, val.access,
              val.isLifetime || val.lifetime ? 'LIFETIME' : ''
            ].filter(Boolean).join(' ');
            const exp = val.expiresAt || val.expiry || val.expiredAt || val.expired || val.endDate || val.validUntil || val.sd;
            considerCandidate(label, exp, val.name || val.fullName, true);
          }
        }
      });

      const emField = node.email || node.userEmail || node.mail || node.username || node.user;
      if (emField && String(emField).trim().toLowerCase() === clean) {
        const label = [
          node.plan, node.tier, node.package, node.paket, node.status,
          node.type, node.role, node.membership, node.level, node.access,
          node.isLifetime || node.lifetime ? 'LIFETIME' : ''
        ].filter(Boolean).join(' ');
        const exp = node.expiresAt || node.expiry || node.expiredAt || node.expired || node.endDate || node.validUntil || node.sd;
        considerCandidate(label, exp, node.name || node.fullName, Boolean(node.adminAssigned || node.status));
      }

      Object.values(node).forEach((v) => {
        if (v && typeof v === 'object') walkNode(v, depth + 1);
      });
    }

    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || key.startsWith('sz_hist_bucket_') || key === 'sz_admin_payment_cfg' || key === 'sz_active_user') continue;
      try {
        const raw = localStorage.getItem(key);
        if (!raw || !raw.toLowerCase().includes(clean)) continue;
        const parsed = JSON.parse(raw);
        walkNode(parsed, 0);
      } catch (e) {}
    }

    return best;
  }

  function resolveUserForEmail(email, fallbackPlan = null, fallbackName = null) {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean) return null;

    const registry = getUsersRegistry();
    const regUser = registry[clean] || null;
    const storageMatch = scanStorageForEmailTier(clean);

    let chosenPlan = 'TRIAL';
    let chosenExp = null;
    let chosenName = fallbackName || storageMatch?.name || regUser?.name || clean.split('@')[0];
    let isAdmin = Boolean(storageMatch?.adminAssigned || regUser?.adminAssigned);

    if (storageMatch && regUser) {
      if (regUser.adminAssigned && !storageMatch.adminAssigned) {
        chosenPlan = regUser.plan;
        chosenExp = regUser.expiresAt;
      } else if (PLAN_RANK[storageMatch.plan] >= PLAN_RANK[regUser.plan]) {
        chosenPlan = storageMatch.plan;
        chosenExp = storageMatch.expiresAt || regUser.expiresAt;
      } else {
        chosenPlan = regUser.plan;
        chosenExp = regUser.expiresAt;
      }
    } else if (storageMatch) {
      chosenPlan = storageMatch.plan;
      chosenExp = storageMatch.expiresAt;
    } else if (regUser) {
      chosenPlan = regUser.plan;
      chosenExp = regUser.expiresAt;
    } else if (fallbackPlan && PLAN_QUOTAS[fallbackPlan]) {
      chosenPlan = fallbackPlan;
    }

    return buildUserRecord(clean, chosenPlan, {
      name: chosenName,
      expiresAt: chosenExp,
      existing: regUser,
      adminAssigned: isAdmin
    });
  }

  // =========================================================================
  // 4. USER REGISTRY & SINKRONISASI SESI LOGIN / ADMIN
  // =========================================================================
  function getUsersRegistry() {
    try {
      return JSON.parse(localStorage.getItem('sz_users_registry') || '{}');
    } catch (e) {
      return {};
    }
  }

  function syncUserToNativeAuth(user) {
    if (!user || !user.email) return;
    const isLife = user.plan === 'LIFETIME';
    const isPaid = isUnlimitedPlan(user.plan);
    const patched = {
      email: user.email,
      name: user.name || user.email.split('@')[0],
      plan: user.plan,
      tier: user.plan,
      package: user.plan,
      paket: user.plan,
      status: isLife ? 'LIFETIME' : user.plan,
      isLifetime: isLife,
      lifetime: isLife,
      active: true,
      paid: isPaid,
      sigQuota: user.sigRemaining,
      visQuota: user.visRemaining,
      botQuota: user.botRemaining,
      expiresAt: user.expiresAt
    };

    try {
      const cur = JSON.parse(localStorage.getItem('alu_current_user') || '{}');
      localStorage.setItem('alu_current_user', JSON.stringify(Object.assign({}, cur, patched)));
    } catch (e) {}

    ['alu_users', 'registeredClients', 'alu_clients'].forEach((storageKey) => {
      try {
        const raw = JSON.parse(localStorage.getItem(storageKey) || 'null');
        if (Array.isArray(raw)) {
          const idx = raw.findIndex((u) => u && String(u.email || '').toLowerCase() === user.email);
          if (idx >= 0) {
            const oldClassified = classifyPlanFromTextAndExpiry(
              `${raw[idx].plan || ''} ${raw[idx].status || ''} ${raw[idx].package || ''}`,
              raw[idx].expiresAt || raw[idx].expiry
            );
            if (!oldClassified || PLAN_RANK[user.plan] >= PLAN_RANK[oldClassified.plan] || user.adminAssigned) {
              raw[idx] = Object.assign({}, raw[idx], patched);
            }
          } else {
            raw.push(patched);
          }
          localStorage.setItem(storageKey, JSON.stringify(raw));
        } else if (raw && typeof raw === 'object') {
          const prev = raw[user.email] || {};
          const oldClassified = classifyPlanFromTextAndExpiry(
            `${prev.plan || ''} ${prev.status || ''} ${prev.package || ''}`,
            prev.expiresAt || prev.expiry
          );
          if (!oldClassified || PLAN_RANK[user.plan] >= PLAN_RANK[oldClassified.plan] || user.adminAssigned) {
            raw[user.email] = Object.assign({}, prev, patched);
          }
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
    syncUserToNativeAuth(user);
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
            const pStr = [
              obj.plan, obj.tier, obj.package, obj.paket, obj.type, obj.status,
              obj.isLifetime || obj.lifetime ? 'LIFETIME' : ''
            ].filter(Boolean).join(' ');
            const cls = classifyPlanFromTextAndExpiry(pStr, obj.expiresAt || obj.expiry);
            if (cls) plan = cls.plan;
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

    const activeEmail = detected.email || (user && user.email ? user.email.toLowerCase() : null);

    if (activeEmail) {
      const resolved = resolveUserForEmail(activeEmail, detected.plan || user?.plan || 'TRIAL', detected.name || user?.name);
      if (!user || (user.email || '').toLowerCase() !== activeEmail) {
        user = resolved;
        switchHistoryForEmail(activeEmail);
      } else if (resolved && PLAN_RANK[resolved.plan] > PLAN_RANK[user.plan]) {
        user = resolved;
      }
    }

    if (!user) return null;

    const cookiePlan = (getCookie('sz_plan') || '').toUpperCase();
    const cookieExp = Number(getCookie('sz_expires'));
    const cookieTopup = getCookie('sz_topup_ts');

    if (cookieTopup && user.lastTopupTs !== cookieTopup && cookiePlan && PLAN_QUOTAS[cookiePlan]) {
      user.lastTopupTs = cookieTopup;
      if (PLAN_RANK[cookiePlan] >= PLAN_RANK[user.plan]) {
        user = buildUserRecord(user.email, cookiePlan, {
          name: user.name,
          expiresAt: Number.isFinite(cookieExp) && cookieExp > 0 ? cookieExp : undefined,
          existing: user
        });
      }
    }

    // Evaluasi ulang aturan kuota terkini (Weekly/Monthly/Lifetime = Unlimited, Trial = 3-3-2-2-1-1-1)
    user = buildUserRecord(user.email, user.plan, {
      name: user.name,
      expiresAt: user.expiresAt,
      trialStartDateWIB: user.trialStartDateWIB,
      existing: user,
      adminAssigned: user.adminAssigned
    });

    saveUser(user, registry);
    return user;
  }

  function applyPlanToCurrentUser(planKey, customEmail, customName, isAdminAction = false) {
    const cleanPlan = PLAN_QUOTAS[planKey] ? planKey : 'TRIAL';
    const registry = getUsersRegistry();
    const cur = JSON.parse(localStorage.getItem('sz_active_user') || 'null');
    const email = (customEmail || cur?.email || 'trader@signalz.app').trim().toLowerCase();
    const name = (customName || cur?.name || email.split('@')[0]).trim();

    const updated = buildUserRecord(email, cleanPlan, {
      name,
      trialStartDateWIB: cleanPlan === 'TRIAL' ? getTodayWIB() : undefined,
      adminAssigned: isAdminAction
    });

    if (isAdminAction && cur && cur.email && cur.email.toLowerCase() !== email) {
      registry[email] = updated;
      localStorage.setItem('sz_users_registry', JSON.stringify(registry));
      syncUserToNativeAuth(updated);
      return updated;
    }

    saveUser(updated, registry);
    switchHistoryForEmail(email);
    refreshHomeQuotaUI();
    return updated;
  }

  // =========================================================================
  // 5. SINKRONISASI DAFTAR KLIEN ADMIN & FORM PENDAFTARAN ADMIN
  // =========================================================================
  function syncAdminClientListToRegistry() {
    const registry = getUsersRegistry();
    let changed = false;

    document.querySelectorAll('div, li').forEach((row) => {
      if (row.closest('#mainApp')) return;
      const txt = (row.textContent || '').trim();
      if (!txt.includes('@') || !txt.toUpperCase().includes('STATUS:')) return;
      if (txt.length > 220) return;

      const emailMatch = txt.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
      if (!emailMatch) return;
      const email = emailMatch[1].toLowerCase();

      const statusPart = txt.slice(txt.toUpperCase().indexOf('STATUS:'));
      const cls = classifyPlanFromTextAndExpiry(statusPart, statusPart);
      if (!cls) return;

      const prev = registry[email];
      if (!prev || prev.plan !== cls.plan) {
        registry[email] = buildUserRecord(email, cls.plan, {
          expiresAt: cls.expiresAt,
          existing: prev,
          adminAssigned: true
        });
        changed = true;
      }
    });

    if (changed) {
      localStorage.setItem('sz_users_registry', JSON.stringify(registry));
    }
  }

  function hookAdminDashboardClientForm() {
    const saveClientBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      !b.closest('#mainApp') && /SIMPAN\s*&\s*DAFTARKAN\s*KLIEN/i.test((b.textContent || '').trim())
    );
    if (!saveClientBtn || saveClientBtn.dataset.szAdminClientHooked) return;
    saveClientBtn.dataset.szAdminClientHooked = '1';

    saveClientBtn.addEventListener(
      'click',
      () => {
        const container = saveClientBtn.closest('div') || document.body;
        const emailInp = container.querySelector('input[type="email"], input[placeholder*="@"], input');
        const planSel = container.querySelector('select');
        const rawEmail = (emailInp?.value || '').trim().toLowerCase();
        if (!rawEmail || !rawEmail.includes('@')) return;

        const optText = planSel
          ? `${planSel.value || ''} ${planSel.options[planSel.selectedIndex]?.text || ''}`
          : 'TRIAL';
        const cls = classifyPlanFromTextAndExpiry(optText, null) || { plan: 'TRIAL', expiresAt: Date.now() + 7 * DAY_MS };

        const registry = getUsersRegistry();
        const rec = buildUserRecord(rawEmail, cls.plan, {
          expiresAt: cls.expiresAt,
          trialStartDateWIB: cls.plan === 'TRIAL' ? getTodayWIB() : undefined,
          adminAssigned: true
        });
        registry[rawEmail] = rec;
        localStorage.setItem('sz_users_registry', JSON.stringify(registry));
        syncUserToNativeAuth(rec);

        setTimeout(syncAdminClientListToRegistry, 300);
      },
      true
    );
  }

  function hookLogoutCleanup() {
    document.addEventListener(
      'click',
      (e) => {
        const btn = e.target.closest('button');
        if (!btn) return;
        const label = (btn.textContent || '').trim().toUpperCase();
        if (label === 'LOGOUT' || label === 'KELUAR') {
          localStorage.removeItem('sz_active_user');
          clearSessionCookies();
        }
      },
      true
    );
  }

  // =========================================================================
  // 6. MENYATUKAN LOGIN & REGISTRASI DI LAYAR LOGIN LUAR BAWAAN
  // =========================================================================
  function findNativeLoginElements() {
    const loginView =
      document.getElementById('loginView') ||
      document.getElementById('loginScreen') ||
      document.getElementById('authScreen') ||
      Array.from(document.querySelectorAll('div, section')).find((el) => {
        if (el.closest('#mainApp')) return false;
        const inp = el.querySelector('input');
        const btns = el.querySelectorAll('button');
        return inp && btns.length >= 1 && btns.length <= 4 && el.offsetHeight > 220 && el.offsetHeight < 750;
      });

    if (!loginView) return null;

    const inp = loginView.querySelector('input');
    if (!inp) return { loginView, card: loginView, input: null };

    let card = inp.parentElement;
    while (card && card !== loginView) {
      if (card.querySelectorAll('button').length >= 1 && card.offsetWidth > 240) break;
      card = card.parentElement;
    }
    return { loginView, card: card || loginView, input: inp };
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
          ? 'Free Trial (7 Days: D1-2 3x/day, D3-4 2x/day, D5-7 1x/day - Free)'
          : 'Free Trial (7 Hari: H1-2 3x/hr, H3-4 2x/hr, H5-7 1x/hr - Gratis)'
      },
      {
        val: 'WEEKLY',
        label: lang === 'en'
          ? `Weekly Access ∞ (7 Days • Unlimited - ${formatDualPrice(cfg.prices.WEEKLY)})`
          : `Weekly Access ∞ (7 Hari • Unlimited - ${formatDualPrice(cfg.prices.WEEKLY)})`
      },
      {
        val: 'MONTHLY',
        label: lang === 'en'
          ? `Monthly Access ∞ (30 Days • Unlimited - ${formatDualPrice(cfg.prices.MONTHLY)})`
          : `Monthly Access ∞ (30 Hari • Unlimited - ${formatDualPrice(cfg.prices.MONTHLY)})`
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

  function enterMainAppFromCustomAuth(loginView) {
    if (loginView) {
      loginView.classList.add('hidden');
      loginView.style.display = 'none';
    }
    const mainApp = document.getElementById('mainApp');
    if (mainApp) {
      mainApp.classList.remove('hidden');
      if (mainApp.style.display === 'none') mainApp.style.display = '';
    }
    if (typeof window.luxSwitchTab === 'function') {
      try { window.luxSwitchTab('home'); } catch (e) {}
    }
  }

  function mountUnifiedLoginAndRegister() {
    const found = findNativeLoginElements();
    if (!found || !found.card) return;

    const { loginView, card, input } = found;
    if (card.querySelector('#szUnifiedAuthTabs')) return;

    const nativeFormEls = [];
    Array.from(card.children).forEach((child) => {
      if (child.querySelector('input, button') || child.tagName === 'INPUT' || child.tagName === 'BUTTON' || child.tagName === 'FORM') {
        nativeFormEls.push(child);
      }
    });

    if (input && !input.placeholder) {
      input.placeholder = 'Masukkan email terdaftar atau kode akses...';
    }

    const tabWrap = document.createElement('div');
    tabWrap.id = 'szUnifiedAuthTabs';
    tabWrap.className = 'grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-darkbg border border-panelborder my-3';
    tabWrap.innerHTML = `
      <button type="button" id="szUniTabLogin" class="py-2 rounded-lg text-[10px] font-mono font-extrabold bg-amber-500 text-black transition" data-sz-id="LOGIN AKSES" data-sz-en="ACCESS LOGIN">LOGIN AKSES</button>
      <button type="button" id="szUniTabReg" class="py-2 rounded-lg text-[10px] font-mono font-extrabold text-gray-400 hover:text-white transition" data-sz-id="REGISTRASI PESERTA" data-sz-en="PARTICIPANT REGISTER">REGISTRASI PESERTA</button>
    `;

    const regBox = document.createElement('form');
    regBox.id = 'szUnifiedRegisterForm';
    regBox.className = 'hidden space-y-2.5 text-left mt-2';
    regBox.innerHTML = `
      <div id="szRegInlineAlert" class="hidden rounded-lg px-3 py-2 text-[10px] font-mono border"></div>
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
      <button type="submit" class="w-full py-3 rounded-xl bg-gradient-to-r from-sky-500 to-blue-600 hover:from-sky-400 hover:to-blue-500 text-white font-mono font-extrabold text-xs tracking-wider shadow-lg transition" data-sz-id="DAFTAR & MASUK" data-sz-en="REGISTER & ENTER">
        DAFTAR & MASUK
      </button>
    `;

    if (nativeFormEls.length > 0) {
      card.insertBefore(tabWrap, nativeFormEls[0]);
      card.insertBefore(regBox, nativeFormEls[0]);
    } else {
      card.appendChild(tabWrap);
      card.appendChild(regBox);
    }

    refreshOuterPlanSelectOptions();

    const tabLoginBtn = document.getElementById('szUniTabLogin');
    const tabRegBtn = document.getElementById('szUniTabReg');

    function switchCardMode(mode) {
      if (mode === 'REGISTER') {
        tabRegBtn.className = 'py-2 rounded-lg text-[10px] font-mono font-extrabold bg-sky-500 text-black transition';
        tabLoginBtn.className = 'py-2 rounded-lg text-[10px] font-mono font-extrabold text-gray-400 hover:text-white transition';
        regBox.classList.remove('hidden');
        nativeFormEls.forEach((el) => el.classList.add('hidden'));
      } else {
        tabLoginBtn.className = 'py-2 rounded-lg text-[10px] font-mono font-extrabold bg-amber-500 text-black transition';
        tabRegBtn.className = 'py-2 rounded-lg text-[10px] font-mono font-extrabold text-gray-400 hover:text-white transition';
        regBox.classList.add('hidden');
        nativeFormEls.forEach((el) => el.classList.remove('hidden'));
      }
    }

    tabLoginBtn.addEventListener('click', () => switchCardMode('LOGIN'));
    tabRegBtn.addEventListener('click', () => switchCardMode('REGISTER'));

    regBox.addEventListener('submit', (e) => {
      e.preventDefault();
      const lang = getLang();
      const alertEl = document.getElementById('szRegInlineAlert');
      const nameVal = (document.getElementById('szRegName').value || '').trim();
      const emailVal = (document.getElementById('szRegEmail').value || '').trim().toLowerCase();
      const chosenPlan = (document.getElementById('szRegPlan').value || 'TRIAL').toUpperCase();

      if (!emailVal || !emailVal.includes('@')) {
        alertEl.className = 'rounded-lg px-3 py-2 text-[10px] font-mono border border-red-500/40 bg-red-500/10 text-red-300';
        alertEl.textContent = lang === 'en' ? 'Please enter a valid active email.' : 'Masukkan alamat email aktif yang valid.';
        alertEl.classList.remove('hidden');
        return;
      }

      const existingResolved = resolveUserForEmail(emailVal, 'TRIAL', nameVal);
      if (existingResolved && PLAN_RANK[existingResolved.plan] > PLAN_RANK.TRIAL) {
        saveUser(existingResolved);
        switchHistoryForEmail(emailVal);
        refreshHomeQuotaUI();
        enterMainAppFromCustomAuth(loginView);
        return;
      }

      if (chosenPlan === 'TRIAL') {
        applyPlanToCurrentUser('TRIAL', emailVal, nameVal);
        enterMainAppFromCustomAuth(loginView);
      } else {
        applyPlanToCurrentUser('TRIAL', emailVal, nameVal);
        enterMainAppFromCustomAuth(loginView);
        openPaymentModal(chosenPlan);
      }
    });

    if (input) {
      const interceptLoginClick = (e) => {
        const val = (input.value || '').trim();
        const lower = val.toLowerCase();
        const upper = val.toUpperCase();
        if (!val) return;

        if (upper === ADMIN_ACCESS_CODE) {
          setTimeout(() => {
            syncAdminClientListToRegistry();
            hookAdminDashboardClientForm();
            mountAdminPaymentSettingsPanel();
          }, 200);
          return;
        }

        if (ADMIN_CODES[upper]) {
          e.preventDefault();
          e.stopImmediatePropagation();
          const plan = ADMIN_CODES[upper];
          applyPlanToCurrentUser(plan);
          enterMainAppFromCustomAuth(loginView);
          return;
        }

        if (lower.includes('@')) {
          const registry = getUsersRegistry();
          const storageMatch = scanStorageForEmailTier(lower);
          if (registry[lower] || storageMatch) {
            e.preventDefault();
            e.stopImmediatePropagation();
            const resolvedUser = resolveUserForEmail(lower);
            saveUser(resolvedUser, registry);
            switchHistoryForEmail(lower);
            refreshHomeQuotaUI();
            enterMainAppFromCustomAuth(loginView);
          }
        }
      };

      nativeFormEls.forEach((el) => {
        const btns = el.tagName === 'BUTTON' ? [el] : Array.from(el.querySelectorAll('button'));
        btns.forEach((btn) => {
          btn.addEventListener('click', interceptLoginClick, true);
        });
      });

      input.addEventListener(
        'keydown',
        (e) => {
          if (e.key === 'Enter') interceptLoginClick(e);
        },
        true
      );
    }
  }

  // =========================================================================
  // 7. ADMIN CONFIG: HANYA DI DALAM DASHBOARD PENDAFTARAN KLIEN (ADMIN)
  // =========================================================================
  function findAdminClientDashboardAnchor() {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    let node;
    let clientListTextEl = null;

    while ((node = walker.nextNode())) {
      const txt = (node.nodeValue || '').trim();
      if (/^Daftar\s*Klien\s*Terdaftar$/i.test(txt)) {
        const parent = node.parentElement;
        if (parent && !parent.closest('#mainApp')) {
          clientListTextEl = parent;
          break;
        }
      }
    }

    if (!clientListTextEl) return null;

    let cardEl = clientListTextEl.parentElement;
    while (cardEl && cardEl !== document.body) {
      if (
        cardEl.parentElement &&
        cardEl.parentElement.children.length >= 2 &&
        (cardEl.className || '').match(/rounded|border|bg-/)
      ) {
        return cardEl;
      }
      cardEl = cardEl.parentElement;
    }
    return null;
  }

  function renderAdminPaymentLiveReview(cfg) {
    const hasQris = Boolean(cfg.qrisDataUrl);
    const hasBank = Boolean(cfg.bankNameAcc || cfg.bankHolderName);
    const hasEwallet = Boolean(cfg.ewalletInfo);
    const hasCrypto = Boolean(cfg.cryptoWallet);

    const modeBadge = hasQris
      ? '<span class="px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40 text-[8.5px] font-bold">AKTIF: QRIS / QR + TRANSFER</span>'
      : '<span class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[8.5px] font-bold">TANPA QRIS → OTOMATIS BANK LOKAL</span>';

    return `
      <div class="rounded-xl bg-darkbg border border-sky-500/35 p-3 space-y-2 text-[9.5px] font-mono">
        <div class="flex items-center justify-between gap-2 border-b border-panelborder/70 pb-1.5">
          <span class="font-extrabold text-sky-400">HASIL REVIEW PENGATURAN PEMBAYARAN</span>
          ${modeBadge}
        </div>

        <div class="flex justify-between">
          <span class="text-gray-400">WA Konfirmasi Admin:</span>
          <span class="text-white font-bold">${cfg.waNumber ? '+' + escapeHtml(cfg.waNumber) : '<span class="text-red-400">Belum diisi</span>'}</span>
        </div>

        <div class="flex justify-between">
          <span class="text-gray-400">Tarif Paket:</span>
          <span class="text-amber-300 font-bold">W: ${formatPriceWithCurrency(cfg.prices.WEEKLY)} | M: ${formatPriceWithCurrency(cfg.prices.MONTHLY)} | L: ${formatPriceWithCurrency(cfg.prices.LIFETIME)}</span>
        </div>

        ${hasQris ? `
          <div class="pt-1.5 border-t border-panelborder/60 text-center space-y-1">
            <p class="text-[8.5px] text-sky-300 font-bold">PREVIEW GAMBAR QRIS / QR TERUPLOAD:</p>
            <img src="${cfg.qrisDataUrl}" class="max-h-36 mx-auto rounded-lg bg-white p-1 border border-panelborder">
          </div>
        ` : `
          <div class="px-2.5 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[9px]">
            Gambar QRIS tidak diupload — Klien akan langsung diarahkan ke <b>Transfer Bank Lokal</b> di bawah ini.
          </div>
        `}

        <div class="pt-1.5 border-t border-panelborder/60 space-y-1">
          <p class="text-[8.5px] text-emerald-400 font-bold">TRANSFER BANK LOKAL:</p>
          <p class="text-white">Rekening: <b>${hasBank ? escapeHtml(cfg.bankNameAcc || '-') : '<span class="text-gray-500">Belum diatur</span>'}</b></p>
          <p class="text-white">Atas Nama: <b>${cfg.bankHolderName ? escapeHtml(cfg.bankHolderName) : '<span class="text-gray-500">Belum diatur</span>'}</b></p>
        </div>

        ${hasEwallet ? `
          <div class="pt-1 border-t border-panelborder/60">
            <p class="text-gray-300"><span class="text-sky-400 font-bold">E-Wallet:</span> ${escapeHtml(cfg.ewalletInfo)} ${cfg.ewalletHolderName ? `(a.n. ${escapeHtml(cfg.ewalletHolderName)})` : ''}</p>
          </div>
        ` : ''}

        ${hasCrypto ? `
          <div class="pt-1 border-t border-panelborder/60">
            <p class="text-gray-300 break-all"><span class="text-amber-400 font-bold">Crypto Wallet:</span> ${escapeHtml(cfg.cryptoWallet)}</p>
          </div>
        ` : ''}
      </div>
    `;
  }

  function renderAdminClientSubmissionsReview() {
    const subs = getPaymentSubmissions();
    if (!subs.length) {
      return `<p class="text-[9px] font-mono text-gray-500 italic">Belum ada upload bukti pembayaran dari peserta.</p>`;
    }

    return subs.map((s, idx) => `
      <div class="rounded-xl bg-darkbg border border-panelborder p-2.5 space-y-1.5 text-[9.5px] font-mono">
        <div class="flex items-center justify-between gap-2">
          <span class="font-bold text-white truncate">${escapeHtml(s.userEmail || '-')}</span>
          <span class="text-[8px] px-1.5 py-0.5 rounded ${s.approved ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}">
            ${s.approved ? 'DISETUJUI' : 'MENUNGGU'}
          </span>
        </div>
        <p class="text-amber-300 font-bold">Paket ${escapeHtml(s.plan)} • ${escapeHtml(s.amountText)}</p>
        <p class="text-gray-300">Rek/Wallet Pengirim: <b class="text-white">${escapeHtml(s.senderAccount || '-')}</b></p>
        <p class="text-gray-300">Atas Nama: <b class="text-white">${escapeHtml(s.senderName || '-')}</b></p>
        <p class="text-[8.5px] text-gray-500">${escapeHtml(s.uploadedAt || '')}</p>
        ${s.proofDataUrl ? `<img src="${s.proofDataUrl}" class="max-h-32 rounded-lg border border-panelborder mt-1">` : ''}
        <div class="flex gap-1.5 pt-1">
          <button type="button" data-approve-sub="${idx}" class="flex-1 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-bold text-[8.5px]">
            SETUJUI & AKTIFKAN PAKET
          </button>
          <button type="button" data-del-sub="${idx}" class="px-2.5 py-1.5 rounded-lg bg-red-500/15 border border-red-500/35 text-red-300 font-bold text-[8.5px]">
            Hapus
          </button>
        </div>
      </div>
    `).join('');
  }

  function mountAdminPaymentSettingsPanel() {
    const wrongCard = document.querySelector('#mainApp #szAdminPaymentSettingsCard');
    if (wrongCard) wrongCard.remove();

    const clientListCard = findAdminClientDashboardAnchor();
    if (!clientListCard || !clientListCard.parentElement) return;
    if (clientListCard.parentElement.querySelector('#szAdminPaymentSettingsCard')) return;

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
          <input type="tel" id="admWaNumberInp" value="${escapeHtml(cfg.waNumber)}" placeholder="Contoh: 6281234567890" class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-amber-400 text-white outline-none">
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
        <label class="block text-gray-300 font-bold">UPLOAD GAMBAR QRIS / QR WALLET (OPSIONAL)</label>
        <p class="text-[8.5px] text-gray-400">Jika kosong / tidak upload QRIS, halaman pembayaran klien otomatis memakai Metode Transfer Bank Lokal di bawah.</p>
        <div class="flex items-center gap-2">
          <input type="file" id="admQrisFileInp" accept="image/*" class="hidden">
          <button type="button" id="admPickQrisBtn" class="px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-300 hover:bg-sky-500/25 font-bold">
            <i class="fa-solid fa-qrcode mr-1"></i> Upload Gambar QRIS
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
        <p class="text-emerald-400 font-bold">METODE TRANSFER BANK LOKAL (OTOMATIS AKTIF JIKA TANPA QRIS)</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label class="block text-gray-400 mb-0.5">Nama Bank & No. Rekening</label>
            <input type="text" id="admBankNameAccInp" value="${escapeHtml(cfg.bankNameAcc)}" placeholder="Contoh: BCA - 1234567890" class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-emerald-400 text-white outline-none">
          </div>
          <div>
            <label class="block text-gray-400 mb-0.5">Rekening Atas Nama</label>
            <input type="text" id="admBankHolderInp" value="${escapeHtml(cfg.bankHolderName)}" placeholder="Contoh: Alu Toha" class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder focus:border-emerald-400 text-white outline-none">
          </div>
        </div>
      </div>

      <div class="border-t border-panelborder/70 pt-2.5 space-y-2 text-[10px] font-mono">
        <p class="text-gray-300 font-bold">E-WALLET / WALLET CRYPTO (OPSIONAL)</p>
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label class="block text-gray-400 mb-0.5">E-Wallet & Nomor</label>
            <input type="text" id="admEwalletInfoInp" value="${escapeHtml(cfg.ewalletInfo)}" placeholder="Contoh: DANA / GoPay 0812xxxx" class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder text-white outline-none">
          </div>
          <div>
            <label class="block text-gray-400 mb-0.5">Atas Nama E-Wallet</label>
            <input type="text" id="admEwalletHolderInp" value="${escapeHtml(cfg.ewalletHolderName)}" placeholder="Contoh: Alu Toha" class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder text-white outline-none">
          </div>
        </div>
        <div>
          <label class="block text-gray-400 mb-0.5">Kode Wallet Crypto (USDT TRC20 / BEP20)</label>
          <input type="text" id="admCryptoWalletInp" value="${escapeHtml(cfg.cryptoWallet)}" placeholder="Contoh: USDT (TRC20): TDAkR3Uy..." class="w-full px-3 py-2 rounded-xl bg-darkbg border border-panelborder text-white outline-none">
        </div>
      </div>

      <button type="button" id="admSavePaymentCfgBtn" class="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black font-mono font-extrabold text-xs tracking-wider shadow-lg transition">
        SIMPAN PENGATURAN HARGA & PEMBAYARAN
      </button>
      <p id="admSaveFeedback" class="hidden text-[10px] font-mono text-emerald-400 text-center"></p>

      <div id="admLiveReviewBox" class="pt-1">${renderAdminPaymentLiveReview(cfg)}</div>

      <div class="border-t border-panelborder/70 pt-3 space-y-2">
        <div class="flex items-center justify-between">
          <span class="text-[10px] font-mono font-extrabold text-sky-400">REVIEW UPLOAD BUKTI PEMBAYARAN PESERTA</span>
          <button type="button" id="admRefreshSubsBtn" class="text-[9px] font-mono text-sky-300 underline">Refresh</button>
        </div>
        <div id="admClientSubmissionsBox" class="space-y-2">${renderAdminClientSubmissionsReview()}</div>
      </div>
    `;

    clientListCard.parentElement.insertBefore(card, clientListCard);

    let tempQrisDataUrl = cfg.qrisDataUrl || '';

    function readFormDraftCfg() {
      const rawWa = (document.getElementById('admWaNumberInp').value || '').replace(/[^0-9]/g, '');
      const cleanWa = rawWa.startsWith('0') ? '62' + rawWa.slice(1) : rawWa;
      return {
        waNumber: cleanWa,
        qrisDataUrl: tempQrisDataUrl,
        bankNameAcc: (document.getElementById('admBankNameAccInp').value || '').trim(),
        bankHolderName: (document.getElementById('admBankHolderInp').value || '').trim(),
        ewalletInfo: (document.getElementById('admEwalletInfoInp').value || '').trim(),
        ewalletHolderName: (document.getElementById('admEwalletHolderInp').value || '').trim(),
        cryptoWallet: (document.getElementById('admCryptoWalletInp').value || '').trim(),
        usdRate: Math.max(1000, Number(document.getElementById('admUsdRateInp').value) || 16200),
        prices: {
          TRIAL: 0,
          WEEKLY: Math.max(0, Number(document.getElementById('admPriceWeeklyInp').value) || 49000),
          MONTHLY: Math.max(0, Number(document.getElementById('admPriceMonthlyInp').value) || 149000),
          LIFETIME: Math.max(0, Number(document.getElementById('admPriceLifetimeInp').value) || 399000)
        }
      };
    }

    function updateLiveAdminReviewAndConversion() {
      const draft = readFormDraftCfg();
      const rate = draft.usdRate;
      document.getElementById('admConvWeekly').textContent = `Rp ${draft.prices.WEEKLY.toLocaleString('id-ID')} (~$${(draft.prices.WEEKLY / rate).toFixed(2)} USD)`;
      document.getElementById('admConvMonthly').textContent = `Rp ${draft.prices.MONTHLY.toLocaleString('id-ID')} (~$${(draft.prices.MONTHLY / rate).toFixed(2)} USD)`;
      document.getElementById('admConvLifetime').textContent = `Rp ${draft.prices.LIFETIME.toLocaleString('id-ID')} (~$${(draft.prices.LIFETIME / rate).toFixed(2)} USD)`;
      document.getElementById('admLiveReviewBox').innerHTML = renderAdminPaymentLiveReview(draft);
    }

    [
      'admWaNumberInp', 'admUsdRateInp', 'admPriceWeeklyInp', 'admPriceMonthlyInp',
      'admPriceLifetimeInp', 'admBankNameAccInp', 'admBankHolderInp',
      'admEwalletInfoInp', 'admEwalletHolderInp', 'admCryptoWalletInp'
    ].forEach((id) => {
      document.getElementById(id).addEventListener('input', updateLiveAdminReviewAndConversion);
    });

    const qrisInp = document.getElementById('admQrisFileInp');
    document.getElementById('admPickQrisBtn').addEventListener('click', () => qrisInp.click());

    qrisInp.addEventListener('change', async () => {
      const file = qrisInp.files && qrisInp.files[0];
      if (!file) return;
      tempQrisDataUrl = await compressImageFile(file, 520, 0.9);
      document.getElementById('admQrisPreviewImg').src = tempQrisDataUrl;
      document.getElementById('admQrisPreviewWrap').classList.remove('hidden');
      document.getElementById('admClearQrisBtn').classList.remove('hidden');
      updateLiveAdminReviewAndConversion();
    });

    document.getElementById('admClearQrisBtn').addEventListener('click', () => {
      tempQrisDataUrl = '';
      document.getElementById('admQrisPreviewImg').src = '';
      document.getElementById('admQrisPreviewWrap').classList.add('hidden');
      document.getElementById('admClearQrisBtn').classList.add('hidden');
      updateLiveAdminReviewAndConversion();
    });

    document.getElementById('admSavePaymentCfgBtn').addEventListener('click', () => {
      const nextCfg = readFormDraftCfg();
      saveAdminPaymentConfig(nextCfg);
      updateLiveAdminReviewAndConversion();
      const fb = document.getElementById('admSaveFeedback');
      fb.textContent = 'Pengaturan Harga, QRIS, Bank Lokal & Metode Pembayaran berhasil disimpan!';
      fb.classList.remove('hidden');
      setTimeout(() => fb.classList.add('hidden'), 3000);
    });

    document.getElementById('admRefreshSubsBtn').addEventListener('click', () => {
      document.getElementById('admClientSubmissionsBox').innerHTML = renderAdminClientSubmissionsReview();
    });

    document.getElementById('admClientSubmissionsBox').addEventListener('click', (e) => {
      const appBtn = e.target.closest('[data-approve-sub]');
      const delBtn = e.target.closest('[data-del-sub]');
      const subs = getPaymentSubmissions();
      if (appBtn) {
        const idx = Number(appBtn.dataset.approveSub);
        const item = subs[idx];
        if (item && item.userEmail) {
          item.approved = true;
          localStorage.setItem('sz_payment_submissions', JSON.stringify(subs));
          applyPlanToCurrentUser(item.plan, item.userEmail, item.senderName || item.userEmail.split('@')[0], true);
          document.getElementById('admClientSubmissionsBox').innerHTML = renderAdminClientSubmissionsReview();
        }
      } else if (delBtn) {
        const idx = Number(delBtn.dataset.delSub);
        subs.splice(idx, 1);
        localStorage.setItem('sz_payment_submissions', JSON.stringify(subs));
        document.getElementById('admClientSubmissionsBox').innerHTML = renderAdminClientSubmissionsReview();
      }
    });
  }

  // =========================================================================
  // 8. MODAL PAYMENT KLIEN (QRIS / FALLBACK BANK LOKAL + UPLOAD & REVIEW)
  // =========================================================================
  let selectedPaymentPlan = 'MONTHLY';
  let selectedPayCurrency = 'IDR';
  let uploadedProofDataUrl = '';
  let lastClientPaymentReview = null;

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

          <div id="szPayQrisBox" class="hidden pt-2 border-t border-panelborder/70 text-center space-y-1">
            <p class="text-[9px] font-bold text-sky-400">SCAN QRIS / QR PEMBAYARAN:</p>
            <img id="szPayQrisImg" src="" class="max-h-44 mx-auto rounded-xl bg-white p-1.5 border border-panelborder">
          </div>

          <div id="szPayLocalBankBox" class="hidden pt-2 border-t border-panelborder/70 space-y-1"></div>

          <div id="szPayMethodsBox" class="hidden pt-2 border-t border-panelborder/70 space-y-1.5 text-[9.5px]"></div>
        </div>

        <div class="rounded-xl bg-darkbg border border-sky-500/30 p-3 space-y-2.5 text-[10px] font-mono">
          <p class="text-[9.5px] font-extrabold text-sky-400">2. UPLOAD BUKTI PEMBAYARAN & DATA PENGIRIM</p>

          <div>
            <label class="block text-[9px] text-gray-400 font-bold mb-1">REKENING / WALLET PENGIRIM</label>
            <input type="text" id="szSenderAccInp" placeholder="Contoh: BCA 882019xxx / USDT TDAk..." class="w-full px-3 py-2 rounded-xl bg-[#0b0f17] border border-panelborder focus:border-sky-400 text-white outline-none">
          </div>

          <div>
            <label class="block text-[9px] text-gray-400 font-bold mb-1">REKENING ATAS NAMA</label>
            <input type="text" id="szSenderHolderInp" placeholder="Nama pemilik rekening / pengirim..." class="w-full px-3 py-2 rounded-xl bg-[#0b0f17] border border-panelborder focus:border-sky-400 text-white outline-none">
          </div>

          <div>
            <label class="block text-[9px] text-gray-400 font-bold mb-1">UPLOAD BUKTI TRANSFER / SCREENSHOT</label>
            <div class="flex items-center gap-2">
              <input type="file" id="szProofFileInp" accept="image/*" class="hidden">
              <button type="button" id="szPickProofBtn" class="px-3 py-2 rounded-xl bg-sky-500/20 border border-sky-500/40 text-sky-300 hover:bg-sky-500/30 font-bold">
                <i class="fa-solid fa-upload mr-1"></i> Upload Bukti Bayar
              </button>
              <span id="szProofFileName" class="text-[8.5px] text-gray-400 truncate max-w-[160px]">Belum ada file</span>
            </div>
          </div>

          <button type="button" id="szSubmitProofReviewBtn" class="w-full py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-black font-extrabold text-[10px] tracking-wider transition">
            PROSES & REVIEW UPLOAD PEMBAYARAN
          </button>
          <p id="szProofAlert" class="hidden text-[9px] text-red-400"></p>
        </div>

        <div id="szClientUploadReviewCard" class="hidden rounded-xl bg-[#0e1522] border border-emerald-500/45 p-3 space-y-2 text-[9.5px] font-mono">
          <div class="flex items-center justify-between border-b border-panelborder/70 pb-1.5">
            <span class="font-extrabold text-emerald-400 flex items-center gap-1.5">
              <i class="fa-solid fa-circle-check"></i>
              <span>HASIL REVIEW UPLOAD PEMBAYARAN</span>
            </span>
            <span class="text-[8px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">TERVERIFIKASI FORM</span>
          </div>
          <div id="szClientUploadReviewBody" class="space-y-1 text-gray-200"></div>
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

    const proofInp = document.getElementById('szProofFileInp');
    document.getElementById('szPickProofBtn').addEventListener('click', () => proofInp.click());

    proofInp.addEventListener('change', async () => {
      const file = proofInp.files && proofInp.files[0];
      if (!file) return;
      document.getElementById('szProofFileName').textContent = file.name;
      uploadedProofDataUrl = await compressImageFile(file, 560, 0.82);
    });

    document.getElementById('szSubmitProofReviewBtn').addEventListener('click', () => {
      const alertEl = document.getElementById('szProofAlert');
      const senderAcc = (document.getElementById('szSenderAccInp').value || '').trim();
      const senderHolder = (document.getElementById('szSenderHolderInp').value || '').trim();

      if (!senderAcc || !senderHolder) {
        alertEl.textContent = 'Harap isi Rekening/Wallet Pengirim dan Rekening Atas Nama.';
        alertEl.classList.remove('hidden');
        return;
      }
      if (!uploadedProofDataUrl) {
        alertEl.textContent = 'Harap upload gambar bukti pembayaran terlebih dahulu.';
        alertEl.classList.remove('hidden');
        return;
      }
      alertEl.classList.add('hidden');

      const user = getCurrentUser();
      const cfg = getAdminPaymentConfig();
      const idrVal = cfg.prices[selectedPaymentPlan] || 0;
      const dualStr = formatDualPrice(idrVal);
      const targetMethod = cfg.qrisDataUrl
        ? 'QRIS / QR Payment'
        : `${cfg.bankNameAcc || 'Bank Lokal'} (a.n. ${cfg.bankHolderName || '-'})`;

      lastClientPaymentReview = {
        userEmail: user?.email || 'trader@signalz.app',
        userName: user?.name || '-',
        plan: selectedPaymentPlan,
        amountText: dualStr,
        senderAccount: senderAcc,
        senderName: senderHolder,
        targetMethod,
        proofDataUrl: uploadedProofDataUrl,
        uploadedAt: getNowTimestampWIB(),
        approved: false
      };

      savePaymentSubmission(lastClientPaymentReview);

      const reviewCard = document.getElementById('szClientUploadReviewCard');
      const reviewBody = document.getElementById('szClientUploadReviewBody');
      reviewBody.innerHTML = `
        <div class="flex justify-between"><span class="text-gray-400">Paket & Nominal:</span><span class="text-amber-300 font-bold">${escapeHtml(lastClientPaymentReview.plan)} • ${escapeHtml(lastClientPaymentReview.amountText)}</span></div>
        <div class="flex justify-between"><span class="text-gray-400">Rekening / Wallet:</span><span class="text-white font-bold">${escapeHtml(lastClientPaymentReview.senderAccount)}</span></div>
        <div class="flex justify-between"><span class="text-gray-400">Atas Nama:</span><span class="text-white font-bold">${escapeHtml(lastClientPaymentReview.senderName)}</span></div>
        <div class="flex justify-between"><span class="text-gray-400">Tujuan Bayar:</span><span class="text-sky-300 font-bold truncate max-w-[180px]">${escapeHtml(lastClientPaymentReview.targetMethod)}</span></div>
        <div class="flex justify-between"><span class="text-gray-400">Waktu Upload:</span><span class="text-gray-300">${escapeHtml(lastClientPaymentReview.uploadedAt)}</span></div>
        <div class="pt-1.5 text-center">
          <img src="${lastClientPaymentReview.proofDataUrl}" class="max-h-40 mx-auto rounded-lg border border-emerald-500/40">
        </div>
      `;
      reviewCard.classList.remove('hidden');
      refreshPaymentModalUI();
    });

    document.getElementById('szConfirmWaBtn').addEventListener('click', (e) => {
      const cfg = getAdminPaymentConfig();
      if (!cfg.waNumber) {
        e.preventDefault();
        const lang = getLang();
        const warn = document.getElementById('szNoAdminWaWarn');
        warn.textContent = lang === 'en'
          ? 'Admin WhatsApp number has not been configured yet.'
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
        { key: 'WEEKLY',   title: 'WEEKLY ∞',   sub: lang === 'en' ? '7 Days • Unlimited' : '7 Hari • Unlimited',    color: 'text-sky-400' },
        { key: 'MONTHLY',  title: 'MONTHLY ∞',  sub: lang === 'en' ? '30 Days • Unlimited' : '30 Hari • Unlimited',  color: 'text-amber-400' },
        { key: 'LIFETIME', title: 'LIFETIME ∞', sub: lang === 'en' ? 'Forever • Unlimited' : 'Selamanya • Unlimited', color: 'text-emerald-400' }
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

    const qrisBox = document.getElementById('szPayQrisBox');
    const qrisImg = document.getElementById('szPayQrisImg');
    const hasQris = Boolean(cfg.qrisDataUrl);
    if (qrisBox && qrisImg) {
      if (hasQris) {
        qrisImg.src = cfg.qrisDataUrl;
        qrisBox.classList.remove('hidden');
      } else {
        qrisBox.classList.add('hidden');
      }
    }

    const bankBox = document.getElementById('szPayLocalBankBox');
    if (bankBox) {
      if (cfg.bankNameAcc || cfg.bankHolderName || !hasQris) {
        const badge = !hasQris
          ? '<span class="text-[8px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">METODE UTAMA</span>'
          : '';
        bankBox.innerHTML = `
          <div class="flex items-center justify-between">
            <span class="text-emerald-400 font-bold">TRANSFER BANK LOKAL:</span>
            ${badge}
          </div>
          <div class="rounded-lg bg-[#0b0f17] border border-emerald-500/30 p-2 space-y-0.5">
            <p class="text-white">Bank / No. Rek: <b class="select-all">${escapeHtml(cfg.bankNameAcc || 'Belum diatur Admin')}</b></p>
            <p class="text-white">Atas Nama: <b class="text-amber-300">${escapeHtml(cfg.bankHolderName || '-')}</b></p>
          </div>
        `;
        bankBox.classList.remove('hidden');
      } else {
        bankBox.classList.add('hidden');
      }
    }

    const methodsBox = document.getElementById('szPayMethodsBox');
    if (methodsBox) {
      const items = [];
      if (cfg.ewalletInfo) {
        const holder = cfg.ewalletHolderName ? ` (a.n. ${escapeHtml(cfg.ewalletHolderName)})` : '';
        items.push(`<div><span class="text-sky-400 font-bold">E-Wallet:</span> <span class="text-white select-all">${escapeHtml(cfg.ewalletInfo)}${holder}</span></div>`);
      }
      if (cfg.cryptoWallet) {
        items.push(`<div><span class="text-amber-400 font-bold">Crypto Wallet:</span> <span class="text-white select-all break-all">${escapeHtml(cfg.cryptoWallet)}</span></div>`);
      }
      if (items.length) {
        methodsBox.innerHTML = items.join('');
        methodsBox.classList.remove('hidden');
      } else {
        methodsBox.classList.add('hidden');
      }
    }

    const waBtn = document.getElementById('szConfirmWaBtn');
    const warnEl = document.getElementById('szNoAdminWaWarn');
    if (waBtn) {
      if (cfg.waNumber) {
        if (warnEl) warnEl.classList.add('hidden');
        const extraLines = lastClientPaymentReview
          ? `\n• Rek/Wallet Pengirim: ${lastClientPaymentReview.senderAccount}\n• Atas Nama: ${lastClientPaymentReview.senderName}\n• Bukti Upload: Terlampir (${lastClientPaymentReview.uploadedAt})`
          : '';
        const msg = lang === 'en'
          ? `Hello Admin Alu Signal Z, I want to confirm payment & activation:\n• Name: ${user?.name || '-'}\n• Email: ${user?.email || '-'}\n• Package: ${selectedPaymentPlan} (${dualStr})${extraLines}`
          : `Halo Admin Alu Signal Z, saya ingin konfirmasi pembayaran & aktivasi paket:\n• Nama: ${user?.name || '-'}\n• Email: ${user?.email || '-'}\n• Paket: ${selectedPaymentPlan} (${dualStr})${extraLines}`;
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
    applySafeTranslations(getLang());
  }

  // =========================================================================
  // 9. ISOLASI RIWAYAT PER EMAIL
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
  // 10. HOME QUOTA CARD (-/-) & SESSION AKTIF (SESI PASAR & KILL ZONE WIB)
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
          <span id="szHomeEmailLabel" class="text-[9px] font-mono text-gray-400 truncate max-w-[155px]"></span>
        </div>
        <span id="szHomeCountdown" class="lux-cd-badge text-[9px]"><i class="fa-regular fa-clock"></i> 07d 00h</span>
      </div>

      <div class="grid grid-cols-3 gap-2">
        <div onclick="window.luxSwitchTab && window.luxSwitchTab('signal')" class="bg-darkbg border border-panelborder hover:border-sky-500/40 rounded-xl px-2.5 py-2 flex items-center justify-between cursor-pointer transition">
          <div class="min-w-0">
            <p id="szHomeSigVal" class="text-xs font-black font-mono text-sky-400 leading-none">3/3</p>
            <p class="text-[8.5px] font-mono text-gray-400 mt-1 truncate">SignalZ</p>
          </div>
          <span class="w-6 h-6 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400 text-[10px] shrink-0"><i class="fa-solid fa-bolt"></i></span>
        </div>

        <div onclick="window.luxSwitchTab && window.luxSwitchTab('vision')" class="bg-darkbg border border-panelborder hover:border-emerald-500/40 rounded-xl px-2.5 py-2 flex items-center justify-between cursor-pointer transition">
          <div class="min-w-0">
            <p id="szHomeVisVal" class="text-xs font-black font-mono text-emerald-400 leading-none">3/3</p>
            <p class="text-[8.5px] font-mono text-gray-400 mt-1 truncate">Vision</p>
          </div>
          <span class="w-6 h-6 rounded-lg bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 text-[10px] shrink-0"><i class="fa-solid fa-eye"></i></span>
        </div>

        <div onclick="window.luxSwitchTab && window.luxSwitchTab('bot')" class="bg-darkbg border border-panelborder hover:border-purple-500/40 rounded-xl px-2.5 py-2 flex items-center justify-between cursor-pointer transition">
          <div class="min-w-0">
            <p id="szHomeBotVal" class="text-xs font-black font-mono text-purple-400 leading-none">3/3</p>
            <p class="text-[8.5px] font-mono text-gray-400 mt-1 truncate">Bot</p>
          </div>
          <span class="w-6 h-6 rounded-lg bg-purple-500/15 border border-purple-500/30 flex items-center justify-center text-purple-400 text-[10px] shrink-0"><i class="fa-solid fa-robot"></i></span>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
        <p id="szHomeQuotaFooter" class="text-[8px] font-mono text-gray-400 flex items-center gap-1.5"></p>
        <button type="button" id="szOpenUpgradeBtn" class="text-[8.5px] font-mono font-extrabold px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/40 transition shrink-0" data-sz-id="UPGRADE / BAYAR" data-sz-en="UPGRADE / PAY">UPGRADE / BAYAR</button>
      </div>
    `;
    wrap.prepend(card);

    document.getElementById('szOpenUpgradeBtn').addEventListener('click', () => openPaymentModal('MONTHLY'));
  }

  function refreshHomeQuotaUI() {
    const user = getCurrentUser();
    const lang = getLang();
    if (!user) return;
    const isLife = user.plan === 'LIFETIME';
    const unlimited = isUnlimitedPlan(user.plan);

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
      } else if (user.plan === 'MONTHLY') {
        planBadge.textContent = 'MONTHLY ∞ (30D)';
        planBadge.className = 'text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-400 border border-emerald-500/35 tracking-wider';
      } else if (user.plan === 'WEEKLY') {
        planBadge.textContent = 'WEEKLY ∞ (7D)';
        planBadge.className = 'text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 border border-sky-500/35 tracking-wider';
      } else {
        const dNum = Math.min(7, Math.max(1, Number(user.trialDay) || 1));
        planBadge.textContent = lang === 'id' ? `TRIAL • HARI ${dNum}/7` : `TRIAL • DAY ${dNum}/7`;
        planBadge.className = 'text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-md bg-sky-500/15 text-sky-400 border border-sky-500/35 tracking-wider';
      }
    }

    if (sigVal) sigVal.textContent = unlimited ? '∞/∞' : `${user.sigRemaining}/${user.sigMax}`;
    if (visVal) visVal.textContent = unlimited ? '∞/∞' : `${user.visRemaining}/${user.visMax}`;
    if (botVal) botVal.textContent = unlimited ? '∞/∞' : `${user.botRemaining}/${user.botMax}`;

    if (footerEl) {
      let msg = '';
      if (isLife) {
        msg = lang === 'id' ? 'Akses Unlimited Selamanya • Seluruh Fitur Aktif' : 'Lifetime Unlimited Access • All Features Active';
      } else if (user.plan === 'MONTHLY') {
        msg = lang === 'id' ? 'Akses Unlimited 30 Hari • Seluruh Fitur Aktif' : '30-Day Unlimited Access • All Features Active';
      } else if (user.plan === 'WEEKLY') {
        msg = lang === 'id' ? 'Akses Unlimited 7 Hari • Seluruh Fitur Aktif' : '7-Day Unlimited Access • All Features Active';
      } else {
        const dNum = Math.min(7, Math.max(1, Number(user.trialDay) || 1));
        msg = lang === 'id'
          ? `Hari ke-${dNum}/7 (${user.sigMax}x/hr per fitur) • Reset 00:00 WIB`
          : `Day ${dNum}/7 (${user.sigMax}x/day per feature) • Resets 00:00 WIB`;
      }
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
          cdEl.style.color = unlimited ? '#34d399' : '#38bdf8';
        }
      }
    }
  }

  // =========================================================================
  // 11. HELPER TINY (!) INFO & TRANSLASI AMAN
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

  function applySafeTranslations(lang) {
    document.querySelectorAll('[data-sz-id][data-sz-en]').forEach((el) => {
      el.textContent = lang === 'en' ? el.getAttribute('data-sz-en') : el.getAttribute('data-sz-id');
    });
    document.querySelectorAll('[data-copy-id][data-copy-en]').forEach((el) => {
      el.textContent = lang === 'en' ? el.getAttribute('data-copy-en') : el.getAttribute('data-copy-id');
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
  }

  function setLanguage(lang) {
    const cleanLang = lang === 'en' ? 'en' : 'id';
    localStorage.setItem('signalz_lang', cleanLang);
    setCookie('sz_lang', cleanLang);
    if (typeof window.setLang === 'function') {
      try { window.setLang(cleanLang); } catch (e) {}
    }
    refreshOuterPlanSelectOptions();
    refreshHomeQuotaUI();
    refreshPaymentModalUI();
    ensureActiveSessionCardVisible();
    applySafeTranslations(cleanLang);
    window.dispatchEvent(new CustomEvent('sz:lang-changed', { detail: { lang: cleanLang } }));
  }

  window.SignalZCore = {
    getLang,
    setLanguage,
    getCurrentUser,
    saveUser,
    isUnlimitedPlan,
    getTrialDayAndQuota,
    openPaymentModal,
    syncLegacyAuthStorage: syncUserToNativeAuth,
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
    hookLogoutCleanup();
    ensurePaymentModalDOM();
    ensureHeaderLangSwitcher();
    syncAdminClientListToRegistry();
    hookAdminDashboardClientForm();
    mountUnifiedLoginAndRegister();
    mountAdminPaymentSettingsPanel();

    const user = getCurrentUser();
    if (user && user.email) switchHistoryForEmail(user.email);

    mountHomeQuotaCard();
    refreshHomeQuotaUI();
    ensureActiveSessionCardVisible();
    applySafeTranslations(getLang());

    setInterval(() => {
      syncAdminClientListToRegistry();
      hookAdminDashboardClientForm();
      mountUnifiedLoginAndRegister();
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
