'use strict';
const E=require('../audit35/engine');
const previous=require('../stage4f3/grid').plans;
function plans(job){
 if(!['focus','border','blind','move'].includes(job))return previous(job);
 const rows=[];
 const offsets=[0,10,20,25,30,...Array.from({length:24},(_,i)=>33+i),60,74];
 const courses=job==='border'?[...offsets.slice(1).reverse().map(x=>-x),...offsets]:[-46,-36,0,36,46];
 for(const side of ['R','L'])for(const dx of courses)for(const e of [-24,-12,0,12,24]){
  const sign=side==='R'?1:-1, moving=job==='move';
  const n=job==='border'?4:moving?12:48;
  for(let i=0;i<n;i++){
    rows.push({slot:rows.length,group:job,side,dx,e,course:String(dx),M:5,P:5,
      position:'initial',key:moving?(i%2?'ArrowRight':'ArrowLeft'):null,
      throws:'R',pitchType:'normal',method:'strong',speed:150,curve:0,stuff:9,input:'fraction',
      targetX:640+sign*dx,release:0,seed:(job==='blind'?7325320:job==='border'?6213001:4448600)+7919*i});
  }
 }
 return rows;
}
function play({rows,emit}){
 const begin=startDefensePlay;
 const resolveLive=resolveLiveContact;
 resolveLiveContact=(t,...args)=>{
  const d=defenseState,h=d.battedBall,path=d.livePath;
  const caught=resolveLive(t,...args);
  if(!caught&&!d.errorRecovery&&t<path.wallTime){
   const air=t<path.groundTime, point=liveBallPoint(h,path,t),depth=getFenceDistance(point);
   if(!air&&!h.isGrounder&&!d.surfaceContact){
      const nearest=d.fielders.filter(f=>outfielderRoles.includes(f.role)).map(getDefenseFielderSimulationPosition)
        .sort((l,r)=>Math.hypot(l.x-point.x,l.y-point.y)-Math.hypot(r.x-point.x,r.y-point.y))[0];
      a.shallowOF=+(depth>900&&nearest&&getFenceDistance(nearest)>depth);
    }
    if(air && !h.isGrounder && liveBallHeight(h,path,t)>path.normalReach){
    for(const f of d.fielders){
     const p=getDefenseFielderSimulationPosition(f);
     if(Math.hypot(point.x-p.x,point.y-p.y)<getFielderCatchRangeRadius(f,h)+ball.radius)
       a[isInfielderRole(f.role)?'aboveIF':'aboveOF']=1;
    }
   }
   if(!a.gap&&depth>1300&&depth<2050){
    const of=d.fielders.filter(f=>outfielderRoles.includes(f.role)).map(getDefenseFielderSimulationPosition);
    const near=of.filter(p=>Math.abs(getFenceDistance(p)-depth)<50);
    if(near.length && of.every(p=>Math.hypot(p.x-point.x,p.y-point.y)>120)
       && of.some(p=>p.x>point.x)&&of.some(p=>p.x<point.x))a.gap=1;
   }
  }
  return caught;
 };
 startDefensePlay=(...args)=>{
   const result=begin(...args),h=defenseState.battedBall;
   const path=defenseState.livePath;
   if(path&&h){
    const scale=getFieldUnitsForMeters(1,h.direction),until=Math.min(path.wallTime,h.fenceOver?h.ballTime:path.startTime+path.duration);
    const distance=t=>{const p=liveBallPoint(h,path,t);return Math.hypot(p.x-h.origin.x,p.y-h.origin.y)/scale;};
    for(const m of [20,30,40,70])if(distance(until)>=m)a['t'+m]=+((timeAtFraction(m,u=>distance(u*until))*until).toFixed(4));
    a.v0=+(distance(.001)*3600).toFixed(2);
    a.post=+((distance(h.ballTime+.12)-distance(h.ballTime))/.12*3.6).toFixed(2);
    a.warning=+!!path.nearFence;
    a.wallTop=h.wallImpactHeight/(path.fence?.fenceHeight??defenseField.fenceHeight);
    a.wallTime=Number.isFinite(path.wallTime)?path.wallTime:null;
   }
   if(h?.isGrounder&&path){
    const p=getDefenseBallPoint(0,0,h.ballTime),r=getDefenseBallPoint(0,0,h.ballTime+.15);
    a.after=Math.hypot(p.x-r.x,p.y-r.y)/.15;
   }
   return result;
 };
 const resolve=resolveSwingResult,record=recordBatterPlateAppearance,build=buildBattedBall;
 let a;
 resolveSwingResult=(c,...args)=>{
  assert(!a.resolved,'double contact');a.resolved=1;
  const r=resolve(c,...args),p=r.battedProfile;
  const b=c.swingTiming?.strike;
  Object.assign(a,{physical:c.zoneScore,zone:b?.zone??(c.zoneScore+(c.swingTiming?.relief??0)),
    strength:b?.strength,fit:b?.fit,assist:b?.weight,depth:b?.depth,ext:c.edgeExtendedUse,
    rescue:c.contactRescueUse,batX:batter.x,batY:batter.y,route:p?.strikeRoute});
  Object.assign(a,{first:swingState.firstReachMs,clock:gameNow()-getPitchCrossingTime(),pos:c.impact?.t,yellow:+!!c.inGoodContactZone,cause:p?.foulCause,score:getSwingExecutionGrade(c)?.score,rank:getSwingExecutionGrade(c)?.rank,region:c.impact?.region,edge:c.swingTiming?.edge,err:c.timeDiff,t:c.timingScore,s:c.sweetSpotScore,z:c.zoneScore,d:c.barrelScore,init:c.quality,band:c.zoneBand,front:c.inGoodContactZone&&c.outsideStrikeZone,x:c.x,y:c.y,profileAngle:p?.launchAngle,candidate:!!p?.unifiedHomerCandidate,arc:!!p?.driveArc,reward:p?.reward?.weight,changed:p?.lowered,raw:c.battedProfile?.direction?.x});
  return r;
 };
 buildBattedBall=(...args)=>{
   const f=build(...args);
   Object.assign(a,{wall:+!!f.wallHit,over:+!!f.fenceOver,v:f.exitSpeedKmh,dist:f.flightDistanceMeters,angle:f.launchAngleDegrees,height:f.maxHeightMeters,bt:f.ballTime,tr:f.trajectory,dir:Math.atan2(f.direction.x,-f.direction.y)*180/Math.PI*(a.side==='R'?1:-1),wallH:f.wallImpactHeight,travel:f.flightDistance});
   return f;
 };
 recordBatterPlateAppearance=(kind,...args)=>{
   const d=defenseState;
   Object.assign(a,{result:kind,flyOut:+!!d.catchVisual?.caughtInAir,
     lost2:+getDefenseThrowOutResults(d.throw).some(x=>x.targetBase==='second'&&x.startBase==='batter'),shockRole:d.hardImpact?.role,fieldTime:d.catchVisual?.startTime,track:+!!(d.catchVisual?.caughtInAir && typeof d.catchVisual.fenceJump==='boolean'),trackCatch:+!!(d.catchVisual?.caughtInAir&&d.livePath?.nearFence),direct:+!!(d.wallContactTime!=null&&d.battedBall?.wallHit),bounce:+!!(d.wallContactTime!=null&&!d.battedBall?.wallHit),shock:d.hardImpact?.kind,jump:+!!d.catchVisual?.fenceJump,role:d.chosenFielder?.role,caught:+!!d.outcome?.caught});
   return record(kind,...args);
 };
 for(a of rows){
   if(a.park)stadiumSelect.value=a.park;
   const u=window.battingAnalyzer.runTrial({...a,batterId:a.P===19?'bonds':'otani',pitcherId:'shohei',course:'x',mode:'stage4',meet:a.M,power:a.P,dt:a.group==="grid"||!a.input?5:tickMs,observe:true,exact:true,delay:a.e-131.25});
   if(a.park)assert.equal(getCurrentStadium().id,a.park);
   const p=u.pitch;
   assert(p?.result && gamePhase!=='defense');
   const foul=!!p.fieldFoul||p.result.kind==='foul';
   if(foul&&!a.cause)a.cause=p.fieldFoul?'field':'other';
   Object.assign(a,{solid:p.display?.solid,sw:+(u.actualDelay!=null),contact:+!!p.contact,foul:+foul,call:p.result.kind,label:p.result.label,actual:u.actualDelay,speed:p.delivery.speedKmh,releaseTime:p.release,eta:p.plateTime,internal:p.unified?.feedbackScore,q:p.unified?.quality,roll:p.unified?.qualityRoll,pre:p.unified?.before,plus:p.unified?.bonus,lift:p.display?.liftGrade});
   emit(a);
 }
}
module.exports=(source,job,emit,count,include=()=>true)=>{
 let ui=E.read('batting-analyzer.js');
 ui=E.replace(ui,'startPitch(settings.pitchType,{ targetX,','startPitch(settings.pitchType,{ pitcherX:640+settings.release,targetX,');
 ui=E.replace(ui,'throws:settings.throws||arm.throws','stuff:settings.stuff,throws:settings.throws||arm.throws');
 if(job==='move'){
   ui=E.replace(ui,'if (ball.inPitch && settings.position!=="current") Object.assign(batter,batterPosition(settings.position));',
    'if(ball.inPitch){ if(n<72)keysDown.add(settings.key);else keysDown.delete(settings.key); }');
 }
 if(job!=='grid'){
   ui=E.replace(ui,'time>=initialPlate+settings.delay',`time>=getPitchCrossingTime()-tickMs-swingTimeAtProgress(.56,swingState.duration,playerSwingProfile(settings.method)||activeBatting)+settings.e`);
   ui=E.replace(ui,'else startSwing(time,settings.method);',`else {
     const profile=playerSwingProfile(settings.method);
     const target=getPitchCrossingTime()-tickMs-swingTimeAtProgress(.56,swingState.duration,profile||activeBatting)+settings.e;
     startSwing(settings.input==='tick'?time:target,settings.method,profile);
   }`);
 }
 const rows=plans(job).filter(include);
 E.simulate(ui,play,{rows:rows.slice(0,count||rows.length),emit},()=>source);
};
module.exports.plans=plans;
