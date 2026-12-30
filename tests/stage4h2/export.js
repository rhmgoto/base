"use strict";
const {assert,path,fs,raw,out}=require("./engine");
const data=k=>JSON.parse(fs.readFileSync(path.join(raw,k+".json"),"utf8"));
const save=(file,body)=>fs.writeFileSync(path.join(out,file),body);
const csv=(file,rows)=>{
  const keys=[...new Set(rows.flatMap(Object.keys))];
  const cell=x=>typeof x==="number"||x==null?x:'"'+String(typeof x==="object"?JSON.stringify(x):x).replaceAll('"','""')+'"';
  save(file,[keys.join(","),...rows.map(row=>keys.map(k=>cell(row[k])).join(",")),""].join("\n"));
};
const middle=k=>["SS","2B"].includes(k),inside=k=>middle(k)||k==="P";
const of=k=>["L","C","R"].includes(k),hit=x=>["single","double","triple","homer"].includes(x.record);
const chance=t=>of(t.secure)&&Object.keys(t.stats).some(k=>inside(k)&&t.stats[k].chance);
const shallow=t=>t.kind==="fly"&&t.landing>=0&&t.landing<=160;
const rows=[],details=[],traces={},matrix=[],games=[];
for(const stage of ["A","B","C","D","D+"]){
  const season=data(stage+"-games");
  assert.equal(season.length,50);
  games.push(...season.map(r=>({stage,...r})));
  for(const [source,n] of [["fixed",1600],["cpu",1200],["matrix",992]]){
    const a=data("A-"+source),b=data(stage+"-"+source);
    assert.equal(b.length,n);
    for(const [i,x] of b.entries()){
      const t=x.trace;
      for(const key of ["i","id","seed","initial","input","fielding","outs","mask","lv","ability","hr","clear"])
        assert.equal(x[key],a[i][key],stage+" "+source+" "+i+" "+key);
      if(source==="matrix"){
        matrix.push({stage,...x});continue;
      }
      assert.equal(t.input,a[i].trace.input);
      assert(!t.far&&!t.late);
      details.push({stage,source,id:i,seed:x.seed,level:x.lv,outs:x.outs,bases:x.mask,grade:x.q,kind:t.kind,
        kmh:t.speed,angle:t.angle,dirX:t.x,edge:t.landing,original:t.original,lead:t.lead,changes:t.changes,
        eta:t.eta,secure:t.secure,catchTime:t.time,air:t.air,impact:t.shock,miss:t.miss,attempt:t.attempt,
        glove:t.glove,backup:t.backup,cover2:t.covered,possible:chance(t),record:x.record,clear:x.hr,
        wall:x.wall,dp:x.dp,tag:x.tag,extraOut:x.outBase,roles:t.stats});
    }
    if(source==="matrix")continue;
    if(source==="cpu"&&["A","D+"].includes(stage))
      traces[stage]=[29,0,322,24,86,55,1175,3,2,43,51,103,12,134,1000,677,388,1012,1061].map(i=>b[i]);
    const groups={all:()=>true,slow:t=>t.kind==="ground"&&t.speed<=(source==="cpu"?95:125),
      fast:t=>t.kind==="liner"&&t.speed>=145,shallow,good:(t,x)=>["GREAT!","PERFECT!"].includes(x.q)};
    for(const label of ["ground","fly","bunt","liner"])groups[label]=t=>t.kind===label;
    if(source==="cpu")for(const label of ["MISS","FAIR","GOOD","GREAT!","PERFECT!"])groups[label]=(t,x)=>x.q===label;
    for(const [group,keep] of Object.entries(groups)){
      if(group==="good"&&source==="fixed")continue;
      const set=b.filter(x=>keep(x.trace,x)),count=f=>set.filter(x=>f(x.trace,x)).length;
      const record=k=>count((t,x)=>x.record===k);
      rows.push({stage,source,group,n:set.length,h:set.filter(hit).length,d:record("double"),tr:record("triple"),hr:record("homer"),
        clear:count(t=>t.clear),lead:count(t=>inside(t.lead)),inf:count(t=>inside(t.secure)),mid:count(t=>middle(t.secure)),
        direct:count(t=>inside(t.secure)&&t.air),pAir:count(t=>t.secure==="P"&&t.air),of:count(t=>of(t.secure)),
        possible:count(chance),extra:count((t,x)=>chance(t)&&["double","triple"].includes(x.record)),
        still:count(t=>chance(t)&&Object.keys(t.stats).some(k=>inside(k)&&t.stats[k].chance&&!t.stats[k].first)),
        backup:count(t=>t.backup),swaps:count(t=>t.changes.length>=3),rapid:count(t=>t.changes.some((r,i,a)=>i>1&&r[1]-a[i-2][1]<.4)),
        glove:count(t=>t.glove),dp:count((t,x)=>x.dp),e:record("error"),fc:record("fielderChoice"),
        wall:count((t,x)=>x.wall),second:count((t,x)=>x.wall&&x.touched>=2&&x.outBase!=="second")});
    }
  }
}
const extra=[];
for(const mode of ["star","fringe","soft"]){
  const a=data("A-"+mode),b=data("D+-"+mode);
  assert.equal(a.length,b.length);
  for(const [id,r] of a.entries()){
    assert.equal(r.input,b[id].input);
    extra.push({mode,stage:"A",...r},{mode,stage:"D+",...b[id]});
  }
}
csv("extra.csv",extra);
csv("summary.csv",rows);
csv("plays.csv",details);
csv("matrix.csv",matrix);
csv("games.csv",games);
save("traces.json",JSON.stringify(traces,null,2)+"\n");
fs.writeFileSync(path.join(raw,"summary.json"),JSON.stringify(rows));
console.log("Matched inputs",details.length,matrix.length,"games",games.length);
