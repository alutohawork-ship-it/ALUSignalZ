/* =========================================================================
   THINKING UI INTERCEPTOR - v1.0
   Letakkan script ini di baris PALING BAWAH index.js kamu.
   Script ini akan mencegat response API dan menampilkan Card Thinking 
   sebelum Card Signal asli dirender oleh kode aslimu.
   ========================================================================= */

(function() {
  // 1. SUNTIKKAN CSS UNTUK EFEK VISUAL CARD THINKING
  const style = document.createElement('style');
  style.innerHTML = `
    #ai-thinking-overlay {
      position: fixed; inset: 0; z-index: 99999;
      background: rgba(10, 12, 16, 0.85);
      backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
      display: flex; align-items: center; justify-content: center;
      opacity: 0; transition: opacity 0.3s ease;
      padding: 20px;
    }
    #ai-thinking-overlay.active { opacity: 1; }
    .ai-thinking-card {
      background: #14171f; border: 1px solid #2a2f3d; border-radius: 16px;
      width: 100%; max-width: 600px; padding: 24px;
      box-shadow: 0 10px 40px rgba(0,0,0,0.5), inset 0 1px 0 rgba(255,255,255,0.05);
      transform: translateY(20px) scale(0.95); transition: all 0.3s cubic-bezier(0.175, 0.885, 0.32, 1.275);
    }
    #ai-thinking-overlay.active .ai-thinking-card { transform: translateY(0) scale(1); }
    .ai-thinking-header {
      display: flex; align-items: center; gap: 12px; margin-bottom: 16px;
      border-bottom: 1px solid #2a2f3d; padding-bottom: 12px;
    }
    .ai-thinking-avatar {
      width: 36px; height: 36px; border-radius: 50%;
      background: linear-gradient(135deg, #00b4d8, #0077b6);
      display: flex; align-items: center; justify-content: center;
      font-size: 18px; animation: pulse-glow 2s infinite;
    }
    @keyframes pulse-glow {
      0% { box-shadow: 0 0 0 0 rgba(0, 180, 216, 0.4); }
      70% { box-shadow: 0 0 0 10px rgba(0, 180, 216, 0); }
      100% { box-shadow: 0 0 0 0 rgba(0, 180, 216, 0); }
    }
    .ai-thinking-title { color: #e2e8f0; font-weight: bold; font-size: 14px; letter-spacing: 0.5px; }
    .ai-thinking-subtitle { color: #64748b; font-size: 11px; font-family: monospace; }
    .ai-thinking-content {
      color: #94a3b8; font-size: 13px; line-height: 1.7;
      font-family: 'Courier New', Courier, monospace;
      max-height: 50vh; overflow-y: auto; white-space: pre-wrap;
      scrollbar-width: thin; scrollbar-color: #2a2f3d #14171f;
    }
    .ai-thinking-content::-webkit-scrollbar { width: 6px; }
    .ai-thinking-content::-webkit-scrollbar-thumb { background: #2a2f3d; border-radius: 3px; }
    .ai-cursor {
      display: inline-block; width: 8px; height: 14px;
      background: #00b4d8; margin-left: 2px; vertical-align: middle;
      animation: blink 1s step-end infinite;
    }
    @keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
  `;
  document.head.appendChild(style);

  // 2. BUAT FUNGSI UNTUK MENAMPILKAN CARD THINKING DENGAN ANIMASI KETIK
  function showThinkingCard(steps, onComplete) {
    const overlay = document.createElement('div');
    overlay.id = 'ai-thinking-overlay';
    
    // Fallback jika steps kosong atau bukan array
    if (!Array.isArray(steps) || steps.length === 0) {
      steps = [
        "Hallo Boss ayo kita cari profit.",
        "Menganalisa struktur market dari HTF ke LTF...",
        "Menghitung area likuiditas dan zona Order Block...",
        "Menyiapkan setup entry terbaik..."
      ];
    }

    overlay.innerHTML = `
      <div class="ai-thinking-card">
        <div class="ai-thinking-header">
          <div class="ai-thinking-avatar">🤖</div>
          <div>
            <div class="ai-thinking-title">AI SEDANG BERPIKIR</div>
            <div class="ai-thinking-subtitle">Top-Down Analysis · GPT-6-Astra</div>
          </div>
        </div>
        <div class="ai-thinking-content" id="ai-typing-area"></div>
      </div>
    `;
    
    document.body.appendChild(overlay);
    // Trigger reflow untuk transisi CSS
    void overlay.offsetWidth; 
    overlay.classList.add('active');

    const typeArea = document.getElementById('ai-typing-area');
    let currentText = '';
    let stepIndex = 0;

    function typeNextStep() {
      if (stepIndex >= steps.length) {
        // Selesai ngetik semua langkah
        setTimeout(() => {
          overlay.classList.remove('active');
          setTimeout(() => {
            overlay.remove();
            if (typeof onComplete === 'function') onComplete();
          }, 300);
        }, 1000); // Jeda sebelum card hilang
        return;
      }

      const stepText = steps[stepIndex] + '\n\n';
      let charIndex = 0;

      function typeChar() {
        if (charIndex < stepText.length) {
          currentText += stepText[charIndex];
          typeArea.innerHTML = currentText + '<span class="ai-cursor"></span>';
          typeArea.scrollTop = typeArea.scrollHeight;
          charIndex++;
          // Kecepatan ngetik (makin kecil makin cepat)
          setTimeout(typeChar, 10 + Math.random() * 20); 
        } else {
          stepIndex++;
          setTimeout(typeNextStep, 250); // Jeda antar baris analisa
        }
      }
      typeChar();
    }

    typeNextStep();
  }

  // 3. INTERCEPT (Cegat) PROSES FETCH KE /api/generate
  // Ini memastikan kita menampilkan animasi SEBELUM kode aslimu merender sinyal.
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    const url = args[0] || (args[0] && args[0].url) || '';
    
    // Jika bukan request ke /api/generate, biarkan lewat
    if (typeof url !== 'string' || !url.includes('/api/generate')) {
      return originalFetch.apply(this, args);
    }

    // Tampilkan indikator loading bawaan aplikasi (jika ada)
    const response = await originalFetch.apply(this, args);
    
    // Clone response agar bisa dibaca 2x (oleh kita dan oleh kode asli)
    const clone = response.clone();
    
    try {
      const data = await clone.json();
      // Cek apakah response valid dan memiliki thinking_steps
      if (data && data.ok && data.facts && data.facts.thinking_steps && data.facts.thinking_steps.length > 0) {
        
        // TAHAN PROSES: Tunggu sampai animasi thinking selesai
        await new Promise((resolve) => {
          showThinkingCard(data.facts.thinking_steps, resolve);
        });
        
      }
    } catch (e) {
      console.warn("Gagal membaca JSON untuk Thinking Card:", e);
    }

    // Setelah animasi selesai (atau jika tidak ada steps), kembalikan response asli
    // agar kode UI aslimu bisa merender sinyal seperti biasa.
    return response;
  };

  console.log("✅ Thinking UI Interceptor Aktif.");
})();
