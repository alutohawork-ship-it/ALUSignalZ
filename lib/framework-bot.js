// lib/framework-bot.js — Smart Sniper Scalper (Support Custom RR)
export function runScalperBot(ctx, data, userConfig = {}) {
  const cfg = {
    executionMode: userConfig.executionMode || 'LIMIT',
    session: userConfig.session || 'LONDON_NY',
    rrRatio: parseFloat(userConfig.rrRatio) || 1.5, // <-- Ambil RR dari user
    ...userConfig
  };

  if (!data.m1 || data.m1.length < 15 || !data.m5 || data.m5.length < 15) {
    return { ok: false, reason: 'Data M1/M5 belum cukup.' };
  }

  // Filter Sesi
  const utcHour = new Date().getUTCHours();
  if (cfg.session !== 'ALL') {
    const isLondonOrNY = utcHour >= 7 && utcHour <= 20;
    if (!isLondonOrNY) return { ok: false, reason: 'Di luar Sesi London/NY.' };
  }

  const m1 = data.m1;
  const m5 = data.m5;
  const lastM1 = m1[m1.length - 1];
  const prevM1 = m1[m1.length - 2];
  
  const tr1 = m1.map((c, i) => i === 0 ? c.h - c.l : Math.max(c.h - c.l, Math.abs(c.h - m1[i-1].c), Math.abs(c.l - m1[i-1].c)));
  const atr1 = tr1.slice(-14).reduce((a, b) => a + b, 0) / 14;

  const lookbackM5 = m5.slice(-12);
  const m5SwingHigh = Math.max(...lookbackM5.map(c => c.h));
  const m5SwingLow = Math.min(...lookbackM5.map(c => c.l));
  
  const body1 = Math.abs(lastM1.c - lastM1.o);
  const isBullPin = (lastM1.c > lastM1.o) && ((Math.min(lastM1.o, lastM1.c) - lastM1.l) > body1 * 1.5);
  const isBearPin = (lastM1.c < lastM1.o) && ((lastM1.h - Math.max(lastM1.o, lastM1.c)) > body1 * 1.5);

  let signal = 'NONE', setup = '', orderType = 'MARKET', entry = ctx.price, sl = 0;

  const sweepLow = lastM1.l <= m5SwingLow || prevM1.l <= m5SwingLow;
  const sweepHigh = lastM1.h >= m5SwingHigh || prevM1.h >= m5SwingHigh;

  if (sweepLow && isBullPin) {
    signal = 'BUY'; setup = 'M5 Sweep Low + M1 Pin';
    sl = Math.min(lastM1.l, prevM1.l) - (0.2 * atr1);
    
    if (cfg.executionMode === 'LIMIT') {
      orderType = 'LIMIT';
      entry = lastM1.l + (body1 * 0.5);
      setup += ' (Sniper)';
    } else {
      orderType = 'MARKET';
      setup += ' (Agresif)';
    }
  }

  if (sweepHigh && isBearPin) {
    signal = 'SELL'; setup = 'M5 Sweep High + M1 Pin';
    sl = Math.max(lastM1.h, prevM1.h) + (0.2 * atr1);
    
    if (cfg.executionMode === 'LIMIT') {
      orderType = 'LIMIT';
      entry = lastM1.h - (body1 * 0.5);
      setup += ' (Sniper)';
    } else {
      orderType = 'MARKET';
      setup += ' (Agresif)';
    }
  }

  if (signal === 'NONE') return { ok: false, reason: 'Menunggu setup Sweep.' };

  const dir = signal === 'BUY' ? 1 : -1;
  const slDist = Math.abs(entry - sl);
  
  // Hitung TP berdasarkan RR dari user
  const tp1 = entry + (dir * slDist * cfg.rrRatio);
  const tp2 = entry + (dir * slDist * (cfg.rrRatio + 0.5));
  const tp3 = entry + (dir * slDist * (cfg.rrRatio + 1.0));
  
  const f = ctx.f;

  const thinking = [
    `Mode: ${cfg.executionMode === 'MARKET' ? 'Agresif (Now)' : 'Konservatif (Sniper)'} | RR 1:${cfg.rrRatio}`,
    `M5: Sweep ${signal === 'BUY' ? 'Low' : 'High'} terdeteksi.`,
    `M1: Rejection valid (Pin).`,
    `Eksekusi: ${orderType} di ${f(entry)}.`,
    `SL: ${f(sl)} | TP1: ${f(tp1)} (RR 1:${cfg.rrRatio})`
  ];

  return {
    ok: true, signal, orderType, entry: f(entry), sl: f(sl), tp1: f(tp1), tp2: f(tp2), tp3: f(tp3),
    conviction: 90, setup, reason: setup, reasonEn: setup, thinking_steps: thinking
  };
}
