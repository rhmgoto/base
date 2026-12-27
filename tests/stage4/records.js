"use strict";
const fs=require("fs"),{simulate,read}=require("../audit35/engine");
for(const old of [true,false]){
 const get=k=>old?require("child_process").execFileSync("git",["show","0cc5c45:"+k],{encoding:"utf8",maxBuffer:3e6}):read(k);
 const ext=read("pp-records.js")+get("game-records.js")+"\n"+require("./scenes").toString();
 const data=simulate(ext,()=>Array.from({length:30},(_,i)=>recordScene(i+1)),{},()=>get("script.js"));
 fs.writeFileSync("docs/stage4/"+(old?"before":"after")+".json",JSON.stringify(data,null,2));
 if(!old)for(const p of data){
   const assert=require("node:assert/strict"),n=p.number;
   assert.equal(p.result,p.expected,p.name);
   assert.equal(p.pa,1);assert.equal(p.ab,1);
   assert.equal(p.h,p.allowed);assert.equal(p.tb,["","single","double","triple","homer"].indexOf(p.result)>0?["","single","double","triple","homer"].indexOf(p.result):0);
   assert.equal(p.runOut,+[4,5,6,20,21,22,30].includes(n));assert.equal(p.outs,+[4,5,6,11,12,13,20,21,22,23,30].includes(n));
   assert.equal(p.runs,+[7,22,25,26,27,28,29].includes(n));
   assert.equal(p.putouts+p.unassigned,p.outs);
   assert.equal(p.extra,+[7,8,9,17,18,28,29].includes(n));
   if(p.extra)assert(p.text.includes([7,28,29].includes(n)?"送球間の追加進塁":"失策の追加進塁"));
   if(p.runOut)assert(p.text.includes("走塁死"));
   assert.equal(p.errors,+[8,9,16,17,18].includes(n));assert(Number.isFinite(p.pp));
   if(n===30||n===25)assert(p.final);
 }
 console.log(old?"Original records captured":"30 scoring scenarios passed");
}

