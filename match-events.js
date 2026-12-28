"use strict";
// 試合の記録処理から受け取る読み取り専用の通知。打席の確定と接触は別。
matchEvents = (() => {
  const sound=StadiumAudio, {play}=sound;
  const other=t=>t==="away"?"home":"away";
  const book=[], history=[];
  const labels={strikeout:"三振",walk:"四球",hbp:"死球",single:"ヒット",double:"二塁打",triple:"三塁打",
    homer:"ホームラン",error:"エラー出塁",out:"アウト",fielderChoice:"野選",sacrificeFly:"犠牲フライ",
    sacrificeBunt:"送りバント",steal:"盗塁成功",caught:"盗塁阻止",pickoff:"牽制アウト",advance:"進塁"};
  let seq=0, last=null, decisive=null, before, ticket, impact, flight=0, notice, close, great, miss, runs, lastCheer, changed;
  let throws, arrivals, nextStep, flags, savedFrame,scorers=[],assist,credit;
  const margin={tight:.05, close:.1};
  function begin(){
    ticket=++seq;flags=new Set();scorers=[];assist=null;before=captureMvpGameState();
    throws=new WeakSet();arrivals=new WeakMap();nextStep=0;
    credit=great=close=impact=null;miss=false;runs=flight=0;
  }
  function reset(){
    book.length=history.length=seq=0;last=notice=decisive=null;lastCheer=changed=-Infinity;
    sound.reset();begin();
  }
  function once(id){
    if(flags.has(id))return false;
    flags.add(id);return true;
  }
  function source(){
    return {play:ticket,at:gameNow(),team:battingTeam,batter:activeBatter?.name,pitcher:activePitcher?.name,
      position:ball.active?{x:ball.x,y:ball.y}:null};
  }
  function finalize(){
    if(!decisive||scores.away===scores.home||decisive.walkoff||decisive.deciding)return;
    decisive.deciding=true;
    decisive.weight+=90;
    if(!book.some(e=>e.id===decisive.id))book.push(decisive);
    book.sort((a,b)=>b.weight-a.weight);book.length=Math.min(book.length,5);
  }
  function cue(id,opts={}){
    if(!once(id))return;
    history.push(id);if(history.length>90)history.shift();
    play(id,opts);
  }
  function call(id){if(once("judgment"))cue("call_"+id)}
  function intensity(d){
    const {type,runs:r=0,team,before:b,after:a}=d, foe=other(team);
    const old=b.scores[team]-b.scores[foe], diff=a[team]-a[foe];
    const tied=r>0&&diff===0, lead=r>0&&old<=0&&diff>0, reverse=lead&&old<0;
    const late=b.inning>=b.maxInnings, walkoff=lead&&late&&b.half==="bottom";
    const loaded=Object.values(b.bases).every(Boolean), escape=loaded&&d.outs>=3&&!r;
    const hr=type==="homer", slam=hr&&r===4;
    const danger=(b.bases.second||b.bases.third)&&Math.abs(old)<=2;
    let level=1;
    if(["single","strikeout","steal","caught","walk","hbp","error"].includes(type)||d.close)level=2;
    if(r||["double","triple"].includes(type)||d.dp||d.great||d.close?.home||type==="strikeout"&&danger)level=3;
    if(escape||tied||lead||hr)level=4;
    if(slam||walkoff||hr&&lead&&late||type==="end")level=5;
    const weight=level*100+Math.min(1,b.inning/b.maxInnings)*11+(danger?6:0)
      +b.outs*2+(Math.abs(old)<=1?8:0)+r*4+(reverse?12:0)+(walkoff?24:0)+(hr?7:0)
      +(d.great?4:0)+(d.close?.tight?5:0);
    return {level,weight,walkoff,hr,slam,lead,reverse,tied,escape,late};
  }
  function title(e){
    const play=e.dp?"ダブルプレー":e.type==="strikeout"?(e.miss?"空振り三振":"見逃し三振"):
      e.great&&!e.runs?e.great:labels[e.type]||"アウト";
    const prefix=e.reverse?"逆転":e.lead&&!e.walkoff&&!e.before.scores.away&&!e.before.scores.home?"先制":e.lead&&!e.walkoff?"勝ち越し":e.tied?"同点":"";
    if(e.hr)return prefix+(e.walkoff?"サヨナラ":"")+(e.slam?"満塁":e.runs===1?"ソロ":e.runs+"ラン")+"ホームラン";
    if(e.walkoff)return prefix+"サヨナラ"+play;
    if(e.escape)return play+"　満塁のピンチを脱出！";
    if(e.close?.home&&e.close.out&&!e.dp&&!e.runs)return (e.great?e.great+"　":"")+"本塁アウト！";
    const call=e.close?.home&&e.runs&&!e.close.out?"本塁セーフ　":"";
    return call+prefix+play+(e.runs?"　＋"+e.runs+"点":"");
  }
  function record(type,options={}){
    if(!once(options.side?"runner-result":"result"))return;
    const team=battingTeam;
    if(options.side && flags.has("result")) credit=great=null;
    const r=runs; runs=0;
    // 先のフォースアウトで攻撃が終わっていた場合、後続の本塁到達は無効。
    if(close?.home&&!close.out&&!r)close=null;
    if(r)credit=great=null;
    const b={...before,scores:{...scores}};b.scores[team]-=r;
    const e={id:ticket,type,team,at:gameNow(),before:b,after:{...scores},runs:r,outs:count.outs,miss,
      atEnd:Object.fromEntries(baseNames.map(k=>[k,bases[k]?.name||null])),
      position:impact?{x:impact.x,y:impact.y}:null,
      batter:activeBatter?.name,pitcher:activePitcher?.name,runner:options.runner?.name,scorers:scorers.slice(),
      fielder:assist||(great||defenseState.catchVisual?.caughtInAir&&type==="out"?defenseState.chosenFielder?.name:null),
      close,great,credit,dp:!!options.doublePlay||count.outs-b.outs>=2&&!options.side,
      distance:type==="homer"?getBattedBallMetricText(defenseState.battedBall):""};
    Object.assign(e,intensity(e));
    e.title=title(e);
    last=e;
    if(!isAnyPracticeMode()){
      if(e.tied)decisive=null;
      if(e.lead)decisive=e;
      if(e.level>=2){
        const old=book.findIndex(x=>x.id===ticket);
        if(old<0||book[old].weight<e.weight){
          if(old>=0)book.splice(old,1);
          book.push(e);book.sort((x,y)=>y.weight-x.weight);book.length=Math.min(book.length,5);
        }
      }
    }
    flight=0;
    if(e.hr||e.walkoff){
      if(!isAnyPracticeMode()&&gameShow){
        gameShow.start(e.walkoff?"walkoff":"hr",e);
        return;
      }
    }
    if(e.level>=2){
      const announced=great && !assist && flags.has("catch-highlight");
      if(!announced || e.dp || e.escape || e.close?.home) {
        notice={text:announced?title({...e,great:null}):e.title,at:gameNow(),level:e.level,
          defense:e.dp||great||type==="strikeout"||type==="caught"};
      }
      if(type==="strikeout")call("strike");
      else if(e.dp||e.great||type==="caught"||close?.out||type==="out"&&!r)call("out");
      else if(close)call("safe");
      if(e.level>=3&&(!announced||e.dp||e.escape)&&gameNow()-lastCheer>530){
        play("cheer",{vol:e.level===3?.43:.69,length:e.level===3?1.37:2.3,fade:.48});
        lastCheer=gameNow();
      }
      if(e.level===2&&["strikeout","single"].includes(type))cue("cheer",{vol:.26,length:.91,fade:.35});
      if(e.level===2||e.dp||e.escape)cue("clap",{vol:e.level===2?.52:.85});
      if(e.tied||e.lead||e.dp)cue("stamp",{vol:.63});
    }else if(type==="out"||type==="pickoff"){
      call("out");if(once("sigh")&&flags.has("gasp"))play("sigh",{vol:.54});
    }
  }
  function scoring(n,players=[]){
    if(n>0){runs+=n;scorers.push(...players.slice(0,n).map(p=>p.name))}
  }
  function swing(type){
    if(type==="bunt")return;
    play(type==="strong"?"drive":"swing",{vol:type==="strong"?.97:.69});
  }
  function release(kmh){cue("release",{rate:clamp(.86+kmh/900,.93,1.09)})}
  function pitch(kind,label){
    miss=label==="空振り";
    if(kind==="strike"||kind==="ball"){
      cue(currentPitchSpeedKmh>=150?"pop":"mitt",{rate:clamp(currentPitchSpeedKmh/140,.83,1.1)});
      if(kind==="strike"&&count.strikes<2||kind==="ball")call(kind);
    }else if(kind==="hbp")cue("dive");
  }
  function classify(c,type,batT=.7){
    if(type==="bunt")return "bunt";
    const sweet=c.sweetSpotScore, timing=c.timingScore, barrel=c.barrelScore;
    const quality=c.quality*.32+timing*.18+sweet*.22+barrel*.16+c.zoneScore*.12;
    if(c.impact){
      if(sweet<.65)return c.impact.region==="root"?"jam":"tip";
      if(timing>.78&&quality>=.837&&sweet>.92&&barrel>.69&&type==="strong"&&c.battedProfile?.exitVelocity>=1.05)return "perfect";
      return quality>=.60&&type!=="weak"?"hard":"normal";
    }
    if(c.contactRescueUse>.26||barrel<.18||timing<.16)return "nick";
    if(sweet<.42||batT<.38)return batT>.81?"tip":"jam";
    if(timing>.78&&quality>=.837&&sweet>.82&&barrel>.69&&type==="strong")return "perfect";
    if(quality>=.68&&type!=="weak")return "hard";
    return "normal";
  }
  function contact(c,best,direction,waitForFlight=false){
    if(!once("contact"))return;
    const id=classify(c,getCurrentSwingType(),best.batContact?.t);
    const opts={pan:(c.x-field.plateX)/430,rate:clamp(.94+currentPitchSpeedKmh/2100,.96,1.06)};
    if(c.impact){
      const strength=clamp((c.battedProfile?.exitVelocity??c.quality)/1.4,0,1);
      const loss=1-c.impact.score, jam=c.impact.region==="root"?loss:0;
      opts.rate*=1+.22*loss-.60*jam;
      opts.vol=(.68+.32*strength)*(1-.38*loss);
      opts.filter=15500*Math.exp(-3.4*jam-.6*loss);
    }
    impact={x:best.x,y:best.y,at:gameNow(),id,direction};
    // 最初の数フレームに限り実際の打席を背景に残す。判定や守備入力は進める。
    if(typeof document!=="undefined"&&canvas.width&&gameShow){
      duelMotion?.captureContact?.(best);
      savedFrame??=document.createElement("canvas");
      savedFrame.width=canvas.width;savedFrame.height=canvas.height;
      savedFrame.getContext("2d").drawImage(canvas,0,0);
    }
    // finishPitch builds the actual flight synchronously in this same tick.
    // Choose a single bat sample after the speed and angle have been resolved.
    if (!waitForFlight) {cue(id,opts);return;}
    return h=>{
      let sample=id;
      if(h && !h.isFoulBall && !h.isBunt && h.battedProfile?.swingType==="strong"){
        const speed=h.exitSpeedKmh, line=h.launchAngleDegrees>=8&&h.launchAngleDegrees<=22;
        if(h.isGrounder && speed<101){
          sample="jam";opts.filter=1400;opts.rate=.88;
        }else if(speed>=157 && c.timingScore>=.90 && c.sweetSpotScore>=.90){
          sample="perfect";opts.rate*=.92;
        }else if(speed>=136){
          sample="hard";opts.rate*=line?1.12:1.03;opts.filter=line?16800:11400;
        }else if(id==="hard"||id==="perfect")sample="normal";
      }
      if(impact)impact.id=sample;
      cue(sample,opts);
    };
  }
  // Keep the historical scoring decision on its original event boundary.
  // It must never trigger a motion, a banner or a crowd sample.
  function catchBall(){
    const d=defenseState,h=d.battedBall;
    if(!h||h.fenceOver||d.errorRecovery||d.outcome?.fieldingError||flags.has("error")||!once("caught-ball"))return;
    const v=d.catchVisual;
    const style=v&&fieldScene?.catchType?.(v,h);
    const inAir=v?.caughtInAir??(d.outcome?.caught&&!h.isGrounder);
    const origin=defensiveLineups[fieldingTeam()]?.find(f=>f.role===v?.fielderRole);
    const run=v&&origin?Math.hypot(v.point.x-origin.x,v.point.y-origin.y):0;
    const effort=run/Math.max(.15,v?.startTime||.15);
    const edge=v?.edgeCatchRatio??0;
    const difficult=inAir&&(edge>=.93 || edge>=.72&&(
      run>310&&effort>167||h.exitSpeedKmh>=156&&v.startTime<1.12||
      run>170&&v.point.y<origin?.y-135));
    if(style==="diveCatch"||style==="jumpCatch"||difficult){
      credit=style==="jumpCatch"?"ジャンピングキャッチ":style==="diveCatch"?"ダイビングキャッチ":"ファインプレー";
    }
    flight=0;
  }
  function catchFeedback(){
    const d=defenseState;
    if(!d.catchVisual || !d.unifiedCircleCatchComplete || !d.outcome?.caught ||
      d.errorRecovery || d.outcome.fieldingError || d.outcome.errorRecovered || flags.has("error") ||
      !once("glove-contact"))return;
    const p=fieldScene?.presentation?.(d);
    const level=p?.level||0;
    const air=d.catchVisual.caughtInAir;
    cue(!air?"ground":p?.liner?"liner":"fly",{vol:[.93,1,1.07,1.13][level]});
    if(level===1)cue("clap",{vol:.26,length:.59,fade:.23});
    if(level<2 || !p.text || !once("catch-highlight"))return;
    if(air)great=p.text;
    const major=level===3;
    const tight=Math.abs(before.scores.away-before.scores.home)<=1;
    const critical=tight && (before.inning>=before.maxInnings || before.bases.second || before.bases.third);
    notice={text:p.text,at:gameNow(),level:major?4:3,defense:true,duration:major?930:760};
    if(p.action==="diveCatch")cue("dive",{vol:.63});
    cue("clap",{vol:major?.80:.58,length:major?1.28:.94,fade:.29});
    cue("cheer",{vol:(major?.54:.35)+(critical?.06:0),length:major?1.49:1.19,fade:.38});
    lastCheer=gameNow();
  }
  function throwing(s,t){
    if(!s||s.dropped||s.visualOnly||!s.active||throws.has(s))return;
    throws.add(s);
    const deep=s.endTime-s.startTime>.46;
    const rush=s.throwTimingSuccess||s.startTime-s.prepareStartTime<.14;
    play("transfer");play(deep?"throw":"toss",{rate:rush?1.08:1,pan:clamp((s.to?.x??0)/2100,-.48,.48)});
  }
  function receive(s,out,decisionAt){
    if(s.dropped||s.visualOnly)return;
    play(s.endTime-s.startTime>.46?"receive":"catch");
    if(before.outs+defenseState.completedThrowOuts.length>=3)return;
    const length=s.from&&s.to?Math.hypot(s.to.x-s.from.x,s.to.y-s.from.y):0;
    if(out&&length>970){
      credit=great=s.targetBase==="home"?"好返球！":"ロングスロー！";
      assist=defenseState.chosenFielder?.name;
    }
    const rr=out||[defenseState.runner,...defenseState.baseRunners].find(r=>r&&!r.isOut&&r.targetBase===s.targetBase);
    if(!rr)return;
    cross(decisionAt,getRunnerArrivalTimeAtBaseIndex(rr,getBatterRunnerTargetIndex(s.targetBase)),s.targetBase,!!out);
  }
  function cross(ballAt,runnerAt,base,out=false){
    if(!Number.isFinite(ballAt)||!Number.isFinite(runnerAt))return;
    const dt=Math.abs(ballAt-runnerAt);
    if(dt>margin.close)return;
    if(close?.home&&base!=="home")return;
    close={tight:dt<=margin.tight,home:base==="home",dt,out};
    cue("gasp",{vol:close.tight?1:.6});if(base!=="first")cue("slide");if(base==="home"||out)cue("tag");
  }
  function runner(r,t){
    const id=r.currentBase;
    if(arrivals.get(r)===id)return;
    arrivals.set(r,id);
    play(r.flyReturnRequired?"back":"base",{pan:clamp((r.x||0)/2200,-.35,.35)});
    if(!r.arrived)play("turn");
  }
  function defense(t,height){
    const d=defenseState,h=d.battedBall;
    if(!h||d.resolved||d.pickoff)return;
    if(d.impact&&once("land")){
      const a=d.impact;
      cue(h.isFoulBall?"foul":a.power>.88?"bound":a.dirt?"dirt":"grass");
    }
    if(d.livePath ? d.wallContactTime!=null : h.wallHit&&t>=h.ballTime)
      cue("fence",h.wallHit&&h.exitSpeedKmh>=150?{vol:1.18,rate:.87}:{});
    const shock=d.hardImpact?.kind;
    if((shock==="glove"||shock==="body")&&once("deflection"))
      play(shock==="body"?"dive":"pop",{vol:1.08,rate:shock==="body" ? .82:1.07});
    if(h.exitSpeedKmh>=152 && h.launchAngleDegrees<=22 && t>.18 && !d.visualCatchShown && !d.unifiedCircleCatchComplete)
      cue("gasp",{vol:.72,length:.84,fade:.23});
    if(d.impact&&t-d.impact.t>.14&&!d.visualCatchShown&&!d.throw?.active)cue("roll");
    if(d.visualCatchShown||d.unifiedCircleCatchComplete){
      if(d.outcome?.fieldingError)cue("error");else catchBall();
    }
    if(t>nextStep&&d.runner&&!d.runner.arrived&&!d.runner.isOut){
      nextStep=t+.31;play("run",{pan:.2,vol:.77});
    }
    if(d.throw?.active){
      for(const r of [d.runner,...d.baseRunners]){
        if(!r||r.isOut||r.arrived||r.targetBase!==d.throw.targetBase||r===d.runner&&r.targetBase==="first")continue;
        if(Math.abs(r.arrivalTime-d.throw.endTime)<.53 && r.arrivalTime-t<.22)cue(r.returning?"back":"slide");
      }
    }
    if(!d.visualCatchShown&&!d.unifiedCircleCatchComplete&&!d.throw?.active&&height>18){
      const dist=Math.hypot(ball.x-d.origin.x,ball.y-d.origin.y);
      flight=clamp((dist-410)/1300+.2*clamp(height/190,0,1),0,1);
      if(flight>.55)cue("gasp");
    }else flight=0;
  }
  function tension(){
    const margin=Math.abs(scores.home-scores.away);
    const runners=Number(!!bases.first)+Number(!!bases.second)+Number(!!bases.third);
    return clamp(.07+.11*runners+.12*(count.strikes===2)+.11*(count.balls===3)
      +.09*(count.outs===2)+.18*(inning>=maxInnings)+.16*(margin<=1)-.06*Math.max(0,margin-3),.04,1);
  }
  function tick(t){
    if(!matchInProgress()||pauseMenuState.active||gameClock.suspended)return;
    if(t-changed>=320&&t-changed<550&&!pendingGameEnd)cue("call_change");
    if(pendingPitch){
      const left=pendingPitch.releaseTime-t;
      if(left<212)cue("step");
      if(left<121)cue("arm");
    }
    if(ball.inPitch&&t>=ball.plateTime-86)cue("pass",{rate:clamp(currentPitchSpeedKmh/138,.81,1.15)});
    if(stealState.active&&(t-stealState.startTime)*.001>stealState.arrivalTime-.24)cue(stealState.returning?"back":"slide");
    sound.crowd(tension(),flight,!!pendingPitch&&pendingPitch.releaseTime-t<280);
  }
  function change(){
    changed=gameNow();flight=0;
  }
  function banner(t){
    if(notice&&t-notice.at<(notice.duration??1080)&&t-notice.at>=0&&!ball.inPitch&&!pendingPitch)return notice;
    return null;
  }
  function changeText(){
    return (inning>=maxInnings?"最終盤　":"チェンジ　")+inning+"回"+(half==="top"?"表":"裏")+"　"+
      teamLabel(battingTeam)+"の攻撃　次打者 "+activeBatter.name+"　"+scores.away+" − "+scores.home;
  }
  return {reset,begin,source,finalize,record,scoring,pitch,release,swing,contact,classify,call,cue,catchBall,catchFeedback,throwing,receive,cross,runner,
    defense,tension,tick,change,banner,changeText,intensity,title,book,history,get last(){return last},get impact(){return impact},get savedFrame(){return savedFrame},
    get flight(){return flight},get changed(){return changed},clearCue(){notice=impact=null}};
})();
