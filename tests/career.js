"use strict";
// Storage tests use an in-memory IndexedDB stand-in. Never touch the browser's archive.
const fs = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const moduleText = fs.readFileSync(path.join(__dirname,"../career-stats.js"),"utf8");
const evaluate = new Function("indexedDB","window","gamePhase","scenarioTest","gameShow","document",
  moduleText + "\nreturn CareerStats;");

// Serialize transactions and stage both stores before commit. Simulate quota failures
// after all request callbacks to catch an early, false 'saved' notification.
function memoryDb() {
  const store = new Map();
  let prior = Promise.resolve();
  const db = {
    objectStoreNames: {contains: key=>store.has(key)},
    createObjectStore: key=>store.set(key,new Map()),
    transaction(keys,mode) {
      const requests=[],tx={};
      let staged;
      const defer = fn => {
        const req={};
        requests.push(()=>{req.result=structuredClone(fn());req.onsuccess?.()});
        return req;
      };
      tx.abort=()=>{tx.aborted=true};
      tx.objectStore=key=>{
        assert(keys.includes(key));
        return {
          get: id=>defer(()=>staged.get(key).get(id)),
          getKey: id=>defer(()=>staged.get(key).has(id)?id:undefined),
          getAll: ()=>defer(()=>Array.from(staged.get(key).values())),
          add(obj) {
            assert.equal(mode,"readwrite");
            return defer(()=>{
              const map=staged.get(key);
              if (map.has(obj.id)) throw Error("Duplicate key");
              map.set(obj.id,structuredClone(obj));
            });
          }
        };
      };
      prior=prior.then(()=>{
        staged=structuredClone(store);
        try {
          while(requests.length && !tx.aborted) requests.shift()();
          if(tx.aborted) throw Error("aborted");
          if(db.quota && mode==="readwrite") throw Object.assign(new Error("quota"),{name:"QuotaExceededError"});
          if(mode==="readwrite")for(const name of keys)store.set(name,staged.get(name));
          tx.oncomplete();
        } catch(e) {tx.error=e;tx.onabort()}
      });
      return tx;
    },
    close(){},
    open() {
      const request={result:db};
      queueMicrotask(()=>{
        if(!store.size)request.onupgradeneeded();
        request.onsuccess();
      });
      return request;
    }
  };
  return db;
}
function athlete(team,id,total) {
  return {
    id,team,name:"同名",role:"SS",entry:"先発",order:1,cost:4,abilities:{},awards:[],
    bat:{plateAppearances:3,atBats:2,hits:1,doubles:0,triples:0,homeRuns:1,
      totalBases:4,rbi:1,runs:1,singles:0,rispAtBats:0,rispHits:0,strikeouts:0,walks:1,hbp:0,sacrificeBunts:0,sacrificeFlies:0,groundedIntoDoublePlays:0},
    pitch:null,field:{putouts:2,assists:1,errors:0,great:0,dives:0,jumps:0,doublePlays:0,homeAssists:0,caughtStealing:0},
    run:{runs:1,steals:1,caught:0,outs:0,extra:0,tagUps:0,firstToThird:0,secondToHome:0},
    pp:{team,id,total,batting:2,pitching:1,fielding:.6,running:.5,wpa:-15.6,special:.25,
      basic:4.1,wpaScore:-1.56,raw:total,rank:1,teamRank:1,items:[],history:[],bonuses:[]}
  };
}
function match(id="match-1") {
  const a=athlete("away","x",1.37), b=athlete("home","x",-2.15), c=athlete("home","y",0);
  a.pitch={outs:9,started:true,hitsAllowed:2,homeRuns:0,walksAllowed:1,hbp:2,earnedRunsAllowed:0,runsAllowed:0,
    battersFaced:12,atBats:9,doubles:1,triples:0,rispAtBats:0,rispHits:0,
    strikeouts:3,pitchCount:27,win:true,loss:false,save:false,hold:false};
  a.awards=["MVP","ベストバッター賞","ベストピッチャー賞"];
  c.bat=Object.fromEntries(Object.keys(c.bat).map(k=>[k,0]));
  c.run={...c.run,steals:0,runs:0};
  c.field={...c.field,putouts:0,assists:0};
  c.pitch={...a.pitch,outs:0,win:false,loss:true};
  return {id,date:"2026-12-26T15:55:59.000Z",mode:"single",final:true,stadium:"大花火スタジアム",
    teams:{away:"日本",home:"日本"},firstBatTeam:"home",playerTeam:"away",difficulty:"ふつう",
    scores:{away:1,home:0},inningScores:{away:[0,0,1],home:[0,0,0]},inning:3,maxInnings:3,half:"bottom",
    mvp:{team:"away",id:"x"},winner:"away",players:[a,b,c],plays:[],pitches:[]};
}
const topWindow={};
topWindow.top=topWindow;
const create=(db,window=topWindow,phase="gameover",scenario={},show={})=>evaluate(db,window,phase,scenario,show);
async function integration() {
  const {simulateWith,root} = require("./audit-harness");
  const extension = ["pp-records","game-records","report-views"].map(name =>
    fs.readFileSync(path.join(root,name+".js"),"utf8")).join("\n");
  const games=simulateWith(extension,31231,function(){
    const snapshots=[];
    for(const length of [1,3]) {
      modeSelect.value="watch";
      inningsSelect.value=String(length);
      startGame("watch");
      let ticks=0;
      while(gamePhase!=="gameover"&&++ticks<125000){__advanceTime(tickMs);update(tickMs)}
      assert.equal(gamePhase,"gameover");
      snapshots.push(ReportViews.decorate(GameRecords.snapshot()));
    }
    return snapshots;
  });
  const db=memoryDb(), live=create(db), copy=create(memoryDb());
  for (const g of games) {
    const saved=await live.save(g);
    assert.equal(saved.status,"saved",saved.message);
  }
  assert.deepEqual(await copy.restore(await live.backup()),{added:2,skipped:0});
  const replay=JSON.parse(await copy.backup()).games;
  assert.deepEqual(replay,JSON.parse(JSON.stringify(games)));
  for (const mutate of [
    d=>{d.players[0].pp.history=null},
    d=>{d.players[0].pp.items=[{label:"test",count:"<b>",points:1,unit:1}]},
    d=>{d.players[0].bat.runs="<b>"},
    d=>{d.players[0].abilities=null},
    d=>{d.plays[0].before.scores.home="1"},
    d=>{d.plays[0].involved="legacy"},
    d=>{d.plays[0].text=null},
    d=>{d.plays[0].id="bad"},
    d=>{d.pitches[0].inning="<i>"},
    d=>{d.maxInnings=Number.MAX_SAFE_INTEGER}
  ]) {
    const corrupt=structuredClone(replay[0]);
    mutate(corrupt);
    assert.throws(()=>copy.parseBackup(copy.serialize([corrupt])));
  }
  const totals=copy.aggregate(replay);
  for (const p of totals) {
    const appearances=replay.flatMap(g=>g.players.filter(r=>r.team===p.team && r.id===p.playerId));
    assert.equal(p.games,appearances.length);
    assert.equal(p.bat.hits,appearances.reduce((n,r)=>n+r.bat.hits,0));
    assert.equal(p.pp.total,Math.round(appearances.reduce((n,r)=>n+r.pp.total,0)*100)/100);
  }
  assert.equal(totals.reduce((n,p)=>n+p.pp.mvp,0),2);

  // Force every participating winner below zero. The legacy ballot still
  // includes the unused reserves, one of whom must win this fixture.
  const unusual=simulateWith(extension,3,function(){
    modeSelect.value="versus";
    inningsSelect.value="1";
    startGame("versus");
    scores.away=1;
    inningScores.away=[1];
    half="bottom";
    battingTeam="home";
    batterGameRecords.away[selected.away.batters[0].player.id].runs=1;
    for(const entry of selected.away.batters) recordMvpFieldingContribution({fielder:entry.player,error:true});
    const pitcher=getTeamActivePitcher("away");
    Object.assign(ensurePitcherGameRecord("away",pitcher),{outs:3,hitsAllowed:1});
    for(let i=0;i<6;i++) recordMvpFieldingContribution({fielder:pitcher,error:true});
    finishGameEnd();
    const g=ReportViews.decorate(GameRecords.snapshot());
    assert.deepEqual(g.mvp,{team:"away",id:gameMvpResult.playerId,name:gameMvpResult.playerName,unplayed:true,total:0});
    return g;
  });
  const {mvp}=unusual;
  assert.ok(unusual.players.filter(p=>p.team===mvp.team).every(p=>p.pp.raw<0 && p.id!==mvp.id));
  const isolated=create(memoryDb()), element={querySelector:()=>({})};
  const restored=evaluate(memoryDb(),topWindow,"gameover",{}, {}, {createElement:()=>element});
  assert.equal((await isolated.save(unusual)).status,"saved");
  assert.deepEqual(await restored.restore(await isolated.backup()),{added:1,skipped:0});
  const archived=await restored.load(unusual.id);
  assert.deepEqual(archived.mvp,mvp);
  const summary=restored.compact(archived);
  assert.deepEqual(summary.mvp,mvp);
  const roster=restored.aggregate([summary]);
  assert.equal(roster.length,unusual.players.length);
  assert.ok(roster.every(p=>p.games===1 && !p.pp.mvp));
  await restored.mount({replaceChildren(){}});
  assert.ok(element.innerHTML.includes(mvp.name+"（A・未出場）"));
  restored.navigate("previous");
  assert.ok(element.innerHTML.includes(mvp.name+"（未出場）"));
  assert.ok(element.innerHTML.includes('value="MVP"'));
  restored.navigate("previous");
  assert.ok(!element.innerHTML.includes("未出場"));
  for(const patch of [{unplayed:false},{name:" "},{total:1},{team:"home"},
    {id:archived.players.find(p=>p.team===mvp.team).id}]) {
    assert.throws(()=>restored.parseBackup(restored.serialize([{...archived,mvp:{...mvp,...patch}}])));
  }
}
async function main(){
  const db=memoryDb(), player=create(db);
  const g=match();
  for(const excluded of ["practice","pitchPractice","homerDerby","simulation","scenario",""]) {
    assert.equal((await player.save({...g,mode:excluded})).status,"excluded");
  }
  assert.equal((await player.save({...g,final:false})).status,"excluded");
  assert.equal((await create(db,{}).save(g)).status,"excluded");
  assert.equal((await create(db,topWindow,"playing").save(g)).status,"excluded");
  assert.equal((await create(db,topWindow,"gameover",{active:true}).save(g)).status,"excluded");
  assert.equal((await create(db,topWindow,"gameover",{}, {lab:{}}).save(g)).status,"excluded");
  assert.equal(JSON.parse(await player.backup()).games.length,0);

  const saves=await Promise.all([player.save(g),player.save(g)]);
  assert.deepEqual(saves.map(s=>s.status).sort(),["duplicate","saved"]);
  const reload=create(db);
  assert.deepEqual(await reload.load(g.id),g);
  assert.equal((await reload.save(g)).status,"duplicate");
  const r=match("match-2");
  r.stadium="潮風球場";r.stadiumId="shiokaze";
  r.maxInnings=5;r.mode="versus";
  r.players[0].pp.total=2.09;r.players[1].pp.total=-4.67;
  r.players[0].bat={...r.players[0].bat,atBats:4,plateAppearances:5,hits:0,totalBases:0,homeRuns:0,walks:0,sacrificeFlies:1};
  r.players[0].run={...r.players[0].run,steals:0,caught:1};
  r.players[0].pitch.outs=4;r.players[0].pitch.earnedRunsAllowed=1;
  r.players[0].field.errors=1;
  assert.equal((await reload.save(r)).status,"saved");
  const file=await reload.backup();
  const copy=create(memoryDb());
  assert.deepEqual(await copy.restore(file),{added:2,skipped:0});
  const payload=JSON.parse(file);
  payload.games.push(payload.games[0]);
  payload.games[0].players[0].name="差し替え";
  assert.deepEqual(await copy.restore(JSON.stringify(payload)),{added:0,skipped:3});
  assert.equal((await copy.load(g.id)).players[0].name,"同名");
  const legacy=await copy.load(r.id);
  assert.equal(legacy.stadium,"潮風球場");
  assert.equal(legacy.stadiumId,"shiokaze");
  assert.deepEqual(legacy.players,r.players);
  const archived=JSON.parse(await copy.backup()).games;
  assert.equal(archived.length,2);
  const rows=copy.aggregate(archived.concat([archived[0]]));
  assert.equal(rows.length,3);
  const [x,y,z]=rows;
  assert.notEqual(x.id,y.id);
  assert.notEqual(y.id,z.id);
  assert.equal(x.games,2);
  assert.equal(x.bat.avg,1/6);
  assert.equal(x.bat.obp,2/8);
  assert.equal(x.bat.slg,4/6);
  assert.equal(x.bat.ops,2/8+4/6);
  assert.equal(x.pp.total,3.46);
  assert.equal(x.pp.mean,1.73);
  assert.equal(x.pp.best,2.09);
  assert.equal(y.pp.best,-2.15);
  assert.equal(y.pp.total,-6.82);
  assert.equal(x.pp.wpa,-31.2);
  assert.equal(x.pp.special,.5);
  assert.equal(x.pp.mvp,2);
  assert.equal(x.pp.awards,4);
  assert.equal(x.pitch.innings,"4.1");
  assert.equal(x.pitch.whip,18/13);
  assert.equal(x.pitch.era,27/13);
  assert.equal(x.pitch.complete,2);
  assert.equal(x.field.rate,6/7);
  assert.equal(x.run.rate,.5);
  assert.equal(z.bat.avg,null);
  assert.equal(z.pitch.whip,null);
  assert.equal(z.pitch.era,null);
  assert.equal(z.field.rate,null);
  assert.equal(z.run.rate,null);
  assert.equal(copy.aggregate(archived,{control:"cpu"}).length,2);
  assert.equal(copy.aggregate(archived,{mode:"single",level:"ふつう",control:"player"}).length,1);
  assert.equal(copy.aggregate(archived,{innings:"5"})[0].games,1);
  assert.equal(copy.aggregate(archived,{club:x.club}).length,1);
  assert.equal(copy.aggregate(archived,{level:"ふつう"})[0].games,1);
  const year=copy.aggregate(Array.from({length:1000},(_,i)=>match("season-"+i)));
  assert.equal(year[0].pp.total,1370);
  assert.equal(year[0].games,1000);
  assert.equal(year[0].pp.special,250);
  assert.equal(year[0].bat.hits,1000);

  db.quota=true;
  const failure=await player.save(match("quota"));
  assert.equal(failure.status,"error");
  assert.match(failure.message,/容量/);
  assert.equal(JSON.parse(await player.backup()).games.length,2);
  const blocked=create({open(){throw new Error("storage disabled")}});
  assert.equal((await blocked.save(g)).status,"error");
  for (const bad of ["not JSON", '{"__proto__":{}}', JSON.stringify({...payload,version:9}),
    JSON.stringify({...payload,games:[match("additional"),{...g,final:false}]}),
    JSON.stringify({...payload,games:[{...g,scores:{away:9,home:0}}]}),
    JSON.stringify({...payload,games:[{...g,players:[...g.players,g.players[0]]}]})]){
    await assert.rejects(()=>copy.restore(bad));
  }
  assert.equal(JSON.parse(await copy.backup()).games.length,2);
  await integration();
  console.log("Career checks passed: isolated save, exclusion, reload, duplicates, quota abort, import, filters, 1000 fixture games, 2 real games, reserve MVP fixture");
}
main().catch(error=>{console.error(error);process.exitCode=1});
