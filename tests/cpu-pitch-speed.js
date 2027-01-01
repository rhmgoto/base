"use strict";
// Run real CPU commands against the shared pitch engine, with no prior scouting.
const {simulate}=require("./audit-harness");
function measure(){
  const n=6000;
  // 同じカウント・投手・乱数を使った四隅の調整前の実測値。
  const baseline=[4859,2274,1279,930,649];
  const nearBefore=[4240,2052,1184,854,592];
  const zoneBefore=[5635,5635,5523,5440,5343];
  const rows=[];
  modeSelect.value="watch";firstBatSelect.value="away";
  let clock=10000,seed;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  for(let lv=1;lv<=5;lv++){
    seed=12345;
    cpuAI.configure({away:3,home:lv});
    startGame("watch");
    activePitcher={...activePitcher,fastKmh:150,throws:"R",control:6,stuff:6,fastChange:6,slowChange:6,leftBreak:6,rightBreak:6,stamina:6};
    activeBatter={...activeBatter,power:6,meet:6,bats:"R"};
    setMatchup();
    const r={lv,n,center:0,near:0,change:0,hold:0,large:0,up:0,down:0,slowLate:0,quickEarly:0,quickMid:0,zone:0};
    const seen=new Set();
    let startInside=0,finishWide=0;
    Object.assign(r,{inside:0,outside:0,lateUp:0,lateDown:0,lateBend:0,reverse:0,upDown:0,downUp:0,both:0});
    for(let i=0;i<n;i++){
      seed=941107+i*1979;
      Object.assign(count,{balls:i%4,strikes:Math.floor(i/4)%3,outs:1});
      bases=createEmptyBases();
      activePitcher.currentStamina=getPitcherMaxStamina(activePitcher);
      gameClock.sampled=clock+=1500;
      resetBall();pitcherReady=true;
      const cmd=computerPitchPlan=cpuAI.choose(),seg=cmd.speedChangeSegments[0];
      const hold=seg?.holdToPlate;
      if(cmd.decision.side===0)r.center++;
      if(!cmd.decision.tempt && cmd.decision.side) {
        if(cmd.decision.side<0)r.inside++;
        else r.outside++;
        if(hold && seg.start>=.70){
          if(seg.direction>0)r.lateUp++;
          else r.lateDown++;
        }
      }
      if(seg)r.change++;
      if(hold){
        r.hold++;
        const where=seg.start<.2?"early":seg.start<.65?"middle":"late";
        seen.add(where+seg.direction);
        if(seg.direction>0)r.up++;else r.down++;
        if(cmd.type==="slow"&&where==="late"&&seg.direction===1)r.slowLate++;
        if(cmd.type==="fast"||cmd.type==="special"){
          if(where==="early"&&seg.direction===1)r.quickEarly++;
          if(where==="middle"&&seg.direction===-1)r.quickMid++;
        }
        assert(!cmd.decision.duel.secure);
        assert.equal(seg.end,1);
      }
      // Reset the release RNG so that plan complexity does not change aim errors.
      seed=401763+i*8761;
      startPitch(cmd.type,cmd);
      assert(pendingPitch);
      const start=pendingPitch.startY;
      gameClock.sampled=clock=pendingPitch.releaseTime;
      releasePendingPitch();
      let initialCurve=0, initialSpeed=0, reversed=false;
      for(let j=0;ball.y<field.plateY;j++){
        assert(j<400,"pitch timeout");
        const depth=(ball.y-start)/(field.plateY-start),before=ball.speedScale;
        const curve=ball.curvePower;
        updateBall(tickMs);
        if(!initialCurve && ball.curvePower!==curve){
          if(depth>=.7)r.lateBend++;
          initialCurve=Math.sign(ball.curvePower);
        }
        if(before!==ball.speedScale){
          initialSpeed ||= Math.sign(ball.speedScale-before);
          if(initialSpeed*(ball.speedScale-before)<0)reversed=true;
        }
        if(hold&&!ball.staminaMistake){
          const direction=seg.direction;
          const rating=(direction<0?activePitcher.slowChange:activePitcher.fastChange)
            *(ball.pitchAbilityMultiplier??1)*pitcherAbilityTuning.globalMultiplier;
          const expected=depth<seg.start?before:nextPitchSpeedScale(activePitcher,before,rating,direction,1,cmd.type,currentPitchSpeedKmh);
          assert(Math.abs(ball.speedScale-expected)<1e-7,"hold interrupted "+cmd.type+" "+depth);
        }
        gameClock.sampled=clock+=tickMs;
      }
      const crossed=initialCurve*ball.curvePower<0;
      if(crossed)r.reverse++;
      if(reversed){
        if(initialSpeed>0)r.upDown++;
        else r.downUp++;
        if(crossed)r.both++;
      }
      assert(Number.isFinite(ball.plateCrossingX));
      // 中央寄りの照準から曲げるストライク勝負。制球誤差込みで狙った側まで届くか。
      const plan=cmd.decision;
      if(plan.side && !plan.tempt && cmd.bendSegments.length && plan.edgeFraction<=.62){
        startInside++;
        if(plan.direction*(ball.plateCrossingX-field.plateX)>=24)finishWide++;
      }
      if(Math.abs(ball.speedScale-1)>=.2)r.large++;
      if(Math.abs(ball.plateCrossingX-field.plateX)<=12)r.near++;
      if(ball.touchedPlate)r.zone++;
    }
    const limit=[.99,.95,.90,.50,.30][lv-1];
    assert(r.center>0 && r.center<baseline[lv-1]*limit);
    assert(r.near>0 && r.near<nearBefore[lv-1]*limit);
    assert(Math.abs(r.zone-zoneBefore[lv-1])<n*.01,"zone drift at Lv"+lv);
    if(lv>=4)assert(startInside>300 && finishWide>startInside*.8,
      "late location Lv"+lv+": "+finishWide+"/"+startInside);
    if(lv===1){
      assert(r.center>n*.75);
      assert.equal(r.hold,158);
      assert.equal(r.reverse+r.upDown+r.downUp,0);
    }else{
      assert(r.lateBend>300 && r.reverse>200 && r.upDown>140 && r.downUp>140 && r.both>15);
      assert(r.inside>r.outside && r.outside>r.inside*.3,"corner mix at Lv"+lv);
      assert(r.lateUp>40 && r.lateDown>40,"both late shifts at Lv"+lv);
    }
    assert.equal(seen.size,6);
    assert(r.slowLate&&r.quickEarly&&r.quickMid);
    // 全カウント均等の試験は、長押しを避ける3ボールが実戦より多い。
    // この条件での使用率も上下両方向に検査する。
    // Only single holds are counted here. Two-stage changes are checked above.
    const expectedHold=[.03,.12,.14,.20,.26][lv-1];
    assert(Math.abs(r.hold/n-expectedHold)<.02,"hold rate Lv"+lv);
    rows.push(r);
  }
  return rows;
}
console.table(simulate(1234,measure));
