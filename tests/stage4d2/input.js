const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const url="http://127.0.0.1:8766/";
 const ready=require('node:child_process').execFileSync('powershell',['-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{windowsHide:true,encoding:'utf8'});
 console.log(ready);assert(ready.includes('Game ready: '+url));
 const browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1366,height:820}});
 await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>fn.name==='gameLoop'?0:raf(fn)});
 await page.goto(url);
 await page.locator('[data-menu-mode=practice]').click();
 await page.locator('#practicePitcherControlSelect').selectOption('manual');
 await page.locator('#practiceStartButton').evaluate(b=>b.click());
 await page.locator('#gameCanvas').waitFor({state:'visible'});
 await page.evaluate(()=>{
  audioSettings.bgm=audioSettings.soundEffects=false;gameShow.finish(true);draw();
  document.activeElement.blur();
  window.addEventListener('keydown',e=>{window.lastKey=[e.timeStamp,performance.now()]},true);
  window.rearm=()=>{
   gameClock.remainder=0;lastFrameTime=performance.now();gameClock.sampled=null;inputLockedUntil=0;
   swingState.isSwinging=swingState.didSwingThisPitch=false;swingState.cooldownUntil=0;
  };
 });
 const keys=[];
 for(let i=0;i<20;i++){
  await page.evaluate(()=>rearm());await page.keyboard.press('Space');
  keys.push(await page.evaluate(()=>{if(!swingState.isSwinging)throw Error('key '+gamePhase);return {dispatch:lastKey[1]-lastKey[0],confirmed:swingState.startTime+gameClock.offset-lastKey[0]}}));
 }
 const pads=await page.evaluate(()=>{
  const p={index:0,connected:true,axes:[0,0,0,0],buttons:Array.from({length:16},()=>({value:0,pressed:false}))};
  navigator.getGamepads=()=>[p,null,null,null];
  showMenu(); modeSelect.value='single'; firstBatSelect.value='away';
  startGame('single');gameShow.finish(true);
  if(isSwitchBatterChoicePending())confirmSwitchBatterChoice();
  const log=[];
  for(const frames of [.5,1,2,3]){
    rearm();
    const press=down=>Object.assign(p.buttons[2],{pressed:down,value:+down});
    press(false);advanceGameFrame(lastFrameTime+tickMs);
    const t=lastFrameTime;
    press(true);advanceGameFrame(t+frames*tickMs);
    if(!swingState.isSwinging)advanceGameFrame(t+tickMs);
    if(!swingState.isSwinging)throw Error(JSON.stringify([frames,gamePhase,battingTeam,isPlayerBatting(),gamepadButtons.A,gameClock.suspended,isInputLocked(),readGamepads().length,swingState]));
    log.push({frames,delay:swingState.startTime+gameClock.offset-t});
    press(false);
  }
  return log;
 });
 console.log(keys.slice(0,2),pads);fs.writeFileSync('docs/stage4d2/input.json',JSON.stringify({keys,pads},null,2));
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
