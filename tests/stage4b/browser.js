"use strict";
const assert=require("node:assert/strict"),fs=require("fs"),path=require("path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"../.."),url="http://127.0.0.1:8766/",out=path.join(root,"docs/stage4b");
async function main(){
 const ready=require("child_process").execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],{cwd:root,windowsHide:true,encoding:"utf8"});
 assert(ready.includes("Game ready: "+url));console.log(ready.trim());
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1720,height:1110}}),errors=[];
 page.on("pageerror",e=>errors.push(e.stack));page.setDefaultTimeout(12000);
 page.on("console",m=>{if(m.type()==="error")errors.push([m.text(),m.location().url])});
 await page.goto(url);
 await page.locator("body").waitFor();
 await page.locator("[data-menu-mode=practice]").click();
 await page.locator("#practicePitcherControlSelect").selectOption("manual");
 await page.locator("#practiceStartButton").evaluate(b=>b.click());
 await page.locator("#battingAnalyzerToggle").click();
 await page.evaluate(async()=>{await Promise.allSettled([duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=audioSettings.bgm=false;});
 const samples=JSON.parse(fs.readFileSync(path.join(out,'traces.json')));
 const modes=await page.evaluate(()=>{
    showMenu();audioSettings.soundEffects=audioSettings.bgm=false;
    return ['single','versus','watch','practice'].map(m=>{
      startGame(m);
      for(let n=0;n<30;n++)update(1000/60);
      draw(); const data={mode:gameMode,phase:gamePhase,message};
      showMenu();return data;
    });
 });
 console.log(modes);
 assert(modes.every(x=>x.phase==='playing'));
 await page.evaluate(async()=>{
   const frame=document.createElement("iframe");
   frame.hidden=true;
   await new Promise(ok=>{frame.onload=ok;frame.src=new URL("index.html?batting-test-worker=1",location.href);document.body.appendChild(frame)});
 });
 const worker=page.frames().at(-1);
 await worker.evaluate(async()=>{await Promise.allSettled([duelMotion.ready,document.fonts.ready])});
 const cases=[];
 for(const [name,i,at] of [['ground',8,.66],['center',0,.79],['gap',2,.8],['wall',9,.99],['homer',3,.72],['low',10,.68],['high',11,.68],['catch',12,.95],['infield',13,.67],['rightgap',14,.8]]){
   const r=await worker.evaluate(({s,at})=>{
    let image,info;
    const step=update;
    update=(dt)=>{
      step(dt);
      const d=defenseState,b=d.battedBall;
      if(gamePhase!=="defense"||!b||image)return;
      const elapsed=(gameNow()-d.startTime)/1000;
      if(elapsed<at*getBattedBallFirstLandingTime(b))return;
      draw();image=byId('gameCanvas').toDataURL("image/jpeg",.91).split(',')[1];
      info={elapsed,x:ball.x,y:ball.y,angle:b.launchAngleDegrees,type:b.trajectory,dx:b.direction.x,wall:!!b.wallHit,fence:b.fenceOver};
    };
    try{const u=battingAnalyzer.runTrial({...s,mode:'stage4'});return {image,info,final:u.final}}
    finally{update=step}
   },{s:samples[i].s,at});
   console.log(name,r.info?.type,r.info?.dx,r.info?.wall,r.info?.fence);assert(r.image);
   assert.equal(r.info.type,samples[i].b.type);assert.equal(r.info.angle,samples[i].b.angle);
   if(name==="infield")assert(r.info.elapsed<1);
   fs.writeFileSync(path.join(out,name+'.jpg'),Buffer.from(r.image,'base64'));
   cases.push({name,...r.info,final:r.final});
 }
 await page.evaluate(()=>document.querySelector('iframe[src*="batting-test-worker"]').remove());
 const pair=await page.evaluate(({opts,delay})=>{
   showMenu();startGame("practice");gameClock.sampled=10000;inputLockedUntil=0;
   const host=byId("battingAnalyzerPanel");byId("battingAnalyzerToggle").click();
   for(const [k,v] of Object.entries(opts)){
     const el=host.querySelector("[data-setting="+k+"]");if(el&&el.type!=="checkbox")el.value=String(v);
   }
   host.querySelector("[data-action=deliver]").click();
   const at=ball.plateTime+delay;let started=false;
   for(let n=1;n<900&&!battingAnalyzer.inspect().pitch?.result;n++){
     gameClock.sampled=10000+5*n;
     if(!started&&ball.inPitch&&gameNow()>=at){startSwing(gameNow(),"strong");started=true}
     update(5);battingAnalyzer.tick();
   }
   draw();battingAnalyzer.render();
   const p=battingAnalyzer.inspect().pitch;
   // Resume the real clock at the simulated impact, without a backwards jump.
   gameClock.offset=lastFrameTime-gameClock.sampled;gameClock.remainder=0;gameClock.sampled=null;
   return {mode:p.mode,comparison:p.comparison,label:p.result?.label};
 },{opts:{...samples[0].s,mode:"compareArc"},delay:-165});
 assert(pair.comparison?.qualityPaired,JSON.stringify(pair));
 const table=page.locator("#battingAnalyzerPanel table").filter({hasText:"持ち上げ"});
 await table.evaluate(t=>{for(let p=t;p;p=p.parentElement)if(p.tagName==="DETAILS")p.open=true;t.scrollIntoView({block:"start"})});
 await page.screenshot({path:path.join(out,"comparison.png")});
 for(const fmt of ["csv","json","png"]){
   const [file]=await Promise.all([page.waitForEvent("download"),page.evaluate(fmt=>{
     const host=byId("battingAnalyzerPanel");
     host.querySelector('[data-ui=scope]').value='current';
     host.querySelector('[data-action='+fmt+']').click();
   },fmt)]);
   const buf=fs.readFileSync(await file.path());
   if(fmt==="json")assert.deepEqual(JSON.parse(buf.toString()).data[0].comparison,JSON.parse(JSON.stringify(pair.comparison)));
   if(fmt==="csv")assert(buf.toString().includes("第4A倍率")&&buf.toString().includes("compareArc")&&buf.toString().includes("最高高度m"));
   if(fmt==="png")assert.equal(buf.subarray(1,4).toString(),"PNG");
 }
 const records=[];
 for(const i of [4,5,7,8,30]){
   await page.evaluate(()=>showMenu());
   const r=await page.evaluate(require("../stage4/scenes"),i);
   assert.equal(r.result,r.expected);assert.equal(r.h,r.allowed);assert(Number.isFinite(r.pp));records.push(r);
 }
 await page.evaluate(()=>matchReport.open());
 await page.locator(".recordTabs button").nth(1).click();
 await page.locator(".recordBody").waitFor();
 await page.screenshot({path:path.join(out,"result.png")});
 const text=await page.locator(".recordBody").innerText();
 assert(text.includes("PP")&&text.includes("左安")&&text.includes(records.at(-1).pp.toFixed(2)),text);
 if(fs.existsSync(path.join(out,"index.html"))){
   const charts=await browser.newPage();
   charts.on("pageerror",e=>errors.push(e.stack));
   await charts.setContent(fs.readFileSync(path.join(out,"index.html"),"utf8"));
   for(let i=0;i<20;i++){
     await charts.locator("nav button").nth(i).click();
     assert.equal(await charts.locator("#chart svg").count(),1);
     if(i>=4&&i<=7){
       await charts.locator('#seek input').fill('0.1');
       assert((await charts.locator('#seek output').innerText()).includes('0.10 秒'));
     }
     if([2,4,16].includes(i))await charts.screenshot({path:"backups/stage4b/chart"+i+".jpg"});
     for(const select of await charts.locator('select').all()){
       await select.selectOption({index:1});
       break;
     }
     assert(!/NaN|Infinity|undefined/.test(await charts.locator('#chart').innerHTML()));
   }
 }
 assert.deepEqual(errors,[]);
 fs.writeFileSync(path.join(out,"browser.json"),JSON.stringify({cases,modes,pair,records,text},null,2));
 console.log("Browser OK");
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});



