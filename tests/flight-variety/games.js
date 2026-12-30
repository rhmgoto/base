'use strict';
// node tests/flight-variety/games.js [before|after] [games] [first seed index]
const {root}=require('../audit-harness');
const {simulate}=require('../audit35/engine');
const fs=require('node:fs'),path=require('node:path');
const [stage='after', n='240', start='0']=process.argv.slice(2);
if(!['before','after'].includes(stage) || !Number.isSafeInteger(+n) || +n<1 || !Number.isSafeInteger(+start) || +start<0)
  throw Error('Expected before|after, game count, first seed index');
const original=()=>require('node:child_process').execFileSync('git',['show','a34f94d:script.js'],
  {cwd:root,maxBuffer:8e6,encoding:'utf8'});

function league({n,start}){
  const balls=[],games=[],samples={},clubs=['tigers','dodgers','samurai','allstar'];
  let rng,lv,away,home,play,stats;
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  const begin=startDefensePlay,pa=recordBatterPlateAppearance,resolve=resolveLiveContact;
  resolveLiveContact=(t,...args)=>{
    const d=defenseState,h=d.battedBall,path=d.livePath;
    const caught=resolve(t,...args);
    if(!caught && !d.errorRecovery && h.isLiner && t>=path.groundTime && !d.surfaceContact && !d.checkedLanding){
      d.checkedLanding=true;
      const near=d.fielders.filter(f=>outfielderRoles.includes(f.role)).map(getDefenseFielderSimulationPosition)
        .sort((a,b)=>Math.hypot(a.x-h.target.x,a.y-h.target.y)-Math.hypot(b.x-h.target.x,b.y-h.target.y))[0];
      d.inFront=near && getFenceDistance(near)>getFenceDistance(h.target) && getFenceDistance(h.target)>900;
    }
    return caught;
  };
  startDefensePlay=(...args)=>{
    const seed=rng;
    begin(...args);
    play=defenseState.active && !defenseState.foulPlay ? defenseState : null;
    if(play)play.sample={seed,args,batter:activeBatter,away,home,battingTeam,lv};
  };
  recordBatterPlateAppearance=(kind,...rest)=>{
    if(play){
      const h=play.battedBall,f=play.livePath?.fence;
      const ref=getOutfieldScale()!==1 ? getPolylineFenceIntersection(h.origin,h.direction,getActiveFencePolyline(1)) : f;
      const margin=f && (h.heightAtFence-f.fenceHeight)*getMetersPerBattedBallFieldUnit({direction:h.direction,fenceTravelDistance:ref?.travelDistance ?? f.travelDistance});
      if(h.fenceOver && !h.domeRule)assert(margin>0);
      if(h.wallHit)assert(margin<=1e-6);
      if(h.wallHit||h.fenceOver){
        const t=play.livePath.wallTime;
        const at=liveBallHeight(h,play.livePath,t);
        assert(Math.abs(at-h.heightAtFence)<.01,"fence crossing height");
      }
      const sample=h.fenceOver ? (margin<1 && h.isLiner ? "liner" : margin<1 && h.launchAngleDegrees>=35 ? "loft" :
        margin>10 && h.flightDistanceMeters>=140 ? "big" : null)
        : play.inFront && kind==="single" && h.flightDistanceMeters>=55 && h.battedProfile?.driveArc?.dip>.6 ? "dip"
        : play.wallContactTime && h.wallHit && margin>-1 ? "wall" : null;
      if(sample && !samples[sample])samples[sample]=structuredClone(play.sample);
      balls.push({game:stats.i,kind,angle:h.launchAngleDegrees,speed:h.exitSpeedKmh,dist:h.flightDistanceMeters,
        apex:h.maxHeightMeters,time:h.ballTime,margin,liner:h.isLiner,front:!!play.inFront,wall:!!(play.wallContactTime && h.wallHit),
        over:h.fenceOver});
      play=null;
    }
    return pa(kind,...rest);
  };
  for(let i=start;i<start+n;i++){
    play=null;stats={i};
    rng=321745+i*9391;lv=i%5+1;
    away=clubs[i%4];home=clubs[(i+1+Math.floor(i/4)%3)%4];
    modeSelect.value="watch";inningsSelect.value="3";firstBatSelect.value="away";stadiumSelect.value="fireworks";
    awayPresetSelect.value=away;homePresetSelect.value=home;
    applyTeamPresetMenuSelection("away",away);applyTeamPresetMenuSelection("home",home);
    cpuAI.configure({away:lv,home:lv});startGame("watch");
    for(let j=0;gamePhase!=="gameover";j++){
      assert(j<200000,"stall "+i+" "+gamePhase);
      __advanceTime(tickMs);update(tickMs);
    }
    const rows=teamIds.flatMap(t=>Object.values(batterGameRecords[t]));
    for(const k of ["atBats","hits","doubles","triples","homeRuns","sacrificeBunts","sacrificeFlies","strikeouts"])stats[k]=rows.reduce((n,r)=>n+(r[k]||0),0);
    games.push({...stats,lv,away,home,runs:scores.away+scores.home});
  }
  return {games,balls,samples};
}
const data=simulate('',league,{n:+n,start:+start},stage==='before'?original:undefined);
const dir=path.join(root,'backups/flight-variety');
fs.mkdirSync(dir,{recursive:true});
fs.writeFileSync(path.join(dir,stage+'-'+start+'.json'),JSON.stringify(data));
const sum=k=>data.games.reduce((n,g)=>n+g[k],0);
const hr=data.balls.filter(b=>b.kind==='homer' && b.over);
const near=hr.filter(b=>b.margin<=2);
const wall=data.balls.filter(b=>b.wall);
console.log(stage,start,{
  games:data.games.length,avg:(sum("hits")/sum("atBats")).toFixed(3),runs:sum("runs"),
  homeRuns:sum("homeRuns"),over:hr.length,liner:hr.filter(b=>b.liner).length,
  near:near.length,highNear:near.filter(b=>b.angle>=35).length,big:hr.filter(b=>b.dist>=140).length,
  wall:wall.length,linerWall:wall.filter(b=>b.liner).length,
  front:data.balls.filter(b=>b.kind==="single" && b.liner && b.front && b.angle<22 && b.dist>=45 && b.dist<=75).length
});
