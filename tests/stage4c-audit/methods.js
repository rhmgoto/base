'use strict';
// The private engine is compiled from strings, never written back.
const {replace}=require('../audit35/engine');
const fs=require('fs');
module.exports=(src,v,job)=>{
 if(v==='stock')return src;
 if(v==='P6')return require('./speed')(module.exports(src,'A',job),module.exports(src,'E',job));
 const single=!['games','clubs','freshcpu','small'].includes(job);
 const edit=(a,b)=>{src=replace(src,a,b)};
 const dep='barrelScore';
 const depthExpr='Math.max(0, 1 - effectiveBatDistance / ((78 + batterMeet * 4) * 1.05))';
 const physical=/^D[23]/.test(v);
 const all=['E','P9','D1','P7','E0','E1'].includes(v)||physical;
 const full=all&&!['D1','P7'].includes(v);
 const k=all?0:v.startsWith('C')?(v==='C'?.5:+v.slice(1)/100):1;
 if(v.startsWith('V')||v==='max'||v==='med'||v==='mean'||v==='E0'||v==='E1'){
   const cal=v==='med'||v==='mean'?JSON.parse(fs.readFileSync('docs/stage4c-audit/calibration.json')):{};
   const d=v==='med'?cal.median:v==='mean'?cal.mean:v==='max'||v==='E1'?1:v==='E0'?0:Number(v.slice(1))/100;
   edit('const barrelScore = '+depthExpr+';', 'const barrelScore = swingTiming ? '+d+' : '+depthExpr+';');
   if(v==='mean')edit('zoneScore * contact.barrelScore) ** .7','zoneScore) ** .7 * '+cal.power);
 }
 function weighted(expr,rest,weight,only,d=dep,ctx='swingTiming'){
   const keep=v===only?0:k;
   if(keep===1)return;
   edit(expr,'('+ctx+' ? ('+rest+') * '+(1-keep*weight)/(1-weight)+' + '+weight*keep+'*'+d+' : '+expr+')');
 }
 weighted('(.42 * timingScore + .34 * barrelScore + .24 * zoneScore)','.42*timingScore+.24*zoneScore',.34,'P1');
 weighted('timingScore * 0.26 + barrelScore * 0.22 + sweetSpotScore * 0.2 + zoneScore * 0.32','timingScore*.26+sweetSpotScore*.2+zoneScore*.32',.22,'P2');
 weighted('timing * .25 + sweetSpot * .12 + barrel * .13 + scoringZone * .26 + hiddenResultScore * .24','timing*.25+sweetSpot*.12+scoringZone*.26+hiddenResultScore*.24',.13,'P3','barrel','scores.swingTiming');
 // Remove D's return path through the profile score (U). Keep the old caps.
 if(k<1||v==='P10'){
   const keep=v==='P10'?0:k;
   for(const [expr,rest,n] of [
    ['timingScore + barrelScore + sweetSpotScore + quality','timingScore+sweetSpotScore+quality',3],
    ['timingScore + barrelScore + sweetSpotScore','timingScore+sweetSpotScore',2],
    ['sweetSpotScore + barrelScore','sweetSpotScore',1],
    ['quality + barrelScore + timingScore','quality+timingScore',2]
   ]){
     const denom=n===3?'2.35':n===1?'1.1':expr.startsWith('quality')?'2.15':'2.2';
     const old='('+expr+') / '+denom;
     edit(old,'(contact.swingTiming ? (('+rest+')*'+((n+1-keep)/n)+' + '+keep+'*barrelScore)/'+denom+' : '+old+')');
   }
   edit('quality, timingScore, sweetSpotScore, barrelScore, zoneScore, inGoodContactZone });','quality, timingScore, sweetSpotScore, barrelScore:contact.swingTiming?'+keep+'*barrelScore:barrelScore, zoneScore, inGoodContactZone });');
 }
 if(full||v==='P4'||v==='physical')edit('(timingScore * zoneScore * contact.barrelScore) ** .7','(timingScore * zoneScore) ** .7');
 if(full||v==='P5'||v==='physical')edit(' + 4 * (barrelScore - .5);',';');
 if(physical){
   const cut=(+v.slice(2)||45)/100;
   const scale=v.startsWith('D2')?'1':'Math.max(contact.contactRescueUse,contact.edgeExtendedUse??0,1-sweetSpotScore)';
   // One energy input; no extra multiplication of distance, angle or lift.
   edit('  const quality = clamp(0.16 + rawQuality','  let quality = clamp(0.16 + rawQuality');
   edit('  const unifiedProfile = {',`  const shallow=clamp(1-contact.barrelScore/${cut},0,1);
  const lost=contact.swingTiming ? .48*shallow*shallow*(3-2*shallow)*(${scale}) : 0;
  quality*=1-lost;
  const unifiedProfile = {`);
 }
 if(!single)edit('  window.battingAnalyzer?.qualityResult({ rawQuality, zoneQualityScale, qualityRoll, quality, roll, feedbackScore });','  audit.scoreQ=quality;\n  window.battingAnalyzer?.qualityResult({ rawQuality, zoneQualityScale, qualityRoll, quality, roll, feedbackScore });');
 const stamp=single?'a':'audit';
 edit('  const unifiedProfile = {','  Object.assign('+stamp+',{liftTransfer,liftGrade,energy:quality,ev:profile.exitVelocity});\n  const unifiedProfile = {');
 edit('  if (fairRoll >= solid) return null;', '  Object.assign('+stamp+',{eligible:1,weight:solid,arc:+(fairRoll<solid),fairRoll});\n  if (fairRoll >= solid) return null;');
 return src;
};
