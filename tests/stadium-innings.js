"use strict";
const {simulateWith,root}=require("./audit-harness");
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const ext=["pp-records","game-records","career-stats","report-views"].map(f=>fs.readFileSync(path.join(root,f+".js"),"utf8")).join("\n");
const reference={
  "fireworks": [
    "f0f7a7d1d3efed36b8b9e73d09f967ab5db98284d2ae1f8dee62a7adec6dbf8d",
    "01589f014d2f9488e6e2024ebbc18a577b94eeb01cb88bf110306bb362cb4f43",
    "801aac5e25e56cbe2ca31529854759d5a72a08ccd39b7eca5e4143041da6a87a",
    "17f4dfa1a270eeb82200de8450e5700b37eab5a69010e3f483c19383c5bf44a9",
    "e96644ac404616c8b820f903731fdaeda893c1be349f8149473eff80a9b38648",
    "651768bca2aed2693b80c45d62276da47132405fb6212863d7814848502a0739"
  ],
  "bayside": [
    "89ef6e04a547e76d177e1340de18e9ab1bce1fd771fab9cd59145dec71f2933b",
    "e40c21607b4026c0a90f88ff3aee1a7ee7d95b72b35daf7af6249666cdcd88b8",
    "f80729892a8a0e88d76fad50fbce5186d5e991c734adab78761244c654b8ce5d",
    "c5bd703bb83f46d88c35797b7847ff5862cdaa04f2a5fa14822e3fa8b0da7615",
    "c415772e08bd9af83f4fa114577867e9faa8b93d69f52278b5ad9f7f8c9e51ac",
    "603981622fa73c824ca9ba774db9f1d8b968da34a889396f52d41abf41a02ae4"
  ],
  "palace": [
    "8fc96ce090ffd3ce23861d6f35c92c9baf71633a4a4f5aeb751a6e1a0e6393cb",
    "6538d212934271dd86e44aff8617ee0185cc538414267e3546930ca615c11b14",
    "e23928245e8530cec9563305001adc846ccfe217acf93322aa4ac40d0fecf4c6",
    "8efb45c1e71e8ff649120a086e08b51c6bce4833f1a66b1264291f1d1bcc10c6",
    "44e37caa3a1731bea816d549013d2345019735201408e570911e126cdcba7e9a",
    "c2e2466c8a964581e7bcc9ec31475d021c2b61b92c9c559c4d6f679bff7ec689"
  ]
};
for(const park of ["fireworks","bayside","palace"]){
 const traces=simulateWith(ext,68233,function(id,hash){
   return [1,2,3,5,7,9].map(n=>{
     modeSelect.value="watch";inningsSelect.value=String(n);stadiumSelect.value=id;
     firstBatSelect.value="away";awayPresetSelect.value="dodgers";homePresetSelect.value="tigers";
     startGame("watch");
     let tick=0;
     while(gamePhase!=="gameover"){
       if(++tick>500000)throw Error([id,n,gamePhase]);
       __advanceTime(tickMs);update(tickMs);
     }
     const g=ReportViews.decorate(GameRecords.snapshot());
     assert.equal(g.maxInnings,n);assert.equal(g.stadiumId,id);
     assert.deepEqual(validatePitcherDecisions(),[]);
     return hash([tick,g.scores,g.pitches,g.plays.map(p=>[p.result,p.runs,p.after.scores]),g.players.map(p=>[p.id,p.bat,p.pitch,p.pp])]);
   });
 },park,a=>crypto.createHash("sha256").update(JSON.stringify(a)).digest("hex"));
 require("node:assert/strict").deepEqual(traces,reference[park]);
 console.log(park,"1,2,3,5,7,9 passed");
}
