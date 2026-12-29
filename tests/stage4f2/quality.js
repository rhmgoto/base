'use strict';
const E=require('../audit35/engine'),cp=require('node:child_process'),assert=require('node:assert/strict');
const ref='2feefd2a8d556757cf769b24bb31f29655cbc6a6';
const old=cp.execFileSync('git',['show',ref+':script.js'],{encoding:'utf8',maxBuffer:4000000});
const ui=E.read('batting-analyzer.js');
const cases=require('./grid').plans().filter(r=>r.slot%71===0||r.slot===13954||r.slot===382);
function check({cases,key}){
 const out=[];
 for(const a of cases){
  const u=window.battingAnalyzer.runTrial({...a,batterId:a.P===19?'bonds':'otani',pitcherId:'shohei',course:'x',mode:'stage4',meet:a.M,power:a.P,dt:5,observe:true,exact:true,delay:a.e-131.25,rewardPair:key});
  const p=u.pitch;
  const actual={slot:a.slot,label:p.result.label,q:p.unified?.quality,f:p.flight};
  const pair=p.rewardPair, preview=pair?.preview;
  let other;
  if(pair){
   assert.equal(pair.key,key);
   // The extended-reach foul can now stop only one branch before the Q draw.
   if(pair.live.unified&&preview.unified)assert.equal(pair.live.unified.before,preview.unified.before);
   else if(!!pair.live.unified!==!!preview.unified)assert.equal(preview.label,hitLabels.foul);
   assert.equal(pair.live.unified?.quality,p.unified?.quality);
   other={slot:a.slot,label:preview.label,q:preview.unified?.quality};
   if(preview.flight){
    const {fenceHeight,...f}=preview.flight;
    other.f=f;
   }
  }
  out.push({live:{actual,final:u.final,end:p.final,grade:p.display,delay:u.actualDelay},other});
 }
 return out;
}
const run=(key,source)=>E.simulate(ui,check,{cases,key},s=>source||s);
// The F.2 panel compares rewards on the same contact. Keep the original
// historical comparison on the pre-F.3 sweep, then verify the live sweep.
const live=run(null), original=run(null,old);
const src=E.read('script.js');
const reward=(s,key)=>E.replace(s,'const defaultReward = "final";','const defaultReward = "'+key+'";');
const historical=run(null,reward(E.replace(src,'const impactPreset = "final";','const impactPreset = "base";'),'before'));
// Compare full flight coordinates with the corresponding park dimensions.
const pinned=ref=>cp.execFileSync('git',['show',ref+':script.js'],{encoding:'utf8',maxBuffer:4000000}).replaceAll('\r','');
const beforeExpansion=run(null,reward(pinned('d531f96'),'before'));
const updatedPark=run(null,reward(E.replace(pinned('12a2407'),'const impactPreset = "final";','const impactPreset = "base";'),'before'));
assert.deepStrictEqual(beforeExpansion.map(r=>r.live.actual),original.map(r=>r.live.actual));
assert.deepStrictEqual(historical.map(r=>r.live.actual),updatedPark.map(r=>r.live.actual));
assert.deepStrictEqual(historical.map(r=>r.live.actual.q),original.map(r=>r.live.actual.q));
for(const key of ['before','A','B','C','D']){
 const paired=run(key),single=run(null,reward(src,key));
 let n=0;
 paired.forEach(({live:actual,other},i)=>{
  assert.deepStrictEqual(actual,live[i].live);
  if(!other)return;
  assert.deepStrictEqual(other,single[i].live.actual);
  n++;
 });
 assert(n>150);
 console.log(key,n,'paired contacts,',live.length,'unchanged live results');
}
