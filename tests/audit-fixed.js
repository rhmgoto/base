const { simulate } = require("./audit-harness");
const assert = require("node:assert/strict");

function boundaries() {
  startGame("watch");
  const names = ["first","second","third","home"];
  function setup() {
    count.outs = 0;
    bases = createEmptyBases();
    for (const name of names.slice(0,3)) bases[name] = makeBaseRunner({id:name,name,run:5});
    const runners = names.map((name,i) => ({
      id:i ? names[i-1] : "bat", startBase:i ? names[i-1] : "batter", targetBase:name,
      arrivalTime:2, arrived:false, currentBase:i ? names[i-1] : null, ...getDefenseBasePointByName(name)
    }));
    defenseState = { ...createDefenseState(), active:true, startTime:1000, runner:runners[0],
      baseRunners:runners.slice(1), battedBall:{isGrounder:true},outcome:{kind:"force",needsThrow:true} };
    return runners;
  }
  let runners = setup();
  const toss = (i,time,extra={}) => ({targetBase:names[i],startTime:time-.2,endTime:time,
    to:getDefenseBasePointByName(names[i]),...extra});
  const result = (i,t,extra,runner=runners[i]) => judgeOutPlay(runner,names[i],toss(i,t,extra)).result;
  const check = (n,actual,expected) => assert.equal(actual,expected,"case "+n+" / "+actual);
  check(1,result(0,1.96),"FORCE_OUT");
  check(2,result(0,2.04),"SAFE");
  check(3,result(0,1.99),"SAFE");
  check(4,result(0,1.8,{receiverOnBase:false}),"SAFE");
  check(5,result(0,1.8,{receiverOnBase:false,baseTouchTime:1.9}),"FORCE_OUT");
  check(6,result(0,2.1,{baseTouchTime:1.8}),"SAFE");
  for (let i=1;i<=3;i++) check(6+i,result(i,1.85),"FORCE_OUT");
  defenseState.completedForceOutBases = ["first"];
  check(10,canRunnerBeForceOutAtBase(runners[1],"second"),false);
  check(11,judgeOutPlay(runners[1],"second",null).out,false);
  check(12,result(1,1.8,{tagTime:1.9}),"TAG_OUT");
  check(13,result(0,1.7,{}, {...runners[2],manualTargetBase:"first",targetBase:"first"}),"TAG_OUT");
  const runner = runners[2];
  Object.assign(runner,{x:600,y:570});
  defenseState.rundown = {x:600,y:570,moving:false,lastTime:1,targetBase:"third"};
  updateRundown(1); updateRundown(1.14);
  check(14,runner.isOut,true);
  for(const [n,i,j] of [[15,1,0],[16,2,1],[17,3,0]]) {
    runners=setup();
    for(const k of [i,j]) {
      defenseState.throw=toss(k,k===i?1.2:1.8);
      updateThrowState(k===i?1.2:1.8);
    }
    check(n,defenseState.completedThrowOuts.map(o=>o.targetBase).join(","),names[i]+","+names[j]);
  }
  runners=setup();
  defenseState.outcome = {kind:"out",caught:true,needsThrow:false};
  Object.assign(runners[2],{flyCatchTime:1,flyRetouchTime:1.9});
  check(18,getThrowOutRunner(toss(1,1.8),true),runners[2]);
  check(19,result(3,1.8,{tagTime:2.01}),"SAFE");
  defenseState.errorRecovery = {type:"drop"};
  check(20,result(3,1.6),"NO_PLAY");
  runners=setup();
  count.outs = 2;
  check(21,getDefenseThrowOutResults(toss(0,1.5))[0]?.outType,"force");
  const score = (times,opts) => applyRunnerResults(times.map((scoreTime,i)=>
    createRunnerResult(bases[names[2-i]],names[2-i],"home",{scoreTime})),{...opts,commit:false}).runs;
  check(22,score([2],{scoringDeadline:2}),0);
  check(23,score([1],{allowRuns:false}),0);
  check(24,score([1.999,2.001],{scoringDeadline:2}),1);
  check(25,score([1.999,2,2.001],{scoringDeadline:2.002}),3);
  // Predictions from a runner command are read-only, even exactly at reception.
  runners=setup();
  defenseState.throw=toss(0,1.85);
  __advanceTime(1900);
  refreshDefenseThrowSafety();
  assert.ok(!defenseState.throw.completed);
  updateThrowState(1.9);
  assert.equal(defenseState.completedThrowOuts.length,1);
  return 25;
}

function pitchMatrix() {
  const pitchers = getPracticePitchers();
  let checks=0;
  for (const player of pitchers) for (const type of Object.keys(pitchTypes)) {
    startGame("versus");
    activePitcher=createMatchPitcher(player);
    setPitcherReady();
    startPitch(type,{lockTarget:true,targetX:640});
    const p=pendingPitch;
    assert.ok(p && Number.isFinite(p.speedKmh+p.framesToPlate) && p.framesToPlate>0,player.id+" "+type);
    const stamina=activePitcher.stamina;
    startPitch(type);
    assert.equal(pendingPitch,p);
    assert.equal(activePitcher.stamina,stamina);
    __advanceTime(p.releaseTime-gameNow()-.01);
    releasePendingPitch();
    assert.ok(!ball.inPitch);
    __advanceTime(.02);
    releasePendingPitch();
    assert.equal(currentPitchSpeedKmh,p.speedKmh);
    assert.ok(Math.abs((p.targetY-ball.y)/ball.vy-p.framesToPlate)<1e-6);
    assert.equal(ball.plateTime,p.releaseTime+p.framesToPlate*(1000/60));
    checks++;
  }
  return {players:pitchers.length,checks};
}
console.log("Boundary cases",simulate(312,boundaries));
console.log("Pitch matrix",simulate(101,pitchMatrix));

function replay(schedule, pause, example) {
  const tick = 1000/60, trace = [];
  let cycle=0, elapsed=0;
  const advance = ms => {
    const end=elapsed+ms;
    while (elapsed<end-.000001) {
      const step=Math.min(end-elapsed,schedule[cycle++%schedule.length]);
      __advanceTime(step); elapsed+=step; gameLoop(performance.now());
    }
  };
  // Inspect the simulation, not terminal graphics. All updates, including
  // catch-up updates, still execute the real gameplay code.
  draw=()=>{};
  const step=update;
  const snap=()=>[gamePhase,gameNow(),ball.x,ball.y,getSwingProgress(),count.outs,scores.away,scores.home,
    defenseState.chosenFielder?.role,defenseState.throw?.targetBase,defenseState.outcome?.label,
    ...[defenseState.runner,...defenseState.baseRunners].filter(Boolean).map(r=>[r.id,r.x,r.y,r.currentBase,r.isOut])];
  update=delta=>{step(delta);trace.push(JSON.stringify(snap(),(_,v)=>typeof v==="number"?+v.toFixed(8):v));};
  function interrupt() {
    if (!pause) return;
    touchControlState.buttons.add(1); keysDown.add("3"); addGamepadVirtualKey("4");
    suspendMatch();
    const before=JSON.stringify(snap());
    __advanceTime(30000);
    gameLoop(performance.now());
    assert.equal(JSON.stringify(snap()),before);
    assert.ok(!isKeyHeld("3")&&!isKeyHeld("4")&&!touchControlState.buttons.size);
    resumeMatch();
  }
  if (example==="pitch") {
    startGame("versus");
    activePitcher={...activePitcher,fastKmh:150};
    Math.random=()=>.5;
    setPitcherReady(); startPitch("fast",{lockTarget:true,targetX:640});
    advance(300); interrupt(); advance(765);
    beforeMatchInput({timeStamp:performance.now()});
    assert.ok(ball.inPitch);
    startSwing(); advance(100); interrupt(); advance(1700);
  } else {
    startGame("watch");count.outs=1;
    for(const name of ["first","second","third"]) bases[name]=makeBaseRunner({name,id:name,run:6});
    startDefensePlay(hitLabels[example],"hit",.79,0,normalize({x:.36,y:-1}),{unifiedDistanceRatio:.51,quality:.8});
    advance(500); interrupt(); advance(1700); interrupt(); advance(10800);
    assert.ok(trace.some(row=>row.includes("defense")));
  }
  return trace;
}
const rates=[30,60,90,120,144].map(fps=>[1000/fps]).concat([[4,32,12,43,8],[100],[200],[500]]);
for (const example of ["pitch","centerReturnGrounder","popup","lineLiner","fenceEdgeFly"]) {
  const reference=simulate(819,replay,rates[1],false,example);
  for(const rate of rates) {
    const data=simulate(819,replay,rate,true,example);
    assert.equal(data.length,reference.length);
    data.forEach((row,i)=>assert.equal(row,reference[i],example+" "+rate+" @ "+i));
  }
}
console.log("Timing replays",rates.length*5);
function interruptions() {
  startGame("versus");
  addGamepadVirtualKey("3");keysDown.add("3");clearGamepadVirtualKeys();
  assert.ok(isPhysicalKeyHeld("3"));
  __advanceTime(3000); advanceGameFrame(performance.now());
  assert.ok(gameClock.suspended);
  resumeMatch(); assert.ok(!gameClock.suspended);
  setPitcherReady();startPitch("fast");
  const release=pendingPitch.releaseTime;
  document.hidden=true; __advanceTime(490);advanceGameFrame(performance.now());
  assert.ok(gameClock.suspended);
  resumeMatch();assert.ok(gameClock.suspended);
  document.hidden=false;resumeMatch();
  assert.equal(pendingPitch.releaseTime,release);
  let n=0;
  const key=getCurrentBgmKey(),music=bgmTracks[key];
  if(music) {
    music.play=()=>{ n++;throw {name:"NotAllowedError"}; };
    setBgmEnabled(true);
    for(let i=0;i<100;i++)updateCurrentBgm();
    assert.equal(n,1);
    unlockBgmAfterUserGesture();assert.equal(n,2);
  }
  const name=Object.keys(sounds)[0];
  setSoundEffectsEnabled(true);
  sounds[name].play=()=>{throw {name:"NotAllowedError"};};
  playSound(name);
}
simulate(48,interruptions);

function assignments() {
  startGame("watch");
  startDefensePlay(hitLabels.grounder,"hit",.44,0,normalize({x:.41,y:-1}),{quality:.6});
  const p=defenseState;
  let swaps=0,prior;
  for(let i=0;i<75;i++) {
    if(i===4)p.controlledRole="SS";
    if(i===7)p.controlledRole="2B";
    updateFieldAssignments(i/60);
    const c=p.coverage;
    if(i>3)assert.equal(c.primary,p.controlledRole);
    if(prior && c.primary!==prior)swaps++;
    prior=c.primary;
    assert.equal(Object.values(c.jobs).filter(j=>j.kind==="primary").length,1);
    assert.ok(c.cover[c.destination] && c.cover.second!==c.primary);
    assert.ok(c.secondary && c.primary!==c.secondary);
  }
  assert.ok(swaps<=2);
  p.throw={targetBase:"first",startTime:2,endTime:3};
  updateFieldAssignments(1.26);assert.equal(p.coverage.destination,"first");
  p.throw.targetBase="third";updateFieldAssignments(1.27);assert.equal(p.coverage.destination,"third");
  const player=p.fielders.find(f=>f.role==="2B");
  startFieldingErrorRecovery(player,getDefenseFielderSimulationPosition(player),1.3,"misplay");
  updateFieldAssignments(1.32);
  // The stationary fixture leaves the ball at home. A nearby pitcher can help.
  assert.equal(p.coverage.primary,"P");
  assert.ok(outfielderRoles.includes(p.coverage.secondary));
  // For a ball beyond the shallow fringe only outfielders may take over.
  p.errorRecovery.target={x:defenseField.bases.second.x,y:defenseField.bases.second.y-910};
  updateFieldAssignments(1.65);
  assert.ok(outfielderRoles.includes(p.coverage.primary));
  assert.equal(Object.values(p.coverage.jobs).filter(j=>j.kind==="primary").length,1);
  resetDefenseState();
  assert.ok(!defenseState.coverage);
  console.log("Coverage and handoff checks passed");
}
simulate(7,assignments);
