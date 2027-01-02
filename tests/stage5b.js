"use strict";
const {simulateWith,root}=require("./audit-harness");
const fs=require("node:fs"),path=require("node:path");
const ext=["pp-records","game-records","report-views","career-stats"].map(k=>fs.readFileSync(path.join(root,k+".js"),"utf8")).join("\n");
simulateWith(ext,582000,function cases(){
  let checked=0;
  const A="away",B="home";
  function begin(n=3){
    awayPresetSelect.value=homePresetSelect.value="dodgers";
    inningsSelect.value=String(n);firstBatSelect.value=A;
    startGame("versus");
    for(const team of teamIds)ensurePitcherGameRecord(team);
    assert.equal(selected.home.pitchers.length,8);
  }
  const rec=t=>ensurePitcherGameRecord(t);
  function defense(t,frame=1,outs=0){
    inning=frame;half=t===A?"bottom":"top";battingTeam=t===A?B:A;
    count.outs=outs;bases=createEmptyBases();setMatchup();
  }
  function relief(t,outs=0,on=0){
    if(fieldingTeam()!==t)defense(t,inning);
    for(const b of baseNames.slice(0,on))bases[b]=makeBaseRunner(activeBatter);
    const player=getNextUnusedPitcher(t);
    assert(changePitcher(t,player.id));
    const r=rec(t);
    recordPitcherOuts(t,player,outs);
    bases=createEmptyBases();
    return r;
  }
  function score(t,k=1,owners=[],earned=[]){
    if(t!==battingTeam)defense(t===A?B:A,inning);
    const before={...scores};
    scores[t]+=k;
    const ids=owners.map(r=>r.id);
    recordPitcherDecisionEvent(t,k,before,scores,ids,{earnedRunFlags:earned});
    recordResponsiblePitcherRunsAllowed(fieldingTeam(),k,ids,0,earned);
  }
  function check(w,l,h=[],s=null){
    resolvePitcherDecisions();
    const rows=teamIds.flatMap(t=>Object.values(pitcherGameRecords[t]));
    for(const [key,expected] of [["win",[w]],["loss",[l]],["hold",h],["save",[s]]]){
      assert.deepEqual(rows.filter(r=>r[key]),expected.filter(Boolean),key+" case "+checked);
    }
    assert.deepEqual(validatePitcherDecisions(),[]);
    const snapshot=JSON.stringify(rows);
    resolvePitcherDecisions();
    assert.equal(JSON.stringify(rows),snapshot);
    checked++;
  }
  for(const [n,minimum] of [[1,3],[2,3],[3,6],[5,9],[7,12],[9,15]]){
    begin(n);assert.equal(getStarterWinMinimumOuts(),minimum);
    rec(A).outs=minimum;score(A);
    check(rec(A),rec(B));
    begin(n);rec(A).outs=minimum-1;score(A);
    const closer=relief(A,1);
    check(closer,rec(B));
  }
  begin();inning=6;rec(A).outs=6;score(A);check(rec(A),rec(B));
  // Lead from the opening run, despite later insurance runs by another pitcher.
  begin(5);const first=rec(A),loser=rec(B);first.outs=9;
  score(A,3);score(B,2);const closer=relief(A,6);
  relief(B,3);score(A,2);score(B,2);
  check(first,loser,[],closer);
  assert.equal(findFinalGoAheadEvent().runNumber,1);
  begin();score(A,2);score(B,2);const win=relief(A,3);
  inning=3;score(A);score(A,3);check(win,rec(B));
  assert.equal(findFinalGoAheadEvent().runNumber,3);
  begin();score(A);score(B,3);const back=relief(A,3);
  const before=rec(B),after=relief(B);
  score(A,4,[before,before,after,after]);score(B);
  assert.equal(findFinalGoAheadEvent().runNumber,4);
  assert.equal(findFinalGoAheadEvent().scoresBefore.away,3);
  check(back,after);
  begin();rec(A).outs=2;score(A,6);relief(A,1);const long=relief(A,4);check(long,rec(B));
  begin();score(A,3);const poor=relief(A,3);poor.walksAllowed=2;
  const best=relief(A,3);check(best,rec(B),[poor]);
  begin();score(A,2);const equal=relief(A,3),equal2=relief(A,3);check(equal,rec(B),[],equal2);
  begin();const brief=relief(A,1);score(B);score(A,2);const better=relief(A,3);check(better,rec(B));
  assert.equal(brief.win,false);

  for(const [lead,on,outs,ok] of [
    [1,0,1,true],[2,0,1,true],[3,0,1,false],[3,0,3,true],[3,1,1,true],
    [4,0,3,false],[4,2,1,true],[4,3,1,true],[5,3,1,true],[6,3,1,false],[1,0,0,false]
  ]){
    for(const last of [true,false]){
      begin(9);const starter=rec(A);starter.outs=15;score(A,lead);
      const r=relief(A,outs,on);
      if(!last)relief(A,0);
      check(starter,rec(B),!last&&ok?[r]:[],last&&ok?r:null);
      assert.equal(r.entry.runners.length,on);
    }
  }
  for(const [n,outs,ok] of [[1,9,false],[2,9,false],[3,6,true],[5,6,true],[7,6,false],[7,9,true],[9,9,true]]){
    for(const last of [true,false]){
      begin(n);inning=n+2;const w=rec(A);w.outs=15;score(A,8);
      const r=relief(A,outs);
      if(!last)relief(A,3);
      check(w,rec(B),!last&&ok?[r]:[],last&&ok?r:null);
    }
  }
  begin();const h1=relief(A,1),h2=relief(A,1);relief(A,1);check(null,null,[h1,h2]);
  begin();const tied=relief(A,1);score(B,1,[pitcherGameRecords.away.yamamoto]);relief(A,1);
  rec(B).outs=6;check(rec(B),pitcherGameRecords.away.yamamoto);assert.equal(tied.inheritedScored,1);
  begin();score(A);const lost=relief(A,2);score(B);score(A);const newWin=relief(A,3);
  check(newWin,rec(B));assert(lost.lostLead);
  begin();score(A);const left=relief(A,2);relief(A,1);score(B,1,[left]);check(null,null);
  assert(left.bequeathedLeadLost);
  begin();score(A);const held=relief(A,1),loss=relief(A,0);rec(B).outs=6;score(B,2);
  check(rec(B),loss,[held]);
  begin();score(A);const blow=relief(A,1);score(B);score(A);check(blow,rec(B));assert(!blow.save);
  begin();const reliefLoss=relief(B,0);relief(B,1);rec(A).outs=6;score(A,1,[reliefLoss],[false]);
  check(rec(A),reliefLoss);assert.equal(reliefLoss.earnedRunsAllowed,0);
  begin();const chain=Array.from({length:7},()=>relief(B,1));
  score(B);check(chain[6],rec(A),chain.slice(0,6));
  assert.equal(new Set(chain.map(r=>r.order)).size,7);
  // A force play replaces an inherited runner, but not his pitching workload.
  begin();const owner=rec(B);bases.first=makeBaseRunner(activeBatter);
  const next=selected.home.pitchers[1];changePitcher(B,next.id);
  const out=createRunnerResult(bases.first,"first","second",{out:true});
  const safe=createRunnerResult(makeBaseRunner(activeBatter),"batter","first");
  transferRunnerResponsibility([safe,out]);applyRunnerResults([safe,out]);
  assert.equal(bases.first.responsiblePitcherId,owner.id);
  assert.equal(bases.first.workloadPitcherId,next.id);
  rec(A).outs=6;
  applyRunnerResults([createRunnerResult(bases.first,"first","home")]);
  check(rec(A),owner);assert.equal(pitcherWorkloadRecord(rec(B)).runsAllowed,1);
  begin();inning=4;applyExtraInningTiebreakRunner();const tieOwner=rec(B);
  assert(bases.second.automatic&&bases.second.unearnedRun);
  changePitcher(B,selected.home.pitchers[1].id);rec(A).outs=6;
  applyRunnerResults([createRunnerResult(bases.second,"second","home")]);
  check(rec(A),tieOwner);assert.equal(tieOwner.earnedRunsAllowed,0);assert(findFinalGoAheadEvent().automatic);
  for(const kind of ["single","homer","walk","error"]){
    begin();defense(A,3);const walkWin=relief(B,1);defense(A,3);
    const walkLoss=rec(A);
    for(const base of baseNames)bases[base]=makeBaseRunner(activeBatter);
    advanceRunners(kind==="error"?"single":kind,activeBatter,null,kind==="error"?{fieldingError:true}:null);
    assert.equal(walkLoss.earnedRunsAllowed,kind==="error"?0:scores.home);
    assert.equal(scores.home,kind==="homer"?4:1);assert(pendingGameEnd);check(walkWin,walkLoss);
  }
  begin();rec(A).outs=6;score(A);const last=relief(A,1);
  const live=GameRecords.snapshot();
  assert.equal(live.players.find(p=>p.team===A&&p.id===last.id).pitch.provisional,"セーブ候補");
  assert(!last.save);
  score(B);assert(!GameRecords.snapshot().players.some(p=>p.pitch?.provisional==="セーブ候補"));
  check(null,null);
  begin();const leadStarter=rec(A);leadStarter.outs=6;score(A,3);defense(A,3,2);
  const pick=relief(A,0,1);
  bases.first=makeBaseRunner(activeBatter);
  Object.assign(defenseState,{active:true,pickoff:true,resultHoldUntil:gameNow()-1||-1,
    baseRunners:[{...bases.first,startBase:"first",currentBase:"first",isOut:true}],
    completedThrowOuts:[{time:1}]});
  finishDefensePlay();
  assert.equal(pick.outs,1);assert.equal(pick.pitchCount,0);check(leadStarter,rec(B),[],pick);
  begin();rec(A).outs=6;score(A);const noHold=relief(A,1);relief(A,1);score(B);score(A);
  check(rec(A),rec(B),[noHold]);
  begin();const prOwner=rec(B);declareIntentionalWalk();
  const pr=getAvailableBenchEntries(A)[0].player;
  assert(substituteRunner(A,"first",pr));
  assert.equal(bases.first.id,pr.id);
  changePitcher(B,selected.home.pitchers[1].id);
  rec(A).outs=6;applyRunnerResults([createRunnerResult(bases.first,"first","home")]);
  check(rec(A),prOwner);
  console.log(checked,"decision cases passed");
});
