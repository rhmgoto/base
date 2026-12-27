"use strict";
const {simulate,read}=require("../audit35/engine");
simulate(read("batting-analyzer.js"),()=>{
 let n=0,count=0,changed=0;
 for(const method of ["strong","weak","grounder","take","bunt"])for(const side of ["R","L"])
 for(const x of [-90,-52,0,52,90])for(const delay of [-190,-160,-125]){
   const run=mode=>window.battingAnalyzer.runTrial({trace:true,seed:820001+n,observe:true,exact:true,side,pitchType:"normal",
     speed:145,curve:0,batterId:"otani",pitcherId:"shohei",meet:5,power:5,position:"initial",method,mode,course:"x",targetX:field.plateX+x,delay,dt:5});
   run("zoneTiming"); // Settle pitch radius before comparing pre-release stance.
   const a=run("zoneTiming"),b=run("stage4"),c=run("compare4");
   assert.deepEqual(a.trace.slice(0,-1),b.trace.slice(0,-1));
   for(const key of ["sampleTime","progress","x","y","nearest","timingScore","sweetSpotScore","barrelScore","zoneScore","zoneDistanceRate"])
     assert.deepEqual(a.pitch.contact?.[key],b.pitch.contact?.[key],key);
   assert.deepEqual(a.pitch.body,b.pitch.body);
   assert.deepEqual(b.trace,c.trace);assert.deepEqual(b.pitch.unified,c.pitch.unified);assert.deepEqual(b.pitch.flight,c.pitch.flight);
   assert.deepEqual(b.pitch.final,c.pitch.final);
   if(["bunt","take"].includes(method)){assert(!c.pitch.comparison);assert.deepEqual(a.trace,b.trace)}
   if(c.pitch.comparison){
     const p=c.pitch.comparison;count++;
     assert.equal(p.stage3.quality,a.pitch.unified?.quality??null);
     assert.equal(p.stage4.quality,b.pitch.unified?.quality??null);
     if(p.stage4.relief>0)changed++;
   }
   n++;
 }
 assert(changed>0);console.log({n,count,changed});
},{});

