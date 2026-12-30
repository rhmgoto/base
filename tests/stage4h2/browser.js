const {chromium}=require('playwright'),assert=require('node:assert/strict'),cp=require('node:child_process');
(async()=>{
 const url='http://127.0.0.1:8766/';
 const ready=cp.execFileSync('powershell',['-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{encoding:'utf8',windowsHide:true});
 console.log(ready.trim());assert(ready.includes('Game ready: '+url));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 const {fs,path,raw,out}=require('./engine');
 const old=process.argv.includes("old"),variant=old?"A":"D+";
 const dest=path.join(raw,variant);
 fs.mkdirSync(dest,{recursive:true});
 const page=await browser.newPage({viewport:{width:1600,height:960}});
 const errors=[];
 if(old)await page.route(/\/(script|cpu-ai|field-scene|field-motion|match-view)\.js(\?.*)?$/,route=>{
   const file=new URL(route.request().url()).pathname.slice(1);
   return route.fulfill({contentType:"application/javascript",body:cp.execFileSync("git",["show","e93344a:"+file],{maxBuffer:8e6})});
 });
 page.on("requestfailed",r=>{if(r.resourceType()!=="media" || r.failure()?.errorText!=="net::ERR_ABORTED")errors.push([r.url(),r.failure()])});
 page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,150))});page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>fn.name==='gameLoop'?0:raf(fn)});
 await page.goto(url);
 await page.locator('[data-menu-mode=practice]').waitFor({state:"visible"});
 const samples=JSON.parse(fs.readFileSync(path.join(raw,"cpu.json"),"utf8"));
 const ids=[29,0,322,24,86,55,1175,3,2,43,51,103,12,134,1000,677,388];
 const movie=new Set([29,86,55,322]);
 const trace=[];
 await page.evaluate(async old=>{
   audioSettings.soundEffects=audioSettings.bgm=false;
   await Promise.all([fireworksDefenseBackground.decode(),FieldMotion.ready,document.fonts.ready,duelMotion.ready]);
   gameClock.sampled=10000;
   window.snap2=()=>{
     const c=document.createElement("canvas");c.width=640;c.height=430;
     c.getContext("2d").drawImage(canvas,0,0,c.width,c.height);
     return c.toDataURL("image/jpeg",.92).split(",")[1];
   };
   let actors=[];
   const render=FieldMotion.render;
   FieldMotion.render=(g,m)=>{
     // A reach is a pose, not a second translation of the fielder's field position.
     if(!old && m.key?.startsWith("defense:") && FieldMotion.catches.includes(m.action)){
       const player=defenseState.fielders.find(f=>f.role===m.role);
       const p=getDefenseFielderDrawPosition(player);
       if(Math.hypot(m.x-p.x,m.y-p.y)>.001)throw Error("catch slide "+m.role+" "+m.action);
     }
     if(m.role)actors.push([m.role,m.action,!!m.gloveRead,m.x,m.y]);
     return render(g,m);
   };
   window.draw2=()=>{actors=[];draw();return actors};
 },old);
 for(const id of ids){
   if(id===1175)await page.setViewportSize({width:1024,height:768});
   const {frames,shots}=await page.evaluate(({s,movie,id})=>{
     let rng=s.rng;
     Math.random=()=>((rng=(Math.imul(1664525,rng)+1013904223)>>>0)/4294967296);
     gameClock.sampled+=800;
     modeSelect.value="watch";stadiumSelect.value="fireworks";firstBatSelect.value="away";
     awayPresetSelect.value=s.away;homePresetSelect.value=s.home;
     applyTeamPresetMenuSelection("away",s.away);applyTeamPresetMenuSelection("home",s.home);
     cpuAI.configure({away:s.lv,home:s.lv});startGame("watch");gameShow?.reset();
     battingTeam=s.battingTeam;activeBatter=s.activeBatter;count.outs=s.outs;
     bases=s.bases;inning=s.inning;half=s.half;Object.assign(scores,s.scores);
     const line=getDefensiveLineup,build=buildBattedBall;
     const y0=defenseField.bases.first.y*.48+defenseField.bases.second.y*.52+70;
     getDefensiveLineup=()=>s.line.map(f=>({...f,y:f.y-(isTemporaryInfielderRole(f.role)?y0-infielderStartPoint(f.role).y:0)}));
     buildBattedBall=()=>{rng=s.afterBuild;return s.flight};
     startDefensePlay(...s.args);
     rng=s.post;getDefensiveLineup=line;buildBattedBall=build;
     const p=defenseState,shots={},frames=[];
     for(let j=0;j<600 && gamePhase==="defense"&&p===defenseState;j++){
       if(j%3===0){
         const actors=draw2(),cam=matchView.frame;
         const role=p.coverage?.primary||p.chosenFielder?.role;
         const leader=actors.find(m=>m[0]===role);
         frames.push({j,role,leader,actors,screen:cam?.screen,x:cam?.x,y:cam?.y,z:cam?.scale,
            secured:p.unifiedCircleCatchComplete,error:p.errorRecovery?.type,throw:p.throw?.targetBase});
         if((movie && j<270)||[18,30,45,60,75,90,120,165,204,255,324].includes(j))
           shots[j]=snap2();
       }
       gameClock.sampled+=tickMs;update(tickMs);
     }
     return {frames,shots};
   },{s:samples[id],id,movie:movie.has(id)});
   assert(frames.length>0);
   for(const [j,b] of Object.entries(shots))fs.writeFileSync(path.join(dest,id+"-"+String(+j/3).padStart(3,"0")+".jpg"),Buffer.from(b,"base64"));
   trace.push({id,frames});
 }
 fs.writeFileSync(path.join(dest,"trace.json"),JSON.stringify(trace));
 const frames=trace.flatMap(x=>x.frames);
 console.log(variant,frames.length,frames.filter(x=>x.actors.some(a=>a[2])).length,errors);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
