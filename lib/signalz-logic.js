/* signalz-logic.js — Memaksa UI pakai Thinking Steps (Bukan teks lama) */
document.addEventListener('DOMContentLoaded', () => {
  
  // 1. LOGIKA GANTI CHART (M1 / M5 / H1)
  const styleBtns = document.querySelectorAll('#signalStyleBtns button');
  const chartTFBadge = document.getElementById('sigChartTFBadge');
  
  styleBtns.forEach(btn => {
    btn.addEventListener('click', (e) => {
      styleBtns.forEach(b => b.className = 'text-gray-400 border border-gray-700 rounded-lg py-1.5 text-[10px] font-bold hover:bg-gray-800 transition');
      e.target.className = 'bg-sky-500/20 text-sky-400 border border-sky-500/40 rounded-lg py-1.5 text-[10px] font-bold transition shadow-sm';
      
      const style = e.target.dataset.style;
      let tf = style === 'Scalping' ? 'm1' : (style === 'Intraday' ? 'm5' : 'h1');
      if (chartTFBadge) chartTFBadge.textContent = tf.toUpperCase();
      
      // Panggil fungsi render chart Anda di sini (jika ada)
      // window.drawChart(tf); 
    });
  });

  // 2. INTERCEPT FETCH UNTUK MEMBUANG TEKS LAMA
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    const url = args[0] || (args[0] && args[0].url) || '';
    
    // Hanya intersep request ke /api/generate
    if (typeof url === 'string' && url.includes('/api/generate')) {
      const response = await originalFetch.apply(this, args);
      const clone = response.clone();
      
      try {
        const data = await clone.json();
        
        // Jika ada response sinyal dari AI
        if (data.ok && data.signal) {
          
          // Ambil elemen UI
          const thinkCard = document.getElementById('signalThinkingCard');
          const thinkText = document.getElementById('signalThinkingText');
          const resCard = document.getElementById('signalResultCard');
          
          if (thinkCard && thinkText && resCard) {
            resCard.classList.add('hidden');
            thinkCard.classList.remove('hidden');
            thinkText.innerHTML = ''; // Kosongkan teks lama

            // AMBIL DARI THINKING_STEPS (Array dari AI)
            let steps = data.signal.thinking_steps;
            
            // Jika AI gagal ngasih thinking_steps, baru pakai reason
            if (!Array.isArray(steps) || steps.length === 0) {
              steps = [data.signal.reason || "Menganalisa struktur..."];
            }

            // Efek Ngetik
            let currentText = '';
            let stepIdx = 0;
            
            function typeStep() {
              if (stepIdx >= steps.length) {
                setTimeout(() => {
                  thinkCard.classList.add('hidden'); // Sembunyikan thinking
                  renderSignalCard(data.signal, resCard); // Tampilkan sinyal asli
                }, 1000);
                return;
              }
              
              const text = steps[stepIdx] + '\n\n';
              let charIdx = 0;
              
              function typeChar() {
                if (charIdx < text.length) {
                  currentText += text[charIdx];
                  thinkText.innerHTML = currentText + '<span class="animate-pulse">_</span>';
                  thinkText.scrollTop = thinkText.scrollHeight;
                  charIdx++;
                  setTimeout(typeChar, 15);
                } else {
                  stepIdx++;
                  setTimeout(typeStep, 300);
                }
              }
              typeChar();
            }
            typeStep();
          }
        }
      } catch (e) {
        console.error("Gagal membaca response", e);
      }
      return response;
    }
    
    return originalFetch.apply(this, args);
  };
  
  // Fungsi Bantuan untuk Render Kartu Sinyal
  function renderSignalCard(sig, container) {
    const isBuy = sig.signal === 'BUY';
    const color = isBuy ? 'text-emerald-400' : 'text-red-400';
    
    container.innerHTML = `
      <div class="flex justify-between items-center border-b border-gray-700 pb-2 mb-2">
        <span class="text-[12px] font-black ${color}">${sig.signal} • ${sig.setup}</span>
        <span class="text-[9px] font-bold px-2 py-0.5 rounded bg-black text-gray-300">${sig.orderType}</span>
      </div>
      <div class="grid grid-cols-2 gap-2 text-[10px] font-mono">
        <div class="bg-black/40 p-2 rounded">
          <span class="text-gray-500 block text-[8px]">ENTRY</span>
          <span class="text-white font-bold">${sig.entry}</span>
        </div>
        <div class="bg-black/40 p-2 rounded">
          <span class="text-gray-500 block text-[8px]">SL</span>
          <span class="text-red-400 font-bold">${sig.sl}</span>
        </div>
        <div class="bg-black/40 p-2 rounded">
          <span class="text-gray-500 block text-[8px]">TP1</span>
          <span class="text-emerald-400 font-bold">${sig.tp1}</span>
        </div>
        <div class="bg-black/40 p-2 rounded">
          <span class="text-gray-500 block text-[8px]">CONVICTION</span>
          <span class="text-sky-400 font-bold">${sig.conviction}%</span>
        </div>
      </div>
      <div class="mt-2 bg-black/20 p-2 rounded text-[9px] font-mono text-gray-400">
        ${sig.reason}
      </div>
    `;
    container.classList.remove('hidden');
  }
});
