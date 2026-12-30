"use strict";
const {simulate,raw,fs,path,assert}=require("./engine");
function measure(){
  stadiumSelect.value="fireworks";
  startGame("watch");
  const {home,first,second}=defenseField.bases,dx=first.x-home.x,dy=home.y-first.y;
  const meters=p=>27.432/Math.SQRT2*Math.hypot((p.x-home.x)/dx,(p.y-home.y)/dy);
  const poles=getFireworksFoulEnds();
  const fence=[poles[0],...[-22.5,0,22.5].map(a=>{
    const rad=a*Math.PI/180;
    return getFenceIntersectionFromPoint(home,normalize({x:dx*Math.sin(rad),y:-dy*Math.cos(rad)})).point;
  }),poles[1]].map(meters);
  const bases=JSON.stringify(defenseField.bases);
  const lineup=getDefensiveLineup("home").filter(f=>!outfielderRoles.includes(f.role)).map(f=>[f.role,f.x,f.y]);
  const start=["L","C","R"].map(r=>{
    const p=outfielderStartPoint(r);
    return [meters(p),meters(getFenceIntersectionFromPoint(home,normalize({x:p.x-home.x,y:p.y-home.y})).point)];
  });
  const abilities=[1,3,5,6,8,10,14].map(r=>{
    const f={role:"C",arm:r,speed:r,fielding:r};
    const movement=["C","SS","P"].map(role=>{
      const a={...f,role},t=getFielderTravelTime(a,500);
      assert(Math.abs(getFielderRunDistance(a,t)-500)<1e-6);
      return {speed:getFielderSpeed(a),t,unchanged:[getFielderReactionDelay(a),getFielderCatchRangeRadius(a),getAutoThrowSetSeconds(a),getSecondExchangeSeconds(a),getRunnerSpeed({run:r})]};
    });
    const profiles=[
      getThrowProfile(f,1200,{targetBase:"second"}),
      getThrowProfile(f,200,{targetBase:"third"}),
      getThrowProfile({...f,wallReturn:true},1600,{targetBase:"second"}),
      getThrowProfile(f,2100,{targetBase:"home"}),
      getThrowProfile({...f,role:"SS"},Math.hypot(dx,dy),{from:second,targetBase:"first"})
    ];
    const normal=profiles[0].throwTime*normalDefenseThrowTimeMultiplier,quick=profiles[0].throwTime*quickDefenseThrowTimeMultiplier;
    assert(Math.abs(quick/normal-.85)<1e-9);
    return {r,movement,profiles,normal,quick,steal:getThrowProfile(f,1200,{steal:true,from:home,targetBase:"second"})};
  });
  const reach=getLiveCircleCatchReachHeight();
  const parks=Object.keys(stadiumPresets).map(k=>{
    applyStadiumPreset(k);
    return [k,getActiveFencePolyline(),outfielderStartPoint("C"),getFielderSpeed({role:"SS",speed:6}),getThrowProfile({arm:6},900).throwTime];
  });
  return {bases,lineup,reach,fence,start,abilities,parks};
}
const A=simulate("A",measure),E=simulate("E",measure);
const same=(a,b)=>assert(Math.abs(a-b)<1e-6,a+" != "+b);
for(const key of ["bases","reach"])assert.deepEqual(A[key],E[key]);
// H.2 では二遊間だけが35後退し、投手と左右の座標は変わらない。
assert.deepEqual(E.lineup,A.lineup.map(([role,x,y])=>[role,x,y-(role==="P"?0:35)]));
E.start.forEach(([p,w],i)=>same(p-A.start[i][0],(w-A.start[i][1])/2));
E.parks.forEach(([k,p,c,v,t],i)=>{
  const a=A.parks[i];
  if(k!=="fireworks")assert.deepEqual([k,p,c],a.slice(0,3));
  same(v,a[3]*1.08);same(t,a[4]/1.04);
});
E.abilities.forEach((e,i)=>{
  const a=A.abilities[i];
  assert.deepEqual(e.steal,a.steal);
  e.movement.forEach(({speed,unchanged},j)=>{
    same(speed,a.movement[j].speed*1.08);assert.deepEqual(unchanged,a.movement[j].unchanged);
  });
  e.profiles.forEach(({throwTime,throwSpeed,...rest},j)=>{
    const {throwTime:t,throwSpeed:v,...old}=a.profiles[j];
    same(throwTime,t/1.04);same(throwSpeed,v*1.04);assert.deepEqual(rest,old);
  });
});
fs.writeFileSync(path.join(raw,"measure.json"),JSON.stringify({A,E}));
console.log("OK",E.parks.length,E.fence);
