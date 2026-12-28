"use strict";
// Run only on the project's verified server, in a disposable Chrome profile.
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process"),{chromium}=require("playwright");
const root=path.join(__dirname,".."),out=path.join(root,"backups","catch-frames");
const url="http://127.0.0.1:8766/";
const trials=[
  ["infield",190056],["outfield",79190],["fly",1987669],["running",1465015],
  ["reach",1813451],["jump",2153968],["dive",1512529],["back",39595],
  ["scoop",166299],["liner",285084],["stretch",261327],["ground",55433],["throw",1512529],
  ["pursuit",436645],["latePickup",753405],["lateThrow",1022651],["drop",682134],
  ["cutBefore",2153968],["cutAfter",2153968]
];
function replay([name,seed]) {
  let clock=gameNow()+500;
  gameClock.sampled=clock;
  startTrial(seed);
  const d=defenseState;
  const film=document.createElement("canvas"),g=film.getContext("2d");
  film.width=7*182;film.height=198;
  g.fillStyle="#0c2442";g.fillRect(0,0,film.width,film.height);
  const render=FieldMotion.render,history=[],views=new Set();
  let chased=false,actors=[],at,announcement,role,contact,pose,delta,paused=false;
  const runners=new Map(),errors=[],samples=[];
  // Measure the actual icon in field coordinates, including any canvas
  // translation added by the ball layer. Keep the camera transform out.
  const drawLayer=drawDefenseBall;
  let displayed,i;
  drawDefenseBall=()=>{
    const icon=drawBaseballIcon,inverse=ctx.getTransform().inverse();
    drawBaseballIcon=(x,y,...args)=>{
      displayed=inverse.transformPoint(ctx.getTransform().transformPoint({x,y}));
      return icon(x,y,...args);
    };
    try{return drawLayer()}finally{drawBaseballIcon=icon}
  };
  FieldMotion.render=(c,m)=>{
    const p=render(c,m);
    if(m.key?.startsWith("defense:"))actors.push({...m,pose:p});
    if(m.runner){
      const last=runners.get(m.key),dir=FieldMotion.vector(m.dir);
      if(last&&last.frame===i-1&&m.moving&&["runnerRun","runnerTurn","runnerStart","runnerReturn"].includes(m.action)){
        if((m.x-last.x)*dir.x+(m.y-last.y)*dir.y<-.2)errors.push("runner facing backwards "+m.key+" at "+i);
      }
      runners.set(m.key,{x:m.x,y:m.y,frame:i});
    }
    return p;
  };
  const near=[-11,-5,-1,0,5,11,20];
  const shot=()=>canvas.toDataURL().split(",")[1];
  let picture=null;
  for(i=1;i<750&&d.active&&gamePhase==="defense";i++){
    gameClock.sampled=clock+=tickMs;
    update(tickMs);
    if(!d.active||gamePhase!=="defense")break;
    // Deliberately cross the two render scales one tick either side of
    // the known frame-18 catch. Never override the camera during update.
    const overview=isInfieldOverviewActive;
    if(name.startsWith("cut"))isInfieldOverviewActive=()=>i<(name==="cutBefore"?17:19);
    actors=[];
    displayed=null;
    try{
      draw();
      const infield=isInfieldOverviewActive();
      views.add(infield?"infield":"field");
      if(!at&&!d.errorRecovery){
        const v=d.catchVisual;
        const h=v?.heightAtContact??getDefenseBallHeightAtPoint(0,(clock-d.startTime)/1000);
        const offset=infield?getInfieldBallDisplayHeight(h):getDefenseBallVisualHeightOffset(h,d.battedBall);
        const x=v?.fromX??ball.x,y=(v?.shadowY??ball.y)-offset;
        if(!displayed||Math.hypot(displayed.x-x,displayed.y-y)>.01)errors.push("ball left trajectory at "+i);
      }
    }
    finally{isInfieldOverviewActive=overview}
    const cam=matchView.frame;
    // Compare consecutive world positions, independent of the camera pan.
    // Include the torso: a glove reaching for a distant predicted catch can
    // drag the whole upper body away even when both feet still look steady.
    for(const m of actors){
      if(!["L","C","R"].includes(m.role))continue;
      const prev=history.at(-1)?.actors.find(a=>a.key===m.key);
      if(prev && m.height===prev.height){
        if(Math.hypot(m.x-prev.x,m.y-prev.y)>m.height*.18)errors.push("fielder jumped at "+i);
        if(Math.abs(m.pose.center-prev.pose.center)>m.height*.6)errors.push("torso jumped at "+i);
      }
      if(!d.unifiedCircleCatchComplete&&d.outfieldPursuit?.role===m.role){
        chased=true;
        if(fieldScene.attached()||d.visualCatchShown||FieldMotion.throws.includes(m.action))
          errors.push("possession while pursuing at "+i);
      }
    }
    if(at && contact!=="drop" && i-at<=1){
      const hand=fieldScene.attached(),glove=fieldScene.contact();
      if(!hand||!glove||Math.hypot(hand.x-glove.x,hand.y-glove.y)>.001)errors.push("lost ball after contact");
    }
    const n=matchEvents.banner(gameNow());
    if(n?.duration&&!d.catchVisual)errors.push("premature banner");
    const entry={actors,cam,image:document.createElement("canvas")};
    entry.image.width=canvas.width;entry.image.height=canvas.height;
    entry.image.getContext("2d").drawImage(canvas,0,0);
    history.push(entry);if(history.length>12)history.shift();
    if(!at&&name==="drop"&&d.errorRecovery?.type==="drop"){
      at=i;role=d.errorRecovery.originalRole;contact="drop";
      if(!actors.some(a=>a.role===role&&a.action==="drop"))errors.push("missing drop animation");
    }
    if(!at&&d.catchVisual){
      at=i;role=d.catchVisual.fielderRole;
      const p=fieldScene.presentation(d);
      contact=p?.action;
      const m=actors.find(a=>a.role===role);
      pose=m?.action;
      if(pose!==contact)errors.push("contact "+pose+" != "+contact);
      const glove=fieldScene.contact(),held=fieldScene.attached();
      if(!glove||!held||Math.hypot(glove.x-held.x,glove.y-held.y)>.001)errors.push("glove mismatch");
      announcement=n?.text;
      if((p?.text||null)!==(announcement||null))errors.push("banner "+announcement+" != "+p?.text);
      if(m){
        const prev=history.at(-2)?.actors.find(a=>a.role===role);
        if(prev)delta=Math.round(Math.hypot(prev.pose.glove.x-m.pose.glove.x,prev.pose.glove.y-m.pose.glove.y));
      }
      if(name==="throw"&&d.throw)near.splice(4,3,...[-2,0,3].map(n=>Math.round((d.throw.startTime-d.catchVisual.startTime)*1000/tickMs)+n));
    }
    if(!at)continue;
    if(i===at+2)picture=shot();
    if(name==="outfield" && i===at+3){
      const before=JSON.stringify(fieldScene.attached());
      lastFrameTime=clock+gameClock.offset;
      suspendMatch();
      gameClock.sampled=clock+300;
      drawDefenseView();
      if(before!==JSON.stringify(fieldScene.attached()))errors.push("pose changed during pause");
      paused=gameClock.suspended;
      resumeMatch();
      if(!paused||gameClock.suspended)errors.push("suspend/resume failed");
      gameClock.sampled=clock;
    }
    for(let j=0;j<near.length;j++){
      const off=near[j];
      if(i-at!==Math.max(0,off))continue;
      const f=history.at(-1+Math.min(0,off));
      const m=f?.actors.find(a=>a.role===role);
      if(!m){errors.push("missing frame "+off);continue}
      const c=f.cam,scale=c.scale||1,px=c.x+m.x*scale,py=c.y+m.y*scale;
      const size=scale*m.height;
      g.drawImage(f.image,px-size*.95,py-size*1.48,size*1.9,size*1.82,j*182,0,182,175);
      g.font="bold 12px sans-serif";g.fillStyle="#f5f9ff";
      g.fillText((off>0?"+":"")+Math.round(off*tickMs)+"ms   "+m.role+"  "+FieldMotion.motions[m.action],j*182+6,191,170);
      samples[j]=m.action;
    }
    if(i-at>=near.at(-1))break;
  }
  FieldMotion.render=render;
  drawDefenseBall=drawLayer;
  if(!at)errors.push("no catch");
  if(["pursuit","latePickup"].includes(name)&&!chased)errors.push("no outfield pursuit");
  if(name.startsWith("cut")&&(at!==18||views.size!==2))errors.push("missed camera cut");
  return {name,contact,role,views:[...views],delta,announcement,paused,errors,samples,frame:picture,strip:film.toDataURL().split(",")[1]};
}

async function verify(browser){
  fs.mkdirSync(out,{recursive:true});
  const page=await browser.newPage({viewport:{width:1500,height:980}});
  try{
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>{window.requestAnimationFrame=()=>0;});
    await page.goto(url);
    await page.evaluate(async()=>{await Promise.all([FieldMotion.ready,duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=false;audioSettings.bgm=false;});
    await page.addScriptTag({path:path.join(root,"tools","effects-trials.js")});
    await page.evaluate(()=>{modeSelect.value="watch";startGame("watch");gameShow.reset();draw()});
    await page.screenshot({path:path.join(out,"match.png")});
    // First visible frame on each leg, with no measured velocity yet.
    await page.evaluate(()=>{
      const {home,first,second,third}=defenseField.bases;
      const route=[home,first,second,third,home],startTime=gameNow();
      const render=FieldMotion.render,previous=gameClock.sampled;
      let actor;
      FieldMotion.render=(_,m)=>{actor=m};
      try{
        for(let i=0;i<4;i++){
          const a=route[i],b=route[i+1],x=(a.x+b.x)/2,y=(a.y+b.y)/2;
          gameClock.sampled=startTime+(i+.5)*1000;
          fieldScene.begin({startTime},{x:350-x,y:350-y,scale:1});
          actor=null;
          fieldScene.runner({x,y,route,arrivalTime:4,targetBase:"home"},"rounding");
          fieldScene.flush();
          const v=FieldMotion.vector(actor.dir);
          if((b.x-a.x)*v.x+(b.y-a.y)*v.y<=0)throw Error("wrong direction on leg "+i);
        }
      }finally{FieldMotion.render=render;gameClock.sampled=previous}
    });
    const seen=new Set();
    for(const t of trials){
      const {strip,frame,...s}=await page.evaluate(replay,t);
      console.log(s.name,s.contact,s.role,s.views.join("→"),s.delta,s.announcement||"",s.paused?"pause":"",s.errors);
      errors.push(...s.errors.map(x=>s.name+": "+x));seen.add(s.contact);
      if(frame)fs.writeFileSync(path.join(out,t[0]+".png"),Buffer.from(frame,"base64"));
      fs.writeFileSync(path.join(out,t[0]+"-strip.png"),Buffer.from(strip,"base64"));
    }
    assert.deepEqual(errors,[]);
    assert(seen.delete('drop'));
    assert.equal(seen.size,11);
    await page.evaluate(()=>{audioSettings.soundEffects=true;StadiumAudio.unlock();StadiumAudio.pause(false)});
    await page.waitForFunction(()=>StadiumAudio.context?.state==="running" && StadiumAudio.buffers.cheer?.length,
      null,{polling:50,timeout:10000});
    const cues=await page.evaluate(()=>{
      const output={};
      for(const [name,seed] of [["regular",79190],["jump",2153968],["dive",1512529],["drop",118785]]){
        startTrial(seed);
        StadiumAudio.history.length=0;
        for(let i=0;i<500;i++){
          gameClock.sampled+=tickMs;update(tickMs);
          if(defenseState.catchVisual||defenseState.errorRecovery)break;
        }
        output[name]=StadiumAudio.history.filter(h=>h.volume>0&&["fly","liner","ground","clap","cheer","dive"].includes(h.id)).map(h=>h.id);
      }
      StadiumAudio.stop();
      return output;
    });
    console.log("Web Audio",cues);
    assert.deepEqual(cues,{regular:["fly"],jump:["liner","clap","cheer"],dive:["ground","dive","clap","cheer"],drop:[]});
    return seen;
  }finally{await page.close()}
}
// A separate tab runs the unmodified animation loop at normal speed. Save the
// actual contact cut and subsequent camera, including the stadium overlay.
async function live(browser){
  const page=await browser.newPage();
  try{
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(url);
    await page.evaluate(async()=>{
      await Promise.all([FieldMotion.ready,duelMotion.ready,document.fonts.ready]);
      audioSettings.soundEffects=false;audioSettings.bgm=false;
      let seed=27194;
      Math.random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
      modeSelect.value="watch";startGame("watch");gameShow.reset();
      const images=window.cuts={};
      function capture(){
        const shot=key=>images[key]??=canvas.toDataURL().split(",")[1];
        if(gamePhase==="playing" && ball.inPitch)shot("pitch");
        if(gamePhase==="defense"){
          shot("transition");
          if(gameNow()-defenseState.startTime>185)shot("tracking");
          if(fieldScene.contact())shot("caught");
        }
        if(!images.caught)requestAnimationFrame(capture);
      }
      requestAnimationFrame(capture);
    });
    await page.waitForFunction(()=>cuts.caught&&cuts.tracking,{},{timeout:65000});
    const images=await page.evaluate(()=>cuts);
    for(const [key,image] of Object.entries(images))
      fs.writeFileSync(path.join(out,"live-"+key+".png"),Buffer.from(image,"base64"));
    assert(images.pitch&&images.transition&&images.tracking&&images.caught);
    assert.deepEqual(errors,[]);
    console.log("Normal speed:",Object.keys(images));
  }finally{await page.close()}
}
async function run(){
  const output=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],
    {cwd:root,windowsHide:true,encoding:"utf8"});
  assert(output.includes("Game ready: "+url));console.log(output.trim());
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
  try{
    await verify(browser);
    await live(browser);
  }finally{await browser.close()}
}
module.exports={verify};
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
