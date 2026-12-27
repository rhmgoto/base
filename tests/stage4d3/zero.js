'use strict';
// Disable just beta in the current engine and exercise the entire contact/defense pipeline.
const E=require('../audit35/engine'),source=require('./source'),grid=require('./grid');
const assert=require('node:assert/strict');
const rows=['nine','special','velocity','body'].flatMap(job=>require('./plans')(job).filter((_,j)=>j%13===0));
function run(code) {
 const out=[];
 grid(code,rows,r=>{
  const {dx,w,f,tc,tq,gb,gz,outside,late,...record}=r;
  out.push(record);
 });
 return out;
}
const old=run(source('BASE'));
assert.deepEqual(run(E.replace(source('live'),'beta: .40','beta: 0')),old);
console.log('Zero effect verified',old.length);
