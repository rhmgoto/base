'use strict';
const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});
 try{
   const page=await browser.newPage();
   const errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(require('url').pathToFileURL(require('path').resolve('docs/pitch-speed/index.html')).href);
   assert.deepEqual(errors,[]);
   assert.equal(await page.locator('figure svg').count(),7);
   const n=await page.evaluate(()=>{
      let n=0;
      for(const opt of document.querySelectorAll('select option')){
        const el=opt.parentNode;el.value=opt.value;el.dispatchEvent(new Event('input'));
      }
      for(const speed of document.querySelectorAll('#base option'))for(const kind of document.querySelectorAll('#kind option'))for(let t=100;t<=400;t+=50){
        document.querySelector('#base').value=speed.value;
        document.querySelector('#kind').value=kind.value;
        document.querySelector('#time').value=t;
        render();n++;
        if(/NaN|undefined/.test(document.querySelector('main').innerHTML))throw Error(t);
      }
      if([...document.images].some(i=>!i.naturalWidth))throw Error('missing images');
      return n;
   });
   assert.deepEqual(errors,[]);console.log(n,'chart settings OK');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
