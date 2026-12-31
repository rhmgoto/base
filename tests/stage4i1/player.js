"use strict";
const assert=require("node:assert/strict"),fs=require("fs");
const grid=require("../stage4f4/grid"),{read}=require("../audit35/engine");
const old=require("child_process").execFileSync("git",["show","cf8ec55:script.js"],{encoding:"utf8",maxBuffer:4e6});
const plans=[];
const pitches=[["normal",145],["slow",108],["fast",163],["special",174],["normal",145,-1],["normal",145,1],["fast",162,0,86]];
for(const side of ["R","L"])for(const [M,P] of [[2,2],[2,9],[5,5],[9,2],[9,9]])
for(const [pitch,[pitchType,speed,bend=0,cross=0]] of pitches.entries())
for(const dx of [-53,-46,-26,0,26,46,53])for(const e of [-74,-22,-12,0,12,22,74]){
  const sign=side==="R"?1:-1,slot=plans.length;
  plans.push({side,M,P,dx,e,slot,pitch,course:String(dx),pitchType,speed,curve:sign*bend,breakRating:4,
    throws:cross?"L":"R",targetX:640+sign*dx,release:-cross*sign,position:"initial",seed:71652+slot*2971,park:"fireworks"});
}
function run(src){
  const result=[];
  for(let i=0;i<plans.length;i+=2400)
    grid(src,"focus",a=>result.push(a),null,r=>{
      const v=plans[i+r.slot];if(!v)return false;
      Object.assign(r,v);return true;
    });
  assert.equal(result.length,plans.length);
  return result;
}
const a=run(old),b=run(read("script.js"));
for(const [j,r] of b.entries()){
  for(const key of ["contact","score","actual","t","s","z","d","raw","region"])assert.equal(r[key],a[j][key],key+" "+j);
  if(r.tr)assert(Number.isFinite(r.v)&&Number.isFinite(r.dist));
}
fs.mkdirSync("backups/stage4i1",{recursive:true});
fs.writeFileSync("backups/stage4i1/player.json",JSON.stringify([a,b]));
for(const data of [a,b])console.log(data.length,data.filter(r=>r.contact).length,data.filter(r=>r.result==="double").length,
[...new Set(data.map(r=>r.region))],[...new Set(data.map(r=>r.speed))].slice(0,10));
