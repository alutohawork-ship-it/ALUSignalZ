// lib/chart-render.js — render chart 3 panel (HTF/MTF/LTF) ke PNG (data URL) tanpa dependensi.
// Skala harga BERSAMA semua panel agar zona & kolam sejajar. Label harga = bitmap font 3x5.
import zlib from 'zlib';

const FONT = {
  '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'], '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'], '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'], '.': ['000', '000', '000', '000', '010'], '-': ['000', '000', '111', '000', '000'],
  H: ['101', '101', '111', '101', '101'], T: ['111', '010', '010', '010', '010'], F: ['111', '100', '110', '100', '100'],
  M: ['101', '111', '111', '101', '101'], L: ['100', '100', '100', '100', '111'], ' ': ['000', '000', '000', '000', '000'],
};
const C = { bg: [11, 16, 24], grid: [40, 48, 60], text: [226, 232, 240], up: [16, 185, 129], down: [239, 68, 68], demand: [34, 197, 94], supply: [248, 113, 113], pool: [250, 204, 21], live: [96, 165, 250] };

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
export function encodePNG(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy ? rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3) : raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function renderSignalChart({ dec = 2, live = null, panels = [], width = 720, panelH = 280 } = {}) {
  const pw = width, ph = panelH * Math.max(1, panels.length) + 0;
  const buf = new Uint8Array(pw * ph * 3);
  for (let i = 0; i < pw * ph; i++) { buf[i * 3] = C.bg[0]; buf[i * 3 + 1] = C.bg[1]; buf[i * 3 + 2] = C.bg[2]; }
  const put = (x, y, c, a = 1) => {
    x |= 0; y |= 0; if (x < 0 || y < 0 || x >= pw || y >= ph) return;
    const o = (y * pw + x) * 3;
    buf[o] = buf[o] * (1 - a) + c[0] * a; buf[o + 1] = buf[o + 1] * (1 - a) + c[1] * a; buf[o + 2] = buf[o + 2] * (1 - a) + c[2] * a;
  };
  const rect = (x, y, w, h, c, a = 1) => { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c, a); };
  const hline = (x0, x1, y, c, a = 1, dash = 0) => { for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) if (!dash || (x % (dash * 2)) < dash) put(x, y, c, a); };
  const vline = (x, y0, y1, c, a = 1) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) put(x, y, c, a); };
  const text = (x, y, s, c = C.text, sc = 2) => {
    let cx = x;
    for (const ch of String(s).toUpperCase()) {
      const g = FONT[ch] || FONT[' ']; cx += 1;
      for (let r = 0; r < 5; r++) for (let k = 0; k < 3; k++) if (g[r][k] === '1') rect(cx + k * sc, y + r * sc, sc, sc, c);
      cx += 3 * sc + sc;
    }
  };
  const textW = (s, sc = 2) => String(s).length * (4 * sc + sc) + 2;

  // skala harga bersama
  let lo = Infinity, hi = -Infinity;
  for (const p of panels) {
    for (const c of p.rows || []) { if (c.l < lo) lo = c.l; if (c.h > hi) hi = c.h; }
    for (const z of p.zones || []) { if (z.lo < lo) lo = z.lo; if (z.hi > hi) hi = z.hi; }
    for (const q of p.pools || []) { if (q.price < lo) lo = q.price; if (q.price > hi) hi = q.price; }
  }
  if (Number.isFinite(live)) { if (live < lo) lo = live; if (live > hi) hi = live; }
  if (!Number.isFinite(lo) || !(hi > lo)) { lo = 0; hi = 1; }
  const padv = (hi - lo) * 0.06; lo -= padv; hi += padv;
  const LAB = 96, plotL = 4, plotR = pw - LAB;
  const fmt = v => v.toFixed(dec);

  panels.forEach((p, pi) => {
    const top = pi * panelH + 26, bot = (pi + 1) * panelH - 6, H = bot - top;
    const y = v => top + (1 - (v - lo) / (hi - lo)) * H;
    // border & label
    hline(plotL, plotR, top - 2, C.grid, 1);
    text(plotL + 4, pi * panelH + 6, p.label || ('PANEL ' + (pi + 1)), C.text, 2);
    // grid + harga
    for (let g = 0; g <= 4; g++) {
      const v = lo + (hi - lo) * g / 4, yy = y(v);
      hline(plotL, plotR, yy, C.grid, 0.5, 4);
      text(plotR + 6, yy - 5, fmt(v), C.text, 2);
    }
    const rows = p.rows || [];
    const n = Math.max(1, rows.length), cw = (plotR - plotL) / n;
    // zona (transparan) di bawah candle
    for (const z of p.zones || []) {
      const col = z.side === 'demand' ? C.demand : C.supply;
      const y1 = y(z.hi), y2 = y(z.lo);
      rect(plotL, Math.min(y1, y2), plotR - plotL, Math.max(1, Math.abs(y2 - y1)), col, 0.22);
      hline(plotL, plotR, y1, col, 0.9); hline(plotL, plotR, y2, col, 0.9);
    }
    // candle
    rows.forEach((c, i) => {
      const x = plotL + i * cw + cw / 2, up = c.c >= c.o, col = up ? C.up : C.down;
      vline(x | 0, y(c.h), y(c.l), col, 1);
      const yo = y(c.o), yc = y(c.c);
      const bw = Math.max(1, Math.floor(cw * 0.6));
      rect(Math.floor(x - bw / 2), Math.min(yo, yc) | 0, bw, Math.max(1, Math.abs(yc - yo) | 0), col, 1);
    });
    // kolam likuiditas (putus-putus kuning)
    for (const q of p.pools || []) hline(plotL, plotR, y(q.price), C.pool, 0.9, 6);
    // harga live
    if (Number.isFinite(live)) { const yy = y(live); hline(plotL, plotR, yy, C.live, 0.9, 3); rect(plotR + 2, yy - 6, LAB - 4, 12, C.live, 0.85); text(plotR + 6, yy - 4, fmt(live), [11, 16, 24], 2); }
  });
  return 'data:image/png;base64,' + encodePNG(pw, ph, Buffer.from(buf)).toString('base64');
}
