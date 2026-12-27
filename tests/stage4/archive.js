"use strict";
const {simulate,read}=require("../audit35/engine"),assert=require("node:assert/strict"),path=require("path");
const {memoryDb,create}=new Function("require","__dirname",read("tests/career.js").split("async function integration()")[0]+"\nreturn {create,memoryDb}")(require,path.join(__dirname,".."));
const ext=read("pp-records.js")+read("game-records.js")+read("report-views.js")+"\n"+require("./scenes").toString();
const game=simulate(ext,()=>{recordScene(30);return ReportViews.decorate(GameRecords.snapshot())},{});
(async()=>{
 const db=memoryDb(),store=create(db);
 const saved=await store.save(game);
 assert.equal(saved.status,"saved",saved.message);
 assert.equal((await store.save(game)).status,"duplicate");
 const games=JSON.parse(await create(db).backup()).games;
 assert.deepEqual(games,JSON.parse(JSON.stringify([game])));
 const play=game.plays.find(p=>p.kind==="pa");
 const row=store.aggregate(games).find(r=>r.playerId===play.batterId&&r.team===play.team);
 assert.equal(row.bat.hits,1);assert.equal(row.pp.total,game.players.find(p=>p.id===play.batterId&&p.team===play.team).pp.total);assert.equal(row.bat.totalBases,1);
 assert.equal(row.run.outs,1);
 console.log("Single + running out survives career save, reload and aggregation");
})().catch(e=>{console.error(e);process.exitCode=1});


