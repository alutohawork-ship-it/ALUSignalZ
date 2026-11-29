// live-i18n.js — zona waktu & bahasa untuk kalender dan berita. Dimuat sebelum fitur lain.
// Waktu dari server selalu UTC (ms). Tampilan mengikuti zona waktu & bahasa browser, bisa diganti pengguna.
(function () {
  const DICT = {
    id: { high: 'Tinggi', medium: 'Sedang', low: 'Rendah', calTitle: 'Kalender Ekonomi', newsTitle: 'Berita Pasar',
      warn: 'Rilis HIGH impact', careful: 'Hati-hati, risiko entry naik.', noEvents: 'Tidak ada rilis penting minggu ini.',
      noNews: 'Belum ada berita.', seeAll: 'Lihat semua', close: 'Tutup', prev: 'Prev', fcst: 'Fcst',
      released: 'sudah rilis', justNow: 'baru saja', lang: 'Bahasa', tz: 'Zona waktu', auto: 'Otomatis (perangkat)',
      updated: 'update otomatis', allDay: 'Sepanjang hari' },
    en: { high: 'High', medium: 'Medium', low: 'Low', calTitle: 'Economic Calendar', newsTitle: 'Market News',
      warn: 'HIGH impact release', careful: 'Be careful, entry risk is higher.', noEvents: 'No major releases this week.',
      noNews: 'No news yet.', seeAll: 'See all', close: 'Close', prev: 'Prev', fcst: 'Fcst',
      released: 'released', justNow: 'just now', lang: 'Language', tz: 'Time zone', auto: 'Automatic (device)',
      updated: 'auto update', allDay: 'All day' },
  };
  // Judul rilis umum dari feed (berbahasa Inggris) -> bahasa Indonesia. Judul lain tetap aslinya.
  const EVENT_ID = {
    'Non-Farm Employment Change': 'Perubahan Tenaga Kerja Non-Pertanian',
    'Unemployment Rate': 'Tingkat Pengangguran', 'CPI m/m': 'CPI bulanan', 'Core CPI m/m': 'CPI inti bulanan',
    'Federal Funds Rate': 'Suku Bunga The Fed', 'FOMC Statement': 'Pernyataan FOMC',
    'Interest Rate Decision': 'Keputusan Suku Bunga', 'GDP q/q': 'PDB kuartalan', 'PPI m/m': 'PPI bulanan',
    'Retail Sales m/m': 'Penjualan Ritel bulanan', 'ISM Manufacturing PMI': 'PMI Manufaktur ISM',
  };
  const LANGS = ['id', 'en'];
  const TZ_LIST = ['Asia/Jakarta', 'Asia/Singapore', 'Asia/Tokyo', 'Asia/Dubai', 'Europe/London', 'Europe/Berlin', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Australia/Sydney', 'UTC'];
  const CCY_REGION = { USD: 'US', EUR: 'EU', GBP: 'GB', JPY: 'JP', CNY: 'CN', AUD: 'AU', CAD: 'CA', CHF: 'CH', NZD: 'NZ' };

  function lang() {
    const s = localStorage.getItem('alu_lang');
    if (LANGS.includes(s)) return s;
    const n = String((navigator.language || 'en')).slice(0, 2).toLowerCase();
    return LANGS.includes(n) ? n : 'en';
  }
  function tz() {
    const s = localStorage.getItem('alu_tz');
    if (s) return s;
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; }
  }
  function t(key) { return (DICT[lang()] || DICT.en)[key] || DICT.en[key] || key; }
  function fmtTime(ms) {
    if (!ms) return '—';
    return new Intl.DateTimeFormat(lang(), { timeZone: tz(), day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: lang() === 'en' }).format(new Date(ms));
  }
  function tzShort() {
    try {
      const p = new Intl.DateTimeFormat(lang(), { timeZone: tz(), timeZoneName: 'short' }).formatToParts(new Date());
      return (p.find(x => x.type === 'timeZoneName') || {}).value || tz();
    } catch (e) { return tz(); }
  }
  // Waktu relatif lokal: "dalam 30 menit" / "30 minutes ago" (Intl, bukan teks tetap)
  function rel(ms, now) {
    now = now || Date.now();
    const m = Math.round((ms - now) / 60000);
    if (Math.abs(m) < 1) return t('justNow');
    const rtf = new Intl.RelativeTimeFormat(lang(), { numeric: 'auto' });
    if (Math.abs(m) < 60) return rtf.format(m, 'minute');
    const h = Math.round(m / 60);
    if (Math.abs(h) < 24) return rtf.format(h, 'hour');
    return rtf.format(Math.round(h / 24), 'day');
  }
  function eventTitle(title) { return lang() === 'id' && EVENT_ID[title] ? EVENT_ID[title] : title; }
  function impactLabel(imp) {
    const k = String(imp || '').toLowerCase();
    return t(k === 'high' ? 'high' : k === 'medium' ? 'medium' : 'low');
  }
  function countryName(ccy) {
    try { return new Intl.DisplayNames(lang(), { type: 'region' }).of(CCY_REGION[ccy] || ccy) || ccy; } catch (e) { return ccy; }
  }

  window.AluI18n = { t, lang, tz, tzShort, fmtTime, rel, eventTitle, impactLabel, countryName, LANGS, TZ_LIST,
    setLang(l) { if (LANGS.includes(l)) localStorage.setItem('alu_lang', l); },
    setTz(z) { if (z) localStorage.setItem('alu_tz', z); else localStorage.removeItem('alu_tz'); } };
})();
