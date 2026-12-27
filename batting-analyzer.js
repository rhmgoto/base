"use strict";

window.battingAnalyzer = (() => {
  const mounted = typeof document.getElementById("battingAnalyzerPanel")?.querySelectorAll === "function";
  const worker = mounted && new URLSearchParams(location.search).has("batting-test-worker");
  const MAX_FRAMES = 240, MAX_RASTERS = 160, MAX_PITCHES = 20;
  let enabled = false, trial = false, pitch = null, frames = [], history = [], closest = null;
  let breakdown, currentCandidate, stopped = false, cursor = -1, stopAt = -1, speed = 0, playedAt = 0;
  let raster = [], results = [], zoomX = 0, zoomY = 0, cachedHeat = null;
  let pendingTest = null, savedPractice = null, stopRequest = false;
  const stopEvents = new Set(["contact", "hbp"]);
  const recording = () => enabled && isBattingPracticeMode() && gamePhase !== "menu";
  const frozen = () => recording() && (stopped || cursor >= 0);
  const copy = value => JSON.parse(JSON.stringify(value));
  const lerpPoint = (line, t) => ({x:lerp(line.x1,line.x2,t), y:lerp(line.y1,line.y2,t)});
  const length = line => Math.hypot(line.x2-line.x1,line.y2-line.y1);
  const angle = line => Math.atan2(line.y2-line.y1,line.x2-line.x1);
  const along = (point,line) => ((point.x-line.x1)*(line.x2-line.x1)+(point.y-line.y1)*(line.y2-line.y1))/length(line)**2;
  function position(progress = getBatSwingProgress()) {
    const full = getRawBatSegment(progress), bat = getBatSegment(progress);
    return {full, bat, sweet:lerpPoint(bat,.68), angle:angle(bat), progress,
      spriteProgress:getSwingProgress(), window:isBatInJudgmentWindow() &&
        (isBuntStanceActive() || progress <= maxRegularSwingContactProgress)};
  }

  function estimateBatSpeed(progress, t) {
    if (isBuntStanceActive()) return { angular:0, tip:0, sweet:0, point:0 };
    const a = Math.max(0,progress-.0005), b = Math.min(1,progress+.0005);
    const dt = (b-a)*swingState.duration/batJudgmentSpeedMultiplier/1000;
    const before = position(a), after = position(b);
    const movement = (p,q) => Math.hypot(q.x-p.x,q.y-p.y)/dt;
    const turn = after.angle-before.angle;
    return {angular:Math.atan2(Math.sin(turn),Math.cos(turn))/dt,
      tip:movement(lerpPoint(before.full,1),lerpPoint(after.full,1)),
      sweet:movement(before.sweet,after.sweet), point:movement(lerpPoint(before.bat,t),lerpPoint(after.bat,t))};
  }

  function speedProfile(t) {
    return Array.from({length:101},(_,i)=>({progress:i/100,...estimateBatSpeed(i/100,t)}));
  }

  function snapshot(progress) {
    const box = getBatterMoveBox(), zone = getGoodContactZonePoints();
    return {time:gameNow(), ...position(progress), plateTime:ball.plateTime,
      ball:{x:ball.x,y:ball.y,radius:ball.radius,active:ball.active},
      box, hitter:{x:batter.x,y:batter.y,side:activeBatterSide}, pitcher:{x:pitcher.x,y:pitcher.y},
      zone, center:getPolygonCenter(zone), marker:getGoodContactZoneCenterMarkerRadius(),
      plate:getHomePlatePoints(), body:getHbpHitPolygon(), pose:getFallbackBatterPose(),
      visualWidth:getSweetSpotHalfWidth("visual"), scoreWidth:getSweetSpotHalfWidth("score")*1.5,
      initial:{x:(box.left+box.right)/2,y:clamp(738,box.top,box.bottom)},
      cpuInitialX:clamp((box.left+box.right)/2+(activeBatterSide==="R"?1:-1)*batterMoveTuning.cpuPlateSideNudge,box.left,box.right)};
  }

  function addFrame(frame) {
    if (frames.length === MAX_FRAMES) {
      frames.shift();
      if (stopAt >= 0) stopAt--;
    }
    frames.push(frame);
    return frames.length-1;
  }

  function begin(delivery, intendedX) {
    if (!recording()) return;
    frames = []; raster = []; closest = null; stopAt = -1; breakdown = null; currentCandidate=null;
    pitch = { delivery:{...delivery,intendedX}, start:gameNow(), plateTime:ball.plateTime, events:[],
      batter:{ id:activeBatter.id, name:activeBatter.name, side:activeBatterSide, meet:activeBatter.meet,
        effectiveMeet:getEffectiveBatterMeet(activeBatter), power:activeBatter.power,
        effectivePower:getSwingAdjustedBatterPowerRating(activeBatter), x:batter.x, y:batter.y },
      pitcher:{id:activePitcher.id,name:activePitcher.name,throws:activePitcher.throws,stuff:activePitcher.stuff,
        control:activePitcher.control}, count:{...count}, tickMs, test:pendingTest ? {...pendingTest} : null };
    if (!trial) addFrame(snapshot());
  }

  function event(type, details = {}) {
    if (!recording() || !pitch || pitch.result) return;
    pitch.events.push({type,time:gameNow(),...details});
    if (type === "plate") requestStop("plate", () => snapshot());
    if (type === "release") pitch.release = gameNow();
  }

  function requestStop(type, makeFrame) {
    if (trial || !stopEvents.has(type) || stopRequest || stopped) return;
    stopAt = addFrame(makeFrame());
    stopRequest = true;
  }

  function candidate(best, contact) {
    if (!recording() || !pitch || pitch.result) return;
    const previous = closest?.nearest.distance;
    const meta = best.analysis;
    const f = snapshot(best.swingProgress);
    f.ball = {x:best.x,y:best.y,radius:ball.radius,active:true};
    f.bat = meta.bat;
    const nearest = {...lerpPoint(f.bat,best.batContact.t),t:best.batContact.t,distance:best.distanceToBat};
    const metrics = { ...contact, ...breakdown, nearest, fraction:meta.sampleRatio, samples:meta.samples,
      relativeTime:gameNow()-ball.plateTime,
      sampleTime:gameNow()-(pitch.test?.dt??tickMs)*(1-meta.sampleRatio),
      spriteProgressAtSample:isBuntStanceActive()?0:best.swingProgress/batJudgmentSpeedMultiplier,
      practicalSweet:getPracticalSweetSpotScore(contact), speed:estimateBatSpeed(best.swingProgress,best.batContact.t),
      progress:best.swingProgress, visualWidth:f.visualWidth, scoreWidth:f.scoreWidth, batLength:length(f.bat),
      trimRatio:length(f.bat)/length(f.full), sweetFull:along(f.sweet,f.full),
      directionSide:activeBatterSide };
    f.metrics = metrics;
    currentCandidate=f;
    if (!contact.isContact && previous != null && previous <= best.distanceToBat) return;
    closest = metrics;
    if (contact.isContact) {
      if (!trial) {
        pitch.batSpeedCurve=speedProfile(nearest.t);
        const peak=Math.max(...pitch.batSpeedCurve.map(p=>p.point),metrics.speed.point);
        metrics.speed.peakRatio=peak ? metrics.speed.point/peak : 0;
      }
      pitch.contact = metrics;
      if (!trial) {
        const index=addFrame(f);
        if (!stopRequest) stopAt=index;
        if (stopEvents.has("contact")) stopRequest = true;
      }
    } else if (!trial) {
      pitch.closestFrame = f;
    }
  }

  function polygonDistance(point, points) {
    if (isPointInPolygon(point.x,point.y,points)) return 0;
    return Math.min(...points.map((p,i) => {
      const q=points[(i+1)%points.length];
      return distancePointToSegment(point.x,point.y,p.x,p.y,q.x,q.y);
    }));
  }

  function body(reason) {
    if (!recording() || !pitch || pitch.result) return;
    const frame = snapshot(), polygon=frame.body;
    const distance = polygonDistance(frame.ball,polygon);
    let edge = 0, measure = Infinity;
    polygon.forEach((a,i) => {
      const b=polygon[(i+1)%polygon.length];
      const d=distancePointToSegment(ball.x,ball.y,a.x,a.y,b.x,b.y);
      if(d<measure){edge=i;measure=d;}
    });
    const band=Math.min(edge, polygon.length-1-edge);
    const region=band<4?"頭部":band<6?"肩・首":band<9?"胴・腰":"脚";
    pitch.body = { reason, region, edge, distance, overlap:Math.max(0,ball.radius-distance),
      x:ball.x,y:ball.y,radius:ball.radius,hitter:frame.hitter,time:gameNow(),
      touchedPlate:ball.touchedPlate,swing:swingState.didSwingThisPitch };
    frame.bodyContact = pitch.body;
    if (!trial) {
      stopAt = addFrame(frame);
      if (stopEvents.has("body") || (reason==="hbp" && stopEvents.has("hbp"))) stopRequest=true;
    }
  }

  function finish(result) {
    if (!recording() || !pitch || pitch.result) return;
    const kind = result.label==="空振り"?"miss":result.kind;
    pitch.closest = closest;
    pitch.crossingX = ball.plateCrossingX;
    pitch.plateTime = ball.plateTime;
    pitch.end = gameNow();
    pitch.result = copy(result);
    pitch.feedback = battingFeedback.active ? copy(battingFeedback.lines) : null;
    if (!trial) {
      if (kind==="miss" && pitch.closestFrame) requestStop(kind, () => pitch.closestFrame);
      else requestStop(kind, () => snapshot());
      if (result.profile) requestStop("batted", () => snapshot());
      history.push(pitch);
      if (history.length > MAX_PITCHES) history.shift();
    }
  }

  function flight(data) {
    if (!recording() || !pitch?.result) return;
    const {trajectory,launchAngleDegrees,exitSpeedKmh,flightDistanceMeters,landingDistance,direction,isGrounder}=data;
    pitch.flight={trajectory,launchAngleDegrees,exitSpeedKmh,flightDistanceMeters,landingDistance,direction,isGrounder};
  }

  function tick() {
    if (!recording()) return;
    if (pitch?.flight && !pitch.final && gamePhase==="playing" && !isPitching && !ball.active) {
      pitch.final={message,phase:gamePhase,outs:count.outs};
    }
    if (stopRequest) {
      stopRequest=false; stopped=true; cursor=stopAt; speed=0;
      return;
    }
    if (!trial && pitch && (isPitching || frames.at(-1)?.time === pitch.end)) {
      addFrame(currentCandidate?.time===gameNow()?currentCandidate:snapshot());
    }
  }

  function restorePractice() {
    if (!savedPractice) return;
    ({practiceActiveBatter,practiceActivePitcher,practicePitcherControl,activeBatter,activePitcher,activeBatterSide,
      defenseControlMode} = savedPractice);
    savedPractice=null;
  }

  function close() {
    if (savedPractice) restorePractice();
    enabled=false; stopped=false; stopRequest=false; cursor=-1; speed=0; stopAt=-1;
    pitch=null; closest=null; frames=[]; raster=[]; history=[]; results=[];
    cachedHeat=null; pendingTest=null;
    if (mounted) resetPanel();
  }

  // Privileged input is scoped to one explicit practice delivery.
  function pitchInput(options) {
    return recording() && pendingTest && options.analyzerInput === pendingTest ? pendingTest : null;
  }

  function seedRandom(seed) {
    let state=seed>>>0;
    return () => ((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  }

  function batterPosition(key) {
    const box=getBatterMoveBox(), center=(box.left+box.right)/2, right=activeBatterSide==="R";
    const x=key==="near"?(right?box.right:box.left):key==="away"?(right?box.left:box.right):
      key==="cpu"?clamp(center+(right?1:-1)*batterMoveTuning.cpuPlateSideNudge,box.left,box.right):center;
    return { x, y:key==="front"?box.top:key==="back"?box.bottom:clamp(738,box.top,box.bottom) };
  }

  function aimFor(settings) {
    const radius=getPitchRadius(settings.pitchType), side=activeBatterSide==="R"?-1:1;
    const plateEdge=getHomePlateEdgeXAtY(field.plateY,side);
    if (settings.course==="x") return settings.targetX;
    if (settings.course==="insideEdge") {
      let lo=0,hi=Math.abs(plateEdge-field.plateX)+radius*3;
      for(let i=0;i<32;i++){
        const mid=(lo+hi)/2;
        if(isBallTouchingHomePlate(field.plateX+side*mid,field.plateY,radius))lo=mid;else hi=mid;
      }
      return field.plateX+side*(lo+radius*2*settings.offset);
    }
    const inner=(plateEdge-field.plateX)*.67;
    return field.plateX+(settings.course==="inside"?inner:settings.course==="outside"?-inner:0);
  }

  function setupDelivery(settings) {
    const hitter=findById(getAllHitters(),settings.batterId)||activeBatter;
    const arm=findById(getPracticePitchers(),settings.pitcherId)||activePitcher;
    practiceActiveBatter = activeBatter = {...hitter,
      meet:settings.meet??hitter.meet,power:settings.power??hitter.power,
      bats:settings.side||activeBatterSide};
    practiceActivePitcher = activePitcher = {...arm,
      throws:settings.throws||arm.throws, rightBreak:settings.breakRating??arm.rightBreak,leftBreak:settings.breakRating??arm.leftBreak };
    activeBatterSide=activeBatter.bats;
    practicePitcherControl="manual";
    defenseControlMode={...defenseControlMode,[fieldingTeam()]:"auto"};
    const targetX=aimFor(settings);
    if (settings.position!=="current") {
      mouseAim.active=false;
      Object.assign(batter,batterPosition(settings.position));
    }
    pendingTest=settings;
    try {
      startPitch(settings.pitchType,{ targetX, targetSpread:settings.exact?0:undefined, lockTarget:settings.exact, analyzerInput:settings });
    } finally { pendingTest=null; }
  }

  function runTrial(settings) {
    if (mounted && !worker) throw new Error("解析専用の実行環境が必要です");
    const oldRandom=Math.random;
    Math.random=seedRandom(settings.seed);
    try {
      if(worker)audioSettings.bgm=audioSettings.soundEffects=false;
      startGame("practice");
      enabled=!!settings.observe; trial=true;
      gameClock.sampled=10000;
      inputLockedUntil=0;
      setupDelivery(settings);
      const initialPlate=ball.plateTime;
      const trace=[];
      let requested=false, inside=0, actualStart=null;
      for(let n=1;n<=400&&(isPitching||pendingPitch);n++){
        gameClock.sampled=10000+n*(settings.dt||tickMs);
        const time=gameNow();
        // Position after release as pitch radius affects the movement bounds.
        if (ball.inPitch && settings.position!=="current") Object.assign(batter,batterPosition(settings.position));
        if (!requested && ball.inPitch && settings.method!=="take" && time>=initialPlate+settings.delay) {
          requested=true;
          if (settings.method==="bunt") {keysDown.add("3");startBuntStance(time);}
          else startSwing(time,settings.method);
          if (swingState.didSwingThisPitch) actualStart=swingState.startTime;
        }
        if (ball.inPitch && settings.curve && getPitchProgress()>=.3 && getPitchProgress()<.8) {
          applyPitchBend(settings.curve,(settings.dt||tickMs)/(1000/60),getPitchProgress());
        }
        update(settings.dt||tickMs);
        if (ball.inPitch && isBallInGoodContactZone(ball.x,ball.y,ball.radius)) inside+=(settings.dt||tickMs);
        if (settings.trace) trace.push([ball.x,ball.y,ball.vx,ball.vy,ball.plateTime,
          getBatSwingProgress(),getBatSegment(),count.strikes,count.balls,gamePhase,message,ball.plateCrossingX]);
      }
      const judgedPitch=pitch;
      for(let n=0;n<1200&&gamePhase==="defense";n++){
        gameClock.sampled+=tickMs;
        update(tickMs);
      }
      if(judgedPitch?.result) {
        judgedPitch.final={message,phase:gamePhase,outs:count.outs};
      }
      const box=getBatterMoveBox();
      const f=snapshot();
      const sign=activeBatterSide==="R"?-1:1, edge=getHomePlateEdgeXAtY(field.plateY,sign);
      const bodyNear=sign<0?Math.max(...f.body.map(p=>p.x)):Math.min(...f.body.map(p=>p.x));
      return { settings, pitch:judgedPitch, timeInside:inside, actualDelay:actualStart===null?null:actualStart-initialPlate,
        final:message, actualSpeed:currentPitchSpeedKmh??lastPitchSpeedKmh,
        staticGap:(bodyNear-edge)*sign-2*f.ball.radius, box, radius:f.ball.radius, trace };
    } finally {
      Math.random=oldRandom;
      gameClock.sampled=null;
      clearMatchInput();
      enabled=false; trial=false; pendingTest=null;
    }
  }


  const layers = {full:"仮想バット", bat:"接触判定線", reach:"接触範囲", sweet:"スイートスポット",
    sample:"最近接点", sprite:"描画バット", zone:"黄色ゾーン", heat:"距離率マップ",
    body:"身体輪郭", plate:"ストライク境界", box:"打者移動範囲"};
  const presets = [
    ["全体解析",Object.keys(layers).filter(k=>k!=="heat")],
    ["バット解析",["full","bat","reach","sweet","sample","sprite"]],
    ["ミートゾーン解析",["zone","heat","sample"]],
    ["タイミング解析",["bat","sample","sweet"]],
    ["デッドボール解析",["body","plate","box"]],
    ["打球結果解析",["sample","zone"]],
    ["自動テスト",["plate","box"]]
  ];
  const shown=new Set(presets[0][1]);
  const ui={};
  const setOptions = (list, names) => list.map((item,i)=>'<option value="'+(names?.[i]??item)+'">'+item+'</option>').join("");
  const choices=(key,label,entries,values)=>'<label>'+label+' <select data-setting="'+key+'">'+setOptions(entries,values)+'</select></label>';
  const number=(key,label,initial,min,max,step=1)=>'<label>'+label+' <input data-setting="'+key+'" type="number" value="'+initial+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
  const stops={contact:"バット接触",body:"身体接触",hbp:"死球",miss:"空振り",strike:"ストライク",ball:"ボール",plate:"本塁基準線",batted:"打球発生"};
  const chartNames=["タイミングと打球品質","タイミングと芯","球速と入力時間幅","接触進行度","判定線上の芯評価","内角位置と死球率","タイミングと打球方向","ゾーン距離率と品質","スイング中のバット速度"];
  function mount() {
    if (!mounted || worker) return;
    ui.open=byId("battingAnalyzerToggle");
    ui.panel=byId("battingAnalyzerPanel");
    if(!ui.open||!ui.panel||worker)return;
    ui.panel.innerHTML=
      '<header><div><small>BATTING ANALYZER</small><h2>打撃解析</h2></div><button data-action="close">閉じる</button></header>'+
      '<div class="ba-tools"><label>表示 <select data-ui="preset">'+setOptions(presets.map(p=>p[0]),presets.map((_,i)=>i))+'</select></label>'+
      '<label>配置 <select data-ui="dock"><option value="side">サイドバー</option><option value="below">画面下</option></select></label></div>'+
      '<details><summary>表示項目と自動停止</summary><fieldset><legend>重ね表示</legend>'+
      Object.entries(layers).map(([k,v])=>'<label><input type="checkbox" data-layer="'+k+'">'+v+'</label>').join("")+
      '</fieldset><fieldset><legend>自動停止</legend>'+
      Object.entries(stops).map(([k,v])=>'<label><input type="checkbox" data-stop="'+k+'">'+v+'</label>').join("")+
      '</fieldset><label>打者の不透明度 <input data-ui="opacity" type="range" min=".2" max="1" step=".05" value="1"></label></details>'+
      '<div class="ba-status" data-ui="status" role="status">投球待ち</div>'+
      '<div class="ba-tools" aria-label="再生操作">'+
      [["start","投球開始"],["prev5","−5"],["prev","◀"],["play","停止／再生"],["next","▶"],["next5","＋5"],["before","直前"],["impact","判定点"],["miss","最接近"],["live","ライブ"]].map(([k,v])=>'<button data-action="'+k+'">'+v+'</button>').join("")+
      '<label>速度 <select data-ui="rate"><option>1</option><option>0.5</option><option>0.25</option><option>0.1</option><option>0</option></select> 倍</label>'+
      '<label>拡大 <select data-ui="zoom">'+setOptions([1,2,3,4,6])+'</select> 倍</label>'+
      '<label>追従 <select data-ui="follow">'+setOptions(["接触点","ボール","バット"],["contact","ball","bat"])+'</select></label></div>'+
      '<canvas data-ui="zoomCanvas" width="520" height="275" hidden aria-label="判定点の拡大"></canvas>'+
      '<dl data-ui="metrics" class="ba-metrics"></dl>'+
      '<details><summary>投球の再現・自動計測</summary><p>解析用の一時条件。練習中の選手設定と分けて扱います。</p><div class="ba-settings">'+
      choices("pitcherId","投手",[],[])+choices("batterId","打者",[],[])+
      choices("throws","投手左右",["選手設定","右","左"],["","R","L"])+choices("side","打席",["現在","右","左"],["","R","L"])+
      choices("pitchType","球種",["直球","遅い球","速球","決め球"],["normal","slow","fast","special"])+
      number("speed","球速 km/h（0＝選手）",0,0,200)+number("breakRating","左右変化能力（0＝選手）",0,0,40)+
      choices("curve","変化入力",["なし","左","右"],[0,-1,1])+
      choices("course","コース",["真ん中","内角","外角","内角境界からの差","任意の横座標"],["middle","inside","outside","insideEdge","x"])+
      number("offset","境界から外へ（球数）",1,-2,3,.25)+number("targetX","横座標",640,0,1280)+
      choices("position","立ち位置",["現在","標準初期／中央","CPU初期","プレート寄り","外側","投手寄り","捕手寄り"],["current","initial","cpu","near","away","front","back"])+
      number("meet","ミート（0＝選手）",0,0,40)+number("power","パワー（0＝選手）",0,0,40)+
      choices("method","打ち方",["強振","弱振","ゴロ","バント","見送り"],["strong","weak","grounder","bunt","take"])+
      number("seed","乱数シード",820001,0,4294967295)+number("reps","シード数",1,1,8)+
      '<label><input data-setting="exact" type="checkbox" checked>狙いの誤差を固定</label></div>'+
      '<div class="ba-tools"><button data-action="deliver">設定で投球／再現</button><button data-action="sweep">タイミング走査</button><button data-action="speeds">球速比較</button><button data-action="meet">ミート比較</button><button data-action="hbp">内角・死球</button><button data-action="curve">変化球比較</button><button data-action="cancel">中断</button></div>'+
      '<p data-ui="testStatus" role="status">未計測</p></details>'+
      '<details data-ui="report"><summary>グラフと出力</summary>'+
      '<div class="ba-tools"><label>指標 <select data-ui="chart">'+setOptions(chartNames,chartNames.map((_,i)=>i))+'</select></label>'+
      '<label>出力範囲 <select data-ui="scope">'+setOptions(["現在の投球","直近の投球履歴","自動テストと集計"],["current","history","tests"])+'</select></label>'+
      '<button data-action="csv">CSV</button><button data-action="json">JSON</button><button data-action="png">PNG</button></div>'+
      '<canvas data-ui="chartCanvas" width="640" height="340" aria-label="計測グラフ"></canvas><p data-ui="chartInfo"></p></details>'+
      '<details><summary>操作方法</summary><p>F8で解析を切替。停止・記録再生中はSpaceで再生し、← →でコマ送り、Shift併用で5コマ移動。ライブ中はいつもの打撃操作で打てます。</p></details>';
    for (const node of ui.panel.querySelectorAll("[data-ui]")) ui[node.dataset.ui]=node;
    ui.chart.addEventListener("change", chart);
    ui.chartCanvas.addEventListener("click", chartPick);
    ui.report.addEventListener("toggle", () => {if(ui.report.open) chart();});
    ui.open.addEventListener("click", toggle);
    ui.panel.addEventListener("click", e=>{
      const action=e.target.closest("[data-action]")?.dataset.action;
      if(action) act(action);
    });
    ui.panel.addEventListener("change", e=>{
      const {layer,stop,ui:key}=e.target.dataset;
      if(layer) e.target.checked?shown.add(layer):shown.delete(layer);
      if(stop) e.target.checked?stopEvents.add(stop):stopEvents.delete(stop);
      if(key==="preset"){
        shown.clear(); presets[Number(ui.preset.value)][1].forEach(k=>shown.add(k)); syncChecks();
        if (ui.preset.value==="6") ui.panel.querySelectorAll("details")[1].open=true;
      }
      if(key==="dock") {
        const target=ui.dock.value==="below"?document.querySelector("main"):ui.open.parentElement;
        target.append(ui.panel);
      }
    });
    let drag=null;
    ui.zoomCanvas.addEventListener("pointerdown", e=>{
      drag={x:e.clientX,y:e.clientY}; ui.zoomCanvas.setPointerCapture(e.pointerId);
    });
    ui.zoomCanvas.addEventListener("pointermove", e=>{
      if(!drag)return;
      const scale=ui.zoomCanvas.width/ui.zoomCanvas.clientWidth/Number(ui.zoom.value);
      zoomX-=(e.clientX-drag.x)*scale; zoomY-=(e.clientY-drag.y)*scale;
      drag={x:e.clientX,y:e.clientY};
    });
    ui.zoomCanvas.addEventListener("lostpointercapture",()=>{ drag=null; });
    syncChecks();
  }

  function syncChecks() {
    ui.panel?.querySelectorAll("[data-layer]").forEach(el=>{el.checked=shown.has(el.dataset.layer);});
    ui.panel?.querySelectorAll("[data-stop]").forEach(el=>{el.checked=stopEvents.has(el.dataset.stop);});
  }

  function resetPanel() {
    stopTest();
    if(ui.panel) ui.panel.hidden=true;
    if(ui.open) ui.open.setAttribute("aria-expanded","false");
    zoomX=zoomY=0;
    spriteNow=null;
  }

  function playerOptions(key, players, selected) {
    const menu=ui.panel.querySelector('[data-setting="'+key+'"]');
    menu.replaceChildren();
    for(const player of players) menu.add(new Option(player.name,player.id,false,player.id===selected));
  }

  function toggle() {
    if (!isBattingPracticeMode() || gamePhase==="menu" || !ui.panel) return;
    if (enabled) {close(); return;}
    enabled=true;
    ui.panel.hidden=false;
    ui.open.setAttribute("aria-expanded","true");
    playerOptions("pitcherId",getPracticePitchers(),activePitcher.id);
    playerOptions("batterId",getAllHitters(),activeBatter.id);
  }

  function settingsFromPanel() {
    const s={};
    for(const el of ui.panel.querySelectorAll("[data-setting]")){
      const k=el.dataset.setting;
      s[k]=el.type==="checkbox"?el.checked:el.type==="number"?el.valueAsNumber:el.value;
    }
    for(const key of ["meet","power","breakRating"]) s[key]=s[key]||null;
    s.speed=s.speed?clamp(s.speed,40,200):0;
    s.curve=Number(s.curve);
    s.seed=s.seed>>>0;
    s.reps=clamp(s.reps||1,1,8);
    return s;
  }

  function resume() {
    speed=0; cursor=-1; stopped=false; stopRequest=false;
    if(gameClock.suspended && !document.hidden) resumeMatch();
  }

  function act(action) {
    if (action==="close") {close();ui.open.focus();return;}
    if (action==="live") {resume();return;}
    if (action==="deliver") {
      if(gamePhase!=="playing"||isPitching||pendingPitch||ball.active||isInputLocked()||pauseMenuState.active){
        ui.testStatus.textContent="投球と打球処理が終わってから操作してください。"; return;
      }
      resume();
      const settings=settingsFromPanel(), original=Math.random;
      if (!savedPractice) savedPractice={practiceActiveBatter,practiceActivePitcher,practicePitcherControl,activeBatter,activePitcher,
        activeBatterSide,defenseControlMode};
      Math.random=seedRandom(settings.seed);
      try {setupDelivery(settings);}
      finally {Math.random=original;}
      document.activeElement?.blur();
      ui.testStatus.textContent="固定条件の投球を開始しました。";
      return;
    }
    if (["sweep","speeds","meet","hbp","curve"].includes(action)) { startTest(action);return;}
    if (action==="cancel") {stopTest();ui.testStatus.textContent="計測を中断しました。";return;}
    if (["csv","json","png"].includes(action)) {exportData(action);return;}
    if (!frames.length) {
      if (action==="play") stopped=!stopped;
      return;
    }
    if (action==="miss" && pitch?.closestFrame) {
      cursor=addFrame(pitch.closestFrame);speed=0;return;
    }
    if (action==="play"){
      if(cursor<0){cursor=frames.length-1;speed=0;return;}
      if(speed){speed=0;return;}
      speed=Number(ui.rate.value);
      if(cursor===frames.length-1 && speed) cursor=0;
      playedAt=performance.now();
      return;
    }
    const relative={prev:-1,next:1,prev5:-5,next5:5};
    const impact=stopAt<0?frames.length-1:stopAt;
    const target={start:0,before:impact-1,impact}[action]??((cursor<0?frames.length-1:cursor)+(relative[action]??0));
    cursor=clamp(target,0,frames.length-1);speed=0;
  }

  function key(e) {
    if (e.code==="F8" && isBattingPracticeMode() && gamePhase!=="menu") {
      if(!e.repeat) toggle();
      e.preventDefault(); return true;
    }
    const inPanel=recording() && e.target?.closest?.("#battingAnalyzerPanel");
    if (inPanel && (!frozen() || e.target.matches("input,select,textarea") ||
        (e.code==="Space" && e.target.matches("button,summary")))) {
      // Keep normal keyboard activation and numeric/select editing intact.
      return true;
    }
    if (!frozen()) return false;
    const action={Space:"play",ArrowLeft:e.shiftKey?"prev5":"prev",ArrowRight:e.shiftKey?"next5":"next",
      Home:"start",KeyR:"start",KeyI:"impact",Escape:"live"}[e.code];
    if(action){e.preventDefault();act(action);}
    return true;
  }

  let spriteNow=null;
  function sprite(index,radians,batLength) {
    if(!recording()||trial)return;
    const transform=ctx.getTransform();
    const p=transform.transformPoint({x:0,y:0});
    const q=transform.transformPoint({x:Math.cos(radians)*batLength,y:Math.sin(radians)*batLength});
    spriteNow={index, line:{x1:p.x,y1:p.y,x2:q.x,y2:q.y}};
  }
  const opacity=()=>recording()&&!trial&&ui.opacity?Number(ui.opacity.value):1;

  function curveInput() {
    if (recording() && !trial && pitch?.test?.curve && !pitch.result && ball.inPitch &&
        getPitchProgress()>=.3 && getPitchProgress()<.8) return pitch.test.curve;
    return 0;
  }


  const colours={white:"#f5faff",blue:"#65e6ff",yellow:"#ffe469",green:"#75ffa0",red:"#ff657a",purple:"#dcb4ff"};
  function line(c,a,b,color,width=2,dash=[]) {
    c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);
    c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();c.setLineDash([]);
  }
  function segment(c,s,color,width,dash) {
    line(c,{x:s.x1,y:s.y1},{x:s.x2,y:s.y2},color,width,dash);
  }
  function dot(c,p,color,r=4) {
    c.fillStyle=color;c.beginPath();c.arc(p.x,p.y,r,0,Math.PI*2);c.fill();
  }
  function outline(c,points,color,width=2,fill=null,dash=[]) {
    c.beginPath();points.forEach((p,i)=>i?c.lineTo(p.x,p.y):c.moveTo(p.x,p.y));c.closePath();
    if(fill){c.fillStyle=fill;c.fill();}
    c.strokeStyle=color;c.lineWidth=width;c.setLineDash(dash);c.stroke();c.setLineDash([]);
  }
  function heatmap(f) {
    const key=JSON.stringify([f.zone,f.ball.radius]);
    if(cachedHeat?.key===key)return cachedHeat;
    const heat=document.createElement("canvas");heat.width=heat.height=80;
    const hc=heat.getContext("2d");
    const units=4, x=f.center.x-units*40, y=f.center.y-units*40;
    const palette=["#ffff4866","#ffd33955","#ff9f3855","#ff6c4550","#cb6dff40"];
    for(let j=0;j<80;j++)for(let i=0;i<80;i++){
      const px=x+(i+.5)*units, py=y+(j+.5)*units;
      const rate=zoneDistanceRateForPoints(px,py,f.ball.radius,f.zone,f.center,f.marker);
      const index=rate<=30?0:rate<=70?1:rate<=100?2:rate<=130?3:rate<=170?4:-1;
      if(index>=0){hc.fillStyle=palette[index];hc.fillRect(i,j,1,1);}
    }
    cachedHeat={key,heat,x,y,size:units*80};
    return cachedHeat;
  }
  function overlay(c,f) {
    const col=colours,m=f.metrics;
    c.save();c.lineCap="round";c.lineJoin="round";
    if(shown.has("heat")){
      const {heat,x,y,size}=heatmap(f); c.drawImage(heat,x,y,size,size);
    }
    if(shown.has("zone")){
      outline(c,f.zone,col.yellow,2,"#fbe33621");dot(c,f.center,col.yellow,5);
      c.strokeStyle=col.yellow;c.lineWidth=1;c.beginPath();c.arc(f.center.x,f.center.y,f.marker,0,Math.PI*2);c.stroke();
    }
    if(shown.has("plate")){
      outline(c,f.plate,"#99cfff",2);
      outline(c,f.plate,"#84c4ff30",2*f.ball.radius);
    }
    if(shown.has("body")){
      outline(c,f.body,col.red,2,"#fc668930");
      outline(c,f.body,"#ff657a40",2*f.ball.radius);
      outline(c,f.body,col.red,1,null,[3,5]);
      line(c,{x:f.hitter.x,y:f.body[0].y},{x:f.hitter.x,y:f.hitter.y+31},col.red,1,[3,4]);
    }
    if(shown.has("box")){
      const {left,right,top,bottom}=f.box;
      outline(c,[{x:left,y:top},{x:right,y:top},{x:right,y:bottom},{x:left,y:bottom}],col.purple,2,null,[5,5]);
      dot(c,f.initial,col.white);dot(c,{x:f.cpuInitialX,y:f.initial.y},col.purple);dot(c,f.hitter,col.red);
    }
    if(shown.has("sprite")&&f.sprite)segment(c,f.sprite.line,col.green,2,[5,4]);
    if(shown.has("full")){
      segment(c,f.full,col.white,1.5,[3,3]);dot(c,lerpPoint(f.full,0),col.white,3);dot(c,lerpPoint(f.full,1),col.white,3);
    }
    if(shown.has("reach")&&m?.nearPlate){
      segment(c,f.bat,"#9767f53b",m.contactRange*2);
      segment(c,f.bat,"#5eefff45",m.naturalContactRange*2);
    }
    if(shown.has("bat")){
      const tint=f.window?col.blue:f.progress>maxRegularSwingContactProgress?col.red:"#8fa5bc";
      segment(c,f.bat,tint,3);dot(c,lerpPoint(f.bat,0),tint,4);dot(c,lerpPoint(f.bat,1),tint,2);
    }
    if(shown.has("sweet")){
      const gradient=c.createLinearGradient(f.bat.x1,f.bat.y1,f.bat.x2,f.bat.y2);
      for(const t of [0,.68,1,...[.3,.5,.7,.9].flatMap(v=>{
        const width=f.scoreWidth*(v>=.68?(1-v)/.32:1-Math.log(v/.68)/.22);
        return [clamp(.68-width,0,1),clamp(.68+width,0,1)];
      })].sort((a,b)=>a-b)){
        const score=Math.abs(t-.68)/f.scoreWidth;
        gradient.addColorStop(t,score<.4?"#ffff65":score<1?"#ceff57":score<3?"#ffae42":"#ff6375");
      }
      segment(c,f.bat,gradient,4);
      segment(c,{x1:lerpPoint(f.bat,.68-f.visualWidth).x,y1:lerpPoint(f.bat,.68-f.visualWidth).y,
        x2:lerpPoint(f.bat,.68+f.visualWidth).x,y2:lerpPoint(f.bat,.68+f.visualWidth).y},col.yellow,8);
      dot(c,f.sweet,col.red,4);
    }
    if(shown.has("sample")&&(m||f.bodyContact||f.ball.active)){
      const p=f.ball;
      c.strokeStyle=col.white;c.lineWidth=2;c.beginPath();c.arc(p.x,p.y,p.radius,0,Math.PI*2);c.stroke();
      line(c,{x:p.x-6,y:p.y},{x:p.x+6,y:p.y},col.white);
      line(c,{x:p.x,y:p.y-6},{x:p.x,y:p.y+6},col.white);
      if(m){
        line(c,p,m.nearest,col.purple,2,[3,3]);
        line(c,m.nearest,f.sweet,col.yellow,2,[3,3]);
        dot(c,m.nearest,col.green,5);
      }
    }
    c.restore();
  }

  const value = (n,d=1) => Number.isFinite(n)?n.toFixed(d):"—";
  const percent = n => Number.isFinite(n)?value(n*100)+"%":"—";
  let metricsKey="";
  function updateMetrics(f) {
    const m=f.metrics||pitch?.contact||pitch?.closest;
    const b=f.bodyContact||pitch?.body, p=pitch?.result?.profile, q=pitch?.unified;
    const swing=pitch?.events.find(e=>e.type==="swing");
    const pass=pitch?.events.find(e=>e.type==="plate");
    const clock=t=>value(Number.isFinite(t)?t-pitch?.start:NaN)+" ms";
    const radius=f.ball.radius;
    const side=f.hitter.side==="R"?-1:1;
    const staticGap=Math.min(...f.body.map(a=>side*a.x))-Math.max(...f.plate.map(a=>side*a.x))-2*radius;
    const rows=[
      ["球種・球速",pitch?pitchTypes[pitch.delivery.typeKey].label+"　"+pitch.delivery.speedKmh+" km/h":"投球待ち"],
      ["判定",pitch?.result?.label??"—"],
      ["投球開始／リリース",pitch?"0 ms ／ "+clock(pitch.release):"—"],
      ["基準到達予定／基準通過",clock(f.plateTime)+" ／ "+clock(pass?.time)],
      ["スイング開始",clock(swing?.time)+" ／ 到達比 "+value(swing?.time-f.plateTime)+" ms"],
      ["基準角度／判定進行上限",clock(swing?.time+swing?.duration*.62/batJudgmentSpeedMultiplier)+" ／ "+clock(swing?.time+swing?.duration*maxRegularSwingContactProgress/batJudgmentSpeedMultiplier)],
      ["判定／表示の進行",percent(f.progress)+" ／ "+percent(f.spriteProgress)],
      ["判定バット",value(length(f.bat))+" ／ "+value(length(f.full))+"　"+value(angle(f.bat)*180/Math.PI)+"°"],
      ["素材・描画位置",f.sprite?"PNG "+f.sprite.index+"　描画線 "+value(length(f.sprite.line)):"停止画・代替姿勢 "+f.pose],
      ["芯の位置（判定／元）","68.0% ／ "+percent(along(f.sweet,f.full))],
      ["芯の半幅（表示／評価）",percent(f.visualWidth)+" ／ "+percent(f.scoreWidth)],
      ["狙い／実通過 X",value(pitch?.delivery.intendedX)+" ／ "+value(pitch?.crossingX??pass?.x)],
      ["判定境界の静的横余裕",value(staticGap)+" 座標 ／ "+value(staticGap/(2*radius),2)+" 球"],
      ["打者／球半径",value(f.hitter.x)+", "+value(f.hitter.y)+" ／ "+value(radius)]
    ];
    if(m)rows.push(
      [m.isContact?"採用サンプル":"最接近サンプル",clock(m.sampleTime)+"（補間 "+percent(m.fraction)+"、進行 "+percent(m.progress)+"）"],
      ["ボール中心／最近接点",value(m.x)+", "+value(m.y)+" ／ "+value(m.nearest.x)+", "+value(m.nearest.y)],
      ["距離／通常範囲／救済込み",[m.nearest.distance,m.naturalContactRange,m.contactRange].map(n=>value(n)).join(" ／ ")],
      ["判定線上の位置／救済使用",percent(m.nearest.t)+" ／ "+percent(m.contactRescueUse)],
      ["芯／表示用の芯",percent(m.sweetSpotScore)+" ／ "+percent(m.practicalSweet)],
      ["芯までの線上距離",value(Math.abs(m.nearest.t-.68)*m.batLength)],
      ["タイミング評価／実判定時差",percent(m.timingScore)+" ／ "+value(m.relativeTime)+" ms"],
      ["接触の深さ／ゾーン距離率",percent(m.barrelScore)+" ／ "+value(m.zoneDistanceRate)+"%"],
      ["ゾーン評価／中心加点",percent(m.zoneScore)+" ／ "+value(m.zoneCenterBonus,3)],
      ["接触品質（補正前／後）",value(m.rawQuality,3)+" ／ "+percent(m.quality)],
      ["減点（見極め／端／芯／球威）",[m.chasePenalty,m.edgePenalty,m.sweetSpotPenalty,m.stuffPenalty].map(n=>value(n,3)).join(" ／ ")],
      ["接触点速度／角速度（参考）",value(m.speed.point,0)+" 座標/秒 ／ "+value(m.speed.angular)+" rad/s"],
      ["先端／芯の速度（参考）",value(m.speed.tip,0)+" ／ "+value(m.speed.sweet,0)+" 座標/秒"],
      ["接触点の最大速度比（参考）",percent(m.speed.peakRatio)]
    );
    if(b)rows.push(["身体接触",b.region+"（最寄り辺） ／ "+value(b.distance)+" ／ 接触量 "+value(b.overlap)],
      ["身体接触の分岐",({strike:"ストライク相当の軌道",swing:"スイングが成立済み",hbp:"見送り・ストライク相当なし"})[b.reason]]);
    if(q)rows.push(["打球品質の基礎／倍率／乱数",[q.rawQuality,q.zoneQualityScale,q.qualityRoll].map(n=>value(n,3)).join(" ／ ")],
      ["最終内部品質／表示用総合",percent(q.quality)+" ／ "+percent(q.feedbackScore)]);
    if(p)rows.push(["打球角度／速度指標／回転",[p.launchAngle,p.exitVelocity,p.spin].map(n=>value(n,2)).join(" ／ ")],
      ["方向ベクトル",value(pitch.result.direction?.x,3)+", "+value(pitch.result.direction?.y,3)]);
    if(pitch?.flight) rows.push(["打球軌道／飛距離表示",String(pitch.flight.trajectory??"—")+" ／ "+
      value(pitch.flight.flightDistanceMeters)+" m"],["表示用の打球速度／角度",value(pitch.flight.exitSpeedKmh)+" km/h ／ "+
      value(pitch.flight.launchAngleDegrees)+"°"]);
    if(pitch?.final) rows.push(["プレー終了時",pitch.final.message]);
    const next=JSON.stringify(rows);
    if(next===metricsKey)return;
    metricsKey=next;
    ui.metrics.replaceChildren();
    for(const [label,detail] of rows){
      const dt=document.createElement("dt"),dd=document.createElement("dd");
      dt.textContent=label;dd.textContent=detail;ui.metrics.append(dt,dd);
    }
  }

  function nearestRaster(time) {
    for(let i=raster.length-1;i>=0;i--) if(raster[i].time<=time+.001)return raster[i];
    return raster[0];
  }
  function render() {
    if(!ui.panel||worker)return;
    const available=isBattingPracticeMode()&&gamePhase!=="menu";
    if(ui.open.hidden===available)ui.open.hidden=!available;
    if(!available&&enabled){close();return;}
    if(!recording())return;
    if(speed && cursor>=0) {
      const now=performance.now(), interval=tickMs/speed;
      const elapsed=Math.floor((now-playedAt)/interval);
      if(elapsed>0){cursor=Math.min(frames.length-1,cursor+elapsed);playedAt+=elapsed*interval;}
      if(cursor>=frames.length-1)speed=0;
    }
    const replay=cursor>=0&&frames[cursor];
    let image, f;
    if(replay){
      f=replay;image=nearestRaster(f.time);
      if(image){
        ctx.drawImage(image.image,0,0,canvas.width,canvas.height);
        f={...f,sprite:image.sprite};
      }
    } else {
      f=snapshot();
      f.sprite=gamePhase==="playing"?spriteNow:null;
      if(isPitching&&frames.length&&raster.at(-1)?.time!==f.time){
        const image=document.createElement("canvas");image.width=640;image.height=430;
        image.getContext("2d").drawImage(canvas,0,0,image.width,image.height);
        raster.push({image,time:f.time,sprite:f.sprite});
        if(raster.length>MAX_RASTERS) raster.shift();
      }
      // The live reach graphic is tied to the actual sample, not the last pixel drawn.
      if(isPitching && currentCandidate?.time===f.time) f={...currentCandidate,sprite:f.sprite};
    }
    if(gamePhase==="playing"||replay) overlay(ctx,f);
    ui.status.textContent=(replay?"記録再生 "+(cursor+1)+"／"+frames.length+(image&&Math.abs(image.time-f.time)>1?"・背景は近傍の描画フレーム":""):
      stopped?"一時停止":"ライブ解析")+(f.window?" ・接触判定中":f.progress>maxRegularSwingContactProgress?" ・判定終了":" ・待機")+
      (pitch?.test?" ・固定条件":"");
    updateMetrics(f);
    const z=Number(ui.zoom.value), zoom=ui.zoomCanvas;
    zoom.hidden=z===1;
    if(z>1){
      const c=zoom.getContext("2d"),mode=ui.follow.value;
      const point=mode==="ball"&&f.ball.active?f.ball:mode==="bat"?f.sweet:f.metrics?.nearest||f.center;
      const w=zoom.width/z,h=zoom.height/z;
      const x=clamp(point.x+zoomX-w/2,0,canvas.width-w), y=clamp(point.y+zoomY-h/2,0,canvas.height-h);
      c.drawImage(canvas,x,y,w,h,0,0,zoom.width,zoom.height);
    }
  }


  let iframe=null, generation=0;
  function stopTest() {
    generation++;
    iframe?.remove();
    iframe=null;
  }

  function matrix(kind,s) {
    const delays=Array.from({length:81},(_,i)=>-320+i*5);
    const rows=[];
    const push=(overrides,label)=>rows.push({...s,...overrides,series:label,observe:true,dt:5});
    for(let n=0;n<s.reps;n++){
      const seed=(s.seed+n)>>>0;
      const common={seed,position:s.position==="current"?"initial":s.position};
      if(kind==="hbp") {
        for(const side of ["R","L"])for(const position of ["near","initial","cpu","away","front","back"])
          for(const offset of [-2,-1,-.5,0,.25,.5,.75,1,1.5,2,2.5,3])
            for(const curve of [0,-1,1])
              push({...common,side,position,curve,offset,course:"insideEdge",method:"take",delay:0},side+" "+position+" "+curve);
        continue;
      }
      for(const delay of delays){
        if(kind==="speeds") for(const speed of [100,110,120,130,140,150,160,165])
          push({...common,delay,speed},String(speed));
        if(kind==="sweep") for(const course of ["inside","middle","outside"])
          push({...common,delay,course},({inside:"内角",middle:"真ん中",outside:"外角"})[course]);
        if(kind==="meet") for(const meet of [1,3,5,7,10]) push({...common,delay,meet},"ミート "+meet);
        if(kind==="curve") for(const curve of [0,-1,1]) push({...common,delay,curve},({0:"直進","-1":"左変化",1:"右変化"})[curve]);
      }
    }
    return rows;
  }

  async function startTest(kind) {
    stopTest();
    const token=generation, tasks=matrix(kind,settingsFromPanel());
    const child=document.createElement("iframe");
    child.hidden=true;
    child.title="打撃解析の隔離実行環境";
    iframe=child;
    child.onload=async()=>{
      if(token!==generation)return;
      try{
        const run=child.contentWindow.battingAnalyzer.runTrial;
        results=[];
        for(const task of tasks){
          if(token!==generation)return;
          results.push(copy(run(task)));
          if(results.length%12===0){
            ui.testStatus.textContent="計測 "+results.length+"／"+tasks.length+" 件";
            await new Promise(resolve=>setTimeout(resolve,0));
          }
        }
        if(token!==generation)return;
        ui.testStatus.textContent=results.length+" 件を計測しました。入力を走査した結果です。";
        ui.report.open=true;
        chart();
      }catch(err){
        ui.testStatus.textContent="計測を停止しました。"+err.message;
      }finally{
        child.remove();
        if(iframe===child)iframe=null;
      }
    };
    child.src=new URL("index.html?batting-test-worker=1",location.href);
    document.body.append(child);
  }

  function group(list,key) {
    const groups=new Map();
    list.forEach(row=>{
      const k=key(row);
      if(!groups.has(k))groups.set(k,[]);
      groups.get(k).push(row);
    });
    return groups;
  }

  function stats(list) {
    const values=list.filter(Number.isFinite).sort((a,b)=>a-b);
    const n=values.length;
    if(!n)return {n};
    return {n,min:values[0],p10:values[Math.floor((n-1)*.1)],median:(values[(n-1)>>1]+values[n>>1])/2,
      p90:values[Math.floor((n-1)*.9)],max:values[n-1],mean:values.reduce((s,v)=>s+v,0)/n};
  }

  function summarize(list,key) {
    return Array.from(group(list,key),([group,rows])=>{
      const hits=rows.filter(r=>r.pitch?.contact);
      const span=subset=>{
        const delays=[...new Set(subset.map(r=>r.settings.delay))].sort((a,b)=>a-b);
        return delays.length?{min:delays[0],max:delays.at(-1),sampledMs:delays.length*5}:null;
      };
      return {group,tries:rows.length,contacts:hits.length,hbp:rows.filter(r=>r.pitch?.result?.kind==="hbp").length,
        contact:span(hits),yellow:span(hits.filter(r=>r.pitch.contact.inGoodContactZone)),
        sweet70:span(hits.filter(r=>r.pitch.contact.sweetSpotScore>=.7)),
        quality70:span(hits.filter(r=>r.pitch.unified?.quality>=.7)),
        quality:stats(hits.map(r=>r.pitch.unified?.quality)),sweet:stats(hits.map(r=>r.pitch.contact.sweetSpotScore)),
        depth:stats(hits.map(r=>r.pitch.contact.barrelScore)),progress:stats(hits.map(r=>r.pitch.contact.progress)),
        speed:stats(rows.map(r=>r.actualSpeed)),timeInside:stats(rows.map(r=>r.timeInside))};
    });
  }

  let chartDots=[];
  function chart() {
    const c=ui.chartCanvas.getContext("2d"), w=c.canvas.width,h=c.canvas.height;
    c.fillStyle="#101e3d";c.fillRect(0,0,w,h);
    const mode=Number(ui.chart.value);
    const labels=[["入力時刻（ms）","最終品質"],["入力時刻（ms）","芯の評価"],["球速（km/h）","該当入力幅（ms）"],
      ["判定進行度（%）","接触件数"],["判定線上の位置（%）","芯の評価"],["内角境界からの差（球）","死球率"],
      ["判定時差（ms）","引っ張り方向成分"],["黄色ゾーン距離率（%）","最終品質"],["判定進行度（%）","座標/秒"]];
    const hits=results.filter(r=>r.pitch?.contact);
    let dots=[];
    const add=(x,y,series,row)=>{if(Number.isFinite(x)&&Number.isFinite(y))dots.push({x,y,series,row});};
    if(mode===8) {
      for(const p of pitch?.batSpeedCurve??[]){
        for(const [k,label] of [["point","接触点"],["tip","先端"],["sweet","芯"]])add(p.progress*100,p[k],label,{pitch});
      }
      if(pitch?.contact) add(pitch.contact.progress*100,pitch.contact.speed.point,"実接触",{pitch});
    } else if(mode===2) {
      for(const d of summarize(results,r=>r.actualSpeed))for(const [key,name] of [["contact","接触"],["yellow","黄色内"],["sweet70","芯70%以上"],["quality70","品質70%以上"]])
        add(d.group,d[key]?.sampledMs??0,name,d);
    } else if(mode===3){
      for(const [x,rows] of group(hits,r=>Math.floor(r.pitch.contact.progress*20)*5))add(x,rows.length,"接触",rows[0]);
    } else if(mode===5){
      for(const [series,rows] of group(results.filter(r=>r.settings.method==="take"),r=>r.settings.series)){
        for(const [x,items] of group(rows,r=>r.settings.offset)) add(x,items.filter(r=>r.pitch?.result?.kind==="hbp").length/items.length,series,items[0]);
      }
    } else if(mode===4) {
      for(const [meet,rows] of group(hits,r=>r.pitch.batter.effectiveMeet)){
        const first=rows[0], width=first.pitch.contact.scoreWidth;
        const positions=[...Array.from({length:101},(_,i)=>i),68,68-width*100,68+width*100];
        for(const x of positions) add(x,getSweetSpotScore(x/100,width),"ミート "+meet,first);
      }
    } else {
      for(const r of hits){
        const m=r.pitch.contact, q=r.pitch.unified?.quality, side=m.directionSide==="R"?-1:1;
        const xy=[[r.actualDelay,q],[r.actualDelay,m.sweetSpotScore],null,null,
          null,null,[m.relativeTime,r.pitch.result?.direction?.x*side],[m.zoneDistanceRate,q]][mode];
        add(...xy,r.settings.series,r);
      }
    }
    chartDots=[];
    c.fillStyle="#eef5ff";c.font="15px sans-serif";c.fillText(labels[mode][1],12,21);c.fillText(labels[mode][0],390,327);
    if(!dots.length){c.fillText("この指標には対応する計測結果が必要です。",42,90);return;}
    const axis=(k)=>[Math.min(...dots.map(p=>p[k])),Math.max(...dots.map(p=>p[k]))];
    const [x0,x1]=axis("x"),[y0,y1]=axis("y"), palette=Object.values(colours);
    const xpx=v=>65+(v-x0)/Math.max(.001,x1-x0)*555, ypx=v=>275-(v-y0)/Math.max(.001,y1-y0)*231;
    c.font="11px sans-serif";
    for(let i=0;i<=5;i++){
      const x=65+i*111,y=275-i*46.2;
      line(c,{x,y:44},{x,y:275},"#3a4d70",1);
      line(c,{x:65,y},{x:620,y},"#3a4d70",1);
      c.fillStyle="#e2ecfd";c.fillText(value(x0+(x1-x0)*i/5),x-11,292);
      c.fillText(value(y0+(y1-y0)*i/5,2),10,y+4);
    }
    if(mode===8)line(c,{x:xpx(maxRegularSwingContactProgress*100),y:44},{x:xpx(maxRegularSwingContactProgress*100),y:275},"#ff91a2",2,[4,4]);
    let j=0;
    for(const [name,points] of group(dots,p=>p.series)){
      const colour=palette[j%palette.length];
      if(j<8){c.fillStyle=colour;c.fillText(name,70+j%4*132,32+Math.floor(j/4)*12);}
      j++;
      points.forEach(p=>{
        const x=xpx(p.x),y=ypx(p.y);dot(c,{x,y},colour,3);chartDots.push({x,y,point:p});
      });
    }
    ui.chartInfo.textContent=chartDots.length+" 点。点をクリックすると条件と結果が表示されます。";
  }
  function chartPick(event) {
    const cv=ui.chartCanvas, rect=cv.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width*cv.width,y=(event.clientY-rect.top)/rect.height*cv.height;
    const nearest=chartDots.reduce((best,d)=>{
      const distance=Math.hypot(d.x-x,d.y-y);
      return distance<(best?.distance??16)?{...d,distance}:best;
    },null);
    if(!nearest)return;
    const {point:p}=nearest;
    ui.chartInfo.textContent=p.series+" ／ "+value(p.x,2)+", "+value(p.y,3)+" ／ "+(p.row.pitch?.result?.label??"集計値")+
      (p.row.settings?" ／ シード "+p.row.settings.seed:"");
  }

  function download(blob,name) {
    const a=document.createElement("a"),url=URL.createObjectURL(blob);
    a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function exportData(format) {
    const scope=ui.scope.value;
    const data=scope==="current"?(pitch?[pitch]:[]):scope==="history"?history:results;
    if(format==="png"){
      const image=document.createElement("canvas");
      const includeGraph=scope==="tests"&&ui.report.open, includeZoom=!ui.zoomCanvas.hidden;
      image.width=canvas.width+640;image.height=Math.max(canvas.height,1050);
      const c=image.getContext("2d");c.fillStyle="#101e3d";c.fillRect(0,0,image.width,image.height);
      c.drawImage(canvas,0,0);
      c.fillStyle="#ffffff";c.font="700 26px sans-serif";c.fillText("打撃解析",1304,42);
      c.font="16px sans-serif";c.fillText(ui.status.textContent,1304,70,590);
      Array.from(ui.metrics.children).forEach((item,i)=>{
        c.fillStyle=i%2===0?"#a8cadd":"#ffffff";
        c.fillText(item.textContent,i%2===0?1304:1545,108+Math.floor(i/2)*23,i%2===0?230:355);
      });
      if(includeGraph)c.drawImage(ui.chartCanvas,0,720,620,330);
      else if(includeZoom)c.drawImage(ui.zoomCanvas,0,775,520,275);
      image.toBlob(blob=>{if(blob)download(blob,"batting-analyzer.png");},"image/png");
      return;
    }
    const aggregates=scope==="tests"?{ speed:summarize(results,r=>r.actualSpeed),
      course:summarize(results,r=>r.settings.course), meet:summarize(results,r=>r.pitch?.batter.effectiveMeet),
      series:summarize(results,r=>r.settings.series) }:null;
    if(format==="json"){
      download(new Blob([JSON.stringify({version:1,scope,data,aggregates},null,2)],{type:"application/json"}),"batting-analyzer.json");
      return;
    }
    const quote=v=>'"'+String(v??"").replaceAll('"','""')+'"';
    const table=[["シード","球種","球速","系列","打者","ミート","狙いX","通過X","入力ms","判定ms","結果","身体部位","接触進行度","芯","深さ","ゾーン距離率","品質","方向X","角度","速度指標"]];
    for(const row of data){
      const p=row.pitch??row,m=p.contact,b=p.result?.profile;
      table.push([row.settings?.seed??p.test?.seed,p.delivery?.typeKey,p.delivery?.speedKmh,row.settings?.series,p.batter?.name,
        p.batter?.effectiveMeet,p.delivery?.intendedX,p.crossingX,row.actualDelay,m?.relativeTime,p.result?.label,p.body?.region,
        m?.progress,m?.sweetSpotScore,m?.barrelScore,m?.zoneDistanceRate,p.unified?.quality,p.result?.direction?.x,b?.launchAngle,b?.exitVelocity]);
    }
    for(const [key,rows] of Object.entries(aggregates??{})){
      table.push([],["集計",key,"件数","接触","死球","接触幅ms","黄色内幅ms","芯70%幅ms","品質70%幅ms","品質平均"]);
      rows.forEach(r=>table.push([key,r.group,r.tries,r.contacts,r.hbp,r.contact?.sampledMs,r.yellow?.sampledMs,r.sweet70?.sampledMs,r.quality70?.sampledMs,r.quality.mean]));
    }
    download(new Blob(["\uFEFF"+table.map(row=>row.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),"batting-analyzer.csv");
  }

  mount();
  return {worker,recording,frozen,close,key,begin,event,finish,flight,candidate,body,tick,render,sprite,opacity,
    pitchInput,curveInput,runTrial,matrix,summarize,stats,
    quality(data){if(recording())breakdown=data;},
    qualityResult(data){if(recording()&&pitch&&!pitch.result)pitch.unified=data;},
    openForTest(){enabled=true;trial=true;},
    inspect(){return {pitch,frameCount:frames.length,cursor,stopAt,results:results.length};}};
})();

