'use strict';
const E=require('../audit35/engine');
function derive(e,hit,base,cfg){
 const [method,w,alpha,beta,mix,fade]=cfg;
 const smooth=u=>{u=clamp(u,0,1);return u*u*(3-2*u)};
 const gate=t=>smooth((t-.915)/.08);
 const x=(hit.x-field.plateX)*(activeBatterSide==='R'?1:-1);
 const knots=[0,11.939311728,23.878623456,35.817935184,52.339313388];
 const size=Math.abs(x);
 let j=1;while(j<4&&size>knots[j])j++;
 const blend=smooth((size-knots[j-1])/(knots[j]-knots[j-1]));
 const values=method==='C'?[0,5,10,18,25]:[0,3,8,13,18];
 const gain=(values[j-1]+(values[j]-values[j-1])*blend)*(fade?1-smooth(plateMarginAtContact(hit)/fade):1);
 const shift=method==='C'?gain*Math.sign(x):0;
 const width=method==='B'?w:12+(method!=='C'&&e*x>0?gain*(w-12)/18:0);
 const course=1/(1+(Math.max(0,Math.abs(e-shift)-width)/52)**2);
 const tq=base+alpha*(course-base),tz=base+beta*(course-base);
 return {base,course,tq,tz,gate:mix==='a'?gate(tz):gate(base)+beta*(gate(course)-gate(base))};
}
module.exports=(src,v,job)=>{
 const edit=(a,b)=>src=E.replace(src,a,b);
 const [name,rr]=v.split('_'),R=+(rr||name).slice(1);
 const dir=rr||name.startsWith('R');
 if(dir){
   const k=R>=5?(8-R)/4:1;
   edit('launchAngle < 15 ? 0.2 + clamp(spin, 0, 1) * 0.1 : 0;', 'launchAngle < 15 ? (0.2 + clamp(spin, 0, 1) * 0.1)*'+ +(R!==4)+' : 0;');
   edit('spin * randomBetween(-0.18, 0.18)','spin * randomBetween(-0.18, 0.18)*'+ +(R!==3));
   edit('sideBias + centerDrift + openGrassDrift','sideBias + centerDrift * '+(R===2?0:k)+' + openGrassDrift * '+(R===1?0:k));
   edit('sideCarry + sideJitter + openGrassJitter','sideCarry + (sideJitter + openGrassJitter)*'+k);
   edit('baseDirection.x + lineDrift + sideJitter','baseDirection.x + (lineDrift + sideJitter)*'+k);
   if(job==='noise'||job==='scatter')edit('const x = keepClearTimingDirection(sideBias','Object.assign(a,{spin,vertical,sideBias,centerDrift,openGrassDrift,grounderSpread});const x = keepClearTimingDirection(sideBias');
   if(R===8)edit('const isSoftDrop = isFrontDrop',`if(!isBunt&&battedProfile){
     const tp=battedProfile.timingPull??0;
     direction=normalize({x:getTimingSideFromPullValue(tp)*(.24+Math.abs(tp)*1.08),y:-1});
   }
   const isSoftDrop = isFrontDrop`);
 }
 if(['A','P0'].includes(name)||name.startsWith('R'))return src;
 const m=name[0],num=Number(name.slice(1)),p=m==='P'?num:-1;
 const [w,alpha,beta]=m==='E'?[[25,.25,.5],[30,.5,.65],[30,.75,.75],[30,0,.75],[30,.75,0],[30,1,1],[30,.5,.25]][+name[1]-1]:
 [m==='B'?[18,24,30][num-1]:m==='D'?[20,25,30,35][num-1]:30,1,1];
 const cfg=[m,w,alpha,beta,name[2]||'b',name.endsWith('c')?0:name.endsWith('h')?.5:name.endsWith('s')?.2:1];
 const full='BCD'.includes(m)||p===10;
 src=derive.toString()+'\n'+src;
 edit('const timingScore = swingTiming?.score',`if(swingTiming&&isContact){
    swingTiming.trial=derive(timeDiff,bestHit,swingTiming.score,${JSON.stringify(cfg)});
    ${full?'swingTiming.score=swingTiming.trial.course;':''}
  }
  const timingScore = swingTiming?.score`);
 if(!full){
   if(m==='E'||p===1)edit('.42 * timingScore + .34','.42 * (swingTiming?.trial?.tq??timingScore) + .34');
   if(m==='E'||p===2)edit('timingScore * 0.26 + barrelScore','(swingTiming?.trial?.tq??timingScore) * 0.26 + barrelScore');
   if(m==='E'||p===3)edit('clamp(scores.timingScore ?? 0, 0, 1)','clamp(scores.swingTiming?.trial?.tq??scores.timingScore ?? 0, 0, 1)');
   if(m==='E'||p===4)edit('+ timingScore * 0.12','+ (contact.swingTiming?.trial?.tq??timingScore) * 0.12');
   if(m==='E'||p===5){
     edit('contactZoneRelief(t, s, z, edge, rescue)','contactZoneRelief(t, s, z, edge, rescue, trial)');
     edit('swingTiming.edge, contactRescueUse);','swingTiming.edge, contactRescueUse,swingTiming.trial);');
     edit('smooth(.915, .995, t)','(trial?.gate??smooth(.915, .995, t))');
   }
   const alt='(contact.swingTiming?.trial?.course??timingScore)';
   if(p===6)edit('timingScore * zoneScore * contact.barrelScore',alt+' * zoneScore * contact.barrelScore');
   if(p===7)edit('ramp(timingScore, .68, .97)','ramp('+alt+', .68, .97)');
   if(p===8){
     edit('.95 - .42 * timingScore','.95 - .42 * '+alt);
     edit('.2 * (1 - timingScore) ** 1.5','.2 * (1 - '+alt+') ** 1.5');
   }
   if(m==='E'||p===9)edit('const t = clamp(contact.timingScore,','const t = clamp(contact.swingTiming?.trial?.course??contact.timingScore,');
 }
 return src;
};
