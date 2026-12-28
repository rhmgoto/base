'use strict';
const E=require('../audit35/engine');
const fixed=require('../stage4f2/grid').plans;
function plans(job){
 if(job==='grid')return fixed('grid');
 const rows=[];
 const skills=[[2,2],[3,5],[5,3],[5,5],[5,6],[6,6],[8,3],[8,5],[8,8],[3,10],[5,10],[10,5],[10,10],[14,19]];
 const courses={inner:-25,center:0,outer:25,outEdge:46,cross:46,inside:-36,outside:36,inEdge:-46,close:51,ball:74};
 const add=(side,course,e,j,[M,P]=[5,5],method='strong')=>{
   const slot=rows.length,sign=side==='R'?1:-1,mix=job==='manual';
   const k=slot+Math.floor(slot/7);
   const [pitchType,speed,curve=0]=[['normal',150],['normal',140],['slow',105],['slow',120],['fast',160],['special',175],['normal',150,1]][mix?k%7:0];
   rows.push({slot,M,P,method,side,throws:mix&&Math.floor(k/7)%2?'L':'R',e,course,pitchType,speed,curve:curve*sign,
    stuff:mix?[3,9,10][k%3]:9,release:course==='cross'?-86*sign:0,targetX:640+sign*courses[course],
    position:mix?['initial','near','front','initial','away','back','initial'][(slot+Math.floor(slot/17))%7]:job==='scan'&&courses[course]>40?'near':'initial',
    group:job,seed:346111+7919*(mix?slot:j),input:mix&&Math.floor(slot/5)%2?'tick':'fraction'});
 };
 for(const side of ['R','L']){
  if(job==='manual'){
   for(const b of skills)for(const course of Object.keys(courses))for(const e of [-80,-60,-45,-35,-30,-25,-20,-15,-10,-5,0,5,10,15,20,25,30,35,45,60,80])add(side,course,e,0,b);
   for(const type of ['weak','grounder','bunt','take'])for(const course of Object.keys(courses))for(const e of [-60,-25,0,25,60])add(side,course,e,0,[5,5],type);
  }else if(job==='cliff'){
   for(const e of [21.7,26.7])for(let j=0;j<200;j++)add(side,'outer',e,j);
  }else for(const course of Object.keys(courses).slice(0,5))for(let e=-60;e<=65;e++)add(side,course,e,0);
 }
 return rows;
}
function play({rows,emit}){
 const begin=startDefensePlay;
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
  const r=resolve(c,...args),p=r.battedProfile;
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
   Object.assign(a,{result:kind,shockRole:d.hardImpact?.role,fieldTime:d.catchVisual?.startTime,track:+!!(d.catchVisual?.caughtInAir && typeof d.catchVisual.fenceJump==='boolean'),trackCatch:+!!(d.catchVisual?.caughtInAir&&d.livePath?.nearFence),direct:+!!(d.wallContactTime!=null&&d.battedBall?.wallHit),bounce:+!!(d.wallContactTime!=null&&!d.battedBall?.wallHit),shock:d.hardImpact?.kind,jump:+!!d.catchVisual?.fenceJump,role:d.chosenFielder?.role,caught:+!!d.outcome?.caught});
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
   Object.assign(a,{sw:+(u.actualDelay!=null),contact:+!!p.contact,foul:+foul,call:p.result.kind,label:p.result.label,actual:u.actualDelay,speed:p.delivery.speedKmh,releaseTime:p.release,eta:p.plateTime,internal:p.unified?.feedbackScore,q:p.unified?.quality,roll:p.unified?.qualityRoll,pre:p.unified?.before,plus:p.unified?.bonus,lift:p.display?.liftGrade});
   emit(a);
 }
}
module.exports=(source,job,emit,count,include=()=>true)=>{
 // Diagnostics for the pinned script. No draws or changes to outcomes.
 if(!source.includes('foulCause: edgeExtendedFoul')){
   source=E.replace(source,'grounderSwing,\n    isFoul\n','grounderSwing,\n    foulCause:edgeExtendedFoul?"extension":isFoul?"timing":null, isFoul\n');
   source=E.replace(source,'if (roll < outsideFoulChance) {','if (roll < outsideFoulChance) { unifiedProfile.foulCause="chance";');
   source=E.replace(source,'result.power = Math.min(result.power, 0.32);','if(result.battedProfile)result.battedProfile.foulCause="direction";result.power = Math.min(result.power, 0.32);');
 }
 let ui=E.read('batting-analyzer.js');
 ui=E.replace(ui,'startPitch(settings.pitchType,{ targetX,','startPitch(settings.pitchType,{ pitcherX:640+settings.release,targetX,');
 ui=E.replace(ui,'throws:settings.throws||arm.throws','stuff:settings.stuff,throws:settings.throws||arm.throws');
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
