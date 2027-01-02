"use strict";
const assert=require("node:assert/strict");
const {simulateWith,root}=require("./audit-harness");
const fs=require("fs"),path=require("path"),crypto=require("crypto");
const ext=["pp-records","game-records","career-stats","report-views"].map(f=>fs.readFileSync(path.join(root,f+".js"),"utf8")).join("\n");
function simulatePark(park,n,hash,turf){
  let seed;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const totals={games:n,runs:0,ab:0,hits:0,single:0,double:0,triple:0,homer:0,wall:0,direct:0,near:0,
    left:0,right:0,gap:0,splash:0,outs:0,assists:0,relay:0};
  if(park==="palace")Palace.turf=turf;
  Object.assign(totals,{pa:0,halves:0,pitches:0,flies:0,hard:0,hardHits:0,contact:0,deep:0,wallSecond:0,special:{}});
  const traces=[];
  for(let i=0;i<n;i++){
    seed=761200+i;
    modeSelect.value="watch";inningsSelect.value="3";stadiumSelect.value=park;
    firstBatSelect.value=i%2?"home":"away";
    awayPresetSelect.value="dodgers";homePresetSelect.value="tigers";
    cpuAI.configure({away:3,home:3});
    startGame("watch");
    assert.equal(currentStadiumId,park);
    const seen=new Set(),throws=new Set();
    let ticks=0;
    while(gamePhase!=="gameover"){
      if(++ticks>260000)throw Error([park,i,gamePhase]);
      __advanceTime(tickMs);update(tickMs);
      const d=defenseState,h=d.battedBall;
      if(!h||h.isFoulBall)continue;
      if((park==="bayside"||park==="palace")&&d.active&&d.fielders&&d.livePath){
        for(const f of d.fielders){
          const p=getDefenseFielderSimulationPosition(f);
          if(isPointInFairTerritory(p)&&getFenceDistance(p)>getFenceBoundaryDistanceForPoint(p)+.1)throw Error("outside "+i+" "+f.role+" "+JSON.stringify(p));
        }
      }
      if(d.wallContactTime!=null&&!seen.has(h)){
        seen.add(h);totals.wall++;if(h.wallHit)totals.direct++;
      }
      if(d.catchVisual?.caughtInAir&&!seen.has(d.catchVisual)){
        const p=d.catchVisual.point;
        if(getFenceBoundaryDistanceForPoint(p)-getFenceDistance(p)<=getFieldUnitsForMeters(6,normalize({x:p.x-640,y:p.y-788})))totals.near++;
        seen.add(d.catchVisual);
      }
      if(d.throw?.relay&&!seen.has(d.throw)){seen.add(d.throw);totals.relay++}
      for(const e of d.completedThrowOuts||[]){
        if(throws.has(e))continue;
        throws.add(e);
        if(outfielderRoles.includes(d.chosenFielder?.role)&& d.completedThrowOuts[0]===e)totals.assists++;
      }
    }
    const g=ReportViews.decorate(GameRecords.snapshot());
    assert.deepEqual(validatePitcherDecisions(),[]);
    totals.runs+=g.scores.away+g.scores.home;
    for(const p of g.players){totals.ab+=p.bat.atBats;totals.hits+=p.bat.hits;totals.outs+=p.run.outs}
    totals.pitches+=g.pitches.length;
    totals.halves+=new Set(g.plays.map(p=>p.inning+p.half)).size;
    for(const a of g.plays){
      if(!["advance","return","steal","caught","pickoff"].includes(a.result))totals.pa++;
      if(a.palace)totals.special[a.palace]=(totals.special[a.palace]||0)+1;
      if(a.contact){
        totals.contact++;
        if(a.contact.trajectory==="ゴロ"&&a.contact.speed>=120){
          totals.hard++;if(["single","double","triple"].includes(a.result))totals.hardHits++;
        }
        if(a.contact.trajectory==="飛球"&&/[左中右]飛/.test(a.code))totals.flies++;
        if(["double","triple"].includes(a.result)&&a.contact.distance>=80)totals.deep++;
        if(a.contact.direct&&["double","triple"].includes(a.result))totals.wallSecond++;
      }
      if(!["single","double","triple","homer"].includes(a.result))continue;
      totals[a.result]++;
      if(a.result==="homer"&&a.contact?.direction==="右")totals.right++;
      if(a.result==="homer"&&a.contact?.direction==="左")totals.left++;
      if(a.result!=="single"&&a.contact?.spray>=8&&a.contact.spray<=30)totals.gap++;
      if(a.splash){assert.equal(a.result,"homer");totals.splash++}
    }
    if(g.splashHits)assert.equal(g.splashHits,g.plays.filter(a=>a.splash).length);
    if(g.splashHits){
      const saved=CareerStats.parseBackup(CareerStats.serialize([g]))[0];
      const career=CareerStats.aggregate([CareerStats.compact(saved)]);
      assert.equal(career.reduce((s,p)=>s+(p.bat?.splashHits||0),0),g.splashHits);
    }
    traces.push(hash(JSON.stringify([g.pitches,g.plays.map(p=>[p.result,p.runs,p.after.scores]),g.scores,g.winner,ticks])));
  }
  return {totals,traces};
}
const park=process.argv[2]||"bayside";
const r=simulateWith(ext,1,simulatePark,park,Number(process.argv[3]||100),v=>crypto.createHash("sha256").update(v).digest("hex"),process.argv[4]||"D");
console.log(park,r.totals);
fs.mkdirSync("backups/stage6a",{recursive:true});
const file="backups/stage6a/"+park+(process.argv[4]||"")+(r.totals.games===100?"":"-"+r.totals.games);
if(!process.env.AUDIT_ROOT && fs.existsSync(file+"-base.json"))assert.deepEqual(r.traces,require("../"+file+"-base.json").traces);
fs.writeFileSync(file+(process.env.AUDIT_ROOT?"-base":"")+".json",JSON.stringify(r));
