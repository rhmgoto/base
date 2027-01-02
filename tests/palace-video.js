const fs=require("fs"),{chromium}=require("playwright");
const url="http://127.0.0.1:8766/",dir="docs/palace/video/";
const cat=(...a)=>Buffer.concat(a),bytes=(...a)=>Buffer.from(a),zero=n=>Buffer.alloc(n),u=(...a)=>cat(...a.map(n=>{let b=zero(4);b.writeUInt32BE(n>>>0);return b}));
function box(id,...a){const b=cat(Buffer.from(id),...a);return cat(u(b.length+4),b)}
function mux(frames,config){
 const n=frames.length,keys=frames.flatMap((f,i)=>f.key?[i+1]:[]),matrix=u(65536,0,0,0,65536,0,0,0,1073741824);
 const ft=box("ftyp",Buffer.from("isom"),u(512),Buffer.from("isomiso2avc1mp41"));
 const avc=box("avc1",zero(7),bytes(1),zero(16),bytes(5,0,3,92),u(72<<16,72<<16,0),bytes(0,1),zero(32),bytes(0,24,255,255),box("avcC",config));
 const table=box("stbl",box("stsd",u(0,1),avc),box("stts",u(0,1,n,1)),box("stss",u(0,keys.length,...keys)),box("stsc",u(0,1,1,n,1)),box("stsz",u(0,0,n,...frames.map(f=>f.b.length))),box("stco",u(0,1,ft.length+8)));
 const minf=box("minf",box("vmhd",u(1,0,0)),box("dinf",box("dref",u(0,1),box("url ",u(1)))),table);
 const media=box("mdia",box("mdhd",u(0,0,0,30,n,0x55c40000)),box("hdlr",u(0,0),Buffer.from("vide"),zero(13)),minf);
 const track=box("trak",box("tkhd",u(7,0,0,1,0,n),zero(16),matrix,u(1280<<16,860<<16)),media);
 return cat(ft,box("mdat",...frames.map(f=>f.b)),box("moov",box("mvhd",u(0,0,0,30,n,65536,0x1000000),zero(8),matrix,zero(24),u(2)),track));
}
async function shoot([kind,angle,range,height,seconds]){
 await Promise.all([PalaceArt.ready,FieldMotion.ready,document.fonts.ready,matchupFieldBackground.decode()]);
 audioSettings.bgm=audioSettings.soundEffects=false;
 modeSelect.value="watch";stadiumSelect.value="palace";firstBatSelect.value="away";gameClock.sampled=10000;
 startGame("watch");await uniforms.ready;gameShow.finish(true);
 const team=battingTeam,batter=activeBatter.name;
 const p=Bayside.polar(angle,1),d=normalize({x:p.x-640,y:p.y-788});
 startDefensePlay(hitLabels.outfieldLiner,"hit",1.3,0,d,{driveArc:{rangeMeters:range,heightRatio:height/range,trajectory:"liner",angle:26,speedKmh:162,seconds}});
 const play=defenseState,l=play.bayLanding;
 if(l?.kind!==kind)throw Error(kind);
 const frames=[],base=b=>{let s="";for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)};
 let config,error;
 const encoder=new VideoEncoder({error:e=>error=e.message,output:(chunk,m)=>{
  if(m.decoderConfig?.description)config=base(new Uint8Array(m.decoderConfig.description));
  const b=new Uint8Array(chunk.byteLength);chunk.copyTo(b);frames.push({key:chunk.type==="key",data:base(b)});
 }});
 encoder.configure({codec:"avc1.420020",width:1280,height:860,bitrate:9500000,framerate:30,latencyMode:"realtime",avc:{format:"avc"}});
 let index=0;
 async function record(c){
  const f=new VideoFrame(c,{timestamp:Math.round(index*1e6/30)});
  encoder.encode(f,{keyFrame:index++%30===0});f.close();
  if(encoder.encodeQueueSize>6)await encoder.flush();
 }
 for(let i=0;i<720;i++){
  gameClock.sampled=play.startTime+i*1000/60;updateDefensePlay(gameClock.sampled);
  if(gamePhase!=="defense"||play.resolved)break;
  draw();if(i%2===0)await record(canvas);
 }
 if(!play.clearedFence)throw Error("no HR");
 if(!gameShow.scene)gameShow.start("hr",{team,batter,hr:true,runs:1,title:"ソロホームラン",distance:range+"m"});
 const c=document.createElement("canvas");c.width=1280;c.height=860;
 const g=c.getContext("2d"),s=gameShow.scene;
 for(let i=0;i<96;i++){
  s.t=Math.min(s.duration-.01,i/30);gameShow.render(s);
  g.fillStyle="#071438";g.fillRect(0,0,1280,860);
  g.drawImage(gameShow.layer.querySelector("canvas"),0,70,1280,720);await record(c);
 }
 await encoder.flush();encoder.close();
 if(error||index!==frames.length)throw Error(error||"frames");
 return {frames,config};
}
(async()=>{
 const msg=require("child_process").execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],{encoding:"utf8",windowsHide:true});
 if(!msg.includes("Game ready: "+url))throw Error(msg);console.log(msg.trim());
 fs.mkdirSync(dir,{recursive:true});
 const browser=await chromium.launch({headless:true,executablePath:"C:/Program Files/Google/Chrome/Application/chrome.exe"});
 try{
 const all=[];let cfg;
 for(const spec of [["pool",-34,115,26,4],["terrace",34,115,26,4],["hotel",-24,145,26,5],["balcony",24,145,30,5],["fountain",10,122,29,4]]){
  const page=await browser.newPage();await page.addInitScript(()=>window.requestAnimationFrame=()=>0);await page.goto(url);
  const {frames,config}=await page.evaluate(shoot,spec);await page.close();
  if(cfg&&cfg!==config)throw Error("config changed");cfg=config;
  for(const f of frames)f.b=Buffer.from(f.data,"base64");
  all.push(...frames);fs.writeFileSync(dir+spec[0]+".mp4",mux(frames,Buffer.from(cfg,"base64")));console.log(spec[0],frames.length);
 }
 fs.writeFileSync(dir+"all.mp4",mux(all,Buffer.from(cfg,"base64")));
 const check=await browser.newPage();
 for(const name of fs.readdirSync(dir)){
  const duration=await check.evaluate(async data=>{
    const v=document.createElement("video");v.src=URL.createObjectURL(await (await fetch("data:video/mp4;base64,"+data)).blob());
    await new Promise((ok,no)=>{v.onloadeddata=ok;v.onerror=no});
    v.currentTime=v.duration-.6;await new Promise(ok=>v.onseeked=ok);return v.duration;
  },fs.readFileSync(dir+name).toString("base64"));console.log(name,duration);
 }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
