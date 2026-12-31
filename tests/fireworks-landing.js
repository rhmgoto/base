"use strict";

// node tests/fireworks-landing.js
const {simulate,read}=require("./audit35/engine");
simulate(read("fireworks-stands.js"),function(){
  const origin=getFenceCenter();
  const types=new Set();
  const caught=new Set();
  const brush=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{
    get:(obj,key)=>obj[key]??(()=>{})
  });
  const points=getActiveFencePolyline();
  const rand=Math.random;
  Math.random=()=>{throw Error("Stadium illustration changed gameplay RNG")};
  fireworksOutfield={terraces:FireworksStands.build(brush,
    x=>fireworksRimY(origin.x+x,points)-origin.y,fireworksSeats)};
  function check(angle,over,expected){
    const direction={x:Math.sin(angle),y:-Math.cos(angle)};
    const fence=getFenceIntersectionFromPoint(origin,direction);
    const distance=fence.travelDistance+over;
    const hit={origin,direction,trajectory:"fly",maxHeight:540,ballTime:4,fenceOver:true,
      flightDistance:distance,target:{x:origin.x+direction.x*distance,y:origin.y+direction.y*distance}};
    const path=createLiveBallPath(hit);
    defenseState.livePath=path;
    const saved=JSON.stringify({hit,path});
    const height=liveBallHeight(hit,path,path.wallTime);
    assert(height>fence.fenceHeight);
    const contact=getFireworksLanding(hit,path);
    const {start,time}=contact;
    types.add(contact.kind);
    if(!["lower","upper"].includes(contact.kind))assert(!contact.fan);
    if(contact.fan){
      const f=contact.fan;
      assert.equal(f.kind,contact.kind);
      caught.add(f.glove?"glove":"hand");
      for(const reduced of [false,true]){
        const pose=FireworksStands.pose(f,0,reduced);
        assert(Math.abs(f.x+pose.x*f.size-contact.x)<.001);
        assert(Math.abs(f.y+pose.y*f.size-contact.y)<.001);
        assert(FireworksStands.pose(f,.35,reduced).y < -20);
        for(const age of [-.21,-.1,0,.15,.3,.62,1.1])FireworksStands.animate(brush,contact,age,reduced);
      }
    }
    if(expected)assert.equal(contact.kind,expected);
    assert.equal(start,path.wallTime);
    assert(time>start && time<hit.ballTime);
    assert(contact.gap<=.001);
    const atFence=contact.pointAt(start);
    assert(Math.abs(atFence.x-fence.point.x)<.01);
    assert(Math.abs(atFence.y-(fence.point.y-getDefenseBallVisualHeightOffset(height,hit)))<.01);
    if(contact.kind==="outside"){
      // 位置だけでなく、柵をまたぐ前後の画面投影速度も連続する。
      const dt=.001;
      const before=liveBallPoint(hit,path,start-dt);
      const y=before.y-getDefenseBallVisualHeightOffset(liveBallHeight(hit,path,start-dt),hit);
      const after=contact.pointAt(start+dt);
      assert(Math.hypot(after.x+before.x-2*atFence.x,after.y+y-2*atFence.y)/dt<12);
      // 左右どちらへの場外弾でも、カメラが球を追い越さないこと。
      const previous=defenseState, clock=gameClock.sampled;
      gameClock.sampled=10000;
      defenseState={...previous,active:true,battedBall:hit,standLanding:contact,clearedFence:true};
      let lastX;
      for(let i=0;i<=60;i++){
        const t=lerp(start,time,i/60);
        defenseState.startTime=gameNow()-t*1000;
        const camera=getHomeRunCameraOffset();
        const x=contact.pointAt(t).x*camera.scale+camera.x;
        if(i) assert((x-lastX)*direction.x>=-1e-6);
        lastX=x;
      }
      defenseState=previous;
      gameClock.sampled=clock;
    }
    let last=atFence;
    for(let i=1;i<=120;i++){
      const p=contact.pointAt(lerp(start,time,i/120));
      assert(Number.isFinite(p.x) && Number.isFinite(p.y));
      assert(Math.hypot(p.x-last.x,p.y-last.y)<10);
      assert((p.x-last.x)*direction.x>=-1e-6);
      assert(p.y<=fireworksRimY(p.x,getActiveFencePolyline())+.01);
      last=p;
    }
    assert.equal(last.x,contact.x);
    assert.equal(last.y,contact.y);
    assert.deepEqual(contact.pointAt(time+.5),last);
    assert.equal(JSON.stringify({hit,path}),saved);
  }
  check(0,225,"rail");
  check(0,480,"board");
  check(0,1600,"outside");
  for(const side of [-1,1]){
    check(side*.47,400,"lower");
    check(side*.47,530,"aisle");
    check(side*.47,760,"upper");
    check(side*.47,1200,"outside");
    for(const angle of [.11,.26,.62,.81,.92]){
      for(const distance of [300,420,680,920,1300])check(side*angle,distance);
    }
  }
  assert.deepEqual([...caught].sort(),["glove","hand"]);
  Math.random=rand;
  console.log("Fireworks landing, continuous flight and unchanged hit/path:",[...types],[...caught]);
});
