"use strict";

// Broadcast graphics. All coordinates below are in the 1280 x 860 canvas.
// Match state is read only, including for camera anticipation.
matchView = (() => {
  const white="#fff", ink="#0b1d38", navy="#12305a", sky="#5cb9f5", yellow="#ffd34d";
  const blue="#176fce", red="#d72642", green="#36c783";
  const teamColor=team=>uniforms?.team(team).badge||(team==="away"?blue:red);
  function badge(team,x,y,w,h,r=7){
    rect(x,y,w,h,teamColor(team),r);
    if(uniforms)rect(x+5,y+h-5,w-10,3,uniforms.team(team).thread,1.5);
  }
  const palette={first:"#47db9e",second:"#ffdb52",third:"#ff974a",home:"#fff"};
  const font='"Yu Gothic UI","Meiryo",sans-serif';
  const stamp=()=>pauseMenuState.active?pauseMenuState.startedAt:gameNow();
  const storage="simplest.match.display.v1";
  const config={
    feedback:["打撃チェック","シンプル","詳細","非表示"],
    swingResponse:["手動の振り出し",...playerSwingAdvanceMs.map(ms=>ms ? ms+"ms短縮" : "従来通り")],
    names:["選手名","自動","全員","操作選手のみ","非表示"],
    guide:["操作ガイド","簡易","詳細","非表示"],
    camera:["カメラ","標準","安定重視","広角"],
    motion:["画面演出","標準","控えめ"]
  };
  const prefs={};
  let stored={};
  try{stored=JSON.parse(localStorage.getItem(storage))||{};}catch{}
  for(const [k,labels] of Object.entries(config)) {
    const fallback=k==="swingResponse"?defaultSwingResponse:0;
    prefs[k]=Number.isInteger(stored[k])&&stored[k]>=0&&stored[k]<labels.length-1?stored[k]:fallback;
  }
  let snapshot="",scoreAt=-Infinity,inningKey="",changeAt=-Infinity,batterKey="",newAt=0;
  let pitchAt=-Infinity, speed=0, pitch="", released=0, usePad=false;
  let cam=null, cameraOwner=null, lastMode=0, lastTick=0, current=null;
  const fills=new Map();
  function tint(y,h,c1,c2) {
    const k=[y,h,c1,c2].join("|");
    if(fills.has(k))return fills.get(k);
    const fill=ctx.createLinearGradient(0,y,0,y+h);fill.addColorStop(0,c1);fill.addColorStop(1,c2);
    if(fills.size>=48)fills.clear();
    fills.set(k,fill);return fill;
  }
  function rect(x,y,w,h,fill,r=9,line=null,lw=2) {
    if(w<=0 || h<=0)return;
    roundRect(x,y,w,h,Math.min(r,w/2,h/2));ctx.fillStyle=fill;ctx.fill();
    if(line){ctx.strokeStyle=line;ctx.lineWidth=lw;ctx.stroke();}
  }
  function card(x,y,w,h,fill=navy,r=14) {
    rect(x,y+4,w,h,"#05183255",r);
    rect(x,y,w,h,fill,r,"#ffffffec",2.5);
  }
  function text(s,x,y,size=18,color=white,align="left",width=600) {
    ctx.textAlign=align;ctx.textBaseline="middle";ctx.fillStyle=color;
    ctx.font="900 "+size+"px "+font;
    ctx.fillText(String(s),x,y,width);
  }
  function dot(x,y,r,color,line="#ffffffaa") {
    ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
    ctx.fillStyle=color;ctx.fill();ctx.strokeStyle=line;ctx.lineWidth=1.4;ctx.stroke();
  }
  function arrow(x,y,dx,dy,color,size=7) {
    ctx.save();ctx.translate(x,y);ctx.rotate(Math.atan2(dy,dx));ctx.fillStyle=color;
    ctx.beginPath();ctx.moveTo(size,0);ctx.lineTo(-size*.65,-size*.77);
    ctx.lineTo(-size*.35,0);ctx.lineTo(-size*.65,size*.77);ctx.closePath();ctx.fill();ctx.restore();
  }
  // Only completed changes are public. Keep all changes from the same break.
  const changes=[];
  function substitution(team,kind,name){
    if(isAnyPracticeMode())return;
    battingFeedback.active=false;
    changes.push({team,kind,name,at:stamp()});
    if(changes.length>3)changes.shift();
  }
  function drawChanges(now){
    if(isPitching||pendingPitch||ball.active){changes.length=0;return;}
    while(changes.length&&now-changes[0].at>2600)changes.shift();
    changes.forEach(({team,kind,name},i)=>{
      const label={pinchHit:"代打",pinchRun:"代走",defense:"守備固め",pitcher:"投手交代"}[kind]||"交代";
      const y=195+52*i;
      card(945,y,317,44,navy,13);
      rect(950,y+4,114,36,teamColor(team),10);
      text((team==="away"?"A":"B")+"  "+label,1007,y+23,19,white,"center",102);
      text(name,1160,y+23,21,yellow,"center",176);
    });
  }
  function liveRunners() {
    if(stealState.active) return [stealState.runner,stealState.partner?.runner].filter(Boolean);
    return [defenseState.runner,...defenseState.baseRunners].filter(r=>r&&!r.isOut&&!r.forceOut);
  }
  function diamond(x,y,dynamic) {
    const w=dynamic?44:35, h=w*.76, b=defenseField.bases;
    const plot=p=>({x:x+(p.x-b.home.x)*w/(b.first.x-b.home.x),y:y+h-2*h*(p.y-b.home.y)/(b.second.y-b.home.y)});
    const path=["home","first","second","third"];
    const play=stealState.active?stealState:defenseState,toss=play.throw;
    const target=dynamic&&toss&&!toss.manualWait&&(stamp()-play.startTime)/1000>=toss.startTime?toss.targetBase:null;
    ctx.save();ctx.beginPath();
    for(const base of path){const p=plot(b[base]);ctx.lineTo(p.x,p.y)}
    ctx.closePath();ctx.fillStyle="#4380b55c";ctx.fill();ctx.lineWidth=2.2;ctx.strokeStyle="#8bb5d9";ctx.stroke();
    for(const base of path) {
      const p=plot(b[base]);
      const lit=(!dynamic || stealState.active && base!==stealState.startBase && base!==stealState.partner?.startBase) && bases[base];
      ctx.save();ctx.translate(p.x,p.y);ctx.rotate(Math.PI/4);
      const a=dynamic?5:8;
      rect(-a,-a,a*2,a*2,lit?yellow:base==="home"?white:"#4a6c92",1.8,base===target?yellow:"#e4f1ff",base===target?4:1.8);ctx.restore();
    }
    if(dynamic)for(const r of liveRunners()){
      const dest=b[stealState.active?(r===stealState.runner?stealState:stealState.partner).targetBase:r.targetBase];
      const p=plot(r);
      if(!Number.isFinite(p.x+p.y))continue;
      const manual=r.manualControlled||isPlayerRunning();
      dot(p.x,p.y,manual?7:6,manual?yellow:green,ink);
      if(dest&&!r.arrived){
        const q=plot(dest),dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);
        if(d>14)arrow(p.x+dx/d*11,p.y+dy/d*11,dx,dy,white,4);
      }
    }
    ctx.restore();
  }
  function scoreboard(now,live) {
    const key=scores.away+"/"+scores.home;
    if(key!==snapshot){if(snapshot)scoreAt=now;snapshot=key}
    const surge=prefs.motion?0:clamp(1-(now-scoreAt)/340,0,1);
    const danger=live&&current&&current.screen.x<355&&current.screen.y<206;
    ctx.save();ctx.translate(18,17);
    if(danger){ctx.globalAlpha=.26;ctx.scale(.84,.84)}
    const w=306;
    card(0,0,w,159,tint(0,159,"#204c7e","#091d3b"),16);
    const mode=isHomeRunDerbyMode()?"ホームラン競争":isBattingPracticeMode()?"打撃練習":isPitchingPracticeMode()?"投球練習":
        gameMode==="watch"?"観戦":gameMode==="single"?"1人用":"2人対戦";
    text(isAnyPracticeMode()?mode:inning+" 回 "+(half==="top"?"表":"裏"),16,17,20,white,"left",149);
    if(!isAnyPracticeMode())text(mode,163,17,16,"#b7defe","left",92);
    text("●",w-22,16,14,green,"center");
    const order=[firstBatTeam,firstBatTeam==="away"?"home":"away"];
    order.forEach((team,i)=>{
      const y=36+i*41,c=teamColor(team);
      rect(7,y,191,39,tint(y,39,white,"#e4efff"),7);
      badge(team,7,y,33,39,6);
      text(team==="away"?"A":"B",23,y+19,22,white,"center");
      text(teamLabel(team),46,y+19,19,navy,"left",94);
      if(team===battingTeam)arrow(147,y+19,1,0,c,6);
      text(scores[team],174,y+18,30+surge*4,surge>.1?"#d05e0e":ink,"center",39);
    });
    diamond(251,76,live);
    if(isHomeRunDerbyMode()){
      text(getHomeRunDerbyStatusMessage(),14,137,17,yellow,"left",278);
    } else {
      for(const [letter,start,n,lit,color] of [["B",15,3,count.balls,green],["S",122,2,count.strikes,yellow],["O",217,2,count.outs,"#ff545e"]]) {
        text(letter,start,138,20);
        for(let j=0;j<n;j++){
          const x=start+29+j*21;
          dot(x,138,7.6,j<lit?color:"#324e70",j<lit?"#fff9":"#7c9abd");
          if(j<lit)dot(x-2,135,1.9,"#fffe","#fff3");
        }
      }
    }
    ctx.restore();
  }
  function bar(x,y,w,value,color){
    rect(x,y,w,7,"#b8cfe4",4);rect(x,y,w*clamp(value,0,1),7,color,4);
  }
  function bonusBadge(x,y,label){
    rect(x,y,64,29,"#85360c",9,"#ffce50",2);
    text(label,x+32,y+15,17,"#fff4b0","center",58);
  }
  function nameplates(now) {
    if(!activePitcher||!activeBatter)return;
    const key=[inning,half,battingTeam,activeBatter.id,activePitcher.id].join("/");
    if(key!==batterKey){batterKey=key;newAt=now;}
    const small=pendingPitch||isPitching||ball.inPitch||pitcherReady||now-newAt>3500;
    const p=activePitcher,b=activeBatter,side=fieldingTeam();
    const stats=matchReport?.liveInfo?.(), q=stats?.p, bat=stats?.b;
    const rankPP=r=>"PP "+(r.pp.total>0?"+":"")+r.pp.total.toFixed(2);
    const stam=getPitcherStaminaPercent(p);
    const base=tint(18,100,"#fff","#e7f2ff");
    const enter=prefs.motion?0:Math.max(0,1-(now-newAt)/190)**2;
    ctx.save();ctx.translate(enter*10,0);
    card(956,18,306,small?58:q?118:91,base);
    badge(side,964,26,45,small?42:46);
    text("P",986,48,25,white,"center");
    const relief=getReliefPitcherBoostLabel(p);
    text(p.name,1017,42,24,ink,"left",relief?99:150);
    if(relief)bonusBadge(1121,26,relief);
    text(handLabel(p.throws)+"投",1249,42,17,navy,"right",64);
    bar(1018,60,176,stam,stam>.5?"#16ab84":stam>.27?"#eea51b":"#e43f39");
    text((p.pitchCount??0)+"球",1250,62,15,navy,"right",52);
    if(!small)text("球速 "+p.fastKmh+" km/h　制球 "+p.control+"　球威 "+p.stuff,974,88,17,navy,"left",270);
    if(!small&&q?.pitch) {
      const a=q.pitch;
      text(ReportViews.ip(a.outs)+"　被安"+a.hitsAllowed+"　奪振"+a.strikeouts+"　失点"+a.runsAllowed,971,115,16,ink,"left",182);
      text(rankPP(q),1249,115,17,q.pp.total<0?red:blue,"right",84);
    }
    ctx.restore();
    const y=small?782:bat?687:741;
    ctx.save();ctx.translate(-10*enter,0);
    card(18,y,337,small?58:bat?153:99,base);
    badge(battingTeam,26,y+8,55,42);
    text(isAnyPracticeMode()?"打":(battingOrderIndex[battingTeam]+1)+"番",53,y+29,20,white,"center");
    const bonus=getPinchHitBoostLabel(b,"power");
    text(b.name,90,y+28,25,ink,"left",bonus?117:184);
    if(bonus)bonusBadge(213,y+13,bonus);
    text(handLabel(b.bats)+"打",340,y+29,18,navy,"right",59);
    if(!small)[["ミート",b.meet],["パワー",b.power],["走力",b.run]].forEach(([k,v],i)=>{
      const x=32+i*109;text(k,x,y+65,15,navy);text(v,x+88,y+65,18,blue,"right");
      bar(x,y+81,89,v/10,teamColor(battingTeam));
    });
    if(!small&&bat){
      const a=bat.bat;
      text(ReportViews.role(bat.role)+"　"+a.atBats+"打数"+a.hits+"安打　"+a.homeRuns+"本　"+a.rbi+"打点",32,y+109,17,ink,"left",214);
      text(rankPP(bat),341,y+109,17,bat.pp.total<0?red:blue,"right",89);
      if(!stats.plays.length)text("今試合の初打席",32,y+134,16,navy);
      stats.plays.forEach((a,i)=>{
        const k=ReportViews.classify(a.result);
        text((k==="homer"?"☆":"")+a.code,32+i*78,y+134,17,
          ({homer:"#995101",single:red,double:red,triple:red,walk:blue,hbp:blue,error:"#762894",sacrificeFly:green,sacrificeBunt:green})[k]||navy,"left",72);
      });
    }
    ctx.restore();
    const toast=stats?.toast;
    if(toast&&!isPitching&&!pendingPitch&&!ball.inPitch&&!ball.active&&!pitcherReady){
      toast.time??=now;
      const elapsed=now-toast.time;
      if(elapsed>=0&&elapsed<2100){
        ctx.save();ctx.globalAlpha=Math.min(1,elapsed/110,(2100-elapsed)/350);
        ctx.translate(prefs.motion?0:Math.max(0,1-elapsed/210)**2*75,0);
        toast.lines.forEach(({name,delta,reason},i)=>{
          const y=202+69*i;
          card(957,y,305,63,delta>0?"#084699ee":"#8a2d45ee");
          text(name,972,y+19,20,white,"left",152);
          text((delta>0?"+":"")+delta.toFixed(2)+" PP",1248,y+19,21,delta>0?yellow:white,"right",114);
          text(reason,972,y+44,16,white,"left",270);
        });
        ctx.restore();
      }
    }
  }
  const project=(camera,p)=>({x:p.x*camera.scale+camera.x,y:p.y*camera.scale+camera.y});
  function camera() {
    const now=stamp(), steal=isStealOverviewActive(), d=steal?stealState:defenseState;
    const hit=d.battedBall, t=(now-d.startTime)/1000;
    const fixed=getInfieldOverviewCamera();
    // 際どい打球は直撃・捕球と同じカメラで追い、実際に越えてからスタンドへ寄る。
    const contest=hit?.fenceOver && d.livePath?.fence && hit.heightAtFence<2.5*d.livePath.fence.fenceHeight;
    const stands=contest ? reliefSmooth(0,.5,t-d.livePath.wallTime) : 1;
    const landing=d.bayLanding||d.standLanding;
    if(!steal && d.clearedFence && landing){
      const p=landing.pointAt(t);
      const target=getHomeRunCameraOffset();
      // 際どい球は越える瞬間の構図から移る。以降は仮想の芝への落下点を追わない。
      if(contest && cameraOwner===d && cam && current){
        cam.fenceFrame ??= {x:current.x,y:current.y,scale:current.scale};
        const near=!d.bayLanding && landing.time-landing.start<.24;
        const blend=near && !landing.fan ? .32*reliefSmooth(.18,.63,t-d.livePath.wallTime) : stands;
        for(const k of ["x","y","scale"])target[k]=lerp(cam.fenceFrame[k],target[k],blend);
      }
      current={...target,mode:"本塁打",reason:landing.splash?"着水":"スタンド着弾",screen:project(target,p)};
      return current;
    }
    if(steal || hit?.isFoulBall || (stands===1 && (hit?.fenceOver || isHomeRunVisionField()))) {
      const special=steal||hit?.isFoulBall?fixed:getDefenseCameraOffset();
      current={scale:1,...special,mode:steal?"盗塁":hit?.isFoulBall?"ファウル":"本塁打",reason:"専用構図"};
      current.screen=project(current,ball);cam=null;return current;
    }
    const h=getDefenseBallHeightAtPoint(0,t);
    const lift=isInfieldOverviewActive()?getInfieldBallDisplayHeight(h,hit):getDefenseBallVisualHeightOffset(h,hit);
    const p={x:ball.x,y:ball.y-lift};
    const age=now-lastTick, fresh=d!==cameraOwner || !cam || age<0;
    const dt=fresh?0:Math.min(.5,age/1000);
    const toss=d.throw, live=toss && !toss.manualWait && t>=toss.startTime;
    const base=defenseField.bases[live?toss.targetBase:d.rundown?.targetBase];
    const runners=liveRunners(), lead=runners.find(r=>toss && r.targetBase===toss.targetBase && Math.abs(r.arrivalTime-toss.endTime)<.68);
    const close=base && (lead || d.rundown) && Math.hypot(ball.x-base.x,ball.y-base.y)<520;
    const depth=getFenceDistance(ball);
    const prevWide=!fresh && ["外野","返球","フェンス"].includes(cam.mode);
    const wide=depth>(prevWide?1050:1240)||Math.abs(ball.x-field.centerX)>(prevWide?815:965);
    let mode=close?"クロスプレー":wide?(live?"返球":depth>defenseField.fenceDistance*.78?"フェンス":"外野"):
      !live && hit && !hit.isGrounder && !isInsideInfieldOverview(hit.target)?"境界":"内野";
    if(!fresh&&now-lastMode<180&&!close&&!live)mode=cam.mode;
    if(fresh||mode!==cam.mode)lastMode=now;
    const role=d.controlledRole || (live ? d.coverage?.cover?.[toss.targetBase] : (d.coverage?.primary??d.chosenFielder?.role));
    const defender=d.fielders.find(f=>f.role===role);
    const partner=d.fielders.find(f=>f.role===d.coverage?.secondary);
    const wideFactor=prefs.camera===2 ? .90:prefs.camera===1 ? .96:1;
    const home=defenseField.bases.home;
    let z=fixed.scale*wideFactor, x=home.x, y=(463-fixed.y)/fixed.scale;
    if(mode==="クロスプレー"&&base) {
      const amount=runners.filter(r=>!r.arrived).length>1 ? .055:.115;
      z*=1+amount;x=lerp(x,base.x,amount*2);y=lerp(y,base.y,amount*2);
    } else if(mode!=="内野" && !d.rundown) {
      const origin=defender?getDefenseFielderDrawPosition(defender):ball;
      // 返球は中継地点→塁、壁に当たった後は反射後の終点を先読みする。
      const relay=toss?.relay;
      const wall=d.livePath?.fence;
      const rebound=d.wallContactTime!=null && d.livePath?.rebound;
      const focus=live ? (relay && t<relay.release ? relay.point : base || toss.to)
        : rebound ? rebound.end : d.landingTarget||hit?.target||ball;
      const companion=partner?getDefenseFielderDrawPosition(partner):origin;
      const eta=live?clamp((t-toss.startTime)/Math.max(.01,toss.throwTime),0,1):0;
      const ahead=live ? .24 : rebound ? .18 : .15;
      const fx=ball.x+clamp((focus.x-ball.x)*ahead,-155,155);
      const fy=ball.y+clamp((focus.y-ball.y)*ahead,-126,126);
      const desired=live?focus:origin;
      const spanX=Math.max(Math.abs(desired.x-ball.x),.56*Math.abs(companion.x-ball.x));
      const fenceWeight=wall&&!live ? clamp(1-Math.hypot(ball.x-wall.point.x,ball.y-wall.point.y)/560,0,1) : 0;
      const topOfPlay=Math.min(p.y,desired.y-118,lerp(ball.y,wall?.point.y??ball.y,fenceWeight)-fieldTuning.wallMargin*fenceWeight);
      const spanY=Math.max(Math.max(ball.y,desired.y)-topOfPlay,.38*Math.abs(companion.y-ball.y));
      const expand=clamp((depth-430)/900,0,1);
      const ceiling=lerp(fieldTuning.zoomMax,fieldTuning.wallZoom,fenceWeight);
      const fit=Math.min(1080/(spanX+260),656/(spanY+165));
      z=lerp(z,clamp(fit,fieldTuning.zoomMin,ceiling)*wideFactor,expand);
      // 離れている間は両者の中間、追いつくにつれて進行方向の空間を優先。
      const weight=live ? .27 : .23+.21*clamp((Math.max(spanX,spanY)-300)/600,0,1);
      x=lerp(x,fx+clamp((desired.x-fx)*weight,-430,430),expand);
      y=lerp(y,fy+clamp((desired.y-fy)*weight,-330,330)-clamp(lift*.46,0,215)-60*fenceWeight,expand);
      if(live&&eta>.65)z=lerp(z,fixed.scale*wideFactor,(eta-.65)/.35);
    }
    const response=fieldTuning.followRate*(prefs.camera===1?.70:1);
    const blend=fresh?1:1-Math.exp(-response*dt);
    const last=fresh?{x,y,z}:cam;
    const zNow=lerp(last.z,z,fresh?1:1-Math.exp(-fieldTuning.zoomRate*dt));
    // Limit changes in tracking velocity, especially at a relay or a tag.
    const step=(axis,goal)=>{
      const old=last["v"+axis]||0;
      if(!dt)return [last[axis],old];
      const dv=11700*dt/zNow, vmax=1840/zNow;
      const desired=clamp((goal-last[axis])*blend/dt,-vmax,vmax);
      const v=clamp(desired,old-dv,old+dv);
      return [last[axis]+v*dt,v];
    };
    const [cx,vx]=step("x",x),[cy,vy]=step("y",y);
    const state={mode,x:cx,y:cy,z:zNow,vx,vy};
    // The upper edge reserves space for the score. Hard limits only
    // intervene when a very fast ball would leave the safe rectangle.
    const top=88+113*clamp(((state.x-ball.x)*state.z-220)/80,0,1);
    const offX=clamp(640-state.x*state.z,63-p.x*state.z,1217-p.x*state.z);
    const offY=clamp(463-state.y*state.z,top-p.y*state.z,796-ball.y*state.z);
    state.x=(640-offX)/state.z;state.y=(463-offY)/state.z;
    if(Math.abs(state.x-cx)>1)state.vx=0;
    if(Math.abs(state.y-cy)>1)state.vy=0;
    cam=state;cameraOwner=d;lastTick=now;
    current={mode,x:offX,y:offY,scale:state.z,center:{x:state.x,y:state.y},goal:{x,y,z},
      focus:defender?.role,reason:live?"送球先":close?"塁上の接触":"打球深度 "+Math.round(depth)};
    if(contest && stands>0){
      const target=getHomeRunCameraOffset();
      current.x=lerp(current.x,target.x,stands);
      current.y=lerp(current.y,target.y,stands);
      current.scale=lerp(current.scale,target.scale??1,stands);
    }
    current.screen=project(current,p);
    return current;
  }
  function playMarks() {
    const p=defenseState, c=current;
    if(!c)return;
    const now=stamp(), t=(now-p.startTime)/1000;
    const target=(gameMode!=="versus"&&p.defensePreview?.base) || (p.throw && !p.throw.manualWait && t>=p.throw.startTime ? p.throw.targetBase:null);
    const holding=isManualThrowControl() && hasFielderSecuredBall(t)&&!isManualThrowInFlight(t);
    for(const [base,q] of Object.entries(defenseField.bases)){
      const a=project(c,q);
      const lit=base===target;
      if(a.x<12||a.x>1268||a.y<30||a.y>824)continue;
      if(lit||holding){
        ctx.strokeStyle=lit?yellow:"#dbf5ffbc";ctx.lineWidth=lit?4:2;
        ctx.beginPath();ctx.ellipse(a.x,a.y+2,lit?29:21,lit?12:9,0,0,Math.PI*2);ctx.stroke();
      }
      if(lit||holding&&!usePad) {
        const label=lit?getBaseLabel(base):({first:"6",second:"8",third:"4",home:"2"})[base];
        const w=lit?57:28;
        rect(a.x-w/2,a.y+20,w,25,lit?yellow:navy,7,"#fff8",1);
        text(label,a.x,a.y+33,16,lit?ink:white,"center",w-5);
      }
    }
    drawInfieldPlayIndicators(c,t);
    const f=p.fielders.find(o=>o.role===p.coverage?.primary);
    for(const obj of [f&&getDefenseFielderDrawPosition(f),...liveRunners()]) {
      if(!obj||obj.arrived)continue;
      const a=project(c,obj),x=clamp(a.x,20,1260),y=clamp(a.y,25,827);
      if((a.x!==x||a.y!==y)&&!(x<350&&y<182))arrow(x,y,a.x-x,a.y-y,obj.id?yellow:sky,10);
    }
  }
  function help(now,live) {
    if(prefs.guide===2||gameMode==="watch")return;
    const full=prefs.guide===1;
    const sides=gameMode==="versus",tag=team=>sides?(team==="away"?"1P  ":"2P  "):"";
    const row=(s,y,wide=355)=>{
      if(!s)return;
      rect(1260-wide,y,wide,34,"#0b2548ec",10,"#daefffee",1.6);
      text(s,1247,y+18,17,white,"right",wide-24);
    };
    if(live) {
      const defense=isPlayerFielding(),offense=isPlayerRunning();
      const y=current?.screen.y>700 && current?.screen.x>854?52:774;
      if(defense)row(tag(fieldingTeam())+(usePad?"方向 ＋ A 送球　B 持球移動":"送球　6 一塁　8 二塁　4 三塁　2 本塁"),y,366);
      if(offense)row(tag(battingTeam)+(usePad?(full?"A 進塁　B 帰塁　X 全進　Y 全戻":"A 進塁　B 帰塁"):"矢印 進塁　Shift ＋ 矢印 帰塁"),y+39,366);
      return;
    }
    if(isPitching||pendingPitch)return;
    if(isPlayerPitching()){
      const entries=Object.entries(pitchTypes);
      rect(907,full?680:720,353,71,"#112f57f2",13,"#ffffffde");
      text(tag(fieldingTeam())+(pitcherReady||isAnyPracticeMode()?"球種を選択":(usePad?"ボタン 7":"P")+"  投球準備"),1084,full?699:739,17,yellow,"center");
      entries.forEach(([k,p],i)=>{
        const x=914+i*86,y=full?717:757;
        rect(x,y,80,27,white,7);rect(x+2,y+2,24,23,blue,5);
        text(usePad?({normal:"B",slow:"Y",fast:"A",special:"X"})[k]:p.key,x+14,y+14,16,white,"center");
        text(p.label,x+52,y+14,16,navy,"center",50);
      });
      if(full)row(usePad?"左スティックで狙う　十字キーで端　LB/RB 位置調整":"4 / 6 コース　7 / 9 投球位置",759, usePad?444:355);
    }
    if(isPlayerBatting())row(tag(battingTeam)+(usePad?(full?"方向 移動　A 強振　B 軽打　X バント":"方向 移動　A スイング"):(full?"矢印 移動　Space 打撃　3 バント":"矢印 移動　Space スイング")),803);
  }
  const tones={"PERFECT!":"#ffda50","GREAT!":"#77f5a0",GOOD:"#65e2ff",FAIR:"#ffb55c",MISS:"#ff9095"};
  // The scorebook's pitch object is a unique token even across restarts.
  let tracked=null;
  function trackContact(pitch) {
    tracked={pitch,card:battingFeedback};
  }
  function settled(pitch,play,label) {
    if(!tracked || tracked.pitch!==pitch || tracked.card!==battingFeedback || !battingFeedback.active)return;
    tracked=null;
    const f=battingFeedback;
    const out=play.text.match(/(二塁|三塁|本塁)走塁死/)?.[0];
    const outs={ゴ:"ゴロアウト",飛:"フライアウト",直:"ライナーアウト"};
    const result=play.doublePlay?"併殺打":play.result==="out"?(outs[play.code.at(-1)]||play.code):label;
    f.result=[result,out].filter(Boolean).join("・");
    f.settledAt=stamp();
  }
  function batGauge(g,x,y,w) {
    rect(x,y,w,10,"#547599",5);
    rect(x+w*g.start,y,w*(g.end-g.start),10,"#ffe057",4);
    const at=x+w*clamp(g.t,0,1);
    rect(at-3,y-5,6,20,white,3,ink,1.5);
    if(g.t<0||g.t>1)arrow(at,y+5,g.t<0?-1:1,0,white,6);
  }
  function feedbackTop(f,w,h,live) {
    if(!live)return 670-h;
    if(!current)return 838-h;
    const d=defenseState;
    const fielders=d.fielders.filter(v=>v===d.chosenFielder||v.role===d.coverage?.primary||v.role===current.focus);
    const points=[current.screen,...[...Object.values(defenseField.bases),...liveRunners(),
      ...fielders.map(v=>getDefenseFielderDrawPosition(v))].map(v=>project(current,v))];
    const clear=y=>points.every(p=>p.x>w+76||p.x< -35||p.y<y-52||p.y>y+h+80);
    // Keep the chosen corner until the ball or an active player approaches it.
    const y=[f.top,838-h,202].find(v=>v!=null&&clear(v));
    if(y!=null)f.top=y;
    return y;
  }
  function feedback() {
    const f=battingFeedback;
    if(!f.active || !f.lines?.length || prefs.feedback===2 || gamePhase==="gameover" || gamePhase==="menu")return;
    if(f.inning!==inning||f.half!==half||f.team!==battingTeam||f.pitcherId!==activePitcher?.id)return;
    const live=gamePhase==="defense", practice=isAnyPracticeMode(), detail=prefs.feedback===1;
    if(!live&&(isPitching||pendingPitch||stealState.active))return;
    const age=stamp()-(f.settledAt??f.startTime);
    const duration=detail?5200:1600;
    if(!practice&&age>duration)return;
    if(!f.result&&f.batterId!==activeBatter?.id)return;
    ctx.save();
    if(!practice)ctx.globalAlpha=clamp((duration-age)/280,0,1);
    const w=detail?400:368, x=18;
    const soft="#b9dafa", tone=tones[f.grade?.rank]||sky;
    if(f.result&&!live) {
      // Only a named receipt survives the batting-order advance.
      card(x,606,w,60,"#081f42ed");
      text(f.name,x+15,636,18,soft,"left",132);
      text(f.result,x+w-15,636,21,yellow,"right",w-166);
      ctx.restore();return;
    }
    const pending=live && defenseState.livePath?.nearFence && !defenseState.clearedFence
      && !defenseState.surfaceContact && !defenseState.unifiedCircleCatchComplete;
    const metrics=[Number.isFinite(f.speed)&&Math.round(f.speed)+" km/h",
      Number.isFinite(f.angle)&&Math.round(f.angle)+"°",
      !pending&&Number.isFinite(f.carry)&&"推定 "+Math.round(f.carry)+" m"].filter(Boolean);
    const h=(detail&&!f.bunt?210:182)+(metrics.length?0:-24);
    const y=feedbackTop(f,w,h,live);
    if(y==null){ctx.restore();return;}
    ctx.translate(x,y);
    rect(0,4,w,h,"#05183248",15);
    rect(0,0,w,h,"#081e40f2",15,"#c5e5ff",2);
    rect(3,3,w-6,43,tint(3,43,"#1a528f","#113665"),12);
    rect(13,12,5,25,tone,2);
    if(detail&&!f.bunt){
      text("打撃チェック",26,14,14,soft,"left",112);
      text("ミート評価",26,33,18,white,"left",112);
    }else text(f.bunt?"バント評価":"打撃チェック",26,24,18,white,"left",112);
    const rank=f.grade?.rank||(f.bunt?"BUNT":"");
    const pop=!prefs.motion&&age<200&&["PERFECT!","GREAT!"].includes(rank)?Math.sin(Math.PI*age/200):0;
    text(rank,w-82,24,25+pop*2,tone,"right",w-224);
    if(f.grade||f.bunt){
      rect(w-73,8,63,32,tone,9);
      text(f.grade?.score??f.buntScore,w-41,24,25,ink,"center",57);
    }
    const row=(label,value,cy,color=white)=>{
      text(label,15,cy,16,soft,"left",97);
      text(value,119,cy,18,color,"left",w-132);
    };
    row(f.bunt?"当たり":"タイミング",f.bunt?f.touch:f.timing,63,Math.abs(f.timeDiff)<=25&&!f.bunt?"#8ef5cb":white);
    if(f.bunt)row("方向入力",f.aim,87);
    else {
      text("バットの芯",15,87,16,soft);
      text(f.core,119,87,18,white,"left",detail?w-135:116);
      if(f.gauge){
        if(detail){
          text("根元",15,113,15,soft);
          batGauge(f.gauge,67,108,w-134);
          text("先端",w-15,113,15,soft,"right");
        }else batGauge(f.gauge,246,82,w-264);
      }
    }
    const courseY=detail&&!f.bunt?139:111;
    row("コース",f.course,courseY);
    const base=courseY+15;
    rect(14,base,w-28,1,"#6185aa",0);
    const type=f.foul?(live?"ファウル方向":"ファウル"):f.description;
    text(f.result||type||"打球",15,base+17,21,yellow,"left",w-177);
    text(f.direction||"",w-15,base+17,17,white,"right",142);
    if(metrics.length){
      text("打球",15,base+40,15,soft);
      text(metrics.join("    /    "),64,base+40,17,white,"left",w-80);
    }
    ctx.restore();
  }
  function banner(s,age,duration,color,strong=false) {
    if(age<0 || age>duration || !s)return;
    const w=clamp(56+s.length*(strong?26:21),154,gamePhase==="defense"?420:760),h=strong?57:46;
    const x=640-w/2, y=gamePhase==="defense"?22:151;
    if(gamePhase==="defense"&&current&&Math.abs(current.screen.x-640)<w/2+28&&current.screen.y<115)return;
    ctx.save();ctx.globalAlpha=clamp((duration-age)/150,0,1);
    ctx.translate(0,prefs.motion?0:-12*Math.max(0,1-age/140)**2);
    card(x,y,w,h,color,h/2);text(s,640,y+h/2,strong?26:22,color===yellow?ink:white,"center",w-24);
    ctx.restore();
  }
  function effects() {
    if(hitEffect.active&&hitEffect.text?.startsWith("申告敬遠")&&gamePhase==="playing"){
      const age=stamp()-hitEffect.startTime;
      if(age>=0&&age<1100){
        ctx.save();
        ctx.globalAlpha=clamp((1100-age)/160,0,1);
        ctx.translate(0,68);
        card(442,146,396,78,navy,22);
        text("ベンチ指示",470,168,15,white);
        text(hitEffect.text,470,199,25,yellow);
        text("一塁",799,189,16,white,"center");
        if(typeof FieldMotion!=="undefined"&&!prefs.motion){
          const u=clamp(age/920,0,1);
          FieldMotion.render(ctx,{team:fieldingTeam(),runner:false,action:"ready",dir:4,x:618,
            y:216,height:42+18*Math.min(1,u*4),time:age/1000,phase:0,seed:1,stride:0});
          FieldMotion.render(ctx,{team:battingTeam,runner:true,action:"run",dir:6,x:663+100*u,
            y:216,height:59,time:age/1000,phase:0,seed:0,stride:u*2,moving:u<1,speed:188,strideLength:100});
        }
        ctx.restore();return;
      }
    }
    const cue=matchEvents?.banner(stamp());
    if(cue && (stamp()-changeAt>1370 || stamp()-changeAt<320)){
      return banner(cue.text,stamp()-cue.at,cue.duration??1080,cue.defense?red:cue.level>=3?yellow:blue,true);
    }
    if(!hitEffect.active || !matchInProgress() || stamp()-changeAt>=320&&stamp()-changeAt<=1370)return;
    const s=hitEffect.text||"",major=/三振|四球|ホームラン|ヒット|塁打|併殺|ダブル|サヨナラ|チェンジ/.test(s);
    const c=/ホームラン|サヨナラ/.test(s)?yellow:/アウト|三振|ストライク/.test(s)?red:/セーフ|四球/.test(s)?"#008e74":blue;
    banner(s,stamp()-hitEffect.startTime,major?1000:680,c,major);
  }
  function pitchAim() {
    if (!isPitchingPracticeMode() || gamePhase!=="playing" || pickoffMode || ball.inPitch) return;
    const pad=touchControlState.enabled ? getTouchVirtualGamepad() : getGamepadForTeam(fieldingTeam());
    const aim=pendingPitch?.aimCourse ?? getGamepadPitchCourse(pad);
    // 球種選択までは制球の球径を目安にし、選択後は誤差を加える前の位置で固定。
    const radius=getPitchRadius(pendingPitch?.typeKey ?? "normal");
    const x=pendingPitch?.intendedX ?? getPitchCourseTargetX(aim,radius);
    const gap=getPitchGapBalls(x,radius);
    const color=gap>0 ? "#ffb665" : yellow;
    const y=getHomePlateBottomY()+9;
    arrow(x,y,0,-1,navy,14);
    arrow(x,y,0,-1,color,10);
    const side=aim.direction<0?"左":"右";
    const label=!aim.direction ? "中央" : gap>=.05
      ? side+"　"+gap.toFixed(1)+"球分 外す"
      : side+((aim.edgeFraction??1)===1 ? "　ぎりぎり" : "　ゾーン内");
    rect(field.plateX-102,y+11,204,33,"#081e40f2",12,"#c5e5ff",2);
    text("狙い　"+label,field.plateX,y+28,17,color,"center",184);
  }
  function hud() {
    if(!matchInProgress())return;
    const now=stamp(),steal=isStealOverviewActive(), live=gamePhase==="defense"||steal;
    if(!live)current=null;
    ctx.save();
    const key=inning+"-"+half;
    if(key!==inningKey){if(inningKey)changeAt=now;inningKey=key;}
    if(shell.dataset.attack!==battingTeam)shell.dataset.attack=battingTeam;
    scoreboard(now,live);
    if(!live){
      nameplates(now);
      drawChanges(now);
      if(pickoffMode&&isPlayerPitching())banner("牽制　方向 ＋ A",300,650,navy);
      pitchAim();
    }
    if(live&&!steal){
      playMarks();
      const hit=defenseState.battedBall;
      if(hit&&!defenseState.pickoff&&now-defenseState.startTime<2100&&!(current?.screen.x>965&&current?.screen.y<110)){
        const msg=hit.fenceOver&&!defenseState.clearedFence?("打球速度 "+hit.exitSpeedKmh+"km/h"):getBattedBallMetricText(hit);
        rect(1026,20,232,41,"#0c2e58ed",11,"#fff");
        text(msg,1142,41,20,yellow,"center",212);
      }
    }
    if(steal) {
      const s=stealState;
      const call=s.decision?(s.decision.out?"盗塁アウト":"セーフ"):s.returning?"帰塁":s.partner?"重盗":"盗塁";
      const top=canReturnStealHome()?(s.returnCalled?"本塁返球 指示済み":"本塁返球 2 ／ ↓＋A"):
        s.throw?.targetBase?getBaseLabel(s.throw.targetBase)+"  "+call:call;
      card(1034,21,223,44,navy);text(top,1145,44,20,yellow,"center");
    }
    if(!live && ball.inPitch && !pendingPitch && ball.pitchStartTime!==released){
      released=ball.pitchStartTime; pitchAt=ball.pitchStartTime; speed=currentPitchSpeedKmh; pitch=currentPitchType;
    }
    if(!live && speed && now-pitchAt<1870 && !pendingPitch && now-pitchAt>160) {
      const highlight=speed>=150;
      const x=1070,y=122;
      card(x,y,192,60,tint(y,60,"#1765ab","#102947"));
      text(speed,x+87,y+30,39,highlight?yellow:white,"right");
      text("km/h",x+96,y+21,16,white);
      text(pitchTypes[pitch]?.label??"",x+96,y+42,17,"#d7f2ff");
    }
    if(!live&&!isPitching&&!pendingPitch&&now-changeAt>=320)
      banner(matchEvents?.changeText()??"チェンジ　"+inning+"回"+(half==="top"?"表":"裏")+"　"+teamLabel(battingTeam)+"の攻撃",now-changeAt-320,1050,navy,true);
    help(now,live);
    if(!live)drawPitchingMilestoneStatus();
    ctx.restore();
  }
  const panel=byId("displayOptions");
  for(const [k,[title,...items]] of Object.entries(config)) {
    const label=document.createElement("label"),select=document.createElement("select");
    label.textContent=title;
    items.forEach((item,i)=>select.add(new Option(item,String(i))));
    select.value=String(prefs[k]);
    select.onchange=()=>{
      prefs[k]=Number(select.value);
      try{localStorage.setItem(storage,JSON.stringify(prefs));}catch{}
    };
    label.append(select);panel.append(label);
  }
  const overlay=byId("suspendedMatch");
  function menu() {
    if(!matchInProgress()||gameClock.suspended)return;
    suspendMatch();
  }
  function syncPause(){
    byId("pauseStatus").textContent=inning+"回"+(half==="top"?"表":"裏")+"　"+teamLabel("away")+" "+scores.away+" − "+scores.home+" "+teamLabel("home");
    byId("pauseMatchup").textContent=(battingOrderIndex[battingTeam]+1)+"番　"+activeBatter.name+"　／　投手　"+activePitcher.name;
    for(const team of teamIds){
      const button=byId(team+"Change");
      button.disabled=!canOpenPauseMenu()||pauseMenuState.active||(gameMode==='single'&&team!==playerTeam);
      button.textContent=(team==="away"?"A":"B")+"　"+(team===battingTeam?"代打・代走":"投手交代");
    }
    for(const id of ["pauseRecords","pauseRanking"])byId(id).disabled=isAnyPracticeMode();
    byId("pauseFx").textContent="効果音 "+(audioSettings.soundEffects?"ON":"OFF");
    byId("pauseMusic").textContent="BGM "+(audioSettings.bgm?"ON":"OFF");
  }
  byId("viewSettings").onclick=menu;
  byId("pauseFx").onclick=()=>{setSoundEffectsEnabled(!audioSettings.soundEffects);syncPause()};
  byId("pauseMusic").onclick=()=>{setBgmEnabled(!audioSettings.bgm);syncPause()};
  byId("pauseExit").onclick=()=>{resumeMatch();showMenu()};
  for(const team of teamIds)byId(team+"Change").onclick=()=>{
    if(!canOpenPauseMenu()||byId(team+"Change").disabled)return;
    resumeMatch();
    if(openPauseMenu(team)){
      pauseMenuState.mode="main";
      pauseMenuState.previousMenus=[];
    }
  };
  overlay.addEventListener("keydown",e=>{
    if(e.repeat&&["Escape","Enter","Space"].includes(e.code))e.preventDefault();
    else if(e.code==="Escape"){e.preventDefault();resumeMatch();}
    if(e.code==="Tab"){
      const controls=[...overlay.querySelectorAll("button:enabled, select")];
      const pos=controls.indexOf(document.activeElement);
      if(pos===0&&e.shiftKey||pos===controls.length-1&&!e.shiftKey){
        controls[e.shiftKey?controls.length-1:0].focus();e.preventDefault();
      }
    }
    e.stopPropagation();
  });
  function reset(){
    matchReport?.resetInfo?.();
    changes.length=0;
    tracked=null;
    released=0;pitchAt=changeAt=scoreAt=-Infinity;
    snapshot=inningKey=batterKey="";cam=cameraOwner=current=null;
  }
  return {hud,feedback,effects,camera,prefs,reset,syncPause,menu,substitution,trackContact,settled,
    input:pad=>{usePad=pad;},get frame(){return current;},project};
})();
