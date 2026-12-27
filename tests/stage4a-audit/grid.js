"use strict";
const fs=require('fs');
module.exports=function({E,source,job,dir,dst,k,n,coeff,emit}){
 const read=x=>JSON.parse(fs.readFileSync(x,'utf8'));
 const jobs=require('./plans')({k,n,job,dir,dst,read,coeff});
 const save=(name,v)=>fs.writeFileSync(dst+'/'+name+'.json',JSON.stringify(v));
 // Retain the isolated Stage 3.5 pitch, contact and settlement loop. Only add move-box inputs and logging.
 let code=E.read("tests/audit35/grid.js").split('  if(task==="probe")')[0];
 const edit=(a,b)=>code=E.replace(code,a,b);
 edit('mode:"zoneTiming"','mode:"stage4"');
 edit('const real=recordBatterPlateAppearance;',observe.toString()+'\n  const real=recordBatterPlateAppearance;let details;');
 edit('outcome=type;return real','outcome=type;details=observe();return real');
 edit('outcome=null;', 'outcome=null;details=null;');
 edit('assert(p.mode==="zoneTiming"&&r.kind);','assert(p.mode===s.mode&&r.kind);'+
   'Object.assign(row,details,{call:r.kind,edgeNow:m?.swingTiming?.edge,relief:m?.swingTiming?.relief,internal:p.unified?.feedbackScore,sw:+(u.actualDelay!=null),width:m?.impact?m.impact.end-m.impact.start:null});');
 edit('    emit(row);','    if(args.debug&&m)console.log(JSON.stringify({impact:m.impact,box:u.box,d:details}));');
 edit('s.position,s.dt','JSON.stringify(s.position),s.dt');
 code+='\n('+play.toString()+')({trial,take,edge,base,mirror,border,dia,takes});\n}\nsimulate(ext,grid,{})';
 const handler={...E,writer:()=>emit,simulate(ext,fn){
   ext=E.replace(ext,'const x=key==="near"?',`if(Array.isArray(key)){
      const x=key[0]>0?right?box.right:box.left:key[0]<0?right?box.left:box.right:center;
      const y=key[1]>0?box.bottom:key[1]<0?box.top:clamp(738,box.top,box.bottom);
      return {x:clamp(center+Math.abs(key[0])*(x-center)+(right?1:-1)*key[2],box.left,box.right),
        y:clamp(738+Math.abs(key[1])*(y-738)+key[3],box.top,box.bottom)}
    }
    const x=key==="near"?`);
   E.simulate(ext,fn,{debug:job==='probe',job,jobs,save,emit},()=>source)
 }};
 new Function("require","process",code)(id=>id==='./engine'?handler:require(id),{argv:['node','grid',job]});
};
function observe(){
 const d=defenseState,b=d.battedBall,o=d.outcome,f=d.chosenFielder;
 if(!b||!o)return {};
 const home=defenseField.bases.home;
 const players=d.fielders||[];
 if(args.debug&&!args.dump){
   args.dump=true;args.save('geometry',{bases:defenseField.bases,fence:getActiveFencePolyline(),players:players.map(p=>[p.role,p.x,p.y]),stadium:getCurrentStadium().name});
   console.log(JSON.stringify({b,o,f,catch:d.catchVisual,players:players.map(p=>[p.role,p.x,p.y])}).slice(0,3200))
 }
 const caught=!!o.caught&&!o.needsThrow,land=d.grounderFirstBounce||d.landingTarget||b.target,
       point=o.fieldingPoint||d.target||b.target,ft=o.fieldingTime??b.ballTime;
 const closest=land&&players.map(p=>[p.role,Math.hypot(p.x-land.x,p.y-land.y)]).sort((a,b)=>a[1]-b[1])[0];
 const start=players.find(p=>p.role===f?.role)??f;
 const distance=start&&point?Math.hypot(start.x-point.x,start.y-point.y):null;
 const reach=f&&land?getFielderTravelTime(f,Math.hypot(start.x-land.x,start.y-land.y)):null;
 const outs=getDefenseThrowOutResults(d.throw);
 return {field:f?.role,catch:+caught,kindD:o.kind,runOut:+outs.some(v=>v.startBase==="batter"&&v.outType==="tag"&&v.targetBase!=="first"),throwOut:outs.length,
   lx:land?.x,ly:land?.y,fx:point?.x,fy:point?.y,ft,hang:caught?ft:b.ballTime,
   nearest:closest?.[0],gap:closest?.[1],move:distance,react:f&&getFielderReactionDelay(f),margin:reach!=null?b.ballTime-reach:null,
   ox:b.origin?.x,oy:b.origin?.y,style:d.catchVisual?.catchStyle,ratio:d.catchVisual?.edgeCatchRatio,lateral:d.catchVisual&&Math.abs(d.catchVisual.fromX-d.catchVisual.point.x) / d.catchVisual.catchRadius,error:+!!(o.fieldingError||d.throw?.dropped),wall:+!!(b.wallHit||b.wallReboundTarget||b.fenceOver),ground:+!!b.isGrounder};
}
function play({trial,take,edge,base,mirror,border,dia,takes}){
 const cache=new Map();
 for(const j of args.jobs){
  const list=j.series||[j.coef??78];
  for(const rate of list){
  const {series,M=5,P=5,side="R",pos="initial",ms=-165,seed=9871,i=0,run=5,kind="normal",speed=145,curve=0,method="strong",dt=5,coef=78,mode="stage4",...meta}=j;
  const s={...base,meet:M,power:P,run,side,position:pos,pitchType:kind,method,curve:curve*mirror(side),speed,seed,dt,mode,course:'x'};
  const extent=52.339313387696166;
  const X=Math.abs(i)<100?edge*i/100:Math.sign(i)*(extent+(Math.abs(i)-10000)/1000*dia);
  s.targetX=field.plateX+mirror(side)*X;
  args.strength=rate/100;
  const pace=meta.waitSpeed&&meta.waitSpeed!==speed?take({...s,speed:meta.waitSpeed}).predicted-take(s).predicted:0;
  const r=trial(s,i,ms+pace,true);
  if(pace)meta.pace=pace;
  if(takes.size>300)takes.clear();
  const keep='side M P run seed i pos kind curve speed aim target take cross travel predicted px py applied err sw contact miss foul angle outcome call label region d s z t init q total internal rescue roll v dist launch tr pop over edgeNow relief field catch runOut throwOut lx ly fx fy ft hang nearest gap move react margin style ratio lateral ox oy error wall ground width'.split(' ');
  const result={...meta,coef:rate,method,ms,dt,mode,offsetX:X,delta:(Math.abs(X)-extent)/dia};
  for(const key of keep)if(r[key]!=null)result[key]=r[key];
  const same=rate===78&&list.length>1&&!r.relief;
  if(same)result.copies=list;
  args.emit(result);if(same)break;
  }
 }
}

