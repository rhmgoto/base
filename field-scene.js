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
  const facing=new Map(), gaze=new Map(), catchSteps=new Map();
  function begin(play,camera) {
    const now=clock(),time=(now-play.startTime)/1000;
    if(owner!==play || time<view.time) {
      track.reset();facing.clear();gaze.clear();catchSteps.clear();owner=play;
    }
    const steal=play===stealState;
    const overview=isInfieldOverviewActive();
    // Infinity is the uncommitted manual-throw sentinel, never a known target.
    const chasing=!steal && awaitingFieldingContact(play);
    const toss=!chasing && Number.isFinite(play.throw?.startTime) && !play.throw.manualWait ? play.throw : null;
    const height=overview?F.sizes.infield:F.sizes.field;
    const scale=camera.scale||1;
    view={time,now,camera,scale,overview,height,steal,toss,players:[],labels:[],
      secured:steal || (!chasing && hasFielderSecuredBall(time)),surface:getCurrentStadium().surface,
      from:null,to:null,held:null,contact:null,release:null};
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
  // Turn the head by one octant without reversing the stride.
  function glance(m,dir) {
    const turn=(dir-m.dir+8)%8;
    m.face=(m.dir+(turn===0||turn===4?0:turn<4?1:7))%8;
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

  // Fixed-step samples survive camera cuts and do not depend on draw frequency.
  // Keep the last approach for every role, including a late backup or manual switch.
  const approaches=new WeakMap(), decisions=new WeakMap();
  const tune={settled:.30,late:.105,window:.14,stand:.84,high:.90,
    slight:.60,reach:.80,edge:.92,low:.43,hard:143,sprint:.78};
  function observe(play,t) {
    if(!play.battedBall || play.unifiedCircleCatchComplete || play.pickoff ||
       play.throw?.active || play.errorRecovery || play.outcome?.errorRecovered)return;
    let path=approaches.get(play);
    if(!path || path.t>t) {
      path={roles:new Map(),t:0,height:0};
      approaches.set(play,path);
    }
    if(t<=path.t)return;
    const height=getDefenseBallHeightAtPoint(0,t);
    path.vertical=(height-path.height)/(t-path.t);
    const prev=path.ball||play.origin||ball;
    path.vx=(ball.x-prev.x)/(t-path.t);
    path.vy=(ball.y-prev.y)/(t-path.t);
    path.ball=pt(ball.x,ball.y);
    path.height=height;
    for(const player of play.fielders) {
      const {role}=player,p=getDefenseFielderSimulationPosition(player);
      let r=path.roles.get(role);
      if(!r) {
        const origin=pt(player.x,player.y);
        r={last:origin,travel:0,stop:0,anchor:origin,recent:[{...origin,t:0}]};
        path.roles.set(role,r);
      }
      const step=length(r.last,p);
      r.travel+=step;
      if(step>(t-path.t)*26 || length(r.anchor,p)>6) {
        r.stop=t;r.anchor=p;
      }
      r.last=p;
      r.recent.push({...p,t});
      while(r.recent[1].t<=t-tune.window)r.recent.shift();
    }
    path.t=t;
  }

  // Rank difficulty independently of the pose. A big glove movement alone
  // (including a ball descending through the height limit) earns no bonus.
  function classify(a) {
    const {air,liner,wait,travel,edge,lateral,depth,h,effort,back,forward,kmh,t,descending,fence}=a;
    const set=wait>=tune.settled;
    const moving=travel>29 && effort>.32 && wait<.13;
    const sprint=moving && effort>=tune.sprint && travel>78;
    const late=wait<tune.late && !set;
    const hard=kmh>=tune.hard && (liner||!air) && t<1.28;
    const rush=late && (sprint || hard);
    const high=air && h>=tune.high;
    const side=Math.abs(lateral);
    const far=edge>=tune.edge;
    const reach=side>=.66 && edge>=tune.reach;
    const over=high && late && (liner && hard && side<.72 && (h>.95||!descending||t<.86)
      || sprint && back && depth<-.32 && edge>.83 && (fence||travel>205)
      || fence && kmh>=148 && depth<-.3 && edge>.79 && moving);
    const low=(!air || h<tune.low);
    const lunge=rush && low && far && (side>.78 && (hard || air && travel>135)
      || air && forward && sprint && depth>.58 && travel>145);
    const ordinary=air && !liner && (set || !moving && descending && edge<tune.reach ||
      travel<55 && edge<tune.slight && !fence);
    let action,reason;
    if(a.fenceJump) {
      action="jumpCatch";reason="フェンス際で踏み切って捕球";
    } else if(ordinary) {
      action=h>.78?"overheadCatch":"flyCatch";
      reason=set?"落下地点で待機":"正面に落ちるフライ";
    } else if(over && a.fenceJump!==false) {
      action="jumpCatch";reason=liner?"頭上を抜ける速いライナー":"背後の高い打球にぎりぎり到達";
    } else if(lunge) {
      action="diveCatch";reason=side>.78?"低い打球に横っ飛び":"前進して落ち際に飛び込む";
    } else if(!air) {
      action=reach || edge>.88 && depth>.55 && (h>.10 || side>.51)?"scoopCatch":"groundCatch";
      reason=action==="scoopCatch"?"低く伸ばしてすくう":"腰を落としてゴロを処理";
    } else if(moving && back && !liner) {
      action="backCatch";reason="背走中に肩越しで捕球";
    } else if(reach && !set) {
      action="reachCatch";reason="横へ踏み出して届く";
    } else if(liner && h<tune.stand) {
      action="linerCatch";reason="正面で衝撃を吸収";
    } else if(moving && !liner) {
      action="runningCatch";reason="走りながら捕球";
    } else if(!set && h>=tune.stand && (liner||edge>tune.slight)) {
      action="stretchCatch";reason="背伸びで届く高さ";
    } else {
      action=h>.78?"overheadCatch":"flyCatch";reason="足を着けて届く";
    }

    let level=0;
    if(!set && !ordinary) {
      const exceptional=late && sprint && air && travel>265 && edge>.94 && (back || low && !liner || side>.84);
      const robsExtraBases=fence && back && high && rush && edge>.83 && kmh>=148;
      const reaction=hard && late && (air && h>=tune.high && side<.72 || side>.82 && far);
      const chase=sprint && late && air && !liner && (travel>190 && far || back && travel>260 && edge>.81);
      if(robsExtraBases || exceptional && (travel>440 || back) || lunge && side>.98 && kmh>169 && t<.76)level=3;
      else if(reaction || chase || lunge && (sprint||kmh>151))level=2;
      else if(air && (reach || sprint) || hard || over || lunge)level=1;
    }
    if(a.fenceJump)level=Math.max(level,2);
    const text=level<2?null:level===3?"スーパーキャッチ！":action==="jumpCatch"?"ジャンピングキャッチ！":
      action==="diveCatch"?"ダイビングキャッチ！":"ファインプレー！";
    return {...a,action,level,text,reason};
  }

  function assess(play,v,player) {
    const hit=play.battedBall,point=v.point,role=v.fielderRole;
    const path=approaches.get(play),r=path?.roles.get(role),old=r?.recent[0]||point;
    const t=v.startTime,dt=Math.max(.001,t-(old.t??t));
    const dx=point.x-old.x,dy=point.y-old.y;
    const distance=Math.hypot(dx,dy),speed=distance/dt;
    const limit=getLiveCircleCatchReachHeight(),radius=Math.max(1,v.catchRadius);
    const out=toward(home,point),len=Math.max(1,length(home,point));
    const radial=(dx*out.x+dy*out.y)/len/Math.max(1,distance);
    const liner=hit.trajectory==="liner" || isLinerTypeBattedBall(hit);
    const depth=-((v.fromX-point.x)*out.x+(v.shadowY-point.y)*out.y)/len/radius;
    // An untouched starting position on a fast reaction play isn't a wait under a fly.
    const wait=r && (r.travel>6 || !liner && v.caughtInAir || t>1.28)?Math.max(0,t-r.stop):0;
    return classify({role,t,fenceJump:v.fenceJump,air:v.caughtInAir,hit:hit.trajectory,kmh:hit.exitSpeedKmh||0,liner,
      height:v.heightAtContact,limit,h:v.heightAtContact/limit,descending:path?.vertical<0,
      edge:v.edgeCatchRatio,lateral:(v.fromX-point.x)/radius,depth,
      travel:r?.travel||0,wait,speed,effort:speed/Math.max(1,getFielderSpeed(player)),dx,dy,
      back:radial>.51,forward:radial<-.51,
      fence:len>defenseField.fenceDistance*.65 && getFenceBoundaryDistanceForPoint(point)-len<radius*1.3});
  }
  function presentation(play) {
    const v=play?.catchVisual;
    if(!v || !play.unifiedCircleCatchComplete || !play.outcome?.caught || play.errorRecovery ||
      play.outcome.fieldingError || play.outcome.errorRecovered)return null;
    if(!decisions.has(v))decisions.set(v,assess(play,v,play.chosenFielder));
    return decisions.get(v);
  }

  // Historical classification for CPU decisions and statistical credit only.
  function catchType(visual,hit) {
    if(visual.catchStyle==="jump")return "jumpCatch";
    const edge=visual.edgeCatchRatio;
    const lateral=Math.abs(visual.fromX-visual.point.x);
    if(edge>=.88 && lateral>=visual.catchRadius*.67 && visual.catchStyle==="stretch")return "diveCatch";
    if(!visual.caughtInAir)return lateral>visual.catchRadius*.61 && edge>.64 ? "reachCatch":"groundCatch";
    if(visual.catchStyle==="stretch" && lateral>32)return "reachCatch";
    return hit.trajectory==="liner" || isLinerTypeBattedBall(hit) ? "linerCatch":"flyCatch";
  }
  // A prospective catch may move the glove, never the ball or its trail.
  function projectedBall(x,y,height) {
    const hit=defenseState.battedBall;
    return pt(x,y-(view.overview?getInfieldBallDisplayHeight(height,hit):getDefenseBallVisualHeightOffset(height,hit)));
  }
  function prepare(m,p,point,age,span=1) {
    const dive=p.action==="diveCatch",jump=p.action==="jumpCatch";
    const top=jump?512+32*smooth(.9,1,p.h):p.action==="stretchCatch"?456:414;
    const y=!p.air?54+Math.min(48,p.h*140):dive?88+p.h*104:
      Math.min(top,108+Math.min(1,p.h)*310)+(jump?top-418:p.action==="stretchCatch"?38:0);
    const range=dive?295:jump||y>360?205:258;
    // The catch circle can put the ball in front of the player's feet.
    // Take the last step into the catch, then gather back into the throw.
    const reach=local(m,point);
    const low=p.air?Math.min(y,48+285*clamp(p.h,0,1)):36;
    const height=clamp(-reach.y,low,Math.max(low,y));
    const target=pt(clamp(reach.x,-range,range),-height);
    const step=smooth(-.21,0,age)*(1-smooth(0,(p.action==="diveCatch"?.47:.32)*span,age));
    const glove=world(m,target);
    m.x+=(point.x-glove.x)*step;
    m.y+=(point.y-glove.y)*step;
    m.target=target;
    m.side=Math.sign(m.target.x)||1;
    m.jumpHeight=68+39*smooth(.90,1,p.h);
    const run=p.action==="runningCatch"||p.action==="backCatch";
    const travel=direction(p.dx,p.dy,m.dir);
    if(run) {
      const turn=smooth(.05,.30,age/Math.max(.01,span));
      const homeDir=direction(home.x-m.x,home.y-m.y,travel);
      const delta=(homeDir-travel+12)%8-4;
      m.dir=(travel+Math.round(turn*delta)+8)%8;
      m.face=p.back && turn<.45?(travel+(m.side>0?2:6))%8:m.dir;
      m.moving=turn<1;
      m.speed=p.speed;
      if(age>=0) {
        const step=Math.min(.21,age/span);
        m.stride+=p.speed*span*step*(1-step/.42)/114;
      }
    } else if(age>-.12) {
      m.moving=false;
      if(p.action==="diveCatch" || p.action==="reachCatch")m.dir=direction(m.side,p.depth*.48,m.dir);
      else look(m,home);
    }
    cue(m,p.action,age,span);
  }
  // Estimate contact for anticipation only. Extrapolating the relative
  // velocity prevents winding up for a jump on every descending fly.
  function anticipate(m,player,height,radius,air) {
    const play=defenseState,path=approaches.get(play),t=view.time;
    const point=getDefenseFielderSimulationPosition(player);
    const old=path?.roles.get(player.role)?.recent[0]||point;
    const dt=Math.max(.001,t-(old.t??t));
    const vx=(point.x-old.x)/dt,vy=(point.y-old.y)/dt;
    const bx=ball.x-point.x,by=ball.y-point.y,dist=Math.hypot(bx,by);
    const ux=(path?.vx||0)-vx,uy=(path?.vy||0)-vy;
    const closing=-(ux*bx+uy*by)/Math.max(1,dist);
    const live=play.livePath,ready=live?.ready.get(player.role);
    const near=air && live && getFenceBoundaryDistanceForPoint(ball)-getFenceDistance(ball)<live.warning;
    const limit=near ? (live.jumpNeeded && ready!=null?live.jumpReach:live.normalReach) : getLiveCircleCatchReachHeight();
    const vertical=path?.vertical||0;
    const lead=Math.max(.001,(dist-radius-(ball.radius||8))/Math.max(1,closing),
      (height-limit)/Math.max(1,-vertical));
    if(lead>.29 || height>limit && vertical>=0)return;
    const x=ball.x+(path?.vx||0)*lead,y=ball.y+(path?.vy||0)*lead;
    const pos=pt(point.x+vx*lead,point.y+vy*lead);
    const edge=Math.hypot(x-pos.x,y-pos.y)/radius;
    if(edge>1.36)return;
    const h=clamp(height+vertical*lead,0,limit);
    const fenceJump=near ? ready!=null && t+lead-ready>=liveBallTuning.jumpSetup &&
      h>live.normalReach && edge<=.82 && t+lead<live.wallTime : undefined;
    const p=assess(play,{point,fenceJump,fromX:x-vx*lead,shadowY:y-vy*lead,heightAtContact:h,
      edgeCatchRatio:edge,caughtInAir:air,catchRadius:radius,startTime:t,fielderRole:player.role},player);
    const span=p.liner?.18:.26;
    if(lead>=span)return;
    const confidence=1-smooth(1.12,1.36,edge);
    const age=-.21*(1-confidence*(1-lead/span));
    prepare(m,p,projectedBall(x-vx*lead,y-vy*lead,h),age);
  }

  function fieldBall(m,player) {
    const {time,overview,toss,secured}=view;
    const play=defenseState,hit=play.battedBall;
    if(!hit || play.pickoff || hit.fenceOver && (!play.livePath || time>=play.livePath.wallTime))return;
    const recovery=play.errorRecovery;
    if(recovery && recovery.originalRole===player.role) {
      const age=time-recovery.startTime;
      const missed=recovery.type==="drop" && Math.abs(recovery.start.x-m.x)>65;
      if(recovery.type==="deflection" && age<.32){
        m.side=Math.sign(recovery.start.x-m.x)||1;
        m.target=local(m,projectedBall(recovery.start.x,recovery.start.y,recovery.initialHeight));
        cue(m,play.hardImpact?.kind==="body"?"fumble":"drop",age);
        return;
      }
      if(age<.24 && recovery.type==="drop") {
        const h=recovery.initialHeight;
        m.target=local(m,projectedBall(recovery.start.x,recovery.start.y,h));
      }
      if(recovery.type!=="deflection" && age<(missed?.64:m.moving?.28:.7)) {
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
      const p=presentation(play) || (visual && hit.isFoulBall ? assess(play,visual,player) : null);
      const action=p?.action||"groundCatch";
      const full=action==="diveCatch"?.54:action==="linerCatch"?.24:.38;
      const gap=toss?toss.startTime-(visual?.startTime??play.outcome.fieldingTime):Infinity;
      const span=Math.min(1,Math.max(.001,gap*.52)/full);
      m.moving=false;
      look(m,home);
      if(age<full*span) {
        if(p)prepare(m,p,projectedBall(visual.fromX,visual.shadowY,visual.heightAtContact),age,span);
        else {
          m.target=local(m,point);
          cue(m,action,age,span);
        }
      } else m.action="holdBall";
      view.contact=m;
      view.held=m;
      return;
    }
    if(play.unifiedCircleCatchComplete||play.rundown||secured||hit.wallHit&&!play.livePath)return;
    // 切り替え直後はまだ前フレームとの位置差がない。守備側の実際の目標へ踏み出す。
    if(overview && time<.1 && !m.distance && !recovery && isInfielderRole(player.role)) {
      const goal=getDefenseFielderMovementTarget(player,time);
      if(goal && length(m,goal)>1) {
        look(m,goal);
        m.action="run";m.moving=true;m.acceleration=1;
        m.speed=getFielderSpeed(player)*.5;
      }
    }
    // A backup can be first to the ball. Start the step from the same
    // relative-velocity estimate even if the coverage assignment changes.
    const radius=getFielderCatchRangeRadius(player,hit);
    if(recovery || length(m,ball)>=radius+250)return;
    const height=getDefenseBallHeightAtPoint(0,time);
    anticipate(m,player,height,radius,isCaughtAirBattedBallAtTime(hit,time,height));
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
  // Only the final step toward the glove is a drawing offset. A changed
  // prediction, dropped ball or late throw must not reset it in one frame.
  // Follow the true running position without filtering the run itself.
  function settleCatchStep(m,x,y) {
    const prev=catchSteps.get(m.role);
    let dx=m.x-x,dy=m.y-y;
    // A camera cut projects the same ball at a different height.
    if(prev && prev.height===m.height) {
      const distance=Math.hypot(dx-prev.x,dy-prev.y);
      const returning=Math.hypot(dx,dy)<Math.hypot(prev.x,prev.y);
      const limit=(view.time-prev.time)*m.height*(returning?3:6);
      if(distance>limit) {
        const fraction=limit/distance;
        dx=prev.x+(dx-prev.x)*fraction;
        dy=prev.y+(dy-prev.y)*fraction;
        // Keep the glove on the original flight path at contact.
        if(m.target && (view.contact===m || m.action==="drop")) {
          const weight=1-smooth(0,.13,m.age);
          m.target.x+=(m.x-x-dx)*464/m.height*weight;
          m.target.y+=(m.y-y-dy)*464/m.height*weight;
        }
        m.x=x+dx;m.y=y+dy;
      }
    }
    catchSteps.set(m.role,{x:dx,y:dy,time:view.time,height:m.height});
  }
  function fielder(x,y,role,name,chosen,player) {
    const m=actor("defense:"+role,pt(x,y),toward({x,y},home));
    Object.assign(m,{role,name,chosen});
    const {toss,time}=view,job=defenseState.coverage?.jobs[role];
    if(job) {
      const watch=defenseState.rundown || (view.released ? toss.to : ball);
      const dir=direction(watch.x-x,watch.y-y,gaze.get(role)??m.dir);
      gaze.set(role,dir);
      if(m.moving) {
        if(m.action==="run" && m.speed>222)m.action="sprint";
        glance(m,dir);
      } else if(m.action==="ready" && job.kind!=="back") {
        m.action="alert";m.dir=dir;
      }
    }
    fieldBall(m,player);
    settleCatchStep(m,x,y);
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

  // A camera cut has no measured displacement. Use the current leg of a
  // multi-base route rather than the direction into the final base.
  function runningDirection(route,progress) {
    let remaining=getRunnerRouteDistance(route)*clamp(progress,0,1);
    for(let i=1;i<route.length;i++) {
      const d=length(route[i-1],route[i]);
      if(d>0 && remaining<d)return toward(route[i-1],route[i]);
      remaining-=d;
    }
    return toward(route.at(-2),route.at(-1));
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
    const travelTime=stealing?duration:r.routeDuration??arrival;
    const leg=running && route?.length>2 && travelTime>0
      ? runningDirection(route,(time-start)/travelTime) : toBase;
    const m=actor(key,r,running?leg:toward(r,mound),true);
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
        m.dir=direction(leg.x,leg.y);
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
      if(watching||r.retreatBase)glance(m,direction(ball.x-m.x,ball.y-m.y,m.dir));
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
    for(const p of [...Object.values(defenseField.bases),attached()||pt(ball.x,ball.y-visual)]) {
      const pos=project(p);view.labels.push({x:pos.x-15,y:pos.y-15,w:30,h:30});
    }
    ctx.save();ctx.translate(-camera.x/scale,-camera.y/scale);ctx.scale(1/scale,1/scale);
    for(const m of visible.sort((a,b)=>Number(b===view.held||b.chosen)-Number(a===view.held||a.chosen)))
      if(m.pose && (m.role || m.runner&&m.name))label(m);
    ctx.restore();
  }
  const debug=typeof location!=="undefined" && new URLSearchParams(location.search).get("catchDebug")==="1";
  function diagnostic() {
    if(!debug)return;
    const p=presentation(defenseState);
    if(!p)return;
    const unit=getFieldUnitsForMeters(1),meters=x=>(x/unit).toFixed(2);
    const lines=[
      p.role+"　"+p.hit+"　"+p.kmh+" km/h　"+(p.descending?"下降":"上昇・水平"),
      "高さ "+meters(p.height)+" / "+meters(p.limit)+" m　捕球半径 "+Math.round(100*p.edge)+"%",
      "移動 "+meters(p.travel)+" m　直前 "+meters(p.speed)+" m/s　待機 "+p.wait.toFixed(2)+" 秒",
      F.motions[p.action]+"　Lv."+p.level+"　"+(p.text||"特別演出なし"),p.reason
    ];
    ctx.save();ctx.fillStyle="rgba(6,22,49,.90)";ctx.fillRect(16,193,402,130);
    ctx.font="bold 15px sans-serif";ctx.textAlign="left";ctx.textBaseline="middle";
    lines.forEach((line,i)=>{
      ctx.fillStyle=i===3?"#ffdc5e":"#fff";
      ctx.fillText(line,28,212+23*i,378);
    });
    ctx.restore();
  }
  return {catchType,observe,presentation,classify,diagnostic,begin,runner,fielder,support,flush,attached,contact,flight,stealOverview,stealPitch,inset,place};
})();
