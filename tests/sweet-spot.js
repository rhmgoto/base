"use strict";
const fs=require("node:fs"),path=require("node:path");
const {simulateWith,root}=require("./audit-harness");
const analyzer=fs.readFileSync(path.join(root,"batting-analyzer.js"),"utf8");
function check(n){
  const a=window.battingAnalyzer;
  const calls={};
  for(const m of [1,2,3,4,5,6,7,7.5,8,9,10,12,40]){
    const b=sweetSpotBounds(m);
    assert(b.start>0&&b.end<1);
    assert(Math.abs(b.end-b.start-Math.min(.82,.25+m*.05))<1e-10);
    let last=.2;
    for(let i=-100;i<=1100;i++){
      const v=sweetSpotAt(i/1000,b);
      assert(v.score>=.199&&v.score<=1&&Math.abs(v.score-last)<=.0200001);
      if(i/1000<b.start)assert(v.score>=last);
      if(i/1000>b.end)assert(v.score<=last);
      if(v.region==="core")assert.equal(v.score,1);
      last=v.score;
    }
  }
  const log=kind=>calls[kind]=(calls[kind]||0)+1;
  const finish=finishPitch,defense=startDefensePlay,foul=startFoulBallPlay;
  finishPitch=(...args)=>{log("finish");return finish(...args)};
  startDefensePlay=(...args)=>{log("defense");return defense(...args)};
  startFoulBallPlay=(...args)=>{log("foul");return foul(...args)};
  const stats={n,pairs:0,quality:0,branches:0,bunts:0,miss:0};
  const seen=new Set();
  const random=Math.random;
  for(let i=0;i<n;i++){
    const options={exact:true,speed:100+(i*13%66),pitchType:["normal","fast","slow","special"][i%4],
      side:i%2?"R":"L",pitcherId:"shohei",batterId:"otani",meet:1+i%10,power:1+i*3%10,curve:i%7===0?-1:i%7===1?1:0,
      position:["initial","near","away","front","back"][i%5],course:["middle","inside","outside"][i%3],
      delay:-320+(i*17%81)*5,method:["strong","weak","grounder","strong","bunt"][Math.floor(i/5)%5],
      dt:5,observe:true,seed:9900+i};
    const run=mode=>{
      for(const k in calls)delete calls[k];
      const row=a.runTrial({...options,mode});
      assert.equal(Math.random,random);
      assert.equal(calls.finish,1,JSON.stringify([i,mode,row.pitch?.result?.label,row.pitch?.delivery,gamePhase,isPitching,pendingPitch]));
      assert((calls.foul??0)+(calls.defense??0)<=1);
      const p=row.pitch;
      return {events:{...calls},p,live:JSON.stringify([p.contact,p.flight,p.feedback,p.result,p.final,p.unified,row.actualDelay,
        scores,count,gamePhase,defenseState.battedBall?.target])};
    };
    const modern=run("threeRegion"),pair=run("compare"),old=run("legacy");
    assert.equal(pair.live,modern.live,"live result "+i);
    assert.deepEqual(pair.events,modern.events);
    assert.equal(a.mode(),"threeRegion");
    const m=pair.p.contact,o=old.p.contact;
    assert.equal(!!m,!!o);
    if(!m){stats.miss++;continue;}
    assert.deepEqual(m.nearest,o.nearest);
    assert.equal(m.sampleTime,o.sampleTime);
    if(options.method==="bunt"){
      stats.bunts++;assert(!pair.p.comparison);assert.equal(pair.live,old.live);continue;
    }
    stats.pairs++;
    assert.equal(m.sweetSpotScore,m.practicalSweet);
    assert.equal(m.impact.meet,options.meet+(options.method==="weak"?2:0));
    seen.add(m.impact.region);
    const c=pair.p.comparison;
    assert.equal(c.legacy.sweet,o.sweetSpotScore);
    assert.equal(c.legacy.initial,o.quality);
    assert.equal(c.legacy.display,o.practicalSweet);
    assert.equal(c.legacy.label,old.p.result.label,JSON.stringify([i,c.resultTape,c.legacy,old.p.unified,old.p.result.label]));
    assert.equal(c.legacy.quality,old.p.unified?.quality??null);
    assert.equal(c.threeRegion.quality,modern.p.unified?.quality??null);
    const f=modern.p.flight;
    if(f)assert.deepEqual(c.threeRegion.flight,f);
    if(old.p.flight)assert.deepEqual(c.legacy.flight,old.p.flight,"legacy flight "+i);
    if(c.qualityPaired)stats.quality++;
    if(c.resultTape.draws.length!==c.resultTape.legacyCalls)stats.branches++;
  }
  assert.equal(seen.size,3);assert(stats.branches&&stats.quality&&stats.miss&&stats.bunts);
  for(const mode of ["practice","single","versus","homerDerby","watch"]){
    startGame(mode);
    assert.equal(a.mode(),"threeRegion");
    assert(!a.recording());
    if(mode==="practice"){
      inputLockedUntil=0;
      startBuntStance(gameNow());
      assert(isBuntStanceActive());
      cancelBuntStance();
      assert(!swingState.didSwingThisPitch&&!isBuntStanceActive());
    }
    for(const side of ["R","L"]){
      activeBatterSide=side;
      const full=getRawBatSegment(.62);
      const point=sweetSpotAxis(full,side);
      const best={x:point.x1+(point.x2-point.x1)*.55,y:point.y1+(point.y2-point.y1)*.55,
        swingProgress:.62,distanceToBat:0,batContact:{t:0}};
      const c=buildContactProfile(best);
      assert.equal(c.impact.region,"core");
      assert.equal(c.sweetSpotScore,1);
      assert.equal(buildContactProfile(best,"legacy").sweetSpotScore,.15);
    }
  }
  return stats;
}
console.log("Sweet spot comparisons",simulateWith(analyzer,42,check,Number(process.argv[2]||180)));
