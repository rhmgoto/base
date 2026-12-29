"use strict";
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {simulate,root} = require("./audit-harness");

const policy=fs.readFileSync(path.join(root,"cpu-strategy.js"),"utf8");
// Do not let the pure strategy grow a shortcut to the live engine.
assert.doesNotMatch(policy,/\b(keysDown|isKeyHeld|computerPitchPlan|currentPitchType|pendingPitch|gamepadState|document|ball|swingState|defenseState)\s*(?:\.|\[|\()/);
function patterns(){
  const ai=BaseballStrategy,d=ai.levels[4],style={power:0,contact:0,speed:0,defense:0};
  const s={b:{power:6,meet:6,run:7},p:{fastKmh:152,stuff:6,control:7,slowChange:7,leftBreak:5,rightBreak:6},
    next:{power:8},balls:0,strikes:0,pitcher:"P",batter:"B",outside:1,stamina:1};
  const fast={type:"fast",side:1,swing:true,zone:true,miss:false,solid:false,timing:0,bunt:false};
  const functions=[
    i=>({type:"fast"}),i=>({type:"slow"}),i=>({side:1,type:"slow"}),i=>({side:-1,type:"fast"}),
    i=>({type:i%3?"normal":"fast",balls:i%3}),
    i=>({type:i%3===2?"slow":"normal",strikes:i%3}),
    i=>({type:i%2?"slow":"fast"}),i=>({type:i<14?"fast":"slow"}),
    i=>({type:["fast","normal","slow","special","normal"][i%5]}),
    i=>({type:ai.types[Math.floor(Math.random()*4)]}),
    i=>({swing:true,balls:i%3}),i=>({zone:false,swing:true}),i=>({zone:false,swing:false}),
    i=>({timing:72,miss:true}),i=>({type:"slow",timing:-80,miss:true}),
    i=>({type:"slow",side:1,swing:true,miss:true}),i=>({side:-1,type:"fast",miss:true}),
    i=>({zone:false,swing:i<14})
  ];
  const rows=[];
  for(const [index,make] of functions.entries()){
    const history=Array.from({length:30},(_,i)=>({...fast,batter:i%3?"C":"B",balls:0,strikes:0,pitcher:"P",...make(i)}));
    const state={...s,strikes:index===5?2:0};
    const early=ai.scout(history.slice(0,1),state,true,true);
    assert.equal(early.strength,0);
    assert.equal(early.late,0);
    const on=ai.scout(history,state,true,true), off=ai.scout(history,state,true,false);
    const bat=ai.scout(history,state,false,true), basic=ai.scout(history,state,false,false);
    assert.equal(off.strength,0);assert.equal(basic.chase,0);
    const sample=learn=>{
      let x=723,f=0,slow=0,away=0,fastPitch=0,slowPitch=0,bait=0,center=0;
      const rand=()=>((x=(Math.imul(1664525,x)+1013904223)>>>0)/4294967296);
      for(let n=0;n<600;n++){
        const a=ai.approach(state,d,learn?on:off,style,rand);
        const z=ai.pitch(state,d,learn?bat:basic,style,rand);
        f+=a.target==="fast";slow+=a.target==="slow";away+=a.side>0;
        fastPitch+=z.type==="fast";slowPitch+=z.type==="slow";bait+=z.goal==="外へ誘う";center+=z.side===0;
      }
      return [f,slow,away,fastPitch,slowPitch,bait,center];
    };
    const a=sample(true),b=sample(false),diff=a.map((v,i)=>v-b[i]);
    rows.push([index+1,...diff]);
    if(index===0)assert(a[0]>b[0]+180);
    if(index===1||index===7)assert(a[1]>b[1]+140);
    if(index===2)assert(a[2]>b[2]+100);
    if(index===3)assert(a[2]<b[2]-100);
    if(index===4)assert(a[0]>b[0]);
    if(index===5)assert(a[1]>b[1]);
    if(index===6)assert(a[0]>a[1]);
    if(index===10)assert(a[6]<b[6]);
    if(index===11)assert(a[5]>b[5]+60);
    if(index===12||index===17)assert(a[5]<b[5]-30);
    if(index===13||index===16)assert(a[3]>b[3]);
    if(index===14||index===15)assert(a[4]>b[4]);
    const relief=ai.scout(history,{...state,pitcher:"new"},true,true);
    assert(relief.strength<on.strength);
    const plan=ai.approach(state,d,on,style,()=>.24);
    const ref=[{ms:170,x:640,y:300},{ms:230,x:641,y:370},{ms:290,x:642,y:440}];
    const read=ai.observe(plan,state,d,ref,{x:640,y:746,half:48});
    assert.ok(Number.isFinite(read.x));
    assert.ok(ai.observe({...plan,quick:true},state,d,ref,{x:640,y:746,half:48}).threshold>
      ai.observe({...plan,quick:false},state,d,ref,{x:640,y:746,half:48}).threshold,"a fast guess can be early");
  }
  return rows;
}
function system(){
  const frame=1000/60;
  cpuAI.configure({away:1,home:5});cpuAI.debug(true);
  modeSelect.value="watch";startGame("watch");
  assert.equal(cpuAI.inspect().levels.home.name,"最強");
  const raw=cpuAI.inspect();
  let steps=0;
  while((raw.history.away.length<3||gamePhase!=="playing")&&steps++<20000){__advanceTime(frame);update(frame)}
  assert(steps<20000);assert(raw.history.away.length>=3);
  startGame("watch");assert.equal(cpuAI.inspect().history.away.length,0);
  for(let i=0;i<50;i++){cpuAI.prepare();cpuAI.finish("strike",0,null)}
  const capped=cpuAI.inspect();
  assert.equal(capped.history.away.length,40);assert.equal(capped.trace.length,80);
  cpuAI.debug(false);
  // The same pre-pitch situation and visible samples with different hidden plans.
  function read(type,destination){
    let rng=716;
    Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
    modeSelect.value="single";firstBatSelect.value="home";startGame("single");
    currentPitchType=type;pendingPitch={targetX:destination};
    computerPitchPlan={type,targetX:destination};cpuAI.prepare();
    const sw=cpuAI.inspect().swing;
    const out=[sw.a];
    for(let i=0;i<21;i++){
      // Both runs must use identical timestamps, including sub-millisecond precision.
      gameClock.sampled=10000+(i+1)*frame;ball.x=640+i*.8;ball.y=168+i*12;
      ball.vx=destination;ball.vy=destination;ball.plateTime=destination;
      cpuAI.sample();out.push(sw.decision);
    }
    gameClock.sampled=null;
    return out;
  }
  const a=read("fast",95),b=read("slow",1117);
  assert.deepEqual(a,b);assert(a.at(-1)?.ms>0);
  firstBatSelect.value="away";modeSelect.value="versus";startGame("versus");cpuAI.prepare();
  assert.equal(cpuAI.inspect().swing,null);
  assert.equal(cpuAI.inspect().alignment,null);
  const p=activePitcher;
  p.currentStamina=0;
  assert(!maybeAutoChangeCpuPitcher());assert.equal(p,activePitcher);
  modeSelect.value="watch";startGame("watch");
  const old=activePitcher;old.currentStamina=0;
  assert(maybeAutoChangeCpuPitcher());assert.notEqual(old.id,activePitcher.id);
  assert(!canUsePitcher(fieldingTeam(),old.id));
  selected.home.usedPitcherIds=selected.home.pitchers.map(p=>p.id);activePitcher.currentStamina=0;
  assert(!maybeAutoChangeCpuPitcher());
  for(const action of ["PH","PR","DEF"]){
    startGame("watch");inning=maxInnings;
    const team=action==="DEF"?"home":"away";
    scores.away=0;scores.home=1;
    const club=selected[team],original=club.batters[0];
    const sub={...original.player,name:"控え",id:"test-"+action,meet:action==="PH"?9:4,power:action==="PH"?9:4,
      run:action==="PR"?10:3,arm:10,infieldDefense:10,outfieldDefense:10};
    club.bench=[{player:sub}];
    if(action==="PR"){
      const slow=club.batters[1];slow.player={...slow.player,run:2};
      bases.second=makeBaseRunner(slow.player);
    }
    if(action==="PH"){original.player={...original.player,meet:2,power:2};setMatchup()}
    if(action==="DEF"){
      const starter=club.batters.find(e=>e.role==="SS");
      starter.player={...starter.player,infieldDefense:1,arm:1};
    }
    cpuAI.manage();cpuAI.manage();
    assert.equal(club.batters.filter(e=>e.player.id===sub.id).length,1,action);
    if(action==="PR")assert.equal(bases.second.id,sub.id);
    if(action==="PH")assert.equal(activeBatter.id,sub.id);
    assert.equal(getAvailableBenchEntries(team).length,0);
    assert.equal(club.batters.length,7);
    assert(getDefensiveLineup(team).every(f=>Number.isFinite(f.x+f.y)));
  }
  const d=BaseballStrategy.levels[4];
  const picks=[{margin:.5,targetBase:"first"},{margin:.08,targetBase:"home"}];
  for(const outs of [0,1,2]){
    const s={late:true,close:true,first:true,second:true,third:true,outs};
    const choice=BaseballStrategy.chooseThrow(picks,s,d,()=>.5);
    assert.equal(choice.base,outs<2?"home":"first");
    assert.equal(BaseballStrategy.chooseThrow([{margin:.8,targetBase:"first"},{margin:-1,targetBase:"home"}],s,d,()=>.5).base,"first");
  }
  // One run is worth playing for in the bottom of the last inning.
  const strategy=BaseballStrategy;
  const state={late:true,bottom:true,lead:0,close:true,outs:0,balls:0,strikes:0,first:true,third:false,
    b:{power:5,meet:7,run:8},next:{power:8},p:{fastKmh:155,control:8,stuff:8,slowChange:6},stamina:.1,outside:1};
  const style={speed:1,contact:0,power:0,defense:0};
  const h=strategy.scout([],state,true);
  const plan=changes=>strategy.approach({...state,...changes},d,h,style,()=>0);
  assert.equal(plan({}).swing,"bunt");
  assert.equal(plan({third:true}).swing,"strong");
  assert.equal(plan({outs:2,balls:3,strikes:2,third:true}).swing,"weak");
  assert.notEqual(plan({lead:-5,close:false}).swing,"bunt");
  assert.equal(strategy.pitch({...state,balls:3,strikes:2},d,h,style,()=>.9).weight.special,0);
  assert(strategy.steal(state,d,style,10,4,"second",false,.25).chance>
    strategy.steal({...state,lead:-5,close:false},d,style,7,9,"second",false,.25).chance);
  assert.equal(strategy.stretch(state,d,style,"home",1.8,1.2,.3,()=>.5).advance,false);
  assert.equal(strategy.stretch(state,d,style,"home",1.8,2.9,.3,()=>.5).advance,true);
  firstBatSelect.value="home";modeSelect.value="single";startGame("single");
  setPitcherReady();
  assert.ok(cpuAI.inspect().swing);
  const prepared=cpuAI.inspect().swing.a;
  startPitch("slow");
  assert.equal(cpuAI.inspect().swing.a,prepared);
  switchLiveMode("versus");
  assert.equal(cpuAI.inspect().swing,null);
  assert.equal(cpuAI.inspect().alignment,null);
  switchLiveMode("single");assert(cpuAI.live());assert.ok(cpuAI.inspect().swing);
  return "history, secrecy, changes, bases loaded, late tactics, mode switch";
}
const result=simulate(1717,patterns);
console.log("Learning deltas",JSON.stringify(result));
console.log("CPU checks passed",simulate(6644,system));

simulate(7051,function watchLevels(){
  byId("cpuLevel").value="2";
  for(const first of teamIds)for(let a=1;a<=5;a++)for(let b=1;b<=5;b++){
    firstBatSelect.value=first;
    byId("awayCpuLevel").value=String(a);
    byId("homeCpuLevel").value=String(b);
    startGame("watch");
    const {away,home}=cpuAI.inspect().levels;
    assert.equal(away,BaseballStrategy.levels[a-1]);
    assert.equal(home,BaseballStrategy.levels[b-1]);
    assert.equal(cpuAI.runnerDelay(),(first==="away"?away:home).runMs/1000);
    assert.equal(cpuAI.throwDelay(),(first==="away"?home:away).fieldMs/1000);
  }
  switchLiveMode("single");
  assert.equal(cpuAI.inspect().levels.home,BaseballStrategy.levels[1]);
  cpuAI.configure({away:3,home:1});
  startGame("watch");
  assert.equal(cpuAI.inspect().levels.away,BaseballStrategy.levels[2]);
  assert.equal(cpuAI.inspect().levels.home,BaseballStrategy.levels[0]);
});
console.log("Watch mode: 25 CPU level pairs with both batting orders, mode switch and overrides passed");
