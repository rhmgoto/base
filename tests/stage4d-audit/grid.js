'use strict';
const E=require('../audit35/engine');
function play({rows,emit,geometry}){
 const resolve=resolveSwingResult,record=recordBatterPlateAppearance,catchBall=startDefenseCatchVisual,begin=startDefensePlay;
 const orig=updateBall,flight=buildBattedBall;
 buildBattedBall=(...args)=>{
   const b=flight(...args);
   if(a.allFlight)Math.random=trialRandom(82944);
   return b;
 };
 const xy=p=>p?[p.x,p.y]:null;
 let first=true;
 startDefenseCatchVisual=(f,p,t,air)=>{
   if(!a.catch&&p)Object.assign(a,{catch:xy(p),catchRole:f?.role,caughtAt:t,air:+air});
   return catchBall(f,p,t,air);
 };
 updateBall=dt=>{
   if(ball.inPitch&&a.acc&&getPitchProgress()>=.18&&getPitchProgress()<.31)applyPitchSpeedChange(a.acc,dt/tickMs);
   return orig(dt);
 };
 recordBatterPlateAppearance=(kind,...args)=>{
   const d=defenseState;
   a.result=kind;a.role=d.chosenFielder?.role;
   a.caught=+!!d.outcome?.caught;
   return record(kind,...args);
 };
 startDefensePlay=(...args)=>{
   const r=begin(...args),d=defenseState,b=d.battedBall;
   if(b&&d.fielders?.length){
     const {direction,target,origin}=b;
     a.field=xy(d.target);a.land=xy(target);a.wall=+!!b.wallHit;a.fence=+!!b.fenceOver;
     a.role0=d.chosenFielder?.role;
     if(first){geometry({bases:defenseField.bases,fence:getActiveFencePolyline(),origin,fielders:d.fielders.map(f=>[f.role,f.x,f.y]),park:getCurrentStadium().id});first=false}
     const pt=d.target||target;
     const ds=f=>Math.hypot(pt.x-f.x,pt.y-f.y);
     const near=d.fielders.reduce((f,g)=>ds(f)<ds(g)?f:g);
     a.nearest=near.role;
     a.slack=b.ballTime-getFielderTravelTime(near,ds(near));
     a.ft=d.outcome?.fieldingTime;
     const dist=Math.min(420,Math.hypot(pt.x-origin.x,pt.y-origin.y));
     a.pass=[origin.x+direction.x*dist,origin.y+direction.y*dist];
     if(b.fenceOver||b.wallHit){
       const t=getFenceTravelDistanceForDirection(direction,origin);
       a.wallPoint=[origin.x+direction.x*t,origin.y+direction.y*t];
     }
   }
   return r;
 };
 resolveSwingResult=(c,...args)=>{
   if(a.repeat) Math.random=trialRandom(a.seed);
   const r=resolve(c,...args);
   a.pre=xy(r.direction);a.profile=xy(c.battedProfile?.direction);
   if(a.repeat&&!a.allFlight)Math.random=trialRandom(82944);
   return r;
 };
 function trialRandom(seed){
   let k=seed;
   return ()=>((k=(Math.imul(1664525,k)+1013904223)>>>0)/4294967296);
 }
 for(const row of rows){
   a={M:5,P:5,speed:145,kind:'normal',pos:'initial',side:'R',i:0,dt:5,...row};
   const {M,P,speed,kind,pos,side,i,dt,seed,e,curve=0}=a;
   const x=Math.abs(i)<100?47.7572469113511*i/100:Math.sign(i)*(52.339313387696166+(Math.abs(i)-10000)*2*getPitchRadius(kind)/1000);
   const opt={seed:a.repeat?201784:seed,exact:true,observe:true,side,pitchType:kind,speed,curve,batterId:'otani',pitcherId:'shohei',meet:M,power:P,position:pos,method:a.take?'take':'strong',course:'x',targetX:640+x*(side==='R'?1:-1),mode:'stage4',delay:-157.5+e,dt};
   const u=window.battingAnalyzer.runTrial(opt),p=u.pitch,m=p.contact,f=p.flight,q=p.unified;
   const foul=!!p.fieldFoul||p.result.kind==='foul';
   Object.assign(a,{sw:+(u.actualDelay!=null),contact:+!!m,foul:+foul,call:p.result.kind,label:p.result.label,actual:u.actualDelay,speed:p.delivery.speedKmh,release:p.release,eta:p.plateTime,cross:p.events.find(v=>v.type==='plate')?.time,at:ball.plateCrossingTime,swung:p.events.find(v=>v.type==='swing')?.time});
   if(m)Object.assign(a,{x:m.x,y:m.y,edge:m.swingTiming.edge,err:m.timeDiff,progress:m.progress,atHit:m.sampleTime,pred:m.swingTiming.crossing,first:m.firstReachMs,
     ...m.swingTiming.trial,t:m.timingScore,s:m.sweetSpotScore,d:m.barrelScore,z:m.zoneScore,plus:m.swingTiming.relief,init:m.quality,internal:q?.feedbackScore,q:q?.quality,roll:q?.qualityRoll,arc:+!!p.display?.drive,weight:p.display?.solid,lift:p.display?.liftGrade,rank:p.display?.grade?.rank});
   if(f){
    const {direction:v}=f;
    Object.assign(a,{dir:Math.atan2(v.x,-v.y)*180/Math.PI*(side==='R'?1:-1),ui:feedbackDirection(v,side),v:f.exitSpeedKmh,angle:f.launchAngleDegrees,dist:f.flightDistanceMeters,bt:f.ballTime,tr:f.trajectory});
   }
   emit(a);
 }
}
module.exports=(source,rows,emit,geometry)=>{
 let ext=E.read('batting-analyzer.js');
 const edit=(x,y)=>ext=E.replace(ext,x,y);
 edit('meet:settings.meet??hitter.meet','run:5,meet:settings.meet??hitter.meet');
 const grid=E.read('tests/stage4a-audit/grid.js');
 edit('const x=key==="near"?',grid.slice(grid.indexOf('if(Array.isArray(key))'),grid.indexOf('const x=key==="near"?`'))+'const x=key==="near"?');
 edit('        if (!requested && ball.inPitch && settings.method!=="take" && time>=initialPlate+settings.delay) {',`        if(ball.inPitch&&a.plan==null){
          a.forecast=getPitchCrossingTime()-settings.dt;
          a.plan=a.forecast+settings.delay;
          if(a.guess){
            const pitch=pitchTypes[a.guess];
            a.plan=a.forecast+settings.delay+tickMs*(pitchTravelFrames(pitch,ball.y,a.expected)-pitchTravelFrames(pitchTypes[a.kind],ball.y,a.speed));
            a.plannedLead=a.forecast-a.plan;
          }
          a.bx=batter.x;a.by=batter.y;
        }
        if (!requested && ball.inPitch && settings.method!=="take" && time>=a.plan) {`);
 edit('else startSwing(time,settings.method);','else startSwing(a.native?time:a.plan,settings.method);');
 E.simulate('let a={};\n'+ext,play,{rows,emit,geometry},()=>source);
};
