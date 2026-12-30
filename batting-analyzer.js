"use strict";

window.battingAnalyzer = (() => {
  const mounted = typeof document.getElementById("battingAnalyzerPanel")?.querySelectorAll === "function";
  const worker = mounted && new URLSearchParams(location.search).has("batting-test-worker");
  // 旧バージョンの本体を読み込む比較テストでは当時の判定幅を使う。
  const justMs = typeof battingTiming === "undefined" ? 12 : battingTiming.player.justMs;
  const MAX_FRAMES = 240, MAX_RASTERS = 160, MAX_PITCHES = 20;
  let enabled = false, trial = false, pitch = null, frames = [], history = [], closest = null;
  let breakdown, currentCandidate, stopped = false, cursor = -1, stopAt = -1, speed = 0, playedAt = 0;
  let raster = [], results = [], zoomX = 0, zoomY = 0, cachedHeat = null;
  let pendingTest = null, savedPractice = null, stopRequest = false;
  const stopEvents = new Set(["contact", "hbp"]);
  const recording = () => enabled && isBattingPracticeMode() && gamePhase !== "menu";
  const mode = () => recording() && pitch && !pitch.result ? pitch.mode : "stage4";
  const frozen = () => recording() && (stopped || cursor >= 0);
  const copy = value => JSON.parse(JSON.stringify(value));
  const lerpPoint = (line, t) => ({x:lerp(line.x1,line.x2,t), y:lerp(line.y1,line.y2,t)});
  const length = line => Math.hypot(line.x2-line.x1,line.y2-line.y1);
  const angle = line => Math.atan2(line.y2-line.y1,line.x2-line.x1);
  const along = (point,line) => {
    const dx=line.x2-line.x1,dy=line.y2-line.y1,norm=length(line)**2;
    return norm<1e-9 ? 0 : ((point.x-line.x1)*dx+(point.y-line.y1)*dy)/norm;
  };
  function position(progress = getBatSwingProgress()) {
    const full = getRawBatSegment(progress), bat = getBatSegment(progress);
    return {full, bat, meet:getEffectiveBatterMeet(), bunt:isBuntStanceActive(), sweet:lerpPoint(bat,.68), angle:angle(bat), progress,
      spriteProgress:getSwingProgress(), window:isBatInJudgmentWindow() &&
        (isBuntStanceActive() || progress <= maxRegularSwingContactProgress)};
  }

  function projection(point,axis,radius) {
    const raw=along(point,axis), t=clamp(raw,0,1), units=(raw-t)*length(axis);
    const before=lerpPoint(axis,raw),after=lerpPoint(axis,t);
    return {raw,t,overrun:raw-t,units,diameters:radius>0?units/(2*radius):null,
      perpendicular:Math.hypot(point.x-before.x,point.y-before.y),before,after};
  }

  // Seeded trials fork the exact pre-contact stream through flight. With native
  // Math.random, replay the actual draws per phase and flag physics as illustrative.
  let alternate=null, shadow=null;
  function paired(live,preview,fork) {
    const original=Math.random, draws=[];
    let i=0;
    try {
      Math.random=()=>{const r=original();draws.push(r);return r;};
      const result=live();
      const spare=seedRandom((draws[0]??.5)*4294967296);
      Math.random=()=>{const recorded=draws[i++];return fork?fork():recorded??spare();};
      const other=preview();
      return {result,other,tape:{draws,legacyCalls:i,source:fork?"seedFork":"tape",supplemented:!fork&&i>draws.length}};
    } finally { Math.random=original; }
  }

  function sampleScores(c,r,u) {
    return {sweet:c.sweetSpotScore,display:getPracticalSweetSpotScore(c),initial:c.quality,
      total:getBattingFeedbackBalancedScore(getBattingFeedbackScoreInput(c,r.battedProfile)),
      internal:getContactFeedbackScore(c),quality:u?.quality??null,qualityRoll:u?.qualityRoll??null,
      label:r.label,kind:r.kind,foul:r.kind==="foul",direction:r.direction};
  }

  function compare(best,contact,resolve) {
    const zones=pitch.mode==="compare4", arc=pitch.mode==="compareArc";
    const old=buildContactProfile(best,arc?"classic4":zones?"zoneTiming":"legacy",false);
    let data;
    try {
      const fork=Math.random.fork?.();
      data=paired(()=>resolve(contact,zones),()=>{shadow={};return resolve(old,true);},fork);
      const legacy=sampleScores(old,data.other,shadow.unified);
      const threeRegion=sampleScores(contact,data.result,pitch.unified);
      // The roll for quality precedes the trajectory branches. Earlier fouls
      // bypass it altogether. Never interpret unpaired physics as a causal delta.
      if(zones){
        for(const [score,c] of [[legacy,old],[threeRegion,contact]]){
          const relief=c.swingTiming.relief??0, z=c.zoneScore+relief;
          Object.assign(score,{relief,zoneCap:Math.min(1,.26+z),initialScale:.48+.52*z,finalScale:.32+.46*z,
            zoneLoss:1-z,zoneScore:c.zoneScore,edge:contact.swingTiming.edge,timing:c.timingScore,depth:c.barrelScore});
        }
      }
      const sides=arc?{stage4:legacy,stage4b:threeRegion}:zones?{stage3:legacy,stage4:threeRegion}:{legacy,threeRegion};
      pitch.comparison={...sides,qualityPaired:legacy.qualityRoll!==null &&
        legacy.qualityRoll===threeRegion.qualityRoll, resultTape:data.tape,
        flightNote:"打球の種類・方向・速度・角度・飛距離・ファウルは分岐後の参考値。複数シードで比較してください。"};
      alternate={result:data.other,fork};
      return data.result;
    } finally {shadow=null;}
  }

  // 4-F.2。処理中の一球は常に正式版。比較側は接触情報のコピーと別の乱数列だけを使う。
  function wantsRewardPair() {
    return recording() && pitch && (trial ? !!pitch.test?.rewardPair : ui.rewardPanel?.open);
  }

  function rewardLine(result, unified) {
    const profile=result.battedProfile;
    return {unified, label:result.label, drive:!!profile?.driveArc, candidate:!!profile?.unifiedHomerCandidate};
  }

  function compareReward(contact,resolve) {
    const key=trial ? pitch.test.rewardPair : ui.rewardMode.value;
    const copyContact={...contact};
    const fork=Math.random.fork?.();
    try {
      const pair=paired(()=>resolve(contact),()=>{
        shadow={reward:key};
        return resolve(copyContact);
      },fork);
      pitch.rewardPair={key,live:rewardLine(pair.result,pitch.unified),preview:rewardLine(pair.other,shadow.unified)};
      alternate={result:pair.other,fork};
      return pair.result;
    } finally {shadow=null;}
  }

  function rewardFlight(f) {
    return {...flightValues(f), fenceHeight:f.wallHit||f.fenceOver ? f.heightAtFence : null};
  }

  const rewardNames={before:"改修前",A:"A案",B:"B案",C:"C案",D:"D案"};
  function drawRewardPair() {
    const table=ui.rewardReport;
    if (!table || !ui.rewardPanel.open) return;
    const p=pitch?.rewardPair, c=pitch?.contact;
    if(!p){
      table.replaceChildren();
      ui.rewardMessage.textContent="開いたまま標準判定の強振で打つと、同じ接触を比較できます。";
      return;
    }
    const num=(x,n=3)=>Number.isFinite(x)?x.toFixed(n):"—";
    const line=r=>{
      const q=r.unified, f=r.flight;
      return [num(c?.timingScore),num(c?.sweetSpotScore),num(c?.zoneScore),num(c?.barrelScore),
        num(q?.before),num(q?.quality),num(q?.draw),num(q?.qualityRoll),num(q?.bonus),num(f?.exitSpeedKmh,0),
        num(f?.launchAngleDegrees,0),num(f?.flightDistanceMeters,0),trajectoryLabel(f),r.label,r.drive?"有":"無",
        r.candidate?"有":"無",num(f?.fenceHeight,1)];
    };
    const left=line(p.preview),right=line(p.live);
    const labels=["タイミング","芯","ゾーン","深さ","補正前Q","補正後Q","元の乱数","乱数補正","品質加算",
      "初速 km/h","角度 °","飛距離 m","弾道","打球分類","新弾道","本塁打候補","到達時の高さ*"];
    const rows=[["同じ接触",rewardNames[p.key],"正式版"],...labels.map((k,i)=>[k,left[i],right[i]])];
    const hash=JSON.stringify(rows);
    if (table.dataset.last===hash && table.rows.length) return;
    table.dataset.last=hash;
    table.replaceChildren();
    for (const [i,row] of rows.entries()){
      const tr=table.insertRow();
      for(const [j,value] of row.entries()){
        const el=document.createElement(i&&j?"td":"th");
        el.textContent=value;
        tr.append(el);
      }
    }
    ui.rewardMessage.textContent="比較側は弾道予測のみ。補正前Qは元の乱数込み。候補は従来経路の判定。*フェンス到達時の球の高さ（内部単位）。";
  }

  function trajectoryLabel(flight) {
    return ({grounder:"ゴロ",liner:"ライナー",fly:"フライ"})[flight?.trajectory] ?? flight?.trajectory ?? "—";
  }

  function flightValues(data) {
    const {trajectory,launchAngleDegrees,exitSpeedKmh,flightDistanceMeters,landingDistance,direction,isGrounder,maxHeightMeters,ballTime,battedProfile}=data;
    return {trajectory,launchAngleDegrees,exitSpeedKmh,flightDistanceMeters,landingDistance,direction,isGrounder,
      maxHeightMeters,ballTime,liftGrade:battedProfile?.liftGrade};
  }

  const pendingPair=()=>!!alternate && recording() && !!(pitch?.comparison||pitch?.rewardPair);
  function compareFlight(live) {
    const {result:r,fork}=alternate;
    alternate=null;
    const data=paired(live,()=> (r.kind==="foul"?createFoulBattedBall:buildBattedBall)(
      r.power,r.direction,r.label,r.battedProfile),fork);
    if(pitch.rewardPair){
      pitch.rewardPair.preview.flight=rewardFlight(data.other);
      pitch.rewardPair.live.flight=rewardFlight(data.result);
      return data.result;
    }
    const pair=pitch.comparison;
    const arc=Boolean(pair.stage4b);
    (arc?pair.stage4:pair.stage3??pair.legacy).flight=flightValues(data.other);
    (arc?pair.stage4b:pair.stage4??pair.threeRegion).flight=flightValues(data.result);
    pair.flightTape=data.tape;
    return data.result;
  }

  function estimateBatSpeed(progress, t) {
    if (isBuntStanceActive()) return { angular:0, tip:0, sweet:0, point:0 };
    const a = Math.max(0,progress-.0005), b = Math.min(1,progress+.0005);
    const dt = (swingTimeAtProgress(b)-swingTimeAtProgress(a))/1000;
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
      zone, continuousZone:usesMeasuredSwingTiming(pitch?.mode??ui.mode?.value??"stage4")&&!isBuntStanceActive(),
      center:typeof getBattingZoneCenter==="function"?getBattingZoneCenter(zone):getPolygonCenter(zone), marker:getGoodContactZoneCenterMarkerRadius(),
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
    alternate=null;
    comparisonRow=null;
    frames = []; raster = []; closest = null; stopAt = -1; breakdown = null; currentCandidate=null;
    pitch = { ease:pendingTest?.difficulty ?? "D", mode:pendingTest?.mode ?? ui.mode?.value ?? "stage4",
      delivery:{...delivery,intendedX}, start:gameNow(), plateTime:ball.plateTime, events:[],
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
      relativeTime:gameNow()-ball.plateTime, contactMs:gameNow()-getPitchCrossingTime(),
      sampleTime:gameNow()-(pitch.test?.dt??tickMs)*(1-meta.sampleRatio),
      spriteProgressAtSample:isBuntStanceActive()?0:swingTimeAtProgress(best.swingProgress)/swingState.duration,
      practicalSweet:getPracticalSweetSpotScore(contact), speed:estimateBatSpeed(best.swingProgress,best.batContact.t),
      progress:best.swingProgress, visualWidth:f.visualWidth, scoreWidth:f.scoreWidth, batLength:length(f.bat),
      trimRatio:length(f.bat)/length(f.full), sweetFull:along(f.sweet,f.full),
      directionSide:activeBatterSide, oldProjection:projection(f.ball,f.bat,f.ball.radius),
      fullProjection:projection(f.ball,f.full,f.ball.radius) };
    if (!isBuntStanceActive()) {
      const impact=contact.impact??evaluateBatImpact(f.full,activeBatterSide,best,getEffectiveBatterMeet());
      metrics.evaluation=impact;
      metrics.newProjection=projection(f.ball,impact.axis,f.ball.radius);
      metrics.legacyScore=getSweetSpotScore(nearest.t,f.scoreWidth);
      metrics.rangeBand=contact.contactRescueUse>0?"rescue":nearest.distance>=.9*contact.naturalContactRange?"edge":"normal";
    }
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
    if (pitch.contact && battingFeedback.active) {
      const m = pitch.contact;
      pitch.display = { ...pitch.display, grade:battingFeedback.grade, course:battingFeedback.course,
        effective:m.nearest.distance / batThicknessMultiplier, confirmed:gameNow(),
        legacy:getBattingFeedbackBalancedScore(getBattingFeedbackScoreInput(m,result.profile)) };
    }
    recordComparison();
    if (!trial) {
      if (kind==="miss" && pitch.closestFrame) requestStop(kind, () => pitch.closestFrame);
      else requestStop(kind, () => snapshot());
      if (result.profile) requestStop("batted", () => snapshot());
      history.push(pitch);
      if (history.length > MAX_PITCHES) history.shift();
    }
  }

  function flight(data,fieldFoul=false) {
    if (!recording() || !pitch?.result) return;
    pitch.fieldFoul=fieldFoul;
    pitch.flight=flightValues(data);
    if(comparisonRow){
      comparisonRow.foul=fieldFoul||pitch.result.kind==="foul";
      comparisonRow.velocity=comparisonRow.foul?null:pitch.flight.exitSpeedKmh;
      drawComparisons();
    }
    if (pitch.display) pitch.display.direction=feedbackDirection(data.direction,pitch.contact.directionSide);
  }

  function tick() {
    if (!recording()) return;
    if (pitch?.flight && !pitch.final && gamePhase==="playing" && !isPitching && !ball.active) {
      pitch.final={message,phase:gamePhase,outs:count.outs};
    }
    if(pitch?.test?.comparePractice){
      stopRequest=false;
      if(!trial && pitch.result && ui.repeatPitch?.checked && gamePhase==="playing" && !ball.active &&
        !isPitching && !pendingPitch && !isInputLocked() && !pauseMenuState.active && !document.hidden &&
        !stopped && gameNow()>pitch.end+1200) act("comparePitch");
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
    pitcher.x=savedPractice.pitcherX;
    savedPractice=null;
  }

  function close() {
    if (enabled) battingFeedback.active=false;
    if (savedPractice) restorePractice();
    if (typeof selectBattingProfile === "function" && !isPitching && !pendingPitch && !ball.inPitch) selectBattingProfile(defaultBattingTuning);
    enabled=false; stopped=false; stopRequest=false; cursor=-1; speed=0; stopAt=-1;
    pitch=null; closest=null; frames=[]; raster=[]; history=[]; results=[];
    cachedHeat=null; pendingTest=null; alternate=null;
    if (mounted) {resetPanel();resetComparisons();}
  }

  // Privileged input is scoped to one explicit practice delivery.
  function pitchInput(options) {
    return (trial || recording()) && pendingTest && options.analyzerInput === pendingTest ? pendingTest : null;
  }

  function seedRandom(seed) {
    let state=seed>>>0;
    const next=() => ((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
    next.fork=()=>seedRandom(state);
    return next;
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
    if (settings.course==="insideEdge"||settings.course==="outsideEdge") {
      const sign=settings.course==="insideEdge"?side:-side;
      let lo=0,hi=Math.abs(plateEdge-field.plateX)+radius*3;
      for(let i=0;i<32;i++){
        const mid=(lo+hi)/2;
        if(isBallTouchingHomePlate(field.plateX+sign*mid,field.plateY,radius))lo=mid;else hi=mid;
      }
      return field.plateX+sign*(lo+radius*2*settings.offset);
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
      if(settings.comparePractice)pitcher.x=clamp(settings.pitcherX,pitcher.minX,pitcher.maxX);
      startPitch(settings.pitchType,{ targetX, targetSpread:settings.exact?0:undefined, lockTarget:settings.exact, analyzerInput:settings });
    } finally { pendingTest=null; }
  }

  let priorImpact=false,priorStrike=false;
  function runTrial(settings) {
    if (mounted && !worker) throw new Error("解析専用の実行環境が必要です");
    const oldRandom=Math.random;
    Math.random=seedRandom(settings.seed);
    try {
      priorImpact=worker && settings.impactVersion==="4-F.2";
      priorStrike=worker && settings.impactVersion==="4-F.3";
      if(worker)audioSettings.bgm=audioSettings.soundEffects=false;
      startGame("practice");
      enabled=!!settings.observe; trial=true;
      gameClock.sampled=10000;
      inputLockedUntil=0;
      setupDelivery(settings);
      const initialPlate=ball.plateTime;
      const trace=[];
      let requested=false, inside=0, actualStart=null;
      // Include the wind-up and post-plate miss window even for 40 km/h at 5 ms.
      for(let n=1;n<=Math.ceil(6500/(settings.dt||tickMs))&&(isPitching||pendingPitch);n++){
        gameClock.sampled=10000+n*(settings.dt||tickMs);
        const time=gameNow();
        // Position after release as pitch radius affects the movement bounds.
        if (ball.inPitch && settings.position!=="current") Object.assign(batter,batterPosition(settings.position));
        if (!requested && ball.inPitch && settings.method!=="take" && time>=initialPlate+settings.delay) {
          requested=true;
          if (settings.method==="bunt") {keysDown.add("3");startBuntStance(time);}
          else if(settings.impactVersion) startSwing(initialPlate+settings.delay,settings.method,playerSwingProfile(settings.method));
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
      if(isPitching||pendingPitch)throw new Error("投球が完了しませんでした");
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
      priorImpact=priorStrike=false;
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
  const chartNames=["タイミングと打球品質","タイミングと芯","球速と入力時間幅","接触進行度","判定線上の芯評価","内角位置と死球率","タイミングと打球方向","ゾーン距離率と品質","スイング中のバット速度",
    "旧・新の評価曲線","ミート別の芯の幅","接触位置と端点集中","丸める前の投影位置","最終打球品質の分布","コース別の芯の割合","入力時刻と芯の評価","部位別の速度と角度","入力時刻と接触時刻","入力のずれとタイミング評価"];
  // Store a compact snapshot per pitch. Update a pending field foul in place.
  const easeNames = {
    current:"4-D.3.5（F7）", A:"A 球速重視", B:"B スイング重視", C:"C 好打重視",
    D:"D 総合調整（標準）", E:"E さらに易しい", previous:"4-D.3（参考）"
  };
  const easeCourses = {
    middle140:"中央 140", middle:"中央 150", middle160:"中央 160",
    inner:"内角 150", inner160:"内角 160", edge150:"外角端 150", edge160:"外角端 160",
    cross150:"外角クロス 150", cross:"外角クロス 160", away:"外角変化球", slow:"遅い変化球",
    tempo:"ランダム・緩急", sides:"ランダム・内外", random:"ランダム・全種"
  };
  const comparisons = Object.fromEntries(Object.keys(easeNames).map(k=>[k,[]]));
  let comparisonRow=null;
  function resetComparisons(){
    for(const rows of Object.values(comparisons))rows.length=0;
    comparisonRow=null;
    if(ui.easeMode){
      ui.easeMode.value="D";
      ui.repeatPitch.checked=false;
      ui.easeMessage.textContent="選手・左右・シードは「投球の再現・自動計測」と共通。初期位置から操作します。";
    }
    drawComparisons();
  }

  function drawComparisons(){
    if(!ui.easeReport || typeof battingProfiles==="undefined")return;
    const selected=ui.easeMode.value, p=battingProfiles[selected];
    ui.easeInfo.textContent="実球速 "+(100*p.speed).toFixed(1).replace(/\.0$/,"")+"%　スイング "+Math.round(100*p.swing)+
      "% ／ "+swingTimeAtProgress(.56,swingState.duration,p).toFixed(1)+" ms\n黄色ゾーン "+({old:"旧評価",normal:"標準緩和",strong:"強め"}[p.zone]);
    const values=rows=>{
      const n=rows.length,sw=rows.filter(r=>r.swung),hits=sw.filter(r=>r.hit),strikes=sw.filter(r=>r.strike);
      const rate=(v,d=sw.length)=>d?(100*v/d).toFixed(1)+"%":"—";
      const mean=(key,digits)=>{
        const a=rows.map(r=>r[key]).filter(Number.isFinite);
        return a.length?(a.reduce((x,y)=>x+y,0)/a.length).toFixed(digits):"—";
      };
      const times=sw.filter(r=>Number.isFinite(r.error)), fouls=hits.filter(r=>r.foul).length;
      const normal=hits.filter(r=>r.normal).length, regions=hits.filter(r=>r.region);
      const region=k=>rate(regions.filter(r=>r.region===k).length,regions.length);
      return [n,rate(sw.length-hits.length),rate(hits.length-fouls),rate(hits.filter(r=>!r.foul&&r.q>=.7).length),
        mean("q",3),mean("error",1),n-sw.length,sw.length,sw.length-hits.length,
        rate(strikes.filter(r=>!r.hit).length,strikes.length),rate(hits.length),rate(normal),rate(hits.length-normal),rate(fouls),
        region("core"),region("root"),region("tip"),mean("abs",1),rate(times.filter(r=>r.error>justMs).length,times.length),
        rate(times.filter(r=>r.error< -justMs).length,times.length),mean("velocity",1),
        rate(hits.filter(r=>r.rank==="PERFECT!").length),rate(hits.filter(r=>["PERFECT!","GREAT!"].includes(r.rank)).length)];
    };
    const labels=["球","空振率","フェア","強打","Q","差ms","見送り","振数","空振数","ストライク空振率","接触","通常","救済","ファウル","芯","根元","先端","絶対差ms","遅れ","早振り","初速km/h","PERFECT","GREAT以上"];
    const table=(el,cols)=>el.innerHTML='<thead><tr><th>方式</th>'+cols.map(i=>'<th>'+labels[i]+'</th>').join("")+'</tr></thead><tbody>'+
      Object.entries(comparisons).map(([k,rows])=>{
        const stats=values(rows);
        return '<tr class="'+(k===selected?'ba-selected':'')+'"><th>'+({current:"F7",previous:"4-D.3"}[k]||k)+'</th>'+
          cols.map(i=>'<td>'+stats[i]+'</td>').join("")+'</tr>';
      }).join("")+'</tbody>';
    table(ui.easeReport,[0,1,2,3,4,5]);
    table(ui.easeDetail,labels.map((_,i)=>i));
  }

  function recordComparison(){
    if(trial || !pitch || pitch.mode!=="stage4"||!pitch.test?.comparePractice)return;
    const c=pitch.contact, error=c?.swingTiming?.error;
    comparisonRow={swung:!!c||swingState.didSwingThisPitch,hit:!!c,
      strike:c ? c.swingTiming?.edge<=0 : ball.touchedPlate||isBallInStrikeZone(),
      normal:!!c&&!(c.contactRescueUse>0||c.edgeExtendedUse>0),
      foul:pitch.result.kind==="foul",q:pitch.unified?.quality,error,abs:Math.abs(error),
      region:c?.evaluation?.region,rank:pitch.display?.grade?.rank};
    comparisons[pitch.ease].push(comparisonRow);
    drawComparisons();
  }

  function comparisonDelivery(settings){
    const side=settings.side||activeBatterSide, sign=side==="R"?1:-1;
    let key=ui.easeCourse.value;
    const pool={tempo:["middle160","slow"],sides:["inner","edge150"],random:Object.keys(easeCourses).slice(0,11)}[key];
    if(pool){
      // Independent pitch index per preset. Never seed the subsequent hit or defense.
      const seed=(settings.seed+Math.imul(0x9e3779b9,comparisons[ui.easeMode.value].length))>>>0;
      key=pool[Math.floor(seedRandom(seed)()*pool.length)];
      settings={...settings,seed};
    }
    const slow=key==="slow", cross=key.startsWith("cross"), curve=key==="away"?sign:slow?-sign:0;
    const x=slow?99:key.startsWith("inner")?-43:key.startsWith("middle")||curve?0:51.889313387696;
    return {...settings,mode:"stage4",comparePractice:true,difficulty:ui.easeMode.value,exact:true,position:"initial",
      course:"x",targetX:field.plateX+sign*x,pitcherX:field.plateX+(cross?-86*sign:0),
      pitchType:slow?"slow":"normal",speed:slow?105:key==="middle140"?140:key.endsWith("160")||key==="cross"?160:150,
      curve,breakRating:curve?4:settings.breakRating};
  }

  function mount() {
    if (!mounted || worker) return;
    ui.open=byId("battingAnalyzerToggle");
    ui.panel=byId("battingAnalyzerPanel");
    if(!ui.open||!ui.panel||worker)return;
    ui.panel.innerHTML=
      '<header><div><small>BATTING ANALYZER</small><h2>打撃解析</h2></div><button data-action="close">閉じる</button></header>'+
      '<div class="ba-tools"><label>表示 <select data-ui="preset">'+setOptions(presets.map(p=>p[0]),presets.map((_,i)=>i))+'</select></label>'+
      '<label>配置 <select data-ui="dock"><option value="side">サイドバー</option><option value="below">画面下</option></select></label></div>'+
      '<details data-ui="impactPanel"><summary>同一入力の比較　4-F.4</summary>'+
      '<p>「投球の再現・自動計測」の条件を使用。60Hz・手動応答・投球目標固定。「現在」は初期位置で比較します。</p>'+
      '<div class="ba-settings">'+
      '<label>比較する版<select data-ui="impactVersions"><option value="current">4-F.3 ／ 4-F.4</option><option value="past">4-F.2 ／ 4-F.3</option></select></label>'+
      number("inputMs","到達予定からの入力差 ms",-96.2,-400,0,.1)+'</div>'+
      '<button data-action="impactPair">2方式を独立に計測</button><p data-ui="impactStatus" role="status"></p>'+
      '<div class="ba-scroll"><table class="ba-comparison" data-ui="impactTable"></table></div></details>'+
      '<details data-ui="rewardPanel"><summary>好ミートの打球比較　4-F.2各案（同じ接触）</summary>'+
      '<div class="ba-tools"><label>次の比較 <select data-ui="rewardMode">'+setOptions(Object.values(rewardNames),Object.keys(rewardNames))+'</select></label><b>対 正式版</b></div>'+
      '<div class="ba-scroll"><table class="ba-comparison" data-ui="rewardReport"></table></div>'+
      '<p data-ui="rewardMessage"></p></details>'+
      '<details data-ui="ease"><summary>打ち比べ　4-D.3.6</summary>'+
      '<div class="ba-tools"><label>次球 <select data-ui="easeMode">'+setOptions(Object.values(easeNames),Object.keys(easeNames))+'</select></label>'+
      '<select aria-label="比較用コース" data-ui="easeCourse">'+setOptions(Object.values(easeCourses),Object.keys(easeCourses))+'</select></div>'+
      '<p class="ba-profile" data-ui="easeInfo"></p><div class="ba-tools"><button data-action="comparePitch">比較球を投げる</button>'+
      '<label><input type="checkbox" data-ui="repeatPitch">連続</label><button data-action="clearOne">選択分を消去</button><button data-action="clearScores">全消去</button></div>'+
      '<p data-ui="easeMessage"></p><div class="ba-scroll"><table class="ba-comparison" data-ui="easeReport"></table></div>'+
      '<details><summary>詳細成績・集計方法</summary><div class="ba-scroll"><table class="ba-comparison" data-ui="easeDetail"></table></div>'+
      '<p>比較球のみ。率は振数比。ストライクは該当振数比（接触時は接触軌道から推定）。部位と時間は判定できた接触のみ。±'+justMs+'ms超を早振り・遅れ、フェアでQ≧0.70を強打。初速はフェアのみ。</p></details></details>'+
      '<div class="ba-sweet"><div class="ba-tools"><label>判定 <select data-ui="mode" data-setting="mode">'+
      setOptions(["第4-B段階 打球弾道","弾道比較（第4-A／第4-B）","第4-A段階 際どいコース","第3段階／第4-A段階 比較","第3段階 ゾーン・タイミング","第2段階 3領域","旧方式","同一入力比較（旧・第2段階）"],["stage4","compareArc","classic4","compare4","zoneTiming","threeRegion","legacy","compare"])+'</select></label>'+
      '<label>表示線 <select data-ui="lines">'+setOptions(["重ね合わせ","新のみ","旧のみ"],["both","threeRegion","legacy"])+'</select></label></div>'+
      '<div class="ba-tools">'+number("meet","ミート",0,0,40,.1)+'<span>0＝選手値 ・ 判定は次の投球から</span></div>'+
      '<div class="ba-range" data-ui="bar"><i></i><b></b><i></i><em hidden></em></div><div class="ba-legend" data-ui="legend"></div>'+
      '<div class="ba-note">白破線＝仮想バット　水色＝判定線　赤＝旧芯<br>白十字＝球　黄＝新評価点　中空＝投影前後の差</div></div>'+
      '<details data-ui="overlayOptions"><summary>表示項目と自動停止</summary><fieldset><legend>重ね表示</legend>'+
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
      '<div data-ui="pair" class="ba-pair"></div>'+
      '<dl data-ui="metrics" class="ba-metrics"></dl>'+
      '<details><summary>投球の再現・自動計測</summary><p>解析用の一時条件。練習中の選手設定と分けて扱います。</p><div class="ba-settings">'+
      choices("pitcherId","投手",[],[])+choices("batterId","打者",[],[])+
      choices("throws","投手左右",["選手設定","右","左"],["","R","L"])+choices("side","打席",["現在","右","左"],["","R","L"])+
      choices("pitchType","球種",["制球","遅い球","速球","決め球"],["normal","slow","fast","special"])+
      number("speed","球速 km/h（0＝選手）",0,0,200)+number("breakRating","左右変化能力（0＝選手）",0,0,40)+
      choices("curve","変化入力",["なし","左","右"],[0,-1,1])+
      choices("course","コース",["真ん中","内角","外角","内角境界からの差","外角境界からの差","任意の横座標"],["middle","inside","outside","insideEdge","outsideEdge","x"])+
      number("offset","境界から外へ（球数）",1,-2,3,.025)+number("targetX","横座標",640,0,1280)+
      choices("position","立ち位置",["現在","標準初期／中央","CPU初期","プレート寄り","外側","投手寄り","捕手寄り"],["current","initial","cpu","near","away","front","back"])+
      number("power","パワー（0＝選手）",0,0,40)+
      choices("method","打ち方",["強振","弱振","ゴロ","バント","見送り"],["strong","weak","grounder","bunt","take"])+
      number("seed","乱数シード",820001,0,4294967295)+number("reps","シード数",1,1,8)+
      '<label><input data-setting="exact" type="checkbox" checked>狙いの誤差を固定</label></div>'+
      '<div class="ba-tools"><button data-action="deliver">設定で投球／再現</button><button data-action="zones">第2・第3段階比較</button><button data-action="paired">旧・第2段階比較</button><button data-action="sweep">タイミング走査</button><button data-action="speeds">球速比較</button><button data-action="meet">ミート比較</button><button data-action="hbp">内角・死球</button><button data-action="curve">変化球比較</button><button data-action="cancel">中断</button></div>'+
      '<p data-ui="testStatus" role="status">未計測</p></details>'+
      '<details data-ui="report"><summary>グラフと出力</summary>'+
      '<div class="ba-tools"><label>指標 <select data-ui="chart">'+setOptions(chartNames,chartNames.map((_,i)=>i))+'</select></label>'+
      '<label>出力範囲 <select data-ui="scope">'+setOptions(["現在の投球","直近の投球履歴","自動テストと集計"],["current","history","tests"])+'</select></label>'+
      '<button data-action="csv">CSV</button><button data-action="json">JSON</button><button data-action="png">PNG</button></div>'+
      '<div data-ui="zoneSummary" class="ba-pair"></div><canvas data-ui="chartCanvas" width="640" height="340" aria-label="計測グラフ"></canvas><p data-ui="chartInfo"></p><div data-ui="selection" class="ba-pair"></div></details>'+
      '<details><summary>操作方法</summary><p>F8で解析を切替。停止・記録再生中はSpaceで再生し、← →でコマ送り、Shift併用で5コマ移動。ライブ中はいつもの打撃操作で打てます。</p></details>';
    for (const node of ui.panel.querySelectorAll("[data-ui]")) ui[node.dataset.ui]=node;
    ui.meet=ui.panel.querySelector('[data-setting="meet"]');
    ui.meet.addEventListener("input",()=>{if(ui.report.open)chart();});
    ui.chart.addEventListener("change", chart);
    ui.chartCanvas.addEventListener("click", chartPick);
    resetComparisons();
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
      if(key==="easeMode")drawComparisons();
      if(key==="preset"){
        shown.clear(); presets[Number(ui.preset.value)][1].forEach(k=>shown.add(k)); syncChecks();
        if (ui.preset.value==="6") ui.overlayOptions.open=true;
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
    battingFeedback.active=false;
    enabled=true;
    ui.panel.hidden=false;
    ui.open.setAttribute("aria-expanded","true");
    drawComparisons();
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
    if (action==="clearScores" || action==="clearOne") {
      if(isPitching||pendingPitch||ball.active)return;
      const selected=ui.easeMode.value;
      for(const [k,rows] of Object.entries(comparisons))if(action==="clearScores"||k===selected)rows.length=0;
      comparisonRow=null;
      drawComparisons();
      ui.easeMessage.textContent=(action==="clearScores"?"全方式":easeNames[selected])+"の集計をリセットしました。";
      return;
    }
    const comparing=action==="comparePitch";
    if (action==="deliver" || comparing) {
      if(gamePhase!=="playing"||isPitching||pendingPitch||ball.active||isInputLocked()||pauseMenuState.active){
        (comparing?ui.easeMessage:ui.testStatus).textContent="投球と打球処理が終わってから操作してください。"; return;
      }
      resume();
      const settings=comparing?comparisonDelivery(settingsFromPanel()):settingsFromPanel(), original=Math.random;
      if (!savedPractice) savedPractice={pitcherX:pitcher.x,practiceActiveBatter,practiceActivePitcher,practicePitcherControl,activeBatter,activePitcher,
        activeBatterSide,defenseControlMode};
      Math.random=seedRandom(settings.seed);
      try {setupDelivery(settings);}
      finally {Math.random=original;}
      document.activeElement?.blur();
      if(comparing)ui.easeMessage.textContent=easeNames[settings.difficulty]+" で投球。方式の変更は次球から反映します。";
      else ui.testStatus.textContent="固定条件の投球を開始しました。";
      return;
    }
    if (["zones","paired","sweep","speeds","meet","hbp","curve"].includes(action)) { startTest(action);return;}
    if (action==="impactPair") {startTest(action);return;}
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
    const key=JSON.stringify([f.zone,f.ball.radius,f.continuousZone]);
    if(cachedHeat?.key===key)return cachedHeat;
    const heat=document.createElement("canvas");heat.width=heat.height=80;
    const hc=heat.getContext("2d");
    const units=4, x=f.center.x-units*40, y=f.center.y-units*40;
    const palette=["#ffff4866","#ffd33955","#ff9f3855","#ff6c4550","#cb6dff40"];
    for(let j=0;j<80;j++)for(let i=0;i<80;i++){
      const px=x+(i+.5)*units, py=y+(j+.5)*units;
      const rate=zoneDistanceRateForPoints(px,py,f.ball.radius,f.zone,f.center,f.marker,f.continuousZone);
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
    const old=ui.lines.value!=="threeRegion", modern=ui.lines.value!=="legacy"&&!f.bunt;
    if(shown.has("sweet")&&modern){
      const axis=sweetSpotAxis(f.full,f.hitter.side);
      const {start,end}=sweetSpotBounds(previewMeet(f));
      const p=t=>lerpPoint(axis,t);
      line(c,p(0),p(1),"#061733",10);
      for(const [a,b,color] of [[0,start,"#4295ff"],[start,end,"#63ff9b"],[end,1,"#ff9e43"]]){
        line(c,p(a),p(b),color,7);
      }
      for(const t of [start,end])dot(c,p(t),col.white,2.5);
    }
    if(shown.has("sweet")&&old){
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
        if(old&&shown.has("sweet")){
          const proj=m.oldProjection;
          line(c,proj.before,proj.after,col.red,2,[3,3]);
          dot(c,proj.before,col.red,4);dot(c,proj.before,"#101e3d",2);
        }
        dot(c,m.nearest,col.blue,4);
        if(modern&&m.newProjection&&shown.has("sweet")){
          const proj=m.newProjection;
          line(c,p,proj.before,col.white,1.6,[4,3]);
          line(c,proj.before,proj.after,col.yellow,2,[3,3]);
          dot(c,proj.before,col.yellow,5);dot(c,proj.before,"#101e3d",3);
          dot(c,proj.after,"#101e3d",6);dot(c,proj.after,col.yellow,4);
        }
      }
    }
    c.restore();
  }

  const value = (n,d=1) => Number.isFinite(n)?n.toFixed(d):"—";
  const percent = n => Number.isFinite(n)?value(n*100)+"%":"—";
  let metricsKey="";
  let lastPair;
  function previewMeet(f) {
    // Only the preview changes whilst paused. Never rewrite a recorded sample.
    const actual=f.meet??getEffectiveBatterMeet();
    const selected=ui.meet.valueAsNumber;
    return selected>0 ? selected+actual-(pitch?.batter.meet??activeBatter.meet) : actual;
  }

  function updateBand(f) {
    const m=f.metrics??pitch?.contact, bar=ui.bar;
    const {start,end}=sweetSpotBounds(previewMeet(f));
    bar.style.gridTemplateColumns=[start,end-start,1-end].map(t=>t+"fr").join(" ");
    const marker=bar.lastElementChild;
    marker.hidden=!m?.isContact||!m.newProjection;
    if(!marker.hidden)marker.style.left=percent(m.newProjection.t);
    bar.hidden=f.bunt||ui.lines.value==="legacy";
    ui.legend.textContent=f.bunt?"バント専用判定":bar.hidden?"旧方式の中心　判定線の68%":
      "根元　｜　芯 "+percent(start)+" 〜 "+percent(end)+"　｜　先端"+
      (m?.evaluation&&Math.abs(m.evaluation.meet-previewMeet(f))>.001?"（幅のプレビュー）":"");
  }

  function pairTable(host,p) {
    host.replaceChildren();
    if(!["compare","compare4","compareArc"].includes(p?.mode)||!p.result)return;
    if(!p.comparison) {
      host.textContent=p.contact?"バント専用判定 ・ 新旧共通":"接触なし ・ 新旧共通　"+p.result.label;
      return;
    }
    const m=p.contact,{qualityPaired,flightNote}=p.comparison;
    const zones=p.mode==="compare4",arc=p.mode==="compareArc";
    const a=arc?p.comparison.stage4:p.comparison.stage3??p.comparison.legacy;
    const b=arc?p.comparison.stage4b:p.comparison.stage4??p.comparison.threeRegion;
    const rows=[],add=(label,x,y=x,format=percent,delta=true)=>{
      const diff=Number.isFinite(x)&&Number.isFinite(y)&&delta?y-x:null;
      rows.push([label,format(x),format(y),diff===null?"—":(diff>0?"+":"")+format(diff)]);
    };
    add("接触","あり","あり",String);
    add("進行",m.progress);
    add("時差 ms",m.timeDiff,m.timeDiff,n=>value(n));
    if(zones){
      const side=(m.x-field.plateX)*(p.batter.side==="R"?1:-1);
      add("接触コース",Math.abs(side)<ball.radius?"中央":side<0?"内角":"外角",undefined,String);
      add("境界差（球）",a.edge,b.edge,n=>value(n,3));
      add("タイミング",m.timingScore);
      add("黄色ゾーン",m.zoneScore);
      for(const [label,key] of [["緩和量","relief"],["残るゾーン損失","zoneLoss"],["ゾーン上限","zoneCap"],["初期倍率","initialScale"],["最終倍率","finalScale"]])
        add(label,a[key],b[key]);
    }else if(arc){
      add("ミート",p.batter.meet,undefined,String,false);
      add("パワー",p.batter.power,undefined,String,false);
      add("タイミング",m.timingScore);
      add("黄色ゾーン",m.zoneScore);
    }else{
      add("線上位置",m.oldProjection.t,m.newProjection.t,percent,false);
      add("丸める前",m.oldProjection.raw,m.newProjection.raw,percent,false);
    }
    add("接触の深さD",m.barrelScore);
    add("ゾーン距離",m.zoneDistanceRate/100);
    add("部位",zones||arc?m.impact.label:"一点基準",m.impact.label,String);
    for(const [label,key] of [["芯の評価","sweet"],["表示値","display"],["接触品質","initial"],["従来の表示総合","total"],["内部総合","internal"],["最終品質","quality"]])
      add(label,a[key],b[key],percent,key!=="quality"||qualityPaired);
    for(const [label,key] of [["速度 km/h","exitSpeedKmh"],["角度 °","launchAngleDegrees"],["飛距離 m","flightDistanceMeters"]])
      add(label,a.flight?.[key],b.flight?.[key],n=>value(n),false);
    if(arc){
      add("弾道",trajectoryLabel(a.flight),trajectoryLabel(b.flight),String);
      add("持ち上げ",a.flight?.liftGrade,b.flight?.liftGrade);
      add("最高高度 m",a.flight?.maxHeightMeters,b.flight?.maxHeightMeters,n=>value(n,1));
      add("到達時間 秒",a.flight?.ballTime,b.flight?.ballTime,n=>value(n,2));
    }
    const deg=r=>{const d=r.flight?.direction??r.direction;return Math.atan2(d.x,-d.y)*180/Math.PI;};
    add("方向 °",deg(a),deg(b),n=>value(n),false);
    add("打球",a.label,b.label,String);
    add("初期ファウル",a.foul,b.foul,v=>v?"あり":"なし");
    if(p.fieldFoul)add("守備移行後","—","ファウル",String);
    const table=document.createElement("table");
    const title=table.createCaption();
    title.textContent="同一サンプル　"+value(m.sampleTime-p.start)+" ms";
    for(const cells of [arc?["項目","第4-A","第4-B","差"]:zones?["項目","第3","第4-A","差"]:["項目","旧","新","差"],...rows]){
      const row=table.insertRow();
      for(const text of cells)row.insertCell().textContent=text;
    }
    const note=document.createElement("p");
    note.textContent=(arc?"差は第4-B−第4-A。旧弾道は守備を行わない予測。安打・アウトは未判定。":zones?"境界差は接触時の速度から推定。＋は外。差は第4-A−第3。":"位置は各線の比率。差は新−旧（%はポイント）。")+
      (qualityPaired?"":"最終品質は乱数不一致または早期ファウルのため参考値。")+flightNote;
    host.append(table,note);
  }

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
      ["基準角度／判定進行上限",clock(swing?.time+swingTimeAtProgress(.62,swing?.duration))+" ／ "+clock(swing?.time+swingTimeAtProgress(maxRegularSwingContactProgress,swing?.duration))],
      ["判定／表示の進行",percent(f.progress)+" ／ "+percent(f.spriteProgress)],
      ["判定バット",value(length(f.bat))+" ／ "+value(length(f.full))+"　"+value(angle(f.bat)*180/Math.PI)+"°"],
      ["素材・描画位置",f.sprite?"PNG "+f.sprite.index+"　描画線 "+value(length(f.sprite.line)):"停止画・代替姿勢 "+f.pose],
      ["旧芯の位置（判定／元）","68.0% ／ "+percent(along(f.sweet,f.full))],
      ["旧芯の半幅（表示／評価）",percent(f.visualWidth)+" ／ "+percent(f.scoreWidth)],
      ["狙い／実通過 X",value(pitch?.delivery.intendedX)+" ／ "+value(pitch?.crossingX??pass?.x)],
      ["判定境界の静的横余裕",value(staticGap)+" 座標 ／ "+value(staticGap/(2*radius),2)+" 球"],
      ["打者／球半径",value(f.hitter.x)+", "+value(f.hitter.y)+" ／ "+value(radius)]
    ];
    const c=pitch?.contact, d=pitch?.display;
    const spray=pitch?.spray, flightDir=pitch?.flight?.direction;
    if(spray && c && flightDir){
      const deg=v=>Math.atan2(v.x,-v.y)*180/Math.PI;
      const final=deg(flightDir), before=pitch.result?.direction;
      const lane=final< -32?"左翼":final< -11?"左中間":final<11?"中堅":final<32?"右中間":"右翼";
      const degrees=(...a)=>a.map(n=>value(n,2)+"°").join(" ／ ");
      const foul=pitch.fieldFoul||pitch.result?.kind==="foul";
      rows.splice(2,0,
        ["方向（左－・右＋）", (foul?"ファウル":lane+"・フェア")+" ／ "+trajectoryLabel(pitch.flight)],
        ["基本 → 初期 → 最終",degrees(spray.base,spray.initial,final)],
        ["方向乱数・回転 ／ 芯倍率",degrees(spray.drift,spray.turn)+"　×"+value(spray.scale,3)+" 適用済"],
        ["生成時の変化 ／ 基本との差",degrees(final-deg(before||flightDir),final-spray.base)]);
    }
    if(c && d) {
      const t=c.swingTiming, relief=t?.relief??0;
      const model=d.drive?"D16":d.drive===false?"従来弾道":p?.isBunt?"バント":pitch.flight?"従来弾道（D16対象外）":"―";
      rows.splice(2,0,
        ["ミート評価 ／ コース",(d.grade?d.grade.rank+" "+d.grade.score:p?.isBunt?"バント":"―")+" ／ "+d.course],
        ["タイミングT ／ 芯S",percent(c.timingScore)+" ／ "+percent(c.sweetSpotScore)],
        ["理想入力 ／ 誤差",clock(t?.crossing-t?.idealLead)+" ／ "+value(t?.error,2)+" ms"],
        ["接触確定 ／ 進行",clock(d.confirmed)+" ／ "+percent(c.progress)],
        ["芯の判定軸上の位置",percent(c.impact?.t)],
        ["接触の深さD（バット判定線との近さ）",percent(c.barrelScore)+"　判定確定時のボール中心と判定線の近さです。低くても操作の失敗とは限りません。"],
        ["実距離 ／ effectiveBatDistance",value(c.nearest.distance,3)+" ／ "+value(d.effective,3)],
        ["自然範囲 ／ 接触可能範囲 ／ 救済使用",value(c.naturalContactRange)+" ／ "+value(c.contactRange)+" ／ "+percent(c.contactRescueUse)],
        ["黄色Z ／ 補正後Z′ ／ 補正量",[c.zoneScore,c.zoneScore+relief,relief].map(n=>value(n,5)).join(" ／ ")],
        ["判定境界の推定距離（＋は外）",value(t?.edge,3)+" 球"],
        ["初期品質 ／ 内部総合",value(c.quality,4)+" ／ "+value(q?.feedbackScore,4)],
        ["従来の表示総合 ／ 最終品質Q",value(d.legacy,4)+" ／ "+value(q?.quality,4)],
        ["liftTransfer ／ liftGrade",value(d.transfer,4)+" ／ "+value(d.liftGrade,4)],
        ["D16適用度 ／ 採用方式",percent(d.solid)+" ／ "+model],
        ["打球方向",d.direction||"―"]);
    }
    const course=c?.swingTiming?.course;
    if(course){
      const {dx,w,f,tc,tq,gb,gz,outside,late}=course;
      const lane=Math.abs(dx)<.01?"中央":dx<0?"内角":"外角";
      const match=gz>gb?(dx<0?"引っ張り適合":"流し打ち適合"):"時間条件の追加なし";
      rows.push(
        ["コース適合 ／ 時間差",lane+" "+value(dx,2)+" ／ "+value(c.swingTiming.error,2)+" ms　"+match],
        ["基本 Tb ／ 適方向 Tc ／ 品質 Tq",[c.timingScore,tc,tq].map(n=>value(n,4)).join(" ／ ")],
        ["時間幅 W ／ 適合度",value(w,2)+" ms ／ "+percent(f)],
        ["ゾーン時間条件 G → Gz",value(gb,4)+" → "+value(gz,4)],
        ["境界外 ／ 時間差の残存率",percent(outside)+" ／ "+percent(late)]);
    }
    if(m)rows.push(
      [m.isContact?"採用サンプル":"最接近サンプル",clock(m.sampleTime)+"（補間 "+percent(m.fraction)+"、進行 "+percent(m.progress)+"）"],
      ["ボール中心／最近接点",value(m.x)+", "+value(m.y)+" ／ "+value(m.nearest.x)+", "+value(m.nearest.y)],
      ["距離／通常範囲／救済込み",[m.nearest.distance,m.naturalContactRange,m.contactRange].map(n=>value(n)).join(" ／ ")],
      ["判定線上の位置／救済使用",percent(m.nearest.t)+" ／ "+percent(m.contactRescueUse)],
      ["芯／表示用の芯",percent(m.sweetSpotScore)+" ／ "+percent(m.practicalSweet)],
      ["旧芯までの線上距離",value(Math.abs(m.nearest.t-.68)*m.batLength)],
      ...(m.swingTiming ? [
        ["入力のずれ／評価",value(m.timeDiff)+" ms ／ "+percent(m.timingScore)],
        ["初めて届いた時刻／採用時刻",value(m.firstReachMs)+" ／ "+value(m.contactMs)+" ms"],
        ["基準入力／接触点（本塁比）",value(-m.swingTiming.idealLead)+" ／ "+value(m.sampleTime-m.swingTiming.crossing)+" ms"]
      ] : [["タイミング評価／実判定時差",percent(m.timingScore)+" ／ "+value(m.relativeTime)+" ms"]]),
      ["接触の深さD／ゾーン距離率",percent(m.barrelScore)+" ／ "+value(m.zoneDistanceRate)+"%"],
      ["ゾーン評価／中心加点",percent(m.zoneScore)+" ／ "+value(m.zoneCenterBonus,3)],
      ["接触品質（補正前／後）",value(m.rawQuality,3)+" ／ "+percent(m.quality)],
      ["減点（見極め／端／芯／球威）",[m.chasePenalty,m.edgePenalty,m.sweetSpotPenalty,m.stuffPenalty].map(n=>value(n,3)).join(" ／ ")],
      ["接触点速度／角速度（参考）",value(m.speed.point,0)+" 座標/秒 ／ "+value(m.speed.angular)+" rad/s"],
      ["先端／芯の速度（参考）",value(m.speed.tip,0)+" ／ "+value(m.speed.sweet,0)+" 座標/秒"],
      ["接触点の最大速度比（参考）",percent(m.speed.peakRatio)]
    );
    if(m?.newProjection) {
      for(const [label,p] of [["旧",m.oldProjection],["新",m.newProjection]])rows.push(
        [label+" 投影 → 線上",percent(p.raw)+" → "+percent(p.t)],
        [label+" 超過（符号付き）",value(p.units)+" 座標 ／ "+value(p.diameters,2)+" 球"],
        [label+" 線までの垂直距離",value(p.perpendicular)+" 座標"]);
      rows.push(["新 評価位置",m.evaluation.label+" "+percent(m.evaluation.score)+" ／ 有効ミート "+value(m.evaluation.meet)]);
    }
    if(b)rows.push(["身体接触",b.region+"（最寄り辺） ／ "+value(b.distance)+" ／ 接触量 "+value(b.overlap)],
      ["身体接触の分岐",({strike:"ストライク相当の軌道",swing:"スイングが成立済み",hbp:"見送り・ストライク相当なし"})[b.reason]]);
    if(q)rows.push(["打球品質の基礎／倍率／乱数",[q.rawQuality,q.zoneQualityScale,q.qualityRoll].map(n=>value(n,3)).join(" ／ ")],
      ["最終品質Q／内部総合",percent(q.quality)+" ／ "+percent(q.feedbackScore)]);
    if(p)rows.push(["初期角度／速度指標／回転",[p.launchAngle,p.exitVelocity,p.spin].map(n=>value(n,2)).join(" ／ ")],
      ["方向ベクトル",value(pitch.result.direction?.x,3)+", "+value(pitch.result.direction?.y,3)]);
    if(pitch?.flight) rows.push(["打球軌道／飛距離表示",trajectoryLabel(pitch.flight)+" ／ "+
      value(pitch.flight.flightDistanceMeters)+" m"],["表示用の打球速度／角度",value(pitch.flight.exitSpeedKmh)+" km/h ／ "+
      value(pitch.flight.launchAngleDegrees)+"°"],
      ["最高高度／滞空時間",value(pitch.flight.maxHeightMeters,1)+" m ／ "+value(pitch.flight.ballTime,2)+" 秒"],
      ["持ち上げ評価／品質Q",percent(pitch.flight.liftGrade)+" ／ "+percent(pitch.unified?.quality)],
      ["ミート／パワー",pitch.batter.meet+" ／ "+pitch.batter.power]);
    if(pitch?.final) rows.push(["プレー終了時",pitch.final.message]);
    const next=JSON.stringify(rows);
    if(next===metricsKey)return;
    metricsKey=next;
    ui.metrics.replaceChildren();
    for(const [label,detail] of rows){
      const dt=document.createElement("dt"),dd=document.createElement("dd");
      dt.textContent=label;dd.textContent=detail;ui.metrics.append(dt,dd);
      if(label==="基本 → 初期 → 最終"){
        const plot=ui.sprayPlot??=document.createElement("canvas");
        if(plot.width!==220){plot.width=220;plot.height=98;}
        plot.style.cssText="display:block;width:100%;max-width:220px;background:#103645;border-radius:6px";
        plot.setAttribute("aria-label","点線は基本方向、黄色は実際の方向");
        const g=plot.getContext("2d");
        g.setTransform(1,0,0,1,0,0);
        g.clearRect(0,0,220,98);
        g.translate(110,92);g.setLineDash([]);
        const ray=(a,color,w)=>{
          const t=a*Math.PI/180;
          g.beginPath();g.moveTo(0,0);g.lineTo(85*Math.sin(t),-85*Math.cos(t));
          g.strokeStyle=color;g.lineWidth=w;g.stroke();
        };
        for(const a of [-54,0,54])ray(a,"#78a998",1);
        ray(Math.atan2(flightDir.x,-flightDir.y)*180/Math.PI,"#ffe576",3);
        g.setLineDash([4,4]);ray(spray.base,"white",2);
        dd.append(plot,"点線＝基本　黄＝最終");
      }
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
    drawRewardPair();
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
    updateBand(f);
    if(lastPair!==pitch?.result){lastPair=pitch?.result;pairTable(ui.pair,pitch);}
    updateMetrics(f);
    const z=Number(ui.zoom.value), zoom=ui.zoomCanvas;
    zoom.hidden=z===1;
    if(z>1){
      const c=zoom.getContext("2d"),mode=ui.follow.value;
      let point=mode==="ball"&&f.ball.active?f.ball:mode==="bat"?f.sweet:f.metrics?.nearest||f.center;
      if(mode==="contact"&&f.metrics?.newProjection&&ui.lines.value!=="legacy"&&z<=2){
        const s=f.metrics.evaluation.axis;
        const xs=[s.x1,s.x2,f.ball.x,point.x],ys=[s.y1,s.y2,f.ball.y,point.y];
        point={x:(Math.max(...xs)+Math.min(...xs))/2,y:(Math.max(...ys)+Math.min(...ys))/2};
      }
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
        if(kind==="paired"||kind==="zones") {
          for(const [course,label,offset] of [["inside","内角"],["middle","真ん中"],["outside","外角"],
            ["insideEdge","内際",-.025],["outsideEdge","外際",-.025],["insideEdge","内ボール",1],["outsideEdge","外ボール",1]]) {
            // 第3段階は採用時刻も変わるので、同じ入力で投球から別々に再現する。
            if(kind==="zones") {
              for(const mode of ["threeRegion","zoneTiming"])
                push({...common,delay,course,offset,mode},label+(mode==="threeRegion"?" ②":" ③"));
            } else push({...common,delay,course,offset,mode:"compare"},label);
          }
        }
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

  function renderImpactPair(pair,versions) {
    const show=n=>Number.isFinite(n)?String(Math.round(n*1000)/1000):"—";
    const cause={extension:"補助帯",timing:"タイミング",direction:"方向",chance:"追加抽選"};
    const columns=pair.map(({pitch:p,actualDelay})=>{
      const c=p.contact, f=p.flight, g=getSwingExecutionGrade(c);
      const why=p.fieldFoul?"着地・転がり":p.result.kind==="foul"?cause[p.result.profile?.foulCause]||"ファウル":"—";
      const u=p.unified, timing=c?.swingTiming, b=timing?.strike;
      const margin=timing?.edge;
      const zone=Number.isFinite(margin)?(margin<=0?"内 ":"外 ")+show(Math.abs(margin)):"—";
      const route=p.result.profile?.strikeRoute;
      const arc=p.display?.drive?"強打":route?"低弾道へ":p.display?.drive===false?"通常":"—";
      return [show(actualDelay),c?show(c.x)+" / "+show(c.y):"接触なし",show(c?.timeDiff),
        ...[c?.timingScore,c?.sweetSpotScore,c?.zoneScore,c?.barrelScore].map(show),
        g?g.rank+" "+g.score:"—",zone,show(b?.strength),show(b?.weight),
        show(b?.zone??(c?c.zoneScore+(timing?.relief??0):null)),show(b?.fit),show(b?.push),
        ...[b?.initial??c?.quality,u?.feedbackScore,u?.expected,u?.qualityRoll,u?.bonus,
          u?.transferQ,u?.preStrike,u?.quality].map(show),why,arc,show(p.display?.solid),
        show(f?.exitSpeedKmh),show(f?.launchAngleDegrees),show(f?.flightDistanceMeters),
        show(f?.ballTime),p.result.label];
    });
    const labels=["入力 ms","接触 X / Y","誤差 ms","タイミング","芯","黄色","深さ","ミート",
      "本塁余白（球）","ストライク補正","適用強度","補正後の黄色","内外角補正","流し補正",
      "初期品質","内部評価","期待値","乱数差","既存加点","芯の伝達率","安定化前","品質 Q",
      "ファウル","弾道処理","強打の確率","初速 km/h","角度 °","飛距離 m","滞空・到達 秒","種類"];
    ui.impactTable.replaceChildren();
    for (const cells of [["同一入力",...versions],...labels.map((s,i)=>[s,columns[0][i],columns[1][i]])]){
      const row=ui.impactTable.insertRow();
      for(const value of cells)row.insertCell().textContent=value;
    }
    ui.impactStatus.textContent="両方式で投球開始から再計算しました。";
  }

  async function startTest(kind) {
    stopTest();
    const token=generation, s=settingsFromPanel(), pair=kind==="impactPair";
    const versions=ui.impactVersions.value==="past"?["4-F.2","4-F.3"]:["4-F.3","4-F.4"];
    const tasks=pair ? versions.map(impactVersion=>({...s,impactVersion,mode:"stage4",
      position:s.position==="current"?"initial":s.position,observe:true,exact:true,dt:tickMs,delay:s.inputMs})) : matrix(kind,s);
    if(pair) ui.impactStatus.textContent="計測中…";
    const child=document.createElement("iframe");
    child.hidden=true;
    child.title="打撃解析の隔離実行環境";
    iframe=child;
    child.onload=async()=>{
      if(token!==generation)return;
      try{
        const run=child.contentWindow.battingAnalyzer.runTrial;
        if(pair){ renderImpactPair(tasks.map(task=>copy(run(task))),versions);return; }
        results=[];
        ui.zoneSummary.replaceChildren();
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
        if(kind==="paired"||kind==="zones"){
          ui.chart.value=kind==="paired"?"11":"17";
          ui.scope.value="tests";
          if(kind==="zones")zoneReport();
        }
        ui.report.open=true;
        chart();
      }catch(err){
        (pair?ui.impactStatus:ui.testStatus).textContent="計測を停止しました。"+err.message;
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

  function zoneReport() {
    const table=document.createElement("table");
    table.createCaption().textContent="入力 −220〜−120 ms　② 第2段階　③ 第3段階";
    const add=cells=>{
      const tr=table.insertRow();
      for(const text of cells)tr.insertCell().textContent=text;
    };
    add(["コース","接触数","判定ms","ゾーン","タイミング"]);
    for(const s of summarize(results.filter(r=>r.settings.delay>=-220&&r.settings.delay<=-120),r=>r.settings.series))
      add([s.group,s.contacts+"/"+s.tries,value(s.contactMs.mean),percent(s.zone.mean),percent(s.timing.mean)]);
    const note=document.createElement("p");
    note.textContent="接触した球の平均。判定は本塁到達より前がマイナス。グラフには全入力を表示します。";
    ui.zoneSummary.replaceChildren(table,note);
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
        contactMs:stats(hits.map(r=>r.pitch.contact.contactMs??r.pitch.contact.relativeTime)),
        zone:stats(hits.map(r=>r.pitch.contact.zoneScore)),timing:stats(hits.map(r=>r.pitch.contact.timingScore)),
        initial:stats(hits.map(r=>r.pitch.contact.quality)),
        depth:stats(hits.map(r=>r.pitch.contact.barrelScore)),progress:stats(hits.map(r=>r.pitch.contact.progress)),
        speed:stats(rows.map(r=>r.actualSpeed)),timeInside:stats(rows.map(r=>r.timeInside))};
    });
  }

  let chartDots=[];
  function comparisonChart(c,mode) {
    const hits=results.filter(r=>r.pitch?.contact?.newProjection);
    const pairedHits=hits.filter(r=>r.pitch.comparison?.legacy), points=[], categories=[];
    const add=(x,y,series,row={},style="line")=>{
      if(Number.isFinite(x)&&Number.isFinite(y))points.push({x,y,series,row,style});
    };
    const old="旧",fresh="新";
    let xLabel="各線の位置 (%)",yLabel="芯の評価 (%)",note="各線の同じ割合は、同じ物理位置とは限りません。";
    let xMin=0,xMax=100,yMin=0,yMax=100,bin=5;
    const count=(rows,field,series)=>{
      const buckets=new Map();
      for(const row of rows){
        const t=field(row.pitch);
        if(!Number.isFinite(t))continue;
        // Reserve separate bins at exactly 0 and 100 for clamped positions.
        const x=mode===11&&(t===0||t===1)?t*100:(Math.floor(t*100/bin)+.5)*bin;
        const bucket=buckets.get(x)??{n:0,row};
        bucket.n++;buckets.set(x,bucket);
      }
      for(const [x,b] of buckets)add(x,b.n,series,b.row,"bar");
    };
    if(mode===9||mode===10) {
      const meet=ui.meet.valueAsNumber||pitch?.contact?.evaluation?.meet||getEffectiveBatterMeet();
      const w=sweetSpotTuning;
      const width=1.5*clamp(w.scoreBaseHalfWidth+(meet-5)*w.scoreMeetStep,w.minHalfWidth,w.maxHalfWidth);
      for(let j=0;j<=400;j++){
        const t=j/400;
        if(mode===9)add(t*100,100*getSweetSpotScore(t,width),old);
        for(const m of mode===9?[meet]:[1,3,5,7,10])
          add(t*100,100*sweetSpotAt(t,sweetSpotBounds(m)).score,mode===9?fresh:"M"+m);
      }
      note=mode===9?"ミート "+value(meet)+" ・ "+note:"緑の帯の両端が広がるほど、芯で捉えられる範囲が広くなります。";
    } else if(mode<=13) {
      yLabel="件数";yMax=0;
      if(mode===13){
        const pairs=pairedHits.filter(r=>r.pitch.comparison.qualityPaired);
        count(pairs,p=>Math.min(.999999,p.comparison.legacy.quality),old);
        count(pairs,p=>Math.min(.999999,p.comparison.threeRegion.quality),fresh);
        xLabel="最終品質 (%)";note="両方式で同じ品質乱数を使えた "+pairs.length+" 件。早期ファウルなどは除外。";
      } else {
        if(mode===12){bin=20;xLabel="投影位置 (%)";}
        for(const [k,label] of [["oldProjection",old],["newProjection",fresh]])
          count(hits,p=>p.contact[k][mode===11?"t":"raw"],label);
        note=mode===11?"0%と100%は端点のみ。内側は5%刻み。":"線の外も含む20%刻み。";
        note+=" 同じ接触 "+hits.length+" 件を各線に投影。";
      }
      if(points.length){
        yMax=Math.ceil(Math.max(...points.map(p=>p.y))/5)*5;
        xMin=Math.min(0,...points.map(p=>p.x))-bin;
        xMax=Math.max(100,...points.map(p=>p.x))+bin;
      }
    } else if(mode===14) {
      categories.push("内角","真ん中","外角","ぎりぎり","ボール");
      xMin=-.5;xMax=4.5;xLabel="狙ったコース";yLabel="芯の割合 (%)";
      const lane=r=>r.settings.course.endsWith("Edge")?(r.settings.offset>0?4:3):["inside","middle","outside"].indexOf(r.settings.course);
      categories.forEach((_,i)=>{
        const rows=hits.filter(r=>lane(r)===i);
        if(rows.length)add(i,100*rows.filter(r=>r.pitch.contact.evaluation.region==="core").length/rows.length,"新",rows[0],"bar");
      });
      note="各コースの接触が分母。空欄は未計測または接触なし。境界とボールは内外を合算。";
    } else if(mode===15){
      xMin=-320;xMax=80;xLabel="実入力 (ms)";note="同一接触の旧・新の評価。点を選ぶと比較表を表示します。";
      for(const r of hits){
        const m=r.pitch.contact;
        add(r.actualDelay,m.legacyScore*100,old,r,"dot");
        add(r.actualDelay,m.evaluation.score*100,fresh,r,"dot");
      }
    } else {
      xLabel="打球速度 (km/h)";yLabel="角度 (°)";xMin=40;xMax=200;yMin=-20;yMax=100;
      note="新方式の打球。点を選ぶとシードと測定値を確認できます。";
      for(const r of hits){
        const m=r.pitch.contact,f=r.pitch.flight;
        if(!m.impact||!f)continue;
        add(f.exitSpeedKmh,f.launchAngleDegrees,{root:"根元",core:"芯",tip:"先端"}[m.impact.region],r,"dot");
      }
    }
    chartDots=[];ui.selection.replaceChildren();
    const groups=[...new Set(points.map(p=>p.series))];
    const colors={旧:"#ff8796",新:"#64f6bf",根元:"#6cb5ff",芯:"#66f6ad",先端:"#ffac65"};
    const px=x=>63+551*(x-xMin)/Math.max(1,xMax-xMin),py=y=>274-217*(y-yMin)/Math.max(1,yMax-yMin);
    c.save();c.font="bold 17px sans-serif";c.fillStyle="#f1f7ff";c.fillText(yLabel,15,28);
    if(!points.length){
      c.fillText("「新旧比較・7コース」で接触データを取得してください。",60,143);
      ui.chartInfo.textContent="投球の再現・自動計測から開始できます。";c.restore();return;
    }
    c.font="15px sans-serif";c.textAlign="right";
    for(let i=0;i<=5;i++){
      const y=yMin+(yMax-yMin)*i/5;
      line(c,{x:63,y:py(y)},{x:614,y:py(y)},"#314c6f",1);
      c.fillStyle="#b4cbe7";c.fillText(String(Math.round(y)),54,py(y)+5);
    }
    c.textAlign="center";
    const ticks=categories.length?categories.map((_,i)=>i):mode===12?
      Array.from({length:Math.floor(xMax/100)-Math.ceil(xMin/100)+1},(_,i)=>100*(Math.ceil(xMin/100)+i)):
      mode===15?[-320,-240,-160,-80,0,80]:mode===16?[40,80,120,160,200]:[0,20,40,60,80,100];
    for(const t of ticks){
      line(c,{x:px(t),y:57},{x:px(t),y:274},"#345273",1,[3,4]);
      c.fillStyle="#bdd4ef";c.fillText(categories[t]??String(t),px(t),298);
    }
    c.fillStyle="#f1f7ff";c.fillText(xLabel,340,326);
    groups.forEach((series,j)=>{
      const color=colors[series]??["#ff9a92","#ffd36d","#64f6bf","#69bdff","#d5a6ff"][j];
      c.fillStyle=color;c.fillText("● "+series,600-74*(groups.length-1-j),28);
      let last;
      for(const p of points.filter(p=>p.series===series)){
        let x=px(p.x),y=py(p.y);
        if(p.style==="bar"){
          const width=mode===14?58:Math.max(2,(px(bin)-px(0))*(mode===11?.22:.41));
          if(mode!==14)x+=(series===old?-.53:.53)*width;
          c.fillStyle=color;c.fillRect(x-width/2,y,width,274-y);
          if(mode===14)c.fillText(value(p.y)+"%",x,y-7);
        } else if(p.style==="line"){
          if(last)line(c,last,{x,y},color,2.8);
        } else {c.globalAlpha=.72;dot(c,{x,y},color,3.3);c.globalAlpha=1;}
        last={x,y};chartDots.push({x,y,point:p});
      }
    });
    c.restore();ui.chartInfo.textContent=note;
  }

  function chart() {
    const c=ui.chartCanvas.getContext("2d"), w=c.canvas.width,h=c.canvas.height;
    c.fillStyle="#101e3d";c.fillRect(0,0,w,h);
    const mode=Number(ui.chart.value);
    ui.selection.replaceChildren();
    if(mode>=9&&mode<=16)return comparisonChart(c,mode);
    const labels=[["入力時刻（ms）","最終品質"],["入力時刻（ms）","芯の評価"],["球速（km/h）","該当入力幅（ms）"],
      ["判定進行度（%）","接触件数"],["判定線上の位置（%）","芯の評価"],["内角境界からの差（球）","死球率"],
      ["評価時差（ms）","引っ張り方向成分"],["黄色ゾーン距離率（%）","最終品質"],["判定進行度（%）","座標/秒"]];
    labels[17]=["入力時刻（ms）","判定時刻（ms）"];
    labels[18]=["入力のずれ（ms）","タイミング評価"];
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
        if(mode===17){
          add(r.actualDelay,m.contactMs??m.relativeTime,["stage4","compareArc"].includes(r.pitch.mode)?"第4-B段階":["classic4","compare4"].includes(r.pitch.mode)?"第4-A段階":r.pitch.mode==="zoneTiming"?"第3段階":r.pitch.mode==="legacy"?"旧方式":"第2段階",r);
          continue;
        }
        if(mode===18){
          if(m.swingTiming)add(m.timeDiff,m.timingScore,"第3段階",r);
          continue;
        }
        const xy=[[r.actualDelay,q],[r.actualDelay,m.sweetSpotScore],null,null,
          null,null,[m.timeDiff,r.pitch.result?.direction?.x*side],[m.zoneDistanceRate,q]][mode];
        add(...xy,r.settings.series,r);
      }
    }
    chartDots=[];
    c.fillStyle="#eef5ff";c.font="15px sans-serif";c.fillText(labels[mode][1],12,21);c.fillText(labels[mode][0],390,327);
    if(!dots.length){c.fillText("この指標には対応する計測結果が必要です。",42,90);return;}
    const axis=(k)=>[Math.min(...dots.map(p=>p[k])),Math.max(...dots.map(p=>p[k]))];
    const limit=Math.max(50,Math.ceil(Math.max(...dots.map(p=>Math.abs(p.x)))/50)*50);
    const [x0,x1]=mode===18?[-limit,limit]:axis("x"),[y0,y1]=mode===18?[0,1]:axis("y"), palette=Object.values(colours);
    const xpx=v=>65+(v-x0)/Math.max(.001,x1-x0)*555, ypx=v=>275-(v-y0)/Math.max(.001,y1-y0)*231;
    if(mode===18){
      c.fillStyle="#5bdeac28";
      c.fillRect(xpx(-justMs),44,xpx(justMs)-xpx(-justMs),231);
      line(c,{x:xpx(0),y:44},{x:xpx(0),y:275},"#6deaba",1);
    }
    c.font=mode>=17?"14px sans-serif":"11px sans-serif";
    for(let i=0;i<=5;i++){
      const x=65+i*111,y=275-i*46.2;
      line(c,{x,y:44},{x,y:275},"#3a4d70",1);
      line(c,{x:65,y},{x:620,y},"#3a4d70",1);
      c.fillStyle="#e2ecfd";c.fillText(value(x0+(x1-x0)*i/5,mode>=17?0:1),x-11,292);
      c.fillText(value(y0+(y1-y0)*i/5,2),10,y+4);
    }
    if(mode===8)line(c,{x:xpx(maxRegularSwingContactProgress*100),y:44},{x:xpx(maxRegularSwingContactProgress*100),y:275},"#ff91a2",2,[4,4]);
    let j=0;
    for(const [name,points] of group(dots,p=>p.series)){
      const colour=mode>=17?(name==="第3段階"?"#66f3c3":"#ffbd5e"):palette[j%palette.length];
      if(j<8){c.fillStyle=colour;c.fillText(name,mode>=17?260+j*118:70+j%4*132,mode>=17?21:32+Math.floor(j/4)*12);}
      j++;
      points.forEach(p=>{
        const x=xpx(p.x),y=ypx(p.y);dot(c,{x,y},colour,3);chartDots.push({x,y,point:p});
      });
    }
    ui.chartInfo.textContent=mode===18?"緑の帯は基準入力から±"+justMs+" ms。左が早振り、右が振り遅れです。"
      :chartDots.length+" 点。点をクリックすると条件と結果が表示されます。";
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
    pairTable(ui.selection,p.row.pitch);
    ui.chartInfo.textContent=p.series+(p.row.settings?.series&&p.series!==p.row.settings.series?" "+p.row.settings.series:"")+" ／ "+value(p.x,2)+", "+value(p.y,3)+" ／ "+(p.row.pitch?.result?.label??"集計値")+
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
      image.width=canvas.width+640;image.height=Math.max(canvas.height+340,135+ui.metrics.children.length*12);
      const c=image.getContext("2d");c.fillStyle="#101e3d";c.fillRect(0,0,image.width,image.height);
      c.drawImage(canvas,0,0);
      c.fillStyle="#ffffff";c.font="700 26px sans-serif";c.fillText("打撃解析",1304,42);
      c.font="16px sans-serif";c.fillText(ui.status.textContent,1304,70,590);
      Array.from(ui.metrics.children).forEach((item,i)=>{
        c.fillStyle=i%2===0?"#a8cadd":"#ffffff";
        c.fillText(item.textContent,i%2===0?1304:1545,108+Math.floor(i/2)*23,i%2===0?230:355);
      });
      if(includeGraph)c.drawImage(ui.chartCanvas,0,canvas.height);
      if(includeZoom)c.drawImage(ui.zoomCanvas,660,canvas.height);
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
    const table=[["シード","球種","球速","系列","打者","ミート","狙いX","通過X","入力ms","判定ms","結果","身体部位","接触進行度","芯","深さ","ゾーン距離率","品質","方向X","角度","速度指標","方式","接触","採用時刻","補間率","接触X","接触Y","旧位置","旧投影","旧超過","新位置","新投影","新超過","部位","最終品質乱数一致","初回到達ms","採用判定ms","接触点ms","基準入力ms","入力ずれms","タイミング評価","ゾーン評価","初期品質",
      "境界差_球","ゾーン緩和","第3上限","第4A上限","第3倍率","第4A倍率",...["旧","新"].flatMap(prefix=>["芯評価","表示","初期品質","総合","内部総合","最終品質","速度km/h_参考","角度_参考","方向X_参考","種類_参考","距離m_参考","ファウル_参考"].map(x=>prefix+x)),
      "パワー","最終品質Q","打球速度km/h","打球角度","飛距離m","最高高度m","到達時間秒","持ち上げ","弾道",
      ...["旧","新"].flatMap(prefix=>["最高高度m","到達時間秒","持ち上げ","弾道"].map(x=>prefix+x))]];
    for(const row of data){
      const p=row.pitch??row,m=p.contact,b=p.result?.profile;
      table.push([row.settings?.seed??p.test?.seed,p.delivery?.typeKey,p.delivery?.speedKmh,row.settings?.series,p.batter?.name,
        p.batter?.effectiveMeet,p.delivery?.intendedX,p.crossingX,row.actualDelay,m?.relativeTime,p.result?.label,p.body?.region,
        m?.progress,m?.sweetSpotScore,m?.barrelScore,m?.zoneDistanceRate,p.unified?.quality,p.result?.direction?.x,b?.launchAngle,b?.exitVelocity,p.mode,!!m,m?.sampleTime,m?.fraction,m?.x,m?.y,
        m?.oldProjection.t,m?.oldProjection.raw,m?.oldProjection.units,m?.newProjection?.t,m?.newProjection?.raw,m?.newProjection?.units,
        m?.evaluation?.label,p.comparison?.qualityPaired,m?.firstReachMs,m?.contactMs??m?.relativeTime,
        m?.swingTiming?m.sampleTime-m.swingTiming.crossing:null,m?.swingTiming?-m.swingTiming.idealLead:null,
        m?.swingTiming?.error,m?.timingScore,m?.zoneScore,m?.quality,m?.swingTiming?.edge,m?.swingTiming?.relief,
        p.comparison?.stage3?.zoneCap,p.comparison?.stage4?.zoneCap,p.comparison?.stage3?.finalScale,p.comparison?.stage4?.finalScale,
        ...(p.mode==="compareArc"?["stage4","stage4b"]:p.mode==="compare4"?["stage3","stage4"]:["legacy","threeRegion"]).flatMap(k=>{
          const s=p.comparison?.[k],f=s?.flight;
          return [s?.sweet,s?.display,s?.initial,s?.total,s?.internal,s?.quality,f?.exitSpeedKmh,f?.launchAngleDegrees,
            f?.direction?.x??s?.direction?.x,s?.label,f?.flightDistanceMeters,s?.foul];
        }),p.batter?.power,p.unified?.quality,p.flight?.exitSpeedKmh,p.flight?.launchAngleDegrees,p.flight?.flightDistanceMeters,
        p.flight?.maxHeightMeters,p.flight?.ballTime,p.flight?.liftGrade,p.flight?.trajectory,
        ...(p.mode==="compareArc"?["stage4","stage4b"]:p.mode==="compare4"?["stage3","stage4"]:["legacy","threeRegion"]).flatMap(k=>{
          const f=p.comparison?.[k]?.flight;
          return [f?.maxHeightMeters,f?.ballTime,f?.liftGrade,f?.trajectory];
        })]);
    }
    for(const [key,rows] of Object.entries(aggregates??{})){
      table.push([],["集計",key,"件数","接触","死球","接触幅ms","黄色内幅ms","芯70%幅ms","品質70%幅ms","品質平均"]);
      rows.forEach(r=>table.push([key,r.group,r.tries,r.contacts,r.hbp,r.contact?.sampledMs,r.yellow?.sampledMs,r.sweet70?.sampledMs,r.quality70?.sampledMs,r.quality.mean]));
    }
    download(new Blob(["\uFEFF"+table.map(row=>row.map(quote).join(",")).join("\r\n")],{type:"text/csv;charset=utf-8"}),"batting-analyzer.csv");
  }

  mount();
  return {worker,recording,frozen,close,key,begin,event,finish,flight,candidate,body,tick,render,sprite,opacity,
    pitchInput,curveInput,runTrial,matrix,summarize,stats,mode,compare,pendingPair,compareFlight,
    legacyImpact:()=>priorImpact, legacyStrike:()=>priorStrike, wantsRewardPair,compareReward,rewardPreview:()=>shadow?.reward,
    // Observe the live branch only. The comparison fork must never replace it.
    lift(transfer,grade){
      if (!shadow && recording() && pitch && !pitch.result) pitch.display={transfer,liftGrade:grade};
    },
    spray(base,scale,drift,turn,initial){
      if(!shadow && recording() && pitch && !pitch.result)
        pitch.spray={base,scale,drift,turn,initial};
    },
    arc(solid,roll){
      if (!shadow && recording() && pitch && !pitch.result)
        pitch.display={...pitch.display,solid,drive:roll<solid};
    },
    quality(data){if(recording())breakdown=data;},
    qualityResult(data){if(shadow)shadow.unified=data;else if(recording()&&pitch&&!pitch.result)pitch.unified=data;},
    openForTest(){enabled=true;trial=true;},
    inspect(){return {pitch,frameCount:frames.length,cursor,stopAt,results:results.length};}};
})();

