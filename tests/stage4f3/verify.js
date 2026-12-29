'use strict';
// Ensure F8's old calculation matches a fresh game loaded from the pinned revision.
const assert=require('node:assert/strict'), cp=require('node:child_process'), E=require('../audit35/engine');
const old=cp.execFileSync('git',['show','d531f9641cdcc752bd93a55e7c1de34dfcbc0bee:script.js'],{encoding:'utf8',maxBuffer:4000000});
const ui=E.replace(E.replace(E.read('batting-analyzer.js'),'priorImpact=worker && settings.impactVersion','priorImpact=settings.impactVersion'),
 'priorStrike=worker && settings.impactVersion','priorStrike=settings.impactVersion');
function compare(version){
 const out=[];
 const resolve=resolveSwingResult;
 let calls;
 resolveSwingResult=(...args)=>{
   assert.equal(++calls,1);
   return resolve(...args);
 };
 for(const side of ['R','L'])for(const offset of [0,-25,25,46,74])for(const delay of [-191,-146,-123,-111,-96.2,-91.2,-81,-64,-38]){
   calls=0;
   const rand=Math.random;
   const u=window.battingAnalyzer.runTrial({observe:true,mode:'stage4',pitchType:'normal',speed:150,curve:0,
     batterId:'otani',pitcherId:'shohei',meet:5,power:5,position:'initial',course:'x',side,exact:true,method:'strong',
     targetX:640+offset*(side==='R'?1:-1),dt:tickMs,delay,seed:346111,impactVersion:version});
   assert.equal(Math.random,rand);
   const p=u.pitch,c=p.contact;
   assert.equal(!!c,!!calls);
   if(c)assert(c.progress<=maxRegularSwingContactProgress && c.nearest.distance<=c.contactRange+1e-6);
   if(offset===25&&delay===-91.2)assert.equal(getSwingExecutionGrade(c).score,version==='4-F.2'?60:96);
   out.push([u.actualDelay,c?.x,c?.y,c?.timeDiff,c?.progress,c?.timingScore,c?.sweetSpotScore,c?.barrelScore,
     c?.zoneScore,p.unified?.quality,p.result.label,p.result.kind,p.flight?.exitSpeedKmh,p.flight?.launchAngleDegrees,
     p.flight?.flightDistanceMeters,p.fieldFoul,u.final]);
 }
 return out;
}
const run=(version,src)=>E.simulate(ui,compare,version,s=>src||s);
const initial=run('4-F.2',old), prior=run('4-F.2');
// Compare the original contact and Q, then validate the full flight and
// defensive result against the pre-F.4 build with the same expanded park.
const expanded=cp.execFileSync('git',['show','12a2407:script.js'],{encoding:'utf8',maxBuffer:4000000});
assert.deepEqual(prior.map(r=>r.slice(0,10)),initial.map(r=>r.slice(0,10)));
assert.deepEqual(prior,run('4-F.2',expanded));
const live=run('4-F.3');
assert.deepEqual(live,run('4-F.3',expanded));
assert.deepEqual(live,run('4-F.3'));
console.log(live.length,'F8 input pairs matched pinned script, no repeated contacts or follow-through');
