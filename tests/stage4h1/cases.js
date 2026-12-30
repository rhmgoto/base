"use strict";
const {simulate,raw,fs,path}=require("./engine");
function play({n}){
  let clock=10000,rng,record;
  const rand=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  Math.random=rand;
  const scored=new Set(),runScored=recordBatterRunScored;
  recordBatterRunScored=(team,r)=>{if(team==="away")scored.add(r?.id);return runScored(team,r)};
  const pa=recordBatterPlateAppearance;
  recordBatterPlateAppearance=(kind,...rest)=>{record=kind;return pa(kind,...rest)};
  const result=[],bags=["first","second","third"],ability=[1,3,5,6,8,10,14];
  stadiumSelect.value="fireworks";modeSelect.value="watch";firstBatSelect.value="away";
  awayPresetSelect.value="tigers";homePresetSelect.value="dodgers";
  for(let i=0;i<n;i++){
    const seed=913507+7919*i,lv=i%5+1,outs=i%3,mask=i%8;
    rng=seed;gameClock.sampled=clock+=600;
    cpuAI.configure({home:lv,away:lv});startGame("watch");gameShow?.reset();
    rng=seed;rand();record="";
    count.outs=outs;bases=createEmptyBases();
    const pick=a=>a[Math.floor(rand()*a.length)];
    const run=pick([2,5,9]),fielding=pick(ability),arm=pick(ability),power=pick([3,5,6,8,10]);
    const bunt=i%11===0,angle=bunt?0:pick([-9,-5,-1,3,6,10,13,15,17,18,19,21,24,27,30,33,38,44,52]);
    const q=.42+rand()*.58,x=(rand()*2-1)*1.38,direction=normalize({x,y:-1});
    const state=bags.map((k,j)=>{if(!(mask&(1<<j)))return 0;const r=pick([2,5,9]);bases[k]=makeBaseRunner({id:"r"+j,name:"R",run:r});return r});
    activeBatter={...activeBatter,run,power,meet:6};
    selected.home.batters=selected.home.batters.map(e=>({...e,player:{...e.player,infieldDefense:fielding,outfieldDefense:fielding,arm}}));
    const profile={direction,unifiedQuality:q,liftGrade:q,exitVelocity:q+.19,preserveUnifiedDirection:true,
      quality:q,feedbackScore:q,directionSweet:1/sprayTuning.flightDamping};
    const c=bunt?makeBuntGrounderResultFromProfile({...profile,isBunt:true,buntQuality:q,power:.09,launchAngle:0}):makeContactDrive(profile,angle,false);
    const input=JSON.stringify([seed,outs,state,lv,fielding,arm,activeBatter.id,run,power,activeBatter.meet,direction,c,rng]);
    startDefensePlay(c.label,c.kind,c.power,0,direction,c.battedProfile);
    const p=defenseState,h=p.battedBall,r=p.runner;
    if(!h||p.foulPlay||h.isFoulBall)continue;
    const start=new Map(p.fielders.map(f=>[f.role,getDefenseFielderSimulationPosition(f)])),began=new Map();
    let outBase="",touched=0,firstThrowRuns=null,liveRunners=[];
    scored.clear();
    const initial=JSON.stringify([h.direction,h.launchAngleDegrees,h.exitSpeedKmh,h.power,h.isBunt]);
    let tag=false,wall=false,err=false,toss=[],seen=new Set(),outsAt=new Set(),relay=false;
    for(let j=0;p===defenseState&&gamePhase==="defense"&&p.active;j++){
      assert(j<2400,"stuck "+i);gameClock.sampled=clock+=tickMs;update(tickMs);
      const t=(clock-p.startTime)/1000;
      if(!p.catchVisual)for(const f of p.fielders){
        if(began.has(f.role))continue;
        const a=start.get(f.role),b=getDefenseFielderSimulationPosition(f);
        if(Math.hypot(a.x-b.x,a.y-b.y)>1)began.set(f.role,t);
      }
      if(!r.isOut && !p.clearedFence && !h.fenceOver)touched=Math.max(touched,getDefenseRunnerCompletedBaseIndex(r,t));
      if(p.throw&&t>=p.throw.startTime&&!seen.has(p.throw)){
        if(firstThrowRuns==null)liveRunners=p.baseRunners.filter(b=>!b.isOut&&!(b.arrived&&b.targetBase==="home")&&!scored.has(b.id)).map(b=>b.id);
        firstThrowRuns??=scores.away;seen.add(p.throw);toss.push([p.throw.targetBase,p.throw.throwTime,+!!p.throw.throwTimingSuccess]);
      }
      relay||=!!p.throw?.relay;err||=!!(p.errorRecovery||p.outcome?.fieldingError||p.outcome?.errorRecovered);
      wall||=!!(p.wallContactTime&&h.wallHit);
      tag||=p.baseRunners.some(r=>r.tagUp);
      for(const o of p.completedThrowOuts||[]){
        outsAt.add(o.targetBase);
        if(o.runner===r)outBase=o.targetBase;
      }
    }
    const v=p.catchVisual,role=v?.fielderRole??p.chosenFielder?.role,of=outfielderRoles.includes(role);
    const chase=v&&began.has(role) ? Math.max(0,v.startTime-began.get(role)) : null;
    const nearWall=v&&getFenceBoundaryDistanceForPoint(v.point)-getFenceDistance(v.point)<p.livePath?.warning;
    const returned=liveRunners.filter(id=>scored.has(id)).length;
    result.push({i,input,initial,seed,lv,mask,outs,fielding,arm,power,run,angle,x,q,bunt:+bunt,record,
      ground:+!!h.isGrounder,hr:+!!p.clearedFence,over:+!!h.fenceOver,wall:+wall,wallHit:+!!h.wallHit,role,of:+of,air:+!!v?.caughtInAir,
      jump:+!!v?.fenceJump,near:+!!nearWall,caught:v?.startTime,chase,touched,outBase,scoredAfterThrow:+(firstThrowRuns!=null&&scores.away>firstThrowRuns),tag:+tag,error:+err,preExit:h.exitSpeedKmh,dir:h.direction.x,
      batterOut:+!!r?.isOut,target:r?.targetBase,live:liveRunners.length,returned,outsAt:[...outsAt],runs:scores.away,toss,relay:+relay,
      dp:+(p.completedThrowOuts?.length>=2||count.outs-outs>=2),duration:(clock-p.startTime)/1000});
  }
  return result;
}
if(require.main===module){
  const stage=process.argv[2]||"E",n=+(process.argv[3]||1600);
  const a=simulate(stage,play,{n});
  fs.writeFileSync(path.join(raw,stage+".json"),JSON.stringify(a));
  console.log(stage,a.length,Object.fromEntries([...new Set(a.map(x=>x.record))].map(k=>[k,a.filter(x=>x.record===k).length])),a.filter(x=>x.wall).length,a.filter(x=>x.over).length);
}
module.exports=play;
