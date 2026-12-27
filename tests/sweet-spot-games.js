"use strict";
const fs=require("node:fs"),path=require("node:path");
const {simulateWith,root}=require("./audit-harness");
const ext=['const FieldMotion={pt:(x,y)=>({x,y}),tracker:()=>({})};',
  ...["field-scene","pp-records","game-records"].map(k=>fs.readFileSync(path.join(root,k+".js"),"utf8"))].join("\n");
function games(number){
  let rng;
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  const presets=["tigers","dodgers","dendos","allstar","samurai"],rows=[];
  for(let i=0;i<number;i++){
    const seed=71000+i,level=1+(i%5);
    rng=seed;
    modeSelect.value="watch";inningsSelect.value="3";
    firstBatSelect.value=i%2?"home":"away";
    awayPresetSelect.value=presets[(i+Math.floor(i/5))%5];
    homePresetSelect.value=presets[(i+1+Math.floor(i/10))%5];
    for(const side of ["away","home"])applyTeamPresetMenuSelection(side,side==="home"?homePresetSelect.value:awayPresetSelect.value);
    cpuAI.configure({away:level,home:level});
    startGame("watch");
    assert.equal(maxInnings,3);
    let ticks=0;
    while(gamePhase!=="gameover"){
      if(++ticks>180000)throw Error("timeout "+seed);
      __advanceTime(tickMs);update(tickMs);
    }
    const g=GameRecords.snapshot();
    assert(g.final&&g.mvp);
    assert.deepEqual(g.scores,scores);
    const t={seed,level,seconds:ticks*tickMs/1000,...g.scores};
    for(const key of "plateAppearances atBats hits homeRuns totalBases walks hbp strikeouts sacrificeFlies".split(" "))
      t[key]=g.players.reduce((sum,p)=>sum+(p.bat?.[key]??0),0);
    assert(t.hits<=t.atBats&&t.plateAppearances>=t.atBats);
    rows.push(t);
  }
  return rows;
}
const rows=simulateWith(ext,42,games,Number(process.argv[2]||100));
if(process.argv[3])fs.writeFileSync(process.argv[3],JSON.stringify(rows));
const sum=k=>rows.reduce((s,r)=>s+r[k],0);
console.log({games:rows.length,avg:sum("hits")/sum("atBats"),runs:(sum("away")+sum("home"))/rows.length,hr:sum("homeRuns")});
