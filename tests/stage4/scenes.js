"use strict";
// Inject settled field plays at the same boundary used by finishDefensePlay.
// No override of the official scorer, PA, base, PP or game-record routines.
function recordScene(number) {
 const [name,expected,dest,flags=""]=[
 ["通常単打","single",1],["通常二塁打","double",2],["通常三塁打","triple",3],
 ["単打→二塁タッチ死","single",2,"tag"],["二塁打→三塁タッチ死","double",3,"tag"],["三塁打→本塁タッチ死","triple",4,"tag"],
 ["本塁送球間に二進","single",2,"home"],["後逸で二進","single",2,"err"],["二塁打後の後逸で三進","double",3,"err"],
 ["内野安打","single",1,"in"],["一塁封殺","out",1,"first"],["先行走者封殺","fielderChoice",1,"force"],
 ["三塁で先行走者を刺す","fielderChoice",1,"lead"],["三塁送球が遅れる","fielderChoice",1,"choice"],["通常送球でも間に合わない","single",1,"choice slow"],
 ["ファンブルで出塁","error",1,"err"],["送球の乱れで二進","single",2,"bad"],["外野後逸","single",2,"err"],
 ["俊足で二塁打","double",2,"fast"],["鈍足で二塁タッチ死","single",2,"tag slowrun"],["二死から二進失敗","single",2,"tag two"],
 ["生還後に二進失敗","single",2,"tag two score"],["第三アウトが封殺","fielderChoice",1,"force two score"],
 ["複数走者の進塁","single",1,"multi"],["サヨナラ単打","single",1,"walkoff score"],["走塁で本塁到達","homer",4],
 ["柵越え","homer",4,"fence"],["CPU送球間二進","single",2,"home cpu"],["手動送球間二進","single",2,"home manual"],
 ["試合終了と保存用集計","single",2,"tag final"]
 ][number-1];
 const has=k=>flags.split(" ").includes(k),bag=["","first","second","third","home"];
 firstBatSelect.value="away";inningsSelect.value="3";startGame(has("cpu")?"watch":"versus");
 if(has("walkoff")){inning=3;half="bottom";battingTeam="home";setMatchup()}
 const team=battingTeam,id=activeBatter.id,pid=activePitcher.id,def=fieldingTeam();
 const lead=[],add=(i,j)=>{
   const a=makeBaseRunner(selected[team].batters[i].player);
   bases[bag[i]]=a;lead.push({...a,startBase:bag[i],currentBase:bag[j],targetBase:bag[j],arrived:true,arrivalTime:3});
 };
 if(has("home"))add(2,4);
 if(has("force")||has("multi"))add(1,2);
 if(has("choice")||has("lead")||has("multi"))add(2,3);
 if(has("score"))add(3,4);
 count.outs=has("two")?2:0;
 resetBall();resetSwing();GameRecords.prepare();recordPitchThrown(activePitcher);
 currentPitchSpeedKmh=145;currentPitchType="normal";
 GameRecords.contact({timeDiff:1,sweetSpotScore:1},{x:field.plateX,y:field.plateY});GameRecords.pitch("hit","打球");
 const d=defenseState=createDefenseState(),r=createBatterRunner({...activeBatter,run:has("fast")?10:has("slowrun")?1:5});
 setBatterRunnerDestination(r,bag[dest]);r.arrived=true;r.currentBase=bag[dest];r.arrivalTime=5;
 if(has("cpu"))Object.assign(r,{cpuExtraFrom:"first",cpuExtraTo:"second"});
 if(has("manual"))r.manualTargetBase="second";
 const role=has("choice")||has("lead")||has("force")||has("in")||has("first")?"SS":"L";
 d.chosenFielder={...selected[def].batters.find(x=>x.role===role).player,role};
 d.battedBall={direction:{x:-.7,y:-1},isGrounder:role==="SS",fenceOver:has("fence"),exitSpeedKmh:136,launchAngleDegrees:14};
 d.runner=r;d.baseRunners=lead;d.active=true;d.startTime=gameNow()-15000;
 d.outcome={kind:has("fence")?"homer":"force",scoreType:has("fence")?"homer":undefined,needsThrow:!has("fence"),fieldingTime:has("slow")?12:0,
 fieldingPoint:getDefenseBasePointByName("first"),fieldingError:has("err"),label:"打球"};
 if(has("home"))d.scoringThrow={targetBase:"home"};
 if(has("err")||has("bad"))d.beforeErrorBases=dest-1;
 if(has("bad"))d.throw={dropped:true,targetBase:"second"};
 const retire=(runner,targetBase,outType)=>d.completedThrowOuts=[{runner,startBase:runner.startBase,targetBase,outType,time:6}];
 if(has("tag")||has("first"))retire(r,bag[dest],has("first")?"force":"tag");
 if(has("force")||has("lead"))retire(lead[0],lead[0].targetBase,has("force")?"force":"tag");
 if(has("choice"))d.throw={targetBase:"third"};
 if(has("home"))d.outcome.fieldingTime=estimateRunnerArrivalFromBaseToTarget(r,"batter","first");
 finishDefensePlay();
 if(has("final")||has("walkoff"))endGame("",{delay:false});
 const g=GameRecords.snapshot(),pa=g.plays.find(x=>x.kind==="pa");
 const bat=g.players.find(x=>x.team===team&&x.id===id),arm=g.players.find(x=>x.team===def&&x.id===pid);
 const stat=k=>g.players.filter(x=>x.team===def).reduce((s,x)=>s+x.field[k],0);
 return {number,name,expected,result:pa.result,text:pa.text,ab:bat.bat.atBats,pa:bat.bat.plateAppearances,h:bat.bat.hits,tb:bat.bat.totalBases,
 outs:pa.after.outs-pa.before.outs,runOut:bat.run.outs,extra:bat.run.extra,allowed:arm.pitch.hitsAllowed,putouts:stat("putouts"),unassigned:g.unassignedPutouts[def],assists:stat("assists"),errors:stat("errors"),runs:pa.runs,pp:bat.pp?.total,final:g.final};
}
if(typeof module!=="undefined")module.exports=recordScene;

