"use strict";
// このファイルは effects-lab.html の専用フレームだけに読み込む。
(()=>{
  if(window===parent)return;
  const el=k=>parent.document.getElementById(k);
  const audio=StadiumAudio,show=gameShow,ev=matchEvents;
  const plays=["試合開始","通常投球","高速ストレート","緩い変化球","空振り","見逃しストライク","空振り三振","見逃し三振","四球",
    "バント","詰まったゴロ","通常のヒット","ジャストミート","強烈なライナー","平凡なフライ","フェンス際のフライ","フェンス直撃","二塁打","三塁打",
    "ダイビングキャッチ","ジャンピングキャッチ","ダブルプレー","盗塁成功","盗塁失敗","本塁クロスプレー","満塁のピンチ","満塁からの三振","得点",
    "同点打","逆転打","ソロホームラン","2ランホームラン","3ランホームラン","満塁ホームラン","サヨナラヒット","サヨナラホームラン",
    "逆転サヨナラ満塁ホームラン","通常勝利","接戦勝利","敗北","2人対戦の勝利","MVP発表","試合結果","引き分け","ファウル","弱い打球",
    ...show.kinds.map(x=>x+"花火"),"試合終了の花火"];
  plays.forEach((text,i)=>el("scene").add(new Option(text,i+1)));
  for(const [id,[name,bus]] of Object.entries(audio.bank))
    el("fx").add(new Option(name+" ・ "+bus,id));
  const lab={hold:false,speed:1,done:()=>{}};
  show.lab=lab;
  let n=1,age=0,origin=0,total=1,running=false,base=performance.now(),start=0;
  const now=performance.now.bind(performance),seen=new Set();
  const once=(at,key,fn)=>{if(age>=at&&!seen.has(key)){seen.add(key);fn()}};
  const hitIds={10:"bunt",11:"jam",12:"normal",13:"perfect",14:"hard",45:"nick",46:"tip"};
  const trial={15:[41096,139],16:[41093,140],17:[41041,191],18:[41001,186],19:[41072,277],
    20:[3159681,176],21:[2153968,18],22:[41003,139],25:[41396,235]};
  let step=0;
  const fieldCues={23:"slide",24:"tag"};
  function reset(){
    if(gameClock.suspended)resumeMatch();
    gameShow.reset();gameMode="versus";gamePhase="playing";pendingGameEnd=null;
    resetBall();resetSwing();resetDefenseState();count={outs:0,balls:0,strikes:0};
    bases=createEmptyBases();scores={away:0,home:0};inningScores=createInningScores();
    batterGameRecords=createBatterGameRecords();pitcherGameRecords=createPitcherGameRecords();
    pitcherDecisionEvents=[];mvpGameRecords=createMvpGameRecords();gameMvpResult=null;
    inning=maxInnings=3;half="bottom";battingTeam="home";firstBatTeam="away";
    battingOrderIndex={away:0,home:0};initializeBatterGameRecords();matchView.reset();
    setMatchup();ensurePitcherGameRecord("away",activePitcher);
    switchBatterChoice.active=false;hitEffect.active=false;
    ev.reset();seen.clear();gameRecords?.start();
  }
  function sample(){
    // 模擬打席を既存の記録関数に渡し、結果とMVPを組み立てる。
    bases=createEmptyBases();half="top";battingTeam="away";inning=1;setMatchup();
    ev.begin();addRunsToBattingTeam(1);ev.scoring(1);recordBatterPlateAppearance("homer",{runs:1});
    show.reset();half="bottom";battingTeam="home";inning=3;setMatchup();
    ev.begin();recordBatterPlateAppearance("single");bases.first=makeBaseRunner(activeBatter);
    advanceBattingOrder();setMatchup();startMvpPlateAppearance();ev.begin();
    const runs=advanceRunners("homer",activeBatter);
    recordBatterPlateAppearance("homer",{runs});show.reset();
    gameMvpResult=calculateGameMVP(createGameMvpData({final:true}));gamePhase="gameover";gameRecords?.finish("演出プレビュー");
    audio.reset();
  }
  function begin(idx=+el("scene").value,quiet=false){
    n=idx;age=0;start=now();origin=start;base=start;total=2.2;
    lab.hold=false;running=true;el("stop").textContent="一時停止";
    gameClock.sampled=start;reset();
    audioSettings.soundEffects=!quiet;audioSettings.bgm=el("music").checked;
    Object.assign(audio.prefs,{style:el("style").value,master:+el("vol").value,shortHR:false,shortEnd:false});
    if(!quiet)audio.unlock();audio.mix();
    const options={size:+el("size").value/100,color:el("own").checked?el("color").value:null};
    const near=n===35||n===36||n===37;
    const hr=n>=31&&n<=34||n===36||n===37;
    if(trial[n]){
      step=0;startTrial(trial[n][0]);total=14;
    }else if(n===1){half="top";inning=1;battingTeam="away";setMatchup();show.start("opening")}
    else if(n>=47&&n<=52)show.start("flower",{runs:1},{...options,flower:n-47});
    else if(hr||near){
      const r=n===37?4:n<=34?n-30:1;
      scores.away=n===37?3:0;half=near?"bottom":"top";battingTeam=near?"home":"away";setMatchup();
      count={balls:3,strikes:2,outs:2};
      for(let i=1;i<r;i++)bases[baseNames[i-1]]=makeBaseRunner(selected[battingTeam].batters[i].player);
      ev.begin();
      const e={id:1,team:battingTeam,before:captureMvpGameState(),runs:r,type:hr?"homer":"single",batter:activeBatter.name,outs:2};
      scores[battingTeam]+=r;e.after={...scores};Object.assign(e,ev.intensity(e));e.title=ev.title(e);
      show.start(near?"walkoff":"hr",e,options);
    }else if(n===42||n===43){
      sample();
      if(n===43){matchReport.open();total=15}
      else show.start("mvp");
    }else if(n>=38&&n<=44||n===53){
      gameMode=n===40?"single":n===41?"versus":"watch";playerTeam="home";
      scores={away:n===44?2:n===39?3:5,home:2};gamePhase="gameover";
      show.start("end",{title:"空振り三振",type:"strikeout"},options);
    }else{
      if(n===26||n===27)for(let i=0;i<3;i++)bases[baseNames[i]]=makeBaseRunner(selected.home.batters[1+i].player);
      if(n===27||n===26)count={balls:3,strikes:2,outs:2};
      if(n===7||n===8)count.strikes=2;
      if(n===9)count.balls=3;
      if(n===29||n===30)scores.away=1;
      if(n>=28&&n<=30)inning=2;
      ev.begin();currentPitchSpeedKmh=n===3?157:n===4?101:138;
      if(hitIds[n]){
        startSwing(start,n===10?"bunt":"strong");
        if(n===10)swingState.isBuntStance=true;
        total=1.08;
      }
      if(n>=2&&n<=9||n===27){
        pitcherReady=true;startPitch(n===3?"fast":n===4?"slow":"normal");
        if(pendingPitch){pendingPitch.speedKmh=currentPitchSpeedKmh;pendingPitch.releaseTime=start+520}
      }
    }
    if(show.active)total=show.scene.duration;
    origin=now();base=origin;gameClock.sampled=null;
    updateCurrentBgm(true);paint(0);
  }
  function live(){
    const hit=hitIds[n];
    if(trial[n]){
      const limit=Math.round(age*60);
      while(step<limit&&gamePhase==="defense"&&!show.active){
        gameClock.sampled=start+(++step)*tickMs;update(tickMs);
      }
      gameClock.sampled=start+Math.max(step*tickMs,age*1000);
      if(gamePhase!=="defense")total=Math.min(total,step/60+1);
      drawScene();
    }else if(hit){
      const moment=swingState.duration/batJudgmentSpeedMultiplier*.62;
      const b=getBatSegment(.62),x=b.x1+(b.x2-b.x1)*.68,y=b.y1+(b.y2-b.y1)*.68;
      const ms=age*1000-moment;
      Object.assign(ball,{active:ms<325,x:x+Math.max(0,ms)*.52,y:y-Math.abs(ms)*1.41,radius:12});
      once(moment/1000,"contact",()=>audio.play(hit));draw();
      show.impact(ctx,{id:hit,x,y,direction:{x:.42,y:-.95}},ms);
      if(n===45)once(.47,"foul",()=>ev.call("foul"));
    }else if(n>=2&&n<=9||n===27){
      const t=gameNow();ev.tick(t);releasePendingPitch();
      if(isPitching&&ball.inPitch){
        const r=(t-ball.pitchStartTime)/(ball.plateTime-ball.pitchStartTime);
        ball.x=field.plateX+(n===9?168:0)*r;ball.y=field.plateY-524*(1-r);
        if(r>.69&&(n===5||n===7))once(0,"swing",()=>startSwing(t));
        if(r>=1){
          const result=n===9?"ball":"strike";
          finishPitch(n===7||n===5?"空振り":n===9?"ボール":"ストライク",result);
        }
      }
      draw();
    }else{
      if(n===26)audio.crowd(ev.tension());

      once(.29,"field",()=>{
        if(fieldCues[n])ev.cue(fieldCues[n]);
        if(n===26)return;
        if(n>=28&&n<=30){const r=n===30?2:1;scores.home+=r;ev.scoring(r)}
        const type=({23:"steal",24:"caught"})[n]||"single";
        ev.record(type);showEffect(ev.last.title,"#ffd045");
      });
      draw();
    }
    show.live();
  }
  function paint(t){
    age=clamp(t,0,total);gameClock.sampled=start+age*1000;
    if(show.active){show.scene.t=age;show.tick(0)}
    else if(n!==43)live();
    el("time").value=1000*age/total;
    el("status").textContent=plays[n-1]+"　"+age.toFixed(2)+" / "+total.toFixed(2)+" 秒　花火 "+(show.scene?.bursts.length||0)+" 発";
    gameClock.sampled=null;
  }
  function pause(v){running=!v;el("stop").textContent=v?"再開":"一時停止";audio.pause(v)}
  function seek(t){
    if(!running)audio.pause(true);
    if(t<age)begin(n,true);
    pause(true);paint(Math.min(total-.01,t));
  }
  function peak(){
    begin(+el("scene").value,true);
    const t=trial[n]?(trial[n][1]+2)/60:hitIds[n]?swingState.duration/batJudgmentSpeedMultiplier*.00062+.032:n===20||n===21?.407:
      n===1?2.29:n===42?.85:n>=47&&n!==53?1.04:n===31||n===34||n===36?1.39:n>=31?total-.72:n<=9||n===27?1.32:.92;
    seek(t);
  }
  advanceGameFrame=time=>{
    const dt=Math.max(0,Math.min(.07,(time-base)/1000));base=time;lastFrameTime=time;
    if(running){
      const target=age+dt*Number(el("speed").value);
      if(target>=total){
        if(el("loop").checked)begin();else {pause(true);audio.stop()}
      }else paint(target);
    }
    const v=el("crowd").value;
    if(v&&Number(v)>0)audio.crowd(Number(v)/5,Math.max(0,(Number(v)-2)/3));
    el("readout").textContent="同時 "+audio.count+" / 18　最大 "+audio.meter.max+"\n"+audio.history.slice(-6).map(x=>x.id).join("  ")+
      "\n読込失敗 "+audio.meter.failed.length+"　花火最大 "+show.stats.peak+" 粒";
  };
  // 通常の描画ループが検証用の時刻を上書きしないよう、描画をラボの時計に限定する。
  const drawScene=draw;draw=()=>{if(gameClock.sampled===start+age*1000)drawScene()};
  window.removeEventListener("blur",suspendMatch);
  el("play").onclick=()=>{audio.pause(false);begin()};
  el("scene").onchange=el("style").onchange=el("own").onchange=el("color").onchange=el("size").onchange=peak;
  el("peak").onclick=peak;el("step").onclick=()=>seek(age+1/60);
  el("time").oninput=()=>seek(total*el("time").value/1000);
  el("stop").onclick=()=>{audioSettings.soundEffects=true;audio.unlock();audio.mix();pause(running)};
  function listen(){
    audioSettings.soundEffects=true;audio.unlock();audio.pause(false);audio.mix();audio.play(el("fx").value);
  }
  el("listen").onclick=listen;
  el("mix").onclick=()=>{listen();audio.play("cheer");audio.play("boom");audio.play("clap")};
  el("vol").oninput=()=>{el("v").textContent=el("vol").value;audio.prefs.master=+el("vol").value;audio.mix()};
  el("music").onchange=()=>{audio.unlock();audio.pause(false);setBgmEnabled(el("music").checked)};
  el("crowd").onchange=()=>{
    audioSettings.soundEffects=true;audio.unlock();audio.pause(false);audio.mix();audio.stop();
    if(+el("crowd").value>=2)audio.play("cheer",{vol:+el("crowd").value/5,length:+el("crowd").value*.88,fade:.35});
  };
  el("mute").onclick=()=>{pause(true);audio.stop();setBgmEnabled(false);el("music").checked=false;el("crowd").value=""};
  awayPresetSelect.value="tigers";homePresetSelect.value="dodgers";
  setBgmEnabled(false);startGame("versus");
  Promise.allSettled([FieldMotion.ready,duelMotion?.ready]).then(peak);
})();
