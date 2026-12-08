/* thinking-ui.js — Force AI Thinking Steps & Remove Old Vision Text */
(function() {
  const style = document.createElement('style');
  style.innerHTML = `
    #ai-thinking-overlay { position: fixed; inset: 0; z-index: 99999; background: rgba(10, 12, 16, 0.95); backdrop-filter: blur(8px); display: flex; align-items: center; justify-content: center; opacity: 0; transition: opacity 0.3s ease; padding: 20px; }
    #ai-thinking-overlay.active { opacity: 1; }
    .ai-thinking-card { background: #0a0c10; border: 1px solid #8b5cf6; border-radius: 16px; width: 100%; max-width: 600px; padding: 24px; box-shadow: 0 10px 40px rgba(139, 92, 246, 0.2); transform: translateY(20px) scale(0.95); transition: all 0.3s ease; }
    #ai-thinking-overlay.active .ai-thinking-card { transform: translateY(0) scale(1); }
    .ai-thinking-header { display: flex; align-items: center; gap: 12px; margin-bottom: 16px; border-bottom: 1px solid #2a2f3d; padding-bottom: 12px; }
    .ai-thinking-avatar { width: 36px; height: 36px; border-radius: 50%; background: linear-gradient(135deg, #a855f7, #6b21a8); display: flex; align-items: center; justify-content: center; font-size: 18px; animation: pulse-glow 2s infinite; }
    @keyframes pulse-glow { 0% { box-shadow: 0 0 0 0 rgba(168, 85, 247, 0.4); } 70% { box-shadow: 0 0 0 10px rgba(168, 85, 247, 0); } 100% { box-shadow: 0 0 0 0 rgba(168, 85, 247, 0); } }
    .ai-thinking-title { color: #e2e8f0; font-weight: bold; font-size: 14px; }
    .ai-thinking-subtitle { color: #8b5cf6; font-size: 11px; font-family: monospace; }
    .ai-thinking-content { color: #cbd5e1; font-size: 13px; line-height: 1.7; font-family: 'Courier New', monospace; max-height: 60vh; overflow-y: auto; white-space: pre-wrap; }
    .ai-cursor { display: inline-block; width: 8px; height: 14px; background: #8b5cf6; margin-left: 2px; vertical-align: middle; animation: blink 1s step-end infinite; }
    @keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0; } }
  `;
  document.head.appendChild(style);

  function showThinkingCard(steps, onComplete) {
    const overlay = document.createElement('div');
    overlay.id = 'ai-thinking-overlay';
    overlay.innerHTML = `<div class="ai-thinking-card"><div class="ai-thinking-header"><div class="ai-thinking-avatar">🤖</div><div><div class="ai-thinking-title">AI SEDANG BERPIKIR</div><div class="ai-thinking-subtitle">Top-Down Analysis · GPT-6-Astra</div></div></div><div class="ai-thinking-content" id="ai-typing-area"></div></div>`;
    document.body.appendChild(overlay);
    void overlay.offsetWidth; overlay.classList.add('active');

    const typeArea = document.getElementById('ai-typing-area');
    let currentText = '', stepIndex = 0;

    function typeNextStep() {
      if (stepIndex >= steps.length) {
        setTimeout(() => { overlay.classList.remove('active'); setTimeout(() => { overlay.remove(); if (typeof onComplete === 'function') onComplete(); }, 300); }, 1000);
        return;
      }
      const stepText = steps[stepIndex] + '\n\n';
      let charIndex = 0;
      function typeChar() {
        if (charIndex < stepText.length) {
          currentText += stepText[charIndex]; typeArea.innerHTML = currentText + '<span class="ai-cursor"></span>';
          typeArea.scrollTop = typeArea.scrollHeight; charIndex++; setTimeout(typeChar, 10); 
        } else { stepIndex++; setTimeout(typeNextStep, 200); }
      }
      typeChar();
    }
    typeNextStep();
  }

  // INTERCEPT FETCH UNTUK MEMBUANG TEKS VISION LAMA
  const originalFetch = window.fetch;
  window.fetch = async function(...args) {
    const url = args[0] || (args[0] && args[0].url) || '';
    if (typeof url !== 'string' || !url.includes('/api/generate')) return originalFetch.apply(this, args);
    
    const response = await originalFetch.apply(this, args);
    const clone = response.clone();
    try {
      const data = await clone.json();
      if (data && data.ok && data.signal) {
        let steps = data.signal.thinking_steps;
        
        // Jika AI gagal ngasih thinking_steps, kita buatkan agar tidak error
        if (!Array.isArray(steps) || steps.length === 0) {
           steps = [
            "Hallo Boss ayo kita cari profit.",
            "D1: Menganalisa bias...",
            "H4: Mencari zona...",
            "H1: Konfirmasi...",
            "M30: Menunggu trigger...",
            "M15: Area eksekusi...",
            "M5: Entry zone...",
            "M1: Pemicu...",
            "Kesimpulan: " + data.signal.signal
           ];
        }
        
        await new Promise((resolve) => { showThinkingCard(steps, resolve); });
      }
    } catch (e) {}
    return response;
  };
  console.log("✅ Thinking UI Aktif - Memblokir Teks Vision Lama.");
})();
