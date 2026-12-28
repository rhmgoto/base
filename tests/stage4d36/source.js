'use strict';
const E=require('../audit35/engine'),cp=require('node:child_process'),fs=require('node:fs');
const base='9e4f430fc63ce81ecea37205de2181b7ac272392';
const old=()=>fs.existsSync('baseline.js')?E.read('baseline.js'):
  cp.execFileSync('git',['show',base+':script.js'],{maxBuffer:6000000,encoding:'utf8'}).replaceAll('\r','');
module.exports=v=>{
 if(v==='F7')return old();
 let s=E.read('script.js');
 if(v==='D')return s;
 if(/^T[2-8]$/.test(v)){
   const f=old();
   for(const re of [/const homePlateGeometry =[^]*?;/, /function getHomePlatePoints\(\) {[^]*?\n}/]){
     s=s.replace(re,()=>f.match(re)[0]);
   }
   const flag=ids=>ids.includes(v[1]);
   const [standard,swing]=s.match(/D: +\{ speed: \.95, swing: ([\d.]+), zone: "normal" \}/);
   s=E.replace(s,standard,
     'D:        { speed: '+(flag('267')?.95:1)+', swing: '+(flag('3468')?swing:1)+', zone: "'+(flag('578')?'normal':'old')+'" }');
   if(v==='T3')s=s.replace(/(function swingTimeAtProgress.*{)[^]*?\n}/,'$1 return p * duration / batJudgmentSpeedMultiplier / profile.swing; }')
     .replace(/(function swingProgressAtTime.*{)[^]*?\n}/,'$1 return ms * batJudgmentSpeedMultiplier * profile.swing / duration; }');
   return s;
 }
 return E.replace(s,'const defaultBattingTuning = "D";','const defaultBattingTuning = "'+v+'";');
};
