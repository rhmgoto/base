"use strict";

// Pure decisions. Only the caller's small observations, never engine objects.
// All times are ms except field and run errors (seconds). Distances are canvas units.
const BaseballStrategy = (() => {
  const levels = [
    // name, reaction, jitter, observation, timing, aim, discipline, mix, adapt, field, run, tactics, quickThrowRate
    ["かんたん",268,86,21,122,22,.30,.19,.05,.19,.22,.30,.15],
    ["ふつう",194,52,10,56,10,.64,.55,.40,.108,.137,.61,.35],
    ["つよい",169,42,7.5,42,7.5,.75,.69,.61,.083,.1,.74,.60],
    ["かなりつよい",146,31,5,28,5,.86,.82,.78,.063,.076,.85,.80],
    ["最強",124,22,2.5,14,2.5,.97,.98,.99,.037,.045,.98,.95]
  ].map(([name,reaction,jitter,error,timing,aim,eye,mix,adapt,field,run,tactics,quickThrowRate])=>
    Object.freeze({name,reaction,jitter,error,timing,aim,eye,mix,adapt,field,run,tactics,quickThrowRate}));
  const types=["fast","normal","slow","special"];
  const clip=(v,min=0,max=1)=>Math.max(min,Math.min(max,v));
  const sign=rng=>2*rng()-1;
  const pick=(weights,rng)=>{
    let draw=Object.values(weights).reduce((a,v)=>a+v,0)*rng();
    for(const [key,value] of Object.entries(weights))if((draw-=value)<0)return key;
    return Object.keys(weights).at(-1);
  };
  function style(players,pitchers,override){
    const mean=fn=>players.reduce((v,p)=>v+fn(p),0)/Math.max(1,players.length);
    const scaled=v=>clip((v-5.5)/3,-1,1);
    const arms=pitchers.reduce((v,p)=>v+(p.control+p.stuff)/2,0)/Math.max(1,pitchers.length);
    const result={power:scaled(mean(p=>p.power)),contact:scaled(mean(p=>p.meet)),
      speed:scaled(mean(p=>p.run)),defense:scaled((mean(p=>p.defense)+arms)/2)};
    if(Object.hasOwn(result,override))result[override]=1;
    return result;
  }

  // A record is committed only at the end of a pitch. Short, exponentially
  // weighted history. A new pitcher inherits only a weak team prior.
  function scout(log,s,attack,learn=true){
    const stats={},weights={fast:0,normal:0,slow:0,special:0};
    function note(key,value,w){
      const v=stats[key]??={n:0,sum:0,mass:0};
      v.n++;v.sum+=w*Number(value);v.mass+=w;
    }
    let count=0,total=0,repeat=0,sideRun=0;
    const last=log.at(-1);
    const freshArm=!attack && !!last && last.pitcher!==s.pitcher;
    for(let i=log.length-1;i>=0;i--){
      const p=log[i],prev=log[i-1],age=log.length-1-i;
      if(age===repeat&&p.type===last.type&&(attack||p.pitcher===s.pitcher))repeat++;
      if(age===sideRun&&p.side===last.side&&p.pitcher===s.pitcher)sideRun++;
      const w=.91**age*(attack?(p.pitcher===s.pitcher?1:.20):
        (p.batter===s.batter?1.65:1)*(p.pitcher===s.pitcher?1:.45));
      const same=p.balls===s.balls&&p.strikes===s.strikes;
      const context=w*(1+(same?1.5:p.strikes===2&&s.strikes===2?.85:0)
        +(prev&&prev.type===last.type?1.2:0));
      weights[p.type]+=context;total+=context;
      count+=w;
      note("outside",p.side>0,w);note("strike",p.zone,w);note("bunt",p.bunt,w);
      note("fast",p.type==="fast"||p.type==="special",context);
      if(p.balls===0&&p.strikes===0){
        note("first",p.swing,w);note("firstStrike",p.zone,w);
      }
      if(p.strikes===2)note("protect",p.swing,w);
      note(p.zone?"inZone":"chase",p.swing,w);
      note(p.side>0?"awaySwing":p.side<0?"insideSwing":"middleSwing",p.swing,w);
      // The plate is viewed from above. These are observed changes of pace,
      // not unobservable pitch heights or the opponent's control inputs.
      if(!attack){
        if(!p.zone && p.pace)note("chase_"+p.pace,p.swing,w);
        if(p.swing){
          note("full",!!p.full,w);
          if(p.pace)note("missPace_"+p.pace,p.miss,w);
          if(p.side)note(p.side>0?"awaySolid":"insideSolid",!!p.solid,w);
        }
      }
      if(p.swing){
        note("miss_"+p.type,p.miss,w);
        if(p.type==="fast"||p.type==="special"){
          note("late",p.timing>32,w);note("solidFast",p.solid||["homer","double","triple"].includes(p.result),w);
        }
        if(p.type==="slow"||(!attack && (p.pace==="offSpeed"||p.breaking)))note("early",p.timing< -32,w);
      }
      if(p.dir)note("right",p.dir>0,w);
    }
    const bias=(key,base)=>{
      const v=stats[key];
      if(!learn || !v || v.n<3 || log.length<4)return 0;
      return clip((v.sum-v.mass*base)/(v.mass+2.4),-.58,.58);
    };
    const strength=learn&&log.length>=4?clip((count-1)/6):0;
    const delta=Object.fromEntries(types.map(t=>[t,strength*(weights[t]/(total||1)-.25)]));
    return {n:log.length,stats,delta,strength,last:freshArm?null:last?.type,side:freshArm?null:last?.side,repeat,
      sideRun,freshArm,pace:freshArm?null:last?.pace,
      awaySolid:bias("awaySolid",.3),insideSolid:bias("insideSolid",.3),full:bias("full",.42),
      offChase:bias("chase_offSpeed",.31),zipChase:bias("chase_quick",.31),
      offMiss:bias("missPace_offSpeed",.2),zipMiss:bias("missPace_quick",.2),
      late:bias("late",.25),early:bias("early",.28),solid:bias("solidFast",.32),
      fast:bias("fast",.44),outside:bias("outside",.43),chase:bias("chase",.31),
      first:bias("first",.55),firstStrike:bias("firstStrike",.60),
      away:bias("awaySwing",.56),inside:bias("insideSwing",.56),
      bunt:bias("bunt",.05),protect:bias("protect",.68),pull:bias("right",.5),
      miss:Object.fromEntries(types.map(t=>[t,bias("miss_"+t,.19)]))};
  }
  // Prices are relative tactical costs, not probabilities of a run.
  function matchup(s,d,h){
    const threat=b=>.46*b.power+.44*(b.meet??5)+.10*(b.run??5);
    const current=threat(s.b),next=threat(s.next||s.b),after=threat(s.after||s.next||s.b);
    const loaded=s.first&&s.second&&s.third,risp=s.second||s.third;
    const fatigue=1-s.stamina,control=clip((s.p.control-2)/8-.46*fatigue);
    const decisive=s.bottom&&s.inning>=s.length&&s.lead===0;
    const force=s.second&&s.third&&s.outs<2;
    const dangerousLead=s.lead<0&&-s.lead<=1+Number(!!s.second)+Number(!!s.third);
    const face=current+.22*(6-s.p.stuff)+.65*fatigue+.6*(h.solid||0);
    const pass=next+.22*Math.max(0,after-next)+.13*s.b.run+
      (s.second&&s.third?(1-control)*1.45:0)+(s.outs===0?.6:0)
      -(force?.8:0)-(decisive?.7:0)-(s.outs===2?.35:0);
    const gain=face-pass;
    const eligible=!s.first&&risp&&s.late&&s.close&&!dangerousLead&&!s.passed&&
      current>=7.3&&current>next+.65&&s.outs<3&&(!s.third||s.outs===2||force);
    const avoid=eligible&&d.tactics>=.6&&gain>1.25;
    const declare=avoid&&!s.balls&&!s.strikes&&gain>4.9-3.2*d.tactics;
    const secure=loaded&&s.balls>=2||s.balls===3&&!avoid||s.balls>=2&&!s.strikes&&control<.5;
    const policy=declare?"申告敬遠":secure?"積極勝負":avoid?"敬遠気味":
      s.strikes===2&&s.balls<2?"ボール球勝負":current>=7.3&&s.balls<2?"慎重勝負":"通常勝負";
    return {policy,face,pass,gain,control,secure,declare,avoid,force,decisive};
  }
  function pitch(s,d,h,style,rng){
    const duel=matchup(s,d,h);
    const p=s.p,b=s.b,behind=s.balls>s.strikes,two=s.strikes===2,first=!s.strikes&&!s.balls;
    const danger=b.power>=8,force=!!s.first&&s.outs<2, fatigue=1-s.stamina;
    const mix=d.mix,adjust=d.adapt;
    const arm=p.throws==="L"?-1:1,sameHand=s.outside===arm;
    const breakRating=dir=>dir>0?p.rightBreak:p.leftBreak;
    const advantage=clip((breakRating(s.outside)-breakRating(-s.outside))/10,-1,1);
    const mustThrow=s.balls===3,loaded=!!(s.first&&s.second&&s.third);
    const onDeck=clip(((s.next?.power??5)+(s.next?.meet??5)-b.power-b.meet)/12,-1,1);
    const walkCost=clip(.35+(loaded?.48:s.first?.16:0)+onDeck*.2+(s.late&&s.close?.12:0));
    const confidence=mustThrow?1:behind?.79:two?.12:first?.57:.43;
    const chase=clip((mustThrow?.13-.11*walkCost:behind?.19-.043*s.balls:
      .24+mix*.22+(two?.21:0)-.053*s.balls)+adjust*(h.chase*.78+h.protect*.25+h.offChase*.18)
      +(danger&&!s.first?.047:0)-(loaded?.06:0)-fatigue*.052,.015,mustThrow?.12:behind?.24:.70);
    const tempt=rng()<(duel.secure?0:duel.avoid?.78:d.mix<.3?chase*.48:chase);
    const change=h.pace==="quick"||h.last==="fast"||h.last==="special";
    const doublePlay=force&&!mustThrow&&rng()<clip(.18+.32*mix+(6-b.run)*.035
      +(s.close&&s.late?.12:0)-(two?.12:0),.1,.73);
    const contrast=change?mix*(s.strikes===1&&s.balls===0?1.25:1):0;
    const chaseSlow=tempt?adjust*(h.offChase-h.zipChase):0;
    const weight={
      fast:(.36+(p.fastKmh-148)*.005+(p.stuff-5)*.015)*(change?1-contrast*.27:1+mix*.28)
        *(1-.32*fatigue-(doublePlay?.19:0)),
      normal:.24+confidence*.21+(p.control-6)*.012+fatigue*.22+(mustThrow?walkCost*.18:0),
      slow:(.125+mix*.085+(p.slowChange-5)*.016+contrast*.18+(doublePlay?.19:0))
        *(mustThrow?.5:1),
      special:s.stamina<.24?0:(two?.16:.04)*(mustThrow?.24:1)*(1+style.defense*.13)
    };
    // On-time misses are evidence for the pitch too. Do not let the
    // absence of early swings cancel repeated misses against slow pitches.
    const early=h.early<0&&h.miss.slow>.20?0:h.early;
    const factors={fast:h.late*1.42-h.solid+h.zipMiss*.35-chaseSlow,
      normal:0,slow:early*1.23+h.solid*.92+h.offMiss*.35+chaseSlow,special:h.late};
    for(const t of types){
      if(!weight[t])continue;
      weight[t]=Math.max(.04,weight[t])*clip(1+adjust*(factors[t]+h.miss[t]*.69),.46,1.84);
      if(h.last===t)weight[t]*=clip(1-h.repeat*(.13+mix*.14),.18,.9);
    }
    if(duel.secure){weight.normal*=3;weight.special=0;weight.slow*=.4}
    const type=pick(weight,rng);
    const soft=type==="slow",zip=type==="fast"||type==="special";
    const direct=clip(.51-mix*.46+.24*(confidence-.45)-.14*Number(danger)
      -(first?h.first*adjust*.49:0)-(s.close&&s.late?.04:0)+fatigue*.1
      +(mustThrow?.25*walkCost:0)-(b.meet-5)*.009-adjust*h.full*.07,.018,.74);
    const counter=h.side?(-h.side)*mix*Math.min(.33,h.sideRun*.135):0;
    const outside=clip(.52+adjust*((h.away-h.inside)*.26+(h.insideSolid-h.awaySolid)*.31)
      +counter+mix*((sameHand?.052:-.038)+advantage*.12)+(danger?.08:0)-(doublePlay?.16:0),.18,.84);
    const center=duel.secure?.96-.26*duel.control:duel.avoid?.025:
      clip(direct+(1-duel.control)*.15-(duel.policy==="慎重勝負"?.06:0),.02,.9);
    const side=tempt?1:rng()<center?0:rng()<outside?1:-1;
    const direction=side*s.outside;
    const purposeful=tempt||rng()<(.19+mix*.68+adjust*h.early*.22)*(1-confidence*.31)*(1-fatigue*.32);
    const offSpeed=soft||(!zip&&(doublePlay||change&&rng()<.53+mix*.24||tempt&&h.offChase>h.zipChase));
    const goal=tempt?"外へ誘う":mustThrow||behind?"ストライク確保":
      doublePlay?"併殺を狙う":danger&&side?"長打警戒":two&&side&&!zip?"見逃し三振を狙う":
      two?"空振りを狙う":change&&offSpeed?"緩急":side<0?(zip?"詰まらせる":"内角を見せる"):
      side>0&&purposeful?"芯を外す":first?"先行":"次球への布石";
    const bend=[],speed=[];
    if(purposeful){
      const dir=tempt?s.outside:side?-direction:(p.rightBreak>p.leftBreak?1:-1);
      const skill=breakRating(dir);
      const start=clip((tempt?.28:.45)+sign(rng)*(.13-.07*mix),.21,.68);
      const length=(soft?.068:zip?.187:.121)*(tempt?1.47:1)*clip(1+(skill-6)*.025,.8,1.21);
      bend.push({direction:dir,start,end:Math.min(.94,start+length)});
    }
    const changeSkill=offSpeed?p.slowChange:p.fastChange??5;
    if(rng()<clip(mix*.64+(offSpeed?.17:0)+(changeSkill-5)*.02-fatigue*.15+adjust*h.bunt*.24,.06,.89)){
      const dir=offSpeed?-1:1;
      const start=.27+rng()*.34;
      speed.push({direction:dir,start,end:start+(soft?.038:.081)+mix*.045});
    }
    // Relative to the legal corner command. The engine tests reachable bends
    // against this desired endpoint before sampling any actual command error.
    const edge=tempt?1.32:side?(mustThrow?.83:danger?1.02:behind?.89:.95):.12;
    if(duel.secure){bend.length=0;speed.length=0}
    const reasons=[goal,duel.policy,`${s.balls}ボール${s.strikes}ストライク`];
    if(mustThrow)reasons.push(loaded?"押し出しを避ける":onDeck>0?"次打者の打力を警戒":"四球を避ける");
    if(doublePlay)reasons.push("一塁に走者・二死未満");
    if(danger)reasons.push("長打力を考慮し中央を減らす");
    if(first&&h.first>.1)reasons.push("初球の積極性を警戒");
    if(change&&offSpeed)reasons.push("前球の速さを利用");
    if(zip&&h.late>.1)reasons.push("速い球に振り遅れ");
    if(soft&&h.early>.1)reasons.push("変化球に早振り");
    if(tempt&&offSpeed&&h.offChase>.1)reasons.push("緩球のボール球を振る傾向");
    if(!tempt&&h.chase<-.1)reasons.push("ボール球を見送る傾向");
    if(fatigue>.76)reasons.push("体力を考慮し決め球を除外");
    return {type,direction,side,goal,purpose:goal,bend,speed,weight,confidence,chase,direct:center,duel,
      step:Math.round(sign(rng)*2-direction+arm*.65),adjust:factors,edge,tempt,outside,
      walkCost,doublePlay,reasons,matchup:{pitcher:p.throws,batter:s.outside===1?"R":"L",sameHand},
      estimated:{samples:h.n,late:h.late,early:h.early,chase:h.chase,offChase:h.offChase,
        zipChase:h.zipChase,full:h.full,first:h.first,bunt:h.bunt,away:h.away,inside:h.inside,miss:h.miss}};
  }

  // Public fielding positions and the preceding pitch are available before a
  // pitch. No selected pitch, destination, or projected hit is part of this plan.
  function battingChoices(s,d,h,style) {
    const b=s.b,order=s.order?.kind??"normal",two=s.strikes===2,dp=s.first&&s.outs<2;
    const field=s.defense||{},alert=field.alert??0,skill=d.tactics;
    const threat=p=>.54*(p.meet??5)+.46*p.power;
    const current=threat(b),next=threat(s.next??b),weak=clip((7-current)/4);
    const small=s.late&&s.close,multi=s.lead< -1,walkOff=s.bottom&&s.inning>=s.length&&s.lead===0;
    const advance=!!s.second&&!s.outs&&!s.first&&!s.third&&!multi;
    const scoreOnSingle=(s.second||s.third)&&!multi&&(s.outs===2||walkOff);
    const contact=clip((b.meet-b.power+4)/10),speed=clip((b.run-5)/5);
    const lateFast=clip((s.p.fastKmh-151)/16+Math.max(0,h.late)*d.adapt);
    const lift=clip((b.power+.28*b.meet-4)/6);
    const tag=s.third&&s.outs<2&&!multi;
    const tagMargin=clip(.5+((s.runners?.third??5)-(field.arm??5))*.062+(field.depth??0)/280);
    const force=clip((b.power-3)/6+style.power*.1);
    const methods={
      full:(.04+force*(.38+skill*.76)+(s.balls>s.strikes?.22:0)
        +(multi&&s.late?.52:s.second&&!scoreOnSingle?.14:0)+Math.max(0,h.firstStrike)*d.adapt*.25)
        *(two?.12:scoreOnSingle?.42:1),
      normal:((1-skill)*1.7+.46)*(two?.58:1),
      half:(.08+contact*.41+lateFast*.32+Math.max(0,style.contact)*.20+(scoreOnSingle?.89:0)
        +(two?2.1:0)+(s.late&&multi&&!force?.18:0))*(.53+.65*skill),
      ground:(.04+speed*(.12+.43*weak)+(advance?1.8:0)+(field.gap??0)*.18)
        *skill*(dp?.11:tag?.19:1)*(two?.38:1),
      fly:(tag?(.24+lift*(1.02+tagMargin*1.58+(small?.84:0)+alert*.78)):0)*skill*(two?.28:1),
      sacrifice:0,safety:0
    };
    const blocked=order!=="normal"?"連携作戦":two?"2ストライク":s.balls===3?"四球を優先":
      multi?"複数得点が必要":s.lead>=3?"大量リード":alert>.7?"内野が前進":null;
    let reason=blocked||(s.outs?"無死ではない":!s.first&&!s.second?"送る走者なし":
      s.third?"三塁走者あり":b.power>=8||current>=7?"主力の打撃を優先":null);
    if(!reason){
      const leadRun=s.second?s.runners?.second:s.runners?.first;
      const opportunity=clip(.055+weak*.31+(small?.18:0)+(walkOff?.18:0)+(next-current)*.054
        +(dp?.06:0)+((leadRun??5)-5)*.013+(style.speed-style.power)*.043
        -alert*.28-Math.max(0,3-b.meet)*.07-(s.balls===2?.14:0),.025,.94);
      // With second base already occupied, a capable hitter can bring the
      // run home with a single. Keep the option to advance by hitting away.
      const singleValue=advance?clip((current-3)/4)*.42:0;
      // A slow forced runner can be erased at second even on a good bunt.
      const forceRisk=s.first?clip((7-(s.runners?.first??7))*.34,0,.82):0;
      const p=opportunity*(.18+.86*skill)*(s.failedBunt?.32:s.strikes===1?.77:1)
        *(small?1:s.close?.57:.32)*(1-singleValue)*(1-forceRisk);
      // Convert probability to a weight so that other swing styles keep
      // their relative proportions when a sacrifice is feasible.
      methods.sacrifice=Object.values(methods).reduce((a,v)=>a+v,0)*p/(1-p);
      reason=s.failedBunt?"直前のバント失敗で再試行を抑制":forceRisk?"二塁封殺の危険で送りを抑制":
        next>current?"次打者の打力と進塁価値":"走者と併殺リスクを比較";
    }
    const safetyReason=blocked||(s.safetyUsed?"この試合で既に企図":s.first||s.second||s.third?"走者あり":
      s.strikes?"追い込まれるリスク":b.run<8||b.power>5||current>=8?"走力・打撃力":alert>.25?"バント警戒":null);
    if(!safetyReason)methods.safety=(.12+.25*speed+.12*weak)*(field.gap??.5)*skill*skill
      *clip(.83+3*(field.safetyMargin??0),.1,1.25);
    if(["squeeze","safetySqueeze","hitRun"].includes(order)){
      for(const key of Object.keys(methods))methods[key]=0;
      if(order==="hitRun"){methods.ground=.42;methods.half=.58}
      else methods.sacrifice=1;
    }
    return {methods,order,advance,tagMargin,current,next,alert,reason,safetyReason};
  }
  function approach(s,d,h,style,rng){
    const b=s.b,two=s.strikes===2,first=!s.balls&&!s.strikes;
    const options=battingChoices(s,d,h,style);
    const {methods,order,advance}=options;
    const ranked=Object.entries(methods).filter(([,weight])=>weight>0).sort((a,b)=>b[1]-a[1]);
    const method=pick(Object.fromEntries(ranked),rng);
    const patience=(s.balls===3&&!two?(s.strikes===0?.69:.35):s.balls>s.strikes?.10:0)+(s.late&&s.lead<=-2?.08:0)
      +(first?-.2*h.firstStrike*d.adapt:0)+.035*style.contact;
    const weights={fast:.36+(s.p.fastKmh-150)*.003,normal:.32,slow:.24,special:two?.16:.06};
    if(s.balls===3&&s.first&&s.second&&s.third)weights.normal+=d.tactics*.65;
    for(const k of types)weights[k]=Math.max(.04,weights[k]+d.adapt*h.delta[k]*1.8);
    const target=pick(weights,rng);
    const quick=target==="fast"||target==="special";
    const side=rng()<clip(.52+h.outside*d.adapt,.14,.9)?1:-1;
    const strength=clip(h.strength*d.adapt*(Math.max(...Object.values(h.delta))+.30));
    const bunt=method==="sacrifice"||method==="safety";
    const swing=bunt?"bunt":method==="ground"?"grounder":method==="half"?"weak":"strong";
    const fly=method==="fly",push=advance&&method!=="full"&&!bunt;
    const gap=s.defense?.gap??.5;
    // A slow defender on the third-base side has the long throw to first.
    const right=clip(.43+((s.defense?.right??.5)-(s.defense?.left??.5))*.78
      +(s.second?(s.first?.12:.36):0)-(method==="safety"?.1:0),.08,.92);
    const buntSide=rng()<right?1:-1;
    const deaden=rng()<clip((method==="safety"?.19:.22)+gap*.24);
    const buntAim={x:buntSide*(deaden?.72:.93),y:deaden?.64:0};
    buntAim.magnitude=Math.hypot(buntAim.x,buntAim.y);
    const skill=clip((b.meet-5)/6,-.6,1);
    return {...options,method,target,quick,side,swing,patience,strength,weights,fly,push,
      buntSide,buntAim,busterRoll:rng(),choiceReason:bunt?(order!=="normal"?order:method==="safety"?
        "俊足と内野の隙を生かす":options.reason):methods.sacrifice?"通常打撃との重み比較":options.reason,
      reaction:d.reaction+sign(rng)*d.jitter-skill*12,
      noise:sign(rng)*d.error*(1-skill*.3), aim:sign(rng)*d.aim,
      timing:sign(rng)*d.timing*(1-skill*.32), roll:rng()};
  }
  // A single read of the charging infield while the pitcher is still winding
  // up. The batter must come out of the stance before the ball is released.
  function readBunt(a,s,d,advance) {
    const pressure=clip((advance-12)/68);
    const chance=pressure*clip((d.tactics-.45)*1.16+(s.failedBunt?.14:0)+(s.b.meet-5)*.022,0,.67);
    return {advance,pressure,chance,change:a.order==="normal"&&a.method==="sacrifice"&&a.busterRoll<chance};
  }
  // Samples contain only elapsed time and visible x/y. At most four samples,
  // one decision and one draw per pitch. A late break can defeat the read.
  function observe(a,s,d,samples,plate) {
    const p=samples.at(-1),q=samples.at(-3)||samples[0];
    if(p.ms<a.reaction||p.ms<=q.ms)return null;
    const dy=p.y-q.y;
    if(dy<=0)return null;
    const remaining=clip((plate.y-p.y)*(p.ms-q.ms)/dy,0,1800);
    const slope=(p.x-q.x)/dy,pace=p.ms+remaining;
    const prior=samples.length>=4?samples[0]:q;
    const drift=(slope-(q.x-prior.x)/Math.max(1,q.y-prior.y));
    const change=clip(drift*(plate.y-p.y)*(.34+d.eye*.54),-17,17);
    const quick=pace<560;
    const expected=a.side*s.outside;
    const projected=p.x+clip(slope*(plate.y-p.y),-120,120)+change+a.noise;
    const dx=projected-plate.x;
    const guessed=a.quick===quick;
    const rightSide=dx*expected>0;
    const early=(a.quick?-1:1)*(guessed?3:23)*(a.strength+.22);
    const error=a.timing*(guessed?1-.5*a.strength:1.05)+(rightSide?0:9*a.strength)+early;
    const contactWindow=clip(pace*.249,116,174);
    const outside=dx*s.outside;
    // Late contact by a right-handed batter, early by a left-handed batter.
    // Avoid fighting the pitch when its course opposes a productive out.
    const steer=a.push?s.outside*clip((36+dx)/43)*27:
      outside>18&&a.method!=="full"?12:a.method==="full"?-7:0;
    // A good read allows a small lead for the next input frame. A bad guess
    // about speed still matters, including at the highest level.
    const focus=clip((d.eye-.64)/.33,-1,1);
    const precision=Math.max(0,focus),impatience=Math.max(0,-focus);
    const inputLead=8*clip((56-d.timing)/42);
    const leadShift=a.swing==="bunt"?0:(plate.leadShift||0);
    const threshold=contactWindow-error-steer+inputLead+leadShift;
    const aim=dx*(a.fly?.66:a.method==="full"?.58:.48)+a.aim+expected*(2+6*a.strength);
    // Protect with two strikes. Otherwise be selective near the corners,
    // especially if the count permits waiting for a better pitch.
    const limit=plate.half+(s.strikes===2?6:-5-(s.balls>0?2:0)*d.eye)+(1-d.eye)*6
      +impatience*7-precision*(s.strikes===2?4:1);
    const confidence=clip(.5+(limit-Math.abs(dx))/(22+(1-d.eye)*21-precision*10));
    const hunt=(guessed?.045:-.043)*(a.strength+.5)+(rightSide?.022:-.024);
    const waitEdge=clip((Math.abs(dx)-24)/22)*Math.max(0,d.eye-.60);
    let swingChance=clip(.02+(1-d.eye)*.066+confidence*(.88+hunt-a.patience-(s.strikes===2?0:waitEdge*.4)+
      (s.strikes===2?.12:0))+(Math.abs(dx)<27?.20:0),.014,.989);
    if(a.method==="full"||a.fly)swingChance*=1-waitEdge*.64;
    // Separate chasing a tempting pitch from recognizing a hittable one.
    // Use only the projected course, before any mandatory team play.
    const edge=clip((Math.abs(dx)-plate.half+12)/20);
    if(s.first&&s.second&&s.third&&s.balls===3&&Math.abs(dx)<20)
      swingChance=clip(swingChance+a.patience*d.tactics*.55,0,.994);
    if(impatience){
      swingChance=clip(swingChance+impatience*(.10*edge-.11*(1-edge)),.02,.98);
    }else if(precision){
      // Once behind with two strikes, fight off the inside edge of the zone.
      const chaseRisk=s.strikes===2?clip((Math.abs(dx)-plate.half+1)/9):edge;
      const attack=clip(1-a.patience*2.5)*(1-chaseRisk);
      swingChance=clip(swingChance*(1-.50*precision*chaseRisk)+precision*attack*.08,.006,.994);
    }
    if(a.order==="hitRun")swingChance=Math.max(swingChance,clip((plate.half+37-Math.abs(dx))/26,0,.994));
    if(a.swing==="bunt")swingChance=a.order==="squeeze"?1:
      a.order==="safetySqueeze"?clip((plate.half-3-Math.abs(dx))/17,0,.98):clip(confidence*1.17,.01,.99);
    const commit=remaining<=Math.max(a.swing==="bunt"?115:48,threshold);
    const compact=a.method==="normal"&&(confidence<.67||(!guessed&&quick&&s.b.meet<=6));
    const action=commit?(a.roll<swingChance?(compact?"weak":a.swing):"take"):"wait";
    return {ms:p.ms,x:projected,remaining,pace,aim,confidence,threshold,leadShift,swingChance,guessed,
      action,steer,order:a.order,method:action==="take"?"take":a.method};
  }

  function steal(s,d,style,run,arm,base,prior,chance) {
    const margin=(run-7)*.21-(arm-5)*.14+(148-s.p.fastKmh)*.006;
    const pressure=s.late&&s.lead< -1?.38:s.close?1.18:1;
    const risk=clip(.92+margin*d.tactics+style.speed*.28,.24,1.62);
    return {base,margin,pressure,risk,chance:clip(chance*pressure*risk*(prior?.46:1),0,.58)};
  }
  // One offensive call per pitch. All times below are seconds since the
  // visible windup began. No target, selected pitch or future throw enters here.
  function runningCall(s,d,style,o,rng){
    const {from,arm,run,historySlow,runTime,tagTime,windup}=o;
    const third=s.third&&s.outs<2, pressure=s.close&&s.late&&s.lead>=-1;
    const lateDeficit=s.late&&s.lead< -1;
    const cooldown=o.recent?.43:1;
    const roll=rng(),jump=.042+(.31-.17*d.tactics)*rng()**1.6;
    const margin=tagTime-runTime-jump, safe=clip(.50+margin*1.7,.04,.96);
    const candidates=[];
    function offer(kind,chance,reason,target=o.target){
      candidates.push({kind,chance:clip(chance,0,.42),target,reason});
    }
    const eligible=s.outs<2&&s.balls<3;
    if(third&&pressure&&eligible&&!s.strikes&&s.b.power<8&&s.b.meet>=3){
      const freq=clip((.12+(s.outs?.10:0)+.014*(o.thirdRun-6)+.018*(6-s.b.power))*d.tactics,.035,.30);
      offer("squeeze",freq*.48,"接戦で三塁走者が先にスタート。投球にバットを合わせる","home");
      offer("safetySqueeze",freq*.52,"接戦の三塁走者。転がった打球を確認してから本塁を判断","home");
    }
    if(eligible&&from&&run>=6){
      const protection=s.b.power>=8?.54:1;
      const adjust=(.38+d.tactics*.8)*(pressure?1.22:lateDeficit?.32:1)*cooldown*protection;
      const high=d.tactics>=.8?1:d.tactics>=.7?.62:.18;
      const speed=clip(1+.23*style.speed+.035*(run-7),.72,1.3);
      const trust=clip(.23+.95*safe+.14*historySlow+.016*(6-arm),.08,1.25);
      const base=o.baseChance*adjust*speed*trust;
      if(from==="second"&&s.first&&o.firstRun>=6&&run>=7&&arm<=10)
        offer("double",(.14+.06*(run-7))*high*adjust*trust,"一・二塁の両走者が動き、捕手の送球先を分散","third");
      if(from==="first"&&third&&o.thirdRun>=8&&run>=6)
        offer("double",(.15+.04*(o.thirdRun-8))*high*adjust*(.54+.55*trust),"一・三塁。二塁送球が実際に出た時だけ本塁を再判断","second");
      if(from==="first"&&!s.third&&s.b.meet>=6&&s.strikes<2)
        offer("hitRun",(.09+.02*(s.b.meet-6))*adjust*speed*(d.tactics<.5?.28:1),"併殺回避。走者が先行し打者がミート優先");
      if(base>0){
        // A late break still has to occur before the plate. A slow receiver
        // or a previously observed late throw can justify the extra risk.
        if(from==="first"&&!s.third&&run>=9&&d.tactics>.65&&(arm<=5||o.lateExchange||(run>=10&&arm<=9&&historySlow>=.25))&&margin>-.08)
          offer("delayed",(.04+.04*historySlow)*adjust,"捕手の送球に余裕。動作をひと呼吸遅らせる");
        offer("steal",base*.73,"走者と捕手の到達時間差、投球履歴、打者と得点差を比較");
      }
    }
    let left=roll,chosen;
    for(const item of candidates)if((left-=item.chance)<0){chosen=item;break}
    const kind=chosen?.kind??"normal";
    const delay=kind==="delayed"?jump+.15:kind==="squeeze"?jump*.65:jump;
    return {kind,target:chosen?.target??null,delay,runTime,tagTime,margin,safe,arm,windup,run,historySlow,
      chance:Math.min(1,candidates.reduce((n,c)=>n+c.chance,0)),roll,candidates,
      reason:chosen?.reason??(!eligible?"二死または3ボールで走者を残す":!from?"進塁先または走者なし":run<6?"到達時間に余裕なし":"打者に任せる")};
  }
  function jump(d,rng){
    // The same wind-up as a human runner. More consistent reads of its start.
    return .085+rng()*(.28-.26*d.tactics);
  }
  function shift(s,d,h) {
    const protect=s.late&&s.close&&s.third&&s.outs<2;
    const bunt=!s.outs&&(s.first||s.second)&&s.b.power<=6&&s.strikes<2&&s.lead>=-1;
    const depth=clip((s.b.power-6)*8,-15,34)*d.tactics;
    const lateral=clip(h.pull*76*d.adapt,-26,26);
    const alert=clip((bunt?.6:0)+Math.max(0,h.bunt)*d.adapt);
    return {lateral,depth,alert,forward:(protect?42:alert*28)*d.tactics};
  }
  function chooseThrow(options,s,d,rng){
    const risk=s.late&&s.close,third=s.outs===2;
    const candidates=options.filter(o=>Number.isFinite(o.margin)).map(o=>{
      const margin=o.margin+sign(rng)*d.field;
      const chance=clip(.5+margin*2.7,.01,.99);
      const home=o.targetBase==="home",pivot=o.targetBase==="second"&&s.first;
      const priority=third?0:home?(risk?.85:.38):pivot?.32:o.targetBase==="third"?.19:0;
      // A runner still off the original base can be retired on appeal.
      // Prefer a sure third out over an extra relay to the plate.
      const value=chance*(1+priority*d.tactics)+clip(margin,-1,1)*(third?.32:.12)
        +(!third&&pivot&&margin>.22?.22:0)+(o.appeal&&margin>0?.16:0);
      return {...o,margin,chance,value};
    }).sort((a,b)=>b.value-a.value);
    return {base:candidates[0]?.targetBase,candidates};
  }
  function stretch(s,d,style,base,runner,receive,margin,rng){
    const next=clip(((s.next?.meet??5)+(s.next?.power??5)-11)/9,-1,1);
    const home=base==="home",walkOff=home&&s.bottom&&s.inning>=s.length&&s.lead===0;
    const preserve=s.late&&s.lead < -1;
    let threshold=home?[.85,.71,.51][s.outs]:base==="third"?.82:.76;
    threshold+=next*(home&&s.outs===2?.105:.045)-style.speed*.035;
    if(preserve)threshold+=home?.10:.15;
    else if(!home&&s.late&&s.close&&s.outs===2&&base==="third")threshold+=.08*d.tactics;
    else if(walkOff)threshold-=.145;
    else if(home&&s.late&&s.close&&s.lead<=0)threshold-=.07;
    threshold=clip(threshold,.35,.96);
    // This is a confidence estimate. The actual play is still judged from
    // base touches and throw timing in the shared game engine.
    const gap=receive-runner,noise=sign(rng)*d.run;
    const uncertainty=.16+d.run*.46+Math.min(6,runner)*.017;
    const chance=1/(1+Math.exp(-(gap-margin+noise)/uncertainty));
    const required=margin-noise+uncertainty*Math.log(threshold/(1-threshold));
    return {base,runner,receive,gap,required,chance,threshold,advance:gap>=required,
      policy:preserve?"走者を残す":walkOff?"サヨナラ走者":next>.4?"次打者を重視":s.outs===2?"二死から生還優先":"通常"};
  }
  function bullpen(s,d,style,record,options) {
    const left=Math.max(0,s.length-s.inning),reserve=left>=options.length*2;
    const threat=s.late&&s.close&&s.lead<=0;
    const pressure=clip((record.hitsAllowed+record.walksAllowed*1.25+record.runsAllowed*1.4-3)/8);
    const tolerance=.31+(threat?.19:0)+(s.length<=3?.065:0)+
      (pressure*.18+(s.b.power>=8?.04:0)+style.defense*.035)*d.tactics-(reserve?.13:0);
    const candidates=options.map(p=>{
      const quality=p.stuff*.39+p.control*.41+(p.fastKmh-120)*.045;
      const reserveArm=s.lead<=-4&&left>0;
      const platoon=s.b.bats===p.throws?.47:0;
      return {id:p.id,value:(reserveArm?-quality:quality)+platoon+Math.min(left,3)*p.stamina*.045};
    }).sort((a,b)=>b.value-a.value);
    const replace=!!candidates.length&&s.stamina<tolerance&&(s.stamina<.26||record.pitchCount>=6)
      && (!s.balls&&!s.strikes||s.stamina<.16);
    return {pressure,tolerance,replace,candidates};
  }
  function bench(s,d,starters,reserves,runners,offense) {
    const choices=[];
    if(!s.late||s.balls||s.strikes||!reserves.length)return choices;
    for(const sub of reserves)for(const p of starters){
      if(p.fromBench)continue;
      const dif=(sub.ratings?.[p.role]??sub[p.attr]??0)-p.defense;
      const field=p.role==="DH"?0:p.role==="CA"?dif:dif*.72+(sub.arm-p.arm)*.28;
      const hit=(sub.power-p.power)*(s.lead< -1?.62:.39)+(sub.meet-p.meet)*(s.lead< -1?.38:.61);
      const option={id:sub.id,role:p.role};
      if(offense) {
        const runner=runners.find(r=>r.id===p.id);
        if(p.id===s.batter&&!runner&&(s.first||s.second||s.third||s.lead<0))
          choices.push({...option,kind:"PH",score:hit+.16*field+.35*d.tactics});
        if(runner&&s.close&&s.lead<=0&&s.lead>=-1&&runner.base!=="third"&&p.run<7&&sub.run>=8)
          choices.push({...option,kind:"PR",base:runner.base,score:(sub.run-p.run)*.68+.14*hit+.10*field});
      } else if(s.lead<0&&p.role!=="DH"&&!s.outs)
        choices.push({...option,kind:"DEF",score:field+.26*hit});
    }
    return choices.sort((a,b)=>b.score-a.score);
  }
  return {matchup,runningCall,levels,types,style,scout,pitch,approach,readBunt,observe,steal,jump,shift,chooseThrow,stretch,bullpen,bench};
})();
