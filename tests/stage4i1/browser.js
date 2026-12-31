"use strict";
const cp=require("node:child_process"),assert=require("node:assert/strict"),fs=require("fs");
const {chromium}=require("playwright");
const url="http://127.0.0.1:8766/";
(async()=>{
 const ready=cp.execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],{encoding:"utf8",windowsHide:true});
 console.log(ready);assert(ready.includes("Game ready: "+url));
 const browser=await chromium.launch({executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
 const errors=[],log=[],out="backups/stage4i1/";
 fs.mkdirSync(out,{recursive:true});
 try{
 const page=await browser.newPage({viewport:{width:1600,height:900}});
 page.on("pageerror",e=>errors.push(e.message));
 await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);
   window.requestAnimationFrame=fn=>fn.name==='gameLoop'?0:raf(fn)});
 await page.goto(url);
 await page.click('[data-menu-mode=versus]');
 await page.evaluate(()=>document.fonts.ready);
 const shoot=name=>page.screenshot({path:out+name+".jpg",quality:85});
 const audio=await page.evaluate(async()=>{
    const a=StadiumAudio;
    a.unlock();await a.ready;
    a.play("oldHit",{rate:1.11,vol:.87});a.play("barrel");a.play("rush");
    const len=a.history.length;
    audioSettings.soundEffects=false;
    a.play("barrel",{gap:0});a.play("rush",{gap:0});
    audioSettings.soundEffects=true;
    return [a.history.slice(-3).map(x=>[x.id,x.rate,x.volume]),len===a.history.length,a.meter.failed];
 });
 console.log(audio);assert(audio[1]);assert.deepEqual(audio[0].map(x=>x[0]),["oldHit","barrel","rush"]);
 await page.waitForTimeout(150);
 const impact=await page.evaluate(()=>{
    gameClock.sampled=10000;
    startGame("versus");gameShow.finish(true);inputLockedUntil=0;draw();
    swingState.type="strong";
    const c={x:640,impact:{region:"core",score:1},sweetSpotScore:1,timingScore:1,quality:1,barrelScore:1,zoneScore:1,battedProfile:{exitVelocity:1.1}};
    matchEvents.begin();
    const history=StadiumAudio.history;
    const size=history.length;
    matchEvents.contact(c,{x:640,y:720},{x:0,y:-1},false,.96);
    gameShow.live();
    return [matchEvents.impact.id,history.slice(size).map(entry=>entry.id)];
 });
 assert.equal(impact[0],"perfect");
 assert.deepEqual(impact[1].sort(),["barrel","oldHit","rush"]);
 await shoot("contact");
const modes=await page.evaluate(()=>{
    const modes=[];
    let seed=74741;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for(const m of ['single','versus','watch']){
      showMenu();gameClock.sampled=10000;startGame(m);gameShow.finish(true);inputLockedUntil=0;
      if(m==='versus'){setPitcherReady();startPitch('fast',{targetX:640,lockTarget:true})}
      for(let i=0;i<4500;i++){
       if(gamePhase==='playing'&&!pendingPitch&&!isPitching&&!ball.active&&isPlayerPitching()&&!isInputLocked()){
          if(!pitcherReady)setPitcherReady();if(pitcherReady)startPitch('normal',{targetX:640,lockTarget:true});
       }
       if(ball.inPitch&&isPlayerBatting()&&!swingState.didSwingThisPitch&&gameNow()>=getPitchCrossingTime()-157.5)startSwing(gameNow(),'strong');
       gameClock.sampled+=tickMs;update(tickMs);
       if(gamePhase==='defense'&&battingFeedback.active){draw();gameShow.live();if(!modes.some(v=>v.m===m))modes.push({m,rank:battingFeedback.grade?.rank})}
       if(battingFeedback.active&&battingFeedback.result){gameShow.finish(true);draw();modes.at(-1).official=battingFeedback.result;break}
      }
    }
    if(canOpenPauseMenu()){
      const shown=battingFeedback,age=gameNow()-shown.settledAt;
      openPauseMenu(battingTeam);gameClock.sampled+=700;closePauseMenu();
      if(Math.abs(gameNow()-shown.settledAt-age)>.001)throw Error("Pause expired feedback");
    }
    return modes;
  });
  console.log(modes);assert.equal(modes.length,3);assert(modes.every(r=>r.official));log.push({modes});await shoot('official');
  await page.evaluate(()=>{showMenu();gameClock.sampled=10000;startGame('practice');inputLockedUntil=0;practicePitcherControl='manual';draw();battingAnalyzer.render()});
  await page.keyboard.press('F8');
  const detail=await page.evaluate(()=>{
    const panel=byId('battingAnalyzerPanel');if(panel.hidden)throw Error('F8 unavailable');
    for(const [k,v] of Object.entries({pitchType:'fast',speed:150,course:'x',targetX:640,method:'strong',mode:'stage4',position:'initial',seed:12345})){
      const el=panel.querySelector('[data-setting='+k+']');if(el)el.value=String(v)
    }
    panel.querySelector('[data-setting=exact]').checked=true;
    panel.querySelector('[data-ui=rewardPanel]').open=true;panel.querySelector('[data-action=deliver]').click();
    for(let i=0;i<200;i++){
      if(ball.inPitch&&!swingState.didSwingThisPitch&&gameNow()>=getPitchCrossingTime()-157.5)startSwing(gameNow(),'strong');
      gameClock.sampled+=tickMs;update(tickMs);battingAnalyzer.tick();
      if(gamePhase==='defense')break;
    }
    draw();battingAnalyzer.render();
    panel.querySelector('[data-ui=rewardReport]').scrollIntoView({block:'center'});
    return {text:panel.innerText,values:battingAnalyzer.inspect().pitch?.display};
  });
  console.log(detail.values);assert(detail.text.includes('補正後Q')&&detail.values?.grade);
  log.push({analysis:detail.values});await shoot('analysis');
  await page.keyboard.press('F8');assert(await page.locator('#battingAnalyzerPanel').isHidden());
  const extra=await page.evaluate(()=>{
    const checks=[];
    for(const mode of ["pitchPractice","homerDerby","watch"]){
      showMenu();gameClock.sampled=10000;inningsSelect.value="1";
      startGame(mode);gameShow.finish(true);inputLockedUntil=0;
      let release=false,swung=false,defense=false;
      for(let i=0;i<80000;i++){
        gameClock.sampled=10000+tickMs*i;
        if(gameShow.active)gameShow.finish(true);
        if(mode==="pitchPractice"&&!release&&!pendingPitch&&!isPitching&&!ball.active&&!isInputLocked()){
          if(!pitcherReady)setPitcherReady();
          if(pitcherReady)startPitch("normal",{targetX:640,lockTarget:true});
        }
        if(ball.inPitch){
          if(!release)draw();
          release=true;
          if(mode==="homerDerby"&&!swingState.didSwingThisPitch&&gameNow()>=getPitchCrossingTime()-131.25){
            startSwing(gameNow(),"strong");swung=true;
          }
        }
        update(tickMs);
        if(gamePhase==="defense"&&!defense){draw();defense=true}
        if(gamePhase==="gameover"||(mode==="pitchPractice"&&release&&!ball.inPitch)||(mode==="homerDerby"&&swung&&!ball.inPitch))break;
      }
      draw();checks.push({mode,release,swung,defense,phase:gamePhase});
    }
    gameShow.finish(true);
    return [checks,matchReport.active];
  });
  console.log(extra);
  assert(extra[0].every(r=>r.release)&&extra[0][1].swung&&extra[0][2].phase==="gameover"&&extra[1]);
  await shoot("result");
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
