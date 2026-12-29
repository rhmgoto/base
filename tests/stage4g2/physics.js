"use strict";
const {simulate,fs,path,out}=require("./engine");
const [stage="D",kind="speed",size="1000"]=process.argv.slice(2);
function trial({stage,kind,n}){
  let seed,clock=5000,bend=0,change=0;
  const types=["slow","normal","fast","special"],ratios=[.6,.9,1,1.15],rows=[];
  modeSelect.value="versus";firstBatSelect.value="away";startGame("versus");
  battingTeam="away";activeBatter.bats="R";setMatchup();
  activePitcher={...activePitcher,control:6,fastKmh:160,stamina:10,leftBreak:6,rightBreak:6,fastChange:10,slowChange:10,stuff:6};
  getHeldBendDirection=()=>bend&&getPitchProgress()>.4&&getPitchProgress()<.52?bend:0;
  getHeldSpeedChangeDirection=()=>change;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function fire(type,dir,percent,fixed){
    gameClock.sampled=clock+=1500;
    activePitcher.currentStamina=getPitcherMaxStamina(activePitcher)*percent;
    const start=activePitcher.currentStamina;
    pitcherReady=true;ball.active=isPitching=ball.inPitch=false;
    const aim=getSharedPitchCourseAim({direction:dir},getPitchRadius(type),type);
    startPitch(type,{course:{direction:dir},perfectControl:fixed});
    assert(pendingPitch);
    const plan=pendingPitch;
    gameClock.sampled=clock=plan.releaseTime;
    releasePendingPitch();
    const dy=field.plateY-ball.y;
    let frames=0,hbp=false,body=false;
    while(!hasBallPassedHomePlate()||ball.plateCrossingX==null){
      assert(++frames<800);gameClock.sampled=clock+=tickMs;
      updateBall(tickMs);
      if(!body&&isBallHittingBatter()){body=true;hbp=!isStrikePitchForHbp()}
    }
    const t=(ball.plateCrossingTime-plan.releaseTime)/1000;
    const x=ball.plateCrossingX-field.plateX,dx=ball.plateCrossingX-aim.targetX;
    assert(Number.isFinite(t)&&t>0&&Number.isFinite(dx));
    return {ms:t*1000,frames:Math.ceil(t*60-1e-6),speed:dy/t,kmh:currentPitchSpeedKmh,stuff:getEffectivePitcherStuff(),
      cost:start-activePitcher.currentStamina,dx,mae:Math.abs(dx),mid:+(Math.abs(x)<18),strike:+(!hbp&&(body||ball.touchedPlate)),
      hbp:+hbp,far:+(Math.abs(dx)>60),wild:+(plan.controlMissType==="wild"),
      mistake:+(plan.controlMissType==="mistake"||plan.staminaMistake)};
  }
  function sample(meta,count,fn){
    seed=490237;const vals=Array.from({length:count},fn);
    const row={stage,...meta,n:count};
    for(const k of Object.keys(vals[0])){
      const x=vals.map(v=>v[k]),avg=x.reduce((a,b)=>a+b)/count;
      row[k]=avg;
      if(["ms","kmh","dx"].includes(k)){
        row[k+"SD"]=Math.sqrt(x.reduce((a,v)=>a+(v-avg)**2,0)/count);
        row[k+"Min"]=Math.min(...x);row[k+"Max"]=Math.max(...x);
      }
    }
    rows.push(row);return row;
  }
  if(kind==="speed"){
    for(const kmh of [120,130,140,150,155,160,165])for(const control of ["base","random","accelerate","brake"]){
      activePitcher.fastKmh=kmh;change=control==="accelerate"?1:control==="brake"?-1:0;
      Math.random=control==="random"?random:()=>.5;
      const set=types.map(type=>sample({kmhAbility:kmh,control,type},control==="random"?n:1,()=>fire(type,0,1,true)));
      for(const [i,r]of set.entries()){
        assert(Math.abs(r.stuff/set[2].stuff-(i===3?2:1))<1e-6);
        if(control==="base"){
          if(stage!=="A")assert(Math.abs(r.speed/set[2].speed-ratios[i])<.006);
          assert(Math.abs(r.cost-[.55,.825,1.1,3.3][i])<1e-6);
        }
      }
    }
    Math.random=()=>.999999;change=1;activePitcher.fastChange=20;activePitcher.stuff=20;
    startReliefBoost(fieldingTeam(),activePitcher);
    for(const kmh of [160,165,185])for(const dir of [-1,0,1]){
      activePitcher.fastKmh=kmh;
      const r=sample({kmhAbility:kmh,control:"relief"+dir,type:"special"},1,()=>fire("special",dir,1,true));
      assert(r.strike&&r.ms<400);
    }
  }else{
    Math.random=random;
    for(const control of [2,4,6,8,10])for(const arm of ["L","R"])for(const course of [-1,0,1])
    for(const type of types)for(const mode of ["plain","tired","bend"]){
      Object.assign(activePitcher,{control,throws:arm});
      bend=mode==="bend"?(-course||1):0;
      sample({control,arm,course,type,mode},n,()=>fire(type,course*-getPullSide(),mode==="tired"?.35:1,false));
    }
  }
  return rows;
}
const data=simulate(stage,trial,{stage,kind,n:+size});
const keys=Object.keys(data[0]);
fs.writeFileSync(path.join(out,kind+"-"+stage+".csv"),[keys,...data.map(r=>keys.map(k=>typeof r[k]==="number"?+r[k].toFixed(6):r[k]))].join("\n")+"\n");
console.log(stage,kind,data.length,data.reduce((a,b)=>a+b.n,0));
