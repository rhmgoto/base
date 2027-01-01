"use strict";

// Pure decisions. Only the caller's small observations, never engine objects.
// All times are ms except field and run errors (seconds). Distances are canvas units.
const BaseballStrategy = (() => {
  const levels = [
    // 打撃反応と送球・走塁の判断時間を分離。単位はms。field,run は到達予測の誤差（秒）。
    // name, reaction, jitter, error, timing, aim, eye, mix, adapt, field, run, tactics, quickThrowRate
    ["かんたん",330,95,32,290,46,.15,.08,0,.24,.26,.15,.50],
    ["ふつう",240,68,16,180,26,.45,.35,.20,.14,.17,.40,.70],
    ["つよい",185,46,9,133,15,.70,.65,.55,.09,.11,.70,.80],
    ["かなりつよい",145,31,5,88,8,.86,.82,.80,.06,.074,.85,.90],
    ["最強",115,19,2.5,14,2.5,.97,.98,1,.033,.04,1,.98]
  ].map(([name,reaction,jitter,error,timing,aim,eye,mix,adapt,field,run,tactics,quickThrowRate],i)=>
    Object.freeze({name,reaction,jitter,error,timing,aim,eye,mix,adapt,field,run,tactics,quickThrowRate,
      index:i,startMs:[105,42,18,0,0][i],center:[.78,.52,.43,.31,.21][i],
      // 内外角から中央へ曲げる量を抑える割合。実際の制球誤差には適用しない。
      cornerHold:[0,0,0,.42,.68][i],
      // ストライク勝負での内角寄せと、打者手前での変速の追加枠。
      insideBias:[0,.12,.145,.16,.17][i],
      // 内外角の変化球を、ベース内から端へ曲げる比率。
      breakToEdge:[0,.43,.49,.54,.58][i],
      centerScale:[.95,.46,.36,.14,.055][i],
      centerRecovery:[1,1,.85,.34,.16][i],
      lateBend:[0,.29,.33,.36,.38][i],
      reverseBend:[0,.18,.22,.26,.30][i],
      reverseSpeed:[0,.18,.23,.28,.33][i],
      lateShift:[0,.12,.16,.19,.22][i],
      // 従来の長押し枠。打者手前での追加分は lateShift で別途調整する。
      holdRate:[.04,.11,.13,.24,.35][i],
      selection:[[.32,.41,.27,0],[.28,.48,.212,.028],[.216,.58,.17,.034],[.10,.694,.141,.065],[.061,.741,.13,.068]][i],
      fieldMs:[288,217,173,146,115][i],runMs:[275,210,170,145,115][i],
      commitMs:[315,275,249,228,212][i],guessMs:[96,86,77,62,47][i],
      readMs:[94,66,44,30,16][i],tracking:[.32,.54,.77,.91,1][i],surprise:[86,61,42,27,15][i]}));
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

  // Short-term motor memory is separate from opponent scouting. Even the
  // second delivery can be a surprise. Don't chain across a pitching change.
  function rhythm(log,pitcher){
    const recent=[];
    for(let i=log.length-1;i>=0&&recent.length<3;i--){
      const p=log[i];
      if(p.pitcher!==pitcher||!(p.velocity>0))break;
      recent.push(p);
    }
    const last=recent[0];
    if(!last)return null;
    const streak=matches=>{
      let n=0;
      for(const p of recent){if(!matches(p))break;n++}
      return n;
    };
    const speeds=recent.map(p=>p.velocity);
    return {last:last.velocity,speeds,mean:speeds.reduce((v,n)=>v+n)/speeds.length,
      run:streak(p=>Math.abs(p.velocity-last.velocity)<13),type:streak(p=>p.type===last.type),
      side:last.side,course:streak(p=>p.side===last.side),bend:last.bend,curve:streak(p=>p.bend===last.bend),
      alternating:speeds.length===3&&Math.abs(speeds[0]-speeds[2])<12&&Math.abs(speeds[1]-speeds[0])>24};
  }
  // A record is committed only at the end of a pitch. Short, exponentially
  // weighted history. A new pitcher inherits only a weak team prior.
  function scout(log,s,attack,learn=true,d=levels[2]){
    const memory=rhythm(log,s.pitcher);
    const grade=learn?d.adapt:0;
    const decay=.945-.12*grade, prior=4.8-3.6*grade;
    const minimum=grade>.9?2:grade>=.5?4:7;
    const atCount={fast:0,normal:0,slow:0,special:0};
    let examples=0;
    const stats={},weights={fast:0,normal:0,slow:0,special:0};
    function note(key,value,w){
      const v=stats[key]??={n:0,sum:0,mass:0};
      v.n++;v.sum+=w*Number(value);v.mass+=w;
    }
    let count=0,total=0,repeat=0,sideRun=0;
    const last=log.at(-1);
    const freshArm= !!last && last.pitcher!==s.pitcher;
    for(let i=log.length-1;i>=0;i--){
      const p=log[i],prev=log[i-1],age=log.length-1-i;
      if(age===repeat&&p.type===last.type&&p.pitcher===s.pitcher)repeat++;
      if(age===sideRun&&p.side===last.side&&p.pitcher===s.pitcher)sideRun++;
      const w=decay**age*(attack?(p.pitcher===s.pitcher?1:.20):
        (p.batter===s.batter?1.65:1)*(p.pitcher===s.pitcher?1:.45));
      const same=p.balls===s.balls&&p.strikes===s.strikes;
      if(attack&&learn&&same&&p.pitcher===s.pitcher){
        // An opening fastball can be hidden in a long sequence of slow
        // pitches. Count only comparable situations with this pitcher.
        atCount[p.type]+=.96**age;
        examples++;
      }
      const sequence=prev&&prev.type===last.type&&prev.pitcher===s.pitcher;
      const context=w*(1+grade*((same?4:p.strikes===2&&s.strikes===2?2:0)+(sequence?4:0)));
      note("lane",p.side,context);
      note("acceleration",p.change||0,context);
      if(p.steal!==undefined)note("steal",p.steal,w);
      weights[p.type]+=context;total+=context;
      count+=w;
      note("outside",p.side>0,w);note("bunt",!!p.bunt,w);
      if(p.zoneKnown!==false)note("strike",p.zone,w);
      note("fast",p.type==="fast"||p.type==="special",context);
      if(p.balls===0&&p.strikes===0){
        note("first",p.swing,w);if(p.zoneKnown!==false)note("firstStrike",p.zone,w);
      }
      if(p.strikes===2)note("protect",p.swing,w);
      if(p.zoneKnown!==false)note(p.zone?"inZone":"chase",p.swing,w);
      note(p.side>0?"awaySwing":p.side<0?"insideSwing":"middleSwing",p.swing,w);
      // The plate is viewed from above. These are observed changes of pace,
      // not unobservable pitch heights or the opponent's control inputs.
      if(!attack){
        if(p.zoneKnown!==false&&!p.zone){
          if(p.pace)note("chase_"+p.pace,p.swing,w);
          if(p.gapBalls>=1-1e-6)note("wideChase",p.swing,w);
        }
        if(p.swing){
          note("full",!!p.full,w);
          if(p.pace)note("missPace_"+p.pace,p.miss,w);
          if(p.side)note(p.side>0?"awaySolid":"insideSolid",!!p.solid,w);
        }
      }
      if(p.swing){
        note("miss_"+p.type,p.miss,w);note("damage_"+p.type,!!p.solid,w);
        note("half",p.method==="half",w);
        if(p.side)note(p.side>0?"awayMiss":"insideMiss",p.miss,w);
        if(p.type==="fast"||p.type==="special"){
          note("late",p.timing>32,w);note("solidFast",p.solid||["homer","double","triple"].includes(p.result),w);
        }
        if(p.type==="slow"||(!attack && (p.pace==="offSpeed"||p.breaking)))note("early",p.timing< -32,w);
      }
      if(p.dir)note("right",p.dir>0,w);
    }
    const bias=(key,base)=>{
      const v=stats[key];
      if(!learn || !v || v.n<Math.min(3,minimum) || log.length<minimum)return 0;
      return clip((v.sum-v.mass*base)/(v.mass+prior),-.58,.58);
    };
    const strength=learn&&log.length>=minimum?clip((count-.5)/(9-7*grade)):0;
    const delta=Object.fromEntries(types.map(t=>[t,strength*(weights[t]/(total||1)-.25)]));
    const mass=Object.values(atCount).reduce((a,b)=>a+b,0);
    const favorite=types.find(t=>atCount[t]>.67*mass);
    if(favorite&&examples>=minimum&&strength>0){
      // Repeated evidence, with a cap so the batter can still guess wrong.
      delta[favorite]+=1.28*grade*clip((examples-1)/4)*atCount[favorite]/(mass+.5);
    }
    return {memory,atCount,lane:bias("lane",0),acceleration:bias("acceleration",0),steal:bias("steal",.1),n:log.length,stats,delta,strength,last:freshArm?null:last?.type,side:freshArm?null:last?.side,repeat,
      sideRun,freshArm,pace:freshArm?null:last?.pace,
      awaySolid:bias("awaySolid",.3),insideSolid:bias("insideSolid",.3),full:bias("full",.42),
      offChase:bias("chase_offSpeed",.31),zipChase:bias("chase_quick",.31),wideChase:bias("wideChase",.20),
      offMiss:bias("missPace_offSpeed",.2),zipMiss:bias("missPace_quick",.2),
      late:bias("late",.25),early:bias("early",.28),solid:bias("solidFast",.32),
      fast:bias("fast",.44),outside:bias("outside",.43),chase:bias("chase",.31),
      first:bias("first",.55),firstStrike:bias("firstStrike",.60),
      away:bias("awaySwing",.56),inside:bias("insideSwing",.56),
      bunt:bias("bunt",.05),protect:bias("protect",.68),pull:bias("right",.5),
      half:bias("half",.3),awayMiss:bias("awayMiss",.12),insideMiss:bias("insideMiss",.12),
      damage:Object.fromEntries(types.map(t=>[t,bias("damage_"+t,.35)])),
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
  // Desired strike priority, not a roll for the outcome. Rows are grouped
  // by balls, then strikes. Only ordinary course and button choices follow.
  const attackCount=[
    [[85,78,72,67,63],[76,66,57,51,46],[68,55,45,40,35]],
    [[88,83,80,76,73],[84,77,71,67,63],[72,60,53,48,45]],
    [[93,90,88,85,83],[90,87,83,80,78],[83,78,73,68,65]],
    [[95,92,90,88,85],[95,92,90,88,85],[95,92,90,88,85]]
  ];
  // 誘い球の一部だけを、リリース後に曲げずに外す。0なら従来の変化球。
  function straightBait(s,d,h,duel,type,rng){
    if(duel.secure||s.balls===3||type==="special")return 0;
    const loaded=s.first&&s.second&&s.third;
    const two=s.strikes===2, ahead=s.strikes>s.balls;
    const paceChase=type==="slow"?h.offChase:type==="fast"?h.zipChase:h.chase;
    const bite=h.chase*.55+paceChase*.45;
    const confidence=d.adapt*(bite+.35*h.miss[type]);
    const rate=.16+.28*d.mix+.16*confidence+d.adapt*((two?.12:0)-(s.balls>=2?.22:0));
    if(rng()>=clip(rate,.08,.68))return 0;
    // 余裕のないカウントは際どく。大きく外すのは追い込んで余裕のある時だけ。
    const room=ahead&&!loaded&&s.balls<2;
    const wide=two&&room ? clip(.08+d.adapt*((s.balls===0?.09:.02)
      +.44*bite+.66*h.wideChase),0,.62) : 0;
    const one=clip(.32+d.adapt*((room?(two?.22:.08):-.15)
      -(s.balls>=2?.12:0))+.32*confidence,.04,.70);
    const roll=rng();
    return roll<wide ? 2 : roll<wide+(1-wide)*one ? 1 : .5;
  }
  const attackPlan = {
    strength:[0,.35,.75,.95,1], paceMs:[0,4,6,8,10],
    first:.66, ordinary:.48, behind:.76, ahead:.10, finish:.32, repeat:.48,
    firstScale:.35, earlySlow:.28
  };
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
    const pressure=attackCount[s.balls][s.strikes][d.index]/100;
    const confidence=clip(pressure+(loaded?.12:s.first?.035:0)+fatigue*.07
      -adjust*(h.chase*.34+(first?h.first*.13:0))-(danger&&!s.first?.028:0),.23,1);
    const attack=duel.avoid?0:attackPlan.strength[d.index];
    const cut=first?attackPlan.first:behind?attackPlan.behind:two&&s.balls===0?attackPlan.ahead:
      two&&s.balls===1?attackPlan.finish:attackPlan.ordinary;
    const repeatBait=!first&&s.lastBait ? attackPlan.repeat : 0;
    const rawChase=clip((.815-confidence)*1.06+(two?.09:0)+adjust*(h.chase*.56+h.half*.08+h.protect*.16+h.offChase*.14)
      -(s.balls>=2?.13:0),.01,.76);
    // 元々少ない初球の誘いは残し、見送る打者と追う打者を区別する。
    const scale=first?clip(rawChase/attackPlan.firstScale):1;
    const chase=rawChase*(1-cut*attack*scale)*(1-repeatBait*attack)*(1-.75*d.insideBias);
    const tempt=rng()<(duel.secure?0:duel.avoid?.73:chase);
    const change=h.pace==="quick"||h.last==="fast"||h.last==="special";
    const doublePlay=force&&!mustThrow&&rng()<clip(.18+.32*mix+(6-b.run)*.035
      +(s.close&&s.late?.12:0)-(two?.12:0),.1,.73);
    const contrast=change?mix*(s.strikes===1&&s.balls===0?1.25:1):0;
    const chaseSlow=tempt?adjust*(h.offChase-h.zipChase):0;
    // 基礎比率は制球・速球・遅い球・決め球の順。結果ではなく選択の重みを変える。
    const [command,fast,slow,finisher]=d.selection;
    const need=duel.avoid?0:[[0,0,0],[.22,.10,0],[1.45,.55,.25],[5,3,1.45]][s.balls][s.strikes];
    const finish=two&&s.balls<2;
    const reserve=clip((5-(p.stamina??5))/4);
    const repeatFinish=h.last==="special"?.4:1;
    const weight={
      fast:fast*clip(1+(p.fastKmh-152)*.009+(p.stuff-6)*.034-contrast*.35
        +(change?0:mix*.16)-fatigue*.27-(doublePlay?.16:0)+adjust*h.steal*.46,.45,1.6),
      normal:command*clip(1+(p.control-6)*.035+fatigue*.78+(confidence-.74)*.39,.58,1.95),
      slow:slow*clip(1+(p.slowChange-6)*.046+contrast*.51+(doublePlay?.5:0)-(mustThrow?.2:0),.5,2),
      special:s.stamina<.24?0:finisher*(finish?2.35:two?1.2:.90)*(1+style.defense*.1)
        *clip(1+(p.fastKmh-150)*.009+(p.stuff-6)*.04-reserve*.24-fatigue*.54,.32,1.5)*repeatFinish
    };
    // On-time misses are evidence for the pitch too. Do not let the
    // absence of early swings cancel repeated misses against slow pitches.
    const early=h.early<0&&h.miss.slow>.20?0:h.early;
    const factors={fast:h.late*1.42-h.solid+h.zipMiss*.35-chaseSlow,
      normal:h.solid*.45+(h.damage?.fast||0)*.3,slow:early*(1.23+attackPlan.earlySlow*attack)+h.solid*.92+h.offMiss*.35+chaseSlow,special:h.late};
    for(const t of types){
      if(!weight[t])continue;
      weight[t]=weight[t]*clip(1+adjust*(factors[t]+h.miss[t]*.69-(h.damage?.[t]||0)*.62),.46,1.84);
      if(h.last===t)weight[t]*=clip(1-h.repeat*mix*.24,.23,1);
    }
    weight.normal*=1+need*(1+walkCost*.36)*(1+(mustThrow?2.6:1.2)*adjust);
    if(!duel.avoid && s.balls>=2)weight.normal+=need*.026*adjust;
    weight.slow/=1+need*.56;
    if(first)weight.fast*=1.16+.18*attack;
    if(behind)weight.normal*=1+.18*attack;
    if(finish)weight.normal*=.68;
    if(duel.secure){weight.special=0;weight.slow*=.8}
    const type=pick(weight,rng);
    const soft=type==="slow",zip=type==="fast"||type==="special";
    const direct=d.center+.42*(confidence-.77)+fatigue*.063-(danger?.10:0)*mix
      -(first?h.first*adjust*.55:0)-(s.close&&s.late?.045:0)-adjust*h.full*.08;
    const counter=h.side?(-h.side)*mix*Math.min(.33,h.sideRun*.135):0;
    // 内角を続けた後は外も使う。左右打席の反転は direction で行う。
    const insideBias=d.insideBias*(h.side<0 ? .35 : zip ? 1.2 : 1);
    const outside=clip(.52-insideBias+adjust*((h.awayMiss-h.insideMiss)*.25+(h.away-h.inside)*.26+(h.insideSolid-h.awaySolid)*.31)
      +counter+mix*((sameHand?.052:-.038)+advantage*.12)+(danger?.08:0)-(doublePlay?.16:0),.18,.84);
    const commandCenter=type==="normal" ? Math.min(.4,need*.11) : 0;
    // ボール先行時は四球回避のため、中央を減らす度合いを緩める。
    const middle=duel.avoid?.025:clip(direct+commandCenter+(1-duel.control)*.034+(duel.secure?.18:0),.025,.94);
    const centerScale=d.centerScale+(1-d.centerScale)*d.centerRecovery*(duel.secure?.56:behind?.22:0);
    const challenge=d.index && !duel.secure && !behind && (danger || (first&&h.first>.1));
    const center=middle*(d.index<2?1:.70)*(1-(duel.secure||behind?0:d.insideBias*.65))
      *centerScale*(challenge?1-.65*adjust:1);
    const outsideBalls=tempt?straightBait(s,d,h,duel,type,rng):0;
    // 内角の見せ球は半個分の速球だけ。制球難・疲労時や押し出しの危険がある時は避ける。
    const showInside=outsideBalls===.5&&type==="fast"&&!duel.avoid&&!loaded&&s.balls<2
      &&duel.control>=.5&&rng()<clip(.09+adjust*(.07+.2*(h.away-h.inside)+.14*h.insideMiss),.04,.32);
    // 追い込んだら緩急か外への切り返しを優先する。外す直球・四球回避を優先し、
    // 二つを併用した直後はどちらも休ませる。通常の抽選にも同じ連投制限を適用。
    const putAway=two && d.index>0 && !duel.secure && !duel.avoid && !outsideBalls && !mustThrow;
    const finishRate=putAway ? (.15+.035*d.index)*(1-.45*fatigue)*(s.balls===2?.72:1) : 0;
    const finishRoll=putAway?rng():1;
    const inOut=finishRoll<finishRate && !s.lastInOut;
    const downUp=finishRoll>=finishRate && finishRoll<2*finishRate && !s.lastDownUp && !tempt;
    const side=tempt?(showInside?-1:1):inOut?1:rng()<center?0:rng()<outside?1:-1;
    const direction=side*s.outside;
    const bendRate=(side?.34+mix*.66:.035+mix*.23)*(1-fatigue*.29)
      *(type==="normal"?.68:1)*(d.index===0?.65:1);
    const bendRoll=tempt?0:rng();
    const purposeful=tempt||bendRoll<bendRate;
    // 同じ抽選の中で曲げ方を選ぶ。外す直球と四球を避ける配球はそのまま。
    const edgeBreak=d.breakToEdge>0 && side!==0 && !duel.secure && !outsideBalls &&
      (tempt || bendRoll<bendRate*d.breakToEdge*(behind?.65:two?1.15:1));
    const offSpeed=soft||(!outsideBalls&&!zip&&(doublePlay||change&&rng()<.53+mix*.24||tempt&&h.offChase>h.zipChase));
    const goal=showInside?"内角を見せる":tempt?"外へ誘う":mustThrow||behind?"ストライク確保":
      doublePlay?"併殺を狙う":danger&&side?"長打警戒":two&&side&&!zip?"見逃し三振を狙う":
      two?"空振りを狙う":change&&offSpeed?"緩急":side<0?(zip?"詰まらせる":"内角を見せる"):
      side>0&&purposeful?"芯を外す":first?"先行":"次球への布石";
    const bend=[],speed=[];
    if(purposeful&&!outsideBalls){
      const dir=edgeBreak?direction:tempt?s.outside:side?-direction:(p.rightBreak>p.leftBreak?1:-1);
      const skill=breakRating(dir);
      const onset=tempt?(edgeBreak?.34:.28):edgeBreak?.52:.45;
      const start=clip(onset+sign(rng)*(edgeBreak?.14:.13-.07*mix),.21,.68);
      const length=(soft?.068:zip?.187:.121)*(tempt?1.47:1)*clip(1+(skill-6)*.025,.8,1.21);
      bend.push({direction:dir,start,end:Math.min(.94,start+length)});
    }
    // 投球直後・中間・打者手前からの長押し。四球を避ける場面では従来通り変速しない。
    const changeSkill=offSpeed?p.slowChange:p.fastChange??5;
    const tap=(type==="normal"?.58:1)*clip(mix*(.58+(offSpeed?.17:0)+(changeSkill-5)*.02)+adjust*h.bunt*.24-fatigue*.15,.015,.89);
    const hold=duel.secure?0:d.holdRate*(type==="normal"?.55:1)*(1-fatigue*.35);
    // 直前の速さを裏切る。追い込んだら増やし、疲労時と四球の危険がある場面では控える。
    const lateRate=tempt||duel.secure||mustThrow ? 0 :
      d.lateShift*(two?1.22:behind?.66:1)*(1-fatigue*.55);
    const roll=rng();
    if(!outsideBalls&&roll<hold){
      // 遅い球は手前で加速、速球・決め球は即加速または中間からの減速を優先。
      const choice=rng();
      let direction,start;
      if(soft && choice<.70){
        direction=1;start=.70+rng()*.11;
      }else if(zip && choice<.40){
        direction=1;start=0;
      }else if(zip && choice<.76){
        direction=-1;start=.45+rng()*.10;
      }else{
        direction=rng()<.5?1:-1;
        const phase=rng();
        start=phase<.26?0:phase<.60?.43+rng()*.14:.70+rng()*.13;
      }
      speed.push({direction,start,end:1,holdToPlate:true});
    }else if(lateRate>0 && roll<hold+lateRate){
      const paceShift=h.pace==="quick"?-.18:h.pace==="offSpeed"?.18:0;
      const acceleration=clip(.5+paceShift+(soft?.18:zip?-.12:0)-(doublePlay?.32:0)
        +adjust*(h.late-h.early)*.34+((p.fastChange??5)-(p.slowChange??5))*.025,.18,.82);
      const direction=rng()<acceleration?1:-1;
      // 変化量は共通の投球操作に任せ、変化の大きい投手ほど入力を遅らせる。
      const skill=(direction>0?p.fastChange:p.slowChange)??5;
      const start=clip(.72+(skill-5)*.012+(direction<0?.025:0)+sign(rng)*.045,.70,.86);
      speed.push({direction,start,end:1,holdToPlate:true});
    }else if(!outsideBalls&&roll<hold+(1-hold)*tap){
      const dir=offSpeed?-1:1;
      const start=.26+rng()*(two||tempt?.49:.4);
      speed.push({direction:dir,start,end:start+(offSpeed?.026:.067)+mix*(offSpeed?.013:.042)});
    }
    // Relative to the legal corner command. The engine tests reachable bends
    // against this desired endpoint before sampling any actual command error.
    let edge=outsideBalls?null:tempt?1.55:side?clip(1.44-confidence*.96+(danger?.045:0),.51,1):.17;
    // 1は端ぎりぎり。ストライクを取りたい場面ではゾーン内へ戻す余地を残す。
    if(d.cornerHold && side && !tempt && bend.length){
      const hold=d.cornerHold*(duel.secure?.45:s.balls>=2?.7:1);
      edge+=(1-edge)*hold;
    }
    if(side&&!tempt&&!duel.secure)edge*=1-attack*(behind?.14:two&&s.balls<2?.025:.085);
    // edgeFraction は投球開始時のスティックの狙い、edge は変化後の目標。
    // ゾーン外へ抜くのは既に誘い球を選んだ場合だけ。内角は死球を避けて浅めに。
    let edgeFraction;
    if(edgeBreak){
      edgeFraction=tempt?.73:soft?.42:.51;
      const margin=(behind?.09:0)+fatigue*.08+(1-duel.control)*.07;
      const corner=[0,.88,.91,.96,1][d.index];
      edge=tempt?(two&&s.balls<2?1.59:1.45)
        :corner-(side<0?.085:0)-margin;
    }
    // 外角から真ん中へ戻す球でも、ベースの外半分に残す。
    if(d.index && !edgeBreak && side>0 && !tempt && !duel.secure && bend.length){
      edge=Math.max(edge,.58+.20*mix-(behind?.07:0));
    }
    // 内角は球数がかさんだときにストライク側へ余裕を残す。
    if(d.index && side<0 && !tempt && bend.length && s.balls>=2)edge=Math.min(edge,.78);
    if(duel.secure){
      speed.length=0;
      if(!side)bend.length=0;
      else if(!bend.length)bend.push({direction:-direction,start:.38,end:.59});
    }
    let step=Math.round(sign(rng)*(1+mix)-direction+arm*.65);
    const reasons=[goal,duel.policy,`${s.balls}ボール${s.strikes}ストライク`];
    // 変化中に再判断せず、リリース前に左右・緩急の操作区間をすべて決める。
    if(d.index && !duel.secure && !outsideBalls && !mustThrow){
      const variety=(1-fatigue*.4)*(behind?.74:two?1.10:1);
      // 長押しで既に緩急をつける投球は、元の二段変速の頻度を保つ。
      const reverseSpeed=(downUp && !speed[0]?.holdToPlate) || rng()<d.reverseSpeed*variety;
      const accelerateFirst=reverseSpeed && !downUp && rng()<(doublePlay?.84:soft?.64:zip?.40:.5);
      const firstDir=accelerateFirst?1:-1;
      if(reverseSpeed && !(two && s.lastDownUp && firstDir<0)){
        const start=.08+rng()*.29;
        const length=(soft?.055:.09)*(.78+rng()*.55);
        speed.splice(0,speed.length,
          {direction:firstDir,start,end:start+length,byDistance:true},
          {direction:-firstDir,start:.54+rng()*.21,end:1,byDistance:true,holdToPlate:true});
        reasons.push(firstDir>0?"加速から減速":"減速から加速");
      }
      if(side && (!tempt || inOut)){
        const draw=inOut?0:rng()/variety;
        if(draw<d.reverseBend+d.lateBend){
          const reverse=draw<d.reverseBend && !(two && side>0 && s.lastInOut);
          bend.length=0;
          if(reverse){
            // 目標側から一度逆へ振り、反対方向に長く入力して切り返す。
            step=direction*(rng()<.7?2:3);
            const start=.10+rng()*.16;
            bend.push({direction:-direction,start,end:start+.09+rng()*.055,byDistance:true});
            reasons.push(side>0 && two?"内側から外へ切り返す":"横変化を切り返す");
          }else{
            reasons.push("打者手前で鋭く曲げる");
          }
          const start=reverse?.42+rng()*.16:.66+rng()*.12;
          bend.push({direction,start,end:1,byDistance:true});
          edgeFraction=.62;
          edge=tempt?(s.balls<2?1.53:1.41):
            [0,.74,.79,.84,.86][d.index]+(side>0?.04:0)-(behind?.08:0)-(s.balls>=2?.08:0);
        }else if(bend.length && rng()<.26){
          const start=.12+rng()*.18;
          bend[0]={...bend[0],start,end:start+(bend[0].end-bend[0].start)*.56};
        }
      }
    }
    // 上位は曲げ始めの位置によらず、本塁到達時に内外角へ残す。ボール先行時は少し余裕を取る。
    if(d.index>=3 && side && !tempt && bend.length){
      const minimum=(d.index===4?.77:.71)-(s.balls>=2?.09:0);
      edge=Math.max(edge,minimum);
    }
    // 中央狙いを減らした分、曲げない球を端ぴったりから少しだけ戻して四球を抑える。
    if(d.index && side && !tempt && !bend.length){
      edgeFraction=edge=s.balls>=2?.73:.88;
    }
    if(edgeBreak && !bend[0]?.byDistance)reasons.push(tempt?"ゾーンから外へ誘う":side<0?"内角へ食い込ませる":"外角の端へ逃がす");
    if(speed[0]?.holdToPlate && speed[0].start>=.70)reasons.push(speed[0].direction>0?"打者手前で加速":"打者手前で減速");
    if(outsideBalls)reasons.push(`${outsideBalls}個分外す・変化なし`);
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
    return {type,direction,side,goal,purpose:goal,bend,speed,weight,confidence,chase,direct:center,duel,edgeFraction,
      step,adjust:factors,edge,tempt,outside,outsideBalls,
      walkCost,doublePlay,reasons,matchup:{pitcher:p.throws,batter:s.outside===1?"R":"L",sameHand},
      estimated:{samples:h.n,late:h.late,early:h.early,chase:h.chase,offChase:h.offChase,
        zipChase:h.zipChase,wideChase:h.wideChase,full:h.full,first:h.first,bunt:h.bunt,away:h.away,inside:h.inside,miss:h.miss}};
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
    if(d.index===4&&!two&&b.power>=7&&s.balls>s.strikes)methods.full*=1.65;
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
    const m=h.memory,elite=d.index===4;
    const ready=two||(method==="half"&&b.power<7);
    const hunt=!two&&b.power>=7&&(s.balls>s.strikes||method==="full");
    if(m&&d.adapt){
      if(m.alternating)weights[m.speeds[1]>m.last?"fast":"slow"]+=d.adapt*2;
      else if(h.last)weights[h.last]+=d.adapt*m.type*.24;
      if(h.acceleration>.08)weights.fast+=h.acceleration*d.adapt;
      if(h.acceleration<-.08)weights.slow-=h.acceleration*d.adapt;
    }
    const target=pick(weights,rng);
    const quick=target==="fast"||target==="special";
    const side=rng()<clip(.52+(h.outside*.7+(h.lane||0)*.46)*d.adapt,.08,.94)?1:-1;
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
    return {...options,m,elite,ready,hunt,skill,method,target,quick,side,swing,patience,strength,weights,fly,push,
      buntSide,buntAim,busterRoll:rng(),choiceReason:bunt?(order!=="normal"?order:method==="safety"?
        "俊足と内野の隙を生かす":options.reason):methods.sacrifice?"通常打撃との重み比較":options.reason,
      reaction:d.reaction+sign(rng)*d.jitter-skill*12-strength*22,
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
  // Signed error in ms. A slower ball after fast pitches makes the swing
  // start earlier. Use a single offset, not separate stacking penalties.
  function readPace(a,d,v,dx,drift,s){
    const m=a.m,band=v>=148?"fast":v<122?"slow":"normal";
    const guessed=a.target===band||a.target==="special"&&band==="fast";
    const rightSide=Math.abs(dx)<14||dx*s.outside*a.side>0;
    const matches=m&&Math.abs(v-m.last)<14;
    const familiar=matches?clip((m.run*.19+m.type*.07+(m.course>1&&Math.sign(dx*s.outside)===m.side?.12:0)
      +(m.bend&&m.curve>1&&Math.sign(drift)===m.bend?.1:0))*(.23+.77*d.adapt)):0;
    const reference=m?.last??v;
    const change=v-reference;
    const diff=m?change*.8+(v-m.mean)*.2:0;
    const anticipation=m?.alternating&&Math.abs(v-m.speeds[1])<15?d.adapt:0;
    const prepared=guessed?(a.ready?.31:.44)+a.strength*.20:a.ready?.16:0;
    const surprise=Math.sign(diff)*clip((Math.abs(diff)-6)/44,0,1.24)*d.surprise
      *clip(1+(m?.run-1||0)*.15-prepared-anticipation*.42-a.skill*.19,.14,1.32);
    const focus=clip(familiar*.57+anticipation*.36+(guessed?a.strength*.28:0),0,.77);
    // 見えている球速と記憶の差だけを使う。速度帯を読み違えた側へ一度だけずらす。
    const gap=clip((Math.abs(change)-18)/27);
    const paceError=!m||a.order!=="normal"||a.swing==="bunt"||a.method==="buster"||guessed ? 0 :
      Math.sign(change)*attackPlan.paceMs[d.index]*gap*gap*(3-2*gap)
      *clip(.76+.12*(m.run-1))*(1-familiar*.65)*(1-anticipation*.8);
    return {v,band,guessed,rightSide,familiar,focus,surprise,paceError,previous:m?.last,recent:m?.speeds};
  }
  // Direction is in screen coordinates, so a change of batter handedness
  // doesn't erase what the team has seen from this pitcher.
  function reversalMemory(history,pitcher){
    const seen={};
    for(let i=history.length-1,age=0;i>=0 && age<14;i--,age++){
      const p=history[i];
      if(p.pitcher!==pitcher)break;
      for(const [axis,dir] of [["bend",p.reverseBend],["shift",p.reverseSpeed]]){
        if(dir)seen[axis+dir]=(seen[axis+dir]||0)+Math.pow(.83,age);
      }
    }
    return seen;
  }
  // Infer a change in acceleration from visible displacements. Compare
  // lateral slopes, not x velocities: changing pace also scales x velocity.
  function trackReversal(a,samples,plateY){
    const p=samples.at(-1),q=samples.at(-2);
    const m=a.motion??={start:p.y};
    if(!q||q.y>=plateY||p.ms<=q.ms||p.y<=q.y)return;
    const vy=(p.y-q.y)*(1000/60)/(p.ms-q.ms), slope=(p.x-q.x)/(p.y-q.y);
    if(m.vy){
      const progress=clip((q.y-m.start)/Math.max(1,plateY-m.start));
      const dy=vy/m.vy-1, dx=(slope-m.slope)*vy;
      const notice=(key,delta,threshold)=>{
        if(m[key]||Math.abs(delta)<threshold)return;
        const dir=Math.sign(delta), first=key+"First";
        if(!m[first])m[first]={dir,progress};
        // Ignore a one-frame kink at the lateral speed limit.
        else if(m[first].dir!==dir && progress-m[first].progress>=.12)m[key]={dir,progress};
      };
      notice("shift",dy,.005);
      notice("bend",dx,.027+Math.abs(dy)*.42);
    }
    m.vy=vy;
    m.slope=slope;
  }
  function reversalRead(a,d){
    const {bend,shift}=a.motion||{};
    if((!bend&&!shift)||a.swing==="bunt")return null;
    const strength=(key,turn)=>{
      if(!turn)return 0;
      const reps=a.repeats?.[key+turn.dir]||0;
      const learned=(.55+.35*d.adapt)*(1-Math.exp(-reps*(.36+.37*d.adapt)));
      const late=clip((turn.progress-.35)/.4);
      return (1-learned)*(.68+.55*late)*(1-.12*a.skill);
    };
    const lateral=strength("bend",bend), pace=strength("shift",shift);
    // Use a pre-release roll independent of swing selection; no extra RNG
    // or repeated rolls while waiting for the trigger.
    const scale=(.6+.8*a.busterRoll)*[1.25,1.06,.86,.64,.41][d.index];
    const delay=shift ? shift.dir*pace*94 : 0;
    return {ms:clip(scale*(delay+(shift?.dir<0?-1:1)*lateral*72),-155,155),
      x:bend?-bend.dir*lateral*scale*31:0};
  }
  // 見えた変速・横変化に対する始動のずれ。投球ごとのタイミング誤差を再利用し、
  // 読み直すたびに抽選しない。切り返しには専用の学習済みの読みを優先する。
  function movementTiming(a,d,read,reversal){
    if(a.swing==="bunt" || !a.motion)return 0;
    // 球速帯と内外角の両方を外すと、踏み込みを直す時間が足りなくなる。
    const wrong=read.guessed===false && !read.rightSide;
    if(reversal)return clip(reversal.ms*(wrong?1.50:1.18),-165,165);
    const {shiftFirst,bendFirst}=a.motion;
    if(!shiftFirst&&!bendFirst)return 0;
    const start=Math.max(shiftFirst?.progress??0,bendFirst?.progress??0);
    const late=clip((start-.25)/.5);
    const scale=(.78+.42*late)*(1-.60*(read.focus||0));
    const scatter=a.timing/d.timing*(48-4*d.index+(wrong?28:0));
    // 加速には振り遅れ、減速には早振りが出やすい。横変化と重なっても一度だけ。
    return scale*(scatter+(shiftFirst?.dir||0)*(.18*d.surprise+7));
  }
  // Re-evaluate the trajectory at elapsed-time intervals. The scheduled
  // trigger runs between reads too. The random draws belong to approach().
  function observe(a,s,d,samples,plate) {
    const p=samples.at(-1),q=samples.at(-3)||samples[0];
    if(p.ms<a.reaction&&plate.y-p.y>30||p.ms<=q.ms)return null;
    const reversal=reversalRead(a,d);
    if(a.read&&p.ms>a.read.ms&&(a.read.committed||p.ms<a.nextRead&&p.y<plate.y-26))return trigger(a,d,a.read,p.ms,reversal);
    const dy=p.y-q.y,dt=p.ms-q.ms;
    if(dy<=0)return null;
    const remaining=clip((plate.y-p.y)*dt/dy,0,1800);
    const slope=(p.x-q.x)/dy,pace=p.ms+remaining;
    const prior=samples.length>=4?samples[0]:q;
    const drift=prior===q?0:slope-(q.x-prior.x)/Math.max(1,q.y-prior.y);
    const change=clip(drift*(plate.y-p.y)*(.23+d.eye*.68),-17,17);
    const raw=p.x+clip(slope*(plate.y-p.y),-120,120)+change-plate.x;
    const v=dy/dt*(plate.speedUnit??145);
    const read=readPace(a,d,v,raw,drift,s);
    const {guessed,rightSide,focus,surprise}=read;
    const expected=a.side*s.outside,two=s.strikes===2;
    // Late movement can leave a hitter tracking the earlier line.
    const lag=a.read?clip((a.read.raw-raw)*(1-d.eye)*.77,-30,30):0;
    // Carry the previous line into the zone decision as well as footwork.
    const dx=raw+lag+a.noise*(1-focus*.68)+(reversal?.x||0)*.42;
    const steer=a.push?s.outside*clip((36+dx)/43)*27:
      dx*s.outside>18&&a.method!=="full"?10:a.method==="full"?-5:0;
    const misread=(rightSide?0:1)*(a.ready?.48:1);
    // A sudden change of lane takes a second step. Do not chase the final
    // location once committed. The biggest mistakes follow a firm wrong read.
    const crossed=a.m&&a.m.side&&a.m.course>=2&&a.m.side*dx*s.outside< -18;
    const adjust=crossed?d.adapt*clip(a.m.course/3):0;
    const bias=a.m?0:(a.quick?-1:1)*(guessed?2:9)*(1+a.strength);
    const crossUp=a.m&&!guessed?clip((v-(a.quick?160:a.target==="slow"?107:135))/38,-1,1):0;
    const guess=crossUp*Math.max(0,d.guessMs-Math.abs(surprise))*(a.ready?.53:1)*(1-focus);
    const error=a.timing*(1-focus)*(guessed?.99:1.26)+surprise+read.paceError+bias+guess+misread*(6+13*a.strength+adjust*23);
    const leadShift=a.swing==="bunt"?0:(plate.leadShift||0);
    const load=clip(pace*.249,116,174);
    // A prepared hitter can base the stride on their own swing time.
    const lead=load+((plate.baseLead??load)-load)*clip(focus+(a.elite&&guessed&&a.m?.64:0));
    const threshold=lead-error-steer+8*d.eye+leadShift;
    const reach=(a.fly?.63:a.method==="full"?.58:.51)*(.29+.71*d.eye);
    const aim=dx*reach+a.aim*(1-focus*.72)+expected*(2+misread*(25+17*a.strength+adjust*19)*(1-.52*focus))
      -s.outside*13*(1-d.tracking);
    const edge=Math.abs(dx)-plate.half;
    // 見送り判断だけを甘くし、球の追跡・始動タイミングは従来どおり。
    const regular=a.order==="normal" && a.swing!=="bunt";
    const eye=regular ? d.eye*.90 : d.eye;
    const limit=(two?(a.elite?2:5):-5-s.balls*1.5)+(1-eye)*14+(two?2:15)*clip((.45-eye)/.3);
    const confidence=clip(.5+(limit-edge)/(13+(1-eye)*33));
    const temptation=clip(1-(Math.abs(raw)-plate.half-9)/31);
    const center=Math.abs(dx)<24;
    let swingChance=clip((.01+(1-d.eye)*.12+confidence*((two?1:.85)+(guessed?.045:-.04)
      +(rightSide?.026:-.027)-a.patience)+(center?.22:0))*(1-(1-d.eye)*(two?.24:.16)),.006,.993);
    if(!two&&a.hunt&&!center)swingChance*=1-.33*clip((edge+17)/20);
    if(a.elite){
      if(!two)swingChance*=1-.65*clip((edge+3)/7);
      if(two)swingChance=Math.max(swingChance,.997*clip((5-edge)/4));
      else if(center&&(!s.balls||s.balls<3||s.first&&s.second&&s.third))swingChance=Math.max(.983,swingChance);
    }
    swingChance*=temptation;
    if(regular)
      swingChance=clip(swingChance*(1+.10*(1-d.eye)*clip((Math.abs(raw)-plate.half+5)/6)));
    if(a.order==="hitRun")swingChance=Math.max(swingChance,clip((37-edge)/26,0,.994));
    if(a.swing==="bunt")swingChance=a.order==="squeeze"?1:
      a.order==="safetySqueeze"?clip((-3-edge)/17,0,.98):clip(confidence*1.17,.01,.99);
    const compact=a.method==="normal"&&confidence<.64&&two;
    const drive=a.elite&&(center||guessed&&rightSide&&Math.abs(dx)<31)&&a.order==="normal"&&a.method!=="buster"&&!a.push&&!a.fly&&a.swing!=="bunt"&&s.b.power>=6;
    const method=drive?"full":compact?"half":a.method;
    a.nextRead=p.ms+d.readMs;
    a.read={...read,committed:remaining<=d.commitMs&&a.swing!=="bunt",raw,ms:p.ms,x:plate.x+dx,remaining,pace,aim,confidence,threshold,leadShift,swingChance,
      at:pace-Math.max(a.swing==="bunt"?115:-48,threshold),swing:drive?"strong":compact?"weak":a.swing,
      steer,order:a.order,method};
    return trigger(a,d,a.read,p.ms,reversal);
  }
  function trigger(a,d,read,ms,reversal){
    // Offset the original estimate once. Never rewind a swing or stack a
    // fresh delay on each frame. A late break can fool an already set hitter.
    const delay=movementTiming(a,d,read,reversal);
    if(delay||reversal){
      const offset=(reversal?.x||0)*.8;
      // readDelay は切り返し検証用。単発の変化は区別して記録する。
      read={...read,readDelay:reversal?delay:0,movementDelay:delay,at:read.at+delay,
        aim:read.aim+offset,x:read.x+offset};
    }
    const action=ms<read.at&&read.pace-ms>(delay>0?10:40)?"wait":a.roll<read.swingChance?read.swing:"take";
    return {...read,ms,remaining:read.pace-ms,action,method:action==="take"?"take":read.method};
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
    const eligible=s.outs<2&&s.balls<3&&Math.abs(s.lead)<4;
    if(third&&pressure&&eligible&&!s.strikes&&s.b.power<8&&s.b.meet>=3){
      const freq=clip((.12+(s.outs?.10:0)+.014*(o.thirdRun-6)+.018*(6-s.b.power))*d.tactics,.035,.30);
      offer("squeeze",freq*.48,"接戦で三塁走者が先にスタート。投球にバットを合わせる","home");
      offer("safetySqueeze",freq*.52,"接戦の三塁走者。転がった打球を確認してから本塁を判断","home");
    }
    if(eligible&&from&&run>=6){
      const protection=s.b.power>=8?.54:1;
      const adjust=(.14+d.tactics*1.05)*(pressure?1.22:lateDeficit?.32:1)*cooldown*protection;
      const high=d.tactics>=.8?1:d.tactics>=.7?.62:.24*d.tactics;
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
    const depth=clip((s.b.power-6)*8-(protect?14:0),-22,34)*d.tactics;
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
      const priority=third?0:home?(risk?.91:.38):pivot?.38:o.targetBase==="third"?.19:0;
      // A runner still off the original base can be retired on appeal.
      // Prefer a sure third out over an extra relay to the plate.
      const value=chance*(1+priority*d.tactics)+clip(margin,-1,1)*(third?.32:.12)
        +(!third&&pivot&&margin>.22?.28*d.tactics:0)+(o.appeal&&margin>0?.16:0);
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
    threshold=clip(threshold+.09*(1-d.tactics)-(home&&s.outs===2&&s.close?.04*d.tactics:0),.35,.96);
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
    const left=Math.max(0,s.length-s.inning);
    const extraInningRisk=s.inning>=s.length&&s.lead===0;
    const reserve=left>=options.length*2||(extraInningRisk&&options.length===1);
    const scoringThreat=s.second||s.third;
    const threat=s.late&&s.close&&(s.lead<=0||scoringThreat);
    const pressure=clip((record.hitsAllowed+record.walksAllowed*1.25+record.runsAllowed*1.4-3)/8);
    const tolerance=.31+(threat?.10+.13*d.tactics:0)+(s.length<=3?.065:0)+
      (pressure*.18+(s.b.power>=8?.04:0)+style.defense*.035)*d.tactics-(reserve?.13:0);
    const saveTopArms=Math.abs(s.lead)>=4&&left>0;
    const lengthWeight=s.inning<=Math.ceil(s.length/2)&&left>=2 ? .25 : .045;
    const candidates=options.map(p=>{
      const quality=p.stuff*.39+p.control*.41+(p.fastKmh-120)*.045;
      const platoon=s.b.bats===p.throws?.55*d.tactics:0;
      return {id:p.id,value:(saveTopArms?-quality:quality)+platoon+Math.min(left,3)*p.stamina*lengthWeight};
    }).sort((a,b)=>b.value-a.value||a.id.localeCompare(b.id));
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
          choices.push({...option,kind:"PH",score:hit+.16*field+.35*d.tactics+(s.inning===s.length&&s.close?.25*d.tactics:0)});
        if(runner&&s.close&&s.lead<=0&&s.lead>=-1&&runner.base!=="third"&&p.run<7&&sub.run>=8)
          choices.push({...option,kind:"PR",base:runner.base,score:(sub.run-p.run)*.68+.14*hit+.10*field});
      } else if(s.lead<0&&p.role!=="DH"&&!s.outs)
        choices.push({...option,kind:"DEF",score:field+.26*hit});
    }
    return choices.sort((a,b)=>b.score-a.score);
  }
  return {matchup,runningCall,levels,types,style,scout,pitch,approach,readBunt,observe,trackReversal,reversalMemory,steal,jump,shift,chooseThrow,stretch,bullpen,bench};
})();
