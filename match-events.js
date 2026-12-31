"use strict";
// 試合の記録処理から受け取る読み取り専用の通知。打席の確定と接触は別。
matchEvents = (() => {
  const sound=StadiumAudio, {play}=sound;
  const other=t=>t==="away"?"home":"away";
  const book=[], history=[];
  const labels={strikeout:"三振",walk:"四球",hbp:"死球",single:"ヒット",double:"二塁打",triple:"三塁打",
    homer:"ホームラン",error:"エラー出塁",out:"アウト",fielderChoice:"野選",sacrificeFly:"犠牲フライ",
    sacrificeBunt:"送りバント",steal:"盗塁成功",caught:"盗塁阻止",pickoff:"牽制アウト",advance:"進塁"};
  let seq=0, last=null, decisive=null, before, ticket, impact, flight=0, notice, close, great, miss, runs, changed;
  let throws, receptions, flags, savedFrame,scorers=[],assist,credit;
  const margin={tight:.05, close:.1};
  function begin(){
    ticket=++seq;flags=new Set();scorers=[];assist=null;before=captureMvpGameState();
    throws=new WeakSet();receptions=new WeakSet();
    credit=great=close=impact=null;miss=false;runs=flight=0;
  }
  function reset(){
    book.length=history.length=seq=0;last=notice=decisive=null;changed=-Infinity;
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
    if(id==="error")return; // Keep the fielding-error flag without playing a sound.
    history.push(id);if(history.length>90)history.shift();
    play(id,opts);
  }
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
    }
  }
  function scoring(n,players=[]){
    if(n>0){runs+=n;scorers.push(...players.slice(0,n).map(p=>p.name))}
  }
  function swing(type){
    if(type==="bunt")return;
    play(type==="strong"?"drive":"swing",{vol:type==="strong"?.97:.69});
  }
  function pitch(kind,label){
    miss=label==="空振り";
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
  const hitTone={
    jam:{rate:.81,filter:2100,vol:.82},tip:{rate:1.19,filter:3900,vol:.68},
    nick:{rate:1.22,filter:3300,vol:.55},normal:{rate:1,vol:.94},
    hard:{rate:1.07,vol:.99},perfect:{rate:1.11,vol:.87}
  };
  function contact(c,best,direction,waitForFlight=false,crisp){
    if(!once("contact"))return;
    const base=classify(c,getCurrentSwingType(),best.batContact?.t);
    const id=crisp==null||base==="bunt"?base:crisp>=.64?"perfect":base==="perfect"?"hard":base;
    const soundId=id==="bunt" ? "bunt" : "oldHit";
    const opts=id==="bunt" ? {pan:(c.x-field.plateX)/430,rate:clamp(.94+currentPitchSpeedKmh/2100,.96,1.06)} : hitTone[id];
    if(id==="bunt" && c.impact){
      const strength=clamp((c.battedProfile?.exitVelocity??c.quality)/1.4,0,1);
      const loss=1-c.impact.score, jam=c.impact.region==="root"?loss:0;
      opts.rate*=1+.22*loss-.60*jam;
      opts.vol=(.68+.32*strength)*(1-.38*loss);
      opts.filter=15500*Math.exp(-3.4*jam-.6*loss);
    }
    impact={x:best.x,y:best.y,at:gameNow(),id,direction,crisp};
    if(id==="perfect" && crisp>=.64){
      play("barrel",{vol:crisp});
      play("rush",{vol:crisp});
    }
    // 最初の数フレームに限り実際の打席を背景に残す。判定や守備入力は進める。
    if(typeof document!=="undefined"&&canvas.width&&gameShow){
      duelMotion?.captureContact?.(best);
      savedFrame??=document.createElement("canvas");
      savedFrame.width=canvas.width;savedFrame.height=canvas.height;
      savedFrame.getContext("2d").drawImage(canvas,0,0);
    }
    // finishPitch builds the actual flight synchronously in this same tick.
    // Resolve the visual independently of the sound.
    if (!waitForFlight) {cue(soundId,opts);return;}
    return h=>{
      let sample=id;
      if(h && !h.isFoulBall && !h.isBunt && h.battedProfile?.swingType==="strong"){
        const speed=h.exitSpeedKmh;
        if(h.isGrounder && speed<101){
          sample="jam";
        }else if(speed>=157 && c.timingScore>=.90 && c.sweetSpotScore>=.90){
          sample="perfect";
        }else if(speed>=136){
          sample="hard";
        }else if(id==="hard"||id==="perfect")sample="normal";
      }
      if(impact && crisp==null)impact.id=sample;
      cue(soundId,opts);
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
    cue("ground");
    if(level<2 || !p.text || !once("catch-highlight"))return;
    if(air)great=p.text;
    const major=level===3;
    notice={text:p.text,at:gameNow(),level:major?4:3,defense:true,duration:major?930:760};
  }
  function receiveSound(s){
    if(receptions.has(s))return;
    receptions.add(s);
    play("ground");
  }
  function throwing(s,t){
    if(!s||s.dropped||s.visualOnly||!(s.endTime>s.startTime))return;
    // A catch precedes a possible tag. A relay has two separate flights.
    if(t>=s.endTime){receiveSound(s);return}
    if(!s.active)return;
    const relay=s.relay;
    if(relay && t>=relay.at){
      receiveSound(relay);
      if(t<relay.release)return;
    }
    const leg=relay && t>=relay.release ? relay : s;
    if(throws.has(leg))return;
    throws.add(leg);
    play("toss",{pan:clamp(((leg===s && relay ? relay.point : s.to)?.x??0)/2100,-.48,.48)});
  }
  function receive(s,out,decisionAt){
    if(s.dropped||s.visualOnly)return;
    if(s.endTime>s.startTime)receiveSound(s);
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
    if(d.clearedFence && d.standLanding && t>=d.standLanding.time){
      const kind=d.standLanding.kind;
      if(kind==="board" || kind==="rail")cue("fence",{vol:.64,rate:1.15});
      if(kind==="aisle")cue("bound",{vol:.7});
      cue("clap",{vol:.68});
      flight=0;
      return;
    }
    if(d.impact&&t-d.impact.t>.14&&!d.visualCatchShown&&!d.throw?.active)cue("roll");
    if(d.visualCatchShown||d.unifiedCircleCatchComplete){
      if(d.outcome?.fieldingError)cue("error");else catchBall();
    }
    if(!d.visualCatchShown&&!d.unifiedCircleCatchComplete&&!d.throw?.active&&height>18){
      const dist=Math.hypot(ball.x-d.origin.x,ball.y-d.origin.y);
      flight=clamp((dist-410)/1300+.2*clamp(height/190,0,1),0,1);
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
    if(pendingPitch && pendingPitch.releaseTime-t<121)cue("arm");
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
  return {reset,begin,source,finalize,record,scoring,pitch,swing,contact,classify,cue,catchBall,catchFeedback,throwing,receiveSound,receive,cross,
    defense,tension,tick,change,banner,changeText,intensity,title,book,history,get last(){return last},get impact(){return impact},get savedFrame(){return savedFrame},
    get flight(){return flight},get changed(){return changed},clearCue(){notice=impact=null}};
})();
