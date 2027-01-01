"use strict";
const {simulateWith} = require("./audit-harness");
const simulate = (...args) => simulateWith(require("./recorded-dodgers"), ...args);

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
      for(const pair of [p.bend,p.speed])if(pair.length>1){
        assert.equal(pair.length,2);
        assert(pair[0].byDistance && pair[1].byDistance && pair[0].end<=pair[1].start);
        assert.equal(pair[0].direction,-pair[1].direction);
        assert(!p.duel.secure && !p.outsideBalls);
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
  // 上位は通常時から中央狙いがまれ。残った中央狙いがさらに減ることを比較する。
  const attackSample=sampleCount*5;
  const neutral=draw({n:attackSample});
  const reducedCenter=neutral.filter(p=>!p.side).length*.25;
  compare("14 attack first pitch",p=>p.side!==0,neutral,draw({log:onTime,n:attackSample}),reducedCenter);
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
    const curves=chase.filter(p=>!p.outsideBalls),direct=chase.filter(p=>p.outsideBalls);
    assert.ok(curves.length && direct.length);
    assert.ok(curves.every(p=>p.bend[0].direction===outside));
    assert.ok(chase.every(p=>p.direction*(p.predicted.x-field.plateX)>0));
    for(const p of direct){
      assert.ok(!p.bend.length && !p.speed.length);
      assert.ok([.5,1,2].includes(p.outsideBalls));
      assert.ok(p.side===1 || (p.side===-1 && p.type==="fast" && p.outsideBalls===.5));
      const radius=getPitchRadius(p.type),edge=getHomePlateEdgeXAtY(field.plateY,p.direction);
      assert.ok(Math.abs(p.predicted.x-edge-p.direction*radius*(1+2*p.outsideBalls))<1e-6);
      assert.equal(p.desiredX,p.aim.x);
    }
    assert.ok(inside.every(p=>p.direction===-outside));
    for(const lane of [-1,1]){
      const corners=outcomes.filter(p=>!p.tempt&&p.side===lane&&p.bend.length);
      const breakingOut=corners.filter(p=>p.bend[0].direction===outside*lane);
      assert(breakingOut.length>15 && corners.length-breakingOut.length>15);
      for(const p of breakingOut){
        assert(p.edgeFraction>0 && p.edgeFraction<=1 && p.edge<=1);
        assert(p.direction*(p.predicted.x-p.aim.x)>0);
      }
    }
    assert.ok(outcomes.every(p=>p.matchup.sameHand===(arm===side)));
    console.log(index++,arm+" vs "+side,"outward command",outside,"count",chase.length);
  }
  const tired=draw({stamina:.13,strikes:2});
  assert.equal(tired.filter(p=>p.type==="special").length,0);
  compare("20 tired pitcher",p=>p.type==="normal",two,tired,15);
  const force=draw({first:true});
  compare("21 double play",p=>p.purpose==="併殺を狙う",draw({first:true,outs:2}),force,65);
  // Small effect across a mix of breaking and straight deliveries. Keep the
  // same percentage margin over ten times as many samples.
  const paceSamples=sampleCount*10;
  compare("21 off-speed",p=>p.pace==="offSpeed",draw({n:paceSamples}),draw({first:true,n:paceSamples}),20*10);
  compare("22 power hitter",p=>p.side!==0,neutral,draw({power:10,n:attackSample}),reducedCenter);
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

// Same opening matchup at all five levels. Compare decisions before scatter
// so a lucky miss cannot stand in for aiming a breaking pitch at the edge.
function pitchLocations(){
  firstBatSelect.value="away";
  const samples=1500, rows=[];
  for(let level=1;level<=5;level++){
    cpuAI.configure({home:level});
    startGame("watch");
    const pitcherBefore={...activePitcher};
    let seed=7854,center=0,bends=0,distance=0,edgeBreaks=0;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for(let i=0;i<samples;i++){
      const cmd=cpuAI.choose(),p=cmd.decision;
      if(!p.side)center++;
      if(!p.side || p.tempt || !cmd.bendSegments.length)continue;
      assert.equal(cmd.lockTarget,false);
      assert.equal(cmd.targetX,getPitchCourseTargetX({direction:p.direction,edgeFraction:p.edgeFraction},getPitchRadius(p.type)));
      if(p.bend[0].direction===p.direction)edgeBreaks++;
      distance+=p.direction*(p.predicted.x-field.plateX);
      bends++;
    }
    assert.deepEqual(activePitcher,pitcherBefore);
    if(level===1)assert.equal(edgeBreaks,0);
    else assert(edgeBreaks>bends*.25 && edgeBreaks<bends*.8);
    rows.push({center:center/samples,bends,mean:distance/bends});
  }
  const [easy,normal,mid,hard,top]=rows;
  assert(easy.center>.75 && normal.center>.20 && normal.center<.35 && normal.center>mid.center+.10);
  assert(mid.center>hard.center && hard.center>top.center);
  assert(hard.bends>mid.bends && top.bends>mid.bends);
  assert(hard.mean>mid.mean+2 && top.mean>hard.mean+1);
}

// Compare identical 0-2 counts with completed pitches only. Never feed the
// strategy a batter cursor, future pitch, or the intended miss distance.
function straightBaits(){
  firstBatSelect.value="away";
  const examples=new Map(), rows=[];
  for(let level=1;level<=5;level++){
    cpuAI.configure({home:level});
    startGame("watch");
    const history=cpuAI.inspect().history.away;
    function sample(profile,balls=0,strikes=2,loaded=false){
      Object.assign(count,{balls,strikes,outs:0});
      bases=createEmptyBases();
      if(loaded)for(const base of ["first","second","third"])bases[base]=makeBaseRunner(activeBatter);
      history.length=0;
      if(profile)for(let i=0;i<16;i++){
        const type=i%2?"fast":"slow",gapBalls=i%4<2?.5:1.5;
        const swing=profile==="chase"||profile===type||profile==="near"&&gapBalls<1;
        history.push({pitcher:activePitcher.id,batter:activeBatter.id,balls:0,strikes:1,
          type,pace:i%2?"quick":"offSpeed",side:1,zone:false,gapBalls,swing,miss:swing,timing:0});
      }
      let seed=87235;
      Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
      const result={total:0,wide:0,fast:0,normal:0,slow:0};
      for(let i=0;i<2000;i++){
        const cmd=chooseComputerPitchPlan(),p=cmd.decision;
        if(!p.outsideBalls)continue;
        assert.ok(p.tempt && !cmd.lockTarget && !cmd.bendSegments.length && !cmd.speedChangeSegments.length);
        assert.equal(cmd.course.outsideBalls,p.outsideBalls);
        assert.ok([.5,1,2].includes(p.outsideBalls));
        assert.ok(p.side===1 || (p.outsideBalls===.5&&cmd.type==="fast"&&!loaded));
        if(p.outsideBalls===2)assert.ok(strikes===2&&balls<2&&!loaded&&p.side===1);
        result.total++;result[cmd.type]++;result.wide+=Number(p.outsideBalls===2);
        if(level===5&&p.side===1)examples.set(cmd.type+p.outsideBalls,cmd);
      }
      return result;
    }
    const chase=sample("chase"),take=sample("take"),two=sample(null);
    assert.ok(two.total>sample(null,0,0).total);
    assert.equal(sample("chase",3,2).total,0);
    assert.equal(sample("chase",2,2,true).total,0);
    if(level===1)assert.deepEqual(chase,take);
    else assert.ok(chase.total>take.total && chase.wide>take.wide);
    if(level===5){
      assert.ok(chase.wide>sample("near").wide*3);
      const slow=sample("slow"),fast=sample("fast");
      assert.ok(slow.slow>fast.slow*2 && fast.fast>slow.fast*2);
    }
    rows.push([level,two.total,chase.total,take.total,chase.wide,take.wide]);
  }
  for(let i=1;i<rows.length;i++)assert.ok(rows[i][2]-rows[i][3]>rows[i-1][2]-rows[i-1][3]);
  // Send each exact gap through the match physics, with scatter neutralized.
  // Replay in single-player as well as watch mode, including a real miss.
  for(const mode of ["single","watch"]){
    startGame(mode);
    for(const type of ["fast","normal","slow"])for(const gap of [.5,1,2]){
      const cmd=examples.get(type+gap);
      assert(cmd,type+" at "+gap);
      for(const random of [.5,.72]){
        resetBall();__advanceTime(1000);
        activePitcher.currentStamina=getPitcherMaxStamina(activePitcher);
        assert(setPitcherReady());
        computerPitchPlan=cmd;
        Math.random=()=>random;
        startPitch(type,cmd);
        assert.equal(pendingPitch.intendedX,cmd.targetX);
        __advanceTime(pitchWindupDuration);releasePendingPitch();
        for(let i=0;i<400&&ball.plateCrossingX==null;i++){
          updateBall(tickMs);__advanceTime(tickMs);
        }
        assert(Number.isFinite(ball.plateCrossingX));
        assert.equal(ball.curvePower,0);assert.equal(ball.speedScale,1);
        const edge=getHomePlateEdgeXAtY(field.plateY,cmd.course.direction);
        const measured=(Math.abs(ball.plateCrossingX-edge)-ball.radius)/(2*ball.radius);
        if(random===.5)assert(Math.abs(measured-gap)<1e-6);
        else assert(Math.abs(measured-gap)>.001,"pitcher scatter must remain active");
        cpuAI.finish(ball.touchedPlate?"strike":"ball",0,null);
        assert.ok(Math.abs(cpuAI.inspect().history.away.at(-1).gapBalls-Math.max(0,measured))<1e-6);
      }
    }
  }
  return rows;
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
        const travel=(ball.y-pitcher.y-96)/(field.plateY-pitcher.y-96);
        for(const seg of plan.bendSegments){
          const pos=seg.byDistance?travel:t;
          if(seg.start<=pos&&pos<seg.end)keysDown.add(seg.direction<0?"4":"6");
        }
        for(const seg of plan.speedChangeSegments){
          const pos=seg.byDistance?travel:t;
          if(seg.holdToPlate ? travel>=seg.start : seg.start<=pos&&pos<seg.end)keysDown.add(seg.direction<0?"1":"3");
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
  const plans=Array.from({length:1600},()=>cpuAI.choose());
  const both=plans.filter(p=>p.bendSegments.length===2 && p.speedChangeSegments.length===2);
  assert(both.length>=10);
  draws.push(...both.slice(0,10));
  const holds=plans.filter(p=>p.speedChangeSegments[0]?.holdToPlate);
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
// Against a human there is no CPU batter's read to tell the pitcher what
// was thrown. Exercise the pitcher's own history, including two-axis pitches.
function twoStrikeMix(){
  modeSelect.value="single";
  firstBatSelect.value="away";
  const totals=[];
  for(let level=1;level<=5;level++){
    cpuAI.configure({home:level});
    startGame("single");
    assert(isPlayerBatting());
    for(const side of ["R","L"]){
      activeBatter={...activeBatter,bats:side};
      activeBatterSide=side;
      const outside=side==="R"?1:-1;
      const history=cpuAI.inspect().history.away;
      const tally=[level,side];
      for(const strikes of [1,2]){
        history.length=0;
        Object.assign(count,{balls:1,strikes,outs:1});
        let downUp=0,inOut=0;
        for(let i=0;i<1200;i++){
          const p=cpuAI.choose().decision;
          const speed=p.speed[1]?.direction===1,escape=p.bend[1]?.direction===outside;
          if(escape)assert.equal(p.bend[0].direction,-outside);
          if(strikes===2){
            assert(!(speed && history.at(-1)?.downUp));
            assert(!(escape && history.at(-1)?.inOut));
          }
          downUp+=speed;
          inOut+=escape;
          cpuAI.prepare();
          cpuAI.startDelivery(p);
          cpuAI.finish("foul",0);
          assert.equal(history.at(-1).downUp,speed);
          assert.equal(history.at(-1).inOut,escape);
        }
        tally.push(downUp,inOut);
      }
      if(level===1)assert.deepEqual(tally.slice(2),[0,0,0,0]);
      else {
        assert(tally[4]>tally[2],"more deceleration followed by acceleration");
        assert(tally[5]>tally[3],"more inside-to-outside reversals");
      }
      totals.push(tally);
    }
  }
  return totals;
}
console.log("Two-strike choices [level, side, 1S speed, 1S escape, 2S speed, 2S escape]",simulate(737,twoStrikeMix));
console.log("Pitch decisions",simulate(80511,choices));
simulate(7,pitchLocations);
console.log("Direct pitches per 2000 [level, 0-2, chase, take, wide chase, wide take]",simulate(621,straightBaits));
simulate(80523,trajectory);
console.log("Manual/CPU frames",simulate(80524,parity));
