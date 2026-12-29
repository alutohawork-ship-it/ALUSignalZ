/* bot-live.js — Auto-Loop Live Entry Bot (Agresif/Konservatif + RR Custom) */
(function () {
  let isRunning = false;
  let botInterval = null;
  let lastSignalTime = 0;
  let currentMode = 'MARKET'; // Default Agresif

  const UI = {
    btnToggle: document.getElementById('btnToggleBot'),
    btnAggressive: document.getElementById('btnAggressive'),
    btnConservative: document.getElementById('btnConservative'),
    statusBadge: document.getElementById('botStatusBadge'),
    reasoningBox: document.getElementById('aiReasoningText'),
    historyList: document.getElementById('riwayatScannerList'),
    chkSession: document.getElementById('chkSession'),
    botRR: document.getElementById('botRR'), // <-- Elemen RR Baru
  };

  // --- LOGIKA TOGGLE MODE ---
  function setMode(mode) {
    currentMode = mode;
    if (mode === 'MARKET') {
      if (UI.btnAggressive) UI.btnAggressive.className = 'flex-1 text-[10px] font-bold py-1.5 rounded bg-emerald-500/20 text-emerald-400 transition';
      if (UI.btnConservative) UI.btnConservative.className = 'flex-1 text-[10px] font-bold py-1.5 rounded text-gray-400 hover:text-white transition';
    } else {
      if (UI.btnAggressive) UI.btnAggressive.className = 'flex-1 text-[10px] font-bold py-1.5 rounded text-gray-400 hover:text-white transition';
      if (UI.btnConservative) UI.btnConservative.className = 'flex-1 text-[10px] font-bold py-1.5 rounded bg-sky-500/20 text-sky-400 transition';
    }
  }

  UI.btnAggressive?.addEventListener('click', () => setMode('MARKET'));
  UI.btnConservative?.addEventListener('click', () => setMode('LIMIT'));

  // --- TYPEWRITER EFFECT ---
  function typeWriter(element, text, speed = 20) {
    if (!element) return;
    element.innerHTML = '';
    let i = 0;
    function type() {
      if (i < text.length) { element.innerHTML += text.charAt(i); i++; setTimeout(type, speed); }
    }
    type();
  }

  // --- TAMBAH RIWAYAT ---
  function addToHistory(sig) {
    if (!UI.historyList) return;
    if (sig.createdAt <= lastSignalTime) return;
    lastSignalTime = sig.createdAt;

    const timeStr = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const color = sig.signal === 'BUY' ? 'text-emerald-400' : 'text-red-400';
    const badgeColor = sig.orderType === 'MARKET' ? 'bg-amber-500/20 text-amber-400' : 'bg-sky-500/20 text-sky-400';
    
    const html = `
      <div class="bg-black/50 border border-panelborder rounded p-2 mb-1.5 flex flex-col gap-1">
        <div class="flex justify-between items-center">
          <span class="font-bold ${color}">${sig.signal} • ${sig.setup.split('(')[0]}</span>
          <span class="text-[8px] px-1.5 rounded ${badgeColor}">${sig.orderType}</span>
        </div>
        <div class="text-[9px] font-mono text-gray-400">
          Entry: ${sig.entry} | SL: ${sig.sl} | TP: ${sig.tp1}
        </div>
        <div class="text-[8px] text-right text-gray-600">${timeStr}</div>
      </div>
    `;
    UI.historyList.insertAdjacentHTML('afterbegin', html);
  }

  // --- POLLING ---
  async function pollBot() {
    if (!isRunning) return;
    try {
      const m1Data = window.currentM1Candles || [];
      const m5Data = window.currentM5Candles || [];
      const m15Data = window.currentM15Candles || [];
      const h1Data = window.currentH1Candles || [];
      const h4Data = window.currentH4Candles || [];
      const livePrice = window.currentPrice || 0;
      const symbol = window.currentSymbol || 'XAUUSD';

      if (!m1Data.length || !m5Data.length) return;

      // Baca pengaturan user
      const rrValue = UI.botRR ? parseFloat(UI.botRR.value) : 1.5;
      const botConfig = {
        session: UI.chkSession?.checked ? 'LONDON_NY' : 'ALL',
        executionMode: currentMode,
        rrRatio: rrValue // Kirim RR ke backend
      };

      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'bot', bot: true, auto: true, source: 'bot',
          email: localStorage.getItem('alu_user_email'),
          symbol, style: 'Scalping', price: livePrice, currentPrice: livePrice,
          candles: { m1: m1Data, m5: m5Data, m15: m15Data, h1: h1Data, h4: h4Data },
          botConfig
        })
      });

      const data = await res.json();

      if (data.ok && data.signal) {
        window.__botWaitArea = null;
        const thinkText = data.signal.thinking_steps ? data.signal.thinking_steps.join('\n\n') : 'Setup ditemukan.';
        typeWriter(UI.reasoningBox, thinkText, 15);
        addToHistory(data.signal);
      } else if (data.status === 'WAIT') {
        window.__botWaitArea = data.area || null;
        const areaTxt = data.area ? ` Area ditunggu: ${data.area.label} ${data.area.lo}-${data.area.hi}.` : '';
        typeWriter(UI.reasoningBox, 'WAIT · ' + (data.reason || 'Bot menunggu area kuat.') + areaTxt, 30);
        if (typeof drawBotChart === 'function') drawBotChart();
      } else {
        typeWriter(UI.reasoningBox, data.reason || 'Bot memantau pasar...', 30);
      }
    } catch (err) { console.error('Bot polling error:', err); }
  }

  // --- START/STOP ---
  function toggleBot() {
    isRunning = !isRunning;
    if (isRunning) {
      UI.btnToggle.textContent = 'STOP SCANNER BOT';
      UI.btnToggle.className = 'w-full py-2.5 rounded-xl text-xs font-bold bg-red-600 text-white hover:bg-red-500 transition';
      UI.statusBadge.textContent = 'RUNNING';
      UI.statusBadge.className = 'text-[9px] font-bold px-2 py-0.5 rounded border border-emerald-500 bg-emerald-500/20 text-emerald-400 animate-pulse';
      typeWriter(UI.reasoningBox, 'Bot aktif. Memindai pasar...', 30);
      pollBot(); 
      botInterval = setInterval(pollBot, 5000);
    } else {
      UI.btnToggle.textContent = 'START SCANNER BOT';
      UI.btnToggle.className = 'w-full py-2.5 rounded-xl text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-500 transition';
      UI.statusBadge.textContent = 'STOPPED';
      UI.statusBadge.className = 'text-[9px] font-bold px-2 py-0.5 rounded border border-gray-500 bg-gray-500/20 text-gray-400';
      typeWriter(UI.reasoningBox, 'Bot dihentikan.', 30);
      if (botInterval) clearInterval(botInterval);
      botInterval = null;
    }
  }

  UI.btnToggle?.addEventListener('click', toggleBot);
})();
