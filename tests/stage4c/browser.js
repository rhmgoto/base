'use strict';
const E=require('./base'),cp=require('node:child_process'),fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require('playwright');
const url='http://127.0.0.1:8766/';
const rows=fs.readFileSync(E.dir+'grid-after.jsonl','utf8').trim().split('\n').map(JSON.parse);
const fair=r=>r.data&&!r.data[13]&&r.record;
const rank=(r,k)=>r.data?.[0].rank===k;
const cases={
 normal:r=>fair(r)&&rank(r,'GOOD')&&r.region==='core',
 perfect:r=>fair(r)&&rank(r,'PERFECT!')&&r.description==='強烈なライナー',
 great:r=>fair(r)&&rank(r,'GREAT!')&&r.dir==='流し打ち',
 root:r=>fair(r)&&r.region==='root'&&r.data[6]<.3,
 tip:r=>fair(r)&&r.region==='tip'&&r.data[10]<100,
 homer:r=>r.record==='homer',
 gauge:r=>fair(r)&&rank(r,'PERFECT!')&&r.spec.meet===10&&r.dir==='センター返し',
 bunt:r=>r.spec.method==='bunt'&&r.trajectory==='grounder'&&r.record,
 infield:r=>fair(r)&&r.trajectory==='grounder'&&r.record==='out',
 outfield:r=>fair(r)&&r.trajectory==='fly'&&r.record==='out'&&r.data[10]>138,
 fair:r=>fair(r)&&rank(r,'FAIR'),miss:r=>fair(r)&&rank(r,'MISS'),
 inside:r=>fair(r)&&r.course==='内角いっぱい',outside:r=>fair(r)&&r.course==='外角いっぱい',
 off:r=>fair(r)&&r.course.endsWith('ボール気味'),pull:r=>fair(r)&&r.dir==='引っ張り',
 foul:r=>r.kind==='foul'&&r.data,whiff:r=>r.label==='空振り',take:r=>r.label==='見逃しストライク',hbp:r=>r.kind==='hbp'
};
async function main(){
 const ready=cp.execFileSync('powershell',['-ExecutionPolicy','Bypass','-File','tools/open-game.ps1','-NoOpen'],{encoding:'utf8',windowsHide:true});
 console.log(ready.trim());assert(ready.includes('Game ready: '+url));
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[],log=[];
 try{
 for(const old of [true,false]){
 const page=await browser.newPage({viewport:{width:1600,height:900}});
 page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 // Step the real animation deterministically in an isolated page. No changes to rendering.
 await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);
   window.requestAnimationFrame=fn=>fn.name==='gameLoop'?0:raf(fn)});
 for(const file of ['script.js','match-view.js','game-records.js','batting-analyzer.js']){
   if(!old&&file!=='batting-analyzer.js')continue;
   let body=old?cp.execFileSync('git',['show',E.ref+':'+file],{encoding:'utf8',maxBuffer:6000000}):E.read(file);
   if(file==='batting-analyzer.js'){
    body=body.replace('if (mounted && !worker) throw','if (!window.testTrial && mounted && !worker) throw')
     .replace('n<1200&&gamePhase','n<window.testSteps&&gamePhase')
     .replace('const box=getBatterMoveBox();\n      const f=snapshot();','draw();window.lastPhase=gamePhase;\n      const box=getBatterMoveBox();\n      const f=snapshot();');
   }
   await page.route('**/'+file,route=>route.fulfill({body,contentType:'application/javascript;charset=utf-8'}));
 }
 await page.goto(url);
 await page.locator('[data-menu-mode=practice]').click();
 await page.locator('#practicePitcherControlSelect').selectOption('manual');
 await page.locator('#practiceStartButton').evaluate(b=>b.click());
 await page.locator('#gameCanvas').waitFor({state:'visible'});
 await page.evaluate(async()=>{await Promise.allSettled([duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=audioSettings.bgm=false;draw()});
 const shoot=async name=>page.screenshot({path:E.out+name+'.jpg',quality:92,type:'jpeg'});
 for(const name of old?['before']:[...Object.keys(cases),'small','tablet','hd','wide']){
   const key=cases[name]?name:'normal';
   const size=({small:[1280,720],hd:[1366,768],wide:[1920,1080],tablet:[1024,768]})[name];
   if(size)await page.setViewportSize({width:size[0],height:size[1]});
   const list=rows.filter(cases[key]);
   if(key==='perfect'||key==='homer')list.push(...rows.filter(r=>fair(r)&&rank(r,'PERFECT!')&&r.spec.power>=9&&r.spec.method==='strong'));
   assert(list.length,key);
   let ok=false;
   for(const r of list.slice(0,160)){
    const info=await page.evaluate(({spec,name})=>{
     showMenu();gameClock.sampled=10000;window.testTrial=true;
     matchView.prefs.feedback=['gauge','root','tip','perfect','great','homer','before'].includes(name)?1:0;
     window.testSteps=name==='homer'?1200:name==='outfield'?58:24;
     const save=recordBatterPlateAppearance;
     let record;
     recordBatterPlateAppearance=(k,...args)=>{record=k;return save(k,...args)};
     const result=battingAnalyzer.runTrial(spec);
     recordBatterPlateAppearance=save;
     const f=battingFeedback;
     return {phase:window.lastPhase,active:f.active,top:f.active?f.top:null,kind:result.pitch.result.kind,rank:f.active?f.grade?.rank:null,record,speed:f.active?f.speed:null,core:f.active?f.core:null,
       desc:f.active?f.description:null,direction:f.active?f.direction:null,bunt:f.active&&f.bunt,course:f.active?f.course:null,feedback:f.active?f.lines:[],final:result.final,
       name,seed:spec.seed,frame:matchView.frame?.mode,role:defenseState.chosenFielder?.role};
    },{spec:r.spec,name});
    if(info.kind!==r.kind&&key!=='homer'&&key!=='perfect')continue;
    if(key==='perfect'&&info.desc!=='強烈なライナー')continue;
    if(key==='homer'&&info.record!=='homer')continue;
    if(key==='great'&&info.direction!=='流し打ち')continue;
    if(key==='gauge'&&info.direction!=='センター返し')continue;
    if(key==='pull'&&info.direction!=='引っ張り')continue;
    if(key==='tip'&&(!info.core?.startsWith('先端')||info.speed>=100))continue;
    if(key==='root'&&!info.core?.includes('詰まり'))continue;
    if(key==='infield'&&!info.desc?.includes('ゴロ'))continue;
    if(key==='outfield'&&!info.desc?.includes('フライ'))continue;
    if(['inside','outside','off'].includes(key)&&info.course!==r.course)continue;
    if(!old && r.data && info.rank!==r.data[0].rank)continue;
    if(!old&&info.active&&info.phase==='defense'&&info.top==null)continue;
    if(name==='outfield'&&!['L','C','R'].includes(info.role))continue;
    if(name==='infield'&&['L','C','R'].includes(info.role))continue;
    if(['whiff','take','hbp'].includes(name))assert(!info.active);
    if(name==='bunt')assert(info.bunt&&!info.rank);if(name==='homer')console.log(info.final);
    console.log(name,info.seed,info.rank,info.desc,info.phase,info.top,info.role,info.final?.slice(0,14));
    log.push({...info,size:page.viewportSize()});await shoot(name);ok=true;break;
   }
   assert(ok,name+' capture failed '+errors.join(','));
 }
 if(!old){
  await page.setViewportSize({width:1600,height:900});
  const modes=await page.evaluate(()=>{
    const modes=[];
    let seed=74741;Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
    for(const m of ['single','versus','watch']){
      showMenu();gameClock.sampled=10000;startGame(m);gameShow.finish(true);inputLockedUntil=0;
      if(m==='versus'){setPitcherReady();startPitch('fast',{targetX:640,lockTarget:true})}
      for(let i=0;i<4500;i++){
       if(gamePhase==='playing'&&!pendingPitch&&!isPitching&&!ball.active&&isPlayerPitching()&&!isInputLocked()){
          if(!pitcherReady)setPitcherReady();if(pitcherReady)startPitch('normal',{targetX:640,lockTarget:true});
       }
       if(ball.inPitch&&isPlayerBatting()&&!swingState.didSwingThisPitch&&gameNow()>=getPitchCrossingTime()-157.5)startSwing(gameNow(),'strong');
       gameClock.sampled+=tickMs;update(tickMs);
       if(gamePhase==='defense'&&battingFeedback.active){draw();if(!modes.some(v=>v.m===m))modes.push({m,rank:battingFeedback.grade?.rank})}
       if(battingFeedback.active&&battingFeedback.result){gameShow.finish(true);draw();modes.at(-1).official=battingFeedback.result;break}
      }
    }
    if(canOpenPauseMenu()){
      const shown=battingFeedback,age=gameNow()-shown.settledAt;
      openPauseMenu(battingTeam);gameClock.sampled+=700;closePauseMenu();
      if(Math.abs(gameNow()-shown.settledAt-age)>.001)throw Error("Pause expired feedback");
    }
    return modes;
  });
  console.log(modes);assert.equal(modes.length,3);assert(modes.every(r=>r.official));log.push({modes});await shoot('official');
  await page.evaluate(()=>{showMenu();gameClock.sampled=10000;startGame('practice');inputLockedUntil=0;practicePitcherControl='manual';draw();battingAnalyzer.render()});
  await page.keyboard.press('F8');
  const detail=await page.evaluate(()=>{
    const panel=byId('battingAnalyzerPanel');if(panel.hidden)throw Error('F8 unavailable');
    for(const [k,v] of Object.entries({pitchType:'fast',speed:150,course:'x',targetX:640,method:'strong',mode:'stage4',position:'initial',seed:12345})){
      const el=panel.querySelector('[data-setting='+k+']');if(el)el.value=String(v)
    }
    panel.querySelector('[data-setting=exact]').checked=true;
    panel.querySelector('[data-action=deliver]').click();
    for(let i=0;i<200;i++){
      if(ball.inPitch&&!swingState.didSwingThisPitch&&gameNow()>=getPitchCrossingTime()-157.5)startSwing(gameNow(),'strong');
      gameClock.sampled+=tickMs;update(tickMs);battingAnalyzer.tick();
      if(gamePhase==='defense')break;
    }
    draw();battingAnalyzer.render();
    panel.querySelector('.ba-metrics').scrollIntoView({block:'start'});
    return {text:panel.innerText,values:battingAnalyzer.inspect().pitch?.display};
  });
  console.log(detail.values);assert(detail.text.includes('接触の深さD')&&detail.values?.grade);
  log.push({analysis:detail.values});await shoot('analysis');
  await page.keyboard.press('F8');assert(await page.locator('#battingAnalyzerPanel').isHidden());
 }
 await page.close();
 }
 const gallery=await browser.newPage();
 gallery.on('pageerror',e=>errors.push(e.message));
 await gallery.goto(require('node:url').pathToFileURL(require('node:path').resolve(E.out+'index.html')).href);
 for(const width of [390,1280]){
   await gallery.setViewportSize({width,height:900});
   await gallery.evaluate(async()=>{
    for(const g of document.querySelectorAll('#groups button')){
     g.click();
     for(const tab of document.querySelectorAll('#tabs button')){
       tab.click();await document.querySelector('#shot').decode();
       if(document.body.scrollWidth>innerWidth)throw Error('Gallery overflow');
     }
    }
   });
 }
 await gallery.close();
 assert.deepEqual(errors,[]);
 fs.writeFileSync(E.out+'browser.json',JSON.stringify({log,errors},null,2));
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
