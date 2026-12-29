'use strict';
const assert = require('node:assert/strict');
const {chromium} = require('playwright');
const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const url = 'http://127.0.0.1:8766/';
const dir = 'backups/watch-levels/';
async function main(){
  const ready=execFileSync('powershell',['-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{windowsHide:true,encoding:'utf8'});
  assert(ready.includes('Game ready: '+url));console.log(ready.trim());
  fs.mkdirSync(dir,{recursive:true});
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});
  try {
    const p=await browser.newPage({viewport:{width:1366,height:768}});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    await p.addInitScript(()=>{
      const raf=requestAnimationFrame;
      window.requestAnimationFrame=fn=>fn.name==='gameLoop'?0:raf(fn);
    });
    await p.goto(url);
    const open=async()=>{
      await p.locator('[data-menu-mode=versus]').click();
      await p.evaluate(()=>document.fonts.ready.then(()=>true));
    };
    const mode=m=>p.selectOption('#modeSelect',m);
    const levels=()=>p.locator('.lineup-cpu select:visible').evaluateAll(els=>els.map(e=>[e.id,e.value,e.options.length]));
    await open();
    assert.deepEqual(await levels(),[['cpuLevel','3',5]]);
    await p.selectOption('#cpuLevel','4');
    await p.reload();await open();
    await mode('watch');
    assert.deepEqual(await levels(),[['awayCpuLevel','4',5],['homeCpuLevel','4',5]]);
    const padTargets=await p.evaluate(()=>{
      function step(x,y) {
        lineupUI.movePad({axes:[x,y],buttons:[]},'away');
        lineupUI.movePad({axes:[0,0],buttons:[]},'away');
      }
      step(0,-1);step(0,-1);
      const a=document.querySelector('.lineup-cpu .pad-target')?.id;
      lineupUI.pressPad('away',i=>i===2);
      step(1,0);
      const b=document.querySelector('.lineup-cpu .pad-target')?.id;
      lineupUI.pressPad('away',i=>i===2);
      return [a,b];
    });
    assert.deepEqual(padTargets,['awayCpuLevel','homeCpuLevel']);
    assert.deepEqual(await levels(),[['awayCpuLevel','5',5],['homeCpuLevel','5',5]]);
    await p.selectOption('#awayCpuLevel','1');
    await mode('versus');assert.deepEqual(await levels(),[]);
    await mode('single');assert.deepEqual(await levels(),[['cpuLevel','4',5]]);
    await p.selectOption('#cpuLevel','2');
    await p.reload();await open();await mode('watch');
    assert.deepEqual(await levels(),[['awayCpuLevel','1',5],['homeCpuLevel','5',5]]);
    for (const [width,height] of [[1366,768],[1024,768],[844,390]]){
      await p.setViewportSize({width,height});
      await p.screenshot({path:dir+width+'.png'});
    }
    for (const first of ['away','home']){
      await p.selectOption('#firstBatSelect',first);
      await p.selectOption('#inningsSelect','1');
      await p.click('#startButton');
      await p.locator('#gameCanvas').waitFor({state:'visible'});
      const result=await p.evaluate(()=>{
        audioSettings.bgm=audioSettings.soundEffects=false;
        const {away,home}=cpuAI.inspect().levels;
        const start=[gameMode,battingTeam,away.name,home.name,GameRecords.snapshot().difficulty];
        gameClock.sampled=10000;gameShow.finish(true);inputLockedUntil=0;
        const batters=new Set();
        for(let i=0;i<90000&&gamePhase!=='gameover';i++){
          batters.add(battingTeam);
          gameClock.sampled+=tickMs;update(tickMs);
        }
        draw();
        const end=[gamePhase,batters.size,GameRecords.snapshot().difficulty];
        gameClock.sampled=null;showMenu();
        return {start,end};
      });
      console.log(result);
      assert.deepEqual(result.start,['watch',first,'かんたん','最強','かんたん / 最強']);
      assert.deepEqual(result.end,['gameover',2,'かんたん / 最強']);
      if(await p.locator('[data-menu-mode=versus]').isVisible())await open();
      await mode('watch');
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
