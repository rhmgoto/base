"use strict";
const {simulate} = require("./audit-harness");

// Drive the live adapter. Each comparison uses identical random streams,
// presets and counts except for the condition being tested.
function choices() {
  cpuAI.configure({home:4});
  modeSelect.value="watch";
  startGame("watch");
  const starter=activePitcher, hitter=activeBatter, history=cpuAI.inspect().history.away;
  const sampleCount=640;
  let tested=0;
  const observations=(create,n=24)=>Array.from({length:n},(_,i)=>({
    batter:hitter.id,pitcher:starter.id,balls:0,strikes:0,zone:true,side:i%2?1:-1,
    type:"fast",pace:"quick",swing:true,miss:false,timing:0,bunt:false,solid:false,...create(i)
  }));
  const draw=({log=[],balls=0,strikes=0,outs=0,first=false,loaded=false,power=6,
      side="R",player=starter,stamina=1,n=sampleCount}={})=>{
    Object.assign(count,{balls,strikes,outs});
    bases=createEmptyBases();
    const order=selected.away.batters;
    if(first||loaded)bases.first=makeBaseRunner(order.at(-1).player);
    if(loaded){
      bases.second=makeBaseRunner(order.at(-2).player);
      bases.third=makeBaseRunner(order.at(-3).player);
    }
    activePitcher={...player,currentStamina:getPitcherMaxStamina(player)*stamina};
    activeBatter={...hitter,bats:side,power};
    activeBatterSide=resolveBatterSide(activeBatter,activePitcher);
    history.splice(0,history.length,...log);
    let seed=4201;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    const results=[];
    for(let i=0;i<n;i++){
      const state=activePitcher.currentStamina;
      const action=cpuAI.choose(),p=action.decision;
      assert.equal(state,activePitcher.currentStamina);
      assert.equal(action.lockTarget,false);
      assert.equal(action.humanControls,true);
      assert.equal(action.targetX,getSharedPitchCourseAim(action.course,getPitchRadius(p.type),p.type).targetX);
      assert.equal(p.direction,p.side*(-getPullSide()));
      assert.ok(p.reasons.length>=2 && p.reasons.includes(p.purpose));
      assert.equal(p.actual,null);
      assert.equal(p.controlError,null);
      assert.ok(Number.isFinite(p.predicted.x+p.predicted.ms+p.predicted.breakX));
      assert.ok(Object.hasOwn(pitchTypes,p.type));
      for(const seg of [...p.bend,...p.speed]){
        assert.ok(Math.abs(seg.direction)===1 && seg.start>=0 && seg.end<=1 && seg.end>seg.start);
      }
      results.push(p);
    }
    tested+=n;
    return results;
  };
  const compare=(id,feature,control,changed,delta=0)=>{
    const before=control.filter(feature).length,after=changed.filter(feature).length;
    console.log(id,before,"->",after,"/",changed.length);
    assert.ok(after>before+delta,id);
  };
  const quick=p=>p.type==="fast"||p.type==="special";
  const off=p=>p.pace==="offSpeed"&&p.tempt;
  const base=draw();
  const onTime=observations(()=>({})),late=observations(()=>({timing:85}));
  compare("11 late on fast",quick,draw({log:onTime}),draw({log:late}),20);
  const slowLog=(timing,swing=true,zone=true)=>observations(()=>({type:"slow",pace:"offSpeed",timing,swing,zone}));
  // Rare after repeated slow pitches. Increase the sample and margin together.
  const repeat=5;
  compare("12 early on slow",p=>p.type==="slow",
    draw({log:slowLog(0),n:sampleCount*repeat}),draw({log:slowLog(-78),n:sampleCount*repeat}),12*repeat);
  const low=draw({strikes:2,log:slowLog(-37,true,false)});
  compare("13 chase off-speed",off,draw({strikes:2,log:slowLog(-37,false,false)}),low,35);
  assert.ok(low[0].estimated.offChase>0);
  compare("14 attack first pitch",p=>p.side!==0,base,draw({log:onTime}),20);
  const two=draw({strikes:2});
  compare("15 lay off balls",p=>!p.tempt,two,draw({strikes:2,log:slowLog(0,false,false)}),30);
  const recent=draw({log:observations(i=>({zone:false,swing:i<12})),n:1})[0];
  assert.ok(recent.estimated.chase<0);
  assert.equal(draw({log:late.slice(0,3),n:1})[0].estimated.late,0);
  let index=16;
  for(const arm of ["R","L"])for(const side of ["R","L"]){
    const player=selected.home.pitchers.find(p=>p.throws===arm);
    const outcomes=draw({player,side});
    const outside=side==="R"?1:-1;
    const chase=outcomes.filter(p=>p.tempt),inside=outcomes.filter(p=>p.side<0);
    assert.ok(chase.length>50&&inside.length>50);
    assert.ok(chase.every(p=>p.bend[0].direction===outside));
    assert.ok(chase.every(p=>outside*(p.predicted.x-field.plateX)>0));
    assert.ok(inside.every(p=>p.direction===-outside));
    assert.ok(outcomes.every(p=>p.matchup.sameHand===(arm===side)));
    console.log(index++,arm+" vs "+side,"outward command",outside,"count",chase.length);
  }
  const tired=draw({stamina:.13,strikes:2});
  assert.equal(tired.filter(p=>p.type==="special").length,0);
  compare("20 tired pitcher",p=>p.type==="normal",two,tired,15);
  const force=draw({first:true});
  compare("21 double play",p=>p.purpose==="併殺を狙う",draw({first:true,outs:2}),force,65);
  compare("21 off-speed",p=>p.pace==="offSpeed",base,force,20);
  compare("22 power hitter",p=>p.side!==0,base,draw({power:10}),25);
  const full=draw({balls:3,strikes:2,loaded:true});
  compare("24 full count",p=>p.predicted.zone,two,full,40);
  assert.ok(full.every(p=>p.reasons.includes("押し出しを避ける")));
  assert.ok(full[0].walkCost>draw({balls:3,strikes:2,n:1})[0].walkCost);
  assert.ok(new Set(full.map(p=>p.type)).size>=3);
  const prior=draw({log:late});
  const relief=selected.home.pitchers.find(p=>p.throws==="L");
  assert.ok(changePitcher("home",relief.id));
  const next=cpuAI.choose().decision;
  assert.equal(next.matchup.pitcherId,relief.id);
  assert.equal(next.matchup.pitcher,"L");
  assert.notEqual(next.weight.fast,prior[0].weight.fast);
  assert.ok(next.estimated.late<prior[0].estimated.late);
  console.log("25 relief",starter.id,"->",relief.id);
  // The pitcher's strategy must not see the opposing cursor, the last
  // random command error or upcoming input. Also test the switch hitter.
  const one=draw({n:1,side:"S"})[0];
  batter.x=99;batter.y=114;ball.targetX=-123;ball.staminaMistake=true;
  keysDown.add("4");
  assert.deepEqual(draw({n:1,side:"S"})[0],one);
  assert.equal(one.matchup.batter,"L");
  assert.ok(tested>=10000);
  return tested;
}

// Release the nominal command through the actual player/CPU physics. The
// random source is fixed only AFTER choosing, so a preview can be compared
// with a zero-error reference. Real variation is exercised separately.
function trajectory(){
  modeSelect.value="watch";
  cpuAI.debug(true);
  startGame("watch");
  const draw=Math.random,frame=1000/60;
  let n=0,bends=0,speeds=0,delta=0;
  const spread=new Set(),types=new Set();
  let minError=Infinity,maxError=-Infinity;
  for(let i=0;i<300;i++){
    resetBall();
    activePitcher.currentStamina=getPitcherMaxStamina(activePitcher);
    __advanceTime(300);
    assert.ok(setPitcherReady());
    const plan=computerPitchPlan=cpuAI.choose(),intent=plan.decision;
    const before=JSON.stringify(intent.predicted);
    const nominal=i<200;
    Math.random=nominal?()=>.5:draw;
    startPitch(plan.type,plan);
    assert.ok(pendingPitch);
    assert.equal(cpuAI.lastPitch(),null);
    assert.equal(before,JSON.stringify(intent.predicted));
    __advanceTime(pitchWindupDuration);
    releasePendingPitch();
    assert.ok(ball.inPitch);
    for(let j=0;j<400&&ball.y<field.plateY;j++){
      computerBendPitch();
      updateBall(frame);
      __advanceTime(frame);
    }
    assert.ok(Number.isFinite(ball.plateCrossingX));
    cpuAI.finish(ball.touchedPlate?"strike":"ball",0,null);
    const record=cpuAI.lastPitch();
    assert.equal(record.actual.atPlate,true);
    assert.equal(record.actual.x,ball.plateCrossingX);
    assert.equal(record.controlError,ball.targetX-plan.targetX);
    assert.equal(before,JSON.stringify(record.predicted));
    assert.equal(cpuAI.inspect().trace.findLast(row=>row.event==="配球").plan.actual.x,record.actual.x);
    if(nominal){
      types.add(plan.type);
      assert.equal(record.controlError,0);
      if(plan.bendSegments.length)bends++;
      if(plan.speedChangeSegments.length)speeds++;
      delta=Math.max(delta,Math.abs(record.actual.x-record.predicted.x));
      n++;
    }else{
      spread.add(Math.round(record.controlError));
      minError=Math.min(minError,record.controlError);
      maxError=Math.max(maxError,record.controlError);
    }
    Math.random=draw;
  }
  assert.equal(types.size,4);
  assert.ok(delta<.001&&bends>50&&speeds>35&&spread.size>15);
  assert.ok(minError<0&&maxError>0);
  console.log("23 nominal",n,"bends",bends,"speed segments",speeds,"max |error|",delta,
    "real error bins",spread.size);
  // An early contact or HBP has no measured plate crossing.
  resetBall();cpuAI.prepare();
  const short=cpuAI.choose();
  cpuAI.startDelivery(short.decision);
  currentPitchType=short.type;
  ball.x=field.plateX-91;ball.y=field.plateY-35;
  cpuAI.finish("hbp",0,null);
  assert.deepEqual(cpuAI.lastPitch().actual,{x:ball.x,y:ball.y,atPlate:false});
  assert.equal(short.decision.endpointError,null);
  resetBall();cpuAI.prepare();cpuAI.startDelivery(null);
  cpuAI.finish("strike",0,null);
  assert.equal(cpuAI.lastPitch(),null);
}

// Replay the exact same command with held player keys at three frame rates.
// The controls are recorded once; the game may vary the speed as it flies.
function parity(){
  modeSelect.value="watch";startGame("watch");
  const run=(manual,plan,hz)=>{
    resetBall();clearPitchControlKeys();__advanceTime(1000);
    gameMode=manual?"versus":"watch";
    activePitcher.currentStamina=getPitcherMaxStamina(activePitcher);
    pitcherReady=true;
    computerPitchPlan=manual?null:plan;
    startPitch(plan.type,manual?{course:plan.course,pitcherX:plan.pitcherX}:plan);
    assert.ok(pendingPitch);
    __advanceTime(pitchWindupDuration);releasePendingPitch();
    assert.ok(ball.inPitch);
    clearPitchControlKeys();
    const path=[];
    for(let frame=0;frame<600 && ball.y<field.plateY;frame++){
      if(manual){
        clearPitchControlKeys();
        const t=getPitchProgress();
        for(const seg of plan.bendSegments)if(seg.start<=t&&t<seg.end)keysDown.add(seg.direction<0?"4":"6");
        const travel=(ball.y-pitcher.y-96)/(field.plateY-pitcher.y-96);
        for(const seg of plan.speedChangeSegments){
          if(seg.holdToPlate ? travel>=seg.start : seg.start<=t&&t<seg.end)keysDown.add(seg.direction<0?"1":"3");
        }
      }else computerBendPitch();
      updateBall(1000/hz);
      path.push([ball.x,ball.y,ball.curvePower,ball.speedScale,activePitcher.currentStamina]);
      __advanceTime(1000/hz);
    }
    return path;
  };
  const draws=Array.from({length:250},()=>cpuAI.choose())
    .filter(a=>a.bendSegments.length&&a.speedChangeSegments.length).slice(0,10);
  assert.equal(draws.length,10);
  // Include all three signature holds, including both kinds of hard pitch.
  cpuAI.configure({away:5,home:5});startGame("watch");
  const holds=Array.from({length:800},()=>cpuAI.choose()).filter(p=>p.speedChangeSegments[0]?.holdToPlate);
  for(const type of ["slow","fast","special"]){
    for(const dir of type==="slow"?[1]:[1,-1]){
      const plan=holds.find(p=>{
        const s=p.speedChangeSegments[0];
        return p.type===type && s.direction===dir &&
          (type==="slow"?s.start>=.7:dir>0?s.start===0:s.start>=.43&&s.start<=.57);
      });
      assert(plan,"missing hold "+type+" "+dir);
      draws.push(plan);
    }
  }
  Math.random=()=>.5;
  let compared=0;
  for(const hz of [30,60,120])for(const plan of draws){
    const cpu=run(false,plan,hz),manual=run(true,plan,hz);
    assert.equal(cpu.length,manual.length);
    for(let j=0;j<cpu.length;j++)for(let k=0;k<cpu[j].length;k++)
      assert.ok(Math.abs(cpu[j][k]-manual[j][k])<1e-7,`${hz} Hz, frame ${j}, field ${k}`);
    compared+=cpu.length;
  }
  return compared;
}
console.log("Pitch decisions",simulate(80511,choices));
simulate(80523,trajectory);
console.log("Manual/CPU frames",simulate(80524,parity));
