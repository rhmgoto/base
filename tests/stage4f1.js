"use strict";
// Replay production updates without a browser or any additional game RNG.
const fs=require("node:fs"),cp=require("node:child_process"),assert=require("node:assert/strict");
const root=require("node:path").resolve(__dirname,"..");
const base="cd24d20";
function engine(old,run,args={}){
  const read=f=>old?cp.execFileSync("git",["show",base+":"+f],{cwd:root,encoding:"utf8",maxBuffer:6000000}):fs.readFileSync(root+"/"+f,"utf8");
  const env=new Function("require","__dirname","module",read("tests/audit-harness.js")+"\nreturn createEnvironment(42);")(require,__dirname,{});
  const script=["script.js","cpu-strategy.js","cpu-ai.js","tools/effects-trials.js","batting-analyzer.js"].map(f=>{
    const source=read(f);
    return run===paths && f==="tools/effects-trials.js" ? require("./field-fixture")(source,3) : source;
  }).join("\n");
  return new Function(...Object.keys(env),"assert","args",script+"\nreturn ("+run.toString()+")(args);")(...Object.values(env),assert,args);
}
function survey({n=360,parks=false}){
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  let clock=1000;
  const totals={n:0,air:0,lateAir:0,wall:0,changed:0,over:0,roll:0,stall:0,runners:0,lead:0,large:0,returns:0,tags:0,timeout:0,uncollected:0,wallAir:0,wallOF:0,lateFair:0,wallTouch:0,jump:0,runs:0,impactOut:0};
  const build=buildBattedBall;
  let wall;
  buildBattedBall=(...args)=>{const h=build(...args);wall=h.wallHit;return h};
  const examples={};
  for(let i=0;i<n;i++){
    const seed=1100+7919*i;
    if(parks)stadiumSelect.value=Object.keys(stadiumPresets)[i%11];
    gameClock.sampled=clock+=600;startTrial(seed);
    const p=defenseState,h=p.battedBall;
    if(!h||p.foulPlay||h.groundRuleDouble)continue;
    totals.n++;if(wall)totals.wall++;
    if(wall&&!h.wallHit){totals.changed++;examples.wall??=seed}
    if(h.fenceOver)totals.over++;
    if(!h.fenceOver&&!h.wallHit&&!h.isBunt&&h.power>.65&&h.landingDistance<1200){
      const at=t=>getDefenseBallPoint(0,0,t);
      const d=dist(at(h.ballTime),at(h.ballTime+.15));
      totals.roll++;if(d<2){totals.stall++;examples.stall??=seed}
    }
    const r=p.baseRunners.find(r=>r.startBase==="first"),a=defenseField.bases.first;
    const watch=r&&count.outs<2&&!h.isGrounder&&!h.isLiner&&!h.fenceOver;
    let lead=0,tagged=false,returned=false;
    for(let j=0;j<2100&&p.active&&p===defenseState&&gamePhase==="defense";j++){
      gameClock.sampled=clock+=tickMs;update(tickMs);
      if(watch&&!p.catchVisual&&!p.errorRecovery)lead=Math.max(lead,dist(r,a)/dist(a,defenseField.bases.second));
      if(p.baseRunners.some(r=>r.tagUp))tagged=true;
      if(p.completedThrowOuts?.some(e=>e.runner?.flyReturnRequired))returned=true;
      if(j===2099){totals.timeout++;examples.timeout??=seed}
    }
    if(!h.isBunt && !p.catchVisual && !p.outcome?.errorRecovered&&!h.fenceOver&&!p.errorRecovery){
      totals.uncollected++; examples.uncollected??=seed;
    }
    if(wall && p.catchVisual?.caughtInAir){totals.wallAir++;if(['L','C','R'].includes(p.catchVisual.fielderRole))totals.wallOF++;}
    if(p.wallContactTime!=null && wall)totals.wallTouch++;
    if(p.catchVisual?.fenceJump)totals.jump++;
    totals.runs+=scores.away;
    if(p.surfaceContact&&p.catchVisual?.caughtInAir)totals.impactOut++;
    if(p.catchVisual?.caughtInAir){
      totals.air++;if(p.catchVisual.startTime>=h.ballTime){totals.lateAir++;if(!h.isBunt)totals.lateFair++;}
      if(watch){totals.runners++;totals.lead+=lead;if(lead>.35)totals.large++}
      if(tagged)totals.tags++;if(returned)totals.returns++;
    }
  }
  totals.lead=+(totals.lead/Math.max(1,totals.runners)).toFixed(3);
  return {totals,examples};
}

function contacts({swing}){
  // Compare fielding changes with the same swing speed in both engines.
  // Only the isolated cd24d20 snapshot needs the new standard.
  if(swing!=null)battingProfiles.D.swing=swing;
  // Only this historical pre-contact check predates the F.3 sweep.
  // All path, fielding, timing and park checks below run the live rules.
  else {
    window.battingAnalyzer.legacyImpact=()=>true;
    // Match the historical physical velocity at the fixed 145 km/h analyzer input.
    for(const [key,speed,display] of [["normal",.85,.87],["slow",.60,.73],["special",1.10,1.10]])
      Object.assign(pitchTypes[key],{speedFactor:1.15*speed,baseKmhFactor:display});
  }
  const rows=[];
  for(const pitchType of ["fast","normal","slow","special"])for(const delay of [-195,-165,-150,-143,-135,-120,-105,-65]){
    const result=window.battingAnalyzer.runTrial({observe:true,exact:true,mode:"stage4",pitchType,speed:145,curve:0,meet:5,power:5,position:"initial",course:"x",targetX:640,batterId:"otani",pitcherId:"shohei",method:"strong",side:"R",delay,seed:946111,dt:5,trace:true});
    rows.push(result.pitch?.contact??null);
  }
  return rows;
}
function scene({id,mode="watch",manual=false,outs=0,mask=1,run=5,arm=5,x=0,meters=80,delta,seconds=3.6,angle=30,top,depth,lead=0,hz=60,frameClock=false,seed=66,command=false}){
  let rng=seed,clock=gameNow()+800;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  gameClock.sampled=clock;
  stadiumSelect.value="fireworks";modeSelect.value=mode;firstBatSelect.value="away";startGame(mode);gameShow?.reset();
  // Restore the recorded draw position after the unused opening pitch (dab5804).
  const setupDraws=mode==="watch" ? {1:5,66:6}[seed] : undefined;
  if(setupDraws!=null){
    rng=seed;
    for(let i=0;i<setupDraws;i++)Math.random();
  }
  battingTeam="away";defenseControlMode.away=manual?"manual":"auto";defenseControlMode.home="auto";
  count.outs=outs;
  ["first","second","third"].forEach((k,i)=>{if(mask&1<<i)bases[k]=makeBaseRunner({id:"r"+i,name:"Runner",run})});
  const dir=normalize({x,y:-1}),origin={x:field.plateX,y:field.plateY-10};
  const fence=getFenceIntersectionFromPoint(origin,dir);
  const scale=getMetersPerBattedBallFieldUnit({direction:dir,fenceTravelDistance:fence.travelDistance});
  const rangeMeters=delta==null?meters:fence.travelDistance*scale+delta;
  const liner=angle<20;
  const fraction=fence.travelDistance*scale/rangeMeters;
  // 高さ指定は拡張前と同じ鉛直縮尺を使用する。
  const oldFence=getPolylineFenceIntersection(origin,dir,getActiveFencePolyline(1));
  const verticalScale=scale*fence.travelDistance/oldFence.travelDistance;
  const heightRatio=top==null?Math.tan(angle*Math.PI/180)/4:
    (fence.fenceHeight+top)*verticalScale/rangeMeters/getBattedBallFlightHeight(fraction,{maxHeight:1,isLiner:liner});
  const driveArc={rangeMeters,heightRatio,trajectory:liner?"liner":"fly",angle,speedKmh:150,seconds};
  const profile={preserveUnifiedDirection:true,directionSweet:1/sprayTuning.flightDamping,driveArc};
  startDefensePlay(hitLabels.fly,"hit",1.28,0,dir,profile,lead?{active:true,startBase:"first",targetBase:"second",leadDistance:lead}:null);
  const p=defenseState,h=p.battedBall,path=p.livePath;
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y),a=defenseField.bases;
  const loc=f=>getDefenseFielderSimulationPosition(f);
  const focus=p.fielders.filter(f=>outfielderRoles.includes(f.role)).sort((l,r)=>dist(loc(l),h.target)-dist(loc(r),h.target))[0];
  for(const f of p.fielders)if(outfielderRoles.includes(f.role))f.arm=arm;
  if(depth!=null){
    const pt={x:origin.x+dir.x*depth/scale,y:origin.y+dir.y*depth/scale};
    Object.assign(focus,pt,{currentX:pt.x,currentY:pt.y,renderX:pt.x,renderY:pt.y});
  }
  const r=p.baseRunners[0],bag=r&&a[r.startBase],step=1000/hz;
  let firstTarget,ready,dropped,max=0,tag=false,release=null,returned=null,back=null,target,relay=false,throwEnd=null,frames=0,runOut=false,manualOK=false,closest=1e4;
  const positions=new Map(),targets=[];
  if(frameClock){gameClock.remainder=gameClock.offset=0;lastFrameTime=clock;}
  for(;frames<22*hz&&gamePhase==="defense"&&p===defenseState&&p.active;frames++){
    clock+=step;
    if(frameClock){
      gameClock.sampled=null;
      advanceGameFrame(clock);
      gameClock.sampled=clock-gameClock.remainder;
    }else{
      gameClock.sampled=clock;
      update(step);
    }
    const t=(clock-p.startTime)/1000;
    if(gamePhase!=="defense"||p!==defenseState)break;
    if(path?.ready.size)ready??=t;
    if(p.errorRecovery)dropped??=t;
    if(command&&!manualOK&&t>.5){manualOK=setDefenseBaseRunnerManualDestination(r,2,t);r.running=true;}
    if(!p.clearedFence&&!p.catchVisual&&!p.surfaceContact&&!p.errorRecovery&&!p.outcome?.errorRecovered){
      if(r)max=Math.max(max,dist(bag,r)/dist(a.first,a.second));
      for(const f of p.fielders)if(outfielderRoles.includes(f.role))closest=Math.min(closest,getFenceBoundaryDistanceForPoint(loc(f))-getFenceDistance(loc(f)));
    }
    for(const q of p.baseRunners){
      const old=positions.get(q);
      if(old&&!q.isOut&&dist(q,old)>q.speed*(frameClock?Math.max(1/hz,tickMs/1000):1/hz)+1.1)throw Error("runner step "+id+" "+dist(q,old)+" at "+t);
      positions.set(q,{x:q.x,y:q.y});
    }
    if(r?.returning&&back==null)back=t;
    if(r?.arrived&&back&&dist(r,bag)<1&&returned==null)returned=t;
    if(r?.tagUp)tag=true;
    if((p.surfaceContact||p.errorRecovery)&&r&&!r.readingFly&&r.running&&!r.returning&&release==null)release=t;
    if(p.throw && t>=p.throw.startTime && targets.at(-1)!==p.throw.targetBase)targets.push(p.throw.targetBase);
    if(p.throw){firstTarget??=p.throw.targetBase;target=p.throw.targetBase;relay||=!!p.throw.relay;throwEnd=p.throw.endTime}
    runOut||=!!r?.isOut;
    if(typeof sampleFrame==="function")sampleFrame(p,t,id);
  }
  const v=p.catchVisual;
  const round=n=>Number.isFinite(n)?+n.toFixed(3):null;
  return {id,ready:round(ready),dropped:round(dropped),firstTarget,targets,lead:round(max),back:round(back),returned:round(returned),tag,release:round(release),
    surface:p.surfaceContact,wall:round(p.wallContactTime),hr:h.fenceOver,air:v?.caughtInAir,jump:v?.fenceJump,
    caught:round(v?.startTime),role:v?.fielderRole,aim:focus.role,hit:round(h.ballTime),arm,target,relay,throwEnd:round(throwEnd),
    runOut,manualOK,outs:count.outs,runs:scores.away,over:round(-closest),done:frames<22*hz,
    bases:Object.values(bases).map(q=>q?.id).filter(Boolean)};
}
const cases=[{"id":1},
  {"id":"2a","outs":1,"x":-0.31,"meters":88,"seconds":2.9,"depth":68},
  {"id":"2b","outs":1,"x":-0.31,"meters":88,"seconds":2.9,"depth":60},
  {"id":3,"x":0.6,"meters":99,"mask":4,"run":7},
  {"id":4,"x":0.16,"meters":55,"angle":14,"seconds":1.05,"mask":3,"outs":1},
  {"id":5,"x":0.15,"outs":1,"delta":5,"seconds":2.9,"run":9,"arm":7},
  {"id":6,"mask":2,"delta":5,"top":-91,"depth":116,"run":7,"seed":1},
  {"id":7,"mask":7,"outs":2,"meters":95,"seconds":4.5},
  {"id":8,"lead":450,"seconds":3.2,"meters":78},
  {"id":9,"mask":0,"x":0.16,"meters":40,"angle":17,"seconds":0.97},
  {"id":10,"delta":10,"top":0.05,"depth":116}];
module.exports={scene,cases};
function paths(){
  gameClock.sampled=1000;
  startTrial(41);
  const unit={x:0,y:-1},origin={x:field.plateX,y:field.plateY-10};
  const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  let n=0;
  const kinds={};
  for(const name of Object.keys(stadiumPresets)){
    applyStadiumPreset(name);
    for(const x of [-.75,0,.75]){
      const direction=normalize({x,y:-1});
      const edge=getFenceIntersectionFromPoint(origin,direction);
      assert(edge&&edge.fenceHeight>0);
      const scale=getMetersPerBattedBallFieldUnit({direction,fenceTravelDistance:edge.travelDistance});
      for(const angle of [12,25,36,55])for(const diff of [-10,-5,-2,-1,0,1,3,5,10]){
        const trajectory=angle<20?"liner":"fly";
        const driveArc={trajectory,angle,speedKmh:150,seconds:4,heightRatio:Math.tan(angle*Math.PI/180)/4,
          rangeMeters:(edge.travelDistance*scale+diff)/(getCurrentStadium().airCarryScale??1)};
        const h=buildBattedBall(1.3,direction,hitLabels.fly,{preserveUnifiedDirection:true,directionSweet:1/sprayTuning.flightDamping,driveArc});
        const path=createLiveBallPath(h);
        const key=h.domeRule?.kind|| (h.groundRuleDouble?"rule":h.wallHit?"wall":h.fenceOver?"over":"short");
        kinds[key]=(kinds[key]||0)+1;
        n++;
        if(!path||h.domeRule?.kind)continue;
        const f=path.fence;
        assert(f);
        const q=Math.min(1,f.travelDistance/h.distance),u=q+(h.isLiner?.035:.068)*q*(1-q);
        const z=4*u*(1-u)*h.maxHeight;
        assert.equal(h.fenceOver,h.distance>f.travelDistance&&z>f.fenceHeight+1e-8,name+" "+diff);
        assert.equal(h.wallHit,h.distance>f.travelDistance&&!h.fenceOver);
        if(h.wallHit||h.fenceOver){
          assert(Math.abs(liveBallHeight(h,path,path.wallTime)-z)<.01);
          assert(dist(liveBallPoint(h,path,path.wallTime),f.point)<.01);
        }
        if(path.rebound){
          const t=path.wallTime;
          assert(dist(liveBallPoint(h,path,t-.00001),f.point)<.1);
          assert(!isPastOutfieldFence(liveBallPoint(h,path,t+.12)));
        }
      }
    }
  }
  applyStadiumPreset("fireworks");
  const samples=[];
  for(const [type,power,speed,angle,range,seconds] of [
    ["softGrounder",.16,40],["grounder",.54,90],["hardGrounder",1,135],["scorchingGrounder",1.35,165],
    ["fly",1.25,158,12,42,1.1],["fly",1.25,150,16,68,1.7],
    ["fly",.72,102,34,67,3.2],["fly",.64,98,55,55,4.5]
  ]){
    const driveArc=angle?{angle,trajectory:angle<20?"liner":"fly",speedKmh:speed,seconds,rangeMeters:range,heightRatio:Math.tan(angle*Math.PI/180)/4}:null;
    const h=buildBattedBall(power,unit,hitLabels[type],{groundSpeedKmh:speed,driveArc,preserveUnifiedDirection:true,directionSweet:1/sprayTuning.flightDamping});
    const path=createLiveBallPath(h),at=t=>liveBallPoint(h,path,t),t=h.ballTime;
    const before=dist(at(t-.001),at(t))*1000,after=dist(at(t+.001),at(t))*1000;
    const end=Math.min(path.wallTime,path.startTime+path.duration);
    let prev=before;
    for(let i=0;t+(i+1)/240<=end;i++){
      const a=at(t+i/240),b=at(t+(i+1)/240);
      const speed=dist(a,b)*240;
      assert(b.y<=a.y+.000001 && speed<=prev+.001 && speed>0,type+" "+speed+" "+prev);
      prev=speed;
    }
    assert(Math.abs(liveBallHeight(h,path,t))<.001);
    samples.push([type,angle||0,Math.round(before),Math.round(after),+(after/before).toFixed(3),Math.round(dist(at(t),at(end)))]);
  }
  // A left-field landing exactly on the polygon must rebound inside.
  gameClock.sampled=10000;
  startTrial(1869984);
  const p=defenseState;
  for(let n=1;n<=540&&!p.catchVisual;n++){
    gameClock.sampled=10000+n*tickMs;
    update(tickMs);
  }
  assert(p.wallContactTime&&p.catchVisual?.fielderRole==="L"&&!p.catchVisual.caughtInAir);
  console.log("Corner pickup",p.wallContactTime,p.catchVisual.startTime);
  const bunt=buildBattedBall(.22,unit,hitLabels.grounder,{isBunt:true,buntQuality:.9});
  assert.equal(createLiveBallPath(bunt),null);
  return {n,kinds,samples};
}
if(require.main===module){
  const test=opts=>engine(false,scene,opts);
  const before=engine(true,contacts,{swing:1.20}),after=engine(false,contacts);
  assert.deepEqual(after,before);
  assert(after.length===32&&after.every(Boolean));
  console.log("Pre-contact",after.length,after.filter(c=>c.isContact).length);
  console.log("Paths",engine(false,paths));
  for(const hz of [30,60,120]){
    const results=cases.map(c=>test({...c,hz}));
    for(const v of results){
      assert(v.done && v.over<=.01 && !(v.surface&&v.air),JSON.stringify(v));
      assert.equal(new Set(v.bases).size,v.bases.length);
    }
    const [a,b,c,d,e,f,g,h,i,j,k]=results;
    assert(a.air && a.lead<.21 && !a.runOut && a.returned);
    assert(b.air&&b.returned&&!b.runOut&&c.lead>.22&&c.surface==="ground"&&c.release-c.hit<.08);
    assert(d.tag&&d.runs===1&&d.target==="home");
    assert(!e.air&&e.role==="C"&&e.runs===1&&e.surface==="ground");
    // A late throw home can now be followed by a return throw to third.
    // 拡張後は中央右で捕球が遅れ、走者は本塁に突入せず二塁での攻防になる。
    assert(f.wall&&f.wall<f.caught&&f.release-f.wall<.08&&f.targets.includes("second"));
    // 中央寄りの早い処理では、本塁返球から三塁への転送まで確認する。
    const backHome=test({...cases[5],x:.06,hz,frameClock:true});
    assert(backHome.wall && backHome.targets.includes("home") && backHome.targets.at(-1)==="third");
    assert(f.outs===1 && !f.runs && f.bases.length===2);
    assert(g.jump&&g.air&&g.tag&&g.target==="third"&&!g.wall);
    assert(h.lead>.8&&h.air&&!h.runs&&!h.bases.length);
    assert(i.runOut&&i.outs===2);
    assert(j.surface==="ground"&&j.role==="C");
    assert(k.hr&&k.runs===2&&!k.air);
    if(hz===60)console.log("Plays",JSON.stringify(results));
    console.log("Passed",hz,"Hz");
  }
  // The actual frame clock accumulates browser frames into 60 Hz updates.
  for(const c of cases){
    const frames=[30,60,120].map(hz=>{
      const {caught,wall,air,hr,tag,runs,outs,bases,done}=test({...c,hz,frameClock:true});
      assert(done);
      return {caught,wall,air,hr,tag,runs,outs,bases};
    });
    assert.deepEqual(frames[0],frames[1],"frame clock "+c.id);
    assert.deepEqual(frames[1],frames[2],"frame clock "+c.id);
  }
  console.log("Frame clock 30/60/120 passed");
  const normal=test({id:"ordinary",seed:1,delta:-1,depth:114});
  assert(normal.air&&normal.jump===false);
  const arrival=[116,99,98,58].map(depth=>test({...cases[6],depth}));
  assert.deepEqual(arrival.map(p=>!!p.jump),[true,true,false,false]);
  assert(arrival.slice(2).every(p=>p.wall&&p.caught>=p.wall));
  console.log("Arrival",arrival.map(v=>[v.ready,v.caught,v.wall]));
  for(const top of [-.05,0,.05]){
    const v=test({...cases[10],top});
    assert(top>0?v.hr&&!v.wall:!v.hr&&v.wall&&!v.air);
  }
  const manual=test({id:"manual",mode:"versus",seed:1,manual:true,command:true});
  assert(manual.manualOK&&manual.runOut&&manual.outs===2);
  const auto=test({id:"auto",mode:"versus",seed:1});
  assert(auto.air&&auto.returned&&!auto.runOut);
  const drop=test({id:"drop",mode:"versus",seed:66});
  assert(drop.dropped&&drop.release&&drop.release-drop.dropped<.04&&!drop.runOut);
  console.log("Drop",drop.dropped,drop.release);
  const ratings=[3,5,7,10];
  for(const meters of [52,74,99]){
    const matrix=ratings.map(run=>ratings.map(arm=>{
      const v=test({...cases[3],meters,run,arm,seed:1});
      assert(v.done);
      return v.tag?1:0;
    }).join(""));
    console.log("Tags",meters,matrix);
  }
  const baseline=engine(true,survey),current=engine(false,survey);
  console.log("Before",JSON.stringify(baseline),"After",JSON.stringify(current));
  const r=current.totals;
  assert(!r.changed&&!r.impactOut&&!r.timeout&&!r.stall&&!r.lateFair&&!r.uncollected);
  assert(r.lead<baseline.totals.lead && r.returns<baseline.totals.returns);
  if(process.argv.includes("--parks")){
    const all=engine(false,survey,{n:1100,parks:true});
    console.log("Parks",JSON.stringify(all));
    assert(!all.totals.timeout&&!all.totals.impactOut&&!all.totals.uncollected);
  }
}
