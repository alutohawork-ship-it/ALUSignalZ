// signalz-fix.js — Dedicated Module for Signal Z Tab Only (v253)
// - Replaces text search & scrolling dropdown with a clean 2-row Badge Pair Selector
// - Audio alert + TTS ("Buy Order filled" / "Sell Order filled") when limit triggers
// - 2-line Entry + Spread Buffer (yellow dashed: below Entry for SELL, above Entry for BUY)
// - Locks USER ACTIVITY exclusively to Home tab so Signal Z cards never flicker
(function () {
  if (window.__SZ_SIGNALZ_MODULE_INIT__) return;
  window.__SZ_SIGNALZ_MODULE_INIT__ = true;

  const INFO_COPY = {
    id: 'Aturan SignalZ: Tap Badge Pair (2 baris tanpa scroll) → Pilih Style → Analyze Signal. Garis kuning putus-putus adalah batas Spread Buffer (bawah Entry untuk SELL, atas Entry untuk BUY) agar limit tidak meleset kena spread.',
    en: 'SignalZ Rules: Tap a Pair Badge (2-row layout, no scrolling) → Select Style → Analyze Signal. The yellow dashed line is the Spread Buffer (below Entry for SELL, above Entry for BUY) to prevent spread misses.'
  };

  const DEFAULT_PAIRS = [
    { value: 'XAUUSD', label: 'XAUUSD' },
    { value: 'BTCUSD', label: 'BTCUSD' },
    { value: 'ETHUSD', label: 'ETHUSD' },
    { value: 'EURUSD', label: 'EURUSD' },
    { value: 'GBPUSD', label: 'GBPUSD' },
    { value: 'GBPJPY', label: 'GBPJPY' },
    { value: 'USDJPY', label: 'USDJPY' },
    { value: 'US30',   label: 'US30' },
    { value: 'USTEC',  label: 'USTEC' },
    { value: 'US500',  label: 'US500' },
    { value: 'DE30',   label: 'DE30' },
    { value: 'JP225',  label: 'JP225' }
  ];

  const SPREAD_BUFFER_PIPS = {
    XAUUSD: 2.5, XAUUSDT: 2.5, XAGUSD: 2.0, USOIL: 2.0, UKOIL: 2.0,
    BTCUSD: 15.0, BTCUSDT: 15.0, ETHUSD: 4.0, ETHUSDT: 4.0, SOLUSD: 2.0,
    USTEC: 3.0, USTECX100: 3.0, NAS100: 3.0,
    US30: 3.5, USA30: 3.5, US500: 1.2, SPX500: 1.2,
    DE30: 2.5, GER40: 2.5, JP225: 4.0, JPN225: 4.0,
    GBPJPY: 2.0, EURJPY: 1.6, USDJPY: 1.4, GBPAUD: 2.2, GBPNZD: 2.5
  };

  const MAX_PIPS_BY_STYLE = { SCALPING: 35, INTRADAY: 70, SWING: 160 };
  const MIN_PIPS_BY_STYLE = { SCALPING: 4, INTRADAY: 8, SWING: 18 };

  const PAIR_PIPS_LIMIT = {
    XAUUSD:    { MIN: 15, MAX: { SCALPING: 80,  INTRADAY: 180, SWING: 400 } },
    XAUUSDT:   { MIN: 15, MAX: { SCALPING: 80,  INTRADAY: 180, SWING: 400 } },
    XAGUSD:    { MIN: 10, MAX: { SCALPING: 60,  INTRADAY: 140, SWING: 320 } },
    USOIL:     { MIN: 10, MAX: { SCALPING: 60,  INTRADAY: 140, SWING: 300 } },
    UKOIL:     { MIN: 10, MAX: { SCALPING: 60,  INTRADAY: 140, SWING: 300 } },
    BTCUSD:    { MIN: 25, MAX: { SCALPING: 180, INTRADAY: 450, SWING: 1100 } },
    BTCUSDT:   { MIN: 25, MAX: { SCALPING: 180, INTRADAY: 450, SWING: 1100 } },
    ETHUSD:    { MIN: 12, MAX: { SCALPING: 90,  INTRADAY: 220, SWING: 500 } },
    ETHUSDT:   { MIN: 12, MAX: { SCALPING: 90,  INTRADAY: 220, SWING: 500 } },
    USTEC:     { MIN: 12, MAX: { SCALPING: 90,  INTRADAY: 200, SWING: 450 } },
    USTECX100: { MIN: 12, MAX: { SCALPING: 90,  INTRADAY: 200, SWING: 450 } },
    NAS100:    { MIN: 12, MAX: { SCALPING: 90,  INTRADAY: 200, SWING: 450 } },
    US30:      { MIN: 15, MAX: { SCALPING: 100, INTRADAY: 220, SWING: 480 } },
    USA30:     { MIN: 15, MAX: { SCALPING: 100, INTRADAY: 220, SWING: 480 } },
    US500:     { MIN: 5,  MAX: { SCALPING: 45,  INTRADAY: 100, SWING: 240 } },
    SPX500:    { MIN: 5,  MAX: { SCALPING: 45,  INTRADAY: 100, SWING: 240 } },
    DE30:      { MIN: 10, MAX: { SCALPING: 70,  INTRADAY: 160, SWING: 360 } },
    GER40:     { MIN: 10, MAX: { SCALPING: 70,  INTRADAY: 160, SWING: 360 } },
    JP225:     { MIN: 15, MAX: { SCALPING: 100, INTRADAY: 220, SWING: 480 } },
    JPN225:    { MIN: 15, MAX: { SCALPING: 100, INTRADAY: 220, SWING: 480 } },
    GBPJPY:    { MIN: 7,  MAX: { SCALPING: 55,  INTRADAY: 110, SWING: 250 } },
    EURJPY:    { MIN: 6,  MAX: { SCALPING: 45,  INTRADAY: 95,  SWING: 210 } },
    USDJPY:    { MIN: 5,  MAX: { SCALPING: 40,  INTRADAY: 85,  SWING: 190 } }
  };

  let selectedActiveSignalKey = null;
  let pendingValidationTimer = null;
  let audioCtx = null;

  function core() {
    return window.SignalZCore;
  }

  // --- 0. BADGE SELECT PAIR 2 BARIS (PENGGANTI SEARCH & DROPDOWN SCROLL) ---
  function normalizeCleanPair(rawPair) {
    const basePart = String(rawPair || 'XAUUSD').split('(')[0].split('/')[0].trim();
    return basePart.toUpperCase().replace(/[^A-Z0-9]/g, '');
  }

  function getAvailablePairsFromDOM() {
    const marketSel = document.getElementById('marketSelect');
    const seen = new Set();
    const list = [];

    if (marketSel && marketSel.options.length > 0) {
      Array.from(marketSel.options).forEach((opt) => {
        const clean = normalizeCleanPair(opt.value || opt.text);
        if (!clean || clean === 'VISION' || seen.has(clean)) return;
        seen.add(clean);
        const shortLabel = (opt.text || opt.value).split('/')[0].split('(')[0].trim().toUpperCase() || clean;
        list.push({ value: opt.value, clean, label: shortLabel });
      });
    }

    if (!list.length) {
      DEFAULT_PAIRS.forEach((p) => list.push({ value: p.value, clean: p.value, label: p.label }));
    }

    return list;
  }

  function syncPairSelectionToNative(pairItem) {
    const marketSel = document.getElementById('marketSelect');
    if (marketSel) {
      let opt = Array.from(marketSel.options).find(
        (o) => o.value === pairItem.value || normalizeCleanPair(o.value) === pairItem.clean
      );
      if (!opt) {
        opt = new Option(pairItem.label, pairItem.value, true, true);
        marketSel.add(opt);
      }
      marketSel.value = opt.value;
      marketSel.dispatchEvent(new Event('input', { bubbles: true }));
      marketSel.dispatchEvent(new Event('change', { bubbles: true }));
    }

    const marketCard = marketSel?.closest('.bg-cardbg, .lux-card') || document.getElementById('sigLeftCol');
    if (marketCard) {
      marketCard.querySelectorAll('input[type="text"], input[type="search"]').forEach((inp) => {
        inp.value = pairItem.clean;
      });
    }

    updatePairBadgeHighlight();
  }

  function updatePairBadgeHighlight() {
    const grid = document.getElementById('szPairTwoRowGrid');
    if (!grid) return;
    const marketSel = document.getElementById('marketSelect');
    const currentClean = normalizeCleanPair(marketSel?.value || 'XAUUSD');

    grid.querySelectorAll('[data-sz-pair-clean]').forEach((btn) => {
      const isAct = btn.dataset.szPairClean === currentClean;
      btn.className = isAct
        ? 'py-1.5 px-1 rounded-lg text-[10px] font-mono font-extrabold tracking-tight border border-sky-400 bg-sky-500/25 text-white shadow-sm shadow-sky-500/20 transition select-none text-center truncate'
        : 'py-1.5 px-1 rounded-lg text-[10px] font-mono font-bold tracking-tight border border-panelborder bg-darkbg/90 text-gray-300 hover:border-sky-500/40 hover:text-white transition select-none text-center truncate';
    });

    const activeBadge = document.getElementById('szSelectedPairPill');
    if (activeBadge) activeBadge.textContent = currentClean;
  }

  function buildTwoRowPairBadgeSelector(marketCard) {
    if (!marketCard) return;

    const marketSel = document.getElementById('marketSelect');
    if (marketSel) {
      marketSel.style.display = 'none';
      if (marketSel.parentElement && marketSel.parentElement !== marketCard && marketSel.parentElement.querySelector('input, .fa-magnifying-glass')) {
        marketSel.parentElement.style.display = 'none';
      }
    }

    marketCard.querySelectorAll('input[type="text"], input[type="search"]').forEach((inp) => {
      const wrap = inp.closest('div');
      if (wrap && wrap !== marketCard && !wrap.contains(document.getElementById('biasPanel'))) {
        wrap.style.display = 'none';
      } else {
        inp.style.display = 'none';
      }
    });

    marketCard.querySelectorAll('div, ul').forEach((el) => {
      if (
        el.id !== 'szPairTwoRowGrid' &&
        el.id !== 'szCleanSignalHeader' &&
        !el.contains(document.getElementById('biasPanel')) &&
        el.id !== 'biasPanel' &&
        (el.textContent.includes('Gold (Spot)') || el.textContent.includes('Pound Yen'))
      ) {
        el.style.display = 'none';
      }
    });

    const pairs = getAvailablePairsFromDOM();
    const colsCount = Math.max(4, Math.ceil(pairs.length / 2));

    let grid = document.getElementById('szPairTwoRowGrid');
    if (!grid) {
      grid = document.createElement('div');
      grid.id = 'szPairTwoRowGrid';
      grid.className = 'grid gap-1.5 mb-2.5';
      const hdr = document.getElementById('szCleanSignalHeader');
      const infoBox = marketCard.querySelector('[data-sz-info-box]');
      if (infoBox) infoBox.after(grid);
      else if (hdr) hdr.after(grid);
      else marketCard.prepend(grid);
    }

    grid.style.gridTemplateColumns = `repeat(${colsCount}, minmax(0, 1fr))`;

    const signature = pairs.map((p) => p.clean).join(',');
    if (grid.dataset.sig !== signature) {
      grid.dataset.sig = signature;
      grid.innerHTML = pairs
        .map(
          (p) => `
          <button type="button"
            data-sz-pair-val="${p.value}"
            data-sz-pair-clean="${p.clean}"
            title="${p.clean}"
            class="py-1.5 px-1 rounded-lg text-[10px] font-mono font-bold tracking-tight border border-panelborder bg-darkbg/90 text-gray-300 transition select-none text-center truncate">
            ${p.label}
          </button>`
        )
        .join('');

      grid.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sz-pair-clean]');
        if (!btn) return;
        e.preventDefault();
        e.stopPropagation();
        syncPairSelectionToNative({
          value: btn.dataset.szPairVal,
          clean: btn.dataset.szPairClean,
          label: btn.textContent.trim()
        });
      });
    }

    updatePairBadgeHighlight();
  }

  // --- 1. AUDIO ENGINE: CHIME + VOICE "BUY/SELL ORDER FILLED" ---
  function unlockAudioContext() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC && !audioCtx) audioCtx = new AC();
      if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    } catch (_) {}
  }

  function playOrderFilledSound(side) {
    const cleanSide = String(side || 'BUY').toUpperCase().includes('SELL') ? 'Sell' : 'Buy';
    const phrase = `${cleanSide} Order filled`;

    try {
      unlockAudioContext();
      if (audioCtx) {
        const now = audioCtx.currentTime;
        const notes = cleanSide === 'Buy' ? [587.33, 880] : [659.25, 493.88];
        notes.forEach((freq, idx) => {
          const osc = audioCtx.createOscillator();
          const gain = audioCtx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + idx * 0.14);
          gain.gain.setValueAtTime(0.001, now + idx * 0.14);
          gain.gain.exponentialRampToValueAtTime(0.22, now + idx * 0.14 + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.28);
          osc.connect(gain);
          gain.connect(audioCtx.destination);
          osc.start(now + idx * 0.14);
          osc.stop(now + idx * 0.14 + 0.3);
        });
      }
    } catch (_) {}

    try {
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(phrase);
        utter.lang = 'en-US';
        utter.rate = 1.05;
        utter.pitch = 1.0;
        utter.volume = 1.0;
        setTimeout(() => window.speechSynthesis.speak(utter), 220);
      }
    } catch (_) {}
  }

  // --- 2. HITUNG HARGA GARIS SPREAD BUFFER (KUNING PUTUS-PUTUS) ---
  function getDecimalsForPair(cleanPair) {
    if (cleanPair.endsWith('JPY')) return 3;
    if (['USTEC', 'USTECX100', 'NAS100', 'US30', 'USA30', 'US500', 'SPX500', 'DE30', 'GER40', 'JP225', 'JPN225', 'XAUUSD', 'XAUUSDT', 'BTCUSD', 'BTCUSDT', 'ETHUSD', 'ETHUSDT'].includes(cleanPair)) {
      return 2;
    }
    return 5;
  }

  function computeSpreadBufferPrice(cleanPair, side, entryPrice) {
    const c = core();
    const mult = c?.getPipMultiplier
      ? c.getPipMultiplier(cleanPair)
      : (cleanPair.endsWith('JPY') ? 100 : (cleanPair.startsWith('XAU') || cleanPair.startsWith('BTC') || cleanPair.startsWith('US') || cleanPair.startsWith('DE') || cleanPair.startsWith('JP') ? 10 : 10000));
    const bufPips = SPREAD_BUFFER_PIPS[cleanPair] || 1.5;
    const offset = bufPips / mult;
    const decimals = getDecimalsForPair(cleanPair);

    const rawSpreadPx = side === 'SELL' ? (entryPrice - offset) : (entryPrice + offset);
    return Number(rawSpreadPx.toFixed(decimals));
  }

  // --- 3. RENDER 2 GARIS SAJA DI LIVE MAP CHART (ENTRY + SPREAD KUNING PUTUS-PUTUS) ---
  function renderTwoLineSpreadOverlayOnChart(slot) {
    const chartContainer =
      document.getElementById('liveMapChart') ||
      document.getElementById('signalMapChart') ||
      Array.from(document.querySelectorAll('div, section')).find((el) =>
        el.textContent.includes('LIVE MAP CHART') && el.querySelector('canvas, svg')
      );
    if (!chartContainer) return;

    const canvasWrap = chartContainer.querySelector('canvas')?.parentElement || chartContainer;
    if (getComputedStyle(canvasWrap).position === 'static') {
      canvasWrap.style.position = 'relative';
    }

    document.getElementById('szTwoLineEntrySpreadOverlay')?.remove();
    if (!slot || !slot.entry) return;

    const spreadPrice = slot.spreadEntry || computeSpreadBufferPrice(slot.pair, slot.side, Number(slot.entry));
    const isSell = slot.side === 'SELL';
    const entryTopPct = isSell ? 44 : 52;
    const spreadTopPct = isSell ? 52 : 44;

    const overlay = document.createElement('div');
    overlay.id = 'szTwoLineEntrySpreadOverlay';
    overlay.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:25;overflow:hidden;';

    overlay.innerHTML = `
      <div style="position:absolute;left:0;right:0;top:${entryTopPct}%;border-top:1.5px solid #38bdf8;display:flex;justify-content:flex-end;align-items:center;padding-right:6px;">
        <span style="transform:translateY(-50%);background:#0f172a;color:#38bdf8;border:1px solid #38bdf8;font-family:monospace;font-size:9px;font-weight:800;padding:1px 5px;border-radius:4px;">
          ENTRY ${slot.entry}
        </span>
      </div>
      <div style="position:absolute;left:0;right:0;top:${spreadTopPct}%;border-top:1.5px dashed #facc15;display:flex;justify-content:flex-end;align-items:center;padding-right:6px;">
        <span style="transform:translateY(-50%);background:#0f172a;color:#facc15;border:1px dashed #facc15;font-family:monospace;font-size:8.5px;font-weight:800;padding:1px 5px;border-radius:4px;">
          SPREAD ${spreadPrice}
        </span>
      </div>
    `;

    canvasWrap.appendChild(overlay);
  }

  function getPairLimits(cleanPair, style) {
    if (PAIR_PIPS_LIMIT[cleanPair]) {
      const cfg = PAIR_PIPS_LIMIT[cleanPair];
      return {
        min: cfg.MIN,
        max: cfg.MAX[style] || MAX_PIPS_BY_STYLE[style] || 50
      };
    }
    if (cleanPair.endsWith('JPY')) {
      return { min: 5, max: { SCALPING: 45, INTRADAY: 90, SWING: 200 }[style] || 45 };
    }
    if (cleanPair.endsWith('USDT')) {
      return { min: 8, max: { SCALPING: 80, INTRADAY: 200, SWING: 450 }[style] || 80 };
    }
    return {
      min: MIN_PIPS_BY_STYLE[style] || 4,
      max: MAX_PIPS_BY_STYLE[style] || 35
    };
  }

  function getSelectedStyleLabel() {
    const c = core();
    const styleSel = document.getElementById('tradingStyleSelect')
      || Array.from(document.querySelectorAll('#sigLeftCol select')).find((s) => s.id !== 'marketSelect');
    if (styleSel && c) {
      return c.normalizeStyleName(styleSel.options[styleSel.selectedIndex]?.text || styleSel.value);
    }
    return 'SCALPING';
  }

  function getTrackedTrades() {
    const raw = JSON.parse(localStorage.getItem('sz_tracked_trades') || '[]');
    let changed = false;
    const cleaned = raw.filter((t) => {
      if (!t || !t.pair || !t.key) {
        changed = true;
        return false;
      }
      return true;
    });
    if (changed) localStorage.setItem('sz_tracked_trades', JSON.stringify(cleaned));
    return cleaned;
  }

  function saveTrackedTrades(list) {
    localStorage.setItem('sz_tracked_trades', JSON.stringify(list.slice(-40)));
    const c = core();
    const user = c?.getCurrentUser();
    if (user && user.email) c.switchHistoryForEmail(user.email);
  }

  function enforceUserActivityHomeOnly() {
    const signalTabBtn = document.querySelector('[data-tab="signal"], #navSignal, button[onclick*="signal"]');
    const homeTabBtn = document.querySelector('[data-tab="home"], #navHome, button[onclick*="home"]');

    const isSignalActive = signalTabBtn
      ? (signalTabBtn.classList.contains('active') || signalTabBtn.getAttribute('aria-selected') === 'true' || signalTabBtn.className.includes('sky'))
      : !document.getElementById('sigLeftCol')?.classList.contains('hidden');

    const isHomeActive = homeTabBtn
      ? (homeTabBtn.classList.contains('active') || homeTabBtn.getAttribute('aria-selected') === 'true' || homeTabBtn.className.includes('sky'))
      : false;

    const activityContainers = new Set([
      document.getElementById('userActivityBox'),
      document.getElementById('user-activity-section'),
      document.getElementById('homeUserActivity')
    ].filter(Boolean));

    document.querySelectorAll('div, section').forEach((el) => {
      if (el.children.length > 0 && el.textContent.includes('USER ACTIVITY') && el.textContent.includes('TP Hit')) {
        const card = el.closest('.bg-cardbg, .lux-card, section, div[class*="rounded"]');
        if (card && card.id !== 'signalRunningMarqueeBox' && !card.contains(document.getElementById('activeCard'))) {
          activityContainers.add(card);
        }
      }
    });

    activityContainers.forEach((box) => {
      if (isSignalActive && !isHomeActive) {
        if (box.style.display !== 'none') box.style.display = 'none';
      } else if (isHomeActive) {
        if (box.style.display === 'none') box.style.display = '';
      }
    });
  }

  function keepBiasAndSignalBtnReady() {
    const biasPanel = document.getElementById('biasPanel');
    if (biasPanel) {
      biasPanel.classList.remove('hidden');
      if (biasPanel.style.display === 'none') biasPanel.style.display = '';
    }

    if (!window.__SZ_IS_GENERATING__ && !window.__aluThinkingPlaying) {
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

  function applySignalSlotToMainCard(slot) {
    if (!slot) return;
    selectedActiveSignalKey = slot.key;

    const marketSel = document.getElementById('marketSelect');
    if (marketSel && slot.pair) {
      const opt = Array.from(marketSel.options).find(
        (o) => normalizeCleanPair(o.value) === slot.pair || normalizeCleanPair(o.text) === slot.pair
      );
      if (opt) marketSel.value = opt.value;
      updatePairBadgeHighlight();
    }

    const styleSel = document.getElementById('tradingStyleSelect')
      || Array.from(document.querySelectorAll('#sigLeftCol select')).find((s) => s.id !== 'marketSelect');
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

    const spreadPx = slot.spreadEntry || computeSpreadBufferPrice(slot.pair, slot.side, Number(slot.entry));
    if (cardMarket) cardMarket.textContent = slot.displayLabel || slot.pair;
    if (sigBadge) {
      sigBadge.textContent = `${slot.side} • ${slot.style}`;
      sigBadge.className = slot.side === 'SELL'
        ? 'text-[10px] font-extrabold px-2 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/40'
        : 'text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40';
    }
    if (cardZone) {
      cardZone.textContent = slot.entry ? `${slot.entry} (Spread: ${spreadPx})` : '-';
    }
    if (lvSl) lvSl.textContent = slot.sl ? String(slot.sl) : '-';
    if (lvTp1) lvTp1.textContent = slot.tp1 ? String(slot.tp1) : '-';
    if (lvTp2) lvTp2.textContent = slot.tp2 ? String(slot.tp2) : '-';
    if (tradeStatus) {
      tradeStatus.textContent = slot.status;
      tradeStatus.classList.remove('hidden');
    }

    keepBiasAndSignalBtnReady();
    renderTwoLineSpreadOverlayOnChart({ ...slot, spreadEntry: spreadPx });
    renderActiveCardSwitcherStrip();
    renderBottomRekapActiveBadgesAndLog();
    window.dispatchEvent(new CustomEvent('sz:active-signal-changed', { detail: { slot: { ...slot, spreadEntry: spreadPx } } }));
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

    const lang = core()?.getLang() || 'id';
    const openSignals = getTrackedTrades().filter((t) => !t.closed);

    strip.innerHTML = `
      <div class="flex flex-wrap items-center gap-1">
        ${openSignals
          .map((sig) => {
            const act = sig.key === selectedActiveSignalKey;
            return `<button type="button" data-card-switch-key="${sig.key}" class="text-[8.5px] font-mono font-extrabold px-2 py-0.5 rounded-full border transition ${
              act ? 'border-sky-400 bg-sky-500/25 text-white' : 'border-panelborder bg-darkbg text-gray-400 hover:text-white'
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
      document.getElementById('szTwoLineEntrySpreadOverlay')?.remove();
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
        document.getElementById('szTwoLineEntrySpreadOverlay')?.remove();
        keepBiasAndSignalBtnReady();
      }
    }
    renderBottomRekapActiveBadgesAndLog();
  }

  function renderBottomRekapActiveBadgesAndLog() {
    const box = document.getElementById('signalRunningMarqueeBox');
    if (!box) return;

    const c = core();
    const lang = c?.getLang() || 'id';
    const allTrades = getTrackedTrades();
    const openSignals = allTrades.filter((t) => !t.closed);
    const hist = c?.readLiveAppHistory() || [];

    if (openSignals.length > 0 && (!selectedActiveSignalKey || !openSignals.some((s) => s.key === selectedActiveSignalKey))) {
      selectedActiveSignalKey = openSignals[openSignals.length - 1].key;
    }

    const rows = [];
    allTrades.slice().reverse().forEach((tr) => {
      rows.push({
        pair: tr.displayLabel || tr.pair || 'XAUUSD',
        style: tr.style || 'SCALPING',
        side: tr.side || 'BUY',
        entry: tr.entry || '-',
        spreadEntry: tr.spreadEntry || '-',
        sl: tr.sl || '-',
        tp: tr.tp1 || '-',
        status: tr.status || 'TUNGGU',
        time: tr.createdAt ? new Date(tr.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''
      });
    });

    if (Array.isArray(hist)) {
      hist.slice(0, 6).forEach((h) => {
        const pair = normalizeCleanPair(h.symbol || h.pair || h.market || 'XAUUSD');
        const entryVal = Number(h.entry || h.zone);
        if (c && !c.isRealisticPrice(pair, entryVal)) return;
        rows.push({
          pair: h.symbol || h.pair || pair,
          style: c ? c.normalizeStyleName(h.style || 'SCALPING') : 'SCALPING',
          side: (h.type || h.side || h.signal || 'BUY').toUpperCase(),
          entry: entryVal,
          spreadEntry: '-',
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
                const isCancel = /CANCEL|BATAL|INVALID|FOMO/i.test(r.status);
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
                        Entry: <span class="text-sky-300">${r.entry}</span> ${r.spreadEntry !== '-' ? `• Spread: <span class="text-yellow-300">${r.spreadEntry}</span>` : ''} • TP: <span class="text-emerald-400">${r.tp}</span> • SL: <span class="text-red-400">${r.sl}</span>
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
      document.getElementById('szTwoLineEntrySpreadOverlay')?.remove();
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
        if (target) applySignalSlotToMainCard(target);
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
    const c = core();
    const activeCard = document.getElementById('activeCard');
    if (!c || !activeCard || activeCard.classList.contains('hidden')) return;

    const marketSel = document.getElementById('marketSelect');
    const selectedLabel = marketSel?.options[marketSel.selectedIndex]?.text || document.getElementById('cardMarket')?.textContent || 'XAUUSD';
    const pair = normalizeCleanPair(document.getElementById('cardMarket')?.textContent || marketSel?.value || 'XAUUSD');
    const style = getSelectedStyleLabel();
    const { min: minPips, max: maxPips } = getPairLimits(pair, style);

    const sideRaw = (document.getElementById('sigBadge')?.textContent || '').toUpperCase();
    const side = sideRaw.includes('SELL') ? 'SELL' : 'BUY';

    const zoneText = (document.getElementById('cardZone')?.textContent || '').trim();
    const entry = parseFloat(zoneText.split(/[-–(]/)[0].replace(/[^0-9.]/g, ''));
    const sl = parseFloat((document.getElementById('lv-sl')?.textContent || '').replace(/[^0-9.]/g, ''));
    const tp1 = parseFloat((document.getElementById('lv-tp1')?.textContent || '').replace(/[^0-9.]/g, ''));
    const tp2 = parseFloat((document.getElementById('lv-tp2')?.textContent || '').replace(/[^0-9.]/g, ''));

    if (!c.isRealisticPrice(pair, entry) || !c.isRealisticPrice(pair, sl)) return;

    const spreadEntry = computeSpreadBufferPrice(pair, side, entry);
    const livePx = c.getLivePriceForPair(pair);
    const distPips = livePx ? c.calcDistancePips(pair, livePx, entry) : 0;
    const lang = c.getLang();

    const invalidSL = (side === 'SELL' && sl <= entry) || (side === 'BUY' && sl >= entry);
    if (invalidSL) {
      activeCard.classList.add('hidden');
      document.getElementById('standbyView')?.classList.remove('hidden');
      keepBiasAndSignalBtnReady();
      showSignalValidationNotice(
        lang === 'en'
          ? `Invalid SL Structure: SL (${sl}) must be ${side === 'SELL' ? 'above' : 'below'} Entry (${entry}).`
          : `SL Tidak Valid: Posisi SL (${sl}) wajib berada di ${side === 'SELL' ? 'atas' : 'bawah'} Entry (${entry}).`,
        'warn'
      );
      return;
    }

    if (livePx && distPips < minPips) {
      activeCard.classList.add('hidden');
      document.getElementById('standbyView')?.classList.remove('hidden');
      keepBiasAndSignalBtnReady();
      showSignalValidationNotice(
        lang === 'en'
          ? `Anti-FOMO Guard: Limit Entry (${entry}) is too close to live price (${distPips.toFixed(1)} pips < min ${minPips} pips).`
          : `Filter Anti-FOMO: Jarak Limit Entry (${entry}) terlalu mepet harga live (${distPips.toFixed(1)} pip < min ${minPips} pip).`,
        'warn'
      );
      return;
    }

    if (livePx && distPips > maxPips) {
      const trades = getTrackedTrades();
      const cancelKey = `CANCEL_${pair}_${style}_${entry}`;
      if (!trades.some((t) => t.key === cancelKey)) {
        trades.push({
          key: cancelKey,
          pair,
          displayLabel: selectedLabel.includes('(') ? selectedLabel : pair,
          style,
          side,
          entry,
          spreadEntry,
          sl,
          tp1: Number.isFinite(tp1) ? tp1 : null,
          tp2: Number.isFinite(tp2) ? tp2 : null,
          status: `INVALID (>${maxPips} PIP: ${distPips.toFixed(0)}p)`,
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
          ? `Signal Validation: Auto-cancelled because Entry distance (${distPips.toFixed(1)} pips) exceeds ${maxPips} pips.`
          : `Validasi Signal: Dibatalkan otomatis karena jarak Entry (${distPips.toFixed(1)} pip) melebihi batas ${maxPips} pip.`,
        'warn'
      );
      return;
    }

    const slotKey = `${pair}_${style}`;
    const trades = getTrackedTrades();
    let existing = trades.find((t) => t.key === slotKey && !t.closed);

    const statusTxt = (document.getElementById('tradeStatus')?.textContent || '').toUpperCase();
    const hitSpreadZone = livePx
      ? (side === 'SELL' ? livePx >= spreadEntry : livePx <= spreadEntry)
      : false;
    const isTriggered = hitSpreadZone || /ACTIVE|RUNNING|TRIGGER|LIVE/i.test(statusTxt);

    const displayLabel = selectedLabel.includes('(') ? selectedLabel : pair;
    if (document.getElementById('cardMarket') && displayLabel.includes('(')) {
      document.getElementById('cardMarket').textContent = displayLabel;
    }
    const cardZoneEl = document.getElementById('cardZone');
    if (cardZoneEl) {
      cardZoneEl.textContent = `${entry} (Spread: ${spreadEntry})`;
    }

    const wasWaiting = existing && existing.status !== 'ACTIVE';
    if (!existing) {
      existing = {
        key: slotKey,
        pair,
        displayLabel,
        style,
        side,
        entry,
        spreadEntry,
        zoneText: `${entry} (Spread: ${spreadEntry})`,
        sl,
        tp1: Number.isFinite(tp1) ? tp1 : null,
        tp2: Number.isFinite(tp2) ? tp2 : null,
        status: isTriggered ? 'ACTIVE' : 'TUNGGU',
        audioNotified: isTriggered,
        quotaDeducted: true,
        closed: false,
        createdAt: Date.now(),
        lastCheckedAt: Date.now()
      };
      trades.push(existing);
      selectedActiveSignalKey = slotKey;

      if (isTriggered) playOrderFilledSound(side);

      showSignalValidationNotice(
        lang === 'en'
          ? `Valid Limit Setup: Entry ${entry} | Yellow Spread Line ${spreadEntry}.`
          : `Setup Limit Valid: Entry ${entry} | Garis Spread Kuning ${spreadEntry}.`,
        'info'
      );
    } else {
      existing.displayLabel = displayLabel;
      existing.side = side;
      existing.entry = entry;
      existing.spreadEntry = spreadEntry;
      existing.zoneText = `${entry} (Spread: ${spreadEntry})`;
      existing.sl = sl;
      existing.tp1 = Number.isFinite(tp1) ? tp1 : null;
      existing.tp2 = Number.isFinite(tp2) ? tp2 : null;
      existing.status = isTriggered ? 'ACTIVE' : 'TUNGGU';
      if (isTriggered && (wasWaiting || !existing.audioNotified)) {
        existing.audioNotified = true;
        playOrderFilledSound(side);
      }
      selectedActiveSignalKey = slotKey;
    }

    existing.lastCheckedAt = Date.now();
    saveTrackedTrades(trades);
    renderTwoLineSpreadOverlayOnChart(existing);
    renderActiveCardSwitcherStrip();
    renderBottomRekapActiveBadgesAndLog();
    window.dispatchEvent(new CustomEvent('sz:active-signal-changed', { detail: { slot: existing } }));
  }

  function monitorLiveLimitTriggers() {
    const c = core();
    if (!c) return;
    const trades = getTrackedTrades();
    const openTrades = trades.filter((t) => !t.closed);
    if (!openTrades.length) return;

    let changed = false;
    openTrades.forEach((tr) => {
      const livePx = c.getLivePriceForPair(tr.pair);
      if (!livePx || !c.isRealisticPrice(tr.pair, tr.entry)) return;

      const spreadPx = tr.spreadEntry || computeSpreadBufferPrice(tr.pair, tr.side, Number(tr.entry));
      tr.spreadEntry = spreadPx;

      if (tr.status === 'PENDING' || tr.status === 'TUNGGU') {
        const invalid = (tr.side === 'BUY' && livePx <= tr.sl) || (tr.side === 'SELL' && livePx >= tr.sl);
        if (invalid) {
          tr.status = 'CANCELLED';
          tr.closed = true;
          changed = true;
          return;
        }

        const touchedLimit = tr.side === 'SELL' ? livePx >= spreadPx : livePx <= spreadPx;
        if (touchedLimit) {
          tr.status = 'ACTIVE';
          changed = true;
          if (!tr.audioNotified) {
            tr.audioNotified = true;
            playOrderFilledSound(tr.side);
            showSignalValidationNotice(
              `${tr.side} Order filled @ ${livePx} (${tr.pair} • Spread Line ${spreadPx})`,
              'info'
            );
          }
          if (tr.key === selectedActiveSignalKey) {
            const stEl = document.getElementById('tradeStatus');
            if (stEl) stEl.textContent = 'ACTIVE';
          }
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
      renderBottomRekapActiveBadgesAndLog();
    }
  }

  function waitForGenerationAndValidate() {
    if (pendingValidationTimer) clearInterval(pendingValidationTimer);
    const startedAt = Date.now();
    pendingValidationTimer = setInterval(() => {
      const activeCard = document.getElementById('activeCard');
      const cardVisible = activeCard && !activeCard.classList.contains('hidden');
      const thinkingDone = !window.__aluThinkingPlaying;
      const timedOut = Date.now() - startedAt > 45000;

      if ((cardVisible && thinkingDone) || timedOut) {
        clearInterval(pendingValidationTimer);
        pendingValidationTimer = null;
        window.__SZ_IS_GENERATING__ = false;
        keepBiasAndSignalBtnReady();
        if (cardVisible) validateNewlyGeneratedSignal();
      }
    }, 350);
  }

  function setupSignalZUI() {
    keepBiasAndSignalBtnReady();
    enforceUserActivityHomeOnly();

    const c = core();
    const marketSel = document.getElementById('marketSelect');
    const marketCard = marketSel ? marketSel.closest('.bg-cardbg, .lux-card') : document.getElementById('sigLeftCol')?.querySelector('.bg-cardbg, .lux-card');
    const signalBtn = document.getElementById('signalBtn');

    if (marketCard && c && !document.getElementById('szCleanSignalHeader')) {
      const hdr = document.createElement('div');
      hdr.id = 'szCleanSignalHeader';
      hdr.className = 'flex items-center justify-between pb-1.5 mb-2 border-b border-panelborder/70';

      const leftGroup = document.createElement('div');
      leftGroup.className = 'flex items-center gap-2';
      leftGroup.innerHTML = `
        <span class="text-[9.5px] font-extrabold text-sky-400 tracking-wider flex items-center gap-1.5">
          <i class="fa-solid fa-bolt"></i>
          <span data-sz-id="1. PILIH PAIR" data-sz-en="1. SELECT PAIR">1. PILIH PAIR</span>
        </span>
        <span id="szSelectedPairPill" class="text-[9px] font-mono font-extrabold px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 border border-sky-500/40">XAUUSD</span>
      `;

      const info = c.createTinyInfoWidget('signal', '#38bdf8', INFO_COPY);
      info.box.setAttribute('data-sz-info-box', '1');
      hdr.appendChild(leftGroup);
      hdr.appendChild(info.btn);
      marketCard.prepend(info.box);
      marketCard.prepend(hdr);
    }

    if (marketCard) {
      buildTwoRowPairBadgeSelector(marketCard);
    }

    if (signalBtn && !document.getElementById('szSignalValidationToast')) {
      const toast = document.createElement('div');
      toast.id = 'szSignalValidationToast';
      toast.className = 'hidden rounded-xl p-2.5 text-[10px] font-mono leading-relaxed border';
      signalBtn.after(toast);
    }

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
            const curPair = normalizeCleanPair(document.getElementById('marketSelect')?.value || 'XAUUSD');
            const style = c ? c.normalizeStyleName(txt) : 'SCALPING';
            const slotKey = `${curPair}_${style}`;

            const target =
              getTrackedTrades().find((t) => !t.closed && t.key === slotKey) ||
              getTrackedTrades().find((t) => !t.closed && t.style === style);

            if (target) applySignalSlotToMainCard(target);
          }
        },
        true
      );
    }

    if (signalBtn && !signalBtn.dataset.szSignalHooked) {
      signalBtn.dataset.szSignalHooked = '1';
      signalBtn.addEventListener(
        'click',
        () => {
          unlockAudioContext();
          window.__SZ_IS_GENERATING__ = true;
          waitForGenerationAndValidate();
        },
        true
      );
    }
  }

  window.SignalZSignals = {
    getSelectedSignalForPair(pair) {
      const clean = normalizeCleanPair(pair);
      const trades = getTrackedTrades();
      const found =
        trades.find((t) => !t.closed && t.key === selectedActiveSignalKey && t.pair === clean) ||
        trades.slice().reverse().find((t) => !t.closed && t.pair === clean) ||
        null;
      if (found && !found.spreadEntry) {
        found.spreadEntry = computeSpreadBufferPrice(found.pair, found.side, Number(found.entry));
      }
      return found;
    },
    testOrderSound(side = 'BUY') {
      playOrderFilledSound(side);
    }
  };

  function bootSignalZ() {
    setupSignalZUI();
    renderBottomRekapActiveBadgesAndLog();
    monitorLiveLimitTriggers();

    setInterval(() => {
      setupSignalZUI();
      monitorLiveLimitTriggers();
    }, 1000);
  }

  document.addEventListener('pointerdown', unlockAudioContext, { once: true });
  window.addEventListener('sz:lang-changed', renderBottomRekapActiveBadgesAndLog);
  window.addEventListener('sz:history-switched', renderBottomRekapActiveBadgesAndLog);
  document.addEventListener('click', (e) => {
    if (e.target.closest('nav button, [data-tab], .bottom-nav button')) {
      setTimeout(enforceUserActivityHomeOnly, 50);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      keepBiasAndSignalBtnReady();
      enforceUserActivityHomeOnly();
      monitorLiveLimitTriggers();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSignalZ);
  } else {
    bootSignalZ();
  }
})();
