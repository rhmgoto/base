"use strict";
const {simulate}=require("./audit-harness");

// Hold the visible path, approach and ordinary timing error fixed. Only the
// number of previous observations and the CPU level vary between trials.
const rows=simulate(349,function repeated(){
  const ai=BaseballStrategy, result=[];
  function trial(d,history,{speed=1,bend=0,at=30,bunt=false,timing=0,guessed=true,rightSide=true}={}){
    const a={repeats:ai.reversalMemory(history,"P"),skill:0,busterRoll:.5,roll:0,
      timing,reaction:0,swing:bunt?"bunt":"strong",read:{ms:0,committed:true,pace:1000,
        guessed,rightSide,at:810,x:640,aim:0,swingChance:1,swing:bunt?"bunt":"strong"}};
    let y=100,x=640,vy=10,slope=.02,samples=[],first,ordinary;
    for(let i=0;i<=40;i++){
      if(i===9 || i===at){
        const sign=i===9?-1:1;
        vy+=speed*sign*.6;
        slope+=bend*sign*.015;
      }
      y+=vy;x+=slope*vy;
      samples.push({ms:i*1000/60,x,y});
      if(samples.length>4)samples.shift();
      ai.trackReversal(a,samples,700);
      if(!i)continue;
      const z=ai.observe(a,{},d,samples,{y:700});
      if(i<9)assert.equal(z.at,810);
      if(i===9)ordinary=z;
      if(i>9&&i<at)assert.equal(z.at,ordinary.at,"single change applied just once");
      if(i===at)first=z;
      if(i>at)assert.equal(z.at,first.at,"do not accumulate offsets per frame");
    }
    return {...first,ordinary:ordinary.at};
  }
  const pitches=Array.from({length:14},()=>({pitcher:"P",reverseSpeed:1}));
  for(const d of ai.levels){
    const delays=[0,1,2,3,4].map(i=>trial(d,pitches.slice(0,i)).at-810);
    assert(delays.every((v,i)=>v>0&&(!i||v<delays[i-1])));
    if(result.length)assert(delays.every((v,i)=>v<result.at(-1)[i]));
    result.push(delays);
    const first=trial(d,[]);
    assert(first.ordinary<810 && trial(d,[],{speed:-1}).ordinary>810);
    const lateral={speed:0,bend:1,timing:d.timing*.8};
    assert(trial(d,[],lateral).ordinary>810);
    assert(trial(d,[],{...lateral,timing:-lateral.timing}).ordinary<810);
    assert.equal(trial(d,[],{...lateral,bend:0}).ordinary,810);
    assert.equal(trial(d,[],{...lateral,bunt:true}).ordinary,810);
    const wrong={...lateral,guessed:false,rightSide:false};
    const single=trial(d,[],lateral).ordinary;
    assert.equal(trial(d,[],{...wrong,rightSide:true}).ordinary,single);
    assert.equal(trial(d,[],{...wrong,guessed:true}).ordinary,single);
    assert(trial(d,[],wrong).ordinary>single);
    assert.equal(trial(d,[],{...wrong,bend:0}).ordinary,810);
    assert.equal(trial(d,[...pitches,{pitcher:"relief"}]).at,first.at);
    assert.equal(trial(d,[...pitches,...pitches.map(()=>({pitcher:"P"}))]).at,first.at);
    assert(trial(d,[],{at:37}).at>first.at);
    assert(trial(d,[],{speed:-1}).at<810);
    assert.equal(trial(d,pitches,{speed:-1}).at,trial(d,[],{speed:-1}).at);
    assert.equal(trial(d,[],{bunt:true}).at,810);
    const cross=trial(d,[],{speed:0,bend:1});
    assert(cross.aim<0 && cross.at>810);
    assert(trial(d,[{pitcher:"P",reverseBend:1}],{speed:0,bend:1}).aim>cross.aim);
    assert.equal(trial(d,[],{speed:0}).at,810);
    assert.equal(first.aim,0,"pace change alone must not reverse the lateral read");
  }
  return result;
});
console.table(rows.map((row,i)=>[i+1,...row.map(v=>v.toFixed(1))]));

// In a one-player game a late shift after the swing cannot move that swing.
// The next batter should still have seen it, even without a CPU pitch plan.
simulate(357,function teamMemory(){
  modeSelect.value="single";firstBatSelect.value="home";
  startGame("single");
  assert(!isPlayerBatting());
  cpuAI.prepare();
  const sw=cpuAI.inspect().swing;
  const once=1234;
  sw.action="strong";
  swingState.didSwingThisPitch=true;
  swingState.startTime=once;
  ball.inPitch=true;ball.crossedPlate=false;isPitching=true;
  ball.x=field.plateX;ball.y=field.plateY-510;
  for(let frame=0;frame<40;frame++){
    ball.y+=frame<8||frame>=30?10:9;
    gameClock.sampled=once+frame*tickMs;
    computerSwingBat();
    assert.equal(swingState.startTime,once);
  }
  cpuAI.finish("strike",0);
  assert.equal(cpuAI.inspect().history.home.at(-1).reverseSpeed,1);
  cpuAI.prepare();
  assert.equal(cpuAI.batPlan().repeats.shift1,1);
  cpuAI.reset();
  cpuAI.prepare();
  assert.deepEqual(cpuAI.batPlan().repeats,{});
});
