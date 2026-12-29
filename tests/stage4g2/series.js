"use strict";
const {simulate,dir,fs,path}=require("./engine");
const [stage="D",part=0,n=1,total=100,label=stage,innings="3"]=process.argv.slice(2);
const stream=fs.openSync(path.join(dir,label+"-"+part+".jsonl"),"w");
const pairs=label==="direct"?[[1,2],[3,4],[4,5],[1,5]]:Array.from({length:5},(_,i)=>[i+1,3]);
function run({emit,jobs,length}){
  let rng,board,grade;
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  const add=(o,k,v=1)=>o[k]=(o[k]||0)+Number(v);
  // Record actual debits only. Prediction spends a copy's stamina for every candidate.
  const charge=consumePitchStamina,shape=consumePitchVariationStamina,pa=recordBatterPlateAppearance;
  consumePitchStamina=function(p,pitch){
    const prev=p.currentStamina??getPitcherMaxStamina(p);charge(p,pitch);
    add(board[battingTeam],"cost",prev-p.currentStamina);
  };
  consumePitchVariationStamina=function(axis){
    const prev=activePitcher.currentStamina;shape(axis);
    add(board[battingTeam],"cost",prev-activePitcher.currentStamina);
  };
  recordBatterPlateAppearance=function(result,...args){
    const row=board[battingTeam].byType[currentPitchType];
    if(row&&!["walk","hbp","sacrificeBunt","sacrificeFly"].includes(result)){
      const bases=["single","double","triple","homer"].indexOf(result)+1;
      add(row,"ab");add(row,"hits",bases>0);add(row,"tb",bases);add(row,"hr",bases===4);
    }
    return pa(result,...args);
  };
  const resolve=resolveSwingResult;
  resolveSwingResult=function(c,...rest){grade=getSwingExecutionGrade(c)?.rank;return resolve(c,...rest)};
  const done=cpuAI.finish;
  cpuAI.finish=function(kind,...rest){
    const t=battingTeam,b=board[t],k=count.balls+"-"+count.strikes;
    done(kind,...rest);
    const p=cpuAI.lastPitch(),s=cpuAI.inspect().history[t].at(-1);
    if(!s||!p)return;
    const c=b.counts[k]??={},z=b.byType[currentPitchType]??={};
    add(z,"n");add(z,"sw",s.swing);add(z,"miss",s.miss);add(z,"foul",kind==="foul");
    for(const o of [b,c]){
      add(o,"p");add(o,currentPitchType);add(o,"kmh",currentPitchSpeedKmh);
      add(o,"record",kind!=="ball"&&kind!=="hbp");
      add(o,"middle",p.course==="中央");add(o,"bait",p.course==="外角ボール");
      add(o,"normalK",currentPitchType==="normal"&&kind!=="ball"&&kind!=="hbp");add(o,"fastMid",currentPitchType==="fast"&&p.course==="中央");add(o,"outside",p.course==="外角");add(o,"inside",p.course==="内角");
      if(p.actual?.atPlate){
        add(o,"plate");const x=(p.actual.x-field.plateX)*-getPullSide();
        add(o,"mid",Math.abs(x)<18);add(o,"in",x<=-18);add(o,"zone",s.zone);
      }
    }
    add(b,"sw",s.swing);add(b,"miss",s.miss);add(b,"called",kind==="strike"&&!s.swing&&count.strikes===2);
    add(b,"foul",kind==="foul");add(b,"perfect",grade==="PERFECT!");
    add(b,"great",grade==="PERFECT!"||grade==="GREAT!");grade=null;
    add(b,"accel",ball.speedScale>1.01);add(b,"brake",ball.speedScale<.99);add(b,"bend",Math.abs(ball.curvePower)>.01);
    add(b,"first",k==="0-0");add(b,"firstK",k==="0-0"&&kind!=="ball"&&kind!=="hbp");
    if(k==="0-0"){b.streak=0;b.seq=0}
    b.streak=kind==="ball"?b.streak+1:0;
    add(b,"two",kind==="ball"&&count.balls===1);add(b,"three",kind==="ball"&&count.balls===2);
    add(b,"free",kind==="ball"&&count.balls===3);add(b,"consecutive",b.streak===2);
    add(b,"full",k==="3-2"&&!b.wasFull);b.wasFull=k==="3-2";add(b,"long",++b.seq===6);
    add(b,"innings",battingOrderIndex[t]>=0&&b.half!==inning+half);b.half=inning+half;
  };
  for(const [a,z,i] of jobs){
    const pair=i>>1,seed=471000+pair*137,club=["tigers","dodgers","samurai","allstar","tigers","dodgers"][pair%6];
    rng=seed;board={away:{counts:{},byType:{}},home:{counts:{},byType:{}}};grade=null;
    modeSelect.value="watch";inningsSelect.value=String(length);firstBatSelect.value=i%2?"home":"away";stadiumSelect.value="fireworks";
    awayPresetSelect.value=homePresetSelect.value=club;
    for(const t of teamIds)applyTeamPresetMenuSelection(t,club);
    cpuAI.configure({away:a,home:z});startGame("watch");
    assert.equal(gamePhase,"playing");assert.equal(maxInnings,length);assert.equal(firstBatTeam,firstBatSelect.value);
    assert.equal(currentStadiumId,"fireworks");
    let ticks=0;
    while(gamePhase!=="gameover"){
      if(++ticks>200000)throw Error(JSON.stringify({a,z,i,inning,half,count,scores,gamePhase,message}));
      __advanceTime(1000/60);update(1000/60);
    }
    for(const t of teamIds){
      const b=board[t],entries=Object.values(batterGameRecords[t]);
      b.r=scores[t];b.changes=selected[t].usedPitcherIds.length-1;b.subs=selected[t].usedBenchIds?.length||0;
      for(const k of ["plateAppearances","atBats","hits","doubles","triples","homeRuns","strikeouts","walks","sacrificeBunts","sacrificeFlies"])b[k]=entries.reduce((n,r)=>n+(r[k]||0),0);
      assert(b.p&&b.plateAppearances&&b.cost>0);
      assert.equal(Object.values(b.byType).reduce((v,q)=>v+(q.ab||0),0),b.atBats);
    }
    emit({a,z,i,seed,club,seconds:ticks/60,...board});
  }
}
const jobs=[];
for(let i=0;i<+total;i++)for(const [a,z]of pairs)if((i*pairs.length+pairs.findIndex(p=>p[0]===a))%n===+part)jobs.push([a,z,i]);
simulate(stage,run,{jobs,length:+innings,emit:r=>fs.writeSync(stream,JSON.stringify(r)+"\n")});
console.log(stage,part,jobs.length);
