"use strict";
// Run in the same closed headless harness as tests/stadium.js, with no
// browser storage or export callbacks. No matches here enter a career.
const {simulateWith, root} = require("./audit-harness");
const fs=require("node:fs"),path=require("node:path");
const source=["pp-records","game-records"].map(name=>fs.readFileSync(path.join(root,name+".js"),"utf8")).join("\n");

function ledgerCases(){
  const begin=()=>{
    firstBatSelect.value="away";
    inningsSelect.value="3";
    startGame("versus");
    assert.equal(battingTeam,"away");
  };
  const snapshot=()=>GameRecords.snapshot();
  const find=(d,team,id)=>d.players.find(p=>p.team===team&&p.id===id);
  function next(){resetCountOnly();advanceBattingOrder();setMatchup();}
  function pitch(kind="strike",label="見逃しストライク",x=field.plateX,y=field.plateY){
    resetBall(); resetSwing();GameRecords.prepare();
    recordPitchThrown(activePitcher);
    currentPitchType="normal"; currentPitchSpeedKmh=148;
    ball.x=x;ball.y=y;
    finishPitch(label,kind);
  }
  function hit(type){
    resetBall();resetSwing();
    GameRecords.prepare();
    recordPitchThrown(activePitcher);
    currentPitchSpeedKmh=155;currentPitchType="fast";
    const hit={x:field.plateX+10,y:field.plateY-22};
    GameRecords.contact({timeDiff:3.2,sweetSpotScore:.91},hit);
    GameRecords.pitch("hit","打球");
    defenseState=createDefenseState();
    defenseState.battedBall={direction:{x:.8,y:-.7},exitSpeedKmh:156,launchAngleDegrees:31};
    recordPitcherHitAllowed(fieldingTeam(),activePitcher,1);
    if(type==="homer")recordCurrentPitcherStat("homeRunsAllowed",1);
    const runs=advanceRunners(type,activeBatter,{groundRuleDouble:type==="double"});
    recordBatterPlateAppearance(type,{runs});
    next();
  }
  function steal(out,from,to){
    stealState={...createStealState(),active:true,runner:bases[from],startBase:from,targetBase:to};
    resolveSteal(out,true);
  }
  function reserve(team,id,name,cost=3){
    const p={...selected[team].batters[0].player,id,name,cost};
    selected[team].bench.push({role:"bench1",player:p});
    return p;
  }
  begin();
  const first=snapshot(), lead=activeBatter.id;
  assert(first.start.wp.away>0&&Math.abs(first.start.wp.away+first.start.wp.home-1)<1e-10);
  assert.equal(first.players.length,16);assert.equal(first.final,false);
  for(let i=0;i<15;i++)hit("homer");
  let data=snapshot();
  const slugger=find(data,"away",lead);
  assert.equal(slugger.bat.homeRuns,3);
  const boxes=data.plays.filter(a=>a.batterId===lead);
  assert.deepEqual(boxes.map(p=>p.code),["右本","右本","右本"]);
  assert.equal(new Set(data.plays.map(p=>p.id)).size,15);
  assert.equal(new Set(data.pitches.map(p=>p.id)).size,15);
  assert.equal(data.players.reduce((s,p)=>s+p.bat.runs,0),15);
  assert.equal(data.inningScores.away[0],15);
  assert.equal(data.pitches[0].type,"速球");
  assert(data.pitches[0].atBat&&data.pitches[0].hit&&data.pitches[0].homer);
  assert(data.pitches[0].x>.5&&data.pitches[0].y<0);
  assert.equal(data.plays[0].contact.sweet,.91);
  assert.equal(data.plays[0].contact.speed,156);
  assert.equal(data.plays[0].contact.angle,31);
  assert.equal(data.plays[0].contact.timing,3.2);
  assert.equal(first.plays.length,0);assert.equal(first.players[0].bat.homeRuns,0);
  assert.deepEqual(snapshot(),data);
  assert.equal(JSON.stringify(JSON.parse(JSON.stringify(data))),JSON.stringify(data));
  const previous=data.id;

  // Pinch-runner inherited from the starting pitcher, second and third
  // pitchers, pinch-hitter with the same name, defense-only replacement.
  begin();
  assert.notEqual(previous,snapshot().id);
  const oldPitcher=activePitcher.id,original=activeBatter.id;
  declareIntentionalWalk();
  assert.equal(snapshot().pitches.length,0);
  assert.equal(snapshot().plays[0].code,"敬遠");
  const pr=reserve("away","runner-7","同名",0),ph=reserve("away","hitter-7","同名");
  const glove=reserve("home","hitter-7","同名");
  assert(substituteRunner("away","first",pr));
  assert(substituteCurrentBatter("away",ph));
  assert(substituteDefender("home","SS",glove));
  const [p0,p1,p2]=selected.home.pitchers;
  assert(changePitcher("home",p1.id));
  assert(changePitcher("home",p2.id));
  hit("homer");
  data=snapshot();
  assert.equal(data.plays.filter(p=>p.kind==="change").length,5);
  const runEvent=data.plays.find(p=>p.code==="代走");
  assert.equal(runEvent.before.bases.first,original);
  assert.equal(runEvent.after.bases.first,pr.id);
  assert.equal(find(data,"away",pr.id).entry,"走");
  assert.equal(find(data,"away",pr.id).order,1);
  assert.equal(find(data,"away",pr.id).bat.plateAppearances,0);
  assert.equal(find(data,"away",pr.id).cost,0);
  assert.equal(find(data,"away",pr.id).run.runs,1);
  assert.equal(find(data,"away",ph.id).bat.homeRuns,1);
  assert.equal(find(data,"away",original).bat.walks,1);
  assert.equal(find(data,"away",original).bat.runs,0);
  assert.equal(find(data,"home",glove.id).entry,"守");
  assert.equal(find(data,"home",glove.id).bat.atBats,0);
  assert.equal(find(data,"home",oldPitcher).pitch.runsAllowed,1);
  assert.equal(find(data,"home",p1.id).pitch.outs,0);
  assert.equal(find(data,"home",p2.id).pitch.runsAllowed,1);
  assert.equal(find(data,"home",p0.id).pitch.earnedRunsAllowed,1);
  assert.deepEqual(data.plays.at(-1).scorers.map(r=>r.pitcherId),[p0.id,p2.id]);
  assert(data.players.every(p=>p.pp&&p.pp.id===p.id&&p.pp.team===p.team));

  begin();
  const thrown=activePitcher.id,runner=activeBatter.id;
  pitch("hbp","死球");
  pitch("ball","ボール");
  const hitter=activeBatter.id;
  steal(false,"first","second");
  pitch();pitch();pitch("strike","空振り");
  pitch();pitch();pitch();
  pitch("ball","ボール");
  const unfinished=activeBatter.id;
  steal(true,"second","third");
  data=snapshot();
  assert.equal(data.half,"bottom");
  assert.equal(data.plays.filter(a=>a.kind==="pa").length,3);
  assert.deepEqual(data.plays.map(a=>a.code),["死球","盗塁成功","空三振","見三振","盗塁死"]);
  assert.equal(data.plays[2].start.bases.first,runner);
  assert.equal(data.plays[2].before.bases.second,runner);
  assert.deepEqual(data.plays[2].count,{balls:1,strikes:2});
  assert.equal(data.plays[2].pitchIds.length,4);
  assert.equal(data.pitches.at(-1).playId,null);
  assert.equal(find(data,"away",hitter).bat.rispAtBats,1);
  assert.equal(find(data,"away",unfinished).bat.plateAppearances,0);
  assert.equal(find(data,"away",runner).run.steals,1);
  assert.equal(find(data,"away",runner).run.caught,1);
  assert.equal(find(data,"away",runner).run.outs,0);
  assert.equal(find(data,"home",thrown).pitch.pitchCount,data.pitches.length);
  assert.equal(find(data,"home",thrown).pitch.walksAllowed,0);
  assert.equal(find(data,"home",thrown).pitch.hbp,1);
  const catcher=find(data,"home",getTeamCatcher("home").id);
  assert.equal(catcher.field.caughtStealing,1);
  assert.equal(catcher.field.putouts,2);
  assert.equal(data.unassignedPutouts.home,1);
  assert.equal(data.pitches.filter(p=>p.miss).length,1);
  assert.equal(data.pitches.filter(p=>p.atBat).length,2);
  assert.equal(data.pitches.filter(p=>p.first).length,4);
  pitch("ball","ボール");
  assert(snapshot().pitches.at(-1).first);

  begin();
  // The pitch in the windup is not public yet.
  setPitcherReady();startPitch("normal");
  assert(pendingPitch);assert.equal(snapshot().pitches.length,0);
  assert.equal(find(snapshot(),"home",activePitcher.id).pitch.pitchCount,0);
  assert.equal(snapshot().plays.length,0);

  // Cancel a special windup by declaring a walk. No pitch ever reached
  // the plate, even though the original engine charged stamina at windup.
  begin();
  setPitcherReady();startPitch("special");
  assert(canDeclareIntentionalWalk());
  declareIntentionalWalk();
  finishGameEnd();
  assert.equal(snapshot().pitches.length,0);
  assert.equal(find(snapshot(),"home",activePitcher.id).pitch.pitchCount,0);

  // If the second team already leads, the last caught stealing at the top
  // of the final inning does not create a played bottom half.
  begin();
  inning=maxInnings;scores.home=1;inningScores.home=[1];count.outs=2;
  declareIntentionalWalk();steal(true,"first","second");
  assert(pendingGameEnd);finishGameEnd();
  assert.equal(snapshot().half,"top");
  assert.equal(snapshot().battingTeam,"away");
  assert.equal(snapshot().winner,"home");
  assert.equal(snapshot().plays.at(-1).after.outs,3);

  // Same roster on both sides, an actual two-way registration and tiebreaker.
  homePresetSelect.value=awayPresetSelect.value="dodgers";
  begin();
  const dual=selected.away.pitchers[0];
  selected.away.batters[0].player={...activeBatter,id:dual.id,name:dual.name};
  initializeBatterGameRecords();setMatchup();GameRecords.start();
  inning=4;applyExtraInningTiebreakRunner();
  hit("double");
  data=snapshot();
  assert(data.automaticTiebreakRunnerUsed.away);
  assert.equal(data.plays.at(-1).scorers[0].earned,false);
  assert.equal(find(data,"away",dual.id).bat.rispHits,1);
  assert.equal(find(data,"away",dual.id).order,1);
  assert(find(data,"away",dual.id).pitch);
  assert.equal(find(data,"home",dual.id).pitch.earnedRunsAllowed,0);
  assert.equal(data.players.filter(p=>p.id===dual.id).length,2);
  let writes=0;
  matchReport={save(){writes++}};
  finishGameEnd("テスト終了");
  const saved=snapshot();
  assert.equal(saved.final,true);
  assert.equal(saved.endReason,"テスト終了");
  assert.equal(saved.winner,"away");
  assert.equal(saved.plays.at(-1).after.wp.away,1);
  assert(saved.mvp);assert.deepEqual(saved,snapshot());
  assert.equal(writes,1);
  finishGameEnd();assert.equal(writes,1);
  matchReport=null;
  begin();assert.equal(snapshot().plays.length,0);
  startGame("practice");assert.equal(snapshot(),null);
}
simulateWith(source,927,ledgerCases);

// Feed fixed batted balls through update() and the actual throw / recovery
// logic. Give trial runners real roster IDs so running credit is observable.
const trials=require("./field-fixture")(fs.readFileSync(path.join(root,"tools/effects-trials.js"),"utf8"),2)
  // Keep the original first step and quick throw inputs in these scoring
  // fixtures. Otherwise a home putout becomes a run before scoring begins.
  .replace("const rating=", `const levels=cpuAI.inspect().levels;
    levels.home={...levels.home,startMs:0,quickThrowRate:.35};
    const rating=`)
  .replace('id:"r"+i,name:"走者"','...selected.away.batters[i+1].player')
  .replace("startDefensePlay(hitLabels", `
    GameRecords.prepare();
    recordPitchThrown(activePitcher);
    GameRecords.contact({timeDiff:0,sweetSpotScore:.84},{x:field.plateX,y:field.plateY});
    finishPitch(hitLabels`);
const scene=fs.readFileSync(path.join(root,"field-scene.js"),"utf8");
const motions='const FieldMotion={pt:(x,y)=>({x,y}),tracker:()=>({})};';
simulateWith([motions,scene,source,trials,require("./recorded-dodgers"),require("./field-fixture").recordedPace].join("\n"),19,function defenseCases(){
  function resolve(seed){
    cpuAI.configure({away:2,home:2}); // Preserve the original fielding fixtures.
    startTrial(seed);
    let ticks=0;
    while(gamePhase==="defense"&&++ticks<2000){
      __advanceTime(tickMs);update(tickMs);
      if(pendingGameEnd)break;
    }
    return GameRecords.snapshot();
  }
  function trial(seed){
    const d=resolve(seed);
    assert.equal(d.plays.length,1,"trial "+seed);
    return {play:d.plays[0],unassigned:d.unassignedPutouts.home,
      field:id=>d.players.find(p=>p.id===id&&p.team==="home").field,
      run:id=>d.players.find(p=>p.id===id&&p.team==="away").run};
  }
  const dp=trial(41003);
  assert.equal(dp.play.code,"投併打");
  assert.equal(dp.play.after.outs-dp.play.before.outs,2);
  assert.equal(dp.field("freeman").putouts,1);
  assert.equal(dp.field("freeman").assists,1);
  assert.equal(dp.field("freeman").doublePlays,1);
  assert.equal(dp.field("shohei").doublePlays,1);
  assert.equal(dp.unassigned,1);
  assert.equal(dp.run("dingler").outs,0); // Forced out.
  // Recheck the original reads as well as the same scoring events with
  // runners who still commit under the situational running policy.
  const held=trial(41005);
  assert.equal(held.play.after.bases.third,"greene");
  assert.equal(held.run("greene").outs,0);
  const home=trial(41047);
  assert(home.play.tags.includes("本塁アウト"));
  assert.equal(home.field("kimhyesong").homeAssists,1);
  assert.equal(home.field("willsmith").putouts,1);
  assert.equal(home.run("greene").outs,1);
  const ground=trial(41010);
  assert.equal(ground.play.before.bases.second,"zaiahope");
  assert.equal(ground.play.after.outs-ground.play.before.outs,1);
  const err=trial(41014);
  assert.equal(err.field("freeman").errors,1);
  assert.equal(err.field("freeman").assists,1);
  assert.equal(trial(41032).play.code,"投失");
  const dive=trial(41099);
  assert.equal(dive.field("shohei").dives,1);
  assert.equal(dive.field("shohei").great,1);
  const sf=trial(41093);
  assert.equal(sf.play.code,"中犠飛");
  assert.equal(sf.field("tucker").jumps,1);
  assert.equal(sf.run("greene").tagUps,1);
  assert.equal(sf.run("greene").extra,0);
  // 旧打球は遊撃の処理で野選。外野返球の進塁記録は同じ一・二塁で別途確認。
  assert.equal(trial(41043).play.result,"fielderChoice");
  const relay=trial(41235);
  assert.equal(relay.run("zaiahope").secondToHome,1);
  assert.equal(relay.run("dingler").firstToThird,1);
  // 球場・送球改修後、41115 は全員セーフ。落下後に送球でアウトを取った
  // 場合の記録は同じ打球条件で独立に確認する。
  const landed=trial(41115).play;
  assert.equal(landed.code,"中安");
  assert.equal(landed.after.outs,landed.before.outs);
  startGame("watch");
  GameRecords.prepare();
  recordPitchThrown(activePitcher);
  GameRecords.pitch("hit","打球");
  defenseState=createDefenseState();
  defenseState.battedBall={direction:{x:0,y:-1},isGrounder:false,isLiner:false};
  defenseState.chosenFielder={role:"C"};
  defenseState.surfaceContact="ground";
  count.outs++;
  recordBatterPlateAppearance("out",{runs:0});
  GameRecords.flush();
  assert.equal(GameRecords.snapshot().plays.at(-1).code,"中ゴ");
  const extra=relay;
  assert.equal(extra.run("zaiahope").extra,1);
  assert.equal(extra.run("zaiahope").secondToHome,1);

  // Both contacts initially start a fair-ball play. The uncaught foul
  // continues the same PA and a caught foul completes it as a fly out.
  const foul=resolve(41180);
  assert.equal(foul.plays.length,0);
  assert.equal(foul.pitches.length,1);
  assert.equal(foul.pitches[0].result,"ファウル");
  assert.equal(foul.pitches[0].foul,true);
  assert.equal(foul.pitches[0].playId,null);
  assert.equal(count.strikes,1);
  declareIntentionalWalk();
  const walked=GameRecords.snapshot();
  assert.deepEqual(walked.plays[0].pitchIds,[1]);
  assert.equal(walked.pitches[0].result,"ファウル");
  const caught=resolve(42738);
  assert.equal(caught.plays[0].result,"out");
  assert.equal(caught.pitches[0].foul,false);
  assert.equal(caught.pitches[0].result,caught.plays[0].code);
});
console.log("Ledger checks passed: repeat PAs, substitutions, inherited runners, steals, interruptions, two-way, tiebreak, persistence boundary, double plays, errors, catches and advances");
