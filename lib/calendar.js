// lib/calendar.js — kalender ekonomi (rilis berita). Sumber: feed XML ForexFactory (faireconomy).
// Waktu di feed = zona New York; dikonversi ke UTC lalu ke WIB (UTC+7). Cache 1 jam.
export const CAL_URL = 'https://nfs.faireconomy.media/ff_calendar_thisweek.xml';
const TTL_MS = 60 * 60 * 1000;
let cache = { at: 0, items: [] };

const decode = s => String(s || '').replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/, '$1').trim()
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'");
const tag = (b, n) => { const m = b.match(new RegExp('<' + n + '>([\\s\\S]*?)</' + n + '>', 'i')); return m ? decode(m[1]) : ''; };

// Offset zona New York (menit) pada tanggal tertentu, termasuk DST
export function nyOffsetMin(utcMs) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(utcMs)).reduce((a, p) => (a[p.type] = p.value, a), {});
  const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour % 24, +parts.minute);
  return Math.round((asUtc - utcMs) / 60000);
}

// "MM-DD-YYYY" + "h:mma" (New York) -> epoch ms. Waktu "All Day"/"Tentative" -> null (tidak dijadwalkan).
export function nyToUtc(dateStr, timeStr) {
  const d = String(dateStr).match(/(\d{2})-(\d{2})-(\d{4})/);
  const t = String(timeStr).match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (!d || !t) return null;
  let h = +t[1] % 12; if (/pm/i.test(t[3])) h += 12;
  const guess = Date.UTC(+d[3], +d[1] - 1, +d[2], h, +t[2]);
  return guess - nyOffsetMin(guess) * 60000;
}

export function parseCalendar(xml) {
  const out = [];
  for (const ev of String(xml || '').match(/<event>[\s\S]*?<\/event>/gi) || []) {
    const impact = tag(ev, 'impact');
    const t = nyToUtc(tag(ev, 'date'), tag(ev, 'time'));
    out.push({ title: tag(ev, 'title'), country: tag(ev, 'country'), impact, t, forecast: tag(ev, 'forecast'), previous: tag(ev, 'previous'), timeLabel: tag(ev, 'time') });
  }
  return out;
}

const WIB = 7 * 3600e3;
export const fmtWib = t => { if (!t) return '—'; const d = new Date(t + WIB); return String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0') + ' WIB'; };
export const countdown = (t, now = Date.now()) => {
  const m = Math.round((t - now) / 60000);
  if (m < -60) return 'sudah rilis';
  if (m < 0) return 'rilis ' + (-m) + ' menit lalu';
  if (m < 60) return 'dalam ' + m + ' menit';
  return 'dalam ' + Math.floor(m / 60) + ' jam ' + (m % 60) + ' menit';
};

// Ambil jadwal: hanya High/Medium (opsi), diurutkan waktu. filter currency opsional (USD, EUR, ...)
export async function getCalendar({ impact = 'High,Medium', currency = '', limit = 30 } = {}) {
  if (Date.now() - cache.at > TTL_MS) {
    try {
      const r = await fetch(CAL_URL, { headers: { 'user-agent': 'AluSignalZ/1.0' }, signal: AbortSignal.timeout(6000) });
      if (r.ok) { const items = parseCalendar(await r.text()).filter(x => x.t); cache = { at: Date.now(), items }; }
      else cache.at = Date.now() - TTL_MS + 120000;
    } catch { cache.at = Date.now() - TTL_MS + 120000; }
  }
  const imps = new Set(String(impact).split(',').map(s => s.trim().toLowerCase()).filter(Boolean));
  const cur = String(currency || '').toUpperCase();
  const now = Date.now();
  return cache.items
    .filter(x => (!imps.size || imps.has(String(x.impact).toLowerCase())) && (!cur || x.country === cur))
    .sort((a, b) => a.t - b.t).slice(0, Math.min(limit, 100))
    .map(x => ({ ...x, wib: fmtWib(x.t), cd: countdown(x.t, now), upcoming: x.t > now }));
}
