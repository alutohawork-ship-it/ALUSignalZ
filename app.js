// =========================================================================
// TERMINAL UTAMA, SIGNAL Z, VISION AI & WEBSOCKET XBTFX
// =========================================================================
const EXTRA_PAIRS = ['ETHUSD', 'GBPJPY', 'USDJPY', 'EURUSD', 'XAGUSD', 'GBPUSD'];

const MARKETS = {
  XAUUSD: { aliases: ['XAUUSD', 'GOLD'], min: 1000, max: 15000, pip: 0.1, dec: 2 },
  BTCUSD: { aliases: ['BTCUSD', 'BTCUSDT', 'BTC'], min: 1000, max: 1000000, pip: 1, dec: 2 },
  ETHUSD: { aliases: ['ETHUSD', 'ETHUSDT', 'ETH'], min: 10, max: 100000, pip: 0.01, dec: 2 },
  GBPJPY: { aliases: ['GBPJPY'], min: 50, max: 500, pip: 0.01, dec: 3 },
  USDJPY: { aliases: ['USDJPY'], min: 50, max: 500, pip: 0.01, dec: 3 },
  EURUSD: { aliases: ['EURUSD'], min: 0.1, max: 10, pip: 0.0001, dec: 5 },
  XAGUSD: { aliases: ['XAGUSD', 'SILVER'], min: 1, max: 500, pip: 0.01, dec: 3 },
  GBPUSD: { aliases: ['GBPUSD'], min: 0.1, max: 10, pip: 0.0001, dec: 5 },
  VISION: { aliases: ['VISION', 'IMAGE'], min: 0, max: 0, pip: 1, dec: 2 }
};

// Proxy aman agar akses MARKETS[sym].aliases tidak pernah TypeError
window.MARKETS = new Proxy(MARKETS, {
  get(target, prop, receiver) {
    if (prop in target) return Reflect.get(target, prop, receiver);
    if (typeof prop === 'string' && prop.trim()) {
      const clean = prop.toUpperCase().replace(/[^A-Z0-9]/g, '').trim();
      if (clean && clean in target) return target[clean];
      if (clean) return { aliases: [clean], min: 0, max: 1e9, pip: 0.01, dec: 2 };
    }
    return undefined;
  }
});

const KEYS = Object.keys(MARKETS);
const WS_URL = 'wss://ws.xbtfx.com/v1/ws';
const STORE_KEY = 'aluGold_history_v1';
const LIVE_KEY = 'aluLive_v1';
const K = { type: 'alu_session_type', email: 'alu_user_email', admin: 'alu_admin_code' };

let lang = 'id', market = 'XAUUSD', ws = null, connId = 0, reconT = null, pingT = null, authFailed = false, streamStarted = false;
let trades = [], activeId = null, isGenerating = false, botTimer = null, visionImgs = [];
const prices = {}, hist = {}, candles = {}, workingSym = {}, aliasIdx = {}, subAt = {};
const SER = {}, CSYM = {}, dispCache = {};
let pumping = false;

const cv = document.getElementById('priceChart');
const cx = cv ? cv.getContext('2d') : null;
const scv = document.getElementById('smcCanvas');
const sx = scv ? scv.getContext('2d') : null;

function setTxt(id, v) { const e = document.getElementById(id); if (e) e.textContent = v; }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const norm = s => {
  let x = String(s ?? '').toUpperCase().trim();
  if (x.includes(':')) x = x.split(':').pop();
  x = x.replace(/\.(ECN|PRO|RAW|STD|M|C|I|X|MICRO|CENT)$/i, '').replace(/[^A-Z0-9]/g, '');
  if (x === 'GOLD' || x === 'XAUUSDX') return 'XAUUSD';
  if (x === 'SILVER' || x === 'XAGUSDX') return 'XAGUSD';
  return x;
};
const ALIAS_MAP = new Map();
KEYS.forEach(k => MARKETS[k].aliases.forEach(a => ALIAS_MAP.set(norm(a), k)));

const decOf = sym => {
  const k = norm(sym || market);
  return (MARKETS[k] && Number.isInteger(MARKETS[k].dec)) ? MARKETS[k].dec : 2;
};

const fmt = (p, sym) => {
  const n = Number(p);
  if (!Number.isFinite(n)) return '--';
  const d = decOf(sym);
  return n.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
};

async function api(path, opts) {
  try {
    const res = await fetch(path, opts || {});
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); } catch (e) { data = { ok: false, reason: 'Server error (' + res.status + ')' }; }
    return { ok: res.ok, status: res.status, data };
  } catch (e) {
    return { ok: false, status: 0, network: true, data: { ok: false, reason: 'Koneksi internet terputus.' } };
  }
}
const post = (path, body) => api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

async function handleLogin(e) {
  e.preventDefault();
  const val = document.getElementById('authInput').value.trim();
  const r = await post('/api/login', { value: val });
  if (!r.ok || !r.data || !r.data.ok) return alert((r.data && (r.data.reason || r.data.msg)) || 'Login ditolak');
  if (r.data.role === 'admin') {
    localStorage.setItem(K.type, 'admin_reg');
    localStorage.setItem(K.admin, val);
    showAdmin();
  } else {
    localStorage.setItem(K.type, 'terminal');
    localStorage.setItem(K.email, r.data.email);
    showApp();
  }
}

function showApp() {
  document.getElementById('authScreen')?.classList.add('hidden');
  document.getElementById('registerDashboard')?.classList.add('hidden');
  const appEl = document.getElementById('mainApp');
  if (appEl) {
    appEl.classList.remove('hidden');
    appEl.classList.add('flex');
  }
  restoreState();
  if (!streamStarted) { streamStarted = true; connect(); }
}

function showAdmin() {
  document.getElementById('authScreen')?.classList.add('hidden');
  document.getElementById('mainApp')?.classList.add('hidden');
  document.getElementById('registerDashboard')?.classList.remove('hidden');
}

function logout() {
  stopBot();
  localStorage.clear();
  location.reload();
}

function connect() {
  clearTimeout(reconT);
  clearInterval(pingT);
  if (ws) { try { ws.close(); } catch {} }
  const my = ++connId;
  const email = localStorage.getItem(K.email);
  if (!email) return;

  post('/api/stream-token', { value: email }).then(r => {
    if (my !== connId) return;
    openSocket(r.ok && r.data ? r.data.token : null);
  });
}

function openSocket(token) {
  const sock = new WebSocket(WS_URL);
  ws = sock;
  const syms = KEYS.filter(k => k !== 'VISION').map(k => MARKETS[k].aliases[0]);
  sock.onopen = () => {
    if (token) sock.send(JSON.stringify({ action: 'auth', token }));
    sock.send(JSON.stringify({ action: 'subscribe', channel: 'quotes', symbols: syms }));
    pingT = setInterval(() => {
      if (ws && ws.readyState === 1) {
        try { ws.send(JSON.stringify({ action: 'ping' })); } catch {}
      }
    }, 20000);
  };
  sock.onmessage = e => {
    try {
      const m = JSON.parse(e.data);
      if (m.action === 'auth_ok') {
        sock.send(JSON.stringify({ action: 'subscribe', channel: 'quotes', symbols: syms }));
      } else if (m.channel === 'quote' || m.price || m.bid || m.ask) {
        onQuote(m);
      }
    } catch (err) {}
  };
  sock.onclose = () => {
    clearInterval(pingT);
    if (ws === sock) reconT = setTimeout(connect, 3500);
  };
}

function onQuote(m) {
  const p = [m.bid, m.mid, m.price, m.ask].map(parseFloat).find(n => Number.isFinite(n) && n > 0);
  if (!p) return;
  const k = ALIAS_MAP.get(norm(m.symbol)) || norm(m.symbol);
  if (!k) return;
  prices[k] = { price: p, dir: prices[k] ? (p > prices[k].price ? 1 : -1) : 0, recv: Date.now() };
  if (!hist[k]) hist[k] = [];
  hist[k].push(p);
  if (hist[k].length > 120) hist[k].shift();
  renderTickers();
  if (k === market) drawMiniChart(k);
}

function renderTickers() {
  const el = document.getElementById('tickerList');
  if (!el) return;
  el.innerHTML = KEYS.filter(k => k !== 'VISION').map(k => {
    const p = prices[k];
    const col = !p ? 'text-white' : (p.dir > 0 ? 'text-emerald-400' : p.dir < 0 ? 'text-rose-400' : 'text-white');
    return `<div onclick="selectMarket('${k}')" class="cursor-pointer bg-darkbg border ${k === market ? 'border-amber-500' : 'border-panelborder'} px-2 py-1 rounded flex items-center justify-between">
      <span class="font-bold text-[10px] text-white">${k}</span>
      <span class="text-[11px] font-mono font-bold ${col}">${p ? fmt(p.price, k) : '--.--'}</span>
    </div>`;
  }).join('');
}

function selectMarket(sym) {
  const sel = document.getElementById('marketSelect');
  if (sel) sel.value = sym;
  syncMarket();
}

function syncMarket() {
  const selEl = document.getElementById('marketSelect');
  const sel = selEl ? selEl.value : 'XAUUSD';
  const isBot = sel === 'AUTOBOT';
  const isVision = sel === 'VISION';
  market = isBot ? 'XAUUSD' : norm(sel) || 'XAUUSD';
  document.getElementById('botPanel')?.classList.toggle('hidden', !isBot);
  document.getElementById('visionPanel')?.classList.toggle('hidden', !isVision);
  document.getElementById('tradingStyleSelect')?.classList.toggle('hidden', isBot);
  document.getElementById('signalBtn')?.classList.toggle('hidden', isBot || isVision);
  renderTickers();
  drawMiniChart(market);
}

function renderActiveSignal(sig, sym, style) {
  const s = sig || {};
  const pair = norm(s.symbol || sym || market);
  document.getElementById('standbyView')?.classList.add('hidden');
  document.getElementById('activeCard')?.classList.remove('hidden');

  const badge = document.getElementById('sigBadge');
  if (badge) {
    const ot = s.orderType === 'LIMIT' ? 'LIMIT' : 'NOW';
    badge.textContent = `${s.signal} · ${ot}`;
    badge.className = s.signal === 'BUY'
      ? 'px-2 py-0.5 rounded text-xs font-bold bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
      : 'px-2 py-0.5 rounded text-xs font-bold bg-rose-500/20 text-rose-400 border border-rose-500/40';
  }

  setTxt('cardPair', `${pair} · ${style || s.style || ''}`);
  setTxt('cardZone', fmt(s.entry, pair));
  setTxt('lv-entry', fmt(s.entry, pair));
  setTxt('lv-sl', fmt(s.sl, pair));
  setTxt('lv-tp1', fmt(s.tp1, pair));
  setTxt('lv-tp2', fmt(s.tp2, pair));
  setTxt('lv-tp3', fmt(s.tp3, pair));
  setTxt('cardConv', `${s.conviction || 0}/100 (${s.convictionLevel || 'MEDIUM'}) · SL ${s.riskPips || 0} pip`);
  setTxt('cardReason', s.reason || '-');
  drawMiniChart(pair, s);
}

async function generateSignal(isBot = false) {
  if (isGenerating) return;
  const email = localStorage.getItem(K.email);
  if (!email) return alert('Sesi berakhir, silakan login ulang.');

  const selVal = document.getElementById('marketSelect')?.value || market;
  if (selVal === 'VISION' && !isBot) {
    return generateVisionSignal();
  }

  const styleEl = document.getElementById('tradingStyleSelect');
  const style = styleEl ? styleEl.value : 'Scalping';
  const targetSym = isBot ? 'XAUUSD' : market;
  const livePx = Number(prices[targetSym]?.price || 0);

  const btn = document.getElementById('signalBtn');
  const prevLabel = btn ? btn.textContent : '';
  if (btn && !isBot) {
    btn.disabled = true;
    btn.textContent = 'Menganalisa...';
  }
  isGenerating = true;

  try {
    const payload = {
      email,
      symbol: targetSym,
      pair: targetSym,
      style,
      mode: isBot ? 'bot' : 'candles',
      auto: isBot,
      bot: isBot,
      forceNew: !isBot,
      price: livePx,
      currentPrice: livePx,
      candles: candles[targetSym] || { m1: [], m5: [], m15: [] },
      lang
    };

    const res = await post('/api/generate', payload);
    const data = res.data || {};

    if (!res.ok || !data.ok) {
      if (!isBot) {
        alert(data.reason || data.msg || 'Gagal memuat analisa dari server.');
      }
      return;
    }

    if (Number(data.price) > 0 && !(prices[targetSym]?.price > 0)) {
      prices[targetSym] = { price: Number(data.price), dir: 0, recv: Date.now() };
      renderTickers();
    }

    const sig = data.signal;
    if (!sig || sig.signal === 'NONE' || sig.status === 'STANDBY') {
      if (!isBot) {
        alert((sig && sig.reason) || data.reason || 'Market belum membentuk setup.');
      }
      return;
    }

    const trade = {
      id: Date.now().toString(),
      no: trades.length + 1,
      key: targetSym,
      style: isBot ? 'Bot' : style,
      signal: sig.signal,
      orderType: sig.orderType || 'MARKET',
      entry: Number(sig.entry),
      sl: Number(sig.sl),
      tp1: Number(sig.tp1),
      tp2: Number(sig.tp2),
      tp3: Number(sig.tp3),
      reason: sig.reason || '-',
      conviction: sig.conviction || 0,
      convictionLevel: sig.convictionLevel || 'MEDIUM',
      riskPips: sig.riskPips || 0,
      status: sig.status || 'RUNNING',
      createdAt: Date.now(),
      hits: {}
    };
    trades.push(trade);
    activeId = trade.id;
    persistState();
    renderActiveSignal(trade, targetSym, trade.style);
    renderHistory();
  } finally {
    isGenerating = false;
    if (btn && !isBot) {
      btn.disabled = false;
      btn.textContent = prevLabel || 'Analisa Signal';
    }
  }
}

function handleVisionFiles(files) {
  visionImgs = [];
  const list = Array.from(files || []).slice(0, 3);
  list.forEach(file => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        visionImgs.push(reader.result);
      }
    };
    reader.readAsDataURL(file);
  });
}

async function generateVisionSignal() {
  const email = localStorage.getItem(K.email);
  if (!email) return alert('Sesi berakhir.');
  if (!visionImgs.length) return alert('Silakan pilih 1–3 screenshot chart terlebih dahulu.');
  const style = document.getElementById('tradingStyleSelect')?.value || 'Scalping';
  const livePx = Number(prices.XAUUSD?.price || 0);
  const res = await post('/api/generate', {
    email,
    symbol: 'VISION',
    mode: 'vision',
    style,
    price: livePx,
    images: visionImgs,
    lang
  });
  const data = res.data || {};
  if (!res.ok || !data.ok || !data.signal) {
    return alert(data.reason || 'AI Vision tidak merespons.');
  }
  const sig = data.signal;
  const sym = norm(sig.symbol || 'XAUUSD');
  const trade = {
    id: Date.now().toString(),
    no: trades.length + 1,
    key: sym,
    style: 'Vision',
    signal: sig.signal,
    orderType: sig.orderType || 'LIMIT',
    entry: Number(sig.entry),
    sl: Number(sig.sl),
    tp1: Number(sig.tp1),
    tp2: Number(sig.tp2),
    tp3: Number(sig.tp3),
    reason: sig.reason || '-',
    conviction: sig.conviction || 60,
    convictionLevel: sig.convictionLevel || 'MEDIUM',
    riskPips: sig.riskPips || 0,
    status: sig.status || 'PENDING',
    createdAt: Date.now(),
    hits: {}
  };
  trades.push(trade);
  activeId = trade.id;
  persistState();
  renderActiveSignal(trade, sym, 'Vision');
  renderHistory();
}

function startBot() {
  stopBot();
  generateSignal(true);
  botTimer = setInterval(() => generateSignal(true), 25000);
}

function stopBot() {
  if (botTimer) {
    clearInterval(botTimer);
    botTimer = null;
  }
}

function clearActiveSignal() {
  activeId = null;
  localStorage.removeItem(LIVE_KEY);
  document.getElementById('activeCard')?.classList.add('hidden');
  document.getElementById('standbyView')?.classList.remove('hidden');
}

function persistState() {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(trades.slice(-50)));
    const cur = trades.find(t => t.id === activeId);
    if (cur) localStorage.setItem(LIVE_KEY, JSON.stringify(cur));
  } catch {}
}

function restoreState() {
  try {
    const h = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
    if (Array.isArray(h)) trades = h;
    const live = JSON.parse(localStorage.getItem(LIVE_KEY) || 'null');
    if (live && live.signal) {
      activeId = live.id;
      renderActiveSignal(live, live.key, live.style);
    }
    renderHistory();
  } catch {}
}

function drawMiniChart(sym, sig) {
  const c = cx || sx;
  const el = cv || scv;
  if (!c || !el) return;
  const pts = hist[sym] || [];
  const w = el.width || 320;
  const h = el.height || 140;
  c.clearRect(0, 0, w, h);
  if (pts.length < 2 && !sig) return;
  const vals = [...pts];
  if (sig) [sig.entry, sig.sl, sig.tp1, sig.tp2, sig.tp3].forEach(v => { if (Number.isFinite(Number(v))) vals.push(Number(v)); });
  const lo = Math.min(...vals), hi = Math.max(...vals);
  const span = (hi - lo) || 1;
  const yOf = v => h - 12 - ((v - lo) / span) * (h - 24);

  if (pts.length >= 2) {
    c.strokeStyle = '#38bdf8';
    c.lineWidth = 1.5;
    c.beginPath();
    pts.forEach((v, i) => {
      const x = (i / (pts.length - 1)) * w;
      const y = yOf(v);
      i === 0 ? c.moveTo(x, y) : c.lineTo(x, y);
    });
    c.stroke();
  }
  if (sig) {
    const drawLv = (val, col) => {
      if (!Number.isFinite(Number(val))) return;
      const y = yOf(Number(val));
      c.strokeStyle = col;
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(0, y);
      c.lineTo(w, y);
      c.stroke();
    };
    drawLv(sig.entry, '#facc15');
    drawLv(sig.sl, '#ef4444');
    drawLv(sig.tp1, '#10b981');
  }
}

function renderHistory() {
  const box = document.getElementById('historyList');
  if (!box) return;
  if (!trades.length) {
    box.innerHTML = '<p class="text-center text-[10px] text-gray-500 py-3">Belum ada history.</p>';
    return;
  }
  box.innerHTML = trades.slice().reverse().map(t => `
    <div onclick="renderActiveSignal(${esc(JSON.stringify(t))}, '${esc(t.key)}', '${esc(t.style)}')" class="cursor-pointer bg-darkbg border border-panelborder px-2 py-1.5 rounded text-[9px] flex items-center justify-between">
      <span><strong class="${t.signal === 'BUY' ? 'text-emerald-400' : 'text-rose-400'}">${esc(t.key)} · ${esc(t.signal)}</strong> (${esc(t.orderType || 'NOW')})</span>
      <span class="font-mono text-gray-300">Entry: ${fmt(t.entry, t.key)}</span>
    </div>`).join('');
}

window.addEventListener('load', () => {
  if (localStorage.getItem(K.type) === 'terminal') showApp();
});
