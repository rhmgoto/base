'use strict';
// Same 300 practice pitches per pass. Includes flight, fielding and running until play ends.
const E=require('../audit35/engine'),simulate=require('./grid'),assert=require('node:assert/strict');
const old=require('node:child_process').execFileSync('git',['show','12a2407:script.js'],{encoding:'utf8',maxBuffer:4e6}).replaceAll('\r','');
const current=E.read('script.js');
function pass(script,limit){
 let n=0;
 const start=performance.now();
 simulate(script,'focus',()=>n++,limit,r=>r.slot%8===0);
 assert.equal(n,limit);
 return +((performance.now()-start)/n).toFixed(3);
}
for(const s of [old,current])pass(s,40);
const output={base:[],live:[]};
for(const key of ['base','live','live','base','base','live'])output[key].push(pass(key==='base'?old:current,300));
console.log(output);
