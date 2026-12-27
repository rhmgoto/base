"use strict";
const fs=require("node:fs"),assert=require("node:assert/strict"),E=require("../audit35/engine"),cp=require("child_process");
const base=f=>cp.execFileSync("git",["show","42008cc:"+f],{encoding:"utf8",maxBuffer:4e6}).replaceAll("\r","");
function run({classic}){
 const a=window.battingAnalyzer, rows=[];
 const raw=resolveSwingResult,build=buildBattedBall;
 let state,flight;
 resolveSwingResult=(c,classicFlight)=>{
   const r=raw(c,classicFlight);
   state=[c.isContact,c.timingScore,c.sweetSpotScore,c.zoneScore,c.barrelScore,c.swingTiming?.relief,r.battedProfile?.unifiedQuality];
   return r
 };
 const foul=createFoulBattedBall;
 buildBattedBall=(...args)=>capture(build(...args));
 createFoulBattedBall=(...args)=>{
   const first=flight, result=foul(...args);
   flight=first;
   return capture(result)
 };
 function capture(f){
   // The preview follows the live call in a comparison. Capture the first one only.
   flight??=[f.trajectory,f.launchAngleDegrees,f.exitSpeedKmh,f.maxHeightMeters,f.flightDistanceMeters,f.ballTime,f.direction.x,f.direction.y,f.fenceOver];
   return f
 };
 function simulate(settings){
   state=flight=null;
   const u=a.runTrial(settings),p=u.pitch;
   return {state,flight,message:u.final,trace:u.trace,comparison:p?.comparison,kind:p?.result?.kind}
 }
 for(const side of ['L','R'])for(const [meet,power] of [[5,5],[6,7],[9,4],[10,10]])for(const [method,dx,delay] of [['strong',0,-165],['strong',0,-175],['strong',0,-160],['strong',51.89,-175],['strong',-51.89,-185],['bunt',0,-180],['grounder',0,-165],['weak',0,-165],['strong',-88,40]]){
   const s={seed:32008+rows.length*1711,observe:true,exact:true,trace:true,side,pitchType:'normal',speed:145,curve:0,batterId:'otani',pitcherId:'shohei',meet,power,position:meet>=9?'initial':'back',method,course:'x',targetX:640+dx*(side==='R'?1:-1),dt:5,delay};
   const r=simulate({...s,mode:classic?'stage4':'classic4'});
   const zones=simulate({...s,mode:'compare4'});
   const record={old:r.flight,state:r.state,label:r.message,kind:r.kind,zonePair:zones.comparison?.stage4?.quality,stage3:zones.comparison?.stage3?.quality};
   if(!classic){
     const l=simulate({...s,mode:'stage4'}),off=simulate({...s,mode:'stage4',observe:false}),compare=simulate({...s,mode:'compareArc'});
     for(const p of [off,compare])for(const prop of ['flight','trace','message'])assert.deepEqual(p[prop],l[prop],prop+' '+rows.length);
     assert.deepEqual(l.state,r.state);
     if(compare.comparison){
       const {stage4,stage4b}=compare.comparison;
       assert.equal(stage4.quality,stage4b.quality);
       if(l.flight&&r.flight){
        for(const [sample,f] of [[stage4,r.flight],[stage4b,l.flight]]){
         assert.deepEqual([sample.flight.trajectory,sample.flight.launchAngleDegrees,sample.flight.exitSpeedKmh,sample.flight.maxHeightMeters,sample.flight.flightDistanceMeters,sample.flight.ballTime],f.slice(0,6))
        }
       }
     }
     if(method!=='strong')assert.deepEqual(l.flight,r.flight);
   }
   rows.push(record);
 }
 return rows;
}
const before=E.simulate(base('batting-analyzer.js'),run,{classic:true},()=>base("script.js"));
const after=E.simulate(E.read('batting-analyzer.js'),run,{classic:false});
assert.deepEqual(before,after);
console.log('classic, comparison, physical flight, analyzer, contact and pitch parity',after.length);
const code=E.read('tests/stage4/records.js').replace('for(const old of [true,false])','for(const old of [false])').replace('require("./scenes")','require("../stage4/scenes")').replace('"docs/stage4/"','"docs/stage4b/"');
new Function('require',code)(require);

