"use strict";
// Paired before/after exhibitions. Set AUDIT_ROOT to an untouched engine copy to run the baseline.
const fs=require("node:fs"),path=require("node:path");
const {isMainThread,Worker,workerData,parentPort}=require("node:worker_threads");
const {root,simulateWith}=require("./audit-harness");
function simulateGames(cfg){
  const totals={},examples={};
  let index,levels;
  function inc(k,v=1){totals[k]=(totals[k]||0)+v}
  function example(k){examples[k]??=index}
  let fault;
  const release=releasePendingPitch;
  releasePendingPitch=function(...args){
    const pending=pendingPitch,result=release(...args);
    if(pending&&!pendingPitch)fault=pending.staminaMistake?"stamina":pending.controlMissType;
    return result;
  };
  const finish=finishPitch;
  finishPitch=function(label,kind,...args){
    const action=cpuAI.inspect().swing, a=action?.a;
    const contact=["out","hit","foul"].includes(kind);
    const swung=contact||swingState.didSwingThisPitch;
    const method=a?.method||({strong:"full",weak:"half",grounder:"ground",bunt:"sacrifice"}[swingState.type]||swingState.type);
    const order=cpuAI.order?.()?.kind??"normal";
    inc("control."+(fault||"unknown"));
    if(!a?.method&&a?.fly&&swung&&swingState.type==="strong")inc("oldFly");
    inc("types."+currentPitchType);inc("counts."+count.balls+"-"+count.strikes+"."+currentPitchType);
    if(swung){
      inc("swings");inc("swings."+method);example(method);
      if(!contact)inc("miss");
      if(getCurrentSwingType()==="bunt")inc("bunt."+method);
      inc("motion."+getCurrentSwingType());
    }
    if(method&&a?.swing==="bunt")inc("showBunt");
    if(stealState.active){example("steal");inc("launches");inc("starts."+order)}
    if(order!=="normal"){inc("orders."+order);example(order);if(contact)inc("contacts."+order)}
    if(order==="squeeze"||order==="safetySqueeze")example("squeeze");
    const l=levels[battingTeam];
    if(swung)inc("l"+l+"."+method);
    return finish(label,kind,...args);
  };
  let rng;
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  const names=["tigers","dodgers","dendos","allstar","samurai"];
  for(index=cfg.index;index<cfg.games;index+=cfg.workers){
    const i=index;
    rng=cfg.seed+i;
    levels={away:1+i%5,home:1+Math.floor(i/5)%5};
    modeSelect.value="watch";inningsSelect.value=String(cfg.innings);firstBatSelect.value=i%2?"home":"away";
    awayPresetSelect.value=names[(i+Math.floor(i/5))%5];homePresetSelect.value=names[(i+Math.floor(i/3))%5];
    applyTeamPresetMenuSelection("away",awayPresetSelect.value);applyTeamPresetMenuSelection("home",homePresetSelect.value);
    cpuAI.configure(levels);startGame("watch");
    let ticks=0;
    while(gamePhase!=="gameover"){
      if(++ticks>300000)throw Error("stalled at "+i+"/"+gamePhase+" "+inning+half);
      __advanceTime(tickMs);update(tickMs);
    }
    inc("games");inc("seconds",ticks*tickMs/1000);
    const g=gameRecords.snapshot();
    for(const play of g.plays)if(play.intentional){inc("intentional");example("intentional")}
    inc(g.winner===g.firstBatTeam?"firstWon":"lastWon");
    inc("extraInnings",+(inning>cfg.innings));
    inc("wins."+levels[g.winner]);inc("runs",scores.away+scores.home);
    for(const p of g.players){
      const b=p.bat;
      for(const k of ["hits","atBats","plateAppearances","doubles","triples","homeRuns","strikeouts","walks","groundedIntoDoublePlays","sacrificeBunts","sacrificeFlies"])inc(k,b[k]);
      for(const k of ["steals","caught","outs","extra","tagUps","firstToThird","secondToHome"])if(p.run[k]){
        inc(k,p.run[k]);example(k);
      }
    }
    for(const q of g.pitches){
      inc("pitches");if(q.strike)inc("strike");
      inc("ball."+q.type);if(q.strike)inc("strike."+q.type);
      if(q.miss)inc("miss."+q.type);
      const x=q.x;
      inc("zone."+(x==null?"unknown":x<0?"leftOut":x<.33?"left":x<.67?"middle":x<=1?"right":"rightOut"));
      if(q.plan?.controlError!=null){inc("measured");if(Math.abs(q.plan.controlError)>24)inc("offTarget")}
      if(q.miss&&q.tactic?.order==="hitRun")example("hitRunMiss");
    }
    for(const p of g.plays.filter(x=>x.kind==="pa")){
      const q=g.pitches[p.pitchIds.at(-1)-1];
      if(q?.tactic?.method&&!p.intentional){
        const t=q.tactic,m=t.action==="take"?"take":t.method;inc("pa."+m);
        if(q.atBat)inc("ab."+m);if(q.hit)inc("hits."+m);
        if(t.action==="bunt")inc("buntResult."+m+"."+p.result);
      }
      if(q?.tactic?.method==="sacrifice"&&p.result==="sacrificeBunt")example("sacrificeSuccess");
      if(q?.tactic?.order&&q.tactic.order!=="normal"){
        inc("end."+q.tactic.order);
        if(p.runs)inc("runsOn."+q.tactic.order);
        if(p.result==="sacrificeBunt")inc("sacOn."+q.tactic.order);
      }
    }
    for(const p of g.plays){
      if(p.kind==="steal"&&p.orderType){inc("attempts."+p.orderType);example("actual."+p.orderType)}
      for(const tag of p.tags||[])if(["重盗","エンドラン","バスター","バント安打","犠打失敗","進塁打","タッチアップ","本塁アウト"].includes(tag))inc("tag."+tag);
    }
    assert.equal(g.scores.away+g.scores.home,g.players.reduce((n,p)=>n+p.bat.runs,0),"run total "+i);
    assert.equal(g.pitches.length,g.players.reduce((n,p)=>n+(p.pitch?.pitchCount||0),0),"pitch count "+i);
    for(const p of g.players)assert(Math.abs(p.pp.history.reduce((n,a)=>n+a.delta,0)-p.pp.total)<.0001,"PP "+i);
  }
  return {totals,examples};
}
if(!isMainThread){
  const js=["pp-records","game-records"].map(n=>fs.readFileSync(path.join(root,n+".js"),"utf8")).join("\n");
  parentPort.postMessage(simulateWith(js,42,simulateGames,workerData));
}else{
  const [games=1000,workers=5,seed=820000,innings=3]=process.argv.slice(2).map(Number);
  if(![games,workers,seed,innings].every(Number.isInteger)||games<1||workers<1||workers>8)throw Error("invalid settings");
  const cfg={games,workers,seed,innings},totals={},examples={};
  Promise.all(Array.from({length:workers},(_,index)=>new Promise((resolve,reject)=>{
    const w=new Worker(__filename,{workerData:{...cfg,index}});
    w.on("message",resolve);w.on("error",reject);
  }))).then(parts=>{
    for(const p of parts){
      for(const [k,v] of Object.entries(p.totals))totals[k]=(totals[k]||0)+v;
      for(const [k,v] of Object.entries(p.examples))examples[k]=Math.min(examples[k]??Infinity,v);
    }
    console.log(JSON.stringify({cfg,totals,examples},null,2));
  }).catch(e=>{console.error(e);process.exitCode=1});
}
