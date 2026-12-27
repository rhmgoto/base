'use strict';
const E=require('./base');
// Load the canvas observer without mounting the DOM settings menu.
const view=E.read("match-view.js").split('  const panel=byId("displayOptions");')[0]+'return {trackContact,settled};})();';
E.simulate(view,function(){
  const grade=(t,s)=>getSwingExecutionGrade({timingScore:t,sweetSpotScore:s});
  const save=Math.random;
  Math.random=()=>assert.fail("feedback consumed RNG");
  try{
    for(const [t,s,score] of [[1,1,100],[1,.9,95],[.95,.95,95],[.9,.8,85],[.8,.8,80],[1,.5,71],[.5,1,71],[.7,.5,59],[1,.1,32],[1,0,0],[0,1,0],[-2,3,0],[1.1,1.2,100]])assert.equal(grade(t,s).score,score);
    for(const [t,rank] of [[.949,'PERFECT!'],[.944,'GREAT!'],[.846,'GREAT!'],[.844,'GOOD'],[.696,'GOOD'],[.694,'FAIR'],[.496,'FAIR'],[.494,'MISS']])assert.equal(grade(t,t).rank,rank);
    assert.deepEqual(grade(1,.899),{score:95,rank:'GREAT!'});
    assert.deepEqual(grade(1,.90),{score:95,rank:'PERFECT!'});
    for(const x of [null,undefined,NaN,Infinity,-Infinity,'1']){
      assert.equal(grade(x,1),null);assert.equal(grade(1,x),null);
    }
    const base={timingScore:.9,sweetSpotScore:.8,isContact:true};
    for(const c of [null,{}, {...base,isContact:false},{...base,isBunt:true},{...base,battedProfile:{isBunt:true}}])assert.equal(getSwingExecutionGrade(c),null);
    for(const v of [0,.2,1,10,160]){
      const c=Object.freeze({...base,barrelScore:v,quality:v,zoneScore:v,power:v,speedKmh:v,exitSpeedKmh:v,launchAngleDegrees:v,result:v?'hit':'out'});
      assert.deepEqual(getSwingExecutionGrade(c),grade(.9,.8));
    }
    for(const [ms,text] of [[0,'ジャスト'],[-5,'ジャスト（5ms早い）'],[12,'ジャスト（12ms遅い）'],[-13,'少し早い'],[25,'少し遅い'],[26,'遅い'],[-40,'早い'],[41,'かなり遅い'],[-60,'かなり早い'],[61,'振り遅れ'],[-65,'早すぎる']])assert(feedbackTiming(ms).startsWith(text));
    for(const side of ['R','L']){
      const sign=side==='R'?1:-1;
      assert.equal(feedbackDirection({x:-.4*sign,y:-1},side),'引っ張り');
      assert.equal(feedbackDirection({x:.4*sign,y:-1},side),'流し打ち');
      assert.equal(feedbackDirection({x:.1,y:-1},side),'センター返し');
      for(const x of [-1,1])for(const edge of [-.02,.1]){
        assert.equal(feedbackCourse({x:field.plateX+sign*50*x,swingTiming:{edge}},side),(x<0?'内角':'外角')+(edge>0?'ボール気味':'いっぱい'));
      }
    }
    const contact=Object.freeze({...base,timeDiff:-18,impact:Object.freeze({start:.2,end:.75,t:.85,score:.8,label:'やや先端'}),barrelScore:.42});
    const result=Object.freeze({kind:'hit',battedProfile:Object.freeze({})});
    showBattingFeedback(contact,result);
    assert.equal(battingFeedback.result,undefined);
    assert.deepEqual(battingFeedback.gauge,{start:.2,end:.75,t:.85});
    assert(!/総合|深さ|ヒット|単打/.test(battingFeedback.lines.join('')));
    appendBattedBallFeedback(Object.freeze({isGrounder:true,launchAngleDegrees:2,flightDistanceMeters:150,exitSpeedKmh:122}));
    assert.equal(battingFeedback.carry,undefined);
    assert.equal(battingFeedback.description,'強いゴロ');
    const old={id:1};matchView.trackContact(old);showBattingFeedback(contact,result);
    const pitch={id:1};matchView.trackContact(pitch);
    const play={result:'single',text:'右安　二塁走塁死'};
    matchView.settled(old,play,'単打');assert.equal(battingFeedback.result,undefined);
    matchView.settled(pitch,play,'単打');assert.equal(battingFeedback.result,'単打・二塁走塁死');
    for(const [type,label,txt] of [['double','二塁打','三塁走塁死'],['fielderChoice','野選',''],['error','失策出塁',''],['sacrificeFly','犠飛',''],['single','単打','送球間進塁'],['out','アウト','']]){
      matchView.trackContact(pitch);matchView.settled(pitch,{result:type,text:txt,doublePlay:type==='out'},label);
      assert.equal(battingFeedback.result,type==='out'?'併殺打':type==='double'?'二塁打・三塁走塁死':label);
    }
    showBattingFeedback(contact,{battedProfile:{isBunt:true}});
    assert(!battingFeedback.grade&&!battingFeedback.gauge);
    assert.equal(battingFeedback.buntScore,Math.round(getBuntFeedbackScore({barrelScore:.42})*100));
  }finally{Math.random=save}
},{});console.log('Feedback checks passed');
