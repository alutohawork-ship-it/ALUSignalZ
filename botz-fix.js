// botz-fix.js — Dedicated Module for AutoBot XAUUSD Tab Only
// Preserves native AUTOBOT Xauusd panel + adds (!) rule tooltip & Bot quota deduction
(function () {
  if (window.__SZ_BOTZ_MODULE_INIT__) return;
  window.__SZ_BOTZ_MODULE_INIT__ = true;

  const INFO_COPY = {
    id: 'Aturan AutoBot XAUUSD: Bot memindai M15 & M5 secara otomatis untuk mencari setup XAUUSD valid. Kuota Bot terpotong 1x saat scanner dijalankan. Reset otomatis pukul 00:00 WIB.',
    en: 'AutoBot XAUUSD Rules: Bot scans M15 & M5 automatically to find valid XAUUSD setups. 1 Bot quota is deducted when starting the scanner. Auto-resets at 00:00 WIB.'
  };

  function core() {
    return window.SignalZCore;
  }

  function enhanceNativeBotPanel() {
    const c = core();
    const botPanel = document.getElementById('botPanel');
    if (!c || !botPanel) return;

    if (!document.getElementById('szNativeBotInfoBtn')) {
      const headerRow = Array.from(botPanel.querySelectorAll('div')).find((d) =>
        /AUTOBOT\s*Xauusd/i.test(d.textContent || '') && d.children.length >= 2 && d.getBoundingClientRect().height < 60
      );
      if (headerRow) {
        const rightSlot = headerRow.lastElementChild;
        if (rightSlot) {
          rightSlot.classList.add('flex', 'items-center', 'gap-1.5');
          const info = c.createTinyInfoWidget('bot', '#c084fc', INFO_COPY);
          info.btn.id = 'szNativeBotInfoBtn';
          rightSlot.appendChild(info.btn);
          headerRow.after(info.box);
        }
      }
    }

    botPanel.querySelectorAll('button').forEach((btn) => {
      if (btn.dataset.szBotQuotaHooked || btn.id === 'szNativeBotInfoBtn') return;
      if (/START\s*SCANNER\s*BOT/i.test(btn.textContent || '')) {
        btn.dataset.szBotQuotaHooked = '1';
        btn.addEventListener(
          'click',
          (e) => {
            const cRef = core();
            if (!cRef) return;
            const user = cRef.getCurrentUser();
            if (user.plan === 'LIFETIME') return;
            const lang = cRef.getLang();

            if (Date.now() >= user.expiresAt) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(lang === 'en' ? 'Your package has expired.' : 'Masa aktif paket berakhir.');
              return;
            }
            if (user.botRemaining <= 0) {
              e.preventDefault();
              e.stopImmediatePropagation();
              alert(lang === 'en' ? 'Daily Bot quota reached (0/2).' : 'Kuota harian Bot habis (0/2).');
              return;
            }
            user.botRemaining -= 1;
            cRef.saveUser(user);
            cRef.refreshHomeQuotaUI();
          },
          true
        );
      }
    });
  }

  function bootBotZ() {
    enhanceNativeBotPanel();
    setInterval(enhanceNativeBotPanel, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootBotZ);
  } else {
    bootBotZ();
  }
})();
