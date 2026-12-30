const {chromium}=require('playwright'),assert=require('node:assert/strict'),cp=require('node:child_process');
(async()=>{
 const url='http://127.0.0.1:8766/';
 const ready=cp.execFileSync('powershell',['-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{encoding:'utf8',windowsHide:true});
 console.log(ready.trim());assert(ready.includes('Game ready: '+url));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
 const {fs,path,raw,out}=require('./engine');
 const old=process.argv.includes("old"),variant=old?"A":"E",movie=process.argv.includes("movie");
 const dest=path.join(raw,variant);
 fs.mkdirSync(dest,{recursive:true});
 const page=await browser.newPage({viewport:{width:1600,height:960}});
 const errors=[];
 if(old)await page.route(/\/(script|cpu-ai|field-scene|field-motion|match-view)\.js(\?.*)?$/,route=>{
   const file=new URL(route.request().url()).pathname.slice(1);
   return route.fulfill({contentType:"application/javascript",body:cp.execFileSync("git",["show","c643f41:"+file],{maxBuffer:8e6})});
 });
 page.on("requestfailed",r=>{if(r.resourceType()!=="media" || r.failure()?.errorText!=="net::ERR_ABORTED")errors.push([r.url(),r.failure()])});
 page.on("console",m=>{if(m.type()==="error")errors.push(m.text().slice(0,150))});page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>fn.name==='gameLoop'?0:raf(fn)});
 await page.goto(url);
 await page.locator('[data-menu-mode=practice]').waitFor({state:"visible"});
 const play=require('./cases').toString(),scene=require('../stage4f1').scene.toString();
 const start=play.slice(play.indexOf("const seed="),play.indexOf("    const p=defenseState"));
 const special=scene.slice(0,scene.indexOf('  const r=p.baseRunners')).replace('function scene','function special');
 await page.addScriptTag({content:`
   window.beginH=function(i){
     let rng,record,clock=gameNow()+800;
     const rand=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
     Math.random=rand;
     const bags=["first","second","third"],ability=[1,3,5,6,8,10,14];
     stadiumSelect.value="fireworks";modeSelect.value="watch";firstBatSelect.value="away";
     awayPresetSelect.value="tigers";homePresetSelect.value="dodgers";
     ${start}
   };
   window.specialH=${special}};
 `});
 const samples=await page.evaluate(async({movie,old})=>{
   audioSettings.soundEffects=audioSettings.bgm=false;
   await Promise.all([fireworksDefenseBackground.decode(),FieldMotion.ready,document.fonts.ready,duelMotion.ready]);
   gameClock.sampled=10000;
   modeSelect.value="watch";firstBatSelect.value="away";stadiumSelect.value="fireworks";startGame("watch");gameShow?.reset();
   draw();
   const snap=(w=800)=>{const c=document.createElement('canvas');c.width=w;c.height=Math.round(w*canvas.height/canvas.width);c.getContext("2d").drawImage(canvas,0,0,c.width,c.height);return c.toDataURL("image/jpeg",.91).split(",")[1]};
   window.snapH=snap;
   const stills={duel:snap()};
   const home=defenseField.bases.home;
   for(const [k,p] of [['center',getActiveFencePolyline()[11]],['left',getFireworksFoulEnds()[0]],['right',getFireworksFoulEnds()[1]],['field',{x:home.x,y:home.y-1320}]]){
     const z=k==="field"?.226:.84,cam={scale:z,x:640-z*p.x,y:475-z*p.y};
     ctx.save();ctx.translate(cam.x,cam.y);ctx.scale(z,z);drawFireworksDefenseBackground(cam);
     for(const end of getFireworksFoulEnds())drawFireworksChalk(home,end,5);
     ctx.restore();stills[k]=snap(k==="field"?1120:780);
   }
   let players=[];
   const render=FieldMotion.render;
   FieldMotion.render=(g,m)=>{const pose=render(g,m);if(m.role)players.push({role:m.role,action:m.action,x:m.x,y:m.y,speed:m.speed});return pose};
   window.stepH=(frames)=>{
     for(let j=0;j<frames;j++){gameClock.sampled+=tickMs;update(tickMs);if(gamePhase!=="defense")return null}
     players=[];draw();
     const p=defenseState,c=matchView.frame,t=(gameNow()-p.startTime)/1000;
     if(!c)return null;
     const role=p.catchVisual?.fielderRole||p.coverage?.primary||p.chosenFielder?.role;
     const active=players.find(x=>x.role===role);
     return {t,mode:c.mode,scale:c.scale,ox:c.x,oy:c.y,sx:c.screen?.x,sy:c.mode==="本塁打"?c.screen?.y-c.scale*getDefenseBallVisualHeightOffset(getDefenseBallHeightAtPoint(0,t),p.battedBall):c.screen?.y,wall:p.wallContactTime,
       catch:p.catchVisual?.startTime,target:p.throw?.targetBase,relay:p.throw?.relay?.role,
       player:active,tag:p.baseRunners.some(r=>r.tagUp),jump:p.catchVisual?.fenceJump,
       sprint:players.filter(x=>x.action==="sprint").map(x=>x.role),end:p.throw?.endTime};
   };
   return stills;
 },{movie,old});
 function save(name,jpg){fs.writeFileSync(path.join(dest,name+".jpg"),Buffer.from(jpg,"base64"))}
 for(const [k,img] of Object.entries(samples))save(k,img);
 const list=movie?[190]:process.argv.includes("quick")?[190,71]:[190,71,87,38,12,7,4,27,37,0,9,1,14,13,196,97,89,31,22,33,
   ...[-1.41,-.85,0,.85,1.41].map(x=>({x,mask:0,delta:5,top:-24})),
   ...[-1.39,0,1.39].map(x=>({x,mask:0,delta:10,top:.05})),
   {mask:2,delta:5,top:-91,depth:116,run:7,seed:1},
   ...[-.9,0,.9].map(x=>({x,mask:0,meters:68,seconds:1.7,angle:15})),
   47,1008,3,80,54,56,690,844];
 if(process.argv.includes("stress")){
   // 同じ長打を繰り返してキャッシュと JS ヒープの推移を観察。描画は毎秒12回。
   const log=[];
   for(let block=0;block<10;block++){
     const sample=await page.evaluate(()=>{
       const start=performance.now();
       let frames=0,seconds=0;
       for(let i=0;i<10;i++){
         beginH(190);
         let last;
         for(let j=0;j<320;j++){
           const s=stepH(j?5:0);
           if(!s)break;
           frames++;last=s;
         }
         seconds+=last.t;
       }
       return {seconds,frames,ms:performance.now()-start,heap:performance.memory?.usedJSHeapSize,cache:fireworksFenceCache.size};
     });
     console.log(block,JSON.stringify(sample));log.push(sample);
   }
   fs.writeFileSync(path.join(dest,"stress.json"),JSON.stringify(log));
   assert.deepEqual(errors,[]);
   return;
 }
 const rows=[];
 for(const [i,job] of list.entries()){
   const label=typeof job==="number"?job:"test"+i;
   if(i===4)await page.setViewportSize({width:1024,height:768});
   if(i===12){
     await page.setViewportSize({width:1920,height:1080});
     const full=await page.evaluate(async()=>{await document.documentElement.requestFullscreen();return !!document.fullscreenElement});
     assert(full);console.log("fullscreen",full);
   }
   const data=await page.evaluate(({job,i,movie})=>{
     const mode=movie?0:i%3;
     if(typeof job==="number")beginH(job);else specialH(job);
     matchView.prefs.camera=mode;
     const steps=[],shots={};const start=performance.now(),stride=movie?3:5;
     for(let j=0;j<1550;j+=stride){
       const s=stepH(j?stride:0);if(!s)break;
       steps.push(s);
       if(movie&&j<720)shots["f"+String(j/stride).padStart(3,"0")]=snapH(736);
       if(!movie && (j===30||j===120||j===195||j===265||j===355||j===445||s.jump&&!shots.jump||s.mode==="クロスプレー"&&!shots.close)){
         const name=s.jump&&!shots.jump?"jump":s.mode==="クロスプレー"&&!shots.close?"close":j;
         shots[name]=snapH();
       }
     }
     if(gameShow?.scene?.kind==="hr" && !movie){
       const s=gameShow.scene;
       s.t=s.duration*.72;
       gameShow.render(s);
       shots.fireworks=gameShow.layer.querySelector("canvas").toDataURL("image/jpeg",.88).split(",")[1];
     }
     return {steps,shots,ms:performance.now()-start,heap:performance.memory?.usedJSHeapSize};
   },{job,i,movie});
   for(const [k,v] of Object.entries(data.shots))save(movie?k:label+"_"+k,v);
   const s=data.steps;
   rows.push({label,...data,shots:Object.keys(data.shots)});
   console.log(label,s.length,s.filter(x=>x.player?.action==="sprint").length,s.at(-1)?.target,data.heap);
   assert(s.length>0);assert(s.every(q=>Number.isFinite(q.sx)&&Number.isFinite(q.sy)&&q.sx>=0&&q.sx<=1280&&q.sy>=0&&q.sy<=860),"ball outside "+label);
 }
 fs.writeFileSync(path.join(dest,movie?"movie.json":"trace.json"),JSON.stringify(rows));
 console.log(errors);assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
