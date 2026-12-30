"use strict";
const {simulate,assert,path,fs,raw}=require("./engine");
const fixed=require("../stage4h1/cases");
// Replay the exact H.1 generators. Add read-only observation between engine ticks.
function observe(p,h){
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),pos=getDefenseFielderSimulationPosition;
  const changes=[],stats={},original=p.chosenFielder?.role;
  let lead,glove,backup=false,eta,attempt,late=false,miss,covered=false;
  const {home}=defenseField.bases,edge=b=>Math.hypot((b.x-home.x)*.92,b.y-home.y)-1340;
  const landing=Math.round(edge(h.target)),end=p.livePath?Math.round(edge(p.livePath.end)):null;
  const input=JSON.stringify([currentStadiumId,h.target,h.ballTime,h.launchAngleDegrees,h.exitSpeedKmh,h.direction,h.power,h.maxHeight,p.livePath?.end,
    p.fielders.map(f=>[f.role,f.speed,f.arm,f.fielding,f.x]),p.baseRunners.map(r=>[r.startBase,r.run]),count.outs]);
  for(const f of p.fielders)stats[f.role]={min:9999,move:0,last:pos(f)};
  function step(t){
    if(p.errorRecovery)miss=p.errorRecovery.type;
    if(p.unifiedCircleCatchComplete||p.clearedFence||!p.active)return;
    const c=p.coverage;
    if(!c)return;
    if(p.gloveRead)glove=p.gloveRead.role;
    if(lead!==c.primary){
      lead=c.primary;changes.push([lead,+t.toFixed(3),p.infieldRead?.reason||c.stage]);
    }
    if(c.cover.second)covered=true;
    if(c.secondary&&outfielderRoles.includes(c.secondary))backup=true;
    if(p.infieldRead?.eta!=null)eta??=p.infieldRead.eta;
    if(p.infieldRead?.reach)attempt=p.infieldRead.reach.role;
    if(!p.livePath||p.errorRecovery)return;
    const b=liveBallPoint(h,p.livePath,t),low=liveBallHeight(h,p.livePath,t)<=p.livePath.reach;
    for(const f of p.fielders){
      const s=stats[f.role],a=pos(f),d=dist(a,s.last);
      if(d>getFielderSpeed(f)*tickMs/1000+.02)late=true;
      s.move+=d;s.last=a;
      if(s.move>1)s.first??=+t.toFixed(3);
      if(!low)continue;
      s.min=Math.min(s.min,dist(a,b));
      if(isInfielderRole(f.role)&&edge(b)<160&&dist(f,b)<getFielderRunDistance(f,t)+getFielderCatchRangeRadius(f,h)+ball.radius)
        s.chance=true;
    }
  }
  function finish(){
    for(const s of Object.values(stats)){delete s.last;s.min=Math.round(s.min);s.move=Math.round(s.move)}
    const v=p.catchVisual,secure=p.unifiedCircleCatchComplete?p.chosenFielder?.role:null;
    return {input,original,landing,end,kind:h.isBunt?"bunt":h.isGrounder?"ground":h.isLiner?"liner":"fly",speed:h.exitSpeedKmh,angle:h.launchAngleDegrees,x:h.direction.x,
      lead:changes[0]?.[0],changes,backup,covered,eta,attempt,glove,late,miss,stats,secure,shock:p.hardImpact?.kind,
      time:v?.startTime,air:!!v?.caughtInAir&&!miss,role:v?.fielderRole,clear:!!p.clearedFence,
      far:!!v&&Math.hypot(v.fromX-v.point.x,v.shadowY-v.point.y)>v.catchRadius+ball.radius+.01};
  }
  return {step,finish};
}
function setupReplay(sample){
  const {lv,away,home}=sample;
  awayPresetSelect.value=away;homePresetSelect.value=home;
  applyTeamPresetMenuSelection("away",away);applyTeamPresetMenuSelection("home",home);
  cpuAI.configure({away:lv,home:lv});startGame("watch");gameShow?.reset();
  battingTeam=sample.battingTeam;activeBatter=sample.activeBatter;count.outs=sample.outs;
  bases=sample.bases;inning=sample.inning;half=sample.half;Object.assign(scores,sample.scores);
}
function run(stage,source,n){
  let code=fixed.toString().replace("play({n})","play({n,samples})")
    .replace("const start=new Map","const logger=observe(p,h);\n    const start=new Map")
    .replace("if(!p.catchVisual)for","logger.step(t);if(!p.catchVisual)for")
    .replace("result.push({i,input,initial,","result.push({trace:logger.finish(),i,input,initial,");
  let samples;
  if(source==="cpu"){
    samples=JSON.parse(fs.readFileSync(path.join(raw,"cpu.json"),"utf8")).slice(0,n);
    n=samples.length;
    code=code.slice(0,code.indexOf("    const seed="))+`
    const sample=samples[i],{lv,outs,grade:q,rng:seed}=sample;
    gameClock.sampled=clock+=600;
    setupReplay(sample);
    const getLine=getDefensiveLineup;
    getDefensiveLineup=()=>sample.line.map(f=>({...f,y:f.y-(isTemporaryInfielderRole(f.role)?(defenseField.bases.first.y*.48+defenseField.bases.second.y*.52+70)-infielderStartPoint(f.role).y:0)}));
    rng=seed;record="";
    const build=buildBattedBall;
    buildBattedBall=()=>{rng=sample.afterBuild;return sample.flight};
    startDefensePlay(...sample.args);
    buildBattedBall=build;
    getDefensiveLineup=getLine;
    const {battedBall:b}=defenseState;
    assert.equal(JSON.stringify([b.direction,b.launchAngleDegrees,b.exitSpeedKmh,b.power,b.isBunt,b.target,b.ballTime]),JSON.stringify(sample.ball),"CPU input "+i);
    rng=sample.post;
    const input=JSON.stringify(sample.ball),run=activeBatter.run,fielding=sample.line.find(f=>f.role==="SS").fielding,
      arm=sample.line.find(f=>f.role==="SS").arm,power=activeBatter.power,angle=b.launchAngleDegrees,x=b.direction.x,bunt=b.isBunt,
      mask=bags.reduce((v,k,j)=>v+(sample.bases[k]?1<<j:0),0);
`+code.slice(code.indexOf("    const p=defenseState"));
  }
  const fn=new Function("args",observe+"\n"+setupReplay+"\n"+code+"\nreturn play(args)");
  return simulate(stage,fn,{n,samples});
}
if(require.main===module){
  const [stage="A",source="fixed",n="1600",name=stage]=process.argv.slice(2);
  const start=Date.now(),rows=run(stage,source,+n);
  fs.writeFileSync(path.join(raw,name+"-"+source+".json"),JSON.stringify(rows));
  console.log(stage,source,rows.length,Date.now()-start,rows.filter(x=>["single","double","triple","homer"].includes(x.record)).length);
}
module.exports={observe,run};
