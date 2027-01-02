"use strict";
const {root,simulateWith}=require("./audit-harness");
const fs=require("node:fs"),path=require("node:path");
const read=file=>fs.readFileSync(path.join(root,file+".js"),"utf8");
const ext=[
  'const FieldMotion={sizes:{infield:100,field:90},pt:(x,y)=>({x,y}),direction:()=>1,cue:(m,k)=>m.action=k,tracker:()=>({reset(){},sample:()=>({}),commit:(key,m)=>FieldMotion.last=m})};',
  'const played=[],StadiumAudio={play:(id,o)=>played.push({id,...o}),reset(){},crowd(){}};',
  read("field-scene"),read("match-events"),require("./recorded-dodgers"),
  require("./field-fixture")(fs.readFileSync(path.join(__dirname,"../tools/effects-trials.js"),"utf8"),3)
].join("\n");

// Also runnable on the before snapshot with AUDIT_ROOT and --throws.
simulateWith(ext,41,function manual(trace){
  const times=[];
  for(const seed of [55433,1512529,1773856,42337]){
    for(const fast of [false,true]){
      startTrial(seed);
      const team=fieldingTeam(),d=defenseState;
      gameMode="versus";defenseControlMode[team]="manual";
      for(let tick=1;tick<=500&&!d.catchVisual;tick++){__advanceTime(tickMs);update(tickMs)}
      assert(d.catchVisual&&canManualDefenseThrow("first"));
      const scoop=seed===1512529 || seed===42337;
      // 42337 は見た目だけ横っ飛び。送球準備時間は従来のすくい捕りと同じ。
      if(fieldScene.presentation)assert.equal(fieldScene.presentation(d).action,seed===55433?"groundCatch":seed===1512529?"scoopCatch":"diveCatch");
      const directions=new Set(["right"]);
      gamepadState.lastDirectionPress[team]={directions,time:gameNow()-(fast?0:500)};
      gamepadState.lastThrowButtonPress[team]=gameNow();
      handleDefenseThrowCommand("first",getDefenseThrowTimingOptions(team,directions));
      const s=d.throw;
      assert.equal(s.throwTimingSuccess,fast);
      assert(Math.abs(s.startTime-d.catchVisual.startTime-getAutoThrowSetSeconds(d.chosenFielder,d.outcome))<1e-6);
      if(seed!==55433)assert.equal(d.outcome.pickupExtra,scoop?.15:.35);
      let n=0;
      while(gamePhase==="defense" && (gameNow()-d.startTime)/1000<s.endTime && ++n<500){
        __advanceTime(tickMs);update(tickMs);
      }
      assert(n>0&&n<500);
      const duration=s.endTime-s.startTime;
      if(fast)assert(duration<times.at(-1)[2]-times.at(-1)[1]);
      times.push([seed,s.startTime,s.endTime,n,d.chosenFielder.role,s.from,s.to,Math.random()]);
    }
  }
  console.log("Manual normal/quick throws",times.map(t=>t.slice(0,4)));
  if(trace)console.log("Manual trace",JSON.stringify(times));
},process.argv.includes("--throws"));
if(process.argv.includes("--throws"))process.exit(0);

simulateWith(ext,42,function scenarios(){
  const normal={role:"C",t:3.5,air:true,liner:false,h:.98,descending:true,wait:1.4,
    travel:245,edge:.38,lateral:.2,depth:.3,effort:0,kmh:105};
  const running={wait:0,effort:.95,travel:202};
  const liner={liner:true,t:.62,kmh:164,wait:0,effort:.63,travel:54};
  const deep={...running,back:true,travel:285,depth:-.84,edge:.95,kmh:158};
  function check(i,props,action,min=0,max=1){
    const p=fieldScene.classify({...normal,...props});
    assert.equal(p.action,action,"case "+i);
    assert(p.level>=min&&p.level<=max,"rank "+i);
    assert.equal(!!p.text,p.level>=2);
    if(p.text?.includes("ジャンピング"))assert.equal(action,"jumpCatch");
    if(p.text?.includes("ダイビング"))assert.equal(action,"diveCatch");
    return p;
  }
  // 01–12. Same high descending ball over eight positions, and wait boundaries.
  ["P","CA","SS","2B","1B","C","L","R"].forEach((role,i)=>
    check(i+1,{role,travel:i===4?0:21,wait:i===4?3:1},"overheadCatch",0,0));
  check(9,{wait:2,edge:.98,lateral:.93},"overheadCatch",0,0);
  for(const wait of [.40,.50,.60])check(10,{t:2.8,wait},"overheadCatch",0,0);
  check(11,{travel:32,wait:.045,effort:1,h:.65},"flyCatch",0,0);
  check(12,{foul:true,role:"CA",wait:.32},"overheadCatch",0,0);
  // 13–20. Do not turn a sprint, reverse route or ordinary extension into a jump.
  for(const [i,props] of [[13,{forward:true}],[14,{lateral:.42}],[15,{depth:.38}],[18,{wait:.01}]])
    check(i,{...running,...props},"runningCatch");
  check(16,{...running,role:"SS",back:true},"backCatch");
  check(17,{...running,back:true,effort:.58},"backCatch",0,0);
  check(19,{h:.89,edge:.72,wait:.1,descending:false},"stretchCatch");
  check(20,{...liner,h:.58,edge:.82,lateral:-.75},"reachCatch");
  check("high and wide",{...running,h:.88,edge:.94,lateral:.9},"jumpCatch",2,2);
  check("forward",{...running,h:.51,forward:true,depth:.8,edge:.92},"diveCatch",2,2);
  // 21–27. Reaction liners and late over-the-shoulder plays at the wall.
  const jump=check(21,{...liner,role:"SS"},"jumpCatch",2,2);
  check(22,{...liner,role:"2B",descending:false},"jumpCatch",2,2);
  check(23,deep,"jumpCatch",2,3);
  check(24,{...deep,wait:.01},"jumpCatch",2,3);
  check(25,{...deep,fence:true},"jumpCatch",3,3);
  check(26,{...liner,h:.83},"linerCatch");
  check(27,{...liner,h:1},"jumpCatch",2,2);
  // 28–33. Low lateral contact, including a routine pickup at the same radius.
  const low={...liner,h:.25,edge:.98,lateral:.92};
  check(28,{...low,role:"SS"},"diveCatch",2,3);
  check(29,{...low,role:"2B",lateral:-.94},"diveCatch",2,3);
  check(30,{...low,liner:false,air:false,h:0},"diveCatch",2,3);
  check(31,{...running,forward:true,h:.18,depth:.92,edge:.99},"diveCatch",2,3);
  check(32,{...low,kmh:110,effort:.35},"reachCatch");
  check(33,{...running,h:.18,edge:.97,lateral:.96},"diveCatch",2,3);
  check("roller",{...running,air:false,edge:1.03,lateral:.83,t:4.3},"scoopCatch",0,0);
  check("no automatic highlight",{...deep,travel:211,edge:.85},"jumpCatch",1,1);
  check("no automatic jump",{...deep,travel:300,h:.76},"backCatch",2,3);
  // 34–40, 50. Real live-circle catches, throws, misses and errors.
  function play(seed){
    startTrial(seed);
    const d=defenseState;
    let up=false,home=false,error=null,contact=null;
    for(let i=0;gamePhase==="defense"&&i<1300;i++){
      __advanceTime(tickMs);update(tickMs);
      if(!d.catchVisual)assert(!matchEvents.banner(gameNow())?.duration,"unconfirmed catch");
      error??=d.errorRecovery?.type;
      up||=d.baseRunners.some(r=>r.tagUp);
      home||=d.throw?.targetBase==="home";
      contact??=fieldScene.presentation(d);
    }
    return {up,home,error,contact,outs:d.completedThrowOuts.length};
  }
  // 先回りで従来の飛び込みがすくい捕りに変わる。飛び込み併殺も別の打球で検査。
  const scoop=play(1512529);
  assert.equal(scoop.contact.action,"scoopCatch");assert.equal(scoop.outs,2);
  const dp=play(42337);
  assert.equal(dp.contact.action,"diveCatch");assert.equal(dp.outs,2);
  for(const [seed,type] of [[7919,"misplay"],[118785,"drop"],[966118,"fumble"],[130,"fumble"]]){
    const miss=play(seed);
    assert.equal(miss.error,type);assert.equal(miss.contact,null);
  }
  const tag=play(79190);
  assert(tag.up&&tag.home&&tag.contact.level===0);
  // 41–42. Play the third out through the normal game-over transition.
  for(const [seed,expected] of [[190208,"overheadCatch"],[2155832,"jumpCatch"]]){
    startTrial(seed);
    inning=maxInnings;half="top";scores.home=1;scores.away=0;count.outs=2;
    matchEvents.begin();played.length=0;
    let contact=null;
    for(let i=0;i<500&&gamePhase!=="gameover";i++){
      __advanceTime(tickMs);update(tickMs);
      contact??=fieldScene.presentation(defenseState);
    }
    assert.equal(contact.action,expected);
    assert.equal(gamePhase,"gameover");
    assert.equal(scores.home,1);assert.equal(scores.away,0);
    assert.equal(played.filter(e=>e.id==="cheer").length,0);
  }
  // 43–46. Controlled late-game score, bases and outs at a confirmed catch.
  const get=fieldScene.presentation;
  function event(p,gap,bottom,loaded,outCount){
    startTrial(2153968);
    inning=maxInnings;half=bottom?"bottom":"top";
    scores[battingTeam]=1;scores[fieldingTeam()]=1+gap;count.outs=outCount;
    bases=createEmptyBases();
    if(loaded)bases.third=makeBaseRunner(activeBatter);
    matchEvents.begin();played.length=0;
    fieldScene.presentation=()=>p;
    Object.assign(defenseState,{catchVisual:{caughtInAir:true},unifiedCircleCatchComplete:true,
      outcome:{caught:true,kind:"out"}});
    matchEvents.catchFeedback();matchEvents.catchFeedback();
    count.outs++;matchEvents.record("out");
    assert.deepEqual(played.map(e=>e.id),["ground"]);
    assert.equal(matchEvents.banner(gameNow())?.text??null,p.text);
    __advanceTime(1100);assert.equal(matchEvents.banner(gameNow()),null);
  }
  matchEvents.begin();played.length=0;
  const relay={active:true,startTime:1,endTime:3,to:{x:640},relay:{at:2,release:2.11,point:{x:100}}};
  for(const t of [1,1.1,2,2.05,2.12,2.2,3,3.1])matchEvents.throwing(relay,t);
  assert.deepEqual(played.map(e=>e.id),["toss","ground","toss","ground"]);
  const plain=fieldScene.classify(normal);
  event(plain,1,true,false,2);event(jump,1,true,false,2);
  event(jump,3,false,false,0);
  for(const [gap,bottom] of [[1,false],[0,false],[0,true]])
    event(jump,gap,bottom,true,2);
  fieldScene.presentation=get;
  startTrial(55433);
  const d=defenseState;
  d.startTime=gameNow()-1650;
  d.unifiedCircleCatchComplete=true;
  d.heldBallBase=null;
  for(const [target,key,end,slide] of [["second","r",2.8,true],["home","r",2.8,true],["third","r",3.6,false],["first","batter",2,false]]){
    d.throw={targetBase:target,startTime:1,endTime:end,from:d.target,to:defenseField.bases[target],throwTime:end-1};
    fieldScene.begin(d,{scale:1});
    const base=defenseField.bases[target];
    fieldScene.runner({...base,x:base.x-50,route:[defenseField.bases.first,base],targetBase:target,arrivalTime:2,running:true},key);
    assert.equal(FieldMotion.last.action==="runnerSlide",slide,target);
  }
  startTrial(2);matchEvents.begin();
  startFoulBallPlay(hitLabels.popup,.35,0,normalize({x:1.13,y:-1}),{launchAngle:67,unifiedDistanceRatio:.25});
  for(let i=0;i<400&&!defenseState.catchVisual;i++){__advanceTime(tickMs);update(tickMs)}
  const foul=fieldScene.presentation(defenseState);
  assert(defenseState.battedBall.isFoulBall&&foul.air&&foul.level<2);
  // 47–49 use the real camera and suspend/resume in visual-catches.js.
  console.log("Catch thresholds, errors, tag-up/home, DP, late innings and single notifications passed");
});
