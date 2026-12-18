/* thinking-ui.js — Non-Blocking AI Thinking Card (Aligned with worker_v6.js 5-Phase + Chart-Z Live) */
(function () {
  if (window.__ALU_THINKING_UI_V3__) return;
  window.__ALU_THINKING_UI_V3__ = true;

  var style = document.createElement('style');
  style.innerHTML = [
    '#ai-thinking-overlay {',
    '  position: fixed; inset: 0; z-index: 99999;',
    '  background: rgba(10, 12, 16, 0.72); backdrop-filter: blur(5px);',
    '  display: flex; align-items: center; justify-content: center;',
    '  opacity: 0; pointer-events: none; transition: opacity 0.18s ease; padding: 14px;',
    '}',
    '#ai-thinking-overlay.active { opacity: 1; pointer-events: auto; }',
    '.ai-thinking-card {',
    '  background: #0b0e14; border: 1px solid #8b5cf6; border-radius: 14px;',
    '  width: 100%; max-width: 580px; padding: 16px;',
    '  box-shadow: 0 12px 38px rgba(139, 92, 246, 0.25);',
    '  transform: translateY(10px) scale(0.98); transition: transform 0.18s ease;',
    '}',
    '#ai-thinking-overlay.active .ai-thinking-card { transform: translateY(0) scale(1); }',
    '.ai-thinking-header {',
    '  display: flex; align-items: center; gap: 10px; margin-bottom: 10px;',
    '  border-bottom: 1px solid #1f2937; padding-bottom: 10px;',
    '}',
    '.ai-thinking-avatar {',
    '  width: 32px; height: 32px; border-radius: 50%;',
    '  background: linear-gradient(135deg, #a855f7, #6b21a8);',
    '  display: flex; align-items: center; justify-content: center; font-size: 16px; flex-shrink: 0;',
    '}',
    '.ai-thinking-title-wrap { min-width: 0; flex: 1; }',
    '.ai-thinking-title { color: #f1f5f9; font-weight: 700; font-size: 13px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }',
    '.ai-thinking-subtitle { color: #a78bfa; font-size: 10.5px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; margin-top: 2px; }',
    '.ai-thinking-badge {',
    '  font-size: 9.5px; font-weight: 700; padding: 2px 6px; border-radius: 999px;',
    '  background: rgba(16, 185, 129, 0.16); color: #34d399; border: 1px solid rgba(16, 185, 129, 0.35);',
    '}',
    '.ai-thinking-badge.feed {',
    '  background: rgba(59, 130, 246, 0.15); color: #60a5fa; border-color: rgba(59, 130, 246, 0.35);',
    '}',
    '.ai-thinking-close {',
    '  margin-left: auto; background: #1e222d; color: #cbd5e1;',
    '  border: 1px solid #334155; border-radius: 8px; padding: 4px 10px;',
    '  font-size: 11px; font-weight: 700; cursor: pointer; flex-shrink: 0;',
    '}',
    '.ai-thinking-content {',
    '  color: #cbd5e1; font-size: 12px; line-height: 1.55;',
    '  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;',
    '  max-height: 58vh; overflow-y: auto; white-space: pre-wrap; padding-right: 2px;',
    '}',
    '.ai-thinking-step {',
    '  margin-bottom: 6px; padding: 6px 9px; border-radius: 7px;',
    '  background: rgba(139, 92, 246, 0.08); border-left: 2.5px solid #8b5cf6;',
    '}',
    '.ai-thinking-step.phase {',
    '  background: rgba(139, 92, 246, 0.13); border-left-color: #a855f7; color: #e2e8f0;',
    '}',
    '.ai-thinking-step.tf {',
    '  margin-left: 12px; padding: 4px 8px; font-size: 11.2px;',
    '  background: rgba(30, 41, 59, 0.55); border-left: 2px solid #38bdf8; color: #cbd5e1;',
    '}',
    '.ai-thinking-step.final {',
    '  background: rgba(16, 185, 129, 0.11); border-left: 3px solid #10b981; color: #ecfdf5;',
    '}'
  ].join('\n');
  document.head.appendChild(style);

  var activeOverlay = null;
  var activeTimer = null;

  function classifyStep(txt) {
    if (/^\s*5\.\s/.test(txt) || /^\s*(Kesimpulan|Result)\s*:/i.test(txt)) return 'final';
    if (/^\s*(D1|H4|H1|M30|M15|M5|M1|M5\/M1)\s*:/i.test(txt)) return 'tf';
    if (/^\s*[1-4]\.\s/.test(txt)) return 'phase';
    return '';
  }

  function extractSteps(data) {
    if (!data || typeof data !== 'object') return [];
    var sig = data.signal || {};
    var raw = sig.thinking_steps || data.thinking_steps || sig.steps || data.steps || sig.thinking || data.thinking || sig.reasoning || data.reasoning;
    if (Array.isArray(raw)) {
      return raw.map(function (s) { return String(s || '').trim(); }).filter(Boolean);
    }
    if (typeof raw === 'string' && raw.trim()) {
      return raw.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    }
    var reason = sig.reason || data.reason || sig.analysis || data.analysis || '';
    if (typeof reason === 'string' && reason.trim()) {
      return reason.split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    }
    return [];
  }

  function detectSource(data, steps) {
    var sig = (data && data.signal) || {};
    var src = String(sig.data_source || (data && data.data_source) || '').toUpperCase();
    if (src.indexOf('CHARTZ') !== -1) return { label: 'Chart-Z Live', isLive: true };
    for (var i = 0; i < (steps || []).length; i++) {
      if (/chart-?z\s*live/i.test(steps[i])) return { label: 'Chart-Z Live', isLive: true };
    }
    return { label: 'Worker Feed', isLive: false };
  }

  function showThinkingCard(steps, meta) {
    if (!steps || !steps.length) return;
    if (activeTimer) {
      clearTimeout(activeTimer);
      activeTimer = null;
    }
    if (activeOverlay) {
      try { activeOverlay.remove(); } catch (e) {}
      activeOverlay = null;
    }

    var overlay = document.createElement('div');
    overlay.id = 'ai-thinking-overlay';
    var sub = (meta && meta.title) ? meta.title : 'Analisa Real-Time · Non-Blocking';
    var srcInfo = (meta && meta.source) ? meta.source : detectSource(null, steps);

    var card = document.createElement('div');
    card.className = 'ai-thinking-card';

    var hdr = document.createElement('div');
    hdr.className = 'ai-thinking-header';

    var avatar = document.createElement('div');
    avatar.className = 'ai-thinking-avatar';
    avatar.textContent = '🤖';

    var titleWrap = document.createElement('div');
    titleWrap.className = 'ai-thinking-title-wrap';

    var titleEl = document.createElement('div');
    titleEl.className = 'ai-thinking-title';
    titleEl.textContent = 'AI THINKING ';

    var badge = document.createElement('span');
    badge.className = 'ai-thinking-badge' + (srcInfo.isLive ? '' : ' feed');
    badge.textContent = srcInfo.label;
    titleEl.appendChild(badge);

    var subEl = document.createElement('div');
    subEl.className = 'ai-thinking-subtitle';
    subEl.textContent = sub;

    titleWrap.appendChild(titleEl);
    titleWrap.appendChild(subEl);

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'ai-thinking-close';
    closeBtn.textContent = 'Tutup';

    hdr.appendChild(avatar);
    hdr.appendChild(titleWrap);
    hdr.appendChild(closeBtn);

    var body = document.createElement('div');
    body.className = 'ai-thinking-content';

    card.appendChild(hdr);
    card.appendChild(body);
    overlay.appendChild(card);
    document.body.appendChild(overlay);
    activeOverlay = overlay;

    var userInteracted = false;
    function dismiss() {
      if (activeTimer) {
        clearTimeout(activeTimer);
        activeTimer = null;
      }
      if (!overlay.parentNode) return;
      overlay.classList.remove('active');
      setTimeout(function () {
        if (overlay.parentNode) overlay.remove();
        if (activeOverlay === overlay) activeOverlay = null;
      }, 180);
    }

    function scheduleAutoDismiss(ms) {
      if (activeTimer) clearTimeout(activeTimer);
      activeTimer = setTimeout(function () {
        if (!userInteracted) dismiss();
      }, ms);
    }

    closeBtn.onclick = dismiss;
    overlay.addEventListener('click', function (e) {
      if (e.target === overlay) dismiss();
    });
    card.addEventListener('mouseenter', function () { userInteracted = true; });
    card.addEventListener('touchstart', function () { userInteracted = true; }, { passive: true });
    body.addEventListener('scroll', function () { userInteracted = true; }, { passive: true });

    void overlay.offsetWidth;
    overlay.classList.add('active');

    // Tampilkan semua step secara instan bertahap (tanpa efek ketik per huruf yang bikin delay!)
    steps.forEach(function (txt, idx) {
      var row = document.createElement('div');
      var cls = classifyStep(txt);
      row.className = 'ai-thinking-step' + (cls ? ' ' + cls : '');
      row.textContent = txt;
      row.style.opacity = '0';
      row.style.transition = 'opacity 0.12s ease';
      body.appendChild(row);
      setTimeout(function () {
        row.style.opacity = '1';
      }, Math.min(idx * 35, 320));
    });

    // Auto-tutup 5 dtk jika user tidak menyentuh/scroll (tetap 0ms non-blocking ke sinyal!)
    scheduleAutoDismiss(5000);
  }

  window.__aluShowThinking = showThinkingCard;

  // INTERCEPT FETCH NON-BLOCKING: response /api/generate LANGSUNG dikembalikan 0ms tanpa menunggu animasi!
  var originalFetch = window.fetch;
  window.fetch = function () {
    var args = arguments;
    var url = args[0] && typeof args[0] === 'object' ? args[0].url : args[0];
    var p = originalFetch.apply(this, args);
    if (typeof url !== 'string' || url.indexOf('/api/generate') === -1) return p;

    p.then(function (response) {
      if (!response || !response.clone) return;
      response.clone().json().then(function (data) {
        if (!data || !data.ok || !data.signal) return;
        var steps = extractSteps(data);
        if (!steps.length) return;
        var sigName = String(data.signal.signal || '').toUpperCase();
        var sym = String(data.signal.symbol || data.symbol || '').toUpperCase();
        var orderType = data.signal.orderType ? (' ' + String(data.signal.orderType).toUpperCase()) : '';
        var entry = data.signal.entry != null ? (' @ ' + data.signal.entry) : '';
        showThinkingCard(steps, {
          title: (sym ? sym + ' · ' : '') + (sigName || 'ANALISA') + orderType + entry,
          source: detectSource(data, steps)
        });
      }).catch(function () {});
    }).catch(function () {});

    return p;
  };
})();
