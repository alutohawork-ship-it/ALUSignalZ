// ui-luxury-fix.js v400 — Branding Logo Z Biru, Responsive Landscape/Desktop Layout, 7-Tab Nav & Running Signal
(function () {
  if (window.__UI_LUXURY_INIT__) return;
  window.__UI_LUXURY_INIT__ = true;

  window.addEventListener('unhandledrejection', function (event) {
    const msg = String(event?.reason?.message || event?.reason || '');
    if (msg.includes('aliases')) {
      event.preventDefault();
    }
  });

  const EXTRA_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD', 'USTEC', 'US30', 'US500', 'DE30', 'UK100', 'JP225'];

  const PAIRS_LIST = [
    { val: 'XAUUSD', label: 'XAUUSD / Gold (Spot)' },
    { val: 'BTCUSD', label: 'BTCUSD / Bitcoin' },
    { val: 'ETHUSD', label: 'ETHUSD / Ethereum' },
    { val: 'GBPJPY', label: 'GBPJPY / Pound Yen' },
    { val: 'USDJPY', label: 'USDJPY / Dollar Yen' },
    { val: 'EURUSD', label: 'EURUSD / Euro Dollar' },
    { val: 'XAGUSD', label: 'XAGUSD / Silver (Spot)' },
    { val: 'GBPUSD', label: 'GBPUSD / Pound Dollar' },
    { val: 'USTEC', label: 'USTEC / NASDAQ 100' },
    { val: 'US30', label: 'US30 / Dow Jones' },
    { val: 'US500', label: 'US500 / S&P 500' },
    { val: 'DE30', label: 'DE30 / DAX 40' },
    { val: 'UK100', label: 'UK100 / FTSE 100' },
    { val: 'JP225', label: 'JP225 / Nikkei 225' }
  ];

  const ALL_TRACKED_PAIRS = PAIRS_LIST.map(p => p.val);

  let currentTab = 'home';
  const prevPx = ALL_TRACKED_PAIRS.reduce((acc, sym) => {
    acc[sym] = null;
    return acc;
  }, {});

  function normalizePair(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
  }

  function buildBlueZLogoHTML(sizePx = 38) {
    return `
      <div class="alu-z-badge-logo" style="width:${sizePx}px;height:${sizePx}px;border-radius:12px;background:linear-gradient(135deg,#0ea5e9 0%,#2563eb 100%);border:1px solid rgba(125,211,252,0.55);box-shadow:0 4px 16px rgba(14,165,233,0.4);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">
        <svg width="${Math.round(sizePx * 0.58)}" height="${Math.round(sizePx * 0.58)}" viewBox="0 0 24 24" fill="none">
          <path d="M4 5H20L8.5 19H20" stroke="#ffffff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M15.5 5H20L17.5 8" stroke="#bae6fd" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
    `;
  }

  function injectStyles() {
    if (document.getElementById('luxury-ui-css')) return;
    const style = document.createElement('style');
    style.id = 'luxury-ui-css';
    style.textContent = `
      body {
        background-color: #05070a !important;
        color: #f1f5f9 !important;
        padding-bottom: 76px !important;
        font-family: -apple-system, BlinkMacSystemFont, "Inter", "Segoe UI", sans-serif;
      }
      #mainApp header {
        background: rgba(11, 14, 20, 0.98);
        
        position: sticky;
        top: 0;
        z-index: 35;
        padding: 10px 14px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
        border-radius: 0 0 16px 16px;
      }
      .lux-card {
        background: linear-gradient(180deg, #121722 0%, #0c1017 100%) !important;
        border: 1px solid rgba(255, 255, 255, 0.08) !important;
        border-radius: 16px !important;
        box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45) !important;
      }
      .bg-cardbg {
        background: #10141d !important;
        border-color: rgba(255, 255, 255, 0.08) !important;
        border-radius: 16px !important;
      }
      .bg-darkbg {
        background: #080b10 !important;
        border-color: rgba(255, 255, 255, 0.07) !important;
      }
      #luxMainContainer {
        width: 100%;
        max-width: 540px;
        margin: 0 auto;
        flex: 1;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 8px 8px 0 8px;
      }
      #luxBottomNav {
        position: fixed;
        bottom: 0;
        left: 0;
        right: 0;
        z-index: 45;
        background: rgba(10, 13, 19, 0.99);
        
        border-top: 1px solid rgba(255, 255, 255, 0.08);
        padding: 5px 4px calc(5px + env(safe-area-inset-bottom));
      }
      .lux-nav-inner {
        max-width: 820px;
        margin: 0 auto;
        display: grid;
        grid-template-columns: repeat(7, 1fr);
        gap: 2px;
      }
      .lux-nav-btn {
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
        padding: 5px 2px;
        border-radius: 10px;
        color: #64748b;
        font-size: 9px;
        font-weight: 700;
        transition: all 0.2s ease;
        background: transparent;
        border: none;
        cursor: pointer;
        white-space: nowrap;
      }
      .lux-nav-btn i {
        font-size: 13.5px;
      }
      .lux-nav-btn.active {
        color: #38bdf8;
        background: rgba(56, 189, 248, 0.14);
      }
      .lux-nav-btn.active i {
        color: #38bdf8;
      }
      .lux-tab-pane {
        display: none;
        flex-direction: column;
        gap: 10px;
        width: 100%;
      }
      .lux-tab-pane.active {
        display: flex;
      }
      /* v400 widget Home semua lebar (CSS index hanya desktop) */
      #homeWidgetWrap { width: 100%; grid-column: 1 / -1; }
      body[data-alu-tab="home"] #pane-home.active > #homeWidgetWrap { display: block !important; grid-column: 1 / -1 !important; }
      #homeWidgetWrap .bq-grid { display: grid; grid-template-columns: repeat(12, minmax(0,1fr)); gap: 8px; }
      #homeWidgetWrap .bq-cell { height: 200px; overflow: auto; background: #0a0f1a; border: 1px solid rgba(56,189,248,.22); border-radius: 12px; padding: 6px; min-width: 0; }
      #homeWidgetWrap .bq-cell-sm { height: 164px; }
      #homeWidgetWrap .bq-ticker { height: 38px; overflow: hidden; background: #0a0f1a; border: 1px solid rgba(56,189,248,.22); border-radius: 12px; padding: 2px 6px; margin-bottom: 8px; }
      #homeWidgetWrap .bq-c5 { grid-column: span 5; } #homeWidgetWrap .bq-c4 { grid-column: span 4; }
      #homeWidgetWrap .bq-c3 { grid-column: span 3; } #homeWidgetWrap .bq-c6 { grid-column: span 6; } #homeWidgetWrap .bq-c7 { grid-column: span 7; } #homeWidgetWrap .bq-c8 { grid-column: span 8; }
      #homeWidgetWrap .bq-cell-chart { height: 260px; }
      @media (max-width: 767px) {
        #homeWidgetWrap .bq-c5, #homeWidgetWrap .bq-c4, #homeWidgetWrap .bq-c3, #homeWidgetWrap .bq-c6, #homeWidgetWrap .bq-c7, #homeWidgetWrap .bq-c8 { grid-column: span 12; }
        #homeWidgetWrap .bq-cell { height: 192px; } #homeWidgetWrap .bq-cell-sm { height: 156px; }
      }
      .lux-cd-badge {
        background: rgba(56, 189, 248, 0.12);
        border: 1px solid rgba(56, 189, 248, 0.35);
        color: #38bdf8;
        font-family: ui-monospace, monospace;
        font-size: 9px;
        font-weight: 800;
        padding: 2px 7px;
        border-radius: 6px;
        display: inline-flex;
        align-items: center;
        gap: 4px;
      }
      @keyframes luxMarqueeScroll {
        0% { transform: translateX(0%); }
        100% { transform: translateX(-50%); }
      }
      .lux-marquee-wrap {
        overflow: hidden;
        position: relative;
        width: 100%;
        mask-image: linear-gradient(to right, transparent, black 4%, black 96%, transparent);
        -webkit-mask-image: linear-gradient(to right, transparent, black 4%, black 96%, transparent);
      }
      .lux-marquee-track {
        display: inline-flex;
        align-items: center;
        gap: 12px;
        white-space: nowrap;
        width: max-content;
        animation: luxMarqueeScroll 26s linear infinite;
      }
      .lux-marquee-wrap:hover .lux-marquee-track,
      .lux-marquee-wrap:active .lux-marquee-track {
        animation-play-state: paused;
      }

      /* =====================================================================
         RESPONSIVE LANDSCAPE & DESKTOP / TABLET / HP DESKTOP MODE
         ===================================================================== */
      @media (min-width: 768px), (orientation: landscape) and (min-width: 560px) {
        body {
          padding-bottom: 52px !important;
        }
        #luxMainContainer {
          max-width: 100% !important;
          width: 100% !important;
          padding: 6px 12px 0 12px !important;
        }
        #luxBottomNav {
          padding: 4px 10px calc(4px + env(safe-area-inset-bottom));
        }
        .lux-nav-btn {
          flex-direction: row;
          gap: 6px;
          padding: 6px 8px;
          font-size: 11px;
        }
        .lux-nav-btn i {
          font-size: 13px;
        }

        /* HOME: Grid lebar 2 kolom utama + banner penuh di atas & session di bawah */
        #pane-home.active {
          display: grid !important;
          grid-template-columns: repeat(12, minmax(0, 1fr));
          align-items: start;
          gap: 8px;
        }
        #luxHomeSparkGrid { grid-column: span 5; }
        #luxExtraPairsStreamList { grid-column: span 7; }
        #pane-home > #sessionPanel { grid-column: span 5 !important; display: block !important; }
        #pane-home > #szHomeActiveSessionCard { grid-column: span 7; }
        @media (max-width: 1023px) {
          #luxHomeSparkGrid, #luxExtraPairsStreamList,
          #pane-home > #sessionPanel, #pane-home > #szHomeActiveSessionCard { grid-column: 1 / -1 !important; }
        }
        #homeAccessBannerWrap {
          grid-column: 1 / -1;
        }
        #luxExtraPairsStreamList {
          display: grid !important;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 8px;
          space-y: 0;
        }
        #luxExtraPairsStreamList > div {
          margin-top: 0 !important;
        }


        /* CHART-Z: Full Layar Penuh */
        #pane-chart.active {
          width: 100% !important;
          max-width: 100% !important;
        }

        /* SIGNAL Z: Split 2 Kolom Kiri (Kontrol & Kartu Signal) & Kanan (Chart, SMC, Rekap, Running) */
        #pane-signal.active {
          display: grid !important;
          grid-template-columns: minmax(310px, 42%) minmax(0, 58%);
          align-items: start;
          gap: 12px;
        }
        #sigLeftCol, #sigRightCol {
          display: flex;
          flex-direction: column;
          gap: 10px;
          min-width: 0;
        }

        /* VISION Z: Split 2 Kolom */
        #pane-vision.active {
          display: grid !important;
          grid-template-columns: 1fr 1fr;
          align-items: start;
          gap: 12px;
        }

        /* DESKTOP: Signal Z kiri kontrol, kanan bias + chart; Vision Z potret */
        @media (min-width: 1024px) {
          #pane-signal.active { grid-template-columns: minmax(320px, 34%) minmax(0, 1fr); }
          #sigCharts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; align-items: start; }
          #sigCharts > * { margin: 0 !important; min-width: 0; }
          #sigRightCol #biasGrid { grid-template-columns: repeat(6, minmax(0, 1fr)) !important; }
          #sigBottom { grid-column: 1 / -1; }
          #sigTabs { display: flex; gap: 8px; margin-bottom: 10px; }
          #sigTabs button { flex: 1; padding: 8px; border-radius: 8px; border: 1px solid #2a2f3d; color: #9ca3af; font-size: 12px; font-weight: 700; }
          #sigTabs button.on { background: #2962ff; border-color: #2962ff; color: #fff; }
          .sigTab > * { margin-bottom: 10px; }
          .sigTab[hidden] { display: none !important; }
          #pane-vision.active { grid-template-columns: minmax(0, 560px); justify-content: center; }
        }

        /* HISTORY: Split 2 Kolom */
        #pane-history.active {
          display: grid !important;
          grid-template-columns: minmax(290px, 42%) minmax(0, 58%);
          align-items: start;
          gap: 12px;
        }
        #histRightCol {
          display: flex;
          flex-direction: column;
          gap: 10px;
          min-width: 0;
        }

        /* NEWS & BOT: Lebar nyaman di tengah layar besar */
        #pane-news.active,
        #pane-bot.active { display: block !important; overflow: visible !important;
          max-width: 1180px;
          margin: 0 auto;
        }
      }

      /* Mode Fullscreen Chart-Z Manual */
      body.alu-chart-fullscreen #luxBottomNav {
        display: none !important;
      }
      body.alu-chart-fullscreen {
        padding-bottom: 4px !important;
      }
    `;
    document.head.appendChild(style);
  }

  // Perbarui Logo Z Biru, Warna Teks Biru "Alu Signal Z", & Subtitle "Trading Anywhere with AI" di Header & Login
  function patchHeaderAndLoginBranding() {
    const roots = [
      document.querySelector('#mainApp header'),
      document.getElementById('loginView'),
      document.getElementById('loginScreen'),
      document.getElementById('authScreen'),
      document.body,
    ].filter(Boolean);

    roots.forEach(root => {
      const allNodes = root.querySelectorAll('h1, h2, h3, p, span, div');
      allNodes.forEach(el => {
        if (el.children.length === 0) {
          const txt = (el.textContent || '').trim();
          if (/^alu\s*signal\s*z$/i.test(txt)) {
            el.style.color = '#38bdf8';
            el.style.setProperty('color', '#38bdf8', 'important');

            const parent = el.parentElement;
            if (parent) {
              parent.querySelectorAll('p, span, small, div').forEach(sub => {
                if (sub !== el && sub.children.length === 0) {
                  const stxt = (sub.textContent || '').trim();
                  if (/smc|ict|alchemist|xauusd/i.test(stxt)) {
                    sub.textContent = 'Trading Anywhere with AI';
                    sub.style.color = '#94a3b8';
                  }
                }
              });

              const rowParent = parent.parentElement;
              if (rowParent) {
                const iconBox = rowParent.firstElementChild;
                if (iconBox && iconBox !== parent && !iconBox.querySelector('.alu-z-badge-logo')) {
                  iconBox.innerHTML = buildBlueZLogoHTML(40);
                  iconBox.style.background = 'transparent';
                  iconBox.style.border = 'none';
                  iconBox.style.padding = '0';
                }
              }
            }
          } else if (/smc\s*x\s*ict|smc[\s•/|&-]*ict|alchemist\s*\(xauusd/i.test(txt)) {
            el.textContent = 'Trading Anywhere with AI';
          }
        }
      });

      const loginView = document.getElementById('loginView') || document.querySelector('[id*="login" i]');
      if (loginView && !loginView.dataset.zLogoPatched) {
        const iconHolders = loginView.querySelectorAll('div, span');
        iconHolders.forEach(box => {
          if (box.querySelector('.alu-z-badge-logo')) return;
          const hasBtc = box.querySelector('.fa-bitcoin, .fa-btc, [class*="bitcoin"]');
          const hasCoins = box.querySelector('.fa-coins, .fa-gem, svg');
          if ((hasBtc || hasCoins) && box.offsetWidth > 20 && box.offsetWidth < 130 && box.offsetHeight < 90) {
            box.innerHTML = buildBlueZLogoHTML(52);
            box.style.background = 'transparent';
            box.style.border = 'none';
            loginView.dataset.zLogoPatched = '1';
          }
        });
      }
    });
  }

  function startBrandingObserver() {
    patchHeaderAndLoginBranding();
    if (!document.body.dataset.aluBrandObs) {
      document.body.dataset.aluBrandObs = '1';
      let _bT = null; const obs = new MutationObserver(() => { if (_bT) return; _bT = setTimeout(() => { _bT = null; patchHeaderAndLoginBranding(); }, 300); });
      obs.observe(document.body, { childList: true, subtree: true, characterData: true });
    }
  }

  function updateMainHeaderVisibility(tab) {
    const header = document.querySelector('#mainApp header');
    if (!header) return;
    if (tab === 'home') {
      header.style.display = '';
      header.classList.remove('hidden');
    } else {
      header.style.display = 'none';
    }
  }

  function createPane(id) {
    const d = document.createElement('div');
    d.id = id;
    d.className = 'lux-tab-pane';
    return d;
  }

  function formatPairPrice(sym, val) {
    if (val == null || !Number.isFinite(Number(val))) return '--.--';
    const numVal = Number(val);
    if (typeof fmt === 'function' && (sym === 'XAUUSD' || sym === 'BTCUSD')) {
      return fmt(numVal);
    }
    let decimals = 2;
    if (sym === 'EURUSD' || sym === 'GBPUSD') decimals = 5;
    else if (sym === 'USDJPY' || sym === 'GBPJPY' || sym === 'XAGUSD') decimals = 3;
    else if (sym === 'ETHUSD' || sym === 'XAUUSD' || sym === 'BTCUSD') decimals = 2;
    return numVal.toLocaleString('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }

  function buildLuxuryLayout() {
    const mainApp = document.getElementById('mainApp');
    const mainEl = mainApp ? mainApp.querySelector('main') : null;
    if (!mainEl) return;

    startBrandingObserver();

    const streamPanel = document.getElementById('streamPanel');
    const highlightList = document.getElementById('highlightList');
    const sessionPanel = document.getElementById('sessionPanel');

    const marketSelect = document.getElementById('marketSelect');
    const marketCard = marketSelect ? marketSelect.closest('.bg-cardbg') : null;
    const styleContainer = document.getElementById('styleContainer');
    const botPanel = document.getElementById('botPanel');
    const visionPanel = document.getElementById('visionPanel');
    const biasPanel = document.getElementById('biasPanel');
    const signalBtn = document.getElementById('signalBtn');
    const standbyView = document.getElementById('standbyView');
    const signalCard = standbyView ? standbyView.parentElement : null;
    const chartPanel = document.getElementById('chartPanel');
    const smcPanel = document.getElementById('smcPanel');

    const calCard = document.getElementById('calCard');
    const recapCard = document.getElementById('recapCard');
    const histFilter = document.getElementById('histFilter');
    const historyCard = histFilter ? histFilter.closest('.bg-cardbg') : null;

    mainEl.id = 'luxMainContainer';
    mainEl.className = '';

    const panes = {
      home: createPane('pane-home'),
      news: createPane('pane-news'),
      chart: createPane('pane-chart'),
      signal: createPane('pane-signal'),
      vision: createPane('pane-vision'),
      bot: createPane('pane-bot'),
      history: createPane('pane-history')
    };

    const hiddenStore = document.createElement('div');
    hiddenStore.id = 'luxHiddenStore';
    hiddenStore.className = 'hidden';
    if (streamPanel) {
      streamPanel.classList.add('hidden');
      hiddenStore.appendChild(streamPanel);
    }
    if (highlightList) {
      highlightList.classList.add('hidden');
      hiddenStore.appendChild(highlightList);
    }

    // --- TAB 1: HOME ---
    const homeSparkGrid = document.createElement('div');
    homeSparkGrid.id = 'luxHomeSparkGrid';
    homeSparkGrid.className = 'grid grid-cols-2 gap-2.5';
    homeSparkGrid.innerHTML = ['XAUUSD', 'BTCUSD'].map(sym => `
      <div id="lux-card-${sym}" onclick="window.luxGoSignal('${sym}')" class="lux-card p-3 cursor-pointer active:scale-[0.98] transition relative overflow-hidden">
        <div class="flex items-center justify-between mb-1">
          <div class="flex items-center gap-1.5">
            <span class="w-5 h-5 rounded-full bg-darkbg border border-panelborder flex items-center justify-center text-[10px] font-black ${sym === 'XAUUSD' ? 'text-yellow-400' : 'text-orange-400'}">
              ${sym === 'XAUUSD' ? 'Au' : '₿'}
            </span>
            <div>
              <p class="text-[11px] font-extrabold text-white leading-none">${sym === 'XAUUSD' ? 'Gold Spot' : 'Bitcoin'}</p>
              <p class="text-[8px] font-mono text-gray-400 mt-0.5 flex items-center gap-1">
                <span>${sym}</span>
                <span id="lux-dot-${sym}" class="inline-block w-1.5 h-1.5 rounded-full bg-gray-500"></span>
              </p>
            </div>
          </div>
          <span id="lux-pct-${sym}" class="text-[9px] font-mono font-bold text-gray-400">0.00%</span>
        </div>
        <p id="lux-px-${sym}" class="text-sm font-black font-mono text-white tracking-tight my-1 transition-colors duration-150">--.--</p>
        <div class="w-full h-[50px] mt-1">
          <canvas id="lux-spark-${sym}" class="w-full h-full"></canvas>
        </div>
      </div>
    `).join('');

    const extraPairsRowsBox = document.createElement('div');
    extraPairsRowsBox.id = 'luxExtraPairsStreamList';
    extraPairsRowsBox.className = 'lux-card p-2.5 space-y-2';
    extraPairsRowsBox.innerHTML = EXTRA_PAIRS.map(sym => `
      <div id="lux-row-${sym}" onclick="window.luxGoSignal('${sym}')" class="bg-darkbg border border-panelborder/80 rounded-xl px-3 py-2 flex items-center justify-between gap-2.5 cursor-pointer hover:border-sky-500/40 active:scale-[0.99] transition">
        <div style="display:flex !important;align-items:center;gap:6px;min-width:82px;opacity:1 !important;visibility:visible !important;">
          <span id="lux-dot-${sym}" class="inline-block w-1.5 h-1.5 rounded-full bg-gray-500 shrink-0"></span>
          <span style="color:#ffffff !important;font-size:11px;font-family:ui-monospace,monospace;font-weight:800;letter-spacing:-0.01em;">${sym}</span>
        </div>
        <div class="flex-1 h-[28px] min-w-[65px]">
          <canvas id="lux-spark-${sym}" class="w-full h-full block"></canvas>
        </div>
        <div class="text-right min-w-[74px]">
          <p id="lux-px-${sym}" class="text-xs font-black font-mono text-white tracking-tight transition-colors duration-150">--.--</p>
          <span id="lux-pct-${sym}" class="text-[8px] font-mono font-bold text-gray-400">0.00%</span>
        </div>
      </div>
    `).join('');

    panes.home.appendChild(homeSparkGrid);
    panes.home.appendChild(extraPairsRowsBox);
    if (sessionPanel) { sessionPanel.classList.remove('hidden'); panes.home.appendChild(sessionPanel); }
    // v400: widget Biquote + aktivitas + APK masuk pane-home agar tata letak
    // Home satu grid padat dan visibilitas mengikuti tab, bukan tebakan.
    ['homeWidgetWrap', 'userActivityWrap', 'homeApkDownloadWrap'].forEach(id => {
      const el = document.getElementById(id);
      if (el) { el.classList.remove('hidden'); panes.home.appendChild(el); }
    });

    // --- TAB 2: NEWS ---
    const newsWrapper = document.createElement('div');
    newsWrapper.id = 'newsTabContainer';
    newsWrapper.className = 'lux-card p-3 space-y-2.5';
    newsWrapper.innerHTML = `
      <div class="flex items-center justify-between border-b border-panelborder pb-2">
        <span class="text-[10px] font-extrabold text-white tracking-wider flex items-center gap-1.5">
          <i class="fa-solid fa-newspaper text-sky-400"></i> ECONOMIC CALENDAR & MARKET NEWS
        </span>
        <span class="text-[8px] font-mono px-2 py-0.5 rounded bg-sky-500/15 text-sky-400 border border-sky-500/30">LIVE FEED</span>
      </div>
      <div id="newsReleaseMount" class="space-y-2 text-xs text-gray-300">
        <div id="newsList" class="space-y-2">
          <p class="text-[10px] text-gray-400 font-mono text-center py-6">Memuat jadwal rilis berita...</p>
        </div>
      </div>
    `;
    panes.news.appendChild(newsWrapper);

    // --- TAB 3: CHART-Z ---
    panes.chart.dataset.chartHost = '1';
    // Kembalikan Chart-Z: chart + SMC dipasang ke pane Chart-Z (sebelumnya ikut pindah ke pane Signal Z)
    const chartCol = document.createElement('div');
    chartCol.id = 'chartZCol';
    chartCol.className = 'flex flex-col gap-2.5';
    if (chartPanel) chartCol.appendChild(chartPanel);
    if (smcPanel) chartCol.appendChild(smcPanel);
    panes.chart.appendChild(chartCol);

    // --- TAB 4: SIGNAL Z (2 Kolom Kiri & Kanan untuk Landscape / Desktop) ---
    if (marketCard && marketSelect) {
      const existingOpts = new Set(Array.from(marketSelect.options).map(o => normalizePair(o.value)));
      PAIRS_LIST.forEach(p => {
        if (!existingOpts.has(p.val)) {
          const opt = document.createElement('option');
          opt.value = p.val;
          opt.textContent = p.label;
          marketSelect.appendChild(opt);
        }
      });

      const searchWrap = document.createElement('div');
      searchWrap.className = 'relative mb-1.5';
      searchWrap.innerHTML = `
        <div class="relative flex items-center">
          <i class="fa-solid fa-magnifying-glass text-gray-400 text-[10px] absolute left-2.5"></i>
          <input id="pairSearchInput" type="text" autocomplete="off" placeholder="Ketik pair (XAUUSD, BTCUSD, USTEC, US30, US500, DE30, UK100, JP225)..."
            class="w-full bg-darkbg border border-panelborder rounded-lg pl-7 pr-7 py-2 text-xs font-mono font-bold text-white focus:outline-none focus:border-sky-500">
          <button type="button" id="clearPairSearch" class="hidden absolute right-2 text-gray-400 hover:text-white text-xs"><i class="fa-solid fa-xmark"></i></button>
        </div>
        <div id="pairDropdownList" class="hidden absolute left-0 right-0 top-full mt-1 bg-cardbg border border-panelborder rounded-lg shadow-2xl z-30 max-h-40 overflow-y-auto"></div>
      `;
      marketSelect.parentNode.insertBefore(searchWrap, marketSelect);
      marketSelect.classList.add('hidden');
    }

    injectCountdownBadges(chartPanel, smcPanel);

    const signalDailyRecap = document.createElement('div');
    signalDailyRecap.id = 'signalDailyRecapBox';
    signalDailyRecap.className = 'lux-card p-2.5 space-y-1.5';
    signalDailyRecap.innerHTML = `
      <div class="flex justify-between items-center">
        <span class="text-[9px] font-bold text-gray-400 flex items-center gap-1"><i class="fa-solid fa-calendar-day text-sky-400"></i> REKAP HARIAN (TODAY)</span>
        <button onclick="window.luxSwitchTab('history')" class="text-[8px] font-mono text-sky-400 hover:underline">Lihat Kalender & Detail →</button>
      </div>
      <div id="sigDailyStatsGrid" class="grid grid-cols-4 gap-1.5 text-center font-mono"></div>
    `;

    const runningSignalBox = document.createElement('div');
    runningSignalBox.id = 'signalRunningMarqueeBox';
    runningSignalBox.className = 'lux-card p-2.5 space-y-1.5 border border-sky-500/25';
    runningSignalBox.innerHTML = `
      <div class="flex items-center justify-between">
        <span class="text-[9px] font-extrabold text-sky-400 tracking-wider flex items-center gap-1.5">
          <span class="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
          RUNNING SIGNAL Z • LIVE TICKER
        </span>
        <span id="runningSignalCountBadge" class="text-[8px] font-mono text-gray-400">LIVE</span>
      </div>
      <div class="lux-marquee-wrap bg-darkbg border border-panelborder/80 rounded-xl py-2 px-2">
        <div id="signalRunningTrack" class="lux-marquee-track text-[10px] font-mono"></div>
      </div>
    `;

    const sigLeftCol = document.createElement('div');
    sigLeftCol.id = 'sigLeftCol';
    sigLeftCol.className = 'flex flex-col gap-2.5';

    const sigRightCol = document.createElement('div');
    sigRightCol.id = 'sigRightCol';
    sigRightCol.className = 'flex flex-col gap-2.5';

    if (marketCard) sigLeftCol.appendChild(marketCard);
    if (biasPanel) sigLeftCol.appendChild(biasPanel);
    if (signalBtn) sigLeftCol.appendChild(signalBtn);
    if (signalCard) sigLeftCol.appendChild(signalCard);

    sigRightCol.appendChild(signalDailyRecap);
    sigRightCol.appendChild(runningSignalBox);

    panes.signal.appendChild(sigLeftCol);
    panes.signal.appendChild(sigRightCol);

    // --- TAB 5: VISION Z ---
    const visionDrawBox = document.createElement('div');
    visionDrawBox.id = 'visionDrawingCard';
    visionDrawBox.className = 'hidden lux-card p-2.5 space-y-2';
    visionDrawBox.innerHTML = `
      <div class="flex justify-between items-center">
        <span class="text-[9px] font-bold text-sky-400 flex items-center gap-1">
          <i class="fa-solid fa-pen-ruler"></i> VISUAL RE-DRAWING ENTRY / SL / TP (LTF)
        </span>
        <button onclick="window.redrawVisionOverlay()" class="text-[8px] font-mono px-2 py-0.5 rounded bg-darkbg border border-panelborder text-gray-300 hover:text-white">
          <i class="fa-solid fa-rotate"></i> Redraw
        </button>
      </div>
      <div class="relative w-full rounded-xl overflow-hidden border border-panelborder bg-black">
        <canvas id="visionOverlayCanvas" class="w-full h-auto block"></canvas>
      </div>
      <p class="text-[8px] font-mono text-gray-400 text-center">Garis Entry, SL, dan TP digambar otomatis di atas salinan chart LTF Anda.</p>
    `;

    const visionSlotTop = document.createElement('div');
    visionSlotTop.id = 'visionSlotTop';
    visionSlotTop.className = 'space-y-2';

    const visionSlotCard = document.createElement('div');
    visionSlotCard.id = 'visionSlotCard';
    visionSlotCard.className = 'space-y-2';

    const visLeft = document.createElement('div');
    visLeft.className = 'flex flex-col gap-2.5';
    if (visionPanel) visLeft.appendChild(visionPanel);
    visLeft.appendChild(visionSlotTop);

    const visRight = document.createElement('div');
    visRight.className = 'flex flex-col gap-2.5';
    visRight.appendChild(visionDrawBox);
    visRight.appendChild(visionSlotCard);

    panes.vision.appendChild(visLeft);
    panes.vision.appendChild(visRight);

    // --- TAB 6: BOT ---
    if (botPanel) {
      botPanel.classList.remove('hidden');
      panes.bot.appendChild(botPanel);
    }

    // --- TAB 7: HISTORY ---
    if (calCard) {
      calCard.classList.remove('hidden');
      panes.history.appendChild(calCard);
    }
    const histRightCol = document.createElement('div');
    histRightCol.id = 'histRightCol';
    histRightCol.className = 'flex flex-col gap-2.5';
    if (recapCard) histRightCol.appendChild(recapCard);
    if (historyCard) histRightCol.appendChild(historyCard);
    panes.history.appendChild(histRightCol);

    const activePanel = document.getElementById('szActiveSignalsPanel');
    mainEl.innerHTML = '';
    Object.values(panes).forEach(p => mainEl.appendChild(p));
    mainEl.appendChild(hiddenStore);
    arrangeSignalDesktop(activePanel);

    const nav = document.createElement('nav');
    nav.id = 'luxBottomNav';
    nav.innerHTML = `
      <div class="lux-nav-inner">
        <button class="lux-nav-btn active" data-lux-tab="home"><i class="fa-solid fa-house"></i><span>Home</span></button>
        <button class="lux-nav-btn" data-lux-tab="news"><i class="fa-solid fa-newspaper"></i><span>News</span></button>
        <button class="lux-nav-btn" data-lux-tab="chart"><i class="fa-solid fa-chart-line"></i><span>Chart-Z</span></button>
        <button class="lux-nav-btn" data-lux-tab="signal"><i class="fa-solid fa-bolt"></i><span>Signal Z</span></button>
        <button class="lux-nav-btn" data-lux-tab="vision"><i class="fa-solid fa-eye"></i><span>Vision Z</span></button>
        <button class="lux-nav-btn" data-lux-tab="bot"><i class="fa-solid fa-robot"></i><span>Bot</span></button>
        <button class="lux-nav-btn" data-lux-tab="history"><i class="fa-solid fa-clock-rotate-left"></i><span>History</span></button>
      </div>
    `;
    document.body.appendChild(nav);

    nav.addEventListener('click', e => {
      const btn = e.target.closest('[data-lux-tab]');
      if (btn) switchTab(btn.dataset.luxTab);
    });

    setupSearchablePair();
    hookVisionReDraw();
    hookLiveTickUpdates();
    updateRunningSignalTicker();
    if (window.__aluChartTab && typeof window.__aluChartTab.mount === 'function') {
      window.__aluChartTab.mount();
    }
  }

  // ── DESKTOP (>=1024px): Signal Z 1 layar ──
  function arrangeSignalDesktop(activePanel) {
    const $ = id => document.getElementById(id);
    const pane = $('pane-signal'), right = $('sigRightCol');
    if (window.innerWidth < 1024 || !pane || !right || $('sigCharts')) return;

    const charts = document.createElement('div');
    charts.id = 'sigCharts';
    const bottom = document.createElement('div');
    bottom.id = 'sigBottom';
    bottom.innerHTML = '<div id="sigTabs"><button type="button" data-t="sigKatalis" class="on">Katalis</button>'
      + '<button type="button" data-t="sigPnl">PnL</button></div>'
      + '<div id="sigKatalis" class="sigTab"></div><div id="sigPnl" class="sigTab" hidden></div>';
    pane.appendChild(bottom);

    // kanan: bias, chart, entry aktif, running ticker
    const ticker = $('signalRunningMarqueeBox');
    [$('biasPanel'), charts, activePanel || $('szActiveSignalsPanel'), ticker].forEach(el => { if (el) right.appendChild(el); });

    // bawah: katalis | rekap harian + history
    const news = $('intradayMacroCard');
    if (news) $('sigKatalis').appendChild(news);
    Array.from(right.children).forEach(el => {
      if (![$('biasPanel'), charts, $('szActiveSignalsPanel'), ticker].includes(el)) $('sigPnl').appendChild(el);
    });
    const hist = $('szHistoryPanel');
    if (hist) $('sigPnl').appendChild(hist);

    $('sigTabs').addEventListener('click', e => {
      const t = e.target.dataset.t;
      if (!t) return;
      bottom.querySelectorAll('#sigTabs button').forEach(b => b.classList.toggle('on', b === e.target));
      bottom.querySelectorAll('.sigTab').forEach(p => { p.hidden = p.id !== t; });
    });
  }

  function switchTab(tab) {
    currentTab = tab;
    document.body.dataset.aluTab = tab; // v400 sumber tab aktif untuk CSS/session/widget Home
    try { window.dispatchEvent(new CustomEvent('alu:tabchange', { detail: { tab } })); } catch (_) {}
    if (tab !== 'chart') {
      document.body.classList.remove('alu-chart-fullscreen');
    }
    updateMainHeaderVisibility(tab);

    document.querySelectorAll('.lux-tab-pane').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.lux-nav-btn').forEach(b => b.classList.toggle('active', b.dataset.luxTab === tab));

    const targetPane = document.getElementById('pane-' + tab);
    if (targetPane) targetPane.classList.add('active');

    const marketSel = document.getElementById('marketSelect');
    const styleContainer = document.getElementById('styleContainer');
    const signalBtn = document.getElementById('signalBtn');
    const standbyView = document.getElementById('standbyView');
    const signalCard = standbyView ? standbyView.parentElement : null;
    const marketCard = marketSel ? marketSel.closest('.bg-cardbg') : null;
    const botPanel = document.getElementById('botPanel');
    const visionPanel = document.getElementById('visionPanel');

    if (tab === 'chart') {
      if (window.__aluChartTab) {
        if (typeof window.__aluChartTab.mount === 'function') window.__aluChartTab.mount();
        if (typeof window.__aluChartTab.onShow === 'function') window.__aluChartTab.onShow();
      }
    } else if (tab === 'signal') {
      if (marketCard && styleContainer) marketCard.appendChild(styleContainer);
      const biasPanel = document.getElementById('biasPanel');
      // desktop: bias ada di kolom kanan, tombol Analisa tetap di kiri
      if (signalBtn && biasPanel && !document.getElementById('sigCharts')) biasPanel.after(signalBtn);
      if (signalCard && signalBtn) signalBtn.after(signalCard);

      const savedPair = normalizePair(document.getElementById('pairSearchInput')?.dataset.val) || 'XAUUSD';
      if (marketSel) {
        if (!Array.from(marketSel.options).some(o => normalizePair(o.value) === savedPair)) {
          const opt = document.createElement('option');
          opt.value = savedPair;
          opt.textContent = savedPair;
          marketSel.appendChild(opt);
        }
        if (marketSel.value !== savedPair) {
          marketSel.value = savedPair;
          if (typeof syncMarket === 'function') syncMarket();
        }
      }
      if (botPanel) botPanel.classList.add('hidden');
      if (styleContainer) styleContainer.classList.remove('hidden');
      if (signalBtn) signalBtn.classList.remove('hidden');
      if (signalCard) signalCard.classList.remove('hidden');
      updateRunningSignalTicker();
    } else if (tab === 'vision') {
      const vTop = document.getElementById('visionSlotTop');
      const vCard = document.getElementById('visionSlotCard');
      if (vTop && styleContainer) vTop.appendChild(styleContainer);
      if (vTop && signalBtn) vTop.appendChild(signalBtn);
      if (vCard && signalCard) vCard.appendChild(signalCard);

      if (marketSel && marketSel.value !== 'VISION') {
        marketSel.value = 'VISION';
        if (typeof syncMarket === 'function') syncMarket();
      }
      if (visionPanel) visionPanel.classList.remove('hidden');
      if (styleContainer) styleContainer.classList.remove('hidden');
      if (signalBtn) signalBtn.classList.remove('hidden');
      if (signalCard) signalCard.classList.remove('hidden');
      window.redrawVisionOverlay();
    } else if (tab === 'bot') {
      if (marketSel && marketSel.value !== 'AUTOBOT') {
        marketSel.value = 'AUTOBOT';
        if (typeof syncMarket === 'function') syncMarket();
      }
      if (botPanel) {
        botPanel.classList.remove('hidden');
        botPanel.style.display = '';
      }
      requestAnimationFrame(() => {
        if (typeof drawBotChart === 'function') { try { drawBotChart(); } catch (_) {} }
      });
    } else if (tab === 'history') {
      if (typeof renderCalendar === 'function') renderCalendar();
      if (typeof renderRecap === 'function') renderRecap();
      if (typeof renderHistory === 'function') renderHistory();
    } else if (tab === 'home') {
      patchHeaderAndLoginBranding();
      updateHomeSparklines();
    }

    window.scrollTo(0, 0);
  }

  window.luxSwitchTab = switchTab;
  window.luxGoSignal = function (pair) {
    const clean = normalizePair(pair) || 'XAUUSD';
    const inp = document.getElementById('pairSearchInput');
    if (inp) {
      inp.value = clean;
      inp.dataset.val = clean;
    }
    switchTab('signal');
  };

  function setupSearchablePair() {
    const inp = document.getElementById('pairSearchInput');
    const dd = document.getElementById('pairDropdownList');
    const clr = document.getElementById('clearPairSearch');
    const sel = document.getElementById('marketSelect');
    if (!inp || !dd || !sel) return;

    inp.value = 'XAUUSD';
    inp.dataset.val = 'XAUUSD';

    const applyPair = (rawVal) => {
      const val = normalizePair(rawVal);
      if (!val) return;
      if (!Array.from(sel.options).some(o => normalizePair(o.value) === val)) {
        const opt = document.createElement('option');
        opt.value = val;
        opt.textContent = val;
        sel.appendChild(opt);
      }
      inp.value = val;
      inp.dataset.val = val;
      dd.classList.add('hidden');
      if (clr) clr.classList.add('hidden');
      sel.value = val;
      if (typeof syncMarket === 'function') syncMarket();
    };

    const renderList = (q) => {
      const term = normalizePair(q);
      const filtered = PAIRS_LIST.filter(p => p.val.includes(term) || p.label.toUpperCase().includes(term));
      if (!filtered.length) {
        dd.innerHTML = `<div class="p-2.5 text-[10px] font-mono text-gray-400">Pair "${term}" tidak tersedia.</div>`;
      } else {
        dd.innerHTML = filtered.map(p => `
          <div data-pick-pair="${p.val}" class="px-3 py-2 text-xs font-mono hover:bg-panelborder cursor-pointer flex justify-between items-center border-b border-panelborder/50 last:border-0">
            <span class="font-bold text-white">${p.val}</span>
            <span class="text-[9px] text-gray-400">${p.label}</span>
          </div>
        `).join('');
      }
      dd.classList.remove('hidden');
    };

    inp.addEventListener('focus', () => { inp.select(); renderList(''); });
    inp.addEventListener('input', () => {
      if (clr) clr.classList.toggle('hidden', !inp.value);
      renderList(inp.value);
    });
    inp.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const term = normalizePair(inp.value);
        const match = PAIRS_LIST.find(p => p.val === term || p.val.includes(term));
        if (match) {
          e.preventDefault();
          applyPair(match.val);
        }
      }
    });
    if (clr) {
      clr.addEventListener('click', () => {
        inp.value = '';
        clr.classList.add('hidden');
        inp.focus();
        renderList('');
      });
    }

    dd.addEventListener('click', e => {
      const item = e.target.closest('[data-pick-pair]');
      if (!item) return;
      applyPair(item.dataset.pickPair);
    });

    document.addEventListener('click', e => {
      if (!inp.contains(e.target) && !dd.contains(e.target)) dd.classList.add('hidden');
    });
  }

  function injectCountdownBadges(chartPanel, smcPanel) {
    if (chartPanel) {
      const topRow = chartPanel.querySelector('.flex.flex-wrap.justify-between');
      if (topRow && !document.getElementById('liveMapCountdown')) {
        const badge = document.createElement('span');
        badge.id = 'liveMapCountdown';
        badge.className = 'lux-cd-badge';
        badge.innerHTML = '<i class="fa-regular fa-clock"></i> M1: --s';
        topRow.appendChild(badge);
      }
    }
    if (smcPanel) {
      const infoP = document.getElementById('smcInfo');
      if (infoP && !document.getElementById('smcHeaderBar')) {
        const bar = document.createElement('div');
        bar.id = 'smcHeaderBar';
        bar.className = 'flex flex-wrap justify-between items-center gap-1 pb-1';
        infoP.parentNode.insertBefore(bar, infoP);
        bar.appendChild(infoP);

        const rightGroup = document.createElement('div');
        rightGroup.className = 'flex items-center gap-1.5';
        rightGroup.innerHTML = `
          <span id="smcActiveBadge" class="hidden text-[8px] font-mono font-bold px-2 py-0.5 rounded border bg-blue-500/20 text-blue-400 border-blue-500/40"></span>
          <span id="smcMapCountdown" class="lux-cd-badge"><i class="fa-regular fa-clock"></i> --:--</span>
        `;
        bar.appendChild(rightGroup);
      }
    }
  }

  let lastTickerHash = '';
  function updateRunningSignalTicker() {
    const track = document.getElementById('signalRunningTrack');
    const badge = document.getElementById('runningSignalCountBadge');
    if (!track) return;

    const items = [];

    const activeCard = document.getElementById('activeCard');
    if (activeCard && !activeCard.classList.contains('hidden')) {
      const pair = document.getElementById('cardMarket')?.textContent?.trim() ||
                   document.getElementById('marketSelect')?.value || 'XAUUSD';
      const dir = (document.getElementById('sigBadge')?.textContent || 'ACTIVE').trim();
      const entry = (document.getElementById('cardZone')?.textContent || '').trim();
      const tp1 = (document.getElementById('lv-tp1')?.textContent || '').trim();
      const sl = (document.getElementById('lv-sl')?.textContent || '').trim();
      const statusTxt = (document.getElementById('tradeStatus')?.textContent || 'RUNNING').trim();
      items.push({
        pair,
        dir,
        detail: `Entry ${entry}${tp1 ? ' • TP1 ' + tp1 : ''}${sl ? ' • SL ' + sl : ''}`,
        status: statusTxt || 'RUNNING',
        tone: /SELL/i.test(dir) ? 'bear' : 'bull',
      });
    }

    try {
      const rawHist = (typeof tradeHistory !== 'undefined' && Array.isArray(tradeHistory))
        ? tradeHistory
        : JSON.parse(localStorage.getItem('tradeHistory') || localStorage.getItem('alu_history') || '[]');
      if (Array.isArray(rawHist)) {
        rawHist.slice(0, 12).forEach(h => {
          const pair = h.symbol || h.pair || h.market || 'XAUUSD';
          const dir = (h.type || h.side || h.signal || 'SIGNAL').toUpperCase();
          const entry = h.entry || h.zone || '';
          const res = h.result || h.status || (Number(h.pips) > 0 ? `+${h.pips} pip` : Number(h.pips) < 0 ? `${h.pips} pip` : 'DONE');
          items.push({
            pair,
            dir,
            detail: entry ? `@ ${entry}` : '',
            status: String(res).toUpperCase(),
            tone: /WIN|\+/i.test(String(res)) ? 'win' : /LOSE|SL|-/i.test(String(res)) ? 'lose' : (/SELL/i.test(dir) ? 'bear' : 'bull'),
          });
        });
      }
    } catch (e) {}

    if (items.length <= 1) {
      const histEls = document.querySelectorAll('#historyList > div');
      histEls.forEach((el, idx) => {
        if (idx >= 10) return;
        const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt && txt.length > 4 && !/belum ada/i.test(txt)) {
          items.push({
            pair: 'HISTORY',
            dir: `#${idx + 1}`,
            detail: txt.slice(0, 56),
            status: /WIN|\+/i.test(txt) ? 'WIN' : /LOSE|SL/i.test(txt) ? 'LOSE' : 'LOG',
            tone: /WIN|\+/i.test(txt) ? 'win' : /LOSE|SL/i.test(txt) ? 'lose' : 'neutral',
          });
        }
      });
    }

    if (!items.length) {
      ['XAUUSD', 'BTCUSD', 'GBPJPY', 'EURUSD', 'XAGUSD', 'USTEC', 'US30'].forEach(sym => {
        const pObj = (typeof prices !== 'undefined' && prices && prices[sym]) ? prices[sym] : null;
        const px = pObj && Number.isFinite(Number(pObj.price)) ? formatPairPrice(sym, pObj.price) : 'SCANNING...';
        items.push({
          pair: sym,
          dir: 'SIGNAL Z',
          detail: `Live Bid: ${px}`,
          status: 'READY',
          tone: 'neutral',
        });
      });
    }

    if (badge) badge.textContent = `${items.length} FEED`;

    const pillHtml = items.map(it => {
      const colorCls = it.tone === 'win' || it.tone === 'bull'
        ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
        : it.tone === 'lose' || it.tone === 'bear'
          ? 'text-red-400 border-red-500/30 bg-red-500/10'
          : 'text-sky-400 border-sky-500/30 bg-sky-500/10';
      return `
        <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border ${colorCls}">
          <strong class="text-white">${it.pair}</strong>
          <span class="font-extrabold">${it.dir}</span>
          <span class="text-gray-300">${it.detail}</span>
          <span class="px-1.5 py-0.2 rounded bg-black/40 font-bold">[${it.status}]</span>
        </span>
      `;
    }).join('');

    const hash = items.map(i => `${i.pair}:${i.dir}:${i.detail}:${i.status}`).join('|');
    if (hash !== lastTickerHash) {
      lastTickerHash = hash;
      track.innerHTML = pillHtml + pillHtml;
    }
  }

  function updateCountdownsAndRecap() {
    const now = Date.now();
    const m1Rem = 60 - Math.floor((now % 60000) / 1000);
    const lmCd = document.getElementById('liveMapCountdown');
    if (lmCd) lmCd.innerHTML = `<i class="fa-regular fa-clock"></i> M1: ${String(m1Rem).padStart(2, '0')}s`;

    const activeSmcBtn = document.querySelector('.smc-tf-btn.active');
    const tf = activeSmcBtn ? activeSmcBtn.dataset.tf : '5m';
    const tfMinMap = { '1m': 1, '5m': 5, '15m': 15, '1h': 60, '4h': 240 };
    const tfMs = (tfMinMap[tf] || 5) * 60000;
    const remSec = Math.max(0, Math.floor((tfMs - (now % tfMs)) / 1000));
    const mm = Math.floor(remSec / 60);
    const ss = remSec % 60;
    const smcCd = document.getElementById('smcMapCountdown');
    if (smcCd) smcCd.innerHTML = `<i class="fa-regular fa-clock"></i> ${tf.toUpperCase()}: ${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;

    const trStatus = document.getElementById('tradeStatus');
    const smcAct = document.getElementById('smcActiveBadge');
    if (trStatus && smcAct) {
      if (!trStatus.classList.contains('hidden') && trStatus.textContent) {
        smcAct.textContent = trStatus.textContent;
        smcAct.className = trStatus.className;
        smcAct.classList.remove('hidden');
      } else {
        smcAct.classList.add('hidden');
      }
    }

    const sigGrid = document.getElementById('sigDailyStatsGrid');
    if (sigGrid) {
      const w = document.getElementById('sumWin')?.textContent || '+0 pip';
      const l = document.getElementById('sumLose')?.textContent || '-0 pip';
      const tot = document.getElementById('sumTotal')?.textContent || '0 pip';
      const wr = document.getElementById('sumRatio')?.textContent || '0%';
      sigGrid.innerHTML = `
        <div class="bg-darkbg border border-emerald-500/25 rounded-lg p-1.5">
          <p class="text-[7px] text-gray-400">WIN</p>
          <p class="text-[10px] font-bold text-emerald-400">${w}</p>
        </div>
        <div class="bg-darkbg border border-red-500/25 rounded-lg p-1.5">
          <p class="text-[7px] text-gray-400">LOSE</p>
          <p class="text-[10px] font-bold text-red-400">${l}</p>
        </div>
        <div class="bg-darkbg border border-panelborder rounded-lg p-1.5">
          <p class="text-[7px] text-gray-400">NET PNL</p>
          <p class="text-[10px] font-bold text-white">${tot}</p>
        </div>
        <div class="bg-darkbg border border-panelborder rounded-lg p-1.5">
          <p class="text-[7px] text-gray-400">WIN RATE</p>
          <p class="text-[10px] font-bold text-sky-400">${wr}</p>
        </div>
      `;
    }

    if (currentTab === 'signal') {
      updateRunningSignalTicker();
    }
  }

  function hookLiveTickUpdates() {
    if (typeof window.addTick === 'function' && !window.__LUX_TICK_HOOKED__) {
      window.__LUX_TICK_HOOKED__ = true;
      const origAddTick = window.addTick;
      window.addTick = function (k, p) {
        const res = origAddTick.apply(this, arguments);
        const cleanK = normalizePair(k);
        if (currentTab === 'home' && ALL_TRACKED_PAIRS.includes(cleanK)) {
          updateHomeSparklines();
        }
        return res;
      };
    }
  }

  function updateHomeSparklines() {
    if (currentTab !== 'home') return;
    const now = Date.now();

    ALL_TRACKED_PAIRS.forEach(sym => {
      const pxEl = document.getElementById('lux-px-' + sym);
      const pctEl = document.getElementById('lux-pct-' + sym);
      const dotEl = document.getElementById('lux-dot-' + sym);
      const canvas = document.getElementById('lux-spark-' + sym);
      if (!canvas) return;

      const pObj = (typeof prices !== 'undefined' && prices && prices[sym]) ? prices[sym] : null;
      const liveVal = pObj && Number.isFinite(Number(pObj.price)) ? Number(pObj.price) : null;
      const isLive = !!(pObj && (now - (pObj.recv || 0) < 30000));

      if (dotEl) {
        dotEl.className = 'inline-block w-1.5 h-1.5 rounded-full shrink-0 ' + (isLive ? 'bg-emerald-400 animate-pulse' : 'bg-gray-500');
      }

      let pts = [];
      if (typeof hist !== 'undefined' && hist && Array.isArray(hist[sym]) && hist[sym].length > 1) {
        pts = hist[sym].slice(-60).map(h => h.p).filter(Number.isFinite);
      }
      if (pts.length < 2 && typeof candles !== 'undefined' && candles && candles[sym] && Array.isArray(candles[sym][1])) {
        pts = candles[sym][1].slice(-60).map(c => c.close).filter(Number.isFinite);
      }
      if (pts.length < 2 && typeof seriesRows === 'function') {
        try {
          const rows = seriesRows(sym, '5m');
          if (rows && rows.length > 1) pts = rows.slice(-60).map(r => r.c).filter(Number.isFinite);
        } catch {}
      }
      if (liveVal != null && (!pts.length || pts[pts.length - 1] !== liveVal)) {
        pts.push(liveVal);
      }

      const displayPx = liveVal != null ? liveVal : (pts.length ? pts[pts.length - 1] : null);
      if (pxEl) {
        pxEl.textContent = formatPairPrice(sym, displayPx);

        if (prevPx[sym] != null && displayPx != null && displayPx !== prevPx[sym]) {
          pxEl.classList.remove('text-white', 'text-emerald-400', 'text-red-400');
          pxEl.classList.add(displayPx > prevPx[sym] ? 'text-emerald-400' : 'text-red-400');
          setTimeout(() => {
            pxEl.classList.remove('text-emerald-400', 'text-red-400');
            pxEl.classList.add('text-white');
          }, 260);
        }
        if (displayPx != null) prevPx[sym] = displayPx;
      }

      let pct = 0;
      if (pts.length >= 2 && pts[0] > 0) {
        pct = ((pts[pts.length - 1] - pts[0]) / pts[0]) * 100;
      } else if (typeof candles !== 'undefined' && candles && candles[sym] && candles[sym][15] && candles[sym][15].length && displayPx != null) {
        const o = candles[sym][15][candles[sym][15].length - 1].open;
        if (o > 0) pct = ((displayPx - o) / o) * 100;
      }

      const isNeg = pct < 0;
      if (pctEl) {
        const sign = pct > 0 ? '+' : '';
        pctEl.textContent = (isNeg ? '▼ ' : '▲ ') + sign + pct.toFixed(2) + '%';
        pctEl.className = `text-[9px] font-mono font-bold ${pct > 0 ? 'text-emerald-400' : pct < 0 ? 'text-red-400' : 'text-gray-400'}`;
      }

      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height || pts.length < 2) return;
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);

      const min = Math.min(...pts);
      const max = Math.max(...pts);
      const span = max - min || (displayPx ? displayPx * 0.0005 : 1);
      const w = rect.width;
      const h = rect.height;
      const padY = 4;

      const lineColor = isNeg ? '#f87171' : '#38bdf8';
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, isNeg ? 'rgba(248, 113, 113, 0.30)' : 'rgba(56, 189, 248, 0.30)');
      grad.addColorStop(1, 'rgba(5, 7, 10, 0.0)');

      const xAt = i => (i / (pts.length - 1)) * (w - 8) + 2;
      const yAt = v => padY + (1 - (v - min) / span) * (h - padY * 2);

      ctx.beginPath();
      pts.forEach((v, i) => {
        const x = xAt(i);
        const y = yAt(v);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = lineColor;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.lineTo(xAt(pts.length - 1), h);
      ctx.lineTo(xAt(0), h);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      const lastX = xAt(pts.length - 1);
      const lastY = yAt(pts[pts.length - 1]);
      ctx.beginPath();
      ctx.arc(lastX, lastY, 2.8, 0, Math.PI * 2);
      ctx.fillStyle = isNeg ? '#f87171' : '#38bdf8';
      ctx.fill();
    });
  }

  function hookVisionReDraw() {
    if (typeof window.refreshCard === 'function') {
      const origRefreshCard = window.refreshCard;
      window.refreshCard = function () {
        origRefreshCard.apply(this, arguments);
        if (currentTab === 'vision') window.redrawVisionOverlay();
      };
    }
  }

  window.redrawVisionOverlay = function () {
    const box = document.getElementById('visionDrawingCard');
    const canvas = document.getElementById('visionOverlayCanvas');
    if (!box || !canvas) return;

    const imgs = document.querySelectorAll('#visionPreview img');
    const activeCard = document.getElementById('activeCard');
    const isCardVisible = activeCard && !activeCard.classList.contains('hidden');

    if (!imgs.length || !isCardVisible) {
      box.classList.add('hidden');
      return;
    }

    const ltfImgSrc = imgs[imgs.length - 1].src;
    const sigType = (document.getElementById('sigBadge')?.textContent || 'BUY').trim();
    const entryTxt = (document.getElementById('cardZone')?.textContent || '').split('-')[0].trim();
    const slTxt = (document.getElementById('lv-sl')?.textContent || '').trim();
    const tp1Txt = (document.getElementById('lv-tp1')?.textContent || '').trim();
    const tp2Txt = (document.getElementById('lv-tp2')?.textContent || '').trim();
    const tp3Txt = (document.getElementById('lv-tp3')?.textContent || '').trim();

    const parseNum = s => parseFloat(String(s).replace(/,/g, ''));
    const entry = parseNum(entryTxt);
    const sl = parseNum(slTxt);
    const tp1 = parseNum(tp1Txt);
    const tp2 = parseNum(tp2Txt);
    const tp3 = parseNum(tp3Txt);

    if (!Number.isFinite(entry) || !Number.isFinite(sl)) {
      box.classList.add('hidden');
      return;
    }

    box.classList.remove('hidden');

    const img = new Image();
    img.onload = () => {
      const W = img.width || 800;
      const H = img.height || 450;
      canvas.width = W;
      canvas.height = H;
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, W, H);

      ctx.fillStyle = 'rgba(5, 7, 10, 0.22)';
      ctx.fillRect(0, 0, W, H);

      const levels = [
        { label: `ENTRY (${sigType})`, val: entry, color: '#38bdf8', dash: [] },
        { label: 'STOP LOSS', val: sl, color: '#f87171', dash: [8, 6] },
        { label: 'TP 1', val: tp1, color: '#34d399', dash: [6, 4] },
        { label: 'TP 2', val: tp2, color: '#10b981', dash: [6, 4] },
        { label: 'TP 3', val: tp3, color: '#fbbf24', dash: [6, 4] }
      ].filter(l => Number.isFinite(l.val));

      const vals = levels.map(l => l.val);
      const minV = Math.min(...vals);
      const maxV = Math.max(...vals);
      const span = maxV - minV || 1;
      const padTop = H * 0.14;
      const padBot = H * 0.14;
      const yOf = v => padTop + (1 - (v - minV) / span) * (H - padTop - padBot);

      const startX = Math.round(W * 0.35);
      const endX = W - 12;

      const yEntry = yOf(entry);
      const ySl = yOf(sl);
      ctx.fillStyle = 'rgba(239, 68, 68, 0.15)';
      ctx.fillRect(startX, Math.min(yEntry, ySl), endX - startX, Math.abs(ySl - yEntry));

      const tps = [tp3, tp2, tp1].filter(Number.isFinite);
      if (tps.length) {
        const yTpMax = yOf(tps[0]);
        ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
        ctx.fillRect(startX, Math.min(yEntry, yTpMax), endX - startX, Math.abs(yTpMax - yEntry));
      }

      const fontSize = Math.max(12, Math.round(W * 0.016));
      ctx.font = `bold ${fontSize}px ui-monospace, monospace`;

      levels.forEach(l => {
        const y = yOf(l.val);
        ctx.save();
        ctx.strokeStyle = l.color;
        ctx.lineWidth = Math.max(2, Math.round(W * 0.0025));
        ctx.setLineDash(l.dash);
        ctx.beginPath();
        ctx.moveTo(startX, y);
        ctx.lineTo(endX, y);
        ctx.stroke();
        ctx.restore();

        const tag = `${l.label}: ${l.val}`;
        const tw = ctx.measureText(tag).width + 14;
        const th = fontSize + 8;
        const bx = endX - tw;
        const by = Math.max(4, Math.min(H - th - 4, y - th / 2));

        ctx.fillStyle = '#090d16';
        ctx.fillRect(bx, by, tw, th);
        ctx.strokeStyle = l.color;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bx, by, tw, th);

        ctx.fillStyle = l.color;
        ctx.textBaseline = 'middle';
        ctx.fillText(tag, bx + 7, by + th / 2);
      });
    };
    img.src = ltfImgSrc;
  };

  window.SignalZExtraPairs = EXTRA_PAIRS;

  function init() {
    injectStyles();
    startBrandingObserver();
    buildLuxuryLayout();
    switchTab('home');
    let _luxTick = 0;
    setInterval(() => {
      if (document.hidden) return;
      _luxTick++;
      updateCountdownsAndRecap();
      hookLiveTickUpdates();
      if (_luxTick % 3 === 0) {
        const homePane = document.getElementById('pane-home');
        if (homePane && homePane.classList.contains('active')) updateHomeSparklines();
      }
    }, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
