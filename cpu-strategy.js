"use strict";

// Pure decisions. Only the caller's small observations, never engine objects.
// All times are ms except field and run errors (seconds). Distances are canvas units.
const BaseballStrategy = (() => {
  const levels = [
    // name, reaction, jitter, observation, timing, aim, discipline, mix, adapt, field, run, tactics
    ["かんたん",232,66,14,76,14,.49,.32,.12,.155,.19,.40],
    ["ふつう",194,52,10,56,10,.64,.55,.40,.108,.137,.61],
    ["つよい",172,46,8,47,8,.73,.69,.61,.083,.1,.74],
    ["かなりつよい",154,40,6,40,6,.81,.82,.78,.063,.076,.85],
    ["最強",140,35,4.5,34,4.5,.88,.92,.94,.049,.058,.93]
  ].map(([name,reaction,jitter,error,timing,aim,eye,mix,adapt,field,run,tactics])=>
    Object.freeze({name,reaction,jitter,error,timing,aim,eye,mix,adapt,field,run,tactics}));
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
    let count=0,total=0,repeat=0;
    const last=log.at(-1);
    for(let i=log.length-1;i>=0;i--){
      const p=log[i],prev=log[i-1],age=log.length-1-i;
      if(age===repeat&&p.type===last.type)repeat++;
      const w=.91**age*(attack?(p.pitcher===s.pitcher?1:.20):(p.batter===s.batter?1.65:1));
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
      if(p.swing){
        note("miss_"+p.type,p.miss,w);
        if(p.type==="fast"||p.type==="special"){
          note("late",p.timing>32,w);note("solidFast",p.solid||["homer","double","triple"].includes(p.result),w);
        }
        if(p.type==="slow")note("early",p.timing< -32,w);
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
    return {n:log.length,stats,delta,strength,last:last?.type,side:last?.side,repeat,
      late:bias("late",.25),early:bias("early",.28),solid:bias("solidFast",.32),
      fast:bias("fast",.44),outside:bias("outside",.43),chase:bias("chase",.31),
      first:bias("first",.55),firstStrike:bias("firstStrike",.60),
      away:bias("awaySwing",.56),inside:bias("insideSwing",.56),
      bunt:bias("bunt",.05),protect:bias("protect",.68),pull:bias("right",.5),
      miss:Object.fromEntries(types.map(t=>[t,bias("miss_"+t,.19)]))};
  }
  function pitch(s,d,h,style,rng){
    const p=s.p,b=s.b,behind=s.balls>s.strikes,two=s.strikes===2,first=!s.strikes&&!s.balls;
    const danger=b.power>=8,force=s.first&&s.outs<2, fatigue=1-s.stamina;
    const mix=d.mix,adjust=d.adapt;
    const confidence=s.balls===3?1:behind?.72:two?.12:.46;
    const chase=clip(.224+mix*.235+(two?.19:0)-.071*s.balls+adjust*(h.chase*.8+h.protect*.37)
      +(danger&&!s.first?.055:0)-(s.third&&s.close?.04:0)
      -(behind||s.balls===3?Math.max(0,mix-.63)*.39:0),.025,.7);
    const tempt=rng()<chase;
    const change=h.last==="fast"||h.last==="special";
    const weight={
      fast:(.36+(p.fastKmh-148)*.005+(p.stuff-5)*.015)*(change?1-mix*.26:1+mix*.28),
      normal:.24+confidence*.21+(p.control-6)*.012+fatigue*.16,
      slow:.14+mix*.07+(p.slowChange-5)*.016+(change?.13:0)+(force?.07:0),
      special:s.stamina<.24?0:(two?.16:.04)*(s.balls===3?.3:1)*(1+style.defense*.13)
    };
    const factors={fast:h.late*1.26-h.solid,normal:0,slow:h.early+h.solid*.68,special:h.late};
    for(const t of types){
      if(!weight[t])continue;
      weight[t]=Math.max(.04,weight[t])*clip(1+adjust*(factors[t]+h.miss[t]*.69),.46,1.84);
      if(h.last===t)weight[t]*=clip(1-h.repeat*(.13+mix*.14),.18,.9);
    }
    const type=pick(weight,rng);
    const soft=type==="slow",zip=type==="fast"||type==="special";
    const direct=clip(.51-mix*.49+.16*(confidence-.45)-.11*Number(danger)
      -(first?h.first*adjust*.39:0)-(s.close&&s.late?.04:0)+fatigue*.1,.04,.74);
    const outside=clip(.55+adjust*(h.away-h.inside)*.4+(h.side<0?.12:0),.22,.84);
    let side=tempt?1:rng()<direct?0:rng()<outside?1:-1;
    const purposeful=tempt||rng()<(.14+mix*.64)*(1-confidence*.45);
    const goal=tempt?"外へ誘う":behind?"ストライク確保":two&&zip?"空振りを狙う":
      force&&soft?"併殺を狙う":change&&soft?"緩急":danger?"長打警戒":side<0?"内角を見せる":"先行";
    const bend=[],speed=[];
    if(purposeful){
      const dir=tempt?s.outside:side?-side*s.outside:(p.rightBreak>p.leftBreak?1:-1);
      const skill=dir===1?p.rightBreak:p.leftBreak;
      const start=clip((tempt?.32:.49)+sign(rng)*(.13-.07*mix),.21,.68);
      const length=(soft?.071:.155)*(tempt?1.48:1)*(1+(skill-6)*.025);
      bend.push({direction:dir,start,end:Math.min(.94,start+length)});
    }
    if(rng()<mix*.64+(soft?.16:0)){
      const dir=soft||zip&&change&&rng()<.5?-1:1;
      const start=.27+rng()*.34;
      speed.push({direction:dir,start,end:start+(soft?.04:.085)+mix*.05});
    }
    return {type,direction:side*s.outside,side,goal,bend,speed,weight,confidence,chase,direct,
      step:Math.round(sign(rng)*2-side*s.outside),adjust:factors};
  }

  function approach(s,d,h,style,rng){
    const b=s.b,two=s.strikes===2,first=!s.balls&&!s.strikes;
    const speedy=b.run>=8,power=b.power>=8,small=s.late&&s.close&&s.lead>=-1;
    const sacrifice=small&&!s.outs&&!s.third&&(s.first||s.second)&&!two&&!power&&b.meet>=4;
    const bunt=sacrifice&&rng()<clip(.15+(s.next.power>=8?.15:0)+style.speed*.1-style.power*.10
      +Number(speedy)*.10,.03,.58)*d.tactics;
    const fly=small&&s.third&&s.outs<2;
    const push=small&&!fly&&s.second&&s.outs<2;
    const patience=(s.balls===3?.21:s.balls>s.strikes?.10:0)+(s.late&&s.lead<=-2?.08:0)
      +(first?-.2*h.firstStrike*d.adapt:0)+.035*style.contact;
    const weights={fast:.36+(s.p.fastKmh-150)*.003,normal:.32,slow:.24,special:two?.16:.06};
    for(const k of types)weights[k]=Math.max(.04,weights[k]+d.adapt*h.delta[k]*1.8);
    const target=pick(weights,rng);
    const quick=target==="fast"||target==="special";
    const side=rng()<clip(.52+h.outside*d.adapt,.14,.9)?1:-1;
    const strength=clip(h.strength*d.adapt*(Math.max(...Object.values(h.delta))+.30));
    const styleRoll=rng();
    const swing=bunt?"bunt":two?"weak":fly?"strong":push?"grounder":
      speedy&&!power&&styleRoll<.11?"grounder":styleRoll<(.63+.057*(b.power-b.meet)
        +style.power*.09-.15*s.strikes+.12*Number(s.balls>s.strikes))?"strong":"weak";
    const skill=clip((b.meet-5)/6,-.6,1);
    return {target,quick,side,swing,patience,strength,weights,fly,push,
      reaction:d.reaction+sign(rng)*d.jitter-skill*12,
      noise:sign(rng)*d.error*(1-skill*.3), aim:sign(rng)*d.aim,
      timing:sign(rng)*d.timing*(1-skill*.32), roll:rng(),buntSide:sign(rng)<0?-1:1};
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
    const threshold=contactWindow-error;
    const aim=dx*.48+a.aim+expected*(2+6*a.strength);
    const limit=plate.half+(s.strikes===2?7:-3)+(1-d.eye)*6;
    const confidence=clip(.5+(limit-Math.abs(dx))/(22+(1-d.eye)*21));
    const hunt=(guessed?.045:-.043)*(a.strength+.5)+(rightSide?.022:-.024);
    const waitEdge=clip((Math.abs(dx)-24)/22)*Math.max(0,d.eye-.60);
    const swingChance=clip(.02+(1-d.eye)*.066+confidence*(.88+hunt-a.patience-(s.strikes===2?0:waitEdge*.4)+
      (s.strikes===2?.12:0))+(Math.abs(dx)<27?.20:0),.014,.989);
    const commit=remaining<=Math.max(48,threshold);
    return {ms:p.ms,x:projected,remaining,pace,aim,confidence,threshold,swingChance,guessed,
      action:commit?(a.roll<swingChance?a.swing:"take"):"wait"};
  }

  function steal(s,d,style,run,arm,base,prior,chance) {
    const margin=(run-7)*.21-(arm-5)*.14+(148-s.p.fastKmh)*.006;
    const pressure=s.late&&s.lead< -1?.38:s.close?1.18:1;
    const risk=clip(.92+margin*d.tactics+style.speed*.28,.24,1.62);
    return {base,margin,pressure,risk,chance:clip(chance*pressure*risk*(prior?.46:1),0,.58)};
  }
  function jump(d,rng){
    // The same wind-up as a human runner. More consistent reads of its start.
    return .085+rng()*(.28-.26*d.tactics);
  }
  function shift(s,d,h) {
    const protect=s.late&&s.close&&s.third&&s.outs<2;
    const bunt=!s.outs&&s.first&&s.b.power<=5;
    const depth=clip((s.b.power-6)*8,-15,34)*d.tactics;
    const lateral=clip(h.pull*76*d.adapt,-26,26);
    return {lateral,depth,forward:protect?42*d.tactics:bunt?18*d.tactics:0};
  }
  function chooseThrow(options,s,d,rng){
    const risk=s.late&&s.close,third=s.outs===2;
    const candidates=options.filter(o=>Number.isFinite(o.margin)).map(o=>{
      const margin=o.margin+sign(rng)*d.field;
      const chance=clip(.5+margin*2.7,.01,.99);
      const home=o.targetBase==="home",pivot=o.targetBase==="second"&&s.first;
      const priority=third?0:home?(risk?.85:.38):pivot?.32:o.targetBase==="third"?.19:0;
      const value=chance*(1+priority*d.tactics)+clip(margin,-1,1)*(third?.32:.12)
        +(!third&&pivot&&margin>.22?.22:0);
      return {...o,margin,chance,value};
    }).sort((a,b)=>b.value-a.value);
    return {base:candidates[0]?.targetBase,candidates};
  }
  function stretch(s,d,style,base,runner,receive,margin,rng){
    const urgency=s.late&&s.lead< -1?-.17:s.outs===2&&base==="home"?.13:
      s.outs<2&&base==="third"?-.063:0;
    const required=margin-urgency-style.speed*.06+sign(rng)*d.run;
    return {base,runner,receive,required,advance:receive-runner>=required};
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
  return {levels,types,style,scout,pitch,approach,observe,steal,jump,shift,chooseThrow,stretch,bullpen,bench};
})();
