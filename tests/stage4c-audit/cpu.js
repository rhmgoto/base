'use strict';
const E=require('../audit35/engine');
module.exports=(source,job,emit)=>{
 let g=require('../stage4b/league')(E.read('tests/audit35/games.js'),job==='freshcpu'?'fresh':job);
 if(source.includes('const alternate=(()=>{'))g=E.replace(g,'  const presets=[','  Math.random.fork=()=>{let state=rng;return ()=>((state=(Math.imul(1664525,state)+1013904223)>>>0)/4294967296)};\n  const presets=[');
 g=E.replace(g,'const r=oldResolve(c);','audit={};const r=oldResolve(c);if(last)Object.assign(last,audit,{swingMode:c.swingTiming?"full":"other",rescue:c.contactRescueUse,side:activeBatterSide});');
 g=E.replace(g,'outcome:a?.result','...a?.observed,outcome:a?.result');
 g=E.replace(g,'scores:g.scores,players:', 'sequence:g.plays.map(p=>p.after?.scores).filter(Boolean),scores:g.scores,players:');
 const handler={...E,writer:()=>emit,read:f=>f==='game-records.js'?E.replace(E.read(f),'if(isBall&&outCount>throwOuts.length){','if(isBall){play.observed={role:d.chosenFielder?.role,caught:outCount>throwOuts.length,tag:play.tags}}\n    if(isBall&&outCount>throwOuts.length){'):E.read(f),simulate:(ext,fn,args,transform)=>E.simulate(ext,fn,args,()=>transform('let audit={};\n'+source))};
 new Function("require","process",g)(id=>id==="./engine"?handler:require(id),{argv:['node','games','live',String(job==='clubs'?120:job==='small'?40:320),'0']});
};
