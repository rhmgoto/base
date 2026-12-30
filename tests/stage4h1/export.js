"use strict";
const {fs,path,raw,out,assert}=require("./engine");
const stages=Array.from("ABCDE",stage=>JSON.parse(fs.readFileSync(path.join(raw,stage+".json"),"utf8")).map(x=>({...x,stage})));
for(const rows of stages){
  assert.equal(rows.length,1600);
  rows.forEach(({i,input,initial},j)=>{
    assert.equal(i,j);
    assert.equal(input,stages[0][j].input);
    assert.equal(initial,stages[0][j].initial);
  });
}
function csv(name,rows){
  const keys=Object.keys(rows[0]),quote=x=>x==null?"":typeof x==="number"?Number(x.toFixed(6)):'"'+(typeof x==="string"?x:JSON.stringify(x)).replaceAll('"','""')+'"';
  fs.writeFileSync(path.join(out,name+".csv"),[keys.join(","),...rows.map(r=>keys.map(k=>quote(r[k])).join(","))].join("\n")+"\n");
}
const mean=a=>a.length?+(a.reduce((s,x)=>s+x,0)/a.length).toFixed(3):null;
function summary(a){
  const n=f=>a.filter(f).length,k=r=>n(x=>x.record===r);
  const single=k("single"),double=k("double"),triple=k("triple"),homer=k("homer");
  const toss=a.flatMap(x=>x.toss),eligible=x=>x.bunt&&x.mask&&x.outs<2;
  return {n:a.length,hits:single+double+triple+homer,single,double,triple,hr:n(x=>x.hr),
    inside:n(x=>!x.hr&&x.record==="homer"),wall:n(x=>x.wall),wallSingle:n(x=>x.wall&&x.record==="single"),
    wallExtra:n(x=>x.wall&&["double","triple","homer"].includes(x.record)),
    wallReached:n(x=>x.wall&&x.touched>=2&&x.outBase!=="second"),
    wallOut2:n(x=>x.wall&&x.outBase==="second"),wallOut3:n(x=>x.wall&&x.outBase==="third"),
    out2:n(x=>x.outBase==="second"),out3:n(x=>x.outBase==="third"),
    infieldSingle:n(x=>!x.of&&x.record==="single"),infieldGroundOut:n(x=>!x.of&&x.ground&&x.record==="out"),
    dp:n(x=>x.dp),bunt:n(eligible),sac:n(x=>eligible(x)&&x.record==="sacrificeBunt"),sf:k("sacrificeFly"),tag:n(x=>x.tag),
    ofAir:n(x=>x.air&&x.of),nearAir:n(x=>x.near&&x.air),near:n(x=>x.near),jump:n(x=>x.jump),
    chase:mean(a.filter(x=>x.chase!=null&&x.of).map(x=>x.chase)),catch:mean(a.filter(x=>x.caught!=null).map(x=>x.caught)),
    flight:mean(toss.map(t=>t[1])),throws:toss.length,quick:toss.filter(t=>t[2]).length,relay:n(x=>x.relay),
    error:k("error"),recovery:n(x=>x.error),plays:n(x=>x.toss.length),score:n(x=>x.scoredAfterThrow),
    live:a.reduce((s,x)=>s+x.live,0),returned:a.reduce((s,x)=>s+x.returned,0),runs:a.reduce((s,x)=>s+x.runs,0)};
}
const groups=[];
for(const a of stages){
  const add=(group,value,rows)=>groups.push({stage:a[0].stage,group,value,...summary(rows)});
  add("all","all",a);
  for(const key of ["side","type","fielding","run","arm","power","lv","mask","outs"]){
    const group=x=>key==="side"?x.x<-.45?"L":x.x>.45?"R":"C":key==="type"?x.bunt?"bunt":x.ground?"ground":x.angle<20?"low":"high":x[key];
    for(const v of new Set(a.map(group)))add(key,v,a.filter(x=>group(x)===v));
  }
}
csv("summary",groups);
csv("trials",stages.flat().map(({input,initial,stage,i,toss,role,caught,...rest})=>({stage,i,role,caught,...rest,toss})));
const totals=stages.map(summary);
fs.writeFileSync(path.join(raw,"totals.json"),JSON.stringify(totals));
console.log("Verified 1600 x 5 matched trials",totals);
