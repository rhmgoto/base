"use strict";
const {simulate,read,writer,replace}=require("./engine");
const [task="probe",start="0",end="100",method="base"]=process.argv.slice(2);
const name=task+"-"+start+"-"+method;
let ext=replace(read("batting-analyzer.js"),'n<1200&&gamePhase==="defense"','settings.defense&&n<1200&&gamePhase==="defense"');
ext=replace(ext,'meet:settings.meet??hitter.meet','run:settings.run??hitter.run,meet:settings.meet??hitter.meet');
ext=replace(ext,'const initialPlate=ball.plateTime;','const initialPlate=ball.plateTime; pitch.initialPlate=initialPlate;pitch.plateTicks=0;');
ext=replace(ext,'update(settings.dt||tickMs);','if(ball.inPitch&&isBallTouchingHomePlate())pitch.plateTicks++;update(settings.dt||tickMs);');
function grid({task,start,end,emit,method}){
  const a=window.battingAnalyzer,base={seed:820001,exact:true,observe:true,side:"R",pitchType:"normal",speed:145,curve:0,
    batterId:"otani",pitcherId:"shohei",meet:5,power:5,position:"initial",method:"strong",mode:"zoneTiming",
    course:"middle",delay:-160,dt:5};
  const real=recordBatterPlateAppearance;
  let outcome;
  recordBatterPlateAppearance=(type,...rest)=>{outcome=type;return real(type,...rest)};
  const sides=["R","L"], positions=["initial","near","away","front","back"], speeds=[100,110,120,130,140,150,160,165];
  const pairs=[[3,3],[5,5],[10,3],[3,10],[10,10],[7,7],[1,1]];
  const mirror=s=>s==="R"?1:-1;
  const range=(lo,hi,inc)=>Array.from({length:1+Math.floor((hi-lo)/inc)},(_,i)=>lo+i*inc);
  function border(type){
    let lo=0,hi=100;
    for(let i=0;i<36;i++){const x=(lo+hi)/2;if(isBallTouchingHomePlate(field.plateX+x,field.plateY,getPitchRadius(type)))lo=x;else hi=x}
    return lo;
  }
  const edge=border("normal"),dia=getPitchRadius("normal")*2;
  const lanes=[0,...[1,-1].flatMap(s=>[.25,.5,.75,.9].map(t=>s*edge*t).concat([-.25,-.025,.25,.5,.75,1,1.5,2].map(t=>s*(edge+dia*t))))];
  const takes=new Map();
  function take(s){
    const key=[s.side,s.seed,s.meet,s.speed,s.pitchType,s.position,s.dt,s.curve,s.targetX,s.exact].join();
    if(!takes.has(key)){
      const u=a.runTrial({...s,method:"take",defense:false}),p=u.pitch;
      const cross=ball.plateCrossingTime;
      takes.set(key,{take:p.result.kind,cross:p.crossingX,arrival:cross!=null?cross-p.start:null,
        travel:cross!=null?cross-p.release:null,plate:p.plateTicks*s.dt,yellow:u.timeInside,ideal:cross!=null?cross-p.initialPlate-157.5:null,
        predicted:p.initialPlate-p.start,speed:p.delivery.speedKmh});
    }
    return takes.get(key);
  }
  function trial(spec,i,delay,defense=false,meta={}){
    const s={...base,...spec,course:"x",defense,delay};
    s.targetX??=field.plateX+mirror(s.side)*lanes[i];
    const t=take(s);
    if(meta.offset!=null)s.delay=(t.ideal??-157.5)+meta.offset;
    outcome=null;
    const u=a.runTrial(s),p=u.pitch,m=p.contact,r=p.result,b=r.profile,f=p.flight??defenseState.battedBall;
    const d=f?.direction??r.direction,angle=d?Math.atan2(d.x*mirror(s.side),-d.y)*180/Math.PI:null;
    const foul=r.kind==="foul"||!!p.fieldFoul;
    const rad=getPitchRadius(s.pitchType);
    const row={task,i,seed:s.seed,side:s.side,M:s.meet,P:s.power,run:activeBatter.run,pos:s.position,arm:p.pitcher.throws,
      pitcher:p.pitcher.id,batter:p.batter.id,fast:activePitcher.fastKmh,stuff:p.pitcher.stuff,control:p.pitcher.control,
      fatigue:getStaminaFatigueScore(activePitcher),em:p.batter.effectiveMeet,ep:p.batter.effectivePower,
      kind:s.pitchType,curve:s.curve,dt:s.dt,exact:s.exact,aim:s.targetX,target:p.delivery.targetX,diameter:rad*2,
      ...t,edge:t.cross!=null?(Math.abs(t.cross-field.plateX)-border(s.pitchType))/(2*rad):null,
      shift:t.cross!=null?t.cross-p.delivery.targetX:null,px:p.batter.x,py:p.batter.y,delay:s.delay,applied:u.actualDelay,
      err:m?.timeDiff??(t.ideal!=null&&u.actualDelay!=null?u.actualDelay-t.ideal:null),contact:+!!m,miss:+(r.label==="空振り"),
      label:r.label,body:p.body?.region,foul:+foul,angle,defense,outcome, ...meta};
    if(m){
      const bat=getRawBatSegment(m.progress);
      Object.assign(row,{first:m.firstReachMs,chosen:m.contactMs,sample:m.sampleTime-p.start,progress:m.progress,
        batAngle:Math.atan2(bat.y2-bat.y1,bat.x2-bat.x1)*180/Math.PI,batSpeed:m.speed.point,x:m.x,y:m.y,
        near:m.nearest.distance,reach:m.contactRange,region:m.impact.region,d:m.barrelScore,s:m.sweetSpotScore,z:m.zoneScore,
        t:m.timingScore,zr:m.zoneDistanceRate,init:m.quality,raw:m.rawQuality,q:p.unified?.quality,
        total:getBattingFeedbackBalancedScore(getBattingFeedbackScoreInput(m,b)),rescue:m.contactRescueUse,extra:m.edgeExtendedUse,
        chase:m.chasePenalty,sp:m.sweetSpotPenalty,stuffLoss:m.stuffPenalty,ease:m.goodContactEase,boost:m.yellowZoneBoost,
        roll:p.unified?.qualityRoll,draw:p.unified?.roll,v:f?.exitSpeedKmh,dist:f?.flightDistanceMeters,
        launch:f?.launchAngleDegrees,tr:f?.trajectory,pop:+(r.label===hitLabels.popup),over:+!!defenseState.battedBall?.fenceOver,
        fielder:defenseState.chosenFielder?.role});
    }
    assert(p.mode==="zoneTiming"&&r.kind);
    emit(row);
    return row;
  }
  if(task==="probe")for(const i of [0,3,6,18,19,24])for(const delay of [-160,-120])trial({},i,delay,true);
  if(task==="dir"||task==="speed"){
    for(const side of sides)for(const speed of task==="dir"?[130,145,160]:speeds)for(const i of [15,0,3])
      for(let k=start;k<end;k++)for(const delay of range(-320,80,5))
        trial({side,speed,seed:820001+173*k},i,delay,task==="dir"||k<2);
  }
  if(task==="ability"){
    for(let j=start;j<end;j++){
      const meet=1+Math.floor(j/10),power=1+j%10;
      for(const side of sides)for(const i of [0,3,15,6,18])for(const delay of range(-260,-60,5))
        trial({side,meet,power,seed:17000+(delay+260)*31},i,delay,true);
    }
  }
  if(task==="course"){
    for(const [meet,power] of pairs.slice(start,end))for(const position of positions)for(let i=0;i<lanes.length;i++){
      const scores=new Map();
      for(const k of [0,1])for(const delay of range(-300,0,5)){
        const r=trial({meet,power,position,seed:27001+k*173},i,delay,position==="initial"&&delay%10===0);
        scores.set(delay,(scores.get(delay)||0)+(r.foul?0:r.q??0));
      }
      const best=[...scores].sort((a,b)=>b[1]-a[1]||Math.abs(a[0]+160)-Math.abs(b[0]+160))[0];
      for(let k=0;k<12;k++)trial({meet,power,position,seed:47001+k*173},i,best[0],true,{hold:1});
    }
  }
  if(task==="virtual"){
    for(const [meet,power] of pairs.slice(0,5))for(const speed of [100,145,160])for(const i of [0,3,15,6,18])
      for(const delay of range(-260,-60,5))for(let k=start;k<end;k++)
        trial({meet,power,speed,side:k%2?"L":"R",seed:61001+k*179+(delay+260)*17},i,delay,k<2);
  }
  if(task==="edge"){
    let lo=edge,hi=edge+2*dia;
    for(let j=0;j<26;j++){
      const x=(lo+hi)/2;
      if(take({...base,course:"x",targetX:field.plateX+x}).take==="strike")lo=x;else hi=x;
    }
    console.log("take boundary",lo,dia);
    for(const [meet,power] of pairs.slice(start,end))for(const position of positions)
      for(const i of [5,6,7,8,9,10,11,12,17,18,19,20,21,22,23,24]){
        const targetX=field.plateX+Math.sign(lanes[i])*(lo+Math.abs(lanes[i])-edge);
        const scores=new Map();
        for(let k=0;k<2;k++)for(const delay of range(-280,-40,10)){
          const r=trial({meet,power,position,seed:31234+k*191,targetX},i,delay,position==="initial",{boundary:lo});
          scores.set(delay,(scores.get(delay)||0)+(r.foul?0:r.q??0));
        }
        const best=[...scores].sort((a,b)=>b[1]-a[1]||Math.abs(a[0]+160)-Math.abs(b[0]+160))[0];
        for(let k=0;k<16;k++)trial({meet,power,position,seed:57431+k*179,targetX},i,best[0],true,{boundary:lo,hold:1});
      }
  }
  if(task==="verify"){
    let seed=35017219;
    for(let n=0;n<48;n++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      for(const {M,P,pos,delay,i,origin} of args.jobs){
        const targetX=field.plateX+lanes[i]+(origin==="edge"?Math.sign(lanes[i])*(52.339313387696166-edge):0);
        trial({meet:M,power:P,position:pos,seed,targetX},i,delay,true,{origin});
      }
    }
  }
  if(task==="target"){
    for(const side of sides)for(const i of [18,6])for(const position of ["initial",i===6?"near":"away"])for(let n=start;n<end;n++){
      const pitchType=i===18?"fast":"normal";
      const s={...base,side,meet:10,power:10,position,course:"x",speed:i===18?160:130,pitchType,
        curve:i===18?0:mirror(side),seed:54010+131*n};
      const x=field.plateX+(i===18?-1:1)*mirror(side)*(border(pitchType)-.05*getPitchRadius(pitchType));
      s.targetX=x;
      for(let j=0;j<4;j++){
        const u=take(s);
        if(u.cross==null||Math.abs(u.cross-x)<.01)break;
        s.targetX+=x-u.cross;
      }
      for(let delay=-230;delay<=-90;delay+=10)trial(s,i,delay,true,{goal:x});
    }
  }
  if(task==="power"){
    for(const power of [3,5,7,10])for(let n=start;n<end;n++)for(const i of [0,3,15,6,18])
      trial({power,seed:188001+n*131,side:n%2?"L":"R",dt:tickMs},i,0,true,{offset:gaussian(n)*50});
  }
  // Each pseudo-operator gets the same normal deviate across speeds and conditions.
  function gaussian(n){
    const u=key=>{let r=key>>>0;for(let i=0;i<4;i++)r=(Math.imul(r,1664525)+1013904223)>>>0;return (r+.5)/4294967296};
    return Math.sqrt(-2*Math.log(u(n+701)))*Math.cos(Math.PI*2*u(9001+Math.imul(127,n)));
  }
  if(task==="noise"){
    for(const dt of [5,tickMs])for(const speed of speeds)for(const i of [0,15,3])for(let n=start;n<end;n++){
      const spec={dt,speed,seed:77000+n*71,side:n%2?"L":"R"};
      for(const sd of [0,15,30,50,80])trial(spec,i,0,false,{sd,offset:sd*gaussian(n)});
    }
  }
  if(task==="pitch"){
    for(const group of ["native","matched","aim"])for(const pitchType of ["normal","fast","slow","special"])
      for(const curve of [0,1,-1])for(let n=start;n<end;n++)for(const i of [0,15,3]){
        const side=n%2?"L":"R",x=field.plateX+mirror(side)*lanes[i];
        const spec={...base,course:"x",dt:tickMs,speed:group==="native"?0:145,side,pitchType,curve:curve*mirror(side),seed:99000+n*179,targetX:x};
        if(group==="matched")for(let loop=0;loop<4;loop++){
          const u=take(spec);
          if(u.cross==null||Math.abs(u.cross-x)<.01)break;
          spec.targetX+=x-u.cross;
        }
        trial(spec,i,0,true,{group,bend:curve,offset:50*gaussian(n),goal:x});
      }
  }
  if(task==="pace"){
    for(const [prev,speed] of [[160,160],[160,140],[160,120],[160,100],[100,160],[120,160],[140,160]])
      for(const i of [0,15,3])for(let n=start;n<end;n++){
        const s={...base,course:"x",dt:tickMs,speed,side:n%2?"L":"R",seed:83001+n*179};
        s.targetX=field.plateX+mirror(s.side)*lanes[i];
        const diff=take({...s,speed:prev}).travel-take(s).travel;
        for(const use of [0,.5,1])trial(s,i,0,false,{prev,use,offset:diff*use});
      }
  }
  if(task==="runner")for(const run of [2,5,9])for(let n=start;n<end;n++)for(const i of [0,3,15])
    trial({run,seed:94001+n*179,dt:tickMs},i,0,true,{offset:gaussian(n)*45});
}
const transform=method==="base"?s=>s:require("./variants")(method);
let jobs=[];
if(task==="verify")for(const origin of ["course","edge"]){
  const [head,...rows]=read("docs/audit35/"+origin+"-best.csv").trim().split("\n").map(r=>r.split(","));
  for(const r of rows){
    const get=k=>r[head.indexOf(k)];
    jobs.push({origin,M:+get("M"),P:+get("P"),i:+get("i"),pos:get("pos"),delay:+get("delay")});
  }
}
simulate(ext,grid,{jobs,task,start:+start,end:+end,method,emit:writer(name)},transform);

