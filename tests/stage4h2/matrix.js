"use strict";
const {simulate,path,raw,fs,assert}=require("./engine");
function grid({jobs}){
  let rng,clock=10000;
  Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
  const result=[];
  const line=getDefensiveLineup;
  for(const [id,job] of jobs.entries()){
    const {ability=5,type,x,depth,hz=60,park="fireworks",seed=3277}=job;
    rng=seed;
    gameClock.sampled=clock+=1000;
    stadiumSelect.value=park;modeSelect.value="watch";firstBatSelect.value="away";
    cpuAI.configure({home:3,away:3});startGame("watch");gameShow?.reset();
    const star=batters.find(b=>b.id==="nagashima");
    getDefensiveLineup=(team)=>line(team).map(f=>{
      if(job.star&&f.role==="SS"){
        const skill=getBatterDefenseRating(star,f.role);
        assert.equal(skill,11);
        return {...f,id:star.id,name:star.name,speed:skill,fielding:skill,arm:star.arm};
      }
      return {...f,speed:ability,fielding:ability};
    });
    const dir=normalize({x,y:-1}),origin={x:field.plateX,y:field.plateY-10};
    const d=getFenceIntersectionFromPoint(origin,dir);
    const unit=getMetersPerBattedBallFieldUnit({direction:dir,fenceTravelDistance:d.travelDistance});
    const ground=["slow","hard","bunt"].includes(type);
    const q=type==="hard"?.96:.19;
    activeBatter={...activeBatter,power:type==="hard"?10:3,meet:6,run:5};
    const profile={direction:dir,quality:q,unifiedQuality:q,liftGrade:q,exitVelocity:q+.19,
      directionSweet:1/sprayTuning.flightDamping,preserveUnifiedDirection:true};
    rng=seed;
    if(ground){
      const c=type==="bunt"?makeBuntGrounderResultFromProfile({...profile,isBunt:true,buntQuality:q,power:.09,launchAngle:0}):makeContactDrive(profile,type==="hard"?3:-5,false);
      startDefensePlay(c.label,c.kind,c.power,0,dir,c.battedProfile);
    }else{
      const angle={shallow:43,short:35,low:7,fast:8,over:18,wall:27,gap:16}[type];
      const speedKmh={shallow:93,short:82,low:107,fast:173,over:150,wall:177,gap:165}[type];
      const seconds=job.seconds??{shallow:3.55,short:2.85,low:1.23,fast:1.09,over:1.82,wall:3.2,gap:1.79}[type];
      const rangeMeters=type==="wall"?unit*d.travelDistance+4:unit*depth;
      const driveArc={rangeMeters,angle,speedKmh,seconds,heightRatio:Math.tan(angle*Math.PI/180)/4,trajectory:angle<20?"liner":"fly"};
      startDefensePlay(hitLabels.fly,"hit",1.2,0,dir,{...profile,driveArc});
    }
    const p=defenseState,h=p.battedBall;
    const input=JSON.stringify([h.target,h.direction,h.launchAngleDegrees,h.exitSpeedKmh,h.ballTime,p.livePath?.end]);
    let miss,air=false,role,first,catchTime,steps=0,relay=false;
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    let prev=p.fielders,previousTime=0;
    gameClock.offset=gameClock.remainder=0;lastFrameTime=clock;
    while(gamePhase==="defense"&&p===defenseState&&p.active){
      assert(++steps<hz*42,"timeout "+id);
      clock+=1000/hz;gameClock.sampled=null;
      advanceGameFrame(clock);gameClock.sampled=clock-gameClock.remainder;
      const t=(gameClock.sampled-p.startTime)/1000;
      if(job.seconds&&p.errorRecovery)miss=p.errorRecovery.type;
      first??=p.coverage?.primary;
      relay||=!!p.throw?.relay;
      if(p.livePath&&!p.unifiedCircleCatchComplete&&!p.errorRecovery){
        assert(!p.throw || p.throw.startTime>t);
        p.fielders.forEach((f,i)=>{
          const jump=dist(getDefenseFielderSimulationPosition(f),getDefenseFielderSimulationPosition(prev[i]));
          assert(jump<=getFielderSpeed(f)*Math.max(t-previousTime,1/60)+.02,"jump "+id);
        });
        if(p.coverage)for(const base of ["first","second","third","home"])assert(p.coverage.cover[base]);
      }
      if(!role&&p.unifiedCircleCatchComplete){
        const v=p.catchVisual;
        role=p.chosenFielder.role;air=!!v?.caughtInAir;catchTime=v?.startTime;
        if(v){
          assert.equal(v.fielderRole,role);
          if(p.livePath)assert(Math.hypot(v.fromX-v.point.x,v.shadowY-v.point.y)<=v.catchRadius+ball.radius+.01);
          if(p.throw && !p.throw.exchange){
            assert(p.throw.startTime>=v.startTime);
            assert(dist(p.throw.from,p.target)<.01);
          }
        }
      }
      prev=p.fielders;previousTime=t;
    }
    result.push({...job,id,input,first,role,air,miss,catchTime,relay,wall:!!p.wallContactTime,clear:!!p.clearedFence});
  }
  return result;
}
const [stage="D+",mode="matrix"]=process.argv.slice(2);
const jobs=[];
for(const ability of [1,3,5,6,8,9,10,14]){
  const add=(type,x,depth)=>jobs.push({type,ability,x,depth});
  for(const type of ["slow","hard"])for(let k=-12;k<=12;k++)add(type,k*.1);
  for(const type of ["low","fast","over","short","shallow"])for(let k=-6;k<=6;k++){
    const x=k*.18;
    add(type,x,({low:1020,fast:1780,over:1850,short:1110,shallow:1440})[type]*Math.hypot(x,1)/Math.hypot(.92*x,1));
  }
  for(const x of [-.6,0,.6])for(const type of ["bunt","wall","gap"])add(type,x,2100);
}
// Fringes of the catch window. Record ordinary pickups separately from drops.
if(mode==="soft"){
  jobs.length=0;
  for(const ability of [3,5,8])for(const d of [1060,1140,1220,1300])
    for(const x of [-.72,-.54,-.36,-.18,0,.18,.36,.54,.72])
      for(const seconds of [2.05,2.35,2.65,2.95])
        jobs.push({type:"short",ability,x,seconds,depth:d*Math.hypot(x,1)/Math.hypot(.92*x,1)});
}
if(mode==="fringe"){
  jobs.length=0;
  for(const ability of [3,5,8])for(const d of [1350,1410,1470])
    for(const x of [-.72,-.54,-.36,-.18,0,.18,.36,.54,.72])
      for(const seconds of [2.65,2.95,3.25,3.55])
        jobs.push({type:"shallow",ability,x,seconds,depth:d*Math.hypot(x,1)/Math.hypot(.92*x,1)});
}
if(mode==="star"){
  const picks=jobs.filter(x=>x.ability===5);
  jobs.length=0;
  for(const p of picks)for(const star of [false,true])jobs.push({...p,star});
}
if(mode==="clock"){
  const picks=jobs.filter(x=>x.ability===6&&Math.abs(x.x)<.7);
  jobs.length=0;
  for(const p of picks)for(const hz of [30,60,120])jobs.push({...p,hz});
}
const rows=simulate(stage,grid,{jobs});
if(mode==="clock")for(let i=0;i<rows.length;i+=3){
  const check=x=>[x.role,x.air,x.clear,x.wall,x.catchTime?.toFixed(5)];
  for(let j=1;j<=2;j++)assert.deepEqual(check(rows[i]),check(rows[i+j]));
}
if(mode==="star"){
  for(let i=0;i<rows.length;i+=2)assert.equal(rows[i].input,rows[i+1].input);
  for(const star of [false,true]){
    const set=rows.filter(r=>r.star===star&&r.role==="SS");
    console.log(star?"Nagashima":"5",set.length,set.filter(r=>r.air).length);
  }
}
fs.writeFileSync(path.join(raw,stage+"-"+mode+".json"),JSON.stringify(rows));
console.log(mode,rows.length,rows.filter(x=>["2B","SS","P"].includes(x.role)).length);
