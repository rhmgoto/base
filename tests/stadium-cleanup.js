"use strict";
const {simulate}=require("./audit-harness"),fs=require("node:fs"),crypto=require("node:crypto"),assert=require("node:assert/strict");
const expected={
  fireworks:"6170df9333c91b3b7ee3ab6eb416d1405a179159ec5cf166f15f3f6d676cba1b",
  bayside:"7aeff031f94551294c5b554827e832c43654fad6a47387093b8403a6bd62016a",
  palace:"2349aeb59f4296df25124d5092b642e78fcc634df134716d4a6580d425e1d1a7"
};
if(!process.argv.includes("--baseline"))simulate(680,function(){
  assert.equal(Object.keys(stadiumPresets).join(","),"fireworks,bayside,palace");
  for(const bad of ["aozora","homeRunVision","mStadium","xStadium","hyperOcean","shiokaze","riverside","americanRoyal","spaceStadium","nextDome","constructor","__proto__","",null]){
    applyStadiumPreset("palace");
    stadiumSelect.value=bad;
    startGame("versus");
    assert.equal(currentStadiumId,"fireworks");
    assert.equal(stadiumSelect.value,"fireworks");
    assert.equal(getCurrentStadium().name,"大花火スタジアム");
  }
});
const dir="backups/stage6d";
fs.mkdirSync(dir,{recursive:true});
for(const id of ["fireworks","bayside","palace"]){
  const hashes=[],counts={};
  simulate(61342,function(park,record){
    stadiumSelect.value=park;startGame("versus");assert.equal(currentStadiumId,park);
    for(let i=0;i<10000;i++){
      const r=Math.random,q=r(),z=r(),s=r();
      const c={quality:q,timeDiff:(r()-.5)*.16,timingScore:r(),barrelScore:s,zoneScore:z,
        zoneDistanceRate:1-z,plateDistance:r()*38,outsideStrikeZone:z<.12,sweetSpotScore:s,inGoodContactZone:z>.36};
      const result=resolveSwingResult(c);
      const h=buildBattedBall(result.power,result.direction,result.label,result.battedProfile);
      assert(Number.isFinite(h.ballTime+h.distance+h.target.x+h.target.y));
      const roll=h.fenceOver?null:getUnfieldedBallRollTarget(h);
      const path=createLiveBallPath(h);
      record([c,result,h,roll,path,r()],result.kind==="foul"?"foul":h.fenceOver?"HR":h.wallHit?"wall":h.trajectory);
    }
  },id,(data,label)=>{
    counts[label]=(counts[label]||0)+1;
    hashes.push(crypto.createHash("sha256").update(JSON.stringify(data,(k,v)=>["domeRule","riverEntryPoint"].includes(k)?undefined:v)).digest("hex"));
  });
  const file=dir+"/"+id+".txt";
  const digest=crypto.createHash("sha256").update(hashes.join("\n")).digest("hex");
  console.log(id,counts,digest);
  assert.equal(digest,expected[id]);
  if(process.argv.includes("--baseline"))fs.writeFileSync(file,hashes.join("\n"));
  else if(fs.existsSync(file))assert.equal(fs.readFileSync(file,"utf8").split("\n").filter((h,i)=>h!==hashes[i]).length,0);
}
