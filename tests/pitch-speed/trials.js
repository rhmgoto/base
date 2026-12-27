'use strict';
// The old version exists only inside the isolated engine. Match inputs before comparing outputs.
const E=require('./engine'),fs=require('node:fs'),assert=require('node:assert/strict');
const job=process.argv[2]||'flight';
const rows=[],types=['slow','normal','fast','special'],bases=[100,120,130,140,145,150,155,160];
const add=cfg=>rows.push({base:150,type:'normal',side:'R',arm:'R',lane:0,control:'none',clock:'ms',seed:47206,fatigue:false,...cfg});
if(job==='flight'){
 for(const type of types)for(const base of bases)for(const arm of ['R','L'])for(const side of ['R','L'])
 for(const lane of [0,-75,75,-9975,9975,-10250,10250])for(const fatigue of [false,true])
  add({type,base,arm,side,lane,fatigue,seed:54802+base+lane,nominal:!fatigue});
 for(const type of types)for(const speed of [...bases,165,170])add({type,speed});
 for(const type of types)for(const arm of ['R','L'])for(const side of ['R','L'])for(let k=0;k<16;k++)
  add({type,arm,side,seed:110511+173*k,free:true,fatigue:k%2===0,lane:[-75,75,0][k%3]});
}
if(job==='shape'){
 for(const type of types)for(const arm of ['R','L'])for(const side of ['R','L'])for(const clock of ['ms','progress'])
 for(const control of ['none','shortL','shortR','maxL','maxR','reverse','faster','slower','fastL','slowR'])
 for(const lane of [-75,0,75])add({type,arm,side,control,clock,lane,nominal:true});
}
if(job==='body')for(const type of types)for(const side of ['R','L'])for(const move of [-1,0,1])
 for(let lane=-10000;lane>=-15500;lane-=250)add({type,side,move,lane,nominal:true});
if(job==='bat')for(const type of types)for(const base of [100,120,145,150,155,160])for(const side of ['R','L'])
 for(const [meet,power] of [[3,3],[5,5],[9,4],[6,7],[5,9],[10,10]])for(const lane of [0,-75,75])
 for(const step of [-30,0,30])for(let k=0;k<2;k++)add({type,base,side,lane,meet,power,step,seed:81389+777*k,nominal:true});
if(!rows.length)throw Error(job);

function measure({rows,job,emit}){
 const orig=updateBall,release=releasePendingPitch;
 let x,dx=0,dy=0,origin,first,cost;
 getHeldBendDirection=()=>dx;getHeldSpeedChangeDirection=()=>dy;
 const keyboard=getBatterKeyboardMove;
 getBatterKeyboardMove=()=>x?.move&&ball.inPitch?{x:x.move*(x.side==='R'?1:-1),y:0}:keyboard();
 releasePendingPitch=()=>{
  const p=pendingPitch;
  release();
  if(!p||!ball.inPitch)return;
  first=gameNow();cost=activePitcher.currentStamina;
  Object.assign(x,{speedKmh:currentPitchSpeedKmh,startX:p.startX,startY:p.startY,targetX:p.targetX,targetY:p.targetY,
   release:p.releaseTime,windup:p.releaseTime-ball.pitchStartTime,releaseTick:first,frames:p.framesToPlate,
   vx:ball.vx,vy:ball.vy,velocity:Math.hypot(ball.vx,ball.vy),duration:p.framesToPlate*tickMs,plate:ball.plateTime,
   lead:swingState.duration/batJudgmentSpeedMultiplier*.56,initialX:batter.x,staminaAtRelease:cost,peakBend:0,scale:1,inputs:0});
 };
 updateBall=dt=>{
   if(!ball.inPitch||ball.plateCrossingTime!=null)return orig(dt);
   const t=gameNow()-first;
   if(!t)origin=first-dt;
   // Equal wall time: hold from 50 to 250 ms (short test ends at 100 ms).
   const u=x.clock==='ms'?(Math.round(t/tickMs)-3)/15+.1:getPitchProgress();
   dx=dy=0;
   if(u>=.1&&u<.9){
    if(['maxL','fastL'].includes(x.control)||(x.control==='shortL'&&u<.3))dx=-1;
    if(['maxR','slowR'].includes(x.control)||(x.control==='shortR'&&u<.3))dx=1;
    if(x.control==='reverse')dx=u<.5?-1:1;
    if(['faster','fastL'].includes(x.control))dy=1;
    if(['slower','slowR'].includes(x.control))dy=-1;
   }
   if(dx||dy)x.inputs++;
   orig(dt);
   const p=(ball.y-x.startY)/(x.targetY-x.startY);
   const bend=ball.x-x.startX-p*(x.targetX-x.startX);
   x.peakBend=Math.max(Math.abs(bend),x.peakBend);
   x.scale=ball.speedScale;x.endSpeed=currentPitchSpeedKmh;x.endVy=ball.vy;
   x.staminaSpent=cost-activePitcher.currentStamina;
   x.endX=batter.x;
   if(job!=='bat'&&(x.lane===0&&x.side==='R'&&x.arm==='R'&&x.nominal))x.trace.push([t+dt,ball.x,ball.y,ball.speedScale,bend]);
   if(ball.plateCrossingTime!=null){
     x.cross=ball.plateCrossingX;
     x.bend=x.cross-x.targetX;
     x.measured=ball.plateCrossingTime-origin;
     x.fromRelease=ball.plateCrossingTime-x.release;
     x.tickArrival=gameNow()-first+dt;
     x.predicted=ball.plateTime-x.release;
     x.predictionError=x.predicted-x.fromRelease;
   }
 };
 for(const row of rows){
   x=rec={...row,trace:[]};dx=dy=0;
   const {base,type,side,arm,lane,nominal,seed,step=0}=x;
   const speed=x.speed??(nominal?Math.round(base*pitchTypes[type].baseKmhFactor):0);
   const offset=Math.abs(lane)<100?47.7572469113511*lane/100:Math.sign(lane)*(52.339313387696166+(Math.abs(lane)-10000)*2*getPitchRadius(type)/1000);
   const cfg={...x,seed,side,throws:arm,speed,pitchType:type,position:job==='bat'&&x.meet<=7?'back':'initial',
    course:'x',targetX:field.plateX+offset*(side==='R'?1:-1),method:job==='bat'?'strong':'take',
    exact:!x.free,observe:true,mode:'stage4',pitcherId:'shohei',batterId:'otani',dt:job==='bat'?2:tickMs,delay:-157.5+step};
   const a=window.battingAnalyzer.runTrial(cfg),r=a.pitch,m=r.contact,f=r.flight;
   x.windup=x.release-r.start;
   x.result=r.result.kind;x.foul=+(!!r.fieldFoul||x.result==='foul');
   x.contact=+!!m;x.fair=+(!!m&&!x.foul);x.swing=+(a.actualDelay!=null);
   x.window=x.duration-x.lead;x.remaining=x.window-250;
   if(m)Object.assign(x,{D:m.barrelScore,S:m.sweetSpotScore,T:m.timingScore,Z:m.zoneScore,Q:r.unified?.quality,err:m.timeDiff});
   if(f&&x.fair)Object.assign(x,{exit:f.exitSpeedKmh,angle:f.launchAngleDegrees});
   if(!x.trace.length)delete x.trace;
   emit(x)
 }
}
function run(mode){
 let ext='let rec;\n'+E.read('batting-analyzer.js');
 const edit=(a,b)=>{ext=E.replace(ext,a,b)};
 edit('meet:settings.meet??hitter.meet','run:5,meet:settings.meet??hitter.meet');
 edit('activeBatterSide=activeBatter.bats;',`activePitcher.fastKmh=settings.base;
    activePitcher.currentStamina=getPitcherMaxStamina(activePitcher)*(settings.fatigue?.42:1);
    activeBatterSide=activeBatter.bats;`);
 if(job==='shape'){
  edit('startGame("practice");','startGame("versus");pitcherReady=true;');
  edit('enabled && isBattingPracticeMode() && gamePhase','enabled && (trial || isBattingPracticeMode()) && gamePhase');
 }
 if(job==='body')edit('if (ball.inPitch && settings.position!=="current") Object.assign(batter,batterPosition(settings.position));','');
 if(job==='bat')edit('time>=initialPlate+settings.delay','time>=getPitchCrossingTime()-(settings.dt||tickMs)+settings.delay');
 let src=E.source(mode);
 src=E.replace(src,'  if (fairRoll >= solid) return null;','  rec.eligible=1;rec.arc=+(fairRoll<solid);\n  if (fairRoll >= solid) return null;');
 src=E.replace(src,'    if (canWaitForImpact(bestHit, timing, delta)) return;', '    rec.firstReach??=gameNow()-timing.crossing;\n    if (canWaitForImpact(bestHit, timing, delta)) return;');
 src=E.replace(src,'  swingState.madeContact = true;\n  duelMotion?.contact','  rec.distance=bestHit.distanceToBat;\n  swingState.madeContact = true;\n  duelMotion?.contact');
 const result=[];
 E.simulate(ext,measure,{rows,job,emit:x=>result.push(x)},()=>src);
 return result;
}
const old=run('old'),fresh=run('new');
for(let j=0;j<rows.length;j++){
 const a=old[j],b=fresh[j],eq=(l,r)=>assert(Math.abs(l-r)<1e-6,JSON.stringify([j,l,r]));
 for(const k of ['speedKmh','startX','startY','targetX','targetY','lead','release','windup'])eq(a[k],b[k]);
 eq(b.vx,a.vx*.9);eq(b.vy,a.vy*.9);eq(b.duration,a.duration/.9);eq(b.lead,157.5);
 for(const x of [a,b]){
  eq(x.windup,940);eq(x.speedKmh,x.endSpeed);eq(x.endVy,x.vy*x.scale);
  if(x.speed)eq(x.speedKmh,x.speed);
  if(x.measured!=null&&!['faster','slower','fastL','slowR'].includes(x.control)){
    eq(x.duration,x.measured);assert(Math.abs(x.fromRelease-x.duration)<=1000/60+1e-6);
    if(x.control==='none')eq(x.cross,x.targetX);
  }
 }
}
fs.writeFileSync(E.dir+job+'.json',JSON.stringify({old,new:fresh}));
console.log(job,rows.length,JSON.stringify(fresh[0]).slice(0,650));
