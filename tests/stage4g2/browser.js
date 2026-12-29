const {chromium}=require('playwright'),assert=require('node:assert/strict'),cp=require('node:child_process');
(async()=>{
 const url='http://127.0.0.1:8766/';
 const ready=cp.execFileSync('powershell',['-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{encoding:'utf8',windowsHide:true});
 console.log(ready.trim());assert(ready.includes('Game ready: '+url));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1600,height:960}});
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>fn.name==='gameLoop'?0:raf(fn)});
 await page.goto(url);
 await page.locator('[data-menu-mode=practice]').click();
 await page.locator('#practicePitcherControlSelect').selectOption('auto');
 await page.locator('#practicePitcherTypeSelect').selectOption('B');
 await page.locator('#practicePitcherSelect').selectOption('testpitchera');
 await page.locator('#practiceStartButton').evaluate(b=>b.click());
 await page.locator('#gameCanvas').waitFor({state:'visible'});
 const data=await page.evaluate(async()=>{
   await Promise.allSettled([duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=audioSettings.bgm=false;
   const result=[];let clock=gameNow(),last=null,off=0;for(let j=0;j<15000&&result.length<50;j++){
    gameClock.sampled=clock+=tickMs;update(tickMs);
    if(ball.inPitch && !ball.crossedPlate && (ball.vx!==0 || ball.curvePower!==0 || ball.speedScale!==1))off++;
    if(ball.plateCrossingTime!=null && ball.plateCrossingTime!==last) {
      last=ball.plateCrossingTime;result.push([currentPitchType,ball.plateCrossingX-field.plateX,ball.commandMissType]);
    }
   }
   draw();return {label:practicePitcherTypeSelect.selectedOptions[0].textContent,pitcher:activePitcher.id,count:result.length,off,distinct:[...new Set(result.map(x=>x.join('/')))],phase:gamePhase};
 });console.log(data,errors);assert.deepEqual(errors,[]);assert.equal(data.count,50);assert.equal(data.off,0);assert.deepEqual(data.distinct,['normal/0/none']);
 await page.keyboard.press('F8');
 assert.equal(await page.locator('[data-setting="pitchType"] option[value="normal"]').first().textContent({timeout:2500}),'制球');
 await page.keyboard.press('F8');
 await page.goto(url);
 await page.locator('[data-menu-mode=pitchPractice]').click();
 await page.locator('#pitchingPracticeStartButton').evaluate(b=>b.click());
 await page.locator('#gameCanvas').waitFor({state:'visible'});
 for(const method of ['keyboard','pad','touch'])for(const [key,index,type] of [['5',1,'normal'],['8',0,'slow'],['2',2,'fast'],['0',3,'special']]){
   await page.evaluate(()=>{
     startGame('pitchPractice');gameClock.sampled=gameNow()+5000;
     gameShow.finish(true);inputLockedUntil=0;gamepadState.previousButtons.away=new Set();
     document.activeElement?.blur();
   });
   if(method==='keyboard')await page.keyboard.press(key);
   else await page.evaluate(({index,method})=>{
     if(method==='pad')handleGamepadButtonPresses({buttons:Array.from({length:16},(_,i)=>({pressed:i===index,value:+(i===index)})),axes:[0,0,0,0]},'away');
     else{
       const el=document.querySelector('[data-touch-button="'+index+'"]');
       for(const state of [true,false]){setTouchButtonPressed(el,state);handleTouchGamepadInput()}
     }
   },{index,method});
   const p=await page.evaluate(()=>({type:pendingPitch?.typeKey,team:fieldingTeam(),phase:gamePhase,message}));
   assert.equal(p.type,type,method+' '+key+' '+JSON.stringify(p));
 }
 assert.deepEqual(errors,[]);console.log("input checks passed");
 } finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});