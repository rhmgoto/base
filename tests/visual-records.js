"use strict";
// Always use a new, disposable browser context. Never connect to a player profile.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const {chromium}=require("playwright");
const url="http://127.0.0.1:8766/",root=path.join(__dirname,"..");
const out=path.join(root,process.argv.includes("--publish")?"docs/records":"backups/quality-1/records");
async function setup(){
  await Promise.allSettled([FieldMotion.ready,duelMotion.ready,document.fonts.ready]);
  audioSettings.bgm=audioSettings.soundEffects=false;StadiumAudio.prefs.master=0;
  // Drive simulation by fixed ticks. Keep the real DOM, events, rendering and storage.
  gameLoop=()=>{};advanceGameFrame=()=>{};
  await new Promise(resolve=>requestAnimationFrame(resolve));
  const click=(q,n=0)=>{const node=matchReport.root.querySelectorAll(q)[n];if(!node)throw Error("no "+q);node.click()};
  const snap=()=>ReportViews.decorate(gameRecords.snapshot());
  function begin(n=21,innings=3){
    if(gameClock.suspended)resumeMatch();
    Math.random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
    modeSelect.value="watch";inningsSelect.value=String(innings);firstBatSelect.value="away";
    awayPresetSelect.value="tigers";homePresetSelect.value="dodgers";
    cpuAI.configure({away:2,home:2});
    gameClock.sampled=1000;startGame("watch");gameShow.reset();matchReport.resetInfo();
  }
  function ticks(stop){
    let t=0;
    while(gamePhase!=="gameover"&&!stop()){
      if(++t>260000)throw Error("timeout");
      if(gameShow.active)gameShow.reset();
      gameClock.sampled+=tickMs;
      update(tickMs);
    }
    gameShow.reset();lastFrameTime=gameClock.sampled+gameClock.offset;
  }
  function run(n=21,innings=3,sub=false){
    begin(n,innings);
    if(sub){
      const bench=getAllHitters().filter(p=>!selected.away.batters.some(b=>b.player.id===p.id)&&p.cost>0);
      const [runner,hitter]=bench;
      selected.away.bench=[{role:"bench1",player:runner},{role:"bench2",player:hitter}];
      declareIntentionalWalk();substituteRunner("away","first",runner);substituteCurrentBatter("away",hitter);
    }
    ticks(()=>false);return snap();
  }
  let fixed;
  function final(){
    if(!fixed||gamePhase!=="gameover"||gameRecords.snapshot()?.id!==fixed.id)fixed=run();
    matchReport.open();return fixed;
  }
  const tab=n=>click('.recordTabs button',n);
  const mode=n=>click('.recordBody [data-do=mode]',n);
  const row=n=>click('[data-row]',n);
  async function show(i){

    if(i<=8){
      begin();
      if(i>1){
        if(i===4)ticks(()=>scores.away>0&&gamePhase==="playing"&&!ball.active&&!!matchReport.liveInfo()?.toast);
        else ticks(()=>inning>=(i===3?3:2)&&half==="top"&&battingTeam==="away"&&!ball.active&&gamePhase==="playing"&&gameRecords.snapshot().players.find(p=>p.id===activeBatter.id&&p.team===battingTeam).bat.plateAppearances);
      }
      draw();gameClock.sampled+=235;lastFrameTime=gameClock.sampled+gameClock.offset;draw();
      if(i>4){suspendMatch();if(i>5){byId(i===8?"pauseRecords":"pauseRanking").click();if(i===7)row(0);if(i===8)tab(1)}}
    }else if(i===12){
      run(21,3,true);matchReport.open(1);
    }else if(i===35){
      run(3,9);matchReport.open(1)
    }else{
      if(gameClock.suspended)resumeMatch();
      final();
      if([10,11,31,32,36,37].includes(i)){tab(1);if(i===11)mode(1);if(i>=36){row(0);if(i===37)row(0)}}
      if(i>=13&&i<=15){tab(2);click('.clubName button');if(i>13){row(0);if(i===15){click('[data-do=personal]',4);click('[data-do=plot]',1)}}}
      if(i===16||i===17){tab(3);if(i===17)mode(1)}
      if(i>=18&&i<=22||i===34){tab(4);if(i===19)mode(3);if(i===20)mode(8);if(i===21||i===22){row(0);if(i===22)click('[data-do=personal]',1)}}
      if(i>=23&&i<=25){tab(5);mode(i-23)}
      if(i===26)mode(1);

    }
  }
  window.recordFixture={show,run};
}
async function test(){
  const msg=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],
    {cwd:root,windowsHide:true,encoding:"utf8"});
  assert(msg.includes("Game ready: "+url)); console.log(msg.trim());
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
  try{
    const errors=[],ctx=await browser.newContext({viewport:{width:1280,height:720}});
    const page=await ctx.newPage();
    page.on("pageerror",e=>errors.push(String(e)));page.setDefaultTimeout(8000);
    await page.goto(url);await page.evaluate(setup);
    await page.locator("#openRecords").click();
    await page.getByText("まだ試合記録がありません").waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#matchReport").waitFor({state:"hidden"});
    const key=k=>page.keyboard.press(k),visible=sel=>page.locator(sel).first().isVisible();
    const snap=async i=>{
      await page.evaluate(()=>new Promise(res=>requestAnimationFrame(()=>requestAnimationFrame(()=>res()))));
      const state=await page.evaluate(()=>{
        const el=document.querySelector("#matchReport");
        return {text:el.innerText,grid:[...el.querySelectorAll(".gridScroll,.curve,.paper")].filter(e=>e.clientWidth).map(e=>[e.clientWidth,e.scrollWidth,e.clientHeight,e.scrollHeight])};
      });
      assert(!/undefined|NaN|Infinity/.test(state.text),i);
      if([10,31,32].includes(i)){
        const [w,sw,h,sh]=state.grid[0];
        assert(sw<=w+1&&sh<=h+1,"3 inning book should fit "+i+" "+state.grid);
      }
      assert.deepEqual(errors,[]);
      await page.screenshot({type:"jpeg",quality:93,path:path.join(out,String(i).padStart(2,"0")+".jpg")});
      console.log("screen",i,JSON.stringify(state.grid));
    };
    const frozen=()=>page.evaluate(()=>JSON.stringify([gameClock.frozenAt,ball.x,ball.y,ball.active,inning,half,battingTeam,scores,gameRecords.snapshot()]));
    for(const i of [...Array.from({length:26},(_,j)=>1+j),31,32,33,34,35,36,37]){
      const width=({31:1366,32:1920,33:1366,34:1920})[i]||1280;
      await page.setViewportSize({width,height:Math.floor(width*9/16)});
      await page.evaluate(n=>recordFixture.show(n),i);
      if(i===9)await page.getByText("試合記録を保存しました").waitFor();
      await snap(i);
      if(i===5){
        const before=await frozen();
        await page.locator("#pauseRanking").click();
        await key("Enter");assert(await visible(".paper"));
        await key("Escape");
        for(let j=0;j<6;j++)await key("e");
        await page.evaluate(()=>{for(let k=0;k<500;k++)update(tickMs)});
        await key("Escape");assert(await visible("#suspendedMatch"));
        assert.equal(await frozen(),before);
        // Check the physical A/B mapping, up (shares PAUSE), and edge-triggered input.
        const check=await page.evaluate(()=>{
          const pad={index:0,connected:true,axes:[0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0}))};
          const read=navigator.getGamepads;
          navigator.getGamepads=()=>[pad];
          try {
            gameShow.pad();
            function tap(n){
              pad.buttons[n]={pressed:true,value:1};
              matchReport.pausePad();matchReport.pausePad();
              pad.buttons[n]={pressed:false,value:0};matchReport.pausePad();
            }
            tap(3);tap(13);
            const pos=()=>Array.from(document.querySelectorAll("#recordPanel [data-row]")).findIndex(e=>e.classList.contains("selected"));
            const next=pos();tap(12);const prev=pos();tap(2);
            const personal=!!document.querySelector(".bio");tap(1);tap(1);
            return [next,prev,personal,gameClock.suspended,!matchReport.active];
          }finally{navigator.getGamepads=read}
        });
        assert.deepEqual(check,[1,0,true,true,true]);
        assert.equal(await frozen(),before);
        await page.locator("#resumeMatchButton").click();
        assert(await page.evaluate(()=>!gameClock.suspended&&!matchReport.active));
      }
      if(i===15){
        await page.locator('select[data-filter="scale"]').selectOption("full");
        await page.locator('select[data-filter="type"]').selectOption({index:1});
        await key("x");assert(await visible(".zone circle"));
      }
      if(i===25){
        const club=()=>page.locator(".clubName").innerText();
        const was=await club();await key("y");assert.notEqual(await club(),was);
        const last=await page.locator(".pointDetail").innerText();
        await key("ArrowLeft");assert.notEqual(last,await page.locator(".pointDetail").innerText());
      }
    }
    // Exercise confirmation cancellation, then an actual rematch with a fresh id.
    const original=await page.evaluate(()=>gameRecords.snapshot().id);
    await page.locator(".recordTabs button").first().click();
    await page.locator("[data-do=leave]").first().click();
    await key("Escape");
    assert(await visible(".recap"));
    await page.locator("[data-do=leave]").first().click();
    await key("ArrowRight");await key("Enter");
    assert(await page.evaluate(id=>!matchReport.active&&gameRecords.snapshot().id!==id,original));
    // Include several additional real CPU fixtures in the archive.
    await page.evaluate(()=>{for(const seed of [13,26,4])recordFixture.run(seed)});
    await page.waitForFunction(async()=>CareerStats.parseBackup(await CareerStats.backup()).length>=6);
    const data=await page.evaluate(()=>CareerStats.backup());
    await page.reload(); await page.evaluate(setup);
    assert.deepEqual(await page.evaluate(async backup=>{
      const n=CareerStats.parseBackup(backup).length,dup=await CareerStats.restore(backup);
      const list=CareerStats.parseBackup(await CareerStats.backup());
      return [n===list.length,dup.added,dup.skipped===n,CareerStats.aggregate(list).length>0];
    },data),[true,0,true,true]);
    await page.locator("#openRecords").click();
    await page.locator(".career [data-open]").first().waitFor();
    await snap(27);await page.locator(".career [data-open]").first().click();
    await page.locator(".recap").waitFor();await snap(28);await key("Escape");
    for(const [i,tab] of [[29,1],[30,4]]){
      await page.locator('.career [data-tab="'+tab+'"]').click();await snap(i);
    }
    await key("Escape");assert.deepEqual(errors,[]);
    console.log("PASS: 37 views, keyboard and pad, freeze/resume, reload, JSON and duplicate check.");
  }finally{await browser.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1});
