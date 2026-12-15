// ============================================================================
// ALU SIGNAL Z — TELEGRAM VIP AUTO-SIGNAL & 2-DAY/WEEKEND TRIAL PATCH
// Ganti blok "// ── TELEGRAM VIP CHANNEL / GROUP AUTO-SIGNAL & INVITE WORKFLOW ──"
// sampai sebelum "__m['src/index.js'] = (() => {" di worker_v6.js
// Pastikan juga:
// 1) Di dalam __m['api/generate.js'], tambahkan:
//    __exp.getWorkerFundamentalContext = getWorkerFundamentalContext;
// 2) Di ROUTES, tambahkan:
//    '/api/telegram/invite': __xTelegramInviteHandler,
//    '/api/telegram/webhook': __xTelegramWebhookHandler,
//    '/api/telegram/status': __xTelegramStatusHandler,
// ============================================================================

const __TG_MAX_PER_DAY = 13; // Weekday XAUUSD: 3+3+3+3 Scalping + 1 Intraday Auto
const __TG_SESSION_SCALP_CAPS = { ASIA: 3, LONDON: 3, NY_AM: 3, NY_PM: 3 };
const __TG_MAX_INTRADAY_DAY = 1;
const __TG_WEEKEND_CAPS = { SAT: 3, SUN: 2 };
const __TG_MIN_GAP_MS = 45 * 60 * 1000;
const __TG_ACTIVE_KEY = 'tg_active_signals_v1';
const __TG_MEMBERS_KEY = 'tg_vip_members_v1';
const __TG_WIB_MS = 7 * 3600 * 1000;

async function __tgKvGet(key) {
  try {
    const kvUrl = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
    const kvTok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
    if (!kvUrl || !kvTok) return null;
    const r = await fetch(kvUrl, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + kvTok, 'Content-Type': 'application/json' },
      body: JSON.stringify(['GET', key]),
      signal: AbortSignal.timeout(4000),
    });
    const j = await r.json();
    if (j && j.result !== undefined && j.result !== null) {
      try { return JSON.parse(j.result); } catch { return j.result; }
    }
  } catch {}
  return null;
}

async function __tgKvSet(key, val, ttlSec = 172800) {
  try {
    const kvUrl = (process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
    const kvTok = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN || '';
    if (!kvUrl || !kvTok) return false;
    const payload = typeof val === 'string' ? val : JSON.stringify(val);
    const r = await fetch(kvUrl, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + kvTok, 'Content-Type': 'application/json' },
      body: JSON.stringify(['SET', key, payload, 'EX', String(ttlSec)]),
      signal: AbortSignal.timeout(4000),
    });
    return r.ok;
  } catch { return false; }
}

async function __tgApi(token, method, body) {
  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    signal: AbortSignal.timeout(8000),
  });
  return await r.json();
}

function __tgSessionInfo(nowMs = Date.now()) {
  const d = new Date(nowMs);
  const utcDay = d.getUTCDay(); // 0=Sun, 6=Sat
  const utcHour = d.getUTCHours();
  const wibDate = new Date(nowMs + __TG_WIB_MS).toISOString().slice(0, 10);
  const isWeekend = (utcDay === 0 || utcDay === 6);
  const symbol = isWeekend ? 'BTCUSD' : 'XAUUSD';

  // Sesi WIB:
  // ASIA:   07:00-14:00 WIB (00:00-06:59 UTC)
  // LONDON: 14:00-19:00 WIB (07:00-11:59 UTC)
  // NY_AM:  19:00-00:00 WIB (12:00-16:59 UTC)
  // NY_PM:  00:00-04:00 WIB (17:00-20:59 UTC)
  let session = null;
  if (utcHour >= 0 && utcHour < 7) session = 'ASIA';
  else if (utcHour >= 7 && utcHour < 12) session = 'LONDON';
  else if (utcHour >= 12 && utcHour < 17) session = 'NY_AM';
  else if (utcHour >= 17 && utcHour < 21) session = 'NY_PM';

  return { session, wibDate, isWeekend, utcDay, symbol };
}

function __tgCalcTrialExpiryMs(nowMs = Date.now()) {
  // Hitung berdasarkan hari WIB saat daftar/masuk:
  // - Sabtu (6) / Minggu (0) -> berakhir Senin 23:59:59 WIB
  // - Senin-Jumat -> +48 jam (2 hari)
  const wib = new Date(nowMs + __TG_WIB_MS);
  const wibDay = wib.getUTCDay(); // 0=Min .. 6=Sab
  if (wibDay === 6 || wibDay === 0) {
    const daysToMon = wibDay === 6 ? 2 : 1;
    const monMidnightUtc = Date.UTC(wib.getUTCFullYear(), wib.getUTCMonth(), wib.getUTCDate() + daysToMon, 23, 59, 59) - __TG_WIB_MS;
    return monMidnightUtc;
  }
  return nowMs + 2 * 86400 * 1000;
}

function __tgFmtPrice(v, sym) {
  const n = Number(v);
  if (!Number.isFinite(n)) return String(v || '-');
  const s = String(sym || '').toUpperCase();
  if (/EURUSD|GBPUSD|AUDUSD|NZDUSD|USDCAD|USDCHF/.test(s)) return n.toFixed(5);
  if (/JPY|XAG/.test(s)) return n.toFixed(3);
  return n.toFixed(2);
}

async function __tgFetchLivePrice(symbol) {
  try {
    const { fetchFallbackLiveSnapshot } = __m['api/candles.js'];
    const snap = await fetchFallbackLiveSnapshot(symbol);
    const px = Number(snap && (snap.price ?? snap.close ?? snap.last));
    if (Number.isFinite(px) && px > 0) return px;
  } catch {}
  return null;
}

async function __xTelegramInviteHandler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ ok: false, msg: 'Method not allowed' });
  try {
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const input = String(body.value || body.email || '').trim();
    if (!input) return res.status(200).json({ ok: false, msg: 'Silakan login terlebih dahulu.' });

    const adminCode = (process.env.ADMIN_CODE || '').trim();
    const isAdmin = !!(adminCode && input === adminCode);
    let userKey = 'admin';
    let userStatus = 'lifetime';
    let userExpiresAt = null;

    if (!isAdmin) {
      const { getClient } = __m['lib/access.js'];
      const c = await getClient(input.toLowerCase());
      if (!c) return res.status(200).json({ ok: false, msg: 'Email tidak terdaftar.' });
      if (c.expires_at && new Date(c.expires_at).getTime() <= Date.now()) {
        return res.status(200).json({ ok: false, msg: 'Masa aktif akun sudah berakhir. Silakan perpanjang akses.' });
      }
      userKey = c.email;
      userStatus = String(c.status || 'trial').toLowerCase();
      userExpiresAt = c.expires_at || null;

      if (userStatus === 'trial') {
        const usedTrial = await __tgKvGet('tg_trial_used:' + userKey);
        if (usedTrial && usedTrial.exp && Date.now() > Number(usedTrial.exp)) {
          return res.status(200).json({
            ok: false,
            msg: 'Masa Trial Telegram VIP (2 hari / Senin) sudah berakhir. Silakan upgrade ke Monthly atau Lifetime untuk akses penuh.',
          });
        }
      }
    }

    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    if (!token || !chatId) {
      return res.status(200).json({ ok: false, msg: 'Channel VIP Telegram belum dikonfigurasi oleh admin.' });
    }

    const cacheKey = 'tg_inv:' + userKey;
    const cached = await __tgKvGet(cacheKey);
    if (cached && cached.inviteUrl && cached.exp > Date.now() + 60000) {
      return res.status(200).json({ ok: true, inviteUrl: cached.inviteUrl, expiresInSec: Math.round((cached.exp - Date.now()) / 1000), cached: true });
    }

    const expireSec = Math.floor(Date.now() / 1000) + 900; // 15 menit
    const tg = await __tgApi(token, 'createChatInviteLink', {
      chat_id: chatId,
      name: ('VIP:' + userKey).slice(0, 32),
      creates_join_request: true,
      expire_date: expireSec,
    });
    if (!tg || !tg.ok || !tg.result || !tg.result.invite_link) {
      return res.status(200).json({ ok: false, msg: 'Gagal membuat link VIP Telegram: ' + (tg?.description || 'cek izin Admin Bot') });
    }

    const inviteUrl = tg.result.invite_link;
    await __tgKvSet('tg_inv_map:' + inviteUrl, { email: userKey, status: userStatus, expires_at: userExpiresAt }, 1800);
    await __tgKvSet(cacheKey, { inviteUrl, exp: expireSec * 1000 }, 600);
    return res.status(200).json({ ok: true, inviteUrl, expiresInSec: 900 });
  } catch (e) {
    return res.status(200).json({ ok: false, msg: 'Error Telegram invite: ' + (e?.message || 'unknown') });
  }
}

async function __xTelegramWebhookHandler(req, res) {
  if (req.method !== 'POST') return res.status(200).json({ ok: true });
  try {
    const update = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const reqJoin = update && update.chat_join_request;
    if (!reqJoin || !reqJoin.from || !reqJoin.chat) return res.status(200).json({ ok: true });

    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = String(reqJoin.chat.id);
    const tgUserId = reqJoin.from.id;
    const invUrl = reqJoin.invite_link && reqJoin.invite_link.invite_link;
    if (!token || !invUrl) return res.status(200).json({ ok: true });

    const meta = await __tgKvGet('tg_inv_map:' + invUrl);
    if (!meta || !meta.email) {
      await __tgApi(token, 'declineChatJoinRequest', { chat_id: chatId, user_id: tgUserId });
      return res.status(200).json({ ok: true });
    }

    let tgExp = null; // null = lifetime
    if (meta.status === 'trial') {
      const prev = await __tgKvGet('tg_trial_used:' + meta.email);
      if (prev && prev.exp && Date.now() > Number(prev.exp)) {
        await __tgApi(token, 'declineChatJoinRequest', { chat_id: chatId, user_id: tgUserId });
        return res.status(200).json({ ok: true });
      }
      tgExp = prev && prev.exp ? Number(prev.exp) : __tgCalcTrialExpiryMs(Date.now());
      await __tgKvSet('tg_trial_used:' + meta.email, { exp: tgExp, tgUserId }, 35 * 86400);
    } else if (meta.status === 'monthly' && meta.expires_at) {
      tgExp = new Date(meta.expires_at).getTime();
    }

    await __tgApi(token, 'approveChatJoinRequest', { chat_id: chatId, user_id: tgUserId });

    let members = await __tgKvGet(__TG_MEMBERS_KEY);
    if (!Array.isArray(members)) members = [];
    members = members.filter(m => m && m.tgUserId !== tgUserId);
    members.push({ tgUserId, email: meta.email, status: meta.status, tgExp, joinedAt: Date.now() });
    await __tgKvSet(__TG_MEMBERS_KEY, members, 90 * 86400);
    return res.status(200).json({ ok: true });
  } catch {
    return res.status(200).json({ ok: true });
  }
}

async function __xTelegramStatusHandler(req, res) {
  const token = !!(process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = !!(process.env.TELEGRAM_CHAT_ID || '').trim();
  const info = __tgSessionInfo();
  const qDay = Number(await __tgKvGet(`tg_quota_day:${info.wibDate}`)) || 0;
  const qAsia = Number(await __tgKvGet(`tg_quota:${info.wibDate}:ASIA`)) || 0;
  const qLon = Number(await __tgKvGet(`tg_quota:${info.wibDate}:LONDON`)) || 0;
  const qNyAm = Number(await __tgKvGet(`tg_quota:${info.wibDate}:NY_AM`)) || 0;
  const qNyPm = Number(await __tgKvGet(`tg_quota:${info.wibDate}:NY_PM`)) || 0;
  const qIntra = Number(await __tgKvGet(`tg_quota_intraday:${info.wibDate}`)) || 0;
  const active = (await __tgKvGet(__TG_ACTIVE_KEY)) || [];
  return res.status(200).json({
    ok: true,
    configured: token && chatId,
    symbol: info.symbol,
    isWeekend: info.isWeekend,
    session: info.session,
    wibDate: info.wibDate,
    quota: {
      DAILY: qDay,
      maxPerDay: info.isWeekend ? (info.utcDay === 6 ? __TG_WEEKEND_CAPS.SAT : __TG_WEEKEND_CAPS.SUN) : __TG_MAX_PER_DAY,
      ASIA: qAsia,
      LONDON: qLon,
      NY_AM: qNyAm,
      NY_PM: qNyPm,
      INTRADAY_AUTO: qIntra,
    },
    activeSignals: Array.isArray(active) ? active.length : 0,
  });
}

async function __tgRunScheduled(env) {
  if (env && typeof env === 'object') {
    for (const k of ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID', 'KV_REST_API_URL', 'KV_REST_API_TOKEN', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN']) {
      if (env[k] && !process.env[k]) process.env[k] = String(env[k]);
    }
  }
  const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
  const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
  if (!token || !chatId) return;

  // 0. Auto-Kick member Trial / Monthly yang sudah habis masa aktifnya
  try {
    let members = await __tgKvGet(__TG_MEMBERS_KEY);
    if (Array.isArray(members) && members.length) {
      const kept = [];
      let mChanged = false;
      const { getClient } = __m['lib/access.js'];
      for (const m of members) {
        if (!m || !m.tgUserId) continue;
        if (m.tgExp && Date.now() > Number(m.tgExp)) {
          // Cek apakah sudah upgrade di database sebelum kick
          let upgraded = false;
          if (m.email && m.email !== 'admin') {
            try {
              const c = await getClient(m.email);
              if (c && (c.status === 'lifetime' || (c.status === 'monthly' && (!c.expires_at || new Date(c.expires_at).getTime() > Date.now())))) {
                upgraded = true;
                m.status = c.status;
                m.tgExp = c.status === 'lifetime' ? null : new Date(c.expires_at).getTime();
                mChanged = true;
              }
            } catch {}
          }
          if (!upgraded) {
            await __tgApi(token, 'banChatMember', { chat_id: chatId, user_id: m.tgUserId });
            await __tgApi(token, 'unbanChatMember', { chat_id: chatId, user_id: m.tgUserId, only_if_banned: true });
            mChanged = true;
            continue;
          }
        }
        kept.push(m);
      }
      if (mChanged) await __tgKvSet(__TG_MEMBERS_KEY, kept, 90 * 86400);
    }
  } catch {}

  // 1. Cek TP/SL Hit untuk sinyal Telegram yang masih aktif
  let activeList = await __tgKvGet(__TG_ACTIVE_KEY);
  if (!Array.isArray(activeList)) activeList = [];
  let changed = false;
  const priceCache = {};

  for (const sig of activeList) {
    if (!sig || (sig.status !== 'RUNNING' && sig.status !== 'PENDING')) continue;
    if (!priceCache[sig.symbol]) priceCache[sig.symbol] = await __tgFetchLivePrice(sig.symbol);
    const px = priceCache[sig.symbol];
    if (!px) continue;

    const isBuy = sig.signal === 'BUY';
    if (sig.status === 'PENDING') {
      const tol = Math.abs(sig.entry - sig.sl) * 0.15;
      const triggered = isBuy ? (px <= sig.entry + tol && px > sig.sl) : (px >= sig.entry - tol && px < sig.sl);
      if (triggered) {
        sig.status = 'RUNNING';
        changed = true;
        await __tgApi(token, 'sendMessage', {
          chat_id: chatId,
          reply_to_message_id: sig.message_id,
          parse_mode: 'HTML',
          text: `✅ <b>ENTRY TRIGGERED</b> · <b>${sig.symbol}</b> (${sig.signal}) di <code>${__tgFmtPrice(px, sig.symbol)}</code>`,
        });
      }
    }

    if (sig.status === 'RUNNING') {
      const hitSL = isBuy ? px <= sig.sl : px >= sig.sl;
      const hitTP3 = isBuy ? px >= sig.tp3 : px <= sig.tp3;
      const hitTP2 = isBuy ? px >= sig.tp2 : px <= sig.tp2;
      const hitTP1 = isBuy ? px >= sig.tp1 : px <= sig.tp1;

      if (hitSL) {
        sig.status = 'CLOSED_SL';
        changed = true;
        await __tgApi(token, 'sendMessage', {
          chat_id: chatId,
          reply_to_message_id: sig.message_id,
          parse_mode: 'HTML',
          text: `🛑 <b>HIT SL</b> · <b>${sig.symbol}</b> (${sig.signal}) di <code>${__tgFmtPrice(px, sig.symbol)}</code>`,
        });
      } else if (hitTP3) {
        sig.status = 'CLOSED_TP3';
        changed = true;
        await __tgApi(token, 'sendMessage', {
          chat_id: chatId,
          reply_to_message_id: sig.message_id,
          parse_mode: 'HTML',
          text: `🏆 <b>HIT TP3 MAX!</b> · <b>${sig.symbol}</b> (${sig.signal}) di <code>${__tgFmtPrice(px, sig.symbol)}</code>`,
        });
      } else if (hitTP2 && !sig.tp2Notified) {
        sig.tp2Notified = true;
        changed = true;
        await __tgApi(token, 'sendMessage', {
          chat_id: chatId,
          reply_to_message_id: sig.message_id,
          parse_mode: 'HTML',
          text: `🎯 <b>HIT TP2</b> · <b>${sig.symbol}</b> (${sig.signal}) di <code>${__tgFmtPrice(px, sig.symbol)}</code> · Geser SL ke BEP.`,
        });
      } else if (hitTP1 && !sig.tp1Notified) {
        sig.tp1Notified = true;
        changed = true;
        await __tgApi(token, 'sendMessage', {
          chat_id: chatId,
          reply_to_message_id: sig.message_id,
          parse_mode: 'HTML',
          text: `✅ <b>HIT TP1 (1:1)</b> · <b>${sig.symbol}</b> (${sig.signal}) di <code>${__tgFmtPrice(px, sig.symbol)}</code> · Amankan sebagian profit.`,
        });
      }
    }
  }
  if (changed) {
    await __tgKvSet(__TG_ACTIVE_KEY, activeList.slice(-20), 604800);
  }

  // 2. Cek Sesi, Pair Fokus & Kuota
  const info = __tgSessionInfo();
  if (!info.session) return;

  const dayKey = `tg_quota_day:${info.wibDate}`;
  const dayCount = Number(await __tgKvGet(dayKey)) || 0;
  const symbol = info.symbol; // Weekday: XAUUSD, Weekend: BTCUSD

  let targetStyle = null;
  let newsBadge = '';
  let isNews15m = false;
  let dailyMax = __TG_MAX_PER_DAY;
  let sessCap = 3;
  let sentSess = 0;
  let sentIntra = 0;
  const qKey = `tg_quota:${info.wibDate}:${info.session}`;
  const intraKey = `tg_quota_intraday:${info.wibDate}`;

  if (info.isWeekend) {
    // Weekend: BTCUSD Intraday saja (Sabtu 3x Asia/London/NY_AM, Minggu 2x)
    dailyMax = info.utcDay === 6 ? __TG_WEEKEND_CAPS.SAT : __TG_WEEKEND_CAPS.SUN;
    if (dayCount >= dailyMax) return;
    if (info.utcDay === 6 && info.session === 'NY_PM') return;
    sentSess = Number(await __tgKvGet(qKey)) || 0;
    if (info.utcDay === 6 && sentSess >= 1) return; // Sabtu: 1x per sesi Asia/London/NY
    targetStyle = 'Intraday';
  } else {
    // Weekday: XAUUSD (Asia 3, London 3, NY_AM 3, NY_PM 3 Scalping + 1 Intraday Auto)
    if (dayCount >= __TG_MAX_PER_DAY) return;
    sessCap = __TG_SESSION_SCALP_CAPS[info.session] || 3;
    sentSess = Number(await __tgKvGet(qKey)) || 0;
    sentIntra = Number(await __tgKvGet(intraKey)) || 0;

    let minsToNews = null;
    let newsTitle = '';
    try {
      const getFund = __m['api/generate.js'].getWorkerFundamentalContext;
      if (typeof getFund === 'function') {
        const f = await getFund({ symbol, style: 'intraday' });
        const pn = f && f.preNews;
        if (pn && pn.minutesToNews != null && Number.isFinite(Number(pn.minutesToNews))) {
          minsToNews = Number(pn.minutesToNews);
          newsTitle = String(pn.eventTitle || pn.title || '').slice(0, 60);
        }
      }
    } catch {}

    isNews15m = minsToNews !== null && minsToNews >= 0 && minsToNews <= 20;
    const isNews60m = minsToNews !== null && minsToNews > 20 && minsToNews <= 65;

    if (isNews15m) {
      if (sentIntra >= __TG_MAX_INTRADAY_DAY) return;
      targetStyle = 'Intraday';
      newsBadge = `🔥 PRE-NEWS ${minsToNews}m${newsTitle ? ' (' + newsTitle + ')' : ''}`;
    } else if (isNews60m) {
      if (sentSess >= sessCap) return;
      targetStyle = 'Scalping';
      newsBadge = `⚠️ NEWS ${minsToNews}m${newsTitle ? ' (' + newsTitle + ')' : ''}`;
    } else {
      if (sentSess < sessCap) targetStyle = 'Scalping';
      else if (sentIntra < __TG_MAX_INTRADAY_DAY) targetStyle = 'Intraday';
      else return;
    }
  }

  const hasOpenSame = activeList.some(s => s && s.symbol === symbol && s.style === targetStyle && (s.status === 'RUNNING' || s.status === 'PENDING'));
  if (hasOpenSame) return;

  const lastKey = `tg_last_sent:${info.session}:${targetStyle}`;
  const lastTs = Number(await __tgKvGet(lastKey)) || 0;
  const gapMs = info.isWeekend ? (2 * 3600 * 1000) : __TG_MIN_GAP_MS;
  if (!isNews15m && Date.now() - lastTs < gapMs) return;

  // 3. Jalankan analisa internal Signal Z Playbook
  const generateHandler = __m['api/generate.js'].default;
  let genOut = null;
  const fakeReq = {
    method: 'POST',
    headers: {},
    query: {},
    body: { __internalCron: true, symbol, style: targetStyle, lang: 'id', mode: 'telegram_auto' },
  };
  const fakeRes = {
    status() { return fakeRes; },
    setHeader() { return fakeRes; },
    json(o) { genOut = o; return fakeRes; },
    send(o) { genOut = typeof o === 'string' ? JSON.parse(o) : o; return fakeRes; },
    end() { return fakeRes; },
  };
  await generateHandler(fakeReq, fakeRes);

  const sg = genOut && genOut.signal;
  if (!genOut || !genOut.ok || !sg || (sg.signal !== 'BUY' && sg.signal !== 'SELL') || sg.entry == null || sg.sl == null) return;

  // Untuk Intraday Auto weekday di luar 15m pra-news, wajib setup kuat (skor >= 70)
  const scoreVal = Number(sg.conviction ?? sg.skor ?? 70);
  if (!info.isWeekend && targetStyle === 'Intraday' && !isNews15m && scoreVal < 70) return;

  const dirEmoji = sg.signal === 'BUY' ? '🟢' : '🔴';
  const orderLabel = sg.orderType ? `${sg.signal} ${sg.orderType}` : sg.signal;
  const reasonText = String(sg.reason || sg.setup || '').replace(/[<>&]/g, '').slice(0, 260);
  const quotaLine = info.isWeekend
    ? `Weekend BTC Intraday · Harian: ${dayCount + 1}/${dailyMax}`
    : (targetStyle === 'Scalping'
      ? `Sesi ${info.session} Scalping: ${sentSess + 1}/${sessCap} · Harian: ${dayCount + 1}/${dailyMax}`
      : `Intraday Auto: ${sentIntra + 1}/${__TG_MAX_INTRADAY_DAY} · Harian: ${dayCount + 1}/${dailyMax}`);

  const text = [
    `⚡ <b>ALU SIGNAL Z — VIP AUTO SIGNAL</b>`,
    `${dirEmoji} <b>${symbol}</b> · <b>${orderLabel}</b> (${targetStyle} · Sesi ${info.session})`,
    newsBadge ? `📰 <b>${newsBadge}</b>` : '',
    ``,
    `🎯 Entry : <code>${__tgFmtPrice(sg.entry, symbol)}</code>`,
    `🛑 SL    : <code>${__tgFmtPrice(sg.sl, symbol)}</code>`,
    `✅ TP 1  : <code>${__tgFmtPrice(sg.tp1, symbol)}</code>`,
    `✅ TP 2  : <code>${__tgFmtPrice(sg.tp2, symbol)}</code>`,
    `✅ TP 3  : <code>${__tgFmtPrice(sg.tp3, symbol)}</code>`,
    reasonText ? `\n📝 <i>${reasonText}</i>` : '',
    `\n📊 ${quotaLine} · <i>Jaga MM</i>`,
  ].filter(Boolean).join('\n');

  const sent = await __tgApi(token, 'sendMessage', { chat_id: chatId, parse_mode: 'HTML', text });
  if (sent && sent.ok && sent.result && sent.result.message_id) {
    await __tgKvSet(dayKey, dayCount + 1, 172800);
    if (info.isWeekend || targetStyle === 'Scalping') await __tgKvSet(qKey, sentSess + 1, 172800);
    else await __tgKvSet(intraKey, sentIntra + 1, 172800);
    await __tgKvSet(lastKey, Date.now(), 43200);
    activeList.push({
      id: `${symbol}_${targetStyle}_${Date.now()}`,
      symbol,
      style: targetStyle,
      signal: sg.signal,
      orderType: sg.orderType || 'LIMIT',
      entry: Number(sg.entry),
      sl: Number(sg.sl),
      tp1: Number(sg.tp1),
      tp2: Number(sg.tp2),
      tp3: Number(sg.tp3),
      message_id: sent.result.message_id,
      status: sg.orderType === 'NOW' ? 'RUNNING' : 'PENDING',
      ts: Date.now(),
    });
    await __tgKvSet(__TG_ACTIVE_KEY, activeList.slice(-20), 604800);
  }
}
