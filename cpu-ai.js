"use strict";

// Engine adapter. The batter only receives public state at setup, then samples
// of the visible ball. In particular the pitcher's plan stays on this side.
cpuAI = (() => {
  const AI=BaseballStrategy;
  let delivery=null,completedPitch=null;
  let config={}, history, trace, levels, pending, swing, alignment, lastManager, lastSteal, seenPitches, teamStyle;
  let debug=false, busy=false;
  const key="simplest.cpu.level.v1";
  const selector=document.getElementById("cpuLevel");
  const watchKey="simplest.cpu.watch.v1";
  const watchSelectors=Object.fromEntries(teamIds.map(t=>[t,document.getElementById(t+"CpuLevel")]));
  let lastPass="";
  function level(n){return Number.isInteger(+n)&&+n>0&&+n<=AI.levels.length?+n:2}
  if(selector){
    try{selector.value=String(level(localStorage.getItem(key)))}catch{selector.value="2"}
    selector.addEventListener("change",()=>{
      try{localStorage.setItem(key,String(level(selector.value)))}catch{}
    });
    // 旧版の共通設定を初期値にし、観戦で変更した組み合わせは一人用と別に保存する。
    let saved;
    try{saved=JSON.parse(localStorage.getItem(watchKey))}catch{}
    for(const team of teamIds){
      const control=watchSelectors[team];
      if(!control)continue;
      control.innerHTML=selector.innerHTML;
      control.value=String(level(saved?.[team]??selector.value));
      control.addEventListener("change",()=>{
        const pair=Object.fromEntries(teamIds.map(t=>[t,level(watchSelectors[t]?.value)]));
        try{localStorage.setItem(watchKey,JSON.stringify(pair))}catch{}
      });
    }
  }
  const live=()=>gameMode==="watch"||gameMode==="single";
  const cpu=t=>live()&&(gameMode==="watch"||t!==playerTeam);
  const log=(event,data)=>{
    if(!debug)return;
    trace.push({event,inning,half,team:battingTeam,count:[count.balls,count.strikes,count.outs],...data});
    if(trace.length>80)trace.shift();
  };
  function applyLevels(){
    levels=Object.fromEntries(teamIds.map(t=>{
      const selectedLevel=gameMode==="watch" ? watchSelectors[t]?.value : selector?.value;
      return [t,AI.levels[level(config[t]??selectedLevel)-1]];
    }));
  }
  function reset(){
    lastPass="";
    delivery=completedPitch=null;
    call=null;lateExchange={};
    applyLevels();
    history={away:[],home:[]};trace=[];lastManager="";lastSteal={};seenPitches={away:0,home:0};teamStyle={};
    pending=swing=alignment=null;busy=false;
  }
  const hitter=(p,role)=>({id:p.id,role,meet:p.meet,power:p.power,run:p.run,arm:p.arm,bats:p.bats,
    fromBench:p.fromBench,attr:role==="CA"?"arm":outfielderRoles.includes(role)?"outfieldDefense":"infieldDefense",
    infieldDefense:p.infieldDefense??5,outfieldDefense:p.outfieldDefense??5,defense:getBatterDefenseRating(p,role)});
  const arm=p=>({id:p.id,throws:p.throws,fastKmh:p.fastKmh,control:p.control,stuff:p.stuff,
    leftBreak:p.leftBreak,rightBreak:p.rightBreak,fastChange:p.fastChange,slowChange:p.slowChange,stamina:p.stamina??5});
  const roster=t=>selected[t].batters.map(e=>hitter(e.player,e.role));
  function style(t){
    return teamStyle[t]??=AI.style(roster(t),selected[t].pitchers.map(arm),config.style);
  }
  function situation(){
    const team=battingTeam,lead=scores[team]-scores[fieldingTeam()];
    const lineup=selected[team].batters;
    const next=lineup[(battingOrderIndex[team]+1)%lineup.length];
    return {...count,inning,length:maxInnings,lead,close:Math.abs(lead)<=1,late:inning>=Math.max(1,Math.ceil(maxInnings*.65)),
      bottom:half==="bottom",first:!!bases.first,second:!!bases.second,third:!!bases.third,
      b:hitter(activeBatter),p:arm(activePitcher),next:hitter(next.player),outside:-getPullSide(),
      after:hitter(lineup[(battingOrderIndex[team]+2)%lineup.length].player),passed:lastPass===inning+half,
      pitcher:activePitcher.id,batter:activeBatter.id,stamina:getPitcherStaminaPercent(activePitcher)};
  }
  function read(s,bat){
    const d=levels[bat?battingTeam:fieldingTeam()];
    return AI.scout(history[battingTeam],s,bat,config.learning!==false&&d.adapt>0,d);
  }
  function pass(plan){
    const t=fieldingTeam();
    if(!plan?.decision?.duel?.declare||!cpu(t)||isPlayerPitching()||gameClock.suspended||
       pauseMenuState.active||gamePhase!=="playing"||isPitching||pendingPitch||ball.active||stealState.active||
       pitcherReady||isInputLocked()||isSwitchBatterChoicePending())return false;
    const s=situation(),duel=AI.matchup(s,levels[t],read(s,false));
    if(!duel.declare)return false;
    lastPass=inning+half;
    log("申告敬遠",{duel,batter:s.batter,pitcher:s.pitcher});
    computerPitchPlan=null;autoPitchTimer=Infinity;
    declareIntentionalWalk();
    if(gamePhase==="playing"&&!pendingGameEnd)scheduleNextPitch(1550);
    return true;
  }
  const pitchPace=(type,scale)=>scale<.94||type==="slow"?"offSpeed":
    scale>1.06||type==="fast"||type==="special"?"quick":"regular";
  function choose(){
    const s=situation(),team=fieldingTeam(),d=levels[team],scout=read(s,false);
    const prior=history[battingTeam].at(-1);
    s.lastBait=prior?.bait && !prior.result && prior.batter===s.batter;
    if(prior?.pitcher===s.pitcher){
      s.lastDownUp=prior.downUp;
      s.lastInOut=prior.inOut;
    }
    const plan=AI.pitch(s,d,scout,style(team),Math.random);
    const {type,direction}=plan;
    const course={direction,intent:plan.goal,outsideBalls:plan.outsideBalls};
    if(plan.edgeFraction!=null)course.edgeFraction=plan.edgeFraction;
    const command=applySharedComputerPitchAim({type,course,bendSegments:plan.bend,speedChangeSegments:plan.speed,
      pitcherX:clamp(field.centerX+pitcher.moveStep*plan.step,pitcher.minX,pitcher.maxX),humanControls:true});
    const bend=plan.bend[0];
    const radius=getPitchRadius(type);
    const corner=getPitchCourseTargetX({direction:1},radius)-field.plateX;
    const desired=plan.outsideBalls ? command.targetX
      : field.plateX+corner*plan.edge*(direction||bend?.direction||0);
    // Vary the time holding a legal key, never the accuracy of the pitcher.
    // Fast and slow deliveries have very different times for a bend to grow.
    let predicted=predictComputerPitch(command);
    // Slowing down lengthens the time in the input window. Avoid a sustained
    // brake at the speed limit, which can also magnify the lateral bend.
    const speed=plan.speed[0];
    // 横変化を長くかける遅球は、減速で飛行時間が延びると大きく曲がりすぎる。
    // 早い段階のブレーキは実移動距離で短く切り、変速後の時刻のずれを避ける。
    if(bend?.byDistance && speed?.direction<0 && !speed.holdToPlate){
      const pulse=type==="slow"?.024:.055;
      speed.end=Math.min(speed.end,speed.start+pulse);
      speed.byDistance=true;
      predicted=predictComputerPitch(command);
    }
    // 意図した長押しは短縮しない。曲げ方は変速後の軌道で調整する。
    if(plan.speed.length===1 && !speed.holdToPlate && (predicted.speedScale<.59||predicted.speedScale>1.4)){
      const target=1+speed.direction*.2;
      for(const fraction of [.35,.6,.84]){
        const start=speed.byDistance?speed.start:.18;
        const candidate=[{...speed,start,end:start+(speed.end-speed.start)*fraction}];
        const estimate=predictComputerPitch({...command,speedChangeSegments:candidate});
        if(Math.abs(estimate.speedScale-target)<Math.abs(predicted.speedScale-target)){
          predicted=estimate;
          command.speedChangeSegments=candidate;
        }
      }
      plan.speed=command.speedChangeSegments;
    }
    if(bend?.byDistance){
      // 曲げ始める位置を保ち、投球前の左スティックの傾きで着地点を合わせる。
      // 大きく曲がる遅球は、入力終了を早めた候補も試す。
      const fitAim=(segments,estimate)=>{
        const edgeFraction=clamp(plan.edge-direction*estimate.breakX/corner,.28,1);
        const trial=applySharedComputerPitchAim({...command,course:{...course,edgeFraction},bendSegments:segments});
        const preview=predictComputerPitch(trial);
        if(Math.abs(preview.x-desired)<Math.abs(predicted.x-desired)){
          predicted=preview;
          Object.assign(command,trial);
        }
      };
      fitAim(plan.bend,predicted);
      if(Math.abs(predicted.x-desired)>4){
        const last=plan.bend.at(-1);
        for(const fraction of [.72,.47,.32,.20]){
          const candidate=[...plan.bend.slice(0,-1),{...last,end:last.start+(1-last.start)*fraction}];
          fitAim(candidate,predictComputerPitch({...command,bendSegments:candidate}));
          if(Math.abs(predicted.x-desired)<3)break;
        }
      }
      plan.edgeFraction=command.course.edgeFraction;
      plan.bend=command.bendSegments;
    }else if(bend){
      const durations=plan.edgeFraction!=null?[.24,.45,.70,1.35,1.85]:d.mix<.45?[.65]:[.48,.78,1.4,1.85];
      const tryBend=(start,length)=>{
        const candidate=[{direction:bend.direction,start,end:Math.min(.94,start+length)}];
        const estimate=predictComputerPitch({...command,bendSegments:candidate});
        if(Math.abs(estimate.x-desired)<Math.abs(predicted.x-desired)){
          predicted=estimate;
          command.bendSegments=candidate;
        }
      };
      for(const fraction of durations)tryBend(bend.start,(bend.end-bend.start)*fraction);
      // 中央に寄り過ぎる予測なら、変化を短くかける操作も比較する。
      if(plan.edgeFraction!=null){
        if(plan.tempt && predicted.zone)tryBend(.28,.32);
        if(Math.abs(predicted.x-desired)>4){
          tryBend(.41,.19);
          tryBend(.62,.06);
          tryBend(.72,.04);
        }
      }else if(d.cornerHold && direction && !plan.tempt && direction*(predicted.x-desired)<0){
        for(const fraction of [.22,.34])tryBend(bend.start,(bend.end-bend.start)*fraction);
      }
      if(Math.abs(predicted.x-desired)>9){
        tryBend(.66,.042);
        tryBend(.77,.026);
      }
      if(Math.abs(predicted.x-desired)>14){
        const straight=predictComputerPitch({...command,bendSegments:[]});
        if(Math.abs(straight.x-desired)<Math.abs(predicted.x-desired)){
          command.bendSegments=[];
          predicted=straight;
        }
      }
      plan.bend=command.bendSegments;
    }
    Object.assign(plan.matchup,{pitcherId:s.pitcher,batterId:s.batter});
    const location=plan.side<0?"内角":plan.side>0?"外角":"中央";
    Object.assign(plan,{course:location+(plan.tempt?"ボール":""),
      aim:{x:command.targetX,y:command.targetY},desiredX:desired,predicted,
      pace:pitchPace(type,predicted.speedScale),actual:null,controlError:null,missType:null});
    command.decision=plan;
    log("配球",{plan,scout,level:d.name,style:style(team)});
    return command;
  }
  function startDelivery(plan){
    completedPitch=null;
    delivery=live()&&cpu(fieldingTeam())?plan??null:null;
  }
  function finishDelivery(){
    const plan=delivery;
    delivery=completedPitch=null;
    if(!plan||!live())return;
    const atPlate=Number.isFinite(ball.plateCrossingX);
    const actual=atPlate?{x:ball.plateCrossingX,y:field.plateY,atPlate}:
      Number.isFinite(ball.x+ball.y)?{x:ball.x,y:ball.y,atPlate}:null;
    // Do not extrapolate a hit or HBP which ended flight before the plate.
    const controlError=Number.isFinite(ball.targetX)?ball.targetX-plan.aim.x:null;
    const missType=ball.commandMissType??null;
    Object.assign(plan,{actual,controlError,missType,endpointError:atPlate?actual.x-plan.predicted.x:null});
    const {purpose,course,type,predicted,pace,outsideBalls}=plan;
    completedPitch={purpose,policy:plan.duel?.policy,course,type,predicted,actual,controlError,missType,pace,outsideBalls,bait:plan.tempt};
  }

  // This game's only two infielders are SS and 2B. They guard the third and
  // first base lines respectively. Read their real positions and ratings.
  const safetyShown=new WeakSet();
  function visibleField(team){
    const all=getDefensiveLineup(team),find=role=>all.find(f=>f.role===role);
    const left=find("SS"),right=find("2B"),p=find("P");
    const out=all.filter(f=>outfielderRoles.includes(f.role));
    const home=defenseField.bases.home;
    const normal=infielderStartPoint("2B").y,forward=(left.y+right.y)/2-normal;
    const room=(f,side)=>{
      const targetX=home.x+side*190,targetY=home.y-228;
      const reach=Math.hypot(f.x-targetX,f.y-targetY)/getFielderSpeed(f);
      const cover=Math.hypot(p.x-targetX,p.y-targetY)/getFielderSpeed(p);
      return clamp(.5+(reach-3)*.18+(cover-1.7)*.19-(f.arm-5)*.024,.05,1);
    };
    const third=room(left,-1),first=room(right,1);
    // Rough race for a bunt down the third-base line, with an estimated
    // exchange. This point is only an aim, never the actual ball destination.
    const x=home.x-200,y=home.y-190,base=defenseField.bases.first;
    const runTime=Math.hypot(home.x-base.x,home.y-base.y)/getRunnerSpeed(activeBatter);
    const fieldTime=Math.min(...[p,left].map(f=>getFielderTravelTime(f,Math.hypot(x-f.x,y-f.y))
      +.18+Math.hypot(base.x-x,base.y-y)/(getArmThrowSpeed(f.arm)*fieldTuning.throwBoost)));
    const depth=out.reduce((v,f)=>v+outfielderStartPoint(f.role).y-f.y,0)/out.length;
    return {left:third,right:first,gap:Math.max(third,first),forward,alert:clamp(forward/84,0,1),
      arm:out.reduce((v,f)=>v+f.arm,0)/out.length,depth,safetyMargin:fieldTime-runTime};
  }
  // Called before the engine reads the pitch buttons, computes its target or
  // charges stamina. There is no pitch type, target or velocity argument.
  let call=null,lateExchange={};
  function teamOrder(s){
    if(!cpu(battingTeam)||isPlayerRunning()||isAnyPracticeMode()||
       (typeof scenarioTest!=="undefined"&&scenarioTest.active))return {kind:"normal"};
    if(!s.first&&!s.second&&!s.third)return {kind:"normal"};
    const target=s.first&&!s.second?"second":s.second&&!s.third?"third":null;
    const from=target==="second"?"first":target?"second":null;
    const man=bases[from],run=man?.run??0,arm=getTeamCatcherArm(fieldingTeam());
    const historyList=history[battingTeam],seen=historyList.filter(p=>p.pitcher===s.pitcher).slice(-14);
    const historySlow=(2+seen.filter(p=>p.type==="slow").length)/(8+seen.length);
    const speed=Math.max(60,s.p.fastKmh-getStaminaSpeedDrop(activePitcher));
    const flight=type=>(field.plateY-pitcher.y-96)/(8.05*pitchTypes[type].speedFactor*(speed/150)*actualPitchSpeedBoost*60);
    const predicted=(2*flight("fast")+3*flight("normal")+2*flight("slow")+flight("special")+
      seen.reduce((total,p)=>total+flight(p.type),0))/(8+seen.length);
    const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
    const b=defenseField.bases,windup=pitchWindupDuration/1000;
    const runTime=from?dist(b[from],b[target])/getStealRunnerSpeed(man):0;
    const tagTime=windup+predicted+stealTuning.catcherReleaseDelaySeconds+stealTuning.catcherExchangeSeconds+.12+
      (target?dist(b.home,b[target])/((stealTuning.catcherThrowBaseSpeed+arm*22)*stealTuning.manualQuickThrowSpeedScale*fieldTuning.stealBoost):0);
    const o={from,target,run,windup,arm,runTime,tagTime,historySlow,firstRun:bases.first?.run,thirdRun:bases.third?.run,
      recent:seenPitches[battingTeam]-(lastSteal[battingTeam]??-50)<4,lateExchange:lateExchange[fieldingTeam()],
      baseChance:man?getComputerStealChance(man,target):0};
    const plan=AI.runningCall(s,levels[battingTeam],style(battingTeam),o,Math.random);
    log("盗塁評価",plan);return plan;
  }
  function prepare(){
    if(!live())return;
    const s=situation(),team=battingTeam,fielders=fieldingTeam();
    s.order=call=teamOrder(s);
    pending=s;swing=null;alignment=null;
    if(cpu(fielders)){
      alignment={team:fielders,...AI.shift(s,levels[fielders],read(s,false))};
      log("守備位置",{...alignment});
    }
    if(!cpu(team))return;
    const prior=history[team].at(-1);
    s.failedBunt=!!(s.strikes&&prior?.bunt&&prior.batter===s.batter&&!prior.result);
    s.safetyUsed=safetyShown.has(history[team]);
    s.runners={first:bases.first?.run,second:bases.second?.run,third:bases.third?.run};
    s.defense=visibleField(fielders);
    const scout=read(s,true);
    const a=AI.approach(s,levels[team],scout,style(team),Math.random);
    // Only the batting side's observations of this pitcher, within this game.
    a.repeats=AI.reversalMemory(config.learning===false?[]:history[team],s.pitcher);
    swing={a,s,d:levels[team],samples:[],action:"wait",decision:null,start:null};
    log("打席方針",{a,scout,defense:s.defense,order:s.order,level:levels[team].name,style:style(team)});
  }
  function confirmMatchup(){
    if(live()&&(!pending||pending.batter!==activeBatter.id||pending.pitcher!==activePitcher.id))prepare();
  }
  function buntWatch(now){
    if(!pending||!isPitching||ball.crossedPlate)return;
    const sw=swing,elapsed=now-pitcher.windupTime;
    // Safety bunts are shown late. Use the same hold, release and swing
    // functions as the human controls. A held bunt cannot move the batter.
    if(sw&&sw.a.swing==="bunt"&&sw.action==="wait"&&!sw.showing&&cpu(battingTeam)){
      const reveal=sw.a.method==="safety"?780:sw.a.order==="normal"?110:620;
      if(elapsed>=reveal){
        sw.showing=true;
        startBuntStance(now);
        sw.showing=isBuntStanceActive();
        if(sw.showing){
          if(sw.a.method==="safety")safetyShown.add(history[battingTeam]);
          log("バントの構え",{method:sw.a.method,elapsed,aim:sw.a.buntAim});
        }
      }
    }
    // Only the visible posture is considered, including a human's stance.
    // Never inspect the hitter's plan on behalf of the fielding team.
    const t=fieldingTeam();
    if(alignment?.team===t&&cpu(t)){
      const a=alignment,d=levels[t],shown=isBuntStanceActive();
      if(a.shown!==shown){
        a.shown=shown;a.reactAt=now+d.fieldMs;
        if(shown){
          const guards=getDefensiveLineup(t).filter(f=>f.role==="SS"||f.role==="2B");
          a.speed=Math.min(...guards.map(getFielderSpeed))*.85;
          log("バント警戒",{elapsed,forward:a.forward,reaction:d.fieldMs});
        }
      }
      const dt=clamp(now-Math.max(a.updated??now,a.reactAt),0,80)/1000;
      a.updated=now;
      if(dt&&a.speed){
        const goal=shown?54+d.tactics*54:0,step=a.speed*dt*(shown?1:.75);
        a.charge=(a.charge??0)+clamp(goal-(a.charge??0),-step,step);
      }
    }
    if(!sw?.showing||sw.checked||sw.a.order!=="normal"||sw.a.method==="safety"||ball.inPitch
        ||elapsed<700||elapsed>pitchWindupDuration-95)return;
    sw.checked=true;
    const fieldNow=visibleField(t);
    const read=AI.readBunt(sw.a,sw.s,sw.d,fieldNow.forward-sw.s.defense.forward);
    if(read.change){
      cancelBuntStance();
      sw.showing=false;
      sw.a={...sw.a,method:"buster",swing:"strong",push:fieldNow.right>fieldNow.left,
        choiceReason:"両内野手の前進を投球前に確認"};
    }
    log("バント再判断",{...read,elapsed,method:sw.a.method,roll:sw.a.busterRoll});
  }
  function sample(){
    if(!swing)return;
    const sw=swing,now=gameNow();
    sw.start??=now;
    const samples=sw.samples;
    // Watch play runs fixed ticks. Use elapsed ticks so skips in a previous
    // celebration cannot move a sample across a reaction/read boundary.
    const elapsed=now-sw.start;
    const ms=gameMode==="watch" ? Math.round(elapsed/tickMs)*tickMs : elapsed;
    samples.push({ms,x:ball.x,y:ball.y});
    if(samples.length>4)samples.shift();
    // Continue watching after a take or swing for the next pitch only.
    AI.trackReversal(sw.a,samples,field.plateY);
    if(sw.action!=="wait" || (swingState.didSwingThisPitch&&!sw.showing))return;
    if(sw.startAt!=null){
      if(now>=sw.startAt){
        sw.action=sw.decision.action;
        startSwing(now,sw.action);
      }
      return;
    }
    // Preserve the strategy's timing bias relative to the new ideal input.
    const baseLead=swingTimeAtProgress(.56,swingState.duration,battingProfiles.current);
    const leadShift=swingTimeAtProgress(.56)-baseLead;
    // Convert the visible vertical displacement to a fastball-equivalent speed.
    // Neither the actual pitch type nor its commanded speed enters the read.
    const speedUnit=150*tickMs/(8.05*pitchTypes.fast.speedFactor*actualPitchSpeedBoost);
    const z=AI.observe(sw.a,sw.s,sw.d,samples,{baseLead,leadShift,speedUnit,x:field.plateX,y:field.plateY,half:field.strikeZoneWidth/2+12});
    if(!z)return;
    sw.decision=z;
    if(z.action==="wait")return;
    sw.action=z.action;
    log("打撃判断",{...z,level:sw.d.name,moveX:batter.x-getInitialBatterX(getBatterMoveBox()),roll:sw.a.roll,samples:samples.slice()});
    if(z.action==="bunt"){
      sw.showing=true;
      startBuntStance(now);
    }else if(z.action==="take"){
      if(sw.showing){cancelBuntStance();sw.showing=false}
    }else if(z.at>z.ms){
      // A late decision cannot be rescued by automatically swinging early.
      sw.startAt=sw.start+z.at;
      sw.action="wait";
    }else startSwing(now,z.action);
  }
  function move(delta){
    if(!swing||swing.action!=="wait"||!swing.decision||swing.startAt!=null||swing.showing)return;
    const box=getBatterMoveBox();
    const aim=clamp(swing.decision.aim,-55,55);
    const max=swing.d.tracking*batterMoveTuning.keyboardMoveSpeed*delta/(1000/60);
    batter.x=clamp(batter.x+clamp(getInitialBatterX(box)+aim-batter.x,-max,max),box.left,box.right);
    const y=738+swing.decision.steer*.46;
    batter.y=clamp(batter.y+clamp(y-batter.y,-max,max),box.top,box.bottom);
  }
  function finish(kind,diff,dir){
    // Remember the delivered command, even against a human batter or if
    // contact ended the flight before the second input.
    const thrown=delivery;
    finishDelivery();
    const s=pending;
    if(!s||!live())return;
    pending=null;
    const contact=kind==="hit"||kind==="out"||kind==="foul";
    const swung=!!swingState.didSwingThisPitch||contact;
    const x=(ball.plateCrossingX??ball.x)-field.plateX;
    // Complete the observation only after the play. Use the actual travel to
    // the last visible point, including speed changes before contact.
    const elapsed=(ball.plateCrossingTime??gameNow())-ball.pitchStartTime;
    const distance=(Number.isFinite(ball.plateCrossingTime)?field.plateY:ball.y)-(pitcher.y+96);
    const velocity=elapsed>0&&distance>0?distance/elapsed*150*tickMs/(8.05*pitchTypes.fast.speedFactor*actualPitchSpeedBoost):null;
    // 外れ幅は実際の通過位置から測る。通過前の打球や死球から狙いを推測しない。
    const gapBalls=Number.isFinite(ball.plateCrossingX)
      ? getPitchGapBalls(ball.plateCrossingX,ball.radius)
      : null;
    const rec={gapBalls,bait:completedPitch?.bait,steal:!!stealState.active,velocity,bend:Math.sign(ball.curvePower),change:Math.abs(ball.speedScale-1)>.05?Math.sign(ball.speedScale-1):0,
      type:currentPitchType,batter:s.batter,pitcher:s.pitcher,balls:s.balls,strikes:s.strikes,
      side:Math.abs(x)<18?0:Math.sign(x)*s.outside,
      // Do not treat a ball put in play before the plate as a proven chase.
      zoneKnown:!contact||ball.touchedPlate||Number.isFinite(ball.plateCrossingX),
      zone:ball.touchedPlate||isBallInStrikeZone()||(!swung&&kind==="strike"),
      swing:swung,miss:swung&&!contact,solid:contact&&kind!=="foul"&&battingFeedback.sweet>.62,
      dir:contact&&dir?Math.sign(dir.x):0,kind,bunt:swung&&swingState.type==="bunt",
      full:swung&&swingState.type==="strong",pace:pitchPace(currentPitchType,ball.speedScale),
      breaking:Math.abs(ball.curvePower)>.24||ball.speedScale<.94,
      timing:!swung?0:contact?diff:swingState.startTime+swingTimeAtProgress(.56)-(ball.plateCrossingTime??ball.plateTime)};
    rec.method=!swung?"take":swing?.a.method??({weak:"half",strong:"full",grounder:"ground",bunt:"bunt"})[swingState.type];
    if(swing?.decision?.method)rec.method=swing.decision.method;
    if(thrown){
      rec.downUp=thrown.speed?.[1]?.direction===1;
      rec.inOut=thrown.bend?.[1]?.direction===s.outside;
    }
    if(swing?.a.motion){
      const {bend,shift}=swing.a.motion;
      rec.reverseBend=bend?.dir||0;
      rec.reverseSpeed=shift?.dir||0;
      rec.readDelay=swing.decision?.readDelay||0;
    }
    rec.order=s.order?.kind??"normal";
    const logbook=history[battingTeam];
    seenPitches[battingTeam]++;
    logbook.push(rec);if(logbook.length>40)logbook.shift();
    log("投球結果",rec);
    swing=null;
  }
  function plateAppearance(result){
    if(!live())return;
    const last=history[battingTeam].at(-1);
    if(last&&last.batter===activeBatter.id&&!last.result)last.result=result;
    log("打席結果",{result,batter:activeBatter.name});
  }
  function changeMode(){
    applyLevels();
    if(!live()){call=swing=pending=alignment=null;return}
    if(isPlayerBatting()){swing=null;call=null;computerStealPlan=null}
    if(isPitching&&!isPlayerBatting()&&!swing&&!swingState.didSwingThisPitch)prepare();
  }
  function position(point,t){
    if(!alignment||!cpu(t)||alignment.team!==t)return point;
    const {lateral,depth,forward}=alignment;
    const out=outfielderRoles.includes(point.role);
    const charge=alignment.charge??0;
    // The two infielders close on the bunt; L/R back up the vacated edges.
    // A buster now faces a real gap behind them.
    const support=out&&point.role!=="C"?charge*.44:0;
    return {...point,x:point.x+lateral*(out?1:.55),y:point.y+(out?-depth+support:forward+charge)};
  }
  function steal(runner,target,baseChance){
    const t=battingTeam;
    if(!cpu(t)||!baseChance)return baseChance;
    const plan=AI.steal(situation(),levels[t],style(t),runner.run,getTeamCatcherArm(fieldingTeam()),
      target,seenPitches[t]-(lastSteal[t]??-50)<4,baseChance);
    log("盗塁評価",plan);return plan.chance;
  }
  function throwing(options){
    const team=fieldingTeam();
    if(!cpu(team))return null;
    const result=AI.chooseThrow(options,situation(),levels[team],Math.random);
    log("送球判断",result);
    return result.base;
  }
  // React to an actual running start, never to a pending direction button.
  function chase(t,options,throwTimeMultiplier=1){
    if(!options.length||!cpu(fieldingTeam())||!defenseState.chosenFielder||!defenseState.target)return null;
    const previous=defenseState.throw;
    if(previous&&previous.startTime<=t&&t<previous.endTime)return null;
    const exchange=getBaseExchange(previous,t);
    const from=exchange?.from ?? defenseState.target;
    const f=exchange?.fielder ?? defenseState.chosenFielder;
    const candidates=options.map(r=>{
      const targetBase=r.flyReturnRequired?r.startBase:r.targetBase;
      const b=getDefenseBasePointByName(targetBase);
      const ready=exchange?.ready ?? (defenseState.outcome.fieldingTime+getAutoThrowSetSeconds(f,defenseState.outcome));
      const set=Math.max(0,ready-t);
      const eta=set+throwSeconds(f,from,targetBase)*throwTimeMultiplier;
      const run=Math.hypot(b.x-r.x,b.y-r.y)/Math.max(1,r.speed);
      return {targetBase,appeal:!!r.flyReturnRequired,margin:run-eta,runnerArrival:t+run,throwArrival:t+eta};
    });
    const aim=throwing(candidates);
    return options.find(r=>(r.flyReturnRequired?r.startBase:r.targetBase)===aim);
  }
  // Running estimates use only the live ball, visible fielders and an
  // observed release. No projected catch, queued destination or future out.
  const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const bagName=i=>i===4?"home":baseNameByIndex[i];
  const spot=f=>getDefenseFielderSimulationPosition(f);
  const delay=()=>levels[battingTeam].runMs/1000;
  const runOrder=()=>cpuAI.order?.()?.kind||"normal";
  function startRunners(){
    const p=defenseState;
    p.cpuRead=true;
    for(const r of p.baseRunners){
      r.cpuForced=r.startBase==="first"||!!bases.first&&(r.startBase==="second"||!!bases.second);
      if(r.readingFly&&r.explicitFlyDeparture)r.readingFly=false;
      if(r.running)runLog(r,r.targetBase,"進塁",count.outs===2?"二死でスタート":
        r.cpuForced?"フォース進塁":"投球時のスタートを継続");
    }
  }
  function runLog(r,base,action,reason,estimate={}){
    if(!debug)return;
    const key=[action,reason,base].join("/");
    if(r.cpuLog===key)return;
    r.cpuLog=key;
    log("進塁判断",{id:r.id,position:{x:r.x,y:r.y},run:r.run,speed:r.running?r.speed:0,
      direction:r.returning?"戻る":r.running?"進む":"停止",base,order:runOrder(),action,reason,
      ...estimate,advance:action==="進塁"||action==="タッチアップ"});
  }
  function throwSeconds(f,from,base){
    return getThrowProfile(f,distance(from,getDefenseBasePointByName(base)),{targetBase:base,from}).throwTime;
  }
  function nearest(at){
    let best=null;
    for(const f of defenseState.fielders||[]){
      const loc=spot(f),reach=getFielderCatchRangeRadius(f,defenseState.battedBall);
      const seconds=Math.max(0,distance(loc,at)-reach)/getFielderSpeed(f);
      if(!best||seconds<best.seconds)best={f,seconds,loc};
    }
    return best;
  }
  function covering(base,from){
    const p=defenseState,role=p.coverage?.cover?.[base]||({second:"2B",home:"CA"})[base];
    const f=p.fielders?.find(f=>f.role===role);
    if(!f)return 0; // first and third can be covered by anonymous receivers
    const bag=getDefenseBasePointByName(base);
    const d=distance(spot(f),bag);
    return Math.min(.68,Math.max(0,(d-48)/getFielderSpeed(f)-distance(from,bag)/(850*fieldTuning.throwBoost))*.33);
  }
  function catchRecovery(p){
    const v=p.catchVisual;
    if(!v)return 0;
    const kind=fieldScene?.catchType?.(v,p.battedBall);
    if(kind==="diveCatch")return .32;
    if(kind==="jumpCatch")return .18;
    const f=p.chosenFielder,travel=p.fielders.find(k=>k.role===f?.role);
    const back=travel&&travel.y-p.target.y>180;
    return (back?.08:0)+(v.edgeCatchRatio>.82?.07:0)+(isAtOutfieldFence(p.target,65)?.14:0);
  }
  // Identify the likely receiver by the ball's displacement after release.
  // An unreleased throw, including a player-selected target, is invisible.
  function observedLane(p,t){
    const toss=p.throw;
    if(!toss||toss.visualOnly||!toss.from||t<toss.startTime+delay()||toss.completed)return null;
    const from=toss.from,d=distance(from,ball);
    if(d<18)return null;
    let best=.93,base=null;
    for(const name of ["first","second","third","home"]){
      const to=getDefenseBasePointByName(name),len=distance(from,to);
      if(len<d-40)continue;
      const cos=((ball.x-from.x)*(to.x-from.x)+(ball.y-from.y)*(to.y-from.y))/(d*Math.max(len,1));
      if(cos>best){best=cos;base=name;}
    }
    return base;
  }
  function projection(t){
    const p=defenseState,h=p.battedBall,origin=p.origin||h?.origin;
    const trail=ball.trail||[],last=trail.at(-5),now=trail.at(-1);
    const dt=now&&last?now.elapsedSeconds-last.elapsedSeconds:0;
    const dx=dt>0?(now.x-last.x)/dt:origin?(ball.x-origin.x)/Math.max(.1,t):0;
    const dy=dt>0?(now.y-last.y)/dt:origin?(ball.y-origin.y)/Math.max(.1,t):0;
    const point=seconds=>clampPointInsideFence({x:ball.x+dx*seconds,y:ball.y+dy*seconds},24);
    return {point,speed:Math.hypot(dx,dy),height:now?.heightOffset||0};
  }
  function sourceAt(t){
    const p=defenseState;
    if(p.rundown?.moving)return {at:p.rundown,f:p.rundown.fielder,wait:.18,reason:"挟殺中"};
    // 送球が飛んでいる間は、持ち替えの判定で未到達の送球情報を読まない。
    const exchange=p.throw && (p.heldBallBase || t<p.throw.startTime) ? getBaseExchange(p.throw,t) : null;
    if(exchange?.base==="second" && !p.errorRecovery && !p.throw.dropped){
      return {at:exchange.from,f:exchange.fielder,wait:Math.max(0,exchange.ready-t),lane:"second",reason:"二塁で持ち替え"};
    }
    if(p.heldBallBase&&!p.errorRecovery&&!p.throw?.dropped){
      const base=p.heldBallBase;
      return {at:getDefenseBasePointByName(base),f:{arm:base==="home"?getTeamCatcherArm(fieldingTeam()):5},
        wait:.11,lane:base,reason:"塁上で保持"};
    }
    const loose=p.errorRecovery||p.throw?.dropped;
    if(!loose&&p.unifiedCircleCatchComplete){
      const f=p.chosenFielder,at=p.target,lane=observedLane(p,t);
      if(lane){
        const dst=getDefenseBasePointByName(lane);
        const nominal=throwSeconds(f,p.throw.from,lane)*Math.min(1,distance(ball,dst)/Math.max(1,distance(p.throw.from,dst)));
        const observed=distance(ball,dst)*(t-p.throw.startTime)/Math.max(1,distance(ball,p.throw.from));
        const remaining=clamp(observed,nominal*.78,nominal*1.35);
        return {at:dst,f:{arm:lane==="home"?getTeamCatcherArm(fieldingTeam()):5},
          wait:remaining+.14,lane,reason:lane==="home"?"本塁への送球を確認":remaining>nominal*1.2?"送球の遅れ":"送球方向を確認"};
      }
      const recovery=p.outcome.pickupExtra ?? catchRecovery(p);
      return {at,f,wait:Math.max(.04,(p.catchVisual?.startTime??p.outcome.fieldingTime)-t+
        getAutoThrowSetSeconds(f)+recovery),reason:recovery>=.3?"捕球後の起き上がり":"捕球を確認"};
    }
    const q=projection(t);
    const look=clamp(q.speed/1200,.18,.64),at=q.point(look);
    const a=nearest(at),here=nearest(ball);
    if(!a||!here)return null;
    // Do not assume an infielder missed a ball still within reach.
    const near=here.seconds<.19||here.seconds<a.seconds*.55;
    const nearestFielder=near?here.f:a.f;
    // 実際に壁で跳ね返ってから、外野手の向き直りと返球の減速を見込む。
    const f=!loose && p.wallContactTime!=null && p.surfaceContact==="wall"
      && getCurrentStadium().id==="fireworks" && outfielderRoles.includes(nearestFielder.role)
      ? {...nearestFielder,wallReturn:true} : nearestFielder;
    const wait=near?here.seconds:Math.max(look,a.seconds);
    return {at:near?{x:ball.x,y:ball.y}:at,f,
      wait:wait+getAutoThrowSetSeconds(f)+(loose?.34:.08),
      reason:p.throw?.dropped?"送球の乱れ":loose?"後逸・落球":"打球を追走中"};
  }
  function estimateOut(src,base){
    if(src.lane===base)return src.wait;
    const direct=src.wait+throwSeconds(src.f,src.at,base);
    const cover=covering(base,src.at);
    let relay=0;
    // Cut risk depends on a visible middle infielder actually in the lane.
    if(src.lane&&src.wait>.35){
      for(const f of defenseState.fielders){
        if(f.role!=="SS"&&f.role!=="2B")continue;
        const v=spot(f);
        if(distance(ball,v)+distance(v,src.at)-distance(ball,src.at)<34){
          relay=Math.max(relay,Math.min(.6,src.wait*.32));break;
        }
      }
    }
    return direct+.045+cover-relay;
  }
  function runnerRace(r,base,src,through=null,margin=0){
    const bag=getDefenseBasePointByName(base);
    const path=through?distance(r,through)+distance(through,bag):distance(r,bag);
    const start=r.returning?.19:r.arrived?.09:0;
    const run=path/Math.max(1,r.speed)+start+(through?.055:0)+.035;
    const receive=estimateOut(src,base);
    // Reuse the same observation error while considering the same base.
    // Waiting does not buy the CPU another lottery on every frame.
    if(r.readBase!==base){
      r.readBase=base;
      // Before pickup the extrapolated position itself is uncertain.
      // Do not consume the catch/error draw to perturb that estimate.
      r.readSample=defenseState.unifiedCircleCatchComplete?Math.random():.5;
    }
    const result=AI.stretch(situation(),levels[battingTeam],style(battingTeam),base,run,receive,margin,()=>r.readSample);
    return {...result,source:src.reason,arm:src.f.arm??5,via:src.lane||null};
  }
  function openBase(r,base){
    const p=defenseState;
    return base==="home"||![...p.baseRunners,p.runner].some(q=>q&&q!==r&&!q.isOut&&
      (q.targetBase===base||q.flyReturnRequired&&q.startBase===base||
       q.currentBase===base&&(q.readingFly||q.arrived||q.returning)));
  }
  function routeTo(r,base,t,{through=null,turn=false,wait=0}={}){
    const p=defenseState;
    if(r===p.runner)setBatterRunnerDestination(r,base,t+wait);
    else{
      const dest=getDefenseBasePointByName(base);
      r.route=[{x:r.x,y:r.y},...(through?[{...through}]:[]),{...dest}];
      r.routeStartTime=t+wait;
      r.routeDuration=getRunnerRouteDistance(r.route)/r.speed;
      r.arrivalTime=t+wait+r.routeDuration;
      r.targetBase=base;
      r.scored=base==="home";
    }
    r.running=true;r.arrived=false;r.returning=turn;r.readingFly=false;r.checkLead=false;
    if(turn)r.turnUntil=t+wait+.18;
    p.duration=Math.max(p.duration,(r.arrivalTime+.5)*1000);
    if(p.unifiedCircleCatchComplete&&cpu(fieldingTeam()))queueObservedRunnerChange(t);
  }
  // Read only the observed track. Invert its horizontal easing to estimate
  // carry, then account for a fielder getting underneath a descending ball
  // before it reaches the ground. No planned out, error or throw is consulted.
  const flyReadInterval=.14;
  function readFlight(t){
    const p=defenseState,h=p.battedBall;
    if(!p.flightRead || p.unifiedCircleCatchComplete || count.outs>=2)return;
    const list=p.baseRunners.filter(r=>r.readingFly&&!r.isOut&&!r.manualTargetBase&&!r.manualControlled);
    if(!list.length)return;
    if(p.errorRecovery||p.surfaceContact){
      for(const r of list.reverse())release(r,t);
      return;
    }
    if(t<(p.nextFlightRead??.12))return;
    p.nextFlightRead=t+flyReadInterval;
    const last=ball.trail.at(-1);
    if(!last||last.elapsedSeconds<=0)return;
    const elapsed=last.elapsedSeconds,flight=Math.max(.1,h.ballTime);
    const u=clamp(elapsed/flight,.001,1),progress=getBattedBallTravelProgress(u);
    const q=projection(t),height=last.height??last.heightOffset??0;
    const reachHeight=getLiveCircleCatchReachHeight();
    const descent=height>reachHeight?Math.min(1,reachHeight/height):1;
    const remaining=Math.max(0,flight-elapsed);
    const air=remaining-(u>.55?Math.min(remaining*descent,.32):.12);
    const ratio=getBattedBallTravelProgress(clamp((elapsed+Math.max(0,air))/flight,0,1))/progress;
    const at=clampPointInsideFence({x:p.origin.x+(last.x-p.origin.x)*ratio,y:p.origin.y+(last.y-p.origin.y)*ratio},24);
    let near=null;
    for(const f of p.fielders){
      const loc=spot(f),d=distance(loc,at),speed=getFielderSpeed(f);
      const closing=((at.x-loc.x)*(f.vx||0)+(at.y-loc.y)*(f.vy||0))/Math.max(1,d*speed);
      const radius=getFielderCatchRangeRadius(f,h);
      const set=d<radius*.84;
      const eta=Math.max(0,d-radius)/speed+Math.max(0,getFielderReactionDelay(f)-t)
        +(set?-.18:.08-.09*closing);
      if(!near||eta<near.eta)near={f,eta,set};
    }
    if(!near)return;
    const {f,eta,set}=near,depth=getFenceDistance(at);
    const liner=h.isLiner||h.isLineLiner,shallow=h.isPopupFly||depth<930;
    const margin=eta-air;
    // A high drive may still be well above glove level when it reaches
    // the wall. Estimate from recent observations, without reading wallHit.
    const prior=ball.trail.at(-3);
    const falling=prior && elapsed>prior.elapsedSeconds
      ? Math.max(0,(prior.height-height)/(elapsed-prior.elapsedSeconds)) : 0;
    const room=getFenceBoundaryDistanceForPoint(last)-getFenceDistance(last);
    const above=u>.72 && room<q.speed*.44 && height-falling*room/Math.max(q.speed,1)>reachHeight*1.65;
    const passed=above || !liner&&u>.56&&q.speed>0&&getFenceDistance(ball)>1470&&margin>.48&&
      p.fielders.filter(z=>outfielderRoles.includes(z.role)).every(z=>
        getFenceDistance(ball)-getFenceDistance(spot(z))>getFielderCatchRangeRadius(z,h)+65);
    for(const r of list.reverse()){
      const first=getDefenseBasePointByName(r.startBase),next=bagName(baseIndexByName[r.startBase]+1);
      const dest=getDefenseBasePointByName(next),length=distance(first,dest);
      const lead=distance(first,r)/length;
      const receive=flyReturnTime(f,at,r.startBase);
      const turn=r.returning?0:r.running?.14:.07;
      const back=lead*length/r.speed+turn;
      const cap=Math.max(0,(receive-turn-.16)*r.speed/length);
      const tag=!passed&&!liner&&!shallow&&margin<.34&&openBase(r,next)&&tagWorthwhile(r,f,at,next,!set);
      let ratio=shallow?.04:liner?.10:clamp(.18+margin*.23,.14,.46);
      if(passed)ratio=.80;
      else if(!shallow&&!liner&&margin>.54)ratio=.43;
      if(!passed)ratio=Math.min(ratio,cap);
      const retreat=tag||(!passed&&(back+.12>receive+air || (set||margin<-.15)&&air<back+.16));
      if(retreat)ratio=0;
      if(r.airRead && (r.leadGoal===ratio || Math.abs(r.leadGoal-ratio)<.045 && !retreat))continue;
      if(r.leadChanged!=null && t-r.leadChanged<.34 && !retreat)continue;
      r.waitForTag=tag;r.airRead=true;r.leadGoal=ratio;
      if(Math.abs(lead-ratio)<.015 && !r.running)continue;
      const point={x:lerp(first.x,dest.x,ratio),y:lerp(first.y,dest.y,ratio)};
      const returning=ratio<lead;
      if(r.running&&r.returning!==returning)r.turnUntil=t+.14;
      r.route=[{x:r.x,y:r.y},point];r.routeStartTime=t;
      r.routeDuration=distance(point,r)/r.speed;r.arrivalTime=t+r.routeDuration;
      r.arrived=false;r.running=true;r.returning=returning;r.leadChanged=t;
      runLog(r,next,returning?"帰塁":"ハーフウェー",tag?"タッチアップに備える":liner?"ライナーを警戒":passed?"頭上を越えた":"飛球と野手を再確認",
        {ratio,depth,arm:f.arm,runner:back,receive,gap:receive-back});
    }
  }
  function flyReturnTime(f,at,base){
    // The game includes relay transit in the arm-dependent throw time.
    // Add only preparation / cover delays, not a second full throw.
    const relay=defenseState.coverage?.relay;
    const exchange=relay && distance(at,getDefenseBasePointByName(base))>1720?.11:0;
    return getAutoThrowSetSeconds(f)+throwSeconds(f,at,base)+Math.max(covering(base,at),exchange);
  }
  function tagWorthwhile(r,f,at,next,moving){
    const i=baseIndexByName[r.startBase],depth=getFenceDistance(at);
    if(depth<[0,1850,1530,1150][i]||!outfielderRoles.includes(f.role))return false;
    const run=distance(getDefenseBasePoint(i),getDefenseBasePoint(i+1))/r.speed;
    const receive=flyReturnTime(f,at,next)+(moving?.1:0);
    const close=Math.abs(scores[battingTeam]-scores[fieldingTeam()])<=1;
    return receive-run>[0,.55,.26,.08][i]-(i===3&&close&&count.outs===1?.14:0);
  }
  function tryTags(t){
    const p=defenseState;
    if(!p.flightRead||!p.unifiedCircleCatchComplete||!p.catchVisual?.caughtInAir||
       count.outs>=2||isManualBaserunningControl()||p.errorRecovery||p.heldBallBase)return;
    for(const r of [...p.baseRunners].reverse()){
      if(!r.flightManaged||r.isOut||r.tagUp||r.flyReturnRequired||r.manualTargetBase||
         r.manualControlled||!r.arrived||r.currentBase!==r.startBase||r.tagConsidered)continue;
      const next=bagName(baseIndexByName[r.startBase]+1);
      r.tagConsidered=true;
      const f=p.chosenFielder,at=p.catchVisual.point;
      const moving=Math.hypot(f.vx||0,f.vy||0)>getFielderSpeed(f)*.65;
      if(!openBase(r,next)||!tagWorthwhile(r,f,at,next,moving))continue;
      const receive=flyReturnTime(f,at,next);
      if(t-p.catchVisual.startTime+distance(r,getDefenseBasePointByName(next))/r.speed>receive+.08)continue;
      r.tagUp=true;r.retreatBase=r.startBase;
      routeTo(r,next,t,{wait:.055});
      runLog(r,next,"タッチアップ","捕球と再触塁を確認");
    }
  }
  function onCatch(t){
    // Calls originate only at a confirmed catch or pickup. Rebuilding
    // animations from the original bases here would teleport lead runners.
    const p=defenseState;
    if(!p.cpuRead&&!p.flightRead)return;
    const air=p.outcome.caught&&!p.outcome.needsThrow;
    for(const r of [...p.baseRunners].reverse()){
      if(r.isOut||r.manualTargetBase||r.manualControlled)continue;
      if(air){
        if(r.readingFly&&distance(r,getDefenseBasePointByName(r.startBase))>1)r.explicitFlyDeparture=true;
        r.readingFly=false;r.cpuForced=false;
        if(r.explicitFlyDeparture&&count.outs<2)runLog(r,r.startBase,"帰塁","捕球成立・元の塁へ");
      }else if(r.readingFly){
        release(r,t);
      }
    }
    p.nextReadAt=0;
  }
  function release(r,t,wait=0){
    const base=bagName(baseIndexByName[r.startBase]+1);
    if(!openBase(r,base))return;
    const p=defenseState;
    const contact=p.errorRecovery?.type==="deflection"?"強襲":p.errorRecovery?"落球":p.wallContactTime!=null?"フェンス直撃":"着地";
    runLog(r,base,"進塁",contact+(r.cpuForced?"・フォース進塁":"を確認"));
    routeTo(r,base,t,{wait});
  }
  function reroute(r,t,src){
    const p=defenseState,retreat=r.retreatBase;
    if(!retreat||r.arrived||r.returning||r.flyReturnRequired||r.tagUp&&r.currentBase!==retreat||
       r.currentBase!==retreat||!openBase(r,retreat))return;
    const bag=getDefenseBasePointByName(retreat),next=getDefenseBasePointByName(r.targetBase);
    const left=distance(r,next),back=distance(r,bag);
    if(back<12||left<back*.84)return;
    const blocked=src.lane===r.targetBase&&src.wait+.16<left/r.speed;
    const held=p.rundown?.moving&&distance(src.at,bag)>back&&distance(src.at,r)<420;
    if(!blocked&&!held)return;
    runLog(r,retreat,"帰塁",held?"持球者が接近":"進塁先への送球が先着",
      {runner:back/r.speed,receive:estimateOut(src,retreat)});
    r.retreatBase=null;r.aborted=true;r.tagUp=false;
    routeTo(r,retreat,t,{turn:true,wait:delay()*.6});
  }
  function running(t){
    const p=defenseState,h=p.battedBall;
    if(!cpu(battingTeam)||isManualBaserunningControl()||p.foulPlay||isAnyPracticeMode()||
       !p.cpuRead&&!p.pickoff||t<(p.nextReadAt||0))return;
    p.nextReadAt=t+delay()*.73;
    const secured=p.unifiedCircleCatchComplete;
    const caught=secured&&p.outcome.caught&&!p.outcome.needsThrow;
    if(count.outs+(caught?1:0)+(p.completedThrowOuts?.length||0)>=3)return;
    const all=[...p.baseRunners].reverse();
    if(p.runner&&!caught)all.push(p.runner);
    if(t<delay()*.7)return;
    const landed=h?.isGrounder||p.impact||p.landingMissVisual||p.errorRecovery||secured||
      (h&&t>=h.ballTime+.12&&ball.trail?.at(-1)?.heightOffset<15);
    if(!landed&&!p.pickoff)return;
    const src=sourceAt(t);
    if(!src)return;
    for(const r of all){
      if(!r||!r.speed||r.isOut||r.flyReturnRequired||(r.manualControlled&&!p.pickoff)||r.manualTargetBase||r.aborted)continue;
      if(p.pickoff&&r.running&&!r.retreatBase){
        if(!p.rundown?.moving||r.targetBase!==r.startBase||r.cutBack)continue;
        const base=bagName(baseIndexByName[r.startBase]+1);
        const bag=getDefenseBasePointByName(r.startBase);
        if(!openBase(r,base)||distance(src.at,bag)>distance(r,bag))continue;
        const read=runnerRace(r,base,src,null,.06);
        if(!read.advance)continue;
        runLog(r,base,"進塁","挟殺から切り返し",read);
        r.cutBack=true;r.retreatBase=r.startBase;
        routeTo(r,base,t,{wait:delay()*.7});
        continue;
      }
      if(r.readingFly){if(!p.flightRead)release(r,t);continue;}
      if(r.retreatBase&&!r.arrived){reroute(r,t,src);if(r.aborted)continue;}
      if(r.scored||r.tagUp||r.returning)continue;
      const i=getBatterRunnerTargetIndex(r.targetBase);
      if(i<1||i>=4)continue;
      const base=bagName(i+1),bag=getDefenseBasePoint(i),dist=distance(r,bag);
      if(!openBase(r,base))continue;
      if(caught){
        if(r.flightManaged)continue;
        if(!r.arrived||r.targetBase!==r.startBase||t<p.outcome.fieldingTime+delay())continue;
        if(!outfielderRoles.includes(p.chosenFielder.role)&&getFenceDistance(src.at)<1120)continue;
        const read=runnerRace(r,base,src,null,i===1?.38:i===2?.08:0);
        const go=read.advance&&getFenceDistance(p.target)>1050;
        runLog(r,base,go?"タッチアップ":"待機",go?"捕球・帰塁確認後にスタート":"返球が間に合う",read);
        if(go){
          r.tagUp=true;r.retreatBase=r.startBase;
          routeTo(r,base,t);
        }
        continue;
      }
      // Decide on the first advance of an unforced grounder separately.
      // Stay on a left-side grounder unless a throw or a misplay opens up.
      const initial=r.startBase===r.targetBase;
      const squeeze=initial&&i===3&&h?.isBunt&&runOrder()==="safetySqueeze";
      const sendToThird=initial&&i===2&&h?.isBunt&&!bases.first&&!bases.third&&!count.outs;
      const side=h?.direction?.x||0;
      const ground=initial&&h?.isGrounder&&getFenceDistance(ball)<1260&&!p.errorRecovery&&!src.lane;
      const rundown=p.rundown?.moving;
      if(p.pickoff&&!rundown)continue;
      if(!initial&&(!r.arrived&&dist>r.speed*1.15||t<1.15))continue;
      if(!initial&&!rundown&&!p.errorRecovery&&!src.lane&&!p.throw?.dropped&&getFenceDistance(src.at)<1100)continue;
      if((squeeze||sendToThird)&&ground&&!secured&&!r.checkLead){
        // Only after the bunt is down, take a secondary lead at ordinary
        // speed. Stay closer to second if the ball rolls towards third.
        const dst=getDefenseBasePointByName(base);
        const seconds=sendToThird?(side<-.12?1.25:1.55):1.62;
        const fraction=Math.min(sendToThird?.44:.49,r.speed*seconds/distance(r,dst));
        const end={x:lerp(r.x,dst.x,fraction),y:lerp(r.y,dst.y,fraction)};
        r.route=[{x:r.x,y:r.y},end];r.routeStartTime=t;
        r.routeDuration=distance(r,end)/r.speed;r.arrivalTime=t+r.routeDuration;
        r.running=true;r.arrived=false;r.checkLead=true;
        runLog(r,base,"様子見",squeeze?"安全スクイズのゴロを確認":"送りバントのゴロを確認");
        continue;
      }
      let leadRead;
      if(r.checkLead){
        const late=secured&&t>p.outcome.fieldingTime+getAutoThrowSetSeconds(src.f)+delay()*2;
        if(!late&&!src.lane&&!p.errorRecovery&&t<3)continue;
        const read=runnerRace(r,base,src,null,src.lane==="first"?-.08:0);
        if(src.lane===base||src.lane===r.startBase||!read.advance){
          runLog(r,r.startBase,"帰塁",squeeze?"安全スクイズ・本塁の余裕不足":"送りバント・三塁への余裕不足",read);
          r.aborted=true;
          routeTo(r,r.startBase,t,{turn:true,wait:delay()*.55});
          continue;
        }
        if(sendToThird)leadRead=read;
      }
      if(!r.arrived&&src.lane===r.targetBase||src.lane===base)continue;
      const through=!initial&&!r.arrived&&dist>1?bag:null;
      // A fast lead runner can break while the defense is carrying the ball.
      const caution=rundown&&initial&&r.run>=8?-.18-.08*levels[battingTeam].tactics:squeeze&&src.lane==="first"?-.08:ground?(i===2?(side<-.08?.68:-.18):squeeze?-.08:.3):
        initial?0:i===2?.14:i===1?.17:.06;
      // The backup can save time by cutting off a long throw. Allow more
      // uncertainty when the batter has not yet rounded second.
      const cutoffRisk=r===p.runner&&i>=2&&!p.errorRecovery
        ? .52+(through?.34:0)+((r.run??5)<6?.18:0):0;
      const read=leadRead??runnerRace(r,base,src,through,caution+cutoffRisk);
      const go=read.advance;
      const reason=go?(squeeze?"安全スクイズ":sendToThird?"送りバント・三塁送球を比較":rundown?"挟殺中の空き塁":ground&&i===2?"打球方向と三塁送球を比較":src.reason)
        :ground&&i===2&&side<-.08?"三遊間のゴロを警戒":"送球に対する余裕不足";
      runLog(r,base,go?"進塁":"停止",reason,read);
      if(!go)continue;
      if(r===p.runner&&(r.cpuExtraFrom||src.lane&&src.lane!==r.targetBase)){
        r.cpuExtraFrom??=r.targetBase;
        r.cpuExtraTo=base;
      }
      r.retreatBase=r.targetBase;
      r.groundOutAdvance=!!ground;
      routeTo(r,base,t,{through});
    }
  }
  function extra(base,runner,receive,margin){
    const team=battingTeam;
    if(!cpu(team))return receive-runner>=margin;
    const decision=AI.stretch(situation(),levels[team],style(team),base,runner,receive,margin,Math.random);
    const previous=trace.at(-1);
    if(!previous||previous.event!=="進塁判断"||previous.base!==base||previous.advance!==decision.advance||
       Math.abs(previous.receive-decision.receive)>.7)log("進塁判断",decision);
    return decision.advance;
  }
  function bullpen(t){
    const s=situation(),d=levels[t];
    const options=selected[t].pitchers.filter(p=>canUsePitcher(t,p.id)).map(arm);
    const record=ensurePitcherGameRecord(t,activePitcher);
    const workload=typeof pitcherWorkloadRecord==="function"?pitcherWorkloadRecord(record):record;
    const decision=AI.bullpen(s,d,style(t),workload,options);
    log("継投",{...decision,stamina:s.stamina});
    return decision.replace&&changePitcher(t,decision.candidates[0].id);
  }
  function manage(){
    if(!live()||busy||gamePhase!=="playing"||isPitching||pendingPitch||ball.active||stealState.active||
        count.balls||count.strikes||count.outs>=3||pauseMenuState.active)return;
    const id=[inning,half,count.outs,battingOrderIndex[battingTeam],scores.away,scores.home].join("/");
    if(id===lastManager)return;
    lastManager=id;
    const s=situation();
    if(!s.late)return;
    busy=true;
    try{
      for(const t of teamIds){
        if(!cpu(t))continue;
        const options=getAvailableBenchEntries(t);
        if(!options.length)continue;
        const runners=baseNames.filter(k=>bases[k]).map(k=>({id:bases[k].id,base:k}));
        const d=levels[t];
        const subs=options.map(e=>{
          const sub={...e.player,fromBench:true};
          const ratings=Object.fromEntries(defensiveBatterRoles.map(role=>[role,getBatterDefenseRating(sub,role)]));
          return {...hitter(sub),ratings};
        });
        const choices=AI.bench(s,d,roster(t),subs,runners,t===battingTeam);
        const threshold=2.35-d.tactics;
        const best=choices[0];
        log("選手起用",{choices:choices.slice(0,5),threshold,team:t});
        if(!best||best.score<threshold)continue;
        const sub=options.find(e=>e.player.id===best.id).player;
        const changed=best.kind==="PH"?substituteCurrentBatter(t,sub):
          best.kind==="PR"?substituteRunner(t,best.base,sub):substituteDefender(t,best.role,sub);
        if(changed){teamStyle[t]=null;log("交代",{...best,team:t})}
      }
    }finally{busy=false}
  }
  reset();
  return {reset,live,cpu,pass,chase,plateAppearance,changeMode,prepare,confirmMatchup,choose,sample,move,finish,position,steal,throwing,extra,bullpen,manage,
    startRunners,onCatch,running,readFlight,tryTags,
    fieldStart(){
      const t=fieldingTeam();
      if(!cpu(t)||defenseState.pickoff||!defenseState.battedBall)return 0;
      return levels[t].startMs/1000;
    },
    relayBuffer(){
      const t=fieldingTeam();
      return cpu(t)?(1-levels[t].tactics)*.29:0;
    },
    runnerDelay(){return levels[battingTeam].runMs/1000;},
    quickThrow(){return Math.random() < levels[fieldingTeam()].quickThrowRate;},
    throwDelay(){return levels[fieldingTeam()].fieldMs/1000;},
    buntWatch,batPlan(){return swing?.a},
    startDelivery,lastPitch(){return completedPitch},
    get bunting(){return !!swing?.showing},get buntAim(){return swing?.a.buntAim},
    jump(){return AI.jump(levels[battingTeam],Math.random)},
    order(){return call},
    relayLog(data){log("連携戦術",data)},
    exchange(delay){lateExchange[fieldingTeam()]=delay>.52},
    noteSteal(){lastSteal[battingTeam]=seenPitches[battingTeam]},
    configure(opts){config={...opts}},debug(on){debug=!!on},
    inspect(){return {trace:trace.slice(),history,levels,alignment,swing}}};
})();
