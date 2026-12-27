'use strict';
const E=require('../audit35/engine');
function config(v){
 const [max,alpha,beta]=({BASE:[12,0,0],SAFE:[22,.20,.35],E1b:[25,.25,.50],MID:[28,.35,.55],E2b:[30,.5,.65],STRONG:[32,.6,.75],
 Q:[28,.35,0],ZONE:[28,0,.55],QS:[28,.5,.35],ZS:[28,.2,.65],LOW:[25,0,.4],LIGHT:[25,0,.35],GATE:[28,0,.45],SOFT:[25,0,.30]})[v]||[28,.35,.55];
 return {max,alpha,beta,off:v.startsWith('OFF')?+v.slice(3)*.1:.2,time:v.startsWith('TIME')?+v.slice(4):2,paths:v.startsWith('P')?v.slice(1):'12345',mix:v==='MIX1'?1:2};
}
function getCourseTimingAdjustment(x,e,tb,edge){
 const {max,alpha,beta,off,time,paths,mix}=courseTimingTuning;
 const smooth=u=>{u=clamp(u,0,1);return u*u*(3-2*u)};
 const gate=t=>smooth((t-.915)/(.995-.915));
 const dx=(x-field.plateX)*(activeBatterSide==='R'?1:-1),d=Math.abs(dx);
 const knots=[0,11.939311728,23.878623456,35.817935184,52.339313388],gains=[0,3,8,13,18];
 let j=1;while(j<4&&d>knots[j])j++;
 const f=dx*e>0?(gains[j-1]+(gains[j]-gains[j-1])*smooth((d-knots[j-1])/(knots[j]-knots[j-1])))/18:0;
 const w=12+f*(max-12),ms=Math.abs(e);
 const tc=1/(1+(Math.max(0,ms-w)/52)**2);
 const outside=off?1-smooth(edge/off):1;
 const late=[1,1-smooth((ms-35)/25),1-smooth((ms-30)/20),1-smooth((ms-32)/13)][time];
 const k=outside*late,gb=gate(tb);
 const tq=tb+alpha*k*(tc-tb);
 const gz=paths.includes('5')?(mix===1?gate(tb+beta*k*(tc-tb)):gb+beta*k*(gate(tc)-gb)):gb;
 return {dx,w,f,tc,tq,gb,gz,outside,late};
}
module.exports=(src,v)=>{
 const cfg=config(v);
 const edit=(a,b)=>src=E.replace(src,a,b);
 edit('function contactZoneRelief(t, s, z, edge, rescue) {','const courseTimingTuning='+JSON.stringify(cfg)+';\n'+getCourseTimingAdjustment+'\nfunction contactZoneRelief(t, s, z, edge, rescue, gz) {');
 edit('smooth(.915, .995, t) * smooth(.88, 1, s)','(gz ?? smooth(.915, .995, t)) * smooth(.88, 1, s)');
 edit('    swingTiming.relief = contactZoneRelief(timingScore, sweetSpotScore, zoneScore, swingTiming.edge, contactRescueUse);',`    if (mode === "stage4" && getCurrentSwingType() === "strong") {
      swingTiming.course = getCourseTimingAdjustment(bestHit.x, timeDiff, timingScore, swingTiming.edge);
    }
    swingTiming.relief = contactZoneRelief(timingScore, sweetSpotScore, zoneScore, swingTiming.edge, contactRescueUse, swingTiming.course?.gz);`);
 if(cfg.paths.includes('1'))edit('.42 * timingScore + .34','.42 * (swingTiming?.course?.tq ?? timingScore) + .34');
 if(cfg.paths.includes('2'))edit('timingScore * 0.26 + barrelScore','(swingTiming?.course?.tq ?? timingScore) * 0.26 + barrelScore');
 if(cfg.paths.includes('3'))edit('clamp(scores.timingScore ?? 0, 0, 1)','clamp(scores.swingTiming?.course?.tq ?? scores.timingScore ?? 0, 0, 1)');
 if(cfg.paths.includes('4'))edit('+ timingScore * 0.12','+ (contact.swingTiming?.course?.tq ?? timingScore) * 0.12');
 return src;
};
module.exports.config=config;
