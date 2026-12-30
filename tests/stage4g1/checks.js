"use strict";
const assert=require("node:assert/strict");
const {simulate}=require("./engine");
const grid=require("../stage4f4/grid");
const engine=require("../audit35/engine");
// Reuse the stage 4-F.4 analyzer inputs, including both hands, edge courses,
// timing offsets and keyboard movement. Swap both engine and CPU files.
function human(stage,job){
  const out=[],original=engine.simulate;
  // This comparison isolates the G.1 CPU. Replay the same pre-G.2 pitch
  // speeds and field settings on both sides of the strict equality check.
  const replay=stage==="A"?"":`
    for(const [key,speed,display] of [["normal",.85,.87],["slow",.60,.73],["special",1.10,1.10]])
      Object.assign(pitchTypes[key],{speedFactor:1.15*speed,baseKmhFactor:display});
    // G.1当時は手動打撃も現在のCPUと同じ判定幅だった。
    Object.assign(battingTiming.player,battingTiming.cpu);
    liveBallTuning.directReboundDistanceScale=1;
    // G.1のCPU差分比較は二遊間の位置と担当判断も当時のものに統一する。
    readInfieldPlay=()=>null;
    for(const list of Object.values(defensiveLineups))
      for(const f of list)if(isTemporaryInfielderRole(f.role))f.y+=infieldTuning.setback;
    // H.1の外野だけを拡張前の輪郭に戻して同じ打球座標を比較。
    const boosted=getFieldingMoveSpeed,profile=getThrowProfile;
    getFieldingMoveSpeed=x=>boosted(x)/fieldTuning.runBoost;
    getThrowProfile=(...args)=>{
      const p=profile(...args);p.throwTime*=fieldTuning.throwBoost;p.throwSpeed/=fieldTuning.throwBoost;return p;
    };
    const contour=getActiveFencePolyline;
    getActiveFencePolyline=(scale=getOutfieldScale())=>contour(scale);
  `;
  engine.simulate=(extra,fn,args)=>simulate(stage,fn,args,replay+extra);
  try{
    grid("",job,r=>out.push(r),0,r=>r.slot%(job==="border"?4:3)===0);
  }finally{engine.simulate=original}
  assert(out.some(r=>r.contact&&r.v));
  return out;
}
for(const job of ["border","move"]){
  const prior=human("A",job),live=human("D+",job);
  assert.deepEqual(live,prior);
  console.log(job,"identical",live.length);
}
function debug(active){
  cpuAI.configure({away:2,home:5});cpuAI.debug(active);
  const log=[],done=cpuAI.finish;
  cpuAI.finish=(kind,...args)=>{
    done(kind,...args);
    log.push({...cpuAI.inspect().history[battingTeam].at(-1),x:ball.x,y:ball.y});
  };
  inningsSelect.value="1";modeSelect.value="watch";startGame("watch");
  for(let i=0;gamePhase!=="gameover";i++){
    assert(i<100000);
    __advanceTime(tickMs);update(tickMs);
  }
  assert(log.length>5);assert.equal(cpuAI.inspect().trace.length>0,active);
  return {log,scores,next:Math.random()};
}
assert.deepEqual(simulate("D+",debug,false),simulate("D+",debug,true));
console.log("debug parity");
function modes(){
  const results=[];
  for(const mode of ["single","watch"]){
    cpuAI.configure({away:1,home:5});
    modeSelect.value=mode;firstBatSelect.value="home";startGame(mode);
    assert(cpuAI.cpu("home"));assert.equal(cpuAI.cpu("away"),mode==="watch");
    let seed=72;Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
    cpuAI.prepare();const sw=cpuAI.inspect().swing;
    const data=[];
    for(let i=0;i<36;i++){
      ball.x=640+i*.5;ball.y=168+16*i;
      __advanceTime(tickMs);cpuAI.sample();cpuAI.move(tickMs);
      data.push([sw.action,sw.decision?.x,sw.decision?.surprise,batter.x,batter.y]);
    }
    results.push(data);
  }
  assert.deepEqual(...results);
  for(const mode of ["versus","practice","pitchPractice"]){
    modeSelect.value=mode;startGame(mode);
    assert(!cpuAI.live());assert(!cpuAI.cpu("home"));assert(!cpuAI.cpu("away"));
  }
  for(let a=1;a<=5;a++)for(let b=1;b<=5;b++){
    modeSelect.value="watch";inningsSelect.value="1";firstBatSelect.value="away";cpuAI.configure({away:a,home:b});
    startGame("watch");const state=cpuAI.inspect();
    assert.notEqual(state.history.away,state.history.home);
    assert.equal(state.history.away.length+state.history.home.length,0);
    for(let i=0;!state.history.away.length;i++){assert(i<3000);__advanceTime(tickMs);update(tickMs)}
    assert.equal(state.history.home.length,0);
    assert.equal(state.levels.away.index,a-1);assert.equal(state.levels.home.index,b-1);
    for(let i=0;gamePhase!=="gameover";i++){assert(i<100000);__advanceTime(tickMs);update(tickMs)}
    assert(state.history.home.length>0);
  }
}
simulate("D+",modes);
console.log("single/watch parity and 25 pairs");
