"use strict";
// Sample the first pitch only. The CPU rolls its own order, pitch and swing.
// No synthetic play result, trajectory, runner decision or throw is supplied.
const fs=require("node:fs");
const path=require("node:path");
const {simulateWith,root}=require("./audit-harness");
const extension=["pp-records","game-records"].map(name=>
  fs.readFileSync(path.join(root,name+".js"),"utf8")).join("\n");

function combinations(n){
  const summary={},examples={};
  const add=(label,i)=>{summary[label]=(summary[label]??0)+1;examples[label]??=i};
  modeSelect.value="watch";inningsSelect.value="1";firstBatSelect.value="away";
  cpuAI.debug(true);
  for(let i=0;i<n;i++){
    const hit=i%2===0,base=hit?"first":"third";
    cpuAI.configure({away:i%5+1,home:5});
    startGame("watch");
    count.outs=i%3?1:0;
    const t=selected.away;
    t.bench=[];
    const batter=t.batters[battingOrderIndex.away];
    batter.player={...batter.player,power:3,meet:6,run:8};
    setMatchup();
    const runner=bases[base]={...makeBaseRunner(t.batters[(battingOrderIndex.away+6)%7].player),
      run:hit?8+i%3:10};
    if(!hit)getTeamActivePitcher(fieldingTeam()).fielding=4;
    let ticks=0,launched=false;
    const step=()=>{
      assert.ok(++ticks<3800,"stalled at "+i);
      __advanceTime(tickMs);update(tickMs);
      if(stealState.active)launched=true;
    };
    while(!cpuAI.batPlan())step();
    const plan=cpuAI.batPlan().order;
    if(!["hitRun","squeeze","safetySqueeze"].includes(plan))continue;
    const safety=plan==="safetySqueeze";
    assert.equal(plan==="hitRun",hit);
    assert.equal(cpuAI.order().kind,plan);
    const history=cpuAI.inspect().history.away;
    while(!history.length)step();
    while((defenseState.active||stealState.active)&&gamePhase!=="gameover")step();
    const g=gameRecords.snapshot(),p=g.pitches[0],play=g.plays[0],rec=history[0];
    const player=id=>g.players.find(r=>r.team==="away"&&r.id===id);
    const run=player(runner.id).run,bat=player(batter.player.id).bat;
    assert.equal(g.pitches.length,1);
    assert.equal(p.tactic.order,plan);
    assert.equal(rec.order,plan);
    assert.equal(launched,!safety);
    assert.equal(p.tactic.launched,launched);
    assert.equal(p.miss,rec.miss);
    assert.equal(p.swing,rec.swing);
    assert.equal(p.tactic.action==="take",!p.swing);
    if(hit)assert.ok(["half","ground"].includes(p.tactic.method));
    else if(p.swing)assert.equal(p.tactic.action,"bunt");
    if(plan==="squeeze")assert.ok(p.swing);
    add(plan,i);
    if(p.foul){
      assert.equal(bases[base]?.id,runner.id);
      assert.equal(run.steals+run.caught+run.runs+bat.plateAppearances,0);
      add(plan+".foulReturn",i);
      continue;
    }
    if(p.miss || !p.swing && p.result!=="死球"){
      if(safety){
        assert.equal(bases.third?.id,runner.id);
        assert.equal(run.caught+run.steals+run.runs,0);
        add("55.hold",i);
      }else{
        // 52/54. The pitch is live. The runner can be caught or beat the throw.
        assert.equal(play.kind,"steal");
        assert.equal(play.orderType,plan);
        assert.equal(play.runnerId,runner.id);
        assert.equal(bat.plateAppearances,0);
        assert.equal(run.steals+run.caught,1);
        assert.equal(run.caught,Number(play.result==="caught"));
        if(p.miss){
          add(hit?"52.miss":"54.miss",i);
          if(run.caught)add(hit?"52.caught":"54.caught",i);
        }
      }
      continue;
    }
    if(p.result==="死球")continue;
    assert.equal(play?.kind,"pa");
    assert.equal(play.before.bases[base],runner.id);
    assert.equal(play.id,p.playId);
    assert.equal(run.steals+run.caught,0);
    assert.equal(bat.plateAppearances,1);
    assert.equal(play.runs,g.scores.away);
    assert.ok(play.tags.includes(hit?"エンドラン":safety?"セーフティースクイズ":"スクイズ"));
    if(hit){
      if(p.hit && (run.runs || [play.after.bases.second,play.after.bases.third].includes(runner.id))){
        assert.equal(bat.hits,1);
        add("51.hitAndAdvance",i);
      }
      continue;
    }
    assert.ok(play.bunt);
    assert.equal(bat.sacrificeBunts,Number(play.result==="sacrificeBunt"));
    assert.equal(bat.hits,Number(p.hit));
    if(safety){
      const reads=cpuAI.inspect().trace.filter(e=>e.event==="進塁判断"&&e.base==="home"&&e.order===plan);
      if(reads.some(e=>e.advance))add("55.startedAfterContact",i);
      if(play.after.bases.third===runner.id)add("55.stayed",i);
      if(run.runs){
        assert.equal(play.scorers[0].id,runner.id);
        assert.equal(play.runs,1);
        add("55.scored",i);
        const wait=reads.findIndex(e=>e.action==="様子見");
        if(wait>=0 && reads.slice(wait+1).some(e=>e.advance&&e.via==="first")){
          add("55.readFirstThrow",i);
        }
      }
    }else if(run.runs){
      assert.equal(play.runs,1);
      assert.equal(play.scorers[0].id,runner.id);
      if(bat.sacrificeBunts){
        assert.equal(bat.rbi,1);
        assert.equal(bat.atBats,0);
        add("53.sacrifice",i);
      }
    }else{
      assert.equal(play.runs,0);
      assert.equal(bat.sacrificeBunts,0);
      add("54.failed",i);
    }
  }
  for(const key of ["51.hitAndAdvance","52.miss","52.caught","53.sacrifice","54.failed","54.caught",
    "55.hold","55.stayed","55.readFirstThrow","55.scored","hitRun.foulReturn","squeeze.foulReturn"]){
    assert.ok(summary[key],key+" missing "+JSON.stringify(summary));
  }
  return {summary,examples};
}

// With the current rosters the first missed squeeze with the runner out
// occurs at index 2769. Keep the original seed, prefix and assertions.
const result=simulateWith(extension+require("./recorded-dodgers"),82551,combinations,3200);
console.log("Offensive combinations 51–55",JSON.stringify(result));
