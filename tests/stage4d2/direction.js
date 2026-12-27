'use strict';
const E=require('../audit35/engine'),fs=require('node:fs');
const trial=enabled=>E.simulate(E.read('batting-analyzer.js'),function({enabled}){
 const results=[];
 const angle=v=>Math.atan2(v.x,-v.y)*180/Math.PI;
 const unit=v=>assert(Math.abs(Math.hypot(v.x,v.y)-1)<1e-12);
 let max=0;
 for(let e=-120;e<=120;e+=.1){
   activeBatterSide='R';
   const a=getBasicSprayAngle(e),delta=getBasicSprayAngle(e+1)-a;
   assert(delta>0&&delta<1);max=Math.max(max,delta);
   activeBatterSide='L';assert.equal(a,-getBasicSprayAngle(e));
 }
 const old=Math.random;
 const raw=[],n=500;
 for(const m of [2,3,5,6,8,10])for(const t of [.05,.3,.4,.55,.7,.8,.95])for(const e of [-30,0,30]){
   const {score,region}=sweetSpotAt(t,sweetSpotBounds(m));
   activeBatterSide='R';
   let seed=448884,draws=0,sum=0,within=0;
   Math.random=()=>{draws++;return (seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296};
   for(let j=0;j<n;j++){
     const v=getPhysicsHitDirection(e/260,.2,20,score);unit(v);
     const d=Math.abs(angle(v)-getBasicSprayAngle(e));
     sum+=d;within+=+(d<=5);
   }
   raw.push([m,t,e,region,score,getSprayScale(score),sum/n,within/n,draws]);
 }
 for(const e of [-80,-30,-20.81,-20.79,0,20.79,20.81,30,80]){
   for(const u of [.2,.8]){
     let calls=0;Math.random=()=>{calls++;return u};
     unit(getPhysicsHitDirection(e/260,.4,21,null));const count=calls;calls=0;
     const base=getPhysicsHitDirection(e/260,.4,21,.83);unit(base);assert.equal(calls,count);
     const candidate={x:.6,y:-.8};
     for(const stage of ['kind','line','fly']){
       const p={preserveUnifiedDirection:true,directionSweet:.83};
       unit(blendSprayDirection(base,candidate,p,stage));
       for(const ex of [{isBunt:true},{isFoul:true},{preserveUnifiedDirection:false}])
         assert.equal(blendSprayDirection(base,candidate,{...p,...ex},stage),candidate);
     }
   }
 }
 Math.random=old;
 let event;
 const create=buildBattedBall;
 buildBattedBall=(...args)=>{
   const b=create(...args);
   unit(b.direction);
   event=[b.direction,b.exitSpeedKmh,b.launchAngleDegrees,b.trajectory,b.target];
   return b;
 };
 let checks=0,measured=0;
 for(const method of ['strong','grounder','weak','bunt'])for(const side of ['L','R'])for(const delay of [-190,-160,-130])for(const seed of [19837,946111,424325]){
  const run=observe=>{
   event=null;
   const u=window.battingAnalyzer.runTrial({observe,exact:true,mode:'stage4',pitchType:'normal',speed:145,curve:0,meet:5,power:5,position:'initial',course:'middle',batterId:'otani',pitcherId:'shohei',method,side,delay,seed,dt:5,trace:true});
   if(observe&&u.pitch?.spray&&u.pitch.flight){
     assert.notEqual(method,'bunt');measured++;
     assert(Math.abs(u.pitch.spray.base-getBasicSprayAngle(u.pitch.contact.timeDiff))<1e-8);
   }
   assert.notEqual(gamePhase,'defense');
   return {trace:u.trace,event,final:u.final,actual:u.actualDelay};
  };
  results.push(run(enabled));checks++;
 }
 if(enabled)assert(measured>=20);
 return {raw,checks,max,measured,results};
},{enabled});
const result=trial(true),control=trial(false);
for(let i=0;i<result.results.length;i++) require('node:assert/strict').deepEqual(result.results[i],control.results[i]);
delete result.results;
const {raw,...summary}=result;
console.log(summary);
if(process.argv.includes('--save')){
 fs.writeFileSync('docs/stage4d2/axis.csv',['M,t,e,region,S,scale,meanAbs,within5,draws',...raw.map(row=>row.join(','))].join('\n')+'\n');
 fs.writeFileSync('docs/stage4d2/regression.json',JSON.stringify(summary));
}
