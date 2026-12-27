'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())});
  await page.goto(pathToFileURL(path.resolve('docs/stage4d3/index.html')).href);
  assert.deepEqual(errors,[]);
  assert.equal(await page.locator('article').count(),39);
  assert.equal(await page.locator('.map').count(),10);
  for(const width of [1366,390]){
   await page.setViewportSize({width,height:900});
   assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),'overflow '+width);
  }
  for(const [k,x] of Object.entries({variant:'MID',side:'L',i:'9975',e:'30',pos:'near'}))await page.selectOption('#'+k,x);
  assert(!/未測定/.test(await page.innerText('#stats')));
  await page.selectOption('#M','10');assert(/未測定/.test(await page.innerText('#stats')));
  await page.click('#reset');await page.locator('#f12 td[title]').first().click();
  assert(!/NaN|Infinity|undefined/.test(await page.innerText('body')));
  assert.deepEqual(errors,[]);console.log('39 charts, 10 maps, desktop, mobile, controls OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
