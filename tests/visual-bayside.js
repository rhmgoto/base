"use strict";
const {chromium}=require("playwright"),fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,".."),out=path.join(root,"docs/bayside");
const url="http://127.0.0.1:8766/";
async function capture(){
  await Promise.all([BayArt.ready,matchupFieldBackground.decode(),FieldMotion.ready,duelMotion.ready,document.fonts.ready]);
  audioSettings.bgm=audioSettings.soundEffects=false;
  const images={},times=[],events=[];
  const preview=document.createElement("canvas");
  preview.width=1440;preview.height=1944;
  function snap(k,c=canvas){
    const i=Object.keys(images).length;
    preview.getContext("2d").drawImage(c,480*(i%3),Math.floor(i/3)*324,480,480*c.height/c.width);
    images[k]=c.toDataURL("image/jpeg",.93).split(",")[1];
  }
  let seed=13241;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  gameClock.sampled=10000;
  modeSelect.value="watch";inningsSelect.value="3";stadiumSelect.value="bayside";
  firstBatSelect.value="away";awayPresetSelect.value="dodgers";homePresetSelect.value="tigers";
  startGame("watch");
  await uniforms.ready;
  if(!gameShow.scene?.bay)throw Error("opening");
  for(const [t,k] of [[.1,"bridge"],[1.47,"kayaks"],[2.97,"overview"],[3.75,"title"]]){
    gameShow.scene.t=t;gameShow.render(gameShow.scene);snap(k,gameShow.layer.querySelector("canvas"));
  }
  gameShow.finish(true);draw();snap("duel");
  StadiumAudio.unlock();await StadiumAudio.ready;
  audioSettings.soundEffects=true;StadiumAudio.prefs.master=5;StadiumAudio.mix();
  StadiumAudio.bay(gameNow());await StadiumAudio.ready;
  if(!StadiumAudio.buffers.cheer)throw Error("crowd load");
  StadiumAudio.stop();
  function run(k,angle,range,height,seconds,end){
    gameClock.sampled+=20000;gamePhase="playing";resetBall();matchView.reset();
    const p=Bayside.polar(angle,1),d=normalize({x:p.x-640,y:p.y-788});
    startDefensePlay(hitLabels.outfieldLiner,"hit",1.3,0,d,{driveArc:{rangeMeters:range,heightRatio:height/range,trajectory:"liner",angle:26,speedKmh:162,seconds}});
    const play=defenseState,l=play.bayLanding;
    events.push([k,l?.kind,play.battedBall.flightDistanceMeters,play.battedBall.wallHit]);
    if(k==="sea"&&!l?.splash)throw Error(JSON.stringify(events));
    const stop=l?l.time+1:end;
    const captures=k==="sea"?[["before",l.time-.14],["impact",l.time+.15],["splash",l.time+.56]]:[[k,l?l.time+.15:end-.01]];
    for(let i=0;i<=Math.ceil(stop*60);i++){
      const t=i/60;gameClock.sampled=play.startTime+1000*t;
      updateDefensePlay(gameClock.sampled);
      if(gamePhase!=="defense")break;
      const before=performance.now(),original=seed;
      draw();times.push(performance.now()-before);
      if(original!==seed)throw Error("game random consumed by draw");
      for(const [name,due] of captures)if(!images[name]&&t>=due)snap(name);
    }
    if(k==="sea"){
      StadiumAudio.bay(gameNow());StadiumAudio.bay(gameNow());
      const fired=StadiumAudio.history.filter(x=>x.id==="bound"&&x.group==="special");
      if(fired.length!==1)throw Error("splash audio count "+fired.length);
      audioSettings.soundEffects=false;StadiumAudio.muteEffects();
      if(StadiumAudio.count)throw Error("mute");
      if(!play.clearedFence||!play.battedBall.splash)throw Error("missing splash");
      if(!skipBayFlight()||getHomeRunPlayFinishTime(play.battedBall,null)>stop)throw Error("skip");
    }
  }
  run("infield",-13,30,3,1.3,.37);
  run("outfield",11,102,15,4,2.98);
  run("glove",-34,124,27,4.7);
  run("board",0,138,29,4.8);
  run("bricks",42,102,13,3.15,3.02);
  run("gap",16,126,32,5.1,4.82);
  run("walk",40,109,24,4.4);
  run("sea",39,128,26,4.3);
  gameShow.start("hr",{team:battingTeam,hr:true,title:"ソロホームラン",runs:1,batter:activeBatter.name,distance:"128m"});
  gameShow.scene.t=1.4;gameShow.render(gameShow.scene);snap("home-run",gameShow.layer.querySelector("canvas"));gameShow.finish(true);
  gameShow.start("end");gameShow.scene.t=2;gameShow.render(gameShow.scene);snap("end",gameShow.layer.querySelector("canvas"));
  times.sort((a,b)=>a-b);
  return {images,preview:preview.toDataURL("image/jpeg",.9).split(",")[1],events,frames:times.length,median:times[times.length>>1],p95:times[Math.floor(times.length*.95)],slow:times.filter(t=>t>16.67).length};
}
(async()=>{
  const msg=require("node:child_process").execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],{cwd:root,encoding:"utf8",windowsHide:true});
  if(!msg.includes("Game ready: "+url))throw Error(msg);console.log(msg.trim());
  const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
  try{
    fs.mkdirSync(out,{recursive:true});
    const page=await browser.newPage({viewport:{width:1500,height:1050}});
    const errors=[];page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>{window.requestAnimationFrame=()=>0});
    await page.goto(url);
    const {images,preview,...result}=await page.evaluate(capture);
    fs.mkdirSync("backups/stage6a",{recursive:true});
    fs.writeFileSync("backups/stage6a/preview.jpg",Buffer.from(preview,"base64"));
    for(const [name,b] of Object.entries(images))fs.writeFileSync(path.join(out,name+".jpg"),Buffer.from(b,"base64"));
    console.log(Object.keys(images),result,errors);
    if(errors.length||Object.keys(images).length!==17)throw Error("review screenshots");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
