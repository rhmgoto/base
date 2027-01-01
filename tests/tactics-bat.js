"use strict";
// The first pass holds strategy inputs constant; the second drives the actual
// watch-mode windup, stance, pitch, contact and official scorer at 60 Hz.
const fs=require("node:fs"),path=require("node:path");
const {simulate,simulateWith,root}=require("./audit-harness");

function decisions(n) {
  const ai=BaseballStrategy,d=ai.levels[4],style={power:0,contact:0,speed:0,defense:0};
  const weak={meet:3,power:2,run:7},strong={meet:9,power:10,run:5};
  const base={balls:0,strikes:0,outs:0,inning:3,length:3,bottom:true,late:true,close:true,lead:0,
    first:false,second:false,third:false,b:{meet:7,power:6,run:6},next:strong,
    p:{fastKmh:154},outside:1,runners:{first:8,second:8,third:9},
    defense:{left:.82,right:.32,gap:.82,alert:.1,arm:5,depth:4}};
  const log={};
  function series(key,changes,level=d,course=0){
    const s={...base,...changes},h=ai.scout([],s,true),r=log[key]={};
    const inc=k=>r[k]=(r[k]||0)+1;
    for(let i=0;i<n;i++){
      const a=ai.approach(s,level,h,style,Math.random);
      assert.ok(Object.values(a.methods).every(x=>Number.isFinite(x)&&x>=0));
      assert.ok(a.methods[a.method]>0 && a.choiceReason);
      inc(a.method);
      if(a.swing==="bunt")inc(a.buntSide>0?"firstBase":"thirdBase");
      const samples=[0,1,2,3].map(j=>({ms:425+j*25,x:640+course,y:631+j*25}));
      const read=ai.observe(a,s,level,samples,{x:640,y:746,half:48});
      assert.notEqual(read.action,"wait");
      inc("action_"+read.action);
      if(a.push)assert.ok(read.steer*s.outside>=0);
      if(a.order==="hitRun")assert.ok(["half","ground"].includes(a.method));
      if(a.swing==="bunt"){
        assert.ok(a.buntAim.magnitude<=1);
        assert.equal(ai.readBunt(a,s,level,0).change,false);
        if(ai.readBunt(a,s,level,64).change)inc("change");
      }
    }
    return r;
  }
  const send={first:true,b:weak};
  const one=series("01",send),two=series("02",{first:true,b:strong});
  assert.ok(one.sacrifice>n*.65 && !two.sacrifice && two.full>n*.35);
  assert.ok(one.thirdBase>one.firstBase);
  const right=series("03",{second:true}),force=series("03dp",{first:true,second:true});
  assert.ok(right.ground>n*.22 && right.ground>force.ground*3);
  series("03leftHand",{second:true,outside:-1});
  const fly=series("04",{outs:1,third:true}),twoOut=series("05",{outs:2,third:true});
  assert.ok(fly.fly>n*.4 && !twoOut.fly && twoOut.half>n*.4);
  const protect=series("06",{first:true,b:weak,strikes:2});
  assert.ok(!protect.sacrifice && protect.half>n*.58);
  const take=series("07",{balls:3},d,32),fresh=series("07first",{},d,32);
  assert.ok(take.action_take>fresh.action_take+n*.32);
  const fast={b:{power:2,meet:5,run:10}};
  const safety=series("08",fast);
  assert.ok(safety.safety>n*.05 && safety.safety<n*.32);
  assert.ok(series("08close",{...fast,defense:{...base.defense,safetyMargin:-.38}}).safety<safety.safety*.35);
  assert.ok(!series("08used",{...fast,safetyUsed:true}).safety);
  assert.ok(!series("08alert",{...fast,defense:{...base.defense,alert:.81}}).safety);
  const retry=series("09",{...send,failedBunt:true,strikes:1});
  assert.ok(retry.sacrifice<one.sacrifice*.54 && retry.sacrifice>0);
  assert.ok(one.change>n*.12 && one.change<one.sacrifice*.67);
  const easy=series("10easy",send,ai.levels[0]);
  assert.ok(!easy.change && easy.normal>one.normal);
  assert.ok(series("withdraw",send,d,108).action_take>n*.92);
  const call=(kind,args={})=>series(kind,{...send,...args,order:{kind}},d,84);
  assert.equal(call("squeeze").action_bunt,n);
  assert.equal(call("safetySqueeze").action_take,n);
  assert.ok(!call("hitRun").sacrifice);
  for(const kind of ["steal","double","home","delayed"])assert.ok(!call(kind).sacrifice);
  assert.ok(!series("multi",{...send,lead:-3,close:false}).sacrifice);
  assert.ok(series("01slow",{...send,runners:{first:4}}).sacrifice<one.sacrifice*.35);
  return log;
}

function live(n){
  modeSelect.value="watch";inningsSelect.value="1";
  cpuAI.configure({away:5,home:5});cpuAI.debug(true);
  const totals={};
  const inc=k=>totals[k]=(totals[k]||0)+1;
  // A late buster swing and a foul can finish in the same update.
  // Inspect the actual start before the pitch result resets the bat.
  const start=startSwing;
  let changed,acted;
  startSwing=(...args)=>{
    const result=start(...args);
    if(changed){
      assert.ok(isPitching && ball.inPitch && swingState.didSwingThisPitch);
      assert.equal(swingState.type,"strong");
      acted=true;
    }
    return result;
  };
  for(let i=0;i<n*2;i++){
    changed=acted=false;
    const sacrifice=i<n;
    startGame("watch");inning=maxInnings;half="bottom";battingTeam="home";
    const team=selected.home,num=battingOrderIndex.home;
    team.bench=[];
    team.batters[num].player={...team.batters[num].player,meet:sacrifice?3:4,power:2,run:sacrifice?9:10};
    const next=team.batters[(num+1)%7];
    next.player={...next.player,meet:9,power:10};
    setMatchup();
    if(sacrifice)bases.first={...makeBaseRunner(team.batters[(num+2)%7].player),run:8};
    else getTeamActivePitcher(fieldingTeam()).fielding=1; // Include beatable throws after the defensive speed increase.
    const history=cpuAI.inspect().history.home;
    let ticks=0,shown=false,prior=null;
    while(gamePhase==="playing"&&!history.length&&++ticks<1000){
      __advanceTime(1000/60);update(1000/60);
      const plan=cpuAI.batPlan();
      if(plan&&plan!==prior){
        if(prior){
          // 10/57. Reconsider only once, before release. A subsequent swing
          // must come from the ordinary unoccupied bat and a visible pitch.
          assert.equal(prior.method,"sacrifice");
          assert.equal(plan.method,"buster");
          assert.ok(shown && !ball.inPitch && !swingState.didSwingThisPitch && !isBuntStanceActive());
          assert.ok(cpuAI.inspect().alignment.charge>12);
          changed=true;
        }
        prior=plan;
      }
      if(isBuntStanceActive()){
        if(!shown)assert.ok(!ball.inPitch);
        assert.ok(!changed);
        shown=true;
      }
    }
    assert.ok(history.length);
    const first=history[0];
    if(!shown)continue;
    inc("shown");
    const trace=cpuAI.inspect().trace;
    assert.ok(trace.some(t=>t.event==="バント警戒"));
    if(changed){
      const read=trace.find(t=>t.event==="バント再判断");
      assert.ok(read.change && read.elapsed<pitchWindupDuration && read.advance>12);
      inc("changed");
      if(first.swing){
        assert.ok(acted && first.method==="buster" && !first.bunt);
        inc("buster");
      }
    }else if(!first.swing){
      assert.equal(first.method,"take");
      inc("withdraw");
    }else{
      assert.equal(first.method,sacrifice?"sacrifice":"safety");
      assert.ok(first.bunt);
      inc(first.method);
      inc(first.kind);
      // Let the throw and race at first finish. The provisional contact
      // classification is not the official plate-appearance result.
      while(gamePhase!=="gameover" && defenseState.active && ++ticks<1800){
        __advanceTime(1000/60);update(1000/60);
      }
      assert.ok(ticks<1800);
      if(first.result){
        inc(first.method+"."+first.result);
        if(!sacrifice)assert.notEqual(first.result,"sacrificeBunt");
      }
    }
  }
  for(const key of ["shown","sacrifice","safety","changed","buster","withdraw","foul",
    "safety.single","safety.out","sacrifice.sacrificeBunt","sacrifice.out"])
    assert.ok(totals[key]>0,key);
  return totals;
}

// Unlike a runner forced off first, a lone runner on second must decide
// whether it is safe to advance. Exercise the lead and the official scorer.
function advanceBunt(n){
  modeSelect.value="watch";inningsSelect.value="1";firstBatSelect.value="away";
  cpuAI.debug(true);
  const totals={ground:0,advance:0,afterThrow:0,retreat:0,popup:0};
  for(let k=0;k<n;k++){
    cpuAI.configure({away:k%5+1,home:5});
    startGame("watch");
    const t=selected.away,i=battingOrderIndex.away;
    t.bench=[];
    t.batters[i].player={...t.batters[i].player,meet:3,power:2,run:5};
    const next=t.batters[(i+1)%7];
    next.player={...next.player,meet:9,power:10};
    setMatchup();
    const runner=bases.second={...makeBaseRunner(t.batters[(i+5)%7].player),run:k%2?3:8};
    let ticks=0;
    const step=()=>{assert.ok(++ticks<3000);__advanceTime(tickMs);update(tickMs)};
    while(!cpuAI.batPlan())step();
    if(cpuAI.batPlan().order!=="normal"||cpuAI.batPlan().method!=="sacrifice")continue;
    const history=cpuAI.inspect().history.away;
    while(!history.length)step();
    if(!history[0].bunt||history[0].kind==="foul"||!defenseState.active)continue;
    const ground=defenseState.battedBall.isGrounder;
    while(defenseState.active&&gamePhase!=="gameover")step();
    const g=gameRecords.snapshot(),play=g.plays[0];
    if(play?.kind!=="pa")continue;
    const reads=cpuAI.inspect().trace.filter(e=>e.event==="進塁判断"&&e.id===runner.id);
    const lead=reads.findIndex(e=>e.reason==="送りバントのゴロを確認");
    if(!ground){
      assert.equal(lead,-1);
      totals.popup++;
      continue;
    }
    totals.ground++;
    if(lead===-1)continue;
    if(reads.slice(lead+1).some(e=>e.action==="帰塁"))totals.retreat++;
    if(play.after.bases.third===runner.id && play.result==="sacrificeBunt"){
      assert.equal(play.before.bases.second,runner.id);
      assert.equal(play.after.bases.second,null);
      assert.equal(play.after.outs,1);
      const bat=g.players.find(p=>p.team==="away"&&p.id===play.batterId).bat;
      assert.equal(bat.sacrificeBunts,1);
      assert.equal(bat.atBats,0);
      totals.advance++;
      if(reads.slice(lead+1).some(e=>e.via==="first"&&e.advance))totals.afterThrow++;
    }
  }
  assert.ok(totals.advance>0&&totals.afterThrow>0&&totals.retreat>0&&totals.popup>0,JSON.stringify(totals));
  return totals;
}
function human(){
  modeSelect.value="single";firstBatSelect.value="away";
  cpuAI.configure({away:5,home:5});
  startGame("single");
  assert.ok(isPlayerBatting());
  bases.first=makeBaseRunner(selected.away.batters[3].player);
  let ticks=0;
  while(!isPitching&&++ticks<1000){
    __advanceTime(1000/60);update(1000/60);
    assert.ok(!cpuAI.batPlan()&&!isBuntStanceActive());
  }
  assert.ok(isPitching);
  startBuntStance(gameNow());
  assert.ok(isBuntStanceActive());
  for(let i=0;i<27;i++){
    __advanceTime(1000/60);
    cpuAI.buntWatch(gameNow());
    if(i<6)assert.equal(cpuAI.inspect().alignment.charge??0,0);
  }
  assert.ok(cpuAI.inspect().alignment.charge>0);
  cancelBuntStance();
  assert.ok(!cpuAI.batPlan()&&!isBuntStanceActive());
  for(let i=0;i<18;i++){__advanceTime(1000/60);cpuAI.buntWatch(gameNow())}
  assert.ok(!isBuntStanceActive()&&!swingState.didSwingThisPitch);
}

const choices=simulate(83115,decisions,1600);
const games=simulate(8125,live,160);
const records=["pp-records","game-records"].map(name=>fs.readFileSync(path.join(root,name+".js"),"utf8")).join("\n");
const advances=simulateWith(records,331071,advanceBunt,220);
simulate(451,human);
console.log("Batting scenarios 01–10 and 57",JSON.stringify(choices));
console.log("Watch mode, 320 first pitches",JSON.stringify(games));
console.log("Sacrifice with a lone runner on second, 220 setups",JSON.stringify(advances));
