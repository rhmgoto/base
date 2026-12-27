'use strict';
const E=require('../audit35/engine');
module.exports=(source,job,emit,part,n)=>{
 if(job==='verifyFresh')job='fresh';
 const craft=job==='craft';
 const roster=job==='roster'||craft;if(roster)job='clubs';
 const total=craft?20:job==='clubs'?120:job==='small'?20:320;
 let g=require('../stage4b/league')(E.read('tests/audit35/games.js'),job==='freshcpu'?'fresh':job);
 if(craft)g=E.replace(g,'[125,3,3,3]','[131,6,10,9]');
 if(roster)g=g.replace('    args.setup?.(i);','    setMatchup();args.setup?.(i);');
 if(job==='small')g=g.replaceAll('357000+pair','689500+pair');
 g=E.replace(g,'const r=oldResolve(c);','audit={};const r=oldResolve(c);if(last)Object.assign(last,audit,{T:c.timingScore,display:getSwingExecutionGrade(c)?.rank,plus:c.swingTiming?.relief,arc:+!!r.battedProfile?.driveArc,lift:r.battedProfile?.liftGrade,edge:c.swingTiming?.edge,swingMode:c.swingTiming?"full":"other",rescue:c.contactRescueUse,side:activeBatterSide});');
 g=E.replace(g,'outcome:a?.result','...a?.observed,outcome:a?.result');
 g=E.replace(g,'scores:g.scores,players:', 'sequence:g.plays.map(p=>p.after?.scores).filter(Boolean),scores:g.scores,players:');
 const handler={...E,writer:()=>emit,read:f=>f==='game-records.js'?E.replace(E.read(f),'if(isBall&&outCount>throwOuts.length){','if(isBall){play.observed={role:d.chosenFielder?.role,caught:outCount>throwOuts.length,tag:play.tags}}\n    if(isBall&&outCount>throwOuts.length){'):E.read(f),simulate:(ext,fn,args,transform)=>E.simulate(ext,fn,args,()=>transform('let audit={};\n'+source))};
 new Function("require","process",g)(id=>id==="./engine"?handler:require(id),{argv:['node','games','live',String(Math.floor(total*(part+1)/n)-Math.floor(total*part/n)),String((job==='prior'?320:craft?100:0)+Math.floor(total*part/n))]});
};

