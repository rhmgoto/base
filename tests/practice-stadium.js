"use strict";
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const root=require("node:path").resolve(__dirname,"..");
const url="http://127.0.0.1:8766/";
const modes={practice:"practiceStartButton",pitchPractice:"pitchingPracticeStartButton",homerDerby:"homeRunDerbyStartButton"};

(async()=>{
  const msg=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],{cwd:root,encoding:"utf8",windowsHide:true});
  assert(msg.includes("Game ready: "+url),msg);
  console.log(msg.trim());
  const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    const errors=[];
    page.on("pageerror",e=>{console.log(e.message);errors.push(e.message)});
    page.on("response",r=>{if(r.status()>=400)errors.push(r.url())});
    page.setDefaultTimeout(10000);
    // Isolate this test tab from any physical controllers in use.
    await page.addInitScript(()=>Object.defineProperty(navigator,"getGamepads",{value:()=>[]}));
    await page.goto(url);
    await page.evaluate(async()=>{await document.fonts.ready;audioSettings.bgm=audioSettings.soundEffects=false});
    const open=mode=>page.locator('[data-menu-mode="'+mode+'"]').click();
    const select=page.locator("#stadiumSelect");
    const parks=await select.locator("option").evaluateAll(opts=>opts.map(o=>o.value));
    assert.deepEqual(parks,["fireworks","bayside","palace"]);
    let last=await select.inputValue();
    for(const [mode,start] of Object.entries(modes)){
      for(const park of parks){
        await open(mode);
        assert.equal(await select.inputValue(),last);
        assert(await select.isVisible());
        await select.selectOption(park);
        await page.locator("#"+start).click();
        assert.deepEqual(await page.evaluate(()=>[gamePhase,gameMode,getCurrentStadium().id]),["playing",mode,park]);
        await page.evaluate(()=>{
          draw();
          if(inBayside()){
            const p=Bayside.polar(40,1),d=normalize({x:p.x-640,y:p.y-788});
            startDefensePlay(hitLabels.outfieldLiner,"hit",1.3,0,d,{driveArc:{rangeMeters:130,heightRatio:30/130,trajectory:"liner",angle:26,speedKmh:162,seconds:4.3}});
            if(!defenseState.bayLanding?.splash)throw Error(gameMode+" lost the Bayside field");
            draw();
          }
          showMenu();
        });
        last=park;
      }
      console.log(mode,parks.length,"parks");
    }
    await open("versus");
    assert(await page.locator(".lineup-stadium #stadiumSelect").isVisible());
    assert.equal(await select.inputValue(),last);
    await select.selectOption("fireworks");
    await page.locator("#menuBackButton").click();
    await open("practice");
    await page.locator("#practicePitcherControlSelect").selectOption("manual");
    assert(await page.locator("#practicePitcherTypeSelect").isDisabled());
    await page.evaluate(()=>{
      const b=stadiumSelect.getBoundingClientRect();
      Object.assign(gamepadState.menuCursors.away,{x:b.x+b.width/2,y:b.y+b.height/2,initialized:true});
      handleGamepadButtonPresses({index:0,axes:[0,0],buttons:[{},{},{pressed:true}]},"away");
    });
    assert.equal(await select.inputValue(),parks[1]);
    await page.locator("#menuBackButton").click();
    for(const [width,height] of [[1280,720],[1600,720],[390,844],[844,390],[1024,768]]){
      await page.setViewportSize({width,height});
      for(const [mode,start] of Object.entries(modes)){
        await open(mode);
        const box=await select.boundingBox(),button=await page.locator("#"+start).boundingBox();
        if(process.env.CAPTURE_PRACTICE && width===1280)await page.screenshot({path:"backups/"+mode+"-stadium.png"});
        assert(box.y>=0 && box.y+box.height<button.y && box.x>=0 && box.x+box.width<=width && button.y+button.height<=height,mode+" at "+width);
        await page.locator("#menuBackButton").click();
      }
    }
    assert.deepEqual(errors,[]);
    console.log("Stadium selection, gamepad cursor and five viewport sizes passed");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
