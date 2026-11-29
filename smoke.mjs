process.env.OPENAI_API_KEY='sk-test'; process.env.QWEN_MANUAL_API_KEY='';
const now = Date.now();
const MS={m1:6e4,m5:3e5,m15:9e5,m30:18e5,h1:36e5,h4:144e5,d1:864e5};
// deret harga: tren naik lalu koreksi kecil (pola HH/HL)
function series(tf, n, start){ const out=[]; let c=start; const ms=MS[tf]; for(let i=0;i<n;i++){ const cyc=i%5; const o=c; c = cyc<3 ? c+ (tf==='d1'?20:tf==='h4'?6:tf==='h1'?3:tf==='m30'?1.5:tf==='m15'?0.8:tf==='m5'?0.35:0.12) : c-(tf==='d1'?8:tf==='h4'?2.5:tf==='h1'?1.2:tf==='m30'?0.6:tf==='m15'?0.3:tf==='m5'?0.15:0.05);
  const w=(c>=o?1:0.5)*(tf==='d1'?6:tf==='h4'?2:tf==='h1'?1:tf==='m30'?0.5:tf==='m15'?0.3:tf==='m5'?0.15:0.06);
  out.push({t: Math.floor((now - (n-i+1)*ms)/1000), o, h:Math.max(o,c)+w, l:Math.min(o,c)-w, c}); } return out; }
const candles={ m1:series('m1',200,3650), m5:series('m5',200,3650), m15:series('m15',200,3640), m30:series('m30',200,3620), h1:series('h1',200,3600), h4:series('h4',200,3500), d1:series('d1',200,3300) };
const price = candles.m1[candles.m1.length-1].c + 0.05;
// Fetch palsu: AI vision mengembalikan sinyal BUY LIMIT di dekat harga
let aiCalls=0;
globalThis.fetch = async (url, opt={}) => {
  if (String(url).includes('chat/completions')) {
    aiCalls++;
    const sig = { signal:'BUY', orderType:'LIMIT', entry: +(price-1.2).toFixed(2), sl: +(price-4).toFixed(2), zoneLow:+(price-2).toFixed(2), zoneHigh:+(price-0.5).toFixed(2), setup:'Kontinuitas Pullback', conviction:62, perPanel:['HTF: bullish','MTF: bullish','LTF: pullback'], reason:'Uji hybrid.', reasonEn:'Hybrid test.' };
    return new Response(JSON.stringify({choices:[{message:{content:JSON.stringify(sig)}}]}), {status:200});
  }
  return new Response('{}', {status:404});
};
const { default: handler } = await import('./api/generate.js');
const mk=()=>({code:200,body:null,status(c){this.code=c;return this;},json(b){this.body=b;return this;},setHeader(){},headersSent:false,end(){return this;}});
const run=async(b)=>{const r=mk(); await handler({method:'POST',body:b},r); return r;};
const r = await run({ email:'a@b.c', symbol:'XAUUSD', style:'Scalping', price, candles, lang:'id' });
const s=r.body.signal||{}; const d=r.body.diag||{};
console.log('HTTP', r.code, '| ok', r.body.ok, '| reason', r.body.reason||'-');
console.log('status', s.status, s.signal, s.orderType, '| entry', s.entry, 'sl', s.sl, 'tp1..3', s.tp1, s.tp2, s.tp3);
console.log('hybrid', s.hybrid, '| vision', d.vision, '| conviction', d.conviction, '| setup', d.setup, '| scenario', d.scenario);
console.log('ai calls', aiCalls, '| version', d.version);
console.log('ltf/steps:', (s.checklist||[]).slice(0,12).join(' || ').slice(0,600));
