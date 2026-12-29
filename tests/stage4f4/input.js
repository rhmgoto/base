'use strict';
const assert=require('node:assert/strict'),{chromium}=require('playwright');
async function main(){
 const ready=require('node:child_process').execFileSync('pwsh',['-NoProfile','-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{encoding:'utf8',windowsHide:true});assert(ready.includes('Game ready: http://127.0.0.1:8766/'));console.log(ready);
 const b=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try{
  const p=await b.newPage({viewport:{width:1366,height:768}});
  const err=[];
  p.on('pageerror',e=>err.push(e.message));
  await p.addInitScript(()=>{
    const raf=requestAnimationFrame;
    window.requestAnimationFrame=f=>f.name==='gameLoop'?0:raf(f);
    window.pad={index:0,connected:true,axes:[0,0,0,0],buttons:Array.from({length:15},()=>({pressed:false,value:0}))};
    navigator.getGamepads=()=>[pad];
  });
  await p.goto("http://127.0.0.1:8766/");
  await p.locator('[data-menu-mode=practice]').click();
  await p.locator('#practicePitcherControlSelect').selectOption('manual');
  await p.locator('#practiceStartButton').evaluate(el=>el.click());
  await p.locator('#gameCanvas').waitFor({state:'visible'});
  const r=await p.evaluate(async()=>{
    await Promise.allSettled([duelMotion.ready,document.fonts.ready]);
    audioSettings.soundEffects=audioSettings.bgm=false;
    gameClock.sampled=10000;inputLockedUntil=0;
    const step=()=>{gameClock.sampled+=tickMs;update(tickMs)};
    step();startPitch('normal',{targetX:640,lockTarget:true});
    for(let i=0;i<200&&!ball.inPitch;i++)step();
    while(ball.inPitch&&getPitchCrossingTime()-gameNow()>122)step();
    pad.buttons[2].pressed=true;step();
    const values=[swingState.type,swingTimeAtProgress(.56),gameNow()-swingState.startTime,ball.inPitch];
    pad.buttons[2].pressed=false;
    for(let i=0;i<120&&ball.inPitch;i++)step();
    draw();values.push(battingFeedback.timing);gameClock.sampled=null;
    suspendMatch();return values;
  });
  console.log(r);r[1]=+r[1].toFixed(6);assert.deepEqual(r.slice(0,4),['strong',111.25,0,true]);
  const select=p.locator('#displayOptions label').filter({hasText:'手動の振り出し'}).locator('select');
  assert.equal(await select.inputValue(),'2');
  await p.screenshot({path:'backups/stage4f4/response.jpg',quality:86});
  await select.selectOption('0');
  await p.reload();
  assert.equal(await select.inputValue(),'0');
  const k=await p.evaluate(()=>{
    startGame("practice");gameClock.sampled=10000;inputLockedUntil=0;
    window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space',key:' '}));
    return [swingState.isSwinging,swingTimeAtProgress(.56)];
  });
  console.log(k,err);k[1]=+k[1].toFixed(6);assert.deepEqual(k,[true,131.25]);assert.deepEqual(err,[]);
 }finally{await b.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
