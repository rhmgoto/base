'use strict';
// Verify every differing drift by rerunning the exact input. Keep production RNG intact.
const fs=require('node:fs'),assert=require('node:assert/strict');
const E=require('../audit35/engine'),source=require('./source'),plans=require('./plans'),grid=require('./grid');
const history=['job,index,seed,oldAngle,newAngle,oldOpen,newOpen,oldDraws,newDraws,firstDraw'];
const region=s=>s.slice(s.indexOf('function getBasicSprayAngle('),s.indexOf('function getPhysicsHitDirection('))+s.slice(s.indexOf('function getPhysicsHitDirection(')).split('\n}')[0];
assert.equal(region(source('BASE')),region(source('live')));
function trace(job,ids,v,ref){
 let code=E.replace(source(v),'  const direction = getPhysicsHitDirection(timingPull, spin, launchAngle,',`
  const beforeSpray=a.beforeSpray=Math.random;
  a.draws=[];a.launch=launchAngle;
  Math.random=()=>{const z=beforeSpray();a.draws.push(z);return z};
  const direction = getPhysicsHitDirection(timingPull, spin, launchAngle,`);
 code=E.replace(code,'  if (sweet != null) return getScatteredDirection','  a.openValue=openGrassDrift;Math.random=a.beforeSpray;\n  if (sweet != null) return getScatteredDirection');
 const rows=plans(job),result=[];
 grid(code,ids.map(j=>rows[j]),r=>result.push(r));
 result.forEach((r,i)=>assert.equal(r.afterNoise,ref[ids[i]].afterNoise));
 return result;
}
for(const job of 'nine grid fine skills special move real pace velocity danger fade path fps depth body reverse delivery'.split(' ')){
 const read=v=>fs.readFileSync('backups/timing3/'+job+'-'+v+'-0.jsonl','utf8').trim().split('\n').map(JSON.parse);
 const a=read('BASE'),b=read('live');
 const ids=a.map((x,i)=>i).filter(i=>a[i].afterNoise!==b[i].afterNoise);
 if(!ids.length)continue;
 const x=trace(job,ids,'BASE',a),y=trace(job,ids,'live',b);
 x.forEach((r,i)=>{
  const s=y[i];
  assert.equal(r.draws[0],s.draws[0]);
  assert.notEqual(r.openValue,s.openValue);
  assert((r.launch<18)!==(s.launch<18)||(r.launch<22)!==(s.launch<22));
  assert.deepEqual(r.draws.slice(0,s.draws.length),s.draws.slice(0,r.draws.length));
  history.push([job,ids[i],r.seed,r.launch,s.launch,r.openValue,s.openValue,r.draws.length,s.draws.length,r.draws[0]].join(','));
 });
}
fs.writeFileSync('docs/stage4d3/drift.csv',history.join('\n')+'\n');
console.log('Launch-dependent drift verified:',history.length-1);
