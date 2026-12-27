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
   assert.deepEqual(errors,[]);
   fs.writeFileSync('docs/stage4d3/browser.json',JSON.stringify({modes,analysis:detail.values,errors},null,2));
  }finally{await browser.close()}
 }
 return main();`;
new Function('cp','assert','url','chromium','E','fs',code)(cp,assert,url,chromium,{out:'docs/stage4d3/'},fs).catch(e=>{console.error(e);process.exitCode=1});

