"use strict";
// AUDIT_ROOT points to a copy of the original engine when generating the control trace.
const {isMainThread, Worker, workerData, parentPort}=require("node:worker_threads");
const fs=require("node:fs"), path=require("node:path"), crypto=require("node:crypto");
const {simulateWith,root}=require("./audit-harness");
const out=path.resolve("backups/stage5b");
function play(cfg,hash,send){
  let rng;
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  const teams=["dodgers","tigers","samurai","allstar","dendos"];
  const sum=(rows,key)=>rows.reduce((s,r)=>s+Number(r[key]||0),0);
  const keys=["win","loss","hold","save"];
  for(let i=cfg.index;i<cfg.total;i+=cfg.workers){
    const seed=582000+i,n=[1,2,3,5,7,9][i%6],j=Math.floor(i/6);
    try {
      rng=seed;
      modeSelect.value="watch";inningsSelect.value=String(n);
      firstBatSelect.value=j%2?"home":"away";
      awayPresetSelect.value=teams[j%5];homePresetSelect.value=teams[Math.floor(j/5)%5];
      cpuAI.configure({away:1+(j+i)%5,home:1+(Math.floor(j/5)+i)%5});
      startGame("watch");
      assert.equal(maxInnings,n);
      assert.equal(gamePhase,"playing");
      let ticks=0;
      while(gamePhase!=="gameover"){
        if(++ticks>600000)throw Error("timeout "+gamePhase);
        __advanceTime(tickMs);update(tickMs);
      }
      const g=ReportViews.decorate(GameRecords.snapshot());
      const trace=hash(JSON.stringify([g.pitches,g.plays.map(p=>[p.team,p.inning,p.half,p.result,p.contact,p.runs,p.after.scores]),g.scores,g.winner,ticks]));
      if(cfg.before){send({seed,n,trace});continue}
      const pitchers=g.players.filter(p=>p.pitch);
      const rows=pitchers.map(p=>p.pitch);
      assert.deepEqual(validatePitcherDecisions(),[]);
      for(const team of teamIds){
        const list=pitchers.filter(p=>p.team===team).map(p=>p.pitch);
        assert.equal(sum(list,"runsAllowed"),g.scores[team==="home"?"away":"home"]);
        assert.equal(sum(list,"win"),Number(team===g.winner));
        assert.equal(sum(list,"loss"),Number(!!g.winner&&team!==g.winner));
      }
      for(const p of rows){
        assert(keys.filter(k=>p[k]).length<=1);
        if(p.started)assert(!p.save&&!p.hold&&(!p.win||p.outs>=3*Math.ceil(n/2)));
        if(p.hold||p.save)assert(!p.lostLead&&!p.bequeathedLeadLost&&p.outs>0);
        assert(p.decisionReason);
      }
      assert(sum(rows,"save")<=Number(!!g.winner));
      assert.deepEqual(g.mvp?.id,gameMvpResult?.playerId);
      const saved=CareerStats.parseBackup(CareerStats.serialize([g]))[0];
      const compact=CareerStats.compact(saved);
      const career=CareerStats.aggregate([compact,compact]);
      const result={seed,n,trace,extra:g.inning>n,appearances:rows.length};
      for(const k of keys){
        result[k]=sum(rows,k);
        assert.equal(sum(career.map(p=>p.pitch),k),result[k],k);
      }
      assert(Math.abs(sum(career.map(p=>p.pp),"total")-sum(g.players.map(p=>p.pp),"total"))<.00001);
      assert.equal(JSON.stringify(ReportViews.decorate(GameRecords.snapshot())),JSON.stringify(saved));
      send(result);
    }catch(e){
      send({seed,n,error:e.stack,events:pitcherDecisionEvents,records:pitcherGameRecords});
    }
  }
}
if(!isMainThread){
  const ext=["pp-records","game-records","report-views","career-stats"].map(f=>fs.readFileSync(path.join(root,f+".js"),"utf8")).join("\n");
  simulateWith(ext,1,play,workerData,s=>crypto.createHash("sha256").update(s).digest("hex"),r=>parentPort.postMessage(r));
}else{
  const before=process.argv.includes("--before"), total=Number(process.argv[2]||600),workers=Math.min(6,total);
  fs.mkdirSync(out,{recursive:true});
  const file=path.join(out,before?"before.json":"after.json");
  const control=path.join(out,"before.json");
  const expected=new Map(!before&&fs.existsSync(control)?JSON.parse(fs.readFileSync(control)).map(x=>[x.seed,x.trace]):[]);
  const results=[];
  let paired=0;
  for(let index=0;index<workers;index++){
    new Worker(__filename,{workerData:{index,workers,total,before}}).on("message",r=>{
      if(expected.has(r.seed)){
        paired++;
        if(!r.error&&r.trace!==expected.get(r.seed))r.error="gameplay mismatch";
      }
      if(r.error){
        fs.writeFileSync(path.join(out,"error-"+r.seed+".json"),JSON.stringify(r));
        if(!process.exitCode)console.error(r.seed,r.error);
        process.exitCode=1;
      }
      results.push(r);
      if(results.length%60===0)console.log(results.length,"games");
      if(results.length===total){
        fs.writeFileSync(file,JSON.stringify(results.sort((a,b)=>a.seed-b.seed)));
        console.log({paired,errors:results.filter(r=>r.error).length});
        for(const [n,rows] of Object.entries(Object.groupBy(results,r=>r.n))){
          console.log(n,rows.length, ...["win","loss","hold","save","extra","appearances"].map(k=>rows.reduce((s,r)=>s+Number(r[k]||0),0)));
        }
      }
    });
  }
}
