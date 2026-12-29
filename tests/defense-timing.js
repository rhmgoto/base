"use strict";
const {simulate}=require("./audit-harness");

simulate(42, function defenseTiming(){
  let clock=1000;
  const near=(a,b)=>assert(Math.abs(a-b)<1e-6, a+" != "+b);
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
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
    near(second.throwTime,getThrowProfile({arm},dist(one,two),{from:two,targetBase:"first"}).throwTime);
    assert.equal(p.completedThrowOuts.length,2);
  }

  const direction={x:0,y:-1},origin={x:field.plateX,y:field.plateY-10};
  const fence=getFenceIntersectionFromPoint(origin,direction);
  const scale=getMetersPerBattedBallFieldUnit({direction,fenceTravelDistance:fence.travelDistance});
  for(const [offset,meters] of [[-6,4.82],[15,12.84]]){
    const driveArc={trajectory:"fly",angle:26,speedKmh:150,seconds:3,heightRatio:Math.tan(26*Math.PI/180)/4,
      rangeMeters:(fence.travelDistance*scale+offset)/(getCurrentStadium().airCarryScale??1)};
    const h=buildBattedBall(1.3,direction,hitLabels.fly,{preserveUnifiedDirection:true,directionSweet:1/sprayTuning.flightDamping,driveArc});
    const path=createLiveBallPath(h),r=path.rebound;
    assert.equal(h.wallHit,offset>0);
    near(dist(liveBallPoint(h,path,path.wallTime),fence.point),0);
    assert(Math.abs(dist(r.point,r.end)*scale-meters)<.02);
  }
  console.log("Fence rebound and manual/CPU double-play timing passed");
});
