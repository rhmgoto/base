"use strict";
const {simulateWith,root}=require("./audit-harness");
const fs=require("node:fs"),path=require("node:path");
const ext=["pp-records","game-records","career-stats"].map(k=>fs.readFileSync(path.join(root,k+".js"),"utf8")).join("\n");
const data=simulateWith(ext,17361,function verify(){
  const B=Bayside;
  applyStadiumPreset("fireworks");
  const before=getActiveFencePolyline();
  function begin(){
    stadiumSelect.value="bayside";inningsSelect.value="3";firstBatSelect.value="away";
    startGame("versus");assert(inBayside());
  }
  begin();
  const {home,first,second,third}=defenseField.bases;
  const distance=(a,b)=>Math.hypot((a.x-b.x)/B.X,(a.y-b.y)/B.Y);
  const check=(x,y,e=1e-5)=>assert(Math.abs(x-y)<e,x+" expected "+y);
  const dir=a=>{const v=B.polar(a,1);return normalize({x:v.x-home.x,y:v.y-home.y})};
  const diamond=[first,second,third,home,second,B.mound].map((p,i)=>distance([home,first,second,third,home,home][i],p));
  diamond.forEach((v,i)=>check(v,i<4?27.432:i===4?27.432*Math.SQRT2:18.4404));
  const markers=[-45,-30,-16,0,16,30,45].map((a,i)=>{
    const fence=getFenceBoundaryIntersectionForDirection(dir(a));
    const d=distance(fence.point,home),z=fence.fenceHeight/B.Z;
    check(d,[339,354,399,391,415,365,309][i]*.3048);
    check(z,[2.5,2.5,2.5,2.5,2.5,3.5,7.5][i]);
    return [a,d,z];
  });
  const heights=B.points.slice(1).map((p,i)=>{
    const q=B.points[i],d=normalize({x:(p.x+q.x)/2-home.x,y:(p.y+q.y)/2-home.y});
    const v=getFenceBoundaryIntersectionForDirection(d);
    check(v.fenceHeight/B.Z,[2.5,2.5,2.5,2.5,2.5,3.5,3.5,4.5,6,7.5][i]);return v.fenceHeight/B.Z;
  });
  const profile=(range,h)=>({driveArc:{rangeMeters:range,heightRatio:h/range,seconds:4.4,angle:27,speedKmh:162,trajectory:"liner"}});
  const hit=(a,r,h)=>buildBattedBall(1.3,dir(a),hitLabels.outfieldLiner,profile(r,h));
  for(const sign of [-1,1]){
    assert(isFairDirection(dir(sign*45)));assert(!isFairDirection(dir(sign*45.001)));
    assert(!getFenceBoundaryIntersectionForDirection(dir(sign*45.001)));
    assert(!hit(sign*45.05,150,30).fenceOver);
  }
  for(const [a,m,z] of markers){
    const short=hit(a,m-.25,20);assert(!short.wallHit&&!short.fenceOver);
    const at=m+12,peak=z/getBattedBallFlightHeight(m/at,{maxHeight:1,isLiner:true});
    for(const diff of [-.01,0,.01]){
      const h=hit(a,at,peak*(1+diff/z)),live=createLiveBallPath(h);
      check(h.heightAtFence/B.Z,z+diff);
      assert.equal(h.fenceOver,diff>0);assert.equal(h.wallHit,diff<=0);
      if(h.wallHit){
        const end=h.rebound.end;
        assert(getFenceDistance(end)<=getFenceBoundaryDistanceForPoint(end)+.0001);
        assert(!B.landing(h,live));
      }
      for(const fps of [15,30,60,120,144]){
        const t=Math.floor(live.wallTime*fps)/fps;
        assert(t<=live.wallTime && live.wallTime<=t+1/fps);
        const p=liveBallPoint(h,live,live.wallTime);
        check(distance(p,home),m,.001);check(liveBallHeight(h,live,live.wallTime)/B.Z,z+diff,.001);
      }
    }
  }
  for(let a=-45;a<=45;a+=.25){
    const f=getFenceBoundaryIntersectionForDirection(dir(a));
    const p=clampPointInsideFence(B.polar(a,150),36);
    check(getFenceDistance(p),f.travelDistance-36);
  }
  const sea=hit(40,130,30),walk=hit(40,109,24);
  const land=h=>B.landing(h,createLiveBallPath(h));
  assert(land(sea).splash);assert.equal(land(walk).kind,"walk");
  assert(!land(hit(40,101,8)));
  assert(!land({...sea,groundRuleDouble:true}));assert(!land({...sea,isFoulBall:true}));
  assert.equal(land(hit(-23,142,24)).kind,"stands");assert.equal(land(hit(0,142,24)).kind,"board");
  const bounce=hit(-30,107,25);
  assert(createLiveBallPath(bounce).rebound);
  const bounceHeight=getPostLandingBounceHeight;
  try{
    getPostLandingBounceHeight=()=>B.Z*4;
    assert(createLiveBallPath(bounce).overBounce);
    startDefensePlay(hitLabels.outfieldLiner,"hit",1.3,0,dir(-30),profile(107,25));
    assert(defenseState.battedBall.groundRuleDouble&&!defenseState.battedBall.fenceOver&&!defenseState.bayLanding);
    assert.equal(defenseState.outcome.kind,"double");
  }finally{getPostLandingBounceHeight=bounceHeight}
  // Place a prepared centre fielder under a just-clearing ball.
  const m=391*.3048;
  startDefensePlay(hitLabels.outfieldLiner,"hit",1.3,0,dir(0),profile(m+6,2.56/getBattedBallFlightHeight(m/(m+6),{maxHeight:1,isLiner:true})));
  const d=defenseState,path=d.livePath,c=d.fielders.find(f=>f.role==="C");
  assert(d.battedBall.fenceOver);
  Object.assign(c,{currentX:path.fence.point.x,currentY:path.fence.point.y+23});
  path.ready.set("C",0);
  updateLiveBall(path.wallTime+.004,path.wallTime-.005,d.fielders);
  assert(d.catchVisual?.fenceJump && !d.clearedFence && !d.battedBall.fenceOver);
  for(const fps of [15,30,60,120,144])for(const [walkoff,loaded,skip] of [[false,false,false],[false,true,true],[true,false,true],[true,true,false]]){
    begin();if(walkoff){inning=3;half="bottom";battingTeam="home";setMatchup()}
    if(loaded)for(const [i,k]of ["first","second","third"].entries())bases[k]=makeBaseRunner(selected[battingTeam].batters[1+i].player);
    const team=battingTeam,id=activeBatter.id;
    startDefensePlay(hitLabels.outfieldLiner,"hit",1.3,0,dir(40),profile(130,30));
    assert(!skipBayFlight());
    const play=defenseState;
    for(let i=0;i<fps*11 && gamePhase==="defense";i++){
      __advanceTime(1000/fps);updateDefensePlay(gameNow());
      if(skip&&play.clearedFence&&!play.bayLanding.skipped)assert(skipBayFlight());
    }
    assert(play.resolved);assert.equal(scores[team],loaded?4:1);
    const g=GameRecords.snapshot(),b=g.players.find(p=>p.team===team&&p.id===id).bat;
    assert.equal(g.splashHits,1);assert.equal(b.splashHits,1);assert.equal(b.hits,1);assert.equal(b.homeRuns,1);
    assert.equal(b.rbi,loaded?4:1);assert.equal(g.plays.at(-1).contact.distance,130);
    assert.equal(!!pendingGameEnd,walkoff);
    const compact=CareerStats.compact(g);
    assert.equal(compact.players.find(p=>p.team===team&&p.id===id).bat.splashHits,1);
  }
  const fielders=getDefensiveLineup("away");
  for(const f of fielders)assert(!isPastOutfieldFence(f));
  applyStadiumPreset("fireworks");assert.deepEqual(getActiveFencePolyline(),before);
  return {diamond,markers,heights,points:B.points,shore:B.shore.slice(B.seaStart),fielders:fielders.map(({role,x,y})=>({role,x,y}))};
});
console.log(data.diamond,data.markers,data.heights);
fs.mkdirSync("backups/stage6a",{recursive:true});
fs.writeFileSync("backups/stage6a/geometry.json",JSON.stringify(data));

// Equal-scale diagram generated from the coordinates returned by the running model.
const unit=5.4, half=27.432/Math.SQRT2;
const xy=p=>[510+unit*(p.x-640)*half/712,817+unit*(p.y-788)*half/498];
const fence=data.points.map(xy),shore=data.shore.map(xy);
const svg=['<svg xmlns="http://www.w3.org/2000/svg" width="1100" height="940" viewBox="0 0 1100 940" font-family="Yu Gothic,Meiryo,sans-serif" font-weight="bold" text-anchor="middle">',
  '<rect width="1100" height="940" fill="#f6fafb"/>'];
const label=(x,y,s,size=15,c="#123553")=>svg.push('<text x="'+x+'" y="'+y+'" font-size="'+size+'" fill="'+c+'">'+s+'</text>');
const poly=(pts,color,fill="none",width=2)=>svg.push('<polyline points="'+pts.join(" ")+'" stroke="'+color+'" fill="'+fill+'" stroke-width="'+width+'"/>');
const dot=(x,y,r,c)=>svg.push('<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'"/>');
label(252,50,"BAYSIDE   /   フィールド実測図",26);
label(237,79,"単位 m　 等縮尺　 中堅 0°　 右翼方向 ＋",16);
poly([...shore,[1002,325],[835,62],shore[0]],"none","#9fe6f7");
poly([...fence.slice(4),...shore.slice().reverse()],"none","#e5c089");
poly([[510,817],...fence,[510,817]],"#1f7f73","#248a66");
poly(fence,"#c77a51","none",17);
poly(fence,"#194339","none",5);
poly(fence.slice(4),"#963d24","none",6);
poly([fence[0],[510,817],fence.at(-1)],"white","none",4);
for(const r of [25,50,75]){
  const z=r*unit,w=z/Math.SQRT2;
  svg.push('<path d="M'+(510-w)+' '+(817-w)+' a'+z+' '+z+' 0 0 1 '+2*w+' 0" fill="none" stroke="#fff" opacity=".62" stroke-dasharray="6 6"/>');
  label(550,812-z,r+" m",14,"white");
}
const v=half*unit;
poly([[510,817],[510+v,817-v],[510,817-2*v],[510-v,817-v],[510,817]],"white","#b8794d",3);
for(const [x,y]of [[510,817],[510+v,817-v],[510,817-2*v],[510-v,817-v]])dot(x,y,5,"white");
dot(510,817-18.4404*unit,5,"#ffdb91");
label(510,849,"本塁",18);
for(const p of data.fielders){
  const [x,y]=xy(p);
  dot(x,y,16,"#0d345f");label(x,y+5,p.role,14,"white");
}
const offsets=[[-12,-34],[-52,-29],[-65,-38],[0,-47],[14,-51],[102,-14],[77,32]];
for(const [i,m]of data.markers.entries()){
  const [x,y]=xy(data.points.find(p=>p.angle===m[0])),[dx,dy]=offsets[i];
  dot(x,y,6,"#ffdb42");
  label(x+dx,y+dy,m[0]+"°  "+m[1].toFixed(2)+" m",16);
  label(x+dx,y+dy+19,"高さ "+m[2].toFixed(1)+" m",14);
}
label(992,163,"海面",20);label(1000,187,"遊歩道の先が",15);label(1000,210,"着水対象域",15);
label(862,695,"黄点　距離基準点",17);label(902,727,"茶帯　ウォーニングトラック",17);
label(907,759,"白線　フェアとファウルの境界",17);label(891,791,"紺丸　打球時の初期守備位置",17);
poly([[57,827],[57,838],[165,838],[165,827]],"#123553","none",3);label(111,817,"20 m");
label(550,904,"右翼壁の高さは左から 2.5 → 3.5 → 4.5 → 6.0 → 7.5 m　　地面の帯と海の沖側は模式表示",16);
fs.mkdirSync("docs/bayside",{recursive:true});
fs.writeFileSync("docs/bayside/geometry.svg",svg.join("\n")+"\n</svg>\n");
