'use strict';
// Keep the park, field and throwing rules common to both versions in the comparison.
const E=require('../audit35/engine'),cp=require('node:child_process'),assert=require('node:assert/strict');
const base=cp.execFileSync('git',['show','12a2407:script.js'],{encoding:'utf8',maxBuffer:4000000}).replaceAll('\r','');
const ui=E.replace(E.replace(E.read('batting-analyzer.js'),'priorStrike=worker && settings.impactVersion','priorStrike=settings.impactVersion'),'priorImpact=worker && settings.impactVersion','priorImpact=settings.impactVersion');
function play(version) {
 const out=[];
 for(const side of ['L','R'])for(const offset of [-74,-52,-46,-40,-36,0,25,36,46,49,74])for(const delay of [-191,-135,-123,-111,-96.2,-91.2,-81,-64,-38]){
   const rand=Math.random;
   const u=window.battingAnalyzer.runTrial({observe:true,mode:'stage4',pitchType:'normal',speed:150,curve:0,
     batterId:'otani',pitcherId:'shohei',meet:5,power:5,position:'initial',course:'x',side,exact:true,method:'strong',
     targetX:640+offset*(side==='R'?1:-1),dt:tickMs,delay,seed:346111,impactVersion:version});
   assert.equal(Math.random,rand);
   const p=u.pitch,c=p.contact;
   if(c)assert(c.progress<=maxRegularSwingContactProgress && c.nearest.distance<=c.contactRange+1e-6);
   out.push([u.actualDelay,c?.x,c?.y,c?.timeDiff,c?.progress,c?.timingScore,c?.sweetSpotScore,c?.barrelScore,
     c?.zoneScore,p.unified?.quality,p.result.label,p.result.kind,p.flight,p.fieldFoul,u.final]);
 }
 return out;
}
const run=(version,src)=>E.simulate(ui,play,version,s=>src||s);
for(const v of ['4-F.2','4-F.3']){
 const old=run(v,base);
 assert.deepEqual(run(v),old);
 console.log(v,old.length,'isolated trials matched 12a2407');
}
const now=run('4-F.4'),old=run('4-F.3');
assert.deepEqual(now,run('4-F.4'));
assert.deepEqual(now.map(r=>r.slice(0,9)),old.map(r=>r.slice(0,9)));
assert(now.some((r,i)=>r[9]!==old[i][9]));
