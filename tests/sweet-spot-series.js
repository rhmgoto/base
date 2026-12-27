"use strict";
// AUDIT_ROOT selects the untouched engine and analyzer for the baseline.
// Stop after the real flight is generated. Full games run separately.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {simulateWith,root}=require("./audit-harness");
const analyzer=fs.readFileSync(path.join(root,"batting-analyzer.js"),"utf8")
  // Also let the archived analyzer wait for the slowest pitches to finish.
  .replace('n<=400&&(isPitching','n<=1300&&(isPitching')
  .replace('n<1200&&gamePhase==="defense"','false&&gamePhase==="defense"');
const [mode="threeRegion",file="backups/sweet-after.jsonl",reference]=process.argv.slice(2);
const previous=reference?fs.readFileSync(reference,"utf8").trim().split("\n"):null;
const fd=fs.openSync(file,"w");
let i=0;
const pairs={verified:0,qualityPaired:0,branchChange:0};
function emit(row,pair){
  const line=JSON.stringify(row);
  if(previous){
    if(mode==="legacy"||row.method==="bunt")assert.equal(line,previous[i],"replay "+i);
    else if(mode==="zoneTiming"){
      // The adoption time may change. Compare the actual swing input and eligibility, not its location.
      const old=JSON.parse(previous[i]);
      for(const key of ["id","side","seed","lane","delay","method","miss","body"])
        assert.equal(row[key],old[key],key+" "+i);
      assert.deepEqual(row.geometry.slice(0,2),old.geometry.slice(0,2),"reach "+i);
      if(row.geometry[1])pairs.verified++;
    } else {
      const old=JSON.parse(previous[i]);
      assert.deepEqual(JSON.parse(line).geometry,old.geometry,"contact "+i);
      assert.equal(row.miss,old.miss);
      if(mode==="compare"&&row.geometry[1]){
        const a=pair.legacy,f=a.flight;
        assert.deepEqual(JSON.parse(JSON.stringify([a.initial,a.sweet,a.quality,a.label,a.kind,a.direction?.x,f?.exitSpeedKmh,f?.launchAngleDegrees,f?.flightDistanceMeters])),
          [old.initial,old.sweet,old.quality??null,old.label,old.kind,old.dir,old.exit,old.angle,old.distance],"legacy pair "+i);
        pairs.verified++;
        if(pair.qualityPaired)pairs.qualityPaired++;
        if(pair.resultTape.draws.length!==pair.resultTape.legacyCalls)pairs.branchChange++;
      }
    }
  }
  fs.writeSync(fd,line+"\n");i++;
}
function sweep(mode,emit,types){
  const a=window.battingAnalyzer;
  const base={exact:true,speed:145,pitchType:"normal",side:"R",pitcherId:"shohei",batterId:"otani",
    meet:5,power:5,curve:0,position:"initial",method:"strong",dt:5,observe:true,mode};
  const cases=[];
  const add=(id,opts)=>cases.push({...base,id,...opts});
  for(const meet of [1,3,5,7,10])add("meet"+meet,{meet});
  for(const position of ["cpu","near","away","front","back"])add(position,{position});
  for(const speed of [100,130,160])add("speed"+speed,{speed});
  for(const method of ["weak","grounder"])add(method,{method});
  for(const [id,meet,power] of [["A",3,3],["C",9,3],["D",3,10],["E",9,9],["power8",5,8]])add(id,{meet,power});
  for(const [id,pitchType,curve,speed] of [["slider","special",1,130],["shoot","normal",-1,145],
    ["cut","fast",.5,145],["curve","slow",1,100],["change","slow",0,110],["special","special",0,130]])
    add(id,{pitchType,curve,speed});
  add("bunt",{method:"bunt"});
  const courses=["inBall","inEdge","inside","middle","outside","outEdge","outBall"];
  let hits=0;
  const seeds=types?Array.from({length:24},(_,i)=>65001+i*173):[820001,820002];
  const selected=types?cases.filter(c=>["A","meet5","C","D","E"].includes(c.id)):cases;
  for(const opt of selected)for(const side of ["R","L"])for(const seed of seeds){
    const sign=side==="R"?-1:1;
    const radius=getPitchRadius(opt.pitchType);
    let lo=0,hi=200;
    for(let k=0;k<32;k++){
      const x=(lo+hi)/2;
      if(isBallTouchingHomePlate(field.plateX+sign*x,field.plateY,radius))lo=x;else hi=x;
    }
    for(const lane of types?["inside","middle","outside"]:courses){
      const edge=/Edge|Ball/.test(lane),course=edge?"x":lane;
      const targetX=field.plateX+sign*(lane.startsWith("in")?1:-1)*(lo+(lane.endsWith("Ball")?2*radius:-.5));
      for(let delay=types?-220:-320;delay<=(types?-120:80);delay+=5){
        const {pitch:p,actualDelay}=a.runTrial({...opt,side,seed,course,targetX,delay});
        const m=p.contact,r=p.result,b=r?.profile,f=p.flight??defenseState.battedBall,u=p.unified;
        assert(r?.kind,"unfinished trial");
        const row={id:opt.id,side,seed,lane,delay,method:opt.method,meet:opt.meet,power:opt.power,speed:opt.speed,
          position:opt.position,geometry:[actualDelay,!!m,m?.sampleTime,m?.fraction,m?.samples,m?.x,m?.y,m?.progress,
            m?.nearest?.t,m?.nearest?.x,m?.nearest?.y,m?.barrelScore,m?.zoneDistanceRate,m?.timingScore,
            m?.contactRange,m?.naturalContactRange,m?.timeDiff],
          kind:r?.kind,label:r?.label,miss:r?.label==="空振り",body:!!p.body};
        if(m){
          if(mode!=="legacy"&&opt.method!=="bunt")assert(Number.isFinite(m.impact.t));
          hits++;
          if (m.swingTiming) Object.assign(row,{firstReach:m.firstReachMs,contactMs:m.contactMs,
            sampleMs:m.sampleTime-m.swingTiming.crossing,idealLead:m.swingTiming.idealLead});
          const full=getRawBatSegment(m.progress),bat=trimBatJudgmentSegment(full);
          const project=s=>{
            const x=s.x2-s.x1,y=s.y2-s.y1,den=x*x+y*y;
            return den>1e-9?((m.x-s.x1)*x+(m.y-s.y1)*y)/den:0;
          };
          const raw=project(bat),t=m.nearest.t;
          const over=raw<0?raw:raw>1?raw-1:0;
          const score=getBattingFeedbackScoreInput(m,b);
          Object.assign(row,{t,raw,full:project(full),trim:m.sweetFull,over,units:over*m.batLength,balls:over*m.batLength/(2*radius),
            normalDistance:Math.abs((m.x-bat.x1)*(bat.y2-bat.y1)-(m.y-bat.y1)*(bat.x2-bat.x1))/m.batLength,
            rescue:m.contactRescueUse,outside:m.outsideReachUse,edge:m.edgeExtendedUse,assist:m.edgeStrikeOutsideAssist,
            limit:m.nearest.distance/m.naturalContactRange,progress:m.progress,depth:m.barrelScore,timing:m.timingScore,zone:m.zoneScore,
            sweet:m.sweetSpotScore,initial:m.quality,total:getBattingFeedbackBalancedScore(score),
            internal:u?.feedbackScore,quality:u?.quality,exit:f?.exitSpeedKmh,angle:f?.launchAngleDegrees,
            distance:f?.flightDistanceMeters,dir:r?.direction?.x,trajectory:f?.trajectory,foul:r?.kind==="foul",fieldFoul:!!defenseState.battedBall?.isFoulBall,
            homer:!!defenseState.battedBall?.fenceOver,pop:r?.label===hitLabels.popup,
            region:m.impact?.region,evalT:m.impact?.t});
        }
        emit(row,p.comparison);
      }
    }
  }
  console.log({mode,hits});
}
try{simulateWith(analyzer,42,sweep,mode,emit,process.env.SWEET_TYPES==="1")}finally{fs.closeSync(fd)}
if(previous)assert.equal(i,previous.length);
console.log({file,rows:i,paired:!!previous,pairs});
