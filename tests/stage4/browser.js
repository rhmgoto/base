"use strict";
const assert=require("node:assert/strict"),fs=require("fs"),path=require("path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,"../.."),url="http://127.0.0.1:8766/",out=path.join(root,"docs/stage4");
async function main(){
 const ready=require("child_process").execFileSync("powershell",["-ExecutionPolicy","Bypass","-File","tools/open-game.ps1","-NoOpen"],{cwd:root,windowsHide:true,encoding:"utf8"});
 assert(ready.includes("Game ready: "+url));console.log(ready.trim());
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||"C:/Program Files/Google/Chrome/Application/chrome.exe",headless:true});
 try{
 const page=await browser.newPage({viewport:{width:1720,height:1110}}),errors=[];
 page.on("pageerror",e=>errors.push(e.stack));page.setDefaultTimeout(12000);
 await page.goto(url);
 await page.locator("[data-menu-mode=practice]").click();
 await page.locator("#practicePitcherControlSelect").selectOption("manual");
 await page.locator("#practiceStartButton").evaluate(b=>b.click());
 await page.locator("#battingAnalyzerToggle").click();
 await page.evaluate(async()=>{await Promise.allSettled([duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=audioSettings.bgm=false;});
 const cases=await page.evaluate(async()=>{
   const frame=document.createElement("iframe");
   frame.hidden=true;
   await new Promise(ok=>{frame.onload=ok;frame.src=new URL("index.html?batting-test-worker=1",location.href);document.body.appendChild(frame)});
   const a=frame.contentWindow.battingAnalyzer;
   const list=[[0,5],[0,3],[0,10],[-36,5],[-51.89,10],[-36,5,"near","root"],[36,5,"initial","push"],[51.89,10],[36,5,"initial","tip"],[56.84,10,"near"],[88.34,10,"initial","any"],[51.89,5,"near"],[-51.89,5,"away"]];
   const data=list.map(([dx,meet,position="initial",goal="core"],i)=>{
     const opts={exact:true,seed:612315,observe:true,side:"R",pitchType:"normal",speed:145,curve:0,batterId:"otani",pitcherId:"shohei",meet,power:meet,position,method:"strong",mode:"compare4",course:"x",targetX:field.plateX+dx,dt:5};
     const take=a.runTrial({...opts,method:"take"}).pitch.result.kind;
     const samples=[];
     for(let delay=-235;delay<=-75;delay+=5){
       const p=a.runTrial({...opts,delay}).pitch,m=p.contact,b=p.comparison?.stage4;
       const angle=b?.flight?.direction;
       const fieldAngle=angle?Math.atan2(angle.x,-angle.y)*180/Math.PI:null;
       if(goal==="push"?fieldAngle>10:goal==="any"||m?.impact.region===goal)
         samples.push({number:i+1,opts,take,delay,region:m?.impact.region,t:m?.timingScore,s:m?.sweetSpotScore,q:b?.quality,old:p.comparison?.stage3.quality,v:b?.flight?.exitSpeedKmh,fieldAngle,label:p.result.label});
     }
     return samples.sort((r,s)=>(s.v||0)-(r.v||0))[0]||{number:i+1,missing:true};
   });frame.remove();return data;
 });
 console.table(cases.map(({number,missing,region,q,take})=>({number,missing,region,q,take})));
 assert(!cases.some(x=>x.missing));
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
 },cases[7]);
 assert(pair.comparison?.qualityPaired,JSON.stringify(pair));
 const table=page.locator("#battingAnalyzerPanel table").filter({hasText:"境界差"});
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
   if(fmt==="csv")assert(buf.toString().includes("第4A倍率")&&buf.toString().includes("compare4"));
   if(fmt==="png")assert.equal(buf.subarray(1,4).toString(),"PNG");
 }
 const records=[];
 for(const i of [4,5,7,8,30]){
   await page.evaluate(()=>showMenu());
   const r=await page.evaluate(require("./scenes"),i);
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
   for(let i=0;i<12;i++){
     await charts.locator("nav button").nth(i).click();
     assert.equal(await charts.locator("#chart svg,#chart .heat").count(),1);
   }
 }
 assert.deepEqual(errors,[]);
 fs.writeFileSync(path.join(out,"browser.json"),JSON.stringify({cases,pair,records,text},null,2));
 console.log("Browser OK");
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});

