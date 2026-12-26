// Headless watch games. Run the production rules without rendering.
const {simulate} = require("./audit-harness");
const config=Object.fromEntries(process.argv.slice(2).map(s=>s.replace(/^--/,"").split("=")));
function run(cfg) {
  const games=+(cfg.games??20),seed=+(cfg.seed??2312);
  assert(Number.isInteger(seed));
  if(cfg.order)assert(["away","home","swap"].includes(cfg.order));
  if(cfg.style)assert(["speed","power","contact","defense"].includes(cfg.style));
  if(cfg.learn)assert(["on","off"].includes(cfg.learn));
  const levels=[+(cfg.a||2),+(cfg.b||2)], innings=+(cfg.innings||3);
  assert(games>0 && Number.isInteger(games));
  assert(levels.every(n=>n>=1&&n<=5&&Number.isInteger(n)));
  assert([1,2,3,5,9].includes(innings));
  const board={away:{},home:{}}, histogram={}, calls={}, distribution={}, pitchMap={};
  const counts={winsA:0,winsB:0,ties:0,first:0,last:0,shutout:0,margin1:0,comeback:0,seconds:0};
  const ai=typeof cpuAI==="undefined"?null:cpuAI;
  const plus=(obj,k,n=1)=>obj[k]=(obj[k]||0)+n;
  const bins=(key,value)=>plus(histogram,key+"_"+value);
  const teams=[cfg.teamA||"tigers",cfg.teamB||"dodgers"];
  const observed={},plays=[],costs={};
  const fields=["sacrificeBunts","sacrificeFlies","atBats","hits","doubles","triples","homeRuns","strikeouts","walks","groundedIntoDoublePlays","errorsReached"];
  let rng,prior,defense,error,relay,cross,flight,abType,attempt,targets,orig;
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  const steal=recordMvpStealResult;
  recordMvpStealResult=function(runner,out,before){
    const s=board[battingTeam];plus(s,"steals");if(!out)plus(s,"stolen");
    return steal(runner,out,before);
  };
  const pa=recordBatterPlateAppearance;
  recordBatterPlateAppearance=function(type,...args) {
    plus(board[battingTeam],"pa");
    if(abType)plus(abType,"pa_"+type);
    return pa(type,...args);
  };
  const endPitch=finishPitch;
  finishPitch=function(label,kind,...rest) {
    const s=board[battingTeam], pitcher=fieldingTeam();
    const type=currentPitchType, k=count.balls+"-"+count.strikes;
    const b=pitchMap[type]??={};abType=b;
    const strike=kind==="strike"||kind==="foul"||kind==="hit"||kind==="out", swing=swingState.didSwingThisPitch||kind==="hit"||kind==="foul";
    const zone=ball.touchedPlate||isBallInStrikeZone(),miss=swing&&kind==="strike";
    plus(s,"hbp",+(kind==="hbp"));
    plus(s,"bunts",+(swingState.type==="bunt"&&swing));
    const meter=getPitcherStaminaPercent(activePitcher);
    plus(calls,k+"_"+type);
    plus(s,"pitches");plus(s,"kmh",currentPitchSpeedKmh||0);plus(s,type);
    plus(s,"strikes",+strike);plus(s,"swings",+swing);plus(s,"misses",+miss);
    plus(s,"outside",+!zone);plus(s,"chase",+(!zone&&swing));plus(s,"fouls",+(kind==="foul"));
    plus(s,"first",+(k==="0-0"));plus(s,"firstK",+(k==="0-0"&&strike));
    plus(s,"mistake",+!!ball.staminaMistake);plus(s,"tired",+(meter<.5));
    if(meter<.5)plus(s,"tiredMistakes",+!!ball.staminaMistake);
    plus(b,"pitches");plus(b,"swing",+swing);plus(b,"miss",+miss);plus(b,"zone",+zone);
    plus(b,"takenStrike",+(!swing&&strike));plus(b,"balls",+(kind==="ball"));
    plus(b,"ms",Math.round(ball.plateTime-ball.pitchStartTime));
    bins("course",Math.abs(ball.x-field.plateX)<20?"center":ball.x<field.plateX?"left":"right");
    if(prior[pitcher])plus(s,"repeated",+(prior[pitcher]===type));
    prior[pitcher]=type;
    return endPitch(label,kind,...rest);
  };
  const group=()=>defense.battedBall?.isGrounder?"ground":defense.battedBall?.isLiner?"liner":"fly";
  const conclude=()=>{
    if(!defense||!flight)return;
    if(defense.outcome?.isOut||defense.runner?.isOut||defense.catchVisual?.caughtInAir)plus(flight,group()+"Out");
    if(defense.catchVisual?.caughtInAir){
      plus(flight,"airCaught");plus(flight,group()+"Caught");
    }
    for(const r of [defense.runner,...(defense.baseRunners||[])]){
      if(!r?.cpuStretch)continue;
      plus(flight,"extraTried");
      if(r.isOut)plus(flight,"extraOut");
      else if(r.scored||r.arrived)plus(flight,"extraArrived");
    }
    if(defense.runner?.cpuStretch)plus(flight,"stretch");
    for(const r of defense.baseRunners||[]){
      if(r.tagUp)plus(flight,"tag");
      if(r.isOut)plus(flight,"runnerOut");
      if(r.scored&&r.startBase==="second")plus(flight,"secondHome");
      if(r.startBase==="first"&&r.targetBase==="third"&&r.arrived&&!r.isOut)plus(flight,"firstThird");
    }
    defense=flight=null;
  };
  const apply=(team,name,change)=>{
    assert(Object.hasOwn(teamPresets,name));applyTeamPresetMenuSelection(team,name);
    if(!change)return;
    const [key,val]=change.split(":");
    assert(["power","meet","run","arm","infieldDefense","outfieldDefense","fastKmh","control","stuff","leftBreak","rightBreak","slowChange","stamina"].includes(key));
    // Test-only copies, applied immediately after roster creation.
    const teamData=selected[team];
    let changed=0;
    for(const e of teamData.batters)if(key in e.player){
      e.player={...e.player,[key]:Number(val)};changed++;
    }
    for(const p of teamData.pitchers)if(key in p){
      p[key]=Number(val);if(key==="stamina")p.currentStamina=getPitcherMaxStamina(p);changed++;
    }
    assert.ok(changed>0 && Number.isFinite(Number(val)),change);
  };
  function setBench(team,list){
    if(!list)return;
    const ids=list.split(",");
    const selectedIds=new Set(Object.values(menuSelection[team]).filter(id=>typeof id==="string"));
    assert(ids.length<=benchRoles.length);
    for(const [index,role] of benchRoles.entries()){
      const id=ids[index];
      if(id){
        assert(getPlayerListForRole(role).some(p=>p.id===id)&&!selectedIds.has(id),"Unavailable reserve "+id);
        selectedIds.add(id);
      }
      menuSelection[team][role]=id||null;
    }
    assert(getMenuBenchTeamCost(team)<=benchCostLimit&&!hasMenuBenchSinglePlayerCostOverLimit(team));
  }
  const init=initializeBatterGameRecords;
  initializeBatterGameRecords=function(){
    if(cfg.ratingA)apply("away",teams[0],cfg.ratingA);
    if(cfg.ratingB)apply("home",teams[1],cfg.ratingB);
    return init();
  };
  for(let i=0;i<games;i++){
    rng=seed+i;prior={};abType=defense=null;
    modeSelect.value="watch";inningsSelect.value=String(innings);
    firstBatSelect.value=cfg.order==="swap"&&i%2 || cfg.order==="home"?"home":"away";
    stadiumSelect.value=cfg.park||"fireworks";
    awayPresetSelect.value=teams[0];homePresetSelect.value=teams[1];
    assert(Object.hasOwn(stadiumPresets,stadiumSelect.value));
    if(cfg.teamA||cfg.benchA)apply("away",teams[0]);
    if(cfg.teamB||cfg.benchB)apply("home",teams[1]);
    setBench("away",cfg.benchA);
    setBench("home",cfg.benchB);
    if(ai)ai.configure({away:levels[0],home:levels[1],learning:cfg.learn!=="off",style:cfg.style||""});
    startGame("watch");assert.equal(gamePhase,"playing");assert.equal(maxInnings,innings);
    assert.equal(firstBatTeam,firstBatSelect.value);
    assert.equal(currentStadiumId,stadiumSelect.value);
    const prices=cfg.costs?Object.fromEntries(teamIds.map(t=>[t,new Map(
      [...selected[t].batters,...getAvailableBenchEntries(t)].map(e=>[e.player.id,e.player.cost]))])):null;
    const line=teamIds.map(t=>[teamLabel(t),getTeamActivePitcher(t).name,selected[t].batters[0].player.name]);
    if(!i){
      observed.start=line;
      observed.budget=teamIds.map(t=>[getMenuTeamCost(t),getMenuBenchTeamCost(t)]);
    }
    if(cfg.ratingA&&cfg.ratingB&&cfg.ratingA.split(":")[0] in selected.away.batters[0].player)assert.notEqual(selected.away.batters[0].player,selected.home.batters[0].player,
      "Separated test rosters");
    let ticks=0,ledA=false,ledB=false;
    while(gamePhase!=="gameover"){
      if(++ticks>180000*Math.max(1,innings/3))throw Error(JSON.stringify({seed:seed+i,inning,half,count,scores,gamePhase,message}));
      __advanceTime(1000/60);update(1000/60);
      ledA ||= scores.away>scores.home;ledB ||= scores.home>scores.away;
      if(gamePhase!=="defense"){if(defense)conclude();continue;}
      if(defense!==defenseState){
        conclude();defense=defenseState;error=relay=cross=attempt=false;
        orig=defense.chosenFielder;targets=new Set();
        if(defense.battedBall&&!defense.battedBall.isFoulBall){
          flight=board[battingTeam];plus(flight,group());
          bins("exit",20*Math.floor((defense.battedBall.exitSpeedKmh||0)/20));
        }
      }
      if(!flight)continue;
      // Count the visual cue conditions once per play, even on a recovery.
      const v=defense.catchVisual,recovery=defense.errorRecovery;
      if(!attempt&&v?.catchStyle==="stretch"&&v.edgeCatchRatio>=.88&&Math.abs(v.fromX-v.point.x)>=v.catchRadius*.67){
        attempt=true;plus(flight,"diveCatch");
      }
      if(!attempt&&recovery?.type==="drop"){
        const f=defense.fielders.find(p=>p.role===recovery.originalRole)||orig;
        if(f&&Math.abs(recovery.start.x-f.x)>65){attempt=true;plus(flight,"missDive");}
      }
      const toss=defense.throw;
      if(toss?.active&&!targets.has(toss)){
        targets.add(toss);plus(flight,"target_"+toss.targetBase);
        if(toss.targetBase==="home"){
          if(defense.baseRunners.some(r=>r.targetBase==="home"&&Math.abs(r.arrivalTime-toss.endTime)<=.25))plus(flight,"closeHome");
        }
      }
      if(!error&&(defense.errorRecovery||defense.outcome?.fieldingError)){
        error=true;plus(flight,"error");if(defense.errorRecovery?.type==="misplay")plus(flight,"misplay");
      }
      if(!relay&&defense.throw?.relay){relay=true;plus(flight,"relay");}
      if(!cross&&defense.throw?.targetBase==="home"&&defense.throw?.active){cross=true;plus(flight,"throwHome");}
    }
    conclude();
    for(let j=0;j<120;j++){__advanceTime(1000/60);update(1000/60);}
    for(const t of teamIds){
      const s=board[t],entries=Object.values(batterGameRecords[t]);
      if(cfg.costs){
        const byId=prices[t];
        for(const r of entries){
          const group=costs[byId.get(r.id)??"replaced"]??={};
          for(const key of [...fields,"plateAppearances","runs","rbi","hbp"]){
            plus(group,key,r[key]||0);
          }
        }
      }
      plus(s,"runs",scores[t]);plus(s,"changes",selected[t].usedPitcherIds.length-1);
      const used=selected[t].usedBenchIds||[];
      plus(s,"subs",used.length);
      for(const id of used){
        const player=findLineupEntryByPlayerId(t,id)?.player;
        assert(player?.fromBench);
        plus(s,player.substitutionReason);
        const record=entries.find(r=>r.id===id);
        if(record){
          plus(s,"subAB",record.atBats);plus(s,"subHits",record.hits);plus(s,"subRuns",record.runs);
        }
      }
      for(const key of fields)plus(s,key,entries.reduce((a,r)=>a+(r[key]||0),0));
    }
    const a=scores.away,b=scores.home;
    if(!a||!b)counts.shutout++;
    if(Math.abs(a-b)===1)counts.margin1++;
    if(a===b)counts.ties++;
    else {
      const winner=a>b?"away":"home";
      plus(counts,a>b?"winsA":"winsB");plus(counts,firstBatTeam===winner?"first":"last");
      if(a>b?ledB:ledA)counts.comeback++;
    }
    plus(distribution,a+b);counts.seconds+=ticks/60;
    if(cfg.rows)plays.push([seed+i,firstBatTeam,a,b,ticks]);
    if((i+1)%25===0)console.error("Completed",i+1);
  }
  // Report ratios with explicit denominators and null when there is no opportunity.
  const summary={};
  for(const [t,s] of Object.entries(board)){
    const rate=(n,d)=>d>0?+(n/d).toFixed(5):null;
    const hit=s.hits;
    summary[t]={
      singles:hit-s.doubles-s.triples-s.homeRuns,
      battingAverage:rate(hit,s.atBats),
      obp:rate(hit+s.walks+s.hbp,s.atBats+s.walks+s.hbp+s.sacrificeFlies),
      strikeoutRate:rate(s.strikeouts,s.pa),walkRate:rate(s.walks,s.pa),
      missRate:rate(s.misses,s.swings),chaseRate:rate(s.chase,s.outside),
      stealRate:rate(s.stolen||0,s.steals),extraRate:rate(s.extraArrived||0,s.extraTried),
      groundOutRate:rate(s.groundOut||0,s.ground),flyCatchRate:rate(s.flyCaught||0,s.fly),
      linerCatchRate:rate(s.linerCaught||0,s.liner),
      diveRate:rate(s.diveCatch||0,(s.diveCatch||0)+(s.missDive||0))
    };
  }
  return {games,seed,innings,teams,levels,config:cfg,observed,counts,summary,board,pitchMap,calls,distribution,histogram,costs,plays};
}
console.log(JSON.stringify(simulate(Number(config.seed||2312),run,config),null,2));
