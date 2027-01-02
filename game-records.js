"use strict";
// This observer receives only committed engine decisions. It does not replay an
// at-bat or use the simulation's random source. A plate appearance can span a
// steal or a pitching change, or disappear entirely on a runner's third out.
const GameRecords = (() => {
  const other = team => team === "home" ? "away" : "home";
  const key = (team,id) => team + ":" + id;
  const each = fn => Object.fromEntries(teamIds.map(t => [t, fn(t)]));
  const zero = str => Object.fromEntries(str.split(" ").map(name => [name,0]));
  const roles = {P:"投", CA:"捕", "2B":"二", SS:"遊", L:"左", C:"中", R:"右", DH:"指"};
  const bags = {first:"一塁",second:"二塁",third:"三塁",home:"本塁"};
  const names = {single:"単打", double:"二塁打", triple:"三塁打", homer:"本塁打", out:"アウト",
    strikeout:"三振",walk:"四球",hbp:"死球",error:"失策出塁",fielderChoice:"野選",
    sacrificeBunt:"犠打", sacrificeFly:"犠飛",steal:"盗塁成功",caught:"盗塁死",
    pickoff:"牽制アウト",advance:"進塁",return:"帰塁"};
  const values = {single:1,double:2,triple:3,homer:4};
  const atBat = type => !["walk","hbp","sacrificeFly","sacrificeBunt"].includes(type);
  const basics = ["power","meet","bats","run","arm","infieldDefense","outfieldDefense",
    "throws","fastKmh","rightBreak","leftBreak","slowChange","fastChange","control","stuff","fielding","stamina"];
  const registered = new Map();
  let serial=0, game, plateStart, flight, pending, lastEvent;
  let scored, receivers, thrownOut, misplay;
  const active = () => game && !game.final && !isAnyPracticeMode() && gamePhase!=="menu";
  function state() {
    if (!active()) return null;
    const s = captureMvpGameState();
    return {...s, bases:Object.fromEntries(baseNames.map(k=>[k,bases[k]?.id??null])),
      wp:each(t=>calculateWinProbability(s,t))};
  }
  function resetPlay() {
    scored=[]; receivers=[]; thrownOut=[]; misplay=null;
  }
  function clear() {
    registered.clear();
    game=plateStart=flight=pending=lastEvent=null;
    resetPlay();
    PpRecords.reset();
  }
  function register(team,p,role,entry,order=null) {
    if(!p?.id)return;
    const k=key(team,p.id);
    let row=registered.get(k);
    if(!row){
      row={team,id:p.id,name:p.name,role,order,entrySequence:registered.size,entry,
        cost:p.cost??null,abilities:{},roles:[],
        field:zero("putouts assists errors doublePlays great dives jumps homeAssists caughtStealing"),
        run:zero("runs steals caught extra tagUps outs firstToThird secondToHome")};
      registered.set(k,row);
    }
    // The two-way lineup exemption charges the larger of the two role costs.
    if(Number.isFinite(p.cost)) row.cost=Math.max(row.cost??0,p.cost);
    if(!row.roles.includes(role))row.roles.push(role);
    if(order!=null){row.order=order;row.role=role;}
    for(const a of basics) if(p[a]!=null)row.abilities[a]=p[a];
    return row;
  }
  function start() {
    clear();
    if(isAnyPracticeMode()||gamePhase==="menu")return;
    const levels=cpuAI?.inspect?.()?.levels;
    const difficulty=gameMode==="versus"?null:
      Array.from(new Set(teamIds.filter(t=>gameMode==="watch"||playerTeam!==t)
        .map(t=>levels?.[t]?.name).filter(Boolean))).join(" / ")||null;
    const date=new Date().toISOString();
    game={id:globalThis.crypto?.randomUUID?.()??date+"-"+(++serial),date,
      stadium:getCurrentStadium().name,stadiumId:currentStadiumId,mode:gameMode,difficulty,
      playerTeam,firstBatTeam,maxInnings,teams:each(teamLabel),
      winner:null,final:false,endReason:null,mvp:null,plays:[],pitches:[],unassignedPutouts:each(()=>0)};
    for(const team of teamIds){
      selected[team].batters.forEach((b,i)=>register(team,b.player,b.role,"先発",i+1));
      register(team,getTeamActivePitcher(team),"P","先発");
    }
    game.start=state();
  }
  const lookup = (team,id) => registered.get(key(team,id));
  const ballsAndStrikes = () => ({balls:count.balls,strikes:count.strikes});
  function ensurePlate(){
    if(!plateStart)plateStart={start:state(),pitchIds:[]};
    return plateStart;
  }
  function prepare(intentional=false){
    if(!active())return;
    const pa=ensurePlate();
    pa.before=state(); pa.count=ballsAndStrikes(); pa.intentional=intentional;
    resetPlay();
    const [left,right,,,tip]=getHomePlatePoints();
    flight=intentional?null:{nearest:null,contact:null,cx:(left.x+right.x)/2,cy:(left.y+tip.y)/2};
  }
  function ballInPlay(){
    if(!active())return;
    const pa=ensurePlate();
    pa.before??=state(); pa.count??=ballsAndStrikes();
  }
  // This game judges a pentagon from above. The y-axis is depth, not height.
  // Keep the measured point nearest its centre up to the actual hit/decision.
  function sample(x,y){
    if(!flight||!Number.isFinite(x+y))return;
    const d=(x-flight.cx)**2+(y-flight.cy)**2;
    if(!flight.nearest||d<flight.nearest.d)flight.nearest={x,y,d};
  }
  function contact(c,hit){
    if(!flight)return;
    sample(hit.x,hit.y);
    flight.contact={timing:c.timeDiff??null,sweet:c.sweetSpotScore??null};
  }
  function pitch(kind,label){
    if(!active()||!flight)return;
    if(!flight.contact)sample(ball.x,ball.y);
    const pa=ensurePlate(), q=flight.nearest;
    const [a,b,,,c]=getHomePlatePoints();
    const miss=kind==="strike"&&label==="空振り";
    const p={id:game.pitches.length+1,inning,half,playId:null,team:fieldingTeam(),
      pitcherId:activePitcher.id,batterId:activeBatter.id,hand:activeBatterSide,
      type:pitchTypes[currentPitchType]?.label??currentPitchType,speed:currentPitchSpeedKmh,
      x:q?(q.x-a.x)/(b.x-a.x):null,y:q?(q.y-a.y)/(c.y-a.y):null,
      strike:kind!=="ball"&&kind!=="hbp",swing:miss||!!flight.contact,miss,
      foul:kind==="foul",hit:false,homer:false,atBat:false,first:!pa.pitchIds.length,
      result:kind==="strike"?(miss?"空振り":"見逃し"):kind==="ball"?"ボール":
        kind==="hbp"?"死球":kind==="foul"?"ファウル":"インプレー"};
    // Method describes the batter's intention, action describes what happened.
    // These are committed only after the ball is judged.
    const aim=cpuAI?.batPlan?.(),control=cpuAI?.cpu(battingTeam);
    const movement=p.swing?getCurrentSwingType():"take";
    const manual={strong:"full",weak:"half",grounder:"ground",bunt:"bunt",take:"take"};
    p.tactic={method:control&&aim?.method?aim.method:manual[movement],action:movement,
      order:control?cpuAI?.order?.()?.kind??"normal":"normal",launched:stealState.active,
      secondRunner:!!stealState.partner,balls:count.balls,strikes:count.strikes};
    game.pitches.push(p);
    pa.pitchIds.push(p.id);
    if (flight.contact) matchView?.trackContact?.(p);
    pa.contact=flight.contact;
    flight=null;
  }
  function pitchPlan(plan){
    if(!plan||!active()||!plateStart?.pitchIds.length)return;
    const q=game.pitches.at(-1);
    if(q&&q.id===plateStart.pitchIds.at(-1)&&q.batterId===activeBatter.id&&!q.plan)
      q.plan={purpose:plan.purpose,policy:plan.policy,course:plan.course,pace:plan.pace,controlError:plan.controlError,
        missType:plan.missType,breakX:plan.predicted?.breakX};
  }
  function foul(){
    // The flight or roll can cross the foul line after contact. Amend the
    // already judged pitch only if the defense did not catch it for an out.
    if(!active()||!plateStart?.pitchIds.length)return;
    const q=game.pitches[plateStart.pitchIds.at(-1)-1];
    q.foul=true;
    q.result="ファウル";
  }
  function scoring(runners,ids,earned){
    if(!active())return;
    scored=runners.map((r,i)=>({id:r.id,pitcherId:ids[i],earned:earned[i]}));
  }
  function note(play,team,id,text){
    if(id)play.involved.push({id,team,text});
  }
  function make(kind,result,before,after=state()){
    const team=before.battingTeam;
    const e=matchEvents?.last;
    const ev=e&&e!==lastEvent&&e.team===team&&e.type===result?e:null;
    if(ev)lastEvent=ev;
    const runs=after.scores[team]-before.scores[team];
    const play={id:game.plays.length+1,kind,result,team,inning:before.inning,half:before.half,
      batterId:activeBatter.id,pitcherId:activePitcher.id,order:lookup(team,activeBatter.id)?.order??null,
      before,after,runs,rbi:0,count:ballsAndStrikes(),pitchIds:[],involved:[],tags:[],
      title:ev?.title||names[result]||"",code:names[result]||"",contact:null,text:""};
    if(ev)play.highlightId=ev.id;
    const credit=ev && ("credit" in ev?ev.credit:ev.great);
    if(credit)play.great=credit;
    if(ev?.distance)play.distance=ev.distance;
    if(ev?.close)play.close={...ev.close};
    return play;
  }
  function publish(play){
    const {before:b,after:a,team,tags}=play,foe=other(team);
    const was=b.scores[team]-b.scores[foe],now=a.scores[team]-a.scores[foe];
    if(play.runs){
      if(!b.scores.away&&!b.scores.home)tags.push("先制");
      else if(was<0&&now>0)tags.push("逆転");
      else if(!was&&now>0)tags.push("勝ち越し");
      else if(!now)tags.push("同点");
      if(was<=0&&now>0&&a.inning>=maxInnings&&a.half==="bottom")tags.push("サヨナラ");
    }
    if(play.result==="homer")tags.push(play.runs===4?"満塁本塁打":"本塁打");
    if(!play.runs&&a.outs>=3&&Object.values(b.bases).every(Boolean))tags.push("満塁脱出");
    play.tags=Array.from(new Set(tags));
    play.pp=PpRecords.capture(play);
    game.plays.push(play);
    resetPlay();
    matchReport?.notify?.(play);
  }
  function substitution(team,previous,next,role,reason){
    if(!active())return;
    const pitching=reason==="pitcher";
    const title={pitcher:"投手交代",pinchHit:"代打",pinchRun:"代走",defense:"守備交代"}[reason]||"選手交代";
    const mark={pitcher:"救援",pinchHit:"打",pinchRun:"走",defense:"守"}[reason]||"交";
    const order=pitching?null:selected[team].batters.findIndex(b=>b.role===role)+1;
    register(team,next,role,mark,order);
    const b=state();
    if(reason==="pinchRun")for(const base of baseNames)if(b.bases[base]===next.id)b.bases[base]=previous.id;
    const play=make("change","change",b);
    play.title=play.code=title;
    play.order=order;
    play.changeTeam=team;play.previousId=previous.id;play.nextId=next.id;
    play.text=title+"　"+previous.name+" → "+next.name;
    note(play,team,previous.id,"交代");note(play,team,next.id,title);
    publish(play);
    if(plateStart)plateStart.before=state();
  }
  // A receiver drawn only as an anonymous first/third baseman is not a roster
  // player. Preserve the team out but never charge it to a guessed individual.
  function defender(role){
    return role==="P"?activePitcher?.id:selected[fieldingTeam()].batters.find(b=>b.role===role)?.player.id;
  }
  function receiver(base){
    return defender(defenseState.coverage?.cover?.[base]??({home:"CA",second:"2B"})[base]);
  }
  function receive(toss,runner){
    if(!active()||toss.visualOnly||toss.dropped)return;
    const last=receivers.at(-1);
    const fromBase=last&&toss.from&&last.to&&Math.hypot(toss.from.x-last.to.x,toss.from.y-last.to.y)<2;
    const source=fromBase?last.receiver:defenseState.chosenFielder?.id;
    receivers.push({to:toss.to,base:toss.targetBase,runner,source,
      relay:defender(toss.relay?.role),receiver:receiver(toss.targetBase)});
  }
  function fielding(play,throwOuts=[]){
    const def=other(play.team),d=defenseState,members=new Set();
    const field=(id,stat,desc)=>{
      const p=lookup(def,id);
      if(!p){
        if(stat==="putouts")game.unassignedPutouts[def]++;
        return;
      }
      p.field[stat]++;
      if(stat==="putouts"||stat==="assists")members.add(id);
      if(desc)note(play,def,id,desc);
    };
    const outCount=play.after.outs-play.before.outs;
    const isBall=play.kind==="pa"&&!["walk","strikeout","hbp"].includes(play.result);
    if(play.result==="strikeout")field(defender("CA"),"putouts","三振捕球");
    if(isBall && ["glove","body"].includes(d.hardImpact?.kind) && ["single","double","triple"].includes(play.result))
      play.tags.push("強襲安打");
    if(isBall&&(d.outcome?.fieldingError||d.throw?.dropped||play.result==="error"||misplay)){
      field(misplay?.id??d.chosenFielder?.id,"errors","失策");
      play.tags.push("失策");
    }
    if(isBall&&outCount>throwOuts.length){
      const id=d.chosenFielder?.id;
      const style=d.catchVisual&&fieldScene?.catchType?.(d.catchVisual,d.battedBall);
      const dive=style==="diveCatch"||play.great==="ダイビングキャッチ";
      const jump=style==="jumpCatch"||play.great==="ジャンピングキャッチ";
      const great=dive||jump||play.great==="ファインプレー";
      // The player's history describes what was shown. The counters below
      // retain the same statistical definition as earlier saves.
      const visual=fieldScene?.presentation?.(d);
      const description=visual?.action==="jumpCatch"?"ジャンピングキャッチ":
        visual?.action==="diveCatch"?"ダイビングキャッチ":visual?.level>=2?"ファインプレー":"捕球アウト";
      field(id,"putouts",description);
      if(great){field(id,"great");play.tags.push("好守備");}
      if(dive)field(id,"dives");
      if(jump)field(id,"jumps");
    }
    for(const t of throwOuts){
      const base=t.targetBase,bag=bags[base]||"";
      const toss=receivers.find(r=>r.runner===t.runner&&r.base===base);
      const dst=toss?toss.receiver:receiver(base);
      const src=toss?toss.source:d.chosenFielder?.id;
      field(dst,"putouts",bag+(t.outType==="force"?"封殺":"タッチアウト"));
      const assists=new Set([src,toss?.relay]);
      for(const id of assists)if(id&&id!==dst){
        field(id,"assists",bag+"送球アウト");
        if(base==="home")field(id,"homeAssists");
      }
      if(base==="home")play.tags.push("本塁アウト");
      if(src&&src!==dst&&["好返球！","ロングスロー！"].includes(play.great)){
        field(src,"great",play.great);
        play.tags.push("好守備");
      }
      if(t.startBase!=="batter"||base!=="first"){
        const runner=lookup(play.team,t.runner?.id||(t.startBase==="batter"?play.batterId:play.before.bases[t.startBase]));
        if(t.outType==="force"){
          if(runner)note(play,play.team,runner.id,bag+"フォースアウト");
        }else if(runner){
          runner.run.outs++;
          note(play,play.team,runner.id,bag+"走塁死");
          play.tags.push("走塁死");
          if(t.startBase==="batter")play.text+="　"+bag+"走塁死";
        }
      }
    }
    if(outCount>=2){
      play.tags.push("併殺");
      for(const id of members)field(id,"doublePlays","併殺参加");
    }
  }
  function running(play){
    play.scorers=scored;
    for(const scorer of scored)note(play,play.team,scorer.id,"生還");
    const normal=values[play.result];
    const r=play.kind==="pa"&&play.contact&&defenseState.runner;
    if(r && normal){
      const id=play.batterId,p=lookup(play.team,id);
      const dest=scored.some(a=>a.id===id)?"home":baseNames.find(b=>play.after.bases[b]===id);
      if(p&&dest&&getBatterRunnerTargetIndex(dest)>normal){
        const cause=defenseState.outcome?.fieldingError||defenseState.throw?.dropped||misplay?"失策":"送球間";
        const detail=cause+"の追加進塁　"+bags[baseNames[normal-1]]+"→"+bags[dest];
        p.run.extra++;
        play.text+="　"+detail;
        note(play,play.team,id,detail);
      }
    }
    for(const base of baseNames){
      const id=play.before.bases[base],p=lookup(play.team,id);
      if(!p)continue;
      const dest=baseNames.find(b=>play.after.bases[b]===id);
      const end=scored.some(r=>r.id===id)?4:baseIndexByName[dest];
      const from=baseIndexByName[base];
      if(!(end>from))continue;
      const lead=play.kind==="pa"&&play.contact&&defenseState.baseRunners?.find(r=>r.id===id);
      const label=bags[base]+"→"+bags[end===4?"home":dest];
      if(end===3&&from===1)p.run.firstToThird++;
      if(end===4&&from===2)p.run.secondToHome++;
      if(lead?.tagUp){
        p.run.tagUps++;
        play.tags.push("タッチアップ");
        note(play,play.team,id,"タッチアップ　"+label);
      }else if(normal&&end-from>normal){
        p.run.extra++;
        note(play,play.team,id,"追加進塁　"+label);
      }else note(play,play.team,id,label);
    }
  }
  function steal(before,runner,out,attempt=stealState,order=null){
    if(!active())return;
    const {targetBase:target,returning}=attempt;
    const result=returning?(out?"pickoff":"return"):out?"caught":"steal";
    const play=make("steal",result,before),p=lookup(play.team,runner.id);
    const def=other(play.team),catcher=lookup(def,defender("CA"));
    const dst=lookup(def,defender(({home:"CA",first:"1B",second:"2B",third:"3B"})[target]));
    play.runnerId=runner.id;
    if(order)play.orderType=order;
    if(order==="double")play.tags.push("重盗");
    if(order==="delayed")play.tags.push("ディレードスチール");
    play.order=p?.order??null;
    play.text=runner.name+"　"+bags[target]+play.code;
    note(play,play.team,runner.id,play.code);
    play.scorers=scored;
    if(!returning&&p)p.run[out?"caught":"steals"]++;
    if(out){
      if(returning&&p)p.run.outs++;
      if(dst){
        dst.field.putouts++;
        note(play,def,dst.id,bags[target]+"タッチアウト");
      }else game.unassignedPutouts[def]++;
      if(catcher){
        if(catcher!==dst)catcher.field.assists++;
        if(!returning)catcher.field.caughtStealing++;
        note(play,def,catcher.id,returning?"牽制":"盗塁阻止");
      }
      if(target==="home"){
        play.tags.push("本塁アウト");
        const relay=stealState.throw?.relayHome&&lookup(def,defender(stealState.throw.role));
        if(relay&&relay!==dst){
          relay.field.assists++;
          note(play,def,relay.id,"本塁返球");
        }
      }
    }
    publish(play);
    if(plateStart)plateStart.before=play.after;
  }
  function pickoff(before,results,outs){
    if(!active())return;
    const play=make("steal",outs?"pickoff":"advance",before);
    const action=results.filter(r=>r.out||r.targetBase!==r.startBase);
    if(!action.length){resetPlay();return;}
    play.runnerId=action[0].runnerInfo.id;
    play.order=lookup(play.team,play.runnerId)?.order??null;
    play.text=action.map(r=>r.runnerInfo.name+" "+(r.out?"牽制アウト":bags[r.targetBase]+"進塁")).join("、");
    running(play);
    fielding(play,(defenseState.completedThrowOuts||[]).slice(0,outs));
    publish(play);
    if(plateStart)plateStart.before=play.after;
  }
  function plate(result,options){
    if(!active())return;
    pending={result,options};
  }
  function notation(play,q){
    const d=defenseState,h=d.battedBall;
    const role=(play.result==="error"?misplay:null)?.role??d.chosenFielder?.role;
    const glove=roles[role]||"",type=play.result;
    if(type==="strikeout")return !q?"三振":q.foul?"バ三振":q.miss?"空三振":"見三振";
    if(type==="walk")return play.intentional?"敬遠":"四球";
    if(type==="hbp")return "死球";
    const bearing=h?.direction&&Math.atan2(h.direction.x,-h.direction.y)*180/Math.PI;
    const direction=Number.isFinite(bearing)?(bearing < -18?"左":bearing>18?"右":"中"):"";
    if(h){
      play.contact={direct:!!h.wallHit,spray:Math.atan2(h.direction?.x/(metricPark()?Bayside.slope:Math.tan(55*Math.PI/180)),-h.direction?.y)*180/Math.PI,direction:direction||null,trajectory:h.isGrounder?"ゴロ":h.isLiner?"ライナー":"飛球",
        speed:h.exitSpeedKmh??null,angle:h.launchAngleDegrees??null,distance:h.flightDistanceMeters??null,
        timing:plateStart.contact?.timing??null,sweet:plateStart.contact?.sweet??null};
    }
    if(values[type]){
      const infield=type==="single"&&h?.isGrounder&&["SS","2B","P","CA"].includes(role)
        &&(d.catchVisual||d.outcome?.needsThrow);
      const side=infield?glove:direction;
      return side?side+["","安","二","三","本"][values[type]]:names[type];
    }
    if(play.doublePlay)return glove+"併打";
    if(type==="fielderChoice")return "野選";
    if(type==="error")return glove?glove+"失":"失策";
    if(type==="sacrificeFly")return glove+"犠飛";
    if(type==="sacrificeBunt")return glove?glove+"犠":"犠打";
    if(!h)return "アウト";
    if(d.surfaceContact || d.catchVisual?.caughtInAir===false)return glove?glove+"ゴ":"ゴロアウト";
    return glove?glove+(h.isGrounder?"ゴ":h.isLiner?"直":"飛"):play.contact.trajectory+"アウト";
  }
  // Some branches record the batter before the pitcher (walk, strikeout)
  // and others do the reverse. Commit only once both ledgers are up to date.
  function flush(){
    if(!pending||!active())return;
    const {result,options}=pending;pending=null;
    const pa=ensurePlate(),q=game.pitches[pa.pitchIds.at(-1)-1];
    const play=make("pa",result,pa.before??pa.start);
    play.start=pa.start;
    play.intentional=!!pa.intentional;
    play.count=pa.count??ballsAndStrikes();
    play.doublePlay=!!options.doublePlay;
    play.pitchIds=pa.pitchIds;
    play.rbi=Math.max(0,options.rbi??options.runs??0);
    play.hand=activeBatterSide;
    play.code=notation(play,q);
    if(result==="homer" && inPalace() && defenseState.clearedFence && defenseState.bayLanding?.title){
      play.palace=defenseState.bayLanding.kind;
      play.tags.push(defenseState.bayLanding.title+" "+play.contact.distance+"m");
    }
    if(result==="homer" && defenseState.battedBall?.splash && defenseState.clearedFence && inBayside()){
      play.splash=true;
      play.tags.push("SPLASH HIT！ "+play.contact.distance+"m");
    }
    play.text=activeBatter.name+"　"+play.code;
    if(play.runs)play.text+="　＋"+play.runs+"点";
    if(play.intentional)play.title="申告敬遠";
    for(const id of pa.pitchIds)game.pitches[id-1].playId=play.id;
    if(q&&!play.intentional){
      q.hit=!!values[result];q.homer=result==="homer";q.atBat=atBat(result);
      q.result=play.code;
      if(q.tactic){
        const t=q.tactic;
        if(t.order==="squeeze"||t.order==="safetySqueeze")play.tags.push(t.order==="squeeze"?"スクイズ":"セーフティースクイズ");
        if(t.launched&&t.order==="hitRun")play.tags.push("エンドラン");
        if(t.method==="buster"&&q.swing)play.tags.push("バスター");
        if(t.action==="bunt"){
          play.bunt=true;
          if(q.hit)play.tags.push("バント安打");
          else if(t.method==="sacrifice"&&result!=="sacrificeBunt")play.tags.push("犠打失敗");
        }
      }
      if(result!=="strikeout")q.foul=false;
    }
    running(play);
    if(result==="out"&&play.contact?.trajectory==="ゴロ"&&!play.doublePlay&&
       baseNames.some((base,i)=>play.before.bases[base]&&(play.scorers?.some(r=>r.id===play.before.bases[base])||
         baseNames.slice(i+1).some(k=>play.after.bases[k]===play.before.bases[base]))))play.tags.push("進塁打");
    fielding(play,thrownOut);
    plateStart=null;
    publish(play);
    if (!play.intentional) matchView?.settled?.(q, play, names[result]);
  }
  function changeSide(){
    flush();
    plateStart=flight=null;
    resetPlay();
  }
  function player(row,pp,appearances,records){
    const {team,id}=row,foe=other(team);
    const b={...zero("plateAppearances atBats runs hits rbi doubles triples homeRuns strikeouts walks hbp sacrificeBunts sacrificeFlies groundedIntoDoublePlays rispAtBats rispHits"),
      ...batterGameRecords[team]?.[id]};
    b.splashHits=appearances.filter(a=>a.splash && a.team===team && a.batterId===id).length;
    b.singles=b.hits-b.doubles-b.triples-b.homeRuns;
    b.totalBases=b.hits+b.doubles+2*b.triples+3*b.homeRuns;
    const original=records[team]?.[id];
    const pitcher=selected[team].pitchers.find(p=>p.id===id);
    const p=original||row.roles.includes("P")?{
      ...zero("battersFaced atBats doubles triples homeRuns hbp rispAtBats rispHits pitchCount hitsAllowed walksAllowed strikeouts runsAllowed earnedRunsAllowed outs"),
      started:true,...original,stamina:pitcher?.currentStamina??null,
      maxStamina:pitcher?getPitcherMaxStamina(pitcher):null}:null;
    b.intentionalWalks=0;
    if(p)p.intentionalAllowed=0;
    for(const a of appearances){
      if(a.intentional&&a.result==="walk"){
        if(a.team===team&&a.batterId===id)b.intentionalWalks++;
        if(p&&a.team===foe&&a.pitcherId===id)p.intentionalAllowed++;
      }
      const hit=!!values[a.result],ab=atBat(a.result),risp=!!(a.before.bases.second||a.before.bases.third);
      if(a.team===team&&a.batterId===id&&ab&&risp){
        b.rispAtBats++; if(hit)b.rispHits++;
      }
      if(p&&a.team===foe&&a.pitcherId===id){
        p.battersFaced++;
        if(ab)p.atBats++;
        if(ab&&risp){p.rispAtBats++;if(hit)p.rispHits++;}
        if(a.result==="double")p.doubles++;
        if(a.result==="triple")p.triples++;
        if(a.result==="homer")p.homeRuns++;
        if(a.result==="hbp")p.hbp++;
      }
    }
    if(p){
      // In the old scoring system a HBP shares the pitcher's walks bucket.
      // The box score separates the two, leaving the PP source unchanged.
      p.walksAllowed-=p.hbp;
      if(!game.final)p.win=p.loss=p.save=p.hold=false;
      // Windup charges the engine before the pitcher can still cancel into
      // an intentional walk. Only judged pitches enter the box score.
      p.pitchCount=game.pitches.filter(a=>a.team===team&&a.pitcherId===id).length;
    }
    return {...row,bat:b,pitch:p,run:{...row.run,runs:b.runs},pp};
  }
  function snapshot(){
    if(!game)return null;
    const points=new Map(PpRecords.rows(game.final).map(p=>[key(p.team,p.id),p]));
    const appearances=game.plays.filter(p=>p.kind==="pa");
    const records=game.final ? pitcherGameRecords : decidePitchers(each(t=>Object.fromEntries(
      Object.entries(pitcherGameRecords[t]).map(([id,r])=>[id,{...r}]))),false);
    const players=Array.from(registered,([k,row])=>player(row,points.get(k),appearances,records));
    // A caught stealing can call changeSide() before the engine checks that
    // the bottom half is unnecessary. Preserve the final play's actual half.
    const last=game.final&&game.plays.at(-1);
    const data={...game,splashHits:players.reduce((sum,p)=>sum+p.bat.splashHits,0),pitcherDecisionEvents,inning,half:last?.half??half,battingTeam:last?.team??battingTeam,players,scores:{...scores},
      inningScores:each(t=>Array.from({length:inning},(_,i)=>inningScores[t]?.[i]??0)),
      automaticTiebreakRunnerUsed:{...automaticTiebreakRunnerUsed}};
    // Keep saved snapshots independent of screen revisits, substitutions and
    // mutable game arrays. No simulation tick or PP history entry is produced.
    const copy=typeof structuredClone==="function"?structuredClone(data):JSON.parse(JSON.stringify(data));
    // Reference the original highlights without copying events into the timeline twice.
    for(const p of copy.plays){
      if(p.highlightId==null)continue;
      const index=matchEvents?.book?.findIndex(e=>e.id===p.highlightId&&e.type===p.result);
      if(index>=0)p.featured=index+1;
    }
    return copy;
  }
  function finish(reason){
    if(!active())return;
    flush();
    const winner=scores.away===scores.home?null:scores.away>scores.home?"away":"home";
    if(winner){
      const decide=game.plays.slice().reverse().find(p=>p.team===winner&&p.runs&&
        p.before.scores[winner]<=p.before.scores[other(winner)]&&p.after.scores[winner]>p.after.scores[other(winner)]);
      if(decide)decide.tags.push("決勝点");
    }
    const last=game.plays.at(-1);
    if(last){
      last.tags.push("試合終了");
      last.after.wp=state().wp;
    }
    const mvp=gameMvpResult?{team:gameMvpResult.team,id:gameMvpResult.playerId}:null;
    // The original MVP ballot includes unused reserves. Keep the award without
    // registering a phantom appearance if a zero-point reserve wins.
    if(mvp&&!lookup(mvp.team,mvp.id)&&gameMvpResult.totalScore===0){
      Object.assign(mvp,{name:gameMvpResult.playerName,unplayed:true,total:0});
    }
    game.finalPP=PpRecords.capture(null,true);
    const endReason=reason||(last?.tags.includes("サヨナラ")?"サヨナラ":winner?"試合終了":"引き分け");
    Object.assign(game,{final:true,winner,endReason,mvp});
    matchReport?.save?.();
  }
  return {start,clear,state,snapshot,substitution,prepare,ballInPlay,sample,contact,pitch,pitchPlan,foul,scoring,receive,
    plate,steal,pickoff,changeSide,flush,finish,
    teamErrors(team){
      let n=0;
      for(const row of registered.values())if(row.team===team)n+=row.field.errors;
      return n;
    },
    error(f){if(active())misplay=f;},
    countThrows(outs){if(active())thrownOut=outs;}
  };
})();
gameRecords = GameRecords;
