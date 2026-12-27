'use strict';
const E=require('../audit35/engine'),fs=require('fs');
const {replace}=E;
function start({job,rows,emit}){
 const save=recordBatterPlateAppearance,raw=resolveSwingResult;
 const isGeo=['geo','example','fine','clock'].includes(job);
 recordBatterPlateAppearance=(type,...xs)=>{
  const d=defenseState,b=d.battedBall,f=d.chosenFielder,o=d.outcome;
  a.outcome=type;
  if(b&&o){
   a.field=f?.role;a.catch=+(o.caught&&!o.needsThrow);a.ft=o.fieldingTime;
   a.wall=+!!b.wallHit;a.fence=+b.fenceOver;
  }
  return save(type,...xs)
 };
 const begin=alignFieldingTimeWithBallArrival;
 alignFieldingTimeWithBallArrival=(b,o,target,f)=>{
  if(b.isLiner&&f&&['C','L','R'].includes(f.role)){
   const {x,y}=b.target,u=b.direction,dx=x-f.x,dy=y-f.y;
   const travel=Math.hypot(dx,dy),reach=getStableFielderCatchRangeRadius(f);
   a.across=Math.abs(dx*u.y-dy*u.x);a.beyond=dx*u.x+dy*u.y;
   a.travel=getFielderTravelTime(f,Math.max(0,travel-reach));
   a.slack=b.ballTime-a.travel;a.radius=reach;
   let from=null,lo=Infinity,miss=0;
   for(let j=0;j<=100;j++){
     const t=j*b.ballTime/100,h=getBattedBallFlightHeight(j/100,b);
     if(j>50&&h<=reach&&from===null)from=t;
     const p=getBattedBallTravelProgress(j/100);
     const dist=Math.hypot(b.origin.x+(x-b.origin.x)*p-f.x,b.origin.y+(y-b.origin.y)*p-f.y);
     if(h<=reach)lo=Math.min(lo,getFielderTravelTime(f,Math.max(0,dist-reach))-t);
     if(j>0)miss=Math.max(miss,b.flightDistance*(p-getBattedBallTravelProgress(j/100-.01))/(b.ballTime*.01)*tickMs/1000);
   }
   a.window=from;a.bestSlack=-lo;a.ratio=miss/(2*reach);
  }
  return begin(b,o,target,f);
 };
 resolveSwingResult=c=>{
   const r=raw(c);
   if(isGeo||job==='coarse')a.profileFoul=+!!c.battedProfile?.isFoul;
   a.noProfile=getDisplayedBattingFeedbackScore(getBattingFeedbackScoreInput(c));
   a.before=getDisplayedBattingFeedbackScore(getBattingFeedbackScoreInput(c,c.battedProfile));
   a.total=getDisplayedBattingFeedbackScore(getBattingFeedbackScoreInput(c,r.battedProfile));
   return r;
 };
 function geom(hit,reach){
   const {batterMeet:m,contactRange:r,naturalContactRange:n}=reach;
   const dt=a.dt,dx=(ball.x-ball.prevX)/dt,dy=(ball.y-ball.prevY)/dt;
   const unit=batJudgmentSpeedMultiplier/swingState.duration;
   const time=gameNow()-(1-hit.analysis.sampleRatio)*dt;
   const toD=d=>Math.max(0,1-d/(1.5*(78+4*m)*1.05));
   a.distance=hit.distanceToBat;a.natural=n;a.range=r;a.depth=toD(hit.distanceToBat);
   a.firstD=toD(a.firstDist);a.gapMs=time-a.firstTime;a.actual=time-getPitchCrossingTime();
   a.stepTravel=Math.hypot(dx,dy)*dt;a.bx=batter.x;a.by=batter.y;
   a.plateOutside=+reach.outsideStrikeZone;a.extend=reach.edgeExtendedUse;
   if(!isGeo)return;
   const path=[];let peak=-1,when=0;
   const at=t=>{
    const g=hit.swingProgress+t*unit;
    if(g<0||g>maxRegularSwingContactProgress)return;
    const b=getBatSegment(g),x=hit.x+dx*t,y=hit.y+dy*t;
    const c=closestPointOnSegment(x,y,b.x1,b.y1,b.x2,b.y2);
    const d=toD(c.distance);
    if(d>peak){peak=d;when=t}
    if(d>(a.reachable??-1)&&getSwingReach({batContact:c,distanceToBat:c.distance,x,y,swingProgress:g}).isContact){a.reachable=d;a.reachWhen=t}
    if(t%5===0&&Math.abs(t)<=20)a['at'+t]=d;
    if(job==='example'&&t%1===0){
      const i=evaluateBatImpact(getRawBatSegment(g),activeBatterSide,{x,y},m);
      const rr=getSwingReach({batContact:c,distanceToBat:c.distance,x,y,swingProgress:g});
      path.push([t,x,y,b.x1,b.y1,b.x2,b.y2,c.t,i.axis.x1,i.axis.y1,i.axis.x2,i.axis.y2,i.start,i.end,i.t,i.score,d,rr.naturalContactRange,rr.contactRange,c.distance,ball.radius,+rr.isContact].map(x=>+x.toFixed(5)));
    }
   };
   for(let t=Math.ceil(-hit.swingProgress/unit);t<=(maxRegularSwingContactProgress-hit.swingProgress)/unit;t++)at(t);
   a.peak=peak;a.when=when;if(job==='example')a.path=path;
 }
 const orig=buildContactProfile;
 buildContactProfile=(hit,mode,obs,reach)=>{
    if(reach?.isContact)geom(hit,reach);
    return orig(hit,mode,obs,reach);
 };
 for(let j=0;j<rows.length;j++){
  a={dt:5,...rows[j]};const {M,P,seed,side,i,speed,dt,pos,ms,kind='normal',curve=0,method='strong'}=a;
  const x=Math.abs(i)<100?(isGeo||job==="frame"?52.339313387696166:47.7572469113511)*i/100:Math.sign(i)*(52.339313387696166+(Math.abs(i)-10000)*2*getPitchRadius(kind)/1000);
  const spec={seed,exact:true,observe:true,side,pitchType:kind,speed,curve,batterId:'otani',pitcherId:'shohei',meet:M,power:P,position:pos,method,course:'x',targetX:640+x*(side==='R'?1:-1),mode:'stage4',delay:ms,dt};
  const u=window.battingAnalyzer.runTrial(spec),p=u.pitch,m=p.contact,v=p.flight,g=p.unified;
  const foul=!!p.fieldFoul||p.result.kind==='foul';
  Object.assign(a,{sw:+(u.actualDelay!=null),hitContact:+!!m,foul:+foul,call:p.result.kind,label:p.result.label,applied:u.actualDelay,throwSpeed:p.delivery.speedKmh});
  if(m){
   const h=m.impact;
   Object.assign(a,{d:m.barrelScore,t:m.timingScore,s:m.sweetSpotScore,z:m.zoneScore,region:h?.region,along:h?.t,lo:h?.start,hi:h?.end,
     rescue:m.contactRescueUse,err:m.timeDiff,relief:m.swingTiming?.relief,init:m.quality,q:g?.quality,internal:g?.feedbackScore,roll:g?.qualityRoll,
     progress:m.progress,delta:m.nearest.distance,dir:v&&Math.atan2(v.direction.x,-v.direction.y)*180/Math.PI});
   if(v)Object.assign(a,{v:v.exitSpeedKmh,tr:v.trajectory,angle:v.launchAngleDegrees,dist:v.flightDistanceMeters,h:v.maxHeightMeters,bt:v.ballTime,lift:v.liftGrade});
   if(isGeo&&Math.abs(a.depth-a.d)>1e-8)throw Error('Depth mismatch');
  }
  emit(a);
 }
}
module.exports=function grid(source,job,rows,emit,stock=false){
 let ext=E.read('batting-analyzer.js');
 ext=replace(ext,'meet:settings.meet??hitter.meet','run:5,meet:settings.meet??hitter.meet');
 const grid=E.read("tests/stage4a-audit/grid.js");
 const box=grid.slice(grid.indexOf("if(Array.isArray(key))"),grid.indexOf('const x=key==="near"?`'));
 ext=replace(ext,'const x=key==="near"?',box+'const x=key==="near"?');
 if(job==='fine')ext=replace(ext,'return { x, y:key==="front"?box.top:key==="back"?box.bottom:clamp(738,box.top,box.bottom) };','return { x:clamp(x+a.dx,box.left,box.right), y:clamp(738+a.dy,box.top,box.bottom) };');
 if(job==='clock'||job==='coarse'){
 source=replace(source,'Math.random() < edgeExtendedUse * edgeExtendedFoulChance','(a.edgeRoll=Math.random()) < (a.edgeRisk=edgeExtendedUse * edgeExtendedFoulChance)');
 source=replace(source,'  const isFoul = edgeExtendedFoul','  a.edgeFoul=+edgeExtendedFoul; a.pull=timingPull;\n  const isFoul = edgeExtendedFoul');
 }
 if(job==='frame'){
   const i=ext.indexOf('      for(let n=1;n<=Math.ceil(6500'),k=ext.indexOf('        // Position after',i),j=ext.indexOf('        update(settings.dt||tickMs);',k),e=ext.indexOf('      if(isPitching||pendingPitch)throw',j);
   if(i<0||k<0||j<0||e<0)throw Error('frame anchors');
   ext=ext.slice(0,i)+`
      const actualStep=update;
      lastFrameTime=10000; gameClock.remainder=0;gameClock.offset=0;
      update=(dt)=>{
        if(!pendingPitch&&!isPitching)return;
        const time=gameNow();
        `+ext.slice(k,j)+`
        actualStep(dt);
      };
      try{for(let frame=1;frame<7*a.fps&&(pendingPitch||isPitching);frame++)advanceGameFrame(10000+frame*1000/a.fps)}
      finally {update=actualStep;gameClock.sampled=lastFrameTime;}
   `+ext.slice(e);
 }
 if(!stock&&["geo","example","fine","clock"].includes(job)){
   source=replace(source,'    if (canWaitForImpact(bestHit, timing, delta)) return;',`    if (a.firstDist==null){a.firstDist=bestHit.distanceToBat;a.firstTime=gameNow()-(1-bestHit.analysis.sampleRatio)*a.dt;}
    if (canWaitForImpact(bestHit, timing, delta)) return;`);
   source=replace(source,'    if (!bestHit || batContact.distance < bestHit.distanceToBat) {',`    if(a.entryD==null){
      const sample={batContact,distanceToBat:batContact.distance,x:sampleX,y:sampleY,swingProgress:progress};
      const e=getSwingReach(sample);
      if(e.isContact){a.entryD=Math.max(0,1-batContact.distance/(1.5*(78+4*e.batterMeet)*1.05));a.entryTime=gameNow()-a.dt*(1-sampleRatio)}
    }
    if (!bestHit || batContact.distance < bestHit.distanceToBat) {`);
 }
 E.simulate('let a={};\n'+ext,start,{job,rows,emit},()=>source);
};
