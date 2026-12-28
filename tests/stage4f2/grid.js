'use strict';
const E=require('../audit35/engine');
const batters=[[3,3],[5,5],[6,6],[8,5],[5,8],[8,8],[5,10],[10,5],[10,10],[14,19],[5,6],[5,9]];
function plans(job){
 const rows=[],offset=[-80,-60,-45,-35,-25,-15,0,15,25,35,45,60,80];
 const pitches=[['normal',150],['normal',140],['slow',105],['fast',160],['special',175],['normal',150,1]];
 const courses={center:0,inner:-25,outer:25,inEdge:-46,outEdge:46,cross:46,close:51,ball:74};
 function add(group,[M,P],side,course,e,j=0,method='strong',mix=false){
  const slot=rows.length;
  const [pitchType,speed,curve=0]=pitches[mix?(slot+Math.floor(slot/6))%6:0];
  const dx=courses[course],sign=side==='R'?1:-1;
  rows.push({group,M,P,side,e,course,method,pitchType,speed,curve:curve*sign,stuff:mix?(Math.floor(slot/3)%2?3:10):9,
   release:course==='cross'?-86*sign:0,targetX:640+sign*dx,position:Math.abs(dx)>30?(dx>0?'near':'away'):'initial',seed:946111+7919*slot,slot});
 }
 if(job==='power'){
  for(const park of ['fireworks','hyperOcean','americanRoyal'])for(const P of [3,5,6,7,8,9,10,19]){
   for(let j=0;j<(park==='fireworks'?200:60);j++){
    add('power',[5,P],j%2?'L':'R','center',0);
    Object.assign(rows.at(-1),{park,seed:824970+7919*j});
   }
  }
  return rows;
 }
 if(job==='scale'){
  for(const b of batters)for(let j=0;j<100;j++)add('scale',b,'R',['center','outer','inner'][j%3],[0,15,-15,25,-25][j%5]);
  return rows;
 }
 for(const b of batters)for(let j=0;j<180;j++)add('perfect',b,j%2?'R':'L','center',0);
 for(const b of batters)for(const side of ['R','L'])for(const course of Object.keys(courses))for(const e of offset){
  for(let j=0;j<4;j++)add('grid',b,side,course,e,j,'strong',j>=2);
 }
 for(const b of batters)for(const side of ['R','L'])for(const course of ['center','inner','outer'])for(const e of [-35,-25,-15,0,15,25,35])for(let j=0;j<10;j++)add('zone',b,side,course,e,j);
 for(const side of ['R','L'])for(const course of ['inner','outer','center'])for(const e of offset)for(let j=0;j<6;j++){
  add('position',[5,5],side,course,e,j);rows.at(-1).position=j%2?'near':'away';
 }
 for(const method of ['bunt','weak','grounder','take'])for(const side of ['L','R'])for(const c of Object.keys(courses))for(const e of offset)add('control',[5,5],side,c,e,0,method);
 return rows;
}
function play({rows,emit}){
 const begin=startDefensePlay;
 startDefensePlay=(...args)=>{
   const result=begin(...args),h=defenseState.battedBall;
   if(h?.isGrounder&&defenseState.livePath){
    const p=getDefenseBallPoint(0,0,h.ballTime),r=getDefenseBallPoint(0,0,h.ballTime+.15);
    a.after=Math.hypot(p.x-r.x,p.y-r.y)/.15;
   }
   return result;
 };
 const resolve=resolveSwingResult,record=recordBatterPlateAppearance,build=buildBattedBall;
 let a;
 resolveSwingResult=(c,...args)=>{
  const r=resolve(c,...args),p=r.battedProfile;
  Object.assign(a,{score:getSwingExecutionGrade(c)?.score,rank:getSwingExecutionGrade(c)?.rank,region:c.impact?.region,edge:c.swingTiming?.edge,err:c.timeDiff,t:c.timingScore,s:c.sweetSpotScore,z:c.zoneScore,d:c.barrelScore,init:c.quality,band:c.zoneBand,front:c.inGoodContactZone&&c.outsideStrikeZone,x:c.x,y:c.y,profileAngle:p?.launchAngle,candidate:!!p?.unifiedHomerCandidate,arc:!!p?.driveArc,reward:p?.reward?.weight,changed:p?.lowered,raw:c.battedProfile?.direction?.x});
  return r;
 };
 buildBattedBall=(...args)=>{
   const f=build(...args);
   Object.assign(a,{wall:+!!f.wallHit,over:+!!f.fenceOver,v:f.exitSpeedKmh,dist:f.flightDistanceMeters,angle:f.launchAngleDegrees,height:f.maxHeightMeters,bt:f.ballTime,tr:f.trajectory,dir:Math.atan2(f.direction.x,-f.direction.y)*180/Math.PI*(a.side==='R'?1:-1),wallH:f.wallImpactHeight,travel:f.flightDistance});
   return f;
 };
 recordBatterPlateAppearance=(kind,...args)=>{
   const d=defenseState;
   Object.assign(a,{result:kind,role:d.chosenFielder?.role,caught:+!!d.outcome?.caught});
   return record(kind,...args);
 };
 for(a of rows){
   if(a.park)stadiumSelect.value=a.park;
   const u=window.battingAnalyzer.runTrial({...a,batterId:a.P===19?'bonds':'otani',pitcherId:'shohei',course:'x',mode:'stage4',meet:a.M,power:a.P,dt:5,observe:true,exact:true,delay:a.e-131.25});
   if(a.park)assert.equal(getCurrentStadium().id,a.park);
   const p=u.pitch;
   assert(p?.result && gamePhase!=='defense');
   const foul=!!p.fieldFoul||p.result.kind==='foul';
   Object.assign(a,{sw:+(u.actualDelay!=null),contact:+!!p.contact,foul:+foul,call:p.result.kind,label:p.result.label,actual:u.actualDelay,speed:p.delivery.speedKmh,releaseTime:p.release,eta:p.plateTime,internal:p.unified?.feedbackScore,q:p.unified?.quality,roll:p.unified?.qualityRoll,pre:p.unified?.before,plus:p.unified?.bonus,lift:p.display?.liftGrade});
   emit(a);
 }
}
module.exports=(source,job,emit,count)=>{
 let ui=E.read('batting-analyzer.js');
 ui=E.replace(ui,'startPitch(settings.pitchType,{ targetX,','startPitch(settings.pitchType,{ pitcherX:640+settings.release,targetX,');
 ui=E.replace(ui,'throws:settings.throws||arm.throws','stuff:settings.stuff,throws:settings.throws||arm.throws');
 const rows=plans(job);
 E.simulate(ui,play,{rows:rows.slice(0,count||rows.length),emit},()=>source);
};
module.exports.plans=plans;
