// access-payment-fix.js — Terhubung ke PostgreSQL (/api/clients), UI Luxury, Kuota 7 Hari & Lock 10 Hari
(function () {
  if (window.__ALU_ACCESS_PAYMENT_INIT__) return;
  window.__ALU_ACCESS_PAYMENT_INIT__ = true;

  const ADMIN_PASSWORD = "KMZWAY87AA";
  const API_CLIENTS = "/api/clients";
  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  let state = {
    cfg: {
      weekly: 1.5,
      monthly: 5,
      lifetime: 20,
      kurs: 16500,
      wa: "6281234567890",
      infoText: "Gunakan manajemen risiko disiplin • Trial aktif 7 hari kuota bertahap (Maks. login 10 hari) • Klik Registrasi / Upgrade Paket di bawah untuk aktivasi Weekly, Monthly, atau Life Time!"
    },
    methods: {
      qris: { label: "QRIS / Local Bank Indonesia", qr: "", address: "" },
      usdt_trc20: { label: "USDT TRC20", qr: "", address: "" },
      usdt_bep20: { label: "USDT BEP20", qr: "", address: "" },
      btc: { label: "BTC", qr: "", address: "" }
    },
    users: [],
    currentUser: null
  };

  let tempQrBase64 = null;

  // ==================== 1. KOMUNIKASI API POSTGRESQL ====================
  async function loadPublicConfig() {
    try {
      const res = await fetch(`${API_CLIENTS}?action=public_config`);
      const data = await res.json();
      if (data && data.ok) {
        state.cfg = { ...state.cfg, ...(data.cfg || {}) };
        state.methods = { ...state.methods, ...(data.methods || {}) };
        updateDynamicLabels();
      }
    } catch (e) {
      console.warn("Gagal memuat public config:", e);
    }
  }

  async function fetchCurrentUserFromDB(email) {
    if (!email) return null;
    try {
      const res = await fetch(`${API_CLIENTS}?action=me&email=${encodeURIComponent(email)}`);
      const data = await res.json();
      if (data && data.ok && data.user) {
        state.currentUser = data.user;
        return data.user;
      }
    } catch (e) {
      console.warn("Gagal memuat status user:", e);
    }
    return null;
  }

  async function fetchAllUsersForAdmin() {
    const code = localStorage.getItem("alu_admin_code") || ADMIN_PASSWORD;
    const res = await fetch(API_CLIENTS, {
      headers: { "x-admin-code": code }
    });
    if (!res.ok) throw new Error("Gagal memuat daftar member dari server.");
    const list = await res.json();
    state.users = Array.isArray(list) ? list : [];
    return state.users;
  }

  function getLocalQuotaUsage(email) {
    const today = new Date().toISOString().slice(0, 10);
    const key = `alu_quota_${email}`;
    let rec = null;
    try { rec = JSON.parse(localStorage.getItem(key)); } catch {}
    if (!rec || rec.date !== today) {
      rec = { date: today, signalz: 0, vision: 0, bot: 0 };
      localStorage.setItem(key, JSON.stringify(rec));
    }
    return rec;
  }

  function addLocalQuotaUsage(email, tipe) {
    const rec = getLocalQuotaUsage(email);
    rec[tipe] = (rec[tipe] || 0) + 1;
    localStorage.setItem(`alu_quota_${email}`, JSON.stringify(rec));
  }

  function formatIDR(usd, kurs) {
    const idr = Math.round((Number(usd) * Number(kurs)) / 100) * 100;
    return "Rp " + idr.toLocaleString("id-ID");
  }

  // ==================== 2. INJECT LUXURY STYLES ====================
  function injectLuxuryAccessStyles() {
    if (document.getElementById("alu-access-lux-css")) return;
    const style = document.createElement("style");
    style.id = "alu-access-lux-css";
    style.textContent = `
      .alu-lux-tabs {
        display: grid;
        grid-template-columns: 1fr 1fr;
        gap: 6px;
        background: #080b10;
        padding: 4px;
        border-radius: 12px;
        border: 1px solid rgba(255,255,255,0.08);
        margin-bottom: 14px;
      }
      .alu-lux-tab {
        padding: 9px 10px;
        border-radius: 9px;
        font-size: 11px;
        font-weight: 800;
        letter-spacing: 0.04em;
        color: #64748b;
        background: transparent;
        border: none;
        cursor: pointer;
        transition: all 0.2s ease;
      }
      .alu-lux-tab.active {
        background: linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%);
        color: #ffffff;
        box-shadow: 0 4px 14px rgba(14, 165, 233, 0.35);
      }
      .alu-lux-input, .alu-lux-select {
        width: 100%;
        background: #080b10 !important;
        border: 1px solid rgba(255,255,255,0.1) !important;
        border-radius: 10px !important;
        padding: 10px 12px !important;
        color: #f1f5f9 !important;
        font-size: 12.5px !important;
        margin-bottom: 10px;
        outline: none;
      }
      .alu-lux-input:focus, .alu-lux-select:focus {
        border-color: #38bdf8 !important;
        box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.15);
      }
      .alu-lux-btn-primary {
        width: 100%;
        padding: 11px 14px;
        border-radius: 11px;
        border: 1px solid rgba(125,211,252,0.4);
        background: linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%);
        color: #ffffff;
        font-weight: 800;
        font-size: 12px;
        letter-spacing: 0.04em;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        box-shadow: 0 4px 16px rgba(14, 165, 233, 0.35);
      }
      .alu-lux-btn-wa {
        width: 100%;
        padding: 11px 14px;
        border-radius: 11px;
        border: 1px solid rgba(52,211,153,0.4);
        background: linear-gradient(135deg, #10b981 0%, #059669 100%);
        color: #ffffff;
        font-weight: 800;
        font-size: 12px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 8px;
        box-shadow: 0 4px 16px rgba(16, 185, 129, 0.3);
      }
      #homeAccessBannerWrap {
        grid-column: 1 / -1;
        display: flex;
        flex-direction: column;
        gap: 8px;
        width: 100%;
      }
      .alu-home-marquee {
        background: linear-gradient(90deg, rgba(14,165,233,0.12), rgba(16,20,29,0.95), rgba(37,99,235,0.12));
        border: 1px solid rgba(56, 189, 248, 0.28);
        border-radius: 12px;
        padding: 7px 10px;
        overflow: hidden;
        white-space: nowrap;
      }
      .alu-home-marquee-track {
        display: inline-block;
        padding-left: 100%;
        font-size: 11px;
        font-weight: 600;
        color: #7dd3fc;
        animation: aluSlowMarquee 28s linear infinite;
      }
      @keyframes aluSlowMarquee {
        0% { transform: translateX(0); }
        100% { transform: translateX(-100%); }
      }
      .alu-upgrade-trigger {
        width: 100%;
        background: linear-gradient(135deg, #121722 0%, #0c1017 100%);
        border: 1px solid rgba(56, 189, 248, 0.35);
        border-radius: 14px;
        padding: 10px 12px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        cursor: pointer;
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.4);
      }
      .alu-modal-backdrop {
        position: fixed;
        inset: 0;
        z-index: 90;
        background: rgba(5, 7, 10, 0.86);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 12px;
      }
      .alu-modal-backdrop.hidden {
        display: none !important;
      }
      .alu-modal-box {
        width: 100%;
        max-width: 440px;
        max-height: 92vh;
        overflow-y: auto;
        background: linear-gradient(180deg, #121722 0%, #0b0f17 100%);
        border: 1px solid rgba(56, 189, 248, 0.3);
        border-radius: 18px;
        padding: 16px;
        box-shadow: 0 18px 48px rgba(0, 0, 0, 0.75);
      }
      #aluAdminDashboard {
        position: fixed;
        inset: 0;
        z-index: 95;
        background: #05070a;
        overflow-y: auto;
        padding: 12px 12px 40px 12px;
      }
      .alu-admin-shell {
        max-width: 960px;
        margin: 0 auto;
        display: flex;
        flex-direction: column;
        gap: 12px;
      }
      .alu-admin-topbar {
        background: rgba(11, 14, 20, 0.92);
        backdrop-filter: blur(12px);
        border: 1px solid rgba(56, 189, 248, 0.25);
        border-radius: 16px;
        padding: 12px 14px;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        position: sticky;
        top: 0;
        z-index: 10;
      }
      .alu-admin-kpi-grid {
        display: grid;
        grid-template-columns: repeat(4, 1fr);
        gap: 8px;
      }
      @media (max-width: 520px) {
        .alu-admin-kpi-grid { grid-template-columns: repeat(2, 1fr); }
      }
      .alu-admin-subtabs {
        display: grid;
        grid-template-columns: repeat(3, 1fr);
        gap: 6px;
        background: #0c1017;
        padding: 5px;
        border-radius: 14px;
        border: 1px solid rgba(255,255,255,0.08);
      }
      .alu-admin-subtab {
        padding: 9px 8px;
        border-radius: 10px;
        font-size: 11px;
        font-weight: 800;
        color: #94a3b8;
        background: transparent;
        border: none;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 6px;
      }
      .alu-admin-subtab.active {
        background: rgba(56, 189, 248, 0.16);
        color: #38bdf8;
        border: 1px solid rgba(56, 189, 248, 0.35);
      }
      .alu-user-card {
        background: #080b10;
        border: 1px solid rgba(255,255,255,0.08);
        border-radius: 12px;
        padding: 11px;
        display: flex;
        flex-direction: column;
        gap: 8px;
      }
      @media (min-width: 680px) {
        .alu-user-card {
          flex-direction: row;
          align-items: center;
          justify-content: space-between;
        }
      }
    `;
    document.head.appendChild(style);
  }

  // ==================== 3. ENHANCE LOGIN & REGISTRASI MANDIRI KE POSTGRES ====================
  function enhanceLoginView() {
    const loginInputs = Array.from(document.querySelectorAll("input")).filter(inp =>
      /email|kode admin|login|access/i.test((inp.placeholder || "") + " " + (inp.id || ""))
    );
    const loginInput = loginInputs[0];
    if (!loginInput || loginInput.dataset.aluEnhanced) return;
    loginInput.dataset.aluEnhanced = "1";

    const cardBox = loginInput.closest("div.bg-cardbg, div[class*='rounded'], form") || loginInput.parentElement;
    if (!cardBox) return;

    const origLoginWrapper = document.createElement("div");
    origLoginWrapper.id = "aluNativeLoginWrap";
    const childrenToWrap = [];
    let startWrapping = false;
    Array.from(cardBox.children).forEach(ch => {
      if (ch.contains(loginInput) || ch === loginInput || /access login/i.test(ch.textContent || "")) {
        startWrapping = true;
      }
      if (startWrapping) childrenToWrap.push(ch);
    });

    const tabBar = document.createElement("div");
    tabBar.className = "alu-lux-tabs";
    tabBar.innerHTML = `
      <button type="button" id="aluAuthTabLogin" class="alu-lux-tab active">
        <i class="fa-solid fa-right-to-bracket"></i> MASUK
      </button>
      <button type="button" id="aluAuthTabReg" class="alu-lux-tab">
        <i class="fa-solid fa-user-plus"></i> REGISTRASI
      </button>
    `;

    const regBox = document.createElement("div");
    regBox.id = "aluRegisterFormWrap";
    regBox.className = "hidden";
    regBox.innerHTML = `
      <div style="text-align:left;">
        <label style="display:block;font-size:10px;font-weight:700;color:#94a3b8;letter-spacing:0.06em;margin-bottom:4px;">NAMA / USERNAME</label>
        <input id="aluRegNama" type="text" class="alu-lux-input" placeholder="Masukkan nama Anda..." />

        <label style="display:block;font-size:10px;font-weight:700;color:#94a3b8;letter-spacing:0.06em;margin-bottom:4px;">EMAIL AKTIF</label>
        <input id="aluRegEmail" type="email" class="alu-lux-input" placeholder="nama@email.com" />

        <label style="display:block;font-size:10px;font-weight:700;color:#94a3b8;letter-spacing:0.06em;margin-bottom:4px;">PILIH AKSES PAKET</label>
        <select id="aluRegPaket" class="alu-lux-select">
          <option value="trial">Free Trial Access (Gratis - Langsung Aktif)</option>
          <option value="weekly" id="aluOptRegWeekly">Weekly Access ($1.5)</option>
          <option value="monthly" id="aluOptRegMonthly">Monthly Access ($5)</option>
          <option value="lifetime" id="aluOptRegLifetime">Life Time ($20)</option>
        </select>

        <button type="button" id="aluBtnSubmitReg" class="alu-lux-btn-primary" style="margin-top:4px;">
          <i class="fa-solid fa-rocket"></i> DAFTAR & LANJUTKAN
        </button>
        <p id="aluRegNotice" style="font-size:11px;color:#f87171;text-align:center;margin-top:8px;font-weight:600;"></p>
      </div>
    `;

    if (childrenToWrap.length) {
      cardBox.insertBefore(tabBar, childrenToWrap[0]);
      cardBox.insertBefore(origLoginWrapper, childrenToWrap[0]);
      childrenToWrap.forEach(ch => origLoginWrapper.appendChild(ch));
      cardBox.insertBefore(regBox, origLoginWrapper.nextSibling);
    }

    const loginErr = document.createElement("p");
    loginErr.id = "aluLoginStatusMsg";
    loginErr.style.cssText = "font-size:11px;color:#f87171;text-align:center;margin-top:8px;font-weight:600;";
    origLoginWrapper.appendChild(loginErr);

    document.getElementById("aluAuthTabLogin").onclick = () => {
      document.getElementById("aluAuthTabLogin").classList.add("active");
      document.getElementById("aluAuthTabReg").classList.remove("active");
      origLoginWrapper.classList.remove("hidden");
      regBox.classList.add("hidden");
      loginErr.textContent = "";
    };

    document.getElementById("aluAuthTabReg").onclick = () => {
      document.getElementById("aluAuthTabReg").classList.add("active");
      document.getElementById("aluAuthTabLogin").classList.remove("active");
      regBox.classList.remove("hidden");
      origLoginWrapper.classList.add("hidden");
      updateDynamicLabels();
    };

    document.getElementById("aluBtnSubmitReg").onclick = handleUserRegister;

    async function processInterceptedLogin(e) {
      const val = (loginInput.value || "").trim();
      if (!val) return;
      loginErr.textContent = "";

      if (val === ADMIN_PASSWORD) {
        if (e) {
          e.preventDefault();
          e.stopImmediatePropagation();
        }
        localStorage.setItem("alu_is_admin", "1");
        localStorage.setItem("alu_admin_code", val);
        openLuxuryAdminDashboard();
        return;
      }

      const email = val.toLowerCase();
      if (email.includes("@")) {
        const user = await fetchCurrentUserFromDB(email);
        if (user) {
          const access = evaluateUserAccess(user);
          if (access.blockLogin) {
            if (e) {
              e.preventDefault();
              e.stopImmediatePropagation();
            }
            loginErr.textContent = access.reason;
            return;
          }
          localStorage.setItem("alu_active_user_email", email);
          localStorage.removeItem("alu_is_admin");
          setTimeout(() => applyUserQuotaAndLocks(user), 250);
        }
      }
    }

    const loginBtn = Array.from(origLoginWrapper.querySelectorAll("button")).find(b =>
      /masuk|login/i.test(b.textContent || "")
    );
    if (loginBtn) {
      loginBtn.addEventListener("click", processInterceptedLogin, true);
    }
    loginInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") processInterceptedLogin(e);
    }, true);
  }

  async function handleUserRegister() {
    const nama = (document.getElementById("aluRegNama").value || "").trim();
    const email = (document.getElementById("aluRegEmail").value || "").trim().toLowerCase();
    const plan = document.getElementById("aluRegPaket").value;
    const notice = document.getElementById("aluRegNotice");
    const btn = document.getElementById("aluBtnSubmitReg");

    notice.textContent = "";
    if (!nama || !email || !email.includes("@")) {
      notice.textContent = "Harap isi Nama dan alamat Email yang valid.";
      return;
    }

    btn.disabled = true;
    btn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> MENDAFTARKAN...`;

    try {
      const res = await fetch(API_CLIENTS, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "register", nama, email, plan })
      });
      const data = await res.json();

      if (!data.ok) {
        notice.textContent = data.msg || "Gagal mendaftar.";
        btn.disabled = false;
        btn.innerHTML = `<i class="fa-solid fa-rocket"></i> DAFTAR & LANJUTKAN`;
        return;
      }

      localStorage.setItem("alu_active_user_email", email);
      localStorage.removeItem("alu_is_admin");
      state.currentUser = data.user;

      const loginView = document.getElementById("loginView") || document.getElementById("loginScreen") || document.getElementById("authScreen");
      if (loginView) loginView.classList.add("hidden");
      const mainApp = document.getElementById("mainApp");
      if (mainApp) mainApp.classList.remove("hidden");

      applyUserQuotaAndLocks(data.user);
      if (plan !== "trial") {
        openPaymentModal(plan);
      }
    } catch (err) {
      notice.textContent = "Koneksi server gagal: " + err.message;
    } finally {
      btn.disabled = false;
      btn.innerHTML = `<i class="fa-solid fa-rocket"></i> DAFTAR & LANJUTKAN`;
    }
  }

  // ==================== 4. ATURAN KUOTA TRIAL 7 HARI & AUTO-LOCK 10 HARI ====================
  function evaluateUserAccess(user) {
    if (!user) return { blockLogin: false, locked: false, badge: "VIP ACCESS", quota: { signalz: 999, vision: 999, bot: 999 } };

    const now = Date.now();
    if (user.expires_at && new Date(user.expires_at).getTime() < now) {
      return {
        blockLogin: true,
        reason: `Masa aktif ${String(user.plan || "akses").toUpperCase()} habis. Silakan registrasi ulang.`
      };
    }

    if (user.approval === "PENDING") {
      return { blockLogin: false, locked: true, badge: "MENUNGGU PEMBAYARAN", quota: { signalz: 0, vision: 0, bot: 0 } };
    }

    const activatedAt = Number(user.activatedAt || user.registeredAt || now);
    const dayNum = Math.floor((now - activatedAt) / MS_PER_DAY) + 1;

    if (user.plan === "trial") {
      if (dayNum > 10) {
        return { blockLogin: true, reason: "Masa aktif Trial habis. Silakan registrasi ulang atau upgrade paket." };
      }
      if (dayNum >= 8) {
        return { blockLogin: false, locked: true, badge: `TRIAL HABIS (${dayNum}/10H)`, quota: { signalz: 0, vision: 0, bot: 0 } };
      }
      if (dayNum === 1) return { blockLogin: false, locked: false, badge: "TRIAL • HARI 1", quota: { signalz: 3, vision: 3, bot: 1 } };
      if (dayNum <= 3) return { blockLogin: false, locked: false, badge: `TRIAL • HARI ${dayNum}`, quota: { signalz: 2, vision: 2, bot: 1 } };
      return { blockLogin: false, locked: false, badge: `TRIAL • HARI ${dayNum}`, quota: { signalz: 1, vision: 1, bot: 0 } };
    }

    if (user.plan === "weekly" || user.plan === "monthly") {
      const maxDays = user.plan === "weekly" ? 7 : 30;
      const label = user.plan.toUpperCase();
      if (dayNum > maxDays + 10) {
        return { blockLogin: true, reason: `Masa aktif ${label} habis. Silakan registrasi ulang atau perpanjang paket.` };
      }
      if (dayNum > maxDays) {
        return { blockLogin: false, locked: true, badge: `${label} EXPIRED`, quota: { signalz: 0, vision: 0, bot: 0 } };
      }
      return { blockLogin: false, locked: false, badge: `${label} (${dayNum}/${maxDays}H)`, quota: { signalz: 999, vision: 999, bot: 999 } };
    }

    return { blockLogin: false, locked: false, badge: "LIFE TIME VIP", quota: { signalz: 999, vision: 999, bot: 999 } };
  }

  function applyUserQuotaAndLocks(user) {
    if (!user) return;
    const access = evaluateUserAccess(user);
    const used = getLocalQuotaUsage(user.email);
    const isUnlimited = ["weekly", "monthly", "lifetime"].includes(user.plan) && !access.locked;

    const remSig = isUnlimited ? "∞" : Math.max(0, access.quota.signalz - used.signalz);
    const remVis = isUnlimited ? "∞" : Math.max(0, access.quota.vision - used.vision);
    const remBot = isUnlimited ? "∞" : Math.max(0, access.quota.bot - used.bot);

    const badgeEl = document.getElementById("aluHomeStatusBadge");
    const quotaEl = document.getElementById("aluHomeQuotaSummary");
    const lockAlert = document.getElementById("aluHomeLockAlert");

    if (badgeEl) {
      badgeEl.textContent = access.badge;
      badgeEl.style.color = access.locked ? "#f87171" : "#38bdf8";
      badgeEl.style.borderColor = access.locked ? "rgba(248,113,113,0.4)" : "rgba(56,189,248,0.4)";
    }

    if (quotaEl) {
      quotaEl.innerHTML = `Kuota Hari Ini — Signal Z: <b class="text-white">${remSig}</b> • Vision: <b class="text-white">${remVis}</b> • Bot: <b class="text-white">${remBot}</b>`;
    }

    const noQuotaLeft = access.locked || (!isUnlimited && remSig === 0 && remVis === 0 && remBot === 0);
    if (lockAlert) lockAlert.classList.toggle("hidden", !noQuotaLeft);

    const marketSel = document.getElementById("marketSelect");
    const currentMode = marketSel ? marketSel.value : "XAUUSD";
    const sigBtn = document.getElementById("signalBtn");

    if (sigBtn) {
      let shouldLockBtn = access.locked;
      if (!isUnlimited) {
        if (currentMode === "VISION" && remVis <= 0) shouldLockBtn = true;
        if (currentMode !== "VISION" && currentMode !== "AUTOBOT" && remSig <= 0) shouldLockBtn = true;
      }
      sigBtn.disabled = shouldLockBtn;
      sigBtn.style.opacity = shouldLockBtn ? "0.45" : "1";
      sigBtn.style.pointerEvents = shouldLockBtn ? "none" : "auto";
    }

    const botPanel = document.getElementById("botPanel");
    if (botPanel) {
      const botLocked = access.locked || (!isUnlimited && remBot <= 0);
      botPanel.querySelectorAll("button").forEach(btn => {
        if (/start|scan|mulai|run/i.test(btn.textContent || "")) {
          btn.disabled = botLocked;
          btn.style.opacity = botLocked ? "0.45" : "1";
          btn.style.pointerEvents = botLocked ? "none" : "auto";
        }
      });
    }
  }

  function hookSignalConsumption() {
    const sigBtn = document.getElementById("signalBtn");
    if (sigBtn && !sigBtn.dataset.aluQuotaHooked) {
      sigBtn.dataset.aluQuotaHooked = "1";
      sigBtn.addEventListener("click", function (e) {
        const user = state.currentUser;
        if (!user) return;
        const access = evaluateUserAccess(user);
        const isUnlimited = ["weekly", "monthly", "lifetime"].includes(user.plan) && !access.locked;
        const used = getLocalQuotaUsage(user.email);
        const mode = document.getElementById("marketSelect")?.value === "VISION" ? "vision" : "signalz";
        const rem = isUnlimited ? 999 : Math.max(0, access.quota[mode] - used[mode]);

        if (access.locked || rem <= 0) {
          e.preventDefault();
          e.stopImmediatePropagation();
          openPaymentModal();
          return;
        }
        if (!isUnlimited) {
          addLocalQuotaUsage(user.email, mode);
          setTimeout(() => applyUserQuotaAndLocks(user), 250);
        }
      }, true);
    }
  }

  // ==================== 5. BANNER INFO BERJALAN & ICON REGISTRASI DI HOME ====================
  function injectHomeBannersAndHeaderAdminBtn() {
    const paneHome = document.getElementById("pane-home");
    if (paneHome && !document.getElementById("homeAccessBannerWrap")) {
      const wrap = document.createElement("div");
      wrap.id = "homeAccessBannerWrap";
      wrap.innerHTML = `
        <div class="alu-home-marquee">
          <div id="aluRunningInfoText" class="alu-home-marquee-track">
            <i class="fa-solid fa-bullhorn text-sky-400 mr-1.5"></i> ${state.cfg.infoText}
          </div>
        </div>

        <div id="aluOpenPaymentBanner" class="alu-upgrade-trigger">
          <div class="flex items-center gap-2.5 min-w-0">
            <div style="width:36px;height:36px;border-radius:10px;background:linear-gradient(135deg,#0ea5e9,#2563eb);display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:0 4px 12px rgba(14,165,233,0.35);">
              <i class="fa-solid fa-crown text-white text-sm"></i>
            </div>
            <div class="min-w-0">
              <div class="flex items-center gap-1.5 flex-wrap">
                <span class="text-xs font-extrabold text-white">Registrasi & Upgrade Paket</span>
                <span id="aluHomeStatusBadge" class="text-[9px] font-mono font-extrabold px-2 py-0.5 rounded-full bg-sky-500/15 text-sky-400 border border-sky-500/35">VIP ACCESS</span>
              </div>
              <p id="aluHomeQuotaSummary" class="text-[10px] font-mono text-gray-400 truncate mt-0.5">
                Weekly • Monthly • Life Time (Auto IDR & Crypto)
              </p>
            </div>
          </div>
          <div class="flex items-center gap-1.5 shrink-0">
            <span class="text-[10px] font-mono font-bold text-sky-400 hidden sm:inline">PAYMENT</span>
            <i class="fa-solid fa-chevron-right text-sky-400 text-xs"></i>
          </div>
        </div>

        <div id="aluHomeLockAlert" class="hidden bg-red-500/10 border border-red-500/40 rounded-xl p-2.5 text-[11px] text-red-300 flex items-center justify-between gap-2">
          <span><i class="fa-solid fa-lock text-red-400 mr-1"></i> Kuota habis / masa aktif berakhir. Klik tombol di atas untuk upgrade akses.</span>
          <button type="button" id="aluQuickRenewBtn" class="px-2.5 py-1 rounded-lg bg-red-500/25 border border-red-400/40 text-white font-bold text-[10px] shrink-0">Upgrade</button>
        </div>
      `;

      paneHome.insertBefore(wrap, paneHome.firstChild);
      document.getElementById("aluOpenPaymentBanner").onclick = () => openPaymentModal();
      document.getElementById("aluQuickRenewBtn").onclick = () => openPaymentModal();
    }

    const header = document.querySelector("#mainApp header");
    if (header && localStorage.getItem("alu_is_admin") === "1" && !document.getElementById("aluHeaderAdminBtn")) {
      const btn = document.createElement("button");
      btn.id = "aluHeaderAdminBtn";
      btn.type = "button";
      btn.innerHTML = `<i class="fa-solid fa-sliders"></i> ADMIN`;
      btn.style.cssText = "background:rgba(56,189,248,0.16);border:1px solid rgba(56,189,248,0.45);color:#38bdf8;font-size:10px;font-weight:800;padding:5px 10px;border-radius:9px;cursor:pointer;margin-left:auto;margin-right:6px;";
      btn.onclick = openLuxuryAdminDashboard;
      header.appendChild(btn);
    }
  }

  // ==================== 6. MODAL PAYMENT 4 METODE + AUTO IDR + WA ADMIN ====================
  function closePaymentModal() {
    const modal = document.getElementById("aluPaymentModal");
    if (!modal) return;
    modal.classList.add("hidden");
    modal.style.display = "none";
  }

  function buildPaymentModal() {
    if (document.getElementById("aluPaymentModal")) return;
    const modal = document.createElement("div");
    modal.id = "aluPaymentModal";
    modal.className = "alu-modal-backdrop hidden";
    modal.style.display = "none";
    modal.innerHTML = `
      <div class="alu-modal-box">
        <div class="flex items-center justify-between border-b border-white/10 pb-3 mb-3">
          <div class="flex items-center gap-2">
            <div style="width:32px;height:32px;border-radius:9px;background:linear-gradient(135deg,#0ea5e9,#2563eb);display:flex;align-items:center;justify-content:center;">
              <i class="fa-solid fa-wallet text-white text-xs"></i>
            </div>
            <div>
              <h3 class="text-sm font-extrabold text-white leading-tight">Aktivasi & Pembayaran</h3>
              <p class="text-[10px] text-sky-400 font-mono">Alu Signal Z • Instant Confirmation</p>
            </div>
          </div>
          <button type="button" id="aluClosePayModal" aria-label="Tutup" style="width:32px;height:32px;cursor:pointer;position:relative;z-index:5;" class="rounded-lg bg-white/10 text-gray-300 hover:text-white flex items-center justify-center">
            <i class="fa-solid fa-xmark pointer-events-none"></i>
          </button>
        </div>

        <label style="display:block;font-size:10px;font-weight:700;color:#94a3b8;margin-bottom:4px;">1. PILIH PAKET AKSES</label>
        <select id="aluPayPaket" class="alu-lux-select">
          <option value="weekly">Weekly Access</option>
          <option value="monthly">Monthly Access</option>
          <option value="lifetime">Life Time</option>
        </select>

        <label style="display:block;font-size:10px;font-weight:700;color:#94a3b8;margin-bottom:4px;">2. METODE PEMBAYARAN</label>
        <select id="aluPayMetode" class="alu-lux-select">
          <option value="qris">QRIS / Local Bank Indonesia (Auto IDR)</option>
          <option value="usdt_trc20">USDT (TRC20)</option>
          <option value="usdt_bep20">USDT (BEP20)</option>
          <option value="btc">Bitcoin (BTC)</option>
        </select>

        <div style="background:#080b10;border:1px dashed rgba(56,189,248,0.45);border-radius:14px;padding:14px;text-align:center;margin-bottom:12px;">
          <p class="text-[10px] font-mono text-gray-400 uppercase tracking-wider">TOTAL YANG HARUS DIBAYAR</p>
          <p id="aluPayNominal" class="text-2xl font-black font-mono text-sky-400 my-1">Rp 24.800</p>

          <img id="aluPayQrImg" src="" alt="QR Pembayaran" style="width:185px;height:185px;object-fit:contain;background:#ffffff;padding:6px;border-radius:12px;margin:8px auto;display:none;" />

          <div id="aluPayWalletBox" style="display:none;background:#10141d;border:1px solid rgba(255,255,255,0.1);border-radius:10px;padding:8px;margin-top:8px;">
            <p id="aluPayWalletText" class="text-[11px] font-mono text-gray-200 break-all mb-1.5"></p>
            <button type="button" id="aluCopyWalletBtn" class="px-3 py-1 rounded-lg bg-sky-500/15 border border-sky-500/40 text-sky-400 text-[10px] font-bold">
              <i class="fa-regular fa-copy"></i> Salin Alamat
            </button>
          </div>

          <p id="aluPayHintText" class="text-[10px] text-gray-400 mt-2">
            Scan QRIS di atas menggunakan Mobile Banking atau E-Wallet Indonesia
          </p>
        </div>

        <button type="button" id="aluBtnConfirmWA" class="alu-lux-btn-wa">
          <i class="fa-brands fa-whatsapp text-base"></i> KONFIRMASI KE WA ADMIN
        </button>
      </div>
    `;
    document.body.appendChild(modal);

    document.getElementById("aluClosePayModal").onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      closePaymentModal();
    };
    modal.addEventListener("click", (e) => {
      if (e.target === modal) closePaymentModal();
    });
    document.getElementById("aluPayPaket").onchange = renderPaymentModalContent;
    document.getElementById("aluPayMetode").onchange = renderPaymentModalContent;
    document.getElementById("aluCopyWalletBtn").onclick = () => {
      const txt = document.getElementById("aluPayWalletText").textContent;
      navigator.clipboard.writeText(txt);
      alert("Alamat / nomor rekening berhasil disalin!");
    };
    document.getElementById("aluBtnConfirmWA").onclick = sendWhatsAppConfirmation;
  }

  async function openPaymentModal(presetPaket) {
    await loadPublicConfig();
    buildPaymentModal();
    if (presetPaket && ["weekly", "monthly", "lifetime"].includes(presetPaket)) {
      document.getElementById("aluPayPaket").value = presetPaket;
    }
    renderPaymentModalContent();
    const modal = document.getElementById("aluPaymentModal");
    modal.classList.remove("hidden");
    modal.style.display = "flex";
  }

  function renderPaymentModalContent() {
    const paket = document.getElementById("aluPayPaket").value;
    const metodeKey = document.getElementById("aluPayMetode").value;
    const mData = state.methods[metodeKey] || { label: metodeKey, qr: "", address: "" };
    const usd = Number(state.cfg[paket] || 0);

    document.getElementById("aluPayNominal").textContent =
      metodeKey === "qris" ? formatIDR(usd, state.cfg.kurs) : `$${usd}`;

    const qrImg = document.getElementById("aluPayQrImg");
    if (mData.qr) {
      qrImg.src = mData.qr;
      qrImg.style.display = "block";
    } else {
      qrImg.style.display = "none";
    }

    const wBox = document.getElementById("aluPayWalletBox");
    const wTxt = document.getElementById("aluPayWalletText");
    if (mData.address) {
      wTxt.textContent = mData.address;
      wBox.style.display = "block";
    } else {
      wBox.style.display = "none";
    }

    const hint = document.getElementById("aluPayHintText");
    if (!mData.qr && !mData.address) {
      hint.textContent = "QR / Alamat belum diatur admin. Silakan langsung klik Konfirmasi ke WA Admin.";
    } else if (metodeKey === "qris" && mData.qr) {
      hint.textContent = "Scan QRIS di atas memakai semua Bank Lokal & E-Wallet Indonesia";
    } else if (metodeKey === "qris" && !mData.qr && mData.address) {
      hint.textContent = "Transfer sesuai nominal ke rekening tujuan di atas, lalu klik Konfirmasi ke WA Admin";
    } else {
      hint.textContent = "Scan QR atau salin alamat wallet sesuai jaringan di atas";
    }
  }

  function sendWhatsAppConfirmation() {
    const paketSel = document.getElementById("aluPayPaket");
    const paketLabel = paketSel.options[paketSel.selectedIndex].text;
    const metodeKey = document.getElementById("aluPayMetode").value;
    const metodeLabel = state.methods[metodeKey]?.label || metodeKey;
    const nominal = document.getElementById("aluPayNominal").textContent;
    const email = localStorage.getItem("alu_active_user_email") || "-";

    const msg = `hallo saya registrasi Signal Z\n${paketLabel}\n${nominal}, ${metodeLabel}\nEmail: ${email}`;
    window.open(`https://wa.me/${state.cfg.wa}?text=${encodeURIComponent(msg)}`, "_blank");
  }

  // ==================== 7. DASHBOARD ADMIN LUXURY (LANGSUNG DARI POSTGRESQL) ====================
  function buildLuxuryAdminDashboard() {
    if (document.getElementById("aluAdminDashboard")) return;
    const adminEl = document.createElement("div");
    adminEl.id = "aluAdminDashboard";
    adminEl.className = "hidden";
    adminEl.innerHTML = `
      <div class="alu-admin-shell">
        <div class="alu-admin-topbar">
          <div class="flex items-center gap-2.5">
            <div style="width:38px;height:38px;border-radius:11px;background:linear-gradient(135deg,#0ea5e9,#2563eb);display:flex;align-items:center;justify-content:center;box-shadow:0 4px 14px rgba(14,165,233,0.4);">
              <i class="fa-solid fa-shield-halved text-white text-sm"></i>
            </div>
            <div>
              <h2 class="text-sm font-black text-sky-400 tracking-wide">ADMIN EXECUTIVE PANEL</h2>
              <p class="text-[10px] font-mono text-gray-400">Alu Signal Z • Database PostgreSQL Live</p>
            </div>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" id="aluAdminRefreshBtn" class="px-2.5 py-1.5 rounded-xl bg-white/5 border border-white/15 text-gray-200 text-[11px] font-bold">
              <i class="fa-solid fa-rotate"></i>
            </button>
            <button type="button" id="aluAdminGoTerminal" class="px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-400 text-[11px] font-bold">
              <i class="fa-solid fa-chart-line"></i> Terminal
            </button>
            <button type="button" id="aluAdminLogout" class="px-3 py-1.5 rounded-xl bg-red-500/15 border border-red-500/35 text-red-400 text-[11px] font-bold">
              <i class="fa-solid fa-power-off"></i> Keluar
            </button>
          </div>
        </div>

        <div class="alu-admin-kpi-grid" id="aluAdminKpiGrid"></div>

        <div class="alu-admin-subtabs">
          <button type="button" class="alu-admin-subtab active" data-adm-tab="users">
            <i class="fa-solid fa-users"></i> Users & ACC
          </button>
          <button type="button" class="alu-admin-subtab" data-adm-tab="pricing">
            <i class="fa-solid fa-tags"></i> Harga & Kurs
          </button>
          <button type="button" class="alu-admin-subtab" data-adm-tab="payment">
            <i class="fa-solid fa-qrcode"></i> QR & Wallet
          </button>
        </div>

        <!-- TAB A: USERS & KONFIRMASI -->
        <div id="admPaneUsers" class="lux-card p-3.5 space-y-3">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <h3 class="text-xs font-extrabold text-white uppercase tracking-wider">
              <i class="fa-solid fa-user-check text-sky-400 mr-1"></i> Pendaftar & Member Aktif
            </h3>
            <input id="aluAdminSearchUser" type="text" placeholder="Cari nama / email..." class="alu-lux-input" style="max-width:220px;margin-bottom:0;padding:7px 10px !important;font-size:11px !important;" />
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-darkbg p-2.5 rounded-xl border border-white/10">
            <input id="admManualEmail" type="email" placeholder="Tambah manual: email@domain.com" class="alu-lux-input" style="margin-bottom:0;padding:7px 10px !important;font-size:11px !important;" />
            <select id="admManualPlan" class="alu-lux-select" style="margin-bottom:0;padding:7px 10px !important;font-size:11px !important;">
              <option value="trial">Trial (7 Hari Kuota)</option>
              <option value="weekly">Weekly (7 Hari)</option>
              <option value="monthly">Monthly (30 Hari)</option>
              <option value="lifetime">Life Time</option>
            </select>
            <button type="button" id="admBtnAddManual" class="alu-lux-btn-primary" style="padding:7px 10px;font-size:11px;">
              <i class="fa-solid fa-plus"></i> Tambah Member
            </button>
          </div>

          <div id="aluAdminUserList" class="space-y-2"></div>
        </div>

        <!-- TAB B: PENGATURAN HARGA, KURS & INFO -->
        <div id="admPanePricing" class="lux-card p-4 space-y-3 hidden">
          <h3 class="text-xs font-extrabold text-white uppercase tracking-wider">
            <i class="fa-solid fa-coins text-sky-400 mr-1"></i> Pengaturan Harga Paket & Auto-IDR
          </h3>

          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label class="text-[10px] font-bold text-gray-400">WEEKLY ACCESS ($ USD)</label>
              <input id="admCfgWeekly" type="number" step="0.1" class="alu-lux-input" />
            </div>
            <div>
              <label class="text-[10px] font-bold text-gray-400">MONTHLY ACCESS ($ USD)</label>
              <input id="admCfgMonthly" type="number" step="0.1" class="alu-lux-input" />
            </div>
            <div>
              <label class="text-[10px] font-bold text-gray-400">LIFE TIME ($ USD)</label>
              <input id="admCfgLifetime" type="number" step="0.1" class="alu-lux-input" />
            </div>
          </div>

          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label class="text-[10px] font-bold text-gray-400">KURS 1 USD KE RUPIAH (IDR)</label>
              <input id="admCfgKurs" type="number" class="alu-lux-input" />
            </div>
            <div>
              <label class="text-[10px] font-bold text-gray-400">NOMOR WA ADMIN (AWALAN 62)</label>
              <input id="admCfgWa" type="text" placeholder="6281234567890" class="alu-lux-input" />
            </div>
          </div>

          <div>
            <label class="text-[10px] font-bold text-gray-400">TEKS INFO BERJALAN (DASHBOARD HOME)</label>
            <input id="admCfgInfoText" type="text" class="alu-lux-input" />
          </div>

          <div id="admLiveIdrBox" style="background:#080b10;border:1px solid rgba(56,189,248,0.3);border-radius:12px;padding:11px;font-size:11px;" class="font-mono text-gray-300"></div>

          <button type="button" id="aluBtnSavePricing" class="alu-lux-btn-primary">
            <i class="fa-solid fa-floppy-disk"></i> SIMPAN PENGATURAN HARGA & KURS
          </button>
        </div>

        <!-- TAB C: UPLOAD QR & WALLET -->
        <div id="admPanePayment" class="lux-card p-4 space-y-3 hidden">
          <h3 class="text-xs font-extrabold text-white uppercase tracking-wider">
            <i class="fa-solid fa-qrcode text-sky-400 mr-1"></i> Upload QRIS & Wallet Crypto
          </h3>

          <div id="admMethodStatusBadges" class="grid grid-cols-2 sm:grid-cols-4 gap-2"></div>

          <div>
            <label class="text-[10px] font-bold text-gray-400">PILIH METODE YANG DIATUR</label>
            <select id="admPaySelectMethod" class="alu-lux-select">
              <option value="qris">QRIS / Local Bank Indonesia</option>
              <option value="usdt_trc20">USDT (TRC20)</option>
              <option value="usdt_bep20">USDT (BEP20)</option>
              <option value="btc">Bitcoin (BTC)</option>
            </select>
          </div>

          <div style="background:#080b10;border:1px dashed rgba(255,255,255,0.16);border-radius:14px;padding:14px;text-align:center;">
            <p class="text-[10px] font-mono text-gray-400 mb-2">PREVIEW GAMBAR QR</p>
            <img id="admQrPreviewImg" src="" alt="Preview QR" style="width:155px;height:155px;object-fit:contain;background:#ffffff;padding:5px;border-radius:10px;margin:0 auto 8px;display:none;" />
            <p id="admQrEmptyMsg" class="text-xs text-gray-500 py-5">Belum ada gambar QR diunggah</p>
            <button type="button" id="admBtnRemoveQr" class="hidden px-3 py-1 rounded-lg bg-red-500/15 border border-red-500/40 text-red-400 text-[10px] font-bold">
              <i class="fa-solid fa-trash"></i> Hapus Gambar QR
            </button>
          </div>

          <div>
            <label class="text-[10px] font-bold text-gray-400">UPLOAD GAMBAR QR BARU (DARI GALERI HP)</label>
            <input id="admQrFileInput" type="file" accept="image/*" class="alu-lux-input" />
          </div>

          <div>
            <label class="text-[10px] font-bold text-gray-400">ALAMAT WALLET / REKENING <span class="text-sky-400">(OPSIONAL — KOSONGKAN UNTUK QRIS)</span></label>
            <input id="admWalletAddrInput" type="text" placeholder="Kosongkan jika hanya memakai gambar QRIS..." class="alu-lux-input" />
          </div>

          <button type="button" id="aluBtnSaveMethod" class="alu-lux-btn-primary">
            <i class="fa-solid fa-check-circle"></i> SIMPAN METODE PEMBAYARAN
          </button>
        </div>
      </div>
    `;
    document.body.appendChild(adminEl);

    adminEl.querySelectorAll("[data-adm-tab]").forEach(btn => {
      btn.onclick = () => switchAdminSubTab(btn.dataset.admTab);
    });

    document.getElementById("aluAdminRefreshBtn").onclick = openLuxuryAdminDashboard;

    document.getElementById("aluAdminGoTerminal").onclick = () => {
      adminEl.classList.add("hidden");
      const loginView = document.getElementById("loginView") || document.getElementById("loginScreen");
      if (loginView) loginView.classList.add("hidden");
      const mainApp = document.getElementById("mainApp");
      if (mainApp) mainApp.classList.remove("hidden");
      injectHomeBannersAndHeaderAdminBtn();
    };

    document.getElementById("aluAdminLogout").onclick = () => {
      localStorage.removeItem("alu_is_admin");
      localStorage.removeItem("alu_admin_code");
      adminEl.classList.add("hidden");
      location.reload();
    };

    document.getElementById("aluAdminSearchUser").oninput = renderAdminUsers;
    document.getElementById("admBtnAddManual").onclick = addManualClientFromAdmin;
    ["admCfgWeekly", "admCfgMonthly", "admCfgLifetime", "admCfgKurs"].forEach(id => {
      document.getElementById(id).oninput = renderAdminLiveIdrPreview;
    });
    document.getElementById("aluBtnSavePricing").onclick = saveAdminPricing;
    document.getElementById("admPaySelectMethod").onchange = loadAdminMethodPreview;
    document.getElementById("admQrFileInput").onchange = handleAdminQrUpload;
    document.getElementById("admBtnRemoveQr").onclick = removeAdminQr;
    document.getElementById("aluBtnSaveMethod").onclick = saveAdminMethod;
  }

  function switchAdminSubTab(tab) {
    document.querySelectorAll("[data-adm-tab]").forEach(b => {
      b.classList.toggle("active", b.dataset.admTab === tab);
    });
    document.getElementById("admPaneUsers").classList.toggle("hidden", tab !== "users");
    document.getElementById("admPanePricing").classList.toggle("hidden", tab !== "pricing");
    document.getElementById("admPanePayment").classList.toggle("hidden", tab !== "payment");
  }

  async function openLuxuryAdminDashboard() {
    buildLuxuryAdminDashboard();
    const adminEl = document.getElementById("aluAdminDashboard");
    adminEl.classList.remove("hidden");

    await loadPublicConfig();
    try {
      await fetchAllUsersForAdmin();
    } catch (e) {
      alert(e.message);
    }

    document.getElementById("admCfgWeekly").value = state.cfg.weekly;
    document.getElementById("admCfgMonthly").value = state.cfg.monthly;
    document.getElementById("admCfgLifetime").value = state.cfg.lifetime;
    document.getElementById("admCfgKurs").value = state.cfg.kurs;
    document.getElementById("admCfgWa").value = state.cfg.wa;
    document.getElementById("admCfgInfoText").value = state.cfg.infoText;

    renderAdminKpis();
    renderAdminUsers();
    renderAdminLiveIdrPreview();
    renderAdminMethodBadges();
    loadAdminMethodPreview();
  }

  window.openLuxuryAdminDashboard = openLuxuryAdminDashboard;

  function renderAdminKpis() {
    const total = state.users.length;
    const pending = state.users.filter(u => u.approval === "PENDING" || u.status === "pending").length;
    const vip = state.users.filter(u => u.approval === "ACTIVE" && u.plan !== "trial").length;
    const trial = state.users.filter(u => u.plan === "trial").length;

    document.getElementById("aluAdminKpiGrid").innerHTML = `
      <div class="lux-card p-2.5 text-center">
        <p class="text-[9px] font-mono text-gray-400">TOTAL USER</p>
        <p class="text-lg font-black font-mono text-white">${total}</p>
      </div>
      <div class="lux-card p-2.5 text-center">
        <p class="text-[9px] font-mono text-gray-400">PENDING ACC</p>
        <p class="text-lg font-black font-mono text-amber-400">${pending}</p>
      </div>
      <div class="lux-card p-2.5 text-center">
        <p class="text-[9px] font-mono text-gray-400">VIP AKTIF</p>
        <p class="text-lg font-black font-mono text-emerald-400">${vip}</p>
      </div>
      <div class="lux-card p-2.5 text-center">
        <p class="text-[9px] font-mono text-gray-400">FREE TRIAL</p>
        <p class="text-lg font-black font-mono text-sky-400">${trial}</p>
      </div>
    `;
  }

  function renderAdminUsers() {
    const q = (document.getElementById("aluAdminSearchUser")?.value || "").toLowerCase().trim();
    const listEl = document.getElementById("aluAdminUserList");
    const filtered = state.users.filter(u =>
      !q || (u.nama || "").toLowerCase().includes(q) || (u.email || "").toLowerCase().includes(q)
    );

    if (!filtered.length) {
      listEl.innerHTML = `<p class="text-xs font-mono text-gray-500 text-center py-6">Tidak ada data user di database.</p>`;
      return;
    }

    listEl.innerHTML = filtered.map((u, idx) => {
      const access = evaluateUserAccess(u);
      const isPending = u.approval === "PENDING" || u.status === "pending";
      const badgeColor = isPending
        ? "bg-amber-500/15 text-amber-400 border-amber-500/35"
        : access.locked || access.blockLogin
          ? "bg-red-500/15 text-red-400 border-red-500/35"
          : "bg-emerald-500/15 text-emerald-400 border-emerald-500/35";

      return `
        <div class="alu-user-card">
          <div class="min-w-0">
            <div class="flex items-center gap-2 flex-wrap">
              <span class="text-xs font-extrabold text-white">${u.nama}</span>
              <span class="text-[9px] font-mono font-bold px-2 py-0.5 rounded-full border ${badgeColor}">
                ${isPending ? "PENDING" : "ACTIVE"} • ${access.badge}
              </span>
            </div>
            <p class="text-[11px] font-mono text-gray-400 truncate mt-0.5">${u.email}</p>
          </div>

          <div class="flex items-center gap-1.5 flex-wrap">
            <select id="admUserPlan_${idx}" class="alu-lux-select" style="width:auto;margin-bottom:0;padding:6px 8px !important;font-size:11px !important;">
              <option value="trial" ${u.plan === "trial" ? "selected" : ""}>Trial</option>
              <option value="weekly" ${u.plan === "weekly" ? "selected" : ""}>Weekly</option>
              <option value="monthly" ${u.plan === "monthly" ? "selected" : ""}>Monthly</option>
              <option value="lifetime" ${u.plan === "lifetime" ? "selected" : ""}>Life Time</option>
            </select>
            <button type="button" data-acc-email="${u.email}" data-acc-idx="${idx}" class="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/45 text-emerald-400 text-[11px] font-extrabold">
              <i class="fa-solid fa-check"></i> ACC
            </button>
            <button type="button" data-del-email="${u.email}" class="px-2.5 py-1.5 rounded-lg bg-red-500/15 border border-red-500/35 text-red-400 text-[11px] font-bold">
              <i class="fa-solid fa-trash"></i>
            </button>
          </div>
        </div>
      `;
    }).join("");

    const code = localStorage.getItem("alu_admin_code") || ADMIN_PASSWORD;

    listEl.querySelectorAll("[data-acc-email]").forEach(btn => {
      btn.onclick = async () => {
        const email = btn.dataset.accEmail;
        const idx = btn.dataset.accIdx;
        const plan = document.getElementById(`admUserPlan_${idx}`).value;
        btn.disabled = true;

        const res = await fetch(API_CLIENTS, {
          method: "PUT",
          headers: { "Content-Type": "application/json", "x-admin-code": code },
          body: JSON.stringify({ email, plan })
        });
        const data = await res.json();
        await fetchAllUsersForAdmin();
        renderAdminKpis();
        renderAdminUsers();
        alert(data.msg || "Status user diperbarui!");
      };
    });

    listEl.querySelectorAll("[data-del-email]").forEach(btn => {
      btn.onclick = async () => {
        const email = btn.dataset.delEmail;
        if (!confirm(`Hapus akun ${email} dari database?`)) return;
        await fetch(`${API_CLIENTS}?id=${encodeURIComponent(email)}`, {
          method: "DELETE",
          headers: { "x-admin-code": code }
        });
        await fetchAllUsersForAdmin();
        renderAdminKpis();
        renderAdminUsers();
      };
    });
  }

  async function addManualClientFromAdmin() {
    const email = (document.getElementById("admManualEmail").value || "").trim().toLowerCase();
    const plan = document.getElementById("admManualPlan").value;
    if (!email || !email.includes("@")) {
      alert("Masukkan email valid.");
      return;
    }
    const code = localStorage.getItem("alu_admin_code") || ADMIN_PASSWORD;
    const res = await fetch(API_CLIENTS, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-code": code },
      body: JSON.stringify({ email, status: plan })
    });
    const data = await res.json();
    alert(data.msg || "Selesai");
    if (data.ok) {
      document.getElementById("admManualEmail").value = "";
      await fetchAllUsersForAdmin();
      renderAdminKpis();
      renderAdminUsers();
    }
  }

  function renderAdminLiveIdrPreview() {
    const w = parseFloat(document.getElementById("admCfgWeekly").value) || 0;
    const m = parseFloat(document.getElementById("admCfgMonthly").value) || 0;
    const l = parseFloat(document.getElementById("admCfgLifetime").value) || 0;
    const k = parseInt(document.getElementById("admCfgKurs").value) || 16500;

    document.getElementById("admLiveIdrBox").innerHTML = `
      <p class="text-sky-400 font-bold mb-1"><i class="fa-solid fa-calculator"></i> Live Kalkulasi Auto-IDR (Saat user pilih QRIS/Bank):</p>
      <div class="grid grid-cols-3 gap-2 text-center mt-1.5">
        <div class="bg-black/40 rounded-lg p-1.5 border border-white/5">
          <p class="text-[9px] text-gray-400">WEEKLY ($${w})</p>
          <p class="font-bold text-white">${formatIDR(w, k)}</p>
        </div>
        <div class="bg-black/40 rounded-lg p-1.5 border border-white/5">
          <p class="text-[9px] text-gray-400">MONTHLY ($${m})</p>
          <p class="font-bold text-white">${formatIDR(m, k)}</p>
        </div>
        <div class="bg-black/40 rounded-lg p-1.5 border border-white/5">
          <p class="text-[9px] text-gray-400">LIFE TIME ($${l})</p>
          <p class="font-bold text-white">${formatIDR(l, k)}</p>
        </div>
      </div>
    `;
  }

  async function saveAdminPricing() {
    const newCfg = {
      weekly: parseFloat(document.getElementById("admCfgWeekly").value) || 1.5,
      monthly: parseFloat(document.getElementById("admCfgMonthly").value) || 5,
      lifetime: parseFloat(document.getElementById("admCfgLifetime").value) || 20,
      kurs: parseInt(document.getElementById("admCfgKurs").value) || 16500,
      wa: (document.getElementById("admCfgWa").value || "").trim(),
      infoText: (document.getElementById("admCfgInfoText").value || "").trim() || state.cfg.infoText
    };
    const code = localStorage.getItem("alu_admin_code") || ADMIN_PASSWORD;
    const res = await fetch(API_CLIENTS, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-code": code },
      body: JSON.stringify({ action: "save_config", cfg: newCfg })
    });
    const data = await res.json();
    if (data.ok) {
      state.cfg = data.cfg;
      updateDynamicLabels();
      alert("Pengaturan harga, kurs IDR, dan info berjalan tersimpan di database!");
    }
  }

  function renderAdminMethodBadges() {
    const box = document.getElementById("admMethodStatusBadges");
    if (!box) return;
    box.innerHTML = Object.entries(state.methods).map(([k, val]) => {
      const ready = Boolean(val.qr || val.address);
      return `
        <div class="bg-darkbg border ${ready ? "border-emerald-500/35" : "border-white/10"} rounded-xl p-2 text-center">
          <p class="text-[9px] font-bold text-gray-300 truncate">${val.label}</p>
          <p class="text-[9px] font-mono mt-0.5 ${ready ? "text-emerald-400" : "text-gray-500"}">
            ${ready ? "● TERPASANG" : "○ KOSONG"}
          </p>
        </div>
      `;
    }).join("");
  }

  function loadAdminMethodPreview() {
    const key = document.getElementById("admPaySelectMethod").value;
    const data = state.methods[key] || { qr: "", address: "" };
    tempQrBase64 = null;
    document.getElementById("admQrFileInput").value = "";
    document.getElementById("admWalletAddrInput").value = data.address || "";

    const img = document.getElementById("admQrPreviewImg");
    const empty = document.getElementById("admQrEmptyMsg");
    const rmBtn = document.getElementById("admBtnRemoveQr");

    if (data.qr) {
      img.src = data.qr;
      img.style.display = "block";
      empty.style.display = "none";
      rmBtn.classList.remove("hidden");
    } else {
      img.style.display = "none";
      empty.style.display = "block";
      rmBtn.classList.add("hidden");
    }
  }

  function handleAdminQrUpload(ev) {
    const file = ev.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function (e) {
      const img = new Image();
      img.onload = function () {
        const canvas = document.createElement("canvas");
        const max = 360;
        let w = img.width, h = img.height;
        if (w > h && w > max) { h = Math.round((h * max) / w); w = max; }
        else if (h > max) { w = Math.round((w * max) / h); h = max; }
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        tempQrBase64 = canvas.toDataURL("image/jpeg", 0.88);

        document.getElementById("admQrPreviewImg").src = tempQrBase64;
        document.getElementById("admQrPreviewImg").style.display = "block";
        document.getElementById("admQrEmptyMsg").style.display = "none";
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  }

  async function saveAdminMethod() {
    const key = document.getElementById("admPaySelectMethod").value;
    if (tempQrBase64 !== null) state.methods[key].qr = tempQrBase64;
    state.methods[key].address = (document.getElementById("admWalletAddrInput").value || "").trim();

    const code = localStorage.getItem("alu_admin_code") || ADMIN_PASSWORD;
    const res = await fetch(API_CLIENTS, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-code": code },
      body: JSON.stringify({ action: "save_methods", methods: state.methods })
    });
    const data = await res.json();
    if (data.ok) {
      state.methods = data.methods;
      renderAdminMethodBadges();
      loadAdminMethodPreview();
      alert(`Metode ${state.methods[key].label} tersimpan & aktif di layar member!`);
    }
  }

  async function removeAdminQr() {
    const key = document.getElementById("admPaySelectMethod").value;
    state.methods[key].qr = "";
    const code = localStorage.getItem("alu_admin_code") || ADMIN_PASSWORD;
    await fetch(API_CLIENTS, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-admin-code": code },
      body: JSON.stringify({ action: "save_methods", methods: state.methods })
    });
    renderAdminMethodBadges();
    loadAdminMethodPreview();
  }

  function updateDynamicLabels() {
    const { weekly, monthly, lifetime, kurs, infoText } = state.cfg;
    const wOpt = document.getElementById("aluOptRegWeekly");
    const mOpt = document.getElementById("aluOptRegMonthly");
    const lOpt = document.getElementById("aluOptRegLifetime");
    if (wOpt) wOpt.textContent = `Weekly Access ($${weekly} / ${formatIDR(weekly, kurs)})`;
    if (mOpt) mOpt.textContent = `Monthly Access ($${monthly} / ${formatIDR(monthly, kurs)})`;
    if (lOpt) lOpt.textContent = `Life Time ($${lifetime} / ${formatIDR(lifetime, kurs)})`;

    const infoEl = document.getElementById("aluRunningInfoText");
    if (infoEl) infoEl.innerHTML = `<i class="fa-solid fa-bullhorn text-sky-400 mr-1.5"></i> ${infoText}`;
  }

  // ==================== 8. INIT & WATCHER ====================
  async function init() {
    injectLuxuryAccessStyles();
    await loadPublicConfig();
    enhanceLoginView();
    injectHomeBannersAndHeaderAdminBtn();
    hookSignalConsumption();

    const savedEmail = localStorage.getItem("alu_active_user_email");
    if (savedEmail) {
      const user = await fetchCurrentUserFromDB(savedEmail);
      if (user) {
        const access = evaluateUserAccess(user);
        if (!access.blockLogin) {
          applyUserQuotaAndLocks(user);
        } else {
          localStorage.removeItem("alu_active_user_email");
        }
      }
    }

    setInterval(() => {
      enhanceLoginView();
      injectHomeBannersAndHeaderAdminBtn();
      hookSignalConsumption();
      if (state.currentUser) {
        applyUserQuotaAndLocks(state.currentUser);
      }
    }, 1000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();1
