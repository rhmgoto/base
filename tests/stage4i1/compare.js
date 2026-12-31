"use strict";
const fs=require("fs"),assert=require("assert/strict");
const read=id=>fs.readFileSync("backups/stage4i1/"+id+"-3.jsonl","utf8").trim().split("\n");
function compare(from,to,requireSame){
  const a=read(from),b=read(to);
  const counts={},saves=[],maxError={};
  if(requireSame)assert.equal(a.length,b.length);
  for(let i=0;i<b.length;i++){
    const l=JSON.parse(a[i]),r=JSON.parse(b[i]);
    const p=l.turns.flatMap(t=>t.p),q=r.turns.flatMap(t=>t.p);
    saves.push(l.sec-r.sec);
    function count(key,x,y){
      counts[key]??=0;
      if(JSON.stringify(x)!==JSON.stringify(y))counts[key]++;
    }
    for(const k of ["scores","records","rng"])count(k,l[k],r[k]);
    const win=g=>Math.sign(g.scores.away-g.scores.home);
    count("win",win(l),win(r));
    for(const k of ["type","aim","method","kind","tr","label","result","speed","order","dir","angle","dist","side","zone","swing","miss"])
      count(k,p.map(t=>t[k]),q.map(t=>t[k]));
    for(const k of ["x","velocity","timing","extra"]){
      const diff=p.map((t,j)=>t[k]===q[j]?.[k]?0:
        Number.isFinite(t[k])&&Number.isFinite(q[j]?.[k])?Math.abs(t[k]-q[j][k]):Infinity);
      const err=Math.max(...diff);
      maxError[k]=Math.max(maxError[k]||0,err);
      count(k,err>1e-8,false);
    }
    if(counts.rng===1&&l.rng!==r.rng){
      const j=p.findIndex((t,j)=>t.type!==q[j]?.type||t.kind!==q[j]?.kind||t.timing!==q[j]?.timing);
      console.log("first",i,j, [p[j],q[j]].map(t=>[t?.type,t?.kind,t?.timing,t?.aim,t?.method]));
    }
  }
  console.log(from,to,b.length,counts,"saved",saves.reduce((a,b)=>a+b)/b.length,maxError);
  if(requireSame)assert(!Object.values(counts).some(Boolean));
}
compare("A","naive",false);
compare("fullWait","final",true);
