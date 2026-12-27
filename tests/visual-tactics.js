"use strict";
// Browser replay on the verified local game. No remote profile, fixture outcomes or save imports.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const {chromium}=require("playwright");
const root=path.join(__dirname,".."),url="http://127.0.0.1:8766/";
const out=path.join(root,process.argv.includes("--publish")?"docs/tactics":"backups/quality-1/tactics");

async function setup(){
  await Promise.allSettled([FieldMotion.ready,duelMotion.ready,document.fonts.ready]);
  audioSettings.bgm=audioSettings.soundEffects=false;StadiumAudio.prefs.master=0;
  gameLoop=()=>{};advanceGameFrame=()=>{};
  await new Promise(resolve=>requestAnimationFrame(resolve));
  const names=["tigers","dodgers","dendos","allstar","samurai"];
  let n,trial,captured={},pictures=[];
  const random=()=>((n=(Math.imul(n,1664525)+1013904223)>>>0)/4294967296);
  function begin(i,scene="watch"){
    n=820000+i;trial={seed:n,scene};
    Math.random=random;
    gameClock.sampled=1000;modeSelect.value="watch";inningsSelect.value="3";firstBatSelect.value=i%2?"home":"away";
    awayPresetSelect.value=names[(i+Math.floor(i/5))%5];homePresetSelect.value=names[(i+Math.floor(i/3))%5];
    applyTeamPresetMenuSelection("away",awayPresetSelect.value);applyTeamPresetMenuSelection("home",homePresetSelect.value);
    cpuAI.configure(scene==="watch"?{away:1+i%5,home:1+Math.floor(i/5)%5}:{away:5,home:5});
    startGame("watch");gameShow.reset();matchReport.resetInfo();cpuAI.debug(true);
    if(scene!=="watch"){
      const team=selected[battingTeam],man=(j,run)=>makeBaseRunner({...team.batters[j].player,run});
      inning=3;
      if(scene!=="squeeze")bases.first=man(3,scene==="pair"?9:scene==="delay"?10:7);
      if(scene==="pair")bases.second=man(4,10);
      if(scene==="squeeze"||scene==="home"||scene==="rundown")bases.third=man(5,10);
      const catcher=selected[fieldingTeam()].batters.find(b=>b.role==="CA");
      catcher.player={...catcher.player,arm:5};
    }
  }
  function shot(name,info={}){
    if(captured[name])return;
    const seed=n;
    lastFrameTime=gameClock.sampled+gameClock.offset;draw();
    const image=canvas.toDataURL("image/jpeg",.87).split(",")[1];
    n=seed;
    const a=cpuAI.batPlan(),s=stealState;
    const meta={...trial,inning,half,t:Math.round(gameNow()),method:a?.method,order:cpuAI.order()?.kind,
      swing:swingState.type,stance:isBuntStanceActive(),runners:s.active?(s.partner?2:1):0,steal:s.active?{base:s.startBase,age:(gameNow()-s.startTime)/1000,arrival:s.arrivalTime,cut:s.cutAt}:undefined,...info};
    captured[name]=meta;pictures.push({name,meta,image});
  }
  function tick(){
    if(gameShow.active)gameShow.reset();
    gameClock.sampled+=tickMs;update(tickMs);
    const s=stealState,p=defenseState;
    if(gamePhase==="playing"){
      if(hitEffect.active&&hitEffect.text?.startsWith("申告敬遠")){
        const age=gameNow()-hitEffect.startTime;
        if(age>80)shot("walk-start");
        if(age>640)shot("walk-end");
      }
      const duel=computerPitchPlan?.decision?.duel;
      if(duel&&ball.inPitch)shot(duel.policy);
      const a=cpuAI.batPlan(),order=cpuAI.order()?.kind,age=gameNow()-pitcher.windupTime;
      if(a&&isPitching&&swingState.isSwinging&&gameNow()-swingState.startTime>=(a.method==="buster"?25:75)&&a.swing!=="bunt")shot(a.method);
      if(a&&isBuntStanceActive()&&age>640)shot(a.method+"-show");
      if(a&&a.method==="buster"&&!isBuntStanceActive()&&!ball.inPitch&&age>730)shot("release");
      if(a&&a.swing==="bunt"&&ball.inPitch&&ball.y>field.plateY-165)shot(a.method);
      if(ball.inPitch&&Math.abs(ball.curvePower)>.28&&ball.y>field.plateY-230)shot("curve",{curve:ball.curvePower});
      if(s.active&&!s.plateReached&&ball.inPitch&&ball.y>field.plateY-160&&order!=="normal")
        shot(order+"-start");
      if(order==="safetySqueeze"&&ball.inPitch&&ball.y>field.plateY-160&&isBuntStanceActive())shot("safetySqueeze");
      if(s.active&&s.throw?.active){
        if(s.throw.relayHome)shot("relay",{role:s.throw.role});
        else if(s.partner){
          const elapsed=(gameNow()-s.startTime)/1000;
          if(s.partner.targetBase==="home"){
            if(elapsed>s.partner.offset+.21)shot("double-home");
          }else shot("double-pair");
        }
        else if(s.order==="steal")shot("steal");
      }
    }
    if(gamePhase==="defense"){
      for(const r of [p.runner,...p.baseRunners]){
        if(!r||r.isOut)continue;
        const info={from:r.startBase,to:r.targetBase};
        if(r.readingFly&&r.explicitFlyDeparture&&r.running===false)shot("halfway",info);
        if(r.flyReturnRequired&&r.running)shot("back",info);
        if(r.tagUp&&r.running)shot("tag",info);
        if(r.retreatBase&&r.targetBase!==r.retreatBase&&!r.aborted&&r.running)shot("extra",info);
        if(r.cpuExtraTo&&r.running)shot("advance",info);
      }
      if(p.rundown?.moving&&p.baseRunners.some(r=>r.targetBase==="third"&&r.running))shot("rundown");
    }
  }
  function watch(i){
    begin(i);
    for(let t=0;gamePhase!=="gameover";t++){
      if(t>300000)throw Error(JSON.stringify({timeout:i,gamePhase,gameMode,inning,half,count,scores,message,
        pitch:!!pendingPitch,isPitching,pitcherReady,deadline:autoPitchTimer,locked:inputLockedUntil,now:gameNow(),
        active:ball.active,steal:stealState.active,defense:defenseState.active,resolved:defenseState.resolved,
        pending:!!pendingGameEnd,suspended:gameClock.suspended,last:cpuAI.inspect().trace.at(-1)?.event}));
      tick();
    }
    gameShow.reset();return pictures.splice(0);
  }
  function situational(scene,need){
    for(let j=0;j<350&&!captured[need];j++){
      begin(3000+j,scene);
      for(let f=0;f<640;f++){
        tick();
        if((captured[need]&&(scene!=="home"||captured.relay))||gamePhase==="gameover"||gamePhase==="defense"||
          (cpuAI.order()&&cpuAI.order().kind!==({pair:"double",home:"double",delay:"delayed",squeeze:"squeeze"})[scene]))break;
      }
    }
    return pictures.splice(0);
  }
  function rundown(seed){
    cpuAI.configure({away:3,home:3});
    n=seed;trial={seed:n,scene:"single-pickoff"};
    awayPresetSelect.value=names[seed%5];
    homePresetSelect.value=names[Math.floor(seed/5)%5];
    for(const [team,menu] of [["away",awayPresetSelect],["home",homePresetSelect]])
      applyTeamPresetMenuSelection(team,menu.value);
    firstBatSelect.value="home";modeSelect.value="single";gameClock.sampled=1000;
    startGame("single");gameShow.reset();matchReport.resetInfo();cpuAI.debug(true);
    playerTeam="away";defenseControlMode.away="manual";
    const b=selected.home.batters;
    bases.first=makeBaseRunner(b[2].player);
    bases.second=makeBaseRunner({...b[1].player,run:10});
    gameClock.sampled+=2500;
    if(!pitcherReady)setPitcherReady();
    // Recreate a runner already returning when the pitcher throws behind him.
    const f=defenseField.bases.first,q=defenseField.bases.second;
    stealState={...createStealState(),active:true,returning:true,startBase:"first",targetBase:"first",
      runner:{...bases.first,x:lerp(f.x,q.x,.66),y:lerp(f.y,q.y,.66)}};
    if(!startPickoff("first"))throw Error("pickoff unavailable");
    for(let j=0;j<300&&gamePhase==="defense";j++){
      if(defenseState.heldBallBase==="first"&&!defenseState.rundown?.moving)handleRundownCommand("second");
      tick();if(captured.rundown)break;
    }
    return pictures.splice(0);
  }
  window.tacticsReplay={watch,situational,rundown,captured};
}
async function run(){
  const msg=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],
    {cwd:root,windowsHide:true,encoding:"utf8"});
  assert(msg.includes("Game ready: "+url));console.log(msg.trim());
  fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[],meta={};
    page.on("pageerror",e=>errors.push(String(e)));page.setDefaultTimeout(10000);
    await page.goto(url);await page.evaluate(setup);
    const save=rows=>{
      for(const {name,image,meta:m} of rows){
        fs.writeFileSync(path.join(out,name+".jpg"),Buffer.from(image,"base64"));meta[name]=m;
        console.log(name,m.seed,m.scene);
      }
    };
    const main=["full","normal","half","ground","fly","sacrifice","safety","buster","release","hitRun-start","curve","halfway","tag","extra","steal"];
    const catalog=path.join(root,"docs/tactics-data/after.json");
    const seeds=fs.existsSync(catalog)?Object.values(JSON.parse(fs.readFileSync(catalog,"utf8")).examples):[];
    const streak=process.argv.includes("--streak");
    main.push("walk-start","walk-end","敬遠気味","積極勝負","通常勝負","慎重勝負","ボール球勝負");
    const order=new Set([54,138,115,74,116,114,8,12,...(streak?[]:[40]),...seeds,0,1,5,35,22,64,65,...Array.from({length:185},(_,j)=>j)]);
    let games=0;
    for(const i of order){
      save(await page.evaluate(i=>tacticsReplay.watch(i),i));
      games++;
      if(streak&&games<60)continue;
      if(main.every(k=>meta[k])&&meta["squeeze-start"]&&meta["double-pair"]&&meta["safetySqueeze"])break;
    }
    console.log("Full games",games);
    for(const [scene,key] of Object.entries({home:"double-home",pair:"double-pair",delay:"delayed-start",squeeze:"squeeze-start"}))
      if(!meta[key])save(await page.evaluate(pair=>tacticsReplay.situational(...pair),[scene,key]));
    for(let seed=829601;seed<829641&&!meta.rundown;seed++)
      save(await page.evaluate(seed=>tacticsReplay.rundown(seed),seed));
    save(await page.evaluate(()=>tacticsReplay.watch(0)));
    await page.evaluate(()=>matchReport.open());
    for(const [tab,key] of [[1,"bat"],[2,"pitch"]]){
      await page.locator(".recordTabs button").nth(tab).click();
      await page.locator("[data-row]").first().click();
      await page.locator("[data-do=personal]").last().click();
      await page.locator(".paper.tactics").waitFor();
      await page.screenshot({path:path.join(out,key+".jpg"),quality:91});
      await page.keyboard.press("Escape");
    }
    fs.writeFileSync(path.join(out,"shots.json"),JSON.stringify(meta,null,2)+"\n");
    main.push("double-home","double-pair","rundown","delayed-start","squeeze-start");
    console.log("missing",main.filter(k=>!meta[k]));
    assert.deepEqual(errors,[]);
    assert.deepEqual(main.filter(k=>!meta[k]),[]);
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
