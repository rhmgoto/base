"use strict";
const {simulateWith}=require("./audit-harness");

simulateWith(require("./recorded-dodgers"), 42, function defenseTiming(){
  let clock=1000;
  const near=(a,b)=>assert(Math.abs(a-b)<1e-6, a+" != "+b);
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  // The minimum flight time must not cancel the short-arm differences.
  for(const d of [125,420,500]){
    const normal=getThrowProfile({arm:5},d);
    near(normal.throwTime,(.78+Math.max(0,d-420)/1180*1.075)/(1.04*1.08));
    for(const [i,scale] of [.70,.775,.85,.925,1,1.06,1.12,1.18,1.24,1.30].entries()){
      const p=getThrowProfile({arm:i+1},d);
      near(p.throwSpeed/normal.throwSpeed,scale);
      near(normal.throwTime/p.throwTime,scale);
    }
  }
  for(let arm=1;arm<=15;arm++){
    let prev=0;
    for(let d=499;d<=901;d++){
      const {throwTime}=getThrowProfile({arm},d);
      assert(throwTime>=prev,"longer throw arrived sooner: "+arm+" at "+d);
      if(arm>1)assert(throwTime<getThrowProfile({arm:arm-1},d).throwTime);
      prev=throwTime;
    }
    near(getThrowProfile({arm},500,{steal:true}).throwSpeed,
      getArmThrowSpeed(arm)*(1-80/1180*(.76-.045*arm))*1.08);
  }
  for(const fielding of [10,11,15]){
    const f={role:"SS",fielding};
    near(getInfielderGrounderErrorChance({isGrounder:true,power:.5},f),.0036);
    near(getInfielderGrounderErrorChance({isGrounder:true,power:1.2},f),.0051);
    near(getBattedBallDropChance({isLiner:true},f),.003);
  }
  for(const [fielding,set,pivot] of [[1,.80,.55],[3,.70,.48],[5,.60,.40],[7,.50,.32],[9,.40,.24],[10,.35,.20],[18,.35,.20]]){
    near(getAutoThrowSetSeconds({fielding}),set);
    near(getSecondExchangeSeconds({fielding}),pivot);
  }
  const hit={isGrounder:true,ballTime:.6,maxHeight:7,exitSpeedKmh:150};
  const contact={t:.72,hard:true,action:"groundCatch"};
  near(getPickupExtraSeconds({...contact,hard:false},hit),0);
  near(getPickupExtraSeconds({...contact,t:1},hit),0);
  near(getPickupExtraSeconds(contact,hit),.08);
  near(getPickupExtraSeconds({...contact,moving:true},hit),.10);
  near(getPickupExtraSeconds({...contact,moving:true,reach:true},hit),.15);
  near(getPickupExtraSeconds({...contact,moving:true,reach:true,action:"diveCatch"},hit),.35);

  // Uniform samples on either side of every difficulty's cutoff.
  const random=Math.random;
  gameMode="single";battingTeam="away";playerTeam="away";
  for(const [i,percent] of [50,70,80,90,98].entries()){
    cpuAI.configure({home:i+1,away:1});cpuAI.reset();
    let rolls=0,fast=0;
    Math.random=()=> (rolls++ + .5)/100;
    for(let j=0;j<100;j++){
      const timing=cpuDefenseThrowTiming();
      assert.equal(timing.throwTimingSuccess,j<percent);
      if(timing.throwTimingSuccess)fast++;
      near(timing.throwTimeMultiplier,1/(j<percent?1.1:.935));
      near(timing.throwArcMultiplier,j<percent?1:1.25);
      const retarget=cpuDefenseThrowTiming(timing);
      assert.equal(retarget.throwTimingSuccess,timing.throwTimingSuccess);
    }
    assert.equal(rolls,100);assert.equal(fast,percent);
  }
  Math.random=random;
  playerTeam="home";
  assert.equal(cpuDefenseThrowTiming().throwTimeMultiplier,undefined);
  cpuAI.configure({});cpuAI.reset();
  const quickThrow=cpuAI.quickThrow;

  // Compare a queued manual throw and automatic play on the same one-hop grounder.
  for(const manual of [false,true])for(const arm of [3,9]){
    let seed=1100+18*7919;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    gameClock.sampled=clock+=1000;
    stadiumSelect.value="fireworks";modeSelect.value="watch";firstBatSelect.value="away";
    startGame("watch");gameShow?.reset();
    count.outs=0;bases.first=makeBaseRunner({id:"r",name:"R",run:5});
    activeBatter={...activeBatter,run:5};
    selected.home.batters=selected.home.batters.map(e=>({...e,player:{...e.player,infieldDefense:9,arm:5}}));
    matchEvents?.begin();
    startDefensePlay(hitLabels.hardGrounder,"hit",1,0,normalize({x:-.5,y:-1}),
      {groundSpeedKmh:125,launchAngle:-4,preserveUnifiedDirection:true});
    const p=defenseState;
    Object.assign(p.fielders.find(f=>f.role==="2B"),{fielding:7,arm});
    if(manual){
      gameMode="versus";defenseControlMode[fieldingTeam()]="manual";
      handleDefenseThrowCommand("second");
      assert.equal(p.queuedThrow.targetBase,"second");
    }
    let rolls=0;
    // The shortstop throws quickly. The second baseman gets a fresh roll.
    cpuAI.quickThrow=()=>++rolls===1;
    let first,second,frames=0;
    for(let j=0;j<320 && gamePhase==="defense" && p===defenseState;j++){
      gameClock.sampled=clock+=tickMs;update(tickMs);
      const t=(clock-p.startTime)/1000;
      if(manual && p.heldBallBase==="second" && p.throw?.completed)handleDefenseThrowCommand("first");
      if(p.throw?.targetBase==="second" && t>=p.throw.startTime)first=p.throw;
      if(p.throw?.exchange?.base==="second"){
        second=p.throw;
        if(t<second.startTime){
          near(dist(ball,defenseField.bases.second),0);
          frames++;
          if(manual && frames===3)handleDefenseThrowCommand("first");
        }
        if(t>=second.endTime)break;
      }
    }
    const v=p.catchVisual;
    assert(v && v.fielderRole==="SS" && !v.caughtInAir);
    assert(v.startTime>=p.battedBall.ballTime && v.startTime<p.battedBall.ballTime+getFirstBounceDuration(p.battedBall));
    assert(first && second && second.targetBase==="first" && frames>=18);
    near(first.startTime-v.startTime,.5);
    near(second.startTime-first.endTime,.32);
    assert.equal(second.exchange.fielder.role,"2B");
    const {first:one,second:two}=defenseField.bases;
    assert.equal(rolls,manual?0:2);
    assert.equal(first.throwTimingSuccess,!manual);
    assert.equal(second.throwTimingSuccess,false);
    near(second.throwTime,getThrowProfile({arm},dist(one,two),{from:two,targetBase:"first"}).throwTime/.935);
    cpuAI.quickThrow=quickThrow;
    assert.equal(p.completedThrowOuts.length,2);
  }

  const direction={x:0,y:-1},origin={x:field.plateX,y:field.plateY-10};
  const fence=getFenceIntersectionFromPoint(origin,direction);
  const scale=getMetersPerBattedBallFieldUnit({direction,fenceTravelDistance:fence.travelDistance});
  for(const [offset,meters] of [[-6,5.26],[15,7.17]]){
    const driveArc={trajectory:"fly",angle:26,speedKmh:150,seconds:3,heightRatio:Math.tan(26*Math.PI/180)/4,
      rangeMeters:(fence.travelDistance*scale+offset)/(getCurrentStadium().airCarryScale??1)};
    const h=buildBattedBall(1.3,direction,hitLabels.fly,{preserveUnifiedDirection:true,directionSweet:1/sprayTuning.flightDamping,driveArc});
    const path=createLiveBallPath(h),r=path.rebound;
    assert.equal(h.wallHit,offset>0);
    near(dist(liveBallPoint(h,path,path.wallTime),fence.point),0);
    assert(Math.abs(dist(r.point,r.end)*scale-meters)<.02);
    near(dist(liveBallPoint(h,path,path.wallTime+r.duration),r.end),0);
    if(h.wallHit)assert(r.duration>=r.drop);
  }
  // A direct liner to center: the runner reads the rebound before committing.
  function centerDrive(arm, send, manualThrow = false) {
    let seed=123;
    Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    gameClock.sampled=clock+=500;
    stadiumSelect.value="fireworks";modeSelect.value="single";firstBatSelect.value="away";
    startGame("single");gameShow?.reset();
    battingTeam="away";playerTeam="away";defenseControlMode={home:"auto",away:"auto"};
    bases=createEmptyBases();count.outs=0;
    activeBatter={...activeBatter,power:6,meet:5,run:5};
    selected.home.batters=selected.home.batters.map(e=>({...e,player:{...e.player,infieldDefense:5,outfieldDefense:5,arm}}));
    const profile={direction,unifiedQuality:.95,liftGrade:.85,exitVelocity:1.18,preserveUnifiedDirection:true,
      quality:.95,feedbackScore:.95,directionSweet:1/sprayTuning.flightDamping};
    const contact=makeContactDrive(profile,18,false);
    startDefensePlay(contact.label,contact.kind,contact.power,0,direction,contact.battedProfile);
    const p=defenseState,r=p.runner;
    assert(p.battedBall.wallHit && r.targetBase==="first");
    if(send){
      setBatterRunnerDestination(r,"second",0);
      r.manualControlled=true;
    }
    if(manualThrow){
      gameMode="versus";defenseControlMode.home="manual";
    }
    let toss, queued = false;
    for(let frame=0;frame<1000 && p===defenseState && gamePhase==="defense";frame++){
      gameClock.sampled=clock+=tickMs;update(tickMs);
      if(manualThrow && p.surfaceContact && !p.unifiedCircleCatchComplete && !queued){
        handleDefenseThrowCommand("second");
        assert.equal(p.queuedThrow.targetBase,"second");
        queued = true;
      }
      if(!send && !p.wallContactTime)assert.equal(r.targetBase,"first");
      if(p.unifiedCircleCatchComplete && p.throw?.targetBase==="second")toss=p.throw;
    }
    assert.equal(queued,manualThrow);
    assert(p.wallContactTime && p.chosenFielder.wallReturn && toss);
    const ordinary={...p.chosenFielder,wallReturn:false};
    const added=toss.startTime-p.catchVisual.startTime-getAutoThrowSetSeconds(ordinary,p.outcome);
    assert(added>=.2 && added<=.3);
    const distance=dist(toss.from,toss.to);
    assert(toss.throwTime>getThrowProfile(ordinary,distance,{from:toss.from,targetBase:"second"}).throwTime);
    return {arrival:toss.endTime,second:!!bases.second,first:!!bases.first,out:r.isOut};
  }
  cpuAI.quickThrow=()=>false;
  const regular=centerDrive(5,false), strong=centerDrive(9,false);
  assert(regular.second && !regular.out);
  assert(strong.first && !strong.out && strong.arrival<regular.arrival);
  const sent=centerDrive(9,true);
  assert(sent.out && !sent.second);
  const queued=centerDrive(5,true,true);
  near(regular.arrival,queued.arrival);
  assert(queued.second && !queued.out);
  cpuAI.quickThrow=()=>true;
  const quick=centerDrive(5,false);
  assert(quick.second && !quick.out && quick.arrival<regular.arrival);
  // With the faster defense the runner beats arm 5, but arm 6 now gets him.
  const close=centerDrive(5,true);
  assert(close.second && !close.out);
  assert(centerDrive(6,false).first && centerDrive(6,true).out);
  assert(centerDrive(7,false).first && centerDrive(7,true).out);
  cpuAI.quickThrow=quickThrow;
  console.log("Center wall returns and automatic/manual running passed");

  console.log("Fence rebound and manual/CPU double-play timing passed");
});
