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
   await page.keyboard.press('F8');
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
       draw();checks.push({m,release,swung,hr,phase:gamePhase,profile:activeBatting===battingProfiles.D});
     }
     return checks;
   });
   console.log(extra);assert(extra.every(x=>x.release&&x.profile)&&extra[1].swung&&extra[2].phase==='gameover');
   await shoot('result');
   await page.evaluate(()=>{gameShow.finish(true);draw()});
   await shoot('scores');
   fs.writeFileSync(E.out+'browser.json',JSON.stringify({modes,extra,table,errors},null,2));
   await replay(page,errors);
  }finally{await browser.close()}
 }
 return main();`;
const out='backups/stage4f2/';
new Function('cp','assert','url','chromium','E','fs','replay',code.replaceAll('-157.5','-131.25'))(cp,assert,url,chromium,{out},fs,replay).catch(e=>{console.error(e);process.exitCode=1});
async function replay(page,errors){
 // Only on the second load, expose the practice fixture, controls and frame sampler.
 const ui=require('../audit35/engine').read('batting-analyzer.js')
  .replace('if (mounted && !worker) throw','if (!window.sample && mounted && !worker) throw')
  .replace('startPitch(settings.pitchType,{ targetX,','startPitch(settings.pitchType,{ pitcherX:640+settings.release,targetX,')
  .replace('throws:settings.throws||arm.throws','stuff:settings.stuff,throws:settings.throws||arm.throws')
  .replace('n<1200&&gamePhase==="defense";n++){','n<1200&&gamePhase==="defense";n++){window.sample(n);');
 await page.route('**/batting-analyzer.js',route=>route.fulfill({body:ui,contentType:'application/javascript;charset=utf-8'}));
 await page.goto(url);
 await page.evaluate(async()=>{await Promise.all([FieldMotion.ready,duelMotion.ready,document.fonts.ready]);
  audioSettings.bgm=audioSettings.soundEffects=false;
 });
 const all=fs.readFileSync(out+'grid-live.jsonl','utf8').trim().split('\n').map(JSON.parse).filter(r=>r.result&&r.method==='strong'&&!r.foul);
 const cases={
  center:r=>r.M===5&&r.P===5&&r.score===100&&r.course==='center',
  low:r=>r.P===3&&r.score===100&&r.result==='single',
  power:r=>r.P===10&&r.score===100&&r.dist>=120,
  pull:r=>r.course==='inner'&&r.dir<-16&&r.v>=140&&r.tr==='liner'&&r.e<=-15&&r.result==='single',
  push:r=>r.course==='outer'&&r.dir>16&&r.dir<40&&r.v>=140&&r.tr==='liner'&&r.e>=15&&r.result==='single',
  late:r=>r.e===35&&r.region==='core',
  miss:r=>Math.abs(r.e)>=60&&r.score<60,
  tip:r=>r.region==='tip',root:r=>r.region==='root',
  bounce:r=>r.tr==='grounder'&&r.result==='single'&&['L','C','R'].includes(r.role),
  gap:r=>r.tr==='liner'&&r.result==='double'&&Math.abs(r.dir)<32,
  wall:r=>r.wall&&r.wallH>80,
  edge:r=>r.over&&r.result==='homer',long:r=>r.P>=10&&r.result==='homer',
  fly:r=>r.P===3&&r.tr==='fly'&&r.result==='out'
 };
 const images=[];
 for(const [name,test] of Object.entries(cases)){
  const rows=all.filter(test);
  if(name==='long')rows.sort((a,b)=>b.dist-a.dist);
  if(name==='bounce')rows.sort((a,b)=>b.v-a.v);
  assert(rows.length,name);
  const sample=await page.evaluate(({rows,name})=>{
    const canvas=byId('gameCanvas'),sheet=document.createElement('canvas');
    sheet.width=1200;sheet.height=268;
    const ctx=sheet.getContext('2d');
    for(const r of rows){
     showMenu();gameClock.sampled=10000;
     let height=null,frames=0,time=0;
     window.sample=n=>{
      const f=defenseState.battedBall;
      if(!n){height=f.heightAtFence;time=f.ballTime*1000/tickMs}
      if(name==='edge'&&(height>151||height<138))return;
      if(n===8||n===Math.round(time*.74)||n===Math.round(time*.99)){
       draw();ctx.drawImage(canvas,400*frames++,0,400,268);
      }
     };
     const u=battingAnalyzer.runTrial({...r,batterId:r.P===19?'bonds':'otani',pitcherId:'shohei',course:'x',mode:'stage4',meet:r.M,power:r.P,dt:5,observe:true,exact:true,delay:r.e-131.25});
     if(frames&&r.label===u.pitch.result.label){
      return {slot:r.slot,name,v:r.v,dist:r.dist,angle:r.angle,frames,height,result:u.final,image:sheet.toDataURL('image/jpeg',.88).split(',')[1]};
     }
    }
   },{name,rows:rows.slice(0,name==='edge'?180:10)});
   assert(sample,name);
   fs.writeFileSync(out+name+'.jpg',Buffer.from(sample.image,'base64'));delete sample.image;
   images.push(sample);console.log(name,sample.slot,sample.frames,sample.result);
 }
 assert.deepEqual(errors,[]);
 fs.writeFileSync(out+'frames.json',JSON.stringify(images,null,2));
}
