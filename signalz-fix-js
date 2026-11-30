// signalz-fix.js — Dedicated Module for Signal Z Tab Only
// Keeps BIAS MULTI-TIMEFRAME visible, keeps Analisa Signal touchable,
// enables clickable active badges (Standby & Bottom Rekap) without skeleton freeze,
// and validates < 50 pip distance.
(function () {
  if (window.__SZ_SIGNALZ_MODULE_INIT__) return;
  window.__SZ_SIGNALZ_MODULE_INIT__ = true;

  const INFO_COPY = {
    id: 'Aturan SignalZ: Pilih Pair → Pilih Style → Analisa Signal. Klik badge signal aktif (baik badge TUNGGU maupun badge di bagian bawah Rekap Trading) untuk berpindah antar signal aktif. Jika jarak harga ke Entry > 50 pip, sinyal otomatis dibatalkan (validasi sistem, bukan error) dan kuota aman. Reset 00:00 WIB.',
    en: 'SignalZ Rules: Select Pair → Select Style → Analyze Signal. Tap any active signal badge (either the WAITING badges or the badges at the bottom of Trading Recap) to switch active signals. If distance to Entry > 50 pips, the signal is auto-cancelled (system validation, not an error) and quota stays intact. Resets at 00:00 WIB.'
  };

  let selectedActiveSignalKey = null;
  let pendingValidationTimer = null;

  function core() {
    return window.SignalZCore;
  }

  function getSelectedStyleLabel() {
    const c = core();
    const styleSel = Array.from(document.querySelectorAll('#sigLeftCol select')).find((s) => s.id !== 'marketSelect');
    if (styleSel && c) {
      return c.normalizeStyleName(styleSel.options[styleSel.selectedIndex]?.text || styleSel.value);
    }
    return 'SCALPING';
  }

  function getTrackedTrades() {
    const c = core();
    const raw = JSON.parse(localStorage.getItem('sz_tracked_trades') || '[]');
    if (!c) return raw;
    let changed = false;
    const cleaned = raw.filter((t) => {
      if (!t || !t.pair || !t.key) { changed = true; return false; }
      if (!t.closed && c.isRealisticPrice(t.pair, Number(t.entry))) {
        const livePx = c.getLivePriceForPair(t.pair);
        if (livePx && c.calcDistancePips(t.pair, livePx, Number(t.entry)) > 500) {
          changed = true;
          return false;
        }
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

  function harvestNativeStandbyBadges() {
    const c = core();
    if (!c) return;
    const standbyView = document.getElementById('standbyView');
    if (!standbyView) return;

    const curPair = (document.getElementById('marketSelect')?.value || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const trades = getTrackedTrades();
    let changed = false;

    standbyView.querySelectorAll('button, span, div').forEach((el) => {
      if (el.children.length > 2) return;
      const txt = (el.textContent || '').trim().toUpperCase();
      if (!/TUNGGU|WAIT|ACTIVE|RUNNING/i.test(txt)) return;
      if (!/SCALP|INTRADAY|SWING/i.test(txt)) return;

      const style = c.normalizeStyleName(txt);
      const slotKey = `${curPair}_${style}`;
      if (!trades.some((t) => t.key === slotKey && !t.closed)) {
        const livePx = c.getLivePriceForPair(curPair);
        trades.push({
          key: slotKey,
          pair: curPair,
          style,
          side: 'BUY',
          entry: livePx || 0,
          zoneText: livePx ? `${livePx} (WAIT ZONE)` : 'TUNGGU KONFIRMASI',
          sl: livePx ? Number((livePx - (curPair.includes('XAU') ? 4 : 0.004)).toFixed(2)) : 0,
          tp1: livePx ? Number((livePx + (curPair.includes('XAU') ? 8 : 0.008)).toFixed(2)) : null,
          tp2: null,
          status: 'TUNGGU',
          quotaDeducted: false,
          closed: false,
          createdAt: Date.now(),
          lastCheckedAt: Date.now()
        });
        changed = true;
      }
    });

    if (changed) {
      saveTrackedTrades(trades);
      renderBottomRekapActiveBadgesAndLog();
    }
  }

  function keepBiasAndSignalBtnReady() {
    const biasPanel = document.getElementById('biasPanel');
    if (biasPanel) {
      biasPanel.classList.remove('hidden');
      if (biasPanel.style.display === 'none') biasPanel.style.display = '';
    }

    if (!window.__SZ_IS_GENERATING__) {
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

    // Update dropdown secara senyap TANPA dispatchEvent('change') agar tidak memicu skeleton loader
    const marketSel = document.getElementById('marketSelect');
    if (marketSel && slot.pair) {
      const opt = Array.from(marketSel.options).find(
        (o) => o.value.toUpperCase() === slot.pair.toUpperCase() || (o.text || '').toUpperCase().includes(slot.pair.toUpperCase())
      );
      if (opt) marketSel.value = opt.value;
    }

    const styleSel = Array.from(document.querySelectorAll('#sigLeftCol select')).find((s) => s.id !== 'marketSelect');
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

    if (cardMarket) cardMarket.textContent = slot.pair;
    if (sigBadge) {
      sigBadge.textContent = `${slot.side} • ${slot.style}`;
      sigBadge.className = slot.side === 'SELL'
        ? 'text-[10px] font-extrabold px-2 py-0.5 rounded bg-red-500/20 text-red-400 border border-red-500/40'
        : 'text-[10px] font-extrabold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/40';
    }
    if (cardZone) cardZone.textContent = slot.zoneText || (slot.entry ? String(slot.entry) : '-');
    if (lvSl) lvSl.textContent = slot.sl ? String(slot.sl) : '-';
    if (lvTp1) lvTp1.textContent = slot.tp1 ? String(slot.tp1) : '-';
    if (lvTp2) lvTp2.textContent = slot.tp2 ? String(slot.tp2) : '-';
    if (tradeStatus) {
      tradeStatus.textContent = slot.status;
      tradeStatus.classList.remove('hidden');
    }

    keepBiasAndSignalBtnReady();
    renderActiveCardSwitcherStrip();
    renderBottomRekapActiveBadgesAndLog();
    window.dispatchEvent(new CustomEvent('sz:active-signal-changed', { detail: { slot } }));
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
        pair: tr.pair || 'XAUUSD',
        style: tr.style || 'SCALPING',
        side: tr.side || 'BUY',
        entry: tr.entry || '-',
        sl: tr.sl || '-',
        tp: tr.tp1 || '-',
        status: tr.status || 'TUNGGU',
        time: tr.createdAt ? new Date(tr.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : ''
      });
    });

    if (Array.isArray(hist)) {
      hist.slice(0, 6).forEach((h) => {
        const pair = h.symbol || h.pair || h.market || 'XAUUSD';
        const entryVal = Number(h.entry || h.zone);
        if (c && !c.isRealisticPrice(pair, entryVal)) return;
        rows.push({
          pair,
          style: c ? c.normalizeStyleName(h.style || 'SCALPING') : 'SCALPING',
          side: (h.type || h.side || h.signal || 'BUY').toUpperCase(),
          entry: entryVal,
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
                        <span class="text-[8px] text-gray-500">${r.style}</span>
                        ${r.time ? `<span class="text-[8px] text-gray-500">• ${r.time}</span>` : ''}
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

    document.getElementById('szRekapNewSlotBtn')?.addEventListener('click', (e) => {
      e.stopPropagation();
      selectedActiveSignalKey = null;
      document.getElementById('activeCard')?.classList.add('hidden');
      document.getElementById('standbyView')?.classList.remove('hidden');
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

    const pair = (document.getElementById('cardMarket')?.textContent || document.getElementById('marketSelect')?.value || 'XAUUSD')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '');
    const style = getSelectedStyleLabel();
    const sideRaw = (document.getElementById('sigBadge')?.textContent || '').toUpperCase();
    const side = sideRaw.includes('SELL') ? 'SELL' : 'BUY';

    const zoneText = (document.getElementById('cardZone')?.textContent || '').trim();
    const entry = parseFloat(zoneText.split('-')[0].replace(/[^0-9.]/g, ''));
    const sl = parseFloat((document.getElementById('lv-sl')?.textContent || '').replace(/[^0-9.]/g, ''));
    const tp1 = parseFloat((document.getElementById('lv-tp1')?.textContent || '').replace(/[^0-9.]/g, ''));
    const tp2 = parseFloat((document.getElementById('lv-tp2')?.textContent || '').replace(/[^0-9.]/g, ''));

    if (!c.isRealisticPrice(pair, entry) || !c.isRealisticPrice(pair, sl)) return;

    const livePx = c.getLivePriceForPair(pair);
    const distPips = livePx ? c.calcDistancePips(pair, livePx, entry) : 0;
    const lang = c.getLang();

    if (livePx && distPips > 50) {
      const trades = getTrackedTrades();
      const cancelKey = `CANCEL_${pair}_${style}_${entry}`;
      if (!trades.some((t) => t.key === cancelKey)) {
        trades.push({
          key: cancelKey,
          pair,
          style,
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

      activeCard.classList.add('hidden');
      document.getElementById('standbyView')?.classList.remove('hidden');
      keepBiasAndSignalBtnReady();
      renderBottomRekapActiveBadgesAndLog();

      showSignalValidationNotice(
        lang === 'en'
          ? `Signal Validation: Cancelled automatically because Entry distance (${distPips.toFixed(1)} pips) is > 50 pips. Valid signals require < 50 pips. (Not an error — quota untouched)`
          : `Validasi Signal: Setup dibatalkan otomatis karena jarak Entry (${distPips.toFixed(1)} pip) melebihi > 50 pip. Jarak valid wajib < 50 pip. (Bukan error — kuota aman)`,
        'warn'
      );
      return;
    }

    const slotKey = `${pair}_${style}`;
    const trades = getTrackedTrades();
    let existing = trades.find((t) => t.key === slotKey && !t.closed);

    const statusTxt = (document.getElementById('tradeStatus')?.textContent || '').toUpperCase();
    const isTriggered = livePx
      ? Math.abs(livePx - entry) * c.getPipMultiplier(pair) <= 3 || /ACTIVE|RUNNING|TRIGGER|LIVE/i.test(statusTxt)
      : /ACTIVE|RUNNING|TRIGGER|LIVE/i.test(statusTxt);

    if (!existing) {
      existing = {
        key: slotKey,
        pair,
        style,
        side,
        entry,
        zoneText,
        sl,
        tp1: Number.isFinite(tp1) ? tp1 : null,
        tp2: Number.isFinite(tp2) ? tp2 : null,
        status: isTriggered ? 'ACTIVE' : 'TUNGGU',
        quotaDeducted: false,
        closed: false,
        createdAt: Date.now(),
        lastCheckedAt: Date.now()
      };
      trades.push(existing);
      selectedActiveSignalKey = slotKey;

      showSignalValidationNotice(
        lang === 'en'
          ? `Valid Signal (${distPips.toFixed(1)} pips < 50 pips): Added to Rekap Trading badges below & plotted on Live Map Chart.`
          : `Signal Valid (${distPips.toFixed(1)} pip < 50 pip): Masuk ke badge Rekap Trading di bawah & garis limit terpasang di Live Map Chart.`,
        'info'
      );
    } else {
      existing.side = side;
      existing.entry = entry;
      existing.zoneText = zoneText;
      existing.sl = sl;
      existing.tp1 = Number.isFinite(tp1) ? tp1 : null;
      existing.tp2 = Number.isFinite(tp2) ? tp2 : null;
      existing.status = isTriggered ? 'ACTIVE' : 'TUNGGU';
      selectedActiveSignalKey = slotKey;
    }

    if (isTriggered && !existing.quotaDeducted) {
      const user = c.getCurrentUser();
      if (user.plan !== 'LIFETIME' && user.sigRemaining > 0) {
        user.sigRemaining -= 1;
        c.saveUser(user);
        c.refreshHomeQuotaUI();
      }
      existing.status = 'ACTIVE';
      existing.quotaDeducted = true;
    }

    existing.lastCheckedAt = Date.now();
    saveTrackedTrades(trades);
    renderActiveCardSwitcherStrip();
    renderBottomRekapActiveBadgesAndLog();
    window.dispatchEvent(new CustomEvent('sz:active-signal-changed', { detail: { slot: existing } }));
  }

  function syncMissedTradesOnBrowserResume() {
    const c = core();
    if (!c) return;
    const trades = getTrackedTrades();
    const openTrades = trades.filter((t) => !t.closed);
    if (!openTrades.length) return;

    let changed = false;
    openTrades.forEach((tr) => {
      const livePx = c.getLivePriceForPair(tr.pair);
      if (!livePx || !c.isRealisticPrice(tr.pair, tr.entry)) return;

      if (tr.status === 'PENDING' || tr.status === 'TUNGGU') {
        const invalid = (tr.side === 'BUY' && livePx <= tr.sl) || (tr.side === 'SELL' && livePx >= tr.sl);
        if (invalid) {
          tr.status = 'CANCELLED';
          tr.closed = true;
          changed = true;
          return;
        }
        if (c.calcDistancePips(tr.pair, livePx, tr.entry) <= 3) {
          tr.status = 'ACTIVE';
          if (!tr.quotaDeducted) {
            const user = c.getCurrentUser();
            if (user.plan !== 'LIFETIME' && user.sigRemaining > 0) {
              user.sigRemaining -= 1;
              c.saveUser(user);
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
      c.refreshHomeQuotaUI();
      renderBottomRekapActiveBadgesAndLog();
    }
  }

  function setupSignalZUI() {
    keepBiasAndSignalBtnReady();

    const c = core();
    const marketSel = document.getElementById('marketSelect');
    const marketCard = marketSel ? marketSel.closest('.bg-cardbg, .lux-card') : null;
    const signalBtn = document.getElementById('signalBtn');

    if (marketCard && c && !document.getElementById('szCleanSignalHeader')) {
      const hdr = document.createElement('div');
      hdr.id = 'szCleanSignalHeader';
      hdr.className = 'flex items-center justify-between pb-1.5 mb-1.5 border-b border-panelborder/70';

      const titleSpan = document.createElement('span');
      titleSpan.className = 'text-[9.5px] font-extrabold text-sky-400 tracking-wider flex items-center gap-1.5';
      titleSpan.innerHTML = `<i class="fa-solid fa-bolt"></i><span data-sz-id="1. PILIH PAIR" data-sz-en="1. SELECT PAIR">1. PILIH PAIR</span>`;

      const info = c.createTinyInfoWidget('signal', '#38bdf8', INFO_COPY);
      hdr.appendChild(titleSpan);
      hdr.appendChild(info.btn);
      marketCard.prepend(info.box);
      marketCard.prepend(hdr);
    }

    if (signalBtn && !document.getElementById('szSignalValidationToast')) {
      const toast = document.createElement('div');
      toast.id = 'szSignalValidationToast';
      toast.className = 'hidden rounded-xl p-2.5 text-[10px] font-mono leading-relaxed border';
      signalBtn.after(toast);
    }

    // Hook klik pada badge status bawaan di #standbyView (INTRADAY - TUNGGU, SWING - TUNGGU, dll.)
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
            const curPair = (document.getElementById('marketSelect')?.value || 'XAUUSD').toUpperCase().replace(/[^A-Z0-9]/g, '');
            const style = c ? c.normalizeStyleName(txt) : 'SCALPING';
            const slotKey = `${curPair}_${style}`;

            harvestNativeStandbyBadges();
            const target =
              getTrackedTrades().find((t) => !t.closed && t.key === slotKey) ||
              getTrackedTrades().find((t) => !t.closed && t.style === style);

            if (target) applySignalSlotToMainCard(target);
          }
        },
        true
      );
    }

    // Hook tombol Analisa Signal
    if (signalBtn && !signalBtn.dataset.szSignalHooked) {
      signalBtn.dataset.szSignalHooked = '1';
      signalBtn.addEventListener(
        'click',
        (e) => {
          const cRef = core();
          if (!cRef) return;
          const user = cRef.getCurrentUser();
          const lang = cRef.getLang();
          const marketVal = (document.getElementById('marketSelect')?.value || '').toUpperCase();

          cRef.syncLegacyAuthStorage(user);

          if (user.plan !== 'LIFETIME') {
            if (Date.now() >= user.expiresAt) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(lang === 'en' ? 'Your package has expired.' : 'Masa aktif paket berakhir.');
              return;
            }
            if (marketVal !== 'VISION' && user.sigRemaining <= 0) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(lang === 'en' ? 'Daily SignalZ quota reached (0/2).' : 'Kuota harian SignalZ habis (0/2).');
              return;
            }
          }

          window.__SZ_IS_GENERATING__ = true;
          if (pendingValidationTimer) clearTimeout(pendingValidationTimer);
          pendingValidationTimer = setTimeout(() => {
            window.__SZ_IS_GENERATING__ = false;
            keepBiasAndSignalBtnReady();
            harvestNativeStandbyBadges();
            validateNewlyGeneratedSignal();
          }, 1500);
        },
        true
      );
    }
  }

  // Ekspor helper untuk charting-fix.js
  window.SignalZSignals = {
    getSelectedSignalForPair(pair) {
      const trades = getTrackedTrades();
      return (
        trades.find((t) => !t.closed && t.key === selectedActiveSignalKey && t.pair === pair) ||
        trades.slice().reverse().find((t) => !t.closed && t.pair === pair) ||
        null
      );
    }
  };

  function bootSignalZ() {
    setupSignalZUI();
    harvestNativeStandbyBadges();
    renderBottomRekapActiveBadgesAndLog();
    syncMissedTradesOnBrowserResume();

    setInterval(() => {
      setupSignalZUI();
      harvestNativeStandbyBadges();
    }, 1000);
  }

  window.addEventListener('sz:lang-changed', renderBottomRekapActiveBadgesAndLog);
  window.addEventListener('sz:history-switched', renderBottomRekapActiveBadgesAndLog);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      keepBiasAndSignalBtnReady();
      syncMissedTradesOnBrowserResume();
    }
  });

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootSignalZ);
  } else {
    bootSignalZ();
  }
})();
