"use strict";
const {simulateWith,root}=require("./audit-harness");
const fs=require("node:fs"),path=require("node:path");
const ext=["pp-records","game-records"].map(k=>fs.readFileSync(path.join(root,k+".js"),"utf8")).join("\n");
const result=simulateWith(ext,17361,function(){
  const B=Bayside,home=defenseField.bases.home;
  function begin(){
    stadiumSelect.value="palace";inningsSelect.value="3";firstBatSelect.value="away";
    startGame("versus");assert(inPalace());
  }
  begin();
  const dir=a=>{const p=B.polar(a,1);return normalize({x:p.x-home.x,y:p.y-home.y})};
  const distance=(p,q)=>B.metres({x:p.x-q.x,y:p.y-q.y});
  const {first,second,third}=defenseField.bases;
  const bases=[first,second,third,home,second,B.mound].map((p,i)=>distance(p,[home,first,second,third,home,home][i]));
  bases.forEach((m,i)=>assert(Math.abs(m-(i<4?27.432:i===4?38.795:18.4404))<.001));
  const angles=[-45,-22.5,0,22.5,45];
  const fence=a=>getFenceBoundaryIntersectionForDirection(dir(a));
  const markers=angles.map((a,i)=>{
    const f=fence(a),r=distance(home,f.point),z=f.fenceHeight/B.Z;
    assert(Math.abs(r-[90,106,112,106,90][i])<.1&&Math.abs(z-3)<.05);
    return [a,r,z];
  });
  for(let j=-450;j<=450;j++){
    const f=fence(j/10),r=distance(home,f.point);
    assert(r>=89.99999&&r<=112.00001&&Math.abs(f.fenceHeight/B.Z-3)<.001);
    assert(Math.abs(r-distance(home,fence(-j/10).point))<.0001);
  }
  const cases=[];
  for(const [angle,range,h] of [[-34,115,26],[34,115,26],[10,122,29],[0,119,23],[24,145,30],[-24,145,26],[-42,101,20]]){
    for(const skip of [false,true]){
      begin();
      startDefensePlay(hitLabels.outfieldLiner,"hit",1.3,0,dir(angle),{driveArc:{rangeMeters:range,heightRatio:h/range,seconds:4,angle:26,speedKmh:160,trajectory:"liner"}});
      const play=defenseState;
      for(let i=0;i<700&&gamePhase==="defense";i++){
        __advanceTime(1000/60);updateDefensePlay(gameNow());
        if(skip&&play.clearedFence)skipBayFlight();
      }
      const g=GameRecords.snapshot(),l=play.bayLanding;
      assert(play.resolved&&l&&scores.away===1&&g.splashHits===0);
      assert.equal(g.plays.at(-1).palace,l.title?l.kind:undefined);
      for(const k of ["hits","homeRuns","rbi"])assert.equal(g.players.reduce((s,p)=>s+p.bat[k],0),1);
      cases.push(l.kind);
    }
  }
  assert.equal(new Set(cases).size,7);
  const defenders=getDefensiveLineup("away").map(p=>({...B.metric(p),role:p.role}));
  const outline=Palace.points.map(B.metric);
  applyStadiumPreset("bayside");
  const bay=angles.map(a=>distance(home,fence(a).point));
  applyStadiumPreset("fireworks");
  const fireworks=[getCurrentStadium().lineFenceMeters,getCurrentStadium().centerFenceMeters];
  return {bases,markers,cases,bay,fireworks,defenders,outline};
});
const {outline,defenders,...summary}=result;
console.log(summary);
const xy=({x,y})=>[480+5*x,720-y*5];
const polar=(a,m)=>xy({x:m*Math.sin(a*Math.PI/180),y:m*Math.cos(a*Math.PI/180)});
const svg=['<svg xmlns="http://www.w3.org/2000/svg" width="960" height="780" font-family="Meiryo,sans-serif" text-anchor="middle"><rect width="960" height="780" fill="#091631"/>'];
function label([x,y],s){svg.push('<text x="'+x+'" y="'+y+'" fill="white">'+s+'</text>')}
function area(ps,c){svg.push('<polygon points="'+ps.join(" ")+'" fill="'+c+'" stroke="#ffda76" stroke-width="2"/>')}
area([[480,720],...outline.map(xy)],"#146341");
for(const [a,b,r,d,c]of [[-43,-23,105,120,"#0282ea"],[23,43,106,121,"#ad512a"],[-13,-7,115,124,"#07aabc"],[7,13,115,124,"#07aabc"],[-35,-14,124,125,"#ffcc66"],[14,35,124,125,"#ffcc66"],[-6,6,114,115,"#ddd"]]){
  const row=m=>Array.from({length:b-a+1},(_,i)=>polar(a+i,m));
  area([...row(r),...row(d).reverse()],c);
}
for(const p of defenders)label(xy(p),p.role);
for(const [a,r]of result.markers)label(polar(a,r-7),r.toFixed(2)+" m");
label([480,36],"GRAND PALACE　｜　物理判定図　　全周 3 m");
label([480,758],"青　プール　　橙　テラス　　金の外周線　ホテル　　水色　噴水　　白　ビジョン");
fs.mkdirSync("docs/palace",{recursive:true});
fs.writeFileSync("docs/palace/geometry.svg",svg.join("\n")+"</svg>");
