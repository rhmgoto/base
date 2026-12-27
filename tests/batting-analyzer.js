"use strict";

const fs=require("node:fs"), path=require("node:path");
const {simulateWith}=require("./audit-harness");
const extension=fs.readFileSync(path.join(__dirname,"../batting-analyzer.js"),"utf8");

function regression(enabled) {
  const originalRandom=Math.random;
  let checksum=0,calls=0,state=0,output,contact;
  Math.random=()=>{
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    checksum=(Math.imul(checksum,31)+state)>>>0;
    calls++;
    return state/4294967296;
  };
  const originalFinish=finishPitch, originalProfile=buildContactProfile;
  finishPitch=function(...args){
    output??=args;
    return originalFinish(...args);
  };
  buildContactProfile=function(best){
    const data=originalProfile(best);
    if(data.isContact)contact={point:[best.x,best.y,best.swingProgress,best.batContact], data};
    return data;
  };
  const counts={batting:0,bunt:0,curve:0,hbpCases:0,hbp:0,missFoul:0,contact:0};
  const crypto=arguments[1];
  const hash=crypto.createHash("sha256");
  for(let i=0;i<1390;i++){
    state=74000+i; checksum=calls=0; output=contact=null;
    practicePitcherControlSelect.value="manual";
    gameClock.sampled=10000;
    startGame("practice");
    audioSettings.soundEffects=false;
    if(enabled)window.battingAnalyzer.openForTest();
    inputLockedUntil=0;
    const type=["normal","fast","slow","special"][i%4];
    const hbp=i>=1060, bunt=i>=920&&!hbp, method=bunt?"bunt":i%8===0?"weak":"strong";
    activeBatterSide=i%2?"L":"R";
    const box=getBatterMoveBox(), sign=activeBatterSide==="R"?-1:1;
    batter.x=hbp&&i%3===0?(sign<0?box.right:box.left):(box.left+box.right)/2;
    const target=field.plateX+(hbp?sign*(42+(i%32)*3):(i%3-1)*25);
    startPitch(type,{targetX:target,targetSpread:0,lockTarget:true});
    const intentionalMiss=i>=760&&i<920;
    const start=ball.plateTime-(intentionalMiss?490:305)+(i%72)*5*(intentionalMiss?.08:1);
    let did=false;
    if(hbp)counts.hbpCases++;
    else if(bunt)counts.bunt++;
    else counts.batting++;
    if(i%3===0)counts.curve++;
    for(let j=1;j<420;j++){
      gameClock.sampled=10000+j*tickMs;
      if(i%3===0&&ball.inPitch&&getPitchProgress()>.31&&getPitchProgress()<.79)applyPitchBend(i%2?1:-1);
      if(!hbp&&!did&&ball.inPitch&&gameNow()>=start){
        if(bunt){ keysDown.add("3"); startBuntStance(gameNow()); }
        else startSwing(gameNow(),method);
        did=true;
      }
      update(tickMs);
      const sample=[ball.x,ball.y,ball.vx,ball.vy,ball.plateTime,ball.plateCrossingX,
        getBatSwingProgress(),getBatSegment(),count.strikes,count.balls,count.outs,gamePhase,calls,checksum];
      hash.update(JSON.stringify(sample));
      if(output&&gamePhase!=="defense") break;
    }
    if(!output)throw new Error("未判定の試行 "+i);
    if(contact)counts.contact++;
    if(output[0]==="空振り"||output[1]==="foul")counts.missFoul++;
    if(output[1]==="hbp")counts.hbp++;
    hash.update(JSON.stringify([output,contact,message,scores,bases,calls,checksum]));
    if(enabled) {
      const recorded=window.battingAnalyzer.inspect().pitch;
      if(!recorded?.result||recorded.result.kind!==output[1])throw new Error("記録の不一致 "+i);
      if(contact&&recorded.contact?.x!==contact.point[0])throw new Error("接触点の不一致 "+i);
    }
  }
  Math.random=originalRandom;
  return {hash:hash.digest("hex"),counts};
}

function measurements() {
  const a=window.battingAnalyzer;
  const base={ seed:820001,reps:2, exact:true, speed:0, pitchType:"normal", side:"R", pitcherId:"shohei",
    batterId:"otani", meet:5, power:5, curve:0, course:"middle", position:"initial", method:"strong" };
  const result={};
  let total=0;
  for(const kind of ["sweep","speeds","hbp","meet","curve"]){
    const rows=a.matrix(kind,base).map(a.runTrial);
    total+=rows.length;
    const hits=rows.filter(r=>r.pitch?.contact).map(r=>r.pitch.contact);
    const means=k=>hits.reduce((s,h)=>s+h[k],0)/hits.length;
    const sweet=means("sweetSpotScore"),depth=means("barrelScore");
    const variance=(x,y)=>hits.reduce((s,h)=>s+(h[x]-meansX[x])*(h[y]-meansX[y]),0);
    const meansX={sweetSpotScore:sweet,barrelScore:depth};
    const cov=variance("sweetSpotScore","barrelScore");
    const groups=a.summarize(rows,r=>r.settings.series);
    for(const g of groups) {
      const group=rows.filter(r=>r.settings.series===g.group);
      const best=group.filter(r=>r.pitch?.unified).sort((x,y)=>y.pitch.unified.quality-x.pitch.unified.quality)[0];
      g.best=best?{quality:best.pitch.unified.quality,delay:best.actualDelay,zone:best.pitch.contact.zoneDistanceRate}:null;
      const contact=group.find(r=>r.pitch?.contact)?.pitch.contact;
      g.scoreWidth=contact?.scoreWidth??null;
    }
    const zones=Object.fromEntries(["center","middle","edge","slightOutside","outside","farOutside"]
      .map(band=>[band,a.stats(rows.filter(r=>r.pitch?.contact?.zoneBand===band).map(r=>r.pitch.unified?.quality))]));
    result[kind]={trials:rows.length,groups,zones,
      progress:a.stats(hits.map(h=>h.progress)),speed:a.stats(hits.map(h=>h.speed.point)),
      floor:hits.filter(h=>h.sweetSpotScore<=.150001).length, hits:hits.length,
      centralProgress:hits.filter(h=>h.progress>=.6&&h.progress<=.7).length,
      correlation:cov/Math.sqrt(variance("sweetSpotScore","sweetSpotScore")*variance("barrelScore","barrelScore")),
      geometry:hits.find(h=>h.progress>.62&&h.progress<.75),
      best:rows.filter(r=>r.pitch?.unified).sort((a,b)=>b.pitch.unified.quality-a.pitch.unified.quality).slice(0,4).map(r=>({
        settings:r.settings, actualDelay:r.actualDelay, quality:r.pitch.unified.quality, zone:r.pitch.contact.zoneDistanceRate,
        timing:r.pitch.contact.timingScore, progress:r.pitch.contact.progress})),
      bodyRegions:Object.fromEntries(["頭部","肩・首","胴・腰","脚"].map(k=>[k,rows.filter(r=>r.pitch?.result?.kind==="hbp"&&r.pitch.body?.region===k).length])),
      straightInside:kind==="hbp"?rows.filter(r=>r.settings.curve===0&&r.settings.offset>=1&&r.settings.offset<=1.5)
        .filter(r=>r.settings.seed===base.seed).map(r=>[r.settings.side,r.settings.position,r.settings.offset,r.pitch?.result?.kind,r.staticGap/(2*r.radius)]):undefined};
  }
  result.total=total;
  return result;
}

if(process.argv.includes("--measure")) {
  console.log(JSON.stringify(simulateWith(extension,2190,measurements),null,2));
} else {
  const crypto=require("node:crypto");
  const mode=process.argv[2];
  const off=simulateWith("",2151,regression,false,crypto);
  if(mode==="--baseline") console.log(JSON.stringify(off));
  else {
    const assert=require("node:assert/strict");
    const file=process.argv[3];
    if(file)assert.deepEqual(off,JSON.parse(fs.readFileSync(file,"utf8")));
    assert.deepEqual(simulateWith(extension,2151,regression,true,crypto),off);
    console.log(JSON.stringify(off));
  }
}

