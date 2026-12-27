'use strict';
const E=require('../audit35/engine');
// Insert measuring probes only into the isolated practice VM.
function probe(prev,sweep,samples,best){
 if(!a.inspect||Math.abs(ball.y-field.plateY)>160||!best)return;
 const N=samples*(a.dense||1),at=gameNow();
 const signed=(x)=>x*(activeBatterSide==='R'?1:-1);
 let eligible=0,normal=0,found=0,prior,priorFlag;
 const records=[];
 for(let j=0;j<=N;j++){
  const u=j/N,p=prev+sweep*u;
  if(p>maxRegularSwingContactProgress)break;
  const x=lerp(ball.prevX,ball.x,u),y=lerp(ball.prevY,ball.y,u);
  const bat=getBatSegment(p),batContact=closestPointOnSegment(x,y,bat.x1,bat.y1,bat.x2,bat.y2);
  const h={x,y,swingProgress:p,batContact,distanceToBat:batContact.distance},r=getSwingReach(h);
  const diff=h.distanceToBat-r.contactRange,base=j%(a.dense||1)===0;
  if(r.nearPlate){
    a.min=Math.min(a.min??Infinity,h.distanceToBat);a.gap=Math.min(a.gap??Infinity,diff);
    if(base)a.stockGap=Math.min(a.stockGap??Infinity,diff);
    if(r.isContact){
     eligible++;if(base)found++;if(h.distanceToBat<=r.naturalContactRange)normal++;
    }
    if(prior!==undefined){
     a.jump=Math.max(a.jump||0,Math.abs(prior-r.contactRange));
     if(priorFlag===1&&!r.inGoodContactZone&&r.outsideStrikeZone)a.leave=1;
     if(a.leave&&!r.outsideStrikeZone)a.bridge=1;
    }
    prior=r.contactRange;priorFlag=+r.inGoodContactZone;
    if(a.log)records.push([at-(1-u)*a.dt,p,x,y,h.distanceToBat,r.naturalContactRange,r.contactRange,diff,+base,+(p===best.swingProgress),+r.inGoodContactZone,+r.outsideStrikeZone]);
  }
 }
 if(a.log)(a.samples??=[]).push(...records);
 a.ticks=(a.ticks||0)+1;
 const br=getSwingReach(best);
 if(!br.isContact&&found)a.skipped=(a.skipped||0)+1;
 if(!found&&eligible)a.between=(a.between||0)+1;
 a.accept=(a.accept||0)+eligible;a.standard=(a.standard||0)+normal;
 a.lateral=signed(ball.vx);
}
function observe(time,batterPosition){
 const k=a.side==='R'?1:-1;
 if(a.firstFrame==null){
  a.firstFrame=time;a.originX=ball.x;a.originY=ball.y;
  a.frameMs=1000/(a.fpsIn||60);a.next=time+a.phase*a.frameMs;
  a.plan=Infinity;
 }
 if(time<a.next)return;
 a.next+=a.frameMs;
 const age=time-a.firstFrame;
 if(age<30)return;
 const vx=(ball.x-a.originX)/age,vy=(ball.y-a.originY)/age;
 if(vy<=0)return;
 const remaining=(field.plateY-ball.y)/vy;
 const dx=(ball.x+vx*remaining-field.plateX)*k;
 if(a.choice==null&&age>=a.react&&((Math.abs(dx)*age/(age+remaining)>=a.threshold)||age>=a.react+60)){
  a.choice=(a.wrong?-dx:dx);a.seen=age;
  a.takeBall=a.watch&&Math.abs(a.choice)>52;
  a.action=time+a.lag*a.frameMs;
  const guess=a.wait?tickMs*pitchTravelFrames(pitchTypes[a.wait],a.originY,a.wait==='fast'?160:110)-age:remaining;
  a.plan=Math.max(a.action+a.prepare,time+guess-swingTimeAtProgress(.56)+a.e+a.lag*a.frameMs);
 }
 if(a.choice==null||time<a.action)return;
 if(!a.stationary){
  const box=getBatterMoveBox();
  const dest=batterPosition(a.choice>18?'near':a.choice< -18?'away':'initial');
  const target=clamp(dest.x+a.noise,box.left,box.right);
  const travel=batterMoveTuning.keyboardMoveSpeed*(a.pad?.88:1)*a.frameMs/tickMs;
  batter.x+=clamp(target-batter.x,-travel,travel);
 }
 if(time>=a.plan&&!a.takeBall)a.plan=time;else if(a.takeBall)a.plan=Infinity;
}
function geometry(){
 const side=a.side==='R'?1:-1;
 const points=getGoodContactZonePoints(),center=typeof getBattingZoneCenter==='function'?getBattingZoneCenter(points):getPolygonCenter(points);
 const bats=[];
 for(let t=0;t<=82;t+=2){
  const p=t/100,b=getBatSegment(p),raw=getRawBatSegment(p);
  const pt={x:field.plateX+side*52,y:field.plateY};
  const batContact=closestPointOnSegment(pt.x,pt.y,b.x1,b.y1,b.x2,b.y2);
  const r=getSwingReach({...pt,batContact,distanceToBat:batContact.distance,swingProgress:p});
  bats.push([t,b.x1,b.y1,b.x2,b.y2,raw.x1,raw.y1,raw.x2,raw.y2,r.naturalContactRange,r.contactRange]);
 }
 a.geo={points,center,bats,plate:getHomePlatePoints(),scale:field.plateScale,curve:Array.from({length:191},(_,i)=>getZoneScoreFromDistanceRate(i))};
}
module.exports=(source,rows,emit,unused,variant,job)=>{
 if(!source.includes('function swingTimeAtProgress('))source+='\nfunction swingTimeAtProgress(p,duration=swingState.duration){return duration/batJudgmentSpeedMultiplier*p;}';
 let code=E.read('tests/stage4d1-audit/grid.js');
 const insert=`
 change("delay:-157.5+e","delay:-swingTimeAtProgress(.56)+e");
 change("targetX:640+x*","targetX:a.aimX??640+x*");
 change('const r=resolve(c,...args);','const r=resolve(c,...args); Object.assign(a,{region:c.evaluation?.region,zoneRate:c.zoneDistanceRate,errMs:c.swingTiming?.error,rescue:c.contactRescueUse,extended:c.edgeExtendedUse,normalRange:c.naturalContactRange,range:c.contactRange,distBat:c.distanceToBat,grade:getSwingExecutionGrade(c)?.score,bx:batter.x,by:batter.y,aligned:c.swingTiming?.course?.gz});');
 change("side,pitchType:kind","side,throws:a.arm||'R',pitchType:kind");
 change("a.forecast=getPitchCrossingTime()", "if(a.geometry)geometry35();a.forecast=getPitchCrossingTime()");
 change('a.plan=a.forecast+settings.delay;', 'a.plan=a.absDelay!=null?pitch.release+a.absDelay:a.forecast+settings.delay;');
 change('   return orig(dt);', '   if(ball.inPitch&&a.track)(a.path??=[]).push([gameNow(),ball.x,ball.y]);const v=orig(dt);if(ball.plateCrossingX!=null)a.cx=ball.plateCrossingX;return v;');
 change(' E.simulate(', " patchPractice();\\n E.simulate(");
 `;
 code=E.replace(code,' const m={};new Function',insert+' const m={};new Function');
 // Retain the initial estimate (one simulator tick) in the legacy nominal-input panels.
 if(['matrix','human','extra','repeat','mix','abilities','meet','body','pace','special','real'].includes(job)){
   code=code.replace('if(a.geometry)geometry35();a.forecast=getPitchCrossingTime()', 'if(a.geometry)geometry35();a.forecast=getPitchCrossingTime()+settings.dt');
 }
 const helper={...E,read:f=>{
  let s=E.read(f);
  if(f==='tests/stage4d-audit/grid.js'){
   s=E.replace(s,'const grid=E.read',`function patchPractice(){
    edit('startPitch(settings.pitchType,{ targetX,','startPitch(settings.pitchType,{ pitcherX:640+(a.releaseOffset||0)*(a.side==="R"?1:-1),targetX,');
    edit('if (ball.inPitch && settings.position!=="current")','if (ball.inPitch && !a.observer && settings.position!=="current")');
    edit('        if (!requested && ball.inPitch && settings.method!=="take" && time>=a.plan) {','        if (ball.inPitch&&a.observer){ if(time>=a.next||a.next==null)observe35(time,batterPosition); } if (!requested && ball.inPitch && settings.method!=="take" && time>=a.plan && (!a.observer||a.plan===time)) {');
   }
   const grid=E.read`);
  }
  return s;
 }};
 const m={};new Function('module','require',code)(m,id=>id==='../audit35/engine'?helper:require(id));
 source=E.replace(source,'  swingState.lastCheckProgress = swingProgress;', '  probe(previousProgress,sweep,samples,bestHit);swingState.lastCheckProgress = swingProgress;');
 source=E.replace(source,'if (canWaitForImpact(bestHit, timing, delta)) return;', 'if (canWaitForImpact(bestHit, timing, delta)) {a.waited=1;return;}');
 source=E.replace(source,'  const reach = getSwingReach(bestHit);','  const reach = getSwingReach(bestHit);if(a.measureWindow)return;');
 source+='\n'+probe+'\n'+observe.toString().replace('observe(','observe35(')+'\n'+geometry.toString().replace('geometry(','geometry35(');
 m.exports(source,rows,a=>{
  for(const key of 'profile pre before built origin target field catch initial lastPoint land pass infield outfield home roster'.split(' '))delete a[key];
  emit(a);
 },()=>{},'live','ease');
};
