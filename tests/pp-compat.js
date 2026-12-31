"use strict";

// Compare the original game itself, with no checkout and no generated expected scores.
const {execFileSync} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const {simulateWith, root} = require("./audit-harness");
const revision = "2713858a1ad12cdd733d5535fb1ea823cb101d6a";
const oldScript = execFileSync("git", ["show", revision + ":script.js"], {
  cwd: root, encoding: "utf8", maxBuffer: 12 * 1024 * 1024
});
const newJournal = fs.readFileSync(path.join(root, "pp-records.js"), "utf8");

// Inject identical inputs into both engines. Each case exercises the real recorders
// or a fixed set of recorded totals, then compares every candidate on both teams.
function cases(journal) {
  const results = [];
  let step, title, randomState;
  const near = (a, b) => assert(Math.abs(a-b) < 1e-9, title + " " + a + " ≠ " + b);
  const total = items => items.reduce((sum, x) => sum + x.points, 0);
  const subject = (team, player) => ({team, id:player.id});
  const bat = (team, i) => selected[team].batters[i].player;
  const pitch = (team = "away") => getTeamActivePitcher(team);

  function log(before) {
    const play = {id:++step, before, inning, half, title};
    if (!journal) return;
    const seed = randomState;
    journal.capture(play);
    assert.deepEqual(journal.capture(play), []);
    assert.equal(randomState, seed);
  }
  function plate(type, {loaded=0, runs=0, outs=0}={}) {
    bases = createEmptyBases();
    for(let i=0; i<loaded; i++) bases[baseNames[i]] = bat(battingTeam,i+1);
    startMvpPlateAppearance();
    const before = captureMvpGameState();
    if (runs) {
      const scorers = Object.values(bases).filter(Boolean);
      if(type === "homer") scorers.push(activeBatter);
      recordScoringRunners(battingTeam, scorers.slice(-runs));
      scores[battingTeam] += runs;
      recordCurrentPitcherStat("runsAllowed", runs);
      recordCurrentPitcherStat("earnedRunsAllowed", runs);
    }
    bases = createEmptyBases();
    if (scoringHitTypes.has(type)) recordCurrentPitcherStat("hitsAllowed");
    if (type === "homer") recordCurrentPitcherStat("homeRunsAllowed");
    if (type === "walk" || type === "hbp") recordCurrentPitcherStat("walksAllowed");
    if (type === "triple") bases.third = activeBatter;
    if (type === "double") bases.second = activeBatter;
    if (["walk","hbp","single"].includes(type)) bases.first = activeBatter;
    if (type === "sacrificeBunt") bases.second = bat(battingTeam, 1);
    count.outs += outs;
    recordCurrentPitcherOuts(outs);
    recordBatterPlateAppearance(type, {runs, doublePlay:outs === 2});
    log(before);
    return subject(battingTeam, activeBatter);
  }
  function homer(runs=1, deficit=0, last=false) {
    if (last) {
      inning = maxInnings;
      half = "bottom";
      battingTeam = "home";
      activeBatter = bat("home",0);
      activePitcher = pitch("away");
    }
    scores[fieldingTeam()] = deficit;
    return plate("homer", {loaded:runs-1, runs});
  }
  function steal(out, catcher=false) {
    const runner = bat("away",1);
    bases.first = runner;
    const before = captureMvpGameState();
    bases.first = null;
    if (out) count.outs++;
    else bases.second = runner;
    recordMvpStealResult(runner, out, before);
    log(before);
    return catcher ? subject("home", getTeamCatcher("home")) : subject("away", runner);
  }
  function field(options) {
    const fielder = bat("home",1);
    recordMvpFieldingContribution({...options, fielder});
    return subject("home", fielder);
  }
  function pitcher(stats, runs=0, reached=0) {
    scores = {away:4, home:runs};
    batterGameRecords.home[bat("home",0).id].timesReachedBase = reached;
    Object.assign(ensurePitcherGameRecord("away",pitch()), stats);
    return subject("away",pitch());
  }
  function test(name, action, final=true) {
    title = name;
    step = 0;
    randomState = 707 + results.length;
    Math.random = () => ((randomState = (Math.imul(randomState,1664525)+1013904223)>>>0) / 4294967296);
    firstBatTeam = battingTeam = "away";
    gamePhase = "playing";
    inning = 1;
    maxInnings = 3;
    half = "top";
    scores = {away:0, home:0};
    bases = createEmptyBases();
    count = {strikes:0, balls:0, outs:0};
    selected = createSelectedTeams(defaultMenuSelection);
    battingOrderIndex = {away:0, home:0};
    automaticTiebreakRunnerUsed = {away:false, home:false};
    mvpGameRecords = createMvpGameRecords();
    pitcherGameRecords = createPitcherGameRecords();
    initializeBatterGameRecords();
    activeBatter = bat("away",0);
    activePitcher = pitch("home");
    journal?.reset();
    const focus = action();
    if (!step) log(captureMvpGameState());
    const data = createGameMvpData({final});
    const viewedAt = randomState;
    const interim = journal?.rows(false);
    if (journal && final) {
      journal.capture(null,true);
      assert.deepEqual(journal.capture(null,true), []);
    }
    const rows = journal?.rows(final);
    if (journal) {
      assert.deepEqual(rows, journal.rows(final));
      assert.equal(viewedAt, randomState, name + " 参照に乱数を使用");
    }
    const ranking = calculateActivityPointStandings(data, {allTeams:true});
    const mvp = calculateGameMVP(data);
    const target = ranking.find(x=>x.team===focus.team && x.playerId===focus.id);
    assert(target, name);
    if (journal) {
      const isTarget = x=>x.team===focus.team && x.id===focus.id;
      const targetRow = rows.find(isTarget);
      assert(targetRow, name);
      let rank = 0;
      for (const entry of ranking) {
        const row = rows.find(x=>x.id===entry.playerId && x.team===entry.team);
        if (!row) {
          assert(!entry.battingRecord && !entry.pitchingRecord && !entry.events.length);
          continue;
        }
        assert.equal(row.rank, ++rank);
        assert.equal(row.basic, entry.basicScore);
        near(row.batting+row.pitching+row.fielding+row.running, entry.basicScore);
        near(total(row.items), entry.basicScore);
        near(total(row.bonuses),entry.specialBonus);
        near(row.wpa / 10,row.wpaScore);
        near(Number(row.wpaScore.toFixed(2)),entry.wpaScore);
        near(row.special,entry.specialBonus);
        near(row.total,entry.activityPoints);
        near(row.raw,row.basic*.6 + row.wpaScore*.4 + row.special);
        let running=0, raw=0;
        for (const e of row.history) {
          running += e.delta;
          raw += e.rawDelta;
          near(running,e.total);
          near(e.basic+e.special,total(e.details));
          near(e.basic*.6+e.wpaScore*.4+e.special,e.rawDelta);
        }
        near(raw,row.raw);
        near(running,row.total);
      }
      if (name==="1打席上限") {
        assert(targetRow.bonuses.some(x => x.points < 0));
        assert.equal(targetRow.special,3);
      }
      if (name==="盗塁阻止") assert.equal(targetRow.fielding,.8);
      if (name==="盗塁失敗") assert.equal(targetRow.running,-.7);
      if (name==="敗者PP首位") {
        assert.equal(targetRow.rank,1);
        assert.notEqual(mvp.team,focus.team);
      }
      if (name==="確定PP") {
        assert.equal(interim.find(isTarget).special,0);
        assert.equal(targetRow.history.at(-1).reason,"試合終了時の評価");
        assert.equal(targetRow.special,5.2);
      }
      if (name==="二刀流") assert(targetRow.pitching && targetRow.batting && targetRow.fielding && targetRow.running);
    }
    const score = x=>[x.team,x.playerId,x.basicScore,x.wpaScore,x.specialBonus,x.totalScore];
    results.push({name, focus:score(target), ranking:ranking.map(score), mvp:score(mvp),
      events: mvpGameRecords, randomState});
  }
  test("単打",()=>plate("single"));
  test("二塁打",()=>plate("double"));
  test("三塁打",()=>plate("triple"));
  test("本塁打",()=>homer());
  test("2ラン",()=>homer(2));
  test("満塁弾",()=>homer(4));
  test("逆転弾",()=>homer(2,1));
  test("サヨナラ弾",()=>homer(1,0,true));
  test("逆転サヨナラ満塁弾",()=>homer(4,3,true));
  test("3安打",()=>{ plate("single"); plate("double"); return plate("single"); });
  test("2本塁打",()=>{ homer(); return homer(); });
  test("サイクル",()=>{ plate("single");plate("double");plate("triple");return homer(); });
  test("盗塁成功",()=>steal(false));
  test("盗塁失敗",()=>steal(true));
  test("盗塁阻止",()=>steal(true,true));
  test("併殺打",()=>plate("out",{outs:2,loaded:1}));
  test("犠飛",()=>plate("sacrificeFly",{outs:1,runs:1,loaded:3}));
  test("犠打",()=>plate("sacrificeBunt",{outs:1,loaded:1}));
  test("捕球",()=>field({caught:true}));
  test("送球アウト",()=>field({assistBase:"first"}));
  test("本塁補殺",()=>field({assistBase:"home"}));
  test("併殺",()=>field({caught:true,assistBase:"second",doublePlay:true}));
  test("失策",()=>field({error:true,caught:true}));
  test("通常投球",()=>pitcher({started:false,outs:6,strikeouts:2,hitsAllowed:3,
    walksAllowed:1,runsAllowed:2,earnedRunsAllowed:1,homeRunsAllowed:1},2,4));
  test("1回3奪三振",()=>{
    for(let k=0;k<3;k++) recordPitcherStat("away",pitch(),"strikeouts");
    return pitcher({outs:3,started:false});
  });
  test("完投",()=>pitcher({outs:9,hitsAllowed:3,runsAllowed:1},1,3));
  test("完封",()=>pitcher({outs:9,hitsAllowed:1},0,1));
  test("無安打完封",()=>pitcher({outs:9,walksAllowed:1},0,1));
  test("完全試合",()=>pitcher({outs:9}));
  test("セーブ",()=>pitcher({started:false,outs:3,save:true}));
  test("重複ボーナス",()=>{ homer();plate("double");plate("triple");plate("single");return homer(); });
  test("1打席上限",()=>homer(4,0,true));
  test("二刀流",()=>{
    const p = {...pitch(), id:activeBatter.id, name:activeBatter.name};
    selected.away.pitchers[0] = p;
    selected.away.activePitcherId = p.id;
    const who = homer();
    battingTeam = "home"; half="bottom";
    recordMvpFieldingContribution({fielder:p,caught:true});
    pitcher({outs:9});
    log(captureMvpGameState());
    return who;
  });
  test("基本点マイナス",()=>pitcher({started:false,hitsAllowed:5,runsAllowed:4,earnedRunsAllowed:4},4,5));
  test("WPAマイナス",()=>plate("out",{outs:2,loaded:3}));
  test("敗者PP首位",()=>{ scores.home=5; return homer(4,5); });
  test("MVP同点",()=>{
    scores.away=1;
    for(const i of [0,1]) batterGameRecords.away[bat("away",i).id].hits=1;
    return subject("away",bat("away",0));
  });
  test("途中出場",()=>{
    activeBatter = {...activeBatter,id:"replacement"};
    selected.away.batters[0].player=activeBatter;
    return plate("double");
  });
  test("暫定PP",()=>pitcher({outs:9}),false);
  test("確定PP",()=>pitcher({outs:9}));
  test("四球",()=>plate("walk"));
  test("死球",()=>plate("hbp"));
  test("タイブレーク完封",()=>{
    automaticTiebreakRunnerUsed.home=true;
    return pitcher({outs:12});
  });
  test("サヨナラ打",()=>{
    inning=3; half="bottom"; battingTeam="home";
    activeBatter=bat("home",0); activePitcher=pitch("away");
    return plate("single",{loaded:3,runs:1});
  });
  return {results, config:MVP_CONFIG};
}

// Nested closure isolates globals in the old script, while reusing only the stub DOM.
const {results:previous, config:oldConfig} = simulateWith("function replay(){\n"+oldScript+"\nreturn ("+cases+")(null);\n}", 7, ()=>replay());
const {results:current, config:newConfig} = simulateWith(newJournal+require("./recorded-dodgers")+"\nconst scenarios="+cases+";\n",7,()=>scenarios(PpRecords));
assert.deepEqual(newConfig,oldConfig);
assert(current.length>=40);
assert.equal(previous.length,current.length);
current.forEach((result,i)=>assert.deepEqual(result,previous[i],result.name));
if (process.argv.includes("--table")) {
  console.log("各欄は旧版 / 現在。総合は対象選手のPP。MVPは両チームの記録に基づく旧選出の結果。");
  console.log("番号 | 例 | 基本 | WPA | 特別 | 総合 | MVP");
  for (const [i,r] of current.entries()) {
    const pair = (a,b)=>a+" / "+b;
    const winner = x=>x.mvp.slice(0,2).join("-");
    console.log([i+1, r.name, ...[2,3,4,5].map(k=>pair(previous[i].focus[k],r.focus[k])),
      pair(winner(previous[i]),winner(r))].join(" | "));
  }
}
console.log("PP compatibility passed", revision, current.length, "scenarios. All players, ranks, MVP, WPA, bonuses, events and RNG match.");
