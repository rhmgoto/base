"use strict";
const {simulate}=require("./engine");
function extremes(){
  let contacts=0,trials=0;
  const finish=cpuAI.finish;
  let result,touched;
  const resolve=resolveSwingResult;
  resolveSwingResult=(...args)=>{touched=true;return resolve(...args)};
  cpuAI.finish=(kind,...args)=>{result=kind;return finish(kind,...args)};
  modeSelect.value="single";firstBatSelect.value="away";
  awayPresetSelect.value=homePresetSelect.value="dodgers";
  for(const speed of [160,165,185])for(const x of [-30,0,30]){
    let hits=0;
    for(let offset=-60;offset<=60;offset+=10){
      touched=false;result=null;startGame("single");playerTeam="away";
      Object.assign(activePitcher,{fastKmh:speed,fastChange:20,stuff:20,throws:"R"});
      Object.assign(activeBatter,{bats:"R",meet:6,power:6});
      setMatchup();startReliefBoost("home",activePitcher);__advanceTime(3500);
      const cmd=computerPitchPlan={type:"special",pitcherX:field.plateX,course:{direction:0},targetX:field.plateX+x,
        humanControls:true,perfectControl:true,bendSegments:[],speedChangeSegments:[{start:0,end:1,direction:1}]};
      const expected=predictComputerPitch(cmd,{...activePitcher,fastKmh:speed*1.1});
      assert(setPitcherReady());startPitch("special",cmd);
      const p=pendingPitch;
      p.speedKmh=Math.round(speed*1.2*1.15*1.1);
      p.framesToPlate=pitchTravelFrames(pitchTypes.special,p.startY,p.speedKmh);
      assert.equal(expected.speedKmh,p.speedKmh);
      const time=p.releaseTime+expected.ms-tickMs-swingTimeAtProgress(.56,swingState.duration,playerSwingProfile("strong")||activeBatting)+offset;
      for(let j=0;j<500&&!result;j++){
        __advanceTime(tickMs);
        if(ball.inPitch&&gameNow()>=time&&!swingState.didSwingThisPitch)startSwing(time,"strong",playerSwingProfile("strong"));
        update(tickMs);
      }
      assert(result);assert.equal(currentPitchSpeedKmh,p.speedKmh);
      assert(ball.speedScale>1);
      const last=cpuAI.inspect().history.away.at(-1);
      assert(last.swing);
      assert.equal(touched,!last.miss);if(touched)hits++;
      trials++;
    }
    console.log(speed,x,hits);
    assert(hits>0);contacts+=hits;
  }
  return {contacts,trials};
}
console.log(simulate("D",extremes,{}));
