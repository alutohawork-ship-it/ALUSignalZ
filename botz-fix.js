// botz-fix.js
// Pure SMC/ICT M1 Scalper Bot enhancements:
// 1. Voice Alerts: "BUY NOW" / "SELL NOW" (Market Execution) & "SET BUY LIMIT" / "SET SELL LIMIT" (Limit Order)
// 2. Pair (XAUUSD / BTCUSD), Execution Mode & Risk:Reward persistence + desktop 2-column layout sync
// 3. Clean canvas resize on tab/market switch

(function () {
  'use strict';

  const BOT_KEY = 'alu_bot_state_v1';
  let speechUnlocked = false;

  window.__aluUnlockSpeech = function () {
    if (speechUnlocked) return;
    try {
      if ('speechSynthesis' in window) {
        const u = new SpeechSynthesisUtterance('');
        u.volume = 0;
        window.speechSynthesis.speak(u);
        speechUnlocked = true;
      }
    } catch (e) {}
  };

  window.__aluBotSpeak = function (phrase) {
    if (!phrase) return;
    try {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      setTimeout(() => {
        try {
          const u = new SpeechSynthesisUtterance(String(phrase));
          u.lang = 'en-US';
          u.rate = 1.0;
          u.pitch = 1.05;
          u.volume = 1.0;
          window.speechSynthesis.speak(u);
        } catch (e) {}
      }, 200);
    } catch (e) {}
  };

  function syncBotDesktopLayout() {
    const sel = document.getElementById('marketSelect');
    const isBot = !!sel && sel.value === 'AUTOBOT';
    document.body.classList.toggle('bot-desktop-mode', isBot);
    if (isBot && typeof drawBotChart === 'function') {
      requestAnimationFrame(() => {
        try { drawBotChart(); } catch (e) {}
      });
    }
  }

  function restoreBotControls() {
    try {
      const saved = JSON.parse(localStorage.getItem(BOT_KEY) || 'null');
      if (!saved) return;
      const pairEl = document.getElementById('botPair');
      const pairTitle = document.getElementById('botPairTitle');
      const execEl = document.getElementById('botExecMode');
      const rrEl = document.getElementById('botRR');
      const modeEl = document.getElementById('botMode');
      const sessEl = document.getElementById('botSess');
      if (pairEl && saved.pair && ['XAUUSD', 'BTCUSD'].includes(saved.pair)) {
        pairEl.value = saved.pair;
        if (pairTitle) pairTitle.textContent = saved.pair;
      }
      if (execEl && saved.execMode) execEl.value = saved.execMode;
      if (rrEl && saved.rr) rrEl.value = String(saved.rr);
      if (modeEl && saved.mode) modeEl.value = saved.mode;
      if (sessEl && typeof saved.sess === 'boolean') sessEl.checked = saved.sess;
    } catch (e) {}
  }

  document.addEventListener('DOMContentLoaded', () => {
    restoreBotControls();
    syncBotDesktopLayout();
  });

  window.addEventListener('load', () => {
    restoreBotControls();
    syncBotDesktopLayout();
  });

  document.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'marketSelect') {
      syncBotDesktopLayout();
    }
  });

  window.addEventListener('resize', () => {
    const sel = document.getElementById('marketSelect');
    if (sel && sel.value === 'AUTOBOT' && typeof drawBotChart === 'function') {
      drawBotChart();
    }
  });
})();
