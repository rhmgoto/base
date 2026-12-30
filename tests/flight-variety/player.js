"use strict";
const grid = require("../stage4f4/grid");
const {read} = require("../audit35/engine");
const assert = require("node:assert/strict");
const baseline = require("node:child_process").execFileSync("git",["show","a34f94d:script.js"],{encoding:"utf8",maxBuffer:8e6});
function trials(source) {
  const data=[];
  grid(source,"focus",r=>data.push(r),null,r=>{
    r.M=7;
    r.P=4+2*(r.slot%4);
    r.park="fireworks";
    return true;
  });
  const count=fn=>data.filter(fn).length;
  const stats={swings:data.length,contact:count(r=>r.contact),fair:count(r=>r.tr&&!r.foul),
    over:count(r=>r.over&&r.result==="homer"),linerHR:count(r=>r.over&&r.result==="homer"&&r.tr==="liner"),
    direct:count(r=>r.direct),short:count(r=>r.shallowOF&&r.tr==="liner"&&r.dist>=45&&r.dist<=75&&r.result==="single")};
  console.log(stats);
  return {data,stats};
}
const before=trials(baseline),after=trials(read("script.js"));
for(const [i,a] of after.data.entries()){
  for(const key of ["contact","foul","score","actual","t","s","z","d","q","raw"])
    assert.equal(a[key],before.data[i][key],key+" trial "+i);
}
for(const key of ["over","linerHR","short"])assert(after.stats[key]>before.stats[key],key);
assert(after.stats.direct<before.stats.direct);
assert(after.data.some((a,i)=>before.data[i].direct && a.tr==="liner" && a.over && a.result==="homer"));
console.log("Identical contact, assessment and initial spray on both sides.");
