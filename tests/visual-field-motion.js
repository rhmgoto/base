"use strict";
// Browser verification (requires Playwright). Never connect to a player's
// browser or another port. Existing infield/scenario fixtures run in isolated
// pages via the same HTTP entry point, including the two new script tags.
const fs=require("node:fs");
const path=require("node:path");
const assert=require("node:assert/strict");
const {execFileSync}=require("node:child_process");
const {chromium}=require("playwright");
const root=path.join(__dirname,"..");
const out=path.join(root,"backups","field-motion");
const url="http://127.0.0.1:8766/";
const screens={
  infield:["throw","catch","tag","out","rundown","grounder","fly-return","relay",
    "steal-catch","steal-throw","steal-out","steal-return","steal-chase"],
  scenario:["settings","play","manual-input","waiting","ready","audit"]
};

async function fixtures(browser) {
  const observed=new Set();
  for(const [group,phases] of Object.entries(screens)) {
    const js=fs.readFileSync(path.join(__dirname,"visual-"+group+".js"),"utf8");
    // Extract the standalone load hook only, not its file:// launcher.
    const body=js.match(/const setup\s*=\s*`([\s\S]+?)`;/)[1];
    for(const phase of phases) {
      const page=await browser.newPage({viewport:{width:1500,height:1100}});
      const errors=[];
      page.on("pageerror",e=>errors.push(e.message));
      await page.addInitScript({content:`
        window.requestAnimationFrame=()=>0;
        window.observed=[];
        window.addEventListener("load",()=>{
          const drawActor=FieldMotion.render;
          FieldMotion.render=(g,m)=>{observed.push(m.action);return drawActor(g,m);};
        });
      `+body
        .replaceAll("location.hash.slice(1)",JSON.stringify(phase))});
      await page.goto(url);
      const key=group==="infield"?"visualCheck":"scenarioReady";
      await page.waitForFunction(([k,v])=>document.body.dataset[k]===v,[key,phase],
        {timeout:6500,polling:80}).catch(()=>assert.fail(phase+" "+errors.join(" ")));
      assert.deepEqual(errors,[]);
      for(const action of await page.evaluate(()=>window.observed))observed.add(action);
      await page.screenshot({path:path.join(out,phase+".png")});
      await page.close();
      console.log("Checked",phase);
    }
  }
  return observed;
}

// Test clock, seeded randomness and render probes exist only inside this
// disposable page. Compare the same inputs with and without the draw calls.
function series(paint) {
  const now=performance.now.bind(performance);
  let clock=10000,seed=112;
  Object.defineProperty(performance,"now",{value:()=>clock});
  Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  modeSelect.value="versus";startGame("versus");gameMode="versus";resetBall();
  const samples=[],actions=new Set(),runDirections=new Set(),results=[],images={},errors=[];
  const render=FieldMotion.render,icon=drawBaseballIcon;
  let poses=[],balls=[];
  FieldMotion.render=(g,m)=>{
    const pose=render(g,m);
    poses.push({...m,pose});
    actions.add(m.action);
    if(m.action==="run")runDirections.add(m.dir);
    return pose;
  };
  drawBaseballIcon=(x,y,...rest)=>{
    balls.push({x,y});icon(x,y,...rest);
  };
  const picture=name=>{if(paint) images[name]=canvas.toDataURL().split(",")[1];};
  const specs=[
    ["short","grounder",-.79,.65,0,false],
    ["second","lineEdgeGrounder",.632,.65,0,false],
    ["manual","grounder",-.56,.5,0,false],
    ["loaded","grounder",-.56,.5,0,true],
    ["popup","popup",0,.55,0,true],
    ["pickup","fly",.4,.92,.74,true],
    ["dive","fly",.17,.35,.72,true],
    ["drop","fly",0,.93,.8,true],
    ["misplay","grounder",-.37,1.3,0,true],
    ["liner","outfieldLiner",-.68,.64,.35,true],
    ["long","lineEdgeGrounder",-.79,1.1,0,false],
    ["home","fly",.25,.72,0,true],
    ["homer","HR",.25,2.9,1.2,true],
    ["foul","foul",2.2,.58,0,false],
    ["reverse","grounder",-.79,.65,0,false],
    // These seeds cause infrequent actions through the original catch logic.
    ["direct","outfieldLiner",-.414,.952,.401,true,9024],
    ["reach","outfieldLiner",-.26,.45,.66,true,781691],
    ["running","fly",-.702,.965,.504,true,9017],
    ["line","outfieldLiner",-.718,.434,.648,true,9066],
    ["jump","outfieldLiner",-.795,.832,.725,true,9009],
    ["fumble","grounder",-.701,1.151,0,true,9397],
    ["toss","hardGrounder",-.21,.84,0,true,4914],
    ["shortLine","outfieldLiner",-.181,.576,.789,true,9069],
    ["miss","outfieldLiner",-.796,.554,.78,true,998049],
    ["high","frontDrop",-.35,.92,.78,true,32089],
    // Reuse the old trajectories. These names describe historical fixtures.
    ["highLiner","outfieldLiner",-.438,.45,.53,true,781691]
  ];
  for(const [title,type,dx,power,ratio,loaded,playSeed=112] of specs) {
    clock+=20000;gamePhase="playing";resetBall();bases=createEmptyBases();
    if(title==="reverse") {
      changeSide();
      if(paint){draw();picture("change-side");}
    }
    defenseControlMode[fieldingTeam()]=title==="manual"?"manual":"auto";
    if(loaded)for(const base of ["first","second","third"]){
      bases[base]=makeBaseRunner({...activeBatter,id:base+"-test",name:base,run:base==="first"?7:9});
    }
    seed=playSeed;
    const dir=normalize({x:dx,y:-1});
    if(type==="foul")startFoulBallPlay(hitLabels.foul,power,0,dir);
    else startDefensePlay(type==="HR"?superDeepDriveLabel:hitLabels[type],"hit",power,0,dir,
      ratio?{unifiedDistanceRatio:ratio}:null);
    const play=defenseState,seen=new Set();
    let manual=false,transition=0,lastCam=null;
    const strip=document.createElement("canvas");strip.width=6*280;strip.height=250;
    const film=strip.getContext("2d");
    let cell=0;
    for(let i=0;i<580 && gamePhase==="defense" && play.active;i++){
      clock=play.startTime+i*1000/60;
      updateDefensePlay(clock);
      if(title==="manual" && play.throw?.manualWait && play.unifiedCircleCatchComplete &&
          i/60>play.outcome.fieldingTime+getAutoThrowSetSeconds(play.chosenFielder,play.outcome)+.05) {
        handleDefenseThrowCommand("first");
        if(Math.abs(play.throw.startTime-i/60)>1e-6)errors.push("delayed manual input");
        manual=true;
      }
      if(!paint || gamePhase!=="defense" || !play.active)continue;
      const cam=getDefenseCameraOffset(),previous=seed;
      const camKey=cam.scale?"infield":"field";
      if(lastCam&&lastCam!==camKey)transition++;
      lastCam=camKey;
      poses=[];balls=[];
      const before=now();
      draw();
      samples.push([title,camKey,now()-before,poses.length]);
      if(i<=1 && ["short","second","popup"].includes(title)) {
        for(const role of ["P","2B","SS"]) {
          const player=poses.find(m=>m.key==="defense:"+role);
          if(!player?.moving || player.action!=="run")errors.push(title+" delayed "+role+" at frame "+i);
        }
      }
      if(seed!==previous)errors.push(title+" render consumed a game random number");
      if(poses.some(m=>!m.pose||!Number.isFinite(m.pose.hand.x+m.pose.glove.y)))errors.push("invalid pose "+title);
      if(play.throw?.manualWait && poses.some(m=>FieldMotion.throws.includes(m.action)))errors.push("early throw");
      if(title==="short"&&poses.some(m=>m.key==="batter"&&m.action==="runnerSlide"))errors.push("slide at first");
      if(fieldScene.attached()) {
        const q=fieldScene.attached();
        const count=balls.filter(b=>Math.hypot(b.x-q.x,b.y-q.y)<.001).length;
        if(count!==1)errors.push(title+" hand-ball mismatch at "+i);
      }
      const role=play.errorRecovery?.originalRole??play.chosenFielder?.role;
      const active=poses.find(m=>m.key==="defense:"+role);
      const receiver=poses.find(m=>m.key==="base:"+play.throw?.targetBase);
      for(const m of poses) {
        if(seen.has(m.action))continue;
        seen.add(m.action);
        if(["throw","longThrow","receive","runnerSlide","diveCatch","jumpCatch","fumble","drop",
          "toss","reachCatch","flyCatch","misplay","missDive"].includes(m.action))
          picture(title+"-"+m.action);
      }
      if(i===41 || title==="homer"&&i===175)picture(title);
      const contact=play.catchVisual?.startTime;
      const end=play.throw?.endTime;
      const onset=play.errorRecovery?.startTime??contact;
      const isThrow=["short","second","long","manual","loaded","home","reverse","toss"].includes(title);
      const key=isThrow?play.throw?.startTime:onset;
      if(!Number.isFinite(key))continue;
      const milestones=isThrow ? [key-.32,key-.145,key-.05,key,key+.074,end] :
        [key,key+.05,key+.1,key+.17,key+.28,key+.43];
      if(cell>=6 || i/60+.0001<milestones[cell])continue;
      const m=cell===5&&isThrow?receiver:active;
      if(!m)continue;
      const left=cell*280;
      const sx=cam.x+m.x*(cam.scale||1),sy=cam.y+m.y*(cam.scale||1);
      film.drawImage(canvas,sx-140,sy-171,280,250,left,0,280,250);
      film.fillStyle="rgba(12,27,42,.9)";film.fillRect(left,226,280,24);
      film.fillStyle="white";film.font="bold 13px sans-serif";
      film.fillText((i/60).toFixed(3)+"s   "+(m.role||"")+"   "+FieldMotion.motions[m.action],left+10,243);
      if(cell===3 || cell===0 && !isThrow) picture(title+"-contact");
      cell++;
    }
    if(paint && cell) images[title+"-frames"]=strip.toDataURL().split(",")[1];
    if(title==="manual"&&!manual)errors.push("manual throw not exercised");
    const expected={direct:"groundCatch",reach:"reachCatch",line:"linerCatch",highLiner:"diveCatch",misplay:"misplay",toss:"toss",
      popup:"overheadCatch",high:"diveCatch",miss:"missDive",jump:"jumpCatch",running:"runningCatch",dive:"scoopCatch",
      drop:"drop",fumble:"fumble",loaded:"runnerSlide",liner:"diveCatch"};
    if(title==="liner" && (play.outcome.kind!=="out" || fieldScene.presentation(play)?.action!=="diveCatch"))
      errors.push("expected a low diving catch in the outfield");
    if(paint && expected[title] && !seen.has(expected[title]))errors.push(title+" did not show "+expected[title]);
    results.push({title,team:battingTeam,kind:play.outcome.kind,throwTo:play.throw?.targetBase,
      start:play.throw?.startTime,end:play.throw?.endTime,catch:play.catchVisual?.startTime,
      runner:play.runner?.arrivalTime,outs:count.outs,score:[scores.away,scores.home],seed});
    if(paint && transition)console.log(title,transition,"camera switches");
  }
  if(paint){
    endGame();
    if(pendingGameEnd) { clock=pendingGameEnd.readyAt;updatePendingGameEnd(clock); }
    if(gamePhase!=="gameover")errors.push("missing game over");
    draw();picture("game-over");
    // The sprint is also used by the scoring runner in the stadium cutscene.
    // Exercise its renderer on this disposable page after capturing game results.
    gameShow.start("hr",{team:battingTeam,hr:true,title:"ソロホームラン",runs:1});
    poses=[];
    for(let frame=0;frame<10;frame++)gameShow.tick(80);
    if(!poses.some(m=>m.action==="sprint"&&m.runner&&m.moving))errors.push("missing HR sprint");
    gameShow.reset();
  }
  return {samples,images,actions:[...actions],runDirections:[...runDirections].sort(),results,errors};
}

async function run() {
  const message=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],
    {cwd:root,windowsHide:true,encoding:"utf8"});
  assert(message.includes("Game ready: "+url));
  console.log(message.trim());
  fs.mkdirSync(out,{recursive:true});
  const executablePath=process.argv.slice(2).find(arg=>!arg.startsWith("--"))||"C:/Program Files/Google/Chrome/Application/chrome.exe";
  const browser=await chromium.launch({executablePath,headless:true});
  try {
    const page=await browser.newPage();
    page.on("console",msg=>{if(msg.type()==="log")console.log(msg.text());});
    page.on("pageerror",e=>{throw e;});
    await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
    const execute=async paint=>{
      await page.goto(url);
      await page.evaluate(async()=>{await FieldMotion.ready;await duelMotion.ready;await document.fonts.ready;});
      return page.evaluate(series,paint);
    };
    const ref=await execute(false);
    const result=await execute(true);
    for(const [name,image] of Object.entries(result.images))
      fs.writeFileSync(path.join(out,name+".png"),Buffer.from(image,"base64"));
    const stats=arr=>{
      const ms=arr.map(row=>row[2]).sort((a,b)=>a-b);
      return {frames:ms.length,median:ms[Math.floor(ms.length*.5)],p95:ms[Math.floor(ms.length*.95)],
        over16ms:ms.filter(n=>n>1000/60).length};
    };
    const perf={total:stats(result.samples),loaded:stats(result.samples.filter(r=>r[0]==="loaded")),
      outfield:stats(result.samples.filter(r=>r[1]==="field"))};
    const report={version:browser.version(),perf,actions:result.actions,runDirections:result.runDirections,
      results:result.results,errors:result.errors};
    const available=await page.evaluate(()=>Object.keys(FieldMotion.motions));
    console.log(JSON.stringify(report,null,2));
    fs.writeFileSync(path.join(out,"report.json"),JSON.stringify(report,null,2));
    assert.deepEqual(result.errors.slice(0,5),[]);
    assert.deepEqual(result.results,ref.results);
    console.log("With and without drawing:",ref.results.length,"identical outcomes and clocks");
    await page.close();
    if(!process.argv.includes("--series-only")) {
      const observed=await fixtures(browser);
      const contacts=await require("./visual-catches").verify(browser);
      const all=new Set([...result.actions,...observed,...contacts]);
      assert.deepEqual(available.filter(name=>!all.has(name)),[],"missing field motion");
      assert.deepEqual(result.runDirections,[0,1,2,3,4,5,6,7]);
      console.log("In game:",all.size,"motion types, all eight running directions");
    }
  } finally {await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
