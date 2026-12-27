"use strict";
const {simulate,read,writer,replace}=require("./engine");
const [name="live",n="2",start="0",mode="live"]=process.argv.slice(2);
const ext=['const FieldMotion={pt:(x,y)=>({x,y}),tracker:()=>({})};',
 ...["field-scene","pp-records","game-records"].map(k=>read(k+".js"))].join("\n");
function watch({n,start,mode,emit}){
  let rng,draws,checksum,record;
  Math.random=()=>{draws++;rng=(Math.imul(1664525,rng)+1013904223)>>>0;checksum=(Math.imul(checksum,31)+rng)>>>0;return rng/4294967296};
  const presets=["tigers","dodgers","dendos","allstar","samurai"];
  const teams=["away","home"];
  const oldResolve=resolveSwingResult,oldPitch=startPitch,oldFinish=finishPitch;
  let last,flight,policy,exact,operator,no,previous,seq,next,planned,goal,serial;
  const controlled=mode==="policy"||mode==="pace";
  const move=updateComputerBatterPosition,sw=computerSwingBat;
  // Only test operators use planned location and ETA. cpuAI.sample/move are untouched.
  if(mode==="policy"){
    updateComputerBatterPosition=delta=>{
      if(operator===3)return move(delta);
      const box=getBatterMoveBox(),sgn=activeBatterSide==="R"?1:-1;
      batter.x=clamp((box.left+box.right)/2+sgn*(operator===1?Math.sign(goal||0)*24:operator===2?(policy===0?-36:36):0),box.left,box.right);
    };
    computerSwingBat=()=>{
      if(operator===3)return sw();
      if(ball.inPitch&&!swingState.didSwingThisPitch&&gameNow()>=planned)startSwing(gameNow(),"strong");
    };
  }
  const border=k=>{
    let a=0,b=100;
    for(let j=0;j<32;j++){
      let x=(a+b)/2;
      if(isBallTouchingHomePlate(field.plateX+x,field.plateY,getPitchRadius(k)))a=x;else b=x;
    }
    return a-.05*getPitchRadius(k);
  };
  startPitch=(k,o={})=>{
    let forced=null;
    if(controlled){
      if(previous!==battingTeam){no=0;previous=battingTeam}
      const sign=activeBatterSide==="R"?1:-1;
      if(policy!==5){
        let rand=serial*123+no;
        for(let t=0;t<5;t++)rand=(Math.imul(rand^(rand>>>13),22695477)+1)>>>0;
        forced=mode==="pace"?seq[no%2]:policy===3?(no%2?120:160):policy===4?[110,140,160][rand%3]:145;
        k=policy===3&&no%2?"slow":"normal";
        goal=mode==="pace"?0:policy===0?-1:policy===1?1:policy===4?(rand%5-2)/2:(no%2?1:-1);
        Object.assign(o,{type:k,targetX:field.plateX+sign*goal*border(k),humanControls:true,avoidCenter:false,
          speedChangeSegments:[],bendSegments:k==="slow"?[{direction:-sign,start:.45,end:.60}]:[]});
      } else goal=Math.sign((o.targetX-field.plateX)*sign);
      args.testPitch={speed:forced,exact};
    }
    oldPitch(k,o);
    if(!pendingPitch)return;
    if(controlled){
      const u=j=>{
        let r=(serial+19)*251+no*379+j*3571;
        for(let t=0;t<4;t++)r=(Math.imul(1664525,r^(r>>>13))+1013904223)>>>0;
        return (r+.5)/4294967296;
      };
      planned=ball.plateTime-157.5+(operator===2?(policy===0?-30:30):0)+40*Math.sqrt(-2*Math.log(u(1)))*Math.cos(2*Math.PI*u(2));
      no++;
    }
    last={policy,exact,operator,no,prev:seq?.[0],next:seq?.[1],pid:activePitcher.id,fast:activePitcher.fastKmh,control:activePitcher.control,stuff:activePitcher.stuff,arm:activePitcher.throws,
      bid:activeBatter.id,m:activeBatter.meet,p:activeBatter.power,run:activeBatter.run,aim:o.targetX,target:ball.targetX,k};
  };
  resolveSwingResult=c=>{
    const r=oldResolve(c);
    if(last)Object.assign(last,{err:c.timeDiff,t:c.timingScore,s:c.sweetSpotScore,d:c.barrelScore,z:c.zoneScore,init:c.quality,
      q:r.battedProfile?.unifiedQuality,region:c.impact?.region,px:batter.x,py:batter.y,x:c.x,y:c.y,
      total:getBattingFeedbackBalancedScore(getBattingFeedbackScoreInput(c,r.battedProfile))});
    return r;
  };
  finishPitch=(...args)=>{
    flight=null;
    const result=oldFinish(...args);
    if(last){
      record.push({...last,...flight,label:args[0]});
      last=null;
    }
    return result;
  };
  args.onFly=f=>{flight={v:f.exitSpeedKmh,dist:f.flightDistanceMeters,angle:f.launchAngleDegrees,
     dx:f.direction?.x,dy:f.direction?.y,tr:f.trajectory}};
  for(let i=start;i<start+n;i++){
    const pair=Math.floor(i/2),seed=357000+pair,level=1+pair%5;
    if(controlled){
      no=0;previous=null;serial=Math.floor(i/(mode==="pace"?7:48));
      policy=mode==="pace"?6:i%6;
      exact=mode==="pace"||Math.floor(i/6)%2===0;
      operator=mode==="pace"?3:Math.floor(i/12)%4;
      seq=mode==="pace"?[[160,160],[160,140],[160,120],[160,100],[100,160],[120,160],[140,160]][i%7]:null;
    }
    rng=controlled?357900+Math.floor(i/(mode==="pace"?7:48)):seed;checksum=draws=0;last=null;record=[];
    modeSelect.value="watch";inningsSelect.value="3";
    firstBatSelect.value=(controlled?serial:i)%2?"home":"away";
    awayPresetSelect.value=presets[Math.floor(pair/5)%5];
    homePresetSelect.value=presets[(Math.floor(pair/5)+Math.floor(pair/25))%5];
    for(const t of teams)applyTeamPresetMenuSelection(t,t==="home"?homePresetSelect.value:awayPresetSelect.value);
    if(controlled){
      awayPresetSelect.value=homePresetSelect.value="dodgers";
      for(const side of teams)applyTeamPresetMenuSelection(side,"dodgers");
    }
    cpuAI.configure(controlled?{away:3,home:3}:{away:level,home:level});
    startGame("watch");
    if(mode==="types"){
      const bats=[[3,3],[5,5],[10,3],[3,10],[10,10],[7,7],[1,1]];
      const arms=[[165,9,7,6],[148,7,7,6],[137,6,10,9],[122,5,8,10],[165,7,2,4]];
      for(const team of teams){
        const [meet,power]=bats[(pair+(team==="home"?3:0))%7];
        const [fastKmh,stuff,control,bend]=arms[(Math.floor(pair/7)+(team==="home"?2:0))%5];
        for(const slot of selected[team].batters)slot.player={...slot.player,meet,power,run:5,bats:"R"};
        for(const p of selected[team].pitchers)Object.assign(p,{fastKmh,stuff,control,throws:"R",rightBreak:bend,leftBreak:bend,slowChange:bend,fastChange:bend});
      }
      setMatchup();
    }
    args.setup?.(i);
    let ticks=0;
    while(gamePhase!=="gameover"){
      if(++ticks>180000)throw Error("timeout "+seed);
      __advanceTime(tickMs);update(tickMs);
    }
    const g=GameRecords.snapshot();
    assert(g.final&&g.mvp);assert.deepEqual(g.scores,scores);
    assert.equal(record.length,g.pitches.length,"pitch join "+i);
    const pa=g.plays.filter(a=>a.kind==="pa");
    const lines=g.pitches.map((p,j)=>{
      const a=pa.find(a=>!a.intentional&&a.pitchIds.at(-1)===p.id);
      const m=record[j];
      assert.equal(p.pitcherId,m.pid);
      return {...p,...m,outcome:a?.result,runs:a?.runs,order:p.tactic?.action};
    });
    emit({i,seed:controlled?357900+Math.floor(i/(mode==="pace"?7:48)):seed,level:controlled?3:level,mode,first:firstBatTeam,a:awayPresetSelect.value,b:homePresetSelect.value,draws,checksum,ticks,
      scores:g.scores,players:g.players,mvp:g.mvp,lines});
  }
}
function instrument(src){
  for(const s of ["window.battingAnalyzer?.flight(battedBall);","window.battingAnalyzer?.flight(sourceBattedBall, true);"])
    src=src.replaceAll(s,"args.onFly("+ (s.includes("source")?"sourceBattedBall":"battedBall")+");"+s);
  if(mode==="policy"||mode==="pace")src=replace(src,"const analysisPitch = window.battingAnalyzer?.pitchInput(options);","const analysisPitch=args.testPitch;");
  if(["d50","d0","rescue"].includes(mode))src=require("./variants")(mode)(src);
  return src;
}
simulate(ext,watch,{n:+n,start:+start,mode,emit:writer(name)},instrument);

