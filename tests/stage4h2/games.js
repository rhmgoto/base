"use strict";
const {simulate,fs,raw,path}=require("./engine");
function league({n,collect}){
  const replay=[],games=[],clubs=["tigers","dodgers","samurai","allstar"];
  let rng,lv,away,home,grade,play,stats;
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  let flight,afterBuild;
  const build=buildBattedBall;
  if(collect)buildBattedBall=(...args)=>{
    const b=build(...args);
    flight=structuredClone(b);afterBuild=rng;return b;
  };
  const swing=resolveSwingResult,begin=startDefensePlay,pa=recordBatterPlateAppearance;
  resolveSwingResult=(c,...rest)=>{grade=getSwingExecutionGrade(c)?.rank;return swing(c,...rest)};
  startDefensePlay=(...args)=>{
    const entry=collect&&JSON.stringify({rng,lv,away,home,grade,args,bases,outs:count.outs,battingTeam,activeBatter,inning,half,scores});
    begin(...args);grade=null;
    const p=defenseState,h=p.battedBall;
    if(!h||h.isFoulBall||p.foulPlay||!p.active)return;
    if(collect)replay.push({...JSON.parse(entry),flight,afterBuild,line:p.fielders.map(({role,x,y,speed,arm,fielding,id,name})=>({role,x,y,speed,arm,fielding,id,name})),
      ball:[h.direction,h.launchAngleDegrees,h.exitSpeedKmh,h.power,h.isBunt,h.target,h.ballTime],post:rng});
    play=p;play.startOuts=count.outs;
  };
  recordBatterPlateAppearance=(kind,...rest)=>{
    if(kind==="fielderChoice")stats.fc++;
    if(kind==="error")stats.errors++;
    if(play){
      const p=play,r=p.runner;
      const role=p.chosenFielder?.role;
      if(kind==="single"&&isInfielderRole(role))stats.infield++;
      if(p.battedBall.isBunt&&p.baseRunners.length&&p.startOuts<2)stats.bunts++;
      if(p.completedThrowOuts?.length>=2||count.outs-p.startOuts>=2)stats.dp++;
      if(p.completedThrowOuts?.some(o=>o.runner===r&&["second","third","home"].includes(o.targetBase)))stats.extraOut++;
      if(p.baseRunners.some(r=>r.tagUp))stats.tag++;
      if(p.wallContactTime && p.battedBall.wallHit){stats.wall++;if(p.touched2)stats.second++}
      play=null;
    }
    return pa(kind,...rest);
  };
  for(let i=0;i<n;i++){
    play=null;stats={i,infield:0,bunts:0,dp:0,extraOut:0,fc:0,errors:0,tag:0,wall:0,second:0};
    rng=321745+i*9391;lv=i%5+1;
    away=clubs[i%4];home=clubs[(i+1+Math.floor(i/4)%3)%4];
    modeSelect.value="watch";inningsSelect.value="3";firstBatSelect.value="away";stadiumSelect.value="fireworks";
    awayPresetSelect.value=away;homePresetSelect.value=home;
    applyTeamPresetMenuSelection("away",away);applyTeamPresetMenuSelection("home",home);
    cpuAI.configure({away:lv,home:lv});startGame("watch");
    for(let j=0;gamePhase!=="gameover";j++){
      assert(j<200000,"stall "+i+" "+gamePhase);
      __advanceTime(tickMs);update(tickMs);
      if(play&&play.wallContactTime&&!play.runner.isOut&&getDefenseRunnerCompletedBaseIndex(play.runner)>=2)play.touched2=true;
    }
    const rows=teamIds.flatMap(t=>Object.values(batterGameRecords[t]));
    for(const k of ["atBats","hits","doubles","triples","homeRuns","sacrificeBunts","sacrificeFlies","strikeouts"])stats[k]=rows.reduce((n,r)=>n+(r[k]||0),0);
    games.push({...stats,lv,away,home,runs:scores.away+scores.home});
  }
  return {games,replay};
}
const [stage="A",n=60]=process.argv.slice(2);
const {games,replay}=simulate(stage,league,{n:+n,collect:stage==="A"});
fs.writeFileSync(path.join(raw,stage+"-games.json"),JSON.stringify(games));
if(stage==="A")fs.writeFileSync(path.join(raw,"cpu.json"),JSON.stringify(replay));
console.log(games.length,replay.length,games[0]);
