'use strict';
const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict'),path=require('path'),{pathToFileURL}=require('url');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 const errors=[];
 try{
  const page=await browser.newPage(),dir=path.resolve('docs/stage4c-audit');
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(!r.url().startsWith('file:'))errors.push(r.url())});
  for (const file of ['index','contact']){
    await page.goto(pathToFileURL(path.join(dir,file+'.html')).href);
    console.log(file,await page.title(),errors);
    if(file==='index'){
      assert.equal(await page.locator('section').count(),23);
      assert.equal(await page.locator('.card').count(),3);
      assert.equal(await page.locator('.heat span:not(:empty)').count(),100);
      await page.evaluate(()=>document.querySelectorAll('select').forEach(s=>{for(const o of s.options){s.value=o.value;s.dispatchEvent(new Event('change'))}}));
      assert.equal(await page.locator('figure:empty').count(),0);
    }else{
      const stats=await page.evaluate(()=>{
        let invalid=0,missing=0;
        for(const r of rows){
          choose(r);for(const k of ['zero','peak','first']){
            $(k).click();invalid+=/NaN|undefined/.test($('view').innerHTML+$('numbers').innerHTML);
            missing+=/NaN|undefined/.test($('details').innerHTML);
          }
        }
        choose(rows[1]);return {n:rows.length,invalid,missing}
      });
      console.log(stats);assert.equal(stats.invalid+stats.missing,0);
      for(const k of ['speed','M','pos','step'])await page.locator('#'+k).selectOption({index:0});
      await page.locator('#case').selectOption('1');
    }
    for(const width of [390,1200]){
      await page.setViewportSize({width,height:900});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    }
    await page.screenshot({path:'backups/stage4c-audit/'+file+'.png'});
  }
  assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
