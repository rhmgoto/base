"use strict";

// Engine adapter. The batter only receives public state at setup, then samples
// of the visible ball. In particular the pitcher's plan stays on this side.
cpuAI = (() => {
  const AI=BaseballStrategy;
  let config={}, history, trace, levels, pending, swing, alignment, lastManager, lastSteal, teamStyle;
  let debug=false, busy=false;
  const key="simplest.cpu.level.v1";
  const selector=document.getElementById("cpuLevel");
  function level(n){return Number.isInteger(+n)&&+n>0&&+n<=AI.levels.length?+n:2}
  if(selector){
    try{selector.value=String(level(localStorage.getItem(key)))}catch{selector.value="2"}
    selector.addEventListener("change",()=>{
      try{localStorage.setItem(key,String(level(selector.value)))}catch{}
    });
  }
  const live=()=>gameMode==="watch"||gameMode==="single";
  const cpu=t=>live()&&(gameMode==="watch"||t!==playerTeam);
  const log=(event,data)=>{
    if(!debug)return;
    trace.push({event,inning,half,team:battingTeam,count:[count.balls,count.strikes,count.outs],...data});
    if(trace.length>80)trace.shift();
  };
  function reset(){
    const base=level(selector?.value);
    levels=Object.fromEntries(teamIds.map(t=>[t,AI.levels[level(config[t]??base)-1]]));
    history={away:[],home:[]};trace=[];lastManager="";lastSteal={};teamStyle={};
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
      pitcher:activePitcher.id,batter:activeBatter.id,stamina:getPitcherStaminaPercent(activePitcher)};
  }
  const read=(s,bat)=>AI.scout(history[battingTeam],s,bat,config.learning!==false);
  function choose(){
    const s=situation(),team=fieldingTeam(),d=levels[team],scout=read(s,false);
    const plan=AI.pitch(s,d,scout,style(team),Math.random);
    const {type,direction}=plan;
    const course={direction,offset:direction*48,intent:plan.goal};
    log("配球",{plan,scout,level:d.name,style:style(team)});
    return applySharedComputerPitchAim({type,course,bendSegments:plan.bend,speedChangeSegments:plan.speed,
      pitcherX:clamp(field.centerX+pitcher.moveStep*plan.step,pitcher.minX,pitcher.maxX),humanControls:true});
  }

  // Called before the engine reads the pitch buttons, computes its target or
  // charges stamina. There is no pitch type, target or velocity argument.
  function prepare(){
    if(!live())return;
    const s=situation(),team=battingTeam,fielders=fieldingTeam();
    pending=s;swing=null;alignment=null;
    if(cpu(fielders)){
      alignment={team:fielders,...AI.shift(s,levels[fielders],read(s,false))};
      log("守備位置",alignment);
    }
    if(!cpu(team))return;
    const scout=read(s,true);
    const a=AI.approach(s,levels[team],scout,style(team),Math.random);
    swing={a,s,d:levels[team],samples:[],action:"wait",decision:null,start:null};
    log("打席方針",{a,scout,level:levels[team].name,style:style(team)});
  }
  function confirmMatchup(){
    if(live()&&(!pending||pending.batter!==activeBatter.id||pending.pitcher!==activePitcher.id))prepare();
  }
  function sample(){
    if(!swing||swing.action!=="wait")return;
    const sw=swing,now=gameNow();
    sw.start??=now;
    const samples=sw.samples;
    samples.push({ms:now-sw.start,x:ball.x,y:ball.y});
    if(samples.length>4)samples.shift();
    const z=AI.observe(sw.a,sw.s,sw.d,samples,{x:field.plateX,y:field.plateY,half:field.strikeZoneWidth/2+12});
    if(!z)return;
    sw.decision=z;
    if(z.action==="wait")return;
    sw.action=z.action;
    log("打撃判断",{...z,roll:sw.a.roll,samples:samples.slice()});
    if(z.action==="bunt")startBuntStance(now);
    else if(z.action!=="take")startSwing(now,z.action);
  }
  function move(delta){
    if(!swing||swing.action!=="wait"||!swing.decision)return;
    const box=getBatterMoveBox();
    const aim=clamp(swing.decision.aim,-38,38);
    const max=batterMoveTuning.keyboardMoveSpeed*delta/(1000/60);
    batter.x=clamp(batter.x+clamp(getInitialBatterX(box)+aim-batter.x,-max,max),box.left,box.right);
    batter.y=clamp(batter.y,box.top,box.bottom);
  }
  function finish(kind,diff,dir){
    const s=pending;
    if(!s||!live())return;
    pending=null;
    const contact=kind==="hit"||kind==="out"||kind==="foul";
    const swung=!!swingState.didSwingThisPitch||contact;
    const x=ball.x-field.plateX;
    const rec={type:currentPitchType,batter:s.batter,pitcher:s.pitcher,balls:s.balls,strikes:s.strikes,
      side:Math.abs(x)<18?0:Math.sign(x)*s.outside,
      zone:ball.touchedPlate||isBallInStrikeZone()||(!swung&&kind==="strike"),
      swing:swung,miss:swung&&!contact,solid:contact&&kind!=="foul"&&battingFeedback.sweet>.62,
      dir:contact&&dir?Math.sign(dir.x):0,kind,bunt:swung&&swingState.type==="bunt",
      timing:!swung?0:contact?diff:swingState.startTime+145-ball.plateTime};
    const logbook=history[battingTeam];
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
    if(!live()){swing=pending=alignment=null;return}
    if(isPitching&&!isPlayerBatting()&&!swing&&!swingState.didSwingThisPitch)prepare();
  }
  function position(point,t){
    if(!alignment||!cpu(t)||alignment.team!==t)return point;
    const {lateral,depth,forward}=alignment;
    const out=outfielderRoles.includes(point.role);
    return {...point,x:point.x+lateral*(out?1:.55),y:point.y+(out?-depth:forward)};
  }
  function steal(runner,target,baseChance){
    const t=battingTeam;
    if(!cpu(t)||!baseChance)return baseChance;
    const plan=AI.steal(situation(),levels[t],style(t),runner.run,getTeamCatcherArm(fieldingTeam()),
      target,history[t].length-(lastSteal[t]??-50)<4,baseChance);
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
  function chase(t,options){
    if(!options.length||!cpu(fieldingTeam())||!defenseState.chosenFielder||!defenseState.target)return null;
    const previous=defenseState.throw;
    if(previous&&previous.startTime<=t&&t<previous.endTime)return null;
    const relay=previous?.endTime<=t;
    const from=relay?previous.to:defenseState.target;
    const f=relay?{arm:5,fielding:5}:defenseState.chosenFielder;
    const candidates=options.map(r=>{
      const targetBase=r.flyReturnRequired?r.startBase:r.targetBase;
      const b=getDefenseBasePointByName(targetBase);
      const eta=getThrowProfile(f,Math.hypot(b.x-from.x,b.y-from.y),{from,targetBase}).throwTime;
      const run=Math.hypot(b.x-r.x,b.y-r.y)/Math.max(1,r.speed);
      return {targetBase,margin:run-eta,runnerArrival:t+run,throwArrival:t+eta};
    });
    const aim=throwing(candidates);
    return options.find(r=>(r.flyReturnRequired?r.startBase:r.targetBase)===aim);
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
    const decision=AI.bullpen(s,d,style(t),record,options);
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
  return {reset,live,cpu,chase,plateAppearance,changeMode,prepare,confirmMatchup,choose,sample,move,finish,position,steal,throwing,extra,bullpen,manage,
    get bunting(){return swing?.action==="bunt"},get buntAim(){return {x:(swing?.a.buntSide||1)*.72,y:-.46,magnitude:.855}},
    jump(){return AI.jump(levels[battingTeam],Math.random)},
    noteSteal(){lastSteal[battingTeam]=history[battingTeam].length},
    configure(opts){config={...opts}},debug(on){debug=!!on},
    inspect(){return {trace:trace.slice(),history,levels,alignment,swing}}};
})();
