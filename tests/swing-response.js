'use strict';
// The analyzer's automatic trials normally call startSwing directly. Exercise the actual
// manual input entry point here, at the same fixed tick rate as normal matches.
const E = require('./audit35/engine');
const ui = E.replace(E.read('batting-analyzer.js'),'else startSwing(time,settings.method);',
  'else if(settings.manual) swingBat(settings.method); else startSwing(time,settings.method);');

function test() {
  const near=(a,b)=>assert(Math.abs(a-b)<1e-6,a+' vs '+b);
  const record=recordBatterPlateAppearance;
  let outcome;
  recordBatterPlateAppearance=(kind,...args)=>{
    outcome=kind;
    return record(kind,...args);
  };
  const fire=(manual,offset,seed,side='R',targetX=640,method='strong',comparePractice=false)=>{
    outcome=null;
    const r=window.battingAnalyzer.runTrial({seed,manual,side,method,observe:true,exact:true,mode:'stage4',
      pitchType:'normal',speed:150,meet:5,power:5,targetX,course:'x',position:'initial',dt:tickMs,
      delay:-131.25+offset,batterId:'otani',pitcherId:'shohei',comparePractice,pitcherX:640,difficulty:'D'});
    assert(r.actualDelay!==null);
    const p=r.pitch;
    return {outcome,delay:r.actualDelay,error:p.contact?.timeDiff,rank:p.display?.grade?.rank,
      label:p.result.label,speed:p.flight?.exitSpeedKmh,foul:p.fieldFoul||p.result.kind==='foul',final:r.final};
  };
  const baseline=fire(false,35,1234);
  const old=swingBat;
  let response;
  swingBat=type=>{
    const view=matchView;
    matchView={prefs:{swingResponse:response}};
    try {old(type)} finally {matchView=view}
    near(swingState.startTime,gameNow());
    const lead=ball.comparePractice?131.25:131.25-(response??2)*10;
    near(swingTimeAtProgress(.56),lead);
    near(swingTimeAtProgress(.82)-swingTimeAtProgress(.42),112.5);
    for(let i=0;i<=100;i++)near(swingProgressAtTime(swingTimeAtProgress(i/100)),i/100);
  };
  response=0;
  assert.deepEqual(fire(true,35,1234),baseline);
  response=undefined;
  const fast=fire(true,35,1234);
  near(fast.error,baseline.error-20);
  assert.deepEqual(fire(false,35,1234),baseline);
  assert.deepEqual(fire(true,35,1234,'R',640,'strong',true),fire(false,35,1234,'R',640,'strong',true));
  for(response of [0,1,2,3]) {
    for(const type of ['weak','grounder'])fire(true,25,1234,'R',640,type);
    const groups=[];
    for(const offset of [-20,0,20,40,60]){
      let hits=0,good=0,late=0,hard=0,fair=0,n=0;
      for(const side of ['R','L'])for(const x of [615,640,665])for(let j=0;j<8;j++){
        const r=fire(true,offset,59137+j*1673,side,x);
        n++;
        if(r.rank==='PERFECT!'||r.rank==='GREAT!')good++;
        if(Math.round(r.error)>battingTiming.player.largeMs)late++;
        if(['single','double','triple','homer'].includes(r.outcome))hits++;
        if(r.speed&&!r.foul){fair++;if(r.speed>=140)hard++}
      }
      groups.push({offset,n,good,late,fair,hard,hits});
    }
    console.log(response,JSON.stringify(groups));
  }
}
E.simulate(ui,test);
