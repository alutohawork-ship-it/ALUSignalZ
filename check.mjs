const need = {
 './lib/access.js':['checkAccess','markTrialBotUsed'],'./lib/bot-ict.js':['planBot'],'./lib/bot_3candle.js':['runBotSma'],
 './lib/session.js':['sessionOf','asianRange','asianSweep','sessionScore','volatilityRegime'],
 './lib/liquidity.js':['findPools','sweepVsBreak','doubleSweep','nearestDraw','slBeyondPool'],
 './lib/framework-manual.js':['resolveBias','counterGuard','adjustConviction','counterExpiry','nearestWall'],
 './lib/risk-atr.js':['atrSanity','calcSL'],
 './lib/tp-final.js':['TP_PLAN','planTPs','repairTPs','coupleZone','buildChart'],
 './lib/scenarios.js':['SCENARIOS','detectScenario','decideOrderType','cancelTolerance'],
 './lib/reason.js':['buildReason'],'./lib/ltf-dynamic.js':['monitorLTFStructure','calculatePreciseSL','LTF_TF'],
 './lib/chart-render.js':['renderSignalChart'] };
let bad=0;
for (const [f,names] of Object.entries(need)) { try { const m=await import(f); for (const n of names) if(!(n in m)){ console.log('MISSING',f,n); bad++; } } catch(e){ console.log('LOAD FAIL',f,e.message); bad++; } }
const g = await import('./api/generate.js');
console.log(bad ? bad+' masalah' : 'IMPOR SEMUA OK; handler:', typeof g.default);
