'use strict';
const E=require('../audit35/engine');
const assert=require('node:assert/strict');
function test({observe}){
 const output=[];
 const t=ms=>swingTimingScore(ms,battingTiming.cpu);
 const random=Math.random;
 Math.random=()=>{throw Error('randomness in timing gate')};
 for(const side of ['L','R']){
  activeBatterSide=side;
  for(const dx of [-80,-52,-40,-25,-1,0,1,25,40,52,80]){
   const adj=(e,d)=>getCourseTimingAdjustment(field.plateX+(side==='R'?dx:-dx),e,t(e),d);
   for(const d of [-2,-.1,0,.05,.1,.2,.25,1]){
    let prev=1;
    for(let u=0;u<=1000;u++){
     const e=u*.1*(dx<0?-1:1);
     const a=adj(e,d);
     assert.equal(a.tq,t(e));
     assert(a.gz>=a.gb&&a.gz<=1&&a.gz<=prev+1e-12);
     assert(a.w>=battingTiming.cpu.justMs&&a.w<=battingTiming.cpu.justMs+courseTimingTuning.maxBonusMs);
     assert(prev-a.gz<.021);
     prev=a.gz;
     assert.equal(adj(-e,d).gz,a.gb);
     if(!dx||d>=.2||u>=500||u<=120)assert.equal(a.gb,a.gz);
     if(Math.abs(dx)>=52&&d<=0&&u===290)assert(a.gz>.38);
     assert.equal(contactZoneRelief(t(e),.88,.2,d,0,a.gz),0);
     assert.equal(contactZoneRelief(t(e),1,.2,d,1,a.gz),0);
    }
   }
  }
 }
 Math.random=random;
 let event,accepted=0;
 const capture=buildBattedBall;
 buildBattedBall=(...args)=>{
  const b=capture(...args);
  event=[b.direction,b.exitSpeedKmh,b.launchAngleDegrees,b.trajectory,b.target];
  return b;
 };
 const resolve=resolveSwingResult;
 resolveSwingResult=(c,...args)=>{
  if(getCurrentSwingType()!=='strong')assert(!c.swingTiming?.course);
  if(c.swingTiming?.course){
   const a=c.swingTiming.course;
   assert.equal(c.timingScore,a.tq);
   assert.equal(c.timeDiff,c.swingTiming.error);
   if(a.gz>a.gb)accepted++;
  }
  return resolve(c,...args);
 };
 // Keep the old wide targets and exercise both edges of the current plate.
 const edge=getHomePlateEdgeXAtY(field.plateY,1)-field.plateX+getPitchRadius('normal');
 for(const side of ['L','R'])for(const method of ['strong','weak','grounder','bunt'])for(const dx of [-52,-edge,0,edge,52])for(const e of [-30,0,30]){
  event=null;
  const u=window.battingAnalyzer.runTrial({observe,exact:true,mode:'stage4',pitchType:'normal',speed:145,curve:0,meet:5,power:5,position:dx<0?'away':dx>0?'near':'initial',course:'x',targetX:field.plateX+dx*(side==='R'?1:-1),batterId:'otani',pitcherId:'shohei',method,side,delay:-swingTimeAtProgress(.56)+e,seed:946111,dt:5,trace:true});
  output.push(event);
 }
 assert(accepted>0);
 return {accepted,output};
}
const run=observe=>E.simulate(E.read('batting-analyzer.js'),test,{observe});
const r=run(true);
assert.deepEqual(run(false),r);
console.log('4-D.3 timing gates, symmetry, F8 parity',r.output.length,r.accepted);
