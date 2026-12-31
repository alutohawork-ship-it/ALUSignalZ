// live-news-fix.js — blok "Berita" (gaya Jelajah > Berita) di Home & Signal. Tanpa edit index.html.
// Data: POST /api/candles { mode:'news' }. Judul & sumber di-escape; link dibuka di tab baru.
(function () {
  const SOURCES = ['Semua', 'FXStreet', 'ForexLive', 'Geopolitik', 'BBC World', 'Investing', 'Biquote']; // v348 // v307: samakan sumber worker getNews
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const I = () => window.AluI18n;
  const T = (k, fb) => (I() ? I().t(k) : fb);
  const timeText = x => (I() && x.t ? I().rel(Number(x.t)) : (x.ago || ''));
  const srcLabel = s => (s === 'Semua' && I() ? (I().lang() === 'id' ? 'Semua' : 'All') : s);
  const safeUrl = u => (/^https?:\/\//.test(String(u || '')) ? String(u) : '#');

  function buildNewsHtml(items, active, expanded, meta) {
    const list = (items || []).filter(x => active === 'Semua' || x.src === active).slice(0, expanded ? 40 : 6);
    const cnt = s => s === 'Semua' ? (items || []).length : (items || []).filter(x => x.src === s).length;
    const pills = SOURCES.map(s => `<button data-src="${esc(s)}" style="padding:6px 14px;border-radius:999px;border:1px solid ${s === active ? '#3b82f6' : '#334155'};background:${s === active ? '#0b2a4a' : 'transparent'};color:${s === active ? '#93c5fd' : '#94a3b8'};font-size:12px;margin-right:8px;white-space:nowrap">${esc(srcLabel(s))} (${cnt(s)})</button>`).join('');
    const cards = list.map(x => `
      <a href="${esc(safeUrl(x.link))}" target="_blank" rel="noopener" style="display:flex;gap:12px;padding:12px 0;border-bottom:1px solid #1e293b;text-decoration:none;color:inherit">
        ${x.img ? `<img src="${esc(safeUrl(x.img))}" alt="" loading="lazy" style="width:88px;height:64px;object-fit:cover;border-radius:10px;flex:0 0 88px">` : `<div style="width:88px;height:64px;border-radius:10px;background:#1e293b;flex:0 0 88px"></div>`}
        <div style="min-width:0"><div style="font-weight:600;font-size:14px;line-height:1.3;color:#f1f5f9;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(x.title)}</div>
        <div style="font-size:12px;color:#94a3b8;margin-top:6px">${esc(x.src)} • ${esc(timeText(x))}</div></div>
      </a>`).join('');
    return `<div id="alu-news" style="margin:14px 0;padding:16px;border-radius:16px;background:#0f172a;border:1px solid #1e293b">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
        <div style="font-weight:700;font-size:16px;color:#f1f5f9">${esc(T('newsTitle', 'Berita Pasar'))}</div>
        <div style="font-size:12px;color:#64748b">${meta && meta.loading ? 'memuat…' : meta && meta.err ? esc(meta.err) : meta && meta.fetchedAt ? 'update ' + esc(new Date(meta.fetchedAt).toLocaleTimeString('id-ID', { timeZone: 'Asia/Jakarta', hour: '2-digit', minute: '2-digit' })) + ' WIB' + (meta.stale ? ' · ⚠ basi' : '') : esc(T('updated', 'update otomatis'))}</div></div>
      <div style="display:flex;overflow-x:auto;margin-bottom:6px">${pills}</div>
      ${cards || `<div style="padding:16px 0;color:#64748b;font-size:13px">${esc(meta && meta.loading ? 'Memuat berita…' : meta && meta.emptyReason ? meta.emptyReason : active !== 'Semua' ? 'Tidak ada berita dari ' + active + ' saat ini, pilih Semua.' : T('noNews', 'Belum ada berita.'))}</div>`}
      <button id="alu-news-more" style="width:100%;margin-top:10px;padding:10px;border-radius:10px;border:1px solid #334155;background:transparent;color:#93c5fd;font-size:13px">${expanded ? esc(T('close', 'Tutup')) : esc(T('seeAll', 'Lihat semua'))}</button>
    </div>`;
  }

  let state = { items: [], active: 'Semua', expanded: false, at: 0, loading: false, err: '', fetchedAt: 0, stale: false, emptyReason: '' };

  // v308: post() membungkus {ok,status,data}; samakan sumber dengan Dashboard
  // Makro (/api/macro schedule.news terbukti terisi) sebagai cadangan bila
  // mode news kosong/gagal, bukan daftar kosong tanpa alasan.
  function unwrap(r) { return (r && r.data && typeof r.data === 'object') ? r.data : r; }
  // v349: /api/macro schedule.news + geopolitics adalah sumber utama feed
  // (segar, tanpa email, failover cadangan). Dulu feed hanya mengandalkan
  // mode news yang gampang kosong saat worker utama 429, dan fallback macro
  // ikut mati karena macro dipin ke utama di api-bridge.
  async function loadFallbackMacro() {
    try {
      const r = await fetch('/api/macro');
      const j = await r.json();
      const rows = j && j.schedule && Array.isArray(j.schedule.news) ? j.schedule.news : [];
      const geo = j && Array.isArray(j.geopolitics) ? j.geopolitics : [];
      const seen = new Set();
      const out = [];
      for (const n of geo) {
        const title = String(n.title || '').trim();
        const k = title.toLowerCase().slice(0, 64);
        if (!title || seen.has(k)) continue;
        seen.add(k);
        out.push({ src: 'Geopolitik', title, link: n.url || n.link || '', img: '', t: Number(n.t) || 0, ago: n.ago || '' });
      }
      for (const n of rows) {
        const title = String(n.title || '').trim();
        const k = title.toLowerCase().slice(0, 64);
        if (!title || seen.has(k)) continue;
        seen.add(k);
        out.push({ src: n.source || n.src || 'Biquote', title, link: n.link || n.url || '', img: n.img || '', t: Number(n.t) || 0, ago: n.ago || '' });
      }
      out.sort((a, b) => (b.t || 0) - (a.t || 0));
      if (out.length) state.fetchedAt = Number(j.updatedAt) || Date.now();
      return out;
    } catch (e) { return []; }
  }
  async function load(force) {
    if (!force && Date.now() - state.at < 300000 && state.items.length) return;
    if (state.loading) return;
    const email = (typeof K !== 'undefined' && localStorage.getItem(K.email)) || '';
    if (!email) { state.err = 'Login dulu untuk memuat berita.'; render(); return; }
    state.loading = true; render();
    let reason = '';
    // v349: macro dulu (terbukti terisi segar di cadangan), mode news pelengkap.
    const fb = await loadFallbackMacro();
    if (fb.length) { state.items = fb; state.at = Date.now(); state.stale = false; state.emptyReason = ''; state.err = ''; }
    try {
      const r = unwrap(await post('/api/candles', { value: email, email: email, mode: 'news', limit: 40 }));
      const items = r && (Array.isArray(r.items) ? r.items : r.data && Array.isArray(r.data.items) ? r.data.items : null);
      if (items && items.length) {
        const seen = new Set(state.items.map(x => String(x.title || '').toLowerCase().slice(0, 64)));
        for (const x of items) {
          const k = String(x.title || '').toLowerCase().slice(0, 64);
          if (k && !seen.has(k)) { seen.add(k); state.items.push(x); }
        }
        state.items.sort((a, b) => (Number(b.t) || 0) - (Number(a.t) || 0));
        state.at = Date.now(); state.emptyReason = ''; state.err = '';
      } else if (!state.items.length) reason = (r && (r.emptyReason || r.error || r.msg)) || 'Feed berita kosong dari server.';
    } catch (e) { if (!state.items.length) reason = 'Gagal terhubung ke server berita.'; }
    if (reason && !state.items.length) { state.err = reason; state.emptyReason = reason; }
    state.loading = false;
    render();
  }


  // Tempat tampil: tab News di frontend. Tidak ada tab -> tidak tampil di Signal.
  function newsHost() {
    const sel = ['#newsList', '#tab-news', '#news', '#page-news', '#view-news', '[data-tab="news"]', '[data-page="news"]', '[data-view="news"]'];
    for (const q of sel) { const el = document.querySelector(q); if (el) return el; }
    return null;
  }
  function render() {
    const host = newsHost();
    if (!host) { if (!window.__aluNewsWarned) { console.warn('[news] tab News tidak ditemukan; blok berita tidak ditampilkan di Signal.'); window.__aluNewsWarned = true; } return; }
    const html = buildNewsHtml(state.items, state.active, state.expanded, state);
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    const node = tmp.firstElementChild;
    const old = document.getElementById('alu-news');
    if (old) old.replaceWith(node); else host.insertBefore(node, host.firstChild);
    // v310: hapus placeholder "Memuat jadwal rilis berita..." bawaan wadah
    // yang menetap di bawah berita/kalender yang sudah terisi.
    host.querySelectorAll('p').forEach(p => { if (/Memuat jadwal rilis berita/.test(p.textContent || '')) p.remove(); });
    // sembunyikan placeholder bawaan frontend ("Wadah Berita Rilis siap ...")
    try {
      const w = document.createTreeWalker(host.parentNode || host, NodeFilter.SHOW_TEXT);
      let n; while ((n = w.nextNode())) {
        if (/Wadah Berita/i.test(n.nodeValue || '') && n.parentElement && !host.contains(n.parentElement)) n.parentElement.style.display = 'none';
      }
    } catch (e) {}
    // hapus sisa blok berita dari tempat lain (mis. Signal)
    document.querySelectorAll('#alu-news').forEach(n => { if (n !== node && !host.contains(n)) n.remove(); });
    node.addEventListener('click', e => {
      const pill = e.target.closest('[data-src]');
      if (pill) { state.active = pill.getAttribute('data-src'); render(); return; }
      if (e.target.id === 'alu-news-more') { state.expanded = !state.expanded; render(); }
    });
  }

  window.__aluNews = { buildNewsHtml, SOURCES, rerender: () => render() };
  window.addEventListener('load', () => { setTimeout(() => { load(true); setInterval(() => load(false), 60000); }, 1500); });
  // v308: buka tab News -> muat ulang bila kosong/basi, jangan tunggu interval
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest ? e.target.closest('button, a') : null;
    if (b && /news\/macro|berita|news/i.test(b.textContent || '')) setTimeout(() => load(!state.items.length), 300);
  });
})();
