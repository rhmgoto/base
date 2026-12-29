"use strict";
const assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const {chromium}=require("playwright");
const url="http://127.0.0.1:8766/";
async function check(){
  const ready=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],{windowsHide:true,encoding:"utf8"});
  assert(ready.includes("Game ready: "+url));console.log(ready.trim());
  const dir="backups/stage4g1/";
  require("node:fs").mkdirSync(dir,{recursive:true});
  let state;
  for(const phase of ["settings","game"]){
    const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe"});
    try{
      const context=await browser.newContext({viewport:{width:1280,height:720},storageState:state});
      const p=await context.newPage(),errors=[];
      p.on("pageerror",e=>errors.push(e.message));
      await p.addInitScript(()=>{
        const raf=requestAnimationFrame;
        window.requestAnimationFrame=fn=>fn.name==="gameLoop"?0:raf(fn);
      });
      await p.goto(url);
      await p.locator("[data-menu-mode=versus]").click();
      await p.selectOption("#modeSelect","single");
      if(phase==="settings"){
        assert.equal(await p.inputValue("#cpuLevel"),"2");
        await p.selectOption("#cpuLevel","5");await p.selectOption("#modeSelect","watch");
        await p.selectOption("#awayCpuLevel","1");await p.selectOption("#homeCpuLevel","4");
        state=await context.storageState();
      }else{
        assert.equal(await p.inputValue("#cpuLevel"),"5");
        await p.selectOption("#modeSelect","watch");
        assert.equal(await p.inputValue("#awayCpuLevel"),"1");
        assert.equal(await p.inputValue("#homeCpuLevel"),"4");
        await p.selectOption("#modeSelect","single");
        await p.selectOption("#firstBatSelect","home");await p.click("#startButton");
        await p.locator("#gameCanvas").waitFor({state:"visible"});
        const start=await p.evaluate(()=>{
          audioSettings.bgm=audioSettings.soundEffects=false;
          gameClock.sampled=10000;gameShow.finish(true);inputLockedUntil=0;
          cpuAI.debug(true);
          if(!setPitcherReady())throw Error(message);
          startPitch("fast");
          for(let i=0;i<160;i++){
            gameClock.sampled+=tickMs;update(tickMs);
            if(ball.inPitch&&ball.y>=455)break;
          }
          draw();
          return [gameMode,isPlayerPitching(),cpuAI.inspect().swing?.d.name,ball.inPitch];
        });
        console.log(start);
        assert.deepEqual(start,["single",true,"最強",true]);
        await p.screenshot({path:dir+"single.png"});
        const result=await p.evaluate(()=>{
          for(let i=0;i<2000&&(isPitching||gamePhase==="defense");i++){gameClock.sampled+=tickMs;update(tickMs)}
          draw();
          const info=cpuAI.inspect();
          return [info.history.home.length,info.history.away.length,info.trace.map(r=>r.event),gamePhase];
        });
        console.log(result);
        assert.equal(result[0],1);assert.equal(result[1],0);
        assert(result[2].includes("打撃判断")&&result[2].includes("投球結果"));
      }
      assert.deepEqual(errors,[]);
    }finally{await browser.close()}
  }
}
check().catch(e=>{console.error(e);process.exitCode=1});
