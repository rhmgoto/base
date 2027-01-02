"use strict";
const {chromium}=require("playwright"),fs=require("node:fs"),path=require("node:path");
const root=path.join(__dirname,".."),out=path.join(root,"docs/palace");
const url="http://127.0.0.1:8766/";
async function capture(){
  await Promise.all([PalaceArt.ready,matchupFieldBackground.decode(),FieldMotion.ready,duelMotion.ready,document.fonts.ready]);
  audioSettings.bgm=audioSettings.soundEffects=false;
  const images={},times=[],events=[];
  const preview=document.createElement("canvas");
  preview.width=960;preview.height=1296;
  function snap(k,c=canvas){
    const i=Object.keys(images).length;
    preview.getContext("2d").drawImage(c,320*(i%3),Math.floor(i/3)*216,320,320*c.height/c.width);
    images[k]=c.toDataURL("image/jpeg",.93).split(",")[1];
  }
  let seed=13241;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  gameClock.sampled=10000;
  modeSelect.value="watch";inningsSelect.value="3";stadiumSelect.value="palace";
  firstBatSelect.value="away";awayPresetSelect.value="dodgers";homePresetSelect.value="tigers";
  startGame("watch");
  await uniforms.ready;
  if(!gameShow.scene?.bay)throw Error("opening");
  for(const [t,k] of [[.1,"bridge"],[1.47,"towers"],[2.97,"overview"],[3.75,"title"]]){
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
    if(["hotel","balcony","pool","terrace","fountain"].includes(k)&&l?.kind!==k)throw Error(JSON.stringify(events));
    const stop=l?l.time+.6:end;
    const captures=k==="pool"?[["before",l.time-.14],["impact",l.time+.15],["pool",l.time+.56]]:[[k,l?l.time+(l.title?.54:.15):end-.01]];
    for(let i=0;i<=Math.ceil(stop*60);i++){
      const t=i/60;gameClock.sampled=play.startTime+1000*t;
      updateDefensePlay(gameClock.sampled);
      if(gamePhase!=="defense")break;
      const before=performance.now(),original=seed;
      draw();times.push(performance.now()-before);
      if(original!==seed)throw Error("game random consumed by draw");
      for(const [name,due] of captures)if(!images[name]&&t>=due)snap(name);
    }

  }
  run("infield",-13,30,3,1.3,.37);
  run("outfield",11,102,15,4,2.98);
  run("pool",-34,115,26,4);
  run("terrace",34,115,26,4);
  run("balcony",24,145,30,5);
  run("hotel",-24,145,26,5);
  run("fountain",10,122,29,4);
  run("board",0,119,23,4);
  gameShow.start("hr",{team:battingTeam,hr:true,title:"ソロホームラン",runs:1,batter:activeBatter.name,distance:"128m"});
  gameShow.scene.t=.79;gameShow.render(gameShow.scene);snap("windows",gameShow.layer.querySelector("canvas"));
  gameShow.scene.t=1.6;gameShow.render(gameShow.scene);snap("home-run",gameShow.layer.querySelector("canvas"));gameShow.finish(true);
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
    fs.mkdirSync("backups/stage6b",{recursive:true});
    fs.writeFileSync("backups/stage6b/preview.jpg",Buffer.from(preview,"base64"));
    for(const [name,b] of Object.entries(images))fs.writeFileSync(path.join(out,name+".jpg"),Buffer.from(b,"base64"));
    console.log(Object.keys(images),result,errors);
    if(errors.length||Object.keys(images).length!==18)throw Error("review screenshots");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
