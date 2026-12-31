"use strict";
// CPU cases 26–45, 56, 59 and 60. The main cases use the same defense
// tick, throws, runner contacts, scoring and PP hooks as a watch game.
const fs = require("node:fs"), path = require("node:path");
const {simulateWith,root} = require("./audit-harness");
const read = file=>fs.readFileSync(path.join(root,file+".js"),"utf8");
const trials=require("./field-fixture")(read("tools/effects-trials"),2)
  .replace('id:"r"+i,name:"走者"','...selected.away.batters[i+1].player')
  .replace("startDefensePlay(hitLabels", `
    GameRecords.prepare();
    recordPitchThrown(activePitcher);
    GameRecords.contact({timeDiff:0,sweetSpotScore:.84},{x:field.plateX,y:field.plateY});
    finishPitch(hitLabels`);
const source=['const FieldMotion={pt:(x,y)=>({x,y}),tracker:()=>({})};',
  read("field-scene"), read("pp-records"),read("game-records"),trials].join("\n");

function scenarios(){
  const reads=()=>cpuAI.inspect().trace.filter(v=>v.event==="進塁判断");
  const names=["first","second","third","home"],bag=i=>({...getDefenseBasePoint(i)});
  cpuAI.debug(true);
  function replay(seed){
    // Replay the original throws with their original level even if the UI default changes.
    cpuAI.configure({away:2,home:2});
    startTrial(seed);
    let ticks=0;
    const samples=[];
    while(gamePhase==="defense"&&++ticks<2100){
      const old=[...defenseState.baseRunners,defenseState.runner].filter(Boolean)
        .map(r=>({r,x:r.x,y:r.y}));
      __advanceTime(tickMs);update(tickMs);
      if(pendingGameEnd||gamePhase!=="defense")break;
      for(const {r,x,y} of old){
        // Changing a decision must not reset a runner to his original base.
        if(r.isOut||!defenseState.cpuRead)continue;
        const step=Math.hypot(r.x-x,r.y-y);
        assert(step<=r.speed*tickMs/1000+1,"teleport "+seed+" "+r.id+" "+step);
        if(r.tagUp){
          assert(r.routeStartTime>=defenseState.outcome.fieldingTime);
          assert(!r.flyReturnRequired);
        }
      }
      if(defenseState.throw?.completed||defenseState.throw?.active)samples.push(defenseState.throw.targetBase);
    }
    assert(ticks<2100,"unfinished "+seed);
    const d=GameRecords.snapshot(),a=reads();
    const has=(action,reason)=>a.some(j=>j.action===action&&(!reason||j.reason.includes(reason)));
    return {d,a,has,play:d.plays[0],throws:samples};
  }
  const single=replay(41151);
  assert.equal(single.play.result,"single"); // 26
  assert(single.has("進塁","着地"));
  assert(replay(41089).has("帰塁","捕球成立")); // The short liner is now caught.
  assert(replay(41095).a.some(r=>r.reason.includes("頭上")&&r.ratio>.5)); // 27
  const fly=replay(41093),drop=replay(41091);
  assert(fly.has("ハーフウェー")&&fly.has("帰塁")); // 28, 29
  assert(drop.has("ハーフウェー")&&drop.has("進塁","着地")); // 30
  const liner=replay(41099);
  assert(liner.has("ハーフウェー","ライナー")); // 31
  // 警戒時の戻りと、捕球確定後の二走者の帰塁を分ける。
  assert.equal(liner.a.filter(v=>v.action==="帰塁"&&v.reason.includes("捕球成立")).length,2); // 59
  assert(new Set([fly,drop,liner].flatMap(s=>s.a.map(r=>r.ratio).filter(Number.isFinite))).size>1);
  const two=replay(41009);
  assert(two.has("進塁","二死")&&!two.has("ハーフウェー")); // 32
  assert(fly.a.some(r=>r.action==="タッチアップ"&&r.base==="home")); // 33
  assert(replay(41174).a.some(r=>r.action==="タッチアップ"&&r.base==="third")); // 34
  assert(single.d.players.some(p=>p.run.firstToThird)); // 35
  assert(single.d.players.some(p=>p.run.secondToHome)); // 36
  // 以前の返球例は二塁封殺になった。同じ一・二塁からの本塁返球も引き続き検査する。
  assert.equal(replay(41043).play.result,"fielderChoice");
  const relay=replay(41307);
  assert(relay.throws.includes("home"));
  assert(relay.a.some(r=>r.action==="進塁"&&r.base==="second"&&r.via==="home")); // 37
  const earnedDouble=replay(41017),earnedTriple=replay(41062);
  for(const [s,result,base,extra] of [[relay,"single","second",1],
      [earnedDouble,"double","third",1],[earnedTriple,"triple","third",0]]){
    const hit=s.d.players.find(p=>p.team===s.play.team&&p.id===s.play.batterId);
    assert.equal(s.play.result,result);
    assert.equal(s.play.after.bases[base],hit.id);
    assert.equal(hit.run.extra,extra);
    assert.equal(hit.bat.totalBases,["single","double","triple"].indexOf(result)+1);
  }
  assert(replay(41042).has("進塁","後逸")); // 38
  // 60. Two runners change their minds after a live catch. The throw is
  // chosen only after the defense has observed the return and the tag.
  assert(fly.has("帰塁")&&fly.has("タッチアップ")&&fly.throws.length);
  assert(relay.a.filter(r=>r.action==="進塁"&&r.via==="home").length>=2);

  // Isolate arm, speed, posture and base cover at the same point of pickup.
  function option({base=3,run=6,arm=8,depth=1480,offset=0,dive=false,cover=0,outs=1,tag=true}={}){
    cpuAI.configure({away:4,home:4});cpuAI.debug(true);startGame("watch");firstBatTeam=battingTeam="away";count.outs=outs;
    gamePhase="defense";defenseState=createDefenseState();
    const p=defenseState;
    const start=bag(base),r={id:"read",run,speed:getRunnerSpeed({run}),startBase:baseNameByIndex[base],currentBase:baseNameByIndex[base],targetBase:baseNameByIndex[base],...start,arrived:true,running:false};
    const at={x:bag(4).x+offset,y:bag(4).y-depth},f={...at,role:"R",fielding:6,speed:6,arm};
    const coverRole=base===1?"2B":base===3?"CA":"SS";
    p.baseRunners=[r];p.active=p.cpuRead=p.unifiedCircleCatchComplete=true;
    p.coverage={cover:{[base===3?"home":baseNameByIndex[base+1]]:coverRole}};
    p.fielders=[f,{role:coverRole,...bag(base+1),currentX:bag(base+1).x+cover,speed:5}];p.target=at;
    p.chosenFielder=f;p.outcome={caught:true,needsThrow:!tag,fieldingTime:2};p.battedBall={trajectory:"fly",isGrounder:!tag};
    p.catchVisual={startTime:2,catchStyle:dive?"stretch":"ground",edgeCatchRatio:dive?.95:0,fromX:at.x+78,point:at,catchRadius:100,caughtInAir:tag};
    p.duration=10000;ball.x=at.x;ball.y=at.y;ball.trail=[];
    return {p,r};
  }

  function decide(opts){
    option(opts);
    cpuAI.running(2.25);
    return reads().at(-1);
  }
  // 39. A visibly slow throw toward first. No access to a queued command.
  const slow=option({base:2,tag:false,run:10});
  slow.p.throw={from:slow.p.target,startTime:2.04,
    get targetBase(){throw Error("private throw target");},
    get to(){throw Error("future destination");},
    get endTime(){throw Error("future result");}};
  const dst=bag(1);
  ball.x=lerp(slow.p.target.x,dst.x,.075);ball.y=lerp(slow.p.target.y,dst.y,.075);
  cpuAI.running(2.7);
  const slowRead=reads().at(-1);
  assert(slowRead.via==="first"&&slowRead.advance&&slowRead.reason==="送球の遅れ");
  assert.equal(slow.r.targetBase,"third");
  const cases={cover:0,arm:0,speed:0,dive:0};
  for(let n=0;n<24;n++){
    const plain=decide({depth:1480});
    const cover=decide({depth:1480,cover:1200}),dive=decide({depth:1480,dive:true});
    assert(dive.receive>plain.receive&&cover.receive>plain.receive);
    if(!plain.advance&&cover.advance)cases.cover++; // 40
    if(!decide({depth:1500,arm:10}).advance&&decide({depth:1500,arm:3}).advance)cases.arm++; // 41
    if(!decide({depth:1500,run:1}).advance&&decide({depth:1500,run:10}).advance)cases.speed++; // 42
    if(!plain.advance&&dive.advance)cases.dive++; // 43
  }
  // H.1では深さ1440でダイブ後も自重する。判断が分かれる帯を2点×24回調べる。
  assert(!decide({depth:1440,dive:true}).advance);
  for(let n=0;n<24;n++){
    const plain=decide({depth:1490});
    const cover=decide({depth:1490,cover:1200}),dive=decide({depth:1490,dive:true});
    assert(dive.receive>plain.receive&&cover.receive>plain.receive);
    if(!plain.advance&&cover.advance)cases.cover++;
    if(!plain.advance&&dive.advance)cases.dive++;
  }
  assert(cases.cover>=36&&cases.dive>=36&&cases.arm>=18&&cases.speed>=18,JSON.stringify(cases));
  const s={outs:0,inning:3,length:3,lead:0,bottom:false,late:true,close:true,next:{power:5,meet:5}};
  const compare=changes=>BaseballStrategy.stretch({...s,...changes},BaseballStrategy.levels[1],
    {speed:0},"home",3.2,3.45,.04,()=>.5);
  assert(compare({outs:2}).advance&&!compare({outs:0}).advance); // 44
  assert(compare({outs:2,next:{power:1,meet:1}}).threshold<compare({outs:2}).threshold);
  assert(compare({bottom:true}).threshold<compare({}).threshold); // 45
  assert(compare({lead:-3}).threshold>compare({}).threshold);
  console.log("CPU running 26–45, 59–60",cases);
}

function rundown(){
  cpuAI.configure({home:3}); // Original default for this fixed race.
  modeSelect.value="single";firstBatSelect.value="home";startGame("single");cpuAI.debug(true);
  const b=selected.home.batters;
  bases.first=makeBaseRunner(b[2].player);
  bases.second=makeBaseRunner({...b[1].player,run:11}); // Keep a positive advance margin against the faster defense.
  setPitcherReady();
  const from=defenseField.bases.first,to=defenseField.bases.second;
  stealState={...createStealState(),active:true,returning:true,startBase:"first",targetBase:"first",
    runner:{...bases.first,x:lerp(from.x,to.x,.66),y:lerp(from.y,to.y,.66)}};
  assert(startPickoff("first"));
  let carry=false;
  for(let i=0;i<400&&gamePhase==="defense";i++){
    __advanceTime(tickMs);update(tickMs);
    if(!carry&&defenseState.heldBallBase==="first"){
      handleRundownCommand("second");carry=true;
    }
    if(defenseState.baseRunners.some(r=>r.targetBase==="third"))break;
  }
  assert(carry);
  const read=cpuAI.inspect().trace.find(v=>v.reason==="挟殺中の空き塁");
  assert(read&&read.advance&&read.gap>=read.required);
  assert.equal(defenseState.baseRunners.find(r=>r.startBase==="second").targetBase,"third");
  assert.equal(defenseState.baseRunners.find(r=>r.startBase==="first").targetBase,"first");
  assert(defenseState.rundown.moving&&defenseState.baseRunners.every(r=>r.running));
  console.log("CPU running 56",read.reason,read.gap.toFixed(3));
}
simulateWith(source+require("./field-fixture").recordedPace,19,scenarios);
simulateWith(source,19,rundown);
