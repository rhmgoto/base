"use strict";
const {simulate,dir,fs,path}=require("./engine");
const [stage="D",part="0",parts="1",n="60"]=process.argv.slice(2);
function run({part,parts,n,stage,emit}){
  const key={F:"fast",N:"normal",S:"slow",K:"special"},patterns="FF NN SS KK FN NF FS SF FK KF SK KS NS NK FFFS FFFN FFFK random".split(" ");
  let rec,seed,index=0;
  const resolve=resolveSwingResult,pa=recordBatterPlateAppearance,end=cpuAI.finish,build=buildBattedBall;
  resolveSwingResult=(c,...rest)=>{
    const result=resolve(c,...rest);
    Object.assign(rec,{rank:getSwingExecutionGrade(c)?.rank,region:c.impact?.region,err:c.timeDiff,quality:c.battedProfile?.quality});
    return result;
  };
  recordBatterPlateAppearance=(r,...args)=>{rec.result=r;return pa(r,...args)};
  buildBattedBall=(...args)=>{const h=build(...args);rec.exit=h.exitSpeedKmh;return h};
  cpuAI.finish=(kind,...args)=>{
    const sw=cpuAI.inspect().swing;
    end(kind,...args);
    const r=cpuAI.inspect().history.away.at(-1);
    Object.assign(rec,{kind,sw:+r.swing,miss:+r.miss,t:r.timing,surprise:sw?.decision?.surprise||0,
      v:r.velocity,guess:+!!sw?.decision?.guessed,actualBand:sw?.decision?.band});
  };
  const jobs=[];
  for(const lv of [1,2,3,4,5]){
    for(const type of Object.keys(key))for(const x of [-30,0,30])jobs.push({name:type,lv,x,group:"single"});
    if(stage==="D"){
      for(const name of patterns)jobs.push({name,lv,x:0,group:"pair"});
      for(const name of ["FFFFFFFF","NNNNNNNN","SSSSSSSS","KKKKKKKK","FSFSFSFS"])for(const group of ["learn","blind"])jobs.push({name,lv,x:0,group});
    }
  }
  for(const name of ["S","N","F","K","K1"])for(const group of ["aligned","fixed"])jobs.push({name,lv:0,x:0,group});
  Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  for(const job of jobs){
    if(index++%parts!==part)continue;
    const {name,lv,x,group}=job;
    for(let i=0;i<n;i++){
      seed=751001+i*7127;
      const seq=name==="random"?Array.from({length:5},()=>Object.keys(key)[Math.floor(Math.random()*4)]).join(""):name.replace("1","");
      const type=key[seq.at(-1)];
      rec={...job,i,type};
      cpuAI.configure({away:lv||3,home:3,learning:group!=="blind"});
      modeSelect.value=lv?"watch":"single";firstBatSelect.value="away";
      awayPresetSelect.value=homePresetSelect.value="dodgers";stadiumSelect.value="fireworks";
      startGame(modeSelect.value);playerTeam="away";
      count.strikes=2;
      Object.assign(activePitcher,{throws:"R",fastKmh:160,stuff:6,control:6});
      Object.assign(activeBatter,{bats:"R",meet:6,power:6,run:6});setMatchup();
      __advanceTime(3500);
      const history=cpuAI.inspect().history.away;
      // As in G.1, replay only completed, observed pitches. No preview of this pitch.
      for(const k of seq.slice(0,-1)){
        const p=pitchTypes[key[k]],velocity=160*p.speedFactor/pitchTypes.fast.speedFactor;
        history.push({type:key[k],pitcher:activePitcher.id,batter:activeBatter.id,velocity,
          bunt:false,full:true,side:0,zone:true,swing:true,miss:false,solid:false,timing:0,bend:0,change:0,balls:0,strikes:2});
      }
      cpuAI.prepare();
      const command=computerPitchPlan={type,pitcherX:field.plateX,course:{direction:0},targetX:field.plateX+x,
        humanControls:true,perfectControl:true,bendSegments:[],speedChangeSegments:[]};
      assert(setPitcherReady());startPitch(type,command);assert(pendingPitch);
      const p=pitchTypes[type],delivery=pendingPitch;
      delivery.speedKmh=Math.round(160*p.baseKmhFactor);
      delivery.framesToPlate=pitchTravelFrames(p,delivery.startY,delivery.speedKmh);
      const target=delivery.releaseTime+(group==="fixed"?pitchTravelFrames(pitchTypes.fast,delivery.startY,160):delivery.framesToPlate)*tickMs
        -tickMs-swingTimeAtProgress(.56,swingState.duration,playerSwingProfile("strong")||activeBatting);
      const old=p.stuffMultiplier;if(name==="K1")p.stuffMultiplier=1;
      for(let j=0;isPitching||gamePhase==="defense";j++){
        assert(j<3000,JSON.stringify(rec));__advanceTime(tickMs);
        if(!lv&&ball.inPitch&&gameNow()>=target&&!swingState.didSwingThisPitch)startSwing(target,"strong",playerSwingProfile("strong"));
        update(tickMs);
      }
      if(name==="K1")p.stuffMultiplier=old;
      assert(rec.kind,JSON.stringify(rec));emit(rec);
    }
  }
}
const fd=fs.openSync(path.join(dir,"hit_"+stage+"-"+part+".jsonl"),"w");
simulate(stage,run,{stage,part:+part,parts:+parts,n:+n,emit:r=>fs.writeSync(fd,JSON.stringify(r)+"\n")});
console.log("done",stage,part);
