"use strict";
const {simulate,fs,path,out}=require("./engine");
function commands({stage,n}){
  let clock=10000,rng;
  Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
  const rows=[];
  for(let lv=1;lv<=5;lv++){
    rng=785045;modeSelect.value="watch";firstBatSelect.value="away";cpuAI.configure({away:3,home:lv});
    startGame("watch");activeBatter={...activeBatter,power:6,meet:6,bats:"R"};
    activePitcher={...activePitcher,fastKmh:150,throws:"R",control:6,stuff:6,fastChange:6,slowChange:6,leftBreak:6,rightBreak:6,stamina:6};
    setMatchup();
    for(let balls=0;balls<4;balls++)for(let strikes=0;strikes<3;strikes++)for(const loaded of balls===3?[0,1]:[0]){
      Object.assign(count,{balls,strikes,outs:1});
      bases=createEmptyBases();
      if(loaded)["first","second","third"].forEach((k,i)=>bases[k]=makeBaseRunner(selected.away.batters.at(-1-i).player));
      const d={stage,lv,balls,strikes,loaded,n,slow:0,normal:0,fast:0,special:0,center:0,inside:0,outside:0,bait:0,strike:0,hbp:0,normalK:0};
      for(let i=0;i<n;i++){
        rng=941107+i*1979;
        activePitcher.currentStamina=getPitcherMaxStamina(activePitcher);
        gameClock.sampled=clock+=1500;
        ball.active=isPitching=ball.inPitch=false;pitcherReady=true;
        const cmd=computerPitchPlan=cpuAI.choose();
        const {side,tempt}=cmd.decision;
        d[cmd.type]++;d[tempt?"bait":side===0?"center":side<0?"inside":"outside"]++;
        startPitch(cmd.type,cmd);assert(pendingPitch);
        gameClock.sampled=clock=pendingPitch.releaseTime;releasePendingPitch();
        let body=false,hbp=false;
        for(let j=0;!hasBallPassedHomePlate();j++){
          assert(j<400);gameClock.sampled=clock+=tickMs;updateBall(tickMs);
          if(isBallHittingBatter()){body=true;hbp=!isStrikePitchForHbp();break}
        }
        const ok=!hbp&&(body||ball.touchedPlate);
        d.strike+=+ok;d.normalK+=+(ok&&cmd.type==="normal");d.hbp+=+hbp;
      }
      if(lv===1)assert.equal(d.special,0);
      rows.push(d);
    }
  }
  return rows;
}
const rows=["A","D"].flatMap(stage=>simulate(stage,commands,{stage,n:1000}));
const keys=Object.keys(rows[0]);
fs.writeFileSync(path.join(out,"take.csv"),[keys,...rows.map(x=>keys.map(k=>x[k]))].join("\n")+"\n");
console.log(rows.length,"count cells");
