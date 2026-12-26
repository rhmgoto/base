"use strict";
const {simulateWith,root}=require("./audit-harness");
const fs=require("node:fs"),path=require("node:path");
const source=["pp-records","game-records"].map(name=>fs.readFileSync(path.join(root,name+".js"),"utf8")).join("\n");

function teamwork(){
  const AI=BaseballStrategy;
  const base={first:true,second:false,third:false,b:{meet:4,power:5},balls:0,strikes:0,outs:1,lead:0,late:true,close:true};
  const clock={from:"first",target:"second",arm:6,run:10,firstRun:10,thirdRun:10,historySlow:.4,
    runTime:3.18,tagTime:3.47,windup:.94,baseChance:.19};
  const rates={};
  function many(name,s={},o={},l=4){
    const n=rates[name]={normal:0,delayed:0,steal:0,double:0};
    for(let i=0;i<2000;i++){
      const p=AI.runningCall({...base,...s},AI.levels[l],{speed:0},{...clock,...o},Math.random);
      assert(p.reason&&p.delay>=0);
      if(p.kind==="delayed")assert(p.delay>.19&&p.delay<clock.windup);
      n[p.kind]=(n[p.kind]||0)+1;
    }
    return n;
  }
  const fast=many("fast");
  assert(fast.delayed>0&&fast.delayed<fast.steal);
  assert.equal(many("slow",{},{run:4,runTime:4}).normal,2000);
  assert(fast.steal>many("arm",{},{arm:10,tagTime:3.13}).steal);
  assert(fast.steal>many("deficit",{lead:-3,close:false}).steal);
  assert.equal(many("twoOut",{outs:2}).normal,2000);
  assert.equal(many("threeBall",{balls:3}).normal,2000);
  const pairs=many("pairs",{second:true},{from:"second",target:"third"});
  assert(pairs.double>many("basic",{second:true},{from:"second",target:"third"},0).double);
  assert(many("home",{third:true}).double>0);
  const logs=[];
  function run(kind,option,ms,pace,other=10){
    gameClock.sampled=5000;firstBatSelect.value="away";inningsSelect.value="3";
    cpuAI.configure({away:5,home:5});startGame("watch");cpuAI.debug(true);
    const man=(i,run)=>makeBaseRunner({...selected[battingTeam].batters[i].player,run});
    bases.first=man(4,pace);
    if(kind==="pair")bases.second=man(5,other);
    if(kind==="home")bases.third=man(5,other);
    const catcher=selected[fieldingTeam()].batters.find(b=>b.role==="CA");
    catcher.player={...catcher.player,arm:5};
    const name=kind==="pair"||kind==="home"?"double":kind;
    const manual=option!=="auto";
    if(manual){gameMode="single";playerTeam=fieldingTeam();defenseControlMode[playerTeam]="manual"}
    pitcherReady=true;
    let tries=0;
    do{
      cpuAI.prepare();
      assert(++tries<1000,"no "+name+" "+JSON.stringify(cpuAI.order()));
    }while(cpuAI.order().kind!==name);
    const plan=cpuAI.order();
    assert(plan.candidates.some(c=>c.kind===name&&c.reason===plan.reason));
    const now=gameNow();pendingPitch={releaseTime:now+pitchWindupDuration,typeKey:"normal"};
    assert(planComputerSteal(now));
    assert(!updateComputerSteal(now+plan.delay*1000-2));
    assert(updateComputerSteal(now+plan.delay*1000+2));
    const t=stealState.startTime;
    const step=sec=>{gameClock.sampled=t+sec*1000;updateStealState(gameNow())};
    const primary=stealState.runner.id,partner=stealState.partner?.runner.id;
    if(kind==="pair"){
      assert(partner&&primary!==partner);
      step(.48);
      const lead=getHitAndRunLeadState();
      assert(lead.progress>0&&lead.partner.progress>0);
      assert.equal(lead.partner.startBase,"first");
    }
    pendingPitch=null;ball.inPitch=false;ball.crossedPlate=true;stealState.pitchResultPending=true;
    stealState.catcherCaughtAt=t+ms;step(ms/1000);
    if(manual&&option!=="hold")assert(handleStealDefenseThrow("second",gameNow(),{manual:true,timingRank:"good"}));
    if(kind==="home"&&option!=="hold"){
      const start=stealState.throw.startTime;
      step(start+.05);
      assert(!stealState.partner,"must wait to see throw towards second");
      step(start+.23);
      if(option==="stay")assert(!stealState.partner,"late runner should hold");
      else{
        assert(stealState.partner?.targetBase==="home",JSON.stringify(cpuAI.inspect().trace.slice(-1)));
        assert(stealState.cutAt>start+.23);
        if(option==="cut"){
          const pad={index:0,connected:true,axes:[0,1],buttons:Array.from({length:15},(_,i)=>({pressed:i===2,value:+(i===2)}))};
          gamepadState.previousButtons[playerTeam]=new Set();
          handleGamepadButtonPresses(pad,playerTeam);
          assert(stealState.returnCalled,"down + button 2 returns home");
          assert(gamepadState.previousButtons[playerTeam].has(2));
        }
        if(option==="late"){
          step(stealState.cutAt+.01);
          assert(requestStealReturn(gameNow()));
        }
      }
    }
    let relay;
    for(let j=Math.ceil((gameNow()-t)/tickMs)+1;j<600&&stealState.active;j++){
      step(j*tickMs/1000);
      relay=stealState.throw?.role??relay;
    }
    assert(!stealState.active);
    const g=gameRecords.snapshot(),plays=g.plays.filter(p=>p.kind==="steal");
    const stat=k=>g.players.reduce((sum,p)=>sum+p.run[k],0);
    assert.equal(plays.length,stat("steals")+stat("caught"));
    if(kind==="pair"||kind==="home"&&!["hold","stay"].includes(option)){
      assert.equal(plays.length,2);
      assert(plays.every(p=>p.orderType==="double"));
      assert.equal(new Set(plays.map(p=>p.runnerId)).size,2);
    }else assert.equal(plays.length,1);
    if(option==="hold"||option==="stay"){assert(bases.third);assert.equal(scores.away,0)}
    if(option==="cut"||option==="late"){
      assert.equal(relay,option==="cut"?"P":"2B");
      assert.equal(scores.away,0);assert.equal(plays[1].result,"caught");
    }
    if(option==="through"){assert.equal(scores.away,1);assert.equal(plays[1].result,"steal")}
    if(kind==="delayed")assert.equal(plays[0].orderType,"delayed");
    if(kind==="pair")assert.equal(bases.first,null);
    logs.push([kind,option,plan.delay.toFixed(3),...plays.map(p=>p.result)]);
    return plays[0].result;
  }
  assert.equal(run("steal","auto",1820,10),"steal");
  assert.equal(run("steal","auto",1170,7),"caught");
  run("pair","auto",1350,7,9);
  run("home","hold",1220,7);
  run("home","stay",1670,9,8);
  run("home","through",1210,7);
  run("home","cut",1210,7);
  run("home","late",1210,7);
  run("delayed","auto",1320,10);
  gameMode="versus";cpuAI.changeMode();assert(!planComputerSteal());assert(!cpuAI.order());
  return {rates,logs};
}
console.log("46–50, 58 • 18000 decisions",simulateWith(source,861,teamwork));
