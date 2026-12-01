// lib/chart-render.js — render chart 3 panel (HTF/MTF/LTF) ke PNG (data URL) tanpa dependensi.
import zlib from 'zlib';

const FONT = {
  '0': ['111', '101', '101', '101', '111'], '1': ['010', '110', '010', '010', '111'], '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '111', '001', '111'], '4': ['101', '101', '111', '001', '001'], '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'], '7': ['111', '001', '010', '010', '010'], '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'], '.': ['000', '000', '000', '000', '010'], '-': ['000', '000', '111', '000', '000'],
  ':': ['000', '010', '000', '010', '000'], '/': ['001', '001', '010', '100', '100'], ' ': ['000', '000', '000', '000', '000'],
  A: ['010', '101', '111', '101', '101'], B: ['110', '101', '110', '101', '110'], C: ['111', '100', '100', '100', '111'],
  D: ['110', '101', '101', '101', '110'], E: ['111', '100', '110', '100', '111'], F: ['111', '100', '110', '100', '100'],
  G: ['111', '100', '101', '101', '111'], H: ['101', '101', '111', '101', '101'], I: ['111', '010', '010', '010', '111'],
  J: ['001', '001', '001', '101', '111'], K: ['101', '101', '110', '101', '101'], L: ['100', '100', '100', '100', '111'],
  M: ['101', '111', '111', '101', '101'], N: ['101', '111', '111', '101', '101'], O: ['111', '101', '101', '101', '111'],
  P: ['111', '101', '111', '100', '100'], Q: ['111', '101', '101', '111', '001'], R: ['110', '101', '110', '101', '101'],
  S: ['111', '100', '111', '001', '111'], T: ['111', '010', '010', '010', '010'], U: ['101', '101', '101', '101', '111'],
  V: ['101', '101', '101', '101', '010'], W: ['101', '101', '111', '111', '101'], X: ['101', '101', '010', '101', '101'],
  Y: ['101', '101', '010', '010', '010'], Z: ['111', '001', '010', '100', '111'],
};

const C = {
  bg: [11, 16, 24],
  grid: [40, 48, 60],
  text: [226, 232, 240],
  up: [16, 185, 129],
  down: [239, 68, 68],
  demand: [34, 197, 94],
  supply: [248, 113, 113],
  pool: [250, 204, 21],
  live: [96, 165, 250],
};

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
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function encodePNG(w, h, rgb) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    rgb.copy
      ? rgb.copy(raw, y * (w * 3 + 1) + 1, y * w * 3, (y + 1) * w * 3)
      : raw.set(rgb.subarray(y * w * 3, (y + 1) * w * 3), y * (w * 3 + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

export function renderSignalChart({ dec = 2, live = null, panels = [], width = 760, panelH = 290 } = {}) {
  const safeDec = Number.isInteger(dec) ? Math.max(0, Math.min(8, dec)) : 2;
  const safePanels = Array.isArray(panels) && panels.length ? panels : [{ label: 'PANEL 1', rows: [], zones: [], pools: [] }];
  const pw = width;
  const ph = panelH * safePanels.length;
  const buf = new Uint8Array(pw * ph * 3);
  for (let i = 0; i < pw * ph; i++) {
    buf[i * 3] = C.bg[0];
    buf[i * 3 + 1] = C.bg[1];
    buf[i * 3 + 2] = C.bg[2];
  }

  const put = (x, y, c, a = 1) => {
    x |= 0;
    y |= 0;
    if (x < 0 || y < 0 || x >= pw || y >= ph) return;
    const o = (y * pw + x) * 3;
    buf[o] = buf[o] * (1 - a) + c[0] * a;
    buf[o + 1] = buf[o + 1] * (1 - a) + c[1] * a;
    buf[o + 2] = buf[o + 2] * (1 - a) + c[2] * a;
  };
  const rect = (x, y, w, h, c, a = 1) => {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) put(x + i, y + j, c, a);
  };
  const hline = (x0, x1, y, c, a = 1, dash = 0) => {
    for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
      if (!dash || x % (dash * 2) < dash) put(x, y, c, a);
    }
  };
  const vline = (x, y0, y1, c, a = 1) => {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) put(x, y, c, a);
  };
  const text = (x, y, s, c = C.text, sc = 2) => {
    let cx = x;
    for (const ch of String(s).toUpperCase()) {
      const g = FONT[ch] || FONT[' '];
      cx += 1;
      for (let r = 0; r < 5; r++) {
        for (let k = 0; k < 3; k++) {
          if (g[r][k] === '1') rect(cx + k * sc, y + r * sc, sc, sc, c);
        }
      }
      cx += 3 * sc + sc;
    }
  };

  const LAB = 104;
  const plotL = 4;
  const plotR = pw - LAB;
  const fmt = v => (Number.isFinite(Number(v)) ? Number(v).toFixed(safeDec) : '0.00');
  const liveNum = Number(live);
  const hasLive = Number.isFinite(liveNum) && liveNum > 0;

  safePanels.forEach((p, pi) => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const c of p.rows || []) {
      if (!c) continue;
      if (Number.isFinite(c.l) && c.l < lo) lo = c.l;
      if (Number.isFinite(c.h) && c.h > hi) hi = c.h;
    }
    for (const z of p.zones || []) {
      if (!z) continue;
      if (Number.isFinite(z.lo) && z.lo < lo) lo = z.lo;
      if (Number.isFinite(z.hi) && z.hi > hi) hi = z.hi;
    }
    for (const q of p.pools || []) {
      if (!q || !Number.isFinite(q.price)) continue;
      if (q.price < lo) lo = q.price;
      if (q.price > hi) hi = q.price;
    }
    if (hasLive) {
      if (liveNum < lo) lo = liveNum;
      if (liveNum > hi) hi = liveNum;
    }
    if (!Number.isFinite(lo) || !(hi > lo)) {
      lo = hasLive ? liveNum * 0.995 : 0;
      hi = hasLive ? liveNum * 1.005 : 1;
    }
    const padv = (hi - lo) * 0.08;
    lo -= padv;
    hi += padv;

    const top = pi * panelH + 26;
    const bot = (pi + 1) * panelH - 8;
    const H = bot - top;
    const y = v => top + (1 - (v - lo) / (hi - lo)) * H;

    hline(plotL, plotR, top - 2, C.grid, 1);
    text(plotL + 6, pi * panelH + 6, p.label || 'PANEL ' + (pi + 1), C.text, 2);

    for (let g = 0; g <= 4; g++) {
      const v = lo + ((hi - lo) * g) / 4;
      const yy = y(v);
      hline(plotL, plotR, yy, C.grid, 0.55, 4);
      text(plotR + 6, yy - 5, fmt(v), C.text, 2);
    }

    const rows = Array.isArray(p.rows) ? p.rows : [];
    const n = Math.max(1, rows.length);
    const cw = (plotR - plotL) / n;

    for (const z of p.zones || []) {
      if (!z || !Number.isFinite(z.lo) || !Number.isFinite(z.hi)) continue;
      const isDem = z.side === 'demand';
      const col = isDem ? C.demand : C.supply;
      const y1 = y(z.hi);
      const y2 = y(z.lo);
      const yTop = Math.min(y1, y2);
      rect(plotL, yTop, plotR - plotL, Math.max(2, Math.abs(y2 - y1)), col, 0.22);
      hline(plotL, plotR, y1, col, 0.9);
      hline(plotL, plotR, y2, col, 0.9);
      text(plotL + 6, yTop + 2, (isDem ? 'DEM ' : 'SUP ') + fmt(z.lo) + '-' + fmt(z.hi), col, 1);
    }

    rows.forEach((c, i) => {
      if (!c || ![c.o, c.h, c.l, c.c].every(Number.isFinite)) return;
      const x = plotL + i * cw + cw / 2;
      const up = c.c >= c.o;
      const col = up ? C.up : C.down;
      vline(x | 0, y(c.h), y(c.l), col, 1);
      const yo = y(c.o);
      const yc = y(c.c);
      const bw = Math.max(1, Math.floor(cw * 0.62));
      rect(Math.floor(x - bw / 2), Math.min(yo, yc) | 0, bw, Math.max(1, Math.abs(yc - yo) | 0), col, 1);
    });

    for (const q of p.pools || []) {
      if (!q || !Number.isFinite(q.price)) continue;
      const yy = y(q.price);
      hline(plotL, plotR, yy, C.pool, 0.95, 6);
      text(plotL + 6, yy - 7, (q.label || 'LIQ') + ' ' + fmt(q.price), C.pool, 1);
    }

    if (hasLive) {
      const yy = y(liveNum);
      hline(plotL, plotR, yy, C.live, 0.95, 3);
      rect(plotR + 2, yy - 7, LAB - 4, 14, C.live, 0.9);
      text(plotR + 6, yy - 5, fmt(liveNum), [11, 16, 24], 2);
    }
  });

  return 'data:image/png;base64,' + encodePNG(pw, ph, Buffer.from(buf)).toString('base64');
}
