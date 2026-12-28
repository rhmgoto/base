'use strict';
const fs=require('node:fs'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),url='http://127.0.0.1:8766/',out='docs/stage4d36/';
const baseline='9e4f430fc63ce81ecea37205de2181b7ac272392';
async function main(){
 const ready=cp.execFileSync('powershell',['-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{encoding:'utf8',windowsHide:true});
 console.log(ready.trim());assert(ready.includes('Game ready: '+url));
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[],log={};
 try{
 for(const old of [true,false]){
 const page=await browser.newPage({viewport:{width:1600,height:960}});
 page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>fn.name==='gameLoop'?0:raf(fn)});
 if(old)for(const file of ['script.js','cpu-ai.js','cpu-strategy.js','duel-motion.js','batting-analyzer.js']){
   const body=cp.execFileSync('git',['show',baseline+':'+file],{encoding:'utf8',maxBuffer:6000000});
   await page.route('**/'+file,route=>route.fulfill({body,contentType:'application/javascript;charset=utf-8'}));
 }
 await page.goto(url);
 await page.locator('[data-menu-mode=practice]').click();
 await page.locator('#practicePitcherControlSelect').selectOption('manual');
 await page.locator('#practiceStartButton').evaluate(b=>b.click());
 await page.locator('#gameCanvas').waitFor({state:'visible'});
 await page.evaluate(async()=>{
   await Promise.allSettled([duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=audioSettings.bgm=false;
   window.fresh=()=>{showMenu();gameClock.sampled=10000;startGame('practice');inputLockedUntil=0;practicePitcherControl='manual';activeBatterSide='R';draw()};
   window.image36=(x=0,y=0,w=1280,h=960,scale=1)=>{
     const c=document.createElement('canvas');c.width=w*scale;c.height=h*scale;
     const source=byId('gameCanvas'),r=source.width/1280;
     c.getContext('2d').drawImage(source,x*r,y*r,w*r,h*r,0,0,c.width,c.height);
     return c.toDataURL('image/jpeg',.93).split(',')[1];
   };
   fresh();
 });
 const key=old?'F7':'D';
 const save=(name,s)=>fs.writeFileSync(out+key+'-'+name+'.jpg',Buffer.from(s,'base64'));
 await page.locator('#gameCanvas').screenshot({path:out+key+'-game.jpg',type:'jpeg',quality:92});
 const stills=await page.evaluate(()=>{
   const shot=()=>image36(360,field.plateY-190,560,300);
   const right=shot();activeBatterSide='L';draw();const left=shot();
   activeBatterSide='R';drawField();drawPlateAndZone();
   const plate=()=>image36(495,field.plateY-86,290,190,2);
   const bare=plate();drawGoodContactZone();return {bare,zone:plate(),right,left};
 });
 for(const [k,s] of Object.entries(stills))save(k,s);
 const seq=await page.evaluate(()=>{
   fresh();startSwing(gameNow(),'strong');
   const frames=[];
   for(const age of [0,40,80,112,128,131.25,143.18,157.5,176,214,275,360]){
     gameClock.sampled=swingState.startTime+age;draw();
     frames.push({age,p:getBatSwingProgress(),img:image36(330,field.plateY-190,530,300)});
   }
   return frames;
 });
 for(const a of seq){save('swing-'+a.age,a.img);delete a.img}
 log[key]=seq;
 if(old){await page.close();continue}
 await page.evaluate(()=>{
   fresh();battingAnalyzer.render();byId('battingAnalyzerToggle').click();
   const panel=byId('battingAnalyzerPanel'),get=k=>panel.querySelector('[data-ui='+k+']');
   window.field36=get;
   get('ease').open=true;
   window.deliver36=(variant,course,offset=0,swap=false)=>{
     get('easeMode').value=variant;get('easeMode').dispatchEvent(new Event('change',{bubbles:true}));get('easeCourse').value=course;
     panel.querySelector('[data-action=comparePitch]').click();
     const profile=activeBatting;
     const resolve=drawPlateScene;
     let impact=null,after=null;
     drawPlateScene=best=>{
       resolve(best);if(best)impact=image36(345,field.plateY-200,540,305);

     };
     if(swap){get('easeMode').value='E';get('easeMode').dispatchEvent(new Event('change',{bubbles:true}))}
     let t=null,image=null,at=null;
     for(let i=0;i<1100;i++){
       if(ball.inPitch&&t===null)t=getPitchCrossingTime()-gameNow();
       if(ball.inPitch&&offset!==null&&!swingState.didSwingThisPitch&&gameNow()>=getPitchCrossingTime()-swingTimeAtProgress(.56)+offset)startSwing(gameNow(),'strong');
       if(ball.inPitch&&swingState.didSwingThisPitch&&ball.y>=field.plateY-85){
         draw();image=image36(345,field.plateY-200,540,305);at=getBatSwingProgress();
       }
       gameClock.sampled+=tickMs;update(tickMs);battingAnalyzer.tick();
       if(impact&&!after){draw();after=image36(0,0,1280,850,.7)}
       if(activeBatting!==profile)throw Error('profile changed in flight');
       if(i>80&&gamePhase==='playing'&&!ball.active&&!isPitching&&!pendingPitch&&!isInputLocked())break;
     }
     drawPlateScene=resolve;
     return {t,at,image,impact,after,profile,feedback:battingFeedback.active?battingFeedback.lines:null,phase:gamePhase};
   };
 });
 const shot=async name=>{
   await page.evaluate(()=>{draw();battingAnalyzer.render();field36('ease').scrollIntoView({block:'start'})});
   await page.locator('#battingAnalyzerPanel').screenshot({path:out+name+'.jpg',type:'jpeg',quality:94});
 };
 await shot('practice');
 const data={};
 for(const v of ['current','A','B','C','D','E','previous']){
   const r=await page.evaluate(v=>deliver36(v,'middle',0,v==='D'),v);
   if(v==='D')assert(r.impact);
   if(r.impact&&v==='D'){save('impact',r.impact);save('after',r.after)}
   delete r.impact;delete r.after;
   if(r.image)save('contact-'+v,r.image);delete r.image;data[v]=r;
 }
 console.log(data);
 for(const [name,key,e] of [['push','edge150',30],['pull','inner',-40],['miss','middle160',-245]]){
   const r=await page.evaluate(([k,e])=>deliver36('D',k,e),[key,e]);console.log(name,r.feedback);
   if(r.image)save(name,r.impact||r.image);delete r.impact;delete r.after;delete r.image;data[name]=r;
 }
 await shot('scores');
 log.compare=data;
 log.stats=await page.evaluate(()=>Array.from(field36('easeDetail').rows,r=>Array.from(r.cells,c=>c.textContent)));
 console.log(log.stats[5]);
 assert(data.current.t>data.previous.t&&data.D.t>data.current.t&&data.E.t>data.D.t);
 assert.equal(data.D.profile.swing,1.2);
 assert.deepEqual(log.stats.slice(1).map(r=>+r[1]),[1,1,1,1,4,1,1]);
 const repeat=await page.evaluate(()=>{
   const get=field36,panel=byId('battingAnalyzerPanel');
   get('easeMode').value='C';get('easeCourse').value='middle140';
   get('repeatPitch').checked=true;
   panel.querySelector('[data-action=comparePitch]').click();
   const speed=[];
   let prev=false;
   for(let i=0;i<900;i++){
     gameClock.sampled+=tickMs;update(tickMs);battingAnalyzer.tick();
     if(ball.inPitch&&!prev){
       speed.push([currentPitchSpeedKmh,activeBatting===battingProfiles.C,activeBatting===battingProfiles.E]);
       get('easeMode').value='E';
       if(speed.length===2)get('repeatPitch').checked=false;
     }
     prev=ball.inPitch;
     if(speed.length===2&&!isPitching&&!pendingPitch&&!ball.active&&!isInputLocked())break;
   }
   get('easeMode').value='D';
   return speed;
 });
 assert(repeat.length===2&&repeat[0][1]&&repeat[1][2]);log.repeat=repeat;
 const modes=await page.evaluate(()=>{
   const panel=byId('battingAnalyzerPanel');
   const press=k=>panel.querySelector('[data-action='+k+']').click();
   press('clearOne');
   const one=Array.from(field36('easeReport').rows).slice(1).map(r=>+r.cells[1].textContent);
   press('clearScores');
   const all=Array.from(field36('easeReport').rows).slice(1).map(r=>+r.cells[1].textContent);
   const checks=[];
   for(const m of ['single','versus','watch','practice','pitchPractice','homerDerby']){
     showMenu();startGame(m);checks.push(activeBatting===battingProfiles.D&&!usePreviousBatting);
   }
   return {one,all,checks};
 });
 assert.deepEqual(modes.one,[1,1,1,2,0,2,1]);assert(modes.all.every(x=>!x)&&modes.checks.every(Boolean));log.modes=modes;
 }
 const viewer=await browser.newPage();
 viewer.on('pageerror',e=>errors.push(e.message));
 await viewer.goto(require('node:url').pathToFileURL(require('node:path').resolve(out+'index.html')).href);
 for(const width of [390,1280]){
   await viewer.setViewportSize({width,height:900});
   const stats=await viewer.evaluate(()=>{
     const picker=document.getElementById('pick');
     for(const opt of picker.options){
       picker.value=opt.value;picker.onchange();
       if(/NaN|undefined|Infinity/.test(document.querySelector('main').innerText))throw Error('invalid metric '+opt.value);
     }
     picker.value='D';picker.onchange();
     return [document.querySelectorAll('article').length,document.body.scrollWidth];
   });
   assert.deepEqual(stats,[34,width]);
 }
 await viewer.screenshot({path:out+'viewer.jpg',type:'jpeg',quality:91});
 assert.deepEqual(errors,[]);
 fs.writeFileSync(out+'browser.json',JSON.stringify({...log,errors},null,2));
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
