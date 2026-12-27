'use strict';
// Verify actual F8 preset trajectories against the recorded revision.
const assert=require('node:assert/strict'),E=require('../audit35/engine');
const ui=E.replace(E.read('batting-analyzer.js'),'return {worker,recording,',
 'return {preset:(s,k)=>{ui.easeMode={value:s.difficulty};ui.easeCourse={value:k};return comparisonDelivery(s)},worker,recording,');
function simulate(difficulty){
 const out=[];
 for(const side of ['R','L'])for(const key of ['edge150','edge160','cross','inner','middle','away','slow','random']){
  const opt=window.battingAnalyzer.preset({difficulty,side,method:'take',seed:55555,dt:1000/60,observe:true,trace:true,batterId:'otani',pitcherId:'shohei'},key);
  const u=window.battingAnalyzer.runTrial(opt);
  const cx=u.trace.find(t=>t[11]!=null)?.[11];
  assert(Number.isFinite(cx));
  out.push({key,side,cx,display:u.actualSpeed,call:u.pitch.result.kind,trace:u.trace});
 }
 return out;
}
const old=E.simulate(ui,simulate,'previous',require('./source').old);
const compare=E.simulate(ui,simulate,'previous');
assert.deepEqual(compare,old);
const now=E.simulate(ui,simulate,'current');
assert.deepEqual(now.map(p=>p.display),old.map(p=>p.display));
for(const a of [now,old]){
 for(const p of a){
  assert.equal(p.call,'strike');
  if(p.key==='away')assert((p.cx-640)*(p.side==='R'?1:-1)>0);
 }
}
const small=rows=>rows.map(({trace,...r})=>r);
require('fs').writeFileSync('docs/stage4d35/presets.json',JSON.stringify({current:small(now),previous:small(old)},null,2));
console.log(small(now).slice(0,8));
