"use strict";
const run=require("./league"),assert=require("node:assert/strict");
for(const innings of [1,2,3,5,7,9]){
  const args={n:5,innings,start:innings*5,parks:true};
  const normal=run({...args,stage:"fullWait"}),short=run({...args,stage:"final"});
  for(const [i,g] of short.entries()){
    const old=normal[i];
    assert.deepEqual(g.records,old.records);
    assert.deepEqual(g.scores,old.scores);
    assert.equal(g.rng,old.rng);
    assert(g.sec<=old.sec);
  }
  console.log(innings,"innings, all 5 parks passed");
}
