"use strict";
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process"),{chromium}=require("playwright");
const {scene,cases}=require("./stage4f1");
const root=path.join(__dirname,".."),out=path.join(root,"backups","stage4f1");
const url="http://127.0.0.1:8766/";
async function run(){
  const output=execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],
    {cwd:root,windowsHide:true,encoding:"utf8"});
  assert(output.includes("Game ready: "+url));console.log(output.trim());
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1280,height:720}});
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    await page.addInitScript(()=>{window.requestAnimationFrame=()=>0});
    await page.goto(url);
    await page.evaluate(async()=>{
      await Promise.all([FieldMotion.ready,duelMotion.ready,document.fonts.ready]);
      audioSettings.soundEffects=audioSettings.bgm=false;
      window.sampleFrame=(p,t,id)=>{
        const v=p.catchVisual,h=p.battedBall;
        if(t>h.ballTime+3.3)return;
        draw();
        const time=h.fenceOver?p.livePath.wallTime:h.ballTime;
        const targets=id===1?[.2,1.5,2.6,3.1,3.4,3.7]:[-.45,-.15,-.02,.06,.24,h.fenceOver?.3:.54].map(u=>u+time);
        if(t>=targets[framesTaken] && framesTaken<6){
          strip.getContext("2d").drawImage(canvas,framesTaken%3*448,Math.floor(framesTaken/3)*252,448,252);
          framesTaken++;
        }
        if(v?.fenceJump)window.sawJump=fieldScene.presentation(p)?.action==="jumpCatch";
      };
    });
    fs.mkdirSync(out,{recursive:true});
    for(const c of cases){
      await page.evaluate(()=>{
        window.strip=document.createElement("canvas");strip.width=1344;strip.height=504;
        window.framesTaken=0;window.sawJump=false;
      });
      const r=await page.evaluate(scene,c);
      const [data,count,jump]=await page.evaluate(()=>[strip.toDataURL("image/jpeg",.9).split(",")[1],framesTaken,sawJump]);
      fs.writeFileSync(path.join(out,c.id+".jpg"),Buffer.from(data,"base64"));
      console.log(r.id,r.air,r.wall,r.tag,r.hr,r.caught,count,jump);
      assert(r.done&&count===6);
      if(c.id===6)assert(jump);
      if(c.id===5)assert(r.wall&&!r.air);
      if(c.id===10)assert(r.hr&&!r.air);
    }
    assert.deepEqual(errors,[]);
  } finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
