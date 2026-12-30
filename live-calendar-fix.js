// live-calendar-fix.js — Kalender Ekonomi: zona waktu & bahasa pengguna (lewat AluI18n), banner rilis High.
(function () {
  const I = () => window.AluI18n;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dot = imp => (String(imp).toLowerCase() === 'high' ? '#ef4444' : String(imp).toLowerCase() === 'medium' ? '#f59e0b' : '#64748b');

  function selects() {
    const i = I();
    const langOpts = i.LANGS.map(l => `<option value="${l}" ${l === i.lang() ? 'selected' : ''}>${l === 'id' ? 'Indonesia' : 'English'}</option>`).join('');
    const tzOpts = [`<option value="" ${!localStorage.getItem('alu_tz') ? 'selected' : ''}>${esc(i.t('auto'))}</option>`]
      .concat(i.TZ_LIST.map(z => `<option value="${z}" ${localStorage.getItem('alu_tz') === z ? 'selected' : ''}>${z}</option>`)).join('');
    const sel = 'font-size:11px;background:#0b1220;color:#cbd5e1;border:1px solid #334155;border-radius:8px;padding:4px 6px;max-width:150px';
    return `<div style="display:flex;gap:6px;flex-wrap:wrap;margin:6px 0 8px">
      <select data-k="lang" style="${sel}" aria-label="${esc(i.t('lang'))}">${langOpts}</select>
      <select data-k="tz" style="${sel}" aria-label="${esc(i.t('tz'))}">${tzOpts}</select></div>`;
  }

  // now: ms; items dari server berisi t (UTC ms). Semua tampilan waktu dibuat di browser.
  function buildCalHtml(items, now, meta) {
    const i = I();
    now = now || Date.now();
    const sorted = (items || []).filter(x => x.t && x.t >= now - 2 * 3600000).sort((a, b) => a.t - b.t);
    const list = sorted.slice(0, 40); // v308: event mendatang lengkap, bukan 12 pertama
    const nextHigh = sorted.find(x => String(x.impact).toLowerCase() === 'high' && x.t > now);
    const soon = (items || []).find(x => String(x.impact).toLowerCase() === 'high' && x.t && x.t - now > 0 && x.t - now <= 60 * 60000);
    const banner = soon ? `<div style="margin:8px 0;padding:10px 12px;border-radius:10px;background:#3b0d0d;border:1px solid #7f1d1d;color:#fecaca;font-size:13px">
        ⚠️ ${esc(i.t('warn'))} ${esc(i.countryName(soon.country))}: ${esc(i.eventTitle(soon.title))} · ${esc(i.rel(soon.t, now))}. ${esc(i.t('careful'))}</div>` : '';
    const rows = list.map(x => {
      const when = x.t ? i.fmtTime(x.t) + ' ' + i.tzShort() : i.t('allDay');
      const cd = x.t ? i.rel(x.t, now) : '';
      return `<div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid #1e293b">
        <div style="width:8px;height:8px;border-radius:50%;background:${dot(x.impact)};flex:0 0 8px"></div>
        <div style="min-width:0;flex:1">
          <div style="font-size:13px;color:#f1f5f9;font-weight:600">${esc(i.countryName(x.country))} · ${esc(i.eventTitle(x.title))}</div>
          <div style="font-size:12px;color:#94a3b8;margin-top:3px">${esc(when)} · ${esc(cd)} · ${esc(String(x.impact || '-').toUpperCase())} · ${esc(i.t('prev'))} ${esc(x.previous || '-')}${x.previousRevised ? ' (revisi ' + esc(x.previousRevised) + ')' : ''} · ${esc(i.t('fcst'))} ${esc(x.forecast || '-')} · Actual ${x.actualAvailable ? esc(x.actual) : 'belum tersedia'}${x.source ? ' · ' + esc(x.source) : ''}</div>
        </div></div>`;
    }).join('');
    return `<div id="alu-cal" style="margin:14px 0;padding:16px;border-radius:16px;background:#0f172a;border:1px solid #1e293b">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
        <div style="font-weight:700;font-size:16px;color:#f1f5f9">${esc(i.t('calTitle'))}</div>
        <div style="font-size:12px;color:#64748b">${esc(i.tzShort())}</div></div>
      ${selects()}
      ${banner}
      ${nextHigh ? `<div style="margin:8px 0;padding:10px 12px;border-radius:10px;background:#2a1207;border:1px solid #7c2d12;color:#fed7aa;font-size:13px">⏰ Rilis HIGH berikutnya: ${esc(i.countryName(nextHigh.country))} · ${esc(i.eventTitle(nextHigh.title))} · ${esc(i.fmtTime(nextHigh.t))} ${esc(i.tzShort())} · ${esc(i.rel(nextHigh.t, now))}</div>` : ''}
      ${meta && meta.stale ? `<div style="font-size:12px;color:#fbbf24;margin:6px 0">⚠ Data kalender basi, menunggu pembaruan server.</div>` : ''}
      <div style="max-height:520px;overflow-y:auto">${rows || `<div style="padding:12px 0;color:#64748b;font-size:13px">${esc(meta && meta.loading ? 'Memuat kalender…' : meta && meta.emptyReason ? meta.emptyReason : i.t('noEvents'))}</div>`}</div>
      ${sorted.length > list.length ? `<div style="font-size:11px;color:#64748b;margin-top:6px">Menampilkan ${list.length} dari ${sorted.length} event mendatang.</div>` : ''}
    </div>`;
  }

  let state = { items: [], at: 0, loading: false, fetchedAt: 0, stale: false, emptyReason: '' };
  // v308: unwrap post() + cadangan /api/macro schedule.upcoming (sumber sama
  // Dashboard Makro yang terbukti 80 event) + batas loading agar tidak macet.
  function unwrap(r) { return (r && r.data && typeof r.data === 'object') ? r.data : r; }
  async function loadFallbackMacro() {
    try {
      const r = await fetch('/api/macro');
      const j = await r.json();
      const rows = j && j.schedule && Array.isArray(j.schedule.upcoming) ? j.schedule.upcoming : [];
      return rows.map(x => ({ ...x, country: x.currency || x.country || '', t: Number(x.t) })).filter(x => x.t);
    } catch (e) { return []; }
  }
  async function load() {
    if (state.loading) return;
    const email = (typeof K !== 'undefined' && localStorage.getItem(K.email)) || '';
    if (!email) { state.emptyReason = 'Login dulu untuk memuat kalender.'; render(); return; }
    state.loading = true; render();
    let reason = '';
    try {
      const r = unwrap(await Promise.race([
        post('/api/candles', { value: email, email: email, mode: 'calendar', impact: 'High,Medium,Low', limit: 100, fromMs: Date.now() - 2 * 3600000 }),
        new Promise(res => setTimeout(() => res(null), 15000)),
      ]));
      const items = r && (Array.isArray(r.items) ? r.items : r.data && Array.isArray(r.data.items) ? r.data.items : null);
      if (items && items.length) { state.items = items.map(x => ({ ...x, t: Number(x.t) })); state.at = Date.now(); state.fetchedAt = r.fetchedAt || Date.now(); state.stale = !!r.stale; state.emptyReason = ''; }
      else reason = (r && (r.emptyReason || r.error || r.msg || r.reason)) || 'Kalender kosong / server kalender tidak menjawab dalam 15 detik.';
    } catch (e) { reason = 'Gagal terhubung ke server kalender.'; }
    if (!state.items.length || reason) {
      const fb = await loadFallbackMacro();
      if (fb.length) { state.items = fb; state.at = Date.now(); state.fetchedAt = Date.now(); state.stale = false; state.emptyReason = ''; reason = ''; }
    }
    if (reason && !state.items.length) state.emptyReason = reason;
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
    if (!window.AluI18n) return;
    const host = newsHost();
    if (!host) return;
    const tmp = document.createElement('div');
    tmp.innerHTML = buildCalHtml(state.items, Date.now(), state);
    const node = tmp.firstElementChild;
    const old = document.getElementById('alu-cal');
    host.querySelectorAll('p').forEach(p => { if (/Memuat jadwal rilis berita/.test(p.textContent || '')) p.remove(); }); // v310
    if (old) old.replaceWith(node);
    else { const news = document.getElementById('alu-news'); if (news && host.contains(news)) news.insertAdjacentElement('afterend', node); else host.insertBefore(node, host.firstChild); }
    document.querySelectorAll('#alu-cal').forEach(n => { if (n !== node && !host.contains(n)) n.remove(); });
    node.addEventListener('change', e => {
      const k = e.target.getAttribute && e.target.getAttribute('data-k');
      if (k === 'lang') I().setLang(e.target.value);
      if (k === 'tz') I().setTz(e.target.value);
      if (k) { if (window.__aluNews && typeof window.__aluNews.rerender === 'function') window.__aluNews.rerender(); render(); }
    });
  }

  window.__aluCal = { buildCalHtml };
  window.addEventListener('load', () => { setTimeout(() => { load(); setInterval(load, 15 * 60000); setInterval(render, 30000); }, 2200); });
  document.addEventListener('click', e => {
    const b = e.target && e.target.closest ? e.target.closest('button, a') : null;
    if (b && /news\/macro|berita|news/i.test(b.textContent || '') && !state.items.length) setTimeout(load, 300);
  });
})();
