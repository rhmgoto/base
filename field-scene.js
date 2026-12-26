"use strict";

// Read-only bridge from the game to the shared field and preview renderer.
// No writes to a fielder, runner, throw, ball, camera or game clock.
fieldScene = (() => {
  const F=FieldMotion;
  const {pt,between,direction,smooth,cue}=F;
  const {first,second,third,home}=defenseField.bases;
  const mound=pt(home.x,(home.y+second.y)/2);
  const byBase={home:"CA",first:"1B",second:"2B",third:"3B"};
  const length=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
  const toward=(p,q)=>pt(q.x-p.x,q.y-p.y);
  const clock=()=>pauseMenuState.active?pauseMenuState.startedAt:gameNow();
  const track=F.tracker();
  let owner,view;
  const facing=new Map(), gaze=new Map();
  function begin(play,camera) {
    const now=clock(),time=(now-play.startTime)/1000;
    if(owner!==play || time<view.time) {
      track.reset();facing.clear();gaze.clear();owner=play;
    }
    const steal=play===stealState;
    const overview=isInfieldOverviewActive();
    // Infinity is the uncommitted manual-throw sentinel, never a known target.
    const toss=Number.isFinite(play.throw?.startTime) && !play.throw.manualWait ? play.throw : null;
    const height=overview?F.sizes.infield:F.sizes.field;
    const scale=camera.scale||1;
    view={time,now,camera,scale,overview,height,steal,toss,players:[],labels:[],
      secured:steal || hasFielderSecuredBall(time),surface:getCurrentStadium().surface,
      from:null,to:null,held:null,contact:null,release:null,lift:0};
    if(matchView)view.labels.push({x:12,y:12,w:316,h:171});
    if(toss) {
      view.released=time>=toss.startTime;
      view.caught=time>=toss.endTime;
      view.sourceAtCatch=!steal && play.chosenFielder && !play.pickoff
        && length(toss.from,play.target)<3;
    }
  }
  function dirt(p) { return isFieldDirt(p); }
  function actor(key,p,face,runner=false) {
    const m=track.sample(key,view.time,p,face,runner);
    return Object.assign(m,{key,x:p.x,y:p.y,height:view.height,worldHeight:view.height,dirt:dirt(p),team:runner?battingTeam:fieldingTeam()});
  }
  function look(m,p) {
    const v=toward(m,p);
    m.dir=direction(v.x,v.y,facing.get(m.key)??m.dir);
  }
  function enqueue(m) {
    facing.set(m.key,m.dir);
    view.players.push(track.commit(m.key,m));
  }
  function local(m,p) {
    return pt((p.x-m.x)*464/m.height,(p.y-m.y)*464/m.height);
  }
  function world(m,p) {
    return pt(m.x+p.x*m.height/464,m.y+p.y*m.height/464);
  }

  function catchType(visual,hit) {
    if(visual.catchStyle==="jump")return "jumpCatch";
    const edge=visual.edgeCatchRatio;
    const lateral=Math.abs(visual.fromX-visual.point.x);
    if(edge>=.88 && lateral>=visual.catchRadius*.67 && visual.catchStyle==="stretch")return "diveCatch";
    if(!visual.caughtInAir)return lateral>visual.catchRadius*.61 && edge>.64 ? "reachCatch":"groundCatch";
    if(visual.catchStyle==="stretch" && lateral>32)return "reachCatch";
    return hit.trajectory==="liner" || isLinerTypeBattedBall(hit) ? "linerCatch":"flyCatch";
  }
  // Project the existing height onto the larger artwork close to a high
  // catch. World x/y, shadow, height, flight and the catch circle are unchanged.
  function highPocket(m,y,height,dist,radius) {
    if(height<=0)return 0;
    const reach=getLiveCircleCatchReachHeight();
    const extension=smooth(.05,.79,height/reach);
    const proximity=1-smooth(radius+35,radius+390,dist);
    const top=m.y-m.height*1.055-Math.max(0,height-reach)*.48;
    return Math.max(0,y-top)*extension*proximity;
  }
  function lift() {
    return owner===defenseState && !view.released?view.lift:0;
  }
  function fieldBall(m,player,coverOnly=false) {
    const {time,overview,toss,secured}=view;
    const play=defenseState,hit=play.battedBall;
    if(!hit || hit.fenceOver || play.pickoff)return;
    const recovery=play.errorRecovery;
    if(recovery && recovery.originalRole===player.role) {
      const age=time-recovery.startTime;
      const missed=recovery.type==="drop" && Math.abs(recovery.start.x-m.x)>65;
      if(age<.24 && recovery.type==="drop") {
        const h=recovery.initialHeight;
        const offset=overview?getInfieldBallDisplayHeight(h):getDefenseBallVisualHeightOffset(h,hit);
        const y=recovery.start.y-offset;
        const extra=highPocket(m,y,h,0,getFielderCatchRangeRadius(player,hit));
        view.lift=extra*(1-smooth(0,.24,age));
        m.target=local(m,pt(recovery.start.x,y-extra));
      }
      if(age<(missed?.64:m.moving?.28:.7)) {
        m.side=Math.sign(recovery.start.x-m.x)||1;
        cue(m,missed?"missDive":recovery.type,age);
        return;
      }
    }
    const chosen=player.role===play.chosenFielder?.role;
    const caught=chosen && secured && !play.rundown && !play.heldBallBase && (!toss||view.sourceAtCatch);
    if(caught && (!toss || !view.released)) {
      const visual=play.catchVisual,point=visual?.point||play.target;
      const age=time-(visual?.startTime??play.outcome.fieldingTime);
      const action=visual?catchType(visual,hit):"groundCatch";
      const full=action==="diveCatch"?.54:action==="linerCatch"?.24:.38;
      const gap=toss?toss.startTime-(visual?.startTime??play.outcome.fieldingTime):Infinity;
      const span=Math.min(1,Math.max(.06,gap*.52)/full);
      const source=visual?pt(visual.fromX,visual.shadowY):point;
      const contact=visual?getDefenseCatchMotion(m.x,m.y,visual.startTime,overview)?.gloveWorld:point;
      m.moving=false;
      look(m,length(m,source)>9?source:home);
      if(age<full*span) {
        const target=contact||source;
        const rise=visual?.caughtInAir?highPocket(m,target.y,visual.heightAtContact,0,visual.catchRadius):0;
        m.target=local(m,pt(target.x,target.y-rise));
        m.side=Math.sign(source.x-m.x)||1;
        cue(m,action,age,span);
      } else m.action="holdBall";
      view.contact=m;
      view.held=m;
      return;
    }
    if(play.unifiedCircleCatchComplete||play.rundown||secured||hit.wallHit)return;
    // 切り替え直後はまだ前フレームとの位置差がない。守備側の実際の目標へ踏み出す。
    if(overview && time<.1 && !m.distance && !recovery && isInfielderRole(player.role)) {
      const goal=getDefenseFielderMovementTarget(player,time);
      if(goal && length(m,goal)>1) {
        look(m,goal);
        m.action="run";m.moving=true;m.acceleration=1;
        m.speed=getFielderSpeed(player)*.5;
      }
    }
    // A distant cover man still takes his first step but does not reach for a catch.
    if(coverOnly)return;
    // Anticipate only a nearby playable ball. The simulation alone decides
    // who actually gets it, including picks by a non-selected backup.
    const radius=getFielderCatchRangeRadius(player,hit);
    const distance=length(m,ball);
    if(distance>radius+390)return;
    const height=getDefenseBallHeightAtPoint(0,time);
    const offset=overview?getInfieldBallDisplayHeight(height,hit):getDefenseBallVisualHeightOffset(height,hit);
    const air=isCaughtAirBattedBallAtTime(hit,time,height);
    if(air && !recovery && time>hit.ballTime*.44) {
      view.lift=Math.max(view.lift,highPocket(m,ball.y-offset,height,distance,radius)
        *smooth(.44,.62,time/Math.max(.01,hit.ballTime)));
    }
    if(distance>radius+80)return;
    const reach=getLiveCircleCatchReachHeight();
    const amount=(1-smooth(radius+5,radius+80,distance))*(1-smooth(reach,reach+62,height));
    if(amount<.025)return;
    const ratio=distance/Math.max(1,radius);
    const visual={point:m,fromX:ball.x,caughtInAir:air,edgeCatchRatio:ratio,catchRadius:radius,
      catchStyle:getDefenseCatchStyle(ratio,height,air)};
    const action=catchType(visual,hit);
    if(amount>.32)look(m,ball);
    m.side=Math.sign(ball.x-m.x)||1;
    m.target=local(m,pt(ball.x,ball.y-offset-view.lift));
    cue(m,action,-.21*(1-amount));
  }

  function send(m) {
    const {toss,time}=view;
    if(!toss || length(toss.from,toss.to)<1)return;
    const age=time-toss.startTime;
    const distance=length(toss.from,toss.to);
    const quick=!view.sourceAtCatch && defenseState.completedThrowOuts?.length;
    const kind=distance<320 || quick && distance<1030 ? "toss":distance>1140?"longThrow":"throw";
    const prepare=toss.prepareStartTime??toss.startTime-.29;
    const window=Math.max(0,toss.startTime-prepare);
    // Reserve the beginning of a CPU exchange for the catch and gather.
    const span=Math.min(kind==="longThrow"?.65:.42,window*(view.sourceAtCatch?.48:1));
    if(age < -span || age>(kind==="longThrow"?.46:.31))return;
    look(m,toss.to);
    m.moving=false;
    cue(m,kind,age,span);
    view.from=m;
    if(!view.released)view.held=m;
    else if(age<.13) view.release=world(m,F.skeleton({...m,phase:0}).hands[0]);
  }
  function receive(m) {
    const {toss,time}=view;
    if(!toss)return;
    const age=time-toss.endTime;
    look(m,toss.from);
    if(age>=0) {view.held=m;m.action="holdBall";}
    if(age>=-.34 && age<.34) {
      cue(m,"receive",age);
      if(toss.receiverOnBase!==false && length(m,toss.to)<m.height*.52) {
        m.plant=local(m,toss.to);
        m.plant.y-=34;
      }
      const v=toward(m,toss.from),d=Math.max(1,length(m,toss.from));
      m.target=pt(198*v.x/d+25*F.vector(m.dir).y,-163+82*v.y/d);
    }
    view.to=m;
  }
  function tag(m,runner,age,span) {
    if(!runner || age < -span || age>.4)return;
    look(m,runner);
    cue(m,"tag",age,span);
    m.target=local(m,pt(runner.x,runner.y-view.height*.19));
    const distance=Math.hypot(m.target.x,m.target.y+135);
    if(distance>228) m.target=between(pt(0,-135),m.target,228/distance);
    m.moving=false;
    view.held=m;
  }
  function coverAction(m,base) {
    const {toss,time}=view,play=defenseState;
    if(toss)receive(m);
    else {view.held=m;m.action="holdBall";}
    if(view.caught && toss.playType==="tag" && view.held===m) {
      const runner=toss.outResult?.runner||[play.runner,...play.baseRunners].find(r=>r?.targetBase===base);
      if(runner && length(runner,defenseField.bases[base])<84)
        tag(m,runner,time-(toss.tagTime??toss.endTime),.14);
    }
  }
  function relayAction(m,r) {
    const {time,toss}=view;
    const age=time-r.at;
    if(age<-.26||time>r.release+.28)return;
    m.moving=false;
    if(age<.04) {
      look(m,toss.from);cue(m,"receive",age);
      m.target=pt(100*F.vector(m.dir).x,-174);
    } else {
      look(m,toss.to);cue(m,"throw",time-r.release,r.release-r.at-.04);
    }
    view.relay=m;
    if(time>=r.at && time<r.release)view.held=m;
  }
  function fielder(x,y,role,name,chosen,player) {
    const m=actor("defense:"+role,pt(x,y),toward({x,y},home));
    Object.assign(m,{role,name,chosen});
    const {toss,time}=view,job=defenseState.coverage?.jobs[role];
    if(job) {
      const watch=defenseState.rundown || (view.released ? toss.to : ball);
      const dir=direction(watch.x-x,watch.y-y,gaze.get(role)??m.dir);
      gaze.set(role,dir);
      const turn=(dir-m.dir+8)%8;
      if(m.moving) {
        if(m.action==="run" && m.speed>222)m.action="sprint";
        m.face=(m.dir+(turn===0||turn===4?0:turn<4?1:7)+8)%8;
      } else if(m.action==="ready" && job.kind!=="back") {
        m.action="alert";m.dir=dir;
      }
      const coverOnly=!chosen && job.kind!=="primary" && job.kind!=="secondary"
        && length(m,ball)>getFielderCatchRangeRadius(player,defenseState.battedBall)+50;
      fieldBall(m,player,coverOnly);
    } else fieldBall(m,player);
    if(toss?.relay?.role===role)relayAction(m,toss.relay);
    if(view.coverRole===role)coverAction(m,view.coverBase);
    if(chosen && (view.sourceAtCatch || defenseState.stealRundown && view.toss && length(m,view.toss.from)<5))send(m);
    enqueue(m);
  }
  function basePlayer(base,p,role=byBase[base]) {
    const side=base==="second" || base==="third"?-1:1;
    const shifted=pt(p.x+side*view.height*.48,p.y-view.height*.03);
    const m=actor("base:"+base,shifted,toward(shifted,mound));
    const entry=selected[fieldingTeam()]?.batters?.find(e=>e.role===role);
    const occupied=!view.steal && defenseState.fielders.some(f=>f.role===role);
    m.role=occupied?getBaseLabel(base)+" 受け手":role;
    m.name=occupied?"":entry?.player?.name||"";
    return m;
  }
  function support() {
    const {toss,time,now}=view,play=defenseState;
    const chase=play.rundown;
    // Support actors are presentation-only in the existing game. Reuse
    // the base identity as the next thrower on a relay.
    if(toss && !view.sourceAtCatch && !chase && time<=toss.startTime+.47
      && !(play.stealRundown && length(play.chosenFielder,toss.from)<5)) {
      const base=Object.keys(byBase).find(b=>length(defenseField.bases[b],toss.from)<2);
      const m=base?basePlayer(base,toss.from):actor("source",toss.from,toward(toss.from,toss.to));
      if(!base)m.role=play.pickoff&&!play.stealRundown?"P":"SS";
      if(!view.released){m.action="holdBall";view.held=m;}
      send(m);enqueue(m);
    }
    const base=toss?.targetBase||play.heldBallBase;
    // A playable infielder who made it to the bag replaces the base
    // receiver. Never draw an extra person on the same spot.
    const coverRole=play.coverage?.cover[base];
    const cover=coverRole && play.fielders.find(f=>f.role===coverRole);
    if(!chase && base && cover && length(getDefenseFielderDrawPosition(cover),defenseField.bases[base])<view.height*.48) {
      view.coverRole=coverRole;
      view.coverBase=base;
    } else if(!chase && base) {
      const p=getDefenseBasePointByName(base);
      const m=basePlayer(base,p);
      coverAction(m,base);
      enqueue(m);
    }
    if(chase) {
      const m=chase.moving?actor("carrier",chase,toward(chase,getDefenseBasePointByName(chase.targetBase)))
        :basePlayer(chase.targetBase,chase);
      m.role=m.role||chase.fielder.role;m.chosen=true;
      m.action=chase.moving?"carry":"holdBall";view.held=m;
      if(toss && !chase.moving)receive(m);
      const action=play.tagPresentation;
      if(action && !action.resumed && now<action.until)tag(m,action.runner,(now-action.contactAt)/1000,.32);
      else if(chase.tagCandidate)tag(m,chase.tagCandidate,time-chase.tagSince-.12,.12);
      else {
        const last=play.completedThrowOuts?.at(-1);
        if(last?.outType==="tag" && length(m,last.runner)<93)tag(m,last.runner,time-last.time,.12);
      }
      enqueue(m);
    }
  }

  function runner(r,key,stealing=false,attempt=stealState) {
    const {time}=view;
    const play=stealing?attempt:defenseState;
    const route=stealing?play.route:r.route;
    const target=stealing?play.targetBase:r.targetBase;
    const arrival=stealing?play.arrivalTime:r.arrivalTime;
    const start=stealing?play.offset||0:r.routeStartTime??0;
    const duration=arrival-start;
    const waiting=time<start;
    const running=duration>0 && !waiting && time<arrival && !r.arrived;
    const destination=route?.at(-1)||mound;
    const from=route?.at(-2)||r;
    const toBase=toward(from,destination);
    const m=actor(key,r,running?toBase:toward(r,mound),true);
    m.name=r.name || (key==="batter"?activeBatter?.name:"");
    const watching=r.readingFly||r.checkLead;
    const returning=play.returning||r.returning||r.flyReturnRequired||(!watching&&target===r.startBase);
    const margin=view.toss && target && view.toss.targetBase===target ? arrival-view.toss.endTime : -Infinity;
    const contest=stealing||returning||play.rundown||play.heldBallBase===target||
      (margin>-.54 && margin<.73);
    const slideTime=Math.min(.35,duration*.43);
    const age=time-arrival;
    const slide=duration>.12 && !watching && contest && !play.battedBall?.fenceOver && !play.battedBall?.groundRuleDouble
      && !(key==="batter" && target==="first" && !returning)
      && age>=-slideTime && age<.34;
    if(slide) {
      m.dir=direction(toBase.x,toBase.y);
      m.moving=age<-slideTime*.72 && m.moving;
      cue(m,returning || play.rundown && !stealing ? "runnerDive":"runnerSlide",age,slideTime);
    } else if (key==="batter" && target==="first" && r.arrived && !r.isOut
        && duration>.5 && age>=0 && age<.85 && !play.battedBall?.fenceOver) {
      // Follow-through only. The runner's legal position stays at first.
      const runOut=39*(1-(1-Math.min(1,age/.32))**2)*(1-smooth(.38,.85,age));
      const d=Math.max(1,length(from,destination));
      m.x+=runOut*toBase.x/d;m.y+=runOut*toBase.y/d;
      m.dir=direction(toBase.x,toBase.y);
      if(age<.32) {
        m.action="runnerPass";m.moving=true;m.speed=Math.max(0,240*(1-age/.32));
        m.stride=(m.stride+runOut/126)%1;
      } else {m.action="brake";m.brake=1-smooth(.32,.81,age);look(m,mound);}
    } else if(running) {
      if(!m.moving) {
        m.dir=direction(toBase.x,toBase.y);
        m.speed=r.speed||220;m.moving=true;m.action="runnerRun";
      }
      for(let i=1;i<(route?.length||0)-1;i++) {
        const d=length(m,route[i]);
        if(d<24) m.plantBase=local(m,route[i]);
        if(d<68) {
          const next=toward(route[i],route[i+1]);
          m.face=direction(next.x,next.y,m.dir);
          m.turn=(1-smooth(0,68,d))*(m.dir<4?-1:1);
        }
      }
      if(time<r.turnUntil)m.action="runnerTurn";
      else if(time-start<.19)m.action="runnerStart";
      else if(returning && !m.turn)m.action="runnerReturn";
      if(watching||r.retreatBase)look(m,ball);
    } else if(watching||time<r.turnUntil) {
      m.moving=false;
      m.action=r.airRead&&duration>0&&age<.16||time<r.turnUntil?"brake":"runnerLead";
      if(m.action==="brake")m.brake=1-smooth(0,.16,Math.max(0,age));
      look(m,ball);
    } else if(waiting || (!r.arrived && !r.running && !stealing)) {
      m.action="runnerLead";m.moving=false;
      if(length(r,destination)>8)look(m,destination);
    }
    if(stealing&&stealState.decision&&!returning&&r.arrived&&!slide&&
       !stealAttemptOut(stealState,attempt)&&count.outs+Number(count.strikes>=3)<3&&
       !(attempt!==stealState&&count.outs+Number(count.strikes>=3)+Number(stealAttemptOut(stealState,stealState))>=3)){
      m.action="celebrate";m.moving=false;m.cheer=.56;
    }
    enqueue(m);
  }

  function stealOverview() {
    const {time,toss,now,scale}=view;
    const catcher=basePlayer("home",home);
    catcher.dir=4;
    const age=(now-stealState.catcherCaughtAt)/1000;
    if(age<.34)cue(catcher,"receive",age);
    else catcher.action="holdBall";
    view.held=catcher;
    if(toss?.relayHome){
      const pivot=basePlayer(toss.role==="P"?"cut":"second",toss.from,toss.role);
      view.held=null;catcher.action="ready";
      if(!view.released)view.held=pivot;
      send(pivot);enqueue(pivot);receive(catcher);
    }else if(toss && toss.targetBase!=="home") {
      if(view.released) {view.held=null;catcher.action="ready";}
      send(catcher);
      if(stealState.cutPoint){
        const cover=basePlayer("cut",stealState.cutPoint,"P");
        cover.action="ready";
        look(cover,toss.from);
        if(stealState.returnCalled&&!stealState.passedCut)cue(cover,"receive",time-stealState.cutAt);
        enqueue(cover);
      }
      const receiver=basePlayer(toss.targetBase,toss.to);
      receive(receiver);enqueue(receiver);
    }
    if(toss&&view.caught&&stealAt(stealState,toss.targetBase)){
      const target=toss.targetBase==="home"?catcher:view.to;
      const age=stealState.decision?.out?(now-stealState.decision.startedAt)/1000-.24:time-toss.tagTime;
      tag(target,stealAt(stealState,toss.targetBase).runner,age,.24);
    }
    enqueue(catcher);
    for(const base of ["first","second","third"]) {
      if(!bases[base]||base===stealState.startBase||base===stealState.partner?.startBase)continue;
      runner({...defenseField.bases[base],arrived:true},"waiting:"+base);
    }
    runner(stealState.runner,"steal",true);
    if(stealState.partner)runner(stealState.partner.runner,"secondSteal",true,stealState.partner);
    flush();
    let p=attached();
    if(!p && toss) {
      const u=clamp((time-toss.startTime)/toss.throwTime,0,1);
      p=between(toss.from,toss.to,u);p.y-=Math.sin(u*Math.PI)*34;
      p=flight(p);
      ctx.save();ctx.strokeStyle="#aee7ff";ctx.lineWidth=3/scale;
      ctx.setLineDash([12,10]);drawLine(toss.from.x,toss.from.y,p.x,p.y);ctx.restore();
    }
    if(p)icon(p,6/scale);
  }
  function inset(r,player,throwState,elapsed,tagAmount,caught) {
    const age=elapsed-(throwState?.endTime??Infinity);
    const h=F.sizes.inset;
    const p={x:player.x,y:player.y,height:h,team:battingTeam,time:elapsed,seed:0,runner:true,
      dir:direction(202-player.x,325-player.y),stride:elapsed*1.85%1,moving:!r.arrived,speed:r.speed||220};
    p.action=p.moving?"runnerRun":"runnerReady";
    if(length(player,pt(202,325))<34 && (r.arrived||caught))cue(p,"runnerSlide",0,.3);
    const m={x:236,y:325,height:h,team:fieldingTeam(),dir:2,time:elapsed,seed:0,action:"ready"};
    if(caught || tagAmount!=null) {
      cue(m,"tag",0,.32);m.level=tagAmount??1;
      m.target=local(m,pt(Math.max(194,player.x),player.y-13));
    } else if(age>-.31)cue(m,"receive",age);
    F.render(ctx,p);
    const pose=F.render(ctx,m);
    if(pose && (caught||tagAmount!=null))drawBaseballIcon(pose.glove.x,pose.glove.y,4);
  }
  function stealPitch(r,elapsed,attempt=stealState) {
    const route=attempt.route;
    const v=toward(route[0],route.at(-1));
    const m={x:r.x,y:r.y,height:95,time:elapsed,team:battingTeam,seed:0,runner:true,dir:direction(v.x,v.y),
      stride:elapsed*getStealRunnerSpeed(r)/126%1,moving:!r.arrived,speed:getStealRunnerSpeed(r),
      action:r.arrived?"runnerReady":"runnerRun"};
    const age=elapsed-attempt.arrivalTime;
    if(age>=-.3 && age<.34)cue(m,"runnerSlide",age,.3);
    F.render(ctx,m);
  }

  function icon(p,r) {
    ctx.save();
    ctx.strokeStyle="#163047";ctx.lineWidth=r*.46;
    ctx.beginPath();ctx.arc(p.x,p.y,r*1.23,0,Math.PI*2);ctx.stroke();
    drawBaseballIcon(p.x,p.y,r);
    ctx.restore();
  }
  function attached() {
    if(!view || owner!==(view.steal?stealState:defenseState))return null;
    if(view.released && !view.caught && !(view.relay && view.held===view.relay))return null;
    return view.held?.pose?.ball||null;
  }
  // The physics point, shadow, parabola and time of flight stay untouched.
  // Blend the sprite's endpoint offset out over the first/last few frames.
  function flight(p) {
    if(!view?.released || view.caught || !view.toss)return p;
    const {toss,time,release,to}=view;
    if (toss.relay && view.relay?.pose) {
      const {at,release,point}=toss.relay;
      const age=time<at?at-time:time-release;
      const grip=time<at?view.relay.pose.glove:view.relay.pose.hand;
      if (age>=0 && age<.09) {
        const blend=1-smooth(0,.09,age);
        return pt(p.x+(grip.x-point.x)*blend,p.y+(grip.y-point.y)*blend);
      }
    }
    const lead=Math.min(.12,toss.throwTime*.32);
    if(release && time<toss.startTime+lead) {
      const amount=1-smooth(0,lead,time-toss.startTime);
      return pt(p.x+(release.x-toss.from.x)*amount,p.y+(release.y-toss.from.y)*amount);
    }
    if(to?.pose && time>toss.endTime-lead) {
      const amount=1-smooth(0,lead,toss.endTime-time);
      const target=to.pose.glove;
      return pt(p.x+(target.x-toss.to.x)*amount,p.y+(target.y-toss.to.y)*amount);
    }
    return p;
  }
  function contact() {
    return owner===defenseState?view?.contact?.pose?.glove:null;
  }

  // Resolve labels in screen space after all players have been positioned.
  // The camera, the scale and the uniform stay independent of selection.
  function project(p) {
    return pt(view.camera.x+p.x*view.scale,view.camera.y+p.y*view.scale);
  }
  function place(x,y,w,h) {
    const rects=view?.labels||[];
    const candidates=[[0,0],[0,-h-5],[0,h+5],[w*.58+34,0],[-w*.58-34,0],
      [w*.58+34,h+6],[-w*.58-34,h+6],[0,-2*h-9],[0,2*h+9]];
    let best,least=Infinity;
    for(const [dx,dy] of candidates) {
      const r={x:clamp(x-w/2+dx,9,canvas.width-w-9),y:clamp(y-h/2+dy,12,canvas.height-h-12),w,h};
      let score=0;
      for(const b of rects) {
        score+=Math.max(0,Math.min(r.x+w,b.x+b.w)-Math.max(r.x,b.x)+3)*
          Math.max(0,Math.min(r.y+h,b.y+b.h)-Math.max(r.y,b.y)+3);
      }
      if(score<least) {best=r;least=score;}
      if(!score)break;
    }
    rects.push(best);
    return best;
  }
  function label(m) {
    const anchor=project(pt(m.pose.center,m.pose.top));
    const selected=m.chosen||view.held===m;
    const mode=matchView?.prefs.names??0;
    const controlled=selected && isPlayerFielding();
    if(mode===3 || mode===2&&!controlled || mode===0&&!selected&&m!==view.to&&!m.runner)return;
    const prefix=controlled?(fieldingTeam()==="away"?"1P ":"2P "):"";
    const text=prefix+(m.role==="P"?"投":m.role||"")+(m.name?"  "+m.name:"");
    ctx.font="900 "+(view.overview?16:17)+"px Meiryo,sans-serif";
    const w=Math.min(148,Math.ceil(ctx.measureText(text).width)+19),h=view.overview?23:25;
    const r=place(anchor.x,anchor.y-17,w,h);
    ctx.fillStyle=selected?(controlled?(fieldingTeam()==="away"?"#66dcff":"#ffcb54"):"#ffdb72"):"#12305afa";
    ctx.strokeStyle=selected?"#5f451d":"#eefaffb3";ctx.lineWidth=1.25;
    roundRect(r.x,r.y,w,h,7);ctx.fill();ctx.stroke();
    ctx.fillStyle=selected?"#21253b":"#fff";
    ctx.textAlign="center";ctx.textBaseline="middle";
    ctx.fillText(text,r.x+w/2,r.y+h/2+1,w-12);
  }
  function flush() {
    const {players,camera,scale}=view;
    const visible=players.filter(m=>{
      const p=project(m),h=m.height*scale;
      return p.x>-h && p.x<canvas.width+h && p.y>0 && p.y<canvas.height+h*1.5;
    });
    visible.sort((a,b)=>a.y-b.y || Number(a.runner)-Number(b.runner));
    for(const m of visible) {
      if((m.chosen || m===view.held || m===view.to) && !F.catches.includes(m.action)) {
        ctx.save();ctx.strokeStyle=m===view.held?"#fff":m===view.to?"#6ee7ab":isPlayerFielding()?(fieldingTeam()==="away"?"#2edbff":"#ffae24"):"#ffdd74";ctx.lineWidth=(m===view.to?2:3.6)/scale;
        ctx.beginPath();ctx.ellipse(m.x,m.y,m.height*.34,m.height*.09,0,0,Math.PI*2);ctx.stroke();ctx.restore();
      }
      m.pose=F.render(ctx,m);
      if(!m.pose)continue;
      const p=project(pt(m.pose.center,m.pose.top)),w=m.height*scale*.59;
      view.labels.push({x:p.x-w/2,y:p.y,w,h:m.height*scale+4});
    }
    view.labels.push({x:0,y:0,w:381,h:186});
    if(view.overview)view.labels.push({x:canvas.width-394,y:0,w:394,h:145});
    const h=view.steal?0:getDefenseBallHeightAtPoint(0,view.time);
    const visual=view.overview?getInfieldBallDisplayHeight(h):getDefenseBallVisualHeightOffset(h,defenseState.battedBall);
    for(const p of [...Object.values(defenseField.bases),attached()||pt(ball.x,ball.y-visual-view.lift)]) {
      const pos=project(p);view.labels.push({x:pos.x-15,y:pos.y-15,w:30,h:30});
    }
    ctx.save();ctx.translate(-camera.x/scale,-camera.y/scale);ctx.scale(1/scale,1/scale);
    for(const m of visible.sort((a,b)=>Number(b===view.held||b.chosen)-Number(a===view.held||a.chosen)))
      if(m.pose && (m.role || m.runner&&m.name))label(m);
    ctx.restore();
  }
  return {catchType,begin,runner,fielder,support,flush,attached,contact,flight,lift,stealOverview,stealPitch,inset,place};
})();
