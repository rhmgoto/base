'use strict';
const E=require('../audit35/engine');
const assert=require('node:assert/strict');
function test({observe}){
 const list=[],plate=getHomePlatePoints(),base=field.plateY;
 const original=findBestSwingContact;
 findBestSwingContact=()=>{
   const hit=original();
   if(hit)assert(hit.swingProgress<=maxRegularSwingContactProgress);
   return hit;
 };
 for(const side of ['R','L'])for(const meet of [1,5,10])for(const speed of [150,160]){
   const take=(old,method='take',comparePractice=true)=>{
     const row=window.battingAnalyzer.runTrial({observe,exact:true,mode:'stage4',pitchType:'normal',speed,meet,power:5,position:'near',course:'x',
       pitcherX:640,targetX:640+(side==='R'?1:-1)*51.889313387696,comparePractice,difficulty:old?'previous':'current',
       batterId:'otani',pitcherId:'shohei',method,side,delay:-132.5,seed:946111,dt:5,trace:true});
     const poly=getGoodContactZonePoints(),center=getBattingZoneCenter(poly);
     assert.deepEqual(plate,getHomePlatePoints());
     assert(Math.abs(center.y-base+field.plateScale*2/3)<1e-8);
     assert.equal(usePreviousBatting,old&&comparePractice);
     assert(row.trace.every(t=>t.slice(0,6).every(Number.isFinite)));
     assert.equal(row.actualSpeed,speed);
     return {poly,trace:row.trace,frames:pitchTravelFrames(pitchTypes.normal,168,speed)};
   };
   const a=take(true),b=take(false);
   assert(Math.abs(a.frames/b.frames-.95)<1e-12);
   assert(Math.abs(a.poly[0].y-b.poly[0].y-4*field.plateScale)<1e-8);
   assert.equal(a.poly[3].y,b.poly[3].y);
   for(const j of [0,3])assert(Math.abs((b.poly[j].x-640)/(a.poly[j].x-640)-1.05)<1e-10);
   const standard=take(true,'take',false);
   assert.deepEqual(standard.poly,b.poly);
   assert(Math.abs(b.frames/standard.frames-.95)<1e-12);
   list.push(take(true,'strong').trace,take(false,'strong').trace);
 }
 return list;
}
const run=observe=>E.simulate(E.read('batting-analyzer.js'),test,{observe});
assert.deepEqual(run(true),run(false));
console.log('4-D.3.5 zone, speed, practice isolation and F8 parity passed');
