"use strict";
const fs=require("fs"),path=require("path"),cp=require("child_process"),assert=require("assert/strict");
const {isMainThread,Worker,workerData}=require("worker_threads");
const {root}=require("../audit-harness");
const dir=path.join(root,"backups/stage4i1");
const base="cf8ec55ac56e43a89099ed4f5238c5319aac5a49";
const read=(f,old)=> (old?cp.execFileSync("git",["show",base+":"+f],{cwd:root,encoding:"utf8",maxBuffer:4e6}):fs.readFileSync(path.join(root,f),"utf8")).replaceAll("\r","");
function league({start,n,innings,parks}){
  const clubs=["tigers","dodgers","samurai","allstar"], games=[];
  let g,turn,last,c,play,rng,now,iw=false;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  const swing=resolveSwingResult,begin=startDefensePlay,pa=recordBatterPlateAppearance,pass=declareIntentionalWalk,roll=startFairBattedBallFoulPlay;
  resolveSwingResult=(v,...args)=>{
    const res=swing(v,...args),b=v.impact,t=v.swingTiming;
    c={grade:getSwingExecutionGrade(v)?.rank,z:v.zoneDistanceRate,part:b?.region,u:b?(b.t-b.start)/(b.end-b.start):null,
       dt:t?.error,depth:v.barrelScore,timing:v.timingScore,edge:t?.edge,q:res.battedProfile?.unifiedQuality,perfect:res.battedProfile?.crisp};
    return res;
  };
  tracePitch=(r,d,p,label,profile)=>{
    last={...r,course:p?.course,avoid:p?.duel?.avoid,bait:p?.tempt,guess:d?.guessed,delta:d?.v-d?.previous,extra:d?.paceError,
      error:p?.controlError,fault:p?.missType,projected:p?.predicted?.x,
      plannedZone:p?.predicted && isBallTouchingHomePlate(p.predicted.x,field.plateY,ball.radius),
      x:ball.plateCrossingX==null?null:ball.plateCrossingX-field.plateX,aim:p?.aim?.x,
      label,line:label===hitLabels.lineLiner,cause:profile?.foulCause,c};
    turn.p.push(last);c=null;play=null;
  };
  const live=resolveLiveContact;
  resolveLiveContact=(t,...args)=>{
    const caught=live(t,...args),d=defenseState;
    if(last&&!last.past&&!caught&&t<d.livePath.wallTime&&!d.errorRecovery){
      const depth=getFenceDistance(liveBallPoint(d.battedBall,d.livePath,t));
      if(depth>1200&&d.fielders.filter(f=>outfielderRoles.includes(f.role))
          .every(f=>getFenceDistance(getDefenseFielderSimulationPosition(f))<depth))last.past=true;
    }
    return caught;
  };
  startFairBattedBallFoulPlay=(...a)=>{if(last)last.rolled=true;return roll(...a)};
  startDefensePlay=(...a)=>{
    begin(...a);play=defenseState;
    const h=play.battedBall;
    if(last&&h)Object.assign(last,{speed:h.exitSpeedKmh,angle:h.launchAngleDegrees,dist:h.flightDistanceMeters,tr:h.trajectory});
  };
  declareIntentionalWalk=()=>{iw=true;pass();iw=false};
  recordBatterPlateAppearance=(result,...a)=>{
    if(iw){last={iw:true};turn.p.push(last)}
    if(last){
      last.result=result;
      if(play){last.wall=!!(play.wallContactTime&&play.battedBall?.wallHit);last.inf=isInfielderRole(play.chosenFielder?.role)}
    }
    return pa(result,...a);
  };
  function change(){turn={team:battingTeam,inn:inning,at:now,p:[],initial:scores[battingTeam]};g.turns.push(turn)}
  for(let i=start;i<start+n;i++){
    const lv=1+i%5,match=Math.floor(i/5)%12,away=clubs[match%4],home=clubs[(match%4+1+Math.floor(match/4))%4];
    rng=321745+i*9391;gameClock.sampled=now=10000;
    g={i,lv,away,home,turns:[]};last=c=play=null;
    const park=parks?["fireworks","hyperOcean","riverside","spaceStadium","nextDome"][i%5]:"fireworks";
    modeSelect.value="watch";inningsSelect.value=String(innings);firstBatSelect.value="away";stadiumSelect.value=park;
    awayPresetSelect.value=away;homePresetSelect.value=home;
    applyTeamPresetMenuSelection("away",away);applyTeamPresetMenuSelection("home",home);
    cpuAI.configure({away:lv,home:lv});startGame("watch");change();
    assert.equal(getCurrentStadium().id,park);
    assert.equal(maxInnings,+innings);
    for(let j=1;gamePhase!=="gameover";j++){
      assert(j<500000,"stall "+i);
      gameClock.sampled=now=Math.round((10000+j*tickMs)*1e6)/1e6;update(tickMs);
      if(parks){
        assert(count.outs>=0&&count.outs<=3);
        if(ball.inPitch)assert(Number.isFinite(ball.x+ball.y));
      }
      if(turn.team!==battingTeam||gamePhase==="gameover"){
        turn.sec=(now-turn.at)/1000;turn.runs=scores[turn.team]-turn.initial;
        if(gamePhase!=="gameover"){last=c=play=null;change()}
      }
    }
    g.sec=(now-10000)/1000;g.scores={...scores};g.rng=rng;
    g.records=teamIds.map(t=>[batterGameRecords[t],pitcherGameRecords[t]]);
    g.records=JSON.parse(JSON.stringify(g.records));games.push(g);
  }
  return games;
}
function run(cfg){
  const env=new Function("require","__dirname","module",read("tests/audit-harness.js")+"\nreturn createEnvironment(42);")(require,path.join(root,"tests"),{});
  const old=cfg.stage==="A"||cfg.stage==="naive";
  let script=read("script.js",old);
  if(cfg.stage==="naive")script=script.replace("checkCountEnd();\n  scheduleNextComputerPitchAfterJudgment();",'checkCountEnd();\n  scheduleNextComputerPitchAfterJudgment((kind==="ball"||kind==="strike")&&(count.balls||count.strikes)?1400:2000);');
  if(cfg.stage!=="final")script=script.replace("watchDelay: 1400","watchDelay: 2000");
  if(["R","S","P"].includes(cfg.stage)){
    script=script.replace("protectFrom: .35, protectTo: .76","protectFrom: .55, protectTo: .91")
      .replace(/  if\(gameClock.sampled!=null && gameMode==="watch"\).*\n/,"");
    const [f,r,l]={R:[.65,.11,.85],S:[.55,.075,.48],P:[.60,.09,.68]}[cfg.stage];
    script=script.replace(/foulCutI: [\d.]+, lossI: [\d.]+, restraint: [\d.]+/,"foulCutI: "+f+", lossI: "+r+", restraint: "+l);
  }
  const cpu=read("cpu-ai.js",old).replace("const logbook=history[battingTeam];","tracePitch(rec,swing?.decision,completedPitch,traceLabel,traceProfile);const logbook=history[battingTeam];")
    .replace("function finish(kind,diff,dir)","function finish(kind,diff,dir,traceLabel,traceProfile)")
    .replace("completedPitch={purpose,","completedPitch={aim:plan.aim,duel:plan.duel,tempt:plan.tempt,purpose,");
  script=script.replace("cpuAI?.finish(kind, timeDiff, hitDirection);","cpuAI?.finish(kind, timeDiff, hitDirection,label,battedProfile);");
  let strategy=read("cpu-strategy.js",old);
  if(["R","S","P"].includes(cfg.stage))strategy=strategy.replace("const scale=first?clip(rawChase/attackPlan.firstScale):1;","const scale=1;").replace("earlySlow:.28","earlySlow:0");
  const adapter=["R","S","P"].includes(cfg.stage)?cpu.replace('gameMode==="watch" ? Math.round(elapsed/tickMs)*tickMs : elapsed','elapsed'):cpu;
  const src=[script,strategy,adapter,"let tracePitch;"].join("\n");
  return new Function(...Object.keys(env),"assert","cfg",src+"\nreturn ("+league+")(cfg)")(...Object.values(env),assert,cfg);
}
if(!isMainThread){
  const games=run(workerData);
  fs.writeFileSync(workerData.out,games.map(g=>JSON.stringify(g)).join("\n")+"\n");
}else if(require.main===module){
  fs.mkdirSync(dir,{recursive:true});
  const [stage="A",n="600",threads="5",innings="3",offset="0"]=process.argv.slice(2);
  const jobs=[];
  for(let j=0;j<Math.min(+threads,+n);j++){
    const size=Math.ceil(n/threads),start=j*size;if(start>=n)break;
    const out=path.join(dir,stage+"-"+innings+"-"+(+offset+start)+".jsonl");
    jobs.push(new Promise((resolve,reject)=>{
      const w=new Worker(__filename,{workerData:{stage,start:start+(+offset),n:Math.min(size,n-start),out,innings}});
      w.on("error",reject);w.on("exit",x=>x?reject(x):resolve(out));
    }));
  }
  Promise.all(jobs).then(files=>{
    const out=path.join(dir,stage+"-"+innings+".jsonl");
    fs.writeFileSync(out,"");for(const f of files){fs.appendFileSync(out,fs.readFileSync(f));fs.unlinkSync(f)}
    console.log(stage,n,out);
  });
}
module.exports=run;
