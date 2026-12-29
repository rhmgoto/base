"use strict";
// Same verified game in an ordinary tab and an opaque-origin iframe.
// Only meter playback. No speaker settings, recordings or player profiles.
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const {execFileSync}=require("node:child_process");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,".."),url="http://127.0.0.1:8766/";
const out=path.join(root,"backups","audio-check");
const ready=()=> {
  const msg=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],
    {cwd:root,windowsHide:true,encoding:"utf8"});
  assert(msg.includes("Game ready: "+url)); console.log(msg.trim());
};
function meters(){
  const connect=AudioNode.prototype.connect;
  const probes=[],sources=[];
  window.audioCheck={sources,level:()=>probes.map(([name,a])=>{
    const x=new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(x);
    return [name,Math.round(10*Math.log10(x.reduce((v,y)=>v+y*y,0)/x.length+1e-12))];
  })};
  AudioNode.prototype.connect=function(node,...args){
    const name=this instanceof MediaElementAudioSourceNode?this.mediaElement.src.split("/").pop():
      node instanceof AudioDestinationNode?"mix":null;
    if(name){
      if(name!=="mix")sources.push(name);
      const a=this.context.createAnalyser();
      a.fftSize=4096;connect.call(this,a);probes.push([name,a]);
    }
    return connect.call(this,node,...args);
  };
}
function state(){
  const track=bgmTracks[currentBgmKey];
  return {origin:self.origin,key:currentBgmKey,wait:bgmNeedsUserGesture,paused:track?.paused,
    t:track?.currentTime,volume:track?.volume,ready:track?.readyState,error:track?.error?.code,
    ac:StadiumAudio.context?.state,failed:StadiumAudio.meter.failed,level:audioCheck.level(),
    samples:["swing","oldHit"].map(k=>StadiumAudio.buffers[k]?.[0].duration),
    button:menuBgmToggleButton.textContent};
}
async function test(browser,opaque){
  const context=await browser.newContext({viewport:{width:1280,height:720}});
  const page=await context.newPage();
  const errors=[];
  let pack=0;
  page.on("request",r=>{if(r.url().endsWith("audio/local-effects.js"))pack++});
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(/MediaElementAudioSource|Access to fetch.*audio\//.test(m.text()))errors.push(m.text())});
  await page.addInitScript(meters);
  if(opaque){
    await page.setContent('<style>*{margin:0;border:none}</style><iframe width="1280" height="720" allow="autoplay" sandbox="allow-scripts" src="'+url+'"></iframe>');
  }else await page.goto(url);
  const f=opaque?page.frames()[1]:page.mainFrame();
  await f.waitForFunction(()=>typeof StadiumAudio!=="undefined"&&!!matchReport);
  await page.waitForTimeout(350);
  await f.locator("body").click({position:{x:8,y:6}});
  await f.waitForFunction(()=>{
    const {context,buffers:b}=StadiumAudio;
    return context?.state==="running" && b.swing?.[0].duration>.35 && b.oldHit?.[0].duration>1;
  });
  const report=await f.evaluate(state);
  assert.equal(report.origin,opaque?"null":url.slice(0,-1));
  assert.equal(pack,Number(opaque));
  assert.deepEqual(report.failed,[]);
  assert.equal(report.level.length,opaque?1:6);
  for(const [i,d] of [.38,1.463].entries())assert(Math.abs(report.samples[i]-d)<.04);
  assert(await f.evaluate(()=>StadiumAudio.buffers.swing===StadiumAudio.buffers.drive));
  const check=async key=>{
    await f.waitForFunction(k=>{
      const a=bgmTracks[k];
      return currentBgmKey===k&&!a.paused&&!a.muted&&!a.error&&a.readyState>=2&&a.currentTime>.45;
    },key,{timeout:9000});
    const one=await f.evaluate(state);
    await page.waitForTimeout(260);
    const two=await f.evaluate(state);
    assert(two.volume>0&&two.t>one.t);
    assert(await f.evaluate(()=>Object.values(bgmTracks).filter(v=>!v.paused&&!v.muted).length===1));
    if(!opaque)assert(two.level[0][1]>-85,JSON.stringify(two));
    console.log(opaque?"direct":"web",key,two.t,two.volume);
  };
  for(const menu of ["main","lineup"]){
    await f.evaluate(id=>{selectedMenuMode=id;updateCurrentBgm(true)},menu);
    await check(menu==="main"?"title":"menu");
  }
  await f.evaluate(()=>{modeSelect.value="versus";startGame("versus");gameShow.reset()});
  await check("relaxed");
  await page.screenshot({path:path.join(out,(opaque?"local":"http")+".jpg")});
  assert(await f.evaluate(()=>!StadiumAudio.history.some(h=>h.id==="walla")));
  await f.evaluate(()=>{bases.second=makeBaseRunner(activeBatter);updateCurrentBgm()});
  await check("scoring");
  await f.evaluate(()=>suspendMatch());
  await f.waitForFunction(()=>StadiumAudio.context.state==="suspended"&&!currentBgmKey);
  await f.evaluate(()=>resumeMatch());
  await check("scoring");
  await f.evaluate(()=>{setBgmEnabled(false);StadiumAudio.prefs.ambience=0;StadiumAudio.mix();StadiumAudio.stop()});
  await page.waitForTimeout(230);
  assert((await f.evaluate(state)).level[0][1]<-80);
  const measured=await f.evaluate(async()=>{
    const levels={};
    const expected=["swing","drive","oldHit","bunt","arm","ground","toss","dirt","grass","bound","roll","fence","foul"];
    for(const id of Object.keys(StadiumAudio.bank)){
      if(!expected.includes(id) && StadiumAudio.play(id))throw Error("Unexpected sound "+id);
    }
    for(const name of expected){
      const h=StadiumAudio.play(name,{length:.42});
      if(!h)throw Error(name);
      if(name==="oldHit" && (h.s.buffer!==StadiumAudio.buffers.oldHit[0] || h.s.playbackRate.value!==1))
        throw Error("Unexpected hit2 playback");
      let peak=-120;
      for(let j=0;j<17;j++){
        await new Promise(r=>setTimeout(r,15));
        peak=Math.max(peak,audioCheck.level()[0][1]);
      }
      levels[name]=peak;StadiumAudio.stop();
      await new Promise(r=>setTimeout(r,170));
    }
    return levels;
  });
  console.log("effect dBFS",JSON.stringify(measured));
  for(const v of Object.values(measured))assert(v>-67&&v<0);
  await f.evaluate(()=>{gamePhase="gameover";setBgmEnabled(true)});
  await check("result");
  if(opaque){
    await f.evaluate(()=>StadiumAudio.lower(6,.35));
    await page.waitForTimeout(205);
    const lowered=await f.evaluate(state);
    assert(lowered.volume<.21,JSON.stringify(lowered));
    await page.waitForTimeout(750);
    assert(Math.abs((await f.evaluate(state)).volume-.28)<.001);
  }
  await f.evaluate(()=>{StadiumAudio.prefs.music=0;StadiumAudio.mix();});
  await page.waitForTimeout(300);
  const muted=await f.evaluate(state);
  assert(opaque?muted.volume===0:muted.level[0][1]<-80);
  assert.deepEqual(errors,[]);
  await context.close();
}
(async()=>{
  execFileSync(process.execPath,["tools/pack-stadium-sounds.js","--check"],{cwd:root});
  fs.mkdirSync(out,{recursive:true});ready();
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true,
    args:["--autoplay-policy=user-gesture-required"]});
  try{await test(browser,false);ready();await test(browser,true)}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
