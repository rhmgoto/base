"use strict";
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const {simulateWith,root}=require("./audit-harness");
const read=name=>fs.readFileSync(path.join(root,name+".js"),"utf8");
const mocks=`
const fill={addColorStop(){}};
document.addEventListener=()=>{};
const mock=()=>({scrollIntoView(){},dataset:{},classList:{toggle(){},add(){},remove(){}},add(){},addEventListener(){},append(){},appendChild(){},replaceChildren(){},focus(){},setAttribute(){},querySelector(){return mock()},querySelectorAll(){return Array.from({length:7},mock)},
  getContext(){return new Proxy({measureText(t){return {width:t.length*80}},createLinearGradient(){return fill},createRadialGradient(){return fill}},
    {get(o,k){return o[k]??(()=>{})}})}});
document.createElement=mock;document.body=mock();document.getElementById("stadiumOptions").append=()=>{};
function Option(){}
const PalaceArt={overview(){return [[640,620],[922,460],[640,314],[358,460],[640,620]]},release(){}};
document.currentScript={src:"file:///field-motion.js"};
Image.prototype.decode=async()=>{};
`;
const extension=mocks+["field-motion","stadium-audio","match-events","stadium-show","pp-records","game-records","career-stats","report-views","match-report"].map(read).join("\n");
function repeatGames(style){
  const outcomes=[];
  if(style==="off")gameShow=matchEvents=stadiumSound=matchReport=null;
  else{
    StadiumAudio.prefs.style=style;
    StadiumAudio.prefs.master=style==="シンプル"?0:80;
    audioSettings.soundEffects=style!=="シンプル";
    StadiumAudio.prefs.shortHR=style==="シンプル";
  }
  // 本体の固定ステップと同じ時刻を使い、演出の有無で休止中の端数を持ち込まない。
  let step=0;
  gameClock.sampled=1000;
  for(let i=0;i<6;i++){
    let state=2312+i;
    Math.random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    modeSelect.value="watch";firstBatSelect.value=i%2?"home":"away";inningsSelect.value="1";
    startGame("watch");
    let ticks=0;
    while(gamePhase!=="gameover"&&++ticks<55000){
      __advanceTime(tickMs);
      if(gameShow?.active){
        if(style==="豪華")gameShow.tick(99);
        else gameShow.finish(true);
        gameClock.offset+=tickMs;
        continue;
      }
      gameClock.sampled=Math.round((1000+(++step)*tickMs)*1e6)/1e6;
      update(tickMs);
    }
    assert.equal(gamePhase,"gameover");
    if(matchEvents){
      for(const e of matchEvents.book)assert.equal(e.runs,e.after[e.team]-e.before.scores[e.team]);
      assert.equal(new Set(matchEvents.book.map(e=>e.id)).size,matchEvents.book.length);
      assert(matchEvents.book.length<=5);
      if(gameShow.active)gameShow.finish(true);
      assert(matchReport.active);
      for(const team of teamIds)assert.equal(scores[team],inningScores[team].reduce((s,r)=>s+r,0));
      assert(!matchReport.innings().includes("undefined"));
    }
    outcomes.push(JSON.parse(JSON.stringify({state,scores,inning,half,inningScores,batterGameRecords,pitcherGameRecords,
      mvp:gameMvpResult?.playerId,pts:gameMvpResult?.activityPoints})));
  }
  return outcomes;
}
const baseline=simulateWith(extension,19,repeatGames,"off");
for(const style of ["標準","シンプル","豪華"]){
  const compare=simulateWith(extension,19,repeatGames,style);
  for(let i=0;i<baseline.length;i++)assert.deepEqual(compare[i],baseline[i]);
}
console.log("Stadium deterministic games",baseline.map(g=>[g.scores,g.pts]));
function cases(){
  const ev=matchEvents,show=gameShow,audio=StadiumAudio;
  const contact={quality:1,barrelScore:1,timingScore:1,sweetSpotScore:1,zoneScore:1};
  const start=()=>{
    startGame("watch");assert.equal(show.scene.kind,"opening");
    show.finish(true);assert.equal(audio.count,0);assert(!ev.last&&!show.scene);
  };
  start();
  assert.equal(ev.classify(contact,"strong"),"perfect");
  assert.equal(ev.classify(contact,"bunt"),"bunt");
  for(const [region,score,id] of [["root",.2,"jam"],["tip",.3,"tip"],["core",1,"perfect"],
    ["root",.999,"perfect"],["tip",.999,"perfect"]]){
    const c={...contact,impact:{region,score},sweetSpotScore:score,battedProfile:{exitVelocity:1.3}};
    assert.equal(ev.classify(c,"strong"),id);
    assert.equal(ev.classify(c,"bunt"),"bunt");
    assert.equal(getPracticalSweetSpotScore(c),score);
  }
  for(let i=0;i<2;i++)ev.contact(contact,{x:589,y:722}, {x:0,y:-1});
  assert.deepEqual(ev.history,["oldHit"]);assert.equal(ev.impact.x,589);
  assert.equal(ev.impact.id,"perfect");
  for(const type of ["strong","weak","bunt"]){
    for(const score of [.1,.5,1]){
      ev.begin();swingState.type=type;
      const c={...contact,impact:{region:score<.5?"root":"tip",score},sweetSpotScore:score};
      const send=ev.contact(c,{x:589,y:722},{x:0,y:-1},true);
      send({exitSpeedKmh:163,battedProfile:{swingType:type}});
      assert.equal(ev.history.at(-1),type==="bunt"?"bunt":"oldHit");
    }
  }
  swingState.type="strong";
  ev.begin();defenseState.outcome={fieldingError:true};defenseState.battedBall={isGrounder:true};
  ev.catchBall();assert(!ev.history.includes("ground"));
  const result=applyRunnerResults([createRunnerResult(activeBatter,"third","home",{scoreTime:1.1})],{scoringDeadline:1});
  assert.equal(result.runs,0);ev.record("out");
  assert.equal(ev.last.runs,0);assert(!ev.book.length&&!show.active);
  function checkRun(expected){
    const s=show.scene,saveTime=s.t,render=FieldMotion.render;
    const steps=s.cues.filter(c=>c.id==="base");
    assert.equal(steps.length,expected.length);
    const frame=t=>{
      const players=[];
      FieldMotion.render=(_,m)=>{if(m.team===s.winner&&m.runner)players.push(m)};
      s.t=t;show.render(s);
      const [runner,...welcoming]=players;
      assert.equal(runner?.action,"sprint","missing runner at "+t);
      for(const p of welcoming)assert(Math.abs(p.x-runner.x)>.35*(p.height+runner.height),"blocked runner at "+t);
      return runner;
    };
    try{
      let start=.18;
      for(const [i,{time}] of steps.entries()){
        const a=frame(start+.25*(time-start)),b=frame(start+.75*(time-start));
        for(const m of [a,b]){
          assert.equal(FieldMotion.directions[m.dir],expected[i],s.kind+" segment "+(i+1));
          const v=FieldMotion.vector(m.dir),pose=FieldMotion.skeleton(m);
          assert((b.x-a.x)*v.x>0&&(b.y-a.y)*v.y>0);
          assert.equal(pose.face??pose.dir,m.dir);
          assert.equal(pose.bodyDir,m.dir);
          assert.equal(pose.dir,m.dir);
          assert(pose.cleatOffset*v.x>0,"cleats must point forward");
        }
        const contact=FieldMotion.skeleton(frame(time-.001));
        assert(contact.feet.some(p=>p.y>-46),"both feet in the air at base "+(i+1));
        start=time;
      }
    }finally{FieldMotion.render=render;s.t=saveTime}
  }
  const lap=["NE","NW","SW","SE"];
  const progress=()=>{
    let ticks=0;
    while(gamePhase==="defense"&&!show.active&&++ticks<1500){
      assert(!ev.history.includes("cheer")||!defenseState.battedBall?.fenceOver);
      __advanceTime(tickMs);update(tickMs);
    }
    assert(ticks<1500);
  };
  startTrial(41003);progress();assert(ev.last.dp);assert.equal(ev.book.length,1);
  assert.equal(ev.last.title,"ダブルプレー");
  startTrial(41010);progress();assert(!ev.last.close&&!ev.last.runs&&!ev.last.title.includes("セーフ"));
  // 満塁での二塁手の送球。速い返球なら二人目の生還を防ぐ。
  const quickThrow=cpuAI.quickThrow;
  for(const quick of [false,true]){
    cpuAI.quickThrow=()=>quick;
    startTrial(41503);progress();assert.equal(ev.last.runs,quick?1:2);
  }
  // Keep the close play at home independent of the CPU's quick-throw rate.
  cpuAI.quickThrow=()=>false;
  // 元のゴロは二塁手が先回りする。少し右翼線側に通した場合の本塁接戦も検査する。
  startTrial(42484);
  const intercepted=defenseState;
  progress();assert.equal(intercepted.chosenFielder.role,"2B");assert.equal(ev.last.runs,0);
  for(const quick of [false,true]){
    cpuAI.quickThrow=()=>quick;
    startTrial(42484,.05);
    defenseState.fielders.find(f=>f.role==="R").arm=8;
    progress();
    assert.equal(ev.last.runs,quick?0:1);
    if(!quick)assert(ev.last.close.home&&ev.last.close.tight);
  }
  cpuAI.quickThrow=quickThrow;
  for(const [seed,r] of [[41104,1],[41194,2],[41125,3],[41095,4]]){
    startTrial(seed);progress();
    assert.equal(scores.away,r);assert.equal(ev.last.type,"homer");
    assert.equal(ev.last.runs,r);assert.equal(show.scene.kind,"hr");assert.equal(show.scene.bursts.length,[0,3,5,5,8][r]);
    checkRun(lap);
    const score=JSON.stringify([scores,batterGameRecords,mvpGameRecords]);
    const elapsed=show.scene.t;
    gameClock.suspended=true;show.tick(40);gameClock.suspended=false;
    document.hidden=true;show.tick(40);document.hidden=false;
    assert.equal(show.scene.t,elapsed);
    show.finish(true);assert.equal(JSON.stringify([scores,batterGameRecords,mvpGameRecords]),score);
  }
  const results=[];
  for(const skip of [false,true]){
    startTrial(41095);inning=maxInnings;half="bottom";firstBatTeam="home";scores.home=3;
    inningScores.home=[3,0,0];count.outs=2;ev.begin();startMvpPlateAppearance();
    progress();assert.equal(ev.last.title,"逆転サヨナラ満塁ホームラン");assert.equal(show.scene.kind,"walkoff");
    assert.equal(show.scene.bursts.at(-1).type,5);
    checkRun(lap);
    if(skip)show.finish(true);
    else while(show.active)show.tick(100);
    for(let j=0;j<200&&gamePhase!=="gameover";j++){__advanceTime(tickMs);update(tickMs)}
    while(show.active)show.tick(100);
    assert.deepEqual(scores,{away:4,home:3});assert(matchReport.active);
    assert.equal(ev.book.length,1);assert.equal(4,inningScores.away.at(-1));
    assert(gameMvpResult);assert.equal(gameMvpResult.battingRecord.rbi,4);
    results.push(JSON.stringify([scores,inningScores,batterGameRecords,gameMvpResult.totalScore]));
  }
  assert.equal(results[0],results[1]);
  start();ev.begin();addRunsToBattingTeam(1);ev.scoring(1);ev.record("single");ev.finalize();ev.finalize();
  assert.equal(ev.book.length,1);assert(ev.book[0].deciding);
  gamePhase="gameover";
  for(const n of [1,2,3,5,9,11]){
    maxInnings=Math.min(n,9);inning=n;half="top";inningScores=createInningScores();
    assert(matchReport.innings().includes("×"));
    assert(matchReport.innings().includes("<th>"+n+"</th>"));
  }
  start();show.start("walkoff",{team:"home",runs:1,walkoff:true,title:"サヨナラヒット"});
  checkRun(["SE"]);show.finish(true);
  start();audio.prefs.shortHR=true;
  show.start("walkoff",{team:"home",runs:1,walkoff:true,hr:true,title:"サヨナラホームラン"});
  checkRun(lap);show.finish(true);audio.prefs.shortHR=false;
  start();currentStadiumId="palace";show.start("hr",{runs:1,team:"home",hr:true,title:"ソロ"});
  assert.equal(show.scene.bursts.length,0);
  start();assert.equal(ev.book.length,0);assert.equal(audio.count,0);assert.equal(show.scene,null);
  audio.unlock();assert(audio.meter.failed.length);assert.doesNotThrow(()=>ev.cue("perfect"));
  for(let i=0;i<24;i++){
    show.start("hr",{team:"away",title:"満塁ホームラン",runs:4,hr:true,slam:true});
    show.tick(99);show.finish(i%2===0);
  }
  assert(!show.scene&&audio.count===0);
}
simulateWith(extension+"\n"+require("./field-fixture")(read("tools/effects-trials"),3)+require("./field-fixture").recordedPace,48,cases);
console.log("Stadium plays, invalid runs, DP, HR, walk-off, running direction, foot contact, MVP, pause, skip and reset passed");
