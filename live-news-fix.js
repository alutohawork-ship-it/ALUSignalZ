// live-news-fix.js — Blok "Berita Pasar" & Kalender Ekonomi (terintegrasi ke tab News & #newsList)
(function () {
  if (window.__LIVE_NEWS_FIX_V2__) return;
  window.__LIVE_NEWS_FIX_V2__ = true;

  const SOURCES = ['Semua', 'CoinDesk', 'Cointelegraph', 'Decrypt', 'ForexFactory'];
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const safeUrl = u => (/^https?:\/\//.test(String(u || '')) ? String(u) : '#');

  function buildNewsHtml(items, active, expanded) {
    const list = (items || [])
      .filter(x => active === 'Semua' || (x.src || '').toLowerCase() === active.toLowerCase())
      .slice(0, expanded ? 20 : 6);

    const pills = SOURCES.map(s => {
      const isAct = s.toLowerCase() === String(active || '').toLowerCase();
      return `<button type="button" data-src="${esc(s)}" style="padding:5px 12px;border-radius:999px;border:1px solid ${isAct ? '#f59e0b' : '#334155'};background:${isAct ? 'rgba(245,158,11,0.16)' : '#080b10'};color:${isAct ? '#fbbf24' : '#94a3b8'};font-size:11px;font-weight:700;margin-right:6px;white-space:nowrap;cursor:pointer">${esc(s)}</button>`;
    }).join('');

    const cards = list.map(x => `
      <a href="${esc(safeUrl(x.link))}" target="_blank" rel="noopener" style="display:flex;gap:10px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,0.07);text-decoration:none;color:inherit">
        ${x.img
          ? `<img src="${esc(safeUrl(x.img))}" alt="" loading="lazy" style="width:76px;height:56px;object-fit:cover;border-radius:10px;flex:0 0 76px;background:#1e293b">`
          : `<div style="width:76px;height:56px;border-radius:10px;background:#111827;border:1px solid rgba(255,255,255,0.08);flex:0 0 76px;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#fbbf24">${esc((x.src || 'FX').slice(0, 3).toUpperCase())}</div>`
        }
        <div style="min-width:0;flex:1">
          <div style="font-weight:700;font-size:12.5px;line-height:1.35;color:#f1f5f9;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">${esc(x.title)}</div>
          <div style="font-size:10.5px;color:#94a3b8;margin-top:4px;font-family:ui-monospace,monospace">${esc(x.src || 'Market')} • ${esc(x.ago || '')}</div>
        </div>
      </a>`).join('');

    return `<div id="alu-news" style="padding:4px 0">
      <div style="display:flex;overflow-x:auto;padding-bottom:8px;margin-bottom:4px">${pills}</div>
      <div>${cards || '<div style="padding:16px 0;color:#94a3b8;font-size:12px;text-align:center">Belum ada berita untuk filter ini.</div>'}</div>
      <button type="button" id="alu-news-more" style="width:100%;margin-top:10px;padding:8px;border-radius:10px;border:1px solid rgba(255,255,255,0.12);background:#080b10;color:#fbbf24;font-size:11.5px;font-weight:700;cursor:pointer">${expanded ? 'Tutup Sebagian' : 'Lihat Semua (' + ((items || []).length) + ')'}</button>
    </div>`;
  }

  let state = { items: [], active: 'Semua', expanded: false, at: 0, loading: false };

  async function fetchFromApi() {
    const email = (typeof K !== 'undefined' && K && K.email) ? (localStorage.getItem(K.email) || '') : '';
    const payload = { value: email, email: email, mode: 'news', limit: 20 };

    if (typeof window.post === 'function') {
      return await window.post('/api/candles', payload);
    }
    const resp = await fetch('/api/candles', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    return await resp.json();
  }

  async function load(force) {
    if (state.loading) return;
    if (!force && Date.now() - state.at < 180000 && state.items.length) {
      render();
      return;
    }
    state.loading = true;
    try {
      const r = await fetchFromApi();
      if (r && r.ok && r.data && Array.isArray(r.data.items) && r.data.items.length) {
        state.items = r.data.items;
        state.at = Date.now();
      }
    } catch (_) {
      // Biarkan diam jika gagal; render tetap jalan
    } finally {
      state.loading = false;
    }
    render();
  }

  function findTargetHolder() {
    const newsList = document.getElementById('newsList');
    if (newsList) return { el: newsList, mode: 'replaceInner' };

    const existing = document.getElementById('alu-news');
    if (existing && existing.parentNode) return { el: existing, mode: 'replaceSelf' };

    const anchor = [...document.querySelectorAll('button')].find(b => /Analisa Signal/i.test(b.textContent || ''));
    if (anchor && anchor.parentNode) return { el: anchor, mode: 'beforeAnchor' };

    const mainEl = document.querySelector('#mainApp main') || document.querySelector('main');
    if (mainEl) return { el: mainEl, mode: 'append' };

    return null;
  }

  function render() {
    const target = findTargetHolder();
    if (!target) return;

    const html = buildNewsHtml(state.items, state.active, state.expanded);
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    const node = tmp.firstElementChild;
    if (!node) return;

    if (target.mode === 'replaceInner') {
      target.el.innerHTML = '';
      target.el.appendChild(node);
    } else if (target.mode === 'replaceSelf') {
      target.el.replaceWith(node);
    } else if (target.mode === 'beforeAnchor') {
      const wrap = document.createElement('div');
      wrap.appendChild(node);
      target.el.parentNode.insertBefore(wrap, target.el);
    } else if (target.mode === 'append') {
      target.el.appendChild(node);
    }

    node.addEventListener('click', e => {
      const pill = e.target.closest('[data-src]');
      if (pill) {
        state.active = pill.getAttribute('data-src');
        render();
        return;
      }
      if (e.target.id === 'alu-news-more') {
        state.expanded = !state.expanded;
        render();
      }
    });
  }

  // Pantau klik tab "News" pada bottom bar agar langsung load & render
  document.addEventListener('click', e => {
    const btn = e.target.closest('[data-lux-tab="news"]');
    if (btn) {
      setTimeout(() => load(false), 60);
    }
  });

  window.__aluNews = { buildNewsHtml, SOURCES, reload: () => load(true) };

  const start = () => {
    setTimeout(() => {
      load(true);
      setInterval(() => load(false), 60000);
    }, 800);
  };

  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start);
})();
