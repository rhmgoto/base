"use strict";
// Recreate a completed pitch history, then deliver a real test pitch.
// Measure through scoring, including fair balls that land foul or are caught.
const {simulate,fs,path,dir}=require("./engine");
const [stage="D+",part=0,parts=1,n=80,label=stage]=process.argv.slice(2);
function fixture({part,parts,n,emit,duels}){
  const speedCases=[[160,160],[160,140],[160,120],[160,100],[100,160],[120,160],[140,160],
    [160,160,160,110],[110,110,110,160],[160],[160,160,160],[160,160,160,160],[110],[110,110,110,110],
    [160,110,160,110,160,110],[110,160,110,160,110,160]];
  const rows=speedCases.map(seq=>({seq,name:seq.join(">")}));
  rows.push({name:"random"},{name:"accelerate",seq:[145,145],speed:[.58,.71,1]},
    {name:"brake",seq:[145,145],speed:[.58,.68,-1]});
  const curves=[["straight"],["small",0,[.49,.53,1]],["large",0,[.28,.60,1]],["early",0,[.28,.37,1]],
    ["late",0,[.65,.94,1]],["escape",12,[.51,.94,1]],["jam",-12,[.51,.94,-1]],
    ["edge",45],["justOut",50],["obvious",94],["faster",0,null,[.58,.71,1]],["slower",0,null,[.58,.68,-1]]];
  for(const bats of ["R","L"])for(const arm of ["R","L"])for(const [name,x,bend,speed]of curves)
    rows.push({name,x,bend,speed,bats,arm,seq:[speed?145:105]});
  if(duels){
    rows.length=0;
    for(const bats of ["R","L"]){
      rows.push({name:"inside",seq:[158],x:-33,bats},
        {name:"inside2",seq:[158,160],x:-33,bats,strikes:1,side:-1},
        {name:"finish",seq:[158,160,112],x:17,bend:[.5,.94,1],bats,strikes:2,side:-1},
        {name:"reverseIn",seq:[135,135,135,160],x:-36,bats,side:1},
        {name:"reach",seq:[160,160,160,135],x:39,bend:[.68,.94,1],bats,strikes:2,side:-1},
        {name:"hard",seq:[110,110,110,160],x:50,bats,strikes:2,side:-1});
    }
  }
  let seed,rec,idx=0;
  const resolve=resolveSwingResult,pa=recordBatterPlateAppearance,end=cpuAI.finish,build=buildBattedBall;
  resolveSwingResult=(c,...args)=>{
    const result=resolve(c,...args);
    Object.assign(rec,{rank:getSwingExecutionGrade(c)?.rank,region:c.impact?.region,err:c.timeDiff});
    return result;
  };
  recordBatterPlateAppearance=(kind,...args)=>{rec.result=kind;return pa(kind,...args)};
  buildBattedBall=(...args)=>{
    const h=build(...args);
    rec.exit=h.exitSpeedKmh;rec.angle=Math.atan2(h.direction.x,-h.direction.y)*180/Math.PI*-getPullSide();
    return h;
  };
  cpuAI.finish=(kind,...args)=>{
    const sw=cpuAI.inspect().swing;
    end(kind,...args);
    const r=cpuAI.inspect().history.away.at(-1);
    Object.assign(rec,{kind,sw:+r.swing,miss:+r.miss,t:r.timing,surprise:sw?.decision?.surprise||0,
      dx:(ball.plateCrossingX??ball.x)-field.plateX,v:r.velocity,guess:sw?.decision?.guessed});
  };
  Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  for(const test of rows)for(let lv=1;lv<=5;lv++){
    if(idx++%parts!==part)continue;
    for(let i=0;i<n;i++){
      const bats=test.bats||"R",arm=test.arm||"R",out=bats==="R"?1:-1;
      seed=751001+i*7127;
      const seq=test.seq||Array.from({length:5},()=>100+Math.round(60*Math.random()));
      const velocity=seq.at(-1);
      rec={name:test.name,lv,i,bats,arm,group:test.bats?"curve":"pace"};
      cpuAI.configure({away:lv,home:3});modeSelect.value="watch";firstBatSelect.value="away";
      awayPresetSelect.value=homePresetSelect.value="dodgers";
      startGame("watch");
      count.strikes=test.strikes||0;activePitcher.throws=arm;activeBatter.bats=bats;setMatchup();
      assert.equal(activeBatterSide,bats);
      __advanceTime(3500);
      const history=cpuAI.inspect().history.away;
      for(const v of seq.slice(0,-1))history.push({type:v>=148?"fast":v<122?"slow":"normal",pitcher:activePitcher.id,batter:activeBatter.id,
        velocity:v,bunt:false,full:true,side:test.side||0,zone:true,swing:true,miss:false,solid:false,timing:0,bend:0,change:0,balls:0,strikes:1});
      const seg=(a,sign)=>a?[{start:a[0],end:a[1],direction:a[2]*sign}]:[];
      const command=computerPitchPlan={type:"fast",pitcherX:field.plateX,course:{direction:0},targetX:field.plateX+(test.x||0)*out,
        humanControls:true,perfectControl:true,bendSegments:seg(test.bend,out),speedChangeSegments:seg(test.speed,1)};
      assert(setPitcherReady());startPitch(command.type,command);
      assert(pendingPitch);
      pendingPitch.speedKmh=velocity;
      pendingPitch.framesToPlate=pitchTravelFrames(pitchTypes.fast,pendingPitch.startY,velocity);
      for(let j=0;isPitching||gamePhase==="defense";j++){
        if(j>=3000)throw Error(JSON.stringify({test,lv,i,gamePhase,isPitching,message,rec,ball:ball.x,y:ball.y,t:gameNow(),pause:pauseMenuState.active}));
        __advanceTime(tickMs);update(tickMs);
      }
      assert(rec.kind);
      emit(rec);
    }
  }
}
const fd=fs.openSync(path.join(dir,"hit_"+label+"_"+part+".jsonl"),"w");
simulate(stage,fixture,{duels:label==="duels",part:+part,parts:+parts,n:+n,emit:r=>fs.writeSync(fd,JSON.stringify(r)+"\n")});
console.log(stage,part,"done");
