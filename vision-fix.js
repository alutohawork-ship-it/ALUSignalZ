// visionz-fix.js — Dedicated Module for Vision Z Tab Only
// Max 3 Charts multi-upload + Trading Style Timeframe Recommendations + Vision Quota Check
(function () {
  if (window.__SZ_VISIONZ_MODULE_INIT__) return;
  window.__SZ_VISIONZ_MODULE_INIT__ = true;

  const INFO_COPY = {
    id: 'Aturan Vision Z: Upload maksimal 3 chart sesuai rekomendasi timeframe gaya trading Anda. Kuota Vision terpotong 1x per analisa. Reset otomatis pukul 00:00 WIB.',
    en: 'Vision Z Rules: Upload up to 3 charts matching your trading style timeframe recommendations. 1 Vision quota is deducted per analysis. Auto-resets at 00:00 WIB.'
  };

  const VISION_STYLE_RECS = {
    SCALPING: { combos: ['M1 + M5', 'M5 + M15', 'M1 + M5 + M15'] },
    INTRADAY: { combos: ['M5 + M15 + H1', 'M5 + H1 + H4'] },
    SWING:    { combos: ['Daily + Weekly + H1', 'M15 + H4 + Daily'] }
  };

  let visionFilesBuffer = [];
  let selectedVisionStyle = 'SCALPING';

  function core() {
    return window.SignalZCore;
  }

  function rebuildCleanVisionPanel() {
    const c = core();
    const visionPanel = document.getElementById('visionPanel');
    if (!c || !visionPanel || document.getElementById('szCleanVisionCard')) return;

    Array.from(visionPanel.children).forEach((ch) => (ch.style.display = 'none'));

    const card = document.createElement('div');
    card.id = 'szCleanVisionCard';
    card.className = 'space-y-3';

    const hdr = document.createElement('div');
    hdr.className = 'flex items-center justify-between border-b border-panelborder/70 pb-2';
    hdr.innerHTML = `
      <span class="text-[10px] font-extrabold text-emerald-400 tracking-wider flex items-center gap-1.5">
        <i class="fa-solid fa-eye"></i>
        <span data-sz-id="UPLOAD CHART VISION (MAKS. 3 CHART)" data-sz-en="UPLOAD VISION CHARTS (MAX 3 CHARTS)">UPLOAD CHART VISION (MAKS. 3 CHART)</span>
      </span>
    `;
    const info = c.createTinyInfoWidget('vision', '#34d399', INFO_COPY);
    hdr.appendChild(info.btn);

    const body = document.createElement('div');
    body.className = 'space-y-2.5';
    body.innerHTML = `
      <div>
        <label class="block text-[9px] font-mono font-bold text-gray-400 mb-1"
          data-sz-id="PILIH GAYA TRADING & REKOMENDASI TIMEFRAME"
          data-sz-en="SELECT TRADING STYLE & TIMEFRAME RECOMMENDATION">PILIH GAYA TRADING & REKOMENDASI TIMEFRAME</label>
        <div class="grid grid-cols-3 gap-1.5" id="szVisionStyleBtns">
          <button type="button" data-vstyle="SCALPING" class="py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-emerald-500/40 bg-emerald-500/20 text-emerald-300">Scalping</button>
          <button type="button" data-vstyle="INTRADAY" class="py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-panelborder bg-darkbg text-gray-400">Intraday / Day Trade</button>
          <button type="button" data-vstyle="SWING" class="py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-panelborder bg-darkbg text-gray-400">Swing</button>
        </div>
      </div>

      <div class="bg-darkbg border border-emerald-500/25 rounded-xl p-2.5 space-y-1">
        <p class="text-[9px] font-mono text-gray-400" data-sz-id="Rekomendasi Kombinasi Timeframe:" data-sz-en="Recommended Timeframe Combinations:">Rekomendasi Kombinasi Timeframe:</p>
        <div id="szVisionTfChips" class="flex flex-wrap gap-1.5"></div>
      </div>

      <div class="space-y-2">
        <input type="file" id="szVisionMultiInput" accept="image/*" multiple class="hidden">
        <button type="button" id="szVisionPickBtn" class="w-full py-2.5 px-3 rounded-xl border border-dashed border-emerald-500/45 bg-darkbg hover:bg-emerald-500/10 text-emerald-300 text-xs font-mono font-bold flex items-center justify-center gap-2 transition">
          <i class="fa-solid fa-cloud-arrow-up"></i>
          <span id="szVisionCountLabel" data-sz-id="Pilih atau upload hingga 3 gambar chart" data-sz-en="Select or upload up to 3 chart images">Pilih atau upload hingga 3 gambar chart</span>
        </button>
        <div id="szVisionThumbsGrid" class="grid grid-cols-3 gap-2"></div>
      </div>
    `;

    card.appendChild(hdr);
    card.appendChild(info.box);
    card.appendChild(body);
    visionPanel.appendChild(card);

    function renderVisionStyleRecs() {
      const spec = VISION_STYLE_RECS[selectedVisionStyle] || VISION_STYLE_RECS.SCALPING;
      const chips = document.getElementById('szVisionTfChips');
      if (chips) {
        chips.innerHTML = spec.combos
          .map((combo) => `<span class="text-[9.5px] font-mono font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">${combo}</span>`)
          .join('');
      }
      document.querySelectorAll('#szVisionStyleBtns button').forEach((b) => {
        const act = b.dataset.vstyle === selectedVisionStyle;
        b.className = act
          ? 'py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-emerald-500/50 bg-emerald-500/20 text-emerald-300'
          : 'py-1.5 px-2 rounded-lg text-[10px] font-mono font-extrabold border border-panelborder bg-darkbg text-gray-400';
      });
    }

    function syncVisionFilesToNativeInput() {
      const grid = document.getElementById('szVisionThumbsGrid');
      const lbl = document.getElementById('szVisionCountLabel');
      const lang = core()?.getLang() || 'id';

      if (lbl) {
        lbl.textContent = visionFilesBuffer.length
          ? `${visionFilesBuffer.length}/3 Chart Uploaded`
          : (lang === 'en' ? 'Select or upload up to 3 chart images' : 'Pilih atau upload hingga 3 gambar chart');
      }

      if (grid) {
        grid.innerHTML = visionFilesBuffer
          .map((f, idx) => {
            const url = URL.createObjectURL(f);
            return `
              <div class="relative rounded-lg overflow-hidden border border-panelborder bg-black aspect-video">
                <img src="${url}" class="w-full h-full object-cover">
                <span class="absolute bottom-1 left-1 text-[8px] font-mono font-bold px-1.5 py-0.2 rounded bg-black/80 text-emerald-400">Chart ${idx + 1}</span>
                <button type="button" data-rm-vimg="${idx}" class="absolute top-1 right-1 w-4 h-4 rounded-full bg-red-500 text-white text-[9px] font-bold flex items-center justify-center">×</button>
              </div>
            `;
          })
          .join('');
      }

      const nativeInput = visionPanel.querySelector('input[type="file"]:not(#szVisionMultiInput)');
      if (nativeInput && typeof DataTransfer !== 'undefined') {
        const dt = new DataTransfer();
        visionFilesBuffer.forEach((f) => dt.items.add(f));
        nativeInput.files = dt.files;
        nativeInput.dispatchEvent(new Event('change', { bubbles: true }));
      }
    }

    document.getElementById('szVisionStyleBtns').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-vstyle]');
      if (!btn) return;
      selectedVisionStyle = btn.dataset.vstyle;
      renderVisionStyleRecs();
    });

    const multiInp = document.getElementById('szVisionMultiInput');
    document.getElementById('szVisionPickBtn').addEventListener('click', () => multiInp.click());

    multiInp.addEventListener('change', () => {
      const picked = Array.from(multiInp.files || []);
      if (!picked.length) return;
      const combined = [...visionFilesBuffer, ...picked];
      if (combined.length > 3) {
        const lang = core()?.getLang() || 'id';
        alert(lang === 'en' ? 'Maximum 3 chart images allowed.' : 'Maksimal 3 gambar chart.');
      }
      visionFilesBuffer = combined.slice(0, 3);
      multiInp.value = '';
      syncVisionFilesToNativeInput();
    });

    document.getElementById('szVisionThumbsGrid').addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm-vimg]');
      if (!rm) return;
      visionFilesBuffer.splice(Number(rm.dataset.rmVimg), 1);
      syncVisionFilesToNativeInput();
    });

    // Hook tombol Analisa Vision untuk potong kuota Vision
    const signalBtn = document.getElementById('signalBtn');
    if (signalBtn && !signalBtn.dataset.szVisionQuotaHooked) {
      signalBtn.dataset.szVisionQuotaHooked = '1';
      signalBtn.addEventListener(
        'click',
        (e) => {
          const marketVal = (document.getElementById('marketSelect')?.value || '').toUpperCase();
          if (marketVal !== 'VISION') return;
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
          if (user.visRemaining <= 0) {
            e.preventDefault();
            e.stopImmediatePropagation();
            alert(lang === 'en' ? 'Daily Vision quota reached (0/2).' : 'Kuota harian Vision habis (0/2).');
            return;
          }
          user.visRemaining -= 1;
          cRef.saveUser(user);
          cRef.refreshHomeQuotaUI();
        },
        true
      );
    }

    renderVisionStyleRecs();
  }

  function bootVisionZ() {
    rebuildCleanVisionPanel();
    setInterval(rebuildCleanVisionPanel, 1000);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootVisionZ);
  } else {
    bootVisionZ();
  }
})();
