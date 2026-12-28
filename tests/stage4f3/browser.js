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
   assert(impact.includes('4-F.3')&&impact.includes('FAIR 60')&&impact.includes('PERFECT! 96')&&!impact.includes('NaN'));
   assert.deepEqual(await page.evaluate(()=>[gameNow(),ball.x,ball.y,gamePhase,JSON.stringify(battingAnalyzer.inspect().pitch)]),saved);
   await page.locator('[data-ui=impactTable]').scrollIntoViewIfNeeded();
   await shoot('comparison');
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
const out='backups/stage4f3/';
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
  center:r=>r.M===5&&r.P===5&&r.score===100&&r.course==='center'&&r.v>=140,
  low:r=>r.P<=3&&r.v>=132&&r.tr==='liner'&&r.result==='single',
  power:r=>r.P===10&&r.score===100&&r.dist>=120,
  pull:r=>r.course==='inner'&&r.dir<-16&&r.v>=140&&r.tr==='liner'&&r.e<=-15,
  push:r=>r.course==='outer'&&r.dir>16&&r.dir<40&&r.v>=140&&r.tr==='liner'&&r.e>=15,
  late:r=>r.e>=25&&r.rank==='GOOD'&&r.v>=120,
  ground:r=>r.tr==='grounder'&&r.v>=130&&r.v<=165&&r.dir*(r.side==='R'?1:-1)<-20&&r.result==='single'&&!r.shock&&r.role==='L',
  shock:r=>['glove','body'].includes(r.shock)&&r.result==='single',
  body:r=>r.shock==='body'&&r.result==='out',
  gap:r=>r.tr==='liner'&&r.result==='double'&&r.dist>=85&&r.height>=4,
  overhead:r=>r.tr==='liner'&&r.dist>91&&r.height>=5&&Math.abs(r.dir)<26&&r.direct,
  wall:r=>r.direct&&r.result==='double'&&r.tr==='liner',
  edge:r=>r.direct&&r.wallTop>.96,
  long:r=>r.P>=10&&r.result==='homer',
  miss:r=>r.score<50&&r.result==='out',
  outside:r=>r.course==='ball'&&r.v<105
 };
 const images=[];
 for(const [name,test] of Object.entries(cases)){
  const rows=all.filter(test);
  if(name==='long')rows.sort((a,b)=>b.dist-a.dist);
  if(name==='overhead')rows.sort((a,b)=>Math.abs(a.dir)-Math.abs(b.dir));
  if(name==='ground'||name==='gap')rows.sort((a,b)=>b.v-a.v);
  assert(rows.length,name);
  const sample=await page.evaluate(({rows,name})=>{
    const canvas=byId('gameCanvas'),sheet=document.createElement('canvas');
    sheet.width=1200;sheet.height=268;
    const ctx=sheet.getContext('2d');
    for(const r of rows){
     showMenu();gameClock.sampled=10000;
     let height=null,frames=0,time=0,shock=null,wall=false,above=false;
     window.sample=n=>{
      const f=defenseState.battedBall;
      if(!n){height=f.heightAtFence;time=f.ballTime*1000/tickMs}
      if(defenseState.wallContactTime!=null)wall=true;
      shock=defenseState.hardImpact||shock;
      if(name==='overhead'&&n){
       const t=n*tickMs/1000,h=liveBallHeight(f,defenseState.livePath,t);
       for(const player of defenseState.fielders.filter(p=>outfielderRoles.includes(p.role))){
         const p=getDefenseFielderSimulationPosition(player);
         if(Math.hypot(p.x-ball.x,p.y-ball.y)<getFielderCatchRangeRadius(player,f)+ball.radius && h>defenseState.livePath.normalReach)above=true;
       }
      }
      const steps=name==='overhead'?[Math.round(time*.63),Math.round(time*.83),Math.round(time*.99)]
       : ['shock','body'].includes(name) ? [10,Math.round((shock?.time??999)*60)+4,Math.round((shock?.time??999)*60)+27]
       : ['wall','edge'].includes(name) ? [Math.round(time*.7),Math.round(time)+1,Math.round(time)+13]
       : [6,Math.max(10,Math.round(time*.6)),Math.max(15,Math.round(time*.94))];
      if(steps.includes(n)&&frames<3){
       draw();ctx.drawImage(canvas,400*frames++,0,400,268);
      }
     };
     const u=battingAnalyzer.runTrial({...r,batterId:r.P===19?'bonds':'otani',pitcherId:'shohei',course:'x',mode:'stage4',meet:r.M,power:r.P,dt:5,observe:true,exact:true,delay:r.e-131.25});
     if(frames===3&&(name!=='overhead'||above)&&r.label===u.pitch.result.label&&(!r.direct||wall)&&(!r.shock||r.shock===shock?.kind)){
      return {slot:r.slot,name,shock,wall,above,v:r.v,dist:r.dist,angle:r.angle,frames,height,result:u.final,image:sheet.toDataURL('image/jpeg',.88).split(',')[1]};
     }
    }
   },{name,rows:rows.slice(0,name==='overhead'?140:40)});
   assert(sample,name);
   fs.writeFileSync(out+name+'.jpg',Buffer.from(sample.image,'base64'));delete sample.image;
   images.push(sample);console.log(name,sample.slot,sample.frames,sample.result);
 }
 assert.deepEqual(errors,[]);
 fs.writeFileSync(out+'frames.json',JSON.stringify(images,null,2));
}
