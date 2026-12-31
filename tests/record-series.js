"use strict";

// CPU exhibition games in isolated Node workers. No browser, IndexedDB or save call.
// node tests/record-series.js --games=1000 --workers=4 --paired=100
const {isMainThread, Worker, parentPort, workerData} = require("node:worker_threads");
const fs = require("node:fs");
const path = require("node:path");
const {simulateWith,root} = require("./audit-harness");

function series(cfg,baseline) {
  let rng;
  const totals={}, control=[], archived=[];
  const inc=(key,n=1)=>totals[key]=(totals[key]||0)+n;
  const sum=(a,f)=>a.reduce((t,x)=>t+(f(x)??0),0);
  const near=(a,b,label)=>assert(Math.abs(a-b)<1e-7,label+" "+a+" ≠ "+b);
  const hits=new Set(["single","double","triple","homer"]);
  const key=(t,id)=>t+":"+id;
  function view(g) {
    const check=s=>{
      const out=ReportViews.page(g,{mode:0,team:g.firstBatTeam,...s});
      assert(!/NaN|Infinity|undefined/.test(out),"invalid report "+JSON.stringify(s));
    };
    for(let tab=0;tab<6;tab++)check({tab});
    check({tab:5,mode:2});
    const person=g.players.findIndex(p=>p.pitch);
    for(const detail of ["pp","history","map"])check({person,detail,map:{view:1}});
    inc("views");
  }
  function verify(g) {
    assert(g.final&&g.mode==="watch");
    assert(g.inning>=g.maxInnings,"game ended before regulation");
    assert.notEqual(g.scores.away,g.scores.home);
    assert.equal(g.winner,g.scores.away>g.scores.home?"away":"home");
    assert.deepEqual(g.players.filter(p=>p.pitch?.win).map(p=>p.team),[g.winner],"winning pitcher");
    assert.deepEqual(g.players.filter(p=>p.pitch?.loss).map(p=>p.team),[g.winner==="away"?"home":"away"],"losing pitcher");
    assert.deepEqual(g.scores,scores);
    assert.equal(g.mvp?.id,gameMvpResult?.playerId);
    assert.equal(g.mvp?.team,gameMvpResult?.team);
    const players=new Map(g.players.map(p=>[key(p.team,p.id),p]));
    assert.equal(players.size,g.players.length);
    const plays=g.plays;
    const pa=plays.filter(p=>p.kind==="pa");
    const pitchIds=new Set();
    const changes=new Map();
    function add(pp) {
      for(const d of pp){
        const k=key(d.team,d.id);
        assert(players.has(k),"PP without player "+k);
        changes.set(k,(changes.get(k)||0)+d.delta);
        near(changes.get(k),d.total,"play PP "+k);
      }
    }
    plays.forEach((a,i)=>{
      assert.equal(a.id,i+1);
      assert.equal(a.runs,a.after.scores[a.team]-a.before.scores[a.team]);
      assert.equal(a.runs,a.scorers?.length||0,"scorer history");
      for(const b of [a.before,a.after]){
        near(b.wp.away+b.wp.home,1,"win probability");
        assert(b.wp.away>=0&&b.wp.away<=1);
      }
      if(a.kind==="pa"){
        assert(players.has(key(a.team,a.batterId)));
        assert(a.code);
        for(const id of a.pitchIds){
          assert(!pitchIds.has(id));
          pitchIds.add(id);
          assert.equal(g.pitches[id-1].playId,a.id);
        }
      }
      if(a.kind==="change")inc("substitutions");
      add(a.pp);
    });
    add(g.finalPP);
    for(const [i,p] of g.pitches.entries()){
      assert.equal(p.id,i+1);
      assert(players.has(key(p.team,p.pitcherId)));
      assert(p.type);
      assert(p.playId==null||pitchIds.has(p.id));
    }
    const official=calculateActivityPointStandings(createGameMvpData({final:true}),{allTeams:true,readOnly:true})
      .filter(p=>players.has(key(p.team,p.playerId)));
    assert.equal(official.length,g.players.length);
    for(const p of g.players){
      const {bat:b,pitch:q,pp:v,team:t,id}=p;
      const at=pa.filter(a=>a.team===t&&a.batterId===id);
      assert.equal(at.length,b.plateAppearances,"PA "+id);
      assert.equal(at.filter(a=>hits.has(a.result)).length,b.hits,"hits "+id);
      assert.equal(at.filter(a=>a.result==="homer").length,b.homeRuns);
      assert.equal(at.filter(a=>a.result==="strikeout").length,b.strikeouts);
      assert.equal(sum(at,a=>a.rbi),b.rbi);
      const runner=plays.filter(a=>a.team===t&&a.runnerId===id);
      assert.equal(runner.filter(a=>a.result==="steal").length,p.run.steals);
      assert.equal(runner.filter(a=>a.result==="caught").length,p.run.caught);
      assert.equal(plays.filter(a=>a.team===t&&a.scorers?.some(r=>r.id===id)).length,p.run.runs);
      if(q){
        const pitches=g.pitches.filter(a=>a.team===t&&a.pitcherId===id);
        assert.equal(pitches.length,q.pitchCount,"pitch count "+id);
        const responsible=plays.filter(a=>a.team!==t).flatMap(a=>a.scorers||[]).filter(r=>r.pitcherId===id);
        assert.equal(responsible.length,q.runsAllowed,"charged runs "+id);
        assert.equal(responsible.filter(r=>r.earned).length,q.earnedRunsAllowed,"earned runs "+id);
        if(!q.started)inc("relievers");
      }
      const k=key(t,id), entry=official[v.rank-1];
      assert(entry && entry.playerId===id&&entry.team===t,"PP order "+k);
      near(v.raw,entry.totalScore,"PP result");
      near(v.batting+v.pitching+v.fielding+v.running,v.basic,"basic");
      near(sum(v.items,a=>a.points),v.basic,"basic detail");
      near(sum(v.bonuses,a=>a.points),v.special,"special");
      near(v.wpa/10,v.wpaScore,"WPA");
      near(v.basic*.6+v.wpaScore*.4+v.special,v.raw,"weighted PP");
      near(changes.get(k)||0,v.total,"PP by play "+k);
      near(sum(v.history,a=>a.delta),v.total,"PP history");
      near(sum(v.history,a=>a.rawDelta),v.raw,"PP raw history");
      for(const a of v.history){
        near(a.basic+a.special,sum(a.details,d=>d.points),"detail history");
        near(a.basic*.6+a.wpaScore*.4+a.special,a.rawDelta,"play formula");
        if(a.playId!=null)assert(plays[a.playId-1].pp.some(x=>x.team===t&&x.id===id&&x.delta===a.delta));
      }
      for(const event of entry.events)assert(event.special<=MVP_CONFIG.special.plateAppearanceCap);
    }
    for(const t of teamIds){
      const offense=g.players.filter(p=>p.team===t),defense=g.players.filter(p=>p.team!==t&&p.pitch);
      const hit=sum(offense,p=>p.bat.hits),hr=sum(offense,p=>p.bat.homeRuns);
      assert.equal(sum(g.inningScores[t],n=>n),g.scores[t],"innings");
      assert.equal(sum(offense,p=>p.run.runs),g.scores[t],"runs");
      assert.equal(sum(defense,p=>p.pitch.runsAllowed),g.scores[t],"runs allowed");
      assert.equal(sum(defense,p=>p.pitch.hitsAllowed),hit,"hits allowed");
      assert.equal(sum(defense,p=>p.pitch.homeRuns),hr,"home runs allowed");
      assert.equal(sum(defense,p=>p.pitch.strikeouts),sum(offense,p=>p.bat.strikeouts),"K");
      inc("runs",g.scores[t]);inc("hits",hit);inc("homers",hr);
      inc("stolen",sum(offense,p=>p.run.steals));inc("caught",sum(offense,p=>p.run.caught));
    }
    inc("games");inc("pa",pa.length);inc("players",g.players.length);inc("pitches",g.pitches.length);
    if(g.inning>g.maxInnings)inc("extras");
    if(g.plays.at(-1)?.tags.includes("サヨナラ"))inc("walkoffs");
  }

  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  const presets=["tigers","dodgers","dendos","allstar","samurai"];
  for(let i=cfg.index;i<(baseline?cfg.paired:cfg.games);i+=cfg.workers){
    const seed=cfg.seed+i;
    const n=[1,2,1,3,1,5,1,2,7,3,1,1,9,1,2,1,3,1,1,1][i%20];
    const a=1+i%5, b=1+Math.floor(i/5)%5;
    const teamA=presets[(i+Math.floor(i/5))%5], teamB=presets[(i+Math.floor(i/3))%5];
    try{
      rng=seed;
      modeSelect.value="watch";inningsSelect.value=String(n);
      firstBatSelect.value=i%2?"home":"away";
      awayPresetSelect.value=teamA;homePresetSelect.value=teamB;
      applyTeamPresetMenuSelection("away",teamA);
      applyTeamPresetMenuSelection("home",teamB);
      cpuAI.configure({away:a,home:b});
      startGame("watch");
      assert.equal(gamePhase,"playing");assert.equal(maxInnings,n);
      inc("length"+n);inc("level"+a);inc("level"+b);
      let ticks=0;
      while(gamePhase!=="gameover"){
        if(++ticks>180000*Math.max(1,n/3))throw Error("timeout "+gamePhase);
        if(!baseline&&i<cfg.paired&&(ticks===1||ticks%1600===0)){
          const before=rng;
          view(GameRecords.snapshot());
          assert.equal(before,rng,"reading results consumed RNG");
        }
        __advanceTime(tickMs);
        update(tickMs);
      }
      if(i<cfg.paired)control.push(JSON.stringify({rng,scores,inning,half,inningScores,batterGameRecords,
        pitcherGameRecords,mvpGameRecords,gameMvpResult}));
      if(baseline)continue;
      const final=ReportViews.decorate(GameRecords.snapshot());
      const saved=CareerStats.parseBackup(CareerStats.serialize([final]))[0];
      assert.equal(JSON.stringify(ReportViews.decorate(GameRecords.snapshot())),JSON.stringify(saved),"save roundtrip");
      verify(saved);
      if(i<cfg.paired)view(saved);
      archived.push(CareerStats.compact(saved));
    }catch(error){
      throw new Error([seed,i,n,a,b,teamA,teamB,inning,half].join(" ")+"\n"+error.stack);
    }
  }
  if(!baseline&&archived.length){
    const rows=CareerStats.aggregate([...archived,archived[0]]);
    assert.equal(sum(rows,p=>p.games),totals.players);
    assert.equal(sum(rows,p=>p.bat.hits),totals.hits);
    assert.equal(sum(rows,p=>p.run.runs),totals.runs);
    assert.equal(sum(rows,p=>p.pitch.pitchCount),totals.pitches);
    near(sum(rows,p=>p.pp.total),sum(archived,g=>sum(g.players,p=>p.pp.total)),"career PP");
    inc("pairs",control.length);
  }
  return {control,totals};
}

function shard(cfg) {
  const extension=["pp-records","game-records","report-views","career-stats"]
    .map(name=>fs.readFileSync(path.join(root,name+".js"),"utf8")).join("\n");
  const expected=simulateWith(extension,42,series,cfg,true);
  const result=simulateWith(extension,42,series,cfg,false);
  result.control.forEach((r,j)=>{
    if(r!==expected.control[j])throw Error("view altered game at seed "+(cfg.seed+cfg.index+j*cfg.workers));
  });
  return result.totals;
}

if(isMainThread){
  const options=Object.fromEntries(process.argv.slice(2).map(p=>p.replace(/^--/,"").split("=")));
  const games=Number(options.games||100);
  const workers=Number(options.workers||Math.min(4,games));
  const paired=Number(options.paired??Math.min(10,games));
  const seed=Number(options.seed||712000);
  if(![games,workers,seed,paired].every(Number.isSafeInteger)||games<1||paired<0||paired>games||workers<1||workers>8)throw Error("invalid options");
  const jobs=Array.from({length:workers},(_,index)=>({games,workers,paired,seed,index}));
  const pending=jobs.map(c=>new Promise((resolve,reject)=>{
    const worker=new Worker(__filename,{workerData:c});
    let totals;
    worker.on("message",data=>{totals=data});
    worker.on("error",reject);
    worker.on("exit",code=>code||!totals?reject(Error("worker stopped")):resolve(totals));
  }));
  Promise.all(pending).then(parts=>{
    const totals={};
    for(const part of parts)for(const [k,v] of Object.entries(part))totals[k]=(totals[k]||0)+v;
    console.log("Record games passed",seed,JSON.stringify(totals));
  }).catch(e=>{console.error(e);process.exitCode=1;});
}else parentPort.postMessage(shard(workerData));
