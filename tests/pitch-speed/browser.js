'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),cp=require('node:child_process'),{chromium}=require('playwright'),E=require('./engine');
const url='http://127.0.0.1:8766/';
async function check(){
 const ready=cp.execFileSync('powershell',['-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{encoding:'utf8',windowsHide:true});
 console.log(ready.trim());assert(ready.includes('Game ready: '+url));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[],records=[];
 try{
 for(const mode of ['new','old']){
  const page=await browser.newPage({viewport:{width:1536,height:960}});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  // The second tab renders only the reference pitch. Never touch the served game files.
  if(mode==='old')await page.route(/\/script\.js(\?|$)/,r=>r.fulfill({contentType:'application/javascript;charset=utf-8',body:E.source('old')}));
  await page.goto(url);
  await page.locator('[data-menu-mode=practice]').click();
  await page.locator('#practicePitcherControlSelect').selectOption('manual');
  await page.locator('#practiceStartButton').evaluate(b=>b.click());
  await page.evaluate(async()=>{await Promise.allSettled([duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=audioSettings.bgm=false});
  await page.locator('#gameCanvas').waitFor({state:'visible'});
  const result=await page.evaluate(({mode})=>{
    let snapshot,play,readyCount=0;
    const logs=[],phases=[];
    const orig=releasePendingPitch,save=finishPitch;
    let live;
    releasePendingPitch=()=>{
      const p=pendingPitch;orig();
      if(p&&ball.inPitch){
        live={name:gameMode,type:currentPitchType,kmh:currentPitchSpeedKmh,vy:ball.vy,releaseTick:gameNow(),offset:gameNow()-p.releaseTime,
         start:Math.hypot(ball.x-p.startX,ball.y-p.startY),label:message,frames:0};
        logs.push(live);
      }
    };
    finishPitch=(...args)=>{if(live)live.result=args[1];return save(...args)};
    function reset(m){
      showMenu();gameClock.sampled=10000;startGame(m);inputLockedUntil=0;
      if(gamePhase!=='playing')throw Error(m+' '+message);
      if(m==='practice')practicePitcherControl='manual';
      draw();phases.push(gameMode);live=null;
    }
    function step(){
      gameClock.sampled+=tickMs;update(tickMs);
      if(live&&ball.inPitch)live.frames++;
    }
    function analysis(type,speed,course,sw){
      reset('practice');byId('battingAnalyzerToggle').click();
      const host=byId('battingAnalyzerPanel');
      for(const [k,v] of Object.entries({pitchType:type,speed,course:'x',targetX:course,method:'strong',mode:'stage4',position:'initial',seed:12345})){
        const el=host.querySelector('[data-setting='+k+']');if(el)el.value=String(v)
      }
      const exact=host.querySelector('[data-setting=exact]');if(exact)exact.checked=true;
      host.querySelector('[data-action=deliver]').click();
      if(!pendingPitch)throw Error('F8 pitch missing '+message);
      let prev=null,swung=false;
      for(let i=0;i<220;i++){
        if(sw&&!swung&&ball.inPitch&&gameNow()>=getPitchCrossingTime()-157.5){startSwing(gameNow(),'strong');swung=true}
        step();battingAnalyzer.tick();
        if(live&&ball.inPitch){
          if(prev&&Math.abs(ball.y-prev-live.vy)>1e-5)throw Error('Discontinuous flight');
          prev=ball.y;
          if(live.frames===15&&type==='fast'&&!sw&&course===640){
             draw();snapshot=byId('gameCanvas').toDataURL('image/jpeg',.92).split(',')[1];live.y250=ball.y;
          }
        }
        if(swung&&swingState.isSwinging)live.swing=true;
        if(gamePhase==='defense'){draw();live.defense=true;play=message;break}
        if(live?.result)break;
      }
      const p=battingAnalyzer.inspect().pitch;
      if(!live||live.kmh!==speed||p?.delivery.speedKmh!==speed)throw Error('F8 speed '+JSON.stringify(live));
      live.analysis=true;live.target=course;live.judgment=p.result?.kind;
      draw();battingAnalyzer.render()
    }
    try{
      analysis('fast',150,640,false);
      if(mode==='new'){
        for(const [k,v] of [['slow',110],['normal',131],['special',165]])analysis(k,v,640,false);
        for(const x of [715,495])analysis('normal',145,x,false);
        for(const x of [640,653,628]){analysis('normal',145,x,true);if(play)break}
        for(const m of ['practice','versus','pitchPractice']){
          for(const type of ['normal','slow','fast','special']){
            reset(m);if(m==='versus')setPitcherReady();
            startPitch(type,{targetX:640,targetSpread:0,lockTarget:true});
            for(let i=0;i<300&&!live?.result;i++)step();
            if(!live||live.type!==type)throw Error(m+' failed '+type+' '+message);
            draw();
          }
        }
        for(const m of ['single','watch','homerDerby']){
          reset(m);
          for(let i=0;i<2600;i++){
            if(m==='single'&&isPlayerPitching()&&!isPitching&&!pendingPitch){if(!pitcherReady)setPitcherReady();if(pitcherReady)startPitch('fast')}
            step();
            if(live?.result||gamePhase==='defense')break;
          }
          draw();if(!live)throw Error(m+' no pitch '+message);
        }
      }
      return {logs,phases,scale:actualPitchSpeedReductionScale,play,snapshot};
    }finally{releasePendingPitch=orig;finishPitch=save;gameClock.offset=lastFrameTime-gameClock.sampled;gameClock.sampled=null;gameClock.remainder=0;}
  },{mode});
  const {snapshot,...record}=result;
  console.log(mode,record.scale,record.logs.map(r=>[r.name,r.type,r.kmh,r.result||r.judgment,r.defense].join('/')).join(' '));
  assert(snapshot);fs.writeFileSync(E.out+mode+'-250ms.jpg',Buffer.from(snapshot,'base64'));
  assert.equal(record.scale,mode==='new'?.72:.8);
  assert(record.logs.every(r=>r.start===0&&r.offset>=-1e-6&&r.offset<=1000/60+.00001));
  records.push(record);await page.close();
 }
 const [a,b]=records.map(r=>r.logs[0]);
 assert(Math.abs(a.vy/b.vy-.9)<1e-9);
 assert(records[0].logs.some(r=>r.defense&&r.swing));
 for(const k of ['strike','ball','hbp'])assert(records[0].logs.some(r=>r.analysis&&(r.result===k||r.judgment===k)),k);
 assert.deepEqual(errors,[]);
 fs.writeFileSync(E.out+'browser.json',JSON.stringify({records,errors},null,2));
 }finally{await browser.close()}
}
check().catch(e=>{console.error(e);process.exitCode=1});
