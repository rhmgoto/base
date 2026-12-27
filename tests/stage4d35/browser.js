'use strict';
// Reuse the Stage 4-C live match / practice checks, without a single browser route override.
const fs=require('node:fs'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {chromium}=require('playwright'),url='http://127.0.0.1:8766/';
const src=require('../audit35/engine').read('tests/stage4c/browser.js');
const block=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i);assert(i>=0&&j>i);return src.slice(i,j)};
const code=block('async function main()', ' for(const old of').replace("execFileSync('powershell'", "execFileSync(process.env.GAME_PS || 'powershell'")+
 block(' const page=await browser.newPage',' for(const file of')+
 block(' await page.goto(url);',' for(const name of old?')+
 block('  await page.setViewportSize({width:1600','  console.log(detail.values);').replace("panel.querySelector('.ba-metrics').scrollIntoView({block:'start'})","panel.querySelector('.ba-metrics canvas').scrollIntoView({block:'center'})")+
 `  assert(detail.text.includes('基本 → 初期 → 最終'),detail.text.slice(0,800));
   assert(detail.text.includes('ゾーン時間条件 G → Gz') && !/NaN|Infinity/.test(detail.text) && detail.text.includes('接触の深さD') && detail.values.grade);
   await page.getByText('ゾーン時間条件 G → Gz',{exact:true}).first().evaluate(el=>el.scrollIntoView({block:'center'}));
   await shoot('analysis');
   await page.keyboard.press('F8');assert(await page.locator('#battingAnalyzerPanel').isHidden());
   const comparison=await page.evaluate(()=>{
     showMenu();startGame('practice');inputLockedUntil=0;practicePitcherControl='manual';
     battingAnalyzer.render();
     byId('battingAnalyzerToggle').click();
     const panel=byId('battingAnalyzerPanel'),get=k=>panel.querySelector('[data-ui='+k+']');
     get('ease').open=true;
     const run=(variant,course)=>{
       get('easeMode').value=variant;get('easeCourse').value=course;
       panel.querySelector('[data-action=comparePitch]').click();
       let t=null;
       for(let i=0;i<1100;i++){
         if(ball.inPitch&&t===null)t=getPitchCrossingTime()-gameNow();
         if(ball.inPitch&&!swingState.didSwingThisPitch&&gameNow()>=getPitchCrossingTime()-157.5)startSwing(gameNow(),'strong');
         gameClock.sampled+=tickMs;update(tickMs);battingAnalyzer.tick();
         if(i>80&&gamePhase==='playing'&&!ball.active&&!isPitching&&!pendingPitch&&!isInputLocked())break;
       }
       return {t,old:usePreviousBatting,phase:gamePhase};
     };
     const current=run('current','middle'), previous=run('previous','middle');
     draw();battingAnalyzer.render();get('easeReport').scrollIntoView({block:'center'});
     return {current,previous,stats:Array.from(get('easeReport').rows,r=>Array.from(r.cells,c=>c.textContent))};
   });
   console.log(comparison);
   assert(comparison.current.t>comparison.previous.t && comparison.previous.old && !comparison.current.old);
   assert.deepEqual(comparison.stats[1],['投球','1','1']);
   assert.deepEqual(comparison.stats[2],['スイング','1','1']);
   assert(comparison.stats[12].every(x=>x!=='—'));
   await shoot('comparison');
   await page.keyboard.press('F8');
   assert(await page.evaluate(()=>{showMenu();startGame('single');return !usePreviousBatting&&byId('battingAnalyzerPanel').hidden}));
   const viewer=await browser.newPage();
   viewer.on('pageerror',e=>errors.push(e.message));
   await viewer.goto(E.viewer);
   for(const width of [390,1280]){
     await viewer.setViewportSize({width,height:900});
     const result=await viewer.evaluate(()=>{
       for(const el of document.querySelectorAll('#filters select')){
         const initial=el.value;
         for(const opt of el.options){el.value=opt.value;el.onchange()}
         el.value=initial; el.onchange();
       }
       return [document.querySelectorAll('#grid article').length,document.body.scrollWidth,document.querySelectorAll('#field polygon').length];
     });
     assert.deepEqual(result,[28,width,3]);
   }
   await viewer.screenshot({path:E.out+'viewer.jpg',type:'jpeg',quality:90});
   assert.deepEqual(errors,[]);
   fs.writeFileSync('docs/stage4d35/browser.json',JSON.stringify({modes,analysis:detail.values,comparison,errors},null,2));
  }finally{await browser.close()}
 }
 return main();`;
new Function('cp','assert','url','chromium','E','fs',code)(cp,assert,url,chromium,{out:'docs/stage4d35/',viewer:require('node:url').pathToFileURL(require('node:path').resolve('docs/stage4d35/index.html')).href},fs).catch(e=>{console.error(e);process.exitCode=1});



