'use strict';
// Live match and F8 checks load the shipped code. Only the separate replay pass instruments practice.
const fs=require('node:fs'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),url='http://127.0.0.1:8766/';
const src=require('../audit35/engine').read('tests/stage4c/browser.js');
const block=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i);return src.slice(i,j)};
const code=block('async function main()', ' for(const old of').replace("execFileSync('powershell'", "execFileSync(process.env.GAME_PS || 'powershell'")+
 block(' const page=await browser.newPage',' for(const file of')+
 block(' await page.goto(url);',' for(const name of old?')+
 block('  await page.setViewportSize({width:1600','  console.log(detail.values);').replace("panel.querySelector('.ba-metrics').scrollIntoView({block:'start'})","panel.querySelector('[data-ui=rewardReport]').scrollIntoView({block:'center'})").replace("panel.querySelector('[data-action=deliver]')","panel.querySelector('[data-ui=rewardPanel]').open=true;panel.querySelector('[data-action=deliver]')")+
  `  assert(detail.text.includes('補正後Q') && detail.text.includes('正式版') && detail.values.grade);
   await shoot('analysis');
   const table=await page.locator('[data-ui=rewardReport]').innerText();
   console.log(table);assert(table.includes('初速')&&!table.includes('NaN'));
   assert.deepEqual(errors,[]);
   const saved=await page.evaluate(()=>{
     const panel=byId('battingAnalyzerPanel');
     panel.querySelector('[data-ui=impactPanel]').open=true;
     for(const [k,v] of Object.entries({pitchType:'normal',speed:150,course:'x',targetX:665,pitcherId:'shohei',batterId:'otani',side:'R',meet:5,power:5,inputMs:-91.2,seed:346111})){
       panel.querySelector('[data-setting='+k+']').value=v;
     }
     panel.querySelector('[data-action=impactPair]').click();
     return [gameNow(),ball.x,ball.y,gamePhase,JSON.stringify(battingAnalyzer.inspect().pitch)];
   });
   await page.waitForFunction(()=>document.querySelector('[data-ui=impactStatus]').textContent!=='計測中…',null,{timeout:45000});
   const impact=await page.locator('[data-ui=impactTable]').innerText();
   console.log('compare',impact,await page.locator('[data-ui=impactStatus]').innerText());
   assert(impact.includes('4-F.3')&&impact.includes('4-F.4')&&impact.includes('ストライク補正')&&impact.includes('安定化前')&&impact.includes('PERFECT! 96')&&!impact.includes('NaN'));
   assert.deepEqual(await page.evaluate(()=>[gameNow(),ball.x,ball.y,gamePhase,JSON.stringify(battingAnalyzer.inspect().pitch)]),saved);
   await page.locator('[data-ui=impactTable]').scrollIntoViewIfNeeded();
   await shoot('comparison');
   await page.locator('[data-ui=impactVersions]').selectOption('past');
   await page.locator('[data-action=impactPair]').click();
   await page.waitForFunction(()=>document.querySelector('[data-ui=impactTable]').innerText.includes('4-F.2'));
   assert((await page.locator('[data-ui=impactTable]').innerText()).includes('FAIR 60'));
   assert.deepEqual(await page.evaluate(()=>[gameNow(),ball.x,ball.y,gamePhase,JSON.stringify(battingAnalyzer.inspect().pitch)]),saved);
   await page.keyboard.press('F8');
   await page.goto(url);
   await page.evaluate(async()=>{await Promise.allSettled([FieldMotion.ready,duelMotion.ready,document.fonts.ready]);audioSettings.soundEffects=audioSettings.bgm=false;});
   const extra=await page.evaluate(()=>{
     const checks=[];
     for(const m of ['pitchPractice','homerDerby','watch']){
       showMenu();gameClock.sampled=10000;inningsSelect.value='1';startGame(m);gameShow.finish(true);inputLockedUntil=0;
       let release=false,swung=false,hr=false;
       for(let i=0;i<80000;i++){
         gameClock.sampled+=tickMs;
         if(m==='pitchPractice'&&!release&&gamePhase==='playing'&&!pendingPitch&&!isPitching&&!ball.active&&!isInputLocked()){
           if(!pitcherReady)setPitcherReady();if(pitcherReady)startPitch('normal',{targetX:640,lockTarget:true});
         }
         if(ball.inPitch){
           release=true;
           if(m==='homerDerby'&&!swingState.didSwingThisPitch&&gameNow()>=getPitchCrossingTime()-131.25){
             startSwing(gameNow(),'strong');swung=true;
           }
         }
         update(tickMs);
         if(gamePhase==='defense'&&defenseState.battedBall?.fenceOver)hr=true;
         if(gamePhase==='gameover'||(m==='pitchPractice'&&release&&!ball.inPitch)||(m==='homerDerby'&&hr&&gamePhase!=='defense'))break;
       }
       draw();checks.push({m,release,swung,hr,now:gameNow(),suspended:gameClock.suspended,pause:pauseMenuState.active,phase:gamePhase,profile:activeBatting===battingProfiles.D});
     }
     return checks;
   });
   console.log(extra,errors);assert(extra.every(x=>x.release&&x.profile)&&extra[1].swung&&extra[2].phase==='gameover');
   await shoot('result');
   await page.evaluate(()=>{gameShow.finish(true);draw()});
   await shoot('scores');
   const report=await page.evaluate(()=>{matchReport.open(1);return matchReport.root.innerText;});
   assert(report.includes('打撃成績') && report.includes('PP'));
   await shoot('batting');
   fs.writeFileSync(E.out+'browser.json',JSON.stringify({modes,extra,table,impact,errors},null,2));
   await replay(page,errors);
  }finally{await browser.close()}
 }
 return main();`;
const out='backups/stage4f4/';
new Function('cp','assert','url','chromium','E','fs','replay',code.replaceAll('-157.5','-131.25'))(cp,assert,url,chromium,{out},fs,replay).catch(e=>{console.error(e);process.exitCode=1});
async function replay(page,errors){
 // Only on the second load, expose the practice fixture, controls and frame sampler.
 const ui=require('../audit35/engine').read('batting-analyzer.js')
  .replace('if (mounted && !worker) throw','if (!window.sample && mounted && !worker) throw')
  .replace('startPitch(settings.pitchType,{ targetX,','startPitch(settings.pitchType,{ pitcherX:640+settings.release,targetX,')
  .replace('throws:settings.throws||arm.throws','stuff:settings.stuff,throws:settings.throws||arm.throws')
  .replace('priorStrike=worker && settings.impactVersion==="4-F.3"', 'priorStrike=!!settings.prior')
  .replace('if (ball.inPitch && settings.position!=="current")', 'if (ball.inPitch && settings.key){if(n<72)keysDown.add(settings.key);else keysDown.delete(settings.key);}else if(ball.inPitch && settings.position!=="current")')
  .replace('time>=initialPlate+settings.delay','time>=(settings.input?getPitchCrossingTime()-tickMs-swingTimeAtProgress(.56,swingState.duration,playerSwingProfile(settings.method)||activeBatting)+settings.e:initialPlate+settings.delay)')
  .replace('else startSwing(time,settings.method);','else if(settings.input){const p=playerSwingProfile(settings.method);startSwing(getPitchCrossingTime()-tickMs-swingTimeAtProgress(.56,swingState.duration,p||activeBatting)+settings.e,settings.method,p);}else startSwing(time,settings.method);')
  .replace('n<1200&&gamePhase==="defense";n++){','n<1200&&gamePhase==="defense";n++){window.sample(n);');
 await page.route('**/batting-analyzer.js',route=>route.fulfill({body:ui,contentType:'application/javascript;charset=utf-8'}));
 await page.goto(url);
 await page.evaluate(async()=>{await Promise.all([FieldMotion.ready,duelMotion.ready,document.fonts.ready]);
  audioSettings.bgm=audioSettings.soundEffects=false;
 });
 const all=['grid','focus','move'].flatMap(job=>fs.readFileSync(out+job+'-live.jsonl','utf8').trim().split('\n').map(JSON.parse)).filter(r=>r.result&&r.method==='strong'&&!r.foul);
 const doubles=new Set(fs.readFileSync(out+'wall-live.jsonl','utf8').trim().split('\n').map(JSON.parse)
   .filter(r=>r.result==='double').map(r=>r.slot));
 const cases={
  center:r=>r.M===5&&r.P===5&&r.score===100&&r.course==='center'&&r.v>=140,
  inside:r=>r.group==='focus'&&r.dx===-46&&r.e<0&&r.score>=95&&r.v>=130&&r.tr==='liner',
  outside:r=>r.group==='focus'&&r.dx===46&&r.e>0&&r.v>118&&r.tr==='liner'&&r.dir>0,
  move:r=>r.group==='move'&&r.dx===46&&r.v>=130,
  cross:r=>r.course==='cross'&&!r.curve&&r.v>122,
  skilled:r=>r.M>=8&&r.P<=5&&r.tr==='liner'&&r.v>=135,
  low:r=>r.P<=3&&r.v>=115&&r.result==='single',
  power:r=>r.P>=10&&r.tr==='liner'&&r.v>=165,
  pull:r=>r.course==='inner'&&r.dir<-16&&r.v>=140&&r.e<=-15,
  push:r=>r.course==='outer'&&r.dir>16&&r.dir<40&&r.v>=130&&r.e>=15,
  ground:r=>r.tr==='grounder'&&r.v>=130&&r.v<=165&&r.dir*(r.side==='R'?1:-1)<-20&&r.result==='single'&&!r.shock&&r.role==='L',
  overhead:r=>r.tr==='liner'&&r.aboveIF&&r.dist>=70,
  body:r=>r.v>=130&&r.result==='out'&&r.flyOut,
  wall:r=>!r.input&&r.direct&&doubles.has(r.slot),
  edge:r=>r.result==='homer'&&r.over,
  root:r=>r.region==='root'&&r.score<70&&r.result==='out',
  tip:r=>r.region==='tip'&&r.score<70&&r.result==='out',
  drop:r=>r.label.includes('ポテン')&&r.result==='single'&&r.score<85
 };
 const images=[];
 for(const [name,test] of Object.entries(cases)){
  const rows=all.filter(test);
  if(name==='edge')rows.sort((a,b)=>a.dist-b.dist);
  if(name==='overhead')rows.sort((a,b)=>Math.abs(a.dir)-Math.abs(b.dir));
  if(name==='ground'||name==='gap')rows.sort((a,b)=>b.v-a.v);
  assert(rows.length,name);
  const sample=await page.evaluate(({rows,name})=>{
    const canvas=byId('gameCanvas'),sheet=document.createElement('canvas');
    sheet.width=1200;sheet.height=268;
    const ctx=sheet.getContext('2d');
    let recorded;
    if(!window.recordReplay)window.recordReplay=recordBatterPlateAppearance;
    recordBatterPlateAppearance=(kind,...args)=>{recorded=kind;return window.recordReplay(kind,...args)};
    if(!window.beginReplay)window.beginReplay=startDefensePlay;
    startDefensePlay=(...args)=>{
     if(name==='wall'){gameMode='single';playerTeam=battingTeam;defenseControlMode={home:'auto',away:'auto'};}
     return window.beginReplay(...args);
    };
    for(const r of rows){
     showMenu();gameClock.sampled=10000;
     recorded=null;let measured, height=null,frames=0,time=0,shock=null,wall=false,clearance=null;
     window.sample=n=>{
      const f=defenseState.battedBall;
      if(!n){measured=f.exitSpeedKmh;height=f.heightAtFence;
       clearance=height/(defenseState.livePath?.fence?.fenceHeight??defenseField.fenceHeight);time=f.ballTime*1000/tickMs}
      if(defenseState.wallContactTime!=null)wall=true;
      shock=defenseState.hardImpact||shock;
      const steps=['wall'].includes(name)?[Math.round(time*.7),Math.round(time)+1,Math.round(time)+13]
       : name==='body'?[2,5,10]:[4,Math.max(7,Math.round(time*.44)),Math.max(11,Math.round(time*.84))];
      if(steps.includes(n)&&frames<3){
       draw();ctx.drawImage(canvas,400*frames++,0,400,268);
      }
     };
     const config={...r,batterId:r.P===19?'bonds':'otani',pitcherId:'shohei',course:'x',mode:'stage4',meet:r.M,power:r.P,dt:r.input?tickMs:5,observe:true,exact:true,delay:r.e-131.25};
     const u=battingAnalyzer.runTrial(config);
     if(name==='wall'&&recorded!=='double')continue;
     if(name==='edge'&&!(clearance>1&&clearance<1.09))continue;
     if(frames===3&&r.label===u.pitch.result.label&&measured===r.v&&(!r.direct||wall)){
      const image=sheet.toDataURL('image/jpeg',.88).split(',')[1];
      const sample={group:r.group,slot:r.slot,name,recorded,shock,wall,clearance,above:r.aboveIF,v:r.v,dist:r.dist,angle:r.angle,frames,height,result:u.final,image};
      if(['inside','outside','center'].includes(name)){
        frames=0;showMenu();gameClock.sampled=10000;
        const old=battingAnalyzer.runTrial({...config,prior:true});
        if(frames!==3)continue;
        sample.before=sheet.toDataURL('image/jpeg',.88).split(',')[1];
        sample.oldV=old.pitch.flight?.exitSpeedKmh;
      }
      return sample;
     }
    }
   },{name,rows:rows.slice(0,name==='edge'?650:100)});
   assert(sample,name);
   fs.writeFileSync(out+name+'.jpg',Buffer.from(sample.image,'base64'));delete sample.image;
   if(sample.before){fs.writeFileSync(out+name+'-old.jpg',Buffer.from(sample.before,'base64'));delete sample.before;}
   images.push(sample);console.log(name,sample.slot,sample.frames,sample.result);
 }
 assert.deepEqual(errors,[]);
 fs.writeFileSync(out+'frames.json',JSON.stringify(images,null,2));
}
