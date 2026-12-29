"use strict";
// Same visible trajectories, counts, batter ratings and random draws for all five levels.
// The target crossing and time are for scoring the test only, never inputs to observe().
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const ai=vm.runInThisContext("{"+fs.readFileSync(path.join(__dirname,"../cpu-strategy.js"),"utf8")+"\nBaseballStrategy}");
const plate={x:640,y:746,half:48},style={speed:0,contact:0,power:0,defense:0};
const frame=1000/60;
function measure(d){
  let seed=231204;
  const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  let outside=0,chase=0,center=0,attack=0,abs=0,protect=0,edge=0;
  for(let i=0;i<10000;i++){
    const pace=420+random()*330,x=(random()*2-1)*80,bend=(random()*2-1)*28;
    const s={balls:i%4,strikes:i%3,outs:0,lead:0,first:false,second:false,third:false,
      b:{power:6,meet:6,run:6},next:{power:6,meet:6},p:{fastKmh:151},outside:i%2?1:-1};
    const a=ai.approach(s,d,ai.scout([],s,true),style,random);
    const samples=[];
    let read;
    for(let t=0;t<=pace;t+=frame){
      const u=t/pace;
      samples.push({ms:t,x:plate.x+x*u+bend*u*(1-u),y:170+(plate.y-170)*u});
      if(samples.length>4)samples.shift();
      read=ai.observe(a,s,d,samples,plate);
      if(read&&read.action!=="wait")break;
    }
    assert(read&&read.action!=="wait"&&Number.isFinite(read.swingChance));
    const swung=read.action!=="take";
    if(Math.abs(x)>plate.half){outside++;chase+=swung}
    if(Math.abs(x)<=22){
      center++;attack+=swung;
      // Score the actual 60 Hz trigger against a neutral read with the same directional intent.
      const target=pace-Math.min(174,Math.max(116,pace*.249))+read.steer;
      // A late read can commit to an input on a later tick. Include the
      // scheduled wait, just as cpuAI.sample does, in the timing metric.
      let trigger=read.ms;
      while(trigger<read.at)trigger+=frame;
      if(swung)abs+=Math.abs(trigger-target);
    }
    if(s.strikes===2&&Math.abs(x)>=36&&Math.abs(x)<=46){edge++;protect+=swung}
  }
  return {level:d.name,outside,chase:chase/outside,center,attack:attack/center,protect:protect/edge,ms:abs/attack};
}
const rows=ai.levels.map(measure);
console.table(rows.map(r=>({level:r.level,outside:r.outside,"chase %":(100*r.chase).toFixed(2),
  center:r.center,"attack %":(100*r.attack).toFixed(2),"protect %":(100*r.protect).toFixed(2),"timing MAE (ms)":r.ms.toFixed(2)})));
assert.equal(rows.length,5);
for(const [i,row] of rows.entries()){
  assert.equal(row.outside,rows[0].outside);
  assert.equal(row.center,rows[0].center);
  assert(row.attack>.75&&row.attack<1,"Do not solve discipline by taking every pitch");
  if(i===0)continue;
  const prev=rows[i-1];
  assert(prev.chase-row.chase>.02,row.level+" should chase noticeably fewer outside pitches");
  assert(prev.ms-row.ms>5,row.level+" should start ordinary swings more accurately");
  assert(row.protect>prev.protect,row.level+" should protect the zone with two strikes");
}
assert(rows[0].chase>.35&&rows[0].ms>45);
assert(rows[4].chase>.005&&rows[4].chase<.07&&rows[4].ms>3&&rows[4].ms<12);
