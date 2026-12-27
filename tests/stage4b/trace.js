"use strict";
const E=require("../audit35/engine"),fs=require("fs");
function measure(samples){
 const step=update,record=recordBatterPlateAppearance;
 let path,stop,meta,outcome;
 recordBatterPlateAppearance=(type,...args)=>{outcome=type;return record(type,...args)};
 update=dt=>{
   step(dt);
   const d=defenseState,b=d.battedBall;
   if(stop||gamePhase!=="defense"||!b)return;
   const t=(gameNow()-d.startTime)/1000,p=clamp(t*1000/d.duration,0,1);
   const unit=getMetersPerBattedBallFieldUnit({direction:b.direction,fenceTravelDistance:getFenceIntersectionFromPoint(b.origin,b.direction)?.travelDistance});
   const h=getDefenseBallHeightAtPoint(p,t),r=Math.hypot(ball.x-b.origin.x,ball.y-b.origin.y);
   const end=getBattedBallFirstLandingTime(b);
   if(!meta)meta={seconds:b.ballTime,intercept:!!d.outcome?.interceptInFlight,dx:b.direction.x,type:b.trajectory,angle:b.launchAngleDegrees,speed:b.exitSpeedKmh,fence:b.fenceOver,wall:!!b.wallHit,unit};
   meta.role=d.chosenFielder?.role;
   if(t>=0&&t<=end+.001)path.push([t,r*unit,h*unit].map(x=>+x.toFixed(3)));
   if(d.catchVisual&&t>=d.catchVisual.startTime||d.throw&&t>=d.throw.startTime||t>=end)
    stop=d.catchVisual&&t<=end&&t>=d.catchVisual.startTime||d.outcome?.caught&&!d.outcome?.needsThrow?'捕球':b.wallHit?'壁':b.fenceOver?'本塁打':'接地';
 };
 function run(s,mode){
   path=[];stop=meta=outcome=null;
   const {pitch:p}=window.battingAnalyzer.runTrial({...s,mode});
   return {...meta,path,stop:stop||'終了',outcome,region:p.contact?.impact?.region,q:p.unified?.quality};
 }
 const rows=[];
 for(const [name,meet,power,want,dx=0,pos=meet<=7?'back':'initial',delays=[-165]] of samples){
   outer:for(const delay of delays)for(let i=0;i<150;i++){
     const s={exact:true,observe:true,side:'R',pitchType:'normal',speed:145,curve:0,batterId:'otani',pitcherId:'shohei',meet,power,position:pos,method:'strong',course:'x',targetX:640+dx,dt:5,delay,seed:1231010+i};
     const b=run(s,'stage4');
     if(b.path.length<6||!b.outcome||!(want===b.type||want===b.stop||want===b.region||want===b.outcome||want==='HR'&&b.fence||want==='lowHR'&&b.fence&&b.angle<30||want==='highHR'&&b.fence&&b.angle>38||want==='center'&&b.type==='liner'&&b.outcome==='single'&&Math.abs(defenseState.battedBall?.direction?.x??0)<.18||want==='right'&&b.outcome==='double'&&b.dx>.18&&b.dx<.4||want==='infield'&&b.type==='liner'&&['P','2B','SS'].includes(b.role)||want==='catch'&&b.type==='liner'&&b.stop==='捕球'))continue;
     const a=run(s,'classic4');
     if(a.path.length<6||!a.outcome||a.q!==b.q)continue;
     if(!dx&&delay===-165&&a.type!=='fly')continue;
     rows.push({name,s,a,b});break outer;
   }
   if(rows.at(-1)?.name!==name)throw Error(name);
 }
 return rows;
}
const ds=Array.from({length:25},(_,i)=>-165+(i%2?1:-1)*Math.ceil(i/2)*5);
const list=E.simulate(E.read('batting-analyzer.js'),measure,[
 ['標準',5,5,'center'],['巧打',9,4,'liner'],['中距離',6,7,'double'],['強打',5,9,'HR'],['超一流',10,10,'HR'],['振り遅れ',5,5,'fly',0,'back',[-125,-135]],['根元',5,5,'root',-36,'near',ds],['先端',5,5,'tip',36,'initial',ds],
 ['強いゴロ',5,5,'grounder'],['フェンス直撃',5,9,'壁'],['低弾道本塁打',10,10,'lowHR'],['高弾道本塁打',10,10,'highHR'],['ライナー捕球',5,5,'catch'],['内野ライナー',5,5,'infield'],['右中間',6,7,'right']]);
const inside=list.find(t=>t.name==="内野ライナー").b;
if(!inside.intercept||inside.stop!=="捕球"||inside.path.at(-1)[0]>=inside.seconds)throw Error("late interception");
for(const r of list) console.log(r.name,r.a.stop,r.b.stop,r.b.type,r.b.outcome,r.b.path.at(-1),Math.max(...r.b.path.map(p=>p[2])));
fs.writeFileSync("docs/stage4b/traces.json",JSON.stringify(list));
