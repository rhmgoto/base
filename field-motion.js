"use strict";

// Coordinates are in the 512 px source cell, relative to [256,488]. Animation
// clocks are seconds. No simulation objects, wall clock or random source here.
const FieldMotion = (() => {
  const root = new URL("assets/field-motion/", document.currentScript.src);
  const kits = {};
  const wardrobe = typeof uniforms !== "undefined" && uniforms;
  const ready = wardrobe ? null : Promise.all(["away", "home"].map(async team => {
    const image = new Image();
    image.src = new URL(team + ".png", root);
    await image.decode();
    kits[team] = prepare(image);
  }));
  const directions = ["S", "SW", "W", "NW", "N", "NE", "E", "SE"];
  const sizes = { field: 119, infield: 151, inset: 81 };
  const tau = 2 * Math.PI;
  const unit = x => Math.min(1, Math.max(0, x));
  const mix = (a,b,t) => a + (b-a)*t;
  const pt = (x,y) => ({ x,y });
  const between = (a,b,t) => pt(mix(a.x,b.x,t),mix(a.y,b.y,t));
  const vector = d => pt(-Math.sin(d*tau/8), Math.cos(d*tau/8));
  const smooth = (a,b,t) => {
    const s=unit((t-a)/(b-a));
    return s*s*(3-2*s);
  };
  const pulse = (a,b,c,t) => smooth(a,b,t)*(1-smooth(b,c,t));
  function direction(dx,dy,previous) {
    const length=Math.hypot(dx,dy);
    if (length<.35) return previous ?? 0;
    if (previous!=null) {
      const v=vector(previous);
      if ((dx*v.x+dy*v.y)/length > Math.cos(Math.PI/6)) return previous;
    }
    return (Math.round(Math.atan2(-dx,dy)*8/tau)+8)%8;
  }

  // Stable role keys survive the simulation replacing fielder objects.
  // One stride is measured on the ground, independent of zoom or refresh rate.
  function tracker() {
    const players = new Map();
    function sample(key,t,p,face,runner=false) {
      let s=players.get(key);
      if (!s || t<s.time || Math.hypot(s.x-p.x,s.y-p.y)>220) {
        let seed=0;
        for(const ch of key) seed=(seed*31+ch.charCodeAt(0))%997;
        s={...pt(p.x,p.y),time:t,dir:direction(face.x,face.y),seed:seed*.011,
          stride:0,distance:0,travel:false,turnAt:-Infinity,stopAt:-Infinity,goAt:-Infinity,moveAt:-Infinity};
        players.set(key,s);
      }
      const dx=p.x-s.x,dy=p.y-s.y,len=Math.hypot(dx,dy),dt=t-s.time;
      if(dt>0) {
        if(len>.22 && len/dt>12) {
          const d=direction(dx,dy,s.dir);
          if(!s.travel){s.goAt=t;s.runOrigin=s.distance;}
          if(s.travel && d!==s.dir) {
            if(Math.cos((s.dir-d)*tau/8)<.1)s.runOrigin=s.distance;
            s.turnAt=t;
            s.turnSide=Math.sign(dx*vector(s.dir).y-dy*vector(s.dir).x)||Math.sign(dx)||1;
          }
          s.travel=true;s.moveAt=t;s.dir=d;
          s.distance+=len;
          const stride=(runner?126:114)*(.70+.30*smooth(60,230,len/dt));
          s.strideLength=s.chaseStride||stride;
          s.stride=(s.stride+len/s.strideLength)%1;
          s.speed=len/dt;
          s.x=p.x;s.y=p.y;
        } else if(t-s.moveAt>.048) {
          if(s.travel) s.stopAt=t;
          s.travel=false;
          if(t-s.stopAt>.25) s.dir=direction(face.x,face.y,s.dir);
        }
        s.time=t;
      }
      const run=runner?"runnerRun":"run";
      const action=s.travel ? (t-s.turnAt<.19 ? (runner?"runnerTurn":"turn") : run)
        : t-s.stopAt<.2 ? "brake" : runner?"runnerReady":"ready";
      return {runner,action,wasSprinting:s.action==="sprint",travelled:s.distance-(s.runOrigin||0),runTime:t-s.goAt,dir:s.dir,time:t,seed:s.seed,stride:s.stride,moving:s.travel,
        strideLength:s.strideLength, acceleration:1-smooth(0,.24,t-s.goAt),speed:s.speed??0,distance:s.distance,
        turn:(s.turnSide||1)*(1-smooth(0,.19,t-s.turnAt)),brake:1-smooth(0,.2,t-s.stopAt)};
    }
    function commit(key,m) {
      const s=players.get(key);
      s.chaseStride=m.chaseStride;
      if(s.action!==m.action) { s.action=m.action;s.since=m.time; }
      m.since=s.since;
      m.elapsed=m.time-s.since;
      return m;
    }
    return { sample,commit,reset:()=>players.clear() };
  }

  const catches = ["groundCatch","scoopCatch","flyCatch","overheadCatch","stretchCatch",
    "runningCatch","backCatch","linerCatch","reachCatch","jumpCatch","diveCatch"];
  const throws = ["throw","longThrow","toss"];
  const motions = {
    ready:"守備待機",alert:"打球警戒",run:"走行",sprint:"全力で追う",brake:"急停止",turn:"方向転換",
    groundCatch:"ゴロ捕球",flyCatch:"フライ捕球",linerCatch:"ライナー捕球",
    scoopCatch:"すくい上げ",overheadCatch:"頭上捕球",stretchCatch:"伸び上がり",
    runningCatch:"ランニング捕球",backCatch:"背走捕球",
    reachCatch:"横への捕球",jumpCatch:"ジャンプ捕球",diveCatch:"横っ飛び・起き上がり",
    holdBall:"持ち替え・保持",throw:"内野送球",longThrow:"遠投",toss:"下手トス",
    receive:"伸びて送球を受ける",tag:"タッチ",carry:"持球で追う",
    fumble:"ファンブル",drop:"落球",misplay:"後逸",missDive:"飛びつき失敗",
    runnerReady:"塁上待機",runnerLead:"リード",runnerStart:"スタート",
    runnerRun:"全力疾走",runnerTurn:"ベース通過・方向転換",runnerReturn:"帰塁",
    runnerSlide:"滑り込み・立ち上がり",runnerDive:"ヘッドスライディング",runnerPass:"一塁駆け抜け"
  };
  // Shared time envelopes. Impact, release and base touch are at age zero.
  function cue(m,action,age=0,span=1) {
    m.action=action;
    m.age=age;
    if(catches.includes(action)) {
      const recovery=action==="diveCatch"?.54:action==="linerCatch"?.24:.38;
      // Scale the landing and the gather as well as the arm. Even a quick
      // exchange has to finish with both shoes down before the throw begins.
      m.age=age<0?age:age/Math.max(.001,span);
      m.level=smooth(-.21,0,m.age)*(1-smooth(action==="diveCatch"?.16:.045,recovery,m.age));
    } else if(throws.includes(action)) {
      m.phase=age<0 ? -unit(-age/Math.max(.001,span)) : unit(age/(action==="longThrow"?.46:.31));
    } else if(action==="receive") {
      m.level=smooth(-.32,0,age)*(1-smooth(.045,.34,age));
    } else if(action==="tag") {
      m.level=smooth(-span,0,age)*(1-smooth(.1,.38,age));
    } else if(action==="runnerSlide"||action==="runnerDive") {
      m.level=smooth(-span,-span*.22,age)*(1-smooth(.055,.34,age));
    }
    return m;
  }

  function showHip(s,i) {
    const v=vector(s.dir),sign=i?1:-1;
    return pt(s.hip.x+sign*v.y*32,s.hip.y+30-sign*v.x*5);
  }

  // 演出の走り。進行方向と上下の平面で膝を前に曲げてから、画面に投影する。
  // 接地中の足運びは塁間の歩数に同期。蹴り上げた靴は腰の下を通す。
  function showStride(s,i,phase,sweep,f,depth,chase=0) {
    const sign=i?1:-1;
    const swing=unit((phase-.375)/.625);
    const lift=Math.sin(Math.PI*swing);
    const step=phase<.375?sweep*(.5-phase/.375):sweep*(smooth(.08,.94,swing)-.5)-21*lift;
    const y=-36-lift*(48+15*Math.cos(Math.PI*swing)+chase*(17+12*Math.cos(Math.PI*swing)));
    const forward=step-12;
    const down=y-s.hip.y-30;
    const length=Math.hypot(forward,down);
    // 大股で脚が伸び切る瞬間にもわずかな屈曲を残し、腰の横揺れを両端で分ける。
    const bend=Math.sqrt(Math.max(6**2,78**2-length**2/4))/length;
    const hip=showHip(s,i);
    const foot=pt(sign*depth*37+f*step,y+depth*step*.16-sign*f*5);
    s.feet[i]=foot;
    s.knees[i]=pt((hip.x+foot.x)/2+f*down*bend,
      (hip.y+foot.y)/2-forward*bend+depth*down*bend*.16-chase*lift*15);
    s.angles[i]=f*lift*(.44+.65*Math.cos(Math.PI*swing));
  }

  // Joint coordinates are projected in the player's own forward/right axes.
  // A is the bare right arm, B is always the left arm, even in back views.
  function skeleton(m) {
    const v=vector(m.dir), f=v.x, depth=v.y;
    const breath=Math.sin(m.time*2.65+m.seed);
    const runner=m.runner, k=m.action, a=m.level??0, age=m.age??0;
    const side=m.side||Math.sign(f)||1;
    const turning=m.turn||0;
    const lead=runner && k==="runnerLead";
    const hold=k==="holdBall" || k==="carry";
    const baseY=(lead?-131:runner?-158:-146)+breath*3;
    const s={dir:m.dir,bodyDir:m.dir,runner,hip:pt(0,baseY),tilt:0,headTilt:0,headShift:0,
      glance:0,shadow:1,air:0,dust:0,feet:[],knees:[],hands:[],elbows:[],angles:[],
      gloveAngle:0,frontGlove:hold,frontHand:hold,grip:0,phase:m.phase,open:!runner,trail:0};
    const stand=lead?122:runner?75:109;
    const spread=Math.abs(depth)<.1?f*51:depth*stand;
    for(let i=0;i<2;i++) {
      const sign=i===0?-1:1;
      s.feet.push(pt(sign*spread,-35-sign*f*8));
      s.knees.push(pt(sign*spread*.9+f*43,baseY+46-sign*f*9));
      s.angles.push(sign*depth*.045);
      s.hands.push(pt(sign*depth*122+f*(i?69:53),baseY+31+sign*breath*4));
    }
    if(runner) {
      s.tilt=f*(lead?.29:.13);s.headShift=f*10;
      s.hands[1].y-=30;s.hands[0].y-=36;
    }
    if(hold) {
      s.hands[1]=pt(depth*42+f*98,baseY-45);
      s.hands[0]=pt(-depth*21+f*86,baseY-50);
      s.grip=k==="carry"?0:.5;
    }
    // Contact -> weight bearing -> toe off -> heel lift -> knee drive.
    // The planted shoe travels backward at ground speed through stance.
    if(k==="alert") {
      const ready=.6+.4*Math.cos(m.seed+m.time*3.8);
      s.hip.y+=16*ready;
      s.tilt=f*(.18+.12*ready);
      s.headTilt=-s.tilt*.58;
      s.hands[1]=pt(depth*54+f*133,baseY+21-42*ready);
      s.hands[0]=pt(-depth*100+f*108,baseY-14);
      for(let i=0;i<2;i++)s.knees[i].x+=(i?1:-1)*depth*24+f*16;
    }
    if(m.moving || k==="brake" || k==="sprint") {
      const effort=k==="sprint"?1:smooth(45,280,m.speed||0);
      const stop=k==="brake";
      const weight=stop?m.brake:1;
      const start=m.acceleration||0;
      const phase=m.stride%1;
      // In the sprint frames the ankle sits above the heel, behind the cleat's centre.
      const sprinting=k==="sprint";
      const chase=sprinting&&!runner&&!m.show ? smooth(0,.12,m.elapsed??.12) : 0;
      if(sprinting){
        s.showLegs=true;s.cleatOffset=f*24;
        s.hip.y=-162;
      }
      const bob=Math.sin(phase*tau*2);
      const len=(m.strideLength||(runner?126:114))/(m.worldHeight||sizes.field)*464;
      const sweep=len*.375;
      s.hip.y+=weight*(bob*(5+8*effort)-8+start*15+Math.abs(turning)*17+(stop?29:0));
      s.hip.x+=weight*(f*(12+start*12)+turning*32+depth*Math.sin(phase*tau)*10);
      s.tilt=weight*(f*(.23+.09*effort+.19*start)+turning*.29);
      s.headTilt=-s.tilt*.45;
      s.headShift=f*(13+start*12)*weight;
      if(chase){
        // 背走では奥行き方向の振りを上下動に投影し、横走りでは腰と頭を前に倒す。
        s.hip.y+=chase*(11*Math.abs(depth)+3*bob);
        s.tilt+=chase*f*.115;
        s.headShift+=chase*f*13;
        s.headTilt+=chase*(.025*bob-.058*f);
      }
      s.open=false;
      for(let i=0;i<2;i++) {
        const sign=i===0?-1:1;
        const t=(phase+i*.5)%1;
        if(sprinting) {
          showStride(s,i,t,sweep,f,depth,chase);
        } else {
          const flight=unit((t-.375)/.625);
          const heel=Math.sin(Math.PI*flight);
          const knee=pulse(.44,.74,1,t);
          const advance=t<.375 ? sweep*(.5-t/.375) : sweep*(smooth(0,.91,flight)-.5)-24*heel;
          const x=sign*depth*59+advance*f;
          const y=-36-(74+13*effort)*heel+depth*advance*.19;
          s.feet[i]=between(s.feet[i],pt(x,y),weight);
          s.knees[i]=between(s.knees[i],pt(sign*depth*49+f*(41+advance*.46+65*knee),s.hip.y+58-knee*81+depth*advance*.13),weight);
          s.angles[i]=weight*f*(.97*heel*(1-flight)-.22*Math.cos(t*tau));
        }
        const arm=-Math.cos(t*tau+.32)*(.52+effort*.47+start*.12);
        if(k!=="carry" || i===0) {
          // Keep the far fist above the belt on the backswing.
          const swing=sprinting?8+arm*(32+chase*(30+depth*19)):arm*((runner?72:56)+depth*18);
          s.hands[i]=between(s.hands[i],pt(sign*depth*(117-22*chase*arm)+f*(39+arm*(133+chase*17)),s.hip.y-23-swing),weight);
          s.elbows[i]=pt(sign*depth*97+f*(3+arm*75),s.hip.y-23-arm*(23+chase*17));
        }
        if(i===1) s.gloveAngle=arm*.34;
      }
      s.dust=stop?weight:Math.max(start*.64,Math.abs(turning)*.75,effort*pulse(.28,.38,.52,phase% .5)*.34);
      if(Math.abs(turning)>.1) {
        const brace=turning>0?0:1;
        s.feet[brace].x-=turning*33;
        s.knees[brace].x-=turning*18;
        s.headShift+=turning*14;
      }
    }
    if(m.gloveRead){
      // 足の周期は保ち、届きそうな球だけ腰とグラブを寄せ、通過後は元の動作に戻す。
      const {weight:w,side:reach,low}=m.gloveRead;
      s.tilt+=reach*w*.32;
      s.hip.y+=w*(low?41:15);
      s.headShift+=reach*w*30;
      s.headTilt-=reach*w*.12;
      s.hands[1]=between(s.hands[1],pt(reach*235,low?-40:-205),w);
      s.hands[0]=between(s.hands[0],pt(-reach*132,-168),w);
      s.elbows=[];s.open=true;s.frontGlove=true;s.gloveAngle=reach*w*.65;
    }
    if(m.plantBase) {
      const i=s.feet[0].y>s.feet[1].y?0:1;
      const to=m.plantBase;
      const w=1-smooth(0,72,Math.hypot(to.x,to.y));
      s.feet[i]=between(s.feet[i],pt(to.x,to.y-34),w);
      s.angles[i]*=1-w;
      s.tilt+=.12*f*w; s.dust=Math.max(s.dust,.62*w);
    }
    if(k==="brake") {
      s.tilt=-f*.22*m.brake;
      s.feet[1].x+=f*40*m.brake;
    }
    if(catches.includes(k) || k==="missDive") catchPose(s,m,v,side);
    if(throws.includes(k)) throwPose(s,m,v);
    if(k==="tag"||k==="receive") {
      const tag=k==="tag";
      s.hip.y+=(tag?48:19)*a;s.hip.x=f*49*a;
      s.tilt=f*(tag?.47:.32)*a;
      s.headTilt=-s.tilt*.42;
      s.feet[0]=between(s.feet[0],m.plant||pt(-f*61,-34),a);
      s.feet[1]=between(s.feet[1],pt(f*150+depth*69,-34+depth*15),a);
      s.knees[1]=pt(f*137+depth*57,s.hip.y+28);
      s.knees[0]=pt(-depth*63+f*23,s.hip.y+49);
      if(m.plant) {
        s.knees[0].x=mix(s.knees[0].x,(s.hip.x+m.plant.x)*.53,a);
        s.feet[1].x=mix(s.feet[1].x,-m.plant.x*.12,a);
        s.knees[1].x=mix(s.knees[1].x,105*f,a);
      }
      s.hands[1]=between(pt(f*85+depth*44,baseY-42),m.target||pt(f*236+depth*48,tag?-46:-195+depth*66),a);
      s.hands[0]=between(pt(f*81-depth*30,baseY-52),pt(-f*113-depth*119,-139),a);
      s.gloveAngle=f*(tag?.81:.33)*a;
      s.frontGlove=true;
    }
    if(["fumble","drop","misplay"].includes(k)) {
      const shock=pulse(-.01,.09,.39,age),search=pulse(.09,.36,.75,age);
      const wobble=Math.sin(age*26)*shock;
      s.tilt+=side*(-.37*shock+.31*search)+wobble*.12;
      s.headTilt=wobble*.24+side*search*.18;
      s.hip.y+=37*search-15*shock;
      s.hands[1]=between(s.hands[1],pt(151*depth+f*119,-232+143*search),unit(shock+search));
      s.hands[0].y-=137*shock;
      if(m.target) {
        s.hands[1]=between(s.hands[1],m.target,1-smooth(0,.13,age));
        s.frontGlove=true;
      }
      s.sweat=unit(shock+search);
    }
    if(k==="runnerDive") {
      // Anchor the lead hand to the running route. The trailing legs and
      // chest settle on different beats and recover behind the bag.
      const stretch=pulse(-.27,-.065,.13,age);
      s.hip=between(s.hip,pt(-f*209,-53-depth*60-stretch*16),a);
      s.tilt=mix(s.tilt,f*1.13,a);
      s.headTilt=-s.tilt*.44;
      s.headShift-=f*16*a;
      s.shadow=1+.51*a;s.shadowX=-f*176*a;
      for(let i=0;i<2;i++){
        const sign=i?1:-1;
        s.feet[i]=between(s.feet[i],pt(-f*(344-i*38)+depth*68*sign,-30-depth*89-stretch*(48+i*29)),a);
        s.knees[i]=between(s.knees[i],pt(-f*264+depth*56*sign,-45-depth*71-stretch*19),a);
        s.hands[i]=between(s.hands[i],pt(i?-f*36+depth*70:0,-14-i*12),a);
        s.angles[i]=mix(s.angles[i],f*.95,a);
      }
      s.frontHand=true;s.frontGlove=true;s.elbows=[];s.dust=a;
    }
    if(k==="runnerSlide") {
      // The front cleat reaches the base at the runner's unmodified point.
      s.hip=between(s.hip,pt(-f*154,-48-depth*29),a);
      s.tilt=mix(s.tilt,-f*.82,a);s.headTilt=-s.tilt*.56;
      s.feet[0]=between(s.feet[0],pt(0,-30),a);
      s.feet[1]=between(s.feet[1],pt(-f*128+depth*87,-29-depth*30),a);
      s.knees[0]=between(s.knees[0],pt(-f*82-depth*14,-54-depth*20),a);
      s.knees[1]=between(s.knees[1],pt(-f*65+depth*61,-123),a);
      s.hands[0]=between(s.hands[0],pt(-f*287-depth*125,-39),a);
      s.hands[1]=between(s.hands[1],pt(-f*45+depth*148,-174),a);
      s.angles[0]=mix(s.angles[0],-f*.84,a);s.dust=a;
      s.shadow=1+a*.53;s.shadowX=-f*133*a;
      s.elbows=[];
    }
    if(m.face!=null && (m.moving || k==="alert"))s.face=m.face;
    if(k==="celebrate"||k==="bow"||k==="highFive") {
      const down=k==="bow", t=m.time, beat=t*7+m.seed;
      const power=m.cheer??1, hop=Math.max(0,Math.sin(beat*.79))**2*power;
      const lift=down?0:Math.max(0,Math.sin(beat*.94));
      const rise=down?0:hop*38;
      s.showLegs=true;s.cleatOffset=f*20;
      s.hip.y=(down?-139:-164)+breath*3-rise;
      s.air=rise;s.shadow=1-rise*.007;
      s.headTilt=down?.19*side:.077*Math.cos(beat);
      s.tilt=down?.29*side:.066*Math.sin(beat);s.open=k==="highFive";
      for(let j=0;j<2;j++) {
        const sign=j?1:-1, up=j?(k==="highFive"||m.seed%3!==1):m.seed%3!==2;
        // 手前の足を少し後ろに引き、膝は股関節と爪先の間に置く。
        const spread=down?75:k==="highFive"?73:80;
        const liftFoot=rise*(j?1.25:1);
        s.feet[j]=pt(sign*spread,-36-sign*f*8-liftFoot);
        s.knees[j]=pt(sign*(spread*.73)+f*17,s.hip.y+64-sign*f*7-(liftFoot-rise)*.6);
        s.angles[j]=0;
        if(down){s.hands[j]=pt(sign*105+side*31,-74+8*breath);continue}
        const high=up?power*(.77+.23*lift):.2;
        const reach=k==="highFive"?56:0;
        s.hands[j]=pt(sign*(136+(75+reach)*high),s.hip.y+32-(313+22*Math.sin(beat+j))*high);
        s.elbows[j]=pt(sign*(120+53*high),s.hip.y-30-116*high);
        if(j)s.frontGlove=true;else s.frontHand=true;
      }
      s.gloveAngle=.42*Math.sin(beat);
    }
    return s;
  }

  function catchPose(s,m,v,side) {
    const k=m.action,age=m.age;
    const miss=k==="missDive",dive=miss||k==="diveCatch",jump=k==="jumpCatch";
    const scoop=k==="scoopCatch",ground=k==="groundCatch"||scoop,liner=k==="linerCatch";
    const stretch=k==="stretchCatch",running=k==="runningCatch"||k==="backCatch";
    const high=jump||stretch||k==="overheadCatch"||running;
    const reach=k==="reachCatch"||scoop;
    const a=miss?smooth(-.2,0,age)*(1-smooth(.14,.64,age)):m.level;
    const f=v.x,z=v.y;
    const aim=m.target || (dive ? pt(side*248,-126)
      : scoop?pt(side*234,-47):ground?pt(f*138+z*19,-40)
      : jump?pt(side*114,-536):stretch?pt(side*123,-465)
      : high?pt(side*155,-408)
      : liner?pt(f*143+z*76,-202)
      : k==="reachCatch"?pt(side*220,-178):pt(side*147,-395));
    // 奥へ転がるゴロは頭越しの捕球に見えないよう、体の向こう側にグラブを出す。
    const behind=ground?smooth(150,305,-aim.y):0;
    const shock=pulse(0,.061,.18,age)*(liner?1:.28);
    const tuck=1-smooth(-.045,.21,age);
    const spring=jump ? pulse(-.22,-.115,-.033,age)+pulse(.1,.22,.34,age):0;
    s.frontGlove=behind<.5 || age>.14;
    s.headShift-=side*68*behind*a;
    s.open=ground && age<.085;
    s.hip.y=mix(s.hip.y,ground?-101:liner?-139:stretch?-189:-163,running?.42*a:a)+spring*31+shock*12;
    s.tilt=mix(s.tilt,(ground?.33:running?.26:.11)*f+side*(reach?.39:.055),a)-side*shock*.15;
    s.headTilt=-s.tilt*.38-(high||k==="flyCatch"?f*.28*a:0);
    const plant=running?smooth(.015,.23,age):m.moving?smooth(-.085,0,age):a;
    // 走りの腰振りも足の接地と同時に収め、捕球フレームの跳ねを防ぐ。
    if(m.moving)s.hip.x*=1-plant;
    s.hip.x+=side*((reach?62:ground?24:running?13:28)*a-shock*16);
    s.air=jump?(m.jumpHeight??85)*pulse(-.116,0,.21,age):0;
    s.hip.y-=s.air;
    for(let i=0;i<2;i++) {
      const sign=i?1:-1;
      const step=sign*(Math.abs(z)<.1?f*65:z*(ground?137:103));
      s.feet[i]=between(s.feet[i],pt(step+(reach&&step*side>0?side*57:0),-35),plant);
      s.knees[i]=between(s.knees[i],pt(sign*z*98+f*(53+sign*31)+side*(reach?40:0),s.hip.y+41),plant);
      s.feet[i].y-=s.air*(1+i*.34);
      s.angles[i]*=1-plant;
      if(stretch)s.angles[i]+=f*.18*a;
    }
    if(dive) {
      // Hips, trailing legs and brace arm have separate arcs. The head stays
      // upright relative to the horizon as the shoulders rotate over the hip.
      const land=smooth(.01,.17,age),slip=pulse(.025,.22,.52,age);
      const roll=miss?pulse(.08,.29,.59,age):0;
      s.air=56*pulse(-.16,-.018,.145,age);
      s.hip=between(s.hip,pt(-side*33+side*44*slip,-90+land*38-s.air),a);
      s.tilt=mix(s.tilt,side*(1.24+.22*land+.64*roll),a);
      s.headTilt=-s.tilt*.58;
      s.headShift=side*24*a;
      s.shadow=1+a*.91;
      s.shadowX=-side*19*a;
      s.dust=slip;
      for(let i=0;i<2;i++) {
        s.feet[i]=between(s.feet[i],pt(-side*(221-i*51-43*slip),-48-s.air*(1.3+i*.65)-i*29-roll*95),a);
        s.knees[i]=between(s.knees[i],pt(-side*(129-i*29-42*slip),-66-s.air-i*15-roll*21),a);
        s.angles[i]=mix(s.angles[i],side*(1.1-i*.31),a);
      }
      s.sweat=roll;
    }
    // 軸足を基準に片足を踏み出す。接触点はグラブの縁まで使い、
    // 遠い球ほど片手で捕ってから胸元へ引き寄せる。
    const neck=shoulder(s,1);
    const dx=aim.x-neck.x,dy=aim.y-neck.y,d=Math.hypot(dx,dy);
    const extension=m.target && !miss ? smooth(205,355,d) : 0;
    if(extension>0) {
      const w=a*extension;
      const x=dx/d*Math.min(dive?64:118,d-205)*w;
      const y=dy/d*Math.min(!dive && dy>0?165:58,d-205)*w;
      s.hip.x+=x;s.hip.y+=y;
      if(!dive){
        const front=(m.plantSide??(Math.abs(z)<.1?f:z))*side>=0?1:0;
        for(let i=0;i<2;i++){
          const leading=i===front;
          // 前後に踏み込むときは足幅を狭めて膝を曲げる。
          const narrow=1-w*(.26+.31*Math.abs(dy/d));
          s.knees[i].x=s.knees[i].x*narrow+x*(leading?1.12:.54);
          s.knees[i].y+=y*(leading?1.22:.75);
          s.feet[i].x=s.feet[i].x*narrow+x*(leading?1.1:.2);
          s.feet[i].y+=y*(leading?1.45:.28)-Math.sin(a*Math.PI)*extension*(leading?28:0);
        }
        s.shadowX=x*.67;s.shadowY=y*.86;
      }
    }
    const pocket=pt(s.hip.x+f*84+z*37,s.hip.y-40);
    const hand=pt(s.hip.x+f*76-z*24,s.hip.y-45);
    const closing=age>=0 ? 1-tuck : 0;
    const gather=dive?smooth(.14,.39,age):liner?.52*shock:smooth(.03,.26,age)*.38;
    const glove=between(aim,pocket,gather);
    if(behind)glove.x+=side*80*behind*pulse(0,.12,.26,age);
    s.hands[1]=between(between(s.hands[1],pocket,closing),glove,a);
    const support=ground?between(pt(s.hands[1].x-56*z-f*32,s.hands[1].y-47),
      pt(s.hip.x-z*128-f*81,s.hip.y+30),Math.max(extension,behind)):
      dive?pt(-side*50,-42-s.air):pt(s.hip.x-z*131-f*81,s.hip.y+38);
    const secondHand=between(support,pt(glove.x-side*52,glove.y+32),dive?0:closing*(1-Math.max(extension,behind)));
    // 手の届く通常の捕球はグラブ中央で受ける。
    if(extension>0 && d>245){
      const tip=45*smooth(245,355,d)*a*(1-gather);
      s.contact={...s.hands[1]};
      s.hands[1].x-=tip*dx/d;
      s.hands[1].y-=tip*dy/d;
    }
    s.hands[0]=between(between(s.hands[0],hand,closing),secondHand,a);
    s.frontHand=ground||closing>.35;
    if(high||k==="flyCatch") s.headShift-=side*46*a;
    s.gloveAngle=a*(ground?side*.31:dive?side*1.1:-side*.24);
    s.elbows=[];
  }

  function throwPose(s,m,v) {
    const t=m.phase, under=m.action==="toss",long=m.action==="longThrow";
    const f=v.x,z=v.y, force=long?1.19:under?.7:1;
    const load=pulse(-1,-.41,-.06,t);
    const step=smooth(-.68,-.03,t)*(1-smooth(.25,1,t));
    const follow=pulse(-.08,.26,1,t);
    const release=pulse(-.33,0,.25,t);
    const wind=load*force;
    s.bodyDir=(s.dir+(load>.56?7:follow>.58?1:0))%8;
    s.hip=pt(f*(step*55-29*wind),-152-18*wind+32*follow);
    s.tilt=f*(.29*step+.23*follow-.29*wind)+z*(.16*wind-.18*follow);
    s.headTilt=-s.tilt*.52;
    const lead=Math.abs(f)<.1?z:f;
    s.feet[0]=pt(-lead*(84+21*step),-35-56*follow*force);
    s.feet[1]=pt(lead*(91+63*step),-35+z*step*14-59*wind);
    s.knees[0]=pt(-lead*69+f*39,-98-19*follow);
    s.knees[1]=pt(lead*85+f*72*step,-109-78*wind);
    s.angles[0]=f*follow*.66;
    // Exchange, separation, cocked elbow, acceleration, release, follow-through.
    // Interpolate the wrist in pitcher space, then project it onto screen axes.
    const keys=under ? [
      [-1,77,-34,-189],[-.45,-107,-102,-90],[-.19,25,-95,-59],
      [0,170,-66,-119],[.32,190,-42,-217],[1,64,-119,-119]
    ] : [
      [-1,74,-16,-194],[-.78,69,-82,-209],[-.51,-113*force,-149,-259],
      [-.27,-105*force,-141,-351],[-.12,53,-117,-364],
      [0,213,-76,-271],[.23,177,51,-144],[.51,83,72,-111],[1,63,-119,-119]
    ];
    let j=1;
    while(j<keys.length-1 && t>keys[j][0]) j++;
    const p=keys[j-1],q=keys[j],w=unit((t-p[0])/(q[0]-p[0]));
    const along=mix(p[1],q[1],w),wide=mix(p[2],q[2],w);
    s.hands[0]=pt(f*along+z*wide,mix(p[3],q[3],w)+z*along*.24);
    s.hands[1]=pt(f*(87+105*wind-113*step)+z*(38+55*step),-193-33*wind+68*step);
    s.gloveAngle=-.5*f*wind;
    s.frontGlove=t<-.7||z>.1;
    s.frontHand=t<-.7||z>=-.1||release>.5;
    s.open=t>.015;
    s.grip=smooth(-1,-.81,t);
    s.trail=release;
    s.elbows=[];
  }

  function shoulder(s,i) {
    const z=vector(s.bodyDir).y, offset=(i?1:-1)*z*65;
    return pt(s.hip.x+Math.sin(s.tilt)*80+offset,s.hip.y-Math.cos(s.tilt)*80);
  }
  function elbow(s,i) {
    const start=shoulder(s,i), end=s.hands[i];
    const h=Math.hypot(end.x-start.x,end.y-start.y);
    const bend=Math.min(53,Math.sqrt(Math.max(0,83**2-(h*.46)**2)));
    const front=vector(s.dir);
    const mid=between(start,end,.47);
    return pt(mid.x+bend*((i?1:-1)*front.y*.69-front.x*.72),mid.y+bend*.67);
  }
  const scale=.625;
  function cell(g,image,x,y,w,h,dx,dy,dw=w,dh=h) {
    g.drawImage(image,x*scale,y*scale,w*scale,h*scale,dx,dy,dw,dh);
  }
  function piece(g,at,angle,draw) {
    g.save();g.translate(at.x,at.y);g.rotate(angle);draw();g.restore();
  }
  function segment(g,img,id,p,q) {
    const dx=q.x-p.x,dy=q.y-p.y;
    const len=Math.max(15,Math.hypot(dx,dy));
    // Caps overlap at the pivot. Compress foreshortened joints in length only.
    g.save();g.translate(p.x,p.y);g.rotate(Math.atan2(-dx,dy));
    const end=id===0?48:64;
    // Stretch the middle, leaving the cap and cuff at a constant radius.
    const suffix=id===0?14:34;
    cell(g,img,id*128,2176+149,128,52,-64,-52,128,53);
    cell(g,img,id*128,2176+201,128,end,-64,0,128,len+1);
    cell(g,img,id*128,2176+201+end,128,suffix,-64,len,128,suffix);
    g.restore();
  }
  // 大きく映る演出では、腰から膝までを一枚の布として描く。
  // 関節を横断するパーツの縁を出さず、奥の脚にだけ陰を付ける。
  function showLeg(g,img,s,i,near) {
    const hip=showHip(s,i);
    const knee=s.knees[i], foot=s.feet[i];
    const shade=g.createLinearGradient(knee.x-42,knee.y-12,knee.x+40,knee.y+7);
    const p=img.uniform, dark=p?.id==="dendos"?p.legShade:null;
    shade.addColorStop(0,dark?dark[0]:near?"#aaa9cb":"#8c8caf");
    shade.addColorStop(.43,dark?dark[near?1:2]:near?"#fffaff":"#e0e0f3");
    shade.addColorStop(.78,dark?dark[2]:near?"#f0eeff":"#c8c7e0");
    shade.addColorStop(1,dark?dark[0]:near?"#a29fc3":"#9290af");
    const ink="#17162e";
    g.save();
    g.lineCap="round";g.lineJoin="round";
    function stroke(a,b,width,color) {
      g.beginPath();g.moveTo(a.x,a.y);g.lineTo(b.x,b.y);
      g.strokeStyle=color;g.lineWidth=width;g.stroke();
    }
    const calf=between(knee,foot,.62);
    for(const outline of [true,false]){
      const color=outline?ink:shade, extra=outline?9:0;
      stroke(calf,foot,48+extra,outline?ink:p?.socks||"#292952");
      stroke(knee,calf,59+extra,color);
      stroke(hip,knee,70+extra,color);
    }
    if(p?.seam||p?.stripes){
      for(const shift of p.stripes?[-17,0,17]:[i?19:-19]){
        const offset=a=>pt(a.x+shift,a.y);
        const color=p.seam||"#132044b0", width=p.seam?6:2.5;
        stroke(offset(hip),offset(knee),width,color);
        stroke(offset(knee),offset(calf),width,color);
      }
    }
    const dir=Math.atan2(knee.y-hip.y,knee.x-hip.x);
    piece(g,knee,dir-Math.PI/2,()=>{
      g.fillStyle="#716b9e66";
      g.beginPath();g.moveTo(-30,3);g.quadraticCurveTo(-13,21,19,16);
      g.quadraticCurveTo(-7,28,-30,3);g.fill();
      stroke(pt(-23,-14),pt(-22,-Math.max(16,Math.hypot(knee.x-hip.x,knee.y-hip.y)-5)),4,"#ffffffad");
    });
    g.restore();
    cleat(g,img,s,i);
  }

  function leg(g,img,s,i) {
    const hip=pt(s.hip.x+vector(s.dir).y*(i?37:-37),s.hip.y+18);
    const knee=s.knees[i],ankle=s.feet[i];
    segment(g,img,3,knee,ankle);
    segment(g,img,2,hip,knee);
    cleat(g,img,s,i);
  }
  function cleat(g,img,s,i) {
    const ankle=s.feet[i];
    // The left edge of the SE cell contains a sliver of the adjacent E cleat.
    const inset=s.dir===7?8:0;
    piece(g,ankle,s.angles[i],()=>{
      if(s.showLegs && s.dir===0 && i===1)g.scale(-1,1);
      cell(g,img,s.dir*128+inset,2176,128-inset,128,-64+inset+(s.cleatOffset||0),-64);
    });
  }
  function arm(g,img,s,i,handOnly=false) {
    const hand=s.hands[i],joint=s.elbows[i]||elbow(s,i);
    const root=shoulder(s,i);
    const lifted=hand.y<s.hip.y-136 && (i?s.frontGlove:s.frontHand);
    if(!handOnly){
      if(!lifted)segment(g,img,1,joint,hand);
      segment(g,img,0,root,joint);
      if(i?s.frontGlove:s.frontHand)return;
    }
    if(handOnly && lifted)segment(g,img,1,joint,hand);
    if(i && !s.runner) {
      const back=vector(s.dir).y<-.4 && !s.frontGlove;
      piece(g,hand,s.gloveAngle,()=>cell(g,img,back?1184:1024,2176,160,136,-80,-79));
    } else {
      const open=!i&&s.open;
      piece(g,hand,open?Math.atan2(joint.x-hand.x,hand.y-joint.y):0,()=>{
        if(open)cell(g,img,1344,2176,112,136,-56,-79);
        else cell(g,img,1464,2176,108,136,-54,-76);
      });
    }
  }
  function oval(g,x,y,w,h,color) {
    g.fillStyle=color;g.beginPath();g.ellipse(x,y,w,h,0,0,tau);g.fill();
  }
  function ground(g,s,m) {
    const x=s.shadowX||0,y=s.shadowY||0,r=1-s.air/325;
    g.save();g.globalAlpha*=r;
    if(typeof inPalace==="function"&&inPalace()){
      oval(g,x-46,y+5,173*r*s.shadow,29,"#07103124");
      oval(g,x+49,y+6,171*r*s.shadow,27,"#08133024");
    }
    oval(g,x+5,y,160*r*s.shadow,30,"#1720331a");
    oval(g,x,y,137*r*s.shadow,22,"#1c112731");
    for(const foot of s.feet) {
      if(foot.y>-55) oval(g,foot.x+(s.cleatOffset||0),foot.y+32,44,9,"#130c2636");
    }
    if(s.dust>.02 && !m.dirt) {
      const v=vector(m.dir);
      for(let i=0;i<5;i++) {
        const t=(m.time*3.6+i*.27+m.seed)%1;
        g.globalAlpha=(1-t)*s.dust*.82;
        g.fillStyle=i%2?"#6ba72f":"#c2db65";
        const px=x+Math.sin(i*11)*72-v.x*t*110,py=y-44*Math.sin(Math.PI*t);
        g.beginPath();g.moveTo(px,py);g.lineTo(px+12,py-12);g.lineTo(px+6,py+2);g.fill();
      }
    }
    if(s.dust>.02 && m.dirt) {
      const v=vector(m.dir);
      for(let i=0;i<7;i++) {
        const a=(m.time*2.6+i*.37)%1;
        g.globalAlpha=(1-a)*s.dust*.65;
        oval(g,x-v.x*(79+a*152)+Math.sin(i*7)*67,y-51*a-v.y*a*24,
          13+29*a,7+18*a,i%2?"#efc381":"#fff1bc");
      }
    }
    g.restore();
  }
  function drawRig(g,img,s) {
    const far=vector(s.dir).x<0?0:1,near=1-far;
    const front=[s.frontHand,s.frontGlove];
    if(s.showLegs) {
      arm(g,img,s,far);
      piece(g,s.hip,s.tilt,()=>{
        g.fillStyle=img.uniform?.legShade[0]||"#aaa9c6";g.strokeStyle="#17162e";g.lineWidth=4;
        g.beginPath();g.moveTo(-55,-5);g.lineTo(-56,22);
        g.quadraticCurveTo(0,60,56,22);g.lineTo(55,-5);g.closePath();g.fill();g.stroke();
      });
      showLeg(g,img,s,far,false);
      showLeg(g,img,s,near,true);
    } else {
      leg(g,img,s,far);leg(g,img,s,near);
      arm(g,img,s,far);
    }
    piece(g,s.hip,s.tilt,()=>{
      if(s.showLegs) {
        // アトラスの腰布はベルトの下端で切り、太ももに重なる横線をなくす。
        const w=66*(1-.15*Math.abs(vector(s.bodyDir).x));
        g.beginPath();g.moveTo(-96,-127);g.lineTo(96,-127);g.lineTo(96,2);g.lineTo(w,2);
        g.quadraticCurveTo(0,18,-w,2);g.lineTo(-96,2);g.closePath();g.clip();
      }
      cell(g,img,512+s.bodyDir*192,2176+130,192,182,-96,-127);
    });
    arm(g,img,s,near);
    const head=pt(s.hip.x+Math.sin(s.tilt)*88+s.headShift,s.hip.y-Math.cos(s.tilt)*76);
    piece(g,head,s.tilt+s.headTilt,()=>{
      const face=s.face??s.dir;
      cell(g,img,face%4*512,1024+Math.floor(face/4)*288+(s.runner?576:0),512,288,-256,-280);
    });
    if(s.trail>.25) {
      const h=s.hands[0],f=vector(s.dir).x;
      g.lineCap="round";g.lineWidth=9;g.strokeStyle="rgba(242,250,255,"+s.trail*.58+")";
      g.beginPath();g.moveTo(h.x-f*132,h.y-56);g.quadraticCurveTo(h.x-f*82,h.y-86,h.x-f*18,h.y-22);g.stroke();
    }
    if(front[1])arm(g,img,s,1,true);
    if(front[0])arm(g,img,s,0,true);
    if(s.sweat>.05) {
      g.save();g.globalAlpha*=s.sweat;
      const x=head.x+132,y=head.y-142-41*(1-s.sweat);
      g.translate(x,y);g.rotate(.45);g.fillStyle="#68d9ff";g.strokeStyle="#172749";g.lineWidth=5;
      const drop=new Path2D("M0 -33Q34 12 0 16Q-34 12 0 -33");g.fill(drop);g.stroke(drop);
      oval(g,-5,2,4,7,"white");g.restore();
    }
  }

  // The source pose is used intact at rest. A few pre-baked breathing
  // positions keep the sole row fixed. There is no per-frame pixel work.
  function prepare(img,p) {
      const rest=[];
      img.uniform=p;
      for (let step=1;step<=4;step++) {
        const c=document.createElement("canvas");
        c.width=1024;c.height=512;
        const g=c.getContext("2d");
        for(let d=0;d<8;d++) {
          const x=d%4*256,y=Math.floor(d/4)*256;
          for(let j=0;j<256;j++) {
            const flex=1-smooth(147,212,j);
            const hands=pulse(139,181,212,j);
            const sway=(1-smooth(116,211,j))*(d<4?1:-1);
            g.drawImage(img,x*1.25,(y+j-step*(flex+.43*hands))*1.25,320,1.25,
              x+sway*step*.49,y+j,256,1);
          }
        }
        rest[step]=c;
      }
      return {img,rest};
  }
  if(wardrobe)wardrobe.register("field",prepare);

  function render(g,m) {
    const {x,y,team,dir}=m;
    const sheet=m.uniformSheet||(wardrobe?wardrobe.image(team,"field"):kits[team]);
    if(!sheet) return null;
    const {img,rest}=sheet,u=m.height/464;
    const still=m.action==="ready";
    const s=skeleton(m);
    const world=p=>pt(x+p.x*u,y+p.y*u);
    g.save();g.translate(x,y);g.scale(u,u);g.imageSmoothingEnabled=true;
    ground(g,s,m);
    if(still) {
      const breath=Math.cos(m.time*2.51+m.seed);
      const step=Math.round(4*smooth(-.27,1,breath));
      const c=rest[step];
      if(c)g.drawImage(c,(dir%4)*256,Math.floor(dir/4)*256,256,256,-256,-488,512,512);
      else cell(g,img,dir%4*512,Math.floor(dir/4)*512,512,512,-256,-488);
    } else drawRig(g,img,s);
    g.restore();
    const glove=world(s.contact||s.hands[1]),hand=world(s.hands[0]);
    return {glove,hand,ball:between(glove,hand,s.grip),feet:s.feet.map(world),
      top:y+(still?-464:s.hip.y-Math.cos(s.tilt)*76-254)*u,
      center:x+(s.hip.x+Math.sin(s.tilt)*88+s.headShift)*u};
  }
  return { get ready(){return wardrobe?wardrobe.ready:ready},render,tracker,skeleton,cue,sizes,motions,catches,throws,directions,direction,vector,pt,between,smooth };
})();
