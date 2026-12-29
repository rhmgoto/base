"use strict";
const {simulate,fs,dir,path}=require("./engine");
const [stage="D+",n="140",label=stage]=process.argv.slice(2);
function run(n){
  const rows=[],frame=1000/60;
  // Run the full depth of the plate. Intercept the call before it changes the
  // count so every cell starts at the exact requested count and rested state.
  let call;
  finishPitch=(label,kind)=>{call=kind};
  for(let lv=1;lv<=5;lv++){
    cpuAI.configure({away:3,home:lv});
    modeSelect.value="watch";firstBatSelect.value="away";startGame("watch");
    const starter=activePitcher;
    for(const control of [3,6,9])for(const energy of [1,.19]){
      activePitcher={...starter,control};
      for(let b=0;b<4;b++)for(let k=0;k<3;k++){
        let seed=93571+b*673+k*83;
        Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
        const r={lv,control,energy,count:b+"-"+k,n};
        const plus=(key,v=true)=>r[key]=(r[key]||0)+Number(v);
        Object.assign(count,{balls:b,strikes:k,outs:0});
        for(let i=0;i<n;i++){
          resetBall();activePitcher.currentStamina=getPitcherMaxStamina(activePitcher)*energy;
          __advanceTime(300);assert(setPitcherReady());
          const plan=computerPitchPlan=cpuAI.choose(),p=plan.decision;
          assert(!plan.lockTarget&&!plan.perfectControl&&!plan.countPressure&&plan.humanControls);
          startPitch(plan.type,plan);assert(pendingPitch);
          __advanceTime(pitchWindupDuration);releasePendingPitch();
          call=null;
          for(let j=0;j<400&&!call;j++){
            computerBendPitch();updateBall(frame);__advanceTime(frame);
            if(isBallHittingBatter())call=isStrikePitchForHbp()?"strike":"hbp";
            else if(hasBallPassedHomePlate()||isPitchOutOfHorizontalBounds())judgePitchAtPlate();
          }
          assert(call);
          if(!Number.isFinite(ball.plateCrossingX)){
            plus("short");
          }else plus("crossed");
          const x=((ball.plateCrossingX??NaN)-field.plateX)*-getPullSide();
          plus(plan.type);plus("middle",p.side===0);plus("bait",p.tempt);plus("inner",p.side<0);
          plus("mid",Math.abs(x)<18);plus("in",x<=-18);plus("out",x>=18);plus("zone",call==="strike");plus("hbp",call==="hbp");
          plus("accel",ball.speedScale>1.01);plus("brake",ball.speedScale<.99);plus("bend",Math.abs(ball.curvePower)>.01);
          plus("kmh",currentPitchSpeedKmh);plus("under120",currentPitchSpeedKmh<120);plus("over150",currentPitchSpeedKmh>=150);
          plus("command",Math.abs(ball.targetX-p.aim.x));
        }
        rows.push(r);
      }
    }
  }
  return rows;
}
const rows=simulate(stage,run,+n);
fs.writeFileSync(path.join(dir,"take_"+label+".json"),JSON.stringify(rows));
for(let i=1;i<=5;i++){
 const g=rows.filter(r=>r.energy===1&&r.lv===i);
 const rate=(list,key)=>Math.round(100*list.reduce((n,r)=>n+(r[key]||0),0)/list.length/n);
 console.log(i,"00/01/02/10/11/12/20/21/22/30/31/32",...g.slice(0,12).map(x=>rate(g.filter(y=>x.count===y.count),"zone")),
   "all",...["zone","middle","mid","bait","normal","fast","slow","special"].map(k=>rate(g,k)));
}
