"use strict";
const fs=require("node:fs"), path=require("node:path");
const {root,simulateWith}=require("./audit-harness");
// 投球開始から打球発生まで本体を通す。守備以降は sweet-spot-games.js で検証。
const analyzer=fs.readFileSync(path.join(root,"batting-analyzer.js"),"utf8")
  .replace('n<1200&&gamePhase==="defense"','false&&gamePhase==="defense"');

function verify(seeds) {
  const a=window.battingAnalyzer;
  const base={seed:820001,exact:true,observe:true,side:"R",pitchType:"normal",speed:145,curve:0,
    batterId:"otani",pitcherId:"shohei",meet:5,power:5,position:"initial",method:"strong",
    course:"middle",offset:-.025,delay:-160,dt:5};
  const run=opts=>a.runTrial({...base,mode:"zoneTiming",...opts}).pitch;
  const rows=a.matrix("zones",{...base,reps:1});
  assert.equal(rows.length,1134);
  for(let i=0;i<rows.length;i+=2){
    const {mode,series,...input}=rows[i],{mode:other,series:label,...again}=rows[i+1];
    assert(mode==="threeRegion"&&other==="zoneTiming"&&label!==series);
    assert.deepEqual(input,again);
  }
  // Check the entire contour including slanted edges, corners, marker and both batting sides.
  for(const meet of [1,3,5,7,10,12]){
    run({meet});
    const points=getGoodContactZonePoints(),center=getPolygonCenter(points),marker=getGoodContactZoneCenterMarkerRadius();
    for(const radius of [0,6,9,12])for(let j=0;j<36;j++){
      const dx=Math.cos(j*Math.PI/18),dy=Math.sin(j*Math.PI/18);
      let last=0;
      for(let r=0;r<=108;r+=.5){
        const x=center.x+r*dx,y=center.y+r*dy;
        const rate=zoneDistanceRateForPoints(x,y,radius,points,center,marker);
        assert(Number.isFinite(rate)&&rate+1e-6>=last,"zone reversal "+[meet,radius,j,r,last,rate]);
        if(r<=marker)assert.equal(rate,0);
        if(rate>100.000001||rate<99.999999)assert.equal(rate<100,isBallInGoodContactZone(x,y,radius));
        if(radius>0)assert(rate-last<10);
        last=rate;
      }
    }
  }
  for(const side of ["L","R"]){
    const bunt={side,method:"bunt"};
    const before=run({...bunt,mode:"threeRegion"}),after=run(bunt);
    assert.deepEqual(before.result,after.result);
    assert.deepEqual(before.contact,after.contact);
    for(const speed of [100,130,145,160]){
      const ideal=-swingTimeAtProgress(.56);
      const hits=[-60,0,60].map(offset=>run({meet:10,speed,side,delay:ideal+offset}).contact);
      assert(hits.every(m=>m?.swingTiming));
      const [early,good,late]=hits;
      assert(early.timeDiff < -35 && late.timeDiff > 35 && Math.abs(good.timeDiff)<12);
      assert.equal(good.timingScore,1);
      for(const m of [early,late]){
        assert.equal(m.timingScore,1/(1+(Math.max(0,Math.abs(m.timeDiff)-16)/58)**2));
      }
    }
  }
  const out=[];
  for(const dt of [5,tickMs]){
    const summary={step:dt,changes:0};
    for(const [name,settings] of [
      ["middle5",{}],["middle10",{meet:10}],["edge5",{course:"outsideEdge"}],
      ["edge10",{course:"outsideEdge",meet:10}],["near",{course:"outsideEdge",position:"near"}],
      ["chase",{course:"outsideEdge",position:"near",offset:1}]
    ]){
      const old=[],current=[];
      // A single speed always crosses the new outside edge at the same
      // point in a frame. Sample nearby speeds for both meet ratings.
      const speeds=settings.course==="outsideEdge" ? [143,144,145,146,147] : [base.speed];
      for(const speed of speeds)for(const side of ["R","L"])for(let i=0;i<seeds;i++)for(let delay=-220;delay<=-120;delay+=dt===5?5:10) {
        const s={speed,side,seed:820001+i*173,delay,dt,...settings};
        const p=run({...s,mode:"threeRegion"}),q=run(s);
        assert.equal(q.mode,"zoneTiming");
        assert.equal(p.delivery.intendedX,q.delivery.intendedX);
        if(!!p.contact!==!!q.contact)summary.changes++;
        if(p.contact)old.push(p);
        if(!q.contact)continue;
        const m=q.contact;
        assert(m.firstReachMs<=m.contactMs+1e-6);
        assert(m.contactRange>=m.nearest.distance-1e-7&&m.progress<=maxRegularSwingContactProgress);
        assert(m.timingScore>=0&&m.timingScore<=1&&m.quality>=0&&m.quality<=1);
        assert.equal(m.sweetSpotScore,m.impact.score);
        current.push(q);
      }
      const describe=list=>{
        const avg=f=>+(list.reduce((v,p)=>v+f(p.contact,p),0)/list.length).toFixed(4);
        return {n:list.length,ms:avg(m=>m.contactMs),timing:avg(m=>m.timingScore),
          zone:avg(m=>m.zoneScore),initial:avg(m=>m.quality),core:avg(m=>+(m.impact.region==="core")),
          fair:avg((m,p)=>+(p.result.kind!=="foul"&&!p.fieldFoul))};
      };
      summary[name]=[describe(old),describe(current)];
    }
    const {middle5,middle10,edge5,edge10,near,chase}=summary;
    assert(Math.abs(middle5[1].ms-middle10[1].ms)<8);
    assert(Math.abs(middle5[1].timing-middle10[1].timing)<.01);
    assert(middle10[1].initial>middle5[1].initial&&middle10[1].initial>middle10[0].initial);
    assert(edge5[1].zone>edge5[0].zone&&near[1].initial>edge5[1].initial);
    assert(middle10[1].zone>edge10[1].zone&&near[1].zone>chase[1].zone);
    assert(Math.abs(edge10[1].ms-edge5[1].ms)<12);
    if(seeds>=32)assert(edge5[1].fair>edge5[0].fair&&near[1].fair>near[0].fair);
    assert(summary.changes===0,"contact changes "+summary.changes);
    out.push(summary);
  }
  return out;
}

function verifyTimingByControl() {
  playerTeam = "away";
  ball.plateCrossingTime = 1000;
  const lead = swingTimeAtProgress(.56);
  for (const [mode,team,players,human] of [
    ["single","away",1,true], ["single","home",1,false], ["watch","away",1,false],
    ["versus","home",2,true], ["practice","away",1,true], ["pitchPractice","away",1,false],
    ["homerDerby","away",1,true], ["homerDerby","home",1,false], ["homerDerby","home",2,true]
  ]) {
    gameMode = mode;
    battingTeam = team;
    homeRunDerbyState.playerCount = players;
    const [just,slight,normal,large,scale] = human ? [16,33,50,75,58] : [10,25,40,60,50];
    for (const sign of [-1,1]) {
      const side = sign < 0 ? "早い" : "遅い";
      for (const ms of [0,just,just+1,slight,slight+1,normal,normal+1,large,large+1,40,60]) {
        const error = ms ? sign * ms : 0;
        swingState.startTime = 1000 - lead + error;
        const timing = getSwingTiming();
        assert.equal(timing.error, error);
        assert.equal(timing.idealLead, lead);
        assert.equal(timing.score, 1 / (1 + (Math.max(0, ms - just) / scale) ** 2));
        const card = battingFeedbackCard({timeDiff:error,swingTiming:timing}, {});
        const label = ms <= just ? "ジャスト" : ms <= slight ? "少し"+side : ms <= normal ? side :
          ms <= large ? "かなり"+side : sign < 0 ? "早すぎる" : "振り遅れ";
        assert.equal(card.timing.split("（")[0], label);
      }
    }
  }
}
simulateWith("",42,verifyTimingByControl);

function verifyPlateCorners(){
  const points=getHomePlatePoints();
  const profile={exitVelocity:1,swingType:"strong"};
  const at=({x,y},opts=profile)=>assessContact({x,y,
    impact:{t:.5,start:0,end:1,score:1},swingTiming:{edge:-1,error:0},
    timingScore:1,zoneDistanceRate:0,barrelScore:1},opts);
  for(const i of [0,1,2,4]){
    const p=points[i],risk=at(p).risk;
    const midway=at({x:(p.x*3+field.plateX)/4,y:p.y}).risk;
    assert(risk>midway && midway>0);
    assert(risk*contactBalance.lossI>.06 && risk*contactBalance.lossI<.07);
    assert(midway>.20,"stronger than the previous shoulder of the corner adjustment");
    assert.equal(risk,at(points[0]).risk);
    assert.equal(at({x:field.plateX,y:p.y}).risk,0);
    assert.equal(at(p,{...profile,isBunt:true}),null);
  }
  assert.equal(at(points[3]).risk,0);
}
simulateWith("",42,verifyPlateCorners);

function verifyPitchContact(){
  gameMode="watch";
  currentPitchType="fast";
  const edge=getHomePlateEdgeXAtY(field.plateY,1);
  const hit={x:field.plateX,y:field.plateY-20};
  Object.assign(ball,{x:hit.x,prevX:hit.x,y:hit.y,prevY:hit.y-10,radius:8,
    inPitch:true,plateCrossingTime:1000,plateCrossingX:null,speedScale:1,staminaMistake:false});
  Object.assign(swingState,{isSwinging:true,type:"strong",isBuntStance:false});
  const reach=ms=>{
    swingState.startTime=1000-swingTimeAtProgress(.56)+ms;
    return swingReachScale(hit);
  };
  assert.equal(reach(0),1);
  // Same visible trajectory on either side, with the actual crossing taking priority.
  for(const sign of [-1,1]){
    const dx=edge-field.plateX+ball.radius;
    hit.x=field.plateX+sign*(dx-4);
    ball.prevX=hit.x;
    ball.x=hit.x+sign*2;
    assert.equal(pitchEdgeAtBat(hit),0);
    const grazing=reach(0);
    ball.plateCrossingX=field.plateX+sign*(dx+12);
    assert(reach(0)<grazing);
    ball.plateCrossingX=null;
  }
  ball.plateCrossingX=field.plateX;
  const plain=reach(140);
  for(const speed of [.6,1.4]){
    ball.speedScale=speed;
    assert(reach(140)<plain && reach(-140)===reach(140));
    assert.equal(reach(0),1);
  }
  ball.speedScale=1;
  for(const mode of ["watch","practice"]){
    gameMode=mode;
    currentPitchType="fast";
    const fast=reach(95);
    currentPitchType="special";
    assert.equal(reach(0),1);
    assert(reach(95)<fast && reach(-95)===reach(95));
    ball.staminaMistake=true;
    assert.equal(reach(95),fast);
    ball.staminaMistake=false;
  }
  swingState.type="bunt";
  swingState.isBuntStance=true;
  assert.equal(reach(160),1);
}
simulateWith("",42,verifyPitchContact);

const count=Number(process.argv[2]||1);
const data=simulateWith(analyzer,42,verify,count);
console.log("Zone and timing",JSON.stringify(data));

