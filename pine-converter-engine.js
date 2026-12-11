// pine-converter-engine.js — TradingView Pine Script (v4/v5/v6) Parser, Runtime & Settings Schema Engine for Chart-Z
(function () {
  'use strict';

  const TV_COLORS = {
    aqua: '#00bcd4', black: '#000000', blue: '#2962ff', fuchsia: '#e040fb',
    gray: '#787b86', grey: '#787b86', green: '#089981', lime: '#00e676',
    maroon: '#880e4f', navy: '#1a237e', olive: '#808000', orange: '#ff9800',
    purple: '#9c27b0', red: '#f23645', silver: '#b2b5be', teal: '#00897b',
    white: '#ffffff', yellow: '#fdd835',
  };

  function resolveColor(val, transp) {
    if (!val && val !== 0) return null;
    let s = String(val).trim();
    if (s === 'na' || s === 'null' || s === 'none') return null;
    if (s.startsWith('color.')) {
      const k = s.slice(6).toLowerCase();
      if (TV_COLORS[k]) s = TV_COLORS[k];
    } else if (TV_COLORS[s.toLowerCase()]) {
      s = TV_COLORS[s.toLowerCase()];
    }
    if (!s.startsWith('#') && !s.startsWith('rgb')) return '#38bdf8';
    if (transp != null && Number.isFinite(Number(transp)) && s.startsWith('#')) {
      const a = Math.max(0, Math.min(1, 1 - Number(transp) / 100));
      return hexToRgba(s, a);
    }
    return s;
  }

  function hexToRgba(hex, alpha01) {
    let h = String(hex || '#38bdf8').replace('#', '').trim();
    if (h.length === 3) h = h.split('').map(c => c + c).join('');
    if (h.length === 8) {
      const aHex = parseInt(h.slice(6, 8), 16) / 255;
      const r = parseInt(h.slice(0, 2), 16);
      const g = parseInt(h.slice(2, 4), 16);
      const b = parseInt(h.slice(4, 6), 16);
      return `rgba(${r},${g},${b},${(alpha01 != null ? alpha01 : aHex).toFixed(3)})`;
    }
    if (h.length !== 6) return hex;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    return `rgba(${r},${g},${b},${(alpha01 != null ? alpha01 : 1).toFixed(3)})`;
  }

  function toHex6(col) {
    if (!col) return '#38bdf8';
    const s = String(col).trim();
    if (s.startsWith('#')) {
      let h = s.slice(1);
      if (h.length === 3) h = h.split('').map(c => c + c).join('');
      if (h.length >= 6) return '#' + h.slice(0, 6);
    }
    if (s.startsWith('color.')) {
      const k = s.slice(6).toLowerCase();
      if (TV_COLORS[k]) return TV_COLORS[k];
    }
    const m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
    if (m) {
      const hex = [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('');
      return '#' + hex;
    }
    return '#38bdf8';
  }

  function splitTopLevel(str, sep = ',') {
    const out = [];
    let cur = '';
    let paren = 0, brack = 0, brace = 0;
    let inStr = null;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      const prev = i > 0 ? str[i - 1] : '';
      if (inStr) {
        cur += ch;
        if (ch === inStr && prev !== '\\') inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'") { inStr = ch; cur += ch; continue; }
      if (ch === '(') paren++;
      else if (ch === ')') paren--;
      else if (ch === '[') brack++;
      else if (ch === ']') brack--;
      else if (ch === '{') brace++;
      else if (ch === '}') brace--;
      if (ch === sep && paren === 0 && brack === 0 && brace === 0) {
        out.push(cur.trim());
        cur = '';
      } else {
        cur += ch;
      }
    }
    if (cur.trim() !== '') out.push(cur.trim());
    return out;
  }

  function parseNamedArgs(argStr) {
    const parts = splitTopLevel(argStr, ',');
    const pos = [];
    const kw = {};
    for (const p of parts) {
      const eqIdx = findTopLevelAssign(p);
      if (eqIdx > 0) {
        const k = p.slice(0, eqIdx).trim();
        const v = p.slice(eqIdx + 1).trim();
        if (/^[A-Za-z_]\w*$/.test(k)) kw[k] = v;
        else pos.push(p);
      } else {
        pos.push(p);
      }
    }
    return { pos, kw };
  }

  function findTopLevelAssign(str) {
    let paren = 0, brack = 0, inStr = null;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i], prev = i > 0 ? str[i - 1] : '';
      if (inStr) { if (ch === inStr && prev !== '\\') inStr = null; continue; }
      if (ch === '"' || ch === "'") { inStr = ch; continue; }
      if (ch === '(') paren++;
      else if (ch === ')') paren--;
      else if (ch === '[') brack++;
      else if (ch === ']') brack--;
      if (ch === '=' && paren === 0 && brack === 0) {
        const next = str[i + 1] || '';
        if (prev !== '=' && prev !== '!' && prev !== '<' && prev !== '>' && prev !== ':' && next !== '=') {
          return i;
        }
      }
    }
    return -1;
  }

  function stripQuotes(s) {
    if (!s) return '';
    const t = String(s).trim();
    if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
      return t.slice(1, -1);
    }
    return t;
  }

  function stripCommentsAndJoinLines(code) {
    // Remove block comments /* ... */
    let clean = String(code || '').replace(/\/\*[\s\S]*?\*\//g, '');
    const rawLines = clean.split(/\r?\n/);
    const lines = [];
    let buf = '';
    let bufIndent = 0;
    let parenDepth = 0;
    let brackDepth = 0;

    function countDepth(str) {
      let inStr = null;
      for (let i = 0; i < str.length; i++) {
        const ch = str[i], prev = i > 0 ? str[i - 1] : '';
        if (inStr) { if (ch === inStr && prev !== '\\') inStr = null; continue; }
        if (ch === '"' || ch === "'") { inStr = ch; continue; }
        if (ch === '(') parenDepth++;
        else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
        else if (ch === '[') brackDepth++;
        else if (ch === ']') brackDepth = Math.max(0, brackDepth - 1);
      }
    }

    function stripLineComment(line) {
      let inStr = null;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i], prev = i > 0 ? line[i - 1] : '';
        if (inStr) { if (ch === inStr && prev !== '\\') inStr = null; continue; }
        if (ch === '"' || ch === "'") { inStr = ch; continue; }
        if (ch === '/' && line[i + 1] === '/') return line.slice(0, i);
      }
      return line;
    }

    for (const raw of rawLines) {
      const noComment = stripLineComment(raw);
      if (!noComment.trim()) continue;
      const indentMatch = noComment.match(/^(\s*)/);
      const indent = indentMatch ? indentMatch[1].replace(/\t/g, '    ').length : 0;
      const trimmed = noComment.trim();

      if (parenDepth > 0 || brackDepth > 0) {
        buf += ' ' + trimmed;
        countDepth(trimmed);
        if (parenDepth === 0 && brackDepth === 0) {
          lines.push({ indent: bufIndent, text: buf.trim() });
          buf = '';
        }
      } else {
        buf = trimmed;
        bufIndent = indent;
        countDepth(trimmed);
        if (parenDepth === 0 && brackDepth === 0) {
          lines.push({ indent: bufIndent, text: buf.trim() });
          buf = '';
        }
      }
    }
    if (buf.trim()) lines.push({ indent: bufIndent, text: buf.trim() });
    return lines;
  }

  // ---- Parse Pine Script Metadata, Inputs, Style Schema, Statements ----
  function parsePineScript(pineCode) {
    const lines = stripCommentsAndJoinLines(pineCode);
    let title = 'Pine Custom Indicator';
    let shortTitle = '';
    let overlay = true;
    const inputs = [];
    const styles = [];
    const statements = [];

    let plotIdx = 0;
    let hlineIdx = 0;
    let shapeIdx = 0;
    let bgIdx = 0;

    for (let li = 0; li < lines.length; li++) {
      const { indent, text } = lines[li];

      // 1. indicator(...) or study(...)
      const indM = text.match(/^(?:indicator|study)\s*\((.*)\)\s*$/);
      if (indM) {
        const { pos, kw } = parseNamedArgs(indM[1]);
        if (kw.title || pos[0]) title = stripQuotes(kw.title || pos[0]) || title;
        if (kw.shorttitle) shortTitle = stripQuotes(kw.shorttitle);
        if (kw.overlay != null) overlay = kw.overlay.trim() === 'true';
        continue;
      }

      // 2. input.*(...) or legacy input(...)
      const inpAssign = text.match(/^(?:(?:var|varip)\s+)?(?:(?:int|float|bool|string|color)\s+)?([A-Za-z_]\w*)\s*=\s*(input(?:\.(?:int|float|bool|string|color|source|timeframe|session|symbol))?\s*\((.*)\))\s*$/);
      if (inpAssign) {
        const varName = inpAssign[1];
        const callExpr = inpAssign[2];
        const fnM = callExpr.match(/^input(?:\.(\w+))?\s*\((.*)\)$/);
        if (fnM) {
          const subType = (fnM[1] || '').toLowerCase();
          const { pos, kw } = parseNamedArgs(fnM[2]);
          const defRaw = kw.defval != null ? kw.defval : pos[0];
          const lbl = stripQuotes(kw.title || pos[1] || varName);
          const group = stripQuotes(kw.group || 'General');
          const tooltip = stripQuotes(kw.tooltip || '');
          let kind = subType;
          if (!kind) {
            const tKw = (kw.type || '').replace('input.', '').trim();
            if (tKw) kind = tKw;
            else if (defRaw === 'true' || defRaw === 'false') kind = 'bool';
            else if (/^['"]/.test(String(defRaw || ''))) kind = 'string';
            else if (/^(color\.|#)/.test(String(defRaw || ''))) kind = 'color';
            else if (/^(close|open|high|low|hl2|hlc3|ohlc4|volume)$/.test(String(defRaw || ''))) kind = 'source';
            else kind = String(defRaw || '').includes('.') ? 'float' : 'int';
          }
          if (kind === 'integer') kind = 'int';

          let defVal = defRaw;
          if (kind === 'int') defVal = parseInt(defRaw, 10);
          else if (kind === 'float') defVal = parseFloat(defRaw);
          else if (kind === 'bool') defVal = String(defRaw).trim() === 'true';
          else if (kind === 'color') defVal = toHex6(resolveColor(defRaw) || '#38bdf8');
          else defVal = stripQuotes(defRaw || 'close');

          if (kind === 'int' && !Number.isFinite(defVal)) defVal = 14;
          if (kind === 'float' && !Number.isFinite(defVal)) defVal = 2.0;

          let options = null;
          if (kw.options) {
            const optM = kw.options.match(/\[(.*)\]/);
            if (optM) options = splitTopLevel(optM[1], ',').map(stripQuotes);
          }

          inputs.push({
            id: varName,
            title: lbl || varName,
            type: kind,
            defval: defVal,
            minval: kw.minval != null ? Number(kw.minval) : undefined,
            maxval: kw.maxval != null ? Number(kw.maxval) : undefined,
            step: kw.step != null ? Number(kw.step) : (kind === 'float' ? 0.1 : 1),
            options,
            group: group || 'Inputs',
            tooltip,
          });
          statements.push({ indent, type: 'input', varName, kind, defVal });
          continue;
        }
      }

      // 3. Detect plot / hline / plotshape / bgcolor for Style Tab Schema
      const plotM = text.match(/^(?:([A-Za-z_]\w*)\s*=\s*)?plot\s*\((.*)\)\s*$/);
      if (plotM) {
        const id = 'plot_' + (++plotIdx);
        const { pos, kw } = parseNamedArgs(plotM[2]);
        const lbl = stripQuotes(kw.title || pos[1] || `Plot ${plotIdx}`);
        const col = toHex6(resolveColor(kw.color || pos[2]) || '#38bdf8');
        const lw = Number(kw.linewidth || pos[3] || 2) || 2;
        const stRaw = (kw.style || pos[4] || 'plot.style_line').toLowerCase();
        const styleType = stRaw.includes('hist') ? 'histogram' : stRaw.includes('circle') ? 'circles' : stRaw.includes('cross') ? 'cross' : stRaw.includes('area') ? 'area' : stRaw.includes('stepline') ? 'stepline' : 'solid';
        styles.push({
          id, kind: 'plot', title: lbl, visible: true, color: col, width: lw, lineStyle: styleType === 'histogram' ? 'histogram' : 'solid',
        });
        statements.push({ indent, type: 'plot', id, varRef: plotM[1] || null, argsRaw: plotM[2] });
        continue;
      }

      const hlineM = text.match(/^(?:([A-Za-z_]\w*)\s*=\s*)?hline\s*\((.*)\)\s*$/);
      if (hlineM) {
        const id = 'hline_' + (++hlineIdx);
        const { pos, kw } = parseNamedArgs(hlineM[2]);
        const lbl = stripQuotes(kw.title || pos[1] || `HLine ${hlineIdx}`);
        const col = toHex6(resolveColor(kw.color || pos[2]) || '#787b86');
        const lw = Number(kw.linewidth || pos[4] || 1) || 1;
        const stRaw = (kw.linestyle || pos[3] || 'hline.style_dashed').toLowerCase();
        const ls = stRaw.includes('dot') ? 'dotted' : stRaw.includes('solid') ? 'solid' : 'dashed';
        styles.push({ id, kind: 'hline', title: lbl, visible: true, color: col, width: lw, lineStyle: ls });
        statements.push({ indent, type: 'hline', id, varRef: hlineM[1] || null, argsRaw: hlineM[2] });
        continue;
      }

      const shapeM = text.match(/^plotshape\s*\((.*)\)\s*$/);
      if (shapeM) {
        const id = 'shape_' + (++shapeIdx);
        const { pos, kw } = parseNamedArgs(shapeM[1]);
        const lbl = stripQuotes(kw.title || pos[1] || `Shape ${shapeIdx}`);
        const col = toHex6(resolveColor(kw.color || pos[4]) || '#10b981');
        styles.push({ id, kind: 'shape', title: lbl, visible: true, color: col });
        statements.push({ indent, type: 'plotshape', id, argsRaw: shapeM[1] });
        continue;
      }

      const charM = text.match(/^plotchar\s*\((.*)\)\s*$/);
      if (charM) {
        const id = 'shape_' + (++shapeIdx);
        const { pos, kw } = parseNamedArgs(charM[1]);
        const lbl = stripQuotes(kw.title || pos[1] || `Char ${shapeIdx}`);
        const col = toHex6(resolveColor(kw.color || pos[4]) || '#f59e0b');
        styles.push({ id, kind: 'shape', title: lbl, visible: true, color: col });
        statements.push({ indent, type: 'plotchar', id, argsRaw: charM[1] });
        continue;
      }

      const arrowM = text.match(/^plotarrow\s*\((.*)\)\s*$/);
      if (arrowM) {
        const id = 'shape_' + (++shapeIdx);
        const { pos, kw } = parseNamedArgs(arrowM[1]);
        const lbl = stripQuotes(kw.title || pos[1] || `Arrow ${shapeIdx}`);
        styles.push({ id, kind: 'shape', title: lbl, visible: true, color: '#10b981' });
        statements.push({ indent, type: 'plotarrow', id, argsRaw: arrowM[1] });
        continue;
      }

      const bgM = text.match(/^bgcolor\s*\((.*)\)\s*$/);
      if (bgM) {
        const id = 'bg_' + (++bgIdx);
        const { pos, kw } = parseNamedArgs(bgM[1]);
        const lbl = stripQuotes(kw.title || `Background ${bgIdx}`);
        styles.push({ id, kind: 'bgcolor', title: lbl, visible: true, color: toHex6(resolveColor(kw.color || pos[0]) || '#2962ff') });
        statements.push({ indent, type: 'bgcolor', id, argsRaw: bgM[1] });
        continue;
      }

      const barcolM = text.match(/^barcolor\s*\((.*)\)\s*$/);
      if (barcolM) {
        statements.push({ indent, type: 'barcolor', argsRaw: barcolM[1] });
        continue;
      }

      const fillM = text.match(/^fill\s*\((.*)\)\s*$/);
      if (fillM) {
        statements.push({ indent, type: 'fill', argsRaw: fillM[1] });
        continue;
      }

      // 4. General statements: if / else / for / tuple assignment / var assignment / expr
      statements.push({ indent, type: 'stmt', text });
    }

    const visibilitySchema = {
      M1: true, M5: true, M15: true, M30: true, H1: true, H4: true, D1: true,
    };

    return {
      ok: true,
      title,
      shortTitle: shortTitle || title,
      overlay,
      inputs,
      styles,
      visibility: visibilitySchema,
      statements,
    };
  }

  // ---- Build JS Evaluator for Pine Expressions ----
  function transpileExpr(rawExpr) {
    let e = String(rawExpr || '').trim();
    if (!e) return 'null';
    // Protect string literals before replacing operators
    const strings = [];
    e = e.replace(/(["'])(?:\\.|(?!\1).)*\1/g, (m) => {
      const idx = strings.length;
      strings.push(m);
      return `__STR_${idx}__`;
    });

    // Pine keywords -> JS
    e = e.replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\b/g, '!')
      .replace(/\btrue\b/g, 'true')
      .replace(/\bfalse\b/g, 'false')
      .replace(/\bna\b(?=\s*($|[^.(A-Za-z0-9_]))/g, 'null');

    // History reference: ident[idx] or call(...)[idx] -> __hist("ident", idx) or __callHist(...)
    // Convert ident[n] (not inside string) to __getVar("ident", n)
    e = e.replace(/\b([A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?)\s*\[([^\[\]]+)\]/g, (full, ident, idxExpr) => {
      if (ident === '__STR_') return full;
      return `__hist("${ident}", ${idxExpr})`;
    });

    // Restore strings
    e = e.replace(/__STR_(\d+)__/g, (_, i) => strings[Number(i)]);
    return e;
  }

  // ---- Technical Analysis Library (Per-Bar Series Helpers) ----
  function isNa(v) { return v === null || v === undefined || (typeof v === 'number' && !Number.isFinite(v)); }
  function nz(v, rep = 0) { return isNa(v) ? rep : v; }

  function createTaRuntime(bars) {
    const n = bars.length;
    const memo = new Map();

    function getSeriesArr(key, computeFn) {
      if (memo.has(key)) return memo.get(key);
      const arr = computeFn();
      memo.set(key, arr);
      return arr;
    }

    function extractSrc(srcArrOrVal, idx) {
      if (Array.isArray(srcArrOrVal)) return srcArrOrVal[idx];
      return srcArrOrVal;
    }

    function smaArr(src, len) {
      const p = Math.max(1, Math.round(len || 14));
      const out = new Array(n).fill(null);
      let sum = 0, cnt = 0;
      for (let i = 0; i < n; i++) {
        const v = extractSrc(src, i);
        if (!isNa(v)) { sum += v; cnt++; }
        if (i >= p) {
          const old = extractSrc(src, i - p);
          if (!isNa(old)) { sum -= old; cnt--; }
        }
        if (i >= p - 1 && cnt === p) out[i] = sum / p;
      }
      return out;
    }

    function emaArr(src, len) {
      const p = Math.max(1, Math.round(len || 14));
      const k = 2 / (p + 1);
      const out = new Array(n).fill(null);
      let prev = null;
      let sum = 0, cnt = 0;
      for (let i = 0; i < n; i++) {
        const v = extractSrc(src, i);
        if (isNa(v)) continue;
        if (prev === null) {
          sum += v; cnt++;
          if (cnt === p) { prev = sum / p; out[i] = prev; }
        } else {
          prev = v * k + prev * (1 - k);
          out[i] = prev;
        }
      }
      return out;
    }

    function rmaArr(src, len) {
      const p = Math.max(1, Math.round(len || 14));
      const alpha = 1 / p;
      const out = new Array(n).fill(null);
      let prev = null;
      let sum = 0, cnt = 0;
      for (let i = 0; i < n; i++) {
        const v = extractSrc(src, i);
        if (isNa(v)) continue;
        if (prev === null) {
          sum += v; cnt++;
          if (cnt === p) { prev = sum / p; out[i] = prev; }
        } else {
          prev = alpha * v + (1 - alpha) * prev;
          out[i] = prev;
        }
      }
      return out;
    }

    function wmaArr(src, len) {
      const p = Math.max(1, Math.round(len || 14));
      const out = new Array(n).fill(null);
      const denom = (p * (p + 1)) / 2;
      for (let i = p - 1; i < n; i++) {
        let num = 0, ok = true;
        for (let j = 0; j < p; j++) {
          const v = extractSrc(src, i - j);
          if (isNa(v)) { ok = false; break; }
          num += v * (p - j);
        }
        if (ok) out[i] = num / denom;
      }
      return out;
    }

    function hmaArr(src, len) {
      const p = Math.max(2, Math.round(len || 14));
      const half = Math.max(1, Math.round(p / 2));
      const sq = Math.max(1, Math.round(Math.sqrt(p)));
      const w1 = wmaArr(src, half);
      const w2 = wmaArr(src, p);
      const diff = w1.map((v, i) => (v != null && w2[i] != null) ? 2 * v - w2[i] : null);
      return wmaArr(diff, sq);
    }

    function vwmaArr(src, len) {
      const p = Math.max(1, Math.round(len || 14));
      const out = new Array(n).fill(null);
      for (let i = p - 1; i < n; i++) {
        let pv = 0, vs = 0, ok = true;
        for (let j = 0; j < p; j++) {
          const v = extractSrc(src, i - j);
          const vol = bars[i - j].v || 1;
          if (isNa(v)) { ok = false; break; }
          pv += v * vol; vs += vol;
        }
        if (ok && vs > 0) out[i] = pv / vs;
      }
      return out;
    }

    function rsiArr(src, len) {
      const p = Math.max(1, Math.round(len || 14));
      const gains = new Array(n).fill(null);
      const losses = new Array(n).fill(null);
      for (let i = 1; i < n; i++) {
        const c = extractSrc(src, i);
        const pc = extractSrc(src, i - 1);
        if (isNa(c) || isNa(pc)) continue;
        const d = c - pc;
        gains[i] = d > 0 ? d : 0;
        losses[i] = d < 0 ? -d : 0;
      }
      const ag = rmaArr(gains, p);
      const al = rmaArr(losses, p);
      return ag.map((g, i) => {
        const l = al[i];
        if (g == null || l == null) return null;
        if (l === 0) return 100;
        const rs = g / l;
        return 100 - 100 / (1 + rs);
      });
    }

    function trArr() {
      return bars.map((b, i) => i === 0 ? (b.h - b.l) : Math.max(b.h - b.l, Math.abs(b.h - bars[i - 1].c), Math.abs(b.l - bars[i - 1].c)));
    }

    function atrArr(len) {
      return rmaArr(trArr(), len || 14);
    }

    function stdevArr(src, len) {
      const p = Math.max(1, Math.round(len || 20));
      const mean = smaArr(src, p);
      const out = new Array(n).fill(null);
      for (let i = p - 1; i < n; i++) {
        if (mean[i] == null) continue;
        let sq = 0;
        for (let j = 0; j < p; j++) {
          const d = extractSrc(src, i - j) - mean[i];
          sq += d * d;
        }
        out[i] = Math.sqrt(sq / p);
      }
      return out;
    }

    function highestArr(src, len) {
      const p = Math.max(1, Math.round(len || 14));
      const out = new Array(n).fill(null);
      for (let i = 0; i < n; i++) {
        let mx = -Infinity;
        for (let j = Math.max(0, i - p + 1); j <= i; j++) {
          const v = extractSrc(src, j);
          if (!isNa(v) && v > mx) mx = v;
        }
        if (mx > -Infinity) out[i] = mx;
      }
      return out;
    }

    function lowestArr(src, len) {
      const p = Math.max(1, Math.round(len || 14));
      const out = new Array(n).fill(null);
      for (let i = 0; i < n; i++) {
        let mn = Infinity;
        for (let j = Math.max(0, i - p + 1); j <= i; j++) {
          const v = extractSrc(src, j);
          if (!isNa(v) && v < mn) mn = v;
        }
        if (mn < Infinity) out[i] = mn;
      }
      return out;
    }

    function supertrendArr(factor, atrPeriod) {
      const f = Number(factor) || 3;
      const atr = atrArr(atrPeriod || 10);
      const st = new Array(n).fill(null);
      const dir = new Array(n).fill(1);
      let upBand = null, dnBand = null, prevDir = 1;
      for (let i = 0; i < n; i++) {
        const a = atr[i];
        if (a == null) continue;
        const hl2 = (bars[i].h + bars[i].l) / 2;
        let ub = hl2 + f * a;
        let lb = hl2 - f * a;
        if (upBand !== null && bars[i - 1].c <= upBand) ub = Math.min(ub, upBand);
        if (dnBand !== null && bars[i - 1].c >= dnBand) lb = Math.max(lb, dnBand);
        let d = prevDir;
        if (prevDir === 1 && bars[i].c > ub) d = -1;
        else if (prevDir === -1 && bars[i].c < lb) d = 1;
        upBand = ub; dnBand = lb; prevDir = d;
        dir[i] = d;
        st[i] = d === -1 ? lb : ub;
      }
      return [st, dir];
    }

    function pivotHighArr(src, left, right) {
      const L = Math.max(1, Math.round(left || 5));
      const R = Math.max(1, Math.round(right || L));
      const out = new Array(n).fill(null);
      for (let i = L + R; i < n; i++) {
        const pIdx = i - R;
        const pv = extractSrc(src, pIdx);
        if (isNa(pv)) continue;
        let ok = true;
        for (let k = pIdx - L; k <= pIdx + R; k++) {
          if (k === pIdx) continue;
          const v = extractSrc(src, k);
          if (!isNa(v) && v >= pv) { ok = false; break; }
        }
        if (ok) out[i] = pv;
      }
      return out;
    }

    function pivotLowArr(src, left, right) {
      const L = Math.max(1, Math.round(left || 5));
      const R = Math.max(1, Math.round(right || L));
      const out = new Array(n).fill(null);
      for (let i = L + R; i < n; i++) {
        const pIdx = i - R;
        const pv = extractSrc(src, pIdx);
        if (isNa(pv)) continue;
        let ok = true;
        for (let k = pIdx - L; k <= pIdx + R; k++) {
          if (k === pIdx) continue;
          const v = extractSrc(src, k);
          if (!isNa(v) && v <= pv) { ok = false; break; }
        }
        if (ok) out[i] = pv;
      }
      return out;
    }

    function vwapArr() {
      const out = new Array(n).fill(null);
      let pv = 0, vs = 0, lastDay = null;
      for (let i = 0; i < n; i++) {
        const day = new Date(bars[i].t || 0).toISOString().slice(0, 10);
        if (day !== lastDay) { pv = 0; vs = 0; lastDay = day; }
        const tp = (bars[i].h + bars[i].l + bars[i].c) / 3;
        const vol = bars[i].v || 1;
        pv += tp * vol; vs += vol;
        out[i] = vs > 0 ? pv / vs : tp;
      }
      return out;
    }

    return {
      getSeriesArr,
      smaArr, emaArr, rmaArr, wmaArr, hmaArr, vwmaArr,
      rsiArr, trArr, atrArr, stdevArr, highestArr, lowestArr,
      supertrendArr, pivotHighArr, pivotLowArr, vwapArr,
    };
  }

  // ---- Execute Compiled Pine Script on Bars ----
  function executePine(parsed, bars, userCfg) {
    const n = bars.length;
    if (!n) return { plots: [], hlines: [], shapes: [], bgs: [], boxes: [], lines: [], labels: [], barColors: [], fills: [], pane: parsed.overlay ? 'overlay' : 'sub' };

    const taRT = createTaRuntime(bars);
    const closes = bars.map(b => b.c);
    const opens = bars.map(b => b.o);
    const highs = bars.map(b => b.h);
    const lows = bars.map(b => b.l);
    const vols = bars.map(b => b.v || 0);
    const hl2s = bars.map(b => (b.h + b.l) / 2);
    const hlc3s = bars.map(b => (b.h + b.l + b.c) / 3);
    const ohlc4s = bars.map(b => (b.o + b.h + b.l + b.c) / 4);
    const hlcc4s = bars.map(b => (b.h + b.l + b.c + b.c) / 4);

    // Variable history store: varName -> Array(n)
    const varStore = {
      open: opens, high: highs, low: lows, close: closes, volume: vols,
      hl2: hl2s, hlc3: hlc3s, ohlc4: ohlc4s, hlcc4: hlcc4s,
    };
    const varPersist = {}; // for `var` keyword

    const cfgInputs = (userCfg && userCfg.inputs) || {};
    const cfgStyles = (userCfg && userCfg.styles) || {};

    // Initialize input variables
    for (const inp of parsed.inputs) {
      let val = cfgInputs[inp.id] !== undefined ? cfgInputs[inp.id] : inp.defval;
      if (inp.type === 'source') {
        const srcKey = String(val || 'close').toLowerCase();
        varStore[inp.id] = varStore[srcKey] || closes;
      } else if (inp.type === 'color') {
        varStore[inp.id] = new Array(n).fill(val);
      } else {
        varStore[inp.id] = new Array(n).fill(val);
      }
    }

    // Output collectors
    const plotsMap = {};
    const hlines = [];
    const shapes = [];
    const bgs = new Array(n).fill(null);
    const barColors = new Array(n).fill(null);
    const boxes = [];
    const lines = [];
    const labels = [];
    const fills = [];
    const plotVarRefs = {}; // varRef -> plotId

    let curBar = 0;

    function getVar(name, offset = 0) {
      const idx = curBar - Math.max(0, Math.round(offset || 0));
      if (idx < 0 || idx >= n) return null;
      if (name === 'bar_index') return idx;
      if (name === 'time') return bars[idx].t || 0;
      const arr = varStore[name];
      if (arr) return arr[idx];
      return null;
    }

    function setVar(name, val) {
      if (!varStore[name]) varStore[name] = new Array(n).fill(null);
      varStore[name][curBar] = val;
    }

    function resolveSeriesArg(exprText) {
      const t = String(exprText || '').trim();
      if (varStore[t]) return varStore[t];
      // Evaluate for all bars if it's a simple source expression
      return closes;
    }

    // Series-aware TA call evaluator using callSite key
    function evalTaCall(callSite, fnName, argExprs) {
      const fn = fnName.replace(/^ta\./, '');
      const key = callSite + ':' + fn;

      const getSrc = (argIdx = 0) => {
        const raw = (argExprs[argIdx] || 'close').trim();
        if (varStore[raw]) return varStore[raw];
        // fallback: evaluate per bar
        return bars.map((_, bi) => {
          const saved = curBar; curBar = bi;
          const v = evalExpr(raw);
          curBar = saved;
          return v;
        });
      };

      const getNum = (argIdx, def) => {
        if (argExprs[argIdx] === undefined) return def;
        const v = evalExpr(argExprs[argIdx]);
        return Number.isFinite(Number(v)) ? Number(v) : def;
      };

      if (fn === 'sma') return taRT.getSeriesArr(key, () => taRT.smaArr(getSrc(0), getNum(1, 14)))[curBar];
      if (fn === 'ema') return taRT.getSeriesArr(key, () => taRT.emaArr(getSrc(0), getNum(1, 14)))[curBar];
      if (fn === 'rma') return taRT.getSeriesArr(key, () => taRT.rmaArr(getSrc(0), getNum(1, 14)))[curBar];
      if (fn === 'wma') return taRT.getSeriesArr(key, () => taRT.wmaArr(getSrc(0), getNum(1, 14)))[curBar];
      if (fn === 'hma') return taRT.getSeriesArr(key, () => taRT.hmaArr(getSrc(0), getNum(1, 14)))[curBar];
      if (fn === 'vwma') return taRT.getSeriesArr(key, () => taRT.vwmaArr(getSrc(0), getNum(1, 14)))[curBar];
      if (fn === 'rsi') return taRT.getSeriesArr(key, () => taRT.rsiArr(getSrc(0), getNum(1, 14)))[curBar];
      if (fn === 'atr') return taRT.getSeriesArr(key, () => taRT.atrArr(getNum(0, 14)))[curBar];
      if (fn === 'tr') return taRT.getSeriesArr(key, () => taRT.trArr())[curBar];
      if (fn === 'stdev') return taRT.getSeriesArr(key, () => taRT.stdevArr(getSrc(0), getNum(1, 20)))[curBar];
      if (fn === 'highest') return taRT.getSeriesArr(key, () => taRT.highestArr(argExprs.length > 1 ? getSrc(0) : highs, getNum(argExprs.length > 1 ? 1 : 0, 14)))[curBar];
      if (fn === 'lowest') return taRT.getSeriesArr(key, () => taRT.lowestArr(argExprs.length > 1 ? getSrc(0) : lows, getNum(argExprs.length > 1 ? 1 : 0, 14)))[curBar];
      if (fn === 'pivothigh') return taRT.getSeriesArr(key, () => taRT.pivotHighArr(argExprs.length >= 3 ? getSrc(0) : highs, getNum(argExprs.length >= 3 ? 1 : 0, 5), getNum(argExprs.length >= 3 ? 2 : 1, 5)))[curBar];
      if (fn === 'pivotlow') return taRT.getSeriesArr(key, () => taRT.pivotLowArr(argExprs.length >= 3 ? getSrc(0) : lows, getNum(argExprs.length >= 3 ? 1 : 0, 5), getNum(argExprs.length >= 3 ? 2 : 1, 5)))[curBar];
      if (fn === 'vwap') return taRT.getSeriesArr(key, () => taRT.vwapArr())[curBar];

      if (fn === 'supertrend') {
        const pair = taRT.getSeriesArr(key, () => taRT.supertrendArr(getNum(0, 3), getNum(1, 10)));
        return [pair[0][curBar], pair[1][curBar]];
      }
      if (fn === 'bb') {
        const res = taRT.getSeriesArr(key, () => {
          const src = getSrc(0), len = getNum(1, 20), mult = getNum(2, 2);
          const mid = taRT.smaArr(src, len);
          const sd = taRT.stdevArr(src, len);
          const up = mid.map((m, i) => (m != null && sd[i] != null) ? m + mult * sd[i] : null);
          const lo = mid.map((m, i) => (m != null && sd[i] != null) ? m - mult * sd[i] : null);
          return [mid, up, lo];
        });
        return [res[0][curBar], res[1][curBar], res[2][curBar]];
      }
      if (fn === 'macd') {
        const res = taRT.getSeriesArr(key, () => {
          const src = getSrc(0), fast = getNum(1, 12), slow = getNum(2, 26), sig = getNum(3, 9);
          const ef = taRT.emaArr(src, fast);
          const es = taRT.emaArr(src, slow);
          const ml = ef.map((v, i) => (v != null && es[i] != null) ? v - es[i] : null);
          const sl = taRT.emaArr(ml, sig);
          const hist = ml.map((v, i) => (v != null && sl[i] != null) ? v - sl[i] : null);
          return [ml, sl, hist];
        });
        return [res[0][curBar], res[1][curBar], res[2][curBar]];
      }
      if (fn === 'stoch') {
        const res = taRT.getSeriesArr(key, () => {
          const src = getSrc(0), hi = getSrc(1), lo = getSrc(2), len = getNum(3, 14);
          const hh = taRT.highestArr(hi, len);
          const ll = taRT.lowestArr(lo, len);
          return src.map((c, i) => (c != null && hh[i] != null && ll[i] != null && hh[i] !== ll[i]) ? ((c - ll[i]) / (hh[i] - ll[i])) * 100 : null);
        });
        return res[curBar];
      }
      if (fn === 'kc') {
        const res = taRT.getSeriesArr(key, () => {
          const src = getSrc(0), len = getNum(1, 20), mult = getNum(2, 1.5);
          const mid = taRT.emaArr(src, len);
          const atr = taRT.atrArr(len);
          const up = mid.map((m, i) => (m != null && atr[i] != null) ? m + mult * atr[i] : null);
          const lo = mid.map((m, i) => (m != null && atr[i] != null) ? m - mult * atr[i] : null);
          return [mid, up, lo];
        });
        return [res[0][curBar], res[1][curBar], res[2][curBar]];
      }
      if (fn === 'crossover') {
        if (curBar < 1) return false;
        const a0 = evalExpr(argExprs[0]);
        const b0 = evalExpr(argExprs[1]);
        curBar--;
        const a1 = evalExpr(argExprs[0]);
        const b1 = evalExpr(argExprs[1]);
        curBar++;
        return !isNa(a0) && !isNa(b0) && !isNa(a1) && !isNa(b1) && a1 <= b1 && a0 > b0;
      }
      if (fn === 'crossunder') {
        if (curBar < 1) return false;
        const a0 = evalExpr(argExprs[0]);
        const b0 = evalExpr(argExprs[1]);
        curBar--;
        const a1 = evalExpr(argExprs[0]);
        const b1 = evalExpr(argExprs[1]);
        curBar++;
        return !isNa(a0) && !isNa(b0) && !isNa(a1) && !isNa(b1) && a1 >= b1 && a0 < b0;
      }
      if (fn === 'cross') {
        return evalTaCall(callSite, 'crossover', argExprs) || evalTaCall(callSite, 'crossunder', argExprs);
      }
      if (fn === 'change') {
        const len = getNum(1, 1);
        if (curBar < len) return null;
        const v0 = evalExpr(argExprs[0]);
        curBar -= len;
        const v1 = evalExpr(argExprs[0]);
        curBar += len;
        return (!isNa(v0) && !isNa(v1)) ? v0 - v1 : null;
      }
      if (fn === 'mom') return evalTaCall(callSite, 'change', argExprs);
      if (fn === 'rising') {
        const len = getNum(1, 1);
        if (curBar < len) return false;
        for (let k = 0; k < len; k++) {
          curBar -= k; const v0 = evalExpr(argExprs[0]); curBar += k;
          curBar -= (k + 1); const v1 = evalExpr(argExprs[0]); curBar += (k + 1);
          if (isNa(v0) || isNa(v1) || v0 <= v1) return false;
        }
        return true;
      }
      if (fn === 'falling') {
        const len = getNum(1, 1);
        if (curBar < len) return false;
        for (let k = 0; k < len; k++) {
          curBar -= k; const v0 = evalExpr(argExprs[0]); curBar += k;
          curBar -= (k + 1); const v1 = evalExpr(argExprs[0]); curBar += (k + 1);
          if (isNa(v0) || isNa(v1) || v0 >= v1) return false;
        }
        return true;
      }
      return null;
    }

    // Expression evaluator with __hist, ta.*, math.*, color.*, nz, na, iff
    const evalCache = new Map();
    function evalExpr(raw) {
      const s = String(raw || '').trim();
      if (!s) return null;
      if (s === 'na') return null;
      if (s === 'true') return true;
      if (s === 'false') return false;
      if (/^-?\d+(\.\d+)?$/.test(s)) return Number(s);
      if (/^(["']).*\1$/.test(s)) return s.slice(1, -1);
      if (/^#[0-9a-fA-F]{3,8}$/.test(s)) return s;
      if (/^color\.\w+$/.test(s)) return resolveColor(s);
      if (varStore[s] || s === 'bar_index' || s === 'time') return getVar(s, 0);

      // Direct function call rewrite for JS sandbox
      let fn = evalCache.get(s);
      if (!fn) {
        const js = rewritePineToJs(s);
        try {
          fn = new Function('ctx', `with (ctx) { return (${js}); }`);
        } catch (err) {
          fn = () => null;
        }
        evalCache.set(s, fn);
      }

      const ctx = {
        open: getVar('open'), high: getVar('high'), low: getVar('low'), close: getVar('close'),
        volume: getVar('volume'), hl2: getVar('hl2'), hlc3: getVar('hlc3'), ohlc4: getVar('ohlc4'), hlcc4: getVar('hlcc4'),
        bar_index: curBar, time: bars[curBar].t || 0,
        nz, na: isNa, iff: (c, a, b) => (c ? a : b),
        __hist: (name, off) => getVar(name, off),
        __call: (site, name, ...rawArgs) => evalTaCall(site, name, rawArgs),
        math: {
          abs: Math.abs, max: Math.max, min: Math.min, round: Math.round,
          floor: Math.floor, ceil: Math.ceil, sqrt: Math.sqrt, pow: Math.pow,
          log: Math.log, exp: Math.exp, sign: Math.sign,
          avg: (...a) => a.reduce((x, y) => x + Number(y || 0), 0) / (a.length || 1),
          sum: (...a) => a.reduce((x, y) => x + Number(y || 0), 0),
        },
        color: new Proxy(TV_COLORS, {
          get(target, prop) {
            if (prop === 'new') return (c, t) => resolveColor(c, t);
            if (prop === 'rgb') return (r, g, b, t = 0) => `rgba(${r},${g},${b},${(1 - Number(t) / 100).toFixed(3)})`;
            return target[String(prop).toLowerCase()] || '#38bdf8';
          }
        }),
        plot: { style_line: 'solid', style_stepline: 'stepline', style_histogram: 'histogram', style_circles: 'circles', style_cross: 'cross', style_area: 'area' },
        hline: { style_solid: 'solid', style_dashed: 'dashed', style_dotted: 'dotted' },
        shape: { triangleup: 'triangleup', triangledown: 'triangledown', arrowup: 'arrowup', arrowdown: 'arrowdown', circle: 'circle', cross: 'cross', labelup: 'labelup', labeldown: 'labeldown', flag: 'flag' },
        location: { abovebar: 'abovebar', belowbar: 'belowbar', top: 'top', bottom: 'bottom', absolute: 'absolute' },
        size: { tiny: 'tiny', small: 'small', normal: 'normal', large: 'large', auto: 'small' },
        line: { style_solid: 'solid', style_dashed: 'dashed', style_dotted: 'dotted' },
        xloc: { bar_index: 'bar_index', bar_time: 'bar_time' },
      };
      // Expose all current bar variables into ctx
      for (const k of Object.keys(varStore)) {
        if (!(k in ctx)) ctx[k] = varStore[k][curBar];
      }
      try {
        return fn(ctx);
      } catch (e) {
        return null;
      }
    }

    function rewritePineToJs(expr) {
      let e = transpileExpr(expr);
      // Rewrite ta.xxx(...) and standalone sma/ema/rsi/crossover/crossunder/atr/highest/lowest/pivothigh/pivotlow/supertrend/bb/macd/stoch/kc/vwap/rma/wma/hma/vwma/stdev/change/mom/rising/falling
      const TA_FNS = 'sma|ema|rma|wma|hma|vwma|rsi|atr|tr|stdev|highest|lowest|pivothigh|pivotlow|supertrend|bb|macd|stoch|kc|vwap|crossover|crossunder|cross|change|mom|rising|falling';
      const re = new RegExp(`\\b(?:ta\\.)?(${TA_FNS})\\s*\\(`, 'g');
      let out = '';
      let lastIdx = 0;
      let m;
      while ((m = re.exec(e)) !== null) {
        out += e.slice(lastIdx, m.index);
        const fnName = m[1];
        const openIdx = m.index + m[0].length - 1;
        let depth = 1, i = openIdx + 1, inStr = null;
        while (i < e.length && depth > 0) {
          const ch = e[i], prev = e[i - 1];
          if (inStr) { if (ch === inStr && prev !== '\\') inStr = null; }
          else if (ch === '"' || ch === "'") inStr = ch;
          else if (ch === '(') depth++;
          else if (ch === ')') depth--;
          i++;
        }
        const inner = e.slice(openIdx + 1, i - 1);
        const args = splitTopLevel(inner, ',').map(a => JSON.stringify(a));
        const site = `${fnName}@${m.index}`;
        out += `__call(${JSON.stringify(site)}, ${JSON.stringify(fnName)}, ${args.join(', ')})`;
        lastIdx = i;
        re.lastIndex = i;
      }
      out += e.slice(lastIdx);
      return out;
    }

    // Object tracking for box.new, line.new, label.new
    const objStore = {};

    // Execute statements bar by bar
    for (curBar = 0; curBar < n; curBar++) {
      let skipIndent = null;
      let lastIfTaken = false;

      for (let si = 0; si < parsed.statements.length; si++) {
        const st = parsed.statements[si];
        if (skipIndent !== null) {
          if (st.indent > skipIndent) continue;
          skipIndent = null;
        }
        if (st.type === 'input') continue;

        if (st.type === 'plot') {
          const { pos, kw } = parseNamedArgs(st.argsRaw);
          const sc = cfgStyles[st.id] || {};
          const vis = sc.visible !== false;
          if (!plotsMap[st.id]) {
            const defStyle = parsed.styles.find(x => x.id === st.id) || {};
            plotsMap[st.id] = {
              id: st.id,
              title: defStyle.title || 'Plot',
              color: sc.color || defStyle.color || '#38bdf8',
              width: sc.width || defStyle.width || 2,
              lineStyle: sc.lineStyle || defStyle.lineStyle || 'solid',
              visible: vis,
              data: new Array(n).fill(null),
            };
          }
          if (st.varRef) plotVarRefs[st.varRef] = st.id;
          const val = evalExpr(kw.series || pos[0]);
          plotsMap[st.id].data[curBar] = (val != null && Number.isFinite(Number(val))) ? Number(val) : null;
          if (kw.color || pos[2]) {
            const dynCol = evalExpr(kw.color || pos[2]);
            if (dynCol && !sc.color) {
              // Keep per-bar color if dynamic
              if (!plotsMap[st.id].barColors) plotsMap[st.id].barColors = new Array(n).fill(null);
              plotsMap[st.id].barColors[curBar] = resolveColor(dynCol);
            }
          }
          continue;
        }

        if (st.type === 'hline') {
          if (curBar === 0) {
            const { pos, kw } = parseNamedArgs(st.argsRaw);
            const sc = cfgStyles[st.id] || {};
            const defStyle = parsed.styles.find(x => x.id === st.id) || {};
            const price = Number(evalExpr(kw.price || pos[0]));
            if (Number.isFinite(price)) {
              const hl = {
                id: st.id,
                price,
                title: defStyle.title || 'HLine',
                color: sc.color || defStyle.color || '#787b86',
                width: sc.width || defStyle.width || 1,
                lineStyle: sc.lineStyle || defStyle.lineStyle || 'dashed',
                visible: sc.visible !== false,
              };
              hlines.push(hl);
              if (st.varRef) plotVarRefs[st.varRef] = hl;
            }
          }
          continue;
        }

        if (st.type === 'plotshape' || st.type === 'plotchar' || st.type === 'plotarrow') {
          const sc = cfgStyles[st.id] || {};
          if (sc.visible === false) continue;
          const { pos, kw } = parseNamedArgs(st.argsRaw);
          const cond = evalExpr(kw.series || pos[0]);
          if (cond) {
            const defStyle = parsed.styles.find(x => x.id === st.id) || {};
            const loc = String(evalExpr(kw.location || pos[3]) || (st.type === 'plotarrow' ? 'belowbar' : 'abovebar')).toLowerCase();
            const shapeStyle = st.type === 'plotarrow'
              ? (Number(cond) > 0 ? 'triangleup' : 'triangledown')
              : String(evalExpr(kw.style || pos[2]) || 'triangleup').toLowerCase();
            const colRaw = st.type === 'plotarrow'
              ? (Number(cond) > 0 ? (kw.colorup || '#10b981') : (kw.colordown || '#ef4444'))
              : (kw.color || pos[4]);
            const col = sc.color || resolveColor(evalExpr(colRaw)) || defStyle.color || '#10b981';
            const txt = kw.text ? stripQuotes(kw.text) : (st.type === 'plotchar' ? stripQuotes(kw.char || pos[2] || '★') : '');
            shapes.push({
              barIdx: curBar,
              location: loc,
              style: shapeStyle,
              color: col,
              text: txt,
              value: typeof cond === 'number' ? cond : null,
            });
          }
          continue;
        }

        if (st.type === 'bgcolor') {
          const sc = cfgStyles[st.id] || {};
          if (sc.visible === false) continue;
          const { pos, kw } = parseNamedArgs(st.argsRaw);
          const colVal = evalExpr(kw.color || pos[0]);
          const col = resolveColor(colVal);
          if (col) bgs[curBar] = sc.color ? hexToRgba(sc.color, 0.16) : col;
          continue;
        }

        if (st.type === 'barcolor') {
          const { pos, kw } = parseNamedArgs(st.argsRaw);
          const colVal = evalExpr(kw.color || pos[0]);
          const col = resolveColor(colVal);
          if (col) barColors[curBar] = col;
          continue;
        }

        if (st.type === 'fill') {
          if (curBar === 0) {
            const { pos, kw } = parseNamedArgs(st.argsRaw);
            fills.push({
              a: (kw.plot1 || pos[0] || '').trim(),
              b: (kw.plot2 || pos[1] || '').trim(),
              color: resolveColor(evalExpr(kw.color || pos[2])) || 'rgba(56,189,248,0.14)',
            });
          }
          continue;
        }

        const txt = st.text;

        // if / else if / else
        const ifM = txt.match(/^if\s+(.+)$/);
        if (ifM) {
          const ok = !!evalExpr(ifM[1]);
          lastIfTaken = ok;
          if (!ok) skipIndent = st.indent;
          continue;
        }
        const elseIfM = txt.match(/^else\s+if\s+(.+)$/);
        if (elseIfM) {
          if (lastIfTaken) { skipIndent = st.indent; continue; }
          const ok = !!evalExpr(elseIfM[1]);
          lastIfTaken = ok;
          if (!ok) skipIndent = st.indent;
          continue;
        }
        if (/^else\b/.test(txt)) {
          if (lastIfTaken) skipIndent = st.indent;
          continue;
        }

        // Tuple destructuring: [a, b, c] = expr
        const tupM = txt.match(/^\[([^\]]+)\]\s*=\s*(.+)$/);
        if (tupM) {
          const names = tupM[1].split(',').map(x => x.trim());
          const res = evalExpr(tupM[2]);
          if (Array.isArray(res)) {
            names.forEach((nm, idx) => {
              if (nm && nm !== '_') setVar(nm, res[idx] !== undefined ? res[idx] : null);
            });
          }
          continue;
        }

        // box.new / line.new / label.new
        const drawNewM = txt.match(/^(?:(?:var\s+)?([A-Za-z_]\w*)\s*=\s*)?(box|line|label)\.new\s*\((.*)\)\s*$/);
        if (drawNewM) {
          const varNm = drawNewM[1];
          const kind = drawNewM[2];
          const { pos, kw } = parseNamedArgs(drawNewM[3]);
          if (kind === 'box') {
            const obj = {
              left: Number(evalExpr(kw.left || pos[0]) ?? curBar),
              top: Number(evalExpr(kw.top || pos[1]) ?? bars[curBar].h),
              right: Number(evalExpr(kw.right || pos[2]) ?? curBar + 5),
              bottom: Number(evalExpr(kw.bottom || pos[3]) ?? bars[curBar].l),
              borderColor: resolveColor(evalExpr(kw.border_color || pos[4])) || '#38bdf8',
              bgColor: resolveColor(evalExpr(kw.bgcolor || pos[7])) || 'rgba(56,189,248,0.16)',
              text: kw.text ? stripQuotes(kw.text) : '',
              textColor: resolveColor(evalExpr(kw.text_color)) || '#e2e8f0',
            };
            boxes.push(obj);
            if (varNm) objStore[varNm] = obj;
          } else if (kind === 'line') {
            const obj = {
              x1: Number(evalExpr(kw.x1 || pos[0]) ?? curBar),
              y1: Number(evalExpr(kw.y1 || pos[1]) ?? bars[curBar].c),
              x2: Number(evalExpr(kw.x2 || pos[2]) ?? curBar + 5),
              y2: Number(evalExpr(kw.y2 || pos[3]) ?? bars[curBar].c),
              color: resolveColor(evalExpr(kw.color || pos[6])) || '#f59e0b',
              width: Number(evalExpr(kw.width || pos[8]) || 1.4),
              style: String(evalExpr(kw.style || pos[7]) || 'solid'),
            };
            lines.push(obj);
            if (varNm) objStore[varNm] = obj;
          } else if (kind === 'label') {
            const obj = {
              x: Number(evalExpr(kw.x || pos[0]) ?? curBar),
              y: Number(evalExpr(kw.y || pos[1]) ?? bars[curBar].h),
              text: stripQuotes(String(evalExpr(kw.text || pos[2]) ?? '')),
              color: resolveColor(evalExpr(kw.color || pos[5])) || '#2962ff',
              textColor: resolveColor(evalExpr(kw.textcolor || pos[7])) || '#ffffff',
            };
            labels.push(obj);
            if (varNm) objStore[varNm] = obj;
          }
          continue;
        }

        // box.set_right / line.set_xy2 etc.
        const setM = txt.match(/^(box|line|label)\.set_(\w+)\s*\((.*)\)\s*$/);
        if (setM) {
          const prop = setM[2];
          const { pos } = parseNamedArgs(setM[3]);
          const target = objStore[(pos[0] || '').trim()];
          if (target) {
            if (prop === 'right' && pos[1]) target.right = Number(evalExpr(pos[1]));
            if (prop === 'x2' && pos[1]) target.x2 = Number(evalExpr(pos[1]));
            if (prop === 'y2' && pos[1]) target.y2 = Number(evalExpr(pos[1]));
            if (prop === 'xy2' && pos[1] && pos[2]) { target.x2 = Number(evalExpr(pos[1])); target.y2 = Number(evalExpr(pos[2])); }
          }
          continue;
        }

        // Variable declaration / reassignment
        const varM = txt.match(/^(varip|var)?\s*(?:(?:int|float|bool|string|color|series)\s+)?([A-Za-z_]\w*)\s*(:?=)\s*(.+)$/);
        if (varM) {
          const isPersist = !!varM[1];
          const vName = varM[2];
          const op = varM[3];
          const rhs = varM[4];
          if (isPersist) {
            if (curBar === 0 || !(vName in varPersist)) {
              varPersist[vName] = evalExpr(rhs);
            }
            setVar(vName, varPersist[vName]);
          } else if (op === ':=') {
            const val = evalExpr(rhs);
            varPersist[vName] = val;
            setVar(vName, val);
          } else {
            const val = evalExpr(rhs);
            setVar(vName, val);
          }
          continue;
        }
      }
    }

    return {
      pane: parsed.overlay ? 'overlay' : 'sub',
      plots: Object.values(plotsMap),
      plotVarRefs,
      hlines,
      shapes,
      bgs,
      barColors,
      boxes: boxes.slice(-80),
      lines: lines.slice(-120),
      labels: labels.slice(-80),
      fills,
    };
  }

  // ---- Execution Cache ----
  const execCache = new Map();
  function getExecutedResult(item, bars) {
    if (!item || !item.pineCode || !Array.isArray(bars) || !bars.length) return null;
    const cfg = item.userCfg || {};
    const last = bars[bars.length - 1];
    const cacheKey = `${item.id || 'tmp'}:${bars.length}:${last.t}:${last.c}:${JSON.stringify(cfg)}`;
    if (execCache.has(cacheKey)) return execCache.get(cacheKey);
    if (execCache.size > 24) execCache.clear();
    const parsed = item._parsed || parsePineScript(item.pineCode);
    item._parsed = parsed;
    const res = executePine(parsed, bars, cfg);
    execCache.set(cacheKey, res);
    return res;
  }

  function applyLineDash(ctx, style) {
    if (style === 'dashed') ctx.setLineDash([6, 4]);
    else if (style === 'dotted') ctx.setLineDash([2, 3]);
    else ctx.setLineDash([]);
  }

  function isVisibleForBars(item, bars) {
    const vis = item && item.userCfg && item.userCfg.visibility;
    if (!vis || !Array.isArray(bars) || bars.length < 2) return true;
    const dtMin = Math.round(Math.abs(bars[bars.length - 1].t - bars[bars.length - 2].t) / 60000);
    if (dtMin <= 1 && vis.M1 === false) return false;
    if (dtMin > 1 && dtMin <= 5 && vis.M5 === false) return false;
    if (dtMin > 5 && dtMin <= 15 && vis.M15 === false) return false;
    if (dtMin > 15 && dtMin <= 30 && vis.M30 === false) return false;
    if (dtMin > 30 && dtMin <= 60 && vis.H1 === false) return false;
    if (dtMin > 60 && dtMin <= 240 && vis.H4 === false) return false;
    if (dtMin > 240 && vis.D1 === false) return false;
    return true;
  }

  // ---- Canvas Renderers (Overlay & Sub-Pane) ----
  function renderOverlay(ctx, item, bars, vr, helpers) {
    if (!isVisibleForBars(item, bars)) return;
    const res = getExecutedResult(item, bars);
    if (!res) return;

    const { indexToX, priceToY } = helpers;
    const cw = Math.max(2, (indexToX(vr.startIdx + 1) - indexToX(vr.startIdx)) * 0.7 || 5);

    // 1. Background highlights
    for (let i = vr.startIdx; i <= vr.endIdx; i++) {
      if (res.bgs[i]) {
        const x = indexToX(i);
        ctx.fillStyle = res.bgs[i];
        ctx.fillRect(x - cw / 2, 0, cw, ctx.canvas.height);
      }
    }

    // 2. Boxes (OB / FVG / Zones)
    for (const bx of res.boxes) {
      if (bx.right < vr.startIdx || bx.left > vr.endIdx) continue;
      const x1 = indexToX(Math.max(vr.startIdx, bx.left));
      const x2 = indexToX(Math.min(vr.endIdx + 1, bx.right));
      const y1 = priceToY(bx.top);
      const y2 = priceToY(bx.bottom);
      ctx.save();
      ctx.fillStyle = bx.bgColor;
      ctx.strokeStyle = bx.borderColor;
      ctx.lineWidth = 1;
      ctx.fillRect(x1, Math.min(y1, y2), Math.max(4, x2 - x1), Math.max(2, Math.abs(y2 - y1)));
      ctx.strokeRect(x1, Math.min(y1, y2), Math.max(4, x2 - x1), Math.max(2, Math.abs(y2 - y1)));
      if (bx.text) {
        ctx.fillStyle = bx.textColor;
        ctx.font = 'bold 9px monospace';
        ctx.fillText(bx.text, x1 + 4, Math.min(y1, y2) + 11);
      }
      ctx.restore();
    }

    // 3. Lines (BOS / CHoCH / Trendlines)
    for (const ln of res.lines) {
      if (Math.max(ln.x1, ln.x2) < vr.startIdx || Math.min(ln.x1, ln.x2) > vr.endIdx) continue;
      ctx.save();
      ctx.strokeStyle = ln.color;
      ctx.lineWidth = ln.width || 1.3;
      applyLineDash(ctx, ln.style);
      ctx.beginPath();
      ctx.moveTo(indexToX(ln.x1), priceToY(ln.y1));
      ctx.lineTo(indexToX(ln.x2), priceToY(ln.y2));
      ctx.stroke();
      ctx.restore();
    }

    // 4. Fills between plots
    for (const fl of res.fills) {
      const p1Id = res.plotVarRefs[fl.a];
      const p2Id = res.plotVarRefs[fl.b];
      const p1 = res.plots.find(p => p.id === p1Id);
      const p2 = res.plots.find(p => p.id === p2Id);
      if (!p1 || !p2 || !p1.visible || !p2.visible) continue;
      ctx.save();
      ctx.fillStyle = fl.color;
      ctx.beginPath();
      let started = false;
      const pts2 = [];
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const v1 = p1.data[i], v2 = p2.data[i];
        if (v1 == null || v2 == null) continue;
        const x = indexToX(i);
        if (!started) { ctx.moveTo(x, priceToY(v1)); started = true; } else ctx.lineTo(x, priceToY(v1));
        pts2.push([x, priceToY(v2)]);
      }
      for (let k = pts2.length - 1; k >= 0; k--) ctx.lineTo(pts2[k][0], pts2[k][1]);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 5. HLines
    for (const hl of res.hlines) {
      if (!hl.visible) continue;
      const y = priceToY(hl.price);
      ctx.save();
      ctx.strokeStyle = hl.color;
      ctx.lineWidth = hl.width || 1;
      applyLineDash(ctx, hl.lineStyle);
      ctx.beginPath();
      ctx.moveTo(0, y); ctx.lineTo(ctx.canvas.width, y);
      ctx.stroke();
      ctx.restore();
    }

    // 6. Plots
    for (const pl of res.plots) {
      if (!pl.visible) continue;
      ctx.save();
      ctx.strokeStyle = pl.color;
      ctx.fillStyle = pl.color;
      ctx.lineWidth = pl.width || 1.8;
      applyLineDash(ctx, pl.lineStyle);
      ctx.beginPath();
      let started = false;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const v = pl.data[i];
        if (v == null) { started = false; continue; }
        const x = indexToX(i), y = priceToY(v);
        if (pl.lineStyle === 'circles') {
          ctx.beginPath(); ctx.arc(x, y, Math.max(2, pl.width || 2), 0, Math.PI * 2); ctx.fill();
        } else {
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
      }
      if (pl.lineStyle !== 'circles') ctx.stroke();
      ctx.restore();
    }

    // 7. Shapes (plotshape / plotchar / plotarrow)
    for (const sh of res.shapes) {
      if (sh.barIdx < vr.startIdx || sh.barIdx > vr.endIdx) continue;
      const x = indexToX(sh.barIdx);
      const b = bars[sh.barIdx];
      const isUp = sh.style.includes('up') || sh.location === 'belowbar';
      const y = sh.location === 'abovebar' ? priceToY(b.h) - 10 : sh.location === 'belowbar' ? priceToY(b.l) + 12 : priceToY(b.c);
      ctx.save();
      ctx.fillStyle = sh.color;
      ctx.beginPath();
      if (isUp) {
        ctx.moveTo(x, y - 5); ctx.lineTo(x - 4.5, y + 4); ctx.lineTo(x + 4.5, y + 4);
      } else {
        ctx.moveTo(x, y + 5); ctx.lineTo(x - 4.5, y - 4); ctx.lineTo(x + 4.5, y - 4);
      }
      ctx.closePath();
      ctx.fill();
      if (sh.text) {
        ctx.font = 'bold 8.5px monospace';
        ctx.textAlign = 'center';
        ctx.fillText(sh.text, x, isUp ? y + 13 : y - 8);
      }
      ctx.restore();
    }

    // 8. Labels
    for (const lb of res.labels) {
      if (lb.x < vr.startIdx || lb.x > vr.endIdx) continue;
      const x = indexToX(lb.x), y = priceToY(lb.y);
      ctx.save();
      ctx.font = 'bold 9px monospace';
      const tw = ctx.measureText(lb.text).width + 8;
      ctx.fillStyle = lb.color;
      ctx.fillRect(x - tw / 2, y - 14, tw, 13);
      ctx.fillStyle = lb.textColor;
      ctx.textAlign = 'center';
      ctx.fillText(lb.text, x, y - 4);
      ctx.restore();
    }
  }

  function renderSubPane(ctx, item, topY, subH, w, vr, bars, helpers) {
    if (!isVisibleForBars(item, bars)) return;
    const res = getExecutedResult(item, bars);
    if (!res) return;

    let minV = Infinity, maxV = -Infinity;
    for (const pl of res.plots) {
      if (!pl.visible) continue;
      for (let i = vr.startIdx; i <= vr.endIdx; i++) {
        const v = pl.data[i];
        if (v != null && Number.isFinite(v)) {
          if (v < minV) minV = v;
          if (v > maxV) maxV = v;
        }
      }
    }
    for (const hl of res.hlines) {
      if (!hl.visible) continue;
      minV = Math.min(minV, hl.price);
      maxV = Math.max(maxV, hl.price);
    }
    if (!Number.isFinite(minV) || minV === maxV) { minV = 0; maxV = 100; }
    const pad = (maxV - minV) * 0.08 || 1;
    minV -= pad; maxV += pad;

    const { indexToX, yVal } = helpers;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, topY, w, subH);
    ctx.clip();

    // Hlines
    for (const hl of res.hlines) {
      if (!hl.visible) continue;
      const y = yVal(hl.price, minV, maxV);
      ctx.strokeStyle = hl.color;
      ctx.lineWidth = hl.width || 1;
      applyLineDash(ctx, hl.lineStyle);
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    // Plots
    const cw = Math.max(2, (indexToX(vr.startIdx + 1) - indexToX(vr.startIdx)) * 0.65 || 4);
    for (const pl of res.plots) {
      if (!pl.visible) continue;
      ctx.strokeStyle = pl.color;
      ctx.fillStyle = pl.color;
      ctx.lineWidth = pl.width || 1.5;
      applyLineDash(ctx, pl.lineStyle);
      if (pl.lineStyle === 'histogram') {
        const zeroY = yVal(0, minV, maxV);
        for (let i = vr.startIdx; i <= vr.endIdx; i++) {
          const v = pl.data[i];
          if (v == null) continue;
          const x = indexToX(i), y = yVal(v, minV, maxV);
          ctx.fillStyle = (pl.barColors && pl.barColors[i]) || (v >= 0 ? '#10b981' : '#ef4444');
          ctx.fillRect(x - cw / 2, Math.min(y, zeroY), cw, Math.max(1, Math.abs(zeroY - y)));
        }
      } else {
        ctx.beginPath();
        let started = false;
        for (let i = vr.startIdx; i <= vr.endIdx; i++) {
          const v = pl.data[i];
          if (v == null) { started = false; continue; }
          const x = indexToX(i), y = yVal(v, minV, maxV);
          if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }

    ctx.restore();
    ctx.fillStyle = (res.plots[0] && res.plots[0].color) || '#c084fc';
    ctx.font = 'bold 9px monospace';
    ctx.fillText(`📜 ${item.name}`, 6, topY + 11);
  }

  function buildDefaultCfg(parsed) {
    const inputs = {};
    for (const inp of parsed.inputs || []) inputs[inp.id] = inp.defval;
    const styles = {};
    for (const st of parsed.styles || []) {
      styles[st.id] = { visible: st.visible !== false, color: st.color, width: st.width || 2, lineStyle: st.lineStyle || 'solid' };
    }
    const visibility = Object.assign({ M1: true, M5: true, M15: true, M30: true, H1: true, H4: true, D1: true }, parsed.visibility || {});
    return { inputs, styles, visibility };
  }

  function compile(pineCode) {
    try {
      const parsed = parsePineScript(pineCode);
      const userCfg = buildDefaultCfg(parsed);
      const summaryParts = [];
      if (parsed.inputs.length) summaryParts.push(`${parsed.inputs.length} Inputs`);
      if (parsed.styles.length) summaryParts.push(`${parsed.styles.length} Plots/Styles`);
      summaryParts.push(parsed.overlay ? 'Overlay Chart' : 'Sub-Pane Indicator');
      return {
        ok: true,
        name: parsed.title,
        summary: `Pine Script berhasil dikonversi (${summaryParts.join(' · ')}). Setting UI TradingView (Inputs, Style, Visibility) siap digunakan.`,
        parsed,
        userCfg,
        spec: {
          mode: 'pine_runtime',
          pane: parsed.overlay ? 'overlay' : 'sub',
          pineRuntime: true,
          inputsSchema: parsed.inputs,
          styleSchema: parsed.styles,
        },
      };
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : 'Gagal parsing Pine Script' };
    }
  }

  window.__aluPineEngine = {
    compile,
    parsePineScript,
    buildDefaultCfg,
    renderOverlay,
    renderSubPane,
  };
})();
